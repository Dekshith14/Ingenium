import React, { useState } from "react";
import { 
  Users, 
  Clock, 
  CheckCircle2, 
  Search, 
  Filter, 
  ArrowUpRight, 
  ExternalLink,
  ShieldCheck,
  TrendingUp,
  Download,
  Eye,
  FileCheck2,
  Calendar,
  Layers,
  Sparkles,
  GitPullRequest
} from "lucide-react";
import { Badge } from "@/components/ui/badge";

export function RecruiterConsoleMockup() {
  const [selectedFilter, setSelectedFilter] = useState<"all" | "completed" | "in_progress">("all");

  const candidates = [
    {
      name: "Marcus Vance",
      role: "Senior Distributed Systems",
      score: 92,
      status: "completed",
      recommendation: "Strong Hire",
      strikes: 0,
      duration: "42m",
      date: "Today, 14:20",
    },
    {
      name: "Elena Rostova",
      role: "Staff Backend Engineer",
      score: 88,
      status: "completed",
      recommendation: "Hire",
      strikes: 0,
      duration: "38m",
      date: "Today, 11:45",
    },
    {
      name: "David Kim",
      role: "Full Stack Lead",
      score: null,
      status: "in_progress",
      recommendation: "Evaluating...",
      strikes: 1,
      duration: "24m",
      date: "Live Now",
    },
    {
      name: "Sarah Chen",
      role: "Python Data Engineer",
      score: 64,
      status: "completed",
      recommendation: "Needs Review",
      strikes: 2,
      duration: "45m",
      date: "Yesterday",
    },
  ];

  const filtered = selectedFilter === "all" ? candidates : candidates.filter(c => c.status === selectedFilter);

  return (
    <div className="h-full flex flex-col justify-between select-none text-slate-100 font-sans text-xs">
      {/* Top Console Bar */}
      <div className="flex items-center justify-between pb-2 border-b border-slate-800">
        <div className="flex items-center gap-2">
          <div className="h-2 w-2 rounded-full bg-emerald-400" />
          <span className="font-bold text-[11px] text-slate-200">Talent Pipeline Command</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] text-muted-foreground font-mono">124 Screened This Month</span>
        </div>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-3 gap-2 my-2">
        <div className="p-2 rounded-lg bg-slate-900 border border-slate-800 text-left">
          <span className="text-[9px] uppercase font-bold text-slate-400 block font-mono">Screened</span>
          <span className="text-base font-extrabold font-mono text-cyan-400">124</span>
        </div>
        <div className="p-2 rounded-lg bg-slate-900 border border-slate-800 text-left">
          <span className="text-[9px] uppercase font-bold text-slate-400 block font-mono">Passed (60%+)</span>
          <span className="text-base font-extrabold font-mono text-emerald-400">89</span>
        </div>
        <div className="p-2 rounded-lg bg-slate-900 border border-slate-800 text-left">
          <span className="text-[9px] uppercase font-bold text-slate-400 block font-mono">Avg Turnaround</span>
          <span className="text-base font-extrabold font-mono text-purple-400">2.4h</span>
        </div>
      </div>

      {/* Mini Interactive Table */}
      <div className="my-auto rounded-lg border border-slate-800 bg-slate-950/80 overflow-hidden">
        <div className="flex items-center justify-between px-2.5 py-1.5 border-b border-slate-800 bg-slate-900/50 text-[10px] text-slate-400">
          <span className="font-semibold text-slate-300">Recent Candidate Evaluations</span>
          <div className="flex gap-1">
            <button 
              onClick={() => setSelectedFilter("all")} 
              className={`px-1.5 py-0.5 rounded text-[9px] ${selectedFilter === "all" ? "bg-primary text-primary-foreground font-bold" : "hover:text-slate-200"}`}
            >
              All
            </button>
            <button 
              onClick={() => setSelectedFilter("completed")} 
              className={`px-1.5 py-0.5 rounded text-[9px] ${selectedFilter === "completed" ? "bg-primary text-primary-foreground font-bold" : "hover:text-slate-200"}`}
            >
              Completed
            </button>
          </div>
        </div>

        <div className="divide-y divide-slate-800/60 max-h-36 overflow-y-auto">
          {filtered.map((c, idx) => (
            <div key={idx} className="px-2.5 py-1.5 flex items-center justify-between hover:bg-slate-900/70 transition-colors text-[10px]">
              <div className="min-w-0 pr-2">
                <div className="font-bold text-slate-200 truncate">{c.name}</div>
                <div className="text-[9px] text-muted-foreground truncate">{c.role}</div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {c.score !== null ? (
                  <span className="font-mono font-bold text-cyan-400">{c.score}%</span>
                ) : (
                  <span className="text-amber-400 text-[9px] animate-pulse">Live Round</span>
                )}

                <span className={`px-1.5 py-0.5 rounded text-[8px] font-bold uppercase font-mono ${
                  c.recommendation === "Strong Hire" ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30" :
                  c.recommendation === "Hire" ? "bg-cyan-500/15 text-cyan-400 border border-cyan-500/30" :
                  c.recommendation === "Evaluating..." ? "bg-amber-500/15 text-amber-400 border border-amber-500/30" :
                  "bg-rose-500/15 text-rose-400 border border-rose-500/30"
                }`}>
                  {c.recommendation}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Bottom Footer Details */}
      <div className="flex items-center justify-between text-[10px] text-slate-400 pt-2 border-t border-slate-800 font-mono">
        <span className="flex items-center gap-1 text-emerald-400">
          <ShieldCheck className="w-3 h-3" /> Anti-Cheat Verified
        </span>
        <span className="text-slate-300">1-Click Dossier Ready</span>
      </div>
    </div>
  );
}

export default RecruiterConsoleMockup;
