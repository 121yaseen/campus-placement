import { beforeEach, describe, expect, it, vi } from "vitest";

const { resolveRequestContextMock, bulkImportStudentsMock, inviteStudentToTenantMock } =
  vi.hoisted(() => ({
    resolveRequestContextMock: vi.fn(),
    bulkImportStudentsMock: vi.fn(),
    inviteStudentToTenantMock: vi.fn(),
  }));

vi.mock("@/server/services/request-context", () => ({
  resolveRequestContext: resolveRequestContextMock,
}));

vi.mock("@/server/services/tenants", () => ({
  bulkImportStudents: bulkImportStudentsMock,
  inviteStudentToTenant: inviteStudentToTenantMock,
}));

import { POST } from "@/app/api/platform/imports/route";

describe("POST /api/platform/imports", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("invites a single student in manual mode", async () => {
    resolveRequestContextMock.mockResolvedValue({
      isPlatformAdmin: true,
      userId: "platform_user_123",
    });
    inviteStudentToTenantMock.mockResolvedValue({
      deliveryMode: "clerk_email",
    });

    const formData = new FormData();
    formData.set("mode", "manual");
    formData.set("tenantId", "tenant_123");
    formData.set("email", "student@alpha.edu");
    formData.set("departmentCode", "CSE");
    formData.set("departmentName", "Computer Science");
    formData.set("batchName", "2026");
    formData.set("graduationYear", "2026");

    const response = await POST(
      new Request("http://localhost:3000/api/platform/imports", {
        method: "POST",
        body: formData,
      }),
    );

    expect(inviteStudentToTenantMock).toHaveBeenCalledWith({
      tenantId: "tenant_123",
      email: "student@alpha.edu",
      createdByUserId: "platform_user_123",
      departmentCode: "CSE",
      departmentName: "Computer Science",
      batchName: "2026",
      graduationYear: "2026",
    });
    expect(bulkImportStudentsMock).not.toHaveBeenCalled();
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/platform/imports?mode=manual&status=invited&email=student%40alpha.edu",
    );
  });

  it("surfaces a manual invite link when Clerk delivery falls back", async () => {
    resolveRequestContextMock.mockResolvedValue({
      isPlatformAdmin: true,
      userId: "platform_user_123",
    });
    inviteStudentToTenantMock.mockResolvedValue({
      deliveryMode: "manual_link",
      acceptUrl: "http://localhost:3000/accept-invite/token_123",
      deliveryError: "Clerk rejected the redirect URL.",
    });

    const formData = new FormData();
    formData.set("mode", "manual");
    formData.set("tenantId", "tenant_123");
    formData.set("email", "student@alpha.edu");

    const response = await POST(
      new Request("http://localhost:3000/api/platform/imports", {
        method: "POST",
        body: formData,
      }),
    );

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/platform/imports?mode=manual&status=manual_link&email=student%40alpha.edu&acceptUrl=http%3A%2F%2Flocalhost%3A3000%2Faccept-invite%2Ftoken_123&message=Clerk+rejected+the+redirect+URL.",
    );
  });
});
