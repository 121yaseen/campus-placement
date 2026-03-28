import { redirect } from "next/navigation";
import { auth } from "@clerk/nextjs/server";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { requireSignedInPage } from "@/server/guards/page";
import { claimInviteByToken } from "@/server/services/invitations";

export default async function AcceptInvitePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const { userId } = await auth();

  if (!userId) {
    redirect(`/sign-in?redirect_url=/accept-invite/${token}`);
  }

  async function acceptInviteAction() {
    "use server";

    const context = await requireSignedInPage();
    const invite = await claimInviteByToken({
      token,
      userId: context.userId,
      email: context.email,
    });

    redirect(
      invite.role === "college_admin" ? "/admin/dashboard" : "/student/dashboard",
    );
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl items-center px-6 py-12">
      <Card className="w-full p-8">
        <CardHeader>
          <CardTitle>Accept placement cell invite</CardTitle>
          <CardDescription>
            Claim this invite to activate your tenant membership and continue into the
            correct role-based workspace.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="text-sm text-[var(--ink-2)]">Invite token: {token}</div>
          <form action={acceptInviteAction} className="mt-6">
            <FormSubmitButton pendingLabel="Accepting invite...">
              Accept invite
            </FormSubmitButton>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
