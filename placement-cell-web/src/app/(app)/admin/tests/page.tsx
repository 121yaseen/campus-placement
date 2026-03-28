import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { Input } from "@/components/ui/input";
import { requirePageRole } from "@/server/guards/page";
import { getAdminTestsData } from "@/server/queries/admin";

export default async function AdminTestsPage() {
  const context = await requirePageRole("college_admin");
  const tests = await getAdminTestsData(context.activeMembership!.tenantId);

  return (
    <div className="space-y-6">
      <div>
        <Badge>Test assignment</Badge>
        <h1 className="mt-3 font-display text-4xl font-semibold">Assign built-in aptitude tests</h1>
      </div>

      <Card className="p-6">
        <CardHeader>
          <CardTitle>Create assignment</CardTitle>
          <CardDescription>Assign by batch, department, or individual student user id.</CardDescription>
        </CardHeader>
        <CardContent>
          <form action="/api/admin/tests/assignments" method="post" className="grid gap-3 lg:grid-cols-5">
            <Input name="testId" placeholder="Test ID" required />
            <Input name="assignmentScope" placeholder="batch | department | student" required />
            <Input name="batchName" placeholder="2026 CSE (optional)" />
            <Input name="departmentCode" placeholder="CSE (optional)" />
            <Input name="studentUserId" placeholder="Student user id (optional)" />
            <Input name="dueAt" type="datetime-local" className="lg:col-span-2" />
            <FormSubmitButton pendingLabel="Assigning..." className="lg:col-span-1">Assign test</FormSubmitButton>
          </form>
        </CardContent>
      </Card>

      <div className="grid gap-5 xl:grid-cols-2">
        {tests.map((test) => (
          <Card key={test.testId} className="p-6">
            <CardHeader>
              <CardTitle>{test.title}</CardTitle>
              <CardDescription>
                {test.durationMinutes} mins • {test.companyTypes.join(", ")} • {test.skillTypes.join(", ")}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex items-center justify-between gap-4">
              <div className="text-sm text-[var(--ink-2)]">Assignments: {test.assignmentCount}</div>
              <div className="text-sm font-semibold text-[var(--brand)]">
                Avg score {test.avgScore ? Number(test.avgScore).toFixed(0) : "NA"}%
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
