# Placement Tutor - Architecture Summary

**Date:** 2026-03-29
**Full review:** [complete-architecture-review.md](./complete-architecture-review.md)

---

## What It Is

Placement Tutor is a **multi-tenant SaaS platform** for campus placement preparation at Indian colleges. Three core capabilities:

1. **Aptitude Testing** - Timed MCQ tests with scoring, weak-area tagging, and readiness tracking
2. **AI Mock Interviews** - Real-time voice interviews via LiveKit + Azure OpenAI (STT/LLM/TTS) with automated rubric-based reports
3. **Resume Analysis** - Gemini-powered PDF/DOCX resume scoring with ATS compatibility checks

Three user personas: **Platform Admins** (manage colleges), **College Admins** (manage students), **Students** (take tests, interviews, analyze resumes).

---

## System Architecture

```mermaid
graph TB
    subgraph "Client"
        Browser[Browser]
    end
    subgraph "placement-cell-web"
        NextJS[Next.js 16 App Router<br/>SSR + API Routes]
    end
    subgraph "agents"
        Worker[Python LiveKit Agent<br/>Voice Interview Worker]
    end
    subgraph "External Services"
        Clerk[Clerk Auth]
        LiveKit[LiveKit WebRTC]
        AzureOAI[Azure OpenAI<br/>STT / LLM / TTS]
        Gemini[Google Gemini]
        PostHog[PostHog Analytics]
    end
    subgraph "Data"
        PG[(PostgreSQL<br/>26 tables, RLS)]
    end

    Browser --> NextJS
    NextJS --> PG
    NextJS -->|LiveKit token| LiveKit
    LiveKit --> Worker
    Worker -->|Voice pipeline| AzureOAI
    Worker --> PG
    NextJS -->|Resume analysis| Gemini
    Browser --> Clerk
    Browser --> PostHog
```

---

## Project Breakdown

| Project | Stack | Role |
|---------|-------|------|
| `placement-cell-web` | Next.js 16, React 19, Bun, TypeScript, Tailwind CSS 4, node-pg | Full-stack web app (frontend + API routes) |
| `agents` | Python, LiveKit Agents SDK, Azure OpenAI, psycopg2, Pydantic | Voice interview worker |
| `database` | SQL migrations, custom Python runner | Schema (26 tables), seeds, RLS policies |

**No shared packages** between projects. They share only the PostgreSQL database.

---

## Key Technical Decisions

| Decision | Details |
|----------|---------|
| **No ORM** | All SQL is hand-written and parameterized (~2000 lines across query files) |
| **Row-Level Security** | Enabled on all 26 tables with 13 helper functions; context injected via `set_config()` per transaction |
| **Dual DB access** | Both the web app (node-pg) and agent worker (psycopg2) write directly to the same tables |
| **Clerk for auth** | External auth with internal user sync via `syncPlacementUserIdentity()` |
| **Multi-model AI** | Azure OpenAI for interviews (gpt-4o-transcribe, gpt-4.1-mini, gpt-4o-mini-tts), Google Gemini for resume analysis |
| **No client state library** | Server Components + React 19 form actions; no Redux/Zustand |
| **Standalone build** | Next.js `output: "standalone"` for containerized deployment |

---

## External Dependencies

| Service | Purpose | Used By |
|---------|---------|---------|
| Clerk | Authentication, invitations | Web app |
| LiveKit | WebRTC voice rooms | Web app (token gen), Agent (room join) |
| Azure OpenAI | STT, LLM, TTS for interviews | Agent only |
| Google Gemini | Resume analysis | Web app only |
| PostHog | Product analytics (EU) | Web app |
| PostgreSQL | Primary data store | Both projects |

---

## Database Schema

26 tables across 6 domains:

- **Identity & Access** (5): users, auth_identities, platform_admins, tenant_memberships, invites
- **Tenant & Org** (4): tenants, departments, batches, student_profiles
- **Aptitude** (7): question_banks, questions, tests, test_questions, assignments, attempts, answers
- **Interviews** (6): roles, rubrics, tenant_role_settings, sessions, turns, reports
- **Analytics** (3): readiness_snapshots, usage_events, import_batches
- **Resume** (1): resume_analyses

All tables have RLS enabled with service bypass, platform admin bypass, and tenant-scoped policies.

---

## API Surface

14 API endpoints across 4 domains:

- **Auth** (1): `/api/auth/bootstrap`
- **Aptitude** (3): attempts CRUD, answer saving, submission
- **Interviews** (3): connection details, session status GET/PATCH
- **Admin** (2): invites, test assignments
- **Platform** (3): imports, tenant creation, admin invites
- **Resume** (1): analysis
- **Tenant** (1): tenant selection

---

## Critical Risks

| Risk | Severity | Details |
|------|----------|---------|
| **No deployment infrastructure** | Critical | No Dockerfile, CI/CD, or cloud config exists |
| **Not verified end-to-end** | Critical | Never run against real Clerk + LiveKit + DB credentials |
| **RLS bypass in read queries** | Critical | Many queries run outside transactions, bypassing RLS entirely |
| **Dual DB writes without ownership boundaries** | High | Web app and agent both write to `interview_sessions`, `readiness_snapshots` |
| **No structured logging or error tracking** | High | Web app uses `console.*` only; no Sentry or equivalent |
| **Agent has superuser DB access** | High | No permission boundaries on the agent's database connection |
| **LiveKit token over-permissions** | Medium | Students get `roomAdmin` + `roomCreate` grants |
| **No pagination on list queries** | Medium | Admin/platform queries return full result sets |

---

## Testing Status

- **12 test files** in the web app (Vitest) covering auth, scoring, API routes, RLS, utilities
- **No tests** for the Python agent
- **No integration tests** against a real database
- **No end-to-end or load tests**

---

## Recommended Next Steps

### Before Production
1. Validate full flow against real credentials (Clerk, LiveKit, Azure OpenAI, PostgreSQL)
2. Add Dockerfile + docker-compose for both services
3. Add CI pipeline (type check, lint, test)
4. Add structured logging (pino) and error tracking (Sentry)
5. Add health check endpoints
6. Audit and fix RLS coverage gaps
7. Restrict LiveKit token grants for students

### Post-Launch
8. Add pagination to admin/platform list queries
9. Add agent unit tests (report generation, normalization)
10. Create dedicated DB role for the agent with limited permissions
11. Document deployment runbook and monitoring setup
