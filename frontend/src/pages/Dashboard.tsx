import { useEffect, useState } from "react";
import { Navbar } from "@/components/Navbar";
import { Button } from "@/components/ui/button";
import { motion } from "framer-motion";
import {
  Users, Clock, CheckCircle2, AlertTriangle, Plus, Search, Filter,
  MoreVertical, Play, Eye, Loader2, Trash2, Link2, Copy, Check, Timer, Edit2
} from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { getInterviews, deleteInterview } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { EditInterviewModal } from "@/components/interview/EditInterviewModal";

const statusStyles: Record<string, string> = {
  completed: "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20",
  auto_submitted: "bg-purple-500/15 text-purple-300 border border-purple-500/30",
  in_progress: "bg-blue-500/10 text-blue-400 border border-blue-500/20",
  pending: "bg-amber-500/10 text-amber-400 border border-amber-500/20",
  link_created: "bg-amber-500/10 text-amber-400 border border-amber-500/20",
  scheduled: "bg-cyan-500/10 text-cyan-400 border border-cyan-500/20",
  expired: "bg-rose-500/15 text-rose-300 border border-rose-500/30",
  flagged: "bg-destructive/10 text-destructive border border-destructive/20",
};

export default function Dashboard() {
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [interviews, setInterviews] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [editingInterviewId, setEditingInterviewId] = useState<string | null>(null);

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
      toast({ title: "Error loading interviews", description: err.message, variant: "destructive" });
    }
    setLoading(false);
  };

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!window.confirm("Are you sure you want to delete this interview record?")) return;
    try {
      await deleteInterview(id);
      setInterviews((prev) => prev.filter((i) => i.id !== id));
      toast({ title: "Interview deleted successfully" });
    } catch (err: any) {
      toast({ title: "Failed to delete interview", description: err.message, variant: "destructive" });
    }
  };

  const handleCopyLink = async (inviteToken: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!inviteToken) return;
    const link = `${window.location.origin}/take-interview?token=${inviteToken}`;
    await navigator.clipboard.writeText(link);
    toast({ title: "Candidate link copied to clipboard!" });
  };

  const filteredInterviews = interviews.filter(
    (i) =>
      i.candidate_name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      i.job_role?.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const autoSubmittedCount = interviews.filter(
    (i) => i.auto_submitted || i.submission_type === "auto_submitted"
  ).length;

  const stats = [
    { label: "Total Interviews", value: interviews.length, icon: Users, color: "text-primary bg-primary/10" },
    { label: "Pending", value: interviews.filter((i) => i.status === "pending" || i.status === "scheduled").length, icon: Clock, color: "text-amber-400 bg-amber-500/10" },
    { label: "In Progress", value: interviews.filter((i) => i.status === "in_progress").length, icon: Clock, color: "text-blue-400 bg-blue-500/10" },
    { label: "Completed", value: interviews.filter((i) => i.status === "completed" && !(i.auto_submitted || i.submission_type === "auto_submitted")).length, icon: CheckCircle2, color: "text-emerald-400 bg-emerald-500/10" },
    { label: "Auto-Submitted", value: autoSubmittedCount, icon: Timer, color: "text-purple-400 bg-purple-500/10" },
  ];

  if (authLoading || loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <div className="container mx-auto px-4 pt-24 pb-16">
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
          className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-bold">Recruiter Dashboard</h1>
            <p className="text-sm text-muted-foreground mt-1">Manage interviews and review candidate performance</p>
          </div>
          <Link to="/interview">
            <Button variant="hero" size="sm"><Plus className="h-4 w-4 mr-1" /> New Interview</Button>
          </Link>
        </motion.div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 mb-8">
          {stats.map((s, i) => (
            <motion.div key={s.label} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.05 }} className="card-elevated rounded-xl border border-border/50 p-5">
              <div className="flex items-center justify-between mb-3">
                <div className={`h-9 w-9 rounded-lg flex items-center justify-center ${s.color}`}>
                  <s.icon className="h-4 w-4" />
                </div>
              </div>
              <div className="text-2xl font-bold">{s.value}</div>
              <div className="text-xs text-muted-foreground mt-1">{s.label}</div>
            </motion.div>
          ))}
        </div>

        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }}
          className="card-elevated rounded-xl border border-border/50">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between p-4 border-b border-border/50 gap-3">
            <h2 className="font-semibold text-sm sm:text-base">Recent Interviews</h2>
            <div className="flex items-center gap-2">
              <div className="relative flex-1 sm:flex-initial">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                <input
                  placeholder="Search..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="h-8 rounded-md bg-secondary border border-border/50 pl-9 pr-3 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary/50 w-full sm:w-48"
                />
              </div>
              <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0"><Filter className="h-3.5 w-3.5" /></Button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-border/30">
                  <th className="text-left text-xs font-medium text-muted-foreground px-4 py-3">Candidate</th>
                  <th className="text-left text-xs font-medium text-muted-foreground px-4 py-3">Role</th>
                  <th className="text-left text-xs font-medium text-muted-foreground px-4 py-3">Status</th>
                  <th className="text-left text-xs font-medium text-muted-foreground px-4 py-3">Score</th>
                  <th className="text-left text-xs font-medium text-muted-foreground px-4 py-3">Round</th>
                  <th className="text-left text-xs font-medium text-muted-foreground px-4 py-3">Date</th>
                  <th className="text-right text-xs font-medium text-muted-foreground px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredInterviews.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="text-center py-12 text-muted-foreground text-sm">
                      {interviews.length === 0 ? "No interviews yet. Start your first one!" : "No matching interviews."}
                    </td>
                  </tr>
                ) : (
                  filteredInterviews.map((interview) => {
                    const hasCandidate = Boolean(interview.candidate_name && interview.candidate_name.trim());
                    const displayName = hasCandidate ? interview.candidate_name : "Awaiting Candidate";
                    const initials = hasCandidate
                      ? interview.candidate_name.split(" ").map((n: string) => n[0]).join("").substring(0, 2)
                      : "—";

                    const isAutoSubmitted = interview.auto_submitted || interview.submission_type === "auto_submitted";
                    const isScheduleExpired = interview.schedule_expired && interview.status !== "completed";

                    let badgeText = interview.status?.replace("_", " ");
                    let badgeStyle = statusStyles[interview.status] || "";

                    if (isAutoSubmitted) {
                      badgeText = "Auto-Submitted";
                      badgeStyle = statusStyles.auto_submitted;
                    } else if (isScheduleExpired) {
                      badgeText = "Window Closed";
                      badgeStyle = statusStyles.expired;
                    } else if (!hasCandidate && interview.status === "pending") {
                      badgeText = "Link Created";
                      badgeStyle = statusStyles.link_created;
                    }

                    return (
                      <tr key={interview.id} className="border-b border-border/20 hover:bg-secondary/30 transition-colors">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <div className={`h-8 w-8 rounded-full flex items-center justify-center text-xs font-semibold ${
                              hasCandidate ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground border border-border/40"
                            }`}>
                              {initials}
                            </div>
                            <div>
                              <span className={`text-sm font-medium ${hasCandidate ? "text-foreground" : "text-muted-foreground italic"}`}>
                                {displayName}
                              </span>
                              {!hasCandidate && (
                                <p className="text-[11px] text-muted-foreground/70">
                                  {isScheduleExpired ? "Slot window expired" : `Link ready · ${interview.duration_minutes || 60}m limit`}
                                </p>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-sm text-foreground/90 font-medium">
                          {interview.job_role === "From JD" ? "Software Engineer" : interview.job_role}
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${badgeStyle}`}>
                            {badgeText}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          {interview.overall_score !== null && interview.overall_score !== undefined ? (
                            <span className={`text-sm font-semibold ${interview.overall_score >= 80 ? "text-success" : interview.overall_score >= 60 ? "text-warning" : "text-destructive"}`}>
                              {interview.overall_score}%
                            </span>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-sm text-muted-foreground capitalize">{interview.current_round}</td>
                        <td className="px-4 py-3 text-sm text-muted-foreground">{new Date(interview.created_at).toLocaleDateString()}</td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex items-center justify-end gap-1">
                            {interview.invite_token && (
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 text-muted-foreground hover:text-foreground"
                                title="Copy Candidate Interview Link"
                                onClick={(e) => handleCopyLink(interview.invite_token, e)}
                              >
                                <Link2 className="h-3.5 w-3.5" />
                              </Button>
                            )}
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-muted-foreground hover:text-primary"
                              title="Edit Interview Link, Time Slot & Questions"
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditingInterviewId(interview.id);
                              }}
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                            </Button>
                            <Link to={`/results?id=${interview.id}`}>
                              <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-foreground" title="View Results">
                                <Eye className="h-3.5 w-3.5" />
                              </Button>
                            </Link>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-muted-foreground hover:text-destructive"
                              title="Delete Interview"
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
        </motion.div>
      </div>

      {/* Edit Interview Modal */}
      <EditInterviewModal
        isOpen={!!editingInterviewId}
        onClose={() => setEditingInterviewId(null)}
        interviewId={editingInterviewId}
        onSuccess={() => loadInterviews()}
      />
    </div>
  );
}
