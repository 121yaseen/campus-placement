import { describe, expect, it } from "vitest";

import {
  buildSpeechEndPathChartData,
  toLatencyMs,
} from "@/components/dashboards/speech-end-path-chart";

describe("toLatencyMs", () => {
  it("normalizes string values from postgres", () => {
    expect(toLatencyMs("123.456")).toBe(123.5);
  });

  it("falls back to zero for invalid values", () => {
    expect(toLatencyMs("not-a-number")).toBe(0);
    expect(toLatencyMs(-5)).toBe(0);
  });
});

describe("buildSpeechEndPathChartData", () => {
  it("maps recent samples into stacked chart rows", () => {
    expect(
      buildSpeechEndPathChartData([
        {
          capturedAt: "2026-03-29T10:30:00",
          livekitEndpointingDelayMs: "120.12",
          sttEndpointingDelayMs: 240,
          llmStartDelayMs: "360.89",
          ttsFirstByteDelayMs: 480.34,
        },
      ]),
    ).toEqual([
      {
        label: "29 Mar 10:30",
        livekit: 120.1,
        stt: 240,
        llm: 360.9,
        tts: 480.3,
      },
    ]);
  });
});
