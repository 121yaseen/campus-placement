import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { Input } from "@/components/ui/input";
import { requirePageRole } from "@/server/guards/page";
import { getPlatformColleges, listPlatformImports } from "@/server/queries/platform";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function getSingleParam(
  params: Record<string, string | string[] | undefined>,
  key: string,
) {
  const value = params[key];
  return Array.isArray(value) ? value[0] : value;
}

export default async function PlatformImportsPage({
  searchParams,
}: {
  searchParams?: SearchParams;
}) {
  await requirePageRole("platform_admin");
  const [colleges, imports] = await Promise.all([
    getPlatformColleges(),
    listPlatformImports(),
  ]);
  const resolvedSearchParams = (await searchParams) ?? {};
  const status = getSingleParam(resolvedSearchParams, "status");
  const message = getSingleParam(resolvedSearchParams, "message");
  const acceptUrl = getSingleParam(resolvedSearchParams, "acceptUrl");
  const email = getSingleParam(resolvedSearchParams, "email");

  return (
    <div className="space-y-6">
      <div>
        <Badge>Bulk import</Badge>
        <h1 className="mt-3 font-display text-4xl font-semibold">Student onboarding</h1>
      </div>

      {status === "invited" ? (
        <Card className="border-emerald-200 bg-emerald-50/80 p-6">
          <CardHeader>
            <CardTitle>Student invite sent</CardTitle>
            <CardDescription>
              {email ? `Clerk accepted the invitation for ${email}.` : "Clerk accepted the invitation."}
            </CardDescription>
          </CardHeader>
        </Card>
      ) : null}

      {status === "manual_link" ? (
        <Card className="border-amber-200 bg-amber-50/80 p-6">
          <CardHeader>
            <CardTitle>Manual invite link created</CardTitle>
            <CardDescription>
              {message ?? "Clerk could not send the invitation email. Share the link below with the student manually."}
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

      {status === "imported" ? (
        <Card className="border-emerald-200 bg-emerald-50/80 p-6">
          <CardHeader>
            <CardTitle>CSV import completed</CardTitle>
            <CardDescription>
              Review the recent imports section below for row-level outcomes.
            </CardDescription>
          </CardHeader>
        </Card>
      ) : null}

      {status === "error" ? (
        <Card className="border-rose-200 bg-rose-50/80 p-6">
          <CardHeader>
            <CardTitle>Import failed</CardTitle>
            <CardDescription>
              {message ?? "The request could not be completed."}
            </CardDescription>
          </CardHeader>
        </Card>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[0.95fr_1.05fr]">
        <Card className="p-6">
          <CardHeader>
            <CardTitle>Add student manually</CardTitle>
            <CardDescription>
              Send a single student invite to a college without preparing a CSV file.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form action="/api/platform/imports" method="post" className="grid gap-3 md:grid-cols-2">
              <input type="hidden" name="mode" value="manual" />
              <div className="md:col-span-2">
                <select
                  name="tenantId"
                  className="h-11 w-full rounded-2xl border border-[var(--line)] bg-white/80 px-4 text-sm"
                  required
                >
                  <option value="">Select tenant</option>
                  {colleges.map((college) => (
                    <option key={college.tenantId} value={college.tenantId}>
                      {college.name}
                    </option>
                  ))}
                </select>
              </div>
              <Input
                name="email"
                type="email"
                placeholder="student@college.edu"
                required
              />
              <Input
                name="batchName"
                placeholder="Batch name"
              />
              <Input
                name="departmentCode"
                placeholder="Department code"
              />
              <Input
                name="departmentName"
                placeholder="Department name"
              />
              <Input
                name="graduationYear"
                placeholder="Graduation year"
                inputMode="numeric"
              />
              <div className="md:col-span-2">
                <FormSubmitButton pendingLabel="Sending invite...">Invite student</FormSubmitButton>
              </div>
            </form>
          </CardContent>
        </Card>

        <Card className="p-6">
          <CardHeader>
            <CardTitle>Upload CSV</CardTitle>
            <CardDescription>
              Columns: name,email,rollNumber,departmentCode,departmentName,batchName,graduationYear,programName
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form action="/api/platform/imports" method="post" className="space-y-3">
              <input type="hidden" name="mode" value="csv" />
              <select
                name="tenantId"
                className="h-11 w-full rounded-2xl border border-[var(--line)] bg-white/80 px-4 text-sm"
                required
              >
                <option value="">Select tenant</option>
                {colleges.map((college) => (
                  <option key={college.tenantId} value={college.tenantId}>
                    {college.name}
                  </option>
                ))}
              </select>
              <textarea
                name="csvText"
                rows={10}
                required
                className="w-full rounded-3xl border border-[var(--line)] bg-white/80 px-4 py-4 text-sm outline-none"
                placeholder="name,email,rollNumber,departmentCode,departmentName,batchName,graduationYear,programName"
              />
              <FormSubmitButton pendingLabel="Running import...">Run import</FormSubmitButton>
            </form>
          </CardContent>
        </Card>
      </div>

      <Card className="p-6">
        <CardHeader>
          <CardTitle>Recent imports</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {imports.map((item) => (
            <div key={item.importBatchId} className="rounded-3xl border border-[var(--line)] bg-white/75 p-4">
              <div className="font-semibold">{item.tenantName ?? "Unknown tenant"}</div>
              <div className="text-sm text-[var(--ink-2)]">
                {item.status} • {item.importedRows}/{item.totalRows} imported • {item.failedRows} failed
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
