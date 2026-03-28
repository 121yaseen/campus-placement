import { ResumeAnalyserWorkspace } from "@/components/resume-analyser/workspace";
import { requirePageRole } from "@/server/guards/page";
import { listStudentResumeAnalyses } from "@/server/queries/resume-analyser";

export default async function StudentResumeAnalyserPage() {
  const context = await requirePageRole("student");
  const analyses = await listStudentResumeAnalyses(
    context.activeMembership!.tenantId,
    context.userId,
  );

  return <ResumeAnalyserWorkspace initialAnalyses={analyses} />;
}
