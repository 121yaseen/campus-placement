import { UserButton } from "@clerk/nextjs";
import type { ReactNode } from "react";
import type { RequestContext } from "@/types/domain";
import { Badge } from "@/components/ui/badge";
import { AppShellNav } from "@/components/app-shell/app-shell-nav";

type AppShellProps = {
  context: RequestContext;
  children: ReactNode;
};

type NavItem = {
  href: string;
  label: string;
  icon:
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
};

const studentNav: NavItem[] = [
  { href: "/student/dashboard", label: "Dashboard", icon: "dashboard" },
  { href: "/student/leaderboard", label: "Leaderboard", icon: "leaderboard" },
  { href: "/student/aptitude", label: "Aptitude", icon: "aptitude" },
  { href: "/student/interviews", label: "Interviews", icon: "interviews" },
  { href: "/student/resume-analyser", label: "Resume", icon: "resume" },
  { href: "/student/reports", label: "Reports", icon: "reports" },
];

const collegeAdminNav: NavItem[] = [
  { href: "/admin/dashboard", label: "Dashboard", icon: "dashboard" },
  { href: "/admin/students", label: "Students", icon: "students" },
  { href: "/admin/analytics", label: "Analytics", icon: "analytics" },
  { href: "/admin/interviews", label: "Interviews", icon: "interviews" },
  { href: "/admin/tests", label: "Tests", icon: "aptitude" },
  { href: "/admin/settings", label: "Settings", icon: "settings" },
];

const platformNav: NavItem[] = [
  { href: "/platform/dashboard", label: "Dashboard", icon: "dashboard" },
  { href: "/platform/tech-status", label: "Tech status", icon: "status" },
  { href: "/platform/colleges", label: "Colleges", icon: "colleges" },
  { href: "/platform/imports", label: "Imports", icon: "imports" },
];

export async function AppShell({ context, children }: AppShellProps) {
  const nav = context.isPlatformAdmin
    ? platformNav
    : context.activeMembership?.role === "college_admin"
      ? collegeAdminNav
      : studentNav;

  const tenantName =
    context.activeMembership?.tenantName ??
    (context.isPlatformAdmin ? "Hinoun platform" : "No tenant selected");

  return (
    <div className="mx-auto flex min-h-screen max-w-[1600px] flex-col gap-6 px-4 py-4 lg:flex-row lg:px-6">
      <aside className="glass-panel w-full shrink-0 rounded-[32px] border border-[var(--line)] p-4 lg:w-[280px] lg:p-6">
        <div className="space-y-6">
          <div className="space-y-2">
            <Badge>{context.isPlatformAdmin ? "Platform access" : "Tenant app"}</Badge>
            <div>
              <div className="font-display text-2xl font-semibold">Placement Cell</div>
              <p className="mt-1 text-sm leading-6 text-[var(--ink-2)]">
                {tenantName}
              </p>
            </div>
          </div>

          <AppShellNav items={nav} />

          <div className="rounded-[26px] border border-[var(--line)] bg-white/70 p-4">
            <div className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--ink-2)]">
              Signed in as
            </div>
            <div className="mt-2 text-sm font-semibold text-[var(--ink-1)]">
              {context.fullName ?? context.email ?? "User"}
            </div>
            <div className="mt-1 text-sm text-[var(--ink-2)]">{context.email}</div>
            <div className="mt-4">
              <UserButton />
            </div>
          </div>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <div className="glass-panel rounded-[32px] border border-[var(--line)] p-4 sm:p-6">
          {children}
        </div>
      </div>
    </div>
  );
}
