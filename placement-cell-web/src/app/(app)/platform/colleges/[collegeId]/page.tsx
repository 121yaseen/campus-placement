import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { Input } from "@/components/ui/input";
import { publicEnv } from "@/lib/env/public";
import { requirePageRole } from "@/server/guards/page";
import { getPlatformCollegeDetail } from "@/server/queries/platform";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function getSingleParam(
  params: Record<string, string | string[] | undefined>,
  key: string,
) {
  const value = params[key];
  return Array.isArray(value) ? value[0] : value;
}

export default async function PlatformCollegeDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ collegeId: string }>;
  searchParams?: SearchParams;
}) {
  const { collegeId } = await params;
  await requirePageRole("platform_admin");
  const data = await getPlatformCollegeDetail(collegeId);
  const resolvedSearchParams = (await searchParams) ?? {};
  const status = getSingleParam(resolvedSearchParams, "status");
  const message = getSingleParam(resolvedSearchParams, "message");
  const acceptUrl = getSingleParam(resolvedSearchParams, "acceptUrl");
  const email = getSingleParam(resolvedSearchParams, "email");

  if (!data.tenant) {
    notFound();
  }

  return (
    <div className="space-y-6">
      <div>
        <Badge>Tenant detail</Badge>
        <h1 className="mt-3 font-display text-4xl font-semibold">{data.tenant.name}</h1>
        <p className="mt-2 text-sm text-[var(--ink-2)]">
          {data.tenant.slug} • {data.tenant.status}
        </p>
      </div>

      {status === "invited" ? (
        <Card className="border-emerald-200 bg-emerald-50/80 p-6">
          <CardHeader>
            <CardTitle>Admin invite sent</CardTitle>
            <CardDescription>
              {email ? `Clerk accepted the invitation for ${email}.` : "Clerk accepted the invitation."}
            </CardDescription>
          </CardHeader>
        </Card>
      ) : null}

      {status === "manual_link" ? (
        <Card className="border-amber-200 bg-amber-50/80 p-6">
          <CardHeader>
            <CardTitle>Manual admin invite link created</CardTitle>
            <CardDescription>
              {message ?? "Clerk could not send the admin invitation email. Share the link below manually."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {email ? (
              <p className="text-sm text-[var(--ink-2)]">
                Invite prepared for <span className="font-semibold text-[var(--ink-1)]">{email}</span>.
              </p>
            ) : null}
            {acceptUrl ? (
              <>
                <code className="block overflow-x-auto rounded-2xl border border-[var(--line)] bg-white/90 px-4 py-3 text-xs text-[var(--ink-1)]">
                  {acceptUrl}
                </code>
                <a
                  href={acceptUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex"
                >
                  <Button type="button" variant="secondary">
                    Open invite link
                  </Button>
                </a>
              </>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {status === "error" ? (
        <Card className="border-rose-200 bg-rose-50/80 p-6">
          <CardHeader>
            <CardTitle>Admin invite failed</CardTitle>
            <CardDescription>
              {message ?? "The request could not be completed."}
            </CardDescription>
          </CardHeader>
        </Card>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="p-6">
          <CardHeader>
            <CardTitle>Tenant summary</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div>Students: {data.summary?.totalStudents ?? 0}</div>
            <div>Pending invites: {data.summary?.invitedStudents ?? 0}</div>
            <div>Avg readiness: {data.summary?.avgReadiness ? Number(data.summary.avgReadiness).toFixed(1) : "NA"}%</div>
          </CardContent>
        </Card>
        <Card className="p-6 lg:col-span-2">
          <CardHeader>
            <CardTitle>Admins</CardTitle>
            <CardDescription>
              Invite college admins, review pending invites, and resend invitation emails.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <form
              action={`/api/platform/tenants/${data.tenant.tenantId}/admins`}
              method="post"
              className="grid gap-3 md:grid-cols-[1fr_auto]"
            >
              <input type="hidden" name="intent" value="invite" />
              <Input
                name="email"
                type="email"
                placeholder="college-admin@edwhere.edu"
                required
              />
              <FormSubmitButton pendingLabel="Adding admin...">Add admin</FormSubmitButton>
            </form>

            <div className="space-y-3">
              <div className="text-sm font-semibold text-[var(--ink-2)]">
                Active admins
              </div>
              {data.admins.length === 0 ? (
                <div className="rounded-2xl border border-[var(--line)] bg-white/75 px-4 py-3 text-sm text-[var(--ink-2)]">
                  No active college admins yet.
                </div>
              ) : (
                <div className="grid gap-3 md:grid-cols-2">
                  {data.admins.map((admin) => (
                    <div key={admin.email ?? admin.fullName ?? "admin"} className="rounded-2xl bg-white/75 px-4 py-3 text-sm">
                      <div className="font-semibold">{admin.fullName || "Unnamed admin"}</div>
                      <div className="text-[var(--ink-2)]">{admin.email}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-3">
              <div className="text-sm font-semibold text-[var(--ink-2)]">
                Pending admin invites
              </div>
              {data.pendingAdminInvites.length === 0 ? (
                <div className="rounded-2xl border border-[var(--line)] bg-white/75 px-4 py-3 text-sm text-[var(--ink-2)]">
                  No pending admin invites.
                </div>
              ) : (
                data.pendingAdminInvites.map((invite) => {
                  const pendingAcceptUrl = `${publicEnv.NEXT_PUBLIC_APP_URL}/accept-invite/${invite.token}`;

                  return (
                    <div
                      key={invite.inviteId}
                      className="rounded-2xl border border-[var(--line)] bg-white/80 px-4 py-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="font-semibold">{invite.email}</div>
                          <div className="mt-1 text-sm text-[var(--ink-2)]">
                            Pending since {new Date(invite.createdAt).toLocaleString()}
                          </div>
                        </div>
                        <Badge
                          className={
                            invite.clerkInvitationId
                              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                              : "border-amber-200 bg-amber-50 text-amber-700"
                          }
                        >
                          {invite.clerkInvitationId ? "email delivery" : "manual link"}
                        </Badge>
                      </div>
                      <div className="mt-3 flex flex-wrap gap-3">
                        <a
                          href={pendingAcceptUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex"
                        >
                          <Button type="button" variant="secondary">
                            Open invite link
                          </Button>
                        </a>
                        <form
                          action={`/api/platform/tenants/${data.tenant.tenantId}/admins`}
                          method="post"
                        >
                          <input type="hidden" name="intent" value="resend" />
                          <input type="hidden" name="inviteId" value={invite.inviteId} />
                          <FormSubmitButton pendingLabel="Resending...">
                            Resend invite
                          </FormSubmitButton>
                        </form>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card className="p-6">
        <CardHeader>
          <CardTitle>Students</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {data.studentRoster.length === 0 ? (
            <div className="rounded-3xl border border-[var(--line)] bg-white/75 p-4 text-sm text-[var(--ink-2)]">
              No students have been added to this tenant yet.
            </div>
          ) : (
            data.studentRoster.map((student) => (
              <div
                key={student.studentId}
                className="rounded-3xl border border-[var(--line)] bg-white/75 p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="font-semibold">
                      {student.fullName || "Unnamed student"}
                    </div>
                    <div className="text-sm text-[var(--ink-2)]">
                      {student.email || "No email"}
                    </div>
                  </div>
                  <Badge
                    className={
                      student.membershipStatus === "active"
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                        : "border-amber-200 bg-amber-50 text-amber-700"
                    }
                  >
                    {student.membershipStatus}
                  </Badge>
                </div>
                <div className="mt-3 grid gap-2 text-sm text-[var(--ink-2)] md:grid-cols-3">
                  <div>Roll no: {student.rollNumber || "NA"}</div>
                  <div>Department: {student.departmentName || "NA"}</div>
                  <div>Batch: {student.batchName || "NA"}</div>
                  <div>
                    Readiness:{" "}
                    {student.readinessScore != null
                      ? `${Number(student.readinessScore).toFixed(1)}%`
                      : "NA"}
                  </div>
                  <div>
                    Best aptitude:{" "}
                    {student.bestAptitudeScore != null
                      ? `${Number(student.bestAptitudeScore).toFixed(1)}%`
                      : "NA"}
                  </div>
                  <div>
                    Latest interview:{" "}
                    {student.latestInterviewScore != null
                      ? `${Number(student.latestInterviewScore).toFixed(1)}%`
                      : "NA"}
                  </div>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <Card className="p-6">
        <CardHeader>
          <CardTitle>Import history</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {data.imports.map((item) => (
            <div key={item.importBatchId} className="rounded-3xl border border-[var(--line)] bg-white/75 p-4">
              <div className="font-semibold">{item.status}</div>
              <div className="text-sm text-[var(--ink-2)]">
                {item.importedRows}/{item.totalRows} imported • {item.failedRows} failed
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
