from __future__ import annotations

import argparse
import contextlib
import json
import struct
import sys
import time
import wave
from pathlib import Path
from typing import Any

import httpx
from openai import NotFoundError, OpenAI

AGENTS_ROOT = Path(__file__).resolve().parents[1]
if str(AGENTS_ROOT) not in sys.path:
    sys.path.insert(0, str(AGENTS_ROOT))

from src.config import get_settings

DEFAULT_SAMPLE_LABEL = "harvard.wav"
DEFAULT_VOICE = "coral"
VOICE_ACTIVITY_THRESHOLD = 500
FRAME_WINDOW = 1024
HARVARD_FALLBACK_TRANSCRIPT = (
    "The stale smell of old beer lingers. It takes heat to bring out the odor. "
    "A cold dip restores health and zest. A salt pickle tastes fine with ham. "
    "Tacos al pastor are my favorite. The hogs were fed chopped corn and garbage. "
    "Four hours of steady work faced us. Large size in stockings is hard to sell."
)


def _audio_duration_seconds(audio_path: Path) -> float:
    with contextlib.closing(wave.open(str(audio_path), "rb")) as wav_file:
        frame_rate = wav_file.getframerate()
        frame_count = wav_file.getnframes()
        if frame_rate <= 0:
            return 0.0
        return frame_count / frame_rate


def _trailing_silence_seconds(audio_path: Path) -> float:
    with contextlib.closing(wave.open(str(audio_path), "rb")) as wav_file:
        sample_width = wav_file.getsampwidth()
        if sample_width != 2:
            raise ValueError("Probe audio must be 16-bit PCM WAV.")

        channels = wav_file.getnchannels()
        frame_rate = wav_file.getframerate()
        total_frames = wav_file.getnframes()
        last_voiced_frame = 0
        frames_read = 0

        while True:
            raw_frames = wav_file.readframes(FRAME_WINDOW)
            if not raw_frames:
                break

            frame_count = len(raw_frames) // (sample_width * channels)
            if frame_count <= 0:
                break

            samples = struct.unpack("<" + ("h" * frame_count * channels), raw_frames)
            peak = max(abs(sample) for sample in samples) if samples else 0
            if peak >= VOICE_ACTIVITY_THRESHOLD:
                last_voiced_frame = frames_read + frame_count

            frames_read += frame_count

        if frame_rate <= 0 or total_frames <= 0:
            return 0.0

        trailing_frames = max(total_frames - last_voiced_frame, 0)
        return trailing_frames / frame_rate


def _extract_text(value: Any) -> str:
    if isinstance(value, str):
        return value.strip()

    text = getattr(value, "text", None)
    if isinstance(text, str):
        return text.strip()

    output_text = getattr(value, "output_text", None)
    if isinstance(output_text, str):
        return output_text.strip()

    return ""


def _create_azure_transcription(
    *,
    audio_path: Path,
    endpoint: str,
    api_key: str,
    api_version: str,
    deployment_name: str,
) -> str:
    resource_endpoint = endpoint.rstrip("/")
    if resource_endpoint.endswith("/openai/v1"):
        resource_endpoint = resource_endpoint[: -len("/openai/v1")]

    url = (
        f"{resource_endpoint}/openai/deployments/"
        f"{deployment_name}/audio/transcriptions"
    )

    with audio_path.open("rb") as audio_file:
        response = httpx.post(
            url,
            params={"api-version": api_version},
            headers={"api-key": api_key},
            files={"file": (audio_path.name, audio_file, "audio/wav")},
            data={
                "model": deployment_name,
                "response_format": "text",
            },
            timeout=60.0,
        )

    if response.status_code == 404:
        raise NotFoundError(
            "Azure transcription deployment was not found.",
            response=response,
            body=response.text,
        )

    response.raise_for_status()
    return response.text.strip()


def run_probe(audio_path: Path, sample_label: str) -> dict[str, Any]:
    settings = get_settings()
    client = OpenAI(
        api_key=settings.azure_openai_api_key,
        base_url=settings.azure_openai_base_url,
    )
    stt_model = settings.azure_openai_stt_deployment
    llm_model = settings.azure_openai_llm_deployment
    tts_model = settings.azure_openai_tts_deployment

    audio_duration_seconds = _audio_duration_seconds(audio_path)
    livekit_endpointing_delay_seconds = _trailing_silence_seconds(audio_path)
    warnings: list[str] = []

    stt_endpointing_delay_seconds: float | None = None
    transcript = ""
    try:
        stt_started_at = time.perf_counter()
        transcription = _create_azure_transcription(
            audio_path=audio_path,
            endpoint=settings.azure_openai_endpoint,
            api_key=settings.azure_openai_api_key,
            api_version=settings.openai_api_version,
            deployment_name=stt_model,
        )
        stt_endpointing_delay_seconds = time.perf_counter() - stt_started_at
        transcript = _extract_text(transcription)
        if not transcript:
            raise ValueError("Probe transcription returned empty text.")
    except NotFoundError as error:
        if audio_path.name.lower() != DEFAULT_SAMPLE_LABEL:
            raise

        transcript = HARVARD_FALLBACK_TRANSCRIPT
        warnings.append(
            "STT deployment is missing for this Azure resource, so the probe used a built-in transcript "
            "fallback for harvard.wav and left the STT stage unmeasured."
        )
    if not transcript:
        raise ValueError("Probe transcription returned empty text.")

    llm_prompt = (
        "Respond with one concise sentence that summarizes the candidate's spoken message. "
        "Do not use bullets."
    )

    llm_started_at = time.perf_counter()
    llm_start_delay_seconds: float | None = None
    llm_text = ""
    with client.responses.stream(
        model=llm_model,
        instructions=llm_prompt,
        input=transcript,
        max_output_tokens=80,
    ) as stream:
        for event in stream:
            event_type = getattr(event, "type", "")
            if event_type == "response.output_text.delta" and getattr(event, "delta", ""):
                if llm_start_delay_seconds is None:
                    llm_start_delay_seconds = time.perf_counter() - llm_started_at

        final_response = stream.get_final_response()
        llm_text = _extract_text(final_response)

    if llm_start_delay_seconds is None:
        llm_start_delay_seconds = time.perf_counter() - llm_started_at

    tts_input = llm_text or transcript[:240]
    tts_started_at = time.perf_counter()
    tts_first_byte_delay_seconds: float | None = None
    with client.audio.speech.with_streaming_response.create(
        model=tts_model,
        voice=DEFAULT_VOICE,
        input=tts_input,
        response_format="wav",
    ) as response:
        for chunk in response.iter_bytes():
            if chunk:
                tts_first_byte_delay_seconds = time.perf_counter() - tts_started_at
                break

    if tts_first_byte_delay_seconds is None:
        tts_first_byte_delay_seconds = time.perf_counter() - tts_started_at

    total_delay_seconds = None
    if stt_endpointing_delay_seconds is not None:
        total_delay_seconds = (
            livekit_endpointing_delay_seconds
            + stt_endpointing_delay_seconds
            + llm_start_delay_seconds
            + tts_first_byte_delay_seconds
        )

    return {
        "sample_label": sample_label,
        "sample_audio_path": str(audio_path),
        "sample_audio_duration_seconds": audio_duration_seconds,
        "livekit_endpointing_delay_seconds": livekit_endpointing_delay_seconds,
        "stt_endpointing_delay_seconds": stt_endpointing_delay_seconds,
        "llm_start_delay_seconds": llm_start_delay_seconds,
        "tts_first_byte_delay_seconds": tts_first_byte_delay_seconds,
        "total_delay_seconds": total_delay_seconds,
        "transcript_excerpt": transcript[:400],
        "probe_meta": {
            "measurementMode": "synthetic_sample_probe",
            "livekitEndpointingMode": "trailing_silence_proxy",
            "voice": DEFAULT_VOICE,
            "warnings": warnings,
            "requestedModels": {
                "stt": settings.azure_openai_stt_deployment,
                "llm": settings.azure_openai_llm_deployment,
                "tts": settings.azure_openai_tts_deployment,
            },
            "resolvedModels": {
                "stt": stt_model,
                "llm": llm_model,
                "tts": tts_model,
            },
            "llmResponseExcerpt": tts_input[:240],
        },
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Run a synthetic tech status probe.")
    parser.add_argument("--audio", required=True, help="Absolute path to the probe WAV file.")
    parser.add_argument("--label", default=DEFAULT_SAMPLE_LABEL, help="Human label for the probe sample.")
    args = parser.parse_args()

    audio_path = Path(args.audio).expanduser().resolve()
    if not audio_path.exists():
        raise FileNotFoundError(f"Probe audio file not found: {audio_path}")

    result = run_probe(audio_path=audio_path, sample_label=args.label)
    print(json.dumps(result))


if __name__ == "__main__":
    main()
