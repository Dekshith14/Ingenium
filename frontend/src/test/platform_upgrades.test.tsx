import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import React from "react";

const mockCompareInterviews = vi.fn();
const mockGetInterviews = vi.fn();
const mockGetProctoringSession = vi.fn();
const mockGetProctoringEvents = vi.fn();
const mockGetTeamMembers = vi.fn();
const mockInviteTeamMember = vi.fn();
const mockAddTeamMember = vi.fn();
const mockRemoveTeamMember = vi.fn();

vi.mock("@/lib/api", () => ({
  compareInterviews: (...args: unknown[]) => mockCompareInterviews(...args),
  getInterviews: (...args: unknown[]) => mockGetInterviews(...args),
  getProctoringSession: (...args: unknown[]) => mockGetProctoringSession(...args),
  getProctoringEvents: (...args: unknown[]) => mockGetProctoringEvents(...args),
  getTeamMembers: (...args: unknown[]) => mockGetTeamMembers(...args),
  inviteTeamMember: (...args: unknown[]) => mockInviteTeamMember(...args),
  addTeamMember: (...args: unknown[]) => mockAddTeamMember(...args),
  removeTeamMember: (...args: unknown[]) => mockRemoveTeamMember(...args),
  requestPasswordReset: vi.fn(),
}));

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({
    user: { id: "recruiter-1", email: "recruiter@example.com", user_metadata: { full_name: "Recruiter" } },
    session: { access_token: "jwt-1" },
    loading: false,
    signIn: vi.fn(),
    acceptInvite: vi.fn().mockResolvedValue({ error: null }),
    resetPassword: vi.fn().mockResolvedValue({ error: null }),
    signOut: vi.fn(),
  }),
}));

vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

vi.mock("@/hooks/useAuthorizedVideoUrl", () => ({
  useAuthorizedVideoUrl: () => ({ src: "blob:mock-video", fetchError: false }),
}));

if (typeof globalThis.ResizeObserver === "undefined") {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

import { IntegrityReport } from "@/components/interview/IntegrityReport";
import { VideoPlaybackCard } from "@/components/interview/VideoPlaybackCard";
import Compare from "@/pages/Compare";
import Auth from "@/pages/Auth";
import { TeamAccessModal } from "@/components/portal/TeamAccessModal";

describe("Platform Upgrade Regressions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("IntegrityReport renders timestamp jump button & snapshot and invokes onJumpToTimestamp", async () => {
    mockGetProctoringSession.mockResolvedValue({
      id: "sess-jump-1",
      interview_id: "iv-jump-1",
      status: "completed",
      warning_count: 1,
      max_warnings: 3,
      candidate_name: "Ada Lovelace",
    });
    mockGetProctoringEvents.mockResolvedValue([
      {
        id: "evt-1",
        session_id: "sess-jump-1",
        event_type: "FACE_ABSENT",
        severity: "HIGH",
        description: "Face absent for 3s",
        warning_number: 1,
        review_status: "RECORDED",
        created_at: "2026-12-12T10:01:24Z",
        metadata: {
          video_offset_seconds: 84,
          evidence_snapshot: "data:image/jpeg;base64,/9j/4AAQSkZJRg==",
        },
      },
    ]);

    const onJump = vi.fn();
    render(
      <IntegrityReport
        interviewId="iv-jump-1"
        proctoringEnabled={true}
        videoUrl="/rest/v1/proctoring/video/iv-jump-1"
        onJumpToTimestamp={onJump}
      />
    );

    const jumpBtn = await screen.findByText(/Jump 01:24/i);
    expect(jumpBtn).toBeInTheDocument();
    expect(screen.getByAltText(/Incident snapshot \(FACE_ABSENT\)/i)).toBeInTheDocument();

    fireEvent.click(jumpBtn);
    expect(onJump).toHaveBeenCalledWith(84);
  });

  it("VideoPlaybackCard updates video currentTime when seekRequest changes", () => {
    const { container, rerender } = render(
      <VideoPlaybackCard
        interviewId="iv-seek-1"
        videoUrl="/rest/v1/proctoring/video/iv-seek-1"
        seekRequest={null}
      />
    );

    const videoEl = container.querySelector("video") as HTMLVideoElement;
    expect(videoEl).toBeTruthy();
    videoEl.play = vi.fn().mockResolvedValue(undefined);

    rerender(
      <VideoPlaybackCard
        interviewId="iv-seek-1"
        videoUrl="/rest/v1/proctoring/video/iv-seek-1"
        seekRequest={{ seconds: 84, nonce: 1 }}
      />
    );

    expect(videoEl.currentTime).toBe(84);
  });

  it("Compare page renders candidate scores, coding pass rates, and cohort winners", async () => {
    mockGetInterviews.mockResolvedValue([]);
    mockCompareInterviews.mockResolvedValue({
      count: 2,
      candidates: [
        {
          id: "iv-1",
          candidate_name: "Alice",
          candidate_email: "alice@example.com",
          job_role: "Backend Engineer",
          status: "completed",
          current_round: "coding",
          overall_score: 88,
          technical_score: 90,
          coding_score: 85,
          behavioral_score: 86,
          ai_recommendation: "strongly_recommend",
          duration_seconds: 1200,
          passing_score_cutoff: 60,
          passed_cutoff: true,
          categories: {},
          strengths: ["Distributed systems"],
          weaknesses: [],
          summary: "Strong systems engineer",
          proctoring: { warning_count: 0, max_warnings: 3, status: "completed" },
          coding: {
            challenges_submitted: 1,
            passed_test_cases: 2,
            total_test_cases: 3,
            pass_rate: 67,
            avg_score: 67,
          },
        },
        {
          id: "iv-2",
          candidate_name: "Bob",
          candidate_email: "bob@example.com",
          job_role: "Backend Engineer",
          status: "flagged",
          current_round: "technical",
          overall_score: 52,
          technical_score: 55,
          coding_score: 40,
          behavioral_score: 60,
          ai_recommendation: "not_recommend",
          duration_seconds: 900,
          passing_score_cutoff: 60,
          passed_cutoff: false,
          categories: {},
          strengths: [],
          weaknesses: ["Edge cases"],
          summary: "Needs practice",
          proctoring: { warning_count: 2, max_warnings: 3, status: "terminated_violation" },
          coding: {
            challenges_submitted: 1,
            passed_test_cases: 1,
            total_test_cases: 3,
            pass_rate: 33,
            avg_score: 33,
          },
        },
      ],
      cohort_summary: {
        average_overall_score: 70,
        highest_overall_id: "iv-1",
        highest_technical_id: "iv-1",
        highest_coding_id: "iv-1",
        lowest_warnings_id: "iv-1",
      },
    });

    render(
      <MemoryRouter initialEntries={["/compare?ids=iv-1,iv-2"]}>
        <Compare />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Candidate Comparison Matrix")).toBeInTheDocument();
    });

    expect(screen.getByText("88%")).toBeInTheDocument();
    expect(screen.getByText("2/3 Tests")).toBeInTheDocument();
    expect(screen.getByText(/0 \/ 3 strikes/i)).toBeInTheDocument();
    expect(screen.getByText(/2 \/ 3 strikes/i)).toBeInTheDocument();
    expect(screen.getByText("70%")).toBeInTheDocument();
  });

  it("Auth page hides public signup link and activates accept-invite flow from URL token", () => {
    render(
      <MemoryRouter initialEntries={["/auth"]}>
        <Auth />
      </MemoryRouter>
    );

    expect(screen.getByText("Recruiter Sign In")).toBeInTheDocument();
    expect(screen.queryByText(/Don't have an account/i)).not.toBeInTheDocument();

    render(
      <MemoryRouter initialEntries={["/auth?mode=accept-invite&token=tok-123&email=invited@corp.io"]}>
        <Auth />
      </MemoryRouter>
    );

    expect(screen.getByText("Accept Team Invitation")).toBeInTheDocument();
    expect(screen.getByDisplayValue("invited@corp.io")).toBeInTheDocument();
  });

  it("TeamAccessModal generates invite link and supports adding portal member directly", async () => {
    mockGetTeamMembers.mockResolvedValue([
      { id: "recruiter-1", email: "recruiter@example.com", full_name: "Recruiter", role: "admin" },
    ]);
    mockInviteTeamMember.mockResolvedValue({
      email: "newbie@corp.io",
      role: "recruiter",
      invite_link: "http://localhost:8080/auth?mode=accept-invite&token=abc&email=newbie@corp.io",
      email_configured: false,
      email_dispatched: false,
      message: "Invitation link generated.",
    });

    render(<TeamAccessModal open={true} onOpenChange={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText("Portal Access & Team Management")).toBeInTheDocument();
    });

    fireEvent.change(screen.getByPlaceholderText("teammate@company.com"), {
      target: { value: "newbie@corp.io" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Create Invite Link & Email/i }));

    await waitFor(() => {
      expect(mockInviteTeamMember).toHaveBeenCalledWith(
        expect.objectContaining({ email: "newbie@corp.io", role: "recruiter" })
      );
      expect(
        screen.getByDisplayValue("http://localhost:8080/auth?mode=accept-invite&token=abc&email=newbie@corp.io")
      ).toBeInTheDocument();
    });
  });
});
