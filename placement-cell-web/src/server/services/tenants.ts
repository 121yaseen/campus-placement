import "server-only";

import { parse } from "csv-parse/sync";
import { recordUsageEvent } from "@/server/services/analytics";
import { query, queryWithClient, withTransaction } from "@/server/db/pool";
import { createTenantInvite } from "@/server/services/invitations";
import { slugify } from "@/lib/utils/slugify";

async function enableBuiltInInterviewRoles(tenantId: string) {
  await query(
    `
      INSERT INTO placement.tenant_interview_role_settings (
        tenant_id,
        role_id,
        is_enabled
      )
      SELECT $1, roles.id, true
      FROM placement.interview_roles roles
      ON CONFLICT (tenant_id, role_id)
      DO UPDATE SET is_enabled = EXCLUDED.is_enabled
    `,
    [tenantId],
  );
}

export async function createTenantWithAdminInvite(input: {
  name: string;
  slug?: string;
  adminEmail?: string;
  createdByUserId: string;
}) {
  const slug = slugify(input.slug?.trim() || input.name);

  const tenant = await query<{ id: string }>(
    `
      INSERT INTO placement.tenants (name, slug, settings)
      VALUES ($1, $2, '{"practiceLibraryEnabled":true}'::jsonb)
      RETURNING id
    `,
    [input.name.trim(), slug],
  );

  const tenantId = tenant.rows[0].id;
  await enableBuiltInInterviewRoles(tenantId);

  let adminInvite:
    | {
        inviteId: string;
        token: string;
        clerkInvitationId: string | null;
        deliveryMode: "clerk_email" | "manual_link";
        deliveryError: string | null;
        acceptUrl: string;
      }
    | null = null;

  if (input.adminEmail?.trim()) {
    adminInvite = await inviteCollegeAdminToTenant({
      tenantId,
      email: input.adminEmail.trim(),
      createdByUserId: input.createdByUserId,
    });
  }

  return { tenantId, slug, adminInvite };
}

export async function inviteCollegeAdminToTenant(input: {
  tenantId: string;
  email: string;
  createdByUserId: string;
}) {
  const normalizedEmail = input.email.toLowerCase().trim();
  const invite = await createTenantInvite({
    tenantId: input.tenantId,
    email: normalizedEmail,
    role: "college_admin",
    invitedByUserId: input.createdByUserId,
  });

  await recordUsageEvent({
    tenantId: input.tenantId,
    userId: input.createdByUserId,
    eventName: "college_admin_invited",
    eventProperties: {
      email: normalizedEmail,
      deliveryMode: invite.deliveryMode,
    },
  });

  return invite;
}

type ImportRow = {
  name: string;
  email: string;
  rollNumber?: string;
  departmentCode?: string;
  departmentName?: string;
  batchName?: string;
  graduationYear?: string;
  programName?: string;
};

export async function bulkImportStudents(input: {
  tenantId: string;
  csvText: string;
  createdByUserId: string;
}) {
  const rows = parse(input.csvText, {
    columns: true,
    skip_empty_lines: true,
    trim: true,
  }) as ImportRow[];

  const importBatch = await query<{ id: string }>(
    `
      INSERT INTO placement.import_batches (
        tenant_id,
        created_by,
        source_file_name,
        total_rows,
        status
      )
      VALUES ($1, $2, 'manual_csv_upload.csv', $3, 'processing')
      RETURNING id
    `,
    [input.tenantId, input.createdByUserId, rows.length],
  );

  const importBatchId = importBatch.rows[0].id;
  let importedRows = 0;
  let failedRows = 0;
  const results: Array<Record<string, unknown>> = [];

  for (const row of rows) {
    try {
      const normalizedEmail = row.email.toLowerCase().trim();
      const department = await ensureDepartmentAndBatch({
        tenantId: input.tenantId,
        departmentCode: row.departmentCode,
        departmentName: row.departmentName,
        batchName: row.batchName,
        graduationYear: row.graduationYear,
      });

      await createTenantInvite({
        tenantId: input.tenantId,
        email: normalizedEmail,
        role: "student",
        invitedByUserId: input.createdByUserId,
        source: "csv_import",
        departmentId: department.departmentId,
        batchId: department.batchId,
      });

      results.push({ email: normalizedEmail, status: "invited" });
      importedRows += 1;
    } catch (error) {
      failedRows += 1;
      results.push({
        email: row.email,
        status: "failed",
        error: error instanceof Error ? error.message : "Unknown error",
      });
    }
  }

  await query(
    `
      UPDATE placement.import_batches
      SET imported_rows = $2,
          failed_rows = $3,
          status = 'completed',
          results = $4::jsonb
      WHERE id = $1
    `,
    [importBatchId, importedRows, failedRows, JSON.stringify(results)],
  );

  return {
    importBatchId,
    totalRows: rows.length,
    importedRows,
    failedRows,
  };
}

export async function inviteStudentToTenant(input: {
  tenantId: string;
  email: string;
  createdByUserId: string;
  departmentCode?: string;
  departmentName?: string;
  batchName?: string;
  graduationYear?: string;
}) {
  const normalizedEmail = input.email.toLowerCase().trim();
  const resolved = await ensureDepartmentAndBatch({
    tenantId: input.tenantId,
    departmentCode: input.departmentCode,
    departmentName: input.departmentName,
    batchName: input.batchName,
    graduationYear: input.graduationYear,
  });

  const invite = await createTenantInvite({
    tenantId: input.tenantId,
    email: normalizedEmail,
    role: "student",
    invitedByUserId: input.createdByUserId,
    source: "manual",
    departmentId: resolved.departmentId,
    batchId: resolved.batchId,
  });

  await recordUsageEvent({
    tenantId: input.tenantId,
    userId: input.createdByUserId,
    eventName: "student_invited",
    eventProperties: {
      email: normalizedEmail,
      source: "platform_manual",
      departmentCode: input.departmentCode?.trim().toUpperCase() ?? null,
      batchName: input.batchName?.trim() ?? null,
    },
  });

  return invite;
}

async function ensureDepartmentAndBatch(input: {
  tenantId: string;
  departmentCode?: string;
  departmentName?: string;
  batchName?: string;
  graduationYear?: string;
}) {
  return withTransaction(
    async (client) => {
      let departmentId: string | null = null;
      let batchId: string | null = null;

      if (input.departmentCode?.trim() && input.departmentName?.trim()) {
        const department = await queryWithClient<{ id: string }>(
          client,
          `
            INSERT INTO placement.departments (tenant_id, code, name)
            VALUES ($1, $2, $3)
            ON CONFLICT (tenant_id, code)
            DO UPDATE SET name = EXCLUDED.name
            RETURNING id
          `,
          [
            input.tenantId,
            input.departmentCode.trim().toUpperCase(),
            input.departmentName.trim(),
          ],
        );
        departmentId = department.rows[0].id;
      }

      if (input.batchName?.trim()) {
        const batch = await queryWithClient<{ id: string }>(
          client,
          `
            INSERT INTO placement.batches (
              tenant_id,
              department_id,
              name,
              graduation_year
            )
            VALUES ($1, $2, $3, $4)
            ON CONFLICT (tenant_id, name)
            DO UPDATE SET
              department_id = COALESCE(EXCLUDED.department_id, placement.batches.department_id),
              graduation_year = COALESCE(EXCLUDED.graduation_year, placement.batches.graduation_year)
            RETURNING id
          `,
          [
            input.tenantId,
            departmentId,
            input.batchName.trim(),
            input.graduationYear ? Number.parseInt(input.graduationYear, 10) : null,
          ],
        );
        batchId = batch.rows[0].id;
      }

      return { departmentId, batchId };
    },
    {
      rlsContext: {
        tenantId: input.tenantId,
        role: "platform_admin",
        isPlatformAdmin: true,
      },
    },
  );
}
