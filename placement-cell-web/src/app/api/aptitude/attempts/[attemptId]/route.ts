import { NextResponse } from "next/server";
import { resolveRequestContext } from "@/server/services/request-context";
import { submitAptitudeAttempt } from "@/server/queries/student";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ attemptId: string }> },
) {
  const context = await resolveRequestContext();
  if (!context?.activeMembership || context.activeMembership.role !== "student") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { attemptId } = await params;
  const body = (await request.json()) as { action?: string };
  if (body.action !== "submit") {
    return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
  }

  try {
    const result = await submitAptitudeAttempt(
      context.activeMembership.tenantId,
      context.userId,
      attemptId,
    );
    return NextResponse.json({ ok: true, result });
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Failed to submit attempt",
      },
      { status: 400 },
    );
  }
}
