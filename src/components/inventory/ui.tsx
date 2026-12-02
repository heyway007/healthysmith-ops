import Link from "next/link";
import { textColor } from "@/components/ui/status-badge";

// The "minimal" look of the คลังสินค้า & ผลิต section: white surfaces, thin grey
// lines, no gradients or shadows, and colour only where it means something
// (the active tab, the one primary button, low / expired / overdue).

/** Flat white card. */
export const cardClass = "rounded-xl border border-slate-200 bg-white";
/** Card around a form. */
export const formCardClass = `${cardClass} p-4 sm:p-6`;
/** Scroll wrapper around a table. */
export const tableWrapClass = "overflow-x-auto rounded-xl border border-slate-200 bg-white";
/** Header row of a table: small grey text over a single line, no fill. */
export const theadClass = "border-b border-slate-200 text-left text-xs font-medium text-slate-500";
/** Body row of a table. */
export const trClass = "border-t border-slate-100 first:border-t-0 hover:bg-slate-50";

/** The one primary action of a page (flat, no gradient / shadow). */
export const primaryButtonClass =
  "inline-flex w-fit items-center justify-center gap-2 rounded-lg bg-orange-500 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-orange-600 disabled:cursor-not-allowed disabled:opacity-60";
/** Everything else: outlined, grey. */
export const quietButtonClass =
  "inline-flex w-fit items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50";
/** Small text-only action (no border) for toolbars. */
export const textButtonClass =
  "inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40";
/** Text field / select used in the section's own forms. */
export const inputClass =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm transition-shadow focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-100";

/** Heading of a section page: title, one short hint line, and the page's actions on the right. */
export function PageHeader({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
      <div className="min-w-0">
        <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
        {hint && <p className="mt-0.5 text-sm text-slate-500">{hint}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

export type ChipItem = {
  key: string;
  label: string;
  href: string;
  active: boolean;
  /** how many rows it holds, shown after the label */
  count?: number;
  /** colour of the count when it is above zero: something needs attention */
  tone?: "warn" | "danger";
};

/** A row of links that switch the list's view (a segmented control). */
export function FilterChips({ items, className = "" }: { items: ChipItem[]; className?: string }) {
  return (
    <nav className={`inline-flex max-w-full flex-wrap gap-0.5 rounded-lg bg-slate-100 p-1 ${className}`}>
      {items.map((c) => (
        <Link
          key={c.key}
          href={c.href}
          aria-current={c.active ? "page" : undefined}
          className={`rounded-md px-3 py-1 text-sm transition-colors ${
            c.active ? "bg-white font-medium text-slate-900 shadow-xs" : "text-slate-500 hover:text-slate-800"
          }`}
        >
          {c.label}
          {c.count !== undefined && (
            <span
              className={`ml-1.5 text-xs ${
                c.count > 0 && c.tone === "danger"
                  ? "font-semibold text-rose-600"
                  : c.count > 0 && c.tone === "warn"
                    ? "font-semibold text-amber-600"
                    : "text-slate-400"
              }`}
            >
              {c.count}
            </span>
          )}
        </Link>
      ))}
    </nav>
  );
}

/** Notice / error / success line above a list or form. */
export function Notice({
  tone = "info",
  className = "",
  children,
}: {
  tone?: "info" | "success" | "error";
  className?: string;
  children: React.ReactNode;
}) {
  const tones = {
    info: "border-slate-200 bg-slate-50 text-slate-700",
    success: "border-emerald-200 bg-emerald-50 text-emerald-800",
    error: "border-rose-200 bg-rose-50 text-rose-700",
  };
  return <p className={`rounded-lg border px-3 py-2 text-sm ${tones[tone]} ${className}`}>{children}</p>;
}

/**
 * A coloured dot with a plain label: a status that doesn't shout.
 * `tint` is a status class string such as "bg-rose-100 text-rose-700"; only its text colour is used, for the dot.
 */
export function Dot({ tint, children }: { tint: string; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium text-slate-700">
      <span aria-hidden className={`size-1.5 shrink-0 rounded-full bg-current ${textColor(tint)}`} />
      {children}
    </span>
  );
}
