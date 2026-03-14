"""
main.py - FastAPI application for IntelliHire local backend.

Route structure matches Supabase patterns so the frontend API layer needs
only a single base-URL change — all path shapes and response bodies are
identical to what supabase-js + Edge Functions returned.

Auth routes:  /auth/*
CRUD routes:  /rest/v1/<table>   (Supabase REST shim)
AI routes:    /functions/v1/<function-name>
"""

import uuid
from typing import Any, Dict, List, Optional

from fastapi import Depends, FastAPI, Header, HTTPException, Query, status, File, UploadFile, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
import httpx
import docx
import fitz  # PyMuPDF
import io
from sqlalchemy import and_, select
from sqlalchemy.ext.asyncio import AsyncSession

from auth import (
    create_access_token,
    get_current_user,
    get_optional_user,
    hash_password,
    verify_password,
)
from config import settings
from database import engine, get_db
from llm_service import (
    _chat,
    _extract_json,
    ai_interview,
    evaluate_interview,
    generate_questions,
    score_answers,
)
from evaluation_service import (
    evaluate_all_answers,
    generate_ideal_answer_and_rubric,
)
from models import (
    AIInterviewRequest,
    Base,
    CandidateDetailsUpdate,
    CodeExecuteRequest,
    EvaluateInterviewRequest,
    GenerateQuestionsRequest,
    Interview,
    InterviewCreate,
    InterviewMessage,
    InterviewOut,
    InterviewQuestion,
    InterviewUpdate,
    CodeSubmission,
    MessageOut,
    Profile,
    QuestionOut,
    QuestionSelectionUpdate,
    ScoreAnswersRequest,
    TokenResponse,
    User,
    UserLogin,
    UserRegister,
)

# ─────────────────────────────────────────────
# App init
# ─────────────────────────────────────────────

app = FastAPI(title="IntelliHire Local API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        settings.FRONTEND_ORIGIN,
        "http://localhost:8080",
        "http://127.0.0.1:8080",
        "http://localhost:5173",
        "http://localhost:3000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def log_requests(request: Request, call_next):
    origin = request.headers.get("origin")
    print(f"DEBUG: Incoming {request.method} {request.url} from {origin}")
    response = await call_next(request)
    return response


@app.on_event("startup")
async def startup():
    """Create all tables on first run (idempotent)."""
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    print(f"!!! Validation Error on {request.url}: {exc.errors()}")
    print(f"Body: {await request.body()}")
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        content={"detail": exc.errors(), "body": str(await request.body())},
    )


# ─────────────────────────────────────────────
# Utility
# ─────────────────────────────────────────────

def _interview_to_dict(i: Interview) -> Dict[str, Any]:
    return {
        "id":                   str(i.id),
        "user_id":              str(i.user_id),
        "candidate_name":       i.candidate_name,
        "candidate_email":      i.candidate_email,
        "candidate_experience": i.candidate_experience,
        "job_role":             i.job_role,
        "status":               i.status,
        "current_round":        i.current_round,
        "overall_score":        i.overall_score,
        "technical_score":      i.technical_score,
        "coding_score":         i.coding_score,
        "behavioral_score":     i.behavioral_score,
        "ai_recommendation":    i.ai_recommendation,
        "duration_seconds":     i.duration_seconds,
        "invite_token":         i.invite_token,
        "jd_file_path":         i.jd_file_path,
        "created_at":           i.created_at.isoformat() if i.created_at else None,
        "updated_at":           i.updated_at.isoformat() if i.updated_at else None,
    }


def _message_to_dict(m: InterviewMessage) -> Dict[str, Any]:
    return {
        "id":           str(m.id),
        "interview_id": str(m.interview_id),
        "role":         m.role,
        "content":      m.content,
        "round":        m.round,
        "metadata":     m.metadata_ or {},
        "created_at":   m.created_at.isoformat() if m.created_at else None,
    }


def _question_to_dict(q: InterviewQuestion) -> Dict[str, Any]:
    return {
        "id":               str(q.id),
        "interview_id":     str(q.interview_id),
        "question_text":    q.question_text,
        "question_type":    q.question_type,
        "difficulty":       q.difficulty,
        "selected":         q.selected,
        "candidate_answer": q.candidate_answer,
        "ai_score":         q.ai_score,
        "ai_feedback":      q.ai_feedback,
        "ideal_answer":     q.ideal_answer,
        "rubric":           q.rubric,
        "order_index":      q.order_index,
        "created_at":       q.created_at.isoformat() if q.created_at else None,
    }


# ─────────────────────────────────────────────
# Health check
# ─────────────────────────────────────────────

@app.get("/health")
async def health():
    return {"status": "ok", "version": "1.0.0"}


# ═════════════════════════════════════════════
# AUTH ROUTES  /auth/*
# ═════════════════════════════════════════════

@app.post("/auth/v1/signup", response_model=TokenResponse)
async def signup(body: UserRegister, db: AsyncSession = Depends(get_db)):
    # Check duplicate
    existing = await db.execute(select(User).where(User.email == body.email))
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=400, detail="Email already registered")

    user = User(
        email=body.email,
        password_hash=hash_password(body.password),
        full_name=body.full_name,
    )
    db.add(user)
    await db.flush()   # get user.id

    profile = Profile(user_id=user.id, full_name=body.full_name)
    db.add(profile)
    await db.commit()
    await db.refresh(user)

    token = create_access_token(str(user.id), user.email)
    return TokenResponse(
        access_token=token,
        user_id=str(user.id),
        email=user.email,
        full_name=user.full_name,
    )


@app.post("/auth/v1/token", response_model=TokenResponse)
async def login(body: UserLogin, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(User).where(User.email == body.email))
    user = result.scalar_one_or_none()
    if not user or not verify_password(body.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password")

    token = create_access_token(str(user.id), user.email)
    return TokenResponse(
        access_token=token,
        user_id=str(user.id),
        email=user.email,
        full_name=user.full_name,
    )


@app.get("/auth/v1/user")
async def get_user(current_user: User = Depends(get_current_user)):
    return {
        "id":        str(current_user.id),
        "email":     current_user.email,
        "full_name": current_user.full_name,
    }


# ═════════════════════════════════════════════
# INTERVIEWS  /rest/v1/interviews
# ═════════════════════════════════════════════

@app.get("/rest/v1/interviews")
async def list_interviews(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(Interview)
        .where(Interview.user_id == current_user.id)
        .order_by(Interview.created_at.desc())
    )
    return [_interview_to_dict(i) for i in result.scalars().all()]


@app.post("/rest/v1/interviews", status_code=201)
async def create_interview_endpoint(
    body: InterviewCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    invite_token = body.invite_token or str(uuid.uuid4())
    interview = Interview(
        user_id=current_user.id,
        candidate_name=body.candidate_name or "",
        candidate_email=body.candidate_email,
        job_role=body.job_role,
        invite_token=invite_token,
        jd_file_path=body.jd_file_path,
        status="pending",
        current_round="technical",
    )
    db.add(interview)
    await db.commit()
    await db.refresh(interview)
    return _interview_to_dict(interview)


@app.get("/rest/v1/interviews/{interview_id}")
async def get_interview_endpoint(
    interview_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(Interview).where(
            and_(Interview.id == interview_id, Interview.user_id == current_user.id)
        )
    )
    interview = result.scalar_one_or_none()
    if not interview:
        raise HTTPException(404, "Interview not found")
    return _interview_to_dict(interview)


@app.patch("/rest/v1/interviews/{interview_id}")
async def update_interview_endpoint(
    interview_id: str,
    body: InterviewUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(Interview).where(
            and_(Interview.id == interview_id, Interview.user_id == current_user.id)
        )
    )
    interview = result.scalar_one_or_none()
    if not interview:
        raise HTTPException(404, "Interview not found")

    for field, value in body.model_dump(exclude_none=True).items():
        setattr(interview, field, value)

    await db.commit()
    await db.refresh(interview)
    return _interview_to_dict(interview)


# ═════════════════════════════════════════════
# INTERVIEW MESSAGES  /rest/v1/interview_messages
# ═════════════════════════════════════════════

@app.get("/rest/v1/interview_messages")
async def list_messages(
    interview_id: str = Query(...),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    # Verify ownership
    r = await db.execute(
        select(Interview).where(
            and_(Interview.id == interview_id, Interview.user_id == current_user.id)
        )
    )
    if not r.scalar_one_or_none():
        raise HTTPException(403, "Forbidden")

    result = await db.execute(
        select(InterviewMessage)
        .where(InterviewMessage.interview_id == interview_id)
        .order_by(InterviewMessage.created_at)
    )
    return [_message_to_dict(m) for m in result.scalars().all()]


# ═════════════════════════════════════════════
# INTERVIEW QUESTIONS  /rest/v1/interview_questions
# ═════════════════════════════════════════════

@app.get("/rest/v1/interview_questions")
async def list_questions(
    interview_id: str = Query(...),
    selected: Optional[str] = Query(None),
    current_user: Optional[User] = Depends(get_optional_user),
    invite_token: Optional[str] = Header(None, alias="x-invite-token"),
    db: AsyncSession = Depends(get_db),
):
    """Supports both recruiter (JWT) and candidate (invite token) access."""

    # When invite_token is provided, always prefer that path (candidate flow)
    if invite_token:
        r = await db.execute(
            select(Interview).where(
                and_(Interview.id == interview_id, Interview.invite_token == invite_token)
            )
        )
        if not r.scalar_one_or_none():
            raise HTTPException(403, "Invalid invite token")
        # Candidates always only see selected questions
        result = await db.execute(
            select(InterviewQuestion)
            .where(
                and_(
                    InterviewQuestion.interview_id == interview_id,
                    InterviewQuestion.selected == True,
                )
            )
            .order_by(InterviewQuestion.order_index)
        )
    elif current_user:
        r = await db.execute(
            select(Interview).where(
                and_(Interview.id == interview_id, Interview.user_id == current_user.id)
            )
        )
        if not r.scalar_one_or_none():
            raise HTTPException(403, "Forbidden")
        # Recruiter: optionally filter by selected
        q = select(InterviewQuestion).where(InterviewQuestion.interview_id == interview_id)
        if selected is not None:
            q = q.where(InterviewQuestion.selected == (selected.lower() == "true"))
        result = await db.execute(q.order_by(InterviewQuestion.order_index))
    else:
        raise HTTPException(401, "Not authenticated")

    return [_question_to_dict(q) for q in result.scalars().all()]


@app.patch("/rest/v1/interview_questions/{question_id}")
async def update_question(
    question_id: str,
    body: Dict[str, Any],
    current_user: Optional[User] = Depends(get_optional_user),
    invite_token: Optional[str] = Header(None, alias="x-invite-token"),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(InterviewQuestion).where(InterviewQuestion.id == question_id)
    )
    q = result.scalar_one_or_none()
    if not q:
        raise HTTPException(404, "Question not found")

    # Authorise: recruiter owns the interview OR candidate has matching token
    if current_user:
        r = await db.execute(
            select(Interview).where(
                and_(Interview.id == str(q.interview_id), Interview.user_id == current_user.id)
            )
        )
        if not r.scalar_one_or_none():
            raise HTTPException(403, "Forbidden")
    elif invite_token:
        r = await db.execute(
            select(Interview).where(
                and_(
                    Interview.id == str(q.interview_id),
                    Interview.invite_token == invite_token,
                )
            )
        )
        if not r.scalar_one_or_none():
            raise HTTPException(403, "Invalid invite token")
    else:
        raise HTTPException(401, "Not authenticated")

    allowed = {"selected", "candidate_answer", "ai_score", "ai_feedback"}
    for field, value in body.items():
        if field in allowed:
            setattr(q, field, value)

    await db.commit()
    await db.refresh(q)
    return _question_to_dict(q)


# ═════════════════════════════════════════════
# CANDIDATE (token-based, no JWT required)
# ═════════════════════════════════════════════

@app.get("/rest/v1/interviews/by-token/{token}")
async def get_interview_by_token(token: str, db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(Interview).where(Interview.invite_token == token)
    )
    interview = result.scalar_one_or_none()
    if not interview:
        raise HTTPException(404, "Interview not found")
    return _interview_to_dict(interview)


@app.patch("/rest/v1/interviews/by-token/{token}")
async def update_interview_by_token(
    token: str,
    body: Dict[str, Any],
    db: AsyncSession = Depends(get_db),
):
    """Candidates can update only: status, candidate_name, candidate_email, candidate_experience."""
    result = await db.execute(
        select(Interview).where(Interview.invite_token == token)
    )
    interview = result.scalar_one_or_none()
    if not interview:
        raise HTTPException(404, "Interview not found")

    # Candidate-safe fields only
    safe_fields = {"status", "candidate_name", "candidate_email", "candidate_experience"}
    for field, value in body.items():
        if field in safe_fields:
            setattr(interview, field, value)

    await db.commit()
    await db.refresh(interview)
    return _interview_to_dict(interview)


# ═════════════════════════════════════════════
# AI FUNCTIONS  /functions/v1/*
# Mirrors Supabase Edge Function endpoint names
# ═════════════════════════════════════════════

@app.post("/functions/v1/ai-interview")
async def ai_interview_endpoint(
    body: AIInterviewRequest,
    current_user: Optional[User] = Depends(get_optional_user),
    x_invite_token: Optional[str] = Header(None),
    db: AsyncSession = Depends(get_db),
):
    # Authorization: Either recruiter JWT or Candidate Invite Token
    interview_id = body.interview_id
    
    if current_user:
        # Recruiter access: ensure they own the interview (optional check for now)
        res = await db.execute(select(Interview).where(Interview.id == interview_id))
        interview = res.scalar_one_or_none()
    elif x_invite_token:
        # Candidate access: verify token matches the interview
        res = await db.execute(
            select(Interview).where(
                and_(Interview.id == interview_id, Interview.invite_token == x_invite_token)
            )
        )
        interview = res.scalar_one_or_none()
    else:
        raise HTTPException(401, "Not authenticated")

    if not interview:
        raise HTTPException(404, "Interview not found or unauthorized")

    # Fetch history
    hist_result = await db.execute(
        select(InterviewMessage)
        .where(
            and_(
                InterviewMessage.interview_id == body.interview_id,
                InterviewMessage.round == body.round,
            )
        )
        .order_by(InterviewMessage.created_at)
        .limit(20)
    )
    history = [{"role": m.role, "content": m.content} for m in hist_result.scalars().all()]

    # Fetch selected questions for the current round
    # Fetch all selected, then filter in Python to handle any case/whitespace issues
    round_lower = body.round.strip().lower()
    q_res = await db.execute(
        select(InterviewQuestion).where(
            and_(
                InterviewQuestion.interview_id == body.interview_id,
                InterviewQuestion.selected == True
            )
        ).order_by(InterviewQuestion.order_index)
    )
    all_selected = q_res.scalars().all()
    selected_questions = [
        {"id": str(q.id), "text": q.question_text}
        for q in all_selected
        if q.question_type.strip().lower() == round_lower
    ]

    # ── DEBUG: print exactly what questions we got for this round ──────────
    print(f"\n{'='*60}")
    print(f"[ROUND] {round_lower.upper()} | Interview: {body.interview_id}")
    print(f"[ALL SELECTED] {len(all_selected)} total, types: {[q.question_type for q in all_selected]}")
    print(f"[FOR THIS ROUND] {len(selected_questions)} question(s)")
    for i, q in enumerate(selected_questions):
        print(f"  Q{i+1}: {q['text'][:80]}...")
    print(f"{'='*60}\n")

    # Initialize structured memory
    memory: Dict[str, Any] = dict(interview.structured_memory) if interview.structured_memory else {}

    # ── P0: Save candidate answer to InterviewQuestion record ─────────────────
    # MUST run BEFORE the state machine, because the state machine increments
    # q_idx. We capture the index of the question currently being answered.
    active_q_id = None
    if body.message and selected_questions:
        answering_q_idx   = memory.get("current_question_index", 0)
        answering_f_count = memory.get("follow_up_count", 0)  # 0=initial, 1=fu1, 2=fu2

        if answering_q_idx < len(selected_questions):
            try:
                active_q_id  = uuid.UUID(selected_questions[answering_q_idx]["id"])
                q_res = await db.execute(
                    select(InterviewQuestion).where(InterviewQuestion.id == active_q_id)
                )
                q_row = q_res.scalar_one_or_none()
                if q_row:
                    existing = (q_row.candidate_answer or "").strip()
                    if not existing or answering_f_count == 0:
                        q_row.candidate_answer = f"[Initial Answer]\n{body.message}"
                    else:
                        q_row.candidate_answer = (
                            existing
                            + f"\n\n[Follow-up {answering_f_count}]\n{body.message}"
                        )
                    print(f"[ANSWER SAVED] Q{answering_q_idx+1} "
                          f"f={answering_f_count} ({len(body.message)} chars)")
            except Exception as e:
                print(f"[ANSWER SAVE ERROR] {e}")  # Non-fatal — interview continues

    # 1. Update State Deterministically
    stored_round = memory.get("current_round")

    if body.message:
        f_count = memory.get("follow_up_count", 0) + 1
        q_idx   = memory.get("current_question_index", 0)

        if f_count > 2:
            # Max follow-ups reached — move to next question
            f_count = 0
            q_idx  += 1

        memory["follow_up_count"]        = f_count
        memory["current_question_index"] = q_idx
    else:
        # Start of round OR resume — reset only if round changed
        if stored_round != body.round or "current_question_index" not in memory:
            memory["follow_up_count"]        = 0
            memory["current_question_index"] = 0
            memory["current_round"]          = body.round

    # 2. Detect end of round
    if len(selected_questions) == 0:
        should_advance_round = True
    else:
        should_advance_round = bool(
            body.message and
            memory["current_question_index"] >= len(selected_questions)
        )

    candidate_name = interview.candidate_name or "there"

    # IMPORTANT: We do NOT call the LLM when advancing rounds.
    # LLMs are conditioned to ask questions and will disobey "stop asking" instructions.
    # Control messages (closing, transitions) are always hardcoded for reliability.
    if should_advance_round:
        if body.round == "behavioral":
            # Final interview closing — deterministic, no LLM
            if len(selected_questions) == 0:
                closing_text_inner = "It looks like we don't have any behavioral questions scheduled."
            else:
                closing_text_inner = "That wraps up our behavioral questions."
                
            closing_text = (
                f"{closing_text_inner} {candidate_name}, "
                "thank you so much for your time and thoughtful responses today. "
                "Our team will carefully review everything and you'll hear back from us "
                "within 3 to 5 business days. It was a genuine pleasure speaking with you — "
                "all the best, and take care!"
            )
        else:
            # Technical → Behavioral transition — deterministic, no LLM
            if len(selected_questions) == 0:
                closing_text = f"We have no technical questions today, {candidate_name}. We will move straight to the behavioral section."
            else:
                closing_text = (
                    f"Excellent, {candidate_name} — that covers our technical questions. "
                    "I really appreciate your detailed answers. "
                    "We'll now shift gears to a few situational questions to understand "
                    "how you approach real-world team and problem-solving scenarios."
                )
        parsed = {
            "response": closing_text,
            "metadata": {}
        }
    else:
        # Normal Q&A turn — LLM reads semantically, understands garbled words naturally
        parsed = await ai_interview(
            interview_id=body.interview_id,
            message=body.message,
            round=body.round,
            job_role=body.job_role,
            history=history,
            jd_text=interview.jd_text,
            structured_memory=memory,
            selected_questions=selected_questions,
            candidate_name=candidate_name
        )

    # 4. Sync metadata from AI response & Inject Backend State
    # Ensure metadata is always a plain dict (LLM sometimes returns a string)
    raw_meta = parsed.get("metadata", {})
    parsed["metadata"] = raw_meta if isinstance(raw_meta, dict) else {}

    # Inject authoritative backend state so UI is always accurate
    parsed["metadata"]["current_question_index"] = memory.get("current_question_index", 0)
    parsed["metadata"]["follow_up_count"]        = memory.get("follow_up_count", 0)
    parsed["metadata"]["total_questions"]        = len(selected_questions)

    # Update memory from AI metadata (difficulty tracking etc.) — only when LLM responded
    ai_meta = parsed["metadata"]
    if ai_meta.get("focusing_on"):
        memory["current_focus_skill"] = str(ai_meta.get("focusing_on", "General"))
    if ai_meta.get("difficulty_level"):
        memory["difficulty_level"] = int(ai_meta.get("difficulty_level", 3))

    # 5. Save State
    interview.structured_memory = memory
    if body.message:
        db.add(InterviewMessage(
            interview_id=body.interview_id,
            question_id=active_q_id,
            role="user",
            content=body.message,
            round=body.round,
        ))
        await db.flush()

    # Save AI response
    db.add(InterviewMessage(
        interview_id=body.interview_id,
        question_id=active_q_id,
        role="ai",
        content=parsed.get("response", ""),
        round=body.round,
        metadata_={
            "shouldAdvance":    should_advance_round,
            "agent_metadata":   parsed.get("metadata"),
            "analysis":         parsed.get("analysis"),
            "follow_up_count":  memory["follow_up_count"],
            "current_question_index": memory["current_question_index"]
        },
    ))

    # Advance round if needed
    round_order = {
        "technical": "behavioral",
        "behavioral": "completed"
    }
    next_round = round_order.get(body.round, "completed")

    if should_advance_round:
        if next_round != "completed":
            # Advance to next round & RESET memory for fresh start
            interview.current_round = next_round
            memory["current_question_index"] = 0
            memory["follow_up_count"] = 0
            memory["current_round"] = next_round
            interview.structured_memory = memory
        else:
            interview.status = "completed"

    await db.commit()

    # Always include shouldAdvance and nextRound so the frontend can act correctly
    parsed["shouldAdvance"] = should_advance_round
    parsed["nextRound"] = next_round if should_advance_round else None
    return parsed


@app.post("/functions/v1/generate-questions")
async def generate_questions_endpoint(
    body: GenerateQuestionsRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    print(f"--- [generate-questions] Starting for interview {body.interview_id} ---")
    try:
        questions_data = await generate_questions(body.jd_text)
        print(f"--- [generate-questions] AI generated {len(questions_data)} questions ---")

        # Ensure interview_id is a valid UUID object
        try:
            if isinstance(body.interview_id, str):
                i_id = uuid.UUID(body.interview_id)
            else:
                i_id = body.interview_id
        except Exception:
            raise HTTPException(400, "Invalid interview_id format")

        # Fetch and update Interview with jd_text and initial memory
        res = await db.execute(select(Interview).where(Interview.id == i_id))
        interview = res.scalar_one_or_none()
        if not interview:
            raise HTTPException(404, "Interview not found")
        
        interview.jd_text = body.jd_text
        interview.structured_memory = {
            "skill_scores": {},
            "weak_areas": [],
            "strong_areas": [],
            "anchor_completed": [],
            "current_focus_skill": "",
            "difficulty_level": 1,
            "state": "INTRO"
        }

        # Generate rubrics for ALL questions in ONE LLM call (avoids RPM limits)
        # Each rubric contains key_concepts — the real-world approach used by
        # Braintrust/Karat to evaluate ANY valid phrasing of a correct answer.
        print(f"--- [generate-questions] Generating key-concept rubrics (1 batch call) ---")
        rubric_map: Dict[int, Dict[str, Any]] = {}
        try:
            q_list_for_rubric = "\n".join(
                f"{i+1}. [{q.get('question_type','technical')} / {q.get('difficulty','medium')}] {q['question_text']}"
                for i, q in enumerate(questions_data)
            )
            batch_messages = [
                {
                    "role": "system",
                    "content": (
                        "You are a senior technical interviewer building evaluation rubrics.\n"
                        "For EACH question, generate 3-4 KEY CONCEPTS a good answer must demonstrate.\n"
                        "Do NOT write a single correct answer — candidates express knowledge differently.\n"
                        "Return ONLY valid JSON:\n"
                        "{\n"
                        '  "rubrics": [\n'
                        '    {\n'
                        '      "question_index": 0,\n'
                        '      "key_concepts": ["concept1", "concept2", "concept3"],\n'
                        '      "concept_weights": [35, 35, 30],\n'
                        '      "evaluation_guide": "<1 sentence: what alternative phrasings to credit>",\n'
                        '      "ideal_answer": "<brief reference answer for evaluator context only>"\n'
                        "    }\n"
                        "  ]\n"
                        "}"
                    ),
                },
                {
                    "role": "user",
                    "content": (
                        f"Job Description Context:\n{body.jd_text[:1500]}\n\n"
                        f"Generate rubrics for these {len(questions_data)} questions:\n"
                        f"{q_list_for_rubric}"
                    ),
                },
            ]
            raw_batch = await _chat(batch_messages, temperature=0.2)
            batch_parsed = _extract_json(raw_batch)
            if batch_parsed and "rubrics" in batch_parsed:
                for r in batch_parsed["rubrics"]:
                    idx = r.get("question_index", -1)
                    if isinstance(idx, int) and 0 <= idx < len(questions_data):
                        rubric_map[idx] = {
                            "key_concepts":     r.get("key_concepts", []),
                            "concept_weights":  r.get("concept_weights", []),
                            "evaluation_guide": r.get("evaluation_guide", ""),
                        }
                        rubric_map[idx]["_ideal"] = r.get("ideal_answer", "")
                print(f"--- [generate-questions] Got rubrics for {len(rubric_map)}/{len(questions_data)} questions ---")
        except Exception as e:
            print(f"[RUBRIC BATCH WARN] {e} — questions saved without rubrics (evaluation will use generic scoring)")

        questions_to_insert = []
        for idx, q in enumerate(questions_data):
            rdata   = rubric_map.get(idx, {})
            rubric  = {k: v for k, v in rdata.items() if k != "_ideal"}
            ideal   = rdata.get("_ideal", "")
            questions_to_insert.append(
                InterviewQuestion(
                    interview_id=i_id,
                    question_text=q["question_text"],
                    question_type=q["question_type"],
                    difficulty=q.get("difficulty", "medium"),
                    ideal_answer=ideal,
                    rubric=rubric,
                    selected=False,
                    order_index=idx,
                )
            )

        for q in questions_to_insert:
            db.add(q)
        
        await db.commit()
        
        # Refresh to get IDs and created_at from DB
        returned_questions = []
        for q in questions_to_insert:
            await db.refresh(q)
            returned_questions.append(_question_to_dict(q))

        print(f"--- [generate-questions] Successfully saved {len(returned_questions)} questions ---")
        return {"questions": returned_questions}
    except Exception as e:
        import traceback
        print(f"!!! Error in generate_questions_endpoint: {e}")
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/functions/v1/score-answers")
async def score_answers_endpoint(
    body: ScoreAnswersRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    print(f"\n{'='*60}")
    print(f"STRUCTURED EVALUATION PIPELINE — Interview {body.interview_id}")
    print(f"{'='*60}")

    # Verify ownership
    r = await db.execute(
        select(Interview).where(
            and_(Interview.id == body.interview_id, Interview.user_id == current_user.id)
        )
    )
    interview = r.scalar_one_or_none()
    if not interview:
        raise HTTPException(404, "Interview not found")

    q_result = await db.execute(
        select(InterviewQuestion)
        .where(
            and_(
                InterviewQuestion.interview_id == body.interview_id,
                InterviewQuestion.selected == True,
            )
        )
        .order_by(InterviewQuestion.order_index)
    )
    questions = q_result.scalars().all()
    if not questions:
        raise HTTPException(400, "No selected questions found")

    # Fetch code submissions for coding score anchoring
    cs_result = await db.execute(
        select(CodeSubmission).where(CodeSubmission.interview_id == body.interview_id)
    )
    code_subs = cs_result.scalars().all()
    code_info = [
        {
            "language": cs.language,
            "passed_tests": cs.passed_tests,
            "total_tests": cs.total_tests,
            "code_snippet": cs.code[:1000],
            "status": cs.status
        }
        for cs in code_subs
    ]

    # Build question dicts WITH ideal_answer and rubric for the pipeline
    questions_data = [_question_to_dict(q) for q in questions]

    # ── Run the Structured Evaluation Pipeline ──
    evaluation = await evaluate_all_answers(
        job_role=interview.job_role,
        candidate_name=interview.candidate_name,
        questions=questions_data,
        code_info=code_info,
    )

    # Update per-question scores in the DB
    if evaluation.get("per_question"):
        for pq in evaluation["per_question"]:
            idx = pq.get("question_index")
            if idx is not None and idx < len(questions):
                questions[idx].ai_score    = pq.get("score")
                questions[idx].ai_feedback = pq.get("feedback")

    # Update interview scores (all calculated by backend, not LLM)
    interview.status            = "completed"
    interview.overall_score     = evaluation.get("overall_score")
    interview.technical_score   = evaluation.get("technical_score")
    interview.coding_score      = evaluation.get("coding_score")
    interview.behavioral_score  = evaluation.get("behavioral_score")
    interview.ai_recommendation = evaluation.get("recommendation")

    await db.commit()

    print(f"\n  ✅ FINAL: overall={evaluation.get('overall_score')}, "
          f"tech={evaluation.get('technical_score')}, "
          f"code={evaluation.get('coding_score')}, "
          f"behav={evaluation.get('behavioral_score')}, "
          f"rec={evaluation.get('recommendation')}")
    print(f"{'='*60}\n")

    return evaluation


@app.post("/functions/v1/evaluate-interview")
async def evaluate_interview_endpoint(
    body: EvaluateInterviewRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    r = await db.execute(
        select(Interview).where(
            and_(Interview.id == body.interview_id, Interview.user_id == current_user.id)
        )
    )
    interview = r.scalar_one_or_none()
    if not interview:
        raise HTTPException(404, "Interview not found")

    msgs_result = await db.execute(
        select(InterviewMessage)
        .where(InterviewMessage.interview_id == body.interview_id)
        .order_by(InterviewMessage.created_at)
    )
    code_result = await db.execute(
        select(CodeSubmission).where(CodeSubmission.interview_id == body.interview_id)
    )

    messages_list    = [_message_to_dict(m) for m in msgs_result.scalars().all()]
    code_submissions = [
        {
            "language":     cs.language,
            "passed_tests": cs.passed_tests,
            "total_tests":  cs.total_tests,
            "code":         cs.code,
        }
        for cs in code_result.scalars().all()
    ]

    evaluation = await evaluate_interview(
        job_role=interview.job_role,
        messages_list=messages_list,
        code_submissions=code_submissions,
    )

    interview.status            = "completed"
    interview.overall_score     = evaluation.get("overall_score")
    interview.technical_score   = evaluation.get("technical_score")
    interview.coding_score      = evaluation.get("coding_score")
    interview.behavioral_score  = evaluation.get("behavioral_score")
    interview.ai_recommendation = evaluation.get("recommendation")

    await db.commit()
    return evaluation


@app.post("/functions/v1/execute-code")
async def execute_code_endpoint(
    body: CodeExecuteRequest,
    current_user: Optional[User] = Depends(get_optional_user),
    invite_token: Optional[str] = Header(None, alias="x-invite-token"),
    db: AsyncSession = Depends(get_db),
):
    # Auth: JWT user OR invite token
    if not current_user and not invite_token:
        raise HTTPException(401, "Not authenticated")

    if invite_token and not current_user:
        r = await db.execute(
            select(Interview).where(
                and_(
                    Interview.id == body.interview_id,
                    Interview.invite_token == invite_token,
                )
            )
        )
        if not r.scalar_one_or_none():
            raise HTTPException(401, "Unauthorized: invalid token")

    LANGUAGE_MAP = {
        "javascript": {"language": "javascript", "version": "18.15.0"},
        "typescript": {"language": "typescript", "version": "5.0.3"},
        "python":     {"language": "python",     "version": "3.10.0"},
        "java":       {"language": "java",        "version": "15.0.2"},
    }
    lang_config = LANGUAGE_MAP.get(body.language, LANGUAGE_MAP["javascript"])

    EXT_MAP = {"python": "py", "java": "java", "typescript": "ts"}
    ext = EXT_MAP.get(body.language, "js")

    import time
    start_time = time.time()

    async with httpx.AsyncClient(timeout=30.0) as client:
        exec_resp = await client.post(
            f"{settings.PISTON_URL}/execute",
            json={
                "language": lang_config["language"],
                "version":  lang_config["version"],
                "files": [{"name": f"main.{ext}", "content": body.code}],
                "stdin":           "",
                "compile_timeout": 10000,
                "run_timeout":     10000,
            },
        )
    exec_data = exec_resp.json()
    execution_time = int((time.time() - start_time) * 1000)

    output    = exec_data.get("run", {}).get("output") or exec_data.get("compile", {}).get("output") or "No output"
    has_error = (exec_data.get("run", {}).get("code", 0) != 0) or (exec_data.get("compile", {}).get("code", 0) != 0)

    # Use a list to hold successful results to bypass stubborn linting on +=
    passed_list = []
    total_tests = len(body.test_cases or [])

    async with httpx.AsyncClient(timeout=30.0) as client:
        for tc in (body.test_cases or []):
            tc_resp = await client.post(
                f"{settings.PISTON_URL}/execute",
                json={
                    "language": lang_config["language"],
                    "version":  lang_config["version"],
                    "files": [{"name": f"main.{ext}", "content": body.code}],
                    "stdin":       tc.get("input", ""),
                    "run_timeout": 5000,
                },
            )
            tc_data   = tc_resp.json()
            tc_output = (tc_data.get("run", {}).get("output") or "").strip()
            if tc_output == (tc.get("expectedOutput", "")).strip():
                passed_list.append(1)

    passed_tests = len(passed_list)
    db.add(CodeSubmission(
        interview_id=body.interview_id,
        language=body.language,
        code=body.code,
        output=f"Error: {output}" if has_error else output,
        passed_tests=passed_tests,
        total_tests=total_tests,
        execution_time_ms=execution_time,
        status="error" if has_error else "completed",
    ))
    await db.commit()

    return {
        "output":        f"Error: {output}" if has_error else output,
        "passedTests":   passed_tests,
        "totalTests":    total_tests,
        "executionTime": execution_time,
        "status":        "error" if has_error else "completed",
    }


@app.post("/functions/v1/extract-text")
async def extract_text_endpoint(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
):
    """
    Extracts text from PDF, DOCX, or TXT files.
    Replaces the broken frontend-side 'regex' extraction.
    """
    content = await file.read()
    filename = file.filename.lower()
    text = ""

    try:
        if filename.endswith(".pdf"):
            doc = fitz.open(stream=content, filetype="pdf")
            text = "\n".join([page.get_text() for page in doc])
            doc.close()
        elif filename.endswith(".docx"):
            doc = docx.Document(io.BytesIO(content))
            text = "\n".join([p.text for p in doc.paragraphs])
        else:
            # Fallback to UTF-8 text
            text = content.decode("utf-8", errors="ignore")

        if not text.strip():
            raise ValueError("No text could be extracted from the document.")

        return {"text": text}
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Failed to extract text: {str(e)}")
