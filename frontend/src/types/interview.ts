export interface ProctoringSessionSummary {
  id: string;
  interview_id: string;
  candidate_name?: string | null;
  status: string;
  warning_count: number;
  max_warnings: number;
  termination_reason?: string | null;
  started_at?: string | null;
  ended_at?: string | null;
}

export interface ProctoringEventMetadata {
  video_offset_seconds?: number;
  evidence_snapshot?: string;
  [key: string]: unknown;
}

export interface ProctoringEventItem {
  id: string;
  session_id: string;
  event_type: string;
  severity: string;
  description?: string | null;
  warning_number?: number | null;
  metadata?: ProctoringEventMetadata | null;
  review_status: string;
  created_at?: string | null;
}

export interface ScoringStatusResponse {
  interview_id: string;
  scoring_status: "idle" | "queued" | "running" | "completed" | "failed" | string;
  scoring_error?: string | null;
  overall_score?: number | null;
  interview_status?: string | null;
}

export interface CompareCandidateItem {
  id: string;
  candidate_name: string;
  candidate_email?: string | null;
  job_role: string;
  status: string;
  current_round: string;
  overall_score: number | null;
  technical_score: number | null;
  coding_score: number | null;
  behavioral_score: number | null;
  ai_recommendation?: string | null;
  duration_seconds: number;
  passing_score_cutoff: number;
  passed_cutoff: boolean;
  categories: Record<string, number>;
  strengths: string[];
  weaknesses: string[];
  summary: string;
  proctoring: {
    warning_count: number;
    max_warnings: number;
    status: string;
  };
  coding: {
    challenges_submitted: number;
    passed_test_cases: number;
    total_test_cases: number;
    pass_rate: number | null;
    avg_score: number | null;
  };
  created_at?: string | null;
}

export interface CompareResponse {
  count: number;
  candidates: CompareCandidateItem[];
  cohort_summary: {
    average_overall_score: number | null;
    highest_overall_id: string | null;
    highest_technical_id: string | null;
    highest_coding_id: string | null;
    lowest_warnings_id: string | null;
  };
}

export interface DemoRequestItem {
  id: string;
  full_name: string;
  work_email: string;
  company: string;
  team_size: string;
  notes?: string | null;
  status: string;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface TeamMemberItem {
  id: string;
  email: string;
  full_name?: string | null;
  role: string;
  created_at?: string | null;
}

export interface TeamInviteResponse {
  email: string;
  role: string;
  invite_link: string;
  email_configured: boolean;
  email_dispatched: boolean;
  message: string;
}
