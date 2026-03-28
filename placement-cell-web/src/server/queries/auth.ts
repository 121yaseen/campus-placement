import "server-only";

import type { DBClient } from "@/server/db/pool";
import { query, queryWithClient, withTransaction } from "@/server/db/pool";

type PlacementUserRow = {
  user_id: string;
};

type MembershipRow = {
  membershipId: string;
  tenantId: string;
  tenantName: string;
  tenantSlug: string;
  role: "college_admin" | "student";
  status: "active" | "invited" | "suspended";
};

export async function syncPlacementUserIdentity(input: {
  clerkUserId: string;
  email: string | null;
  fullName: string | null;
  avatarUrl: string | null;
}) {
  return withTransaction(async (client) => {
    const identityResult = await queryWithClient<PlacementUserRow>(
      client,
      `
        SELECT u.id AS user_id
        FROM placement.user_auth_identities identities
        JOIN placement.users u ON u.id = identities.user_id
        WHERE identities.provider = 'clerk'
          AND identities.external_user_id = $1
        LIMIT 1
      `,
      [input.clerkUserId],
    );

    const existingUserId = identityResult.rows[0]?.user_id;
    const userId =
      existingUserId ??
      (await findOrCreateUserByEmail(client, input.email, input.fullName, input.avatarUrl));

    await queryWithClient(
      client,
      `
        UPDATE placement.users
        SET
          primary_email = COALESCE($2, primary_email),
          full_name = COALESCE($3, full_name),
          avatar_url = COALESCE($4, avatar_url),
          last_seen_at = NOW(),
          updated_at = NOW()
        WHERE id = $1
      `,
      [userId, input.email, input.fullName, input.avatarUrl],
    );

    await queryWithClient(
      client,
      `
        INSERT INTO placement.user_auth_identities (
          user_id,
          provider,
          external_user_id
        )
        VALUES ($1, 'clerk', $2)
        ON CONFLICT (provider, external_user_id)
        DO UPDATE SET user_id = EXCLUDED.user_id
      `,
      [userId, input.clerkUserId],
    );

    return userId;
  });
}

async function findOrCreateUserByEmail(
  client: DBClient,
  email: string | null,
  fullName: string | null,
  avatarUrl: string | null,
) {
  if (email) {
    const existing = await queryWithClient<PlacementUserRow>(
      client,
      `
        SELECT id AS user_id
        FROM placement.users
        WHERE primary_email = $1
        LIMIT 1
      `,
      [email],
    );

    if (existing.rows[0]?.user_id) {
      return existing.rows[0].user_id;
    }
  }

  const inserted = await queryWithClient<PlacementUserRow>(
    client,
    `
      INSERT INTO placement.users (
        primary_email,
        full_name,
        avatar_url,
        last_seen_at
      )
      VALUES ($1, $2, $3, NOW())
      RETURNING id AS user_id
    `,
    [email, fullName, avatarUrl],
  );

  return inserted.rows[0].user_id;
}

export async function getPlatformAdminFlag(userId: string) {
  const result = await query<{ exists: boolean }>(
    `
      SELECT EXISTS(
        SELECT 1
        FROM placement.platform_admins
        WHERE user_id = $1
      ) AS exists
    `,
    [userId],
  );

  return result.rows[0]?.exists ?? false;
}

export async function getMembershipsForUser(userId: string) {
  const result = await query<MembershipRow>(
    `
      SELECT
        memberships.id AS "membershipId",
        tenants.id AS "tenantId",
        tenants.name AS "tenantName",
        tenants.slug AS "tenantSlug",
        memberships.role,
        memberships.status
      FROM placement.tenant_memberships memberships
      JOIN placement.tenants tenants ON tenants.id = memberships.tenant_id
      WHERE memberships.user_id = $1
      ORDER BY tenants.name ASC, memberships.role ASC
    `,
    [userId],
  );

  return result.rows;
}
