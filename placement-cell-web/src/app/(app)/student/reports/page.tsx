import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requirePageRole } from "@/server/guards/page";
import { listStudentReports } from "@/server/queries/student";

export default async function StudentReportsPage() {
  const context = await requirePageRole("student");
  const reports = await listStudentReports(
    context.activeMembership!.tenantId,
    context.userId,
  );

  return (
    <div className="space-y-6">
      <div>
        <Badge>Reports</Badge>
        <h1 className="mt-3 font-display text-4xl font-semibold">Aptitude reviews and interview reports</h1>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-6">
          <CardHeader>
            <CardTitle>Aptitude reviews</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {reports.aptitudeReports.map((report) => (
              <Link
                key={report.attemptId}
                href={`/student/aptitude/attempt/${report.attemptId}`}
                className="block rounded-3xl border border-[var(--line)] bg-white/75 p-4"
              >
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="font-semibold">{report.title}</div>
                    <div className="text-sm text-[var(--ink-2)]">
                      Weak areas: {report.weakAreaTags.join(", ") || "None"}
                    </div>
                  </div>
                  <div className="font-semibold text-[var(--brand)]">
                    {Number(report.scorePercent).toFixed(0)}%
                  </div>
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
            {reports.interviewReports.map((report) => (
              <Link
                key={report.reportId}
                href={`/student/reports/${report.reportId}`}
                className="block rounded-3xl border border-[var(--line)] bg-white/75 p-4"
              >
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="font-semibold">{report.roleTitle}</div>
                    <div className="text-sm text-[var(--ink-2)]">{report.summary}</div>
                  </div>
                  <div className="font-semibold text-[var(--brand)]">
                    {Number(report.overallScore).toFixed(0)}%
                  </div>
                </div>
              </Link>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
