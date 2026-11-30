-- ============================================================================
-- 0032_stock_register_documents.sql
-- ทะเบียนสต๊อก: lines are posted as documents, like ใบรับเข้า / ใบเบิก.
--
--  * One document (SR26-0001) = one posting of one category on one date, with
--    any number of item lines and one remark. Every line carries the number.
--  * Documents are posted through post_stock_register_document(), which checks
--    that no item ends below zero, and cancelled as a whole through
--    cancel_stock_register_document() (reason required, who / when kept on every
--    line). A cancelled document can be printed with a big "ยกเลิก" stamp.
--  * Lines can't be edited any more -- cancel the document and post a new one.
--  * Replaces the per-line cancel_stock_register_entry() of 0031.
--  * Lines posted before this migration get a number each: lines saved together
--    (same category and created_at) share one.
-- ============================================================================

insert into public.document_number_sequences (doc_type, prefix, reset_period) values
  ('stock_register', 'SR', 'yearly')
on conflict (doc_type) do nothing;

alter table public.stock_register_entries
  add column doc_number text,
  add column line_no    integer not null default 1;   -- order of the line within its document

-- The guard of 0031 refuses any change to a cancelled line; numbering the old
-- lines (cancelled ones included) is the one change it must let through.
alter table public.stock_register_entries disable trigger trg_stock_register_entries_guard;

do $$
declare
  g record;
begin
  for g in
    select category, created_at
      from public.stock_register_entries
     group by category, created_at
     order by created_at
  loop
    update public.stock_register_entries
       set doc_number = public.next_document_number('stock_register')
     where category = g.category and created_at = g.created_at and doc_number is null;
  end loop;
end $$;

alter table public.stock_register_entries enable trigger trg_stock_register_entries_guard;

alter table public.stock_register_entries alter column doc_number set not null;
create index idx_stock_register_doc on public.stock_register_entries (doc_number);

-- Lines are never edited: only the cancel function updates them.
drop policy stock_register_entries_warehouse_update on public.stock_register_entries;
create policy stock_register_entries_warehouse_update on public.stock_register_entries
  for update to authenticated
  using (public.has_role('warehouse') and not is_cancelled)
  with check (public.has_role('warehouse'));

-- The ledger view expands e.* when it is created, so rebuild it to include doc_number.
drop view public.stock_register_ledger;
create view public.stock_register_ledger with (security_invoker = true) as
select e.*,
       (e.qty_in * e.unit_price)::numeric(16, 2)  as value_in,
       (e.qty_out * e.unit_price)::numeric(16, 2) as value_out,
       (sum(e.qty_in - e.qty_out) filter (where not e.is_cancelled) over w)::numeric(16, 3)  as balance_qty,
       (sum((e.qty_in - e.qty_out) * e.unit_price) filter (where not e.is_cancelled) over w)::numeric(16, 2) as balance_value
  from public.stock_register_entries e
window w as (
  partition by e.category, e.item_code
  order by e.entry_date, e.created_at, e.line_no, e.id
  rows between unbounded preceding and current row
);
grant select on public.stock_register_ledger to authenticated;

drop function public.cancel_stock_register_entry(uuid, text);

-- ---------------------------------------------------------------------------
-- Post a document. p_lines = [{ item_code, item_name, unit, qty_in, qty_out, unit_price }]
-- ---------------------------------------------------------------------------
create function public.post_stock_register_document(
  p_category text, p_date date, p_note text, p_lines jsonb
)
returns text
language plpgsql
set search_path = public
as $$
declare
  v_number text;
  v_item   record;
  v_bal    numeric;
begin
  if not public.has_role('warehouse') then
    raise exception 'ไม่มีสิทธิ์บันทึกทะเบียนสต๊อก';
  end if;
  if p_category not in ('finished_goods', 'raw_materials', 'packaging', 'pack_materials', 'sales_supplies') then
    raise exception 'หมวดไม่ถูกต้อง';
  end if;
  if p_date is null then
    raise exception 'กรุณาระบุวันที่ทำรายการ';
  end if;
  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'กรุณาใส่รายการอย่างน้อย 1 รายการ';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_lines) e
     where nullif(btrim(e ->> 'item_code'), '') is null
        or nullif(btrim(e ->> 'item_name'), '') is null
        or nullif(btrim(e ->> 'unit'), '') is null
  ) then
    raise exception 'ทุกรายการต้องมีรหัส ชื่อรายการ และหน่วยนับ';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_lines) e
     where coalesce((e ->> 'qty_in')::numeric, 0) < 0
        or coalesce((e ->> 'qty_out')::numeric, 0) < 0
        or coalesce((e ->> 'unit_price')::numeric, 0) < 0
        or (coalesce((e ->> 'qty_in')::numeric, 0) = 0 and coalesce((e ->> 'qty_out')::numeric, 0) = 0)
  ) then
    raise exception 'ทุกรายการต้องมีจำนวนรับเข้าหรือจำนวนจ่ายออกอย่างน้อยหนึ่งช่อง (ตัวเลขตั้งแต่ 0 ขึ้นไป)';
  end if;

  -- one posting / cancelling at a time per item (sorted, so two documents can't deadlock)
  for v_item in
    select distinct upper(btrim(e ->> 'item_code')) as code from jsonb_array_elements(p_lines) e order by 1
  loop
    perform pg_advisory_xact_lock(hashtext('stock_register:' || p_category || ':' || v_item.code));
  end loop;

  v_number := public.next_document_number('stock_register');

  insert into stock_register_entries
    (category, entry_date, item_code, item_name, unit, qty_in, qty_out, unit_price, note, doc_number, line_no)
  select p_category, p_date,
         upper(btrim(t.e ->> 'item_code')), btrim(t.e ->> 'item_name'), btrim(t.e ->> 'unit'),
         coalesce((t.e ->> 'qty_in')::numeric, 0), coalesce((t.e ->> 'qty_out')::numeric, 0),
         coalesce((t.e ->> 'unit_price')::numeric, 0),
         nullif(btrim(coalesce(p_note, '')), ''), v_number, t.n::integer
    from jsonb_array_elements(p_lines) with ordinality as t(e, n);

  -- nothing may end below zero (the same item on several lines is checked on its total)
  for v_item in select distinct item_code from stock_register_entries where doc_number = v_number loop
    select coalesce(sum(qty_in - qty_out), 0) into v_bal
      from stock_register_entries
     where category = p_category and item_code = v_item.item_code and not is_cancelled;
    if v_bal < 0 then
      raise exception 'จ่ายออกเกินยอดคงเหลือ — % จะติดลบ (ขาดอีก %)', v_item.item_code, -v_bal;
    end if;
  end loop;

  return v_number;
end;
$$;

-- ---------------------------------------------------------------------------
-- Cancel a whole document.
-- ---------------------------------------------------------------------------
create function public.cancel_stock_register_document(p_doc text, p_reason text)
returns void
language plpgsql
set search_path = public
as $$
declare
  v_doc  text := upper(btrim(p_doc));
  v_item record;
  v_bal  numeric;
begin
  if not public.has_role('warehouse') then
    raise exception 'ไม่มีสิทธิ์ยกเลิกเอกสาร';
  end if;
  if nullif(btrim(p_reason), '') is null then
    raise exception 'กรุณาระบุเหตุผลที่ยกเลิก';
  end if;
  if not exists (select 1 from stock_register_entries where doc_number = v_doc) then
    raise exception 'ไม่พบเอกสาร %', v_doc;
  end if;
  if exists (select 1 from stock_register_entries where doc_number = v_doc and is_cancelled) then
    raise exception 'เอกสาร % ยกเลิกไปแล้ว', v_doc;
  end if;

  for v_item in
    select distinct category, item_code from stock_register_entries where doc_number = v_doc order by 1, 2
  loop
    perform pg_advisory_xact_lock(hashtext('stock_register:' || v_item.category || ':' || v_item.item_code));
  end loop;

  update stock_register_entries
     set is_cancelled       = true,
         cancelled_at       = now(),
         cancelled_by_email = auth.jwt() ->> 'email',
         cancel_reason      = btrim(p_reason)
   where doc_number = v_doc;

  -- taking back a receipt removes stock: refuse when it was already used
  for v_item in select distinct category, item_code from stock_register_entries where doc_number = v_doc loop
    select coalesce(sum(qty_in - qty_out), 0) into v_bal
      from stock_register_entries
     where category = v_item.category and item_code = v_item.item_code and not is_cancelled;
    if v_bal < 0 then
      raise exception 'ยกเลิกไม่ได้ — % ถูกใช้ไปแล้ว ถ้ายกเลิกจะติดลบ (ขาดอีก %) ให้ยกเลิกเอกสารจ่ายออกก่อน', v_item.item_code, -v_bal;
    end if;
  end loop;
end;
$$;

grant execute on function public.post_stock_register_document(text, date, text, jsonb) to authenticated;
grant execute on function public.cancel_stock_register_document(text, text) to authenticated;
