from __future__ import annotations

from dataclasses import dataclass, field
from typing import Literal

from .db import InterviewSessionContext


ControlIntent = Literal[
    "answer",
    "repeat_question",
    "clarify_question",
    "skip",
    "pause",
    "resume",
    "stop_interview",
    "need_more_time",
    "report_issue",
]


@dataclass(slots=True)
class QuestionPlanItem:
    key: str
    prompt: str
    section: str
    dimensions: list[str]


@dataclass(slots=True)
class ControllerDecision:
    action: str
    instruction: str
    close_after_reply: bool = False
    partial_evidence: bool = False


@dataclass(slots=True)
class InterviewControllerState:
    current_question_index: int = 0
    follow_up_count: int = 0
    clarification_count: int = 0
    paused: bool = False
    stopped_early: bool = False
    evidence_dimensions: set[str] = field(default_factory=set)


class InterviewController:
    def __init__(self, session_context: InterviewSessionContext) -> None:
        self.session_context = session_context
        self.state = InterviewControllerState()
        self.question_plan = self._build_question_plan()

    @property
    def current_question(self) -> QuestionPlanItem:
        index = min(self.state.current_question_index, len(self.question_plan) - 1)
        return self.question_plan[index]

    @property
    def all_dimensions_covered(self) -> bool:
        weighted = [
            str(item.get("key") or "").strip()
            for item in self.session_context.dimensions
            if item.get("weight") is None or float(item.get("weight") or 0) > 0
        ]
        weighted = [item for item in weighted if item]
        if not weighted:
            return False
        return all(item in self.state.evidence_dimensions for item in weighted)

    @property
    def asked_question_count(self) -> int:
        return self.state.current_question_index + 1

    def process_turn(
        self,
        text: str,
        *,
        intent: ControlIntent,
        confidence: float | None,
        is_low_confidence: bool,
    ) -> ControllerDecision:
        normalized = text.strip()
        if self.state.paused and intent != "resume":
            return ControllerDecision(
                action="pause",
                instruction=(
                    "Acknowledge that the interview is paused. Ask the candidate to say "
                    "\"resume\" when ready, or \"stop\" to end the interview."
                ),
            )

        if intent == "pause":
            self.state.paused = True
            return ControllerDecision(
                action="pause",
                instruction=(
                    "Acknowledge the pause. Tell the candidate to say \"resume\" when ready. "
                    "Keep the reply under 20 spoken words."
                ),
            )

        if intent == "resume":
            self.state.paused = False
            return ControllerDecision(
                action="resume",
                instruction=(
                    f"The interview is resuming. Briefly acknowledge and restate the current "
                    f"question in one concise sentence: {self.current_question.prompt}"
                ),
            )

        if intent == "stop_interview":
            self.state.stopped_early = True
            return ControllerDecision(
                action="stop_interview",
                instruction=(
                    "End the interview politely. Thank the candidate, explain that the report "
                    "will reflect partial evidence, and do not ask another question."
                ),
                close_after_reply=True,
                partial_evidence=True,
            )

        if intent == "report_issue":
            return ControllerDecision(
                action="report_issue",
                instruction=(
                    "Acknowledge the technical issue, offer to repeat the current question, and "
                    "invite the candidate to continue when ready."
                ),
            )

        if intent == "repeat_question":
            return ControllerDecision(
                action="repeat_question",
                instruction=(
                    f"Repeat the current interview question clearly and naturally: "
                    f"{self.current_question.prompt}"
                ),
            )

        if intent == "clarify_question":
            self.state.clarification_count += 1
            if self.state.clarification_count > 1:
                return self._advance_to_next_question(
                    "The candidate already received one clarification. Move on to the next "
                    "primary question without extra commentary."
                )
            return ControllerDecision(
                action="clarify_question",
                instruction=(
                    "Clarify the current question in simpler language without changing the "
                    f"topic. The question is: {self.current_question.prompt}"
                ),
            )

        if intent == "skip":
            return self._advance_to_next_question(
                "The candidate skipped the current question. Move to the next primary question."
            )

        if intent == "need_more_time":
            return ControllerDecision(
                action="need_more_time",
                instruction=(
                    "Allow a short thinking pause, then briefly restate the current question. "
                    "Do not introduce a new topic."
                ),
            )

        if is_low_confidence or (confidence is not None and confidence < 0.7):
            return ControllerDecision(
                action="low_confidence_retry",
                instruction=(
                    "The last answer was captured with low confidence. Ask the candidate to "
                    "repeat or restate the answer before continuing."
                ),
            )

        self._mark_evidence(normalized)

        if self._should_follow_up(normalized):
            self.state.follow_up_count += 1
            return ControllerDecision(
                action="ask_follow_up",
                instruction=(
                    "Ask exactly one follow-up question that requests concrete detail tied to "
                    f"these rubric areas: {', '.join(self.current_question.dimensions)}. "
                    f"Stay on the same topic: {self.current_question.prompt}"
                ),
            )

        if self.all_dimensions_covered and self.asked_question_count >= 3:
            return ControllerDecision(
                action="close_interview",
                instruction=(
                    "Close the interview politely. Thank the candidate, say the report will be "
                    "available shortly, and do not ask another question."
                ),
                close_after_reply=True,
            )

        return self._advance_to_next_question(
            "Move to the next primary interview question."
        )

    def export_state(self) -> dict[str, object]:
        return {
            "current_question_index": self.state.current_question_index,
            "follow_up_count": self.state.follow_up_count,
            "clarification_count": self.state.clarification_count,
            "paused": self.state.paused,
            "stopped_early": self.state.stopped_early,
            "evidence_dimensions": sorted(self.state.evidence_dimensions),
        }

    def _advance_to_next_question(self, lead_in: str) -> ControllerDecision:
        self.state.follow_up_count = 0
        self.state.clarification_count = 0
        if self.state.current_question_index < len(self.question_plan) - 1:
            self.state.current_question_index += 1

        next_question = self.current_question
        if (
            self.all_dimensions_covered
            and self.asked_question_count >= 3
            and self.state.current_question_index >= len(self.question_plan) - 1
        ):
            return ControllerDecision(
                action="close_interview",
                instruction=(
                    "Close the interview politely. Thank the candidate and say the report will "
                    "be ready shortly."
                ),
                close_after_reply=True,
            )

        return ControllerDecision(
            action="ask_next_question",
            instruction=(
                f"{lead_in} Ask this next question clearly and naturally: {next_question.prompt}"
            ),
        )

    def _should_follow_up(self, text: str) -> bool:
        if self.state.follow_up_count >= 2:
            return False
        word_count = len(text.split())
        if word_count < 35:
            return True
        detail_markers = ["because", "for example", "specifically", "result", "impact"]
        return not any(marker in text.lower() for marker in detail_markers)

    def _mark_evidence(self, text: str) -> None:
        if len(text.split()) < 12:
            return
        self.state.evidence_dimensions.update(self.current_question.dimensions)

    def _build_question_plan(self) -> list[QuestionPlanItem]:
        if self.session_context.role_code == "english_assessment":
            return [
                QuestionPlanItem(
                    key="warm_up",
                    section="warm_up",
                    prompt="Tell me about yourself and the kind of work or studies you are doing now.",
                    dimensions=self._matching_dimensions("fluency", "grammar", "interaction"),
                ),
                QuestionPlanItem(
                    key="descriptive_speaking",
                    section="descriptive_speaking",
                    prompt="Describe a project, event, or task you handled recently and explain why it mattered to you.",
                    dimensions=self._matching_dimensions("vocabulary", "idea", "development"),
                ),
                QuestionPlanItem(
                    key="workplace_scenario",
                    section="workplace_scenario",
                    prompt="Imagine your teammate misses a deadline before an interview assignment. What would you do and how would you communicate it?",
                    dimensions=self._matching_dimensions("interaction", "grammar", "fluency"),
                ),
                QuestionPlanItem(
                    key="opinion_task",
                    section="opinion_task",
                    prompt="Do you think students should focus more on practical placement skills or academic fundamentals first? Explain your view.",
                    dimensions=self._matching_dimensions("idea", "development", "vocabulary"),
                ),
            ]

        role_title = self.session_context.role_title
        return [
            QuestionPlanItem(
                key="introduction",
                section="introduction",
                prompt=f"Tell me about your background and why you are interested in the {role_title} role.",
                dimensions=self._matching_dimensions("communication", "clarity", "motivation"),
            ),
            QuestionPlanItem(
                key="project_depth",
                section="project_depth",
                prompt="Walk me through one project you are proud of. Focus on your exact contribution, decisions, and outcome.",
                dimensions=self._matching_dimensions("technical", "problem", "depth"),
            ),
            QuestionPlanItem(
                key="problem_solving",
                section="problem_solving",
                prompt=f"Describe a difficult problem you solved that is relevant to {role_title}. What trade-offs did you consider?",
                dimensions=self._matching_dimensions("technical", "ownership", "reasoning"),
            ),
            QuestionPlanItem(
                key="behavioral_ownership",
                section="behavioral_ownership",
                prompt="Tell me about a time you took ownership under pressure, handled feedback, or recovered from a mistake.",
                dimensions=self._matching_dimensions("ownership", "communication", "behavioral"),
            ),
        ]

    def _matching_dimensions(self, *keywords: str) -> list[str]:
        matches: list[str] = []
        for item in self.session_context.dimensions:
            key = str(item.get("key") or "").strip()
            label = str(item.get("label") or "").strip()
            haystack = f"{key} {label}".lower()
            if any(keyword in haystack for keyword in keywords):
                matches.append(key or label.lower().replace(" ", "_"))

        if matches:
            return list(dict.fromkeys(matches))

        fallback = [
            str(item.get("key") or item.get("label") or "dimension").strip()
            for item in self.session_context.dimensions
        ]
        return [item for item in fallback if item]
