"""Private attachment storage, sanitization, MIME/size validation, and signed URL helpers.

Supports S3-compatible private object storage (e.g., Backblaze B2, AWS S3) paired with a
durable private local/volume directory outside public web roots (`PRIVATE_STORAGE_DIR`,
ignored by Git). Zero hardcoded secrets.
"""

from __future__ import annotations

import base64
import binascii
import hashlib
import hmac
import logging
import os
import posixpath
import re
import secrets
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Literal
from uuid import UUID, uuid4

from fastapi import HTTPException, status

from app.core.config import Settings, get_settings
from app.services.common import build_simple_pdf

logger = logging.getLogger("remediatehq.storage")

_DEV_STORAGE_SIGNING_SECRET = secrets.token_bytes(32)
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


@dataclass(frozen=True)
class StoredAttachment:
    """Metadata describing a validated stored attachment in private storage."""

    storage_key: str
    original_filename: str
    content_type: str
    size_bytes: int
    sha256_digest: str | None
    backend: Literal["private_local", "s3_compatible", "metadata_only"]


def _has_real_secret(value: str | None) -> bool:
    if not value or not value.strip():
        return False
    lowered = value.strip().lower()
    return not any(
        marker in lowered
        for marker in ("placeholder", "replace_with", "changeme", "dummy", "your-")
    )


def _normalize_s3_endpoint(raw_endpoint: str) -> str:
    """Normalize S3-compatible endpoint URLs (auto-prefix https:// if omitted)."""
    cleaned = raw_endpoint.strip().rstrip("/")
    if cleaned and not re.match(r"^https?://", cleaned, flags=re.IGNORECASE):
        cleaned = f"https://{cleaned}"
    return cleaned


def _resolve_s3_region(settings: Settings, normalized_endpoint: str) -> str:
    """Resolve S3 signing region, auto-extracting Backblaze B2 region when unset or 'auto'."""
    configured = (settings.STORAGE_REGION or "").strip()
    if configured and configured.lower() != "auto":
        return configured
    b2_match = re.search(
        r"s3\.([a-z0-9-]+)\.backblazeb2\.com", normalized_endpoint, flags=re.IGNORECASE
    )
    if b2_match:
        return b2_match.group(1)
    return "us-east-1"


def _is_s3_configured(settings: Settings) -> bool:
    return (
        _has_real_secret(settings.STORAGE_ENDPOINT_URL)
        and _has_real_secret(settings.STORAGE_ACCESS_KEY_ID)
        and _has_real_secret(settings.STORAGE_SECRET_ACCESS_KEY)
        and bool(settings.STORAGE_BUCKET_NAME and settings.STORAGE_BUCKET_NAME.strip())
    )


def _build_s3_config() -> Any:
    """Build botocore Config compatible with Backblaze B2 & standard S3v4 endpoints."""
    from botocore.config import Config

    base_kwargs: dict[str, Any] = {
        "signature_version": "s3v4",
        "s3": {"addressing_style": "path"},
        "connect_timeout": 5,
        "read_timeout": 15,
        "retries": {"max_attempts": 2, "mode": "standard"},
    }
    try:
        return Config(
            **base_kwargs,
            request_checksum_calculation="when_required",
            response_checksum_validation="when_required",
        )
    except TypeError:
        return Config(**base_kwargs)


def _get_s3_client(settings: Settings) -> Any | None:
    """Build a Backblaze B2 / S3v4 client when private bucket credentials are configured."""
    if not _is_s3_configured(settings):
        return None
    try:
        import boto3
    except ImportError as exc:
        logger.warning("Private S3 storage is configured but boto3 is not installed: %s", exc)
        return None

    endpoint = _normalize_s3_endpoint(settings.STORAGE_ENDPOINT_URL or "")
    region = _resolve_s3_region(settings, endpoint)
    return boto3.client(
        "s3",
        endpoint_url=endpoint,
        aws_access_key_id=settings.STORAGE_ACCESS_KEY_ID.strip(),  # type: ignore[union-attr]
        aws_secret_access_key=settings.STORAGE_SECRET_ACCESS_KEY.strip(),  # type: ignore[union-attr]
        region_name=region,
        config=_build_s3_config(),
    )


def get_private_storage_base_dir(settings: Settings | None = None) -> Path:
    """Resolve and create private storage directory (honoring Railway Persistent Volume mounts)."""
    cfg = settings or get_settings()
    raw_dir = (cfg.PRIVATE_STORAGE_DIR or "").strip()
    railway_mount = (os.environ.get("RAILWAY_VOLUME_MOUNT_PATH") or "").strip()

    if raw_dir and Path(raw_dir).is_absolute():
        path = Path(raw_dir)
    elif railway_mount:
        # Automatically store on Railway's mounted Persistent Volume when available
        path = Path(railway_mount) / "private"
    else:
        path = _REPO_ROOT / (raw_dir or "storage/private")

    resolved = path.resolve()
    resolved.mkdir(parents=True, exist_ok=True)
    return resolved


def get_storage_health_snapshot(settings: Settings | None = None) -> dict[str, Any]:
    """Return live Railway Persistent Volume health & stored file inventory (zero secrets)."""
    cfg = settings or get_settings()
    railway_mount = (os.environ.get("RAILWAY_VOLUME_MOUNT_PATH") or "").strip() or None
    base_dir = get_private_storage_base_dir(cfg)

    writable = False
    write_error: str | None = None
    probe = base_dir / f".rhq_health_{secrets.token_hex(4)}.tmp"
    try:
        probe.write_bytes(b"ok")
        probe.unlink(missing_ok=True)
        writable = True
    except OSError as exc:
        write_error = f"{type(exc).__name__}: {exc}"

    files: list[dict[str, Any]] = []
    total_bytes = 0
    try:
        for item in base_dir.rglob("*"):
            if item.is_file() and not item.name.startswith(".rhq_health_"):
                st = item.stat()
                total_bytes += st.st_size
                rel = item.relative_to(base_dir).as_posix()
                files.append(
                    {
                        "storage_key": rel,
                        "size_bytes": st.st_size,
                        "modified_at": datetime.fromtimestamp(
                            st.st_mtime, tz=timezone.utc
                        ).isoformat(),
                    }
                )
    except OSError:
        pass

    files.sort(key=lambda r: r["modified_at"], reverse=True)
    return {
        "resolved_storage_dir": str(base_dir),
        "railway_volume_mount_path": railway_mount,
        "volume_writable": writable,
        "volume_error": write_error,
        "s3_configured": _is_s3_configured(cfg),
        "stored_file_count": len(files),
        "stored_bytes_total": total_bytes,
        "recent_files": files[:15],
    }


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


def store_private_attachment(
    *,
    category: Literal["evidence", "capa"],
    entity_id: str,
    original_filename: str,
    content_bytes: bytes | None = None,
    content_base64: str | None = None,
    content_type: str | None = None,
) -> StoredAttachment:
    """Validate and persist attachment payload into private storage with non-guessable UUID key."""
    decoded_bytes = content_bytes
    if decoded_bytes is None and content_base64 is not None and content_base64.strip():
        raw_b64 = content_base64.strip()
        if "," in raw_b64 and raw_b64.lower().startswith("data:"):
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

    safe_name, resolved_mime, size_bytes = validate_attachment_input(
        original_filename,
        content_type=content_type,
        content_bytes=decoded_bytes,
    )
    safe_entity = re.sub(r"[^A-Za-z0-9_-]+", "_", entity_id.strip()) or "item"
    storage_key = f"{category}/{safe_entity}/{uuid4()}-{safe_name}"

    if decoded_bytes is None:
        return StoredAttachment(
            storage_key=storage_key,
            original_filename=safe_name,
            content_type=resolved_mime,
            size_bytes=0,
            sha256_digest=None,
            backend="metadata_only",
        )

    settings = get_settings()
    sha256_digest = hashlib.sha256(decoded_bytes).hexdigest()

    # Always persist to private local / Railway Persistent Volume first for durable fail-forward
    local_saved = False
    base_dir = get_private_storage_base_dir(settings)
    target_path = (base_dir / storage_key).resolve()
    if not target_path.is_relative_to(base_dir):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Storage path escaped private storage root.",
        )
    try:
        target_path.parent.mkdir(parents=True, exist_ok=True)
        target_path.write_bytes(decoded_bytes)
        local_saved = True
    except OSError as exc:
        logger.warning("Private local/volume write failed for %s: %s", storage_key, exc)

    s3_client = _get_s3_client(settings)
    if s3_client is not None:
        bucket = settings.STORAGE_BUCKET_NAME.strip()  # type: ignore[union-attr]
        try:
            s3_client.put_object(
                Bucket=bucket,
                Key=storage_key,
                Body=decoded_bytes,
                ContentType=resolved_mime,
                Metadata={"sha256": sha256_digest, "original_filename": safe_name[:120]},
            )
            return StoredAttachment(
                storage_key=storage_key,
                original_filename=safe_name,
                content_type=resolved_mime,
                size_bytes=size_bytes,
                sha256_digest=sha256_digest,
                backend="s3_compatible",
            )
        except Exception as exc:
            logger.warning(
                "Private S3/B2 upload failed for %s (%s): %s",
                storage_key,
                type(exc).__name__,
                exc,
            )
            if not local_saved:
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Failed to store attachment in private object storage.",
                ) from exc

    if not local_saved:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Failed to store attachment in private storage.",
        )

    return StoredAttachment(
        storage_key=storage_key,
        original_filename=safe_name,
        content_type=resolved_mime,
        size_bytes=size_bytes,
        sha256_digest=sha256_digest,
        backend="private_local",
    )


def _validate_storage_key(storage_key: str) -> Path:
    if not storage_key or not storage_key.strip() or "\\" in storage_key:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Malformed storage key.",
        )
    cleaned = storage_key.strip()
    if cleaned.startswith("/") or ".." in Path(cleaned).parts:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsafe storage key path traversal blocked.",
        )
    base_dir = get_private_storage_base_dir()
    target = (base_dir / cleaned).resolve()
    if not target.is_relative_to(base_dir):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Storage key resolves outside private directory.",
        )
    return target


def _build_seeded_fallback_pdf(storage_key: str, fallback_title: str) -> bytes:
    """Create a deterministic minimal PDF 1.4 artifact for pre-seeded PayBridge NG records."""
    return build_simple_pdf(
        [
            "RemediateHQ Protected Evidence Artifact (PayBridge NG)",
            f"Title: {(fallback_title or 'Seeded Compliance Artifact')[:80]}",
            f"Storage Key: {storage_key[:88]}",
            "Note: Generated deterministic PDF placeholder for seeded PayBridge NG artifact.",
        ]
    )


def read_private_attachment(
    storage_key: str,
    original_filename: str | None = None,
    fallback_title: str = "",
) -> tuple[bytes, str, str]:
    """Read stored bytes + MIME type + SHA-256 digest from Backblaze B2/S3 or private volume."""
    target = _validate_storage_key(storage_key)
    leaf = original_filename or Path(storage_key).name
    ext = f".{leaf.rsplit('.', 1)[1].lower()}" if "." in leaf else ".pdf"
    mime = ALLOWED_ATTACHMENT_EXTENSIONS.get(ext, "application/octet-stream")

    settings = get_settings()
    s3_client = _get_s3_client(settings)
    if s3_client is not None:
        bucket = settings.STORAGE_BUCKET_NAME.strip()  # type: ignore[union-attr]
        try:
            obj = s3_client.get_object(Bucket=bucket, Key=storage_key.strip())
            body = obj.get("Body")
            data = body.read() if body is not None else b""
            if data:
                remote_mime = obj.get("ContentType") or mime
                return data, remote_mime, hashlib.sha256(data).hexdigest()
        except Exception as exc:
            logger.debug("Private S3/B2 get_object miss/fallback for %s: %s", storage_key, exc)

    if target.is_file():
        data = target.read_bytes()
        return data, mime, hashlib.sha256(data).hexdigest()

    # Pre-seeded demonstration keys map cleanly to deterministic artifact bytes
    if ext == ".pdf":
        data = _build_seeded_fallback_pdf(storage_key, fallback_title)
    else:
        data = (
            f"RemediateHQ Seeded Artifact\nTitle: {fallback_title}\nKey: {storage_key}\n"
        ).encode("utf-8")
    return data, mime, hashlib.sha256(data).hexdigest()


def get_stored_attachment_digest(storage_key: str) -> str | None:
    """Return SHA-256 hex digest from private volume or Backblaze B2/S3 object metadata."""
    try:
        target = _validate_storage_key(storage_key)
    except HTTPException:
        return None
    if target.is_file():
        return hashlib.sha256(target.read_bytes()).hexdigest()

    settings = get_settings()
    s3_client = _get_s3_client(settings)
    if s3_client is not None:
        bucket = settings.STORAGE_BUCKET_NAME.strip()  # type: ignore[union-attr]
        try:
            head = s3_client.head_object(Bucket=bucket, Key=storage_key.strip())
            meta = head.get("Metadata") or {}
            digest = meta.get("sha256")
            if isinstance(digest, str) and digest.strip():
                return digest.strip()
        except Exception:
            return None
    return None


def build_signed_download_url(
    storage_key: str,
    evidence_id: str,
    version_number: int,
    actor_id: UUID,
) -> tuple[str, int]:
    """Generate a short-lived HMAC-signed protected attachment URL."""
    settings = get_settings()
    ttl = settings.SIGNED_URL_TTL_SECONDS
    expires_ts = int(time.time()) + ttl

    secret_bytes = (
        settings.SESSION_SECRET_KEY.encode("utf-8")
        if _has_real_secret(settings.SESSION_SECRET_KEY)
        else _DEV_STORAGE_SIGNING_SECRET
    )
    canonical = f"{storage_key}:{evidence_id}:{version_number}:{actor_id}:{expires_ts}"
    sig = hmac.new(secret_bytes, canonical.encode("utf-8"), hashlib.sha256).hexdigest()

    if _is_s3_configured(settings):
        endpoint = _normalize_s3_endpoint(settings.STORAGE_ENDPOINT_URL or "")
        bucket = settings.STORAGE_BUCKET_NAME.strip()  # type: ignore[union-attr]
        return (
            f"{endpoint}/{bucket}/{storage_key}?X-Signed-Expires={expires_ts}&actor={actor_id}&sig={sig}",
            ttl,
        )

    bucket = settings.STORAGE_BUCKET_NAME or "remediatehq-private-evidence-dev"
    return (
        f"https://storage.paybridge.ng/{bucket}/{storage_key}"
        f"?X-Signed-Expires={expires_ts}&actor={actor_id}&sig={sig}",
        ttl,
    )
