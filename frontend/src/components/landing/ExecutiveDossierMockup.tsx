import React, { useState } from "react";
import { 
  FileCheck2, 
  Download, 
  ExternalLink, 
  CheckCircle2, 
  Video, 
  Play, 
  Sparkles, 
  Award,
  Clock,
  ShieldCheck,
  TrendingUp,
  Brain
} from "lucide-react";
import { Badge } from "@/components/ui/badge";

export function ExecutiveDossierMockup() {
  const [activeTab, setActiveTab] = useState<"dossier" | "rubric">("dossier");

  return (
    <div className="h-full flex flex-col justify-between font-sans text-xs select-none text-slate-100">
      {/* Top Header */}
      <div className="flex items-center justify-between pb-2 border-b border-slate-800 text-[10px]">
        <div className="flex items-center gap-1.5 font-bold text-pink-400 uppercase tracking-wider">
          <FileCheck2 className="w-3.5 h-3.5 text-pink-400" /> Executive Candidate Dossier
        </div>

        <div className="flex items-center gap-1.5">
          <button 
            onClick={() => setActiveTab("dossier")}
            className={`px-2 py-0.5 rounded text-[9px] font-bold ${activeTab === "dossier" ? "bg-pink-500/20 text-pink-300 border border-pink-500/40" : "text-slate-400 hover:text-slate-200"}`}
          >
            1-Page Dossier
          </button>
          <button 
            onClick={() => setActiveTab("rubric")}
            className={`px-2 py-0.5 rounded text-[9px] font-bold ${activeTab === "rubric" ? "bg-pink-500/20 text-pink-300 border border-pink-500/40" : "text-slate-400 hover:text-slate-200"}`}
          >
            Rubric Breakdown
          </button>
        </div>
      </div>

      {activeTab === "dossier" ? (
        <div className="my-auto space-y-3">
          {/* Candidate Overview Card */}
          <div className="p-3 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              {/* Dial Score */}
              <div className="relative w-14 h-14 rounded-full border-4 border-pink-500/80 flex flex-col items-center justify-center shrink-0">
                <span className="text-lg font-bold font-mono text-pink-300">88</span>
                <span className="text-[7px] text-slate-400 uppercase font-mono">/ 100</span>
              </div>
              <div className="space-y-0.5">
                <h4 className="font-bold text-slate-200 text-xs">Elena Rostova</h4>
                <p className="text-[10px] text-muted-foreground">Staff Backend Engineer • Cutoff: 60%</p>
                <div className="flex items-center gap-2 pt-0.5">
                  <span className="px-1.5 py-0.2 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 font-bold text-[8px] uppercase">
                    Strong Hire
                  </span>
                  <span className="text-[9px] text-slate-400 flex items-center gap-1 font-mono">
                    <Clock className="w-2.5 h-2.5" /> 42m Total
                  </span>
                </div>
              </div>
            </div>

            {/* Video Thumbnail */}
            <div className="relative w-24 h-14 rounded-lg bg-black border border-slate-700 overflow-hidden flex items-center justify-center shrink-0 group cursor-pointer shadow-md">
              <div className="w-6 h-6 rounded-full bg-pink-500/90 text-white flex items-center justify-center shadow-lg group-hover:scale-110 transition-transform">
                <Play className="w-2.5 h-2.5 ml-0.5 fill-white" />
              </div>
              <span className="absolute bottom-1 right-1 text-[7px] bg-black/80 px-1 rounded text-white font-mono">
                1080p
              </span>
            </div>
          </div>

          {/* Key Findings Flag Pills */}
          <div className="grid grid-cols-2 gap-2 text-[10px]">
            <div className="p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 space-y-0.5">
              <span className="font-bold uppercase text-[9px] block">Verified Strengths</span>
              <p className="text-[9.5px] leading-snug">Excellent concurrency & distributed locks mastery.</p>
            </div>
            <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-300 space-y-0.5">
              <span className="font-bold uppercase text-[9px] block">Architectural Note</span>
              <p className="text-[9.5px] leading-snug">Could dive deeper into database replica failovers.</p>
            </div>
          </div>
        </div>
      ) : (
        /* Rubric Breakdown Tab */
        <div className="my-auto space-y-2 py-1">
          {[
            { label: "Technical Competency", weight: "35%", score: 92, col: "bg-primary" },
            { label: "Coding Problem Solving", weight: "25%", score: 85, col: "bg-primary/80" },
            { label: "System Architecture", weight: "15%", score: 90, col: "bg-primary/65" },
            { label: "Communication & Clarity", weight: "10%", score: 88, col: "bg-emerald-400" },
            { label: "Behavioral & Leadership", weight: "10%", score: 84, col: "bg-slate-400" },
          ].map((item, idx) => (
            <div key={idx} className="space-y-0.5">
              <div className="flex items-center justify-between text-[10px]">
                <span className="text-slate-300 font-medium">{item.label} <span className="text-[9px] text-muted-foreground font-mono">({item.weight})</span></span>
                <span className="font-bold font-mono text-slate-200">{item.score}%</span>
              </div>
              <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
                <div className={`h-full ${item.col} rounded-full`} style={{ width: `${item.score}%` }} />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Bottom Dossier Action Bar */}
      <div className="pt-2 border-t border-slate-800 flex items-center justify-between text-[10px] text-slate-400 font-mono">
        <span className="flex items-center gap-1 text-pink-400 font-bold">
          <Download className="w-3 h-3" /> 1-Click PDF Dossier
        </span>
        <span className="text-slate-300">Audited Integrity Timestamps</span>
      </div>
    </div>
  );
}

export default ExecutiveDossierMockup;
