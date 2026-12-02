import Link from "next/link";
import { Pagination } from "@/components/ui/pagination";
import { getPaging, paginate } from "@/lib/pagination";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faArrowDown, faArrowUp, faEye, faPenToSquare } from "@fortawesome/free-solid-svg-icons";
import { FilterField, ListFilterForm } from "@/components/ui/list-filter";
import { IconLinkButton } from "@/components/ui/icon-link-button";
import { RowActions } from "@/components/ui/row-actions";
import { selectClassName } from "@/lib/ui-classes";
import { FilterChips, PageHeader, primaryButtonClass, quietButtonClass, tableWrapClass, theadClass, trClass } from "@/components/inventory/ui";
import { createClient } from "@/lib/supabase/server";
import { formatMoney, thaiDate } from "@/lib/thai-money";
import { PRODUCT_TYPES, formatQty, productSearchFilter } from "../labels";

const FILTERS: Record<string, string> = {
  all: "ทั้งหมด",
  low: "ต่ำกว่าขั้นต่ำ",
  out: "หมดสต๊อก",
};

export default async function StockPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; type?: string; show?: string; page?: string; size?: string }>;
}) {
  const params = await searchParams;
  const paging = await getPaging(params);
  const q = params.q?.trim() ?? "";
  const type = params.type && params.type in PRODUCT_TYPES ? params.type : "";
  const show = params.show && params.show in FILTERS ? params.show : "all";
  const supabase = await createClient();

  let query = supabase
    .from("product_stock")
    .select("*")
    .eq("is_active", true)
    .neq("product_type", "service")
    .order("sku");
  if (type) query = query.eq("product_type", type);
  const filter = productSearchFilter(q);
  if (filter) query = query.or(filter);
  const { data } = await query;

  const all = data ?? [];
  const isLow = (p: (typeof all)[number]) => p.min_stock > 0 && p.on_hand < p.min_stock;
  const rows = all.filter((p) => (show === "low" ? isLow(p) : show === "out" ? p.on_hand <= 0 : true));
  const lowCount = all.filter(isLow).length;
  const outCount = all.filter((p) => p.on_hand <= 0).length;
  const value = all.reduce((sum, p) => sum + Math.max(p.on_hand, 0) * p.cost_price, 0);

  const filterHref = (s: string) => {
    const sp = new URLSearchParams();
    if (q) sp.set("q", q);
    if (type) sp.set("type", type);
    if (s !== "all") sp.set("show", s);
    const str = sp.toString();
    return `/admin/inventory/stock${str ? `?${str}` : ""}`;
  };

  const paged = paginate(rows, paging);

  return (
    <div>
      <PageHeader
        title="สต๊อกคงเหลือ"
        hint={`${all.length.toLocaleString()} รายการ · มูลค่าคงคลัง ฿${formatMoney(value)} (ราคาทุน)`}
      >
        <Link href="/admin/inventory/movements/new?type=in" className={primaryButtonClass}>
          <FontAwesomeIcon icon={faArrowDown} />
          รับเข้า
        </Link>
        <Link href="/admin/inventory/movements/new?type=out" className={quietButtonClass}>
          <FontAwesomeIcon icon={faArrowUp} />
          เบิกออก
        </Link>
      </PageHeader>

      <FilterChips
        className="mt-5"
        items={[
          { key: "all", label: FILTERS.all, href: filterHref("all"), active: show === "all", count: all.length },
          { key: "low", label: FILTERS.low, href: filterHref("low"), active: show === "low", count: lowCount, tone: "warn" },
          { key: "out", label: FILTERS.out, href: filterHref("out"), active: show === "out", count: outCount, tone: "danger" },
        ]}
      />

      <ListFilterForm
        action="/admin/inventory/stock"
        q={q}
        placeholder="รหัส / ชื่อสินค้า / บาร์โค้ด"
        hidden={{ show: show === "all" ? "" : show }}
        active={!!(q || type || show !== "all")}
        clearHref="/admin/inventory/stock"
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

      <div className={`mt-3 ${tableWrapClass}`}>
        <table className="stack-table w-full text-sm">
          <thead>
            <tr className={theadClass}>
              <th className="px-3 py-3 sm:px-4">สินค้า</th>
              <th className="px-3 py-3 text-right sm:px-4">คงเหลือ</th>
              <th className="px-3 py-3 text-right sm:px-4">กำลังผลิต</th>
              <th className="px-3 py-3 sm:px-4">เคลื่อนไหวล่าสุด</th>
              <th className="px-3 py-3 text-right sm:px-4">จัดการ</th>
            </tr>
          </thead>
          <tbody>
            {paged.rows.map((p) => (
              <tr key={p.id} className={trClass}>
                <td data-stack="title" className="px-3 py-3 sm:px-4">
                  <Link href={`/admin/inventory/stock/${p.id}`} className="text-slate-900 hover:text-teal-700">
                    <span className="font-medium">{p.sku}</span> {p.name}
                  </Link>
                  {p.track_lot && (
                    <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">ล็อต</span>
                  )}
                </td>
                <td data-label="คงเหลือ" className="whitespace-nowrap px-3 py-3 text-right sm:px-4">
                  <span className={`font-semibold ${p.on_hand <= 0 ? "text-rose-600" : isLow(p) ? "text-amber-600" : "text-slate-900"}`}>
                    {formatQty(p.on_hand)}
                  </span>{" "}
                  <span className="text-xs text-slate-400">{p.unit}</span>
                  {p.min_stock > 0 && (
                    <span className={`block text-xs ${isLow(p) ? "text-amber-600" : "text-slate-400"}`}>ขั้นต่ำ {formatQty(p.min_stock)}</span>
                  )}
                </td>
                <td data-label="กำลังผลิต" className="whitespace-nowrap px-3 py-3 text-right text-slate-600 sm:px-4">
                  {p.in_production > 0 ? formatQty(p.in_production) : <span className="text-slate-300">-</span>}
                </td>
                <td data-label="เคลื่อนไหวล่าสุด" className="whitespace-nowrap px-3 py-3 text-slate-500 sm:px-4">
                  {thaiDate(p.last_movement_date, true)}
                </td>
                <td data-label="จัดการ" className="px-3 py-3 sm:px-4">
                  <RowActions>
                    <IconLinkButton href={`/admin/inventory/stock/${p.id}`} icon={faEye} label={`ดูการ์ดสต๊อก ${p.name}`} />
                    <IconLinkButton href={`/admin/inventory/products/${p.id}`} icon={faPenToSquare} label={`แก้ไข ${p.name}`} />
                  </RowActions>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                  {all.length === 0 ? (
                    <>
                      ยังไม่มีสินค้า —{" "}
                      <Link href="/admin/inventory/products/new" className="text-teal-700 hover:underline">
                        เพิ่มสินค้า
                      </Link>
                    </>
                  ) : (
                    "ไม่มีสินค้าตามเงื่อนไขนี้"
                  )}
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
