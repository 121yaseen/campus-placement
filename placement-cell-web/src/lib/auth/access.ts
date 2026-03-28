import type { AppRole } from "@/lib/auth/constants";
import type { RequestContext } from "@/types/domain";

export function getDefaultSignedInPath(context: RequestContext) {
  if (context.isPlatformAdmin) {
    return "/platform/dashboard";
  }

  if (!context.activeMembership) {
    return "/select-tenant";
  }

  if (context.activeMembership?.role === "college_admin") {
    return "/admin/dashboard";
  }

  return "/student/dashboard";
}

export function hasRole(context: RequestContext, role: AppRole) {
  if (role === "platform_admin") {
    return context.isPlatformAdmin;
  }

  return context.activeMembership?.role === role;
}
