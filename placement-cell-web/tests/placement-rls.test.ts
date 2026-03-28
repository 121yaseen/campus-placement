import { describe, expect, it, vi } from "vitest";

import {
  applyPlacementRlsContext,
  buildPlacementJwtClaims,
} from "@/server/db/rls";

describe("placement RLS helpers", () => {
  it("builds Supabase-style claims with placement metadata", () => {
    const claims = JSON.parse(
      buildPlacementJwtClaims({
        userId: "user_123",
        tenantId: "tenant_123",
        role: "student",
        isPlatformAdmin: false,
        extraClaims: { aud: "authenticated" },
      }),
    );

    expect(claims).toEqual({
      aud: "authenticated",
      role: "student",
      sub: "user_123",
      placement_tenant_id: "tenant_123",
      placement_role: "student",
      placement_is_platform_admin: false,
      app_metadata: {
        placement_tenant_id: "tenant_123",
        placement_role: "student",
        placement_is_platform_admin: false,
      },
    });
  });

  it("applies the context to session settings for a queryable client", async () => {
    const query = vi.fn().mockResolvedValue(undefined);

    await applyPlacementRlsContext(
      { query },
      {
        userId: "user_123",
        tenantId: "tenant_123",
        role: "college_admin",
        isPlatformAdmin: true,
      },
    );

    expect(query).toHaveBeenCalledWith(
      expect.stringContaining("set_config('request.jwt.claims'"),
      [
        expect.any(String),
        "user_123",
        "tenant_123",
        "college_admin",
        "true",
      ],
    );
  });
});
