import "server-only";

import { auth, currentUser } from "@clerk/nextjs/server";
import { cookies } from "next/headers";
import { ACTIVE_TENANT_COOKIE } from "@/lib/auth/constants";
import { getDefaultSignedInPath, hasRole } from "@/lib/auth/access";
import type { RequestContext } from "@/types/domain";
import {
  getMembershipsForUser,
  getPlatformAdminFlag,
  syncPlacementUserIdentity,
} from "@/server/queries/auth";

export async function resolveRequestContext(): Promise<RequestContext | null> {
  const { userId: clerkUserId } = await auth();
  if (!clerkUserId) {
    return null;
  }

  const clerkUser = await currentUser();
  const email =
    clerkUser?.emailAddresses.find(
      (address) => address.id === clerkUser.primaryEmailAddressId,
    )?.emailAddress ??
    clerkUser?.emailAddresses[0]?.emailAddress ??
    null;
  const fullName =
    clerkUser?.fullName ||
    [clerkUser?.firstName, clerkUser?.lastName].filter(Boolean).join(" ") ||
    null;
  const avatarUrl = clerkUser?.imageUrl ?? null;

  const userId = await syncPlacementUserIdentity({
    clerkUserId,
    email,
    fullName,
    avatarUrl,
  });
  const [memberships, isPlatformAdmin] = await Promise.all([
    getMembershipsForUser(userId),
    getPlatformAdminFlag(userId),
  ]);

  const cookieStore = await cookies();
  const selectedTenantId = cookieStore.get(ACTIVE_TENANT_COOKIE)?.value;
  const activeMembership =
    memberships.find(
      (membership) =>
        membership.tenantId === selectedTenantId && membership.status === "active",
    ) ??
    memberships.find((membership) => membership.status === "active") ??
    null;

  return {
    clerkUserId,
    userId,
    email,
    fullName,
    isPlatformAdmin,
    memberships,
    activeMembership,
  };
}

export { getDefaultSignedInPath, hasRole };
