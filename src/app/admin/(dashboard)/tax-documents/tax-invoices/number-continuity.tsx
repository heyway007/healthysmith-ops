import { createClient } from "@/lib/supabase/server";

// Running-number check for the tax invoice list.
//
// A cancelled tax invoice keeps its number (it is never reused or deleted), so
// the numbers should always be 1..N with no holes. This says so on the page --
// and lists any hole -- so the accountants don't have to count by hand.
// Numbers look like TX26-0001: prefix = "TX26" (type + year of issue).

type Supabase = Awaited<ReturnType<typeof createClient>>;

const NUMBER_RE = /^(.+)-(\d+)$/;
const PAGE = 1000;

/** The distinct number prefixes ("TX26") among the given invoice numbers. */
export function numberPrefixes(numbers: string[]) {
  const set = new Set<string>();
  for (const n of numbers) {
    const m = NUMBER_RE.exec(n);
    if (m) set.add(m[1]);
  }
  return [...set].sort();
}

const format = (prefix: string, n: number) => `${prefix}-${String(n).padStart(4, "0")}`;

async function checkPrefix(supabase: Supabase, prefix: string) {
  const like = `${prefix}-%`;
  const [{ count: total }, { count: cancelled }, { data: top }] = await Promise.all([
    supabase.from("tax_invoices").select("*", { count: "exact", head: true }).like("tax_invoice_number", like),
    supabase.from("tax_invoices").select("*", { count: "exact", head: true }).like("tax_invoice_number", like).eq("is_cancelled", true),
    supabase.from("tax_invoices").select("tax_invoice_number").like("tax_invoice_number", like).order("tax_invoice_number", { ascending: false }).limit(1),
  ]);
  const count = total ?? 0;
  const last = Number(NUMBER_RE.exec(top?.[0]?.tax_invoice_number ?? "")?.[2] ?? 0);

  // Numbers are unique, so "how many exist == the highest number" means 1..last
  // are all there. (Ordering by text only matches the numeric order while the
  // numbers have at most 4 digits, hence the < 10000 guard; beyond that we scan.)
  if (count === last && last < 10000) return { prefix, count, cancelled: cancelled ?? 0, last, missing: [] as number[] };

  const seen = new Set<number>();
  for (let from = 0; ; from += PAGE) {
    const { data } = await supabase
      .from("tax_invoices")
      .select("tax_invoice_number")
      .like("tax_invoice_number", like)
      .order("tax_invoice_number")
      .range(from, from + PAGE - 1);
    for (const row of data ?? []) {
      const n = Number(NUMBER_RE.exec(row.tax_invoice_number)?.[2]);
      if (Number.isFinite(n)) seen.add(n);
    }
    if (!data || data.length < PAGE) break;
  }
  let max = 0;
  for (const n of seen) if (n > max) max = n;
  const missing: number[] = [];
  for (let n = 1; n <= max; n++) if (!seen.has(n)) missing.push(n);
  return { prefix, count, cancelled: cancelled ?? 0, last: max, missing };
}

export async function NumberContinuity({ prefixes }: { prefixes: string[] }) {
  if (prefixes.length === 0) return null;
  const supabase = await createClient();
  const results = (await Promise.all(prefixes.map((p) => checkPrefix(supabase, p)))).filter((r) => r.count > 0);
  if (results.length === 0) return null;

  return (
    <div className="mt-4 space-y-2">
      {results.map((r) =>
        r.missing.length === 0 ? (
          <p key={r.prefix} className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-800">
            เลขที่ <span className="font-mono">{format(r.prefix, 1)}</span> – <span className="font-mono">{format(r.prefix, r.last)}</span>{" "}
            ต่อเนื่องครบทุกเลข ไม่มีเลขขาด ({r.count.toLocaleString()} ใบ
            {r.cancelled > 0 && ` · ยกเลิก ${r.cancelled.toLocaleString()} ใบ — เลขที่ยกเลิกยังเก็บไว้ในระบบ ไม่นำมาใช้ซ้ำ`})
          </p>
        ) : (
          <p key={r.prefix} className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900">
            พบเลขที่ขาดหาย ({r.prefix}):{" "}
            <span className="font-mono">
              {r.missing.slice(0, 20).map((n) => format(r.prefix, n)).join(", ")}
              {r.missing.length > 20 && ` … และอีก ${r.missing.length - 20} เลข`}
            </span>{" "}
            — กรุณาแจ้งผู้ดูแลระบบ
          </p>
        ),
      )}
    </div>
  );
}
