import React, { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Brain,
  ShieldCheck,
  Code2,
  Video,
  BarChart3,
  Mic,
  Eye,
  CheckCircle2,
  Lock,
  Layers,
  ArrowRight,
  TrendingUp,
  FileCheck2,
  Play,
  Calendar,
  Building2,
  Users2,
  Search,
  Scale,
  Award,
  ShieldAlert,
  ChevronRight,
  Github,
  Cpu,
  Clock,
  Briefcase,
} from "lucide-react";
import { Link } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { BookDemoModal } from "@/components/landing/BookDemoModal";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { ProctoringVideoMockup } from "@/components/landing/ProctoringVideoMockup";
import { RecruiterConsoleMockup } from "@/components/landing/RecruiterConsoleMockup";
import { CodeRunnerMockup } from "@/components/landing/CodeRunnerMockup";
import { AdaptiveInterviewMockup } from "@/components/landing/AdaptiveInterviewMockup";
import { ExecutiveDossierMockup } from "@/components/landing/ExecutiveDossierMockup";
import { SkillIntelligenceMockup } from "@/components/landing/SkillIntelligenceMockup";

interface CoreCapability {
  id: string;
  category: "interviews" | "assessments" | "integrity" | "intelligence";
  title: string;
  badge: string;
  subhead: string;
  description: string;
  businessOutcome: string;
  icon: any;
  accentGradient: string;
  borderClass: string;
  metrics: { label: string; value: string };
  highlights: string[];
  mockup: {
    type: "adaptive" | "sandbox" | "proctoring" | "evaluation" | "dossier" | "skillGraph" | "jdImport" | "analytics";
    title: string;
    status: string;
  };
}

const CORE_CAPABILITIES: CoreCapability[] = [
  {
    id: "adaptive-interviews",
    category: "interviews",
    title: "Adaptive AI Technical Interviews",
    badge: "Strict 1-Follow-Up Max",
    subhead: "Context-calibrated conversational depth without script fatigue",
    description:
      "Conduct structured, dynamic technical discussions that adapt in real time to the candidate's answers. The adaptive brain strictly caps follow-ups to 1 strategic probe per topic, preventing endless questioning loops while thoroughly testing architectural depth.",
    businessOutcome: "Save 4+ engineering hours per applicant by automating first-round technical screening with human-level dialogue.",
    icon: Brain,
    accentGradient: "from-primary/15 via-primary/5 to-transparent",
    borderClass: "hover:border-primary/50",
    metrics: { label: "Screening Turnaround", value: "< 24 Hours" },
    highlights: [
      "Dynamic difficulty calibration (Easy, Medium, Hard)",
      "Strict 1-strategic-follow-up policy keeps pacing sharp",
      "Real-time transcript editor & candidate voice response confirmation",
      "Eliminates duplicate questioning via historical session memory",
    ],
    mockup: {
      type: "adaptive",
      title: "Adaptive Interview Engine",
      status: "Calibrating Difficulty: L5 Senior",
    },
  },
  {
    id: "coding-assessments",
    category: "assessments",
    title: "Intelligent Coding Assessments",
    badge: "Multi-Language Sandbox",
    subhead: "Live compilation across Python, JavaScript, TypeScript, Java & C++",
    description:
      "Evaluate real-world engineering problem-solving with automated sandboxed test harnesses. Run hidden benchmark test suites, measure algorithmic time complexity, and inspect candidate solution code without leaving the recruiter console.",
    businessOutcome: "Eliminate false positives from resume keywords by verifying hands-on coding execution and edge-case handling.",
    icon: Code2,
    accentGradient: "from-primary/15 via-primary/5 to-transparent",
    borderClass: "hover:border-primary/50",
    metrics: { label: "Test Accuracy", value: "100% Deterministic" },
    highlights: [
      "Support for 5 core industry languages with instant compilation",
      "Hidden benchmark evaluation suites with custom I/O injection",
      "Algorithmic runtime metrics and edge-case pass/fail rates",
      "Integrated Monaco code workspace with syntax validation",
    ],
    mockup: {
      type: "sandbox",
      title: "Multi-Language Code Runner",
      status: "12 / 12 Test Cases Passed",
    },
  },
  {
    id: "proctoring-integrity",
    category: "integrity",
    title: "Advanced Interview Proctoring & Integrity Monitoring",
    badge: "Server-Authoritative Strikes",
    subhead: "Real-time webcam absence, multi-face alerts, and fullscreen lockdown",
    description:
      "Defend your hiring pipeline against proxies, teleprompters, and unauthorized assistance. On-device MediaPipe vision tracks candidate presence, flags absence within 2.5 seconds, detects auxiliary individuals, and records persistent video streams for tamper-proof audits.",
    businessOutcome: "Ensure 100% candidate identity authenticity for remote and distributed engineering hires.",
    icon: ShieldCheck,
    accentGradient: "from-primary/15 via-primary/5 to-transparent",
    borderClass: "hover:border-primary/50",
    metrics: { label: "Cheating Defense", value: "Multi-Signal Audit" },
    highlights: [
      "Client-side face presence & absence timer (2.5s strike threshold)",
      "Multi-face detection flags unauthorized collaborators in room",
      "Browser focus, tab-switch interception, and fullscreen enforcement",
      "Persistent floating HUD that survives minimizes and tab toggling",
    ],
    mockup: {
      type: "proctoring",
      title: "Real-Time Integrity Monitor",
      status: "Live Stream: 0 Strikes Logged",
    },
  },
  {
    id: "evidence-evaluation",
    category: "intelligence",
    title: "Evidence-Based AI Candidate Evaluation",
    badge: "Enterprise Rubric",
    subhead: "Multi-dimensional scoring with objective transcript citations",
    description:
      "Eliminate interviewer bias with weighted rubrics across technical competency (35%), coding problem-solving (25%), architectural reasoning (15%), communication clarity (10%), behavioral ownership (10%), and confidence (5%). Every rating links directly to verbatim answers.",
    businessOutcome: "Standardize evaluation criteria across hiring managers, building defensible, auditable talent decisions.",
    icon: Scale,
    accentGradient: "from-primary/15 via-primary/5 to-transparent",
    borderClass: "hover:border-primary/50",
    metrics: { label: "Interviewer Consistency", value: "Objective Rubric" },
    highlights: [
      "Transparent 6-category weighted scoring matrix",
      "Automated hiring recommendation flags: Strong Hire, Hire, Review, Reject",
      "Emotional tone, engagement metrics, and filler-word detection",
      "Zero hallucinatory scores: all insights grounded in captured responses",
    ],
    mockup: {
      type: "evaluation",
      title: "Weighted Evaluation Matrix",
      status: "Score: 88/100 • Hire Recommended",
    },
  },
  {
    id: "hiring-dossiers",
    category: "intelligence",
    title: "AI-Powered Hiring Dossiers & Video Playback",
    badge: "Executive 1-Pager",
    subhead: "Side-by-side performance scores, session recordings, and exportable PDFs",
    description:
      "Equip hiring managers and VPs of Engineering with decisive 1-page executive summaries. Watch full candidate video recordings with timestamped integrity audit markers alongside automated strengths and architecture weakness breakdowns.",
    businessOutcome: "Accelerate final-round debriefs from hours of committee debate to a 5-minute dossier review.",
    icon: FileCheck2,
    accentGradient: "from-primary/15 via-primary/5 to-transparent",
    borderClass: "hover:border-primary/50",
    metrics: { label: "Debrief Speed", value: "5-Min Review" },
    highlights: [
      "Embedded in-dashboard video playback with scrub controls",
      "Chronological integrity timeline markers linking directly to events",
      "1-click exportable PDF dossiers for cross-department executive reviews",
      "Direct comparison against configurable role cutoffs (e.g., 60% passing mark)",
    ],
    mockup: {
      type: "dossier",
      title: "Executive Candidate Dossier",
      status: "PDF Export Ready • 1080p WebM",
    },
  },
  {
    id: "skill-intelligence",
    category: "intelligence",
    title: "Candidate Skill Intelligence & Competency Graphs",
    badge: "Granular Profiling",
    subhead: "Interactive visual skill maps generated from transcript insights",
    description:
      "Map candidate answers directly against required job competencies. Identify architectural mastery versus surface-level familiarity across languages, distributed databases, cloud primitives, and design patterns.",
    businessOutcome: "Gain immediate visibility into candidates' real architectural strengths and knowledge gaps before on-site rounds.",
    icon: BarChart3,
    accentGradient: "from-primary/15 via-primary/5 to-transparent",
    borderClass: "hover:border-primary/50",
    metrics: { label: "Competency Mapping", value: "Skill-Level Depth" },
    highlights: [
      "Visual proficiency breakdown from beginner syntax to production architecture",
      "Side-by-side competency comparisons against job requirement benchmarks",
      "Flagged depth indicators for system performance and concurrency",
      "Historical skill development tracking across candidate pipelines",
    ],
    mockup: {
      type: "skillGraph",
      title: "Skill Competency Profile",
      status: "Distributed Systems: 92% Mastery",
    },
  },
  {
    id: "jd-github-import",
    category: "assessments",
    title: "GitHub & Job Description-Based Interview Generation",
    badge: "Instant Role Tailoring",
    subhead: "Extract required competencies from any JD or candidate repo in seconds",
    description:
      "Never write an interview question from scratch again. Upload a PDF/DOCX Job Description or paste role parameters to automatically synthesize calibrated technical questions, coding challenges, and custom evaluation prompts tailored to your tech stack.",
    businessOutcome: "Launch bespoke, role-specific technical screens for new requisitions in under 60 seconds.",
    icon: Github,
    accentGradient: "from-primary/15 via-primary/5 to-transparent",
    borderClass: "hover:border-primary/50",
    metrics: { label: "Role Setup Time", value: "< 60 Seconds" },
    highlights: [
      "Automated skill extraction from unstructured Job Descriptions",
      "Instant generation of algorithmic and architectural problem statements",
      "Custom instructions banner for company-specific architectural focus",
      "Configurable availability scheduling windows with strict time slots",
    ],
    mockup: {
      type: "jdImport",
      title: "Role Specification Parser",
      status: "Extracted 6 Skills • Generated 4 Rounds",
    },
  },
  {
    id: "recruiter-analytics",
    category: "intelligence",
    title: "Recruiter Analytics & Hiring Pipeline Insights",
    badge: "Operational Clarity",
    subhead: "Centralized funnel tracking, status monitoring, and candidate management",
    description:
      "Oversee your entire technical evaluation funnel from one command center. Monitor real-time statuses (Link Created, In Progress, Auto-Submitted, Completed), search by role or candidate name, and trigger instant 1-click re-scoring.",
    businessOutcome: "Prevent candidate drop-off and eliminate screening bottlenecks across multi-role technical pipelines.",
    icon: TrendingUp,
    accentGradient: "from-primary/15 via-primary/5 to-transparent",
    borderClass: "hover:border-primary/50",
    metrics: { label: "Recruiter Efficiency", value: "3x Pipeline Velocity" },
    highlights: [
      "Real-time pipeline metrics: Pending, In Progress, Completed, Auto-Submitted",
      "Instant copy candidate interview invites with tokenized security",
      "Automated interview timer management with graceful auto-submission",
      "Quick-search and multi-criteria candidate filtering",
    ],
    mockup: {
      type: "analytics",
      title: "Talent Operations Console",
      status: "Active Funnel: 124 Candidates",
    },
  },
];

const FAQ_ITEMS = [
  {
    question: "How does the AI technical interview platform prevent candidate cheating and proxies?",
    answer:
      "Our platform deploys a multi-layered proctoring engine running client-side MediaPipe computer vision. It enforces full-screen lockdown, intercepts tab switching, logs blurred focus windows, verifies candidate face presence with an automated 2.5-second absence timer, and alerts if auxiliary individuals enter the camera frame. In addition, full webcam sessions are recorded and surfaced in the recruiter dashboard with timestamped violation audits.",
  },
  {
    question: "Can we customize coding problems and evaluation rubrics for specific engineering roles?",
    answer:
      "Yes. You can paste any Job Description or upload standard CSV/PDF templates to automatically generate calibrated coding challenges and architectural discussion prompts. You can also author custom coding problems with bespoke hidden unit tests, adjust language choices (Python, JavaScript, TypeScript, Java, C++), and enforce custom passing score cutoffs (e.g., 60%, 75%).",
  },
  {
    question: "How does the adaptive interview engine maintain a natural, conversational pace?",
    answer:
      "Unlike rigid questionnaire bots, our adaptive engine conducts a realistic technical dialogue. It calibrates question difficulty dynamically based on candidate explanations and enforces a strict 1-follow-up policy per topic. This probe tests whether the candidate genuinely understands underlying systems or is reciting surface-level trivia, without dragging the session into repetitive loops.",
  },
  {
    question: "What technical evidence do hiring managers receive after an interview?",
    answer:
      "Hiring managers receive an exportable, 1-page Executive Hiring Dossier containing a 6-category weighted score (technical knowledge, coding problem-solving, architectural reasoning, communication, behavioral ownership, and confidence), an overall Hire/No-Hire recommendation, verbatim transcript citations, full source code and unit test execution metrics, and an embedded video recording with auditable violation markers.",
  },
  {
    question: "Does the platform integrate with our existing recruiter workflows?",
    answer:
      "Yes. Recruiters can generate secure, tokenized interview links for candidate invitations with a single click, define strict schedule availability windows (e.g., IST/UTC slot openings and expiration), and manage hundreds of concurrent applicants through the Recruiter Dashboard without manual test dispatching.",
  },
  {
    question: "What programming languages are supported in the live coding sandbox?",
    answer:
      "The integrated sandbox supports Python (3.10), JavaScript (Node.js 18), TypeScript (5.0), Java (OpenJDK 15), and C++ (G++ 10). Code is executed securely in an isolated runner with strict 10-second timeout guards to prevent memory leaks and infinite loops.",
  },
];

export function FeaturesSection() {
  const [activeCategory, setActiveCategory] = useState<string>("all");
  const [selectedCapability, setSelectedCapability] = useState<CoreCapability>(CORE_CAPABILITIES[0]);
  const [demoModalOpen, setDemoModalOpen] = useState(false);

  const filteredCapabilities =
    activeCategory === "all"
      ? CORE_CAPABILITIES
      : CORE_CAPABILITIES.filter((c) => c.category === activeCategory);

  return (
    <section id="features" className="relative pt-10 sm:pt-16 pb-20 sm:pb-28 bg-background">
      <div className="container relative z-10 mx-auto px-4 max-w-6xl">
        {/* ─── Asymmetric Hero: Editorial Value Prop + Live Product Frame ─── */}
        <header className="mb-16 sm:mb-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35 }}
              className="lg:col-span-6 space-y-5 text-left"
            >
              <p className="text-xs font-mono text-muted-foreground">
                Ingenium · Technical interview platform
              </p>

              <h1 className="text-3xl sm:text-4xl lg:text-5xl font-semibold tracking-[-0.025em] text-foreground leading-[1.12]">
                Technical screening built on live code, voice, and integrity checks
              </h1>

              <p className="text-sm sm:text-base text-muted-foreground leading-relaxed max-w-xl">
                Run adaptive technical interviews, execute five-language coding challenges, and compare shortlisted engineers with verified proctoring replays.
              </p>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
                <Link to="/interview" className="w-full sm:w-auto">
                  <Button
                    variant="hero"
                    size="lg"
                    className="w-full sm:w-auto h-11 px-6 text-sm font-medium gap-2 cursor-pointer"
                  >
                    Start screening <ArrowRight className="w-4 h-4" strokeWidth={1.5} />
                  </Button>
                </Link>

                <Button
                  variant="heroOutline"
                  size="lg"
                  onClick={() => setDemoModalOpen(true)}
                  className="w-full sm:w-auto h-11 px-6 text-sm font-medium gap-2 cursor-pointer"
                >
                  <Calendar className="w-4 h-4" strokeWidth={1.5} /> Book a demo
                </Button>
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.08 }}
              className="lg:col-span-6"
            >
              <div className="rounded-2xl border border-border/80 bg-card p-4 sm:p-5">
                <div className="flex items-center justify-between gap-3 border-b border-border/60 pb-3 mb-4">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="h-2 w-2 rounded-full bg-emerald-500 shrink-0" />
                    <span className="text-xs text-muted-foreground font-mono truncate">
                      live.interview.session
                    </span>
                  </div>
                  <span className="text-[11px] text-muted-foreground font-mono tabular-nums whitespace-nowrap">
                    Strict 1 follow-up · Proctoring active
                  </span>
                </div>
                <div className="rounded-xl bg-[#1e1d22] border border-white/10 p-4">
                  <AdaptiveInterviewMockup />
                </div>
              </div>
            </motion.div>
          </div>

          {/* Quiet Baseline Metrics Strip */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-6 mt-12 pt-8 border-t border-border/50 text-left">
            {[
              { stat: "6 categories", label: "Weighted scoring rubric", sub: "Grounded in verbatim transcripts" },
              { stat: "5 runtimes", label: "Sandboxed code execution", sub: "Python, JS, TS, Java, and C++" },
              { stat: "2.5s guard", label: "MediaPipe vision proctoring", sub: "Face presence and tab audit trail" },
              { stat: "< 60s setup", label: "Role calibration from JD", sub: "Generates questions and test cases" },
            ].map((metric, mi) => (
              <div key={mi} className="space-y-1">
                <div className="text-lg sm:text-xl font-semibold font-mono tabular-nums text-foreground dark:text-primary">
                  {metric.stat}
                </div>
                <div className="text-xs font-medium text-foreground">{metric.label}</div>
                <div className="text-xs text-muted-foreground">{metric.sub}</div>
              </div>
            ))}
          </div>
        </header>

        {/* ─── Category Filter Navigation ─── */}
        <div id="core-capabilities" className="mb-10 sm:mb-14 scroll-mt-24">
          <div className="text-left max-w-2xl mb-6">
            <h2 className="text-xl sm:text-3xl font-semibold tracking-tight text-foreground">
              End-to-end technical hiring intelligence
            </h2>
            <p className="text-xs sm:text-sm text-muted-foreground mt-1.5">
              Everything your engineering hiring team needs to screen, test, monitor, and compare candidates with evidence.
            </p>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none sm:flex-wrap -mx-4 px-4 sm:mx-0 sm:px-0">
            {[
              { id: "all", label: "All Capabilities (8)" },
              { id: "interviews", label: "Adaptive AI Interviews" },
              { id: "assessments", label: "Coding & JD Import" },
              { id: "integrity", label: "Proctoring & Anti-Cheat" },
              { id: "intelligence", label: "Dossiers & Analytics" },
            ].map((cat) => (
              <button
                key={cat.id}
                onClick={() => setActiveCategory(cat.id)}
                className={`whitespace-nowrap px-4 py-2 rounded-lg text-xs font-medium transition-colors duration-150 cursor-pointer shrink-0 ${
                  activeCategory === cat.id
                    ? "bg-primary text-primary-foreground"
                    : "bg-secondary/70 text-muted-foreground hover:text-foreground hover:bg-secondary border border-border/60"
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
        </div>

        {/* ─── Interactive Showcase: 8 Core Capabilities ─── */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start mb-20 sm:mb-28">
          {/* Left: Capability List (7 Cols on desktop) */}
          <div className="lg:col-span-7 space-y-3">
            {filteredCapabilities.map((cap, i) => {
              const isSelected = selectedCapability.id === cap.id;
              const Icon = cap.icon;
              return (
                <article
                  key={cap.id}
                  onClick={() => setSelectedCapability(cap)}
                  className={`group rounded-xl p-5 border transition-colors duration-150 cursor-pointer ${
                    isSelected
                      ? "bg-card border-foreground/40 dark:border-primary/60 shadow-sm"
                      : "feature-card-unselected bg-card/60 border-border/60 hover:bg-card hover:border-border"
                  }`}
                >
                  <div className="flex items-start gap-4">
                    <div
                      className={`w-9 h-9 rounded-lg border flex items-center justify-center transition-colors shrink-0 mt-0.5 ${
                        isSelected
                          ? "bg-primary text-primary-foreground border-primary"
                          : "bg-secondary text-muted-foreground border-border/60 group-hover:text-foreground"
                      }`}
                    >
                      <Icon className="w-4 h-4" strokeWidth={1.5} />
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-3 mb-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm sm:text-base font-semibold text-foreground leading-snug">
                            {cap.title}
                          </h3>
                          <Badge
                            variant="secondary"
                            className="text-[11px] px-2 py-0.5 rounded-md font-mono font-normal text-muted-foreground shrink-0"
                          >
                            {cap.badge}
                          </Badge>
                        </div>
                        <span className="text-[11px] text-muted-foreground font-mono tabular-nums shrink-0">
                          0{i + 1}
                        </span>
                      </div>

                      <p className="text-xs font-medium text-foreground/80 mb-1.5 leading-snug">
                        {cap.subhead}
                      </p>
                      <p className="text-xs text-muted-foreground leading-relaxed line-clamp-2 sm:line-clamp-none">
                        {cap.description}
                      </p>

                      {isSelected && (
                        <div className="mt-4 pt-4 border-t border-border/60 space-y-3">
                          <div className="pl-3 border-l-2 border-primary text-xs text-muted-foreground leading-relaxed">
                            <span className="text-foreground font-medium">Business outcome: </span>
                            {cap.businessOutcome}
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 text-xs">
                            {cap.highlights.map((h, hi) => (
                              <div key={hi} className="flex items-start gap-2 text-foreground/85">
                                <CheckCircle2 className="w-3.5 h-3.5 text-muted-foreground shrink-0 mt-0.5" strokeWidth={1.5} />
                                <span className="leading-snug">{h}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Right: Dynamic Interactive Console (5 Cols on desktop) */}
          <aside className="lg:col-span-5 lg:sticky lg:top-24 mt-2 lg:mt-0">
            <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
              <div className="flex items-center justify-between gap-3 border-b border-border/60 pb-3 mb-4">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="h-2 w-2 rounded-full bg-emerald-500 shrink-0" />
                  <span className="text-xs text-muted-foreground font-mono truncate">
                    hiring.intelligence.console
                  </span>
                </div>
                <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-mono whitespace-nowrap shrink-0">
                  {selectedCapability.mockup.status}
                </span>
              </div>

              {/* Dynamic Viewport */}
              <AnimatePresence mode="wait">
                <motion.div
                  key={selectedCapability.id}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.15 }}
                  className="space-y-4"
                >
                  <div className="rounded-xl bg-[#1e1d22] border border-white/10 p-4 min-h-[320px] flex flex-col justify-between text-[#F8F7F3]">
                    {/* 1. Adaptive AI Technical Interview Mockup */}
                    {selectedCapability.mockup.type === "adaptive" && (
                      <AdaptiveInterviewMockup />
                    )}

                    {/* 2. Live Multi-Language Code Runner Mockup */}
                    {selectedCapability.mockup.type === "sandbox" && (
                      <CodeRunnerMockup />
                    )}

                    {/* 3. Real-Time Anti-Cheat & Webcam Proctoring Mockup */}
                    {selectedCapability.mockup.type === "proctoring" && (
                      <ProctoringVideoMockup statusText={selectedCapability.mockup.status} />
                    )}

                    {/* 4. Weighted Competency Evaluation Mockup */}
                    {selectedCapability.mockup.type === "evaluation" && (
                      <ExecutiveDossierMockup />
                    )}

                    {/* 5. Executive Hiring Dossier & Video Playback */}
                    {selectedCapability.mockup.type === "dossier" && (
                      <ExecutiveDossierMockup />
                    )}

                    {/* 6. Candidate Skill Intelligence & Competency Graphs */}
                    {selectedCapability.mockup.type === "skillGraph" && (
                      <SkillIntelligenceMockup mode="skillGraph" />
                    )}

                    {/* 7. Role Specification & JD Parser */}
                    {selectedCapability.mockup.type === "jdImport" && (
                      <SkillIntelligenceMockup mode="jdImport" />
                    )}

                    {/* 8. Recruiter Pipeline Operations Funnel */}
                    {selectedCapability.mockup.type === "analytics" && (
                      <RecruiterConsoleMockup />
                    )}
                  </div>

                  <div className="space-y-1">
                    <h4 className="text-sm font-semibold text-foreground">{selectedCapability.title}</h4>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      {selectedCapability.subhead} · Engineered for enterprise recruitment operations.
                    </p>
                  </div>

                  <div className="pt-1">
                    <Button
                      variant="hero"
                      size="sm"
                      onClick={() => setDemoModalOpen(true)}
                      className="w-full text-xs font-semibold h-9 gap-1.5 cursor-pointer"
                    >
                      Book a Live Walkthrough <ArrowRight className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </motion.div>
              </AnimatePresence>
            </div>
          </aside>
        </div>

        {/* ─── Business Outcomes & Hiring Impact ─── */}
        <section className="mb-20 sm:mb-24 border-t border-border/50 pt-14 sm:pt-20">
          <div className="max-w-2xl mb-10">
            <h2 className="text-2xl sm:text-3xl font-semibold text-foreground tracking-tight">
              Built for engineering teams and talent leaders
            </h2>
            <p className="text-xs sm:text-sm text-muted-foreground mt-2">
              Replace ad-hoc first-round phone screens with calibrated technical evaluation and auditable dossiers.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="p-6 rounded-xl border border-border/60 bg-card space-y-3">
              <div className="h-9 w-9 rounded-lg border border-border/60 bg-secondary text-muted-foreground flex items-center justify-center">
                <Clock className="w-4 h-4" strokeWidth={1.5} />
              </div>
              <h3 className="text-base font-semibold text-foreground">Protect senior engineering time</h3>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Automate repetitive initial screening calls so staff engineers only join interviews with candidates who already passed conceptual and sandbox benchmarks.
              </p>
            </div>

            <div className="p-6 rounded-xl border border-border/60 bg-card space-y-3">
              <div className="h-9 w-9 rounded-lg border border-border/60 bg-secondary text-muted-foreground flex items-center justify-center">
                <ShieldAlert className="w-4 h-4" strokeWidth={1.5} />
              </div>
              <h3 className="text-base font-semibold text-foreground">Server-verified integrity trails</h3>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Detect face absence, auxiliary individuals, and tab switching locally with MediaPipe, paired with timestamped video jump-links and snapshots.
              </p>
            </div>

            <div className="p-6 rounded-xl border border-border/60 bg-card space-y-3">
              <div className="h-9 w-9 rounded-lg border border-border/60 bg-secondary text-muted-foreground flex items-center justify-center">
                <Scale className="w-4 h-4" strokeWidth={1.5} />
              </div>
              <h3 className="text-base font-semibold text-foreground">Calibrated hiring comparisons</h3>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Compare candidates side-by-side across rubric scores, hidden test-case pass rates, and proctoring strikes using printable dossiers and CSV exports.
              </p>
            </div>
          </div>
        </section>

        {/* ─── FAQ Section ─── */}
        <section className="mb-20 sm:mb-24 border-t border-border/50 pt-14 sm:pt-20">
          <div className="max-w-2xl mb-8">
            <h2 className="text-2xl sm:text-3xl font-semibold text-foreground tracking-tight">
              Frequently asked questions
            </h2>
            <p className="text-xs sm:text-sm text-muted-foreground mt-2">
              Details on proctoring, coding sandboxes, rubrics, and recruiter workflows.
            </p>
          </div>

          <div className="max-w-3xl">
            <Accordion type="single" collapsible className="w-full space-y-3">
              {FAQ_ITEMS.map((item, idx) => (
                <AccordionItem
                  key={idx}
                  value={`faq-${idx}`}
                  className="border border-border/60 rounded-xl px-4 sm:px-5 bg-card data-[state=open]:border-foreground/30 dark:data-[state=open]:border-primary/40 transition-colors"
                >
                  <AccordionTrigger className="text-left text-xs sm:text-sm font-medium text-foreground py-4 hover:no-underline">
                    {item.question}
                  </AccordionTrigger>
                  <AccordionContent className="text-xs sm:text-sm text-muted-foreground leading-relaxed pt-1 pb-4">
                    {item.answer}
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </div>
        </section>

        {/* ─── Final Conversion Section ─── */}
        <section className="rounded-2xl border border-border/70 bg-card p-8 sm:p-12">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="max-w-xl space-y-2">
              <h2 className="text-2xl sm:text-3xl font-semibold text-foreground tracking-tight">
                Launch your first technical assessment in minutes
              </h2>
              <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                Paste a job description, configure coding challenges and proctoring rules, and send a candidate link directly from your workspace.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
              <Button
                variant="hero"
                size="lg"
                onClick={() => setDemoModalOpen(true)}
                className="h-11 px-6 text-sm font-medium gap-2 cursor-pointer"
              >
                <Calendar className="w-4 h-4" strokeWidth={1.5} /> Book a demo
              </Button>

              <Link to="/interview">
                <Button
                  variant="heroOutline"
                  size="lg"
                  className="w-full sm:w-auto h-11 px-6 text-sm font-medium gap-2"
                >
                  Start screening <ArrowRight className="w-4 h-4" strokeWidth={1.5} />
                </Button>
              </Link>
            </div>
          </div>
        </section>
      </div>

      {/* Book Demo Modal */}
      <BookDemoModal open={demoModalOpen} onOpenChange={setDemoModalOpen} />
    </section>
  );
}

export default FeaturesSection;
