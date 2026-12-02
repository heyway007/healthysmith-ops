export type StatusConfig = Record<string, { label: string; className: string }>;

/** The `text-*` colour of a config entry (its `bg-*` tint dropped): what a dot should be coloured with. */
export const textColor = (className: string) => className.split(" ").find((c) => c.startsWith("text-")) ?? "text-slate-500";

/**
 * A status label. Default is the tinted pill; `quiet` is a coloured dot with a
 * plain label (used where the pills would make a long list noisy).
 */
export function StatusBadge({ status, config, quiet = false }: { status: string; config: StatusConfig; quiet?: boolean }) {
  const c = config[status] ?? { label: status, className: "bg-teal-100 text-teal-700" };
  if (quiet) {
    return (
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium text-slate-700">
        <span aria-hidden className={`size-1.5 shrink-0 rounded-full bg-current ${textColor(c.className)}`} />
        {c.label}
      </span>
    );
  }
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${c.className}`}
    >
      {c.label}
    </span>
  );
}
