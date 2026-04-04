from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Literal

from .db import InterviewSessionContext
from .english_assessment_bank import build_english_assessment_session_pool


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
    difficulty: str = "standard"
    support_prompt: str | None = None
    assessment_focus: str | None = None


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
    support_attempt_count: int = 0
    short_answer_prompt_count: int = 0
    stagnation_count: int = 0
    paused: bool = False
    stopped_early: bool = False
    evidence_dimensions: set[str] = field(default_factory=set)
    presented_question_keys: list[str] = field(default_factory=list)
    capability_estimate: float = 0.5
    capability_samples: int = 0
    pending_answer_fragments: list[str] = field(default_factory=list)


class InterviewController:
    def __init__(self, session_context: InterviewSessionContext) -> None:
        self.session_context = session_context
        self.state = InterviewControllerState()
        self.question_plan = self._build_question_plan()
        if self.session_context.role_code == "english_assessment" and self.question_plan:
            self.state.presented_question_keys.append(self.question_plan[0].key)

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
        if self.session_context.role_code == "english_assessment":
            return len(self.state.presented_question_keys)
        return self.state.current_question_index + 1

    def process_turn(
        self,
        text: str,
        *,
        intent: ControlIntent,
        confidence: float | None,
        is_low_confidence: bool,
    ) -> ControllerDecision:
        normalized = " ".join(text.strip().split())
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
                    "Acknowledge the technical issue briefly. Slow down, offer to repeat the "
                    "question once, and let the candidate either continue or move to the next "
                    "question."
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
            if self.state.clarification_count > 1 or self.state.stagnation_count >= 2:
                return self._advance_to_next_question(
                    "The candidate already received one clarification. Move on to the next "
                    "primary question without extra commentary."
                )
            self.state.stagnation_count += 1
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
            if self.state.stagnation_count >= 1:
                return self._advance_to_next_question(
                    "The candidate still needs more time on this question. Briefly "
                    "acknowledge that and move to the next primary question."
                )
            self.state.stagnation_count += 1
            return ControllerDecision(
                action="need_more_time",
                instruction=(
                    "Give a short thinking pause, then restate the question in simpler words. "
                    "Offer one small answer frame, and do not repeat the exact same wording."
                ),
            )

        if self._is_skip_request(normalized):
            return self._advance_to_next_question(
                "The candidate asked to move to the next question. Respect that and continue."
            )

        if self._is_stuck_response(normalized):
            if self.state.support_attempt_count >= 1 or self.state.stagnation_count >= 1:
                return self._advance_to_next_question(
                    "The candidate is still struggling with the current question. Briefly "
                    "acknowledge that and move to the next primary question."
                )

            self.state.support_attempt_count += 1
            self.state.stagnation_count += 1
            support_prompt = (
                self.current_question.support_prompt
                or "Ask for one simple example from the candidate experience."
            )
            return ControllerDecision(
                action="support_question",
                instruction=(
                    "The candidate is struggling with this question. Do not repeat the same "
                    "wording. Rephrase it in simpler language, narrow the scope, and offer one "
                    f"small answer frame or example. Use this support prompt: {support_prompt} "
                    "Keep it supportive and under 24 spoken words."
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

        prepared_text, hold_decision = self._prepare_answer_text(normalized)
        if hold_decision is not None:
            return hold_decision

        normalized = prepared_text
        self._mark_evidence(normalized)
        if self.session_context.role_code == "english_assessment":
            self._update_english_capability(
                normalized,
                confidence=confidence,
                is_low_confidence=is_low_confidence,
            )
        self.state.stagnation_count = 0

        if self._should_expand_short_answer(normalized):
            self.state.follow_up_count += 1
            return ControllerDecision(
                action="expand_current_answer",
                instruction=(
                    "The candidate gave a brief answer. Stay on the same question and ask for "
                    "one or two more sentences or one concrete detail. Do not move to the next "
                    "question yet."
                ),
            )

        if self._should_follow_up(normalized):
            self.state.follow_up_count += 1
            return ControllerDecision(
                action="ask_follow_up",
                instruction=(
                    "Ask one short follow-up question that requests one concrete example or "
                    f"detail tied to these rubric areas: {', '.join(self.current_question.dimensions)}. "
                    "Do not repeat the full original question. "
                    f"Stay on the same topic: {self.current_question.prompt}"
                ),
            )

        if (
            self.session_context.role_code != "english_assessment"
            and self.all_dimensions_covered
            and self.asked_question_count >= 3
        ):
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
            "support_attempt_count": self.state.support_attempt_count,
            "short_answer_prompt_count": self.state.short_answer_prompt_count,
            "stagnation_count": self.state.stagnation_count,
            "paused": self.state.paused,
            "stopped_early": self.state.stopped_early,
            "evidence_dimensions": sorted(self.state.evidence_dimensions),
            "presented_question_keys": list(self.state.presented_question_keys),
            "capability_estimate": round(self.state.capability_estimate, 3),
            "capability_samples": self.state.capability_samples,
            "capability_level": self._english_capability_level(),
            "pending_answer_fragments": list(self.state.pending_answer_fragments),
        }

    def _advance_to_next_question(self, lead_in: str) -> ControllerDecision:
        if self.session_context.role_code == "english_assessment":
            return self._advance_to_next_english_question(lead_in)

        self._reset_question_state()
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

    def _advance_to_next_english_question(self, lead_in: str) -> ControllerDecision:
        self._reset_question_state()

        capability = self.state.capability_estimate
        asked_count = self.asked_question_count
        next_index = self.state.current_question_index + 1

        if next_index >= len(self.question_plan):
            return ControllerDecision(
                action="close_interview",
                instruction=(
                    "Close the English assessment politely. Thank the candidate, say the report "
                    "will be ready shortly, and do not ask another question."
                ),
                close_after_reply=True,
            )

        if asked_count >= 5 and self.all_dimensions_covered and capability < 0.82:
            return ControllerDecision(
                action="close_interview",
                instruction=(
                    "Close the English assessment politely. Thank the candidate, say the report "
                    "will be ready shortly, and do not ask another question."
                ),
                close_after_reply=True,
            )

        # After the two standard questions, continue into stretch only if the student
        # demonstrates enough comfort and control in spoken English.
        if next_index == 4 and asked_count >= 4 and capability < 0.52:
            return ControllerDecision(
                action="close_interview",
                instruction=(
                    "You have enough evidence from foundation and standard English questions. "
                    "Close the assessment politely, thank the candidate, and say the report "
                    "will be ready shortly."
                ),
                close_after_reply=True,
            )

        if next_index == 5 and capability < 0.68:
            return ControllerDecision(
                action="close_interview",
                instruction=(
                    "The candidate handled up to one stretch-level English prompt. Close the "
                    "assessment politely, thank the candidate, and say the report will be ready shortly."
                ),
                close_after_reply=True,
            )

        self.state.current_question_index = next_index
        next_question = self.current_question
        if next_question.key not in self.state.presented_question_keys:
            self.state.presented_question_keys.append(next_question.key)

        return ControllerDecision(
            action="ask_next_question",
            instruction=(
                f"{lead_in} Ask this next question clearly and naturally: {next_question.prompt}"
            ),
        )

    def _should_follow_up(self, text: str) -> bool:
        if (
            self.state.follow_up_count >= 1
            or self.state.stagnation_count > 0
            or self._is_stuck_response(text)
        ):
            return False
        word_count = len(text.split())
        if word_count < 12:
            return False
        hesitation_markers = [
            "maybe",
            "i think",
            "not sure",
            "don't know",
            "do not know",
            "can't",
            "cannot",
            "hard",
            "difficult",
        ]
        if any(marker in text.lower() for marker in hesitation_markers):
            return False
        if word_count < 18:
            return word_count >= 15
        detail_markers = [
            "because",
            "for example",
            "for instance",
            "specifically",
            "result",
            "impact",
            "so that",
        ]
        if word_count >= 28:
            return False
        return not any(marker in text.lower() for marker in detail_markers)

    def _should_expand_short_answer(self, text: str) -> bool:
        if (
            self.state.follow_up_count >= 1
            or self.state.stagnation_count > 0
            or self._is_stuck_response(text)
        ):
            return False
        word_count = len(text.split())
        return 10 <= word_count < 18

    def _mark_evidence(self, text: str) -> None:
        if len(text.split()) < 8 or self._is_stuck_response(text):
            return
        self.state.evidence_dimensions.update(self.current_question.dimensions)

    def _update_english_capability(
        self,
        text: str,
        *,
        confidence: float | None,
        is_low_confidence: bool,
    ) -> None:
        word_count = len(text.split())
        if word_count <= 4 or self._is_stuck_response(text):
            score = 0.12
        elif word_count < 10:
            score = 0.28
        elif word_count < 18:
            score = 0.44
        elif word_count < 32:
            score = 0.58
        elif word_count < 55:
            score = 0.68
        else:
            score = 0.74

        lower = text.lower()
        connector_markers = (
            "because",
            "for example",
            "for instance",
            "first",
            "then",
            "after that",
            "finally",
            "however",
            "although",
            "if",
            "while",
            "in my opinion",
            "on the other hand",
        )
        connector_hits = sum(1 for marker in connector_markers if marker in lower)
        if connector_hits >= 3:
            score += 0.12
        elif connector_hits >= 1:
            score += 0.06

        placement_markers = (
            "project",
            "team",
            "deadline",
            "internship",
            "presentation",
            "manager",
            "recruiter",
            "client",
            "role",
            "task",
        )
        if sum(1 for marker in placement_markers if marker in lower) >= 2:
            score += 0.05

        hesitation_markers = (
            "maybe",
            "not sure",
            "don't know",
            "do not know",
            "i think",
            "hard",
            "difficult",
            "cannot",
            "can't",
        )
        if any(marker in lower for marker in hesitation_markers):
            score -= 0.12

        if confidence is not None and confidence >= 0.88:
            score += 0.04
        if is_low_confidence or (confidence is not None and confidence < 0.7):
            score -= 0.1

        score = max(0.05, min(0.95, score))
        samples = self.state.capability_samples
        self.state.capability_estimate = (
            (self.state.capability_estimate * samples) + score
        ) / (samples + 1)
        self.state.capability_samples += 1

    def _english_capability_level(self) -> str:
        estimate = self.state.capability_estimate
        if estimate >= 0.68:
            return "stretch_ready"
        if estimate >= 0.52:
            return "standard_ready"
        return "foundation_or_support"

    @staticmethod
    def _is_skip_request(text: str) -> bool:
        normalized = text.strip().lower()
        skip_patterns = (
            r"\bcan we move on\b",
            r"\bmove to the next question\b",
            r"\bmove to next question\b",
            r"\bgo to the next question\b",
            r"\bnext question\b",
            r"\banother question\b",
            r"\bask something else\b",
            r"\bmove to another (?:one|question)\b",
            r"\blet'?s skip this(?: one)?\b",
            r"\bcan we do another question\b",
            r"\bskip this\b",
            r"\bpass this\b",
        )
        return any(re.search(pattern, normalized) for pattern in skip_patterns)

    @staticmethod
    def _is_stuck_response(text: str) -> bool:
        normalized = text.strip().lower()
        if not normalized:
            return True

        stuck_patterns = (
            r"\bi(?:\s+still)? do(?: not|n't) know\b",
            r"\bnot sure\b",
            r"\bno idea\b",
            r"\bi am blank\b",
            r"\bi'm blank\b",
            r"\bcan't answer\b",
            r"\bcannot answer\b",
            r"\bdon't have an answer\b",
            r"\bdo not have an answer\b",
            r"\bi can't think of (?:one|anything)\b",
            r"\bi cannot think of (?:one|anything)\b",
            r"\bi (?:have not|haven'?t) done that\b",
            r"\bnothing comes to mind\b",
            r"\bnothing comes to my mind\b",
            r"\bi don't have much idea\b",
            r"\bi do not have much idea\b",
            r"\bi(?:'m| am) unable to recall\b",
            r"\bunable to answer\b",
            r"\bnot able to answer\b",
            r"\bi don't remember\b",
            r"\bi do not remember\b",
            r"\bi cannot remember\b",
            r"\bthis is hard for me\b",
            r"\bnot really sure\b",
        )
        return any(re.search(pattern, normalized) for pattern in stuck_patterns)

    def _build_question_plan(self) -> list[QuestionPlanItem]:
        if self.session_context.role_code == "english_assessment":
            selected_templates = build_english_assessment_session_pool(
                self.session_context.session_id,
            )
            return [
                QuestionPlanItem(
                    key=template.key,
                    section=template.section,
                    difficulty=template.difficulty,
                    prompt=template.prompt,
                    dimensions=self._matching_dimensions(*template.dimension_keywords),
                    support_prompt=template.support_prompt,
                    assessment_focus=template.assessment_focus,
                )
                for template in selected_templates
            ]

        role_title = self.session_context.role_title
        return [
            QuestionPlanItem(
                key="introduction",
                section="introduction",
                prompt=f"Tell me about your background and why you are interested in the {role_title} role.",
                dimensions=self._matching_dimensions("communication", "clarity", "motivation"),
                support_prompt=(
                    "They can mention their course or experience, one strength, and why this role interests them."
                ),
            ),
            QuestionPlanItem(
                key="project_depth",
                section="project_depth",
                prompt="Walk me through one project you are proud of. Focus on your exact contribution, decisions, and outcome.",
                dimensions=self._matching_dimensions("technical", "problem", "depth"),
                support_prompt=(
                    "They can choose one project and explain what they built, what part they owned, and the result."
                ),
            ),
            QuestionPlanItem(
                key="problem_solving",
                section="problem_solving",
                prompt=f"Describe a difficult problem you solved that is relevant to {role_title}. What trade-offs did you consider?",
                dimensions=self._matching_dimensions("technical", "ownership", "reasoning"),
                support_prompt=(
                    "They can pick one challenge, say what options they considered, and why they chose one approach."
                ),
            ),
            QuestionPlanItem(
                key="behavioral_ownership",
                section="behavioral_ownership",
                prompt="Tell me about a time you took ownership under pressure, handled feedback, or recovered from a mistake.",
                dimensions=self._matching_dimensions("ownership", "communication", "behavioral"),
                support_prompt=(
                    "They can choose one real situation and explain the problem, their action, and what they learned."
                ),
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

    def _prepare_answer_text(
        self,
        text: str,
    ) -> tuple[str, ControllerDecision | None]:
        fragments = [*self.state.pending_answer_fragments, text]
        combined = " ".join(fragment.strip() for fragment in fragments if fragment.strip()).strip()
        combined_word_count = len(combined.split())
        latest_word_count = len(text.split())

        # Azure STT can emit several short final transcript chunks while the student is
        # still answering. Hold the controller on the current question until there is
        # enough combined content to evaluate as one answer.
        if self._should_hold_for_more_answer(text, combined_word_count, latest_word_count):
            self.state.pending_answer_fragments = fragments
            self.state.short_answer_prompt_count += 1
            self.state.stagnation_count = max(self.state.stagnation_count, 1)

            if self.state.short_answer_prompt_count >= 2:
                support_prompt = (
                    self.current_question.support_prompt
                    or "Ask the candidate to continue with one or two simple sentences."
                )
                return text, ControllerDecision(
                    action="continue_current_answer",
                    instruction=(
                        "The candidate is still answering in short fragments. Do not move to "
                        "the next question. Keep them on the same question, narrow the scope, "
                        f"and give one short answer frame: {support_prompt}"
                    ),
                )

            return text, ControllerDecision(
                action="continue_current_answer",
                instruction=(
                    "The candidate seems to still be answering the current question in short "
                    "fragments. Do not move to the next question. Briefly invite them to "
                    "continue the same answer in one or two more sentences."
                ),
            )

        self.state.pending_answer_fragments.clear()
        self.state.short_answer_prompt_count = 0
        return combined, None

    def _should_hold_for_more_answer(
        self,
        latest_text: str,
        combined_word_count: int,
        latest_word_count: int,
    ) -> bool:
        if self._is_stuck_response(latest_text):
            return False

        normalized = latest_text.strip().lower()
        if not normalized:
            return True

        incomplete_endings = {
            "and",
            "but",
            "so",
            "because",
            "then",
            "or",
            "if",
            "when",
            "uh",
            "um",
            "yeah",
        }
        last_word = normalized.split()[-1]

        if combined_word_count < 10:
            return True
        if latest_word_count <= 2:
            return True
        if latest_word_count <= 4 and last_word in incomplete_endings:
            return True
        if re.search(r"\b(i am|i'm|my name is|and i am|and)\.?$", normalized):
            return True
        return False

    def _reset_question_state(self) -> None:
        self.state.follow_up_count = 0
        self.state.clarification_count = 0
        self.state.support_attempt_count = 0
        self.state.short_answer_prompt_count = 0
        self.state.stagnation_count = 0
        self.state.pending_answer_fragments.clear()
