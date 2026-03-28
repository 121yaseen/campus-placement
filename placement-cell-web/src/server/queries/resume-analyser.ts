import "server-only";

import type {
  ResumeAnalysis,
  ResumeFileType,
  SavedResumeAnalysis,
} from "@/lib/resume-analyser/types";
import { parseResumeAnalysis } from "@/lib/resume-analyser/types";
import { query } from "@/server/db/pool";
import { recordUsageEvent } from "@/server/services/analytics";

type ResumeAnalysisRow = {
  id: string;
  fileName: string;
  fileType: ResumeFileType;
  overallScore: number;
  atsScore: number;
  hasJd: boolean;
  targetRole: string | null;
  result: ResumeAnalysis;
  createdAt: string;
};

interface SaveStudentResumeAnalysisInput {
  tenantId: string;
  userId: string;
  fileName: string;
  fileType: ResumeFileType;
  hasJd: boolean;
  targetRole?: string;
  result: ResumeAnalysis;
}

export async function listStudentResumeAnalyses(
  tenantId: string,
  userId: string,
  limit = 12,
): Promise<SavedResumeAnalysis[]> {
  const result = await query<ResumeAnalysisRow>(
    `
      SELECT
        id,
        file_name AS "fileName",
        file_type AS "fileType",
        overall_score AS "overallScore",
        ats_score AS "atsScore",
        has_jd AS "hasJd",
        target_role AS "targetRole",
        result,
        created_at AS "createdAt"
      FROM placement.resume_analyses
      WHERE tenant_id = $1
        AND student_user_id = $2
      ORDER BY created_at DESC
      LIMIT $3
    `,
    [tenantId, userId, limit],
  );

  return result.rows.flatMap((row) => {
    const parsedResult = parseResumeAnalysis(row.result, row.hasJd);
    if (!parsedResult) {
      console.error("[resume-analyser] Skipping invalid saved analysis", {
        analysisId: row.id,
        tenantId,
        userId,
      });
      return [];
    }

    return [
      {
        ...row,
        result: parsedResult,
      },
    ];
  });
}

export async function saveStudentResumeAnalysis(
  input: SaveStudentResumeAnalysisInput,
): Promise<SavedResumeAnalysis> {
  const result = await query<ResumeAnalysisRow>(
    `
      INSERT INTO placement.resume_analyses (
        tenant_id,
        student_user_id,
        file_name,
        file_type,
        overall_score,
        ats_score,
        has_jd,
        target_role,
        result
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)
      RETURNING
        id,
        file_name AS "fileName",
        file_type AS "fileType",
        overall_score AS "overallScore",
        ats_score AS "atsScore",
        has_jd AS "hasJd",
        target_role AS "targetRole",
        result,
        created_at AS "createdAt"
    `,
    [
      input.tenantId,
      input.userId,
      input.fileName,
      input.fileType,
      input.result.overallScore,
      input.result.ats.score,
      input.hasJd,
      input.targetRole?.trim() || null,
      JSON.stringify(input.result),
    ],
  );

  const saved = result.rows[0];
  if (!saved) {
    throw new Error("Failed to save resume analysis.");
  }

  await recordUsageEvent({
    tenantId: input.tenantId,
    userId: input.userId,
    eventName: "resume_analysis_completed",
    eventProperties: {
      fileType: input.fileType,
      hasJd: input.hasJd,
      targetRole: input.targetRole?.trim() || null,
      overallScore: input.result.overallScore,
      atsScore: input.result.ats.score,
    },
  });

  return {
    ...saved,
    result: input.result,
  };
}
