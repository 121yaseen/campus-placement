const improvementSchema = {
  priority: "<'Critical' | 'High' | 'Medium' | 'Low'>",
  issue: "<Specific problem found>",
  why: "<Why this matters for ATS or recruiter review>",
  fix: "<Exact actionable instruction for the student>",
  example: "<Concrete before/after example if applicable>",
};

const sectionSchema = {
  score: "<0-100>",
  verdict: "<'Strong' | 'Acceptable' | 'Needs Work' | 'Missing'>",
  feedback: "<Assessment>",
  improvements: [improvementSchema],
};

const formattingSchema = {
  score: "<0-100>",
  verdict: "<'Strong' | 'Acceptable' | 'Needs Work' | 'Poor'>",
  feedback:
    "<Assessment of visual structure, whitespace, consistency, readability>",
  improvements: [improvementSchema],
};

const detailedChecksSchema = {
  wordCount: "<integer — total word count of resume>",
  estimatedPages: "<integer — estimated page count>",
  bulletCount: "<integer — total bullet points in the resume>",
  quantifiedBulletsPercent:
    "<integer 0-100 — percentage of bullets that contain numbers, metrics, or measurable outcomes>",
  weakVerbsFound: ["<weak/passive verb found>"],
  fillerPhrasesFound: ["<filler phrase found>"],
  readabilityLevel: "<'Easy' | 'Moderate' | 'Complex'>",
  tenseConsistency: "<'Consistent' | 'Mixed' | 'Inconsistent'>",
  hasLinkedIn: "<boolean — LinkedIn URL detected>",
  hasPortfolio: "<boolean — Portfolio/GitHub URL detected>",
  hasPhoneNumber: "<boolean — phone number present>",
  hasEmail: "<boolean — email address present>",
  dateFormatConsistency: "<'Consistent' | 'Inconsistent'>",
  bulletLengthConsistency: "<'Consistent' | 'Mixed' | 'Inconsistent'>",
};

const responseSchema = {
  overallScore: "<integer 0-100>",
  overallVerdict: "<'Excellent' | 'Good' | 'Needs Work' | 'Poor'>",
  summary: "<2-3 sentence overview of strengths and biggest weakness>",
  detailedChecks: detailedChecksSchema,
  sections: {
    contactInfo: sectionSchema,
    professionalSummary: sectionSchema,
    workExperience: sectionSchema,
    education: sectionSchema,
    skills: sectionSchema,
    formatting: formattingSchema,
    achievements: sectionSchema,
    keywords: {
      ...formattingSchema,
      feedback: "<Assessment of industry keyword density and relevance>",
    },
  },
  ats: {
    score: "<integer 0-100>",
    passesATS: "<boolean>",
    systemNote: "<Brief note on likely ATS performance and why>",
    issues: [
      {
        severity: "<'Blocker' | 'High' | 'Medium' | 'Low'>",
        issue: "<Specific ATS problem>",
        impact: "<What this causes in ATS parsing>",
        fix: "<Exact instruction to fix it>",
      },
    ],
    presentKeywords: ["<keyword1>", "<keyword2>"],
    missingKeywords: ["<keyword1>", "<keyword2>"],
    parsingRisks: ["<parser risk 1>", "<parser risk 2>"],
  },
  jdMatch: {
    INCLUDE_THIS_KEY_ONLY_IF_JD_WAS_PROVIDED: true,
    matchScore: "<integer 0-100>",
    matchVerdict:
      "<'Strong Match' | 'Moderate Match' | 'Weak Match' | 'Poor Match'>",
    matchedRequirements: ["<requirement clearly present in resume>"],
    missingRequirements: [
      {
        requirement: "<Requirement from JD not found in resume>",
        priority: "<'Must-have' | 'Nice-to-have'>",
        suggestion: "<How to address this gap>",
      },
    ],
    keywordGaps: ["<important keyword from JD missing in resume>"],
    recommendation:
      "<Overall strategic recommendation for tailoring this resume to this JD>",
  },
  rewrittenSections: {
    professionalSummary:
      "<Full rewritten professional summary tailored to the target role>",
    workExperienceBullets:
      "<Rewrite of the 2-3 weakest bullets formatted as [Original] -> [Rewritten]>",
    skillsSection:
      "<Rewritten skills section organised into categories such as Languages, Frameworks, and Tools>",
  },
  topPriorityActions: [
    {
      rank: 1,
      action: "<Most impactful single change the student should make>",
      expectedImpact: "<What this will improve>",
    },
    {
      rank: 2,
      action: "<Second most impactful change>",
      expectedImpact: "<Expected improvement>",
    },
    {
      rank: 3,
      action: "<Third most impactful change>",
      expectedImpact: "<Expected improvement>",
    },
  ],
};

export const GEMINI_RESUME_MODEL = "gemini-3.1-pro-preview";

export const RESUME_ANALYSIS_SYSTEM_INSTRUCTION = `You are an expert resume reviewer, ATS specialist, and career coach. Evaluate resumes with precision and deliver detailed, specific, actionable feedback.

SCORING RUBRIC:

Contact Info (0-100):
  90-100: Full name, professional email, phone, LinkedIn, city/country, portfolio link if relevant.
  70-89: Missing one of LinkedIn or phone, or uses an unprofessional email.
  40-69: Missing two or more contact elements, or has formatting issues.
  0-39: Only name present, or contact info is nearly absent.

Professional Summary (0-100):
  90-100: 3-4 concise sentences, strong opening, role-specific keywords, quantified value proposition.
  70-89: Present and relevant but generic or lacks metrics.
  40-69: Too long or short, vague, or uses first person.
  0-39: Missing entirely or a single meaningless sentence.

Work Experience (0-100):
  90-100: Strong action verbs, measurable outcomes, 1-2 line bullets, reverse chronological order, clear role titles and dates.
  70-89: Most bullets are strong but a few lack metrics or use weak verbs.
  40-69: Multiple bullets are duty-based, missing dates, or poorly structured.
  0-39: No bullet points, paragraph-style descriptions, or largely missing.

Education (0-100):
  90-100: Degree, institution, graduation year, GPA if strong, relevant coursework or honours.
  70-89: Core details present but missing optional enhancements.
  40-69: Missing graduation date or institution, or includes irrelevant old education.
  0-39: Missing or severely incomplete.

Skills (0-100):
  90-100: Categorised, relevant to target field, no soft-skill padding.
  70-89: Listed but uncategorised, or includes some irrelevant items.
  40-69: Flat list with many irrelevant skills, or too few skills listed.
  0-39: Missing or only 1-2 generic skills.

Formatting (0-100):
  90-100: Clean single-column layout, consistent fonts and spacing, clear heading hierarchy.
  70-89: Minor inconsistencies but overall clean.
  40-69: Multiple formatting issues.
  0-39: ATS-risky layout, tables, text boxes, or unreadable structure.

Achievements (0-100):
  90-100: Quantified results with specific metrics.
  70-89: Some quantification but not consistent.
  40-69: Mostly qualitative statements.
  0-39: No measurable achievements.

Keywords (0-100):
  90-100: Strong industry and role-specific keyword coverage.
  70-89: Good coverage with minor gaps.
  40-69: Sparse keywords, or keywords don't match the target field.
  0-39: Almost no relevant keywords detected.

You MUST respond with ONLY a valid JSON object. No markdown. No prose outside the JSON.`;

export const RESUME_ANALYSIS_SCHEMA_TEXT = JSON.stringify(responseSchema, null, 2);

function buildJobDescriptionBlock(jobDescription?: string) {
  if (!jobDescription) {
    return "";
  }

  return `
JOB DESCRIPTION:
"""
${jobDescription}
"""
Include the "jdMatch" key in your response comparing the resume to this JD.`;
}

function buildTargetRoleBlock(targetRole?: string) {
  if (!targetRole?.trim()) {
    return "";
  }

  return `
TARGET ROLE: "${targetRole.trim()}"
Tailor all feedback, keyword suggestions, and rewritten sections for this specific role.`;
}

export function buildPdfResumePrompt(jobDescription?: string, targetRole?: string) {
  const jdBlock = buildJobDescriptionBlock(jobDescription);
  const roleBlock = buildTargetRoleBlock(targetRole);

  return `Analyse this resume document. Pay attention to visual formatting, layout, column structure, fonts, and section organisation in addition to content because those affect ATS compatibility.
${roleBlock ? `\n${roleBlock}` : ""}${jdBlock ? `\n\n${jdBlock}` : ""}

Return a JSON object matching EXACTLY this schema:

${RESUME_ANALYSIS_SCHEMA_TEXT}

Important:
- If no job description was provided, omit "jdMatch" entirely.
- Populate every required field with specific resume feedback, not placeholders.
- Do not leave any rewrittenSections value blank.
- Always include the "detailedChecks" object with accurate micro-level analysis.`;
}

export function buildDocxResumePrompt(
  extractedText: string,
  jobDescription?: string,
  targetRole?: string,
) {
  const jdBlock = buildJobDescriptionBlock(jobDescription);
  const roleBlock = buildTargetRoleBlock(targetRole);

  return `Analyse the following resume text. This came from a DOCX file, so base formatting feedback on the extracted content and common DOCX ATS risks.

RESUME TEXT:
"""
${extractedText}
"""
${roleBlock ? `\n${roleBlock}` : ""}${jdBlock ? `\n\n${jdBlock}` : ""}

Return a JSON object matching EXACTLY this schema:

${RESUME_ANALYSIS_SCHEMA_TEXT}

Important:
- If no job description was provided, omit "jdMatch" entirely.
- Populate every required field with specific resume feedback, not placeholders.
- Do not leave any rewrittenSections value blank.
- Always include the "detailedChecks" object with accurate micro-level analysis.`;
}
