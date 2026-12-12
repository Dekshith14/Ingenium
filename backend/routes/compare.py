"""routes/compare.py - Side-by-side candidate comparison endpoint."""
import uuid
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query  # type: ignore
from sqlalchemy import select  # type: ignore
from sqlalchemy.ext.asyncio import AsyncSession  # type: ignore

from auth import get_current_user  # type: ignore
from database import get_db  # type: ignore
from models import (  # type: ignore
    CandidateSubmission,
    CodeSubmission,
    CodingResult,
    Interview,
    ProctoringSession,
    User,
)

router = APIRouter(tags=["Comparison"])


@router.get("/rest/v1/interviews/compare")
async def compare_interviews_endpoint(
    ids: str = Query(..., description="Comma-separated interview UUIDs (2-10)"),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Return aggregated scores, coding performance, evaluation debrief, and proctoring stats for selected candidates."""
    raw_ids = [item.strip() for item in ids.split(",") if item.strip()]
    if not raw_ids:
        raise HTTPException(400, "Provide at least one interview ID to compare.")
    if len(raw_ids) > 10:
        raise HTTPException(400, "You can compare at most 10 candidates at once.")

    parsed_uuids: List[uuid.UUID] = []
    seen = set()
    for raw in raw_ids:
        try:
            uid = uuid.UUID(raw)
        except ValueError:
            raise HTTPException(400, f"Invalid interview UUID: {raw}")
        if uid not in seen:
            seen.add(uid)
            parsed_uuids.append(uid)

    iv_res = await db.execute(
        select(Interview).where(
            Interview.id.in_(parsed_uuids),
            Interview.user_id == current_user.id,
        )
    )
    interviews = iv_res.scalars().all()
    if not interviews:
        raise HTTPException(404, "No accessible interviews found for the requested IDs.")

    interview_map = {str(iv.id): iv for iv in interviews}
    ordered_interviews = [interview_map[str(uid)] for uid in parsed_uuids if str(uid) in interview_map]

    # Batch load proctoring sessions
    owned_ids = [iv.id for iv in ordered_interviews]
    proc_res = await db.execute(
        select(ProctoringSession)
        .where(ProctoringSession.interview_id.in_(owned_ids))
        .order_by(ProctoringSession.started_at.desc())
    )
    proc_by_interview: Dict[str, ProctoringSession] = {}
    for ps in proc_res.scalars().all():
        key = str(ps.interview_id)
        if key not in proc_by_interview:
            proc_by_interview[key] = ps

    # Batch load coding results (latest CandidateSubmission per question + CodingResult)
    cand_sub_res = await db.execute(
        select(CandidateSubmission)
        .where(CandidateSubmission.interview_id.in_(owned_ids))
        .order_by(CandidateSubmission.submitted_at.desc())
    )
    latest_subs_by_iv: Dict[str, Dict[str, CandidateSubmission]] = {}
    sub_ids: List[uuid.UUID] = []
    for sub in cand_sub_res.scalars().all():
        iv_key = str(sub.interview_id)
        q_key = str(sub.question_id)
        per_iv = latest_subs_by_iv.setdefault(iv_key, {})
        if q_key not in per_iv:
            per_iv[q_key] = sub
            sub_ids.append(sub.id)

    coding_results_by_sub: Dict[str, CodingResult] = {}
    if sub_ids:
        cr_res = await db.execute(
            select(CodingResult).where(CodingResult.submission_id.in_(sub_ids))
        )
        for cr in cr_res.scalars().all():
            coding_results_by_sub[str(cr.submission_id)] = cr

    # Fallback CodeSubmission rows for interviews without CandidateSubmission
    code_sub_res = await db.execute(
        select(CodeSubmission).where(CodeSubmission.interview_id.in_(owned_ids))
    )
    legacy_code_by_iv: Dict[str, List[CodeSubmission]] = {}
    for cs in code_sub_res.scalars().all():
        legacy_code_by_iv.setdefault(str(cs.interview_id), []).append(cs)

    candidates: List[Dict[str, Any]] = []
    for iv in ordered_interviews:
        iv_key = str(iv.id)
        memory = iv.structured_memory if isinstance(iv.structured_memory, dict) else {}
        last_eval = memory.get("last_evaluation") if isinstance(memory.get("last_evaluation"), dict) else {}
        cutoff = memory.get("passing_score_cutoff")
        if cutoff is None:
            cutoff = 60

        ps = proc_by_interview.get(iv_key)
        warning_count = int(ps.warning_count) if ps and ps.warning_count is not None else 0
        proctoring_status = ps.status if ps else "not_started"

        latest_map = latest_subs_by_iv.get(iv_key, {})
        passed_cases = 0
        total_cases = 0
        coding_scores: List[int] = []
        if latest_map:
            for sub in latest_map.values():
                cr = coding_results_by_sub.get(str(sub.id))
                if cr:
                    passed_cases += int(cr.passed_cases or 0)
                    total_cases += int(cr.passed_cases or 0) + int(cr.failed_cases or 0)
                    coding_scores.append(int(cr.score or 0))
            challenges_submitted = len(latest_map)
        else:
            legacy_list = legacy_code_by_iv.get(iv_key, [])
            challenges_submitted = len(legacy_list)
            for cs in legacy_list:
                passed_cases += int(cs.passed_tests or 0)
                total_cases += int(cs.total_tests or 0)

        pass_rate: Optional[int] = (
            round((passed_cases / total_cases) * 100) if total_cases > 0 else None
        )
        avg_coding_score: Optional[int] = (
            round(sum(coding_scores) / len(coding_scores))
            if coding_scores
            else iv.coding_score
        )

        overall = iv.overall_score
        passed_cutoff = bool(overall is not None and overall >= int(cutoff))

        candidates.append(
            {
                "id": iv_key,
                "candidate_name": iv.candidate_name or "Unnamed Candidate",
                "candidate_email": iv.candidate_email,
                "job_role": (
                    "Software Engineer"
                    if iv.job_role == "From JD"
                    else (iv.job_role or "Software Engineer")
                ),
                "status": iv.status,
                "current_round": iv.current_round,
                "overall_score": overall,
                "technical_score": iv.technical_score,
                "coding_score": iv.coding_score,
                "behavioral_score": iv.behavioral_score,
                "ai_recommendation": iv.ai_recommendation,
                "duration_seconds": iv.duration_seconds or 0,
                "passing_score_cutoff": int(cutoff),
                "passed_cutoff": passed_cutoff,
                "categories": last_eval.get("categories") or {},
                "strengths": (last_eval.get("strengths") or [])[:3],
                "weaknesses": (last_eval.get("weaknesses") or [])[:3],
                "summary": last_eval.get("summary") or "",
                "proctoring": {
                    "warning_count": warning_count,
                    "max_warnings": int(ps.max_warnings) if ps and ps.max_warnings else 3,
                    "status": proctoring_status,
                },
                "coding": {
                    "challenges_submitted": challenges_submitted,
                    "passed_test_cases": passed_cases,
                    "total_test_cases": total_cases,
                    "pass_rate": pass_rate,
                    "avg_score": avg_coding_score,
                },
                "created_at": iv.created_at.isoformat() if iv.created_at else None,
            }
        )

    def _best_id(key: str) -> Optional[str]:
        scored = [c for c in candidates if isinstance(c.get(key), (int, float))]
        if not scored:
            return None
        return max(scored, key=lambda c: float(c[key]))["id"]

    overall_scores = [c["overall_score"] for c in candidates if isinstance(c.get("overall_score"), (int, float))]
    lowest_warnings_id = (
        min(candidates, key=lambda c: c["proctoring"]["warning_count"])["id"]
        if candidates
        else None
    )

    return {
        "count": len(candidates),
        "candidates": candidates,
        "cohort_summary": {
            "average_overall_score": round(sum(overall_scores) / len(overall_scores)) if overall_scores else None,
            "highest_overall_id": _best_id("overall_score"),
            "highest_technical_id": _best_id("technical_score"),
            "highest_coding_id": _best_id("coding_score"),
            "lowest_warnings_id": lowest_warnings_id,
        },
    }
