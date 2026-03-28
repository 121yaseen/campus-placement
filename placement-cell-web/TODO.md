# Placement Cell Web TODO

## Completed
- [x] Persist discovery and architecture plan docs
- [x] Scaffold standalone app and base architecture
- [x] Configure Bun, Next.js 16, React 19, Tailwind 4, Biome, and TypeScript
- [x] Add env validation, pooled DB helpers, Clerk provider, middleware, and protected route groups
- [x] Add PostHog provider and event helper layer
- [x] Create `placement` schema migration with tenant-scoped tables and indexes
- [x] Seed built-in aptitude content, interview roles, and rubric reference data
- [x] Add optional dev seed data for tenants, students, assignments, and reports
- [x] Build auth bootstrap, tenancy resolution, invite acceptance, and role guards
- [x] Build student dashboard, aptitude catalog, timed attempts, report pages, and interview launcher
- [x] Build college admin dashboard, student drill-down, interview review, invite flow, and test assignment flow
- [x] Build platform admin dashboard, tenant management, CSV student import, and import status page
- [x] Add `campus_interview` backend worker routing and local interview analysis persistence flow
- [x] Add README, `.env.example`, and initial Vitest coverage for shared helpers
- [x] Add deeper Vitest coverage for route handlers, role guards, readiness effects, and RLS helpers
- [x] Tune campus interview rubric analysis beyond the initial flat heuristic scorer
- [x] Add placement RLS helper functions and a follow-up migration for tenant-aware policies
- [x] Add student resume analyser with Gemini-backed scoring and saved analysis history

## Blocked By Environment
- [ ] Run the full app against a real migrated local database and Clerk project
- [ ] Verify the LiveKit to repo-local backend campus interview pipeline end to end in a live environment

Current blocker:
- `DATABASE_URL` is not set in this shell, and the new app does not have a real `.env.local` with working Clerk + database credentials, so live migration and runtime verification cannot be completed from this session alone.

## Deferred
- [ ] College-uploaded question banks
- [ ] Coding rounds
- [ ] TPO notices, drives, and eligibility filters
- [ ] B2C entitlement and checkout flows
- [ ] Tenant branding and white-label configuration UI
