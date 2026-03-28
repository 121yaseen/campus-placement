import "server-only";

import { clerkClient } from "@clerk/nextjs/server";
import { cookies } from "next/headers";
import { ACTIVE_TENANT_COOKIE } from "@/lib/auth/constants";
import { publicEnv } from "@/lib/env/public";
import { query, queryWithClient, withTransaction } from "@/server/db/pool";

type InviteRow = {
  id: string;
  tenantId: string;
  email: string;
  role: "college_admin" | "student";
  departmentId: string | null;
  batchId: string | null;
  status: "pending" | "accepted" | "expired" | "revoked";
};

type InviteDeliveryMode = "clerk_email" | "manual_link";

function allowManualInviteFallback() {
  return (
    process.env.PLACEMENT_ALLOW_MANUAL_INVITE_FALLBACK === "true" ||
    process.env.NODE_ENV !== "production"
  );
}

function getClerkInviteErrorMessage(error: unknown) {
  if (!error || typeof error !== "object") {
    return "Clerk rejected the invitation request.";
  }

  const candidate = error as {
    errors?: Array<{
      longMessage?: string;
      message?: string;
      code?: string;
      meta?: Record<string, unknown>;
    }>;
    message?: string;
  };

  const firstError = candidate.errors?.[0];
  const detailed =
    firstError?.longMessage ||
    firstError?.message ||
    (typeof firstError?.meta?.param_name === "string"
      ? `Invalid Clerk invite payload for ${firstError.meta.param_name}.`
      : undefined);

  return detailed || candidate.message || "Clerk rejected the invitation request.";
}

export async function createTenantInvite(input: {
  tenantId: string;
  email: string;
  role: "college_admin" | "student";
  invitedByUserId: string;
  departmentId?: string | null;
  batchId?: string | null;
  source?: "manual" | "csv_import";
}) {
  const token = crypto.randomUUID();
  const redirectUrl = `${publicEnv.NEXT_PUBLIC_APP_URL}/accept-invite/${token}`;
  let clerkInvitationId: string | null = null;
  let deliveryMode: InviteDeliveryMode = "clerk_email";
  let deliveryError: string | null = null;

  try {
    const client = await clerkClient();
    const invitation = await client.invitations.createInvitation({
      emailAddress: input.email,
      redirectUrl,
      publicMetadata: {
        tenantId: input.tenantId,
        role: input.role,
      },
      expiresInDays: 14,
      ignoreExisting: true,
      notify: true,
    });
    clerkInvitationId = invitation.id;
  } catch (error) {
    deliveryError = getClerkInviteErrorMessage(error);

    if (!allowManualInviteFallback()) {
      throw new Error(deliveryError);
    }

    deliveryMode = "manual_link";
    console.warn("Falling back to manual placement invite link", {
      tenantId: input.tenantId,
      email: input.email,
      role: input.role,
      deliveryError,
    });
  }

  const result = await query<{ id: string }>(
    `
      INSERT INTO placement.invites (
        tenant_id,
        email,
        role,
        token,
        clerk_invitation_id,
        department_id,
        batch_id,
        source,
        invited_by,
        expires_at
      )
      VALUES ($1, $2, $3::placement.tenant_role, $4, $5, $6, $7, $8::placement.invite_source, $9, NOW() + INTERVAL '14 days')
      RETURNING id
    `,
    [
      input.tenantId,
      input.email.toLowerCase().trim(),
      input.role,
      token,
      clerkInvitationId,
      input.departmentId ?? null,
      input.batchId ?? null,
      input.source ?? "manual",
      input.invitedByUserId,
    ],
  );

  return {
    inviteId: result.rows[0].id,
    token,
    clerkInvitationId,
    deliveryMode,
    deliveryError,
    acceptUrl: redirectUrl,
  };
}

export async function claimInviteByToken(input: {
  token: string;
  userId: string;
  email: string | null;
}) {
  const inviteResult = await query<InviteRow>(
    `
      SELECT
        id,
        tenant_id AS "tenantId",
        email,
        role,
        department_id AS "departmentId",
        batch_id AS "batchId",
        status
      FROM placement.invites
      WHERE token = $1
      LIMIT 1
    `,
    [input.token],
  );

  const invite = inviteResult.rows[0];
  if (!invite) {
    throw new Error("Invite not found");
  }

  if (invite.status === "revoked" || invite.status === "expired") {
    throw new Error("Invite is no longer valid");
  }

  if (input.email && invite.email.toLowerCase() !== input.email.toLowerCase()) {
    throw new Error("Signed-in email does not match invite email");
  }

  await withTransaction(
    async (client) => {
      const membership = await queryWithClient<{ id: string }>(
        client,
        `
          INSERT INTO placement.tenant_memberships (
            tenant_id,
            user_id,
            role,
            status,
            department_id,
            batch_id
          )
          VALUES ($1, $2, $3::placement.tenant_role, 'active', $4, $5)
          ON CONFLICT (tenant_id, user_id)
          DO UPDATE SET
            status = 'active',
            role = EXCLUDED.role,
            department_id = COALESCE(EXCLUDED.department_id, placement.tenant_memberships.department_id),
            batch_id = COALESCE(EXCLUDED.batch_id, placement.tenant_memberships.batch_id),
            updated_at = NOW()
          RETURNING id
        `,
        [invite.tenantId, input.userId, invite.role, invite.departmentId, invite.batchId],
      );

      if (invite.role === "student") {
        await queryWithClient(
          client,
          `
            INSERT INTO placement.student_profiles (
              tenant_id,
              user_id,
              membership_id,
              department_id,
              batch_id
            )
            VALUES ($1, $2, $3, $4, $5)
            ON CONFLICT (membership_id) DO NOTHING
          `,
          [
            invite.tenantId,
            input.userId,
            membership.rows[0].id,
            invite.departmentId,
            invite.batchId,
          ],
        );
      }

      await queryWithClient(
        client,
        `
          UPDATE placement.invites
          SET
            status = 'accepted',
            claimed_by = $2,
            claimed_at = NOW()
          WHERE id = $1
        `,
        [invite.id, input.userId],
      );
    },
    {
      rlsContext: {
        userId: input.userId,
        tenantId: invite.tenantId,
        role: invite.role,
      },
    },
  );

  const cookieStore = await cookies();
  cookieStore.set(ACTIVE_TENANT_COOKIE, invite.tenantId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });

  return invite;
}

export async function resendTenantInvite(input: {
  inviteId: string;
  tenantId: string;
  invitedByUserId: string;
}) {
  const inviteResult = await query<{
    id: string;
    tenantId: string;
    email: string;
    role: "college_admin" | "student";
    departmentId: string | null;
    batchId: string | null;
    status: "pending" | "accepted" | "expired" | "revoked";
  }>(
    `
      SELECT
        id,
        tenant_id AS "tenantId",
        email,
        role,
        department_id AS "departmentId",
        batch_id AS "batchId",
        status
      FROM placement.invites
      WHERE id = $1
        AND tenant_id = $2
      LIMIT 1
    `,
    [input.inviteId, input.tenantId],
  );

  const existingInvite = inviteResult.rows[0];
  if (!existingInvite) {
    throw new Error("Invite not found.");
  }

  if (existingInvite.status !== "pending") {
    throw new Error("Only pending invites can be resent.");
  }

  const nextInvite = await createTenantInvite({
    tenantId: existingInvite.tenantId,
    email: existingInvite.email,
    role: existingInvite.role,
    invitedByUserId: input.invitedByUserId,
    departmentId: existingInvite.departmentId,
    batchId: existingInvite.batchId,
  });

  await query(
    `
      UPDATE placement.invites
      SET status = 'revoked'
      WHERE id = $1
        AND status = 'pending'
    `,
    [existingInvite.id],
  );

  return {
    ...nextInvite,
    tenantId: existingInvite.tenantId,
    email: existingInvite.email,
    role: existingInvite.role,
  };
}
