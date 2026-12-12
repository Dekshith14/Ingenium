import React, { useState, useRef, useEffect } from "react";
import { Badge } from "@/components/ui/badge";
import { useAuthorizedVideoUrl } from "@/hooks/useAuthorizedVideoUrl";
import { 
  Play, 
  Pause, 
  Volume2, 
  VolumeX, 
  Maximize, 
  Video, 
  VideoOff, 
  ShieldCheck, 
  ShieldAlert,
  RotateCcw,
  Clock
} from "lucide-react";

interface VideoPlaybackCardProps {
  videoUrl?: string | null;
  interviewId: string;
  isVerified?: boolean;
  durationSeconds?: number;
  seekRequest?: { seconds: number; nonce: number } | null;
}

export function VideoPlaybackCard({
  videoUrl,
  interviewId,
  isVerified = true,
  durationSeconds,
  seekRequest,
}: VideoPlaybackCardProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [hasError, setHasError] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const resolvingDurationRef = useRef(false);

  const rawPath = videoUrl || `/rest/v1/proctoring/video/${interviewId}`;
  const { src: resolvedUrl, fetchError } = useAuthorizedVideoUrl(rawPath);

  useEffect(() => {
    if (fetchError) setHasError(true);
  }, [fetchError]);

  useEffect(() => {
    const v = videoRef.current;
    if (!seekRequest || !v) return;
    const targetTime = Math.max(0, seekRequest.seconds);
    v.currentTime = targetTime;
    setCurrentTime(targetTime);
    v.play?.().then(() => setIsPlaying(true)).catch(() => {});
  }, [seekRequest]);

  const togglePlay = () => {
    if (!videoRef.current) return;
    if (isPlaying) {
      videoRef.current.pause();
      setIsPlaying(false);
    } else {
      videoRef.current.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
    }
  };

  const toggleMute = () => {
    if (!videoRef.current) return;
    videoRef.current.muted = !isMuted;
    setIsMuted(!isMuted);
  };

  const handleTimeUpdate = () => {
    const v = videoRef.current;
    if (!v) return;
    if (resolvingDurationRef.current) {
      if (Number.isFinite(v.duration) && v.duration > 0) {
        setDuration(v.duration);
      }
      resolvingDurationRef.current = false;
      v.currentTime = 0;
      setCurrentTime(0);
      return;
    }
    setCurrentTime(v.currentTime);
  };

  const handleLoadedMetadata = () => {
    const v = videoRef.current;
    if (!v) return;
    if (Number.isFinite(v.duration) && v.duration > 0) {
      setDuration(v.duration);
    } else if (v.duration === Infinity) {
      // Chrome MediaRecorder WebM blobs omit EBML duration; seek once to resolve real duration
      resolvingDurationRef.current = true;
      v.currentTime = 1e7;
    } else if (durationSeconds && Number.isFinite(durationSeconds)) {
      setDuration(durationSeconds);
    }
  };

  const handleDurationChange = () => {
    const v = videoRef.current;
    if (!v) return;
    if (Number.isFinite(v.duration) && v.duration > 0) {
      setDuration(v.duration);
      if (resolvingDurationRef.current) {
        resolvingDurationRef.current = false;
        v.currentTime = 0;
        setCurrentTime(0);
      }
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseFloat(e.target.value);
    if (videoRef.current) {
      videoRef.current.currentTime = val;
      setCurrentTime(val);
    }
  };

  const handleFullscreen = () => {
    if (videoRef.current) {
      if (videoRef.current.requestFullscreen) {
        videoRef.current.requestFullscreen();
      }
    }
  };

  const formatTime = (s: number) => {
    if (!Number.isFinite(s) || s < 0) return "00:00";
    const m = Math.floor(s / 60);
    const secs = Math.floor(s % 60);
    return `${String(m).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  };

  return (
    <div className="card-elevated rounded-2xl border border-border/50 bg-[#12141c]/90 backdrop-blur-xl p-6 flex flex-col justify-between shadow-2xl relative overflow-hidden group">
      {/* Top Header Row */}
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
            <Video className="w-4 h-4" />
          </div>
          <span className="text-sm font-bold text-foreground tracking-wide">Video Playback</span>
        </div>

        <Badge
          variant="outline"
          className="text-xs font-semibold px-2.5 py-0.5 border-emerald-500/30 bg-emerald-500/10 text-emerald-400 flex items-center gap-1.5"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
          {isVerified ? "VERIFIED" : "RECORDING"}
        </Badge>
      </div>

      {/* Video Screen Viewport */}
      <div className="relative aspect-video w-full rounded-xl overflow-hidden bg-black/90 border border-border/40 shadow-inner flex items-center justify-center">
        {!hasError && resolvedUrl ? (
          <video
            ref={videoRef}
            src={resolvedUrl}
            onTimeUpdate={handleTimeUpdate}
            onLoadedMetadata={handleLoadedMetadata}
            onDurationChange={handleDurationChange}
            onEnded={() => setIsPlaying(false)}
            onError={() => setHasError(true)}
            playsInline
            className="w-full h-full object-cover cursor-pointer"
            onClick={togglePlay}
          />
        ) : (
          <div className="flex flex-col items-center justify-center p-6 text-center text-muted-foreground space-y-2">
            <VideoOff className="w-10 h-10 text-muted-foreground/40" />
            <p className="text-xs font-medium">Video playback stream is currently preparing or completed via audio mode.</p>
            <span className="text-[10px] text-muted-foreground/60 font-mono">ID: {interviewId.slice(0, 8)}</span>
          </div>
        )}

        {/* Big Central Play Button overlay when paused */}
        {!isPlaying && !hasError && (
          <button
            type="button"
            onClick={togglePlay}
            className="absolute inset-0 m-auto w-14 h-14 rounded-full bg-emerald-500/90 text-white shadow-xl shadow-emerald-500/30 flex items-center justify-center hover:scale-110 active:scale-95 transition-all cursor-pointer backdrop-blur-sm"
            aria-label="Play video"
          >
            <Play className="w-6 h-6 ml-1 fill-white" />
          </button>
        )}
      </div>

      {/* Media Controls Bar */}
      {!hasError && (
        <div className="mt-4 space-y-2">
          {/* Progress Slider */}
          <div className="flex items-center gap-2">
            <input
              type="range"
              min={0}
              max={Number.isFinite(duration) && duration > 0 ? duration : 100}
              value={Math.min(currentTime, Number.isFinite(duration) && duration > 0 ? duration : 100)}
              onChange={handleSeek}
              className="w-full h-1.5 bg-secondary rounded-lg appearance-none cursor-pointer accent-emerald-400"
            />
          </div>

          <div className="flex items-center justify-between text-xs text-muted-foreground pt-1">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={togglePlay}
                className="hover:text-foreground transition-colors p-1"
                aria-label={isPlaying ? "Pause" : "Play"}
              >
                {isPlaying ? <Pause className="w-4 h-4 text-emerald-400" /> : <Play className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={toggleMute}
                className="hover:text-foreground transition-colors p-1"
                aria-label={isMuted ? "Unmute" : "Mute"}
              >
                {isMuted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4" />}
              </button>

              <div className="font-mono text-[11px] text-slate-300">
                {formatTime(currentTime)} / {formatTime(duration)}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleFullscreen}
                className="hover:text-foreground transition-colors p-1"
                aria-label="Fullscreen"
              >
                <Maximize className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
export default VideoPlaybackCard;
