CREATE SCHEMA IF NOT EXISTS placement;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typnamespace = 'placement'::regnamespace AND typname = 'tenant_status') THEN
        CREATE TYPE placement.tenant_status AS ENUM ('active', 'inactive', 'archived');
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typnamespace = 'placement'::regnamespace AND typname = 'tenant_role') THEN
        CREATE TYPE placement.tenant_role AS ENUM ('college_admin', 'student');
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typnamespace = 'placement'::regnamespace AND typname = 'membership_status') THEN
        CREATE TYPE placement.membership_status AS ENUM ('invited', 'active', 'suspended');
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typnamespace = 'placement'::regnamespace AND typname = 'invite_status') THEN
        CREATE TYPE placement.invite_status AS ENUM ('pending', 'accepted', 'expired', 'revoked');
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typnamespace = 'placement'::regnamespace AND typname = 'invite_source') THEN
        CREATE TYPE placement.invite_source AS ENUM ('manual', 'csv_import');
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typnamespace = 'placement'::regnamespace AND typname = 'bank_scope') THEN
        CREATE TYPE placement.bank_scope AS ENUM ('built_in', 'tenant');
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typnamespace = 'placement'::regnamespace AND typname = 'question_type') THEN
        CREATE TYPE placement.question_type AS ENUM ('mcq_single');
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typnamespace = 'placement'::regnamespace AND typname = 'question_difficulty') THEN
        CREATE TYPE placement.question_difficulty AS ENUM ('easy', 'medium', 'hard');
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typnamespace = 'placement'::regnamespace AND typname = 'assignment_scope') THEN
        CREATE TYPE placement.assignment_scope AS ENUM ('tenant', 'department', 'batch', 'student');
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typnamespace = 'placement'::regnamespace AND typname = 'attempt_status') THEN
        CREATE TYPE placement.attempt_status AS ENUM ('in_progress', 'submitted', 'expired');
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typnamespace = 'placement'::regnamespace AND typname = 'interview_status') THEN
        CREATE TYPE placement.interview_status AS ENUM ('scheduled', 'live', 'processing', 'completed', 'failed');
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typnamespace = 'placement'::regnamespace AND typname = 'analysis_status') THEN
        CREATE TYPE placement.analysis_status AS ENUM ('pending', 'processing', 'completed', 'failed');
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typnamespace = 'placement'::regnamespace AND typname = 'turn_speaker') THEN
        CREATE TYPE placement.turn_speaker AS ENUM ('agent', 'student', 'system');
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typnamespace = 'placement'::regnamespace AND typname = 'readiness_source') THEN
        CREATE TYPE placement.readiness_source AS ENUM ('aptitude_attempt', 'interview_report', 'manual_adjustment');
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS placement.users (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    primary_email text UNIQUE,
    full_name text,
    avatar_url text,
    created_at timestamptz NOT NULL DEFAULT NOW(),
    updated_at timestamptz NOT NULL DEFAULT NOW(),
    last_seen_at timestamptz
);

CREATE TABLE IF NOT EXISTS placement.user_auth_identities (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES placement.users(id) ON DELETE CASCADE,
    provider text NOT NULL,
    external_user_id text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT NOW(),
    UNIQUE (provider, external_user_id)
);

CREATE TABLE IF NOT EXISTS placement.platform_admins (
    user_id uuid PRIMARY KEY REFERENCES placement.users(id) ON DELETE CASCADE,
    granted_by uuid REFERENCES placement.users(id),
    granted_at timestamptz NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS placement.tenants (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL,
    slug text NOT NULL UNIQUE,
    status placement.tenant_status NOT NULL DEFAULT 'active',
    branding jsonb NOT NULL DEFAULT '{}'::jsonb,
    settings jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT NOW(),
    updated_at timestamptz NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS placement.departments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES placement.tenants(id) ON DELETE CASCADE,
    name text NOT NULL,
    code text NOT NULL,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, code)
);

CREATE TABLE IF NOT EXISTS placement.batches (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES placement.tenants(id) ON DELETE CASCADE,
    department_id uuid REFERENCES placement.departments(id) ON DELETE SET NULL,
    name text NOT NULL,
    graduation_year integer,
    start_date date,
    end_date date,
    created_at timestamptz NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, name)
);

CREATE TABLE IF NOT EXISTS placement.tenant_memberships (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES placement.tenants(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES placement.users(id) ON DELETE CASCADE,
    role placement.tenant_role NOT NULL,
    status placement.membership_status NOT NULL DEFAULT 'invited',
    department_id uuid REFERENCES placement.departments(id) ON DELETE SET NULL,
    batch_id uuid REFERENCES placement.batches(id) ON DELETE SET NULL,
    invited_by uuid REFERENCES placement.users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT NOW(),
    updated_at timestamptz NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, user_id)
);

CREATE TABLE IF NOT EXISTS placement.student_profiles (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES placement.tenants(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES placement.users(id) ON DELETE CASCADE,
    membership_id uuid NOT NULL UNIQUE REFERENCES placement.tenant_memberships(id) ON DELETE CASCADE,
    department_id uuid REFERENCES placement.departments(id) ON DELETE SET NULL,
    batch_id uuid REFERENCES placement.batches(id) ON DELETE SET NULL,
    roll_number text,
    program_name text,
    phone text,
    profile_meta jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT NOW(),
    updated_at timestamptz NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, roll_number)
);

CREATE TABLE IF NOT EXISTS placement.invites (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES placement.tenants(id) ON DELETE CASCADE,
    email text NOT NULL,
    role placement.tenant_role NOT NULL,
    status placement.invite_status NOT NULL DEFAULT 'pending',
    token text NOT NULL UNIQUE,
    clerk_invitation_id text UNIQUE,
    department_id uuid REFERENCES placement.departments(id) ON DELETE SET NULL,
    batch_id uuid REFERENCES placement.batches(id) ON DELETE SET NULL,
    source placement.invite_source NOT NULL DEFAULT 'manual',
    invited_by uuid REFERENCES placement.users(id) ON DELETE SET NULL,
    claimed_by uuid REFERENCES placement.users(id) ON DELETE SET NULL,
    expires_at timestamptz,
    claimed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS placement.import_batches (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid REFERENCES placement.tenants(id) ON DELETE SET NULL,
    created_by uuid REFERENCES placement.users(id) ON DELETE SET NULL,
    source_file_name text,
    total_rows integer NOT NULL DEFAULT 0,
    imported_rows integer NOT NULL DEFAULT 0,
    failed_rows integer NOT NULL DEFAULT 0,
    status text NOT NULL DEFAULT 'pending',
    results jsonb NOT NULL DEFAULT '[]'::jsonb,
    created_at timestamptz NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS placement.question_banks (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid REFERENCES placement.tenants(id) ON DELETE CASCADE,
    scope placement.bank_scope NOT NULL,
    name text NOT NULL,
    slug text NOT NULL UNIQUE,
    description text,
    company_types text[] NOT NULL DEFAULT '{}'::text[],
    skill_types text[] NOT NULL DEFAULT '{}'::text[],
    source_label text,
    created_at timestamptz NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS placement.questions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    bank_id uuid NOT NULL REFERENCES placement.question_banks(id) ON DELETE CASCADE,
    tenant_id uuid REFERENCES placement.tenants(id) ON DELETE CASCADE,
    scope placement.bank_scope NOT NULL,
    question_type placement.question_type NOT NULL DEFAULT 'mcq_single',
    prompt text NOT NULL,
    choices jsonb NOT NULL,
    answer_key jsonb NOT NULL,
    explanation text,
    difficulty placement.question_difficulty NOT NULL DEFAULT 'medium',
    company_types text[] NOT NULL DEFAULT '{}'::text[],
    skill_types text[] NOT NULL DEFAULT '{}'::text[],
    weakness_tags text[] NOT NULL DEFAULT '{}'::text[],
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS placement.aptitude_tests (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid REFERENCES placement.tenants(id) ON DELETE CASCADE,
    scope placement.bank_scope NOT NULL,
    bank_id uuid REFERENCES placement.question_banks(id) ON DELETE SET NULL,
    slug text NOT NULL UNIQUE,
    title text NOT NULL,
    summary text,
    duration_minutes integer NOT NULL DEFAULT 20,
    question_count integer NOT NULL DEFAULT 0,
    company_types text[] NOT NULL DEFAULT '{}'::text[],
    skill_types text[] NOT NULL DEFAULT '{}'::text[],
    difficulty placement.question_difficulty NOT NULL DEFAULT 'medium',
    instructions jsonb NOT NULL DEFAULT '[]'::jsonb,
    is_published boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS placement.aptitude_test_questions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    test_id uuid NOT NULL REFERENCES placement.aptitude_tests(id) ON DELETE CASCADE,
    question_id uuid NOT NULL REFERENCES placement.questions(id) ON DELETE CASCADE,
    question_order integer NOT NULL,
    points integer NOT NULL DEFAULT 1,
    UNIQUE (test_id, question_order),
    UNIQUE (test_id, question_id)
);

CREATE TABLE IF NOT EXISTS placement.aptitude_test_assignments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES placement.tenants(id) ON DELETE CASCADE,
    test_id uuid NOT NULL REFERENCES placement.aptitude_tests(id) ON DELETE CASCADE,
    assigned_by uuid REFERENCES placement.users(id) ON DELETE SET NULL,
    assignment_scope placement.assignment_scope NOT NULL,
    department_id uuid REFERENCES placement.departments(id) ON DELETE SET NULL,
    batch_id uuid REFERENCES placement.batches(id) ON DELETE SET NULL,
    student_user_id uuid REFERENCES placement.users(id) ON DELETE SET NULL,
    is_required boolean NOT NULL DEFAULT true,
    assigned_at timestamptz NOT NULL DEFAULT NOW(),
    due_at timestamptz
);

CREATE TABLE IF NOT EXISTS placement.aptitude_attempts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES placement.tenants(id) ON DELETE CASCADE,
    test_id uuid NOT NULL REFERENCES placement.aptitude_tests(id) ON DELETE CASCADE,
    student_user_id uuid NOT NULL REFERENCES placement.users(id) ON DELETE CASCADE,
    assignment_id uuid REFERENCES placement.aptitude_test_assignments(id) ON DELETE SET NULL,
    status placement.attempt_status NOT NULL DEFAULT 'in_progress',
    started_at timestamptz NOT NULL DEFAULT NOW(),
    submitted_at timestamptz,
    expires_at timestamptz,
    score_percent numeric(5,2),
    correct_count integer NOT NULL DEFAULT 0,
    total_questions integer NOT NULL DEFAULT 0,
    weak_area_tags text[] NOT NULL DEFAULT '{}'::text[],
    created_at timestamptz NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS placement.aptitude_attempt_answers (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    attempt_id uuid NOT NULL REFERENCES placement.aptitude_attempts(id) ON DELETE CASCADE,
    question_id uuid NOT NULL REFERENCES placement.questions(id) ON DELETE CASCADE,
    question_order integer NOT NULL,
    selected_option text,
    is_correct boolean,
    answered_at timestamptz,
    time_spent_seconds integer NOT NULL DEFAULT 0,
    UNIQUE (attempt_id, question_id)
);

CREATE TABLE IF NOT EXISTS placement.interview_roles (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    code text NOT NULL UNIQUE,
    title text NOT NULL,
    description text,
    rubric_summary text,
    sort_order integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS placement.interview_rubrics (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    role_id uuid NOT NULL REFERENCES placement.interview_roles(id) ON DELETE CASCADE,
    version integer NOT NULL,
    is_active boolean NOT NULL DEFAULT false,
    dimensions jsonb NOT NULL,
    scoring_guide jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT NOW(),
    UNIQUE (role_id, version)
);

CREATE TABLE IF NOT EXISTS placement.tenant_interview_role_settings (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES placement.tenants(id) ON DELETE CASCADE,
    role_id uuid NOT NULL REFERENCES placement.interview_roles(id) ON DELETE CASCADE,
    is_enabled boolean NOT NULL DEFAULT true,
    default_voice text,
    created_at timestamptz NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, role_id)
);

CREATE TABLE IF NOT EXISTS placement.interview_sessions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES placement.tenants(id) ON DELETE CASCADE,
    student_user_id uuid NOT NULL REFERENCES placement.users(id) ON DELETE CASCADE,
    role_id uuid NOT NULL REFERENCES placement.interview_roles(id) ON DELETE RESTRICT,
    rubric_id uuid NOT NULL REFERENCES placement.interview_rubrics(id) ON DELETE RESTRICT,
    assignment_id uuid REFERENCES placement.aptitude_test_assignments(id) ON DELETE SET NULL,
    livekit_room_name text NOT NULL UNIQUE,
    status placement.interview_status NOT NULL DEFAULT 'scheduled',
    analysis_status placement.analysis_status NOT NULL DEFAULT 'pending',
    transcript_status placement.analysis_status NOT NULL DEFAULT 'pending',
    session_config jsonb NOT NULL DEFAULT '{}'::jsonb,
    started_at timestamptz,
    ended_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS placement.interview_turns (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id uuid NOT NULL REFERENCES placement.interview_sessions(id) ON DELETE CASCADE,
    speaker placement.turn_speaker NOT NULL,
    turn_order integer NOT NULL,
    text text NOT NULL,
    start_offset_seconds numeric(8,2),
    duration_seconds numeric(8,2),
    feedback jsonb NOT NULL DEFAULT '{}'::jsonb,
    UNIQUE (session_id, turn_order)
);

CREATE TABLE IF NOT EXISTS placement.interview_reports (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES placement.tenants(id) ON DELETE CASCADE,
    session_id uuid NOT NULL UNIQUE REFERENCES placement.interview_sessions(id) ON DELETE CASCADE,
    student_user_id uuid NOT NULL REFERENCES placement.users(id) ON DELETE CASCADE,
    role_id uuid NOT NULL REFERENCES placement.interview_roles(id) ON DELETE RESTRICT,
    rubric_id uuid NOT NULL REFERENCES placement.interview_rubrics(id) ON DELETE RESTRICT,
    summary text NOT NULL,
    overall_score numeric(5,2) NOT NULL,
    dimension_scores jsonb NOT NULL DEFAULT '{}'::jsonb,
    strengths jsonb NOT NULL DEFAULT '[]'::jsonb,
    weaknesses jsonb NOT NULL DEFAULT '[]'::jsonb,
    recommendations jsonb NOT NULL DEFAULT '[]'::jsonb,
    transcript_excerpt text,
    report_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS placement.readiness_snapshots (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES placement.tenants(id) ON DELETE CASCADE,
    student_user_id uuid NOT NULL REFERENCES placement.users(id) ON DELETE CASCADE,
    source_type placement.readiness_source NOT NULL,
    source_id uuid NOT NULL,
    readiness_score numeric(5,2) NOT NULL,
    aptitude_score numeric(5,2),
    interview_score numeric(5,2),
    summary jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS placement.usage_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid REFERENCES placement.tenants(id) ON DELETE CASCADE,
    user_id uuid REFERENCES placement.users(id) ON DELETE SET NULL,
    event_name text NOT NULL,
    event_properties jsonb NOT NULL DEFAULT '{}'::jsonb,
    occurred_at timestamptz NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_placement_memberships_user ON placement.tenant_memberships(user_id, status);
CREATE INDEX IF NOT EXISTS idx_placement_memberships_tenant ON placement.tenant_memberships(tenant_id, role, status);
CREATE INDEX IF NOT EXISTS idx_placement_student_profiles_user ON placement.student_profiles(user_id, tenant_id);
CREATE INDEX IF NOT EXISTS idx_placement_invites_tenant_email ON placement.invites(tenant_id, email, status);
CREATE INDEX IF NOT EXISTS idx_placement_question_banks_scope ON placement.question_banks(scope, tenant_id);
CREATE INDEX IF NOT EXISTS idx_placement_tests_scope ON placement.aptitude_tests(scope, tenant_id);
CREATE INDEX IF NOT EXISTS idx_placement_assignments_tenant ON placement.aptitude_test_assignments(tenant_id, assignment_scope, due_at);
CREATE INDEX IF NOT EXISTS idx_placement_attempts_student ON placement.aptitude_attempts(student_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_placement_attempts_tenant ON placement.aptitude_attempts(tenant_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_placement_interview_sessions_student ON placement.interview_sessions(student_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_placement_interview_sessions_tenant ON placement.interview_sessions(tenant_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_placement_interview_reports_student ON placement.interview_reports(student_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_placement_readiness_student ON placement.readiness_snapshots(student_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_placement_usage_events_tenant ON placement.usage_events(tenant_id, event_name, occurred_at DESC);
