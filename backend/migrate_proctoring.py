"""
One-off migration script: add missing columns to proctoring tables.
Run with: python backend/migrate_proctoring.py
"""
import asyncio
import sys
import os
sys.path.insert(0, os.path.dirname(__file__))
from database import AsyncSessionLocal
from sqlalchemy import text


async def migrate():
    async with AsyncSessionLocal() as db:
        stmts = [
            # proctoring_sessions missing cols
            "ALTER TABLE proctoring_sessions ADD COLUMN IF NOT EXISTS max_warnings INTEGER DEFAULT 3",
            "ALTER TABLE proctoring_sessions ADD COLUMN IF NOT EXISTS termination_reason TEXT",
            "ALTER TABLE proctoring_sessions ADD COLUMN IF NOT EXISTS last_event_hash TEXT",
            "ALTER TABLE proctoring_sessions ADD COLUMN IF NOT EXISTS config_snapshot JSONB",
            "ALTER TABLE proctoring_sessions ADD COLUMN IF NOT EXISTS session_metadata JSONB",
            # proctoring_events missing cols
            "ALTER TABLE proctoring_events ADD COLUMN IF NOT EXISTS warning_contributed BOOLEAN DEFAULT FALSE",
            "ALTER TABLE proctoring_events ADD COLUMN IF NOT EXISTS metadata JSONB",
            "ALTER TABLE proctoring_events ADD COLUMN IF NOT EXISTS warning_number INTEGER",
            "ALTER TABLE proctoring_events ADD COLUMN IF NOT EXISTS review_status VARCHAR DEFAULT 'RECORDED'",
        ]
        for stmt in stmts:
            try:
                await db.execute(text(stmt))
                print(f"OK: {stmt[:60]}...")
            except Exception as e:
                print(f"SKIP ({e}): {stmt[:60]}...")

        # Migrate event_metadata -> metadata if column existed
        try:
            await db.execute(text(
                "UPDATE proctoring_events SET metadata = event_metadata "
                "WHERE metadata IS NULL AND event_metadata IS NOT NULL"
            ))
        except Exception:
            pass

        await db.commit()
        print("\nMigration complete!")

        # Show final columns
        res = await db.execute(text(
            "SELECT column_name, data_type FROM information_schema.columns "
            "WHERE table_name IN ('proctoring_sessions','proctoring_events','proctoring_configurations') "
            "ORDER BY table_name, column_name"
        ))
        rows = res.fetchall()
        current_table = None
        for row in rows:
            # We don't have table_name in this query - just show col/type
            print(f"  {row[0]}: {row[1]}")


if __name__ == "__main__":
    asyncio.run(migrate())
