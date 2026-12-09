"""Verification suite for Backblaze B2 / S3v4 private attachment storage & persistent volume."""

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


class _FakeS3B2Client:
    def __init__(self, *, fail_put: bool = False) -> None:
        self.objects: dict[tuple[str, str], dict] = {}
        self.fail_put = fail_put

    def put_object(self, *, Bucket: str, Key: str, Body: bytes, ContentType: str, Metadata: dict):
        if self.fail_put:
            raise RuntimeError("Simulated Backblaze B2 transient error")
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
    pdf_bytes = b"%PDF-1.4\n% Backblaze B2 durable evidence test\n%%EOF\n"
    expected_sha = hashlib.sha256(pdf_bytes).hexdigest()

    # 1. Persistent volume / local storage when S3 env vars are unset
    get_settings.cache_clear()
    stored_local = storage_service.store_private_attachment(
        category="evidence",
        entity_id="EV-B2-LOCAL",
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
    print("[PASS 1/5] Private persistent volume stores & reads exact PDF bytes when S3 is unset.")

    # 2. Backblaze B2 endpoint normalization + region auto-detection + durable remote read
    assert (
        storage_service._normalize_s3_endpoint("s3.us-west-004.backblazeb2.com/")
        == "https://s3.us-west-004.backblazeb2.com"
    )
    os.environ["STORAGE_ENDPOINT_URL"] = "s3.us-west-004.backblazeb2.com"
    os.environ["STORAGE_REGION"] = "auto"
    os.environ["STORAGE_ACCESS_KEY_ID"] = "b2_live_access_key_12345"
    os.environ["STORAGE_SECRET_ACCESS_KEY"] = "b2_live_secret_key_67890"
    os.environ["STORAGE_BUCKET_NAME"] = "remediatehq-evidence"
    get_settings.cache_clear()
    cfg = get_settings()
    norm_ep = storage_service._normalize_s3_endpoint(cfg.STORAGE_ENDPOINT_URL or "")
    assert storage_service._resolve_s3_region(cfg, norm_ep) == "us-west-004"

    fake_b2 = _FakeS3B2Client()
    orig_get_client = storage_service._get_s3_client
    storage_service._get_s3_client = lambda settings: fake_b2  # type: ignore[assignment]
    try:
        stored_b2 = storage_service.store_private_attachment(
            category="evidence",
            entity_id="EV-B2-CLOUD",
            original_filename="audit_proof.pdf",
            content_base64=base64.b64encode(pdf_bytes).decode("ascii"),
            content_type="application/pdf",
        )
        assert stored_b2.backend == "s3_compatible"
        assert ("remediatehq-evidence", stored_b2.storage_key) in fake_b2.objects

        # Simulate container wipe — must still read exact bytes & SHA-256 from Backblaze B2
        local_path = storage_service._validate_storage_key(stored_b2.storage_key)
        if local_path.is_file():
            local_path.unlink()

        b2_bytes, b2_mime, b2_sha = storage_service.read_private_attachment(
            stored_b2.storage_key, original_filename="audit_proof.pdf"
        )
        assert b2_bytes == pdf_bytes and b2_mime == "application/pdf" and b2_sha == expected_sha
        assert storage_service.get_stored_attachment_digest(stored_b2.storage_key) == expected_sha
        print("[PASS 2/5] Backblaze B2 normalizes endpoint/region, persists across wipe & returns SHA-256.")

        # 3. Fail-forward to Railway Persistent Volume if Backblaze B2 upload fails
        storage_service._get_s3_client = lambda settings: _FakeS3B2Client(fail_put=True)  # type: ignore[assignment]
        stored_fallback = storage_service.store_private_attachment(
            category="evidence",
            entity_id="EV-B2-FALLBACK",
            original_filename="resilient_proof.docx",
            content_base64=base64.b64encode(pdf_bytes).decode("ascii"),
            content_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        )
        assert stored_fallback.backend == "private_local"
        fb_bytes, _, fb_sha = storage_service.read_private_attachment(
            stored_fallback.storage_key, original_filename="resilient_proof.docx"
        )
        assert fb_bytes == pdf_bytes and fb_sha == expected_sha
        print("[PASS 3/5] Backblaze B2 error fails forward cleanly to persistent volume (exact bytes intact).")

        # 4. Fail-closed 503 if BOTH Backblaze B2 AND local persistent volume fail
        orig_write = Path.write_bytes
        try:
            def _boom(self: Path, data: bytes) -> int:
                raise OSError("Simulated volume read-only error")

            Path.write_bytes = _boom  # type: ignore[method-assign]
            try:
                storage_service.store_private_attachment(
                    category="evidence",
                    entity_id="EV-B2-BOTH-FAIL",
                    original_filename="outage.pdf",
                    content_base64=base64.b64encode(pdf_bytes).decode("ascii"),
                    content_type="application/pdf",
                )
                raise AssertionError("Expected 503 when both B2 and volume writes fail")
            except HTTPException as exc:
                assert exc.status_code == 503
                assert "Cloudflare R2" not in str(exc.detail)
        finally:
            Path.write_bytes = orig_write  # type: ignore[method-assign]
        print("[PASS 4/5] Dual outage fails closed with 503 (zero R2 wording, never silently drops evidence).")

        # 5. Blocked extensions & path traversal rejected BEFORE touching storage
        for bad_name in ("malware.exe", "xss.svg", "phish.html"):
            try:
                storage_service.store_private_attachment(
                    category="evidence",
                    entity_id="EV-B2-BAD",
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
        print("[PASS 5/5] Dangerous extensions (.exe/.svg/.html) & path traversal blocked (400).")
    finally:
        storage_service._get_s3_client = orig_get_client
        for key in (
            "STORAGE_ENDPOINT_URL",
            "STORAGE_REGION",
            "STORAGE_ACCESS_KEY_ID",
            "STORAGE_SECRET_ACCESS_KEY",
            "STORAGE_BUCKET_NAME",
        ):
            os.environ.pop(key, None)
        get_settings.cache_clear()

    print("ALL 5/5 BACKBLAZE B2 + PERSISTENT VOLUME STORAGE CHECKS PASSED.")


if __name__ == "__main__":
    run_all()
