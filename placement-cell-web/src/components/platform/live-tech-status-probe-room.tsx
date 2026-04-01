"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BarVisualizer,
  ConnectionState,
  LiveKitRoom,
  RoomAudioRenderer,
  StartAudio,
  useAudioPlayback,
  useConnectionState,
  useRoomContext,
  useVoiceAssistant,
} from "@livekit/components-react";
import {
  ConnectionState as LiveKitConnectionState,
  LocalAudioTrack,
  RemoteAudioTrack,
  RoomEvent,
  Track,
  createAudioAnalyser,
} from "livekit-client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

type LiveTechStatusProbeConnectionPayload = {
  probeId: string;
  roomName: string;
  serverUrl: string;
  participantToken: string;
  participantIdentity: string;
  expectedPhrase: string;
};

type LiveTechStatusProbeDetails = {
  probeId: string;
  status: string;
  expectedPhrase: string | null;
  transcriptExcerpt: string | null;
  turnDetectionDelayMs: number | null;
  sttDelayMs: number | null;
  llmStartDelayMs: number | null;
  ttsFirstByteDelayMs: number | null;
  serverTotalDelayMs: number | null;
  clientTurnToFirstAudioMs: number | null;
  localRoundTripTimeMs: number | null;
  receiverJitterMs: number | null;
  receiverPacketsLost: number | null;
  receiverConcealedSamples: number | null;
  errorMessage: string | null;
  createdAt: string;
  completedAt: string | null;
};

type LiveTechStatusProbePatchBody = {
  status?: "connected" | "measuring" | "abandoned";
  connectedAt?: string | null;
  audioEnabledAt?: string | null;
  clientTurnStartedAt?: string | null;
  clientTurnEndedAt?: string | null;
  clientFirstAgentAudioAt?: string | null;
  clientTurnToFirstAudioSeconds?: number | null;
  localRoundTripTimeSeconds?: number | null;
  receiverJitterSeconds?: number | null;
  receiverPacketsLost?: number | null;
  receiverConcealedSamples?: number | null;
  probeMeta?: Record<string, unknown>;
  errorMessage?: string | null;
};

type MeasurementPhase =
  | "idle"
  | "armed"
  | "capturing"
  | "awaiting_reply_audio"
  | "captured";

const LOCAL_START_THRESHOLD = 0.08;
const LOCAL_ACTIVE_THRESHOLD = 0.04;
const REMOTE_START_THRESHOLD = 0.05;
const ACTIVE_STREAK_REQUIRED = 3;
const SILENCE_GRACE_MS = 650;
const MIN_SPEECH_MS = 500;

function getProbeStorageKey(probeId: string) {
  return `placement-tech-status-live-probe-${probeId}`;
}

function isClosedStatus(status: string | null | undefined) {
  return status === "completed" || status === "failed" || status === "abandoned";
}

function formatLatency(value: number | null | undefined) {
  if (value == null || !Number.isFinite(value)) {
    return "Unavailable";
  }

  if (value >= 1_000) {
    return `${(value / 1_000).toFixed(value >= 10_000 ? 1 : 2)} s`;
  }

  return `${Math.round(value)} ms`;
}

function formatOptionalNumber(value: number | null | undefined) {
  if (value == null || !Number.isFinite(value)) {
    return "Unavailable";
  }

  return value.toLocaleString();
}

async function fetchProbe(
  probeId: string,
): Promise<LiveTechStatusProbeDetails> {
  const response = await fetch(`/api/platform/tech-status/live-probes/${probeId}`, {
    cache: "no-store",
  });
  const payload = (await response.json()) as LiveTechStatusProbeDetails & {
    error?: string;
  };

  if (!response.ok || typeof payload.probeId !== "string") {
    throw new Error(payload.error ?? "Unable to load live tech probe");
  }

  return payload;
}

function LiveProbeSummary({ probe }: { probe: LiveTechStatusProbeDetails }) {
  const isSuccessful = probe.status === "completed";

  return (
    <Card className="p-6">
      <CardHeader>
        <CardTitle>
          {isSuccessful ? "Latest live probe result" : "Live probe ended"}
        </CardTitle>
        <CardDescription>
          {new Date(probe.createdAt).toLocaleString()} • status {probe.status}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {isSuccessful ? (
          <>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-4">
                <div className="text-sm uppercase tracking-[0.14em] text-[var(--ink-2)]">
                  User-perceived latency
                </div>
                <div className="mt-2 text-3xl font-semibold text-[var(--ink-1)]">
                  {formatLatency(probe.clientTurnToFirstAudioMs)}
                </div>
                <div className="mt-2 text-sm text-[var(--ink-2)]">
                  End of local speech to first audible agent audio on this browser.
                </div>
              </div>
              <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-4">
                <div className="text-sm uppercase tracking-[0.14em] text-[var(--ink-2)]">
                  Server pipeline
                </div>
                <div className="mt-2 text-3xl font-semibold text-[var(--ink-1)]">
                  {formatLatency(probe.serverTotalDelayMs)}
                </div>
                <div className="mt-2 text-sm text-[var(--ink-2)]">
                  Turn detection + STT finalization + LLM start + TTS first byte.
                </div>
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
              <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-4 text-sm">
                <div className="text-[var(--ink-2)]">Turn detection</div>
                <div className="mt-2 font-semibold text-[var(--ink-1)]">
                  {formatLatency(probe.turnDetectionDelayMs)}
                </div>
              </div>
              <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-4 text-sm">
                <div className="text-[var(--ink-2)]">STT finalization</div>
                <div className="mt-2 font-semibold text-[var(--ink-1)]">
                  {formatLatency(probe.sttDelayMs)}
                </div>
              </div>
              <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-4 text-sm">
                <div className="text-[var(--ink-2)]">LLM start</div>
                <div className="mt-2 font-semibold text-[var(--ink-1)]">
                  {formatLatency(probe.llmStartDelayMs)}
                </div>
              </div>
              <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-4 text-sm">
                <div className="text-[var(--ink-2)]">TTS first byte</div>
                <div className="mt-2 font-semibold text-[var(--ink-1)]">
                  {formatLatency(probe.ttsFirstByteDelayMs)}
                </div>
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-3">
              <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-4 text-sm">
                <div className="text-[var(--ink-2)]">Sender RTT</div>
                <div className="mt-2 font-semibold text-[var(--ink-1)]">
                  {formatLatency(probe.localRoundTripTimeMs)}
                </div>
              </div>
              <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-4 text-sm">
                <div className="text-[var(--ink-2)]">Receiver jitter</div>
                <div className="mt-2 font-semibold text-[var(--ink-1)]">
                  {formatLatency(probe.receiverJitterMs)}
                </div>
              </div>
              <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-4 text-sm">
                <div className="text-[var(--ink-2)]">Packets lost / concealed samples</div>
                <div className="mt-2 font-semibold text-[var(--ink-1)]">
                  {formatOptionalNumber(probe.receiverPacketsLost)} /{" "}
                  {formatOptionalNumber(probe.receiverConcealedSamples)}
                </div>
              </div>
            </div>

            {probe.transcriptExcerpt ? (
              <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-4 text-sm text-[var(--ink-2)]">
                <div className="mb-2 font-semibold text-[var(--ink-1)]">
                  Final transcript excerpt
                </div>
                {probe.transcriptExcerpt}
              </div>
            ) : null}
          </>
        ) : (
          <div className="rounded-3xl border border-rose-200 bg-rose-50/80 p-4 text-sm text-rose-700">
            {probe.errorMessage ?? "The live probe ended before a complete measurement was captured."}
          </div>
        )}

        <div className="flex flex-wrap gap-3">
          <Link
            href="/platform/tech-status"
            className="inline-flex h-11 items-center justify-center rounded-full border border-[var(--line)] bg-white/80 px-4 text-sm font-semibold text-[var(--ink-1)] transition hover:bg-white"
          >
            Back to tech status
          </Link>
          <Link
            href="/platform/tech-status"
            className="inline-flex h-11 items-center justify-center rounded-full border border-transparent bg-[var(--brand)] px-4 text-sm font-semibold text-white transition hover:bg-[var(--brand-strong)]"
          >
            Start another probe
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}

function LiveProbeSession({
  probeId,
  expectedPrompt,
  probeStatus,
  refreshProbe,
}: {
  probeId: string;
  expectedPrompt: string | null;
  probeStatus: string | null;
  refreshProbe: () => Promise<void>;
}) {
  const room = useRoomContext();
  const { canPlayAudio } = useAudioPlayback(room);
  const connectionState = useConnectionState(room);
  const { state: assistantState, audioTrack } = useVoiceAssistant();

  const [measurementPhase, setMeasurementPhase] =
    useState<MeasurementPhase>("idle");
  const [measurementError, setMeasurementError] = useState<string | null>(null);
  const [localLevel, setLocalLevel] = useState(0);
  const [remoteLevel, setRemoteLevel] = useState(0);
  const [isLeaving, setIsLeaving] = useState(false);
  const [localMicTrack, setLocalMicTrack] = useState<LocalAudioTrack | null>(null);

  const connectedAtSentRef = useRef(false);
  const audioEnabledSentRef = useRef(false);
  const clientTurnStartedAtRef = useRef<Date | null>(null);
  const clientTurnEndedAtRef = useRef<Date | null>(null);
  const lastLocalActiveAtRef = useRef<number | null>(null);
  const localActiveStreakRef = useRef(0);
  const remoteActiveStreakRef = useRef(0);
  const clientCaptureCompletedRef = useRef(false);

  const remoteAssistantTrack = useMemo(() => {
    if (
      audioTrack &&
      typeof audioTrack === "object" &&
      "publication" in audioTrack &&
      audioTrack.publication?.track?.kind === Track.Kind.Audio
    ) {
      return audioTrack.publication.track as RemoteAudioTrack;
    }

    return null;
  }, [audioTrack]);

  const patchProbe = useCallback(
    async (
      body: LiveTechStatusProbePatchBody,
      options?: { keepalive?: boolean },
    ) => {
      const response = await fetch(`/api/platform/tech-status/live-probes/${probeId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
        keepalive: options?.keepalive ?? false,
      });

      if (!response.ok) {
        const payload = (await response.json()) as { error?: string };
        throw new Error(payload.error ?? "Unable to update live tech probe");
      }
    },
    [probeId],
  );

  useEffect(() => {
    const syncLocalTrack = () => {
      const publication = room.localParticipant.getTrackPublication(
        Track.Source.Microphone,
      );
      const track = publication?.track;
      if (track?.kind === Track.Kind.Audio) {
        setLocalMicTrack(track as LocalAudioTrack);
        return;
      }

      setLocalMicTrack(null);
    };

    syncLocalTrack();
    room.on(RoomEvent.LocalTrackPublished, syncLocalTrack);
    room.on(RoomEvent.LocalTrackUnpublished, syncLocalTrack);

    return () => {
      room.off(RoomEvent.LocalTrackPublished, syncLocalTrack);
      room.off(RoomEvent.LocalTrackUnpublished, syncLocalTrack);
    };
  }, [room]);

  useEffect(() => {
    if (
      connectionState !== LiveKitConnectionState.Connected ||
      connectedAtSentRef.current
    ) {
      return;
    }

    connectedAtSentRef.current = true;
    void patchProbe({
      status: "connected",
      connectedAt: new Date().toISOString(),
    }).catch((error) => {
      console.error("Failed to persist live probe connection time", error);
    });
  }, [connectionState, patchProbe]);

  useEffect(() => {
    if (!canPlayAudio || audioEnabledSentRef.current) {
      return;
    }

    audioEnabledSentRef.current = true;
    void patchProbe({
      audioEnabledAt: new Date().toISOString(),
    }).catch((error) => {
      console.error("Failed to persist live probe audio state", error);
    });
  }, [canPlayAudio, patchProbe]);

  useEffect(() => {
    if (!localMicTrack) {
      setLocalLevel(0);
      return;
    }

    const { analyser, cleanup } = createAudioAnalyser(localMicTrack, {
      cloneTrack: true,
      fftSize: 512,
      smoothingTimeConstant: 0.2,
    });
    const frequencyData = new Uint8Array(analyser.frequencyBinCount);

    const intervalId = window.setInterval(() => {
      analyser.getByteFrequencyData(frequencyData);
      const average =
        frequencyData.reduce((sum, value) => sum + value, 0) /
        Math.max(frequencyData.length, 1);
      const normalized = average / 255;
      setLocalLevel(normalized);

      if (
        measurementPhase !== "armed" &&
        measurementPhase !== "capturing"
      ) {
        return;
      }

      const now = Date.now();
      if (measurementPhase === "armed") {
        if (normalized >= LOCAL_START_THRESHOLD) {
          localActiveStreakRef.current += 1;
        } else {
          localActiveStreakRef.current = 0;
        }

        if (localActiveStreakRef.current >= ACTIVE_STREAK_REQUIRED) {
          const startedAt = new Date();
          clientTurnStartedAtRef.current = startedAt;
          clientTurnEndedAtRef.current = null;
          lastLocalActiveAtRef.current = now;
          setMeasurementPhase("capturing");
          void patchProbe({
            status: "measuring",
            clientTurnStartedAt: startedAt.toISOString(),
          }).catch((error) => {
            console.error("Failed to persist live probe speech start", error);
          });
        }

        return;
      }

      if (normalized >= LOCAL_ACTIVE_THRESHOLD) {
        lastLocalActiveAtRef.current = now;
        return;
      }

      const startedAt = clientTurnStartedAtRef.current;
      const lastActiveAt = lastLocalActiveAtRef.current;
      if (!startedAt || lastActiveAt == null) {
        return;
      }

      if (
        now - startedAt.getTime() >= MIN_SPEECH_MS &&
        now - lastActiveAt >= SILENCE_GRACE_MS
      ) {
        const endedAt = new Date(lastActiveAt);
        clientTurnEndedAtRef.current = endedAt;
        lastLocalActiveAtRef.current = null;
        setMeasurementPhase("awaiting_reply_audio");
        void patchProbe({
          status: "measuring",
          clientTurnEndedAt: endedAt.toISOString(),
        }).catch((error) => {
          console.error("Failed to persist live probe speech end", error);
        });
      }
    }, 50);

    return () => {
      cleanup();
      window.clearInterval(intervalId);
    };
  }, [localMicTrack, measurementPhase, patchProbe]);

  useEffect(() => {
    if (!remoteAssistantTrack) {
      setRemoteLevel(0);
      return;
    }

    const { analyser, cleanup } = createAudioAnalyser(remoteAssistantTrack, {
      cloneTrack: true,
      fftSize: 512,
      smoothingTimeConstant: 0.15,
    });
    const frequencyData = new Uint8Array(analyser.frequencyBinCount);

    const intervalId = window.setInterval(() => {
      analyser.getByteFrequencyData(frequencyData);
      const average =
        frequencyData.reduce((sum, value) => sum + value, 0) /
        Math.max(frequencyData.length, 1);
      const normalized = average / 255;
      setRemoteLevel(normalized);

      if (
        measurementPhase !== "awaiting_reply_audio" ||
        clientCaptureCompletedRef.current ||
        !canPlayAudio
      ) {
        return;
      }

      if (normalized >= REMOTE_START_THRESHOLD) {
        remoteActiveStreakRef.current += 1;
      } else {
        remoteActiveStreakRef.current = 0;
      }

      if (remoteActiveStreakRef.current < ACTIVE_STREAK_REQUIRED) {
        return;
      }

      const turnEndedAt = clientTurnEndedAtRef.current;
      if (!turnEndedAt) {
        return;
      }

      clientCaptureCompletedRef.current = true;
      const firstAgentAudioAt = new Date();
      const clientTurnToFirstAudioSeconds =
        (firstAgentAudioAt.getTime() - turnEndedAt.getTime()) / 1_000;

      void (async () => {
        try {
          const [senderStats, receiverStats] = await Promise.all([
            localMicTrack?.getSenderStats(),
            remoteAssistantTrack.getReceiverStats(),
          ]);

          await patchProbe({
            clientFirstAgentAudioAt: firstAgentAudioAt.toISOString(),
            clientTurnToFirstAudioSeconds,
            localRoundTripTimeSeconds: senderStats?.roundTripTime ?? null,
            receiverJitterSeconds: receiverStats?.jitter ?? null,
            receiverPacketsLost: receiverStats?.packetsLost ?? null,
            receiverConcealedSamples: receiverStats?.concealedSamples ?? null,
            probeMeta: {
              measurementMode: "live_browser_probe",
              localStartThreshold: LOCAL_START_THRESHOLD,
              remoteStartThreshold: REMOTE_START_THRESHOLD,
              silenceGraceMs: SILENCE_GRACE_MS,
            },
          });
          setMeasurementPhase("captured");
          await refreshProbe();
        } catch (error) {
          const message =
            error instanceof Error
              ? error.message
              : "Failed to persist client-side live probe metrics";
          setMeasurementError(message);
        }
      })();
    }, 50);

    return () => {
      cleanup();
      window.clearInterval(intervalId);
    };
  }, [
    canPlayAudio,
    localMicTrack,
    measurementPhase,
    patchProbe,
    refreshProbe,
    remoteAssistantTrack,
  ]);

  const armMeasurement = () => {
    setMeasurementError(null);
    clientCaptureCompletedRef.current = false;
    localActiveStreakRef.current = 0;
    remoteActiveStreakRef.current = 0;
    lastLocalActiveAtRef.current = null;
    clientTurnStartedAtRef.current = null;
    clientTurnEndedAtRef.current = null;
    setMeasurementPhase("armed");
  };

  const leaveRoom = async () => {
    try {
      setIsLeaving(true);
      if (
        measurementPhase !== "captured" &&
        !isClosedStatus(probeStatus)
      ) {
        await patchProbe(
          {
            status: "abandoned",
            errorMessage: "Probe left before a full live measurement completed.",
          },
          { keepalive: true },
        );
      }
    } catch (error) {
      console.error("Failed to mark live probe abandoned", error);
    } finally {
      await room.disconnect();
      setIsLeaving(false);
    }
  };

  const phaseMessage =
    measurementPhase === "idle"
      ? "Ready. Enable room audio, then arm the probe when you are ready to speak."
      : measurementPhase === "armed"
        ? "Listening for your first spoken turn."
        : measurementPhase === "capturing"
          ? "Capturing local speech. Stop speaking naturally and the timer will switch to the agent reply."
          : measurementPhase === "awaiting_reply_audio"
            ? "Your turn ended. Waiting for the first audible agent response."
            : "Client-side playout was captured. Waiting for the room to close and the server summary to settle.";

  return (
    <div className="space-y-6">
      <Card className="p-6">
        <CardHeader>
          <CardTitle>Live probe instructions</CardTitle>
          <CardDescription>
            This run measures the real path from your browser microphone through
            LiveKit and the agent, then back to the first audible agent audio in
            this browser.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 text-sm text-[var(--ink-2)]">
          <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-4">
            <div className="font-semibold text-[var(--ink-1)]">How to run it</div>
            <div className="mt-2 space-y-2">
              <p>1. Click `Enable probe audio` if the browser requires it.</p>
              <p>2. Click `Arm live measurement`.</p>
              <p>3. Speak one natural answer of roughly 5 to 10 seconds.</p>
              <p>4. Stay quiet and wait for the agent&apos;s first spoken reply.</p>
            </div>
          </div>

          {expectedPrompt ? (
            <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-4">
              <div className="font-semibold text-[var(--ink-1)]">Suggested prompt</div>
              <div className="mt-2">{expectedPrompt}</div>
            </div>
          ) : null}

          <div className="rounded-3xl border border-amber-200 bg-amber-50/80 p-4 text-amber-900">
            Headphones are recommended. Speaker echo can delay local turn-end
            detection because the microphone may still hear the room output.
          </div>
        </CardContent>
      </Card>

      <StartAudio label="Enable probe audio" />

      <div className="grid gap-6 xl:grid-cols-[1.05fr_0.95fr]">
        <Card className="p-6">
          <CardHeader>
            <CardTitle>Measurement state</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-4">
              <div className="text-sm font-semibold uppercase tracking-[0.14em] text-[var(--ink-2)]">
                Room connection
              </div>
              <div className="mt-3">
                <ConnectionState className="text-sm text-[var(--ink-2)]" />
              </div>
            </div>

            <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-4">
              <div className="text-sm font-semibold uppercase tracking-[0.14em] text-[var(--ink-2)]">
                Probe phase
              </div>
              <div className="mt-3 text-lg font-semibold capitalize text-[var(--ink-1)]">
                {measurementPhase.replaceAll("_", " ")}
              </div>
              <div className="mt-2 text-sm text-[var(--ink-2)]">{phaseMessage}</div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-4 text-sm">
                <div className="text-[var(--ink-2)]">Local microphone level</div>
                <div className="mt-2 font-semibold text-[var(--ink-1)]">
                  {(localLevel * 100).toFixed(0)}%
                </div>
              </div>
              <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-4 text-sm">
                <div className="text-[var(--ink-2)]">Agent audio level</div>
                <div className="mt-2 font-semibold text-[var(--ink-1)]">
                  {(remoteLevel * 100).toFixed(0)}%
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-3">
              <Button
                onClick={armMeasurement}
                disabled={
                  measurementPhase !== "idle" ||
                  !canPlayAudio ||
                  !localMicTrack ||
                  connectionState !== LiveKitConnectionState.Connected
                }
              >
                Arm live measurement
              </Button>
              <Button variant="secondary" onClick={leaveRoom} disabled={isLeaving}>
                {isLeaving ? "Leaving room..." : "Leave probe room"}
              </Button>
              <Link
                href="/platform/tech-status"
                className="inline-flex h-11 items-center justify-center rounded-full border border-[var(--line)] bg-white/80 px-4 text-sm font-semibold text-[var(--ink-1)] transition hover:bg-white"
              >
                Back to tech status
              </Link>
            </div>

            {!canPlayAudio ? (
              <div className="rounded-3xl border border-amber-200 bg-amber-50/80 p-4 text-sm text-amber-900">
                Room audio is not enabled yet. The end-to-end measurement cannot
                finish until the browser allows remote audio playback.
              </div>
            ) : null}

            {!localMicTrack ? (
              <div className="rounded-3xl border border-amber-200 bg-amber-50/80 p-4 text-sm text-amber-900">
                Waiting for the microphone track to publish. If the browser
                prompted for microphone permission, allow it first.
              </div>
            ) : null}

            {measurementError ? (
              <div className="rounded-3xl border border-rose-200 bg-rose-50/80 p-4 text-sm text-rose-700">
                {measurementError}
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card className="p-6">
          <CardHeader>
            <CardTitle>Voice assistant state</CardTitle>
            <CardDescription>
              Live agent output inside the same room used for the measurement.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-[28px] border border-[var(--line)] bg-white/75 p-6">
              <div className="text-sm uppercase tracking-[0.18em] text-[var(--ink-2)]">
                Assistant state
              </div>
              <div className="mt-2 text-2xl font-semibold capitalize text-[var(--ink-1)]">
                {assistantState}
              </div>
              <BarVisualizer
                trackRef={audioTrack}
                state={assistantState}
                className="mt-5 h-24 w-full rounded-2xl bg-[var(--surface-1)] p-3"
                barCount={10}
              />
            </div>

            <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-4 text-sm text-[var(--ink-2)]">
              The run completes after the agent&apos;s first audible reply has been
              captured on this device and the worker has persisted the matching
              server-side timings.
            </div>
          </CardContent>
        </Card>
      </div>

      <RoomAudioRenderer />
    </div>
  );
}

export function LiveTechStatusProbeRoom({ probeId }: { probeId: string }) {
  const [probe, setProbe] = useState<LiveTechStatusProbeDetails | null>(null);
  const [connection, setConnection] =
    useState<LiveTechStatusProbeConnectionPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reconnecting, setReconnecting] = useState(false);

  const storageKey = useMemo(() => getProbeStorageKey(probeId), [probeId]);

  const refreshProbe = useCallback(async () => {
    const nextProbe = await fetchProbe(probeId);
    setProbe(nextProbe);
    return nextProbe;
  }, [probeId]);

  const hydrateConnection = useCallback(async () => {
    const stored = window.sessionStorage.getItem(storageKey);
    if (stored) {
      setConnection(
        JSON.parse(stored) as LiveTechStatusProbeConnectionPayload,
      );
      return;
    }

    const response = await fetch(
      `/api/platform/tech-status/live-probes/${probeId}/connection-details`,
      {
        method: "POST",
      },
    );
    const payload =
      (await response.json()) as Partial<LiveTechStatusProbeConnectionPayload> & {
        error?: string;
      };

    if (
      !response.ok ||
      typeof payload.probeId !== "string" ||
      typeof payload.participantToken !== "string"
    ) {
      throw new Error(
        payload.error ?? "Unable to prepare the live probe connection",
      );
    }

    window.sessionStorage.setItem(storageKey, JSON.stringify(payload));
    setConnection(payload as LiveTechStatusProbeConnectionPayload);
  }, [probeId, storageKey]);

  useEffect(() => {
    let active = true;

    const hydrate = async () => {
      try {
        setLoading(true);
        setError(null);

        const nextProbe = await fetchProbe(probeId);
        if (!active) {
          return;
        }

        setProbe(nextProbe);

        if (!isClosedStatus(nextProbe.status)) {
          await hydrateConnection();
        }
      } catch (caughtError) {
        if (!active) {
          return;
        }

        setError(
          caughtError instanceof Error ? caughtError.message : "Unexpected error",
        );
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    void hydrate();

    return () => {
      active = false;
    };
  }, [hydrateConnection, probeId]);

  const reconnect = useCallback(async () => {
    try {
      setReconnecting(true);
      setError(null);
      await hydrateConnection();
    } catch (caughtError) {
      setError(
        caughtError instanceof Error ? caughtError.message : "Unexpected error",
      );
    } finally {
      setReconnecting(false);
    }
  }, [hydrateConnection]);

  useEffect(() => {
    if (!probe || isClosedStatus(probe.status)) {
      if (typeof window !== "undefined") {
        window.sessionStorage.removeItem(storageKey);
      }
      return;
    }

    const intervalId = window.setInterval(() => {
      void refreshProbe().catch((caughtError) => {
        console.error("Failed to refresh live probe", caughtError);
      });
    }, 1_500);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [probe, refreshProbe, storageKey]);

  if (loading) {
    return (
      <div className="text-sm text-[var(--ink-2)]">
        Preparing live tech probe...
      </div>
    );
  }

  if (error && !probe) {
    return (
      <Card className="p-6">
        <CardHeader>
          <CardTitle>Unable to start live probe</CardTitle>
          <CardDescription>{error}</CardDescription>
        </CardHeader>
        <CardContent>
          <Link
            href="/platform/tech-status"
            className="inline-flex h-11 items-center justify-center rounded-full border border-[var(--line)] bg-white/80 px-4 text-sm font-semibold text-[var(--ink-1)] transition hover:bg-white"
          >
            Back to tech status
          </Link>
        </CardContent>
      </Card>
    );
  }

  if (probe && isClosedStatus(probe.status)) {
    return <LiveProbeSummary probe={probe} />;
  }

  if (!connection || !probe) {
    return (
      <Card className="p-6">
        <CardHeader>
          <CardTitle>Preparing room connection</CardTitle>
          <CardDescription>
            {error ?? "Loading the live probe session token and room details."}
          </CardDescription>
        </CardHeader>
        {probe && !isClosedStatus(probe.status) ? (
          <CardContent>
            <Button onClick={() => void reconnect()} disabled={reconnecting}>
              {reconnecting ? "Reconnecting..." : "Reconnect to live probe room"}
            </Button>
          </CardContent>
        ) : null}
      </Card>
    );
  }

  return (
    <LiveKitRoom
      token={connection.participantToken}
      serverUrl={connection.serverUrl}
      connect
      audio
      video={false}
      onDisconnected={() => {
        window.sessionStorage.removeItem(storageKey);
        setConnection(null);
        setError("The live probe room disconnected. Reconnect if the probe is still open.");
        void refreshProbe().catch((caughtError) => {
          console.error("Failed to refresh live probe after disconnect", caughtError);
        });
      }}
      onError={(caughtError) => {
        console.error("Live tech probe room error", caughtError);
        setError(caughtError.message);
      }}
      className="space-y-6"
    >
      <LiveProbeSession
        probeId={probeId}
        expectedPrompt={probe.expectedPhrase}
        probeStatus={probe.status}
        refreshProbe={async () => {
          await refreshProbe();
        }}
      />
    </LiveKitRoom>
  );
}
