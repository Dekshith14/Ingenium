import re
import json
import ast
from typing import Any, Optional, Tuple, Dict, List

class CodingEvaluator:
    """
    Generic evaluation engine for coding assessments.
    Supports dynamic function detection, robust input parsing, 
    and return value capturing.
    """

    @staticmethod
    def wrap_code(code: str, language: str) -> str:
        """
        Wraps user-submitted code with a language-specific test harness.
        The harness reads from stdin, parses input, calls the solution, 
        and captures/prints the return value.
        """
        if language == "python":
            return CodingEvaluator._python_harness(code)
        elif language in ("javascript", "typescript"):
            return CodingEvaluator._javascript_harness(code, language)
        elif language == "java":
            return CodingEvaluator._java_harness(code)
        elif language == "cpp":
            return CodingEvaluator._cpp_harness(code)
        else:
            return code

    @staticmethod
    def _java_harness(user_code: str) -> str:
        # Standardize: User class is Solution, method is solution
        return f"""
import java.util.*;
import java.util.stream.*;
import java.lang.reflect.*;

{user_code}

public class Main {{
    public static void main(String[] args) {{
        try {{
            Scanner sc = new Scanner(System.in);
            if (!sc.hasNextLine()) return;
            String rawInput = sc.useDelimiter("\\\\A").next().trim();

            Solution sol = new Solution();
            
            Method method = Arrays.stream(Solution.class.getMethods())
                .filter(m -> m.getName().equals("solution"))
                .findFirst()
                .orElse(null);
                
            if (method == null) {{
                System.err.println("Error: 'solution' method not found in class Solution");
                System.exit(1);
            }}

            Class<?>[] pTypes = method.getParameterTypes();
            Object arg = null;
            if (pTypes.length > 0) {{
                Class<?> pt = pTypes[0];
                if (pt == int[].class) {{
                    String content = rawInput.replace("[", "").replace("]", "").trim();
                    if (content.isEmpty()) {{
                        arg = new int[0];
                    }} else {{
                        arg = Arrays.stream(content.split(","))
                                    .map(String::trim)
                                    .mapToInt(Integer::parseInt)
                                    .toArray();
                    }}
                }} else if (pt == String[].class) {{
                    String content = rawInput.replace("[", "").replace("]", "").trim();
                    if (content.isEmpty()) {{
                        arg = new String[0];
                    }} else {{
                        arg = Arrays.stream(content.split(","))
                                    .map(String::trim)
                                    .toArray(String[]::new);
                    }}
                }} else if (pt == int.class || pt == Integer.class) {{
                    arg = Integer.parseInt(rawInput);
                }} else {{
                    arg = rawInput;
                }}
            }}

            Object result = (pTypes.length > 0) ? method.invoke(sol, arg) : method.invoke(sol);

            // Print the result in a standard format
            if (result == null) {{
                System.out.println("null");
            }} else if (result instanceof int[]) {{
                System.out.println(Arrays.toString((int[])result).replace(" ", ""));
            }} else if (result instanceof String[]) {{
                System.out.println(Arrays.toString((String[])result).replace(" ", ""));
            }} else if (result instanceof List) {{
                // Standardize: format list as [item,item] no spaces
                String s = ((List<?>)result).toString();
                System.out.println(s.replaceAll("\\\\s+", ""));
            }} else {{
                System.out.println(result.toString());
            }}
        }} catch (Exception e) {{
            System.err.println("Runtime Error: " + e.getMessage());
            e.printStackTrace();
            System.exit(1);
        }}
    }}
}}
"""

    @staticmethod
    def _cpp_harness(user_code: str) -> str:
        return f"""
#include <iostream>
#include <vector>
#include <string>
#include <sstream>
#include <algorithm>
#include <type_traits>

using namespace std;

{user_code}

// Result printers
template<typename T>
void _print_result(const T& val) {{ cout << val << endl; }}

template<typename T>
void _print_result(const vector<T>& val) {{
    cout << "[";
    for (size_t i = 0; i < val.size(); ++i) {{
        cout << val[i] << (i == val.size() - 1 ? "" : ",");
    }}
    cout << "]" << endl;
}}

// Basic int array parser
vector<int> _parse_int_vec(string s) {{
    vector<int> res;
    if (s.empty()) return res;
    // Remove brackets
    s.erase(remove(s.begin(), s.end(), '['), s.end());
    s.erase(remove(s.begin(), s.end(), ']'), s.end());
    replace(s.begin(), s.end(), ',', ' ');
    stringstream ss(s);
    int temp;
    while (ss >> temp) res.push_back(temp);
    return res;
}}

int main() {{
    string rawInput;
    string line;
    while(getline(cin, line)) rawInput += line;
    
    if (rawInput.empty()) return 0;

    try {{
        Solution sol;
        auto dispatch = [&](auto& s) {{
            if constexpr (is_invocable_v<decltype(&std::remove_reference_t<decltype(s)>::solution), std::remove_reference_t<decltype(s)>, vector<int>&>) {{
                auto input = _parse_int_vec(rawInput);
                _print_result(s.solution(input));
            }}
            else if constexpr (is_invocable_v<decltype(&std::remove_reference_t<decltype(s)>::solution), std::remove_reference_t<decltype(s)>, vector<int>>) {{
                auto input = _parse_int_vec(rawInput);
                _print_result(s.solution(input));
            }}
            else if constexpr (is_invocable_v<decltype(&std::remove_reference_t<decltype(s)>::solution), std::remove_reference_t<decltype(s)>, string&>) {{
                _print_result(s.solution(rawInput));
            }}
            else if constexpr (is_invocable_v<decltype(&std::remove_reference_t<decltype(s)>::solution), std::remove_reference_t<decltype(s)>, string>) {{
                _print_result(s.solution(rawInput));
            }}
            else if constexpr (is_invocable_v<decltype(&std::remove_reference_t<decltype(s)>::solution), std::remove_reference_t<decltype(s)>, int>) {{
                _print_result(s.solution(stoi(rawInput)));
            }}
            else {{
                cerr << "Error: Unsupported signature" << endl;
                exit(1);
            }}
        }};
        dispatch(sol);
    }} catch (...) {{
        cerr << "Runtime Error" << endl;
        return 1;
    }}
    return 0;
}}
"""


    @staticmethod
    def _python_harness(user_code: str) -> str:
        # Try to determine the intended entrypoint name deterministically (source order).
        # This is best-effort only; runtime fallback still exists in the harness.
        entry_kind = "unknown"
        entry_name: Optional[str] = None
        try:
            tree = ast.parse(user_code)
            solution_cls = None
            for node in tree.body:
                if isinstance(node, ast.ClassDef) and node.name == "Solution":
                    solution_cls = node
                    break
            if solution_cls:
                for n in solution_cls.body:
                    if isinstance(n, ast.FunctionDef) and not n.name.startswith("_"):
                        entry_kind = "solution_method"
                        entry_name = n.name
                        break
            else:
                for node in tree.body:
                    if isinstance(node, ast.FunctionDef) and not node.name.startswith("_"):
                        entry_kind = "function"
                        entry_name = node.name
                        break
        except Exception:
            entry_kind = "unknown"
            entry_name = None

        return f"""
import sys
import json
import ast
import inspect
import traceback

# --- User Code Start ---
{user_code}
# --- User Code End ---

def _run_test():
    try:
        # Read raw input from stdin
        raw_input = sys.stdin.read().strip()
        if not raw_input:
            return

        # 1. Robust Input Parsing
        parsed_input = None
        try:
            # Attempt JSON first (standard for our system)
            parsed_input = json.loads(raw_input)
        except:
            try:
                # Fallback to ast literal eval for Python-style structures
                parsed_input = ast.literal_eval(raw_input)
            except:
                # Last resort: raw string
                parsed_input = raw_input

        # 2. Dynamic Function/Class Detection
        target = None
        instance = None
        detected_kind = None
        detected_name = None
        
        # Priority 1: Check for 'Solution' class
        if 'Solution' in globals():
            cls = globals()['Solution']
            if inspect.isclass(cls):
                instance = cls()
                # Prefer the first method in SOURCE ORDER if possible
                preferred = {json.dumps(entry_name)} if {json.dumps(entry_name)} else None
                if preferred and hasattr(instance, preferred):
                    cand = getattr(instance, preferred)
                    if callable(cand):
                        target = cand
                        detected_kind = "solution_method"
                        detected_name = preferred
                if not target:
                    # Fallback: find first public bound method (doesn't start with _)
                    methods = [m for m in dir(instance) if callable(getattr(instance, m)) and not m.startswith('_')]
                    if methods:
                        target = getattr(instance, methods[0])
                        detected_kind = "solution_method"
                        detected_name = methods[0]
        
        # Priority 2: Look for global functions defined in the script
        if not target:
            import types
            # Find functions defined in __main__ module
            funcs = [f for f in globals().values() if isinstance(f, types.FunctionType) and f.__module__ == '__main__']
            if funcs:
                # Prefer functions that aren't the harness ones
                user_funcs = [f for f in funcs if f.__name__ != '_run_test']
                if user_funcs:
                    target = user_funcs[0]
                    detected_kind = "function"
                    detected_name = getattr(target, "__name__", None)

        if not target:
            print("Error: No callable function or 'Solution' class found. Please define your solution.")
            return

        # 3. Argument Handling
        # Inspect target to see how many parameters it expects (excluding 'self')
        try:
            sig = inspect.signature(target)
            params = [p for name, p in sig.parameters.items() if name != 'self' and p.kind != inspect.Parameter.VAR_KEYWORD and p.kind != inspect.Parameter.VAR_POSITIONAL]
            num_params = len(params)
        except:
            # Fallback if signature inspection fails
            num_params = 1

        # 4. Execution with Multiple Input Arg Support
        # - If input is a tuple: always unpack
        # - If input is list/tuple and matches param count (>1): unpack
        # - Otherwise: pass as single argument
        if isinstance(parsed_input, tuple):
            result = target(*parsed_input)
        elif isinstance(parsed_input, (list, tuple)) and len(parsed_input) == num_params and num_params > 1:
            result = target(*parsed_input)
        else:
            result = target(parsed_input)

        # 5. Capture Return Value
        if result is None:
            # In Python, returning None is valid, but we print 'null' for the evaluator
            print("null")
        elif isinstance(result, (list, dict, bool, int, float)):
            print(json.dumps(result))
        else:
            print(str(result))

    except Exception as e:
        # 6. Exception Handling
        print(f"Runtime Error: {{str(e)}}")
        # Optional: uncomment for deep debugging if needed
        # traceback.print_exc()

if __name__ == "__main__":
    _run_test()
"""

    @staticmethod
    def _javascript_harness(user_code: str, language: str) -> str:
        return f"""
// --- User Code Start ---
{user_code}
// --- User Code End ---

const fs = require('fs');

function _runTest() {{
    try {{
        // Read from stdin
        const rawInput = fs.readFileSync(0, 'utf8').trim();
        if (!rawInput) return;

        // 1. Parse Input
        let parsedInput;
        try {{
            parsedInput = JSON.parse(rawInput);
        }} catch (e) {{
            parsedInput = rawInput;
        }}

        // 2. Detect Solution - Priority 1: solution() global function
        let target;
        let instance;

        if (typeof solution === 'function') {{
            target = solution;
        }} else if (typeof Solution !== 'undefined') {{
            instance = new Solution();
            // Get all methods on prototype excluding constructor
            const methods = Object.getOwnPropertyNames(Solution.prototype).filter(m => m !== 'constructor');
            if (methods.length > 0) {{
                target = instance[methods[0]].bind(instance);
            }}
        }}

        if (!target) {{
            // Look for any function if 'solution' is not found
            // This is a bit risky but helps for loosely formatted code
            const globalKeys = Object.keys(global);
            for (const key of globalKeys) {{
                if (typeof global[key] === 'function' && key !== '_runTest' && !key.startsWith('_')) {{
                    target = global[key];
                    break;
                }}
            }}
        }}

        if (!target) {{
             console.log("Error: No callable function found. Please name your function 'solution' or use class 'Solution'.");
             return;
        }}

        // 3. Execution & Capture
        let result;
        if (Array.isArray(parsedInput) && target.length === parsedInput.length && target.length > 1) {{
            result = target(...parsedInput);
        }} else {{
            result = target(parsedInput);
        }}

        // 4. Output
        if (result === undefined || result === null) {{
            console.log("null");
        }} else if (typeof result === 'object') {{
            console.log(JSON.stringify(result));
        }} else {{
            console.log(result.toString());
        }}

    }} catch (e) {{
        console.log("Runtime Error: " + e.message);
    }}
}}

_runTest();
"""

    @staticmethod
    def evaluate_result(actual: str, expected: str) -> bool:
        """
        Robust comparison of actual and expected outputs.
        Supports string, numeric, and boolean normalization.
        """
        a = actual.strip()
        e = expected.strip()

        # Never treat empty actual output as a pass (unless expected is also empty)
        if a == "":
            return e == ""

        # Exact match
        if a == e:
            return True

        # Case-insensitive comparison
        if a.lower() == e.lower():
            return True

        # Numeric comparison
        try:
            # Handle float comparison (with small epsilon if needed, but here simple float is fine)
            if float(a) == float(e):
                return True
        except:
            pass

        # Structured comparison: try JSON then Python literal eval
        def _parse(s: str) -> Tuple[bool, Any]:
            try:
                return True, json.loads(s)
            except Exception:
                pass
            try:
                return True, ast.literal_eval(s)
            except Exception:
                return False, s

        ok_a, pa = _parse(a)
        ok_e, pe = _parse(e)
        if ok_a and ok_e:
            try:
                if pa == pe:
                    return True
            except Exception:
                pass

        # Stringified list/structure comparison (normalize spaces)
        # e.g. "[1, 2, 3]" vs "[1,2,3]"
        a_norm = re.sub(r'\\s+', '', a)
        e_norm = re.sub(r'\\s+', '', e)
        if a_norm == e_norm:
            return True

        return False

    @staticmethod
    def analyze_complexity(code: str, language: str = "python") -> Dict[str, Any]:
        """
        Analyzes algorithmic time and space complexity of user-submitted code.
        Supports Python via AST traversal, and JS/C++/Java via AST-emulated lexical parsing.
        Detects loop nesting depth, sorting/recursion indicators, and flags suboptimal Big-O.
        """
        result = {
            "time_complexity": "O(1)",
            "space_complexity": "O(1)",
            "max_loop_depth": 0,
            "has_recursion": False,
            "uses_sorting": False,
            "is_suboptimal": False,
            "penalty_percentage": 0,
            "complexity_notes": "Constant time execution.",
        }

        if not code or not code.strip():
            return result

        clean_code = code.strip()

        # Check for built-in or library sorting
        sort_patterns = [
            r"\.sort\(", r"sorted\(", r"Arrays\.sort\(", r"Collections\.sort\(",
            r"std::sort\(", r"sort\([^\)]*\)"
        ]
        if any(re.search(pat, clean_code) for pat in sort_patterns):
            result["uses_sorting"] = True

        if language.lower() == "python":
            try:
                parsed = ast.parse(clean_code)
                func_names = set()
                recursive_calls = False

                for node in ast.walk(parsed):
                    if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
                        func_names.add(node.name)

                class LoopDepthVisitor(ast.NodeVisitor):
                    def __init__(self):
                        self.max_depth = 0
                        self.current_depth = 0

                    def visit_For(self, node):
                        self.current_depth += 1
                        if self.current_depth > self.max_depth:
                            self.max_depth = self.current_depth
                        self.generic_visit(node)
                        self.current_depth -= 1

                    def visit_While(self, node):
                        self.current_depth += 1
                        if self.current_depth > self.max_depth:
                            self.max_depth = self.current_depth
                        self.generic_visit(node)
                        self.current_depth -= 1

                    def visit_Call(self, node):
                        nonlocal recursive_calls
                        if isinstance(node.func, ast.Name) and node.func.id in func_names:
                            recursive_calls = True
                        self.generic_visit(node)

                visitor = LoopDepthVisitor()
                visitor.visit(parsed)

                result["max_loop_depth"] = visitor.max_depth
                result["has_recursion"] = recursive_calls
            except Exception:
                # If AST parse fails (syntax snippet), fallback to regex analysis
                result["max_loop_depth"] = CodingEvaluator._regex_max_loop_depth(clean_code)
        else:
            result["max_loop_depth"] = CodingEvaluator._regex_max_loop_depth(clean_code)
            # Detect basic recursion by checking if a function calls itself
            func_match = re.search(r'(?:def|function|public\s+[a-zA-Z0-9_<>]+\s+|void\s+|int\s+)([a-zA-Z_][a-zA-Z0-9_]*)\s*\(', clean_code)
            if func_match:
                fname = func_match.group(1)
                if len(re.findall(r'\b' + re.escape(fname) + r'\b', clean_code)) > 1:
                    result["has_recursion"] = True

        # Deduce Big-O class
        depth = result["max_loop_depth"]
        if depth >= 3:
            result["time_complexity"] = "O(N^3+)"
            result["is_suboptimal"] = True
            result["penalty_percentage"] = 35
            result["complexity_notes"] = f"Detected nested loops with depth {depth}. High algorithmic complexity (O(N^3+))."
        elif depth == 2:
            result["time_complexity"] = "O(N^2)"
            result["is_suboptimal"] = True
            result["penalty_percentage"] = 20
            result["complexity_notes"] = "Detected nested loops (depth 2). Solution is O(N^2). May fail large scale constraints."
        elif depth == 1:
            if result["uses_sorting"]:
                result["time_complexity"] = "O(N log N)"
                result["penalty_percentage"] = 0
                result["complexity_notes"] = "Linearithmic time O(N log N) using sorting and single-pass iteration."
            else:
                result["time_complexity"] = "O(N)"
                result["penalty_percentage"] = 0
                result["complexity_notes"] = "Linear time O(N) single-pass iteration. Optimal or near-optimal."
        elif result["has_recursion"]:
            result["time_complexity"] = "O(2^N) or O(N log N)"
            result["complexity_notes"] = "Recursive approach detected. Ensure memoization/DP is used to avoid exponential branching."
        elif result["uses_sorting"]:
            result["time_complexity"] = "O(N log N)"
            result["complexity_notes"] = "O(N log N) dominated by sorting."
        else:
            result["time_complexity"] = "O(1)"
            result["complexity_notes"] = "Constant time O(1) direct operation."

        # Estimate space complexity
        space_indicators = [r"\[\s*\]", r"new\s+Array", r"new\s+vector", r"new\s+ArrayList", r"dict\(", r"set\(", r"\{\s*\}", r"malloc\("]
        if any(re.search(pat, clean_code) for pat in space_indicators) or depth >= 1:
            result["space_complexity"] = "O(N)"
        else:
            result["space_complexity"] = "O(1)"

        return result

    @staticmethod
    def _regex_max_loop_depth(code: str) -> int:
        """Heuristic for nested loop depth across C++, Java, JS, or unparseable Python."""
        lines = code.splitlines()
        max_depth = 0
        current_depth = 0
        loop_keywords = re.compile(r'\b(for|while)\b\s*(\(|:)')

        for line in lines:
            stripped = line.strip()
            # Ignore commented lines
            if stripped.startswith("//") or stripped.startswith("#"):
                continue

            if loop_keywords.search(stripped):
                current_depth += 1
                if current_depth > max_depth:
                    max_depth = current_depth

            # Heuristic for scope closing
            if "}" in stripped and current_depth > 0:
                current_depth -= 1

        return max_depth
