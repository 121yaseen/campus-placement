CREATE OR REPLACE FUNCTION placement.current_request_claims()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
    claims_text text;
BEGIN
    claims_text := current_setting('request.jwt.claims', true);
    IF claims_text IS NULL OR claims_text = '' THEN
        RETURN '{}'::jsonb;
    END IF;

    RETURN claims_text::jsonb;
EXCEPTION
    WHEN others THEN
        RETURN '{}'::jsonb;
END;
$$;

CREATE OR REPLACE FUNCTION placement.current_request_role()
RETURNS text
LANGUAGE sql
STABLE
AS $$
    SELECT COALESCE(
        NULLIF(current_setting('placement.role', true), ''),
        NULLIF(placement.current_request_claims() ->> 'role', ''),
        NULLIF(placement.current_request_claims() -> 'app_metadata' ->> 'placement_role', ''),
        current_user::text
    );
$$;

CREATE OR REPLACE FUNCTION placement.current_user_id()
RETURNS uuid
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
    raw_value text;
BEGIN
    raw_value := COALESCE(
        NULLIF(current_setting('placement.user_id', true), ''),
        NULLIF(placement.current_request_claims() ->> 'sub', '')
    );

    IF raw_value IS NULL THEN
        RETURN NULL;
    END IF;

    RETURN raw_value::uuid;
EXCEPTION
    WHEN others THEN
        RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION placement.current_tenant_id()
RETURNS uuid
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
    raw_value text;
BEGIN
    raw_value := COALESCE(
        NULLIF(current_setting('placement.tenant_id', true), ''),
        NULLIF(placement.current_request_claims() ->> 'placement_tenant_id', ''),
        NULLIF(placement.current_request_claims() -> 'app_metadata' ->> 'placement_tenant_id', '')
    );

    IF raw_value IS NULL THEN
        RETURN NULL;
    END IF;

    RETURN raw_value::uuid;
EXCEPTION
    WHEN others THEN
        RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION placement.is_platform_admin_claim()
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
    SELECT COALESCE(
        NULLIF(current_setting('placement.is_platform_admin', true), '')::boolean,
        NULLIF(placement.current_request_claims() ->> 'placement_is_platform_admin', '')::boolean,
        NULLIF(placement.current_request_claims() -> 'app_metadata' ->> 'placement_is_platform_admin', '')::boolean,
        false
    );
$$;

CREATE OR REPLACE FUNCTION placement.is_service_context()
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
    SELECT placement.current_request_role() = 'service_role'
        OR current_user IN ('postgres', 'service_role', 'supabase_admin');
$$;

CREATE OR REPLACE FUNCTION placement.has_tenant_access(target_tenant_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = placement, public
AS $$
    SELECT
        placement.is_service_context()
        OR placement.is_platform_admin_claim()
        OR EXISTS (
            SELECT 1
            FROM placement.tenant_memberships memberships
            WHERE memberships.tenant_id = target_tenant_id
              AND memberships.user_id = placement.current_user_id()
              AND memberships.status = 'active'
        );
$$;

CREATE OR REPLACE FUNCTION placement.has_college_admin_access(target_tenant_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = placement, public
AS $$
    SELECT
        placement.is_service_context()
        OR placement.is_platform_admin_claim()
        OR EXISTS (
            SELECT 1
            FROM placement.tenant_memberships memberships
            WHERE memberships.tenant_id = target_tenant_id
              AND memberships.user_id = placement.current_user_id()
              AND memberships.status = 'active'
              AND memberships.role = 'college_admin'
        );
$$;

CREATE OR REPLACE FUNCTION placement.can_access_user(target_tenant_id uuid, target_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = placement, public
AS $$
    SELECT
        placement.has_college_admin_access(target_tenant_id)
        OR (
            placement.has_tenant_access(target_tenant_id)
            AND placement.current_user_id() = target_user_id
        );
$$;

CREATE OR REPLACE FUNCTION placement.can_access_assignment(
    target_tenant_id uuid,
    target_department_id uuid,
    target_batch_id uuid,
    target_student_user_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = placement, public
AS $$
    SELECT
        placement.has_college_admin_access(target_tenant_id)
        OR target_student_user_id = placement.current_user_id()
        OR EXISTS (
            SELECT 1
            FROM placement.student_profiles profiles
            WHERE profiles.tenant_id = target_tenant_id
              AND profiles.user_id = placement.current_user_id()
              AND (
                    (target_student_user_id IS NULL AND target_department_id IS NULL AND target_batch_id IS NULL)
                 OR (target_student_user_id IS NULL AND target_batch_id IS NOT NULL AND profiles.batch_id = target_batch_id)
                 OR (target_student_user_id IS NULL AND target_batch_id IS NULL AND target_department_id IS NOT NULL AND profiles.department_id = target_department_id)
              )
        );
$$;

CREATE OR REPLACE FUNCTION placement.can_access_test(target_test_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = placement, public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM placement.aptitude_tests tests
        WHERE tests.id = target_test_id
          AND (
                tests.scope = 'built_in'
             OR placement.has_tenant_access(tests.tenant_id)
          )
    );
$$;

CREATE OR REPLACE FUNCTION placement.can_access_attempt(target_attempt_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = placement, public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM placement.aptitude_attempts attempts
        WHERE attempts.id = target_attempt_id
          AND placement.can_access_user(attempts.tenant_id, attempts.student_user_id)
    );
$$;

CREATE OR REPLACE FUNCTION placement.can_access_interview_session(target_session_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = placement, public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM placement.interview_sessions sessions
        WHERE sessions.id = target_session_id
          AND placement.can_access_user(sessions.tenant_id, sessions.student_user_id)
    );
$$;

DO $$
DECLARE
    table_name text;
BEGIN
    FOREACH table_name IN ARRAY ARRAY[
        'users',
        'user_auth_identities',
        'platform_admins',
        'tenants',
        'departments',
        'batches',
        'tenant_memberships',
        'student_profiles',
        'invites',
        'import_batches',
        'question_banks',
        'questions',
        'aptitude_tests',
        'aptitude_test_questions',
        'aptitude_test_assignments',
        'aptitude_attempts',
        'aptitude_attempt_answers',
        'interview_roles',
        'interview_rubrics',
        'tenant_interview_role_settings',
        'interview_sessions',
        'interview_turns',
        'interview_reports',
        'readiness_snapshots',
        'usage_events'
    ]
    LOOP
        EXECUTE format('ALTER TABLE placement.%I ENABLE ROW LEVEL SECURITY', table_name);
        EXECUTE format('DROP POLICY IF EXISTS %I_service_all ON placement.%I', table_name, table_name);
        EXECUTE format(
            'CREATE POLICY %I_service_all ON placement.%I FOR ALL USING (placement.is_service_context()) WITH CHECK (placement.is_service_context())',
            table_name,
            table_name
        );
    END LOOP;
END $$;

DROP POLICY IF EXISTS tenants_select_access ON placement.tenants;
CREATE POLICY tenants_select_access
ON placement.tenants
FOR SELECT
USING (placement.has_tenant_access(id));

DROP POLICY IF EXISTS departments_select_access ON placement.departments;
CREATE POLICY departments_select_access
ON placement.departments
FOR SELECT
USING (placement.has_tenant_access(tenant_id));

DROP POLICY IF EXISTS batches_select_access ON placement.batches;
CREATE POLICY batches_select_access
ON placement.batches
FOR SELECT
USING (placement.has_tenant_access(tenant_id));

DROP POLICY IF EXISTS memberships_select_access ON placement.tenant_memberships;
CREATE POLICY memberships_select_access
ON placement.tenant_memberships
FOR SELECT
USING (placement.can_access_user(tenant_id, user_id));

DROP POLICY IF EXISTS student_profiles_select_access ON placement.student_profiles;
CREATE POLICY student_profiles_select_access
ON placement.student_profiles
FOR SELECT
USING (placement.can_access_user(tenant_id, user_id));

DROP POLICY IF EXISTS invites_select_access ON placement.invites;
CREATE POLICY invites_select_access
ON placement.invites
FOR SELECT
USING (placement.has_college_admin_access(tenant_id));

DROP POLICY IF EXISTS import_batches_select_access ON placement.import_batches;
CREATE POLICY import_batches_select_access
ON placement.import_batches
FOR SELECT
USING (
    tenant_id IS NULL
    OR placement.has_college_admin_access(tenant_id)
);

DROP POLICY IF EXISTS question_banks_select_access ON placement.question_banks;
CREATE POLICY question_banks_select_access
ON placement.question_banks
FOR SELECT
USING (
    scope = 'built_in'
    OR placement.has_tenant_access(tenant_id)
);

DROP POLICY IF EXISTS questions_select_access ON placement.questions;
CREATE POLICY questions_select_access
ON placement.questions
FOR SELECT
USING (
    scope = 'built_in'
    OR placement.has_tenant_access(tenant_id)
);

DROP POLICY IF EXISTS aptitude_tests_select_access ON placement.aptitude_tests;
CREATE POLICY aptitude_tests_select_access
ON placement.aptitude_tests
FOR SELECT
USING (
    scope = 'built_in'
    OR placement.has_tenant_access(tenant_id)
);

DROP POLICY IF EXISTS aptitude_test_questions_select_access ON placement.aptitude_test_questions;
CREATE POLICY aptitude_test_questions_select_access
ON placement.aptitude_test_questions
FOR SELECT
USING (placement.can_access_test(test_id));

DROP POLICY IF EXISTS aptitude_assignments_select_access ON placement.aptitude_test_assignments;
CREATE POLICY aptitude_assignments_select_access
ON placement.aptitude_test_assignments
FOR SELECT
USING (
    placement.can_access_assignment(
        tenant_id,
        department_id,
        batch_id,
        student_user_id
    )
);

DROP POLICY IF EXISTS aptitude_attempts_select_access ON placement.aptitude_attempts;
CREATE POLICY aptitude_attempts_select_access
ON placement.aptitude_attempts
FOR SELECT
USING (placement.can_access_user(tenant_id, student_user_id));

DROP POLICY IF EXISTS aptitude_attempt_answers_select_access ON placement.aptitude_attempt_answers;
CREATE POLICY aptitude_attempt_answers_select_access
ON placement.aptitude_attempt_answers
FOR SELECT
USING (placement.can_access_attempt(attempt_id));

DROP POLICY IF EXISTS interview_roles_select_access ON placement.interview_roles;
CREATE POLICY interview_roles_select_access
ON placement.interview_roles
FOR SELECT
USING (true);

DROP POLICY IF EXISTS interview_rubrics_select_access ON placement.interview_rubrics;
CREATE POLICY interview_rubrics_select_access
ON placement.interview_rubrics
FOR SELECT
USING (true);

DROP POLICY IF EXISTS tenant_interview_role_settings_select_access ON placement.tenant_interview_role_settings;
CREATE POLICY tenant_interview_role_settings_select_access
ON placement.tenant_interview_role_settings
FOR SELECT
USING (placement.has_tenant_access(tenant_id));

DROP POLICY IF EXISTS interview_sessions_select_access ON placement.interview_sessions;
CREATE POLICY interview_sessions_select_access
ON placement.interview_sessions
FOR SELECT
USING (placement.can_access_user(tenant_id, student_user_id));

DROP POLICY IF EXISTS interview_turns_select_access ON placement.interview_turns;
CREATE POLICY interview_turns_select_access
ON placement.interview_turns
FOR SELECT
USING (placement.can_access_interview_session(session_id));

DROP POLICY IF EXISTS interview_reports_select_access ON placement.interview_reports;
CREATE POLICY interview_reports_select_access
ON placement.interview_reports
FOR SELECT
USING (placement.can_access_user(tenant_id, student_user_id));

DROP POLICY IF EXISTS readiness_snapshots_select_access ON placement.readiness_snapshots;
CREATE POLICY readiness_snapshots_select_access
ON placement.readiness_snapshots
FOR SELECT
USING (placement.can_access_user(tenant_id, student_user_id));

DROP POLICY IF EXISTS usage_events_select_access ON placement.usage_events;
CREATE POLICY usage_events_select_access
ON placement.usage_events
FOR SELECT
USING (
    tenant_id IS NULL
    OR placement.has_college_admin_access(tenant_id)
    OR (
        placement.has_tenant_access(tenant_id)
        AND user_id = placement.current_user_id()
    )
);
