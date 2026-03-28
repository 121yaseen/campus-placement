import { NextResponse } from "next/server";
import { query } from "@/server/db/pool";
import { recordUsageEvent } from "@/server/services/analytics";
import { createTenantInvite } from "@/server/services/invitations";
import { resolveRequestContext } from "@/server/services/request-context";

async function resolveDepartmentAndBatch(
  tenantId: string,
  departmentCode?: string | null,
  departmentName?: string | null,
  batchName?: string | null,
) {
  let departmentId: string | null = null;
  let batchId: string | null = null;

  if (departmentCode?.trim() && departmentName?.trim()) {
    const department = await query<{ id: string }>(
      `
        INSERT INTO placement.departments (tenant_id, code, name)
        VALUES ($1, $2, $3)
        ON CONFLICT (tenant_id, code)
        DO UPDATE SET name = EXCLUDED.name
        RETURNING id
      `,
      [tenantId, departmentCode.trim().toUpperCase(), departmentName.trim()],
    );
    departmentId = department.rows[0].id;
  }

  if (batchName?.trim()) {
    const batch = await query<{ id: string }>(
      `
        INSERT INTO placement.batches (tenant_id, department_id, name)
        VALUES ($1, $2, $3)
        ON CONFLICT (tenant_id, name)
        DO UPDATE SET department_id = COALESCE(EXCLUDED.department_id, placement.batches.department_id)
        RETURNING id
      `,
      [tenantId, departmentId, batchName.trim()],
    );
    batchId = batch.rows[0].id;
  }

  return { departmentId, batchId };
}

export async function POST(request: Request) {
  const context = await resolveRequestContext();
  if (!context?.activeMembership || context.activeMembership.role !== "college_admin") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const formData = await request.formData();
  const email = String(formData.get("email") ?? "").trim();
  const role =
    String(formData.get("role") ?? "student").trim() === "college_admin"
      ? "college_admin"
      : "student";

  if (!email) {
    return NextResponse.redirect(new URL("/admin/students", request.url));
  }

  try {
    const resolved = await resolveDepartmentAndBatch(
      context.activeMembership.tenantId,
      formData.get("departmentCode")?.toString() ?? null,
      formData.get("departmentName")?.toString() ?? null,
      formData.get("batchName")?.toString() ?? null,
    );

    await createTenantInvite({
      tenantId: context.activeMembership.tenantId,
      email,
      role,
      invitedByUserId: context.userId,
      departmentId: resolved.departmentId,
      batchId: resolved.batchId,
      source: "manual",
    });

    await recordUsageEvent({
      tenantId: context.activeMembership.tenantId,
      userId: context.userId,
      eventName: "student_invited",
      eventProperties: { email, role },
    });
  } catch (error) {
    console.error("Failed to create invite", error);
  }

  return NextResponse.redirect(new URL("/admin/students", request.url));
}
