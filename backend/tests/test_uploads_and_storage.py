"""6-7. File upload validation, private storage, SHA-256, protected downloads and audit."""

import hashlib
import io
import zipfile

import pytest

from conftest import PDF_BYTES
from app.core.config import get_settings
from app.services import storage_service as st


def _docx() -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("[Content_Types].xml", "<Types/>")
        z.writestr("word/document.xml", "<w:document/>")
    return buf.getvalue()


def _xlsx() -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("[Content_Types].xml", "<Types/>")
        z.writestr("xl/workbook.xml", "<workbook/>")
    return buf.getvalue()


PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 16
JPG = b"\xff\xd8\xff\xe0" + b"\x00" * 16

VALID = [
    ("proof.pdf", PDF_BYTES, "application/pdf"),
    ("shot.png", PNG, "image/png"),
    ("shot.jpg", JPG, "image/jpeg"),
    ("shot.jpeg", JPG, "image/jpeg"),
    ("export.csv", b"a,b\n1,2\n", "text/csv"),
    ("notes.txt", b"plain notes", "text/plain"),
    ("system.log", b"2026-11-25 ok\n", "text/plain"),
    ("data.json", b'{"ok": true}', "application/json"),
    ("memo.docx", _docx(), "application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
    ("sheet.xlsx", _xlsx(), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
]


def _upload(client, h, name, data, mime, evidence_id="EV-006", **form):
    return client.post(
        f"/api/grc/evidence/{evidence_id}/submissions/upload",
        files={"file": (name, data, mime)},
        data={"submission_type": "ATTACHMENT", **form},
        headers=h,
    )


@pytest.mark.parametrize("name,data,mime", VALID)
def test_allowed_formats_upload(client, auth, name, data, mime):
    r = _upload(client, auth("adaeze"), name, data, mime)
    assert r.status_code == 200, r.text
    v = r.json()["versions"][-1] if r.json()["versions"][-1]["version_number"] == r.json()["current_version"] else max(r.json()["versions"], key=lambda x: x["version_number"])
    assert v["sha256_digest"] == hashlib.sha256(data).hexdigest()
    assert v["size_bytes"] == len(data)
    assert v["storage_backend"] == "private_local"


@pytest.mark.parametrize(
    "name,data,mime",
    [
        ("evil.exe", b"MZ\x90\x00", "application/x-msdownload"),
        ("page.html", b"<html><script>1</script></html>", "text/html"),
        ("vector.svg", b"<svg onload=alert(1)/>", "image/svg+xml"),
        ("run.sh", b"#!/bin/sh\nrm -rf /", "application/x-sh"),
        ("noext", b"abc", "text/plain"),
        ("archive.zip", b"PK\x03\x04", "application/zip"),
    ],
)
def test_prohibited_files_rejected(client, auth, name, data, mime):
    assert _upload(client, auth("adaeze"), name, data, mime).status_code == 400


def test_disguised_files_rejected_by_content(client, auth):
    h = auth("adaeze")
    assert _upload(client, h, "fake.pdf", b"MZ\x90 not a pdf", "application/pdf").status_code == 400
    assert _upload(client, h, "fake.png", b"GIF89a", "image/png").status_code == 400
    assert _upload(client, h, "fake.txt", b"<!DOCTYPE html><html></html>", "text/plain").status_code == 400
    assert _upload(client, h, "fake.docx", b"not a zip", "application/zip").status_code == 400
    assert _upload(client, h, "bad.json", b"{not json", "application/json").status_code == 400


def test_mime_extension_mismatch_rejected(client, auth):
    assert _upload(client, auth("adaeze"), "doc.pdf", PDF_BYTES, "image/png").status_code == 400


def test_oversize_rejected_with_413(client, auth):
    big = b"%PDF-" + b"0" * (get_settings().MAX_UPLOAD_SIZE_MB * 1024 * 1024)
    assert _upload(client, auth("adaeze"), "big.pdf", big, "application/pdf").status_code == 413


def test_empty_file_rejected(client, auth):
    assert _upload(client, auth("adaeze"), "empty.txt", b"", "text/plain").status_code == 400


def test_filename_sanitised_and_no_traversal():
    assert st.sanitize_attachment_filename("../../etc/passwd.txt") == "passwd.txt"
    assert st.sanitize_attachment_filename("..\\..\\win\\boot.log") == "boot.log"
    name = st.sanitize_attachment_filename("my report (final)!.PDF")
    assert "/" not in name and "(" not in name and name.endswith(".pdf")
    with pytest.raises(Exception):
        st._validate_storage_key("../secret")
    with pytest.raises(Exception):
        st._validate_storage_key("/abs/path")


def test_filename_without_bytes_is_rejected(client, auth):
    r = client.post(
        "/api/grc/evidence/EV-006/submissions",
        json={"submission_type": "ATTACHMENT", "original_filename": "typed_only.pdf"},
        headers=auth("adaeze"),
    )
    assert r.status_code == 400


def test_owner_cannot_upload_to_other_owners_record(client, auth):
    assert _upload(client, auth("adaeze"), "p.pdf", PDF_BYTES, "application/pdf", evidence_id="EV-009").status_code == 403


def test_auditor_and_reviewer_cannot_upload(client, auth):
    for who in ("kemi", "tunde"):
        assert _upload(client, auth(who), "p.pdf", PDF_BYTES, "application/pdf").status_code == 403


def test_files_are_stored_privately_outside_frontend(client, auth, tmp_path):
    _upload(client, auth("adaeze"), "proof.pdf", PDF_BYTES, "application/pdf")
    base = st.get_private_storage_base_dir()
    files = [p for p in base.rglob("*") if p.is_file()]
    assert files and all(p.is_relative_to(tmp_path) for p in files)
    assert "frontend" not in base.parts


def test_download_returns_real_bytes_with_headers(client, auth):
    up = _upload(client, auth("adaeze"), "Restore Proof.pdf", PDF_BYTES, "application/pdf")
    ver = max(up.json()["versions"], key=lambda v: v["version_number"])["version_number"]
    r = client.get(f"/api/grc/evidence/EV-006/versions/{ver}/artifact", headers=auth("tunde"))
    assert r.status_code == 200
    assert r.content == PDF_BYTES
    assert r.headers["content-type"].startswith("application/pdf")
    assert 'filename="Restore_Proof.pdf"' in r.headers["content-disposition"]
    assert r.headers["x-content-type-options"] == "nosniff"
    assert "no-store" in r.headers["cache-control"]
    assert r.headers["x-content-sha256"] == hashlib.sha256(PDF_BYTES).hexdigest()


def test_metadata_endpoint_does_not_fabricate_urls(client, auth):
    up = _upload(client, auth("adaeze"), "p.pdf", PDF_BYTES, "application/pdf")
    ver = max(up.json()["versions"], key=lambda v: v["version_number"])["version_number"]
    r = client.get(f"/api/grc/evidence/EV-006/versions/{ver}/download", headers=auth("adaeze"))
    assert r.status_code == 200
    body = r.json()
    assert body["signed_download_url"].startswith("/api/grc/evidence/EV-006/")
    assert "paybridge.ng" not in body["signed_download_url"]
    assert body["sha256_digest"] == hashlib.sha256(PDF_BYTES).hexdigest()


def test_download_authorization_and_audit(client, auth):
    up = _upload(client, auth("adaeze"), "p.pdf", PDF_BYTES, "application/pdf")
    ver = max(up.json()["versions"], key=lambda v: v["version_number"])["version_number"]
    url = f"/api/grc/evidence/EV-006/versions/{ver}/artifact"
    assert client.get(url).status_code == 401
    assert client.get(url, headers=auth("funke")).status_code == 403  # another owner
    assert client.get(url, headers=auth("adaeze")).status_code == 200  # assigned owner
    for who in ("tunde", "kemi", "dolapo"):
        assert client.get(url, headers=auth(who)).status_code == 200
    actions = [l["action"] for l in client.get("/api/grc/audit-logs", headers=auth("dolapo")).json()]
    assert "ATTACHMENT_ACCESS_DENIED" in actions
    assert "ATTACHMENT_DOWNLOADED" in actions


def test_previous_versions_remain_downloadable_after_replacement(client, auth):
    h = auth("adaeze")
    a = _upload(client, h, "one.pdf", PDF_BYTES, "application/pdf")
    v1 = max(a.json()["versions"], key=lambda v: v["version_number"])["version_number"]
    other = PDF_BYTES + b"% second"
    _upload(client, h, "two.pdf", other, "application/pdf")
    assert client.get(f"/api/grc/evidence/EV-006/versions/{v1}/artifact", headers=h).content == PDF_BYTES
    assert client.get(f"/api/grc/evidence/EV-006/versions/{v1 + 1}/artifact", headers=h).content == other


def test_tampered_object_fails_integrity_check(client, auth):
    h = auth("adaeze")
    _upload(client, h, "p.pdf", PDF_BYTES, "application/pdf")
    base = st.get_private_storage_base_dir()
    target = next(p for p in base.rglob("*.pdf"))
    target.write_bytes(PDF_BYTES + b"tampered")
    assert client.get("/api/grc/evidence/EV-006/versions/1/artifact", headers=h).status_code == 500


def test_seeded_demo_version_downloads_clearly_labelled_placeholder(client, auth):
    r = client.get("/api/grc/evidence/EV-001/versions/1/artifact", headers=auth("adaeze"))
    assert r.status_code == 200 and r.content.startswith(b"%PDF-")
    assert b"DEMO placeholder" in r.content


def test_remediation_upload_and_download(client, auth):
    up = client.post(
        "/api/grc/findings/FND-02/remediate/upload",
        files={"file": ("patch_log.txt", b"openssl patched", "text/plain")},
        data={"remediation_notes": "Rebuilt images with patched OpenSSL."},
        headers=auth("funke"),
    )
    assert up.status_code == 200, up.text
    r = client.get("/api/grc/findings/FND-02/remediation/artifact", headers=auth("tunde"))
    assert r.status_code == 200 and r.content == b"openssl patched"
    assert client.get("/api/grc/findings/FND-02/remediation/artifact", headers=auth("adaeze")).status_code == 403


# ---- S3 / R2 backend (stubbed client: no network, no credentials) ----

class FakeS3Client:
    def __init__(self, fail_put=False):
        self.objects, self.fail_put = {}, fail_put

    def put_object(self, Bucket, Key, Body, ContentType):
        if self.fail_put:
            raise RuntimeError("simulated outage with secret-host.internal")
        self.objects[(Bucket, Key)] = Body

    def get_object(self, Bucket, Key):
        if (Bucket, Key) not in self.objects:
            err = RuntimeError("missing")
            err.response = {"Error": {"Code": "NoSuchKey"}}
            raise err
        return {"Body": io.BytesIO(self.objects[(Bucket, Key)])}


def _s3_backend(fake):
    cfg = get_settings().model_copy(update={"STORAGE_BUCKET_NAME": "private-evidence"})
    return st.S3StorageBackend(cfg, client=fake)


def test_s3_backend_roundtrip_and_backend_name(client, auth):
    fake = FakeS3Client()
    st.set_storage_backend_for_testing(_s3_backend(fake))
    up = _upload(client, auth("adaeze"), "p.pdf", PDF_BYTES, "application/pdf")
    assert up.status_code == 200
    ver = max(up.json()["versions"], key=lambda v: v["version_number"])
    assert ver["storage_backend"] == "s3_r2"
    assert len(fake.objects) == 1
    r = client.get(f"/api/grc/evidence/EV-006/versions/{ver['version_number']}/artifact", headers=auth("tunde"))
    assert r.content == PDF_BYTES


def test_s3_failure_is_not_reported_as_stored_and_hides_internals(client, auth):
    st.set_storage_backend_for_testing(_s3_backend(FakeS3Client(fail_put=True)))
    r = _upload(client, auth("adaeze"), "p.pdf", PDF_BYTES, "application/pdf")
    assert r.status_code == 503
    assert "secret-host" not in r.text
    ev = next(e for e in client.get("/api/grc/evidence", headers=auth("adaeze")).json() if e["id"] == "EV-006")
    assert ev["current_version"] == 0  # nothing was recorded


def test_production_without_storage_config_fails_closed(monkeypatch):
    monkeypatch.setenv("ENVIRONMENT", "production")
    monkeypatch.setenv("STORAGE_BACKEND", "auto")
    get_settings.cache_clear()
    with pytest.raises(Exception) as exc:
        st.get_storage_backend()
    assert getattr(exc.value, "status_code", None) == 503


def test_placeholder_s3_credentials_are_not_treated_as_configured(monkeypatch):
    monkeypatch.setenv("STORAGE_ENDPOINT_URL", "https://example.r2.cloudflarestorage.com")
    monkeypatch.setenv("STORAGE_ACCESS_KEY_ID", "replace_with_access_key")
    monkeypatch.setenv("STORAGE_SECRET_ACCESS_KEY", "replace_with_secret")
    monkeypatch.setenv("STORAGE_BUCKET_NAME", "bucket")
    get_settings.cache_clear()
    assert st.is_s3_configured() is False
