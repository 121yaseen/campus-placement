import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PrintReportButton } from "@/components/reports/print-report-button";

type ReportTurn = {
  speaker: "agent" | "student" | "system";
  turnOrder: number;
  text: string;
};

type TranscriptSegment = {
  segmentId: string;
  speaker: "agent" | "student" | "system";
  turnOrder: number;
  segmentIndex: number;
  lexicalText: string;
  displayText: string;
  confidence: number | null;
  isLowConfidence: boolean;
  startOffsetSeconds: number | null;
  endOffsetSeconds: number | null;
};

type ScoreRun = {
  scoreRunId: string;
  status: string;
  primaryModel: string | null;
  secondaryModel: string | null;
  promptVersion: string | null;
  disagreementScore: number | null;
  needsReview: boolean;
  retrievedExemplarIds: string[];
  scorePayload: Record<string, unknown>;
};

type ScoreEvidence = {
  evidenceId: string;
  criterionKey: string;
  segmentId: string | null;
  excerptText: string;
  startOffsetSeconds: number | null;
  endOffsetSeconds: number | null;
  evidenceType: string;
};

type SafetyEvent = {
  safetyEventId: string;
  source: string;
  category: string;
  severity: string;
  resolutionAction: string | null;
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
  transcriptSegments?: TranscriptSegment[];
  scoreRun?: ScoreRun | null;
  scoreEvidence?: ScoreEvidence[];
  safetyEvents?: SafetyEvent[];
  reviewStatus?: string | null;
  reviewReason?: string | null;
  reportProvenance?: Record<string, unknown>;
  engineVersion?: string | null;
  speechLocale?: string | null;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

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

function humanizeKey(value: string) {
  return value.replace(/_/g, " ");
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return null;
}

function formatPercent(value: number | null | undefined) {
  const numericValue = asNumber(value);
  if (numericValue == null) {
    return "Pending";
  }

  return `${numericValue.toFixed(0)}%`;
}

function formatOffsetRange(start: number | null, end: number | null) {
  if (start == null && end == null) {
    return null;
  }

  if (start != null && end != null) {
    return `${start.toFixed(1)}s to ${end.toFixed(1)}s`;
  }

  return `${(start ?? end ?? 0).toFixed(1)}s`;
}

function getPronunciationDiagnostic(report: ReportData) {
  const scorePayload = report.scoreRun?.scorePayload ?? {};
  const measurements = asRecord(scorePayload.measurements);

  return (
    asRecord(report.reportJson.pronunciation_diagnostic) ??
    asRecord(report.reportJson.pronunciationDiagnostics) ??
    asRecord(measurements?.pronunciation) ??
    asRecord(scorePayload.pronunciation_diagnostic) ??
    asRecord(report.reportJson.diagnostic)
  );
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
  const pronunciationDiagnostic = getPronunciationDiagnostic(report);
  const provenance = report.reportProvenance ?? {};
  const transcriptSegments = report.transcriptSegments ?? [];
  const scoreEvidence = report.scoreEvidence ?? [];
  const safetyEvents = report.safetyEvents ?? [];
  const disagreementScore = asNumber(report.scoreRun?.disagreementScore);
  const reviewRequired =
    report.reviewStatus === "needs_review" ||
    report.reviewStatus === "partial_evidence" ||
    report.scoreRun?.needsReview;
  const legacyTranscriptOnly = transcriptSegments.length === 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap gap-2">
            <Badge>
              {isEnglishAssessment ? "English assessment report" : "Interview report"}
            </Badge>
            {report.reviewStatus ? (
              <Badge className="bg-transparent">
                Review {humanizeKey(report.reviewStatus)}
              </Badge>
            ) : null}
            {report.engineVersion ? (
              <Badge className="bg-transparent">{humanizeKey(report.engineVersion)}</Badge>
            ) : null}
            {report.speechLocale ? (
              <Badge className="bg-transparent">{report.speechLocale}</Badge>
            ) : null}
          </div>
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

      {reviewRequired ? (
        <Card className="border-amber-200 bg-amber-50 p-6">
          <CardHeader>
            <CardTitle>Review required</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm text-amber-950">
            <p>
              {report.reviewStatus === "partial_evidence"
                ? "This session ended before the system gathered enough evidence for a full-confidence report."
                : "This report has been flagged for review before the score should be treated as final."}
            </p>
            {report.reviewReason ? <p>{report.reviewReason}</p> : null}
            {disagreementScore != null ? (
              <p>
                Judge disagreement score:{" "}
                {disagreementScore.toFixed(1)}
              </p>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="p-6">
          <CardHeader>
            <CardTitle>Overall score</CardTitle>
          </CardHeader>
          <CardContent className="text-5xl font-semibold text-[var(--brand)]">
            {formatPercent(report.overallScore)}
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
                  <span className="capitalize">{humanizeKey(key)}</span>
                  <span className="font-semibold">{formatPercent(value)}</span>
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
        <Card className="p-6">
          <CardHeader>
            <CardTitle>Scoring pipeline</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="rounded-2xl border border-[var(--line)] bg-white/75 p-4">
              <div className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--ink-2)]">
                Score run
              </div>
              <div className="mt-2 font-semibold text-[var(--ink-1)]">
                {report.scoreRun ? humanizeKey(report.scoreRun.status) : "Legacy report"}
              </div>
            </div>
            <div className="rounded-2xl border border-[var(--line)] bg-white/75 p-4">
              <div className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--ink-2)]">
                Models
              </div>
              <div className="mt-2 text-[var(--ink-1)]">
                {report.scoreRun?.primaryModel ?? "Not recorded"}
              </div>
              <div className="text-[var(--ink-2)]">
                {report.scoreRun?.secondaryModel ?? "No secondary judge recorded"}
              </div>
            </div>
            <div className="rounded-2xl border border-[var(--line)] bg-white/75 p-4">
              <div className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--ink-2)]">
                Prompt version
              </div>
              <div className="mt-2 text-[var(--ink-1)]">
                {report.scoreRun?.promptVersion ?? "Not recorded"}
              </div>
            </div>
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

      {isEnglishAssessment && pronunciationDiagnostic ? (
        <Card className="p-6">
          <CardHeader>
            <CardTitle>Pronunciation diagnostics</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {Object.entries(pronunciationDiagnostic).map(([key, value]) => (
              <div key={key} className="rounded-2xl border border-[var(--line)] bg-white/75 p-4">
                <div className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--ink-2)]">
                  {humanizeKey(key)}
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

      {scoreEvidence.length > 0 ? (
        <Card className="p-6">
          <CardHeader>
            <CardTitle>Score evidence</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {scoreEvidence.map((item) => (
              <div key={item.evidenceId} className="rounded-3xl border border-[var(--line)] bg-white/75 p-4">
                <div className="flex flex-wrap items-center gap-2 text-xs uppercase tracking-[0.18em] text-[var(--ink-2)]">
                  <span>{humanizeKey(item.criterionKey)}</span>
                  <span>{humanizeKey(item.evidenceType)}</span>
                  {formatOffsetRange(item.startOffsetSeconds, item.endOffsetSeconds) ? (
                    <span>{formatOffsetRange(item.startOffsetSeconds, item.endOffsetSeconds)}</span>
                  ) : null}
                </div>
                <p className="mt-3 text-sm leading-7 text-[var(--ink-1)]">
                  {item.excerptText}
                </p>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : report.transcriptExcerpt ? (
        <Card className="p-6">
          <CardHeader>
            <CardTitle>Transcript excerpt</CardTitle>
          </CardHeader>
          <CardContent className="text-sm leading-7 text-[var(--ink-1)]">
            {report.transcriptExcerpt}
          </CardContent>
        </Card>
      ) : null}

      {Object.keys(provenance).length > 0 || report.scoreRun ? (
        <Card className="p-6">
          <CardHeader>
            <CardTitle>Scoring provenance</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-2xl border border-[var(--line)] bg-white/75 p-4">
              <div className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--ink-2)]">
                Engine
              </div>
              <div className="mt-2 text-sm font-semibold text-[var(--ink-1)]">
                {report.engineVersion ? humanizeKey(report.engineVersion) : "Not recorded"}
              </div>
            </div>
            <div className="rounded-2xl border border-[var(--line)] bg-white/75 p-4">
              <div className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--ink-2)]">
                Speech locale
              </div>
              <div className="mt-2 text-sm font-semibold text-[var(--ink-1)]">
                {report.speechLocale ?? "Not recorded"}
              </div>
            </div>
            <div className="rounded-2xl border border-[var(--line)] bg-white/75 p-4">
              <div className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--ink-2)]">
                Retrieved exemplars
              </div>
              <div className="mt-2 text-sm font-semibold text-[var(--ink-1)]">
                {report.scoreRun?.retrievedExemplarIds.length ?? 0}
              </div>
            </div>
            <div className="rounded-2xl border border-[var(--line)] bg-white/75 p-4">
              <div className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--ink-2)]">
                Safety events
              </div>
              <div className="mt-2 text-sm font-semibold text-[var(--ink-1)]">
                {safetyEvents.length}
              </div>
            </div>
            {Object.entries(provenance).map(([key, value]) => (
              <div key={key} className="rounded-2xl border border-[var(--line)] bg-white/75 p-4">
                <div className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--ink-2)]">
                  {humanizeKey(key)}
                </div>
                <div className="mt-2 text-sm text-[var(--ink-1)]">
                  {typeof value === "object" ? JSON.stringify(value) : String(value)}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {safetyEvents.length > 0 ? (
        <Card className="p-6">
          <CardHeader>
            <CardTitle>Safety events</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {safetyEvents.map((item) => (
              <div key={item.safetyEventId} className="rounded-3xl border border-[var(--line)] bg-white/75 p-4">
                <div className="flex flex-wrap gap-2 text-xs uppercase tracking-[0.18em] text-[var(--ink-2)]">
                  <span>{humanizeKey(item.source)}</span>
                  <span>{humanizeKey(item.category)}</span>
                  <span>{humanizeKey(item.severity)}</span>
                </div>
                {item.resolutionAction ? (
                  <p className="mt-2 text-sm text-[var(--ink-1)]">
                    {item.resolutionAction}
                  </p>
                ) : null}
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      <Card className="p-6">
        <CardHeader>
          <CardTitle>
            {legacyTranscriptOnly ? "Transcript turns" : "Transcript segments"}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {legacyTranscriptOnly
            ? report.turns.map((turn) => (
                <div key={`${turn.speaker}-${turn.turnOrder}`} className="rounded-3xl border border-[var(--line)] bg-white/75 p-4">
                  <div className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--ink-2)]">
                    {turn.speaker}
                  </div>
                  <p className="mt-2 text-sm leading-7">{turn.text}</p>
                </div>
              ))
            : transcriptSegments.map((segment) => (
                <div key={segment.segmentId} className="rounded-3xl border border-[var(--line)] bg-white/75 p-4">
                  <div className="flex flex-wrap items-center gap-2 text-xs uppercase tracking-[0.18em] text-[var(--ink-2)]">
                    <span>{segment.speaker}</span>
                    <span>turn {segment.turnOrder}</span>
                    <span>segment {segment.segmentIndex}</span>
                    {segment.confidence != null ? (
                      <span>confidence {segment.confidence.toFixed(2)}</span>
                    ) : null}
                    {segment.isLowConfidence ? <span>low confidence</span> : null}
                    {formatOffsetRange(segment.startOffsetSeconds, segment.endOffsetSeconds) ? (
                      <span>
                        {formatOffsetRange(
                          segment.startOffsetSeconds,
                          segment.endOffsetSeconds,
                        )}
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-3 text-sm leading-7 text-[var(--ink-1)]">
                    {segment.displayText || segment.lexicalText}
                  </p>
                </div>
              ))}
        </CardContent>
      </Card>
    </div>
  );
}
