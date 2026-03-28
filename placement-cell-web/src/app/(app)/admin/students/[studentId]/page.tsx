import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ReadinessTrendChart } from "@/components/dashboards/readiness-trend-chart";
import { requirePageRole } from "@/server/guards/page";
import { getAdminStudentDetail } from "@/server/queries/admin";

export default async function AdminStudentDetailPage({
  params,
}: {
  params: Promise<{ studentId: string }>;
}) {
  const { studentId } = await params;
  const context = await requirePageRole("college_admin");
  const data = await getAdminStudentDetail(context.activeMembership!.tenantId, studentId);

  if (!data.student) {
    notFound();
  }

  return (
    <div className="space-y-6">
      <div>
        <Badge>Student drill-down</Badge>
        <h1 className="mt-3 font-display text-4xl font-semibold">{data.student.fullName}</h1>
        <p className="mt-2 text-sm text-[var(--ink-2)]">
          {data.student.rollNumber} • {data.student.departmentName} • {data.student.batchName}
        </p>
      </div>

      <Card className="p-6">
        <CardHeader>
          <CardTitle>Readiness history</CardTitle>
        </CardHeader>
        <CardContent>
          <ReadinessTrendChart
            points={data.readiness.map((point) => ({
              createdAt: point.createdAt,
              readinessScore: point.readinessScore,
            }))}
          />
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-6">
          <CardHeader>
            <CardTitle>Aptitude attempts</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {data.attempts.map((attempt) => (
              <Link key={attempt.attemptId} href={`/student/aptitude/attempt/${attempt.attemptId}`} className="block rounded-3xl border border-[var(--line)] bg-white/75 p-4">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="font-semibold">{attempt.title}</div>
                    <div className="text-sm text-[var(--ink-2)]">
                      Weak areas: {attempt.weakAreaTags.join(", ") || "None"}
                    </div>
                  </div>
                  <div className="font-semibold text-[var(--brand)]">{Number(attempt.scorePercent).toFixed(0)}%</div>
                </div>
              </Link>
            ))}
          </CardContent>
        </Card>

        <Card className="p-6">
          <CardHeader>
            <CardTitle>Interview reports</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {data.reports.map((report) => (
              <Link key={report.reportId} href={`/admin/reports/${report.reportId}`} className="block rounded-3xl border border-[var(--line)] bg-white/75 p-4">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="font-semibold">{report.roleTitle}</div>
                    <div className="text-sm text-[var(--ink-2)]">{report.summary}</div>
                  </div>
                  <div className="font-semibold text-[var(--brand)]">{Number(report.overallScore).toFixed(0)}%</div>
                </div>
              </Link>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
