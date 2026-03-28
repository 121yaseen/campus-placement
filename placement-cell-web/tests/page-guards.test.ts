import { beforeEach, describe, expect, it, vi } from "vitest";

const { redirectMock, resolveRequestContextMock } = vi.hoisted(() => ({
  redirectMock: vi.fn((path: string) => {
    throw new Error(`REDIRECT:${path}`);
  }),
  resolveRequestContextMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: redirectMock,
}));

vi.mock("@/server/services/request-context", () => ({
  resolveRequestContext: resolveRequestContextMock,
}));

import { requirePageRole, requireSignedInPage } from "@/server/guards/page";

describe("page guards", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("redirects anonymous users to sign-in", async () => {
    resolveRequestContextMock.mockResolvedValue(null);

    await expect(requireSignedInPage()).rejects.toThrow("REDIRECT:/sign-in");
  });

  it("returns the context when the requested role matches", async () => {
    const context = {
      clerkUserId: "clerk_123",
      userId: "user_123",
      email: "student@example.com",
      fullName: "Student Example",
      isPlatformAdmin: false,
      memberships: [
        {
          membershipId: "membership_123",
          tenantId: "tenant_123",
          tenantName: "Alpha College",
          tenantSlug: "alpha-college",
          role: "student",
          status: "active",
        },
      ],
      activeMembership: {
        membershipId: "membership_123",
        tenantId: "tenant_123",
        tenantName: "Alpha College",
        tenantSlug: "alpha-college",
        role: "student",
        status: "active",
      },
    };

    resolveRequestContextMock.mockResolvedValue(context);

    await expect(requirePageRole("student")).resolves.toEqual(context);
  });

  it("redirects signed-in users to their default dashboard when role mismatches", async () => {
    resolveRequestContextMock.mockResolvedValue({
      clerkUserId: "clerk_123",
      userId: "user_123",
      email: "student@example.com",
      fullName: "Student Example",
      isPlatformAdmin: false,
      memberships: [
        {
          membershipId: "membership_123",
          tenantId: "tenant_123",
          tenantName: "Alpha College",
          tenantSlug: "alpha-college",
          role: "student",
          status: "active",
        },
      ],
      activeMembership: {
        membershipId: "membership_123",
        tenantId: "tenant_123",
        tenantName: "Alpha College",
        tenantSlug: "alpha-college",
        role: "student",
        status: "active",
      },
    });

    await expect(requirePageRole("college_admin")).rejects.toThrow(
      "REDIRECT:/student/dashboard",
    );
  });
});
