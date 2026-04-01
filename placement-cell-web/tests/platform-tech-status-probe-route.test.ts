import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  resolveRequestContextMock,
  runTechStatusProbeMock,
} = vi.hoisted(() => ({
  resolveRequestContextMock: vi.fn(),
  runTechStatusProbeMock: vi.fn(),
}));

vi.mock("@/server/services/request-context", () => ({
  resolveRequestContext: resolveRequestContextMock,
}));

vi.mock("@/server/services/tech-status", () => ({
  runTechStatusProbe: runTechStatusProbeMock,
}));

import { POST } from "@/app/api/platform/tech-status/probe/route";

describe("POST /api/platform/tech-status/probe", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects non-platform callers", async () => {
    resolveRequestContextMock.mockResolvedValue({
      isPlatformAdmin: false,
    });

    const response = await POST(
      new Request("http://localhost:3000/api/platform/tech-status/probe", {
        method: "POST",
      }),
    );

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({ error: "Unauthorized" });
  });

  it("runs the probe and redirects back to the tech status page", async () => {
    resolveRequestContextMock.mockResolvedValue({
      isPlatformAdmin: true,
      userId: "user_123",
    });
    runTechStatusProbeMock.mockResolvedValue({
      sample_label: "harvard.wav",
    });

    const response = await POST(
      new Request("http://localhost:3000/api/platform/tech-status/probe", {
        method: "POST",
      }),
    );

    expect(runTechStatusProbeMock).toHaveBeenCalledWith("user_123");
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/platform/tech-status?probeStatus=completed&sampleLabel=harvard.wav",
    );
  });
});
