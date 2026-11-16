import React, { useState } from "react";
import { 
  Brain, 
  Sparkles, 
  Mic, 
  Volume2, 
  CheckCircle2, 
  AudioLines,
  MessageSquare,
  ArrowRight
} from "lucide-react";

export function AdaptiveInterviewMockup() {
  const [activeTurn, setActiveTurn] = useState<number>(0);

  const turns = [
    {
      role: "AI Interviewer (Xevyte AI)",
      question: "You mentioned using Redis for cache invalidation. When multiple workers encounter hot-key expiration simultaneously, how do you prevent cache stampedes?",
      candidateAnswer: "We implement mutex locking around the cache refresh call using Redis Redlock or a probabilistic early expiration algorithm (XFetch). Only one background thread queries the primary database while others serve stale cached data until updated.",
      evaluation: "Strong architectural grasp of cache stamping mitigation and mutex coordination.",
      depth: "L5 Senior Backend Competency",
    },
    {
      role: "AI Interviewer (Follow-up Probe)",
      question: "Under heavy network partition between cluster nodes, how does your distributed locking strategy guarantee safety without causing split-brain?",
      candidateAnswer: "We enforce quorum consensus across an odd number of independent master nodes with a TTL-bounded lock. If consensus isn't acquired within the drift threshold, the lock is proactively released.",
      evaluation: "Demonstrated accurate consensus mechanics and split-brain mitigation.",
      depth: "Staff Architectural Depth",
    }
  ];

  const current = turns[activeTurn];

  return (
    <div className="h-full flex flex-col justify-between font-sans text-xs select-none text-slate-100">
      {/* Header */}
      <div className="flex items-center justify-between pb-2 border-b border-slate-800 text-[10px]">
        <span className="flex items-center gap-1.5 font-bold text-cyan-400 uppercase tracking-wider">
          <Brain className="w-3.5 h-3.5 text-cyan-400" /> Adaptive Technical Interview
        </span>
        <div className="flex gap-1.5">
          <button 
            onClick={() => setActiveTurn(0)} 
            className={`px-2 py-0.5 rounded font-mono font-bold text-[9px] ${activeTurn === 0 ? "bg-cyan-500/20 text-cyan-300 border border-cyan-500/40" : "text-slate-400 hover:text-slate-200"}`}
          >
            Turn 1 (Primary)
          </button>
          <button 
            onClick={() => setActiveTurn(1)} 
            className={`px-2 py-0.5 rounded font-mono font-bold text-[9px] ${activeTurn === 1 ? "bg-cyan-500/20 text-cyan-300 border border-cyan-500/40" : "text-slate-400 hover:text-slate-200"}`}
          >
            Turn 2 (1-Follow-Up)
          </button>
        </div>
      </div>

      {/* Main Dialogue Box */}
      <div className="my-auto space-y-2.5">
        {/* Interviewer Prompt */}
        <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 space-y-1">
          <div className="flex items-center justify-between text-[10px] text-cyan-400 font-bold uppercase tracking-wider">
            <span className="flex items-center gap-1">
              <Sparkles className="w-3 h-3" /> {current.role}
            </span>
            <span className="text-slate-400 flex items-center gap-1 font-mono text-[9px]">
              <Volume2 className="w-3 h-3 text-cyan-400" /> Voice TTS
            </span>
          </div>
          <p className="text-slate-200 text-xs leading-relaxed font-sans">
            &quot;{current.question}&quot;
          </p>
        </div>

        {/* Candidate Audio & Transcript Capture */}
        <div className="p-2.5 rounded-lg bg-slate-950/90 border border-slate-800/80 space-y-1">
          <div className="flex items-center justify-between text-[10px] text-emerald-400 font-bold uppercase tracking-wider">
            <span className="flex items-center gap-1">
              <AudioLines className="w-3 h-3 text-emerald-400" /> Candidate Response (Live STT)
            </span>
            <span className="text-slate-400 font-mono text-[9px]">48 words • 140 WPM</span>
          </div>
          <p className="text-slate-300 text-[11px] leading-relaxed italic">
            &quot;{current.candidateAnswer}&quot;
          </p>
        </div>
      </div>

      {/* Bottom Evaluation Insight */}
      <div className="pt-2 border-t border-slate-800 flex items-center justify-between text-[10px] text-slate-400">
        <span className="text-emerald-400 font-semibold flex items-center gap-1">
          <CheckCircle2 className="w-3 h-3" /> {current.depth}
        </span>
        <span className="font-mono text-slate-300">Policy: 1 Max Follow-Up</span>
      </div>
    </div>
  );
}

export default AdaptiveInterviewMockup;
