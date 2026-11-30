import type { NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getCurrentRoles } from "@/lib/current-role";
import { canAccess } from "@/lib/role";
import { logAuditEvent } from "@/lib/audit";
import { xlsxResponse, type Sheet } from "@/lib/xlsx-export";
import { bangkokToday } from "@/lib/thai-money";
import { REGISTER_CATEGORIES, registerCategory } from "../categories";
import { registerSearchFilter } from "../search";

// Excel export of the stock register: a summary sheet (balance per item) plus one
// sheet of movements per category. ?cat= limits it to one category, ?q= filters the movements.
export async function GET(request: NextRequest) {
  const roles = await getCurrentRoles();
  if (!canAccess(roles, ["warehouse"])) return new Response("ไม่มีสิทธิ์", { status: 403 });

  const sp = request.nextUrl.searchParams;
  const only = registerCategory(sp.get("cat"));
  const q = (sp.get("q") ?? "").trim();
  const categories = only ? [only] : REGISTER_CATEGORIES;
  const keys = categories.map((c) => c.key);
  const categoryName = Object.fromEntries(REGISTER_CATEGORIES.map((c) => [c.key, `หมวด ${c.no}: ${c.label}`]));

  const supabase = await createClient();
  let ledgerQuery = supabase
    .from("stock_register_ledger")
    .select("*")
    .in("category", keys)
    .order("entry_date")
    .order("created_at")
    .order("line_no")
    .limit(10000);
  const filter = registerSearchFilter(q);
  if (filter) ledgerQuery = ledgerQuery.or(filter);
  const [{ data: balances }, { data: ledger }] = await Promise.all([
    supabase.from("stock_register_balances").select("*").in("category", keys).order("item_code"),
    ledgerQuery,
  ]);

  const sheets: Sheet[] = [
    {
      name: "สรุปยอดคงเหลือ",
      columns: [
        { header: "หมวด", key: "category", width: 30 },
        { header: "รหัสสินค้า / รหัสวัสดุ", key: "code", width: 20 },
        { header: "รายการสินค้า", key: "name", width: 34 },
        { header: "หน่วยนับ", key: "unit", width: 10 },
        { header: "รับเข้ารวม", key: "qty_in", width: 14 },
        { header: "จ่ายออกรวม", key: "qty_out", width: 14 },
        { header: "คงเหลือ", key: "balance", width: 14 },
        { header: "ราคาต่อหน่วยล่าสุด (ก่อน VAT)", key: "price", money: true, width: 18 },
        { header: "มูลค่ารับเข้า", key: "value_in", money: true },
        { header: "มูลค่าจ่ายออก", key: "value_out", money: true },
        { header: "มูลค่าคงเหลือ", key: "value", money: true },
      ],
      rows: (balances ?? []).map((b) => ({
        category: categoryName[b.category],
        code: b.item_code,
        name: b.item_name,
        unit: b.unit,
        qty_in: b.qty_in,
        qty_out: b.qty_out,
        balance: b.balance_qty,
        price: b.last_unit_price,
        value_in: b.value_in,
        value_out: b.value_out,
        value: b.balance_value,
      })),
    },
    ...categories.map((c): Sheet => {
      const showValue = c.kind === "stock";
      return {
        name: `หมวด ${c.no} ${c.label}`.replace(/[\\/?*[\]:]/g, "-"),
        columns: [
          { header: "วันที่ทำรายการ", key: "date", width: 14 },
          { header: "เลขที่เอกสาร", key: "doc", width: 14 },
          { header: "รหัสสินค้า / รหัสวัสดุ", key: "code", width: 20 },
          { header: "รายการสินค้า", key: "name", width: 34 },
          { header: "หน่วยนับ", key: "unit", width: 10 },
          { header: c.inLabel, key: "qty_in", width: 16 },
          { header: c.outLabel, key: "qty_out", width: 16 },
          { header: "จำนวนคงเหลือ", key: "balance", width: 14 },
          ...(showValue
            ? [
                { header: "ราคาต่อหน่วย (ก่อน VAT)", key: "price", money: true, width: 18 },
                { header: "มูลค่ารับเข้า", key: "value_in", money: true },
                { header: "มูลค่าจ่ายออก", key: "value_out", money: true },
                { header: "มูลค่าคงเหลือ", key: "value", money: true },
              ]
            : []),
          { header: "หมายเหตุ", key: "note", width: 30 },
          { header: "สถานะ", key: "status", width: 12 },
          { header: "เหตุผลที่ยกเลิก", key: "cancel_reason", width: 30 },
        ],
        rows: (ledger ?? [])
          .filter((e) => e.category === c.key)
          .map((e) => ({
            date: e.entry_date,
            doc: e.doc_number,
            code: e.item_code,
            name: e.item_name,
            unit: e.unit,
            qty_in: e.qty_in || null,
            qty_out: e.qty_out || null,
            // a cancelled line doesn't count: no running balance on it
            balance: e.is_cancelled ? null : e.balance_qty,
            price: e.unit_price,
            value_in: e.qty_in ? e.value_in : null,
            value_out: e.qty_out ? e.value_out : null,
            value: e.is_cancelled ? null : e.balance_value,
            note: e.note,
            status: e.is_cancelled ? "ยกเลิก" : "ใช้งาน",
            cancel_reason: e.cancel_reason,
          })),
      };
    }),
  ];

  await logAuditEvent("data.export", {
    details: { document: "stock_register", category: only?.key ?? "all", q, rows: (ledger ?? []).length },
  });

  return xlsxResponse(`ทะเบียนสต๊อก-${only ? `หมวด${only.no}-` : ""}${bangkokToday()}.xlsx`, sheets);
}
