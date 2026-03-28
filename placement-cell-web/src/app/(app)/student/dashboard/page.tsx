import Link from "next/link";
import { ArrowRight, ClipboardList, FileText, Mic, Sparkles, Trophy } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ReadinessTrendChart } from "@/components/dashboards/readiness-trend-chart";
import { requirePageRole } from "@/server/guards/page";
import { getStudentDashboardData } from "@/server/queries/student";

export default async function StudentDashboardPage() {
  const context = await requirePageRole("student");
  const data = await getStudentDashboardData(
    context.activeMembership!.tenantId,
    context.userId,
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <Badge>Student dashboard</Badge>
          <h1 className="mt-3 font-display text-4xl font-semibold">
            {context.fullName ?? "Placement readiness"}
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-7 text-[var(--ink-2)]">
            Track assigned tests, interview reports, and the readiness trend your
            placement cell sees.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Card className="p-5">
            <CardDescription>Latest readiness</CardDescription>
            <CardTitle className="mt-2 text-3xl">
              {data.latestReadiness
                ? `${Number(data.latestReadiness.readinessScore).toFixed(1)}`
                : "NA"}
            </CardTitle>
          </Card>
          <Card className="p-5">
            <CardDescription>Program</CardDescription>
            <CardTitle className="mt-2 text-xl">
              {data.profile?.programName ?? "Profile pending"}
            </CardTitle>
          </Card>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.3fr_0.7fr]">
        <Card className="p-6">
          <CardHeader>
            <CardTitle>Readiness trend</CardTitle>
            <CardDescription>
              Snapshots are added after completed aptitude attempts and interview reports.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ReadinessTrendChart points={data.readiness} />
          </CardContent>
        </Card>

        <Card className="p-6">
          <CardHeader>
            <CardTitle>Assigned next</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {data.assignedTests.map((test) => (
              <div
                key={test.id}
                className="rounded-3xl border border-[var(--line)] bg-white/75 p-4"
              >
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="font-semibold">{test.title}</div>
                    <p className="mt-1 text-sm text-[var(--ink-2)]">
                      {test.durationMinutes} mins • {test.questionCount} questions
                    </p>
                  </div>
                  {test.bestScore != null ? (
                    <span className="text-sm font-semibold text-[var(--brand)]">
                      {Number(test.bestScore).toFixed(0)}%
                    </span>
                  ) : null}
                </div>
              </div>
            ))}
            <Link href="/student/aptitude">
              <Button variant="secondary" className="w-full">
                Open aptitude workspace
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </Link>
          </CardContent>
        </Card>
      </div>

      <Card className="p-6">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileText className="h-5 w-5 text-[var(--brand)]" />
            Resume analyser
          </CardTitle>
          <CardDescription>
            Upload your latest resume for ATS checks, role-specific rewrite help, and
            job-description gap analysis.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <p className="max-w-2xl text-sm leading-7 text-[var(--ink-2)]">
            Analyses are saved to your student workspace, so you can compare resume
            revisions before interviews and placement drives.
          </p>
          <Link href="/student/resume-analyser">
            <Button>
              Open resume analyser
              <ArrowRight className="ml-2 h-4 w-4" />
            </Button>
          </Link>
        </CardContent>
      </Card>

      <div className="grid gap-6 xl:grid-cols-[0.95fr_1.05fr]">
        <Card className="p-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Trophy className="h-5 w-5 text-[var(--accent)]" />
              College leaderboard
            </CardTitle>
            <CardDescription>
              Ranked by latest readiness score within your college.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-4">
                <div className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--ink-2)]">
                  Your rank
                </div>
                <div className="mt-2 font-display text-3xl font-semibold">
                  {data.leaderboardPosition
                    ? `#${data.leaderboardPosition.rank}`
                    : "Unranked"}
                </div>
                <div className="mt-2 text-sm text-[var(--ink-2)]">
                  {data.leaderboardPosition
                    ? `${Number(data.leaderboardPosition.readinessScore).toFixed(0)} readiness`
                    : "Finish aptitude or interview work to enter the board."}
                </div>
              </div>
              <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-4">
                <div className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--ink-2)]">
                  Ranked students
                </div>
                <div className="mt-2 font-display text-3xl font-semibold">
                  {data.leaderboardSummary.rankedStudents}
                </div>
                <div className="mt-2 text-sm text-[var(--ink-2)]">
                  Out of {data.leaderboardSummary.totalStudents} active students
                </div>
              </div>
            </div>

            <div className="space-y-3">
              {data.leaderboardPreview.length > 0 ? (
                data.leaderboardPreview.map((entry) => (
                  <Link
                    key={entry.studentId}
                    href="/student/leaderboard"
                    className="block rounded-3xl border border-[var(--line)] bg-white/75 p-4 transition hover:bg-white"
                  >
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <div className="font-semibold">
                          #{entry.rank} • {entry.fullName ?? "Student"}
                        </div>
                        <div className="text-sm text-[var(--ink-2)]">
                          {entry.departmentName ?? "Department pending"}
                        </div>
                      </div>
                      <div className="text-sm font-semibold text-[var(--brand)]">
                        {Number(entry.readinessScore).toFixed(0)}%
                      </div>
                    </div>
                  </Link>
                ))
              ) : (
                <div className="rounded-3xl border border-dashed border-[var(--line)] bg-white/60 p-4 text-sm text-[var(--ink-2)]">
                  No ranked students yet. The leaderboard activates once readiness
                  snapshots start landing.
                </div>
              )}
            </div>

            <Link href="/student/leaderboard">
              <Button variant="secondary" className="w-full">
                Open full leaderboard
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </Link>
          </CardContent>
        </Card>

        <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ClipboardList className="h-5 w-5 text-[var(--brand)]" />
              Recent aptitude reviews
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {data.recentAttempts.map((attempt) => (
              <Link
                key={attempt.attemptId}
                href={`/student/aptitude/attempt/${attempt.attemptId}`}
                className="block rounded-3xl border border-[var(--line)] bg-white/75 p-4"
              >
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="font-semibold">{attempt.testTitle}</div>
                    <div className="text-sm text-[var(--ink-2)]">
                      Completed attempt
                    </div>
                  </div>
                  <span className="text-sm font-semibold text-[var(--brand)]">
                    {Number(attempt.scorePercent).toFixed(0)}%
                  </span>
                </div>
              </Link>
            ))}
          </CardContent>
        </Card>

        <Card className="p-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Mic className="h-5 w-5 text-[var(--brand)]" />
              Interview reports
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {data.recentReports.map((report) => (
              <Link
                key={report.reportId}
                href={`/student/reports/${report.reportId}`}
                className="block rounded-3xl border border-[var(--line)] bg-white/75 p-4"
              >
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="font-semibold">{report.roleTitle}</div>
                    <div className="text-sm text-[var(--ink-2)]">
                      Rubric-backed report
                    </div>
                  </div>
                  <span className="text-sm font-semibold text-[var(--brand)]">
                    {Number(report.overallScore).toFixed(0)}%
                  </span>
                </div>
              </Link>
            ))}
            <Link href="/student/interviews">
              <Button variant="secondary" className="w-full">
                <Sparkles className="mr-2 h-4 w-4" />
                Launch another interview
              </Button>
            </Link>
          </CardContent>
        </Card>
        </div>
      </div>
    </div>
  );
}
