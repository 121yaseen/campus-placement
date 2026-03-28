import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { Input } from "@/components/ui/input";
import { requirePageRole } from "@/server/guards/page";
import { getPlatformColleges } from "@/server/queries/platform";

export default async function PlatformCollegesPage() {
  await requirePageRole("platform_admin");
  const colleges = await getPlatformColleges();

  return (
    <div className="space-y-6">
      <div>
        <Badge>Tenants</Badge>
        <h1 className="mt-3 font-display text-4xl font-semibold">Colleges and tenant creation</h1>
      </div>

      <Card className="p-6">
        <CardHeader>
          <CardTitle>Create tenant</CardTitle>
          <CardDescription>Create a college tenant and optionally invite the first admin.</CardDescription>
        </CardHeader>
        <CardContent>
          <form action="/api/platform/tenants" method="post" className="grid gap-3 lg:grid-cols-4">
            <Input name="name" placeholder="Lakeside Institute of Technology" required />
            <Input name="slug" placeholder="lakeside-institute" />
            <Input name="adminEmail" type="email" placeholder="placement-admin@college.edu" />
            <FormSubmitButton pendingLabel="Creating tenant...">Create tenant</FormSubmitButton>
          </form>
        </CardContent>
      </Card>

      <div className="grid gap-5 xl:grid-cols-2">
        {colleges.map((college) => (
          <Link key={college.tenantId} href={`/platform/colleges/${college.tenantId}`}>
            <Card className="p-6 transition hover:bg-white/85">
              <CardHeader>
                <CardTitle>{college.name}</CardTitle>
                <CardDescription>{college.slug}</CardDescription>
              </CardHeader>
              <CardContent className="flex items-center justify-between gap-4">
                <div className="text-sm text-[var(--ink-2)]">Students {college.studentCount}</div>
                <div className="font-semibold text-[var(--brand)]">
                  Avg readiness {college.avgReadiness ? Number(college.avgReadiness).toFixed(0) : "NA"}%
                </div>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
