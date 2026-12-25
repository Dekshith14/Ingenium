<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="frontend/public/brand/ingenium-dark-logo.svg" />
    <source media="(prefers-color-scheme: light)" srcset="frontend/public/brand/ingenium-light-logo.svg" />
    <img alt="Ingenium — Beyond Interviews. Discover Potential." src="frontend/public/brand/ingenium-dark-logo.svg" width="380" />
  </picture>
</p>

# Ingenium — AI-Powered Interview & Talent Intelligence Platform

[![FastAPI](https://img.shields.io/badge/FastAPI-0.100+-009688.svg?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com)
[![React](https://img.shields.io/badge/React-18+-61DAFB.svg?logo=react&logoColor=black)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.0+-3178C6.svg?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-15+-336791.svg?logo=postgresql&logoColor=white)](https://www.postgresql.org)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

> **Interview Smarter. Hire Better.**

Ingenium is an AI-powered recruitment and interview intelligence platform that automates candidate screening, technical interviews, behavioural assessments and coding evaluations, helping organisations make faster and more informed hiring decisions.

---

## 🎬 Product Demo

[![Ingenium Product Walkthrough](docs/media/ingenium-demo.gif)](./ingenium-product-video.mp4)

> **Full 1080p Narrated Walkthrough (64s, H.264 / AAC):** [Watch or Download `ingenium-product-video.mp4`](./ingenium-product-video.mp4)

<details>
<summary>Inline MP4 Player (supported markdown viewers)</summary>

<video src="./ingenium-product-video.mp4" controls width="100%" poster="docs/media/ingenium-poster.png">
  <a href="./ingenium-product-video.mp4">Download ingenium-product-video.mp4</a>
</video>

</details>

---

## 📑 Core Documentation

- **[Detailed Evaluation Engine Architecture](docs/EVALUATION_SYSTEM.md)**: Deep dive into the 5-stage evaluation pipeline, anti-verbosity filters, Big-O complexity enforcement, and weighted rubric mathematics.

---

## 🌟 Key Capabilities

- **Adaptive AI Technical Interviews**: Context-calibrated conversational interviews that dynamically follow up on candidates' architectural choices and real-time reasoning without script fatigue.
- **Sandboxed Coding Assessments**: Live multi-language code execution across Python, JavaScript, TypeScript, Java, and C++ with automated test-suite verification.
- **Algorithmic Complexity (Big-O) Enforcement**: Static AST and lexical analysis detecting nested loop depth and recursion, applying automated penalties to suboptimal brute-force solutions ($O(N^2)$ vs $O(N)$).
- **Advanced Proctoring & Integrity Monitoring**: On-device MediaPipe vision tracking for webcam absence, multi-person detection, tab switching, and fullscreen lock enforcement.
- **Evidence-Based Candidate Dossiers**: Objective scorecards with direct transcript citations, radar charts, and exportable executive summaries.
- **Strict Weighted Scoring Rubric**: Multi-dimensional scoring formula respecting:
  - Technical Knowledge: **35%**
  - Coding Ability: **25%**
  - Problem Solving: **15%**
  - Communication: **10%**
  - Behavioral Traits: **10%**
  - Confidence: **5%**

---

## 🛠️ Architecture & Tech Stack

```
AI_Interview_platform/
├── backend/                  # FastAPI Application
│   ├── main.py               # REST API routers, WebSockets & endpoints
│   ├── coding_evaluator.py   # Multi-language execution & Big-O AST analyzer
│   ├── evaluation_service.py # 5-stage structured evaluation pipeline
│   ├── llm_service.py        # LLM inference, rubric extraction & anti-verbosity
│   ├── proctoring.py         # Integrity monitoring logic & strike logs
│   ├── models.py             # SQLAlchemy async models & Pydantic schemas
│   └── database.py           # Async PostgreSQL connection pool
├── frontend/                 # Vite + React + TypeScript Application
│   ├── src/
│   │   ├── components/       # UI components & interactive landing simulators
│   │   ├── hooks/            # Custom hooks (proctoring, auth, audio, webcam)
│   │   ├── pages/            # Dashboard, Interview, Results & Candidate flows
│   │   └── lib/api.ts        # Typed backend API client
└── docs/                     # Engineering documentation
    └── EVALUATION_SYSTEM.md  # In-depth scoring engine specification
```

### Backend
- **Framework**: FastAPI (Python 3.10+)
- **Database**: PostgreSQL with SQLAlchemy Async Engine (`asyncpg`)
- **Language Models**: Groq / Gemini / OpenAI APIs with low-temperature structured JSON enforcement
- **Analysis**: Python AST traversal & regex lexers for Big-O complexity analysis

### Frontend
- **Framework**: React 18 with TypeScript and Vite
- **UI & Styling**: Tailwind CSS, Radix UI, Lucide Icons, Framer Motion
- **Visualizations**: Recharts (RadialBar, BarChart, RadarChart)
- **Computer Vision**: Google MediaPipe Face Mesh & Detection

---

## 🚀 Getting Started

### Prerequisites
- **Python**: 3.10 or higher
- **Node.js**: 18.0 or higher
- **PostgreSQL**: 14 or higher (or a cloud PostgreSQL instance)

---

### 1. Backend Setup

1. **Navigate to the backend directory and set up a virtual environment**:
   ```bash
   cd backend
   python -m venv .venv

   # Activate virtual environment
   # Windows:
   .venv\Scripts\activate
   # macOS/Linux:
   source .venv/bin/activate
   ```

2. **Install backend dependencies**:
   ```bash
   pip install -r requirements.txt
   ```

3. **Configure environment variables**:
   Create a `.env` file in the `backend/` directory with the following variables:
   ```env
   DATABASE_URL=postgresql://user:password@localhost:5432/interview_db
   SECRET_KEY=your_jwt_secret_key_here
   GROQ_API_KEY=your_groq_api_key_here
   GEMINI_API_KEY=your_gemini_api_key_here
   ENVIRONMENT=development
   ```

4. **Launch the backend server**:
   ```bash
   uvicorn main:app --reload --host 0.0.0.0 --port 8000
   ```
   The interactive Swagger documentation will be available at `http://localhost:8000/docs`.

---

### 2. Frontend Setup

1. **Navigate to the frontend directory**:
   ```bash
   cd frontend
   npm install or bun install
   ```

2. **Configure environment variables**:
   Create a `.env` file in the `frontend/` directory:
   ```env
   VITE_API_BASE_URL=http://localhost:8000
   ```

3. **Start the local development server**:
   ```bash
   npm run dev
   ```
   The application will be accessible at `http://localhost:8080` (or `http://localhost:5173`).

---

## 🧪 Testing & Verification

Run tests to verify the algorithmic complexity and scoring integrity:

```bash
# Test Big-O static complexity analyzer
python -c "from backend.coding_evaluator import CodingEvaluator; print(CodingEvaluator.analyze_complexity('for i in range(n):\n  for j in range(n):\n    pass', 'python'))"
```

---

## 🔒 Security & Privacy

- **Data Protection**: Candidate recordings and session transcripts are stored securely with scoped access tokens.
- **Anti-Cheat Verification**: Webcam frames are analyzed locally in the browser via WebAssembly (MediaPipe) to preserve candidate privacy, transmitting only cryptographically signed violation events to the backend.

---

## 📄 License

This project is licensed under the MIT License — see the [LICENSE](LICENSE) file for details.
