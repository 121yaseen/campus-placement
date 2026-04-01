import { NextResponse } from "next/server";
import { resolveRequestContext } from "@/server/services/request-context";
import {
  getLiveTechStatusProbe,
  updateLiveTechStatusProbeClient,
} from "@/server/services/tech-status";

export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{
    probeId: string;
  }>;
};

type PatchBody = {
  status?: "connected" | "measuring" | "abandoned";
  connectedAt?: string | null;
  audioEnabledAt?: string | null;
  clientTurnStartedAt?: string | null;
  clientTurnEndedAt?: string | null;
  clientFirstAgentAudioAt?: string | null;
  clientTurnToFirstAudioSeconds?: number | null;
  localRoundTripTimeSeconds?: number | null;
  receiverJitterSeconds?: number | null;
  receiverPacketsLost?: number | null;
  receiverConcealedSamples?: number | null;
  probeMeta?: Record<string, unknown>;
  errorMessage?: string | null;
};

export async function GET(_: Request, context: RouteContext) {
  const requestContext = await resolveRequestContext();
  if (!requestContext?.isPlatformAdmin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { probeId } = await context.params;
  const probe = await getLiveTechStatusProbe(probeId);

  if (!probe) {
    return NextResponse.json({ error: "Live tech probe not found" }, { status: 404 });
  }

  return NextResponse.json(probe);
}

export async function PATCH(request: Request, context: RouteContext) {
  const requestContext = await resolveRequestContext();
  if (!requestContext?.isPlatformAdmin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { probeId } = await context.params;
  const body = (await request.json()) as PatchBody;

  try {
    const payload = await updateLiveTechStatusProbeClient(probeId, {
      status: body.status,
      connectedAt: body.connectedAt,
      audioEnabledAt: body.audioEnabledAt,
      clientTurnStartedAt: body.clientTurnStartedAt,
      clientTurnEndedAt: body.clientTurnEndedAt,
      clientFirstAgentAudioAt: body.clientFirstAgentAudioAt,
      clientTurnToFirstAudioSeconds: body.clientTurnToFirstAudioSeconds,
      localRoundTripTimeSeconds: body.localRoundTripTimeSeconds,
      receiverJitterSeconds: body.receiverJitterSeconds,
      receiverPacketsLost: body.receiverPacketsLost,
      receiverConcealedSamples: body.receiverConcealedSamples,
      probeMeta: body.probeMeta,
      errorMessage: body.errorMessage,
    });

    return NextResponse.json(payload ?? { probeId, status: "unknown" });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to update live tech probe",
      },
      { status: 400 },
    );
  }
}
