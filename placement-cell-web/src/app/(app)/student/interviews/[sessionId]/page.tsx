import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { LiveInterviewRoom } from "@/components/interviews/live-interview-room";
import { InterviewStatusCard } from "@/components/interviews/interview-status-card";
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
        engineVersion={session.engineVersion}
        speechLocale={session.speechLocale}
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

      <InterviewStatusCard
        status={session.status}
        analysisStatus={session.analysisStatus}
        scoringStatus={session.scoringStatus}
        reviewStatus={session.reviewStatus}
        reviewReason={session.reviewReason}
        engineVersion={session.engineVersion}
        speechLocale={session.speechLocale}
        supportsReviewFlags={session.supportsReviewFlags}
        reportId={session.reportId}
        roleCode={session.roleCode}
      />
    </div>
  );
}
