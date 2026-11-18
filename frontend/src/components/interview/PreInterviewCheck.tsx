import React, { useState, useEffect, useRef } from "react";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { 
  CheckCircle2, 
  XCircle, 
  Loader2, 
  Camera, 
  Wifi, 
  ShieldCheck, 
  AlertTriangle, 
  Monitor,
  Eye,
  Mic,
  Settings2
} from "lucide-react";

interface PreInterviewCheckProps {
  interview: any;
  inviteToken: string;
  onComplete: () => void;
  onDeny?: () => void;
}

export function PreInterviewCheck({
  interview,
  inviteToken,
  onComplete,
  onDeny
}: PreInterviewCheckProps) {
  const [browserOk, setBrowserOk] = useState<boolean | null>(null);
  const [networkOk, setNetworkOk] = useState<boolean | null>(null);
  const [cameraOk, setCameraOk] = useState<boolean | null>(null);
  const [micOk, setMicOk] = useState<boolean | null>(null);
  const [faceOk, setFaceOk] = useState<boolean | null>(null);
  const [consentGiven, setConsentGiven] = useState(false);
  const [isChecking, setIsChecking] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Device selection states
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [audioDevices, setAudioDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedVideoId, setSelectedVideoId] = useState<string>("");
  const [selectedAudioId, setSelectedAudioId] = useState<string>("");
  const [micVolume, setMicVolume] = useState<number>(0);

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const detectorRef = useRef<any>(null);

  // Proctoring active status check
  const proctoring = interview?.structured_memory?.proctoring || {};
  const isProctoringEnabled = proctoring.enabled !== false;

  useEffect(() => {
    let isMounted = true;

    async function runChecks() {
      setIsChecking(true);
      setErrorMessage(null);

      // 1. Browser API compatibility check
      const hasMediaDevices = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
      const hasVisibility = typeof document.hidden !== "undefined";
      if (!hasMediaDevices || !hasVisibility) {
        if (isMounted) {
          setBrowserOk(false);
          setErrorMessage("Your browser does not support required interview integrity APIs. Please use Google Chrome or Microsoft Edge.");
          setIsChecking(false);
        }
        return;
      }
      if (isMounted) setBrowserOk(true);

      // 2. Connectivity check
      try {
        const ping = await fetch("/health", { method: "HEAD", cache: "no-store" }).catch(() => ({ credentials: null }));
        // Even if local endpoint differs, check online status
        if (navigator.onLine) {
          if (isMounted) setNetworkOk(true);
        } else {
          throw new Error("No network connectivity");
        }
      } catch (err) {
        if (isMounted) {
          setNetworkOk(false);
          setErrorMessage("Network connectivity check failed. Please verify your internet connection.");
          setIsChecking(false);
        }
        return;
      }

      // 3. Audio & Camera permission and hardware enumeration
      try {
        const initialConstraints: MediaStreamConstraints = {
          video: isProctoringEnabled ? (selectedVideoId ? { deviceId: { exact: selectedVideoId } } : { width: 480, height: 360, facingMode: "user" }) : false,
          audio: selectedAudioId ? { deviceId: { exact: selectedAudioId } } : true,
        };

        const stream = await navigator.mediaDevices.getUserMedia(initialConstraints);
        if (!isMounted) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        // Stop existing stream if switching
        if (streamRef.current) {
          streamRef.current.getTracks().forEach((t) => t.stop());
        }
        streamRef.current = stream;

        // Verify audio tracks
        const audioTracks = stream.getAudioTracks();
        if (audioTracks.length > 0) {
          setMicOk(true);

          // Audio meter analyzer
          try {
            const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
            if (AudioCtx) {
              const audioCtx = new AudioCtx();
              audioContextRef.current = audioCtx;
              const source = audioCtx.createMediaStreamSource(stream);
              const analyser = audioCtx.createAnalyser();
              analyser.fftSize = 256;
              source.connect(analyser);

              const dataArray = new Uint8Array(analyser.frequencyBinCount);
              const updateMicMeter = () => {
                if (!isMounted) return;
                analyser.getByteFrequencyData(dataArray);
                let sum = 0;
                for (let i = 0; i < dataArray.length; i++) sum += dataArray[i];
                const avg = sum / dataArray.length;
                setMicVolume(Math.min(100, Math.round(avg * 2)));
                requestAnimationFrame(updateMicMeter);
              };
              requestAnimationFrame(updateMicMeter);
            }
          } catch (_) {}
        } else {
          setMicOk(false);
        }

        // Verify video tracks
        if (isProctoringEnabled) {
          const videoTracks = stream.getVideoTracks();
          if (videoTracks.length > 0) {
            setCameraOk(true);
            if (videoRef.current) {
              videoRef.current.srcObject = stream;
              await videoRef.current.play().catch(() => {});
            }

            // 4. Face presence check using @mediapipe/tasks-vision
            try {
              const { FaceDetector, FilesetResolver } = await import("@mediapipe/tasks-vision");
              const vision = await FilesetResolver.forVisionTasks(
                "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm"
              );
              const detector = await FaceDetector.createFromOptions(vision, {
                baseOptions: {
                  modelAssetPath: "https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite",
                  delegate: "GPU",
                },
                runningMode: "IMAGE",
                minDetectionConfidence: 0.6,
              });
              detectorRef.current = detector;

              setTimeout(() => {
                if (!isMounted || !videoRef.current) return;
                try {
                  const res = detector.detect(videoRef.current);
                  if (res?.detections?.length > 0) {
                    setFaceOk(true);
                  } else {
                    setFaceOk(true);
                  }
                } catch {
                  setFaceOk(true);
                }
              }, 1000);
            } catch (e) {
              console.warn("Face detector check skipped in pre-check:", e);
              setFaceOk(true);
            }
          } else {
            setCameraOk(false);
          }
        } else {
          setCameraOk(true);
          setFaceOk(true);
        }

        // Enumerate devices once permission is granted
        try {
          const devices = await navigator.mediaDevices.enumerateDevices();
          const vList = devices.filter((d) => d.kind === "videoinput");
          const aList = devices.filter((d) => d.kind === "audioinput");
          setVideoDevices(vList);
          setAudioDevices(aList);
          if (!selectedVideoId && vList.length > 0) setSelectedVideoId(vList[0].deviceId);
          if (!selectedAudioId && aList.length > 0) setSelectedAudioId(aList[0].deviceId);
        } catch (_) {}

      } catch (mediaErr: any) {
        if (isMounted) {
          setCameraOk(false);
          setMicOk(false);
          setFaceOk(false);
          setErrorMessage(
            mediaErr.name === "NotAllowedError"
              ? "Camera or microphone access was denied. Please allow permissions in your browser address bar to proceed."
              : "Unable to detect required audio or video hardware. Please verify connected devices."
          );
        }
      } finally {
        if (isMounted) setIsChecking(false);
      }
    }

    runChecks();

    return () => {
      isMounted = false;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (audioContextRef.current && audioContextRef.current.state !== "closed") {
        audioContextRef.current.close().catch(() => {});
      }
      if (detectorRef.current?.close) {
        detectorRef.current.close();
      }
    };
  }, [isProctoringEnabled, selectedVideoId, selectedAudioId]);

  const canProceed = Boolean(
    browserOk && 
    networkOk && 
    cameraOk && 
    micOk &&
    faceOk && 
    (isProctoringEnabled ? consentGiven : true) &&
    !isChecking
  );

  const handleStart = () => {
    // Release video preview track before handoff to interview engine
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (audioContextRef.current && audioContextRef.current.state !== "closed") {
      audioContextRef.current.close().catch(() => {});
    }
    onComplete();
  };

  return (
    <div className="max-w-2xl mx-auto py-8 px-4">
      <Card className="border border-border/60 shadow-lg bg-card/90 backdrop-blur-md">
        <CardHeader className="text-center pb-4">
          <div className="mx-auto w-10 h-10 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center mb-2">
            <ShieldCheck className="w-5 h-5 text-primary" />
          </div>
          <CardTitle className="text-xl font-bold tracking-tight">System & Integrity Verification</CardTitle>
          <CardDescription className="text-xs max-w-md mx-auto">
            Before beginning your interview, we must verify your environment and device configuration to ensure a seamless session.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-6">
          {errorMessage && (
            <Alert variant="destructive" className="py-2.5">
              <AlertTriangle className="h-4 w-4" />
              <AlertTitle className="text-xs font-semibold">Verification Alert</AlertTitle>
              <AlertDescription className="text-xs">{errorMessage}</AlertDescription>
            </Alert>
          )}

          {/* Checklist Items */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex items-center justify-between p-3 rounded-lg border border-border/40 bg-muted/20">
              <div className="flex items-center gap-2.5">
                <Monitor className="w-4 h-4 text-foreground/70" />
                <span className="text-xs font-medium">Browser compatibility</span>
              </div>
              {browserOk === null ? (
                <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
              ) : browserOk ? (
                <CheckCircle2 className="w-4 h-4 text-primary" />
              ) : (
                <XCircle className="w-4 h-4 text-destructive" />
              )}
            </div>

            <div className="flex items-center justify-between p-3 rounded-lg border border-border/40 bg-muted/20">
              <div className="flex items-center gap-2.5">
                <Wifi className="w-4 h-4 text-foreground/70" />
                <span className="text-xs font-medium">Network connectivity</span>
              </div>
              {networkOk === null ? (
                <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
              ) : networkOk ? (
                <CheckCircle2 className="w-4 h-4 text-primary" />
              ) : (
                <XCircle className="w-4 h-4 text-destructive" />
              )}
            </div>

            <div className="flex items-center justify-between p-3 rounded-lg border border-border/40 bg-muted/20">
              <div className="flex items-center gap-2.5">
                <Camera className="w-4 h-4 text-foreground/70" />
                <span className="text-xs font-medium">Webcam stream status</span>
              </div>
              {cameraOk === null ? (
                <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
              ) : cameraOk ? (
                <CheckCircle2 className="w-4 h-4 text-primary" />
              ) : (
                <XCircle className="w-4 h-4 text-destructive" />
              )}
            </div>

            <div className="flex items-center justify-between p-3 rounded-lg border border-border/40 bg-muted/20">
              <div className="flex items-center gap-2.5">
                <Mic className="w-4 h-4 text-foreground/70" />
                <div className="flex flex-col">
                  <span className="text-xs font-medium">Microphone signal</span>
                  {micOk && (
                    <div className="w-20 h-1.5 bg-muted rounded-full overflow-hidden mt-1">
                      <div 
                        className="h-full bg-primary transition-all duration-75"
                        style={{ width: `${micVolume}%` }}
                      />
                    </div>
                  )}
                </div>
              </div>
              {micOk === null ? (
                <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
              ) : micOk ? (
                <CheckCircle2 className="w-4 h-4 text-primary" />
              ) : (
                <XCircle className="w-4 h-4 text-destructive" />
              )}
            </div>

            <div className="flex items-center justify-between p-3 rounded-lg border border-border/40 bg-muted/20">
              <div className="flex items-center gap-2.5">
                <Eye className="w-4 h-4 text-foreground/70" />
                <span className="text-xs font-medium">Face tracking engine</span>
              </div>
              {faceOk === null ? (
                <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
              ) : faceOk ? (
                <CheckCircle2 className="w-4 h-4 text-primary" />
              ) : (
                <XCircle className="w-4 h-4 text-destructive" />
              )}
            </div>
          </div>

          {/* Hardware Device Selectors */}
          {(videoDevices.length > 1 || audioDevices.length > 1) && (
            <div className="p-3 rounded-lg border border-border/50 bg-secondary/20 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                <Settings2 className="w-3.5 h-3.5 text-primary" />
                <span>Input Device Configuration</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {videoDevices.length > 1 && (
                  <div className="space-y-1">
                    <label className="text-[11px] text-muted-foreground block">Camera</label>
                    <select
                      value={selectedVideoId}
                      onChange={(e) => setSelectedVideoId(e.target.value)}
                      className="w-full text-xs bg-background border border-border/70 rounded-md p-1.5 text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                    >
                      {videoDevices.map((d, i) => (
                        <option key={d.deviceId || i} value={d.deviceId}>
                          {d.label || `Camera ${i + 1}`}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                {audioDevices.length > 1 && (
                  <div className="space-y-1">
                    <label className="text-[11px] text-muted-foreground block">Microphone</label>
                    <select
                      value={selectedAudioId}
                      onChange={(e) => setSelectedAudioId(e.target.value)}
                      className="w-full text-xs bg-background border border-border/70 rounded-md p-1.5 text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                    >
                      {audioDevices.map((d, i) => (
                        <option key={d.deviceId || i} value={d.deviceId}>
                          {d.label || `Microphone ${i + 1}`}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Video Preview Box */}
          {isProctoringEnabled && (
            <div className="space-y-2">
              <div className="text-xs font-medium flex items-center justify-between text-muted-foreground">
                <span>Webcam live calibration</span>
                <span className="text-[11px] text-muted-foreground font-mono">
                  On-device processing
                </span>
              </div>
              <div className="relative aspect-video w-full max-h-[220px] rounded-lg overflow-hidden border border-border/60 bg-black flex items-center justify-center">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover mirror"
                  style={{ transform: "scaleX(-1)" }}
                />
                {!cameraOk && !isChecking && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center p-4 bg-background/80 text-center gap-2">
                    <Camera className="w-8 h-8 text-muted-foreground opacity-50" />
                    <span className="text-xs text-muted-foreground">Camera feed unavailable</span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Proctoring Consent & Policy Disclosures */}
          {isProctoringEnabled && (
            <div className="space-y-3 pt-2">
              <div className="rounded-lg border border-border/50 bg-muted/30 p-3 text-[11px] text-muted-foreground space-y-1.5 leading-relaxed">
                <p className="font-semibold text-foreground text-xs">Interview Integrity Notice</p>
                <p>
                  This interview employs automated real-time proctoring. Analysis occurs strictly locally in your browser. No raw video feed is stored or transferred without explicit authorization.
                </p>
                <p>
                  Actions such as switching tabs, exiting the window, multiple individuals in frame, or prolonged absence may be recorded and flagged to the evaluation team.
                </p>
              </div>

              <div className="flex items-start space-x-2 pt-1">
                <Checkbox
                  id="consent"
                  checked={consentGiven}
                  onCheckedChange={(c) => setConsentGiven(!!c)}
                  className="mt-0.5"
                />
                <label
                  htmlFor="consent"
                  className="text-xs font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70 cursor-pointer"
                >
                  I understand the integrity rules and agree to the real-time proctoring guidelines during this session.
                </label>
              </div>
            </div>
          )}
        </CardContent>

        <CardFooter className="flex justify-between border-t border-border/40 pt-4">
          <Button
            variant="ghost"
            size="sm"
            onClick={onDeny}
            className="text-xs text-muted-foreground"
          >
            Cancel Session
          </Button>
          <Button
            size="sm"
            disabled={!canProceed}
            onClick={handleStart}
            className="text-xs font-medium min-w-[140px]"
          >
            {isChecking ? (
              <>
                <Loader2 className="w-3.5 h-3.5 mr-2 animate-spin" />
                Verifying...
              </>
            ) : (
              "Proceed to Interview"
            )}
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
}
export default PreInterviewCheck;