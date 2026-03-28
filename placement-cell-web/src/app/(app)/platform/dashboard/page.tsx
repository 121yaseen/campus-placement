import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requirePageRole } from "@/server/guards/page";
import { getPlatformDashboardData } from "@/server/queries/platform";

export default async function PlatformDashboardPage() {
  await requirePageRole("platform_admin");
  const data = await getPlatformDashboardData();

  return (
    <div className="space-y-6">
      <div>
        <Badge>Platform admin</Badge>
        <h1 className="mt-3 font-display text-4xl font-semibold">Cross-tenant usage and readiness</h1>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="p-5"><CardHeader><CardTitle className="text-base">Active tenants</CardTitle></CardHeader><CardContent className="text-3xl font-semibold">{data.headline.tenantCount}</CardContent></Card>
        <Card className="p-5"><CardHeader><CardTitle className="text-base">Active students</CardTitle></CardHeader><CardContent className="text-3xl font-semibold">{data.headline.activeStudents}</CardContent></Card>
        <Card className="p-5"><CardHeader><CardTitle className="text-base">Aptitude completions (30d)</CardTitle></CardHeader><CardContent className="text-3xl font-semibold">{data.headline.aptitudeCompletions30d}</CardContent></Card>
        <Card className="p-5"><CardHeader><CardTitle className="text-base">Interviews (30d)</CardTitle></CardHeader><CardContent className="text-3xl font-semibold">{data.headline.interviews30d}</CardContent></Card>
      </div>

      <Card className="p-6">
        <CardHeader>
          <CardTitle>Recent usage events</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {data.recentEvents.map((event) => (
            <div key={`${event.eventName}-${event.occurredAt}`} className="rounded-3xl border border-[var(--line)] bg-white/75 p-4">
              <div className="font-semibold">{event.eventName}</div>
              <div className="text-sm text-[var(--ink-2)]">
                {event.tenantName ?? "Platform"} • {new Date(event.occurredAt).toLocaleString()}
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
