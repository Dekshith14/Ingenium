/**
 * VoiceInterviewAgent — Bulletproof AI Interview Engine
 *
 * Architecture decisions:
 * - sendToAI is stored in a ref (sendRef.current), never useCallback.
 *   This means the function is ALWAYS reading the latest state via refs.
 *   Zero stale closure bugs possible.
 * - currentRoundRef tracks the round. All API calls read from it directly.
 * - inFlightRef is a hard mutex — only one AI request at a time, ever.
 * - Round transition: AI's last technical message naturally bridges to behavioral.
 *   After speech ends, we update round ref and immediately call behavioral intro.
 *   No splash screens, no delays — seamless like a real human interviewer.
 */

import { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Mic, MicOff, VolumeX, Volume2, RotateCcw, CheckCircle2, PhoneOff, Clock,
  Edit3, Keyboard, Pause, Play, Trash2, Sparkles, Check
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { sendInterviewMessage } from "@/lib/api";

// ─── Types ────────────────────────────────────────────────────────────────────

interface Message { role: "ai" | "user"; content: string; }

interface InterviewMeta {
  focusing_on?: string;
  current_question_index?: number;
  follow_up_count?: number;
  total_questions?: number;  // actual HR-selected count for this round
  current_difficulty?: string;
  difficulty_level?: number;
  selection_reason?: string;
  difficulty_adjustment?: string;
  strengths?: string[];
  weaknesses?: string[];
}

interface Props {
  interviewId: string;
  inviteToken: string;
  jobRole: string;
  initialRound?: string;
  candidateName?: string;
  remainingSeconds?: number | null;
  onAdvance: (next: string) => void;
  onComplete: () => void;
}

// ─── AI Orb ───────────────────────────────────────────────────────────────────

function AIOrb({ speaking, listening, thinking }: { speaking: boolean; listening: boolean; thinking: boolean }) {
  return (
    <div className="relative flex items-center justify-center w-52 h-52">
      <AnimatePresence>
        {speaking && [1, 2, 3].map(i => (
          <motion.div key={i} className="absolute rounded-full border border-cyan-400/25"
            initial={{ width: 200, height: 200, opacity: 0.5 }}
            animate={{ width: 200 + i * 55, height: 200 + i * 55, opacity: 0 }}
            transition={{ duration: 1.8, repeat: Infinity, delay: i * 0.38, ease: "easeOut" }}
          />
        ))}
        {listening && [1, 2].map(i => (
          <motion.div key={`l${i}`} className="absolute rounded-full border border-emerald-400/35"
            initial={{ width: 200, height: 200, opacity: 0.4 }}
            animate={{ width: 200 + i * 45, height: 200 + i * 45, opacity: 0 }}
            transition={{ duration: 1.3, repeat: Infinity, delay: i * 0.28, ease: "easeOut" }}
          />
        ))}
      </AnimatePresence>

      <motion.div
        className="relative w-44 h-44 rounded-full flex items-center justify-center overflow-hidden shadow-2xl"
        animate={{
          boxShadow: speaking
            ? ["0 0 40px rgba(34,211,238,0.35)", "0 0 90px rgba(34,211,238,0.6)", "0 0 40px rgba(34,211,238,0.35)"]
            : listening
            ? ["0 0 30px rgba(52,211,153,0.3)", "0 0 65px rgba(52,211,153,0.5)", "0 0 30px rgba(52,211,153,0.3)"]
            : ["0 0 15px rgba(99,102,241,0.15)", "0 0 25px rgba(99,102,241,0.2)", "0 0 15px rgba(99,102,241,0.15)"],
        }}
        transition={{ duration: 2, repeat: Infinity }}
      >
        <div className={`absolute inset-0 transition-all duration-700 ${
          speaking ? "bg-gradient-to-br from-cyan-900/80 to-blue-900/80"
          : listening ? "bg-gradient-to-br from-emerald-900/80 to-teal-900/80"
          : "bg-gradient-to-br from-slate-800/90 to-indigo-950/90"
        }`} />

        {/* Speaking waveform */}
        {speaking && (
          <div className="relative flex items-center gap-[3px] h-16">
            {[3,7,5,10,6,9,4,8,5,7,3,6,4].map((h, i) => (
              <motion.div key={i} className="w-[5px] rounded-full bg-cyan-300"
                animate={{ scaleY: [0.3, 1, 0.3] }}
                style={{ height: `${h * 4}px`, transformOrigin: "center" }}
                transition={{ duration: 0.45 + i * 0.04, repeat: Infinity, ease: "easeInOut", delay: i * 0.03 }}
              />
            ))}
          </div>
        )}
        {/* Listening waveform */}
        {!speaking && listening && (
          <div className="relative flex items-center gap-1 h-16">
            {[4,6,9,11,6,4].map((h, i) => (
              <motion.div key={i} className="w-[7px] rounded-full bg-emerald-400"
                animate={{ scaleY: [0.2, 1, 0.2] }}
                style={{ height: `${h * 4}px`, transformOrigin: "center" }}
                transition={{ duration: 0.38 + i * 0.07, repeat: Infinity, ease: "easeInOut", delay: i * 0.06 }}
              />
            ))}
          </div>
        )}
        {/* Thinking dots */}
        {thinking && !speaking && !listening && (
          <div className="flex gap-2 items-center">
            {[0, 1, 2].map(i => (
              <motion.div key={i} className="w-3 h-3 rounded-full bg-indigo-400"
                animate={{ y: [0, -10, 0], opacity: [0.4, 1, 0.4] }}
                transition={{ duration: 0.75, repeat: Infinity, delay: i * 0.18 }}
              />
            ))}
          </div>
        )}
        {/* Idle */}
        {!speaking && !listening && !thinking && (
          <span className="text-3xl font-black text-white/20 select-none tracking-wider">AI</span>
        )}
      </motion.div>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function VoiceInterviewAgent({
  interviewId, inviteToken, jobRole,
  candidateName = "Candidate", initialRound = "technical",
  remainingSeconds = null,
  onAdvance, onComplete,
}: Props) {
  const { toast } = useToast();

  // ── UI State ──
  const [messages, setMessages]       = useState<Message[]>([]);
  const [currentRound, setCurrentRound] = useState(initialRound);
  const [isSpeaking, setIsSpeaking]   = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isThinking, setIsThinking]   = useState(false);
  const [transcript, setTranscript]   = useState("");
  const [meta, setMeta]               = useState<InterviewMeta | null>(null);
  const [stage, setStage]             = useState<"intro" | "interviewing" | "closing">("intro");
  const [showTextInput, setShowTextInput] = useState(false);
  const [isManualEditing, setIsManualEditing] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  // total_questions comes from backend metadata — uses actual HR-selected count per round
  const totalQs = meta?.total_questions ?? 5;

  // ── Refs (never stale, safe in all async callbacks) ──
  const inFlightRef    = useRef(false);        // Hard mutex
  const roundRef       = useRef(initialRound); // Always the current round
  const recognitionRef = useRef<any>(null);
  const transcriptRef  = useRef("");
  const pendingSpeakRef = useRef<string | null>(null); // TTS text stashed before unlock
  const audioRef       = useRef<HTMLAudioElement | null>(null);

  // audioUnlocked is STATE (not ref) so the UI re-renders when user clicks ▶ Start Voice
  const [audioUnlocked, setAudioUnlocked] = useState(false);
  // Keep a ref mirror so async callbacks can read it without stale-closure issues
  const audioUnlockedRef = useRef(false);

  // Keep refs in sync
  useEffect(() => { transcriptRef.current = transcript; }, [transcript]);
  useEffect(() => { setCurrentRound(roundRef.current); }, []);

  // ── Core TTS — uses backend edge-tts (Microsoft Neural voices, free) ──────
  // Chrome's speechSynthesis is broken on Windows — all utterances end at 0ms.
  // We POST text to our local FastAPI backend which returns MP3 via edge-tts.
  // We play it using HTML <audio> + a blob URL — works reliably in all browsers.

  const speakInternal = (text: string): Promise<void> => new Promise(async resolve => {
    const clean = text
      .replace(/\*\*/g, "").replace(/\*/g, "").replace(/`/g, "")
      .replace(/\[.*?\]/g, "").trim();

    if (!clean) { resolve(); return; }

    // Stop any currently playing audio
    if (audioRef.current) {
      try {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      } catch (_) {}
      audioRef.current = null;
    }

    console.log("[TTS] Requesting audio from backend...");
    setIsSpeaking(true);

    try {
      const BASE = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8000";
      const resp = await fetch(`${BASE}/functions/v1/tts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: clean, voice: "en-US-AriaNeural" }),
      });

      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        console.error("[TTS] Backend error:", err.detail);
        setIsSpeaking(false);
        resolve();
        return;
      }

      const blob = await resp.blob();
      const url  = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audio.volume = 1.0;
      audio.muted = false;
      audioRef.current = audio;

      audio.onplay  = () => { console.log("[TTS] ▶ Audio playing"); setIsSpeaking(true); };
      audio.onended = () => {
        console.log("[TTS] ■ Audio finished");
        URL.revokeObjectURL(url);
        audioRef.current = null;
        setIsSpeaking(false);
        resolve();
      };
      audio.onerror = (e) => {
        console.error("[TTS] Audio playback error:", e);
        URL.revokeObjectURL(url);
        audioRef.current = null;
        setIsSpeaking(false);
        resolve();
      };

      await audio.play();
    } catch (e) {
      console.error("[TTS] fetch/play failed:", e);
      setIsSpeaking(false);
      resolve();
    }
  });

  // speak() — gates on audioUnlockedRef so user initiates first audio via gesture
  const speak = (text: string): Promise<void> => {
    if (!audioUnlockedRef.current) {
      pendingSpeakRef.current = text;
      return Promise.resolve();
    }
    return speakInternal(text);
  };

  // Called by ▶ Start Voice button — unlocks UX and plays pending intro text
  const unlockAndSpeak = () => {
    if (audioUnlockedRef.current) return;
    audioUnlockedRef.current = true;
    setAudioUnlocked(true);

    const pending = pendingSpeakRef.current;
    pendingSpeakRef.current = null;
    if (pending) speakInternal(pending);
  };

  const stopSpeaking = () => {
    if (audioRef.current) {
      try {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      } catch (_) {}
      audioRef.current = null;
    }
    setIsSpeaking(false);
  };

  // ── Core AI call — stored in ref so it's ALWAYS fresh, never stale ──────

  // We define it with useRef and reassign on every render.
  // This is the canonical pattern to avoid stale useCallback closures.
  const sendRef = useRef<(msg: string | null, roundOverride?: string) => Promise<void>>(null!);

  sendRef.current = async (msg: string | null, roundOverride?: string) => {
    if (inFlightRef.current) {
      console.warn("[AI] Blocked: already in flight.");
      return;
    }
    inFlightRef.current = true;
    setIsThinking(true);

    const round = roundOverride ?? roundRef.current;
    let handledTransition = false; // guard: prevents finally from double-releasing

    if (msg) {
      setMessages(prev => [...prev, { role: "user", content: msg }]);
    }

    try {
      const data = await sendInterviewMessage(interviewId, msg, round, jobRole, inviteToken);

      const aiText       = ((data.response as string) || "Let's continue.").trim();
      const newMeta      = (data.metadata || {}) as InterviewMeta;
      const shouldAdvance = data.shouldAdvance === true;
      // Only read nextRound when shouldAdvance is true — prevents false "completed" defaults
      const nextRound    = shouldAdvance ? ((data.nextRound as string) || "completed") : null;

      setMessages(prev => [...prev, { role: "ai", content: aiText }]);
      setMeta(newMeta);
      setTranscript("");
      setShowTextInput(false);
      setIsManualEditing(false);

      // Stage update
      if (!msg && messages.length === 0) {
        setStage("intro");
      } else if (shouldAdvance && nextRound === "completed") {
        setStage("closing");   // Shows "Thank you" label on last AI card
      } else {
        setStage("interviewing");
      }

      setIsThinking(false);

      // Always wait for AI to finish speaking before any navigation
      await speak(aiText);

      if (shouldAdvance && nextRound === "completed") {
        // ── Interview over — call parent, done. ──────────────────────
        inFlightRef.current = false;
        handledTransition = true;
        onComplete();

      } else if (shouldAdvance && nextRound) {
        // ── Round transition (technical → behavioral) ──────────────────
        // AI already said the bridge ("We'll now shift to behavioral questions")
        // Fire behavioral intro immediately — no splash, no timer.
        onAdvance(nextRound);
        if (nextRound === "coding") {
            inFlightRef.current = false;
            handledTransition = true;
            return; // EXIT - parent will switch views
        }
        roundRef.current = nextRound;
        setCurrentRound(nextRound);
        setMessages([]);
        setMeta(null);
        setStage("intro");
        inFlightRef.current = false;  // Release BEFORE recursive call
        handledTransition = true;
        await sendRef.current(null, nextRound);
      }
      // else: normal Q&A — fall through to finally which releases inFlightRef

    } catch (err: any) {
      console.error("[AI] Error:", err);
      toast({
        title: "Connection issue",
        description: "Please check your connection and try again.",
        variant: "destructive",
      });
      setIsThinking(false);
    } finally {
      // Only release mutex here if a transition handler didn't already do it
      if (!handledTransition) {
        inFlightRef.current = false;
      }
    }
  };

  // Start on mount & cleanup on unmount
  useEffect(() => {
    sendRef.current(null, initialRound);
    return () => {
      stopSpeaking();
      try { recognitionRef.current?.stop(); } catch (_) {}
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Speech Recognition ───────────────────────────────────────────────────

  const startListening = () => {
    if (isSpeaking) stopSpeaking();
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) {
      toast({ title: "Please use Chrome or Edge for voice input", variant: "destructive" });
      return;
    }
    if (recognitionRef.current) return;

    const r = new SR();
    r.lang = "en-US";
    r.continuous = true;
    r.interimResults = true;

    r.onstart  = () => {
      setIsListening(true);
      setIsManualEditing(false);
    };
    r.onend    = () => {
      setIsListening(false);
      recognitionRef.current = null;
    };
    r.onerror  = (e: any) => {
      if (e.error !== "no-speech") console.warn("STT:", e.error);
      setIsListening(false);
      recognitionRef.current = null;
    };
    r.onresult = (e: any) => {
      let t = "";
      for (let i = 0; i < e.results.length; i++) t += e.results[i][0].transcript;
      // Strip noisy tokens like </S>, <s>, etc. from browser speech recognition
      const cleaned = t.replace(/<\/?[sS]>/g, "").replace(/\s+/g, " ");
      setTranscript(cleaned);
    };

    recognitionRef.current = r;
    r.start();
  };

  const cancelListening = () => {
    if (recognitionRef.current) {
      try { recognitionRef.current.stop(); } catch (_) {}
      recognitionRef.current = null;
    }
    setIsListening(false);
  };

  const pauseListening = () => {
    if (recognitionRef.current) {
      try { recognitionRef.current.stop(); } catch (_) {}
      recognitionRef.current = null;
    }
    setIsListening(false);
    setIsManualEditing(true);
  };

  const resumeListening = () => {
    setIsManualEditing(false);
    startListening();
  };

  const handleStartTyping = () => {
    if (isListening) {
      pauseListening();
    }
    setShowTextInput(true);
    setIsManualEditing(true);
    setTimeout(() => {
      textareaRef.current?.focus();
    }, 80);
  };

  const handleTextareaChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    // If mic is live, automatically pause it so speech doesn't overwrite manual edits
    if (isListening) {
      if (recognitionRef.current) {
        try { recognitionRef.current.stop(); } catch (_) {}
        recognitionRef.current = null;
      }
      setIsListening(false);
    }
    setIsManualEditing(true);
    setTranscript(e.target.value);
  };

  const handleTextareaFocus = () => {
    // Pausing mic on focus allows candidate to edit without speech interference
    if (isListening) {
      pauseListening();
    }
  };

  const submitAnswer = () => {
    if (recognitionRef.current) {
      try { recognitionRef.current.stop(); } catch (_) {}
      recognitionRef.current = null;
    }
    setIsListening(false);
    setIsManualEditing(false);
    setShowTextInput(false);

    // Strip out tags like </S>, <s>, [inaudible], etc.
    const cleanAnswer = transcriptRef.current
      .replace(/<\/?[sS]>/g, "")
      .replace(/\[inaudible\]/gi, "")
      .trim();

    if (!cleanAnswer) {
      toast({
        title: "No response entered",
        description: "Please speak or type your answer before submitting.",
        variant: "destructive",
      });
      return;
    }

    setTranscript("");
    sendRef.current(cleanAnswer);
  };

  const cancelResponse = () => {
    if (recognitionRef.current) {
      try { recognitionRef.current.stop(); } catch (_) {}
      recognitionRef.current = null;
    }
    setIsListening(false);
    setIsManualEditing(false);
    setShowTextInput(false);
    setTranscript("");
  };

  // ── Derived ───────────────────────────────────────────────────────────────

  const lastAI   = [...messages].reverse().find(m => m.role === "ai");
  const lastUser = [...messages].reverse().find(m => m.role === "user");
  const qIdx  = meta?.current_question_index ?? 0;
  const fCount = meta?.follow_up_count ?? 0;
  const isTech = currentRound === "technical";
  const roundLabel = isTech ? "Technical Round" : "Behavioral Round";
  const accentColor = isTech ? "text-cyan-400" : "text-emerald-400";
  const cardGradient = isTech
    ? "from-cyan-950/60 to-blue-950/60 border-cyan-500/15"
    : "from-emerald-950/60 to-teal-950/60 border-emerald-500/15";

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen flex flex-col select-none" style={{
      background: "radial-gradient(ellipse at 20% 50%, rgba(30,27,75,0.9) 0%, rgba(2,2,10,1) 55%, rgba(10,20,35,1) 100%)"
    }}>

      {/* ── Top bar ── */}

      <div className="flex items-center justify-between px-8 py-4 border-b border-white/[0.06]">
        <div className="flex items-center gap-2.5">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          <span className="text-[11px] font-bold uppercase tracking-[0.25em] text-white/40">Live Interview</span>
        </div>

        <div className={`flex items-center gap-2 text-xs font-semibold ${accentColor}`}>
          <span className={`w-1.5 h-1.5 rounded-full ${isTech ? "bg-cyan-400" : "bg-emerald-400"}`} />
          {roundLabel}
        </div>

        <div className="flex items-center gap-3 sm:gap-4">
          {remainingSeconds !== null && (
            <div className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-mono font-medium tabular-nums border transition-all ${
              remainingSeconds < 300
                ? "bg-rose-500/15 border-rose-500/40 text-rose-300 animate-pulse"
                : "bg-white/5 border-white/10 text-white/70"
            }`}>
              <Clock className={`h-3.5 w-3.5 ${remainingSeconds < 300 ? "text-rose-400" : "text-primary"}`} />
              <span>
                {Math.floor(remainingSeconds / 60)}:
                {String(remainingSeconds % 60).padStart(2, "0")}
              </span>
            </div>
          )}

          <div className="text-[11px] text-white/40 font-mono tabular-nums hidden sm:block">
            {meta
              ? `${Math.min(qIdx + 1, totalQs)} / ${totalQs}`
              : "—"
            }
            {fCount > 0 && <span className="ml-2 text-amber-400/80">follow-up {fCount}</span>}
          </div>

          <button
            onClick={() => {
              if (confirm("Are you ready to finish and submit your interview?")) {
                stopSpeaking();
                cancelListening();
                onComplete();
              }
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 text-xs font-semibold transition-all shadow-sm"
            title="Finish and submit assessment"
          >
            <PhoneOff className="h-3.5 w-3.5" /> End Interview
          </button>
        </div>
      </div>

      {/* ── Center ── */}
      <div className="flex-1 flex flex-col items-center justify-center gap-8 px-6 py-6">

        {/* Orb + status */}
        <div className="flex flex-col items-center gap-4">
          <AIOrb speaking={isSpeaking} listening={isListening} thinking={isThinking} />

          <div className="text-center min-h-[40px] flex flex-col items-center justify-center gap-1">
            <p className="text-sm font-medium text-white/60 tracking-wide">
              {isSpeaking   ? "Xevyte AI is speaking..."
              : isListening ? "Listening to your response..."
              : isThinking  ? "Analyzing..."
              : stage === "intro" ? "Starting your interview..."
              : "Your turn — tap to answer"}
            </p>
            {isSpeaking && (
              <button onClick={stopSpeaking}
                className="text-[11px] text-white/20 hover:text-white/45 transition-colors flex items-center gap-1">
                <VolumeX className="h-3 w-3" /> skip
              </button>
            )}
          </div>
        </div>

        {/* AI message card */}
        {lastAI && (
          <AnimatePresence mode="wait">
            <motion.div
              key={lastAI.content.slice(0, 25)}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.38 }}
              className={`w-full max-w-2xl rounded-2xl border bg-gradient-to-br backdrop-blur-sm p-6 ${cardGradient}`}
            >
              <div className="flex items-center justify-between mb-3 gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <p className={`text-[10px] font-bold uppercase tracking-[0.22em] ${accentColor}`}>
                    {fCount > 0
                      ? "🔍 Follow-up"
                      : stage === "intro"
                      ? "👋 Introduction"
                      : stage === "closing"
                      ? "🎉 Thank you"
                      : isTech ? "💡 Technical Question" : "🧠 Behavioral Question"}
                  </p>
                  {meta?.current_difficulty && stage !== "intro" && stage !== "closing" && (
                    <span className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider border ${
                      meta.current_difficulty === "hard"
                        ? "bg-rose-500/15 border-rose-500/30 text-rose-300"
                        : meta.current_difficulty === "easy"
                        ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-300"
                        : "bg-amber-500/15 border-amber-500/30 text-amber-300"
                    }`}>
                      L{meta.difficulty_level ?? 3} · {meta.current_difficulty}
                    </span>
                  )}
                  {meta?.focusing_on && stage !== "intro" && stage !== "closing" && (
                    <span className="text-[9px] text-white/50 bg-white/5 px-2 py-0.5 rounded-full border border-white/10 hidden sm:inline-block truncate max-w-[150px]">
                      🎯 {meta.focusing_on}
                    </span>
                  )}
                </div>
                {/* If audio is not yet unlocked, show a pulsing ▶ Start Voice button.
                    It MUST be a direct click handler — Chrome's autoplay policy
                    only allows speechSynthesis inside a user gesture call stack. */}
                {!audioUnlocked ? (
                  <button
                    onClick={unlockAndSpeak}
                    className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-cyan-500/20 hover:bg-cyan-500/35 text-cyan-300 border border-cyan-500/40 text-[11px] font-semibold transition-all animate-pulse"
                    title="Click once to enable AI voice — required by browser security policy"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    <span>▶ Start Voice</span>
                  </button>
                ) : (
                  <button
                    onClick={() => speakInternal(lastAI.content)}
                    disabled={isSpeaking}
                    className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/5 hover:bg-white/10 text-white/70 hover:text-white border border-white/10 text-[11px] font-medium transition-all disabled:opacity-40"
                    title="Replay AI Voice"
                  >
                    <Volume2 className="h-3.5 w-3.5 text-primary" />
                    <span>{isSpeaking ? "Speaking..." : "Listen / Replay"}</span>
                  </button>
                )}
              </div>
              <p className="text-white/88 text-[17px] leading-relaxed font-light">
                "{lastAI.content}"
              </p>
              {meta?.selection_reason && stage !== "intro" && stage !== "closing" && (
                <div className="mt-3 pt-2.5 border-t border-white/[0.08] flex items-start gap-1.5 text-[11px] text-white/50">
                  <Sparkles className="h-3.5 w-3.5 text-primary shrink-0 mt-0.5" />
                  <span className="leading-snug italic font-normal">
                    <strong className="text-white/70 not-italic font-medium">Adaptive Engine:</strong> {meta.selection_reason}
                  </span>
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        )}

        {/* Live transcript — fully editable so candidate can fix STT errors */}
        {/* Live response box — ALWAYS fully editable so candidate can fix STT errors or type directly */}
        <AnimatePresence>
          {(isListening || transcript || showTextInput || isManualEditing) && (
            <motion.div
              initial={{ opacity: 0, height: 0, y: 10 }}
              animate={{ opacity: 1, height: "auto", y: 0 }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.25 }}
              className={`w-full max-w-2xl rounded-xl border p-5 transition-all shadow-xl backdrop-blur-md ${
                isListening
                  ? "border-emerald-500/30 bg-emerald-950/25 shadow-emerald-500/5 ring-1 ring-emerald-500/20"
                  : "border-primary/30 bg-secondary/30 shadow-primary/5 ring-1 ring-primary/20"
              }`}
            >
              <div className="flex items-center justify-between mb-2.5 pb-2 border-b border-white/[0.08]">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-[0.15em] text-emerald-400 flex items-center gap-1.5">
                    {isListening ? (
                      <>
                        <Mic className="h-3.5 w-3.5 animate-pulse text-emerald-400" />
                        Speaking / STT Active
                      </>
                    ) : (
                      <>
                        <Edit3 className="h-3.5 w-3.5 text-cyan-400" />
                        Your Response (Editable)
                      </>
                    )}
                  </span>
                  {isListening && (
                    <span className="flex items-center gap-1 text-[10px] text-emerald-300/80 bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 rounded-full animate-pulse">
                      ● Recording live
                    </span>
                  )}
                  {!isListening && transcript && (
                    <span className="text-[10px] text-cyan-300/80 bg-cyan-500/15 border border-cyan-500/30 px-2 py-0.5 rounded-full">
                      ✏️ Edit anytime before submitting
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {isListening ? (
                    <button
                      type="button"
                      onClick={pauseListening}
                      className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/10 hover:bg-white/15 text-white/80 hover:text-white text-[11px] font-medium transition-colors border border-white/10"
                      title="Pause microphone to edit or type text"
                    >
                      <Pause className="h-3 w-3" />
                      <span>Pause to Edit</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={resumeListening}
                      disabled={isSpeaking || isThinking}
                      className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 text-[11px] font-medium transition-colors border border-emerald-500/30 disabled:opacity-40"
                      title="Continue speaking using microphone"
                    >
                      <Mic className="h-3 w-3" />
                      <span>{transcript ? "Speak More" : "Use Mic"}</span>
                    </button>
                  )}
                  {transcript && (
                    <button
                      type="button"
                      onClick={() => setTranscript("")}
                      className="text-white/40 hover:text-rose-400 transition-colors p-1"
                      title="Clear text"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Fully editable textarea */}
              <div className="relative">
                <textarea
                  ref={textareaRef}
                  value={transcript}
                  onChange={handleTextareaChange}
                  onFocus={handleTextareaFocus}
                  rows={4}
                  placeholder={
                    isListening
                      ? "Listening to your voice... (Click here to pause mic and type/edit anytime)"
                      : "Type or edit your response here... Fix STT errors or add details before submitting."
                  }
                  className="w-full bg-black/20 rounded-lg p-3 text-white/95 text-base leading-relaxed resize-none outline-none border border-white/10 focus:border-primary/50 focus:ring-1 focus:ring-primary/40 placeholder:text-white/30 placeholder:italic transition-all duration-200"
                />
              </div>

              <div className="flex items-center justify-between text-[11px] text-white/40 mt-2">
                <p className="flex items-center gap-1">
                  <span>💡</span>
                  <span>
                    STT misheard something? Click inside the box to fix typos or type your answer directly.
                  </span>
                </p>
                <span className="font-mono text-white/30">
                  {transcript.trim().split(/\s+/).filter(Boolean).length} words
                </span>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Previous answer faint echo */}
        {lastUser && !isListening && !transcript && !showTextInput && stage === "interviewing" && (
          <p className="text-white/12 text-[12px] text-center max-w-xl italic line-clamp-1 px-4">
            You said: "{lastUser.content}"
          </p>
        )}
      </div>

      {/* ── Bottom controls ── */}
      <div className="pb-10 px-6 flex flex-col items-center gap-4">

        {/* Action Buttons */}
        {isListening || transcript.trim() || showTextInput || isManualEditing ? (
          <div className="flex items-center gap-3 flex-wrap justify-center">
            {/* Submit Answer */}
            <motion.button
              onClick={submitAnswer}
              disabled={!transcript.trim() || isThinking}
              whileHover={transcript.trim() && !isThinking ? { scale: 1.03 } : {}}
              whileTap={transcript.trim() && !isThinking ? { scale: 0.97 } : {}}
              className={`flex items-center gap-2.5 px-8 py-3.5 rounded-full text-sm font-semibold tracking-wide transition-all shadow-2xl ${
                transcript.trim() && !isThinking
                  ? "bg-gradient-to-r from-emerald-500 to-teal-600 text-white border border-emerald-400/40 shadow-emerald-500/25 hover:brightness-110"
                  : "bg-white/5 text-white/20 border border-white/8 cursor-not-allowed"
              }`}
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>Submit Answer</span>
            </motion.button>

            {/* Mic Pause / Resume */}
            {isListening ? (
              <motion.button
                onClick={pauseListening}
                whileTap={{ scale: 0.97 }}
                className="flex items-center gap-2 px-5 py-3.5 rounded-full bg-white/10 hover:bg-white/15 text-white border border-white/15 text-xs font-medium transition-colors shadow-lg"
              >
                <Pause className="h-3.5 w-3.5" />
                <span>Pause Mic & Edit</span>
              </motion.button>
            ) : (
              <motion.button
                onClick={resumeListening}
                disabled={isSpeaking || isThinking}
                whileTap={{ scale: 0.97 }}
                className="flex items-center gap-2 px-5 py-3.5 rounded-full bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-xs font-medium transition-colors disabled:opacity-40"
              >
                <Mic className="h-3.5 w-3.5" />
                <span>{transcript ? "Speak More" : "Use Voice"}</span>
              </motion.button>
            )}

            {/* Cancel / Reset */}
            <motion.button
              onClick={cancelResponse}
              whileTap={{ scale: 0.97 }}
              className="flex items-center gap-1.5 px-5 py-3.5 rounded-full text-white/40 hover:text-white/70 border border-white/10 text-xs transition-colors"
            >
              <MicOff className="h-3.5 w-3.5" />
              <span>Cancel</span>
            </motion.button>
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row items-center gap-3">
            <motion.button
              onClick={startListening}
              disabled={isSpeaking || isThinking}
              whileHover={isSpeaking || isThinking ? {} : { scale: 1.04 }}
              whileTap={isSpeaking || isThinking ? {} : { scale: 0.96 }}
              className={`flex items-center gap-3 px-10 py-3.5 rounded-full text-sm font-semibold tracking-wide transition-all duration-200 shadow-2xl ${
                isSpeaking || isThinking
                  ? "bg-white/5 text-white/18 border border-white/8 cursor-not-allowed"
                  : `bg-gradient-to-r ${
                      isTech
                        ? "from-cyan-500 to-blue-600 shadow-cyan-500/20 border-cyan-400/25"
                        : "from-emerald-500 to-teal-600 shadow-emerald-500/20 border-emerald-400/25"
                    } text-white border hover:brightness-110`
              }`}
            >
              <Mic className="h-4 w-4" />
              <span>
                {isThinking
                  ? "AI is thinking..."
                  : isSpeaking
                  ? "AI is speaking..."
                  : "Tap to Speak Answer"}
              </span>
            </motion.button>

            <motion.button
              onClick={handleStartTyping}
              disabled={isSpeaking || isThinking}
              whileHover={isSpeaking || isThinking ? {} : { scale: 1.02 }}
              whileTap={isSpeaking || isThinking ? {} : { scale: 0.98 }}
              className="flex items-center gap-2 px-6 py-3.5 rounded-full bg-white/5 hover:bg-white/10 text-white/70 hover:text-white border border-white/10 text-xs font-medium transition-all disabled:opacity-40"
            >
              <Keyboard className="h-3.5 w-3.5 text-cyan-400" />
              <span>Type Answer Instead</span>
            </motion.button>
          </div>
        )}

        {/* Progress dots */}
        {meta && stage === "interviewing" && totalQs > 0 && (
          <div className="flex items-center gap-2">
            {Array.from({ length: totalQs }, (_, i) => (
              <motion.div
                key={i}
                animate={{
                  width: i === qIdx ? 28 : i < qIdx ? 20 : 14,
                  opacity: i < qIdx ? 0.8 : i === qIdx ? 1 : 0.2,
                }}
                transition={{ duration: 0.4 }}
                className={`h-1.5 rounded-full ${
                  i < qIdx ? "bg-emerald-400"
                  : i === qIdx ? (isTech ? "bg-cyan-400" : "bg-emerald-400")
                  : "bg-white/20"
                }`}
              />
            ))}
          </div>
        )}

        <p className="text-[10px] text-white/12 uppercase tracking-[0.2em]">
          {isListening
            ? "Speak clearly · tap Submit Answer when done"
            : "Xevyte AI Interview Platform"}
        </p>
      </div>
    </div>
  );
}
