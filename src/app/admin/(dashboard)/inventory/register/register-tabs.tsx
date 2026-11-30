import Link from "next/link";

/** The two views of the stock register: entering / browsing lines, and the overview. */
export function RegisterTabs({ current }: { current: "entries" | "summary" }) {
  const tabs = [
    { key: "entries", href: "/admin/inventory/register", label: "บันทึกรายการ" },
    { key: "summary", href: "/admin/inventory/register/summary", label: "สรุปภาพรวม" },
  ] as const;
  return (
    <div className="mb-4 flex flex-wrap gap-1">
      {tabs.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          aria-current={current === t.key ? "page" : undefined}
          className={`rounded-full px-4 py-1.5 text-sm font-medium ${
            current === t.key ? "bg-teal-700 text-white" : "bg-white text-teal-700 ring-1 ring-teal-200 hover:bg-teal-50"
          }`}
        >
          {t.label}
        </Link>
      ))}
    </div>
  );
}
