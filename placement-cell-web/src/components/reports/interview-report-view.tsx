import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PrintReportButton } from "@/components/reports/print-report-button";

type ReportTurn = {
  speaker: "agent" | "student" | "system";
  turnOrder: number;
  text: string;
};

type ReportData = {
  reportId: string;
  roleCode: string;
  roleTitle: string;
  summary: string;
  overallScore: number;
  dimensionScores: Record<string, number>;
  strengths: string[];
  weaknesses: string[];
  recommendations: string[];
  transcriptExcerpt: string | null;
  reportJson: Record<string, unknown>;
  turns: ReportTurn[];
};

function getAssessmentValue(
  reportJson: Record<string, unknown>,
  key: string,
): string | null {
  const value = reportJson[key];
  if (typeof value === "string") {
    return value;
  }
  if (typeof value === "number") {
    return String(value);
  }
  return null;
}

export function InterviewReportView({
  report,
  audience,
}: {
  report: ReportData;
  audience: "student" | "admin";
}) {
  const isEnglishAssessment = report.roleCode === "english_assessment";
  const cefrLevel = getAssessmentValue(report.reportJson, "cefr_level");
  const bandEstimate = getAssessmentValue(report.reportJson, "estimated_band_score");
  const readiness = getAssessmentValue(report.reportJson, "recommended_readiness");
  const diagnostic =
    typeof report.reportJson.diagnostic === "object" &&
    report.reportJson.diagnostic !== null
      ? (report.reportJson.diagnostic as Record<string, unknown>)
      : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <Badge>{isEnglishAssessment ? "English assessment report" : "Interview report"}</Badge>
          <h1 className="mt-3 font-display text-4xl font-semibold">{report.roleTitle}</h1>
          <p className="mt-2 max-w-3xl text-sm leading-7 text-[var(--ink-2)]">
            {report.summary}
          </p>
          {audience === "admin" ? (
            <p className="mt-2 text-xs uppercase tracking-[0.18em] text-[var(--ink-2)]">
              Admin view
            </p>
          ) : null}
        </div>
        <PrintReportButton />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-6">
          <CardHeader>
            <CardTitle>Overall score</CardTitle>
          </CardHeader>
          <CardContent className="text-5xl font-semibold text-[var(--brand)]">
            {Number(report.overallScore).toFixed(0)}%
          </CardContent>
        </Card>
        <Card className="p-6">
          <CardHeader>
            <CardTitle>Rubric dimensions</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {Object.entries(report.dimensionScores).map(([key, value]) => (
              <div key={key} className="space-y-1">
                <div className="flex items-center justify-between text-sm">
                  <span className="capitalize">{key.replace(/_/g, " ")}</span>
                  <span className="font-semibold">{Number(value).toFixed(0)}%</span>
                </div>
                <div className="h-2 rounded-full bg-[var(--surface-1)]">
                  <div
                    className="h-2 rounded-full bg-[var(--brand)]"
                    style={{ width: `${value}%` }}
                  />
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {isEnglishAssessment ? (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="p-6">
            <CardHeader>
              <CardTitle>CEFR estimate</CardTitle>
            </CardHeader>
            <CardContent className="text-4xl font-semibold text-[var(--brand)]">
              {cefrLevel ?? "Pending"}
            </CardContent>
          </Card>
          <Card className="p-6">
            <CardHeader>
              <CardTitle>Speaking band</CardTitle>
            </CardHeader>
            <CardContent className="text-4xl font-semibold text-[var(--brand)]">
              {bandEstimate ?? "Pending"}
            </CardContent>
          </Card>
          <Card className="p-6">
            <CardHeader>
              <CardTitle>Readiness</CardTitle>
            </CardHeader>
            <CardContent className="text-lg font-semibold text-[var(--ink-1)]">
              {readiness ?? "Pending"}
            </CardContent>
          </Card>
        </div>
      ) : null}

      {isEnglishAssessment && diagnostic ? (
        <Card className="p-6">
          <CardHeader>
            <CardTitle>Assessment diagnostic</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {Object.entries(diagnostic).map(([key, value]) => (
              <div key={key} className="rounded-2xl border border-[var(--line)] bg-white/75 p-4">
                <div className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--ink-2)]">
                  {key.replace(/_/g, " ")}
                </div>
                <div className="mt-2 text-lg font-semibold text-[var(--ink-1)]">
                  {typeof value === "number" ? value.toFixed(2) : String(value)}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="p-6">
          <CardHeader>
            <CardTitle>Strengths</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {report.strengths.map((item) => (
              <div key={item} className="rounded-2xl bg-white/75 px-4 py-3 text-sm">
                {item}
              </div>
            ))}
          </CardContent>
        </Card>
        <Card className="p-6">
          <CardHeader>
            <CardTitle>Watch areas</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {report.weaknesses.map((item) => (
              <div key={item} className="rounded-2xl bg-white/75 px-4 py-3 text-sm">
                {item}
              </div>
            ))}
          </CardContent>
        </Card>
        <Card className="p-6">
          <CardHeader>
            <CardTitle>Recommendations</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {report.recommendations.map((item) => (
              <div key={item} className="rounded-2xl bg-white/75 px-4 py-3 text-sm">
                {item}
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <Card className="p-6">
        <CardHeader>
          <CardTitle>Transcript turns</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {report.turns.map((turn) => (
            <div key={`${turn.speaker}-${turn.turnOrder}`} className="rounded-3xl border border-[var(--line)] bg-white/75 p-4">
              <div className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--ink-2)]">
                {turn.speaker}
              </div>
              <p className="mt-2 text-sm leading-7">{turn.text}</p>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
