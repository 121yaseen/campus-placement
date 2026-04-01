# Placement Database

Repo-local database module for `placement-tutor`.

## Contents

- `migrations/`
  Placement-only schema and follow-up migrations required by `placement-cell-web`
- `seeds/seed_placement_cell_dev.sql`
  Optional development seed for a demo tenant, users, assignments, sessions, reports, and analytics
- `scripts/db-migrate`
  Shell wrapper for the SQL-first migration runner
- `scripts/db_migrate.py`
  Migration runner with checksum validation, advisory locks, status, baseline, repair, and rollback support when matching `U*.sql` files exist
- `requirements.txt`
  Minimal Python dependency for the migration runner

## Required migrations

These are the only placement migrations carried over from the old repo:

- `V20260311_001__create_placement_schema.sql`
- `V20260311_002__seed_placement_reference_data.sql`
- `V20260311_003__add_placement_rls.sql`
- `V20260316_001__add_placement_resume_analyses.sql`
- `V20260322_001__add_placement_english_assessment_role.sql`
- `V20260329_001__add_interview_speech_metrics.sql`
- `V20260329_002__add_interview_speech_metrics_rls.sql`
- `V20260329_003__add_tech_status_probes.sql`
- `V20260329_004__add_tech_status_probes_rls.sql`

## Usage

```bash
cd /Users/muhammedyaseen/Development/placement-tutor
python3 -m venv .venv
source .venv/bin/activate
pip install -r database/requirements.txt

export DATABASE_URL='postgresql://postgres:postgres@localhost:5432/placement_tutor'
./database/scripts/db-migrate status
./database/scripts/db-migrate up
```

To load the optional development seed:

```bash
psql "$DATABASE_URL" -f /Users/muhammedyaseen/Development/placement-tutor/database/seeds/seed_placement_cell_dev.sql
```

## Notes

- `db-migrate down` works when a matching `U*.sql` file exists for an applied migration.
- The placement migrations are SQL-first and independent of the old repo after this extraction.
- `DATABASE_URL` is the preferred environment variable. `SUPABASE_CONNECTION_STRING` is also accepted for compatibility.
