"""
Unit & integration tests for database provider, storage provider, and production readiness.
Run from backend/: python -m unittest discover -s tests -v
"""
import asyncio
import os
import sys
import tempfile
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from fastapi.testclient import TestClient  # type: ignore

from config import DEFAULT_DEV_JWT_SECRET, Settings
from database import build_engine_config, normalize_async_database_url
from storage import (
    LocalStorageProvider,
    SupabaseStorageProvider,
    get_storage_provider,
)
import main


class TestDatabaseProviderConfig(unittest.TestCase):
    def test_local_postgres_config(self):
        cfg = Settings(
            DATABASE_URL="postgresql://postgres:postgres@localhost:5432/intellihire",
            DB_POOL_SIZE=5,
            DB_MAX_OVERFLOW=10,
        )
        url, kwargs = build_engine_config(cfg.DATABASE_URL, cfg)
        self.assertTrue(url.startswith("postgresql+asyncpg://"))
        self.assertEqual(kwargs["pool_size"], 5)
        self.assertEqual(kwargs["max_overflow"], 10)
        self.assertEqual(kwargs["connect_args"]["server_settings"], {"jit": "off"})
        self.assertNotIn("ssl", kwargs["connect_args"])

    def test_supabase_direct_postgres_config(self):
        cfg = Settings(
            DATABASE_URL="postgres://postgres:secret@db.abcxyz.supabase.co:5432/postgres"
        )
        url, kwargs = build_engine_config(cfg.DATABASE_URL, cfg)
        self.assertTrue(url.startswith("postgresql+asyncpg://"))
        self.assertEqual(kwargs["connect_args"]["ssl"], "require")
        self.assertEqual(kwargs["connect_args"]["server_settings"], {"jit": "off"})

    def test_supabase_pooler_postgres_config(self):
        cfg = Settings(
            DATABASE_URL="postgresql://postgres.abcxyz:secret@aws-0-ap-south-1.pooler.supabase.com:6543/postgres"
        )
        url, kwargs = build_engine_config(cfg.DATABASE_URL, cfg)
        self.assertTrue(url.startswith("postgresql+asyncpg://"))
        self.assertEqual(kwargs["connect_args"]["ssl"], "require")
        self.assertEqual(kwargs["connect_args"]["statement_cache_size"], 0)
        self.assertNotIn("server_settings", kwargs["connect_args"])

    def test_normalize_async_database_url_idempotent(self):
        already = "postgresql+asyncpg://user:pass@localhost:5432/db"
        self.assertEqual(normalize_async_database_url(already), already)


class TestLocalStorageProvider(unittest.TestCase):
    def test_upload_exists_download_delete(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            provider = LocalStorageProvider(base_dir=tmpdir)
            payload = b"webm-test-bytes"

            stored_key = asyncio.run(provider.upload("interview-1.webm", payload))
            self.assertEqual(stored_key, "interview-1.webm")
            self.assertTrue(asyncio.run(provider.exists("interview-1.webm")))
            self.assertEqual(asyncio.run(provider.download("interview-1.webm")), payload)
            self.assertIsNone(asyncio.run(provider.get_access_url("interview-1.webm")))

            deleted = asyncio.run(provider.delete("interview-1.webm"))
            self.assertTrue(deleted)
            self.assertFalse(asyncio.run(provider.exists("interview-1.webm")))

            with self.assertRaises(FileNotFoundError):
                asyncio.run(provider.download("interview-1.webm"))

    def test_path_traversal_rejected(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            provider = LocalStorageProvider(base_dir=tmpdir)
            with self.assertRaises(ValueError):
                provider.get_file_path("../secret.txt")


class TestSupabaseStorageProvider(unittest.TestCase):
    def test_headers_legacy_jwt_vs_sb_secret_key(self):
        legacy = SupabaseStorageProvider(
            supabase_url="https://example.supabase.co",
            service_role_key="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.payload.sig",
        )
        legacy_headers = legacy._headers()
        self.assertIn("Authorization", legacy_headers)
        self.assertEqual(legacy_headers["apikey"], legacy.service_role_key)

        modern = SupabaseStorageProvider(
            supabase_url="https://example.supabase.co",
            service_role_key="sb_secret_example_opaque_key",
        )
        modern_headers = modern._headers()
        self.assertNotIn("Authorization", modern_headers)
        self.assertEqual(modern_headers["apikey"], modern.service_role_key)

    def _mock_httpx_client(self, responses):
        client_instance = AsyncMock()
        client_instance.__aenter__.return_value = client_instance
        client_instance.__aexit__.return_value = False
        client_instance.post = AsyncMock(side_effect=responses.get("post"))
        client_instance.get = AsyncMock(side_effect=responses.get("get"))
        client_instance.request = AsyncMock(side_effect=responses.get("request"))
        return client_instance

    def test_upload_download_exists_sign_delete(self):
        provider = SupabaseStorageProvider(
            supabase_url="https://example.supabase.co",
            service_role_key="test-service-role-key",
            bucket="proctoring-recordings",
        )

        upload_resp = MagicMock(status_code=200, text="{}")
        download_resp = MagicMock(status_code=200, content=b"supabase-webm-bytes")
        exists_resp = MagicMock(status_code=200)
        sign_resp = MagicMock(
            status_code=200,
            json=lambda: {"signedURL": "/object/sign/proctoring-recordings/i1.webm?token=abc"},
        )
        delete_resp = MagicMock(status_code=200, text="{}")

        with patch("storage.httpx.AsyncClient") as mock_cls:
            mock_cls.return_value = self._mock_httpx_client({"post": [upload_resp]})
            key = asyncio.run(provider.upload("i1.webm", b"supabase-webm-bytes"))
            self.assertEqual(key, "i1.webm")

        with patch("storage.httpx.AsyncClient") as mock_cls:
            mock_cls.return_value = self._mock_httpx_client({"get": [download_resp]})
            data = asyncio.run(provider.download("i1.webm"))
            self.assertEqual(data, b"supabase-webm-bytes")

        with patch("storage.httpx.AsyncClient") as mock_cls:
            mock_cls.return_value = self._mock_httpx_client({"get": [exists_resp]})
            self.assertTrue(asyncio.run(provider.exists("i1.webm")))

        with patch("storage.httpx.AsyncClient") as mock_cls:
            mock_cls.return_value = self._mock_httpx_client({"post": [sign_resp]})
            signed = asyncio.run(provider.get_access_url("i1.webm", expires_in=600))
            self.assertEqual(
                signed,
                "https://example.supabase.co/storage/v1/object/sign/proctoring-recordings/i1.webm?token=abc",
            )

        with patch("storage.httpx.AsyncClient") as mock_cls:
            mock_cls.return_value = self._mock_httpx_client({"request": [delete_resp]})
            self.assertTrue(asyncio.run(provider.delete("i1.webm")))


class TestStorageProviderSelection(unittest.TestCase):
    def test_selects_local_provider(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            cfg = Settings(STORAGE_PROVIDER="local", LOCAL_RECORDINGS_DIR=tmpdir)
            provider = get_storage_provider(cfg)
            self.assertIsInstance(provider, LocalStorageProvider)

    def test_selects_supabase_provider(self):
        cfg = Settings(
            STORAGE_PROVIDER="supabase",
            SUPABASE_URL="https://example.supabase.co",
            SUPABASE_SERVICE_ROLE_KEY="service-key",
            SUPABASE_STORAGE_BUCKET="proctoring-recordings",
        )
        provider = get_storage_provider(cfg)
        self.assertIsInstance(provider, SupabaseStorageProvider)

    def test_missing_supabase_credentials_raises(self):
        cfg = Settings(STORAGE_PROVIDER="supabase", SUPABASE_URL="", SUPABASE_SERVICE_ROLE_KEY="")
        with self.assertRaises(ValueError):
            get_storage_provider(cfg)

    def test_unknown_provider_raises(self):
        cfg = Settings(STORAGE_PROVIDER="s3")
        with self.assertRaises(ValueError):
            get_storage_provider(cfg)


class TestProductionReadinessAndProctoringAPI(unittest.TestCase):
    def test_production_jwt_secret_validation(self):
        dev_cfg = Settings(ENVIRONMENT="development", JWT_SECRET=DEFAULT_DEV_JWT_SECRET)
        dev_cfg.validate_production_settings()  # Should not raise in dev

        prod_bad = Settings(ENVIRONMENT="production", JWT_SECRET=DEFAULT_DEV_JWT_SECRET)
        with self.assertRaises(RuntimeError):
            prod_bad.validate_production_settings()

        prod_good = Settings(ENVIRONMENT="production", JWT_SECRET="a-strong-random-production-secret-123")
        prod_good.validate_production_settings()

    def test_ollama_disabled_by_default_in_production(self):
        dev_cfg = Settings(ENVIRONMENT="development", OLLAMA_BASE_URL=None)
        self.assertEqual(dev_cfg.effective_ollama_url, "http://localhost:11434")

        prod_cfg = Settings(ENVIRONMENT="production", OLLAMA_BASE_URL=None)
        self.assertIsNone(prod_cfg.effective_ollama_url)

        prod_explicit = Settings(ENVIRONMENT="production", OLLAMA_BASE_URL="https://ollama.internal/")
        self.assertEqual(prod_explicit.effective_ollama_url, "https://ollama.internal")

    def test_frontend_origin_parsing(self):
        cfg = Settings(FRONTEND_ORIGIN="https://ingenium.vercel.app/, https://ingenium.ai")
        self.assertEqual(cfg.primary_frontend_origin, "https://ingenium.vercel.app")

    def test_proctoring_video_endpoints_with_local_and_supabase_providers(self):
        interview_id = "11111111-1111-1111-1111-111111111111"
        fake_interview = SimpleNamespace(
            id=interview_id, video_url=None, recording_status=None
        )
        fake_db = AsyncMock()
        fake_db.commit = AsyncMock()

        async def override_get_db():
            yield fake_db

        main.app.dependency_overrides[main.get_db] = override_get_db
        try:
            with tempfile.TemporaryDirectory() as tmpdir:
                local_provider = LocalStorageProvider(base_dir=tmpdir)
                with (
                    patch.object(main, "_resolve_invite_token", AsyncMock(return_value=fake_interview)),
                    patch.object(main, "get_storage_provider", return_value=local_provider),
                ):
                    client = TestClient(main.app)
                    resp = client.post(
                        "/rest/v1/proctoring/video/upload",
                        data={"interview_id": interview_id},
                        files={"video": ("rec.webm", b"local-video-data", "video/webm")},
                        headers={"x-invite-token": "valid-token"},
                    )
                    self.assertEqual(resp.status_code, 200)
                    self.assertEqual(
                        resp.json(),
                        {
                            "status": "saved",
                            "video_url": f"/rest/v1/proctoring/video/{interview_id}",
                        },
                    )

                    dl_resp = client.get(
                        f"/rest/v1/proctoring/video/{interview_id}",
                        headers={"x-invite-token": "valid-token"},
                    )
                    self.assertEqual(dl_resp.status_code, 200)
                    self.assertEqual(dl_resp.content, b"local-video-data")

                # Now test SupabaseStorageProvider through the exact same endpoints
                supabase_provider = MagicMock(spec=SupabaseStorageProvider)
                supabase_provider.upload = AsyncMock(return_value=f"{interview_id}.webm")
                supabase_provider.download = AsyncMock(return_value=b"supabase-video-data")

                with (
                    patch.object(main, "_resolve_invite_token", AsyncMock(return_value=fake_interview)),
                    patch.object(main, "get_storage_provider", return_value=supabase_provider),
                ):
                    client = TestClient(main.app)
                    resp = client.post(
                        "/rest/v1/proctoring/video/upload",
                        data={"interview_id": interview_id},
                        files={"video": ("rec.webm", b"supabase-video-data", "video/webm")},
                        headers={"x-invite-token": "valid-token"},
                    )
                    self.assertEqual(resp.status_code, 200)
                    self.assertEqual(
                        resp.json()["video_url"],
                        f"/rest/v1/proctoring/video/{interview_id}",
                    )

                    dl_resp = client.get(
                        f"/rest/v1/proctoring/video/{interview_id}",
                        headers={"x-invite-token": "valid-token"},
                    )
                    self.assertEqual(dl_resp.status_code, 200)
                    self.assertEqual(dl_resp.content, b"supabase-video-data")
        finally:
            main.app.dependency_overrides.clear()

    def test_validation_error_does_not_echo_raw_body(self):
        client = TestClient(main.app)
        resp = client.post("/auth/v1/token", json={"invalid": "payload"})
        self.assertEqual(resp.status_code, 422)
        self.assertNotIn("body", resp.json())


class TestProctoringVideoAuthorization(unittest.TestCase):
    INTERVIEW_ID = "11111111-1111-1111-1111-111111111111"
    OTHER_INTERVIEW_ID = "22222222-2222-2222-2222-222222222222"
    OWNER_USER_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"
    OTHER_USER_ID = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"

    def tearDown(self):
        main.app.dependency_overrides.clear()

    def _mock_db_with_interview(self, interview_obj):
        fake_result = MagicMock()
        fake_result.scalar_one_or_none.return_value = interview_obj
        fake_db = AsyncMock()
        fake_db.execute = AsyncMock(return_value=fake_result)

        async def override_get_db():
            yield fake_db

        main.app.dependency_overrides[main.get_db] = override_get_db
        return fake_db

    def test_no_auth_or_invite_token_returns_401_without_touching_storage(self):
        self._mock_db_with_interview(None)
        with patch.object(main, "get_storage_provider") as mock_storage:
            client = TestClient(main.app)
            resp = client.get(f"/rest/v1/proctoring/video/{self.INTERVIEW_ID}")
            self.assertEqual(resp.status_code, 401)
            mock_storage.assert_not_called()

    def test_invalid_invite_token_returns_404_without_touching_storage(self):
        self._mock_db_with_interview(None)
        with patch.object(main, "get_storage_provider") as mock_storage:
            client = TestClient(main.app)
            resp = client.get(
                f"/rest/v1/proctoring/video/{self.INTERVIEW_ID}",
                headers={"x-invite-token": "invalid-token"},
            )
            self.assertEqual(resp.status_code, 404)
            mock_storage.assert_not_called()

    def test_valid_invite_token_for_another_interview_returns_403_without_touching_storage(self):
        other_interview = SimpleNamespace(id=self.OTHER_INTERVIEW_ID)
        self._mock_db_with_interview(other_interview)
        with patch.object(main, "get_storage_provider") as mock_storage:
            client = TestClient(main.app)
            resp = client.get(
                f"/rest/v1/proctoring/video/{self.INTERVIEW_ID}",
                headers={"x-invite-token": "token-for-other-interview"},
            )
            self.assertEqual(resp.status_code, 403)
            mock_storage.assert_not_called()

    def test_valid_invite_token_for_requested_interview_allowed(self):
        interview = SimpleNamespace(id=self.INTERVIEW_ID)
        self._mock_db_with_interview(interview)
        supabase_provider = MagicMock(spec=SupabaseStorageProvider)
        supabase_provider.download = AsyncMock(return_value=b"candidate-video")

        with patch.object(main, "get_storage_provider", return_value=supabase_provider):
            client = TestClient(main.app)
            resp = client.get(
                f"/rest/v1/proctoring/video/{self.INTERVIEW_ID}",
                headers={"x-invite-token": "token-for-this-interview"},
            )
            self.assertEqual(resp.status_code, 200)
            self.assertEqual(resp.content, b"candidate-video")
            self.assertEqual(resp.headers["content-type"], "video/webm")
            self.assertIn(f"proctoring_{self.INTERVIEW_ID}.webm", resp.headers["content-disposition"])

    def test_recruiter_jwt_owner_allowed(self):
        interview = SimpleNamespace(id=self.INTERVIEW_ID, user_id=self.OWNER_USER_ID)
        self._mock_db_with_interview(interview)
        main.app.dependency_overrides[main.get_optional_user] = lambda: SimpleNamespace(id=self.OWNER_USER_ID)

        with tempfile.TemporaryDirectory() as tmpdir:
            local_provider = LocalStorageProvider(base_dir=tmpdir)
            asyncio.run(local_provider.upload(f"{self.INTERVIEW_ID}.webm", b"recruiter-local-video"))

            with patch.object(main, "get_storage_provider", return_value=local_provider):
                client = TestClient(main.app)
                resp = client.get(f"/rest/v1/proctoring/video/{self.INTERVIEW_ID}")
                self.assertEqual(resp.status_code, 200)
                self.assertEqual(resp.content, b"recruiter-local-video")

    def test_recruiter_jwt_non_owner_returns_403_without_touching_storage(self):
        interview = SimpleNamespace(id=self.INTERVIEW_ID, user_id=self.OWNER_USER_ID)
        self._mock_db_with_interview(interview)
        main.app.dependency_overrides[main.get_optional_user] = lambda: SimpleNamespace(id=self.OTHER_USER_ID)

        with patch.object(main, "get_storage_provider") as mock_storage:
            client = TestClient(main.app)
            resp = client.get(f"/rest/v1/proctoring/video/{self.INTERVIEW_ID}")
            self.assertEqual(resp.status_code, 403)
            mock_storage.assert_not_called()

    def test_nonexistent_interview_for_recruiter_returns_404_without_touching_storage(self):
        self._mock_db_with_interview(None)
        main.app.dependency_overrides[main.get_optional_user] = lambda: SimpleNamespace(id=self.OWNER_USER_ID)

        with patch.object(main, "get_storage_provider") as mock_storage:
            client = TestClient(main.app)
            resp = client.get(f"/rest/v1/proctoring/video/{self.INTERVIEW_ID}")
            self.assertEqual(resp.status_code, 404)
            mock_storage.assert_not_called()

    def test_recording_missing_from_storage_returns_404(self):
        interview = SimpleNamespace(id=self.INTERVIEW_ID, user_id=self.OWNER_USER_ID)
        self._mock_db_with_interview(interview)
        main.app.dependency_overrides[main.get_optional_user] = lambda: SimpleNamespace(id=self.OWNER_USER_ID)

        with tempfile.TemporaryDirectory() as tmpdir:
            local_provider = LocalStorageProvider(base_dir=tmpdir)
            with patch.object(main, "get_storage_provider", return_value=local_provider):
                client = TestClient(main.app)
                resp = client.get(f"/rest/v1/proctoring/video/{self.INTERVIEW_ID}")
                self.assertEqual(resp.status_code, 404)

        supabase_provider = MagicMock(spec=SupabaseStorageProvider)
        supabase_provider.download = AsyncMock(side_effect=FileNotFoundError("not found"))
        with patch.object(main, "get_storage_provider", return_value=supabase_provider):
            client = TestClient(main.app)
            resp = client.get(f"/rest/v1/proctoring/video/{self.INTERVIEW_ID}")
            self.assertEqual(resp.status_code, 404)


class TestSecurityAndBugfixRegressions(unittest.TestCase):
    INTERVIEW_ID = "33333333-3333-3333-3333-333333333333"
    QUESTION_ID = "44444444-4444-4444-4444-444444444444"

    def tearDown(self):
        main.app.dependency_overrides.clear()

    def test_reset_password_rejects_unverified_request(self):
        fake_user = SimpleNamespace(
            id="55555555-5555-5555-5555-555555555555",
            email="user@example.com",
            password_hash="hashed",
        )
        fake_result = MagicMock()
        fake_result.scalar_one_or_none.return_value = fake_user
        fake_db = AsyncMock()
        fake_db.execute = AsyncMock(return_value=fake_result)

        async def override_get_db():
            yield fake_db

        main.app.dependency_overrides[main.get_db] = override_get_db
        client = TestClient(main.app)
        resp = client.post(
            "/auth/v1/reset-password",
            json={"email": "user@example.com", "new_password": "new-password-123"},
        )
        self.assertEqual(resp.status_code, 403)

    def test_ats_webhook_requires_configured_and_matching_secret(self):
        fake_db = AsyncMock()

        async def override_get_db():
            yield fake_db

        main.app.dependency_overrides[main.get_db] = override_get_db
        client = TestClient(main.app)
        payload = {
            "provider": "greenhouse",
            "candidate_id": "cand-1",
            "candidate_name": "Grace Hopper",
            "candidate_email": "grace@example.com",
            "job_title": "Staff Engineer",
            "stage": "Technical Screen",
        }

        with patch.object(main.settings, "ATS_WEBHOOK_KEY", None):
            resp_unconfigured = client.post("/api/v1/webhooks/candidate-stage-changed", json=payload)
            self.assertEqual(resp_unconfigured.status_code, 503)

        with patch.object(main.settings, "ATS_WEBHOOK_KEY", "super-secret-key"):
            resp_bad = client.post(
                "/api/v1/webhooks/candidate-stage-changed",
                json=payload,
                headers={"X-Webhook-Secret": "wrong-key"},
            )
            self.assertEqual(resp_bad.status_code, 401)

    def test_candidate_coding_questions_redacts_hidden_test_cases(self):
        fake_interview = SimpleNamespace(id=self.INTERVIEW_ID, invite_token="cand-token")
        fake_question = SimpleNamespace(
            id=self.QUESTION_ID,
            title="Two Sum",
            difficulty="easy",
            description="Find pair",
            constraints="",
            starter_code={"python": "def solve(): pass"},
            time_limit_seconds=5,
            memory_limit_mb=128,
            selected=True,
        )
        visible_tc = SimpleNamespace(id="tc-1", input="1 2", expected_output="3", is_hidden=False)
        hidden_tc = SimpleNamespace(id="tc-2", input="9 9", expected_output="18", is_hidden=True)

        iv_res = MagicMock()
        iv_res.scalar_one_or_none.return_value = fake_interview
        q_res = MagicMock()
        q_res.scalars.return_value.all.return_value = [fake_question]
        tc_res = MagicMock()
        tc_res.scalars.return_value.all.return_value = [visible_tc, hidden_tc]

        fake_db = AsyncMock()
        fake_db.execute = AsyncMock(side_effect=[iv_res, q_res, tc_res])

        async def override_get_db():
            yield fake_db

        main.app.dependency_overrides[main.get_db] = override_get_db
        client = TestClient(main.app)
        resp = client.get(
            f"/rest/v1/coding_questions/by-interview/{self.INTERVIEW_ID}?all=true",
            headers={"x-invite-token": "cand-token"},
        )
        self.assertEqual(resp.status_code, 200)
        tcs = resp.json()[0]["test_cases"]
        self.assertEqual(tcs[0]["input"], "1 2")
        self.assertEqual(tcs[0]["expected_output"], "3")
        self.assertEqual(tcs[1]["input"], "")
        self.assertEqual(tcs[1]["expected_output"], "")
        self.assertTrue(tcs[1]["is_hidden"])

    def test_demo_request_endpoint_returns_scheduled(self):
        added = []
        fake_db = AsyncMock()
        fake_db.add = MagicMock(side_effect=lambda obj: added.append(obj))
        fake_db.commit = AsyncMock()

        async def _refresh(obj):
            obj.created_at = None

        fake_db.refresh = AsyncMock(side_effect=_refresh)

        async def override_get_db():
            yield fake_db

        main.app.dependency_overrides[main.get_db] = override_get_db
        client = TestClient(main.app)
        resp = client.post(
            "/api/v1/demo-requests",
            json={
                "full_name": "Alan Turing",
                "work_email": "alan@bletchley.org",
                "company": "Bletchley",
                "team_size": "50-200",
                "notes": "Looking for enterprise deployment",
            },
        )
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertEqual(data["status"], "scheduled")
        self.assertEqual(data["work_email"], "alan@bletchley.org")
        self.assertEqual(len(added), 1)
        fake_db.commit.assert_awaited_once()


if __name__ == "__main__":
    unittest.main()
