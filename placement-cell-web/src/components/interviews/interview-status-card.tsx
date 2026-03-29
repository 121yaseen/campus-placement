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
  reportId: string | null;
  roleCode: string;
  pollMs?: number;
};

export function InterviewStatusCard({
  status,
  analysisStatus,
  reportId,
  roleCode,
  pollMs = 5000,
}: InterviewStatusCardProps) {
  const router = useRouter();

  useEffect(() => {
    if (reportId || status === "completed" || status === "failed") {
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
          Analysis status is {analysisStatus}. This page refreshes automatically
          while the analysis finishes.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {reportId ? (
          <Link
            href={`/student/reports/${reportId}`}
            className="font-semibold text-[var(--brand)]"
          >
            Open completed report
          </Link>
        ) : (
          <div className="space-y-2 text-sm text-[var(--ink-2)]">
            <p>
              This session is currently being finalized. Transcript and rubric
              scoring are not ready yet.
            </p>
            <p>
              {roleCode === "english_assessment"
                ? "We will refresh this screen automatically until the assessment report is ready."
                : "We will refresh this screen automatically until the interview report is ready."}
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
