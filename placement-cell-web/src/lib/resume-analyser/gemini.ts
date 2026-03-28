import {
  buildDocxResumePrompt,
  buildPdfResumePrompt,
  GEMINI_RESUME_MODEL,
  RESUME_ANALYSIS_SYSTEM_INSTRUCTION,
} from "@/lib/resume-analyser/prompt";
import {
  RESUME_SECTION_KEYS,
  getResumeAnalysisValidationErrors,
  parseResumeAnalysis,
  type ResumeAnalysis,
} from "@/lib/resume-analyser/types";

interface PdfResumePayload {
  mode: "pdf";
  base64Data: string;
}

interface DocxResumePayload {
  mode: "docx";
  extractedText: string;
}

type ResumePayload = PdfResumePayload | DocxResumePayload;

interface AnalyzeResumeParams {
  resume: ResumePayload;
  jobDescription?: string;
  targetRole?: string;
}

interface GeminiResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
      }>;
    };
  }>;
  promptFeedback?: {
    blockReason?: string;
    blockReasonMessage?: string;
  };
  error?: {
    message?: string;
  };
}

function asInteger(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.round(value);
  }

  if (typeof value === "string") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return Math.round(parsed);
    }
  }

  return null;
}

function normalizePriority(value: unknown) {
  if (typeof value !== "string") {
    return value;
  }

  const map: Record<string, string> = {
    critical: "Critical",
    high: "High",
    medium: "Medium",
    low: "Low",
  };

  return map[value.trim().toLowerCase()] ?? value;
}

function normalizeAtsSeverity(value: unknown) {
  if (typeof value !== "string") {
    return value;
  }

  const map: Record<string, string> = {
    blocker: "Blocker",
    high: "High",
    medium: "Medium",
    low: "Low",
  };

  return map[value.trim().toLowerCase()] ?? value;
}

function normalizeOverallVerdict(scoreValue: unknown, verdictValue: unknown) {
  const score = asInteger(scoreValue);

  if (typeof verdictValue === "string") {
    const map: Record<string, string> = {
      excellent: "Excellent",
      good: "Good",
      "needs work": "Needs Work",
      "needs improvement": "Needs Work",
      weak: "Needs Work",
      poor: "Poor",
      acceptable: "Good",
      strong: score !== null && score >= 80 ? "Excellent" : "Good",
    };

    const normalized = map[verdictValue.trim().toLowerCase()];
    if (normalized) {
      return normalized;
    }
  }

  if (score === null) {
    return verdictValue;
  }

  if (score >= 80) return "Excellent";
  if (score >= 60) return "Good";
  if (score >= 40) return "Needs Work";
  return "Poor";
}

function normalizeSectionVerdict(
  scoreValue: unknown,
  verdictValue: unknown,
  sectionKey: (typeof RESUME_SECTION_KEYS)[number],
) {
  const score = asInteger(scoreValue);
  const formattingLike =
    sectionKey === "formatting" || sectionKey === "keywords";

  if (typeof verdictValue === "string") {
    const normalized = verdictValue.trim().toLowerCase();
    const map = formattingLike
      ? {
          strong: "Strong",
          acceptable: "Acceptable",
          "needs work": "Needs Work",
          "needs improvement": "Needs Work",
          poor: "Poor",
          weak: "Needs Work",
          good: score !== null && score >= 80 ? "Strong" : "Acceptable",
        }
      : {
          strong: "Strong",
          acceptable: "Acceptable",
          "needs work": "Needs Work",
          "needs improvement": "Needs Work",
          missing: "Missing",
          poor: score === 0 ? "Missing" : "Needs Work",
          weak: "Needs Work",
          good: score !== null && score >= 80 ? "Strong" : "Acceptable",
        };

    if (map[normalized as keyof typeof map]) {
      return map[normalized as keyof typeof map];
    }
  }

  if (score === null) {
    return verdictValue;
  }

  if (formattingLike) {
    if (score >= 80) return "Strong";
    if (score >= 60) return "Acceptable";
    if (score >= 40) return "Needs Work";
    return "Poor";
  }

  if (score === 0) return "Missing";
  if (score >= 80) return "Strong";
  if (score >= 60) return "Acceptable";
  return "Needs Work";
}

function normalizeJdMatchVerdict(scoreValue: unknown, verdictValue: unknown) {
  const score = asInteger(scoreValue);

  if (typeof verdictValue === "string") {
    const map: Record<string, string> = {
      "strong match": "Strong Match",
      "moderate match": "Moderate Match",
      "weak match": "Weak Match",
      "poor match": "Poor Match",
      strong: "Strong Match",
      moderate: "Moderate Match",
      weak: "Weak Match",
      poor: "Poor Match",
      good: score !== null && score >= 80 ? "Strong Match" : "Moderate Match",
      acceptable: "Moderate Match",
      "needs work": "Weak Match",
    };

    const normalized = map[verdictValue.trim().toLowerCase()];
    if (normalized) {
      return normalized;
    }
  }

  if (score === null) {
    return verdictValue;
  }

  if (score >= 80) return "Strong Match";
  if (score >= 60) return "Moderate Match";
  if (score >= 40) return "Weak Match";
  return "Poor Match";
}

function normalizeRequirementPriority(value: unknown) {
  if (typeof value !== "string") {
    return value;
  }

  const map: Record<string, string> = {
    "must-have": "Must-have",
    musthave: "Must-have",
    must: "Must-have",
    required: "Must-have",
    "nice-to-have": "Nice-to-have",
    nicetohave: "Nice-to-have",
    optional: "Nice-to-have",
  };

  return map[value.trim().toLowerCase()] ?? value;
}

function normalizeParsedResumeAnalysis(value: unknown) {
  if (!value || typeof value !== "object") {
    return value;
  }

  const root = structuredClone(value) as Record<string, unknown>;
  const overallScore = asInteger(root.overallScore);

  if (overallScore !== null) {
    root.overallScore = overallScore;
  }

  root.overallVerdict = normalizeOverallVerdict(
    root.overallScore,
    root.overallVerdict,
  );

  if (root.sections && typeof root.sections === "object") {
    for (const key of RESUME_SECTION_KEYS) {
      const section = (root.sections as Record<string, unknown>)[key];
      if (!section || typeof section !== "object") {
        continue;
      }

      const record = section as Record<string, unknown>;
      const score = asInteger(record.score);
      if (score !== null) {
        record.score = score;
      }

      record.verdict = normalizeSectionVerdict(record.score, record.verdict, key);

      if (Array.isArray(record.improvements)) {
        record.improvements = record.improvements.map((item) => {
          if (!item || typeof item !== "object") {
            return item;
          }

          const normalized = { ...(item as Record<string, unknown>) };
          normalized.priority = normalizePriority(normalized.priority);
          if (
            normalized.example === null ||
            (typeof normalized.example === "string" &&
              normalized.example.trim() === "")
          ) {
            delete normalized.example;
          }

          return normalized;
        });
      }
    }
  }

  if (root.ats && typeof root.ats === "object") {
    const ats = root.ats as Record<string, unknown>;
    const score = asInteger(ats.score);
    if (score !== null) {
      ats.score = score;
    }

    if (typeof ats.passesATS === "string") {
      ats.passesATS = ats.passesATS.trim().toLowerCase() === "true";
    }

    if (Array.isArray(ats.issues)) {
      ats.issues = ats.issues.map((issue) => {
        if (!issue || typeof issue !== "object") {
          return issue;
        }

        const normalized = { ...(issue as Record<string, unknown>) };
        normalized.severity = normalizeAtsSeverity(normalized.severity);
        return normalized;
      });
    }
  }

  if (root.jdMatch && typeof root.jdMatch === "object") {
    const jd = root.jdMatch as Record<string, unknown>;
    const score = asInteger(jd.matchScore);
    if (score !== null) {
      jd.matchScore = score;
    }

    jd.matchVerdict = normalizeJdMatchVerdict(jd.matchScore, jd.matchVerdict);

    if (Array.isArray(jd.missingRequirements)) {
      jd.missingRequirements = jd.missingRequirements.map((item) => {
        if (!item || typeof item !== "object") {
          return item;
        }

        const normalized = { ...(item as Record<string, unknown>) };
        normalized.priority = normalizeRequirementPriority(normalized.priority);
        return normalized;
      });
    }
  }

  if (root.rewrittenSections && typeof root.rewrittenSections === "object") {
    const rewritten = root.rewrittenSections as Record<string, unknown>;
    const fallbackMap = {
      professionalSummary:
        "No professional summary rewrite was generated. Use the section feedback above to rewrite this part.",
      workExperienceBullets:
        "No bullet rewrites were generated. Use the work experience suggestions above to strengthen your bullets.",
      skillsSection:
        "No skills rewrite was generated. Group your skills into clear categories such as Languages, Frameworks, and Tools.",
    } as const;

    for (const [key, fallback] of Object.entries(fallbackMap)) {
      const currentValue = rewritten[key];
      if (typeof currentValue !== "string" || currentValue.trim() === "") {
        rewritten[key] = fallback;
      }
    }
  }

  if (Array.isArray(root.topPriorityActions)) {
    root.topPriorityActions = root.topPriorityActions.map((item) => {
      if (!item || typeof item !== "object") {
        return item;
      }

      const normalized = { ...(item as Record<string, unknown>) };
      const rank = asInteger(normalized.rank);
      if (rank !== null) {
        normalized.rank = rank;
      }

      return normalized;
    });
  }

  if (root.detailedChecks && typeof root.detailedChecks === "object") {
    const checks = root.detailedChecks as Record<string, unknown>;
    const intFields = [
      "wordCount",
      "estimatedPages",
      "bulletCount",
      "quantifiedBulletsPercent",
    ] as const;

    for (const field of intFields) {
      const value = asInteger(checks[field]);
      if (value !== null) {
        checks[field] = value;
      }
    }

    const boolFields = [
      "hasLinkedIn",
      "hasPortfolio",
      "hasPhoneNumber",
      "hasEmail",
    ] as const;

    for (const field of boolFields) {
      if (typeof checks[field] === "string") {
        checks[field] = checks[field].trim().toLowerCase() === "true";
      }
    }

    const readabilityMap: Record<string, string> = {
      easy: "Easy",
      moderate: "Moderate",
      complex: "Complex",
    };
    const consistencyMap: Record<string, string> = {
      consistent: "Consistent",
      mixed: "Mixed",
      inconsistent: "Inconsistent",
    };

    if (typeof checks.readabilityLevel === "string") {
      checks.readabilityLevel =
        readabilityMap[checks.readabilityLevel.trim().toLowerCase()] ??
        checks.readabilityLevel;
    }
    if (typeof checks.tenseConsistency === "string") {
      checks.tenseConsistency =
        consistencyMap[checks.tenseConsistency.trim().toLowerCase()] ??
        checks.tenseConsistency;
    }
    if (typeof checks.dateFormatConsistency === "string") {
      checks.dateFormatConsistency =
        consistencyMap[checks.dateFormatConsistency.trim().toLowerCase()] ??
        checks.dateFormatConsistency;
    }
    if (typeof checks.bulletLengthConsistency === "string") {
      checks.bulletLengthConsistency =
        consistencyMap[checks.bulletLengthConsistency.trim().toLowerCase()] ??
        checks.bulletLengthConsistency;
    }

    if (!Array.isArray(checks.weakVerbsFound)) {
      checks.weakVerbsFound = [];
    }
    if (!Array.isArray(checks.fillerPhrasesFound)) {
      checks.fillerPhrasesFound = [];
    }
  } else {
    delete root.detailedChecks;
  }

  return root;
}

function getGeminiApiKey() {
  const apiKey =
    process.env.GOOGLE_API_KEY ??
    process.env.GEMINI_API_KEY ??
    process.env.NEXT_PUBLIC_GOOGLE_API_KEY;

  if (!apiKey) {
    throw new Error(
      "Resume analysis is not configured. Set GOOGLE_API_KEY or GEMINI_API_KEY.",
    );
  }

  return apiKey;
}

function buildGeminiEndpoint() {
  return `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_RESUME_MODEL}:generateContent?key=${getGeminiApiKey()}`;
}

function extractCandidateText(payload: GeminiResponse) {
  const text = payload.candidates?.[0]?.content?.parts
    ?.map((part) => part.text ?? "")
    .join("")
    .trim();

  if (text) {
    return text;
  }

  if (payload.error?.message) {
    throw new Error(payload.error.message);
  }

  if (payload.promptFeedback?.blockReasonMessage) {
    throw new Error(payload.promptFeedback.blockReasonMessage);
  }

  if (payload.promptFeedback?.blockReason) {
    throw new Error(payload.promptFeedback.blockReason);
  }

  throw new Error("Gemini did not return any content.");
}

function parseJsonPayload(text: string) {
  try {
    return JSON.parse(text);
  } catch {
    const withoutFence = text.replace(/^```json\s*|\s*```$/gim, "").trim();

    try {
      return JSON.parse(withoutFence);
    } catch {
      const firstBrace = withoutFence.indexOf("{");
      const lastBrace = withoutFence.lastIndexOf("}");

      if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
        return null;
      }

      try {
        return JSON.parse(withoutFence.slice(firstBrace, lastBrace + 1));
      } catch {
        return null;
      }
    }
  }
}

async function requestGeminiAnalysis(
  resume: ResumePayload,
  jobDescription?: string,
  targetRole?: string,
) {
  const prompt =
    resume.mode === "pdf"
      ? buildPdfResumePrompt(jobDescription, targetRole)
      : buildDocxResumePrompt(resume.extractedText, jobDescription, targetRole);

  const parts =
    resume.mode === "pdf"
      ? [
          {
            inlineData: {
              mimeType: "application/pdf",
              data: resume.base64Data,
            },
          },
          { text: prompt },
        ]
      : [{ text: prompt }];

  const response = await fetch(buildGeminiEndpoint(), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: RESUME_ANALYSIS_SYSTEM_INSTRUCTION }],
      },
      contents: [{ role: "user", parts }],
      generationConfig: {
        temperature: 0.2,
        maxOutputTokens: 16384,
        responseMimeType: "application/json",
      },
    }),
    cache: "no-store",
  });

  if (!response.ok) {
    let message = `Gemini request failed with status ${response.status}`;

    try {
      const payload = (await response.json()) as GeminiResponse;
      if (payload.error?.message) {
        message = payload.error.message;
      }
    } catch {
      // Ignore non-JSON upstream responses.
    }

    throw new Error(message);
  }

  const payload = (await response.json()) as GeminiResponse;
  const rawText = extractCandidateText(payload);
  const parsed = parseJsonPayload(rawText);

  if (!parsed) {
    console.error("[resume-analyser] Gemini JSON parse failed", {
      rawTextPreview: rawText.slice(0, 1500),
    });
    return null;
  }

  const normalized = normalizeParsedResumeAnalysis(parsed);
  const hasJd = Boolean(jobDescription?.trim());

  if (normalized && typeof normalized === "object" && !hasJd) {
    delete (normalized as Record<string, unknown>).jdMatch;
  }

  const analysis = parseResumeAnalysis(normalized, hasJd);

  if (!analysis) {
    console.error("[resume-analyser] Gemini response failed schema validation", {
      validationErrors: getResumeAnalysisValidationErrors(normalized, hasJd),
      rawTextPreview: rawText.slice(0, 2000),
    });
  }

  return analysis;
}

export async function analyzeResumeWithGemini({
  resume,
  jobDescription,
  targetRole,
}: AnalyzeResumeParams): Promise<{
  analysis: ResumeAnalysis | null;
  validationFailed: boolean;
}> {
  const analysis = await requestGeminiAnalysis(
    resume,
    jobDescription,
    targetRole,
  );

  return {
    analysis,
    validationFailed: !analysis,
  };
}
