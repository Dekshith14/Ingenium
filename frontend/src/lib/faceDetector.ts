/**
 * Shared MediaPipe FaceDetector loader with local-first WASM resolution
 * and automatic GPU -> CPU delegate fallback.
 */

const WASM_SOURCES = [
  "/mediapipe/wasm",
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.1.1/wasm",
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm",
];

const MODEL_ASSET_PATH =
  "https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite";

export interface FaceDetectorInitOptions {
  runningMode: "VIDEO" | "IMAGE";
  minDetectionConfidence?: number;
  delegates?: ReadonlyArray<"GPU" | "CPU">;
}

export async function createResilientFaceDetector(
  options: FaceDetectorInitOptions
): Promise<{ detector: any; delegate: "GPU" | "CPU" }> {
  const { FaceDetector, FilesetResolver } = await import("@mediapipe/tasks-vision");
  const delegates = options.delegates ?? (["GPU", "CPU"] as const);

  let lastError: unknown = null;

  for (const wasmBase of WASM_SOURCES) {
    try {
      const vision = await FilesetResolver.forVisionTasks(wasmBase);
      for (const delegate of delegates) {
        try {
          const detector = await FaceDetector.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: MODEL_ASSET_PATH,
              delegate,
            },
            runningMode: options.runningMode,
            minDetectionConfidence: options.minDetectionConfidence ?? 0.5,
          });
          return { detector, delegate };
        } catch (delegateErr) {
          lastError = delegateErr;
          console.warn(`[Proctoring] FaceDetector init failed with delegate=${delegate} (${wasmBase}):`, delegateErr);
        }
      }
    } catch (wasmErr) {
      lastError = wasmErr;
      console.warn(`[Proctoring] Failed loading MediaPipe WASM from ${wasmBase}:`, wasmErr);
    }
  }

  throw lastError ?? new Error("Unable to initialize MediaPipe FaceDetector");
}
