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
import { BrandLogo } from "@/components/BrandLogo";
import { motion, AnimatePresence } from "framer-motion";
import {
  Mic, MicOff, VolumeX, Volume2, RotateCcw, CheckCircle2, PhoneOff, Clock,
  Edit3, Keyboard, Pause, Play, Trash2, Sparkles, Check
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { sendInterviewMessage, transcribeAudio } from "@/lib/api";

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
  isEnding?: boolean;
  onAdvance: (next: string) => void;
  onComplete: () => void | Promise<void>;
}

// ─── AI Orb ───────────────────────────────────────────────────────────────────

function AIOrb({ speaking, listening, thinking }: { speaking: boolean; listening: boolean; thinking: boolean }) {
  return (
    <div className="relative flex items-center justify-center w-48 h-48">
      {/* Calm, structured telemetry visualizer */}
      <div
        className="relative w-40 h-40 rounded-full flex items-center justify-center overflow-hidden border border-border/80 bg-card/90 shadow-xs"
      >
        {/* Speaking waveform */}
        {speaking && (
          <div className="relative flex items-center gap-[4px] h-14">
            {[3, 6, 4, 9, 5, 8, 4, 7, 5, 6, 3].map((h, i) => (
              <motion.div
                key={i}
                className="w-[4px] rounded-full bg-primary"
                animate={{ scaleY: [0.3, 1, 0.3] }}
                style={{ height: `${h * 4}px`, transformOrigin: "center" }}
                transition={{ duration: 0.45 + i * 0.04, repeat: Infinity, ease: "easeInOut", delay: i * 0.03 }}
              />
            ))}
          </div>
        )}
        {/* Listening waveform */}
        {!speaking && listening && (
          <div className="relative flex items-center gap-1.5 h-14">
            {[4, 6, 8, 10, 6, 4].map((h, i) => (
              <motion.div
                key={i}
                className="w-[5px] rounded-full bg-emerald-400"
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
            {[0, 1, 2].map((i) => (
              <motion.div
                key={i}
                className="w-2.5 h-2.5 rounded-full bg-primary/70"
                animate={{ y: [0, -6, 0], opacity: [0.4, 1, 0.4] }}
                transition={{ duration: 0.75, repeat: Infinity, delay: i * 0.18 }}
              />
            ))}
          </div>
        )}
        {/* Idle state */}
        {!speaking && !listening && !thinking && (
          <div className="flex flex-col items-center gap-1 text-muted-foreground select-none">
            <span className="text-xs font-mono font-semibold tracking-wider uppercase">Active Session</span>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function VoiceInterviewAgent({
  interviewId, inviteToken, jobRole,
  candidateName = "Candidate", initialRound = "technical",
  remainingSeconds = null,
  isEnding = false,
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
  const [confirmEndOpen, setConfirmEndOpen] = useState(false);
  const [endingLocal, setEndingLocal] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const endingRef = useRef(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  // total_questions comes from backend metadata — uses actual HR-selected count per round
  const totalQs = meta?.total_questions ?? 5;

  // ── Refs (never stale, safe in all async callbacks) ──
  const inFlightRef    = useRef(false);        // Hard mutex
  const roundRef       = useRef(initialRound); // Always the current round
  const recognitionRef = useRef<any>(null);
  const audioFallbackRecorderRef = useRef<MediaRecorder | null>(null);
  const audioFallbackChunksRef = useRef<Blob[]>([]);
  const audioFallbackStreamRef = useRef<MediaStream | null>(null);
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

  const speakInternal = (text: string): Promise<void> =>
    new Promise((resolve) => {
      void (async () => {
        const clean = text
          .replace(/\*\*/g, "").replace(/\*/g, "").replace(/`/g, "")
          .replace(/\[.*?\]/g, "").trim();

        if (!clean) { resolve(); return; }

        // Stop any currently playing audio
        if (audioRef.current) {
          try {
            audioRef.current.pause();
            audioRef.current.currentTime = 0;
          } catch {
            // Ignore media pause error
          }
          audioRef.current = null;
        }

        console.log("[TTS] Requesting audio from backend...");
        setIsSpeaking(true);

        let finished = false;
        const done = () => {
          if (finished) return;
          finished = true;
          setIsSpeaking(false);
          resolve();
        };

        try {
          const BASE = import.meta.env.VITE_API_URL ?? import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8000";
          const controller = new AbortController();
          const fetchTimeout = setTimeout(() => controller.abort(), 12000);
          const resp = await fetch(`${BASE}/functions/v1/tts`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text: clean, voice: "en-US-AriaNeural" }),
            signal: controller.signal,
          }).finally(() => clearTimeout(fetchTimeout));

          if (!resp.ok) {
            const err = await resp.json().catch(() => ({}));
            console.error("[TTS] Backend error:", err.detail);
            done();
            return;
          }

          const blob = await resp.blob();
          const url  = URL.createObjectURL(blob);
          const audio = new Audio(url);
          audio.volume = 1.0;
          audio.muted = false;
          audioRef.current = audio;

          // Safety timeout in case audio.onended never fires
          const safetyTimer = setTimeout(() => {
            URL.revokeObjectURL(url);
            if (audioRef.current === audio) audioRef.current = null;
            done();
          }, 45000);

          audio.onplay  = () => { console.log("[TTS] ▶ Audio playing"); setIsSpeaking(true); };
          audio.onended = () => {
            console.log("[TTS] ■ Audio finished");
            clearTimeout(safetyTimer);
            URL.revokeObjectURL(url);
            audioRef.current = null;
            done();
          };
          audio.onerror = (e) => {
            console.error("[TTS] Audio playback error:", e);
            clearTimeout(safetyTimer);
            URL.revokeObjectURL(url);
            audioRef.current = null;
            done();
          };

          await audio.play();
        } catch (e) {
          console.error("[TTS] fetch/play failed:", e);
          done();
        }
      })();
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
      } catch {
        // Ignore media pause error
      }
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
        if (!endingRef.current) {
          endingRef.current = true;
          setEndingLocal(true);
          onComplete();
        }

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
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore recognition cleanup error on unmount
      }
      if (audioFallbackRecorderRef.current && audioFallbackRecorderRef.current.state !== "inactive") {
        try {
          audioFallbackRecorderRef.current.stop();
        } catch {
          // Ignore recorder stop error on unmount
        }
      }
      audioFallbackStreamRef.current?.getTracks().forEach((t) => t.stop());
      audioFallbackStreamRef.current = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Speech Recognition (with server Whisper STT fallback for Firefox/Safari) ──

  const finalizeFallbackRecording = (): Promise<string | null> =>
    new Promise((resolve) => {
      const recorder = audioFallbackRecorderRef.current;
      const stream = audioFallbackStreamRef.current;
      if (!recorder || recorder.state === "inactive") {
        stream?.getTracks().forEach((t) => t.stop());
        audioFallbackStreamRef.current = null;
        audioFallbackRecorderRef.current = null;
        resolve(null);
        return;
      }

      recorder.onstop = async () => {
        const mime = recorder.mimeType || "audio/webm";
        const chunks = audioFallbackChunksRef.current;
        audioFallbackChunksRef.current = [];
        audioFallbackRecorderRef.current = null;
        stream?.getTracks().forEach((t) => t.stop());
        audioFallbackStreamRef.current = null;

        if (chunks.length === 0) {
          resolve(null);
          return;
        }

        const blob = new Blob(chunks, { type: mime });
        setIsTranscribing(true);
        try {
          const result = await transcribeAudio(blob, inviteToken);
          const text = (result.text || "").trim();
          if (text) {
            const combined = (transcriptRef.current ? `${transcriptRef.current.trim()} ${text}` : text).trim();
            setTranscript(combined);
            transcriptRef.current = combined;
          }
          resolve(text || null);
        } catch (err: any) {
          toast({
            title: "Voice transcription unavailable",
            description: err?.message || "Please type your response directly below.",
            variant: "destructive",
          });
          setShowTextInput(true);
          resolve(null);
        } finally {
          setIsTranscribing(false);
        }
      };

      try {
        recorder.stop();
      } catch {
        stream?.getTracks().forEach((t) => t.stop());
        audioFallbackStreamRef.current = null;
        audioFallbackRecorderRef.current = null;
        resolve(null);
      }
    });

  const startAudioFallbackRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      toast({ title: "Voice input not supported — please type your response", variant: "destructive" });
      setShowTextInput(true);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioFallbackStreamRef.current = stream;
      audioFallbackChunksRef.current = [];
      const recorder = new MediaRecorder(stream);
      recorder.ondataavailable = (evt) => {
        if (evt.data && evt.data.size > 0) audioFallbackChunksRef.current.push(evt.data);
      };
      recorder.start(500);
      audioFallbackRecorderRef.current = recorder;
      setIsListening(true);
      setIsManualEditing(false);
    } catch {
      toast({
        title: "Microphone access denied",
        description: "Allow microphone permissions or type your response instead.",
        variant: "destructive",
      });
      setShowTextInput(true);
    }
  };

  const startListening = () => {
    if (isSpeaking) stopSpeaking();
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) {
      void startAudioFallbackRecording();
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

  const stopRecognitionSafe = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore already-stopped SpeechRecognition error
      }
      recognitionRef.current = null;
    }
  };

  const cancelListening = () => {
    stopRecognitionSafe();
    if (audioFallbackRecorderRef.current && audioFallbackRecorderRef.current.state !== "inactive") {
      audioFallbackRecorderRef.current.onstop = null;
      try {
        audioFallbackRecorderRef.current.stop();
      } catch {
        // Ignore cancel stop error
      }
      audioFallbackRecorderRef.current = null;
      audioFallbackChunksRef.current = [];
    }
    audioFallbackStreamRef.current?.getTracks().forEach((t) => t.stop());
    audioFallbackStreamRef.current = null;
    setIsListening(false);
  };

  const pauseListening = () => {
    stopRecognitionSafe();
    void finalizeFallbackRecording();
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
      stopRecognitionSafe();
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

  const submitAnswer = async () => {
    stopRecognitionSafe();
    setIsListening(false);
    if (audioFallbackRecorderRef.current && audioFallbackRecorderRef.current.state !== "inactive") {
      await finalizeFallbackRecording();
    }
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
    cancelListening();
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
  const accentColor = "text-primary";
  const cardGradient = "bg-card/90 border-border/80";

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen flex flex-col select-none bg-background text-foreground relative">
      {(isEnding || endingLocal) && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-background/85 backdrop-blur-md gap-3">
          <div className="h-10 w-10 rounded-full border-2 border-primary border-t-transparent animate-spin" />
          <p className="text-sm font-semibold text-foreground">Finalizing &amp; submitting your interview...</p>
          <p className="text-xs text-muted-foreground">Please keep this tab open for a moment.</p>
        </div>
      )}

      {/* ── Top bar ── */}

      <div className="flex items-center justify-between px-6 sm:px-8 py-3.5 border-b border-border/70 bg-card/50 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <BrandLogo variant="symbol" size="sm" />
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            <span className="text-[11px] font-mono uppercase tracking-wider text-muted-foreground">Live Assessment</span>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
          <span className="w-1.5 h-1.5 rounded-full bg-primary" />
          {roundLabel}
        </div>

        <div className="flex items-center gap-3 sm:gap-4">
          {remainingSeconds !== null && (
            <div className={`flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-mono font-medium tabular-nums border transition-all ${
              remainingSeconds < 300
                ? "bg-destructive/10 border-destructive/30 text-destructive"
                : "bg-muted/40 border-border/70 text-foreground/80"
            }`}>
              <Clock className={`h-3.5 w-3.5 ${remainingSeconds < 300 ? "text-destructive" : "text-muted-foreground"}`} />
              <span>
                {Math.floor(remainingSeconds / 60)}:
                {String(remainingSeconds % 60).padStart(2, "0")}
              </span>
            </div>
          )}

          <div className="text-[11px] text-muted-foreground font-mono tabular-nums hidden sm:block">
            {meta
              ? `${Math.min(qIdx + 1, totalQs)} / ${totalQs}`
              : "—"
            }
            {fCount > 0 && <span className="ml-2 text-primary">probe {fCount}</span>}
          </div>

          <button
            type="button"
            disabled={isEnding || endingLocal}
            onClick={() => {
              if (stage === "closing") {
                if (endingRef.current) return;
                endingRef.current = true;
                setEndingLocal(true);
                stopSpeaking();
                cancelListening();
                onComplete();
              } else {
                setConfirmEndOpen(true);
              }
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-destructive/10 hover:bg-destructive/20 text-destructive border border-destructive/20 text-xs font-medium transition-all disabled:opacity-50"
            title="Finish and submit assessment"
          >
            <PhoneOff className="h-3.5 w-3.5" />
            {isEnding || endingLocal ? "Ending..." : "End Interview"}
          </button>
        </div>
      </div>

      {/* End Interview Confirmation Modal (avoids browser confirm() suppression in fullscreen) */}
      <AnimatePresence>
        {confirmEndOpen && !(isEnding || endingLocal) && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm px-4"
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="w-full max-w-sm rounded-xl border border-border bg-card p-6 shadow-2xl space-y-4"
            >
              <div className="space-y-1.5">
                <h3 className="text-base font-bold text-foreground">End Interview?</h3>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Are you ready to finish and submit your interview responses? This action cannot be undone.
                </p>
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setConfirmEndOpen(false)}
                  className="px-3.5 py-2 rounded-lg text-xs font-medium bg-secondary text-secondary-foreground hover:bg-secondary/80 transition-colors"
                >
                  Continue Interview
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (endingRef.current) return;
                    endingRef.current = true;
                    setConfirmEndOpen(false);
                    setEndingLocal(true);
                    stopSpeaking();
                    cancelListening();
                    onComplete();
                  }}
                  className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-destructive text-destructive-foreground hover:bg-destructive/90 transition-colors"
                >
                  End &amp; Submit
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Center ── */}
      <div className="flex-1 flex flex-col items-center justify-center gap-8 px-6 py-6">

        {/* Orb + status */}
        <div className="flex flex-col items-center gap-4">
          <AIOrb speaking={isSpeaking} listening={isListening} thinking={isThinking} />

          <div className="text-center min-h-[40px] flex flex-col items-center justify-center gap-1">
            <p className="text-sm font-medium text-muted-foreground tracking-wide">
              {isSpeaking     ? "Interviewer is speaking..."
              : isTranscribing ? "Transcribing your voice response..."
              : isListening   ? "Listening to your response..."
              : isThinking    ? "Analyzing..."
              : stage === "intro" ? "Preparing session..."
              : "Your turn — tap to answer"}
            </p>
            {isSpeaking && (
              <button onClick={stopSpeaking}
                className="text-[11px] text-muted-foreground/60 hover:text-foreground transition-colors flex items-center gap-1">
                <VolumeX className="h-3 w-3" /> Skip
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
              className={`w-full max-w-2xl rounded-xl border p-6 bg-card border-border/80 shadow-sm`}
            >
              <div className="flex items-center justify-between mb-3 gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <p className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
                    {fCount > 0
                      ? "Follow-up question"
                      : stage === "intro"
                      ? "Introduction"
                      : stage === "closing"
                      ? "Summary"
                      : isTech ? "Technical question" : "Behavioral question"}
                  </p>
                  {meta?.current_difficulty && stage !== "intro" && stage !== "closing" && (
                    <span className="px-2 py-0.5 rounded text-[10px] font-mono uppercase tracking-wider border border-border/70 bg-muted/40 text-muted-foreground">
                      Level {meta.difficulty_level ?? 3} · {meta.current_difficulty}
                    </span>
                  )}
                  {meta?.focusing_on && stage !== "intro" && stage !== "closing" && (
                    <span className="text-[10px] text-muted-foreground bg-muted/40 px-2 py-0.5 rounded border border-border/50 hidden sm:inline-block truncate max-w-[180px]">
                      {meta.focusing_on}
                    </span>
                  )}
                </div>
                {/* Audio unlock / replay */}
                {!audioUnlocked ? (
                  <button
                    onClick={unlockAndSpeak}
                    className="flex items-center gap-1.5 px-3 py-1 rounded-md bg-primary text-primary-foreground text-xs font-semibold transition-all"
                    title="Click once to enable audio"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    <span>Enable audio</span>
                  </button>
                ) : (
                  <button
                    onClick={() => speakInternal(lastAI.content)}
                    disabled={isSpeaking}
                    className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-muted/50 hover:bg-muted text-muted-foreground hover:text-foreground border border-border/60 text-xs font-medium transition-all disabled:opacity-40"
                    title="Replay audio"
                  >
                    <Volume2 className="h-3.5 w-3.5 text-primary" />
                    <span>{isSpeaking ? "Speaking..." : "Replay"}</span>
                  </button>
                )}
              </div>
              <p className="text-foreground text-[16px] leading-relaxed font-normal">
                "{lastAI.content}"
              </p>
              {meta?.selection_reason && stage !== "intro" && stage !== "closing" && (
                <div className="mt-3 pt-2.5 border-t border-border/50 flex items-start gap-1.5 text-xs text-muted-foreground">
                  <span className="leading-snug">
                    <strong className="text-foreground font-medium">Evaluation context:</strong> {meta.selection_reason}
                  </span>
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        )}

        {/* Live response box */}
        <AnimatePresence>
          {(isListening || transcript || showTextInput || isManualEditing) && (
            <motion.div
              initial={{ opacity: 0, height: 0, y: 10 }}
              animate={{ opacity: 1, height: "auto", y: 0 }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.25 }}
              className="w-full max-w-2xl rounded-xl border border-border/80 bg-card p-5 transition-all shadow-sm"
            >
              <div className="flex items-center justify-between mb-2.5 pb-2 border-b border-border/50">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                    {isListening ? (
                      <>
                        <Mic className="h-3.5 w-3.5 text-primary" />
                        Recording response
                      </>
                    ) : (
                      <>
                        <Edit3 className="h-3.5 w-3.5 text-foreground/70" />
                        Your response
                      </>
                    )}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  {isListening ? (
                    <button
                      type="button"
                      onClick={pauseListening}
                      className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-muted hover:bg-muted/80 text-foreground text-xs font-medium transition-colors border border-border/60"
                      title="Pause microphone to edit or type text"
                    >
                      <Pause className="h-3 w-3" />
                      <span>Pause to edit</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={resumeListening}
                      disabled={isSpeaking || isThinking}
                      className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-muted hover:bg-muted/80 text-foreground text-xs font-medium transition-colors border border-border/60 disabled:opacity-40"
                      title="Continue speaking using microphone"
                    >
                      <Mic className="h-3 w-3" />
                      <span>{transcript ? "Resume speaking" : "Use microphone"}</span>
                    </button>
                  )}
                  {transcript && (
                    <button
                      type="button"
                      onClick={() => setTranscript("")}
                      className="text-muted-foreground hover:text-destructive transition-colors p-1"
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
                      ? "Listening to your voice... (Click here to pause and edit text)"
                      : "Type or edit your response here before submitting..."
                  }
                  className="w-full bg-secondary/30 rounded-lg p-3 text-foreground text-sm leading-relaxed resize-none outline-none border border-border/70 focus:border-primary/60 focus:ring-1 focus:ring-primary/40 placeholder:text-muted-foreground transition-all duration-200"
                />
              </div>

              <div className="flex items-center justify-between text-[11px] text-muted-foreground mt-2">
                <p>
                  You can edit the transcript or type your response directly before submitting.
                </p>
                <span className="font-mono">
                  {transcript.trim().split(/\s+/).filter(Boolean).length} words
                </span>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Previous answer faint echo */}
        {lastUser && !isListening && !transcript && !showTextInput && stage === "interviewing" && (
          <p className="text-muted-foreground/60 text-xs text-center max-w-xl italic line-clamp-1 px-4">
            Previous response: "{lastUser.content}"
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
              whileTap={transcript.trim() && !isThinking ? { scale: 0.98 } : {}}
              className={`flex items-center gap-2 px-6 py-2.5 rounded-lg text-xs font-semibold tracking-wide transition-all ${
                transcript.trim() && !isThinking
                  ? "bg-primary text-primary-foreground hover:brightness-105 shadow-sm"
                  : "bg-muted text-muted-foreground border border-border/50 cursor-not-allowed"
              }`}
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>Submit Answer</span>
            </motion.button>

            {/* Mic Pause / Resume */}
            {isListening ? (
              <motion.button
                onClick={pauseListening}
                whileTap={{ scale: 0.98 }}
                className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-secondary text-secondary-foreground border border-border/70 text-xs font-medium hover:bg-secondary/80 transition-colors"
              >
                <Pause className="h-3.5 w-3.5" />
                <span>Pause to edit</span>
              </motion.button>
            ) : (
              <motion.button
                onClick={resumeListening}
                disabled={isSpeaking || isThinking}
                whileTap={{ scale: 0.98 }}
                className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-secondary text-secondary-foreground border border-border/70 text-xs font-medium hover:bg-secondary/80 transition-colors disabled:opacity-40"
              >
                <Mic className="h-3.5 w-3.5" />
                <span>{transcript ? "Resume speaking" : "Use voice"}</span>
              </motion.button>
            )}

            {/* Cancel / Reset */}
            <motion.button
              onClick={cancelResponse}
              whileTap={{ scale: 0.98 }}
              className="flex items-center gap-1 px-4 py-2.5 rounded-lg text-muted-foreground hover:text-foreground border border-border/60 text-xs transition-colors"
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
              whileTap={isSpeaking || isThinking ? {} : { scale: 0.98 }}
              className={`flex items-center gap-2 px-6 py-2.5 rounded-lg text-xs font-semibold tracking-wide transition-all shadow-sm ${
                isSpeaking || isThinking
                  ? "bg-muted text-muted-foreground border border-border/50 cursor-not-allowed"
                  : "bg-primary text-primary-foreground hover:brightness-105"
              }`}
            >
              <Mic className="h-4 w-4" />
              <span>
                {isThinking
                  ? "Analyzing response..."
                  : isSpeaking
                  ? "Interviewer is speaking..."
                  : "Speak Answer"}
              </span>
            </motion.button>

            <motion.button
              onClick={handleStartTyping}
              disabled={isSpeaking || isThinking}
              whileTap={isSpeaking || isThinking ? {} : { scale: 0.98 }}
              className="flex items-center gap-2 px-5 py-2.5 rounded-lg bg-secondary text-secondary-foreground hover:bg-secondary/80 border border-border/70 text-xs font-medium transition-all disabled:opacity-40"
            >
              <Keyboard className="h-3.5 w-3.5 text-muted-foreground" />
              <span>Type answer instead</span>
            </motion.button>
          </div>
        )}

        {/* Progress dots */}
        {meta && stage === "interviewing" && totalQs > 0 && (
          <div className="flex items-center gap-1.5">
            {Array.from({ length: totalQs }, (_, i) => (
              <div
                key={i}
                className={`h-1.5 rounded-full transition-all ${
                  i === qIdx ? "w-6 bg-primary" : i < qIdx ? "w-4 bg-primary/40" : "w-3 bg-muted"
                }`}
              />
            ))}
          </div>
        )}

        <p className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground/60">
          Ingenium Assessment Platform
        </p>
      </div>
    </div>
  );
}
