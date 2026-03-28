import { NextResponse } from "next/server";
import { getDefaultSignedInPath } from "@/lib/auth/access";
import { resolveRequestContext } from "@/server/services/request-context";

export async function GET() {
  const context = await resolveRequestContext();

  if (!context) {
    return NextResponse.json(
      { authenticated: false, redirectTo: "/sign-in" },
      { status: 401 },
    );
  }

  return NextResponse.json({
    authenticated: true,
    redirectTo: getDefaultSignedInPath(context),
    context,
  });
}
