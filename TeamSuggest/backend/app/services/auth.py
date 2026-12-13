from __future__ import annotations

import logging
import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core import rate_limit
from app.core.config import get_settings
from app.core.errors import TooManyRequests, Unauthorized
from app.core.principal import Principal
from app.core.security import (TokenError, create_access_token, decode_access_token, hash_refresh_token,
                               new_refresh_token, password_needs_rehash, hash_password, verify_password)
from app.models import RefreshToken
from app.repositories import users as users_repo

log = logging.getLogger("teamsuggest.auth")
REUSE_GRACE = timedelta(seconds=10)   # tolerates a double-fired refresh from the SPA
INVALID = "Invalid email or password"


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _mask(email: str) -> str:
    local, _, domain = email.partition("@")
    return f"{local[:1]}***@{domain}"


def _issue(db: Session, user_id: uuid.UUID, family_id: uuid.UUID) -> str:
    raw, digest = new_refresh_token()
    db.add(RefreshToken(user_id=user_id, family_id=family_id, token_hash=digest,
                        expires_at=_now() + timedelta(days=get_settings().refresh_token_days)))
    return raw


def login(db: Session, email: str, password: str, ip: str) -> tuple[Principal, str, int, str]:
    s = get_settings()
    email = email.strip().lower()
    if rate_limit.login_attempts_by_ip.add(ip, 60) > s.login_ip_max_per_minute:
        raise TooManyRequests("Too many requests", headers={"Retry-After": "60"})
    key = f"{email}|{ip}"
    locked_by_email = rate_limit.login_failures_by_email.count(email, s.login_window_seconds) >= s.login_email_max_failures
    if locked_by_email or rate_limit.login_failures.count(key, s.login_window_seconds) >= s.login_max_failures:
        retry = max(rate_limit.login_failures.retry_after(key, s.login_window_seconds),
                    rate_limit.login_failures_by_email.retry_after(email, s.login_window_seconds) if locked_by_email else 1)
        log.warning("login_locked email=%s ip=%s", _mask(email), ip)
        raise TooManyRequests("Too many failed sign-in attempts. Try again later.",
                              headers={"Retry-After": str(retry)})

    user = users_repo.get_by_email(db, email)
    ok = verify_password(password, user.password_hash if user else None)  # constant-ish time either way
    if not (ok and user and user.is_active):
        rate_limit.login_failures.add(key, s.login_window_seconds)
        rate_limit.login_failures_by_email.add(email, s.login_window_seconds)
        log.info("login_failed email=%s ip=%s", _mask(email), ip)
        raise Unauthorized(INVALID)
    principal = users_repo.get_principal(db, user.id)
    if principal is None:                      # active user without a team membership
        raise Unauthorized(INVALID)
    rate_limit.login_failures.reset(key)
    rate_limit.login_failures_by_email.reset(email)
    if password_needs_rehash(user.password_hash):
        user.password_hash = hash_password(password)
    raw = _issue(db, user.id, uuid.uuid4())
    db.commit()
    access, ttl = create_access_token(user.id)
    log.info("login_ok user=%s", user.id)
    return principal, access, ttl, raw


def refresh(db: Session, raw: str | None) -> tuple[Principal, str, int, str]:
    if not raw:
        raise Unauthorized("Session expired")
    row = db.scalar(select(RefreshToken).where(RefreshToken.token_hash == hash_refresh_token(raw)))
    if row is None:
        raise Unauthorized("Session expired")
    now = _now()
    if row.revoked_at is not None:
        if now - row.revoked_at > REUSE_GRACE:
            # A rotated-out token is being replayed -> assume theft, kill the whole family.
            db.execute(update(RefreshToken).where(RefreshToken.family_id == row.family_id,
                                                  RefreshToken.revoked_at.is_(None)).values(revoked_at=now))
            db.commit()
            log.warning("refresh_reuse_detected user=%s", row.user_id)
            raise Unauthorized("Session expired")
        # Within the grace window this is almost certainly two tabs / a quick reload racing on the same
        # cookie. The winner already holds the new token, so: refuse, but tell the caller it is benign.
        raise Unauthorized("Refresh already in progress", code="REFRESH_RACE")
    if row.expires_at <= now:
        raise Unauthorized("Session expired")
    principal = users_repo.get_principal(db, row.user_id)
    if principal is None:
        raise Unauthorized("Session expired")
    row.revoked_at = now
    new_raw = _issue(db, row.user_id, row.family_id)
    db.commit()
    access, ttl = create_access_token(row.user_id)
    return principal, access, ttl, new_raw


def logout(db: Session, raw: str | None) -> None:
    if not raw:
        return
    row = db.scalar(select(RefreshToken).where(RefreshToken.token_hash == hash_refresh_token(raw)))
    if row:
        db.execute(update(RefreshToken).where(RefreshToken.family_id == row.family_id,
                                              RefreshToken.revoked_at.is_(None)).values(revoked_at=_now()))
        db.commit()


def principal_from_access_token(db: Session, token: str) -> Principal:
    try:
        user_id = decode_access_token(token)
    except TokenError:
        raise Unauthorized("Invalid or expired token", headers={"WWW-Authenticate": "Bearer"}) from None
    principal = users_repo.get_principal(db, user_id)   # fresh role/team on EVERY request
    if principal is None:
        raise Unauthorized("Invalid or expired token", headers={"WWW-Authenticate": "Bearer"})
    return principal
