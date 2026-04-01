import { NextResponse } from "next/server";
import { query } from "@/server/db/pool";
import { resolveRequestContext } from "@/server/services/request-context";
import { getInterviewSessionForStudent } from "@/server/queries/student";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const context = await resolveRequestContext();
  if (!context?.activeMembership || context.activeMembership.role !== "student") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { sessionId } = await params;
  const session = await getInterviewSessionForStudent(
    context.activeMembership.tenantId,
    context.userId,
    sessionId,
  );

  if (!session) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 });
  }

  return NextResponse.json(session);
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const context = await resolveRequestContext();
  if (!context?.activeMembership || context.activeMembership.role !== "student") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { sessionId } = await params;
  const body = (await request.json()) as { status?: "processing" | "completed" | "failed" };
  if (!body.status) {
    return NextResponse.json({ error: "Missing status" }, { status: 400 });
  }

  await query(
    `
      UPDATE placement.interview_sessions
      SET
        status = $2::placement.interview_status,
        analysis_status = CASE
          WHEN $2 = 'processing' THEN 'processing'::placement.analysis_status
          WHEN $2 = 'failed' THEN 'failed'::placement.analysis_status
          ELSE analysis_status
        END,
        transcript_status = CASE
          WHEN $2 = 'processing' THEN 'processing'::placement.analysis_status
          WHEN $2 = 'failed' THEN 'failed'::placement.analysis_status
          ELSE transcript_status
        END,
        scoring_status = CASE
          WHEN $2 = 'processing' THEN 'processing'::placement.interview_scoring_status
          WHEN $2 = 'failed' THEN 'failed'::placement.interview_scoring_status
          ELSE scoring_status
        END,
        review_status = CASE
          WHEN $2 = 'processing' THEN 'pending'::placement.interview_review_status
          WHEN $2 = 'failed' THEN 'needs_review'::placement.interview_review_status
          ELSE review_status
        END,
        review_reason = CASE
          WHEN $2 = 'failed' THEN COALESCE(review_reason, 'Interview processing failed before report generation.')
          ELSE review_reason
        END,
        ended_at = CASE WHEN $2 IN ('processing', 'completed', 'failed') THEN COALESCE(ended_at, NOW()) ELSE ended_at END
      WHERE id = $1
        AND tenant_id = $3
        AND student_user_id = $4
        AND status NOT IN ('completed', 'failed')
    `,
    [sessionId, body.status, context.activeMembership.tenantId, context.userId],
  );

  return NextResponse.json({ ok: true });
}
