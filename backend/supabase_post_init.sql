-- ============================================================================
-- supabase_post_init.sql
-- Idempotent database additions not emitted by SQLAlchemy Base.metadata.create_all()
-- Target: Fresh Supabase PostgreSQL (run AFTER init_supabase_schema.py)
-- Safe to run in Supabase SQL Editor or psql.
-- ============================================================================

-- 1. Auto-update updated_at trigger function
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- 2. updated_at triggers for users, profiles, and interviews
DROP TRIGGER IF EXISTS update_users_updated_at ON public.users;
CREATE TRIGGER update_users_updated_at
  BEFORE UPDATE ON public.users
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_profiles_updated_at ON public.profiles;
CREATE TRIGGER update_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_interviews_updated_at ON public.interviews;
CREATE TRIGGER update_interviews_updated_at
  BEFORE UPDATE ON public.interviews
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- 3. profiles.role CHECK constraint (idempotent)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'profiles_role_check'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_role_check
      CHECK (role IN ('candidate', 'recruiter', 'hiring_manager', 'admin'));
  END IF;
END
$$;

-- 4. Additional non-ORM indexes identified in the migration audit
CREATE INDEX IF NOT EXISTS idx_coding_test_cases_question_id
  ON public.coding_test_cases (question_id);

CREATE INDEX IF NOT EXISTS idx_candidate_submissions_interview_id
  ON public.candidate_submissions (interview_id);

CREATE INDEX IF NOT EXISTS idx_candidate_submissions_question_id
  ON public.candidate_submissions (question_id);

CREATE INDEX IF NOT EXISTS idx_interview_messages_question_id
  ON public.interview_messages (question_id);
