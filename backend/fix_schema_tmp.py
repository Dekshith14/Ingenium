import asyncio
from sqlalchemy import text
from database import engine
from models import Base

async def main():
    print("Fixing database tables...")
    async with engine.begin() as conn:
        try:
            print("Dropping coding_questions CASCADE...")
            await conn.execute(text("DROP TABLE IF EXISTS coding_questions CASCADE"))
        except Exception as e:
            print("Error dropping coding_questions:", e)
        
        try:
            print("Dropping coding_test_cases CASCADE...")
            await conn.execute(text("DROP TABLE IF EXISTS coding_test_cases CASCADE"))
        except Exception as e:
            print("Error dropping coding_test_cases:", e)

        try:
            print("Dropping candidate_submissions CASCADE...")
            await conn.execute(text("DROP TABLE IF EXISTS candidate_submissions CASCADE"))
        except Exception as e:
            print("Error dropping candidate_submissions:", e)

        try:
            print("Dropping coding_results CASCADE...")
            await conn.execute(text("DROP TABLE IF EXISTS coding_results CASCADE"))
        except Exception as e:
            print("Error dropping coding_results:", e)
            
        print("Recreating all missing tables from models...")
        # Since we use async engine, we run sync pass for create_all
        await conn.run_sync(Base.metadata.create_all)

    print("DB fix complete!")

if __name__ == "__main__":
    asyncio.run(main())
