-- ============================================================================
-- 0033_tax_invoice_number_reuse.sql
-- A cancelled tax invoice gives its running number back.
--
-- Before: every cancelled / replaced invoice used up its number for good, so
-- the numbers jumped (0001, 0003, ...) and the accountants asked about it.
--
-- Now the next invoice number is
--     (highest number among the NON-cancelled invoices of the year) + 1
-- so cancelling the latest invoice (or replacing it with a corrected one)
-- makes its number the next one. (0034 goes further: invoices issued after a
-- cancelled one move up to close the gap in the middle as well.)
--
-- That means two documents can carry the same number -- the cancelled one and
-- an active one. Each document therefore has its own permanent
-- รหัสเอกสาร (doc_uid, taken from its generated id), shown on screen, in the
-- Excel export and on the printout, to tell them apart. Cancelled documents
-- are still never deleted or edited.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Numbers must be unique among active invoices only
-- ---------------------------------------------------------------------------
do $$
declare
  c text;
begin
  for c in
    select conname from pg_constraint
     where conrelid = 'public.tax_invoices'::regclass
       and contype = 'u'
       and pg_get_constraintdef(oid) = 'UNIQUE (tax_invoice_number)'
  loop
    execute format('alter table public.tax_invoices drop constraint %I', c);
  end loop;
end $$;

create unique index if not exists uq_tax_invoices_number_active
  on public.tax_invoices (tax_invoice_number)
  where not is_cancelled;

create index if not exists idx_tax_invoices_number
  on public.tax_invoices (tax_invoice_number);

-- ---------------------------------------------------------------------------
-- 2. รหัสเอกสาร: a short, permanent id per document, e.g. 3F2A-91C4-D7BE
--    (the first 12 hex digits of its uuid). Generated, so it can't be edited
--    and existing invoices get one automatically.
-- ---------------------------------------------------------------------------
alter table public.tax_invoices
  add column doc_uid text generated always as (
    upper(
      substr(replace(id::text, '-', ''), 1, 4) || '-' ||
      substr(replace(id::text, '-', ''), 5, 4) || '-' ||
      substr(replace(id::text, '-', ''), 9, 4)
    )
  ) stored;

-- tax_invoice_list selects ti.* -- recreate so doc_uid shows up.
drop view public.tax_invoice_list;
create view public.tax_invoice_list with (security_invoker = true) as
select ti.*,
       r.order_count,
       r.order_refs,
       r.channel_names
  from public.tax_invoices ti
  left join lateral (
    select count(*)::int as order_count,
           string_agg(coalesce(o.external_order_id, o.order_number), ', '
                      order by o.order_date, o.order_number) as order_refs,
           string_agg(distinct c.name, ', ') as channel_names
      from public.tax_invoice_orders tio
      join public.sales_orders o on o.id = tio.sales_order_id
      left join public.sales_channels c on c.id = o.sales_channel_id
     where tio.tax_invoice_id = ti.id
  ) r on true;
grant select on public.tax_invoice_list to authenticated;

-- ---------------------------------------------------------------------------
-- 3. The number allocator, used as the column default (so issue_tax_invoice /
--    issue_manual_tax_invoice need no change). Runs as its owner so it sees
--    every invoice whatever the caller's RLS; the advisory lock makes two
--    people issuing at the same moment take turns. In a correction the
--    original is cancelled before the new invoice is inserted, so the
--    corrected invoice picks up the original's number when it was the latest.
-- ---------------------------------------------------------------------------
create or replace function public._next_tax_invoice_number()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prefix text;
  v_seq    integer;
begin
  select prefix into v_prefix from document_number_sequences where doc_type = 'tax_invoice';
  v_prefix := coalesce(v_prefix, 'TX') || to_char(now(), 'YY');

  perform pg_advisory_xact_lock(hashtext('tax_invoice_number:' || v_prefix));

  select coalesce(max(substr(tax_invoice_number, length(v_prefix) + 2)::integer), 0) + 1
    into v_seq
    from tax_invoices
   where not is_cancelled
     and left(tax_invoice_number, length(v_prefix) + 1) = v_prefix || '-'
     and substr(tax_invoice_number, length(v_prefix) + 2) ~ '^[0-9]{1,9}$';

  return v_prefix || '-' || lpad(v_seq::text, 4, '0');
end;
$$;

alter table public.tax_invoices
  alter column tax_invoice_number set default public._next_tax_invoice_number();

-- ---------------------------------------------------------------------------
-- 4. Continuity check for the list page: do the numbers of one prefix (e.g.
--    TX26) run 1..N with nothing missing? Duplicates are expected now (a
--    cancelled invoice and its replacement), so they are counted, not flagged.
--    Runs with the caller's rights, so RLS still decides what is visible.
-- ---------------------------------------------------------------------------
create or replace function public.tax_invoice_number_check(p_prefix text)
returns jsonb
language sql
stable
set search_path = public
as $$
  with nums as (
    select substr(tax_invoice_number, length(p_prefix) + 2)::integer as seq, is_cancelled
      from tax_invoices
     where left(tax_invoice_number, length(p_prefix) + 1) = p_prefix || '-'
       and substr(tax_invoice_number, length(p_prefix) + 2) ~ '^[0-9]{1,9}$'
  ),
  bounds as (select coalesce(max(seq), 0) as n from nums)
  select jsonb_build_object(
    'total',     (select count(*) from nums),
    'distinct',  (select count(distinct seq) from nums),
    'cancelled', (select count(*) from nums where is_cancelled),
    'last',      (select n from bounds),
    'missing',   (select coalesce(jsonb_agg(g order by g), '[]'::jsonb)
                    from bounds, generate_series(1, least(bounds.n, 100000)) g
                   where not exists (select 1 from nums where nums.seq = g))
  );
$$;
grant execute on function public.tax_invoice_number_check(text) to authenticated;
