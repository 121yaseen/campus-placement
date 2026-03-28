import type { AppRole } from "@/lib/auth/constants";

export type TenantMembership = {
  membershipId: string;
  tenantId: string;
  tenantName: string;
  tenantSlug: string;
  role: Exclude<AppRole, "platform_admin">;
  status: "active" | "invited" | "suspended";
};

export type RequestContext = {
  clerkUserId: string;
  userId: string;
  email: string | null;
  fullName: string | null;
  isPlatformAdmin: boolean;
  memberships: TenantMembership[];
  activeMembership: TenantMembership | null;
};
