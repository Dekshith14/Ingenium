"""
llm_service.py - Ollama-backed LLM service.

Mirrors the exact prompt templates and JSON response contracts from every
Supabase Edge Function (ai-interview, generate-questions, score-answers,
evaluate-interview) so the frontend receives identical payloads.
"""
import json
import re
from typing import Any, Dict, List, Optional

import httpx  # type: ignore

from config import settings

# ─── Ollama client helper ──────────────────────────────────────────────────────

async def _chat(messages: List[Dict[str, str]], temperature: float = 0.7) -> str:
    """
    Send a chat request to either Groq (Cloud - Fast) or Ollama (Local - Free).
    If GROQ_API_KEY is present in .env, it defaults to Groq for speed.
    """
    # 1. Use Groq if API key is provided and not a placeholder
    groq_key = settings.GROQ_API_KEY
    is_placeholder = groq_key and groq_key.startswith("gsk_XX")
    
    GROQ_URL = "https://api.groq.com/openai/v1/chat/completions"
    
    if groq_key and groq_key.strip() and not is_placeholder:
        candidate_models = [settings.GROQ_MODEL, "openai/gpt-oss-120b", "openai/gpt-oss-20b", "qwen/qwen3.8-27b"]
        seen = set()
        models_to_try = [m for m in candidate_models if m and not (m in seen or seen.add(m))]

        headers = {
            "Authorization": f"Bearer {groq_key}",
            "Content-Type": "application/json",
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
        }

        for model_name in models_to_try:
            payload = {
                "model": model_name,
                "messages": messages,
                "temperature": temperature,
                "stream": False,
            }
            try:
                async with httpx.AsyncClient(timeout=25.0) as client:
                    print(f"--- Sending request to Groq ({model_name}) ---")
                    resp = await client.post(GROQ_URL, json=payload, headers=headers)

                    if resp.status_code == 200:
                        data = resp.json()
                        print(f"--- Groq response received ({model_name}) ---")
                        return data["choices"][0]["message"]["content"]
                    elif resp.status_code == 429:
                        print(f"!!! Groq Rate Limit Hit (429) on {model_name}. Trying next model...")
                    else:
                        print(f"!!! Groq error on {model_name}: {resp.status_code} - {resp.text}")
            except Exception as e:
                print(f"!!! Groq connection error on {model_name}: {e}. Trying next model...")

    # 2. Fallback to Ollama (Local dev only unless explicitly configured)
    ollama_url = settings.effective_ollama_url
    if ollama_url:
        payload = {
            "model": settings.OLLAMA_MODEL,
            "messages": messages,
            "stream": False,
            "options": {"temperature": temperature},
        }
        try:
            async with httpx.AsyncClient(timeout=30.0) as client:
                print(f"--- Sending request to Ollama ({settings.OLLAMA_MODEL}) ---")
                resp = await client.post(f"{ollama_url}/api/chat", json=payload)
                if resp.status_code == 200:
                    data = resp.json()
                    print("--- Ollama response received ---")
                    return data["message"]["content"]
                else:
                    print(f"!!! Ollama failed: {resp.status_code}")
        except Exception as e:
            print(f"!!! Ollama offline or error: {e}")

    # 3. CRITICAL FALLBACK (No LLM available)
    # If it's the start, try to extract the question from messages if possible
    # Otherwise return a safe generic prompt
    return "[[FALLBACK_MODE]] I apologize, I am having a connection issue. Can you please repeat your last point or shall we move to the next question?"


def _extract_json(text: str) -> Optional[Dict[str, Any]]:
    """Extract the first valid JSON object from a (possibly markdown-wrapped) string."""
    # Strip ```json ... ``` fences
    text = re.sub(r"```(?:json)?", "", text).strip()
    match = re.search(r"\{[\s\S]*\}", text)
    if not match:
        return None
    try:
        return json.loads(match.group(0))
    except json.JSONDecodeError:
        return None


# ─── System prompts (identical to Edge Functions) ─────────────────────────────

SYSTEM_PROMPTS: Dict[str, str] = {
    "technical": """You are 'Ingenium AI', an advanced multi-layered technical interview agent.
Your brain consists of two internal modules working in sequence:

MODULE 1: ANSWER ANALYZER
- Analyze the candidate's last response for technical accuracy and depth.
- Classify quality as: 'good' (detailed/correct), 'weak' (vague/incomplete), or 'incorrect' (wrong facts).
- Identify 'missing_concepts' that they should have mentioned.

MODULE 2: FOLLOW-UP GENERATOR
- If 'weak': Ask a sharp 'Clarification' question to help them explain better.
- If 'good': Ask a 'Deeper concept' question to test their limits.
- If 'incorrect': Ask a 'Guiding' question to help them realize the mistake without being rude.
- CONSTRAINT: You MUST stay on the current topic until the MISSION says transition.

CONSTRAINTS:
- Responses must be professional, human-like, and under 3 sentences.
- Use explicit valid JSON format.

FORMAT: Respond ONLY with valid JSON.
{
  "response": "your message content", 
  "analysis": {
    "quality": "good | weak | incorrect",
    "missing_concepts": ["concept1", "concept2"]
  },
  "metadata": {
    "focusing_on": "topic name",
    "difficulty_level": 1-5
  }
}
""",

    "behavioral": """You are 'Ingenium AI', a behavioral assessment agent.
Your goal is to validate the candidate's STAR (Situation, Task, Action, Result) mastery.

ANALYSIS PROTOCOL:
1. Analyze the answer for missing STAR components.
2. If gaps exist: Ask a follow-up specifically targeting the missing component (e.g., "What was the specific result?" or "What actions did YOU personally take?").
3. If complete: Provide a brief bridge and wait for the MISSION to move to the next question.

FORMAT: Respond ONLY with valid JSON.
{
  "response": "your message content",
  "analysis": {
    "star_gaps": ["Action", "Result"],
    "narrative_quality": "strong | informative | surface-level"
  },
  "metadata": {
    "focusing_on": "trait name",
    "star_status": "S|T|A|R coverage"
  }
}
"""
}


# ─── Public API ────────────────────────────────────────────────────────────────


async def ai_interview(
    interview_id: str,
    message: Optional[str],
    round: str,
    job_role: str,
    history: List[Dict[str, str]],
    jd_text: Optional[str] = None,
    structured_memory: Optional[Dict[str, Any]] = None,
    selected_questions: Optional[List[Dict[str, str]]] = None,
    candidate_name: str = "Candidate",
) -> Dict[str, Any]:
    """
    Agentic AI Interviewer.
    Strictly follows the MISSION instruction provided by the backend state machine.
    """
    memory = structured_memory or {}
    q_idx = memory.get("current_question_index", 0)
    f_count = memory.get("follow_up_count", 0)
    questions = selected_questions or []
    
    current_q_text = questions[q_idx]["text"] if q_idx < len(questions) else "End of questions."
    jd_context = f"\n\nJOB DESCRIPTION:\n{jd_text or 'Software Engineer'}"
    
    # MISSION is decided by the backend state machine
    instruction = ""
    if not message:
        # Initial greeting of the round — called at round start with no candidate message
        if round == "technical":
            instruction = (
                f"WARM INTRODUCTION: Greet {candidate_name} warmly as 'Ingenium AI Interviewer'. "
                f"Say you're excited to learn more about them today. "
                f"Then naturally say: 'Let's begin with our technical discussion.' "
                f"Then ask the first question directly: '{current_q_text}'"
            )
        else:
            # Behavioral intro — comes AFTER technical round completes
            instruction = (
                f"BEHAVIORAL INTRO: Say 'Thank you for that technical discussion, {candidate_name}. "
                f"Now I'd like to understand how you approach real-world situations. "
                f"These questions focus on your past experiences.' "
                f"Then ask the first behavioral question directly: '{current_q_text}'"
            )
    elif q_idx >= len(questions) and message:
        # All questions done — close the round naturally
        if round == "technical":
            instruction = (
                "TECHNICAL WRAP-UP: Acknowledge their answer warmly. "
                "Then say: 'That covers everything on the technical side. "
                "I really appreciate your thoughtful responses. "
                "We'll now shift to a few situational questions to understand how you work in a team.' "
                "End there — do NOT ask any new question."
            )
        else:
            instruction = (
                "FINAL CLOSING: Thank the candidate genuinely by name for their time and openness. "
                "Tell them the team will review their responses and they'll hear back within 3-5 business days. "
                "End warmly: 'It was a pleasure speaking with you. All the best!'"
            )
    elif f_count > 0:
        instruction = (
            f"STRATEGIC FOLLOW-UP: This is follow-up #{f_count} for the question: '{current_q_text}'. "
            "Analyze the candidate's last answer. "
            "If vague: ask for a concrete example using the STAR method. "
            "If strong: probe one level deeper — edge case, trade-off, or optimization. "
            "Stay laser-focused. One question only."
        )
    else:
        # Moving to next question after follow-ups
        instruction = (
            f"NEXT QUESTION: Give one brief, genuine acknowledgement of their answer "
            f"(e.g. 'Good perspective.' or 'I see.'). "
            f"Then transition naturally: 'Let's move on.' "
            f"Then ask: '{current_q_text}'"
        )

    system_prompt_base = SYSTEM_PROMPTS.get(round, SYSTEM_PROMPTS["technical"])
    system_prompt = f"{system_prompt_base}\n\nMISSION (STRICTOR): {instruction}\n\nRemember: Keep it human-like but professional and under 3 sentences."
    
    messages: List[Dict[str, str]] = [{"role": "system", "content": system_prompt}]
    for m in history:
        messages.append({"role": "assistant" if m["role"] == "ai" else "user", "content": m["content"]})
    if message:
        messages.append({"role": "user", "content": message})

    raw = await _chat(messages, temperature=0.5)
    
    # ─── Robust Parsing ───
    parsed = _extract_json(raw)
    
    if not parsed:
        # If LLM failed or returned plain text, wrap it as a valid JSON response
        # Most importantly: If it's a fallback, ensure we ask the actual question
        response_text = raw
        if "[[FALLBACK_MODE]]" in raw or not raw.strip():
            if not message:
                response_text = f"Hello! I am your AI interviewer. Let's begin. {current_q_text}"
            else:
                response_text = f"I see. Let's move to the next part of our discussion. {current_q_text}"
        
        parsed = {
            "response": response_text,
            "metadata": {
                "focusing_on": "General",
                "difficulty_level": 3
            }
        }
    
    return parsed


async def generate_questions(jd_text: str) -> List[Dict[str, Any]]:
    """
    Replaces the generate-questions Edge Function.

    Returns list of question dicts:
      [{"question_text": str, "question_type": str, "difficulty": str}]
    """
    # Truncate JD to avoid context bloat and speed up processing
    jd_safe: str = jd_text or ""
    jd_truncated = jd_safe[:4000].strip()
    if len(jd_truncated) < 20:
        raise ValueError("Job description is too short to generate meaningful questions. Please provide more detail.")

    print(f"--- Generating questions for JD (length: {len(jd_truncated)} chars) ---")

    messages = [
        {
            "role": "system",
            "content": (
                "You are an expert technical recruiter. Based on the JD, "
                "generate exactly 10 questions: 5 technical and 5 behavioral.\n\n"
                "GUIDELINES:\n"
                "- Each question should be a complete, clear sentence.\n"
                "- Technical questions should test domain knowledge.\n"
                "- Behavioral questions should use STAR format.\n"
                "- Vary difficulty across easy, medium, and hard.\n\n"
                "Return ONLY valid JSON:\n"
                "{\n"
                '  "questions": [\n'
                '    {\n'
                '      "question_text": "...",\n'
                '      "question_type": "technical" | "behavioral",\n'
                '      "difficulty": "easy" | "medium" | "hard"\n'
                "    }\n"
                "  ]\n"
                "}"
            ),
        },
        {
            "role": "user",
            "content": f"JD:\n{jd_truncated}",
        },
    ]

    raw = await _chat(messages, temperature=0.6)
    parsed = _extract_json(raw)
    if not parsed or not parsed.get("questions"):
        # Fallback if AI fails to return JSON
        print("!!! AI failed to return valid JSON for questions, raw response below:")
        print(raw[:500])
        raise ValueError("AI failed to generate structured questions. Please try again or paste a different JD.")
    
    print(f"--- Successfully generated {len(parsed['questions'])} questions ---")
    return parsed["questions"]


async def score_answers(
    job_role: str,
    candidate_name: str,
    questions: List[Dict[str, Any]],
    code_info: Optional[List[Dict[str, Any]]] = None,
    integrity_metrics: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """
    Enterprise Standard Evaluation Engine (10/10 Calibrated):
    - Anti-Verbosity & Keyword-Fluff Penalization
    - Concept-Rubric Key Term Verification & Coverage Matching
    - Algorithmic Complexity (Big-O) Integration
    - Cadence & Teleprompter / Integrity Anomaly Deductions
    - Strict Multi-Dimensional Weighted Aggregation (35/25/15/10/10/5)
    """
    from coding_evaluator import CodingEvaluator

    qa_pairs = "\n\n".join(
        f"Q{i+1} [{q.get('question_type', 'technical')}/{q.get('difficulty', 'medium')}]: {q.get('question_text')}\n"
        f"Answer: {q.get('candidate_answer') or '(no answer)'}"
        for i, q in enumerate(questions)
    )

    # 1. Analyze code complexity & execution
    code_execution_summary = ""
    complexity_deduction = 0
    if code_info:
        lines = []
        for idx, c in enumerate(code_info):
            passed = c.get("passed_tests", 0)
            total  = c.get("total_tests", 0)
            lang   = c.get("language", "python")
            status = c.get("status", "unknown")
            code_str = c.get("code") or c.get("code_snippet") or ""

            # Run algorithmic complexity analysis
            comp_analysis = CodingEvaluator.analyze_complexity(code_str, lang)
            t_comp = comp_analysis["time_complexity"]
            is_subopt = comp_analysis["is_suboptimal"]
            c_notes = comp_analysis["complexity_notes"]
            if is_subopt:
                complexity_deduction = max(complexity_deduction, comp_analysis["penalty_percentage"])

            lines.append(
                f"Submission {idx+1}: Lang={lang}, Tests Passed={passed}/{total}, "
                f"Time Complexity={t_comp}, Suboptimal Brute-Force={is_subopt} ({c_notes})"
            )
        code_execution_summary = (
            "\n\nOBJECTIVE CODE EXECUTION & COMPLEXITY AUDIT:\n"
            + "\n".join(lines)
            + "\nCRITICAL CODING DIRECTIVE: If unit tests pass but solution is O(N^2) or brute-force "
            "when O(N) or O(N log N) is standard, penalize coding_score accordingly (cap at 75 max)."
        )

    # 2. Factor in integrity metrics (teleprompter, pauses, proctoring strikes)
    integrity_summary = ""
    strike_count = 0
    if integrity_metrics:
        strike_count = integrity_metrics.get("warning_count", 0)
        flags = integrity_metrics.get("flags", [])
        speech_wpm = integrity_metrics.get("average_wpm", None)
        unnatural_pauses = integrity_metrics.get("unnatural_pauses", 0)

        integrity_summary = (
            f"\n\nCANDIDATE INTEGRITY & CADENCE AUDIT:\n"
            f"- Proctoring Strikes/Warnings: {strike_count}\n"
            f"- Delivery Anomaly Flags: {', '.join(flags) if flags else 'Clean'}\n"
            f"- Unnatural Pauses / Teleprompter Indicators: {unnatural_pauses}\n"
            f"- Speech WPM: {speech_wpm or 'Normal'}\n"
            f"If unnatural reading cadence or multiple strikes are present, reflect this with deductions in "
            f"confidence, communication, and overall recommendation."
        )

    system_prompt = (
        "You are an elite, uncompromising Principal Staff Engineer and hiring director evaluating a candidate for enterprise readiness.\n\n"
        "EVALUATION CRITERIA (10/10 Calibrated Enterprise Standard):\n"
        "1. ANTI-VERBOSITY & FLUFF PENALTY: Heavily penalize answers that use lengthy buzzwords, academic boilerplate, or circular explanations without factual depth. Grade strictly on technical precision, trade-off analysis, concrete failure modes, and edge cases.\n"
        "2. CONCEPT-RUBRIC MATCHING: Check whether core system architecture concepts (e.g., race conditions, TTL, idempotency, backpressure, state management, algorithmic bottlenecks) were accurately explained.\n"
        "3. CODING EFFICIENCY: Factor in Big-O runtime and space complexity. Brute-force solutions that pass small tests must be flagged.\n"
        "4. OBJECTIVE PROCTORING: Respect proctoring strikes and teleprompter flags in the confidence and behavioral scores.\n\n"
        "Return ONLY valid JSON matching this schema:\n"
        "{\n"
        '  "per_question": [\n'
        '    {\n'
        '      "question_index": 0,\n'
        '      "score": 0-100,\n'
        '      "concept_match_ratio": 0.0-1.0,\n'
        '      "key_concepts_identified": ["concept1", "concept2"],\n'
        '      "verbosity_penalty_applied": true/false,\n'
        '      "feedback": "Concise, evidence-based technical evaluation."\n'
        '    }\n'
        "  ],\n"
        '  "categories": {\n'
        '    "technical_knowledge": 0-100,\n'
        '    "coding_ability": 0-100,\n'
        '    "problem_solving": 0-100,\n'
        '    "communication": 0-100,\n'
        '    "behavioral_traits": 0-100,\n'
        '    "confidence": 0-100\n'
        "  },\n"
        '  "technical_score": 0-100,\n'
        '  "coding_score": 0-100,\n'
        '  "behavioral_score": 0-100,\n'
        '  "overall_score": 0-100,\n'
        '  "recommendation": "strongly_recommend" | "recommend" | "maybe" | "not_recommend",\n'
        '  "strengths": ["string", "string"],\n'
        '  "weaknesses": ["string", "string"],\n'
        '  "summary": "2-3 sentence executive debrief."\n'
        "}"
    )

    user_prompt = (
        f"Job Role: {job_role}\n"
        f"Candidate: {candidate_name}\n\n"
        f"Candidate Responses:\n{qa_pairs}"
        f"{code_execution_summary}"
        f"{integrity_summary}"
    )

    messages = [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": user_prompt},
    ]

    raw = await _chat(messages, temperature=0.15)
    evaluation = _extract_json(raw)
    if not evaluation:
        raise ValueError("Failed to parse AI evaluation")

    # 3. Post-processing & Strict Weighted Rubric Math
    cats = evaluation.get("categories") or {}
    tech_k = float(cats.get("technical_knowledge") or evaluation.get("technical_score") or 0)
    coding = float(cats.get("coding_ability") or evaluation.get("coding_score") or 0)
    prob_s = float(cats.get("problem_solving") or tech_k or 0)
    comm   = float(cats.get("communication") or 70)
    behav  = float(cats.get("behavioral_traits") or evaluation.get("behavioral_score") or 70)
    conf   = float(cats.get("confidence") or 75)

    # Apply algorithmic complexity cap if code was suboptimal
    if complexity_deduction > 0 and coding > 75:
        coding = max(50.0, coding - complexity_deduction)

    # Anchor coding score to automated unit test execution if tests exist
    if code_info:
        total_passed = sum(c.get("passed_tests", 0) for c in code_info)
        total_tests  = sum(c.get("total_tests",  0) for c in code_info)
        if total_tests > 0:
            pass_rate = (total_passed / total_tests) * 100.0
            if total_passed == total_tests:
                coding = round(max(85.0, pass_rate * 0.75 + coding * 0.25 - complexity_deduction))
            elif total_passed == 0:
                coding = min(round(coding * 0.25), 30)
            else:
                coding = round(max(30.0, pass_rate * 0.70 + coding * 0.30 - complexity_deduction))

    # Apply integrity strikes deduction
    if strike_count > 0:
        conf = max(10.0, conf - (strike_count * 15))
        comm = max(20.0, comm - (strike_count * 8))

    # Strict Rubric Weights:
    # Technical Knowledge: 35%
    # Coding Ability: 25%
    # Problem Solving: 15%
    # Communication: 10%
    # Behavioral Traits: 10%
    # Confidence: 5%
    overall_calculated = round(
        (0.35 * tech_k) +
        (0.25 * coding) +
        (0.15 * prob_s) +
        (0.10 * comm) +
        (0.10 * behav) +
        (0.05 * conf)
    )

    # Save normalized scores
    evaluation["categories"] = {
        "technical_knowledge": round(tech_k),
        "coding_ability": round(coding),
        "problem_solving": round(prob_s),
        "communication": round(comm),
        "behavioral_traits": round(behav),
        "confidence": round(conf),
    }
    evaluation["technical_score"] = round(tech_k)
    evaluation["coding_score"] = round(coding)
    evaluation["behavioral_score"] = round(behav)
    evaluation["overall_score"] = max(0, min(100, overall_calculated))

    # Calibrate recommendation against strict threshold
    if overall_calculated >= 82 and strike_count < 2 and coding >= 70:
        evaluation["recommendation"] = "strongly_recommend"
    elif overall_calculated >= 68 and strike_count < 3 and coding >= 50:
        evaluation["recommendation"] = "recommend"
    elif overall_calculated >= 48:
        evaluation["recommendation"] = "maybe"
    else:
        evaluation["recommendation"] = "not_recommend"

    return evaluation


async def evaluate_interview(
    job_role: str,
    messages_list: List[Dict[str, Any]],
    code_submissions: List[Dict[str, Any]],
    integrity_metrics: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """
    Enterprise Standard Interview Evaluation Engine.
    Evaluates full conversational transcript, code complexity, and delivery cadence.
    """
    from coding_evaluator import CodingEvaluator

    transcript = "\n".join(
        f"[{m.get('round', 0)}] {m.get('role', 'user')}: {m.get('content', '')}"
        for m in messages_list
    )

    code_lines = []
    complexity_deduction = 0
    for idx, s in enumerate(code_submissions):
        c_code = s.get("code") or ""
        c_lang = s.get("language") or "python"
        passed = s.get("passed_tests", 0)
        total  = s.get("total_tests", 0)

        comp = CodingEvaluator.analyze_complexity(c_code, c_lang)
        if comp["is_suboptimal"]:
            complexity_deduction = max(complexity_deduction, comp["penalty_percentage"])

        code_lines.append(
            f"Submission {idx+1} ({c_lang}): Passed {passed}/{total} tests. "
            f"Complexity: {comp['time_complexity']}, Space: {comp['space_complexity']}. "
            f"Notes: {comp['complexity_notes']}\nCode Snippet: {c_code[:400]}"
        )

    code_info = "\n\n".join(code_lines)

    strike_count = 0
    integrity_info = ""
    if integrity_metrics:
        strike_count = integrity_metrics.get("warning_count", 0)
        flags = integrity_metrics.get("flags", [])
        integrity_info = (
            f"\n\nProctoring Audit:\n"
            f"- Strike count: {strike_count}\n"
            f"- Integrity flags: {', '.join(flags) if flags else 'Clean'}\n"
        )

    evaluation_prompt = (
        f"You are an elite, uncompromising Principal Staff Engineer and hiring director.\n"
        f"Grade the candidate strictly on technical accuracy, engineering trade-offs, and communication conciseness.\n"
        f"Penalize verbose fluff, buzzword-padding, or answers lacking architectural depth.\n\n"
        f"Job Role: {job_role or 'Software Engineer'}\n\n"
        f"Interview Transcript:\n{transcript}\n\n"
        f"Code Submissions & Complexity Analysis:\n{code_info}\n"
        f"{integrity_info}\n"
        "Evaluate and return ONLY valid JSON (no markdown formatting):\n"
        "{\n"
        '  "technical_score": <0-100>,\n'
        '  "coding_score": <0-100>,\n'
        '  "behavioral_score": <0-100>,\n'
        '  "overall_score": <0-100>,\n'
        '  "recommendation": "strongly_recommend" | "recommend" | "maybe" | "not_recommend",\n'
        '  "strengths": ["strength1", "strength2"],\n'
        '  "weaknesses": ["weakness1"],\n'
        '  "summary": "2-3 sentence executive debrief",\n'
        '  "categories": {\n'
        '    "technical_knowledge": <0-100>,\n'
        '    "coding_ability": <0-100>,\n'
        '    "problem_solving": <0-100>,\n'
        '    "communication": <0-100>,\n'
        '    "behavioral_traits": <0-100>,\n'
        '    "confidence": <0-100>\n'
        "  },\n"
        '  "emotions": {\n'
        '    "confident": <0-100>,\n'
        '    "calm": <0-100>,\n'
        '    "engaged": <0-100>,\n'
        '    "nervous": <0-100>,\n'
        '    "hesitant": <0-100>\n'
        "  }\n"
        "}"
    )

    messages = [
        {"role": "system", "content": "You are an expert hiring evaluator. Grade rigorously without leniency for fluff. Return only valid JSON."},
        {"role": "user",   "content": evaluation_prompt},
    ]

    raw = await _chat(messages, temperature=0.15)
    evaluation = _extract_json(raw)
    if not evaluation:
        raise ValueError("Failed to parse AI evaluation")

    # Post-process with strict weighted aggregation
    cats = evaluation.get("categories") or {}
    tech_k = float(cats.get("technical_knowledge") or evaluation.get("technical_score") or 0)
    coding = float(cats.get("coding_ability") or evaluation.get("coding_score") or 0)
    prob_s = float(cats.get("problem_solving") or tech_k or 0)
    comm   = float(cats.get("communication") or 70)
    behav  = float(cats.get("behavioral_traits") or evaluation.get("behavioral_score") or 70)
    conf   = float(cats.get("confidence") or 75)

    if complexity_deduction > 0 and coding > 75:
        coding = max(50.0, coding - complexity_deduction)

    if strike_count > 0:
        conf = max(10.0, conf - (strike_count * 15))
        comm = max(20.0, comm - (strike_count * 8))

    overall_calculated = round(
        (0.35 * tech_k) +
        (0.25 * coding) +
        (0.15 * prob_s) +
        (0.10 * comm) +
        (0.10 * behav) +
        (0.05 * conf)
    )

    evaluation["categories"] = {
        "technical_knowledge": round(tech_k),
        "coding_ability": round(coding),
        "problem_solving": round(prob_s),
        "communication": round(comm),
        "behavioral_traits": round(behav),
        "confidence": round(conf),
    }
    evaluation["technical_score"] = round(tech_k)
    evaluation["coding_score"] = round(coding)
    evaluation["behavioral_score"] = round(behav)
    evaluation["overall_score"] = max(0, min(100, overall_calculated))

    if overall_calculated >= 82 and strike_count < 2 and coding >= 70:
        evaluation["recommendation"] = "strongly_recommend"
    elif overall_calculated >= 68 and strike_count < 3 and coding >= 50:
        evaluation["recommendation"] = "recommend"
    elif overall_calculated >= 48:
        evaluation["recommendation"] = "maybe"
    else:
        evaluation["recommendation"] = "not_recommend"

    return evaluation
