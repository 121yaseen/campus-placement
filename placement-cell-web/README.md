# Placement Cell Web

Standalone Next.js application for a B2B campus placement preparation platform. It now runs alongside repo-local database and LiveKit worker modules under the same repository root.

## Stack

- Next.js 16 with App Router
- React 19
- TypeScript
- Tailwind CSS 4
- Bun for local scripts
- Clerk for auth
- PostgreSQL via `pg`
- PostHog for analytics
- LiveKit for live AI interviews

## What is implemented

- Role-based shells for `student`, `college_admin`, and `platform_admin`
- Tenant-aware request context and route protection
- Invite acceptance and active tenant selection
- Student dashboard, aptitude catalog, timed attempt flow, reports, and interview launcher
- Student resume analyser with PDF or DOCX upload, ATS scoring, JD match feedback, and saved history
- College admin dashboards, student drill-down, test assignment, and invite flows
- Platform admin dashboards, tenant creation, and CSV-driven student import
- Placement domain schema, reference seed data, and dev seed data
- Campus interview integration points for the repo-local LiveKit worker and transcript-backed report generation

## Repository touchpoints

- App: `placement-cell-web/`
- Migrations: `database/migrations/`
- Dev seed: `database/seeds/seed_placement_cell_dev.sql`
- LiveKit worker: `backend/src/`
- Migration tooling: `database/scripts/`

## Environment

Copy `.env.example` to `.env.local` and set the required values.

Required app variables:

- `NEXT_PUBLIC_APP_URL`
- `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`
- `CLERK_SECRET_KEY`
- `DATABASE_URL`
- `LIVEKIT_URL`
- `LIVEKIT_API_KEY`
- `LIVEKIT_API_SECRET`
- `GEMINI_API_KEY` or `GOOGLE_API_KEY` for resume analysis

Optional but recommended:

- `NEXT_PUBLIC_POSTHOG_KEY`
- `NEXT_PUBLIC_POSTHOG_HOST`

The backend worker has its own env file under `backend/.env` and connects to the same database and LiveKit project as the app.

## Local setup

1. Apply database migrations from the repo root.
2. Optionally load the placement dev seed.
3. Install dependencies for the new app.
4. Start the app.

```bash
cd /Users/muhammedyaseen/Development/placement-tutor
python3 -m venv .venv
source .venv/bin/activate
pip install -r database/requirements.txt
./database/scripts/db-migrate up

psql "$DATABASE_URL" -f /Users/muhammedyaseen/Development/placement-tutor/database/seeds/seed_placement_cell_dev.sql

cd /Users/muhammedyaseen/Development/placement-tutor/placement-cell-web
bun install
bun run dev

cd /Users/muhammedyaseen/Development/placement-tutor/backend
source ../.venv/bin/activate
pip install -r requirements.txt
python -m src.main
```

The app runs at [http://localhost:3000](http://localhost:3000) by default.

## Development commands

```bash
bun run dev
bun run typecheck
bun run lint
bun run test
bun run build
```

## Data model notes

- Placement domain data is isolated in the `placement` schema.
- Every tenant-scoped table stores `tenant_id`.
- Built-in aptitude content is seeded now, while tenant-owned banks are modeled for later expansion.
- Interview sessions capture rubric versioning so reports remain stable even if rubric content changes later.

## Interview flow

1. The web app creates a `placement.interview_sessions` row and a LiveKit token.
2. Room metadata sets `sessionType=campus_interview` plus the role and rubric context.
3. The repo-local LiveKit worker joins the room with an Azure OpenAI `STT -> LLM -> TTS` pipeline.
4. The worker captures committed conversation turns from the agent session.
5. The worker writes normalized `interview_turns`, `interview_reports`, and readiness snapshots back into the placement schema.

The UI treats interview reports as asynchronous and supports `processing`, `completed`, and `failed` states.

## Testing

Current automated coverage focuses on pure helpers used by the aptitude and tenant setup flows. Route-handler and guard coverage are still limited and should be extended next.

## Deferred scope

These are intentionally modeled but not fully shipped in this MVP:

- College-uploaded question banks
- Coding rounds
- TPO notices, drives, and eligibility workflows
- B2C purchase and entitlement flows
- Tenant branding and white-label controls

## Known limitations

- Clerk invitation delivery depends on the active Clerk project email configuration.
- Interview reports fall back to a conservative synthesis path if the structured report generation call fails after transcript capture.
- CSV import is platform-admin-only in MVP.
