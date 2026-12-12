import React, { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { CheckCircle2, Calendar, Sparkles, Building2, Mail, User, Phone } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { submitDemoRequest } from "@/lib/api";

interface BookDemoModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function BookDemoModal({ open, onOpenChange }: BookDemoModalProps) {
  const { toast } = useToast();
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    fullName: "",
    workEmail: "",
    company: "",
    teamSize: "20-50",
    role: "Engineering Leader / Recruiter",
    notes: "",
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await submitDemoRequest({
        full_name: formData.fullName.trim(),
        work_email: formData.workEmail.trim(),
        company: formData.company.trim(),
        team_size: formData.teamSize,
        notes: formData.notes.trim() || undefined,
      });
      setSubmitted(true);
      toast({
        title: "Demo Request Confirmed",
        description: "An enterprise onboarding specialist will reach out within 2 business hours.",
      });
    } catch (err: any) {
      toast({
        title: "Could not submit request",
        description: err?.message || "Please check your details and try again.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleReset = () => {
    setSubmitted(false);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg p-0 overflow-hidden bg-card border-border/80 shadow-2xl">
        <div className="p-6 sm:p-7 border-b border-border/50 bg-gradient-to-br from-primary/10 via-transparent to-transparent">
          <div className="flex items-center gap-2 mb-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-primary/15 text-primary border border-primary/25">
              <Sparkles className="w-3 h-3" /> Ingenium Interview Intelligence
            </span>
          </div>
          <DialogTitle className="text-xl sm:text-2xl font-bold tracking-tight">
            See Ingenium in Action
          </DialogTitle>
          <DialogDescription className="text-xs sm:text-sm text-muted-foreground mt-1">
            Experience real-time adaptive questioning, automated sandbox evaluation, anti-cheat video verification, and executive dossier exports.
          </DialogDescription>
        </div>

        <div className="p-6 sm:p-7">
          {submitted ? (
            <div className="text-center py-6 space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center mx-auto border border-emerald-500/30">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <div className="space-y-1">
                <h3 className="text-lg font-bold text-foreground">Demo Scheduled Successfully</h3>
                <p className="text-xs sm:text-sm text-muted-foreground max-w-sm mx-auto">
                  We sent a confirmation calendar invite and product whitepaper to <strong className="text-foreground">{formData.workEmail || "your email"}</strong>.
                </p>
              </div>
              <div className="pt-2">
                <Button variant="hero" onClick={handleReset} className="w-full text-xs font-semibold">
                  Back to Platform
                </Button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <Label htmlFor="demo-name" className="text-xs font-medium text-foreground">
                    Full Name <span className="text-destructive">*</span>
                  </Label>
                  <div className="relative">
                    <User className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      id="demo-name"
                      required
                      placeholder="Jane Doe"
                      className="pl-9 text-xs h-9"
                      value={formData.fullName}
                      onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="demo-email" className="text-xs font-medium text-foreground">
                    Work Email <span className="text-destructive">*</span>
                  </Label>
                  <div className="relative">
                    <Mail className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      id="demo-email"
                      type="email"
                      required
                      placeholder="jane@company.com"
                      className="pl-9 text-xs h-9"
                      value={formData.workEmail}
                      onChange={(e) => setFormData({ ...formData, workEmail: e.target.value })}
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <Label htmlFor="demo-company" className="text-xs font-medium text-foreground">
                    Company Name <span className="text-destructive">*</span>
                  </Label>
                  <div className="relative">
                    <Building2 className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      id="demo-company"
                      required
                      placeholder="Stripe, Vercel, Series A..."
                      className="pl-9 text-xs h-9"
                      value={formData.company}
                      onChange={(e) => setFormData({ ...formData, company: e.target.value })}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="demo-team" className="text-xs font-medium text-foreground">
                    Monthly Engineering Hires
                  </Label>
                  <select
                    id="demo-team"
                    value={formData.teamSize}
                    onChange={(e) => setFormData({ ...formData, teamSize: e.target.value })}
                    className="w-full h-9 rounded-md bg-background border border-input px-3 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                  >
                    <option value="1-5">1 – 5 hires / month</option>
                    <option value="5-20">5 – 20 hires / month</option>
                    <option value="20-50">20 – 50 hires / month</option>
                    <option value="50+">50+ hires / month (Enterprise)</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="demo-notes" className="text-xs font-medium text-foreground">
                  Hiring Goals & Evaluation Needs <span className="text-[11px] text-muted-foreground font-normal">(Optional)</span>
                </Label>
                <Textarea
                  id="demo-notes"
                  rows={2}
                  placeholder="e.g., We want to screen senior full-stack candidates, run Python/C++ coding rounds, and catch ChatGPT cheating."
                  className="text-xs resize-none"
                  value={formData.notes}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                />
              </div>

              <div className="pt-2 flex items-center justify-between gap-3">
                <span className="text-[11px] text-muted-foreground">
                  🔒 Zero spam. Strict NDAs for company rubrics.
                </span>
                <Button type="submit" variant="hero" disabled={loading} className="text-xs font-semibold px-5 h-9">
                  {loading ? "Scheduling..." : "Confirm Live Demo →"}
                </Button>
              </div>
            </form>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default BookDemoModal;
