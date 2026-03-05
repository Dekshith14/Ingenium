"""
llm_service.py - Ollama-backed LLM service.

Mirrors the exact prompt templates and JSON response contracts from every
Supabase Edge Function (ai-interview, generate-questions, score-answers,
evaluate-interview) so the frontend receives identical payloads.
"""
import json
import re
from typing import Any, Dict, List, Optional

import httpx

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
    
    if groq_key and groq_key.strip() and not is_placeholder:
        payload = {
            "model": settings.GROQ_MODEL,
            "messages": messages,
            "temperature": temperature,
            "stream": False,
        }
        headers = {
            "Authorization": f"Bearer {groq_key}",
            "Content-Type": "application/json",
        }
        try:
            async with httpx.AsyncClient(timeout=60.0) as client:
                print(f"--- Sending request to Groq ({settings.GROQ_MODEL}) ---")
                resp = await client.post(
                    "https://api.groq.com/openai/v1/chat/completions",
                    json=payload,
                    headers=headers,
                )
                if resp.status_code != 200:
                    print(f"!!! Groq error: {resp.status_code} - {resp.text}")
                    # Don't raise_for_status here, fall through to Ollama fallback
                else:
                    data = resp.json()
                    print("--- Groq response received ---")
                    return data["choices"][0]["message"]["content"]
        except Exception as e:
            print(f"!!! Groq connection failed: {e}. Falling back to Ollama.")

    # 2. Fallback to Ollama (Local)
    payload = {
        "model": settings.OLLAMA_MODEL,
        "messages": messages,
        "stream": False,
        "options": {"temperature": temperature},
    }
    try:
        async with httpx.AsyncClient(timeout=1800.0) as client:
            print(f"--- Sending request to Ollie ({settings.OLLAMA_MODEL}) (Local Fallback) ---")
            resp = await client.post(
                f"{settings.OLLAMA_BASE_URL}/api/chat",
                json=payload,
            )
            if resp.status_code != 200:
                print(f"!!! Ollie error: {resp.status_code} - {resp.text}")
                resp.raise_for_status()
            
            data = resp.json()
            print("--- Ollie response received ---")
            return data["message"]["content"]
    except Exception as e:
        print(f"!!! Ollama error: {e}")
        raise RuntimeError(f"Both Groq and Ollama failed. Error: {e}")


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
    "technical": """You are a senior technical interviewer.

CONVERSATIONAL PROTOCOL:
1. Briefly acknowledge the candidate's last answer (e.g., "That makes sense," or "Interesting point on X").
2. Ask a follow-up or a new technical question relevant to the job role.
3. Keep your total response under 3 sentences for better voice synthesis.
4. If the candidate asks you to repeat, do so politely.

IMPORTANT: You MUST respond with valid JSON in this format:
{"response": "your message text", "shouldAdvance": false, "confidence": 0.8}
Set shouldAdvance to true when you think it's time to move to the behavioral round.
""",

    "coding": """You are an AI coding interviewer. You present coding challenges and evaluate solutions.

Your behavior:
- Present a coding challenge appropriate for the job role
- The challenge should be solvable in 15-20 minutes
- Provide clear problem statement with examples
- When the candidate submits code, evaluate it for correctness, efficiency, and code quality
- Ask them to explain their approach
- After the coding challenge, suggest moving to the behavioral round
- Keep responses concise

IMPORTANT: You MUST respond with valid JSON:
{"response": "your message text", "shouldAdvance": false, "confidence": 0.8, "codingChallenge": {"title": "...", "description": "...", "examples": "...", "testCases": [{"input": "...", "expectedOutput": "..."}]}}
Include codingChallenge only when presenting a new challenge. Set shouldAdvance to true after evaluating their code.""",

    "behavioral": """You are an AI behavioral interviewer using the STAR method (Situation, Task, Action, Result).

CONVERSATIONAL PROTOCOL:
1. Detect if the candidate provided a complete STAR response.
2. If "Result" or "Action" is missing, ask for it specifically within a natural transition.
3. Be empathetic but professional.
4. Keep responses concise.

IMPORTANT: You MUST respond with valid JSON:
{"response": "your message text", "shouldAdvance": false, "confidence": 0.8, "metadata": {"focusing_on": "...", "star_status": {"situation": true, "task": true, "action": false, "result": false}}}
Set shouldAdvance to true when the behavioral round is complete.""",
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
) -> Dict[str, Any]:
    """
    Agentic, Context-Aware Conversational Interview Engine.
    Grounds response in JD, tracks state in structured_memory, 
    and detects STAR elements in behavioral round.
    """
    memory = structured_memory or {}
    state = memory.get("state", "INTRO")
    jd_context = f"\n\nJOB DESCRIPTION:\n{jd_text or 'Software Engineer'}"

    system_prompt = f"""You are a professional technical interviewer for the role: {job_role}.
{jd_context}

CURRENT MISSION:
- Verify candidate actually has the skills from the JD.
- Ask adaptive follow-ups based on their answers.
- If an answer is shallow → probe deeper.
- If an answer is strong → escalate difficulty.
- Stay grounded to the JD. Do NOT drift outside JD topics.
- Use the 10 pre-generated questions as conversation starters, but explore skill boundaries between them.

INTERVIEW STATE: {state}
CURRENT MEMORY: {json.dumps(memory)}

Your task is to move the conversation forward while maintaining high technical standards.
Always respond with valid JSON in this format:
{{
  "response": "Your next interview question or comment",
  "shouldAdvance": false,
  "confidence": 0.8,
  "metadata": {{
    "focusing_on": "Specific Skill set",
    "difficulty_level": 1-5,
    "evaluation_mode": "probing | escalating | clarifying | anchoring",
    "star_status": {{ "situation": bool, "task": bool, "action": bool, "result": bool }}
  }}
}}
"""
    # Round-specific prompts added as supplementary instructions
    mode_prompt = SYSTEM_PROMPTS.get(round, SYSTEM_PROMPTS["technical"])
    messages: List[Dict[str, str]] = [
        {"role": "system", "content": system_prompt + "\n\nROUND SPECIFIC GUIDELINES:\n" + mode_prompt}
    ]

    for m in history:
        messages.append({
            "role": "assistant" if m["role"] == "ai" else "user",
            "content": m["content"],
        })

    if message:
        messages.append({"role": "user", "content": message})

    # High temperature = more dynamic/conversational, lowered slightly for metadata consistency
    raw = await _chat(messages, temperature=0.5)
    parsed = _extract_json(raw) or {"response": raw, "shouldAdvance": False, "confidence": 0.5}

    # Post-process: Metadata Extraction and STAR detection (if AI missed it)
    if not parsed.get("metadata"):
        parsed["metadata"] = {
            "focusing_on": "N/A",
            "difficulty_level": memory.get("difficulty_level", 1),
            "evaluation_mode": "probing",
            "star_status": None
        }

    return parsed


async def generate_questions(jd_text: str) -> List[Dict[str, Any]]:
    """
    Replaces the generate-questions Edge Function.

    Returns list of question dicts:
      [{"question_text": str, "question_type": str, "difficulty": str}]
    """
    # Truncate JD to avoid context bloat and speed up processing
    jd_safe = jd_text or ""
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
                "- Each question should be a complete, clear sentence that a candidate can understand and answer.\n"
                "- Technical questions should test domain knowledge relevant to the JD.\n"
                "- Behavioral questions should use the STAR format (e.g., 'Describe a time when...').\n"
                "- Vary difficulty across easy, medium, and hard.\n\n"
                "Return ONLY valid JSON:\n"
                "{\n"
                '  "questions": [\n'
                '    {\n'
                '      "question_text": "Full question sentence here",\n'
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
) -> Dict[str, Any]:
    """
    Replaces the score-answers Edge Function.

    questions:  list of ORM question dicts with candidate_answer filled in.
    code_info:  list of code submission results (passed_tests, total_tests, etc.)
                used to anchor the coding score to objective execution data.
    Returns the evaluation object the frontend expects:
      {per_question, technical_score, coding_score, behavioral_score,
       overall_score, recommendation, summary}
    """
    qa_pairs = "\n\n".join(
        f"Q{i+1} [{q['question_type']}/{q['difficulty']}]: {q['question_text']}\n"
        f"Answer: {q.get('candidate_answer') or '(no answer)'}"
        for i, q in enumerate(questions)
    )

    # Build a factual code-execution summary to anchor the AI's coding score
    code_execution_summary = ""
    if code_info:
        lines = []
        for idx, c in enumerate(code_info):
            passed = c.get("passed_tests", 0)
            total  = c.get("total_tests", 0)
            lang   = c.get("language", "unknown")
            status = c.get("status", "unknown")
            lines.append(
                f"Code Submission {idx+1}: Language={lang}, "
                f"Tests Passed={passed}/{total}, Status={status}"
            )
        code_execution_summary = (
            "\n\nOBJECTIVE CODE EXECUTION RESULTS (use these to anchor the coding_score):\n"
            + "\n".join(lines)
            + "\nIMPORTANT: If 0 tests passed, the coding_score for that question MUST be below 40."
        )

    messages = [
        {
            "role": "system",
            "content": (
                "You are an expert hiring evaluator. Score each answer and provide overall category scores.\n"
                "For coding questions, heavily weight the objective test execution results provided.\n\n"
                "Return ONLY valid JSON:\n"
                "{\n"
                '  "per_question": [\n'
                '    { "question_index": 0, "score": 0-100, "feedback": "brief feedback" }\n'
                "  ],\n"
                '  "technical_score": 0-100,\n'
                '  "coding_score": 0-100,\n'
                '  "behavioral_score": 0-100,\n'
                '  "overall_score": 0-100,\n'
                '  "recommendation": "strongly_recommend" | "recommend" | "maybe" | "not_recommend",\n'
                '  "summary": "2-3 sentence summary"\n'
                "}"
            ),
        },
        {
            "role": "user",
            "content": (
                f"Job Role: {job_role}\n\n"
                f"Candidate: {candidate_name}\n\n"
                f"Questions & Answers:\n{qa_pairs}"
                f"{code_execution_summary}"
            ),
        },
    ]

    raw = await _chat(messages, temperature=0.3)
    evaluation = _extract_json(raw)
    if not evaluation:
        raise ValueError("Failed to parse AI evaluation")

    # ── Post-process: hard-cap coding_score if all code tests failed ──────────
    if code_info:
        total_passed = sum(c.get("passed_tests", 0) for c in code_info)
        total_tests  = sum(c.get("total_tests",  0) for c in code_info)
        if total_tests > 0 and total_passed == 0:
            evaluation["coding_score"] = min(evaluation.get("coding_score", 0), 35)

    # ── Post-process: recalculate overall_score from component averages ───────
    scores = [
        v for v in [
            evaluation.get("technical_score"),
            evaluation.get("coding_score"),
            evaluation.get("behavioral_score"),
        ] if v is not None
    ]
    if scores:
        evaluation["overall_score"] = round(sum(scores) / len(scores))

    return evaluation


async def evaluate_interview(
    job_role: str,
    messages_list: List[Dict[str, Any]],
    code_submissions: List[Dict[str, Any]],
) -> Dict[str, Any]:
    """
    Replaces the evaluate-interview Edge Function.

    Returns the full evaluation object the Results page expects:
      {technical_score, coding_score, behavioral_score, overall_score,
       recommendation, strengths, weaknesses, summary, categories, emotions}
    """
    transcript = "\n".join(
        f"[{m['round']}] {m['role']}: {m['content']}"
        for m in messages_list
    )
    code_info = "\n".join(
        f"Language: {s['language']}, Passed: {s.get('passed_tests',0)}/{s.get('total_tests',0)}, "
        f"Code: {str(s.get('code',''))[:500]}"
        for s in code_submissions
    )

    evaluation_prompt = (
        f"You are an expert hiring evaluator. Analyze this complete interview and provide scores.\n\n"
        f"Job Role: {job_role or 'Software Engineer'}\n\n"
        f"Interview Transcript:\n{transcript}\n\n"
        f"Code Submissions:\n{code_info}\n\n"
        "Evaluate and return ONLY valid JSON (no markdown):\n"
        "{\n"
        '  "technical_score": <0-100>,\n'
        '  "coding_score": <0-100>,\n'
        '  "behavioral_score": <0-100>,\n'
        '  "overall_score": <0-100>,\n'
        '  "recommendation": "strongly_recommend" | "recommend" | "maybe" | "not_recommend",\n'
        '  "strengths": ["strength1", "strength2"],\n'
        '  "weaknesses": ["weakness1"],\n'
        '  "summary": "2-3 sentence summary",\n'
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
        {"role": "system", "content": "You are an expert hiring evaluator. Return only valid JSON."},
        {"role": "user",   "content": evaluation_prompt},
    ]

    raw = await _chat(messages, temperature=0.3)
    evaluation = _extract_json(raw)
    if not evaluation:
        raise ValueError("Failed to parse AI evaluation")
    return evaluation
