import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { LiveTechStatusProbeRoom } from "@/components/platform/live-tech-status-probe-room";
import { requirePageRole } from "@/server/guards/page";

export default async function PlatformLiveTechStatusProbePage({
  params,
}: {
  params: Promise<{ probeId: string }>;
}) {
  await requirePageRole("platform_admin");
  const { probeId } = await params;

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <Badge>Hinoun admin</Badge>
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-display text-4xl font-semibold">
              Live speech-end probe
            </h1>
            <Link
              href="/platform/tech-status"
              className="inline-flex h-10 items-center justify-center rounded-full border border-[var(--line)] bg-white/80 px-4 text-sm font-semibold text-[var(--ink-1)] transition hover:bg-white"
            >
              Back to tech status
            </Link>
          </div>
          <p className="max-w-4xl text-sm leading-7 text-[var(--ink-2)]">
            Probe <span className="font-mono text-xs">{probeId}</span> measures
            the true live path from your browser microphone through the room and
            worker, then back to the first audible agent audio on this browser.
          </p>
        </div>
      </div>

      <LiveTechStatusProbeRoom probeId={probeId} />
    </div>
  );
}
