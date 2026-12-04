"""
adaptive_engine.py — Adaptive Interview Engine for InterviewAI / IntelliHire.

Dynamically drives the interview by:
1. Extracting required skills & competencies from the Job Description (JD)
2. Generating calibrated initial questions
3. Analyzing candidate answers in real-time (quality, strengths, weaknesses, missing concepts)
4. Dynamically adjusting difficulty (Levels 1-5: Easy, Medium, Hard)
5. Generating context-aware follow-up questions referencing previous candidate statements
6. Dynamically selecting/generating the next question avoiding repetition and targeting uncovered skills
7. Maintaining a complete, transparent interview state/context object with question history and selection rationale
"""

import json
import re
import uuid
from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

from llm_service import _chat, _extract_json


# ─────────────────────────────────────────────────────────────────────────────
# 1. Text Sanitization (Windows & Console Safe)
# ─────────────────────────────────────────────────────────────────────────────

def sanitize_text(text: Optional[str]) -> str:
    """Replaces Unicode punctuation and special spaces that break cp1252 / Windows console."""
    if not text:
        return ""
    replacements = {
        "\u2011": "-",  # non-breaking hyphen
        "\u2012": "-",  # figure dash
        "\u2013": "-",  # en dash
        "\u2014": "--", # em dash
        "\u2018": "'",  # left single quote
        "\u2019": "'",  # right single quote
        "\u201c": '"',  # left double quote
        "\u201d": '"',  # right double quote
        "\u2026": "...",# ellipsis
        "\u00a0": " ",  # non-breaking space
        "\u202f": " ",  # narrow no-break space
        "\u2009": " ",  # thin space
        "\u200a": " ",  # hair space
        "\u200b": "",   # zero-width space
    }
    cleaned = text
    for char, rep in replacements.items():
        cleaned = cleaned.replace(char, rep)
    # Ensure it's safe for ASCII/cp1252 print while keeping standard printable characters
    return cleaned.strip()


# ─────────────────────────────────────────────────────────────────────────────
# 2. State & Data Structures
# ─────────────────────────────────────────────────────────────────────────────

DIFFICULTY_MAP = {
    1: "easy",
    2: "easy",
    3: "medium",
    4: "hard",
    5: "hard",
}

DEFAULT_TECHNICAL_SKILLS = [
    "Core Language & Data Structures",
    "System Architecture & API Design",
    "Database Modeling & Optimization",
    "Concurrency & Asynchronous Processing",
    "Scalability & Performance Optimization",
    "Error Handling & Security Practices",
]

DEFAULT_BEHAVIORAL_SKILLS = [
    "Conflict Resolution & Team Collaboration",
    "Project Ownership & Delivering Under Pressure",
    "Handling Ambiguity & Technical Failure",
    "Cross-functional Communication & Stakeholder Management",
    "Continuous Learning & Mentorship",
]


@dataclass
class QuestionHistoryItem:
    question_id: Optional[str]
    question_text: str
    topic: str
    difficulty: str
    difficulty_level: int
    candidate_answers: List[str] = field(default_factory=list)
    quality: str = "medium"  # good | weak | incorrect
    detected_strengths: List[str] = field(default_factory=list)
    detected_weaknesses: List[str] = field(default_factory=list)
    missing_concepts: List[str] = field(default_factory=list)
    selection_reason: str = ""
    difficulty_adjustment: str = ""
    timestamp: str = field(default_factory=lambda: datetime.now(timezone.utc).isoformat())

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)

    @classmethod
    def from_dict(cls, data: Dict[str, Any]) -> "QuestionHistoryItem":
        return cls(
            question_id=data.get("question_id"),
            question_text=sanitize_text(data.get("question_text", "")),
            topic=sanitize_text(data.get("topic", "General")),
            difficulty=data.get("difficulty", "medium"),
            difficulty_level=int(data.get("difficulty_level", 3)),
            candidate_answers=[sanitize_text(a) for a in data.get("candidate_answers", [])],
            quality=data.get("quality", "medium"),
            detected_strengths=[sanitize_text(s) for s in data.get("detected_strengths", [])],
            detected_weaknesses=[sanitize_text(w) for w in data.get("detected_weaknesses", [])],
            missing_concepts=[sanitize_text(m) for m in data.get("missing_concepts", [])],
            selection_reason=sanitize_text(data.get("selection_reason", "")),
            difficulty_adjustment=sanitize_text(data.get("difficulty_adjustment", "")),
            timestamp=data.get("timestamp", datetime.now(timezone.utc).isoformat()),
        )


@dataclass
class AdaptiveInterviewState:
    interview_id: str
    round: str = "technical"
    job_role: str = "Software Engineer"
    current_difficulty: str = "medium"
    difficulty_level: int = 3  # 1 to 5
    consecutive_good: int = 0
    consecutive_weak: int = 0
    current_question_index: int = 0
    total_target_questions: int = 5
    follow_up_count: int = 0
    max_follow_ups: int = 1  # Configurable by recruiter, defaults to 1
    active_question: Optional[Dict[str, Any]] = None
    current_q_answers: List[str] = field(default_factory=list)
    history: List[Dict[str, Any]] = field(default_factory=list)
    cumulative_strengths: List[str] = field(default_factory=list)
    cumulative_weaknesses: List[str] = field(default_factory=list)
    covered_topics: List[str] = field(default_factory=list)
    jd_required_skills: List[str] = field(default_factory=list)
    uncovered_skills: List[str] = field(default_factory=list)
    current_focus_skill: str = "General"
    next_question_rationale: str = ""
    last_analysis: Dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)

    @classmethod
    def from_dict(cls, data: Dict[str, Any]) -> "AdaptiveInterviewState":
        max_fu = data.get("max_follow_ups")
        if max_fu is None:
            max_fu = 1
        else:
            try:
                max_fu = max(0, min(5, int(max_fu)))
            except Exception:
                max_fu = 1

        return cls(
            interview_id=str(data.get("interview_id", "")),
            round=data.get("round", "technical"),
            job_role=sanitize_text(data.get("job_role", "Software Engineer")),
            current_difficulty=data.get("current_difficulty", "medium"),
            difficulty_level=int(data.get("difficulty_level", 3)),
            consecutive_good=int(data.get("consecutive_good", 0)),
            consecutive_weak=int(data.get("consecutive_weak", 0)),
            current_question_index=int(data.get("current_question_index", 0)),
            total_target_questions=int(data.get("total_target_questions", 5)),
            follow_up_count=int(data.get("follow_up_count", 0)),
            max_follow_ups=max_fu,
            active_question=data.get("active_question"),
            current_q_answers=data.get("current_q_answers", []),
            history=data.get("history", []),
            cumulative_strengths=[sanitize_text(s) for s in data.get("cumulative_strengths", [])],
            cumulative_weaknesses=[sanitize_text(w) for w in data.get("cumulative_weaknesses", [])],
            covered_topics=[sanitize_text(t) for t in data.get("covered_topics", [])],
            jd_required_skills=[sanitize_text(s) for s in data.get("jd_required_skills", [])],
            uncovered_skills=[sanitize_text(s) for s in data.get("uncovered_skills", [])],
            current_focus_skill=sanitize_text(data.get("current_focus_skill", "General")),
            next_question_rationale=sanitize_text(data.get("next_question_rationale", "")),
            last_analysis=data.get("last_analysis", {}),
        )


# ─────────────────────────────────────────────────────────────────────────────
# 3. Skill Extraction from Job Description
# ─────────────────────────────────────────────────────────────────────────────

async def extract_required_skills(
    jd_text: Optional[str],
    job_role: str,
    round_type: str,
) -> List[str]:
    """
    Extracts 4-6 required skills / core competencies from the JD.
    Falls back to curated domain standards if JD is missing or short.
    """
    clean_jd = (jd_text or "").strip()
    default_skills = (
        DEFAULT_TECHNICAL_SKILLS if round_type == "technical" else DEFAULT_BEHAVIORAL_SKILLS
    )

    if len(clean_jd) < 50:
        return list(default_skills)

    prompt = (
        f"You are a principal talent architect. Analyze this Job Description for the role: '{job_role}'.\n"
        f"Round type: '{round_type}'.\n\n"
        f"Extract exactly 5 key competencies/skills that an interviewer MUST evaluate in a {round_type} interview.\n"
        f"Respond ONLY with a JSON object:\n"
        f'{{"skills": ["Skill 1", "Skill 2", "Skill 3", "Skill 4", "Skill 5"]}}\n\n'
        f"JD:\n{clean_jd[:2500]}"
    )

    try:
        raw = await _chat([{"role": "user", "content": prompt}], temperature=0.2)
        parsed = _extract_json(raw)
        if parsed and isinstance(parsed.get("skills"), list) and len(parsed["skills"]) >= 3:
            return [sanitize_text(s) for s in parsed["skills"][:6] if str(s).strip()]
    except Exception as e:
        print(f"[AdaptiveEngine] Skill extraction failed: {e}. Using defaults.")

    return list(default_skills)


# ─────────────────────────────────────────────────────────────────────────────
# 4. Answer Analyzer & Evaluator
# ─────────────────────────────────────────────────────────────────────────────

async def analyze_candidate_answer(
    state: AdaptiveInterviewState,
    question_text: str,
    answer: str,
    round_type: str,
    jd_text: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Analyzes candidate's response for depth, correctness, strengths, weaknesses, and STAR mastery.
    """
    if not answer or not answer.strip():
        return {
            "quality": "weak",
            "strengths": [],
            "weaknesses": ["No substantive response provided."],
            "missing_concepts": ["Foundational answer"],
            "score_estimate": 10,
            "needs_follow_up": False,
            "follow_up_focus": "",
            "reason": "Candidate provided no answer or skipped.",
        }

    is_tech = round_type == "technical"
    criteria = (
        "Technical depth, architectural correctness, edge cases, and practical trade-offs."
        if is_tech
        else "STAR framework completeness (Situation, Task, Action, Result) and collaborative impact."
    )

    system_prompt = (
        "You are an expert technical interviewer evaluating a candidate's live response.\n"
        f"Round: {round_type.upper()}\n"
        f"Evaluation criteria: {criteria}\n\n"
        "Analyze the candidate's response and return ONLY valid JSON in this schema:\n"
        "{\n"
        '  "quality": "good" | "weak" | "incorrect",\n'
        '  "strengths": ["Specific strength 1", "Specific strength 2"],\n'
        '  "weaknesses": ["Specific weakness or omission"],\n'
        '  "missing_concepts": ["concept or component omitted"],\n'
        '  "score_estimate": 0-100,\n'
        '  "needs_follow_up": true | false,\n'
        '  "follow_up_focus": "Specific concept to probe if follow-up is needed, else empty"\n'
        "}\n\n"
        "Guidelines:\n"
        "- 'good': Accurate, detailed, demonstrates solid working knowledge.\n"
        "- 'weak': Surface-level, hand-waving, vague, or missing critical components.\n"
        "- 'incorrect': Demonstrates factual misconceptions or errors.\n"
        "- needs_follow_up: true if a strategic probe could clarify ambiguity or test edge-case limits."
    )

    user_prompt = (
        f"Role: {state.job_role}\n"
        f"Current Topic: {state.current_focus_skill}\n"
        f"Difficulty: {state.current_difficulty} (Level {state.difficulty_level})\n"
        f"Question Asked: {question_text}\n"
        f"Candidate's Answer:\n{answer}\n"
    )

    try:
        raw = await _chat(
            [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            temperature=0.2,
        )
        parsed = _extract_json(raw)
        if parsed and "quality" in parsed:
            q = str(parsed.get("quality", "weak")).lower()
            if q not in ("good", "weak", "incorrect"):
                q = "weak"
            return {
                "quality": q,
                "strengths": [sanitize_text(s) for s in parsed.get("strengths", []) if s],
                "weaknesses": [sanitize_text(w) for w in parsed.get("weaknesses", []) if w],
                "missing_concepts": [sanitize_text(m) for m in parsed.get("missing_concepts", []) if m],
                "score_estimate": int(parsed.get("score_estimate", 60)),
                "needs_follow_up": bool(parsed.get("needs_follow_up", False)),
                "follow_up_focus": sanitize_text(parsed.get("follow_up_focus", "")),
            }
    except Exception as e:
        print(f"[AdaptiveEngine] Answer analysis LLM error: {e}")

    # Fallback heuristic
    word_count = len(answer.split())
    if word_count > 45:
        return {
            "quality": "good",
            "strengths": ["Detailed and structured response"],
            "weaknesses": [],
            "missing_concepts": [],
            "score_estimate": 75,
            "needs_follow_up": False,
            "follow_up_focus": "",
        }
    return {
        "quality": "weak",
        "strengths": ["Basic awareness"],
        "weaknesses": ["Lacks architectural depth and specific examples"],
        "missing_concepts": ["Detailed implementation trade-offs"],
        "score_estimate": 45,
        "needs_follow_up": True,
        "follow_up_focus": "concrete real-world examples and trade-offs",
    }


# ─────────────────────────────────────────────────────────────────────────────
# 5. Difficulty Adjustment Engine
# ─────────────────────────────────────────────────────────────────────────────

def adjust_difficulty(
    state: AdaptiveInterviewState,
    analysis: Dict[str, Any],
) -> Tuple[int, str, str]:
    """
    Adjusts difficulty based on answer quality.
    Returns: (new_level, new_difficulty_str, adjustment_reason)
    """
    old_level = state.difficulty_level
    quality = analysis.get("quality", "weak")
    reason = ""

    if quality == "good":
        state.consecutive_good += 1
        state.consecutive_weak = 0
        if state.difficulty_level < 5:
            state.difficulty_level += 1
            reason = (
                f"Candidate demonstrated strong command ({analysis.get('strengths', ['accurate'])[0] if analysis.get('strengths') else 'good response'}); "
                f"increased difficulty from Level {old_level} to Level {state.difficulty_level} ({DIFFICULTY_MAP[state.difficulty_level]})."
            )
        else:
            reason = f"Candidate maintained expert performance at maximum Level 5 (hard)."

    elif quality == "weak":
        state.consecutive_weak += 1
        state.consecutive_good = 0
        if state.consecutive_weak >= 2 and state.difficulty_level > 1:
            state.difficulty_level -= 1
            reason = (
                f"Candidate exhibited multiple weak responses; "
                f"reduced difficulty from Level {old_level} to Level {state.difficulty_level} ({DIFFICULTY_MAP[state.difficulty_level]}) to establish baseline competency."
            )
        else:
            reason = f"Candidate provided a partial answer; holding difficulty steady at Level {state.difficulty_level}."

    elif quality == "incorrect":
        state.consecutive_weak += 2
        state.consecutive_good = 0
        if state.difficulty_level > 1:
            state.difficulty_level = max(1, state.difficulty_level - 1)
            reason = (
                f"Candidate showed misconceptions on core concepts; "
                f"reduced difficulty from Level {old_level} to Level {state.difficulty_level} ({DIFFICULTY_MAP[state.difficulty_level]})."
            )
        else:
            reason = f"Candidate had difficulty with the question; holding at foundational Level 1."

    new_difficulty = DIFFICULTY_MAP[state.difficulty_level]
    state.current_difficulty = new_difficulty
    return state.difficulty_level, new_difficulty, sanitize_text(reason)


# ─────────────────────────────────────────────────────────────────────────────
# 6. Question Generation & Selection
# ─────────────────────────────────────────────────────────────────────────────

def _get_history_questions_text(state: AdaptiveInterviewState) -> List[str]:
    """Extract list of all question texts already asked to prevent repetition."""
    texts = []
    for item in state.history:
        q_text = item.get("question_text", "")
        if q_text:
            texts.append(q_text.strip().lower())
    if state.active_question and state.active_question.get("text"):
        texts.append(state.active_question["text"].strip().lower())
    return texts


def find_matching_pool_question(
    state: AdaptiveInterviewState,
    pool_questions: List[Dict[str, Any]],
    target_skill: str,
    target_difficulty: str,
) -> Optional[Dict[str, Any]]:
    """
    Finds an unasked question in the pre-configured pool that matches the skill and difficulty.
    """
    asked_texts = _get_history_questions_text(state)
    asked_ids = {str(item.get("question_id")) for item in state.history if item.get("question_id")}

    round_type = state.round.lower()
    candidates = []

    for q in pool_questions:
        q_id = str(q.get("id", ""))
        q_text = q.get("text", q.get("question_text", "")).strip()
        q_type = q.get("question_type", round_type).strip().lower()
        q_diff = q.get("difficulty", "medium").strip().lower()

        if q_type != round_type:
            continue
        if q_id in asked_ids or q_text.lower() in asked_texts:
            continue

        candidates.append((q, q_text, q_diff))

    if not candidates:
        return None

    # 1. Best: matches target difficulty
    exact_match = [c[0] for c in candidates if c[2] == target_difficulty]
    if exact_match:
        return exact_match[0]

    # 2. Next best: any unasked question
    return candidates[0][0]


async def generate_adaptive_question(
    state: AdaptiveInterviewState,
    target_skill: str,
    target_difficulty: str,
    jd_text: Optional[str] = None,
    candidate_name: str = "Candidate",
    previous_context: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Dynamically generates a context-aware question directly calibrated to:
    - Target skill from JD
    - Target difficulty (easy, medium, hard / Level 1-5)
    - Prior candidate answers & detected strengths/weaknesses
    - Avoids any repetition with prior questions
    """
    already_asked = [h.get("question_text", "") for h in state.history if h.get("question_text")]
    strengths_str = ", ".join(state.cumulative_strengths[-3:]) or "None observed yet"
    weaknesses_str = ", ".join(state.cumulative_weaknesses[-3:]) or "None observed yet"
    prior_context_str = f"\nCandidate's recent response context:\n{previous_context}" if previous_context else ""

    prompt = (
        f"You are an expert {state.round} interviewer conducting an adaptive interview for {state.job_role}.\n\n"
        f"TARGET SKILL / TOPIC: {target_skill}\n"
        f"TARGET DIFFICULTY: {target_difficulty.upper()} (Level {state.difficulty_level} of 5)\n"
        f"CANDIDATE'S DETECTED STRENGTHS: {strengths_str}\n"
        f"CANDIDATE'S DETECTED WEAKNESSES: {weaknesses_str}\n"
        f"{prior_context_str}\n\n"
        f"PREVIOUSLY ASKED QUESTIONS (DO NOT REPEAT OR CLOSELY DUPLICATE ANY OF THESE):\n"
        + ("\n".join(f"- {q}" for q in already_asked) if already_asked else "- None")
        + "\n\n"
        "Generate a single, realistic, and high-impact interview question.\n"
        "Return ONLY valid JSON:\n"
        "{\n"
        '  "question_text": "The complete question sentence",\n'
        f'  "topic": "{target_skill}",\n'
        f'  "difficulty": "{target_difficulty}",\n'
        '  "selection_reason": "Clear 1-sentence explanation of why this question was chosen given the candidate\'s demonstrated skills and JD requirements."\n'
        "}"
    )

    try:
        raw = await _chat(
            [
                {"role": "system", "content": "You generate sharp adaptive interview questions in valid JSON."},
                {"role": "user", "content": prompt},
            ],
            temperature=0.6,
        )
        parsed = _extract_json(raw)
        if parsed and parsed.get("question_text"):
            return {
                "id": str(uuid.uuid4()),
                "text": sanitize_text(parsed["question_text"]),
                "topic": sanitize_text(parsed.get("topic", target_skill)),
                "difficulty": parsed.get("difficulty", target_difficulty),
                "difficulty_level": state.difficulty_level,
                "selection_reason": sanitize_text(parsed.get(
                    "selection_reason",
                    f"Selected to evaluate {target_skill} at {target_difficulty} difficulty based on JD requirements.",
                )),
                "source": "adaptive_generated",
            }
    except Exception as e:
        print(f"[AdaptiveEngine] Dynamic question generation error: {e}")

    # Fallback question
    fallback_text = (
        f"In your work with {target_skill}, could you describe a complex challenge you encountered and how you solved it?"
        if state.round == "behavioral"
        else f"How would you approach designing and implementing a robust solution for {target_skill} under high concurrency?"
    )
    return {
        "id": str(uuid.uuid4()),
        "text": sanitize_text(fallback_text),
        "topic": target_skill,
        "difficulty": target_difficulty,
        "difficulty_level": state.difficulty_level,
        "selection_reason": f"Fallback question calibrated to test {target_skill} at {target_difficulty} difficulty.",
        "source": "adaptive_generated",
    }


async def generate_follow_up_question(
    state: AdaptiveInterviewState,
    active_question: Dict[str, Any],
    last_answer: str,
    analysis: Dict[str, Any],
    candidate_name: str = "Candidate",
) -> str:
    """
    Generates a concise, context-aware follow-up question referencing what the candidate said.
    """
    is_tech = state.round == "technical"
    quality = analysis.get("quality", "weak")
    missing = analysis.get("missing_concepts", [])
    follow_up_focus = analysis.get("follow_up_focus", "")

    guidance = ""
    if quality == "good":
        guidance = "Candidate answered well. Probe one level deeper: test edge cases, scalability limits, or architectural trade-offs."
    elif quality == "weak":
        guidance = f"Candidate was vague or incomplete. Ask a clarifying question targeting missing concepts ({', '.join(missing[:2]) or follow_up_focus})."
    else:
        guidance = "Candidate made an error or misconception. Ask a constructive guiding question helping them reconsider the scenario without being adversarial."

    prompt = (
        f"You are Ingenium AI, conducting a live {state.round} interview with {candidate_name}.\n"
        f"Primary Question: {active_question.get('text', '')}\n"
        f"Candidate's Answer:\n{last_answer}\n\n"
        f"STRATEGY: {guidance}\n"
        f"Focus On: {follow_up_focus or 'deeper technical substance'}\n\n"
        "Write a concise, professional follow-up question (under 2 sentences).\n"
        "Reference a specific detail from what the candidate said to show you listened carefully.\n"
        "Return ONLY the question text (no JSON, no intro)."
    )

    try:
        raw = await _chat([{"role": "user", "content": prompt}], temperature=0.5)
        clean = sanitize_text(raw.strip().replace('"', ""))
        if clean and len(clean) > 10:
            return clean
    except Exception as e:
        print(f"[AdaptiveEngine] Follow-up generation error: {e}")

    # Fallback follow-up
    if is_tech:
        return f"Could you walk me through the key performance trade-offs and edge cases you considered with that approach?"
    return f"What specific actions did you personally take in that situation, and what was the measurable outcome?"


# ─────────────────────────────────────────────────────────────────────────────
# 7. Core Orchestrator: Turn Execution
# ─────────────────────────────────────────────────────────────────────────────

async def execute_adaptive_turn(
    interview_id: str,
    message: Optional[str],
    round_type: str,
    job_role: str,
    jd_text: Optional[str],
    candidate_name: str,
    pool_questions: List[Dict[str, Any]],
    conversation_history: List[Dict[str, str]],
    existing_memory: Optional[Dict[str, Any]],
) -> Tuple[Dict[str, Any], AdaptiveInterviewState, Optional[Dict[str, Any]]]:
    """
    Executes one turn of the adaptive interview.

    Returns:
    1. ai_payload: { response, analysis, metadata, shouldAdvance, nextRound }
    2. updated_state: AdaptiveInterviewState
    3. new_question_to_persist: Optional dict to save in InterviewQuestion table
    """
    state_dict = existing_memory or {}
    round_clean = round_type.strip().lower()

    # Re-initialize if round changed or fresh session
    if state_dict.get("round") != round_clean or "history" not in state_dict:
        required_skills = await extract_required_skills(jd_text, job_role, round_clean)
        # If recruiter selected specific questions, respect the exact count (even if 1 question)
        if pool_questions and len(pool_questions) > 0:
            target_count = len(pool_questions)
        else:
            target_count = 3

        # Check for recruiter-configured follow-up limit in existing_memory
        configured_max_fu = state_dict.get("max_follow_ups")
        if configured_max_fu is None:
            configured_max_fu = 1
        else:
            try:
                configured_max_fu = max(0, min(5, int(configured_max_fu)))
            except Exception:
                configured_max_fu = 1

        state = AdaptiveInterviewState(
            interview_id=interview_id,
            round=round_clean,
            job_role=sanitize_text(job_role),
            current_difficulty="medium",
            difficulty_level=3,
            total_target_questions=target_count,
            max_follow_ups=configured_max_fu,
            jd_required_skills=required_skills,
            uncovered_skills=list(required_skills),
            current_focus_skill=required_skills[0] if required_skills else "General",
        )
    else:
        state = AdaptiveInterviewState.from_dict(state_dict)

    new_db_question_to_persist = None

    # ── A. Start of Round (message is None) ────────────────────────────────────
    if not message:
        first_skill = state.uncovered_skills[0] if state.uncovered_skills else "Core Competency"
        matching_q = find_matching_pool_question(state, pool_questions, first_skill, "medium")

        if matching_q:
            q_id = str(matching_q.get("id", uuid.uuid4()))
            q_text = sanitize_text(matching_q.get("text", matching_q.get("question_text", "")))
            q_diff = matching_q.get("difficulty", "medium")
            active_q = {
                "id": q_id,
                "text": q_text,
                "topic": first_skill,
                "difficulty": q_diff,
                "difficulty_level": 3,
                "selection_reason": f"Initial baseline question selected from question pool to evaluate {first_skill}.",
                "source": "pool",
            }
        else:
            active_q = await generate_adaptive_question(
                state=state,
                target_skill=first_skill,
                target_difficulty="medium",
                jd_text=jd_text,
                candidate_name=candidate_name,
            )
            new_db_question_to_persist = active_q

        state.active_question = active_q
        state.current_focus_skill = str(active_q.get("topic") or first_skill)
        state.next_question_rationale = str(active_q.get("selection_reason") or "")
        state.current_q_answers = []
        if state.uncovered_skills and first_skill in state.uncovered_skills:
            state.uncovered_skills.remove(first_skill)

        if round_clean == "technical":
            intro_msg = (
                f"Hello {candidate_name}, welcome to your technical interview for the {job_role} position. "
                f"I'm Ingenium AI, and I'll be guiding our discussion today. Let's begin: {active_q['text']}"
            )
        else:
            intro_msg = (
                f"Thank you for that technical discussion, {candidate_name}. "
                f"We will now transition to behavioral and situational questions to explore your past experiences and collaboration style. "
                f"Let's start with this scenario: {active_q['text']}"
            )

        response_payload = {
            "response": sanitize_text(intro_msg),
            "analysis": {},
            "metadata": {
                "focusing_on": state.current_focus_skill,
                "difficulty_level": state.difficulty_level,
                "current_difficulty": state.current_difficulty,
                "current_question_index": 0,
                "follow_up_count": 0,
                "total_questions": state.total_target_questions,
                "selection_reason": state.next_question_rationale,
                "strengths": state.cumulative_strengths,
                "weaknesses": state.cumulative_weaknesses,
                "adaptive_state": state.to_dict(),
            },
        }
        return response_payload, state, new_db_question_to_persist

    # ── B. Processing Candidate Response ──────────────────────────────────────
    active_q = state.active_question or {
        "id": str(uuid.uuid4()),
        "text": "Tell me about your experience.",
        "topic": state.current_focus_skill,
        "difficulty": state.current_difficulty,
        "difficulty_level": state.difficulty_level,
        "selection_reason": "Baseline interview discussion",
        "source": "adaptive_generated",
    }

    clean_message = sanitize_text(message)
    state.current_q_answers.append(clean_message)

    # 1. Analyze candidate answer
    analysis = await analyze_candidate_answer(
        state=state,
        question_text=active_q["text"],
        answer=clean_message,
        round_type=round_clean,
        jd_text=jd_text,
    )
    state.last_analysis = analysis

    # 2. Accumulate strengths & weaknesses
    for s in analysis.get("strengths", []):
        if s and s not in state.cumulative_strengths:
            state.cumulative_strengths.append(s)
    for w in analysis.get("weaknesses", []):
        if w and w not in state.cumulative_weaknesses:
            state.cumulative_weaknesses.append(w)

    # 3. Adjust difficulty dynamically
    new_level, new_difficulty, diff_reason = adjust_difficulty(state, analysis)

    # 4. Decide: Strategic Follow-Up vs Next Question
    # Only follow up if candidate answer had specific gaps or if probed limits and haven't followed up on this question yet
    can_follow_up = state.follow_up_count < state.max_follow_ups
    quality = analysis.get("quality", "weak")
    needs_follow_up = analysis.get("needs_follow_up", False)

    # If already answered follow-up, or if answer was comprehensive and needs no further probe, advance to next question!
    if can_follow_up and (needs_follow_up or quality != "good"):
        state.follow_up_count += 1
        follow_up_text = await generate_follow_up_question(
            state=state,
            active_question=active_q,
            last_answer=clean_message,
            analysis=analysis,
            candidate_name=candidate_name,
        )

        response_payload = {
            "response": sanitize_text(follow_up_text),
            "analysis": analysis,
            "metadata": {
                "focusing_on": state.current_focus_skill,
                "difficulty_level": state.difficulty_level,
                "current_difficulty": state.current_difficulty,
                "current_question_index": state.current_question_index,
                "follow_up_count": state.follow_up_count,
                "total_questions": state.total_target_questions,
                "selection_reason": f"Follow-up probe on {state.current_focus_skill} to clarify {analysis.get('follow_up_focus', 'specific details')}.",
                "difficulty_adjustment": diff_reason,
                "strengths": state.cumulative_strengths,
                "weaknesses": state.cumulative_weaknesses,
                "adaptive_state": state.to_dict(),
            },
        }
        return response_payload, state, None

    # ── C. Move to Next Question / Complete Round ──
    # Archive current question in history
    history_item = QuestionHistoryItem(
        question_id=active_q.get("id"),
        question_text=active_q.get("text", ""),
        topic=active_q.get("topic", state.current_focus_skill),
        difficulty=active_q.get("difficulty", state.current_difficulty),
        difficulty_level=active_q.get("difficulty_level", state.difficulty_level),
        candidate_answers=list(state.current_q_answers),
        quality=analysis.get("quality", "weak"),
        detected_strengths=analysis.get("strengths", []),
        detected_weaknesses=analysis.get("weaknesses", []),
        missing_concepts=analysis.get("missing_concepts", []),
        selection_reason=active_q.get("selection_reason", ""),
        difficulty_adjustment=diff_reason,
    )
    state.history.append(history_item.to_dict())
    if state.current_focus_skill not in state.covered_topics:
        state.covered_topics.append(state.current_focus_skill)

    state.current_question_index += 1
    state.follow_up_count = 0
    state.current_q_answers = []

    # Check if round target reached
    if state.current_question_index >= state.total_target_questions:
        state.active_question = None
        state.next_question_rationale = "All target questions completed for this round."

        response_payload = {
            "response": f"Thank you, {candidate_name}. That wraps up our scheduled questions for this section.",
            "analysis": analysis,
            "metadata": {
                "focusing_on": "Completed",
                "difficulty_level": state.difficulty_level,
                "current_difficulty": state.current_difficulty,
                "current_question_index": state.current_question_index,
                "follow_up_count": 0,
                "total_questions": state.total_target_questions,
                "selection_reason": "Round target questions completed.",
                "strengths": state.cumulative_strengths,
                "weaknesses": state.cumulative_weaknesses,
                "adaptive_state": state.to_dict(),
            },
        }
        return response_payload, state, None

    # Select or generate next question adaptively
    next_skill = (
        state.uncovered_skills[0]
        if state.uncovered_skills
        else (DEFAULT_TECHNICAL_SKILLS[state.current_question_index % len(DEFAULT_TECHNICAL_SKILLS)]
              if round_clean == "technical"
              else DEFAULT_BEHAVIORAL_SKILLS[state.current_question_index % len(DEFAULT_BEHAVIORAL_SKILLS)])
    )

    matching_q = find_matching_pool_question(state, pool_questions, next_skill, state.current_difficulty)

    if matching_q:
        q_id = str(matching_q.get("id", uuid.uuid4()))
        q_text = sanitize_text(matching_q.get("text", matching_q.get("question_text", "")))
        q_diff = matching_q.get("difficulty", state.current_difficulty)
        next_active_q = {
            "id": q_id,
            "text": q_text,
            "topic": next_skill,
            "difficulty": q_diff,
            "difficulty_level": state.difficulty_level,
            "selection_reason": (
                f"Selected from question pool at {q_diff} difficulty to evaluate required skill: {next_skill}. "
                f"({diff_reason})"
            ),
            "source": "pool",
        }
    else:
        next_active_q = await generate_adaptive_question(
            state=state,
            target_skill=next_skill,
            target_difficulty=state.current_difficulty,
            jd_text=jd_text,
            candidate_name=candidate_name,
            previous_context=clean_message[:300],
        )
        new_db_question_to_persist = next_active_q

    state.active_question = next_active_q
    state.current_focus_skill = str(next_active_q.get("topic") or next_skill)
    state.next_question_rationale = str(next_active_q.get("selection_reason") or "")
    if state.uncovered_skills and next_skill in state.uncovered_skills:
        state.uncovered_skills.remove(next_skill)

    # Natural conversational bridge
    bridge = (
        "Thank you for that detailed breakdown. "
        if quality == "good"
        else "I appreciate your explanation. "
    )
    combined_response = f"{bridge}Let's transition to our next topic: {next_active_q['text']}"

    response_payload = {
        "response": sanitize_text(combined_response),
        "analysis": analysis,
        "metadata": {
            "focusing_on": state.current_focus_skill,
            "difficulty_level": state.difficulty_level,
            "current_difficulty": state.current_difficulty,
            "current_question_index": state.current_question_index,
            "follow_up_count": 0,
            "total_questions": state.total_target_questions,
            "selection_reason": state.next_question_rationale,
            "difficulty_adjustment": diff_reason,
            "strengths": state.cumulative_strengths,
            "weaknesses": state.cumulative_weaknesses,
            "adaptive_state": state.to_dict(),
        },
    }

    return response_payload, state, new_db_question_to_persist
