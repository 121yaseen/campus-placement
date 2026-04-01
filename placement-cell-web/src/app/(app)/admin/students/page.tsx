import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { Input } from "@/components/ui/input";
import { requirePageRole } from "@/server/guards/page";
import { getAdminStudentsList } from "@/server/queries/admin";

export default async function AdminStudentsPage() {
  const context = await requirePageRole("college_admin");
  const students = await getAdminStudentsList(context.activeMembership!.tenantId);

  return (
    <div className="space-y-6">
      <div>
        <Badge>Student management</Badge>
        <h1 className="mt-3 font-display text-4xl font-semibold">Students and invite flow</h1>
      </div>

      <Card className="p-6">
        <CardHeader>
          <CardTitle>Invite student</CardTitle>
          <CardDescription>College admins can invite individual students in MVP. Platform admins handle CSV bulk imports.</CardDescription>
        </CardHeader>
        <CardContent>
          <form action="/api/admin/invites" method="post" className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
            <input type="hidden" name="role" value="student" />
            <Input name="email" type="email" placeholder="student@college.edu" required />
            <Input name="departmentCode" placeholder="CSE" />
            <Input name="departmentName" placeholder="Computer Science" />
            <Input name="batchName" placeholder="2026 CSE" />
            <FormSubmitButton pendingLabel="Sending invite...">Send invite</FormSubmitButton>
          </form>
        </CardContent>
      </Card>

      <Card className="p-6">
        <CardHeader>
          <CardTitle>Student list</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="text-[var(--ink-2)]">
              <tr>
                <th className="pb-3">Student</th>
                <th className="pb-3">Department</th>
                <th className="pb-3">Readiness</th>
                <th className="pb-3">Best aptitude</th>
                <th className="pb-3">Latest interview</th>
              </tr>
            </thead>
            <tbody>
              {students.map((student) => (
                <tr key={student.studentId} className="border-t border-[var(--line)]">
                  <td className="py-4">
                    <Link href={`/admin/students/${student.studentId}`} className="font-semibold hover:text-[var(--brand)]">
                      {student.fullName}
                    </Link>
                    <div className="text-[var(--ink-2)]">{student.rollNumber}</div>
                  </td>
                  <td className="py-4">{student.departmentName ?? "NA"}</td>
                  <td className="py-4">{student.readinessScore ? Number(student.readinessScore).toFixed(0) : "NA"}%</td>
                  <td className="py-4">{student.bestAptitudeScore ? Number(student.bestAptitudeScore).toFixed(0) : "NA"}%</td>
                  <td className="py-4">{student.latestInterviewScore ? Number(student.latestInterviewScore).toFixed(0) : "NA"}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
