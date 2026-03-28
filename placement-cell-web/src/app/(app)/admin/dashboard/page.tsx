import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requirePageRole } from "@/server/guards/page";
import { getAdminDashboardData } from "@/server/queries/admin";

export default async function AdminDashboardPage() {
  const context = await requirePageRole("college_admin");
  const data = await getAdminDashboardData(context.activeMembership!.tenantId);

  return (
    <div className="space-y-6">
      <div>
        <Badge>College admin</Badge>
        <h1 className="mt-3 font-display text-4xl font-semibold">Placement operations dashboard</h1>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="p-5"><CardHeader><CardTitle className="text-base">Students</CardTitle></CardHeader><CardContent className="text-3xl font-semibold">{data.headline.studentCount}</CardContent></Card>
        <Card className="p-5"><CardHeader><CardTitle className="text-base">Avg readiness</CardTitle></CardHeader><CardContent className="text-3xl font-semibold">{data.headline.avgReadiness ? Number(data.headline.avgReadiness).toFixed(1) : "NA"}</CardContent></Card>
        <Card className="p-5"><CardHeader><CardTitle className="text-base">Aptitude completions</CardTitle></CardHeader><CardContent className="text-3xl font-semibold">{data.headline.aptitudeAttempts}</CardContent></Card>
        <Card className="p-5"><CardHeader><CardTitle className="text-base">Interview sessions</CardTitle></CardHeader><CardContent className="text-3xl font-semibold">{data.headline.interviewCount}</CardContent></Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-6">
          <CardHeader>
            <CardTitle>Students needing help</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {data.strugglingStudents.map((student) => (
              <Link key={student.studentId} href={`/admin/students/${student.studentId}`} className="block rounded-3xl border border-[var(--line)] bg-white/75 p-4">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="font-semibold">{student.fullName}</div>
                    <div className="text-sm text-[var(--ink-2)]">{student.rollNumber}</div>
                  </div>
                  <div className="font-semibold text-[var(--danger)]">{Number(student.readinessScore).toFixed(0)}%</div>
                </div>
              </Link>
            ))}
          </CardContent>
        </Card>
        <Card className="p-6">
          <CardHeader>
            <CardTitle>Upcoming assignments</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {data.upcomingAssignments.map((assignment) => (
              <div key={assignment.assignmentId} className="rounded-3xl border border-[var(--line)] bg-white/75 p-4">
                <div className="font-semibold">{assignment.title}</div>
                <div className="mt-1 text-sm text-[var(--ink-2)]">
                  {assignment.assignmentScope} • {assignment.dueAt ? new Date(assignment.dueAt).toLocaleString() : "No due date"}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
