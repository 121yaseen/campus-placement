from __future__ import annotations

import asyncio
import json
import logging
import os
from typing import Any

from livekit import agents
from livekit.agents import AgentSession, JobContext, JobProcess
from livekit.plugins import openai, silero
from livekit.plugins.turn_detector.english import EnglishModel

from .agent import PlacementInterviewAgent, build_opening_message
from .config import get_settings
from .db import InterviewTurn, PlacementDatabase
from .reporting import InterviewReportGenerator

VALID_VOICES = {
    "alloy",
    "ash",
    "ballad",
    "cedar",
    "coral",
    "echo",
    "marin",
    "sage",
    "shimmer",
    "verse",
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
    candidate = (voice_name or default_voice).strip().lower()
    return candidate if candidate in VALID_VOICES else default_voice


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


async def entrypoint(ctx: JobContext) -> None:
    settings = get_settings()
    settings.configure_livekit_openai_env()

    session_id: str | None = None
    database = PlacementDatabase(settings.database_dsn)
    report_generator = InterviewReportGenerator(
        base_url=settings.azure_openai_base_url,
        resource_endpoint=settings.azure_resource_endpoint,
        api_key=settings.azure_openai_api_key,
        api_version=settings.openai_api_version,
        deployment=settings.azure_openai_llm_deployment,
        temperature=settings.placement_report_temperature,
    )

    await ctx.connect()
    logger.info("Connected to LiveKit room %s", ctx.room.name)

    turns: list[InterviewTurn] = []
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
        logger.info(
            "Starting placement interview session %s for role %s",
            session_id,
            session_context.role_code,
        )

        llm = openai.LLM.with_azure(
            azure_deployment=settings.azure_openai_llm_deployment,
            azure_endpoint=settings.azure_resource_endpoint,
            api_key=settings.azure_openai_api_key,
            api_version=settings.openai_api_version,
        )
        stt = openai.STT.with_azure(model=settings.azure_openai_stt_deployment)
        tts = openai.TTS.with_azure(
            model=settings.azure_openai_tts_deployment,
            voice=selected_voice,
        )
        vad = ctx.proc.userdata.get("vad") or silero.VAD.load()

        session = AgentSession(
            stt=stt,
            llm=llm,
            tts=tts,
            vad=vad,
            turn_detection=EnglishModel(),
        )
        agent = PlacementInterviewAgent(session_context)
        opening_message = build_opening_message(session_context)

        session_closed = asyncio.Event()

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

            turns.append(
                InterviewTurn(
                    speaker=speaker,
                    turn_order=len(turns) + 1,
                    text=text,
                )
            )

        @session.on("close")
        def _handle_close(_: Any) -> None:
            session_closed.set()

        await session.start(room=ctx.room, agent=agent)
        await session.say(
            opening_message,
            allow_interruptions=False,
        )
        await session_closed.wait()

        database.mark_processing(session_context.session_id)

        try:
            report = report_generator.generate(session_context, turns)
        except Exception as report_error:
            logger.exception(
                "Primary report generation failed for session %s",
                session_context.session_id,
            )
            report = report_generator.fallback(
                session_context,
                turns,
                str(report_error),
            )

        database.save_completed_interview(session_context, turns, report)
        logger.info("Completed placement session %s", session_context.session_id)

    except Exception as exc:
        logger.exception("Placement worker failed")
        if session_id:
            database.mark_failed(session_id, str(exc))
        raise


def main() -> None:
    settings = get_settings()
    settings.configure_livekit_openai_env()

    agents.cli.run_app(
        agents.WorkerOptions(
            entrypoint_fnc=entrypoint,
            prewarm_fnc=prewarm,
            num_idle_processes=settings.placement_agent_idle_processes,
        )
    )


if __name__ == "__main__":
    main()
