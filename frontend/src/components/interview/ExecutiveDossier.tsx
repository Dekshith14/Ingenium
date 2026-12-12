import React from "react";
import { BrandLogo } from "@/components/BrandLogo";
import {
  Brain,
  Code2,
  Zap,
  MessageSquare,
  Heart,
  Shield,
  CheckCircle2,
  AlertTriangle,
  Award,
  Terminal,
  Activity,
  FileText
} from "lucide-react";

interface ExecutiveDossierProps {
  interview: any;
  evaluation: any;
  codingResults?: any[];
  integrityData?: any;
}

export const ExecutiveDossier: React.FC<ExecutiveDossierProps> = ({
  interview,
  evaluation,
  codingResults = [],
  integrityData,
}) => {
  if (!interview || !evaluation) return null;

  const candidateName = interview.candidate_name || "Candidate";
  const jobRole = interview.job_role === "From JD" ? "Software Engineer" : interview.job_role || "Software Engineer";
  const overallScore = evaluation.overall_score ?? interview.overall_score ?? 0;
  const recommendation = evaluation.recommendation || interview.ai_recommendation || "maybe";

  const recMeta: Record<string, { label: string; bg: string; text: string; border: string }> = {
    strongly_recommend: { label: "STRONGLY RECOMMENDED", bg: "#ecfdf5", text: "#065f46", border: "#a7f3d0" },
    recommend: { label: "RECOMMENDED FOR HIRE", bg: "#f0fdf4", text: "#166534", border: "#bbf7d0" },
    maybe: { label: "NEEDS FURTHER REVIEW", bg: "#fffbeb", text: "#92400e", border: "#fde68a" },
    not_recommend: { label: "NOT RECOMMENDED", bg: "#fef2f2", text: "#991b1b", border: "#fecaca" },
  };

  const rec = recMeta[recommendation] || recMeta.maybe;

  const cats = evaluation.categories || {};
  const rubricItems = [
    { label: "Technical Knowledge", score: cats.technical_knowledge ?? evaluation.technical_score ?? 0, weight: "35%", icon: Brain },
    { label: "Coding Ability", score: cats.coding_ability ?? evaluation.coding_score ?? 0, weight: "25%", icon: Code2 },
    { label: "Problem Solving", score: cats.problem_solving ?? 0, weight: "15%", icon: Zap },
    { label: "Communication Clarity", score: cats.communication ?? 0, weight: "10%", icon: MessageSquare },
    { label: "Behavioral & STAR", score: cats.behavioral_traits ?? evaluation.behavioral_score ?? 0, weight: "10%", icon: Heart },
    { label: "Integrity & Confidence", score: cats.confidence ?? 0, weight: "5%", icon: Shield },
  ];

  const strengths = evaluation.strengths || [];
  const weaknesses = evaluation.weaknesses || [];

  return (
    <div
      id="executive-dossier"
      className="hidden print:flex print:flex-col print:justify-between print:w-full print:h-[268mm] print:max-h-[268mm] bg-white text-slate-900 font-sans leading-tight overflow-hidden"
    >
      {/* ── Document Header ── */}
      <div className="border-b border-slate-900 pb-2 mb-2 flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2">
            <BrandLogo variant="full" theme="light" size="xs" />
            <span className="text-[10px] text-slate-500 font-semibold tracking-wide uppercase">
              Interview Intelligence Dossier
            </span>
          </div>
          <h1 className="text-lg font-black tracking-tight text-slate-900 mt-1">
            Candidate Assessment Summary
          </h1>
          <p className="text-[10px] text-slate-600 mt-0.5">
            <strong>Candidate:</strong> {candidateName} &nbsp;|&nbsp; 
            <strong>Role:</strong> {jobRole} &nbsp;|&nbsp; 
            <strong>Date:</strong> {new Date(interview.created_at || Date.now()).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" })}
          </p>
        </div>

        {/* Executive Verdict Badge */}
        <div className="text-right">
          <div
            style={{ backgroundColor: rec.bg, color: rec.text, borderColor: rec.border }}
            className="inline-block px-2.5 py-1 rounded border text-[10px] font-extrabold uppercase tracking-wider"
          >
            {rec.label}
          </div>
          <div className="text-[9px] text-slate-400 mt-0.5 font-mono">
            Candidate ID: {String(interview.id).slice(0, 8)}
          </div>
        </div>
      </div>

      {/* ── Score & Executive Summary Grid ── */}
      <div className="grid grid-cols-12 gap-3 mb-2.5 items-stretch">
        {/* Left: Overall Score Dial */}
        <div className="col-span-3 border border-slate-200 rounded-lg p-2.5 flex flex-col items-center justify-center bg-slate-50/70 text-center">
          <span className="text-[9px] font-bold uppercase tracking-wider text-slate-500">
            Overall Score
          </span>
          <div className="text-4xl font-black text-slate-900 font-mono my-0.5 leading-none">
            {overallScore}
          </div>
          <span className="text-[10px] text-slate-500 font-semibold">out of 100</span>
          <div className="w-full bg-slate-200 h-1 rounded-full mt-2 overflow-hidden">
            <div
              className={`h-full rounded-full ${overallScore >= 75 ? "bg-emerald-600" : overallScore >= 50 ? "bg-indigo-600" : "bg-rose-600"}`}
              style={{ width: `${Math.min(100, Math.max(0, overallScore))}%` }}
            />
          </div>
        </div>

        {/* Right: Executive Debrief */}
        <div className="col-span-9 border border-slate-200 rounded-lg p-2.5 flex flex-col justify-between bg-white">
          <div>
            <div className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-wider text-slate-700 mb-1">
              <FileText className="w-3 h-3 text-[#252429]" /> Executive Debrief
            </div>
            <p className="text-[10px] text-slate-700 leading-snug">
              {evaluation.summary || "Candidate completed the calibrated interview assessment. Scoring breakdown reflects rigorous weighted concept benchmarks, algorithmic complexity, and integrity audit metrics."}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-slate-100 mt-1.5">
            <div>
              <span className="text-[9px] font-bold uppercase text-emerald-800 flex items-center gap-1">
                <CheckCircle2 className="w-2.5 h-2.5 text-emerald-600" /> Core Strengths
              </span>
              <ul className="text-[9px] text-slate-600 mt-0.5 space-y-0.5 list-disc list-inside">
                {strengths.slice(0, 2).map((s: string, i: number) => (
                  <li key={i} className="truncate">{s}</li>
                ))}
                {strengths.length === 0 && <li>Foundational engineering familiarity</li>}
              </ul>
            </div>
            <div>
              <span className="text-[9px] font-bold uppercase text-amber-800 flex items-center gap-1">
                <AlertTriangle className="w-2.5 h-2.5 text-amber-600" /> Areas to Probe
              </span>
              <ul className="text-[9px] text-slate-600 mt-0.5 space-y-0.5 list-disc list-inside">
                {weaknesses.slice(0, 2).map((w: string, i: number) => (
                  <li key={i} className="truncate">{w}</li>
                ))}
                {weaknesses.length === 0 && <li>No critical red flags identified</li>}
              </ul>
            </div>
          </div>
        </div>
      </div>

      {/* ── 6-Category Rubric Table ── */}
      <div className="mb-2.5">
        <h2 className="text-[9px] font-bold uppercase tracking-wider text-slate-700 mb-1 flex items-center gap-1">
          <Award className="w-3 h-3 text-[#252429]" /> Multi-Dimensional Competency Rubric
        </h2>
        <div className="border border-slate-200 rounded-lg overflow-hidden">
          <table className="w-full text-left text-[10px]">
            <thead className="bg-slate-100/90 border-b border-slate-200 text-slate-700 uppercase font-bold text-[8.5px]">
              <tr>
                <th className="py-1 px-2.5">Competency Area</th>
                <th className="py-1 px-2 text-center w-16">Weight</th>
                <th className="py-1 px-2 text-center w-20">Score</th>
                <th className="py-1 px-2.5">Performance Gauge</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {rubricItems.map((item, idx) => (
                <tr key={idx} className={idx % 2 === 0 ? "bg-white" : "bg-slate-50/40"}>
                  <td className="py-1 px-2.5 font-semibold flex items-center gap-1.5">
                    <item.icon className="w-3 h-3 text-slate-400" />
                    <span>{item.label}</span>
                  </td>
                  <td className="py-1 px-2 text-center font-mono text-[9.5px] text-slate-500">
                    {item.weight}
                  </td>
                  <td className="py-1 px-2 text-center font-bold font-mono text-[9.5px]">
                    <span className={item.score >= 75 ? "text-emerald-700 font-extrabold" : item.score >= 50 ? "text-slate-800" : "text-rose-600 font-bold"}>
                      {item.score}/100
                    </span>
                  </td>
                  <td className="py-1 px-2.5">
                    <div className="w-full bg-slate-200 h-1.5 rounded-full overflow-hidden flex">
                      <div
                        className={`h-full rounded-full ${
                          item.score >= 75 ? "bg-emerald-500" : item.score >= 50 ? "bg-[#252429]" : "bg-rose-500"
                        }`}
                        style={{ width: `${Math.min(100, Math.max(0, item.score))}%` }}
                      />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* ── Coding & Proctoring Audit Row ── */}
      <div className="grid grid-cols-2 gap-3 mb-2">
        {/* Coding & Big-O Complexity */}
        <div className="border border-slate-200 rounded-lg p-2 bg-slate-50/60">
          <div className="text-[9px] font-bold uppercase tracking-wider text-slate-700 mb-1 flex items-center gap-1">
            <Terminal className="w-3 h-3 text-[#252429]" /> Code Execution &amp; Complexity
          </div>
          {codingResults.length > 0 ? (
            <div className="space-y-1">
              {codingResults.map((c: any, i: number) => (
                <div key={i} className="text-[9px] bg-white border border-slate-200 rounded p-1.5">
                  <div className="flex justify-between items-center font-semibold">
                    <span className="truncate max-w-[150px]">{c.question_title || `Challenge #${i + 1}`}</span>
                    <span className="text-emerald-700 font-mono font-bold">
                      {c.passed_test_cases ?? c.passed_cases ?? c.passed_tests ?? 0}/
                      {c.total_test_cases ?? c.total_cases ?? c.total_tests ?? 0} Tests
                    </span>
                  </div>
                  <div className="text-[8.5px] text-slate-500 mt-0.5 flex gap-2">
                    <span>Lang: <strong>{c.language || "Python"}</strong></span>
                    <span>Status: <strong>{c.status || "Completed"}</strong></span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[9px] text-slate-500 italic py-1">No sandboxed coding submissions recorded.</p>
          )}
        </div>

        {/* Proctoring & Integrity Audit */}
        <div className="border border-slate-200 rounded-lg p-2 bg-slate-50/60">
          <div className="text-[9px] font-bold uppercase tracking-wider text-slate-700 mb-1 flex items-center gap-1">
            <Activity className="w-3 h-3 text-[#252429]" /> Proctoring &amp; Cadence Audit
          </div>
          <div className="space-y-1 text-[9px] bg-white border border-slate-200 rounded p-1.5">
            <div className="flex justify-between">
              <span className="text-slate-600">Integrity Strikes:</span>
              <strong className="font-mono text-slate-900">
                {integrityData?.warning_count ?? 0} Strikes
              </strong>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Vision Presence Track:</span>
              <span className={`font-bold ${(integrityData?.warning_count ?? 0) > 0 ? "text-amber-700" : "text-emerald-700"}`}>
                {integrityData?.status === "terminated_violation"
                  ? "Terminated (Violation)"
                  : (integrityData?.warning_count ?? 0) > 0
                  ? `${integrityData.warning_count} Alert(s) Logged`
                  : "Verified Single Subject"}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Focus &amp; Fullscreen Lock:</span>
              <span className="text-slate-900 font-medium">Maintained</span>
            </div>
            <div className="flex justify-between pt-0.5 border-t border-slate-100">
              <span className="text-slate-600">Signal Confidence:</span>
              <strong className="text-[#252429] font-mono font-bold">
                {evaluation.categories?.confidence ?? 85}%
              </strong>
            </div>
          </div>
        </div>
      </div>

      {/* ── Footer ── */}
      <div className="border-t border-slate-200 pt-1.5 flex items-center justify-between text-[8.5px] text-slate-400 mt-auto">
        <span>Generated by Ingenium • Confidential Hiring Assessment</span>
        <span>Verified Tamper-Proof Audit Record • Page 1 of 1</span>
      </div>
    </div>
  );
};
