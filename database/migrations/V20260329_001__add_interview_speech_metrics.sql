CREATE TABLE IF NOT EXISTS placement.interview_speech_metrics (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id uuid NOT NULL REFERENCES placement.interview_sessions(id) ON DELETE CASCADE,
    speech_id text NOT NULL,
    livekit_endpointing_delay_seconds numeric(10,4),
    stt_endpointing_delay_seconds numeric(10,4),
    llm_start_delay_seconds numeric(10,4),
    tts_first_byte_delay_seconds numeric(10,4),
    eou_recorded_at timestamptz,
    llm_recorded_at timestamptz,
    tts_recorded_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT NOW(),
    updated_at timestamptz NOT NULL DEFAULT NOW(),
    UNIQUE (session_id, speech_id),
    CONSTRAINT placement_interview_speech_metrics_livekit_delay_check
        CHECK (livekit_endpointing_delay_seconds IS NULL OR livekit_endpointing_delay_seconds >= 0),
    CONSTRAINT placement_interview_speech_metrics_stt_delay_check
        CHECK (stt_endpointing_delay_seconds IS NULL OR stt_endpointing_delay_seconds >= 0),
    CONSTRAINT placement_interview_speech_metrics_llm_delay_check
        CHECK (llm_start_delay_seconds IS NULL OR llm_start_delay_seconds >= 0),
    CONSTRAINT placement_interview_speech_metrics_tts_delay_check
        CHECK (tts_first_byte_delay_seconds IS NULL OR tts_first_byte_delay_seconds >= 0)
);

CREATE INDEX IF NOT EXISTS idx_placement_interview_speech_metrics_session
ON placement.interview_speech_metrics(session_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_placement_interview_speech_metrics_recorded_at
ON placement.interview_speech_metrics(
    COALESCE(tts_recorded_at, llm_recorded_at, eou_recorded_at, updated_at, created_at) DESC
);
