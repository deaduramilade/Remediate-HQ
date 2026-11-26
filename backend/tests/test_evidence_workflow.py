"""4-5, 8-10. Evidence submission, rejection/replacement history, effectiveness separation,
independent testing, and finding remediation/verification/reopening."""

from conftest import EMAILS
from app.services import session_service as ss


def _ev(client, h, evidence_id):
    return next(e for e in client.get("/api/grc/evidence", headers=h).json() if e["id"] == evidence_id)


def _ctl(client, h, control_id):
    return next(c for c in client.get("/api/grc/controls", headers=h).json() if c["id"] == control_id)


def test_owner_submits_structured_evidence_and_link(client, auth):
    r = client.post(
        "/api/grc/evidence/EV-006/submissions",
        json={"submission_type": "MULTI", "entry_notes": "Token revocation extract summary", "external_link": "https://vault.paybridge.ng/ev/6"},
        headers=auth("adaeze"),
    )
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "Submitted" and body["current_version"] == 1


def test_http_link_is_rejected(client, auth):
    r = client.post(
        "/api/grc/evidence/EV-006/submissions",
        json={"submission_type": "LINK", "external_link": "http://insecure.example/x"},
        headers=auth("adaeze"),
    )
    assert r.status_code == 400


def test_rejection_requires_comment(client, auth):
    r = client.post("/api/grc/evidence/EV-019/review", json={"status": "Rejected"}, headers=auth("tunde"))
    assert r.status_code == 422


def test_reject_then_replace_preserves_history(client, auth):
    before = _ev(client, auth("chinedu"), "EV-019")
    n_before = len(before["versions"])
    rej = client.post(
        "/api/grc/evidence/EV-019/review",
        json={"status": "Rejected", "reviewer_comment": "Missing signed RTO timestamps."},
        headers=auth("tunde"),
    )
    assert rej.status_code == 200 and rej.json()["status"] == "Rejected"
    rep = client.post(
        "/api/grc/evidence/EV-019/submissions",
        json={"submission_type": "ENTRY", "entry_notes": "Replacement with signed RTO timestamps"},
        headers=auth("chinedu"),
    )
    assert rep.status_code == 200
    versions = rep.json()["versions"]
    assert len(versions) == n_before + 1
    rejected = [v for v in versions if v["review_decision"] == "Rejected"]
    assert any(v["reviewer_comment"] == "Missing signed RTO timestamps." for v in rejected)
    assert sorted(v["version_number"] for v in versions) == list(range(1, n_before + 2))


def test_owner_cannot_review_own_or_any_evidence(client, auth):
    # Chinedu owns EV-019 (SoD); Adaeze is an owner of other records (role gate).
    for who in ("chinedu", "adaeze"):
        r = client.post("/api/grc/evidence/EV-019/review", json={"status": "Accepted"}, headers=auth(who))
        assert r.status_code == 403, who


def test_accepting_evidence_never_makes_control_effective(client, auth):
    h = auth("tunde")
    before = _ctl(client, h, "CTL-06")["effectiveness_status"]
    assert before != "Effective"
    r = client.post("/api/grc/evidence/EV-019/review", json={"status": "Accepted", "reviewer_comment": "Looks good"}, headers=h)
    assert r.status_code == 200 and r.json()["status"] == "Accepted"
    after = _ctl(client, h, "CTL-06")
    assert after["evidence_status"] == "Accepted"
    assert after["effectiveness_status"] == before


def test_uploading_replacement_evidence_never_changes_effectiveness(client, auth):
    h = auth("chinedu")
    before = _ctl(client, h, "CTL-06")["effectiveness_status"]
    client.post("/api/grc/evidence/EV-019/submissions", json={"submission_type": "ENTRY", "entry_notes": "Another version"}, headers=h)
    assert _ctl(client, h, "CTL-06")["effectiveness_status"] == before


TEST_BODY = {
    "control_id": "CTL-02",
    "test_procedure": "Re-perform quarterly privileged access review",
    "sample_examined": "25 super-user accounts",
    "expected_result": "All accounts recertified",
    "actual_result": "3 accounts not recertified",
    "conclusion": "Ineffective",
}


def test_reviewer_tests_control_and_ineffective_creates_linked_finding(client, auth):
    r = client.post("/api/grc/testing", json=TEST_BODY, headers=auth("tunde"))
    assert r.status_code == 201
    body = r.json()
    assert body["test"]["conclusion"] == "Ineffective"
    assert body["created_finding"] is not None
    assert body["created_finding"]["control_id"] == "CTL-02"


def test_owner_cannot_test_own_or_any_control(client, auth):
    assert client.post("/api/grc/testing", json=TEST_BODY, headers=auth("adaeze")).status_code == 403  # own control
    other = dict(TEST_BODY, control_id="CTL-04")  # Funke's control, Adaeze is an owner role
    assert client.post("/api/grc/testing", json=other, headers=auth("adaeze")).status_code == 403


def test_auditor_cannot_test(client, auth):
    assert client.post("/api/grc/testing", json=TEST_BODY, headers=auth("kemi")).status_code == 403


def test_owner_remediates_only_own_finding(client, auth):
    body = {"remediation_notes": "Rebuilt images with patched OpenSSL and enforced the digest gate."}
    assert client.post("/api/grc/findings/FND-02/remediate", json=body, headers=auth("adaeze")).status_code == 403
    ok = client.post("/api/grc/findings/FND-02/remediate", json=body, headers=auth("funke"))
    assert ok.status_code == 200 and ok.json()["status"] == "Remediation Submitted"


def test_owner_cannot_verify_or_close_own_finding(client, auth):
    body = {"verification_summary": "Owner attempts to close own finding."}
    assert client.post("/api/grc/findings/FND-01/verify", json=body, headers=auth("chinedu")).status_code == 403


def test_reviewer_verifies_and_closes_finding(client, auth):
    body = {"verification_summary": "Independently re-ran the restore drill; RTO met."}
    r = client.post("/api/grc/findings/FND-01/verify", json=body, headers=auth("tunde"))
    assert r.status_code == 200 and r.json()["status"] == "Closed"


def test_reopen_requires_reason_and_owner_cannot_reopen(client, auth):
    h = auth("tunde")
    client.post("/api/grc/findings/FND-01/verify", json={"verification_summary": "Verified and closing."}, headers=h)
    assert client.post("/api/grc/findings/FND-01/reopen", json={}, headers=h).status_code == 422
    assert client.post("/api/grc/findings/FND-01/reopen", json={"reopen_reason": "Fix regressed in drill."}, headers=auth("chinedu")).status_code == 403
    r = client.post("/api/grc/findings/FND-01/reopen", json={"reopen_reason": "Fix regressed in drill."}, headers=h)
    assert r.status_code == 200 and r.json()["status"] == "Reopened"


def test_audit_log_records_actions(client, auth):
    client.post("/api/grc/evidence/EV-019/review", json={"status": "Accepted"}, headers=auth("tunde"))
    logs = client.get("/api/grc/audit-logs", headers=auth("kemi")).json()
    assert any(l["action"] == "EVIDENCE_ACCEPTED" and l["target_id"] == "EV-019" for l in logs)
    assert any(l["actor_name"] == "Tunde Bakare" for l in logs)


def test_seeded_demo_scenarios_intact(client, auth):
    h = auth("dolapo")
    evidence = client.get("/api/grc/evidence", headers=h).json()
    assert len(evidence) == 25
    ev19 = next(e for e in evidence if e["id"] == "EV-019")
    assert ev19["current_version"] == 2 and any(v["review_decision"] == "Rejected" for v in ev19["versions"])
    assert len(client.get("/api/grc/controls", headers=h).json()) == 15
    assert len(client.get("/api/grc/findings", headers=h).json()) == 8
