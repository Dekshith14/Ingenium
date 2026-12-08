import { useState, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import {
  getInterview,
  getInterviewQuestions,
  getCodingQuestionsByInterview,
  updateInterview,
  updateInterviewQuestion,
  createInterviewQuestion,
  deleteInterviewQuestion,
  updateCodingQuestion,
  createCodingQuestion,
  deleteCodingQuestion,
} from "@/lib/api";
import {
  Clock,
  Calendar,
  Code2,
  Lightbulb,
  MessageSquare,
  ShieldAlert,
  Copy,
  Check,
  Plus,
  Trash2,
  ChevronDown,
  ChevronUp,
  Loader2,
  AlertCircle,
  ExternalLink,
  Sparkles,
  Sliders,
  CheckCircle2,
} from "lucide-react";

interface EditInterviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  interviewId: string | null;
  onSuccess?: (updatedInterview: any) => void;
}

interface QuestionItem {
  id: string;
  question_type: "technical" | "behavioral" | "coding";
  question_text: string;
  description?: string;
  difficulty: "easy" | "medium" | "hard";
  ideal_answer?: string;
  constraints?: string;
  selected: boolean;
  test_cases?: { input: string; expected_output: string; is_hidden?: boolean }[];
  starter_code?: Record<string, string>;
  isNew?: boolean;
}

export function EditInterviewModal({
  isOpen,
  onClose,
  interviewId,
  onSuccess,
}: EditInterviewModalProps) {
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState("schedule");

  // Interview Metadata & Slot Settings
  const [jobRole, setJobRole] = useState("");
  const [candidateName, setCandidateName] = useState("");
  const [candidateEmail, setCandidateEmail] = useState("");
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [customDuration, setCustomDuration] = useState("");
  const [scheduleEnabled, setScheduleEnabled] = useState(false);
  const [slotStartTime, setSlotStartTime] = useState("");
  const [slotEndTime, setSlotEndTime] = useState("");
  const [inviteToken, setInviteToken] = useState("");
  const [status, setStatus] = useState("pending");

  // Proctoring & Session Settings
  const [proctoringActive, setProctoringActive] = useState(true);
  const [reqCamera, setReqCamera] = useState(true);
  const [tabAlert, setTabAlert] = useState(true);
  const [blockPaste, setBlockPaste] = useState(true);
  const [recordVideo, setRecordVideo] = useState(true);
  const [strikeLimit, setStrikeLimit] = useState("3");
  const [cutoffScore, setCutoffScore] = useState(60);
  const [maxFollowUps, setMaxFollowUps] = useState(1);
  const [skills, setSkills] = useState<string[]>([]);
  const [skillInput, setSkillInput] = useState("");

  // Questions State
  const [questions, setQuestions] = useState<QuestionItem[]>([]);
  const [deletedQuestionIds, setDeletedQuestionIds] = useState<
    { id: string; type: "coding" | "regular" }[]
  >([]);
  const [filterType, setFilterType] = useState<"all" | "technical" | "behavioral" | "coding">("all");
  const [expandedQuestionId, setExpandedQuestionId] = useState<string | null>(null);

  // Add Question State
  const [showAddQuestion, setShowAddQuestion] = useState(false);
  const [newType, setNewType] = useState<"technical" | "behavioral" | "coding">("technical");
  const [newText, setNewText] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newDifficulty, setNewDifficulty] = useState<"easy" | "medium" | "hard">("medium");
  const [newIdealAnswer, setNewIdealAnswer] = useState("");
  const [newTestCases, setNewTestCases] = useState<{ input: string; expected_output: string }[]>([
    { input: "", expected_output: "" },
  ]);

  const [copied, setCopied] = useState(false);

  // Helper to format ISO datetime string to datetime-local format
  const toLocalDatetime = (isoStr?: string) => {
    if (!isoStr) return "";
    try {
      const d = new Date(isoStr);
      if (isNaN(d.getTime())) return "";
      const pad = (n: number) => String(n).padStart(2, "0");
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    } catch {
      return "";
    }
  };

  useEffect(() => {
    if (isOpen && interviewId) {
      loadData(interviewId);
    } else {
      resetState();
    }
  }, [isOpen, interviewId]);

  const resetState = () => {
    setQuestions([]);
    setDeletedQuestionIds([]);
    setJobRole("");
    setCandidateName("");
    setCandidateEmail("");
    setDurationMinutes(60);
    setCustomDuration("");
    setScheduleEnabled(false);
    setSlotStartTime("");
    setSlotEndTime("");
    setInviteToken("");
    setShowAddQuestion(false);
    setExpandedQuestionId(null);
  };

  const loadData = async (id: string) => {
    setLoading(true);
    try {
      // 1. Load Interview Data
      const interview = await getInterview(id);
      if (interview) {
        setJobRole(interview.job_role || "");
        setCandidateName(interview.candidate_name || "");
        setCandidateEmail(interview.candidate_email || "");
        setStatus(interview.status || "pending");
        setInviteToken(interview.invite_token || "");

        const dur = interview.duration_minutes || 60;
        setDurationMinutes(dur);

        const memory = interview.structured_memory || {};
        const sch = interview.schedule || memory.schedule || {};
        setScheduleEnabled(Boolean(sch.enabled));
        setSlotStartTime(toLocalDatetime(sch.start_time));
        setSlotEndTime(toLocalDatetime(sch.end_time));

        const proc = memory.proctoring || {};
        setProctoringActive(proc.enabled !== undefined ? Boolean(proc.enabled) : proc.active !== false);
        setReqCamera((proc.face_detection_enabled ?? proc.require_camera) !== false);
        setTabAlert((proc.tab_switch_detection_enabled ?? proc.tab_switch_alert) !== false);
        setBlockPaste(proc.block_copy_paste !== false);
        setRecordVideo(proc.record_video !== false);
        setStrikeLimit(String(proc.max_warnings || proc.strike_limit || "3"));

        setCutoffScore(memory.passing_score_cutoff ?? 60);
        setMaxFollowUps(memory.max_follow_ups ?? 1);
        setSkills(Array.isArray(memory.skills) ? memory.skills : []);
      }

      // 2. Load Technical & Behavioral Questions
      const regularQs = (await getInterviewQuestions(id)) || [];
      const formattedRegular: QuestionItem[] = regularQs.map((q: any) => ({
        id: String(q.id),
        question_type: (q.question_type || "technical") as any,
        question_text: q.question_text || "",
        difficulty: (q.difficulty || "medium") as any,
        ideal_answer: q.ideal_answer || "",
        selected: Boolean(q.selected === true || q.selected === "true"),
      }));

      // 3. Load Coding Questions (with all=true to get selected and unselected)
      let formattedCoding: QuestionItem[] = [];
      try {
        const codingQs = (await getCodingQuestionsByInterview(id, true)) || [];
        formattedCoding = codingQs.map((cq: any) => ({
          id: String(cq.id),
          question_type: "coding",
          question_text: cq.title || cq.question_text || "Coding Challenge",
          description: cq.description || "",
          difficulty: (cq.difficulty || "medium") as any,
          constraints: cq.constraints || "",
          selected: Boolean(cq.selected === true || cq.selected === "true"),
          starter_code: cq.starter_code || {},
          test_cases: (cq.test_cases || []).map((tc: any) => ({
            input: tc.input || "",
            expected_output: tc.expected_output || tc.expectedOutput || "",
            is_hidden: tc.is_hidden || false,
          })),
        }));
      } catch (err) {
        console.warn("Could not fetch coding questions:", err);
      }

      setQuestions([...formattedRegular, ...formattedCoding]);
    } catch (err: any) {
      toast({
        title: "Failed to load interview",
        description: err.message,
        variant: "destructive",
      });
    }
    setLoading(false);
  };

  const handleCopyLink = async () => {
    if (!inviteToken) return;
    const link = `${window.location.origin}/take-interview?token=${inviteToken}`;
    await navigator.clipboard.writeText(link);
    setCopied(true);
    toast({ title: "Interview link copied to clipboard!" });
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSetQuickWindow = (hours: number) => {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    const toStr = (d: Date) =>
      `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

    const start = new Date(now.getTime());
    const end = new Date(now.getTime() + hours * 60 * 60 * 1000);
    setScheduleEnabled(true);
    setSlotStartTime(toStr(start));
    setSlotEndTime(toStr(end));
    toast({ title: `Window set for next ${hours} hours` });
  };

  const handleAddSkill = () => {
    const trimmed = skillInput.trim();
    if (trimmed && !skills.includes(trimmed)) {
      setSkills((prev) => [...prev, trimmed]);
      setSkillInput("");
    }
  };

  const handleRemoveSkill = (tag: string) => {
    setSkills((prev) => prev.filter((s) => s !== tag));
  };

  // Question Management Handlers
  const handleToggleSelectQuestion = (id: string) => {
    setQuestions((prev) =>
      prev.map((q) => (q.id === id ? { ...q, selected: !q.selected } : q))
    );
  };

  const handleDeleteQuestion = (id: string, type: "coding" | "regular") => {
    const qToDelete = questions.find((q) => q.id === id);
    if (!qToDelete?.isNew) {
      setDeletedQuestionIds((prev) => [...prev, { id, type }]);
    }
    setQuestions((prev) => prev.filter((q) => q.id !== id));
    toast({ title: "Question removed from list (Save to persist)" });
  };

  const handleUpdateQuestionField = (id: string, field: keyof QuestionItem, value: any) => {
    setQuestions((prev) =>
      prev.map((q) => (q.id === id ? { ...q, [field]: value } : q))
    );
  };

  const handleUpdateTestCase = (
    qId: string,
    tcIndex: number,
    field: "input" | "expected_output" | "is_hidden",
    value: any
  ) => {
    setQuestions((prev) =>
      prev.map((q) => {
        if (q.id !== qId) return q;
        const updatedTcs = [...(q.test_cases || [])];
        updatedTcs[tcIndex] = { ...updatedTcs[tcIndex], [field]: value };
        return { ...q, test_cases: updatedTcs };
      })
    );
  };

  const handleAddTestCase = (qId: string) => {
    setQuestions((prev) =>
      prev.map((q) => {
        if (q.id !== qId) return q;
        return {
          ...q,
          test_cases: [...(q.test_cases || []), { input: "", expected_output: "", is_hidden: false }],
        };
      })
    );
  };

  const handleDeleteTestCase = (qId: string, tcIndex: number) => {
    setQuestions((prev) =>
      prev.map((q) => {
        if (q.id !== qId) return q;
        const updatedTcs = (q.test_cases || []).filter((_, idx) => idx !== tcIndex);
        return { ...q, test_cases: updatedTcs };
      })
    );
  };

  // Add New Question
  const handleCreateNewQuestion = () => {
    if (!newText.trim()) {
      toast({ title: "Question text / title is required", variant: "destructive" });
      return;
    }

    if (newType === "coding" && !newDesc.trim()) {
      toast({ title: "Problem description is required for coding challenges", variant: "destructive" });
      return;
    }

    const newItem: QuestionItem = {
      id: `new_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      question_type: newType,
      question_text: newText.trim(),
      description: newDesc.trim(),
      difficulty: newDifficulty,
      ideal_answer: newIdealAnswer.trim(),
      selected: true,
      isNew: true,
      test_cases:
        newType === "coding"
          ? newTestCases.filter((tc) => tc.input.trim() || tc.expected_output.trim())
          : undefined,
    };

    setQuestions((prev) => [newItem, ...prev]);
    setShowAddQuestion(false);
    setNewText("");
    setNewDesc("");
    setNewIdealAnswer("");
    setNewDifficulty("medium");
    setNewTestCases([{ input: "", expected_output: "" }]);
    toast({ title: "New question added to list!" });
  };

  // Save All Changes
  const handleSaveAll = async () => {
    if (!interviewId) return;

    // Validation
    if (scheduleEnabled) {
      if (!slotStartTime || !slotEndTime) {
        toast({
          title: "Incomplete Schedule",
          description: "Please specify both start and end times for the scheduled window.",
          variant: "destructive",
        });
        setActiveTab("schedule");
        return;
      }
      if (new Date(slotEndTime) <= new Date(slotStartTime)) {
        toast({
          title: "Invalid Time Window",
          description: "Slot end time must be after slot start time.",
          variant: "destructive",
        });
        setActiveTab("schedule");
        return;
      }
    }

    const finalDuration = customDuration ? parseInt(customDuration, 10) : durationMinutes;
    if (!finalDuration || isNaN(finalDuration) || finalDuration <= 0) {
      toast({
        title: "Invalid Duration",
        description: "Please choose or enter a valid duration in minutes.",
        variant: "destructive",
      });
      setActiveTab("schedule");
      return;
    }

    const selectedCount = questions.filter((q) => q.selected).length;
    if (selectedCount === 0) {
      toast({
        title: "No questions selected",
        description: "Please keep at least one question selected for candidate evaluation.",
        variant: "destructive",
      });
      setActiveTab("questions");
      return;
    }

    setSaving(true);
    try {
      // 1. Update Interview settings (Time Slot, Duration, Role, Proctoring, etc.)
      const updatedInterview = await updateInterview(interviewId, {
        job_role: jobRole.trim() || "Software Engineer",
        candidate_name: candidateName.trim(),
        candidate_email: candidateEmail.trim(),
        duration_minutes: finalDuration,
        schedule: scheduleEnabled
          ? {
              enabled: true,
              start_time: new Date(slotStartTime).toISOString(),
              end_time: new Date(slotEndTime).toISOString(),
              timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            }
          : { enabled: false },
        proctoring: {
          enabled: proctoringActive,
          active: proctoringActive,
          max_warnings: Number(strikeLimit) || 3,
          require_camera: reqCamera,
          face_detection_enabled: reqCamera,
          tab_switch_alert: tabAlert,
          tab_switch_detection_enabled: tabAlert,
          block_copy_paste: blockPaste,
          record_video: recordVideo,
          strike_limit: strikeLimit,
        },
        passing_score_cutoff: cutoffScore,
        max_follow_ups: maxFollowUps,
        skills,
      });

      // 2. Process Deleted Questions
      for (const del of deletedQuestionIds) {
        try {
          if (del.type === "coding") {
            await deleteCodingQuestion(del.id);
          } else {
            await deleteInterviewQuestion(del.id);
          }
        } catch (e) {
          console.warn(`Failed to delete question ${del.id}:`, e);
        }
      }

      // 3. Process Existing & New Questions
      for (const q of questions) {
        if (q.isNew) {
          // Create new question
          if (q.question_type === "coding") {
            await createCodingQuestion({
              interview_id: interviewId,
              title: q.question_text,
              difficulty: q.difficulty,
              description: q.description || q.question_text,
              constraints: q.constraints || "",
              starter_code: q.starter_code || {},
              test_cases: (q.test_cases || []).map((tc) => ({
                input: tc.input,
                expected_output: tc.expected_output,
                is_hidden: tc.is_hidden || false,
              })),
            });
          } else {
            await createInterviewQuestion({
              interview_id: interviewId,
              question_text: q.question_text,
              question_type: q.question_type,
              difficulty: q.difficulty,
              ideal_answer: q.ideal_answer,
              selected: q.selected,
            });
          }
        } else {
          // Update existing question
          if (q.question_type === "coding") {
            await updateCodingQuestion(q.id, {
              title: q.question_text,
              description: q.description,
              difficulty: q.difficulty,
              constraints: q.constraints,
              selected: q.selected,
              test_cases: (q.test_cases || []).map((tc) => ({
                input: tc.input,
                expected_output: tc.expected_output,
                is_hidden: tc.is_hidden || false,
              })),
            });
          } else {
            await updateInterviewQuestion(q.id, {
              question_text: q.question_text,
              difficulty: q.difficulty,
              ideal_answer: q.ideal_answer,
              selected: q.selected,
            });
          }
        }
      }

      toast({
        title: "Interview Updated Successfully",
        description: "All time slots, questions, and test cases have been saved.",
      });

      if (onSuccess) {
        onSuccess(updatedInterview);
      }
      onClose();
    } catch (err: any) {
      toast({
        title: "Error saving changes",
        description: err.message,
        variant: "destructive",
      });
    }
    setSaving(false);
  };

  const filteredQuestions = questions.filter((q) => {
    if (filterType === "all") return true;
    return q.question_type === filterType;
  });

  const selectedCount = questions.filter((q) => q.selected).length;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-4xl max-h-[92vh] flex flex-col p-0 overflow-hidden bg-background border border-border shadow-2xl">
        {/* Header */}
        <div className="p-6 border-b border-border/60 bg-secondary/20 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <div>
              <DialogTitle className="text-xl font-bold flex items-center gap-2 text-foreground">
                <Sliders className="h-5 w-5 text-primary" />
                Edit Interview Configuration
              </DialogTitle>
              <p className="text-xs text-muted-foreground mt-1">
                Customize time slot window, duration, questions, and coding test cases for this interview link.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium capitalize border ${
                  status === "completed"
                    ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
                    : status === "scheduled"
                    ? "bg-primary/20 text-foreground dark:text-primary border-primary/40"
                    : "bg-amber-500/10 text-amber-400 border-amber-500/20"
                }`}
              >
                {status}
              </span>
            </div>
          </div>

          {/* Quick link banner */}
          {inviteToken && (
            <div className="flex items-center justify-between bg-background/80 border border-border/50 rounded-lg px-3 py-2 text-xs">
              <div className="flex items-center gap-2 truncate text-muted-foreground">
                <span className="font-medium text-foreground">Candidate Link:</span>
                <span className="font-mono truncate max-w-md text-foreground/80">
                  {`${window.location.origin}/take-interview?token=${inviteToken}`}
                </span>
              </div>
              <div className="flex items-center gap-1.5 flex-shrink-0">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs gap-1"
                  onClick={handleCopyLink}
                >
                  {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                  {copied ? "Copied" : "Copy Link"}
                </Button>
                <a
                  href={`/take-interview?token=${inviteToken}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-muted-foreground hover:text-foreground inline-flex items-center p-1"
                  title="Preview Candidate Test Page"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
          )}
        </div>

        {/* Content Body with Tabs */}
        {loading ? (
          <div className="flex-1 min-h-[350px] flex items-center justify-center flex-col gap-3">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <p className="text-sm text-muted-foreground">Loading interview configuration...</p>
          </div>
        ) : (
          <Tabs value={activeTab} onValueChange={setActiveTab} className="flex-1 flex flex-col overflow-hidden">
            <div className="px-6 pt-3 border-b border-border/40 bg-secondary/10">
              <TabsList className="grid grid-cols-3 max-w-md h-9 bg-muted/60">
                <TabsTrigger value="schedule" className="text-xs flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5" /> Time Slot & Duration
                </TabsTrigger>
                <TabsTrigger value="questions" className="text-xs flex items-center gap-1.5">
                  <Code2 className="h-3.5 w-3.5" /> Questions ({questions.length})
                </TabsTrigger>
                <TabsTrigger value="settings" className="text-xs flex items-center gap-1.5">
                  <ShieldAlert className="h-3.5 w-3.5" /> Proctoring & Role
                </TabsTrigger>
              </TabsList>
            </div>

            <div className="flex-1 overflow-y-auto p-6">
              {/* TAB 1: Time Slot & Duration */}
              <TabsContent value="schedule" className="m-0 space-y-6">
                {/* Schedule Window Section */}
                <div className="card-elevated rounded-xl border border-border/60 p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="font-semibold text-sm flex items-center gap-2">
                        <Calendar className="h-4 w-4 text-primary" />
                        Scheduled Time Window
                      </h3>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Restrict candidate access so they can only take the test within a specific date/time window.
                      </p>
                    </div>
                    <Switch
                      checked={scheduleEnabled}
                      onCheckedChange={setScheduleEnabled}
                    />
                  </div>

                  {scheduleEnabled ? (
                    <div className="space-y-4 pt-2 border-t border-border/40">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="text-xs font-medium text-foreground block mb-1.5">
                            Slot Start Date & Time
                          </label>
                          <Input
                            type="datetime-local"
                            value={slotStartTime}
                            onChange={(e) => setSlotStartTime(e.target.value)}
                            className="text-xs"
                          />
                        </div>
                        <div>
                          <label className="text-xs font-medium text-foreground block mb-1.5">
                            Slot End Date & Time (Window Closes)
                          </label>
                          <Input
                            type="datetime-local"
                            value={slotEndTime}
                            onChange={(e) => setSlotEndTime(e.target.value)}
                            className="text-xs"
                          />
                        </div>
                      </div>

                      {/* Quick Shortcut Buttons */}
                      <div className="flex items-center gap-2 pt-1">
                        <span className="text-[11px] text-muted-foreground">Quick set:</span>
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          className="h-6 text-[11px] px-2"
                          onClick={() => handleSetQuickWindow(24)}
                        >
                          Next 24h
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          className="h-6 text-[11px] px-2"
                          onClick={() => handleSetQuickWindow(48)}
                        >
                          Next 48h
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          className="h-6 text-[11px] px-2"
                          onClick={() => handleSetQuickWindow(168)}
                        >
                          Next 7 Days
                        </Button>
                      </div>

                      <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground bg-secondary/30 p-2.5 rounded-lg border border-border/40">
                        <AlertCircle className="h-3.5 w-3.5 text-primary flex-shrink-0" />
                        <span>
                          Timezone: <strong className="text-foreground">{Intl.DateTimeFormat().resolvedOptions().timeZone}</strong>. Candidates outside this slot will receive an expiration or awaiting window notice.
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="bg-secondary/20 p-3 rounded-lg border border-border/30 text-xs text-muted-foreground">
                      No schedule restriction enabled. Candidates can click and take this interview at any time.
                    </div>
                  )}
                </div>

                {/* Duration Limit Section */}
                <div className="card-elevated rounded-xl border border-border/60 p-5 space-y-4">
                  <div>
                    <h3 className="font-semibold text-sm flex items-center gap-2">
                      <Clock className="h-4 w-4 text-primary" />
                      Interview Timer & Duration Limit
                    </h3>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      The countdown timer candidates will have once they start the assessment.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {[15, 30, 45, 60, 90, 120].map((mins) => (
                      <Button
                        key={mins}
                        type="button"
                        variant={durationMinutes === mins && !customDuration ? "hero" : "outline"}
                        size="sm"
                        className="h-8 text-xs font-medium"
                        onClick={() => {
                          setDurationMinutes(mins);
                          setCustomDuration("");
                        }}
                      >
                        {mins} minutes
                      </Button>
                    ))}
                    <div className="flex items-center gap-1 ml-auto">
                      <span className="text-xs text-muted-foreground">Custom:</span>
                      <Input
                        type="number"
                        placeholder="Mins"
                        value={customDuration}
                        onChange={(e) => {
                          setCustomDuration(e.target.value);
                          if (e.target.value) {
                            setDurationMinutes(parseInt(e.target.value, 10) || 60);
                          }
                        }}
                        className="w-20 h-8 text-xs text-center"
                      />
                    </div>
                  </div>
                </div>

                {/* Candidate Info Section */}
                <div className="card-elevated rounded-xl border border-border/60 p-5 space-y-4">
                  <h3 className="font-semibold text-sm">Target Candidate & Role</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="text-xs font-medium text-foreground block mb-1.5">
                        Candidate Full Name (Optional)
                      </label>
                      <Input
                        placeholder="e.g. Dekshith K"
                        value={candidateName}
                        onChange={(e) => setCandidateName(e.target.value)}
                        className="text-xs"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-foreground block mb-1.5">
                        Candidate Email (Optional)
                      </label>
                      <Input
                        placeholder="candidate@example.com"
                        type="email"
                        value={candidateEmail}
                        onChange={(e) => setCandidateEmail(e.target.value)}
                        className="text-xs"
                      />
                    </div>
                  </div>
                </div>
              </TabsContent>

              {/* TAB 2: Questions & Test Cases */}
              <TabsContent value="questions" className="m-0 space-y-4">
                {/* Questions Header Controls */}
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-secondary/20 p-3 rounded-xl border border-border/40">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium text-foreground">Filter:</span>
                    <div className="flex items-center gap-1">
                      {(["all", "technical", "coding", "behavioral"] as const).map((type) => {
                        const count =
                          type === "all"
                            ? questions.length
                            : questions.filter((q) => q.question_type === type).length;
                        return (
                          <Button
                            key={type}
                            type="button"
                            variant={filterType === type ? "secondary" : "ghost"}
                            size="sm"
                            className={`h-7 px-2.5 text-xs capitalize ${
                              filterType === type ? "font-semibold text-foreground bg-muted" : "text-muted-foreground"
                            }`}
                            onClick={() => setFilterType(type)}
                          >
                            {type} ({count})
                          </Button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground">
                      <strong className="text-foreground">{selectedCount}</strong> of {questions.length} included
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="hero"
                      className="h-7 text-xs gap-1"
                      onClick={() => setShowAddQuestion(true)}
                    >
                      <Plus className="h-3.5 w-3.5" /> Add Question
                    </Button>
                  </div>
                </div>

                {/* Add Question Card Form */}
                {showAddQuestion && (
                  <div className="card-elevated rounded-xl border-2 border-primary/40 p-4 space-y-4 bg-primary/5 animate-in fade-in-50">
                    <div className="flex items-center justify-between border-b border-border/40 pb-2">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-primary flex items-center gap-1.5">
                        <Plus className="h-3.5 w-3.5" /> Add New Interview Question / Problem
                      </h4>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-6 w-6 p-0"
                        onClick={() => setShowAddQuestion(false)}
                      >
                        ✕
                      </Button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="text-xs font-medium text-muted-foreground block mb-1">
                          Question Category
                        </label>
                        <select
                          value={newType}
                          onChange={(e: any) => setNewType(e.target.value)}
                          className="w-full h-8 rounded-md bg-secondary border border-border/50 px-2 text-xs text-foreground focus:outline-none"
                        >
                          <option value="technical">Technical Question</option>
                          <option value="coding">Coding Challenge (with Test Cases)</option>
                          <option value="behavioral">Behavioral Question</option>
                        </select>
                      </div>
                      <div>
                        <label className="text-xs font-medium text-muted-foreground block mb-1">
                          Difficulty
                        </label>
                        <select
                          value={newDifficulty}
                          onChange={(e: any) => setNewDifficulty(e.target.value)}
                          className="w-full h-8 rounded-md bg-secondary border border-border/50 px-2 text-xs text-foreground focus:outline-none"
                        >
                          <option value="easy">Easy</option>
                          <option value="medium">Medium</option>
                          <option value="hard">Hard</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="text-xs font-medium text-muted-foreground block mb-1">
                        {newType === "coding" ? "Problem Title" : "Question Text"}
                      </label>
                      <Input
                        placeholder={
                          newType === "coding"
                            ? "e.g. Reverse Linked List, Two Sum"
                            : "e.g. How does the virtual DOM work in React?"
                        }
                        value={newText}
                        onChange={(e) => setNewText(e.target.value)}
                        className="text-xs"
                      />
                    </div>

                    {newType === "coding" ? (
                      <>
                        <div>
                          <label className="text-xs font-medium text-muted-foreground block mb-1">
                            Problem Description & Examples
                          </label>
                          <Textarea
                            placeholder="Given an array of integers nums and an integer target, return indices..."
                            value={newDesc}
                            onChange={(e) => setNewDesc(e.target.value)}
                            rows={3}
                            className="text-xs"
                          />
                        </div>

                        {/* Test Cases for New Coding Problem */}
                        <div className="space-y-2 border-t border-border/40 pt-2">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-foreground">
                              Test Cases (At least 1 required)
                            </span>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-6 text-[11px] px-2"
                              onClick={() =>
                                setNewTestCases((prev) => [...prev, { input: "", expected_output: "" }])
                              }
                            >
                              + Add Case
                            </Button>
                          </div>
                          {newTestCases.map((tc, idx) => (
                            <div key={idx} className="flex items-center gap-2 bg-secondary/40 p-2 rounded-lg border border-border/30">
                              <span className="text-[10px] font-mono text-muted-foreground">#{idx + 1}</span>
                              <Input
                                placeholder="Input (e.g. [2,7,11,15]\n9)"
                                value={tc.input}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setNewTestCases((prev) => {
                                    const next = [...prev];
                                    next[idx].input = val;
                                    return next;
                                  });
                                }}
                                className="text-xs h-7 flex-1"
                              />
                              <Input
                                placeholder="Expected Output (e.g. [0,1])"
                                value={tc.expected_output}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setNewTestCases((prev) => {
                                    const next = [...prev];
                                    next[idx].expected_output = val;
                                    return next;
                                  });
                                }}
                                className="text-xs h-7 flex-1"
                              />
                              {newTestCases.length > 1 && (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  className="h-6 w-6 p-0 text-muted-foreground hover:text-destructive"
                                  onClick={() =>
                                    setNewTestCases((prev) => prev.filter((_, i) => i !== idx))
                                  }
                                >
                                  <Trash2 className="h-3 w-3" />
                                </Button>
                              )}
                            </div>
                          ))}
                        </div>
                      </>
                    ) : (
                      <div>
                        <label className="text-xs font-medium text-muted-foreground block mb-1">
                          Ideal Answer / Evaluation Rubric (Optional)
                        </label>
                        <Textarea
                          placeholder="Points the AI evaluator should look for in candidate's response..."
                          value={newIdealAnswer}
                          onChange={(e) => setNewIdealAnswer(e.target.value)}
                          rows={2}
                          className="text-xs"
                        />
                      </div>
                    )}

                    <div className="flex justify-end gap-2 pt-2 border-t border-border/40">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 text-xs"
                        onClick={() => setShowAddQuestion(false)}
                      >
                        Cancel
                      </Button>
                      <Button
                        type="button"
                        variant="hero"
                        size="sm"
                        className="h-7 text-xs"
                        onClick={handleCreateNewQuestion}
                      >
                        Add to Interview
                      </Button>
                    </div>
                  </div>
                )}

                {/* Questions List */}
                <div className="space-y-3">
                  {filteredQuestions.length === 0 ? (
                    <div className="text-center py-12 text-muted-foreground text-xs">
                      No questions in this filter.
                    </div>
                  ) : (
                    filteredQuestions.map((q, idx) => {
                      const isExpanded = expandedQuestionId === q.id;
                      const isCoding = q.question_type === "coding";

                      const typeColor =
                        q.question_type === "coding"
                          ? "bg-accent/10 text-accent border-accent/20"
                          : q.question_type === "technical"
                          ? "bg-primary/10 text-primary border-primary/20"
                          : "bg-success/10 text-success border-success/20";

                      const diffColor =
                        q.difficulty === "easy"
                          ? "text-emerald-400"
                          : q.difficulty === "hard"
                          ? "text-rose-400"
                          : "text-amber-400";

                      return (
                        <div
                          key={q.id}
                          className={`card-elevated rounded-xl border transition-all ${
                            q.selected
                              ? "border-border/60 bg-secondary/15"
                              : "border-border/30 opacity-60 bg-muted/10"
                          }`}
                        >
                          <div className="p-3.5 flex items-start gap-3">
                            {/* Checkbox toggle */}
                            <input
                              type="checkbox"
                              checked={q.selected}
                              onChange={() => handleToggleSelectQuestion(q.id)}
                              className="mt-1 h-4 w-4 rounded border-border text-primary focus:ring-primary cursor-pointer"
                              title={q.selected ? "Included in test" : "Excluded from test"}
                            />

                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                                <span
                                  className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider border ${typeColor}`}
                                >
                                  {q.question_type}
                                </span>
                                <span className={`text-[11px] font-medium capitalize ${diffColor}`}>
                                  ● {q.difficulty}
                                </span>
                                {isCoding && (
                                  <span className="text-[11px] text-muted-foreground">
                                    · {(q.test_cases || []).length} test cases
                                  </span>
                                )}
                                {q.isNew && (
                                  <span className="bg-emerald-500/20 text-emerald-400 text-[10px] px-1.5 py-0.2 rounded font-semibold">
                                    NEW
                                  </span>
                                )}
                              </div>

                              {/* Editable Title/Question text */}
                              <Input
                                value={q.question_text}
                                onChange={(e) =>
                                  handleUpdateQuestionField(q.id, "question_text", e.target.value)
                                }
                                className="text-xs font-semibold h-8 bg-background border-border/50 text-foreground"
                              />

                              {/* Collapsible toggle */}
                              <div className="flex items-center justify-between mt-2">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  className="h-6 px-1.5 text-[11px] text-muted-foreground hover:text-foreground gap-1"
                                  onClick={() =>
                                    setExpandedQuestionId(isExpanded ? null : q.id)
                                  }
                                >
                                  {isExpanded ? (
                                    <>
                                      <ChevronUp className="h-3 w-3" /> Hide Details & Test Cases
                                    </>
                                  ) : (
                                    <>
                                      <ChevronDown className="h-3 w-3" /> Edit Details &{" "}
                                      {isCoding ? "Test Cases" : "Criteria"}
                                    </>
                                  )}
                                </Button>

                                <div className="flex items-center gap-1.5">
                                  <select
                                    value={q.difficulty}
                                    onChange={(e: any) =>
                                      handleUpdateQuestionField(q.id, "difficulty", e.target.value)
                                    }
                                    className="h-6 rounded bg-secondary border border-border/40 text-[11px] px-1 text-foreground"
                                  >
                                    <option value="easy">Easy</option>
                                    <option value="medium">Medium</option>
                                    <option value="hard">Hard</option>
                                  </select>

                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    className="h-6 w-6 p-0 text-muted-foreground hover:text-destructive"
                                    onClick={() =>
                                      handleDeleteQuestion(
                                        q.id,
                                        isCoding ? "coding" : "regular"
                                      )
                                    }
                                    title="Delete Question"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </Button>
                                </div>
                              </div>
                            </div>
                          </div>

                          {/* Expanded Details Form */}
                          {isExpanded && (
                            <div className="px-4 pb-4 pt-2 border-t border-border/30 space-y-3 bg-secondary/10">
                              {isCoding ? (
                                <>
                                  <div>
                                    <label className="text-[11px] font-medium text-muted-foreground block mb-1">
                                      Problem Description
                                    </label>
                                    <Textarea
                                      value={q.description || ""}
                                      onChange={(e) =>
                                        handleUpdateQuestionField(q.id, "description", e.target.value)
                                      }
                                      rows={3}
                                      className="text-xs font-mono bg-background"
                                    />
                                  </div>

                                  {/* Test cases sub-editor */}
                                  <div className="space-y-2 pt-1">
                                    <div className="flex items-center justify-between">
                                      <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                                        <Code2 className="h-3.5 w-3.5 text-primary" /> Test Cases ({(q.test_cases || []).length})
                                      </span>
                                      <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        className="h-6 text-[11px] px-2"
                                        onClick={() => handleAddTestCase(q.id)}
                                      >
                                        + Add Test Case
                                      </Button>
                                    </div>

                                    {(q.test_cases || []).length === 0 ? (
                                      <p className="text-[11px] text-muted-foreground italic">
                                        No test cases defined. Click "+ Add Test Case" to add one.
                                      </p>
                                    ) : (
                                      (q.test_cases || []).map((tc, tcIdx) => (
                                        <div
                                          key={tcIdx}
                                          className="p-2.5 rounded-lg border border-border/40 bg-background/90 space-y-2"
                                        >
                                          <div className="flex items-center justify-between">
                                            <span className="text-[11px] font-mono font-semibold text-primary">
                                              Test Case #{tcIdx + 1}
                                            </span>
                                            <div className="flex items-center gap-2">
                                              <label className="flex items-center gap-1 text-[11px] text-muted-foreground cursor-pointer">
                                                <input
                                                  type="checkbox"
                                                  checked={tc.is_hidden || false}
                                                  onChange={(e) =>
                                                    handleUpdateTestCase(
                                                      q.id,
                                                      tcIdx,
                                                      "is_hidden",
                                                      e.target.checked
                                                    )
                                                  }
                                                  className="h-3 w-3 rounded text-primary"
                                                />
                                                Hidden Case
                                              </label>
                                              <Button
                                                type="button"
                                                variant="ghost"
                                                size="sm"
                                                className="h-5 w-5 p-0 text-muted-foreground hover:text-destructive"
                                                onClick={() => handleDeleteTestCase(q.id, tcIdx)}
                                                title="Delete this test case"
                                              >
                                                <Trash2 className="h-3 w-3" />
                                              </Button>
                                            </div>
                                          </div>
                                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                            <div>
                                              <span className="text-[10px] text-muted-foreground block mb-0.5 font-mono">
                                                STDIN / Input
                                              </span>
                                              <Textarea
                                                value={tc.input}
                                                onChange={(e) =>
                                                  handleUpdateTestCase(
                                                    q.id,
                                                    tcIdx,
                                                    "input",
                                                    e.target.value
                                                  )
                                                }
                                                rows={2}
                                                placeholder="e.g. 5\n1 2 3 4 5"
                                                className="text-xs font-mono"
                                              />
                                            </div>
                                            <div>
                                              <span className="text-[10px] text-muted-foreground block mb-0.5 font-mono">
                                                Expected Output
                                              </span>
                                              <Textarea
                                                value={tc.expected_output}
                                                onChange={(e) =>
                                                  handleUpdateTestCase(
                                                    q.id,
                                                    tcIdx,
                                                    "expected_output",
                                                    e.target.value
                                                  )
                                                }
                                                rows={2}
                                                placeholder="e.g. 15"
                                                className="text-xs font-mono"
                                              />
                                            </div>
                                          </div>
                                        </div>
                                      ))
                                    )}
                                  </div>
                                </>
                              ) : (
                                <div>
                                  <label className="text-[11px] font-medium text-muted-foreground block mb-1">
                                    Ideal Answer / Evaluation Rubric
                                  </label>
                                  <Textarea
                                    value={q.ideal_answer || ""}
                                    onChange={(e) =>
                                      handleUpdateQuestionField(q.id, "ideal_answer", e.target.value)
                                    }
                                    rows={3}
                                    placeholder="Enter expected key concepts or standard explanation..."
                                    className="text-xs bg-background"
                                  />
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </TabsContent>

              {/* TAB 3: Proctoring & Settings */}
              <TabsContent value="settings" className="m-0 space-y-6">
                {/* Role & Skills */}
                <div className="card-elevated rounded-xl border border-border/60 p-5 space-y-4">
                  <h3 className="font-semibold text-sm">Role & Skill Tags</h3>
                  <div className="space-y-3">
                    <div>
                      <label className="text-xs font-medium text-foreground block mb-1.5">
                        Job Role Title
                      </label>
                      <Input
                        value={jobRole}
                        onChange={(e) => setJobRole(e.target.value)}
                        placeholder="e.g. Senior Frontend Engineer"
                        className="text-xs"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-medium text-foreground block mb-1.5">
                        Required Skills
                      </label>
                      <div className="flex items-center gap-2 mb-2">
                        <Input
                          value={skillInput}
                          onChange={(e) => setSkillInput(e.target.value)}
                          onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), handleAddSkill())}
                          placeholder="e.g. React, TypeScript, Docker"
                          className="text-xs"
                        />
                        <Button type="button" size="sm" variant="outline" className="h-8 text-xs" onClick={handleAddSkill}>
                          Add
                        </Button>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {skills.map((skill) => (
                          <span
                            key={skill}
                            className="bg-secondary border border-border/50 text-foreground text-xs px-2.5 py-0.5 rounded-full flex items-center gap-1"
                          >
                            {skill}
                            <button
                              type="button"
                              onClick={() => handleRemoveSkill(skill)}
                              className="text-muted-foreground hover:text-foreground text-xs font-bold"
                            >
                              ✕
                            </button>
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Proctoring Settings */}
                <div className="card-elevated rounded-xl border border-border/60 p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="font-semibold text-sm flex items-center gap-2">
                        <ShieldAlert className="h-4 w-4 text-primary" />
                        AI Proctoring Controls
                      </h3>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Automated proctoring triggers and integrity checks during assessment.
                      </p>
                    </div>
                    <Switch checked={proctoringActive} onCheckedChange={setProctoringActive} />
                  </div>

                  {proctoringActive && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-border/40">
                      <label className="flex items-center justify-between p-2.5 rounded-lg border border-border/40 bg-secondary/20 cursor-pointer">
                        <span className="text-xs text-foreground">Require Camera / Face Monitor</span>
                        <Switch checked={reqCamera} onCheckedChange={setReqCamera} />
                      </label>
                      <label className="flex items-center justify-between p-2.5 rounded-lg border border-border/40 bg-secondary/20 cursor-pointer">
                        <span className="text-xs text-foreground">Tab Switch / Blur Detection</span>
                        <Switch checked={tabAlert} onCheckedChange={setTabAlert} />
                      </label>
                      <label className="flex items-center justify-between p-2.5 rounded-lg border border-border/40 bg-secondary/20 cursor-pointer">
                        <span className="text-xs text-foreground">Block Clipboard Copy/Paste</span>
                        <Switch checked={blockPaste} onCheckedChange={setBlockPaste} />
                      </label>
                      <label className="flex items-center justify-between p-2.5 rounded-lg border border-border/40 bg-secondary/20 cursor-pointer">
                        <span className="text-xs text-foreground">Record Proctoring Events</span>
                        <Switch checked={recordVideo} onCheckedChange={setRecordVideo} />
                      </label>
                    </div>
                  )}

                  <div className="pt-2 border-t border-border/40 grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="text-xs font-medium text-foreground block mb-1">
                        Violation Strike Limit
                      </label>
                      <select
                        value={strikeLimit}
                        onChange={(e) => setStrikeLimit(e.target.value)}
                        className="w-full h-8 rounded-md bg-secondary border border-border/50 px-2 text-xs text-foreground focus:outline-none"
                      >
                        <option value="1">1 Strike (Strict)</option>
                        <option value="3">3 Strikes (Recommended)</option>
                        <option value="5">5 Strikes (Lenient)</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-xs font-medium text-foreground block mb-1">
                        Adaptive Follow-Up Probes: <strong className="text-primary">{maxFollowUps} per question</strong>
                      </label>
                      <select
                        value={maxFollowUps}
                        onChange={(e) => setMaxFollowUps(parseInt(e.target.value, 10))}
                        className="w-full h-8 rounded-md bg-secondary border border-border/50 px-2 text-xs text-foreground focus:outline-none"
                      >
                        <option value="0">0 (Strictly No Follow-Ups)</option>
                        <option value="1">1 Strategic Probe (Default / Recommended)</option>
                        <option value="2">2 Deep Follow-Ups</option>
                        <option value="3">3 Exhaustive Probes</option>
                      </select>
                      <span className="text-[10px] text-muted-foreground mt-0.5 block">
                        Determines how many adaptive follow-ups the AI asks before advancing.
                      </span>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="text-xs font-medium text-foreground block mb-1">
                        Passing Score Cutoff: <strong className="text-primary">{cutoffScore}%</strong>
                      </label>
                      <input
                        type="range"
                        min="30"
                        max="90"
                        step="5"
                        value={cutoffScore}
                        onChange={(e) => setCutoffScore(parseInt(e.target.value, 10))}
                        className="w-full h-2 bg-secondary rounded-lg appearance-none cursor-pointer mt-2"
                      />
                    </div>
                  </div>
                </div>
              </TabsContent>
            </div>
          </Tabs>
        )}

        {/* Modal Footer */}
        <div className="p-4 border-t border-border/60 bg-secondary/30 flex items-center justify-between">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onClose}
            disabled={saving}
            className="text-xs"
          >
            Cancel
          </Button>
          <div className="flex items-center gap-2">
            {inviteToken && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="text-xs gap-1"
                onClick={handleCopyLink}
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                Copy Link
              </Button>
            )}
            <Button
              type="button"
              variant="hero"
              size="sm"
              onClick={handleSaveAll}
              disabled={saving || loading}
              className="text-xs font-semibold gap-1.5"
            >
              {saving ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Saving...
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5" /> Save Changes
                </>
              )}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
