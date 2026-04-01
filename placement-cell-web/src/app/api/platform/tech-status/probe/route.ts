import { NextResponse } from "next/server";
import { resolveRequestContext } from "@/server/services/request-context";
import { runTechStatusProbe } from "@/server/services/tech-status";

export const runtime = "nodejs";

function buildRedirectUrl(
  requestUrl: string,
  params: Record<string, string | undefined>,
) {
  const url = new URL("/platform/tech-status", requestUrl);

  for (const [key, value] of Object.entries(params)) {
    if (value) {
      url.searchParams.set(key, value);
    }
  }

  return url;
}

export async function POST(request: Request) {
  const context = await resolveRequestContext();
  if (!context?.isPlatformAdmin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const result = await runTechStatusProbe(context.userId);

    return NextResponse.redirect(
      buildRedirectUrl(request.url, {
        probeStatus: "completed",
        sampleLabel: result.sample_label,
      }),
    );
  } catch (error) {
    return NextResponse.redirect(
      buildRedirectUrl(request.url, {
        probeStatus: "error",
        probeMessage:
          error instanceof Error ? error.message : "Tech status probe failed.",
      }),
    );
  }
}
