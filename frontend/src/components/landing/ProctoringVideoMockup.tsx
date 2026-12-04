import React, { useRef, useState, useEffect } from "react";
import { 
  Play, 
  Pause, 
  ShieldCheck, 
  Video,
  UserCheck,
  Activity,
  Camera,
  CameraOff,
  AlertTriangle
} from "lucide-react";

interface ProctoringVideoMockupProps {
  statusText?: string;
}

export function ProctoringVideoMockup({ statusText = "Live Video Stream • 0 Strikes" }: ProctoringVideoMockupProps) {
  const [elapsed, setElapsed] = useState(14);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraLoading, setCameraLoading] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const userVideoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Enable Real Webcam with full stream attachment and error recovery
  const enableLiveCamera = async (e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    setCameraLoading(true);
    setCameraError(null);

    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error("Webcam API not supported in this browser context");
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 640 },
          height: { ideal: 360 },
          facingMode: "user"
        },
        audio: false,
      });

      streamRef.current = stream;

      if (userVideoRef.current) {
        userVideoRef.current.srcObject = stream;
        try {
          await userVideoRef.current.play();
        } catch (playErr) {
          console.warn("Video play error:", playErr);
        }
      }
      setCameraActive(true);
      setCameraLoading(false);
    } catch (err: any) {
      console.error("Camera access failed:", err);
      setCameraLoading(false);
      setCameraError(err.name === "NotAllowedError" ? "Camera permission denied" : "Could not open camera");
      setCameraActive(false);
    }
  };

  const stopCamera = (e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (userVideoRef.current) {
      userVideoRef.current.srcObject = null;
    }
    setCameraActive(false);
    setCameraError(null);
  };

  // Clean up stream on unmount
  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  // When camera active is toggled to true, ensure video stream element attaches
  useEffect(() => {
    if (cameraActive && streamRef.current && userVideoRef.current) {
      userVideoRef.current.srcObject = streamRef.current;
      userVideoRef.current.play().catch(() => {});
    }
  }, [cameraActive]);

  // Synthetic candidate canvas animation if user has not activated webcam
  useEffect(() => {
    if (cameraActive) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animationFrameId: number;
    let t = 0;

    const renderSyntheticCandidate = () => {
      t += 0.03;
      const w = canvas.width;
      const h = canvas.height;

      // Realistic interview studio background
      const bgGrad = ctx.createLinearGradient(0, 0, w, h);
      bgGrad.addColorStop(0, "#0e131f");
      bgGrad.addColorStop(0.5, "#182030");
      bgGrad.addColorStop(1, "#0a0d14");
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, w, h);

      // Office elements in background
      ctx.fillStyle = "rgba(255, 255, 255, 0.025)";
      ctx.fillRect(25, 30, 80, 150);
      ctx.fillRect(w - 110, 45, 80, 140);

      // Candidate micro-movement
      const headX = w / 2 + Math.sin(t * 0.7) * 3.5;
      const headY = h * 0.44 + Math.cos(t * 1.0) * 2.5;

      // Shoulders / Torso
      ctx.fillStyle = "#1e293b";
      ctx.beginPath();
      ctx.ellipse(headX, h * 0.94, 110, 70, 0, 0, Math.PI * 2);
      ctx.fill();

      // Shirt collar
      ctx.fillStyle = "#334155";
      ctx.beginPath();
      ctx.ellipse(headX, h * 0.76, 44, 24, 0, 0, Math.PI * 2);
      ctx.fill();

      // Neck
      ctx.fillStyle = "#d4a373";
      ctx.fillRect(headX - 16, headY + 28, 32, 40);

      // Head
      ctx.fillStyle = "#e0a96d";
      ctx.beginPath();
      ctx.ellipse(headX, headY, 37, 46, 0, 0, Math.PI * 2);
      ctx.fill();

      // Hair
      ctx.fillStyle = "#2c1d11";
      ctx.beginPath();
      ctx.ellipse(headX, headY - 18, 41, 30, 0, Math.PI, Math.PI * 2);
      ctx.fill();

      // Eyes
      const blink = Math.sin(t * 2.3) > 0.96;
      ctx.fillStyle = "#1f2937";
      if (blink) {
        ctx.fillRect(headX - 17, headY - 4, 10, 2);
        ctx.fillRect(headX + 7, headY - 4, 10, 2);
      } else {
        ctx.beginPath();
        ctx.arc(headX - 12, headY - 4, 3.5, 0, Math.PI * 2);
        ctx.arc(headX + 12, headY - 4, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Glasses
      ctx.strokeStyle = "rgba(15, 23, 42, 0.85)";
      ctx.lineWidth = 1.8;
      ctx.strokeRect(headX - 21, headY - 11, 18, 14);
      ctx.strokeRect(headX + 3, headY - 11, 18, 14);
      ctx.beginPath();
      ctx.moveTo(headX - 3, headY - 4);
      ctx.lineTo(headX + 3, headY - 4);
      ctx.stroke();

      // Mouth
      const mouthOpen = Math.max(1, Math.sin(t * 3.5) * 2.8);
      ctx.fillStyle = "#b91c1c";
      ctx.beginPath();
      ctx.ellipse(headX, headY + 21, 6.5, mouthOpen, 0, 0, Math.PI * 2);
      ctx.fill();

      // MediaPipe Tracking Bounding Box
      const bx = headX - 46;
      const by = headY - 54;
      const bw = 92;
      const bh = 118;
      const cl = 10;

      ctx.strokeStyle = "#10b981";
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 4]);
      ctx.strokeRect(bx, by, bw, bh);
      ctx.setLineDash([]);

      ctx.strokeStyle = "#34d399";
      ctx.lineWidth = 2.2;
      // Top-left
      ctx.beginPath(); ctx.moveTo(bx, by + cl); ctx.lineTo(bx, by); ctx.lineTo(bx + cl, by); ctx.stroke();
      // Top-right
      ctx.beginPath(); ctx.moveTo(bx + bw - cl, by); ctx.lineTo(bx + bw, by); ctx.lineTo(bx + bw, by + cl); ctx.stroke();
      // Bottom-left
      ctx.beginPath(); ctx.moveTo(bx, by + bh - cl); ctx.lineTo(bx, by + bh); ctx.lineTo(bx + cl, by + bh); ctx.stroke();
      // Bottom-right
      ctx.beginPath(); ctx.moveTo(bx + bw - cl, by + bh); ctx.lineTo(bx + bw, by + bh); ctx.lineTo(bx + bw, by + bh - cl); ctx.stroke();

      // Landmarks
      ctx.fillStyle = "#10b981";
      ctx.beginPath();
      ctx.arc(headX - 12, headY - 4, 2, 0, Math.PI * 2);
      ctx.arc(headX + 12, headY - 4, 2, 0, Math.PI * 2);
      ctx.arc(headX, headY + 7, 2, 0, Math.PI * 2);
      ctx.fill();

      animationFrameId = requestAnimationFrame(renderSyntheticCandidate);
    };

    renderSyntheticCandidate();

    return () => {
      cancelAnimationFrame(animationFrameId);
    };
  }, [cameraActive]);

  useEffect(() => {
    const timer = setInterval(() => {
      setElapsed((prev) => (prev >= 240 ? 1 : prev + 1));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${s < 10 ? "0" : ""}${s}`;
  };

  return (
    <div className="h-full flex flex-col justify-between relative select-none">
      {/* Top Stream Header */}
      <div className="flex items-center justify-between text-[10px] sm:text-[11px] font-bold text-emerald-400 uppercase tracking-wider pb-2 border-b border-slate-800/80">
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-emerald-400 animate-ping" />
          <span className="text-slate-100 font-semibold">{cameraActive ? "Live Local Camera" : "Live Video Stream"}</span>
        </span>
        <div className="flex items-center gap-2">
          <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-mono text-[9px]">
            1080p • 30 FPS
          </span>
          <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-mono text-[9px]">
            Strikes: 0 / 3
          </span>
        </div>
      </div>

      {/* Video Viewport Area */}
      <div className="my-auto relative aspect-video w-full rounded-xl overflow-hidden bg-slate-950 border border-slate-700/80 shadow-2xl flex items-center justify-center">
        {/* Real Camera Video element (always mounted so stream can attach reliably) */}
        <video
          ref={userVideoRef}
          autoPlay
          playsInline
          muted
          className={`w-full h-full object-cover mirror ${cameraActive ? "block" : "hidden"}`}
          style={{ transform: "scaleX(-1)" }}
        />

        {/* Synthetic Video Canvas (shown when real camera is inactive) */}
        {!cameraActive && (
          <canvas
            ref={canvasRef}
            width={480}
            height={270}
            className="w-full h-full object-cover"
          />
        )}

        {/* Video Overlay HUD Elements */}
        {/* Top Left: Subject Recognition Pill */}
        <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5 bg-black/80 backdrop-blur-md px-2 py-1 rounded-md border border-white/10 text-[9px] text-white font-mono shadow-sm pointer-events-none">
          <UserCheck className="w-3 h-3 text-emerald-400" />
          <span>{cameraActive ? "Webcam Active: Face Tracked" : "Face Verified: 1 Subject"}</span>
        </div>

        {/* Top Right: Live Rec Indicator */}
        <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5 bg-black/80 backdrop-blur-md px-2 py-1 rounded-md border border-rose-500/30 text-[9px] text-rose-300 font-mono shadow-sm pointer-events-none">
          <span className="h-2 w-2 rounded-full bg-rose-500 animate-pulse" />
          <span>REC {formatTime(elapsed)}</span>
        </div>

        {/* Error notification if permission was blocked */}
        {cameraError && (
          <div className="absolute inset-x-3 top-10 z-30 bg-rose-950/90 text-rose-200 border border-rose-500/50 p-2 rounded-lg text-[10px] flex items-center gap-2 backdrop-blur-md shadow-lg">
            <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
            <span className="flex-1">{cameraError}. Please allow camera access in your browser.</span>
            <button onClick={() => setCameraError(null)} className="text-white hover:text-rose-300 text-xs px-1">✕</button>
          </div>
        )}

        {/* Center / Bottom: Test with Real Camera Button */}
        <div className="absolute bottom-2.5 right-2.5 z-30">
          {!cameraActive ? (
            <button
              type="button"
              onClick={enableLiveCamera}
              disabled={cameraLoading}
              className="flex items-center gap-1.5 bg-white hover:bg-white/90 text-[#252429] dark:bg-primary dark:hover:bg-[#d8eb86] dark:text-[#252429] px-2.5 py-1.5 rounded-md text-[10px] font-bold transition-all cursor-pointer shadow-lg active:scale-95 border border-white/40 dark:border-primary/40"
              title="Test real webcam inside this preview"
            >
              <Camera className="w-3.5 h-3.5" />
              <span>{cameraLoading ? "Connecting..." : "Test My Camera"}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={stopCamera}
              className="flex items-center gap-1.5 bg-rose-500/90 hover:bg-rose-400 text-white px-2.5 py-1.5 rounded-md text-[10px] font-bold transition-all cursor-pointer shadow-lg active:scale-95 border border-rose-300/40"
              title="Stop live webcam"
            >
              <CameraOff className="w-3.5 h-3.5" />
              <span>Stop Camera</span>
            </button>
          )}
        </div>

        {/* Bottom Left: Confidence & Gaze Gauge */}
        <div className="absolute bottom-2.5 left-2.5 flex items-center gap-2 bg-black/80 backdrop-blur-md px-2.5 py-1 rounded-md border border-white/10 text-[9px] text-slate-200 font-mono shadow-sm pointer-events-none">
          <Activity className="w-3 h-3 text-primary" />
          <span>{cameraActive ? "Local Camera Feed" : "Iris Gaze: Screen Normal (98%)"}</span>
        </div>
      </div>

      {/* Bottom Bar: Absence timer & Fullscreen status */}
      <div className="flex items-center justify-between text-[10px] text-slate-400 pt-2 border-t border-slate-800/80 font-mono">
        <span className="flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
          Absence Timer: 0.0s (Passing)
        </span>
        <span className="text-emerald-400 font-semibold flex items-center gap-1">
          <ShieldCheck className="w-3 h-3" /> Fullscreen Enforced
        </span>
      </div>
    </div>
  );
}

export default ProctoringVideoMockup;
