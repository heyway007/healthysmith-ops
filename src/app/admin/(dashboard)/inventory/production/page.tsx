import Link from "next/link";
import { Pagination } from "@/components/ui/pagination";
import { getPaging, paginate } from "@/lib/pagination";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faEye, faPenToSquare, faPlus } from "@fortawesome/free-solid-svg-icons";
import { submitButtonClassName } from "@/lib/ui-classes";
import { createClient } from "@/lib/supabase/server";
import { thaiDate } from "@/lib/thai-money";
import { StatusBadge } from "@/components/ui/status-badge";
import { DateInput } from "@/components/ui/date-input";
import { FilterField, ListFilterForm, filterInputClassName } from "@/components/ui/list-filter";
import { CancelWithReasonButton } from "@/components/ui/cancel-with-reason-button";
import { IconLinkButton } from "@/components/ui/icon-link-button";
import { DisabledIconButton, RowActions } from "@/components/ui/row-actions";
import { setProductionOrderStatus } from "./actions";
import { bangkokToday } from "@/components/holidays/holiday-views";
import { PRODUCTION_STATUS, formatQty } from "../labels";

const VIEWS: Record<string, { label: string; statuses: string[] | null }> = {
  active: { label: "กำลังผลิต / รอรับ", statuses: ["open", "partial"] },
  completed: { label: "รับครบแล้ว", statuses: ["completed"] },
  closed: { label: "ปิด / ยกเลิก", statuses: ["closed", "cancelled"] },
  all: { label: "ทั้งหมด", statuses: null },
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export default async function ProductionOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; page?: string; size?: string; q?: string; from?: string; to?: string }>;
}) {
  const params = await searchParams;
  const paging = await getPaging(params);
  const view = params.view && params.view in VIEWS ? params.view : "active";
  const q = (params.q ?? "").trim();
  const rawFrom = DATE_RE.test(params.from ?? "") ? params.from! : "";
  const rawTo = DATE_RE.test(params.to ?? "") ? params.to! : "";
  const supabase = await createClient();

  let query = supabase
    .from("production_orders")
    .select("*")
    .order("order_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(300);
  const statuses = VIEWS[view].statuses;
  if (statuses) query = query.in("status", statuses);
  if (rawFrom) query = query.gte("order_date", rawFrom);
  if (rawTo) query = query.lte("order_date", rawTo);
  const { data: allOrders } = await query;
  const orders = allOrders ?? [];

  const orderIds = orders.map((o) => o.id);
  const { data: items } = orderIds.length
    ? await supabase.from("production_order_items").select("*").in("production_order_id", orderIds).order("sort_order")
    : { data: [] };
  const productIds = [...new Set((items ?? []).map((i) => i.product_id))];
  const { data: products } = productIds.length
    ? await supabase.from("products").select("id, sku, name, unit").in("id", productIds)
    : { data: [] };
  const productById = new Map((products ?? []).map((p) => [p.id, p]));
  const itemsByOrder = new Map<string, NonNullable<typeof items>>();
  for (const i of items ?? []) itemsByOrder.set(i.production_order_id, [...(itemsByOrder.get(i.production_order_id) ?? []), i]);

  const today = bangkokToday();

  // text search: production number, producer, or any product (code / name) on the order
  const needle = q.toLowerCase();
  const shownOrders = needle
    ? orders.filter((o) =>
        [
          o.production_number,
          o.producer_name,
          ...(itemsByOrder.get(o.id) ?? []).flatMap((i) => {
            const p = productById.get(i.product_id);
            return [p?.sku, p?.name];
          }),
        ]
          .join(" ")
          .toLowerCase()
          .includes(needle),
      )
    : orders;
  const hasFilter = !!(q || rawFrom || rawTo);
  const viewHref = (key: string) => {
    const sp = new URLSearchParams({ view: key });
    for (const [k, v] of Object.entries({ q, from: rawFrom, to: rawTo })) if (v) sp.set(k, v);
    return `/admin/inventory/production?${sp}`;
  };

  const paged = paginate(shownOrders, paging);

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-teal-950">ใบผลิต / รับสินค้าที่ผลิต</h2>
          <p className="mt-1 text-sm text-teal-700">สั่งผลิตแล้วรับสินค้าเข้าคลังได้ทีละล็อตจนครบ — ยอดที่รับจะเข้าสต๊อกทันที สินค้าที่ผลิตเองให้รับที่ใบผลิตนี้ ไม่ต้องไปทำใบรับเข้าซ้ำ</p>
        </div>
        <Link href="/admin/inventory/production/new" className={`flex shrink-0 items-center gap-2 ${submitButtonClassName}`}>
          <FontAwesomeIcon icon={faPlus} />
          เปิดใบผลิต
        </Link>
      </div>

      <div className="mt-6 flex flex-wrap gap-1">
        {Object.entries(VIEWS).map(([key, v]) => (
          <Link
            key={key}
            href={viewHref(key)}
            aria-current={view === key ? "page" : undefined}
            className={`rounded-full px-3 py-1 text-xs font-medium ${
              view === key ? "bg-teal-700 text-white" : "bg-white text-teal-700 ring-1 ring-teal-200 hover:bg-teal-50"
            }`}
          >
            {v.label}
          </Link>
        ))}
      </div>

      <ListFilterForm
        action="/admin/inventory/production"
        q={q}
        placeholder="เลขที่ / ผู้ผลิต / รหัส-ชื่อสินค้า"
        hidden={{ view }}
        active={hasFilter}
        clearHref={`/admin/inventory/production?view=${view}`}
      >
        <FilterField label="วันที่สั่งตั้งแต่" htmlFor="from">
          <DateInput id="from" name="from" defaultValue={rawFrom} className={filterInputClassName} />
        </FilterField>
        <FilterField label="ถึงวันที่" htmlFor="to">
          <DateInput id="to" name="to" defaultValue={rawTo} className={filterInputClassName} />
        </FilterField>
      </ListFilterForm>
      {hasFilter && <p className="mt-3 text-sm text-teal-600">พบ {shownOrders.length.toLocaleString()} รายการ</p>}

      <div className="mt-3 overflow-x-auto rounded-2xl border border-teal-100 bg-white shadow-sm">
        <table className="stack-table w-full text-sm md:min-w-[760px]">
          <thead>
            <tr className="border-b border-teal-100 bg-linear-to-r from-teal-50 to-cyan-50 text-left text-xs font-medium uppercase text-teal-700">
              <th className="px-4 py-3">เลขที่</th>
              <th className="px-4 py-3">วันที่สั่ง</th>
              <th className="px-4 py-3">ต้องการภายใน</th>
              <th className="px-4 py-3">สินค้า</th>
              <th className="px-4 py-3">ผู้ผลิต</th>
              <th className="px-4 py-3 text-right">รับแล้ว / สั่ง</th>
              <th className="px-4 py-3">สถานะ</th>
              <th className="px-4 py-3 text-right">จัดการ</th>
            </tr>
          </thead>
          <tbody>
            {paged.rows.map((o) => {
              const lines = itemsByOrder.get(o.id) ?? [];
              const ordered = lines.reduce((s, i) => s + i.quantity, 0);
              const received = lines.reduce((s, i) => s + i.received_quantity, 0);
              const first = productById.get(lines[0]?.product_id ?? "");
              const overdue = (o.status === "open" || o.status === "partial") && o.due_date && o.due_date < today;
              return (
                <tr key={o.id} className="border-t border-teal-100 hover:bg-teal-50">
                  <td data-label="เลขที่" className="whitespace-nowrap px-4 py-3">
                    <Link href={`/admin/inventory/production/${o.id}`} className="font-medium text-teal-800 hover:text-orange-600">
                      {o.production_number}
                    </Link>
                  </td>
                  <td data-label="วันที่สั่ง" className="whitespace-nowrap px-4 py-3 text-teal-700">{thaiDate(o.order_date, true)}</td>
                  <td data-label="ต้องการภายใน" className={`whitespace-nowrap px-4 py-3 ${overdue ? "font-medium text-rose-600" : "text-teal-700"}`}>
                    {o.due_date ? thaiDate(o.due_date, true) : "-"}
                    {overdue && <span className="block text-xs">เลยกำหนด</span>}
                  </td>
                  <td data-label="สินค้า" className="px-4 py-3 text-teal-900">
                    <Link
                      href={`/admin/inventory/production/${o.id}`}
                      title={first?.name}
                      className="whitespace-nowrap font-medium hover:text-orange-600"
                    >
                      {first ? first.sku : "-"}
                    </Link>
                    {lines.length > 1 && <span className="text-teal-500"> และอีก {lines.length - 1} รายการ</span>}
                  </td>
                  <td data-label="ผู้ผลิต" className="px-4 py-3 text-teal-700">{o.producer_name ?? "-"}</td>
                  <td data-label="รับแล้ว / สั่ง" className="whitespace-nowrap px-4 py-3 text-right text-teal-900">
                    <span className="font-medium text-emerald-700">{formatQty(received)}</span> / {formatQty(ordered)}
                  </td>
                  <td data-label="สถานะ" className="px-4 py-3">
                    <StatusBadge status={o.status} config={PRODUCTION_STATUS} />
                  </td>
                  <td data-label="จัดการ" className="px-4 py-3">
                    <RowActions>
                      <IconLinkButton href={`/admin/inventory/production/${o.id}`} icon={faEye} label={`ดูใบผลิต ${o.production_number}`} />
                      {o.status === "open" || o.status === "partial" ? (
                        <IconLinkButton
                          href={`/admin/inventory/production/${o.id}/edit`}
                          icon={faPenToSquare}
                          label={`แก้ไขใบผลิต ${o.production_number}`}
                        />
                      ) : (
                        <DisabledIconButton icon={faPenToSquare} label="แก้ไขไม่ได้ — ใบผลิตนี้ปิดหรือยกเลิกแล้ว" />
                      )}
                      <CancelWithReasonButton
                        action={setProductionOrderStatus.bind(null, o.id, "cancel")}
                        title={`ยกเลิกใบผลิต ${o.production_number}`}
                        description="ยกเลิกได้เมื่อยังไม่มีการรับสินค้าเข้าคลัง"
                        label={`ยกเลิกใบผลิต ${o.production_number}`}
                        submitLabel="ยืนยันยกเลิกใบผลิต"
                        reasonPlaceholder="เช่น ลูกค้ายกเลิกออเดอร์"
                        disabledReason={
                          o.status === "cancelled"
                            ? "ใบผลิตนี้ยกเลิกแล้ว"
                            : o.status === "closed" || o.status === "completed"
                              ? "ใบผลิตนี้ปิดแล้ว ยกเลิกไม่ได้"
                              : received > 0
                                ? "มีการรับสินค้าเข้าคลังแล้ว — ยกเลิกใบรับที่หน้าใบผลิตก่อน"
                                : undefined
                        }
                      />
                    </RowActions>
                  </td>
                </tr>
              );
            })}
            {shownOrders.length === 0 && (
              <tr>
                <td colSpan={8} className="px-4 py-6 text-center text-teal-400">
                  {hasFilter ? "ไม่พบใบผลิตตามเงื่อนไขนี้" : "ไม่มีใบผลิตในกลุ่มนี้"}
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
