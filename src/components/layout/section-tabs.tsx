"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import type { Role } from "@/lib/role";
import { activeHref, visibleNav } from "./nav-config";

/**
 * Tab bar at the top of a section -- the same sub-items as its sidebar group.
 * `minimal` is the flat version: folder-style tabs on a baseline, the open one white.
 */
export function SectionTabs({
  group,
  roles,
  docPermissions = [],
  minimal = false,
}: {
  group: string;
  roles: Role[];
  docPermissions?: string[];
  minimal?: boolean;
}) {
  const pathname = usePathname() ?? "";
  const tabs = visibleNav(roles, docPermissions).find((g) => g.key === group)?.children ?? [];
  const current = activeHref(pathname, tabs.map((t) => t.href));

  if (minimal) {
    return (
      // phones: swipe sideways with the scrollbar hidden; wider screens: wrap, never scroll
      // Folder-style tabs on one baseline (the gradient below is that line, drawn behind the tabs):
      // the open tab is white, has a teal top edge and leaves a gap in the line; the others are grey.
      <nav className="-mx-4 flex items-end gap-1 overflow-x-auto overflow-y-hidden bg-[linear-gradient(to_top,#cbd5e1_1px,transparent_1px)] px-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 [&::-webkit-scrollbar]:hidden">
        {tabs.map((tab) => (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={current === tab.href ? "page" : undefined}
            className={`shrink-0 whitespace-nowrap rounded-t-lg border border-slate-300 px-4 py-2.5 text-sm transition-colors ${
              current === tab.href
                ? "border-b-white bg-white font-semibold text-slate-900 shadow-[inset_0_2px_0_#0f766e]"
                : "bg-slate-100 text-slate-600 hover:bg-slate-50 hover:text-slate-900"
            }`}
          >
            {tab.label}
          </Link>
        ))}
      </nav>
    );
  }

  return (
    <nav className="-mx-4 flex gap-1 overflow-x-auto border-b border-teal-100 px-4 pb-3 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
      {tabs.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          aria-current={current === tab.href ? "page" : undefined}
          className={`flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
            current === tab.href
              ? "bg-linear-to-r from-teal-600 to-teal-700 text-white shadow-sm"
              : "text-teal-700 hover:bg-teal-50"
          }`}
        >
          <FontAwesomeIcon icon={tab.icon} className="text-xs" />
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
