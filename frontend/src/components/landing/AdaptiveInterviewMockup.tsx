import React, { useState } from "react";
import { Brain, Volume2, CheckCircle2, AudioLines } from "lucide-react";

export function AdaptiveInterviewMockup() {
  const [activeTurn, setActiveTurn] = useState<number>(0);

  const turns = [
    {
      role: "Ingenium AI interviewer",
      question:
        "You mentioned using Redis for cache invalidation. When multiple workers encounter hot-key expiration simultaneously, how do you prevent cache stampedes?",
      candidateAnswer:
        "We implement mutex locking around the cache refresh call using Redis Redlock or a probabilistic early expiration algorithm (XFetch). Only one background thread queries the primary database while others serve stale cached data until updated.",
      depth: "L5 Senior Backend Competency",
    },
    {
      role: "AI interviewer · Follow-up probe",
      question:
        "Under heavy network partition between cluster nodes, how does your distributed locking strategy guarantee safety without causing split-brain?",
      candidateAnswer:
        "We enforce quorum consensus across an odd number of independent master nodes with a TTL-bounded lock. If consensus isn't acquired within the drift threshold, the lock is proactively released.",
      depth: "Staff Architectural Depth",
    },
  ];

  const current = turns[activeTurn];

  return (
    <div className="flex flex-col justify-between gap-4 font-sans text-xs select-none text-[#F8F7F3]">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10">
        <span className="flex items-center gap-2 font-medium text-xs text-[#F8F7F3] truncate">
          <Brain className="w-4 h-4 text-[#E3F49A] shrink-0" strokeWidth={1.5} />
          <span className="truncate">Adaptive technical interview</span>
        </span>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTurn(0)}
            className={`px-2.5 py-1 rounded-md font-mono text-[11px] whitespace-nowrap transition-colors cursor-pointer ${
              activeTurn === 0
                ? "bg-[#E3F49A] text-[#252429] font-medium"
                : "text-white/60 hover:text-white hover:bg-white/5"
            }`}
          >
            Turn 1
          </button>
          <button
            type="button"
            onClick={() => setActiveTurn(1)}
            className={`px-2.5 py-1 rounded-md font-mono text-[11px] whitespace-nowrap transition-colors cursor-pointer ${
              activeTurn === 1
                ? "bg-[#E3F49A] text-[#252429] font-medium"
                : "text-white/60 hover:text-white hover:bg-white/5"
            }`}
          >
            Turn 2
          </button>
        </div>
      </div>

      {/* Main Dialogue */}
      <div className="space-y-3">
        {/* Interviewer Prompt */}
        <div className="p-3 rounded-lg bg-[#2a2930] border border-white/10 space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="font-medium text-[#E3F49A]">{current.role}</span>
            <span className="text-white/55 flex items-center gap-1 font-mono tabular-nums">
              <Volume2 className="w-3.5 h-3.5 text-[#E3F49A]" strokeWidth={1.5} /> Voice TTS
            </span>
          </div>
          <p className="text-[#F8F7F3]/90 text-xs leading-relaxed">
            &ldquo;{current.question}&rdquo;
          </p>
        </div>

        {/* Candidate Audio & Transcript Capture */}
        <div className="p-3 rounded-lg bg-[#222126] border border-white/10 space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="flex items-center gap-1.5 text-emerald-400 font-medium">
              <AudioLines className="w-3.5 h-3.5" strokeWidth={1.5} /> Candidate response · Live STT
            </span>
            <span className="text-white/55 font-mono tabular-nums">48 words · 140 WPM</span>
          </div>
          <p className="text-white/75 text-xs leading-relaxed">
            &ldquo;{current.candidateAnswer}&rdquo;
          </p>
        </div>
      </div>

      {/* Bottom Evaluation Insight */}
      <div className="pt-3 border-t border-white/10 flex items-center justify-between gap-2 text-[11px] text-white/65">
        <span className="text-emerald-400 font-medium flex items-center gap-1.5 truncate">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} />
          <span className="truncate">{current.depth}</span>
        </span>
        <span className="font-mono text-white/60 whitespace-nowrap tabular-nums">
          Policy: 1 follow-up max
        </span>
      </div>
    </div>
  );
}

export default AdaptiveInterviewMockup;
