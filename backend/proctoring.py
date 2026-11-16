import asyncio
import base64
import cv2
import numpy as np
import mediapipe as mp
from fastapi import APIRouter, WebSocket, WebSocketDisconnect, UploadFile, File, HTTPException, Form, Depends
from typing import Dict, Any, Optional
import os
import uuid
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from config import settings
from database import get_db
from models import Interview
import boto3
from botocore.client import Config
from logging_config import logger as log

router = APIRouter()

# Initialize MediaPipe Solutions
import mediapipe as mp
mp_face_mesh = mp.solutions.face_mesh
mp_face_detection = mp.solutions.face_detection
from ultralytics import YOLO

# Load YOLO model once at startup
# Load YOLO model once at startup - Using 's' (small) instead of 'n' (nano) for better accuracy
yolo_model = YOLO("yolov8s.pt")

class ProctoringManager:
    def __init__(self):
        # Maps connection (or interview_id) to strike state
        # { "interview_id": {"warnings": 0, "consecutive_no_face": 0, "consecutive_multi_face": 0} }
        self.sessions = {}

    def get_session(self, session_id: str) -> Dict[str, Any]:
        if session_id not in self.sessions:
            self.sessions[session_id] = {
                "warnings": 0,
                "consecutive_no_face": 0,
                "consecutive_multi_face": 0,
                "consecutive_look_away": 0,
                # V2.0 Smooth States
                "smooth_nose_x": None,
                "smooth_nose_y": None,
                "alpha": 0.4 # Smoothing factor (EMA)
            }
        return self.sessions[session_id]

    def record_violation(self, session_id: str, reason: str = None) -> Dict[str, Any]:
        """Strict 3-strike violation system (No Reset)."""
        session = self.get_session(session_id)
        session["warnings"] += 1
        strikes = session["warnings"]
        
        status = "warning"
        message = reason or "Violation detected. Please ensure your face is clearly visible."
        
        if strikes == 1:
            message = f"Warning: {message}"
        elif strikes == 2:
            status = "final_warning"
            message = "Final Warning: Maintain attention. Another violation will terminate your interview."
        elif strikes >= 3:
            status = "terminate"
            message = "Interview Terminated: Repeated proctoring violations detected."
            
        return {"status": status, "strikes": strikes, "message": message}

manager = ProctoringManager()

@router.websocket("/api/ws/face-monitor")
async def face_monitor_websocket(websocket: WebSocket, interview_id: Optional[str] = None):
    await websocket.accept()
    session_id = interview_id or str(uuid.uuid4())
    manager.get_session(session_id) # init

    # Face Mesh for attention monitoring (cpu-friendly, no heavy refinement)
    with mp_face_mesh.FaceMesh(
        max_num_faces=2,
        refine_landmarks=True,
        min_detection_confidence=0.5,
        min_tracking_confidence=0.5
    ) as face_mesh:
        try:
            while True:
                data = await websocket.receive_text()
                if not data: continue
                
                if "," in data:
                    b64_data = data.split(",")[1]
                else:
                    b64_data = data
                
                state = manager.get_session(session_id)
                try:
                    import json
                    try:
                        payload = json.loads(data)
                        b64_image = payload.get("image", "")
                        signals = payload.get("signals", {})
                        frontend_strikes = signals.get("strikes", 0)
                        
                        # Sync strike count from frontend if it's higher
                        state = manager.get_session(session_id)
                        if frontend_strikes > state["warnings"]:
                            state["warnings"] = frontend_strikes
                            
                    except (json.JSONDecodeError, TypeError):
                        # Fallback for raw legacy data
                        if "," in data:
                            b64_image = data.split(",")[1]
                        else:
                            b64_image = data
                        signals = {}

                    if not b64_image: continue
                    
                    img_bytes = base64.b64decode(b64_image.split(",")[-1] if "," in b64_image else b64_image)
                    np_arr = np.frombuffer(img_bytes, np.uint8)
                    img = cv2.imdecode(np_arr, cv2.IMREAD_COLOR)
                    if img is None: continue
                    
                    h, w, _ = img.shape
                    img_rgb = cv2.cvtColor(img, cv2.COLOR_BGR2RGB)
                    results = face_mesh.process(img_rgb)
                    
                    face_count = 0
                    look_away = False
                    
                    if results.multi_face_landmarks:
                        face_count = len(results.multi_face_landmarks)
                        
                        if face_count == 1:
                            # Backend also maintains its own attention monitoring as a fallback/check
                            face_lms = results.multi_face_landmarks[0].landmark
                            nose = face_lms[1]
                            l_eye = face_lms[33]
                            r_eye = face_lms[263]
                            
                            eye_dist = abs(r_eye.x - l_eye.x)
                            if eye_dist > 0:
                                relative_nose_x = (nose.x - l_eye.x) / eye_dist
                                relative_nose_y = (nose.y - l_eye.y) / eye_dist
                                
                                if state["smooth_nose_x"] is None:
                                    state["smooth_nose_x"] = relative_nose_x
                                    state["smooth_nose_y"] = relative_nose_y
                                else:
                                    alpha = state["alpha"]
                                    state["smooth_nose_x"] = (alpha * relative_nose_x) + (1 - alpha) * state["smooth_nose_x"]
                                    state["smooth_nose_y"] = (alpha * relative_nose_y) + (1 - alpha) * state["smooth_nose_y"]

                                snx = state["smooth_nose_x"]
                                sny = state["smooth_nose_y"]

                                if snx < 0.32 or snx > 0.68 or sny > 1.3:
                                    look_away = True

                                # Iris-Based Gaze Refinement check (Backend)
                                if len(face_lms) > 473:
                                    l_iris = face_lms[468]
                                    r_iris = face_lms[473]
                                    iris_center_x = (l_iris.x + r_iris.x) / 2
                                    if abs(iris_center_x - nose.x) > 0.08:
                                        look_away = True

                    response = {"face_count": face_count, "status": "normal", "message": "Monitoring active"}

                    # --- Strike Logic ---
                    if face_count == 1:
                        state["consecutive_no_face"] = 0
                        state["consecutive_multi_face"] = 0
                        
                        if look_away:
                            state["consecutive_look_away"] += 1
                            if state["consecutive_look_away"] >= 3: # Reduced from 5 for responsiveness
                                violation = manager.record_violation(session_id, "Please maintain focus on the screen")
                                response.update(violation)
                                state["consecutive_look_away"] = 0
                        else:
                            state["consecutive_look_away"] = 0
                            
                    elif face_count == 0:
                        state["consecutive_no_face"] += 1
                        if state["consecutive_no_face"] >= 3: # Reduced from 5 for consistency
                            violation = manager.record_violation(session_id, "Face not detected")
                            response.update(violation)
                            state["consecutive_no_face"] = 0
                            
                    elif face_count > 1:
                        state["consecutive_multi_face"] += 1
                        if state["consecutive_multi_face"] >= 3:
                            violation = manager.record_violation(session_id, "Multiple people detected")
                            response.update(violation)
                            state["consecutive_multi_face"] = 0

                    # Final sync: if frontend says status is cheating, ensure backend knows
                    # 🔑 Threshold is strictly 3 strikes now
                    if signals.get("status") == "CHEATING_DETECTED" or state["warnings"] >= 3:
                        response["status"] = "terminate"
                        response["message"] = "Interview Terminated: Proctoring violations detected."

                    await websocket.send_json(response)

                    
                except Exception as e:
                    print(f"Face processing error: {e}")
                    # Keep connection alive despite bad frame
                    pass

        except WebSocketDisconnect:
            print(f"WebSocket closed for session {session_id}")



@router.post("/api/upload-video")
async def upload_video(
    video: UploadFile = File(...),
    interview_id: str = Form(...),
    db: AsyncSession = Depends(get_db)
):
    """
    Upload interview recording to private AWS S3.
    """
    try:
        i_id = uuid.UUID(interview_id)
    except ValueError:
        raise HTTPException(400, "Invalid interview_id")

    res = await db.execute(select(Interview).where(Interview.id == i_id))
    interview = res.scalar_one_or_none()
    if not interview:
        raise HTTPException(404, "Interview not found")

    ext = "webm"
    if video.filename and "." in video.filename:
        ext = video.filename.rsplit(".", 1)[-1].lower()

    # ── Hard size guard (200 MB) ───────────────────────────────────────────────
    MAX_UPLOAD_BYTES = 200 * 1024 * 1024  # 200 MB
    video_bytes = await video.read()
    if len(video_bytes) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            413,
            detail=f"Video too large ({len(video_bytes) // (1024*1024)} MB). Maximum is 200 MB. "
                   "Interview recording is compressed automatically — this should not happen in normal use."
        )
    print(f"[Upload] File size: {len(video_bytes) / (1024*1024):.1f} MB")

    # ── Upload to private S3 bucket (streaming via multipart) ─────────────────
    s3_key = f"interviews/{interview_id}/recording.{ext}"

    try:
        import io
        from boto3.s3.transfer import TransferConfig

        aws_region = settings.AWS_REGION if settings.AWS_REGION else "ap-south-1"
        s3_client = boto3.client(
            "s3",
            region_name=aws_region,
            endpoint_url=f"https://s3.{aws_region}.amazonaws.com",
            config=Config(signature_version="s3v4")
        )

        transfer_cfg = TransferConfig(
            multipart_threshold=8 * 1024 * 1024,
            max_concurrency=5,
            multipart_chunksize=8 * 1024 * 1024,
            use_threads=True,
        )

        file_obj = io.BytesIO(video_bytes)

        loop = asyncio.get_running_loop()
        await loop.run_in_executor(
            None,
            lambda: s3_client.upload_fileobj(
                file_obj,
                settings.S3_BUCKET_NAME,
                s3_key,
                ExtraArgs={"ContentType": "video/webm"},
                Config=transfer_cfg,
            )
        )

        interview.video_url = f"s3://{s3_key}"
        await db.commit()

        print(f"[Upload] S3 success: s3://{settings.S3_BUCKET_NAME}/{s3_key}")
        return {
            "message": "Video uploaded to S3 successfully",
            "video_key": s3_key,
            "private": True
        }

    except Exception as e:
        print(f"!!! S3 Upload Error: {e}")
        raise HTTPException(500, f"S3 upload failed: {str(e)}")

@router.post("/api/detect-object")
async def detect_object(image: str = Form(...)):
    """
    YOLOv8 Object Detection Endpoint.
    """
    try:
        # Decode base64 image
        if "," in image:
            header, encoded = image.split(",", 1)
        else:
            encoded = image
            
        img_bytes = base64.b64decode(encoded)
        np_arr = np.frombuffer(img_bytes, np.uint8)
        img = cv2.imdecode(np_arr, cv2.IMREAD_COLOR)
        
        if img is None:
            raise HTTPException(status_code=400, detail="Invalid image data")

        # Run YOLO detection with a lower base threshold
        results = yolo_model(img, conf=0.20, verbose=False) # Lowered to catch 'potential' bottles better
        
        detections = []
        potential_bottles = False
        img_h, img_w = img.shape[:2]
        
        # First pass: check for inhibitors (bottles, cups, etc.)
        for result in results:
            for box in result.boxes:
                label = yolo_model.names[int(box.cls[0])]
                confidence = float(box.conf[0])
                if label in ["bottle", "cup", "vase", "suitcase", "backpack"] and confidence > 0.2:
                    potential_bottles = True
                    break
        
        # Second pass: gather detections with strict rules
        for result in results:
            for box in result.boxes:
                label = yolo_model.names[int(box.cls[0])]
                confidence = float(box.conf[0])
                
                # Get bounding box info
                x1, y1, x2, y2 = box.xyxy[0]
                box_h = y2 - y1
                box_w = x2 - x1
                
                # Skip items we definitely don't want to strike for
                if label in ["bottle", "cup", "vase", "chair", "potted plant", "suitcase", "backpack"]:
                    continue
                
                if label in ["cell phone", "remote"]:
                    # Rule 1: Confidence threshold - lowered for better responsiveness with YOLOv8s
                    # 0.45 is usually very accurate for phones
                    required_conf = 0.55 if potential_bottles else 0.45
                    
                    if confidence < required_conf:
                        continue
                        
                    # Rule 2: Size check.
                    # Increased limit to 0.45 to allow phones held slightly closer to camera
                    if box_h > (img_h * 0.45):
                        log.info(f"PROCTORING: Rejected {label} due to excessive size (likely bottle): {box_h/img_h:.2f}")
                        continue

                    # Log detections for debugging
                    log.info(f"PROCTORING: Valid {label} detected: {confidence:.2f} (size: {box_h/img_h:.2f})")

                detections.append({
                    "label": label,
                    "confidence": confidence
                })
        
        if detections:
            log.info(f"YOLO Object Detection Result: {detections}")
            
        return {"detections": detections}

    except Exception as e:
        print(f"Object detection error: {e}")
        return {"detections": [], "error": str(e)}
