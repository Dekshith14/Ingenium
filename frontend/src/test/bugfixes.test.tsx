import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, fireEvent, act } from "@testing-library/react";
import React from "react";

// ── Mocks ────────────────────────────────────────────────────────────────────

const mockGetProctoringSession = vi.fn();
const mockGetProctoringEvents = vi.fn();
const mockRecordProctoringEvent = vi.fn();
const mockSendInterviewMessage = vi.fn();

vi.mock("@/lib/api", () => ({
  getProctoringSession: (...args: unknown[]) => mockGetProctoringSession(...args),
  getProctoringEvents: (...args: unknown[]) => mockGetProctoringEvents(...args),
  recordProctoringEvent: (...args: unknown[]) => mockRecordProctoringEvent(...args),
  sendInterviewMessage: (...args: unknown[]) => mockSendInterviewMessage(...args),
}));

vi.mock("@/hooks/useAuthorizedVideoUrl", () => ({
  useAuthorizedVideoUrl: () => ({ src: "blob:mock-video", fetchError: false }),
}));

const mockCreateResilientFaceDetector = vi.fn();
vi.mock("@/lib/faceDetector", () => ({
  createResilientFaceDetector: (...args: unknown[]) => mockCreateResilientFaceDetector(...args),
}));

vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

import { IntegrityReport } from "@/components/interview/IntegrityReport";
import VoiceInterviewAgent from "@/components/interview/VoiceInterviewAgent";
import { useProctoringEngine } from "@/hooks/useProctoringEngine";
import { VideoPlaybackCard } from "@/components/interview/VideoPlaybackCard";
import { ExecutiveDossier } from "@/components/interview/ExecutiveDossier";

// ── 1. IntegrityReport Hook Order Fix ────────────────────────────────────────

describe("IntegrityReport", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders cleanly from loading to loaded when proctoringEnabled and videoUrl are set (no hook-order crash)", async () => {
    mockGetProctoringSession.mockResolvedValueOnce({
      id: "sess-1",
      status: "completed",
      warning_count: 1,
      max_warnings: 3,
      candidate_name: "Alice",
    });
    mockGetProctoringEvents.mockResolvedValueOnce([
      {
        id: "evt-1",
        event_type: "FACE_ABSENT",
        severity: "HIGH",
        description: "No face detected",
        warning_number: 1,
        created_at: new Date().toISOString(),
      },
    ]);

    render(
      <IntegrityReport
        interviewId="int-123"
        proctoringEnabled={true}
        videoUrl="/rest/v1/proctoring/video/int-123"
      />
    );

    expect(screen.getByText(/Loading integrity report/i)).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText("Interview Integrity Report")).toBeInTheDocument();
    });

    expect(screen.getByText("1 / 3")).toBeInTheDocument();
    expect(screen.getByText("FACE ABSENT")).toBeInTheDocument();
  });
});

// ── 2. VoiceInterviewAgent End Interview Flow ────────────────────────────────

describe("VoiceInterviewAgent End Interview", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSendInterviewMessage.mockResolvedValue({
      response: "Hello! Tell me about yourself.",
      metadata: { current_question_index: 0, total_questions: 1 },
      shouldAdvance: false,
    });
  });

  it("opens in-app confirmation modal and triggers onComplete when confirmed", async () => {
    const onComplete = vi.fn();
    render(
      <VoiceInterviewAgent
        interviewId="int-1"
        inviteToken="tok-1"
        jobRole="Backend Engineer"
        onAdvance={vi.fn()}
        onComplete={onComplete}
      />
    );

    await waitFor(() => {
      expect(screen.getByText(/Hello! Tell me about yourself/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /End Interview/i }));
    expect(screen.getByText(/End Interview\?/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /End & Submit/i }));
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/Finalizing & submitting your interview/i)).toBeInTheDocument();
  });

  it("ends immediately when End Interview is clicked during closing stage", async () => {
    mockSendInterviewMessage.mockResolvedValueOnce({
      response: "Question 1",
      metadata: { current_question_index: 0, total_questions: 1 },
      shouldAdvance: false,
    });

    const onComplete = vi.fn();
    render(
      <VoiceInterviewAgent
        interviewId="int-1"
        inviteToken="tok-1"
        jobRole="Backend Engineer"
        onAdvance={vi.fn()}
        onComplete={onComplete}
      />
    );

    await waitFor(() => {
      expect(screen.getByText(/Question 1/i)).toBeInTheDocument();
    });

    // Simulate candidate typing and submitting final answer where backend says shouldAdvance=true, nextRound=completed
    mockSendInterviewMessage.mockResolvedValueOnce({
      response: "Thank you for completing the interview.",
      metadata: { current_question_index: 1, total_questions: 1 },
      shouldAdvance: true,
      nextRound: "completed",
    });

    fireEvent.click(screen.getByRole("button", { name: /Type answer instead/i }));
    const textarea = screen.getByPlaceholderText(/Type or edit your response/i);
    fireEvent.change(textarea, { target: { value: "My final detailed answer" } });
    fireEvent.click(screen.getByRole("button", { name: /Submit Answer/i }));

    await waitFor(() => {
      expect(onComplete).toHaveBeenCalledTimes(1);
    });
  });
});

// ── 3. Proctoring Engine Face Absence & Recorder ──────────────────────────────

describe("useProctoringEngine", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();

    const mockTrack = {
      stop: vi.fn(),
      addEventListener: vi.fn(),
    };
    const mockStream = {
      getTracks: () => [mockTrack],
      getVideoTracks: () => [mockTrack],
      getAudioTracks: () => [],
    };

    Object.defineProperty(global.navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: vi.fn().mockResolvedValue(mockStream),
      },
    });

    class MockMediaRecorder {
      state: "inactive" | "recording" = "inactive";
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      private listeners: Record<string, Array<() => void>> = {};
      static isTypeSupported() {
        return true;
      }
      start() {
        this.state = "recording";
      }
      requestData() {
        this.ondataavailable?.({ data: new Blob(["chunk"], { type: "video/webm" }) });
      }
      addEventListener(evt: string, cb: () => void) {
        this.listeners[evt] = this.listeners[evt] || [];
        this.listeners[evt].push(cb);
      }
      stop() {
        this.state = "inactive";
        this.ondataavailable?.({ data: new Blob(["final"], { type: "video/webm" }) });
        (this.listeners["stop"] || []).forEach((cb) => cb());
      }
    }
    (globalThis as unknown as { MediaRecorder: typeof MockMediaRecorder }).MediaRecorder = MockMediaRecorder;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("detects face absence (0 faces) and reports a FACE_ABSENT strike even when video mounts late", async () => {
    const mockDetector = {
      detectForVideo: vi.fn().mockReturnValue({ detections: [] }),
      close: vi.fn(),
    };
    mockCreateResilientFaceDetector.mockResolvedValue({ detector: mockDetector, delegate: "CPU" });
    mockRecordProctoringEvent.mockResolvedValue({
      warning_issued: true,
      warning_count: 1,
      warning_number: 1,
      max_warnings: 3,
      is_terminated: false,
    });

    const onWarning = vi.fn();

    function Harness({ showVideo }: { showVideo: boolean }) {
      const engine = useProctoringEngine({
        sessionId: "sess-proc-1",
        inviteToken: "tok-proc-1",
        config: { absence_detection_enabled: true, face_detection_enabled: true },
        maxWarnings: 3,
        enabled: true,
        onWarning,
      });

      return (
        <div>
          <button onClick={() => engine.startProctoring()}>Start</button>
          <button onClick={() => engine.stopProctoring()}>Stop</button>
          <button onClick={() => void engine.getRecordedVideoBlob()}>GetBlob</button>
          {showVideo && (
            <video
              ref={(el) => {
                (engine.videoRef as React.MutableRefObject<HTMLVideoElement | null>).current = el;
                if (el) {
                  Object.defineProperty(el, "readyState", { configurable: true, value: 4 });
                  Object.defineProperty(el, "videoWidth", { configurable: true, value: 480 });
                  Object.defineProperty(el, "videoHeight", { configurable: true, value: 360 });
                  el.play = vi.fn().mockResolvedValue(undefined);
                }
              }}
            />
          )}
        </div>
      );
    }

    const { rerender } = render(<Harness showVideo={false} />);

    await act(async () => {
      fireEvent.click(screen.getByText("Start"));
      await Promise.resolve();
      await Promise.resolve();
    });

    // Mount <video> AFTER startProctoring() already resolved startCamera()
    rerender(<Harness showVideo={true} />);

    // Advance 1s for interval + 2.5s for absence grace period
    await act(async () => {
      vi.advanceTimersByTime(1100);
      await Promise.resolve();
    });

    await act(async () => {
      vi.advanceTimersByTime(2600);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockRecordProctoringEvent).toHaveBeenCalledWith(
      "sess-proc-1",
      expect.objectContaining({ event_type: "FACE_ABSENT", severity: "HIGH" }),
      "tok-proc-1"
    );
    expect(onWarning).toHaveBeenCalledWith(expect.objectContaining({ eventType: "FACE_ABSENT", warningNumber: 1 }));
  });
});

// ── 4. VideoPlaybackCard Infinity Duration Guard ─────────────────────────────

describe("VideoPlaybackCard", () => {
  it("never displays Infinity:NaN when browser WebM metadata reports duration Infinity", () => {
    const { container } = render(
      <VideoPlaybackCard interviewId="34986731-test" videoUrl="/rest/v1/proctoring/video/34986731-test" />
    );

    const videoEl = container.querySelector("video")!;
    expect(videoEl).toBeTruthy();

    Object.defineProperty(videoEl, "duration", { configurable: true, value: Infinity });
    fireEvent.loadedMetadata(videoEl);

    expect(screen.queryByText(/Infinity|NaN/i)).not.toBeInTheDocument();
    expect(screen.getByText("00:00 / 00:00")).toBeInTheDocument();
  });
});

// ── 5. ExecutiveDossier Real Test Case & Proctoring Rendering ────────────────

describe("ExecutiveDossier", () => {
  it("renders passed_test_cases / total_test_cases and real warning counts", () => {
    render(
      <ExecutiveDossier
        interview={{
          id: "inv-dossier-1",
          candidate_name: "Ada Lovelace",
          job_role: "Backend Engineer",
          created_at: "2026-12-12T10:00:00Z",
          overall_score: 78,
        }}
        evaluation={{
          overall_score: 78,
          summary: "Strong systems knowledge with room to improve edge cases.",
          categories: [{ name: "Algorithms", score: 80, justification: "Clean approach" }],
          strengths: ["Clear problem decomposition"],
          weaknesses: ["Missed empty array edge case"],
        }}
        codingResults={[
          {
            question_title: "Two Sum",
            language: "python",
            score: 67,
            passed_test_cases: 2,
            total_test_cases: 3,
          },
        ]}
        integrityData={{
          warning_count: 2,
          status: "terminated_violation",
        }}
      />
    );

    expect(screen.getByText("2/3 Tests")).toBeInTheDocument();
    expect(screen.getByText("2 Strikes")).toBeInTheDocument();
    expect(screen.getByText("Terminated (Violation)")).toBeInTheDocument();
  });
});
