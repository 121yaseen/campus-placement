import { describe, expect, it } from "vitest";

import { APP_ROLES } from "@/lib/auth/constants";
import { getDefaultSignedInPath, hasRole } from "@/lib/auth/access";
import type { RequestContext } from "@/types/domain";

function createContext(
  overrides: Partial<RequestContext> = {},
): RequestContext {
  return {
    clerkUserId: "clerk_123",
    userId: "user_123",
    email: "student@example.com",
    fullName: "Student Example",
    isPlatformAdmin: false,
    memberships: [],
    activeMembership: null,
    ...overrides,
  };
}

describe("auth access helpers", () => {
  it("prefers the platform dashboard for platform admins", () => {
    expect(
      getDefaultSignedInPath(createContext({ isPlatformAdmin: true })),
    ).toBe("/platform/dashboard");
  });

  it("sends multi-tenant users without an active membership to selection", () => {
    expect(
      getDefaultSignedInPath(
        createContext({
          memberships: [
            {
              membershipId: "m1",
              tenantId: "t1",
              tenantName: "Alpha College",
              tenantSlug: "alpha-college",
              role: "student",
              status: "active",
            },
            {
              membershipId: "m2",
              tenantId: "t2",
              tenantName: "Beta College",
              tenantSlug: "beta-college",
              role: "college_admin",
              status: "active",
            },
          ],
        }),
      ),
    ).toBe("/select-tenant");
  });

  it("sends users with no active memberships to selection instead of a dashboard loop", () => {
    expect(getDefaultSignedInPath(createContext())).toBe("/select-tenant");
  });

  it("routes active college admins to the admin dashboard", () => {
    expect(
      getDefaultSignedInPath(
        createContext({
          memberships: [
            {
              membershipId: "m1",
              tenantId: "t1",
              tenantName: "Alpha College",
              tenantSlug: "alpha-college",
              role: "college_admin",
              status: "active",
            },
          ],
          activeMembership: {
            membershipId: "m1",
            tenantId: "t1",
            tenantName: "Alpha College",
            tenantSlug: "alpha-college",
            role: "college_admin",
            status: "active",
          },
        }),
      ),
    ).toBe("/admin/dashboard");
  });

  it("matches platform and tenant-scoped roles correctly", () => {
    const context = createContext({
      memberships: [
        {
          membershipId: "m1",
          tenantId: "t1",
          tenantName: "Alpha College",
          tenantSlug: "alpha-college",
          role: "student",
          status: "active",
        },
      ],
      activeMembership: {
        membershipId: "m1",
        tenantId: "t1",
        tenantName: "Alpha College",
        tenantSlug: "alpha-college",
        role: "student",
        status: "active",
      },
    });

    expect(hasRole(context, APP_ROLES.STUDENT)).toBe(true);
    expect(hasRole(context, APP_ROLES.COLLEGE_ADMIN)).toBe(false);
    expect(hasRole(context, APP_ROLES.PLATFORM_ADMIN)).toBe(false);
  });
});
