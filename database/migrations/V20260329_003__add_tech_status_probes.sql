CREATE TABLE IF NOT EXISTS placement.tech_status_probes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    triggered_by_user_id uuid REFERENCES placement.users(id) ON DELETE SET NULL,
    status text NOT NULL DEFAULT 'completed',
    sample_label text NOT NULL,
    sample_audio_path text NOT NULL,
    sample_audio_duration_seconds numeric(10,4),
    livekit_endpointing_delay_seconds numeric(10,4),
    stt_endpointing_delay_seconds numeric(10,4),
    llm_start_delay_seconds numeric(10,4),
    tts_first_byte_delay_seconds numeric(10,4),
    total_delay_seconds numeric(10,4),
    transcript_excerpt text,
    probe_meta jsonb NOT NULL DEFAULT '{}'::jsonb,
    error_message text,
    created_at timestamptz NOT NULL DEFAULT NOW(),
    CONSTRAINT placement_tech_status_probes_status_check
        CHECK (status IN ('completed', 'failed')),
    CONSTRAINT placement_tech_status_probes_livekit_delay_check
        CHECK (livekit_endpointing_delay_seconds IS NULL OR livekit_endpointing_delay_seconds >= 0),
    CONSTRAINT placement_tech_status_probes_stt_delay_check
        CHECK (stt_endpointing_delay_seconds IS NULL OR stt_endpointing_delay_seconds >= 0),
    CONSTRAINT placement_tech_status_probes_llm_delay_check
        CHECK (llm_start_delay_seconds IS NULL OR llm_start_delay_seconds >= 0),
    CONSTRAINT placement_tech_status_probes_tts_delay_check
        CHECK (tts_first_byte_delay_seconds IS NULL OR tts_first_byte_delay_seconds >= 0),
    CONSTRAINT placement_tech_status_probes_total_delay_check
        CHECK (total_delay_seconds IS NULL OR total_delay_seconds >= 0)
);

CREATE INDEX IF NOT EXISTS idx_placement_tech_status_probes_created_at
ON placement.tech_status_probes(created_at DESC);
