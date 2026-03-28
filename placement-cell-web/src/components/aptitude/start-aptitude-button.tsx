"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";

type StartAptitudeButtonProps = {
  testId: string;
};

export function StartAptitudeButton({ testId }: StartAptitudeButtonProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const startAttempt = async () => {
    try {
      setLoading(true);
      setError(null);

      const response = await fetch("/api/aptitude/attempts", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ testId }),
      });

      const payload = (await response.json()) as {
        attemptId?: string;
        error?: string;
      };

      if (!response.ok || !payload.attemptId) {
        throw new Error(payload.error ?? "Unable to start test");
      }

      router.push(`/student/aptitude/attempt/${payload.attemptId}`);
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
      <Button onClick={startAttempt} disabled={loading}>
        {loading ? "Starting..." : "Start attempt"}
      </Button>
      {error ? <p className="text-xs text-[var(--danger)]">{error}</p> : null}
    </div>
  );
}
