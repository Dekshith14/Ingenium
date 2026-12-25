import { Settings, UserCheck, MessageSquare, Code2, BarChart3, FileText } from "lucide-react";

const steps = [
  { icon: Settings, title: "Configure", desc: "Set role criteria, rounds, and cutoffs" },
  { icon: UserCheck, title: "Invite", desc: "Candidate joins via secure token link" },
  { icon: MessageSquare, title: "Interview", desc: "Adaptive voice & follow-up session" },
  { icon: Code2, title: "Sandbox", desc: "Five-language coding & hidden tests" },
  { icon: BarChart3, title: "Score", desc: "Six-dimension weighted evaluation" },
  { icon: FileText, title: "Compare", desc: "Executive dossier & cohort matrix" },
];

export function FlowSection() {
  return (
    <section className="py-20 border-t border-border/50">
      <div className="container mx-auto px-4 max-w-6xl">
        <div className="max-w-2xl mb-12">
          <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight mb-2 text-foreground">
            End-to-end interview execution
          </h2>
          <p className="text-xs sm:text-sm text-muted-foreground">
            From job description calibration to audited hiring decisions, structured in six stages.
          </p>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
          {steps.map((step, i) => (
            <div
              key={step.title}
              className="rounded-xl border border-border/60 bg-card p-4 flex flex-col justify-between gap-4"
            >
              <div className="flex items-center justify-between">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-secondary border border-border/60 text-muted-foreground">
                  <step.icon className="h-4 w-4" strokeWidth={1.5} />
                </div>
                <span className="text-[11px] font-mono tabular-nums text-muted-foreground">
                  0{i + 1}
                </span>
              </div>
              <div>
                <h3 className="text-sm font-semibold text-foreground mb-1">{step.title}</h3>
                <p className="text-xs text-muted-foreground leading-relaxed">{step.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
