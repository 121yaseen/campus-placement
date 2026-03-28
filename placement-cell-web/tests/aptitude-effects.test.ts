import { beforeEach, describe, expect, it, vi } from "vitest";

const { recordReadinessSnapshotMock, recordUsageEventMock } = vi.hoisted(() => ({
  recordReadinessSnapshotMock: vi.fn(),
  recordUsageEventMock: vi.fn(),
}));

vi.mock("@/server/services/analytics", () => ({
  recordReadinessSnapshot: recordReadinessSnapshotMock,
  recordUsageEvent: recordUsageEventMock,
}));

import { recordAptitudeAttemptCompletionEffects } from "@/server/services/aptitude-effects";

describe("recordAptitudeAttemptCompletionEffects", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("writes readiness and product events from an aptitude submission", async () => {
    await recordAptitudeAttemptCompletionEffects({
      tenantId: "tenant_123",
      userId: "user_123",
      attemptId: "attempt_123",
      testId: "test_123",
      title: "Quant Sprint",
      outcome: {
        correctCount: 8,
        totalQuestions: 10,
        scorePercent: 80,
        weakAreaTags: ["speed", "accuracy"],
      },
    });

    expect(recordReadinessSnapshotMock).toHaveBeenCalledWith({
      tenantId: "tenant_123",
      studentUserId: "user_123",
      sourceType: "aptitude_attempt",
      sourceId: "attempt_123",
      readinessScore: 80,
      aptitudeScore: 80,
      summary: {
        title: "Quant Sprint",
        weakAreaTags: ["speed", "accuracy"],
      },
    });

    expect(recordUsageEventMock).toHaveBeenCalledWith({
      tenantId: "tenant_123",
      userId: "user_123",
      eventName: "aptitude_test_completed",
      eventProperties: {
        attemptId: "attempt_123",
        testId: "test_123",
        scorePercent: 80,
      },
    });
  });
});
