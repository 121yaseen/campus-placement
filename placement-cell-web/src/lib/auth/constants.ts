export const ACTIVE_TENANT_COOKIE = "placement_active_tenant";

export const APP_ROLES = {
  PLATFORM_ADMIN: "platform_admin",
  COLLEGE_ADMIN: "college_admin",
  STUDENT: "student",
} as const;

export type AppRole = (typeof APP_ROLES)[keyof typeof APP_ROLES];
