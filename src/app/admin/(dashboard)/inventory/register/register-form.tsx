"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCircleCheck, faPlus, faPrint, faSpinner, faTrash, faTriangleExclamation, faXmark } from "@fortawesome/free-solid-svg-icons";
import { DateInput } from "@/components/ui/date-input";
import { formCardClassName, secondaryButtonClassName, submitButtonClassName } from "@/lib/ui-classes";
import { formatMoney } from "@/lib/thai-money";
import { formatQty } from "../labels";
import { UNIT_SUGGESTIONS } from "./categories";
import type { RegisterResult } from "./actions";

export type KnownItem = { name: string; unit: string; price: number; balance: number };

type Line = { key: number; code: string; name: string; unit: string; qtyIn: string; qtyOut: string; price: string };

const inputClass =
  "mt-1 w-full rounded-lg border border-teal-300 px-3 py-2 text-sm transition-shadow focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-100";
const labelClass = "block text-sm font-medium text-teal-800";

const blankLine = (key: number): Line => ({ key, code: "", name: "", unit: "", qtyIn: "", qtyOut: "", price: "" });

/**
 * Entry form of the stock register: one document = one category, one date, any
 * number of item lines and one remark. Saves through the server action by hand
 * so the page stays where it is: a green "saved" message (with the document
 * number and a print link) and the form is cleared for the next document (the
 * date is kept); a failure pops a red alert and keeps what was typed.
 */
export function RegisterForm({
  category,
  kind,
  inLabel,
  outLabel,
  items,
  today,
  action,
}: {
  category: string;
  kind: "stock" | "control";
  inLabel: string;
  outLabel: string;
  /** items already in this category, by code -- for autocomplete and the balance preview */
  items: Record<string, KnownItem>;
  today: string;
  action: (formData: FormData) => Promise<RegisterResult>;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ message: string; doc?: string } | null>(null);

  // line keys count up from 0 (also used in the field ids, so they must be the same on server and client)
  const nextKey = useRef(1);
  const [lines, setLines] = useState<Line[]>(() => [blankLine(0)]);
  const [note, setNote] = useState("");

  useEffect(() => {
    if (!saved) return;
    const t = setTimeout(() => setSaved(null), 8000);
    return () => clearTimeout(t);
  }, [saved]);

  const update = (key: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  // Picking an item that's already in the register fills in the rest.
  const changeCode = (key: number, value: string) => {
    const hit = items[value.trim().toUpperCase()];
    setLines((ls) =>
      ls.map((l) =>
        l.key !== key
          ? l
          : hit
            ? { ...l, code: value, name: hit.name, unit: hit.unit, price: l.price === "" ? String(hit.price) : l.price }
            : { ...l, code: value },
      ),
    );
  };

  // running balance per item over the lines of this document
  const running = new Map<string, number>();
  const previews = lines.map((l) => {
    const code = l.code.trim().toUpperCase();
    const inN = Number(l.qtyIn) || 0;
    const outN = Number(l.qtyOut) || 0;
    if (!code || (inN === 0 && outN === 0)) return null;
    const before = running.get(code) ?? items[code]?.balance ?? 0;
    const after = before + inN - outN;
    running.set(code, after);
    return { before, after, valueIn: inN * (Number(l.price) || 0), valueOut: outN * (Number(l.price) || 0) };
  });
  const totalIn = previews.reduce((s, p) => s + (p?.valueIn ?? 0), 0);
  const totalOut = previews.reduce((s, p) => s + (p?.valueOut ?? 0), 0);

  return (
    <>
      {saved && (
        <div
          role="status"
          className="fixed inset-x-4 top-4 z-50 mx-auto flex max-w-md items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700 shadow-lg"
        >
          <FontAwesomeIcon icon={faCircleCheck} className="mt-0.5 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">บันทึกสำเร็จ</p>
            <p className="mt-0.5 break-words">{saved.message}</p>
            {saved.doc && (
              <a
                href={`/admin/print/inventory/register-documents?doc=${encodeURIComponent(saved.doc)}`}
                target="_blank"
                rel="noreferrer"
                className="mt-1 inline-flex items-center gap-1.5 font-medium underline"
              >
                <FontAwesomeIcon icon={faPrint} className="text-xs" />
                พิมพ์เอกสาร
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
            <p className="font-semibold">บันทึกไม่สำเร็จ</p>
            <p className="mt-0.5 break-words">{error}</p>
          </div>
          <button type="button" onClick={() => setError(null)} aria-label="ปิด" className="shrink-0 text-rose-400 hover:text-rose-700">
            <FontAwesomeIcon icon={faXmark} />
          </button>
        </div>
      )}

      <form
        className={formCardClassName}
        onSubmit={(e) => {
          e.preventDefault();
          if (pending) return;
          const data = new FormData(e.currentTarget);
          data.set(
            "lines",
            JSON.stringify(
              lines.map((l) => ({ item_code: l.code, item_name: l.name, unit: l.unit, qty_in: l.qtyIn, qty_out: l.qtyOut, unit_price: l.price })),
            ),
          );
          setError(null);
          setSaved(null);
          startTransition(async () => {
            try {
              const res = await action(data);
              if (res?.error) {
                setError(res.error);
                return;
              }
              setSaved({ message: res?.message ?? "บันทึกแล้ว", doc: res?.doc });
              setLines([blankLine(nextKey.current++)]);
              setNote("");
            } catch {
              setError("เชื่อมต่อไม่ได้ ลองบันทึกอีกครั้ง");
            }
          });
        }}
      >
        <input type="hidden" name="category" value={category} />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className={labelClass} htmlFor="entry_date">
              วันที่ทำรายการ
            </label>
            <DateInput id="entry_date" name="entry_date" required defaultValue={today} className={inputClass} />
          </div>
        </div>

        <datalist id="register-items">
          {Object.entries(items).map(([c, i]) => (
            <option key={c} value={c}>
              {i.name}
            </option>
          ))}
        </datalist>
        <datalist id="register-units">
          {UNIT_SUGGESTIONS.map((u) => (
            <option key={u} value={u} />
          ))}
        </datalist>

        <div className="mt-5 space-y-3">
          {lines.map((l, n) => {
            const pv = previews[n];
            return (
              <div key={l.key} className="rounded-xl border border-teal-100 bg-white p-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wide text-teal-500">รายการที่ {n + 1}</p>
                  {lines.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}
                      title="ลบรายการนี้ออกจากเอกสาร"
                      aria-label={`ลบรายการที่ ${n + 1}`}
                      className="flex h-[30px] w-[30px] items-center justify-center rounded-full border border-orange-200 text-orange-500 hover:border-orange-400 hover:bg-orange-50"
                    >
                      <FontAwesomeIcon icon={faTrash} />
                    </button>
                  )}
                </div>
                <div className="mt-2 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <label className={labelClass} htmlFor={`code-${l.key}`}>
                      รหัสสินค้า / รหัสวัสดุ
                    </label>
                    <input
                      id={`code-${l.key}`}
                      required
                      value={l.code}
                      onChange={(e) => changeCode(l.key, e.target.value)}
                      list="register-items"
                      autoComplete="off"
                      placeholder="พิมพ์รหัส หรือเลือกจากรายการเดิม"
                      className={inputClass}
                    />
                  </div>
                  <div className="lg:col-span-2">
                    <label className={labelClass} htmlFor={`name-${l.key}`}>
                      รายการสินค้า
                    </label>
                    <input
                      id={`name-${l.key}`}
                      required
                      value={l.name}
                      onChange={(e) => update(l.key, { name: e.target.value })}
                      autoComplete="off"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass} htmlFor={`unit-${l.key}`}>
                      หน่วยนับ
                    </label>
                    <input
                      id={`unit-${l.key}`}
                      required
                      value={l.unit}
                      onChange={(e) => update(l.key, { unit: e.target.value })}
                      list="register-units"
                      autoComplete="off"
                      placeholder="ชิ้น, กล่อง, กิโลกรัม ฯลฯ"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass} htmlFor={`in-${l.key}`}>
                      {inLabel}
                    </label>
                    <input
                      id={`in-${l.key}`}
                      type="number"
                      step="any"
                      min="0"
                      inputMode="decimal"
                      value={l.qtyIn}
                      onChange={(e) => update(l.key, { qtyIn: e.target.value })}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass} htmlFor={`out-${l.key}`}>
                      {outLabel}
                    </label>
                    <input
                      id={`out-${l.key}`}
                      type="number"
                      step="any"
                      min="0"
                      inputMode="decimal"
                      value={l.qtyOut}
                      onChange={(e) => update(l.key, { qtyOut: e.target.value })}
                      className={inputClass}
                    />
                  </div>
                  <div className="lg:col-span-2">
                    <label className={labelClass} htmlFor={`price-${l.key}`}>
                      ราคาต่อหน่วย (ก่อน VAT){kind === "stock" ? "" : " — ไม่บังคับ"}
                    </label>
                    <input
                      id={`price-${l.key}`}
                      type="number"
                      step="any"
                      min="0"
                      inputMode="decimal"
                      required={kind === "stock"}
                      value={l.price}
                      onChange={(e) => update(l.key, { price: e.target.value })}
                      className={inputClass}
                    />
                  </div>
                </div>
                {pv && (
                  <p className="mt-3 flex flex-wrap gap-x-6 gap-y-1 rounded-lg bg-teal-50 px-3 py-2 text-sm text-teal-800">
                    {kind === "stock" && (
                      <>
                        <span>มูลค่ารับเข้า {formatMoney(pv.valueIn)}</span>
                        <span>มูลค่าจ่ายออก {formatMoney(pv.valueOut)}</span>
                      </>
                    )}
                    <span>
                      คงเหลือก่อน {formatQty(pv.before)} {l.unit}
                    </span>
                    <span className={pv.after < 0 ? "font-semibold text-rose-600" : "font-semibold text-emerald-700"}>
                      คงเหลือหลังบันทึก {formatQty(pv.after)} {l.unit}
                      {pv.after < 0 && " (ติดลบ — บันทึกไม่ได้)"}
                    </span>
                  </p>
                )}
              </div>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setLines((ls) => [...ls, blankLine(nextKey.current++)])}
          className={`${secondaryButtonClassName} mt-3 inline-flex items-center gap-2`}
        >
          <FontAwesomeIcon icon={faPlus} />
          เพิ่มรายการสินค้าในเอกสาร
        </button>

        {kind === "stock" && lines.length > 1 && (totalIn > 0 || totalOut > 0) && (
          <p className="mt-3 text-sm text-teal-800">
            รวมทั้งเอกสาร: มูลค่ารับเข้า <span className="font-semibold">{formatMoney(totalIn)}</span> · มูลค่าจ่ายออก{" "}
            <span className="font-semibold">{formatMoney(totalOut)}</span>
          </p>
        )}

        <div className="mt-5">
          <label className={labelClass} htmlFor="note">
            หมายเหตุ
          </label>
          <textarea id="note" name="note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} className={`${inputClass} resize-y`} />
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-4 border-t border-teal-100 pt-5">
          <button
            type="submit"
            disabled={pending}
            aria-busy={pending}
            className={`${submitButtonClassName} inline-flex items-center justify-center gap-2 disabled:cursor-wait disabled:opacity-70`}
          >
            {pending ? (
              <>
                <FontAwesomeIcon icon={faSpinner} spin />
                กำลังบันทึก...
              </>
            ) : (
              "บันทึกเอกสาร"
            )}
          </button>
          <p className="text-xs text-teal-500">บันทึกแล้วแก้ไขไม่ได้ — ถ้าผิดให้ยกเลิกเอกสารแล้วบันทึกใหม่</p>
        </div>
      </form>
    </>
  );
}
