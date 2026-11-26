"""Private attachment storage, sanitization, content validation and retrieval.

Two real backends sit behind one interface:

* ``private_local``  - a private directory outside any public web root
  (``PRIVATE_STORAGE_DIR``), intended for development, tests and single-VPS deployments.
* ``s3_r2``          - any S3-compatible private bucket (Cloudflare R2, AWS S3, MinIO)
  accessed with boto3 using credentials from environment variables.

Evidence bytes are never exposed through a public URL. Downloads are streamed through the
authenticated API after an authorization check. No signed URL is ever fabricated, and an
attachment is only reported as stored in a backend if that backend accepted the write.
"""

from __future__ import annotations

import base64
import binascii
import hashlib
import io
import json
import logging
import posixpath
import re
import zipfile
from dataclasses import dataclass
from pathlib import Path
from typing import Literal, Protocol
from uuid import uuid4

from fastapi import HTTPException, status

from app.core.config import Settings, get_settings

logger = logging.getLogger(__name__)

_REPO_ROOT = Path(__file__).resolve().parents[3]

ALLOWED_ATTACHMENT_EXTENSIONS: dict[str, str] = {
    ".pdf": "application/pdf",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".csv": "text/csv",
    ".txt": "text/plain",
    ".log": "text/plain",
    ".json": "application/json",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
}

ALLOWED_MIME_BY_EXTENSION: dict[str, set[str]] = {
    ".pdf": {"application/pdf"},
    ".png": {"image/png"},
    ".jpg": {"image/jpeg", "image/jpg"},
    ".jpeg": {"image/jpeg", "image/jpg"},
    ".csv": {"text/csv", "application/csv", "application/vnd.ms-excel", "text/plain"},
    ".txt": {"text/plain"},
    ".log": {"text/plain", "application/octet-stream"},
    ".json": {"application/json", "text/json", "text/plain"},
    ".docx": {
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "application/zip",
    },
    ".xlsx": {
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "application/zip",
    },
}

BLOCKED_EXTENSIONS: set[str] = {
    ".exe",
    ".dll",
    ".msi",
    ".sh",
    ".bash",
    ".bat",
    ".cmd",
    ".ps1",
    ".html",
    ".htm",
    ".js",
    ".mjs",
    ".cjs",
    ".svg",
    ".py",
    ".php",
    ".rb",
    ".pl",
    ".jar",
}

BLOCKED_MIME_TYPES: set[str] = {
    "text/html",
    "application/xhtml+xml",
    "application/javascript",
    "text/javascript",
    "image/svg+xml",
    "application/x-msdownload",
    "application/x-sh",
    "application/x-executable",
}


BackendName = Literal["private_local", "s3_r2"]


@dataclass(frozen=True)
class StoredAttachment:
    """Metadata describing an attachment that a storage backend has durably accepted."""

    storage_key: str
    original_filename: str
    content_type: str
    size_bytes: int
    sha256_digest: str
    backend: BackendName


class StorageUnavailableError(Exception):
    """Raised internally when a storage backend rejects or cannot complete an operation."""


class StorageBackend(Protocol):
    name: BackendName

    def put(self, key: str, data: bytes, content_type: str) -> None: ...

    def get(self, key: str) -> bytes | None: ...


def _has_real_secret(value: str | None) -> bool:
    if not value or not value.strip():
        return False
    lowered = value.strip().lower()
    return not any(
        marker in lowered
        for marker in ("placeholder", "replace_with", "changeme", "dummy", "your-")
    )


def is_s3_configured(settings: Settings | None = None) -> bool:
    cfg = settings or get_settings()
    return (
        _has_real_secret(cfg.STORAGE_ENDPOINT_URL)
        and _has_real_secret(cfg.STORAGE_ACCESS_KEY_ID)
        and _has_real_secret(cfg.STORAGE_SECRET_ACCESS_KEY)
        and _has_real_secret(cfg.STORAGE_BUCKET_NAME)
    )


def _is_production(settings: Settings) -> bool:
    return settings.ENVIRONMENT.strip().lower() in ("production", "prod", "staging")


def get_private_storage_base_dir(settings: Settings | None = None) -> Path:
    """Resolve and create private local storage directory outside public web roots."""
    cfg = settings or get_settings()
    raw_dir = (cfg.PRIVATE_STORAGE_DIR or "storage/private").strip()
    path = Path(raw_dir)
    if not path.is_absolute():
        path = _REPO_ROOT / path
    resolved = path.resolve()
    resolved.mkdir(parents=True, exist_ok=True)
    return resolved


def _validate_storage_key(storage_key: str) -> str:
    """Reject malformed or traversal-style object keys for every backend."""
    if not storage_key or not storage_key.strip() or "\\" in storage_key:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Malformed storage key.")
    cleaned = storage_key.strip()
    if cleaned.startswith("/") or ".." in Path(cleaned).parts or "\x00" in cleaned:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsafe storage key path traversal blocked.",
        )
    return cleaned


class LocalStorageBackend:
    """Private local-directory backend (never inside a public web root)."""

    name: BackendName = "private_local"

    def __init__(self, base_dir: Path) -> None:
        self._base = base_dir

    def _path(self, key: str) -> Path:
        target = (self._base / _validate_storage_key(key)).resolve()
        if not target.is_relative_to(self._base):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Storage key resolves outside private directory.",
            )
        return target

    def put(self, key: str, data: bytes, content_type: str) -> None:
        target = self._path(key)
        try:
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(data)
        except OSError as exc:
            logger.error("Local evidence write failed: %s", exc)
            raise StorageUnavailableError("local write failed") from exc

    def get(self, key: str) -> bytes | None:
        target = self._path(key)
        try:
            return target.read_bytes() if target.is_file() else None
        except OSError as exc:
            logger.error("Local evidence read failed: %s", exc)
            raise StorageUnavailableError("local read failed") from exc


class S3StorageBackend:
    """S3-compatible private bucket backend (Cloudflare R2, AWS S3, MinIO)."""

    name: BackendName = "s3_r2"

    def __init__(self, settings: Settings, client=None) -> None:  # noqa: ANN001
        self._bucket = settings.STORAGE_BUCKET_NAME or ""
        if client is not None:
            self._client = client
            return
        try:
            import boto3  # imported lazily so local/test runs do not require boto3
            from botocore.config import Config
        except ImportError as exc:  # pragma: no cover - depends on deployment image
            raise StorageUnavailableError("boto3 is not installed") from exc
        self._client = boto3.client(
            "s3",
            endpoint_url=settings.STORAGE_ENDPOINT_URL,
            aws_access_key_id=settings.STORAGE_ACCESS_KEY_ID,
            aws_secret_access_key=settings.STORAGE_SECRET_ACCESS_KEY,
            region_name=settings.STORAGE_REGION or "auto",
            config=Config(signature_version="s3v4", retries={"max_attempts": 3}),
        )

    def put(self, key: str, data: bytes, content_type: str) -> None:
        _validate_storage_key(key)
        try:
            self._client.put_object(
                Bucket=self._bucket, Key=key, Body=data, ContentType=content_type
            )
        except Exception as exc:  # noqa: BLE001 - botocore raises many subclasses
            logger.error("Object storage upload failed (%s)", type(exc).__name__)
            raise StorageUnavailableError("object upload failed") from exc

    def get(self, key: str) -> bytes | None:
        _validate_storage_key(key)
        try:
            obj = self._client.get_object(Bucket=self._bucket, Key=key)
            return obj["Body"].read()
        except Exception as exc:  # noqa: BLE001
            code = getattr(exc, "response", {}).get("Error", {}).get("Code", "")
            if code in ("NoSuchKey", "404", "NotFound"):
                return None
            logger.error("Object storage download failed (%s)", type(exc).__name__)
            raise StorageUnavailableError("object download failed") from exc


_backend_override: StorageBackend | None = None


def set_storage_backend_for_testing(backend: StorageBackend | None) -> None:
    """Inject a backend (e.g. a stubbed S3 client) in automated tests."""
    global _backend_override
    _backend_override = backend


def get_storage_backend(settings: Settings | None = None) -> StorageBackend:
    """Select the storage backend from configuration, failing closed in production."""
    if _backend_override is not None:
        return _backend_override
    cfg = settings or get_settings()
    mode = (cfg.STORAGE_BACKEND or "auto").strip().lower()
    if mode not in ("auto", "local", "s3"):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Evidence storage is not configured correctly.",
        )
    try:
        if mode == "s3" or (mode == "auto" and is_s3_configured(cfg)):
            if not is_s3_configured(cfg):
                raise StorageUnavailableError("S3 selected but credentials missing")
            return S3StorageBackend(cfg)
        if mode == "auto" and _is_production(cfg):
            raise StorageUnavailableError("production requires S3 credentials or STORAGE_BACKEND=local")
        return LocalStorageBackend(get_private_storage_base_dir(cfg))
    except StorageUnavailableError as exc:
        logger.error("Evidence storage misconfigured: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Evidence storage is not available. Contact an administrator.",
        ) from exc


def sanitize_attachment_filename(filename: str) -> str:
    """Strip path traversal components and coerce filename into a strict safe basename."""
    if not filename or not filename.strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Attachment filename cannot be empty.",
        )

    cleaned = filename.replace("\x00", "").strip().replace("\\", "/")
    leaf = posixpath.basename(cleaned).lstrip(".")
    if not leaf or leaf in (".", ".."):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid attachment filename after path sanitization.",
        )

    if "." not in leaf:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Attachment filename must include a valid file extension.",
        )

    stem_raw, ext_raw = leaf.rsplit(".", 1)
    safe_stem = re.sub(r"[^A-Za-z0-9_-]+", "_", stem_raw).strip("._-")
    safe_ext = re.sub(r"[^A-Za-z0-9]+", "", ext_raw).lower()
    if not safe_stem or not safe_ext:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Attachment filename contains no valid characters.",
        )

    safe_name = f"{safe_stem[:140]}.{safe_ext}"
    return safe_name


def validate_attachment_input(
    filename: str,
    content_type: str | None = None,
    content_bytes: bytes | None = None,
) -> tuple[str, str, int]:
    """Validate filename, extension, MIME type, and file byte size limit."""
    settings = get_settings()
    safe_name = sanitize_attachment_filename(filename)
    ext = f".{safe_name.rsplit('.', 1)[1].lower()}"

    if ext in BLOCKED_EXTENSIONS or ext not in ALLOWED_ATTACHMENT_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Disallowed file extension '{ext}'. Allowed formats: "
                f"{', '.join(sorted(ALLOWED_ATTACHMENT_EXTENSIONS))}."
            ),
        )

    canonical_mime = ALLOWED_ATTACHMENT_EXTENSIONS[ext]
    resolved_mime = canonical_mime
    if content_type and content_type.strip():
        normalized_mime = content_type.split(";")[0].strip().lower()
        if normalized_mime in BLOCKED_MIME_TYPES:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Blocked attachment MIME type '{normalized_mime}'.",
            )
        allowed_for_ext = ALLOWED_MIME_BY_EXTENSION.get(ext, {canonical_mime})
        if normalized_mime not in allowed_for_ext:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    f"MIME type '{normalized_mime}' is not permitted for extension '{ext}'."
                ),
            )
        resolved_mime = normalized_mime

    size_bytes = 0
    if content_bytes is not None:
        size_bytes = len(content_bytes)
        if size_bytes == 0:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Uploaded attachment payload cannot be empty (0 bytes).",
            )
        max_bytes = settings.MAX_UPLOAD_SIZE_MB * 1024 * 1024
        if size_bytes > max_bytes:
            raise HTTPException(
                status_code=413,
                detail=f"Attachment exceeds maximum allowed size of {settings.MAX_UPLOAD_SIZE_MB} MB.",
            )

    return safe_name, resolved_mime, size_bytes


_TEXT_EXTENSIONS = {".csv", ".txt", ".log", ".json"}
_HTML_MARKERS = (b"<!doctype html", b"<html", b"<script", b"<svg", b"<iframe", b"<?php")


def validate_attachment_content(ext: str, data: bytes) -> None:
    """Verify file signatures so a renamed executable/HTML file cannot pass as evidence."""
    bad = HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail=f"File content does not match the declared '{ext}' format.",
    )
    head = data[:2048]
    if ext == ".pdf":
        if not head.lstrip().startswith(b"%PDF-"):
            raise bad
    elif ext == ".png":
        if not data.startswith(b"\x89PNG\r\n\x1a\n"):
            raise bad
    elif ext in (".jpg", ".jpeg"):
        if not data.startswith(b"\xff\xd8\xff"):
            raise bad
    elif ext in (".docx", ".xlsx"):
        try:
            with zipfile.ZipFile(io.BytesIO(data)) as zf:
                names = zf.namelist()
        except zipfile.BadZipFile as exc:
            raise bad from exc
        prefix = "word/" if ext == ".docx" else "xl/"
        if "[Content_Types].xml" not in names or not any(n.startswith(prefix) for n in names):
            raise bad
    elif ext in _TEXT_EXTENSIONS:
        if b"\x00" in data:
            raise bad
        lowered = head.lstrip().lower()
        if any(lowered.startswith(m) for m in _HTML_MARKERS):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="HTML or script content is not permitted as evidence.",
            )
        if lowered.startswith(b"mz") or lowered.startswith(b"\x7felf") or lowered.startswith(b"#!"):
            raise bad
        if ext == ".json":
            try:
                json.loads(data.decode("utf-8-sig"))
            except (UnicodeDecodeError, ValueError) as exc:
                raise bad from exc


def store_private_attachment(
    *,
    category: Literal["evidence", "capa"],
    entity_id: str,
    original_filename: str,
    content_bytes: bytes | None = None,
    content_base64: str | None = None,
    content_type: str | None = None,
) -> StoredAttachment:
    """Validate and persist an attachment to the configured private backend.

    A filename without file bytes is rejected: nothing is "stored" unless bytes were
    received and the backend confirmed the write.
    """
    decoded_bytes = content_bytes
    if decoded_bytes is None and content_base64 is not None and content_base64.strip():
        raw_b64 = content_base64.strip()
        if raw_b64.lower().startswith("data:"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Provide raw base64 content rather than a data: URI.",
            )
        try:
            decoded_bytes = base64.b64decode(raw_b64, validate=True)
        except (binascii.Error, ValueError) as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid base64 encoding in attachment payload.",
            ) from exc

    if decoded_bytes is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="An attachment filename was supplied without file content. Upload the actual file.",
        )

    safe_name, resolved_mime, size_bytes = validate_attachment_input(
        original_filename,
        content_type=content_type,
        content_bytes=decoded_bytes,
    )
    ext = f".{safe_name.rsplit('.', 1)[1].lower()}"
    validate_attachment_content(ext, decoded_bytes)

    safe_entity = re.sub(r"[^A-Za-z0-9_-]+", "_", entity_id.strip()) or "item"
    storage_key = f"{category}/{safe_entity}/{uuid4()}-{safe_name}"
    sha256_digest = hashlib.sha256(decoded_bytes).hexdigest()

    backend = get_storage_backend()
    try:
        backend.put(storage_key, decoded_bytes, resolved_mime)
    except StorageUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Evidence storage is temporarily unavailable. The file was not saved.",
        ) from exc

    return StoredAttachment(
        storage_key=storage_key,
        original_filename=safe_name,
        content_type=resolved_mime,
        size_bytes=size_bytes,
        sha256_digest=sha256_digest,
        backend=backend.name,
    )


def read_private_attachment(storage_key: str, original_filename: str | None = None) -> tuple[bytes, str, str]:
    """Return (bytes, MIME type, SHA-256) for a stored object, or raise 404/503.

    The MIME type is derived from the server-validated extension, never from the client.
    """
    key = _validate_storage_key(storage_key)
    backend = get_storage_backend()
    try:
        data = backend.get(key)
    except StorageUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Evidence storage is temporarily unavailable.",
        ) from exc
    if data is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Stored attachment bytes were not found.",
        )
    leaf = original_filename or Path(key).name
    ext = f".{leaf.rsplit('.', 1)[1].lower()}" if "." in leaf else ""
    mime = ALLOWED_ATTACHMENT_EXTENSIONS.get(ext, "application/octet-stream")
    return data, mime, hashlib.sha256(data).hexdigest()


def build_demo_placeholder_pdf(storage_key: str, title: str) -> bytes:
    """Deterministic PDF used ONLY for pre-seeded fictional PayBridge NG demo records.

    Seeded records have no uploaded bytes. The PDF states plainly that it is a placeholder.
    """
    lines = [
        "RemediateHQ DEMO placeholder (not a real evidence file)",
        f"Title: {(title or 'Seeded record')[:80]}",
        f"Key: {storage_key[:88]}",
        "Fictional PayBridge NG seed data.",
    ]
    cmds = ["BT", "/F1 10 Tf", "40 740 Td", "16 TL"]
    for i, line in enumerate(lines):
        esc = (
            line.encode("latin-1", "replace").decode("latin-1")
            .replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
        )
        cmds.append(f"({esc}) Tj" if i == 0 else f"T* ({esc}) Tj")
    cmds.append("ET")
    stream = "\n".join(cmds).encode("latin-1")
    objs = [
        b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
        b"2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n",
        b"3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
        b"4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n",
        f"5 0 obj\n<< /Length {len(stream)} >>\nstream\n".encode("latin-1") + stream + b"\nendstream\nendobj\n",
    ]
    out = io.BytesIO()
    out.write(b"%PDF-1.4\n")
    offsets = []
    for o in objs:
        offsets.append(out.tell())
        out.write(o)
    xref = out.tell()
    out.write(f"xref\n0 {len(objs) + 1}\n".encode("latin-1"))
    out.write(b"0000000000 65535 f \n")
    for off in offsets:
        out.write(f"{off:010d} 00000 n \n".encode("latin-1"))
    out.write(f"trailer\n<< /Size {len(objs) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode("latin-1"))
    return out.getvalue()
