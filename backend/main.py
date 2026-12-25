"""
main.py - FastAPI application for IntelliHire local backend.

Route structure matches Supabase patterns so the frontend API layer needs
only a single base-URL change — all path shapes and response bodies are
identical to what supabase-js + Edge Functions returned.

Auth routes:  /auth/*
CRUD routes:  /rest/v1/<table>   (Supabase REST shim)
AI routes:    /functions/v1/<function-name>
"""

import json
import uuid
from typing import Any, Dict, List, Optional

from fastapi import BackgroundTasks, Depends, FastAPI, Header, HTTPException, Query, status, File, UploadFile, Request, Form  # type: ignore
from fastapi.exceptions import RequestValidationError  # type: ignore
from fastapi.responses import JSONResponse, Response as FastAPIResponse, FileResponse  # type: ignore
from fastapi.middleware.cors import CORSMiddleware  # type: ignore
import httpx  # type: ignore
import docx  # type: ignore
import fitz  # type: ignore # PyMuPDF
import io
import time
import tempfile
import subprocess
import sys
import os
import hashlib
import secrets
from datetime import datetime, timezone
from sqlalchemy import and_, or_, select, delete  # type: ignore
from sqlalchemy.ext.asyncio import AsyncSession  # type: ignore
from sqlalchemy.orm.attributes import flag_modified  # type: ignore

from auth import (  # type: ignore
    create_access_token,
    decode_token,
    get_current_user,
    get_optional_user,
    hash_password,
    verify_password,
)
from config import settings  # type: ignore
from database import AsyncSessionLocal, engine, get_db  # type: ignore
from routes.auth_recovery import router as auth_recovery_router  # type: ignore
from routes.compare import router as compare_router  # type: ignore
from routes.demo_requests import router as demo_requests_router  # type: ignore
from routes.speech import router as speech_router  # type: ignore
from routes.team import router as team_router  # type: ignore
from llm_service import (  # type: ignore
    _chat,
    _extract_json,
    ai_interview,
    evaluate_interview,
    generate_questions,
    score_answers,
)
from evaluation_service import (  # type: ignore
    evaluate_all_answers,
    generate_ideal_answer_and_rubric,
)
from adaptive_engine import execute_adaptive_turn  # type: ignore
from coding_evaluator import CodingEvaluator  # type: ignore
from storage import LocalStorageProvider, get_storage_provider  # type: ignore
from models import (  # type: ignore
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
    CandidateSubmission,
    CodingQuestion,
    CodingQuestionCreate,
    CodingResult,
    CodingSubmissionCreate,
    CodingTestCase,
    InterviewUpdate,
    CodeSubmission,
    MessageOut,
    Profile,
    QuestionOut,
    QuestionSelectionUpdate,
    ScoreAnswersRequest,
    TokenResponse,
    User,
    ATSCandidateStageWebhookRequest,
    ATSOutboundPayload,
    UserLogin,
    UserRegister,
    ResetPasswordRequest,
    DemoRequestCreate,
    # Proctoring models
    ProctoringConfiguration,
    ProctoringSession,
    ProctoringEvent,
    ProctoringConfigCreate,
    ProctoringConfigUpdate,
    ProctoringConfigOut,
    ProctoringSessionStart,
    ProctoringSessionOut,
    ProctoringEventCreate,
    ProctoringEventOut,
    ProctoringWarningResponse,
)
from coding_evaluator import CodingEvaluator  # type: ignore

# ─────────────────────────────────────────────
# App init
# ─────────────────────────────────────────────

app = FastAPI(title="Ingenium API", version="1.0.0")

# Compute allowed CORS origins dynamically
allowed_origins = [
    "http://localhost:8080",
    "http://127.0.0.1:8080",
    "http://localhost:8081",
    "http://127.0.0.1:8081",
    "http://localhost:8082",
    "http://127.0.0.1:8082",
    "http://localhost:8083",
    "http://127.0.0.1:8083",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
]
if getattr(settings, "FRONTEND_ORIGIN", None):
    for origin in settings.FRONTEND_ORIGIN.split(","):
        cleaned = origin.strip().rstrip("/")
        if cleaned and cleaned not in allowed_origins:
            allowed_origins.append(cleaned)

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_origin_regex=settings.CORS_ORIGIN_REGEX or None,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["*"],
)


# Health check lives at /health (defined below)



@app.middleware("http")
async def log_requests(request: Request, call_next):
    origin = request.headers.get("origin")
    print(f"DEBUG: Incoming {request.method} {request.url} from {origin}")
    try:
        response = await call_next(request)
        return response
    except Exception as e:
        import traceback
        err_trace = traceback.format_exc()
        print(f"DEBUG: CRASH in middleware: {str(e)}")
        with open("crash.log", "a") as f:
            f.write(f"\n--- CRASH AT {time.ctime()} ---\n")
            f.write(err_trace)
            f.write("\n----------------------------\n")
        
        # Determine safe CORS origin for error responses
        safe_origin = origin if origin else settings.primary_frontend_origin
        return JSONResponse(
            status_code=500,
            content={
                "detail": "Internal Server Error", 
                "error": str(e),
                "traceback": err_trace
            },
            headers={
                "Access-Control-Allow-Origin": safe_origin,
                "Access-Control-Allow-Credentials": "true"
            }
        )

@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    import traceback
    err_trace = traceback.format_exc()
    print(f"DEBUG: Global exception caught: {str(exc)}")
    with open("crash.log", "a") as f:
        f.write(f"\n--- GLOBAL EXCEPTION AT {time.ctime()} ---\n")
        f.write(err_trace)
        f.write("\n----------------------------\n")
    origin = request.headers.get("origin")
    safe_origin = origin if origin else settings.primary_frontend_origin
    return JSONResponse(
        status_code=500,
        content={
            "detail": "Internal Server Error", 
            "error": str(exc),
            "traceback": err_trace
        },
        headers={
            "Access-Control-Allow-Origin": safe_origin,
            "Access-Control-Allow-Credentials": "true"
        }
    )


@app.on_event("startup")
async def startup():
    """Validate production security settings and create tables on first run (idempotent)."""
    settings.validate_production_settings()
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    print(f"!!! Validation Error on {request.url.path}: {exc.errors()}")
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        content={"detail": exc.errors()},
    )


app.include_router(demo_requests_router)
app.include_router(compare_router)
app.include_router(speech_router)
app.include_router(auth_recovery_router)
app.include_router(team_router)



# ─────────────────────────────────────────────
# Free TTS — Microsoft Edge Neural Voices (edge-tts)
# No API key required. Uses Microsoft's Edge TTS cloud service.
# Called by the frontend instead of browser speechSynthesis (which is broken
# on Windows Chrome). Returns MP3 audio played via HTML <audio> element.
# ─────────────────────────────────────────────

@app.post("/functions/v1/tts")
async def text_to_speech(request: Request):
    """
    Convert text to speech using Microsoft Edge Neural TTS (free, no API key).
    Returns MP3 audio bytes. Frontend plays via new Audio(blobURL).
    
    Voice: en-US-AriaNeural (natural female) — same voice as Azure Neural TTS.
    Other options: en-US-GuyNeural, en-GB-SoniaNeural, en-IN-NeerjaNeural
    """
    try:
        import edge_tts  # type: ignore
    except ImportError:
        return JSONResponse(
            status_code=503,
            content={"detail": "edge-tts not installed. Run: pip install edge-tts"}
        )

    body = await request.json()
    text: str = (body.get("text") or "").strip()
    voice: str = body.get("voice", "en-US-AriaNeural")

    if not text:
        return JSONResponse(status_code=400, content={"detail": "text is required"})

    # Sanitise: strip markdown, limit length
    import re
    text = re.sub(r"\*+", "", text)
    text = re.sub(r"`+", "", text)
    text = re.sub(r"\[.*?\]", "", text)
    text = text.strip()[:3000]  # max 3000 chars per request

    try:
        communicate = edge_tts.Communicate(text, voice=voice, rate="-5%", volume="+0%")
        audio_chunks: list[bytes] = []
        async for chunk in communicate.stream():
            if chunk.get("type") == "audio" and "data" in chunk:
                data = chunk["data"]
                if data:
                    audio_chunks.append(data)

        if not audio_chunks:
            return JSONResponse(status_code=502, content={"detail": "edge-tts returned no audio"})

        audio_data = b"".join(audio_chunks)
        print(f"[TTS] Generated {len(audio_data)} bytes for voice={voice}, text_len={len(text)}")

        return FastAPIResponse(
            content=audio_data,
            media_type="audio/mpeg",
            headers={
                "Content-Disposition": "inline; filename=\"tts.mp3\"",
                "Cache-Control": "no-cache",
            }
        )
    except Exception as e:
        print(f"[TTS] edge-tts error: {e}")
        return JSONResponse(status_code=502, content={"detail": f"TTS generation failed: {str(e)}"})


# ─────────────────────────────────────────────
# Utility
# ─────────────────────────────────────────────

def _interview_to_dict(i: Interview) -> Dict[str, Any]:
    memory = i.structured_memory or {}
    submission_type = memory.get("submission_type")
    
    # Check if scheduled window has passed without completion
    sch = memory.get("schedule") or {}
    sch_end = sch.get("end_time")
    is_sch_expired = False
    if sch.get("enabled") and sch_end:
        try:
            end_dt = datetime.fromisoformat(sch_end.replace("Z", "+00:00"))
            is_sch_expired = end_dt < datetime.now(timezone.utc)
        except Exception:
            pass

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
        "duration_minutes":     getattr(i, "duration_minutes", 60) or 60,
        "started_at":           memory.get("started_at", None),
        "schedule":             memory.get("schedule", None),
        "submission_type":      submission_type,
        "auto_submitted":       submission_type == "auto_submitted",
        "schedule_expired":     is_sch_expired,
        "invite_token":         i.invite_token,
        "video_url":            getattr(i, "video_url", None),
        "recording_status":     getattr(i, "recording_status", None),
        "jd_file_path":         i.jd_file_path,
        "structured_memory":    memory,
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

def _run_locally(language: str, code: str, stdin: str, timeout_s: int = 15) -> Dict[str, Any]:
    """
    Local sandbox runner for Python, JS/TS, Java, and C++.
    Returns {stdout, stderr, returncode}.
    """
    try:
        with tempfile.TemporaryDirectory(prefix="ai_interview_exec_") as td:
            if language == "python":
                path = os.path.join(td, "main.py")
                with open(path, "w", encoding="utf-8") as f:
                    f.write(code)
                cmd = [sys.executable, path]
            elif language == "javascript":
                path = os.path.join(td, "main.js")
                with open(path, "w", encoding="utf-8") as f:
                    f.write(code)
                cmd = ["node", "main.js"]
            elif language == "typescript":
                path = os.path.join(td, "main.ts")
                with open(path, "w", encoding="utf-8") as f:
                    f.write(code)
                # Use tsx for direct execution of TypeScript on Node.js
                cmd = ["npx", "tsx", "main.ts"]
            elif language == "java":
                # User code must contain 'class Solution' if we follow standard patterns
                # our harness creates 'public class Main'
                path = os.path.join(td, "Main.java")
                # We also need to extract/ensure Solution class is in a file or same file
                # The harness will handle this by putting internal class or same-file class
                with open(path, "w", encoding="utf-8") as f:
                    f.write(code)
                
                # Compile
                compile_res = subprocess.run(["javac", "Main.java"], cwd=td, capture_output=True, text=True)
                if compile_res.returncode != 0:
                    return {"stdout": "", "stderr": f"Compilation Error:\n{compile_res.stderr}", "returncode": compile_res.returncode}
                
                cmd = ["java", "Main"]
            elif language == "cpp":
                path = os.path.join(td, "main.cpp")
                exe_name = "solution.exe" if os.name == 'nt' else "./solution"
                with open(path, "w", encoding="utf-8") as f:
                    f.write(code)
                
                # Compile
                compile_res = subprocess.run(["g++", "-O3", "main.cpp", "-o", "solution"], cwd=td, capture_output=True, text=True)
                if compile_res.returncode != 0:
                    return {"stdout": "", "stderr": f"Compilation Error:\n{compile_res.stderr}", "returncode": compile_res.returncode}
                
                cmd = [os.path.join(td, "solution")]
            else:
                return {"stdout": "", "stderr": f"Local execution not supported for language={language}", "returncode": 1}

            p = subprocess.run(
                cmd,
                input=stdin,
                text=True,
                capture_output=True,
                timeout=timeout_s,
                cwd=td,
            )
            return {"stdout": p.stdout or "", "stderr": p.stderr or "", "returncode": int(p.returncode)}
    except subprocess.TimeoutExpired:
        return {"stdout": "", "stderr": "Execution timed out", "returncode": 124}
    except Exception as e:
        return {"stdout": "", "stderr": f"Local execution error: {type(e).__name__}: {e}", "returncode": 1}


# ─────────────────────────────────────────────
# Health check
# ─────────────────────────────────────────────

@app.get("/health")
async def health():
    return {"status": "ok", "version": "1.0.0", "timestamp": datetime.now(timezone.utc).isoformat()}


# ═════════════════════════════════════════════
# AUTH ROUTES  /auth/*
# ═════════════════════════════════════════════

@app.post("/auth/v1/signup", response_model=TokenResponse)
async def signup(body: UserRegister, db: AsyncSession = Depends(get_db)):
    email = str(body.email).strip().lower()
    invited_role = "recruiter"

    if body.invite_token:
        payload = decode_token(body.invite_token)
        if payload.get("purpose") != "team_invite":
            raise HTTPException(status_code=403, detail="Invalid team invitation token")
        token_email = (payload.get("email") or payload.get("sub") or "").strip().lower()
        if token_email != email:
            raise HTTPException(status_code=403, detail="Invitation token does not match email")
        if payload.get("role") in ("recruiter", "hiring_manager", "admin"):
            invited_role = payload["role"]
    else:
        # Public self-signup is disabled once an initial portal user exists
        any_user_res = await db.execute(select(User.id).limit(1))
        if any_user_res.scalar_one_or_none() is not None:
            raise HTTPException(
                status_code=403,
                detail="Public registration is disabled. Ask an existing portal member to invite or add you.",
            )
        invited_role = "admin"

    existing = await db.execute(select(User).where(User.email == email))
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=400, detail="Email already registered")

    user = User(
        email=email,
        password_hash=hash_password(body.password),
        full_name=body.full_name,
    )
    db.add(user)
    await db.flush()   # get user.id

    profile = Profile(user_id=user.id, full_name=body.full_name, role=invited_role)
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


@app.post("/auth/v1/reset-password")
async def reset_password(
    body: ResetPasswordRequest,
    current_user: Optional[User] = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(User).where(User.email == body.email))
    user = result.scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=404, detail="No account found with this email address")

    authorized = False
    if body.reset_token:
        payload = decode_token(body.reset_token)
        if payload.get("purpose") == "password_reset" and payload.get("sub") == str(user.id):
            authorized = True
    elif body.current_password:
        if current_user and current_user.id != user.id:
            raise HTTPException(status_code=403, detail="Forbidden")
        if not verify_password(body.current_password, user.password_hash):
            raise HTTPException(status_code=401, detail="Current password is incorrect")
        authorized = True

    if not authorized:
        raise HTTPException(
            status_code=403,
            detail="Current password or a valid reset token is required to change your password.",
        )

    user.password_hash = hash_password(body.new_password)
    await db.commit()
    return {"message": "Password updated successfully. You can now sign in with your new password."}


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

@app.get("/rest/v1/interviews/{i_id}")
async def get_interview(
    i_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    try:
        u_id = uuid.UUID(i_id)
        result = await db.execute(select(Interview).where(Interview.id == u_id))
        interview = result.scalar_one_or_none()
        if not interview:
            raise HTTPException(404, "Interview not found")
        if interview.user_id != current_user.id:
            raise HTTPException(403, "Forbidden")
        return _interview_to_dict(interview)
    except ValueError:
        raise HTTPException(400, "Invalid UUID format")

@app.patch("/rest/v1/interviews/{i_id}")
async def patch_interview(
    i_id: str,
    body: Dict[str, Any],
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    try:
        u_id = uuid.UUID(i_id)
        result = await db.execute(select(Interview).where(Interview.id == u_id))
        interview = result.scalar_one_or_none()
        if not interview:
            raise HTTPException(404, "Interview not found")
        if interview.user_id != current_user.id:
            raise HTTPException(403, "Forbidden")
        
        mem = dict(interview.structured_memory or {})
        for k, v in body.items():
            if k == "schedule":
                mem["schedule"] = v
                if isinstance(v, dict) and v.get("enabled"):
                    if interview.status == "pending":
                        interview.status = "scheduled"
                elif isinstance(v, dict) and not v.get("enabled"):
                    if interview.status == "scheduled":
                        interview.status = "pending"
            elif k == "duration_minutes":
                interview.duration_minutes = int(v) if v is not None else 60
            elif hasattr(interview, k):
                setattr(interview, k, v)
            else:
                mem[k] = v

        interview.structured_memory = mem
        flag_modified(interview, "structured_memory")

        # Keep ProctoringConfiguration table in sync if proctoring settings were updated
        if "proctoring" in body and isinstance(body["proctoring"], dict):
            proc_body = body["proctoring"]
            cfg_res = await db.execute(
                select(ProctoringConfiguration).where(
                    ProctoringConfiguration.interview_id == interview.id
                )
            )
            proc_cfg = cfg_res.scalar_one_or_none()
            is_enabled = bool(proc_body.get("enabled", proc_body.get("active", False)))
            max_warn = int(proc_body.get("max_warnings", proc_body.get("strike_limit", 3)))
            if proc_cfg:
                proc_cfg.enabled = is_enabled
                proc_cfg.max_warnings = max_warn
                if "require_camera" in proc_body or "face_detection_enabled" in proc_body:
                    proc_cfg.face_detection_enabled = bool(
                        proc_body.get("face_detection_enabled", proc_body.get("require_camera", True))
                    )
                if "tab_switch_alert" in proc_body or "tab_switch_detection_enabled" in proc_body:
                    proc_cfg.tab_switch_detection_enabled = bool(
                        proc_body.get("tab_switch_detection_enabled", proc_body.get("tab_switch_alert", True))
                    )
            else:
                db.add(ProctoringConfiguration(
                    id=str(uuid.uuid4()),
                    interview_id=interview.id,
                    enabled=is_enabled,
                    max_warnings=max_warn,
                    face_detection_enabled=bool(proc_body.get("face_detection_enabled", proc_body.get("require_camera", True))),
                    tab_switch_detection_enabled=bool(proc_body.get("tab_switch_detection_enabled", proc_body.get("tab_switch_alert", True))),
                ))

        await db.commit()
        await db.refresh(interview)
        return _interview_to_dict(interview)
    except ValueError:
        raise HTTPException(400, "Invalid UUID format")


@app.delete("/rest/v1/interviews/{i_id}")
async def delete_interview(
    i_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    try:
        u_id = uuid.UUID(i_id)
        result = await db.execute(select(Interview).where(Interview.id == u_id))
        interview = result.scalar_one_or_none()
        if not interview:
            raise HTTPException(404, "Interview not found")
        if interview.user_id != current_user.id:
            raise HTTPException(403, "Forbidden")

        await db.delete(interview)
        await db.commit()
        return {"status": "ok", "message": "Interview deleted successfully"}
    except ValueError:
        raise HTTPException(400, "Invalid UUID format")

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
    interviews = result.scalars().all()

    # Reconcile any in_progress interviews whose duration has elapsed
    now = datetime.now(timezone.utc)
    changed = False
    for i in interviews:
        mem = dict(i.structured_memory or {})
        if i.status == "in_progress":
            started_at_str = mem.get("started_at")
            dur_mins = getattr(i, "duration_minutes", 60) or 60
            ref_time = None
            if started_at_str:
                try:
                    ref_time = datetime.fromisoformat(started_at_str.replace("Z", "+00:00"))
                except Exception:
                    pass
            elif i.created_at:
                ref_time = i.created_at if i.created_at.tzinfo else i.created_at.replace(tzinfo=timezone.utc)

            if ref_time and (now - ref_time).total_seconds() > dur_mins * 60:
                i.status = "completed"
                mem["submission_type"] = "auto_submitted"
                i.structured_memory = mem
                flag_modified(i, "structured_memory")
                changed = True

    if changed:
        await db.commit()

    return [_interview_to_dict(i) for i in interviews]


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
        compliance_accepted=False,
        save_video_recording=False,
        show_candidate_video=False,
        duration_minutes=60,
    )
    db.add(interview)
    await db.commit()
    await db.refresh(interview)
    return _interview_to_dict(interview)


# Duplicate GET /rest/v1/interviews/{interview_id} removed; handled by get_interview above.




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
        try:
            i_uuid = uuid.UUID(str(interview_id))
        except Exception:
            i_uuid = interview_id

        # Candidates always only see selected questions
        result = await db.execute(
            select(InterviewQuestion)
            .where(
                and_(
                    or_(InterviewQuestion.interview_id == interview_id, InterviewQuestion.interview_id == i_uuid),
                    InterviewQuestion.selected == True,
                )
            )
            .order_by(InterviewQuestion.order_index)
        )
    elif current_user:
        try:
            i_uuid = uuid.UUID(str(interview_id))
        except Exception:
            i_uuid = interview_id

        r = await db.execute(
            select(Interview).where(
                and_(
                    or_(Interview.id == interview_id, Interview.id == i_uuid),
                    Interview.user_id == current_user.id
                )
            )
        )
        if not r.scalar_one_or_none():
            raise HTTPException(403, "Forbidden")
        # Recruiter: optionally filter by selected
        q = select(InterviewQuestion).where(
            or_(InterviewQuestion.interview_id == interview_id, InterviewQuestion.interview_id == i_uuid)
        )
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
    if current_user:
        allowed.update({"question_text", "difficulty", "ideal_answer", "rubric", "question_type", "order_index"})
    for field, value in body.items():
        if field in allowed:
            setattr(q, field, value)

    await db.commit()
    await db.refresh(q)
    return _question_to_dict(q)


@app.post("/rest/v1/interview_questions", status_code=201)
async def create_interview_question_endpoint(
    body: Dict[str, Any],
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    interview_id = body.get("interview_id")
    if not interview_id:
        raise HTTPException(400, "interview_id is required")
    try:
        u_id = uuid.UUID(str(interview_id))
    except Exception:
        raise HTTPException(400, "Invalid interview_id UUID")

    r = await db.execute(select(Interview).where(and_(Interview.id == u_id, Interview.user_id == current_user.id)))
    if not r.scalar_one_or_none():
        raise HTTPException(403, "Forbidden")
    
    q = InterviewQuestion(
        interview_id=u_id,
        question_text=body.get("question_text", ""),
        question_type=body.get("question_type", "technical"),
        difficulty=body.get("difficulty", "medium").lower(),
        selected=body.get("selected", True),
        order_index=int(body.get("order_index", 0)),
        ideal_answer=body.get("ideal_answer"),
    )
    db.add(q)
    await db.commit()
    await db.refresh(q)
    return _question_to_dict(q)


@app.delete("/rest/v1/interview_questions/{question_id}")
async def delete_interview_question_endpoint(
    question_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    try:
        u_id = uuid.UUID(str(question_id))
    except Exception:
        raise HTTPException(400, "Invalid question_id UUID")

    r = await db.execute(select(InterviewQuestion).where(InterviewQuestion.id == u_id))
    q = r.scalar_one_or_none()
    if not q:
        raise HTTPException(404, "Question not found")
    ir = await db.execute(select(Interview).where(and_(Interview.id == q.interview_id, Interview.user_id == current_user.id)))
    if not ir.scalar_one_or_none():
        raise HTTPException(403, "Forbidden")

    await db.delete(q)
    await db.commit()
    return {"status": "ok"}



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
    """Candidates can update: status, candidate_name, candidate_email, candidate_experience, and submission_type."""
    result = await db.execute(
        select(Interview).where(Interview.invite_token == token)
    )
    interview = result.scalar_one_or_none()
    if not interview:
        raise HTTPException(404, "Interview not found")

    safe_fields = {"status", "candidate_name", "candidate_email", "candidate_experience"}
    mem = dict(interview.structured_memory or {})
    modified = False

    for field, value in body.items():
        if field in safe_fields:
            setattr(interview, field, value)
            if field == "status" and value == "in_progress":
                if not mem.get("started_at"):
                    mem["started_at"] = datetime.now(timezone.utc).isoformat()
                    modified = True
            elif field == "status" and value == "completed":
                # If candidate is completing, record submission_type if provided
                sub_type = body.get("submission_type")
                if sub_type:
                    mem["submission_type"] = sub_type
                    modified = True
        elif field == "submission_type":
            mem["submission_type"] = value
            modified = True

    if modified:
        interview.structured_memory = mem
        flag_modified(interview, "structured_memory")

    await db.commit()
    await db.refresh(interview)
    return _interview_to_dict(interview)


# ═══════════════════════════════════════════════════════════
# PROCTORING ROUTES  /rest/v1/proctoring/*
# ═══════════════════════════════════════════════════════════

# ── helpers ──────────────────────────────────────────────

# Event types that increment the warning counter
_WARNING_EVENT_TYPES = {
    "TAB_SWITCH",
    "FACE_ABSENT",
    "MULTIPLE_FACES",
    "FULLSCREEN_EXIT",
    "CAMERA_DISCONNECT",
    "WINDOW_BLUR",
    "CAMERA_PERMISSION_REVOKED",
    "SUSPICIOUS_INTERRUPTION",
}

# Default cooldown (seconds) per event type to avoid duplicate warnings
_DEFAULT_COOLDOWNS: Dict[str, int] = {
    "TAB_SWITCH": 8,
    "FACE_ABSENT": 12,
    "MULTIPLE_FACES": 10,
    "FULLSCREEN_EXIT": 10,
    "CAMERA_DISCONNECT": 8,
    "WINDOW_BLUR": 10,
    "CAMERA_PERMISSION_REVOKED": 0,
    "SUSPICIOUS_INTERRUPTION": 10,
}


async def _resolve_invite_token(
    db: AsyncSession,
    x_invite_token: Optional[str] = None,
) -> Interview:
    """Return the Interview for a valid invite token or raise 401/404."""
    if not x_invite_token:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Missing x-invite-token header")
    result = await db.execute(
        select(Interview).where(Interview.invite_token == x_invite_token)
    )
    interview = result.scalar_one_or_none()
    if not interview:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Interview not found for token")
    return interview


# ── recruiter: manage proctoring config ──────────────────

@app.get("/rest/v1/proctoring/config/{interview_id}")
async def get_proctoring_config(
    interview_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_user),
    x_invite_token: Optional[str] = Header(None),
):
    """Fetch the proctoring configuration for an interview (recruiter JWT or candidate token)."""
    if not current_user and not x_invite_token:
        raise HTTPException(401, "Authentication or invite token required")

    try:
        i_uuid = uuid.UUID(str(interview_id))
    except ValueError:
        raise HTTPException(400, "Invalid interview_id UUID format")

    iv_res = await db.execute(select(Interview).where(Interview.id == i_uuid))
    iv = iv_res.scalar_one_or_none()
    if not iv:
        raise HTTPException(404, "Interview not found")

    if x_invite_token:
        if iv.invite_token != x_invite_token:
            raise HTTPException(403, "Invalid invite token for interview")
    elif current_user:
        if iv.user_id != current_user.id:
            raise HTTPException(403, "Forbidden")

    result = await db.execute(
        select(ProctoringConfiguration).where(
            ProctoringConfiguration.interview_id == i_uuid
        )
    )
    config = result.scalar_one_or_none()
    if not config:
        # Fall back to structured_memory if available on Interview
        mem_proc = (iv.structured_memory or {}).get("proctoring", {})
        if mem_proc:
            return {
                "id": str(uuid.uuid4()),
                "interview_id": interview_id,
                "enabled": mem_proc.get("enabled", mem_proc.get("active", False)),
                "max_warnings": int(mem_proc.get("max_warnings", mem_proc.get("strike_limit", 3))),
                "auto_terminate": mem_proc.get("auto_terminate", True),
                "face_detection_enabled": mem_proc.get("face_detection_enabled", mem_proc.get("require_camera", True)),
                "multiple_face_detection_enabled": mem_proc.get("multiple_face_detection_enabled", True),
                "absence_detection_enabled": mem_proc.get("absence_detection_enabled", True),
                "tab_switch_detection_enabled": mem_proc.get("tab_switch_detection_enabled", mem_proc.get("tab_switch_alert", True)),
                "window_focus_detection_enabled": mem_proc.get("window_focus_detection_enabled", True),
                "fullscreen_detection_enabled": mem_proc.get("fullscreen_detection_enabled", True),
                "camera_disconnect_detection_enabled": mem_proc.get("camera_disconnect_detection_enabled", True),
                "rules_config": {},
                "created_at": datetime.now(timezone.utc).isoformat(),
                "updated_at": datetime.now(timezone.utc).isoformat(),
            }
        raise HTTPException(404, "Proctoring configuration not found")
    return ProctoringConfigOut.model_validate(config)


@app.post("/rest/v1/proctoring/config", response_model=ProctoringConfigOut)
async def create_proctoring_config(
    body: ProctoringConfigCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Recruiter creates or replaces the proctoring configuration for an interview."""
    try:
        i_uuid = uuid.UUID(str(body.interview_id))
    except ValueError:
        raise HTTPException(400, "Invalid interview_id UUID format")

    iv_res = await db.execute(select(Interview).where(Interview.id == i_uuid))
    iv = iv_res.scalar_one_or_none()
    if not iv:
        raise HTTPException(404, "Interview not found")
    if iv.user_id != current_user.id:
        raise HTTPException(403, "Forbidden")

    # Upsert: delete existing then insert (simpler than merge across dialects)
    existing = await db.execute(
        select(ProctoringConfiguration).where(
            ProctoringConfiguration.interview_id == i_uuid
        )
    )
    old = existing.scalar_one_or_none()
    if old:
        await db.delete(old)
        await db.flush()

    config = ProctoringConfiguration(
        id=str(uuid.uuid4()),
        **body.model_dump(),
    )
    db.add(config)
    await db.commit()
    await db.refresh(config)
    return ProctoringConfigOut.model_validate(config)


@app.patch("/rest/v1/proctoring/config/{interview_id}", response_model=ProctoringConfigOut)
async def update_proctoring_config(
    interview_id: str,
    body: ProctoringConfigUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Recruiter updates specific fields of the proctoring configuration."""
    try:
        i_uuid = uuid.UUID(str(interview_id))
    except ValueError:
        raise HTTPException(400, "Invalid interview_id UUID format")

    iv_res = await db.execute(select(Interview).where(Interview.id == i_uuid))
    iv = iv_res.scalar_one_or_none()
    if not iv:
        raise HTTPException(404, "Interview not found")
    if iv.user_id != current_user.id:
        raise HTTPException(403, "Forbidden")

    result = await db.execute(
        select(ProctoringConfiguration).where(
            ProctoringConfiguration.interview_id == i_uuid
        )
    )
    config = result.scalar_one_or_none()
    if not config:
        raise HTTPException(404, "Proctoring configuration not found")

    for field, value in body.model_dump(exclude_unset=True).items():
        setattr(config, field, value)

    await db.commit()
    await db.refresh(config)
    return ProctoringConfigOut.model_validate(config)


# ── candidate: start / end proctoring session ────────────

@app.post("/rest/v1/proctoring/session/start", response_model=ProctoringSessionOut)
async def start_proctoring_session(
    body: ProctoringSessionStart,
    db: AsyncSession = Depends(get_db),
    x_invite_token: Optional[str] = Header(None),
):
    """Candidate starts (or resumes) a proctoring session for their interview."""
    interview = await _resolve_invite_token(db, x_invite_token)

    if str(interview.id) != str(body.interview_id):
        raise HTTPException(403, "Token does not match interview")

    # Fetch proctoring config
    cfg_result = await db.execute(
        select(ProctoringConfiguration).where(
            ProctoringConfiguration.interview_id == body.interview_id
        )
    )
    config = cfg_result.scalar_one_or_none()

    # Check for an existing active session (page refresh recovery)
    existing_result = await db.execute(
        select(ProctoringSession).where(
            ProctoringSession.interview_id == body.interview_id,
            ProctoringSession.status == "active",
        )
    )
    existing_session = existing_result.scalar_one_or_none()
    if existing_session:
        return ProctoringSessionOut.model_validate(existing_session)

    # Convert config to dict snapshot safely
    config_dict = {}
    if config:
        config_dict = {
            "enabled": config.enabled,
            "max_warnings": config.max_warnings,
            "auto_terminate": config.auto_terminate,
            "face_detection_enabled": config.face_detection_enabled,
            "multiple_face_detection_enabled": config.multiple_face_detection_enabled,
            "absence_detection_enabled": config.absence_detection_enabled,
            "camera_disconnect_detection_enabled": config.camera_disconnect_detection_enabled,
            "tab_switch_detection_enabled": config.tab_switch_detection_enabled,
            "window_focus_detection_enabled": config.window_focus_detection_enabled,
            "fullscreen_detection_enabled": config.fullscreen_detection_enabled,
            "rules_config": config.rules_config or {},
        }

    session = ProctoringSession(
        id=str(uuid.uuid4()),
        interview_id=body.interview_id,
        candidate_name=body.candidate_name,
        status="active",
        warning_count=0,
        max_warnings=config.max_warnings if config else 3,
        config_snapshot=config_dict,
        started_at=datetime.now(timezone.utc),
    )
    db.add(session)
    await db.commit()
    await db.refresh(session)
    return ProctoringSessionOut.model_validate(session)


@app.post("/rest/v1/proctoring/session/{session_id}/end")
async def end_proctoring_session(
    session_id: str,
    db: AsyncSession = Depends(get_db),
    x_invite_token: Optional[str] = Header(None),
):
    """Candidate ends their proctoring session on interview completion."""
    if not x_invite_token:
        raise HTTPException(401, "Missing x-invite-token header")

    result = await db.execute(
        select(ProctoringSession).where(ProctoringSession.id == session_id)
    )
    session = result.scalar_one_or_none()
    if not session:
        raise HTTPException(404, "Proctoring session not found")

    # Verify token matches interview
    interview_result = await db.execute(
        select(Interview).where(
            Interview.id == session.interview_id,
            Interview.invite_token == x_invite_token,
        )
    )
    if not interview_result.scalar_one_or_none():
        raise HTTPException(403, "Token does not match session interview")

    if session.status == "active":
        session.status = "completed"
        session.ended_at = datetime.now(timezone.utc)
        await db.commit()

    return {"status": "ended"}


# ── candidate: record violation event ────────────────────

@app.post("/rest/v1/proctoring/event", response_model=ProctoringWarningResponse)
async def record_proctoring_event(
    body: ProctoringEventCreate,
    db: AsyncSession = Depends(get_db),
    x_invite_token: Optional[str] = Header(None),
):
    """Candidate records a proctoring violation event (server-authoritative warnings)."""
    if not x_invite_token:
        raise HTTPException(401, "Missing x-invite-token header")

    # Load session
    sess_result = await db.execute(
        select(ProctoringSession).where(ProctoringSession.id == body.session_id)
    )
    session = sess_result.scalar_one_or_none()
    if not session:
        raise HTTPException(404, "Proctoring session not found")

    # Verify token ownership
    iv_result = await db.execute(
        select(Interview).where(
            Interview.id == session.interview_id,
            Interview.invite_token == x_invite_token,
        )
    )
    interview = iv_result.scalar_one_or_none()
    if not interview:
        raise HTTPException(403, "Token does not match session interview")

    if session.status == "terminated_violation":
        return ProctoringWarningResponse(
            warning_count=session.warning_count,
            max_warnings=session.max_warnings,
            is_terminated=True,
            termination_reason=session.termination_reason,
            event_recorded=False,
            duplicate=True,
        )

    # ── Duplicate-event check ──────────────────────────────
    if body.event_hash:
        dup_result = await db.execute(
            select(ProctoringEvent).where(
                ProctoringEvent.session_id == session.id,
                ProctoringEvent.event_hash == body.event_hash,
            )
        )
        if dup_result.scalar_one_or_none():
            return ProctoringWarningResponse(
                warning_count=session.warning_count,
                max_warnings=session.max_warnings,
                is_terminated=False,
                event_recorded=False,
                duplicate=True,
            )

    # ── Cooldown check ────────────────────────────────────
    is_warning_type = body.event_type in _WARNING_EVENT_TYPES
    cooldown_blocked = False

    if is_warning_type:
        cooldown_secs = _DEFAULT_COOLDOWNS.get(body.event_type, 10)
        # Allow per-rule cooldown override from config snapshot
        rules: Dict = {}
        snapshot = session.config_snapshot or {}
        if isinstance(snapshot, dict):
            rules = snapshot.get("rules_config", {})
        rule_cd = rules.get(body.event_type, {})
        if isinstance(rule_cd, dict) and "cooldown_seconds" in rule_cd:
            cooldown_secs = rule_cd["cooldown_seconds"]

        if cooldown_secs > 0:
            last_result = await db.execute(
                select(ProctoringEvent)
                .where(
                    ProctoringEvent.session_id == session.id,
                    ProctoringEvent.event_type == body.event_type,
                )
                .order_by(ProctoringEvent.created_at.desc())
                .limit(1)
            )
            last_event = last_result.scalar_one_or_none()
            if last_event and last_event.created_at:
                last_ts = (
                    last_event.created_at
                    if last_event.created_at.tzinfo is not None
                    else last_event.created_at.replace(tzinfo=timezone.utc)
                )
                elapsed = (
                    datetime.now(timezone.utc) - last_ts
                ).total_seconds()
                if elapsed < cooldown_secs:
                    cooldown_blocked = True

    # Compute event_hash if not provided
    event_hash = body.event_hash
    if not event_hash:
        bucket = int(time.time() // 5)  # 5-second dedup window
        raw = f"{session.id}:{body.event_type}:{bucket}"
        event_hash = hashlib.sha256(raw.encode()).hexdigest()

    # ── Persist event ─────────────────────────────────────
    new_event = ProctoringEvent(
        id=str(uuid.uuid4()),
        session_id=session.id,
        event_type=body.event_type,
        severity=body.severity,
        description=body.description,
        event_metadata=body.metadata or {},
        event_hash=event_hash,
        warning_contributed=False,
    )
    db.add(new_event)

    # ── Warning logic ─────────────────────────────────────
    warning_issued = False
    terminated = False
    termination_reason: Optional[str] = None

    if is_warning_type and not cooldown_blocked:
        session.warning_count += 1
        new_event.warning_contributed = True
        new_event.warning_number = session.warning_count
        warning_issued = True

        cfg_snap = session.config_snapshot or {}
        auto_terminate = cfg_snap.get("auto_terminate", True) if isinstance(cfg_snap, dict) else True

        if session.warning_count >= session.max_warnings and auto_terminate:
            session.status = "terminated_violation"
            session.ended_at = datetime.now(timezone.utc)
            termination_reason = f"Maximum warnings reached ({session.max_warnings}) — terminated by proctoring system"
            session.termination_reason = termination_reason
            # Mark the interview as flagged
            interview.status = "flagged"
            mem = dict(interview.structured_memory or {})
            mem["proctoring_terminated"] = True
            mem["proctoring_termination_reason"] = termination_reason
            mem["proctoring_terminated_at"] = datetime.now(timezone.utc).isoformat()
            interview.structured_memory = mem
            flag_modified(interview, "structured_memory")
            terminated = True

    await db.commit()
    await db.refresh(session)

    return ProctoringWarningResponse(
        warning_count=session.warning_count,
        max_warnings=session.max_warnings,
        is_terminated=terminated or session.status == "terminated_violation",
        termination_reason=session.termination_reason if terminated else None,
        event_recorded=True,
        duplicate=False,
        warning_issued=warning_issued,
        warning_number=new_event.warning_number if warning_issued else None,
    )


# ── recruiter: read session / events ─────────────────────

@app.get("/rest/v1/proctoring/session/{interview_id}")
async def get_proctoring_session(
    interview_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Recruiter fetches the most recent proctoring session for an interview."""
    try:
        i_uuid = uuid.UUID(str(interview_id))
    except ValueError:
        raise HTTPException(400, "Invalid interview_id UUID format")

    iv_res = await db.execute(select(Interview).where(Interview.id == i_uuid))
    iv = iv_res.scalar_one_or_none()
    if not iv:
        raise HTTPException(404, "Interview not found")
    if iv.user_id != current_user.id:
        raise HTTPException(403, "Forbidden")

    result = await db.execute(
        select(ProctoringSession)
        .where(ProctoringSession.interview_id == i_uuid)
        .order_by(ProctoringSession.started_at.desc())
        .limit(1)
    )
    session = result.scalar_one_or_none()
    if not session:
        raise HTTPException(404, "No proctoring session found for this interview")
    return ProctoringSessionOut.model_validate(session)


@app.get("/rest/v1/proctoring/events/{session_id}")
async def get_proctoring_events(
    session_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Recruiter fetches all proctoring events for a session, ordered by time."""
    try:
        s_uuid = uuid.UUID(str(session_id))
    except ValueError:
        raise HTTPException(400, "Invalid session_id UUID format")

    sess_res = await db.execute(select(ProctoringSession).where(ProctoringSession.id == s_uuid))
    sess = sess_res.scalar_one_or_none()
    if not sess:
        raise HTTPException(404, "Proctoring session not found")

    iv_res = await db.execute(select(Interview).where(Interview.id == sess.interview_id))
    iv = iv_res.scalar_one_or_none()
    if not iv or iv.user_id != current_user.id:
        raise HTTPException(403, "Forbidden")

    result = await db.execute(
        select(ProctoringEvent)
        .where(ProctoringEvent.session_id == s_uuid)
        .order_by(ProctoringEvent.created_at.asc())
    )
    events = result.scalars().all()
    return [ProctoringEventOut.model_validate(e) for e in events]


# ── video recording upload & stream ─────────────────────


@app.post("/rest/v1/proctoring/video/upload")
async def upload_proctoring_video(
    interview_id: str = Form(...),
    video: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    x_invite_token: Optional[str] = Header(None),
):
    """Candidate uploads proctoring recording webm upon completion."""
    interview = await _resolve_invite_token(db, x_invite_token)
    if str(interview.id) != str(interview_id):
        raise HTTPException(403, "Token does not match interview")

    storage = get_storage_provider()
    storage_key = f"{interview_id}.webm"
    contents = await video.read()
    clean_content_type = (video.content_type or "video/webm").split(";")[0].strip() or "video/webm"
    print(f"[PROCTORING VIDEO] Uploading {len(contents)} bytes to {type(storage).__name__} ({clean_content_type})")
    await storage.upload(
        storage_key,
        contents,
        content_type=clean_content_type,
    )

    # Update interview record
    interview.video_url = f"/rest/v1/proctoring/video/{interview_id}"
    interview.recording_status = "available"
    await db.commit()

    return {"status": "saved", "video_url": interview.video_url}


@app.post("/rest/v1/proctoring/video/upload-url")
async def get_proctoring_video_upload_url(
    body: Dict[str, Any],
    db: AsyncSession = Depends(get_db),
    x_invite_token: Optional[str] = Header(None),
):
    """Return a pre-signed direct upload URL when storage supports it (e.g. Supabase Storage)."""
    interview_id = str(body.get("interview_id") or "").strip()
    if not interview_id:
        raise HTTPException(400, "interview_id is required")
    interview = await _resolve_invite_token(db, x_invite_token)
    if str(interview.id) != interview_id:
        raise HTTPException(403, "Token does not match interview")

    storage = get_storage_provider()
    storage_key = f"{interview_id}.webm"
    try:
        signed_payload = await storage.create_signed_upload_url(storage_key, expires_in=300)
    except Exception as exc:
        print(f"[PROCTORING UPLOAD URL WARN] Falling back to backend upload: {exc}")
        signed_payload = None

    if not signed_payload:
        return {"direct_upload": False, "storage_key": storage_key}

    return {
        "direct_upload": True,
        "signed_url": signed_payload.get("signed_url"),
        "token": signed_payload.get("token"),
        "storage_key": storage_key,
    }


@app.post("/rest/v1/proctoring/video/confirm")
async def confirm_proctoring_video_upload(
    body: Dict[str, Any],
    db: AsyncSession = Depends(get_db),
    x_invite_token: Optional[str] = Header(None),
):
    """Mark a candidate recording available after direct-to-storage upload finishes."""
    interview_id = str(body.get("interview_id") or "").strip()
    if not interview_id:
        raise HTTPException(400, "interview_id is required")
    interview = await _resolve_invite_token(db, x_invite_token)
    if str(interview.id) != interview_id:
        raise HTTPException(403, "Token does not match interview")

    interview.video_url = f"/rest/v1/proctoring/video/{interview_id}"
    interview.recording_status = "available"
    await db.commit()
    return {"status": "saved", "video_url": interview.video_url}


@app.get("/rest/v1/proctoring/video/{interview_id}")
async def get_proctoring_video(
    interview_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_user),
    x_invite_token: Optional[str] = Header(None),
):
    """Stream or serve the stored proctoring video recording (recruiter owner or candidate token)."""
    if not current_user and not x_invite_token:
        raise HTTPException(
            status.HTTP_401_UNAUTHORIZED,
            "Authentication or invite token required",
        )

    if current_user:
        try:
            uuid.UUID(str(interview_id))
        except ValueError:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Interview not found")

        result = await db.execute(select(Interview).where(Interview.id == interview_id))
        interview = result.scalar_one_or_none()
        if not interview:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Interview not found")
        if interview.user_id != current_user.id:
            raise HTTPException(
                status.HTTP_403_FORBIDDEN,
                "Not authorized to access this recording",
            )
    else:
        token_interview = await _resolve_invite_token(db, x_invite_token)
        if str(token_interview.id) != str(interview_id):
            raise HTTPException(
                status.HTTP_403_FORBIDDEN,
                "Token does not match interview",
            )

    storage = get_storage_provider()
    storage_key = f"{interview_id}.webm"

    if isinstance(storage, LocalStorageProvider):
        file_path = storage.get_file_path(storage_key)
        if not file_path.is_file():
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Recording not found")
        return FileResponse(
            str(file_path),
            media_type="video/webm",
            filename=f"proctoring_{interview_id}.webm",
        )

    try:
        data = await storage.download(storage_key)
    except FileNotFoundError:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Recording not found")

    return FastAPIResponse(
        content=data,
        media_type="video/webm",
        headers={
            "Content-Disposition": f'inline; filename="proctoring_{interview_id}.webm"'
        },
    )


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
    
    if x_invite_token:
        # Candidate access: verify token matches the interview
        res = await db.execute(
            select(Interview).where(
                and_(Interview.id == interview_id, Interview.invite_token == x_invite_token)
            )
        )
        interview = res.scalar_one_or_none()
    elif current_user:
        # Recruiter access: ensure they own the interview
        res = await db.execute(
            select(Interview).where(
                and_(Interview.id == interview_id, Interview.user_id == current_user.id)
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

    # If the requested round has no selected questions, but other selected questions exist,
    # auto-switch to the round that actually has questions (e.g. behavioral if no technical questions selected)
    if not selected_questions and all_selected:
        available_types = [q.question_type.strip().lower() for q in all_selected]
        for fallback_round in ["behavioral", "technical"]:
            if fallback_round in available_types:
                round_lower = fallback_round
                selected_questions = [
                    {"id": str(q.id), "text": q.question_text}
                    for q in all_selected
                    if q.question_type.strip().lower() == round_lower
                ]
                print(f"[ROUND FALLBACK] Switched round to '{round_lower}' based on available selected questions.")
                break

    # ── DEBUG: print exactly what questions we got for this round ──────────
    print(f"\n{'='*60}")
    print(f"[ROUND] {round_lower.upper()} | Interview: {body.interview_id}")
    print(f"[ALL SELECTED] {len(all_selected)} total, types: {[q.question_type for q in all_selected]}")
    print(f"[FOR THIS ROUND] {len(selected_questions)} question(s)")
    for i, q in enumerate(selected_questions):
        print(f"  Q{i+1}: {q['text'][:80]}...")
    print(f"{'='*60}\n")

    # ── Adaptive Interview Engine ──────────────────────────────────────────
    raw_mem = getattr(interview, "structured_memory", None)
    curr_mem: Dict[str, Any] = dict(raw_mem) if isinstance(raw_mem, dict) else {}
    active_q_info = curr_mem.get("active_question") or {}
    active_q_id_str = active_q_info.get("id")
    active_q_uuid = None
    if active_q_id_str:
        try:
            active_q_uuid = uuid.UUID(str(active_q_id_str))
        except Exception:
            pass

    raw_cand_name = getattr(interview, "candidate_name", None)
    candidate_name = str(raw_cand_name) if raw_cand_name else "there"
    raw_jd = getattr(interview, "jd_text", None)
    jd_text_str = str(raw_jd) if raw_jd else None

    # Pool questions formatted for adaptive engine
    pool_for_engine = [
        {
            "id": str(q.id),
            "text": str(q.question_text),
            "difficulty": str(q.difficulty),
            "question_type": str(q.question_type),
        }
        for q in all_selected
        if str(q.question_type).strip().lower() == round_lower
    ]

    typed_history = [{"role": str(m["role"]), "content": str(m["content"])} for m in history]

    # Ensure recruiter-configured max_follow_ups is injected into memory if set on interview
    if interview.structured_memory and isinstance(interview.structured_memory, dict):
        recruiter_max_fu = interview.structured_memory.get("max_follow_ups")
        if recruiter_max_fu is not None and "max_follow_ups" not in curr_mem:
            curr_mem["max_follow_ups"] = recruiter_max_fu

    # Execute adaptive turn
    parsed_res, adaptive_state, new_q_to_persist = await execute_adaptive_turn(
        interview_id=body.interview_id,
        message=body.message,
        round_type=round_lower,
        job_role=body.job_role,
        jd_text=jd_text_str,
        candidate_name=candidate_name,
        pool_questions=pool_for_engine,
        conversation_history=typed_history,
        existing_memory=curr_mem,
    )

    # If the engine dynamically generated a new question, persist it in DB
    if new_q_to_persist:
        try:
            new_qid = uuid.UUID(str(new_q_to_persist["id"]))
            db.add(InterviewQuestion(
                id=new_qid,
                interview_id=interview.id,
                question_text=new_q_to_persist["text"],
                question_type=round_lower,
                difficulty=new_q_to_persist.get("difficulty", "medium"),
                selected=True,
                order_index=adaptive_state.current_question_index,
                source="adaptive",
                ai_feedback=new_q_to_persist.get("selection_reason", ""),
            ))
            await db.flush()
        except Exception as e:
            print(f"[ADAPTIVE QUESTION PERSIST ERROR] {e}")

    # Save candidate answer to DB InterviewQuestion record
    if body.message and active_q_uuid:
        try:
            q_res = await db.execute(
                select(InterviewQuestion).where(InterviewQuestion.id == active_q_uuid)
            )
            q_row = q_res.scalar_one_or_none()
            if q_row:
                existing = (q_row.candidate_answer or "").strip()
                if not existing:
                    q_row.candidate_answer = f"[Initial Answer]\n{body.message}"
                else:
                    follow_up_num = existing.count("[Follow-up") + 1
                    q_row.candidate_answer = (
                        existing + f"\n\n[Follow-up {follow_up_num}]\n{body.message}"
                    )
                if parsed_res.get("analysis"):
                    analysis_data = parsed_res["analysis"]
                    q_row.ai_feedback = (
                        f"Quality: {analysis_data.get('quality', 'unknown')}. "
                        f"Strengths: {', '.join(analysis_data.get('strengths', []))}. "
                        f"Weaknesses: {', '.join(analysis_data.get('weaknesses', []))}"
                    )
                    if analysis_data.get("score_estimate"):
                        q_row.ai_score = int(analysis_data["score_estimate"])
                print(f"[ANSWER SAVED ADAPTIVE] Q_ID={active_q_uuid} f={adaptive_state.follow_up_count}")
        except Exception as e:
            print(f"[ANSWER SAVE ERROR] {e}")

    # Check for round advance
    should_advance_round = bool(
        body.message and
        adaptive_state.current_question_index >= adaptive_state.total_target_questions
    )

    # Determine actual next round by checking question types in interview
    iq_res = await db.execute(
        select(InterviewQuestion).where(
            and_(InterviewQuestion.interview_id == body.interview_id, InterviewQuestion.selected == True)
        )
    )
    all_iq = iq_res.scalars().all()

    cq_res = await db.execute(
        select(CodingQuestion).where(
            and_(CodingQuestion.interview_id == body.interview_id, CodingQuestion.selected == True)
        )
    )
    has_coding = cq_res.first() is not None
    has_behav = any(q.question_type == "behavioral" for q in all_iq)

    next_round = "completed"
    if round_lower == "technical":
        if has_behav:
            next_round = "behavioral"
        elif has_coding:
            next_round = "coding"
    elif round_lower == "behavioral":
        if has_coding:
            next_round = "coding"

    if should_advance_round:
        if next_round == "behavioral":
            closing_text = (
                f"Excellent, {candidate_name} — that covers our technical questions. "
                "I really appreciate your detailed answers. "
                "We'll now shift gears to a few situational questions to understand "
                "how you approach real-world team and problem-solving scenarios."
            )
        elif next_round == "coding":
            closing_text = f"That wraps up our {round_lower} questions, {candidate_name}. Great, next we'll be moving into the coding round."
        else:
            closing_text = (
                f"That wraps up our {round_lower} questions, {candidate_name}. "
                "Thank you so much for your time and thoughtful responses today. "
                "Our team will carefully review everything and you'll hear back from us "
                "within 3 to 5 business days. It was a genuine pleasure speaking with you — "
                "all the best, and take care!"
            )
        parsed_res["response"] = closing_text

    # Update metadata with authoritative backend state
    meta_dict = parsed_res.get("metadata") or {}
    meta_dict["current_question_index"] = adaptive_state.current_question_index
    meta_dict["follow_up_count"] = adaptive_state.follow_up_count
    meta_dict["total_questions"] = adaptive_state.total_target_questions
    meta_dict["current_difficulty"] = adaptive_state.current_difficulty
    meta_dict["difficulty_level"] = adaptive_state.difficulty_level
    meta_dict["selection_reason"] = adaptive_state.next_question_rationale
    meta_dict["strengths"] = adaptive_state.cumulative_strengths
    meta_dict["weaknesses"] = adaptive_state.cumulative_weaknesses
    parsed_res["metadata"] = meta_dict

    # 5. Save State
    interview.structured_memory = adaptive_state.to_dict()

    if body.message:
        db.add(InterviewMessage(
            interview_id=body.interview_id,
            question_id=active_q_uuid,
            role="user",
            content=body.message,
            round=body.round,
        ))
        await db.flush()

    # Save AI response
    db.add(InterviewMessage(
        interview_id=body.interview_id,
        question_id=active_q_uuid,
        role="ai",
        content=parsed_res.get("response", ""),
        round=body.round,
        metadata_={
            "shouldAdvance": should_advance_round,
            "agent_metadata": parsed_res.get("metadata"),
            "analysis": parsed_res.get("analysis"),
            "follow_up_count": adaptive_state.follow_up_count,
            "current_question_index": adaptive_state.current_question_index,
            "difficulty_level": adaptive_state.difficulty_level,
            "current_difficulty": adaptive_state.current_difficulty,
            "selection_reason": adaptive_state.next_question_rationale,
        },
    ))

    # Advance round if needed
    if should_advance_round:
        if next_round != "completed":
            interview.current_round = next_round
        else:
            interview.status = "completed"

    await db.commit()

    parsed_res["shouldAdvance"] = should_advance_round
    parsed_res["nextRound"] = next_round if should_advance_round else None
    return parsed_res



@app.post("/functions/v1/generate-questions")
async def generate_questions_endpoint(
    body: GenerateQuestionsRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    print(f"--- [generate-questions] Starting for interview {body.interview_id} ---")
    # Ensure safe defaults so these variables are ALWAYS defined, even if an exception
    # occurs before entering the main try block.
    conceptual_data: List[Dict[str, Any]] = []
    coding_data: List[Dict[str, Any]] = []
    try:
        # Ensure interview_id is a valid UUID object and verify ownership BEFORE mutating
        try:
            if not body.interview_id:
                raise ValueError("interview_id is required")
            i_id = uuid.UUID(str(body.interview_id))
        except Exception as e:
            print(f"DEBUG: generate-questions invalid interview_id: {body.interview_id} - {e}")
            raise HTTPException(400, f"Invalid interview_id format: {e}")

        res = await db.execute(select(Interview).where(Interview.id == i_id))
        interview = res.scalar_one_or_none()
        if not interview:
            print(f"DEBUG: generate-questions Interview {i_id} NOT found in DB")
            raise HTTPException(404, "Interview not found")
        if interview.user_id != current_user.id:
            raise HTTPException(403, "Forbidden")

        # Mode-based Clear & Fetch
        mode = body.mode or "jd_only"
        print(f"--- [generate-questions] Operating in {mode} mode ---")

        # 1. Clear Conceptual questions if we are generating them
        if mode in ["jd_only", "hybrid"]:
            await db.execute(delete(InterviewQuestion).where(InterviewQuestion.interview_id == i_id))
        
        # 2. Clear Coding questions ONLY in jd_only mode (where we regenerate them)
        if mode == "jd_only":
            await db.execute(delete(CodingQuestion).where(CodingQuestion.interview_id == i_id))
        
        await db.flush()

        # 3. Generate Conceptual Questions (Technical & Behavioral)
        if mode in ["jd_only", "hybrid"]:
            try:
                conceptual_data = await generate_questions(body.jd_text)
                if conceptual_data is None:
                    conceptual_data = []
                print(f"--- [generate-questions] AI generated {len(conceptual_data)} conceptual questions ---")
            except Exception as ce:
                print(f"[WARN] Conceptual question generation failed: {ce}")
                conceptual_data = []
        else:
            conceptual_data = []

        # 4. Generate or Fetch Coding Questions
        if mode in ["coding_only", "hybrid"]:
            # If user already uploaded coding questions from a file or created them manually, reuse them
            c_res = await db.execute(select(CodingQuestion).where(CodingQuestion.interview_id == i_id))
            existing_coding = c_res.scalars().all()
            if existing_coding and len(existing_coding) > 0 and mode != "coding_only":
                coding_data = []
                for cq in existing_coding:
                    tc_res = await db.execute(select(CodingTestCase).where(CodingTestCase.question_id == cq.id))
                    test_cases = tc_res.scalars().all()
                    coding_data.append({
                        "id": str(cq.id),
                        "title": cq.title,
                        "question_text": cq.title,
                        "description": cq.description,
                        "difficulty": cq.difficulty,
                        "constraints": cq.constraints or "",
                        "starter_code": cq.starter_code or {},
                        "type": "coding",
                        "question_type": "coding",
                        "test_cases": [{"input": tc.input, "expected_output": tc.expected_output} for tc in test_cases],
                        "selected": cq.selected if cq.selected is not None else True
                    })
                print(f"--- [generate-questions] Reusing {len(coding_data)} existing coding problems ({mode}) ---")
            elif existing_coding and len(existing_coding) > 0 and mode == "coding_only" and (not body.jd_text or not body.jd_text.strip()):
                coding_data = []
                for cq in existing_coding:
                    tc_res = await db.execute(select(CodingTestCase).where(CodingTestCase.question_id == cq.id))
                    test_cases = tc_res.scalars().all()
                    coding_data.append({
                        "id": str(cq.id),
                        "title": cq.title,
                        "question_text": cq.title,
                        "description": cq.description,
                        "difficulty": cq.difficulty,
                        "constraints": cq.constraints or "",
                        "starter_code": cq.starter_code or {},
                        "type": "coding",
                        "question_type": "coding",
                        "test_cases": [{"input": tc.input, "expected_output": tc.expected_output} for tc in test_cases],
                        "selected": cq.selected if cq.selected is not None else True
                    })
                print(f"--- [generate-questions] Reusing {len(coding_data)} existing coding problems ({mode}) ---")
            else:
                try:
                    # Clear out prior coding questions if regenerating in coding_only mode
                    if mode == "coding_only" and existing_coding:
                        await db.execute(delete(CodingQuestion).where(CodingQuestion.interview_id == i_id))
                        await db.flush()

                    effective_jd = (body.jd_text or "").strip()
                    if not effective_jd:
                        effective_jd = getattr(interview, "job_role", "") or "Software Engineer"

                    coding_data = await generate_coding_questions_from_jd_internal(
                        jd_text=effective_jd,
                        interview_id=str(i_id),
                        db=db,
                        current_user=current_user,
                        hint=body.hint,
                        count=body.count or 2
                    )
                    if not isinstance(coding_data, list):
                        coding_data = []
                    print(f"--- [generate-questions] AI generated {len(coding_data)} coding problems ({mode}) ---")
                except Exception as cqe:
                    print(f"[WARN] Coding question generation from JD failed: {cqe}")
                    coding_data = []
        elif mode == "jd_only":
            # For technical/behavioral rounds (jd_only), do not generate coding questions
            coding_data = []
        else:
            # Fetch existing uploaded coding questions for this interview
            c_res = await db.execute(select(CodingQuestion).where(CodingQuestion.interview_id == i_id))
            existing_coding = c_res.scalars().all()
            coding_data = []
            for cq in existing_coding:
                # Include test cases
                tc_res = await db.execute(select(CodingTestCase).where(CodingTestCase.question_id == cq.id))
                test_cases = tc_res.scalars().all()
                coding_data.append({
                    "id": str(cq.id),
                    "title": cq.title,
                    "question_text": cq.title, # Added for frontend compat
                    "description": cq.description,
                    "difficulty": cq.difficulty,
                    "constraints": cq.constraints or "",
                    "starter_code": cq.starter_code or {},
                    "type": "coding",
                    "question_type": "coding",
                    "test_cases": [{"input": tc.input, "expected_output": tc.expected_output} for tc in test_cases],
                    "selected": cq.selected
                })
            print(f"--- [generate-questions] Fetched {len(coding_data)} existing coding problems ({mode}) ---")

        # Update Interview metadata & JD
        interview.jd_text = body.jd_text
        mem = dict(interview.structured_memory or {})
        mem.update({
            "skill_scores": mem.get("skill_scores", {}),
            "weak_areas": mem.get("weak_areas", []),
            "strong_areas": mem.get("strong_areas", []),
            "anchor_completed": mem.get("anchor_completed", []),
            "current_focus_skill": mem.get("current_focus_skill", ""),
            "difficulty_level": mem.get("difficulty_level", 1),
            "state": mem.get("state", "INTRO"),
        })
        interview.structured_memory = mem
        flag_modified(interview, "structured_memory")

        # Generate rubrics for ALL questions in ONE LLM call (avoids RPM limits)
        # Each rubric contains key_concepts — the real-world approach used by
        # Braintrust/Karat to evaluate ANY valid phrasing of a correct answer.
        print(f"--- [generate-questions] Generating key-concept rubrics (1 batch call) ---")
        rubric_map: Dict[int, Dict[str, Any]] = {}
        try:
            q_list_for_rubric = "\n".join(
                f"{i+1}. [{q.get('question_type','technical')} / {q.get('difficulty','medium')}] {q['question_text']}"
                for i, q in enumerate(conceptual_data)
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
                        f"Generate rubrics for these {len(conceptual_data)} questions:\n"
                        f"{q_list_for_rubric}"
                    ),
                },
            ]
            raw_batch = await _chat(batch_messages, temperature=0.2)
            batch_parsed = _extract_json(raw_batch)
            if batch_parsed and "rubrics" in batch_parsed:
                for r in batch_parsed["rubrics"]:
                    idx = r.get("question_index", -1)
                    if isinstance(idx, int) and 0 <= idx < len(conceptual_data):
                        rubric_map[idx] = {
                            "key_concepts":     r.get("key_concepts", []),
                            "concept_weights":  r.get("concept_weights", []),
                            "evaluation_guide": r.get("evaluation_guide", ""),
                        }
                        rubric_map[idx]["_ideal"] = r.get("ideal_answer", "")
                print(f"--- [generate-questions] Got rubrics for {len(rubric_map)}/{len(conceptual_data)} questions ---")
        except Exception as e:
            print(f"[RUBRIC BATCH WARN] {e} — questions saved without rubrics (evaluation will use generic scoring)")

        questions_to_insert = []
        for idx, q in enumerate(conceptual_data):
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
                    source="jd",
                )
            )

        for q in questions_to_insert:
            db.add(q)
        
        await db.commit()
        
        # Refresh to get IDs and created_at from DB
        returned_questions = []
        for q in questions_to_insert:
            await db.refresh(q)
            returned_questions.append({
                "id": str(q.id),
                "question_text": q.question_text,
                "question_type": q.question_type,
                "difficulty": q.difficulty,
                "selected": q.selected
            })

        print(f"--- [generate-questions] Successfully saved {len(returned_questions)} conceptual questions ---")

        return {
            "questions": returned_questions,
            "coding_questions": coding_data
        }
    except Exception as e:
        import traceback
        print(f"!!! Error in generate_questions_endpoint: {e}")
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))


async def _resolve_scoring_interview(
    interview_id: str,
    current_user: Optional[User],
    invite_token: Optional[str],
    db: AsyncSession,
) -> Interview:
    if invite_token:
        r = await db.execute(
            select(Interview).where(
                and_(Interview.id == interview_id, Interview.invite_token == invite_token)
            )
        )
        interview = r.scalar_one_or_none()
    elif current_user:
        r = await db.execute(
            select(Interview).where(
                and_(Interview.id == interview_id, Interview.user_id == current_user.id)
            )
        )
        interview = r.scalar_one_or_none()
    else:
        raise HTTPException(401, "Not authenticated")

    if not interview:
        raise HTTPException(404, "Interview not found")
    return interview


async def _execute_scoring_pipeline(interview: Interview, db: AsyncSession) -> Dict[str, Any]:
    """Run the full structured scoring & evaluation pipeline for an interview."""
    interview_id_str = str(interview.id)
    print(f"\n{'='*60}")
    print(f"STRUCTURED EVALUATION PIPELINE — Interview {interview_id_str}")
    print(f"{'='*60}")

    i_uuid = interview.id

    q_result = await db.execute(
        select(InterviewQuestion)
        .where(
            and_(
                or_(
                    InterviewQuestion.interview_id == interview_id_str,
                    InterviewQuestion.interview_id == i_uuid,
                ),
                InterviewQuestion.selected == True,
            )
        )
        .order_by(InterviewQuestion.order_index)
    )
    questions = q_result.scalars().all()

    cs_result = await db.execute(
        select(CodeSubmission).where(
            or_(
                CodeSubmission.interview_id == interview_id_str,
                CodeSubmission.interview_id == i_uuid,
                CodeSubmission.interview_id == str(i_uuid),
            )
        )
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

    if not code_info:
        try:
            cand_subs_res = await db.execute(
                select(CandidateSubmission).where(CandidateSubmission.interview_id == i_uuid)
            )
            cand_subs = cand_subs_res.scalars().all()
            for cs in cand_subs:
                await db.refresh(cs, ["result"])
                p_cases = cs.result.passed_cases if cs.result else 0
                f_cases = cs.result.failed_cases if cs.result else 0
                tot = p_cases + f_cases
                code_info.append({
                    "language": cs.language,
                    "passed_tests": p_cases,
                    "total_tests": tot,
                    "code_snippet": cs.code[:1000],
                    "status": "completed" if p_cases == tot and tot > 0 else "failed"
                })
        except Exception as e:
            print(f"[SCORE-ANSWERS] CandidateSubmission fetch fallback error: {e}")

    integrity_metrics = {"warning_count": 0, "flags": [], "unnatural_pauses": 0}
    try:
        proc_sess_res = await db.execute(
            select(ProctoringSession).where(
                or_(
                    ProctoringSession.interview_id == interview_id_str,
                    ProctoringSession.interview_id == i_uuid,
                )
            )
        )
        proc_sessions = proc_sess_res.scalars().all()
        if proc_sessions:
            tot_warnings = sum(ps.warning_count for ps in proc_sessions)
            integrity_metrics["warning_count"] = tot_warnings
            for ps in proc_sessions:
                if ps.termination_reason:
                    integrity_metrics["flags"].append(ps.termination_reason)
    except Exception as e:
        print(f"[SCORE-ANSWERS] Proctoring fetch warning: {e}")

    if not questions and not code_info:
        raise HTTPException(400, "No interview questions or coding submissions found to score.")

    if not questions:
        total_p = sum(c.get("passed_tests", 0) for c in code_info)
        total_t = sum(c.get("total_tests", 0) for c in code_info)
        c_score = int((float(total_p) / float(total_t) * 100.0)) if total_t > 0 else 0
        rec = "strongly_recommend" if c_score >= 82 and integrity_metrics["warning_count"] < 2 else ("recommend" if c_score >= 68 else ("maybe" if c_score >= 48 else "not_recommend"))

        evaluation = {
            "overall_score": c_score,
            "technical_score": c_score,
            "coding_score": c_score,
            "behavioral_score": None,
            "recommendation": rec,
            "summary": f"Completed coding assessment: {total_p} of {total_t} test cases passed ({c_score}%).",
            "per_question": [],
            "categories": {
                "technical_knowledge": c_score,
                "coding_ability": c_score,
                "problem_solving": c_score,
                "communication": max(20, 75 - (integrity_metrics["warning_count"] * 8)),
                "behavioral_traits": 75,
                "confidence": max(10, 80 - (integrity_metrics["warning_count"] * 15)),
            },
            "emotions": {
                "confident": max(10, 80 - (integrity_metrics["warning_count"] * 15)),
                "calm": max(15, 85 - (integrity_metrics["warning_count"] * 12)),
                "engaged": 90,
                "nervous": min(80, 15 + (integrity_metrics["warning_count"] * 20)),
                "hesitant": 10,
            },
            "strengths": ["All automated unit tests passed" if c_score >= 90 else "Coding problem submitted"],
            "weaknesses": [
                f"Proctoring alerts logged: {integrity_metrics['warning_count']}" if integrity_metrics["warning_count"] > 0 else "None identified"
            ],
        }
    else:
        questions_data = [_question_to_dict(q) for q in questions]
        evaluation = await evaluate_all_answers(
            job_role=interview.job_role,
            candidate_name=interview.candidate_name,
            questions=questions_data,
            code_info=code_info,
            integrity_metrics=integrity_metrics,
        )

        if evaluation.get("per_question"):
            for pq in evaluation["per_question"]:
                idx = pq.get("question_index")
                if idx is not None and idx < len(questions):
                    questions[idx].ai_score    = pq.get("score")
                    questions[idx].ai_feedback = pq.get("feedback")

    if interview.status != "flagged":
        interview.status = "completed"
    interview.overall_score     = evaluation.get("overall_score")
    interview.technical_score   = evaluation.get("technical_score")
    interview.coding_score      = evaluation.get("coding_score")
    interview.behavioral_score  = evaluation.get("behavioral_score")
    interview.ai_recommendation = evaluation.get("recommendation")

    memory = dict(interview.structured_memory or {})
    memory["scoring_status"] = "completed"
    memory["scoring_completed_at"] = datetime.now(timezone.utc).isoformat()
    memory.pop("scoring_error", None)
    memory["last_evaluation"] = {
        "summary": evaluation.get("summary"),
        "categories": evaluation.get("categories"),
        "emotions": evaluation.get("emotions"),
        "strengths": evaluation.get("strengths"),
        "weaknesses": evaluation.get("weaknesses"),
        "ai_insights": evaluation.get("ai_insights"),
    }
    interview.structured_memory = memory
    flag_modified(interview, "structured_memory")

    callback_url = memory.get("ats_callback_url")
    if callback_url:
        try:
            outbound_data = {
                "event": "interview.completed",
                "interview_id": str(interview.id),
                "candidate_name": interview.candidate_name,
                "candidate_email": interview.candidate_email,
                "job_role": interview.job_role,
                "overall_score": evaluation.get("overall_score", 0),
                "technical_score": evaluation.get("technical_score"),
                "coding_score": evaluation.get("coding_score"),
                "behavioral_score": evaluation.get("behavioral_score"),
                "recommendation": evaluation.get("recommendation", "not_recommend"),
                "summary": evaluation.get("summary", ""),
                "categories": evaluation.get("categories", {}),
                "dossier_url": f"{settings.primary_frontend_origin}/results?id={interview.id}",
                "completed_at": datetime.now(timezone.utc).isoformat(),
            }
            async with httpx.AsyncClient(timeout=10.0) as client:
                headers = {"Content-Type": "application/json", "User-Agent": "Ingenium-ATS-Webhook/1.0"}
                if memory.get("ats_secret"):
                    headers["X-Webhook-Secret"] = str(memory.get("ats_secret"))
                resp = await client.post(callback_url, json=outbound_data, headers=headers)
                print(f"[ATS OUTBOUND WEBHOOK] Dispatched to {callback_url} -> Status: {resp.status_code}")
        except Exception as e:
            print(f"[ATS OUTBOUND WEBHOOK ERROR] Failed dispatching to {callback_url}: {e}")

    await db.commit()
    return evaluation


async def _run_scoring_background_task(interview_id: str) -> None:
    """Execute scoring in a background session after request returns."""
    async with AsyncSessionLocal() as bg_db:
        try:
            res = await bg_db.execute(select(Interview).where(Interview.id == interview_id))
            interview = res.scalar_one_or_none()
            if not interview:
                return
            await _execute_scoring_pipeline(interview, bg_db)
        except Exception as exc:
            print(f"[ASYNC SCORING ERROR] interview={interview_id}: {exc}")
            try:
                res = await bg_db.execute(select(Interview).where(Interview.id == interview_id))
                interview = res.scalar_one_or_none()
                if interview:
                    mem = dict(interview.structured_memory or {})
                    mem["scoring_status"] = "failed"
                    mem["scoring_error"] = str(exc)
                    interview.structured_memory = mem
                    flag_modified(interview, "structured_memory")
                    await bg_db.commit()
            except Exception:
                pass


@app.post("/functions/v1/score-answers")
async def score_answers_endpoint(
    body: ScoreAnswersRequest,
    current_user: Optional[User] = Depends(get_optional_user),
    invite_token: Optional[str] = Header(None, alias="x-invite-token"),
    db: AsyncSession = Depends(get_db),
):
    interview = await _resolve_scoring_interview(body.interview_id, current_user, invite_token, db)
    evaluation = await _execute_scoring_pipeline(interview, db)
    print(f"\n  ✅ FINAL: overall={evaluation.get('overall_score')}, "
          f"tech={evaluation.get('technical_score')}, "
          f"code={evaluation.get('coding_score')}, "
          f"behav={evaluation.get('behavioral_score')}, "
          f"rec={evaluation.get('recommendation')}")
    print(f"{'='*60}\n")
    return evaluation


@app.post("/functions/v1/score-answers/{interview_id}/async")
async def queue_score_answers_endpoint(
    interview_id: str,
    background_tasks: BackgroundTasks,
    current_user: Optional[User] = Depends(get_optional_user),
    invite_token: Optional[str] = Header(None, alias="x-invite-token"),
    db: AsyncSession = Depends(get_db),
):
    """Queue evaluation in a background worker so candidate submission returns immediately."""
    interview = await _resolve_scoring_interview(interview_id, current_user, invite_token, db)
    mem = dict(interview.structured_memory or {})
    if mem.get("scoring_status") not in ("queued", "running"):
        mem["scoring_status"] = "queued"
        mem["scoring_queued_at"] = datetime.now(timezone.utc).isoformat()
        mem.pop("scoring_error", None)
        interview.structured_memory = mem
        flag_modified(interview, "structured_memory")
        await db.commit()
        background_tasks.add_task(_run_scoring_background_task, str(interview.id))

    return {
        "status": mem.get("scoring_status", "queued"),
        "interview_id": str(interview.id),
    }


@app.get("/functions/v1/score-answers/{interview_id}/status")
async def get_score_status_endpoint(
    interview_id: str,
    current_user: Optional[User] = Depends(get_optional_user),
    invite_token: Optional[str] = Header(None, alias="x-invite-token"),
    db: AsyncSession = Depends(get_db),
):
    """Check current async scoring progress for an interview."""
    interview = await _resolve_scoring_interview(interview_id, current_user, invite_token, db)
    mem = interview.structured_memory if isinstance(interview.structured_memory, dict) else {}
    scoring_status = mem.get("scoring_status")
    if not scoring_status:
        scoring_status = "completed" if interview.overall_score is not None else "idle"

    return {
        "interview_id": str(interview.id),
        "scoring_status": scoring_status,
        "scoring_error": mem.get("scoring_error"),
        "overall_score": interview.overall_score,
        "interview_status": interview.status,
    }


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

    # Fetch proctoring metrics for integrity deductions
    integrity_metrics = {"warning_count": 0, "flags": [], "unnatural_pauses": 0}
    try:
        proc_sess_res = await db.execute(
            select(ProctoringSession).where(ProctoringSession.interview_id == body.interview_id)
        )
        proc_sessions = proc_sess_res.scalars().all()
        if proc_sessions:
            integrity_metrics["warning_count"] = sum(ps.warning_count for ps in proc_sessions)
            for ps in proc_sessions:
                if ps.termination_reason:
                    integrity_metrics["flags"].append(ps.termination_reason)
    except Exception as e:
        print(f"[EVALUATE-INTERVIEW] Proctoring fetch warning: {e}")

    evaluation = await evaluate_interview(
        job_role=interview.job_role,
        messages_list=messages_list,
        code_submissions=code_submissions,
        integrity_metrics=integrity_metrics,
    )

    interview.status            = "completed"
    interview.overall_score     = evaluation.get("overall_score")
    interview.technical_score   = evaluation.get("technical_score")
    interview.coding_score      = evaluation.get("coding_score")
    interview.behavioral_score  = evaluation.get("behavioral_score")
    interview.ai_recommendation = evaluation.get("recommendation")

    memory = dict(interview.structured_memory or {})
    memory["last_evaluation"] = {
        "summary": evaluation.get("summary"),
        "categories": evaluation.get("categories"),
        "emotions": evaluation.get("emotions"),
        "strengths": evaluation.get("strengths"),
        "weaknesses": evaluation.get("weaknesses"),
        "ai_insights": evaluation.get("ai_insights"),
    }
    interview.structured_memory = memory
    flag_modified(interview, "structured_memory")

    # If structured_memory contains an ATS callback_url, dispatch outbound webhook
    callback_url = memory.get("ats_callback_url")
    if callback_url:
        try:
            outbound_data = {
                "event": "interview.completed",
                "interview_id": str(interview.id),
                "candidate_name": interview.candidate_name,
                "candidate_email": interview.candidate_email,
                "job_role": interview.job_role,
                "overall_score": evaluation.get("overall_score", 0),
                "technical_score": evaluation.get("technical_score"),
                "coding_score": evaluation.get("coding_score"),
                "behavioral_score": evaluation.get("behavioral_score"),
                "recommendation": evaluation.get("recommendation", "not_recommend"),
                "summary": evaluation.get("summary", ""),
                "categories": evaluation.get("categories", {}),
                "dossier_url": f"{settings.primary_frontend_origin}/results?id={interview.id}",
                "completed_at": datetime.now(timezone.utc).isoformat(),
            }
            async with httpx.AsyncClient(timeout=10.0) as client:
                headers = {"Content-Type": "application/json", "User-Agent": "Ingenium-ATS-Webhook/1.0"}
                if memory.get("ats_secret"):
                    headers["X-Webhook-Secret"] = str(memory.get("ats_secret"))
                resp = await client.post(callback_url, json=outbound_data, headers=headers)
                print(f"[ATS OUTBOUND WEBHOOK] Dispatched to {callback_url} -> Status: {resp.status_code}")
        except Exception as e:
            print(f"[ATS OUTBOUND WEBHOOK ERROR] Failed dispatching to {callback_url}: {e}")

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

    try:
        i_uuid = uuid.UUID(str(body.interview_id))
    except ValueError:
        raise HTTPException(400, "Invalid interview_id UUID format")

    is_recruiter_owner = False
    if invite_token:
        r = await db.execute(
            select(Interview).where(
                and_(
                    Interview.id == i_uuid,
                    Interview.invite_token == invite_token,
                )
            )
        )
        if not r.scalar_one_or_none():
            raise HTTPException(401, "Unauthorized: invalid token")
    elif current_user:
        r = await db.execute(
            select(Interview).where(
                and_(
                    Interview.id == i_uuid,
                    Interview.user_id == current_user.id,
                )
            )
        )
        if not r.scalar_one_or_none():
            raise HTTPException(403, "Forbidden")
        is_recruiter_owner = True

    import time
    start_time = time.time()

    output = ""
    has_error = False

    # Prefer authoritative DB test cases when question_id is provided (protects hidden test cases)
    resolved_test_cases: List[Dict[str, Any]] = list(body.test_cases or [])
    if body.question_id:
        try:
            q_uuid = uuid.UUID(str(body.question_id))
            tc_res = await db.execute(
                select(CodingTestCase).where(CodingTestCase.question_id == q_uuid)
            )
            db_tcs = tc_res.scalars().all()
            if db_tcs:
                resolved_test_cases = [
                    {
                        "input": tc.input,
                        "expected_output": tc.expected_output,
                        "is_hidden": bool(tc.is_hidden),
                    }
                    for tc in db_tcs
                ]
        except ValueError:
            raise HTTPException(400, "Invalid question_id UUID format")

    # ── Run test cases with wrapped code ──────────────────────────────────
    passed_list: list = []
    total_tests = len(resolved_test_cases)
    test_case_details: list = []

    if total_tests > 0 and not has_error:
        wrapped_code = CodingEvaluator.wrap_code(body.code, body.language)
        print(f"[EXECUTE-CODE] Wrapped code for {body.language} generated successfully.")

        try:
            print(f"--- [EXECUTE-CODE] Language: {body.language} ---")
            for idx_tc, tc in enumerate(resolved_test_cases):
                is_hidden = bool(tc.get("is_hidden", False))
                tc_input = str(tc.get("input", ""))
                tc_expected = str(tc.get("expectedOutput") or tc.get("expected_output") or "")

                run_res = _run_locally(body.language, wrapped_code, tc_input, timeout_s=10)
                
                tc_output = (run_res.get("stdout") or "").strip()
                tc_err = (run_res.get("stderr") or "").strip()
                rc = int(run_res.get("returncode", 1))

                # Debug Logs (Step 9)
                print(f"  TC {idx_tc+1} input: {'<hidden>' if is_hidden else repr(tc_input)}")
                print(f"  TC {idx_tc+1} raw output: {'<hidden>' if is_hidden else repr(tc_output)}")
                if tc_err: print(f"  TC {idx_tc+1} error: {tc_err!r}")

                tc_passed = (rc == 0) and CodingEvaluator.evaluate_result(tc_output, tc_expected)
                if tc_passed:
                    passed_list.append(1)

                if is_hidden and not is_recruiter_owner:
                    test_case_details.append({
                        "input":    "Hidden",
                        "expected": "Hidden",
                        "actual":   "Passed" if tc_passed else (f"Error: {tc_err}" if tc_err else "Failed"),
                        "passed":   tc_passed,
                        "error":    tc_err if tc_err else None,
                    })
                else:
                    test_case_details.append({
                        "input":    tc_input,
                        "expected": tc_expected,
                        "actual":   tc_output if tc_output else (f"Error: {tc_err}" if tc_err else "null"),
                        "passed":   tc_passed,
                        "error":    tc_err if tc_err else None,
                    })
        except Exception as local_err:
            print(f"[LOCAL EXEC ERROR] Test case run failed: {local_err}")
            for tc in resolved_test_cases:
                is_hidden = bool(tc.get("is_hidden", False))
                test_case_details.append({
                    "input":    "Hidden" if (is_hidden and not is_recruiter_owner) else str(tc.get("input", "")),
                    "expected": "Hidden" if (is_hidden and not is_recruiter_owner) else str(tc.get("expectedOutput") or tc.get("expected_output") or ""),
                    "actual":   "",
                    "passed":   False,
                    "error":    f"Local execution error: {local_err}",
                })
    else:
        run_res = _run_locally(body.language, body.code, "", timeout_s=10)
        rc = int(run_res.get("returncode", 1))
        stdout_str = (run_res.get("stdout") or "").strip()
        stderr_str = (run_res.get("stderr") or "").strip()
        if rc != 0 and stderr_str:
            has_error = True
            output = stderr_str
        else:
            output = stdout_str or stderr_str

    execution_time = int((time.time() - start_time) * 1000)

    passed_tests = len(passed_list)

    # Build human-readable output string
    if total_tests > 0:
        result_lines = []
        for i, td in enumerate(test_case_details):
            status_icon = "✅" if td["passed"] else "❌"
            result_lines.append(
                f"Test {i+1}: expected={td['expected']} got={td['actual']} {status_icon}"
            )
        detailed_output = "\n".join(result_lines)
    elif has_error:
        detailed_output = f"Error:\n{output}"
    else:
        detailed_output = output or "No output"

    db.add(CodeSubmission(
        interview_id=body.interview_id,
        language=body.language,
        code=body.code,
        output=detailed_output,
        passed_tests=passed_tests,
        total_tests=total_tests,
        execution_time_ms=execution_time,
        status="error" if has_error else "completed",
    ))
    await db.commit()

    return {
        "output":          detailed_output,
        "passedTests":     passed_tests,
        "totalTests":      total_tests,
        "executionTime":   execution_time,
        "status":          "error" if has_error else "completed",
        "testCaseDetails": test_case_details,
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
    filename = (file.filename or "").lower()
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
            try:
                if isinstance(content, bytes):
                    text = content.decode("utf-8", errors="ignore")
                else:
                    text = str(content)
            except Exception:
                # Fallback for binary files if necessary
                return {"text": "[Binary content cannot be previewed directly]"}

        if not text.strip():
            raise ValueError("No text could be extracted from the document.")

        return {"text": text}
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Failed to extract text: {str(e)}")


# ═════════════════════════════════════════════
# CODING ROUND (NEW)
# ═════════════════════════════════════════════

@app.get("/rest/v1/coding_questions")
async def list_coding_questions(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(CodingQuestion).order_by(CodingQuestion.created_at.desc()))
    return [
        {
            "id": str(q.id),
            "interview_id": str(q.interview_id) if q.interview_id else None,
            "title": q.title,
            "difficulty": q.difficulty,
            "description": q.description,
            "constraints": q.constraints,
            "starter_code": q.starter_code,
            "created_at": q.created_at.isoformat(),
        }
        for q in result.scalars().all()
    ]


@app.get("/rest/v1/coding_questions/{q_id}")
async def get_coding_question(
    q_id: str,
    db: AsyncSession = Depends(get_db),
):
    try:
        u_id = uuid.UUID(q_id)
        result = await db.execute(select(CodingQuestion).where(CodingQuestion.id == u_id))
        q = result.scalar_one_or_none()
        if not q:
            raise HTTPException(404, "Coding question not found")
        
        tc_res = await db.execute(select(CodingTestCase).where(CodingTestCase.question_id == q.id))
        test_cases = tc_res.scalars().all()
        
        return {
            "id": str(q.id),
            "title": q.title,
            "difficulty": q.difficulty,
            "description": q.description,
            "constraints": q.constraints,
            "starter_code": q.starter_code,
            "test_cases": [
                {"input": tc.input, "expected_output": tc.expected_output, "is_hidden": tc.is_hidden}
                for tc in test_cases
            ]
        }
    except ValueError:
        raise HTTPException(400, "Invalid UUID format")

@app.patch("/rest/v1/coding_questions/{q_id}")
async def patch_coding_question(
    q_id: str,
    body: Dict[str, Any],
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    try:
        u_id = uuid.UUID(q_id)
        result = await db.execute(select(CodingQuestion).where(CodingQuestion.id == u_id))
        q = result.scalar_one_or_none()
        if not q:
            raise HTTPException(404, "Coding question not found")
        
        # Check ownership
        if q.created_by != current_user.id:
            if q.interview_id:
                res = await db.execute(select(Interview).where(Interview.id == q.interview_id))
                interview = res.scalar_one_or_none()
                if not interview or interview.user_id != current_user.id:
                    raise HTTPException(403, "Forbidden")
        
        for k, v in body.items():
            if k == "selected":
                q.selected = bool(v)
            elif k == "title":
                q.title = v
            elif k == "difficulty":
                q.difficulty = str(v).lower()
            elif k == "description":
                q.description = v
            elif k == "constraints":
                q.constraints = v
            elif k == "starter_code":
                q.starter_code = v
            elif k == "test_cases" and isinstance(v, list):
                await db.execute(delete(CodingTestCase).where(CodingTestCase.question_id == q.id))
                for tc in v:
                    tc_input = str(tc.get("input", ""))
                    tc_output = str(tc.get("expected_output") if tc.get("expected_output") is not None else tc.get("expectedOutput", ""))
                    if tc_input or tc_output:
                        db.add(CodingTestCase(
                            question_id=q.id,
                            input=tc_input,
                            expected_output=tc_output,
                            is_hidden=tc.get("is_hidden", False)
                        ))

        await db.commit()
        await db.refresh(q)
        
        tc_res = await db.execute(select(CodingTestCase).where(CodingTestCase.question_id == q.id))
        test_cases = tc_res.scalars().all()
        return {
            "id": str(q.id),
            "title": q.title,
            "difficulty": q.difficulty,
            "description": q.description,
            "constraints": q.constraints,
            "starter_code": q.starter_code,
            "selected": bool(q.selected),
            "test_cases": [
                {"input": tc.input, "expected_output": tc.expected_output, "is_hidden": tc.is_hidden}
                for tc in test_cases
            ]
        }
    except ValueError:
        raise HTTPException(400, "Invalid UUID format")


@app.delete("/rest/v1/coding_questions/{q_id}")
async def delete_coding_question_endpoint(
    q_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    try:
        u_id = uuid.UUID(str(q_id))
        r = await db.execute(select(CodingQuestion).where(CodingQuestion.id == u_id))
        q = r.scalar_one_or_none()
        if not q:
            raise HTTPException(404, "Coding question not found")
        if q.interview_id:
            ir = await db.execute(select(Interview).where(and_(Interview.id == q.interview_id, Interview.user_id == current_user.id)))
            if not ir.scalar_one_or_none():
                raise HTTPException(403, "Forbidden")
        elif q.created_by != current_user.id:
            raise HTTPException(403, "Forbidden")

        await db.execute(delete(CodingTestCase).where(CodingTestCase.question_id == q.id))
        await db.delete(q)
        await db.commit()
        return {"status": "ok"}
    except ValueError:
        raise HTTPException(400, "Invalid UUID format")


@app.get("/rest/v1/coding_questions/by-interview/{interview_id}")
async def get_coding_questions_by_interview(
    interview_id: str,
    all: Optional[bool] = Query(False),
    current_user: Optional[User] = Depends(get_optional_user),
    x_invite_token: Optional[str] = Header(None, alias="x-invite-token"),
    db: AsyncSession = Depends(get_db),
):
    if not current_user and not x_invite_token:
        raise HTTPException(401, "Authentication or invite token required")

    try:
        i_id = uuid.UUID(interview_id)
    except ValueError:
        raise HTTPException(400, "Invalid UUID format")

    iv_res = await db.execute(select(Interview).where(Interview.id == i_id))
    iv = iv_res.scalar_one_or_none()
    if not iv:
        raise HTTPException(404, "Interview not found")

    is_owner = False
    if x_invite_token:
        if iv.invite_token != x_invite_token:
            raise HTTPException(403, "Invalid invite token")
    elif current_user:
        if iv.user_id != current_user.id:
            raise HTTPException(403, "Forbidden")
        is_owner = True

    stmt = select(CodingQuestion).where(CodingQuestion.interview_id == i_id)
    if not (is_owner and all):
        stmt = stmt.where(CodingQuestion.selected == True)
    result = await db.execute(stmt.order_by(CodingQuestion.order_index))
    qs = result.scalars().all()
    out = []
    for q in qs:
        tc_res = await db.execute(select(CodingTestCase).where(CodingTestCase.question_id == q.id))
        test_cases = tc_res.scalars().all()
        out.append({
            "id": str(q.id),
            "title": q.title,
            "difficulty": q.difficulty,
            "description": q.description,
            "constraints": q.constraints,
            "starter_code": q.starter_code,
            "selected": bool(q.selected),
            "test_cases": [
                {
                    "input": "" if (tc.is_hidden and not is_owner) else tc.input,
                    "expected_output": "" if (tc.is_hidden and not is_owner) else tc.expected_output,
                    "is_hidden": bool(tc.is_hidden),
                }
                for tc in test_cases
            ],
        })
    return out


@app.post("/rest/v1/coding_questions", status_code=201)
async def create_coding_question(
    body: CodingQuestionCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    i_id_obj = None
    if body.interview_id:
        try:
            i_id_obj = uuid.UUID(str(body.interview_id))
        except Exception:
            pass

    q = CodingQuestion(
        interview_id=i_id_obj,
        title=body.title,
        difficulty=body.difficulty.lower(),
        description=body.description,
        constraints=body.constraints,
        starter_code=body.starter_code or {},
        created_by=current_user.id,
        selected=True,
    )
    db.add(q)
    await db.flush()

    for tc in (body.test_cases or []):
        db.add(CodingTestCase(
            question_id=q.id,
            input=tc.input,
            expected_output=tc.expected_output,
            is_hidden=tc.is_hidden
        ))
    
    await db.commit()
    await db.refresh(q)
    return {
        "id": str(q.id),
        "title": q.title,
        "difficulty": q.difficulty,
        "description": q.description,
        "constraints": q.constraints,
        "starter_code": q.starter_code,
        "selected": bool(q.selected),
        "test_cases": [
            {"input": tc.input, "expected_output": tc.expected_output, "is_hidden": tc.is_hidden}
            for tc in (body.test_cases or [])
        ]
    }


@app.post("/functions/v1/parse-coding-questions")
async def parse_coding_questions(
    file: UploadFile = File(...),
    interview_id: Optional[str] = Form(None),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    # 1. Extract text
    resp = await extract_text_endpoint(file, current_user)
    text_content = resp["text"]

    # 2. Use LLM to parse
    prompt = f"""
    Parse the following text into coding problems. 
    For each problem, identify: title, difficulty (easy/medium/hard), description, constraints, examples, starter_code (placeholder for JS, Python, Java, CPP), and test_cases (at least 2).
    
    Text:
    {text_content}
    
    Return valid JSON in this format:
    {{
       "questions": [
          {{
            "title": "...",
            "difficulty": "...",
            "description": "...",
            "constraints": "...",
            "starter_code": {{ "javascript": "...", "python": "...", "java": "...", "cpp": "..." }},
            "test_cases": [ {{ "input": "...", "expected_output": "...", "is_hidden": false }} ]
          }}
       ]
    }}
    """
    raw = await _chat([{"role": "user", "content": prompt}], temperature=0)
    parsed = _extract_json(raw)
    
    if not parsed or "questions" not in parsed:
        raise HTTPException(400, "Failed to parse questions from document.")

    # Convert interview_id string to UUID object for SQLAlchemy
    i_id_obj = None
    if interview_id:
        try:
            i_id_obj = uuid.UUID(str(interview_id))
        except Exception:
            print(f"DEBUG: parse-coding-questions invalid interview_id: {interview_id}")
            raise HTTPException(400, "Invalid interview_id UUID format")

    saved_questions = []
    for q_data in parsed.get("questions", []):
        q_title = q_data.get("title")
        q_desc = q_data.get("description")
        
        if not q_title or not q_desc:
            print("DEBUG: skipping question with no title/desc")
            continue

        difficulty_val = q_data.get("difficulty", "medium").lower()
        if difficulty_val not in ["easy", "medium", "hard"]:
            difficulty_val = "medium"

        print(f"DEBUG: parse-coding-questions saving: {q_title}")
        constraints_raw = q_data.get("constraints") or ""
        if not isinstance(constraints_raw, str):
            constraints_raw = json.dumps(constraints_raw)
        starter = q_data.get("starter_code") or {}
        if not isinstance(starter, dict):
            starter = {}
        q = CodingQuestion(
            interview_id=i_id_obj,
            title=q_title,
            difficulty=difficulty_val,
            description=q_desc,
            constraints=constraints_raw,
            starter_code=starter,
            created_by=current_user.id,
            selected=True,
            order_index=len(saved_questions),
        )
        db.add(q)
        try:
            await db.flush()
        except Exception:
            await db.rollback()
            raise
        
        test_cases_data = q_data.get("test_cases")
        if isinstance(test_cases_data, list):
            for tc in test_cases_data:
                input_val = tc.get("input")
                expected_val = tc.get("expected_output")
                if input_val is not None and expected_val is not None:
                    db.add(CodingTestCase(
                        question_id=q.id,
                        input=str(input_val),
                        expected_output=str(expected_val),
                        is_hidden=tc.get("is_hidden", False)
                    ))
        
        saved_questions.append(q)
    
    print(f"DEBUG: parse-coding-questions committing {len(saved_questions)} questions")
    try:
        await db.commit()
    except Exception:
        await db.rollback()
        raise
    
    returned_questions = []
    for q in saved_questions:
        # Important: re-fetch or ensure object is not expired
        try:
            tc_res = await db.execute(select(CodingTestCase).where(CodingTestCase.question_id == q.id))
            test_cases = tc_res.scalars().all()
            
            returned_questions.append({
                "id": str(q.id),
                "question_text": q.title,
                "description": q.description,
                "difficulty": q.difficulty,
                "constraints": q.constraints or "",
                "starter_code": q.starter_code or {},
                "type": "coding",
                "question_type": "coding",
                "test_cases": [{"input": tc.input, "expected_output": tc.expected_output} for tc in test_cases],
                "selected": True
            })
        except Exception as e:
            print(f"DEBUG: parse-coding-questions error fetching test cases for {q.id}: {e}")
            continue

    return {"count": len(returned_questions), "questions": returned_questions}


async def generate_coding_questions_from_jd_internal(
    jd_text: str,
    interview_id: str,
    db: AsyncSession,
    current_user: User,
    hint: Optional[str] = None,
    count: int = 2
) -> List[Dict[str, Any]]:
    count_val = max(1, min(int(count or 2), 5))
    hint_instruction = f"\nADDITIONAL FOCUS / HINT:\n{hint.strip()}\n" if hint and hint.strip() else ""

    prompt = f"""
    Analyze the following text. It might be a Job Description OR it might be one or more specific coding problems.
    
    TASK:
    1. If the text contains specific coding problems (e.g. description, input/output, constraints), EXTRACT them EXACTLY as they are. Do not rephrase.
    2. If the text is a Job Description or role requirements, GENERATE EXACTLY {count_val} relevant coding questions that would test the skills mentioned (e.g. React, Python, DSA, Algorithms).
    {hint_instruction}
    For each problem, provide: title, difficulty, description, constraints, starter_code (JSON with keys: python, javascript, java, cpp), and at least 2 test_cases.
    
    TEXT:
    {jd_text}
    
    Return ONLY valid JSON:
    {{
       "questions": [
          {{
            "title": "...",
            "difficulty": "easy" | "medium" | "hard",
            "description": "...",
            "constraints": "...",
            "starter_code": {{ "javascript": "// Write your code here", "python": "# Write your code here", "java": "// Write your code here", "cpp": "// Write your code here" }},
            "test_cases": [ {{ "input": "...", "expected_output": "...", "is_hidden": false }} ]
          }}
       ]
    }}
    """
    raw = await _chat([{"role": "user", "content": prompt}], temperature=0.7)
    parsed = _extract_json(raw)
    
    if not parsed or "questions" not in parsed:
        return []

    # Convert interview_id string to UUID object
    try:
        if isinstance(interview_id, str):
            i_id_obj = uuid.UUID(interview_id)
        else:
            i_id_obj = interview_id
    except Exception:
        raise HTTPException(400, "Invalid interview_id UUID format in generation")

    saved = []
    for q_data in parsed.get("questions", []):
        q_title = q_data.get("title")
        q_desc = q_data.get("description")
        if not q_title or not q_desc:
            continue

        difficulty_val = q_data.get("difficulty", "medium").lower()
        if difficulty_val not in ["easy", "medium", "hard"]:
            difficulty_val = "medium"

        constraints_raw = q_data.get("constraints") or ""
        if not isinstance(constraints_raw, str):
            constraints_raw = json.dumps(constraints_raw)
        starter = q_data.get("starter_code") or {}
        if not isinstance(starter, dict):
            starter = {}
        q = CodingQuestion(
            interview_id=i_id_obj,
            title=q_title,
            difficulty=difficulty_val,
            description=q_desc,
            constraints=constraints_raw,
            starter_code=starter,
            created_by=current_user.id,
            selected=False,
            order_index=len(saved),
        )
        db.add(q)
        await db.flush()
        
        test_cases_data = q_data.get("test_cases", [])
        if isinstance(test_cases_data, list):
            for tc in test_cases_data:
                input_val = tc.get("input")
                expected_val = tc.get("expected_output")
                if input_val is not None and expected_val is not None:
                    db.add(CodingTestCase(
                        question_id=q.id,
                        input=str(input_val),
                        expected_output=str(expected_val),
                        is_hidden=tc.get("is_hidden", False)
                    ))
        saved.append({
            "id": str(q.id),
            "question_text": q.title,
            "description": q.description,
            "difficulty": q.difficulty,
            "constraints": q.constraints or "",
            "starter_code": q.starter_code or {},
            "type": "coding",
            "question_type": "coding",
            "test_cases": [{"input": tc.get("input"), "expected_output": tc.get("expected_output")} for tc in q_data.get("test_cases", [])],
            "selected": True
        })
    return saved


@app.post("/functions/v1/generate-coding-questions")
async def generate_coding_questions_endpoint(
    body: Dict[str, Any],
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    jd_text = str(body.get("jd_text") or "")
    interview_id = body.get("interview_id")
    hint = body.get("hint")
    count = body.get("count", 2)
    if not interview_id:
        raise HTTPException(400, "interview_id required")

    try:
        i_uuid = uuid.UUID(str(interview_id))
    except ValueError:
        raise HTTPException(400, "Invalid interview_id UUID format")

    iv_res = await db.execute(select(Interview).where(Interview.id == i_uuid))
    iv = iv_res.scalar_one_or_none()
    if not iv:
        raise HTTPException(404, "Interview not found")
    if iv.user_id != current_user.id:
        raise HTTPException(403, "Forbidden")
    
    saved = await generate_coding_questions_from_jd_internal(
        jd_text=jd_text,
        interview_id=str(interview_id),
        db=db,
        current_user=current_user,
        hint=str(hint) if hint else None,
        count=int(count) if count else 2
    )
    await db.commit()
    return {"questions": saved}


@app.post("/functions/v1/submit-coding-solution")
async def submit_coding_solution(
    body: CodingSubmissionCreate,
    invite_token: str = Header(..., alias="x-invite-token"),
    db: AsyncSession = Depends(get_db),
):
    # Verify interview
    res = await db.execute(select(Interview).where(and_(Interview.id == body.interview_id, Interview.invite_token == invite_token)))
    interview = res.scalar_one_or_none()
    if not interview:
        raise HTTPException(401, "Invalid token or interview")

    # Fetch question and test cases
    q_res = await db.execute(select(CodingQuestion).where(CodingQuestion.id == body.question_id))
    question = q_res.scalar_one_or_none()
    if not question:
        raise HTTPException(404, "Question not found")
    
    tc_res = await db.execute(select(CodingTestCase).where(CodingTestCase.question_id == body.question_id))
    test_cases = tc_res.scalars().all()

    # Run tests using Piston (reusing existing logic or similar)
    LANGUAGE_MAP = {
        "javascript": {"language": "javascript", "version": "18.15.0"},
        "typescript": {"language": "typescript", "version": "5.0.3"},
        "python":     {"language": "python",     "version": "3.10.0"},
        "java":       {"language": "java",        "version": "15.0.2"},
        "cpp":        {"language": "cpp",         "version": "10.2.0"},
    }
    lang_config = LANGUAGE_MAP.get(body.language, LANGUAGE_MAP["javascript"])
    EXT_MAP = {"python": "py", "java": "java", "typescript": "ts", "cpp": "cpp"}
    ext = EXT_MAP.get(body.language, "js")

    passed_count: int = 0
    start_time = time.time()
    num_tests = int(len(test_cases))

    # Wrap candidate code with testing harness (same harness as 'Run')
    wrapped_code = CodingEvaluator.wrap_code(body.code, body.language)
    test_details_lines = []

    for idx_tc, tc in enumerate(test_cases):
        tc_input = str(tc.input or "")
        tc_expected = str(tc.expected_output or "")
        
        run_res = _run_locally(body.language, wrapped_code, tc_input, timeout_s=10)
        tc_output = (run_res.get("stdout") or "").strip()
        rc = int(run_res.get("returncode", 1))

        tc_passed = (rc == 0) and CodingEvaluator.evaluate_result(tc_output, tc_expected)
        if tc_passed:
            passed_count += 1
        
        status_icon = "✅" if tc_passed else "❌"
        test_details_lines.append(f"Test {idx_tc + 1}: expected={tc_expected} got={tc_output} {status_icon}")

    execution_time = f"{int((time.time() - start_time) * 1000)}ms"
    score = int((float(passed_count) / float(num_tests) * 100.0)) if num_tests > 0 else 0

    # Save candidate submission
    submission = CandidateSubmission(
        interview_id=interview.id,
        question_id=question.id,
        code=body.code,
        language=body.language
    )
    db.add(submission)
    await db.flush()

    # Save coding result
    db.add(CodingResult(
        submission_id=submission.id,
        passed_cases=passed_count,
        failed_cases=int(num_tests - passed_count),
        execution_time=execution_time,
        score=score
    ))

    # Also record in CodeSubmission so the overall scoring pipeline picks up the results
    db.add(CodeSubmission(
        interview_id=str(interview.id),
        language=body.language,
        code=body.code,
        output="\n".join(test_details_lines),
        passed_tests=passed_count,
        total_tests=num_tests,
        execution_time_ms=int((time.time() - start_time) * 1000),
        status="completed",
    ))

    # Update interview coding_score as average across latest submission per coding question
    await db.flush()
    all_subs_res = await db.execute(
        select(CandidateSubmission)
        .where(CandidateSubmission.interview_id == interview.id)
        .order_by(CandidateSubmission.submitted_at.desc())
    )
    latest_scores_by_q: Dict[str, int] = {}
    for sub in all_subs_res.scalars().all():
        q_key = str(sub.question_id)
        if q_key in latest_scores_by_q:
            continue
        await db.refresh(sub, ["result"])
        if sub.result is not None:
            latest_scores_by_q[q_key] = int(sub.result.score)

    if latest_scores_by_q:
        interview.coding_score = round(sum(latest_scores_by_q.values()) / len(latest_scores_by_q))
    else:
        interview.coding_score = score
    await db.commit()

    return {
        "status": "success",
        "passed": passed_count,
        "failed": int(num_tests - passed_count),
        "execution_time": execution_time,
        "score": score
    }


@app.get("/rest/v1/coding_results/{interview_id}")
async def get_coding_results(
    interview_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    try:
        i_uuid = uuid.UUID(str(interview_id))
    except Exception:
        raise HTTPException(400, "Invalid interview UUID format")

    # Verify ownership
    r = await db.execute(select(Interview).where(and_(Interview.id == i_uuid, Interview.user_id == current_user.id)))
    if not r.scalar_one_or_none():
        raise HTTPException(403, "Forbidden")

    result = await db.execute(
        select(CandidateSubmission)
        .where(CandidateSubmission.interview_id == i_uuid)
        .order_by(CandidateSubmission.submitted_at.desc())
    )
    subs = result.scalars().all()
    
    out = []
    seen_q_ids = set()

    for s in subs:
        await db.refresh(s, ["result", "question"])
        if not s.question:
            continue
        seen_q_ids.add(str(s.question_id))
        tc_res = await db.execute(
            select(CodingTestCase)
            .where(CodingTestCase.question_id == s.question_id)
        )
        test_cases = [
            {
                "id": str(tc.id),
                "input": tc.input,
                "expected_output": tc.expected_output,
                "is_hidden": tc.is_hidden,
            }
            for tc in tc_res.scalars().all()
        ]

        out.append({
            "id": str(s.id),
            "question_title": s.question.title,
            "description": s.question.description,
            "constraints": s.question.constraints,
            "difficulty": s.question.difficulty,
            "language": s.language,
            "submitted_code": s.code,
            "passed_test_cases": s.result.passed_cases if s.result else 0,
            "total_test_cases": (s.result.passed_cases + s.result.failed_cases) if s.result else 0,
            "execution_time": s.result.execution_time if s.result else "0ms",
            "score": s.result.score if s.result else 0,
            "ai_feedback": None,
            "submitted_at": s.submitted_at.isoformat() if s.submitted_at else None,
            "test_cases": test_cases,
        })

    # Also check CodeSubmission table to catch all submitted code challenges
    cs_res = await db.execute(
        select(CodeSubmission)
        .where(CodeSubmission.interview_id == str(i_uuid))
        .order_by(CodeSubmission.created_at.desc())
    )
    code_subs = cs_res.scalars().all()

    # Pre-fetch coding questions for this interview for metadata matching
    cq_res = await db.execute(
        select(CodingQuestion).where(CodingQuestion.interview_id == i_uuid)
    )
    all_cqs = cq_res.scalars().all()
    cq_by_id = {str(q.id): q for q in all_cqs}

    for cs in code_subs:
        matched_q = None
        cs_qid = getattr(cs, "question_id", None)
        if cs_qid and str(cs_qid) in cq_by_id:
            matched_q = cq_by_id[str(cs_qid)]
        elif all_cqs:
            # Match by function name or code keywords in title
            cs_code_lower = cs.code.lower()
            for q in all_cqs:
                clean_title = q.title.lower().replace(" ", "")
                # Check for keywords like "productexceptself", "maxsubarray", "twosum", etc.
                if clean_title in cs_code_lower or any(word in cs_code_lower for word in q.title.lower().split() if len(word) > 3):
                    matched_q = q
                    break
            if not matched_q and len(all_cqs) == 1:
                matched_q = all_cqs[0]

        if not matched_q:
            continue

        q_id_str = str(matched_q.id)
        if q_id_str in seen_q_ids:
            continue
        seen_q_ids.add(q_id_str)

        tc_list = []
        if matched_q:
            tc_res = await db.execute(
                select(CodingTestCase).where(CodingTestCase.question_id == matched_q.id)
            )
            tc_list = [
                {
                    "id": str(tc.id),
                    "input": tc.input,
                    "expected_output": tc.expected_output,
                    "is_hidden": tc.is_hidden,
                }
                for tc in tc_res.scalars().all()
            ]

        pct_score = int((float(cs.passed_tests) / float(cs.total_tests) * 100.0)) if cs.total_tests > 0 else 0
        out.append({
            "id": str(cs.id),
            "question_title": matched_q.title if matched_q else "Coding Challenge",
            "description": matched_q.description if matched_q else "",
            "constraints": matched_q.constraints if matched_q else "",
            "difficulty": matched_q.difficulty if matched_q else "medium",
            "language": cs.language,
            "submitted_code": cs.code,
            "passed_test_cases": cs.passed_tests,
            "total_test_cases": cs.total_tests,
            "execution_time": f"{cs.execution_time_ms}ms" if cs.execution_time_ms else "N/A",
            "score": pct_score,
            "ai_feedback": cs.ai_feedback,
            "submitted_at": cs.created_at.isoformat() if cs.created_at else None,
            "test_cases": tc_list,
        })

    return out


# ═════════════════════════════════════════════════════════════════════════════
# SKILL GRAPH — Candidate Competency Profile
# Extracts skills from JD, questions, answers, and coding results.
# Returns a structured list of {skill, score, confidence, evidence, level}.
# ═════════════════════════════════════════════════════════════════════════════

@app.get("/rest/v1/skill_graph/{interview_id}")
async def get_skill_graph(
    interview_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Build a structured candidate competency profile from real evaluation data.

    Sources used (no fake data):
      1. JD text (interview.jd_text) → skills the role requires
      2. Interview questions + candidate answers + AI scores/feedback
      3. Coding submissions + test-case results
      4. structured_memory (skill_scores / weak_areas set by adaptive engine)

    Returns:
      [{skill, score, confidence, level, evidence: [{question, answer_snippet, score, type}]}]
    """
    try:
        i_uuid = uuid.UUID(str(interview_id))
    except Exception:
        raise HTTPException(400, "Invalid interview UUID format")

    # ── 1. Load interview ──────────────────────────────────────────────────
    r = await db.execute(
        select(Interview).where(
            and_(Interview.id == i_uuid, Interview.user_id == current_user.id)
        )
    )
    interview = r.scalar_one_or_none()
    if not interview:
        raise HTTPException(403, "Forbidden or not found")

    jd_text = interview.jd_text or interview.jd_file_path or ""
    structured_memory = interview.structured_memory or {}

    # ── 2. Load questions + answers ────────────────────────────────────────
    q_res = await db.execute(
        select(InterviewQuestion)
        .where(
            and_(
                InterviewQuestion.interview_id == i_uuid,
                InterviewQuestion.selected == True,
            )
        )
        .order_by(InterviewQuestion.order_index)
    )
    questions = q_res.scalars().all()

    # ── 3. Load coding submissions ──────────────────────────────────────────
    cand_subs_res = await db.execute(
        select(CandidateSubmission).where(CandidateSubmission.interview_id == i_uuid)
    )
    cand_subs = cand_subs_res.scalars().all()
    for cs in cand_subs:
        await db.refresh(cs, ["result", "question"])

    code_subs_res = await db.execute(
        select(CodeSubmission).where(CodeSubmission.interview_id == str(i_uuid))
    )
    code_subs = code_subs_res.scalars().all()

    # ── 4. Extract skills via LLM  ─────────────────────────────────────────
    # Collect compact text inputs to feed into the extractor
    question_summaries = []
    for q in questions:
        if not q.candidate_answer or not q.candidate_answer.strip():
            continue
        snippet = (q.candidate_answer or "")[:300]
        question_summaries.append({
            "question": q.question_text[:200],
            "type": q.question_type,
            "difficulty": q.difficulty,
            "answer_snippet": snippet,
            "ai_score": q.ai_score,
            "ai_feedback": (q.ai_feedback or "")[:200],
            "rubric": q.rubric,
        })

    coding_summaries = []
    for cs in cand_subs:
        if not cs.question:
            continue
        coding_summaries.append({
            "title": cs.question.title,
            "difficulty": cs.question.difficulty,
            "description": (cs.question.description or "")[:200],
            "language": cs.language,
            "score": cs.result.score if cs.result else 0,
            "passed": cs.result.passed_cases if cs.result else 0,
            "total": (cs.result.passed_cases + cs.result.failed_cases) if cs.result else 0,
        })
    for cs in code_subs:
        pct = int(float(cs.passed_tests) / float(cs.total_tests) * 100) if cs.total_tests else 0
        coding_summaries.append({
            "title": "Coding Challenge",
            "difficulty": "medium",
            "description": "",
            "language": cs.language,
            "score": pct,
            "passed": cs.passed_tests,
            "total": cs.total_tests,
        })

    # Build LLM prompt
    jd_fragment = jd_text[:2000] if jd_text else "(no JD text)"
    q_block = json.dumps(question_summaries[:20], indent=None)
    code_block = json.dumps(coding_summaries[:10], indent=None)
    mem_skills = structured_memory.get("skill_scores", {})
    mem_weak   = structured_memory.get("weak_areas",   [])

    llm_messages = [
        {
            "role": "system",
            "content": (
                "You are a technical talent analyst. Your job is to extract a structured "
                "candidate competency profile from interview data.\n\n"
                "Rules:\n"
                "- Identify 4-10 distinct, named technical or professional skills.\n"
                "- Each skill must have evidence grounded in the data (question/answer pairs, "
                "  coding problems, or JD requirements that were NOT demonstrated).\n"
                "- Score 0-100 based ONLY on actual evidence. Do NOT invent scores.\n"
                "- confidence: 'high' if 2+ evidence points, 'medium' if 1, 'low' if inferred from JD only.\n"
                "- level: 'Strong' (>=80), 'Moderate' (>=55), 'Weak' (<55).\n"
                "- If a skill is in the JD but was not tested, include it with score=null and confidence='low'.\n\n"
                "Return ONLY valid JSON (an array):\n"
                "[\n"
                "  {\n"
                '    "skill": "<name>",\n'
                '    "score": <0-100 or null if untested>,\n'
                '    "confidence": "high"|"medium"|"low",\n'
                '    "level": "Strong"|"Moderate"|"Weak"|"Untested",\n'
                '    "category": "technical"|"coding"|"behavioral"|"system_design",\n'
                '    "evidence": [\n'
                '      {\n'
                '        "question": "<question text>",\n'
                '        "answer_snippet": "<30-word snippet>",\n'
                '        "score": <0-100 or null>,\n'
                '        "type": "technical"|"coding"|"behavioral"\n'
                '      }\n'
                "    ]\n"
                "  }\n"
                "]\n"
                "Respond with ONLY the JSON array, no markdown fences."
            ),
        },
        {
            "role": "user",
            "content": (
                f"Job Role: {interview.job_role}\n"
                f"Candidate: {interview.candidate_name}\n\n"
                f"--- JD TEXT (first 2000 chars) ---\n{jd_fragment}\n\n"
                f"--- INTERVIEW Q&A (with AI scores) ---\n{q_block}\n\n"
                f"--- CODING SUBMISSIONS ---\n{code_block}\n\n"
                f"--- ADAPTIVE ENGINE MEMORY ---\n"
                f"skill_scores: {json.dumps(mem_skills)}\n"
                f"weak_areas:   {json.dumps(mem_weak)}\n\n"
                "Extract the skill graph now."
            ),
        },
    ]

    raw = await _chat(llm_messages, temperature=0.15)
    skill_graph = _extract_json(raw)

    # Fallback: if LLM fails, build a minimal profile from question scores
    if not skill_graph or not isinstance(skill_graph, list):
        skill_graph = _fallback_skill_graph(questions, cand_subs, code_subs, interview.job_role)

    # Post-process: ensure scores are clamped, levels are consistent
    for item in skill_graph:
        sc = item.get("score")
        if sc is not None:
            sc = max(0, min(100, int(sc)))
            item["score"] = sc
            if sc >= 80:
                item["level"] = "Strong"
            elif sc >= 55:
                item["level"] = "Moderate"
            else:
                item["level"] = "Weak"
        else:
            item["level"] = "Untested"

    return skill_graph


def _fallback_skill_graph(questions, cand_subs, code_subs, job_role: str):
    """Build a minimal skill graph directly from DB data without LLM."""
    skills = {}

    # Technical questions → group by type
    for q in questions:
        if not q.candidate_answer or q.ai_score is None:
            continue
        key = q.question_type  # technical / behavioral / coding
        label = {"technical": "Technical Knowledge", "behavioral": "Communication & Soft Skills", "coding": "Coding Ability"}.get(key, key.title())
        if label not in skills:
            skills[label] = {"scores": [], "evidence": [], "category": key}
        skills[label]["scores"].append(q.ai_score)
        skills[label]["evidence"].append({
            "question": q.question_text[:120],
            "answer_snippet": (q.candidate_answer or "")[:120],
            "score": q.ai_score,
            "type": q.question_type,
        })

    # Coding submissions
    for cs in cand_subs:
        if not cs.question:
            continue
        sc = cs.result.score if cs.result else 0
        label = cs.question.title or "Coding Challenge"
        if label not in skills:
            skills[label] = {"scores": [], "evidence": [], "category": "coding"}
        skills[label]["scores"].append(sc)
        skills[label]["evidence"].append({
            "question": cs.question.description[:120] if cs.question.description else cs.question.title,
            "answer_snippet": f"Submitted in {cs.language}; {cs.result.passed_cases if cs.result else 0}/{(cs.result.passed_cases + cs.result.failed_cases) if cs.result else 0} tests passed.",
            "score": sc,
            "type": "coding",
        })

    for cs in code_subs:
        pct = int(float(cs.passed_tests) / float(cs.total_tests) * 100) if cs.total_tests else 0
        label = "Coding Challenge"
        if label not in skills:
            skills[label] = {"scores": [], "evidence": [], "category": "coding"}
        skills[label]["scores"].append(pct)
        skills[label]["evidence"].append({
            "question": "Code challenge",
            "answer_snippet": f"Submitted in {cs.language}; {cs.passed_tests}/{cs.total_tests} tests passed.",
            "score": pct,
            "type": "coding",
        })

    result = []
    for skill_name, data in skills.items():
        scores = data["scores"]
        avg_score = int(sum(scores) / len(scores)) if scores else None
        confidence = "high" if len(scores) >= 2 else ("medium" if len(scores) == 1 else "low")
        level = "Strong" if (avg_score or 0) >= 80 else ("Moderate" if (avg_score or 0) >= 55 else "Weak")
        result.append({
            "skill": skill_name,
            "score": avg_score,
            "confidence": confidence,
            "level": level,
            "category": data["category"],
            "evidence": data["evidence"][:4],
        })

    if not result:
        result.append({
            "skill": job_role + " Knowledge",
            "score": None,
            "confidence": "low",
            "level": "Untested",
            "category": "technical",
            "evidence": [],
        })

    return result


# ─────────────────────────────────────────────────────────────────────────────
# ATS INBOUND & WEBHOOK INTEGRATION ENDPOINTS
# ─────────────────────────────────────────────────────────────────────────────

@app.post("/api/v1/webhooks/candidate-stage-changed")
async def ats_candidate_stage_webhook_endpoint(
    payload: ATSCandidateStageWebhookRequest,
    x_api_key: Optional[str] = Header(None, alias="X-API-Key"),
    x_webhook_secret: Optional[str] = Header(None, alias="X-Webhook-Secret"),
    db: AsyncSession = Depends(get_db),
):
    """
    Inbound ATS Webhook listener (Greenhouse / Lever / Ashby / Custom).
    Triggered when a candidate moves to a 'Technical Screen' or 'AI Interview' stage.
    Automatically generates an interview instance, configured questions, and unique invite token.
    """
    # 1. Authenticate ATS caller via API key or webhook secret
    configured_key = (getattr(settings, "ATS_WEBHOOK_KEY", None) or "").strip()
    if not configured_key:
        raise HTTPException(503, "ATS webhook key is not configured on the server.")
    provided_key = (x_api_key or x_webhook_secret or payload.custom_secret or "").strip()
    if not provided_key or not secrets.compare_digest(provided_key, configured_key):
        raise HTTPException(401, "Invalid or missing ATS webhook secret")

    # 2. Check if this is an interview-triggering stage
    trigger_stages = ["technical_screen", "technical_interview", "ai_interview", "coding_assessment", "screen"]
    stage_slug = payload.stage.strip().lower().replace(" ", "_")
    if stage_slug not in trigger_stages and not any(ts in stage_slug for ts in trigger_stages):
        return {
            "status": "ignored",
            "reason": f"Stage '{payload.stage}' is not configured to trigger an automated interview.",
        }

    # 3. Resolve user to associate this interview with (Admin/Recruiter owner)
    owner_res = await db.execute(select(User).limit(1))
    owner = owner_res.scalar_one_or_none()
    if not owner:
        raise HTTPException(500, "No active system user found to own ATS interview records.")

    # 4. Generate unique invite token
    invite_token = str(uuid.uuid4())
    interview_id = uuid.uuid4()

    # 5. Persist the Interview record with ATS metadata
    memory = {
        "ats_provider": payload.provider,
        "ats_candidate_id": payload.candidate_id,
        "ats_callback_url": payload.callback_url,
        "ats_secret": payload.custom_secret or x_webhook_secret,
        "max_follow_ups": payload.max_follow_ups or 1,
        "proctoring": {
            "enabled": True,
            "active": True,
            "max_warnings": 3,
            "strike_limit": "3",
            "require_camera": True,
            "tab_switch_alert": True,
        },
    }

    interview = Interview(
        id=interview_id,
        user_id=owner.id,
        candidate_name=payload.candidate_name.strip(),
        candidate_email=payload.candidate_email.strip(),
        job_role=payload.job_role.strip() or "Software Engineer",
        status="pending",
        current_round="technical",
        duration_minutes=60,
        invite_token=invite_token,
        jd_text=payload.jd_text,
        structured_memory=memory,
    )
    db.add(interview)
    await db.commit()
    await db.refresh(interview)

    # 6. Pre-generate or pull conceptual questions
    try:
        if payload.jd_text and len(payload.jd_text.strip()) > 20:
            gen_res = await generate_interview_questions(payload.jd_text, payload.job_role or "Software Engineer")
            if gen_res and "questions" in gen_res:
                for idx, q in enumerate(gen_res["questions"][:5]):
                    iq = InterviewQuestion(
                        interview_id=interview.id,
                        question_text=q.get("question_text") or q.get("text", ""),
                        question_type=q.get("question_type", "technical"),
                        difficulty=q.get("difficulty", "medium"),
                        selected=True,
                        order_index=idx,
                        source="ats_jd",
                    )
                    db.add(iq)
                await db.commit()
    except Exception as e:
        print(f"[ATS WEBHOOK WARN] Automated question generation fallback: {e}")

    # 7. Formulate Candidate Invite Link
    base_url = settings.primary_frontend_origin
    invite_link = f"{base_url}/take-interview?token={invite_token}"

    return {
        "status": "success",
        "action": "interview_created",
        "interview_id": str(interview.id),
        "candidate_name": interview.candidate_name,
        "candidate_email": interview.candidate_email,
        "invite_token": invite_token,
        "invite_link": invite_link,
        "callback_configured": bool(payload.callback_url),
        "message": "Candidate interview scheduled successfully. Invite link ready for dispatch.",
    }

