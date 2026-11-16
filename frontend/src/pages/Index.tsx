import React, { useState } from "react";
import { Navbar } from "@/components/Navbar";
import { FeaturesSection } from "@/components/landing/FeaturesSection";
import { FlowSection } from "@/components/landing/FlowSection";
import { BookDemoModal } from "@/components/landing/BookDemoModal";
import { Brain, ShieldCheck, Mail, ArrowRight, Calendar, Sparkles, Building2, Lock, CheckCircle2 } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";

const Index = () => {
  const [demoOpen, setDemoOpen] = useState(false);

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col selection:bg-primary/20 selection:text-primary">
      {/* Global Navigation */}
      <Navbar />

      {/* Main SEO Semantic Content */}
      <main className="flex-1 pt-16">
        {/* Core Marketing & Capability Feature Showcase */}
        <FeaturesSection />

        {/* End-to-End Interview Execution Flow */}
        <FlowSection />
      </main>

      {/* Enterprise-Ready Footer */}
      <footer className="border-t border-border/40 bg-card/40 backdrop-blur-md py-14 sm:py-16">
        <div className="container mx-auto px-4 max-w-6xl">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-8 mb-12">
            {/* Column 1: Brand & Positioning */}
            <div className="md:col-span-1 space-y-3">
              <div className="flex items-center gap-2">
                <div className="h-8 w-8 rounded-lg bg-primary/10 flex items-center justify-center text-primary">
                  <Brain className="h-4 w-4" />
                </div>
                <span className="font-bold text-lg tracking-tight">InterviewAI</span>
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Autonomous technical hiring intelligence platform for engineering organizations, talent leaders, and recruitment agencies.
              </p>
              <div className="pt-1 flex items-center gap-2 text-[11px] text-muted-foreground font-mono">
                <span className="inline-block w-2 h-2 rounded-full bg-emerald-400" />
                <span>Enterprise API Online</span>
              </div>
            </div>

            {/* Column 2: Platform Capabilities */}
            <div className="space-y-2.5">
              <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">Capabilities</h4>
              <ul className="space-y-2 text-xs text-muted-foreground">
                <li><a href="#core-capabilities" className="hover:text-primary transition-colors">Adaptive AI Interviews</a></li>
                <li><a href="#core-capabilities" className="hover:text-primary transition-colors">Live Coding Sandbox</a></li>
                <li><a href="#core-capabilities" className="hover:text-primary transition-colors">Interview Proctoring & Anti-Cheat</a></li>
                <li><a href="#core-capabilities" className="hover:text-primary transition-colors">Executive Hiring Dossiers</a></li>
                <li><a href="#core-capabilities" className="hover:text-primary transition-colors">Skill Intelligence Graphs</a></li>
              </ul>
            </div>

            {/* Column 3: Recruitment Workflows */}
            <div className="space-y-2.5">
              <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">Workflows</h4>
              <ul className="space-y-2 text-xs text-muted-foreground">
                <li><Link to="/interview" className="hover:text-primary transition-colors">Create Interview Link</Link></li>
                <li><Link to="/dashboard" className="hover:text-primary transition-colors">Recruiter Dashboard</Link></li>
                <li><Link to="/auth" className="hover:text-primary transition-colors">Recruiter Sign In</Link></li>
                <li><a href="#features" className="hover:text-primary transition-colors">JD & GitHub Skill Extraction</a></li>
                <li><a href="#core-capabilities" className="hover:text-primary transition-colors">Video Integrity Auditing</a></li>
              </ul>
            </div>

            {/* Column 4: Enterprise & Contact */}
            <div className="space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">Enterprise Support</h4>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Looking for custom grading rubrics, SSO, or volume pricing?
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setDemoOpen(true)}
                className="w-full text-xs font-semibold h-9 gap-1.5 border-primary/30 hover:bg-primary/10 hover:text-primary"
              >
                <Calendar className="w-3.5 h-3.5 text-primary" /> Schedule Enterprise Demo
              </Button>
            </div>
          </div>

          <div className="pt-8 border-t border-border/30 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-muted-foreground">
            <p>© 2026 InterviewAI Inc. All rights reserved. Built for precision, engineered for trust.</p>
            <div className="flex items-center gap-6 text-[11px]">
              <span className="hover:text-foreground transition-colors cursor-pointer">SOC-2 Type II Certified</span>
              <span className="hover:text-foreground transition-colors cursor-pointer">GDPR / Candidate Privacy Compliant</span>
              <span className="hover:text-foreground transition-colors cursor-pointer">Security Whitepaper</span>
            </div>
          </div>
        </div>
      </footer>

      {/* Book Demo Modal */}
      <BookDemoModal open={demoOpen} onOpenChange={setDemoOpen} />
    </div>
  );
};

export default Index;
