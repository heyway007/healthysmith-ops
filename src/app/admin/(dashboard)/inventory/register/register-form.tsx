"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCircleCheck, faSpinner, faTriangleExclamation, faXmark } from "@fortawesome/free-solid-svg-icons";
import { DateInput } from "@/components/ui/date-input";
import { formCardClassName, secondaryButtonClassName, submitButtonClassName } from "@/lib/ui-classes";
import { formatMoney } from "@/lib/thai-money";
import { formatQty } from "../labels";
import { UNIT_SUGGESTIONS } from "./categories";
import type { RegisterResult } from "./actions";

export type KnownItem = { name: string; unit: string; price: number; balance: number };

export type EntryDraft = {
  id: string;
  entry_date: string;
  item_code: string;
  item_name: string;
  unit: string;
  qty_in: number;
  qty_out: number;
  unit_price: number;
  note: string | null;
};

const inputClass =
  "mt-1 w-full rounded-lg border border-teal-300 px-3 py-2 text-sm transition-shadow focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-100";
const labelClass = "block text-sm font-medium text-teal-800";

const numText = (n: number | undefined) => (n ? String(n) : "");

/**
 * Entry form of the stock register. Saves through the server action by hand so
 * that the page stays where it is: a green "saved" message and the form is
 * cleared for the next line (the date is kept); a failure pops a red alert and
 * keeps what was typed. Editing a line returns to the list when saved.
 */
export function RegisterForm({
  category,
  kind,
  inLabel,
  outLabel,
  items,
  today,
  entry,
  listHref,
  action,
}: {
  category: string;
  kind: "stock" | "control";
  inLabel: string;
  outLabel: string;
  /** items already in this category, by code -- for autocomplete and the balance preview */
  items: Record<string, KnownItem>;
  today: string;
  entry?: EntryDraft;
  /** where to go back to after editing / cancelling */
  listHref: string;
  action: (formData: FormData) => Promise<RegisterResult>;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  const [code, setCode] = useState(entry?.item_code ?? "");
  const [name, setName] = useState(entry?.item_name ?? "");
  const [unit, setUnit] = useState(entry?.unit ?? "");
  const [qtyIn, setQtyIn] = useState(numText(entry?.qty_in));
  const [qtyOut, setQtyOut] = useState(numText(entry?.qty_out));
  const [price, setPrice] = useState(entry ? String(entry.unit_price) : "");
  const [note, setNote] = useState(entry?.note ?? "");

  useEffect(() => {
    if (!saved) return;
    const t = setTimeout(() => setSaved(null), 5000);
    return () => clearTimeout(t);
  }, [saved]);

  const known = items[code.trim().toUpperCase()];

  // Picking an item that's already in the register fills in the rest.
  const changeCode = (value: string) => {
    setCode(value);
    const hit = items[value.trim().toUpperCase()];
    if (hit && !entry) {
      setName(hit.name);
      setUnit(hit.unit);
      if (price === "") setPrice(String(hit.price));
    }
  };

  const inN = Number(qtyIn) || 0;
  const outN = Number(qtyOut) || 0;
  const priceN = Number(price) || 0;
  // balance of this item once this line is saved (an edited line's old effect is taken out first)
  const before = (known?.balance ?? 0) - (entry && known && entry.item_code === code.trim().toUpperCase() ? entry.qty_in - entry.qty_out : 0);
  const after = before + inN - outN;
  const showPreview = code.trim() !== "" && (inN > 0 || outN > 0);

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
            <p className="mt-0.5 break-words">{saved}</p>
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
          setError(null);
          setSaved(null);
          startTransition(async () => {
            try {
              const res = await action(data);
              if (res?.error) {
                setError(res.error);
                return;
              }
              if (entry) {
                router.replace(`${listHref}${listHref.includes("?") ? "&" : "?"}updated=1`);
                return;
              }
              setSaved(res?.message ?? "บันทึกแล้ว");
              setCode("");
              setName("");
              setUnit("");
              setQtyIn("");
              setQtyOut("");
              setPrice("");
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
            <DateInput id="entry_date" name="entry_date" required defaultValue={entry?.entry_date ?? today} className={inputClass} />
          </div>
          <div>
            <label className={labelClass} htmlFor="item_code">
              รหัสสินค้า / รหัสวัสดุ
            </label>
            <input
              id="item_code"
              name="item_code"
              required
              value={code}
              onChange={(e) => changeCode(e.target.value)}
              list="register-items"
              autoComplete="off"
              placeholder="พิมพ์รหัส หรือเลือกจากรายการเดิม"
              className={inputClass}
            />
            <datalist id="register-items">
              {Object.entries(items).map(([c, i]) => (
                <option key={c} value={c}>
                  {i.name}
                </option>
              ))}
            </datalist>
          </div>
          <div>
            <label className={labelClass} htmlFor="item_name">
              รายการสินค้า
            </label>
            <input
              id="item_name"
              name="item_name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoComplete="off"
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="unit">
              หน่วยนับ
            </label>
            <input
              id="unit"
              name="unit"
              required
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              list="register-units"
              autoComplete="off"
              placeholder="ชิ้น, กล่อง, กิโลกรัม ฯลฯ"
              className={inputClass}
            />
            <datalist id="register-units">
              {UNIT_SUGGESTIONS.map((u) => (
                <option key={u} value={u} />
              ))}
            </datalist>
          </div>
          <div>
            <label className={labelClass} htmlFor="qty_in">
              {inLabel}
            </label>
            <input
              id="qty_in"
              name="qty_in"
              type="number"
              step="any"
              min="0"
              inputMode="decimal"
              value={qtyIn}
              onChange={(e) => setQtyIn(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="qty_out">
              {outLabel}
            </label>
            <input
              id="qty_out"
              name="qty_out"
              type="number"
              step="any"
              min="0"
              inputMode="decimal"
              value={qtyOut}
              onChange={(e) => setQtyOut(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="unit_price">
              ราคาต่อหน่วย (ก่อน VAT){kind === "stock" ? "" : " — ไม่บังคับ"}
            </label>
            <input
              id="unit_price"
              name="unit_price"
              type="number"
              step="any"
              min="0"
              inputMode="decimal"
              required={kind === "stock"}
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              className={inputClass}
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-3">
            <label className={labelClass} htmlFor="note">
              หมายเหตุ
            </label>
            <textarea
              id="note"
              name="note"
              rows={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className={`${inputClass} resize-y`}
            />
          </div>
        </div>

        {showPreview && (
          <dl className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-teal-50 px-4 py-3 text-sm sm:grid-cols-4">
            <div>
              <dt className="text-xs text-teal-600">มูลค่ารับเข้า</dt>
              <dd className="font-semibold text-teal-900">{formatMoney(inN * priceN)}</dd>
            </div>
            <div>
              <dt className="text-xs text-teal-600">มูลค่าจ่ายออก</dt>
              <dd className="font-semibold text-teal-900">{formatMoney(outN * priceN)}</dd>
            </div>
            <div>
              <dt className="text-xs text-teal-600">คงเหลือก่อนรายการนี้</dt>
              <dd className="font-semibold text-teal-900">
                {formatQty(before)} {unit}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-teal-600">คงเหลือหลังบันทึก</dt>
              <dd className={`font-semibold ${after < 0 ? "text-rose-600" : "text-emerald-700"}`}>
                {formatQty(after)} {unit}
                {after < 0 && <span className="ml-1 text-xs font-normal">(ติดลบ — บันทึกไม่ได้)</span>}
              </dd>
            </div>
          </dl>
        )}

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
            ) : entry ? (
              "บันทึกการแก้ไข"
            ) : (
              "เพิ่มรายการ"
            )}
          </button>
          {entry && (
            <Link href={listHref} className={secondaryButtonClassName}>
              ยกเลิก
            </Link>
          )}
        </div>
      </form>
    </>
  );
}
