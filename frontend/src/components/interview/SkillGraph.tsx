import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Network, Brain, Code2, MessageSquare, Layers,
  TrendingUp, TrendingDown,
  Minus, Info, Sparkles, X, BarChart2, Zap,
  CheckCircle2, AlertTriangle, HelpCircle
} from "lucide-react";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface SkillEvidence {
  question: string;
  answer_snippet: string;
  score: number | null;
  type: "technical" | "coding" | "behavioral" | string;
}

export interface SkillItem {
  skill: string;
  score: number | null;
  confidence: "high" | "medium" | "low";
  level: "Strong" | "Moderate" | "Weak" | "Untested";
  category: "technical" | "coding" | "behavioral" | "system_design" | string;
  evidence: SkillEvidence[];
}

interface SkillGraphProps {
  skills: SkillItem[];
  candidateName?: string;
  jobRole?: string;
}

// ─── Palettes & helpers ───────────────────────────────────────────────────────

const LEVEL_CONFIG = {
  Strong: {
    color: "hsl(150, 60%, 45%)",
    bg: "rgba(34,197,94,0.08)",
    border: "rgba(34,197,94,0.25)",
    text: "text-emerald-400",
    badge: "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30",
    icon: TrendingUp,
  },
  Moderate: {
    color: "hsl(38, 92%, 50%)",
    bg: "rgba(234,179,8,0.08)",
    border: "rgba(234,179,8,0.25)",
    text: "text-amber-400",
    badge: "bg-amber-500/15 text-amber-300 border border-amber-500/30",
    icon: Minus,
  },
  Weak: {
    color: "hsl(0, 72%, 51%)",
    bg: "rgba(239,68,68,0.08)",
    border: "rgba(239,68,68,0.25)",
    text: "text-red-400",
    badge: "bg-red-500/15 text-red-300 border border-red-500/30",
    icon: TrendingDown,
  },
  Untested: {
    color: "hsl(215, 20%, 40%)",
    bg: "rgba(100,116,139,0.08)",
    border: "rgba(100,116,139,0.20)",
    text: "text-slate-400",
    badge: "bg-slate-500/15 text-slate-300 border border-slate-500/30",
    icon: HelpCircle,
  },
};

const CATEGORY_ICONS: Record<string, any> = {
  technical:     Brain,
  coding:        Code2,
  behavioral:    MessageSquare,
  system_design: Layers,
};

const CATEGORY_COLORS: Record<string, string> = {
  technical:     "hsl(190, 95%, 50%)",
  coding:        "hsl(220, 90%, 60%)",
  behavioral:    "hsl(280, 60%, 55%)",
  system_design: "hsl(150, 60%, 45%)",
};

const TYPE_LABELS: Record<string, string> = {
  technical:  "Technical",
  coding:     "Coding",
  behavioral: "Behavioral",
};

function confidenceDot(confidence: string) {
  const map: Record<string, string> = {
    high:   "bg-emerald-400",
    medium: "bg-amber-400",
    low:    "bg-slate-500",
  };
  return <span className={`inline-block w-1.5 h-1.5 rounded-full ${map[confidence] ?? "bg-slate-500"} mr-1`} />;
}

function ScoreArc({ score, color }: { score: number | null; color: string }) {
  if (score === null) {
    return (
      <div className="relative w-16 h-16 flex items-center justify-center">
        <svg viewBox="0 0 48 48" className="w-16 h-16 -rotate-90">
          <circle cx="24" cy="24" r="18" fill="none" strokeWidth="4" stroke="hsl(222, 20%, 18%)" />
        </svg>
        <span className="absolute text-[10px] text-slate-500 font-semibold">N/A</span>
      </div>
    );
  }
  const r = 18;
  const circumference = 2 * Math.PI * r;
  const dash = (score / 100) * circumference;
  return (
    <div className="relative w-16 h-16 flex items-center justify-center">
      <svg viewBox="0 0 48 48" className="w-16 h-16 -rotate-90">
        <circle cx="24" cy="24" r={r} fill="none" strokeWidth="4" stroke="hsl(222, 20%, 18%)" />
        <circle
          cx="24" cy="24" r={r} fill="none"
          strokeWidth="4" stroke={color}
          strokeDasharray={`${dash} ${circumference}`}
          strokeLinecap="round"
          style={{ filter: `drop-shadow(0 0 4px ${color}60)` }}
        />
      </svg>
      <span className="absolute text-sm font-bold" style={{ color }}>{score}</span>
    </div>
  );
}

// ─── Evidence Panel ───────────────────────────────────────────────────────────

function EvidencePanel({
  skill,
  evidence,
  category,
  onClose,
}: {
  skill: string;
  evidence: SkillEvidence[];
  category: string;
  onClose: () => void;
}) {
  const catColor = CATEGORY_COLORS[category] || "hsl(190, 95%, 50%)";
  const CatIcon = CATEGORY_ICONS[category] || Brain;

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.97, y: 6 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.97, y: 6 }}
      transition={{ duration: 0.2 }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/70 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Modal */}
      <div
        className="relative w-full max-w-xl rounded-2xl border overflow-hidden shadow-2xl"
        style={{
          background: "linear-gradient(145deg, hsl(222, 44%, 8%), hsl(222, 44%, 6%))",
          borderColor: `${catColor}40`,
          boxShadow: `0 0 60px -10px ${catColor}30`,
        }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between px-5 py-4 border-b"
          style={{ borderColor: `${catColor}25`, background: `${catColor}08` }}
        >
          <div className="flex items-center gap-2.5">
            <div
              className="h-8 w-8 rounded-lg flex items-center justify-center"
              style={{ background: `${catColor}18`, border: `1px solid ${catColor}35` }}
            >
              <CatIcon className="h-4 w-4" style={{ color: catColor }} />
            </div>
            <div>
              <div className="text-sm font-bold text-foreground">{skill}</div>
              <div className="text-[11px] text-muted-foreground capitalize">
                {category.replace("_", " ")} &middot; {evidence.length} evidence point{evidence.length !== 1 ? "s" : ""}
              </div>
            </div>
          </div>
          <button
            onClick={onClose}
            className="h-7 w-7 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Evidence list */}
        <div className="p-4 space-y-3 max-h-[60vh] overflow-y-auto">
          {evidence.length === 0 ? (
            <div className="text-center py-8 text-sm text-muted-foreground italic">
              No direct evidence recorded — skill inferred from JD requirements.
            </div>
          ) : (
            evidence.map((ev, i) => {
              const evScore = ev.score;
              const evColor = evScore === null ? "hsl(215, 20%, 40%)"
                : evScore >= 80 ? "hsl(150, 60%, 45%)"
                : evScore >= 55 ? "hsl(38, 92%, 50%)"
                : "hsl(0, 72%, 51%)";
              return (
                <div
                  key={i}
                  className="rounded-xl border p-3.5 space-y-2"
                  style={{ background: "hsl(222, 30%, 10%)", borderColor: "hsl(222, 20%, 18%)" }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[11px] uppercase font-semibold tracking-wider text-muted-foreground">
                      {ev.type === "coding"
                        ? <Code2 className="h-3 w-3" />
                        : ev.type === "behavioral"
                        ? <MessageSquare className="h-3 w-3" />
                        : <Brain className="h-3 w-3" />}
                      {TYPE_LABELS[ev.type] ?? ev.type}
                    </div>
                    {evScore !== null && (
                      <span
                        className="text-xs font-bold px-2 py-0.5 rounded-full"
                        style={{ color: evColor, background: `${evColor}18`, border: `1px solid ${evColor}35` }}
                      >
                        {evScore}/100
                      </span>
                    )}
                  </div>
                  <p className="text-sm font-medium text-foreground/90 leading-snug">{ev.question}</p>
                  {ev.answer_snippet && (
                    <div className="p-2.5 rounded-lg bg-secondary/30 border border-border/40">
                      <p className="text-xs text-muted-foreground leading-relaxed italic">
                        &ldquo;{ev.answer_snippet}&rdquo;
                      </p>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer hint */}
        <div className="px-5 py-3 border-t border-border/30 flex items-center gap-1.5 text-[11px] text-muted-foreground">
          <Info className="h-3 w-3 shrink-0" />
          Scores are AI-evaluated rubric assessments from the interview session.
        </div>
      </div>
    </motion.div>
  );
}

// ─── Skill Card ───────────────────────────────────────────────────────────────

function SkillCard({
  skill,
  index,
  onSelect,
}: {
  skill: SkillItem;
  index: number;
  onSelect: (s: SkillItem) => void;
}) {
  const cfg = LEVEL_CONFIG[skill.level] ?? LEVEL_CONFIG.Untested;
  const safeCategory = skill.category || "technical";
  const safeEvidence = Array.isArray(skill.evidence) ? skill.evidence : [];
  const CatIcon = CATEGORY_ICONS[safeCategory] || Brain;
  const LevelIcon = cfg.icon;
  const catColor = CATEGORY_COLORS[safeCategory] || "hsl(190, 95%, 50%)";

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.06, duration: 0.35 }}
      onClick={() => onSelect(skill)}
      className="group cursor-pointer rounded-xl border p-4 transition-all duration-300 hover:-translate-y-0.5"
      style={{
        background: cfg.bg,
        borderColor: cfg.border,
        boxShadow: `0 2px 12px -4px ${cfg.color}20`,
      }}
      onMouseEnter={(e) => {
        const el = e.currentTarget as HTMLDivElement;
        el.style.boxShadow = `0 4px 24px -4px ${cfg.color}35`;
        el.style.borderColor = `${cfg.color}50`;
      }}
      onMouseLeave={(e) => {
        const el = e.currentTarget as HTMLDivElement;
        el.style.boxShadow = `0 2px 12px -4px ${cfg.color}20`;
        el.style.borderColor = cfg.border;
      }}
    >
      <div className="flex items-center gap-3">
        {/* Arc */}
        <ScoreArc score={skill.score} color={cfg.color} />

        {/* Info */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 mb-0.5 flex-wrap">
            <span className="text-sm font-semibold text-foreground truncate">{skill.skill}</span>
            <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full uppercase tracking-wide ${cfg.badge}`}>
              {skill.level}
            </span>
          </div>

          <div className="flex items-center gap-2 text-[11px] text-muted-foreground mb-2">
            <CatIcon className="h-3 w-3" style={{ color: catColor }} />
            <span className="capitalize">{safeCategory.replace("_", " ")}</span>
            <span>&middot;</span>
            {confidenceDot(skill.confidence)}
            <span className="capitalize">{skill.confidence} confidence</span>
          </div>

          {/* Progress bar */}
          <div className="h-1.5 rounded-full bg-secondary overflow-hidden">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: skill.score !== null ? `${skill.score}%` : "4%" }}
              transition={{ duration: 0.8, delay: index * 0.06 + 0.2, ease: "easeOut" }}
              className="h-full rounded-full"
              style={{
                backgroundColor: cfg.color,
                boxShadow: `0 0 8px ${cfg.color}60`,
                opacity: skill.score !== null ? 1 : 0.3,
              }}
            />
          </div>
        </div>

        {/* Evidence indicator */}
        <div className="flex flex-col items-center gap-1 shrink-0">
          <div className="text-[10px] font-bold px-2 py-0.5 rounded bg-secondary/60 text-muted-foreground group-hover:text-foreground transition-colors">
            {safeEvidence.length} ev.
          </div>
          <LevelIcon className="h-3.5 w-3.5" style={{ color: cfg.color }} />
        </div>
      </div>
    </motion.div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export function SkillGraph({ skills, candidateName, jobRole }: SkillGraphProps) {
  const [selectedSkill, setSelectedSkill] = useState<SkillItem | null>(null);
  const [viewMode, setViewMode] = useState<"cards" | "table">("cards");
  const [filter, setFilter] = useState<string>("all");

  const categories = ["all", ...Array.from(new Set(skills.map((s) => s.category || "technical")))];

  const filtered = filter === "all"
    ? skills
    : skills.filter((s) => (s.category || "technical") === filter);

  // Summary stats
  const scored = skills.filter((s) => s.score !== null);
  const avgScore = scored.length > 0
    ? Math.round(scored.reduce((a, s) => a + (s.score ?? 0), 0) / scored.length)
    : null;
  const strongCount   = skills.filter((s) => s.level === "Strong").length;
  const weakCount     = skills.filter((s) => s.level === "Weak").length;
  const untestedCount = skills.filter((s) => s.level === "Untested").length;

  return (
    <div className="space-y-6">
      {/* ── Header ── */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-lg bg-primary/10 flex items-center justify-center">
            <Network className="h-4 w-4 text-primary" />
          </div>
          <div>
            <h2 className="text-lg font-bold">Candidate Skill Graph</h2>
            <p className="text-xs text-muted-foreground">
              {candidateName ? `${candidateName} \u00b7 ` : ""}{jobRole} &mdash; {skills.length} skills analysed from real interview data
            </p>
          </div>
        </div>

        {/* View toggle */}
        <div className="flex items-center gap-1 bg-secondary/60 rounded-lg p-1">
          {(["cards", "table"] as const).map((mode) => (
            <button
              key={mode}
              onClick={() => setViewMode(mode)}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-colors flex items-center gap-1 ${
                viewMode === mode ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {mode === "cards" ? <BarChart2 className="h-3.5 w-3.5" /> : <Zap className="h-3.5 w-3.5" />}
              {mode === "cards" ? "Cards" : "Compact"}
            </button>
          ))}
        </div>
      </div>

      {/* ── Summary Stats ── */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: "Avg Score", value: avgScore !== null ? `${avgScore}%` : "\u2014", icon: Sparkles, color: "text-primary" },
          { label: "Strong", value: strongCount, icon: CheckCircle2, color: "text-emerald-400" },
          { label: "Needs Work", value: weakCount, icon: AlertTriangle, color: "text-red-400" },
          { label: "Untested", value: untestedCount, icon: HelpCircle, color: "text-slate-400" },
        ].map((stat, i) => (
          <motion.div
            key={stat.label}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.07 }}
            className="card-elevated rounded-xl border border-border/50 px-4 py-3 flex items-center gap-3"
          >
            <stat.icon className={`h-5 w-5 ${stat.color} shrink-0`} />
            <div>
              <div className={`text-lg font-bold ${stat.color}`}>{stat.value}</div>
              <div className="text-[11px] text-muted-foreground">{stat.label}</div>
            </div>
          </motion.div>
        ))}
      </div>

      {/* ── Category Filter ── */}
      {categories.length > 2 && (
        <div className="flex items-center gap-2 flex-wrap">
          {categories.map((cat) => {
            const active = filter === cat;
            const color = cat === "all" ? "hsl(190, 95%, 50%)" : (CATEGORY_COLORS[cat] || "hsl(190, 95%, 50%)");
            const CatIcon = cat === "all" ? Network : (CATEGORY_ICONS[cat] || Brain);
            return (
              <button
                key={cat}
                onClick={() => setFilter(cat)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all duration-200"
                style={active ? {
                  background: `${color}18`,
                  border: `1px solid ${color}40`,
                  color,
                } : {
                  background: "hsl(222, 30%, 12%)",
                  border: "1px solid hsl(222, 20%, 18%)",
                  color: "hsl(215, 20%, 55%)",
                }}
              >
                <CatIcon className="h-3 w-3" />
                {cat === "all" ? "All Skills" : cat.replace("_", " ")}
                <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${active ? "bg-black/20" : "bg-secondary"}`}>
                  {cat === "all" ? skills.length : skills.filter((s) => (s.category || "technical") === cat).length}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* ── Cards View ── */}
      {viewMode === "cards" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filtered.map((skill, i) => (
            <SkillCard key={skill.skill} skill={skill} index={i} onSelect={setSelectedSkill} />
          ))}
        </div>
      )}

      {/* ── Compact Table View ── */}
      {viewMode === "table" && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="card-elevated rounded-xl border border-border/50 overflow-hidden"
        >
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border/50 bg-secondary/30">
                {["Skill", "Category", "Score", "Level", "Evidence"].map((h) => (
                  <th key={h} className={`px-4 py-2.5 text-xs uppercase tracking-wider text-muted-foreground font-semibold ${h === "Skill" || h === "Category" ? "text-left" : "text-right"}`}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map((skill, i) => {
                const cfg = LEVEL_CONFIG[skill.level] ?? LEVEL_CONFIG.Untested;
                const CatIcon = CATEGORY_ICONS[skill.category] || Brain;
                const catColor = CATEGORY_COLORS[skill.category] || "hsl(190, 95%, 50%)";
                return (
                  <motion.tr
                    key={skill.skill}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ delay: i * 0.04 }}
                    onClick={() => setSelectedSkill(skill)}
                    className="border-b border-border/30 hover:bg-secondary/20 cursor-pointer transition-colors group"
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <div className="h-6 w-6 rounded bg-secondary flex items-center justify-center shrink-0">
                          <CatIcon className="h-3 w-3" style={{ color: catColor }} />
                        </div>
                        <span className="font-medium text-foreground group-hover:text-primary transition-colors">{skill.skill}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-xs capitalize text-muted-foreground">{(skill.category || "technical").replace("_", " ")}</span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <div className="w-20 h-1.5 rounded-full bg-secondary overflow-hidden">
                          <motion.div
                            initial={{ width: 0 }}
                            animate={{ width: skill.score !== null ? `${skill.score}%` : "4%" }}
                            transition={{ duration: 0.6, delay: i * 0.04 }}
                            className="h-full rounded-full"
                            style={{ backgroundColor: cfg.color, opacity: skill.score !== null ? 1 : 0.3 }}
                          />
                        </div>
                        <span className="text-sm font-bold w-9 text-right" style={{ color: cfg.color }}>
                          {skill.score !== null ? `${skill.score}%` : "\u2014"}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${cfg.badge}`}>
                        {skill.level}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <span className="text-xs text-muted-foreground">{Array.isArray(skill.evidence) ? skill.evidence.length : 0}</span>
                    </td>
                  </motion.tr>
                );
              })}
            </tbody>
          </table>
        </motion.div>
      )}

      {/* ── Legend ── */}
      <div className="flex items-center gap-4 flex-wrap text-[11px] text-muted-foreground pt-1">
        {[
          { color: "bg-emerald-400", label: "Strong \u226580%" },
          { color: "bg-amber-400",   label: "Moderate 55\u201379%" },
          { color: "bg-red-400",     label: "Weak <55%" },
          { color: "bg-slate-500",   label: "Untested" },
        ].map((l) => (
          <span key={l.label} className="flex items-center gap-1">
            <span className={`inline-block w-2 h-2 rounded-full ${l.color}`} />
            {l.label}
          </span>
        ))}
        <span className="ml-auto flex items-center gap-1 italic">
          <Info className="h-3 w-3" /> Click any skill to see evidence
        </span>
      </div>

      {/* ── Evidence Modal ── */}
      <AnimatePresence>
        {selectedSkill && (
          <EvidencePanel
            skill={selectedSkill.skill}
            evidence={selectedSkill.evidence}
            category={selectedSkill.category}
            onClose={() => setSelectedSkill(null)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
