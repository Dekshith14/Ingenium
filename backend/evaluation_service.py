"""
evaluation_service.py — Structured Evaluation Pipeline for IntelliHire.

Pipeline stages:
  1. HARD VALIDATION   → reject empty / junk answers (score=0, no LLM call)
  2. SIMILARITY CHECK  → cosine similarity vs ideal answer (score=0 if < 0.30)
  3. STRICT LLM EVAL   → rubric-based scoring at temperature=0.1
  4. BACKEND AGGREGATE  → weighted formula, LLM never decides final score
"""

import json
import math
import re
from typing import Any, Dict, List, Optional

from llm_service import _chat, _extract_json

# ─────────────────────────────────────────────────────────────────────────────
# 1. HARD VALIDATION LAYER
# ─────────────────────────────────────────────────────────────────────────────

REJECT_PHRASES = [
    "i don't know",
    "i dont know",
    "no idea",
    "not sure",
    "i have no idea",
    "no answer",
    "n/a",
    "na",
    "none",
    "idk",
    "pass",
    "skip",
    "can't answer",
    "cant answer",
    "i don't understand",
    "dont understand",
    "no comment",
    "nothing",
]

MIN_WORD_COUNT = 10  # Answers shorter than this are auto-rejected


def validate_answer(answer: Optional[str]) -> Dict[str, Any]:
    """
    Returns {"valid": True} or {"valid": False, "reason": "...", "score": 0}.
    If invalid, the pipeline short-circuits without calling the LLM.
    """
    if not answer or not answer.strip():
        return {"valid": False, "reason": "Empty answer", "score": 0, "feedback": "No answer was provided."}

    cleaned = answer.strip().lower()

    # Check reject phrases
    for phrase in REJECT_PHRASES:
        if cleaned == phrase or cleaned.rstrip(".!? ") == phrase:
            return {
                "valid": False,
                "reason": f"Rejected phrase: '{answer.strip()}'",
                "score": 0,
                "feedback": "Answer was a non-substantive response (e.g., 'I don't know').",
            }

    # Check word count
    word_count = len(cleaned.split())
    if word_count < MIN_WORD_COUNT:
        return {
            "valid": False,
            "reason": f"Too short ({word_count} words, minimum {MIN_WORD_COUNT})",
            "score": 0,
            "feedback": f"Answer is too short ({word_count} words). Minimum {MIN_WORD_COUNT} words required for evaluation.",
        }

    return {"valid": True}


# ─────────────────────────────────────────────────────────────────────────────
# 2. SIMILARITY CHECK (lightweight TF-IDF cosine, no external libraries)
# ─────────────────────────────────────────────────────────────────────────────

SIMILARITY_THRESHOLD = 0.30


def _tokenize(text: str) -> List[str]:
    """Simple whitespace + punctuation tokenizer, lowercased."""
    if not text:
        return []
    return re.findall(r"[a-z0-9]+", text.lower())


def _term_freq(tokens: List[str]) -> Dict[str, float]:
    freq: Dict[str, float] = {}
    for t in tokens:
        freq[t] = freq.get(t, 0) + 1
    total = len(tokens) or 1
    return {k: v / total for k, v in freq.items()}


def cosine_similarity(text_a: str, text_b: str) -> float:
    """
    Compute cosine similarity between two texts using TF vectors.
    No external embedding model required — pure Python.
    Returns float in [0, 1].
    """
    tf_a = _term_freq(_tokenize(text_a))
    tf_b = _term_freq(_tokenize(text_b))

    # All unique terms
    all_terms = set(tf_a) | set(tf_b)
    if not all_terms:
        return 0.0

    dot = sum(tf_a.get(t, 0) * tf_b.get(t, 0) for t in all_terms)
    mag_a = math.sqrt(sum(v ** 2 for v in tf_a.values()))
    mag_b = math.sqrt(sum(v ** 2 for v in tf_b.values()))

    if mag_a == 0 or mag_b == 0:
        return 0.0

    return dot / (mag_a * mag_b)


def check_similarity(candidate_answer: str, ideal_answer: Optional[str]) -> Dict[str, Any]:
    """
    Compare candidate answer against the ideal answer.
    Returns {"pass": True, "similarity": float} or {"pass": False, ...}
    """
    if not ideal_answer or not ideal_answer.strip():
        # No ideal answer stored → skip this check
        return {"pass": True, "similarity": None, "reason": "No ideal answer to compare."}

    sim = cosine_similarity(candidate_answer, ideal_answer)
    sim_rounded = round(sim, 4)

    if sim < SIMILARITY_THRESHOLD:
        return {
            "pass": False,
            "similarity": sim_rounded,
            "score": 0,
            "feedback": (
                f"Answer is too far from expected content (similarity={sim_rounded:.0%}). "
                f"The answer may be off-topic or incomplete."
            ),
        }

    return {"pass": True, "similarity": sim_rounded}


# ─────────────────────────────────────────────────────────────────────────────
# 3. STRICT LLM EVALUATION (per-question, rubric-based)
# ─────────────────────────────────────────────────────────────────────────────

async def evaluate_single_question(
    question_text: str,
    question_type: str,
    difficulty: str,
    candidate_answer: str,
    ideal_answer: Optional[str],
    rubric: Optional[Dict[str, Any]],
    job_role: str,
) -> Dict[str, Any]:
    """
    Evaluate ONE question-answer pair with strict rubric scoring.
    Temperature = 0.1 for maximum consistency.
    Returns: {"score": 0-100, "feedback": str, "rubric_breakdown": {...}}
    """
    rubric_instruction = ""
    if rubric and isinstance(rubric, dict):
        rubric_instruction = (
            "\n\nSCORING RUBRIC (you MUST follow this exactly):\n"
            + json.dumps(rubric, indent=2)
        )

    ideal_instruction = ""
    if ideal_answer and ideal_answer.strip():
        ideal_instruction = f"\n\nIDEAL ANSWER (use as reference, do NOT copy):\n{ideal_answer}"

    messages = [
        {
            "role": "system",
            "content": (
                "You are a strict, objective technical evaluator.\n"
                "You MUST evaluate the candidate answer against the rubric and ideal answer.\n"
                "Be harsh but fair — do NOT inflate scores.\n"
                "A perfect answer = 90-100. A good answer = 70-89. Average = 50-69. Poor = 20-49. Terrible/wrong = 0-19.\n\n"
                "Return ONLY valid JSON:\n"
                "{\n"
                '  "score": <0-100>,\n'
                '  "feedback": "<2-3 sentence feedback>",\n'
                '  "rubric_breakdown": {\n'
                '    "correctness": <0-100>,\n'
                '    "completeness": <0-100>,\n'
                '    "clarity": <0-100>,\n'
                '    "depth": <0-100>\n'
                "  }\n"
                "}"
            ),
        },
        {
            "role": "user",
            "content": (
                f"Job Role: {job_role}\n"
                f"Question Type: {question_type}\n"
                f"Difficulty: {difficulty}\n"
                f"Question: {question_text}\n\n"
                f"Candidate Answer:\n{candidate_answer}"
                f"{ideal_instruction}"
                f"{rubric_instruction}"
            ),
        },
    ]

    raw = await _chat(messages, temperature=0.1)
    parsed = _extract_json(raw)

    if not parsed:
        # Fallback: if LLM fails to return JSON, give a mid-low score
        return {
            "score": 30,
            "feedback": "Evaluation failed to parse. Assigned default score.",
            "rubric_breakdown": {
                "correctness": 30,
                "completeness": 30,
                "clarity": 30,
                "depth": 30,
            },
        }

    # Clamp score to 0-100
    parsed["score"] = max(0, min(100, int(parsed.get("score", 0))))

    return parsed


# ─────────────────────────────────────────────────────────────────────────────
# 4. FULL PIPELINE — evaluates ALL questions for an interview
# ─────────────────────────────────────────────────────────────────────────────

# Weights for final score aggregation
CATEGORY_WEIGHTS = {
    "technical":  0.40,
    "coding":     0.35,
    "behavioral": 0.25,
}


async def evaluate_all_answers(
    job_role: str,
    candidate_name: str,
    questions: List[Dict[str, Any]],
    code_info: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    """
    Full evaluation pipeline:
      1. Validate each answer
      2. Similarity check against ideal answer
      3. LLM rubric evaluation (only if #1 and #2 pass)
      4. Backend aggregation (weighted formula)

    Returns the same shape the frontend expects:
      {per_question, technical_score, coding_score, behavioral_score,
       overall_score, recommendation, summary}
    """
    per_question_results: List[Dict[str, Any]] = []

    # Buckets for category score aggregation
    category_scores: Dict[str, List[int]] = {
        "technical": [],
        "coding": [],
        "behavioral": [],
    }

    for idx, q in enumerate(questions):
        q_text   = q.get("question_text", "")
        q_type   = q.get("question_type", "technical")
        q_diff   = q.get("difficulty", "medium")
        answer   = q.get("candidate_answer")
        ideal    = q.get("ideal_answer")
        rubric   = q.get("rubric")

        print(f"  ├─ Q{idx+1} [{q_type}/{q_diff}]: evaluating...")

        # ── Stage 1: Hard Validation ──
        validation = validate_answer(answer)
        if not validation["valid"]:
            print(f"  │  └─ REJECTED: {validation['reason']}")
            per_question_results.append({
                "question_index": idx,
                "score": 0,
                "feedback": validation["feedback"],
                "stage_failed": "validation",
                "rubric_breakdown": None,
                "similarity": None,
            })
            category_scores[q_type].append(0)
            continue

        # ── Stage 2: Similarity Check ──
        sim_result = check_similarity(answer, ideal)
        if not sim_result["pass"]:
            print(f"  │  └─ LOW SIMILARITY: {sim_result['similarity']}")
            per_question_results.append({
                "question_index": idx,
                "score": 0,
                "feedback": sim_result["feedback"],
                "stage_failed": "similarity",
                "rubric_breakdown": None,
                "similarity": sim_result["similarity"],
            })
            category_scores[q_type].append(0)
            continue

        # ── Stage 3: Strict LLM Evaluation ──
        llm_result = await evaluate_single_question(
            question_text=q_text,
            question_type=q_type,
            difficulty=q_diff,
            candidate_answer=answer,
            ideal_answer=ideal,
            rubric=rubric,
            job_role=job_role,
        )

        final_score = llm_result["score"]

        # Penalize coding questions if code tests failed
        if q_type == "coding" and code_info:
            total_passed = sum(c.get("passed_tests", 0) for c in code_info)
            total_tests  = sum(c.get("total_tests",  0) for c in code_info)
            if total_tests > 0:
                test_pass_rate = total_passed / total_tests
                # Blend LLM score (40%) with test pass rate (60%)
                code_test_score = int(test_pass_rate * 100)
                final_score = int(final_score * 0.4 + code_test_score * 0.6)

        final_score = max(0, min(100, final_score))

        print(f"  │  └─ Score: {final_score}/100 (similarity={sim_result.get('similarity')})")

        per_question_results.append({
            "question_index": idx,
            "score": final_score,
            "feedback": llm_result.get("feedback", ""),
            "stage_failed": None,
            "rubric_breakdown": llm_result.get("rubric_breakdown"),
            "similarity": sim_result.get("similarity"),
        })
        category_scores[q_type].append(final_score)

    # ── Stage 4: Backend Aggregation ──
    print("  └─ Aggregating final scores...")

    tech_avg  = _safe_avg(category_scores["technical"])
    code_avg  = _safe_avg(category_scores["coding"])
    behav_avg = _safe_avg(category_scores["behavioral"])

    # Weighted overall score
    weighted_parts = []
    if tech_avg is not None:
        weighted_parts.append(("technical", tech_avg))
    if code_avg is not None:
        weighted_parts.append(("coding", code_avg))
    if behav_avg is not None:
        weighted_parts.append(("behavioral", behav_avg))

    if weighted_parts:
        total_weight = sum(CATEGORY_WEIGHTS[cat] for cat, _ in weighted_parts)
        overall_score = round(
            sum(CATEGORY_WEIGHTS[cat] * score for cat, score in weighted_parts) / total_weight
        )
    else:
        overall_score = 0

    # Recommendation based on overall score
    if overall_score >= 80:
        recommendation = "strongly_recommend"
    elif overall_score >= 60:
        recommendation = "recommend"
    elif overall_score >= 40:
        recommendation = "maybe"
    else:
        recommendation = "not_recommend"

    # Generate a short summary
    summary = _build_summary(candidate_name, overall_score, tech_avg, code_avg, behav_avg, recommendation)

    return {
        "per_question":     per_question_results,
        "technical_score":  tech_avg or 0,
        "coding_score":     code_avg or 0,
        "behavioral_score": behav_avg or 0,
        "overall_score":    overall_score,
        "recommendation":   recommendation,
        "summary":          summary,
    }


# ─────────────────────────────────────────────────────────────────────────────
# 5. GENERATE IDEAL ANSWERS + RUBRICS (called during question generation)
# ─────────────────────────────────────────────────────────────────────────────

async def generate_ideal_answer_and_rubric(
    question_text: str,
    question_type: str,
    difficulty: str,
    jd_text: str,
) -> Dict[str, Any]:
    """
    Given a question, generate:
      - ideal_answer: the "gold standard" answer key
      - rubric: scoring criteria JSON

    Called once when questions are generated (not during evaluation).
    """
    messages = [
        {
            "role": "system",
            "content": (
                "You are a senior technical interviewer creating an answer key.\n"
                "Generate an ideal answer and a scoring rubric for the given question.\n\n"
                "Return ONLY valid JSON:\n"
                "{\n"
                '  "ideal_answer": "<the complete ideal answer, 50-150 words>",\n'
                '  "rubric": {\n'
                '    "key_points": ["point1", "point2", "point3"],\n'
                '    "correctness_weight": 40,\n'
                '    "completeness_weight": 25,\n'
                '    "clarity_weight": 15,\n'
                '    "depth_weight": 20\n'
                "  }\n"
                "}"
            ),
        },
        {
            "role": "user",
            "content": (
                f"Question Type: {question_type}\n"
                f"Difficulty: {difficulty}\n"
                f"Question: {question_text}\n\n"
                f"Job Description Context:\n{jd_text[:2000]}"
            ),
        },
    ]

    raw = await _chat(messages, temperature=0.3)
    parsed = _extract_json(raw)

    if not parsed:
        return {
            "ideal_answer": "",
            "rubric": {
                "key_points": [],
                "correctness_weight": 40,
                "completeness_weight": 25,
                "clarity_weight": 15,
                "depth_weight": 20,
            },
        }

    return {
        "ideal_answer": parsed.get("ideal_answer", ""),
        "rubric": parsed.get("rubric", {}),
    }


# ─────────────────────────────────────────────────────────────────────────────
# Helpers
# ─────────────────────────────────────────────────────────────────────────────

def _safe_avg(scores: List[int]) -> Optional[int]:
    """Average of a list of ints, or None if empty."""
    if not scores:
        return None
    return round(sum(scores) / len(scores))


def _build_summary(
    candidate_name: str,
    overall: int,
    tech: Optional[int],
    code: Optional[int],
    behav: Optional[int],
    recommendation: str,
) -> str:
    """Build a deterministic 2-3 sentence summary — no LLM needed."""
    rec_labels = {
        "strongly_recommend": "Strongly Recommended",
        "recommend": "Recommended",
        "maybe": "Borderline",
        "not_recommend": "Not Recommended",
    }
    parts = []
    if tech is not None:
        parts.append(f"Technical: {tech}/100")
    if code is not None:
        parts.append(f"Coding: {code}/100")
    if behav is not None:
        parts.append(f"Behavioral: {behav}/100")

    score_line = ", ".join(parts) if parts else "No scores available"
    rec_label = rec_labels.get(recommendation, recommendation)

    return (
        f"{candidate_name} scored {overall}/100 overall. "
        f"Breakdown — {score_line}. "
        f"Verdict: {rec_label}."
    )
