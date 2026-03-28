import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requirePageRole } from "@/server/guards/page";
import { getAdminAnalyticsData } from "@/server/queries/admin";

export default async function AdminAnalyticsPage() {
  const context = await requirePageRole("college_admin");
  const data = await getAdminAnalyticsData(context.activeMembership!.tenantId);

  return (
    <div className="space-y-6">
      <div>
        <Badge>Analytics</Badge>
        <h1 className="mt-3 font-display text-4xl font-semibold">Cohort trends and weakness clusters</h1>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="p-6 lg:col-span-2">
          <CardHeader>
            <CardTitle>Average readiness by batch</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {data.batchTrend.map((item) => (
              <div key={item.batchName ?? "unknown"} className="space-y-1">
                <div className="flex items-center justify-between text-sm">
                  <span>{item.batchName ?? "Unassigned batch"}</span>
                  <span>{item.avgReadiness ? Number(item.avgReadiness).toFixed(0) : "NA"}%</span>
                </div>
                <div className="h-2 rounded-full bg-[var(--surface-1)]">
                  <div className="h-2 rounded-full bg-[var(--brand)]" style={{ width: `${item.avgReadiness ?? 0}%` }} />
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="p-6">
          <CardHeader>
            <CardTitle>Top weak areas</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {data.weakAreas.map((item) => (
              <div key={item.tag} className="flex items-center justify-between rounded-2xl bg-white/75 px-4 py-3 text-sm">
                <span>{item.tag}</span>
                <span className="font-semibold">{item.count}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <Card className="p-6">
        <CardHeader>
          <CardTitle>Interview role usage</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {data.interviewRoles.map((item) => (
            <div key={item.roleTitle} className="rounded-3xl border border-[var(--line)] bg-white/75 p-4">
              <div className="text-sm text-[var(--ink-2)]">{item.roleTitle}</div>
              <div className="mt-2 text-3xl font-semibold">{item.count}</div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
