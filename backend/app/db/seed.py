"""Idempotent PayBridge NG dataset validator and PostgreSQL seeder for RemediateHQ.

Usage:
    PYTHONPATH=backend python -m app.db.seed
    PYTHONPATH=backend python -m app.db.seed --validate-only
    PYTHONPATH=backend python -m app.db.seed --strict
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from uuid import UUID

from sqlalchemy import func, select

from app.core.config import get_settings
from app.db.session import (
    Base,
    get_engine,
    get_session_factory,
    is_placeholder_database_url,
    validate_database_url,
)
from app.models.grc import (
    AuditLog,
    Control,
    ControlTest,
    EvidenceItem,
    EvidenceVersion,
    Finding,
    User,
    UserSession,
)
from app.services.grc_service import _grc_store, _today_wat
from app.services.session_service import list_directory_users


def validate_seed_dataset() -> dict[str, object]:
    """Validate PayBridge NG seed volume and mandatory GRC208 defense edge cases."""
    users = list_directory_users()
    with _grc_store.lock:
        _grc_store.ensure_seeded_locked()
        controls = dict(_grc_store.controls)
        evidence = dict(_grc_store.evidence)
        tests = dict(_grc_store.tests)
        findings = dict(_grc_store.findings)
        audit_logs = list(_grc_store.audit_logs)

    if len(controls) < 15:
        raise ValueError(f"Expected >= 15 controls in PayBridge NG seed, found {len(controls)}.")
    if len(evidence) < 25:
        raise ValueError(f"Expected >= 25 evidence items in PayBridge NG seed, found {len(evidence)}.")
    if len(findings) < 8:
        raise ValueError(f"Expected >= 8 findings in PayBridge NG seed, found {len(findings)}.")

    today = _today_wat()

    # Defense invariant (a): Expired evidence item (EV-014)
    ev_014 = evidence.get("EV-014")
    if ev_014 is None or ev_014.status != "Expired" or ev_014.expiry_date is None or ev_014.expiry_date >= today:
        raise ValueError("Mandatory expired evidence defense record EV-014 is missing or not expired.")

    # Defense invariant (b): Rejected evidence + immutable replacement preserving v1 comment (EV-019)
    ev_019 = evidence.get("EV-019")
    if ev_019 is None or len(ev_019.versions) < 2:
        raise ValueError("Mandatory rejected/replaced evidence defense record EV-019 must preserve >= 2 versions.")
    v1 = next((v for v in ev_019.versions if v.version_number == 1), None)
    v2 = next((v for v in ev_019.versions if v.version_number == 2), None)
    if (
        v1 is None
        or v1.review_decision != "Rejected"
        or not (v1.reviewer_comment or "").strip()
        or v2 is None
    ):
        raise ValueError("EV-019 must retain rejected v1 with reviewer comment alongside v2 replacement.")

    # Defense invariant (c): Control with accepted evidence still marked Not Assessed (CTL-02)
    ctl_02 = controls.get("CTL-02")
    if ctl_02 is None or ctl_02.evidence_status != "Accepted" or ctl_02.effectiveness_status != "Not Assessed":
        raise ValueError(
            "Mandatory decoupled defense record CTL-02 must have Accepted evidence and Not Assessed effectiveness."
        )

    # Defense invariant (d & e): Overdue CAPA and Reopened finding (FND-04)
    fnd_04 = findings.get("FND-04")
    if (
        fnd_04 is None
        or fnd_04.status != "Reopened"
        or fnd_04.due_date >= today
        or not (fnd_04.reopen_reason or "").strip()
    ):
        raise ValueError("Mandatory defense record FND-04 must be both Overdue and Reopened with reopen_reason.")

    version_count = sum(len(item.versions) for item in evidence.values())
    return {
        "users_count": len(users),
        "controls_count": len(controls),
        "evidence_items_count": len(evidence),
        "evidence_versions_count": version_count,
        "control_tests_count": len(tests),
        "findings_count": len(findings),
        "audit_logs_count": len(audit_logs),
        "edge_cases_verified": {
            "ev_014_expired": True,
            "ev_019_rejected_v1_preserved_with_v2": True,
            "ctl_02_accepted_evidence_not_assessed": True,
            "fnd_04_overdue_and_reopened": True,
        },
    }


def seed_postgres(strict: bool = False) -> dict[str, object]:
    """Idempotently seed PostgreSQL with the PayBridge NG compliance dataset."""
    summary = validate_seed_dataset()
    settings = get_settings()
    allow_sqlite_test = settings.ENVIRONMENT.lower() in ("test", "testing")

    if is_placeholder_database_url(settings.DATABASE_URL):
        if strict:
            validate_database_url(settings.DATABASE_URL, allow_sqlite_test=allow_sqlite_test)
        return {
            "status": "skipped_no_database_url",
            **summary,
        }

    # Always validate scheme/format even when not strict (so malformed URLs fail loudly)
    validate_database_url(settings.DATABASE_URL, allow_sqlite_test=allow_sqlite_test)

    engine = get_engine()
    Base.metadata.create_all(bind=engine)
    db = get_session_factory()()

    users = list_directory_users()
    with _grc_store.lock:
        controls = list(_grc_store.controls.values())
        evidence_items = list(_grc_store.evidence.values())
        control_tests = list(_grc_store.tests.values())
        findings = list(_grc_store.findings.values())
        audit_logs = list(_grc_store.audit_logs)

    inserted = {
        "users": 0,
        "controls": 0,
        "evidence_items": 0,
        "evidence_versions": 0,
        "control_tests": 0,
        "findings": 0,
        "audit_logs": 0,
    }

    try:
        roles_synced = 0
        user_id_map: dict[UUID, UUID] = {}
        for user_item in users:
            existing_user = db.scalar(
                select(User).where(
                    (User.id == user_item.id) | (User.email == user_item.email)
                )
            )
            if existing_user is None:
                db.add(
                    User(
                        id=user_item.id,
                        email=user_item.email,
                        full_name=user_item.full_name,
                        role=user_item.role,
                        domain_specialty=user_item.domain_specialty,
                        is_active=True,
                    )
                )
                user_id_map[user_item.id] = user_item.id
                inserted["users"] += 1
            else:
                if existing_user.role != user_item.role:
                    # Role changed (e.g. ADMIN -> SUPER_ADMIN, or standard -> privileged):
                    # revoke live sessions so nobody keeps a session issued under the old
                    # role's TTL (24h vs 12h strict). Mirrors /super-admin promotion.
                    now_utc = datetime.now(timezone.utc)
                    for live_sess in db.scalars(
                        select(UserSession).where(
                            UserSession.user_id == existing_user.id,
                            UserSession.revoked_at.is_(None),
                        )
                    ):
                        live_sess.revoked_at = now_utc
                    roles_synced += 1
                existing_user.role = user_item.role
                existing_user.full_name = user_item.full_name
                existing_user.domain_specialty = user_item.domain_specialty
                user_id_map[user_item.id] = existing_user.id

        db.flush()

        def resolve_uid(uid: UUID) -> UUID:
            return user_id_map.get(uid, uid)

        def resolve_opt_uid(uid: UUID | None) -> UUID | None:
            return None if uid is None else resolve_uid(uid)

        for ctl in controls:
            if db.get(Control, ctl.id) is None:
                db.add(
                    Control(
                        id=ctl.id,
                        title=ctl.title,
                        domain=ctl.domain,
                        objective=ctl.objective,
                        owner_id=resolve_uid(ctl.owner_id),
                        review_frequency=ctl.review_frequency,
                        regulatory_reference=ctl.regulatory_reference,
                        nist_csf_code=ctl.nist_csf_code,
                        nist_mapping_explanation=ctl.nist_mapping_explanation,
                        evidence_status=ctl.evidence_status,
                        effectiveness_status=ctl.effectiveness_status,
                        created_at=ctl.created_at,
                    )
                )
                inserted["controls"] += 1

        db.flush()

        for ev in evidence_items:
            if db.get(EvidenceItem, ev.id) is None:
                db.add(
                    EvidenceItem(
                        id=ev.id,
                        control_id=ev.control_id,
                        title=ev.title,
                        description=ev.description,
                        assessment_period=ev.assessment_period,
                        requested_by=resolve_uid(ev.requested_by),
                        owner_id=resolve_uid(ev.owner_id),
                        due_date=ev.due_date,
                        expiry_date=ev.expiry_date,
                        status=ev.status,
                        current_version=ev.current_version,
                        created_at=ev.created_at,
                    )
                )
                inserted["evidence_items"] += 1

        db.flush()

        for ev in evidence_items:
            for ver in ev.versions:
                existing_ver = db.scalar(
                    select(EvidenceVersion).where(
                        EvidenceVersion.evidence_id == ver.evidence_id,
                        EvidenceVersion.version_number == ver.version_number,
                    )
                )
                if existing_ver is None:
                    db.add(
                        EvidenceVersion(
                            id=ver.id,
                            evidence_id=ver.evidence_id,
                            version_number=ver.version_number,
                            submission_type=ver.submission_type,
                            entry_notes=ver.entry_notes,
                            external_link=ver.external_link,
                            storage_key=ver.storage_key,
                            original_filename=ver.original_filename,
                            submitted_by=resolve_uid(ver.submitted_by),
                            submitted_at=ver.submitted_at,
                            review_decision=ver.review_decision,
                            reviewer_id=resolve_opt_uid(ver.reviewer_id),
                            reviewer_comment=ver.reviewer_comment,
                            reviewed_at=ver.reviewed_at,
                        )
                    )
                    inserted["evidence_versions"] += 1

        db.flush()

        for test in control_tests:
            if db.get(ControlTest, test.id) is None:
                db.add(
                    ControlTest(
                        id=test.id,
                        control_id=test.control_id,
                        evidence_id=test.evidence_id,
                        tested_by=resolve_uid(test.tested_by),
                        test_procedure=test.test_procedure,
                        sample_examined=test.sample_examined,
                        expected_result=test.expected_result,
                        actual_result=test.actual_result,
                        conclusion=test.conclusion,
                        tested_at=test.tested_at,
                    )
                )
                inserted["control_tests"] += 1

        db.flush()

        for fnd in findings:
            if db.get(Finding, fnd.id) is None:
                db.add(
                    Finding(
                        id=fnd.id,
                        control_id=fnd.control_id,
                        control_test_id=fnd.control_test_id,
                        title=fnd.title,
                        severity=fnd.severity,
                        raised_by=resolve_uid(fnd.raised_by),
                        owner_id=resolve_uid(fnd.owner_id),
                        corrective_action_plan=fnd.corrective_action_plan,
                        recommendations=fnd.recommendations,
                        due_date=fnd.due_date,
                        status=fnd.status,
                        remediation_notes=fnd.remediation_notes,
                        remediation_storage_key=fnd.remediation_storage_key,
                        remediation_link=fnd.remediation_link,
                        verified_by=resolve_opt_uid(fnd.verified_by),
                        reopen_reason=fnd.reopen_reason,
                        closed_at=fnd.closed_at,
                        created_at=fnd.created_at,
                    )
                )
                inserted["findings"] += 1

        for audit in audit_logs:
            if db.get(AuditLog, audit.id) is None:
                db.add(
                    AuditLog(
                        id=audit.id,
                        actor_id=resolve_opt_uid(audit.actor_id),
                        actor_role=audit.actor_role,
                        action=audit.action,
                        target_type=audit.target_type,
                        target_id=audit.target_id,
                        summary=audit.summary,
                        created_at=audit.created_at,
                    )
                )
                inserted["audit_logs"] += 1

        db.commit()

        totals_in_db = {
            "users": int(db.scalar(select(func.count()).select_from(User)) or 0),
            "controls": int(db.scalar(select(func.count()).select_from(Control)) or 0),
            "evidence_items": int(db.scalar(select(func.count()).select_from(EvidenceItem)) or 0),
            "evidence_versions": int(db.scalar(select(func.count()).select_from(EvidenceVersion)) or 0),
            "control_tests": int(db.scalar(select(func.count()).select_from(ControlTest)) or 0),
            "findings": int(db.scalar(select(func.count()).select_from(Finding)) or 0),
            "audit_logs": int(db.scalar(select(func.count()).select_from(AuditLog)) or 0),
        }
        return {
            "status": "seeded",
            "inserted": inserted,
            "user_roles_synced": roles_synced,
            "totals_in_db": totals_in_db,
            **summary,
        }
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Validate and idempotently seed PayBridge NG data.")
    parser.add_argument(
        "--validate-only",
        action="store_true",
        help="Validate dataset counts and GRC208 edge cases without connecting to PostgreSQL.",
    )
    parser.add_argument(
        "--strict",
        action="store_true",
        help="Fail with non-zero exit code if DATABASE_URL is unset, malformed, or uses placeholders.",
    )
    args = parser.parse_args(argv)

    if args.validate_only:
        result: dict[str, object] = {"status": "validated_only", **validate_seed_dataset()}
    else:
        result = seed_postgres(strict=args.strict)

    print(json.dumps(result, indent=2, sort_keys=True))
    return 0


if __name__ == "__main__":
    sys.exit(main())
