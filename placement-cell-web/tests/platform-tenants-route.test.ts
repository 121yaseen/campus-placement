import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  resolveRequestContextMock,
  createTenantWithAdminInviteMock,
  recordUsageEventMock,
} = vi.hoisted(() => ({
  resolveRequestContextMock: vi.fn(),
  createTenantWithAdminInviteMock: vi.fn(),
  recordUsageEventMock: vi.fn(),
}));

vi.mock("@/server/services/request-context", () => ({
  resolveRequestContext: resolveRequestContextMock,
}));

vi.mock("@/server/services/tenants", () => ({
  createTenantWithAdminInvite: createTenantWithAdminInviteMock,
}));

vi.mock("@/server/services/analytics", () => ({
  recordUsageEvent: recordUsageEventMock,
}));

import { POST } from "@/app/api/platform/tenants/route";

describe("POST /api/platform/tenants", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects non-platform callers", async () => {
    resolveRequestContextMock.mockResolvedValue({
      isPlatformAdmin: false,
    });

    const response = await POST(
      new Request("http://localhost:3000/api/platform/tenants", {
        method: "POST",
        body: new FormData(),
      }),
    );

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({ error: "Unauthorized" });
  });

  it("creates a tenant, records analytics, and redirects", async () => {
    resolveRequestContextMock.mockResolvedValue({
      isPlatformAdmin: true,
      userId: "user_123",
    });
    createTenantWithAdminInviteMock.mockResolvedValue({
      tenantId: "tenant_123",
      slug: "alpha-college",
    });

    const formData = new FormData();
    formData.set("name", "Alpha College");
    formData.set("slug", "alpha-college");
    formData.set("adminEmail", "admin@alpha.edu");

    const response = await POST(
      new Request("http://localhost:3000/api/platform/tenants", {
        method: "POST",
        body: formData,
      }),
    );

    expect(createTenantWithAdminInviteMock).toHaveBeenCalledWith({
      name: "Alpha College",
      slug: "alpha-college",
      adminEmail: "admin@alpha.edu",
      createdByUserId: "user_123",
    });
    expect(recordUsageEventMock).toHaveBeenCalledWith({
      eventName: "tenant_created",
      userId: "user_123",
      tenantId: "tenant_123",
      eventProperties: { slug: "alpha-college" },
    });
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/platform/colleges/tenant_123",
    );
  });
});
