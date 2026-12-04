"""
init_supabase_schema.py — Safe, one-time schema initialization for fresh PostgreSQL / Supabase.

Reuses `engine` from `database.py` and `Base` + all ORM models from `models.py`.
Does NOT execute CREATE DATABASE, drop/truncate tables, or run legacy migrations.

Usage (from backend/):
    python init_supabase_schema.py
"""
import asyncio
import os
import sys

BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from sqlalchemy import text  # type: ignore

from database import engine  # type: ignore
from models import (  # noqa: F401 - register all 13 ORM models with Base.metadata
    Base,
    CandidateSubmission,
    CodeSubmission,
    CodingQuestion,
    CodingResult,
    CodingTestCase,
    Interview,
    InterviewMessage,
    InterviewQuestion,
    ProctoringConfiguration,
    ProctoringEvent,
    ProctoringSession,
    Profile,
    User,
)


async def initialize_schema() -> None:
    expected_tables = sorted(Base.metadata.tables.keys())
    print(f"Registered ORM tables ({len(expected_tables)}): {', '.join(expected_tables)}")

    try:
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)

            result = await conn.execute(
                text(
                    "SELECT table_name FROM information_schema.tables "
                    "WHERE table_schema = 'public' AND table_type = 'BASE TABLE' "
                    "ORDER BY table_name;"
                )
            )
            existing_tables = [row[0] for row in result.fetchall()]

        missing = [t for t in expected_tables if t not in existing_tables]
        print(f"\nConfirmed public tables in database ({len(existing_tables)}):")
        for name in existing_tables:
            marker = "[ORM]" if name in expected_tables else "[OTHER]"
            print(f"  - {name} {marker}")

        if missing:
            raise RuntimeError(
                f"Schema initialization incomplete; missing tables: {', '.join(missing)}"
            )

        print("\nSchema initialization completed successfully.")
    finally:
        await engine.dispose()


def main() -> int:
    try:
        asyncio.run(initialize_schema())
        return 0
    except Exception as exc:
        print(f"ERROR: Schema initialization failed: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
