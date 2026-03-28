import "server-only";

import { redirect } from "next/navigation";
import type { AppRole } from "@/lib/auth/constants";
import { getDefaultSignedInPath, hasRole } from "@/lib/auth/access";
import { resolveRequestContext } from "@/server/services/request-context";

export async function requirePageRole(...roles: AppRole[]) {
  const context = await resolveRequestContext();

  if (!context) {
    redirect("/sign-in");
  }

  if (roles.some((role) => hasRole(context, role))) {
    return context;
  }

  redirect(getDefaultSignedInPath(context));
}

export async function requireSignedInPage() {
  const context = await resolveRequestContext();

  if (!context) {
    redirect("/sign-in");
  }

  return context;
}
