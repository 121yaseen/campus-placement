import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { SpeechEndPathChart } from "@/components/dashboards/speech-end-path-chart";
import { StartLiveTechStatusProbeButton } from "@/components/platform/start-live-tech-status-probe-button";
import { requirePageRole } from "@/server/guards/page";
import { getPlatformTechStatusData } from "@/server/queries/platform";
import { getTechStatusProbeSampleAudioPath } from "@/server/services/tech-status";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function getSingleParam(
  params: Record<string, string | string[] | undefined>,
  key: string,
) {
  const value = params[key];
  return Array.isArray(value) ? value[0] : value;
}

function formatLatency(value: number) {
  if (!Number.isFinite(value) || value <= 0) {
    return "0 ms";
  }

  if (value >= 1_000) {
    return `${(value / 1_000).toFixed(value >= 10_000 ? 1 : 2)} s`;
  }

  return `${Math.round(value)} ms`;
}

function formatOptionalLatency(value: number | null | undefined) {
  if (value == null) {
    return "Unavailable";
  }

  return formatLatency(value);
}

function isClosedStatus(status: string | null | undefined) {
  return status === "completed" || status === "failed" || status === "abandoned";
}

function formatOptionalCount(value: number | null | undefined) {
  if (value == null || !Number.isFinite(value)) {
    return "Unavailable";
  }

  return value.toLocaleString();
}

export default async function PlatformTechStatusPage({
  searchParams,
}: {
  searchParams?: SearchParams;
}) {
  await requirePageRole("platform_admin");
  const data = await getPlatformTechStatusData();
  const sampleAudioPath = getTechStatusProbeSampleAudioPath();
  const chartPoints = [...data.recentSamples].slice(0, 12).reverse();
  const resolvedSearchParams = (await searchParams) ?? {};
  const probeStatus = getSingleParam(resolvedSearchParams, "probeStatus");
  const probeMessage = getSingleParam(resolvedSearchParams, "probeMessage");
  const sampleLabel = getSingleParam(resolvedSearchParams, "sampleLabel");

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <Badge>Hinoun admin</Badge>
        <div className="space-y-2">
          <h1 className="font-display text-4xl font-semibold">Speech-end tech status</h1>
          <p className="max-w-4xl text-sm leading-7 text-[var(--ink-2)]">
            The live probe measures the real browser microphone to first audible
            agent audio path. The session telemetry panels below show the
            server-side additive path from real interview turns: turn detection,
            STT finalization, LLM start, and TTS first byte.
          </p>
        </div>
      </div>

      {probeStatus === "completed" ? (
        <Card className="border-emerald-200 bg-emerald-50/80 p-6">
          <CardHeader>
            <CardTitle>Synthetic backend probe completed</CardTitle>
            <CardDescription>
              Backend probe finished successfully
              {sampleLabel ? ` using ${sampleLabel}` : ""}.
            </CardDescription>
          </CardHeader>
        </Card>
      ) : null}

      {probeStatus === "error" ? (
        <Card className="border-rose-200 bg-rose-50/80 p-6">
          <CardHeader>
            <CardTitle>Synthetic backend probe failed</CardTitle>
            <CardDescription>
              {probeMessage ?? "The synthetic backend probe could not be completed."}
            </CardDescription>
          </CardHeader>
        </Card>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="p-5">
          <CardHeader>
            <CardTitle className="text-base">Complete samples (24h)</CardTitle>
          </CardHeader>
          <CardContent className="text-3xl font-semibold">
            {data.headline.sampleCount24h}
          </CardContent>
        </Card>
        <Card className="p-5">
          <CardHeader>
            <CardTitle className="text-base">P50 total path</CardTitle>
          </CardHeader>
          <CardContent className="text-3xl font-semibold">
            {formatLatency(data.headline.p50TotalDelayMs)}
          </CardContent>
        </Card>
        <Card className="p-5">
          <CardHeader>
            <CardTitle className="text-base">P95 total path</CardTitle>
          </CardHeader>
          <CardContent className="text-3xl font-semibold">
            {formatLatency(data.headline.p95TotalDelayMs)}
          </CardContent>
        </Card>
        <Card className="p-5">
          <CardHeader>
            <CardTitle className="text-base">Incomplete samples (24h)</CardTitle>
          </CardHeader>
          <CardContent className="text-3xl font-semibold">
            {data.headline.incompleteSampleCount24h}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">
        <Card className="p-6">
          <CardHeader>
            <CardTitle>Recent additive server path</CardTitle>
            <CardDescription>
              Latest fully captured interview responses, stacked by server-side latency stage.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {chartPoints.length ? (
              <SpeechEndPathChart points={chartPoints} />
            ) : (
              <div className="rounded-3xl border border-dashed border-[var(--line)] bg-white/70 p-6 text-sm text-[var(--ink-2)]">
                No complete speech-end samples have been recorded yet.
              </div>
            )}
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card className="p-6">
            <CardHeader>
              <CardTitle>Live room probe</CardTitle>
              <CardDescription>
                Force a true end-to-end measurement using your live microphone and browser audio.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-4 text-sm text-[var(--ink-2)]">
                Measures the real path:
                <span className="font-semibold text-[var(--ink-1)]">
                  {" "}browser mic → LiveKit transport → agent STT/LLM/TTS → LiveKit return audio → browser playout
                </span>
              </div>
              <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-4 text-sm text-[var(--ink-2)]">
                Use headphones if possible. The client measurement is based on
                local and remote audio analysers, so speaker echo can skew the
                turn-end boundary.
              </div>
              <StartLiveTechStatusProbeButton />
              {data.latestLiveProbe && !isClosedStatus(data.latestLiveProbe.status) ? (
                <Link
                  href={`/platform/tech-status/live-probe/${data.latestLiveProbe.probeId}`}
                  className="inline-flex h-11 w-full items-center justify-center rounded-full border border-[var(--line)] bg-white/80 px-4 text-sm font-semibold text-[var(--ink-1)] transition hover:bg-white"
                >
                  Resume current live probe
                </Link>
              ) : null}
            </CardContent>
          </Card>

          <Card className="p-6">
            <CardHeader>
              <CardTitle>Synthetic backend probe</CardTitle>
              <CardDescription>
                Backend smoke test using the configured sample WAV. Useful for provider health, not live UX.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-4">
                <div className="font-semibold">Probe input</div>
                <div className="mt-1 break-all text-sm text-[var(--ink-2)]">
                  {sampleAudioPath}
                </div>
              </div>
              <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-4 text-sm text-[var(--ink-2)]">
                This probe bypasses the browser and WebRTC path. Keep it for Azure
                STT/LLM/TTS health checks, not for user-perceived latency.
              </div>
              <form action="/api/platform/tech-status/probe" method="post">
                <FormSubmitButton pendingLabel="Running backend probe..." className="w-full">
                  Run backend probe
                </FormSubmitButton>
              </form>
            </CardContent>
          </Card>
        </div>
      </div>

      <Card className="p-6">
        <CardHeader>
          <CardTitle>Latest live room probe</CardTitle>
          <CardDescription>
            True browser-side speech-end measurement captured from the dedicated live probe room.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {data.latestLiveProbe ? (
            <div className="space-y-4">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div>
                  <div className="font-semibold">
                    {new Date(data.latestLiveProbe.createdAt).toLocaleString()}
                  </div>
                  <div className="text-sm text-[var(--ink-2)]">
                    Status: {data.latestLiveProbe.status}
                  </div>
                </div>
                <div className="flex flex-wrap gap-3">
                  {data.latestLiveProbe.clientTurnToFirstAudioMs != null ? (
                    <div className="rounded-full bg-[var(--surface-1)] px-4 py-2 text-sm font-semibold text-[var(--ink-1)]">
                      Client E2E {formatLatency(data.latestLiveProbe.clientTurnToFirstAudioMs)}
                    </div>
                  ) : null}
                  {data.latestLiveProbe.serverTotalDelayMs != null ? (
                    <div className="rounded-full bg-[var(--surface-1)] px-4 py-2 text-sm font-semibold text-[var(--ink-1)]">
                      Server {formatLatency(data.latestLiveProbe.serverTotalDelayMs)}
                    </div>
                  ) : null}
                  {!isClosedStatus(data.latestLiveProbe.status) ? (
                    <Link
                      href={`/platform/tech-status/live-probe/${data.latestLiveProbe.probeId}`}
                      className="inline-flex h-10 items-center justify-center rounded-full border border-[var(--line)] bg-white/80 px-4 text-sm font-semibold text-[var(--ink-1)] transition hover:bg-white"
                    >
                      Open live probe room
                    </Link>
                  ) : null}
                </div>
              </div>

              {data.latestLiveProbe.status === "completed" ? (
                <>
                  <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                    <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-4 text-sm">
                      <div className="text-[var(--ink-2)]">Turn detection</div>
                      <div className="mt-2 font-semibold text-[var(--ink-1)]">
                        {formatOptionalLatency(data.latestLiveProbe.turnDetectionDelayMs)}
                      </div>
                    </div>
                    <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-4 text-sm">
                      <div className="text-[var(--ink-2)]">STT finalization</div>
                      <div className="mt-2 font-semibold text-[var(--ink-1)]">
                        {formatOptionalLatency(data.latestLiveProbe.sttDelayMs)}
                      </div>
                    </div>
                    <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-4 text-sm">
                      <div className="text-[var(--ink-2)]">LLM start</div>
                      <div className="mt-2 font-semibold text-[var(--ink-1)]">
                        {formatOptionalLatency(data.latestLiveProbe.llmStartDelayMs)}
                      </div>
                    </div>
                    <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-4 text-sm">
                      <div className="text-[var(--ink-2)]">TTS first byte</div>
                      <div className="mt-2 font-semibold text-[var(--ink-1)]">
                        {formatOptionalLatency(data.latestLiveProbe.ttsFirstByteDelayMs)}
                      </div>
                    </div>
                  </div>

                  <div className="grid gap-3 md:grid-cols-3">
                    <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-4 text-sm">
                      <div className="text-[var(--ink-2)]">Sender RTT</div>
                      <div className="mt-2 font-semibold text-[var(--ink-1)]">
                        {formatOptionalLatency(data.latestLiveProbe.localRoundTripTimeMs)}
                      </div>
                    </div>
                    <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-4 text-sm">
                      <div className="text-[var(--ink-2)]">Receiver jitter</div>
                      <div className="mt-2 font-semibold text-[var(--ink-1)]">
                        {formatOptionalLatency(data.latestLiveProbe.receiverJitterMs)}
                      </div>
                    </div>
                    <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-4 text-sm">
                      <div className="text-[var(--ink-2)]">Packets lost / concealed samples</div>
                      <div className="mt-2 font-semibold text-[var(--ink-1)]">
                        {formatOptionalCount(data.latestLiveProbe.receiverPacketsLost)} /{" "}
                        {formatOptionalCount(data.latestLiveProbe.receiverConcealedSamples)}
                      </div>
                    </div>
                  </div>

                  {data.latestLiveProbe.transcriptExcerpt ? (
                    <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-4 text-sm text-[var(--ink-2)]">
                      <div className="mb-2 font-semibold text-[var(--ink-1)]">
                        Transcript excerpt
                      </div>
                      {data.latestLiveProbe.transcriptExcerpt}
                    </div>
                  ) : null}
                </>
              ) : data.latestLiveProbe.status === "failed" ||
                data.latestLiveProbe.status === "abandoned" ? (
                <div className="rounded-3xl border border-rose-200 bg-rose-50/80 p-4 text-sm text-rose-700">
                  {data.latestLiveProbe.errorMessage ??
                    "The live probe did not complete a full measurement."}
                </div>
              ) : (
                <div className="rounded-3xl border border-amber-200 bg-amber-50/80 p-4 text-sm text-amber-900">
                  This live probe is still running or waiting to finish. Reopen
                  the room to continue the measurement.
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-3xl border border-dashed border-[var(--line)] bg-white/70 p-6 text-sm text-[var(--ink-2)]">
              No live room probe has been run yet.
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="p-6">
        <CardHeader>
          <CardTitle>Stage latency summary (24h)</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {data.stageStats.map((stage) => (
            <div
              key={stage.stageKey}
              className="rounded-3xl border border-[var(--line)] bg-white/75 p-4"
            >
              <div className="text-sm font-semibold uppercase tracking-[0.14em] text-[var(--ink-2)]">
                {stage.stageLabel}
              </div>
              <div className="mt-4 space-y-2 text-sm text-[var(--ink-2)]">
                <div className="flex items-center justify-between gap-4">
                  <span>Avg</span>
                  <span className="font-semibold text-[var(--ink-1)]">{formatLatency(stage.avgDelayMs)}</span>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span>P50</span>
                  <span className="font-semibold text-[var(--ink-1)]">{formatLatency(stage.p50DelayMs)}</span>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span>P95</span>
                  <span className="font-semibold text-[var(--ink-1)]">{formatLatency(stage.p95DelayMs)}</span>
                </div>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card className="p-6">
        <CardHeader>
          <CardTitle>Recent speech-end samples</CardTitle>
          <CardDescription>
            Latest fully measured interview reply paths across tenants.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {data.recentSamples.length ? (
            data.recentSamples.map((sample) => (
              <div
                key={`${sample.sessionId}-${sample.speechId}`}
                className="rounded-3xl border border-[var(--line)] bg-white/75 p-4"
              >
                <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
                  <div>
                    <div className="font-semibold">
                      {sample.tenantName} • {sample.roleTitle}
                    </div>
                    <div className="text-sm text-[var(--ink-2)]">
                      {new Date(sample.capturedAt).toLocaleString()} • speech `{sample.speechId}`
                    </div>
                  </div>
                  <div className="text-lg font-semibold text-[var(--ink-1)]">
                    {formatLatency(sample.totalDelayMs)}
                  </div>
                </div>
                <div className="mt-4 grid gap-2 text-sm text-[var(--ink-2)] sm:grid-cols-2 xl:grid-cols-4">
                  <div>Turn detection: <span className="font-semibold text-[var(--ink-1)]">{formatLatency(sample.livekitEndpointingDelayMs)}</span></div>
                  <div>STT finalization: <span className="font-semibold text-[var(--ink-1)]">{formatLatency(sample.sttEndpointingDelayMs)}</span></div>
                  <div>LLM: <span className="font-semibold text-[var(--ink-1)]">{formatLatency(sample.llmStartDelayMs)}</span></div>
                  <div>TTS: <span className="font-semibold text-[var(--ink-1)]">{formatLatency(sample.ttsFirstByteDelayMs)}</span></div>
                </div>
              </div>
            ))
          ) : (
            <div className="rounded-3xl border border-dashed border-[var(--line)] bg-white/70 p-6 text-sm text-[var(--ink-2)]">
              No complete samples yet. Once the worker records `metrics_collected` events for interview turns,
              this page will populate automatically.
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card className="p-6">
          <CardHeader>
            <CardTitle>Recent live probes</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {data.recentLiveProbes.length ? (
              data.recentLiveProbes.map((probe) => (
                <div
                  key={probe.probeId}
                  className="rounded-3xl border border-[var(--line)] bg-white/75 p-4"
                >
                  <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
                    <div>
                      <div className="font-semibold">
                        {new Date(probe.createdAt).toLocaleString()}
                      </div>
                      <div className="text-sm text-[var(--ink-2)]">
                        {probe.status}
                      </div>
                    </div>
                    <div className="text-sm font-semibold text-[var(--ink-1)]">
                      {probe.clientTurnToFirstAudioMs != null
                        ? `Client ${formatLatency(probe.clientTurnToFirstAudioMs)}`
                        : probe.serverTotalDelayMs != null
                          ? `Server ${formatLatency(probe.serverTotalDelayMs)}`
                          : "Waiting for result"}
                    </div>
                  </div>
                  <div className="mt-3 text-sm text-[var(--ink-2)]">
                    RTT {formatOptionalLatency(probe.localRoundTripTimeMs)}
                  </div>
                </div>
              ))
            ) : (
              <div className="rounded-3xl border border-dashed border-[var(--line)] bg-white/70 p-6 text-sm text-[var(--ink-2)]">
                No live probe history yet.
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="p-6">
          <CardHeader>
            <CardTitle>Recent synthetic backend probes</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {data.recentProbes.length ? (
              data.recentProbes.map((probe) => (
                <div
                  key={probe.probeId}
                  className="rounded-3xl border border-[var(--line)] bg-white/75 p-4"
                >
                  <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
                    <div>
                      <div className="font-semibold">{probe.sampleLabel}</div>
                      <div className="text-sm text-[var(--ink-2)]">
                        {probe.status} • {new Date(probe.createdAt).toLocaleString()}
                      </div>
                    </div>
                    <div className="text-sm font-semibold text-[var(--ink-1)]">
                      {probe.status === "completed"
                        ? formatOptionalLatency(probe.totalDelayMs)
                        : probe.errorMessage ?? "Failed"}
                    </div>
                  </div>
                </div>
              ))
            ) : (
              <div className="rounded-3xl border border-dashed border-[var(--line)] bg-white/70 p-6 text-sm text-[var(--ink-2)]">
                No synthetic backend probe history yet.
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="p-6">
        <CardHeader>
          <CardTitle>Latest synthetic backend probe</CardTitle>
          <CardDescription>
            On-demand WAV-based backend measurement from the sample audio.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {data.latestProbe ? (
            <div className="space-y-4">
              <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
                <div>
                  <div className="font-semibold">
                    {data.latestProbe.sampleLabel} • {new Date(data.latestProbe.createdAt).toLocaleString()}
                  </div>
                  <div className="text-sm text-[var(--ink-2)]">
                    Status: {data.latestProbe.status}
                  </div>
                </div>
                <div className="text-lg font-semibold text-[var(--ink-1)]">
                  {formatOptionalLatency(data.latestProbe.totalDelayMs)}
                </div>
              </div>
              {data.latestProbe.status === "completed" ? (
                <>
                  <div className="grid gap-2 text-sm text-[var(--ink-2)] sm:grid-cols-2 xl:grid-cols-4">
                    <div>LiveKit proxy: <span className="font-semibold text-[var(--ink-1)]">{formatOptionalLatency(data.latestProbe.livekitEndpointingDelayMs)}</span></div>
                    <div>STT batch: <span className="font-semibold text-[var(--ink-1)]">{formatOptionalLatency(data.latestProbe.sttEndpointingDelayMs)}</span></div>
                    <div>LLM: <span className="font-semibold text-[var(--ink-1)]">{formatOptionalLatency(data.latestProbe.llmStartDelayMs)}</span></div>
                    <div>TTS: <span className="font-semibold text-[var(--ink-1)]">{formatOptionalLatency(data.latestProbe.ttsFirstByteDelayMs)}</span></div>
                  </div>
                  {data.latestProbe.totalDelayMs == null ? (
                    <div className="rounded-3xl border border-amber-200 bg-amber-50/80 p-4 text-sm text-amber-900">
                      STT was not measured for this backend probe because the configured Azure STT deployment could not be used.
                    </div>
                  ) : null}
                  {data.latestProbe.transcriptExcerpt ? (
                    <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-4 text-sm text-[var(--ink-2)]">
                      <div className="mb-2 font-semibold text-[var(--ink-1)]">Transcript excerpt</div>
                      {data.latestProbe.transcriptExcerpt}
                    </div>
                  ) : null}
                </>
              ) : (
                <div className="rounded-3xl border border-rose-200 bg-rose-50/80 p-4 text-sm text-rose-700">
                  {data.latestProbe.errorMessage ?? "Probe failed."}
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-3xl border border-dashed border-[var(--line)] bg-white/70 p-6 text-sm text-[var(--ink-2)]">
              No synthetic backend probe has been run yet.
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
