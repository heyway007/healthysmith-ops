import { createClient } from "@/lib/supabase/server";

// Running-number check for the tax invoice list.
//
// A cancelled invoice gives its number back: the invoices after it move up
// (migrations 0033/0034), so a number can appear twice -- once on the
// cancelled document, once on an active one -- and the รหัสเอกสาร tells them
// apart. What must never happen is a number missing altogether: the numbers
// of a prefix (e.g. TX26) run 1..N.
// This says so on the page, and lists any hole, so the accountants don't have
// to count by hand. Numbers look like TX26-0001: prefix = type + year.

const NUMBER_RE = /^(.+)-(\d+)$/;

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

type Check = { total: number; distinct: number; cancelled: number; last: number; missing: number[] };

export async function NumberContinuity({ prefixes }: { prefixes: string[] }) {
  if (prefixes.length === 0) return null;
  const supabase = await createClient();
  const results = (
    await Promise.all(
      prefixes.map(async (prefix) => {
        const { data } = await supabase.rpc("tax_invoice_number_check", { p_prefix: prefix });
        return data ? { prefix, ...(data as unknown as Check) } : null;
      }),
    )
  ).filter((r): r is { prefix: string } & Check => r !== null && r.total > 0);
  if (results.length === 0) return null;

  return (
    <div className="mt-4 space-y-2">
      {results.map((r) => {
        const reused = r.total - r.distinct; // documents sharing a number with another
        return r.missing.length === 0 ? (
          <p key={r.prefix} className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-800">
            เลขที่ <span className="font-mono">{format(r.prefix, 1)}</span> – <span className="font-mono">{format(r.prefix, r.last)}</span>{" "}
            ต่อเนื่องครบทุกเลข ไม่มีเลขขาด ({r.total.toLocaleString()} ใบ
            {r.cancelled > 0 && ` · ยกเลิก ${r.cancelled.toLocaleString()} ใบ — เก็บไว้ในระบบ`}
            {reused > 0 && ` · ${reused.toLocaleString()} ใบใช้เลขเดียวกับใบที่ยกเลิก — แยกกันด้วยรหัสเอกสาร`})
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
        );
      })}
    </div>
  );
}
