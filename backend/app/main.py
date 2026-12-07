"""RemediateHQ FastAPI service entrypoint."""

import asyncio
from contextlib import asynccontextmanager, suppress
from datetime import datetime, timezone
import logging
from typing import AsyncIterator

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.routes.auth import router as auth_router
from app.api.routes.grc import router as grc_router
from app.core.config import get_settings
from app.schemas.grc import HealthResponse
from app.services.grc_service import warmup_store_on_startup
from app.services.privacy_service import process_daily_dsar_reminders

logger = logging.getLogger("remediatehq.api")
settings = get_settings()


async def _dsar_daily_reminder_loop() -> None:
    """Periodic background sweep sending daily reminders for uncollected 7-day DSAR exports."""
    while True:
        try:
            await process_daily_dsar_reminders()
        except Exception as exc:
            logger.warning("DSAR daily reminder sweep error (non-fatal): %s", exc)
        await asyncio.sleep(6 * 3600)


@asynccontextmanager
async def _lifespan(_app: FastAPI) -> AsyncIterator[None]:
    warmup_store_on_startup()
    reminder_task = asyncio.create_task(_dsar_daily_reminder_loop())
    try:
        yield
    finally:
        reminder_task.cancel()
        with suppress(asyncio.CancelledError):
            await reminder_task


_is_production = settings.ENVIRONMENT.strip().lower() == "production"

app = FastAPI(
    title="RemediateHQ Compliance Assurance API",
    description=(
        "Control Evidence and Compliance Assurance Platform API for PayBridge NG "
        "(GRC208 Capstone). Enforces decoupled evidence vs. effectiveness, server-side "
        "Segregation of Duties, immutable version history, and strict session TTLs."
    ),
    version="1.0.0",
    lifespan=_lifespan,
    docs_url=None if _is_production else "/docs",
    redoc_url=None if _is_production else "/redoc",
    openapi_url=None if _is_production else "/openapi.json",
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
        allow_headers=["Content-Type", "Authorization", "Accept", "X-Requested-With"],
        expose_headers=["Content-Disposition", "X-RHQ-Session-State"],
    )

app.include_router(auth_router, prefix="/api/auth")
app.include_router(auth_router, prefix="/auth")
app.include_router(grc_router, prefix="/api/grc")


@app.exception_handler(Exception)
async def _unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    """Log full traceback server-side and return structured JSON without leaking credentials."""
    logger.exception("Unhandled error on %s %s", request.method, request.url.path)
    if _is_production:
        return JSONResponse(
            status_code=500,
            content={"detail": "Internal server error. Please retry or contact support."},
        )
    exc_name = type(exc).__name__
    raw_msg = str(exc).strip().splitlines()[0] if str(exc).strip() else "Unexpected server error"
    # Strip any accidental DSN or credential strings from message
    if "://" in raw_msg or "re_" in raw_msg or "password" in raw_msg.lower():
        safe_msg = "Internal service configuration or upstream error. Check backend logs."
    else:
        safe_msg = raw_msg[:180]
    return JSONResponse(
        status_code=500,
        content={"detail": f"Server error ({exc_name}): {safe_msg}"},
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
