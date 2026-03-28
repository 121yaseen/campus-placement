import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requirePageRole } from "@/server/guards/page";
import { listVisibleAptitudeTests } from "@/server/queries/student";

export default async function StudentAptitudePage() {
  const context = await requirePageRole("student");
  const tests = await listVisibleAptitudeTests(
    context.activeMembership!.tenantId,
    context.userId,
  );

  return (
    <div className="space-y-6">
      <div>
        <Badge>Aptitude workspace</Badge>
        <h1 className="mt-3 font-display text-4xl font-semibold">Timed practice and assigned tests</h1>
        <p className="mt-2 max-w-3xl text-sm leading-7 text-[var(--ink-2)]">
          Tests are grouped by both company type and skill type. Assigned tests stay visible alongside the open practice library.
        </p>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        {tests.map((test) => (
          <Card key={test.id} className="p-6">
            <CardHeader>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <CardTitle>{test.title}</CardTitle>
                  <CardDescription className="mt-2">{test.summary}</CardDescription>
                </div>
                {test.assignmentId ? <Badge>Assigned</Badge> : <Badge>Practice</Badge>}
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="text-sm text-[var(--ink-2)]">
                {test.durationMinutes} mins • {test.questionCount} questions
              </div>
              <div className="flex flex-wrap gap-2 text-xs text-[var(--ink-2)]">
                {test.companyTypes.map((companyType) => (
                  <span key={companyType} className="rounded-full bg-white/75 px-3 py-1">
                    {companyType}
                  </span>
                ))}
                {test.skillTypes.map((skill) => (
                  <span key={skill} className="rounded-full bg-white/75 px-3 py-1">
                    {skill}
                  </span>
                ))}
              </div>
              <div className="flex items-center justify-between">
                <div className="text-sm text-[var(--ink-2)]">
                  {test.bestScore != null
                    ? `Best score ${Number(test.bestScore).toFixed(0)}%`
                    : "No completed attempts yet"}
                </div>
                <Link href={`/student/aptitude/${test.id}`} className="text-sm font-semibold text-[var(--brand)]">
                  Open test
                </Link>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
