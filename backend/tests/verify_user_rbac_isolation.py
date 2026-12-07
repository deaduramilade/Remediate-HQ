"""ASGI-level HTTP security verification: least-privilege USER cannot access internal GRC endpoints."""

from __future__ import annotations

import asyncio
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

os.environ["ENVIRONMENT"] = "development"
os.environ["DATABASE_URL"] = ""
os.environ["RESEND_API_KEY"] = ""
os.environ["SMTP_HOST"] = ""

from app.main import app
from app.services.grc_service import warmup_store_on_startup
from app.services.session_service import _resolve_or_provision_user, create_user_session


async def _asgi_get(path: str, token: str) -> int:
    route_path, _, query = path.partition("?")
    status_code = 0

    async def receive():
        return {"type": "http.request", "body": b"", "more_body": False}

    async def send(message):
        nonlocal status_code
        if message["type"] == "http.response.start":
            status_code = int(message["status"])

    scope = {
        "type": "http",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "method": "GET",
        "scheme": "http",
        "path": route_path,
        "raw_path": route_path.encode("utf-8"),
        "query_string": query.encode("utf-8"),
        "headers": [(b"authorization", f"Bearer {token}".encode("utf-8"))],
        "client": ("127.0.0.1", 12345),
        "server": ("testserver", 80),
    }
    await app(scope, receive, send)
    return status_code


async def run_all() -> None:
    warmup_store_on_startup()
    usr, _ = _resolve_or_provision_user("basic.rbac@gmail.com", "Basic User", default_role="USER")
    owner, _ = _resolve_or_provision_user("owner.rbac@outlook.com", "Control Owner", default_role="CONTROL_OWNER")

    usr_token, _ = create_user_session(email=usr.email, auth_provider="EMAIL_OTP", full_name=usr.full_name)
    owner_token, _ = create_user_session(email=owner.email, auth_provider="EMAIL_OTP", full_name=owner.full_name)

    blocked_for_user = [
        "/api/grc/dashboard",
        "/api/grc/users",
        "/api/grc/controls",
        "/api/grc/evidence",
        "/api/grc/testing",
        "/api/grc/findings",
        "/api/grc/audit-logs",
        "/api/grc/reports/export?type=assurance_report&format=csv",
    ]
    for path in blocked_for_user:
        code = await _asgi_get(path, usr_token)
        assert code == 403, f"Expected 403 for USER on {path}, got {code}"
    print(f"[PASS 1/3] Standard USER blocked (403) across all {len(blocked_for_user)} internal GRC routes.")

    allowed_for_user = [
        "/api/grc/cases/mine",
        "/api/grc/messages",
        "/api/grc/notifications",
        "/api/grc/privacy/overview",
        "/api/grc/access-requests/mine",
    ]
    for path in allowed_for_user:
        code = await _asgi_get(path, usr_token)
        assert code == 200, f"Expected 200 for USER on {path}, got {code}"
    print(f"[PASS 2/3] Standard USER retains 200 OK on all {len(allowed_for_user)} allowed user routes.")

    for path in blocked_for_user:
        code = await _asgi_get(path, owner_token)
        assert code == 200, f"Expected 200 for CONTROL_OWNER on {path}, got {code}"
    print(f"[PASS 3/3] CONTROL_OWNER retains 200 OK on all {len(blocked_for_user)} internal GRC routes.")
    print("ALL 3/3 HTTP RBAC ISOLATION SECURITY CHECKS PASSED.")


if __name__ == "__main__":
    asyncio.run(run_all())
