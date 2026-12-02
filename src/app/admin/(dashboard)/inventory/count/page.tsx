import Link from "next/link";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faPrint } from "@fortawesome/free-solid-svg-icons";
import { FilterField, ListFilterForm } from "@/components/ui/list-filter";
import { selectClassName } from "@/lib/ui-classes";
import { Dot, Notice, PageHeader, cardClass, primaryButtonClass, quietButtonClass, tableWrapClass, theadClass } from "@/components/inventory/ui";
import { createClient } from "@/lib/supabase/server";
import { Field } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { bangkokToday } from "@/components/holidays/holiday-views";
import { postStockCount } from "../movements/actions";
import { PRODUCT_TYPES, formatQty, productSearchFilter } from "../labels";
import { expiryStatus, shortDate, UNLOTTED_LABEL, type LotOption } from "@/components/inventory/lots";
import { expandForCount } from "../count-rows";
import { CountScanner } from "./count-scanner";

export default async function StockCountPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; type?: string; error?: string; done?: string; doc?: string }>;
}) {
  const params = await searchParams;
  const q = params.q?.trim() ?? "";
  const type = params.type && params.type in PRODUCT_TYPES ? params.type : "";
  const supabase = await createClient();

  let query = supabase
    .from("product_stock")
    .select("id, sku, name, unit, barcode, on_hand, track_lot")
    .eq("is_active", true)
    .neq("product_type", "service")
    .order("sku");
  if (type) query = query.eq("product_type", type);
  const filter = productSearchFilter(q);
  if (filter) query = query.or(filter);
  const { data: products } = await query;

  // lot-tracked products are counted lot by lot
  const trackedIds = (products ?? []).filter((p) => p.track_lot).map((p) => p.id);
  const { data: lotData } = trackedIds.length
    ? await supabase
        .from("product_lot_stock")
        .select("product_id, lot_number, expiry_date, on_hand, received_date")
        .in("product_id", trackedIds)
    : { data: [] as LotOption[] };
  const rows = expandForCount(products ?? [], lotData ?? []);
  const today = bangkokToday();

  return (
    <div>
      <PageHeader
        title="นับสต๊อก"
        hint="กรอกจำนวนที่นับได้จริง ระบบปรับยอดให้ตรง · ช่องที่เว้นว่าง = ไม่ได้นับ (ไม่ปรับ) · สินค้าติดตามล็อตนับทีละล็อต"
      />

      {params.error && <Notice tone="error" className="mt-4">{params.error}</Notice>}
      {params.done && (
        <Notice tone="success" className="mt-4">
          บันทึกการนับ {params.done} รายการแล้ว —{" "}
          {params.doc ? (
            <>
              ยอดที่ไม่ตรงถูกปรับในเอกสาร {params.doc} ·{" "}
              <Link
                href={`/admin/print/inventory/stock-documents?doc=${encodeURIComponent(params.doc)}`}
                target="_blank"
                className="underline"
              >
                พิมพ์ใบปรับยอด
              </Link>
            </>
          ) : (
            "ทุกรายการตรงกับระบบ ไม่ต้องปรับยอด"
          )}
        </Notice>
      )}

      <ListFilterForm
        action="/admin/inventory/count"
        q={q}
        placeholder="นับเฉพาะ: รหัส / ชื่อสินค้า / บาร์โค้ด"
        active={!!(q || type)}
        clearHref="/admin/inventory/count"
        actions={
          <Link
            href={`/admin/print/inventory/stock-count?${new URLSearchParams({ ...(q && { q }), ...(type && { type }) })}`}
            target="_blank"
            className={quietButtonClass}
          >
            <FontAwesomeIcon icon={faPrint} />
            พิมพ์ใบนับสต๊อก
          </Link>
        }
      >
        <FilterField label="ประเภทสินค้า" htmlFor="type" className="min-w-44">
          <select id="type" name="type" defaultValue={type} className={selectClassName}>
            <option value="">ทุกประเภท</option>
            {Object.entries(PRODUCT_TYPES)
              .filter(([v]) => v !== "service")
              .map(([v, label]) => (
                <option key={v} value={v}>
                  {label}
                </option>
              ))}
          </select>
        </FilterField>
      </ListFilterForm>

      <form action={postStockCount} className={`mt-4 ${cardClass} p-4 sm:p-6`}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Field label="วันที่นับ" name="count_date" type="date" defaultValue={bangkokToday()} />
          <Field label="หมายเหตุ (เช่น นับสิ้นเดือน / ผู้นับ)" name="note" rows={3} className="sm:col-span-2" />
        </div>

        <CountScanner products={products ?? []} />

        <div className={`mt-3 ${tableWrapClass}`}>
          <table className="stack-table w-full text-sm">
            <thead>
              <tr className={theadClass}>
                <th className="px-4 py-2">รหัส</th>
                <th className="px-4 py-2">ชื่อสินค้า</th>
                <th className="px-4 py-2">Lot / หมดอายุ</th>
                <th className="px-4 py-2 text-right">ในระบบ</th>
                <th className="w-40 px-4 py-2 text-right">นับได้จริง</th>
                <th className="px-4 py-2">หน่วย</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key} className={`border-t border-slate-100 ${r.first ? "" : "border-dashed"}`}>
                  <td data-label="รหัส" className="whitespace-nowrap px-4 py-2 font-medium text-slate-800">{r.first ? r.sku : ""}</td>
                  <td data-label="ชื่อสินค้า" className="px-4 py-2 text-slate-900">{r.first ? r.name : ""}</td>
                  <td data-label="Lot / หมดอายุ" className="px-4 py-2 text-slate-600">
                    {r.tracked ? (
                      <>
                        {r.lot ?? <span className="text-slate-400">{UNLOTTED_LABEL}</span>}
                        {r.expiry && (
                          <span className="block text-xs text-slate-400">
                            หมดอายุ {shortDate(r.expiry)}{" "}
                            <Dot tint={expiryStatus(r.expiry, today).className}>{expiryStatus(r.expiry, today).label}</Dot>
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="text-slate-300">-</span>
                    )}
                  </td>
                  <td data-label="ในระบบ" className="px-4 py-2 text-right text-slate-600">{formatQty(r.onHand)}</td>
                  <td data-label="นับได้จริง" className="px-4 py-1.5">
                    <input type="hidden" name="product_id" value={r.productId} />
                    <input type="hidden" name="lot_number" value={r.lot ?? ""} />
                    <input
                      name="counted"
                      data-count-product={r.productId}
                      data-count-lot={r.lot ?? undefined}
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="any"
                      aria-label={`นับได้จริง ${r.sku}${r.lot ? ` ล็อต ${r.lot}` : ""}`}
                      className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-right text-sm focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-100"
                    />
                  </td>
                  <td data-label="หน่วย" className="px-4 py-2 text-slate-500">{r.unit}</td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-slate-400">
                    ไม่มีสินค้าให้นับ
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="mt-5 border-t border-slate-100 pt-5">
          <SubmitButton className={primaryButtonClass}>บันทึกผลการนับ</SubmitButton>
        </div>
      </form>
    </div>
  );
}
