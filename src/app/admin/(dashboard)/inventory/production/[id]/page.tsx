import Link from "next/link";
import { notFound } from "next/navigation";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faPenToSquare, faPrint } from "@fortawesome/free-solid-svg-icons";
import { createClient } from "@/lib/supabase/server";
import { thaiDate } from "@/lib/thai-money";
import { BackLink } from "@/components/ui/back-link";
import { StatusBadge } from "@/components/ui/status-badge";
import { SubmitButton } from "@/components/ui/submit-button";
import { bangkokToday } from "@/components/holidays/holiday-views";
import { dangerButtonClassName } from "@/lib/ui-classes";
import { Notice, cardClass, quietButtonClass } from "@/components/inventory/ui";
import { PRODUCTION_STATUS, formatQty } from "../../labels";
import { cancelProductionReceipt, receiveProductionLines, setProductionOrderStatus } from "../actions";
import { ProductionLines } from "./production-lines";

export default async function ProductionOrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { id } = await params;
  const { error } = await searchParams;
  const supabase = await createClient();

  const [{ data: order }, { data: items }, { data: receipts }] = await Promise.all([
    supabase.from("production_orders").select("*").eq("id", id).maybeSingle(),
    supabase.from("production_order_items").select("*").eq("production_order_id", id).order("sort_order"),
    supabase
      .from("production_receipts")
      .select("*")
      .eq("production_order_id", id)
      .order("receipt_date", { ascending: false })
      .order("created_at", { ascending: false }),
  ]);
  if (!order) notFound();

  const receiptIds = (receipts ?? []).map((r) => r.id);
  const productIds = (items ?? []).map((i) => i.product_id);
  const [{ data: receiptItems }, { data: products }] = await Promise.all([
    receiptIds.length
      ? supabase.from("production_receipt_items").select("*").in("production_receipt_id", receiptIds)
      : Promise.resolve({ data: [] as never[] }),
    productIds.length
      ? supabase.from("products").select("id, sku, barcode, name, unit, track_lot, shelf_life_months").in("id", productIds)
      : Promise.resolve({ data: [] as never[] }),
  ]);
  const productById = new Map((products ?? []).map((p) => [p.id, p]));
  // lots that already exist for the lot-tracked products (so a lot can be received again)
  const trackedIds = (products ?? []).filter((p) => p.track_lot).map((p) => p.id);
  const { data: lotRows } = trackedIds.length
    ? await supabase
        .from("product_lot_stock")
        .select("product_id, lot_number, expiry_date, on_hand")
        .in("product_id", trackedIds)
        .not("lot_number", "is", null)
    : { data: [] };
  const linesByReceipt = new Map<string, NonNullable<typeof receiptItems>>();
  for (const line of receiptItems ?? []) {
    linesByReceipt.set(line.production_receipt_id, [...(linesByReceipt.get(line.production_receipt_id) ?? []), line]);
  }

  const canReceive = order.status === "open" || order.status === "partial";
  const hasActiveReceipts = (receipts ?? []).some((r) => !r.is_cancelled);
  const overdue = canReceive && order.due_date && order.due_date < bangkokToday();

  return (
    <div>
      <BackLink href="/admin/inventory/production" label="กลับไปหน้ารายการใบผลิต" />

      <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-xl font-semibold text-slate-900">ใบผลิต {order.production_number}</h2>
            <StatusBadge status={order.status} config={PRODUCTION_STATUS} quiet />
          </div>
          <p className="mt-1 text-sm text-slate-600">
            สั่งผลิต {thaiDate(order.order_date)}
            {order.due_date && (
              <span className={overdue ? "font-medium text-rose-600" : undefined}>
                {" "}· ต้องการภายใน {thaiDate(order.due_date)}
                {overdue && " (เลยกำหนด)"}
              </span>
            )}
            {order.producer_name && <> · ผู้ผลิต: {order.producer_name}</>}
          </p>
          {order.note && <p className="mt-1 whitespace-pre-line text-sm text-slate-500">หมายเหตุ: {order.note}</p>}
          {order.close_reason && (
            <p className="mt-1 text-sm text-gray-600">
              {order.status === "cancelled" ? "เหตุผลที่ยกเลิก" : "เหตุผลที่ปิดใบ"}: {order.close_reason}
              {order.closed_by_email && ` (${order.closed_by_email})`}
            </p>
          )}
          {order.created_by_email && <p className="mt-1 text-xs text-slate-400">สร้างโดย {order.created_by_email}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {canReceive && (
            <Link href={`/admin/inventory/production/${id}/edit`} className={quietButtonClass}>
              <FontAwesomeIcon icon={faPenToSquare} />
              แก้ไขใบผลิต
            </Link>
          )}
          <Link href={`/admin/print/inventory/production-orders?id=${id}`} target="_blank" className={quietButtonClass}>
            <FontAwesomeIcon icon={faPrint} />
            พิมพ์ใบสั่งผลิต
          </Link>
        </div>
      </div>

      {error && <Notice tone="error" className="mt-4">{error}</Notice>}

      {/* Products: ordered / received / due, with this receipt's lines on the same row */}
      <ProductionLines
        canReceive={canReceive}
        action={receiveProductionLines.bind(null, id)}
        today={bangkokToday()}
        lotExample={bangkokToday().slice(2).replaceAll("-", "")}
        items={(items ?? []).map((i) => {
          const p = productById.get(i.product_id);
          return {
            id: i.id,
            productId: i.product_id,
            sku: p?.sku ?? "",
            barcode: p?.barcode ?? null,
            name: p?.name ?? "",
            unit: p?.unit ?? "",
            ordered: i.quantity,
            received: i.received_quantity,
            trackLot: !!p?.track_lot,
            shelfLifeMonths: p?.shelf_life_months ?? null,
            lots: (lotRows ?? [])
              .filter((l) => l.product_id === i.product_id && l.lot_number)
              .map((l) => ({ lot_number: l.lot_number as string, expiry_date: l.expiry_date, on_hand: l.on_hand })),
          };
        })}
      />

      {/* Receipt history */}
      <section className="mt-8">
        <h3 className="text-sm font-semibold text-slate-900">ประวัติการรับสินค้า</h3>
        <div className={`mt-3 divide-y divide-slate-100 ${cardClass}`}>
          {receipts?.map((r) => (
            <div key={r.id} className={`p-4 ${r.is_cancelled ? "opacity-60" : ""}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`font-medium ${r.is_cancelled ? "text-slate-500 line-through" : "text-slate-900"}`}>
                    {r.receipt_number}
                  </span>
                  <span className="text-sm text-slate-500">รับวันที่ {thaiDate(r.receipt_date)}</span>
                  {r.is_cancelled && <span className="text-xs font-medium text-rose-600">ยกเลิกแล้ว</span>}
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-xs text-slate-400">{r.created_by_email}</span>
                  <Link
                    href={`/admin/print/inventory/production-receipts?id=${r.id}`}
                    target="_blank"
                    className="flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-teal-700"
                  >
                    <FontAwesomeIcon icon={faPrint} />
                    พิมพ์ใบรับ
                  </Link>
                </div>
              </div>
              <ul className="mt-2 space-y-1 text-sm text-slate-800">
                {(linesByReceipt.get(r.id) ?? []).map((l) => {
                  const p = productById.get(l.product_id);
                  return (
                    <li key={l.id}>
                      <span className="font-medium">{p?.sku}</span> {p?.name} —{" "}
                      <span className="font-semibold text-emerald-700">
                        {formatQty(l.quantity)} {p?.unit}
                      </span>
                      {l.lot_number && <span className="text-slate-500"> · Lot {l.lot_number}</span>}
                      {l.expiry_date && <span className="text-slate-500"> · หมดอายุ {thaiDate(l.expiry_date, true)}</span>}
                    </li>
                  );
                })}
              </ul>
              {r.note && <p className="mt-1 whitespace-pre-line text-xs text-slate-400">หมายเหตุ: {r.note}</p>}
              {r.is_cancelled ? (
                <p className="mt-1 text-xs text-gray-500">
                  ยกเลิกโดย {r.cancelled_by_email ?? "-"}: {r.cancel_reason}
                </p>
              ) : (
                order.status !== "cancelled" && (
                  <details className="mt-2">
                    <summary className="cursor-pointer text-xs font-medium text-rose-600">ยกเลิกการรับครั้งนี้ (ตัดสต๊อกออก)</summary>
                    <form action={cancelProductionReceipt.bind(null, id, r.id)} className="mt-2 flex flex-wrap items-center gap-2">
                      <input
                        name="reason"
                        required
                        placeholder="เหตุผล เช่น บันทึกผิด"
                        className="w-64 max-w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-teal-600 focus:outline-none"
                      />
                      <SubmitButton className={dangerButtonClassName} pendingLabel="กำลังยกเลิก...">
                        ยืนยันยกเลิก
                      </SubmitButton>
                    </form>
                  </details>
                )
              )}
            </div>
          ))}
          {(!receipts || receipts.length === 0) && <p className="p-4 text-sm text-slate-400">ยังไม่มีการรับสินค้า</p>}
        </div>
      </section>

      {/* Order status */}
      {order.status !== "cancelled" && order.status !== "completed" && (
        <section className="mt-8 flex flex-wrap gap-6 border-t border-slate-100 pt-6">
          {canReceive && hasActiveReceipts && (
            <StatusAction
              title="ปิดใบผลิต (รับไม่ครบ)"
              hint="ใช้เมื่อผลิตไม่ครบและจะไม่รับส่วนที่เหลือแล้ว"
              action={setProductionOrderStatus.bind(null, id, "close")}
              button="ปิดใบผลิต"
              reasonRequired={false}
            />
          )}
          {order.status === "closed" && (
            <form action={setProductionOrderStatus.bind(null, id, "reopen")}>
              <SubmitButton className={quietButtonClass} pendingLabel="กำลังเปิด...">
                เปิดใบผลิตอีกครั้ง
              </SubmitButton>
            </form>
          )}
          {!hasActiveReceipts && (
            <StatusAction
              title="ยกเลิกใบผลิต"
              hint="ยกเลิกได้เมื่อยังไม่มีการรับสินค้าเข้าคลัง"
              action={setProductionOrderStatus.bind(null, id, "cancel")}
              button="ยกเลิกใบผลิต"
              reasonRequired
            />
          )}
        </section>
      )}
    </div>
  );
}

function StatusAction({
  title,
  hint,
  action,
  button,
  reasonRequired,
}: {
  title: string;
  hint: string;
  action: (formData: FormData) => Promise<void>;
  button: string;
  reasonRequired: boolean;
}) {
  return (
    <details className="min-w-64">
      <summary className="cursor-pointer text-sm font-medium text-rose-600">{title}</summary>
      <p className="mt-1 text-xs text-slate-500">{hint}</p>
      <form action={action} className="mt-2 flex flex-wrap items-center gap-2">
        <input
          name="reason"
          required={reasonRequired}
          placeholder={reasonRequired ? "เหตุผล" : "เหตุผล (ถ้ามี)"}
          className="w-64 max-w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-teal-600 focus:outline-none"
        />
        <SubmitButton className={dangerButtonClassName}>{button}</SubmitButton>
      </form>
    </details>
  );
}
