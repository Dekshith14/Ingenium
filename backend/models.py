"""
models.py - SQLAlchemy ORM + Pydantic schemas for IntelliHire backend.
Tables mirror the Supabase schema 1:1.
"""
from datetime import datetime
from typing import Any, Dict, List, Optional, Union
import uuid

from sqlalchemy import (  # type: ignore
    Boolean, CheckConstraint, Column, ForeignKey, Index, Integer,
    String, Text, DateTime, func, Float
)
from sqlalchemy.dialects.postgresql import JSONB, UUID  # type: ignore
from sqlalchemy.orm import DeclarativeBase, relationship  # type: ignore

from pydantic import BaseModel, EmailStr, Field  # type: ignore


# ─────────────────────────────────────────────
# SQLAlchemy ORM Models
# ─────────────────────────────────────────────

class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "users"

    id            = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    email         = Column(String, nullable=False, unique=True)
    password_hash = Column(Text, nullable=False)
    full_name     = Column(Text)
    created_at    = Column(DateTime(timezone=True), server_default=func.now())
    updated_at    = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    profile    = relationship("Profile",    back_populates="user", uselist=False, cascade="all, delete-orphan")
    interviews = relationship("Interview",  back_populates="user",                cascade="all, delete-orphan")


class Profile(Base):
    __tablename__ = "profiles"

    id         = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id    = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, unique=True)
    full_name  = Column(Text)
    avatar_url = Column(Text)
    role       = Column(
        String, nullable=False, default="recruiter",
        info={"check": "role IN ('candidate','recruiter','hiring_manager','admin')"}
    )
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    user = relationship("User", back_populates="profile")


class Interview(Base):
    __tablename__ = "interviews"

    id                   = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id              = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    candidate_name       = Column(Text, nullable=False, default="")
    candidate_email      = Column(Text)
    candidate_experience = Column(Text, default="")
    job_role             = Column(Text, nullable=False, default="Software Engineer")
    status               = Column(String, nullable=False, default="pending")
    current_round        = Column(String, nullable=False, default="technical")
    overall_score        = Column(Integer)
    technical_score      = Column(Integer)
    coding_score         = Column(Integer)
    behavioral_score     = Column(Integer)
    ai_recommendation    = Column(Text)
    duration_seconds     = Column(Integer, default=0)
    invite_token         = Column(Text, unique=True)
    jd_file_path         = Column(Text)
    jd_text              = Column(Text)                # Extracted JD text stored for conversational grounding
    structured_memory    = Column(JSONB, default={})     # Stores skill_scores, weak_areas, current_focus, etc.
    video_url            = Column(Text, nullable=True)  # Placeholder for recording features
    recording_status     = Column(String, nullable=True) # Placeholder for recording features
    # Columns present in DB as NOT NULL (schema drift); must be mapped so inserts succeed
    compliance_accepted  = Column(Boolean, nullable=False, default=False)
    save_video_recording = Column(Boolean, nullable=False, default=False)
    show_candidate_video = Column(Boolean, nullable=False, default=False)
    duration_minutes     = Column(Integer, nullable=False, default=60)
    created_at           = Column(DateTime(timezone=True), server_default=func.now())
    updated_at           = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    user       = relationship("User",               back_populates="interviews")
    messages   = relationship("InterviewMessage",   back_populates="interview", cascade="all, delete-orphan")
    questions  = relationship("InterviewQuestion",  back_populates="interview", cascade="all, delete-orphan")
    code_subs  = relationship("CodeSubmission",     back_populates="interview", cascade="all, delete-orphan")
    coding_submissions = relationship("CandidateSubmission", back_populates="interview", cascade="all, delete-orphan")
    proctoring_config   = relationship("ProctoringConfiguration", back_populates="interview", uselist=False, cascade="all, delete-orphan")
    proctoring_sessions = relationship("ProctoringSession", back_populates="interview", cascade="all, delete-orphan")

    __table_args__ = (
        CheckConstraint(
            "status IN ('pending','in_progress','completed','flagged','scheduled')",
            name="interviews_status_check"
        ),
        CheckConstraint(
            "current_round IN ('technical','coding','behavioral')",
            name="interviews_round_check"
        ),
        CheckConstraint(
            "overall_score BETWEEN 0 AND 100",
            name="interviews_overall_score_bounds"
        ),
        CheckConstraint(
            "technical_score BETWEEN 0 AND 100",
            name="interviews_technical_score_bounds"
        ),
        CheckConstraint(
            "coding_score BETWEEN 0 AND 100",
            name="interviews_coding_score_bounds"
        ),
        CheckConstraint(
            "behavioral_score BETWEEN 0 AND 100",
            name="interviews_behavioral_score_bounds"
        ),
        Index("idx_interviews_invite_token", "invite_token"),
        Index("idx_interviews_user_id",      "user_id"),
    )


class InterviewMessage(Base):
    __tablename__ = "interview_messages"

    id           = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    interview_id = Column(UUID(as_uuid=True), ForeignKey("interviews.id", ondelete="CASCADE"), nullable=False)
    question_id  = Column(UUID(as_uuid=True), ForeignKey("interview_questions.id", ondelete="SET NULL"), nullable=True)
    role         = Column(String, nullable=False)
    content      = Column(Text, nullable=False)
    round        = Column(String, nullable=False)
    metadata_    = Column("metadata", JSONB, default={})
    created_at   = Column(DateTime(timezone=True), server_default=func.now())

    interview = relationship("Interview", back_populates="messages")

    __table_args__ = (
        CheckConstraint("role  IN ('ai','user','system')",              name="messages_role_check"),
        CheckConstraint("round IN ('technical','coding','behavioral')", name="messages_round_check"),
        Index("idx_interview_messages_interview_id", "interview_id"),
    )


class CodeSubmission(Base):
    __tablename__ = "code_submissions"

    id                = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    interview_id      = Column(UUID(as_uuid=True), ForeignKey("interviews.id", ondelete="CASCADE"), nullable=False)
    question_id       = Column(UUID(as_uuid=True), ForeignKey("coding_questions.id", ondelete="SET NULL"), nullable=True)
    language          = Column(String, nullable=False, default="javascript")
    code              = Column(Text, nullable=False)
    output            = Column(Text)
    passed_tests      = Column(Integer, default=0)
    total_tests       = Column(Integer, default=0)
    execution_time_ms = Column(Integer)
    status            = Column(String, nullable=False, default="pending")
    ai_feedback       = Column(Text)
    created_at        = Column(DateTime(timezone=True), server_default=func.now())

    interview = relationship("Interview", back_populates="code_subs")

    __table_args__ = (
        CheckConstraint(
            "status IN ('pending','running','completed','error')",
            name="code_submissions_status_check"
        ),
        Index("idx_code_submissions_interview_id", "interview_id"),
    )


class CodingQuestion(Base):
    __tablename__ = "coding_questions"

    id           = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    interview_id = Column(UUID(as_uuid=True), ForeignKey("interviews.id", ondelete="CASCADE"))
    title        = Column(Text, nullable=False)
    difficulty   = Column(String, nullable=False, default="medium")
    description  = Column(Text, nullable=False)
    constraints  = Column(Text)
    starter_code = Column(JSONB, nullable=False, default={})
    created_by   = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"))
    selected     = Column(Boolean, nullable=False, default=False)
    order_index  = Column(Integer, nullable=False, default=0)  # present in live DB as NOT NULL
    created_at   = Column(DateTime(timezone=True), server_default=func.now())

    test_cases  = relationship("CodingTestCase", back_populates="question", cascade="all, delete-orphan")
    submissions = relationship("CandidateSubmission", back_populates="question", cascade="all, delete-orphan")

    __table_args__ = (
        CheckConstraint(
            "difficulty IN ('easy','medium','hard')",
            name="coding_questions_difficulty_check"
        ),
    )


class CodingTestCase(Base):
    __tablename__ = "coding_test_cases"

    id              = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    question_id     = Column(UUID(as_uuid=True), ForeignKey("coding_questions.id", ondelete="CASCADE"), nullable=False)
    input           = Column(Text, nullable=False)
    expected_output = Column(Text, nullable=False)
    is_hidden       = Column(Boolean, nullable=False, default=False)

    question = relationship("CodingQuestion", back_populates="test_cases")


class CandidateSubmission(Base):
    __tablename__ = "candidate_submissions"

    id           = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    interview_id = Column(UUID(as_uuid=True), ForeignKey("interviews.id", ondelete="CASCADE"), nullable=False)
    question_id  = Column(UUID(as_uuid=True), ForeignKey("coding_questions.id", ondelete="CASCADE"), nullable=False)
    code         = Column(Text, nullable=False)
    language     = Column(String, nullable=False)
    submitted_at = Column(DateTime(timezone=True), server_default=func.now())

    interview = relationship("Interview", back_populates="coding_submissions")
    question  = relationship("CodingQuestion", back_populates="submissions")
    result    = relationship("CodingResult", back_populates="submission", uselist=False, cascade="all, delete-orphan")


class CodingResult(Base):
    __tablename__ = "coding_results"

    submission_id  = Column(UUID(as_uuid=True), ForeignKey("candidate_submissions.id", ondelete="CASCADE"), primary_key=True)
    passed_cases   = Column(Integer, nullable=False, default=0)
    failed_cases   = Column(Integer, nullable=False, default=0)
    execution_time = Column(String)
    score          = Column(Integer, nullable=False, default=0)

    submission = relationship("CandidateSubmission", back_populates="result")


class InterviewQuestion(Base):
    __tablename__ = "interview_questions"

    id               = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    interview_id     = Column(UUID(as_uuid=True), ForeignKey("interviews.id", ondelete="CASCADE"), nullable=False)
    question_text    = Column(Text, nullable=False)
    question_type    = Column(String, nullable=False)
    difficulty       = Column(String, nullable=False, default="medium")
    selected         = Column(Boolean, nullable=False, default=False)
    candidate_answer = Column(Text)
    ai_score         = Column(Integer)
    ai_feedback      = Column(Text)
    ideal_answer     = Column(Text)           # Gold-standard answer for comparison
    rubric           = Column(JSONB)           # Scoring rubric JSON
    order_index      = Column(Integer, nullable=False, default=0)
    source           = Column(String, nullable=False, default="jd")  # live DB NOT NULL
    original_text    = Column(Text, nullable=True)
    created_at       = Column(DateTime(timezone=True), server_default=func.now())

    interview = relationship("Interview", back_populates="questions")

    __table_args__ = (
        CheckConstraint(
            "question_type IN ('technical','coding','behavioral')",
            name="questions_type_check"
        ),
        CheckConstraint(
            "difficulty IN ('easy','medium','hard')",
            name="questions_difficulty_check"
        ),
        CheckConstraint(
            "ai_score BETWEEN 0 AND 100",
            name="questions_score_bounds"
        ),
        Index("idx_interview_questions_interview_id", "interview_id"),
    )


# ─────────────────────────────────────────────
# Proctoring ORM Models
# ─────────────────────────────────────────────

class ProctoringConfiguration(Base):
    """Per-interview proctoring configuration set by the recruiter."""
    __tablename__ = "proctoring_configurations"

    id                             = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    interview_id                   = Column(UUID(as_uuid=True), ForeignKey("interviews.id", ondelete="CASCADE"), nullable=False, unique=True)
    enabled                        = Column(Boolean, nullable=False, default=False)
    max_warnings                   = Column(Integer, nullable=False, default=3)
    auto_terminate                 = Column(Boolean, nullable=False, default=True)
    # Individual rule toggles
    face_detection_enabled         = Column(Boolean, nullable=False, default=True)
    multiple_face_detection_enabled = Column(Boolean, nullable=False, default=True)
    absence_detection_enabled      = Column(Boolean, nullable=False, default=True)
    tab_switch_detection_enabled   = Column(Boolean, nullable=False, default=True)
    window_focus_detection_enabled = Column(Boolean, nullable=False, default=True)
    fullscreen_detection_enabled   = Column(Boolean, nullable=False, default=True)
    camera_disconnect_detection_enabled = Column(Boolean, nullable=False, default=True)
    # Rule metadata stored as JSONB (severity, cooldown, grace periods per rule)
    rules_config                   = Column(JSONB, default={})
    created_at                     = Column(DateTime(timezone=True), server_default=func.now())
    updated_at                     = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    interview = relationship("Interview", back_populates="proctoring_config")
    __table_args__ = (
        Index("idx_proctoring_config_interview_id", "interview_id"),
    )


class ProctoringSession(Base):
    """Per-candidate proctoring session for a specific interview attempt."""
    __tablename__ = "proctoring_sessions"

    id                  = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    interview_id        = Column(UUID(as_uuid=True), ForeignKey("interviews.id", ondelete="CASCADE"), nullable=False)
    candidate_name      = Column(Text, nullable=True)
    status              = Column(String, nullable=False, default="active")
    # active | terminated_violation | completed
    warning_count       = Column(Integer, nullable=False, default=0)
    max_warnings        = Column(Integer, nullable=False, default=3)
    termination_reason  = Column(Text, nullable=True)
    started_at          = Column(DateTime(timezone=True), server_default=func.now())
    ended_at            = Column(DateTime(timezone=True), nullable=True)
    last_event_hash     = Column(Text, nullable=True)  # SHA256 of last event for dedup
    config_snapshot     = Column(JSONB, default={})    # snapshot of ProctoringConfiguration at session start
    metadata_           = Column("session_metadata", JSONB, default={})
    created_at          = Column(DateTime(timezone=True), server_default=func.now())
    updated_at          = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    interview = relationship("Interview", back_populates="proctoring_sessions")
    events    = relationship("ProctoringEvent", back_populates="session", cascade="all, delete-orphan")

    __table_args__ = (
        CheckConstraint(
            "status IN ('active','terminated_violation','completed','expired')",
            name="proctoring_session_status_check"
        ),
        Index("idx_proctoring_sessions_interview_id", "interview_id"),
    )


class ProctoringEvent(Base):
    """Individual proctoring violation event."""
    __tablename__ = "proctoring_events"

    id                  = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    session_id          = Column(UUID(as_uuid=True), ForeignKey("proctoring_sessions.id", ondelete="CASCADE"), nullable=False)
    event_type          = Column(String, nullable=False)
    # TAB_SWITCH | FACE_ABSENT | MULTIPLE_FACES | FULLSCREEN_EXIT |
    # CAMERA_DISCONNECT | WINDOW_BLUR | CAMERA_PERMISSION_REVOKED | INTERVIEW_START | INTERVIEW_COMPLETE
    severity            = Column(String, nullable=False, default="MEDIUM")
    # LOW | MEDIUM | HIGH | CRITICAL
    description         = Column(Text, nullable=True)
    warning_number      = Column(Integer, nullable=True)   # warning number at time of event
    warning_contributed = Column(Boolean, nullable=False, default=False)  # True if this event incremented warning count
    event_hash          = Column(Text, nullable=True)       # dedup hash
    event_metadata      = Column("metadata", JSONB, default={})
    review_status       = Column(String, nullable=False, default="RECORDED")
    # RECORDED | REVIEWED | DISMISSED | CONFIRMED
    created_at          = Column(DateTime(timezone=True), server_default=func.now())

    session = relationship("ProctoringSession", back_populates="events")

    __table_args__ = (
        CheckConstraint(
            "severity IN ('LOW','MEDIUM','HIGH','CRITICAL')",
            name="proctoring_event_severity_check"
        ),
        CheckConstraint(
            "review_status IN ('RECORDED','REVIEWED','DISMISSED','CONFIRMED')",
            name="proctoring_event_review_status_check"
        ),
        Index("idx_proctoring_events_session_id", "session_id"),
        Index("idx_proctoring_events_created_at", "created_at"),
    )


class DemoRequest(Base):
    """Persisted enterprise demo / onboarding requests from landing page."""
    __tablename__ = "demo_requests"

    id         = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    full_name  = Column(Text, nullable=False)
    work_email = Column(String, nullable=False)
    company    = Column(Text, nullable=False)
    team_size  = Column(String, nullable=False, default="20-50")
    notes      = Column(Text, nullable=True)
    status     = Column(String, nullable=False, default="scheduled")
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    __table_args__ = (
        CheckConstraint(
            "status IN ('scheduled','contacted','completed','archived')",
            name="demo_requests_status_check"
        ),
        Index("idx_demo_requests_work_email", "work_email"),
        Index("idx_demo_requests_created_at", "created_at"),
    )


# ─────────────────────────────────────────────
# Pydantic Schemas (Request / Response)
# ─────────────────────────────────────────────

class UserRegister(BaseModel):
    email:        EmailStr
    password:     str = Field(min_length=6)
    full_name:    Optional[str] = None
    invite_token: Optional[str] = None


class TeamMemberInviteCreate(BaseModel):
    email:      EmailStr
    full_name:  Optional[str] = None
    role:       str = "recruiter"
    send_email: bool = True


class TeamMemberDirectCreate(BaseModel):
    email:      EmailStr
    full_name:  str = Field(min_length=1, max_length=120)
    password:   str = Field(min_length=6)
    role:       str = "recruiter"
    send_email: bool = False


class TeamMemberAcceptInvite(BaseModel):
    invite_token: str
    full_name:    str = Field(min_length=1, max_length=120)
    password:     str = Field(min_length=6)


class TeamMemberOut(BaseModel):
    id:         str
    email:      str
    full_name:  Optional[str] = None
    role:       str = "recruiter"
    created_at: Optional[str] = None


class UserLogin(BaseModel):
    email:    EmailStr
    password: str


class ResetPasswordRequest(BaseModel):
    email:            EmailStr
    new_password:     str = Field(min_length=6)
    current_password: Optional[str] = None
    reset_token:      Optional[str] = None


class TokenResponse(BaseModel):
    access_token: str
    token_type:   str = "bearer"
    user_id:      str
    email:        str
    full_name:    Optional[str] = None


# --- Interview ---

class InterviewCreate(BaseModel):
    job_role:         str
    candidate_name:   Optional[str] = ""
    candidate_email:  Optional[str] = None
    invite_token:     Optional[str] = None
    jd_file_path:     Optional[str] = None


class InterviewUpdate(BaseModel):
    status:               Optional[str] = None
    current_round:        Optional[str] = None
    candidate_name:       Optional[str] = None
    candidate_email:      Optional[str] = None
    candidate_experience: Optional[str] = None
    overall_score:        Optional[int] = None
    technical_score:      Optional[int] = None
    coding_score:         Optional[int] = None
    behavioral_score:     Optional[int] = None
    ai_recommendation:    Optional[str] = None
    jd_text:              Optional[str] = None
    structured_memory:    Optional[Dict[str, Any]] = None
    video_url:            Optional[str] = None
    recording_status:     Optional[str] = None


class InterviewOut(BaseModel):
    id:                   str
    user_id:              str
    candidate_name:       str
    candidate_email:      Optional[str]
    candidate_experience: Optional[str]
    job_role:             str
    status:               str
    current_round:        str
    overall_score:        Optional[int]
    technical_score:      Optional[int]
    coding_score:         Optional[int]
    behavioral_score:     Optional[int]
    ai_recommendation:    Optional[str]
    duration_seconds:     Optional[int]
    invite_token:         Optional[str]
    jd_file_path:         Optional[str]
    jd_text:              Optional[str]
    structured_memory:    Optional[Dict[str, Any]]
    video_url:            Optional[str]
    recording_status:     Optional[str]
    created_at:           str
    updated_at:           str

    model_config = {"from_attributes": True}


# --- Messages ---

class MessageOut(BaseModel):
    id:           str
    interview_id: str
    role:         str
    content:      str
    round:        str
    metadata_:    Optional[Dict[str, Any]] = Field(None, alias="metadata")
    created_at:   str

    model_config = {"from_attributes": True, "populate_by_name": True}


# --- Questions ---

class QuestionOut(BaseModel):
    id:               str
    interview_id:     str
    question_text:    str
    question_type:    str
    difficulty:       str
    selected:         bool
    candidate_answer: Optional[str]
    ai_score:         Optional[int]
    ai_feedback:      Optional[str]
    order_index:      int
    created_at:       str

    model_config = {"from_attributes": True}


class QuestionSelectionUpdate(BaseModel):
    id:       str
    selected: bool


class AnswerUpdate(BaseModel):
    candidate_answer: str


# --- Code ---

class CodeExecuteRequest(BaseModel):
    interview_id: str
    question_id:  Optional[str] = None
    code:         str
    language:     str = "javascript"
    test_cases:   Optional[List[Dict[str, Any]]] = None


class CodeExecuteResponse(BaseModel):
    output:        str
    passedTests:   int
    totalTests:    int
    executionTime: int
    status:        str


# --- AI ---

class AIInterviewRequest(BaseModel):
    interview_id: str
    message:      Optional[str] = None
    round:        str
    job_role:     str


class GenerateQuestionsRequest(BaseModel):
    interview_id: str
    jd_text:      str
    mode:         Optional[str] = "jd_only"  # "hybrid", "jd_only", "coding_only"
    hint:         Optional[str] = None
    count:        Optional[int] = 2


class ScoreAnswersRequest(BaseModel):
    interview_id: str


class EvaluateInterviewRequest(BaseModel):
    interview_id: str


# --- Candidate (token-based, no auth) ---

class CandidateDetailsUpdate(BaseModel):
    name:       str
    email:      str
    experience: str


# --- Coding Round ---

class CodingTestCaseCreate(BaseModel):
    input:           str
    expected_output: str
    is_hidden:       bool = False


class CodingQuestionCreate(BaseModel):
    title:        str
    difficulty:   str
    description:  str
    constraints:  Optional[str] = None
    starter_code: Optional[Dict[str, str]] = None
    test_cases:   Optional[List[CodingTestCaseCreate]] = None
    interview_id: Optional[str] = None


class CodingQuestionOut(BaseModel):
    id:           str
    title:        str
    difficulty:   str
    description:  str
    constraints:  Optional[str]
    starter_code: Dict[str, str]
    created_at:   str

    model_config = {"from_attributes": True}


class CodingSubmissionCreate(BaseModel):
    interview_id: str
    question_id:  str
    code:         str
    language:     str


class CodingResultOut(BaseModel):
    passed_cases:   int
    failed_cases:   int
    execution_time: Optional[str]
    score:          int

    model_config = {"from_attributes": True}


class CodingSubmissionOut(BaseModel):
    id:           str
    interview_id: str
    question_id:  str
    code:         str
    language:     str
    submitted_at: str
    result:       Optional[CodingResultOut] = None

    model_config = {"from_attributes": True}


# ─────────────────────────────────────────────
# Proctoring Pydantic Schemas
# ─────────────────────────────────────────────

class RuleConfig(BaseModel):
    enabled:          bool   = True
    severity:         str    = "MEDIUM"
    cooldown_seconds: int    = 30
    grace_seconds:    int    = 5
    warning_weight:   int    = 1


class ProctoringConfigCreate(BaseModel):
    interview_id:                        str
    enabled:                             bool           = False
    max_warnings:                        int            = Field(default=3, ge=1, le=50)
    auto_terminate:                      bool           = True
    face_detection_enabled:              bool           = True
    multiple_face_detection_enabled:     bool           = True
    absence_detection_enabled:           bool           = True
    tab_switch_detection_enabled:        bool           = True
    window_focus_detection_enabled:      bool           = True
    fullscreen_detection_enabled:        bool           = True
    camera_disconnect_detection_enabled: bool           = True
    rules_config:                        Optional[Dict[str, Any]] = None


class ProctoringConfigUpdate(BaseModel):
    enabled:                             Optional[bool] = None
    max_warnings:                        Optional[int]  = Field(default=None, ge=1, le=50)
    auto_terminate:                      Optional[bool] = None
    face_detection_enabled:              Optional[bool] = None
    multiple_face_detection_enabled:     Optional[bool] = None
    absence_detection_enabled:           Optional[bool] = None
    tab_switch_detection_enabled:        Optional[bool] = None
    window_focus_detection_enabled:      Optional[bool] = None
    fullscreen_detection_enabled:        Optional[bool] = None
    camera_disconnect_detection_enabled: Optional[bool] = None
    rules_config:                        Optional[Dict[str, Any]] = None


class ProctoringConfigOut(BaseModel):
    id:                                  Union[str, uuid.UUID]
    interview_id:                        Union[str, uuid.UUID]
    enabled:                             bool
    max_warnings:                        int
    auto_terminate:                      bool
    face_detection_enabled:              bool
    multiple_face_detection_enabled:     bool
    absence_detection_enabled:           bool
    tab_switch_detection_enabled:        bool
    window_focus_detection_enabled:      bool
    fullscreen_detection_enabled:        bool
    camera_disconnect_detection_enabled: bool
    rules_config:                        Optional[Dict[str, Any]] = None
    created_at:                          Optional[Union[str, datetime]] = None
    updated_at:                          Optional[Union[str, datetime]] = None

    model_config = {"from_attributes": True}


class ProctoringSessionStart(BaseModel):
    interview_id:   str
    candidate_name: Optional[str] = None


class ProctoringSessionOut(BaseModel):
    id:                 Union[str, uuid.UUID]
    interview_id:       Union[str, uuid.UUID]
    candidate_name:     Optional[str] = None
    status:             str
    warning_count:      int
    max_warnings:       int
    termination_reason: Optional[str] = None
    started_at:         Optional[Union[str, datetime]] = None
    ended_at:           Optional[Union[str, datetime]] = None

    model_config = {"from_attributes": True}


class ProctoringEventCreate(BaseModel):
    session_id:  str
    event_type:  str
    severity:    str               = "MEDIUM"
    description: Optional[str]    = None
    metadata:    Optional[Dict[str, Any]] = None
    event_hash:  Optional[str]    = None


class ProctoringEventOut(BaseModel):
    id:             Union[str, uuid.UUID]
    session_id:     Union[str, uuid.UUID]
    event_type:     str
    severity:       str
    description:    Optional[str] = None
    warning_number: Optional[int] = None
    metadata:       Optional[Dict[str, Any]] = None
    review_status:  str = "RECORDED"
    created_at:     Optional[Union[str, datetime]] = None

    model_config = {"from_attributes": True}

    @classmethod
    def model_validate(cls, obj, *args, **kwargs):
        # Map ORM attr event_metadata -> metadata field for Pydantic
        if hasattr(obj, "event_metadata") and not isinstance(obj, dict):
            from pydantic import BaseModel as _BM
            data = {
                "id": obj.id,
                "session_id": obj.session_id,
                "event_type": obj.event_type,
                "severity": obj.severity,
                "description": obj.description,
                "warning_number": obj.warning_number,
                "metadata": obj.event_metadata,
                "review_status": obj.review_status,
                "created_at": obj.created_at,
            }
            return super().model_validate(data, *args, **kwargs)
        return super().model_validate(obj, *args, **kwargs)


class ProctoringWarningResponse(BaseModel):
    warning_count:      int
    max_warnings:       int
    is_terminated:      bool
    termination_reason: Optional[str] = None
    event_recorded:     bool
    duplicate:          bool
    warning_issued:     bool = False
    warning_number:     Optional[int] = None


class ATSCandidateStageWebhookRequest(BaseModel):
    provider:           Optional[str] = "custom"  # greenhouse, lever, ashby, custom
    candidate_id:       Optional[str] = None
    candidate_name:     str
    candidate_email:    str
    job_role:           Optional[str] = "Software Engineer"
    stage:              str = "technical_screen"
    jd_text:            Optional[str] = None
    callback_url:       Optional[str] = None  # outbound URL to post scores & dossier when completed
    custom_secret:      Optional[str] = None
    max_follow_ups:     Optional[int] = 1


class DemoRequestCreate(BaseModel):
    full_name:  str = Field(min_length=1, max_length=120)
    work_email: EmailStr
    company:    str = Field(min_length=1, max_length=120)
    team_size:  Optional[str] = "20-50"
    notes:      Optional[str] = None


class DemoRequestStatusUpdate(BaseModel):
    status: str


class DemoRequestOut(BaseModel):
    id:         Union[str, uuid.UUID]
    full_name:  str
    work_email: str
    company:    str
    team_size:  str
    notes:      Optional[str] = None
    status:     str
    created_at: Optional[Union[str, datetime]] = None
    updated_at: Optional[Union[str, datetime]] = None

    model_config = {"from_attributes": True}


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ATSOutboundPayload(BaseModel):
    event:              str = "interview.completed"
    interview_id:       str
    candidate_name:     str
    candidate_email:    Optional[str] = None
    job_role:           str
    overall_score:      int
    technical_score:    Optional[int] = None
    coding_score:       Optional[int] = None
    behavioral_score:   Optional[int] = None
    recommendation:     str
    summary:            str
    categories:         Dict[str, int] = {}
    dossier_url:        str
    completed_at:       str

