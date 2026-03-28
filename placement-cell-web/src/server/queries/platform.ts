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
      tenantName: string;
      eventName: string;
      occurredAt: string;
    }>(
      `
        SELECT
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
