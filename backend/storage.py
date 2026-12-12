"""
storage.py - Provider-agnostic storage abstraction for proctoring recordings.
Supports LocalStorageProvider (filesystem) and SupabaseStorageProvider (Supabase Storage REST API)
selected via STORAGE_PROVIDER ("local" | "supabase").
"""
from abc import ABC, abstractmethod
import os
from pathlib import Path
from typing import Optional

import httpx  # type: ignore

from config import Settings, settings


class StorageProvider(ABC):
    """Common interface for storing and retrieving proctoring recordings."""

    @abstractmethod
    async def upload(
        self, key: str, data: bytes, content_type: str = "video/webm"
    ) -> str:
        """Persist recording bytes under `key` and return the stored key."""

    @abstractmethod
    async def download(self, key: str) -> bytes:
        """Download recording bytes for `key`. Raises FileNotFoundError if absent."""

    @abstractmethod
    async def delete(self, key: str) -> bool:
        """Delete recording for `key`. Returns True if deleted or absent."""

    @abstractmethod
    async def exists(self, key: str) -> bool:
        """Check whether a recording exists for `key`."""

    @abstractmethod
    async def get_access_url(
        self, key: str, expires_in: int = 3600
    ) -> Optional[str]:
        """Return a secure time-limited access URL if supported, else None."""

    @abstractmethod
    async def create_signed_upload_url(
        self, key: str, expires_in: int = 300
    ) -> Optional[dict]:
        """Return a signed direct upload payload if supported, else None."""


def _sanitize_key(key: str) -> str:
    cleaned = key.strip().lstrip("/").replace("\\", "/")
    if not cleaned or ".." in cleaned.split("/"):
        raise ValueError(f"Invalid storage key: {key!r}")
    return cleaned


class LocalStorageProvider(StorageProvider):
    """Stores proctoring recordings on the local filesystem."""

    def __init__(self, base_dir: Optional[str] = None) -> None:
        default_dir = os.path.join(
            os.path.dirname(os.path.abspath(__file__)), "recordings"
        )
        self.base_dir = Path(base_dir or default_dir).resolve()
        self.base_dir.mkdir(parents=True, exist_ok=True)

    def get_file_path(self, key: str) -> Path:
        safe_key = _sanitize_key(key)
        target = (self.base_dir / safe_key).resolve()
        if self.base_dir not in target.parents and target != self.base_dir:
            raise ValueError(f"Storage key escapes base directory: {key!r}")
        return target

    async def upload(
        self, key: str, data: bytes, content_type: str = "video/webm"
    ) -> str:
        path = self.get_file_path(key)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
        return _sanitize_key(key)

    async def download(self, key: str) -> bytes:
        path = self.get_file_path(key)
        if not path.is_file():
            raise FileNotFoundError(f"Recording not found: {key}")
        return path.read_bytes()

    async def delete(self, key: str) -> bool:
        path = self.get_file_path(key)
        if path.is_file():
            path.unlink()
            return True
        return False

    async def exists(self, key: str) -> bool:
        return self.get_file_path(key).is_file()

    async def get_access_url(
        self, key: str, expires_in: int = 3600
    ) -> Optional[str]:
        return None

    async def create_signed_upload_url(
        self, key: str, expires_in: int = 300
    ) -> Optional[dict]:
        return None


class SupabaseStorageProvider(StorageProvider):
    """Stores proctoring recordings in a private Supabase Storage bucket."""

    def __init__(
        self,
        supabase_url: str,
        service_role_key: str,
        bucket: str = "proctoring-recordings",
        timeout: float = 60.0,
    ) -> None:
        if not supabase_url or not supabase_url.strip():
            raise ValueError("SUPABASE_URL is required for SupabaseStorageProvider.")
        if not service_role_key or not service_role_key.strip():
            raise ValueError(
                "SUPABASE_SERVICE_ROLE_KEY is required for SupabaseStorageProvider."
            )
        if not bucket or not bucket.strip():
            raise ValueError("SUPABASE_STORAGE_BUCKET is required.")

        self.supabase_url = supabase_url.strip().rstrip("/")
        self.service_role_key = service_role_key.strip()
        self.bucket = bucket.strip()
        self.timeout = timeout

    def _headers(self, extra: Optional[dict] = None) -> dict:
        headers = {
            "apikey": self.service_role_key,
        }
        # Legacy service_role keys are JWTs and require Authorization: Bearer.
        # Newer Supabase Secret keys (sb_secret_...) are opaque keys and must
        # only be sent in the `apikey` header (never as a Bearer JWT).
        if not self.service_role_key.startswith("sb_secret_"):
            headers["Authorization"] = f"Bearer {self.service_role_key}"
        if extra:
            headers.update(extra)
        return headers

    async def upload(
        self, key: str, data: bytes, content_type: str = "video/webm"
    ) -> str:
        safe_key = _sanitize_key(key)
        url = f"{self.supabase_url}/storage/v1/object/{self.bucket}/{safe_key}"
        headers = self._headers({"Content-Type": content_type, "x-upsert": "true"})
        async with httpx.AsyncClient(timeout=self.timeout) as client:
            resp = await client.post(url, content=data, headers=headers)
        if resp.status_code not in (200, 201):
            raise RuntimeError(
                f"Supabase Storage upload failed ({resp.status_code}): {resp.text}"
            )
        return safe_key

    async def download(self, key: str) -> bytes:
        safe_key = _sanitize_key(key)
        url = f"{self.supabase_url}/storage/v1/object/authenticated/{self.bucket}/{safe_key}"
        async with httpx.AsyncClient(timeout=self.timeout) as client:
            resp = await client.get(url, headers=self._headers())
        if resp.status_code == 404 or (
            resp.status_code == 400 and "not_found" in resp.text.lower()
        ):
            raise FileNotFoundError(f"Recording not found in Supabase Storage: {safe_key}")
        if resp.status_code != 200:
            raise RuntimeError(
                f"Supabase Storage download failed ({resp.status_code}): {resp.text}"
            )
        return resp.content

    async def delete(self, key: str) -> bool:
        safe_key = _sanitize_key(key)
        url = f"{self.supabase_url}/storage/v1/object/{self.bucket}"
        async with httpx.AsyncClient(timeout=self.timeout) as client:
            resp = await client.request(
                "DELETE",
                url,
                json={"prefixes": [safe_key]},
                headers=self._headers({"Content-Type": "application/json"}),
            )
        if resp.status_code not in (200, 204):
            raise RuntimeError(
                f"Supabase Storage delete failed ({resp.status_code}): {resp.text}"
            )
        return True

    async def exists(self, key: str) -> bool:
        safe_key = _sanitize_key(key)
        url = f"{self.supabase_url}/storage/v1/object/info/authenticated/{self.bucket}/{safe_key}"
        async with httpx.AsyncClient(timeout=self.timeout) as client:
            resp = await client.get(url, headers=self._headers())
        return resp.status_code == 200

    async def get_access_url(
        self, key: str, expires_in: int = 3600
    ) -> Optional[str]:
        safe_key = _sanitize_key(key)
        url = f"{self.supabase_url}/storage/v1/object/sign/{self.bucket}/{safe_key}"
        async with httpx.AsyncClient(timeout=self.timeout) as client:
            resp = await client.post(
                url,
                json={"expiresIn": expires_in},
                headers=self._headers({"Content-Type": "application/json"}),
            )
        if resp.status_code != 200:
            raise RuntimeError(
                f"Supabase Storage sign failed ({resp.status_code}): {resp.text}"
            )
        data = resp.json()
        signed_path = data.get("signedURL") or data.get("signedUrl")
        if not signed_path:
            return None
        if signed_path.startswith("http"):
            return signed_path
        if not signed_path.startswith("/"):
            signed_path = "/" + signed_path
        return f"{self.supabase_url}/storage/v1{signed_path}"

    async def create_signed_upload_url(
        self, key: str, expires_in: int = 300
    ) -> Optional[dict]:
        safe_key = _sanitize_key(key)
        url = f"{self.supabase_url}/storage/v1/object/upload/sign/{self.bucket}/{safe_key}"
        async with httpx.AsyncClient(timeout=self.timeout) as client:
            resp = await client.post(
                url,
                json={"expiresIn": expires_in},
                headers=self._headers({"Content-Type": "application/json", "x-upsert": "true"}),
            )
        if resp.status_code != 200:
            raise RuntimeError(
                f"Supabase Storage upload sign failed ({resp.status_code}): {resp.text}"
            )
        data = resp.json()
        raw_url = data.get("url") or data.get("signedURL") or data.get("signedUrl")
        if not raw_url:
            return None
        full_url = (
            raw_url
            if raw_url.startswith("http")
            else f"{self.supabase_url}/storage/v1{raw_url if raw_url.startswith('/') else '/' + raw_url}"
        )
        return {
            "signed_url": full_url,
            "token": data.get("token"),
            "path": safe_key,
        }


def get_storage_provider(cfg: Settings = settings) -> StorageProvider:
    """Instantiate the configured storage provider based on STORAGE_PROVIDER."""
    provider = (cfg.STORAGE_PROVIDER or "local").strip().lower()
    if provider == "local":
        return LocalStorageProvider(base_dir=cfg.LOCAL_RECORDINGS_DIR)
    if provider == "supabase":
        return SupabaseStorageProvider(
            supabase_url=cfg.SUPABASE_URL or "",
            service_role_key=cfg.SUPABASE_SERVICE_ROLE_KEY or "",
            bucket=cfg.SUPABASE_STORAGE_BUCKET,
        )
    raise ValueError(
        f"Unsupported STORAGE_PROVIDER={cfg.STORAGE_PROVIDER!r}. Expected 'local' or 'supabase'."
    )
