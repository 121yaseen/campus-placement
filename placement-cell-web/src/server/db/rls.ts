import type { AppRole } from "@/lib/auth/constants";

export type PlacementRlsContext = {
  userId?: string | null;
  tenantId?: string | null;
  role?: AppRole | "authenticated" | "service_role" | string | null;
  isPlatformAdmin?: boolean;
  extraClaims?: Record<string, unknown>;
};

type Queryable = {
  query: (text: string, params?: unknown[]) => Promise<unknown>;
};

export function buildPlacementJwtClaims(context: PlacementRlsContext) {
  const role = context.role ?? "authenticated";
  const isPlatformAdmin = Boolean(context.isPlatformAdmin);

  return JSON.stringify({
    ...(context.extraClaims ?? {}),
    role,
    sub: context.userId ?? null,
    placement_tenant_id: context.tenantId ?? null,
    placement_role: role,
    placement_is_platform_admin: isPlatformAdmin,
    app_metadata: {
      placement_tenant_id: context.tenantId ?? null,
      placement_role: role,
      placement_is_platform_admin: isPlatformAdmin,
    },
  });
}

export async function applyPlacementRlsContext(
  client: Queryable,
  context?: PlacementRlsContext,
) {
  if (!context) {
    return;
  }

  await client.query(
    `
      SELECT
        set_config('request.jwt.claims', $1, true),
        set_config('placement.user_id', $2, true),
        set_config('placement.tenant_id', $3, true),
        set_config('placement.role', $4, true),
        set_config('placement.is_platform_admin', $5, true)
    `,
    [
      buildPlacementJwtClaims(context),
      context.userId ?? "",
      context.tenantId ?? "",
      context.role ?? "authenticated",
      context.isPlatformAdmin ? "true" : "false",
    ],
  );
}
