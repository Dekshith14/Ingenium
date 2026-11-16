# Evaluation Engine Architecture & Technical Specifications

> **System Overview**: IntelliHire utilizes a deterministic, multi-stage hybrid evaluation engine. Rather than relying on ungrounded generative AI scores, the platform combines **deterministic AST code analysis**, **hard validation heuristics**, **concept-rubric matching**, **proctoring integrity deductions**, and **strict weighted mathematical aggregation**.

For higher-level repository details, refer to the primary [README.md](README.md).

---

## 1. High-Level Architecture Pipeline

```mermaid
flowchart TD
    A["Candidate Submissions<br/>(Speech-to-Text & Code)"] --> B["Stage 1: Hard Validation Layer<br/>(Length, Low-effort & Reject phrases)"]
    B -->|Passed| C["Stage 2: Technical Concept Matching<br/>(Anti-Verbosity & Factual Rubrics)"]
    B -->|Failed / Empty| F1["Score = 0 (Direct Rejection)"]
    
    A --> D["Stage 3: Algorithmic Complexity Audit<br/>(AST Big-O Parsing & Sandboxed Unit Tests)"]
    A --> E["Stage 4: Proctoring & Cadence Telemetry<br/>(Webcam Strikes, Tab Switches, Pauses)"]
    
    C --> G["Stage 5: Multi-Dimensional Aggregation<br/>(35/25/15/10/10/5 Weighted Rubric)"]
    D --> G
    E --> G
    
    G --> H["Standardized Output<br/>(Score Breakdown, Recommendation & Dossier)"]
```

---

## 2. Core Evaluation Stages

### Stage 1: Deterministic Hard Validation (`evaluation_service.py`)
Before LLM inference is initiated, candidate answers pass through an automated rejection layer:
- **Empty / Marker Sanitization**: Strips conversational markers (`[Initial Answer]`, `[Follow-up 1]`).
- **Low-Effort Rejection**: Answers containing skip tokens (*"idk"*, *"pass"*, *"no idea"*, *"can't answer"*) under a character limit receive an automated `score = 0`.
- **Word-Count Floor**: Submissions under 10 words receive an automatic zero without spending model compute.

### Stage 2: Concept-Rubric & Anti-Verbosity Engine (`llm_service.py`)
- **Anti-Verbosity Penalty**: Long-winded, circular, or textbook answers lacking concrete architectural trade-offs are explicitly penalized.
- **Key-Concept Coverage Ratio**: Questions extract core system mechanics (e.g. *fencing tokens, idempotency keys, distributed locks, TTL, write-ahead logging*). Scores require candidates to demonstrate comprehension of these mechanisms rather than keyword stuffing.
- **STAR Rubric Calibration**: Behavioral questions are scored on *Situation*, *Task*, *Action* (with emphasis on "I" vs "We" ownership), and *Result*.

### Stage 3: Algorithmic Complexity Analyzer (`coding_evaluator.py`)
Rather than solely relying on whether basic test cases pass, the coding evaluator statically inspects code using abstract syntax trees (AST) and regex heuristics:
1. **Loop Depth Traversal**:
   - `depth == 1` $\rightarrow$ $O(N)$ (or $O(N \log N)$ if sorting operations are detected).
   - `depth == 2` $\rightarrow$ $O(N^2)$.
   - `depth \ge 3` $\rightarrow$ $O(N^3+)$.
2. **Recursion & Auxiliary Space Tracking**:
   - Inspects self-referential call nodes and dynamic allocations to estimate auxiliary space ($O(1)$ vs $O(N)$).
3. **Suboptimal Penalty Enforcement**:
   - If an optimal solution requires $O(N)$ or $O(N \log N)$ and a brute-force $O(N^2)$ solution is submitted, **a 20% to 35% complexity penalty is applied and the score is capped at $\le 75$**, preventing unoptimized solutions from receiving top marks even if small unit tests pass.

### Stage 4: Proctoring & Cadence Integrity Adjustments
Integrity telemetry collected via on-device MediaPipe vision tracking and browser window listeners is evaluated during scoring:
- **Server-Authoritative Strikes**: Flags for webcam absence, multi-person presence, and fullscreen exits directly deduct from **Confidence** (-15 pts/strike) and **Communication** (-8 pts/strike).
- **Delivery Cadence**: Unnatural speech pauses or instant copy-paste injections are logged as signal anomalies and surfaced in the final recruiter dossier.

### Stage 5: Multi-Dimensional Weighted Aggregation
To eliminate uncalibrated LLM overall scores, the platform computes the final score using a strict mathematical formula aligned with the recruitment dashboard:

$$\begin{aligned}
\text{Overall Score} &= 0.35 \times \text{Technical Knowledge} \\
&+ 0.25 \times \text{Coding Ability} \\
&+ 0.15 \times \text{Problem Solving} \\
&+ 0.10 \times \text{Communication} \\
&+ 0.10 \times \text{Behavioral Traits} \\
&+ 0.05 \times \text{Confidence}
\end{aligned}$$

---

## 3. Calibrated Recommendation Thresholds

| Overall Score | Integrity Strikes | Recommendation Status | Action |
|:---:|:---:|:---:|:---|
| **$\ge 82$** | $< 2$ | `strongly_recommend` | Advance directly to final round / offer |
| **$68 - 81$** | $< 3$ | `recommend` | Proceed to team discussion |
| **$48 - 67$** | Any | `maybe` | Borderline; manual recruiter review suggested |
| **$< 48$** | Any (or $\ge 3$ strikes) | `not_recommend` | Does not meet technical or integrity benchmark |

---

## 4. Key Source Files

- **`backend/coding_evaluator.py`**: Multi-language test harnesses, output normalization, and AST Big-O complexity analyzer.
- **`backend/evaluation_service.py`**: Hard validation gates, rubric definitions, and deterministic formula aggregators.
- **`backend/llm_service.py`**: Anti-verbosity prompting, concept-rubric matching, and conversational transcript evaluation.
- **`backend/main.py`**: API endpoints (`/functions/v1/score-answers` and `/functions/v1/evaluate-interview`) that orchestrate database persistence, proctoring metrics, and candidate dossiers.
