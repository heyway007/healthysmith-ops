/** PostgREST `or=` filter matching code / name / note of a register line. Characters that
 * have meaning in the filter syntax are dropped from the search text. */
export function registerSearchFilter(q: string) {
  const s = q.replace(/[,()*%\\]/g, " ").trim();
  return s ? `item_code.ilike.%${s}%,item_name.ilike.%${s}%,note.ilike.%${s}%` : null;
}
