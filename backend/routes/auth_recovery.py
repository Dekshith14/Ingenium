"""routes/auth_recovery.py - Forgot-password email flow and candidate invite emails."""
import uuid
from typing import Optional

from fastapi import APIRouter, Body, Depends, HTTPException  # type: ignore
from pydantic import BaseModel, EmailStr  # type: ignore
from sqlalchemy import select  # type: ignore
from sqlalchemy.ext.asyncio import AsyncSession  # type: ignore

from auth import create_password_reset_token, get_current_user  # type: ignore
from config import settings  # type: ignore
from database import get_db  # type: ignore
from email_service import is_email_configured, send_email  # type: ignore
from models import ForgotPasswordRequest, Interview, User  # type: ignore

router = APIRouter(tags=["Auth & Invites"])


class SendInviteEmailBody(BaseModel):
    candidate_email: Optional[EmailStr] = None


@router.post("/auth/v1/forgot-password")
async def forgot_password_endpoint(
    body: ForgotPasswordRequest,
    db: AsyncSession = Depends(get_db),
):
    """Send a time-limited password reset link when transactional email is configured."""
    email = str(body.email).strip().lower()
    email_ready = is_email_configured(settings)

    res = await db.execute(select(User).where(User.email == email))
    user = res.scalar_one_or_none()

    dispatched = False
    if user and email_ready:
        reset_token = create_password_reset_token(str(user.id), user.email, expires_minutes=15)
        reset_url = f"{settings.primary_frontend_origin}/auth?mode=reset&token={reset_token}&email={user.email}"
        try:
            send_res = await send_email(
                to_email=user.email,
                subject="Reset your Ingenium password",
                text_body=(
                    f"Hi {user.full_name or 'there'},\n\n"
                    f"Use this link within 15 minutes to set a new password:\n{reset_url}\n\n"
                    "If you did not request this, you can safely ignore this email."
                ),
                html_body=(
                    f"<p>Hi {user.full_name or 'there'},</p>"
                    f"<p>Click below within 15 minutes to reset your Ingenium password:</p>"
                    f'<p><a href="{reset_url}">Reset Password</a></p>'
                    "<p>If you did not request this, you can safely ignore this email.</p>"
                ),
                cfg=settings,
            )
            dispatched = bool(send_res.get("sent"))
        except Exception as exc:
            print(f"[FORGOT PASSWORD EMAIL WARN] {exc}")

    return {
        "message": (
            "If an account exists for that email, a password reset link has been sent."
            if email_ready
            else "Email delivery is not configured on this server. Sign in and update your password directly or configure RESEND_API_KEY / SMTP."
        ),
        "email_configured": email_ready,
        "email_dispatched": dispatched,
    }


@router.post("/rest/v1/interviews/{interview_id}/send-invite")
async def send_candidate_invite_endpoint(
    interview_id: str,
    body: Optional[SendInviteEmailBody] = Body(default=None),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Email the candidate assessment link when an email provider is configured."""
    try:
        iv_uuid = uuid.UUID(interview_id)
    except ValueError:
        raise HTTPException(400, "Invalid interview UUID")

    res = await db.execute(select(Interview).where(Interview.id == iv_uuid))
    interview = res.scalar_one_or_none()
    if not interview:
        raise HTTPException(404, "Interview not found")
    if interview.user_id != current_user.id:
        raise HTTPException(403, "Forbidden")

    target_email = (
        str(body.candidate_email).strip().lower()
        if body and body.candidate_email
        else (interview.candidate_email or "").strip()
    )
    if not target_email:
        raise HTTPException(400, "Candidate email is required to send an invite email.")

    if body and body.candidate_email and interview.candidate_email != target_email:
        interview.candidate_email = target_email
        await db.commit()

    invite_link = f"{settings.primary_frontend_origin}/take-interview?token={interview.invite_token}"
    if not is_email_configured(settings):
        return {
            "sent": False,
            "invite_link": invite_link,
            "recipient": target_email,
            "detail": "Email provider not configured (set RESEND_API_KEY or SMTP credentials). Share the invite link manually.",
        }

    role_label = "Software Engineer" if interview.job_role == "From JD" else (interview.job_role or "Technical Role")
    candidate_label = interview.candidate_name or "Candidate"
    send_res = await send_email(
        to_email=target_email,
        subject=f"Your Ingenium Assessment Invitation — {role_label}",
        text_body=(
            f"Hi {candidate_label},\n\n"
            f"You have been invited to complete a technical assessment for {role_label}.\n"
            f"Duration: {interview.duration_minutes or 60} minutes\n\n"
            f"Start assessment: {invite_link}\n"
        ),
        html_body=(
            f"<p>Hi {candidate_label},</p>"
            f"<p>You have been invited to complete a technical assessment for <strong>{role_label}</strong>.</p>"
            f"<p>Estimated duration: <strong>{interview.duration_minutes or 60} minutes</strong>.</p>"
            f'<p><a href="{invite_link}">Begin Assessment</a></p>'
        ),
        cfg=settings,
    )

    return {
        "sent": bool(send_res.get("sent")),
        "provider": send_res.get("provider"),
        "detail": send_res.get("detail"),
        "invite_link": invite_link,
        "recipient": target_email,
    }
