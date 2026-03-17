import { useState, useEffect } from "react";
import Editor from "@monaco-editor/react";
import { Button } from "@/components/ui/button";
import { 
  Play, Send, RotateCcw, Monitor, Code2, 
  ChevronRight, Info, AlertTriangle, CheckCircle2, 
  XCircle, Clock, Terminal, Layout, BookOpen
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { executeCode, submitCodingSolution } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";

interface CodingQuestion {
  id: string;
  title: string;
  difficulty: string;
  description: string;
  constraints?: string;
  starter_code: Record<string, string>;
  test_cases?: any[];
}

interface Props {
  interviewId: string;
  inviteToken: string;
  question: CodingQuestion;
  onComplete: () => void;
}

export default function CodeInterviewRound({ interviewId, inviteToken, question, onComplete }: Props) {
  const { toast } = useToast();
  const [language, setLanguage] = useState("javascript");
  const [code, setCode] = useState("");
  const [output, setOutput] = useState("");
  const [isRunning, setIsRunning] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [results, setResults] = useState<any>(null);
  const [activeTab, setActiveTab] = useState<"description" | "results">("description");

  useEffect(() => {
    if (question.starter_code && question.starter_code[language]) {
      setCode(question.starter_code[language]);
    } else {
      setCode("");
    }
  }, [language, question]);

  const handleRun = async () => {
    setIsRunning(true);
    setOutput("Executing test cases...");
    setActiveTab("results");
    try {
      const res = await executeCode(interviewId, code, language, question.test_cases, inviteToken);
      setResults(res);
      // Construct output from test case results
      if (res.passedTests === res.totalTests) {
        setOutput(`✅ All ${res.totalTests} tests passed!`);
      } else {
        setOutput(`❌ ${res.totalTests - res.passedTests} tests failed.\n\n${res.output}`);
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
      setCode(question.starter_code[language] || "");
    }
  };

  return (
    <div className="flex flex-col h-screen bg-[#0f172a] text-slate-200 overflow-hidden">
      {/* Header */}
      <header className="h-14 border-b border-slate-800 flex items-center justify-between px-6 bg-[#1e293b]/50 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <div className="bg-primary/20 p-2 rounded-lg">
            <Code2 className="h-5 w-5 text-primary" />
          </div>
          <h1 className="font-bold text-lg tracking-tight">Coding Assessment</h1>
          <span className="w-1.5 h-1.5 rounded-full bg-slate-700" />
          <span className="text-slate-400 text-sm font-medium">{question.title}</span>
        </div>

        <div className="flex items-center gap-3">
          <select 
            value={language} 
            onChange={(e) => setLanguage(e.target.value)}
            className="bg-slate-800 border-slate-700 text-slate-200 text-sm rounded-md px-3 py-1.5 focus:ring-1 focus:ring-primary outline-none transition-all"
          >
            <option value="javascript">JavaScript</option>
            <option value="python">Python</option>
            <option value="cpp">C++</option>
            <option value="java">Java</option>
          </select>

          <Button 
            variant="outline" 
            size="sm" 
            onClick={resetCode}
            className="border-slate-700 hover:bg-slate-800 text-slate-300"
          >
            <RotateCcw className="h-4 w-4 mr-2" />
            Reset
          </Button>

          <div className="h-6 w-px bg-slate-800 mx-1" />

          <Button 
            variant="secondary" 
            size="sm" 
            onClick={handleRun}
            disabled={isRunning || isSubmitting}
            className="bg-slate-800 hover:bg-slate-700 text-slate-200"
          >
            <Play className="h-4 w-4 mr-2" />
            Run
          </Button>

          <Button 
            variant="hero" 
            size="sm" 
            onClick={handleSubmit}
            disabled={isRunning || isSubmitting}
          >
            {isSubmitting ? "Submitting..." : "Submit Solution"}
            <Send className="h-4 w-4 ml-2" />
          </Button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 flex overflow-hidden">
        {/* Left Panel: Description */}
        <div className="w-1/3 border-r border-slate-800 flex flex-col bg-[#111827]">
          <div className="flex border-b border-slate-800">
            <button 
              onClick={() => setActiveTab("description")}
              className={`flex-1 py-3 text-xs font-bold uppercase tracking-wider transition-all ${activeTab === "description" ? "bg-slate-800/50 text-primary border-b-2 border-primary" : "text-slate-500 hover:text-slate-300"}`}
            >
              <div className="flex items-center justify-center gap-2">
                <BookOpen className="h-3.5 w-3.5" />
                Problem
              </div>
            </button>
            <button 
              onClick={() => setActiveTab("results")}
              className={`flex-1 py-3 text-xs font-bold uppercase tracking-wider transition-all ${activeTab === "results" ? "bg-slate-800/50 text-accent border-b-2 border-accent" : "text-slate-500 hover:text-slate-300"}`}
            >
              <div className="flex items-center justify-center gap-2">
                <Terminal className="h-3.5 w-3.5" />
                Results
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

                  {/* Add Examples if they exist in description or elsewhere */}
                </motion.div>
              ) : (
                <motion.div 
                  key="res"
                  initial={{ opacity: 0, x: 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 10 }}
                  className="space-y-6"
                >
                  <div className="bg-slate-900 rounded-lg p-4 border border-slate-800 font-mono text-sm overflow-x-auto min-h-[200px]">
                    <div className="flex items-center gap-2 mb-3 border-b border-slate-800 pb-2 text-slate-500">
                      <Terminal className="h-4 w-4" />
                      <span>Console Output</span>
                    </div>
                    <pre className="text-slate-300">{output}</pre>
                  </div>

                  {results && (
                    <div className="space-y-4">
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
                            {results.passedTests === results.totalTests ? "Tests Passed" : "Tests Failed"}
                          </div>
                          <div className="text-xs text-slate-400">
                            Execution time: {results.executionTime}ms
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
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
              theme="vs-dark"
              value={code}
              onChange={(val) => setCode(val || "")}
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
              }}
              onMount={(editor) => {
                editor.focus();
              }}
            />
          </div>
          
          {/* Bottom Bar for Editor Status */}
          <div className="h-8 border-t border-slate-800 flex items-center px-4 bg-[#0f172a] text-[10px] font-medium text-slate-500 uppercase tracking-widest gap-4">
             <div className="flex items-center gap-1.5">
               <div className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
               Live Editor
             </div>
             <div className="flex items-center gap-1.5">
               <Info className="h-3 w-3" />
               Autosave Active
             </div>
          </div>
        </div>
      </main>
    </div>
  );
}
