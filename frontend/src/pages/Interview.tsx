import { useState, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Navbar } from "@/components/Navbar";
import { BrandLogo } from "@/components/BrandLogo";
import { Button } from "@/components/ui/button";
import { motion, AnimatePresence } from "framer-motion";
import {
  Brain, ArrowRight, ArrowLeft, Loader2, CheckCircle2, Copy, Link as LinkIcon,
  Upload, FileText, Trash2, Check, X, Code2, MessageSquare, Lightbulb,
  Clock, Calendar, ShieldAlert, Sparkles, Timer, Briefcase, Tags, Download,
  Layers, SlidersHorizontal, Plus, Edit2, RotateCcw, AlertCircle, ChevronDown,
} from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import {
  createInterviewFromJD,
  generateQuestions,
  updateQuestionSelection,
  getInterviewQuestions,
  generateInterviewLink,
  updateInterviewSettings,
  extractText,
  parseCodingQuestions,
  generateCodingQuestionsFromJD,
  getInterview,
  getCodingQuestionsByInterview,
  saveProctoringConfig,
  getProctoringConfig,
} from "@/lib/api";
import { ProctoringSettings, ProctoringSettingsState } from "@/components/interview/ProctoringSettings";

const typeIcons: Record<string, any> = {
  technical: Lightbulb,
  coding: Code2,
  behavioral: MessageSquare,
};

const typeColors: Record<string, string> = {
  technical: "bg-primary/10 text-primary",
  coding: "bg-accent/10 text-accent",
  behavioral: "bg-success/10 text-success",
};

const difficultyColors: Record<string, string> = {
  easy: "text-success",
  medium: "text-warning",
  hard: "text-destructive",
};

type Step = "upload" | "questions" | "schedule" | "link";
type QuestionSource = "hybrid" | "jd_only" | "coding_only";

export default function Interview() {
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();

  const [step, setStep] = useState<Step>("upload");
  const [questionSource, setQuestionSource] = useState<QuestionSource>("hybrid");
  const [file, setFile] = useState<File | null>(null);
  const [jdText, setJdText] = useState("");
  const [previewText, setPreviewText] = useState("");
  const [showPreview, setShowPreview] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [interviewId, setInterviewId] = useState<string | null>(null);
  const [questions, setQuestions] = useState<any[]>([]);
  const [generatedLink, setGeneratedLink] = useState("");
  const [copied, setCopied] = useState(false);
  const [generatingLink, setGeneratingLink] = useState(false);
  const [expandedQuestion, setExpandedQuestion] = useState<string | null>(null);

  // Editing state for Coding Problem
  const [editingCodingId, setEditingCodingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editDifficulty, setEditDifficulty] = useState("medium");
  const [editTestCases, setEditTestCases] = useState<{ input: string; output: string }[]>([]);

  // Add Question Dialog state
  const [addModalType, setAddModalType] = useState<"technical" | "behavioral" | "coding" | null>(null);
  const [newQuestionText, setNewQuestionText] = useState("");
  const [newCodingTitle, setNewCodingTitle] = useState("");
  const [newCodingDesc, setNewCodingDesc] = useState("");
  const [newCodingDifficulty, setNewCodingDifficulty] = useState("medium");
  const [newCodingTestCases, setNewCodingTestCases] = useState<{ input: string; output: string }[]>([
    { input: "", output: "" },
  ]);

  // Adjust Custom Instructions state
  const [showAdjustInstructions, setShowAdjustInstructions] = useState(false);
  const [activeInstructions, setActiveInstructions] = useState("Focus on hands-on architecture, React state architecture & performance");

  // Scheduling & Duration Settings
  const [durationMinutes, setDurationMinutes] = useState<number>(30);
  const [customDuration, setCustomDuration] = useState<string>("");
  const [scheduleEnabled, setScheduleEnabled] = useState<boolean>(false);
  const [slotStartTime, setSlotStartTime] = useState<string>("");
  const [slotEndTime, setSlotEndTime] = useState<string>("");

  // New Interview Structure & Session Settings states
  const [jobTitle, setJobTitle] = useState("");
  const [expMin, setExpMin] = useState("2");
  const [expMax, setExpMax] = useState("5");
  const [skillTags, setSkillTags] = useState<string[]>([]);
  const [skillInput, setSkillInput] = useState("");
  const [jdInputMode, setJdInputMode] = useState<"upload" | "paste">("upload");
  const [customHint, setCustomHint] = useState("");
  const [codingMode, setCodingMode] = useState<"ai" | "upload">("ai");

  // Coding Challenges States
  const [numCodingChallenges, setNumCodingChallenges] = useState<number>(2);
  const [codingHint, setCodingHint] = useState<string>("");
  const [generatingCodingAi, setGeneratingCodingAi] = useState<boolean>(false);

  // Proctoring States
  const [proctoringConfig, setProctoringConfig] = useState<ProctoringSettingsState>({
    enabled: false,
    max_warnings: 3,
    auto_terminate: true,
    face_detection_enabled: true,
    multiple_face_detection_enabled: true,
    absence_detection_enabled: true,
    camera_disconnect_detection_enabled: true,
    tab_switch_detection_enabled: true,
    window_focus_detection_enabled: true,
    fullscreen_detection_enabled: true,
    camera_permission_detection_enabled: true,
    suspicious_interruption_detection_enabled: true,
  });

  // Scoring Threshold & Adaptive Engine Controls
  const [cutoffScore, setCutoffScore] = useState<number>(60);
  const [maxFollowUps, setMaxFollowUps] = useState<number>(1);

  const handleAddSkill = () => {
    const trimmed = skillInput.trim();
    if (trimmed && !skillTags.includes(trimmed)) {
      setSkillTags((prev) => [...prev, trimmed]);
      setSkillInput("");
    }
  };

  const handleRemoveSkill = (tag: string) => {
    setSkillTags((prev) => prev.filter((t) => t !== tag));
  };

  const handleDownloadTemplate = () => {
    const csvContent =
      "data:text/csv;charset=utf-8," +
      encodeURIComponent(
        `Title,Description,Difficulty,Test_Case_1_Input,Test_Case_1_Output,Test_Case_2_Input,Test_Case_2_Output,Test_Case_3_Input,Test_Case_3_Output,Test_Case_4_Input,Test_Case_4_Output\n` +
        `"Two Sum","Given an array of integers nums and an integer target, return indices of the two numbers such that they add up to target. You may assume each input has exactly one solution.","easy","[2,7,11,15]\\n9","[0,1]","[3,2,4]\\n6","[1,2]","[3,3]\\n6","[0,1]","[3,2,3]\\n6","[0,2]"\n`
      );
    const link = document.createElement("a");
    link.setAttribute("href", csvContent);
    link.setAttribute("download", "standard_coding_template.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast({ title: "Template downloaded", description: "standard_coding_template.csv saved" });
  };

  const [searchParams] = useSearchParams();
  const editId = searchParams.get("id") || searchParams.get("edit");

  useEffect(() => {
    if (!authLoading && !user) navigate("/auth");
  }, [user, authLoading, navigate]);

  useEffect(() => {
    if (user && editId) {
      loadExistingInterview(editId);
    }
  }, [user, editId]);

  const loadExistingInterview = async (id: string) => {
    setGenerating(true);
    try {
      const interview = await getInterview(id);
      if (interview) {
        setInterviewId(interview.id);
        setJobTitle(interview.job_role || "");
        if (interview.duration_minutes) {
          setDurationMinutes(interview.duration_minutes);
        }
        const memory = interview.structured_memory || {};
        const sch = interview.schedule || memory.schedule || {};
        if (sch.enabled) {
          setScheduleEnabled(true);
          const pad = (n: number) => String(n).padStart(2, "0");
          const toStr = (iso?: string) => {
            if (!iso) return "";
            const d = new Date(iso);
            return isNaN(d.getTime())
              ? ""
              : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
          };
          setSlotStartTime(toStr(sch.start_time));
          setSlotEndTime(toStr(sch.end_time));
        }

        const proc = memory.proctoring || {};
        if (proc.enabled !== undefined || proc.active !== undefined) {
          setProctoringConfig((prev) => ({
            ...prev,
            enabled: proc.enabled !== undefined ? proc.enabled : (proc.active ?? false),
            max_warnings: proc.max_warnings ? Number(proc.max_warnings) : (proc.strike_limit ? Number(proc.strike_limit) : 3),
            auto_terminate: proc.auto_terminate ?? true,
            face_detection_enabled: proc.face_detection_enabled ?? proc.require_camera ?? true,
            multiple_face_detection_enabled: proc.multiple_face_detection_enabled ?? true,
            absence_detection_enabled: proc.absence_detection_enabled ?? true,
            camera_disconnect_detection_enabled: proc.camera_disconnect_detection_enabled ?? true,
            tab_switch_detection_enabled: proc.tab_switch_detection_enabled ?? proc.tab_switch_alert ?? true,
            window_focus_detection_enabled: proc.window_focus_detection_enabled ?? true,
            fullscreen_detection_enabled: proc.fullscreen_detection_enabled ?? true,
          }));
        }
        try {
          const cfg = await getProctoringConfig(id);
          if (cfg) {
            setProctoringConfig(cfg);
          }
        } catch {
          // Proctoring config may not exist yet for older interviews
        }
        if (memory.passing_score_cutoff) setCutoffScore(memory.passing_score_cutoff);
        if (memory.max_follow_ups !== undefined) setMaxFollowUps(Number(memory.max_follow_ups));
        if (Array.isArray(memory.skills)) setSkillTags(memory.skills);

        if (interview.invite_token) {
          setGeneratedLink(`${window.location.origin}/take-interview?token=${interview.invite_token}`);
        }

        // Load regular and coding questions
        const regQuestions = (await getInterviewQuestions(id)) || [];
        let codingQuestions: any[] = [];
        try {
          codingQuestions = (await getCodingQuestionsByInterview(id, true)) || [];
        } catch (e) {
          console.warn("No coding questions or fetch failed:", e);
        }

        const all = [
          ...regQuestions.map((q: any) => ({
            ...q,
            selected: Boolean(q.selected === true || q.selected === "true"),
          })),
          ...codingQuestions.map((cq: any) => ({
            ...cq,
            id: String(cq.id),
            question_type: "coding",
            question_text: cq.title || cq.question_text || "Coding Challenge",
            difficulty: cq.difficulty || "medium",
            selected: Boolean(cq.selected === true || cq.selected === "true"),
            test_cases: (cq.test_cases || []).map((tc: any) => ({
              input: tc.input || "",
              expected_output: tc.expected_output || tc.expectedOutput || "",
              is_hidden: tc.is_hidden || false,
            })),
          })),
        ];

        setQuestions(all);
        const reqStep = searchParams.get("step");
        if (reqStep === "schedule" || reqStep === "link") {
          setStep(reqStep as Step);
        } else {
          setStep("questions");
        }
        toast({ title: "Interview loaded for editing" });
      }
    } catch (e: any) {
      toast({ title: "Failed to load interview", description: e.message, variant: "destructive" });
    }
    setGenerating(false);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;

    const validTypes = [
      "application/pdf",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "text/plain",
    ];
    if (!validTypes.includes(f.type)) {
      toast({ title: "Invalid file type", description: "Please upload a PDF, DOCX, or TXT file.", variant: "destructive" });
      return;
    }
    setFile(f);
    setParsing(true);

    try {
      const text = await extractText(f);
      setPreviewText("");
      setJdText(text); // Automatically use extracted text
      setShowPreview(false);
      toast({ title: "File parsed successfully" });
    } catch (err: any) {
      toast({ title: "Error reading file", description: err.message, variant: "destructive" });
      setFile(null);
    }
    setParsing(false);
  };

  const handleUploadCodingQuestions = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setParsing(true);
    try {
      let activeId = interviewId;
      if (!activeId) {
        // Create a dummy / placeholder interview if none exists yet to anchor the upload
        const interview = await createInterviewFromJD("Manual Question Upload");
        setInterviewId(interview.id);
        activeId = interview.id;
      }

      const resp = await parseCodingQuestions(f, activeId);
      if (resp.questions) {
        setQuestions((prev) => [
          ...prev,
          ...resp.questions.map((q: any) => ({ ...q, selected: true }))
        ]);
        toast({ title: `Successfully parsed ${resp.count} coding questions` });
      }
    } catch (err: any) {
      console.error("DEBUG: parseCodingQuestions failed:", err);
      toast({ title: "Error parsing coding questions", description: err.message, variant: "destructive" });
    }
    setParsing(false);
  };

  const handleGenerateCodingChallengesAi = async () => {
    setGeneratingCodingAi(true);
    try {
      let activeId = interviewId;
      if (!activeId) {
        const interview = await createInterviewFromJD(jdText || "Manual Interview", {
          jobRole: jobTitle || undefined,
          experienceMin: expMin,
          experienceMax: expMax,
          skills: skillTags,
        });
        setInterviewId(interview.id);
        activeId = interview.id;
      }

      const resp = await generateCodingQuestionsFromJD(
        jdText || jobTitle || "Software Engineer",
        activeId,
        codingHint,
        numCodingChallenges
      );

      if (resp.questions && resp.questions.length > 0) {
        setQuestions((prev) => [
          ...prev.filter(q => q.question_type !== "coding"),
          ...resp.questions.map((q: any) => ({ ...q, selected: true }))
        ]);
        toast({
          title: "Coding Challenges Generated",
          description: `Generated ${resp.questions.length} coding challenge(s) with AI`,
        });
      } else {
        toast({ title: "No questions generated", variant: "destructive" });
      }
    } catch (err: any) {
      toast({ title: "Error generating challenges", description: err.message, variant: "destructive" });
    }
    setGeneratingCodingAi(false);
  };

  const handleGenerateQuestions = async () => {
    // Validation
    if (questionSource !== "coding_only" && !jdText.trim()) {
      toast({ title: "Please upload or paste a job description", variant: "destructive" });
      return;
    }
    const codingQuestionsCount = questions.filter(q => q.question_type === "coding" || q.type === "coding").length;
    if (questionSource === "hybrid" && codingMode === "upload" && codingQuestionsCount === 0) {
      toast({ title: "No coding questions", description: "Please upload at least one coding question for Hybrid mode", variant: "destructive" });
      return;
    }
    if (questionSource === "coding_only" && codingMode === "upload" && codingQuestionsCount === 0) {
      toast({ title: "No questions uploaded", description: "Please upload at least one coding question", variant: "destructive" });
      return;
    }

    if (!user) return;

    setGenerating(true);
    try {
      // Create/Update interview record first if not already created
      let activeId = interviewId;
      const effectiveJd = (jdText || "").trim() || (jobTitle ? `Role: ${jobTitle}. Skills: ${skillTags.join(", ")}` : "Software Engineer");
      if (!activeId) {
        const interview = await createInterviewFromJD(effectiveJd, {
          jobRole: jobTitle || undefined,
          experienceMin: expMin,
          experienceMax: expMax,
          skills: skillTags,
          settings: {
            duration_minutes: durationMinutes,
            schedule: scheduleEnabled && slotStartTime && slotEndTime ? {
              enabled: true,
              start_time: new Date(slotStartTime).toISOString(),
              end_time: new Date(slotEndTime).toISOString(),
              timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            } : { enabled: false },
            proctoring: {
              enabled: proctoringConfig.enabled,
              active: proctoringConfig.enabled,
              max_warnings: proctoringConfig.max_warnings,
              strike_limit: String(proctoringConfig.max_warnings),
              auto_terminate: proctoringConfig.auto_terminate,
              face_detection_enabled: proctoringConfig.face_detection_enabled,
              multiple_face_detection_enabled: proctoringConfig.multiple_face_detection_enabled,
              absence_detection_enabled: proctoringConfig.absence_detection_enabled,
              camera_disconnect_detection_enabled: proctoringConfig.camera_disconnect_detection_enabled,
              tab_switch_detection_enabled: proctoringConfig.tab_switch_detection_enabled,
              window_focus_detection_enabled: proctoringConfig.window_focus_detection_enabled,
              fullscreen_detection_enabled: proctoringConfig.fullscreen_detection_enabled,
              require_camera: proctoringConfig.face_detection_enabled,
              tab_switch_alert: proctoringConfig.tab_switch_detection_enabled,
            },
            passing_score_cutoff: cutoffScore,
            max_follow_ups: maxFollowUps,
            hint: customHint,
          }
        });
        setInterviewId(interview.id);
        activeId = interview.id;
        try {
          await saveProctoringConfig({ interview_id: activeId, ...proctoringConfig });
        } catch (e) {
          console.warn("Failed saving proctoring config entity:", e);
        }
      } else {
        await updateInterviewSettings(activeId, {
          duration_minutes: durationMinutes,
          passing_score_cutoff: cutoffScore,
          max_follow_ups: maxFollowUps,
          skills: skillTags,
          experience_min: expMin,
          experience_max: expMax,
          hint: customHint,
          proctoring: {
            enabled: proctoringConfig.enabled,
            active: proctoringConfig.enabled,
            max_warnings: proctoringConfig.max_warnings,
            strike_limit: String(proctoringConfig.max_warnings),
            auto_terminate: proctoringConfig.auto_terminate,
            face_detection_enabled: proctoringConfig.face_detection_enabled,
            multiple_face_detection_enabled: proctoringConfig.multiple_face_detection_enabled,
            absence_detection_enabled: proctoringConfig.absence_detection_enabled,
            camera_disconnect_detection_enabled: proctoringConfig.camera_disconnect_detection_enabled,
            tab_switch_detection_enabled: proctoringConfig.tab_switch_detection_enabled,
            window_focus_detection_enabled: proctoringConfig.window_focus_detection_enabled,
            fullscreen_detection_enabled: proctoringConfig.fullscreen_detection_enabled,
            require_camera: proctoringConfig.face_detection_enabled,
            tab_switch_alert: proctoringConfig.tab_switch_detection_enabled,
          },
        });
        try {
          await saveProctoringConfig({ interview_id: activeId, ...proctoringConfig });
        } catch (e) {
          console.warn("Failed saving proctoring config entity:", e);
        }
      }

      // Generate questions (passes mode, hint, and count to backend)
      const result = await generateQuestions(
        activeId,
        effectiveJd,
        questionSource,
        codingHint,
        numCodingChallenges
      );

      const allQuestions = [
        ...(result.questions || []),
        ...(result.coding_questions || [])
      ];

      setQuestions(allQuestions.map((q: any) => ({ ...q, selected: q.selected ?? true })));
      setStep("questions");
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    }
    setGenerating(false);
  };

  const toggleQuestion = (id: string) => {
    setQuestions((prev) =>
      prev.map((q) => (q.id === id ? { ...q, selected: !q.selected } : q))
    );
  };

  const selectAll = (type: string) => {
    setQuestions((prev) =>
      prev.map((q) => (q.question_type === type ? { ...q, selected: true } : q))
    );
  };

  const deselectAll = (type: string) => {
    setQuestions((prev) =>
      prev.map((q) => (q.question_type === type ? { ...q, selected: false } : q))
    );
  };

  const handleStartEditCoding = (q: any) => {
    setEditingCodingId(q.id);
    setEditTitle(q.question_text || q.title || "");
    setEditDesc(q.description || "");
    setEditDifficulty(q.difficulty || "medium");
    const tcs = (q.test_cases || []).map((tc: any) => ({
      input: typeof tc.input === "string" ? tc.input : JSON.stringify(tc.input),
      output: typeof tc.expected_output === "string" ? tc.expected_output : JSON.stringify(tc.expected_output),
    }));
    setEditTestCases(tcs.length > 0 ? tcs : [{ input: "", output: "" }]);
  };

  const handleSaveEditCoding = () => {
    if (!editingCodingId) return;
    setQuestions((prev) =>
      prev.map((q) => {
        if (q.id === editingCodingId) {
          return {
            ...q,
            question_text: editTitle,
            title: editTitle,
            description: editDesc,
            difficulty: editDifficulty,
            test_cases: editTestCases
              .filter((tc) => tc.input.trim() || tc.output.trim())
              .map((tc) => ({ input: tc.input, expected_output: tc.output })),
          };
        }
        return q;
      })
    );
    setEditingCodingId(null);
    toast({ title: "Coding Problem Updated", description: "Changes saved successfully" });
  };

  const handleAddCustomQuestion = (type: "technical" | "behavioral") => {
    if (!newQuestionText.trim()) return;
    const newQ = {
      id: "custom_" + Date.now(),
      question_text: newQuestionText.trim(),
      question_type: type,
      difficulty: "medium",
      selected: true,
      isCustom: true,
    };
    setQuestions((prev) => [...prev, newQ]);
    setNewQuestionText("");
    setAddModalType(null);
    toast({ title: "Question Added", description: `Added custom ${type} question` });
  };

  const handleAddCustomCodingProblem = () => {
    if (!newCodingTitle.trim() || !newCodingDesc.trim()) {
      toast({ title: "Title and description required", variant: "destructive" });
      return;
    }
    const filteredTc = newCodingTestCases.filter((tc) => tc.input.trim() || tc.output.trim());
    const newQ = {
      id: "coding_custom_" + Date.now(),
      question_text: newCodingTitle.trim(),
      title: newCodingTitle.trim(),
      description: newCodingDesc.trim(),
      question_type: "coding",
      difficulty: newCodingDifficulty,
      selected: true,
      test_cases: filteredTc.map((tc) => ({ input: tc.input, expected_output: tc.output })),
      isCustom: true,
      source: "custom",
    };
    setQuestions((prev) => [...prev, newQ]);
    setNewCodingTitle("");
    setNewCodingDesc("");
    setNewCodingDifficulty("medium");
    setNewCodingTestCases([{ input: "", output: "" }]);
    setAddModalType(null);
    toast({ title: "Coding Problem Added", description: "Added custom coding problem" });
  };

  const handleProceedToSchedule = async () => {
    const selectedQs = questions.filter((q) => q.selected);
    if (selectedQs.length === 0) {
      toast({ title: "Please select at least one question", variant: "destructive" });
      return;
    }
    if (!interviewId) return;

    // Set default slot times to today / tomorrow if not already picked (in local timezone)
    if (!slotStartTime) {
      const now = new Date();
      now.setMinutes(0, 0, 0);
      const start = new Date(now.getTime() + 60 * 60 * 1000);
      const end = new Date(now.getTime() + 25 * 60 * 60 * 1000);
      const pad = (n: number) => String(n).padStart(2, "0");
      const toLocalStr = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
      setSlotStartTime(toLocalStr(start));
      setSlotEndTime(toLocalStr(end));
    }

    setGeneratingLink(true);
    try {
      await updateQuestionSelection(interviewId, questions);
      const hasTech = selectedQs.some((q) => q.question_type === "technical");
      const hasBehav = selectedQs.some((q) => q.question_type === "behavioral");
      const hasCode = selectedQs.some((q) => q.question_type === "coding");
      const startingRound = hasTech ? "technical" : hasBehav ? "behavioral" : hasCode ? "coding" : "technical";
      await updateInterviewSettings(interviewId, { current_round: startingRound });
      setStep("schedule");
    } catch (err: any) {
      toast({ title: "Error updating questions", description: err.message, variant: "destructive" });
    }
    setGeneratingLink(false);
  };

  const handleGenerateLink = async () => {
    if (!interviewId) return;

    if (scheduleEnabled) {
      if (!slotStartTime || !slotEndTime) {
        toast({ title: "Incomplete Schedule", description: "Please specify both start and end times for the slot.", variant: "destructive" });
        return;
      }
      if (new Date(slotEndTime) <= new Date(slotStartTime)) {
        toast({ title: "Invalid Time Range", description: "The slot end time must be after the start time.", variant: "destructive" });
        return;
      }
    }

    const finalDuration = customDuration ? parseInt(customDuration, 10) : durationMinutes;
    if (!finalDuration || isNaN(finalDuration) || finalDuration <= 0) {
      toast({ title: "Invalid Duration", description: "Please choose or enter a valid interview duration in minutes.", variant: "destructive" });
      return;
    }

    setGeneratingLink(true);
    try {
      const selectedQs = questions.filter((q) => q.selected);
      const hasTech = selectedQs.some((q) => q.question_type === "technical");
      const hasBehav = selectedQs.some((q) => q.question_type === "behavioral");
      const hasCode = selectedQs.some((q) => q.question_type === "coding");
      const startingRound = hasTech ? "technical" : hasBehav ? "behavioral" : hasCode ? "coding" : "technical";

      // 1. Update duration and schedule settings
      await updateInterviewSettings(interviewId, {
        duration_minutes: finalDuration,
        current_round: startingRound,
        passing_score_cutoff: cutoffScore,
        max_follow_ups: maxFollowUps,
        schedule: scheduleEnabled
          ? {
              enabled: true,
              start_time: new Date(slotStartTime).toISOString(),
              end_time: new Date(slotEndTime).toISOString(),
              timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            }
          : { enabled: false },
        proctoring: {
          enabled: proctoringConfig.enabled,
          active: proctoringConfig.enabled,
          max_warnings: proctoringConfig.max_warnings,
          strike_limit: String(proctoringConfig.max_warnings),
          auto_terminate: proctoringConfig.auto_terminate,
          face_detection_enabled: proctoringConfig.face_detection_enabled,
          multiple_face_detection_enabled: proctoringConfig.multiple_face_detection_enabled,
          absence_detection_enabled: proctoringConfig.absence_detection_enabled,
          camera_disconnect_detection_enabled: proctoringConfig.camera_disconnect_detection_enabled,
          tab_switch_detection_enabled: proctoringConfig.tab_switch_detection_enabled,
          window_focus_detection_enabled: proctoringConfig.window_focus_detection_enabled,
          fullscreen_detection_enabled: proctoringConfig.fullscreen_detection_enabled,
          require_camera: proctoringConfig.face_detection_enabled,
          tab_switch_alert: proctoringConfig.tab_switch_detection_enabled,
        },
      });

      try {
        await saveProctoringConfig({ interview_id: interviewId, ...proctoringConfig });
      } catch (e) {
        console.warn("Failed saving proctoring config entity:", e);
      }

      // 2. Generate link
      const link = await generateInterviewLink(interviewId);
      setGeneratedLink(link);
      setStep("link");
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    }
    setGeneratingLink(false);
  };

  const handleCopy = async () => {
    await navigator.clipboard.writeText(generatedLink);
    setCopied(true);
    toast({ title: "Link copied to clipboard!" });
    setTimeout(() => setCopied(false), 2000);
  };

  const handleReset = () => {
    setStep("upload");
    setFile(null);
    setJdText("");
    setPreviewText("");
    setShowPreview(false);
    setQuestions([]);
    setInterviewId(null);
    setGeneratedLink("");
    setCopied(false);
    setQuestionSource("hybrid");
    setScheduleEnabled(false);
    setSlotStartTime("");
    setSlotEndTime("");
    setDurationMinutes(45);
    setCustomDuration("");
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center gap-4">
        <BrandLogo variant="symbol" size="lg" />
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  const selectedCount = questions.filter((q) => q.selected).length;
  const groupedQuestions = {
    technical: questions.filter((q) => q.question_type === "technical"),
    coding: questions.filter((q) => q.question_type === "coding"),
    behavioral: questions.filter((q) => q.question_type === "behavioral"),
  };

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <Navbar />

      {generating && (
        <div className="fixed inset-0 bg-background/80 backdrop-blur-sm z-50 flex items-center justify-center">
          <div className="text-center space-y-4">
            <Loader2 className="h-12 w-12 animate-spin text-primary mx-auto" />
            <h2 className="text-2xl font-semibold">Generating Questions</h2>
            <p className="text-muted-foreground animate-pulse">
              This can take 2-5 minutes depending on your Ollama hardware...
            </p>
          </div>
        </div>
      )}

      <div className="flex-1 px-4 pt-24 pb-16">
        <div className="container mx-auto max-w-6xl">
          {/* Progress Steps Header */}
          <div className="flex items-center justify-start sm:justify-center gap-3 sm:gap-8 mb-8 sm:mb-10 overflow-x-auto py-2 scrollbar-none -mx-4 px-4 sm:mx-0 sm:px-0">
            {[
              { key: "upload", num: "01", label: "Interview Setup" },
              { key: "questions", num: "02", label: "Question Review" },
              { key: "schedule", num: "03", label: "Evaluation Criteria" },
              { key: "link", num: "04", label: "Invite & Share" },
            ].map((s, i) => {
              const stepOrder = ["upload", "questions", "schedule", "link"];
              const currentStepIdx = stepOrder.indexOf(step);
              const isPast = currentStepIdx > i;
              const isCurrent = step === s.key;
              return (
                <div key={s.key} className="flex items-center gap-3 shrink-0">
                  <div className="flex flex-col items-center gap-1.5">
                    <div className={`h-8 w-8 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
                      isCurrent
                        ? "bg-primary text-primary-foreground shadow-lg shadow-primary/30 ring-2 ring-primary/40 scale-105"
                        : isPast
                          ? "bg-success text-success-foreground"
                          : "bg-secondary text-muted-foreground border border-border/50"
                    }`}>
                      {isPast ? <CheckCircle2 className="h-4 w-4" /> : s.num}
                    </div>
                    <span className={`text-xs font-medium tracking-tight ${isCurrent ? "text-foreground font-semibold" : isPast ? "text-foreground/80" : "text-muted-foreground"}`}>
                      {s.label}
                    </span>
                  </div>
                  {i < 3 && <div className="h-[1px] w-8 sm:w-16 bg-border/60 -mt-5 hidden sm:block" />}
                </div>
              );
            })}
          </div>

          {/* Step 1: Upload JD & Full Interview Structure & Session Settings */}
          {step === "upload" && (
            <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="w-full">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* ── LEFT COLUMN: Interview Structure (7 cols) ── */}
                <div className="lg:col-span-7 space-y-6">
                  <div>
                    <h2 className="text-base font-bold text-foreground">Interview Structure</h2>
                  </div>

                  {/* 1. Interview Format */}
                  <div className="card-elevated rounded-xl border border-border/50 p-5 space-y-3">
                    <div className="flex items-center gap-2 text-xs font-semibold text-foreground/90 uppercase tracking-wider">
                      <Layers className="h-4 w-4 text-primary" />
                      <span>Interview Format</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {/* AI Interview & Coding (Hybrid) */}
                      <button
                        type="button"
                        onClick={() => {
                          setQuestionSource("hybrid");
                        }}
                        className={`text-left p-3.5 rounded-xl border transition-all relative flex flex-col justify-between ${
                          questionSource === "hybrid"
                            ? "bg-primary/10 border-primary shadow-sm ring-1 ring-primary/40"
                            : "border-border/50 bg-secondary/20 hover:bg-secondary/40 text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        <div>
                          <div className={`h-7 w-7 rounded-lg flex items-center justify-center mb-2.5 ${
                            questionSource === "hybrid" ? "bg-primary/20 text-primary" : "bg-muted text-muted-foreground"
                          }`}>
                            <Brain className="h-4 w-4" />
                          </div>
                          <div className="text-xs font-bold text-foreground mb-1">AI Interview & Coding</div>
                          <p className="text-[11px] text-muted-foreground leading-snug">
                            AI spoken interview + live coding challenges.
                          </p>
                        </div>
                      </button>

                      {/* AI Interview Only (JD Only) */}
                      <button
                        type="button"
                        onClick={() => {
                          setQuestionSource("jd_only");
                        }}
                        className={`text-left p-3.5 rounded-xl border transition-all relative flex flex-col justify-between ${
                          questionSource === "jd_only"
                            ? "bg-primary/10 border-primary shadow-sm ring-1 ring-primary/40"
                            : "border-border/50 bg-secondary/20 hover:bg-secondary/40 text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        <div>
                          <div className={`h-7 w-7 rounded-lg flex items-center justify-center mb-2.5 ${
                            questionSource === "jd_only" ? "bg-primary/20 text-primary" : "bg-muted text-muted-foreground"
                          }`}>
                            <FileText className="h-4 w-4" />
                          </div>
                          <div className="text-xs font-bold text-foreground mb-1">AI Interview</div>
                          <p className="text-[11px] text-muted-foreground leading-snug">
                            Technical & behavioral questions from JD or Resume.
                          </p>
                        </div>
                      </button>

                      {/* Coding Only */}
                      <button
                        type="button"
                        onClick={() => {
                          setQuestionSource("coding_only");
                        }}
                        className={`text-left p-3.5 rounded-xl border transition-all relative flex flex-col justify-between ${
                          questionSource === "coding_only"
                            ? "bg-primary/10 border-primary shadow-sm ring-1 ring-primary/40"
                            : "border-border/50 bg-secondary/20 hover:bg-secondary/40 text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        <div>
                          <div className={`h-7 w-7 rounded-lg flex items-center justify-center mb-2.5 ${
                            questionSource === "coding_only" ? "bg-primary/20 text-primary" : "bg-muted text-muted-foreground"
                          }`}>
                            <Code2 className="h-4 w-4" />
                          </div>
                          <div className="text-xs font-bold text-foreground mb-1">Coding Only</div>
                          <p className="text-[11px] text-muted-foreground leading-snug">
                            Hands-on challenges with automated test suites.
                          </p>
                        </div>
                      </button>
                    </div>
                  </div>

                  {/* 2. Job Title, Experience Range & Skill Tags */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {/* Left: Job Title & Experience */}
                    <div className="card-elevated rounded-xl border border-border/50 p-4 space-y-3.5">
                      <div>
                        <label className="text-xs font-medium text-foreground flex items-center gap-1.5 mb-1.5">
                          <Briefcase className="h-3.5 w-3.5 text-primary" />
                          Job Title <span className="text-destructive">*</span>
                        </label>
                        <input
                          type="text"
                          value={jobTitle}
                          onChange={(e) => setJobTitle(e.target.value)}
                          placeholder="e.g. Senior Frontend Engineer"
                          className="w-full h-9 rounded-lg bg-secondary/50 border border-border/60 px-3 text-xs text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-1 focus:ring-primary/50"
                        />
                      </div>

                      <div>
                        <label className="text-xs font-medium text-foreground flex items-center gap-1.5 mb-1.5">
                          <Clock className="h-3.5 w-3.5 text-primary" />
                          Experience Range
                        </label>
                        <div className="flex items-center gap-2">
                          <div className="flex-1 flex items-center bg-secondary/50 border border-border/60 rounded-lg px-2.5 h-9">
                            <span className="text-[11px] text-muted-foreground mr-1.5 font-medium">Min:</span>
                            <input
                              type="number"
                              min="0"
                              max="30"
                              value={expMin}
                              onChange={(e) => setExpMin(e.target.value)}
                              placeholder="e.g. 2"
                              className="w-full bg-transparent text-xs text-foreground focus:outline-none no-spinner"
                            />
                            <span className="text-[10px] text-muted-foreground ml-1">yrs</span>
                          </div>

                          <div className="flex-1 flex items-center bg-secondary/50 border border-border/60 rounded-lg px-2.5 h-9">
                            <span className="text-[11px] text-muted-foreground mr-1.5 font-medium">Max:</span>
                            <input
                              type="number"
                              min="0"
                              max="30"
                              value={expMax}
                              onChange={(e) => setExpMax(e.target.value)}
                              placeholder="e.g. 5"
                              className="w-full bg-transparent text-xs text-foreground focus:outline-none no-spinner"
                            />
                            <span className="text-[10px] text-muted-foreground ml-1">yrs</span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Right: Skill Tags */}
                    <div className="card-elevated rounded-xl border border-border/50 p-4 flex flex-col justify-between">
                      <div>
                        <label className="text-xs font-medium text-foreground flex items-center gap-1.5 mb-1.5">
                          <Tags className="h-3.5 w-3.5 text-primary" />
                          Skill Tags
                        </label>
                        <div className="min-h-[38px] flex flex-wrap gap-1.5 mb-2 p-1.5 rounded-lg bg-secondary/30 border border-border/40">
                          {skillTags.length === 0 ? (
                            <span className="text-[11px] text-muted-foreground italic px-1 self-center">
                              No skills added. Type below or upload a JD to auto-extract.
                            </span>
                          ) : (
                            skillTags.map((tag) => (
                              <span
                                key={tag}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-primary/10 text-primary border border-primary/20"
                              >
                                {tag}
                                <button
                                  type="button"
                                  onClick={() => handleRemoveSkill(tag)}
                                  className="text-primary hover:text-destructive"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              </span>
                            ))
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={skillInput}
                          onChange={(e) => setSkillInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              handleAddSkill();
                            }
                          }}
                          placeholder="Add skill tag (e.g. React, Docker)..."
                          className="flex-1 h-9 rounded-lg bg-secondary/50 border border-border/60 px-3 text-xs text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-1 focus:ring-primary/50"
                        />
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={handleAddSkill}
                          className="h-9 px-3 text-xs shrink-0"
                        >
                          <Plus className="h-3.5 w-3.5 mr-1" /> Add
                        </Button>
                      </div>
                    </div>
                  </div>

                  {/* 3. Job Description or Resume Upload / Paste */}
                  {questionSource !== "coding_only" && (
                    <div className="card-elevated rounded-xl border border-border/50 p-5 space-y-4">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 text-xs font-semibold text-foreground/90 uppercase tracking-wider">
                          <FileText className="h-4 w-4 text-primary" />
                          <span>Job Description or Resume</span>
                        </div>
                        {/* Sub tab: Upload File vs Paste Text */}
                        <div className="flex items-center gap-1 bg-secondary/60 p-0.5 rounded-lg border border-border/40">
                          <button
                            type="button"
                            onClick={() => setJdInputMode("upload")}
                            className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium transition-all ${
                              jdInputMode === "upload"
                                ? "bg-background text-foreground shadow-xs font-semibold"
                                : "text-muted-foreground hover:text-foreground"
                            }`}
                          >
                            <Upload className="h-3 w-3" /> Upload File
                          </button>
                          <button
                            type="button"
                            onClick={() => setJdInputMode("paste")}
                            className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium transition-all ${
                              jdInputMode === "paste"
                                ? "bg-background text-foreground shadow-xs font-semibold"
                                : "text-muted-foreground hover:text-foreground"
                            }`}
                          >
                            <SlidersHorizontal className="h-3 w-3" /> Paste Text
                          </button>
                        </div>
                      </div>

                      {jdInputMode === "upload" ? (
                        <div className="relative">
                          <input
                            type="file"
                            accept=".pdf,.docx,.txt"
                            onChange={handleFileUpload}
                            className="hidden"
                            id="jd-upload"
                          />
                          <label
                            htmlFor="jd-upload"
                            className="flex flex-col items-center justify-center gap-2 w-full h-32 rounded-xl border-2 border-dashed border-border/60 bg-secondary/20 hover:bg-secondary/40 transition-colors cursor-pointer group"
                          >
                            {parsing ? (
                              <div className="flex items-center gap-2 text-muted-foreground">
                                <Loader2 className="h-5 w-5 animate-spin text-primary" />
                                <span className="text-xs">Parsing document...</span>
                              </div>
                            ) : file ? (
                              <div className="flex items-center gap-2 text-foreground bg-background/80 px-4 py-2 rounded-lg border border-border/50">
                                <FileText className="h-5 w-5 text-primary" />
                                <span className="text-xs font-medium">{file.name}</span>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.preventDefault();
                                    setFile(null);
                                    setJdText("");
                                  }}
                                  className="ml-1 text-muted-foreground hover:text-destructive"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </div>
                            ) : (
                              <>
                                <div className="h-9 w-9 rounded-full bg-primary/10 flex items-center justify-center text-primary group-hover:scale-105 transition-transform">
                                  <Upload className="h-4 w-4" />
                                </div>
                                <div className="text-center">
                                  <p className="text-xs font-semibold text-foreground">Click to upload or drag & drop JD or Resume</p>
                                  <p className="text-[11px] text-muted-foreground mt-0.5">Supports PDF, DOCX, or TXT (Max size 5MB)</p>
                                </div>
                              </>
                            )}
                          </label>
                        </div>
                      ) : (
                        <textarea
                          value={jdText}
                          onChange={(e) => setJdText(e.target.value)}
                          placeholder="Paste the full job description or candidate resume here..."
                          rows={5}
                          className="w-full rounded-xl bg-secondary/40 border border-border/60 px-3.5 py-2.5 text-xs text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-1 focus:ring-primary/50 resize-none font-sans"
                        />
                      )}

                      {/* Hint for interview engine */}
                      <div className="pt-1">
                        <label className="text-[11px] font-medium text-muted-foreground flex items-center gap-1.5 mb-1.5">
                          <Sparkles className="h-3 w-3 text-primary" />
                          Hint / Custom Focus (Optional)
                        </label>
                        <input
                          type="text"
                          value={customHint}
                          onChange={(e) => setCustomHint(e.target.value)}
                          placeholder="e.g. Focus on hands-on architecture • Ask more scenario questions • Emphasize production debugging..."
                          className="w-full h-8 rounded-lg bg-secondary/40 border border-border/50 px-3 text-xs text-foreground placeholder:text-muted-foreground/50 focus:outline-none focus:ring-1 focus:ring-primary/50"
                        />
                      </div>
                    </div>
                  )}

                  {/* 4. Coding Challenges & Problems Upload */}
                  {questionSource !== "jd_only" && (
                    <div className="card-elevated rounded-xl border border-border/50 p-5 space-y-4">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 text-xs font-semibold text-foreground/90 uppercase tracking-wider">
                          <Code2 className="h-4 w-4 text-primary" />
                          <span>Coding Challenges & Problems</span>
                        </div>
                        {/* Sub tab: AI Generate vs Upload File */}
                        <div className="flex items-center gap-1 bg-secondary/60 p-0.5 rounded-lg border border-border/40">
                          <button
                            type="button"
                            onClick={() => setCodingMode("ai")}
                            className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium transition-all ${
                              codingMode === "ai"
                                ? "bg-background text-foreground shadow-xs font-semibold"
                                : "text-muted-foreground hover:text-foreground"
                            }`}
                          >
                            <Sparkles className="h-3 w-3" /> AI Generate
                          </button>
                          <button
                            type="button"
                            onClick={() => setCodingMode("upload")}
                            className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium transition-all ${
                              codingMode === "upload"
                                ? "bg-background text-foreground shadow-xs font-semibold"
                                : "text-muted-foreground hover:text-foreground"
                            }`}
                          >
                            <Upload className="h-3 w-3" /> Upload File
                          </button>
                        </div>
                      </div>

                      {/* Tab 1: AI Generate View */}
                      {codingMode === "ai" ? (
                        <div className="space-y-4 pt-1">
                          {/* Number of challenges */}
                          <div>
                            <div className="flex items-center justify-between mb-2">
                              <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                                Number of Challenges
                              </span>
                              <span className="text-xs font-semibold text-primary">
                                {numCodingChallenges} Problems
                              </span>
                            </div>
                            <div className="grid grid-cols-3 gap-2">
                              {[1, 2, 3].map((num) => {
                                const isSelected = numCodingChallenges === num;
                                return (
                                  <button
                                    key={num}
                                    type="button"
                                    onClick={() => setNumCodingChallenges(num)}
                                    className={`py-2 rounded-lg text-xs font-bold transition-all border ${
                                      isSelected
                                        ? "bg-primary text-primary-foreground border-primary shadow-xs"
                                        : "bg-secondary/40 border-border/50 text-muted-foreground hover:text-foreground"
                                    }`}
                                  >
                                    {num}
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          {/* Coding Hint */}
                          <div className="space-y-1.5">
                            <label className="text-[11px] font-medium text-muted-foreground flex items-center gap-1.5">
                              <Sparkles className="h-3 w-3 text-primary" />
                              Hint <span className="text-[10px] text-muted-foreground/70 lowercase">(optional)</span>
                            </label>
                            <input
                              type="text"
                              value={codingHint}
                              onChange={(e) => setCodingHint(e.target.value)}
                              placeholder="e.g., Specific problem areas, custom algorithms, constraints, or company guidelines..."
                              className="w-full h-9 rounded-lg bg-secondary/40 border border-border/60 px-3 text-xs text-foreground placeholder:text-muted-foreground/50 focus:outline-none focus:ring-1 focus:ring-primary/50"
                            />
                            <p className="text-[10px] text-muted-foreground/80 pt-0.5">
                              Click <span className="font-semibold text-foreground">"Generate Interview Questions →"</span> on the right to build your coding assessment.
                            </p>
                          </div>
                        </div>
                      ) : (
                        /* Tab 2: Upload File View */
                        <div className="space-y-4 pt-1">
                          {/* Download Template row */}
                          <div className="flex items-center justify-between p-3 rounded-lg bg-secondary/30 border border-border/40">
                            <div className="flex items-center gap-2.5">
                              <div className="h-5 w-5 rounded-full bg-primary/10 text-primary text-[10px] font-bold flex items-center justify-center">
                                1
                              </div>
                              <div>
                                <span className="text-xs font-medium text-foreground">Standard CSV Format</span>
                                <p className="text-[10px] text-muted-foreground">Pre-formatted schema with test cases, constraints, and boilerplates</p>
                              </div>
                            </div>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={handleDownloadTemplate}
                              className="h-7 text-[11px] gap-1 text-primary border-primary/30 hover:bg-primary/10"
                            >
                              <Download className="h-3 w-3" /> Download CSV
                            </Button>
                          </div>

                          {/* Upload Box */}
                          <div className="space-y-2">
                            <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                              <span className="h-5 w-5 rounded-full bg-primary/10 text-primary text-[10px] font-bold flex items-center justify-center">
                                2
                              </span>
                              <span>Upload completed file</span>
                            </div>

                            <div className="relative">
                              <input
                                type="file"
                                accept=".csv,.pdf,.docx,.txt"
                                onChange={handleUploadCodingQuestions}
                                className="hidden"
                                id="coding-problems-upload"
                              />
                              <label
                                htmlFor="coding-problems-upload"
                                className="flex flex-col items-center justify-center gap-1.5 w-full h-24 rounded-xl border-2 border-dashed border-border/60 bg-secondary/20 hover:bg-secondary/40 transition-colors cursor-pointer group"
                              >
                                <Upload className="h-4 w-4 text-primary group-hover:scale-105 transition-transform" />
                                <span className="text-xs font-medium text-foreground">Upload Coding Problems File</span>
                                <span className="text-[10px] text-muted-foreground">Upload CSV, PDF, DOCX, or TXT with coding descriptions and test cases (Max 5MB)</span>
                              </label>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Uploaded or Generated coding questions list */}
                      {questions.filter(q => q.question_type === "coding").length > 0 && (
                        <div className="mt-3 pt-3 border-t border-border/40 space-y-1.5 max-h-36 overflow-y-auto pr-1">
                          <span className="text-[11px] font-bold text-primary block uppercase tracking-wider">
                            Ready Challenges ({questions.filter(q => q.question_type === "coding").length})
                          </span>
                          {questions.filter(q => q.question_type === "coding").map((q, idx) => (
                            <div key={idx} className="flex items-center justify-between bg-secondary/40 px-3 py-1.5 rounded-lg border border-border/40 text-xs">
                              <div className="flex items-center gap-2 truncate">
                                <Code2 className="h-3.5 w-3.5 text-primary shrink-0" />
                                <span className="truncate font-medium">{q.question_text || q.title || `Problem ${idx + 1}`}</span>
                              </div>
                              <button
                                type="button"
                                onClick={() => setQuestions(qs => qs.filter(item => item.id !== q.id))}
                                className="text-muted-foreground hover:text-destructive ml-2"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* 5. Evaluation Criteria & Adaptive Probing */}
                  <div className="rounded-xl border border-border/60 bg-card p-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="h-4 w-4 text-muted-foreground" />
                        <h3 className="text-sm font-semibold text-foreground tracking-tight">
                          Evaluation Criteria & Adaptive Probing
                        </h3>
                      </div>
                      <span className="text-xs text-muted-foreground tabular-nums font-mono">
                        {cutoffScore}% cutoff
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                      {/* Passing Cutoff */}
                      <div className="flex flex-col justify-between p-3.5 rounded-lg border border-border/50 bg-secondary/15 space-y-3">
                        <div>
                          <span className="text-xs font-medium text-foreground block">Passing score cutoff</span>
                          <span className="text-[11px] text-muted-foreground block">Minimum score required to qualify</span>
                        </div>
                        <div className="space-y-2">
                          {/* Slider with active fill */}
                          <div className="flex items-center gap-3">
                            <input
                              type="range"
                              min="30"
                              max="90"
                              step="5"
                              value={cutoffScore}
                              onChange={(e) => setCutoffScore(parseInt(e.target.value, 10))}
                              className="w-full h-1.5 bg-secondary rounded-lg appearance-none cursor-pointer accent-primary"
                            />
                            <div className="flex items-center justify-center bg-secondary/40 border border-border/60 rounded px-2 h-7 w-12 shrink-0 font-mono text-xs font-semibold text-foreground">
                              {cutoffScore}%
                            </div>
                          </div>
                          {/* Preset Buttons */}
                          <div className="flex items-center justify-between gap-1.5 pt-1">
                            {[50, 60, 70, 80].map((val) => (
                              <button
                                key={val}
                                type="button"
                                onClick={() => setCutoffScore(val)}
                                className={`flex-1 py-1 rounded text-xs font-medium transition-colors border text-center ${
                                  cutoffScore === val
                                    ? "bg-secondary text-foreground font-semibold border-border/80"
                                    : "bg-transparent border-transparent text-muted-foreground hover:text-foreground hover:bg-secondary/40"
                                }`}
                              >
                                {val}%
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>

                      {/* Adaptive Follow-Ups Limit */}
                      <div className="flex flex-col justify-between p-3.5 rounded-lg border border-border/50 bg-secondary/15 space-y-3">
                        <div>
                          <span className="text-xs font-medium text-foreground block">Adaptive follow-up probes</span>
                          <span className="text-[11px] text-muted-foreground block">
                            Target probes per question topic ({maxFollowUps} max)
                          </span>
                        </div>
                        <div>
                          <select
                            value={maxFollowUps}
                            onChange={(e) => setMaxFollowUps(parseInt(e.target.value, 10))}
                            className="w-full h-8 rounded-md bg-secondary/40 border border-border/60 px-2.5 text-xs font-medium text-foreground focus:outline-none focus:ring-1 focus:ring-primary/60 cursor-pointer"
                          >
                            <option value="0">None (Single turn per question)</option>
                            <option value="1">1 follow-up (Standard)</option>
                            <option value="2">2 follow-ups (In-depth probe)</option>
                            <option value="3">3 follow-ups (Exhaustive)</option>
                          </select>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* ── RIGHT COLUMN: Session Settings (5 cols) ── */}
                <div className="lg:col-span-5 space-y-6">
                  <div>
                    <h2 className="text-base font-bold text-foreground">Session Settings</h2>
                  </div>

                  {/* 1. Duration & Custom Slider */}
                  <div className="card-elevated rounded-xl border border-border/50 p-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-xs font-semibold text-foreground/90 uppercase tracking-wider">
                        <Clock className="h-4 w-4 text-primary" />
                        <span>Duration</span>
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-primary/10 text-primary border border-primary/20">
                        {durationMinutes} min
                      </span>
                    </div>

                    {/* Preset buttons */}
                    <div className="grid grid-cols-5 gap-1.5">
                      {[15, 30, 45, 60, 90].map((preset) => {
                        const isSelected = durationMinutes === preset;
                        return (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => {
                              setDurationMinutes(preset);
                              setCustomDuration("");
                            }}
                            className={`py-2 rounded-lg text-xs font-semibold transition-all border ${
                              isSelected
                                ? "bg-primary text-primary-foreground border-primary shadow-xs"
                                : "bg-secondary/40 border-border/50 text-muted-foreground hover:text-foreground hover:bg-secondary/70"
                            }`}
                          >
                            {preset}m
                          </button>
                        );
                      })}
                    </div>

                    {/* Range slider */}
                    <div className="space-y-1.5 pt-1">
                      <input
                        type="range"
                        min="5"
                        max="180"
                        step="5"
                        value={durationMinutes}
                        onChange={(e) => {
                          const val = parseInt(e.target.value, 10);
                          setDurationMinutes(val);
                          setCustomDuration(String(val));
                        }}
                        className="w-full accent-primary h-1.5 bg-secondary rounded-lg appearance-none cursor-pointer"
                      />
                      <div className="flex items-center justify-between text-[10px] text-muted-foreground font-mono">
                        <span>5 min</span>
                        <span>90 min</span>
                        <span>180 min</span>
                      </div>
                    </div>
                  </div>

                  {/* 2. Availability Window (Optional) */}
                  <div className="card-elevated rounded-xl border border-border/50 p-4 sm:p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-foreground/90 uppercase tracking-wider">
                        <Calendar className="h-4 w-4 text-primary shrink-0" />
                        <span>Availability Window <span className="text-[10px] text-muted-foreground lowercase font-normal">(Optional)</span></span>
                      </div>
                      <span className="text-[10px] text-muted-foreground font-mono bg-secondary/50 px-2 py-0.5 rounded">
                        IST (UTC+5:30)
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="text-[11px] font-medium text-muted-foreground block mb-1">Available From</label>
                        <input
                          type="datetime-local"
                          value={slotStartTime}
                          onChange={(e) => {
                            setSlotStartTime(e.target.value);
                            setScheduleEnabled(true);
                          }}
                          className="w-full h-9 rounded-lg bg-secondary/50 border border-border/60 px-2.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary/50 font-mono"
                        />
                      </div>

                      <div>
                        <label className="text-[11px] font-medium text-muted-foreground block mb-1">Available Until</label>
                        <input
                          type="datetime-local"
                          value={slotEndTime}
                          onChange={(e) => {
                            setSlotEndTime(e.target.value);
                            setScheduleEnabled(true);
                          }}
                          className="w-full h-9 rounded-lg bg-secondary/50 border border-border/60 px-2.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary/50 font-mono"
                        />
                      </div>
                    </div>
                  </div>

                  {/* 3. Proctoring & Interview Integrity */}
                  <ProctoringSettings
                    value={proctoringConfig}
                    onChange={setProctoringConfig}
                  />

                  {/* 5. Generate Button */}
                  <div className="pt-2">
                    <Button
                      variant="hero"
                      className="w-full h-12 text-sm font-bold shadow-lg shadow-primary/20 gap-2"
                      onClick={handleGenerateQuestions}
                      disabled={generating || (questionSource !== "coding_only" && !jdText.trim() && !file)}
                    >
                      {generating ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" /> Generating Assessment...
                        </>
                      ) : (
                        <>
                          <Brain className="h-4 w-4" /> Generate Interview Questions →
                        </>
                      )}
                    </Button>
                  </div>
                </div>
              </div>
            </motion.div>
          )}

          {/* Step 2: Select & Customize Questions */}
          {step === "questions" && (
            <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
              {/* Header */}
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg sm:text-xl font-bold tracking-tight text-foreground">Select & Customize Questions</h2>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Review and customize AI-generated questions tailored to this role before setting up scoring criteria.
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setStep("upload")}
                  className="h-8 px-3 text-xs border-border/70 hover:bg-secondary/60 text-muted-foreground hover:text-foreground shrink-0 self-start sm:self-auto"
                >
                  ← Back
                </Button>
              </div>

              {/* Custom Instructions Banner */}
              <div className="rounded-xl border border-primary/20 bg-primary/5 px-3.5 sm:px-4 py-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 text-xs text-foreground/90 min-w-0">
                  <Sparkles className="h-4 w-4 text-primary shrink-0" />
                  <span className="font-semibold text-primary shrink-0">Custom Instructions:</span>
                  <span className="text-muted-foreground italic truncate">
                    "{activeInstructions}"
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAdjustInstructions(!showAdjustInstructions)}
                  className="text-xs font-semibold text-primary hover:underline hover:opacity-80 shrink-0 self-end sm:self-auto cursor-pointer"
                >
                  Adjust Instructions
                </button>
              </div>

              {/* Collapsible Adjust Instructions input box */}
              {showAdjustInstructions && (
                <div className="p-4 rounded-xl border border-primary/30 bg-secondary/30 space-y-3">
                  <label className="text-xs font-medium text-foreground block">
                    Update AI Prompt Focus / Custom Instructions:
                  </label>
                  <textarea
                    rows={2}
                    value={activeInstructions}
                    onChange={(e) => setActiveInstructions(e.target.value)}
                    placeholder="e.g. Focus on hands-on architecture, React state architecture & performance"
                    className="w-full rounded-lg bg-background border border-border/70 p-3 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary/60"
                  />
                  <div className="flex justify-end gap-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setShowAdjustInstructions(false)}
                      className="h-7 text-xs"
                    >
                      Cancel
                    </Button>
                    <Button
                      variant="hero"
                      size="sm"
                      onClick={() => {
                        setShowAdjustInstructions(false);
                        toast({ title: "Custom Instructions Saved", description: "Updated instructions for current evaluation" });
                      }}
                      className="h-7 text-xs"
                    >
                      Apply
                    </Button>
                  </div>
                </div>
              )}

              {/* 1. TECHNICAL QUESTIONS CARD (Hidden in Coding Only mode) */}
              {questionSource !== "coding_only" && (
                <div className="rounded-xl border border-border/50 bg-card/60 backdrop-blur-md overflow-hidden shadow-card">
                  <div className="flex items-center justify-between px-5 py-3.5 border-b border-border/40 bg-secondary/20">
                    <div className="flex items-center gap-3">
                      <div className="h-6 w-6 rounded-md flex items-center justify-center bg-primary/10 text-primary">
                        <Lightbulb className="h-3.5 w-3.5" />
                      </div>
                      <div>
                        <h3 className="text-xs font-bold text-foreground">Technical Questions</h3>
                        <span className="text-[11px] text-muted-foreground">
                          {groupedQuestions.technical.filter((q) => q.selected).length}/{groupedQuestions.technical.length} selected
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setAddModalType("technical")}
                        className="h-7 text-[11px] font-semibold gap-1 bg-secondary/40 border-border/60 hover:bg-secondary"
                      >
                        <Plus className="h-3 w-3" /> Add
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          const allSel = groupedQuestions.technical.every((q) => q.selected);
                          if (allSel) deselectAll("technical");
                          else selectAll("technical");
                        }}
                        className="h-7 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
                      >
                        {groupedQuestions.technical.every((q) => q.selected) ? "Deselect All" : "Select All"}
                      </Button>
                    </div>
                  </div>

                  <div className="divide-y divide-border/20">
                    {groupedQuestions.technical.map((q) => (
                      <div
                        key={q.id}
                        onClick={() => toggleQuestion(q.id)}
                        className={`flex items-start gap-3.5 px-5 py-3.5 cursor-pointer transition-colors hover:bg-secondary/20 ${
                          q.selected ? "bg-primary/5" : ""
                        }`}
                      >
                        <div
                          className={`mt-0.5 h-4 w-4 rounded-[4px] border flex items-center justify-center flex-shrink-0 transition-colors ${
                            q.selected ? "bg-primary border-primary text-primary-foreground" : "border-border/70 bg-transparent"
                          }`}
                        >
                          {q.selected && <Check className="h-3 w-3 stroke-[3]" />}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium text-foreground leading-relaxed">{q.question_text}</p>
                          <div className="flex items-center gap-2 mt-1">
                            <span className="text-[10px] text-muted-foreground font-mono">
                              {q.isCustom ? "Custom" : "AI"}
                            </span>
                          </div>
                        </div>
                      </div>
                    ))}
                    {groupedQuestions.technical.length === 0 && (
                      <div className="p-4 text-center text-xs text-muted-foreground">
                        No technical questions generated. Click "+ Add" to add questions.
                      </div>
                    )}
                  </div>

                  <div className="p-3 bg-secondary/10 border-t border-border/20 text-center">
                    <button
                      type="button"
                      onClick={() => setAddModalType("technical")}
                      className="text-xs font-semibold text-primary hover:underline hover:opacity-90 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="h-3 w-3" /> Add Custom Question
                    </button>
                  </div>
                </div>
              )}

              {/* 2. BEHAVIORAL QUESTIONS CARD (Hidden in Coding Only mode) */}
              {questionSource !== "coding_only" && (
                <div className="rounded-xl border border-border/50 bg-card/60 backdrop-blur-md overflow-hidden shadow-card">
                  <div className="flex items-center justify-between px-5 py-3.5 border-b border-border/40 bg-secondary/20">
                    <div className="flex items-center gap-3">
                      <div className="h-6 w-6 rounded-md flex items-center justify-center bg-primary/10 text-primary">
                        <MessageSquare className="h-3.5 w-3.5" />
                      </div>
                      <div>
                        <h3 className="text-xs font-bold text-foreground">Behavioral Questions</h3>
                        <span className="text-[11px] text-muted-foreground">
                          {groupedQuestions.behavioral.filter((q) => q.selected).length}/{groupedQuestions.behavioral.length} selected
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setAddModalType("behavioral")}
                        className="h-7 text-[11px] font-semibold gap-1 bg-secondary/40 border-border/60 hover:bg-secondary"
                      >
                        <Plus className="h-3 w-3" /> Add
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          const allSel = groupedQuestions.behavioral.every((q) => q.selected);
                          if (allSel) deselectAll("behavioral");
                          else selectAll("behavioral");
                        }}
                        className="h-7 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
                      >
                        {groupedQuestions.behavioral.every((q) => q.selected) ? "Deselect All" : "Select All"}
                      </Button>
                    </div>
                  </div>

                  <div className="divide-y divide-border/20">
                    {groupedQuestions.behavioral.map((q) => (
                      <div
                        key={q.id}
                        onClick={() => toggleQuestion(q.id)}
                        className={`flex items-start gap-3.5 px-5 py-3.5 cursor-pointer transition-colors hover:bg-secondary/20 ${
                          q.selected ? "bg-primary/5" : ""
                        }`}
                      >
                        <div
                          className={`mt-0.5 h-4 w-4 rounded-[4px] border flex items-center justify-center flex-shrink-0 transition-colors ${
                            q.selected ? "bg-primary border-primary text-primary-foreground" : "border-border/70 bg-transparent"
                          }`}
                        >
                          {q.selected && <Check className="h-3 w-3 stroke-[3]" />}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium text-foreground leading-relaxed">{q.question_text}</p>
                          <div className="flex items-center gap-2 mt-1">
                            <span className="text-[10px] text-muted-foreground font-mono">
                              {q.isCustom ? "Custom" : "AI"}
                            </span>
                          </div>
                        </div>
                      </div>
                    ))}
                    {groupedQuestions.behavioral.length === 0 && (
                      <div className="p-4 text-center text-xs text-muted-foreground">
                        No behavioral questions generated. Click "+ Add" to add questions.
                      </div>
                    )}
                  </div>

                  <div className="p-3 bg-secondary/10 border-t border-border/20 text-center">
                    <button
                      type="button"
                      onClick={() => setAddModalType("behavioral")}
                      className="text-xs font-semibold text-primary hover:underline hover:opacity-90 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="h-3 w-3" /> Add Custom Question
                    </button>
                  </div>
                </div>
              )}

              {/* 3. CODING PROBLEMS CARD (Hidden in JD Only / Non-coding mode) */}
              {questionSource !== "jd_only" && (
                <div className="rounded-xl border border-border/50 bg-card/60 backdrop-blur-md overflow-hidden shadow-card">
                  <div className="flex items-center justify-between px-5 py-3.5 border-b border-border/40 bg-secondary/20">
                    <div className="flex items-center gap-3">
                      <div className="h-6 w-6 rounded-md flex items-center justify-center bg-primary/10 text-primary">
                        <Code2 className="h-3.5 w-3.5" />
                      </div>
                      <div className="flex items-center gap-2.5">
                        <h3 className="text-xs font-bold text-foreground">Coding Problems</h3>
                        <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-secondary/70 border border-border/60 text-muted-foreground">
                          Hands-on coding & unit tests
                        </span>
                        <span className="text-[11px] text-muted-foreground">
                          {groupedQuestions.coding.filter((q) => q.selected).length}/{groupedQuestions.coding.length} selected
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setAddModalType("coding")}
                        className="h-7 text-[11px] font-semibold gap-1 bg-secondary/40 border-border/60 hover:bg-secondary"
                      >
                        <Plus className="h-3 w-3" /> Add
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          const allSel = groupedQuestions.coding.every((q) => q.selected);
                          if (allSel) deselectAll("coding");
                          else selectAll("coding");
                        }}
                        className="h-7 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
                      >
                        {groupedQuestions.coding.every((q) => q.selected) ? "Deselect All" : "Select All"}
                      </Button>
                    </div>
                  </div>

                <div className="divide-y divide-border/20">
                  {groupedQuestions.coding.map((q) => {
                    const isEditing = editingCodingId === q.id;
                    const testCasesCount = Array.isArray(q.test_cases) ? q.test_cases.length : 2;

                    return (
                      <div key={q.id} className="transition-colors">
                        {/* Normal row */}
                        {!isEditing ? (
                          <div
                            onClick={() => toggleQuestion(q.id)}
                            className={`flex items-start gap-3.5 px-5 py-4 cursor-pointer hover:bg-secondary/20 ${
                              q.selected ? "bg-primary/5" : ""
                            }`}
                          >
                            <div
                              className={`mt-1 h-4 w-4 rounded-[4px] border flex items-center justify-center flex-shrink-0 transition-colors ${
                                q.selected ? "bg-primary border-primary text-primary-foreground" : "border-border/70 bg-transparent"
                              }`}
                            >
                              {q.selected && <Check className="h-3 w-3 stroke-[3]" />}
                            </div>

                            <div className="flex-1 min-w-0 space-y-1">
                              <div className="flex items-center justify-between gap-2">
                                <h4 className="text-xs font-bold text-foreground hover:text-primary transition-colors">
                                  {q.question_text || q.title}
                                </h4>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleStartEditCoding(q);
                                  }}
                                  className="h-6 px-2 text-[11px] text-muted-foreground hover:text-primary hover:bg-primary/10 gap-1"
                                >
                                  <Edit2 className="h-3 w-3" /> Edit
                                </Button>
                              </div>

                              <p className="text-[11px] text-muted-foreground leading-relaxed line-clamp-2">
                                {q.description}
                              </p>

                              {/* Badges row: tag, uploaded/ai, test cases count */}
                              <div className="flex items-center gap-3 pt-1 text-[10px]">
                                <span className="inline-flex items-center gap-1 font-semibold text-primary">
                                  <Code2 className="h-3 w-3" /> Coding Problem
                                </span>
                                <span className="text-muted-foreground flex items-center gap-1">
                                  <Upload className="h-2.5 w-2.5" /> {q.isCustom ? "Custom" : "AI / Uploaded"}
                                </span>
                                <span className="text-muted-foreground">
                                  {testCasesCount} test case{testCasesCount !== 1 ? "s" : ""}
                                </span>
                                <span className={`font-semibold capitalize px-1.5 py-0.2 rounded border text-[9px] ${
                                  q.difficulty === "easy"
                                    ? "text-success border-success/30 bg-success/5"
                                    : q.difficulty === "hard"
                                      ? "text-destructive border-destructive/30 bg-destructive/5"
                                      : "text-warning border-warning/30 bg-warning/5"
                                }`}>
                                  {q.difficulty || "medium"}
                                </span>
                              </div>
                            </div>
                          </div>
                        ) : (
                          /* INLINE EDIT VIEW (matches user's second reference screenshot) */
                          <div className="p-5 bg-card/90 border-y border-primary/30 space-y-4">
                            {/* Problem Title */}
                            <div className="space-y-1.5">
                              <label className="text-[11px] font-semibold text-muted-foreground">
                                Problem Title
                              </label>
                              <input
                                type="text"
                                value={editTitle}
                                onChange={(e) => setEditTitle(e.target.value)}
                                className="w-full h-9 rounded-lg bg-secondary/50 border border-border/70 px-3 text-xs text-foreground font-semibold focus:outline-none focus:ring-1 focus:ring-primary/60"
                              />
                            </div>

                            {/* Problem Description & Details */}
                            <div className="space-y-1.5">
                              <label className="text-[11px] font-semibold text-muted-foreground">
                                Problem Description & Details
                              </label>
                              <textarea
                                rows={4}
                                value={editDesc}
                                onChange={(e) => setEditDesc(e.target.value)}
                                className="w-full rounded-lg bg-secondary/50 border border-border/70 p-3 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary/60 leading-relaxed"
                              />
                            </div>

                            {/* Enterprise Evaluation Guidance Banner */}
                            <div className="rounded-lg border border-warning/30 bg-warning/5 p-3 flex items-start gap-2 text-[11px] text-muted-foreground leading-relaxed">
                              <AlertCircle className="h-4 w-4 text-warning shrink-0 mt-0.5" />
                              <div>
                                <span className="font-semibold text-warning block mb-0.5">
                                  Enterprise Evaluation Guidance
                                </span>
                                To ensure candidate solutions are evaluated accurately without false negatives: explicitly state{" "}
                                <span className="font-semibold text-foreground">tie-breaking rules</span> (e.g. keeping first vs. last record upon tie) and{" "}
                                <span className="font-semibold text-foreground">subset return rules</span> (e.g. returning IDs vs. entire rows/dicts) in the Problem Description above.
                              </div>
                            </div>

                            {/* Test Cases (Optional) */}
                            <div className="space-y-2.5">
                              <div className="flex items-center justify-between">
                                <label className="text-[11px] font-semibold text-muted-foreground">
                                  Test Cases (Optional)
                                </label>
                                <button
                                  type="button"
                                  onClick={() => setEditTestCases((prev) => [...prev, { input: "", output: "" }])}
                                  className="text-[11px] font-semibold text-primary hover:underline flex items-center gap-1 cursor-pointer"
                                >
                                  <Plus className="h-3 w-3" /> Add Test Case
                                </button>
                              </div>

                              <div className="space-y-2">
                                {editTestCases.map((tc, idx) => (
                                  <div key={idx} className="flex items-center gap-2">
                                    <input
                                      type="text"
                                      value={tc.input}
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        setEditTestCases((prev) =>
                                          prev.map((item, i) => (i === idx ? { ...item, input: val } : item))
                                        );
                                      }}
                                      placeholder={`Input (e.g. {"user": {"name": "Alex"}})`}
                                      className="flex-1 h-8 rounded-lg bg-secondary/50 border border-border/70 px-2.5 text-xs text-foreground font-mono focus:outline-none focus:ring-1 focus:ring-primary/60"
                                    />
                                    <input
                                      type="text"
                                      value={tc.output}
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        setEditTestCases((prev) =>
                                          prev.map((item, i) => (i === idx ? { ...item, output: val } : item))
                                        );
                                      }}
                                      placeholder={`Expected Output (e.g. {"user.name": "Alex"})`}
                                      className="flex-1 h-8 rounded-lg bg-secondary/50 border border-border/70 px-2.5 text-xs text-foreground font-mono focus:outline-none focus:ring-1 focus:ring-primary/60"
                                    />
                                    {editTestCases.length > 1 && (
                                      <button
                                        type="button"
                                        onClick={() => setEditTestCases((prev) => prev.filter((_, i) => i !== idx))}
                                        className="h-7 w-7 rounded-md hover:bg-destructive/20 text-muted-foreground hover:text-destructive flex items-center justify-center transition-colors"
                                      >
                                        <X className="h-3.5 w-3.5" />
                                      </button>
                                    )}
                                  </div>
                                ))}
                              </div>
                            </div>

                            {/* Footer: Difficulty, Revert, Cancel, Save */}
                            <div className="flex items-center justify-between pt-2">
                              <div className="flex items-center gap-2">
                                <select
                                  value={editDifficulty}
                                  onChange={(e) => setEditDifficulty(e.target.value)}
                                  className="h-8 rounded-lg bg-secondary border border-border/70 px-2.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary/60 font-semibold"
                                >
                                  <option value="easy">Easy</option>
                                  <option value="medium">Medium</option>
                                  <option value="hard">Hard</option>
                                </select>
                              </div>

                              <div className="flex items-center gap-2">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleStartEditCoding(q)}
                                  className="h-8 text-xs gap-1 text-muted-foreground hover:text-foreground"
                                >
                                  <RotateCcw className="h-3 w-3" /> Revert
                                </Button>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => setEditingCodingId(null)}
                                  className="h-8 text-xs"
                                >
                                  Cancel
                                </Button>
                                <Button
                                  variant="hero"
                                  size="sm"
                                  onClick={handleSaveEditCoding}
                                  className="h-8 text-xs gap-1.5 font-bold px-4"
                                >
                                  <Check className="h-3.5 w-3.5" /> Save
                                </Button>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {groupedQuestions.coding.length === 0 && (
                    <div className="p-4 text-center text-xs text-muted-foreground">
                      No coding problems selected or generated. Click "+ Add" or "+ Add Custom Coding Problem".
                    </div>
                  )}
                </div>

                <div className="p-3 bg-secondary/10 border-t border-border/20 text-center">
                  <button
                    type="button"
                    onClick={() => setAddModalType("coding")}
                    className="text-xs font-semibold text-primary hover:underline hover:opacity-90 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="h-3 w-3" /> Add Custom Coding Problem
                  </button>
                </div>
              </div>
              )}

              {/* BOTTOM BAR: Question Selection Summary & Next Action */}
              <div className="rounded-xl border border-border/60 bg-card/90 backdrop-blur-md p-4 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-card">
                <div className="space-y-1.5 w-full sm:w-auto">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-foreground">Question Selection Summary</span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-primary/20 text-primary border border-primary/30">
                      {selectedCount} of {questions.length} Selected
                    </span>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Only selected questions will appear in the candidate interview rounds.
                  </p>
                  <div className="flex items-center gap-2 pt-1">
                  {questionSource !== "jd_only" && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-primary/10 text-primary border border-primary/20">
                      {groupedQuestions.coding.filter((q) => q.selected).length}/{groupedQuestions.coding.length} Coding
                    </span>
                  )}
                  {questionSource !== "coding_only" && (
                    <>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-primary/10 text-primary border border-primary/20">
                        {groupedQuestions.technical.filter((q) => q.selected).length}/{groupedQuestions.technical.length} Technical
                      </span>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-primary/10 text-primary border border-primary/20">
                        {groupedQuestions.behavioral.filter((q) => q.selected).length}/{groupedQuestions.behavioral.length} Behavioral
                      </span>
                    </>
                  )}
                  </div>
                </div>

                <Button
                  variant="hero"
                  size="default"
                  onClick={handleProceedToSchedule}
                  disabled={generatingLink || selectedCount === 0}
                  className="w-full sm:w-auto h-11 px-6 font-bold text-xs gap-2 shadow-lg shadow-primary/20"
                >
                  {generatingLink ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <>
                      <span>Next: Evaluation Criteria ({selectedCount})</span>
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </Button>
              </div>

              {/* MODAL: ADD CUSTOM QUESTION (Technical, Behavioral, or Coding) */}
              {addModalType && (
                <div className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm flex items-center justify-center p-4">
                  <div className="bg-card border border-border/80 rounded-2xl w-full max-w-lg p-6 shadow-2xl space-y-4">
                    <div className="flex items-center justify-between border-b border-border/50 pb-3">
                      <h3 className="text-sm font-bold text-foreground capitalize">
                        Add Custom {addModalType === "coding" ? "Coding Problem" : `${addModalType} Question`}
                      </h3>
                      <button
                        onClick={() => setAddModalType(null)}
                        className="text-muted-foreground hover:text-foreground text-sm font-bold"
                      >
                        ✕
                      </button>
                    </div>

                    {addModalType !== "coding" ? (
                      <div className="space-y-3">
                        <label className="text-xs font-semibold text-muted-foreground block">
                          Question Prompt:
                        </label>
                        <textarea
                          rows={3}
                          value={newQuestionText}
                          onChange={(e) => setNewQuestionText(e.target.value)}
                          placeholder={`Enter custom ${addModalType} question...`}
                          className="w-full rounded-lg bg-secondary/50 border border-border/70 p-3 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary/60"
                        />
                        <div className="flex justify-end gap-2 pt-2">
                          <Button variant="ghost" size="sm" onClick={() => setAddModalType(null)}>
                            Cancel
                          </Button>
                          <Button
                            variant="hero"
                            size="sm"
                            disabled={!newQuestionText.trim()}
                            onClick={() => handleAddCustomQuestion(addModalType)}
                          >
                            Add Question
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-3 max-h-[70vh] overflow-y-auto pr-1">
                        <div>
                          <label className="text-[11px] font-semibold text-muted-foreground block mb-1">
                            Problem Title
                          </label>
                          <input
                            type="text"
                            value={newCodingTitle}
                            onChange={(e) => setNewCodingTitle(e.target.value)}
                            placeholder="e.g., Workforce Management API Nested Payload Flattener"
                            className="w-full h-8 rounded-lg bg-secondary/50 border border-border/70 px-2.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary/60"
                          />
                        </div>

                        <div>
                          <label className="text-[11px] font-semibold text-muted-foreground block mb-1">
                            Problem Description
                          </label>
                          <textarea
                            rows={3}
                            value={newCodingDesc}
                            onChange={(e) => setNewCodingDesc(e.target.value)}
                            placeholder="Describe requirements, expected return format, tie-breaking rules..."
                            className="w-full rounded-lg bg-secondary/50 border border-border/70 p-2.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary/60"
                          />
                        </div>

                        <div className="flex items-center gap-2">
                          <label className="text-[11px] font-semibold text-muted-foreground">Difficulty:</label>
                          <select
                            value={newCodingDifficulty}
                            onChange={(e) => setNewCodingDifficulty(e.target.value)}
                            className="h-7 rounded-md bg-secondary border border-border/70 px-2 text-xs text-foreground"
                          >
                            <option value="easy">Easy</option>
                            <option value="medium">Medium</option>
                            <option value="hard">Hard</option>
                          </select>
                        </div>

                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-semibold text-muted-foreground">Test Cases</span>
                            <button
                              type="button"
                              onClick={() => setNewCodingTestCases((prev) => [...prev, { input: "", output: "" }])}
                              className="text-[11px] text-primary hover:underline"
                            >
                              + Add Case
                            </button>
                          </div>
                          {newCodingTestCases.map((tc, idx) => (
                            <div key={idx} className="flex items-center gap-2">
                              <input
                                type="text"
                                value={tc.input}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setNewCodingTestCases((prev) =>
                                    prev.map((item, i) => (i === idx ? { ...item, input: val } : item))
                                  );
                                }}
                                placeholder="Input (e.g. [1, 2, 3])"
                                className="flex-1 h-7 rounded bg-secondary/50 border border-border/70 px-2 text-xs font-mono"
                              />
                              <input
                                type="text"
                                value={tc.output}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setNewCodingTestCases((prev) =>
                                    prev.map((item, i) => (i === idx ? { ...item, output: val } : item))
                                  );
                                }}
                                placeholder="Expected Output"
                                className="flex-1 h-7 rounded bg-secondary/50 border border-border/70 px-2 text-xs font-mono"
                              />
                            </div>
                          ))}
                        </div>

                        <div className="flex justify-end gap-2 pt-2 border-t border-border/40">
                          <Button variant="ghost" size="sm" onClick={() => setAddModalType(null)}>
                            Cancel
                          </Button>
                          <Button variant="hero" size="sm" onClick={handleAddCustomCodingProblem}>
                            Add Coding Problem
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </motion.div>
          )}

          {/* Step 3: Schedule & Fixed Duration */}
          {step === "schedule" && (
            <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="max-w-2xl mx-auto">
              <div className="card-elevated rounded-2xl border border-border/50 p-6 sm:p-8 space-y-8">
                {/* Header */}
                <div className="text-center space-y-2">
                  <div className="h-14 w-14 rounded-2xl bg-primary/10 flex items-center justify-center mx-auto text-primary">
                    <Timer className="h-7 w-7" />
                  </div>
                  <h2 className="text-2xl font-bold">Interview Schedule & Duration</h2>
                  <p className="text-sm text-muted-foreground max-w-md mx-auto">
                    Set a fixed time limit and specify when the candidate is allowed to take the interview.
                  </p>
                </div>

                {/* Section 1: Fixed Duration */}
                <div className="space-y-4 rounded-xl border border-border/40 p-5 bg-secondary/20">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 rounded-lg bg-primary/10 text-primary">
                      <Clock className="h-4 w-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold">Fixed Interview Duration</h3>
                      <p className="text-xs text-muted-foreground">The interview will auto-submit when the countdown expires</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2">
                    {[
                      { mins: 30, label: "30 Mins" },
                      { mins: 45, label: "45 Mins" },
                      { mins: 60, label: "1 Hour (60m)" },
                      { mins: 90, label: "1.5 Hours (90m)" },
                    ].map((preset) => {
                      const isSelected = !customDuration && durationMinutes === preset.mins;
                      return (
                        <button
                          key={preset.mins}
                          type="button"
                          onClick={() => {
                            setDurationMinutes(preset.mins);
                            setCustomDuration("");
                          }}
                          className={`py-3 px-3 rounded-xl border text-center transition-all text-sm font-medium ${
                            isSelected
                              ? "bg-primary/15 border-primary text-primary font-bold shadow-sm ring-1 ring-primary/40"
                              : "border-border/60 bg-background/60 text-muted-foreground hover:bg-secondary/40 hover:text-foreground"
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="pt-2 flex flex-wrap items-center gap-3">
                    <span className="text-xs text-muted-foreground font-medium">Or custom minutes:</span>
                    <div className="flex items-center gap-1.5 bg-background border border-border/70 rounded-lg p-1">
                      <button
                        type="button"
                        onClick={() => {
                          const cur = customDuration ? parseInt(customDuration, 10) : durationMinutes;
                          const next = Math.max(5, (cur || 45) - 5);
                          setCustomDuration(String(next));
                          setDurationMinutes(next);
                        }}
                        className="h-7 w-7 rounded-md bg-secondary hover:bg-secondary/80 text-foreground flex items-center justify-center text-sm font-bold transition-colors"
                        title="Decrease minutes"
                      >
                        -
                      </button>

                      <div className="flex items-center px-1">
                        <input
                          type="number"
                          min="5"
                          max="240"
                          placeholder="45"
                          value={customDuration}
                          onChange={(e) => {
                            const val = e.target.value;
                            setCustomDuration(val);
                            if (val && !isNaN(parseInt(val, 10))) {
                              setDurationMinutes(parseInt(val, 10));
                            }
                          }}
                          className="w-14 h-7 text-center bg-transparent text-xs font-semibold text-foreground focus:outline-none no-spinner"
                        />
                        <span className="text-[11px] text-muted-foreground mr-1">min</span>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          const cur = customDuration ? parseInt(customDuration, 10) : durationMinutes;
                          const next = Math.min(240, (cur || 45) + 5);
                          setCustomDuration(String(next));
                          setDurationMinutes(next);
                        }}
                        className="h-7 w-7 rounded-md bg-secondary hover:bg-secondary/80 text-foreground flex items-center justify-center text-sm font-bold transition-colors"
                        title="Increase minutes"
                      >
                        +
                      </button>
                    </div>
                  </div>
                </div>

                {/* Section 2: Time Slots / Availability Window */}
                <div className="space-y-4 rounded-xl border border-border/40 p-5 bg-secondary/20">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-center gap-2.5">
                      <div className="p-2 rounded-lg bg-accent/10 text-accent">
                        <Calendar className="h-4 w-4" />
                      </div>
                      <div>
                        <h3 className="text-sm font-semibold">Strict Time Slot Window</h3>
                        <p className="text-xs text-muted-foreground">Candidate can ONLY enter and take the test during this window</p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setScheduleEnabled(!scheduleEnabled)}
                      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none ${
                        scheduleEnabled ? "bg-primary" : "bg-secondary"
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                          scheduleEnabled ? "translate-x-6" : "translate-x-1"
                        }`}
                      />
                    </button>
                  </div>

                  {scheduleEnabled ? (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: "auto" }}
                      className="pt-3 space-y-4 border-t border-border/40"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <label className="text-xs font-medium text-foreground flex items-center gap-1.5">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> Slot Opens At (Start)
                          </label>
                          <div className="relative flex items-center">
                            <input
                              type="datetime-local"
                              id="slot-start-input"
                              value={slotStartTime}
                              onChange={(e) => setSlotStartTime(e.target.value)}
                              className="w-full h-11 rounded-lg bg-background border border-border/70 pl-3.5 pr-10 text-xs text-foreground focus:outline-none focus:border-primary transition-all font-mono"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const el = document.getElementById("slot-start-input") as HTMLInputElement;
                                if (el && typeof (el as any).showPicker === "function") (el as any).showPicker();
                                else el?.focus();
                              }}
                              className="absolute right-2 p-1.5 rounded-md hover:bg-secondary/70 text-primary transition-colors cursor-pointer"
                              title="Open calendar picker"
                            >
                              <Calendar className="h-4 w-4" />
                            </button>
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs font-medium text-foreground flex items-center gap-1.5">
                            <span className="h-1.5 w-1.5 rounded-full bg-rose-400" /> Slot Closes At (End)
                          </label>
                          <div className="relative flex items-center">
                            <input
                              type="datetime-local"
                              id="slot-end-input"
                              value={slotEndTime}
                              onChange={(e) => setSlotEndTime(e.target.value)}
                              className="w-full h-11 rounded-lg bg-background border border-border/70 pl-3.5 pr-10 text-xs text-foreground focus:outline-none focus:border-primary transition-all font-mono"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const el = document.getElementById("slot-end-input") as HTMLInputElement;
                                if (el && typeof (el as any).showPicker === "function") (el as any).showPicker();
                                else el?.focus();
                              }}
                              className="absolute right-2 p-1.5 rounded-md hover:bg-secondary/70 text-primary transition-colors cursor-pointer"
                              title="Open calendar picker"
                            >
                              <Calendar className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      </div>

                      <div className="p-3 rounded-lg bg-primary/5 border border-primary/20 text-[11px] text-muted-foreground flex items-start gap-2">
                        <ShieldAlert className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                        <div>
                          If a candidate accesses the interview link before the start time, a waiting countdown will appear. If they access after the end time, access will be locked.
                        </div>
                      </div>
                    </motion.div>
                  ) : (
                    <p className="text-xs text-muted-foreground italic pt-1">
                      Disabled: Candidate can take the interview at any time after receiving the link.
                    </p>
                  )}
                </div>

                {/* Action Buttons */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2">
                  <Button
                    variant="outline"
                    onClick={() => setStep("questions")}
                    className="gap-2 w-full sm:w-auto order-2 sm:order-1"
                  >
                    <ArrowLeft className="h-4 w-4" /> Back to Questions
                  </Button>

                  <Button
                    variant="hero"
                    onClick={handleGenerateLink}
                    disabled={generatingLink}
                    className="gap-2 px-6 w-full sm:w-auto order-1 sm:order-2"
                  >
                    {generatingLink ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" /> Saving & Generating...
                      </>
                    ) : (
                      <>
                        <LinkIcon className="h-4 w-4" /> Generate Interview Link
                      </>
                    )}
                  </Button>
                </div>
              </div>
            </motion.div>
          )}

          {/* Step 3: Link Generated */}
          {step === "link" && (
            <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="max-w-lg mx-auto">
              <div className="card-elevated rounded-2xl border border-border/50 p-8 text-center">
                <div className="h-16 w-16 rounded-2xl bg-success/10 flex items-center justify-center mx-auto mb-6">
                  <CheckCircle2 className="h-8 w-8 text-success" />
                </div>
                <h2 className="text-2xl font-bold mb-2">Interview Link Ready!</h2>
                <p className="text-sm text-muted-foreground mb-6">{selectedCount} questions selected across Technical, Coding & Behavioral rounds</p>

                <div className="bg-secondary/50 rounded-lg p-4 mb-6">
                  <p className="text-xs text-muted-foreground mb-2">Share this link with your candidate:</p>
                  <div className="flex items-center gap-2">
                    <input
                      readOnly
                      value={generatedLink}
                      className="flex-1 h-9 rounded-md bg-background border border-border/50 px-3 text-xs text-foreground font-mono truncate"
                    />
                    <Button variant="hero" size="sm" onClick={handleCopy}>
                      {copied ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    </Button>
                  </div>
                </div>

                <div className="flex gap-2">
                  <Button variant="secondary" className="flex-1" onClick={handleReset}>
                    Create Another
                  </Button>
                  <Button variant="hero" className="flex-1" onClick={() => navigate("/dashboard")}>
                    <ArrowRight className="h-4 w-4 mr-1" /> Dashboard
                  </Button>
                </div>
              </div>
            </motion.div>
          )}
        </div>
      </div>
    </div>
  );
}
