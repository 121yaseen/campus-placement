#!/usr/bin/env python3
"""
Database migration runner for placement-tutor.

A SQL-first migration system with safety rails:
- Migration tracking via _migration_history table
- SHA-256 checksum validation
- PostgreSQL advisory lock (prevents concurrent execution)
- Configurable lock_timeout and statement_timeout
- Dangerous statement detection with explicit override
- Transactional by default, opt-out for non-transactional operations
- Up/down migration support

Usage:
    python db_migrate.py up                     # Apply all pending migrations
    python db_migrate.py up --to VERSION        # Apply up to specific version
    python db_migrate.py down N                 # Rollback N migrations
    python db_migrate.py status                 # Show migration status
    python db_migrate.py validate               # Validate checksums and order
    python db_migrate.py repair                 # Repair checksum mismatches
    python db_migrate.py baseline               # Mark all existing migrations as applied

Environment variables:
    DATABASE_URL                          # PostgreSQL connection string (required)
    MIGRATIONS_DIR                        # Migration files directory (default: database/migrations)
    MIGRATION_LOCK_TIMEOUT_MS             # Lock timeout in ms (default: 5000)
    MIGRATION_STATEMENT_TIMEOUT_MS        # Statement timeout in ms (default: 300000 = 5 min)
    MIGRATION_DANGEROUS_ALLOW             # Set to "true" to allow dangerous statements
"""

import argparse
import hashlib
import os
import re
import sys
import time
from pathlib import Path

try:
    import psycopg2
    import psycopg2.extras
except ImportError:
    print("Error: psycopg2 is required. Install it with: pip install psycopg2-binary")
    sys.exit(1)


# --- Constants ---

ADVISORY_LOCK_ID = 7_283_946_501  # Stable hash for the repo-local migration lock

MIGRATION_TABLE = "_migration_history"

MIGRATION_TABLE_DDL = f"""
CREATE TABLE IF NOT EXISTS {MIGRATION_TABLE} (
    version         TEXT PRIMARY KEY,
    filename        TEXT NOT NULL,
    checksum        TEXT NOT NULL,
    description     TEXT,
    applied_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    execution_ms    INTEGER,
    applied_by      TEXT DEFAULT current_user
);
"""

# Regex for migration filenames: V{date}_{seq}__{description}.sql
MIGRATION_PATTERN = re.compile(
    r"^V(\d{8})_(\d{3})__(.+)\.sql$"
)

# Regex for down migration filenames: U{date}_{seq}__{description}.sql
DOWN_MIGRATION_PATTERN = re.compile(
    r"^U(\d{8})_(\d{3})__(.+)\.sql$"
)

# Dangerous SQL patterns that require explicit override
DANGEROUS_PATTERNS = [
    (r"\bDROP\s+TABLE\b", "DROP TABLE"),
    (r"\bDROP\s+COLUMN\b", "DROP COLUMN"),
    (r"\bTRUNCATE\b", "TRUNCATE"),
    (r"\bDELETE\s+FROM\s+\w+\s*;", "DELETE FROM without WHERE"),
    (r"\bDROP\s+SCHEMA\b", "DROP SCHEMA"),
    (r"\bDROP\s+DATABASE\b", "DROP DATABASE"),
    (r"\bALTER\s+TYPE\s+\w+\s+RENAME\b", "ALTER TYPE RENAME"),
]

# Marker comment to opt out of transactional wrapping
NON_TRANSACTIONAL_MARKER = "-- migrate:no-transaction"


# --- Helpers ---

def compute_checksum(filepath: Path) -> str:
    """Compute SHA-256 checksum of a migration file."""
    content = filepath.read_bytes()
    return hashlib.sha256(content).hexdigest()


def parse_version(filename: str) -> str | None:
    """Extract version string from migration filename."""
    match = MIGRATION_PATTERN.match(filename)
    if match:
        return f"{match.group(1)}_{match.group(2)}"
    return None


def parse_description(filename: str) -> str | None:
    """Extract human-readable description from migration filename."""
    match = MIGRATION_PATTERN.match(filename)
    if match:
        return match.group(3).replace("_", " ")
    return None


def find_down_migration(migrations_dir: Path, version: str) -> Path | None:
    """Find a down migration file for a given version."""
    for f in migrations_dir.iterdir():
        if not f.is_file():
            continue
        match = DOWN_MIGRATION_PATTERN.match(f.name)
        if match and f"{match.group(1)}_{match.group(2)}" == version:
            return f
    return None


def detect_dangerous_statements(sql: str) -> list[str]:
    """Detect potentially dangerous SQL statements."""
    warnings = []
    # Strip comments before checking
    stripped = re.sub(r"--.*$", "", sql, flags=re.MULTILINE)
    stripped = re.sub(r"/\*.*?\*/", "", stripped, flags=re.DOTALL)
    for pattern, label in DANGEROUS_PATTERNS:
        if re.search(pattern, stripped, re.IGNORECASE):
            warnings.append(label)
    return warnings


def is_non_transactional(sql: str) -> bool:
    """Check if migration opts out of transactional wrapping."""
    return NON_TRANSACTIONAL_MARKER in sql


def discover_migrations(migrations_dir: Path) -> list[tuple[str, str, Path]]:
    """
    Discover and sort migration files.
    Returns list of (version, description, filepath) tuples sorted by version.
    """
    migrations = []
    for f in sorted(migrations_dir.iterdir()):
        if not f.is_file() or not MIGRATION_PATTERN.match(f.name):
            continue
        version = parse_version(f.name)
        description = parse_description(f.name)
        if version and description:
            migrations.append((version, description, f))
    # Sort by version (YYYYMMDD_NNN)
    migrations.sort(key=lambda x: x[0])
    return migrations


# --- Database Operations ---

class MigrationRunner:
    def __init__(self, database_url: str, migrations_dir: Path, lock_timeout_ms: int,
                 statement_timeout_ms: int, allow_dangerous: bool):
        self.database_url = database_url
        self.migrations_dir = migrations_dir
        self.lock_timeout_ms = lock_timeout_ms
        self.statement_timeout_ms = statement_timeout_ms
        self.allow_dangerous = allow_dangerous
        self._conn = None

    def _connect(self) -> psycopg2.extensions.connection:
        """Create a new database connection."""
        conn = psycopg2.connect(self.database_url)
        conn.autocommit = False
        return conn

    def _get_conn(self) -> psycopg2.extensions.connection:
        """Get or create the database connection."""
        if self._conn is None or self._conn.closed:
            self._conn = self._connect()
        return self._conn

    def _close(self):
        """Close the database connection."""
        if self._conn and not self._conn.closed:
            self._conn.close()

    def _acquire_lock(self, conn: psycopg2.extensions.connection):
        """Acquire advisory lock to prevent concurrent migration runs."""
        # Ensure no active transaction before changing autocommit
        if conn.info.transaction_status != psycopg2.extensions.TRANSACTION_STATUS_IDLE:
            conn.rollback()
        conn.autocommit = True
        cur = conn.cursor()
        cur.execute(f"SET lock_timeout = '{self.lock_timeout_ms}ms'")
        try:
            cur.execute("SELECT pg_advisory_lock(%s)", (ADVISORY_LOCK_ID,))
        except psycopg2.errors.LockNotAvailable:
            print("ERROR: Could not acquire migration lock. Another migration may be running.")
            sys.exit(1)
        finally:
            conn.autocommit = False

    def _release_lock(self, conn: psycopg2.extensions.connection):
        """Release advisory lock."""
        # Ensure no active transaction before changing autocommit
        if conn.info.transaction_status != psycopg2.extensions.TRANSACTION_STATUS_IDLE:
            conn.rollback()
        conn.autocommit = True
        cur = conn.cursor()
        cur.execute("SELECT pg_advisory_unlock(%s)", (ADVISORY_LOCK_ID,))
        conn.autocommit = False

    def _ensure_table(self, conn: psycopg2.extensions.connection):
        """Create the migration tracking table if it doesn't exist."""
        conn.autocommit = True
        cur = conn.cursor()
        cur.execute(MIGRATION_TABLE_DDL)
        conn.autocommit = False

    def _get_applied(self, conn: psycopg2.extensions.connection) -> dict[str, dict]:
        """Get all applied migrations from tracking table."""
        cur = conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor)
        cur.execute(f"SELECT version, filename, checksum, applied_at, execution_ms FROM {MIGRATION_TABLE} ORDER BY version")
        rows = cur.fetchall()
        return {row["version"]: dict(row) for row in rows}

    def _record_migration(self, conn: psycopg2.extensions.connection, version: str,
                          filename: str, checksum: str, description: str, execution_ms: int):
        """Record a successful migration in tracking table."""
        cur = conn.cursor()
        cur.execute(
            f"INSERT INTO {MIGRATION_TABLE} (version, filename, checksum, description, execution_ms) "
            f"VALUES (%s, %s, %s, %s, %s)",
            (version, filename, checksum, description, execution_ms)
        )

    def _remove_migration_record(self, conn: psycopg2.extensions.connection, version: str):
        """Remove a migration record (for rollback)."""
        cur = conn.cursor()
        cur.execute(f"DELETE FROM {MIGRATION_TABLE} WHERE version = %s", (version,))

    # --- Commands ---

    def cmd_up(self, target_version: str | None = None):
        """Apply pending migrations."""
        conn = self._get_conn()
        try:
            self._ensure_table(conn)
            self._acquire_lock(conn)

            applied = self._get_applied(conn)
            all_migrations = discover_migrations(self.migrations_dir)

            pending = [
                (v, d, p) for v, d, p in all_migrations
                if v not in applied and (target_version is None or v <= target_version)
            ]

            if not pending:
                print("No pending migrations.")
                self._release_lock(conn)
                return

            print(f"Found {len(pending)} pending migration(s):")
            for v, d, _ in pending:
                print(f"  {v} - {d}")
            print()

            for version, description, filepath in pending:
                sql = filepath.read_text()
                checksum = compute_checksum(filepath)

                # Check for dangerous statements
                dangers = detect_dangerous_statements(sql)
                if dangers and not self.allow_dangerous:
                    print(f"BLOCKED: {filepath.name} contains dangerous statements:")
                    for d in dangers:
                        print(f"  - {d}")
                    print("Set MIGRATION_DANGEROUS_ALLOW=true to override.")
                    self._release_lock(conn)
                    sys.exit(1)
                elif dangers:
                    print(f"WARNING: {filepath.name} contains dangerous statements (override active):")
                    for d in dangers:
                        print(f"  - {d}")

                non_tx = is_non_transactional(sql)
                start_time = time.time()

                if non_tx:
                    # Non-transactional: execute with autocommit
                    print(f"Applying (non-transactional): {filepath.name} ...", end=" ", flush=True)
                    # Ensure no active transaction before switching to autocommit
                    if conn.info.transaction_status != psycopg2.extensions.TRANSACTION_STATUS_IDLE:
                        conn.rollback()
                    conn.autocommit = True
                    cur = conn.cursor()
                    cur.execute(f"SET statement_timeout = '{self.statement_timeout_ms}ms'")
                    try:
                        cur.execute(sql)
                    except Exception as e:
                        print(f"FAILED")
                        print(f"  Error: {e}")
                        conn.autocommit = False
                        self._release_lock(conn)
                        sys.exit(1)
                    # Switch back for tracking record
                    conn.autocommit = False
                else:
                    # Transactional: wrap in BEGIN/COMMIT
                    print(f"Applying: {filepath.name} ...", end=" ", flush=True)
                    # Ensure clean transaction state
                    if conn.info.transaction_status != psycopg2.extensions.TRANSACTION_STATUS_IDLE:
                        conn.rollback()
                    cur = conn.cursor()
                    cur.execute(f"SET statement_timeout = '{self.statement_timeout_ms}ms'")
                    cur.execute(f"SET lock_timeout = '{self.lock_timeout_ms}ms'")
                    try:
                        cur.execute(sql)
                    except Exception as e:
                        conn.rollback()
                        print(f"FAILED")
                        print(f"  Error: {e}")
                        self._release_lock(conn)
                        sys.exit(1)

                elapsed_ms = int((time.time() - start_time) * 1000)

                # Record in tracking table (always transactional)
                self._record_migration(conn, version, filepath.name, checksum, description, elapsed_ms)
                conn.commit()

                print(f"OK ({elapsed_ms}ms)")

            self._release_lock(conn)
            print(f"\nAll {len(pending)} migration(s) applied successfully.")

        except Exception as e:
            print(f"\nFatal error: {e}")
            try:
                self._release_lock(conn)
            except Exception:
                pass
            sys.exit(1)
        finally:
            self._close()

    def cmd_down(self, steps: int):
        """Rollback N migrations."""
        conn = self._get_conn()
        try:
            self._ensure_table(conn)
            self._acquire_lock(conn)

            applied = self._get_applied(conn)
            if not applied:
                print("No migrations to rollback.")
                self._release_lock(conn)
                return

            # Get the last N applied versions
            sorted_versions = sorted(applied.keys(), reverse=True)
            to_rollback = sorted_versions[:steps]

            if not to_rollback:
                print("Nothing to rollback.")
                self._release_lock(conn)
                return

            print(f"Rolling back {len(to_rollback)} migration(s):")
            for v in to_rollback:
                info = applied[v]
                print(f"  {v} - {info['filename']}")
            print()

            for version in to_rollback:
                info = applied[version]
                down_file = find_down_migration(self.migrations_dir, version)

                if down_file is None:
                    print(f"ERROR: No down migration found for {version} ({info['filename']})")
                    print(f"  Expected: U{version}__{info['filename'].split('__', 1)[1] if '__' in info['filename'] else 'unknown.sql'}")
                    self._release_lock(conn)
                    sys.exit(1)

                sql = down_file.read_text()
                non_tx = is_non_transactional(sql)
                start_time = time.time()

                print(f"Reverting: {down_file.name} ...", end=" ", flush=True)

                if non_tx:
                    if conn.info.transaction_status != psycopg2.extensions.TRANSACTION_STATUS_IDLE:
                        conn.rollback()
                    conn.autocommit = True
                    cur = conn.cursor()
                    cur.execute(f"SET statement_timeout = '{self.statement_timeout_ms}ms'")
                    try:
                        cur.execute(sql)
                    except Exception as e:
                        print(f"FAILED")
                        print(f"  Error: {e}")
                        conn.autocommit = False
                        self._release_lock(conn)
                        sys.exit(1)
                    conn.autocommit = False
                else:
                    if conn.info.transaction_status != psycopg2.extensions.TRANSACTION_STATUS_IDLE:
                        conn.rollback()
                    cur = conn.cursor()
                    cur.execute(f"SET statement_timeout = '{self.statement_timeout_ms}ms'")
                    try:
                        cur.execute(sql)
                    except Exception as e:
                        conn.rollback()
                        print(f"FAILED")
                        print(f"  Error: {e}")
                        self._release_lock(conn)
                        sys.exit(1)

                self._remove_migration_record(conn, version)
                conn.commit()

                elapsed_ms = int((time.time() - start_time) * 1000)
                print(f"OK ({elapsed_ms}ms)")

            self._release_lock(conn)
            print(f"\nRolled back {len(to_rollback)} migration(s) successfully.")

        except Exception as e:
            print(f"\nFatal error: {e}")
            try:
                self._release_lock(conn)
            except Exception:
                pass
            sys.exit(1)
        finally:
            self._close()

    def cmd_status(self):
        """Show migration status."""
        conn = self._get_conn()
        try:
            self._ensure_table(conn)
            applied = self._get_applied(conn)
            all_migrations = discover_migrations(self.migrations_dir)

            print(f"Migration Status ({len(applied)} applied, {len(all_migrations)} total)")
            print("-" * 80)
            print(f"{'Version':<16} {'Status':<10} {'Description':<35} {'Applied At':<20}")
            print("-" * 80)

            for version, description, filepath in all_migrations:
                if version in applied:
                    info = applied[version]
                    applied_at = info["applied_at"].strftime("%Y-%m-%d %H:%M") if info["applied_at"] else "?"
                    print(f"{version:<16} {'APPLIED':<10} {description[:35]:<35} {applied_at:<20}")
                else:
                    print(f"{version:<16} {'PENDING':<10} {description[:35]:<35} {'':<20}")

            # Check for applied migrations not in filesystem
            file_versions = {v for v, _, _ in all_migrations}
            orphaned = [v for v in applied if v not in file_versions]
            if orphaned:
                print()
                print("WARNING: Applied migrations not found in filesystem:")
                for v in sorted(orphaned):
                    print(f"  {v} - {applied[v]['filename']}")

        finally:
            self._close()

    def cmd_validate(self):
        """Validate migration checksums and ordering."""
        conn = self._get_conn()
        errors = []
        try:
            self._ensure_table(conn)
            applied = self._get_applied(conn)
            all_migrations = discover_migrations(self.migrations_dir)

            print("Validating migrations...")

            # Check checksums for applied migrations
            for version, description, filepath in all_migrations:
                if version in applied:
                    current_checksum = compute_checksum(filepath)
                    stored_checksum = applied[version]["checksum"]
                    if current_checksum != stored_checksum:
                        errors.append(
                            f"Checksum mismatch for {filepath.name}: "
                            f"stored={stored_checksum[:12]}... current={current_checksum[:12]}..."
                        )

            # Check for applied migrations not in filesystem
            file_versions = {v for v, _, _ in all_migrations}
            for v in applied:
                if v not in file_versions:
                    errors.append(f"Applied migration {v} ({applied[v]['filename']}) not found in filesystem")

            # Check ordering (no gaps in sequence within same date)
            versions_by_date: dict[str, list[int]] = {}
            for version, _, _ in all_migrations:
                date_part, seq_part = version.split("_", 1)
                versions_by_date.setdefault(date_part, []).append(int(seq_part))
            for date_part, seqs in versions_by_date.items():
                seqs.sort()
                for i, seq in enumerate(seqs):
                    if seq != i + 1:
                        errors.append(f"Sequence gap on {date_part}: expected {i+1:03d}, found {seq:03d}")

            if errors:
                print(f"\nValidation FAILED ({len(errors)} error(s)):")
                for err in errors:
                    print(f"  - {err}")
                sys.exit(1)
            else:
                print(f"Validation passed. {len(applied)}/{len(all_migrations)} migrations applied.")

        finally:
            self._close()

    def cmd_repair(self):
        """Repair checksum mismatches by updating stored checksums to match files."""
        conn = self._get_conn()
        try:
            self._ensure_table(conn)
            self._acquire_lock(conn)
            applied = self._get_applied(conn)
            all_migrations = discover_migrations(self.migrations_dir)
            repaired = 0

            for version, description, filepath in all_migrations:
                if version in applied:
                    current_checksum = compute_checksum(filepath)
                    stored_checksum = applied[version]["checksum"]
                    if current_checksum != stored_checksum:
                        cur = conn.cursor()
                        cur.execute(
                            f"UPDATE {MIGRATION_TABLE} SET checksum = %s WHERE version = %s",
                            (current_checksum, version)
                        )
                        print(f"Repaired checksum for {filepath.name}")
                        repaired += 1

            conn.commit()
            self._release_lock(conn)

            if repaired:
                print(f"\nRepaired {repaired} checksum(s).")
            else:
                print("No repairs needed.")

        finally:
            self._close()

    def cmd_baseline(self):
        """Mark all existing migration files as applied without executing them."""
        conn = self._get_conn()
        try:
            self._ensure_table(conn)
            self._acquire_lock(conn)

            applied = self._get_applied(conn)
            all_migrations = discover_migrations(self.migrations_dir)

            baselined = 0
            for version, description, filepath in all_migrations:
                if version not in applied:
                    checksum = compute_checksum(filepath)
                    self._record_migration(conn, version, filepath.name, checksum, description, 0)
                    print(f"Baselined: {filepath.name}")
                    baselined += 1

            conn.commit()
            self._release_lock(conn)

            if baselined:
                print(f"\nBaselined {baselined} migration(s).")
            else:
                print("All migrations already tracked. Nothing to baseline.")

        finally:
            self._close()

    def cmd_reset(self):
        """Drop and recreate the migration tracking table. DEV ONLY."""
        conn = self._get_conn()
        try:
            conn.autocommit = True
            cur = conn.cursor()
            cur.execute(f"DROP TABLE IF EXISTS {MIGRATION_TABLE}")
            cur.execute(MIGRATION_TABLE_DDL)
            conn.autocommit = False
            print(f"Migration tracking table '{MIGRATION_TABLE}' has been reset.")
        finally:
            self._close()


# --- CLI ---

def main():
    parser = argparse.ArgumentParser(
        description="Database migration runner for placement-tutor",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=__doc__
    )
    subparsers = parser.add_subparsers(dest="command", help="Migration command")

    # up
    up_parser = subparsers.add_parser("up", help="Apply pending migrations")
    up_parser.add_argument("--to", dest="target", help="Apply up to this version (YYYYMMDD_NNN)")

    # down
    down_parser = subparsers.add_parser("down", help="Rollback migrations")
    down_parser.add_argument("steps", type=int, help="Number of migrations to rollback")

    # status
    subparsers.add_parser("status", help="Show migration status")

    # validate
    subparsers.add_parser("validate", help="Validate checksums and ordering")

    # repair
    subparsers.add_parser("repair", help="Repair checksum mismatches")

    # baseline
    subparsers.add_parser("baseline", help="Mark all migrations as applied (for existing databases)")

    # reset (dev only)
    subparsers.add_parser("reset", help="Reset migration tracking table (DEV ONLY)")

    args = parser.parse_args()

    if not args.command:
        parser.print_help()
        sys.exit(1)

    # Configuration from environment
    database_url = os.environ.get("DATABASE_URL")
    if not database_url:
        database_url = os.environ.get("SUPABASE_CONNECTION_STRING")
    if not database_url:
        print("Error: DATABASE_URL or SUPABASE_CONNECTION_STRING environment variable is required.")
        sys.exit(1)

    # Resolve migrations directory
    migrations_dir_env = os.environ.get("MIGRATIONS_DIR")
    if migrations_dir_env:
        migrations_dir = Path(migrations_dir_env)
    else:
        # Default: database/migrations relative to this script
        script_dir = Path(__file__).resolve().parent
        migrations_dir = script_dir.parent / "migrations"

    if not migrations_dir.is_dir():
        print(f"Error: Migrations directory not found: {migrations_dir}")
        sys.exit(1)

    lock_timeout_ms = int(os.environ.get("MIGRATION_LOCK_TIMEOUT_MS", "5000"))
    statement_timeout_ms = int(os.environ.get("MIGRATION_STATEMENT_TIMEOUT_MS", "300000"))
    allow_dangerous = os.environ.get("MIGRATION_DANGEROUS_ALLOW", "").lower() == "true"

    runner = MigrationRunner(
        database_url=database_url,
        migrations_dir=migrations_dir,
        lock_timeout_ms=lock_timeout_ms,
        statement_timeout_ms=statement_timeout_ms,
        allow_dangerous=allow_dangerous,
    )

    if args.command == "up":
        runner.cmd_up(target_version=args.target)
    elif args.command == "down":
        runner.cmd_down(steps=args.steps)
    elif args.command == "status":
        runner.cmd_status()
    elif args.command == "validate":
        runner.cmd_validate()
    elif args.command == "repair":
        runner.cmd_repair()
    elif args.command == "baseline":
        runner.cmd_baseline()
    elif args.command == "reset":
        runner.cmd_reset()


if __name__ == "__main__":
    main()
