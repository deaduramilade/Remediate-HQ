"""Environment-driven application configuration for RemediateHQ.

All credentials, database URLs, and cryptographic secrets must be supplied via
environment variables (see root `.env.example`). No secrets are hardcoded here.
"""

from functools import lru_cache
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Typed application settings loaded from environment variables."""

    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=True,
    )

    # Application & CORS
    ENVIRONMENT: str = Field(default="development")
    APP_NAME: str = Field(default="RemediateHQ")
    ORG_NAME: str = Field(default="PayBridge NG")
    NEXT_PUBLIC_APP_URL: str = Field(default="http://localhost:3000")
    CORS_ALLOWED_ORIGINS: str = Field(default="")

    # Database & Cache (must be supplied by environment)
    DATABASE_URL: str | None = Field(default=None)
    REDIS_URL: str | None = Field(default=None)

    # Session & OTP Cryptographic Governance
    SESSION_SECRET_KEY: str | None = Field(default=None)
    SESSION_COOKIE_NAME: str = Field(default="rhq_session")
    OTP_PEPPER_SECRET: str | None = Field(default=None)
    USER_SESSION_TTL_HOURS: int = Field(default=24, ge=1, le=24)
    ADMIN_SESSION_TTL_HOURS: int = Field(default=12, ge=1, le=12)
    OTP_TTL_MINUTES: int = Field(default=10, ge=1, le=15)

    # Cloudflare Turnstile
    CLOUDFLARE_TURNSTILE_SECRET_KEY: str | None = Field(default=None)
    CLOUDFLARE_TURNSTILE_VERIFY_URL: str = Field(
        default="https://challenges.cloudflare.com/turnstile/v0/siteverify"
    )

    # Transactional Email (Resend / SMTP)
    EMAIL_PROVIDER: str = Field(default="resend")
    RESEND_API_KEY: str | None = Field(default=None)
    SMTP_HOST: str | None = Field(default=None)
    SMTP_PORT: int = Field(default=587)
    SMTP_USER: str | None = Field(default=None)
    SMTP_PASSWORD: str | None = Field(default=None)
    EMAIL_FROM_ADDRESS: str | None = Field(default=None)

    # OAuth 2.0 / OIDC (Google & Microsoft Entra ID)
    GOOGLE_CLIENT_ID: str | None = Field(default=None)
    GOOGLE_CLIENT_SECRET: str | None = Field(default=None)
    GOOGLE_REDIRECT_URI: str | None = Field(default=None)
    MICROSOFT_CLIENT_ID: str | None = Field(default=None)
    MICROSOFT_CLIENT_SECRET: str | None = Field(default=None)
    MICROSOFT_TENANT_ID: str = Field(default="common")
    MICROSOFT_REDIRECT_URI: str | None = Field(default=None)

    # Private Object Storage (Protected Evidence Attachments)
    STORAGE_BACKEND: str = Field(default="auto")  # auto | local | s3
    PRIVATE_STORAGE_DIR: str = Field(default="storage/private")
    STORAGE_BUCKET_NAME: str | None = Field(default=None)
    STORAGE_REGION: str = Field(default="auto")
    STORAGE_ENDPOINT_URL: str | None = Field(default=None)
    STORAGE_ACCESS_KEY_ID: str | None = Field(default=None)
    STORAGE_SECRET_ACCESS_KEY: str | None = Field(default=None)
    SIGNED_URL_TTL_SECONDS: int = Field(default=300, ge=60, le=900)
    MAX_UPLOAD_SIZE_MB: int = Field(default=10, ge=1, le=25)

    @property
    def cors_origins_list(self) -> list[str]:
        """Parse comma-separated CORS origins from environment."""
        return [
            origin.strip()
            for origin in self.CORS_ALLOWED_ORIGINS.split(",")
            if origin.strip()
        ]


@lru_cache
def get_settings() -> Settings:
    """Return cached settings instance loaded from environment variables."""
    return Settings()



_PLACEHOLDER_MARKERS = ("placeholder", "replace_with", "changeme", "dummy", "your-")


def _is_set(value: str | None) -> bool:
    return bool(value and value.strip() and not any(m in value.lower() for m in _PLACEHOLDER_MARKERS))


def validate_production_config(settings: Settings) -> list[str]:
    """Return a list of problems that must block startup in production/staging (empty = ok)."""
    if settings.ENVIRONMENT.strip().lower() not in ("production", "prod", "staging"):
        return []
    problems: list[str] = []
    for name in ("DATABASE_URL", "SESSION_SECRET_KEY", "OTP_PEPPER_SECRET"):
        if not _is_set(getattr(settings, name)):
            problems.append(f"{name} is missing or a placeholder")
    if not settings.cors_origins_list:
        problems.append("CORS_ALLOWED_ORIGINS must list the frontend origin(s)")
    if "*" in settings.cors_origins_list:
        problems.append("CORS_ALLOWED_ORIGINS must not contain '*'")
    backend = (settings.STORAGE_BACKEND or "auto").lower()
    s3_ok = all(
        _is_set(v)
        for v in (
            settings.STORAGE_ENDPOINT_URL,
            settings.STORAGE_ACCESS_KEY_ID,
            settings.STORAGE_SECRET_ACCESS_KEY,
            settings.STORAGE_BUCKET_NAME,
        )
    )
    if backend in ("auto", "s3") and not s3_ok:
        problems.append("S3/R2 storage credentials missing (or set STORAGE_BACKEND=local with a persistent volume)")
    return problems
