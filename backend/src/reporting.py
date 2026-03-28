from __future__ import annotations

import json
from typing import Any

from openai import AzureOpenAI, OpenAI

from .db import InterviewSessionContext, InterviewTurn


def _clamp_score(value: Any, fallback: float) -> float:
    try:
        numeric = float(value)
    except (TypeError, ValueError):
        return fallback
    return max(0.0, min(100.0, numeric))


def _ensure_string_list(value: Any, fallback: list[str]) -> list[str]:
    if not isinstance(value, list):
        return fallback

    normalized = [str(item).strip() for item in value if str(item).strip()]
    return normalized or fallback


def _ensure_dict(value: Any) -> dict[str, Any]:
    return value if isinstance(value, dict) else {}


def _render_transcript(turns: list[InterviewTurn], max_chars: int = 12_000) -> str:
    text = "\n".join(
        f"{turn.speaker.upper()}: {turn.text.strip()}"
        for turn in turns
        if turn.text.strip()
    ).strip()
    if len(text) <= max_chars:
        return text
    head = text[: max_chars // 2]
    tail = text[-max_chars // 2 :]
    return f"{head}\n...[truncated]...\n{tail}"


def _transcript_excerpt(turns: list[InterviewTurn]) -> str | None:
    student_turns = [turn.text.strip() for turn in turns if turn.speaker == "student"]
    if not student_turns:
        return None
    excerpt = " ".join(student_turns[:2])
    return excerpt[:500] if excerpt else None


def _infer_cefr(overall_score: float) -> str:
    if overall_score >= 85:
        return "C1"
    if overall_score >= 72:
        return "B2"
    if overall_score >= 58:
        return "B1"
    if overall_score >= 45:
        return "A2"
    return "A1"


def _infer_band(overall_score: float) -> str:
    if overall_score >= 85:
        return "7.5"
    if overall_score >= 75:
        return "7.0"
    if overall_score >= 67:
        return "6.5"
    if overall_score >= 58:
        return "6.0"
    if overall_score >= 50:
        return "5.5"
    if overall_score >= 42:
        return "5.0"
    return "4.5"


def _infer_readiness(overall_score: float) -> str:
    if overall_score >= 75:
        return "Interview-ready with minor polish"
    if overall_score >= 60:
        return "Promising, but needs guided speaking practice"
    return "Needs structured speaking support before placement rounds"


class InterviewReportGenerator:
    def __init__(
        self,
        *,
        base_url: str,
        resource_endpoint: str,
        api_key: str,
        api_version: str,
        deployment: str,
        temperature: float,
    ) -> None:
        self._deployment = deployment
        self._temperature = temperature
        self._client: OpenAI | AzureOpenAI

        if base_url.rstrip("/").endswith("/openai/v1"):
            self._client = OpenAI(api_key=api_key, base_url=f"{base_url.rstrip('/')}/")
        else:
            self._client = AzureOpenAI(
                api_key=api_key,
                api_version=api_version,
                azure_endpoint=resource_endpoint,
            )

    def generate(
        self,
        session_context: InterviewSessionContext,
        turns: list[InterviewTurn],
    ) -> dict[str, Any]:
        if not turns:
            raise ValueError("No turns were captured for analysis.")

        transcript = _render_transcript(turns)
        student_turns = [turn for turn in turns if turn.speaker == "student"]
        if not student_turns:
            raise ValueError("No student transcript was captured for analysis.")

        rubric_dimensions = json.dumps(session_context.dimensions, indent=2)
        scoring_guide = json.dumps(session_context.scoring_guide, indent=2)
        transcript_excerpt = _transcript_excerpt(turns)

        response = self._client.chat.completions.create(
            model=self._deployment,
            temperature=self._temperature,
            response_format={"type": "json_object"},
            messages=[
                {
                    "role": "system",
                    "content": (
                        "You are a strict campus placement interview analyst. "
                        "Return JSON only. "
                        "Score only from the transcript evidence provided. "
                        "Do not invent facts beyond the transcript."
                    ),
                },
                {
                    "role": "user",
                    "content": f"""
Generate a placement interview report for this session.

Role:
- code: {session_context.role_code}
- title: {session_context.role_title}
- description: {session_context.role_description or "N/A"}

Rubric dimensions:
{rubric_dimensions}

Scoring guide:
{scoring_guide}

Transcript:
{transcript}

Return a JSON object with exactly these keys:
- summary: string
- overall_score: number between 0 and 100
- dimension_scores: object keyed exactly by rubric dimension keys with numeric values 0-100
- strengths: array of 2-4 short bullet strings
- weaknesses: array of 2-4 short bullet strings
- recommendations: array of 2-4 short bullet strings
- transcript_excerpt: string
- report_json: object

For report_json:
- always include analysis_mode = "llm_generated"
- if role_code is "english_assessment", also include:
  - cefr_level
  - estimated_band_score
  - recommended_readiness
  - diagnostic: object keyed by rubric dimension keys with compact evidence statements or numeric notes
- for other roles, include:
  - evidence_density: "low" | "medium" | "high"

Keep the summary concise and specific.
""".strip(),
                },
            ],
        )

        content = response.choices[0].message.content or "{}"
        payload = json.loads(content)
        return self._normalize_report(session_context, turns, payload, transcript_excerpt)

    def fallback(
        self,
        session_context: InterviewSessionContext,
        turns: list[InterviewTurn],
        error_message: str,
    ) -> dict[str, Any]:
        student_turns = [turn for turn in turns if turn.speaker == "student"]
        student_word_count = sum(len(turn.text.split()) for turn in student_turns)
        coverage_ratio = min(1.0, student_word_count / 220.0)
        overall = round(35 + 40 * coverage_ratio, 1)

        dimension_scores: dict[str, float] = {}
        diagnostic: dict[str, Any] = {}
        for item in session_context.dimensions:
            key = str(item.get("key") or "dimension")
            score = round(overall - 5 + (len(key) % 5), 1)
            dimension_scores[key] = max(0.0, min(100.0, score))
            diagnostic[key] = score

        report_json: dict[str, Any] = {
            "analysis_mode": "fallback",
            "analysis_error": error_message,
        }
        if session_context.role_code == "english_assessment":
            report_json.update(
                {
                    "cefr_level": _infer_cefr(overall),
                    "estimated_band_score": _infer_band(overall),
                    "recommended_readiness": _infer_readiness(overall),
                    "diagnostic": diagnostic,
                }
            )
        else:
            report_json["evidence_density"] = (
                "high" if coverage_ratio >= 0.8 else "medium" if coverage_ratio >= 0.45 else "low"
            )

        return {
            "summary": (
                "The conversation completed, but the detailed report used a conservative fallback path. "
                "Review the transcript-backed guidance and rerun analysis if deeper scoring is needed."
            ),
            "overall_score": overall,
            "dimension_scores": dimension_scores,
            "strengths": [
                "Completed a live response cycle under interview conditions.",
                "Provided enough spoken material to produce a transcript-backed review.",
            ],
            "weaknesses": [
                "Detailed rubric synthesis required a fallback path.",
                "Confidence in fine-grained dimension scoring is lower than usual.",
            ],
            "recommendations": [
                "Review the transcript turns before the next interview round.",
                "Retake the interview if you want a richer rubric analysis.",
            ],
            "transcript_excerpt": _transcript_excerpt(turns),
            "report_json": report_json,
        }

    def _normalize_report(
        self,
        session_context: InterviewSessionContext,
        turns: list[InterviewTurn],
        payload: dict[str, Any],
        transcript_excerpt: str | None,
    ) -> dict[str, Any]:
        dimension_keys = [
            str(item.get("key") or "dimension") for item in session_context.dimensions
        ]
        raw_dimension_scores = _ensure_dict(payload.get("dimension_scores"))
        base_fallback = 65.0 if session_context.role_code == "english_assessment" else 70.0
        dimension_scores = {
            key: _clamp_score(raw_dimension_scores.get(key), base_fallback)
            for key in dimension_keys
        }
        if dimension_scores:
            average_dimension = sum(dimension_scores.values()) / len(dimension_scores)
        else:
            average_dimension = base_fallback

        overall_score = round(
            _clamp_score(payload.get("overall_score"), average_dimension),
            1,
        )
        report_json = _ensure_dict(payload.get("report_json"))
        report_json.setdefault("analysis_mode", "llm_generated")

        if session_context.role_code == "english_assessment":
            diagnostic = _ensure_dict(report_json.get("diagnostic"))
            if not diagnostic:
                diagnostic = {
                    key: score for key, score in dimension_scores.items()
                }
            report_json["diagnostic"] = diagnostic
            report_json.setdefault("cefr_level", _infer_cefr(overall_score))
            report_json.setdefault("estimated_band_score", _infer_band(overall_score))
            report_json.setdefault(
                "recommended_readiness",
                _infer_readiness(overall_score),
            )
        else:
            report_json.setdefault("evidence_density", "medium")

        summary = str(payload.get("summary") or "").strip()
        if not summary:
            summary = (
                f"{session_context.role_title} interview completed with a transcript-backed review. "
                "See rubric dimensions and recommendations below."
            )

        excerpt = str(payload.get("transcript_excerpt") or transcript_excerpt or "").strip()
        if not excerpt:
            excerpt = transcript_excerpt or _transcript_excerpt(turns) or ""

        return {
            "summary": summary,
            "overall_score": overall_score,
            "dimension_scores": dimension_scores,
            "strengths": _ensure_string_list(
                payload.get("strengths"),
                ["Stayed engaged and responded under live interview conditions."],
            ),
            "weaknesses": _ensure_string_list(
                payload.get("weaknesses"),
                ["Some answers need more specificity and supporting detail."],
            ),
            "recommendations": _ensure_string_list(
                payload.get("recommendations"),
                ["Practice one clear structure for follow-up answers."],
            ),
            "transcript_excerpt": excerpt or None,
            "report_json": report_json,
        }
