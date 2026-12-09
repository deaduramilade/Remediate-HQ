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
    CORS_ORIGINS: str = Field(default="")

    # Database & Cache (must be supplied by environment)
    DATABASE_URL: str | None = Field(default=None)
    REDIS_URL: str | None = Field(default=None)

    # Session & OTP Cryptographic Governance
    SESSION_SECRET_KEY: str | None = Field(default=None)
    SESSION_COOKIE_NAME: str = Field(default="rhq_session")
    OTP_PEPPER_SECRET: str | None = Field(default=None)
    USER_SESSION_TTL_HOURS: int = Field(default=24, ge=1, le=24)
    ADMIN_SESSION_TTL_HOURS: int = Field(default=12, ge=1, le=12)
    # Cloudflare Turnstile step-up lock windows (minutes). Once elapsed since sign-in or the
    # last Turnstile resume, protected APIs return 423 until the session re-verifies.
    # Resuming never extends the absolute 24h / 12h non-sliding cap above.
    USER_SESSION_LOCK_MINUTES: int = Field(default=20, ge=1, le=60)
    ADMIN_SESSION_LOCK_MINUTES: int = Field(default=30, ge=1, le=60)
    OTP_TTL_MINUTES: int = Field(default=10, ge=1, le=15)

    # Cloudflare Turnstile
    CLOUDFLARE_TURNSTILE_SECRET_KEY: str | None = Field(default=None)
    TURNSTILE_SECRET_KEY: str | None = Field(default=None)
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
    EMAIL_FROM: str | None = Field(default=None)

    # Passwordless FIDO2 / WebAuthn Passkeys
    WEBAUTHN_RP_ID: str | None = Field(default=None)
    WEBAUTHN_RP_NAME: str = Field(default="RemediateHQ")
    WEBAUTHN_ALLOWED_ORIGINS: str = Field(default="")
    WEBAUTHN_ORIGIN: str = Field(default="")
    APP_BASE_URL: str = Field(default="")

    # Private Object Storage (Protected Evidence Attachments — Backblaze B2 / S3 + Volume)
    PRIVATE_STORAGE_DIR: str = Field(default="storage/private")
    STORAGE_BUCKET_NAME: str | None = Field(default=None)
    STORAGE_REGION: str = Field(default="us-east-1")
    STORAGE_ENDPOINT_URL: str | None = Field(default=None)
    STORAGE_ACCESS_KEY_ID: str | None = Field(default=None)
    STORAGE_SECRET_ACCESS_KEY: str | None = Field(default=None)
    SIGNED_URL_TTL_SECONDS: int = Field(default=300, ge=60, le=900)
    MAX_UPLOAD_SIZE_MB: int = Field(default=10, ge=1, le=25)

    # Optional Error Monitoring (Sentry)
    SENTRY_DSN: str | None = Field(default=None)

    def model_post_init(self, __context: object) -> None:
        if not self.CLOUDFLARE_TURNSTILE_SECRET_KEY and self.TURNSTILE_SECRET_KEY:
            self.CLOUDFLARE_TURNSTILE_SECRET_KEY = self.TURNSTILE_SECRET_KEY
        if not self.EMAIL_FROM_ADDRESS and self.EMAIL_FROM:
            self.EMAIL_FROM_ADDRESS = self.EMAIL_FROM
        if not self.NEXT_PUBLIC_APP_URL and self.APP_BASE_URL:
            self.NEXT_PUBLIC_APP_URL = self.APP_BASE_URL
        if self.WEBAUTHN_ORIGIN and self.WEBAUTHN_ORIGIN not in self.WEBAUTHN_ALLOWED_ORIGINS:
            self.WEBAUTHN_ALLOWED_ORIGINS = ",".join(
                p for p in (self.WEBAUTHN_ALLOWED_ORIGINS, self.WEBAUTHN_ORIGIN) if p
            )

    @property
    def cors_origins_list(self) -> list[str]:
        """Parse comma-separated CORS origins from CORS_ALLOWED_ORIGINS and CORS_ORIGINS."""
        raw = ",".join(part for part in (self.CORS_ALLOWED_ORIGINS, self.CORS_ORIGINS) if part)
        seen: list[str] = []
        for origin in raw.split(","):
            cleaned = origin.strip().rstrip("/")
            if cleaned and cleaned not in seen:
                seen.append(cleaned)
        return seen

    @property
    def webauthn_origins_list(self) -> list[str]:
        """Resolve allowed WebAuthn origins strictly from environment configuration."""
        origins: list[str] = []
        for origin in self.WEBAUTHN_ALLOWED_ORIGINS.split(","):
            cleaned = origin.strip().rstrip("/")
            if cleaned and cleaned not in origins:
                origins.append(cleaned)
        app_origin = self.NEXT_PUBLIC_APP_URL.strip().rstrip("/")
        if app_origin and app_origin not in origins:
            origins.append(app_origin)
        for origin in self.cors_origins_list:
            if origin not in origins:
                origins.append(origin)
        return origins


@lru_cache
def get_settings() -> Settings:
    """Return cached settings instance loaded from environment variables."""
    return Settings()
