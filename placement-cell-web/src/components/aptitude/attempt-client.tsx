"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

type AttemptQuestion = {
  questionId: string;
  questionOrder: number;
  prompt: string;
  choices: string[];
  explanation: string | null;
  selectedOption: string | null;
};

type AttemptClientProps = {
  attemptId: string;
  title: string;
  expiresAt: string | null;
  questions: AttemptQuestion[];
};

export function AttemptClient({
  attemptId,
  title,
  expiresAt,
  questions,
}: AttemptClientProps) {
  const router = useRouter();
  const [answers, setAnswers] = useState<Record<string, string | null>>(
    Object.fromEntries(
      questions.map((question) => [question.questionId, question.selectedOption]),
    ),
  );
  const [saving, setSaving] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submitGuard = useRef(false);

  const initialSecondsLeft = useMemo(() => {
    if (!expiresAt) {
      return null;
    }

    return Math.max(
      0,
      Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000),
    );
  }, [expiresAt]);

  const [secondsLeft, setSecondsLeft] = useState<number | null>(initialSecondsLeft);

  const saveAnswer = async (
    questionId: string,
    questionOrder: number,
    selectedOption: string,
  ) => {
    setAnswers((current) => ({
      ...current,
      [questionId]: selectedOption,
    }));
    setSaving(questionId);

    try {
      await fetch(`/api/aptitude/attempts/${attemptId}/answers`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          questionId,
          questionOrder,
          selectedOption,
        }),
      });
    } finally {
      setSaving(null);
    }
  };

  const submitAttempt = async () => {
    if (submitGuard.current) {
      return;
    }

    submitGuard.current = true;
    setSubmitting(true);

    try {
      await fetch(`/api/aptitude/attempts/${attemptId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ action: "submit" }),
      });
      router.refresh();
    } finally {
      setSubmitting(false);
      submitGuard.current = false;
    }
  };

  const submitOnTimeout = useEffectEvent(() => {
    void submitAttempt();
  });

  useEffect(() => {
    if (secondsLeft == null) {
      return;
    }

    const timer = window.setInterval(() => {
      setSecondsLeft((current) => {
        if (current == null) {
          return current;
        }

        if (current <= 1) {
          window.clearInterval(timer);
          submitOnTimeout();
          return 0;
        }

        return current - 1;
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [secondsLeft]);

  const formattedTime = secondsLeft == null
    ? "Untimed"
    : `${String(Math.floor(secondsLeft / 60)).padStart(2, "0")}:${String(
        secondsLeft % 60,
      ).padStart(2, "0")}`;

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 rounded-[28px] border border-[var(--line)] bg-white/70 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-2xl font-semibold">{title}</h2>
          <p className="mt-1 text-sm text-[var(--ink-2)]">
            Answers are saved as you move. Submit before the timer ends.
          </p>
        </div>
        <div className="rounded-2xl bg-[var(--brand)] px-4 py-3 text-center text-white">
          <div className="text-xs uppercase tracking-[0.18em]">Time left</div>
          <div className="mt-1 text-2xl font-semibold">{formattedTime}</div>
        </div>
      </div>

      <div className="space-y-5">
        {questions.map((question) => (
          <section
            key={question.questionId}
            className="rounded-[28px] border border-[var(--line)] bg-white/70 p-5"
          >
            <div className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--ink-2)]">
              Question {question.questionOrder}
            </div>
            <h3 className="mt-2 text-lg font-semibold">{question.prompt}</h3>
            <div className="mt-4 grid gap-3">
              {question.choices.map((choice, index) => {
                const option = String.fromCharCode(65 + index);
                const isSelected = answers[question.questionId] === option;

                return (
                  <button
                    key={option}
                    type="button"
                    onClick={() =>
                      void saveAnswer(question.questionId, question.questionOrder, option)
                    }
                    className={`rounded-2xl border px-4 py-3 text-left transition ${
                      isSelected
                        ? "border-[var(--brand)] bg-[var(--brand)]/10"
                        : "border-[var(--line)] bg-white hover:bg-[var(--surface-1)]"
                    }`}
                  >
                    <span className="mr-3 font-semibold">{option}.</span>
                    {choice}
                  </button>
                );
              })}
            </div>
            {saving === question.questionId ? (
              <p className="mt-3 text-xs text-[var(--ink-2)]">Saving answer...</p>
            ) : null}
          </section>
        ))}
      </div>

      <div className="flex justify-end">
        <Button onClick={() => void submitAttempt()} disabled={submitting}>
          {submitting ? "Submitting..." : "Submit test"}
        </Button>
      </div>
    </div>
  );
}
