ALTER TABLE placement.interview_speech_metrics ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS interview_speech_metrics_service_all ON placement.interview_speech_metrics;
CREATE POLICY interview_speech_metrics_service_all
ON placement.interview_speech_metrics
FOR ALL
USING (placement.is_service_context())
WITH CHECK (placement.is_service_context());

DROP POLICY IF EXISTS interview_speech_metrics_select_access ON placement.interview_speech_metrics;
CREATE POLICY interview_speech_metrics_select_access
ON placement.interview_speech_metrics
FOR SELECT
USING (placement.can_access_interview_session(session_id));
