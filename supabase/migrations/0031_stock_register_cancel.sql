-- ============================================================================
-- 0031_stock_register_cancel.sql
-- ทะเบียนสต๊อก: lines are cancelled instead of deleted.
--
--  * A cancelled line stays in the register as history (who / when / why) but
--    no longer counts in any balance or value; it can't be edited any more --
--    enter a new line instead.
--  * Nothing can be deleted (no delete policy).
--  * Cancelling goes through cancel_stock_register_entry(), which refuses to
--    take back a receipt that would leave the item's balance below zero.
-- ============================================================================

alter table public.stock_register_entries
  add column is_cancelled        boolean not null default false,
  add column cancelled_at        timestamptz,
  add column cancelled_by_email  text,
  add column cancel_reason       text,
  add constraint stock_register_entries_cancel_check
    check (not is_cancelled or (cancelled_at is not null and nullif(btrim(cancel_reason), '') is not null));

-- ---------------------------------------------------------------------------
-- Policies: the one "for all" policy goes; no delete any more
-- ---------------------------------------------------------------------------
drop policy stock_register_entries_warehouse_all on public.stock_register_entries;
create policy stock_register_entries_warehouse_select on public.stock_register_entries
  for select to authenticated using (public.has_role('warehouse'));
create policy stock_register_entries_warehouse_insert on public.stock_register_entries
  for insert to authenticated with check (public.has_role('warehouse'));
create policy stock_register_entries_warehouse_update on public.stock_register_entries
  for update to authenticated using (public.has_role('warehouse')) with check (public.has_role('warehouse'));

-- A cancelled line is frozen.
create or replace function public.guard_stock_register_entry()
returns trigger
language plpgsql
as $$
begin
  if old.is_cancelled then
    raise exception 'รายการที่ยกเลิกแล้วแก้ไขไม่ได้';
  end if;
  return new;
end;
$$;

create trigger trg_stock_register_entries_guard
  before update on public.stock_register_entries
  for each row execute function public.guard_stock_register_entry();

-- ---------------------------------------------------------------------------
-- Views: cancelled lines don't count
-- ---------------------------------------------------------------------------
drop view public.stock_register_ledger;
drop view public.stock_register_balances;

create view public.stock_register_ledger with (security_invoker = true) as
select e.*,
       (e.qty_in * e.unit_price)::numeric(16, 2)  as value_in,
       (e.qty_out * e.unit_price)::numeric(16, 2) as value_out,
       (sum(e.qty_in - e.qty_out) filter (where not e.is_cancelled) over w)::numeric(16, 3)  as balance_qty,
       (sum((e.qty_in - e.qty_out) * e.unit_price) filter (where not e.is_cancelled) over w)::numeric(16, 2) as balance_value
  from public.stock_register_entries e
window w as (
  partition by e.category, e.item_code
  order by e.entry_date, e.created_at, e.id
  rows between unbounded preceding and current row
);

create view public.stock_register_balances with (security_invoker = true) as
select e.category,
       e.item_code,
       (array_agg(e.item_name  order by e.entry_date desc, e.created_at desc))[1] as item_name,
       (array_agg(e.unit       order by e.entry_date desc, e.created_at desc))[1] as unit,
       (array_agg(e.unit_price order by e.entry_date desc, e.created_at desc))[1] as last_unit_price,
       sum(e.qty_in)::numeric(16, 3)                                as qty_in,
       sum(e.qty_out)::numeric(16, 3)                               as qty_out,
       sum(e.qty_in - e.qty_out)::numeric(16, 3)                    as balance_qty,
       sum(e.qty_in * e.unit_price)::numeric(16, 2)                 as value_in,
       sum(e.qty_out * e.unit_price)::numeric(16, 2)                as value_out,
       sum((e.qty_in - e.qty_out) * e.unit_price)::numeric(16, 2)   as balance_value,
       max(e.entry_date)                                            as last_entry_date
  from public.stock_register_entries e
 where not e.is_cancelled
 group by e.category, e.item_code;

grant select on public.stock_register_ledger to authenticated;
grant select on public.stock_register_balances to authenticated;

-- ---------------------------------------------------------------------------
-- Cancel one line
-- ---------------------------------------------------------------------------
create or replace function public.cancel_stock_register_entry(p_id uuid, p_reason text)
returns void
language plpgsql
set search_path = public
as $$
declare
  v_row     stock_register_entries;
  v_balance numeric;
begin
  if not public.has_role('warehouse') then
    raise exception 'ไม่มีสิทธิ์ยกเลิกรายการ';
  end if;
  if nullif(btrim(p_reason), '') is null then
    raise exception 'กรุณาระบุเหตุผลที่ยกเลิก';
  end if;

  select * into v_row from stock_register_entries where id = p_id for update;
  if not found then
    raise exception 'ไม่พบรายการ';
  end if;
  if v_row.is_cancelled then
    raise exception 'รายการนี้ยกเลิกไปแล้ว';
  end if;

  -- one cancel / balance check at a time per item
  perform pg_advisory_xact_lock(hashtext('stock_register:' || v_row.category || ':' || v_row.item_code));

  select coalesce(sum(qty_in - qty_out), 0) into v_balance
    from stock_register_entries
   where category = v_row.category and item_code = v_row.item_code and not is_cancelled;

  -- taking back a receipt removes stock: refuse when it was already used
  if v_row.qty_in > v_row.qty_out and v_balance - (v_row.qty_in - v_row.qty_out) < 0 then
    raise exception 'ยกเลิกไม่ได้ — % คงเหลือ % แต่รายการนี้รับเข้าสุทธิ % (ของถูกใช้ไปแล้ว) ให้ยกเลิกรายการจ่ายออกก่อน',
      v_row.item_code, v_balance, v_row.qty_in - v_row.qty_out;
  end if;

  update stock_register_entries
     set is_cancelled       = true,
         cancelled_at       = now(),
         cancelled_by_email = auth.jwt() ->> 'email',
         cancel_reason      = btrim(p_reason)
   where id = p_id;
end;
$$;

grant execute on function public.cancel_stock_register_entry(uuid, text) to authenticated;
