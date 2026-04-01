import { NextResponse } from "next/server";
import { resolveRequestContext } from "@/server/services/request-context";
import { createLiveTechStatusProbe } from "@/server/services/tech-status";

export const runtime = "nodejs";

export async function POST() {
  const context = await resolveRequestContext();
  if (!context?.isPlatformAdmin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const payload = await createLiveTechStatusProbe({
      triggeredByUserId: context.userId,
      participantName: context.fullName ?? "Platform admin",
      participantEmail: context.email ?? null,
    });

    return NextResponse.json(payload);
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to create live tech probe",
      },
      { status: 400 },
    );
  }
}
