"""RemediateHQ FastAPI service entrypoint."""

from datetime import datetime, timezone

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes.auth import router as auth_router
from app.api.routes.grc import router as grc_router
from app.core.config import get_settings, validate_production_config
from app.schemas.grc import HealthResponse

settings = get_settings()

_config_problems = validate_production_config(settings)
if _config_problems:
    # Fail closed: never start a production API with missing secrets or unsafe settings.
    raise RuntimeError("Invalid production configuration: " + "; ".join(_config_problems))

app = FastAPI(
    title="RemediateHQ Compliance Assurance API",
    description=(
        "Control Evidence and Compliance Assurance Platform API for PayBridge NG "
        "(GRC208 Capstone). Enforces decoupled evidence vs. effectiveness, server-side "
        "Segregation of Duties, immutable version history, and strict session TTLs."
    ),
    version="0.2.0",
)

cors_origins = settings.cors_origins_list
if not cors_origins and settings.ENVIRONMENT.strip().lower() == "development":
    cors_origins = [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ]

if cors_origins:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["*"],
    )

app.include_router(auth_router, prefix="/api/auth")
app.include_router(auth_router, prefix="/auth")
app.include_router(grc_router, prefix="/api/grc")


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

