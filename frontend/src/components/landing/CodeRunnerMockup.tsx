import React, { useState } from "react";
import { 
  Play, 
  CheckCircle2, 
  Terminal, 
  Cpu, 
  Code2, 
  RotateCcw,
  Sparkles,
  Zap,
  Check
} from "lucide-react";

export function CodeRunnerMockup() {
  const [selectedLang, setSelectedLang] = useState<"python" | "cpp" | "typescript">("python");
  const [isRunning, setIsRunning] = useState(false);
  const [testRunCount, setTestRunCount] = useState(1);

  const codeSnippets = {
    python: `def max_sliding_window(nums: list[int], k: int) -> list[int]:
    # Monotonic deque maintaining decreasing candidate indices
    deq = collections.deque()
    res = []
    for i, n in enumerate(nums):
        while deq and nums[deq[-1]] < n:
            deq.pop()
        deq.append(i)
        if deq[0] == i - k:
            deq.popleft()
        if i >= k - 1:
            res.append(nums[deq[0]])
    return res`,
    cpp: `vector<int> maxSlidingWindow(vector<int>& nums, int k) {
    deque<int> dq;
    vector<int> result;
    for (int i = 0; i < nums.size(); i++) {
        while (!dq.empty() && nums[dq.back()] < nums[i])
            dq.pop_back();
        dq.push_back(i);
        if (dq.front() == i - k) dq.pop_front();
        if (i >= k - 1) result.push_back(nums[dq.front()]);
    }
    return result;
}`,
    typescript: `function maxSlidingWindow(nums: number[], k: number): number[] {
    const deque: number[] = [];
    const res: number[] = [];
    for (let i = 0; i < nums.length; i++) {
        while (deque.length && nums[deque[deque.length - 1]] < nums[i]) {
            deque.pop();
        }
        deque.push(i);
        if (deque[0] === i - k) deque.shift();
        if (i >= k - 1) res.push(nums[deque[0]]);
    }
    return res;
}`
  };

  const runCode = () => {
    setIsRunning(true);
    setTimeout(() => {
      setIsRunning(false);
      setTestRunCount(prev => prev + 1);
    }, 450);
  };

  return (
    <div className="h-full flex flex-col justify-between font-mono text-[10px] sm:text-[11px] text-slate-200 select-none">
      {/* Top Editor Bar */}
      <div className="flex items-center justify-between border-b border-slate-800 pb-2">
        <div className="flex items-center gap-2">
          <Code2 className="w-3.5 h-3.5 text-primary" />
          <span className="font-bold text-slate-200">sliding_window_max.{selectedLang === "python" ? "py" : selectedLang === "cpp" ? "cpp" : "ts"}</span>
        </div>

        <div className="flex items-center gap-1.5">
          {(["python", "cpp", "typescript"] as const).map((lang) => (
            <button
              key={lang}
              onClick={() => setSelectedLang(lang)}
              className={`px-2 py-0.5 rounded text-[9px] font-bold uppercase transition-colors ${
                selectedLang === lang
                  ? "bg-primary text-primary-foreground"
                  : "bg-slate-800 text-slate-400 hover:text-slate-200"
              }`}
            >
              {lang === "cpp" ? "C++" : lang === "typescript" ? "TS" : "Python"}
            </button>
          ))}
        </div>
      </div>

      {/* Code Text Body */}
      <div className="my-auto py-2 bg-slate-950/80 rounded-lg p-2.5 border border-slate-800/80 overflow-x-auto text-slate-300 font-mono text-[9.5px] leading-relaxed max-h-36">
        <pre className="whitespace-pre">{codeSnippets[selectedLang]}</pre>
      </div>

      {/* Test Execution Bottom Banner */}
      <div className="space-y-1.5 pt-1 border-t border-slate-800">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 text-emerald-400 font-bold text-[10px]">
              <CheckCircle2 className="w-3 h-3" /> 12 / 12 Benchmark Tests Passed
            </span>
            <span className="text-[9px] text-slate-400">Time: 34ms</span>
          </div>

          <button
            onClick={runCode}
            disabled={isRunning}
            className="flex items-center gap-1 px-2.5 py-1 rounded bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-[9px] uppercase transition-all shadow-sm active:scale-95 cursor-pointer"
          >
            {isRunning ? (
              <>Running Test Cases...</>
            ) : (
              <>
                <Play className="w-2.5 h-2.5 fill-current" /> Run Tests
              </>
            )}
          </button>
        </div>

        <div className="flex items-center justify-between text-[9px] text-slate-400 pt-0.5">
          <span>O(N) Optimal Monotonic Time Complexity</span>
          <span className="text-emerald-400 font-mono">Hidden Unit Suites: Verified</span>
        </div>
      </div>
    </div>
  );
}

export default CodeRunnerMockup;
