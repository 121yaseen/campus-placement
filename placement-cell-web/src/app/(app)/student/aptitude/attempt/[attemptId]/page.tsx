import { notFound } from "next/navigation";
import { AttemptClient } from "@/components/aptitude/attempt-client";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requirePageRole } from "@/server/guards/page";
import { getAttemptDetailsForStudent } from "@/server/queries/student";

export default async function AptitudeAttemptPage({
  params,
}: {
  params: Promise<{ attemptId: string }>;
}) {
  const { attemptId } = await params;
  const context = await requirePageRole("student");
  const attempt = await getAttemptDetailsForStudent(
    context.activeMembership!.tenantId,
    context.userId,
    attemptId,
  );

  if (!attempt) {
    notFound();
  }

  if (attempt.status === "submitted") {
    return (
      <div className="space-y-6">
        <div>
          <Badge>Result review</Badge>
          <h1 className="mt-3 font-display text-4xl font-semibold">{attempt.title}</h1>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <Card className="p-5">
            <CardHeader>
              <CardTitle className="text-base">Score</CardTitle>
            </CardHeader>
            <CardContent className="text-3xl font-semibold text-[var(--brand)]">
              {Number(attempt.scorePercent ?? 0).toFixed(0)}%
            </CardContent>
          </Card>
          <Card className="p-5">
            <CardHeader>
              <CardTitle className="text-base">Correct</CardTitle>
            </CardHeader>
            <CardContent className="text-3xl font-semibold">
              {attempt.correctCount}/{attempt.totalQuestions}
            </CardContent>
          </Card>
          <Card className="p-5">
            <CardHeader>
              <CardTitle className="text-base">Weak areas</CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-[var(--ink-2)]">
              {attempt.weakAreaTags.join(", ") || "None captured"}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          {attempt.questions.map((question) => (
            <Card key={question.questionId} className="p-5">
              <CardHeader>
                <CardTitle className="text-lg">
                  Question {question.questionOrder}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="font-medium">{question.prompt}</div>
                <div className="space-y-2">
                  {question.choices.map((choice, index) => {
                    const option = String.fromCharCode(65 + index);
                    const isSelected = question.selectedOption === option;
                    const isCorrect = question.answerKey.correctOption === option;

                    return (
                      <div
                        key={option}
                        className={`rounded-2xl border px-4 py-3 text-sm ${
                          isCorrect
                            ? "border-green-600 bg-green-50"
                            : isSelected
                              ? "border-orange-600 bg-orange-50"
                              : "border-[var(--line)] bg-white/75"
                        }`}
                      >
                        <span className="mr-3 font-semibold">{option}.</span>
                        {choice}
                      </div>
                    );
                  })}
                </div>
                <p className="text-sm leading-6 text-[var(--ink-2)]">
                  {question.explanation}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    );
  }

  return (
    <AttemptClient
      attemptId={attempt.attemptId}
      title={attempt.title}
      expiresAt={attempt.expiresAt}
      questions={attempt.questions}
    />
  );
}
