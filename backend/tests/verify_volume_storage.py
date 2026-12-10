"""Verification suite for Railway Persistent Volume private attachment storage."""

from __future__ import annotations

import hashlib
import os
import sys
import tempfile
from pathlib import Path
from uuid import uuid4

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from fastapi import HTTPException  # noqa: E402

from app.core.config import get_settings  # noqa: E402
from app.services import storage_service  # noqa: E402


def run_checks() -> None:
    with tempfile.TemporaryDirectory(prefix="rhq_vol_test_") as tmp_dir:
        prev_mount = os.environ.get("RAILWAY_VOLUME_MOUNT_PATH")
        prev_dir = os.environ.get("PRIVATE_STORAGE_DIR")
        try:
            os.environ["RAILWAY_VOLUME_MOUNT_PATH"] = tmp_dir
            os.environ["PRIVATE_STORAGE_DIR"] = "storage/private"
            get_settings.cache_clear()

            # 1. Honors RAILWAY_VOLUME_MOUNT_PATH
            base_dir = storage_service.get_private_storage_base_dir()
            expected_base = (Path(tmp_dir) / "private").resolve()
            assert base_dir == expected_base, f"Expected {expected_base}, got {base_dir}"
            print("[PASS] 1/5 Railway volume mount path resolved cleanly.")

            # 2. Store + read back with matching SHA-256
            payload = b"%PDF-1.4\n% RemediateHQ Railway Volume test\n%%EOF\n"
            expected_sha = hashlib.sha256(payload).hexdigest()
            stored = storage_service.store_private_attachment(
                category="evidence",
                entity_id="EV-VOL-01",
                original_filename="audit_proof.pdf",
                content_bytes=payload,
                content_type="application/pdf",
            )
            assert stored.backend == "private_local"
            assert stored.sha256_digest == expected_sha
            data, mime, read_sha = storage_service.read_private_attachment(
                stored.storage_key, original_filename="audit_proof.pdf"
            )
            assert data == payload and mime == "application/pdf" and read_sha == expected_sha
            assert storage_service.get_stored_attachment_digest(stored.storage_key) == expected_sha
            print("[PASS] 2/5 Private volume store/read round-trip + SHA-256 verified.")

            # 3. Health snapshot reports writable volume and stored file count
            health = storage_service.get_storage_health_snapshot()
            assert health["volume_writable"] is True
            assert health["railway_volume_mount_path"] == tmp_dir
            assert health["stored_file_count"] == 1
            assert health["stored_bytes_total"] == len(payload)
            assert "s3_configured" not in health
            print("[PASS] 3/5 Storage health snapshot verified.")

            # 4. Blocks dangerous extensions and path traversal
            for bad_name in ("payload.exe", "xss.svg", "shell.sh"):
                blocked = False
                try:
                    storage_service.store_private_attachment(
                        category="evidence",
                        entity_id="EV-VOL-02",
                        original_filename=bad_name,
                        content_bytes=b"bad",
                    )
                except HTTPException as exc:
                    blocked = exc.status_code == 400
                assert blocked, f"Expected HTTP 400 for {bad_name}"

            traversal_blocked = False
            try:
                storage_service.read_private_attachment("../../etc/passwd")
            except HTTPException as exc:
                traversal_blocked = exc.status_code == 400
            assert traversal_blocked, "Expected HTTP 400 for path traversal"
            print("[PASS] 4/5 Blocked extensions & path traversal rejected (400).")

            # 5. Signed download URL generation
            url, ttl = storage_service.build_signed_download_url(
                stored.storage_key, "EV-VOL-01", 1, uuid4()
            )
            assert "X-Signed-Expires=" in url and "sig=" in url and 60 <= ttl <= 900
            print("[PASS] 5/5 HMAC signed download URL verified.")
        finally:
            if prev_mount is None:
                os.environ.pop("RAILWAY_VOLUME_MOUNT_PATH", None)
            else:
                os.environ["RAILWAY_VOLUME_MOUNT_PATH"] = prev_mount
            if prev_dir is None:
                os.environ.pop("PRIVATE_STORAGE_DIR", None)
            else:
                os.environ["PRIVATE_STORAGE_DIR"] = prev_dir
            get_settings.cache_clear()

    print("\nALL 5/5 RAILWAY VOLUME STORAGE CHECKS PASSED.")


if __name__ == "__main__":
    run_checks()
