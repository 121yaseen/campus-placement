import { beforeEach, describe, expect, it, vi } from "vitest";

const { resolveRequestContextMock, submitAptitudeAttemptMock } = vi.hoisted(() => ({
  resolveRequestContextMock: vi.fn(),
  submitAptitudeAttemptMock: vi.fn(),
}));

vi.mock("@/server/services/request-context", () => ({
  resolveRequestContext: resolveRequestContextMock,
}));

vi.mock("@/server/queries/student", () => ({
  submitAptitudeAttempt: submitAptitudeAttemptMock,
}));

import { PATCH } from "@/app/api/aptitude/attempts/[attemptId]/route";

describe("PATCH /api/aptitude/attempts/[attemptId]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects unauthenticated or non-student callers", async () => {
    resolveRequestContextMock.mockResolvedValue(null);

    const response = await PATCH(
      new Request("http://localhost:3000/api/aptitude/attempts/attempt_123", {
        method: "PATCH",
        body: JSON.stringify({ action: "submit" }),
        headers: { "content-type": "application/json" },
      }),
      { params: Promise.resolve({ attemptId: "attempt_123" }) },
    );

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({ error: "Unauthorized" });
  });

  it("rejects unsupported actions", async () => {
    resolveRequestContextMock.mockResolvedValue({
      userId: "user_123",
      activeMembership: { tenantId: "tenant_123", role: "student" },
    });

    const response = await PATCH(
      new Request("http://localhost:3000/api/aptitude/attempts/attempt_123", {
        method: "PATCH",
        body: JSON.stringify({ action: "archive" }),
        headers: { "content-type": "application/json" },
      }),
      { params: Promise.resolve({ attemptId: "attempt_123" }) },
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      error: "Unsupported action",
    });
  });

  it("submits the attempt and returns the computed result", async () => {
    resolveRequestContextMock.mockResolvedValue({
      userId: "user_123",
      activeMembership: { tenantId: "tenant_123", role: "student" },
    });
    submitAptitudeAttemptMock.mockResolvedValue({
      scorePercent: 84,
      correctCount: 21,
      totalQuestions: 25,
      weakAreaTags: ["ratios"],
    });

    const response = await PATCH(
      new Request("http://localhost:3000/api/aptitude/attempts/attempt_123", {
        method: "PATCH",
        body: JSON.stringify({ action: "submit" }),
        headers: { "content-type": "application/json" },
      }),
      { params: Promise.resolve({ attemptId: "attempt_123" }) },
    );

    expect(submitAptitudeAttemptMock).toHaveBeenCalledWith(
      "tenant_123",
      "user_123",
      "attempt_123",
    );
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      ok: true,
      result: {
        scorePercent: 84,
        correctCount: 21,
        totalQuestions: 25,
        weakAreaTags: ["ratios"],
      },
    });
  });
});
