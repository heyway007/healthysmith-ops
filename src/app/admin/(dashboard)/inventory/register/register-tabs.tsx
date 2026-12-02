import { FilterChips } from "@/components/inventory/ui";

/** The two views of the stock register: entering / browsing lines, and the overview. */
export function RegisterTabs({ current }: { current: "entries" | "summary" }) {
  return (
    <FilterChips
      items={[
        { key: "entries", href: "/admin/inventory/register", label: "บันทึกรายการ", active: current === "entries" },
        { key: "summary", href: "/admin/inventory/register/summary", label: "สรุปภาพรวม", active: current === "summary" },
      ]}
    />
  );
}
