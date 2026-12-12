import React, { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { 
  ShieldAlert, 
  ShieldCheck, 
  AlertTriangle, 
  ChevronDown, 
  ChevronUp, 
  Video, 
  VideoOff, 
  Eye, 
  Users,
  Maximize2
} from "lucide-react";

interface ProctoringOverlayProps {
  warningCount: number;
  maxWarnings: number;
  cameraReady: boolean;
  faceCount: number;
  isEnabled: boolean;
  videoRef: React.RefObject<HTMLVideoElement>;
  lastWarning?: {
    eventType: string;
    description: string;
    warningNumber: number;
  } | null;
}

export function ProctoringOverlay({
  warningCount,
  maxWarnings,
  cameraReady,
  faceCount,
  isEnabled,
  videoRef,
  lastWarning,
}: ProctoringOverlayProps) {
  const [minimized, setMinimized] = useState(false);

  if (!isEnabled) return null;

  return (
    <>
      {/* Toast Notification for Incoming Warnings */}
      {lastWarning && (
        <div className="fixed top-6 left-1/2 -translate-x-1/2 z-50 max-w-md w-full px-4 animate-in fade-in slide-in-from-top-4 duration-300">
          <div className="bg-rose-500/90 text-white p-3.5 rounded-xl shadow-2xl backdrop-blur-md border border-rose-400/40 flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 shrink-0 text-amber-200 mt-0.5" />
            <div className="space-y-0.5 flex-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider">
                  Warning {lastWarning.warningNumber} of {maxWarnings}
                </span>
                <span className="text-[10px] opacity-80 font-mono">INTEGRITY ALERT</span>
              </div>
              <p className="text-xs text-rose-50 font-medium leading-relaxed">
                {lastWarning.description}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Floating HUD Widget */}
      <div className="fixed bottom-3 right-3 sm:bottom-6 sm:right-6 z-[9999] transition-all duration-300 select-none shadow-2xl pointer-events-auto">
        <div className="bg-slate-950/95 text-slate-100 backdrop-blur-xl border border-slate-700/80 rounded-2xl shadow-2xl overflow-hidden flex flex-col w-[170px] sm:w-[220px]">
          {/* Header */}
          <div className="px-3.5 py-2.5 bg-slate-900/80 border-b border-slate-800 flex items-center justify-between cursor-pointer" onClick={() => setMinimized(!minimized)}>
            <div className="flex items-center gap-2">
              <span className="relative flex h-2.5 w-2.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span>
              </span>
              <span className="text-[11px] font-bold tracking-wider uppercase text-emerald-400">PROCTORING</span>
            </div>
            <div className="flex items-center gap-1.5">
              <Badge 
                variant={warningCount > 0 ? "destructive" : "secondary"} 
                className="text-[10px] px-1.5 py-0 font-mono h-4 bg-slate-800 text-slate-200 border border-slate-700"
              >
                {warningCount}/{maxWarnings}
              </Badge>
              <button 
                type="button" 
                className="text-slate-400 hover:text-slate-200 transition-colors p-0.5"
              >
                {minimized ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          <div className={minimized ? "absolute w-px h-px opacity-0 pointer-events-none overflow-hidden" : "p-2.5 space-y-2.5"}>
            {/* Webcam Viewport */}
            <div className="relative aspect-video w-full rounded-xl overflow-hidden bg-black border border-slate-800 shadow-inner">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover mirror"
                style={{ transform: "scaleX(-1)" }}
              />
              <div className="absolute bottom-1.5 left-1.5 flex items-center gap-1 bg-black/75 px-1.5 py-0.5 rounded text-[9px] text-white backdrop-blur-md font-mono border border-white/10">
                {cameraReady ? <Video className="w-2.5 h-2.5 text-emerald-400" /> : <VideoOff className="w-2.5 h-2.5 text-rose-400" />}
                <span>{cameraReady ? "LIVE" : "OFF"}</span>
              </div>
            </div>

            {/* Status Indicators */}
            <div className="grid grid-cols-2 gap-1.5 text-[10px]">
              <div className="flex items-center gap-1.5 bg-slate-900/90 p-1.5 rounded-lg border border-slate-800 text-slate-300">
                <Eye className={`w-3 h-3 shrink-0 ${faceCount > 0 ? "text-emerald-400" : "text-rose-500 animate-pulse"}`} />
                <span className={`truncate ${faceCount === 0 ? "text-rose-400 font-semibold" : ""}`}>
                  {faceCount > 0 ? "Face OK" : "No Face!"}
                </span>
              </div>
              <div className="flex items-center gap-1.5 bg-slate-900/90 p-1.5 rounded-lg border border-slate-800 text-slate-300">
                <Users className="w-3 h-3 text-amber-400 shrink-0" />
                <span>Count: {faceCount}</span>
              </div>
            </div>

            {/* Fullscreen Button */}
            {!document.fullscreenElement && (
              <button
                type="button"
                onClick={() => {
                  try {
                    document.documentElement.requestFullscreen?.().catch(() => {});
                  } catch {
                    // Ignore fullscreen rejection when browser blocks non-gesture requests
                  }
                }}
                className="w-full py-1 px-2 rounded-lg bg-primary/20 hover:bg-primary/30 border border-primary/40 text-[10px] text-primary font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Maximize2 className="w-3 h-3" />
                <span>Enter Fullscreen</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
export default ProctoringOverlay;