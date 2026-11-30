import Link from "next/link";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faFileExcel, faPenToSquare, faPrint } from "@fortawesome/free-solid-svg-icons";
import { createClient } from "@/lib/supabase/server";
import { getPaging, paginate } from "@/lib/pagination";
import { formatMoney, thaiDate, bangkokToday } from "@/lib/thai-money";
import { Pagination } from "@/components/ui/pagination";
import { ListFilterForm } from "@/components/ui/list-filter";
import { secondaryButtonClassName } from "@/lib/ui-classes";
import { CancelWithReasonButton } from "@/components/ui/cancel-with-reason-button";
import { IconLinkButton } from "@/components/ui/icon-link-button";
import { DisabledIconButton, RowActions } from "@/components/ui/row-actions";
import { formatQty } from "../labels";
import { KIND_BADGE, REGISTER_CATEGORIES, registerCategory } from "./categories";
import { cancelRegisterDocument, postRegisterDocument } from "./actions";
import { RegisterForm, type KnownItem } from "./register-form";
import { RegisterTabs } from "./register-tabs";

/** 12.5 -> "12.50", 0.1234 -> "0.1234": prices keep up to 4 decimals. */
function formatPrice(n: number) {
  return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
}

export default async function StockRegisterPage({
  searchParams,
}: {
  searchParams: Promise<{
    cat?: string;
    q?: string;
    cancelled?: string;
    error?: string;
    hide?: string;
    page?: string;
    size?: string;
  }>;
}) {
  const params = await searchParams;
  const paging = await getPaging(params);
  const category = registerCategory(params.cat) ?? REGISTER_CATEGORIES[0];
  const q = (params.q ?? "").trim();
  const supabase = await createClient();

  const [{ data: allBalances }, { data: ledgerData }] = await Promise.all([
    supabase.from("stock_register_balances").select("*").order("item_code"),
    supabase
      .from("stock_register_ledger")
      .select("*")
      .eq("category", category.key)
      .order("entry_date", { ascending: false })
      .order("created_at", { ascending: false })
      .order("line_no", { ascending: false }),
  ]);

  const balances = (allBalances ?? []).filter((b) => b.category === category.key);
  const items: Record<string, KnownItem> = Object.fromEntries(
    balances.map((b) => [b.item_code, { name: b.item_name, unit: b.unit, price: b.last_unit_price, balance: b.balance_qty }]),
  );
  const hideCancelled = params.hide === "1";
  const cancelledCount = (ledgerData ?? []).filter((e) => e.is_cancelled).length;

  const needle = q.toLowerCase();
  const entries = (ledgerData ?? []).filter(
    (e) =>
      !(hideCancelled && e.is_cancelled) &&
      (!needle || `${e.doc_number} ${e.item_code} ${e.item_name} ${e.note ?? ""}`.toLowerCase().includes(needle)),
  );
  const paged = paginate(entries, paging);

  const catHref = (key: string, extra: Record<string, string> = {}) => {
    const sp = new URLSearchParams({ cat: key, ...extra });
    return `/admin/inventory/register?${sp}`;
  };
  const exportQuery = new URLSearchParams({ cat: category.key, ...(q && { q }) }).toString();
  const printQuery = new URLSearchParams({ cat: category.key, view: "movements", ...(q && { q }) }).toString();
  const listHref = catHref(category.key, { ...(q && { q }), ...(hideCancelled && { hide: "1" }) });
  const toggleHideHref = catHref(category.key, { ...(q && { q }), ...(hideCancelled ? {} : { hide: "1" }) });
  const showValue = category.kind === "stock";
  const totalValue = balances.reduce((sum, b) => sum + b.balance_value, 0);
  const negative = balances.filter((b) => b.balance_qty < 0).length;

  return (
    <div>
      <RegisterTabs current="entries" />
      <h2 className="text-lg font-semibold text-teal-950">ทะเบียนสต๊อก</h2>
      <p className="mt-1 text-sm text-teal-700">
        สรุปรายการรับเข้า-จ่ายออกและยอดคงเหลือแยกตาม 5 หมวด — หมวด 1-3 บันทึกทั้งปริมาณและมูลค่าก่อน VAT ส่วนหมวด 4-5 ควบคุมจำนวนและยอดคงเหลือ
      </p>

      {params.cancelled && (
        <p className="mt-4 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
          ยกเลิกเอกสาร {params.cancelled} แล้ว — เอกสารยังเก็บเป็นประวัติ แต่ไม่นับในยอดคงเหลือและมูลค่าแล้ว ·{" "}
          <a href={`/admin/print/inventory/register-documents?doc=${encodeURIComponent(params.cancelled)}`} target="_blank" className="underline">
            พิมพ์ใบที่ยกเลิก
          </a>
        </p>
      )}
      {params.error && <p className="mt-4 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{params.error}</p>}

      {/* the five categories */}
      <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {REGISTER_CATEGORIES.map((c) => {
          const rows = (allBalances ?? []).filter((b) => b.category === c.key);
          const value = rows.reduce((sum, b) => sum + b.balance_value, 0);
          const badge = KIND_BADGE[c.kind];
          const active = c.key === category.key;
          return (
            <Link
              key={c.key}
              href={catHref(c.key)}
              aria-current={active ? "page" : undefined}
              className={`flex flex-col rounded-2xl border p-4 shadow-sm transition-colors ${
                active ? "border-teal-500 bg-teal-50 ring-2 ring-teal-200" : "border-teal-100 bg-white hover:bg-teal-50/60"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <FontAwesomeIcon icon={c.icon} className={c.kind === "stock" ? "text-emerald-600" : "text-orange-500"} />
                <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${badge.className}`}>{badge.label}</span>
              </div>
              <p className="mt-2 font-semibold text-teal-950">
                หมวด {c.no}: {c.label}
              </p>
              <p className="mt-1 text-xs text-teal-600">{c.flow}</p>
              <p className="mt-auto pt-3 text-xs text-teal-700">
                {rows.length.toLocaleString()} รายการ
                {c.kind === "stock" && rows.length > 0 && <> · มูลค่าคงเหลือ {formatMoney(value)}</>}
              </p>
            </Link>
          );
        })}
      </div>

      {/* entry form */}
      <h3 id="entry-form" className="mt-8 scroll-mt-4 text-base font-semibold text-teal-950">
        บันทึกเอกสารรับเข้า / จ่ายออก · หมวด {category.no}: {category.label}
      </h3>
      <div className="mt-3">
        <RegisterForm
          key={category.key}
          category={category.key}
          kind={category.kind}
          inLabel={category.inLabel}
          outLabel={category.outLabel}
          items={items}
          today={bangkokToday()}
          action={postRegisterDocument}
        />
      </div>

      {/* balance per item */}
      <h3 className="mt-8 text-base font-semibold text-teal-950">ยอดคงเหลือแยกตามรายการ</h3>
      {negative > 0 && (
        <p className="mt-2 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
          มี {negative} รายการที่ยอดคงเหลือติดลบ — ตรวจสอบรายการรับเข้า/จ่ายออกของรายการนั้น
        </p>
      )}
      <div className="mt-3 overflow-x-auto rounded-2xl border border-teal-100 bg-white shadow-sm">
        <table className="stack-table w-full text-sm md:min-w-[760px]">
          <thead>
            <tr className="border-b border-teal-100 bg-linear-to-r from-teal-50 to-cyan-50 text-left text-xs font-medium uppercase text-teal-700">
              <th className="px-4 py-3">รหัส</th>
              <th className="px-4 py-3">รายการสินค้า</th>
              <th className="px-4 py-3">หน่วย</th>
              <th className="px-4 py-3 text-right">รับเข้ารวม</th>
              <th className="px-4 py-3 text-right">จ่ายออกรวม</th>
              <th className="px-4 py-3 text-right">คงเหลือ</th>
              {showValue && <th className="px-4 py-3 text-right">ราคาล่าสุด</th>}
              {showValue && <th className="px-4 py-3 text-right">มูลค่าคงเหลือ</th>}
            </tr>
          </thead>
          <tbody>
            {balances.map((b) => (
              <tr key={b.item_code} className="border-t border-teal-100 hover:bg-teal-50">
                <td data-label="รหัส" className="whitespace-nowrap px-4 py-3">
                  <Link href={catHref(category.key, { q: b.item_code })} title="ดูรายการเคลื่อนไหวของรายการนี้" className="font-medium text-teal-800 hover:text-orange-600">
                    {b.item_code}
                  </Link>
                </td>
                <td data-label="รายการสินค้า" className="px-4 py-3 text-teal-900">{b.item_name}</td>
                <td data-label="หน่วย" className="px-4 py-3 text-teal-700">{b.unit}</td>
                <td data-label="รับเข้ารวม" className="whitespace-nowrap px-4 py-3 text-right text-emerald-700">{formatQty(b.qty_in)}</td>
                <td data-label="จ่ายออกรวม" className="whitespace-nowrap px-4 py-3 text-right text-orange-600">{formatQty(b.qty_out)}</td>
                <td
                  data-label="คงเหลือ"
                  className={`whitespace-nowrap px-4 py-3 text-right font-semibold ${b.balance_qty < 0 ? "text-rose-600" : "text-teal-950"}`}
                >
                  {formatQty(b.balance_qty)}
                </td>
                {showValue && <td data-label="ราคาล่าสุด" className="whitespace-nowrap px-4 py-3 text-right text-teal-700">{formatPrice(b.last_unit_price)}</td>}
                {showValue && <td data-label="มูลค่าคงเหลือ" className="whitespace-nowrap px-4 py-3 text-right font-medium text-teal-900">{formatMoney(b.balance_value)}</td>}
              </tr>
            ))}
            {balances.length === 0 && (
              <tr>
                <td colSpan={showValue ? 8 : 6} className="px-4 py-6 text-center text-teal-400">
                  หมวดนี้ยังไม่มีรายการ — เพิ่มรายการแรกได้จากฟอร์มด้านบน
                </td>
              </tr>
            )}
          </tbody>
          {showValue && balances.length > 0 && (
            <tfoot>
              <tr className="border-t border-teal-200 bg-teal-50/60 text-sm font-semibold text-teal-950">
                <td colSpan={7} className="px-4 py-3 text-right max-md:hidden">มูลค่าคงเหลือรวม (ก่อน VAT)</td>
                <td className="whitespace-nowrap px-4 py-3 text-right">
                  <span className="md:hidden">มูลค่าคงเหลือรวม (ก่อน VAT): </span>
                  {formatMoney(totalValue)}
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {/* movements */}
      <h3 className="mt-8 text-base font-semibold text-teal-950">รายการเคลื่อนไหว</h3>
      <ListFilterForm
        action="/admin/inventory/register"
        q={q}
        placeholder="รหัส / ชื่อรายการ / หมายเหตุ"
        hidden={{ cat: category.key, hide: hideCancelled ? "1" : "" }}
        active={!!q}
        clearHref={catHref(category.key)}
        actions={
          <>
            <a href={`/admin/inventory/register/export?${exportQuery}`} className={`${secondaryButtonClassName} inline-flex items-center gap-2`}>
              <FontAwesomeIcon icon={faFileExcel} className="text-emerald-600" />
              ส่งออก Excel
            </a>
            <a href="/admin/inventory/register/export" title="ส่งออกทั้ง 5 หมวดในไฟล์เดียว" className={`${secondaryButtonClassName} inline-flex items-center gap-2`}>
              <FontAwesomeIcon icon={faFileExcel} className="text-emerald-600" />
              Excel ทุกหมวด
            </a>
            <Link
              href={`/admin/print/inventory/stock-register?${printQuery}`}
              target="_blank"
              className={`${secondaryButtonClassName} inline-flex items-center gap-2`}
            >
              <FontAwesomeIcon icon={faPrint} />
              พิมพ์
            </Link>
          </>
        }
      />
      {q && <p className="mt-3 text-sm text-teal-600">พบ {entries.length.toLocaleString()} รายการ</p>}
      {cancelledCount > 0 && (
        <p className="mt-3 text-sm text-teal-600">
          มีรายการที่ยกเลิกแล้ว {cancelledCount.toLocaleString()} รายการ ·{" "}
          <Link href={toggleHideHref} className="underline hover:text-orange-600">
            {hideCancelled ? "แสดงรายการที่ยกเลิก" : "ซ่อนรายการที่ยกเลิก"}
          </Link>
        </p>
      )}

      <div className="mt-4 overflow-x-auto rounded-2xl border border-teal-100 bg-white shadow-sm">
        <table className="stack-table w-full text-sm md:min-w-[960px]">
          <thead>
            <tr className="border-b border-teal-100 bg-linear-to-r from-teal-50 to-cyan-50 text-left text-xs font-medium uppercase text-teal-700">
              <th className="px-4 py-3">วันที่</th>
              <th className="px-4 py-3">เลขที่เอกสาร</th>
              <th className="px-4 py-3">รหัส</th>
              <th className="px-4 py-3">รายการสินค้า</th>
              <th className="px-4 py-3">หน่วย</th>
              <th className="px-4 py-3 text-right">รับเข้า</th>
              <th className="px-4 py-3 text-right">จ่ายออก</th>
              <th className="px-4 py-3 text-right">คงเหลือ</th>
              {showValue && <th className="px-4 py-3 text-right">ราคา/หน่วย</th>}
              {showValue && <th className="px-4 py-3 text-right">มูลค่ารับเข้า</th>}
              {showValue && <th className="px-4 py-3 text-right">มูลค่าจ่ายออก</th>}
              {showValue && <th className="px-4 py-3 text-right">มูลค่าคงเหลือ</th>}
              <th className="px-4 py-3 text-right">จัดการ</th>
            </tr>
          </thead>
          <tbody>
            {paged.rows.map((e) => {
              const x = e.is_cancelled ? "line-through text-gray-400" : "";
              return (
                <tr key={e.id} className={`border-t border-teal-100 hover:bg-teal-50 ${e.is_cancelled ? "bg-gray-50" : ""}`}>
                  <td data-label="วันที่" className={`whitespace-nowrap px-4 py-3 ${x || "text-teal-700"}`}>{thaiDate(e.entry_date, true)}</td>
                  <td data-label="เลขที่เอกสาร" className="whitespace-nowrap px-4 py-3">
                    <a
                      href={`/admin/print/inventory/register-documents?doc=${encodeURIComponent(e.doc_number)}`}
                      target="_blank"
                      title="ดู / พิมพ์เอกสาร"
                      className="font-medium text-teal-800 hover:text-orange-600"
                    >
                      {e.doc_number}
                    </a>
                  </td>
                  <td data-label="รหัส" className={`whitespace-nowrap px-4 py-3 font-medium ${x || "text-teal-800"}`}>{e.item_code}</td>
                  <td data-label="รายการสินค้า" className="px-4 py-3">
                    <span className={x || "text-teal-900"}>{e.item_name}</span>
                    {e.is_cancelled && (
                      <span className="ml-2 rounded-full bg-rose-100 px-2 py-0.5 text-xs font-medium text-rose-700">ยกเลิกแล้ว</span>
                    )}
                    {e.note && <p className={`mt-0.5 whitespace-pre-line text-xs ${x || "text-teal-500"}`}>{e.note}</p>}
                    {e.is_cancelled && (
                      <p className="mt-0.5 text-xs text-rose-600">
                        ยกเลิกเมื่อ {thaiDate(e.cancelled_at, true)}
                        {e.cancelled_by_email ? ` โดย ${e.cancelled_by_email}` : ""} — {e.cancel_reason}
                      </p>
                    )}
                  </td>
                  <td data-label="หน่วย" className={`px-4 py-3 ${x || "text-teal-700"}`}>{e.unit}</td>
                  <td data-label="รับเข้า" className={`whitespace-nowrap px-4 py-3 text-right ${x || "text-emerald-700"}`}>{e.qty_in > 0 ? formatQty(e.qty_in) : "-"}</td>
                  <td data-label="จ่ายออก" className={`whitespace-nowrap px-4 py-3 text-right ${x || "text-orange-600"}`}>{e.qty_out > 0 ? formatQty(e.qty_out) : "-"}</td>
                  <td
                    data-label="คงเหลือ"
                    className={`whitespace-nowrap px-4 py-3 text-right font-semibold ${
                      e.is_cancelled ? "text-gray-400" : e.balance_qty < 0 ? "text-rose-600" : "text-teal-950"
                    }`}
                  >
                    {e.is_cancelled ? "-" : formatQty(e.balance_qty)}
                  </td>
                  {showValue && <td data-label="ราคา/หน่วย" className={`whitespace-nowrap px-4 py-3 text-right ${x || "text-teal-700"}`}>{formatPrice(e.unit_price)}</td>}
                  {showValue && <td data-label="มูลค่ารับเข้า" className={`whitespace-nowrap px-4 py-3 text-right ${x || "text-teal-700"}`}>{e.qty_in > 0 ? formatMoney(e.value_in) : "-"}</td>}
                  {showValue && <td data-label="มูลค่าจ่ายออก" className={`whitespace-nowrap px-4 py-3 text-right ${x || "text-teal-700"}`}>{e.qty_out > 0 ? formatMoney(e.value_out) : "-"}</td>}
                  {showValue && <td data-label="มูลค่าคงเหลือ" className={`whitespace-nowrap px-4 py-3 text-right font-medium ${e.is_cancelled ? "text-gray-400" : "text-teal-900"}`}>{e.is_cancelled ? "-" : formatMoney(e.balance_value)}</td>}
                  <td data-label="จัดการ" className="px-4 py-3">
                    <RowActions>
                      <IconLinkButton href={`/admin/print/inventory/register-documents?doc=${encodeURIComponent(e.doc_number)}`} icon={faPrint} label={`พิมพ์เอกสาร ${e.doc_number}`} newTab />
                      <DisabledIconButton icon={faPenToSquare} label="แก้ไขไม่ได้ — ให้ยกเลิกเอกสารแล้วบันทึกใหม่" />
                      <CancelWithReasonButton
                        action={cancelRegisterDocument.bind(null, e.doc_number, listHref)}
                        title={`ยกเลิกเอกสาร ${e.doc_number}`}
                        description="ยกเลิกทั้งใบ (ทุกรายการในเอกสาร) เอกสารยังเก็บเป็นประวัติและพิมพ์ใบที่มีตรายกเลิกได้ แต่ไม่นับในยอดคงเหลือและมูลค่า"
                        label={`ยกเลิกเอกสาร ${e.doc_number}`}
                        submitLabel="ยืนยันยกเลิกทั้งใบ"
                        reasonPlaceholder="เช่น บันทึกผิด / บันทึกซ้ำ"
                        disabledReason={e.is_cancelled ? "เอกสารนี้ยกเลิกแล้ว" : undefined}
                      />
                    </RowActions>
                  </td>
                </tr>
              );
            })}
            {entries.length === 0 && (
              <tr>
                <td colSpan={showValue ? 13 : 9} className="px-4 py-6 text-center text-teal-400">
                  {q ? "ไม่พบรายการตามเงื่อนไขนี้" : "ยังไม่มีรายการในหมวดนี้"}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <Pagination total={paged.total} page={paged.page} size={paged.size} />
    </div>
  );
}
