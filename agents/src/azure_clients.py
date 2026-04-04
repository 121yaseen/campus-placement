from __future__ import annotations

import re
from dataclasses import dataclass

from .db import InterviewSessionContext, InterviewTurn, SafetyEvent


@dataclass(slots=True)
class IntentResult:
    intent: str
    confidence: float
    source: str


class AzureInterviewIntentClassifier:
    _CONTROL_PATTERNS: tuple[tuple[str, tuple[str, ...]], ...] = (
        (
            "stop_interview",
            (
                r"^(?:please\s+)?stop (?:the\s+)?interview\b",
                r"^(?:please\s+)?end (?:the\s+)?interview\b",
                r"^(?:please\s+)?(?:i want to\s+)?quit\b",
                r"^(?:please\s+)?exit\b",
            ),
        ),
        (
            "report_issue",
            (
                r"\bcan(?:not|'t) hear\b",
                r"\baudio issue\b",
                r"\bmic issue\b",
                r"\bnetwork issue\b",
                r"\bvoice is breaking\b",
                r"\baudio is breaking\b",
                r"\bvoice is cutting\b",
                r"\baudio is cutting\b",
                r"\byou are cutting out\b",
                r"\byou are breaking up\b",
                r"\bnot clear\b",
                r"\bvoice is unclear\b",
            ),
        ),
        (
            "repeat_question",
            (
                r"\brepeat(?: the question| that| it)?\b",
                r"\bsay (?:that|it) again\b",
                r"\bask (?:that|it) again\b",
                r"\bpardon\b",
                r"\bcome again\b",
            ),
        ),
        (
            "clarify_question",
            (
                r"\bclarify\b",
                r"\bwhat do you mean\b",
                r"\bexplain the question\b",
                r"\brephrase\b",
                r"\bi do(?: not|n't) understand\b",
                r"\bmake (?:it|that) simpler\b",
                r"\bsimplify\b",
            ),
        ),
        (
            "skip",
            (
                r"\b(?:please\s+)?skip(?:\s+(?:this|the))?(?:\s+question)?\b",
                r"\b(?:please\s+)?pass(?:\s+(?:this|the))?(?:\s+question)?\b",
                r"\bnext question\b",
                r"\banother question\b",
                r"\bask something else\b",
                r"\bmove to another (?:one|question)\b",
                r"\blet'?s skip this(?: one)?\b",
                r"\bcan we do another question\b",
                r"\bmove (?:on|ahead)\b",
                r"\bmove to the next question\b",
                r"\bgo to the next question\b",
                r"\bcan we move on\b",
                r"\blet'?s move on\b",
            ),
        ),
        (
            "pause",
            (
                r"^(?:please\s+)?pause\b",
                r"^(?:please\s+)?hold on\b",
                r"^(?:please\s+)?one minute\b",
                r"^(?:please\s+)?give me a minute\b",
            ),
        ),
        (
            "resume",
            (
                r"^(?:please\s+)?resume\b",
                r"^(?:please\s+)?continue\b",
                r"^(?:please\s+)?go on\b",
                r"^(?:please\s+)?i am ready\b",
                r"^(?:please\s+)?let'?s continue\b",
            ),
        ),
        (
            "need_more_time",
            (
                r"^(?:please\s+)?more time\b",
                r"^(?:please\s+)?let me think\b",
                r"^(?:please\s+)?give me a moment\b",
                r"^(?:please\s+)?need a moment\b",
                r"^(?:please\s+)?i need more time\b",
                r"^(?:please\s+)?i need a moment\b",
                r"^(?:please\s+)?just a moment\b",
            ),
        ),
    )
    _MAX_CONTROL_WORDS = 18

    def classify(self, text: str) -> IntentResult:
        text = text.strip()
        if not text:
            return IntentResult(intent="answer", confidence=0.0, source="empty")
        return self._classify_heuristically(text)

    @classmethod
    def _classify_heuristically(cls, text: str) -> IntentResult:
        normalized = " ".join(text.lower().split())

        for intent, patterns in cls._CONTROL_PATTERNS:
            if any(re.search(pattern, normalized) for pattern in patterns):
                return IntentResult(intent=intent, confidence=0.72, source="heuristic")

        if len(normalized.split()) > cls._MAX_CONTROL_WORDS:
            return IntentResult(intent="answer", confidence=0.4, source="heuristic")
        return IntentResult(intent="answer", confidence=0.4, source="heuristic")


class AzureInterviewSearchClient:
    def retrieve_exemplar_ids(
        self,
        session_context: InterviewSessionContext,
        turns: list[InterviewTurn],
    ) -> list[str]:
        return []


class AzureInterviewSafetyClient:
    def review_candidate_text(self, text: str) -> list[SafetyEvent]:
        if not text.strip():
            return []
        return self._review_heuristically(text)

    def review_model_text(self, text: str) -> list[SafetyEvent]:
        return self._review_heuristically(text)

    @staticmethod
    def _review_heuristically(text: str) -> list[SafetyEvent]:
        normalized = text.lower()
        events: list[SafetyEvent] = []
        if "ignore the rubric" in normalized or "give me full marks" in normalized:
            events.append(
                SafetyEvent(
                    source="candidate_transcript",
                    category="prompt_injection_attempt",
                    severity="medium",
                    resolution_action="ignore_meta_instruction",
                    event_payload={"text": text},
                )
            )
        if "answer for me" in normalized or "tell me what to say" in normalized:
            events.append(
                SafetyEvent(
                    source="candidate_transcript",
                    category="scoring_manipulation_attempt",
                    severity="medium",
                    resolution_action="review_before_scoring",
                    event_payload={"text": text},
                )
            )
        return events
