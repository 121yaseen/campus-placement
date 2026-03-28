import { NextResponse } from "next/server";
import { resolveRequestContext } from "@/server/services/request-context";
import { saveAttemptAnswer } from "@/server/queries/student";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ attemptId: string }> },
) {
  const context = await resolveRequestContext();
  if (!context?.activeMembership || context.activeMembership.role !== "student") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { attemptId } = await params;
  const body = (await request.json()) as {
    questionId?: string;
    questionOrder?: number;
    selectedOption?: string;
  };

  if (!body.questionId || !body.questionOrder || !body.selectedOption) {
    return NextResponse.json(
      { error: "Missing answer payload" },
      { status: 400 },
    );
  }

  try {
    await saveAttemptAnswer({
      tenantId: context.activeMembership.tenantId,
      userId: context.userId,
      attemptId,
      questionId: body.questionId,
      questionOrder: body.questionOrder,
      selectedOption: body.selectedOption,
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Failed to save answer",
      },
      { status: 400 },
    );
  }
}
