import { beforeEach, describe, expect, it, vi } from "vitest";

const { resolveRequestContextMock, queryMock } = vi.hoisted(() => ({
  resolveRequestContextMock: vi.fn(),
  queryMock: vi.fn(),
}));

vi.mock("@/server/services/request-context", () => ({
  resolveRequestContext: resolveRequestContextMock,
}));

vi.mock("@/server/db/pool", () => ({
  query: queryMock,
}));

import { POST } from "@/app/api/admin/tests/assignments/route";

describe("POST /api/admin/tests/assignments", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects non-college-admin callers", async () => {
    resolveRequestContextMock.mockResolvedValue(null);

    const response = await POST(
      new Request("http://localhost:3000/api/admin/tests/assignments", {
        method: "POST",
        body: new FormData(),
      }),
    );

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({ error: "Unauthorized" });
  });

  it("creates an assignment and redirects back to the tests page", async () => {
    resolveRequestContextMock.mockResolvedValue({
      userId: "admin_123",
      activeMembership: {
        tenantId: "tenant_123",
        role: "college_admin",
      },
    });
    queryMock
      .mockResolvedValueOnce({ rows: [{ id: "department_123" }] })
      .mockResolvedValueOnce({ rows: [{ id: "batch_123" }] })
      .mockResolvedValueOnce({ rows: [] });

    const formData = new FormData();
    formData.set("assignmentScope", "batch");
    formData.set("testId", "test_123");
    formData.set("departmentCode", "CSE");
    formData.set("batchName", "2026");
    formData.set("studentUserId", "");
    formData.set("dueAt", "2026-04-01T12:00:00.000Z");

    const response = await POST(
      new Request("http://localhost:3000/api/admin/tests/assignments", {
        method: "POST",
        body: formData,
      }),
    );

    expect(queryMock).toHaveBeenCalledTimes(3);
    expect(queryMock).toHaveBeenLastCalledWith(
      expect.stringContaining("INSERT INTO placement.aptitude_test_assignments"),
      [
        "tenant_123",
        "test_123",
        "admin_123",
        "batch",
        "department_123",
        "batch_123",
        null,
        "2026-04-01T12:00:00.000Z",
      ],
    );
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/admin/tests",
    );
  });
});
