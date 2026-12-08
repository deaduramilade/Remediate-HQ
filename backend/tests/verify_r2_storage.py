"""Verification suite for Cloudflare R2 (S3v4) private attachment storage & local fallback."""

from __future__ import annotations

import base64
import hashlib
import io
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

os.environ["ENVIRONMENT"] = "development"
os.environ["DATABASE_URL"] = ""

from fastapi import HTTPException

from app.core.config import get_settings
from app.services import storage_service


class _FakeR2Client:
    def __init__(self, *, fail_put: bool = False) -> None:
        self.objects: dict[tuple[str, str], dict] = {}
        self.fail_put = fail_put

    def put_object(self, *, Bucket: str, Key: str, Body: bytes, ContentType: str, Metadata: dict):
        if self.fail_put:
            raise RuntimeError("Simulated R2 network outage")
        self.objects[(Bucket, Key)] = {
            "Body": Body,
            "ContentType": ContentType,
            "Metadata": dict(Metadata),
        }

    def get_object(self, *, Bucket: str, Key: str):
        rec = self.objects.get((Bucket, Key))
        if rec is None:
            raise KeyError("NoSuchKey")
        return {
            "Body": io.BytesIO(rec["Body"]),
            "ContentType": rec["ContentType"],
            "Metadata": rec["Metadata"],
        }

    def head_object(self, *, Bucket: str, Key: str):
        rec = self.objects.get((Bucket, Key))
        if rec is None:
            raise KeyError("NoSuchKey")
        return {"Metadata": rec["Metadata"]}


def run_all() -> None:
    pdf_bytes = b"%PDF-1.4\n% Cloudflare R2 durable evidence test\n%%EOF\n"
    expected_sha = hashlib.sha256(pdf_bytes).hexdigest()

    # 1. Local fallback when R2 env vars are unset
    get_settings.cache_clear()
    stored_local = storage_service.store_private_attachment(
        category="evidence",
        entity_id="EV-R2-LOCAL",
        original_filename="local_test.pdf",
        content_base64=base64.b64encode(pdf_bytes).decode("ascii"),
        content_type="application/pdf",
    )
    assert stored_local.backend == "private_local"
    assert stored_local.sha256_digest == expected_sha
    read_bytes, read_mime, read_sha = storage_service.read_private_attachment(
        stored_local.storage_key, original_filename="local_test.pdf"
    )
    assert read_bytes == pdf_bytes and read_mime == "application/pdf" and read_sha == expected_sha
    print("[PASS 1/4] Local private fallback stores & reads exact PDF bytes when R2 is unset.")

    # 2. Cloudflare R2 upload, simulated container wipe, and durable remote read + digest lookup
    fake_r2 = _FakeR2Client()
    os.environ["STORAGE_ENDPOINT_URL"] = "https://abc123.r2.cloudflarestorage.com"
    os.environ["STORAGE_ACCESS_KEY_ID"] = "r2_live_access_key_12345"
    os.environ["STORAGE_SECRET_ACCESS_KEY"] = "r2_live_secret_key_67890"
    os.environ["STORAGE_BUCKET_NAME"] = "remediatehq-evidence"
    get_settings.cache_clear()

    orig_get_client = storage_service._get_r2_client
    storage_service._get_r2_client = lambda settings: fake_r2  # type: ignore[assignment]
    try:
        stored_r2 = storage_service.store_private_attachment(
            category="evidence",
            entity_id="EV-R2-CLOUD",
            original_filename="audit_proof.pdf",
            content_base64=base64.b64encode(pdf_bytes).decode("ascii"),
            content_type="application/pdf",
        )
        assert stored_r2.backend == "s3_r2_configured"
        assert ("remediatehq-evidence", stored_r2.storage_key) in fake_r2.objects

        # Simulate Railway container redeploy wiping local cache
        local_path = storage_service._validate_storage_key(stored_r2.storage_key)
        if local_path.is_file():
            local_path.unlink()

        r2_bytes, r2_mime, r2_sha = storage_service.read_private_attachment(
            stored_r2.storage_key, original_filename="audit_proof.pdf"
        )
        assert r2_bytes == pdf_bytes and r2_mime == "application/pdf" and r2_sha == expected_sha
        assert storage_service.get_stored_attachment_digest(stored_r2.storage_key) == expected_sha
        print("[PASS 2/4] Cloudflare R2 persists evidence across simulated container wipe + returns SHA-256.")

        # 3. Fail-closed 503 if R2 upload fails
        storage_service._get_r2_client = lambda settings: _FakeR2Client(fail_put=True)  # type: ignore[assignment]
        try:
            storage_service.store_private_attachment(
                category="evidence",
                entity_id="EV-R2-FAIL",
                original_filename="outage.pdf",
                content_base64=base64.b64encode(pdf_bytes).decode("ascii"),
                content_type="application/pdf",
            )
            raise AssertionError("Expected 503 when R2 put_object fails")
        except HTTPException as exc:
            assert exc.status_code == 503
        print("[PASS 3/4] R2 outage fails closed with 503 Service Unavailable (never silently drops evidence).")

        # 4. Blocked extensions & path traversal rejected BEFORE touching R2
        for bad_name in ("malware.exe", "xss.svg", "phish.html"):
            try:
                storage_service.store_private_attachment(
                    category="evidence",
                    entity_id="EV-R2-BAD",
                    original_filename=bad_name,
                    content_base64=base64.b64encode(b"bad").decode("ascii"),
                )
                raise AssertionError(f"Expected 400 for blocked file {bad_name}")
            except HTTPException as exc:
                assert exc.status_code == 400
        try:
            storage_service.read_private_attachment("../etc/passwd")
            raise AssertionError("Expected 400 on path traversal storage key")
        except HTTPException as exc:
            assert exc.status_code == 400
        print("[PASS 4/4] Dangerous extensions (.exe/.svg/.html) & path traversal blocked (400) before R2.")
    finally:
        storage_service._get_r2_client = orig_get_client
        for key in (
            "STORAGE_ENDPOINT_URL",
            "STORAGE_ACCESS_KEY_ID",
            "STORAGE_SECRET_ACCESS_KEY",
            "STORAGE_BUCKET_NAME",
        ):
            os.environ.pop(key, None)
        get_settings.cache_clear()

    print("ALL 4/4 CLOUDFLARE R2 PRIVATE STORAGE CHECKS PASSED.")


if __name__ == "__main__":
    run_all()
