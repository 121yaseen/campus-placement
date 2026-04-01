DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_type
        WHERE typnamespace = 'placement'::regnamespace
          AND typname = 'interview_scoring_status'
    ) THEN
        CREATE TYPE placement.interview_scoring_status AS ENUM (
            'pending',
            'processing',
            'completed',
            'failed'
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_type
        WHERE typnamespace = 'placement'::regnamespace
          AND typname = 'interview_review_status'
    ) THEN
        CREATE TYPE placement.interview_review_status AS ENUM (
            'pending',
            'clear',
            'needs_review',
            'partial_evidence'
        );
    END IF;
END $$;

ALTER TABLE placement.tenant_interview_role_settings
    ADD COLUMN IF NOT EXISTS engine_version text NOT NULL DEFAULT 'azure_interview_v1',
    ADD COLUMN IF NOT EXISTS speech_locale text NOT NULL DEFAULT 'en-IN';

UPDATE placement.tenant_interview_role_settings
SET default_voice = CASE
    WHEN default_voice IS NULL OR default_voice IN (
        'alloy',
        'ash',
        'ballad',
        'cedar',
        'coral',
        'echo',
        'marin',
        'sage',
        'shimmer',
        'verse'
    ) THEN 'en-IN-NeerjaNeural'
    ELSE default_voice
END;

ALTER TABLE placement.interview_sessions
    ADD COLUMN IF NOT EXISTS engine_version text,
    ADD COLUMN IF NOT EXISTS speech_locale text,
    ADD COLUMN IF NOT EXISTS runtime_version text,
    ADD COLUMN IF NOT EXISTS control_model_version text,
    ADD COLUMN IF NOT EXISTS scoring_status placement.interview_scoring_status,
    ADD COLUMN IF NOT EXISTS review_status placement.interview_review_status,
    ADD COLUMN IF NOT EXISTS review_reason text;

UPDATE placement.interview_sessions sessions
SET
    engine_version = COALESCE(sessions.engine_version, 'legacy_livekit_openai'),
    speech_locale = COALESCE(sessions.speech_locale, settings.speech_locale, 'en-IN'),
    runtime_version = COALESCE(sessions.runtime_version, sessions.engine_version, 'legacy_livekit_openai'),
    scoring_status = COALESCE(
        sessions.scoring_status,
        CASE sessions.analysis_status
            WHEN 'completed' THEN 'completed'::placement.interview_scoring_status
            WHEN 'failed' THEN 'failed'::placement.interview_scoring_status
            WHEN 'processing' THEN 'processing'::placement.interview_scoring_status
            ELSE 'pending'::placement.interview_scoring_status
        END
    ),
    review_status = COALESCE(
        sessions.review_status,
        CASE
            WHEN sessions.status = 'completed' THEN 'clear'::placement.interview_review_status
            ELSE 'pending'::placement.interview_review_status
        END
    )
FROM placement.tenant_interview_role_settings settings
WHERE settings.tenant_id = sessions.tenant_id
  AND settings.role_id = sessions.role_id;

UPDATE placement.interview_sessions
SET
    engine_version = COALESCE(engine_version, 'legacy_livekit_openai'),
    speech_locale = COALESCE(speech_locale, 'en-IN'),
    runtime_version = COALESCE(runtime_version, engine_version, 'legacy_livekit_openai'),
    scoring_status = COALESCE(scoring_status, 'pending'::placement.interview_scoring_status),
    review_status = COALESCE(review_status, 'pending'::placement.interview_review_status);

CREATE TABLE IF NOT EXISTS placement.interview_transcript_segments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id uuid NOT NULL REFERENCES placement.interview_sessions(id) ON DELETE CASCADE,
    turn_order integer NOT NULL,
    speaker placement.turn_speaker NOT NULL,
    segment_index integer NOT NULL,
    lexical_text text NOT NULL DEFAULT '',
    display_text text NOT NULL DEFAULT '',
    confidence numeric(5,4),
    is_low_confidence boolean NOT NULL DEFAULT false,
    start_offset_seconds numeric(10,3),
    end_offset_seconds numeric(10,3),
    words_json jsonb NOT NULL DEFAULT '[]'::jsonb,
    alternatives_json jsonb NOT NULL DEFAULT '[]'::jsonb,
    provider_result_id text,
    created_at timestamptz NOT NULL DEFAULT NOW(),
    UNIQUE (session_id, turn_order, segment_index)
);

CREATE TABLE IF NOT EXISTS placement.interview_score_runs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id uuid NOT NULL REFERENCES placement.interview_sessions(id) ON DELETE CASCADE,
    rubric_id uuid NOT NULL REFERENCES placement.interview_rubrics(id) ON DELETE RESTRICT,
    rubric_version integer,
    status placement.interview_scoring_status NOT NULL DEFAULT 'pending',
    primary_model text,
    secondary_model text,
    prompt_version text,
    retrieved_exemplar_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
    disagreement_score numeric(6,2),
    needs_review boolean NOT NULL DEFAULT false,
    score_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT NOW(),
    updated_at timestamptz NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS placement.interview_score_evidence (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    score_run_id uuid NOT NULL REFERENCES placement.interview_score_runs(id) ON DELETE CASCADE,
    criterion_key text NOT NULL,
    segment_id uuid REFERENCES placement.interview_transcript_segments(id) ON DELETE SET NULL,
    excerpt_text text NOT NULL,
    start_offset_seconds numeric(10,3),
    end_offset_seconds numeric(10,3),
    evidence_type text NOT NULL DEFAULT 'transcript_excerpt',
    created_at timestamptz NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS placement.interview_safety_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id uuid NOT NULL REFERENCES placement.interview_sessions(id) ON DELETE CASCADE,
    source text NOT NULL,
    category text NOT NULL,
    severity text NOT NULL,
    segment_id uuid REFERENCES placement.interview_transcript_segments(id) ON DELETE SET NULL,
    resolution_action text,
    event_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT NOW()
);

ALTER TABLE placement.interview_reports
    ADD COLUMN IF NOT EXISTS score_run_id uuid REFERENCES placement.interview_score_runs(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS review_status placement.interview_review_status,
    ADD COLUMN IF NOT EXISTS review_reason text,
    ADD COLUMN IF NOT EXISTS report_provenance jsonb NOT NULL DEFAULT '{}'::jsonb;

UPDATE placement.interview_reports
SET
    review_status = COALESCE(review_status, 'clear'::placement.interview_review_status),
    report_provenance = COALESCE(report_provenance, '{}'::jsonb);

CREATE INDEX IF NOT EXISTS idx_placement_interview_sessions_engine
ON placement.interview_sessions(engine_version, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_placement_interview_sessions_review
ON placement.interview_sessions(review_status, scoring_status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_placement_interview_transcript_segments_session
ON placement.interview_transcript_segments(session_id, turn_order, segment_index);

CREATE INDEX IF NOT EXISTS idx_placement_interview_score_runs_session
ON placement.interview_score_runs(session_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_placement_interview_score_runs_review
ON placement.interview_score_runs(needs_review, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_placement_interview_score_evidence_score_run
ON placement.interview_score_evidence(score_run_id, criterion_key);

CREATE INDEX IF NOT EXISTS idx_placement_interview_safety_events_session
ON placement.interview_safety_events(session_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_placement_interview_reports_score_run
ON placement.interview_reports(score_run_id);
