/**
 * รหัสเอกสาร of a tax invoice, 3F2A-91C4-D7BE: the first 12 hex digits of its
 * id. Same formula as the tax_invoices.doc_uid column (migration 0033); this is
 * for when only the id is at hand, e.g. the document a correction replaced.
 */
export function docUid(id: string) {
  const h = id.replace(/-/g, "").toUpperCase();
  return `${h.slice(0, 4)}-${h.slice(4, 8)}-${h.slice(8, 12)}`;
}
