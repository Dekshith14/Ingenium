import React, { useState } from "react";
import { 
  BarChart3, 
  Sparkles, 
  FileText, 
  ArrowRight, 
  Check, 
  Layers, 
  Upload, 
  Github,
  Zap,
  Tag
} from "lucide-react";

interface SkillIntelligenceMockupProps {
  mode?: "skillGraph" | "jdImport";
}

export function SkillIntelligenceMockup({ mode = "skillGraph" }: SkillIntelligenceMockupProps) {
  const [selectedRole, setSelectedRole] = useState<"backend" | "frontend" | "devops">("backend");

  const skillsByRole = {
    backend: [
      { name: "Distributed Cache & Redis", score: 94, level: "Production Master" },
      { name: "PostgreSQL & Query Optimization", score: 88, level: "Senior Competency" },
      { name: "Concurrency & Mutex Locks", score: 90, level: "Senior Competency" },
      { name: "API Rate Limiting & Auth", score: 85, level: "Advanced" },
    ],
    frontend: [
      { name: "React State Architecture", score: 92, level: "Production Master" },
      { name: "DOM Re-render Optimization", score: 86, level: "Senior Competency" },
      { name: "TypeScript Strict Generics", score: 88, level: "Advanced" },
      { name: "WebRTC / Media Stream APIs", score: 82, level: "Proficient" },
    ],
    devops: [
      { name: "Docker Containerization", score: 95, level: "Production Master" },
      { name: "Kubernetes Pod Scheduling", score: 88, level: "Senior Competency" },
      { name: "CI/CD Pipeline Security", score: 84, level: "Advanced" },
      { name: "Prometheus Metric Alerts", score: 80, level: "Proficient" },
    ],
  };

  return (
    <div className="h-full flex flex-col justify-between font-sans text-xs select-none text-slate-100">
      {/* Top Header Bar */}
      <div className="flex items-center justify-between pb-2 border-b border-slate-800 text-[10px]">
        <div className="flex items-center gap-1.5 font-bold text-amber-400 uppercase tracking-wider">
          {mode === "skillGraph" ? (
            <>
              <BarChart3 className="w-3.5 h-3.5 text-amber-400" /> Candidate Competency Map
            </>
          ) : (
            <>
              <Github className="w-3.5 h-3.5 text-teal-400" /> Role & Skill Extraction
            </>
          )}
        </div>

        <div className="flex gap-1">
          {(["backend", "frontend", "devops"] as const).map((r) => (
            <button
              key={r}
              onClick={() => setSelectedRole(r)}
              className={`px-2 py-0.5 rounded text-[9px] font-bold capitalize transition-colors ${
                selectedRole === r
                  ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              {r}
            </button>
          ))}
        </div>
      </div>

      {mode === "skillGraph" ? (
        /* Competency Map Display */
        <div className="my-auto space-y-2 py-1">
          <div className="grid grid-cols-2 gap-2 text-xs">
            {skillsByRole[selectedRole].map((s, idx) => (
              <div key={idx} className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 space-y-1">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="font-bold text-slate-200 truncate">{s.name}</span>
                  <span className="font-mono font-bold text-amber-400">{s.score}%</span>
                </div>
                <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
                  <div className="h-full bg-amber-400 rounded-full" style={{ width: `${s.score}%` }} />
                </div>
                <span className="text-[8.5px] text-muted-foreground uppercase font-mono block">
                  {s.level}
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : (
        /* JD & GitHub Role Extraction Display */
        <div className="my-auto p-3 rounded-xl bg-slate-900 border border-slate-800 space-y-2 font-mono text-[10px]">
          <div className="flex items-center justify-between text-teal-400 text-[11px] font-bold">
            <span className="flex items-center gap-1.5 font-sans">
              <FileText className="w-3.5 h-3.5" /> Parsed Job Description
            </span>
            <span className="text-slate-400 font-mono text-[9px]">Extracted in 1.2s</span>
          </div>

          <p className="text-[10px] text-slate-300 font-sans leading-relaxed">
            &quot;Staff Software Engineer responsible for zero-downtime database sharding, high-throughput caching, and microservice resiliency.&quot;
          </p>

          <div className="pt-1 space-y-1">
            <span className="text-[9px] uppercase font-bold text-slate-400 block font-mono">Synthesized Skill Tags:</span>
            <div className="flex flex-wrap gap-1">
              {["Redis Sharding", "Postgres B-Trees", "Distributed Locks", "Go / Python", "gRPC"].map((t, ti) => (
                <span key={ti} className="px-2 py-0.5 rounded bg-teal-500/10 text-teal-300 border border-teal-500/20 text-[9px]">
                  {t}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Bottom Footer */}
      <div className="pt-2 border-t border-slate-800 flex items-center justify-between text-[10px] text-slate-400 font-mono">
        <span className="text-amber-400">Zero Hallucinations • Transcript Verified</span>
        <span className="text-slate-300">Target Role Mapped</span>
      </div>
    </div>
  );
}

export default SkillIntelligenceMockup;
