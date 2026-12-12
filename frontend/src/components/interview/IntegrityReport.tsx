import React, { useEffect, useState } from "react";
import { useAuthorizedVideoUrl } from "@/hooks/useAuthorizedVideoUrl";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { 
  ShieldCheck, 
  ShieldAlert, 
  AlertTriangle, 
  Clock, 
  Calendar, 
  User, 
  CheckCircle2, 
  XCircle, 
  Info,
  Layers,
  Eye,
  VideoOff,
  Video,
  Play,
  Users
} from "lucide-react";
import { getProctoringSession, getProctoringEvents } from "@/lib/api";
import type { ProctoringEventItem, ProctoringSessionSummary } from "@/types/interview";

interface IntegrityReportProps {
  interviewId: string;
  proctoringEnabled?: boolean;
  videoUrl?: string | null;
  onJumpToTimestamp?: (seconds: number) => void;
}

const formatOffsetSeconds = (seconds: number): string => {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
};

export function IntegrityReport({
  interviewId,
  proctoringEnabled,
  videoUrl,
  onJumpToTimestamp,
}: IntegrityReportProps) {
  const [session, setSession] = useState<ProctoringSessionSummary | null>(null);
  const [events, setEvents] = useState<ProctoringEventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { src: authorizedVideoSrc } = useAuthorizedVideoUrl(videoUrl);

  useEffect(() => {
    let isMounted = true;
    async function fetchData() {
      try {
        setLoading(true);
        const sess = await getProctoringSession(interviewId);
        if (isMounted) setSession(sess);

        if (sess?.id) {
          try {
            const evts = await getProctoringEvents(sess.id);
            if (isMounted) setEvents(evts || []);
          } catch (e) {
            console.warn("Failed loading proctoring events:", e);
          }
        }
      } catch (err: any) {
        if (isMounted) {
          setError(err?.message || "No proctoring session recorded");
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    }

    if (interviewId) {
      fetchData();
    }

    return () => {
      isMounted = false;
    };
  }, [interviewId]);

  if (loading) {
    return (
      <Card className="border border-border/40 shadow-xs bg-muted/10">
        <CardContent className="p-4 text-center">
          <p className="text-xs text-muted-foreground flex items-center justify-center gap-1.5 animate-pulse">
            <Info className="w-3.5 h-3.5" />
            Loading integrity report...
          </p>
        </CardContent>
      </Card>
    );
  }

  // Render report if proctoring was enabled, or if a proctoring session exists, or if a video was recorded
  const hasRecording = Boolean(videoUrl);
  if (!proctoringEnabled && !session && !hasRecording) {
    return (
      <Card className="border border-border/40 shadow-xs bg-muted/10">
        <CardContent className="p-4 text-center">
          <p className="text-xs text-muted-foreground flex items-center justify-center gap-1.5">
            <Info className="w-3.5 h-3.5" />
            Proctoring was not configured for this interview.
          </p>
        </CardContent>
      </Card>
    );
  }

  const getEventIcon = (type: string) => {
    switch (type) {
      case "TAB_SWITCH":
        return <Layers className="w-3.5 h-3.5 text-foreground dark:text-primary" />;
      case "FACE_ABSENT":
        return <Eye className="w-3.5 h-3.5 text-rose-500" />;
      case "MULTIPLE_FACES":
        return <Users className="w-3.5 h-3.5 text-amber-500" />;
      case "CAMERA_DISCONNECT":
      case "CAMERA_PERMISSION_REVOKED":
        return <VideoOff className="w-3.5 h-3.5 text-red-600" />;
      default:
        return <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />;
    }
  };

  const getSeverityBadge = (severity: string) => {
    switch (severity?.toUpperCase()) {
      case "CRITICAL":
        return <Badge variant="destructive" className="text-[9px] py-0">CRITICAL</Badge>;
      case "HIGH":
        return <Badge className="bg-rose-500 text-[9px] py-0">HIGH</Badge>;
      case "MEDIUM":
        return <Badge className="bg-amber-500 text-[9px] py-0">MEDIUM</Badge>;
      default:
        return <Badge variant="outline" className="text-[9px] py-0">LOW</Badge>;
    }
  };

  const isTerminated = session?.status === "terminated_violation";

  return (
    <Card className="border border-border/60 shadow-sm bg-card/70 backdrop-blur-sm">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            {isTerminated ? (
              <ShieldAlert className="w-5 h-5 text-rose-500" />
            ) : (
              <ShieldCheck className="w-5 h-5 text-emerald-500" />
            )}
            <div>
              <CardTitle className="text-base font-semibold">Interview Integrity Report</CardTitle>
              <CardDescription className="text-xs">
                Real-time browser telemetry, warnings, and compliance audit trail.
              </CardDescription>
            </div>
          </div>
          <Badge
            variant={isTerminated ? "destructive" : "default"}
            className="text-xs font-mono"
          >
            {isTerminated ? "TERMINATED VIOLATION" : "VERIFIED SESSION"}
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="space-y-5">
        {/* Metric Overview Grid */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="p-3 bg-muted/20 border border-border/40 rounded-xl space-y-1">
            <span className="text-[10px] uppercase font-semibold text-muted-foreground tracking-wider">
              Warning Ratio
            </span>
            <div className="text-lg font-bold font-mono">
              {session?.warning_count ?? 0} / {session?.max_warnings ?? 3}
            </div>
            <p className="text-[10px] text-muted-foreground">Cumulative violations</p>
          </div>

          <div className="p-3 bg-muted/20 border border-border/40 rounded-xl space-y-1">
            <span className="text-[10px] uppercase font-semibold text-muted-foreground tracking-wider">
              Total Incidents
            </span>
            <div className="text-lg font-bold font-mono">{events.length}</div>
            <p className="text-[10px] text-muted-foreground">Logged events</p>
          </div>

          <div className="p-3 bg-muted/20 border border-border/40 rounded-xl space-y-1">
            <span className="text-[10px] uppercase font-semibold text-muted-foreground tracking-wider">
              Proctoring Status
            </span>
            <div className="text-sm font-semibold capitalize text-foreground pt-1">
              {session?.status?.replace("_", " ") ?? "Active"}
            </div>
            <p className="text-[10px] text-muted-foreground">Lifecycle flag</p>
          </div>

          <div className="p-3 bg-muted/20 border border-border/40 rounded-xl space-y-1">
            <span className="text-[10px] uppercase font-semibold text-muted-foreground tracking-wider">
              Candidate
            </span>
            <div className="text-sm font-semibold truncate text-foreground pt-1">
              {session?.candidate_name || "Anonymous Candidate"}
            </div>
            <p className="text-[10px] text-muted-foreground">Monitored subject</p>
          </div>
        </div>

        {/* Termination Reason Alert if Applicable */}
        {isTerminated && (
          <Alert variant="destructive" className="py-2.5">
            <AlertTriangle className="h-4 w-4" />
            <AlertTitle className="text-xs font-semibold">Integrity Termination Triggered</AlertTitle>
            <AlertDescription className="text-xs">
              {session?.termination_reason || "Interview ended automatically due to repeated proctoring violations."}
            </AlertDescription>
          </Alert>
        )}

        {/* Candidate Video Proctoring Recording */}
        {videoUrl && authorizedVideoSrc && (
          <div className="space-y-2 pt-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <Video className="w-3.5 h-3.5 text-foreground dark:text-primary" />
              Proctoring Session Video Recording
            </h4>
            <div className="relative aspect-video max-w-xl mx-auto rounded-xl overflow-hidden bg-black border border-border/60 shadow-md">
              <video
                controls
                playsInline
                className="w-full h-full object-contain"
                src={authorizedVideoSrc}
              />
            </div>
          </div>
        )}

        {/* Audit Trail Timeline */}
        <div className="space-y-2 pt-1">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-foreground dark:text-primary" />
            Chronological Audit Trail
          </h4>

          {events.length === 0 ? (
            <div className="p-4 rounded-lg border border-border/30 bg-muted/10 text-center text-xs text-muted-foreground">
              No integrity infractions or warning events recorded during this session.
            </div>
          ) : (
            <div className="rounded-lg border border-border/40 overflow-hidden divide-y divide-border/30 bg-background/50">
              {events.map((evt, idx) => {
                const offsetSecs = evt.metadata?.video_offset_seconds;
                const snapshot = evt.metadata?.evidence_snapshot;
                return (
                  <div key={evt.id || idx} className="p-3 flex items-start justify-between gap-3 text-xs">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div className="mt-0.5 p-1 rounded bg-muted/40 shrink-0">
                        {getEventIcon(evt.event_type)}
                      </div>
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-foreground">
                            {evt.event_type?.replace(/_/g, " ")}
                          </span>
                          {getSeverityBadge(evt.severity)}
                          {evt.warning_number && (
                            <span className="text-[10px] text-rose-500 font-mono font-medium">
                              (Warning #{evt.warning_number})
                            </span>
                          )}
                          {typeof offsetSecs === "number" && Number.isFinite(offsetSecs) && (
                            <button
                              type="button"
                              onClick={() => onJumpToTimestamp?.(offsetSecs)}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-primary/10 hover:bg-primary/20 text-primary border border-primary/30 text-[10px] font-mono font-semibold transition-colors"
                              title="Jump video playback to this incident"
                            >
                              <Play className="w-2.5 h-2.5 fill-current" />
                              Jump {formatOffsetSeconds(offsetSecs)}
                            </button>
                          )}
                        </div>
                        <p className="text-[11px] text-muted-foreground">
                          {evt.description}
                        </p>
                        {typeof snapshot === "string" && snapshot.startsWith("data:image/") && (
                          <div className="pt-1">
                            <img
                              src={snapshot}
                              alt={`Incident snapshot (${evt.event_type})`}
                              className="h-16 w-28 object-cover rounded border border-border/60"
                            />
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="text-[10px] text-muted-foreground shrink-0 font-mono">
                      {evt.created_at ? new Date(evt.created_at).toLocaleTimeString() : "--:--"}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Recruiter Evaluation Disclaimer */}
        <div className="text-[11px] text-muted-foreground/80 bg-muted/20 p-2.5 rounded-lg border border-border/30 flex items-start gap-2">
          <Info className="w-3.5 h-3.5 mt-0.5 shrink-0 text-muted-foreground" />
          <span>
            Automated proctoring indicators are probabilistic aids intended to highlight potential irregularities. Detections should be reviewed alongside conversation audio, answers, and holistic context before forming final integrity assessments.
          </span>
        </div>
      </CardContent>
    </Card>
  );
}
export default IntegrityReport;