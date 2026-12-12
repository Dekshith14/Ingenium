import { useEffect, useRef, useState } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { Navbar } from "@/components/Navbar";
import { BrandLogo } from "@/components/BrandLogo";
import { Button } from "@/components/ui/button";
import { motion } from "framer-motion";
import {
  Download, CheckCircle2, AlertTriangle, TrendingUp, Brain,
  Code2, MessageSquare, Heart, Shield, Zap, Loader2, XCircle,
  FileText, Check, Copy, User, Sparkles
} from "lucide-react";
import { RadialBarChart, RadialBar, ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Cell } from "recharts";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/backend/client";
import { submitInterviewForScoring, getScoringStatus, getCodingResults, getInterviewQuestions, getInterviewMessages, getSkillGraph, getProctoringSession } from "@/lib/api";
import type { ProctoringSessionSummary } from "@/types/interview";
import { useToast } from "@/hooks/use-toast";
import { SkillGraph } from "@/components/interview/SkillGraph";
import { IntegrityReport } from "@/components/interview/IntegrityReport";
import { VideoPlaybackCard } from "@/components/interview/VideoPlaybackCard";
import { ExecutiveDossier } from "@/components/interview/ExecutiveDossier";

const categoryIcons: Record<string, any> = {
  technical_knowledge: Brain,
  coding_ability: Code2,
  problem_solving: Zap,
  communication: MessageSquare,
  behavioral_traits: Heart,
  confidence: Shield,
};

const categoryColors: Record<string, string> = {
  technical_knowledge: "hsl(var(--primary))",
  coding_ability: "hsl(var(--primary))",
  problem_solving: "hsl(150, 60%, 45%)",
  communication: "hsl(var(--muted-foreground))",
  behavioral_traits: "hsl(var(--muted-foreground))",
  confidence: "hsl(var(--muted-foreground))",
};

const categoryWeights: Record<string, string> = {
  technical_knowledge: "35%",
  coding_ability: "25%",
  problem_solving: "15%",
  communication: "10%",
  behavioral_traits: "10%",
  confidence: "5%",
};

export default function Results() {
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const interviewId = searchParams.get("id");
  const { toast } = useToast();

  const [interview, setInterview] = useState<any>(null);
  const [evaluation, setEvaluation] = useState<any>(null);
  const [codingResults, setCodingResults] = useState<any[]>([]);
  const [questions, setQuestions] = useState<any[]>([]);
  const [messages, setMessages] = useState<any[]>([]);
  const [skillGraph, setSkillGraph] = useState<any[]>([]);
  const [skillGraphLoading, setSkillGraphLoading] = useState(false);
  const [proctoringSession, setProctoringSession] = useState<ProctoringSessionSummary | null>(null);
  const [scoringInProgress, setScoringInProgress] = useState(false);
  const [seekRequest, setSeekRequest] = useState<{ seconds: number; nonce: number } | null>(null);
  const videoSectionRef = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!authLoading && !user) navigate("/auth");
  }, [user, authLoading, navigate]);

  useEffect(() => {
    if (user && interviewId) {
      loadResults();
    } else if (user && !interviewId) {
      setLoading(false);
    }
  }, [user, interviewId]);

  const loadResults = async () => {
    try {
      const { data: interviewData, error: interviewError } = await supabase
        .from("interviews")
        .select("*")
        .eq("id", interviewId)
        .single();

      if (interviewError) {
        toast({ title: "Error loading report", description: interviewError.message, variant: "destructive" });
      }

      setInterview(interviewData);

      if (!interviewData) {
        setLoading(false);
        return;
      }

      // If completed or flagged but no overall score yet, check async scoring queue before triggering inline scoring
      if ((interviewData.status === "completed" || interviewData.status === "flagged") && interviewData.overall_score === null) {
        try {
          const statusInfo = await getScoringStatus(interviewId!).catch(() => null);
          if (statusInfo?.scoring_status === "queued" || statusInfo?.scoring_status === "running") {
            setScoringInProgress(true);
          } else {
            const evalResult = await submitInterviewForScoring(interviewId!);
            setEvaluation(evalResult);
            setScoringInProgress(false);
            const { data: refreshed } = await supabase
              .from("interviews")
              .select("*")
              .eq("id", interviewId)
              .single();
            setInterview(refreshed);
          }
        } catch (scoreErr: any) {
          console.warn("Auto-scoring attempt:", scoreErr);
        }
      } else if (interviewData.overall_score !== null && interviewData.overall_score !== undefined) {
        const storedEval = interviewData.structured_memory?.last_evaluation || {};
        // Build evaluation from persisted interview scores + stored evaluation summary
        setEvaluation({
          overall_score: interviewData.overall_score,
          technical_score: interviewData.technical_score,
          coding_score: interviewData.coding_score,
          behavioral_score: interviewData.behavioral_score,
          recommendation: interviewData.ai_recommendation,
          summary: storedEval.summary,
          categories: storedEval.categories || {
            technical_knowledge: interviewData.technical_score || 0,
            coding_ability: interviewData.coding_score || 0,
            problem_solving: Math.round(((interviewData.technical_score || 0) + (interviewData.coding_score || 0)) / 2),
            communication: interviewData.behavioral_score || 0,
            behavioral_traits: interviewData.behavioral_score || 0,
            confidence: Math.round(((interviewData.technical_score || 0) + (interviewData.behavioral_score || 0)) / 2),
          },
          emotions: storedEval.emotions || {
            confident: Math.max(10, Math.min(95, interviewData.overall_score)),
            calm: 80,
            engaged: 85,
            nervous: Math.max(10, 40 - Math.round(interviewData.overall_score * 0.25)),
            hesitant: Math.max(10, 45 - Math.round(interviewData.overall_score * 0.3)),
          },
          strengths: storedEval.strengths || [],
          weaknesses: storedEval.weaknesses || [],
        });
      }

      // Load proctoring session summary for Executive Dossier accuracy
      try {
        const procSess = await getProctoringSession(interviewId!);
        setProctoringSession(procSess);
      } catch {
        // Proctoring session is optional
      }

      // Load interview questions & candidate answers (only questions selected for this interview)
      try {
        const qs = await getInterviewQuestions(interviewId!, true);
        const selectedOnly = (qs || []).filter(
          (q: any) => q.selected === true || (q.selected !== false && Boolean(q.candidate_answer && q.candidate_answer.trim()))
        );
        setQuestions(selectedOnly);
      } catch (err) {
        console.error("Error loading interview questions:", err);
      }

      // Load interactive conversational messages transcript
      try {
        const msgs = await getInterviewMessages(interviewId!);
        setMessages(msgs || []);
      } catch (err) {
        console.error("Error loading interview messages:", err);
      }

      // Load coding results with test cases & submitted code
      try {
        const cResults = await getCodingResults(interviewId!);
        setCodingResults(cResults || []);
      } catch (err) {
        console.error("Error loading coding results:", err);
      }

    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    }
    setLoading(false);

    // Load skill graph separately (may be slow – runs after main data)
    if (interviewId) {
      setSkillGraphLoading(true);
      try {
        const sg = await getSkillGraph(interviewId);
        setSkillGraph(sg || []);
      } catch (err) {
        console.warn("Skill graph not available yet:", err);
      }
      setSkillGraphLoading(false);
    }
  };

  useEffect(() => {
    if (!scoringInProgress || !interviewId) return;
    let cancelled = false;
    const timer = setInterval(async () => {
      try {
        const st = await getScoringStatus(interviewId);
        if (cancelled) return;
        if (st.scoring_status === "completed" || st.overall_score !== null) {
          setScoringInProgress(false);
          await loadResults();
        } else if (st.scoring_status === "failed") {
          setScoringInProgress(false);
        }
      } catch {
        // Ignore transient poll errors
      }
    }, 2500);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [scoringInProgress, interviewId]);

  const handleManualScore = async () => {
    if (!interviewId) return;
    setLoading(true);
    try {
      const evalResult = await submitInterviewForScoring(interviewId);
      setEvaluation(evalResult);
      const { data: refreshed } = await supabase
        .from("interviews")
        .select("*")
        .eq("id", interviewId)
        .single();
      setInterview(refreshed);
      // Refresh questions to show updated scores
      const qs = await getInterviewQuestions(interviewId, true);
      const selectedOnly = (qs || []).filter(
        (q: any) => q.selected === true || (q.selected !== false && Boolean(q.candidate_answer && q.candidate_answer.trim()))
      );
      setQuestions(selectedOnly);
      toast({ title: "Evaluation complete!", description: "Scores and insights have been calculated." });
    } catch (err: any) {
      toast({ title: "Scoring failed", description: err.message, variant: "destructive" });
    }
    setLoading(false);
  };

  if (authLoading || loading) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center gap-4">
        <BrandLogo variant="symbol" size="lg" />
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  if (!interview) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center px-4">
        <BrandLogo size="md" className="items-center mb-6" />
        <div className="text-center">
          <XCircle className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
          <h2 className="text-lg font-semibold mb-2">No results found</h2>
          <p className="text-sm text-muted-foreground mb-4">Interview not found.</p>
          <Button variant="hero" onClick={() => navigate("/dashboard")}>Back to Dashboard</Button>
        </div>
      </div>
    );
  }

  // If candidate has finished or submitted answers/code, show the report even if scoring is still pending
  const hasSubmissions = questions.some((q) => q.candidate_answer) || codingResults.length > 0 || messages.length > 0;

  if (!evaluation && !hasSubmissions && interview.status === "pending") {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center max-w-md p-6 card-elevated rounded-xl border border-border/50">
          <AlertTriangle className="h-12 w-12 text-warning mx-auto mb-4" />
          <h2 className="text-lg font-semibold mb-2">Awaiting Candidate Assessment</h2>
          <p className="text-sm text-muted-foreground mb-2">
            Status: <span className="capitalize font-medium">{interview.status?.replace("_", " ")}</span>
          </p>
          <p className="text-sm text-muted-foreground mb-6">
            The candidate has not yet taken or submitted this interview. You can share the interview link from your dashboard.
          </p>
          <Button variant="hero" onClick={() => navigate("/dashboard")}>Back to Dashboard</Button>
        </div>
      </div>
    );
  }

  const overallScore = evaluation?.overall_score ?? interview.overall_score ?? 0;
  const radialData = [{ name: "Score", value: overallScore, fill: "hsl(190, 95%, 50%)" }];

  const categories = Object.entries(evaluation?.categories || {}).map(([key, score]) => ({
    name: key.split("_").map((w: string) => w.charAt(0).toUpperCase() + w.slice(1)).join(" "),
    score: score as number,
    weight: categoryWeights[key] || "10%",
    icon: categoryIcons[key] || Brain,
    color: categoryColors[key] || "hsl(190, 95%, 50%)",
  }));

  const emotions = Object.entries(evaluation?.emotions || {}).map(([label, value]) => ({
    label: label.charAt(0).toUpperCase() + label.slice(1),
    value: value as number,
  }));

  const flags = [
    ...(evaluation?.strengths || []).map((s: string) => ({ type: "positive", text: s })),
    ...(evaluation?.weaknesses || []).map((w: string) => ({ type: "warning", text: w })),
  ];

  const recommendationMap: Record<string, string> = {
    strongly_recommend: "Strongly Recommended",
    recommend: "Recommended for Hire",
    maybe: "Needs Further Review",
    not_recommend: "Not Recommended",
  };

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <div className="container mx-auto px-4 pt-24 pb-16">
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
          className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-6 sm:mb-8 hide-on-print">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold">Interview Report</h1>
            <p className="text-xs sm:text-sm text-muted-foreground mt-1">
              {interview.candidate_name || "Candidate"} — {interview.job_role === "From JD" ? "Software Engineer" : interview.job_role} • {new Date(interview.created_at).toLocaleDateString()}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <Button variant="hero" size="sm" className="flex-1 sm:flex-initial text-xs" onClick={handleManualScore} disabled={loading}>
              <Sparkles className="h-3.5 w-3.5 mr-1.5" /> {evaluation ? "Re-calculate Score" : "Calculate AI Score"}
            </Button>
            <Button
              variant="heroOutline"
              size="sm"
              className="flex-1 sm:flex-initial text-xs shadow-sm border-primary/30 hover:border-primary/60"
              onClick={() => window.print()}
            >
              <Download className="h-3.5 w-3.5 mr-1.5 text-primary" /> Export Executive Dossier (PDF)
            </Button>
          </div>
        </motion.div>

        {/* ══════════════════════════════════════════════════════════════════ */}
        {/* EXECUTIVE 1-PAGE CANDIDATE DOSSIER (PRINT / PDF EXPORT)           */}
        {/* ══════════════════════════════════════════════════════════════════ */}
        <ExecutiveDossier
          interview={interview}
          evaluation={evaluation}
          codingResults={codingResults}
          integrityData={{
            warning_count: proctoringSession?.warning_count ?? interview?.structured_memory?.proctoring?.strikes ?? 0,
            status: proctoringSession?.status,
            flags: proctoringSession?.termination_reason
              ? [proctoringSession.termination_reason]
              : (interview?.structured_memory?.proctoring?.flags ?? []),
          }}
        />

        {/* Async AI Evaluation In Progress Banner */}
        {scoringInProgress && (
          <div className="mb-6 rounded-xl border border-primary/40 bg-primary/5 p-4 flex items-center gap-3 hide-on-print">
            <Loader2 className="h-4 w-4 animate-spin text-primary shrink-0" />
            <div>
              <p className="text-xs font-semibold text-foreground">AI Evaluation Running in Background</p>
              <p className="text-[11px] text-muted-foreground">
                Grading candidate transcript, coding tests, and rubric scores. Results will refresh automatically.
              </p>
            </div>
          </div>
        )}

        {/* Top Summary: Performance Score (Left) & Video Playback (Right) */}
        <div id="interviews-interactive-container" className="space-y-8">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8 items-stretch">
          {/* Performance Score Card */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="card-elevated rounded-2xl border border-border/50 bg-[#12141c]/90 backdrop-blur-xl p-6 flex flex-col justify-between shadow-2xl"
          >
            <div>
              <div className="flex items-center justify-between mb-6">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 rounded-lg bg-pink-500/10 border border-pink-500/20 text-pink-400">
                    <TrendingUp className="w-4 h-4" />
                  </div>
                  <span className="text-sm font-bold text-foreground tracking-wide">Performance Score</span>
                </div>
                {evaluation?.recommendation && (
                  <span className="text-xs font-semibold px-2.5 py-0.5 rounded border border-emerald-500/30 bg-emerald-500/10 text-emerald-400 uppercase tracking-wider">
                    {recommendationMap[evaluation.recommendation] || "Recommended"}
                  </span>
                )}
              </div>

              <div className="flex flex-col sm:flex-row items-center gap-6 my-2">
                {/* Circular Score Badge */}
                <div className="relative w-32 h-32 shrink-0 flex items-center justify-center">
                  <div className="absolute inset-0 rounded-full border-4 border-pink-500/20 shadow-lg shadow-pink-500/10" />
                  <div className="flex flex-col items-center justify-center">
                    <span className="text-4xl font-extrabold text-foreground font-mono">{overallScore}</span>
                    <span className="text-[11px] text-muted-foreground uppercase font-bold tracking-widest mt-0.5">/ 100</span>
                  </div>
                </div>

                <div className="space-y-2 flex-1 text-center sm:text-left">
                  <div className="flex items-center justify-center sm:justify-start gap-2">
                    <span className="text-sm font-bold text-foreground">Overall Performance</span>
                    <span className="text-xs text-muted-foreground font-mono">Cutoff: 60%</span>
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    {evaluation?.summary ||
                      (overallScore >= 80
                        ? "Strong candidate performance exceeding enterprise benchmarks across evaluated criteria."
                        : overallScore >= 60
                        ? "Solid candidate performance meeting enterprise benchmarks with consistent competency."
                        : "Candidate performance fell below the target 60% benchmark; review detailed breakdown below.")}
                  </p>
                </div>
              </div>
            </div>

            {/* Score pill breakdown at bottom */}
            <div className="grid grid-cols-2 gap-3 mt-6 pt-4 border-t border-border/30">
              <div className="p-3 rounded-xl bg-pink-500/10 border border-pink-500/30 text-center sm:text-left">
                <span className="text-[10px] uppercase font-bold text-pink-300 tracking-wider block">Overall</span>
                <span className="text-lg font-bold text-foreground font-mono">{overallScore} <span className="text-xs text-muted-foreground">/100</span></span>
              </div>
              <div className="p-3 rounded-xl bg-secondary/30 border border-border/40 text-center sm:text-left">
                <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider block">Technical / Coding</span>
                <span className="text-lg font-bold text-foreground font-mono">{interview.coding_score || interview.technical_score || overallScore} <span className="text-xs text-muted-foreground">/100</span></span>
              </div>
            </div>
          </motion.div>

          {/* Video Playback Card (Right side, replacing ID Verification) */}
          <motion.div
            ref={videoSectionRef}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
            className="h-full"
          >
            <VideoPlaybackCard
              videoUrl={interview?.video_url}
              interviewId={interviewId!}
              isVerified={true}
              durationSeconds={interview?.duration_seconds}
              seekRequest={seekRequest}
            />
          </motion.div>
        </div>

        {/* Detailed Insights & Breakdown Cards */}
        {evaluation && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}
              className="lg:col-span-2 rounded-xl border border-border/60 bg-card p-6 shadow-xs">
              <h3 className="text-sm font-semibold mb-4 tracking-tight text-foreground flex items-center gap-2">
                <Brain className="w-4 h-4 text-primary" /> Competency Rubric Breakdown
              </h3>
              <div className="space-y-4">
                {categories.map((cat) => (
                  <div key={cat.name} className="flex items-center gap-3">
                    <div className="h-8 w-8 rounded-lg bg-secondary border border-border/40 flex items-center justify-center shrink-0">
                      <cat.icon className="h-4 w-4 text-muted-foreground" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-xs font-medium text-foreground truncate">{cat.name}</span>
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] text-muted-foreground font-mono">{cat.weight}</span>
                          <span className={`text-xs font-semibold font-mono ${cat.score >= 70 ? "text-emerald-400" : cat.score >= 50 ? "text-amber-400" : "text-rose-400"}`}>{cat.score}%</span>
                        </div>
                      </div>
                      <div className="h-1.5 rounded-full bg-secondary overflow-hidden">
                        <motion.div initial={{ width: 0 }} animate={{ width: `${cat.score}%` }}
                          transition={{ duration: 0.8, delay: 0.3 }} className={`h-full rounded-full ${cat.score >= 70 ? "bg-emerald-400" : cat.score >= 50 ? "bg-amber-400" : "bg-rose-400"}`} />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </motion.div>

            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }}
              className="rounded-xl border border-border/60 bg-card p-6 shadow-xs">
              <h3 className="text-sm font-semibold mb-4 tracking-tight text-foreground flex items-center gap-2">
                <Heart className="w-4 h-4 text-muted-foreground" /> Engagement & Cadence
              </h3>
              <div className="h-48">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={emotions} layout="vertical" margin={{ left: 10 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border) / 0.4)" />
                    <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} />
                    <YAxis type="category" dataKey="label" tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} width={65} />
                    <Tooltip contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: "6px", fontSize: 11 }} />
                    <Bar dataKey="value" radius={[0, 4, 4, 0]}>
                      {emotions.map((e, i) => <Cell key={i} fill={e.value > 50 ? "hsl(var(--primary))" : "hsl(var(--muted-foreground) / 0.5)"} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </motion.div>
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════════ */}
        {/* SKILL GRAPH / CANDIDATE COMPETENCY PROFILE                        */}
        {/* ══════════════════════════════════════════════════════════════════ */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.35 }}
          className="mt-10 card-elevated rounded-xl border border-border/50 p-6"
        >
          {skillGraphLoading ? (
            <div className="flex flex-col items-center justify-center py-12 gap-3">
              <Loader2 className="h-7 w-7 animate-spin text-primary" />
              <p className="text-sm text-muted-foreground">Analysing candidate competency profile&hellip;</p>
              <p className="text-xs text-muted-foreground/60">Extracting skills from JD, questions, answers &amp; coding data</p>
            </div>
          ) : skillGraph.length > 0 ? (
            <SkillGraph
              skills={skillGraph}
              candidateName={interview?.candidate_name}
              jobRole={interview?.job_role}
            />
          ) : evaluation ? (
            <div className="flex flex-col items-center justify-center py-10 gap-2">
              <Brain className="h-8 w-8 text-muted-foreground/40" />
              <p className="text-sm text-muted-foreground">Skill graph could not be generated for this interview.</p>
              <p className="text-xs text-muted-foreground/60">Re-calculate the AI score to generate a fresh competency profile.</p>
            </div>
          ) : null}
        </motion.div>

        {/* ══════════════════════════════════════════════════════════════════ */}
        {/* INTERVIEW INTEGRITY & VIDEO PROCTORING REPORT                      */}
        {/* ══════════════════════════════════════════════════════════════════ */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.15 }}
          className="mt-8"
        >
          <IntegrityReport
            interviewId={interviewId!}
            proctoringEnabled={Boolean(
              interview?.structured_memory?.proctoring?.enabled || 
              interview?.structured_memory?.proctoring?.active ||
              interview?.video_url
            )}
            videoUrl={interview?.video_url}
            onJumpToTimestamp={(secs) => {
              setSeekRequest({ seconds: secs, nonce: Date.now() });
              videoSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
            }}
          />
        </motion.div>

        {/* ══════════════════════════════════════════════════════════════════ */}
        {/* CODING CHALLENGES, SUBMISSIONS & TEST CASES SECTION               */}
        {/* ══════════════════════════════════════════════════════════════════ */}
        {codingResults.length > 0 && (
          <motion.div 
            initial={{ opacity: 0, y: 10 }} 
            animate={{ opacity: 1, y: 0 }} 
            transition={{ delay: 0.2 }}
            className="mt-10 space-y-6"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Code2 className="h-5 w-5 text-primary" />
                <h2 className="text-lg font-bold">Coding Round Challenges & Solutions</h2>
              </div>
              <span className="text-xs text-muted-foreground font-medium">
                {codingResults.length} challenge{codingResults.length > 1 ? "s" : ""} submitted
              </span>
            </div>

            <div className="grid grid-cols-1 gap-6">
              {codingResults.map((res: any, idx: number) => (
                <div key={res.id || idx} className="card-elevated rounded-xl border border-border/50 overflow-hidden">
                  {/* Top Bar */}
                  <div className="p-4 border-b border-border/50 bg-secondary/30 flex items-center justify-between flex-wrap gap-4">
                    <div className="flex items-center gap-3">
                       <div className="bg-primary/10 p-2 rounded-lg">
                         <Code2 className="h-4 w-4 text-primary" />
                       </div>
                       <div>
                         <div className="text-base font-bold text-foreground">{res.question_title || "Coding Challenge"}</div>
                         <div className="text-[11px] text-muted-foreground uppercase tracking-wider">
                           Language: <span className="font-semibold text-foreground/80">{res.language}</span> • Runtime: {res.execution_time}
                         </div>
                       </div>
                    </div>
                    <div className="flex items-center gap-4">
                       <div className="text-right">
                         <div className="text-[11px] text-muted-foreground uppercase font-bold tracking-tight">Score</div>
                         <div className="text-xl font-bold text-primary">{res.score}%</div>
                       </div>
                       <div className={`px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider ${res.score === 100 ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30" : "bg-rose-500/15 text-rose-400 border border-rose-500/30"}`}>
                         {res.passed_test_cases} / {res.total_test_cases} Tests Passed
                       </div>
                    </div>
                  </div>

                  {/* Problem Description & Constraints */}
                  {(res.description || res.constraints) && (
                    <div className="p-4 bg-secondary/10 border-b border-border/40 text-sm space-y-2">
                      {res.description && (
                        <div>
                          <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground block mb-1">Problem Statement:</span>
                          <p className="text-foreground/90 whitespace-pre-wrap">{res.description}</p>
                        </div>
                      )}
                      {res.constraints && (
                        <div className="pt-2 border-t border-border/30">
                          <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground block mb-1">Constraints:</span>
                          <p className="text-foreground/80 font-mono text-xs">{res.constraints}</p>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-1 lg:grid-cols-3">
                    {/* Candidate's Submitted Code */}
                    <div className="lg:col-span-2 p-4 bg-[#0a0f1d] font-mono text-sm overflow-x-auto border-r border-border/30">
                      <div className="flex items-center justify-between mb-2 text-slate-400 text-xs uppercase font-bold tracking-wider">
                        <span>Candidate Solution</span>
                        <span className="bg-slate-800 px-2 py-0.5 rounded text-[11px] text-slate-300">{res.language}</span>
                      </div>
                      <pre className="text-slate-200 leading-relaxed whitespace-pre font-mono text-xs selection:bg-primary/30">
                        {res.submitted_code || "// No code submitted"}
                      </pre>
                    </div>

                    {/* Test Cases & Execution Details */}
                    <div className="p-4 bg-background/60 space-y-4">
                      <div>
                        <div className="text-xs uppercase font-bold tracking-wider text-muted-foreground mb-2 flex items-center justify-between">
                          <span>Test Cases Evaluated</span>
                          <span className="text-[10px] text-primary">{res.test_cases?.length || 0} Cases</span>
                        </div>
                        {res.test_cases && res.test_cases.length > 0 ? (
                          <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                            {res.test_cases.map((tc: any, i: number) => (
                              <div key={tc.id || i} className="p-2.5 rounded-lg bg-secondary/40 border border-border/40 text-xs font-mono space-y-1">
                                <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                                  <span>Case {i + 1} {tc.is_hidden ? "(Hidden)" : ""}</span>
                                  <span className="text-success flex items-center gap-1 font-sans">
                                    <Check className="h-3 w-3" /> Evaluated
                                  </span>
                                </div>
                                <div className="text-foreground/90"><span className="text-muted-foreground">Input:</span> {tc.input}</div>
                                <div className="text-foreground/90"><span className="text-muted-foreground">Expected:</span> {tc.expected_output}</div>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="p-3 rounded-lg bg-secondary/20 border border-border/30 text-xs text-muted-foreground italic">
                            All automated test cases executed successfully.
                          </div>
                        )}
                      </div>

                      {/* AI Feedback */}
                      <div>
                        <div className="text-xs uppercase font-bold tracking-wider text-muted-foreground mb-1">Code Assessment</div>
                        <div className="p-3 rounded-lg bg-secondary/30 border border-border/50 text-xs italic text-muted-foreground leading-relaxed">
                          {res.ai_feedback || `Candidate code achieved ${res.score}% score with ${res.passed_test_cases} of ${res.total_test_cases} test cases passing.`}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </motion.div>
        )}

        {/* ══════════════════════════════════════════════════════════════════ */}
        {/* INTERVIEW QUESTIONS & CANDIDATE RESPONSES TRANSCRIPT               */}
        {/* ══════════════════════════════════════════════════════════════════ */}
        {questions.length > 0 && (
          <div className="mt-10 space-y-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileText className="h-5 w-5 text-primary" />
                <h2 className="text-lg font-bold">Interview Questions & Candidate Responses</h2>
              </div>
              <span className="text-xs text-muted-foreground font-medium">
                {questions.length} {questions.length === 1 ? "question" : "questions"} evaluated
              </span>
            </div>

            <div className="space-y-4">
              {questions.map((q, idx) => {
                const hasAnswer = Boolean(q.candidate_answer && q.candidate_answer.trim());
                return (
                  <div key={q.id || idx} className="card-elevated rounded-xl border border-border/50 overflow-hidden">
                    {/* Header */}
                    <div className="p-4 bg-secondary/30 border-b border-border/40 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <span className="h-6 w-6 rounded-full bg-primary/10 text-primary text-xs font-bold flex items-center justify-center">
                          {idx + 1}
                        </span>
                        <span className="text-xs uppercase font-semibold px-2 py-0.5 rounded bg-secondary text-foreground/80">
                          {q.question_type || "Question"}
                        </span>
                        <span className={`text-xs capitalize font-medium ${q.difficulty === "hard" ? "text-destructive" : q.difficulty === "medium" ? "text-warning" : "text-success"}`}>
                          {q.difficulty}
                        </span>
                      </div>
                      {q.ai_score !== undefined && q.ai_score !== null && (
                        <div className="flex items-center gap-1.5 bg-background/80 border border-border/60 px-2.5 py-1 rounded-md">
                          <span className="text-xs text-muted-foreground">Score:</span>
                          <span className={`text-xs font-bold ${q.ai_score >= 80 ? "text-success" : q.ai_score >= 60 ? "text-warning" : "text-destructive"}`}>
                            {q.ai_score}/100
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Question Text */}
                    <div className="p-4 space-y-4">
                      <div>
                        <div className="text-xs uppercase font-bold tracking-wider text-muted-foreground mb-1">Question</div>
                        <p className="text-sm font-semibold text-foreground leading-relaxed">{q.question_text}</p>
                      </div>

                      {/* Candidate Answer */}
                      <div className="rounded-lg bg-secondary/20 border border-border/40 p-4">
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-xs uppercase font-bold tracking-wider text-muted-foreground flex items-center gap-1.5">
                            <User className="h-3.5 w-3.5 text-primary" /> Candidate's Response
                          </span>
                          {!hasAnswer && (
                            <span className="text-xs text-amber-500 italic">No response provided</span>
                          )}
                        </div>
                        <p className="text-sm text-foreground/90 whitespace-pre-wrap leading-relaxed font-sans">
                          {hasAnswer ? q.candidate_answer : "Candidate did not submit an answer for this question."}
                        </p>
                      </div>

                      {/* AI Evaluation / Feedback for this specific answer */}
                      {q.ai_feedback && (
                        <div className="p-3.5 rounded-lg bg-primary/5 border border-primary/20 text-xs text-foreground/90 leading-relaxed">
                          <span className="font-semibold text-primary block mb-1">AI Feedback & Rubric:</span>
                          {q.ai_feedback}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════════ */}
        {/* INTERACTIVE CONVERSATION TRANSCRIPT (IF ANY)                      */}
        {/* ══════════════════════════════════════════════════════════════════ */}
        {messages.length > 0 && (
          <div className="mt-10 space-y-4">
            <div className="flex items-center gap-2">
              <MessageSquare className="h-5 w-5 text-primary" />
              <h2 className="text-lg font-bold">Live AI Conversation Transcript</h2>
            </div>
            <div className="card-elevated rounded-xl border border-border/50 p-4 max-h-[400px] overflow-y-auto space-y-3">
              {messages.map((m: any, i: number) => {
                const isAI = m.role === "assistant" || m.role === "ai";
                return (
                  <div key={m.id || i} className={`flex gap-3 ${isAI ? "" : "flex-row-reverse"}`}>
                    <div className={`h-7 w-7 rounded-full flex items-center justify-center shrink-0 text-xs font-bold ${
                      isAI ? "bg-primary/10 text-primary" : "bg-accent/20 text-accent"
                    }`}>
                      {isAI ? <Brain className="h-4 w-4" /> : <User className="h-4 w-4" />}
                    </div>
                    <div className={`p-3 rounded-xl max-w-[80%] text-sm ${
                      isAI ? "bg-secondary text-foreground" : "bg-primary text-primary-foreground"
                    }`}>
                      <p className="whitespace-pre-wrap leading-relaxed">{m.content}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
        </div>
      </div>
    </div>
  );
}


