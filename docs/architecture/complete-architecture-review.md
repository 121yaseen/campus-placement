# Placement Tutor - Complete Architecture Review

**Scope:** Full repository analysis of `placement-tutor` monorepo
**Date:** 2026-03-29
**Basis:** Every source file in the repository was read and analyzed

---

## 1. Executive Summary

Placement Tutor is a **multi-tenant SaaS platform** for campus placement preparation at Indian colleges. It provides three core capabilities:

1. **Aptitude Testing** - Timed MCQ tests with scoring, weak-area tagging, and readiness tracking
2. **AI Mock Interviews** - Real-time voice interviews via LiveKit with Azure OpenAI (STT/LLM/TTS) and automated rubric-based report generation
3. **Resume Analysis** - Gemini-powered PDF/DOCX resume scoring with ATS compatibility checks

The system serves three user personas across a hierarchical tenancy model:
- **Platform Admins** - Manage colleges (tenants), bulk-import students, view cross-tenant analytics
- **College Admins** - Manage their college's students, assign tests, review interview results
- **Students** - Take aptitude tests, do mock interviews, analyze resumes, track readiness

The architecture is a **monorepo with three independent projects** sharing a PostgreSQL database:

| Project | Stack | Purpose |
|---------|-------|---------|
| `placement-cell-web` | Next.js 16 / React 19 / Bun | Full-stack web application (frontend + API routes) |
| `agents` | Python / LiveKit Agents SDK | Voice interview worker (STT → LLM → TTS pipeline) |
| `database` | SQL migrations + Python runner | Schema, seeds, and migration tooling |

---

## 2. Repository Inventory

```
placement-tutor/
├── .gitignore
├── .venv/                          # Shared Python virtualenv (root-level)
├── placement-cell-web/             # Next.js full-stack web application
│   ├── src/
│   │   ├── app/                    # Next.js App Router pages + API routes
│   │   ├── components/             # React components
│   │   ├── lib/                    # Shared utilities, auth, env, scoring
│   │   ├── server/                 # Server-only queries, services, DB pool
│   │   ├── types/                  # TypeScript domain types
│   │   └── content/                # Empty placeholder dirs (aptitude, interview-roles)
│   ├── tests/                      # Vitest test suite
│   ├── public/                     # Static assets (SVGs)
│   ├── package.json                # Bun, Next.js 16, React 19
│   └── proxy.ts                    # Clerk middleware
├── agents/                         # Python LiveKit voice agent
│   ├── src/
│   │   ├── main.py                 # Worker entry point
│   │   ├── agent.py                # Interview agent (LLM instructions)
│   │   ├── config.py               # Pydantic settings
│   │   ├── db.py                   # PostgreSQL data layer
│   │   └── reporting.py            # LLM report generation + fallback
│   ├── requirements.txt            # LiveKit, OpenAI, psycopg2, pydantic
│   └── .env.example
└── database/                       # SQL-first migrations
    ├── migrations/                 # 5 versioned migration files
    ├── seeds/                      # Dev seed data
    ├── scripts/                    # Migration runner (Python + shell)
    ├── requirements.txt            # psycopg2-binary
    └── README.md
```

**Confirmed by:** `find` output of entire repository, every file read individually.

### Project Classification

| Domain | Directory | Status |
|--------|-----------|--------|
| Frontend + Backend API | `placement-cell-web/` | Active, primary application |
| AI/Real-time Agents | `agents/` | Active, voice interview worker |
| Database | `database/` | Active, schema + migrations |
| Shared Libraries | None | No shared packages; projects share DB directly |
| Infrastructure/DevOps | None | No Docker, CI/CD, or deployment config present |
| Scripts/Tooling | `database/scripts/` | Migration runner only |

---

## 3. High-Level Architecture Overview

```mermaid
graph TB
    subgraph "Client (Browser)"
        Browser[Student / Admin Browser]
    end

    subgraph "placement-cell-web (Next.js 16)"
        MW[Clerk Middleware<br/>proxy.ts]
        Pages[App Router Pages<br/>SSR + Client Components]
        API[API Routes<br/>/api/*]
        ServerQueries[Server Queries<br/>Raw SQL via pg]
        DBPool[Connection Pool<br/>node-pg]
    end

    subgraph "agents (Python)"
        Worker[LiveKit Agent Worker<br/>main.py]
        Agent[PlacementInterviewAgent<br/>agent.py]
        ReportGen[Report Generator<br/>reporting.py]
        AgentDB[PlacementDatabase<br/>db.py via psycopg2]
    end

    subgraph "External Services"
        Clerk[Clerk Auth]
        LiveKit[LiveKit Server<br/>WebRTC Rooms]
        AzureOAI[Azure OpenAI<br/>STT / LLM / TTS]
        Gemini[Google Gemini<br/>Resume Analysis]
        PostHog[PostHog Analytics<br/>EU Region]
    end

    subgraph "Data Layer"
        PG[(PostgreSQL<br/>placement schema<br/>25+ tables with RLS)]
    end

    Browser -->|HTTPS| MW
    MW --> Pages
    MW --> API
    Pages --> ServerQueries
    API --> ServerQueries
    ServerQueries --> DBPool --> PG

    API -->|LiveKit Token| LiveKit
    LiveKit -->|Room Join| Worker
    Worker --> Agent
    Agent -->|Voice Pipeline| AzureOAI
    Worker --> ReportGen
    ReportGen -->|Chat Completion| AzureOAI
    Worker --> AgentDB --> PG

    API -->|Resume Analysis| Gemini
    Browser -->|Auth| Clerk
    API -->|Invitations| Clerk
    Browser -->|Events| PostHog
```

**Confirmed by:** Analysis of all import graphs, API routes, and external service integrations across all three projects.

---

## 4. System Context

### External Dependencies

| Service | Purpose | Used By | Auth Mechanism |
|---------|---------|---------|----------------|
| **Clerk** | Authentication, user management, email invitations | `placement-cell-web` | `CLERK_SECRET_KEY` + publishable key |
| **LiveKit** | WebRTC rooms for real-time voice | `placement-cell-web` (token gen), `agents` (room join) | `LIVEKIT_API_KEY` + `LIVEKIT_API_SECRET` |
| **Azure OpenAI** | STT (gpt-4o-transcribe), LLM (gpt-4.1-mini), TTS (gpt-4o-mini-tts) | `agents` only | `AZURE_OPENAI_API_KEY` |
| **Google Gemini** | Resume analysis (gemini-3.1-pro-preview) | `placement-cell-web` | `GEMINI_API_KEY` / `GOOGLE_API_KEY` |
| **PostHog** | Product analytics (EU region) | `placement-cell-web` | `NEXT_PUBLIC_POSTHOG_KEY` |
| **PostgreSQL** | Primary data store | Both `placement-cell-web` and `agents` | `DATABASE_URL` |

**Confirmed by:** `agents/.env.example`, `placement-cell-web/.env.example`, `src/lib/env/server.ts`, `agents/src/config.py`.

---

## 5. Project-by-Project Breakdown

### 5.1 placement-cell-web

| Attribute | Value |
|-----------|-------|
| Type | Full-stack web application |
| Framework | Next.js 16.1.6 with App Router |
| Runtime | Bun 1.3.6 |
| Language | TypeScript 5 (strict) |
| UI | Tailwind CSS 4, Lucide icons, Recharts |
| Auth | Clerk (@clerk/nextjs 6.22.1) |
| Database | node-pg with connection pooling |
| Testing | Vitest with V8 coverage |
| Build Output | Standalone (containerization-ready) |

**Key entry points:**
- `src/proxy.ts` - Clerk middleware (auth gate for all non-public routes)
- `src/app/layout.tsx` - Root layout with ClerkProvider
- `src/app/(app)/layout.tsx` - Authenticated layout with AppShell sidebar
- `src/server/db/pool.ts` - Singleton PostgreSQL connection pool

**Confirmed by:** `package.json`, `next.config.ts`, `tsconfig.json`, `vitest.config.mts`.

### 5.2 agents

| Attribute | Value |
|-----------|-------|
| Type | Long-running voice agent worker |
| Framework | LiveKit Agents SDK 1.3.x |
| Runtime | Python 3 (CPython) |
| AI | Azure OpenAI (STT + LLM + TTS) |
| VAD | Silero VAD |
| Turn Detection | LiveKit English turn detector |
| Database | psycopg2 (direct PostgreSQL) |
| Config | Pydantic Settings + python-dotenv |

**Key entry points:**
- `src/main.py` - `main()` launches `agents.cli.run_app()` with `entrypoint` function
- `src/agent.py` - `PlacementInterviewAgent(Agent)` subclass with role-specific instructions
- `src/reporting.py` - `InterviewReportGenerator` with LLM primary + fallback paths
- `src/db.py` - `PlacementDatabase` with session context fetch, turn storage, report saving

**Confirmed by:** `agents/requirements.txt`, all Python source files.

### 5.3 database

| Attribute | Value |
|-----------|-------|
| Type | SQL-first migration module |
| Runner | Custom Python migration runner |
| Database | PostgreSQL (placement schema) |
| Tables | 26 tables in `placement` schema |
| RLS | Full row-level security with 13 helper functions |

**Key entry points:**
- `scripts/db-migrate` - Shell wrapper with venv activation
- `scripts/db_migrate.py` - Full migration runner (up/down/status/validate/repair/baseline)
- `migrations/V*.sql` - 5 versioned migration files
- `seeds/seed_placement_cell_dev.sql` - Development seed data

**Confirmed by:** `database/README.md`, all migration and script files.

---

## 6. Frontend Architecture

### 6.1 Routing Model

The app uses **Next.js App Router** with three route groups:

```
src/app/
├── layout.tsx                    # Root: ClerkProvider, PostHog, globals.css
├── loading.tsx                   # Root loading skeleton
├── (public)/
│   └── page.tsx                  # Landing page (/)
├── (auth)/
│   ├── sign-in/[[...sign-in]]/   # Clerk sign-in
│   ├── sign-up/[[...sign-up]]/   # Clerk sign-up
│   └── accept-invite/[token]/    # Invite acceptance
├── select-tenant/
│   └── page.tsx                  # Multi-tenant picker
├── (app)/
│   ├── layout.tsx                # AppShell sidebar + requireSignedInPage guard
│   ├── loading.tsx               # App loading skeleton
│   ├── student/                  # Student pages (7 routes)
│   ├── admin/                    # College admin pages (7 routes)
│   └── platform/                 # Platform admin pages (4 routes)
└── api/                          # API route handlers (11 endpoints)
```

**Confirmed by:** Full `find` output of `src/app/` directory.

### 6.2 Route Inventory

#### Student Routes (requires `student` role)

| Route | Page | Data Source |
|-------|------|-------------|
| `/student/dashboard` | Readiness trend chart, assigned tests, recent attempts, leaderboard preview | `getStudentDashboardData()` |
| `/student/aptitude` | Test catalog with filters | `listVisibleAptitudeTests()` |
| `/student/aptitude/[testId]` | Test detail + attempt history | `getAptitudeTestForStudent()` |
| `/student/aptitude/attempt/[attemptId]` | Timed test UI or post-submission review | `getAttemptDetailsForStudent()` |
| `/student/interviews` | Role list + session history | `listInterviewRolesAndSessions()` |
| `/student/interviews/[sessionId]` | LiveKit room or status polling | `getInterviewSessionForStudent()` |
| `/student/reports` | Aptitude + interview report lists | `listStudentReports()` |
| `/student/reports/[reportId]` | Full interview report with transcript | `getInterviewReportForUser()` |
| `/student/leaderboard` | Cohort readiness rankings | `getStudentLeaderboard()` |
| `/student/resume-analyser` | Resume upload + analysis history | `listStudentResumeAnalyses()` |

#### Admin Routes (requires `college_admin` role)

| Route | Page | Data Source |
|-------|------|-------------|
| `/admin/dashboard` | KPIs, struggling students, upcoming assignments | `getAdminDashboardData()` |
| `/admin/students` | Student roster + invite form | `getAdminStudentsList()` |
| `/admin/students/[studentId]` | Student detail + readiness trend | `getAdminStudentDetail()` |
| `/admin/interviews` | All interview sessions | `getAdminInterviewList()` |
| `/admin/reports/[reportId]` | Admin view of interview report | `getInterviewReportForAdmin()` |
| `/admin/tests` | Test list + assignment form | `getAdminTestsData()` |
| `/admin/analytics` | Batch trends, weak areas, role usage | `getAdminAnalyticsData()` |
| `/admin/settings` | Departments, batches, invites | `getAdminSettingsData()` |

#### Platform Routes (requires `platform_admin` role)

| Route | Page | Data Source |
|-------|------|-------------|
| `/platform/dashboard` | Cross-tenant KPIs, recent events | `getPlatformDashboardData()` |
| `/platform/colleges` | Tenant list + creation form | `getPlatformColleges()` |
| `/platform/colleges/[collegeId]` | College detail, admin management, student roster | `getPlatformCollegeDetail()` |
| `/platform/imports` | Import history + CSV/manual import | `listPlatformImports()` |

**Confirmed by:** Every page.tsx file was read.

### 6.3 API Surface

| Method | Endpoint | Purpose | Auth |
|--------|----------|---------|------|
| `POST` | `/api/auth/bootstrap` | Sync user identity, return context | Clerk |
| `POST` | `/api/aptitude/attempts` | Create aptitude attempt | student |
| `PATCH` | `/api/aptitude/attempts/[attemptId]` | Submit attempt | student |
| `POST` | `/api/aptitude/attempts/[attemptId]/answers` | Save individual answer | student |
| `POST` | `/api/interviews/connection-details` | Create LiveKit token + session | student |
| `GET` | `/api/interviews/[sessionId]/status` | Get session status | student |
| `PATCH` | `/api/interviews/[sessionId]/status` | Update session status | student |
| `POST` | `/api/admin/invites` | Send student/admin invite | college_admin |
| `POST` | `/api/admin/tests/assignments` | Assign test to scope | college_admin |
| `POST` | `/api/platform/imports` | CSV bulk import or manual invite | platform_admin |
| `POST` | `/api/platform/tenants` | Create new college tenant | platform_admin |
| `POST` | `/api/platform/tenants/[tenantId]/admins` | Invite/resend college admin | platform_admin |
| `POST` | `/api/resume/analyse` | Upload and analyze resume via Gemini | student |
| `POST` | `/api/tenant/select` | Set active tenant cookie | authenticated |

**Confirmed by:** Every `route.ts` file in `src/app/api/`.

### 6.4 State Management

The application uses **no client-side state management library**. State is managed through:
- **Server Components** with direct database queries (primary pattern)
- **React 19 `useFormStatus()`** for form submission feedback
- **`useState` / `useEffect`** for local interactive state (timer, answer tracking)
- **`sessionStorage`** for LiveKit connection details (per-session)
- **Cookie** (`placement_active_tenant`) for tenant selection persistence
- **Router refresh polling** for async status updates (interview completion)

**Confirmed by:** Analysis of all component files; no Redux, Zustand, or similar found.

### 6.5 Data Fetching Architecture

- **Server Components** fetch data directly via raw SQL queries through `src/server/queries/*.ts`
- **No ORM** - all queries are hand-written parameterized SQL
- **No tRPC or GraphQL** - all API communication uses REST via `fetch()`
- **Client-side API calls** use native `fetch()` to Next.js API routes
- **Form submissions** use Next.js `<form action={...}>` with server-side handling

### 6.6 Component Architecture

```
src/components/
├── app-shell/
│   ├── app-shell.tsx              # Sidebar + main content layout
│   └── app-shell-nav.tsx          # Role-aware navigation links
├── aptitude/
│   ├── attempt-client.tsx         # Timed test-taking UI with answer saving
│   └── start-aptitude-button.tsx  # Creates attempt and navigates
├── interviews/
│   ├── live-interview-room.tsx    # LiveKit voice room component
│   ├── start-interview-button.tsx # Creates session, stores token
│   └── interview-status-card.tsx  # Polls for interview completion
├── dashboards/
│   └── readiness-trend-chart.tsx  # Recharts line chart for readiness scores
├── reports/
│   ├── interview-report-view.tsx  # Full report renderer (scores, transcript)
│   └── print-report-button.tsx    # window.print() trigger
├── resume-analyser/
│   └── workspace.tsx              # Resume upload, analysis, history
├── ui/                            # Primitive components (shadcn-style)
│   ├── badge.tsx
│   ├── button.tsx                 # CVA variants: primary/secondary/ghost/danger
│   ├── card.tsx
│   ├── form-submit-button.tsx     # useFormStatus() aware
│   ├── form-submit-plain-button.tsx
│   ├── input.tsx
│   └── loading-screen.tsx
├── providers.tsx                  # PostHog wrapper
└── posthog-provider-core.tsx      # PostHog init
```

**Confirmed by:** All component files read.

### 6.7 Auth & Session Handling

```mermaid
sequenceDiagram
    participant B as Browser
    participant M as Clerk Middleware
    participant P as Page/API
    participant RC as resolveRequestContext()
    participant CK as Clerk
    participant DB as PostgreSQL

    B->>M: Request
    M->>CK: Validate session
    alt Public route
        M->>P: Pass through
    else Protected route
        M->>CK: auth.protect()
        CK-->>M: userId
        M->>P: Forward with auth
    end
    P->>RC: Resolve context
    RC->>CK: currentUser()
    CK-->>RC: email, fullName, avatarUrl
    RC->>DB: syncPlacementUserIdentity()
    DB-->>RC: internal userId
    RC->>DB: getMembershipsForUser()
    DB-->>RC: TenantMembership[]
    RC->>DB: getPlatformAdminFlag()
    DB-->>RC: boolean
    RC-->>P: RequestContext
```

The system maintains **two user identity layers**:
1. **Clerk** - External auth provider (clerkUserId, email, OAuth)
2. **Placement Users** - Internal user table (`placement.users`) linked via `user_auth_identities`

On every authenticated request, `syncPlacementUserIdentity()` ensures the Clerk user exists in the internal users table and updates profile fields.

**Confirmed by:** `src/server/services/request-context.ts`, `src/server/queries/auth.ts`.

---

## 7. Backend Architecture

### 7.1 Server-Side Layer Organization

The Next.js backend follows a **layered architecture** without a traditional framework:

```
src/server/
├── db/
│   ├── pool.ts                    # PostgreSQL connection pool (singleton)
│   └── rls.ts                     # RLS context injection helpers
├── guards/
│   └── page.ts                    # Role-based page access guards
├── queries/
│   ├── auth.ts                    # User identity + membership queries
│   ├── student.ts                 # Student-facing data queries (~1025 lines)
│   ├── admin.ts                   # College admin data queries (~537 lines)
│   ├── platform.ts               # Platform admin data queries (~324 lines)
│   └── resume-analyser.ts        # Resume analysis persistence
└── services/
    ├── request-context.ts         # Auth context resolution
    ├── analytics.ts               # Usage event + readiness recording
    ├── aptitude-effects.ts        # Post-submission readiness effects
    ├── invitations.ts             # Clerk invite + manual fallback
    └── tenants.ts                 # Tenant creation + CSV import
```

**Data access pattern:**
- Pages call query functions directly (no controller layer)
- API routes call service functions for mutations
- All queries are raw parameterized SQL (no ORM)
- Transactions use `withTransaction()` which optionally applies RLS context

**Confirmed by:** All files in `src/server/`.

### 7.2 Database Connection Pool

The pool is a **global singleton** stored on `globalThis.__placementDbPool`:
- Max connections: 12 (configurable via `PG_POOL_MAX`)
- Idle timeout: 10s
- Connection timeout: 10s
- Max uses per connection: 7,500
- SSL: auto-detected from `DATABASE_URL` sslmode parameter (disabled for localhost)
- Automatic reconnection on connection errors (reset pool and retry)

**Confirmed by:** `src/server/db/pool.ts`.

### 7.3 RLS Context Injection

The app injects tenant/user context into PostgreSQL session variables for RLS policy evaluation:

```sql
SELECT
  set_config('request.jwt.claims', $1, true),
  set_config('placement.user_id', $2, true),
  set_config('placement.tenant_id', $3, true),
  set_config('placement.role', $4, true),
  set_config('placement.is_platform_admin', $5, true)
```

This is applied at the start of transactions via `applyPlacementRlsContext()`.

**Confirmed by:** `src/server/db/rls.ts`.

---

## 8. Agents / AI / Real-Time Architecture

### 8.1 Voice Interview Pipeline

```mermaid
sequenceDiagram
    participant S as Student Browser
    participant API as Next.js API
    participant LK as LiveKit Server
    participant W as Agent Worker
    participant AO as Azure OpenAI
    participant DB as PostgreSQL

    S->>API: POST /api/interviews/connection-details
    API->>DB: Create interview_session
    API->>LK: Generate participant token
    API-->>S: {serverUrl, token, roomName}

    S->>LK: Join room (WebRTC)
    LK->>W: Room created event
    W->>LK: Join room (agent)
    W->>DB: Fetch session context (role, rubric, student)

    loop Interview Conversation
        S->>LK: Audio stream
        LK->>W: Audio frames
        W->>AO: STT (gpt-4o-transcribe)
        AO-->>W: Transcript text
        W->>AO: LLM (gpt-4.1-mini) with instructions
        AO-->>W: Response text
        W->>AO: TTS (gpt-4o-mini-tts)
        AO-->>W: Audio stream
        W->>LK: Audio response
        LK->>S: Audio playback
        Note over W: Capture turn in memory
    end

    S->>LK: Disconnect
    W->>DB: Mark session 'processing'
    W->>AO: LLM report generation
    AO-->>W: JSON report
    W->>DB: Save turns + report + readiness snapshot
    W->>DB: Mark session 'completed'
```

**Confirmed by:** `agents/src/main.py`, `src/app/api/interviews/connection-details/route.ts`.

### 8.2 Agent Architecture

The agent is a **subclass of `livekit.agents.Agent`** with a single responsibility: holding the system prompt (interview instructions).

**System prompt construction** (`agent.py:build_interview_instructions`):
- Includes role context (code, title, description)
- Includes formatted rubric dimensions with weights
- Includes scoring guide as JSON
- Mode-specific guidance:
  - `english_assessment`: Spoken-English diagnostic flow (warm-up → descriptive → workplace reasoning)
  - Other roles: Role-based mock interview with rubric evidence focus
- Operational rules: one question at a time, concise responses, follow-up on vague answers

**No tool/function calling** - the agent is purely conversational.

**Confirmed by:** `agents/src/agent.py`.

### 8.3 Report Generation

The `InterviewReportGenerator` has two paths:

**Primary path (LLM-generated):**
- Sends full transcript + rubric dimensions + scoring guide to Azure OpenAI
- Requests JSON with: summary, overall_score, dimension_scores, strengths, weaknesses, recommendations
- For `english_assessment`: also CEFR level, band score, readiness assessment
- Normalizes and validates the response (clamps scores, fills missing dimensions)

**Fallback path (heuristic):**
- Triggered when LLM report generation throws an exception
- Derives score from student word count: `35 + 40 * min(1.0, word_count / 220)`
- Produces conservative dimension scores
- Stores `analysis_mode: "fallback"` and error message

**Confirmed by:** `agents/src/reporting.py`.

### 8.4 Turn Capture

Turns are captured via the `conversation_item_added` event on the `AgentSession`:
- Deduplicates by item ID
- Maps roles: `assistant` → `agent`, `user` → `student`, `system` → `system`
- Extracts text from `text_content` or `content[].text`
- Stored in-memory as `list[InterviewTurn]`, flushed to DB after session closes

**Confirmed by:** `agents/src/main.py:_handle_conversation_item`.

### 8.5 Resume Analysis (Gemini)

The resume analyser in the web app uses **Google Gemini API** directly (not the SDK):

- Model: `gemini-3.1-pro-preview`
- Supports PDF (multimodal with inline base64 data) and DOCX (text extraction via mammoth)
- Optional job description matching (`jdMatch` key)
- Response validated against a comprehensive Zod schema covering:
  - 8 resume sections (contact, summary, experience, education, skills, formatting, achievements, keywords)
  - ATS analysis (score, issues, keywords)
  - Rewritten sections (summary, bullets, skills)
  - Top 3 priority actions
  - Detailed checks (word count, bullet metrics, readability)
- Extensive normalization layer to handle LLM output inconsistencies (verdict mapping, score clamping, boolean coercion)

**Confirmed by:** `src/lib/resume-analyser/gemini.ts`, `src/lib/resume-analyser/prompt.ts`, `src/lib/resume-analyser/types.ts`.

---

## 9. Database Architecture

### 9.1 Overview

| Attribute | Value |
|-----------|-------|
| Technology | PostgreSQL |
| Schema | `placement` (dedicated schema, not public) |
| Tables | 26 |
| Enums | 14 custom types |
| RLS | Enabled on all tables, 13 helper functions |
| Migration Tool | Custom Python runner with advisory locks |
| Migrations | 5 versioned files |

### 9.2 Table Inventory by Domain

#### Identity & Access (5 tables)

| Table | Purpose | Key Columns |
|-------|---------|-------------|
| `users` | Internal user records | id, primary_email, full_name, avatar_url |
| `user_auth_identities` | External auth provider links | user_id, provider, external_user_id |
| `platform_admins` | Super-admin flag | user_id (PK, FK to users) |
| `tenant_memberships` | User-tenant-role mapping | tenant_id, user_id, role, status |
| `invites` | Invitation tokens | tenant_id, email, role, token, clerk_invitation_id, status |

#### Tenant & Organization (4 tables)

| Table | Purpose | Key Columns |
|-------|---------|-------------|
| `tenants` | College organizations | name, slug, status, branding, settings |
| `departments` | Academic departments per tenant | tenant_id, name, code |
| `batches` | Student cohorts | tenant_id, department_id, name, graduation_year |
| `student_profiles` | Extended student info | membership_id, roll_number, program_name |

#### Aptitude Testing (6 tables)

| Table | Purpose | Key Columns |
|-------|---------|-------------|
| `question_banks` | Question collections | scope (built_in/tenant), company_types, skill_types |
| `questions` | Individual MCQ questions | prompt, choices, answer_key, weakness_tags |
| `aptitude_tests` | Test definitions | slug, title, duration_minutes, question_count |
| `aptitude_test_questions` | Test-question join | test_id, question_id, question_order |
| `aptitude_test_assignments` | Test assignments to scopes | assignment_scope (tenant/department/batch/student) |
| `aptitude_attempts` | Student test attempts | status, score_percent, weak_area_tags |
| `aptitude_attempt_answers` | Individual answers | attempt_id, question_id, selected_option, is_correct |

#### Interview System (6 tables)

| Table | Purpose | Key Columns |
|-------|---------|-------------|
| `interview_roles` | Interview role definitions | code, title, rubric_summary |
| `interview_rubrics` | Scoring rubrics per role | dimensions (JSONB), scoring_guide (JSONB) |
| `tenant_interview_role_settings` | Tenant role config | is_enabled, default_voice |
| `interview_sessions` | Live interview sessions | livekit_room_name, status, analysis_status |
| `interview_turns` | Conversation transcript | speaker, turn_order, text |
| `interview_reports` | Generated interview reports | overall_score, dimension_scores, strengths, weaknesses |

#### Analytics & Tracking (3 tables)

| Table | Purpose | Key Columns |
|-------|---------|-------------|
| `readiness_snapshots` | Composite readiness scores over time | source_type, readiness_score, aptitude_score, interview_score |
| `usage_events` | Product analytics events | event_name, event_properties (JSONB) |
| `import_batches` | CSV import tracking | total_rows, imported_rows, failed_rows, results |

#### Resume Analysis (1 table)

| Table | Purpose | Key Columns |
|-------|---------|-------------|
| `resume_analyses` | Saved resume analysis results | file_type, overall_score, ats_score, result (JSONB) |

### 9.3 Database Entity Relationship Overview

```mermaid
erDiagram
    users ||--o{ user_auth_identities : has
    users ||--o| platform_admins : "may be"
    users ||--o{ tenant_memberships : "belongs to"
    users ||--o{ aptitude_attempts : takes
    users ||--o{ interview_sessions : participates
    users ||--o{ readiness_snapshots : tracked
    users ||--o{ resume_analyses : uploads

    tenants ||--o{ departments : contains
    tenants ||--o{ batches : contains
    tenants ||--o{ tenant_memberships : members
    tenants ||--o{ invites : sends
    tenants ||--o{ import_batches : imports
    tenants ||--o{ tenant_interview_role_settings : configures

    tenant_memberships ||--o| student_profiles : "has profile"

    question_banks ||--o{ questions : contains
    aptitude_tests ||--o{ aptitude_test_questions : includes
    aptitude_tests ||--o{ aptitude_test_assignments : assigned
    aptitude_attempts ||--o{ aptitude_attempt_answers : answers

    interview_roles ||--o{ interview_rubrics : versioned
    interview_roles ||--o{ interview_sessions : "used in"
    interview_sessions ||--o{ interview_turns : transcript
    interview_sessions ||--o| interview_reports : produces
```

### 9.4 Key Design Patterns

**Multi-tenancy:**
- All tenant-scoped tables have `tenant_id` foreign key
- `UNIQUE(tenant_id, user_id)` on memberships prevents duplicate enrollment
- Built-in content (questions, tests) uses `scope = 'built_in'` with nullable `tenant_id`

**Scoped assignments:**
- `assignment_scope` enum allows tests to be assigned at tenant, department, batch, or individual level
- Visibility queries use CTEs to match student's profile against assignment scope

**Readiness tracking:**
- `readiness_snapshots` are append-only (event sourced)
- Each snapshot records the source (aptitude attempt or interview report)
- Leaderboard queries use `DISTINCT ON (student_user_id)` for latest snapshot

**Confirmed by:** All 5 migration files, all query files in `src/server/queries/`.

### 9.5 Row-Level Security

RLS is enabled on **all 26 tables** with a layered policy hierarchy:

1. **Service bypass** - All tables have a `*_service_all` policy allowing full access when `placement.is_service_context()` returns true (postgres/service_role users)
2. **Platform admin bypass** - `placement.is_platform_admin_claim()` grants cross-tenant read access
3. **Tenant-scoped read** - `placement.has_tenant_access(tenant_id)` checks active membership
4. **User-scoped read** - `placement.can_access_user(tenant_id, user_id)` restricts to own data or college admin
5. **Scope-aware** - `placement.can_access_assignment()` evaluates assignment scope against student profile

**Note:** The web app runs queries as the database superuser (postgres) and relies on `set_config()` to inject RLS context per-transaction. The RLS functions read from these session variables. This means **RLS is only enforced when `withTransaction()` is used with an `rlsContext` option**. Many read queries bypass RLS by running outside a transaction context.

**Confirmed by:** `database/migrations/V20260311_003__add_placement_rls.sql`.

### 9.6 Migration System

The custom migration runner (`database/scripts/db_migrate.py`) provides:

- **Version tracking** via `_migration_history` table with SHA-256 checksums
- **Advisory lock** (ID: 7283946501) prevents concurrent migrations
- **Dangerous statement detection** (DROP TABLE, TRUNCATE, etc.) with override flag
- **Transactional execution** by default, opt-out via `-- migrate:no-transaction` marker
- **Rollback support** via matching `U*.sql` files
- **Commands:** up, down, status, validate, repair, baseline, reset

**Confirmed by:** `database/scripts/db_migrate.py`.

### 9.7 Seed Data

The dev seed (`seeds/seed_placement_cell_dev.sql`) creates:
- 1 platform admin, 1 college admin, 2 students
- 1 tenant ("Lakeside Institute of Technology")
- 2 departments (CSE, IT), 2 batches (2026)
- 2 test assignments, 1 completed attempt with answers
- 1 completed interview session with 4 turns and a report
- 2 readiness snapshots, 3 usage events

**Confirmed by:** `database/seeds/seed_placement_cell_dev.sql`.

---

## 10. Key Data Flows

### 10.1 Aptitude Test Lifecycle

```mermaid
flowchart LR
    A[Student views test catalog] --> B[Clicks Start Test]
    B --> C[POST /api/aptitude/attempts<br/>Creates attempt record]
    C --> D[Navigates to attempt page]
    D --> E[Timer starts, questions loaded]
    E --> F[Student selects answer]
    F --> G[POST /api/.../answers<br/>Saves answer immediately]
    G --> E
    E --> H{Timer expires OR<br/>Student clicks Submit}
    H --> I[PATCH /api/.../attemptId<br/>Calculates score]
    I --> J[recordAptitudeAttemptCompletionEffects<br/>Readiness snapshot + usage event]
    J --> K[Shows results with explanations]
```

### 10.2 Interview Lifecycle

```mermaid
flowchart TD
    A[Student selects interview role] --> B[POST /api/interviews/connection-details]
    B --> C[Creates interview_session in DB]
    C --> D[Generates LiveKit participant token]
    D --> E[Returns {serverUrl, token, roomName}]
    E --> F[Browser joins LiveKit room]
    F --> G[Agent worker detects room]
    G --> H[Worker fetches session context from DB]
    H --> I[Agent greets student, starts interview]
    I --> J[Voice conversation<br/>STT → LLM → TTS loop]
    J --> K[Student disconnects]
    K --> L[Worker marks session 'processing']
    L --> M[Worker generates report via LLM]
    M --> N[Worker saves turns + report + readiness snapshot]
    N --> O[Worker marks session 'completed']
    O --> P[Frontend polls status, shows report link]
```

### 10.3 Invite & Onboarding Flow

```mermaid
flowchart TD
    A[Admin creates invite] --> B{Clerk API<br/>succeeds?}
    B -->|Yes| C[Clerk sends email<br/>with redirect URL]
    B -->|No, non-prod| D[Manual link generated<br/>deliveryMode: manual_link]
    C --> E[User clicks link]
    D --> E
    E --> F[/accept-invite/token]
    F --> G{User signed in?}
    G -->|No| H[Redirect to /sign-in]
    H --> G
    G -->|Yes| I[claimInviteByToken]
    I --> J[Create tenant_membership]
    J --> K[Create student_profile if student]
    K --> L[Mark invite accepted]
    L --> M[Set active tenant cookie]
    M --> N[Redirect to dashboard]
```

---

## 11. Shared Libraries and Common Modules

There are **no shared npm/pip packages** between projects. The three projects share only the PostgreSQL database.

### Web App Internal Libraries

| Module | Purpose |
|--------|---------|
| `lib/auth/access.ts` | Role checks and default path resolution |
| `lib/auth/constants.ts` | Role enum and cookie name |
| `lib/env/server.ts` | Zod-validated server environment |
| `lib/env/public.ts` | Public environment defaults |
| `lib/utils/cn.ts` | Tailwind class merging (clsx + tailwind-merge) |
| `lib/utils/slugify.ts` | Slug generation for tenant names |
| `lib/aptitude/scoring.ts` | Aptitude score calculation |
| `lib/analytics/events.ts` | Analytics event name constants |
| `lib/resume-analyser/` | Gemini integration, prompt templates, Zod types |

**Confirmed by:** All files in `src/lib/`.

---

## 12. Configuration and Environment Management

### 12.1 Environment Variables

#### placement-cell-web

| Variable | Required | Purpose |
|----------|----------|---------|
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `CLERK_SECRET_KEY` | Yes | Clerk backend API key |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Yes | Clerk frontend key |
| `NEXT_PUBLIC_APP_URL` | Yes | App base URL (default: http://localhost:3000) |
| `LIVEKIT_URL` | For interviews | LiveKit server WebSocket URL |
| `LIVEKIT_API_KEY` | For interviews | LiveKit API key |
| `LIVEKIT_API_SECRET` | For interviews | LiveKit API secret |
| `GEMINI_API_KEY` / `GOOGLE_API_KEY` | For resumes | Google Gemini API key |
| `NEXT_PUBLIC_POSTHOG_KEY` | Optional | PostHog project key |
| `NEXT_PUBLIC_POSTHOG_HOST` | Optional | PostHog endpoint (default: EU) |
| `POSTHOG_PERSONAL_API_KEY` | Optional | PostHog server-side key |
| `PLACEMENT_ALLOW_MANUAL_INVITE_FALLBACK` | Optional | Allow manual invites when Clerk fails |

#### agents

| Variable | Required | Purpose |
|----------|----------|---------|
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `LIVEKIT_URL` | Yes | LiveKit server URL |
| `LIVEKIT_API_KEY` | Yes | LiveKit API key |
| `LIVEKIT_API_SECRET` | Yes | LiveKit API secret |
| `AZURE_OPENAI_ENDPOINT` | Yes | Azure OpenAI resource endpoint |
| `AZURE_OPENAI_API_KEY` | Yes | Azure OpenAI API key |
| `OPENAI_API_VERSION` | No | API version (default: 2024-10-01-preview) |
| `AZURE_OPENAI_STT_DEPLOYMENT` | Yes | STT model deployment name |
| `AZURE_OPENAI_LLM_DEPLOYMENT` | Yes | LLM model deployment name |
| `AZURE_OPENAI_TTS_DEPLOYMENT` | Yes | TTS model deployment name |
| `PLACEMENT_AGENT_VOICE` | No | TTS voice (default: coral) |
| `PLACEMENT_AGENT_IDLE_PROCESSES` | No | Worker process count (default: 1) |
| `PLACEMENT_REPORT_TEMPERATURE` | No | LLM temperature for reports (default: 0.2) |

### 12.2 Config Loading Patterns

- **Web app:** Zod schema validation at module load time (`serverEnv` exported from `lib/env/server.ts`). LiveKit env is lazily validated via `getLiveKitServerEnv()`.
- **Agents:** Pydantic Settings with dotenv loading, cached via `@lru_cache`. Model validator ensures database DSN is present.
- **Migrations:** Plain `os.environ.get()` with required checks in `main()`.

### 12.3 Risks

- **No `.env` validation at build time** - missing env vars cause runtime crashes
- **LiveKit env is lazy** - interview features fail silently if LiveKit vars are missing until first use
- **Gemini API key** has three fallback variable names (`GOOGLE_API_KEY`, `GEMINI_API_KEY`, `NEXT_PUBLIC_GOOGLE_API_KEY`) - fragile convention
- **No per-environment config files** - no staging/production differentiation

**Confirmed by:** `.env.example` files, `lib/env/server.ts`, `agents/src/config.py`.

---

## 13. Infrastructure / Deployment / CI-CD

### 13.1 Current State

**No deployment infrastructure exists in the repository:**
- No Dockerfile or docker-compose
- No CI/CD workflows (GitHub Actions, etc.)
- No Terraform/Pulumi/CDK
- No Vercel configuration file
- No Kubernetes manifests

### 13.2 Deployment Assumptions

From the codebase, we can infer:
- **Next.js**: `output: "standalone"` suggests containerized deployment (Docker or cloud-native)
- **Agents**: `agents.cli.run_app()` runs as a long-lived process, needs to be deployed alongside LiveKit
- **Database**: Needs a managed PostgreSQL instance with the `placement` schema applied
- **PostHog**: Configured for EU region endpoints, proxied through Next.js rewrites

### 13.3 Local Development Setup

Based on README files and TODO.md:
1. PostgreSQL must be running locally
2. Run migrations: `./database/scripts/db-migrate up`
3. Optionally load seed data: `psql "$DATABASE_URL" -f database/seeds/seed_placement_cell_dev.sql`
4. Web app: `cd placement-cell-web && bun install && bun dev`
5. Agent: `source .venv/bin/activate && pip install -r agents/requirements.txt && python -m src.main`

**Blocker noted in TODO.md:** The app has not been verified against a real migrated local database with working Clerk + LiveKit credentials.

**Confirmed by:** READMEs, TODO.md, `.env.example` files.

---

## 14. Security/Auth Considerations

### 14.1 Authentication

- **Clerk** handles all authentication (OAuth, email/password)
- **No password storage** in the application
- **Session management** via Clerk's middleware + SDK
- **Invitation flow** uses Clerk invitations API with fallback to manual token-based links

### 14.2 Authorization

| Layer | Mechanism |
|-------|-----------|
| Middleware | `clerkMiddleware` + `auth.protect()` blocks unauthenticated access |
| Page guards | `requirePageRole()` redirects unauthorized roles |
| API routes | Manual `resolveRequestContext()` + role checks per endpoint |
| Database | RLS policies (when transactions with RLS context are used) |

### 14.3 Identified Risks

1. **RLS bypass in read queries** - Many server queries use `query()` directly without `withTransaction()`, bypassing RLS. Authorization depends on application-level role checks being correct.
2. **No CSRF protection on API routes** - API routes accept POST without CSRF tokens (Next.js form actions have built-in protection, but raw API calls do not)
3. **Agent worker has unrestricted DB access** - The agent connects to PostgreSQL directly without RLS context (uses psycopg2 as superuser)
4. **LiveKit token grants are broad** - Participant tokens include `roomAdmin: true` and `roomCreate: true`, which may be more permissive than necessary for students
5. **Resume file size limit** (5MB) is enforced only in application code, not at the infrastructure level

---

## 15. Observability and Operations

### 15.1 Logging

- **Web app:** `console.error` / `console.warn` only - no structured logging framework
- **Agents:** Python `logging` with formatted output: `%(asctime)s %(levelname)s [placement-agent] %(message)s`

### 15.2 Analytics

- **PostHog** integration for client-side product analytics (EU endpoints, proxied through Next.js)
- **usage_events table** stores server-side events (aptitude completions, interview completions, invites, etc.)

### 15.3 Missing Observability

- No application performance monitoring (APM)
- No error tracking (Sentry, etc.)
- No health check endpoints
- No database query performance tracking
- No request tracing or correlation IDs
- No alerting or monitoring configuration

---

## 16. Testing

### 16.1 Test Coverage

The web app has **12 test files** covering:

| Test File | Domain |
|-----------|--------|
| `access.test.ts` | Role access control logic |
| `page-guards.test.ts` | Page guard redirects |
| `aptitude-scoring.test.ts` | Score calculation |
| `aptitude-effects.test.ts` | Post-submission readiness effects |
| `aptitude-attempt-submit-route.test.ts` | Attempt submission API |
| `admin-tests-assignments-route.test.ts` | Test assignment API |
| `placement-rls.test.ts` | RLS helper functions |
| `platform-imports-route.test.ts` | CSV import API |
| `platform-tenants-route.test.ts` | Tenant creation API |
| `readiness-trend-chart.test.ts` | Chart component |
| `slugify.test.ts` | Utility function |
| `setup.ts` | Test setup (mocks `server-only`) |

### 16.2 Testing Gaps

- No tests for the Python agents project
- No integration tests against a real database
- No end-to-end tests
- No load/performance tests
- Frontend component tests appear minimal (only readiness chart)
- LiveKit/interview flow has no test coverage

**Confirmed by:** `placement-cell-web/tests/` file listing, `vitest.config.mts`.

---

## 17. Risks, Technical Debt, and Architectural Concerns

### Critical

| Issue | Location | Impact | Recommendation |
|-------|----------|--------|----------------|
| **No deployment infrastructure** | Repository root | Cannot deploy to any environment | Add Dockerfile, docker-compose, and CI/CD pipeline |
| **Not verified against real environment** | TODO.md | Core flows may have runtime issues | Priority: run full app with real credentials |
| **RLS bypass in read queries** | `src/server/queries/*.ts` | Data isolation depends entirely on application code | Audit all queries; either always use transactions with RLS or confirm application-level checks are exhaustive |

### High

| Issue | Location | Impact | Recommendation |
|-------|----------|--------|----------------|
| **Both projects write to same tables** | `agents/src/db.py`, `src/server/queries/student.ts` | No ownership boundary; concurrent writes from web app and agent to `interview_sessions`, `readiness_snapshots` | Document ownership; consider event-driven handoff |
| **No structured logging** | Web app (`console.*`) | Cannot debug production issues | Add structured logging (pino or similar) |
| **No error tracking** | Entire system | Failures are invisible | Add Sentry or equivalent |
| **Agent has superuser DB access** | `agents/src/db.py` | No guardrails on what agent can read/write | Consider a dedicated DB role with limited permissions |
| **Gemini API key naming fragility** | `src/lib/resume-analyser/gemini.ts` | Three fallback env var names; easy to misconfigure | Standardize on one name |

### Medium

| Issue | Location | Impact | Recommendation |
|-------|----------|--------|----------------|
| **No shared package for DB types** | Cross-project | Type drift between Python and TypeScript | Consider shared schema definitions or codegen |
| **LiveKit token over-permissions** | `src/app/api/interviews/connection-details/route.ts` | Students get `roomAdmin` and `roomCreate` grants | Restrict to minimum required grants |
| **No health checks** | Both services | Cannot monitor liveness | Add `/api/health` endpoint and agent health reporting |
| **Empty content directories** | `src/content/aptitude/`, `src/content/interview-roles/` | Suggests planned but unimplemented file-based content | Remove or implement |
| **No pagination** | `src/server/queries/admin.ts`, `platform.ts` | All queries return full result sets | Add limit/offset for lists that will grow |
| **Manual SQL everywhere** | `src/server/queries/*.ts` | ~2000+ lines of hand-written SQL; maintenance burden | Acceptable for now but monitor for drift |

### Low

| Issue | Location | Impact | Recommendation |
|-------|----------|--------|----------------|
| **PostHog proxy rewrites** | `next.config.ts` | Hardcoded to EU endpoints | Make configurable if non-EU deployment needed |
| **Python agent has no tests** | `agents/` | Cannot verify agent behavior changes | Add unit tests for reporting logic at minimum |
| **Dev seed uses hardcoded UUIDs** | `database/seeds/` | Normal for dev seeds | No action needed |

---

## 18. Recommendations and Next Steps

### Immediate (Blocking Production)

1. **Validate against real environment** - Set up DATABASE_URL, Clerk, LiveKit, and run the full flow end-to-end
2. **Add deployment configuration** - Dockerfile for web app and agent, docker-compose for local development
3. **Add CI pipeline** - Type checking, linting, and tests on every push

### Short-Term (Before Production)

4. **Add structured logging** - Replace `console.*` with pino; add request IDs
5. **Add error tracking** - Integrate Sentry in both web app and agent
6. **Add health check endpoints** - `/api/health` for web app, heartbeat for agent
7. **Restrict LiveKit token grants** - Remove `roomAdmin` and `roomCreate` from student tokens
8. **Audit RLS coverage** - Verify all read paths either use transactions with RLS or have correct application-level authorization

### Medium-Term (Post-Launch)

9. **Add pagination** to admin/platform list queries
10. **Add agent tests** - Unit tests for report generation and normalization
11. **Consider a dedicated DB user for the agent** with limited permissions
12. **Add database connection monitoring** - Pool metrics, slow query logging
13. **Document deployment runbook** - Migration procedures, rollback, monitoring

---

## 19. Appendix: Important Files and Evidence Map

### Critical Path Files

| File | Role |
|------|------|
| `placement-cell-web/src/proxy.ts` | Auth middleware entry point |
| `placement-cell-web/src/server/services/request-context.ts` | Auth context resolution |
| `placement-cell-web/src/server/db/pool.ts` | Database connection management |
| `placement-cell-web/src/server/db/rls.ts` | RLS context injection |
| `placement-cell-web/src/app/api/interviews/connection-details/route.ts` | Interview session creation + LiveKit token |
| `agents/src/main.py` | Agent worker entry point |
| `agents/src/db.py` | Agent database operations |
| `agents/src/reporting.py` | Interview report generation |
| `database/migrations/V20260311_001__create_placement_schema.sql` | Full schema definition |
| `database/migrations/V20260311_003__add_placement_rls.sql` | All RLS policies |

### Configuration Files

| File | Purpose |
|------|---------|
| `placement-cell-web/package.json` | Web app dependencies and scripts |
| `placement-cell-web/next.config.ts` | Next.js configuration |
| `placement-cell-web/.env.example` | Web app environment template |
| `agents/.env.example` | Agent environment template |
| `agents/requirements.txt` | Python dependencies |
| `database/requirements.txt` | Migration runner dependency |

### Key Query Files

| File | Lines | Domain |
|------|-------|--------|
| `src/server/queries/student.ts` | ~1025 | Student aptitude, interviews, leaderboard, dashboard |
| `src/server/queries/admin.ts` | ~537 | College admin dashboard, students, analytics |
| `src/server/queries/platform.ts` | ~324 | Platform admin dashboard, colleges, imports |
| `src/server/queries/auth.ts` | ~153 | User identity sync, memberships |
| `src/server/queries/resume-analyser.ts` | ~143 | Resume analysis persistence |

### Service Files

| File | Purpose |
|------|---------|
| `src/server/services/tenants.ts` | Tenant CRUD, CSV import, admin invites |
| `src/server/services/invitations.ts` | Clerk invite + manual fallback |
| `src/server/services/analytics.ts` | Usage events + readiness snapshots |
| `src/server/services/aptitude-effects.ts` | Post-submission readiness recording |
