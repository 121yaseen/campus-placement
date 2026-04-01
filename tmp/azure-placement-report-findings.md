# Azure Placement Report Findings

Temporary working note for aligning the repo with the production Azure voice-assessment report.

## Scope

- Repo: `/Users/muhammedyaseen/Development/placement-tutor`
- Report: `/Users/muhammedyaseen/Downloads/deep-research-report (2)_placement_optimizer.md`
- Goal: keep only the recommended production path, not the quick-prototype path.
- Chosen migration scope: `Option 1 - Interview System Only`

### In scope for this migration

- Voice interview transport/runtime
- Interview orchestration and deterministic control intents
- Transcript, scoring, reporting, and review workflow for interviews
- Interview-specific safety, observability, testing, and production hardening

### Out of scope for this migration

- Clerk auth and invite flows
- PostHog as the current product analytics layer
- Gemini-powered resume analysis
- Full-app Azure-only replacement outside the interview system

## Current repo snapshot

- The app is not Azure-only today.
- Current external stack:
  - `Clerk` auth: `/Users/muhammedyaseen/Development/placement-tutor/placement-cell-web/src/lib/env/server.ts:5`
  - `ClerkProvider` root wiring: `/Users/muhammedyaseen/Development/placement-tutor/placement-cell-web/src/app/layout.tsx:43`
  - `Clerk` route protection middleware: `/Users/muhammedyaseen/Development/placement-tutor/placement-cell-web/src/proxy.ts:13`
  - `Clerk` invite flow: `/Users/muhammedyaseen/Development/placement-tutor/placement-cell-web/src/server/services/invitations.ts:54`
  - `LiveKit` interview transport/tokening: `/Users/muhammedyaseen/Development/placement-tutor/placement-cell-web/src/app/api/interviews/connection-details/route.ts:1`
  - `PostHog` analytics: `/Users/muhammedyaseen/Development/placement-tutor/placement-cell-web/src/components/posthog-provider-core.tsx:1`
  - `PostHog` rewrite proxy: `/Users/muhammedyaseen/Development/placement-tutor/placement-cell-web/next.config.ts:8`
  - `Gemini` resume analysis: `/Users/muhammedyaseen/Development/placement-tutor/placement-cell-web/src/lib/resume-analyser/gemini.ts:1`
  - `Gemini` upload route: `/Users/muhammedyaseen/Development/placement-tutor/placement-cell-web/src/app/api/resume/analyse/route.ts:36`
- Interview worker currently uses Azure OpenAI directly for STT, LLM, and TTS inside a LiveKit agent session:
  - `/Users/muhammedyaseen/Development/placement-tutor/agents/src/main.py:128`
- Interview orchestration is prompt-first, not policy-first:
  - `/Users/muhammedyaseen/Development/placement-tutor/agents/src/agent.py:21`
- Scoring is a single-pass transcript-to-report LLM call with fallback heuristics:
  - `/Users/muhammedyaseen/Development/placement-tutor/agents/src/reporting.py:112`
  - `/Users/muhammedyaseen/Development/placement-tutor/agents/src/reporting.py:192`
- Transcript/report persistence is too thin for assessment-grade auditability:
  - turns table: `/Users/muhammedyaseen/Development/placement-tutor/database/migrations/V20260311_001__create_placement_schema.sql:331`
  - reports table: `/Users/muhammedyaseen/Development/placement-tutor/database/migrations/V20260311_001__create_placement_schema.sql:343`
- There is already a useful latency foundation:
  - speech metrics table: `/Users/muhammedyaseen/Development/placement-tutor/database/migrations/V20260329_001__add_interview_speech_metrics.sql:1`
  - platform tech-status page: `/Users/muhammedyaseen/Development/placement-tutor/placement-cell-web/src/app/(app)/platform/tech-status/page.tsx:1`

## Recommended changes I can implement in the repo

### 1. Replace the current speech subsystem with an assessment-grade one

- Refactor the agent away from direct LiveKit `openai.STT/TTS` usage and build a speech layer around Azure Speech features the report recommends:
  - detailed output
  - lexical + display forms
  - word timestamps
  - confidence-aware handling
  - diarisation-ready storage
  - phrase-list/session glossary injection
- This starts in:
  - `/Users/muhammedyaseen/Development/placement-tutor/agents/src/main.py:128`
  - `/Users/muhammedyaseen/Development/placement-tutor/agents/src/db.py:164`

### 2. Move interview logic from prompt-only to policy-first orchestration

- Add a deterministic interview state machine for:
  - question order
  - retries
  - repeat/clarify/pause/stop intents
  - explicit end-of-interview rules
- Keep the LLM for probing and phrasing, but move control flow into code.
- Main touchpoints:
  - `/Users/muhammedyaseen/Development/placement-tutor/agents/src/agent.py:21`
  - `/Users/muhammedyaseen/Development/placement-tutor/agents/src/main.py:347`

### 3. Expand transcript and session audit storage

- Extend the schema to persist:
  - speaker labels fit for diarisation
  - per-turn confidence summaries
  - word timestamps
  - lexical/display transcript variants
  - low-confidence flags
  - model deployment/version
  - prompt/policy version
  - review-required status
- Current schema is missing most of this:
  - `/Users/muhammedyaseen/Development/placement-tutor/database/migrations/V20260311_001__create_placement_schema.sql:314`
  - `/Users/muhammedyaseen/Development/placement-tutor/database/migrations/V20260311_001__create_placement_schema.sql:331`
  - `/Users/muhammedyaseen/Development/placement-tutor/database/migrations/V20260311_001__create_placement_schema.sql:343`

### 4. Rebuild scoring as a governed pipeline instead of one LLM pass

- Change report generation to structured rubric scoring with:
  - per-criterion evidence
  - confidence/uncertainty handling
  - insufficient-evidence states
  - disagreement/review routing
  - stored rubric version + scoring version
- Current baseline is too opaque:
  - `/Users/muhammedyaseen/Development/placement-tutor/agents/src/reporting.py:129`
  - `/Users/muhammedyaseen/Development/placement-tutor/agents/src/reporting.py:162`

### 5. Add grounding and exemplar-aware scoring hooks

- Create repo support for:
  - rubric document versioning
  - exemplar retrieval inputs
  - evidence span persistence
  - strict JSON score payloads
- The UI can then render why a score happened, not just the score.

### 6. Upgrade the report UI for auditability and review workflows

- Replace the current score-card-only report view with:
  - evidence-backed dimensions
  - transcript time ranges
  - low-confidence markers
  - review-required banners
  - scoring metadata
  - richer English assessment diagnostics
- Current report UI is readable but not audit-grade:
  - `/Users/muhammedyaseen/Development/placement-tutor/placement-cell-web/src/components/reports/interview-report-view.tsx:40`

### 7. Add safety and monitoring hooks inside the app

- Add structured server logging and trace IDs across:
  - session creation
  - transcript processing
  - scoring
  - report generation
  - latency samples
- Add explicit health endpoints and worker heartbeat status.
- Current repo gaps are already called out here:
  - `/Users/muhammedyaseen/Development/placement-tutor/docs/architecture/architecture-summary.md:125`

### 8. Add evaluation, regression, and load-test scaffolding

- Add:
  - agent unit tests
  - scoring regression fixtures
  - transcript/review snapshot tests
  - integration tests against the DB
  - load-test harness for voice latency targets
- The repo currently has no agent tests:
  - `/Users/muhammedyaseen/Development/placement-tutor/docs/architecture/architecture-summary.md:140`

### 9. Reduce current transport/auth risk even before full migration

- If the Azure-only migration is staged, tighten the current LiveKit permissions first.
- Current token grants are broader than needed:
  - `/Users/muhammedyaseen/Development/placement-tutor/placement-cell-web/src/app/api/interviews/connection-details/route.ts:19`

### 10. If Azure-only applies to the full product, replace non-Azure services across the web app

- Replace:
  - Clerk -> Entra External ID / Azure AD B2C
  - LiveKit -> Azure Communication Services calling/WebRTC
  - PostHog -> Azure Monitor / Application Insights instrumentation
  - Gemini resume path -> Azure Document Intelligence + Azure OpenAI/Azure AI Search based pipeline
- Current dependencies proving this scope:
  - `/Users/muhammedyaseen/Development/placement-tutor/docs/architecture/architecture-summary.md:83`
  - `/Users/muhammedyaseen/Development/placement-tutor/placement-cell-web/src/app/layout.tsx:43`
  - `/Users/muhammedyaseen/Development/placement-tutor/placement-cell-web/src/proxy.ts:13`
  - `/Users/muhammedyaseen/Development/placement-tutor/placement-cell-web/src/server/services/invitations.ts:54`
  - `/Users/muhammedyaseen/Development/placement-tutor/placement-cell-web/src/components/posthog-provider-core.tsx:20`
  - `/Users/muhammedyaseen/Development/placement-tutor/placement-cell-web/next.config.ts:8`
  - `/Users/muhammedyaseen/Development/placement-tutor/placement-cell-web/src/app/api/resume/analyse/route.ts:74`

## What depends on owner-side resources or decisions

### Azure resources and access

- Azure Speech resource(s)
- Azure OpenAI deployments
- Azure AI Search
- Azure AI Language / CLU
- Azure AI Content Safety
- Azure Monitor / Application Insights
- Azure Key Vault
- Azure Communication Services
- Entra External ID / Azure AD B2C
- Blob / ADLS storage for audio and artifacts

### Product and policy decisions

- Confirm whether Azure-only means:
  - interview stack only
  - or full app including auth, analytics, and resume analysis
- Confirm India-only residency expectations and retention windows.
- Confirm whether spoken-English scoring should include pronunciation scoring in production.
- Confirm who handles human review, appeals, and ambiguous-score escalation.
- Confirm target concurrency, latency SLA, and budget ceiling.

### Data needed from the business side

- Control-intent examples for deterministic routing.
- Phrase lists/domain glossaries by role, company, college, and skill track.
- Rubric exemplars for low/medium/high scoring answers.
- Gold-labeled sessions for scoring calibration and future fairness checks.
- Consent/notice copy for voice recording and transcript processing.

## Recommended sequence

1. Speech subsystem + transcript/audit schema
2. Policy-first orchestration + deterministic control intents
3. Grounded scoring + review-required pipeline
4. Report/admin UX upgrades
5. Observability, health, tests, and load/fairness evaluation
6. Full Azure-only dependency replacement across web app if in scope

## Explicitly not recommended for first production pass

- GPT Realtime as the main assessment loop
- Voice cloning
- Custom Speech training before enough real evaluation data exists
- Any scoring path that hides evidence or uncertainty
