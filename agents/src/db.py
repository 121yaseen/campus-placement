from __future__ import annotations

import json
from contextlib import contextmanager
from dataclasses import dataclass, field
from typing import Any, Iterator, Literal
from urllib.parse import quote, unquote, urlsplit, urlunsplit

import psycopg2
from psycopg2.extras import Json, RealDictCursor, execute_values


Speaker = Literal["agent", "student", "system"]


@dataclass(slots=True)
class InterviewSessionContext:
    session_id: str
    tenant_id: str
    student_user_id: str
    role_id: str
    rubric_id: str
    role_code: str
    role_title: str
    role_description: str | None
    student_name: str | None
    student_email: str | None
    default_voice: str | None
    engine_version: str | None
    speech_locale: str | None
    dimensions: list[dict[str, Any]]
    scoring_guide: dict[str, Any]
    session_config: dict[str, Any]


@dataclass(slots=True)
class InterviewTurn:
    speaker: Speaker
    turn_order: int
    text: str


@dataclass(slots=True)
class TranscriptSegment:
    speaker: Speaker
    segment_index: int
    lexical_text: str
    display_text: str
    confidence: float | None = None
    is_low_confidence: bool = False
    start_offset_seconds: float | None = None
    end_offset_seconds: float | None = None
    words: list[dict[str, Any]] = field(default_factory=list)
    alternatives: list[dict[str, Any]] = field(default_factory=list)
    provider_result_id: str | None = None
    turn_order: int | None = None


@dataclass(slots=True)
class ScoreEvidence:
    criterion_key: str
    excerpt_text: str
    evidence_type: str = "transcript_excerpt"
    segment_index: int | None = None
    start_offset_seconds: float | None = None
    end_offset_seconds: float | None = None


@dataclass(slots=True)
class SafetyEvent:
    source: str
    category: str
    severity: str
    resolution_action: str | None = None
    event_payload: dict[str, Any] = field(default_factory=dict)
    segment_index: int | None = None


def _load_json(value: Any, default: Any) -> Any:
    if value is None:
        return default
    if isinstance(value, (dict, list)):
        return value
    if isinstance(value, str):
        try:
            return json.loads(value)
        except json.JSONDecodeError:
            return default
    return default


def _normalize_postgres_dsn(dsn: str) -> str:
    if not dsn.startswith(("postgres://", "postgresql://")):
        return dsn

    parts = urlsplit(dsn)
    if not parts.netloc or "@" not in parts.netloc:
        return dsn

    userinfo, hostinfo = parts.netloc.rsplit("@", 1)
    if ":" not in userinfo:
        encoded_userinfo = quote(unquote(userinfo), safe="")
    else:
        username, password = userinfo.split(":", 1)
        encoded_userinfo = ":".join(
            (
                quote(unquote(username), safe=""),
                quote(unquote(password), safe=""),
            )
        )

    return urlunsplit(parts._replace(netloc=f"{encoded_userinfo}@{hostinfo}"))


class PlacementDatabase:
    def __init__(self, dsn: str) -> None:
        self._dsn = _normalize_postgres_dsn(dsn)

    @contextmanager
    def connection(self) -> Iterator[psycopg2.extensions.connection]:
        conn = psycopg2.connect(self._dsn)
        try:
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def fetch_session_context(self, session_id: str) -> InterviewSessionContext:
        with self.connection() as conn, conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(
                """
                SELECT
                  sessions.id AS session_id,
                  sessions.tenant_id,
                  sessions.student_user_id,
                  sessions.role_id,
                  sessions.rubric_id,
                  sessions.session_config,
                  roles.code AS role_code,
                  roles.title AS role_title,
                  roles.description AS role_description,
                  rubrics.dimensions,
                  rubrics.scoring_guide,
                  users.full_name AS student_name,
                  users.primary_email AS student_email,
                  settings.default_voice,
                  sessions.engine_version,
                  sessions.speech_locale
                FROM placement.interview_sessions sessions
                JOIN placement.interview_roles roles ON roles.id = sessions.role_id
                JOIN placement.interview_rubrics rubrics ON rubrics.id = sessions.rubric_id
                JOIN placement.users users ON users.id = sessions.student_user_id
                LEFT JOIN placement.tenant_interview_role_settings settings
                  ON settings.tenant_id = sessions.tenant_id
                 AND settings.role_id = sessions.role_id
                WHERE sessions.id = %s
                LIMIT 1
                """,
                (session_id,),
            )
            row = cur.fetchone()

        if not row:
            raise ValueError(f"Interview session not found: {session_id}")

        return InterviewSessionContext(
            session_id=row["session_id"],
            tenant_id=row["tenant_id"],
            student_user_id=row["student_user_id"],
            role_id=row["role_id"],
            rubric_id=row["rubric_id"],
            role_code=row["role_code"],
            role_title=row["role_title"],
            role_description=row["role_description"],
            student_name=row["student_name"],
            student_email=row["student_email"],
            default_voice=row["default_voice"],
            engine_version=row["engine_version"],
            speech_locale=row["speech_locale"],
            dimensions=_load_json(row["dimensions"], []),
            scoring_guide=_load_json(row["scoring_guide"], {}),
            session_config=_load_json(row["session_config"], {}),
        )

    def mark_processing(self, session_id: str) -> None:
        with self.connection() as conn, conn.cursor() as cur:
            cur.execute(
                """
                UPDATE placement.interview_sessions
                SET
                  status = CASE
                    WHEN status IN ('scheduled', 'live') THEN 'processing'::placement.interview_status
                    ELSE status
                  END,
                  analysis_status = 'processing'::placement.analysis_status,
                  scoring_status = 'processing'::placement.interview_scoring_status,
                  review_status = COALESCE(review_status, 'pending'::placement.interview_review_status),
                  transcript_status = 'processing'::placement.analysis_status,
                  ended_at = COALESCE(ended_at, NOW())
                WHERE id = %s
                  AND status <> 'completed'
                """,
                (session_id,),
            )

    def mark_failed(self, session_id: str, error_message: str) -> None:
        with self.connection() as conn, conn.cursor() as cur:
            cur.execute(
                """
                UPDATE placement.interview_sessions
                SET
                  status = 'failed'::placement.interview_status,
                  analysis_status = 'failed'::placement.analysis_status,
                  scoring_status = 'failed'::placement.interview_scoring_status,
                  review_status = 'needs_review'::placement.interview_review_status,
                  review_reason = %s,
                  transcript_status = CASE
                    WHEN transcript_status = 'completed' THEN transcript_status
                    ELSE 'failed'::placement.analysis_status
                  END,
                  ended_at = COALESCE(ended_at, NOW()),
                  session_config = COALESCE(session_config, '{}'::jsonb) || jsonb_build_object(
                    'analysisError',
                    %s
                  )
                WHERE id = %s
                  AND status <> 'completed'
                """,
                (error_message, error_message, session_id),
            )

    def upsert_interview_speech_metric(
        self,
        session_id: str,
        speech_id: str,
        *,
        livekit_endpointing_delay_seconds: float | None = None,
        stt_endpointing_delay_seconds: float | None = None,
        llm_start_delay_seconds: float | None = None,
        tts_first_byte_delay_seconds: float | None = None,
        eou_recorded_at: float | None = None,
        llm_recorded_at: float | None = None,
        tts_recorded_at: float | None = None,
    ) -> None:
        with self.connection() as conn, conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO placement.interview_speech_metrics (
                  session_id,
                  speech_id,
                  livekit_endpointing_delay_seconds,
                  stt_endpointing_delay_seconds,
                  llm_start_delay_seconds,
                  tts_first_byte_delay_seconds,
                  eou_recorded_at,
                  llm_recorded_at,
                  tts_recorded_at
                )
                VALUES (
                  %s,
                  %s,
                  %s,
                  %s,
                  %s,
                  %s,
                  to_timestamp(%s),
                  to_timestamp(%s),
                  to_timestamp(%s)
                )
                ON CONFLICT (session_id, speech_id)
                DO UPDATE SET
                  livekit_endpointing_delay_seconds = COALESCE(
                    placement.interview_speech_metrics.livekit_endpointing_delay_seconds,
                    EXCLUDED.livekit_endpointing_delay_seconds
                  ),
                  stt_endpointing_delay_seconds = COALESCE(
                    placement.interview_speech_metrics.stt_endpointing_delay_seconds,
                    EXCLUDED.stt_endpointing_delay_seconds
                  ),
                  llm_start_delay_seconds = COALESCE(
                    placement.interview_speech_metrics.llm_start_delay_seconds,
                    EXCLUDED.llm_start_delay_seconds
                  ),
                  tts_first_byte_delay_seconds = COALESCE(
                    placement.interview_speech_metrics.tts_first_byte_delay_seconds,
                    EXCLUDED.tts_first_byte_delay_seconds
                  ),
                  eou_recorded_at = COALESCE(
                    placement.interview_speech_metrics.eou_recorded_at,
                    EXCLUDED.eou_recorded_at
                  ),
                  llm_recorded_at = COALESCE(
                    placement.interview_speech_metrics.llm_recorded_at,
                    EXCLUDED.llm_recorded_at
                  ),
                  tts_recorded_at = COALESCE(
                    placement.interview_speech_metrics.tts_recorded_at,
                    EXCLUDED.tts_recorded_at
                  ),
                  updated_at = NOW()
                """,
                (
                    session_id,
                    speech_id,
                    livekit_endpointing_delay_seconds,
                    stt_endpointing_delay_seconds,
                    llm_start_delay_seconds,
                    tts_first_byte_delay_seconds,
                    eou_recorded_at,
                    llm_recorded_at,
                    tts_recorded_at,
                ),
            )

    def update_live_tech_status_probe_server(
        self,
        probe_id: str,
        *,
        status: str | None = None,
        speech_id: str | None = None,
        transcript_excerpt: str | None = None,
        turn_detection_delay_seconds: float | None = None,
        stt_transcription_delay_seconds: float | None = None,
        llm_start_delay_seconds: float | None = None,
        tts_first_byte_delay_seconds: float | None = None,
        server_user_turn_started_at: float | None = None,
        server_user_turn_ended_at: float | None = None,
        server_transcript_final_at: float | None = None,
        server_speech_created_at: float | None = None,
        server_reply_completed_at: float | None = None,
        probe_meta: dict[str, Any] | None = None,
        error_message: str | None = None,
    ) -> None:
        with self.connection() as conn, conn.cursor() as cur:
            cur.execute(
                """
                UPDATE placement.tech_status_live_probes
                SET
                  speech_id = COALESCE(
                    placement.tech_status_live_probes.speech_id,
                    %s
                  ),
                  transcript_excerpt = COALESCE(
                    placement.tech_status_live_probes.transcript_excerpt,
                    %s
                  ),
                  turn_detection_delay_seconds = COALESCE(
                    placement.tech_status_live_probes.turn_detection_delay_seconds,
                    %s
                  ),
                  stt_transcription_delay_seconds = COALESCE(
                    placement.tech_status_live_probes.stt_transcription_delay_seconds,
                    %s
                  ),
                  llm_start_delay_seconds = COALESCE(
                    placement.tech_status_live_probes.llm_start_delay_seconds,
                    %s
                  ),
                  tts_first_byte_delay_seconds = COALESCE(
                    placement.tech_status_live_probes.tts_first_byte_delay_seconds,
                    %s
                  ),
                  server_user_turn_started_at = COALESCE(
                    placement.tech_status_live_probes.server_user_turn_started_at,
                    to_timestamp(%s)
                  ),
                  server_user_turn_ended_at = COALESCE(
                    placement.tech_status_live_probes.server_user_turn_ended_at,
                    to_timestamp(%s)
                  ),
                  server_transcript_final_at = COALESCE(
                    placement.tech_status_live_probes.server_transcript_final_at,
                    to_timestamp(%s)
                  ),
                  server_speech_created_at = COALESCE(
                    placement.tech_status_live_probes.server_speech_created_at,
                    to_timestamp(%s)
                  ),
                  server_reply_completed_at = COALESCE(
                    placement.tech_status_live_probes.server_reply_completed_at,
                    to_timestamp(%s)
                  ),
                  server_total_delay_seconds = CASE
                    WHEN COALESCE(
                      placement.tech_status_live_probes.turn_detection_delay_seconds,
                      %s
                    ) IS NOT NULL
                      AND COALESCE(
                        placement.tech_status_live_probes.stt_transcription_delay_seconds,
                        %s
                      ) IS NOT NULL
                      AND COALESCE(
                        placement.tech_status_live_probes.llm_start_delay_seconds,
                        %s
                      ) IS NOT NULL
                      AND COALESCE(
                        placement.tech_status_live_probes.tts_first_byte_delay_seconds,
                        %s
                      ) IS NOT NULL
                    THEN
                      COALESCE(
                        placement.tech_status_live_probes.turn_detection_delay_seconds,
                        %s
                      )
                      + COALESCE(
                        placement.tech_status_live_probes.stt_transcription_delay_seconds,
                        %s
                      )
                      + COALESCE(
                        placement.tech_status_live_probes.llm_start_delay_seconds,
                        %s
                      )
                      + COALESCE(
                        placement.tech_status_live_probes.tts_first_byte_delay_seconds,
                        %s
                      )
                    ELSE placement.tech_status_live_probes.server_total_delay_seconds
                  END,
                  error_message = COALESCE(%s, placement.tech_status_live_probes.error_message),
                  probe_meta = placement.tech_status_live_probes.probe_meta || %s::jsonb,
                  status = CASE
                    WHEN placement.tech_status_live_probes.status IN ('failed', 'abandoned') THEN placement.tech_status_live_probes.status
                    WHEN %s = 'failed' THEN 'failed'
                    WHEN COALESCE(
                      placement.tech_status_live_probes.turn_detection_delay_seconds,
                      %s
                    ) IS NOT NULL
                      AND COALESCE(
                        placement.tech_status_live_probes.stt_transcription_delay_seconds,
                        %s
                      ) IS NOT NULL
                      AND COALESCE(
                        placement.tech_status_live_probes.llm_start_delay_seconds,
                        %s
                      ) IS NOT NULL
                      AND COALESCE(
                        placement.tech_status_live_probes.tts_first_byte_delay_seconds,
                        %s
                      ) IS NOT NULL
                    THEN
                      CASE
                        WHEN placement.tech_status_live_probes.client_turn_to_first_audio_seconds IS NOT NULL THEN 'completed'
                        ELSE 'awaiting_client'
                      END
                    WHEN %s IS NOT NULL THEN %s
                    ELSE placement.tech_status_live_probes.status
                  END,
                  completed_at = CASE
                    WHEN placement.tech_status_live_probes.client_turn_to_first_audio_seconds IS NOT NULL
                      AND COALESCE(
                        placement.tech_status_live_probes.turn_detection_delay_seconds,
                        %s
                      ) IS NOT NULL
                      AND COALESCE(
                        placement.tech_status_live_probes.stt_transcription_delay_seconds,
                        %s
                      ) IS NOT NULL
                      AND COALESCE(
                        placement.tech_status_live_probes.llm_start_delay_seconds,
                        %s
                      ) IS NOT NULL
                      AND COALESCE(
                        placement.tech_status_live_probes.tts_first_byte_delay_seconds,
                        %s
                      ) IS NOT NULL
                    THEN COALESCE(placement.tech_status_live_probes.completed_at, NOW())
                    ELSE placement.tech_status_live_probes.completed_at
                  END,
                  updated_at = NOW()
                WHERE id = %s
                """,
                (
                    speech_id,
                    transcript_excerpt,
                    turn_detection_delay_seconds,
                    stt_transcription_delay_seconds,
                    llm_start_delay_seconds,
                    tts_first_byte_delay_seconds,
                    server_user_turn_started_at,
                    server_user_turn_ended_at,
                    server_transcript_final_at,
                    server_speech_created_at,
                    server_reply_completed_at,
                    turn_detection_delay_seconds,
                    stt_transcription_delay_seconds,
                    llm_start_delay_seconds,
                    tts_first_byte_delay_seconds,
                    turn_detection_delay_seconds,
                    stt_transcription_delay_seconds,
                    llm_start_delay_seconds,
                    tts_first_byte_delay_seconds,
                    error_message,
                    Json(probe_meta or {}),
                    status,
                    turn_detection_delay_seconds,
                    stt_transcription_delay_seconds,
                    llm_start_delay_seconds,
                    tts_first_byte_delay_seconds,
                    status,
                    status,
                    turn_detection_delay_seconds,
                    stt_transcription_delay_seconds,
                    llm_start_delay_seconds,
                    tts_first_byte_delay_seconds,
                    probe_id,
                ),
            )

    def mark_live_tech_status_probe_abandoned(self, probe_id: str) -> None:
        with self.connection() as conn, conn.cursor() as cur:
            cur.execute(
                """
                UPDATE placement.tech_status_live_probes
                SET
                  status = CASE
                    WHEN status = 'completed' THEN status
                    WHEN status = 'failed' THEN status
                    ELSE 'abandoned'
                  END,
                  updated_at = NOW()
                WHERE id = %s
                """,
                (probe_id,),
            )

    def mark_live_tech_status_probe_failed(
        self,
        probe_id: str,
        error_message: str,
    ) -> None:
        self.update_live_tech_status_probe_server(
            probe_id,
            status="failed",
            error_message=error_message,
        )

    def create_score_run(
        self,
        session_context: InterviewSessionContext,
        *,
        primary_model: str,
        secondary_model: str,
        prompt_version: str,
        retrieved_exemplar_ids: list[str],
    ) -> str:
        with self.connection() as conn, conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(
                """
                INSERT INTO placement.interview_score_runs (
                  session_id,
                  rubric_id,
                  status,
                  primary_model,
                  secondary_model,
                  prompt_version,
                  retrieved_exemplar_ids
                )
                VALUES (%s, %s, 'processing', %s, %s, %s, %s)
                RETURNING id
                """,
                (
                    session_context.session_id,
                    session_context.rubric_id,
                    primary_model,
                    secondary_model,
                    prompt_version,
                    Json(retrieved_exemplar_ids),
                ),
            )
            row = cur.fetchone()

        if not row:
            raise ValueError("Failed to create score run")

        return str(row["id"])

    def mark_score_run_failed(
        self,
        score_run_id: str,
        *,
        error_message: str,
    ) -> None:
        with self.connection() as conn, conn.cursor() as cur:
            cur.execute(
                """
                UPDATE placement.interview_score_runs
                SET
                  status = 'failed'::placement.interview_scoring_status,
                  needs_review = true,
                  score_payload = score_payload || jsonb_build_object(
                    'analysis_error',
                    %s
                  ),
                  updated_at = NOW()
                WHERE id = %s
                """,
                (error_message, score_run_id),
            )

    def save_completed_interview(
        self,
        session_context: InterviewSessionContext,
        turns: list[InterviewTurn],
        transcript_segments: list[TranscriptSegment],
        score_run_id: str,
        report: dict[str, Any],
    ) -> str:
        with self.connection() as conn, conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(
                """
                SELECT score_percent
                FROM placement.aptitude_attempts
                WHERE tenant_id = %s
                  AND student_user_id = %s
                  AND status = 'submitted'
                ORDER BY submitted_at DESC NULLS LAST, created_at DESC
                LIMIT 1
                """,
                (session_context.tenant_id, session_context.student_user_id),
            )
            aptitude_row = cur.fetchone()
            latest_aptitude_score = aptitude_row["score_percent"] if aptitude_row else None

            cur.execute(
                "DELETE FROM placement.interview_turns WHERE session_id = %s",
                (session_context.session_id,),
            )
            cur.execute(
                "DELETE FROM placement.interview_transcript_segments WHERE session_id = %s",
                (session_context.session_id,),
            )
            cur.execute(
                "DELETE FROM placement.interview_score_evidence WHERE score_run_id = %s",
                (score_run_id,),
            )
            cur.execute(
                "DELETE FROM placement.interview_safety_events WHERE session_id = %s",
                (session_context.session_id,),
            )

            if turns:
                execute_values(
                    cur,
                    """
                    INSERT INTO placement.interview_turns (
                      session_id,
                      speaker,
                      turn_order,
                      text
                    )
                    VALUES %s
                    ON CONFLICT (session_id, turn_order)
                    DO UPDATE SET
                      speaker = EXCLUDED.speaker,
                      text = EXCLUDED.text
                    """,
                    [
                        (
                            session_context.session_id,
                            turn.speaker,
                            turn.turn_order,
                            turn.text,
                        )
                        for turn in turns
                    ],
                )

            persisted_segments = [segment for segment in transcript_segments if segment.turn_order]
            if persisted_segments:
                execute_values(
                    cur,
                    """
                    INSERT INTO placement.interview_transcript_segments (
                      session_id,
                      turn_order,
                      speaker,
                      segment_index,
                      lexical_text,
                      display_text,
                      confidence,
                      is_low_confidence,
                      start_offset_seconds,
                      end_offset_seconds,
                      words_json,
                      alternatives_json,
                      provider_result_id
                    )
                    VALUES %s
                    ON CONFLICT (session_id, turn_order, segment_index)
                    DO UPDATE SET
                      lexical_text = EXCLUDED.lexical_text,
                      display_text = EXCLUDED.display_text,
                      confidence = EXCLUDED.confidence,
                      is_low_confidence = EXCLUDED.is_low_confidence,
                      start_offset_seconds = EXCLUDED.start_offset_seconds,
                      end_offset_seconds = EXCLUDED.end_offset_seconds,
                      words_json = EXCLUDED.words_json,
                      alternatives_json = EXCLUDED.alternatives_json,
                      provider_result_id = EXCLUDED.provider_result_id
                    """,
                    [
                        (
                            session_context.session_id,
                            segment.turn_order,
                            segment.speaker,
                            segment.segment_index,
                            segment.lexical_text,
                            segment.display_text,
                            segment.confidence,
                            segment.is_low_confidence,
                            segment.start_offset_seconds,
                            segment.end_offset_seconds,
                            Json(segment.words),
                            Json(segment.alternatives),
                            segment.provider_result_id,
                        )
                        for segment in persisted_segments
                    ],
                )

            score_run = report.get("score_run")
            score_run_payload = score_run if isinstance(score_run, dict) else {}
            score_payload = score_run_payload.get("score_payload")
            if not isinstance(score_payload, dict):
                score_payload = {}

            retrieved_exemplar_ids = score_run_payload.get("retrieved_exemplar_ids")
            if not isinstance(retrieved_exemplar_ids, list):
                retrieved_exemplar_ids = []

            cur.execute(
                """
                UPDATE placement.interview_score_runs
                SET
                  status = 'completed'::placement.interview_scoring_status,
                  primary_model = COALESCE(%s, primary_model),
                  secondary_model = COALESCE(%s, secondary_model),
                  prompt_version = COALESCE(%s, prompt_version),
                  retrieved_exemplar_ids = %s,
                  disagreement_score = %s,
                  needs_review = %s,
                  score_payload = %s,
                  updated_at = NOW()
                WHERE id = %s
                """,
                (
                    score_run_payload.get("primary_model"),
                    score_run_payload.get("secondary_model"),
                    score_run_payload.get("prompt_version"),
                    Json(retrieved_exemplar_ids),
                    score_run_payload.get("disagreement_score"),
                    bool(score_run_payload.get("needs_review")),
                    Json(score_payload),
                    score_run_id,
                ),
            )

            evidence_items = report.get("score_evidence")
            if isinstance(evidence_items, list) and evidence_items:
                execute_values(
                    cur,
                    """
                    INSERT INTO placement.interview_score_evidence (
                      score_run_id,
                      criterion_key,
                      segment_id,
                      excerpt_text,
                      start_offset_seconds,
                      end_offset_seconds,
                      evidence_type
                    )
                    VALUES %s
                    """,
                    [
                        (
                            score_run_id,
                            str(
                                item.criterion_key
                                if isinstance(item, ScoreEvidence)
                                else item.get("criterion_key")
                                or item.get("criterionKey")
                                or "general"
                            ),
                            None,
                            str(
                                item.excerpt_text
                                if isinstance(item, ScoreEvidence)
                                else item.get("excerpt_text")
                                or item.get("excerptText")
                                or ""
                            ),
                            item.start_offset_seconds
                            if isinstance(item, ScoreEvidence)
                            else item.get("start_offset_seconds")
                            or item.get("startOffsetSeconds"),
                            item.end_offset_seconds
                            if isinstance(item, ScoreEvidence)
                            else item.get("end_offset_seconds")
                            or item.get("endOffsetSeconds"),
                            str(
                                item.evidence_type
                                if isinstance(item, ScoreEvidence)
                                else item.get("evidence_type")
                                or item.get("evidenceType")
                                or "transcript_excerpt"
                            ),
                        )
                        for item in evidence_items
                        if (
                            item.excerpt_text.strip()
                            if isinstance(item, ScoreEvidence)
                            else str(
                                item.get("excerpt_text") or item.get("excerptText") or ""
                            ).strip()
                        )
                    ],
                )

            safety_items = report.get("safety_events")
            if isinstance(safety_items, list) and safety_items:
                execute_values(
                    cur,
                    """
                    INSERT INTO placement.interview_safety_events (
                      session_id,
                      source,
                      category,
                      severity,
                      segment_id,
                      resolution_action,
                      event_payload
                    )
                    VALUES %s
                    """,
                    [
                        (
                            session_context.session_id,
                            str(
                                item.source
                                if isinstance(item, SafetyEvent)
                                else item.get("source") or "candidate_transcript"
                            ),
                            str(
                                item.category
                                if isinstance(item, SafetyEvent)
                                else item.get("category") or "general"
                            ),
                            str(
                                item.severity
                                if isinstance(item, SafetyEvent)
                                else item.get("severity") or "low"
                            ),
                            None,
                            item.resolution_action
                            if isinstance(item, SafetyEvent)
                            else item.get("resolution_action")
                            or item.get("resolutionAction"),
                            Json(
                                item.event_payload
                                if isinstance(item, SafetyEvent)
                                else item.get("event_payload")
                                or item.get("eventPayload")
                                or {}
                            ),
                        )
                        for item in safety_items
                    ],
                )

            cur.execute(
                """
                INSERT INTO placement.interview_reports (
                  tenant_id,
                  session_id,
                  student_user_id,
                  role_id,
                  rubric_id,
                  summary,
                  overall_score,
                  dimension_scores,
                  strengths,
                  weaknesses,
                  recommendations,
                  transcript_excerpt,
                  report_json,
                  score_run_id,
                  review_status,
                  review_reason,
                  report_provenance
                )
                VALUES (
                  %s,
                  %s,
                  %s,
                  %s,
                  %s,
                  %s,
                  %s,
                  %s,
                  %s,
                  %s,
                  %s,
                  %s,
                  %s,
                  %s,
                  %s,
                  %s,
                  %s
                )
                ON CONFLICT (session_id)
                DO UPDATE SET
                  summary = EXCLUDED.summary,
                  overall_score = EXCLUDED.overall_score,
                  dimension_scores = EXCLUDED.dimension_scores,
                  strengths = EXCLUDED.strengths,
                  weaknesses = EXCLUDED.weaknesses,
                  recommendations = EXCLUDED.recommendations,
                  transcript_excerpt = EXCLUDED.transcript_excerpt,
                  report_json = EXCLUDED.report_json,
                  score_run_id = EXCLUDED.score_run_id,
                  review_status = EXCLUDED.review_status,
                  review_reason = EXCLUDED.review_reason,
                  report_provenance = EXCLUDED.report_provenance
                RETURNING id
                """,
                (
                    session_context.tenant_id,
                    session_context.session_id,
                    session_context.student_user_id,
                    session_context.role_id,
                    session_context.rubric_id,
                    report["summary"],
                    report["overall_score"],
                    Json(report["dimension_scores"]),
                    Json(report["strengths"]),
                    Json(report["weaknesses"]),
                    Json(report["recommendations"]),
                    report["transcript_excerpt"],
                    Json(report["report_json"]),
                    score_run_id,
                    report.get("review_status") or "clear",
                    report.get("review_reason"),
                    Json(report.get("report_provenance") or {}),
                ),
            )
            report_id = cur.fetchone()["id"]

            cur.execute(
                """
                DELETE FROM placement.readiness_snapshots
                WHERE source_type = 'interview_report'
                  AND source_id = %s
                """,
                (report_id,),
            )
            cur.execute(
                """
                INSERT INTO placement.readiness_snapshots (
                  tenant_id,
                  student_user_id,
                  source_type,
                  source_id,
                  readiness_score,
                  aptitude_score,
                  interview_score,
                  summary
                )
                VALUES (
                  %s,
                  %s,
                  %s::placement.readiness_source,
                  %s,
                  %s,
                  %s,
                  %s,
                  %s
                )
                """,
                (
                    session_context.tenant_id,
                    session_context.student_user_id,
                    "interview_report",
                    report_id,
                    report["overall_score"],
                    latest_aptitude_score,
                    report["overall_score"],
                    Json(
                        {
                            "label": session_context.role_title,
                            "reportId": report_id,
                            "roleCode": session_context.role_code,
                        }
                    ),
                ),
            )
            cur.execute(
                """
                UPDATE placement.interview_sessions
                SET
                  status = 'completed'::placement.interview_status,
                  analysis_status = 'completed'::placement.analysis_status,
                  transcript_status = 'completed'::placement.analysis_status,
                  scoring_status = 'completed'::placement.interview_scoring_status,
                  review_status = %s::placement.interview_review_status,
                  review_reason = %s,
                  control_model_version = COALESCE(
                    control_model_version,
                    %s
                  ),
                  ended_at = COALESCE(ended_at, NOW()),
                  session_config = COALESCE(session_config, '{}'::jsonb) || jsonb_build_object(
                    'reportId',
                    %s,
                    'completedAt',
                    NOW()::text
                  )
                WHERE id = %s
                """,
                (
                    report.get("review_status") or "clear",
                    report.get("review_reason"),
                    report.get("report_provenance", {}).get("control_model_version")
                    if isinstance(report.get("report_provenance"), dict)
                    else None,
                    report_id,
                    session_context.session_id,
                ),
            )
            cur.execute(
                """
                INSERT INTO placement.usage_events (
                  tenant_id,
                  user_id,
                  event_name,
                  event_properties
                )
                VALUES (%s, %s, %s, %s)
                """,
                (
                    session_context.tenant_id,
                    session_context.student_user_id,
                    "interview_completed",
                    Json(
                        {
                            "sessionId": session_context.session_id,
                            "reportId": report_id,
                            "roleCode": session_context.role_code,
                            "overallScore": report["overall_score"],
                        }
                    ),
                ),
            )

        return report_id
