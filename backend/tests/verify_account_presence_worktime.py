"""Regression checks: auth activity emails, account settings/name edit, personal sessions,
admin work-time privacy, online presence, attendance log & work/deadline calendar.

Run:  PYTHONPATH=backend python backend/tests/verify_account_presence_worktime.py
"""

from __future__ import annotations

import base64
import hashlib
import json
import struct
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Coroutine

from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi import HTTPException
from pydantic import ValidationError

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.config import get_settings  # noqa: E402
from app.schemas.grc import (  # noqa: E402
    AccountSettingsUpdatePayload,
    PasskeyLoginVerifyPayload,
    PasskeyRegistrationVerifyPayload,
)
from app.services import grc_service as gs  # noqa: E402
from app.services import passkey_service as ps  # noqa: E402
from app.services import session_service as ss  # noqa: E402


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _cbor_uint(major: int, val: int) -> bytes:
    prefix = major << 5
    if val < 24:
        return bytes([prefix | val])
    if val < 256:
        return bytes([prefix | 24, val])
    return bytes([prefix | 25]) + struct.pack(">H", val)


def _cbor_encode(obj: Any) -> bytes:
    if isinstance(obj, int):
        return _cbor_uint(0, obj) if obj >= 0 else _cbor_uint(1, -1 - obj)
    if isinstance(obj, bytes):
        return _cbor_uint(2, len(obj)) + obj
    if isinstance(obj, str):
        raw = obj.encode("utf-8")
        return _cbor_uint(3, len(raw)) + raw
    if isinstance(obj, dict):
        out = bytearray(_cbor_uint(5, len(obj)))
        for k, v in obj.items():
            out.extend(_cbor_encode(k))
            out.extend(_cbor_encode(v))
        return bytes(out)
    raise TypeError(f"Unsupported test CBOR type: {type(obj)}")


def _run_coro(coro: Coroutine[Any, Any, Any]) -> Any:
    """Step an async coroutine without creating a ProactorEventLoop socket pair."""
    try:
        coro.send(None)
    except StopIteration as stop:
        return stop.value
    finally:
        coro.close()
    raise RuntimeError("Coroutine yielded unexpectedly during synchronous sandbox verification.")


def _mem_session(session_id):
    return next(s for s in ss._memory_store.sessions_by_hash.values() if s.id == session_id)


def _expect_status(fn, expected: int, label: str) -> None:
    try:
        fn()
    except HTTPException as exc:
        assert exc.status_code == expected, f"{label}: expected {expected}, got {exc.status_code}"
        return
    raise AssertionError(f"{label}: expected HTTP {expected}")


def run() -> None:
    ss._memory_store.reset()
    ps._passkey_store.reset()
    gs._grc_store.reset()
    get_settings.cache_clear()
    settings = get_settings()
    assert settings.ENVIRONMENT.strip().lower() == "development", "Run in development mode"

    # 1. Sign-up vs sign-in detection + auth activity email dispatch & preference opt-out
    signup_tok, signup_sess = ss.create_user_session(
        "new.operator@paybridge.ng",
        "EMAIL_OTP",
        full_name="New Operator",
        client_ip="10.20.30.40",
        user_agent="Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0",
    )
    assert signup_sess.auth_event == "sign_up"
    signup_mail_status = _run_coro(
        ss.dispatch_auth_activity_email(
            signup_sess,
            client_ip="10.20.30.40",
            user_agent="Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0",
        )
    )
    assert signup_mail_status in ("sent", "queued_sandbox")
    assert any(
        e["action"] == "AUTH_SIGN_UP_EMAIL_DISPATCHED"
        for e in ss._memory_store.audit_events
    )

    _, signin_sess = ss.create_user_session("new.operator@paybridge.ng", "EMAIL_OTP")
    assert signin_sess.auth_event == "sign_in"
    signin_mail_status = _run_coro(ss.dispatch_auth_activity_email(signin_sess))
    assert signin_mail_status in ("sent", "queued_sandbox")
    assert any(
        e["action"] == "AUTH_SIGN_IN_EMAIL_DISPATCHED"
        for e in ss._memory_store.audit_events
    )

    # Opt-out of sign-in email alerts
    ss.update_account_settings(
        signin_sess.user.id,
        AccountSettingsUpdatePayload(email_login_alerts=False),
    )
    refreshed_after_opt_out = ss.validate_session_token(signup_tok)
    assert refreshed_after_opt_out.user.email_login_alerts is False
    skipped = _run_coro(ss.dispatch_auth_activity_email(refreshed_after_opt_out))
    assert skipped == "skipped_by_preference"
    print("PASS [1/8]: Sign-up vs. sign-in detection & transactional email dispatch verified", flush=True)

    # 2. Account name editing, XSS/control sanitization, and immutability of role/email
    try:
        AccountSettingsUpdatePayload(full_name="<script>alert(1)</script>")
        raise AssertionError("HTML tags must be rejected in full_name")
    except ValidationError:
        pass
    try:
        AccountSettingsUpdatePayload.model_validate({"full_name": "Valid Name", "role": "SUPER_ADMIN"})
        raise AssertionError("Extra role field must be forbidden in AccountSettingsUpdatePayload")
    except ValidationError:
        pass

    updated_user, changes = ss.update_account_settings(
        signup_sess.user.id,
        AccountSettingsUpdatePayload(full_name="Amina   Yusuf", sound_enabled=False),
    )
    assert updated_user.full_name == "Amina Yusuf"
    assert updated_user.sound_enabled is False
    assert updated_user.role == "CONTROL_OWNER"
    assert len(changes) == 2
    assert ss.validate_session_token(signup_tok).user.full_name == "Amina Yusuf"
    print("PASS [2/8]: Account display name editing & sanitization verified (role immutable)", flush=True)

    # 3. Personal login session tracking + cross-user self-revocation guard (403)
    my_sessions = ss.list_user_sessions(
        user_id=signup_sess.user.id,
        current_session_id=signup_sess.session_id,
        role=signup_sess.user.role,
    )
    assert len(my_sessions) == 2
    assert sum(1 for item in my_sessions if item.is_current) == 1
    assert my_sessions[0].device_summary in ("Chrome on Windows", "Web Client")

    # Revoke older non-current session cleanly
    other_sess_id = next(s.session_id for s in my_sessions if not s.is_current)
    revoked_summary, is_curr = ss.revoke_own_session(refreshed_after_opt_out, other_sess_id)
    assert revoked_summary.is_revoked is True and is_curr is False

    # Cross-user revocation attempt must fail 403 Forbidden
    _, admin1_sess = ss.create_user_session(
        "dolapo.johnson@paybridge.ng",
        "EMAIL_OTP",
        user_agent="Mozilla/5.0 (Macintosh; Intel Mac OS X) Firefox/130.0",
    )
    _expect_status(
        lambda: ss.revoke_own_session(refreshed_after_opt_out, admin1_sess.session_id),
        403,
        "cross-user self-revocation",
    )
    print("PASS [3/8]: Personal session tracker & 403 cross-user isolation verified", flush=True)

    # 4. Bounded admin work-time heartbeat + strict caller-only privacy (403 for standard user)
    _expect_status(
        lambda: ss.get_admin_work_time(refreshed_after_opt_out),
        403,
        "non-admin work-time access",
    )

    with ss._memory_store.lock:
        _mem_session(admin1_sess.session_id).last_seen_at = (
            datetime.now(timezone.utc) - timedelta(seconds=600)
        )
    hb = ss.record_presence_heartbeat(admin1_sess, "/admin?tab=triage")
    # Idle 600s interval must be clamped cleanly to MAX_HEARTBEAT_CREDIT_SECONDS (90s)
    assert hb.worked_seconds == 90, f"Expected clamped 90s credit, got {hb.worked_seconds}"
    assert hb.current_route == "/admin"

    with ss._memory_store.lock:
        _mem_session(admin1_sess.session_id).last_seen_at = (
            datetime.now(timezone.utc) - timedelta(seconds=30)
        )
    hb2 = ss.record_presence_heartbeat(admin1_sess, "/findings")
    assert 119 <= hb2.worked_seconds <= 121

    # Second Super-Admin session has its own separate work time (never mixed)
    _, admin2_sess = ss.create_user_session("samuel.okunribido@paybridge.ng", "EMAIL_OTP")
    wt1 = ss.get_admin_work_time(admin1_sess)
    wt2 = ss.get_admin_work_time(admin2_sess)
    assert wt1.user_id == admin1_sess.user.id and wt1.total_seconds >= 119
    assert wt2.user_id == admin2_sess.user.id and wt2.total_seconds < 5
    print("PASS [4/8]: Bounded admin work-time tracking & profile-only privacy verified", flush=True)

    # 5. Live Admin & Super-Admin presence board + banner events + ZERO leaked work hours
    _expect_status(
        lambda: ss.list_admin_presence_records(refreshed_after_opt_out, gs.list_audit_logs()),
        403,
        "non-admin presence access",
    )
    presence = ss.list_admin_presence_records(admin2_sess, gs.list_audit_logs())
    assert presence.online_count == 2
    assert len(presence.activity_heatmap) == 70
    assert any(m.is_online and m.current_route == "/findings" for m in presence.admins)
    for member in presence.admins:
        dumped = member.model_dump()
        assert "worked_seconds" not in dumped and "total_hours" not in dumped
    assert any(e.event_type == "login" and e.admin_id == admin2_sess.user.id for e in presence.recent_auth_events)
    print("PASS [5/8]: Admin online presence board, banner events & zero hour leakage verified", flush=True)

    # 6. Private Admin Attendance Log & Monthly Work/Deadline Calendar
    attendance = ss.get_admin_attendance_log(admin1_sess, gs.list_audit_logs())
    assert attendance.admin_id == admin1_sess.user.id
    assert attendance.total_sessions >= 1 and attendance.total_worked_seconds >= 119
    assert all(
        e.device_summary == "Firefox on macOS"
        for e in attendance.entries
        if e.session_id == admin1_sess.session_id
    )

    today_wat = (datetime.now(timezone.utc) + timedelta(hours=1)).date()
    cal = gs.get_admin_calendar(admin1_sess, year=today_wat.year, month=today_wat.month)
    assert cal.year == today_wat.year and cal.month == today_wat.month
    assert any(ev.category == "work_session" for ev in cal.events)
    assert any(ev.category == "milestone" for ev in cal.events)
    print("PASS [6/8]: Admin attendance ledger & Work/Deadline calendar verified", flush=True)

    # 7. Activity-responsive work timer (active_input resets 0s; static/away/tab_close bounded)
    #    & profile-only calendar privacy (no numeric hours leaked on calendar events)
    before_sec = _mem_session(admin1_sess.session_id).worked_seconds
    with ss._memory_store.lock:
        _mem_session(admin1_sess.session_id).last_seen_at = (
            datetime.now(timezone.utc) - timedelta(seconds=45)
        )
    # get_admin_work_time must NOT silently inflate totals with un-flushed wall-clock seconds
    wt_before_flush = ss.get_admin_work_time(admin1_sess)
    assert wt_before_flush.current_session_seconds == before_sec, (
        f"Expected stored {before_sec}s without silent wall-clock inflation, got {wt_before_flush.current_session_seconds}"
    )

    hb_active = ss.record_presence_heartbeat(
        admin1_sess,
        "/controls",
        event_type="active_input",
        client_elapsed_seconds=30,
    )
    assert hb_active.credited_seconds == 0
    assert hb_active.worked_seconds == before_sec
    assert hb_active.event_type == "active_input"

    # Forged client_elapsed_seconds (250s) with only 25s server wall-clock elapsed -> clamped to ~25s
    with ss._memory_store.lock:
        _mem_session(admin1_sess.session_id).last_seen_at = (
            datetime.now(timezone.utc) - timedelta(seconds=25)
        )
    hb_static_forged = ss.record_presence_heartbeat(
        admin1_sess,
        "/controls",
        event_type="static_tick",
        client_elapsed_seconds=250,
    )
    assert 24 <= hb_static_forged.credited_seconds <= 26, (
        f"Expected server wall-clock clamp ~25s, got {hb_static_forged.credited_seconds}"
    )

    # Static tick after 600s idle -> clamped strictly to 90s
    with ss._memory_store.lock:
        _mem_session(admin1_sess.session_id).last_seen_at = (
            datetime.now(timezone.utc) - timedelta(seconds=600)
        )
    hb_static_cap = ss.record_presence_heartbeat(
        admin1_sess,
        "/controls",
        event_type="static_tick",
        client_elapsed_seconds=90,
    )
    assert hb_static_cap.credited_seconds == 90

    # Abandoned tab (2 hours away) on away_flush and tab_close -> clamped strictly to 300s
    for away_event in ("away_flush", "tab_close"):
        with ss._memory_store.lock:
            _mem_session(admin1_sess.session_id).last_seen_at = (
                datetime.now(timezone.utc) - timedelta(hours=2)
            )
        hb_away = ss.record_presence_heartbeat(
            admin1_sess,
            "/controls",
            event_type=away_event,  # type: ignore[arg-type]
            client_elapsed_seconds=300,
        )
        assert hb_away.credited_seconds == 300, (
            f"{away_event} must clamp runaway 2h interval to 300s, got {hb_away.credited_seconds}"
        )

    # Calendar work_session events must never expose numeric hours outside /settings -> Account
    work_cal_events = [ev for ev in cal.events if ev.category == "work_session"]
    assert work_cal_events, "Expected at least one work_session calendar marker"
    for ev in work_cal_events:
        assert ev.hours_worked is None, f"Calendar event leaked hours_worked={ev.hours_worked}"
        assert "h active" not in ev.subtitle.lower(), f"Calendar subtitle leaked hours: {ev.subtitle}"
    print("PASS [7/8]: Activity-responsive work timer & profile-only calendar privacy verified", flush=True)

    # 8. Findings/CAPA SLA countdown ('11h' vs '23h') & WAT (+01:00) midnight boundary checks
    wat_1230 = datetime(2026, 11, 24, 12, 30, 0, tzinfo=ss.WAT_TZ)
    _, rem_sec_11, rem_hrs_11, overdue_11, label_11 = gs.compute_capa_sla_snapshot(
        date(2026, 11, 24), "Open", now=wat_1230
    )
    assert overdue_11 is False
    assert rem_hrs_11 == 11, f"Expected 11h remaining, got {rem_hrs_11}h"
    assert 11 * 3600 <= rem_sec_11 < 12 * 3600
    assert label_11.startswith("11h") and "23h" not in label_11 and not label_11.startswith("12h"), (
        f"Unexpected 11h SLA label: {label_11}"
    )

    # Exact 11h 0m 0s remaining -> "11h left"
    wat_exact_11 = datetime(2026, 11, 24, 12, 59, 59, tzinfo=ss.WAT_TZ)
    _, rem_sec_exact, rem_hrs_exact, overdue_exact, label_exact = gs.compute_capa_sla_snapshot(
        date(2026, 11, 24), "Open", now=wat_exact_11
    )
    assert overdue_exact is False and rem_hrs_exact == 11 and rem_sec_exact == 11 * 3600
    assert label_exact == "11h left", f"Expected '11h left', got '{label_exact}'"

    # 2026-11-24 23:05:00Z == 2026-11-25 00:05:00+01:00 WAT (past WAT deadline while UTC is still Nov 24!)
    utc_still_nov24_wat_nov25 = datetime(2026, 11, 24, 23, 5, 0, tzinfo=timezone.utc)
    _, rem_sec_ov, rem_hrs_ov, overdue_wat, label_ov = gs.compute_capa_sla_snapshot(
        date(2026, 11, 24), "Open", now=utc_still_nov24_wat_nov25
    )
    assert overdue_wat is True and rem_sec_ov == 0 and rem_hrs_ov == 0
    assert label_ov.startswith("Overdue")

    # Closed finding past due date is never overdue
    _, rem_sec_cl, rem_hrs_cl, overdue_cl, label_cl = gs.compute_capa_sla_snapshot(
        date(2026, 11, 10), "Closed", now=wat_1230
    )
    assert overdue_cl is False and rem_sec_cl == 0 and rem_hrs_cl == 0 and label_cl == "Closed"

    # Seeded PayBridge NG findings expose populated SLA metadata (incl. overdue FND-04)
    seeded_findings = gs.list_findings()
    fnd04 = next(f for f in seeded_findings if f.id == "FND-04")
    assert fnd04.is_overdue is True and fnd04.sla_remaining_seconds == 0
    assert fnd04.sla_due_at is not None and fnd04.sla_label.startswith("Overdue")
    fnd02 = next(f for f in seeded_findings if f.id == "FND-02")
    assert fnd02.sla_due_at is not None and fnd02.sla_remaining_seconds > 0 and fnd02.sla_label.endswith("left")
    print("PASS [8/9]: Findings/CAPA WAT SLA countdown ('11h' vs '23h') verified", flush=True)

    # 9. Passwordless FIDO2 / WebAuthn Passkey registration, ES256 sign-in, replay & clone guards
    reg_opts = ps.create_passkey_registration_options(admin1_sess)
    priv_key = ec.generate_private_key(ec.SECP256R1())
    pub_nums = priv_key.public_key().public_numbers()
    cose_key = _cbor_encode(
        {
            1: 2,  # EC2
            3: -7,  # ES256
            -1: 1,  # P-256
            -2: pub_nums.x.to_bytes(32, "big"),
            -3: pub_nums.y.to_bytes(32, "big"),
        }
    )
    raw_cred_id = b"rhq-test-passkey-cred-001"
    cred_id_b64 = _b64url(raw_cred_id)
    rp_id_hash = hashlib.sha256(b"localhost").digest()
    reg_auth_data = (
        rp_id_hash
        + bytes([0x41])  # UP | AT
        + struct.pack(">I", 1)  # sign_count = 1
        + (b"\x00" * 16)  # aaguid
        + struct.pack(">H", len(raw_cred_id))
        + raw_cred_id
        + cose_key
    )
    att_obj = _cbor_encode({"fmt": "none", "attStmt": {}, "authData": reg_auth_data})
    reg_client_data = json.dumps(
        {
            "type": "webauthn.create",
            "challenge": reg_opts.public_key["challenge"],
            "origin": "http://localhost:3000",
        }
    ).encode("utf-8")

    registered_pk = ps.verify_and_store_passkey_registration(
        admin1_sess,
        PasskeyRegistrationVerifyPayload(
            challenge_id=reg_opts.challenge_id,
            credential_id=cred_id_b64,
            client_data_json=_b64url(reg_client_data),
            attestation_object=_b64url(att_obj),
            device_name="Admin Laptop Touch ID",
            transports=["internal"],
        ),
    )
    assert registered_pk.device_name == "Admin Laptop Touch ID"
    assert registered_pk.sign_count == 1
    assert len(ps.list_user_passkeys(admin1_sess.user.id)) == 1

    # Replaying the same registration challenge must fail 401
    _expect_status(
        lambda: ps.verify_and_store_passkey_registration(
            admin1_sess,
            PasskeyRegistrationVerifyPayload(
                challenge_id=reg_opts.challenge_id,
                credential_id=cred_id_b64,
                client_data_json=_b64url(reg_client_data),
                attestation_object=_b64url(att_obj),
            ),
        ),
        401,
        "passkey registration challenge replay",
    )

    # Disallowed origin must fail 403
    bad_origin_opts = ps.create_passkey_login_options(email="dolapo.johnson@paybridge.ng")
    bad_client_data = json.dumps(
        {
            "type": "webauthn.get",
            "challenge": bad_origin_opts.public_key["challenge"],
            "origin": "https://evil.example",
        }
    ).encode("utf-8")
    bad_auth_data = rp_id_hash + bytes([0x01]) + struct.pack(">I", 2)
    bad_sig = priv_key.sign(
        bad_auth_data + hashlib.sha256(bad_client_data).digest(),
        ec.ECDSA(hashes.SHA256()),
    )
    _expect_status(
        lambda: ps.verify_passkey_login(
            PasskeyLoginVerifyPayload(
                challenge_id=bad_origin_opts.challenge_id,
                credential_id=cred_id_b64,
                client_data_json=_b64url(bad_client_data),
                authenticator_data=_b64url(bad_auth_data),
                signature=_b64url(bad_sig),
            )
        ),
        403,
        "passkey login disallowed origin",
    )

    # Valid ES256 passwordless login -> issues strict 12h Admin session with auth_provider=PASSKEY
    login_opts = ps.create_passkey_login_options(email="dolapo.johnson@paybridge.ng")
    assert any(c["id"] == cred_id_b64 for c in login_opts.public_key["allowCredentials"])
    login_client_data = json.dumps(
        {
            "type": "webauthn.get",
            "challenge": login_opts.public_key["challenge"],
            "origin": "http://localhost:3000",
        }
    ).encode("utf-8")
    login_auth_data = rp_id_hash + bytes([0x01]) + struct.pack(">I", 2)
    login_sig = priv_key.sign(
        login_auth_data + hashlib.sha256(login_client_data).digest(),
        ec.ECDSA(hashes.SHA256()),
    )
    _, pk_sess = ps.verify_passkey_login(
        PasskeyLoginVerifyPayload(
            challenge_id=login_opts.challenge_id,
            credential_id=cred_id_b64,
            client_data_json=_b64url(login_client_data),
            authenticator_data=_b64url(login_auth_data),
            signature=_b64url(login_sig),
        )
    )
    assert pk_sess.auth_provider == "PASSKEY"
    assert pk_sess.ttl_policy_hours == 12 and pk_sess.remaining_seconds <= 12 * 3600

    # Cloned authenticator counter (sign_count=2 <= stored 2) must fail 403
    clone_opts = ps.create_passkey_login_options(email="dolapo.johnson@paybridge.ng")
    clone_client_data = json.dumps(
        {
            "type": "webauthn.get",
            "challenge": clone_opts.public_key["challenge"],
            "origin": "http://localhost:3000",
        }
    ).encode("utf-8")
    clone_sig = priv_key.sign(
        login_auth_data + hashlib.sha256(clone_client_data).digest(),
        ec.ECDSA(hashes.SHA256()),
    )
    _expect_status(
        lambda: ps.verify_passkey_login(
            PasskeyLoginVerifyPayload(
                challenge_id=clone_opts.challenge_id,
                credential_id=cred_id_b64,
                client_data_json=_b64url(clone_client_data),
                authenticator_data=_b64url(login_auth_data),
                signature=_b64url(clone_sig),
            )
        ),
        403,
        "passkey sign_count clone detection",
    )

    # Cross-user passkey deletion must fail 403; owner self-deletion succeeds
    _expect_status(
        lambda: ps.delete_user_passkey(refreshed_after_opt_out, registered_pk.id),
        403,
        "cross-user passkey deletion",
    )
    ps.delete_user_passkey(admin1_sess, registered_pk.id)
    assert len(ps.list_user_passkeys(admin1_sess.user.id)) == 0

    gov = ss.get_governance_status()
    assert gov.passkey_webauthn_enabled is True and gov.webauthn_rp_id == "localhost"
    print("PASS [9/10]: FIDO2/WebAuthn Passkey registration, ES256 login, replay & clone guards verified", flush=True)

    # 10. Mandatory post-signup passkey enrollment, multi-device revocation & OTP device recovery
    assert admin1_sess.user.requires_passkey_enrollment is False, "Pre-seeded personas stay exempt"
    new_tok, new_sess = ss.create_user_session("fresh.analyst@paybridge.ng", "EMAIL_OTP")
    assert new_sess.auth_event == "sign_up"
    assert new_sess.user.requires_passkey_enrollment is True, (
        "New self-registered user must require passkey enrollment"
    )

    def _enroll_device(sess_info, cred_bytes: bytes, label: str):
        opts = ps.create_passkey_registration_options(sess_info)
        k = ec.generate_private_key(ec.SECP256R1())
        pn = k.public_key().public_numbers()
        cose = _cbor_encode(
            {
                1: 2,
                3: -7,
                -1: 1,
                -2: pn.x.to_bytes(32, "big"),
                -3: pn.y.to_bytes(32, "big"),
            }
        )
        ad = (
            rp_id_hash
            + bytes([0x41])
            + struct.pack(">I", 1)
            + (b"\x00" * 16)
            + struct.pack(">H", len(cred_bytes))
            + cred_bytes
            + cose
        )
        att = _cbor_encode({"fmt": "none", "attStmt": {}, "authData": ad})
        cd = json.dumps(
            {
                "type": "webauthn.create",
                "challenge": opts.public_key["challenge"],
                "origin": "http://localhost:3000",
            }
        ).encode("utf-8")
        return ps.verify_and_store_passkey_registration(
            sess_info,
            PasskeyRegistrationVerifyPayload(
                challenge_id=opts.challenge_id,
                credential_id=_b64url(cred_bytes),
                client_data_json=_b64url(cd),
                attestation_object=_b64url(att),
                device_name=label,
                transports=["internal"],
            ),
        )

    pk_laptop = _enroll_device(new_sess, b"fresh-laptop-cred-001", "Work Laptop Touch ID")
    assert ss.validate_session_token(new_tok).user.requires_passkey_enrollment is False
    assert any(e["action"] == "PASSKEY_ENROLLED" for e in ss._memory_store.audit_events)
    enroll_mail = _run_coro(
        ss.dispatch_passkey_security_email(
            new_sess, event="enrolled", device_name=pk_laptop.device_name
        )
    )
    assert enroll_mail in ("sent", "queued_sandbox")

    # Enroll second named device (multi-device: laptop + phone)
    pk_phone = _enroll_device(new_sess, b"fresh-phone-cred-002", "Work iPhone Passkey")
    assert ps.count_user_passkeys(new_sess.user.id) == 2

    # Returning OTP recovery sign-in while passkeys exist -> OTP_DEVICE_RECOVERY_LOGIN + alert
    ss.update_account_settings(
        new_sess.user.id,
        AccountSettingsUpdatePayload(email_login_alerts=False),
    )
    _, rec_sess = ss.create_user_session("fresh.analyst@paybridge.ng", "EMAIL_OTP")
    assert rec_sess.auth_event == "sign_in" and ps.count_user_passkeys(rec_sess.user.id) == 2
    rec_mail = _run_coro(ss.dispatch_auth_activity_email(rec_sess, recovery_mode=True))
    assert rec_mail in ("sent", "queued_sandbox")
    assert any(e["action"] == "OTP_DEVICE_RECOVERY_LOGIN" for e in ss._memory_store.audit_events)

    # Revoke device #1 -> still 1 passkey left, enrollment stays satisfied
    del_res1 = ps.delete_user_passkey(new_sess, pk_laptop.id)
    assert del_res1["remaining_passkeys"] == 1
    assert del_res1["requires_passkey_enrollment"] is False
    assert ss.validate_session_token(new_tok).user.requires_passkey_enrollment is False
    assert any(e["action"] == "PASSKEY_REVOKED" for e in ss._memory_store.audit_events)

    # Revoke final device #2 -> 0 passkeys left, enrollment prompt re-enabled!
    del_res2 = ps.delete_user_passkey(new_sess, pk_phone.id)
    assert del_res2["remaining_passkeys"] == 0
    assert del_res2["requires_passkey_enrollment"] is True
    assert ss.validate_session_token(new_tok).user.requires_passkey_enrollment is True
    print("PASS [10/10]: Mandatory post-signup passkey enrollment, multi-device revocation & OTP recovery verified", flush=True)
    print("ALL ACCOUNT, PASSKEY, RECOVERY, PRESENCE, WORK-TIME, SLA, ATTENDANCE & CALENDAR CHECKS PASSED", flush=True)


if __name__ == "__main__":
    run()
