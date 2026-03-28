import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { ACTIVE_TENANT_COOKIE } from "@/lib/auth/constants";
import { resolveRequestContext } from "@/server/services/request-context";

export async function POST(request: Request) {
  const context = await resolveRequestContext();

  if (!context) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await request.json()) as { tenantId?: string };
  const tenantId = body.tenantId?.trim();

  const membership = context.memberships.find(
    (item) => item.tenantId === tenantId && item.status === "active",
  );

  if (!membership) {
    return NextResponse.json(
      { error: "Tenant membership not found" },
      { status: 404 },
    );
  }

  const cookieStore = await cookies();
  cookieStore.set(ACTIVE_TENANT_COOKIE, tenantId!, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });

  const redirectTo =
    membership.role === "college_admin" ? "/admin/dashboard" : "/student/dashboard";

  return NextResponse.json({ ok: true, redirectTo });
}
