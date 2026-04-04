import mammoth from "mammoth";
import { NextResponse } from "next/server";
import {
  MAX_RESUME_FILE_SIZE_BYTES,
  MAX_RESUME_FILE_SIZE_LABEL,
} from "@/lib/resume-analyser/constants";
import { analyzeResumeWithGemini } from "@/lib/resume-analyser/gemini";
import type { AnalysisResponsePayload, ResumeFileType } from "@/lib/resume-analyser/types";
import { saveStudentResumeAnalysis } from "@/server/queries/resume-analyser";
import { resolveRequestContext } from "@/server/services/request-context";

export const runtime = "nodejs";
export const maxDuration = 120;

const DOCX_MIME_TYPE =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

function getExtension(filename: string): ResumeFileType | null {
  const extension = filename.split(".").pop()?.toLowerCase();
  return extension === "pdf" || extension === "docx" ? extension : null;
}

function isSupportedResumeFile(file: File, extension: ResumeFileType | null) {
  if (!extension) {
    return false;
  }

  if (extension === "pdf") {
    return file.type === "application/pdf" || file.type === "";
  }

  return file.type === DOCX_MIME_TYPE || file.type === "";
}

function errorResponse(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

export async function POST(request: Request) {
  const context = await resolveRequestContext();
  if (!context?.activeMembership || context.activeMembership.role !== "student") {
    return errorResponse("Unauthorized", 401);
  }

  const startedAt = Date.now();

  try {
    const formData = await request.formData();
    const resume = formData.get("resume");
    const jobDescriptionRaw = formData.get("jd");
    const targetRoleRaw = formData.get("targetRole");

    if (!(resume instanceof File)) {
      return errorResponse("Please upload a PDF or DOCX resume.", 400);
    }

    const fileType = getExtension(resume.name);
    if (!fileType || !isSupportedResumeFile(resume, fileType)) {
      return errorResponse("Only PDF and DOCX files are accepted.", 400);
    }

    if (resume.size > MAX_RESUME_FILE_SIZE_BYTES) {
      return errorResponse(
        `File is too large. Max size is ${MAX_RESUME_FILE_SIZE_LABEL}.`,
        400,
      );
    }

    const jobDescription =
      typeof jobDescriptionRaw === "string" && jobDescriptionRaw.trim()
        ? jobDescriptionRaw.trim()
        : undefined;
    const targetRole =
      typeof targetRoleRaw === "string" && targetRoleRaw.trim()
        ? targetRoleRaw.trim()
        : undefined;

    const buffer = Buffer.from(await resume.arrayBuffer());

    const geminiResult =
      fileType === "pdf"
        ? await analyzeResumeWithGemini({
            resume: {
              mode: "pdf",
              base64Data: buffer.toString("base64"),
            },
            jobDescription,
            targetRole,
          })
        : await (async () => {
            const extracted = await mammoth.extractRawText({ buffer });
            const extractedText = extracted.value.replace(/\u0000/g, "").trim();

            if (extractedText.length < 100) {
              throw new Error(
                "We couldn't extract enough text from your DOCX. Try saving it as PDF and re-uploading.",
              );
            }

            return analyzeResumeWithGemini({
              resume: {
                mode: "docx",
                extractedText,
              },
              jobDescription,
              targetRole,
            });
          })();

    if (!geminiResult.analysis) {
      return errorResponse(
        geminiResult.validationFailed
          ? "Analysis failed validation. Please try again."
          : "Analysis failed. Please try again in a moment.",
        500,
      );
    }

    const saved = await saveStudentResumeAnalysis({
      tenantId: context.activeMembership.tenantId,
      userId: context.userId,
      fileName: resume.name,
      fileType,
      hasJd: Boolean(jobDescription),
      targetRole,
      result: geminiResult.analysis,
    });

    const payload: AnalysisResponsePayload = {
      ...saved,
      saved: true,
    };

    console.info("[resume-analyser] Analysis completed", {
      tenantId: context.activeMembership.tenantId,
      userId: context.userId,
      fileName: resume.name,
      fileType,
      hasJd: Boolean(jobDescription),
      durationMs: Date.now() - startedAt,
    });

    return NextResponse.json(payload);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to analyse resume.";
    const status =
      message.includes("configure") || message.includes("API key")
        ? 503
        : message.includes("extract")
          ? 400
          : 500;

    console.error("[resume-analyser] Analysis failed", {
      error: message,
      durationMs: Date.now() - startedAt,
    });

    return errorResponse(message, status);
  }
}
