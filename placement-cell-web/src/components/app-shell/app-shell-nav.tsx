"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  BarChart3,
  BookOpenText,
  Building2,
  ClipboardList,
  FileText,
  LayoutDashboard,
  Mic,
  School,
  Settings,
  Trophy,
  Users,
} from "lucide-react";
import { cn } from "@/lib/utils/cn";

type IconName =
  | "analytics"
  | "aptitude"
  | "colleges"
  | "dashboard"
  | "imports"
  | "interviews"
  | "leaderboard"
  | "reports"
  | "resume"
  | "settings"
  | "status"
  | "students";

type NavItem = {
  href: string;
  label: string;
  icon: IconName;
};

const iconMap = {
  analytics: BarChart3,
  aptitude: BookOpenText,
  colleges: School,
  dashboard: LayoutDashboard,
  imports: Building2,
  interviews: Mic,
  leaderboard: Trophy,
  reports: ClipboardList,
  resume: FileText,
  settings: Settings,
  status: Activity,
  students: Users,
} satisfies Record<IconName, React.ComponentType<{ className?: string }>>;

function normalizePath(pathname: string) {
  if (!pathname || pathname === "/") {
    return "/";
  }

  return pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
}

function isNavItemActive(pathname: string, href: string) {
  const currentPath = normalizePath(pathname);
  const itemHref = normalizePath(href);
  return currentPath === itemHref || currentPath.startsWith(`${itemHref}/`);
}

export function AppShellNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();

  return (
    <nav className="space-y-1">
      {items.map((item) => {
        const isActive = isNavItemActive(pathname, item.href);
        const Icon = iconMap[item.icon];

        return (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              "flex items-center gap-3 rounded-2xl px-4 py-3 text-sm font-semibold transition",
              isActive
                ? "bg-[var(--brand)] text-white"
                : "text-[var(--ink-2)] hover:bg-white/65 hover:text-[var(--ink-1)]",
            )}
          >
            <Icon className="h-4 w-4" />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
