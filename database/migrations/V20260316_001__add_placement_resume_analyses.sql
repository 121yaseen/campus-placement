CREATE TABLE IF NOT EXISTS placement.resume_analyses (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES placement.tenants(id) ON DELETE CASCADE,
    student_user_id uuid NOT NULL REFERENCES placement.users(id) ON DELETE CASCADE,
    file_name text NOT NULL,
    file_type text NOT NULL CHECK (file_type IN ('pdf', 'docx')),
    overall_score integer NOT NULL CHECK (overall_score >= 0 AND overall_score <= 100),
    ats_score integer NOT NULL CHECK (ats_score >= 0 AND ats_score <= 100),
    has_jd boolean NOT NULL DEFAULT false,
    target_role text,
    result jsonb NOT NULL,
    created_at timestamptz NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_placement_resume_analyses_student
    ON placement.resume_analyses (tenant_id, student_user_id, created_at DESC);

ALTER TABLE placement.resume_analyses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS resume_analyses_service_all ON placement.resume_analyses;
CREATE POLICY resume_analyses_service_all
ON placement.resume_analyses
FOR ALL
USING (placement.is_service_context())
WITH CHECK (placement.is_service_context());

DROP POLICY IF EXISTS resume_analyses_select_access ON placement.resume_analyses;
CREATE POLICY resume_analyses_select_access
ON placement.resume_analyses
FOR SELECT
USING (placement.can_access_user(tenant_id, student_user_id));

DROP POLICY IF EXISTS resume_analyses_insert_access ON placement.resume_analyses;
CREATE POLICY resume_analyses_insert_access
ON placement.resume_analyses
FOR INSERT
WITH CHECK (placement.can_access_user(tenant_id, student_user_id));
