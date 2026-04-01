import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requirePageRole } from "@/server/guards/page";
import { getAdminInterviewList } from "@/server/queries/admin";

export default async function AdminInterviewsPage() {
  const context = await requirePageRole("college_admin");
  const interviews = await getAdminInterviewList(context.activeMembership!.tenantId);

  return (
    <div className="space-y-6">
      <div>
        <Badge>Interview review</Badge>
        <h1 className="mt-3 font-display text-4xl font-semibold">Transcript and report visibility</h1>
      </div>

      <Card className="p-6">
        <CardHeader>
          <CardTitle>Sessions</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {interviews.map((session) => (
            <div key={session.sessionId} className="rounded-3xl border border-[var(--line)] bg-white/75 p-4">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="font-semibold">{session.fullName} • {session.roleTitle}</div>
                  <div className="text-sm text-[var(--ink-2)]">
                    {session.status} • {session.analysisStatus} • {session.scoringStatus}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2 text-xs text-[var(--ink-2)]">
                    {session.reviewStatus ? (
                      <span className="rounded-full border border-[var(--line)] px-3 py-1">
                        Review: {session.reviewStatus.replace(/_/g, " ")}
                      </span>
                    ) : null}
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
                  </div>
                  {session.reviewReason ? (
                    <div className="mt-2 text-xs text-[var(--ink-2)]">
                      {session.reviewReason}
                    </div>
                  ) : null}
                </div>
                <div className="flex items-center gap-3">
                  {session.reviewStatus === "needs_review" ? (
                    <Badge>Needs review</Badge>
                  ) : session.reviewStatus === "partial_evidence" ? (
                    <Badge>Partial evidence</Badge>
                  ) : null}
                  {session.reportId ? (
                    <Link href={`/admin/reports/${session.reportId}`} className="font-semibold text-[var(--brand)]">
                      Open report
                    </Link>
                  ) : (
                    <span className="text-sm text-[var(--ink-2)]">Processing</span>
                  )}
                </div>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
