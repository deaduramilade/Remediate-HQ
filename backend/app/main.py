"""RemediateHQ FastAPI service entrypoint."""

from datetime import datetime, timezone

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import get_settings
from app.schemas.grc import HealthResponse

settings = get_settings()

app = FastAPI(
    title="RemediateHQ Compliance Assurance API",
    description=(
        "Control Evidence and Compliance Assurance Platform API for PayBridge NG "
        "(GRC208 Capstone). Enforces decoupled evidence vs. effectiveness, server-side "
        "Segregation of Duties, immutable version history, and strict session TTLs."
    ),
    version="0.1.0",
)

if settings.cors_origins_list:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins_list,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["*"],
    )


@app.get("/api/health", response_model=HealthResponse, tags=["System"])
def health_check() -> HealthResponse:
    """Return service status without leaking secrets or internal infrastructure state."""
    return HealthResponse(
        status="ok",
        platform=settings.APP_NAME,
        tenant_context=settings.ORG_NAME,
        environment=settings.ENVIRONMENT,
        timestamp_utc=datetime.now(timezone.utc),
    )
