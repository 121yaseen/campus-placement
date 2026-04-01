import "server-only";

import { query } from "@/server/db/pool";

export async function getAdminDashboardData(tenantId: string) {
  const [headline, strugglingStudents, upcomingAssignments] = await Promise.all([
    query<{
      studentCount: number;
      avgReadiness: number | null;
      interviewCount: number;
      aptitudeAttempts: number;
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
          )::int AS "studentCount",
          (SELECT AVG(readiness_score) FROM latest_readiness) AS "avgReadiness",
          (
            SELECT COUNT(*)
            FROM placement.interview_sessions
            WHERE tenant_id = $1
          )::int AS "interviewCount",
          (
            SELECT COUNT(*)
            FROM placement.aptitude_attempts
            WHERE tenant_id = $1
              AND status = 'submitted'
          )::int AS "aptitudeAttempts"
      `,
      [tenantId],
    ),
    query<{
      studentId: string;
      fullName: string | null;
      rollNumber: string | null;
      readinessScore: number;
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
          users.id AS "studentId",
          users.full_name AS "fullName",
          profiles.roll_number AS "rollNumber",
          latest_readiness.readiness_score AS "readinessScore"
        FROM latest_readiness
        JOIN placement.users users ON users.id = latest_readiness.student_user_id
        LEFT JOIN placement.student_profiles profiles
          ON profiles.user_id = latest_readiness.student_user_id
         AND profiles.tenant_id = $1
        WHERE latest_readiness.readiness_score < 70
        ORDER BY latest_readiness.readiness_score ASC
        LIMIT 6
      `,
      [tenantId],
    ),
    query<{
      assignmentId: string;
      title: string;
      dueAt: string | null;
      assignmentScope: string;
    }>(
      `
        SELECT
          assignments.id AS "assignmentId",
          tests.title,
          assignments.due_at AS "dueAt",
          assignments.assignment_scope AS "assignmentScope"
        FROM placement.aptitude_test_assignments assignments
        JOIN placement.aptitude_tests tests ON tests.id = assignments.test_id
        WHERE assignments.tenant_id = $1
        ORDER BY assignments.due_at NULLS LAST, assignments.assigned_at DESC
        LIMIT 6
      `,
      [tenantId],
    ),
  ]);

  return {
    headline: headline.rows[0],
    strugglingStudents: strugglingStudents.rows,
    upcomingAssignments: upcomingAssignments.rows,
  };
}

export async function getAdminStudentsList(tenantId: string) {
  const result = await query<{
    studentId: string;
    fullName: string | null;
    email: string | null;
    rollNumber: string | null;
    departmentName: string | null;
    batchName: string | null;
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
      ORDER BY COALESCE(latest_readiness.readiness_score, 0) ASC, users.full_name ASC
    `,
    [tenantId],
  );

  return result.rows;
}

export async function getAdminStudentDetail(tenantId: string, studentId: string) {
  const [student, attempts, reports, readiness] = await Promise.all([
    query<{
      studentId: string;
      fullName: string | null;
      email: string | null;
      rollNumber: string | null;
      departmentName: string | null;
      batchName: string | null;
      programName: string | null;
    }>(
      `
        SELECT
          users.id AS "studentId",
          users.full_name AS "fullName",
          users.primary_email AS email,
          profiles.roll_number AS "rollNumber",
          departments.name AS "departmentName",
          batches.name AS "batchName",
          profiles.program_name AS "programName"
        FROM placement.users users
        JOIN placement.tenant_memberships memberships
          ON memberships.user_id = users.id
         AND memberships.tenant_id = $1
         AND memberships.role = 'student'
        LEFT JOIN placement.student_profiles profiles
          ON profiles.membership_id = memberships.id
        LEFT JOIN placement.departments departments ON departments.id = profiles.department_id
        LEFT JOIN placement.batches batches ON batches.id = profiles.batch_id
        WHERE users.id = $2
        LIMIT 1
      `,
      [tenantId, studentId],
    ),
    query<{
      attemptId: string;
      title: string;
      scorePercent: number;
      submittedAt: string;
      weakAreaTags: string[];
    }>(
      `
        SELECT
          attempts.id AS "attemptId",
          tests.title,
          attempts.score_percent AS "scorePercent",
          attempts.submitted_at AS "submittedAt",
          attempts.weak_area_tags AS "weakAreaTags"
        FROM placement.aptitude_attempts attempts
        JOIN placement.aptitude_tests tests ON tests.id = attempts.test_id
        WHERE attempts.tenant_id = $1
          AND attempts.student_user_id = $2
          AND attempts.status = 'submitted'
        ORDER BY attempts.submitted_at DESC
      `,
      [tenantId, studentId],
    ),
    query<{
      reportId: string;
      roleTitle: string;
      overallScore: number;
      createdAt: string;
      summary: string;
    }>(
      `
        SELECT
          reports.id AS "reportId",
          roles.title AS "roleTitle",
          reports.overall_score AS "overallScore",
          reports.created_at AS "createdAt",
          reports.summary
        FROM placement.interview_reports reports
        JOIN placement.interview_roles roles ON roles.id = reports.role_id
        WHERE reports.tenant_id = $1
          AND reports.student_user_id = $2
        ORDER BY reports.created_at DESC
      `,
      [tenantId, studentId],
    ),
    query<{
      readinessScore: number;
      createdAt: string;
    }>(
      `
        SELECT
          readiness_score AS "readinessScore",
          created_at AS "createdAt"
        FROM placement.readiness_snapshots
        WHERE tenant_id = $1
          AND student_user_id = $2
        ORDER BY created_at DESC
        LIMIT 12
      `,
      [tenantId, studentId],
    ),
  ]);

  return {
    student: student.rows[0] ?? null,
    attempts: attempts.rows,
    reports: reports.rows,
    readiness: readiness.rows.reverse(),
  };
}

export async function getAdminAnalyticsData(tenantId: string) {
  const [batchTrend, weakAreas, interviewRoles] = await Promise.all([
    query<{
      batchName: string | null;
      avgReadiness: number | null;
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
          batches.name AS "batchName",
          AVG(latest_readiness.readiness_score) AS "avgReadiness"
        FROM placement.student_profiles profiles
        LEFT JOIN placement.batches batches ON batches.id = profiles.batch_id
        LEFT JOIN latest_readiness ON latest_readiness.student_user_id = profiles.user_id
        WHERE profiles.tenant_id = $1
        GROUP BY batches.name
        ORDER BY batches.name NULLS LAST
      `,
      [tenantId],
    ),
    query<{
      tag: string;
      count: number;
    }>(
      `
        SELECT
          unnest(weak_area_tags) AS tag,
          COUNT(*)::int AS count
        FROM placement.aptitude_attempts
        WHERE tenant_id = $1
          AND status = 'submitted'
        GROUP BY tag
        ORDER BY count DESC, tag ASC
        LIMIT 8
      `,
      [tenantId],
    ),
    query<{
      roleTitle: string;
      count: number;
    }>(
      `
        SELECT
          roles.title AS "roleTitle",
          COUNT(*)::int AS count
        FROM placement.interview_sessions sessions
        JOIN placement.interview_roles roles ON roles.id = sessions.role_id
        WHERE sessions.tenant_id = $1
        GROUP BY roles.title
        ORDER BY count DESC
      `,
      [tenantId],
    ),
  ]);

  return {
    batchTrend: batchTrend.rows,
    weakAreas: weakAreas.rows,
    interviewRoles: interviewRoles.rows,
  };
}

export async function getAdminInterviewList(tenantId: string) {
  const result = await query<{
    sessionId: string;
    studentId: string;
    fullName: string | null;
    roleCode: string;
    roleTitle: string;
    status: string;
    analysisStatus: string;
    scoringStatus: string;
    reviewStatus: string | null;
    reviewReason: string | null;
    engineVersion: string | null;
    speechLocale: string | null;
    reportId: string | null;
    overallScore: number | null;
    createdAt: string;
  }>(
    `
      SELECT
        sessions.id AS "sessionId",
        users.id AS "studentId",
        users.full_name AS "fullName",
        roles.code AS "roleCode",
        roles.title AS "roleTitle",
        sessions.status,
        sessions.analysis_status AS "analysisStatus",
        sessions.scoring_status AS "scoringStatus",
        sessions.review_status AS "reviewStatus",
        sessions.review_reason AS "reviewReason",
        sessions.engine_version AS "engineVersion",
        sessions.speech_locale AS "speechLocale",
        reports.id AS "reportId",
        reports.overall_score AS "overallScore",
        sessions.created_at AS "createdAt"
      FROM placement.interview_sessions sessions
      JOIN placement.users users ON users.id = sessions.student_user_id
      JOIN placement.interview_roles roles ON roles.id = sessions.role_id
      LEFT JOIN placement.interview_reports reports ON reports.session_id = sessions.id
      WHERE sessions.tenant_id = $1
      ORDER BY sessions.created_at DESC
    `,
    [tenantId],
  );

  return result.rows;
}

export async function getInterviewReportForAdmin(
  tenantId: string,
  reportId: string,
) {
  const report = await query<{
    reportId: string;
    sessionId: string;
    roleCode: string;
    roleTitle: string;
    summary: string;
    overallScore: number;
    dimensionScores: Record<string, number>;
    strengths: string[];
    weaknesses: string[];
    recommendations: string[];
    transcriptExcerpt: string | null;
    reportJson: Record<string, unknown>;
    createdAt: string;
    reviewStatus: string | null;
    reviewReason: string | null;
    reportProvenance: Record<string, unknown>;
    scoreRunId: string | null;
    engineVersion: string | null;
    speechLocale: string | null;
    scoringStatus: string | null;
  }>(
    `
      SELECT
        reports.id AS "reportId",
        reports.session_id AS "sessionId",
        roles.code AS "roleCode",
        roles.title AS "roleTitle",
        reports.summary,
        reports.overall_score AS "overallScore",
        reports.dimension_scores AS "dimensionScores",
        reports.strengths,
        reports.weaknesses,
        reports.recommendations,
        reports.transcript_excerpt AS "transcriptExcerpt",
        reports.report_json AS "reportJson",
        reports.created_at AS "createdAt",
        reports.review_status AS "reviewStatus",
        reports.review_reason AS "reviewReason",
        reports.report_provenance AS "reportProvenance",
        reports.score_run_id AS "scoreRunId",
        sessions.engine_version AS "engineVersion",
        sessions.speech_locale AS "speechLocale",
        sessions.scoring_status AS "scoringStatus"
      FROM placement.interview_reports reports
      JOIN placement.interview_sessions sessions ON sessions.id = reports.session_id
      JOIN placement.interview_roles roles ON roles.id = reports.role_id
      WHERE reports.id = $1
        AND reports.tenant_id = $2
      LIMIT 1
    `,
    [reportId, tenantId],
  );

  const data = report.rows[0];
  if (!data) {
    return null;
  }

  const [turns, transcriptSegments, scoreRun, scoreEvidence, safetyEvents] =
    await Promise.all([
      query<{
        speaker: "agent" | "student" | "system";
        turnOrder: number;
        text: string;
      }>(
        `
          SELECT
            speaker,
            turn_order AS "turnOrder",
            text
          FROM placement.interview_turns
          WHERE session_id = $1
          ORDER BY turn_order ASC
        `,
        [data.sessionId],
      ),
      query<{
        segmentId: string;
        turnOrder: number;
        speaker: "agent" | "student" | "system";
        segmentIndex: number;
        lexicalText: string;
        displayText: string;
        confidence: number | null;
        isLowConfidence: boolean;
        startOffsetSeconds: number | null;
        endOffsetSeconds: number | null;
      }>(
        `
          SELECT
            id AS "segmentId",
            turn_order AS "turnOrder",
            speaker,
            segment_index AS "segmentIndex",
            lexical_text AS "lexicalText",
            display_text AS "displayText",
            confidence::double precision AS confidence,
            is_low_confidence AS "isLowConfidence",
            start_offset_seconds::double precision AS "startOffsetSeconds",
            end_offset_seconds::double precision AS "endOffsetSeconds"
          FROM placement.interview_transcript_segments
          WHERE session_id = $1
          ORDER BY turn_order ASC, segment_index ASC
        `,
        [data.sessionId],
      ),
      data.scoreRunId
        ? query<{
            scoreRunId: string;
            status: string;
            primaryModel: string | null;
            secondaryModel: string | null;
            promptVersion: string | null;
            disagreementScore: number | null;
            needsReview: boolean;
            retrievedExemplarIds: string[];
            scorePayload: Record<string, unknown>;
          }>(
            `
              SELECT
                id AS "scoreRunId",
                status,
                primary_model AS "primaryModel",
                secondary_model AS "secondaryModel",
                prompt_version AS "promptVersion",
                disagreement_score::double precision AS "disagreementScore",
                needs_review AS "needsReview",
                retrieved_exemplar_ids AS "retrievedExemplarIds",
                score_payload AS "scorePayload"
              FROM placement.interview_score_runs
              WHERE id = $1
              LIMIT 1
            `,
            [data.scoreRunId],
          )
        : Promise.resolve({ rows: [] }),
      data.scoreRunId
        ? query<{
            evidenceId: string;
            criterionKey: string;
            segmentId: string | null;
            excerptText: string;
            startOffsetSeconds: number | null;
            endOffsetSeconds: number | null;
            evidenceType: string;
          }>(
            `
              SELECT
                id AS "evidenceId",
                criterion_key AS "criterionKey",
                segment_id AS "segmentId",
                excerpt_text AS "excerptText",
                start_offset_seconds::double precision AS "startOffsetSeconds",
                end_offset_seconds::double precision AS "endOffsetSeconds",
                evidence_type AS "evidenceType"
              FROM placement.interview_score_evidence
              WHERE score_run_id = $1
              ORDER BY criterion_key ASC, created_at ASC
            `,
            [data.scoreRunId],
          )
        : Promise.resolve({ rows: [] }),
      query<{
        safetyEventId: string;
        source: string;
        category: string;
        severity: string;
        resolutionAction: string | null;
      }>(
        `
          SELECT
            id AS "safetyEventId",
            source,
            category,
            severity,
            resolution_action AS "resolutionAction"
          FROM placement.interview_safety_events
          WHERE session_id = $1
          ORDER BY created_at ASC
        `,
        [data.sessionId],
      ),
    ]);

  return {
    ...data,
    turns: turns.rows,
    transcriptSegments: transcriptSegments.rows,
    scoreRun: scoreRun.rows[0] ?? null,
    scoreEvidence: scoreEvidence.rows,
    safetyEvents: safetyEvents.rows,
  };
}

export async function getAdminTestsData(tenantId: string) {
  const result = await query<{
    testId: string;
    title: string;
    durationMinutes: number;
    companyTypes: string[];
    skillTypes: string[];
    assignmentCount: number;
    avgScore: number | null;
  }>(
    `
      SELECT
        tests.id AS "testId",
        tests.title,
        tests.duration_minutes AS "durationMinutes",
        tests.company_types AS "companyTypes",
        tests.skill_types AS "skillTypes",
        COUNT(DISTINCT assignments.id)::int AS "assignmentCount",
        AVG(attempts.score_percent) AS "avgScore"
      FROM placement.aptitude_tests tests
      LEFT JOIN placement.aptitude_test_assignments assignments
        ON assignments.test_id = tests.id
       AND assignments.tenant_id = $1
      LEFT JOIN placement.aptitude_attempts attempts
        ON attempts.test_id = tests.id
       AND attempts.tenant_id = $1
       AND attempts.status = 'submitted'
      WHERE tests.scope = 'built_in'
         OR tests.tenant_id = $1
      GROUP BY tests.id, tests.title, tests.duration_minutes, tests.company_types, tests.skill_types
      ORDER BY tests.title ASC
    `,
    [tenantId],
  );

  return result.rows;
}

export async function getAdminSettingsData(tenantId: string) {
  const [departments, batches, invites] = await Promise.all([
    query<{ id: string; name: string; code: string }>(
      `
        SELECT id, name, code
        FROM placement.departments
        WHERE tenant_id = $1
        ORDER BY name ASC
      `,
      [tenantId],
    ),
    query<{ id: string; name: string; graduationYear: number | null }>(
      `
        SELECT id, name, graduation_year AS "graduationYear"
        FROM placement.batches
        WHERE tenant_id = $1
        ORDER BY name ASC
      `,
      [tenantId],
    ),
    query<{
      email: string;
      role: string;
      status: string;
      createdAt: string;
    }>(
      `
        SELECT
          email,
          role::text AS role,
          status::text AS status,
          created_at AS "createdAt"
        FROM placement.invites
        WHERE tenant_id = $1
        ORDER BY created_at DESC
        LIMIT 10
      `,
      [tenantId],
    ),
  ]);

  return {
    departments: departments.rows,
    batches: batches.rows,
    recentInvites: invites.rows,
  };
}
