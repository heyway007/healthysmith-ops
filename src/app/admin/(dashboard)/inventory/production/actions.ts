"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { emptyToNull } from "@/lib/forms";

export type ProductionFormState = { error: string } | null;

function revalidateInventory() {
  revalidatePath("/admin/inventory", "layout");
}

/** Create (id = null) or edit a production order. */
export async function saveProductionOrder(
  id: string | null,
  _prev: ProductionFormState,
  formData: FormData,
): Promise<ProductionFormState> {
  let items: { product_id: string; quantity: number }[];
  try {
    items = JSON.parse(String(formData.get("lines") ?? "[]"));
  } catch {
    return { error: "ข้อมูลรายการสินค้าไม่ถูกต้อง" };
  }

  const supabase = await createClient();
  const { data: savedId, error } = await supabase.rpc("save_production_order", {
    p_id: id,
    p_header: {
      order_date: emptyToNull(formData.get("order_date")),
      due_date: emptyToNull(formData.get("due_date")),
      producer_name: emptyToNull(formData.get("producer_name")),
      note: emptyToNull(formData.get("note")),
    },
    p_items: items.map((i) => ({ product_id: i.product_id, quantity: i.quantity })),
  });
  if (error || !savedId) return { error: error?.message ?? "บันทึกใบผลิตไม่สำเร็จ" };

  revalidateInventory();
  redirect(`/admin/inventory/production/${savedId}`);
}

/** One receipt: the lines (order item, quantity, lot, expiry) are posted together under one receipt number. */
export type ReceiveInput = {
  receipt_date: string;
  note: string;
  lines: { item_id: string; quantity: number; lot_number: string | null; expiry_date: string | null }[];
};

/** A failed receipt returns `error`; a saved one returns the new receipt (the page stays where it is). */
export type ReceiveResult = { error?: string; receiptId?: string; receiptNumber?: string };

/** Receive part (or all) of an order into stock -- one product from its row, or several products in one receipt. */
export async function receiveProductionLines(orderId: string, input: ReceiveInput): Promise<ReceiveResult> {
  const lines = (input.lines ?? [])
    .map((l) => ({
      item_id: String(l.item_id),
      quantity: Number(l.quantity),
      lot_number: String(l.lot_number ?? "").trim() || null,
      expiry_date: String(l.expiry_date ?? "") || null,
    }))
    .filter((l) => Number.isFinite(l.quantity) && l.quantity !== 0);
  if (lines.length === 0) return { error: "กรุณาใส่จำนวนที่รับอย่างน้อย 1 รายการ" };

  const supabase = await createClient();
  const { data: receiptId, error } = await supabase.rpc("receive_production", {
    p_order_id: orderId,
    p_date: emptyToNull(input.receipt_date),
    p_note: emptyToNull(input.note),
    p_lines: lines,
  });
  if (error || !receiptId) return { error: error?.message ?? "รับสินค้าเข้าคลังไม่สำเร็จ" };

  const { data: receipt } = await supabase.from("production_receipts").select("receipt_number").eq("id", receiptId).maybeSingle();
  revalidateInventory();
  return { receiptId, receiptNumber: receipt?.receipt_number };
}

export async function cancelProductionReceipt(orderId: string, receiptId: string, formData: FormData) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_production_receipt", {
    p_receipt_id: receiptId,
    p_reason: String(formData.get("reason") ?? ""),
  });
  if (error) redirect(`/admin/inventory/production/${orderId}?error=${encodeURIComponent(error.message)}`);

  revalidateInventory();
  redirect(`/admin/inventory/production/${orderId}`);
}

/** ปิดใบ / เปิดใบอีกครั้ง / ยกเลิกใบ */
export async function setProductionOrderStatus(orderId: string, action: "close" | "reopen" | "cancel", formData: FormData) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_production_order_status", {
    p_id: orderId,
    p_action: action,
    p_reason: emptyToNull(formData.get("reason")),
  });
  if (error) redirect(`/admin/inventory/production/${orderId}?error=${encodeURIComponent(error.message)}`);

  revalidateInventory();
  redirect(`/admin/inventory/production/${orderId}`);
}
