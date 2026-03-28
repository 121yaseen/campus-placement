import { NextResponse } from "next/server";
import { query } from "@/server/db/pool";
import { resolveRequestContext } from "@/server/services/request-context";

export async function POST(request: Request) {
  const context = await resolveRequestContext();
  if (!context?.activeMembership || context.activeMembership.role !== "college_admin") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const formData = await request.formData();
  const assignmentScope = String(formData.get("assignmentScope") ?? "").trim();
  const testId = String(formData.get("testId") ?? "").trim();

  let departmentId: string | null = null;
  let batchId: string | null = null;
  if (String(formData.get("departmentCode") ?? "").trim()) {
    const department = await query<{ id: string }>(
      `
        SELECT id
        FROM placement.departments
        WHERE tenant_id = $1
          AND code = $2
        LIMIT 1
      `,
      [
        context.activeMembership.tenantId,
        String(formData.get("departmentCode") ?? "").trim().toUpperCase(),
      ],
    );
    departmentId = department.rows[0]?.id ?? null;
  }

  if (String(formData.get("batchName") ?? "").trim()) {
    const batch = await query<{ id: string }>(
      `
        SELECT id
        FROM placement.batches
        WHERE tenant_id = $1
          AND name = $2
        LIMIT 1
      `,
      [context.activeMembership.tenantId, String(formData.get("batchName") ?? "").trim()],
    );
    batchId = batch.rows[0]?.id ?? null;
  }

  await query(
    `
      INSERT INTO placement.aptitude_test_assignments (
        tenant_id,
        test_id,
        assigned_by,
        assignment_scope,
        department_id,
        batch_id,
        student_user_id,
        due_at
      )
      VALUES ($1, $2, $3, $4::placement.assignment_scope, $5, $6, $7, $8)
    `,
    [
      context.activeMembership.tenantId,
      testId,
      context.userId,
      assignmentScope,
      departmentId,
      batchId,
      String(formData.get("studentUserId") ?? "").trim() || null,
      String(formData.get("dueAt") ?? "").trim() || null,
    ],
  );

  return NextResponse.redirect(new URL("/admin/tests", request.url));
}
