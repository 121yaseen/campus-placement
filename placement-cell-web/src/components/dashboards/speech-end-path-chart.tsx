"use client";

import { format } from "date-fns";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

type SpeechEndPathPoint = {
  capturedAt: string;
  livekitEndpointingDelayMs: number | string;
  sttEndpointingDelayMs: number | string;
  llmStartDelayMs: number | string;
  ttsFirstByteDelayMs: number | string;
};

type SpeechEndPathChartProps = {
  points: SpeechEndPathPoint[];
};

export function toLatencyMs(value: number | string | null | undefined) {
  const numericValue =
    typeof value === "number" ? value : Number.parseFloat(value ?? "");

  if (!Number.isFinite(numericValue) || numericValue < 0) {
    return 0;
  }

  return Number(numericValue.toFixed(1));
}

export function buildSpeechEndPathChartData(points: SpeechEndPathPoint[]) {
  return points.map((point) => ({
    label: format(new Date(point.capturedAt), "dd MMM HH:mm"),
    livekit: toLatencyMs(point.livekitEndpointingDelayMs),
    stt: toLatencyMs(point.sttEndpointingDelayMs),
    llm: toLatencyMs(point.llmStartDelayMs),
    tts: toLatencyMs(point.ttsFirstByteDelayMs),
  }));
}

export function SpeechEndPathChart({ points }: SpeechEndPathChartProps) {
  const data = buildSpeechEndPathChartData(points);

  return (
    <div className="h-80 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 8 }}>
          <CartesianGrid stroke="rgba(16,34,40,0.08)" vertical={false} />
          <XAxis
            dataKey="label"
            tickLine={false}
            axisLine={false}
            tick={{ fill: "#39535b", fontSize: 12 }}
            minTickGap={24}
          />
          <YAxis
            tickLine={false}
            axisLine={false}
            tick={{ fill: "#39535b", fontSize: 12 }}
            tickFormatter={(value) => `${Math.round(value)} ms`}
          />
          <Tooltip
            formatter={(value) => {
              const numericValue = Array.isArray(value)
                ? Number(value[0])
                : Number(value);

              return `${(Number.isFinite(numericValue) ? numericValue : 0).toFixed(1)} ms`;
            }}
          />
          <Legend />
          <Bar dataKey="livekit" stackId="latency" fill="#0f766e" name="Turn detection" radius={[6, 6, 0, 0]} />
          <Bar dataKey="stt" stackId="latency" fill="#0ea5a5" name="STT finalization" />
          <Bar dataKey="llm" stackId="latency" fill="#f59e0b" name="LLM start" />
          <Bar dataKey="tts" stackId="latency" fill="#7c3aed" name="TTS first byte" />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
