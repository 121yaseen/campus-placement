CREATE OR REPLACE FUNCTION placement.can_access_interview_score_run(target_score_run_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = placement, public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM placement.interview_score_runs score_runs
        WHERE score_runs.id = target_score_run_id
          AND placement.can_access_interview_session(score_runs.session_id)
    );
$$;

ALTER TABLE placement.interview_transcript_segments ENABLE ROW LEVEL SECURITY;
ALTER TABLE placement.interview_score_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE placement.interview_score_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE placement.interview_safety_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS interview_transcript_segments_service_all ON placement.interview_transcript_segments;
CREATE POLICY interview_transcript_segments_service_all
ON placement.interview_transcript_segments
FOR ALL
USING (placement.is_service_context())
WITH CHECK (placement.is_service_context());

DROP POLICY IF EXISTS interview_transcript_segments_select_access ON placement.interview_transcript_segments;
CREATE POLICY interview_transcript_segments_select_access
ON placement.interview_transcript_segments
FOR SELECT
USING (placement.can_access_interview_session(session_id));

DROP POLICY IF EXISTS interview_score_runs_service_all ON placement.interview_score_runs;
CREATE POLICY interview_score_runs_service_all
ON placement.interview_score_runs
FOR ALL
USING (placement.is_service_context())
WITH CHECK (placement.is_service_context());

DROP POLICY IF EXISTS interview_score_runs_select_access ON placement.interview_score_runs;
CREATE POLICY interview_score_runs_select_access
ON placement.interview_score_runs
FOR SELECT
USING (placement.can_access_interview_session(session_id));

DROP POLICY IF EXISTS interview_score_evidence_service_all ON placement.interview_score_evidence;
CREATE POLICY interview_score_evidence_service_all
ON placement.interview_score_evidence
FOR ALL
USING (placement.is_service_context())
WITH CHECK (placement.is_service_context());

DROP POLICY IF EXISTS interview_score_evidence_select_access ON placement.interview_score_evidence;
CREATE POLICY interview_score_evidence_select_access
ON placement.interview_score_evidence
FOR SELECT
USING (placement.can_access_interview_score_run(score_run_id));

DROP POLICY IF EXISTS interview_safety_events_service_all ON placement.interview_safety_events;
CREATE POLICY interview_safety_events_service_all
ON placement.interview_safety_events
FOR ALL
USING (placement.is_service_context())
WITH CHECK (placement.is_service_context());

DROP POLICY IF EXISTS interview_safety_events_select_access ON placement.interview_safety_events;
CREATE POLICY interview_safety_events_select_access
ON placement.interview_safety_events
FOR SELECT
USING (placement.can_access_interview_session(session_id));
