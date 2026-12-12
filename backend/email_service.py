"""
email_service.py - Transactional email delivery via Resend or SMTP.
Fails gracefully and reports status when email credentials are not configured.
"""
import asyncio
from email.message import EmailMessage
import smtplib
from typing import Any, Dict

import httpx  # type: ignore

from config import Settings, settings


def is_email_configured(cfg: Settings = settings) -> bool:
    if cfg.RESEND_API_KEY and cfg.RESEND_API_KEY.strip():
        return True
    if cfg.SMTP_HOST and cfg.SMTP_HOST.strip() and cfg.EMAIL_FROM and cfg.EMAIL_FROM.strip():
        return True
    return False


def _send_smtp_sync(
    cfg: Settings,
    to_email: str,
    subject: str,
    html_body: str,
    text_body: str,
) -> None:
    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = cfg.EMAIL_FROM or cfg.SMTP_USER or "noreply@ingenium.local"
    msg["To"] = to_email
    msg.set_content(text_body)
    msg.add_alternative(html_body, subtype="html")

    with smtplib.SMTP(cfg.SMTP_HOST or "", cfg.SMTP_PORT, timeout=15) as server:
        server.ehlo()
        if cfg.SMTP_PORT in (587, 25):
            server.starttls()
            server.ehlo()
        if cfg.SMTP_USER and cfg.SMTP_PASSWORD:
            server.login(cfg.SMTP_USER, cfg.SMTP_PASSWORD)
        server.send_message(msg)


async def send_email(
    to_email: str,
    subject: str,
    html_body: str,
    text_body: str,
    cfg: Settings = settings,
) -> Dict[str, Any]:
    """Send a transactional email using Resend API or SMTP when configured."""
    resend_key = (cfg.RESEND_API_KEY or "").strip()
    sender = (cfg.EMAIL_FROM or cfg.SMTP_USER or "").strip()

    if resend_key:
        from_addr = sender or "Ingenium <onboarding@resend.dev>"
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.post(
                "https://api.resend.com/emails",
                headers={
                    "Authorization": f"Bearer {resend_key}",
                    "Content-Type": "application/json",
                },
                json={
                    "from": from_addr,
                    "to": [to_email],
                    "subject": subject,
                    "html": html_body,
                    "text": text_body,
                },
            )
        if resp.status_code in (200, 201):
            return {"sent": True, "provider": "resend", "detail": "Email sent via Resend."}
        return {
            "sent": False,
            "provider": "resend",
            "detail": f"Resend returned {resp.status_code}: {resp.text}",
        }

    if cfg.SMTP_HOST and cfg.SMTP_HOST.strip() and sender:
        await asyncio.to_thread(_send_smtp_sync, cfg, to_email, subject, html_body, text_body)
        return {"sent": True, "provider": "smtp", "detail": "Email sent via SMTP."}

    return {
        "sent": False,
        "provider": None,
        "detail": "Email provider not configured (set RESEND_API_KEY or SMTP_HOST/EMAIL_FROM).",
    }
