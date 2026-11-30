"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faCheck,
  faCheckDouble,
  faCircleCheck,
  faEraser,
  faPlus,
  faPrint,
  faSpinner,
  faTrash,
  faTriangleExclamation,
  faTruckRampBox,
  faXmark,
} from "@fortawesome/free-solid-svg-icons";
import { DateInput } from "@/components/ui/date-input";
import { addMonths, shortDate } from "@/components/inventory/lots";
import { BarcodeScanButton, findByBarcode, type ScanFeedback } from "@/components/inventory/barcode-scanner";
import { formCardClassName, submitButtonClassName } from "@/lib/ui-classes";
import { formatQty } from "../../labels";
import type { ReceiveInput, ReceiveResult } from "../actions";

export type LineItem = {
  /** production_order_items.id */
  id: string;
  productId: string;
  sku: string;
  barcode: string | null;
  name: string;
  unit: string;
  ordered: number;
  received: number;
  trackLot: boolean;
  /** อายุสินค้า (months): the expiry filled in for each new line = today + this */
  shelfLifeMonths: number | null;
  /** lots that already exist for this product (offered as you type; fill in the expiry) */
  lots: { lot_number: string; expiry_date: string | null; on_hand: number }[];
};

type Row = { key: number; qty: string; lot: string; expiry: string; expiryAuto: boolean };

/** quantities have up to 3 decimals; keeps 0.1 + 0.2 from showing up as 0.30000000000000004 */
const r3 = (n: number) => Math.round(n * 1000) / 1000;

// colours are kept apart from the rest so a state never has two competing border / background classes
const cellBase = "w-full rounded-md border px-2 py-1.5 text-sm focus:border-teal-600 focus:outline-none";
const tone = {
  normal: "border-teal-200 bg-white",
  filled: "border-emerald-400 bg-emerald-50 font-medium text-emerald-800",
  over: "border-orange-400 bg-orange-50 font-medium text-orange-700",
};
const cellInput = `${cellBase} ${tone.normal}`;
const toolButton =
  "flex items-center gap-2 rounded-lg border border-teal-300 bg-white px-3 py-1.5 text-sm font-medium text-teal-700 transition-colors hover:bg-teal-50 disabled:opacity-50";
/** the "รับรอบนี้" columns are tinted, so they read as one panel next to the figures of the order */
const panel = "bg-cyan-50/60";

function ProgressBar({ pct }: { pct: number }) {
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-teal-100">
        <div className={`h-full rounded-full ${pct >= 100 ? "bg-emerald-500" : "bg-cyan-500"}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="w-9 text-right text-xs text-teal-600">{pct}%</span>
    </div>
  );
}

/**
 * The products of a production order, one row each: what was ordered, received
 * and is still due, and -- while the order can still receive -- the lines to
 * fill in for this receipt (quantity, Lot, expiry) on that same row, with the
 * "รับเข้า" button at the end of it.
 *
 * "รับเข้า" receives that product alone (one receipt). When several products are
 * filled in, a button under the table receives them together in one receipt.
 * Either way the page stays where it is: a message with the receipt number
 * (and a print link) pops up, the figures of the row update, and whatever else
 * was typed stays. "+ ล็อต" adds another line under the product for a second
 * lot (the product's cells span its lines).
 */
export function ProductionLines({
  items,
  canReceive,
  action,
  today,
  lotExample,
}: {
  items: LineItem[];
  canReceive: boolean;
  action: (input: ReceiveInput) => Promise<ReceiveResult>;
  today: string;
  lotExample: string;
}) {
  const lines = items.map((i) => ({ ...i, remaining: r3(Math.max(i.ordered - i.received, 0)) }));
  const receivable = canReceive ? lines.filter((i) => i.remaining > 0) : [];

  const nextKey = useRef(1);
  const shelf = (item: LineItem) => (item.shelfLifeMonths ? addMonths(today, item.shelfLifeMonths) : "");
  const makeRow = (item: LineItem, key: number): Row => ({ key, qty: "", lot: "", expiry: shelf(item), expiryAuto: !!shelf(item) });

  // a product has no entry until something is typed into it (or it was just received): it shows one empty line
  const [rows, setRows] = useState<Record<string, Row[]>>({});
  const fresh = (item: LineItem) => [makeRow(item, 0)];
  const rowsOf = (item: LineItem) => rows[item.id] ?? fresh(item);
  const setItemRows = (item: LineItem, fn: (list: Row[]) => Row[]) => setRows((r) => ({ ...r, [item.id]: fn(r[item.id] ?? fresh(item)) }));
  const patch = (item: LineItem, key: number, p: Partial<Row>) => setItemRows(item, (list) => list.map((x) => (x.key === key ? { ...x, ...p } : x)));

  // two scans can land before React re-renders, so the scan handler works on a ref
  const rowsRef = useRef(rows);
  useEffect(() => {
    rowsRef.current = rows;
  });

  const [note, setNote] = useState("");
  const [pendingScope, setPendingScope] = useState<string | null>(null); // "all" or the item being received
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ message: string; receiptId?: string; receiptNumber?: string } | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  // the "received" message fades away on its own; an error stays until closed
  useEffect(() => {
    if (!saved) return;
    const t = setTimeout(() => setSaved(null), 10000);
    return () => clearTimeout(t);
  }, [saved]);

  const sumOf = (item: LineItem) => r3(rowsOf(item).reduce((s, r) => s + (Number(r.qty) || 0), 0));
  const totalQty = r3(receivable.reduce((s, i) => s + sumOf(i), 0));
  const filled = receivable.filter((i) => sumOf(i) > 0).length;
  const overCount = receivable.filter((i) => sumOf(i) > i.remaining).length;
  const busy = pendingScope !== null;

  // Each scan adds 1 to the item's last lot line. The items are the order's own,
  // so a product that isn't on this order (or is fully received) is reported, not added.
  const handleScan = (code: string): ScanFeedback => {
    const item = findByBarcode(receivable, code);
    if (!item) return { ok: false, message: "สินค้านี้ไม่อยู่ในรายการค้างรับของใบผลิตนี้" };
    const list = rowsRef.current[item.id] ?? fresh(item);
    const last = list[list.length - 1];
    const qty = (Number(last.qty) || 0) + 1;
    const total = list.reduce((s, r) => s + (Number(r.qty) || 0), 0) + 1;
    if (total > item.remaining) {
      return { ok: false, message: `${item.sku} — เกินจำนวนค้างรับ (${formatQty(item.remaining)} ${item.unit})` };
    }
    const next = { ...rowsRef.current, [item.id]: list.map((x) => (x.key === last.key ? { ...x, qty: String(qty) } : x)) };
    rowsRef.current = next;
    setRows(next);
    return { ok: true, message: `${item.sku} ${item.name} · รับรอบนี้ ${formatQty(total)} ${item.unit}` };
  };

  // everything still due, in the first line of each product (what the other lines already hold is kept)
  const fillAll = () =>
    setRows((r) => ({
      ...r,
      ...Object.fromEntries(
        receivable.map((item) => {
          const list = r[item.id] ?? fresh(item);
          const rest = r3(item.remaining - list.slice(1).reduce((s, x) => s + (Number(x.qty) || 0), 0));
          return [item.id, list.map((x, i) => (i === 0 ? { ...x, qty: rest > 0 ? String(rest) : "" } : x))];
        }),
      ),
    }));
  const clearAll = () => setRows((r) => Object.fromEntries(Object.entries(r).map(([id, list]) => [id, list.map((x) => ({ ...x, qty: "" }))])));

  /** scope = one product's id (its "รับเข้า" button) or "all" (every product that has a quantity, in one receipt) */
  const submit = async (scope: string) => {
    const form = formRef.current;
    if (!form || busy) return;
    const targets = scope === "all" ? receivable : receivable.filter((i) => i.id === scope);
    if (targets.length === 0) return;

    // the browser's own checks (Lot required, quantity within what is due, a real date):
    // the whole form for "all", otherwise just this product's lines and the shared date
    const ok =
      scope === "all"
        ? form.reportValidity()
        : [...form.querySelectorAll<HTMLInputElement>(`tr[data-item="${scope}"] input, #receipt_date`)].every((f) => f.reportValidity());
    if (!ok) return;

    const send = targets.flatMap((item) =>
      rowsOf(item)
        .filter((r) => Number(r.qty) > 0)
        .map((r) => ({ item_id: item.id, quantity: Number(r.qty), lot_number: r.lot.trim() || null, expiry_date: r.expiry || null })),
    );
    if (send.length === 0) {
      setError("ใส่จำนวนที่รับอย่างน้อย 1 รายการ");
      return;
    }

    setError(null);
    setSaved(null);
    setPendingScope(scope);
    try {
      const res = await action({ receipt_date: String(new FormData(form).get("receipt_date") ?? ""), note, lines: send });
      if (res.error) {
        setError(res.error);
        return;
      }
      // what was received is cleared from its lines; everything else stays as typed
      const done = new Set(send.map((l) => l.item_id));
      setRows((r) => ({
        ...r,
        ...Object.fromEntries(targets.filter((i) => done.has(i.id)).map((i) => [i.id, [makeRow(i, nextKey.current++)]])),
      }));
      setNote("");
      const qty = r3(send.reduce((s, l) => s + l.quantity, 0));
      const only = targets.length === 1 ? targets[0] : null;
      setSaved({
        message: only ? `${only.sku} ${only.name} · ${formatQty(qty)} ${only.unit}` : `${done.size} รายการ · รวม ${formatQty(qty)}`,
        receiptId: res.receiptId,
        receiptNumber: res.receiptNumber,
      });
    } catch {
      setError("เชื่อมต่อไม่ได้ ลองรับอีกครั้ง");
    } finally {
      setPendingScope(null);
    }
  };

  const totalOrdered = lines.reduce((s, i) => s + i.ordered, 0);
  const totalReceived = lines.reduce((s, i) => s + i.received, 0);
  const pctOf = (done: number, of: number) => (of > 0 ? Math.min(100, Math.round((done / of) * 100)) : 0);

  const table = (
    <div
      className={
        canReceive
          ? "overflow-x-auto rounded-xl border border-teal-100 bg-white"
          : "overflow-x-auto rounded-2xl border border-teal-100 bg-white shadow-sm"
      }
    >
      <table className="stack-table w-full table-fixed text-sm md:min-w-[900px]">
        <colgroup className="max-md:hidden">
          <col />
          {canReceive ? (
            <>
              <col className="w-15" />
              <col className="w-14" />
              <col className="w-15" />
              <col className="w-22" />
              <col className="w-30" />
              <col className="w-35" />
              <col className="w-25" />
              <col className="w-23" />
            </>
          ) : (
            <>
              <col className="w-24" />
              <col className="w-20" />
              <col className="w-24" />
            </>
          )}
        </colgroup>
        <thead>
          {canReceive ? (
            <>
              <tr className="text-left text-xs font-medium text-teal-700">
                <th rowSpan={2} className="bg-teal-50 px-4 py-2">สินค้า</th>
                <th rowSpan={2} className="bg-teal-50 px-2 py-2 text-right">สั่งผลิต</th>
                <th rowSpan={2} className="bg-teal-50 px-2 py-2 text-right">รับแล้ว</th>
                <th rowSpan={2} className="bg-teal-50 px-2 py-2 text-right">ค้างรับ</th>
                <th colSpan={5} className="bg-teal-700 px-3 py-1.5 text-center text-white">
                  <FontAwesomeIcon icon={faTruckRampBox} className="mr-2" />
                  รับเข้าคลังรอบนี้
                </th>
              </tr>
              <tr className="bg-cyan-50 text-left text-xs font-medium text-teal-700">
                <th className="py-1.5 pl-2 pr-4 text-right">จำนวนที่รับ</th>
                <th className="px-2 py-1.5">Lot</th>
                <th className="px-2 py-1.5">วันหมดอายุ</th>
                <th className="px-2 py-1.5" />
                <th className="px-2 py-1.5" />
              </tr>
            </>
          ) : (
            <tr className="border-b border-teal-100 bg-linear-to-r from-teal-50 to-cyan-50 text-left text-xs font-medium text-teal-700">
              <th className="px-4 py-3">สินค้า</th>
              <th className="px-3 py-3 text-right">สั่งผลิต</th>
              <th className="px-3 py-3 text-right">รับแล้ว</th>
              <th className="px-3 py-3 text-right">ค้างรับ</th>
            </tr>
          )}
        </thead>

        {lines.map((item) => {
          const receiving = receivable.some((i) => i.id === item.id);
          const list = rowsOf(item);
          const span = receiving ? list.length : 1;
          const total = receiving ? sumOf(item) : 0;
          const over = total > item.remaining;

          // the cells that describe the product and its order figures (they span the lot lines)
          const figures = (
            <>
              <td rowSpan={span} data-stack="title" className="px-4 py-3 align-middle">
                <Link href={`/admin/inventory/stock/${item.productId}`} className="text-teal-900 hover:text-orange-600">
                  <span className="font-medium">{item.sku}</span> {item.name}
                </Link>
                {item.trackLot && (
                  <span className="ml-2 rounded-full bg-cyan-100 px-2 py-0.5 text-xs font-medium text-cyan-700">ติดตามเป็นล็อต</span>
                )}
                <div className="mt-1.5 max-w-64">
                  <ProgressBar pct={pctOf(item.received, item.ordered)} />
                </div>
                {receiving && list.length > 1 && (
                  <p className={`mt-1 text-xs ${over ? "font-medium text-orange-600" : "text-teal-500"}`}>
                    รวมรอบนี้ {formatQty(total)} / ค้างรับ {formatQty(item.remaining)} {item.unit}
                    {over && " — เกินจำนวนที่สั่งผลิต"}
                  </p>
                )}
                {receiving && item.lots.length > 0 && (
                  <datalist id={`recv-lots-${item.id}`}>
                    {item.lots.map((l) => (
                      <option key={l.lot_number} value={l.lot_number}>
                        คงเหลือ {formatQty(l.on_hand)}
                        {l.expiry_date ? ` · หมด ${shortDate(l.expiry_date)}` : ""}
                      </option>
                    ))}
                  </datalist>
                )}
              </td>
              <td rowSpan={span} data-label="สั่งผลิต" className="px-2 py-2 text-right align-middle text-teal-800">
                <span>
                  {formatQty(item.ordered)} <span className="text-xs text-teal-500 md:block">{item.unit}</span>
                </span>
              </td>
              <td rowSpan={span} data-label="รับแล้ว" className="px-2 py-2 text-right align-middle font-medium text-emerald-700">
                {formatQty(item.received)}
              </td>
              <td rowSpan={span} data-label="ค้างรับ" className="px-2 py-2 text-right align-middle font-medium text-amber-700">
                <span>
                  {formatQty(item.remaining)} <span className="text-xs font-normal text-teal-500 md:block">{item.unit}</span>
                </span>
              </td>
            </>
          );

          // nothing to fill in: the figures only (read-only view, or a product that is already complete)
          if (!receiving) {
            return (
              <tbody key={item.id} className="border-t border-teal-100">
                <tr>
                  {figures}
                  {canReceive && (
                    <td colSpan={5} className="bg-emerald-50/60 px-3 py-2 text-center text-xs font-medium text-emerald-700">
                      <FontAwesomeIcon icon={faCircleCheck} className="mr-1.5" />
                      รับครบแล้ว
                    </td>
                  )}
                </tr>
              </tbody>
            );
          }

          const nothing = total <= 0;
          const mine = pendingScope === item.id;
          const blocked = (busy && !mine) || nothing || over;

          return (
            <tbody key={item.id} className="border-t border-teal-100">
              {list.map((r, idx) => {
                const typed = item.lots.find((l) => l.lot_number === r.lot.trim().toUpperCase());
                const dashed = idx > 0 ? "border-t border-dashed border-teal-200" : "";
                const last = idx === list.length - 1;
                return (
                  <tr key={r.key} data-item={item.id}>
                    {idx === 0 && figures}
                    <td
                      data-label={idx === 0 ? "รับรอบนี้" : `ล็อตที่ ${idx + 1} · จำนวน`}
                      className={`${panel} ${dashed} px-2 py-2 align-middle`}
                    >
                      <input
                        type="number"
                        inputMode="decimal"
                        min="0"
                        max={item.remaining}
                        step="any"
                        value={r.qty}
                        onChange={(e) => patch(item, r.key, { qty: e.target.value })}
                        placeholder={idx === 0 && list.length === 1 ? formatQty(item.remaining) : ""}
                        aria-label={`จำนวนรับ ${item.sku} ล็อตที่ ${idx + 1}`}
                        className={`${cellBase} text-right ${over ? tone.over : Number(r.qty) > 0 ? tone.filled : tone.normal}`}
                      />
                    </td>
                    <td data-label="Lot" className={`${panel} ${dashed} px-2 py-2 align-middle`}>
                      <div className="min-w-0 flex-1">
                        <input
                          value={r.lot}
                          list={`recv-lots-${item.id}`}
                          onChange={(e) => {
                            const m = item.lots.find((l) => l.lot_number === e.target.value.trim().toUpperCase());
                            patch(item, r.key, {
                              lot: e.target.value,
                              ...(m?.expiry_date && (!r.expiry || r.expiryAuto) ? { expiry: m.expiry_date, expiryAuto: false } : {}),
                            });
                          }}
                          required={item.trackLot && r.qty.trim() !== ""}
                          placeholder={item.trackLot ? `${lotExample}-${String.fromCharCode(65 + idx)} *` : "(ไม่บังคับ)"}
                          autoComplete="off"
                          aria-label={`Lot ${item.sku} ล็อตที่ ${idx + 1}`}
                          className={cellInput}
                        />
                        {typed && <p className="mt-0.5 text-[11px] text-teal-500">ล็อตเดิม · คงเหลือ {formatQty(typed.on_hand)}</p>}
                      </div>
                    </td>
                    <td data-label="วันหมดอายุ" className={`${panel} ${dashed} px-2 py-2 align-middle`}>
                      <div className="min-w-0 flex-1">
                        <DateInput
                          value={r.expiry}
                          onChange={(e) => patch(item, r.key, { expiry: e.target.value, expiryAuto: false })}
                          aria-label={`วันหมดอายุ ${item.sku} ล็อตที่ ${idx + 1}`}
                          className={cellInput}
                        />
                        {r.expiryAuto && r.expiry && (
                          <p className="mt-0.5 text-[11px] text-teal-500">อายุสินค้า {item.shelfLifeMonths} เดือน (แก้ได้)</p>
                        )}
                        {typed?.expiry_date && r.expiry && r.expiry !== typed.expiry_date && (
                          <p className="mt-0.5 text-[11px] text-orange-600">ล็อตนี้หมดอายุ {shortDate(typed.expiry_date)} อยู่แล้ว</p>
                        )}
                      </div>
                    </td>
                    <td className={`${panel} ${dashed} px-2 py-2 align-middle`}>
                      <div className="flex items-center justify-end gap-1.5">
                        {idx > 0 && (
                          <button
                            type="button"
                            onClick={() => setItemRows(item, (l) => l.filter((x) => x.key !== r.key))}
                            className="rounded-md border border-orange-200 bg-white p-1.5 text-orange-500 hover:border-orange-400 hover:bg-orange-50"
                            title="ลบล็อตนี้"
                            aria-label={`ลบล็อตที่ ${idx + 1} ของ ${item.sku}`}
                          >
                            <FontAwesomeIcon icon={faTrash} className="text-xs" />
                          </button>
                        )}
                        {last && (
                          <button
                            type="button"
                            onClick={() => setItemRows(item, (l) => [...l, makeRow(item, nextKey.current++)])}
                            className="flex items-center gap-1 whitespace-nowrap rounded-md border border-teal-300 bg-white px-2 py-1.5 text-xs font-medium text-teal-700 hover:bg-teal-50"
                            title="เพิ่มอีกล็อตของสินค้านี้ (ใส่ Lot และวันหมดอายุแยกบรรทัด)"
                          >
                            <FontAwesomeIcon icon={faPlus} className="text-[10px]" />
                            ล็อต
                          </button>
                        )}
                      </div>
                    </td>
                    {/* the receive button closes the product's last line, so it is the end of the row */}
                    <td className={`${panel} ${dashed} px-2 py-2 align-middle`}>
                      {last && (
                        <button
                          type="button"
                          onClick={() => submit(item.id)}
                          disabled={blocked || mine}
                          title={
                            over
                              ? "รับเกินจำนวนค้างรับ — แก้จำนวนก่อน"
                              : nothing
                                ? "ใส่จำนวนที่รับก่อน"
                                : `รับ ${item.sku} ${formatQty(total)} ${item.unit} เข้าคลัง`
                          }
                          className={`flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-md border px-2 py-1.5 text-sm font-medium transition-colors ${
                            blocked
                              ? "cursor-not-allowed border-teal-200 bg-white text-teal-300"
                              : "border-orange-600/40 bg-linear-to-r from-orange-500 to-orange-600 text-white shadow-sm hover:from-orange-600 hover:to-orange-700 disabled:cursor-wait disabled:opacity-80"
                          }`}
                        >
                          <FontAwesomeIcon icon={mine ? faSpinner : faCheck} spin={mine} className="text-xs" />
                          รับเข้า
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          );
        })}

        <tfoot>
          <tr className="border-t border-teal-200 bg-teal-50/60">
            <td className="px-4 py-3">
              <div className="flex items-center justify-end gap-3">
                <span className="text-teal-700">รวม</span>
                <div className="w-40">
                  <ProgressBar pct={pctOf(totalReceived, totalOrdered)} />
                </div>
              </div>
            </td>
            <td data-label="สั่งผลิต" className="px-2 py-3 text-right font-semibold text-teal-900">{formatQty(totalOrdered)}</td>
            <td data-label="รับแล้ว" className="px-2 py-3 text-right font-semibold text-emerald-700">{formatQty(totalReceived)}</td>
            <td data-label="ค้างรับ" className="px-2 py-3 text-right font-semibold text-amber-700">
              {formatQty(Math.max(r3(totalOrdered - totalReceived), 0))}
            </td>
            {canReceive && (
              <td colSpan={5} className={`${panel} px-3 py-3 text-right text-teal-800`}>
                รวมรับรอบนี้ <span className="text-base font-semibold">{formatQty(totalQty)}</span>
              </td>
            )}
          </tr>
        </tfoot>
      </table>
    </div>
  );

  const messages = (
    <>
      {saved && (
        <div
          role="status"
          className="fixed inset-x-4 top-4 z-50 mx-auto flex max-w-md items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700 shadow-lg"
        >
          <FontAwesomeIcon icon={faCircleCheck} className="mt-0.5 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">รับสินค้าเข้าคลังแล้ว{saved.receiptNumber ? ` · ใบรับ ${saved.receiptNumber}` : ""}</p>
            <p className="mt-0.5 break-words">{saved.message}</p>
            {saved.receiptId && (
              <a
                href={`/admin/print/inventory/production-receipts?id=${saved.receiptId}`}
                target="_blank"
                rel="noreferrer"
                className="mt-1 inline-flex items-center gap-1.5 font-medium underline"
              >
                <FontAwesomeIcon icon={faPrint} className="text-xs" />
                พิมพ์ใบรับ{saved.receiptNumber ? ` ${saved.receiptNumber}` : ""}
              </a>
            )}
          </div>
          <button type="button" onClick={() => setSaved(null)} aria-label="ปิด" className="shrink-0 text-emerald-400 hover:text-emerald-700">
            <FontAwesomeIcon icon={faXmark} />
          </button>
        </div>
      )}
      {error && (
        <div
          role="alert"
          className="fixed inset-x-4 top-4 z-50 mx-auto flex max-w-md items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 shadow-lg"
        >
          <FontAwesomeIcon icon={faTriangleExclamation} className="mt-0.5 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">รับสินค้าไม่สำเร็จ</p>
            <p className="mt-0.5 break-words">{error}</p>
          </div>
          <button type="button" onClick={() => setError(null)} aria-label="ปิด" className="shrink-0 text-rose-400 hover:text-rose-700">
            <FontAwesomeIcon icon={faXmark} />
          </button>
        </div>
      )}
    </>
  );

  // the message stays up even when this receipt completed the order and the receiving panel goes away
  if (!canReceive) {
    return (
      <>
        {messages}
        <div className="mt-6">{table}</div>
      </>
    );
  }

  return (
    <>
      {messages}
      <section id="receive" className={`mt-6 ${formCardClassName}`}>
        {/* nothing submits this form: every button below posts through submit(), and Enter in a field must not post anything */}
        <form
          ref={formRef}
          onSubmit={(e) => e.preventDefault()}
          onKeyDown={(e) => {
            if (e.key === "Enter" && e.target instanceof HTMLInputElement) e.preventDefault();
          }}
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 flex-1 basis-80">
              <h3 className="flex items-center gap-2 font-semibold text-teal-950">
                <FontAwesomeIcon icon={faTruckRampBox} className="text-teal-600" />
                รายการสินค้า / รับสินค้าเข้าคลัง
              </h3>
              <p className="mt-1 text-sm text-teal-700">
                ใส่จำนวนที่ได้รับรอบนี้ในแถวของสินค้านั้น แล้วกด &quot;รับเข้า&quot; ท้ายแถว — รับแยกได้หลายครั้งจนครบ · ผลิตสินค้าเดียวกันหลายล็อต กด
                &quot;+ ล็อต&quot; แล้วใส่เลข Lot และวันหมดอายุของแต่ละล็อต
              </p>
            </div>
            <div className="w-44 shrink-0">
              <label className="block text-sm font-medium text-teal-800" htmlFor="receipt_date">
                วันที่รับ
              </label>
              <DateInput
                id="receipt_date"
                name="receipt_date"
                defaultValue={today}
                required
                className="mt-1 w-full rounded-lg border border-teal-300 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="mt-4">
            <label className="block text-sm font-medium text-teal-800" htmlFor="receipt_note">
              หมายเหตุ (เช่น เลขที่ใบส่งของจากโรงงาน)
            </label>
            <textarea
              id="receipt_note"
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="mt-1 w-full rounded-lg border border-teal-300 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>

          <div className="mb-3 mt-4 flex flex-wrap items-center gap-2">
            <BarcodeScanButton onScan={handleScan} />
            <button type="button" onClick={fillAll} className={toolButton} disabled={receivable.length === 0}>
              <FontAwesomeIcon icon={faCheckDouble} />
              ใส่จำนวนค้างรับทั้งหมด
            </button>
            <button type="button" onClick={clearAll} className={toolButton} disabled={totalQty === 0}>
              <FontAwesomeIcon icon={faEraser} />
              ล้างจำนวน
            </button>
            <span className="text-xs text-teal-600">สแกนด้วยกล้องมือถือ — สแกนซ้ำเพื่อเพิ่มจำนวนทีละ 1</span>
          </div>

          {table}

          <div className="mt-4 flex flex-wrap items-center gap-4">
            {filled >= 2 && (
              <button
                type="button"
                onClick={() => submit("all")}
                disabled={busy || overCount > 0}
                className={`${submitButtonClassName} inline-flex items-center justify-center gap-2 disabled:cursor-not-allowed disabled:opacity-70`}
              >
                <FontAwesomeIcon icon={pendingScope === "all" ? faSpinner : faCheckDouble} spin={pendingScope === "all"} />
                รับ {filled} รายการพร้อมกัน (ใบรับใบเดียว)
              </button>
            )}
            <p className={`text-sm ${overCount > 0 ? "font-medium text-orange-600" : "text-teal-600"}`}>
              {overCount > 0
                ? `มี ${overCount} รายการที่รับเกินจำนวนค้างรับ — แก้จำนวนก่อน`
                : filled === 0
                  ? "ยังไม่ได้ใส่จำนวนที่รับ"
                  : filled === 1
                    ? `รับรอบนี้ 1 รายการ · ${formatQty(totalQty)} — กด "รับเข้า" ท้ายแถว`
                    : `รับรอบนี้ ${filled} รายการ · รวม ${formatQty(totalQty)} — กด "รับเข้า" ท้ายแถวเพื่อรับทีละสินค้า หรือรับพร้อมกันในใบเดียว`}
            </p>
          </div>
        </form>
      </section>
    </>
  );
}
