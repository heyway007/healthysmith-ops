"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { emptyToNull, errorMessage } from "@/lib/forms";
import { registerCategory } from "./categories";

/** A failed save returns `error`; a successful one returns `message` and the document number (the page stays where it is). */
export type RegisterResult = { error?: string; message?: string; doc?: string } | undefined;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

type LineInput = { item_code?: unknown; item_name?: unknown; unit?: unknown; qty_in?: unknown; qty_out?: unknown; unit_price?: unknown };

function amount(value: unknown) {
  const s = String(value ?? "").trim();
  return s === "" ? null : Number(s);
}

/** Post one ทะเบียนสต๊อก document: one category, one date, any number of item lines. */
export async function postRegisterDocument(formData: FormData): Promise<RegisterResult> {
  try {
    const category = registerCategory(String(formData.get("category") ?? ""));
    if (!category) return { error: "กรุณาเลือกหมวด" };

    const entryDate = String(formData.get("entry_date") ?? "");
    if (!DATE_RE.test(entryDate)) return { error: "กรุณาระบุวันที่ทำรายการ" };

    let raw: unknown;
    try {
      raw = JSON.parse(String(formData.get("lines") ?? "[]"));
    } catch {
      raw = null;
    }
    if (!Array.isArray(raw) || raw.length === 0) return { error: "กรุณาใส่รายการอย่างน้อย 1 รายการ" };

    const lines = [];
    for (const [n, l] of (raw as LineInput[]).entries()) {
      const at = `รายการที่ ${n + 1}`;
      const code = String(l.item_code ?? "").trim().toUpperCase();
      const name = String(l.item_name ?? "").trim();
      const unit = String(l.unit ?? "").trim();
      const qtyIn = amount(l.qty_in) ?? 0;
      const qtyOut = amount(l.qty_out) ?? 0;
      const price = amount(l.unit_price);

      if (!code) return { error: `${at}: กรุณาระบุรหัสสินค้า / รหัสวัสดุ` };
      if (!name) return { error: `${at}: กรุณาระบุรายการสินค้า` };
      if (!unit) return { error: `${at}: กรุณาระบุหน่วยนับ` };
      if (![qtyIn, qtyOut].every((v) => Number.isFinite(v) && v >= 0)) return { error: `${at}: จำนวนต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป` };
      if (qtyIn === 0 && qtyOut === 0) return { error: `${at}: กรุณาระบุจำนวนรับเข้าหรือจำนวนจ่ายออกอย่างน้อยหนึ่งช่อง` };
      if (price !== null && (!Number.isFinite(price) || price < 0)) return { error: `${at}: ราคาต่อหน่วยต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป` };
      if (category.kind === "stock" && price === null) {
        return { error: `${at}: หมวด${category.label}ต้องระบุราคาต่อหน่วย (ก่อน VAT) เพื่อคำนวณมูลค่า` };
      }
      lines.push({ item_code: code, item_name: name, unit, qty_in: qtyIn, qty_out: qtyOut, unit_price: price ?? 0 });
    }

    const supabase = await createClient();
    const { data: docNumber, error } = await supabase.rpc("post_stock_register_document", {
      p_category: category.key,
      p_date: entryDate,
      p_note: emptyToNull(formData.get("note")),
      p_lines: lines,
    });
    if (error) return { error: error.message };

    revalidatePath("/admin/inventory/register", "layout");
    return { message: `บันทึกเอกสาร ${docNumber} (${lines.length} รายการ) แล้ว`, doc: docNumber ?? undefined };
  } catch (err) {
    return { error: errorMessage(err) };
  }
}

/** ยกเลิกเอกสาร: every line of it stays in the register as history but stops counting in every balance. */
export async function cancelRegisterDocument(docNumber: string, returnTo: string, formData: FormData) {
  // only come back to the register page
  const back = /^\/admin\/inventory\/register(\?[\w=%&.-]*)?$/.test(returnTo) ? returnTo : "/admin/inventory/register";
  const join = back.includes("?") ? "&" : "?";
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_stock_register_document", {
    p_doc: docNumber,
    p_reason: String(formData.get("reason") ?? ""),
  });
  if (error) redirect(`${back}${join}error=${encodeURIComponent(error.message)}`);

  revalidatePath("/admin/inventory/register", "layout");
  redirect(`${back}${join}cancelled=${encodeURIComponent(docNumber)}`);
}
