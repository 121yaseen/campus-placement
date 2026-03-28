import { ArrowUpRight, Trophy } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { requirePageRole } from "@/server/guards/page";
import { getStudentLeaderboard } from "@/server/queries/student";

export default async function StudentLeaderboardPage() {
  const context = await requirePageRole("student");
  const leaderboard = await getStudentLeaderboard(
    context.activeMembership!.tenantId,
    context.userId,
    25,
  );

  const topStudent = leaderboard.entries[0] ?? null;

  return (
    <div className="space-y-6">
      <div>
        <Badge>College leaderboard</Badge>
        <h1 className="mt-3 font-display text-4xl font-semibold">
          Placement leaderboard
        </h1>
        <p className="mt-2 max-w-3xl text-sm leading-7 text-[var(--ink-2)]">
          This board compares students inside your college using the latest
          readiness snapshot. Readiness moves when aptitude attempts and
          interview reports are completed.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card className="p-5">
          <CardDescription>Your position</CardDescription>
          <CardTitle className="mt-2 text-3xl">
            {leaderboard.currentStudent
              ? `#${leaderboard.currentStudent.rank}`
              : "Unranked"}
          </CardTitle>
          <p className="mt-3 text-sm text-[var(--ink-2)]">
            {leaderboard.currentStudent
              ? `${Number(leaderboard.currentStudent.readinessScore).toFixed(0)} readiness score`
              : "Complete at least one scored activity to enter the leaderboard."}
          </p>
        </Card>

        <Card className="p-5">
          <CardDescription>Ranked students</CardDescription>
          <CardTitle className="mt-2 text-3xl">
            {leaderboard.rankedStudents}
          </CardTitle>
          <p className="mt-3 text-sm text-[var(--ink-2)]">
            Out of {leaderboard.totalStudents} active students in this college
          </p>
        </Card>

        <Card className="p-5">
          <CardDescription>Top readiness</CardDescription>
          <CardTitle className="mt-2 text-3xl">
            {topStudent ? `${Number(topStudent.readinessScore).toFixed(0)}%` : "NA"}
          </CardTitle>
          <p className="mt-3 text-sm text-[var(--ink-2)]">
            {topStudent ? topStudent.fullName ?? "Top student" : "No ranked students yet"}
          </p>
        </Card>
      </div>

      <Card className="p-6">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Trophy className="h-5 w-5 text-[var(--accent)]" />
            Top students in your college
          </CardTitle>
          <CardDescription>
            Students without a readiness snapshot stay off the board until they
            complete assessed work.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {leaderboard.entries.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-[var(--line)] bg-white/60 p-5 text-sm text-[var(--ink-2)]">
              No leaderboard entries yet. Once students complete aptitude or
              interview workflows, rankings will appear here.
            </div>
          ) : (
            leaderboard.entries.map((entry) => {
              const isCurrentStudent = entry.studentId === context.userId;

              return (
                <div
                  key={entry.studentId}
                  className={`rounded-3xl border p-4 ${
                    isCurrentStudent
                      ? "border-[var(--brand)] bg-white"
                      : "border-[var(--line)] bg-white/75"
                  }`}
                >
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-[var(--ink-1)] px-3 py-1 text-xs font-semibold text-white">
                          #{entry.rank}
                        </span>
                        {isCurrentStudent ? <Badge>You</Badge> : null}
                        <span className="font-semibold">
                          {entry.fullName ?? "Student"}
                        </span>
                      </div>
                      <div className="mt-2 text-sm text-[var(--ink-2)]">
                        {entry.departmentName ?? "Department pending"}
                        {entry.batchName ? ` • ${entry.batchName}` : ""}
                        {entry.rollNumber ? ` • ${entry.rollNumber}` : ""}
                      </div>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-3">
                      <div className="rounded-2xl bg-[var(--surface-2)] px-4 py-3">
                        <div className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--ink-2)]">
                          Readiness
                        </div>
                        <div className="mt-2 text-lg font-semibold text-[var(--brand)]">
                          {Number(entry.readinessScore).toFixed(0)}%
                        </div>
                      </div>
                      <div className="rounded-2xl bg-[var(--surface-2)] px-4 py-3">
                        <div className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--ink-2)]">
                          Best aptitude
                        </div>
                        <div className="mt-2 text-lg font-semibold">
                          {entry.bestAptitudeScore != null
                            ? `${Number(entry.bestAptitudeScore).toFixed(0)}%`
                            : "NA"}
                        </div>
                      </div>
                      <div className="rounded-2xl bg-[var(--surface-2)] px-4 py-3">
                        <div className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--ink-2)]">
                          Latest interview
                        </div>
                        <div className="mt-2 text-lg font-semibold">
                          {entry.latestInterviewScore != null
                            ? `${Number(entry.latestInterviewScore).toFixed(0)}%`
                            : "NA"}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      {leaderboard.currentStudent &&
      leaderboard.currentStudent.rank > 25 ? (
        <Card className="p-6">
          <CardContent className="flex items-center justify-between gap-4">
            <div>
              <div className="font-semibold">Your row is pinned below the top 25</div>
              <div className="mt-2 text-sm text-[var(--ink-2)]">
                Current position: #{leaderboard.currentStudent.rank} with{" "}
                {Number(leaderboard.currentStudent.readinessScore).toFixed(0)}%
              </div>
            </div>
            <div className="flex items-center text-sm font-semibold text-[var(--brand)]">
              Keep climbing
              <ArrowUpRight className="ml-2 h-4 w-4" />
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
