import { NextResponse } from "next/server";
import { resolveRequestContext } from "@/server/services/request-context";
import { bulkImportStudents, inviteStudentToTenant } from "@/server/services/tenants";

function buildRedirectUrl(
  requestUrl: string,
  params: Record<string, string | undefined>,
) {
  const url = new URL("/platform/imports", requestUrl);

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
  const mode = String(formData.get("mode") ?? "csv").trim();
  const tenantId = String(formData.get("tenantId") ?? "").trim();
  
  try {
    if (mode === "manual") {
      const email = String(formData.get("email") ?? "").trim();
      if (!tenantId || !email) {
        return NextResponse.redirect(new URL("/platform/imports", request.url));
      }

      const invite = await inviteStudentToTenant({
        tenantId,
        email,
        createdByUserId: context.userId,
        departmentCode: String(formData.get("departmentCode") ?? "").trim() || undefined,
        departmentName: String(formData.get("departmentName") ?? "").trim() || undefined,
        batchName: String(formData.get("batchName") ?? "").trim() || undefined,
        graduationYear: String(formData.get("graduationYear") ?? "").trim() || undefined,
      });

      if (invite.deliveryMode === "manual_link") {
        return NextResponse.redirect(
          buildRedirectUrl(request.url, {
            mode: "manual",
            status: "manual_link",
            email,
            acceptUrl: invite.acceptUrl,
            message: invite.deliveryError ?? "Clerk invite email failed. Use the manual link below.",
          }),
        );
      }

      return NextResponse.redirect(
        buildRedirectUrl(request.url, {
          mode: "manual",
          status: "invited",
          email,
        }),
      );
    } else {
      const csvText = String(formData.get("csvText") ?? "").trim();
      if (!tenantId || !csvText) {
        return NextResponse.redirect(new URL("/platform/imports", request.url));
      }

      await bulkImportStudents({
        tenantId,
        csvText,
        createdByUserId: context.userId,
      });

      return NextResponse.redirect(
        buildRedirectUrl(request.url, {
          mode: "csv",
          status: "imported",
        }),
      );
    }
  } catch (error) {
    console.error(mode === "manual" ? "Manual student invite failed" : "Bulk import failed", error);
    return NextResponse.redirect(
      buildRedirectUrl(request.url, {
        mode,
        status: "error",
        message: error instanceof Error ? error.message : "Unable to process import request.",
      }),
    );
  }
}
