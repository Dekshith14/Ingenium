import React, { useState } from "react";
import { Navbar } from "@/components/Navbar";
import { BrandLogo } from "@/components/BrandLogo";
import { BRANDING } from "@/config/branding";
import { FeaturesSection } from "@/components/landing/FeaturesSection";
import { FlowSection } from "@/components/landing/FlowSection";
import { BookDemoModal } from "@/components/landing/BookDemoModal";
import { Calendar } from "lucide-react";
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
      <footer className="border-t border-border/50 bg-card/60 py-14 sm:py-16">
        <div className="container mx-auto px-4 max-w-6xl">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-8 mb-12">
            {/* Column 1: Brand & Positioning */}
            <div className="md:col-span-1 space-y-3">
              <BrandLogo size="md" showTagline />
              <p className="text-xs text-muted-foreground leading-relaxed">
                {BRANDING.supportingDescription}
              </p>
              <div className="pt-1 flex items-center gap-2 text-[11px] text-muted-foreground">
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-400" />
                <span>Platform operational</span>
              </div>
            </div>

            {/* Column 2: Platform Capabilities */}
            <div className="space-y-2.5">
              <h4 className="text-xs font-semibold text-foreground">Capabilities</h4>
              <ul className="space-y-2 text-xs text-muted-foreground">
                <li><a href="#core-capabilities" className="hover:text-foreground transition-colors">Adaptive AI Interviews</a></li>
                <li><a href="#core-capabilities" className="hover:text-foreground transition-colors">Live Coding Sandbox</a></li>
                <li><a href="#core-capabilities" className="hover:text-foreground transition-colors">Interview Proctoring & Anti-Cheat</a></li>
                <li><a href="#core-capabilities" className="hover:text-foreground transition-colors">Executive Hiring Dossiers</a></li>
                <li><a href="#core-capabilities" className="hover:text-foreground transition-colors">Skill Intelligence Graphs</a></li>
              </ul>
            </div>

            {/* Column 3: Recruitment Workflows */}
            <div className="space-y-2.5">
              <h4 className="text-xs font-semibold text-foreground">Workflows</h4>
              <ul className="space-y-2 text-xs text-muted-foreground">
                <li><Link to="/interview" className="hover:text-foreground transition-colors">Create Interview Link</Link></li>
                <li><Link to="/dashboard" className="hover:text-foreground transition-colors">Recruiter Dashboard</Link></li>
                <li><Link to="/auth" className="hover:text-foreground transition-colors">Recruiter Sign In</Link></li>
                <li><a href="#features" className="hover:text-foreground transition-colors">JD & GitHub Skill Extraction</a></li>
                <li><a href="#core-capabilities" className="hover:text-foreground transition-colors">Video Integrity Auditing</a></li>
              </ul>
            </div>

            {/* Column 4: Enterprise & Contact */}
            <div className="space-y-3">
              <h4 className="text-xs font-semibold text-foreground">Enterprise support</h4>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Custom grading rubrics, SSO, or volume hiring workflows.
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setDemoOpen(true)}
                className="w-full text-xs font-medium h-9 gap-1.5 border-border hover:bg-muted/60 hover:text-foreground"
              >
                <Calendar className="w-3.5 h-3.5" strokeWidth={1.5} /> Book a demo
              </Button>
            </div>
          </div>

          <div className="pt-8 border-t border-border/40 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-muted-foreground">
            <p>© 2026 {BRANDING.productName}. {BRANDING.tagline}</p>
            <div className="flex items-center gap-6 text-[11px]">
              <span className="hover:text-foreground transition-colors cursor-pointer">Candidate Privacy</span>
              <span className="hover:text-foreground transition-colors cursor-pointer">Proctoring Integrity</span>
              <span className="hover:text-foreground transition-colors cursor-pointer">Security Overview</span>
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
