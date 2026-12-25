"""routes/team.py - Portal team member management & invite-only onboarding."""
import uuid
from typing import Any, Dict, List

from fastapi import APIRouter, Depends, HTTPException  # type: ignore
from sqlalchemy import select  # type: ignore
from sqlalchemy.ext.asyncio import AsyncSession  # type: ignore

from auth import (  # type: ignore
    create_access_token,
    create_team_invite_token,
    decode_token,
    get_current_user,
    hash_password,
)
from config import settings  # type: ignore
from database import get_db  # type: ignore
from email_service import is_email_configured, send_email  # type: ignore
from models import (  # type: ignore
    Profile,
    TeamMemberAcceptInvite,
    TeamMemberDirectCreate,
    TeamMemberInviteCreate,
    TeamMemberOut,
    TokenResponse,
    User,
)

router = APIRouter(tags=["Portal Team"])

_VALID_TEAM_ROLES = {"recruiter", "hiring_manager", "admin"}


def _normalize_role(role: str) -> str:
    clean = (role or "recruiter").strip().lower()
    if clean not in _VALID_TEAM_ROLES:
        raise HTTPException(
            400,
            f"Invalid role '{role}'. Allowed roles: {', '.join(sorted(_VALID_TEAM_ROLES))}",
        )
    return clean


@router.get("/api/v1/team/members", response_model=List[TeamMemberOut])
async def list_team_members_endpoint(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """List all users/members authorized in the recruiter portal."""
    _ = current_user
    res = await db.execute(select(User).order_by(User.created_at.asc()))
    users = res.scalars().all()

    prof_res = await db.execute(select(Profile))
    profiles_by_uid = {str(p.user_id): p for p in prof_res.scalars().all()}

    out: List[TeamMemberOut] = []
    for u in users:
        prof = profiles_by_uid.get(str(u.id))
        out.append(
            TeamMemberOut(
                id=str(u.id),
                email=u.email,
                full_name=u.full_name or (prof.full_name if prof else None),
                role=prof.role if prof and prof.role else "recruiter",
                created_at=u.created_at.isoformat() if u.created_at else None,
            )
        )
    return out


@router.post("/api/v1/team/members")
async def add_team_member_directly_endpoint(
    body: TeamMemberDirectCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Add a new team member directly from the portal with an initial password."""
    email = str(body.email).strip().lower()
    role = _normalize_role(body.role)

    existing = await db.execute(select(User).where(User.email == email))
    if existing.scalar_one_or_none():
        raise HTTPException(400, "A portal user with this email already exists")

    user = User(
        email=email,
        password_hash=hash_password(body.password),
        full_name=body.full_name.strip(),
    )
    db.add(user)
    await db.flush()

    profile = Profile(
        user_id=user.id,
        full_name=body.full_name.strip(),
        role=role,
    )
    db.add(profile)
    await db.commit()
    await db.refresh(user)

    email_dispatched = False
    if body.send_email and is_email_configured(settings):
        login_url = f"{settings.primary_frontend_origin}/auth"
        try:
            res = await send_email(
                to_email=email,
                subject="You have been added to Ingenium",
                text_body=(
                    f"Hi {user.full_name},\n\n"
                    f"{current_user.full_name or current_user.email} added you to the Ingenium portal as {role}.\n"
                    f"Sign in at: {login_url}\n"
                    f"Email: {email}\n"
                ),
                html_body=(
                    f"<p>Hi {user.full_name},</p>"
                    f"<p><strong>{current_user.full_name or current_user.email}</strong> added you to the Ingenium portal as <strong>{role}</strong>.</p>"
                    f'<p><a href="{login_url}">Sign in to Ingenium</a></p>'
                ),
                cfg=settings,
            )
            email_dispatched = bool(res.get("sent"))
        except Exception as exc:
            print(f"[TEAM ADD EMAIL WARN] {exc}")

    return {
        "member": TeamMemberOut(
            id=str(user.id),
            email=user.email,
            full_name=user.full_name,
            role=role,
            created_at=user.created_at.isoformat() if user.created_at else None,
        ).model_dump(),
        "email_dispatched": email_dispatched,
        "message": f"{user.full_name} added to the portal as {role}.",
    }


@router.post("/api/v1/team/invite")
async def invite_team_member_endpoint(
    body: TeamMemberInviteCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Generate a signed 72-hour portal invitation link and optionally email it."""
    email = str(body.email).strip().lower()
    role = _normalize_role(body.role)

    existing = await db.execute(select(User).where(User.email == email))
    if existing.scalar_one_or_none():
        raise HTTPException(400, "A portal user with this email already exists")

    invite_token = create_team_invite_token(
        email=email,
        full_name=body.full_name,
        role=role,
        invited_by=current_user.email,
        expires_hours=72,
    )
    invite_link = (
        f"{settings.primary_frontend_origin}/auth"
        f"?mode=accept-invite&token={invite_token}&email={email}"
    )

    email_ready = is_email_configured(settings)
    email_dispatched = False
    if body.send_email and email_ready:
        inviter = current_user.full_name or current_user.email
        try:
            send_res = await send_email(
                to_email=email,
                subject="You are invited to Ingenium",
                text_body=(
                    f"Hi {body.full_name or 'there'},\n\n"
                    f"{inviter} invited you to join the Ingenium hiring portal ({role}).\n"
                    f"Accept your invitation within 72 hours:\n{invite_link}\n"
                ),
                html_body=(
                    f"<p>Hi {body.full_name or 'there'},</p>"
                    f"<p><strong>{inviter}</strong> invited you to join the Ingenium hiring portal as <strong>{role}</strong>.</p>"
                    f'<p><a href="{invite_link}">Accept Invitation &amp; Set Password</a></p>'
                ),
                cfg=settings,
            )
            email_dispatched = bool(send_res.get("sent"))
        except Exception as exc:
            print(f"[TEAM INVITE EMAIL WARN] {exc}")

    return {
        "email": email,
        "role": role,
        "invite_link": invite_link,
        "email_configured": email_ready,
        "email_dispatched": email_dispatched,
        "message": (
            f"Invitation emailed to {email}."
            if email_dispatched
            else "Invitation link generated. Copy and share it with your teammate."
        ),
    }


@router.post("/auth/v1/accept-invite", response_model=TokenResponse)
async def accept_team_invite_endpoint(
    body: TeamMemberAcceptInvite,
    db: AsyncSession = Depends(get_db),
):
    """Complete onboarding from a signed team invitation link."""
    payload = decode_token(body.invite_token)
    if payload.get("purpose") != "team_invite":
        raise HTTPException(403, "Invalid team invitation token")

    email = (payload.get("email") or payload.get("sub") or "").strip().lower()
    if not email:
        raise HTTPException(400, "Invitation token missing email")

    existing = await db.execute(select(User).where(User.email == email))
    if existing.scalar_one_or_none():
        raise HTTPException(400, "Account already activated. Please sign in.")

    role = payload.get("role") or "recruiter"
    if role not in _VALID_TEAM_ROLES:
        role = "recruiter"

    user = User(
        email=email,
        password_hash=hash_password(body.password),
        full_name=body.full_name.strip(),
    )
    db.add(user)
    await db.flush()

    profile = Profile(
        user_id=user.id,
        full_name=body.full_name.strip(),
        role=role,
    )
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


@router.delete("/api/v1/team/members/{member_id}")
async def remove_team_member_endpoint(
    member_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Remove a team member from the portal (cannot remove yourself)."""
    try:
        target_uuid = uuid.UUID(member_id)
    except ValueError:
        raise HTTPException(400, "Invalid member UUID")

    if str(target_uuid) == str(current_user.id):
        raise HTTPException(400, "You cannot remove your own active account")

    res = await db.execute(select(User).where(User.id == target_uuid))
    target = res.scalar_one_or_none()
    if not target:
        raise HTTPException(404, "Team member not found")

    await db.delete(target)
    await db.commit()
    return {"status": "removed", "id": str(target_uuid)}
