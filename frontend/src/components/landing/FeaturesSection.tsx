import React, { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Brain,
  ShieldCheck,
  Code2,
  Video,
  BarChart3,
  Bot,
  Sparkles,
  Zap,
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
  HelpCircle,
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
    accentGradient: "from-cyan-500/15 via-blue-500/10 to-transparent",
    borderClass: "hover:border-cyan-500/50",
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
    accentGradient: "from-blue-500/15 via-indigo-500/10 to-transparent",
    borderClass: "hover:border-blue-500/50",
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
    accentGradient: "from-emerald-500/15 via-teal-500/10 to-transparent",
    borderClass: "hover:border-emerald-500/50",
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
    accentGradient: "from-purple-500/15 via-pink-500/10 to-transparent",
    borderClass: "hover:border-purple-500/50",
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
    accentGradient: "from-pink-500/15 via-rose-500/10 to-transparent",
    borderClass: "hover:border-pink-500/50",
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
    accentGradient: "from-amber-500/15 via-orange-500/10 to-transparent",
    borderClass: "hover:border-amber-500/50",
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
    accentGradient: "from-teal-500/15 via-cyan-500/10 to-transparent",
    borderClass: "hover:border-teal-500/50",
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
    accentGradient: "from-indigo-500/15 via-purple-500/10 to-transparent",
    borderClass: "hover:border-indigo-500/50",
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
    <section id="features" className="relative pt-8 sm:pt-14 pb-20 sm:pb-32 overflow-hidden bg-background">
      {/* Background Ambience */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[350px] sm:w-[650px] md:w-[900px] h-[300px] sm:h-[500px] rounded-full bg-primary/5 blur-[120px] pointer-events-none" />

      <div className="container relative z-10 mx-auto px-4 max-w-6xl">
        {/* ─── Hero Headline & Positioning ─── */}
        <header className="text-center max-w-4xl mx-auto mb-12 sm:mb-20">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-semibold bg-primary/10 text-primary border border-primary/20 mb-5 shadow-sm"
          >
            <Sparkles className="w-3.5 h-3.5 text-primary" />
            <span>AI-Powered Technical Hiring Intelligence Platform</span>
          </motion.div>

          {/* Primary SEO H1 / Section Header */}
          <motion.h1
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ delay: 0.05 }}
            className="text-3xl sm:text-5xl md:text-6xl font-extrabold tracking-tight text-foreground mb-5 px-2 leading-[1.12]"
          >
            Hire Smarter. Screen Faster.{" "}
            <span className="bg-gradient-to-r from-cyan-400 via-teal-300 to-indigo-400 bg-clip-text text-transparent block sm:inline">
              Identify Exceptional Talent.
            </span>
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ delay: 0.1 }}
            className="text-sm sm:text-base md:text-xl text-muted-foreground leading-relaxed max-w-3xl mx-auto px-2 mb-8"
          >
            An AI-powered technical hiring intelligence platform that automates technical interviews, evaluates coding abilities, monitors interview integrity, and transforms candidate assessments into actionable hiring insights.
          </motion.p>

          {/* Key CTA Buttons */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ delay: 0.15 }}
            className="flex flex-col sm:flex-row items-center justify-center gap-3 sm:gap-4 px-2"
          >
            <Button
              variant="hero"
              size="lg"
              onClick={() => setDemoModalOpen(true)}
              className="w-full sm:w-auto h-11 px-7 text-xs sm:text-sm font-bold shadow-lg shadow-primary/20 gap-2 cursor-pointer"
            >
              <Calendar className="w-4 h-4" /> Book a Demo
            </Button>

            <Link to="/interview" className="w-full sm:w-auto">
              <Button
                variant="outline"
                size="lg"
                className="w-full sm:w-auto h-11 px-7 text-xs sm:text-sm font-semibold border-primary/40 hover:bg-primary/10 hover:text-primary gap-2"
              >
                <Zap className="w-4 h-4 text-primary" /> Start Screening Candidates
              </Button>
            </Link>

            <a href="#core-capabilities" className="w-full sm:w-auto">
              <Button
                variant="ghost"
                size="lg"
                className="w-full sm:w-auto h-11 px-5 text-xs sm:text-sm text-muted-foreground hover:text-foreground gap-1.5"
              >
                Explore Capabilities <ArrowRight className="w-3.5 h-3.5" />
              </Button>
            </a>
          </motion.div>

          {/* Social Proof & Outcomes Ticker */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4 mt-12 pt-8 border-t border-border/40 text-left">
            {[
              { stat: "85%+", label: "Reduction in Initial Screening Time", sub: "Senior engineers stay focused on shipping" },
              { stat: "100%", label: "Verified Candidate Integrity", sub: "Continuous face & tab-switch proctoring" },
              { stat: "5 Runtimes", label: "Multi-Language Code Sandbox", sub: "Python, JS, TS, Java, and C++" },
              { stat: "< 24h", label: "Recruiter Decision Turnaround", sub: "Instant AI scorecards & PDF dossiers" },
            ].map((metric, mi) => (
              <div key={mi} className="p-3.5 rounded-xl border border-border/40 bg-card/60 backdrop-blur-sm">
                <div className="text-xl sm:text-2xl font-extrabold font-mono text-primary">{metric.stat}</div>
                <div className="text-xs font-bold text-foreground mt-0.5 leading-snug">{metric.label}</div>
                <div className="text-[10px] text-muted-foreground mt-1 leading-tight">{metric.sub}</div>
              </div>
            ))}
          </div>
        </header>

        {/* ─── Category Filter Navigation ─── */}
        <div id="core-capabilities" className="mb-10 sm:mb-14 scroll-mt-24">
          <div className="text-center mb-6">
            <h2 className="text-xl sm:text-3xl font-extrabold tracking-tight text-foreground">
              End-to-End Technical Hiring Intelligence
            </h2>
            <p className="text-xs sm:text-sm text-muted-foreground mt-1 max-w-xl mx-auto">
              Everything your recruitment team needs to screen, test, monitor, and decide with evidence.
            </p>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none sm:justify-center sm:flex-wrap -mx-4 px-4 sm:mx-0 sm:px-0">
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
                className={`whitespace-nowrap px-4 py-2 rounded-full text-xs font-semibold transition-all duration-200 cursor-pointer shrink-0 active:scale-95 ${
                  activeCategory === cat.id
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "bg-secondary/60 text-muted-foreground hover:text-foreground hover:bg-secondary/90 border border-border/50"
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
        </div>

        {/* ─── Interactive Showcase: 8 Core Capabilities ─── */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-8 items-start mb-20 sm:mb-28">
          {/* Left: Capability List (7 Cols on desktop) */}
          <div className="lg:col-span-7 space-y-3">
            {filteredCapabilities.map((cap, i) => {
              const isSelected = selectedCapability.id === cap.id;
              const Icon = cap.icon;
              return (
                <motion.article
                  key={cap.id}
                  initial={{ opacity: 0, y: 14 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ delay: i * 0.03 }}
                  onClick={() => setSelectedCapability(cap)}
                  className={`group rounded-xl sm:rounded-2xl p-4 sm:p-5 border transition-all duration-300 cursor-pointer relative overflow-hidden backdrop-blur-xl ${
                    isSelected
                      ? "bg-gradient-to-r " + cap.accentGradient + " border-primary/60 shadow-lg shadow-primary/10"
                      : "feature-card-unselected bg-[#11141f]/70 border-border/40 hover:bg-[#161a29]/90 hover:border-border/80"
                  }`}
                >
                  <div className="flex items-start gap-3.5 sm:gap-4">
                    <div
                      className={`p-2.5 rounded-xl border transition-colors shrink-0 mt-0.5 ${
                        isSelected
                          ? "bg-primary text-primary-foreground border-primary"
                          : "bg-secondary/50 text-primary border-border/40 group-hover:border-primary/40"
                      }`}
                    >
                      <Icon className="w-4 h-4 sm:w-5 sm:h-5" />
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                          <h3 className="text-sm sm:text-base font-bold text-foreground leading-snug">
                            {cap.title}
                          </h3>
                          <Badge
                            variant="outline"
                            className="text-[9px] sm:text-[10px] px-2 py-0 border-primary/30 text-primary font-mono shrink-0"
                          >
                            {cap.badge}
                          </Badge>
                        </div>
                        <span className="text-[10px] text-muted-foreground font-mono shrink-0">0{i + 1}</span>
                      </div>

                      <p className="text-xs font-medium text-primary/90 mb-1 leading-snug">{cap.subhead}</p>
                      <p className="text-xs text-muted-foreground leading-relaxed line-clamp-2 sm:line-clamp-none">
                        {cap.description}
                      </p>

                      {isSelected && (
                        <motion.div
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: "auto" }}
                          className="mt-3 pt-3 border-t border-border/40 space-y-2.5"
                        >
                          <div className="p-2.5 rounded-lg bg-primary/10 border border-primary/20 text-[11px] text-foreground">
                            <strong className="text-primary font-semibold">Business Outcome: </strong>
                            {cap.businessOutcome}
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
                            {cap.highlights.map((h, hi) => (
                              <div key={hi} className="flex items-center gap-1.5 text-foreground/90 font-medium">
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                <span className="truncate">{h}</span>
                              </div>
                            ))}
                          </div>
                        </motion.div>
                      )}
                    </div>
                  </div>
                </motion.article>
              );
            })}
          </div>

          {/* Right: Dynamic Interactive Terminal / Visual Mockup (5 Cols on desktop) */}
          <aside className="lg:col-span-5 lg:sticky lg:top-24 mt-2 lg:mt-0">
            <div className="card-elevated rounded-2xl sm:rounded-3xl border border-border/60 bg-[#121524]/90 backdrop-blur-2xl p-4 sm:p-6 shadow-xl relative overflow-hidden">
              <div className="flex items-center justify-between border-b border-border/40 pb-3 mb-4">
                <div className="flex items-center gap-1.5">
                  <div className="h-2.5 w-2.5 rounded-full bg-rose-500/80" />
                  <div className="h-2.5 w-2.5 rounded-full bg-amber-500/80" />
                  <div className="h-2.5 w-2.5 rounded-full bg-emerald-500/80" />
                  <span className="text-[10px] sm:text-xs text-muted-foreground font-mono ml-2">
                    hiring.intelligence.console
                  </span>
                </div>
                <Badge
                  variant="outline"
                  className="text-[9px] sm:text-[10px] border-emerald-500/30 text-emerald-400 bg-emerald-500/10 font-mono"
                >
                  {selectedCapability.mockup.status}
                </Badge>
              </div>

              {/* Dynamic Viewport */}
              <AnimatePresence mode="wait">
                <motion.div
                  key={selectedCapability.id}
                  initial={{ opacity: 0, scale: 0.97 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.97 }}
                  transition={{ duration: 0.2 }}
                  className="space-y-4"
                >
                  <div className="aspect-[4/3] rounded-xl sm:rounded-2xl bg-[#090b14] border border-border/40 p-3.5 sm:p-4 relative overflow-hidden flex flex-col justify-between shadow-inner text-slate-200">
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
                    <h4 className="text-sm font-bold text-foreground">{selectedCapability.title}</h4>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      {selectedCapability.subhead} • Engineered for enterprise recruitment operations.
                    </p>
                  </div>

                  <div className="pt-1 flex items-center gap-3">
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
        <section className="mb-20 sm:mb-28 border-t border-border/40 pt-14 sm:pt-20">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <h2 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight">
              Built for Engineering Teams & Modern Talent Leaders
            </h2>
            <p className="text-xs sm:text-sm text-muted-foreground mt-2">
              Transform your engineering hiring from an ad-hoc calendar drain into a predictable, data-driven engine.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="p-6 rounded-2xl border border-border/50 bg-card/60 backdrop-blur-sm space-y-3">
              <div className="h-10 w-10 rounded-xl bg-cyan-500/10 text-cyan-400 flex items-center justify-center">
                <Clock className="w-5 h-5" />
              </div>
              <h3 className="text-base font-bold text-foreground">Save 85% on Engineering Hours</h3>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Stop forcing senior developers and tech leads to conduct repetitive initial screening calls. Let our adaptive agent test architectural fundamentals and sandbox code first.
              </p>
            </div>

            <div className="p-6 rounded-2xl border border-border/50 bg-card/60 backdrop-blur-sm space-y-3">
              <div className="h-10 w-10 rounded-xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <h3 className="text-base font-bold text-foreground">100% Anti-Cheat Defense</h3>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Weed out remote interview proxies, teleprompters, and ChatGPT paste jobs with real-time MediaPipe face tracking, tab interception, and server-verified strike counters.
              </p>
            </div>

            <div className="p-6 rounded-2xl border border-border/50 bg-card/60 backdrop-blur-sm space-y-3">
              <div className="h-10 w-10 rounded-xl bg-purple-500/10 text-purple-400 flex items-center justify-center">
                <Scale className="w-5 h-5" />
              </div>
              <h3 className="text-base font-bold text-foreground">Evidence-Based Decisions</h3>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Replace subjective gut feelings with calibrated, weighted rubrics tied directly to timestamped video replays and verbatim answer citations that hiring managers trust.
              </p>
            </div>
          </div>
        </section>

        {/* ─── SEO FAQ Section ─── */}
        <section className="mb-20 sm:mb-28 border-t border-border/40 pt-14 sm:pt-20">
          <div className="text-center max-w-2xl mx-auto mb-10">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-secondary/80 text-foreground mb-3">
              <HelpCircle className="w-3.5 h-3.5 text-primary" /> Frequently Asked Questions
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight">
              Everything You Need to Know About Technical Hiring Intelligence
            </h2>
            <p className="text-xs sm:text-sm text-muted-foreground mt-2">
              Common questions answered for hiring managers, recruiters, and engineering leaders.
            </p>
          </div>

          <div className="max-w-3xl mx-auto">
            <Accordion type="single" collapsible className="w-full space-y-3">
              {FAQ_ITEMS.map((item, idx) => (
                <AccordionItem
                  key={idx}
                  value={`faq-${idx}`}
                  className="border border-border/50 rounded-xl px-4 sm:px-5 bg-card/50 backdrop-blur-sm data-[state=open]:border-primary/40 transition-colors"
                >
                  <AccordionTrigger className="text-left text-xs sm:text-sm font-bold text-foreground py-4 hover:no-underline hover:text-primary">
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
        <section className="rounded-3xl border border-primary/30 bg-gradient-to-br from-primary/10 via-secondary/40 to-background p-8 sm:p-14 text-center relative overflow-hidden shadow-2xl">
          <div className="max-w-2xl mx-auto space-y-5 relative z-10">
            <Badge variant="outline" className="text-xs px-3 py-1 border-primary/40 text-primary bg-primary/10 font-semibold">
              Ready to Transform Your Engineering Hiring?
            </Badge>

            <h2 className="text-2xl sm:text-4xl md:text-5xl font-extrabold text-foreground tracking-tight leading-tight">
              Start Screening Better Engineers in Minutes.
            </h2>

            <p className="text-xs sm:text-base text-muted-foreground leading-relaxed">
              Join forward-thinking engineering organizations using InterviewAI to automate technical rounds, verify candidate integrity, and make fast, evidence-based hires.
            </p>

            <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3 sm:gap-4">
              <Button
                variant="hero"
                size="lg"
                onClick={() => setDemoModalOpen(true)}
                className="w-full sm:w-auto h-11 px-8 text-xs sm:text-sm font-bold shadow-lg shadow-primary/25 gap-2 cursor-pointer"
              >
                <Calendar className="w-4 h-4" /> Book a Demo
              </Button>

              <Link to="/interview" className="w-full sm:w-auto">
                <Button
                  variant="outline"
                  size="lg"
                  className="w-full sm:w-auto h-11 px-8 text-xs sm:text-sm font-semibold border-primary/40 hover:bg-primary/10 hover:text-primary gap-2"
                >
                  Start Screening Now <ArrowRight className="w-4 h-4" />
                </Button>
              </Link>
            </div>

            <p className="text-[11px] text-muted-foreground pt-1">
              ✓ 100% Free Trial Available • ✓ No Credit Card Required • ✓ Setup in 60 Seconds
            </p>
          </div>
        </section>
      </div>

      {/* Book Demo Modal */}
      <BookDemoModal open={demoModalOpen} onOpenChange={setDemoModalOpen} />
    </section>
  );
}

export default FeaturesSection;
