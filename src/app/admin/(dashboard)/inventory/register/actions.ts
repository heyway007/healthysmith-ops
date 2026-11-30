"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { emptyToNull, errorMessage } from "@/lib/forms";
import { formatQty } from "../labels";
import { registerCategory } from "./categories";

/** A failed save returns `error`; a successful one returns `message` (the page stays where it is). */
export type RegisterResult = { error?: string; message?: string } | undefined;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function amount(value: FormDataEntryValue | null) {
  const s = String(value ?? "").trim();
  return s === "" ? null : Number(s);
}

/** Add (id = null) or edit one line of the stock register. */
export async function saveRegisterEntry(id: string | null, formData: FormData): Promise<RegisterResult> {
  try {
    const category = registerCategory(String(formData.get("category") ?? ""));
    if (!category) return { error: "กรุณาเลือกหมวด" };

    const entryDate = String(formData.get("entry_date") ?? "");
    const itemCode = String(formData.get("item_code") ?? "").trim().toUpperCase();
    const itemName = String(formData.get("item_name") ?? "").trim();
    const unit = String(formData.get("unit") ?? "").trim();
    const qtyIn = amount(formData.get("qty_in")) ?? 0;
    const qtyOut = amount(formData.get("qty_out")) ?? 0;
    const price = amount(formData.get("unit_price"));

    if (!DATE_RE.test(entryDate)) return { error: "กรุณาระบุวันที่ทำรายการ" };
    if (!itemCode) return { error: "กรุณาระบุรหัสสินค้า / รหัสวัสดุ" };
    if (!itemName) return { error: "กรุณาระบุรายการสินค้า" };
    if (!unit) return { error: "กรุณาระบุหน่วยนับ" };
    if (![qtyIn, qtyOut].every((n) => Number.isFinite(n) && n >= 0)) return { error: "จำนวนต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป" };
    if (qtyIn === 0 && qtyOut === 0) return { error: "กรุณาระบุจำนวนรับเข้าหรือจำนวนจ่ายออกอย่างน้อยหนึ่งช่อง" };
    if (price !== null && (!Number.isFinite(price) || price < 0)) return { error: "ราคาต่อหน่วยต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป" };
    if (category.kind === "stock" && price === null) {
      return { error: `หมวด${category.label}ต้องระบุราคาต่อหน่วย (ก่อน VAT) เพื่อคำนวณมูลค่า` };
    }

    const supabase = await createClient();

    // Taking out more than what's on hand would leave a negative balance.
    if (qtyOut > 0) {
      const { data: bal } = await supabase
        .from("stock_register_balances")
        .select("balance_qty")
        .eq("category", category.key)
        .eq("item_code", itemCode)
        .maybeSingle();
      let onHand = bal?.balance_qty ?? 0;
      if (id) {
        // editing: take this line's own effect out of the balance first
        const { data: old } = await supabase
          .from("stock_register_entries")
          .select("category, item_code, qty_in, qty_out, is_cancelled")
          .eq("id", id)
          .maybeSingle();
        if (old?.is_cancelled) return { error: "รายการที่ยกเลิกแล้วแก้ไขไม่ได้ — ให้บันทึกรายการใหม่แทน" };
        if (old && old.category === category.key && old.item_code === itemCode) onHand -= old.qty_in - old.qty_out;
      }
      if (onHand + qtyIn - qtyOut < 0) {
        return { error: `จ่ายออกเกินยอดคงเหลือ — ${itemCode} คงเหลือ ${formatQty(onHand + qtyIn)} ${unit}` };
      }
    }

    if (id && qtyOut === 0) {
      const { data: old } = await supabase.from("stock_register_entries").select("is_cancelled").eq("id", id).maybeSingle();
      if (old?.is_cancelled) return { error: "รายการที่ยกเลิกแล้วแก้ไขไม่ได้ — ให้บันทึกรายการใหม่แทน" };
    }

    const fields = {
      category: category.key,
      entry_date: entryDate,
      item_code: itemCode,
      item_name: itemName,
      unit,
      qty_in: qtyIn,
      qty_out: qtyOut,
      unit_price: price ?? 0,
      note: emptyToNull(formData.get("note")),
    };
    const { error } = id
      ? await supabase.from("stock_register_entries").update(fields).eq("id", id)
      : await supabase.from("stock_register_entries").insert(fields);
    if (error) return { error: error.message };

    revalidatePath("/admin/inventory/register");
    return { message: id ? `แก้ไขรายการ ${itemCode} แล้ว` : `เพิ่มรายการ ${itemCode} · ${itemName} แล้ว` };
  } catch (err) {
    return { error: errorMessage(err) };
  }
}

/** ยกเลิกรายการ: the line stays in the register as history but stops counting in every balance. */
export async function cancelRegisterEntry(id: string, returnTo: string, formData: FormData) {
  // only come back to the register page
  const back = /^\/admin\/inventory\/register(\?[\w=%&.-]*)?$/.test(returnTo) ? returnTo : "/admin/inventory/register";
  const join = back.includes("?") ? "&" : "?";
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_stock_register_entry", {
    p_id: id,
    p_reason: String(formData.get("reason") ?? ""),
  });
  if (error) redirect(`${back}${join}error=${encodeURIComponent(error.message)}`);

  revalidatePath("/admin/inventory/register", "layout");
  redirect(`${back}${join}cancelled=1`);
}
