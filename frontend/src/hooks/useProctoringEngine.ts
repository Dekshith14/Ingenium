/**
 * useProctoringEngine.ts
 *
 * Custom React hook that runs the entire client-side proctoring engine:
 *   • Camera / MediaStream management
 *   • @mediapipe/tasks-vision face detection (runs every 2 s on a video frame)
 *   • Document Visibility API (tab-switch detection)
 *   • Window blur / focus (browser-focus detection)
 *   • Fullscreen change (fullscreen-exit detection)
 *   • MediaStreamTrack "ended" event (camera-disconnect detection)
 *   • Per-event cooldowns (prevents spam)
 *   • Server-authoritative warning counts via recordProctoringEvent()
 *
 * Usage:
 *   const engine = useProctoringEngine({ sessionId, inviteToken, config, enabled });
 *   <video ref={engine.videoRef} ... />
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { recordProctoringEvent } from "@/lib/api";
import { createResilientFaceDetector } from "@/lib/faceDetector";

// ─── Types ───────────────────────────────────────────────────────────────────

export interface ProctoringRuleConfig {
  face_detection_enabled?: boolean;
  multiple_face_detection_enabled?: boolean;
  absence_detection_enabled?: boolean;
  tab_switch_detection_enabled?: boolean;
  window_focus_detection_enabled?: boolean;
  fullscreen_detection_enabled?: boolean;
  camera_disconnect_detection_enabled?: boolean;
}

export interface ProctoringEngineOptions {
  sessionId: string | null;
  inviteToken: string | null;
  config: ProctoringRuleConfig | null;
  maxWarnings: number;
  enabled: boolean;
  onWarning?: (warning: WarningEvent) => void;
  onTerminated?: (reason: string) => void;
}

export interface WarningEvent {
  eventType: string;
  severity: string;
  description: string;
  warningNumber: number;
  maxWarnings: number;
  timestamp: string;
}

export interface ProctoringEngineState {
  cameraReady: boolean;
  cameraError: string | null;
  faceCount: number;
  warningCount: number;
  isTerminated: boolean;
  terminationReason: string | null;
  videoRef: React.RefObject<HTMLVideoElement>;
  startProctoring: () => Promise<void>;
  stopProctoring: () => void;
  getRecordedVideoBlob: () => Promise<Blob | null>;
}

// ─── Constants ───────────────────────────────────────────────────────────────

const FACE_DETECTION_INTERVAL_MS = 1000;
const ABSENCE_GRACE_PERIOD_MS = 2500;   // face must be absent for 2.5s before warning
const MULTI_FACE_GRACE_PERIOD_MS = 2000;

// Per-event client-side cooldown (ms) — prevents rapid duplicate events before server responds
const CLIENT_COOLDOWNS: Record<string, number> = {
  TAB_SWITCH: 8000,
  FACE_ABSENT: 12000,
  MULTIPLE_FACES: 10000,
  FULLSCREEN_EXIT: 10000,
  CAMERA_DISCONNECT: 8000,
  WINDOW_BLUR: 10000,
  CAMERA_PERMISSION_REVOKED: 5000,
};

function computeEventHash(sessionId: string, eventType: string): string {
  const bucket = Math.floor(Date.now() / 5000);
  const raw = `${sessionId}:${eventType}:${bucket}`;
  // Simple djb2 hash — no crypto needed client-side since server also deduplicates
  let h = 5381;
  for (let i = 0; i < raw.length; i++) h = (h * 33) ^ raw.charCodeAt(i);
  return (h >>> 0).toString(16).padStart(8, "0");
}

// ─── Hook ────────────────────────────────────────────────────────────────────

export function useProctoringEngine(opts: ProctoringEngineOptions): ProctoringEngineState {
  const {
    sessionId,
    inviteToken,
    config,
    maxWarnings,
    enabled,
    onWarning,
    onTerminated,
  } = opts;

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const faceDetectorRef = useRef<any>(null);
  const faceIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const cooldownMapRef = useRef<Record<string, number>>({});
  const absenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const multiFaceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeRef = useRef(false);
  const startingRef = useRef(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recorderMimeTypeRef = useRef<string>("video/webm");
  const stopRecorderPromiseRef = useRef<Promise<Blob | null> | null>(null);
  const recordingStartedAtRef = useRef<number | null>(null);
  const delegateRef = useRef<"GPU" | "CPU" | null>(null);
  const lastDetectTsRef = useRef(0);
  const consecutiveDetectErrorsRef = useRef(0);
  const reinitializingDetectorRef = useRef(false);

  // Keep latest props in refs to avoid stale closures in listeners/intervals
  const sessionIdRef = useRef<string | null>(sessionId);
  sessionIdRef.current = sessionId;
  const inviteTokenRef = useRef<string | null>(inviteToken);
  inviteTokenRef.current = inviteToken;
  const configRef = useRef<ProctoringRuleConfig | null>(config);
  configRef.current = config;
  const onWarningRef = useRef(onWarning);
  onWarningRef.current = onWarning;
  const onTerminatedRef = useRef(onTerminated);
  onTerminatedRef.current = onTerminated;

  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [faceCount, setFaceCount] = useState(0);
  const [warningCount, setWarningCount] = useState(0);
  const [isTerminated, setIsTerminated] = useState(false);
  const [terminationReason, setTerminationReason] = useState<string | null>(null);

  // stopProctoringRef allows reportEvent to call stopProctoring without temporal dead zone hoisting issues
  const stopProctoringRef = useRef<() => void>(() => {});

  // ── Event reporter ─────────────────────────────────────────────────────────

  const reportEvent = useCallback(
    async (
      eventType: string,
      severity: string,
      description: string
    ): Promise<void> => {
      const currentSessionId = sessionIdRef.current;
      const currentInviteToken = inviteTokenRef.current;
      if (!currentSessionId || !currentInviteToken || !activeRef.current) return;

      // Client-side cooldown check
      const cooldown = CLIENT_COOLDOWNS[eventType] ?? 0;
      const lastFired = cooldownMapRef.current[eventType] ?? 0;
      if (Date.now() - lastFired < cooldown) return;
      cooldownMapRef.current[eventType] = Date.now();

      const eventHash = computeEventHash(currentSessionId, eventType);

      const metadata: Record<string, unknown> = {};
      if (recordingStartedAtRef.current) {
        metadata.video_offset_seconds = Math.max(
          0,
          Math.round((Date.now() - recordingStartedAtRef.current) / 1000)
        );
      }
      if (
        (eventType === "FACE_ABSENT" ||
          eventType === "MULTIPLE_FACES" ||
          eventType === "TAB_SWITCH" ||
          eventType === "WINDOW_BLUR") &&
        videoRef.current &&
        videoRef.current.readyState >= 2 &&
        videoRef.current.videoWidth > 0
      ) {
        try {
          const canvas = document.createElement("canvas");
          canvas.width = 240;
          canvas.height = 135;
          const ctx = canvas.getContext("2d");
          if (ctx) {
            ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
            metadata.evidence_snapshot = canvas.toDataURL("image/jpeg", 0.65);
          }
        } catch {
          // Canvas snapshot capture is best-effort
        }
      }

      try {
        const response = await recordProctoringEvent(
          currentSessionId,
          { event_type: eventType, severity, description, event_hash: eventHash, metadata },
          currentInviteToken
        );

        if (response.duplicate) return;

        if (response.warning_issued) {
          const warnEvt: WarningEvent = {
            eventType,
            severity,
            description,
            warningNumber: response.warning_number ?? response.warning_count,
            maxWarnings: response.max_warnings,
            timestamp: new Date().toISOString(),
          };
          setWarningCount(response.warning_count);
          onWarningRef.current?.(warnEvt);
        }

        if (response.is_terminated) {
          // If already terminated or actively stopping, avoid re-triggering termination callbacks
          if (activeRef.current) {
            setIsTerminated(true);
            const reason = response.termination_reason ?? "Interview terminated by proctoring system";
            setTerminationReason(reason);
            stopProctoringRef.current();
            onTerminatedRef.current?.(reason);
          }
        }
      } catch (err) {
        console.warn("[Proctoring] Failed to record event:", eventType, err);
      }
    },
    []
  );

  // ── Face detection ─────────────────────────────────────────────────────────

  const attachStreamToVideo = useCallback(() => {
    const video = videoRef.current;
    const stream = streamRef.current;
    if (!video || !stream) return;
    if (video.srcObject !== stream) {
      video.srcObject = stream;
    }
    if (video.paused) {
      video.play().catch(() => {});
    }
  }, []);

  const initFaceDetector = useCallback(async (delegates?: ReadonlyArray<"GPU" | "CPU">) => {
    try {
      const { detector, delegate } = await createResilientFaceDetector({
        runningMode: "VIDEO",
        minDetectionConfidence: 0.45,
        delegates,
      });
      if (!activeRef.current) {
        detector?.close?.();
        return;
      }
      faceDetectorRef.current?.close?.();
      faceDetectorRef.current = detector;
      delegateRef.current = delegate;
      consecutiveDetectErrorsRef.current = 0;
    } catch (err) {
      console.warn("[Proctoring] Face detector init failed:", err);
    }
  }, []);

  const runFaceDetection = useCallback(() => {
    attachStreamToVideo();
    const video = videoRef.current;
    const detector = faceDetectorRef.current;
    if (!video || !detector || video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
      return;
    }

    try {
      const now = Math.floor(performance.now());
      const ts = now > lastDetectTsRef.current ? now : lastDetectTsRef.current + 1;
      lastDetectTsRef.current = ts;

      const result = detector.detectForVideo(video, ts);
      consecutiveDetectErrorsRef.current = 0;

      const count: number = result?.detections?.length ?? 0;
      setFaceCount(count);

      const currentConfig = configRef.current;
      const absenceEnabled = currentConfig?.absence_detection_enabled !== false;
      const multiFaceEnabled = currentConfig?.multiple_face_detection_enabled !== false;

      // ── No face detected ──────────────────────────────────────────────────
      if (count === 0) {
        if (absenceEnabled && !absenceTimerRef.current) {
          absenceTimerRef.current = setTimeout(() => {
            reportEvent("FACE_ABSENT", "HIGH", "No face detected in camera view for an extended period");
            absenceTimerRef.current = null;
          }, ABSENCE_GRACE_PERIOD_MS);
        }
        // Cancel multi-face timer
        if (multiFaceTimerRef.current) {
          clearTimeout(multiFaceTimerRef.current);
          multiFaceTimerRef.current = null;
        }
      } else {
        // Face present — cancel absence timer
        if (absenceTimerRef.current) {
          clearTimeout(absenceTimerRef.current);
          absenceTimerRef.current = null;
        }
      }

      // ── Multiple faces ────────────────────────────────────────────────────
      if (count > 1 && multiFaceEnabled) {
        if (!multiFaceTimerRef.current) {
          multiFaceTimerRef.current = setTimeout(() => {
            reportEvent("MULTIPLE_FACES", "HIGH", `${count} faces detected in camera view`);
            multiFaceTimerRef.current = null;
          }, MULTI_FACE_GRACE_PERIOD_MS);
        }
      } else {
        if (multiFaceTimerRef.current) {
          clearTimeout(multiFaceTimerRef.current);
          multiFaceTimerRef.current = null;
        }
      }
    } catch (err) {
      consecutiveDetectErrorsRef.current += 1;
      if (consecutiveDetectErrorsRef.current === 1 || consecutiveDetectErrorsRef.current % 5 === 0) {
        console.warn("[Proctoring] Face detection frame error:", err);
      }
      if (
        consecutiveDetectErrorsRef.current >= 3 &&
        delegateRef.current === "GPU" &&
        !reinitializingDetectorRef.current
      ) {
        reinitializingDetectorRef.current = true;
        initFaceDetector(["CPU"]).finally(() => {
          reinitializingDetectorRef.current = false;
        });
      }
    }
  }, [attachStreamToVideo, initFaceDetector, reportEvent]);

  // ── Camera setup & Local Video Recording ───────────────────────────────────

  const startCamera = useCallback(async () => {
    const requestWithAudioFallback = async (): Promise<MediaStream> => {
      try {
        return await navigator.mediaDevices.getUserMedia({
          video: { width: 480, height: 360, facingMode: "user" },
          audio: true,
        });
      } catch (err: any) {
        // Retry once if webcam is still releasing from PreInterviewCheck, or fall back to video-only if mic fails
        if (err?.name === "NotReadableError" || err?.name === "AbortError") {
          await new Promise((r) => setTimeout(r, 350));
          try {
            return await navigator.mediaDevices.getUserMedia({
              video: { width: 480, height: 360, facingMode: "user" },
              audio: true,
            });
          } catch {
            // Fall through to video-only
          }
        }
        if (err?.name !== "NotAllowedError") {
          return await navigator.mediaDevices.getUserMedia({
            video: { width: 480, height: 360, facingMode: "user" },
            audio: false,
          });
        }
        // Check if video-only works when mic permission was the blocker
        return await navigator.mediaDevices.getUserMedia({
          video: { width: 480, height: 360, facingMode: "user" },
          audio: false,
        });
      }
    };

    try {
      const stream = await requestWithAudioFallback();
      if (!activeRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = stream;
      attachStreamToVideo();

      setCameraReady(true);
      setCameraError(null);

      // Start recording media stream for proctoring audit
      try {
        recordedChunksRef.current = [];
        stopRecorderPromiseRef.current = null;
        const hasAudioTrack = stream.getAudioTracks().length > 0;
        let mimeType = "video/webm";
        if (hasAudioTrack && MediaRecorder.isTypeSupported("video/webm;codecs=vp8,opus")) {
          mimeType = "video/webm;codecs=vp8,opus";
        } else if (MediaRecorder.isTypeSupported("video/webm;codecs=vp8")) {
          mimeType = "video/webm;codecs=vp8";
        } else if (MediaRecorder.isTypeSupported("video/webm")) {
          mimeType = "video/webm";
        } else if (MediaRecorder.isTypeSupported("video/mp4")) {
          mimeType = "video/mp4";
        }
        recorderMimeTypeRef.current = mimeType;
        let recorder: MediaRecorder;
        try {
          recorder = new MediaRecorder(stream, {
            ...(mimeType ? { mimeType } : {}),
            videoBitsPerSecond: 250000,
            ...(hasAudioTrack ? { audioBitsPerSecond: 64000 } : {}),
          });
        } catch {
          try {
            recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
          } catch {
            recorder = new MediaRecorder(stream);
          }
        }
        recorder.ondataavailable = (e) => {
          if (e.data && e.data.size > 0) {
            recordedChunksRef.current.push(e.data);
          }
        };
        recorder.start(1000); // 1-second chunks
        recordingStartedAtRef.current = Date.now();
        mediaRecorderRef.current = recorder;
      } catch (recErr) {
        console.warn("[Proctoring] MediaRecorder init failed:", recErr);
      }

      // Camera disconnect detection
      stream.getVideoTracks().forEach((track) => {
        track.addEventListener("ended", () => {
          if (!activeRef.current) return;
          setCameraReady(false);
          if (configRef.current?.camera_disconnect_detection_enabled !== false) {
            reportEvent("CAMERA_DISCONNECT", "HIGH", "Camera stream was disconnected or revoked");
          }
        });
      });
    } catch (err: any) {
      const msg =
        err?.name === "NotAllowedError"
          ? "Camera permission was denied"
          : err?.name === "NotFoundError"
          ? "No camera device found"
          : "Failed to access camera";
      setCameraError(msg);
      setCameraReady(false);

      if (err?.name === "NotAllowedError") {
        reportEvent("CAMERA_PERMISSION_REVOKED", "CRITICAL", "Camera permission denied or revoked by candidate");
      }
    }
  }, [attachStreamToVideo, reportEvent]);

  // ── Browser event listeners ────────────────────────────────────────────────

  const handleVisibilityChange = useCallback(() => {
    if (document.hidden && configRef.current?.tab_switch_detection_enabled !== false) {
      reportEvent("TAB_SWITCH", "HIGH", "Candidate switched to another browser tab or minimized the window");
    } else if (!document.hidden) {
      // Re-bind stream and resume play if video element was paused by browser tab-suspension
      if (videoRef.current && streamRef.current) {
        if (!videoRef.current.srcObject) {
          videoRef.current.srcObject = streamRef.current;
        }
        videoRef.current.play().catch(() => {});
      }
    }
  }, [reportEvent]);

  const handleWindowBlur = useCallback(() => {
    // If window is blurred (e.g. system notification or browser window resize/subtitles popup),
    // only flag if the document is actually marked hidden or inactive. If document is visible,
    // candidate is still looking at the active screen.
    if (document.hidden && configRef.current?.window_focus_detection_enabled !== false) {
      reportEvent("WINDOW_BLUR", "MEDIUM", "Browser window lost focus — candidate may have switched to another application");
    }
  }, [reportEvent]);

  const handleFullscreenChange = useCallback(() => {
    // Guard: ignore fullscreen exits when proctoring is not active (e.g. post-submit browser auto-exit)
    if (!activeRef.current) return;
    if (!document.fullscreenElement && configRef.current?.fullscreen_detection_enabled !== false) {
      reportEvent("FULLSCREEN_EXIT", "LOW", "Candidate exited fullscreen mode");
    }
  }, [reportEvent]);

  const finalizeMediaRecorder = useCallback((): Promise<Blob | null> => {
    if (stopRecorderPromiseRef.current) {
      return stopRecorderPromiseRef.current;
    }

    const recorder = mediaRecorderRef.current;
    const buildBlob = (): Blob | null => {
      if (recordedChunksRef.current.length === 0) return null;
      return new Blob(recordedChunksRef.current, { type: recorderMimeTypeRef.current || "video/webm" });
    };

    if (!recorder || recorder.state === "inactive") {
      return Promise.resolve(buildBlob());
    }

    const promise = new Promise<Blob | null>((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        resolve(buildBlob());
      };

      const timeoutId = setTimeout(finish, 2000);

      recorder.addEventListener(
        "stop",
        () => {
          clearTimeout(timeoutId);
          finish();
        },
        { once: true }
      );

      try {
        recorder.requestData?.();
      } catch {
        // Ignore if recorder has no buffered data to flush
      }

      try {
        recorder.stop();
      } catch (_) {
        clearTimeout(timeoutId);
        finish();
      }
    });

    stopRecorderPromiseRef.current = promise;
    return promise;
  }, []);

  // ── Start / Stop ───────────────────────────────────────────────────────────

  const startProctoring = useCallback(async () => {
    if (!enabled) return;
    if (activeRef.current || startingRef.current) {
      attachStreamToVideo();
      return;
    }
    startingRef.current = true;
    activeRef.current = true;

    try {
      // Register browser event listeners immediately
      document.addEventListener("visibilitychange", handleVisibilityChange);
      window.addEventListener("blur", handleWindowBlur);
      document.addEventListener("fullscreenchange", handleFullscreenChange);

      await startCamera();
      if (!activeRef.current) return;

      await initFaceDetector();
      if (!activeRef.current) return;

      attachStreamToVideo();

      // Start face detection interval
      if (!faceIntervalRef.current) {
        faceIntervalRef.current = setInterval(runFaceDetection, FACE_DETECTION_INTERVAL_MS);
      }
    } finally {
      startingRef.current = false;
    }
  }, [enabled, attachStreamToVideo, startCamera, initFaceDetector, runFaceDetection, handleVisibilityChange, handleWindowBlur, handleFullscreenChange]);

  const stopProctoring = useCallback(() => {
    activeRef.current = false;
    sessionIdRef.current = null;
    inviteTokenRef.current = null;

    // Exit fullscreen first (before removing listeners) so the browser's
    // automatic fullscreen-exit does not fire our FULLSCREEN_EXIT handler.
    // We already set activeRef=false above so the handler is a no-op even if it fires.
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }

    // Stop face detection
    if (faceIntervalRef.current) {
      clearInterval(faceIntervalRef.current);
      faceIntervalRef.current = null;
    }
    if (absenceTimerRef.current) {
      clearTimeout(absenceTimerRef.current);
      absenceTimerRef.current = null;
    }
    if (multiFaceTimerRef.current) {
      clearTimeout(multiFaceTimerRef.current);
      multiFaceTimerRef.current = null;
    }

    // Stop media recorder cleanly before stopping tracks so final chunk flushes
    void finalizeMediaRecorder();

    // Stop camera stream
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;

    // Remove browser event listeners
    document.removeEventListener("visibilitychange", handleVisibilityChange);
    window.removeEventListener("blur", handleWindowBlur);
    document.removeEventListener("fullscreenchange", handleFullscreenChange);
  }, [finalizeMediaRecorder, handleVisibilityChange, handleWindowBlur, handleFullscreenChange]);

  stopProctoringRef.current = stopProctoring;

  const getRecordedVideoBlob = useCallback(async (): Promise<Blob | null> => {
    try {
      return await finalizeMediaRecorder();
    } catch (e) {
      console.warn("[Proctoring] getRecordedVideoBlob error:", e);
      return recordedChunksRef.current.length > 0
        ? new Blob(recordedChunksRef.current, { type: recorderMimeTypeRef.current || "video/webm" })
        : null;
    }
  }, [finalizeMediaRecorder]);

  // Ensure stream binds to <video> whenever overlay mounts after camera started
  useEffect(() => {
    if (cameraReady) {
      attachStreamToVideo();
    }
  }, [cameraReady, attachStreamToVideo]);

  // ── Cleanup on unmount ─────────────────────────────────────────────────────

  useEffect(() => {
    return () => {
      stopProctoring();
      faceDetectorRef.current?.close?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return {
    cameraReady,
    cameraError,
    faceCount,
    warningCount,
    isTerminated,
    terminationReason,
    videoRef,
    startProctoring,
    stopProctoring,
    getRecordedVideoBlob,
  };
}
