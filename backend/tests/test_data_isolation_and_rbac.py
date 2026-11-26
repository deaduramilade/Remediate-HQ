"""2-3. Role-based access and Control Owner data isolation (enforced server-side)."""

from conftest import EMAILS
from app.services import session_service as ss


def _uid(who):
    return next(u.id for u in ss.list_directory_users() if u.email == EMAILS[who])


def test_owner_lists_only_own_evidence(client, auth):
    rows = client.get("/api/grc/evidence", headers=auth("adaeze")).json()
    assert rows and all(r["owner_id"] == str(_uid("adaeze")) for r in rows)


def test_owner_cannot_use_owner_id_param_to_read_others(client, auth):
    h = auth("adaeze")
    other = _uid("funke")
    for path in ("evidence", "controls", "findings"):
        r = client.get(f"/api/grc/{path}", params={"owner_id": str(other)}, headers=h)
        assert r.status_code == 403, path
    r = client.get("/api/grc/dashboard", params={"owner_id": str(other)}, headers=h)
    assert r.status_code == 403


def test_owner_own_owner_id_param_is_allowed(client, auth):
    r = client.get("/api/grc/evidence", params={"owner_id": str(_uid("adaeze"))}, headers=auth("adaeze"))
    assert r.status_code == 200


def test_owner_dashboard_contains_only_own_records(client, auth):
    me = str(_uid("chinedu"))
    d = client.get("/api/grc/dashboard", headers=auth("chinedu")).json()
    assert all(e["owner_id"] == me for e in d["evidence_items"])
    assert all(c["owner_id"] == me for c in d["controls"])
    assert all(f["owner_id"] == me for f in d["findings"])
    assert d["kpis"]["total_controls"] == len(d["controls"])
    assert all(o["id"] == me for o in d["filter_options"]["owners"])


def test_owner_testing_list_is_scoped_to_own_controls(client, auth):
    own = {c["id"] for c in client.get("/api/grc/controls", headers=auth("chinedu")).json()}
    tests = client.get("/api/grc/testing", headers=auth("chinedu")).json()
    assert all(t["control_id"] in own for t in tests)


def test_owner_cannot_read_users_directory_of_others(client, auth):
    rows = client.get("/api/grc/users", headers=auth("adaeze")).json()
    assert len(rows) == 1 and rows[0]["id"] == str(_uid("adaeze"))


def test_reviewer_auditor_admin_see_everything(client, auth):
    for who in ("tunde", "kemi", "dolapo"):
        rows = client.get("/api/grc/evidence", headers=auth(who)).json()
        assert len({r["owner_id"] for r in rows}) > 1, who


def test_reviewer_may_filter_by_owner(client, auth):
    rows = client.get("/api/grc/evidence", params={"owner_id": str(_uid("funke"))}, headers=auth("tunde")).json()
    assert rows and all(r["owner_id"] == str(_uid("funke")) for r in rows)


def test_owner_cannot_submit_evidence_for_another_owners_record(client, auth):
    r = client.post(
        "/api/grc/evidence/EV-009/submissions",  # owned by Funke
        json={"submission_type": "ENTRY", "entry_notes": "Trying to submit someone else's evidence"},
        headers=auth("adaeze"),
    )
    assert r.status_code == 403


def test_auditor_cannot_write(client, auth):
    h = auth("kemi")
    assert client.post("/api/grc/evidence/EV-006/submissions", json={"submission_type": "ENTRY", "entry_notes": "auditor write attempt"}, headers=h).status_code == 403
    assert client.post("/api/grc/evidence/EV-019/review", json={"status": "Accepted"}, headers=h).status_code == 403
    assert client.post("/api/grc/findings/FND-01/verify", json={"verification_summary": "auditor attempts closure"}, headers=h).status_code == 403


def test_reviewer_cannot_submit_evidence(client, auth):
    r = client.post("/api/grc/evidence/EV-006/submissions", json={"submission_type": "ENTRY", "entry_notes": "reviewer attempts submit"}, headers=auth("tunde"))
    assert r.status_code == 403


def test_owner_reassignment_is_admin_only(client, auth):
    body = {"new_owner_id": str(_uid("funke")), "reason": "attempted override"}
    assert client.patch("/api/grc/intake/EV-006/assign", json=body, headers=auth("adaeze")).status_code == 403
    assert client.patch("/api/grc/intake/EV-006/assign", json=body, headers=auth("tunde")).status_code == 403
    assert client.patch("/api/grc/intake/EV-006/assign", json=body, headers=auth("dolapo")).status_code == 200


def test_admin_endpoints_restricted(client, auth):
    assert client.get("/api/grc/super-admin/sessions", headers=auth("tunde")).status_code == 403
    assert client.get("/api/grc/super-admin/sessions", headers=auth("adaeze")).status_code == 403
    assert client.get("/api/grc/super-admin/sessions", headers=auth("dolapo")).status_code == 200


def test_owner_audit_log_is_limited_to_own_actions(client, auth):
    rows = client.get("/api/grc/audit-logs", headers=auth("adaeze")).json()
    assert all(r["actor_id"] == str(_uid("adaeze")) for r in rows)
