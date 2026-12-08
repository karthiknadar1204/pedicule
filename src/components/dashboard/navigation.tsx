"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  IconChartBar,
  IconHistory,
  IconLayoutDashboard,
  IconPlugConnected,
  IconSearch,
  IconSettings,
  IconSparkles,
  IconChecklist,
} from "@tabler/icons-react";

const routes = [
  { href: "/dashboard", label: "Overview", icon: IconLayoutDashboard },
  { href: "/dashboard/visibility", label: "AI visibility", icon: IconChartBar },
  {
    href: "/dashboard/visibility/runs",
    label: "Run history",
    icon: IconHistory,
  },
  {
    href: "/dashboard/search-console",
    label: "Search Console",
    icon: IconSearch,
  },
  {
    href: "/dashboard/seo",
    label: "SEO agent",
    icon: IconSparkles,
  },
  {
    href: "/dashboard/approvals",
    label: "Approvals",
    icon: IconChecklist,
  },
  {
    href: "/dashboard/connections",
    label: "Connections",
    icon: IconPlugConnected,
  },
  { href: "/dashboard/settings", label: "Settings", icon: IconSettings },
];

export function DashboardNavigation() {
  const pathname = usePathname();
  return (
    <nav aria-label="Workspace navigation">
      {routes.map(({ href, label, icon: Icon }) => {
        const active =
          href === "/dashboard"
            ? pathname === href
            : href === "/dashboard/visibility"
              ? pathname === href
              : pathname.startsWith(href);
        return (
          <Link
            href={href}
            key={href}
            aria-current={active ? "page" : undefined}
          >
            <Icon size={18} aria-hidden="true" />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
