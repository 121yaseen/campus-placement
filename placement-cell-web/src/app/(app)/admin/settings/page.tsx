import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requirePageRole } from "@/server/guards/page";
import { getAdminSettingsData } from "@/server/queries/admin";

export default async function AdminSettingsPage() {
  const context = await requirePageRole("college_admin");
  const data = await getAdminSettingsData(context.activeMembership!.tenantId);

  return (
    <div className="space-y-6">
      <div>
        <Badge>Tenant settings</Badge>
        <h1 className="mt-3 font-display text-4xl font-semibold">Departments, batches, and invite audit</h1>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="p-6">
          <CardHeader>
            <CardTitle>Departments</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {data.departments.map((department) => (
              <div key={department.id} className="rounded-2xl bg-white/75 px-4 py-3 text-sm">
                {department.code} • {department.name}
              </div>
            ))}
          </CardContent>
        </Card>
        <Card className="p-6">
          <CardHeader>
            <CardTitle>Batches</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {data.batches.map((batch) => (
              <div key={batch.id} className="rounded-2xl bg-white/75 px-4 py-3 text-sm">
                {batch.name} • {batch.graduationYear ?? "NA"}
              </div>
            ))}
          </CardContent>
        </Card>
        <Card className="p-6">
          <CardHeader>
            <CardTitle>Recent invites</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {data.recentInvites.map((invite) => (
              <div key={`${invite.email}-${invite.createdAt}`} className="rounded-2xl bg-white/75 px-4 py-3 text-sm">
                <div className="font-semibold">{invite.email}</div>
                <div className="text-[var(--ink-2)]">{invite.role} • {invite.status}</div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
