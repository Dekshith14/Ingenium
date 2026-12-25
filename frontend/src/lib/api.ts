/**
 * src/lib/api.ts — Local backend API layer.
 *
 * All Supabase calls (supabase.from / supabase.functions.invoke / direct fetch)
 * are replaced with calls to the local FastAPI backend via the shim client
 * or direct REST calls to VITE_API_BASE_URL.
 *
 * The public function signatures are 100% preserved so no page/component changes.
 */
import { supabase, createClient, getStoredToken } from "@/integrations/backend/client";
import type {
  CompareResponse,
  DemoRequestItem,
  ProctoringEventItem,
  ProctoringSessionSummary,
  ScoringStatusResponse,
  TeamInviteResponse,
  TeamMemberItem,
} from "@/types/interview";

const BASE = import.meta.env.VITE_API_URL ?? import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8000";

// ── Candidate client (token-based, no JWT) ─────────────────────────────────

function candidateClient(token: string) {
  return createClient(BASE, "local-dev-key", {
    global: { headers: { "x-invite-token": token } },
  });
}

// ── Shared fetch with current JWT token ────────────────────────────────────

async function authFetch(path: string, options: RequestInit = {}) {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string>),
  };
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const res = await fetch(`${BASE}${path}`, { ...options, headers });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    let msg = res.statusText;
    if (typeof err.detail === "string") {
      msg = err.detail;
    } else if (Array.isArray(err.detail) && err.detail.length > 0) {
      msg = err.detail.map((d: any) => d.msg || JSON.stringify(d)).join(", ");
    } else if (err.detail && typeof err.detail === "object") {
      msg = err.detail.message || JSON.stringify(err.detail);
    } else if (typeof err.error === "string") {
      msg = err.error;
    } else if (err.error && typeof err.error === "object") {
      msg = err.error.message || JSON.stringify(err.error);
    }

    if (res.status === 401) {
      await supabase.auth.signOut();
    }
    throw new Error(msg);
  }
  return res.json();
}

// ═══════════════════════════════════════════════════════════════════════════
// Recruiter: JD-based workflow
// ═══════════════════════════════════════════════════════════════════════════

export async function createInterviewFromJD(
  jdText: string,
  options?: {
    jobRole?: string;
    experienceMin?: string;
    experienceMax?: string;
    skills?: string[];
    settings?: Record<string, any>;
  }
) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Not authenticated");

  const inviteToken = crypto.randomUUID();

  // Try to derive a meaningful role from the first line or common role keywords
  let derivedRole = options?.jobRole?.trim() || "Software Engineer";
  if (!options?.jobRole && jdText && jdText.trim()) {
    const firstLine = jdText.trim().split("\n")[0].replace(/^#+\s*/, "").trim();
    if (firstLine.length > 3 && firstLine.length < 50 && !firstLine.toLowerCase().includes("description")) {
      derivedRole = firstLine;
    } else {
      const match = jdText.match(/(?:Role|Position|Title|Job Title)[:\s]+([^\n\r]+)/i);
      if (match && match[1]?.trim()) {
        derivedRole = match[1].trim().substring(0, 50);
      }
    }
  }

  const expString = options?.experienceMin || options?.experienceMax
    ? `${options.experienceMin || 0}-${options.experienceMax || ''} yrs`
    : null;

  const { data, error } = await supabase
    .from("interviews")
    .insert({
      user_id: user.id,
      candidate_name: "",
      candidate_email: "",
      candidate_experience: expString,
      job_role: derivedRole,
      status: "pending",
      current_round: "technical",
      invite_token: inviteToken,
      jd_file_path: jdText.substring(0, 500),
      structured_memory: {
        ...(options?.settings || {}),
        skills: options?.skills || [],
        experience_min: options?.experienceMin,
        experience_max: options?.experienceMax,
      },
    } as any)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function generateQuestions(
  interviewId: string,
  jdText: string,
  mode?: string,
  hint?: string,
  count?: number
) {
  const { data, error } = await supabase.functions.invoke("generate-questions", {
    body: { interview_id: interviewId, jd_text: jdText, mode, hint, count },
  });
  if (error) throw error;
  return data;
}

export async function updateQuestionSelection(interviewId: string, questions: any[]) {
  for (const q of questions) {
    const isCoding = q.question_type === "coding" || q.type === "coding";
    const isNew = String(q.id).startsWith("custom_") || String(q.id).startsWith("coding_custom_") || q.isCustom || q.isNew;
    
    if (isNew) {
      if (isCoding) {
        await createCodingQuestion({
          interview_id: interviewId,
          title: q.question_text || q.title || "Coding Challenge",
          difficulty: q.difficulty || "medium",
          description: q.description || q.question_text || "",
          constraints: q.constraints || "",
          starter_code: q.starter_code || {},
          test_cases: (q.test_cases || []).map((tc: any) => ({
            input: tc.input || "",
            expected_output: tc.expected_output || tc.expectedOutput || "",
            is_hidden: tc.is_hidden || false,
          })),
        });
      } else {
        await createInterviewQuestion({
          interview_id: interviewId,
          question_text: q.question_text || "",
          question_type: q.question_type || "technical",
          difficulty: q.difficulty || "medium",
          ideal_answer: q.ideal_answer || "",
          selected: q.selected !== false,
        });
      }
    } else {
      if (isCoding) {
        await authFetch(`/rest/v1/coding_questions/${q.id}`, {
          method: "PATCH",
          body: JSON.stringify({
            selected: q.selected,
            title: q.question_text || q.title,
            description: q.description,
            difficulty: q.difficulty,
            constraints: q.constraints,
            test_cases: q.test_cases,
          }),
        });
      } else {
        await authFetch(`/rest/v1/interview_questions/${q.id}`, {
          method: "PATCH",
          body: JSON.stringify({
            selected: q.selected,
            question_text: q.question_text,
            difficulty: q.difficulty,
            ideal_answer: q.ideal_answer,
          }),
        });
      }
    }
  }
}

export async function getInterviewQuestions(interviewId: string, selectedOnly: boolean = false) {
  let query = (supabase as any)
    .from("interview_questions")
    .select("*")
    .eq("interview_id", interviewId);
  if (selectedOnly) {
    query = query.eq("selected", true);
  }
  const { data, error } = await query.order("order_index", { ascending: true });
  if (error) throw error;
  return data;
}

export async function updateInterviewSettings(
  interviewId: string,
  settings: {
    duration_minutes?: number;
    current_round?: string;
    schedule?: {
      enabled: boolean;
      start_time?: string;
      end_time?: string;
      timezone?: string;
    } | null;
    proctoring?: {
      active: boolean;
      strike_limit?: string;
      require_camera?: boolean;
      tab_switch_alert?: boolean;
      block_copy_paste?: boolean;
      record_video?: boolean;
    };
    passing_score_cutoff?: number;
    skills?: string[];
    experience_min?: string;
    experience_max?: string;
    hint?: string;
  }
) {
  return authFetch(`/rest/v1/interviews/${interviewId}`, {
    method: "PATCH",
    body: JSON.stringify(settings),
  });
}

export async function generateInterviewLink(interviewId: string) {
  const { data, error } = await supabase
    .from("interviews")
    .select("invite_token")
    .eq("id", interviewId)
    .single();
  if (error) throw error;
  return `${window.location.origin}/take-interview?token=${(data as any).invite_token}`;
}

// ═══════════════════════════════════════════════════════════════════════════
// Candidate: question-based test (invite token, no JWT)
// ═══════════════════════════════════════════════════════════════════════════

export async function getCandidateQuestions(token: string) {
  const client = candidateClient(token);
  // Get interview first
  const { data: interview, error: intErr } = await (client as any)
    .from("interviews")
    .select("id")
    .eq("invite_token", token)
    .single();
  if (intErr) throw intErr;

  const { data, error } = await (client as any)
    .from("interview_questions")
    .select("*")
    .eq("interview_id", interview.id)
    .eq("selected", true)
    .order("order_index", { ascending: true });
  if (error) throw error;
  return data;
}

export async function submitCandidateAnswer(token: string, questionId: string, answer: string) {
  const res = await fetch(`${BASE}/rest/v1/interview_questions/${questionId}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      "x-invite-token": token,
    },
    body: JSON.stringify({ candidate_answer: answer }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(err.detail ?? err.error ?? "Failed to submit answer");
  }
}

export async function saveCandidateDetails(
  token: string,
  name: string,
  email: string,
  experience: string,
) {
  // Get interview id from token
  const r = await fetch(`${BASE}/rest/v1/interviews/by-token/${token}`);
  if (!r.ok) throw new Error("Interview not found");
  const interview = await r.json();

  const res = await fetch(`${BASE}/rest/v1/interviews/by-token/${token}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      "x-invite-token": token,
    },
    body: JSON.stringify({
      candidate_name: name,
      candidate_email: email,
      candidate_experience: experience,
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(err.detail ?? err.error ?? "Failed to save details");
  }
}

export async function submitInterviewForScoring(interviewId: string, inviteToken?: string) {
  const client = inviteToken ? candidateClient(inviteToken) : supabase;
  const { data, error } = await client.functions.invoke("score-answers", {
    body: { interview_id: interviewId },
  });
  if (error) throw error;
  return data;
}

// ═══════════════════════════════════════════════════════════════════════════
// AI Interview (legacy / shared)
// ═══════════════════════════════════════════════════════════════════════════

export async function sendInterviewMessage(
  interviewId: string,
  message: string | null,
  round: string,
  jobRole: string,
  inviteToken?: string,
) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (inviteToken) headers["x-invite-token"] = inviteToken;

  const res = await fetch(`${BASE}/functions/v1/ai-interview`, {
    method: "POST",
    headers,
    body: JSON.stringify({ interview_id: interviewId, message, round, job_role: jobRole }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(err.detail ?? "Failed to send message");
  }
  return res.json();
}

export async function startInterview(interviewId: string, round: string, jobRole: string) {
  const { data, error } = await supabase.functions.invoke("ai-interview", {
    body: { interview_id: interviewId, message: null, round, job_role: jobRole },
  });
  if (error) throw error;
  return data;
}

// ═══════════════════════════════════════════════════════════════════════════
// Code execution
// ═══════════════════════════════════════════════════════════════════════════

export async function executeCode(
  interviewId: string,
  code: string,
  language: string,
  testCases?: any[],
  inviteToken?: string,
  questionId?: string,
) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };

  if (inviteToken) {
    headers["x-invite-token"] = inviteToken;
  } else {
    const token = getStoredToken();
    if (token) headers["Authorization"] = `Bearer ${token}`;
  }

  const response = await fetch(`${BASE}/functions/v1/execute-code`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      interview_id: interviewId,
      question_id: questionId,
      code,
      language,
      test_cases: testCases,
    }),
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({ error: "Code execution failed" }));
    // Handle FastAPI 422 detail array or other object-based errors
    let errorMessage = "Code execution failed";
    if (typeof err.detail === 'string') errorMessage = err.detail;
    else if (Array.isArray(err.detail)) errorMessage = `Validation Error: ${JSON.stringify(err.detail)}`;
    else if (err.error) errorMessage = err.error;
    else if (err.message) errorMessage = err.message;

    throw new Error(errorMessage);
  }
  return response.json();
}

// ═══════════════════════════════════════════════════════════════════════════
// Coding Round (NEW)
// ═══════════════════════════════════════════════════════════════════════════

export async function getCodingQuestions() {
  return authFetch("/rest/v1/coding_questions");
}

export async function getCodingQuestionsByInterview(interviewId: string, all: boolean = false, inviteToken?: string) {
  const token = getStoredToken();
  const headers: Record<string, string> = {};
  if (inviteToken) {
    headers["x-invite-token"] = inviteToken;
  } else if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }
  const res = await fetch(`${BASE}/rest/v1/coding_questions/by-interview/${interviewId}${all ? "?all=true" : ""}`, { headers });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: "Failed to fetch questions" }));
    throw new Error(err.detail ?? "Failed to fetch questions");
  }
  return res.json();
}

export async function updateCodingQuestion(questionId: string, updates: any) {
  return authFetch(`/rest/v1/coding_questions/${questionId}`, {
    method: "PATCH",
    body: JSON.stringify(updates),
  });
}

export async function deleteCodingQuestion(questionId: string) {
  return authFetch(`/rest/v1/coding_questions/${questionId}`, {
    method: "DELETE",
  });
}

export async function updateInterviewQuestion(questionId: string, updates: any) {
  return authFetch(`/rest/v1/interview_questions/${questionId}`, {
    method: "PATCH",
    body: JSON.stringify(updates),
  });
}

export async function createInterviewQuestion(question: any) {
  return authFetch("/rest/v1/interview_questions", {
    method: "POST",
    body: JSON.stringify(question),
  });
}

export async function deleteInterviewQuestion(questionId: string) {
  return authFetch(`/rest/v1/interview_questions/${questionId}`, {
    method: "DELETE",
  });
}

export async function updateInterview(interviewId: string, updates: any) {
  return authFetch(`/rest/v1/interviews/${interviewId}`, {
    method: "PATCH",
    body: JSON.stringify(updates),
  });
}

export async function createCodingQuestion(question: any) {
  return authFetch("/rest/v1/coding_questions", {
    method: "POST",
    body: JSON.stringify(question),
  });
}

export async function parseCodingQuestions(file: File, interviewId?: string) {
  const token = getStoredToken();
  const formData = new FormData();
  formData.append("file", file);
  if (interviewId) formData.append("interview_id", interviewId);

  const res = await fetch(`${BASE}/functions/v1/parse-coding-questions`, {
    method: "POST",
    headers: {
      ...(token ? { "Authorization": `Bearer ${token}` } : {}),
    },
    body: formData,
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: "Parsing failed" }));
    const msg = err.detail ?? "Failed to parse questions from file";
    if (res.status === 401) {
      await supabase.auth.signOut();
    }
    throw new Error(msg);
  }
  return res.json();
}

export async function generateCodingQuestionsFromJD(jdText: string, interviewId?: string, hint?: string, count?: number) {
  return authFetch("/functions/v1/generate-coding-questions", {
    method: "POST",
    body: JSON.stringify({ jd_text: jdText, interview_id: interviewId, hint, count: count || 2 }),
  });
}

export async function submitCodingSolution(token: string, payload: { interview_id: string, question_id: string, code: string, language: string }) {
  const res = await fetch(`${BASE}/functions/v1/submit-coding-solution`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-invite-token": token,
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: "Submission failed" }));
    throw new Error(err.detail ?? "Failed to submit solution");
  }
  return res.json();
}

export async function getCodingResults(interviewId: string) {
  return authFetch(`/rest/v1/coding_results/${interviewId}`);
}

export async function getSkillGraph(interviewId: string) {
  return authFetch(`/rest/v1/skill_graph/${interviewId}`);
}

// ═══════════════════════════════════════════════════════════════════════════
// Evaluation
// ═══════════════════════════════════════════════════════════════════════════

export async function evaluateInterview(interviewId: string) {
  const { data, error } = await supabase.functions.invoke("evaluate-interview", {
    body: { interview_id: interviewId },
  });
  if (error) throw error;
  return data;
}

// ═══════════════════════════════════════════════════════════════════════════
// Interview CRUD
// ═══════════════════════════════════════════════════════════════════════════

export async function createInterview(
  jobRole: string,
  candidateName?: string,
  candidateEmail?: string,
) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Not authenticated");

  const inviteToken = crypto.randomUUID();

  const { data, error } = await supabase
    .from("interviews")
    .insert({
      user_id: user.id,
      candidate_name: candidateName || "",
      candidate_email: candidateEmail || "",
      job_role: jobRole,
      status: "pending",
      current_round: "technical",
      invite_token: inviteToken,
    } as any)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function getInterviewByToken(token: string) {
  const res = await fetch(`${BASE}/rest/v1/interviews/by-token/${token}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: "Not found" }));
    throw new Error(err.detail ?? "Interview not found");
  }
  return res.json();
}

export async function updateInterviewStatus(
  id: string,
  status: string,
  inviteToken?: string,
  submissionType?: string,
) {
  if (inviteToken) {
    const res = await fetch(`${BASE}/rest/v1/interviews/by-token/${inviteToken}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "x-invite-token": inviteToken,
      },
      body: JSON.stringify({
        status,
        ...(submissionType ? { submission_type: submissionType } : {}),
      }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: res.statusText }));
      throw new Error(err.detail ?? "Update failed");
    }
    return res.json();
  }

  const payload: any = { status };
  if (submissionType) {
    payload.submission_type = submissionType;
  }

  const { data, error } = await supabase
    .from("interviews")
    .update(payload)
    .eq("id", id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function getInterviews() {
  const { data, error } = await supabase
    .from("interviews")
    .select("*")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data;
}

export async function deleteInterview(id: string) {
  const { data, error } = await supabase
    .from("interviews")
    .delete()
    .eq("id", id);
  if (error) throw error;
  return data;
}

export async function getInterview(id: string) {
  const { data, error } = await supabase
    .from("interviews")
    .select("*")
    .eq("id", id)
    .single();
  if (error) throw error;
  return data;
}

export async function getInterviewMessages(interviewId: string) {
  const { data, error } = await supabase
    .from("interview_messages")
    .select("*")
    .eq("interview_id", interviewId)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return data;
}

export async function extractText(file: File) {
  const token = getStoredToken();
  const formData = new FormData();
  formData.append("file", file);

  const res = await fetch(`${BASE}/functions/v1/extract-text`, {
    method: "POST",
    headers: {
      ...(token ? { "Authorization": `Bearer ${token}` } : {}),
    },
    body: formData,
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: "Extraction failed" }));
    throw new Error(err.detail ?? "Failed to extract text from file");
  }
  const data = await res.json();
  return data.text;
}

// ─────────────────────────────────────────────────────────────────────────────
// Multipart Video Upload API (used by CameraMonitor for proctoring recordings)
// Routes through the local FastAPI backend. Falls back gracefully if S3 is
// not configured (video recording is optional).
// ─────────────────────────────────────────────────────────────────────────────

export async function initiateMultipartUpload(inviteToken: string): Promise<{ upload_id: string }> {
  const res = await fetch(`${BASE}/proctoring/upload/initiate`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-invite-token": inviteToken,
    },
  });
  if (!res.ok) {
    // Return a dummy upload_id so the interview can proceed without S3
    console.warn("[CameraMonitor] Video upload not configured, recording disabled.");
    return { upload_id: "disabled" };
  }
  return res.json();
}

export async function getPartPresignedUrl(
  inviteToken: string,
  partNumber: number
): Promise<{ url: string }> {
  const res = await fetch(
    `${BASE}/proctoring/upload/presign-part?part_number=${partNumber}`,
    {
      method: "GET",
      headers: { "x-invite-token": inviteToken },
    }
  );
  if (!res.ok) {
    console.warn("[CameraMonitor] Presigned URL not available, skipping part upload.");
    return { url: "" };
  }
  return res.json();
}

export async function completeMultipartUpload(
  inviteToken: string,
  parts: { PartNumber: number; ETag: string }[]
): Promise<{ location?: string }> {
  const res = await fetch(`${BASE}/proctoring/upload/complete`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-invite-token": inviteToken,
    },
    body: JSON.stringify({ parts }),
  });
  if (!res.ok) {
    console.warn("[CameraMonitor] Video upload completion failed (S3 not configured).");
    return {};
  }
  return res.json();
}

// ─────────────────────────────────────────────────────────────────────────────
// PROCTORING API
// ─────────────────────────────────────────────────────────────────────────────

/** Recruiter or Candidate: get proctoring configuration for an interview */
export async function getProctoringConfig(interviewId: string, inviteToken?: string): Promise<any> {
  if (inviteToken) {
    const res = await fetch(`${BASE}/rest/v1/proctoring/config/${interviewId}`, {
      headers: { "x-invite-token": inviteToken },
    });
    if (!res.ok) {
      throw new Error("Proctoring configuration not found");
    }
    return res.json();
  }
  return authFetch(`/rest/v1/proctoring/config/${interviewId}`);
}

/** Recruiter: create or replace proctoring configuration */
export async function saveProctoringConfig(config: Record<string, unknown>): Promise<any> {
  const { interview_id, ...rest } = config as any;
  // Try GET first; if not found (404), POST; otherwise propagate real auth/server errors
  try {
    await authFetch(`/rest/v1/proctoring/config/${interview_id}`);
    return authFetch(`/rest/v1/proctoring/config/${interview_id}`, {
      method: "PATCH",
      body: JSON.stringify(rest),
    });
  } catch (err: any) {
    const msg = String(err?.message || "").toLowerCase();
    if (msg.includes("not found") || msg.includes("404")) {
      return authFetch(`/rest/v1/proctoring/config`, {
        method: "POST",
        body: JSON.stringify(config),
      });
    }
    throw err;
  }
}

/** Candidate: start (or resume) a proctoring session */
export async function startProctoringSession(
  interviewId: string,
  inviteToken: string,
  candidateName?: string
): Promise<any> {
  const res = await fetch(`${BASE}/rest/v1/proctoring/session/start`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-invite-token": inviteToken,
    },
    body: JSON.stringify({ interview_id: interviewId, candidate_name: candidateName }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: "Failed to start proctoring session" }));
    throw new Error(err.detail ?? "Failed to start proctoring session");
  }
  return res.json();
}

/** Candidate: record a proctoring violation event */
export async function recordProctoringEvent(
  sessionId: string,
  event: {
    event_type: string;
    severity?: string;
    description?: string;
    metadata?: Record<string, unknown>;
    event_hash?: string;
  },
  inviteToken: string
): Promise<any> {
  const res = await fetch(`${BASE}/rest/v1/proctoring/event`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-invite-token": inviteToken,
    },
    body: JSON.stringify({ session_id: sessionId, ...event }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: "Failed to record proctoring event" }));
    throw new Error(err.detail ?? "Failed to record proctoring event");
  }
  return res.json();
}

/** Candidate: end a proctoring session */
export async function endProctoringSession(sessionId: string, inviteToken: string): Promise<any> {
  const res = await fetch(`${BASE}/rest/v1/proctoring/session/${sessionId}/end`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-invite-token": inviteToken,
    },
  });
  if (!res.ok) {
    console.warn("[Proctoring] Failed to end session:", res.status);
    return {};
  }
  return res.json();
}

/** Candidate: upload recorded proctoring video (tries pre-signed direct URL first, then multipart fallback) */
export async function uploadProctoringVideo(
  interviewId: string,
  videoBlob: Blob,
  inviteToken: string
): Promise<any> {
  try {
    const signRes = await fetch(`${BASE}/rest/v1/proctoring/video/upload-url`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-invite-token": inviteToken,
      },
      body: JSON.stringify({ interview_id: interviewId }),
    });
    if (signRes.ok) {
      const signData = await signRes.json();
      if (signData?.direct_upload && signData?.signed_url) {
        const cleanType = (videoBlob.type || "video/webm").split(";")[0].trim() || "video/webm";
        const putRes = await fetch(signData.signed_url, {
          method: "PUT",
          headers: {
            "Content-Type": cleanType,
            ...(signData.token ? { "x-upsert": "true" } : {}),
          },
          body: videoBlob,
        });
        if (putRes.ok) {
          const confirmRes = await fetch(`${BASE}/rest/v1/proctoring/video/confirm`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-invite-token": inviteToken,
            },
            body: JSON.stringify({ interview_id: interviewId }),
          });
          if (confirmRes.ok) {
            return confirmRes.json();
          }
        }
      }
    }
  } catch (directErr) {
    console.warn("[Proctoring] Direct upload skipped, falling back to backend upload:", directErr);
  }

  const formData = new FormData();
  formData.append("interview_id", interviewId);
  formData.append("video", videoBlob, "recording.webm");

  const res = await fetch(`${BASE}/rest/v1/proctoring/video/upload`, {
    method: "POST",
    headers: {
      "x-invite-token": inviteToken,
    },
    body: formData,
  });
  if (!res.ok) {
    console.warn("[Proctoring] Video recording upload failed:", res.status);
    return {};
  }
  return res.json();
}

/** Recruiter: get the most recent proctoring session for an interview */
export async function getProctoringSession(interviewId: string): Promise<ProctoringSessionSummary | null> {
  try {
    return await authFetch(`/rest/v1/proctoring/session/${interviewId}`);
  } catch {
    return null;
  }
}

/** Recruiter: get all proctoring events for a session */
export async function getProctoringEvents(sessionId: string): Promise<ProctoringEventItem[]> {
  return authFetch(`/rest/v1/proctoring/events/${sessionId}`);
}

/** Recruiter: compare selected candidates side-by-side */
export async function compareInterviews(ids: string[]): Promise<CompareResponse> {
  const cleaned = ids.map((id) => id.trim()).filter(Boolean);
  return authFetch(`/rest/v1/interviews/compare?ids=${encodeURIComponent(cleaned.join(","))}`);
}

/** Voice Interview: server-side Speech-to-Text fallback via Groq Whisper */
export async function transcribeAudio(
  audioBlob: Blob,
  inviteToken?: string,
  language = "en"
): Promise<{ text: string; provider: string }> {
  const formData = new FormData();
  const ext = audioBlob.type.includes("mp4") ? "m4a" : audioBlob.type.includes("ogg") ? "ogg" : "webm";
  formData.append("audio", audioBlob, `answer.${ext}`);
  formData.append("language", language);

  const token = getStoredToken();
  const headers: Record<string, string> = {};
  if (inviteToken) {
    headers["x-invite-token"] = inviteToken;
  } else if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const res = await fetch(`${BASE}/functions/v1/stt`, {
    method: "POST",
    headers,
    body: formData,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(err.detail ?? "Speech transcription failed");
  }
  return res.json();
}

/** Auth: request password reset email link */
export async function requestPasswordReset(email: string): Promise<{
  message: string;
  email_configured?: boolean;
  email_dispatched?: boolean;
}> {
  const res = await fetch(`${BASE}/auth/v1/forgot-password`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(err.detail ?? "Failed to request password reset");
  }
  return res.json();
}

/** Recruiter: email candidate assessment link */
export async function sendCandidateInviteEmail(
  interviewId: string,
  candidateEmail?: string
): Promise<{ sent: boolean; detail?: string; invite_link?: string; recipient?: string }> {
  return authFetch(`/rest/v1/interviews/${interviewId}/send-invite`, {
    method: "POST",
    body: JSON.stringify(candidateEmail ? { candidate_email: candidateEmail } : {}),
  });
}

/** Candidate or Recruiter: trigger background AI scoring */
export async function startAsyncScoring(
  interviewId: string,
  inviteToken?: string
): Promise<{ status: string; interview_id: string }> {
  if (inviteToken) {
    const res = await fetch(`${BASE}/functions/v1/score-answers/${interviewId}/async`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-invite-token": inviteToken,
      },
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: res.statusText }));
      throw new Error(err.detail ?? "Failed to queue scoring");
    }
    return res.json();
  }
  return authFetch(`/functions/v1/score-answers/${interviewId}/async`, { method: "POST" });
}

/** Recruiter or Candidate: check background scoring progress */
export async function getScoringStatus(
  interviewId: string,
  inviteToken?: string
): Promise<ScoringStatusResponse> {
  if (inviteToken) {
    const res = await fetch(`${BASE}/functions/v1/score-answers/${interviewId}/status`, {
      headers: { "x-invite-token": inviteToken },
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: res.statusText }));
      throw new Error(err.detail ?? "Failed to fetch scoring status");
    }
    return res.json();
  }
  return authFetch(`/functions/v1/score-answers/${interviewId}/status`);
}

/** Landing: submit enterprise demo request */
export async function submitDemoRequest(payload: {
  full_name: string;
  work_email: string;
  company: string;
  team_size?: string;
  notes?: string;
}): Promise<any> {
  const res = await fetch(`${BASE}/api/v1/demo-requests`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(err.detail ?? "Failed to submit demo request");
  }
  return res.json();
}

/** Recruiter/Admin: list stored demo requests */
export async function listDemoRequests(): Promise<DemoRequestItem[]> {
  return authFetch("/api/v1/demo-requests");
}

/** Portal: list authorized team members */
export async function getTeamMembers(): Promise<TeamMemberItem[]> {
  return authFetch("/api/v1/team/members");
}

/** Portal: invite a teammate via signed onboarding link/email */
export async function inviteTeamMember(payload: {
  email: string;
  full_name?: string;
  role: string;
  send_email?: boolean;
}): Promise<TeamInviteResponse> {
  return authFetch("/api/v1/team/invite", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/** Portal: add a teammate directly with an initial password */
export async function addTeamMember(payload: {
  email: string;
  full_name: string;
  password: string;
  role: string;
  send_email?: boolean;
}): Promise<{ member: TeamMemberItem; email_dispatched: boolean; message: string }> {
  return authFetch("/api/v1/team/members", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/** Portal: remove a teammate */
export async function removeTeamMember(memberId: string): Promise<{ status: string; id: string }> {
  return authFetch(`/api/v1/team/members/${memberId}`, {
    method: "DELETE",
  });
}
