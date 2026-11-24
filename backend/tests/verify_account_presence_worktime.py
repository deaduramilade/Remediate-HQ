"""Regression checks: auth activity emails, account settings/name edit, personal sessions,
admin work-time privacy, online presence, attendance log & work/deadline calendar.

Run:  PYTHONPATH=backend python backend/tests/verify_account_presence_worktime.py
"""

from __future__ import annotations

import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Coroutine

from fastapi import HTTPException
from pydantic import ValidationError

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.config import get_settings  # noqa: E402
from app.schemas.grc import AccountSettingsUpdatePayload  # noqa: E402
from app.services import grc_service as gs  # noqa: E402
from app.services import session_service as ss  # noqa: E402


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
    print("PASS [8/8]: Findings/CAPA WAT SLA countdown ('11h' vs '23h') verified", flush=True)
    print("ALL ACCOUNT, PRESENCE, WORK-TIME, SLA, ATTENDANCE & CALENDAR CHECKS PASSED", flush=True)


if __name__ == "__main__":
    run()
