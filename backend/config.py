"""
config.py - Environment-driven settings for Ingenium backend.
"""
from typing import Optional
from pydantic_settings import BaseSettings, SettingsConfigDict  # type: ignore

DEFAULT_DEV_JWT_SECRET = "CHANGE_ME_IN_PRODUCTION_supersecret_key_for_intellihire_local"


class Settings(BaseSettings):
    # Environment ("development" | "production")
    ENVIRONMENT: str = "development"

    # Database
    DATABASE_URL: str = "postgresql://postgres:postgres@localhost:5432/intellihire"
    DB_POOL_SIZE: int = 5
    DB_MAX_OVERFLOW: int = 10
    DB_POOL_TIMEOUT: int = 30
    DB_POOL_RECYCLE: int = 1800
    DB_STATEMENT_CACHE_SIZE: Optional[int] = None

    # JWT
    JWT_SECRET: str = DEFAULT_DEV_JWT_SECRET
    JWT_ALGORITHM: str = "HS256"
    JWT_EXPIRE_MINUTES: int = 60 * 24  # 24 hours

    # Ollama (Local dev fallback only unless explicitly configured in production)
    OLLAMA_BASE_URL: Optional[str] = None
    OLLAMA_MODEL: str = "llama3.1:8b"

    # Groq (Cloud LLM)
    GROQ_API_KEY: Optional[str] = None
    GROQ_MODEL: str = "openai/gpt-oss-120b"

    # Piston (code execution) - local or public
    PISTON_URL: str = "https://emkc.org/api/v2/piston"

    # Storage ("local" | "supabase")
    STORAGE_PROVIDER: str = "local"
    LOCAL_RECORDINGS_DIR: Optional[str] = None
    SUPABASE_URL: Optional[str] = None
    SUPABASE_SERVICE_ROLE_KEY: Optional[str] = None
    SUPABASE_STORAGE_BUCKET: str = "proctoring-recordings"

    # CORS / Frontend URL
    FRONTEND_ORIGIN: str = "http://localhost:8080"
    CORS_ORIGIN_REGEX: str = r"^https://ingenium(?:-[a-z0-9-]+)*\.vercel\.app$"

    # ATS Inbound Webhook Key
    ATS_WEBHOOK_KEY: Optional[str] = None

    # Optional transactional email delivery (Resend API or SMTP)
    RESEND_API_KEY: Optional[str] = None
    SMTP_HOST: Optional[str] = None
    SMTP_PORT: int = 587
    SMTP_USER: Optional[str] = None
    SMTP_PASSWORD: Optional[str] = None
    EMAIL_FROM: Optional[str] = None
    DEMO_NOTIFICATION_EMAIL: Optional[str] = None

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    @property
    def is_production(self) -> bool:
        return self.ENVIRONMENT.strip().lower() in ("production", "prod")

    @property
    def primary_frontend_origin(self) -> str:
        first = (self.FRONTEND_ORIGIN or "").split(",")[0].strip().rstrip("/")
        return first or "http://localhost:8080"

    @property
    def effective_ollama_url(self) -> Optional[str]:
        if self.OLLAMA_BASE_URL and self.OLLAMA_BASE_URL.strip():
            return self.OLLAMA_BASE_URL.strip().rstrip("/")
        if not self.is_production:
            return "http://localhost:11434"
        return None

    def validate_production_settings(self) -> None:
        if not self.is_production:
            return
        secret = (self.JWT_SECRET or "").strip()
        if not secret or secret == DEFAULT_DEV_JWT_SECRET or secret.startswith("CHANGE_ME"):
            raise RuntimeError(
                "Insecure JWT_SECRET detected in production. Set a strong JWT_SECRET environment variable."
            )
        if self.STORAGE_PROVIDER.strip().lower() == "supabase":
            if not (self.SUPABASE_URL and self.SUPABASE_URL.strip()):
                raise RuntimeError("SUPABASE_URL is required when STORAGE_PROVIDER=supabase.")
            if not (self.SUPABASE_SERVICE_ROLE_KEY and self.SUPABASE_SERVICE_ROLE_KEY.strip()):
                raise RuntimeError("SUPABASE_SERVICE_ROLE_KEY is required when STORAGE_PROVIDER=supabase.")


settings = Settings()
