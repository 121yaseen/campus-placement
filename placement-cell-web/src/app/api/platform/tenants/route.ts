import { NextResponse } from "next/server";
import { recordUsageEvent } from "@/server/services/analytics";
import { resolveRequestContext } from "@/server/services/request-context";
import { createTenantWithAdminInvite } from "@/server/services/tenants";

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

export async function POST(request: Request) {
  const context = await resolveRequestContext();
  if (!context?.isPlatformAdmin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const formData = await request.formData();
  const name = String(formData.get("name") ?? "").trim();

  if (!name) {
    return NextResponse.redirect(new URL("/platform/colleges", request.url));
  }

  const result = await createTenantWithAdminInvite({
    name,
    slug: String(formData.get("slug") ?? "").trim() || undefined,
    adminEmail: String(formData.get("adminEmail") ?? "").trim() || undefined,
    createdByUserId: context.userId,
  });

  await recordUsageEvent({
    eventName: "tenant_created",
    userId: context.userId,
    tenantId: result.tenantId,
    eventProperties: { slug: result.slug },
  });

  if (result.adminInvite?.deliveryMode === "manual_link") {
    return NextResponse.redirect(
      buildRedirectUrl(request.url, result.tenantId, {
        status: "manual_link",
        email: String(formData.get("adminEmail") ?? "").trim() || undefined,
        acceptUrl: result.adminInvite.acceptUrl,
        message:
          result.adminInvite.deliveryError ??
          "Clerk could not send the admin invitation email. Share the link below manually.",
      }),
    );
  }

  if (result.adminInvite) {
    return NextResponse.redirect(
      buildRedirectUrl(request.url, result.tenantId, {
        status: "invited",
        email: String(formData.get("adminEmail") ?? "").trim() || undefined,
      }),
    );
  }

  return NextResponse.redirect(buildRedirectUrl(request.url, result.tenantId, {}));
}
