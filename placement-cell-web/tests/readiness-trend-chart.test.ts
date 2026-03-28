import { describe, expect, it } from "vitest";

import { normalizeReadinessScore } from "@/components/dashboards/readiness-trend-chart";

describe("normalizeReadinessScore", () => {
  it("supports postgres numeric strings", () => {
    expect(normalizeReadinessScore("72.666")).toBe(72.7);
  });

  it("returns 0 for invalid scores", () => {
    expect(normalizeReadinessScore("not-a-number")).toBe(0);
  });
});
