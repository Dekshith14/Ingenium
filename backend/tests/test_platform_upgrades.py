import asyncio
import os
import sys
import unittest
import uuid
from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from fastapi import HTTPException  # type: ignore
from fastapi.security import HTTPAuthorizationCredentials  # type: ignore
from fastapi.testclient import TestClient  # type: ignore

import auth  # type: ignore
import main  # type: ignore
from storage import LocalStorageProvider, SupabaseStorageProvider  # type: ignore


class TestPlatformUpgrades(unittest.TestCase):
    USER_ID = uuid.UUID("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa")
    IV_1 = uuid.UUID("11111111-1111-1111-1111-111111111111")
    IV_2 = uuid.UUID("22222222-2222-2222-2222-222222222222")
    SUB_1 = uuid.UUID("33333333-3333-3333-3333-333333333333")
    Q_1 = uuid.UUID("44444444-4444-4444-4444-444444444444")

    def tearDown(self):
        main.app.dependency_overrides.clear()

    def test_demo_requests_list_and_status_update(self):
        req_id = uuid.UUID("77777777-7777-7777-7777-777777777777")
        rec = SimpleNamespace(
            id=req_id,
            full_name="Grace Hopper",
            work_email="grace@navy.mil",
            company="COBOL Labs",
            team_size="50-200",
            notes="Security review needed",
            status="scheduled",
            created_at=datetime.now(timezone.utc),
            updated_at=datetime.now(timezone.utc),
        )
        list_res = MagicMock()
        list_res.scalars.return_value.all.return_value = [rec]
        single_res = MagicMock()
        single_res.scalar_one_or_none.return_value = rec

        fake_db = AsyncMock()
        fake_db.execute = AsyncMock(side_effect=[list_res, single_res])
        fake_db.commit = AsyncMock()
        fake_db.refresh = AsyncMock()

        async def override_get_db():
            yield fake_db

        main.app.dependency_overrides[main.get_db] = override_get_db
        main.app.dependency_overrides[auth.get_current_user] = lambda: SimpleNamespace(id=self.USER_ID)

        client = TestClient(main.app)
        list_resp = client.get("/api/v1/demo-requests")
        self.assertEqual(list_resp.status_code, 200)
        self.assertEqual(list_resp.json()[0]["work_email"], "grace@navy.mil")

        patch_resp = client.patch(f"/api/v1/demo-requests/{req_id}", json={"status": "contacted"})
        self.assertEqual(patch_resp.status_code, 200)
        self.assertEqual(patch_resp.json()["status"], "contacted")

        bad_resp = client.patch(f"/api/v1/demo-requests/{req_id}", json={"status": "bogus"})
        self.assertEqual(bad_resp.status_code, 400)

    def test_compare_interviews_aggregates_cohort_and_metrics(self):
        iv1 = SimpleNamespace(
            id=self.IV_1,
            user_id=self.USER_ID,
            candidate_name="Alice",
            candidate_email="alice@example.com",
            job_role="Backend Engineer",
            status="completed",
            current_round="coding",
            overall_score=86,
            technical_score=88,
            coding_score=90,
            behavioral_score=80,
            ai_recommendation="strongly_recommend",
            duration_seconds=1200,
            structured_memory={
                "passing_score_cutoff": 65,
                "last_evaluation": {
                    "summary": "Strong architecture fundamentals.",
                    "strengths": ["Concurrency", "SQL"],
                    "weaknesses": ["None"],
                    "categories": {"technical_knowledge": 88},
                },
            },
            created_at=datetime.now(timezone.utc),
        )
        iv2 = SimpleNamespace(
            id=self.IV_2,
            user_id=self.USER_ID,
            candidate_name="Bob",
            candidate_email="bob@example.com",
            job_role="Backend Engineer",
            status="flagged",
            current_round="technical",
            overall_score=58,
            technical_score=60,
            coding_score=50,
            behavioral_score=65,
            ai_recommendation="maybe",
            duration_seconds=900,
            structured_memory={"passing_score_cutoff": 65, "last_evaluation": {}},
            created_at=datetime.now(timezone.utc),
        )

        iv_res = MagicMock()
        iv_res.scalars.return_value.all.return_value = [iv1, iv2]
        proc_res = MagicMock()
        proc_res.scalars.return_value.all.return_value = [
            SimpleNamespace(interview_id=self.IV_1, warning_count=0, max_warnings=3, status="completed"),
            SimpleNamespace(interview_id=self.IV_2, warning_count=2, max_warnings=3, status="terminated_violation"),
        ]
        cand_sub_res = MagicMock()
        cand_sub_res.scalars.return_value.all.return_value = [
            SimpleNamespace(id=self.SUB_1, interview_id=self.IV_1, question_id=self.Q_1)
        ]
        coding_res = MagicMock()
        coding_res.scalars.return_value.all.return_value = [
            SimpleNamespace(submission_id=self.SUB_1, passed_cases=4, failed_cases=1, score=80)
        ]
        legacy_res = MagicMock()
        legacy_res.scalars.return_value.all.return_value = []

        fake_db = AsyncMock()
        fake_db.execute = AsyncMock(side_effect=[iv_res, proc_res, cand_sub_res, coding_res, legacy_res])

        async def override_get_db():
            yield fake_db

        main.app.dependency_overrides[main.get_db] = override_get_db
        main.app.dependency_overrides[auth.get_current_user] = lambda: SimpleNamespace(id=self.USER_ID)

        client = TestClient(main.app)
        resp = client.get(f"/rest/v1/interviews/compare?ids={self.IV_1},{self.IV_2}")
        self.assertEqual(resp.status_code, 200)
        payload = resp.json()
        self.assertEqual(payload["count"], 2)
        self.assertEqual(payload["cohort_summary"]["average_overall_score"], 72)
        self.assertEqual(payload["cohort_summary"]["highest_overall_id"], str(self.IV_1))
        self.assertEqual(payload["cohort_summary"]["lowest_warnings_id"], str(self.IV_1))
        self.assertTrue(payload["candidates"][0]["passed_cutoff"])
        self.assertFalse(payload["candidates"][1]["passed_cutoff"])
        self.assertEqual(payload["candidates"][0]["coding"]["passed_test_cases"], 4)
        self.assertEqual(payload["candidates"][0]["coding"]["total_test_cases"], 5)
        self.assertEqual(payload["candidates"][0]["coding"]["pass_rate"], 80)

        bad_resp = client.get("/rest/v1/interviews/compare?ids=not-a-uuid")
        self.assertEqual(bad_resp.status_code, 400)

    def test_async_scoring_queue_and_status(self):
        fake_iv = main.Interview(
            id=self.IV_1,
            user_id=self.USER_ID,
            invite_token="cand-tok",
            overall_score=None,
            status="completed",
            structured_memory={},
        )
        r1, r2 = MagicMock(), MagicMock()
        r1.scalar_one_or_none.return_value = fake_iv
        r2.scalar_one_or_none.return_value = fake_iv
        fake_db = AsyncMock()
        fake_db.execute = AsyncMock(side_effect=[r1, r2])
        fake_db.commit = AsyncMock()

        async def override_get_db():
            yield fake_db

        main.app.dependency_overrides[main.get_db] = override_get_db
        main.app.dependency_overrides[main.get_optional_user] = lambda: SimpleNamespace(id=self.USER_ID)

        with patch.object(main, "_run_scoring_background_task", AsyncMock()):
            client = TestClient(main.app)
            q_resp = client.post(f"/functions/v1/score-answers/{self.IV_1}/async")
            self.assertEqual(q_resp.status_code, 200)
            self.assertEqual(q_resp.json()["status"], "queued")

            st_resp = client.get(f"/functions/v1/score-answers/{self.IV_1}/status")
            self.assertEqual(st_resp.status_code, 200)
            self.assertEqual(st_resp.json()["scoring_status"], "queued")

    def test_stt_requires_key_and_transcribes_when_configured(self):
        fake_iv = SimpleNamespace(id=self.IV_1, invite_token="cand-tok")
        iv_res1 = MagicMock()
        iv_res1.scalar_one_or_none.return_value = fake_iv
        iv_res2 = MagicMock()
        iv_res2.scalar_one_or_none.return_value = fake_iv
        fake_db = AsyncMock()
        fake_db.execute = AsyncMock(side_effect=[iv_res1, iv_res2])

        async def override_get_db():
            yield fake_db

        main.app.dependency_overrides[main.get_db] = override_get_db
        client = TestClient(main.app)

        unauth = client.post(
            "/functions/v1/stt",
            files={"audio": ("clip.webm", b"webmdata", "audio/webm")},
        )
        self.assertEqual(unauth.status_code, 401)

        with patch.object(main.settings, "GROQ_API_KEY", None):
            unconf = client.post(
                "/functions/v1/stt",
                headers={"x-invite-token": "cand-tok"},
                files={"audio": ("clip.webm", b"webmdata", "audio/webm")},
            )
            self.assertEqual(unconf.status_code, 503)

        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {"text": "We use event sourcing for audit trails."}
        mock_client_inst = AsyncMock()
        mock_client_inst.__aenter__.return_value = mock_client_inst
        mock_client_inst.__aexit__.return_value = None
        mock_client_inst.post = AsyncMock(return_value=mock_resp)

        with (
            patch.object(main.settings, "GROQ_API_KEY", "gsk_test"),
            patch("routes.speech.httpx.AsyncClient", return_value=mock_client_inst),
        ):
            ok = client.post(
                "/functions/v1/stt",
                headers={"x-invite-token": "cand-tok"},
                files={"audio": ("clip.webm", b"webmdata", "audio/webm")},
            )
            self.assertEqual(ok.status_code, 200)
            self.assertEqual(ok.json()["text"], "We use event sourcing for audit trails.")

    def test_password_reset_token_cannot_authenticate_session(self):
        reset_tok = auth.create_password_reset_token(str(self.USER_ID), "user@example.com")
        creds = HTTPAuthorizationCredentials(scheme="Bearer", credentials=reset_tok)
        with self.assertRaises(HTTPException) as ctx:
            asyncio.run(auth.get_current_user(creds, AsyncMock()))
        self.assertEqual(ctx.exception.status_code, 401)

    def test_signed_video_upload_url_endpoint(self):
        fake_iv = SimpleNamespace(id=self.IV_1, invite_token="cand-tok")
        fake_db = AsyncMock()

        async def override_get_db():
            yield fake_db

        main.app.dependency_overrides[main.get_db] = override_get_db
        client = TestClient(main.app)

        with (
            patch.object(main, "_resolve_invite_token", AsyncMock(return_value=fake_iv)),
            patch.object(main, "get_storage_provider", return_value=LocalStorageProvider()),
        ):
            local_resp = client.post(
                "/rest/v1/proctoring/video/upload-url",
                headers={"x-invite-token": "cand-tok"},
                json={"interview_id": str(self.IV_1)},
            )
            self.assertEqual(local_resp.status_code, 200)
            self.assertFalse(local_resp.json()["direct_upload"])

        supa = MagicMock(spec=SupabaseStorageProvider)
        supa.create_signed_upload_url = AsyncMock(
            return_value={
                "signed_url": "https://example.supabase.co/storage/v1/object/upload/sign/bucket/key",
                "token": "upload-tok",
                "path": f"{self.IV_1}.webm",
            }
        )
        with (
            patch.object(main, "_resolve_invite_token", AsyncMock(return_value=fake_iv)),
            patch.object(main, "get_storage_provider", return_value=supa),
        ):
            supa_resp = client.post(
                "/rest/v1/proctoring/video/upload-url",
                headers={"x-invite-token": "cand-tok"},
                json={"interview_id": str(self.IV_1)},
            )
            self.assertEqual(supa_resp.status_code, 200)
            self.assertTrue(supa_resp.json()["direct_upload"])
            self.assertIn("upload-tok", supa_resp.json()["token"])

    def test_public_signup_blocked_when_users_already_exist(self):
        existing_res = MagicMock()
        existing_res.scalar_one_or_none.return_value = self.USER_ID
        fake_db = AsyncMock()
        fake_db.execute = AsyncMock(return_value=existing_res)

        async def override_get_db():
            yield fake_db

        main.app.dependency_overrides[main.get_db] = override_get_db
        client = TestClient(main.app)
        resp = client.post(
            "/auth/v1/signup",
            json={"email": "outsider@example.com", "password": "password123", "full_name": "Outsider"},
        )
        self.assertEqual(resp.status_code, 403)

    def test_team_invite_and_accept_invite_onboarding(self):
        not_found = MagicMock()
        not_found.scalar_one_or_none.return_value = None
        not_found2 = MagicMock()
        not_found2.scalar_one_or_none.return_value = None

        added = []
        fake_db = AsyncMock()
        fake_db.execute = AsyncMock(side_effect=[not_found, not_found2])
        fake_db.add = MagicMock(side_effect=lambda obj: added.append(obj))

        async def _flush():
            for obj in added:
                if getattr(obj, "id", None) is None:
                    obj.id = uuid.uuid4()

        fake_db.flush = AsyncMock(side_effect=_flush)
        fake_db.commit = AsyncMock()
        fake_db.refresh = AsyncMock()

        async def override_get_db():
            yield fake_db

        main.app.dependency_overrides[main.get_db] = override_get_db
        main.app.dependency_overrides[auth.get_current_user] = lambda: SimpleNamespace(
            id=self.USER_ID, email="admin@example.com", full_name="Admin"
        )

        client = TestClient(main.app)
        inv_resp = client.post(
            "/api/v1/team/invite",
            json={"email": "newrecruiter@example.com", "full_name": "New Recruiter", "role": "recruiter", "send_email": False},
        )
        self.assertEqual(inv_resp.status_code, 200)
        invite_link = inv_resp.json()["invite_link"]
        self.assertIn("mode=accept-invite", invite_link)
        token = invite_link.split("token=")[1].split("&")[0]

        accept_resp = client.post(
            "/auth/v1/accept-invite",
            json={"invite_token": token, "full_name": "New Recruiter", "password": "secure-password-1"},
        )
        self.assertEqual(accept_resp.status_code, 200)
        self.assertEqual(accept_resp.json()["email"], "newrecruiter@example.com")
        self.assertTrue(bool(accept_resp.json()["access_token"]))

    def test_direct_team_member_add_and_self_delete_guard(self):
        not_found = MagicMock()
        not_found.scalar_one_or_none.return_value = None
        added = []
        fake_db = AsyncMock()
        fake_db.execute = AsyncMock(return_value=not_found)
        fake_db.add = MagicMock(side_effect=lambda obj: added.append(obj))

        async def _flush():
            for obj in added:
                if getattr(obj, "id", None) is None:
                    obj.id = self.IV_2

        fake_db.flush = AsyncMock(side_effect=_flush)
        fake_db.commit = AsyncMock()

        async def _refresh(obj):
            obj.created_at = datetime.now(timezone.utc)

        fake_db.refresh = AsyncMock(side_effect=_refresh)

        async def override_get_db():
            yield fake_db

        main.app.dependency_overrides[main.get_db] = override_get_db
        main.app.dependency_overrides[auth.get_current_user] = lambda: SimpleNamespace(
            id=self.USER_ID, email="admin@example.com", full_name="Admin"
        )

        client = TestClient(main.app)
        add_resp = client.post(
            "/api/v1/team/members",
            json={
                "email": "direct@example.com",
                "full_name": "Direct Member",
                "password": "temp-password-99",
                "role": "hiring_manager",
            },
        )
        self.assertEqual(add_resp.status_code, 200)
        self.assertEqual(add_resp.json()["member"]["role"], "hiring_manager")

        del_self = client.delete(f"/api/v1/team/members/{self.USER_ID}")
        self.assertEqual(del_self.status_code, 400)


if __name__ == "__main__":
    unittest.main()
