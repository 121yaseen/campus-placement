"use client";

import {
  startTransition,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  FileText,
  RefreshCcw,
  ShieldCheck,
  Sparkles,
  Target,
  UploadCloud,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils/cn";
import {
  MAX_RESUME_FILE_SIZE_BYTES,
  MAX_RESUME_FILE_SIZE_LABEL,
} from "@/lib/resume-analyser/constants";
import {
  RESUME_SECTION_KEYS,
  type AnalysisResponsePayload,
  type ImprovementPriority,
  type ResumeFileType,
  type ResumeSectionKey,
  type SavedResumeAnalysis,
} from "@/lib/resume-analyser/types";

const SECTION_LABELS: Record<ResumeSectionKey, string> = {
  contactInfo: "Contact info",
  professionalSummary: "Professional summary",
  workExperience: "Work experience",
  education: "Education",
  skills: "Skills",
  formatting: "Formatting",
  achievements: "Achievements",
  keywords: "Keywords",
};

const PRIORITY_STYLES: Record<ImprovementPriority, string> = {
  Critical: "bg-rose-100 text-rose-700",
  High: "bg-orange-100 text-orange-700",
  Medium: "bg-amber-100 text-amber-700",
  Low: "bg-slate-100 text-slate-700",
};

const SCORE_STYLES = {
  strong: {
    badge: "bg-emerald-100 text-emerald-700",
    bar: "bg-emerald-500",
  },
  medium: {
    badge: "bg-amber-100 text-amber-700",
    bar: "bg-amber-500",
  },
  weak: {
    badge: "bg-orange-100 text-orange-700",
    bar: "bg-orange-500",
  },
  poor: {
    badge: "bg-rose-100 text-rose-700",
    bar: "bg-rose-500",
  },
};

function getScoreTone(score: number) {
  if (score >= 80) return SCORE_STYLES.strong;
  if (score >= 60) return SCORE_STYLES.medium;
  if (score >= 40) return SCORE_STYLES.weak;
  return SCORE_STYLES.poor;
}

function getFileExtension(name: string): ResumeFileType | null {
  const extension = name.split(".").pop()?.toLowerCase();
  return extension === "pdf" || extension === "docx" ? extension : null;
}

function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function validateResumeFile(file: File | null) {
  if (!file) {
    return "Please choose a resume file to analyse.";
  }

  const extension = getFileExtension(file.name);
  if (!extension) {
    return "Only PDF and DOCX files are accepted.";
  }

  if (file.size > MAX_RESUME_FILE_SIZE_BYTES) {
    return `File is too large. Max size is ${MAX_RESUME_FILE_SIZE_LABEL}.`;
  }

  return null;
}

function formatDate(value: string) {
  return new Date(value).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

async function parseJsonResponse(response: Response) {
  const body = await response.text();
  if (!body) {
    return null;
  }

  try {
    return JSON.parse(body) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function isAnalysisResponsePayload(
  value: unknown,
): value is AnalysisResponsePayload {
  if (!value || typeof value !== "object") {
    return false;
  }

  const payload = value as Record<string, unknown>;
  return Boolean(
    payload.saved === true &&
      typeof payload.id === "string" &&
      typeof payload.fileName === "string" &&
      typeof payload.fileType === "string",
  );
}

function CopyButton({
  value,
  copied,
  onCopy,
}: {
  value: string;
  copied: boolean;
  onCopy: (value: string) => void;
}) {
  return (
    <Button
      type="button"
      variant={copied ? "primary" : "secondary"}
      size="sm"
      onClick={() => onCopy(value)}
    >
      <Copy className="mr-2 h-4 w-4" />
      {copied ? "Copied" : "Copy"}
    </Button>
  );
}

function ScoreCard({
  title,
  subtitle,
  score,
}: {
  title: string;
  subtitle: string;
  score: number;
}) {
  const tone = getScoreTone(score);

  return (
    <Card className="p-5">
      <CardDescription>{title}</CardDescription>
      <CardTitle className="mt-2 text-3xl">{score}</CardTitle>
      <div className="mt-3 h-2 rounded-full bg-black/5">
        <div
          className={cn("h-full rounded-full", tone.bar)}
          style={{ width: `${score}%` }}
        />
      </div>
      <p className="mt-3 text-sm text-[var(--ink-2)]">{subtitle}</p>
    </Card>
  );
}

function HistoryList({
  analyses,
  activeId,
  onSelect,
}: {
  analyses: SavedResumeAnalysis[];
  activeId: string | null;
  onSelect: (analysis: SavedResumeAnalysis) => void;
}) {
  return (
    <Card className="p-6">
      <CardHeader>
        <CardTitle>Saved analyses</CardTitle>
        <CardDescription>
          Each new analysis is stored against the current student account.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {analyses.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-[var(--line)] bg-white/40 p-5 text-sm text-[var(--ink-2)]">
            No saved analyses yet. Upload a resume to start building history.
          </div>
        ) : (
          analyses.map((analysis) => {
            const tone = getScoreTone(analysis.overallScore);

            return (
              <button
                key={analysis.id}
                type="button"
                onClick={() => onSelect(analysis)}
                className={cn(
                  "w-full rounded-3xl border p-4 text-left transition",
                  activeId === analysis.id
                    ? "border-[var(--brand)] bg-white"
                    : "border-[var(--line)] bg-white/70 hover:bg-white",
                )}
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="truncate font-semibold">{analysis.fileName}</div>
                    <div className="mt-1 text-xs text-[var(--ink-2)]">
                      {analysis.fileType.toUpperCase()}
                      {analysis.hasJd ? " • with JD" : ""}
                      {analysis.targetRole ? ` • ${analysis.targetRole}` : ""}
                    </div>
                    <div className="mt-2 text-xs text-[var(--ink-2)]">
                      Saved on {formatDate(analysis.createdAt)}
                    </div>
                  </div>
                  <span
                    className={cn(
                      "rounded-full px-3 py-1 text-xs font-semibold",
                      tone.badge,
                    )}
                  >
                    {analysis.overallScore}%
                  </span>
                </div>
              </button>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}

export function ResumeAnalyserWorkspace({
  initialAnalyses,
}: {
  initialAnalyses: SavedResumeAnalysis[];
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [targetRole, setTargetRole] = useState("");
  const [jobDescription, setJobDescription] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [history, setHistory] = useState(initialAnalyses);
  const [analysis, setAnalysis] = useState<AnalysisResponsePayload | null>(
    initialAnalyses[0]
      ? {
          ...initialAnalyses[0],
          saved: true,
        }
      : null,
  );

  const result = analysis?.result ?? null;

  async function handleCopy(value: string, key: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey(null);
      }, 1500);
    } catch {
      setErrorMessage("Clipboard access failed. Copy manually instead.");
    }
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const nextFile = event.target.files?.[0] ?? null;
    setSelectedFile(nextFile);
    setErrorMessage(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);

    const fileError = validateResumeFile(selectedFile);
    if (fileError) {
      setErrorMessage(fileError);
      return;
    }

    if (!selectedFile) {
      return;
    }

    setIsSubmitting(true);

    try {
      const formData = new FormData();
      formData.append("resume", selectedFile);

      if (targetRole.trim()) {
        formData.append("targetRole", targetRole.trim());
      }

      if (jobDescription.trim()) {
        formData.append("jd", jobDescription.trim());
      }

      const response = await fetch("/api/resume/analyse", {
        method: "POST",
        body: formData,
      });

      const payload = await parseJsonResponse(response);

      if (!response.ok || !isAnalysisResponsePayload(payload)) {
        throw new Error(
          payload && "error" in payload && typeof payload.error === "string"
            ? payload.error
            : "Failed to analyse resume.",
        );
      }

      setAnalysis(payload);
      startTransition(() => {
        setHistory((current) => [
          payload,
          ...current.filter((item) => item.id !== payload.id),
        ]);
      });
    } catch (error) {
      if (
        error instanceof TypeError &&
        error.message.includes("Failed to fetch")
      ) {
        setErrorMessage(
          `The upload did not reach the server. Please retry with a PDF or DOCX under ${MAX_RESUME_FILE_SIZE_LABEL}.`,
        );
        return;
      }

      setErrorMessage(
        error instanceof Error ? error.message : "Failed to analyse resume.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <Badge>Resume workspace</Badge>
        <h1 className="mt-3 font-display text-4xl font-semibold">
          AI resume analyser
        </h1>
        <p className="mt-2 max-w-3xl text-sm leading-7 text-[var(--ink-2)]">
          Upload a PDF or DOCX resume, optionally add a target role and job
          description, and get ATS-focused feedback plus rewrite suggestions.
        </p>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.15fr_0.85fr]">
        <Card className="p-6">
          <CardHeader>
            <CardTitle>Upload a resume</CardTitle>
            <CardDescription>
              Supported formats: PDF and DOCX, up to {MAX_RESUME_FILE_SIZE_LABEL}.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form className="space-y-5" onSubmit={handleSubmit}>
              <label
                htmlFor="resume-file"
                className="flex cursor-pointer flex-col items-center justify-center rounded-[28px] border border-dashed border-[var(--line)] bg-white/55 px-6 py-10 text-center transition hover:bg-white/80"
              >
                <UploadCloud className="h-8 w-8 text-[var(--brand)]" />
                <div className="mt-4 font-semibold">Choose resume file</div>
                <div className="mt-2 text-sm text-[var(--ink-2)]">
                  Drag and drop is supported by the browser file picker, or tap
                  to browse.
                </div>
                <input
                  ref={fileInputRef}
                  id="resume-file"
                  type="file"
                  accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  className="sr-only"
                  onChange={handleFileChange}
                />
              </label>

              {selectedFile ? (
                <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-4">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 font-semibold">
                        <FileText className="h-4 w-4 text-[var(--brand)]" />
                        <span className="truncate">{selectedFile.name}</span>
                      </div>
                      <div className="mt-2 text-sm text-[var(--ink-2)]">
                        {getFileExtension(selectedFile.name)?.toUpperCase()} •{" "}
                        {formatFileSize(selectedFile.size)}
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setSelectedFile(null);
                        if (fileInputRef.current) {
                          fileInputRef.current.value = "";
                        }
                      }}
                    >
                      Clear
                    </Button>
                  </div>
                </div>
              ) : null}

              <div className="grid gap-4 lg:grid-cols-2">
                <div className="space-y-2">
                  <label
                    htmlFor="target-role"
                    className="text-sm font-semibold text-[var(--ink-1)]"
                  >
                    Target role
                  </label>
                  <Input
                    id="target-role"
                    placeholder="Frontend developer, analyst, SDE intern..."
                    value={targetRole}
                    onChange={(event) => setTargetRole(event.target.value)}
                  />
                </div>
                <div className="rounded-3xl border border-[var(--line)] bg-white/55 p-4 text-sm text-[var(--ink-2)]">
                  Add a job description when you want direct match-gap analysis
                  instead of generic feedback.
                </div>
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="job-description"
                  className="text-sm font-semibold text-[var(--ink-1)]"
                >
                  Job description
                </label>
                <textarea
                  id="job-description"
                  rows={8}
                  value={jobDescription}
                  onChange={(event) => setJobDescription(event.target.value)}
                  placeholder="Paste the internship or placement JD here if you want a targeted match analysis."
                  className="w-full rounded-[24px] border border-[var(--line)] bg-white/80 px-4 py-3 text-sm text-[var(--ink-1)] outline-none transition placeholder:text-[var(--ink-2)] focus:border-[var(--brand)] focus:bg-white"
                />
              </div>

              {errorMessage ? (
                <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                  {errorMessage}
                </div>
              ) : null}

              <div className="flex flex-wrap items-center gap-3">
                <Button type="submit" disabled={isSubmitting}>
                  {isSubmitting ? (
                    <>
                      <RefreshCcw className="mr-2 h-4 w-4 animate-spin" />
                      Analysing...
                    </>
                  ) : (
                    <>
                      <Sparkles className="mr-2 h-4 w-4" />
                      Analyse resume
                    </>
                  )}
                </Button>
                <span className="text-sm text-[var(--ink-2)]">
                  Most analyses finish in under a minute.
                </span>
              </div>
            </form>
          </CardContent>
        </Card>

        <HistoryList
          analyses={history}
          activeId={analysis?.id ?? null}
          onSelect={(savedAnalysis) =>
            setAnalysis({
              ...savedAnalysis,
              saved: true,
            })
          }
        />
      </div>

      {result ? (
        <>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <ScoreCard
              title="Overall score"
              subtitle={result.overallVerdict}
              score={result.overallScore}
            />
            <ScoreCard
              title="ATS score"
              subtitle={result.ats.passesATS ? "ATS-safe baseline" : "ATS fixes needed"}
              score={result.ats.score}
            />
            {result.jdMatch ? (
              <ScoreCard
                title="JD match"
                subtitle={result.jdMatch.matchVerdict}
                score={result.jdMatch.matchScore}
              />
            ) : (
              <Card className="p-5">
                <CardDescription>JD match</CardDescription>
                <CardTitle className="mt-2 text-2xl">Optional</CardTitle>
                <p className="mt-3 text-sm text-[var(--ink-2)]">
                  Add a job description next time to see requirement gaps.
                </p>
              </Card>
            )}
            <Card className="p-5">
              <CardDescription>Latest analysis</CardDescription>
              <CardTitle className="mt-2 text-xl">
                {analysis?.targetRole ?? "General review"}
              </CardTitle>
              <p className="mt-3 text-sm text-[var(--ink-2)]">
                Saved on {analysis ? formatDate(analysis.createdAt) : "just now"}
              </p>
            </Card>
          </div>

          <div className="grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">
            <Card className="p-6">
              <CardHeader>
                <CardTitle>Executive summary</CardTitle>
                <CardDescription>
                  High-signal feedback to act on first.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-5 text-sm leading-7 text-[var(--ink-1)]">
                  {result.summary}
                </div>

                <div className="space-y-3">
                  {result.topPriorityActions.map((action) => (
                    <div
                      key={`${action.rank}-${action.action}`}
                      className="rounded-3xl border border-[var(--line)] bg-white/75 p-4"
                    >
                      <div className="flex items-start gap-3">
                        <div className="rounded-full bg-[var(--brand)] px-3 py-1 text-xs font-semibold text-white">
                          #{action.rank}
                        </div>
                        <div className="min-w-0">
                          <div className="font-semibold">{action.action}</div>
                          <div className="mt-1 text-sm text-[var(--ink-2)]">
                            {action.expectedImpact}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card className="p-6">
              <CardHeader>
                <CardTitle>ATS findings</CardTitle>
                <CardDescription>
                  Parser issues, keyword gaps, and upload safety notes.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="flex items-start gap-3 rounded-3xl border border-[var(--line)] bg-white/75 p-4">
                  {result.ats.passesATS ? (
                    <ShieldCheck className="mt-0.5 h-5 w-5 text-emerald-600" />
                  ) : (
                    <AlertTriangle className="mt-0.5 h-5 w-5 text-amber-600" />
                  )}
                  <div>
                    <div className="font-semibold">
                      {result.ats.passesATS
                        ? "Likely ATS-safe baseline"
                        : "ATS cleanup recommended"}
                    </div>
                    <div className="mt-1 text-sm text-[var(--ink-2)]">
                      {result.ats.systemNote}
                    </div>
                  </div>
                </div>

                <div className="space-y-3">
                  {result.ats.issues.map((issue, index) => (
                    <div
                      key={`${issue.issue}-${index}`}
                      className="rounded-3xl border border-[var(--line)] bg-white/75 p-4"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="font-semibold">{issue.issue}</div>
                        <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
                          {issue.severity}
                        </span>
                      </div>
                      <div className="mt-2 text-sm text-[var(--ink-2)]">
                        Impact: {issue.impact}
                      </div>
                      <div className="mt-2 text-sm text-[var(--ink-1)]">
                        Fix: {issue.fix}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-4">
                    <div className="font-semibold">Present keywords</div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {result.ats.presentKeywords.map((keyword) => (
                        <span
                          key={keyword}
                          className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700"
                        >
                          {keyword}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-4">
                    <div className="font-semibold">Missing keywords</div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {result.ats.missingKeywords.map((keyword) => (
                        <span
                          key={keyword}
                          className="rounded-full bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-700"
                        >
                          {keyword}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                {result.ats.parsingRisks.length > 0 ? (
                  <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-4">
                    <div className="font-semibold">Parsing risks</div>
                    <ul className="mt-3 space-y-2 text-sm text-[var(--ink-2)]">
                      {result.ats.parsingRisks.map((risk) => (
                        <li key={risk}>• {risk}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </CardContent>
            </Card>
          </div>

          {result.jdMatch ? (
            <Card className="p-6">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Target className="h-5 w-5 text-[var(--brand)]" />
                  Job description match
                </CardTitle>
                <CardDescription>
                  Requirement gaps for the attached target role or JD.
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4 xl:grid-cols-3">
                <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-4">
                  <div className="text-sm text-[var(--ink-2)]">Recommendation</div>
                  <p className="mt-2 text-sm leading-7 text-[var(--ink-1)]">
                    {result.jdMatch.recommendation}
                  </p>
                </div>
                <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-4">
                  <div className="font-semibold">Matched requirements</div>
                  <ul className="mt-3 space-y-2 text-sm text-[var(--ink-2)]">
                    {result.jdMatch.matchedRequirements.map((requirement) => (
                      <li
                        key={requirement}
                        className="flex items-start gap-2 text-[var(--ink-1)]"
                      >
                        <CheckCircle2 className="mt-0.5 h-4 w-4 text-emerald-600" />
                        <span>{requirement}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-4">
                  <div className="font-semibold">Missing requirements</div>
                  <div className="mt-3 space-y-3">
                    {result.jdMatch.missingRequirements.map((requirement, index) => (
                      <div
                        key={`${requirement.requirement}-${index}`}
                        className="rounded-2xl bg-white/85 p-3"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="font-medium">{requirement.requirement}</div>
                          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
                            {requirement.priority}
                          </span>
                        </div>
                        <div className="mt-2 text-sm text-[var(--ink-2)]">
                          {requirement.suggestion}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </CardContent>
            </Card>
          ) : null}

          <Card className="p-6">
            <CardHeader>
              <CardTitle>Section-by-section review</CardTitle>
              <CardDescription>
                Expand each section for verdicts and rewrite guidance.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {RESUME_SECTION_KEYS.map((sectionKey) => {
                const section = result.sections[sectionKey];
                const tone = getScoreTone(section.score);

                return (
                  <details
                    key={sectionKey}
                    open={sectionKey === "professionalSummary"}
                    className="rounded-3xl border border-[var(--line)] bg-white/75 p-4"
                  >
                    <summary className="cursor-pointer list-none">
                      <div className="flex items-center justify-between gap-4">
                        <div>
                          <div className="font-semibold">
                            {SECTION_LABELS[sectionKey]}
                          </div>
                          <div className="mt-1 text-sm text-[var(--ink-2)]">
                            {section.feedback}
                          </div>
                        </div>
                        <div className="text-right">
                          <div
                            className={cn(
                              "rounded-full px-3 py-1 text-xs font-semibold",
                              tone.badge,
                            )}
                          >
                            {section.verdict}
                          </div>
                          <div className="mt-2 text-sm font-semibold">
                            {section.score}%
                          </div>
                        </div>
                      </div>
                    </summary>
                    <div className="mt-4 space-y-3 border-t border-[var(--line)] pt-4">
                      {section.improvements.length === 0 ? (
                        <div className="text-sm text-[var(--ink-2)]">
                          No major fixes called out for this section.
                        </div>
                      ) : (
                        section.improvements.map((improvement, index) => (
                          <div
                            key={`${sectionKey}-${index}-${improvement.issue}`}
                            className="rounded-2xl bg-white/85 p-4"
                          >
                            <div className="flex items-center justify-between gap-3">
                              <div className="font-semibold">{improvement.issue}</div>
                              <span
                                className={cn(
                                  "rounded-full px-3 py-1 text-xs font-semibold",
                                  PRIORITY_STYLES[improvement.priority],
                                )}
                              >
                                {improvement.priority}
                              </span>
                            </div>
                            <p className="mt-2 text-sm text-[var(--ink-2)]">
                              {improvement.why}
                            </p>
                            <p className="mt-2 text-sm text-[var(--ink-1)]">
                              Fix: {improvement.fix}
                            </p>
                            {improvement.example ? (
                              <p className="mt-2 text-sm text-[var(--ink-2)]">
                                Example: {improvement.example}
                              </p>
                            ) : null}
                          </div>
                        ))
                      )}
                    </div>
                  </details>
                );
              })}
            </CardContent>
          </Card>

          <div className="grid gap-6 xl:grid-cols-3">
            <Card className="p-6">
              <CardHeader>
                <CardTitle>Rewrite: Summary</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-4 text-sm leading-7">
                  {result.rewrittenSections.professionalSummary}
                </div>
                <CopyButton
                  value={result.rewrittenSections.professionalSummary}
                  copied={copiedKey === "summary"}
                  onCopy={(value) => handleCopy(value, "summary")}
                />
              </CardContent>
            </Card>

            <Card className="p-6">
              <CardHeader>
                <CardTitle>Rewrite: Experience bullets</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-4 text-sm leading-7">
                  {result.rewrittenSections.workExperienceBullets}
                </div>
                <CopyButton
                  value={result.rewrittenSections.workExperienceBullets}
                  copied={copiedKey === "experience"}
                  onCopy={(value) => handleCopy(value, "experience")}
                />
              </CardContent>
            </Card>

            <Card className="p-6">
              <CardHeader>
                <CardTitle>Rewrite: Skills section</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-4 text-sm leading-7">
                  {result.rewrittenSections.skillsSection}
                </div>
                <CopyButton
                  value={result.rewrittenSections.skillsSection}
                  copied={copiedKey === "skills"}
                  onCopy={(value) => handleCopy(value, "skills")}
                />
              </CardContent>
            </Card>
          </div>

          {result.detailedChecks ? (
            <Card className="p-6">
              <CardHeader>
                <CardTitle>Detailed checks</CardTitle>
                <CardDescription>
                  Resume hygiene signals the placement team can improve over time.
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4 xl:grid-cols-[0.9fr_1.1fr]">
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-2">
                  <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-4">
                    <div className="text-sm text-[var(--ink-2)]">Word count</div>
                    <div className="mt-2 text-2xl font-semibold">
                      {result.detailedChecks.wordCount}
                    </div>
                  </div>
                  <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-4">
                    <div className="text-sm text-[var(--ink-2)]">Estimated pages</div>
                    <div className="mt-2 text-2xl font-semibold">
                      {result.detailedChecks.estimatedPages}
                    </div>
                  </div>
                  <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-4">
                    <div className="text-sm text-[var(--ink-2)]">Bullet count</div>
                    <div className="mt-2 text-2xl font-semibold">
                      {result.detailedChecks.bulletCount}
                    </div>
                  </div>
                  <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-4">
                    <div className="text-sm text-[var(--ink-2)]">
                      Quantified bullets
                    </div>
                    <div className="mt-2 text-2xl font-semibold">
                      {result.detailedChecks.quantifiedBulletsPercent}%
                    </div>
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-4">
                    <div className="font-semibold">Consistency and readability</div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {[
                        `Readability: ${result.detailedChecks.readabilityLevel}`,
                        `Tense: ${result.detailedChecks.tenseConsistency}`,
                        `Dates: ${result.detailedChecks.dateFormatConsistency}`,
                        `Bullet length: ${result.detailedChecks.bulletLengthConsistency}`,
                      ].map((item) => (
                        <span
                          key={item}
                          className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700"
                        >
                          {item}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="grid gap-4 md:grid-cols-2">
                    <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-4">
                      <div className="font-semibold">Detected links and contact</div>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {[
                          result.detailedChecks.hasEmail && "Email present",
                          result.detailedChecks.hasPhoneNumber && "Phone present",
                          result.detailedChecks.hasLinkedIn && "LinkedIn found",
                          result.detailedChecks.hasPortfolio && "Portfolio found",
                        ]
                          .filter((item): item is string => Boolean(item))
                          .map((item) => (
                            <span
                              key={item}
                              className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700"
                            >
                              {item}
                            </span>
                          ))}
                      </div>
                    </div>
                    <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-4">
                      <div className="font-semibold">Weak verbs</div>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {result.detailedChecks.weakVerbsFound.length > 0 ? (
                          result.detailedChecks.weakVerbsFound.map((item) => (
                            <span
                              key={item}
                              className="rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-700"
                            >
                              {item}
                            </span>
                          ))
                        ) : (
                          <span className="text-sm text-[var(--ink-2)]">
                            None flagged.
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-4">
                    <div className="font-semibold">Filler phrases</div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {result.detailedChecks.fillerPhrasesFound.length > 0 ? (
                        result.detailedChecks.fillerPhrasesFound.map((item) => (
                          <span
                            key={item}
                            className="rounded-full bg-orange-50 px-3 py-1 text-xs font-semibold text-orange-700"
                          >
                            {item}
                          </span>
                        ))
                      ) : (
                        <span className="text-sm text-[var(--ink-2)]">
                          None flagged.
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          ) : null}
        </>
      ) : (
        <Card className="p-8">
          <CardContent className="flex flex-col items-center justify-center text-center">
            <Sparkles className="h-10 w-10 text-[var(--brand)]" />
            <div className="mt-4 font-display text-2xl font-semibold">
              No analysis loaded yet
            </div>
            <p className="mt-3 max-w-2xl text-sm leading-7 text-[var(--ink-2)]">
              Upload a resume to see ATS issues, section scores, JD gaps, and
              rewrite suggestions. Your recent analyses will remain available in
              the right column.
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
