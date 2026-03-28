type ScoringQuestion = {
  answerKey: {
    correctOption: string;
  };
  selectedOption: string | null;
  weaknessTags: string[];
};

export type AptitudeOutcome = {
  correctCount: number;
  totalQuestions: number;
  scorePercent: number;
  weakAreaTags: string[];
};

export function calculateAptitudeOutcome(
  questions: ScoringQuestion[],
): AptitudeOutcome {
  const evaluated = questions.map((question) => ({
    ...question,
    isCorrect:
      question.selectedOption != null &&
      question.answerKey.correctOption === question.selectedOption,
  }));

  const correctCount = evaluated.filter((question) => question.isCorrect).length;
  const totalQuestions = evaluated.length;
  const scorePercent = totalQuestions
    ? Number(((correctCount / totalQuestions) * 100).toFixed(2))
    : 0;
  const weakAreaTags = Array.from(
    new Set(
      evaluated
        .filter((question) => !question.isCorrect)
        .flatMap((question) => question.weaknessTags),
    ),
  );

  return {
    correctCount,
    totalQuestions,
    scorePercent,
    weakAreaTags,
  };
}
