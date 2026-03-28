import { describe, expect, it } from "vitest";

import { calculateAptitudeOutcome } from "@/lib/aptitude/scoring";

describe("calculateAptitudeOutcome", () => {
  it("computes score and weak areas from mixed answers", () => {
    const outcome = calculateAptitudeOutcome([
      {
        answerKey: { correctOption: "A" },
        selectedOption: "A",
        weaknessTags: ["quantitative"],
      },
      {
        answerKey: { correctOption: "C" },
        selectedOption: "B",
        weaknessTags: ["quantitative", "attention-to-detail"],
      },
      {
        answerKey: { correctOption: "D" },
        selectedOption: null,
        weaknessTags: ["verbal"],
      },
    ]);

    expect(outcome).toEqual({
      correctCount: 1,
      totalQuestions: 3,
      scorePercent: 33.33,
      weakAreaTags: ["quantitative", "attention-to-detail", "verbal"],
    });
  });

  it("returns zeros for empty submissions", () => {
    expect(calculateAptitudeOutcome([])).toEqual({
      correctCount: 0,
      totalQuestions: 0,
      scorePercent: 0,
      weakAreaTags: [],
    });
  });
});
