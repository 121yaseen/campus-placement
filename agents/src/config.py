from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path

from dotenv import load_dotenv
from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

ENV_PATH = Path(__file__).resolve().parents[1] / ".env"
load_dotenv(ENV_PATH, override=False)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(extra="ignore")

    database_url: str | None = Field(default=None, validation_alias="DATABASE_URL")
    supabase_connection_string: str | None = Field(
        default=None,
        validation_alias="SUPABASE_CONNECTION_STRING",
    )

    livekit_url: str = Field(validation_alias="LIVEKIT_URL")
    livekit_api_key: str = Field(validation_alias="LIVEKIT_API_KEY")
    livekit_api_secret: str = Field(validation_alias="LIVEKIT_API_SECRET")

    azure_openai_endpoint: str = Field(validation_alias="AZURE_OPENAI_ENDPOINT")
    azure_openai_api_key: str = Field(validation_alias="AZURE_OPENAI_API_KEY")
    azure_speech_key: str = Field(validation_alias="AZURE_SPEECH_KEY")
    azure_speech_region: str = Field(validation_alias="AZURE_SPEECH_REGION")
    openai_api_version: str = Field(
        default="2024-10-01-preview",
        validation_alias="OPENAI_API_VERSION",
    )

    azure_openai_llm_deployment: str = Field(
        validation_alias="AZURE_OPENAI_LLM_DEPLOYMENT",
    )
    azure_openai_primary_scoring_deployment: str = Field(
        default="gpt-4.1-mini",
        validation_alias="AZURE_OPENAI_PRIMARY_SCORING_DEPLOYMENT",
    )
    azure_openai_secondary_scoring_deployment: str = Field(
        default="gpt-4.1",
        validation_alias="AZURE_OPENAI_SECONDARY_SCORING_DEPLOYMENT",
    )

    placement_agent_voice: str = Field(
        default="en-IN-NeerjaNeural",
        validation_alias="PLACEMENT_AGENT_VOICE",
    )
    placement_agent_prompt_version: str = Field(
        default="azure_interview_v2",
        validation_alias="PLACEMENT_AGENT_PROMPT_VERSION",
    )
    placement_agent_control_model_version: str = Field(
        default="heuristic_controller_v1",
        validation_alias="PLACEMENT_AGENT_CONTROL_MODEL_VERSION",
    )
    placement_agent_idle_processes: int = Field(
        default=1,
        validation_alias="PLACEMENT_AGENT_IDLE_PROCESSES",
    )
    placement_agent_log_level: str = Field(
        default="INFO",
        validation_alias="PLACEMENT_AGENT_LOG_LEVEL",
    )
    placement_participant_wait_seconds: int = Field(
        default=20,
        validation_alias="PLACEMENT_PARTICIPANT_WAIT_SECONDS",
    )
    placement_report_temperature: float = Field(
        default=0.2,
        validation_alias="PLACEMENT_REPORT_TEMPERATURE",
    )
    placement_stt_segmentation_silence_timeout_ms: int = Field(
        default=650,
        validation_alias="PLACEMENT_STT_SEGMENTATION_SILENCE_TIMEOUT_MS",
    )
    placement_tts_prosody_rate: float = Field(
        default=1.08,
        validation_alias="PLACEMENT_TTS_PROSODY_RATE",
    )
    placement_endpointing_min_delay: float = Field(
        default=0.35,
        validation_alias="PLACEMENT_ENDPOINTING_MIN_DELAY",
    )
    placement_endpointing_max_delay: float = Field(
        default=1.8,
        validation_alias="PLACEMENT_ENDPOINTING_MAX_DELAY",
    )
    placement_interruption_min_duration: float = Field(
        default=0.6,
        validation_alias="PLACEMENT_INTERRUPTION_MIN_DURATION",
    )
    placement_interruption_min_words: int = Field(
        default=1,
        validation_alias="PLACEMENT_INTERRUPTION_MIN_WORDS",
    )
    placement_false_interruption_timeout: float = Field(
        default=1.0,
        validation_alias="PLACEMENT_FALSE_INTERRUPTION_TIMEOUT",
    )
    placement_min_consecutive_speech_delay: float = Field(
        default=0.05,
        validation_alias="PLACEMENT_MIN_CONSECUTIVE_SPEECH_DELAY",
    )
    placement_preemptive_generation: bool = Field(
        default=False,
        validation_alias="PLACEMENT_PREEMPTIVE_GENERATION",
    )

    @model_validator(mode="after")
    def validate_database(self) -> "Settings":
        if not self.database_url and not self.supabase_connection_string:
            raise ValueError(
                "DATABASE_URL or SUPABASE_CONNECTION_STRING must be provided.",
            )
        return self

    @property
    def database_dsn(self) -> str:
        return self.database_url or self.supabase_connection_string or ""

    @property
    def azure_resource_endpoint(self) -> str:
        endpoint = self.azure_openai_endpoint.rstrip("/")
        if endpoint.endswith("/openai/v1"):
            return endpoint[: -len("/openai/v1")]
        return endpoint

    @property
    def azure_openai_base_url(self) -> str:
        endpoint = self.azure_openai_endpoint.rstrip("/")
        return f"{endpoint}/" if not endpoint.endswith("/") else endpoint

    def configure_livekit_openai_env(self) -> None:
        # LiveKit's Azure helpers expect the resource endpoint shape.
        os.environ["AZURE_OPENAI_ENDPOINT"] = self.azure_resource_endpoint
        os.environ["AZURE_OPENAI_API_KEY"] = self.azure_openai_api_key
        os.environ["OPENAI_API_VERSION"] = self.openai_api_version


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
