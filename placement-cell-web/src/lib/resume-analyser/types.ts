import { z } from "zod";

export const RESUME_SECTION_KEYS = [
  "contactInfo",
  "professionalSummary",
  "workExperience",
  "education",
  "skills",
  "formatting",
  "achievements",
  "keywords",
] as const;

export type ResumeSectionKey = (typeof RESUME_SECTION_KEYS)[number];
export type ResumeFileType = "pdf" | "docx";
export type ImprovementPriority = "Critical" | "High" | "Medium" | "Low";
export type SectionVerdict = "Strong" | "Acceptable" | "Needs Work" | "Missing";
export type FormattingVerdict = "Strong" | "Acceptable" | "Needs Work" | "Poor";
export type OverallVerdict = "Excellent" | "Good" | "Needs Work" | "Poor";
export type AtsIssueSeverity = "Blocker" | "High" | "Medium" | "Low";
export type JdMatchVerdict =
  | "Strong Match"
  | "Moderate Match"
  | "Weak Match"
  | "Poor Match";
export type JdRequirementPriority = "Must-have" | "Nice-to-have";
export type ReadabilityLevel = "Easy" | "Moderate" | "Complex";
export type ConsistencyLevel = "Consistent" | "Mixed" | "Inconsistent";
export type DateFormatConsistency = "Consistent" | "Inconsistent";

const resumeImprovementSchema = z.object({
  priority: z.enum(["Critical", "High", "Medium", "Low"]),
  issue: z.string().trim().min(1),
  why: z.string().trim().min(1),
  fix: z.string().trim().min(1),
  example: z.string().trim().min(1).optional(),
});

const sectionSchema = z.object({
  score: z.number().int().min(0).max(100),
  verdict: z.enum(["Strong", "Acceptable", "Needs Work", "Missing"]),
  feedback: z.string().trim().min(1),
  improvements: z.array(resumeImprovementSchema),
});

const formattingSectionSchema = z.object({
  score: z.number().int().min(0).max(100),
  verdict: z.enum(["Strong", "Acceptable", "Needs Work", "Poor"]),
  feedback: z.string().trim().min(1),
  improvements: z.array(resumeImprovementSchema),
});

const atsIssueSchema = z.object({
  severity: z.enum(["Blocker", "High", "Medium", "Low"]),
  issue: z.string().trim().min(1),
  impact: z.string().trim().min(1),
  fix: z.string().trim().min(1),
});

const atsAnalysisSchema = z.object({
  score: z.number().int().min(0).max(100),
  passesATS: z.boolean(),
  systemNote: z.string().trim().min(1),
  issues: z.array(atsIssueSchema),
  presentKeywords: z.array(z.string().trim().min(1)),
  missingKeywords: z.array(z.string().trim().min(1)),
  parsingRisks: z.array(z.string().trim().min(1)),
});

const jdMissingRequirementSchema = z.object({
  requirement: z.string().trim().min(1),
  priority: z.enum(["Must-have", "Nice-to-have"]),
  suggestion: z.string().trim().min(1),
});

const jdMatchSchema = z.object({
  matchScore: z.number().int().min(0).max(100),
  matchVerdict: z.enum([
    "Strong Match",
    "Moderate Match",
    "Weak Match",
    "Poor Match",
  ]),
  matchedRequirements: z.array(z.string().trim().min(1)),
  missingRequirements: z.array(jdMissingRequirementSchema),
  keywordGaps: z.array(z.string().trim().min(1)),
  recommendation: z.string().trim().min(1),
});

const rewrittenSectionsSchema = z.object({
  professionalSummary: z.string().trim().min(1),
  workExperienceBullets: z.string().trim().min(1),
  skillsSection: z.string().trim().min(1),
});

const topPriorityActionSchema = z.object({
  rank: z.number().int().min(1).max(10),
  action: z.string().trim().min(1),
  expectedImpact: z.string().trim().min(1),
});

export const detailedChecksSchema = z.object({
  wordCount: z.number().int().min(0),
  estimatedPages: z.number().int().min(0),
  bulletCount: z.number().int().min(0),
  quantifiedBulletsPercent: z.number().int().min(0).max(100),
  weakVerbsFound: z.array(z.string().trim().min(1)),
  fillerPhrasesFound: z.array(z.string().trim().min(1)),
  readabilityLevel: z.enum(["Easy", "Moderate", "Complex"]),
  tenseConsistency: z.enum(["Consistent", "Mixed", "Inconsistent"]),
  hasLinkedIn: z.boolean(),
  hasPortfolio: z.boolean(),
  hasPhoneNumber: z.boolean(),
  hasEmail: z.boolean(),
  dateFormatConsistency: z.enum(["Consistent", "Inconsistent"]),
  bulletLengthConsistency: z.enum(["Consistent", "Mixed", "Inconsistent"]),
});

const resumeAnalysisSchema = z.object({
  overallScore: z.number().int().min(0).max(100),
  overallVerdict: z.enum(["Excellent", "Good", "Needs Work", "Poor"]),
  summary: z.string().trim().min(1),
  sections: z.object({
    contactInfo: sectionSchema,
    professionalSummary: sectionSchema,
    workExperience: sectionSchema,
    education: sectionSchema,
    skills: sectionSchema,
    formatting: formattingSectionSchema,
    achievements: sectionSchema,
    keywords: formattingSectionSchema,
  }),
  ats: atsAnalysisSchema,
  jdMatch: jdMatchSchema.optional(),
  rewrittenSections: rewrittenSectionsSchema,
  topPriorityActions: z.array(topPriorityActionSchema).min(1),
  detailedChecks: detailedChecksSchema.optional(),
});

export type ResumeImprovement = z.infer<typeof resumeImprovementSchema>;
export type ResumeSection = z.infer<typeof sectionSchema>;
export type AtsAnalysis = z.infer<typeof atsAnalysisSchema>;
export type JdMatchAnalysis = z.infer<typeof jdMatchSchema>;
export type RewrittenSections = z.infer<typeof rewrittenSectionsSchema>;
export type TopPriorityAction = z.infer<typeof topPriorityActionSchema>;
export type DetailedChecks = z.infer<typeof detailedChecksSchema>;
export type ResumeAnalysis = z.infer<typeof resumeAnalysisSchema>;

export interface SavedResumeAnalysis {
  id: string;
  fileName: string;
  fileType: ResumeFileType;
  overallScore: number;
  atsScore: number;
  hasJd: boolean;
  targetRole: string | null;
  result: ResumeAnalysis;
  createdAt: string;
}

export interface AnalysisResponsePayload extends SavedResumeAnalysis {
  saved: true;
}

function sanitizeResumeAnalysisValue(value: unknown): unknown {
  if (!value || typeof value !== "object") {
    return value;
  }

  const sanitized = structuredClone(value) as Record<string, unknown>;
  if (
    sanitized.detailedChecks !== undefined &&
    !detailedChecksSchema.safeParse(sanitized.detailedChecks).success
  ) {
    delete sanitized.detailedChecks;
  }

  return sanitized;
}

function formatZodPath(path: readonly PropertyKey[]) {
  if (path.length === 0) {
    return "root";
  }

  return path
    .map((segment) => {
      if (typeof segment === "number") {
        return `[${segment}]`;
      }

      return typeof segment === "symbol" ? segment.toString() : segment;
    })
    .join(".");
}

export function parseResumeAnalysis(value: unknown, hasJd: boolean) {
  const sanitized = sanitizeResumeAnalysisValue(value);

  if (sanitized && typeof sanitized === "object" && !hasJd) {
    delete (sanitized as Record<string, unknown>).jdMatch;
  }

  const parsed = resumeAnalysisSchema.safeParse(sanitized);
  if (!parsed.success) {
    return null;
  }

  if (hasJd && !parsed.data.jdMatch) {
    return null;
  }

  return parsed.data;
}

export function getResumeAnalysisValidationErrors(value: unknown, hasJd: boolean) {
  const sanitized = sanitizeResumeAnalysisValue(value);
  const parsed = resumeAnalysisSchema.safeParse(sanitized);

  const errors = parsed.success
    ? []
    : parsed.error.issues.map(
        (issue) => `${formatZodPath(issue.path)}: ${issue.message}`,
      );

  if (hasJd && parsed.success && !parsed.data.jdMatch) {
    errors.push("jdMatch: Required when a job description is provided");
  }

  return errors;
}
