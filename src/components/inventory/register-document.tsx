import type { Database } from "@/types/database.types";
import { formatMoney } from "@/lib/thai-money";
import { bangkokDate, formatQty } from "@/app/admin/(dashboard)/inventory/labels";
import { registerCategory } from "@/app/admin/(dashboard)/inventory/register/categories";
import { CancelledStamp } from "@/components/inventory/cancelled-stamp";
import { RegisterCategoryBox } from "@/components/inventory/register-category-box";
import { DocHeader, DocSheet, DocSignatures, docDate } from "@/components/inventory/stock-document";

type Company = Database["public"]["Tables"]["companies"]["Row"];
type Line = Database["public"]["Tables"]["stock_register_entries"]["Row"];

/** The form is padded with empty rows up to this many, like a paper form. */
const MIN_ROWS = 10;

const price = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 });

// "จำนวนรับเข้า" -> "รับเข้า": the column group already says จำนวน
const short = (label: string) => label.replace(/^จำนวน\s*/, "");

// column widths (mm); the item name column (null) takes what is left of the 186 mm
const STOCK_COLS = [10, 21, null, 15, 16, 22, 19, 23, 23];
const CONTROL_COLS = [11, 26, null, 16, 26, 26];

const tableClassName =
  "mt-4 w-full table-fixed border-collapse border-2 border-black " +
  "[&_td]:border [&_td]:border-black [&_td]:px-1.5 [&_td]:py-1 [&_td]:align-middle " +
  "[&_th]:border [&_th]:border-black [&_th]:bg-gray-100 [&_th]:px-1 [&_th]:py-1.5 [&_th]:text-center [&_th]:text-[11px] [&_th]:font-semibold [&_th]:leading-tight";

/**
 * ใบทะเบียนสต๊อก: one A4 sheet for the lines posted under one document number.
 * Company and number / date on top, then one frame with the title and the
 * stock-type check boxes, the item table (padded with empty rows), the remark
 * and the signatures. A cancelled document carries the big red stamp.
 */
export function RegisterDocumentSheet({ company, number, lines }: { company: Company | null; number: string; lines: Line[] }) {
  const first = lines[0];
  const category = registerCategory(first.category);
  const showValue = category?.kind === "stock";
  const cancelled = first.is_cancelled ? first : null;
  const sumIn = lines.reduce((s, r) => s + r.qty_in * r.unit_price, 0);
  const sumOut = lines.reduce((s, r) => s + r.qty_out * r.unit_price, 0);
  const columns = showValue ? 9 : 6;
  const blanks = Math.max(0, MIN_ROWS - lines.length);

  return (
    <DocSheet label={number}>
      <DocHeader company={company} title="ใบทะเบียนสต๊อก" titleEn="STOCK REGISTER" number={number} date={first.entry_date} showTitle={false} />
      {cancelled && (
        <CancelledStamp
          date={cancelled.cancelled_at ? docDate(bangkokDate(cancelled.cancelled_at)) : undefined}
          reason={cancelled.cancel_reason ?? undefined}
        />
      )}
      <RegisterCategoryBox selected={first.category} title="ใบทะเบียนสต๊อก" titleEn="STOCK REGISTER" />

      <table className={tableClassName}>
        <colgroup>
          {(showValue ? STOCK_COLS : CONTROL_COLS).map((w, i) => (
            <col key={i} style={w ? { width: `${w}mm` } : undefined} />
          ))}
        </colgroup>
        <thead>
          <tr>
            <th rowSpan={2} className="whitespace-nowrap">ลำดับ</th>
            <th rowSpan={2}>รหัส</th>
            <th rowSpan={2}>รายการสินค้า</th>
            <th rowSpan={2} className="whitespace-nowrap">หน่วยนับ</th>
            <th colSpan={2}>จำนวน</th>
            {showValue && (
              <th rowSpan={2}>
                ราคา/หน่วย
                <span className="block text-[10px] font-normal">(ก่อน VAT)</span>
              </th>
            )}
            {showValue && <th colSpan={2}>มูลค่า (บาท)</th>}
          </tr>
          <tr>
            <th className="whitespace-nowrap">{short(category?.inLabel ?? "รับเข้า")}</th>
            <th className="whitespace-nowrap">{short(category?.outLabel ?? "จ่ายออก")}</th>
            {showValue && <th className="whitespace-nowrap">รับเข้า</th>}
            {showValue && <th className="whitespace-nowrap">จ่ายออก</th>}
          </tr>
        </thead>
        <tbody>
          {lines.map((r, n) => (
            <tr key={r.id} className="print-avoid-break h-[8.5mm]">
              <td className="text-center">{n + 1}</td>
              <td>{r.item_code}</td>
              <td>{r.item_name}</td>
              <td className="text-center">{r.unit}</td>
              <td className="text-right tabular-nums">{r.qty_in > 0 ? formatQty(r.qty_in) : ""}</td>
              <td className="text-right tabular-nums">{r.qty_out > 0 ? formatQty(r.qty_out) : ""}</td>
              {showValue && <td className="text-right tabular-nums">{price(r.unit_price)}</td>}
              {showValue && <td className="text-right tabular-nums">{r.qty_in > 0 ? formatMoney(r.qty_in * r.unit_price) : ""}</td>}
              {showValue && <td className="text-right tabular-nums">{r.qty_out > 0 ? formatMoney(r.qty_out * r.unit_price) : ""}</td>}
            </tr>
          ))}
          {Array.from({ length: blanks }, (_, i) => (
            <tr key={`blank-${i}`} className="h-[8.5mm]" aria-hidden>
              {Array.from({ length: columns }, (_, c) => (
                <td key={c} />
              ))}
            </tr>
          ))}
        </tbody>
        {showValue && (
          <tfoot>
            <tr className="h-[8.5mm] bg-gray-100 font-semibold">
              <td colSpan={4}>รวม {lines.length.toLocaleString()} รายการ</td>
              <td colSpan={3} className="text-right">
                รวมมูลค่า (ก่อน VAT)
              </td>
              <td className="text-right tabular-nums">{formatMoney(sumIn)}</td>
              <td className="text-right tabular-nums">{formatMoney(sumOut)}</td>
            </tr>
          </tfoot>
        )}
      </table>

      <section className="mt-3 min-h-[20mm] border-2 border-black px-3 py-2">
        <p className="text-[11px] font-semibold">หมายเหตุ</p>
        {first.note && <p className="mt-0.5 whitespace-pre-line">{first.note}</p>}
      </section>

      <DocSignatures labels={["ผู้บันทึก", "ผู้ตรวจสอบ", "ผู้อนุมัติ"]} />
    </DocSheet>
  );
}
