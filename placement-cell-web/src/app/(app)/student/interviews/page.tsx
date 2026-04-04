import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StartInterviewButton } from "@/components/interviews/start-interview-button";
import { requirePageRole } from "@/server/guards/page";
import { listInterviewRolesAndSessions } from "@/server/queries/student";

export default async function StudentInterviewsPage() {
  const context = await requirePageRole("student");
  const data = await listInterviewRolesAndSessions(
    context.activeMembership!.tenantId,
    context.userId,
  );
  const englishAssessmentRole =
    data.roles.find((role) => role.code === "english_assessment") ?? null;
  const mockInterviewRoles = data.roles.filter(
    (role) => role.code !== "english_assessment",
  );

  return (
    <div className="space-y-6">
      <div>
        <Badge>Live interview prep</Badge>
        <h1 className="mt-3 font-display text-4xl font-semibold">Role-based AI interviews</h1>
        <p className="mt-2 max-w-3xl text-sm leading-7 text-[var(--ink-2)]">
          Each role uses a rubric-backed voice interview flow. Completed sessions move into transcript analysis and report generation.
        </p>
      </div>

      {englishAssessmentRole ? (
        <Card className="border-[var(--brand)]/20 bg-[var(--surface-1)]/50 p-6">
          <CardHeader>
            <div className="flex items-center gap-3">
              <Badge>English assessment</Badge>
              <Badge className="bg-transparent">
                {englishAssessmentRole.engineVersion}
              </Badge>
              <Badge className="bg-transparent">
                {englishAssessmentRole.speechLocale}
              </Badge>
            </div>
            <CardTitle className="mt-3">Spoken English level analysis</CardTitle>
            <CardDescription className="mt-2 max-w-3xl">
              Take a moderated 25 to 30 minute voice assessment designed to estimate your English level, speaking readiness, and interview communication quality.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="text-sm leading-7 text-[var(--ink-2)]">
              {englishAssessmentRole.rubricSummary}
            </div>
            <StartInterviewButton
              roleId={englishAssessmentRole.id}
              label="Start English assessment"
              showLoadingModal
              loadingTitle="Preparing your English assessment"
              loadingDescription="Setting up the voice room, creating your assessment session, and warming up the examiner."
            />
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-5 xl:grid-cols-2">
        {mockInterviewRoles.map((role) => (
          <Card key={role.id} className="p-6">
            <CardHeader>
              <CardTitle>{role.title}</CardTitle>
              <CardDescription className="mt-2">{role.description}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap gap-2 text-xs text-[var(--ink-2)]">
                <span className="rounded-full border border-[var(--line)] px-3 py-1">
                  {role.engineVersion}
                </span>
                <span className="rounded-full border border-[var(--line)] px-3 py-1">
                  {role.speechLocale}
                </span>
              </div>
              <div className="text-sm text-[var(--ink-2)]">{role.rubricSummary}</div>
              <StartInterviewButton roleId={role.id} />
            </CardContent>
          </Card>
        ))}
      </div>

      <Card className="p-6">
        <CardHeader>
          <CardTitle>Previous sessions</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {data.sessions.map((session) => (
            <Link
              key={session.sessionId}
              href={`/student/interviews/${session.sessionId}`}
              className="block rounded-3xl border border-[var(--line)] bg-white/75 p-4"
            >
              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="font-semibold">
                    {session.roleTitle}
                    {session.roleCode === "english_assessment" ? " • English assessment" : ""}
                  </div>
                  <div className="text-sm text-[var(--ink-2)]">
                    {session.status} • {session.analysisStatus} • {session.scoringStatus}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2 text-xs text-[var(--ink-2)]">
                    {session.engineVersion ? (
                      <span className="rounded-full border border-[var(--line)] px-3 py-1">
                        {session.engineVersion}
                      </span>
                    ) : null}
                    {session.speechLocale ? (
                      <span className="rounded-full border border-[var(--line)] px-3 py-1">
                        {session.speechLocale}
                      </span>
                    ) : null}
                    {session.reviewStatus ? (
                      <span className="rounded-full border border-[var(--line)] px-3 py-1">
                        Review: {session.reviewStatus.replace(/_/g, " ")}
                      </span>
                    ) : null}
                  </div>
                  {session.reviewReason ? (
                    <div className="mt-2 text-xs text-[var(--ink-2)]">
                      {session.reviewReason}
                    </div>
                  ) : null}
                </div>
                {session.overallScore != null ? (
                  <div className="font-semibold text-[var(--brand)]">
                    {Number(session.overallScore).toFixed(0)}%
                  </div>
                ) : null}
              </div>
            </Link>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
