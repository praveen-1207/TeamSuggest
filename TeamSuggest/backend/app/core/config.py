"""Application settings. Every secret/credential comes from environment variables."""
from __future__ import annotations

from functools import lru_cache
from typing import Annotated, Literal
from urllib.parse import parse_qs, urlparse

from pydantic import SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

INSECURE_SECRET_MARKERS = ("change-me", "changeme", "secret", "example")


def normalize_database_url(url: str) -> str:
    """Accept Neon/Heroku style URLs and force the psycopg (v3) SQLAlchemy driver.

    Neon hands out ``postgresql://user:pw@host/db?sslmode=require``; SQLAlchemy needs
    ``postgresql+psycopg://``. Query parameters (sslmode, channel_binding, ...) are kept
    verbatim because libpq understands them.
    """
    url = url.strip()
    for prefix in ("postgres://", "postgresql://"):
        if url.startswith(prefix):
            return "postgresql+psycopg://" + url[len(prefix):]
    if url.startswith("postgresql+psycopg://"):
        return url
    raise ValueError("DATABASE_URL must be a PostgreSQL URL (postgresql://...)")


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    environment: Literal["development", "test", "production"] = "development"
    log_level: str = "INFO"
    enable_docs: bool | None = None  # default: on outside production

    # --- database (Neon PostgreSQL) -------------------------------------------------
    database_url: str
    # Direct, non-pooled Neon URL used only by Alembic (required in production).
    database_url_direct: str | None = None
    db_pool_size: int = 5
    db_max_overflow: int = 5
    db_connect_timeout: int = 15      # seconds; Neon may need a few seconds to wake from scale-to-zero
    db_connect_retries: int = 3       # attempts per new connection (exponential back-off 0.5s, 1s, ...)

    # --- auth -----------------------------------------------------------------------
    jwt_secret: SecretStr
    team_joining_code_encryption_key: SecretStr | None = None
    jwt_algorithm: Literal["HS256"] = "HS256"
    jwt_issuer: str = "teamsuggest"
    access_token_minutes: int = 15
    refresh_token_days: int = 7
    refresh_cookie_name: str = "ts_refresh"
    cookie_secure: bool | None = None  # default: True in production
    cookie_samesite: Literal["lax", "strict", "none"] | None = None  # Render proxy mode sets lax explicitly

    # --- http -----------------------------------------------------------------------
    cors_origins: Annotated[list[str], NoDecode] = ["http://localhost:5173"]
    max_request_bytes: int = 64 * 1024

    # --- brute-force protection (per process; see docs for multi-instance caveat) ---------
    login_max_failures: int = 5
    login_window_seconds: int = 15 * 60
    login_ip_max_per_minute: int = 30
    # Failures per e-mail from ANY ip. Unspoofable by header tricks, so it is the authoritative brute-force cap.
    login_email_max_failures: int = 10

    # Number of trusted reverse-proxy hops in front of the app (0 = none: use the socket peer address).
    # Vercel rewrite -> Render load balancer = 2. X-Forwarded-For is read from the RIGHT, never the left.
    trusted_proxy_hops: int = 0

    # --- optional AI (OpenRouter). Disabled unless explicitly configured --------------------
    ai_enabled: bool = False
    openrouter_api_key: SecretStr | None = None
    openrouter_model: str | None = None
    openrouter_base_url: str = "https://openrouter.ai/api/v1"
    ai_timeout_seconds: float = 20.0

    @field_validator("cors_origins", mode="before")
    @classmethod
    def _split_origins(cls, v):
        if isinstance(v, str):
            return [o.strip().rstrip("/") for o in v.split(",") if o.strip()]
        return v

    @field_validator("database_url", "database_url_direct")
    @classmethod
    def _normalize_url(cls, v):
        return normalize_database_url(v) if v else v

    @model_validator(mode="after")
    def _validate(self):
        secret = self.jwt_secret.get_secret_value()
        if len(secret) < 32:
            raise ValueError("JWT_SECRET must be at least 32 characters")
        code_key = self.team_joining_code_encryption_key.get_secret_value() if self.team_joining_code_encryption_key else None
        if code_key is not None and len(code_key) < 32:
            raise ValueError("TEAM_JOINING_CODE_ENCRYPTION_KEY must be at least 32 characters")
        if self.environment == "production":
            if any(m in secret.lower() for m in INSECURE_SECRET_MARKERS):
                raise ValueError("JWT_SECRET looks like a placeholder; generate a real one")
            if code_key is None:
                raise ValueError("TEAM_JOINING_CODE_ENCRYPTION_KEY must be set in production")
            if any(m in code_key.lower() for m in INSECURE_SECRET_MARKERS):
                raise ValueError("TEAM_JOINING_CODE_ENCRYPTION_KEY looks like a placeholder; generate a real one")
            # CORS_ORIGINS must be set deliberately: the development default (localhost) must never leak into production
            if "cors_origins" not in self.model_fields_set or not self.cors_origins or "*" in self.cors_origins:
                raise ValueError("CORS_ORIGINS must be set explicitly (exact origins, no wildcard) in production")
            bad = [o for o in self.cors_origins if not o.startswith("https://")]
            if bad:
                raise ValueError(f"CORS_ORIGINS must be https:// origins in production (got: {', '.join(bad)})")
            # Never talk to the database in clear text in production (Neon requires TLS anyway).
            q = parse_qs(urlparse(self.database_url).query)
            if q.get("sslmode", ["prefer"])[0] not in ("require", "verify-ca", "verify-full"):
                raise ValueError("DATABASE_URL must include sslmode=require (or verify-full) in production")
            # Alembic DDL must use Neon's direct endpoint, not PgBouncer transaction pooling.
            if not self.database_url_direct:
                raise ValueError("DATABASE_URL_DIRECT is required in production for safe Alembic migrations")
            direct = urlparse(self.database_url_direct)
            if direct.hostname and "-pooler" in direct.hostname:
                raise ValueError("DATABASE_URL_DIRECT must use Neon's direct (non-pooler) endpoint")
            direct_q = parse_qs(direct.query)
            if direct_q.get("sslmode", ["prefer"])[0] not in ("require", "verify-ca", "verify-full"):
                raise ValueError("DATABASE_URL_DIRECT must include sslmode=require (or verify-full) in production")
            if self.cookie_samesite == "none" and self.cookie_secure is False:
                raise ValueError("SameSite=None cookies must be Secure")
        if self.trusted_proxy_hops < 0 or self.trusted_proxy_hops > 5:
            raise ValueError("TRUSTED_PROXY_HOPS must be between 0 and 5")
        return self

    # derived values --------------------------------------------------------------------
    @property
    def is_production(self) -> bool:
        return self.environment == "production"

    @property
    def docs_enabled(self) -> bool:
        return self.enable_docs if self.enable_docs is not None else not self.is_production

    @property
    def cookie_secure_effective(self) -> bool:
        return self.cookie_secure if self.cookie_secure is not None else self.is_production

    @property
    def cookie_samesite_effective(self) -> str:
        if self.cookie_samesite:
            return self.cookie_samesite
        # Same-origin Vercel /api rewrite is the recommended production topology.
        return "lax"

    @property
    def ai_active(self) -> bool:
        return bool(self.ai_enabled and self.openrouter_api_key and self.openrouter_model)


@lru_cache
def get_settings() -> Settings:
    return Settings()  # type: ignore[call-arg]
