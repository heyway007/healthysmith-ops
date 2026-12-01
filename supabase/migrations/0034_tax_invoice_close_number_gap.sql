-- ============================================================================
-- 0034_tax_invoice_close_number_gap.sql
-- When a tax invoice is cancelled, the invoices issued after it move up to
-- close the gap, so the active invoices always run 1..N.
--
--   TX26-0001  active
--   TX26-0002  cancelled          ->  stays 0002, marked cancelled
--   TX26-0003  active             ->  becomes TX26-0002
--
-- (0033 only handed back the last number; this closes a gap in the middle too.)
--
-- Every document keeps its รหัสเอกสาร (doc_uid, derived from its id), which
-- never changes, so a printout can always be matched to the document in the
-- system even if its number has since moved. The old and new number of each
-- renumbered document are in the audit log (shown in the document's history),
-- and its content hash is recomputed so the "ตรวจสอบต้นฉบับ" check still holds.
-- Cancelled documents keep the number they had and are never renumbered.
--
-- It runs from a trigger on the cancel itself, so the cancel / approve /
-- correct-a-document RPCs need no change.
-- ============================================================================

-- Renumber the active invoices of one prefix (e.g. 'TX26') to 1..N, in their
-- current order. Returns how many documents changed number. Not callable by
-- app users (the trigger below runs it as the owner; an admin can run it by
-- hand in the SQL editor: select public._compact_tax_invoice_numbers('TX26');).
create or replace function public._compact_tax_invoice_numbers(p_prefix text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  r       record;
  v_want  integer := 0;
  v_new   text;
  v_moved integer := 0;
begin
  -- Same lock as the number allocator, so nobody is issued a number meanwhile.
  perform pg_advisory_xact_lock(hashtext('tax_invoice_number:' || p_prefix));
  perform set_config('app.document_write', 'on', true);

  -- Ascending order matters: each document moves to a number at or below its
  -- own, and that number has just been vacated, so the unique index on active
  -- numbers is never violated.
  for r in
    select id,
           substr(tax_invoice_number, length(p_prefix) + 2)::integer as seq
      from tax_invoices
     where not is_cancelled
       and left(tax_invoice_number, length(p_prefix) + 1) = p_prefix || '-'
       and substr(tax_invoice_number, length(p_prefix) + 2) ~ '^[0-9]{1,9}$'
     order by seq, created_at
  loop
    v_want := v_want + 1;
    if r.seq <> v_want then
      v_new := p_prefix || '-' || lpad(v_want::text, 4, '0');
      update tax_invoices
         set tax_invoice_number = v_new,
             content_hash = public._sha256(jsonb_set(public.tax_invoice_content(r.id), '{number}', to_jsonb(v_new)))
       where id = r.id;
      v_moved := v_moved + 1;
    end if;
  end loop;

  return v_moved;
end;
$$;
revoke execute on function public._compact_tax_invoice_numbers(text) from public, anon, authenticated;

create or replace function public._trg_close_tax_invoice_number_gap()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prefix text := substring(new.tax_invoice_number from '^(.*)-[0-9]+$');
begin
  if v_prefix is not null then
    perform public._compact_tax_invoice_numbers(v_prefix);
  end if;
  return null;
end;
$$;
revoke execute on function public._trg_close_tax_invoice_number_gap() from public, anon, authenticated;

drop trigger if exists trg_close_number_gap on public.tax_invoices;
create trigger trg_close_number_gap
  after update of is_cancelled on public.tax_invoices
  for each row
  when (old.is_cancelled is distinct from new.is_cancelled and new.is_cancelled)
  execute function public._trg_close_tax_invoice_number_gap();
