import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LiveInterviewRoom } from "@/components/interviews/live-interview-room";
import { requirePageRole } from "@/server/guards/page";
import { getInterviewSessionForStudent } from "@/server/queries/student";

export default async function StudentInterviewSessionPage({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const { sessionId } = await params;
  const context = await requirePageRole("student");
  const session = await getInterviewSessionForStudent(
    context.activeMembership!.tenantId,
    context.userId,
    sessionId,
  );

  if (!session) {
    notFound();
  }

  if (session.status === "live") {
    return (
      <LiveInterviewRoom
        sessionId={session.sessionId}
        roleCode={session.roleCode}
        roleTitle={session.roleTitle}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <Badge>
          {session.roleCode === "english_assessment" ? "Assessment status" : "Interview status"}
        </Badge>
        <h1 className="mt-3 font-display text-4xl font-semibold">{session.roleTitle}</h1>
      </div>

      <Card className="p-6">
        <CardHeader>
          <CardTitle>Status: {session.status}</CardTitle>
          <CardDescription>
            Analysis status is {session.analysisStatus}. Refresh this page after the
            async analysis worker completes, or wait for the report link to appear.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {session.reportId ? (
            <Link
              href={`/student/reports/${session.reportId}`}
              className="font-semibold text-[var(--brand)]"
            >
              Open completed report
            </Link>
          ) : (
            <p className="text-sm text-[var(--ink-2)]">
              This session is currently being finalized. Transcript and rubric scoring
              are not ready yet.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
