import { NextResponse } from "next/server";
import { resolveRequestContext } from "@/server/services/request-context";
import { createAptitudeAttempt } from "@/server/queries/student";

export async function POST(request: Request) {
  const context = await resolveRequestContext();
  if (!context?.activeMembership || context.activeMembership.role !== "student") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await request.json()) as { testId?: string };
  if (!body.testId) {
    return NextResponse.json({ error: "Missing testId" }, { status: 400 });
  }

  try {
    const attemptId = await createAptitudeAttempt(
      context.activeMembership.tenantId,
      context.userId,
      body.testId,
    );

    return NextResponse.json({ attemptId });
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Failed to create attempt",
      },
      { status: 400 },
    );
  }
}
