"""Passwordless FIDO2 / WebAuthn Passkey registration, verification, and management.

Implements WebAuthn Level 2 attestation & assertion verification using Python's
`cryptography` library (ES256 / P-256 and RS256) with single-use challenges,
environment-driven RP ID and origin allowlists, and monotonic sign_count checks.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import secrets
import struct
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from threading import Lock
from typing import Any
from urllib.parse import urlparse
from uuid import UUID, uuid4

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import ec, padding, rsa
from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError

from app.core.config import Settings, get_settings
from app.models.grc import User, UserPasskey
from app.schemas.grc import (
    PasskeyCredentialRead,
    PasskeyLoginOptionsResponse,
    PasskeyLoginVerifyPayload,
    PasskeyRegistrationOptionsResponse,
    PasskeyRegistrationVerifyPayload,
    SessionInfoResponse,
)
from app.services.session_service import (
    PAYBRIDGE_SEED_EMAILS,
    _ensure_utc,
    _is_dev_environment,
    _memory_store,
    _open_db_session,
    _record_audit_log,
    _sanitize_text,
    create_user_session,
    resolve_webauthn_rp_id,
    set_user_passkey_enrollment_required,
)

CHALLENGE_TTL_SECONDS = 300  # 5 minutes
_PASSKEY_TABLE_READY: set[str] = set()
_PASSKEY_TABLE_LOCK = Lock()


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(raw: str) -> bytes:
    cleaned = raw.strip()
    pad = (-len(cleaned)) % 4
    try:
        return base64.urlsafe_b64decode(cleaned + ("=" * pad))
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid base64url WebAuthn encoding.",
        ) from exc


# ---------------------------------------------------------------------------
# Minimal RFC 8949 CBOR decoder (scoped strictly to WebAuthn attestation/COSE)
# ---------------------------------------------------------------------------


def _cbor_read_uint(buf: bytes, offset: int, additional: int) -> tuple[int, int]:
    if additional < 24:
        return additional, offset
    if additional == 24:
        return buf[offset], offset + 1
    if additional == 25:
        return struct.unpack_from(">H", buf, offset)[0], offset + 2
    if additional == 26:
        return struct.unpack_from(">I", buf, offset)[0], offset + 4
    if additional == 27:
        return struct.unpack_from(">Q", buf, offset)[0], offset + 8
    raise ValueError("Unsupported CBOR integer encoding")


def _cbor_decode_at(buf: bytes, offset: int, depth: int = 0) -> tuple[Any, int]:
    if depth > 12 or offset >= len(buf):
        raise ValueError("Malformed or deeply nested CBOR payload")
    initial = buf[offset]
    offset += 1
    major = initial >> 5
    additional = initial & 0x1F

    if major == 0:  # unsigned int
        val, offset = _cbor_read_uint(buf, offset, additional)
        return val, offset
    if major == 1:  # negative int
        val, offset = _cbor_read_uint(buf, offset, additional)
        return -1 - val, offset
    if major == 2:  # byte string
        length, offset = _cbor_read_uint(buf, offset, additional)
        end = offset + length
        if end > len(buf):
            raise ValueError("Truncated CBOR byte string")
        return buf[offset:end], end
    if major == 3:  # text string
        length, offset = _cbor_read_uint(buf, offset, additional)
        end = offset + length
        if end > len(buf):
            raise ValueError("Truncated CBOR text string")
        return buf[offset:end].decode("utf-8"), end
    if major == 4:  # array
        length, offset = _cbor_read_uint(buf, offset, additional)
        items = []
        for _ in range(length):
            item, offset = _cbor_decode_at(buf, offset, depth + 1)
            items.append(item)
        return items, offset
    if major == 5:  # map
        length, offset = _cbor_read_uint(buf, offset, additional)
        mapping: dict[Any, Any] = {}
        for _ in range(length):
            key, offset = _cbor_decode_at(buf, offset, depth + 1)
            val, offset = _cbor_decode_at(buf, offset, depth + 1)
            mapping[key] = val
        return mapping, offset
    if major == 6:  # semantic tag
        _, offset = _cbor_read_uint(buf, offset, additional)
        return _cbor_decode_at(buf, offset, depth + 1)
    if major == 7:
        if additional == 20:
            return False, offset
        if additional == 21:
            return True, offset
        if additional in (22, 23):
            return None, offset
    raise ValueError(f"Unsupported CBOR major type {major}")


def decode_cbor(buf: bytes) -> tuple[Any, int]:
    try:
        return _cbor_decode_at(buf, 0)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unable to parse WebAuthn CBOR payload.",
        ) from exc


def _load_public_key_from_cose(cose_bytes: bytes) -> tuple[int, Any]:
    """Parse a COSE public key map (ES256 alg=-7 or RS256 alg=-257) into a cryptography key."""
    cose_map, _ = decode_cbor(cose_bytes)
    if not isinstance(cose_map, dict):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid COSE public key structure.",
        )
    kty = cose_map.get(1)
    alg = cose_map.get(3)

    if kty == 2 and alg == -7:  # EC2 / ES256 (P-256)
        crv = cose_map.get(-1)
        x_bytes = cose_map.get(-2)
        y_bytes = cose_map.get(-3)
        if crv != 1 or not isinstance(x_bytes, bytes) or not isinstance(y_bytes, bytes):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid ES256 COSE public key parameters.",
            )
        pub_numbers = ec.EllipticCurvePublicNumbers(
            int.from_bytes(x_bytes, "big"),
            int.from_bytes(y_bytes, "big"),
            ec.SECP256R1(),
        )
        return -7, pub_numbers.public_key()

    if kty == 3 and alg == -257:  # RSA / RS256
        n_bytes = cose_map.get(-1)
        e_bytes = cose_map.get(-2)
        if not isinstance(n_bytes, bytes) or not isinstance(e_bytes, bytes):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid RS256 COSE public key parameters.",
            )
        pub_numbers = rsa.RSAPublicNumbers(
            int.from_bytes(e_bytes, "big"),
            int.from_bytes(n_bytes, "big"),
        )
        return -257, pub_numbers.public_key()

    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail="Unsupported passkey algorithm. Use ES256 (P-256) or RS256.",
    )


def _allowed_webauthn_origins(settings: Settings) -> list[str]:
    origins = list(settings.webauthn_origins_list)
    if _is_dev_environment(settings):
        for local_origin in ("http://localhost:3000", "http://127.0.0.1:3000"):
            if local_origin not in origins:
                origins.append(local_origin)
    else:
        origins = [
            o for o in origins
            if urlparse(o).scheme == "https"
            and urlparse(o).hostname not in ("localhost", "127.0.0.1")
        ]
    if not origins:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="WEBAUTHN_ALLOWED_ORIGINS or NEXT_PUBLIC_APP_URL must be configured.",
        )
    return origins


def _validate_client_data(
    client_data_b64: str,
    *,
    expected_type: str,
    expected_challenge: str,
    allowed_origins: list[str],
) -> bytes:
    raw_bytes = _b64url_decode(client_data_b64)
    try:
        parsed = json.loads(raw_bytes.decode("utf-8"))
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Malformed WebAuthn clientDataJSON.",
        ) from exc

    if not isinstance(parsed, dict):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid WebAuthn clientDataJSON object.",
        )
    if parsed.get("type") != expected_type:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unexpected WebAuthn ceremony type (expected {expected_type}).",
        )
    received_challenge = str(parsed.get("challenge") or "")
    if not received_challenge or not hmac.compare_digest(received_challenge, expected_challenge):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="WebAuthn challenge mismatch.",
        )
    received_origin = str(parsed.get("origin") or "").strip().rstrip("/")
    if not received_origin or received_origin not in allowed_origins:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"WebAuthn origin '{received_origin}' is not in the allowed origins list.",
        )
    return raw_bytes


def _parse_auth_data(auth_data: bytes, expected_rp_id: str) -> tuple[int, int, bytes]:
    """Validate RP ID hash + UP flag and return (flags, sign_count, trailing_bytes)."""
    if len(auth_data) < 37:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Truncated WebAuthn authenticatorData.",
        )
    rp_id_hash = auth_data[:32]
    expected_hash = hashlib.sha256(expected_rp_id.encode("utf-8")).digest()
    if not hmac.compare_digest(rp_id_hash, expected_hash):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="WebAuthn RP ID hash mismatch.",
        )
    flags = auth_data[32]
    if (flags & 0x01) == 0:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Authenticator did not confirm user presence.",
        )
    sign_count = struct.unpack_from(">I", auth_data, 33)[0]
    return flags, sign_count, auth_data[37:]


# ---------------------------------------------------------------------------
# Challenge & Credential Stores (DB + thread-safe in-memory dev fallback)
# ---------------------------------------------------------------------------


@dataclass
class _ChallengeRecord:
    challenge_id: str
    challenge: str
    ceremony: str  # "registration" | "authentication"
    user_id: UUID | None
    expires_at: datetime


@dataclass
class _MemoryPasskey:
    id: UUID
    user_id: UUID
    credential_id: str
    public_key_cose: str
    sign_count: int
    device_name: str
    transports: list[str]
    created_at: datetime
    last_used_at: datetime | None = None


class _InMemoryPasskeyStore:
    def __init__(self) -> None:
        self.lock = Lock()
        self.challenges: dict[str, _ChallengeRecord] = {}
        self.by_id: dict[UUID, _MemoryPasskey] = {}
        self.by_credential_id: dict[str, _MemoryPasskey] = {}

    def reset(self) -> None:
        with self.lock:
            self.challenges.clear()
            self.by_id.clear()
            self.by_credential_id.clear()


_passkey_store = _InMemoryPasskeyStore()


def _ensure_passkey_table(db: Any) -> None:
    engine = db.get_bind()
    key = str(engine.url)
    if key in _PASSKEY_TABLE_READY:
        return
    with _PASSKEY_TABLE_LOCK:
        if key in _PASSKEY_TABLE_READY:
            return
        UserPasskey.__table__.create(bind=engine, checkfirst=True)
        _PASSKEY_TABLE_READY.add(key)


def _issue_challenge(ceremony: str, user_id: UUID | None) -> tuple[str, str]:
    challenge_id = secrets.token_urlsafe(24)
    challenge = _b64url_encode(secrets.token_bytes(32))
    now = datetime.now(timezone.utc)
    rec = _ChallengeRecord(
        challenge_id=challenge_id,
        challenge=challenge,
        ceremony=ceremony,
        user_id=user_id,
        expires_at=now + timedelta(seconds=CHALLENGE_TTL_SECONDS),
    )
    with _passkey_store.lock:
        # Opportunistically prune expired challenges
        expired = [cid for cid, item in _passkey_store.challenges.items() if now >= item.expires_at]
        for cid in expired:
            _passkey_store.challenges.pop(cid, None)
        _passkey_store.challenges[challenge_id] = rec
    return challenge_id, challenge


def _consume_challenge(
    challenge_id: str,
    *,
    expected_ceremony: str,
    expected_user_id: UUID | None = None,
) -> _ChallengeRecord:
    now = datetime.now(timezone.utc)
    with _passkey_store.lock:
        rec = _passkey_store.challenges.pop(challenge_id, None)
    if rec is None or now >= rec.expires_at:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="WebAuthn challenge is invalid, expired, or already used.",
        )
    if rec.ceremony != expected_ceremony:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="WebAuthn challenge ceremony mismatch.",
        )
    if expected_user_id is not None and rec.user_id != expected_user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="WebAuthn challenge does not belong to the active account.",
        )
    return rec


def _to_passkey_read(item: Any) -> PasskeyCredentialRead:
    transports_raw = item.transports
    if isinstance(transports_raw, str):
        transports = [t.strip() for t in transports_raw.split(",") if t.strip()]
    elif isinstance(transports_raw, list):
        transports = [str(t).strip() for t in transports_raw if str(t).strip()]
    else:
        transports = []
    return PasskeyCredentialRead(
        id=item.id,
        credential_id=item.credential_id,
        device_name=item.device_name,
        transports=transports,
        sign_count=int(item.sign_count or 0),
        created_at=_ensure_utc(item.created_at),
        last_used_at=_ensure_utc(item.last_used_at) if item.last_used_at else None,
    )


def list_user_passkeys(user_id: UUID) -> list[PasskeyCredentialRead]:
    """List FIDO2/WebAuthn passkeys registered exclusively to `user_id`."""
    settings = get_settings()
    db = _open_db_session(settings)
    if db is not None:
        try:
            _ensure_passkey_table(db)
            rows = db.execute(
                select(UserPasskey)
                .where(UserPasskey.user_id == user_id)
                .order_by(UserPasskey.created_at.desc())
            ).scalars().all()
            return [_to_passkey_read(row) for row in rows]
        except SQLAlchemyError:
            pass
        finally:
            db.close()

    with _passkey_store.lock:
        items = [p for p in _passkey_store.by_id.values() if p.user_id == user_id]
    items.sort(key=lambda p: p.created_at, reverse=True)
    return [_to_passkey_read(p) for p in items]


def count_user_passkeys(user_id: UUID) -> int:
    """Return total active FIDO2/WebAuthn passkeys registered to `user_id`."""
    return len(list_user_passkeys(user_id))


def _find_passkey_by_credential_id(
    credential_id: str, settings: Settings
) -> tuple[UUID, str, int, UUID, str] | None:
    """Return (passkey_id, public_key_cose, sign_count, user_id, user_email) or None."""
    db = _open_db_session(settings)
    if db is not None:
        try:
            _ensure_passkey_table(db)
            row = db.execute(
                select(UserPasskey, User)
                .join(User, User.id == UserPasskey.user_id)
                .where(UserPasskey.credential_id == credential_id)
            ).first()
            if row is not None:
                pk, user = row
                if not user.is_active:
                    raise HTTPException(
                        status_code=status.HTTP_403_FORBIDDEN,
                        detail="User account is disabled.",
                    )
                return pk.id, pk.public_key_cose, int(pk.sign_count or 0), user.id, user.email
        except SQLAlchemyError:
            pass
        finally:
            db.close()

    with _passkey_store.lock:
        mem_pk = _passkey_store.by_credential_id.get(credential_id)
    if mem_pk is None:
        return None
    with _memory_store.lock:
        mem_user = _memory_store.users_by_id.get(mem_pk.user_id)
    if mem_user is None or not mem_user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User account is inactive or unavailable.",
        )
    return mem_pk.id, mem_pk.public_key_cose, mem_pk.sign_count, mem_user.id, mem_user.email


def _find_user_id_by_email(email: str, settings: Settings) -> UUID | None:
    normalized = email.strip().lower()
    if not normalized:
        return None
    db = _open_db_session(settings)
    if db is not None:
        try:
            user = db.execute(select(User).where(User.email == normalized)).scalar_one_or_none()
            if user is not None:
                return user.id
        except SQLAlchemyError:
            pass
        finally:
            db.close()
    with _memory_store.lock:
        mem_user = _memory_store.users_by_email.get(normalized)
        return mem_user.id if mem_user is not None else None


# ---------------------------------------------------------------------------
# Public Ceremonies: Registration, Passwordless Login, & Deletion
# ---------------------------------------------------------------------------


def create_passkey_registration_options(
    caller: SessionInfoResponse,
) -> PasskeyRegistrationOptionsResponse:
    """Build WebAuthn PublicKeyCredentialCreationOptions for the signed-in user."""
    settings = get_settings()
    rp_id = resolve_webauthn_rp_id(settings)
    _allowed_webauthn_origins(settings)  # Fail closed if misconfigured in prod
    challenge_id, challenge = _issue_challenge("registration", caller.user.id)
    existing = list_user_passkeys(caller.user.id)

    public_key_options: dict[str, Any] = {
        "challenge": challenge,
        "rp": {
            "id": rp_id,
            "name": settings.WEBAUTHN_RP_NAME or "RemediateHQ",
        },
        "user": {
            "id": _b64url_encode(caller.user.id.bytes),
            "name": caller.user.email,
            "displayName": caller.user.full_name,
        },
        "pubKeyCredParams": [
            {"type": "public-key", "alg": -7},    # ES256 (P-256)
            {"type": "public-key", "alg": -257},  # RS256
        ],
        "timeout": 60000,
        "attestation": "none",
        "authenticatorSelection": {
            "authenticatorAttachment": "platform",
            "residentKey": "required",
            "requireResidentKey": True,
            "userVerification": "required",
        },
        "hints": ["client-device"],
        "excludeCredentials": [
            {
                "type": "public-key",
                "id": cred.credential_id,
                **({"transports": cred.transports} if cred.transports else {}),
            }
            for cred in existing
        ],
    }
    return PasskeyRegistrationOptionsResponse(
        challenge_id=challenge_id,
        public_key=public_key_options,
    )


def verify_and_store_passkey_registration(
    caller: SessionInfoResponse,
    payload: PasskeyRegistrationVerifyPayload,
) -> PasskeyCredentialRead:
    """Verify WebAuthn attestationObject & clientDataJSON and bind passkey to caller."""
    settings = get_settings()
    rp_id = resolve_webauthn_rp_id(settings)
    allowed_origins = _allowed_webauthn_origins(settings)
    rec = _consume_challenge(
        payload.challenge_id,
        expected_ceremony="registration",
        expected_user_id=caller.user.id,
    )

    _validate_client_data(
        payload.client_data_json,
        expected_type="webauthn.create",
        expected_challenge=rec.challenge,
        allowed_origins=allowed_origins,
    )

    att_bytes = _b64url_decode(payload.attestation_object)
    att_obj, _ = decode_cbor(att_bytes)
    if not isinstance(att_obj, dict) or not isinstance(att_obj.get("authData"), bytes):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid WebAuthn attestationObject.",
        )

    flags, sign_count, trailing = _parse_auth_data(att_obj["authData"], rp_id)
    if (flags & 0x40) == 0 or len(trailing) < 18:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Attested credential data is missing from authenticatorData.",
        )

    # attestedCredentialData = aaguid(16) || credIdLen(2) || credId(credIdLen) || cosePublicKey(...)
    cred_id_len = struct.unpack_from(">H", trailing, 16)[0]
    cred_id_end = 18 + cred_id_len
    if cred_id_len == 0 or cred_id_end >= len(trailing):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Malformed WebAuthn attested credential ID.",
        )
    extracted_cred_id = _b64url_encode(trailing[18:cred_id_end])
    if not hmac.compare_digest(extracted_cred_id, payload.credential_id.strip()):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="WebAuthn credential ID mismatch.",
        )

    cose_tail = trailing[cred_id_end:]
    _, cose_end = decode_cbor(cose_tail)
    cose_bytes = cose_tail[:cose_end]
    # Validate supported algorithm and cryptographic key structure
    _load_public_key_from_cose(cose_bytes)

    cose_b64 = _b64url_encode(cose_bytes)
    clean_device = _sanitize_text(payload.device_name or "Security Passkey", max_len=120) or "Security Passkey"
    clean_transports = [
        _sanitize_text(t, max_len=24)
        for t in (payload.transports or [])[:6]
        if _sanitize_text(t, max_len=24)
    ]
    now = datetime.now(timezone.utc)

    db = _open_db_session(settings)
    if db is not None:
        try:
            _ensure_passkey_table(db)
            duplicate = db.execute(
                select(UserPasskey).where(UserPasskey.credential_id == extracted_cred_id)
            ).scalar_one_or_none()
            if duplicate is not None:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="This passkey is already registered.",
                )
            row = UserPasskey(
                user_id=caller.user.id,
                credential_id=extracted_cred_id,
                public_key_cose=cose_b64,
                sign_count=sign_count,
                device_name=clean_device,
                transports=",".join(clean_transports) if clean_transports else None,
                created_at=now,
            )
            db.add(row)
            db.commit()
            db.refresh(row)
            set_user_passkey_enrollment_required(caller.user.id, False)
            _record_audit_log(
                db=db,
                actor_id=caller.user.id,
                actor_role=caller.user.role,
                action="PASSKEY_ENROLLED",
                target_type="user_passkey",
                target_id=str(row.id)[:40],
                summary=f"Enrolled FIDO2/WebAuthn passkey '{clean_device}'.",
            )
            return _to_passkey_read(row)
        except SQLAlchemyError as exc:
            db.rollback()
            if not _is_dev_environment(settings):
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Failed to persist passkey credential.",
                ) from exc
        finally:
            db.close()

    with _passkey_store.lock:
        if extracted_cred_id in _passkey_store.by_credential_id:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This passkey is already registered.",
            )
        mem_pk = _MemoryPasskey(
            id=uuid4(),
            user_id=caller.user.id,
            credential_id=extracted_cred_id,
            public_key_cose=cose_b64,
            sign_count=sign_count,
            device_name=clean_device,
            transports=clean_transports,
            created_at=now,
        )
        _passkey_store.by_id[mem_pk.id] = mem_pk
        _passkey_store.by_credential_id[extracted_cred_id] = mem_pk

    set_user_passkey_enrollment_required(caller.user.id, False)
    _record_audit_log(
        db=None,
        actor_id=caller.user.id,
        actor_role=caller.user.role,
        action="PASSKEY_ENROLLED",
        target_type="user_passkey",
        target_id=str(mem_pk.id)[:40],
        summary=f"Enrolled FIDO2/WebAuthn passkey '{clean_device}'.",
    )
    return _to_passkey_read(mem_pk)


def create_passkey_login_options(
    email: str | None = None,
) -> PasskeyLoginOptionsResponse:
    """Build WebAuthn PublicKeyCredentialRequestOptions for passwordless sign-in."""
    settings = get_settings()
    rp_id = resolve_webauthn_rp_id(settings)
    _allowed_webauthn_origins(settings)

    allow_credentials: list[dict[str, Any]] = []
    if email and email.strip():
        uid = _find_user_id_by_email(email, settings)
        if uid is not None:
            for cred in list_user_passkeys(uid):
                transports = (
                    ["internal"]
                    if (not cred.transports or "internal" in cred.transports)
                    else cred.transports
                )
                allow_credentials.append(
                    {
                        "type": "public-key",
                        "id": cred.credential_id,
                        "transports": transports,
                    }
                )

    challenge_id, challenge = _issue_challenge("authentication", None)
    public_key_options: dict[str, Any] = {
        "challenge": challenge,
        "rpId": rp_id,
        "timeout": 60000,
        "userVerification": "required",
        "hints": ["client-device"],
        "allowCredentials": allow_credentials,
    }
    return PasskeyLoginOptionsResponse(
        challenge_id=challenge_id,
        public_key=public_key_options,
    )


def verify_passkey_login(
    payload: PasskeyLoginVerifyPayload,
    *,
    client_ip: str | None = None,
    user_agent: str | None = None,
) -> tuple[str, SessionInfoResponse]:
    """Verify FIDO2 assertion signature & sign_count and issue a strict non-sliding session."""
    settings = get_settings()
    rp_id = resolve_webauthn_rp_id(settings)
    allowed_origins = _allowed_webauthn_origins(settings)
    rec = _consume_challenge(payload.challenge_id, expected_ceremony="authentication")

    client_data_bytes = _validate_client_data(
        payload.client_data_json,
        expected_type="webauthn.get",
        expected_challenge=rec.challenge,
        allowed_origins=allowed_origins,
    )

    auth_data_bytes = _b64url_decode(payload.authenticator_data)
    _, new_sign_count, _ = _parse_auth_data(auth_data_bytes, rp_id)

    cred_lookup = _find_passkey_by_credential_id(payload.credential_id.strip(), settings)
    if cred_lookup is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Passkey not recognized. Register a passkey in Settings or sign in with Email OTP.",
        )
    passkey_id, cose_b64, stored_sign_count, _, user_email = cred_lookup

    # Detect cloned authenticators when authenticator supports counters (> 0)
    if stored_sign_count > 0 and new_sign_count <= stored_sign_count:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Passkey sign counter anomaly detected. Sign in with Email OTP and rotate passkeys.",
        )

    alg, public_key = _load_public_key_from_cose(_b64url_decode(cose_b64))
    signed_data = auth_data_bytes + hashlib.sha256(client_data_bytes).digest()
    signature_bytes = _b64url_decode(payload.signature)

    try:
        if alg == -7:
            public_key.verify(signature_bytes, signed_data, ec.ECDSA(hashes.SHA256()))
        else:
            public_key.verify(signature_bytes, signed_data, padding.PKCS1v15(), hashes.SHA256())
    except InvalidSignature as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid WebAuthn passkey signature.",
        ) from exc

    # Update sign_count & last_used_at
    now = datetime.now(timezone.utc)
    db = _open_db_session(settings)
    if db is not None:
        try:
            _ensure_passkey_table(db)
            row = db.execute(select(UserPasskey).where(UserPasskey.id == passkey_id)).scalar_one_or_none()
            if row is not None:
                row.sign_count = max(stored_sign_count, new_sign_count)
                row.last_used_at = now
                db.commit()
        except SQLAlchemyError:
            db.rollback()
        finally:
            db.close()

    with _passkey_store.lock:
        mem_pk = _passkey_store.by_id.get(passkey_id)
        if mem_pk is not None:
            mem_pk.sign_count = max(stored_sign_count, new_sign_count)
            mem_pk.last_used_at = now

    return create_user_session(
        email=user_email,
        auth_provider="PASSKEY",
        client_ip=client_ip,
        user_agent=user_agent,
    )


def delete_user_passkey(caller: SessionInfoResponse, passkey_id: UUID) -> dict[str, Any]:
    """Delete one of the caller's own passkeys; block cross-user deletion with 403."""
    settings = get_settings()
    db = _open_db_session(settings)
    if db is not None:
        try:
            _ensure_passkey_table(db)
            row = db.execute(select(UserPasskey).where(UserPasskey.id == passkey_id)).scalar_one_or_none()
            if row is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Passkey not found.",
                )
            if row.user_id != caller.user.id:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Cannot remove another user's passkey.",
                )
            device_name = row.device_name
            db.delete(row)
            db.commit()
            remaining = db.execute(
                select(UserPasskey).where(UserPasskey.user_id == caller.user.id)
            ).scalars().all()
            re_enabled = len(remaining) == 0 and caller.user.email.strip().lower() not in PAYBRIDGE_SEED_EMAILS
            if re_enabled:
                set_user_passkey_enrollment_required(caller.user.id, True)
            _record_audit_log(
                db=db,
                actor_id=caller.user.id,
                actor_role=caller.user.role,
                action="PASSKEY_REVOKED",
                target_type="user_passkey",
                target_id=str(passkey_id)[:40],
                summary=f"Revoked FIDO2/WebAuthn passkey '{device_name}' (remaining={len(remaining)}).",
            )
            return {
                "status": "deleted",
                "passkey_id": str(passkey_id),
                "device_name": device_name,
                "remaining_passkeys": len(remaining),
                "requires_passkey_enrollment": re_enabled,
            }
        except SQLAlchemyError as exc:
            db.rollback()
            if not _is_dev_environment(settings):
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Failed to delete passkey.",
                ) from exc
        finally:
            db.close()

    with _passkey_store.lock:
        mem_pk = _passkey_store.by_id.get(passkey_id)
        if mem_pk is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Passkey not found.",
            )
        if mem_pk.user_id != caller.user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Cannot remove another user's passkey.",
            )
        device_name = mem_pk.device_name
        _passkey_store.by_id.pop(passkey_id, None)
        _passkey_store.by_credential_id.pop(mem_pk.credential_id, None)
        remaining_count = sum(1 for item in _passkey_store.by_id.values() if item.user_id == caller.user.id)

    re_enabled = remaining_count == 0 and caller.user.email.strip().lower() not in PAYBRIDGE_SEED_EMAILS
    if re_enabled:
        set_user_passkey_enrollment_required(caller.user.id, True)

    _record_audit_log(
        db=None,
        actor_id=caller.user.id,
        actor_role=caller.user.role,
        action="PASSKEY_REVOKED",
        target_type="user_passkey",
        target_id=str(passkey_id)[:40],
        summary=f"Revoked FIDO2/WebAuthn passkey '{device_name}' (remaining={remaining_count}).",
    )
    return {
        "status": "deleted",
        "passkey_id": str(passkey_id),
        "device_name": device_name,
        "remaining_passkeys": remaining_count,
        "requires_passkey_enrollment": re_enabled,
    }
