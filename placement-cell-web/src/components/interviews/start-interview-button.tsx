"use client";

import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { LoadingScreen } from "@/components/ui/loading-screen";

type StartInterviewButtonProps = {
  roleId: string;
  label?: string;
  showLoadingModal?: boolean;
  loadingTitle?: string;
  loadingDescription?: string;
};

export function StartInterviewButton({
  roleId,
  label = "Start live interview",
  showLoadingModal = false,
  loadingTitle = "Preparing your interview",
  loadingDescription = "Setting up the LiveKit room, generating your token, and getting the voice agent ready.",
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
      setLoading(false);
    }
  };

  return (
    <div className="space-y-2">
      <Button onClick={startInterview} disabled={loading}>
        {loading && !showLoadingModal ? "Launching..." : label}
      </Button>
      {showLoadingModal && loading && typeof document !== "undefined"
        ? createPortal(
            <div className="fixed inset-0 z-[9999] overflow-y-auto bg-[var(--surface-1)]/92 backdrop-blur-md">
              <LoadingScreen
                badge="Loading"
                title={loadingTitle}
                description={loadingDescription}
              />
            </div>,
            document.body,
          )
        : null}
      {error ? <p className="text-xs text-[var(--danger)]">{error}</p> : null}
    </div>
  );
}
