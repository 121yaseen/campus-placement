import { NextResponse } from "next/server";
import { recordUsageEvent } from "@/server/services/analytics";
import { resendTenantInvite } from "@/server/services/invitations";
import { resolveRequestContext } from "@/server/services/request-context";
import { inviteCollegeAdminToTenant } from "@/server/services/tenants";

function buildRedirectUrl(
  requestUrl: string,
  tenantId: string,
  params: Record<string, string | undefined>,
) {
  const url = new URL(`/platform/colleges/${tenantId}`, requestUrl);

  for (const [key, value] of Object.entries(params)) {
    if (value) {
      url.searchParams.set(key, value);
    }
  }

  return url;
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ tenantId: string }> },
) {
  const context = await resolveRequestContext();
  if (!context?.isPlatformAdmin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { tenantId } = await params;
  const formData = await request.formData();
  const intent = String(formData.get("intent") ?? "invite").trim();

  try {
    if (intent === "resend") {
      const inviteId = String(formData.get("inviteId") ?? "").trim();
      if (!inviteId) {
        return NextResponse.redirect(buildRedirectUrl(request.url, tenantId, {}));
      }

      const invite = await resendTenantInvite({
        inviteId,
        tenantId,
        invitedByUserId: context.userId,
      });

      await recordUsageEvent({
        tenantId,
        userId: context.userId,
        eventName: "college_admin_invite_resent",
        eventProperties: {
          email: invite.email,
          deliveryMode: invite.deliveryMode,
        },
      });

      if (invite.deliveryMode === "manual_link") {
        return NextResponse.redirect(
          buildRedirectUrl(request.url, tenantId, {
            status: "manual_link",
            email: invite.email,
            acceptUrl: invite.acceptUrl,
            message:
              invite.deliveryError ??
              "Clerk could not send the admin invitation email. Share the link below manually.",
          }),
        );
      }

      return NextResponse.redirect(
        buildRedirectUrl(request.url, tenantId, {
          status: "invited",
          email: invite.email,
        }),
      );
    }

    const email = String(formData.get("email") ?? "").trim();
    if (!email) {
      return NextResponse.redirect(buildRedirectUrl(request.url, tenantId, {}));
    }

    const invite = await inviteCollegeAdminToTenant({
      tenantId,
      email,
      createdByUserId: context.userId,
    });

    if (invite.deliveryMode === "manual_link") {
      return NextResponse.redirect(
        buildRedirectUrl(request.url, tenantId, {
          status: "manual_link",
          email,
          acceptUrl: invite.acceptUrl,
          message:
            invite.deliveryError ??
            "Clerk could not send the admin invitation email. Share the link below manually.",
        }),
      );
    }

    return NextResponse.redirect(
      buildRedirectUrl(request.url, tenantId, {
        status: "invited",
        email,
      }),
    );
  } catch (error) {
    console.error("Platform admin invite action failed", error);

    return NextResponse.redirect(
      buildRedirectUrl(request.url, tenantId, {
        status: "error",
        message:
          error instanceof Error
            ? error.message
            : "Unable to process admin invite request.",
      }),
    );
  }
}
