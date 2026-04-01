import "server-only";

import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { promisify } from "node:util";
import path from "node:path";
import { AccessToken, type AccessTokenOptions, type VideoGrant } from "livekit-server-sdk";
import { query } from "@/server/db/pool";
import { getLiveKitServerEnv, serverEnv } from "@/lib/env/server";
import { recordUsageEvent } from "@/server/services/analytics";

const execFileAsync = promisify(execFile);
const DEFAULT_SAMPLE_AUDIO_PATH =
  "/Users/muhammedyaseen/learning/python/data/harvard.wav";
const LIVE_TECH_PROBE_SUGGESTED_PHRASE =
  "Tell me about a project you finished recently and one thing you learned from it.";

type TechStatusProbePayload = {
  sample_label: string;
  sample_audio_path: string;
  sample_audio_duration_seconds: number;
  livekit_endpointing_delay_seconds: number | null;
  stt_endpointing_delay_seconds: number | null;
  llm_start_delay_seconds: number | null;
  tts_first_byte_delay_seconds: number | null;
  total_delay_seconds: number | null;
  transcript_excerpt: string | null;
  probe_meta?: Record<string, unknown>;
};

export function getTechStatusProbeSampleAudioPath() {
  return (
    serverEnv.PLACEMENT_TECH_STATUS_SAMPLE_AUDIO_PATH ?? DEFAULT_SAMPLE_AUDIO_PATH
  );
}

type LiveTechStatusProbeConnectionPayload = {
  probeId: string;
  roomName: string;
  serverUrl: string;
  participantToken: string;
  participantIdentity: string;
  expectedPhrase: string;
};

export type LiveTechStatusProbeDetails = {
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

async function createParticipantToken(
  userInfo: AccessTokenOptions,
  roomName: string,
  metadata: Record<string, unknown>,
  ttl = "15m",
) {
  const liveKitEnv = getLiveKitServerEnv();
  const token = new AccessToken(
    liveKitEnv.LIVEKIT_API_KEY,
    liveKitEnv.LIVEKIT_API_SECRET,
    {
      ...userInfo,
      ttl,
    },
  );

  const grant: VideoGrant = {
    room: roomName,
    roomJoin: true,
    canPublish: true,
    canPublishData: true,
    canSubscribe: true,
    roomCreate: true,
    roomAdmin: true,
  };

  token.addGrant(grant);
  token.metadata = JSON.stringify(metadata);
  return token.toJwt();
}

async function recordTechStatusProbe(input: {
  triggeredByUserId: string;
  status: "completed" | "failed";
  sampleLabel: string;
  sampleAudioPath: string;
  sampleAudioDurationSeconds?: number | null;
  livekitEndpointingDelaySeconds?: number | null;
  sttEndpointingDelaySeconds?: number | null;
  llmStartDelaySeconds?: number | null;
  ttsFirstByteDelaySeconds?: number | null;
  totalDelaySeconds?: number | null;
  transcriptExcerpt?: string | null;
  probeMeta?: Record<string, unknown>;
  errorMessage?: string | null;
}) {
  await query(
    `
      INSERT INTO placement.tech_status_probes (
        triggered_by_user_id,
        status,
        sample_label,
        sample_audio_path,
        sample_audio_duration_seconds,
        livekit_endpointing_delay_seconds,
        stt_endpointing_delay_seconds,
        llm_start_delay_seconds,
        tts_first_byte_delay_seconds,
        total_delay_seconds,
        transcript_excerpt,
        probe_meta,
        error_message
      )
      VALUES (
        $1,
        $2,
        $3,
        $4,
        $5,
        $6,
        $7,
        $8,
        $9,
        $10,
        $11,
        $12::jsonb,
        $13
      )
    `,
    [
      input.triggeredByUserId,
      input.status,
      input.sampleLabel,
      input.sampleAudioPath,
      input.sampleAudioDurationSeconds ?? null,
      input.livekitEndpointingDelaySeconds ?? null,
      input.sttEndpointingDelaySeconds ?? null,
      input.llmStartDelaySeconds ?? null,
      input.ttsFirstByteDelaySeconds ?? null,
      input.totalDelaySeconds ?? null,
      input.transcriptExcerpt ?? null,
      JSON.stringify(input.probeMeta ?? {}),
      input.errorMessage ?? null,
    ],
  );
}

async function getLiveTechStatusProbeRecord(probeId: string) {
  const result = await query<{
    probeId: string;
    roomName: string;
    participantIdentity: string;
    expectedPhrase: string | null;
    status: string;
  }>(
    `
      SELECT
        id AS "probeId",
        room_name AS "roomName",
        participant_identity AS "participantIdentity",
        expected_phrase AS "expectedPhrase",
        status
      FROM placement.tech_status_live_probes
      WHERE id = $1
      LIMIT 1
    `,
    [probeId],
  );

  return result.rows[0] ?? null;
}

export async function getLiveTechStatusProbe(
  probeId: string,
): Promise<LiveTechStatusProbeDetails | null> {
  const result = await query<LiveTechStatusProbeDetails>(
    `
      SELECT
        id AS "probeId",
        status,
        expected_phrase AS "expectedPhrase",
        transcript_excerpt AS "transcriptExcerpt",
        (turn_detection_delay_seconds * 1000)::double precision AS "turnDetectionDelayMs",
        (stt_transcription_delay_seconds * 1000)::double precision AS "sttDelayMs",
        (llm_start_delay_seconds * 1000)::double precision AS "llmStartDelayMs",
        (tts_first_byte_delay_seconds * 1000)::double precision AS "ttsFirstByteDelayMs",
        (server_total_delay_seconds * 1000)::double precision AS "serverTotalDelayMs",
        (client_turn_to_first_audio_seconds * 1000)::double precision AS "clientTurnToFirstAudioMs",
        (local_round_trip_time_seconds * 1000)::double precision AS "localRoundTripTimeMs",
        (receiver_jitter_seconds * 1000)::double precision AS "receiverJitterMs",
        receiver_packets_lost AS "receiverPacketsLost",
        receiver_concealed_samples AS "receiverConcealedSamples",
        error_message AS "errorMessage",
        created_at AS "createdAt",
        completed_at AS "completedAt"
      FROM placement.tech_status_live_probes
      WHERE id = $1
      LIMIT 1
    `,
    [probeId],
  );

  return result.rows[0] ?? null;
}

export async function createLiveTechStatusProbe(input: {
  triggeredByUserId: string;
  participantName: string;
  participantEmail: string | null;
}) {
  const probeId = randomUUID();
  const roomName = `tech-status-live-probe-${probeId}`;
  const participantIdentity =
    input.participantEmail?.trim() ||
    `platform-tech-probe-${input.triggeredByUserId}-${probeId.slice(0, 8)}`;

  await query(
    `
      INSERT INTO placement.tech_status_live_probes (
        id,
        triggered_by_user_id,
        room_name,
        participant_identity,
        status,
        expected_phrase
      )
      VALUES ($1, $2, $3, $4, 'created', $5)
    `,
    [
      probeId,
      input.triggeredByUserId,
      roomName,
      participantIdentity,
      LIVE_TECH_PROBE_SUGGESTED_PHRASE,
    ],
  );

  await recordUsageEvent({
    userId: input.triggeredByUserId,
    eventName: "tech_status_live_probe_created",
    eventProperties: {
      probeId,
      roomName,
    },
  });

  return getLiveTechStatusProbeConnectionDetails({
    probeId,
    participantName: input.participantName,
    participantEmail: input.participantEmail,
  });
}

export async function getLiveTechStatusProbeConnectionDetails(input: {
  probeId: string;
  participantName: string;
  participantEmail: string | null;
}): Promise<LiveTechStatusProbeConnectionPayload> {
  const liveKitEnv = getLiveKitServerEnv();
  const probe = await getLiveTechStatusProbeRecord(input.probeId);
  if (!probe) {
    throw new Error("Live tech probe not found.");
  }

  if (["completed", "failed", "abandoned"].includes(probe.status)) {
    throw new Error("This live tech probe is already closed.");
  }

  const participantToken = await createParticipantToken(
    {
      identity: probe.participantIdentity,
      name: input.participantName,
    },
    probe.roomName,
    {
      userEmail: input.participantEmail,
      sessionType: "tech_status_live_probe",
      sessionConfig: {
        sessionId: probe.probeId,
        probeId: probe.probeId,
        expectedPhrase:
          probe.expectedPhrase ?? LIVE_TECH_PROBE_SUGGESTED_PHRASE,
      },
    },
  );

  return {
    probeId: probe.probeId,
    roomName: probe.roomName,
    serverUrl: liveKitEnv.LIVEKIT_URL,
    participantToken,
    participantIdentity: probe.participantIdentity,
    expectedPhrase:
      probe.expectedPhrase ?? LIVE_TECH_PROBE_SUGGESTED_PHRASE,
  };
}

type LiveTechStatusProbeClientUpdate = {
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

export async function updateLiveTechStatusProbeClient(
  probeId: string,
  input: LiveTechStatusProbeClientUpdate,
) {
  const meta = JSON.stringify(input.probeMeta ?? {});
  const result = await query<{
    status: string;
    probeId: string;
  }>(
    `
      UPDATE placement.tech_status_live_probes
      SET
        client_connected_at = COALESCE(
          client_connected_at,
          $2::timestamptz
        ),
        client_audio_enabled_at = COALESCE(
          client_audio_enabled_at,
          $3::timestamptz
        ),
        client_turn_started_at = COALESCE(
          client_turn_started_at,
          $4::timestamptz
        ),
        client_turn_ended_at = COALESCE(
          client_turn_ended_at,
          $5::timestamptz
        ),
        client_first_agent_audio_at = COALESCE(
          client_first_agent_audio_at,
          $6::timestamptz
        ),
        client_turn_to_first_audio_seconds = COALESCE(
          client_turn_to_first_audio_seconds,
          $7
        ),
        local_round_trip_time_seconds = COALESCE(
          local_round_trip_time_seconds,
          $8
        ),
        receiver_jitter_seconds = COALESCE(
          receiver_jitter_seconds,
          $9
        ),
        receiver_packets_lost = COALESCE(
          receiver_packets_lost,
          $10
        ),
        receiver_concealed_samples = COALESCE(
          receiver_concealed_samples,
          $11
        ),
        error_message = COALESCE($12, error_message),
        probe_meta = probe_meta || $13::jsonb,
        status = CASE
          WHEN $1 = 'abandoned' THEN 'abandoned'
          WHEN COALESCE(client_turn_to_first_audio_seconds, $7) IS NOT NULL THEN
            CASE
              WHEN server_total_delay_seconds IS NOT NULL THEN 'completed'
              ELSE 'awaiting_server'
            END
          WHEN $1 = 'measuring' AND status NOT IN ('completed', 'failed', 'abandoned') THEN 'measuring'
          WHEN $1 = 'connected' AND status = 'created' THEN 'connected'
          ELSE status
        END,
        completed_at = CASE
          WHEN COALESCE(client_turn_to_first_audio_seconds, $7) IS NOT NULL
            AND server_total_delay_seconds IS NOT NULL
          THEN COALESCE(completed_at, NOW())
          ELSE completed_at
        END,
        updated_at = NOW()
      WHERE id = $14
      RETURNING id AS "probeId", status
    `,
    [
      input.status ?? null,
      input.connectedAt ?? null,
      input.audioEnabledAt ?? null,
      input.clientTurnStartedAt ?? null,
      input.clientTurnEndedAt ?? null,
      input.clientFirstAgentAudioAt ?? null,
      input.clientTurnToFirstAudioSeconds ?? null,
      input.localRoundTripTimeSeconds ?? null,
      input.receiverJitterSeconds ?? null,
      input.receiverPacketsLost ?? null,
      input.receiverConcealedSamples ?? null,
      input.errorMessage ?? null,
      meta,
      probeId,
    ],
  );

  return result.rows[0] ?? null;
}

export async function runTechStatusProbe(triggeredByUserId: string) {
  const repoRoot = path.resolve(process.cwd(), "..");
  const pythonBinary = path.join(repoRoot, ".venv", "bin", "python");
  const scriptPath = path.join(repoRoot, "agents", "scripts", "tech_status_probe.py");
  const sampleAudioPath = getTechStatusProbeSampleAudioPath();

  try {
    const { stdout } = await execFileAsync(
      pythonBinary,
      [
        scriptPath,
        "--audio",
        sampleAudioPath,
        "--label",
        path.basename(sampleAudioPath),
      ],
      {
        cwd: path.join(repoRoot, "agents"),
        timeout: 120_000,
        maxBuffer: 1024 * 1024 * 8,
      },
    );

    const payload = JSON.parse(stdout.trim()) as TechStatusProbePayload;

    await recordTechStatusProbe({
      triggeredByUserId,
      status: "completed",
      sampleLabel: payload.sample_label,
      sampleAudioPath: payload.sample_audio_path,
      sampleAudioDurationSeconds: payload.sample_audio_duration_seconds,
      livekitEndpointingDelaySeconds:
        payload.livekit_endpointing_delay_seconds,
      sttEndpointingDelaySeconds: payload.stt_endpointing_delay_seconds,
      llmStartDelaySeconds: payload.llm_start_delay_seconds,
      ttsFirstByteDelaySeconds: payload.tts_first_byte_delay_seconds,
      totalDelaySeconds: payload.total_delay_seconds,
      transcriptExcerpt: payload.transcript_excerpt,
      probeMeta: payload.probe_meta,
    });

    await recordUsageEvent({
      userId: triggeredByUserId,
      eventName: "tech_status_probe_completed",
      eventProperties: {
        sampleLabel: payload.sample_label,
        totalDelaySeconds: payload.total_delay_seconds,
      },
    });

    return payload;
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Tech status probe failed.";

    await recordTechStatusProbe({
      triggeredByUserId,
      status: "failed",
      sampleLabel: path.basename(sampleAudioPath),
      sampleAudioPath,
      errorMessage: message,
      probeMeta: {
        measurementMode: "synthetic_sample_probe",
      },
    });

    await recordUsageEvent({
      userId: triggeredByUserId,
      eventName: "tech_status_probe_failed",
      eventProperties: {
        sampleLabel: path.basename(sampleAudioPath),
        message,
      },
    });

    throw error;
  }
}
