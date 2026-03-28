import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StartAptitudeButton } from "@/components/aptitude/start-aptitude-button";
import { requirePageRole } from "@/server/guards/page";
import { getAptitudeTestForStudent } from "@/server/queries/student";

export default async function AptitudeTestDetailPage({
  params,
}: {
  params: Promise<{ testId: string }>;
}) {
  const { testId } = await params;
  const context = await requirePageRole("student");
  const test = await getAptitudeTestForStudent(
    context.activeMembership!.tenantId,
    context.userId,
    testId,
  );

  if (!test) {
    notFound();
  }

  return (
    <div className="space-y-6">
      <div>
        <Badge>{test.assignmentId ? "Assigned test" : "Practice library"}</Badge>
        <h1 className="mt-3 font-display text-4xl font-semibold">{test.title}</h1>
        <p className="mt-2 max-w-3xl text-sm leading-7 text-[var(--ink-2)]">{test.summary}</p>
      </div>

      <Card className="p-6">
        <CardHeader>
          <CardTitle>Attempt details</CardTitle>
          <CardDescription>
            {test.durationMinutes} mins • {test.questionCount} questions • grouped by {test.companyTypes.join(", ")} and {test.skillTypes.join(", ")}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {test.dueAt ? (
            <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-4 text-sm text-[var(--ink-2)]">
              Due date: {new Date(test.dueAt).toLocaleString()}
            </div>
          ) : null}
          <StartAptitudeButton testId={test.id} />
        </CardContent>
      </Card>

      <Card className="p-6">
        <CardHeader>
          <CardTitle>Previous attempts</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {test.attempts.length === 0 ? (
            <p className="text-sm text-[var(--ink-2)]">No completed attempts yet.</p>
          ) : (
            test.attempts.map((attempt) => (
              <div key={attempt.attemptId} className="rounded-3xl border border-[var(--line)] bg-white/75 p-4">
                <div className="flex items-center justify-between gap-4">
                  <div className="text-sm text-[var(--ink-2)]">
                    Submitted {new Date(attempt.submittedAt).toLocaleString()}
                  </div>
                  <div className="font-semibold text-[var(--brand)]">
                    {Number(attempt.scorePercent).toFixed(0)}%
                  </div>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
