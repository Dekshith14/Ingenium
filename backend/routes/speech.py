"""routes/speech.py - Server-side Speech-to-Text fallback via Groq Whisper."""
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, Header, HTTPException, UploadFile  # type: ignore
import httpx  # type: ignore
from sqlalchemy import select  # type: ignore
from sqlalchemy.ext.asyncio import AsyncSession  # type: ignore

from auth import get_optional_user  # type: ignore
from config import settings  # type: ignore
from database import get_db  # type: ignore
from models import Interview, User  # type: ignore

router = APIRouter(tags=["Speech"])

MAX_AUDIO_BYTES = 15 * 1024 * 1024  # 15 MB per single interview answer clip


@router.post("/functions/v1/stt")
async def speech_to_text_endpoint(
    audio: UploadFile = File(...),
    language: Optional[str] = Form("en"),
    current_user: Optional[User] = Depends(get_optional_user),
    x_invite_token: Optional[str] = Header(None, alias="x-invite-token"),
    db: AsyncSession = Depends(get_db),
):
    """Transcribe candidate voice audio using Groq Whisper API when SpeechRecognition is unavailable."""
    if not current_user:
        if not x_invite_token:
            raise HTTPException(401, "Authentication or invite token required")
        iv_res = await db.execute(
            select(Interview).where(Interview.invite_token == x_invite_token)
        )
        if not iv_res.scalar_one_or_none():
            raise HTTPException(403, "Invalid invite token")

    groq_key = (settings.GROQ_API_KEY or "").strip()
    if not groq_key:
        raise HTTPException(
            503,
            "Server-side speech transcription requires GROQ_API_KEY. Please type your response or use Chrome/Edge.",
        )

    raw_bytes = await audio.read()
    if not raw_bytes:
        raise HTTPException(400, "Empty audio payload")
    if len(raw_bytes) > MAX_AUDIO_BYTES:
        raise HTTPException(413, "Audio clip exceeds maximum 15 MB limit")

    filename = audio.filename or "answer.webm"
    content_type = (audio.content_type or "audio/webm").split(";")[0].strip() or "audio/webm"

    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            resp = await client.post(
                "https://api.groq.com/openai/v1/audio/transcriptions",
                headers={"Authorization": f"Bearer {groq_key}"},
                data={
                    "model": "whisper-large-v3-turbo",
                    "language": (language or "en")[:5],
                    "response_format": "json",
                },
                files={"file": (filename, raw_bytes, content_type)},
            )
    except httpx.TimeoutException:
        raise HTTPException(504, "Transcription provider timed out")

    if resp.status_code != 200:
        raise HTTPException(502, f"Transcription provider error ({resp.status_code})")

    payload = resp.json()
    return {
        "text": (payload.get("text") or "").strip(),
        "provider": "groq-whisper",
    }
