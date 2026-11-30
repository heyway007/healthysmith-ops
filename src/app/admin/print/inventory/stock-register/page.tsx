import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { logAuditEvent } from "@/lib/audit";
import { bangkokToday, formatMoney, thaiDate, thaiMonth } from "@/lib/thai-money";
import { PrintBar } from "@/components/inventory/print-bar";
import { RegisterCategoryBox } from "@/components/inventory/register-category-box";
import { DocHeader, DocInfo, DocSignatures, docDate, docTableClassName } from "@/components/inventory/stock-document";
import { formatQty } from "@/app/admin/(dashboard)/inventory/labels";
import { loadOverview, overviewMonth } from "@/app/admin/(dashboard)/inventory/register/overview";
import { KIND_BADGE, REGISTER_CATEGORIES, registerCategory } from "@/app/admin/(dashboard)/inventory/register/categories";
import { registerSearchFilter } from "@/app/admin/(dashboard)/inventory/register/search";

const price = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 });

// ทะเบียนสต๊อก: the stock register of one category on a landscape A4 -- either the balance
// per item (`view=summary`, default) or every movement with its running balance
// (`view=movements`). ?q= limits the movements the same way as the page.
export default async function PrintStockRegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ cat?: string; q?: string; view?: string; month?: string }>;
}) {
  const params = await searchParams;
  if (params.view === "overview") return <PrintOverview month={overviewMonth(params.month)} />;
  const category = registerCategory(params.cat) ?? REGISTER_CATEGORIES[0];
  const q = (params.q ?? "").trim();
  const view = params.view === "movements" ? "movements" : "summary";
  const showValue = category.kind === "stock";
  const supabase = await createClient();

  let ledgerQuery = supabase
    .from("stock_register_ledger")
    .select("*")
    .eq("category", category.key)
    .order("entry_date")
    .order("created_at")
    .order("line_no")
    .limit(10000);
  const filter = registerSearchFilter(q);
  if (filter) ledgerQuery = ledgerQuery.or(filter);
  const [{ data: company }, { data: balances }, { data: ledger }] = await Promise.all([
    supabase.from("companies").select("*").order("created_at").limit(1).maybeSingle(),
    supabase.from("stock_register_balances").select("*").eq("category", category.key).order("item_code"),
    view === "movements" ? ledgerQuery : Promise.resolve({ data: [] }),
  ]);
  const rowCount = view === "movements" ? (ledger ?? []).length : (balances ?? []).length;

  await logAuditEvent("data.export", {
    details: { document: "stock_register", format: "print", category: category.key, view, q, rows: rowCount },
  });

  const other = new URLSearchParams({ cat: category.key, view: view === "summary" ? "movements" : "summary" });
  if (q) other.set("q", q);
  const total = (balances ?? []).reduce((sum, b) => sum + b.balance_value, 0);
  const num = "whitespace-nowrap text-right";

  return (
    <>
      {/* wider than the portrait A4 the other printouts use */}
      <style>{`@page { size: A4 landscape; margin: 10mm; }`}</style>
      <PrintBar summary={`หมวด ${category.no}: ${category.label} · ${rowCount} รายการ`} canPrint={rowCount > 0}>
        <Link
          href={`/admin/print/inventory/stock-register?${other}`}
          replace
          className="rounded-lg border border-teal-200 px-3 py-1.5 text-sm text-teal-700 hover:bg-teal-50"
        >
          {view === "summary" ? "พิมพ์รายการเคลื่อนไหวแทน" : "พิมพ์สรุปยอดคงเหลือแทน"}
        </Link>
      </PrintBar>
      <main className="py-6 print:py-0">
        <div className="mx-auto mb-6 w-[297mm] max-w-full bg-white p-[10mm] shadow-md print:mb-0 print:w-auto print:p-0 print:shadow-none">
          <article className="relative mx-auto flex min-h-[185mm] w-full max-w-[277mm] flex-col text-[12px] leading-snug text-black">
            <DocHeader
              company={company}
              title="ทะเบียนสต๊อก"
              titleEn="STOCK REGISTER"
              number={`หมวด ${category.no}`}
              date={bangkokToday()}
              showTitle={false}
            />
            <RegisterCategoryBox selected={category.key} title="ทะเบียนสต๊อก" titleEn="STOCK REGISTER" columns={5} />
            <DocInfo
              rows={[
                ["รายงาน", view === "summary" ? "สรุปยอดคงเหลือแยกตามรายการ" : "รายการเคลื่อนไหว พร้อมยอดคงเหลือสะสม"],
                ["เฉพาะที่ค้นหา", q || null],
              ]}
            />

            {view === "summary" ? (
              <table className={docTableClassName}>
                <thead>
                  <tr>
                    <th className="w-[12mm]">ลำดับ</th>
                    <th className="w-[34mm]">รหัสสินค้า / วัสดุ</th>
                    <th>รายการสินค้า</th>
                    <th className="w-[18mm]">หน่วยนับ</th>
                    <th className="w-[26mm]">รับเข้ารวม</th>
                    <th className="w-[26mm]">จ่ายออกรวม</th>
                    <th className="w-[26mm]">คงเหลือ</th>
                    {showValue && <th className="w-[28mm]">ราคาล่าสุด</th>}
                    {showValue && <th className="w-[32mm]">มูลค่าคงเหลือ</th>}
                  </tr>
                </thead>
                <tbody>
                  {(balances ?? []).map((b, n) => (
                    <tr key={b.item_code} className="print-avoid-break">
                      <td className="text-center">{n + 1}</td>
                      <td>{b.item_code}</td>
                      <td>{b.item_name}</td>
                      <td className="text-center">{b.unit}</td>
                      <td className={num}>{formatQty(b.qty_in)}</td>
                      <td className={num}>{formatQty(b.qty_out)}</td>
                      <td className={`${num} font-semibold`}>{formatQty(b.balance_qty)}</td>
                      {showValue && <td className={num}>{price(b.last_unit_price)}</td>}
                      {showValue && <td className={num}>{formatMoney(b.balance_value)}</td>}
                    </tr>
                  ))}
                  {(balances ?? []).length === 0 && (
                    <tr>
                      <td colSpan={showValue ? 9 : 7} className="text-center text-gray-500">
                        ยังไม่มีรายการในหมวดนี้
                      </td>
                    </tr>
                  )}
                </tbody>
                {showValue && (balances ?? []).length > 0 && (
                  <tfoot>
                    <tr className="font-semibold">
                      <td colSpan={8} className="text-right">
                        มูลค่าคงเหลือรวม (ก่อน VAT)
                      </td>
                      <td className={num}>{formatMoney(total)}</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            ) : (
              <table className={docTableClassName}>
                <thead>
                  <tr>
                    <th className="w-[22mm]">วันที่</th>
                    <th className="w-[24mm]">เลขที่เอกสาร</th>
                    <th className="w-[28mm]">รหัส</th>
                    <th>รายการสินค้า</th>
                    <th className="w-[14mm]">หน่วย</th>
                    <th className="w-[20mm]">{category.inLabel}</th>
                    <th className="w-[20mm]">{category.outLabel}</th>
                    <th className="w-[20mm]">คงเหลือ</th>
                    {showValue && <th className="w-[20mm]">ราคา/หน่วย</th>}
                    {showValue && <th className="w-[24mm]">มูลค่ารับเข้า</th>}
                    {showValue && <th className="w-[24mm]">มูลค่าจ่ายออก</th>}
                    {showValue && <th className="w-[26mm]">มูลค่าคงเหลือ</th>}
                    {!showValue && <th className="w-[50mm]">หมายเหตุ</th>}
                  </tr>
                </thead>
                <tbody>
                  {(ledger ?? []).map((e) => {
                    // a cancelled line is struck through, except its red "ยกเลิก" mark and reason
                    const strike = e.is_cancelled ? "line-through text-gray-500" : "";
                    return (
                      <tr key={e.id} className="print-avoid-break">
                        <td className={`whitespace-nowrap text-center ${strike}`}>{docDate(e.entry_date)}</td>
                        <td className="whitespace-nowrap text-center">{e.doc_number}</td>
                        <td className={strike}>{e.item_code}</td>
                        <td>
                          <span className={strike}>{e.item_name}</span>
                          {e.is_cancelled && (
                            <>
                              <span className="ml-2 inline-block rounded border-2 border-rose-600 px-1.5 text-[11px] font-bold leading-tight text-rose-600">
                                ยกเลิก
                              </span>
                              <span className="block text-[10px] text-rose-600">
                                เหตุผล: {e.cancel_reason}
                                {e.cancelled_at && ` · ${docDate(e.cancelled_at)}`}
                              </span>
                            </>
                          )}
                          {showValue && e.note && <span className="block text-[10px]">{e.note}</span>}
                        </td>
                        <td className={`text-center ${strike}`}>{e.unit}</td>
                        <td className={`${num} ${strike}`}>{e.qty_in > 0 ? formatQty(e.qty_in) : ""}</td>
                        <td className={`${num} ${strike}`}>{e.qty_out > 0 ? formatQty(e.qty_out) : ""}</td>
                        <td className={`${num} font-semibold`}>{e.is_cancelled ? "" : formatQty(e.balance_qty)}</td>
                        {showValue && <td className={`${num} ${strike}`}>{price(e.unit_price)}</td>}
                        {showValue && <td className={`${num} ${strike}`}>{e.qty_in > 0 ? formatMoney(e.value_in) : ""}</td>}
                        {showValue && <td className={`${num} ${strike}`}>{e.qty_out > 0 ? formatMoney(e.value_out) : ""}</td>}
                        {showValue && <td className={num}>{e.is_cancelled ? "" : formatMoney(e.balance_value)}</td>}
                        {!showValue && <td className="whitespace-pre-line text-[11px]">{e.note}</td>}
                      </tr>
                    );
                  })}
                  {(ledger ?? []).length === 0 && (
                    <tr>
                      <td colSpan={showValue ? 12 : 9} className="text-center text-gray-500">
                        ไม่พบรายการ
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            )}
            {view === "movements" && (ledger ?? []).some((e) => e.is_cancelled) && (
              <p className="mt-2 text-[11px] text-rose-600">* รายการที่ระบุ &quot;ยกเลิก&quot; ไม่นับรวมในยอดคงเหลือและมูลค่า</p>
            )}

            <DocSignatures labels={["ผู้บันทึก", "ผู้ตรวจสอบ", "ผู้อนุมัติ"]} />
          </article>
        </div>
      </main>
    </>
  );
}

/** สรุปภาพรวม: one line per category (same figures as the summary page). */
async function PrintOverview({ month }: { month: string }) {
  const supabase = await createClient();
  const [{ data: company }, { rows, negatives }] = await Promise.all([
    supabase.from("companies").select("*").order("created_at").limit(1).maybeSingle(),
    loadOverview(supabase, month),
  ]);
  const stockRows = rows.filter((r) => registerCategory(r.key)?.kind === "stock");
  const sum = (f: (r: (typeof rows)[number]) => number) => stockRows.reduce((s, r) => s + f(r), 0);
  const num = "whitespace-nowrap text-right";

  await logAuditEvent("data.export", {
    details: { document: "stock_register", format: "print", view: "overview", month, rows: rows.length },
  });

  return (
    <>
      <style>{`@page { size: A4 landscape; margin: 10mm; }`}</style>
      <PrintBar summary={`สรุปภาพรวมทะเบียนสต๊อก · ${thaiMonth(month)}`} canPrint />
      <main className="py-6 print:py-0">
        <div className="mx-auto mb-6 w-[297mm] max-w-full bg-white p-[10mm] shadow-md print:mb-0 print:w-auto print:p-0 print:shadow-none">
          <article className="relative mx-auto flex min-h-[185mm] w-full max-w-[277mm] flex-col text-[12px] leading-snug text-black">
            <DocHeader company={company} title="สรุปทะเบียนสต๊อก" titleEn="STOCK REGISTER SUMMARY" number={thaiMonth(month)} date={bangkokToday()} />
            <DocInfo
              rows={[
                ["รายงาน", "สรุปภาพรวมแยกตามหมวด (ยอดคงเหลือนับถึงวันที่พิมพ์ รับเข้า/จ่ายออกนับเฉพาะเดือนที่เลือก)"],
                ["หมายเหตุ", "หมวด 4-5 เป็นทะเบียนควบคุมจำนวน ไม่คิดมูลค่า"],
              ]}
            />
            <table className={docTableClassName}>
              <thead>
                <tr>
                  <th>หมวด</th>
                  <th className="w-[22mm]">ประเภท</th>
                  <th className="w-[18mm]">รายการ</th>
                  <th className="w-[34mm]">มูลค่าคงเหลือ</th>
                  <th className="w-[34mm]">มูลค่ารับเข้า (เดือน)</th>
                  <th className="w-[34mm]">มูลค่าจ่ายออก (เดือน)</th>
                  <th className="w-[22mm]">บันทึกในเดือน</th>
                  <th className="w-[24mm]">บันทึกล่าสุด</th>
                  <th className="w-[16mm]">ติดลบ</th>
                </tr>
              </thead>
              <tbody>
                {REGISTER_CATEGORIES.map((c) => {
                  const r = rows.find((x) => x.key === c.key)!;
                  const money = c.kind === "stock";
                  return (
                    <tr key={c.key} className="print-avoid-break">
                      <td>
                        หมวด {c.no}: {c.label}
                      </td>
                      <td className="text-center">{KIND_BADGE[c.kind].label}</td>
                      <td className={num}>{r.items.toLocaleString()}</td>
                      <td className={`${num} font-semibold`}>{money ? formatMoney(r.balanceValue) : "-"}</td>
                      <td className={num}>{money ? formatMoney(r.monthIn) : "-"}</td>
                      <td className={num}>{money ? formatMoney(r.monthOut) : "-"}</td>
                      <td className={num}>{r.monthLines.toLocaleString()}</td>
                      <td className="whitespace-nowrap text-center">{r.lastEntry ? thaiDate(r.lastEntry, true) : "-"}</td>
                      <td className={num}>{r.negative || "-"}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="font-semibold">
                  <td colSpan={2} className="text-right">
                    รวมหมวด 1-3 (ก่อน VAT)
                  </td>
                  <td className={num}>{sum((r) => r.items).toLocaleString()}</td>
                  <td className={num}>{formatMoney(sum((r) => r.balanceValue))}</td>
                  <td className={num}>{formatMoney(sum((r) => r.monthIn))}</td>
                  <td className={num}>{formatMoney(sum((r) => r.monthOut))}</td>
                  <td className={num}>{sum((r) => r.monthLines).toLocaleString()}</td>
                  <td colSpan={2} />
                </tr>
              </tfoot>
            </table>
            {negatives.length > 0 && (
              <p className="mt-3">
                <span className="font-semibold">รายการที่ยอดคงเหลือติดลบ:</span>{" "}
                {negatives.map((n) => `${n.item_code} ${n.item_name} (${formatQty(n.balance_qty)} ${n.unit})`).join(", ")}
              </p>
            )}
            <DocSignatures labels={["ผู้จัดทำ", "ผู้ตรวจสอบ", "ผู้อนุมัติ"]} />
          </article>
        </div>
      </main>
    </>
  );
}
