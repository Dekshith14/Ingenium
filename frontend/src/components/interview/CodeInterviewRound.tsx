import { useState, useEffect, useRef } from "react";
import Editor from "@monaco-editor/react";
import { Button } from "@/components/ui/button";
import { 
  Play, Send, RotateCcw, Monitor, Code2, 
  ChevronRight, Info, AlertTriangle, CheckCircle2, 
  XCircle, Clock, Terminal, Layout, BookOpen, Sun, Moon, Keyboard
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { executeCode, submitCodingSolution } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { BrandLogo } from "@/components/BrandLogo";

interface TestCase {
  input: string;
  expected_output?: string;
  expectedOutput?: string;
  is_hidden?: boolean;
}

interface CodingQuestion {
  id: string;
  title: string;
  difficulty: string;
  description: string;
  constraints?: string;
  starter_code: Record<string, string>;
  test_cases?: TestCase[];
}

interface Props {
  interviewId: string;
  inviteToken: string;
  question: CodingQuestion;
  remainingSeconds?: number | null;
  onComplete: () => void;
}

export default function CodeInterviewRound({ interviewId, inviteToken, question, remainingSeconds = null, onComplete }: Props) {
  const { toast } = useToast();
  const [language, setLanguage] = useState("javascript");
  const [code, setCode] = useState(() => {
    return (question.starter_code && question.starter_code["javascript"]) || "";
  });
  const [output, setOutput] = useState("");
  const [isRunning, setIsRunning] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [results, setResults] = useState<any>(null);
  const [testCaseResults, setTestCaseResults] = useState<{input: string; expected: string; actual: string; passed: boolean}[]>([]);
  const [activeTab, setActiveTab] = useState<"description" | "results">("description");
  const [editorTheme, setEditorTheme] = useState<"vs-dark" | "light">("vs-dark");
  const editorRef = useRef<any>(null);

  // Maintain code per language so switching languages preserves written code,
  // and re-renders do NOT overwrite the candidate's work!
  const [codeByLang, setCodeByLang] = useState<Record<string, string>>(() => {
    return (question.starter_code as Record<string, string>) || {};
  });
  const prevQuestionIdRef = useRef<string>(question.id);

  // When question ID changes (e.g. moving to next question), reset to new question's starter code
  useEffect(() => {
    if (question.id !== prevQuestionIdRef.current) {
      prevQuestionIdRef.current = question.id;
      const initial = (question.starter_code as Record<string, string>) || {};
      setCodeByLang(initial);
      setCode(initial[language] || "");
      setOutput("");
      setResults(null);
      setTestCaseResults([]);
    }
  }, [question.id, language]);

  // Synchronize current active code when language changes
  const handleLanguageChange = (newLang: string) => {
    // 1. Save current active code for the outgoing language
    setCodeByLang((prev) => ({
      ...prev,
      [language]: code,
    }));
    // 2. Switch language
    setLanguage(newLang);
    // 3. Load code for incoming language (either previously typed or starter template)
    const nextCode = codeByLang[newLang] !== undefined
      ? codeByLang[newLang]
      : (question.starter_code && question.starter_code[newLang]) || "";
    setCode(nextCode);
  };

  // Normalize test cases: ensure keys are camelCase for the backend
  const normalizedTestCases = (question.test_cases || []).map(tc => ({
    input: tc.input || "",
    expectedOutput: tc.expected_output || tc.expectedOutput || "",
    is_hidden: tc.is_hidden || false,
  }));

  const handleRun = async () => {
    setIsRunning(true);
    setOutput("Executing test cases...");
    setTestCaseResults([]);
    setActiveTab("results");
    try {
      const res = await executeCode(interviewId, code, language, normalizedTestCases, inviteToken, question.id);
      setResults(res);

      // Use per-test-case details from backend response if available
      if (res.testCaseDetails && Array.isArray(res.testCaseDetails)) {
        setTestCaseResults(res.testCaseDetails);
      } else {
        // Fallback: build from normalized test cases
        const tcDetails = normalizedTestCases.map(tc => ({
          input: tc.input,
          expected: tc.expectedOutput,
          actual: "",
          passed: false,
        }));
        setTestCaseResults(tcDetails);
      }

      if (res.passedTests === res.totalTests && res.totalTests > 0) {
        setOutput(`✅ All ${res.totalTests} tests passed!`);
      } else if (res.totalTests > 0) {
        setOutput(`❌ ${res.passedTests}/${res.totalTests} tests passed.\n\nOutput:\n${typeof res.output === 'string' ? res.output : JSON.stringify(res.output, null, 2)}`);
      } else {
        setOutput(typeof res.output === 'string' ? res.output : JSON.stringify(res.output, null, 2));
      }
    } catch (err: any) {
      setOutput(`Error: ${err.message}`);
    } finally {
      setIsRunning(false);
    }
  };

  const handleSubmit = async () => {
    setIsSubmitting(true);
    try {
      const res = await submitCodingSolution(inviteToken, {
        interview_id: interviewId,
        question_id: question.id,
        code,
        language
      });
      toast({
        title: "Solution Submitted!",
        description: `Score: ${res.score}% | Passed: ${res.passed}/${res.passed + res.failed}`,
      });
      onComplete();
    } catch (err: any) {
      toast({ title: "Submission Failed", description: err.message, variant: "destructive" });
    } finally {
      setIsSubmitting(false);
    }
  };

  const resetCode = () => {
    if (confirm("Are you sure you want to reset your code to the starter template?")) {
      const template = (question.starter_code && question.starter_code[language]) || "";
      setCode(template);
      setCodeByLang((prev) => ({
        ...prev,
        [language]: template,
      }));
    }
  };

  return (
    <div className="flex flex-col h-screen bg-[#252429] text-[#f8f7f3] overflow-hidden font-sans">
      {/* Precision IDE Header */}
      <header className="h-14 border-b border-white/10 flex items-center justify-between px-5 bg-[#2b2a30]/95 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <BrandLogo variant="symbol" theme="dark" size="sm" />
          <div className="bg-primary/10 border border-primary/25 p-1.5 rounded-lg text-primary hidden sm:flex">
            <Code2 className="h-4.5 w-4.5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-mono uppercase tracking-widest text-primary font-bold">
                Coding Assessment
              </span>
              <span className="text-slate-600">•</span>
              <span className="text-slate-200 text-xs font-bold tracking-tight">{question.title}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {remainingSeconds !== null && (
            <div className={`flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-mono font-bold tabular-nums border transition-all ${
              remainingSeconds < 300
                ? "bg-rose-500/15 border-rose-500/40 text-rose-300 animate-pulse"
                : "bg-slate-900/80 border-slate-700/80 text-slate-300"
            }`}>
              <Clock className={`h-3.5 w-3.5 ${remainingSeconds < 300 ? "text-rose-400" : "text-primary"}`} />
              <span>
                {Math.floor(remainingSeconds / 60)}:
                {String(remainingSeconds % 60).padStart(2, "0")}
              </span>
            </div>
          )}

          <select 
            value={language} 
            onChange={(e) => handleLanguageChange(e.target.value)}
            className="bg-slate-900 border border-slate-700 text-slate-200 text-xs font-semibold rounded-md px-2.5 h-8 focus:ring-1 focus:ring-primary outline-none transition-all cursor-pointer"
          >
            <option value="javascript">JavaScript (ES6+)</option>
            <option value="python">Python 3.10</option>
            <option value="cpp">C++ (GCC)</option>
            <option value="java">Java (OpenJDK)</option>
          </select>

          {/* Theme switcher */}
          <Button
            variant="outline"
            size="sm"
            onClick={() => setEditorTheme(prev => prev === "vs-dark" ? "light" : "vs-dark")}
            className="h-8 w-8 p-0 border-slate-700 hover:bg-slate-800 text-slate-300"
            title={`Switch to ${editorTheme === "vs-dark" ? "Light" : "Dark"} editor theme`}
          >
            {editorTheme === "vs-dark" ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          </Button>

          <Button 
            variant="outline" 
            size="sm" 
            onClick={resetCode}
            className="h-8 border-slate-700 hover:bg-slate-800 text-slate-300 text-xs font-medium"
          >
            <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
            Reset
          </Button>

          <Button 
            variant="secondary" 
            size="sm" 
            onClick={handleRun}
            disabled={isRunning || isSubmitting}
            className="h-8 bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-semibold gap-1.5 border border-slate-700"
            title="Run tests (Ctrl + Enter)"
          >
            <Play className="h-3.5 w-3.5 fill-current text-primary" />
            <span>Run Tests</span>
            <kbd className="hidden md:inline-block ml-1 px-1 py-0.2 bg-slate-900 text-[10px] text-slate-400 rounded border border-slate-700 font-mono">^↵</kbd>
          </Button>

          <Button 
            variant="hero" 
            size="sm" 
            onClick={handleSubmit}
            disabled={isRunning || isSubmitting}
            className="h-8 text-xs font-bold gap-1.5 shadow-sm"
          >
            {isSubmitting ? "Submitting..." : "Submit Solution"}
            <Send className="h-3.5 w-3.5" />
          </Button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 flex overflow-hidden">
        {/* Left Panel: Description */}
        <div className="w-1/3 border-r border-slate-800/80 flex flex-col bg-[#0b0f19]">
          <div className="flex border-b border-white/10 bg-[#2b2a30]/80">
            <button 
              onClick={() => setActiveTab("description")}
              className={`flex-1 py-2.5 text-xs font-bold uppercase tracking-wider transition-all ${activeTab === "description" ? "bg-slate-800/60 text-primary border-b-2 border-primary" : "text-slate-400 hover:text-slate-200"}`}
            >
              <div className="flex items-center justify-center gap-1.5">
                <BookOpen className="h-3.5 w-3.5" />
                Problem Spec
              </div>
            </button>
            <button 
              onClick={() => setActiveTab("results")}
              className={`flex-1 py-2.5 text-xs font-bold uppercase tracking-wider transition-all ${activeTab === "results" ? "bg-slate-800/60 text-primary border-b-2 border-primary" : "text-slate-400 hover:text-slate-200"}`}
            >
              <div className="flex items-center justify-center gap-1.5">
                <Terminal className="h-3.5 w-3.5" />
                Execution Results
              </div>
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-6 scrollbar-thin scrollbar-thumb-slate-800">
            <AnimatePresence mode="wait">
              {activeTab === "description" ? (
                <motion.div 
                  key="desc"
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -10 }}
                  className="space-y-6"
                >
                  <div className="flex items-center justify-between">
                    <h2 className="text-xl font-bold text-white">{question.title}</h2>
                    <span className={`px-2 py-1 rounded text-[10px] font-bold uppercase tracking-widest ${
                      question.difficulty === "easy" ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20" :
                      question.difficulty === "medium" ? "bg-amber-500/10 text-amber-400 border border-amber-500/20" :
                      "bg-rose-500/10 text-rose-400 border border-rose-500/20"
                    }`}>
                      {question.difficulty}
                    </span>
                  </div>

                  <div className="prose prose-invert prose-sm max-w-none text-slate-300 leading-relaxed whitespace-pre-wrap">
                    {question.description}
                  </div>

                  {question.constraints && (
                    <div className="space-y-2">
                      <h4 className="text-sm font-bold text-slate-400 uppercase tracking-wider flex items-center gap-2">
                        <Info className="h-4 w-4" />
                        Constraints
                      </h4>
                      <p className="text-sm text-slate-300 italic">
                        {question.constraints}
                      </p>
                    </div>
                  )}

                  {/* Test Cases / Examples */}
                  {normalizedTestCases.length > 0 && (
                    <div className="space-y-3">
                      <h4 className="text-sm font-bold text-slate-400 uppercase tracking-wider flex items-center gap-2">
                        <Terminal className="h-4 w-4" />
                        Examples
                      </h4>
                      {normalizedTestCases
                        .filter(tc => !tc.is_hidden)
                        .map((tc, idx) => (
                          <div key={idx} className="bg-slate-900/60 rounded-lg border border-slate-800 overflow-hidden">
                            <div className="px-3 py-1.5 bg-slate-800/50 text-[10px] font-bold uppercase tracking-widest text-slate-500">
                              Example {idx + 1}
                            </div>
                            <div className="p-3 space-y-2">
                              <div>
                                <span className="text-xs font-semibold text-slate-500">Input:</span>
                                <pre className="mt-1 text-sm text-slate-300 font-mono bg-slate-900/40 rounded px-2 py-1 whitespace-pre-wrap">{tc.input}</pre>
                              </div>
                              <div>
                                <span className="text-xs font-semibold text-slate-500">Expected Output:</span>
                                <pre className="mt-1 text-sm text-emerald-400 font-mono bg-slate-900/40 rounded px-2 py-1 whitespace-pre-wrap">{tc.expectedOutput}</pre>
                              </div>
                            </div>
                          </div>
                        ))}
                    </div>
                  )}
                </motion.div>
              ) : (
                <motion.div 
                  key="res"
                  initial={{ opacity: 0, x: 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 10 }}
                  className="space-y-6"
                >
                  <div className="bg-slate-900 rounded-lg p-4 border border-slate-800 font-mono text-sm overflow-x-auto min-h-[150px]">
                    <div className="flex items-center gap-2 mb-3 border-b border-slate-800 pb-2 text-slate-500">
                      <Terminal className="h-4 w-4" />
                      <span>Console Output</span>
                    </div>
                    <pre className="text-slate-300">{output || "Run your code to see results here..."}</pre>
                  </div>

                  <div className="space-y-4">
                    {results && (
                      <>
                        <div className="grid grid-cols-2 gap-3 text-center">
                          <div className="bg-slate-900/50 p-3 rounded-lg border border-slate-800">
                            <div className="text-xs text-slate-500 uppercase font-bold tracking-wider mb-1">Passed</div>
                            <div className="text-2xl font-bold text-emerald-400">{results.passedTests}</div>
                          </div>
                          <div className="bg-slate-900/50 p-3 rounded-lg border border-slate-800">
                            <div className="text-xs text-slate-500 uppercase font-bold tracking-wider mb-1">Total</div>
                            <div className="text-2xl font-bold text-slate-300">{results.totalTests}</div>
                          </div>
                        </div>

                        <div className="flex items-center gap-3 p-4 rounded-xl bg-slate-900/30 border border-slate-800">
                          <div className={`p-2 rounded-full ${results.passedTests === results.totalTests ? "bg-emerald-500/10 text-emerald-400" : "bg-rose-500/10 text-rose-400"}`}>
                            {results.passedTests === results.totalTests ? <CheckCircle2 className="h-6 w-6" /> : <XCircle className="h-6 w-6" />}
                          </div>
                          <div>
                            <div className="font-bold text-white">
                              {results.passedTests === results.totalTests ? "All Tests Passed!" : "Some Tests Failed"}
                            </div>
                            <div className="text-xs text-slate-400">
                              Execution time: {results.executionTime}ms
                            </div>
                          </div>
                        </div>
                      </>
                    )}

                    {/* Per-test-case breakdown - Shown always if test cases exist */}
                    {normalizedTestCases.length > 0 && (
                      <div className="space-y-2">
                        <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                          {results ? "Test Case Results" : "Available Test Cases"}
                        </h4>
                        {normalizedTestCases.map((tc, idx) => {
                          const result = testCaseResults[idx];
                          const isHidden = tc.is_hidden;
                          
                          return (
                            <div key={idx} className={`bg-slate-900/40 rounded-lg border p-3 ${
                              !result ? 'border-slate-800' :
                              result.passed ? 'border-emerald-800/50' : 'border-rose-800/50'
                            }`}>
                              <div className="flex items-center justify-between mb-2">
                                <span className="text-xs font-semibold text-slate-400">
                                  Test Case {idx + 1} {isHidden && <span className="text-[10px] ml-1 px-1 bg-slate-800 text-slate-500 rounded font-bold uppercase tracking-widest">Hidden</span>}
                                </span>
                                {result && (
                                  <span className={`text-xs font-bold ${result.passed ? 'text-emerald-400' : 'text-rose-400'}`}>
                                    {result.passed ? '✅ Passed' : '❌ Failed'}
                                  </span>
                                )}
                              </div>
                              
                              <div className="space-y-1 text-xs font-mono">
                                {isHidden && !result ? (
                                  <div className="text-slate-500 italic">Hidden test case. Input and output will be shown after running.</div>
                                ) : (
                                  <>
                                    <div><span className="text-slate-500">Input: </span><span className="text-slate-300">{tc.input}</span></div>
                                    <div><span className="text-slate-500">Expected: </span><span className="text-emerald-400">{tc.expectedOutput}</span></div>
                                    {result && result.actual !== undefined && (
                                      <div><span className="text-slate-500">Got: </span><span className={result.passed ? 'text-emerald-400' : 'text-rose-400'}>{result.actual || '(empty)'}</span></div>
                                    )}
                                  </>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* Right Panel: Editor */}
        <div className="flex-1 flex flex-col bg-[#1e293b]">
          <div className="flex-1">
            <Editor
              height="100%"
              language={language}
              theme={editorTheme}
              value={code}
              onChange={(val) => {
                const updated = val || "";
                setCode(updated);
                setCodeByLang((prev) => ({
                  ...prev,
                  [language]: updated,
                }));
              }}
              options={{
                fontSize: 14,
                minimap: { enabled: false },
                scrollBeyondLastLine: false,
                fontFamily: "'Fira Code', 'Cascadia Code', Consolas, monospace",
                fontLigatures: true,
                cursorBlinking: "smooth",
                smoothScrolling: true,
                padding: { top: 20 },
                lineNumbersMinChars: 4,
                bracketPairColorization: { enabled: true },
                guides: { indentation: true },
                automaticLayout: true,
                quickSuggestions: {
                  other: true,
                  comments: false,
                  strings: true
                },
                suggestOnTriggerCharacters: true,
                acceptSuggestionOnEnter: "on",
                tabCompletion: "on",
                wordBasedSuggestions: "currentDocument",
              }}
              onMount={(editor, monaco) => {
                editorRef.current = editor;
                editor.focus();

                // Bind Ctrl+Enter (or Cmd+Enter on Mac) to run tests directly from editor
                editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
                  handleRun();
                });
              }}
            />
          </div>
          
          {/* Bottom Bar for Editor Status */}
          <div className="h-8 border-t border-slate-800 flex items-center justify-between px-4 bg-[#0f172a] text-[10px] font-medium text-slate-500 uppercase tracking-widest">
             <div className="flex items-center gap-4">
               <div className="flex items-center gap-1.5">
                 <div className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                 Live Editor
               </div>
               <div className="flex items-center gap-1.5">
                 <Info className="h-3 w-3" />
                 Autosave Active
               </div>
             </div>
             <div className="flex items-center gap-2 text-slate-400 font-mono lowercase">
               <span><kbd className="px-1 py-0.5 bg-slate-800 rounded border border-slate-700">ctrl+enter</kbd> to run</span>
             </div>
          </div>
        </div>
      </main>
    </div>
  );
}
