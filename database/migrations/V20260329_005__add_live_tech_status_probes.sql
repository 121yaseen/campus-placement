CREATE TABLE IF NOT EXISTS placement.tech_status_live_probes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    triggered_by_user_id uuid REFERENCES placement.users(id) ON DELETE SET NULL,
    room_name text NOT NULL UNIQUE,
    participant_identity text NOT NULL,
    status text NOT NULL DEFAULT 'created',
    expected_phrase text,
    speech_id text,
    transcript_excerpt text,
    turn_detection_delay_seconds numeric(10,4),
    stt_transcription_delay_seconds numeric(10,4),
    llm_start_delay_seconds numeric(10,4),
    tts_first_byte_delay_seconds numeric(10,4),
    server_total_delay_seconds numeric(10,4),
    client_turn_to_first_audio_seconds numeric(10,4),
    local_round_trip_time_seconds numeric(10,4),
    receiver_jitter_seconds numeric(10,4),
    receiver_packets_lost integer,
    receiver_concealed_samples integer,
    client_connected_at timestamptz,
    client_audio_enabled_at timestamptz,
    client_turn_started_at timestamptz,
    client_turn_ended_at timestamptz,
    client_first_agent_audio_at timestamptz,
    server_user_turn_started_at timestamptz,
    server_user_turn_ended_at timestamptz,
    server_transcript_final_at timestamptz,
    server_speech_created_at timestamptz,
    server_reply_completed_at timestamptz,
    completed_at timestamptz,
    probe_meta jsonb NOT NULL DEFAULT '{}'::jsonb,
    error_message text,
    created_at timestamptz NOT NULL DEFAULT NOW(),
    updated_at timestamptz NOT NULL DEFAULT NOW(),
    CONSTRAINT placement_tech_status_live_probes_status_check
        CHECK (
            status IN (
                'created',
                'connected',
                'measuring',
                'awaiting_client',
                'awaiting_server',
                'completed',
                'failed',
                'abandoned'
            )
        ),
    CONSTRAINT placement_tech_status_live_probes_turn_delay_check
        CHECK (turn_detection_delay_seconds IS NULL OR turn_detection_delay_seconds >= 0),
    CONSTRAINT placement_tech_status_live_probes_stt_delay_check
        CHECK (stt_transcription_delay_seconds IS NULL OR stt_transcription_delay_seconds >= 0),
    CONSTRAINT placement_tech_status_live_probes_llm_delay_check
        CHECK (llm_start_delay_seconds IS NULL OR llm_start_delay_seconds >= 0),
    CONSTRAINT placement_tech_status_live_probes_tts_delay_check
        CHECK (tts_first_byte_delay_seconds IS NULL OR tts_first_byte_delay_seconds >= 0),
    CONSTRAINT placement_tech_status_live_probes_server_total_check
        CHECK (server_total_delay_seconds IS NULL OR server_total_delay_seconds >= 0),
    CONSTRAINT placement_tech_status_live_probes_client_total_check
        CHECK (client_turn_to_first_audio_seconds IS NULL OR client_turn_to_first_audio_seconds >= 0),
    CONSTRAINT placement_tech_status_live_probes_rtt_check
        CHECK (local_round_trip_time_seconds IS NULL OR local_round_trip_time_seconds >= 0),
    CONSTRAINT placement_tech_status_live_probes_jitter_check
        CHECK (receiver_jitter_seconds IS NULL OR receiver_jitter_seconds >= 0),
    CONSTRAINT placement_tech_status_live_probes_packets_lost_check
        CHECK (receiver_packets_lost IS NULL OR receiver_packets_lost >= 0),
    CONSTRAINT placement_tech_status_live_probes_concealed_samples_check
        CHECK (receiver_concealed_samples IS NULL OR receiver_concealed_samples >= 0)
);

CREATE INDEX IF NOT EXISTS idx_placement_tech_status_live_probes_created_at
ON placement.tech_status_live_probes(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_placement_tech_status_live_probes_status_created_at
ON placement.tech_status_live_probes(status, created_at DESC);
