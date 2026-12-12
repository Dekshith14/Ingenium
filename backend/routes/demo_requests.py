"""routes/demo_requests.py - Persist & manage enterprise demo requests."""
import uuid
from typing import Any, Dict, List

from fastapi import APIRouter, Depends, HTTPException  # type: ignore
from sqlalchemy import select  # type: ignore
from sqlalchemy.ext.asyncio import AsyncSession  # type: ignore

from auth import get_current_user  # type: ignore
from config import settings  # type: ignore
from database import get_db  # type: ignore
from email_service import is_email_configured, send_email  # type: ignore
from models import (  # type: ignore
    DemoRequest,
    DemoRequestCreate,
    DemoRequestOut,
    DemoRequestStatusUpdate,
    User,
)

router = APIRouter(tags=["Demo Requests"])

_VALID_STATUSES = {"scheduled", "contacted", "completed", "archived"}


@router.post("/api/v1/demo-requests")
async def create_demo_request_endpoint(
    body: DemoRequestCreate,
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Persist an enterprise demo request from the landing modal."""
    record = DemoRequest(
        id=uuid.uuid4(),
        full_name=body.full_name.strip(),
        work_email=str(body.work_email).strip().lower(),
        company=body.company.strip(),
        team_size=(body.team_size or "20-50").strip(),
        notes=body.notes.strip() if body.notes else None,
        status="scheduled",
    )
    db.add(record)
    await db.commit()
    await db.refresh(record)

    notify_to = (settings.DEMO_NOTIFICATION_EMAIL or "").strip()
    if notify_to and is_email_configured(settings):
        try:
            await send_email(
                to_email=notify_to,
                subject=f"[Ingenium] New Demo Request from {record.company}",
                text_body=(
                    f"Name: {record.full_name}\n"
                    f"Email: {record.work_email}\n"
                    f"Company: {record.company}\n"
                    f"Team Size: {record.team_size}\n"
                    f"Notes: {record.notes or 'N/A'}\n"
                ),
                html_body=(
                    f"<h3>New Ingenium Enterprise Demo Request</h3>"
                    f"<p><strong>Name:</strong> {record.full_name}<br>"
                    f"<strong>Work Email:</strong> {record.work_email}<br>"
                    f"<strong>Company:</strong> {record.company}<br>"
                    f"<strong>Team Size:</strong> {record.team_size}</p>"
                    f"<p><strong>Notes:</strong> {record.notes or 'None'}</p>"
                ),
                cfg=settings,
            )
        except Exception as exc:
            print(f"[DEMO REQUEST EMAIL WARN] {exc}")

    return {
        "status": record.status,
        "request_id": str(record.id),
        "work_email": record.work_email,
        "company": record.company,
        "created_at": record.created_at.isoformat() if record.created_at else None,
        "message": "Demo request saved. Our onboarding team will reach out shortly.",
    }


@router.get("/api/v1/demo-requests", response_model=List[DemoRequestOut])
async def list_demo_requests_endpoint(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """List submitted enterprise demo requests (authenticated users only)."""
    _ = current_user
    res = await db.execute(
        select(DemoRequest).order_by(DemoRequest.created_at.desc()).limit(100)
    )
    return [DemoRequestOut.model_validate(item) for item in res.scalars().all()]


@router.patch("/api/v1/demo-requests/{request_id}", response_model=DemoRequestOut)
async def update_demo_request_status_endpoint(
    request_id: str,
    body: DemoRequestStatusUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Update status of a stored demo request."""
    _ = current_user
    clean_status = body.status.strip().lower()
    if clean_status not in _VALID_STATUSES:
        raise HTTPException(
            400, f"Invalid status '{body.status}'. Must be one of: {', '.join(sorted(_VALID_STATUSES))}"
        )
    try:
        req_uuid = uuid.UUID(request_id)
    except ValueError:
        raise HTTPException(400, "Invalid demo request UUID")

    res = await db.execute(select(DemoRequest).where(DemoRequest.id == req_uuid))
    record = res.scalar_one_or_none()
    if not record:
        raise HTTPException(404, "Demo request not found")

    record.status = clean_status
    await db.commit()
    await db.refresh(record)
    return DemoRequestOut.model_validate(record)
