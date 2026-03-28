import { notFound } from "next/navigation";
import { InterviewReportView } from "@/components/reports/interview-report-view";
import { requirePageRole } from "@/server/guards/page";
import { getInterviewReportForUser } from "@/server/queries/student";

export default async function StudentInterviewReportPage({
  params,
}: {
  params: Promise<{ reportId: string }>;
}) {
  const { reportId } = await params;
  const context = await requirePageRole("student");
  const report = await getInterviewReportForUser(
    context.activeMembership!.tenantId,
    context.userId,
    reportId,
  );

  if (!report) {
    notFound();
  }

  return <InterviewReportView report={report} audience="student" />;
}
