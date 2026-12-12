import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  Award,
  CheckCircle2,
  Download,
  ExternalLink,
  GitCompare,
  Loader2,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Trophy,
  X,
  XCircle,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { Navbar } from "@/components/Navbar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { compareInterviews, getInterviews } from "@/lib/api";
import type { CompareCandidateItem, CompareResponse } from "@/types/interview";

interface AvailableInterviewOption {
  id: string;
  candidate_name?: string | null;
  job_role?: string | null;
  overall_score?: number | null;
  status?: string | null;
}

const escapeCsvField = (value: unknown): string => {
  const raw = String(value ?? "").replace(/\r?\n/g, " ");
  return `"${raw.replace(/"/g, '""')}"`;
};

const formatRecommendation = (rec?: string | null): string => {
  if (!rec) return "Pending";
  switch (rec.toLowerCase()) {
    case "strongly_recommend":
      return "Strongly Recommend";
    case "recommend":
      return "Recommend";
    case "maybe":
      return "Needs Review";
    case "not_recommend":
      return "Not Recommended";
    default:
      return rec.replace(/_/g, " ");
  }
};

const formatDuration = (seconds: number): string => {
  if (!seconds || seconds <= 0) return "—";
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}m ${secs}s`;
};

export default function Compare() {
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const selectedIds = useMemo(() => {
    const raw = searchParams.get("ids") || "";
    return Array.from(
      new Set(
        raw
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      )
    ).slice(0, 10);
  }, [searchParams]);

  const [comparison, setComparison] = useState<CompareResponse | null>(null);
  const [allInterviews, setAllInterviews] = useState<AvailableInterviewOption[]>([]);
  const [candidateToAdd, setCandidateToAdd] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!authLoading && !user) navigate("/auth");
  }, [user, authLoading, navigate]);

  const loadComparison = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const [listData, compareData] = await Promise.all([
        getInterviews().catch(() => []),
        selectedIds.length > 0 ? compareInterviews(selectedIds) : Promise.resolve(null),
      ]);
      setAllInterviews((listData || []) as AvailableInterviewOption[]);
      setComparison(compareData);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unable to load comparison";
      toast({
        title: "Comparison load failed",
        description: message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  }, [selectedIds, toast, user]);

  useEffect(() => {
    if (user) {
      void loadComparison();
    }
  }, [user, loadComparison]);

  const addCandidateId = (id: string) => {
    if (!id || selectedIds.includes(id)) return;
    const next = [...selectedIds, id].slice(0, 10);
    setSearchParams({ ids: next.join(",") });
    setCandidateToAdd("");
  };

  const removeCandidateId = (id: string) => {
    const next = selectedIds.filter((x) => x !== id);
    if (next.length === 0) {
      setSearchParams({});
    } else {
      setSearchParams({ ids: next.join(",") });
    }
  };

  const handleExportCsv = () => {
    if (!comparison?.candidates.length) return;
    const headers = [
      "Candidate Name",
      "Email",
      "Role",
      "Status",
      "Overall Score",
      "Cutoff",
      "Passed Cutoff",
      "Technical Score",
      "Coding Score",
      "Behavioral Score",
      "Coding Tests Passed",
      "Coding Total Tests",
      "Proctoring Warnings",
      "Proctoring Status",
      "Recommendation",
      "Duration (s)",
      "Strengths",
      "Weaknesses",
    ];

    const rows = comparison.candidates.map((c) => [
      c.candidate_name,
      c.candidate_email || "",
      c.job_role,
      c.status,
      c.overall_score ?? "",
      c.passing_score_cutoff,
      c.passed_cutoff ? "Yes" : "No",
      c.technical_score ?? "",
      c.coding_score ?? "",
      c.behavioral_score ?? "",
      c.coding.passed_test_cases,
      c.coding.total_test_cases,
      c.proctoring.warning_count,
      c.proctoring.status,
      formatRecommendation(c.ai_recommendation),
      c.duration_seconds,
      c.strengths.join("; "),
      c.weaknesses.join("; "),
    ]);

    const csv = [headers, ...rows]
      .map((line) => line.map(escapeCsvField).join(","))
      .join("\n");

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `candidate-comparison-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const candidates = comparison?.candidates ?? [];
  const availableToAdd = useMemo(
    () => allInterviews.filter((iv) => !selectedIds.includes(iv.id)),
    [allInterviews, selectedIds]
  );

  const chartData = useMemo(
    () =>
      candidates.map((c) => ({
        name: c.candidate_name.split(" ")[0] || c.candidate_name,
        Overall: c.overall_score ?? 0,
        Technical: c.technical_score ?? 0,
        Coding: c.coding_score ?? 0,
        Behavioral: c.behavioral_score ?? 0,
      })),
    [candidates]
  );

  if (authLoading || loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Navbar />
      <main className="container mx-auto max-w-7xl px-4 sm:px-6 pt-20 pb-14 space-y-6">
        {/* Header Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border/50">
          <div>
            <Link
              to="/dashboard"
              className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground mb-2"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Dashboard
            </Link>
            <h1 className="text-xl sm:text-2xl font-semibold tracking-tight flex items-center gap-2">
              <GitCompare className="h-5 w-5 text-primary" />
              Candidate Comparison Matrix
            </h1>
            <p className="text-xs text-muted-foreground mt-0.5">
              Compare scores, coding test pass rates, proctoring strikes, and debrief highlights side-by-side.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {availableToAdd.length > 0 && selectedIds.length < 10 && (
              <div className="flex items-center gap-1.5">
                <select
                  aria-label="Add candidate to comparison"
                  value={candidateToAdd}
                  onChange={(e) => addCandidateId(e.target.value)}
                  className="h-8 rounded-md bg-card border border-border/70 px-2.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary/60"
                >
                  <option value="">+ Add candidate...</option>
                  {availableToAdd.map((iv) => (
                    <option key={iv.id} value={iv.id}>
                      {(iv.candidate_name || "Unnamed Candidate") +
                        (iv.overall_score != null ? ` (${iv.overall_score}%)` : "")}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {candidates.length > 0 && (
              <Button variant="outline" size="sm" onClick={handleExportCsv} className="h-8 gap-1.5 text-xs">
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </Button>
            )}
          </div>
        </div>

        {/* Empty / Selection Prompt */}
        {candidates.length === 0 ? (
          <div className="rounded-xl border border-border/60 bg-card p-8 text-center space-y-4">
            <GitCompare className="h-8 w-8 text-primary mx-auto opacity-80" />
            <div className="space-y-1 max-w-md mx-auto">
              <h2 className="text-base font-semibold">Select candidates to compare</h2>
              <p className="text-xs text-muted-foreground">
                Choose two or more completed assessments from your dashboard or pick one from the selector above.
              </p>
            </div>
            {allInterviews.length > 0 && (
              <div className="flex flex-wrap justify-center gap-2 pt-2">
                {allInterviews.slice(0, 6).map((iv) => (
                  <Button
                    key={iv.id}
                    variant="outline"
                    size="sm"
                    onClick={() => addCandidateId(iv.id)}
                    className="h-8 text-xs gap-1.5"
                  >
                    <Plus className="h-3 w-3" />
                    {iv.candidate_name || "Awaiting Candidate"}
                    {iv.overall_score != null && (
                      <span className="text-primary font-semibold">{iv.overall_score}%</span>
                    )}
                  </Button>
                ))}
              </div>
            )}
          </div>
        ) : (
          <>
            {/* Cohort Summary Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded-xl border border-border/60 bg-card p-4">
                <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Candidates</div>
                <div className="text-2xl font-bold mt-1 tabular-nums">{comparison?.count ?? 0}</div>
                <div className="text-[11px] text-muted-foreground mt-0.5">Compared side-by-side</div>
              </div>
              <div className="rounded-xl border border-border/60 bg-card p-4">
                <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Cohort Average</div>
                <div className="text-2xl font-bold mt-1 tabular-nums text-primary">
                  {comparison?.cohort_summary.average_overall_score != null
                    ? `${comparison.cohort_summary.average_overall_score}%`
                    : "—"}
                </div>
                <div className="text-[11px] text-muted-foreground mt-0.5">Mean overall score</div>
              </div>
              <div className="rounded-xl border border-border/60 bg-card p-4">
                <div className="text-[11px] uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                  <Trophy className="h-3.5 w-3.5 text-amber-400" /> Top Overall
                </div>
                <div className="text-base font-semibold mt-1 truncate">
                  {candidates.find((c) => c.id === comparison?.cohort_summary.highest_overall_id)?.candidate_name || "—"}
                </div>
                <div className="text-[11px] text-muted-foreground mt-0.5">Highest overall score</div>
              </div>
              <div className="rounded-xl border border-border/60 bg-card p-4">
                <div className="text-[11px] uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" /> Cleanest Integrity
                </div>
                <div className="text-base font-semibold mt-1 truncate">
                  {candidates.find((c) => c.id === comparison?.cohort_summary.lowest_warnings_id)?.candidate_name || "—"}
                </div>
                <div className="text-[11px] text-muted-foreground mt-0.5">Fewest proctoring alerts</div>
              </div>
            </div>

            {/* Grouped Score Chart */}
            <div className="rounded-xl border border-border/60 bg-card p-5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold">Score Breakdown by Competency</h2>
                <span className="text-[11px] text-muted-foreground">0 – 100 scale</span>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.35} />
                    <XAxis dataKey="name" tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 12 }} />
                    <YAxis domain={[0, 100]} tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "hsl(var(--card))",
                        borderColor: "hsl(var(--border))",
                        borderRadius: "8px",
                        fontSize: "12px",
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: "12px" }} />
                    <Bar dataKey="Overall" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="Technical" fill="#10b981" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="Coding" fill="#6366f1" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="Behavioral" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Side-by-Side Comparison Matrix */}
            <div className="rounded-xl border border-border/60 bg-card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[680px]">
                  <thead>
                    <tr className="border-b border-border/60 bg-secondary/30">
                      <th className="py-3 px-4 text-xs font-semibold text-muted-foreground w-48 align-top">
                        Metric
                      </th>
                      {candidates.map((c: CompareCandidateItem) => {
                        const isTop = c.id === comparison?.cohort_summary.highest_overall_id;
                        return (
                          <th key={c.id} className="py-3 px-4 align-top min-w-[210px]">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="text-sm font-semibold text-foreground truncate">
                                    {c.candidate_name}
                                  </span>
                                  {isTop && (
                                    <Award className="h-3.5 w-3.5 text-amber-400 shrink-0" aria-label="Top candidate" />
                                  )}
                                </div>
                                <div className="text-[11px] font-normal text-muted-foreground truncate">
                                  {c.job_role}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => removeCandidateId(c.id)}
                                className="text-muted-foreground hover:text-destructive p-1 rounded"
                                aria-label={`Remove ${c.candidate_name}`}
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                            <div className="mt-2 flex items-center gap-1.5">
                              <Link
                                to={`/results?id=${c.id}`}
                                className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
                              >
                                Full Dossier <ExternalLink className="h-3 w-3" />
                              </Link>
                            </div>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/40 text-xs">
                    {/* Overall Score */}
                    <tr>
                      <td className="py-3 px-4 font-medium text-muted-foreground">Overall Score</td>
                      {candidates.map((c) => {
                        const isBest = c.id === comparison?.cohort_summary.highest_overall_id;
                        return (
                          <td key={c.id} className="py-3 px-4">
                            <div className="flex items-center gap-2">
                              <span className={`text-base font-bold tabular-nums ${isBest ? "text-emerald-400" : "text-foreground"}`}>
                                {c.overall_score != null ? `${c.overall_score}%` : "—"}
                              </span>
                              {c.overall_score != null && (
                                <Badge variant={c.passed_cutoff ? "default" : "secondary"} className="text-[10px]">
                                  {c.passed_cutoff ? (
                                    <span className="inline-flex items-center gap-1">
                                      <CheckCircle2 className="h-3 w-3" /> Meets {c.passing_score_cutoff}%
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1">
                                      <XCircle className="h-3 w-3" /> Below {c.passing_score_cutoff}%
                                    </span>
                                  )}
                                </Badge>
                              )}
                            </div>
                          </td>
                        );
                      })}
                    </tr>

                    {/* Recommendation */}
                    <tr>
                      <td className="py-3 px-4 font-medium text-muted-foreground">Recommendation</td>
                      {candidates.map((c) => (
                        <td key={c.id} className="py-3 px-4 font-medium">
                          {formatRecommendation(c.ai_recommendation)}
                        </td>
                      ))}
                    </tr>

                    {/* Technical / Coding / Behavioral */}
                    <tr>
                      <td className="py-3 px-4 font-medium text-muted-foreground">Technical / Behavioral</td>
                      {candidates.map((c) => (
                        <td key={c.id} className="py-3 px-4 tabular-nums">
                          <span>Tech: <strong>{c.technical_score ?? "—"}%</strong></span>
                          <span className="mx-1.5 text-muted-foreground">·</span>
                          <span>Behav: <strong>{c.behavioral_score != null ? `${c.behavioral_score}%` : "—"}</strong></span>
                        </td>
                      ))}
                    </tr>

                    {/* Coding Round */}
                    <tr>
                      <td className="py-3 px-4 font-medium text-muted-foreground">Coding Assessment</td>
                      {candidates.map((c) => (
                        <td key={c.id} className="py-3 px-4">
                          {c.coding.challenges_submitted > 0 || c.coding.total_test_cases > 0 ? (
                            <div className="space-y-0.5">
                              <div className="font-semibold flex items-center gap-1.5 tabular-nums">
                                <Terminal className="h-3.5 w-3.5 text-primary" />
                                {c.coding.passed_test_cases}/{c.coding.total_test_cases} Tests
                                {c.coding.pass_rate != null && (
                                  <span className="text-muted-foreground font-normal">({c.coding.pass_rate}%)</span>
                                )}
                              </div>
                              {c.coding_score != null && (
                                <div className="text-[11px] text-muted-foreground">
                                  Score: {c.coding_score}%
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="text-muted-foreground">No coding submissions</span>
                          )}
                        </td>
                      ))}
                    </tr>

                    {/* Proctoring */}
                    <tr>
                      <td className="py-3 px-4 font-medium text-muted-foreground">Proctoring Integrity</td>
                      {candidates.map((c) => {
                        const flagged = c.proctoring.warning_count > 0 || c.status === "flagged";
                        return (
                          <td key={c.id} className="py-3 px-4">
                            <div className={`inline-flex items-center gap-1.5 font-medium ${flagged ? "text-amber-400" : "text-emerald-400"}`}>
                              {flagged ? <ShieldAlert className="h-3.5 w-3.5" /> : <ShieldCheck className="h-3.5 w-3.5" />}
                              <span>
                                {c.proctoring.warning_count} / {c.proctoring.max_warnings} strikes
                              </span>
                            </div>
                            <div className="text-[11px] text-muted-foreground capitalize">
                              {c.proctoring.status.replace(/_/g, " ")}
                            </div>
                          </td>
                        );
                      })}
                    </tr>

                    {/* Duration */}
                    <tr>
                      <td className="py-3 px-4 font-medium text-muted-foreground">Duration</td>
                      {candidates.map((c) => (
                        <td key={c.id} className="py-3 px-4 tabular-nums">
                          {formatDuration(c.duration_seconds)}
                        </td>
                      ))}
                    </tr>

                    {/* Key Strengths */}
                    <tr>
                      <td className="py-3 px-4 font-medium text-muted-foreground align-top">Top Strengths</td>
                      {candidates.map((c) => (
                        <td key={c.id} className="py-3 px-4 align-top">
                          {c.strengths.length > 0 ? (
                            <ul className="space-y-1 list-disc list-inside text-[11px] text-emerald-400/90">
                              {c.strengths.map((s, i) => (
                                <li key={i} className="text-foreground/90">{s}</li>
                              ))}
                            </ul>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </td>
                      ))}
                    </tr>

                    {/* Key Weaknesses / Gaps */}
                    <tr>
                      <td className="py-3 px-4 font-medium text-muted-foreground align-top">Key Gaps</td>
                      {candidates.map((c) => (
                        <td key={c.id} className="py-3 px-4 align-top">
                          {c.weaknesses.length > 0 ? (
                            <ul className="space-y-1 list-disc list-inside text-[11px]">
                              {c.weaknesses.map((w, i) => (
                                <li key={i} className="text-muted-foreground">{w}</li>
                              ))}
                            </ul>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </td>
                      ))}
                    </tr>

                    {/* Summary */}
                    <tr>
                      <td className="py-3 px-4 font-medium text-muted-foreground align-top">Executive Debrief</td>
                      {candidates.map((c) => (
                        <td key={c.id} className="py-3 px-4 align-top text-[11px] text-muted-foreground leading-relaxed">
                          {c.summary || "Evaluation pending or not yet finalized."}
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
