import { NextResponse } from "next/server";
import { resolveRequestContext } from "@/server/services/request-context";
import { getLiveTechStatusProbeConnectionDetails } from "@/server/services/tech-status";

export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{
    probeId: string;
  }>;
};

export async function POST(_: Request, context: RouteContext) {
  const requestContext = await resolveRequestContext();
  if (!requestContext?.isPlatformAdmin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { probeId } = await context.params;

  try {
    const payload = await getLiveTechStatusProbeConnectionDetails({
      probeId,
      participantName: requestContext.fullName ?? "Platform admin",
      participantEmail: requestContext.email ?? null,
    });

    return NextResponse.json(payload);
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to prepare live tech probe connection",
      },
      { status: 400 },
    );
  }
}
