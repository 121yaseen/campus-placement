import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Building2, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { FormSubmitPlainButton } from "@/components/ui/form-submit-plain-button";
import { getDefaultSignedInPath } from "@/lib/auth/access";
import { ACTIVE_TENANT_COOKIE } from "@/lib/auth/constants";
import { requireSignedInPage } from "@/server/guards/page";

async function selectTenant(formData: FormData) {
  "use server";

  const context = await requireSignedInPage();
  const tenantId = formData.get("tenantId");
  if (!tenantId || typeof tenantId !== "string") {
    redirect("/select-tenant");
  }

  const membership = context.memberships.find(
    (item) => item.tenantId === tenantId && item.status === "active",
  );

  if (!membership) {
    redirect("/select-tenant");
  }

  const cookieStore = await cookies();
  cookieStore.set(ACTIVE_TENANT_COOKIE, tenantId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });

  redirect(membership.role === "college_admin" ? "/admin/dashboard" : "/student/dashboard");
}

async function goToPlatformDashboard() {
  "use server";

  redirect("/platform/dashboard");
}

export default async function SelectTenantPage() {
  const context = await requireSignedInPage();
  const activeMemberships = context.memberships.filter(
    (membership) => membership.status === "active",
  );

  if (context.activeMembership && activeMemberships.length <= 1) {
    redirect(getDefaultSignedInPath(context));
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-4xl items-center px-6 py-12">
      <Card className="w-full p-8">
        <CardHeader className="space-y-3">
          <CardTitle className="text-3xl">Choose your active college workspace</CardTitle>
          <CardDescription>
            Your login is attached to more than one tenant. Pick the placement cell
            you want to work in for this session.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {activeMemberships.length === 0 ? (
            <div className="rounded-[28px] border border-[var(--line)] bg-white/70 p-6">
              <div className="font-display text-2xl font-semibold">
                Access pending
              </div>
              <p className="mt-3 text-sm leading-6 text-[var(--ink-2)]">
                Your account is signed in, but it does not have an active
                placement-cell membership yet. Ask a college admin or platform
                admin to invite you or activate your tenant access.
              </p>
            </div>
          ) : (
            activeMemberships.map((membership) => (
              <form key={membership.membershipId} action={selectTenant}>
                <input type="hidden" name="tenantId" value={membership.tenantId} />
                <FormSubmitPlainButton
                  pendingLabel="Opening workspace..."
                  className="flex w-full items-center justify-between rounded-[28px] border border-[var(--line)] bg-white/70 px-5 py-5 text-left transition hover:bg-white"
                >
                  <div className="flex items-center gap-4">
                    <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--brand)]/12 text-[var(--brand)]">
                      <Building2 className="h-6 w-6" />
                    </div>
                    <div>
                      <div className="font-display text-xl font-semibold">
                        {membership.tenantName}
                      </div>
                      <div className="mt-1 text-sm text-[var(--ink-2)]">
                        {membership.role.replace("_", " ")}
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="h-5 w-5 text-[var(--ink-2)]" />
                </FormSubmitPlainButton>
              </form>
            ))
          )}

          {context.isPlatformAdmin ? (
            <form action={goToPlatformDashboard} className="pt-2">
              <FormSubmitButton
                variant="secondary"
                type="submit"
                pendingLabel="Opening dashboard..."
              >
                Go to platform dashboard
              </FormSubmitButton>
            </form>
          ) : null}
        </CardContent>
      </Card>
    </main>
  );
}
