"use client";

import { useEffect, useState } from "react";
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
};

type LiveInterviewRoomProps = {
  sessionId: string;
  roleCode: string;
  roleTitle: string;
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
}: LiveInterviewRoomProps) {
  const router = useRouter();
  const [connection, setConnection] = useState<ConnectionPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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

  if (loading) {
    return <div className="text-sm text-[var(--ink-2)]">Connecting to interview room...</div>;
  }

  if (!connection || error) {
    return <div className="text-sm text-[var(--danger)]">{error ?? "Missing connection details."}</div>;
  }

  const isEnglishAssessment =
    roleCode === "english_assessment" ||
    connection.roleCode === "english_assessment";

  return (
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
            : "Speak naturally. When you leave the room, the session moves into processing and the report page will update automatically."}
        </p>
      </div>
      <StartAudio label="Enable room audio" />
      <VoiceVisualizer />
      <div className="rounded-[28px] border border-[var(--line)] bg-white/70 p-5">
        <VoiceAssistantControlBar />
      </div>
      <RoomAudioRenderer />
    </LiveKitRoom>
  );
}
