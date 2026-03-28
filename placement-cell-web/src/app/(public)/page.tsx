import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowRight,
  BarChart3,
  Building2,
  BrainCircuit,
  Mic,
} from "lucide-react";
import { getDefaultSignedInPath } from "@/lib/auth/access";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardTitle } from "@/components/ui/card";
import { resolveRequestContext } from "@/server/services/request-context";

const featureCards = [
  {
    title: "Tenant-safe student readiness",
    description:
      "College placement cells get cohort-level visibility without losing student-level drill-down.",
    icon: Building2,
  },
  {
    title: "Timed aptitude practice",
    description:
      "Built-in banks cover company-type and skill-type prep, with assignment and weakness tracking.",
    icon: BrainCircuit,
  },
  {
    title: "Live AI mock interviews",
    description:
      "Voice-only interviews run through LiveKit and score against role-specific rubrics for actual hiring lanes.",
    icon: Mic,
  },
  {
    title: "Analytics that reach action",
    description:
      "Readiness trends, transcript inspection, and flagged students give admins an operational dashboard instead of vanity charts.",
    icon: BarChart3,
  },
];

export default async function MarketingPage() {
  const context = await resolveRequestContext();
  if (context) {
    redirect(getDefaultSignedInPath(context));
  }

  return (
    <main className="mx-auto min-h-screen max-w-7xl px-6 py-10 lg:px-8">
      <section className="glass-panel relative overflow-hidden rounded-[40px] border border-[var(--line)] px-6 py-10 sm:px-10 lg:px-14 lg:py-16">
        <div className="absolute inset-y-0 right-0 hidden w-1/2 bg-[radial-gradient(circle_at_top,rgba(15,118,110,0.24),transparent_52%)] lg:block" />
        <div className="relative grid gap-10 lg:grid-cols-[1.1fr_0.9fr] lg:items-end">
          <div className="space-y-6">
            <Badge>MVP in progress</Badge>
            <div className="space-y-4">
              <h1 className="max-w-3xl font-display text-4xl font-semibold tracking-tight text-[var(--ink-1)] sm:text-5xl lg:text-6xl">
                Placement infrastructure for colleges that need signal, not spreadsheets.
              </h1>
              <p className="max-w-2xl text-base leading-8 text-[var(--ink-2)] sm:text-lg">
                One role-aware web application for students, college admins, and
                platform operators. Aptitude practice, live AI interviews,
                readiness trends, and tenant-safe analytics all live in the same
                system.
              </p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Link href="/sign-in">
                <Button size="lg" className="w-full sm:w-auto">
                  Enter the app
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </Link>
              <Link href="/sign-up">
                <Button size="lg" variant="secondary" className="w-full sm:w-auto">
                  Start onboarding
                </Button>
              </Link>
            </div>
          </div>
          <Card className="relative border-white/60 bg-white/65 p-6">
            <CardTitle>Phase 1 operating model</CardTitle>
            <CardDescription>
              B2B-first tenancy, Clerk auth, built-in aptitude content, role-based
              interview rubrics, and platform-wide usage oversight.
            </CardDescription>
            <CardContent className="grid gap-4">
              <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-4">
                <div className="text-sm font-semibold uppercase tracking-[0.2em] text-[var(--ink-2)]">
                  Students
                </div>
                <p className="mt-2 text-sm leading-6 text-[var(--ink-2)]">
                  Practice assigned tests, launch interviews, and review transcript-backed recommendations.
                </p>
              </div>
              <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-4">
                <div className="text-sm font-semibold uppercase tracking-[0.2em] text-[var(--ink-2)]">
                  College admins
                </div>
                <p className="mt-2 text-sm leading-6 text-[var(--ink-2)]">
                  Invite students, assign tests, inspect reports, and isolate struggling cohorts quickly.
                </p>
              </div>
              <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-4">
                <div className="text-sm font-semibold uppercase tracking-[0.2em] text-[var(--ink-2)]">
                  Platform admins
                </div>
                <p className="mt-2 text-sm leading-6 text-[var(--ink-2)]">
                  Manage colleges, bulk import, and monitor platform health without cross-tenant data leakage.
                </p>
              </div>
            </CardContent>
          </Card>
        </div>
      </section>

      <section className="mt-10 grid gap-5 md:grid-cols-2 xl:grid-cols-4">
        {featureCards.map(({ title, description, icon: Icon }) => (
          <Card key={title} className="p-6">
            <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--brand)]/12 text-[var(--brand)]">
              <Icon className="h-6 w-6" />
            </div>
            <CardContent className="space-y-2">
              <CardTitle className="text-lg">{title}</CardTitle>
              <CardDescription>{description}</CardDescription>
            </CardContent>
          </Card>
        ))}
      </section>
    </main>
  );
}
