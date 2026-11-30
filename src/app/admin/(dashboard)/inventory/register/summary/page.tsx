import Link from "next/link";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faChevronLeft, faChevronRight, faFileExcel, faPrint, faTriangleExclamation } from "@fortawesome/free-solid-svg-icons";
import { createClient } from "@/lib/supabase/server";
import { formatMoney, thaiDate, thaiMonth } from "@/lib/thai-money";
import { secondaryButtonClassName } from "@/lib/ui-classes";
import { formatQty } from "../../labels";
import { KIND_BADGE, REGISTER_CATEGORIES, registerCategory } from "../categories";
import { loadOverview, overviewMonth, shiftMonth } from "../overview";
import { RegisterTabs } from "../register-tabs";

export default async function StockRegisterSummaryPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const params = await searchParams;
  const month = overviewMonth(params.month);
  const supabase = await createClient();

  const [{ rows, negatives }, { data: recent }] = await Promise.all([
    loadOverview(supabase, month),
    supabase
      .from("stock_register_ledger")
      .select("*")
      .eq("is_cancelled", false)
      .order("entry_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(10),
  ]);

  // money only means something for the groups that record a price (หมวด 1-3)
  const stockRows = rows.filter((r) => registerCategory(r.key)?.kind === "stock");
  const totalValue = stockRows.reduce((sum, r) => sum + r.balanceValue, 0);
  const monthIn = stockRows.reduce((sum, r) => sum + r.monthIn, 0);
  const monthOut = stockRows.reduce((sum, r) => sum + r.monthOut, 0);
  const items = rows.reduce((sum, r) => sum + r.items, 0);
  const lines = rows.reduce((sum, r) => sum + r.monthLines, 0);

  const kpis = [
    { label: "มูลค่าคงเหลือรวม (หมวด 1-3)", value: formatMoney(totalValue), hint: "ก่อน VAT" },
    { label: "มูลค่ารับเข้าเดือนนี้", value: formatMoney(monthIn), hint: "หมวด 1-3" },
    { label: "มูลค่าจ่ายออกเดือนนี้", value: formatMoney(monthOut), hint: "หมวด 1-3" },
    { label: "รายการสินค้า / วัสดุ", value: items.toLocaleString(), hint: `บันทึกเดือนนี้ ${lines.toLocaleString()} รายการ` },
  ];
  const href = (m: string) => `/admin/inventory/register/summary?month=${m}`;
  const categoryName = (key: string) => {
    const c = registerCategory(key);
    return c ? `หมวด ${c.no}: ${c.label}` : key;
  };

  return (
    <div>
      <RegisterTabs current="summary" />
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-teal-950">สรุปภาพรวมทะเบียนสต๊อก</h2>
          <p className="mt-1 text-sm text-teal-700">ยอดคงเหลือและความเคลื่อนไหวของทั้ง 5 หมวด — ยอดคงเหลือนับถึงปัจจุบัน ส่วนรับเข้า/จ่ายออกนับเฉพาะเดือนที่เลือก</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href="/admin/inventory/register/export" className={`${secondaryButtonClassName} inline-flex items-center gap-2`}>
            <FontAwesomeIcon icon={faFileExcel} className="text-emerald-600" />
            ส่งออก Excel
          </a>
          <Link
            href={`/admin/print/inventory/stock-register?view=overview&month=${month}`}
            target="_blank"
            className={`${secondaryButtonClassName} inline-flex items-center gap-2`}
          >
            <FontAwesomeIcon icon={faPrint} />
            พิมพ์
          </Link>
        </div>
      </div>

      <div className="mt-5 flex items-center gap-2">
        <Link href={href(shiftMonth(month, -1))} className="rounded-lg border border-teal-200 bg-white p-2 text-teal-700 hover:bg-teal-50" aria-label="เดือนก่อน">
          <FontAwesomeIcon icon={faChevronLeft} className="w-3" />
        </Link>
        <span className="min-w-36 text-center font-medium text-teal-900">{thaiMonth(month)}</span>
        <Link href={href(shiftMonth(month, 1))} className="rounded-lg border border-teal-200 bg-white p-2 text-teal-700 hover:bg-teal-50" aria-label="เดือนถัดไป">
          <FontAwesomeIcon icon={faChevronRight} className="w-3" />
        </Link>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((k) => (
          <div key={k.label} className="rounded-2xl border border-teal-100 bg-white p-4 shadow-sm">
            <p className="text-xs font-medium text-teal-600">{k.label}</p>
            <p className="mt-1 text-2xl font-semibold text-teal-950">{k.value}</p>
            <p className="mt-0.5 text-xs text-teal-500">{k.hint}</p>
          </div>
        ))}
      </div>

      {negatives.length > 0 && (
        <div className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <p className="flex items-center gap-2 font-semibold">
            <FontAwesomeIcon icon={faTriangleExclamation} />
            มี {negatives.length} รายการที่ยอดคงเหลือติดลบ — ตรวจสอบรายการรับเข้า/จ่ายออก
          </p>
          <ul className="mt-2 space-y-1">
            {negatives.map((n) => (
              <li key={`${n.category}-${n.item_code}`}>
                <Link href={`/admin/inventory/register?cat=${n.category}&q=${encodeURIComponent(n.item_code)}`} className="underline">
                  {n.item_code} · {n.item_name}
                </Link>{" "}
                ({categoryName(n.category)}) คงเหลือ {formatQty(n.balance_qty)} {n.unit}
              </li>
            ))}
          </ul>
        </div>
      )}

      <h3 className="mt-8 text-base font-semibold text-teal-950">สรุปแยกตามหมวด</h3>
      <div className="mt-3 overflow-x-auto rounded-2xl border border-teal-100 bg-white shadow-sm">
        <table className="stack-table w-full text-sm md:min-w-[900px]">
          <thead>
            <tr className="border-b border-teal-100 bg-linear-to-r from-teal-50 to-cyan-50 text-left text-xs font-medium uppercase text-teal-700">
              <th className="px-4 py-3">หมวด</th>
              <th className="px-4 py-3 text-right">รายการ</th>
              <th className="px-4 py-3 text-right">มูลค่าคงเหลือ</th>
              <th className="px-4 py-3 text-right">มูลค่ารับเข้า ({thaiMonth(month).split(" ")[0]})</th>
              <th className="px-4 py-3 text-right">มูลค่าจ่ายออก ({thaiMonth(month).split(" ")[0]})</th>
              <th className="px-4 py-3 text-right">บันทึกในเดือน</th>
              <th className="px-4 py-3">บันทึกล่าสุด</th>
              <th className="px-4 py-3 text-right">ติดลบ</th>
            </tr>
          </thead>
          <tbody>
            {REGISTER_CATEGORIES.map((c) => {
              const r = rows.find((x) => x.key === c.key)!;
              const money = c.kind === "stock";
              const badge = KIND_BADGE[c.kind];
              return (
                <tr key={c.key} className="border-t border-teal-100 hover:bg-teal-50">
                  <td data-label="หมวด" className="px-4 py-3">
                    <Link href={`/admin/inventory/register?cat=${c.key}`} className="flex items-center gap-2 font-medium text-teal-900 hover:text-orange-600">
                      <FontAwesomeIcon icon={c.icon} className={c.kind === "stock" ? "text-emerald-600" : "text-orange-500"} />
                      หมวด {c.no}: {c.label}
                    </Link>
                    <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-medium ${badge.className}`}>{badge.label}</span>
                  </td>
                  <td data-label="รายการ" className="whitespace-nowrap px-4 py-3 text-right">{r.items.toLocaleString()}</td>
                  <td data-label="มูลค่าคงเหลือ" className="whitespace-nowrap px-4 py-3 text-right font-semibold text-teal-950">{money ? formatMoney(r.balanceValue) : "-"}</td>
                  <td data-label="มูลค่ารับเข้า" className="whitespace-nowrap px-4 py-3 text-right text-emerald-700">{money ? formatMoney(r.monthIn) : "-"}</td>
                  <td data-label="มูลค่าจ่ายออก" className="whitespace-nowrap px-4 py-3 text-right text-orange-600">{money ? formatMoney(r.monthOut) : "-"}</td>
                  <td data-label="บันทึกในเดือน" className="whitespace-nowrap px-4 py-3 text-right">{r.monthLines.toLocaleString()}</td>
                  <td data-label="บันทึกล่าสุด" className="whitespace-nowrap px-4 py-3 text-teal-700">{r.lastEntry ? thaiDate(r.lastEntry, true) : "-"}</td>
                  <td data-label="ติดลบ" className={`whitespace-nowrap px-4 py-3 text-right ${r.negative ? "font-semibold text-rose-600" : "text-teal-400"}`}>{r.negative || "-"}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t border-teal-200 bg-teal-50/60 text-sm font-semibold text-teal-950">
              <td className="px-4 py-3">รวมหมวด 1-3</td>
              <td className="px-4 py-3 text-right">{stockRows.reduce((s, r) => s + r.items, 0).toLocaleString()}</td>
              <td className="px-4 py-3 text-right">{formatMoney(totalValue)}</td>
              <td className="px-4 py-3 text-right">{formatMoney(monthIn)}</td>
              <td className="px-4 py-3 text-right">{formatMoney(monthOut)}</td>
              <td className="px-4 py-3 text-right">{stockRows.reduce((s, r) => s + r.monthLines, 0).toLocaleString()}</td>
              <td colSpan={2} />
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="mt-2 text-xs text-teal-500">หมวด 4-5 เป็นทะเบียนควบคุม — ดูจำนวนและยอดคงเหลือรายรหัสในหน้าของหมวดนั้น จึงไม่คิดมูลค่ารวม</p>

      <h3 className="mt-8 text-base font-semibold text-teal-950">รายการล่าสุด</h3>
      <div className="mt-3 overflow-x-auto rounded-2xl border border-teal-100 bg-white shadow-sm">
        <table className="stack-table w-full text-sm md:min-w-[760px]">
          <thead>
            <tr className="border-b border-teal-100 bg-linear-to-r from-teal-50 to-cyan-50 text-left text-xs font-medium uppercase text-teal-700">
              <th className="px-4 py-3">วันที่</th>
              <th className="px-4 py-3">หมวด</th>
              <th className="px-4 py-3">รหัส</th>
              <th className="px-4 py-3">รายการสินค้า</th>
              <th className="px-4 py-3 text-right">รับเข้า</th>
              <th className="px-4 py-3 text-right">จ่ายออก</th>
              <th className="px-4 py-3 text-right">คงเหลือ</th>
            </tr>
          </thead>
          <tbody>
            {(recent ?? []).map((e) => (
              <tr key={e.id} className="border-t border-teal-100 hover:bg-teal-50">
                <td data-label="วันที่" className="whitespace-nowrap px-4 py-3 text-teal-700">{thaiDate(e.entry_date, true)}</td>
                <td data-label="หมวด" className="px-4 py-3 text-teal-700">{categoryName(e.category)}</td>
                <td data-label="รหัส" className="whitespace-nowrap px-4 py-3 font-medium text-teal-800">{e.item_code}</td>
                <td data-label="รายการสินค้า" className="px-4 py-3 text-teal-900">{e.item_name}</td>
                <td data-label="รับเข้า" className="whitespace-nowrap px-4 py-3 text-right text-emerald-700">{e.qty_in > 0 ? `${formatQty(e.qty_in)} ${e.unit}` : "-"}</td>
                <td data-label="จ่ายออก" className="whitespace-nowrap px-4 py-3 text-right text-orange-600">{e.qty_out > 0 ? `${formatQty(e.qty_out)} ${e.unit}` : "-"}</td>
                <td data-label="คงเหลือ" className={`whitespace-nowrap px-4 py-3 text-right font-semibold ${e.balance_qty < 0 ? "text-rose-600" : "text-teal-950"}`}>
                  {formatQty(e.balance_qty)} {e.unit}
                </td>
              </tr>
            ))}
            {(recent ?? []).length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-6 text-center text-teal-400">
                  ยังไม่มีรายการ — เริ่มบันทึกได้ที่แท็บ &quot;บันทึกรายการ&quot;
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
