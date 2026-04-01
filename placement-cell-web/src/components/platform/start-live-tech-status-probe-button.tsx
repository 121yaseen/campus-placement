"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";

type LiveTechStatusProbeConnectionPayload = {
  probeId: string;
  roomName: string;
  serverUrl: string;
  participantToken: string;
  participantIdentity: string;
  expectedPhrase: string;
};

type StartLiveTechStatusProbeButtonProps = {
  label?: string;
};

function getProbeStorageKey(probeId: string) {
  return `placement-tech-status-live-probe-${probeId}`;
}

export function StartLiveTechStatusProbeButton({
  label = "Start live probe",
}: StartLiveTechStatusProbeButtonProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const startProbe = async () => {
    try {
      setLoading(true);
      setError(null);

      const response = await fetch("/api/platform/tech-status/live-probes", {
        method: "POST",
      });
      const payload =
        (await response.json()) as Partial<LiveTechStatusProbeConnectionPayload> & {
          error?: string;
        };

      if (
        !response.ok ||
        typeof payload.probeId !== "string" ||
        typeof payload.participantToken !== "string"
      ) {
        throw new Error(payload.error ?? "Unable to start live tech probe");
      }

      window.sessionStorage.setItem(
        getProbeStorageKey(payload.probeId),
        JSON.stringify(payload),
      );
      router.push(`/platform/tech-status/live-probe/${payload.probeId}`);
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
      <Button onClick={startProbe} disabled={loading} className="w-full">
        {loading ? "Launching live probe..." : label}
      </Button>
      {error ? <p className="text-xs text-[var(--danger)]">{error}</p> : null}
    </div>
  );
}
