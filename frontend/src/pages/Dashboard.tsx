import React, { useEffect, useMemo, useState } from "react";
import { Navbar } from "@/components/Navbar";
import { BrandLogo } from "@/components/BrandLogo";
import { Button } from "@/components/ui/button";
import {
  Users,
  Clock,
  CheckCircle2,
  Plus,
  Search,
  Filter,
  Eye,
  Loader2,
  Trash2,
  Link2,
  Check,
  Timer,
  Edit2,
  ArrowUpDown,
  Briefcase,
  GitCompare,
  Mail,
  UserPlus,
} from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { getInterviews, deleteInterview, sendCandidateInviteEmail } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { EditInterviewModal } from "@/components/interview/EditInterviewModal";
import { TeamAccessModal } from "@/components/portal/TeamAccessModal";

type StatusFilter = "all" | "completed" | "in_progress" | "pending" | "auto_submitted";

interface StatusBadgeConfig {
  label: string;
  dotClass: string;
  textClass: string;
}

const getStatusConfig = (
  status: string,
  autoSubmitted: boolean,
  isExpired: boolean,
  hasCandidate: boolean
): StatusBadgeConfig => {
  if (autoSubmitted) {
    return {
      label: "Auto-submitted",
      dotClass: "bg-amber-600 dark:bg-amber-400",
      textClass: "text-amber-700 dark:text-amber-300",
    };
  }
  if (isExpired) {
    return {
      label: "Window closed",
      dotClass: "bg-rose-600 dark:bg-rose-400",
      textClass: "text-rose-700 dark:text-rose-300",
    };
  }
  if (!hasCandidate && status === "pending") {
    return {
      label: "Link created",
      dotClass: "bg-zinc-500 dark:bg-zinc-400",
      textClass: "text-zinc-600 dark:text-zinc-300",
    };
  }

  switch (status) {
    case "completed":
      return {
        label: "Completed",
        dotClass: "bg-emerald-600 dark:bg-emerald-400",
        textClass: "text-emerald-700 dark:text-emerald-300",
      };
    case "in_progress":
      return {
        label: "In progress",
        dotClass: "bg-foreground dark:bg-primary",
        textClass: "text-foreground dark:text-primary",
      };
    case "pending":
    case "scheduled":
      return {
        label: "Scheduled",
        dotClass: "bg-amber-600 dark:bg-amber-400",
        textClass: "text-amber-700 dark:text-amber-300",
      };
    case "flagged":
      return {
        label: "Integrity flag",
        dotClass: "bg-rose-600 dark:bg-rose-400",
        textClass: "text-rose-700 dark:text-rose-300",
      };
    default:
      return {
        label: status ? status.replace("_", " ") : "Draft",
        dotClass: "bg-zinc-500 dark:bg-zinc-400",
        textClass: "text-zinc-600 dark:text-zinc-300",
      };
  }
};

const formatDate = (dateString?: string) => {
  if (!dateString) return "—";
  try {
    const d = new Date(dateString);
    if (isNaN(d.getTime())) return "—";
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    }).format(d);
  } catch {
    return "—";
  }
};

export default function Dashboard() {
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [interviews, setInterviews] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [roleFilter, setRoleFilter] = useState<string>("all");
  const [sortField, setSortField] = useState<"created_at" | "overall_score">("created_at");
  const [sortAsc, setSortAsc] = useState(false);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [editingInterviewId, setEditingInterviewId] = useState<string | null>(null);
  const [selectedForCompare, setSelectedForCompare] = useState<string[]>([]);
  const [sendingInviteId, setSendingInviteId] = useState<string | null>(null);
  const [teamModalOpen, setTeamModalOpen] = useState(false);

  useEffect(() => {
    if (!authLoading && !user) navigate("/auth");
  }, [user, authLoading, navigate]);

  useEffect(() => {
    if (user) {
      loadInterviews();
    }
  }, [user]);

  const loadInterviews = async () => {
    try {
      const data = await getInterviews();
      setInterviews(data || []);
    } catch (err: any) {
      toast({
        title: "Error loading assessments",
        description: err.message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!window.confirm("Delete this candidate assessment record? This action cannot be undone.")) return;
    try {
      await deleteInterview(id);
      setInterviews((prev) => prev.filter((i) => i.id !== id));
      toast({ title: "Assessment record removed" });
    } catch (err: any) {
      toast({
        title: "Failed to delete assessment",
        description: err.message,
        variant: "destructive",
      });
    }
  };

  const handleCopyLink = async (inviteToken: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!inviteToken) return;
    const link = `${window.location.origin}/take-interview?token=${inviteToken}`;
    await navigator.clipboard.writeText(link);
    setCopiedToken(inviteToken);
    toast({ title: "Candidate link copied to clipboard" });
    setTimeout(() => setCopiedToken(null), 2000);
  };

  const toggleCompareSelection = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedForCompare((prev) =>
      prev.includes(id)
        ? prev.filter((item) => item !== id)
        : prev.length >= 10
        ? prev
        : [...prev, id]
    );
  };

  const handleCompareSelected = () => {
    if (selectedForCompare.length < 2) {
      toast({
        title: "Select at least 2 candidates",
        description: "Check two or more rows to compare candidates side-by-side.",
      });
      return;
    }
    navigate(`/compare?ids=${selectedForCompare.join(",")}`);
  };

  const handleCompareTopCandidates = () => {
    const topIds = filteredInterviews
      .filter((i) => typeof i.overall_score === "number" && !isNaN(i.overall_score))
      .sort((a, b) => Number(b.overall_score) - Number(a.overall_score))
      .slice(0, 4)
      .map((i) => i.id);
    if (topIds.length < 2) {
      navigate("/compare");
      return;
    }
    navigate(`/compare?ids=${topIds.join(",")}`);
  };

  const handleSendInviteEmail = async (interviewId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSendingInviteId(interviewId);
    try {
      const res = await sendCandidateInviteEmail(interviewId);
      if (res.sent) {
        toast({ title: "Invite email sent", description: `Delivered to ${res.recipient}` });
      } else {
        toast({
          title: "Email server not configured",
          description: res.detail || "Use Copy Link to share the assessment URL manually.",
        });
      }
    } catch (err: any) {
      toast({
        title: "Unable to send invite",
        description: err?.message || "Please verify candidate email address.",
        variant: "destructive",
      });
    } finally {
      setSendingInviteId(null);
    }
  };

  // Distinct roles for dropdown
  const uniqueRoles = useMemo(() => {
    const roles = new Set<string>();
    interviews.forEach((i) => {
      const r = i.job_role === "From JD" ? "Software Engineer" : i.job_role;
      if (r && r.trim()) roles.add(r.trim());
    });
    return Array.from(roles);
  }, [interviews]);

  // Derived metrics
  const totalCount = interviews.length;
  const completedList = interviews.filter(
    (i) => i.status === "completed" && !(i.auto_submitted || i.submission_type === "auto_submitted")
  );
  const completedCount = completedList.length;

  const inProgressCount = interviews.filter((i) => i.status === "in_progress").length;
  const pendingCount = interviews.filter(
    (i) => i.status === "pending" || i.status === "scheduled" || i.status === "link_created"
  ).length;
  const autoSubmittedCount = interviews.filter(
    (i) => i.auto_submitted || i.submission_type === "auto_submitted"
  ).length;

  // Average benchmark score
  const scoredInterviews = completedList.filter(
    (i) => typeof i.overall_score === "number" && !isNaN(i.overall_score)
  );
  const avgScore =
    scoredInterviews.length > 0
      ? Math.round(
          scoredInterviews.reduce((acc, i) => acc + Number(i.overall_score), 0) /
            scoredInterviews.length
        )
      : null;

  // Filtered & sorted records
  const filteredInterviews = useMemo(() => {
    return interviews
      .filter((i) => {
        const candidate = (i.candidate_name || "").toLowerCase();
        const role = (i.job_role === "From JD" ? "Software Engineer" : i.job_role || "").toLowerCase();
        const q = searchQuery.toLowerCase().trim();
        const matchesQuery = !q || candidate.includes(q) || role.includes(q);

        if (!matchesQuery) return false;

        const isAuto = i.auto_submitted || i.submission_type === "auto_submitted";

        if (statusFilter === "completed") {
          if (i.status !== "completed" || isAuto) return false;
        } else if (statusFilter === "in_progress") {
          if (i.status !== "in_progress") return false;
        } else if (statusFilter === "pending") {
          if (i.status !== "pending" && i.status !== "scheduled") return false;
        } else if (statusFilter === "auto_submitted") {
          if (!isAuto) return false;
        }

        if (roleFilter !== "all") {
          const currentRole = i.job_role === "From JD" ? "Software Engineer" : i.job_role;
          if (currentRole !== roleFilter) return false;
        }

        return true;
      })
      .sort((a, b) => {
        if (sortField === "overall_score") {
          const scoreA = a.overall_score ?? -1;
          const scoreB = b.overall_score ?? -1;
          return sortAsc ? scoreA - scoreB : scoreB - scoreA;
        }
        const timeA = new Date(a.created_at || 0).getTime();
        const timeB = new Date(b.created_at || 0).getTime();
        return sortAsc ? timeA - timeB : timeB - timeA;
      });
  }, [interviews, searchQuery, statusFilter, roleFilter, sortField, sortAsc]);

  if (authLoading || loading) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center gap-3">
        <BrandLogo variant="symbol" size="lg" />
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        <span className="text-xs text-muted-foreground">Loading talent operations console...</span>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col font-sans">
      <Navbar />

      <main className="flex-1 container mx-auto px-4 sm:px-6 pt-20 pb-16 max-w-7xl">
        {/* Crisp Editorial Header */}
        <header className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-border/40">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-muted-foreground">Talent Operations</span>
              <span className="text-border/60">·</span>
              <span className="text-xs text-muted-foreground">Active Pipeline</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-foreground">
              Candidate Assessments
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground max-w-2xl leading-relaxed">
              Real-time technical screening, calibrated rubric scoring, and proctoring audit trails.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Button
              variant="outline"
              size="default"
              onClick={() => setTeamModalOpen(true)}
              className="h-10 px-4 text-sm font-medium gap-2 rounded-lg border-border/70"
            >
              <UserPlus className="h-4 w-4 text-primary" /> Invite / Add Team
            </Button>
            {scoredInterviews.length >= 2 && (
              <Button
                variant="outline"
                size="default"
                onClick={handleCompareTopCandidates}
                className="h-10 px-4 text-sm font-medium gap-2 rounded-lg border-border/70"
              >
                <GitCompare className="h-4 w-4 text-primary" /> Compare Top
              </Button>
            )}
            <Link to="/interview">
              <Button
                variant="default"
                size="default"
                className="h-10 px-5 text-sm font-semibold gap-2 shadow-sm transition-colors rounded-lg"
              >
                <Plus className="h-4 w-4" /> New Assessment
              </Button>
            </Link>
          </div>
        </header>

        {/* Structured KPI Strip with Clear Information Hierarchy */}
        <section className="py-5 border-b border-border/40" aria-label="Pipeline Metrics">
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-px bg-border/40 rounded-lg overflow-hidden border border-border/40">
            {/* Primary Hero Metric: Active Pipeline */}
            <div className="bg-card p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="text-xs font-medium text-muted-foreground">Active Pipeline</span>
                <Users className="h-3.5 w-3.5 text-muted-foreground/60" />
              </div>
              <div className="mt-2.5">
                <div className="text-2xl sm:text-3xl font-semibold tracking-tight text-foreground tabular-nums">
                  {totalCount}
                </div>
                <div className="text-[11px] text-muted-foreground mt-0.5">
                  Total candidates
                </div>
              </div>
            </div>

            {/* In Progress */}
            <div className="bg-card p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="text-xs font-medium text-muted-foreground">In Progress</span>
                <Clock className="h-3.5 w-3.5 text-foreground/70 dark:text-primary/80" />
              </div>
              <div className="mt-2.5">
                <div className="text-2xl sm:text-3xl font-semibold tracking-tight text-foreground tabular-nums">
                  {inProgressCount}
                </div>
                <div className="text-[11px] text-muted-foreground mt-0.5">
                  Live sessions
                </div>
              </div>
            </div>

            {/* Pending / Scheduled */}
            <div className="bg-card p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="text-xs font-medium text-muted-foreground">Pending</span>
                <Clock className="h-3.5 w-3.5 text-muted-foreground/60" />
              </div>
              <div className="mt-2.5">
                <div className="text-2xl sm:text-3xl font-semibold tracking-tight text-foreground tabular-nums">
                  {pendingCount}
                </div>
                <div className="text-[11px] text-muted-foreground mt-0.5">
                  Awaiting candidate
                </div>
              </div>
            </div>

            {/* Completed Assessments with Average Score */}
            <div className="bg-card p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="text-xs font-medium text-muted-foreground">Completed</span>
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400/80" />
              </div>
              <div className="mt-2.5">
                <div className="flex items-baseline gap-2">
                  <span className="text-2xl sm:text-3xl font-semibold tracking-tight text-foreground tabular-nums">
                    {completedCount}
                  </span>
                  {avgScore !== null && (
                    <span className="text-xs text-emerald-400 font-medium tabular-nums">
                      avg {avgScore}%
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-muted-foreground mt-0.5">
                  Scored & debriefed
                </div>
              </div>
            </div>

            {/* Auto-Submitted */}
            <div className="bg-card p-4 flex flex-col justify-between col-span-2 md:col-span-4 lg:col-span-1">
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="text-xs font-medium text-muted-foreground">Auto-Submitted</span>
                <Timer className="h-3.5 w-3.5 text-foreground/70 dark:text-primary/80" />
              </div>
              <div className="mt-2.5">
                <div className="text-2xl sm:text-3xl font-semibold tracking-tight text-foreground tabular-nums">
                  {autoSubmittedCount}
                </div>
                <div className="text-[11px] text-muted-foreground mt-0.5">
                  Concluded by timer
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Filter & Search Toolbar */}
        <section className="pt-5 pb-3.5" aria-label="Queue Controls">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            {/* Status Pills */}
            <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-1 lg:pb-0">
              <button
                type="button"
                onClick={() => setStatusFilter("all")}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                  statusFilter === "all"
                    ? "bg-secondary text-foreground font-semibold border border-border/80"
                    : "text-muted-foreground hover:text-foreground hover:bg-secondary/40 border border-transparent"
                }`}
              >
                All ({totalCount})
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter("completed")}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                  statusFilter === "completed"
                    ? "bg-secondary text-foreground font-semibold border border-border/80"
                    : "text-muted-foreground hover:text-foreground hover:bg-secondary/40 border border-transparent"
                }`}
              >
                Completed ({completedCount})
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter("in_progress")}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                  statusFilter === "in_progress"
                    ? "bg-secondary text-foreground font-semibold border border-border/80"
                    : "text-muted-foreground hover:text-foreground hover:bg-secondary/40 border border-transparent"
                }`}
              >
                In Progress ({inProgressCount})
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter("pending")}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                  statusFilter === "pending"
                    ? "bg-secondary text-foreground font-semibold border border-border/80"
                    : "text-muted-foreground hover:text-foreground hover:bg-secondary/40 border border-transparent"
                }`}
              >
                Pending ({pendingCount})
              </button>
              {autoSubmittedCount > 0 && (
                <button
                  type="button"
                  onClick={() => setStatusFilter("auto_submitted")}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                    statusFilter === "auto_submitted"
                      ? "bg-secondary text-foreground font-semibold border border-border/80"
                      : "text-muted-foreground hover:text-foreground hover:bg-secondary/40 border border-transparent"
                  }`}
                >
                  Auto-Submitted ({autoSubmittedCount})
                </button>
              )}
            </div>

            {/* Search and Role Filter */}
            <div className="flex items-center gap-2">
              {uniqueRoles.length > 1 && (
                <div className="relative">
                  <select
                    value={roleFilter}
                    onChange={(e) => setRoleFilter(e.target.value)}
                    className="h-8 rounded-md bg-card border border-border/60 px-2.5 pr-7 text-xs font-medium text-foreground focus:outline-none focus:ring-1 focus:ring-primary/60 cursor-pointer appearance-none"
                    aria-label="Filter by target role"
                  >
                    <option value="all">All Roles</option>
                    {uniqueRoles.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                  <Filter className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 h-3 w-3 text-muted-foreground" />
                </div>
              )}

              <div className="relative flex-1 sm:w-60">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                <input
                  type="text"
                  placeholder="Search candidate or role..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full h-8 rounded-md bg-card border border-border/60 pl-8 pr-3 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary/60"
                />
              </div>

              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  if (sortField === "created_at") {
                    setSortAsc(!sortAsc);
                  } else {
                    setSortField("created_at");
                    setSortAsc(false);
                  }
                }}
                className="h-8 px-2.5 text-xs text-muted-foreground hover:text-foreground border-border/60"
                title="Toggle sort date"
              >
                <ArrowUpDown className="h-3 w-3 mr-1 text-muted-foreground" />
                <span className="hidden sm:inline">
                  {sortField === "created_at" ? (sortAsc ? "Oldest" : "Recent") : "Date"}
                </span>
              </Button>
            </div>
          </div>
        </section>

        {/* Candidate Selection Compare Bar */}
        {selectedForCompare.length > 0 && (
          <div className="mb-3 rounded-lg border border-primary/40 bg-primary/5 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-medium">
              <GitCompare className="h-4 w-4 text-primary" />
              <span>
                {selectedForCompare.length} candidate{selectedForCompare.length === 1 ? "" : "s"} selected
              </span>
              {selectedForCompare.length === 1 && (
                <span className="text-muted-foreground">(select at least 1 more to compare)</span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setSelectedForCompare([])}
                className="h-7 text-xs"
              >
                Clear
              </Button>
              <Button
                size="sm"
                onClick={handleCompareSelected}
                disabled={selectedForCompare.length < 2}
                className="h-7 text-xs gap-1.5"
              >
                <GitCompare className="h-3.5 w-3.5" />
                Compare Selected ({selectedForCompare.length})
              </Button>
            </div>
          </div>
        )}

        {/* Candidate Assessments Table */}
        <section className="bg-card rounded-lg border border-border/50 overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-border/50 bg-secondary/30 text-xs font-medium text-muted-foreground">
                  <th scope="col" className="py-2.5 pl-4 pr-1 w-8">
                    <input
                      type="checkbox"
                      aria-label="Select all visible candidates for comparison"
                      checked={
                        filteredInterviews.length > 0 &&
                        filteredInterviews.slice(0, 10).every((i) => selectedForCompare.includes(i.id))
                      }
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedForCompare(filteredInterviews.slice(0, 10).map((i) => i.id));
                        } else {
                          setSelectedForCompare([]);
                        }
                      }}
                      className="rounded border-border accent-primary cursor-pointer"
                    />
                  </th>
                  <th scope="col" className="py-2.5 px-4 w-[280px]">
                    Candidate
                  </th>
                  <th scope="col" className="py-2.5 px-4">
                    Role
                  </th>
                  <th scope="col" className="py-2.5 px-4">
                    Status
                  </th>
                  <th
                    scope="col"
                    className="py-2.5 px-4 cursor-pointer hover:text-foreground select-none"
                    onClick={() => {
                      if (sortField === "overall_score") {
                        setSortAsc(!sortAsc);
                      } else {
                        setSortField("overall_score");
                        setSortAsc(false);
                      }
                    }}
                  >
                    <div className="flex items-center gap-1">
                      <span>Score</span>
                      <ArrowUpDown className="h-3 w-3 text-muted-foreground" />
                    </div>
                  </th>
                  <th scope="col" className="py-2.5 px-4 hidden md:table-cell">
                    Round
                  </th>
                  <th scope="col" className="py-2.5 px-4 hidden lg:table-cell">
                    Created
                  </th>
                  <th scope="col" className="py-2.5 px-4 text-right">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/30 text-xs">
                {filteredInterviews.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="text-center py-16 px-4">
                      <div className="max-w-sm mx-auto text-center space-y-2">
                        <p className="text-sm font-medium text-foreground">
                          {interviews.length === 0 ? "No assessments created yet" : "No matching assessments found"}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {interviews.length === 0
                            ? "Configure a new technical job assessment with proctoring parameters and calibrated questions."
                            : "Try clearing your search terms or adjusting the status and role filters."}
                        </p>
                        {interviews.length === 0 && (
                          <div className="pt-2">
                            <Link to="/interview">
                              <Button variant="default" size="sm" className="h-8 text-xs font-semibold gap-1.5">
                                <Plus className="h-3.5 w-3.5" /> Create Assessment
                              </Button>
                            </Link>
                          </div>
                        )}
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredInterviews.map((interview) => {
                    const hasCandidate = Boolean(interview.candidate_name && interview.candidate_name.trim());
                    const displayName = hasCandidate ? interview.candidate_name : "Awaiting Candidate";
                    const initials = hasCandidate
                      ? interview.candidate_name
                          .split(" ")
                          .filter(Boolean)
                          .map((n: string) => n[0])
                          .join("")
                          .substring(0, 2)
                          .toUpperCase()
                      : "—";

                    const isAutoSubmitted =
                      interview.auto_submitted || interview.submission_type === "auto_submitted";
                    const isScheduleExpired =
                      interview.schedule_expired && interview.status !== "completed";

                    const statusConfig = getStatusConfig(
                      interview.status,
                      isAutoSubmitted,
                      isScheduleExpired,
                      hasCandidate
                    );

                    const roleTitle =
                      interview.job_role === "From JD"
                        ? "Software Engineer"
                        : interview.job_role || "Technical Role";

                    const hasScore =
                      interview.overall_score !== null &&
                      interview.overall_score !== undefined &&
                      !isNaN(interview.overall_score);

                    return (
                      <tr
                        key={interview.id}
                        onClick={() => navigate(`/results?id=${interview.id}`)}
                        className={`group hover:bg-secondary/40 cursor-pointer transition-colors ${
                          selectedForCompare.includes(interview.id) ? "bg-primary/5" : ""
                        }`}
                      >
                        <td className="py-3 pl-4 pr-1" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            aria-label={`Select ${displayName} for comparison`}
                            checked={selectedForCompare.includes(interview.id)}
                            onChange={() => {}}
                            onClick={(e) => toggleCompareSelection(interview.id, e)}
                            className="rounded border-border accent-primary cursor-pointer"
                          />
                        </td>
                        {/* Candidate Name & Info */}
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3">
                            <div
                              className={`h-8 w-8 rounded-md flex items-center justify-center text-xs font-medium shrink-0 transition-colors ${
                                hasCandidate
                                  ? "bg-secondary text-foreground border border-border/70"
                                  : "bg-secondary/50 text-muted-foreground border border-border/40"
                              }`}
                            >
                              {initials}
                            </div>
                            <div className="min-w-0">
                              <div
                                className={`text-sm font-medium truncate ${
                                  hasCandidate ? "text-foreground group-hover:text-primary transition-colors" : "text-muted-foreground"
                                }`}
                              >
                                {displayName}
                              </div>
                              <div className="text-[11px] text-muted-foreground truncate font-normal">
                                {!hasCandidate
                                  ? `Link active · ${interview.duration_minutes || 45}m window`
                                  : interview.candidate_email || "Verified Candidate"}
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* Target Role */}
                        <td className="py-3 px-4 font-normal text-foreground/90">
                          <span className="truncate block max-w-[200px]" title={roleTitle}>
                            {roleTitle}
                          </span>
                        </td>

                        {/* Status */}
                        <td className="py-3 px-4">
                          <div className="inline-flex items-center gap-1.5">
                            <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${statusConfig.dotClass}`} />
                            <span className={`text-xs font-medium ${statusConfig.textClass}`}>
                              {statusConfig.label}
                            </span>
                          </div>
                        </td>

                        {/* Score Display */}
                        <td className="py-3 px-4">
                          {hasScore ? (
                            <div className="flex items-center gap-2">
                              <span
                                className={`text-xs font-semibold tabular-nums w-8 text-right ${
                                  interview.overall_score >= 80
                                    ? "text-emerald-400"
                                    : interview.overall_score >= 60
                                    ? "text-amber-400"
                                    : "text-rose-400"
                                }`}
                              >
                                {interview.overall_score}%
                              </span>
                              {/* Horizontal micro score meter */}
                              <div className="w-16 h-1.5 rounded-full bg-secondary overflow-hidden hidden sm:block">
                                <div
                                  className={`h-full rounded-full transition-all ${
                                    interview.overall_score >= 80
                                      ? "bg-emerald-400"
                                      : interview.overall_score >= 60
                                      ? "bg-amber-400"
                                      : "bg-rose-400"
                                  }`}
                                  style={{ width: `${Math.min(100, Math.max(0, interview.overall_score))}%` }}
                                />
                              </div>
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground/60">—</span>
                          )}
                        </td>

                        {/* Assessment Phase */}
                        <td className="py-3 px-4 hidden md:table-cell text-muted-foreground capitalize">
                          {interview.current_round || "Standard"}
                        </td>

                        {/* Date Created */}
                        <td className="py-3 px-4 hidden lg:table-cell text-muted-foreground text-[11px]">
                          {formatDate(interview.created_at)}
                        </td>

                        {/* Actions */}
                        <td className="py-3 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                          <div className="flex items-center justify-end gap-1">
                            {interview.invite_token && interview.candidate_email && (
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 text-muted-foreground hover:text-foreground hover:bg-secondary rounded"
                                title="Email Candidate Invite Link"
                                disabled={sendingInviteId === interview.id}
                                onClick={(e) => handleSendInviteEmail(interview.id, e)}
                              >
                                {sendingInviteId === interview.id ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Mail className="h-3.5 w-3.5" />
                                )}
                              </Button>
                            )}

                            {interview.invite_token && (
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 text-muted-foreground hover:text-foreground hover:bg-secondary rounded"
                                title="Copy Candidate Invite Link"
                                onClick={(e) => handleCopyLink(interview.invite_token, e)}
                              >
                                {copiedToken === interview.invite_token ? (
                                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                                ) : (
                                  <Link2 className="h-3.5 w-3.5" />
                                )}
                              </Button>
                            )}

                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-muted-foreground hover:text-foreground hover:bg-secondary rounded"
                              title="Edit Interview Config & Questions"
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditingInterviewId(interview.id);
                              }}
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                            </Button>

                            <Link
                              to={`/results?id=${interview.id}`}
                              onClick={(e) => e.stopPropagation()}
                            >
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 text-muted-foreground hover:text-foreground hover:bg-secondary rounded"
                                title="View Assessment Results"
                              >
                                <Eye className="h-3.5 w-3.5" />
                              </Button>
                            </Link>

                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded"
                              title="Delete Interview Record"
                              onClick={(e) => handleDelete(interview.id, e)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Table Footer Summary */}
          {filteredInterviews.length > 0 && (
            <div className="py-2.5 px-4 border-t border-border/40 bg-secondary/15 flex items-center justify-between text-[11px] text-muted-foreground">
              <div>
                Showing {filteredInterviews.length} of {totalCount} assessment
                {totalCount === 1 ? "" : "s"}
              </div>
              <div className="hidden sm:block">
                Click any row to open the complete Executive Dossier & Proctoring Audit
              </div>
            </div>
          )}
        </section>
      </main>

      {/* Edit Interview Modal */}
      <EditInterviewModal
        isOpen={!!editingInterviewId}
        onClose={() => setEditingInterviewId(null)}
        interviewId={editingInterviewId}
        onSuccess={() => loadInterviews()}
      />

      {/* Portal Team Access & Invites Modal */}
      <TeamAccessModal open={teamModalOpen} onOpenChange={setTeamModalOpen} />
    </div>
  );
}
