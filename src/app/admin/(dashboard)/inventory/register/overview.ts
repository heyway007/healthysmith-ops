import type { createClient } from "@/lib/supabase/server";
import { bangkokToday } from "@/lib/thai-money";
import { REGISTER_CATEGORIES } from "./categories";

type Supabase = Awaited<ReturnType<typeof createClient>>;

const MONTH_RE = /^\d{4}-\d{2}$/;

/** ?month= of the summary page, defaulting to this month (Bangkok). */
export function overviewMonth(month: string | undefined) {
  return month && MONTH_RE.test(month) ? month : bangkokToday().slice(0, 7);
}

export function shiftMonth(month: string, delta: number) {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export type OverviewRow = {
  key: string;
  items: number;
  /** items whose balance is below zero */
  negative: number;
  balanceValue: number;
  /** value in / out during the month, and how many lines were entered in it */
  monthIn: number;
  monthOut: number;
  monthLines: number;
  lastEntry: string | null;
};

export type NegativeItem = { category: string; item_code: string; item_name: string; unit: string; balance_qty: number };

/** Per-category figures for the summary page and its printout. */
export async function loadOverview(supabase: Supabase, month: string) {
  const [{ data: balances }, { data: monthLines }] = await Promise.all([
    supabase.from("stock_register_balances").select("*"),
    supabase
      .from("stock_register_ledger")
      .select("category, value_in, value_out")
      .eq("is_cancelled", false)
      .gte("entry_date", `${month}-01`)
      .lt("entry_date", `${shiftMonth(month, 1)}-01`)
      .limit(10000),
  ]);

  const rows: OverviewRow[] = REGISTER_CATEGORIES.map((c) => {
    const items = (balances ?? []).filter((b) => b.category === c.key);
    const lines = (monthLines ?? []).filter((l) => l.category === c.key);
    return {
      key: c.key,
      items: items.length,
      negative: items.filter((b) => b.balance_qty < 0).length,
      balanceValue: items.reduce((sum, b) => sum + b.balance_value, 0),
      monthIn: lines.reduce((sum, l) => sum + l.value_in, 0),
      monthOut: lines.reduce((sum, l) => sum + l.value_out, 0),
      monthLines: lines.length,
      lastEntry: items.reduce<string | null>((max, b) => (!max || b.last_entry_date > max ? b.last_entry_date : max), null),
    };
  });

  const negatives: NegativeItem[] = (balances ?? [])
    .filter((b) => b.balance_qty < 0)
    .map((b) => ({ category: b.category, item_code: b.item_code, item_name: b.item_name, unit: b.unit, balance_qty: b.balance_qty }));

  return { rows, negatives };
}
