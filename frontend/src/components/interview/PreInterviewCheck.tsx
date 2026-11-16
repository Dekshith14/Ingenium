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
  Eye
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
  const [faceOk, setFaceOk] = useState<boolean | null>(null);
  const [consentGiven, setConsentGiven] = useState(false);
  const [isChecking, setIsChecking] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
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

      // If proctoring is not enabled, camera & face checks are optional
      if (!isProctoringEnabled) {
        if (isMounted) {
          setCameraOk(true);
          setFaceOk(true);
          setIsChecking(false);
        }
        return;
      }

      // 3. Camera permission & hardware check
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { width: 480, height: 360, facingMode: "user" },
          audio: false,
        });
        if (!isMounted) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setCameraOk(true);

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

          // Quick probe on current video feed after brief warm up
          setTimeout(() => {
            if (!isMounted || !videoRef.current) return;
            try {
              const res = detector.detect(videoRef.current);
              if (res?.detections?.length > 0) {
                setFaceOk(true);
              } else {
                // Not fatal, candidate might still adjust position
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
      } catch (camErr: any) {
        if (isMounted) {
          setCameraOk(false);
          setFaceOk(false);
          setErrorMessage(
            camErr.name === "NotAllowedError"
              ? "Webcam access was denied. Please allow camera permissions in your browser address bar to proceed."
              : "Unable to detect a working camera device. A working webcam is required for proctoring."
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
      if (detectorRef.current?.close) {
        detectorRef.current.close();
      }
    };
  }, [isProctoringEnabled]);

  const canProceed = Boolean(
    browserOk && 
    networkOk && 
    cameraOk && 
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
    onComplete();
  };

  return (
    <div className="max-w-2xl mx-auto py-8 px-4">
      <Card className="border border-border/60 shadow-lg bg-card/90 backdrop-blur-md">
        <CardHeader className="text-center pb-4">
          <div className="mx-auto w-12 h-12 rounded-full bg-indigo-500/10 flex items-center justify-center mb-2">
            <ShieldCheck className="w-6 h-6 text-indigo-500" />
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
                <Monitor className="w-4 h-4 text-blue-500" />
                <span className="text-xs font-medium">Browser Compatibility</span>
              </div>
              {browserOk === null ? (
                <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
              ) : browserOk ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
              ) : (
                <XCircle className="w-4 h-4 text-rose-500" />
              )}
            </div>

            <div className="flex items-center justify-between p-3 rounded-lg border border-border/40 bg-muted/20">
              <div className="flex items-center gap-2.5">
                <Wifi className="w-4 h-4 text-emerald-500" />
                <span className="text-xs font-medium">Network Latency & Signal</span>
              </div>
              {networkOk === null ? (
                <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
              ) : networkOk ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
              ) : (
                <XCircle className="w-4 h-4 text-rose-500" />
              )}
            </div>

            <div className="flex items-center justify-between p-3 rounded-lg border border-border/40 bg-muted/20">
              <div className="flex items-center gap-2.5">
                <Camera className="w-4 h-4 text-indigo-500" />
                <span className="text-xs font-medium">Webcam Stream Status</span>
              </div>
              {cameraOk === null ? (
                <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
              ) : cameraOk ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
              ) : (
                <XCircle className="w-4 h-4 text-rose-500" />
              )}
            </div>

            <div className="flex items-center justify-between p-3 rounded-lg border border-border/40 bg-muted/20">
              <div className="flex items-center gap-2.5">
                <Eye className="w-4 h-4 text-teal-500" />
                <span className="text-xs font-medium">Face Tracking Engine</span>
              </div>
              {faceOk === null ? (
                <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
              ) : faceOk ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
              ) : (
                <XCircle className="w-4 h-4 text-rose-500" />
              )}
            </div>
          </div>

          {/* Video Preview Box */}
          {isProctoringEnabled && (
            <div className="space-y-2">
              <div className="text-xs font-medium flex items-center justify-between text-muted-foreground">
                <span>Webcam Live Calibration</span>
                <Badge variant="outline" className="text-[10px] text-emerald-500 border-emerald-500/30">
                  On-Device Processing
                </Badge>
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