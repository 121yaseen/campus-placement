"use client";

import { format } from "date-fns";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

type ReadinessPoint = {
  createdAt: string;
  readinessScore: number | string;
};

type ReadinessTrendChartProps = {
  points: ReadinessPoint[];
};

export function normalizeReadinessScore(score: number | string) {
  const numericScore =
    typeof score === "number" ? score : Number.parseFloat(score);

  if (!Number.isFinite(numericScore)) {
    return 0;
  }

  return Number(numericScore.toFixed(1));
}

export function ReadinessTrendChart({
  points,
}: ReadinessTrendChartProps) {
  const data = points.map((point) => ({
    label: format(new Date(point.createdAt), "dd MMM"),
    score: normalizeReadinessScore(point.readinessScore),
  }));

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data}>
          <CartesianGrid stroke="rgba(16,34,40,0.08)" vertical={false} />
          <XAxis
            dataKey="label"
            tickLine={false}
            axisLine={false}
            tick={{ fill: "#39535b", fontSize: 12 }}
          />
          <YAxis
            domain={[0, 100]}
            tickLine={false}
            axisLine={false}
            tick={{ fill: "#39535b", fontSize: 12 }}
          />
          <Tooltip />
          <Line
            type="monotone"
            dataKey="score"
            stroke="#0f766e"
            strokeWidth={3}
            dot={{ r: 4 }}
            activeDot={{ r: 6 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
