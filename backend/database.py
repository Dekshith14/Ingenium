"""
database.py - SQLAlchemy async engine + session factory.
Supports both local PostgreSQL and Supabase PostgreSQL (direct & pooler) via DATABASE_URL.
"""
from typing import Any, Dict, Tuple
from urllib.parse import urlparse

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from config import Settings, settings


def normalize_async_database_url(database_url: str) -> str:
    """Convert standard PostgreSQL URL schemes to SQLAlchemy asyncpg URL."""
    url = database_url.strip()
    if url.startswith("postgresql+asyncpg://"):
        return url
    if url.startswith("postgresql://"):
        return "postgresql+asyncpg://" + url[len("postgresql://"):]
    if url.startswith("postgres://"):
        return "postgresql+asyncpg://" + url[len("postgres://"):]
    return url


def is_supabase_url(database_url: str) -> bool:
    parsed = urlparse(database_url)
    host = (parsed.hostname or "").lower()
    return "supabase.co" in host or "supabase.com" in host


def is_supabase_pooler(database_url: str) -> bool:
    parsed = urlparse(database_url)
    host = (parsed.hostname or "").lower()
    port = parsed.port
    return "pooler.supabase.com" in host or port == 6543


def build_engine_config(
    database_url: str, cfg: Settings = settings
) -> Tuple[str, Dict[str, Any]]:
    """Build asyncpg URL and SQLAlchemy engine kwargs for local or Supabase PostgreSQL."""
    async_url = normalize_async_database_url(database_url)
    connect_args: Dict[str, Any] = {}

    if is_supabase_pooler(async_url):
        # PgBouncer / Supabase Transaction Pooler compatibility:
        # disable asyncpg prepared statement cache and avoid startup server_settings.
        connect_args["statement_cache_size"] = (
            cfg.DB_STATEMENT_CACHE_SIZE
            if cfg.DB_STATEMENT_CACHE_SIZE is not None
            else 0
        )
        connect_args["ssl"] = "require"
    elif is_supabase_url(async_url):
        connect_args["ssl"] = "require"
        connect_args["server_settings"] = {"jit": "off"}
        if cfg.DB_STATEMENT_CACHE_SIZE is not None:
            connect_args["statement_cache_size"] = cfg.DB_STATEMENT_CACHE_SIZE
    else:
        connect_args["server_settings"] = {"jit": "off"}
        if cfg.DB_STATEMENT_CACHE_SIZE is not None:
            connect_args["statement_cache_size"] = cfg.DB_STATEMENT_CACHE_SIZE

    engine_kwargs: Dict[str, Any] = {
        "echo": False,
        "pool_pre_ping": True,
        "pool_size": cfg.DB_POOL_SIZE,
        "max_overflow": cfg.DB_MAX_OVERFLOW,
        "pool_timeout": cfg.DB_POOL_TIMEOUT,
        "pool_recycle": cfg.DB_POOL_RECYCLE,
        "connect_args": connect_args,
    }
    return async_url, engine_kwargs


DATABASE_URL, _engine_kwargs = build_engine_config(settings.DATABASE_URL, settings)
engine = create_async_engine(DATABASE_URL, **_engine_kwargs)

AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False,
    autocommit=False,
)


async def get_db() -> AsyncSession:
    async with AsyncSessionLocal() as session:
        yield session
