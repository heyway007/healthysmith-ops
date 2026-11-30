-- ============================================================================
-- 0030_stock_register.sql
-- ทะเบียนสต๊อก (stock register): the company's own summary sheet, kept in the
-- app instead of Excel. Five categories:
--   finished_goods  สินค้าสำเร็จรูป        รับเข้าคลัง -> ขาย -> ตรวจยอดคงเหลือ
--   raw_materials   วัตถุดิบ               ซื้อ -> เบิกไปผลิต -> ตรวจยอดคงเหลือ
--   packaging       บรรจุภัณฑ์ / ฉลากสินค้า  ซื้อเข้า -> เบิกไปใช้ผลิต -> ตรวจยอดคงเหลือ
--   pack_materials  วัสดุแพ็กสินค้า        กล่องพัสดุ เทปกาว บับเบิล ซองพัสดุ
--   sales_supplies  อุปกรณ์ประกอบการขาย    Thank You Card และใบแทรกสินค้า
--
-- One row per transaction: date, item code / name, unit, quantity in, quantity
-- out and unit price (before VAT). Balance and values (in / out / on hand) are
-- derived -- see the two views below. It is independent of the product ledger
-- (stock_movements): items here are typed freely and identified by their code.
-- ============================================================================

create table public.stock_register_entries (
  id                uuid primary key default gen_random_uuid(),
  category          text not null
                    check (category in ('finished_goods', 'raw_materials', 'packaging', 'pack_materials', 'sales_supplies')),
  entry_date        date not null default current_date,
  item_code         text not null check (btrim(item_code) <> ''),
  item_name         text not null check (btrim(item_name) <> ''),
  unit              text not null check (btrim(unit) <> ''),
  qty_in            numeric(14, 3) not null default 0 check (qty_in >= 0),
  qty_out           numeric(14, 3) not null default 0 check (qty_out >= 0),
  unit_price        numeric(14, 4) not null default 0 check (unit_price >= 0),   -- before VAT
  note              text,
  created_by_email  text default (auth.jwt() ->> 'email'),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  check (qty_in > 0 or qty_out > 0)
);

create trigger trg_stock_register_entries_updated_at
  before update on public.stock_register_entries
  for each row execute function public.set_updated_at();

create index idx_stock_register_item on public.stock_register_entries (category, item_code, entry_date, created_at);
create index idx_stock_register_date on public.stock_register_entries (category, entry_date desc, created_at desc);

alter table public.stock_register_entries enable row level security;
create policy stock_register_entries_warehouse_all on public.stock_register_entries
  for all to authenticated
  using (public.has_role('warehouse'))
  with check (public.has_role('warehouse'));

select public.enable_audit('public.stock_register_entries');

-- ---------------------------------------------------------------------------
-- Ledger: every entry with the running balance of its item (quantity and value).
-- ---------------------------------------------------------------------------
create view public.stock_register_ledger with (security_invoker = true) as
select e.*,
       (e.qty_in * e.unit_price)::numeric(16, 2)  as value_in,
       (e.qty_out * e.unit_price)::numeric(16, 2) as value_out,
       sum(e.qty_in - e.qty_out) over w           as balance_qty,
       sum((e.qty_in - e.qty_out) * e.unit_price) over w as balance_value
  from public.stock_register_entries e
window w as (
  partition by e.category, e.item_code
  order by e.entry_date, e.created_at, e.id
  rows between unbounded preceding and current row
);

-- ---------------------------------------------------------------------------
-- Balances: one row per item (name / unit / price taken from its latest entry).
-- ---------------------------------------------------------------------------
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
 group by e.category, e.item_code;

grant select on public.stock_register_ledger to authenticated;
grant select on public.stock_register_balances to authenticated;
