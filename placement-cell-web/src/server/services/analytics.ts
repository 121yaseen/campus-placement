import "server-only";

import { query } from "@/server/db/pool";

export async function recordUsageEvent(input: {
  tenantId?: string | null;
  userId?: string | null;
  eventName: string;
  eventProperties?: Record<string, unknown>;
}) {
  await query(
    `
      INSERT INTO placement.usage_events (
        tenant_id,
        user_id,
        event_name,
        event_properties
      )
      VALUES ($1, $2, $3, $4::jsonb)
    `,
    [
      input.tenantId ?? null,
      input.userId ?? null,
      input.eventName,
      JSON.stringify(input.eventProperties ?? {}),
    ],
  );
}

export async function recordReadinessSnapshot(input: {
  tenantId: string;
  studentUserId: string;
  sourceType: "aptitude_attempt" | "interview_report" | "manual_adjustment";
  sourceId: string;
  readinessScore: number;
  aptitudeScore?: number | null;
  interviewScore?: number | null;
  summary?: Record<string, unknown>;
}) {
  await query(
    `
      INSERT INTO placement.readiness_snapshots (
        tenant_id,
        student_user_id,
        source_type,
        source_id,
        readiness_score,
        aptitude_score,
        interview_score,
        summary
      )
      VALUES ($1, $2, $3::placement.readiness_source, $4, $5, $6, $7, $8::jsonb)
    `,
    [
      input.tenantId,
      input.studentUserId,
      input.sourceType,
      input.sourceId,
      input.readinessScore,
      input.aptitudeScore ?? null,
      input.interviewScore ?? null,
      JSON.stringify(input.summary ?? {}),
    ],
  );
}
