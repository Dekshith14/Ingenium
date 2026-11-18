import { useState, useEffect, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { motion, AnimatePresence } from "framer-motion";
import {
  Brain, ArrowRight, Loader2, CheckCircle2, AlertCircle,
  Code2, Lightbulb, MessageSquare, Send, Clock, Play,
  Volume2, VolumeX, Mic, MicOff, Keyboard, Headphones, AudioLines,
  Pencil, RotateCcw, Video, Wifi, ShieldCheck, Calendar, Lock, Timer,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import {
  getInterviewByToken, getCandidateQuestions, submitCandidateAnswer,
  updateInterviewStatus, executeCode, saveCandidateDetails, submitInterviewForScoring,
  startProctoringSession, endProctoringSession, getProctoringConfig, uploadProctoringVideo,
} from "@/lib/api";
import VoiceInterviewAgent from "@/components/interview/VoiceInterviewAgent";
import CodeInterviewRound from "@/components/interview/CodeInterviewRound";
import { getCodingQuestionsByInterview } from "@/lib/api";
import { useProctoringEngine } from "@/hooks/useProctoringEngine";
import { PreInterviewCheck } from "@/components/interview/PreInterviewCheck";
import { ProctoringOverlay } from "@/components/interview/ProctoringOverlay";
import { ThemeToggle } from "@/components/ThemeToggle";
import { NetworkStatusBanner } from "@/components/interview/NetworkStatusBanner";

const typeIcons: Record<string, any> = {
  technical: Lightbulb,
  behavioral: MessageSquare,
};

const typeLabels: Record<string, string> = {
  technical: "Technical",
  behavioral: "Behavioral",
};

const TYPE_SORT_ORDER: Record<string, number> = {
  technical: 1,
  behavioral: 2,
};

interface Question {
  id: string;
  question_text: string;
  question_type: string;
  difficulty: string;
  candidate_answer: string | null;
  order_index: number;
}

// ─── Phase helpers ──────────────────────────────────────────────────────────
type Phase = 1 | 2 | 3;

const phaseConfig: Record<number, { label: string; icon: any; color: string; bgColor: string; description: string; questionType: string }> = {
  1: {
    label: "Technical Round",
    icon: Keyboard,
    color: "text-blue-400",
    bgColor: "bg-blue-500/10",
    description: "Read the technical question and type your answer",
    questionType: "technical",
  },
  2: {
    label: "Behavioral Round",
    icon: AudioLines,
    color: "text-emerald-400",
    bgColor: "bg-emerald-500/10",
    description: "Listen to the question, then speak your answer",
    questionType: "behavioral",
  },
  3: {
    label: "Coding Round",
    icon: Code2,
    color: "text-accent",
    bgColor: "bg-accent/10",
    description: "Solve a coding problem in the integrated editor",
    questionType: "coding",
  },
};

/**
 * Divide questions into 2 phases based on index.
 * Questions are pre-sorted: Technical → Behavioral
 * Phase 1 (Technical) = text-to-text
 * Phase 2 (Behavioral)= TTS + STT voice
 */
function getPhaseForIndex(idx: number, total: number): Phase {
  if (total <= 0) return 1;
  const p1End = Math.ceil(total / 2); // Split evenly between Tech and Behavioral
  if (idx < p1End) return 1;
  return 2;
}

export default function CandidateInterview() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token");
  const { toast } = useToast();

  const [interview, setInterview] = useState<any>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [showDetails, setShowDetails] = useState(true);
  const [showStart, setShowStart] = useState(false);
  const [starting, setStarting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [showSystemCheck, setShowSystemCheck] = useState(false);

  // Proctoring States
  const [proctoringSessionId, setProctoringSessionId] = useState<string | null>(null);
  const [proctoringConfigState, setProctoringConfigState] = useState<any>(null);
  const [lastWarningEvent, setLastWarningEvent] = useState<{
    eventType: string;
    description: string;
    warningNumber: number;
  } | null>(null);

  // Phase transition splash
  const [showPhaseSplash, setShowPhaseSplash] = useState(false);
  const [splashPhase, setSplashPhase] = useState<Phase>(1);
  const prevPhaseRef = useRef<Phase>(1);

  // Candidate details
  const [candidateName, setCandidateName] = useState("");
  const [candidateEmail, setCandidateEmail] = useState("");
  const [candidateExperience, setCandidateExperience] = useState("");
  const [savingDetails, setSavingDetails] = useState(false);

  // Code editor state for coding questions
  const [codeContent, setCodeContent] = useState("");
  const [codeLanguage, setCodeLanguage] = useState("javascript");
  const [codeOutput, setCodeOutput] = useState("");
  const [runningCode, setRunningCode] = useState(false);

  // Audio/Speech states
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef<any>(null);

  // Phase 3 voice UI states
  const [showTranscriptEditor, setShowTranscriptEditor] = useState(false);
  const [voiceSeconds, setVoiceSeconds] = useState(0);
  const voiceTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Agentic Voice Flow
  const [useVoiceAgent, setUseVoiceAgent] = useState(false);
  const [codingQuestions, setCodingQuestions] = useState<any[]>([]);
  const [currentCodingIdx, setCurrentCodingIdx] = useState(0);
  const [isCodingRound, setIsCodingRound] = useState(false);

  // Scheduling window & Duration Timer states
  const [scheduleStatus, setScheduleStatus] = useState<"open" | "not_started" | "expired">("open");
  const [scheduleMessage, setScheduleMessage] = useState<string>("");
  const [slotWindowText, setSlotWindowText] = useState<string>("");
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);

  useEffect(() => {
    // Reset all state when token changes
    setInterview(null);
    setQuestions([]);
    setCurrentIdx(0);
    setAnswers({});
    setShowDetails(true);
    setShowStart(false);
    setSubmitted(false);
    setElapsed(0);
    setRemainingSeconds(null);
    setScheduleStatus("open");
    setCandidateName("");
    setCandidateEmail("");
    setCandidateExperience("");
    setCodeContent("");
    setCodeOutput("");

    if (token) loadData();
    else setLoading(false);
  }, [token]);

  const loadData = async () => {
    try {
      const data = await getInterviewByToken(token!);
      setInterview(data);

      // Fetch proctoring configuration via candidate token
      try {
        const pCfg = await getProctoringConfig(data.id, token!);
        if (pCfg) {
          setProctoringConfigState(pCfg);
        }
      } catch {
        const fallback = (data.structured_memory || {}).proctoring;
        if (fallback) setProctoringConfigState(fallback);
      }

      // If in_progress and proctoring is enabled, start or recover proctoring session
      const rawProc = (data.structured_memory || {}).proctoring || {};
      const pActive = rawProc.enabled !== false && (rawProc.enabled || rawProc.active);
      if (data.status === "in_progress" && pActive) {
        try {
          const sess = await startProctoringSession(data.id, token!, data.candidate_name);
          if (sess?.id) setProctoringSessionId(sess.id);
        } catch (e) {
          console.warn("Could not auto-resume proctoring session:", e);
        }
      }

      // ── Verify Time Slot Scheduling ──────────────────────────────────────────
      if (data.schedule && data.schedule.enabled) {
        const now = new Date();
        const start = data.schedule.start_time ? new Date(data.schedule.start_time) : null;
        const end = data.schedule.end_time ? new Date(data.schedule.end_time) : null;

        const formatSlot = (d: Date) => d.toLocaleString(undefined, {
          month: "short", day: "numeric", hour: "2-digit", minute: "2-digit"
        });

        if (start && end) {
          setSlotWindowText(`${formatSlot(start)} – ${formatSlot(end)}`);
        }

        if (start && now < start) {
          setScheduleStatus("not_started");
          setScheduleMessage(`This interview is scheduled for ${formatSlot(start)}. Please come back at the scheduled time.`);
        } else if (end && now > end) {
          setScheduleStatus("expired");
          setScheduleMessage(`The interview window expired on ${formatSlot(end)}. Please contact the hiring recruiter.`);
        } else {
          setScheduleStatus("open");
        }
      } else {
        setScheduleStatus("open");
      }

      // Initialize Duration Countdown with persistent elapsed time tracking across page reloads
      const durationMins = data.duration_minutes || 60;
      const totalSecs = durationMins * 60;
      const storageKey = `interview_timer_${token}`;
      const localStarted = localStorage.getItem(storageKey);

      // Candidate has already started if status is in_progress or started_at exists
      const effectiveStartedAt = data.started_at || (data.status === "in_progress" ? localStarted : null);

      if (effectiveStartedAt && data.status !== "completed") {
        if (!localStarted) {
          localStorage.setItem(storageKey, effectiveStartedAt);
        }
        const startMs = new Date(effectiveStartedAt).getTime();
        const nowMs = Date.now();
        const elapsedSecs = Math.max(0, Math.floor((nowMs - startMs) / 1000));
        const leftSecs = Math.max(0, totalSecs - elapsedSecs);

        setElapsed(elapsedSecs);
        setRemainingSeconds(leftSecs);

        if (leftSecs <= 0) {
          toast({
            title: "Time Limit Reached",
            description: "Your interview duration has expired. Assessment auto-submitted.",
            variant: "destructive",
          });
          try {
            await updateInterviewStatus(data.id, "completed", token!, "auto_submitted");
            submitInterviewForScoring(data.id, token!).catch(() => {});
          } catch (_) {}
          localStorage.removeItem(storageKey);
          setSubmitted(true);
          setShowDetails(false);
          setShowStart(false);
          setLoading(false);
          return;
        }
      } else {
        setRemainingSeconds(totalSecs);
      }

      // Populate candidate name if already provided
      if (data.candidate_name) {
        setCandidateName(data.candidate_name);
      }
      if (data.candidate_email) {
        setCandidateEmail(data.candidate_email);
      }
      if (data.candidate_experience) {
        setCandidateExperience(data.candidate_experience);
      }

      if (data.status === "completed") {
        localStorage.removeItem(storageKey);
        setSubmitted(true);
        setShowDetails(false);
        setShowStart(false);
        setLoading(false);
        return;
      } else if (data.status === "in_progress") {
        setShowDetails(false);
        setShowStart(false);
        if (data.current_round === "coding") {
          setIsCodingRound(true);
          setUseVoiceAgent(false);
        } else {
          setUseVoiceAgent(true); // Restore premium AI voice interface
        }
      } else if (data.candidate_name && data.candidate_email) {
        // If details were already saved before, skip details screen directly to start check
        setShowDetails(false);
        setShowStart(true);
      }

      const cqs = await getCodingQuestionsByInterview(data.id);
      setCodingQuestions(cqs || []);

      const qs = await getCandidateQuestions(token!);

      // Determine initial round if current_round is out of sync or default
      const hasTech = (qs || []).some((q: Question) => q.question_type === "technical");
      const hasBehav = (qs || []).some((q: Question) => q.question_type === "behavioral");
      const hasCoding = (cqs && cqs.length > 0) || (qs || []).some((q: Question) => q.question_type === "coding");

      if (data.current_round === "technical" && !hasTech) {
        if (hasBehav) {
          data.current_round = "behavioral";
        } else if (hasCoding) {
          data.current_round = "coding";
        }
      } else if (data.current_round === "behavioral" && !hasBehav) {
        if (hasCoding) {
          data.current_round = "coding";
        } else if (hasTech) {
          data.current_round = "technical";
        }
      }

      if (data.status === "in_progress") {
        if (data.current_round === "coding") {
          setIsCodingRound(true);
          setUseVoiceAgent(false);
        } else {
          setUseVoiceAgent(true);
          setIsCodingRound(false);
        }
      }

      // Sort by type: technical → behavioral
      // This ensures phases align with question types
      const sorted = [...(qs || [])].sort((a: Question, b: Question) => {
        const orderA = TYPE_SORT_ORDER[a.question_type] ?? 99;
        const orderB = TYPE_SORT_ORDER[b.question_type] ?? 99;
        if (orderA !== orderB) return orderA - orderB;
        return a.order_index - b.order_index; // preserve order within same type
      });
      setQuestions(sorted);

      const existingAnswers: Record<string, string> = {};
      (qs || []).forEach((q: Question) => {
        if (q.candidate_answer) existingAnswers[q.id] = q.candidate_answer;
      });
      setAnswers(existingAnswers);
    } catch (err: any) {
      toast({ title: "Invalid interview link", description: err.message, variant: "destructive" });
    }
    setLoading(false);
  };

  const handleSaveDetails = async () => {
    if (!candidateName.trim()) {
      toast({ title: "Please enter your name", variant: "destructive" });
      return;
    }
    if (!candidateEmail.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(candidateEmail)) {
      toast({ title: "Please enter a valid email address", variant: "destructive" });
      return;
    }
    if (!candidateExperience.trim()) {
      toast({ title: "Please enter your experience", variant: "destructive" });
      return;
    }

    setSavingDetails(true);
    try {
      await saveCandidateDetails(token!, candidateName.trim(), candidateEmail.trim(), candidateExperience.trim());
      setShowDetails(false);
      setShowStart(true);
    } catch (err: any) {
      toast({ title: "Error saving details", description: err.message, variant: "destructive" });
    }
    setSavingDetails(false);
  };

  // Proctoring Engine Hook integration
  const proctoringConfig = proctoringConfigState || interview?.structured_memory?.proctoring || {};
  const isProctoringActive = Boolean(
    proctoringConfig.enabled !== false &&
    (proctoringConfig.enabled === true || proctoringConfig.active === true)
  );

  const proctoring = useProctoringEngine({
    sessionId: proctoringSessionId,
    inviteToken: token,
    config: proctoringConfig,
    maxWarnings: proctoringConfig.max_warnings ? Number(proctoringConfig.max_warnings) : (proctoringConfig.strike_limit ? Number(proctoringConfig.strike_limit) : 3),
    enabled: isProctoringActive,
    onWarning: (w) => {
      setLastWarningEvent({
        eventType: w.eventType,
        description: w.description,
        warningNumber: w.warningNumber,
      });
      toast({
        title: `Proctoring Warning (${w.warningNumber}/${w.maxWarnings})`,
        description: w.description,
        variant: "destructive",
      });
      // Clear alert banner after 6 seconds
      setTimeout(() => setLastWarningEvent(null), 6000);
    },
    onTerminated: (reason) => {
      toast({
        title: "Interview Terminated by Proctoring",
        description: reason,
        variant: "destructive",
      });
      handleSubmitInterview(undefined, true);
    },
  });

  // Auto-boot proctoring if session is active and interview is in progress
  useEffect(() => {
    if (submitted) {
      proctoring.stopProctoring();
      setLastWarningEvent(null);
      return;
    }
    if (isProctoringActive && proctoringSessionId && (useVoiceAgent || isCodingRound || !showDetails && !showStart && !showSystemCheck && !submitted)) {
      proctoring.startProctoring();
    }
  }, [isProctoringActive, proctoringSessionId, useVoiceAgent, isCodingRound, showDetails, showStart, showSystemCheck, submitted]);

  const handleStart = () => {
    setShowStart(false);       // ← HIDE start screen first
    setShowSystemCheck(true);  // ← THEN show system check
  };

  const handleSystemCheckComplete = async () => {
    if (!interview) return;
    setStarting(true);
    try {
      // If proctoring enabled, initiate proctoring session
      if (isProctoringActive && token) {
        try {
          const sess = await startProctoringSession(
            interview.id,
            token,
            candidateName || interview.candidate_name
          );
          if (sess?.id) {
            setProctoringSessionId(sess.id);
          }
        } catch (procErr) {
          console.warn("Failed starting proctoring session:", procErr);
        }
      }

      const nowIso = new Date().toISOString();
      if (token) localStorage.setItem(`interview_timer_${token}`, nowIso);
      await updateInterviewStatus(interview.id, "in_progress", token!);

      // Enter Fullscreen mode automatically if requested or supported
      try {
        if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
          await document.documentElement.requestFullscreen().catch(() => {});
        }
      } catch (_) {}

      setShowSystemCheck(false);
      if (interview.current_round === "coding") {
        setIsCodingRound(true);
        setUseVoiceAgent(false);
      } else {
        setUseVoiceAgent(true); // Launch the AI voice interview
        setIsCodingRound(false);
      }

      // Boot proctoring engine listeners
      if (isProctoringActive) {
        proctoring.startProctoring();
      }
    } catch (err: any) {
      toast({ title: "Error starting interview", description: err.message, variant: "destructive" });
      // On error, let them retry - put start check back
      setShowSystemCheck(false);
      setShowStart(true);
    }
    setStarting(false);
  };

  // Timer: count up elapsed and count down fixed duration with auto-submit
  useEffect(() => {
    if (!showDetails && !showStart && !submitted && !showPhaseSplash && !showSystemCheck) {
      const timer = setInterval(() => {
        setElapsed((e) => e + 1);
        setRemainingSeconds((prev) => {
          if (prev === null) return null;
          if (prev <= 1) {
            clearInterval(timer);
            // Trigger automatic submit when time expires!
            toast({
              title: "Time Limit Reached",
              description: "Interview duration has expired. Automatically submitting your assessment...",
              variant: "destructive",
            });
            handleSubmitInterview(undefined, true);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
      return () => clearInterval(timer);
    }
  }, [showDetails, showStart, submitted, showPhaseSplash, showSystemCheck]);

  // Auto-transition when scheduled interview start time arrives
  useEffect(() => {
    if (scheduleStatus === "not_started" && interview?.schedule?.start_time) {
      const interval = setInterval(() => {
        const now = new Date();
        const start = new Date(interview.schedule.start_time);
        if (now >= start) {
          setScheduleStatus("open");
          toast({ title: "Interview Window Open", description: "You may now begin your interview." });
        }
      }, 2000);
      return () => clearInterval(interval);
    }
  }, [scheduleStatus, interview]);

  const formatTime = (s: number) => {
    const m = Math.floor(s / 60);
    return `${m}:${String(s % 60).padStart(2, "0")}`;
  };

  const currentQ = questions[currentIdx];
  const currentType = currentQ?.question_type;
  const currentPhase = getPhaseForIndex(currentIdx, questions.length);

  // Phase transition detection
  useEffect(() => {
    if (!showDetails && !showStart && !submitted && currentQ) {
      if (currentPhase !== prevPhaseRef.current) {
        // Phase changed! Show splash screen
        setSplashPhase(currentPhase);
        setShowPhaseSplash(true);
        prevPhaseRef.current = currentPhase;
        // Stop any ongoing speech/listening
        stopSpeaking();
        stopListening();
      }
    }
  }, [currentIdx, showDetails, showStart, submitted]);

  const handleDismissSplash = () => {
    setShowPhaseSplash(false);
  };

  const handleAnswerChange = (value: string) => {
    if (!currentQ) return;
    setAnswers((prev) => ({ ...prev, [currentQ.id]: value }));
  };

  const handleSaveAndNext = async () => {
    if (!currentQ || !token) return;
    const answer = currentType === "coding" ? codeContent : (answers[currentQ.id] || "");
    if (!answer.trim()) {
      toast({ title: "Please provide an answer before proceeding", variant: "destructive" });
      return;
    }

    try {
      await submitCandidateAnswer(token, currentQ.id, answer);
      setAnswers((prev) => ({ ...prev, [currentQ.id]: answer }));

      // Stop speaking/listening before moving
      stopSpeaking();
      stopListening();

      if (currentIdx < questions.length - 1) {
        setCurrentIdx(currentIdx + 1);
        setCodeContent("");
        setCodeOutput("");
      }
    } catch (err: any) {
      toast({ title: "Error saving answer", description: err.message, variant: "destructive" });
    }
  };

  const handleRunCode = async () => {
    if (!codeContent.trim() || !interview) return;
    setRunningCode(true);
    setCodeOutput("Running...");
    try {
      const result = await executeCode(interview.id, codeContent, codeLanguage, undefined, token!);
      setCodeOutput(result.output || "No output");
    } catch (err: any) {
      setCodeOutput(`Error: ${err.message}`);
    }
    setRunningCode(false);
  };

  const handleSubmitInterview = async (overrideId?: string, isAutoSubmit?: boolean) => {
    if (!token) return;
    const targetId = overrideId || interview?.id;
    // Only treat as auto-submit when explicitly flagged (timer expiry or proctoring termination).
    // Never infer from remainingSeconds == 0 — the candidate may click Submit right as time expires.
    const auto = Boolean(isAutoSubmit);

    stopSpeaking();
    stopListening();
    proctoring.stopProctoring();
    setLastWarningEvent(null);

    // Save current answer first
    if (currentQ) {
      const answer = currentType === "coding" ? codeContent : (answers[currentQ.id] || "");
      if (answer.trim()) {
        try {
          await submitCandidateAnswer(token, currentQ.id, answer);
        } catch (_) {}
      }
    }

    setSubmitting(true);
    try {
      if (targetId) {
        if (isProctoringActive) {
          try {
            const videoBlob = await proctoring.getRecordedVideoBlob();
            if (videoBlob && token) {
              await uploadProctoringVideo(targetId, videoBlob, token);
            }
          } catch (vErr) {
            console.warn("Video upload on submit error:", vErr);
          }
          if (proctoringSessionId) {
            try {
              await endProctoringSession(proctoringSessionId, token);
            } catch (_) {}
          }
        }

        await updateInterviewStatus(targetId, "completed", token, auto ? "auto_submitted" : "manual");
        try {
          await submitInterviewForScoring(targetId, token);
        } catch (scoreErr) {
          console.warn("Auto-scoring failed, recruiter can trigger manually:", scoreErr);
        }
      }
      toast({
        title: auto ? "Assessment Auto-Submitted!" : "Interview submitted!",
        description: auto ? "Time limit reached. Your assessment has been recorded." : "Thank you for completing the assessment.",
      });
    } catch (err: any) {
      console.warn("Submit error:", err);
    } finally {
      if (token) localStorage.removeItem(`interview_timer_${token}`);
      setSubmitted(true);
      setUseVoiceAgent(false);
      setIsCodingRound(false);
      setSubmitting(false);
    }
  };

  // ─── TTS (Text to Speech) — only Phase 2 & Phase 3 ─────────────────────────
  const speakQuestion = (text: string) => {
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.rate = 0.9;
      utterance.pitch = 1.0;
      utterance.onstart = () => setIsSpeaking(true);
      utterance.onend = () => setIsSpeaking(false);
      utterance.onerror = () => setIsSpeaking(false);
      window.speechSynthesis.speak(utterance);
    } else {
      toast({ title: "Speech synthesis not supported", variant: "destructive" });
    }
  };

  const stopSpeaking = () => {
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  };

  // ─── STT (Speech to Text) — only Phase 3 ──────────────────────────────────
  const stopListening = () => {
    if (recognitionRef.current) {
      try { recognitionRef.current.stop(); } catch (_) { }
      recognitionRef.current = null;
    }
    setIsListening(false);
  };

  const startVoiceTimer = () => {
    setVoiceSeconds(0);
    voiceTimerRef.current = setInterval(() => setVoiceSeconds((s) => s + 1), 1000);
  };

  const stopVoiceTimer = () => {
    if (voiceTimerRef.current) {
      clearInterval(voiceTimerRef.current);
      voiceTimerRef.current = null;
    }
  };

  const toggleListening = () => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      toast({ title: "Speech recognition not supported in this browser", variant: "destructive" });
      return;
    }

    if (isListening) {
      stopListening();
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = "en-US";
    recognition.continuous = true;
    recognition.interimResults = true;

    recognition.onstart = () => {
      setIsListening(true);
      startVoiceTimer();
    };
    recognition.onend = () => {
      setIsListening(false);
      stopVoiceTimer();
      recognitionRef.current = null;
    };
    recognition.onerror = (event: any) => {
      console.error("Speech recognition error:", event.error);
      setIsListening(false);
      stopVoiceTimer();
      recognitionRef.current = null;
    };

    recognition.onresult = (event: any) => {
      let transcript = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        transcript += event.results[i][0].transcript;
      }
      handleAnswerChange(transcript);
    };

    recognitionRef.current = recognition;
    recognition.start();

    // Auto-stop after 90 seconds
    setTimeout(() => {
      if (recognitionRef.current === recognition) {
        stopListening();
      }
    }, 90000);
  };

  // Auto-speak questions in Phase 2 & 3
  useEffect(() => {
    if (!showDetails && !showStart && !submitted && !showPhaseSplash && currentQ) {
      const phase = getPhaseForIndex(currentIdx, questions.length);
      if (phase === 2) {
        const t = setTimeout(() => speakQuestion(currentQ.question_text), 800);
        return () => clearTimeout(t);
      }
    }
  }, [currentIdx, showDetails, showStart, showPhaseSplash]);

  // Cleanup speech on unmount
  useEffect(() => {
    return () => {
      stopSpeaking();
      stopListening();
    };
  }, []);

  // ─── Renders ──────────────────────────────────────────────────────────────────

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <NetworkStatusBanner />
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!token || !interview) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center px-4">
        <div className="text-center">
          <AlertCircle className="h-12 w-12 text-destructive mx-auto mb-4" />
          <h2 className="text-lg font-semibold mb-2">Invalid Interview Link</h2>
          <p className="text-sm text-muted-foreground">This link is invalid or has expired.</p>
        </div>
      </div>
    );
  }

  // ─── Schedule Time Slot Restrictions (Locked or Expired) ──────────────────────
  if (scheduleStatus !== "open" && interview.status !== "completed") {
    const isEarly = scheduleStatus === "not_started";
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center px-4">
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="text-center space-y-6 max-w-md w-full card-elevated rounded-2xl border border-border/50 p-8"
        >
          <div className={`h-16 w-16 rounded-2xl flex items-center justify-center mx-auto ${
            isEarly ? "bg-amber-500/10 text-amber-400" : "bg-destructive/10 text-destructive"
          }`}>
            {isEarly ? <Clock className="h-8 w-8" /> : <Lock className="h-8 w-8" />}
          </div>

          <div className="space-y-2">
            <h2 className="text-2xl font-bold tracking-tight">
              {isEarly ? "Interview Scheduled" : "Interview Window Closed"}
            </h2>
            <p className="text-sm text-muted-foreground leading-relaxed">
              {scheduleMessage}
            </p>
          </div>

          {slotWindowText && (
            <div className="p-4 rounded-xl bg-secondary/40 border border-border/50 text-xs space-y-1.5 text-left">
              <div className="flex items-center gap-2 text-foreground font-semibold">
                <Calendar className="h-3.5 w-3.5 text-primary" /> Allowed Time Window
              </div>
              <p className="text-muted-foreground font-mono">{slotWindowText}</p>
              <p className="text-[10px] text-muted-foreground/75">Timezone: {Intl.DateTimeFormat().resolvedOptions().timeZone}</p>
            </div>
          )}

          <div className="pt-2">
            <Button
              variant="outline"
              className="w-full"
              onClick={() => window.location.reload()}
            >
              Refresh Status
            </Button>
          </div>
        </motion.div>
      </div>
    );
  }

  if (submitted) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center px-4">
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="text-center space-y-6 max-w-md w-full"
        >
          <div className="h-14 w-14 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center mx-auto mb-2 text-primary">
            <CheckCircle2 className="h-7 w-7" />
          </div>
          <div className="space-y-2">
            <h2 className="text-2xl font-bold tracking-tight text-foreground">Interview Submitted</h2>
            <p className="text-xs text-muted-foreground px-4">
              Thank you, <span className="text-foreground font-semibold">{candidateName || "Candidate"}</span>. Your session responses and code submissions have been recorded.
            </p>
          </div>

          <div className="bg-card rounded-xl p-5 border border-border/70 text-left space-y-3.5 shadow-sm">
            <h4 className="text-xs font-semibold text-foreground flex items-center gap-2">
              <Clock className="h-3.5 w-3.5 text-muted-foreground" />
              Next steps
            </h4>
            <ul className="text-xs space-y-3 text-muted-foreground">
              <li className="flex gap-2.5">
                <span className="font-mono text-foreground/50">1.</span>
                <span>The system evaluates your answers, code test suites, and proctoring logs.</span>
              </li>
              <li className="flex gap-2.5">
                <span className="font-mono text-foreground/50">2.</span>
                <span>The hiring team reviews your completed assessment report.</span>
              </li>
              <li className="flex gap-2.5">
                <span className="font-mono text-foreground/50">3.</span>
                <span>You will receive an update regarding your candidacy directly via email.</span>
              </li>
            </ul>
          </div>

          <div className="pt-4 space-y-2">
            <div className="h-px bg-border/60 w-full" />
            <p className="text-[11px] font-mono text-muted-foreground/60 uppercase tracking-wider">
              IntelliHire Assessment Platform
            </p>
          </div>
        </motion.div>
      </div>
    );
  }

  // ─── Candidate Details Screen ─────────────────────────────────────────────────
  if (showDetails) {
    return (
      <div className="min-h-screen bg-background flex flex-col">
        <NetworkStatusBanner />
        <div className="h-16 border-b border-border/70 bg-background/90 backdrop-blur-xl flex items-center justify-between px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 border border-primary/20 text-primary">
              <Brain className="h-4 w-4" />
            </div>
            <div className="flex flex-col">
              <span className="text-sm font-black tracking-tight text-foreground leading-none">IntelliHire</span>
              <span className="text-[9px] text-muted-foreground font-mono uppercase tracking-wider mt-0.5">Secure Candidate Assessment</span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <ThemeToggle />
          </div>
        </div>
        <div className="flex-1 flex items-center justify-center px-4 py-12">
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-md">
            <div className="card-elevated rounded-2xl border border-border/70 p-6 sm:p-8 shadow-xl bg-card/95">
              <div className="mb-6 text-center">
                <span className="text-[10px] font-mono uppercase tracking-widest text-primary font-bold bg-primary/10 px-2 py-0.5 rounded border border-primary/20 inline-block mb-3">
                  Identity Verification
                </span>
                <h2 className="text-xl sm:text-2xl font-black tracking-tight text-foreground">Candidate Check-In</h2>
                <p className="text-xs text-muted-foreground mt-1">
                  Target Role: <strong className="text-foreground">{interview.job_role === "From JD" ? "Software Engineer" : interview.job_role}</strong>
                </p>
              </div>

              <div className="space-y-4 mb-6">
                <div>
                  <label className="text-xs font-semibold text-foreground/90 mb-1.5 block">Full Legal Name <span className="text-destructive">*</span></label>
                  <input
                    type="text"
                    value={candidateName}
                    onChange={(e) => setCandidateName(e.target.value)}
                    placeholder="e.g. Jane Doe"
                    className="w-full h-10 rounded-lg bg-secondary/50 border border-border/70 px-3.5 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary/60 font-medium"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-foreground/90 mb-1.5 block">Email Address <span className="text-destructive">*</span></label>
                  <input
                    type="email"
                    value={candidateEmail}
                    onChange={(e) => setCandidateEmail(e.target.value)}
                    placeholder="e.g. jane.doe@example.com"
                    className="w-full h-10 rounded-lg bg-secondary/50 border border-border/70 px-3.5 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary/60 font-medium"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-foreground/90 mb-1.5 block">Relevant Experience <span className="text-destructive">*</span></label>
                  <input
                    type="text"
                    value={candidateExperience}
                    onChange={(e) => setCandidateExperience(e.target.value)}
                    placeholder="e.g. 4 years in backend distributed systems"
                    className="w-full h-10 rounded-lg bg-secondary/50 border border-border/70 px-3.5 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary/60 font-medium"
                  />
                </div>
              </div>

              <Button variant="hero" className="w-full h-11 text-xs font-bold gap-2 shadow-sm" onClick={handleSaveDetails} disabled={savingDetails}>
                {savingDetails ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                {savingDetails ? "Verifying..." : "Proceed to System Verification"}
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </motion.div>
        </div>
      </div>
    );
  }

  // ─── Start Screen ─────────────────────────────────────────────────────────────
  if (showStart) {
    const techCount = questions.filter((q) => q.question_type === "technical").length;
    const codingCount = questions.filter((q) => q.question_type === "coding").length;
    const behavioralCount = questions.filter((q) => q.question_type === "behavioral").length;

    const total = questions.length;
    const p1End = Math.ceil(total / 2);

    return (
      <div className="min-h-screen bg-background flex flex-col">
        <NetworkStatusBanner />
        <div className="h-16 border-b border-border/70 bg-background/90 backdrop-blur-xl flex items-center justify-between px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 border border-primary/20 text-primary">
              <Brain className="h-4 w-4" />
            </div>
            <div className="flex flex-col">
              <span className="text-sm font-black tracking-tight text-foreground leading-none">IntelliHire</span>
              <span className="text-[9px] text-muted-foreground font-mono uppercase tracking-wider mt-0.5">Assessment Overview</span>
            </div>
          </div>
          <ThemeToggle />
        </div>
        <div className="flex-1 flex items-center justify-center px-4 py-12">
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-lg">
            <div className="card-elevated rounded-2xl border border-border/70 p-6 sm:p-8 bg-card shadow-sm text-center">
              <div className="h-12 w-12 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center mx-auto mb-4 text-primary">
                <Brain className="h-6 w-6" />
              </div>
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight mb-2 text-foreground">Assessment Overview</h2>
              <p className="text-xs text-muted-foreground mb-6">
                Please review the format and expectations before starting the session.
              </p>

              {/* Interview Duration & Scheduled Slot Info */}
              <div className="bg-secondary/30 border border-border/70 rounded-xl p-3.5 mb-4 text-left flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="h-8 w-8 rounded-lg bg-muted flex items-center justify-center text-foreground">
                    <Timer className="h-4 w-4" />
                  </div>
                  <div>
                    <span className="text-xs font-semibold text-foreground block">
                      Time limit: {interview?.duration_minutes || 60} minutes
                    </span>
                    <span className="text-[11px] text-muted-foreground">
                      Auto-submits when the timer reaches zero
                    </span>
                  </div>
                </div>

                {slotWindowText && (
                  <div className="hidden sm:flex items-center gap-1.5 text-[11px] text-muted-foreground bg-muted/50 px-2 py-1 rounded border border-border/50">
                    <Calendar className="h-3 w-3 text-muted-foreground" />
                    <span>Slot active</span>
                  </div>
                )}
              </div>

              {/* Question type breakdown */}
              <div className="bg-muted/20 border border-border/50 rounded-xl p-4 text-xs text-muted-foreground space-y-2 mb-4 text-left">
                {techCount > 0 && (
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Lightbulb className="h-3.5 w-3.5 text-foreground/70" />
                      <span>Technical questions</span>
                    </div>
                    <span className="font-mono text-foreground font-medium">{techCount}</span>
                  </div>
                )}
                {codingCount > 0 && (
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Code2 className="h-3.5 w-3.5 text-foreground/70" />
                      <span>Coding challenges (interactive editor)</span>
                    </div>
                    <span className="font-mono text-foreground font-medium">{codingCount}</span>
                  </div>
                )}
                {behavioralCount > 0 && (
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <MessageSquare className="h-3.5 w-3.5 text-foreground/70" />
                      <span>Behavioral & situational questions</span>
                    </div>
                    <span className="font-mono text-foreground font-medium">{behavioralCount}</span>
                  </div>
                )}
              </div>

              <Button variant="hero" className="w-full h-11 text-xs font-bold gap-2" onClick={handleStart} disabled={starting}>
                {starting ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
                {starting ? "Starting..." : "Begin Assessment"}
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </motion.div>
        </div>
      </div>
    );
  }

  if (showSystemCheck) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center p-4">
        {isProctoringActive ? (
          <PreInterviewCheck
            interview={interview}
            inviteToken={token!}
            onComplete={handleSystemCheckComplete}
            onDeny={() => {
              setShowSystemCheck(false);
              setShowStart(true);
            }}
          />
        ) : (
          <SystemCheck onComplete={handleSystemCheckComplete} />
        )}
      </div>
    );
  }

  // ─── Phase Transition Splash Screen ───────────────────────────────────────────
  if (showPhaseSplash) {
    const cfg = phaseConfig[splashPhase];
    const PhaseIcon = cfg.icon;
    return (
      <div className="min-h-screen bg-background flex flex-col">
        <div className="h-14 border-b border-border/50 bg-background/80 backdrop-blur-xl flex items-center justify-between px-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10">
              <Brain className="h-4 w-4 text-primary" />
            </div>
            <span className="text-base font-bold tracking-tight text-foreground">InterviewAI</span>
          </div>
          <div className="flex items-center gap-1.5 text-sm">
            <Clock className="h-3.5 w-3.5 text-primary" />
            <span className="font-mono font-semibold text-xs">{formatTime(elapsed)}</span>
          </div>
        </div>
        <div className="flex-1 flex items-center justify-center px-4">
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ type: "spring", duration: 0.6 }}
            className="w-full max-w-md text-center"
          >
            <div className="card-elevated rounded-2xl border border-border/50 p-10">
              {/* Phase ring animation */}
              <div className="relative mx-auto mb-8 w-24 h-24">
                <motion.div
                  className={`absolute inset-0 rounded-full ${cfg.bgColor} border-2 border-current ${cfg.color}`}
                  initial={{ scale: 0 }}
                  animate={{ scale: [0, 1.2, 1] }}
                  transition={{ duration: 0.8, ease: "easeOut" }}
                />
                <div className="absolute inset-0 flex items-center justify-center">
                  <PhaseIcon className={`h-10 w-10 ${cfg.color}`} />
                </div>
              </div>

              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.3 }}
              >
                <div className={`text-xs font-bold uppercase tracking-widest ${cfg.color} mb-2`}>
                  Phase {splashPhase} of 3
                </div>
                <h2 className="text-2xl font-bold text-foreground mb-3">{cfg.label}</h2>
                <p className="text-sm text-muted-foreground mb-2">{cfg.description}</p>

                {splashPhase === 1 && (
                  <p className="text-xs text-muted-foreground/80 mb-6">
                    Technical Round: The AI will ask you technical questions. Respond using your voice. Your answers will be transcribed and evaluated.
                  </p>
                )}
                {splashPhase === 2 && (
                  <p className="text-xs text-muted-foreground/80 mb-6">
                    Behavioral Round: We'll discuss your background and soft skills. Speak naturally as if in a real conversation.
                  </p>
                )}
                {splashPhase === 3 && (
                  <p className="text-xs text-muted-foreground/80 mb-6">
                    Coding Round: You'll be given a coding challenge. Use the integrated Monaco Editor to write and test your solution.
                  </p>
                )}
              </motion.div>

              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.6 }}
              >
                <Button variant="hero" className="w-full h-12" onClick={handleDismissSplash}>
                  Continue to Phase {splashPhase}
                  <ArrowRight className="h-4 w-4 ml-1" />
                </Button>
              </motion.div>
            </div>
          </motion.div>
        </div>
      </div>
    );
  }

  // ─── Agentic Voice Interview Logic ──────────────────────────────────────────
  if (useVoiceAgent) {
      return (
        <>
        <NetworkStatusBanner />
      <VoiceInterviewAgent
        interviewId={interview.id}
        inviteToken={token!}
        jobRole={interview.job_role}
        candidateName={candidateName}
        initialRound={interview.current_round}
        remainingSeconds={remainingSeconds}
        onAdvance={async (next) => {
          if (next === "coding") {
            const cqs = await getCodingQuestionsByInterview(interview.id);
            setCodingQuestions(cqs);
            setIsCodingRound(true);
            setUseVoiceAgent(false);
          }
          toast({ title: `🎯 Moving to ${next} round...` });
        }}
        onComplete={async () => {
          stopSpeaking();
          stopListening();
          proctoring.stopProctoring();
          setLastWarningEvent(null);
          if (isProctoringActive) {
            try {
              const videoBlob = await proctoring.getRecordedVideoBlob();
              if (videoBlob && token) {
                await uploadProctoringVideo(interview.id, videoBlob, token);
              }
            } catch (e) {
              console.warn("Failed uploading proctoring video:", e);
            }
            if (proctoringSessionId) {
              try {
                await endProctoringSession(proctoringSessionId, token!);
              } catch (_) {}
            }
          }
          try {
            await updateInterviewStatus(interview.id, "completed", token!, "manual");
            try {
              await submitInterviewForScoring(interview.id, token!);
            } catch (_) {}
          } catch (_) {}
          if (token) localStorage.removeItem(`interview_timer_${token}`);
          toast({
            title: "Interview submitted!",
            description: "Thank you for completing the assessment.",
          });
          setSubmitted(true);
        }}
        />
        <ProctoringOverlay
          warningCount={proctoring.warningCount}
          maxWarnings={proctoringConfig.max_warnings ? Number(proctoringConfig.max_warnings) : (proctoringConfig.strike_limit ? Number(proctoringConfig.strike_limit) : 3)}
          cameraReady={proctoring.cameraReady}
          faceCount={proctoring.faceCount}
          isEnabled={isProctoringActive}
          videoRef={proctoring.videoRef}
          lastWarning={lastWarningEvent}
        />
        </>
    );
  }

  if (isCodingRound && codingQuestions.length > 0) {
    return (
      <>
      <NetworkStatusBanner />
      <CodeInterviewRound
        interviewId={interview.id}
        inviteToken={token!}
        question={codingQuestions[currentCodingIdx]}
        remainingSeconds={remainingSeconds}
        onComplete={async () => {
          if (currentCodingIdx < codingQuestions.length - 1) {
            setCurrentCodingIdx(prev => prev + 1);
          } else {
            stopSpeaking();
            stopListening();
            proctoring.stopProctoring();
            setLastWarningEvent(null);
            if (isProctoringActive) {
              try {
                const videoBlob = await proctoring.getRecordedVideoBlob();
                if (videoBlob && token) {
                  await uploadProctoringVideo(interview.id, videoBlob, token);
                }
              } catch (e) {
                console.warn("Failed uploading proctoring video:", e);
              }
              if (proctoringSessionId) {
                try {
                  await endProctoringSession(proctoringSessionId, token!);
                } catch (_) {}
              }
            }
            try {
              await updateInterviewStatus(interview.id, "completed", token!, "manual");
              try {
                await submitInterviewForScoring(interview.id, token!);
              } catch (_) {}
            } catch (_) {}
            if (token) localStorage.removeItem(`interview_timer_${token}`);
            toast({
              title: "Interview submitted!",
              description: "Thank you for completing the assessment.",
            });
            setSubmitted(true);
            setIsCodingRound(false);
          }
        }}
      />
      <ProctoringOverlay
        warningCount={proctoring.warningCount}
        maxWarnings={proctoringConfig.max_warnings ? Number(proctoringConfig.max_warnings) : (proctoringConfig.strike_limit ? Number(proctoringConfig.strike_limit) : 3)}
        cameraReady={proctoring.cameraReady}
        faceCount={proctoring.faceCount}
        isEnabled={isProctoringActive}
        videoRef={proctoring.videoRef}
        lastWarning={lastWarningEvent}
      />
      </>
    );
  }

  const isLastQuestion = currentIdx === questions.length - 1;
  const answeredCount = Object.keys(answers).length;
  const Icon = typeIcons[currentType] || Lightbulb;
  const phaseCfg = phaseConfig[currentPhase];
  const PhaseIcon = phaseCfg.icon;

  // Phase boundaries for progress visualization
  const total = questions.length;
  const p1End = Math.ceil(total / 2);

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Header */}
      {/* Header bar */}
      <div className="h-14 border-b border-border/50 bg-background/80 backdrop-blur-xl flex items-center justify-between px-3 sm:px-4">
        <div className="flex items-center gap-2 sm:gap-2.5">
          <div className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-lg bg-primary/10">
            <Brain className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-primary" />
          </div>
          <span className="text-sm sm:text-base font-bold tracking-tight text-foreground">InterviewAI</span>
        </div>

        {/* Phase badge */}
        <div className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-full ${phaseCfg.bgColor} border border-current/10`}>
          <PhaseIcon className={`h-3 w-3 sm:h-3.5 sm:w-3.5 ${phaseCfg.color}`} />
          <span className={`text-[10px] sm:text-xs font-semibold ${phaseCfg.color}`}>
            <span className="hidden xs:inline">Phase {currentPhase}: </span>{phaseCfg.label}
          </span>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <div className="text-[11px] sm:text-xs text-muted-foreground hidden xs:block">
            {currentIdx + 1} / {questions.length}
          </div>
          <div className="flex items-center gap-1 sm:gap-1.5 text-xs sm:text-sm">
            <Clock className="h-3 w-3 sm:h-3.5 sm:w-3.5 text-primary" />
            <span className="font-mono font-semibold text-[11px] sm:text-xs">{formatTime(elapsed)}</span>
          </div>
          <ThemeToggle />
        </div>
      </div>

      {/* Multi-phase progress bar */}
      <div className="h-1.5 bg-secondary flex">
        {/* Phase 1 segment */}
        <div className="relative" style={{ width: `${(p1End / total) * 100}%` }}>
          <div
            className="h-full bg-blue-500 transition-all duration-300"
            style={{
              width: currentIdx < p1End
                ? `${((currentIdx + 1) / p1End) * 100}%`
                : "100%",
            }}
          />
        </div>
        <div className="w-px bg-border/80" />
        {/* Phase 2 segment */}
        <div className="relative flex-1">
          <div
            className="h-full bg-emerald-500 transition-all duration-300"
            style={{
              width: currentIdx >= p1End
                ? `${((currentIdx - p1End + 1) / (total - p1End)) * 100}%`
                : "0%",
            }}
          />
        </div>
      </div>

      <div className="flex-1 flex flex-col lg:flex-row">
        {/* Question panel */}
        <div className={`flex-1 flex flex-col ${currentType === "coding" ? "lg:w-1/2" : ""}`}>
          <div className="flex-1 p-6 overflow-y-auto">
            <motion.div key={currentQ.id} initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }}>
              {/* Question type + phase badge */}
              <div className="flex items-center gap-2 mb-4">
                <Icon className="h-4 w-4 text-primary" />
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  {typeLabels[currentType]} • {currentQ.difficulty}
                </span>
              </div>

              {/* Question text */}
              <h3 className="text-lg font-semibold text-foreground mb-6 leading-relaxed flex items-start gap-3">
                <span className="flex-1">{currentQ.question_text}</span>
                {/* TTS button — only in Phase 2 */}
                {(currentPhase === 2) && (
                  <button
                    onClick={() => isSpeaking ? stopSpeaking() : speakQuestion(currentQ.question_text)}
                    className={`shrink-0 p-2 rounded-lg transition-colors ${isSpeaking ? "bg-primary/20 text-primary" : "hover:bg-secondary text-muted-foreground"}`}
                    title={isSpeaking ? "Stop reading" : "Read aloud"}
                  >
                    {isSpeaking
                      ? <VolumeX className={`h-5 w-5 animate-pulse`} />
                      : <Volume2 className="h-5 w-5" />}
                  </button>
                )}
              </h3>

              {/* Phase-specific hint */}
              <div className={`flex items-center gap-2 px-3 py-2 rounded-lg ${phaseCfg.bgColor} mb-4`}>
                <PhaseIcon className={`h-4 w-4 ${phaseCfg.color}`} />
                <span className={`text-xs font-medium ${phaseCfg.color}`}>{phaseCfg.description}</span>
              </div>

              {/* Answer area for non-coding questions */}
              {currentType !== "coding" && currentPhase === 1 && (
                <div className="relative group">
                  <textarea
                    value={answers[currentQ.id] || ""}
                    onChange={(e) => handleAnswerChange(e.target.value)}
                    placeholder="Type your answer here..."
                    rows={10}
                    className="w-full rounded-xl bg-secondary border border-border/50 px-4 py-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary/50 resize-none"
                  />
                </div>
              )}

              {/* ─── Phase 2: Voice Interview UI ─── */}
              {currentType !== "coding" && currentPhase === 2 && (
                <div className="flex flex-col items-center">
                  {/* Microphone area */}
                  <div className="relative flex items-center justify-center my-6">
                    {/* Outer pulsing rings when recording */}
                    {isListening && (
                      <>
                        <motion.div
                          className="absolute w-44 h-44 rounded-full border-2 border-emerald-400/20"
                          animate={{ scale: [1, 1.5, 1], opacity: [0.5, 0, 0.5] }}
                          transition={{ duration: 2, repeat: Infinity, ease: "easeInOut" }}
                        />
                        <motion.div
                          className="absolute w-36 h-36 rounded-full border-2 border-emerald-400/30"
                          animate={{ scale: [1, 1.3, 1], opacity: [0.6, 0.1, 0.6] }}
                          transition={{ duration: 1.5, repeat: Infinity, ease: "easeInOut", delay: 0.3 }}
                        />
                        <motion.div
                          className="absolute w-28 h-28 rounded-full bg-emerald-500/10"
                          animate={{ scale: [1, 1.15, 1] }}
                          transition={{ duration: 1, repeat: Infinity, ease: "easeInOut" }}
                        />
                      </>
                    )}

                    {/* Main mic button */}
                    <button
                      onClick={toggleListening}
                      className={`relative z-10 w-24 h-24 rounded-full flex items-center justify-center transition-all duration-300 ${isListening
                        ? "bg-gradient-to-br from-red-500 to-red-600 text-white shadow-2xl shadow-red-500/30 scale-110"
                        : "bg-gradient-to-br from-emerald-500 to-emerald-600 text-white shadow-xl shadow-emerald-500/20 hover:shadow-2xl hover:shadow-emerald-500/30 hover:scale-105"
                        }`}
                    >
                      {isListening ? (
                        <MicOff className="h-10 w-10" />
                      ) : (
                        <Mic className="h-10 w-10" />
                      )}
                    </button>
                  </div>

                  {/* Status text & timer */}
                  <div className="text-center mb-4">
                    {isListening ? (
                      <motion.div
                        initial={{ opacity: 0, y: 5 }}
                        animate={{ opacity: 1, y: 0 }}
                      >
                        <div className="flex items-center justify-center gap-2 mb-1">
                          <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
                          <span className="text-sm font-semibold text-red-400">Recording</span>
                          <span className="font-mono text-sm text-red-400/80">
                            {Math.floor(voiceSeconds / 60)}:{String(voiceSeconds % 60).padStart(2, "0")}
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground">Speak clearly — tap the button when you're done</p>
                      </motion.div>
                    ) : (
                      <div>
                        {answers[currentQ.id] ? (
                          <p className="text-sm text-emerald-400 font-medium">✓ Answer recorded — tap mic to re-record</p>
                        ) : (
                          <p className="text-sm text-muted-foreground">Tap the microphone and speak your answer</p>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Audio waveform bars when listening */}
                  {isListening && (
                    <div className="flex items-end justify-center gap-1 h-8 mb-4">
                      {Array.from({ length: 20 }).map((_, i) => (
                        <motion.div
                          key={i}
                          className="w-1 rounded-full bg-emerald-400"
                          animate={{
                            height: [4, Math.random() * 28 + 4, 4],
                          }}
                          transition={{
                            duration: 0.4 + Math.random() * 0.4,
                            repeat: Infinity,
                            delay: i * 0.05,
                            ease: "easeInOut",
                          }}
                        />
                      ))}
                    </div>
                  )}

                  {/* Live transcript */}
                  {(answers[currentQ.id] || isListening) && (
                    <div className="w-full mt-2">
                      <div className="flex items-center justify-between mb-2">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                            {isListening ? "Live Transcript" : "Your Answer"}
                          </span>
                          {isListening && (
                            <span className="flex gap-0.5">
                              <span className="w-1 h-1 rounded-full bg-emerald-400 animate-bounce" style={{ animationDelay: "0ms" }} />
                              <span className="w-1 h-1 rounded-full bg-emerald-400 animate-bounce" style={{ animationDelay: "150ms" }} />
                              <span className="w-1 h-1 rounded-full bg-emerald-400 animate-bounce" style={{ animationDelay: "300ms" }} />
                            </span>
                          )}
                        </div>
                        {!isListening && answers[currentQ.id] && (
                          <div className="flex items-center gap-1">
                            <button
                              onClick={() => setShowTranscriptEditor(!showTranscriptEditor)}
                              className="flex items-center gap-1 px-2 py-1 rounded-md text-xs text-muted-foreground hover:text-foreground hover:bg-secondary/60 transition-colors"
                            >
                              <Pencil className="h-3 w-3" />
                              {showTranscriptEditor ? "Done editing" : "Edit transcript"}
                            </button>
                            <button
                              onClick={() => { handleAnswerChange(""); setShowTranscriptEditor(false); }}
                              className="flex items-center gap-1 px-2 py-1 rounded-md text-xs text-muted-foreground hover:text-red-400 hover:bg-red-500/10 transition-colors"
                              title="Clear and re-record"
                            >
                              <RotateCcw className="h-3 w-3" />
                              Clear
                            </button>
                          </div>
                        )}
                      </div>

                      {showTranscriptEditor && !isListening ? (
                        <textarea
                          value={answers[currentQ.id] || ""}
                          onChange={(e) => handleAnswerChange(e.target.value)}
                          rows={5}
                          className="w-full rounded-xl bg-secondary border border-emerald-500/30 px-4 py-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-emerald-500/50 resize-none"
                          placeholder="Edit your transcribed answer..."
                        />
                      ) : (
                        <div className={`w-full rounded-xl border px-4 py-3 text-sm leading-relaxed min-h-[80px] max-h-[200px] overflow-y-auto ${isListening
                          ? "bg-emerald-500/5 border-emerald-500/20 text-foreground"
                          : "bg-secondary/50 border-border/50 text-foreground/90"
                          }`}>
                          {answers[currentQ.id] || (
                            <span className="text-muted-foreground italic">Waiting for your voice...</span>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Empty state — no answer yet and not listening */}
                  {!answers[currentQ.id] && !isListening && (
                    <div className="w-full mt-4 rounded-xl border border-dashed border-border/50 bg-secondary/20 px-6 py-8 text-center">
                      <AudioLines className="h-8 w-8 text-muted-foreground/40 mx-auto mb-3" />
                      <p className="text-sm text-muted-foreground">No answer recorded yet</p>
                      <p className="text-xs text-muted-foreground/60 mt-1">Tap the green microphone button above to start speaking</p>
                    </div>
                  )}
                </div>
              )}
            </motion.div>
          </div>

          {/* Navigation */}
          <div className="p-3 sm:p-4 border-t border-border/50 flex items-center justify-between gap-2">
            <Button
              variant="secondary"
              size="sm"
              className="text-xs px-3 sm:px-4"
              onClick={() => { stopSpeaking(); stopListening(); setCurrentIdx(Math.max(0, currentIdx - 1)); setCodeContent(""); setCodeOutput(""); }}
              disabled={currentIdx === 0}
            >
              Previous
            </Button>

            <div className="flex gap-2">
              {!isLastQuestion ? (
                <Button variant="hero" size="sm" className="text-xs px-3 sm:px-4" onClick={handleSaveAndNext}>
                  Save & Next <ArrowRight className="h-3.5 w-3.5 ml-1" />
                </Button>
              ) : (
                <Button variant="hero" size="sm" className="text-xs px-3 sm:px-4" onClick={() => handleSubmitInterview()} disabled={submitting}>
                  {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : <CheckCircle2 className="h-3.5 w-3.5 mr-1" />}
                  Submit Assessment
                </Button>
              )}
            </div>
          </div>
        </div>

        {/* Code Editor (for coding questions) */}
        {currentType === "coding" && (
          <div className="lg:w-1/2 flex flex-col border-t lg:border-t-0 lg:border-l border-border/50">
            <div className="flex items-center justify-between p-3 border-b border-border/50">
              <div className="flex items-center gap-2">
                <Code2 className="h-4 w-4 text-primary" />
                <span className="text-sm font-medium">Code Editor</span>
              </div>
              <select
                value={codeLanguage}
                onChange={(e) => setCodeLanguage(e.target.value)}
                className="h-7 rounded bg-secondary border border-border/50 px-2 text-xs text-foreground"
              >
                <option value="javascript">JavaScript</option>
                <option value="typescript">TypeScript</option>
                <option value="python">Python</option>
                <option value="java">Java</option>
                <option value="cpp">C++</option>
              </select>
            </div>

            <textarea
              value={codeContent}
              onChange={(e) => setCodeContent(e.target.value)}
              className="flex-1 p-4 bg-background font-mono text-sm text-foreground resize-none focus:outline-none min-h-[300px]"
              placeholder="// Write your solution here..."
              spellCheck={false}
            />

            {codeOutput && (
              <div className="p-3 border-t border-border/50 bg-secondary/30 max-h-32 overflow-y-auto">
                <pre className="text-xs font-mono text-foreground whitespace-pre-wrap">{codeOutput}</pre>
              </div>
            )}

            <div className="flex items-center gap-2 p-3 border-t border-border/50">
              <Button variant="hero" size="sm" onClick={handleRunCode} disabled={runningCode}>
                {runningCode ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : <Play className="h-3 w-3 mr-1" />}
                Run Code
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Proctoring HUD Floating Overlay */}
      <ProctoringOverlay
        warningCount={proctoring.warningCount}
        maxWarnings={proctoringConfig.max_warnings ? Number(proctoringConfig.max_warnings) : (proctoringConfig.strike_limit ? Number(proctoringConfig.strike_limit) : 3)}
        cameraReady={proctoring.cameraReady}
        faceCount={proctoring.faceCount}
        isEnabled={isProctoringActive}
        videoRef={proctoring.videoRef}
        lastWarning={lastWarningEvent}
      />
    </div>
  );
}

// ─── Sub-Components ───────────────────────────────────────────────────────────

function SystemCheck({ onComplete }: { onComplete: () => void }) {
  const [micState, setMicState] = useState<'pending' | 'success' | 'warning'>('pending');
  const [camState, setCamState] = useState<'pending' | 'success' | 'warning'>('pending');
  const [internetState, setInternetState] = useState<'pending' | 'success'>('pending');
  const [checksComplete, setChecksComplete] = useState(false);

  useEffect(() => {
    const runCheck = async () => {
      // Internet check (always succeeds if page loaded)
      setTimeout(() => setInternetState('success'), 600);

      // Microphone check - audio is important but non-blocking
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        setMicState('success');
        stream.getTracks().forEach(t => t.stop());
      } catch {
        setMicState('warning'); // Warn, don't block
      }

      // Camera check - completely optional for voice-only interview
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true });
        setCamState('success');
        stream.getTracks().forEach(t => t.stop());
      } catch {
        setCamState('warning'); // Voice interview works without camera
      }

      // Mark checks as done after all complete
      setTimeout(() => setChecksComplete(true), 800);
    };
    runCheck();
  }, []);

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      className="card-elevated rounded-2xl border border-border/50 p-8 max-w-md w-full text-center space-y-6 shadow-2xl bg-background/50 backdrop-blur-2xl"
    >
      <div className="h-16 w-16 rounded-full bg-primary/10 flex items-center justify-center mx-auto">
        <ShieldCheck className="h-8 w-8 text-primary" />
      </div>
      <div className="space-y-2">
        <h3 className="text-xl font-bold tracking-tight">Pre-Interview Check</h3>
        <p className="text-sm text-muted-foreground">Quick environment verification before we begin.</p>
      </div>

      <div className="space-y-3 text-left">
        <CheckItem icon={Wifi} label="Internet Connection" state={internetState === 'success' ? 'success' : 'pending'} optional={false} />
        <CheckItem icon={Mic} label="Microphone" state={micState} optional={false} />
        <CheckItem icon={Video} label="Camera" state={camState} optional={true} />
      </div>

      {checksComplete && micState === 'warning' && (
        <div className="px-4 py-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-400 text-left">
          ⚠️ Microphone not detected. Please ensure browser permissions are granted for voice responses. You can still proceed and grant permission when prompted.
        </div>
      )}

      <Button
        variant="hero"
        className="w-full h-12"
        onClick={onComplete}
        disabled={!checksComplete}
      >
        {!checksComplete ? (
          <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Checking setup...</>
        ) : (
          <>Continue to Interview<ArrowRight className="h-4 w-4 ml-2" /></>
        )}
      </Button>

      {checksComplete && (
        <p className="text-[10px] text-muted-foreground">This is a voice interview. Use <strong>Chrome or Edge</strong> for best experience.</p>
      )}
    </motion.div>
  );
}

function CheckItem({ icon: Icon, label, state, optional }: { icon: any, label: string, state: 'pending' | 'success' | 'warning', optional?: boolean }) {
  return (
    <div className="flex items-center justify-between p-4 rounded-xl bg-secondary/40 border border-border/50">
      <div className="flex items-center gap-3">
        <div className={`p-2 rounded-lg ${state === 'warning' ? 'bg-amber-500/10' : 'bg-primary/10'}`}>
          <Icon className={`h-4 w-4 ${state === 'warning' ? 'text-amber-400' : 'text-primary'}`} />
        </div>
        <div>
          <span className="text-sm font-medium">{label}</span>
          {optional && <span className="text-[10px] text-muted-foreground ml-2">(optional)</span>}
        </div>
      </div>
      {state === 'pending'
        ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
        : state === 'success'
          ? <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          : <div className="flex items-center gap-1.5 text-xs text-amber-400 font-semibold">
            <AlertCircle className="h-3.5 w-3.5" />
            {optional ? "Not found" : "Unavailable"}
          </div>
      }
    </div>
  );
}
