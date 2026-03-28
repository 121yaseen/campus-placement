"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";

type StartInterviewButtonProps = {
  roleId: string;
  label?: string;
};

export function StartInterviewButton({
  roleId,
  label = "Start live interview",
}: StartInterviewButtonProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const startInterview = async () => {
    try {
      setLoading(true);
      setError(null);

      const response = await fetch("/api/interviews/connection-details", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ roleId }),
      });
      const payload = (await response.json()) as Record<string, unknown>;

      if (!response.ok || typeof payload.sessionId !== "string") {
        throw new Error(
          typeof payload.error === "string"
            ? payload.error
            : "Unable to start interview",
        );
      }

      window.sessionStorage.setItem(
        `placement-livekit-${payload.sessionId}`,
        JSON.stringify(payload),
      );
      router.push(`/student/interviews/${payload.sessionId}`);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error ? caughtError.message : "Unexpected error",
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-2">
      <Button onClick={startInterview} disabled={loading}>
        {loading ? "Launching..." : label}
      </Button>
      {error ? <p className="text-xs text-[var(--danger)]">{error}</p> : null}
    </div>
  );
}
