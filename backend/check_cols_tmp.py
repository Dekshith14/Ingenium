import asyncio
from sqlalchemy import text
from database import engine

async def main():
    async with engine.begin() as conn:
        res = await conn.execute(text("SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'coding_questions'"))
        for row in res.fetchall():
            print(row)

asyncio.run(main())
