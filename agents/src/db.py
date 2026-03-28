from __future__ import annotations

import json
from contextlib import contextmanager
from dataclasses import dataclass
from typing import Any, Iterator, Literal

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
    dimensions: list[dict[str, Any]]
    scoring_guide: dict[str, Any]
    session_config: dict[str, Any]


@dataclass(slots=True)
class InterviewTurn:
    speaker: Speaker
    turn_order: int
    text: str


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


class PlacementDatabase:
    def __init__(self, dsn: str) -> None:
        self._dsn = dsn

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
                  settings.default_voice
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
                (error_message, session_id),
            )

    def save_completed_interview(
        self,
        session_context: InterviewSessionContext,
        turns: list[InterviewTurn],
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
                  report_json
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
                  report_json = EXCLUDED.report_json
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
                  ended_at = COALESCE(ended_at, NOW()),
                  session_config = COALESCE(session_config, '{}'::jsonb) || jsonb_build_object(
                    'reportId',
                    %s,
                    'completedAt',
                    NOW()::text
                  )
                WHERE id = %s
                """,
                (report_id, session_context.session_id),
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
