"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

type InterviewStatusCardProps = {
  status: string;
  analysisStatus: string;
  scoringStatus?: string | null;
  reviewStatus?: string | null;
  reviewReason?: string | null;
  engineVersion?: string | null;
  speechLocale?: string | null;
  supportsReviewFlags?: boolean;
  reportId: string | null;
  roleCode: string;
  pollMs?: number;
};

function formatLabel(value: string | null | undefined) {
  if (!value) {
    return "Not available";
  }

  return value.replace(/_/g, " ");
}

export function InterviewStatusCard({
  status,
  analysisStatus,
  scoringStatus,
  reviewStatus,
  reviewReason,
  engineVersion,
  speechLocale,
  supportsReviewFlags,
  reportId,
  roleCode,
  pollMs = 5000,
}: InterviewStatusCardProps) {
  const router = useRouter();

  useEffect(() => {
    if (reportId || status === "failed") {
      return;
    }

    const timer = window.setInterval(() => {
      router.refresh();
    }, pollMs);

    return () => {
      window.clearInterval(timer);
    };
  }, [pollMs, reportId, router, status]);

  return (
    <Card className="p-6">
      <CardHeader>
        <CardTitle>Status: {status}</CardTitle>
        <CardDescription>
          Transcript status is {analysisStatus}
          {scoringStatus ? `, and scoring status is ${scoringStatus}` : ""}. This
          page refreshes automatically while the report pipeline finishes.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-2xl border border-[var(--line)] bg-white/75 p-4">
            <div className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--ink-2)]">
              Engine
            </div>
            <div className="mt-2 text-sm font-semibold text-[var(--ink-1)]">
              {formatLabel(engineVersion)}
            </div>
          </div>
          <div className="rounded-2xl border border-[var(--line)] bg-white/75 p-4">
            <div className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--ink-2)]">
              Speech locale
            </div>
            <div className="mt-2 text-sm font-semibold text-[var(--ink-1)]">
              {speechLocale ?? "Default"}
            </div>
          </div>
          <div className="rounded-2xl border border-[var(--line)] bg-white/75 p-4">
            <div className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--ink-2)]">
              Transcript
            </div>
            <div className="mt-2 text-sm font-semibold text-[var(--ink-1)]">
              {formatLabel(analysisStatus)}
            </div>
          </div>
          <div className="rounded-2xl border border-[var(--line)] bg-white/75 p-4">
            <div className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--ink-2)]">
              Review status
            </div>
            <div className="mt-2 text-sm font-semibold text-[var(--ink-1)]">
              {supportsReviewFlags ? formatLabel(reviewStatus) : "Legacy report"}
            </div>
          </div>
        </div>

        {supportsReviewFlags && reviewStatus && reviewStatus !== "clear" ? (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
            <p className="font-semibold">
              {reviewStatus === "needs_review"
                ? "Review required before trusting this score."
                : reviewStatus === "partial_evidence"
                  ? "This interview ended with partial evidence."
                  : "Review is still pending."}
            </p>
            {reviewReason ? <p className="mt-1">{reviewReason}</p> : null}
          </div>
        ) : null}

        {reportId ? (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2 text-xs text-[var(--ink-2)]">
              {engineVersion ? (
                <span className="rounded-full border border-[var(--line)] px-3 py-1">
                  Engine: {engineVersion}
                </span>
              ) : null}
              {reviewStatus ? (
                <span className="rounded-full border border-[var(--line)] px-3 py-1">
                  Review: {reviewStatus.replace(/_/g, " ")}
                </span>
              ) : null}
            </div>
            {reviewReason ? (
              <p className="text-sm text-[var(--ink-2)]">{reviewReason}</p>
            ) : null}
            <Link
              href={`/student/reports/${reportId}`}
              className="font-semibold text-[var(--brand)]"
            >
              Open completed report
            </Link>
          </div>
        ) : (
          <div className="space-y-2 text-sm text-[var(--ink-2)]">
            <p>
              This session is being finalized. Transcript evidence, rubric scoring,
              and review flags are still being generated.
            </p>
            {reviewStatus === "needs_review" && reviewReason ? (
              <p>Review note: {reviewReason}</p>
            ) : null}
            <p>
              {roleCode === "english_assessment"
                ? "We will keep refreshing until the assessment report and evidence are ready."
                : "We will keep refreshing until the interview report and evidence are ready."}
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
