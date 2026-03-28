import "server-only";

import type { AptitudeOutcome } from "@/lib/aptitude/scoring";
import {
  recordReadinessSnapshot,
  recordUsageEvent,
} from "@/server/services/analytics";

export async function recordAptitudeAttemptCompletionEffects(input: {
  tenantId: string;
  userId: string;
  attemptId: string;
  testId: string;
  title: string;
  outcome: AptitudeOutcome;
}) {
  await recordReadinessSnapshot({
    tenantId: input.tenantId,
    studentUserId: input.userId,
    sourceType: "aptitude_attempt",
    sourceId: input.attemptId,
    readinessScore: input.outcome.scorePercent,
    aptitudeScore: input.outcome.scorePercent,
    summary: {
      title: input.title,
      weakAreaTags: input.outcome.weakAreaTags,
    },
  });

  await recordUsageEvent({
    tenantId: input.tenantId,
    userId: input.userId,
    eventName: "aptitude_test_completed",
    eventProperties: {
      attemptId: input.attemptId,
      testId: input.testId,
      scorePercent: input.outcome.scorePercent,
    },
  });
}
