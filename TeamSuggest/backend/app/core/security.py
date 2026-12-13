"""Password hashing (argon2id), JWT access tokens and opaque refresh-token helpers."""
from __future__ import annotations

import hashlib
import hmac
import secrets
import uuid
from datetime import datetime, timedelta, timezone

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from app.core.config import get_settings

_hasher = PasswordHasher()  # argon2id with library defaults (RFC 9106 low-memory profile)
# Verified against when the e-mail is unknown so response time doesn't reveal account existence.
_DUMMY_HASH = _hasher.hash("timing-equalisation-placeholder")


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password: str, password_hash: str | None) -> bool:
    try:
        return _hasher.verify(password_hash or _DUMMY_HASH, password) and password_hash is not None
    except (VerificationError, InvalidHashError):
        return False


def password_needs_rehash(password_hash: str) -> bool:
    return _hasher.check_needs_rehash(password_hash)


# ---------------------------------------------------------------- access tokens
class TokenError(Exception):
    """Raised for any invalid / expired / malformed access token."""


def create_access_token(user_id: uuid.UUID, *, now: datetime | None = None) -> tuple[str, int]:
    s = get_settings()
    now = now or datetime.now(timezone.utc)
    exp = now + timedelta(minutes=s.access_token_minutes)
    payload = {
        "sub": str(user_id), "jti": uuid.uuid4().hex, "type": "access",
        "iss": s.jwt_issuer, "iat": int(now.timestamp()), "exp": int(exp.timestamp()),
    }
    token = jwt.encode(payload, s.jwt_secret.get_secret_value(), algorithm=s.jwt_algorithm)
    return token, s.access_token_minutes * 60


def decode_access_token(token: str) -> uuid.UUID:
    s = get_settings()
    try:
        payload = jwt.decode(
            token, s.jwt_secret.get_secret_value(),
            algorithms=[s.jwt_algorithm],           # fixed list: blocks alg=none / alg confusion
            issuer=s.jwt_issuer,
            options={"require": ["exp", "iat", "sub", "iss", "type"]},
        )
        if payload.get("type") != "access":
            raise TokenError("wrong token type")
        return uuid.UUID(payload["sub"])
    except (jwt.PyJWTError, ValueError) as exc:
        raise TokenError(str(exc)) from exc


# ---------------------------------------------------------------- refresh tokens
def new_refresh_token() -> tuple[str, str]:
    """Return (opaque token for the client, sha256 hash to store)."""
    raw = secrets.token_urlsafe(48)
    return raw, hash_refresh_token(raw)


def hash_refresh_token(raw: str) -> str:
    return hashlib.sha256(raw.encode()).hexdigest()


_JOINING_CODE_CONTEXT = b"teamsuggest:team-joining-code:aes-gcm:v1"


def encrypt_joining_code(code: str) -> str:
    settings = get_settings()
    secret = (settings.team_joining_code_encryption_key or settings.jwt_secret).get_secret_value().encode()
    key = hmac.new(secret, _JOINING_CODE_CONTEXT, hashlib.sha256).digest()
    nonce = secrets.token_bytes(12)
    encrypted = AESGCM(key).encrypt(nonce, code.encode("utf-8"), _JOINING_CODE_CONTEXT)
    return (nonce + encrypted).hex()


def decrypt_joining_code(ciphertext: str) -> str:
    settings = get_settings()
    secret = (settings.team_joining_code_encryption_key or settings.jwt_secret).get_secret_value().encode()
    key = hmac.new(secret, _JOINING_CODE_CONTEXT, hashlib.sha256).digest()
    payload = bytes.fromhex(ciphertext)
    return AESGCM(key).decrypt(payload[:12], payload[12:], _JOINING_CODE_CONTEXT).decode("utf-8")
