"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BarVisualizer,
  ConnectionState,
  LiveKitRoom,
  RoomAudioRenderer,
  StartAudio,
  VoiceAssistantControlBar,
  useVoiceAssistant,
} from "@livekit/components-react";

type ConnectionPayload = {
  sessionId: string;
  roomName: string;
  serverUrl: string;
  participantToken: string;
  roleCode: string;
  roleTitle: string;
  engineVersion?: string;
  speechLocale?: string;
  supportsReviewFlags?: boolean;
};

type LiveInterviewRoomProps = {
  sessionId: string;
  roleCode: string;
  roleTitle: string;
  engineVersion?: string | null;
  speechLocale?: string | null;
};

function VoiceVisualizer() {
  const { state, audioTrack } = useVoiceAssistant();

  return (
    <div className="mx-auto flex max-w-xl flex-col items-center gap-6 rounded-[28px] border border-[var(--line)] bg-white/70 p-8">
      <div className="text-sm uppercase tracking-[0.18em] text-[var(--ink-2)]">
        Voice assistant state
      </div>
      <div className="text-2xl font-semibold capitalize text-[var(--ink-1)]">
        {state}
      </div>
      <BarVisualizer
        trackRef={audioTrack}
        state={state}
        className="h-24 w-full rounded-2xl bg-[var(--surface-1)] p-3"
        barCount={10}
      />
      <ConnectionState className="text-sm text-[var(--ink-2)]" />
    </div>
  );
}

export function LiveInterviewRoom({
  sessionId,
  roleCode,
  roleTitle,
  engineVersion,
  speechLocale,
}: LiveInterviewRoomProps) {
  const router = useRouter();
  const [connection, setConnection] = useState<ConnectionPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [serverCompletionMessage, setServerCompletionMessage] = useState<string | null>(null);
  const completionRefreshStartedRef = useRef(false);

  useEffect(() => {
    const stored = window.sessionStorage.getItem(`placement-livekit-${sessionId}`);
    if (stored) {
      setConnection(JSON.parse(stored) as ConnectionPayload);
      setLoading(false);
      return;
    }

    const hydrateConnection = async () => {
      try {
        const response = await fetch("/api/interviews/connection-details", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ sessionId }),
        });
        const payload = (await response.json()) as Record<string, unknown>;
        if (!response.ok) {
          throw new Error(
            typeof payload.error === "string"
              ? payload.error
              : "Unable to connect to interview",
          );
        }
        const nextConnection = payload as unknown as ConnectionPayload;
        window.sessionStorage.setItem(
          `placement-livekit-${sessionId}`,
          JSON.stringify(nextConnection),
        );
        setConnection(nextConnection);
      } catch (caughtError) {
        setError(
          caughtError instanceof Error ? caughtError.message : "Unexpected error",
        );
      } finally {
        setLoading(false);
      }
    };

    void hydrateConnection();
  }, [sessionId]);

  const handleDisconnected = async () => {
    if (completionRefreshStartedRef.current) {
      return;
    }
    await fetch(`/api/interviews/${sessionId}/status`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ status: "processing" }),
    });

    window.sessionStorage.removeItem(`placement-livekit-${sessionId}`);
    router.refresh();
  };

  useEffect(() => {
    if (!connection) {
      return;
    }

    const pollSessionStatus = async () => {
      try {
        const response = await fetch(`/api/interviews/${sessionId}/status`, {
          cache: "no-store",
        });
        if (!response.ok) {
          return;
        }

        const payload = (await response.json()) as {
          status?: string;
          reportId?: string | null;
          reviewReason?: string | null;
        };

        if (!payload.status || payload.status === "live") {
          return;
        }

        if (completionRefreshStartedRef.current) {
          return;
        }

        completionRefreshStartedRef.current = true;
        setServerCompletionMessage(
          payload.reviewReason ??
            "The interview session has finished. Redirecting to the report status screen.",
        );
        window.sessionStorage.removeItem(`placement-livekit-${sessionId}`);
        window.setTimeout(() => {
          router.refresh();
        }, 250);
      } catch (caughtError) {
        console.error("Interview status polling failed", caughtError);
      }
    };

    const timer = window.setInterval(() => {
      void pollSessionStatus();
    }, 4000);

    void pollSessionStatus();

    return () => {
      window.clearInterval(timer);
    };
  }, [connection, router, sessionId]);

  if (loading) {
    return <div className="text-sm text-[var(--ink-2)]">Connecting to interview room...</div>;
  }

  if (!connection || error) {
    return <div className="text-sm text-[var(--danger)]">{error ?? "Missing connection details."}</div>;
  }

  const isEnglishAssessment =
    roleCode === "english_assessment" ||
    connection.roleCode === "english_assessment";
  const engineLabel =
    connection.engineVersion ??
    engineVersion ??
    "legacy_livekit_openai";
  const speechLocaleLabel = connection.speechLocale ?? speechLocale;

  return (
    <div className="space-y-6">
      {serverCompletionMessage ? (
        <div className="rounded-[28px] border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
          {serverCompletionMessage}
        </div>
      ) : null}
      <LiveKitRoom
        token={connection.participantToken}
        serverUrl={connection.serverUrl}
        connect
        audio
        video={false}
        onDisconnected={() => {
          void handleDisconnected();
        }}
        onError={(caughtError) => {
          console.error("LiveKit room error", caughtError);
        }}
        className="space-y-6"
      >
        <div className="rounded-[28px] border border-[var(--line)] bg-white/70 p-6">
          <div className="text-sm uppercase tracking-[0.18em] text-[var(--ink-2)]">
            {isEnglishAssessment ? "English assessment" : "Live interview"}
          </div>
          <h2 className="mt-2 font-display text-3xl font-semibold">{roleTitle}</h2>
          <p className="mt-2 text-sm leading-6 text-[var(--ink-2)]">
            {isEnglishAssessment
              ? "Treat this as a moderated spoken-English exam. Speak naturally, answer in full, and expect focused follow-up questions over roughly 25 to 30 minutes."
              : "Speak naturally. When the session ends, this page will switch to the report status view automatically."}
          </p>
          <div className="mt-4 flex flex-wrap gap-2 text-xs text-[var(--ink-2)]">
            <span className="rounded-full border border-[var(--line)] px-3 py-1">
              Engine: {engineLabel}
            </span>
            {speechLocaleLabel ? (
              <span className="rounded-full border border-[var(--line)] px-3 py-1">
                Speech locale: {speechLocaleLabel}
              </span>
            ) : null}
            {connection.supportsReviewFlags ? (
              <span className="rounded-full border border-[var(--line)] px-3 py-1">
                Review-aware reporting enabled
              </span>
            ) : null}
          </div>
        </div>
        <StartAudio label="Enable room audio" />
        <VoiceVisualizer />
        <div className="rounded-[28px] border border-[var(--line)] bg-white/70 p-5">
          <VoiceAssistantControlBar />
        </div>
        <RoomAudioRenderer />
      </LiveKitRoom>
    </div>
  );
}
