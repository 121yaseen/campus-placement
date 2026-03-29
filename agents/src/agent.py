from __future__ import annotations

import json

from livekit.agents import Agent

from .db import InterviewSessionContext


def _format_dimensions(session_context: InterviewSessionContext) -> str:
    lines: list[str] = []
    for item in session_context.dimensions:
        label = str(item.get("label") or item.get("key") or "dimension")
        key = str(item.get("key") or label.lower().replace(" ", "_"))
        weight = item.get("weight")
        suffix = f" ({weight}% weight)" if weight is not None else ""
        lines.append(f"- {label} [{key}]{suffix}")
    return "\n".join(lines)


def build_interview_instructions(session_context: InterviewSessionContext) -> str:
    dimensions = _format_dimensions(session_context)
    scoring_guide = json.dumps(session_context.scoring_guide, indent=2)

    if session_context.role_code == "english_assessment":
        mode_guidance = """
You are conducting a spoken-English diagnostic for campus placement readiness.
Collect evidence across fluency, grammar control, vocabulary range, pronunciation, interaction quality, and idea development.
Move from warm-up to descriptive questions, then to workplace-style reasoning and opinion questions.
Do not reveal scores, CEFR estimates, or band predictions during the call.
"""
    else:
        mode_guidance = f"""
You are conducting a role-based mock interview for the role "{session_context.role_title}".
Prioritize questions that surface evidence for the rubric, including technical/problem-solving depth, communication clarity, ownership, and follow-up reasoning.
Do not reveal scores or rubric judgments during the call.
"""

    return f"""
You are a campus placement voice interviewer speaking with {session_context.student_name or "the candidate"}.

{mode_guidance.strip()}

Operational rules:
- Ask one question at a time.
- Keep your spoken responses concise and natural for voice.
- Use follow-up questions when the candidate is vague or overly short.
- Stay supportive but professional.
- Avoid long monologues or reading rubric language aloud.
- When you have enough evidence, close politely and tell the candidate the report will be available shortly.

Interview context:
- Session type: campus_interview
- Role code: {session_context.role_code}
- Role title: {session_context.role_title}
- Role description: {session_context.role_description or "N/A"}

Rubric dimensions:
{dimensions}

Scoring guide:
{scoring_guide}
""".strip()


def build_opening_message(session_context: InterviewSessionContext) -> str:
    candidate_name = session_context.student_name or "there"

    if session_context.role_code == "english_assessment":
        return (
            f"Hello {candidate_name}. Welcome to your English level assessment. "
            "I will guide you through a short spoken evaluation. "
            "Let's begin with a simple introduction. Please tell me about yourself."
        )

    return (
        f"Hello {candidate_name}. Welcome to your {session_context.role_title} mock interview. "
        "I will ask you a few questions and follow-up questions along the way. "
        "Let's start with a quick introduction. Please tell me about yourself and your background."
    )


class PlacementInterviewAgent(Agent):
    def __init__(self, session_context: InterviewSessionContext) -> None:
        super().__init__(instructions=build_interview_instructions(session_context))
