import { notFound } from "next/navigation";
import { InterviewReportView } from "@/components/reports/interview-report-view";
import { requirePageRole } from "@/server/guards/page";
import { getInterviewReportForAdmin } from "@/server/queries/admin";

export default async function AdminInterviewReportPage({
  params,
}: {
  params: Promise<{ reportId: string }>;
}) {
  const { reportId } = await params;
  const context = await requirePageRole("college_admin");
  const report = await getInterviewReportForAdmin(
    context.activeMembership!.tenantId,
    reportId,
  );

  if (!report) {
    notFound();
  }

  return <InterviewReportView report={report} audience="admin" />;
}
