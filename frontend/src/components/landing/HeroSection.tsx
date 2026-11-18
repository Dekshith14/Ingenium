import { Button } from "@/components/ui/button";
import { ArrowRight, Sparkles, LogIn, LogOut } from "lucide-react";
import { motion } from "framer-motion";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";

export function HeroSection() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();

  const handleSignOut = async () => {
    await signOut();
    navigate("/");
  };
  return (
    <section className="relative min-h-[85vh] flex items-center justify-center overflow-hidden border-b border-border/30">
      <div className="container relative z-10 mx-auto px-4 pt-24 pb-16 text-center max-w-5xl">
        <motion.div
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="inline-flex items-center gap-2 rounded-md border border-border/60 bg-secondary/40 px-3.5 py-1 text-xs font-medium text-muted-foreground mb-6"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-primary" />
          Autonomous Technical Hiring Intelligence
        </motion.div>

        <motion.h1
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.08 }}
          className="text-4xl sm:text-5xl md:text-6xl font-bold tracking-tight leading-[1.15] mb-6 text-foreground"
        >
          Calibrated Technical Interviews.
          <br />
          <span className="text-primary">Defensible Hiring Decisions.</span>
        </motion.h1>

        <motion.p
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.16 }}
          className="mx-auto max-w-2xl text-base sm:text-lg text-muted-foreground mb-10 leading-relaxed font-normal"
        >
          Conduct adaptive technical interviews with context-aware dialogue, sandboxed Monaco code execution, and tamper-proof proctoring audit trails.
        </motion.p>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.24 }}
          className="flex flex-col sm:flex-row gap-3.5 justify-center items-center"
        >
          <Link to="/interview">
            <Button variant="default" size="lg" className="h-11 px-7 text-sm font-semibold gap-2 shadow-xs rounded-lg">
              Start Screening
              <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>

          {user ? (
            <div className="flex gap-3 w-full sm:w-auto">
              <Link to="/dashboard" className="flex-1 sm:flex-none">
                <Button variant="outline" size="lg" className="h-11 px-6 text-sm font-medium border-border/70 hover:bg-secondary rounded-lg">
                  Recruiter Console
                </Button>
              </Link>
              <Button
                variant="ghost"
                size="lg"
                onClick={handleSignOut}
                className="h-11 px-5 text-sm font-medium text-muted-foreground hover:text-destructive rounded-lg"
              >
                <LogOut className="mr-1.5 h-4 w-4" /> Sign Out
              </Button>
            </div>
          ) : (
            <div className="flex gap-3 w-full sm:w-auto">
              <Link to="/auth" className="flex-1 sm:flex-none">
                <Button variant="outline" size="lg" className="h-11 px-6 text-sm font-medium border-border/70 hover:bg-secondary rounded-lg">
                  <LogIn className="mr-2 h-4 w-4 text-muted-foreground" /> Recruiter Sign In
                </Button>
              </Link>
            </div>
          )}
        </motion.div>

        {/* Structured Benchmarks / Trust Metrics */}
        <motion.div
          initial={{ opacity: 0, y: 25 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.35 }}
          className="mt-16 pt-8 border-t border-border/30 grid grid-cols-2 md:grid-cols-4 gap-6 max-w-3xl mx-auto"
        >
          {[
            { value: "< 24h", label: "Screening Turnaround" },
            { value: "1-Probe", label: "Adaptive Depth Max" },
            { value: "100%", label: "Sandboxed Execution" },
            { value: "Zero-Trust", label: "Integrity Audit" },
          ].map((stat) => (
            <div key={stat.label} className="text-center">
              <div className="text-xl sm:text-2xl font-bold font-mono tracking-tight text-foreground tabular-nums">
                {stat.value}
              </div>
              <div className="text-xs text-muted-foreground mt-1 font-medium">{stat.label}</div>
            </div>
          ))}
        </motion.div>
      </div>
    </section>
  );
}
