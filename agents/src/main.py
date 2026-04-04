from __future__ import annotations

import asyncio
import json
import logging
import os
import sys
import time
from typing import Any

from livekit import agents
from livekit.agents import AgentSession, JobContext, JobProcess
from livekit.plugins import openai, silero
from livekit.plugins.turn_detector.english import EnglishModel

try:
    from livekit.plugins import azure as livekit_azure
except ImportError:  # pragma: no cover - handled at runtime via requirements
    livekit_azure = None

from .agent import PlacementInterviewAgent, TechStatusProbeAgent, build_opening_message
from .azure_clients import (
    AzureInterviewIntentClassifier,
    AzureInterviewSafetyClient,
    AzureInterviewSearchClient,
)
from .config import get_settings
from .db import InterviewTurn, PlacementDatabase, TranscriptSegment
from .reporting import InterviewReportGenerator

LEGACY_TO_AZURE_VOICE = {
    "alloy": "en-IN-NeerjaNeural",
    "ash": "en-IN-NeerjaNeural",
    "ballad": "en-IN-NeerjaNeural",
    "cedar": "en-IN-NeerjaNeural",
    "coral": "en-IN-NeerjaNeural",
    "echo": "en-IN-NeerjaNeural",
    "marin": "en-IN-NeerjaNeural",
    "sage": "en-IN-NeerjaNeural",
    "shimmer": "en-IN-NeerjaNeural",
    "verse": "en-IN-NeerjaNeural",
}

logging.basicConfig(
    level=getattr(
        logging,
        os.getenv("PLACEMENT_AGENT_LOG_LEVEL", "INFO").upper(),
        logging.INFO,
    ),
    format="%(asctime)s %(levelname)s [placement-agent] %(message)s",
)
logger = logging.getLogger("placement-agent")


def prewarm(proc: JobProcess) -> None:
    proc.userdata["vad"] = silero.VAD.load()


def _normalize_voice(voice_name: str | None, default_voice: str) -> str:
    candidate = (voice_name or default_voice).strip()
    if not candidate:
        return default_voice
    if candidate.endswith("Neural"):
        return candidate
    return LEGACY_TO_AZURE_VOICE.get(candidate.lower(), default_voice)


def _parse_payload(raw_metadata: str | None) -> dict[str, Any] | None:
    if not raw_metadata:
        return None
    try:
        payload = json.loads(raw_metadata)
    except json.JSONDecodeError:
        return None
    return payload if isinstance(payload, dict) else None


async def _wait_for_session_payload(
    ctx: JobContext,
    wait_seconds: int,
) -> dict[str, Any]:
    deadline = asyncio.get_running_loop().time() + wait_seconds

    while asyncio.get_running_loop().time() < deadline:
        room_payload = _parse_payload(ctx.room.metadata)
        if room_payload:
            session_config = room_payload.get("sessionConfig")
            if isinstance(session_config, dict) and session_config.get("sessionId"):
                return room_payload

        for participant in ctx.room.remote_participants.values():
            payload = _parse_payload(participant.metadata)
            if not payload:
                continue

            session_config = payload.get("sessionConfig")
            if not isinstance(session_config, dict):
                continue

            session_id = session_config.get("sessionId")
            if not isinstance(session_id, str) or not session_id.strip():
                continue

            payload["participantIdentity"] = participant.identity
            payload["participantName"] = participant.name
            return payload

        await asyncio.sleep(0.5)

    raise TimeoutError("Timed out waiting for participant metadata with sessionId.")


def _extract_turn_text(item: Any) -> str:
    text_content = getattr(item, "text_content", None)
    if isinstance(text_content, str):
        return text_content.strip()

    content = getattr(item, "content", None)
    if not isinstance(content, list):
        return ""

    fragments: list[str] = []
    for entry in content:
        value = getattr(entry, "text", None)
        if isinstance(value, str) and value.strip():
            fragments.append(value.strip())

    return " ".join(fragments).strip()


def _coerce_optional_float(value: Any) -> float | None:
    if value is None:
        return None

    try:
        numeric = float(value)
    except (TypeError, ValueError):
        return None

    return numeric if numeric >= 0 else None


def _build_phrase_list(session_context: Any | None) -> list[str]:
    if session_context is None:
        return []

    phrase_list = {
        session_context.role_code,
        session_context.role_title,
    }
    if session_context.student_name:
        phrase_list.add(session_context.student_name)

    if isinstance(session_context.session_config, dict):
        raw_phrase_list = session_context.session_config.get("phraseList")
        if isinstance(raw_phrase_list, list):
            for item in raw_phrase_list:
                value = str(item).strip()
                if value:
                    phrase_list.add(value)

    return sorted(item for item in phrase_list if item)


def _build_voice_session(
    settings: Any,
    *,
    selected_voice: str,
    speech_locale: str,
    phrase_list: list[str],
    vad: Any,
) -> AgentSession[Any]:
    if livekit_azure is None:
        raise RuntimeError(
            "livekit-plugins-azure is not installed. Install agent requirements to use Azure Speech."
        )

    llm = openai.LLM.with_azure(
        azure_deployment=settings.azure_openai_llm_deployment,
        azure_endpoint=settings.azure_resource_endpoint,
        api_key=settings.azure_openai_api_key,
        api_version=settings.openai_api_version,
    )
    stt = livekit_azure.STT(
        speech_key=settings.azure_speech_key,
        speech_region=settings.azure_speech_region,
        language=[speech_locale],
        phrase_list=phrase_list or None,
        segmentation_silence_timeout_ms=settings.placement_stt_segmentation_silence_timeout_ms,
    )
    tts = livekit_azure.TTS(
        speech_key=settings.azure_speech_key,
        speech_region=settings.azure_speech_region,
        voice=selected_voice,
        sample_rate=24000,
        prosody=livekit_azure.tts.ProsodyConfig(rate=settings.placement_tts_prosody_rate),
    )

    return AgentSession(
        stt=stt,
        llm=llm,
        tts=tts,
        vad=vad,
        turn_handling={
            "turn_detection": EnglishModel(),
            "endpointing": {
                "min_delay": settings.placement_endpointing_min_delay,
                "max_delay": settings.placement_endpointing_max_delay,
            },
            "interruption": {
                "enabled": True,
                "mode": "adaptive",
                "min_duration": settings.placement_interruption_min_duration,
                "min_words": settings.placement_interruption_min_words,
                "resume_false_interruption": True,
                "false_interruption_timeout": settings.placement_false_interruption_timeout,
                "discard_audio_if_uninterruptible": False,
            },
        },
        min_consecutive_speech_delay=settings.placement_min_consecutive_speech_delay,
        preemptive_generation=settings.placement_preemptive_generation,
    )


def _wire_participant_disconnect_shutdown(
    ctx: JobContext,
    session: AgentSession[Any],
    *,
    session_label: str,
    participant_identity: str | None = None,
) -> None:
    shutdown_requested = False

    def _request_shutdown(
        reason: str,
        participant: Any | None = None,
    ) -> None:
        nonlocal shutdown_requested

        if shutdown_requested:
            return

        shutdown_requested = True
        log_extra: dict[str, Any] = {"room": ctx.room.name, "reason": reason}
        if participant is not None:
            identity = getattr(participant, "identity", None)
            if isinstance(identity, str) and identity:
                log_extra["participant"] = identity

        logger.info(
            "Shutting down placement session %s after participant disconnect",
            session_label,
            extra=log_extra,
        )
        session.shutdown(drain=False)

    @ctx.room.on("participant_disconnected")
    def _handle_participant_disconnected(participant: Any) -> None:
        async def _close_if_session_is_orphaned() -> None:
            await asyncio.sleep(0.1)

            linked_participant_gone = (
                participant_identity is not None
                and participant_identity not in ctx.room.remote_participants
            )
            room_is_empty = not ctx.room.remote_participants

            if participant_identity is not None and participant.identity != participant_identity:
                if not room_is_empty:
                    return

            if linked_participant_gone or room_is_empty:
                _request_shutdown("participant_disconnected", participant)

        asyncio.create_task(_close_if_session_is_orphaned())


async def _run_live_probe_session(
    ctx: JobContext,
    database: PlacementDatabase,
    settings: Any,
    probe_id: str,
    session_config: dict[str, Any],
    participant_identity: str | None = None,
) -> None:
    expected_phrase = session_config.get("expectedPhrase")
    expected_phrase = expected_phrase if isinstance(expected_phrase, str) else None
    configured_voice = session_config.get("voiceName")
    selected_voice = _normalize_voice(
        configured_voice if isinstance(configured_voice, str) else None,
        settings.placement_agent_voice,
    )
    speech_locale = str(session_config.get("speechLocale") or "en-IN")
    vad = ctx.proc.userdata.get("vad") or silero.VAD.load()
    session = _build_voice_session(
        settings,
        selected_voice=selected_voice,
        speech_locale=speech_locale,
        phrase_list=[],
        vad=vad,
    )
    agent = TechStatusProbeAgent(expected_phrase)
    session_closed = asyncio.Event()
    loop = asyncio.get_running_loop()
    reply_finished = False
    reply_speech_id: str | None = None

    database.update_live_tech_status_probe_server(
        probe_id,
        status="connected",
        probe_meta={
            "mode": "live_room_probe",
            "voice": selected_voice,
            "expectedPhrase": expected_phrase,
        },
    )

    @session.on("user_state_changed")
    def _handle_user_state_changed(event: Any) -> None:
        old_state = getattr(event, "old_state", None)
        new_state = getattr(event, "new_state", None)
        created_at = _coerce_optional_float(getattr(event, "created_at", None))

        if new_state == "speaking":
            database.update_live_tech_status_probe_server(
                probe_id,
                status="measuring",
                server_user_turn_started_at=created_at,
            )
            return

        if old_state == "speaking" and new_state == "listening":
            database.update_live_tech_status_probe_server(
                probe_id,
                status="measuring",
                server_user_turn_ended_at=created_at,
            )

    @session.on("user_input_transcribed")
    def _handle_user_input_transcribed(event: Any) -> None:
        if not getattr(event, "is_final", False):
            return

        transcript = getattr(event, "transcript", None)
        transcript_value = transcript if isinstance(transcript, str) else None
        created_at = _coerce_optional_float(getattr(event, "created_at", None))
        database.update_live_tech_status_probe_server(
            probe_id,
            status="measuring",
            transcript_excerpt=transcript_value,
            server_transcript_final_at=created_at,
        )

    @session.on("speech_created")
    def _handle_speech_created(event: Any) -> None:
        nonlocal reply_speech_id
        if getattr(event, "source", None) != "generate_reply":
            return

        speech_handle = getattr(event, "speech_handle", None)
        if speech_handle is None or reply_speech_id:
            return

        reply_speech_id = getattr(speech_handle, "id", None)
        if not isinstance(reply_speech_id, str) or not reply_speech_id:
            reply_speech_id = None
            return

        database.update_live_tech_status_probe_server(
            probe_id,
            status="awaiting_client",
            speech_id=reply_speech_id,
            server_speech_created_at=_coerce_optional_float(
                getattr(event, "created_at", None)
            ),
        )

        def _handle_reply_done(_: Any) -> None:
            nonlocal reply_finished
            if reply_finished:
                return

            reply_finished = True
            database.update_live_tech_status_probe_server(
                probe_id,
                server_reply_completed_at=time.time(),
            )
            loop.create_task(session.aclose())

        speech_handle.add_done_callback(_handle_reply_done)

    @session.on("metrics_collected")
    def _handle_metrics_collected(event: Any) -> None:
        nonlocal reply_speech_id
        metric = getattr(event, "metrics", event)
        metric_type = getattr(metric, "type", None)
        speech_id = getattr(metric, "speech_id", None)

        if isinstance(speech_id, str) and speech_id.strip() and not reply_speech_id:
            reply_speech_id = speech_id

        metric_timestamp = _coerce_optional_float(getattr(metric, "timestamp", None))

        if metric_type == "eou_metrics":
            eou_delay = _coerce_optional_float(
                getattr(metric, "end_of_utterance_delay", None)
            )
            transcription_delay = _coerce_optional_float(
                getattr(metric, "transcription_delay", None)
            )
            turn_detection_delay = None
            if eou_delay is not None:
                turn_detection_delay = max(
                    eou_delay - (transcription_delay or 0),
                    0.0,
                )

            database.update_live_tech_status_probe_server(
                probe_id,
                speech_id=speech_id if isinstance(speech_id, str) else None,
                turn_detection_delay_seconds=turn_detection_delay,
                stt_transcription_delay_seconds=transcription_delay,
                server_user_turn_ended_at=metric_timestamp,
            )
            return

        if metric_type == "llm_metrics":
            database.update_live_tech_status_probe_server(
                probe_id,
                speech_id=speech_id if isinstance(speech_id, str) else None,
                llm_start_delay_seconds=_coerce_optional_float(
                    getattr(metric, "ttft", None)
                ),
            )
            return

        if metric_type == "tts_metrics":
            database.update_live_tech_status_probe_server(
                probe_id,
                speech_id=speech_id if isinstance(speech_id, str) else None,
                tts_first_byte_delay_seconds=_coerce_optional_float(
                    getattr(metric, "ttfb", None)
                ),
            )

    @session.on("close")
    def _handle_close(_: Any) -> None:
        session_closed.set()

    _wire_participant_disconnect_shutdown(
        ctx,
        session,
        session_label=probe_id,
        participant_identity=participant_identity,
    )

    await session.start(
        room=ctx.room,
        agent=agent,
    )
    await session_closed.wait()

    if not reply_finished:
        database.mark_live_tech_status_probe_abandoned(probe_id)


async def entrypoint(ctx: JobContext) -> None:
    settings = get_settings()
    settings.configure_livekit_openai_env()

    session_id: str | None = None
    score_run_id: str | None = None
    payload: dict[str, Any] | None = None
    database = PlacementDatabase(settings.database_dsn)
    search_client = AzureInterviewSearchClient()
    report_generator = InterviewReportGenerator(
        base_url=settings.azure_openai_base_url,
        resource_endpoint=settings.azure_resource_endpoint,
        api_key=settings.azure_openai_api_key,
        api_version=settings.openai_api_version,
        orchestration_deployment=settings.azure_openai_llm_deployment,
        primary_scoring_deployment=settings.azure_openai_primary_scoring_deployment,
        secondary_scoring_deployment=settings.azure_openai_secondary_scoring_deployment,
        prompt_version=settings.placement_agent_prompt_version,
        temperature=settings.placement_report_temperature,
    )

    await ctx.connect()
    logger.info("Connected to LiveKit room %s", ctx.room.name)

    turns: list[InterviewTurn] = []
    transcript_segments: list[TranscriptSegment] = []
    seen_item_ids: set[str] = set()

    try:
        payload = await _wait_for_session_payload(
            ctx,
            settings.placement_participant_wait_seconds,
        )
        session_config = payload.get("sessionConfig")
        if not isinstance(session_config, dict):
            raise ValueError("Missing sessionConfig in participant metadata.")

        session_id = str(session_config["sessionId"])
        session_type = payload.get("sessionType")
        if session_type == "tech_status_live_probe":
            await _run_live_probe_session(
                ctx,
                database,
                settings,
                session_id,
                session_config,
                payload.get("participantIdentity")
                if isinstance(payload.get("participantIdentity"), str)
                else None,
            )
            return

        session_context = database.fetch_session_context(session_id)
        voice_name = session_context.default_voice
        if isinstance(session_context.session_config, dict):
            config_voice = session_context.session_config.get("voiceName")
            if isinstance(config_voice, str) and config_voice.strip():
                voice_name = config_voice
        selected_voice = _normalize_voice(
            voice_name,
            settings.placement_agent_voice,
        )
        speech_locale = session_context.speech_locale or "en-IN"
        phrase_list = _build_phrase_list(session_context)

        logger.info(
            "Starting placement interview session %s for role %s with engine %s",
            session_id,
            session_context.role_code,
            session_context.engine_version or "azure_interview_v1",
        )

        vad = ctx.proc.userdata.get("vad") or silero.VAD.load()
        session = _build_voice_session(
            settings,
            selected_voice=selected_voice,
            speech_locale=speech_locale,
            phrase_list=phrase_list,
            vad=vad,
        )
        agent = PlacementInterviewAgent(
            session_context,
            intent_classifier=AzureInterviewIntentClassifier(),
            safety_client=AzureInterviewSafetyClient(),
            control_model_version=settings.placement_agent_control_model_version,
        )
        opening_message = build_opening_message(
            session_context,
            opening_question=agent.controller.current_question.prompt,
        )

        session_closed = asyncio.Event()
        loop = asyncio.get_running_loop()
        participant_identity = payload.get("participantIdentity")
        if not isinstance(participant_identity, str) or not participant_identity:
            participant_identity = None

        @session.on("conversation_item_added")
        def _handle_conversation_item(event: Any) -> None:
            item = getattr(event, "item", None)
            if item is None:
                return

            item_id = getattr(item, "id", None)
            if isinstance(item_id, str) and item_id in seen_item_ids:
                return
            if isinstance(item_id, str):
                seen_item_ids.add(item_id)

            role = getattr(item, "role", None)
            speaker = {
                "assistant": "agent",
                "user": "student",
                "system": "system",
            }.get(role)
            if speaker is None:
                return

            text = _extract_turn_text(item)
            if not text:
                return

            turn = InterviewTurn(
                speaker=speaker,
                turn_order=len(turns) + 1,
                text=text,
            )
            turns.append(turn)

            if speaker == "student":
                transcript_segments.extend(
                    agent.bind_pending_student_segments(turn.turn_order)
                )

        @session.on("speech_created")
        def _handle_speech_created(event: Any) -> None:
            speech_handle = getattr(event, "speech_handle", None)
            if speech_handle is None or not agent.should_close_after_reply:
                return

            def _close_after_reply(_: Any) -> None:
                loop.create_task(session.aclose())

            speech_handle.add_done_callback(_close_after_reply)

        @session.on("metrics_collected")
        def _handle_metrics_collected(event: Any) -> None:
            metric = getattr(event, "metrics", event)
            metric_type = getattr(metric, "type", None)
            speech_id = getattr(metric, "speech_id", None)

            if not isinstance(speech_id, str) or not speech_id.strip():
                return

            metric_timestamp = _coerce_optional_float(getattr(metric, "timestamp", None))

            if metric_type == "eou_metrics":
                database.upsert_interview_speech_metric(
                    session_id=session_context.session_id,
                    speech_id=speech_id,
                    livekit_endpointing_delay_seconds=_coerce_optional_float(
                        getattr(metric, "end_of_utterance_delay", None)
                    ),
                    stt_endpointing_delay_seconds=_coerce_optional_float(
                        getattr(metric, "transcription_delay", None)
                    ),
                    eou_recorded_at=metric_timestamp,
                )
                return

            if metric_type == "llm_metrics":
                database.upsert_interview_speech_metric(
                    session_id=session_context.session_id,
                    speech_id=speech_id,
                    llm_start_delay_seconds=_coerce_optional_float(
                        getattr(metric, "ttft", None)
                    ),
                    llm_recorded_at=metric_timestamp,
                )
                return

            if metric_type == "tts_metrics":
                database.upsert_interview_speech_metric(
                    session_id=session_context.session_id,
                    speech_id=speech_id,
                    tts_first_byte_delay_seconds=_coerce_optional_float(
                        getattr(metric, "ttfb", None)
                    ),
                    tts_recorded_at=metric_timestamp,
                )

        @session.on("close")
        def _handle_close(_: Any) -> None:
            session_closed.set()

        _wire_participant_disconnect_shutdown(
            ctx,
            session,
            session_label=session_context.session_id,
            participant_identity=participant_identity,
        )

        await session.start(
            room=ctx.room,
            agent=agent,
        )
        await session.say(
            opening_message,
            allow_interruptions=False,
        )
        await session_closed.wait()

        last_student_turn = next(
            (turn.turn_order for turn in reversed(turns) if turn.speaker == "student"),
            None,
        )
        transcript_segments.extend(agent.flush_unbound_segments(last_student_turn))

        database.mark_processing(session_context.session_id)
        retrieved_exemplar_ids = search_client.retrieve_exemplar_ids(
            session_context,
            turns,
        )
        score_run_id = database.create_score_run(
            session_context,
            primary_model=settings.azure_openai_primary_scoring_deployment,
            secondary_model=settings.azure_openai_secondary_scoring_deployment,
            prompt_version=settings.placement_agent_prompt_version,
            retrieved_exemplar_ids=retrieved_exemplar_ids,
        )

        try:
            report = report_generator.generate(
                session_context,
                turns,
                transcript_segments,
                agent.controller_state(),
                agent.safety_events(),
                retrieved_exemplar_ids,
            )
        except Exception as report_error:
            logger.exception(
                "Primary report generation failed for session %s",
                session_context.session_id,
            )
            report = report_generator.fallback(
                session_context,
                turns,
                transcript_segments,
                agent.controller_state(),
                agent.safety_events(),
                retrieved_exemplar_ids,
                str(report_error),
            )

        database.save_completed_interview(
            session_context,
            turns,
            transcript_segments,
            score_run_id,
            report,
        )
        logger.info("Completed placement session %s", session_context.session_id)

    except Exception as exc:
        logger.exception("Placement worker failed")
        if score_run_id:
            database.mark_score_run_failed(score_run_id, error_message=str(exc))
        if session_id:
            if payload and payload.get("sessionType") == "tech_status_live_probe":
                database.mark_live_tech_status_probe_failed(session_id, str(exc))
            else:
                database.mark_failed(session_id, str(exc))
        raise


def main() -> None:
    cli_args = set(sys.argv[1:])
    worker_options: dict[str, Any] = {
        "entrypoint_fnc": entrypoint,
        "prewarm_fnc": prewarm,
    }

    if "download-files" not in cli_args:
        settings = get_settings()
        settings.configure_livekit_openai_env()
        worker_options["num_idle_processes"] = settings.placement_agent_idle_processes

    agents.cli.run_app(agents.WorkerOptions(**worker_options))


if __name__ == "__main__":
    main()
