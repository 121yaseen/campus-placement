import "server-only";

import { query } from "@/server/db/pool";

export async function getPlatformDashboardData() {
  const [headline, recentEvents] = await Promise.all([
    query<{
      tenantCount: number;
      activeStudents: number;
      aptitudeCompletions30d: number;
      interviews30d: number;
    }>(
      `
        SELECT
          (SELECT COUNT(*) FROM placement.tenants WHERE status = 'active')::int AS "tenantCount",
          (
            SELECT COUNT(*)
            FROM placement.tenant_memberships
            WHERE role = 'student'
              AND status = 'active'
          )::int AS "activeStudents",
          (
            SELECT COUNT(*)
            FROM placement.aptitude_attempts
            WHERE status = 'submitted'
              AND submitted_at >= NOW() - INTERVAL '30 days'
          )::int AS "aptitudeCompletions30d",
          (
            SELECT COUNT(*)
            FROM placement.interview_sessions
            WHERE created_at >= NOW() - INTERVAL '30 days'
          )::int AS "interviews30d"
      `,
    ),
    query<{
      eventId: string;
      tenantName: string;
      eventName: string;
      occurredAt: string;
    }>(
      `
        SELECT
          usage_events.id AS "eventId",
          tenants.name AS "tenantName",
          usage_events.event_name AS "eventName",
          usage_events.occurred_at AS "occurredAt"
        FROM placement.usage_events
        LEFT JOIN placement.tenants tenants ON tenants.id = usage_events.tenant_id
        ORDER BY usage_events.occurred_at DESC
        LIMIT 12
      `,
    ),
  ]);

  return {
    headline: headline.rows[0],
    recentEvents: recentEvents.rows,
  };
}

export async function getPlatformTechStatusData() {
  const [
    headline,
    stageStats,
    recentSamples,
    latestProbe,
    recentProbes,
    latestLiveProbe,
    recentLiveProbes,
  ] =
    await Promise.all([
    query<{
      sampleCount24h: number;
      incompleteSampleCount24h: number;
      avgTotalDelayMs: number;
      p50TotalDelayMs: number;
      p95TotalDelayMs: number;
    }>(
      `
        WITH recent_metrics AS (
          SELECT
            *,
            COALESCE(tts_recorded_at, llm_recorded_at, eou_recorded_at, updated_at, created_at) AS captured_at,
            (
              livekit_endpointing_delay_seconds IS NOT NULL
              AND stt_endpointing_delay_seconds IS NOT NULL
              AND llm_start_delay_seconds IS NOT NULL
              AND tts_first_byte_delay_seconds IS NOT NULL
            ) AS is_complete,
            (
              GREATEST(
                COALESCE(livekit_endpointing_delay_seconds, 0)
                  - COALESCE(stt_endpointing_delay_seconds, 0),
                0
              )
              + COALESCE(stt_endpointing_delay_seconds, 0)
              + COALESCE(llm_start_delay_seconds, 0)
              + COALESCE(tts_first_byte_delay_seconds, 0)
            ) AS total_delay_seconds
          FROM placement.interview_speech_metrics
          WHERE COALESCE(tts_recorded_at, llm_recorded_at, eou_recorded_at, updated_at, created_at)
            >= NOW() - INTERVAL '24 hours'
        ),
        complete_metrics AS (
          SELECT * FROM recent_metrics WHERE is_complete
        )
        SELECT
          (SELECT COUNT(*) FROM complete_metrics)::int AS "sampleCount24h",
          (SELECT COUNT(*) FROM recent_metrics WHERE NOT is_complete)::int AS "incompleteSampleCount24h",
          COALESCE(
            (SELECT AVG(total_delay_seconds) * 1000 FROM complete_metrics),
            0
          )::double precision AS "avgTotalDelayMs",
          COALESCE(
            (
              SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY total_delay_seconds) * 1000
              FROM complete_metrics
            ),
            0
          )::double precision AS "p50TotalDelayMs",
          COALESCE(
            (
              SELECT percentile_cont(0.95) WITHIN GROUP (ORDER BY total_delay_seconds) * 1000
              FROM complete_metrics
            ),
            0
          )::double precision AS "p95TotalDelayMs"
      `,
    ),
    query<{
      stageKey: string;
      stageLabel: string;
      avgDelayMs: number;
      p50DelayMs: number;
      p95DelayMs: number;
    }>(
      `
        WITH recent_complete AS (
          SELECT *
          FROM placement.interview_speech_metrics
          WHERE livekit_endpointing_delay_seconds IS NOT NULL
            AND stt_endpointing_delay_seconds IS NOT NULL
            AND llm_start_delay_seconds IS NOT NULL
            AND tts_first_byte_delay_seconds IS NOT NULL
            AND COALESCE(tts_recorded_at, llm_recorded_at, eou_recorded_at, updated_at, created_at)
              >= NOW() - INTERVAL '24 hours'
        )
        SELECT
          stage_key AS "stageKey",
          stage_label AS "stageLabel",
          avg_delay_ms::double precision AS "avgDelayMs",
          p50_delay_ms::double precision AS "p50DelayMs",
          p95_delay_ms::double precision AS "p95DelayMs"
        FROM (
          SELECT
            'livekit_endpointing' AS stage_key,
            'Turn detection' AS stage_label,
            COALESCE(
              AVG(
                GREATEST(
                  livekit_endpointing_delay_seconds - stt_endpointing_delay_seconds,
                  0
                )
              ) * 1000,
              0
            ) AS avg_delay_ms,
            COALESCE(
              percentile_cont(0.5) WITHIN GROUP (
                ORDER BY GREATEST(
                  livekit_endpointing_delay_seconds - stt_endpointing_delay_seconds,
                  0
                )
              ) * 1000,
              0
            ) AS p50_delay_ms,
            COALESCE(
              percentile_cont(0.95) WITHIN GROUP (
                ORDER BY GREATEST(
                  livekit_endpointing_delay_seconds - stt_endpointing_delay_seconds,
                  0
                )
              ) * 1000,
              0
            ) AS p95_delay_ms
          FROM recent_complete
          UNION ALL
          SELECT
            'stt_endpointing' AS stage_key,
            'STT finalization' AS stage_label,
            COALESCE(AVG(stt_endpointing_delay_seconds) * 1000, 0) AS avg_delay_ms,
            COALESCE(percentile_cont(0.5) WITHIN GROUP (ORDER BY stt_endpointing_delay_seconds) * 1000, 0) AS p50_delay_ms,
            COALESCE(percentile_cont(0.95) WITHIN GROUP (ORDER BY stt_endpointing_delay_seconds) * 1000, 0) AS p95_delay_ms
          FROM recent_complete
          UNION ALL
          SELECT
            'llm_start' AS stage_key,
            'LLM start' AS stage_label,
            COALESCE(AVG(llm_start_delay_seconds) * 1000, 0) AS avg_delay_ms,
            COALESCE(percentile_cont(0.5) WITHIN GROUP (ORDER BY llm_start_delay_seconds) * 1000, 0) AS p50_delay_ms,
            COALESCE(percentile_cont(0.95) WITHIN GROUP (ORDER BY llm_start_delay_seconds) * 1000, 0) AS p95_delay_ms
          FROM recent_complete
          UNION ALL
          SELECT
            'tts_first_byte' AS stage_key,
            'TTS first byte' AS stage_label,
            COALESCE(AVG(tts_first_byte_delay_seconds) * 1000, 0) AS avg_delay_ms,
            COALESCE(percentile_cont(0.5) WITHIN GROUP (ORDER BY tts_first_byte_delay_seconds) * 1000, 0) AS p50_delay_ms,
            COALESCE(percentile_cont(0.95) WITHIN GROUP (ORDER BY tts_first_byte_delay_seconds) * 1000, 0) AS p95_delay_ms
          FROM recent_complete
        ) stage_stats
      `,
    ),
    query<{
      sessionId: string;
      speechId: string;
      tenantName: string;
      roleTitle: string;
      capturedAt: string;
      livekitEndpointingDelayMs: number;
      sttEndpointingDelayMs: number;
      llmStartDelayMs: number;
      ttsFirstByteDelayMs: number;
      totalDelayMs: number;
    }>(
      `
        SELECT
          metrics.session_id AS "sessionId",
          metrics.speech_id AS "speechId",
          tenants.name AS "tenantName",
          roles.title AS "roleTitle",
          COALESCE(metrics.tts_recorded_at, metrics.llm_recorded_at, metrics.eou_recorded_at, metrics.updated_at, metrics.created_at) AS "capturedAt",
          (
            GREATEST(
              metrics.livekit_endpointing_delay_seconds - metrics.stt_endpointing_delay_seconds,
              0
            ) * 1000
          )::double precision AS "livekitEndpointingDelayMs",
          (metrics.stt_endpointing_delay_seconds * 1000)::double precision AS "sttEndpointingDelayMs",
          (metrics.llm_start_delay_seconds * 1000)::double precision AS "llmStartDelayMs",
          (metrics.tts_first_byte_delay_seconds * 1000)::double precision AS "ttsFirstByteDelayMs",
          (
            (
              GREATEST(
                metrics.livekit_endpointing_delay_seconds
                  - metrics.stt_endpointing_delay_seconds,
                0
              )
              + metrics.stt_endpointing_delay_seconds
              + metrics.llm_start_delay_seconds
              + metrics.tts_first_byte_delay_seconds
            ) * 1000
          )::double precision AS "totalDelayMs"
        FROM placement.interview_speech_metrics metrics
        JOIN placement.interview_sessions sessions ON sessions.id = metrics.session_id
        JOIN placement.tenants tenants ON tenants.id = sessions.tenant_id
        JOIN placement.interview_roles roles ON roles.id = sessions.role_id
        WHERE metrics.livekit_endpointing_delay_seconds IS NOT NULL
          AND metrics.stt_endpointing_delay_seconds IS NOT NULL
          AND metrics.llm_start_delay_seconds IS NOT NULL
          AND metrics.tts_first_byte_delay_seconds IS NOT NULL
        ORDER BY COALESCE(metrics.tts_recorded_at, metrics.llm_recorded_at, metrics.eou_recorded_at, metrics.updated_at, metrics.created_at) DESC
        LIMIT 20
      `,
    ),
    query<{
      probeId: string;
      status: string;
      sampleLabel: string;
      sampleAudioPath: string;
      sampleAudioDurationSeconds: number | null;
      livekitEndpointingDelayMs: number | null;
      sttEndpointingDelayMs: number | null;
      llmStartDelayMs: number | null;
      ttsFirstByteDelayMs: number | null;
      totalDelayMs: number | null;
      transcriptExcerpt: string | null;
      errorMessage: string | null;
      createdAt: string;
    }>(
      `
        SELECT
          id AS "probeId",
          status,
          sample_label AS "sampleLabel",
          sample_audio_path AS "sampleAudioPath",
          (sample_audio_duration_seconds * 1000)::double precision AS "sampleAudioDurationSeconds",
          (livekit_endpointing_delay_seconds * 1000)::double precision AS "livekitEndpointingDelayMs",
          (stt_endpointing_delay_seconds * 1000)::double precision AS "sttEndpointingDelayMs",
          (llm_start_delay_seconds * 1000)::double precision AS "llmStartDelayMs",
          (tts_first_byte_delay_seconds * 1000)::double precision AS "ttsFirstByteDelayMs",
          (total_delay_seconds * 1000)::double precision AS "totalDelayMs",
          transcript_excerpt AS "transcriptExcerpt",
          error_message AS "errorMessage",
          created_at AS "createdAt"
        FROM placement.tech_status_probes
        ORDER BY created_at DESC
        LIMIT 1
      `,
    ),
    query<{
      probeId: string;
      status: string;
      sampleLabel: string;
      totalDelayMs: number | null;
      errorMessage: string | null;
      createdAt: string;
    }>(
      `
        SELECT
          id AS "probeId",
          status,
          sample_label AS "sampleLabel",
          (total_delay_seconds * 1000)::double precision AS "totalDelayMs",
          error_message AS "errorMessage",
          created_at AS "createdAt"
        FROM placement.tech_status_probes
        ORDER BY created_at DESC
        LIMIT 5
      `,
    ),
    query<{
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
    }>(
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
        ORDER BY created_at DESC
        LIMIT 1
      `,
    ),
    query<{
      probeId: string;
      status: string;
      clientTurnToFirstAudioMs: number | null;
      serverTotalDelayMs: number | null;
      localRoundTripTimeMs: number | null;
      createdAt: string;
    }>(
      `
        SELECT
          id AS "probeId",
          status,
          (client_turn_to_first_audio_seconds * 1000)::double precision AS "clientTurnToFirstAudioMs",
          (server_total_delay_seconds * 1000)::double precision AS "serverTotalDelayMs",
          (local_round_trip_time_seconds * 1000)::double precision AS "localRoundTripTimeMs",
          created_at AS "createdAt"
        FROM placement.tech_status_live_probes
        ORDER BY created_at DESC
        LIMIT 5
      `,
    ),
  ]);

  return {
    headline: headline.rows[0],
    stageStats: stageStats.rows,
    recentSamples: recentSamples.rows,
    latestProbe: latestProbe.rows[0] ?? null,
    recentProbes: recentProbes.rows,
    latestLiveProbe: latestLiveProbe.rows[0] ?? null,
    recentLiveProbes: recentLiveProbes.rows,
  };
}

export async function getPlatformColleges() {
  const result = await query<{
    tenantId: string;
    name: string;
    slug: string;
    studentCount: number;
    avgReadiness: number | null;
  }>(
    `
      WITH latest_readiness AS (
        SELECT DISTINCT ON (tenant_id, student_user_id)
          tenant_id,
          student_user_id,
          readiness_score
        FROM placement.readiness_snapshots
        ORDER BY tenant_id, student_user_id, created_at DESC
      )
      SELECT
        tenants.id AS "tenantId",
        tenants.name,
        tenants.slug,
        COUNT(DISTINCT memberships.user_id) FILTER (
          WHERE memberships.role = 'student' AND memberships.status = 'active'
        )::int AS "studentCount",
        AVG(latest_readiness.readiness_score) AS "avgReadiness"
      FROM placement.tenants tenants
      LEFT JOIN placement.tenant_memberships memberships ON memberships.tenant_id = tenants.id
      LEFT JOIN latest_readiness ON latest_readiness.tenant_id = tenants.id
      GROUP BY tenants.id, tenants.name, tenants.slug
      ORDER BY tenants.name ASC
    `,
  );

  return result.rows;
}

export async function getPlatformCollegeDetail(tenantId: string) {
  const [tenant, admins, pendingAdminInvites, students, imports, studentRoster] = await Promise.all([
    query<{
      tenantId: string;
      name: string;
      slug: string;
      status: string;
    }>(
      `
        SELECT
          id AS "tenantId",
          name,
          slug,
          status::text AS status
        FROM placement.tenants
        WHERE id = $1
        LIMIT 1
      `,
      [tenantId],
    ),
    query<{
      fullName: string | null;
      email: string | null;
    }>(
      `
        SELECT
          users.full_name AS "fullName",
          users.primary_email AS email
        FROM placement.tenant_memberships memberships
        JOIN placement.users users ON users.id = memberships.user_id
        WHERE memberships.tenant_id = $1
          AND memberships.role = 'college_admin'
          AND memberships.status = 'active'
        ORDER BY users.full_name ASC
      `,
      [tenantId],
    ),
    query<{
      inviteId: string;
      email: string;
      status: string;
      token: string;
      clerkInvitationId: string | null;
      createdAt: string;
      expiresAt: string | null;
    }>(
      `
        SELECT
          invites.id AS "inviteId",
          invites.email,
          invites.status::text AS status,
          invites.token,
          invites.clerk_invitation_id AS "clerkInvitationId",
          invites.created_at AS "createdAt",
          invites.expires_at AS "expiresAt"
        FROM placement.invites invites
        WHERE invites.tenant_id = $1
          AND invites.role = 'college_admin'
          AND invites.status = 'pending'
        ORDER BY invites.created_at DESC
      `,
      [tenantId],
    ),
    query<{
      totalStudents: number;
      avgReadiness: number | null;
      invitedStudents: number;
    }>(
      `
        WITH latest_readiness AS (
          SELECT DISTINCT ON (student_user_id)
            student_user_id,
            readiness_score
          FROM placement.readiness_snapshots
          WHERE tenant_id = $1
          ORDER BY student_user_id, created_at DESC
        )
        SELECT
          (
            SELECT COUNT(*)
            FROM placement.tenant_memberships
            WHERE tenant_id = $1
              AND role = 'student'
              AND status = 'active'
          )::int AS "totalStudents",
          (
            SELECT COUNT(*)
            FROM placement.tenant_memberships
            WHERE tenant_id = $1
              AND role = 'student'
              AND status = 'invited'
          )::int AS "invitedStudents",
          (SELECT AVG(readiness_score) FROM latest_readiness) AS "avgReadiness"
      `,
      [tenantId],
    ),
    query<{
      importBatchId: string;
      status: string;
      totalRows: number;
      importedRows: number;
      failedRows: number;
      createdAt: string;
    }>(
      `
        SELECT
          id AS "importBatchId",
          status,
          total_rows AS "totalRows",
          imported_rows AS "importedRows",
          failed_rows AS "failedRows",
          created_at AS "createdAt"
        FROM placement.import_batches
        WHERE tenant_id = $1
        ORDER BY created_at DESC
        LIMIT 10
      `,
      [tenantId],
    ),
    query<{
      studentId: string;
      fullName: string | null;
      email: string | null;
      rollNumber: string | null;
      departmentName: string | null;
      batchName: string | null;
      membershipStatus: string;
      readinessScore: number | null;
      bestAptitudeScore: number | null;
      latestInterviewScore: number | null;
    }>(
      `
        WITH latest_readiness AS (
          SELECT DISTINCT ON (student_user_id)
            student_user_id,
            readiness_score
          FROM placement.readiness_snapshots
          WHERE tenant_id = $1
          ORDER BY student_user_id, created_at DESC
        ),
        aptitude_scores AS (
          SELECT
            student_user_id,
            MAX(score_percent) AS best_score
          FROM placement.aptitude_attempts
          WHERE tenant_id = $1
            AND status = 'submitted'
          GROUP BY student_user_id
        ),
        latest_interview AS (
          SELECT DISTINCT ON (student_user_id)
            student_user_id,
            overall_score
          FROM placement.interview_reports
          WHERE tenant_id = $1
          ORDER BY student_user_id, created_at DESC
        )
        SELECT
          users.id AS "studentId",
          users.full_name AS "fullName",
          users.primary_email AS email,
          profiles.roll_number AS "rollNumber",
          departments.name AS "departmentName",
          batches.name AS "batchName",
          memberships.status::text AS "membershipStatus",
          latest_readiness.readiness_score AS "readinessScore",
          aptitude_scores.best_score AS "bestAptitudeScore",
          latest_interview.overall_score AS "latestInterviewScore"
        FROM placement.tenant_memberships memberships
        JOIN placement.users users ON users.id = memberships.user_id
        LEFT JOIN placement.student_profiles profiles
          ON profiles.membership_id = memberships.id
        LEFT JOIN placement.departments departments ON departments.id = profiles.department_id
        LEFT JOIN placement.batches batches ON batches.id = profiles.batch_id
        LEFT JOIN latest_readiness ON latest_readiness.student_user_id = memberships.user_id
        LEFT JOIN aptitude_scores ON aptitude_scores.student_user_id = memberships.user_id
        LEFT JOIN latest_interview ON latest_interview.student_user_id = memberships.user_id
        WHERE memberships.tenant_id = $1
          AND memberships.role = 'student'
        ORDER BY
          CASE memberships.status
            WHEN 'active' THEN 0
            WHEN 'invited' THEN 1
            ELSE 2
          END,
          COALESCE(latest_readiness.readiness_score, 0) ASC,
          users.full_name ASC
      `,
      [tenantId],
    ),
  ]);

  return {
    tenant: tenant.rows[0] ?? null,
    admins: admins.rows,
    pendingAdminInvites: pendingAdminInvites.rows,
    summary: students.rows[0] ?? null,
    imports: imports.rows,
    studentRoster: studentRoster.rows,
  };
}

export async function listPlatformImports() {
  const result = await query<{
    importBatchId: string;
    tenantName: string | null;
    totalRows: number;
    importedRows: number;
    failedRows: number;
    status: string;
    createdAt: string;
  }>(
    `
      SELECT
        imports.id AS "importBatchId",
        tenants.name AS "tenantName",
        imports.total_rows AS "totalRows",
        imports.imported_rows AS "importedRows",
        imports.failed_rows AS "failedRows",
        imports.status,
        imports.created_at AS "createdAt"
      FROM placement.import_batches imports
      LEFT JOIN placement.tenants tenants ON tenants.id = imports.tenant_id
      ORDER BY imports.created_at DESC
      LIMIT 20
    `,
  );

  return result.rows;
}
