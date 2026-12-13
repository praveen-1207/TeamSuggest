from __future__ import annotations

import logging
import hashlib
import secrets
import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core import rate_limit
from app.core.config import get_settings
from app.core.errors import Conflict, TooManyRequests, Unauthorized, Unprocessable
from app.core.principal import Principal
from app.core.security import (TokenError, create_access_token, decode_access_token, hash_refresh_token,
                               decrypt_joining_code, encrypt_joining_code, new_refresh_token,
                               password_needs_rehash, hash_password, verify_password)
from app.models import (PendingEmployeeRegistration, RefreshToken, Team, TeamJoiningCode,
                        TeamMembership, User)
from app.models.enums import Role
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


def _code_hash(code: str) -> str:
    return hashlib.sha256(code.strip().upper().encode("utf-8")).hexdigest()


def _random_code() -> str:
    return "TS-" + secrets.token_urlsafe(12).replace("-", "").replace("_", "").upper()


def _create_joining_code(db: Session, team_id: uuid.UUID) -> tuple[str, TeamJoiningCode]:
    raw_code = _random_code()
    invite = TeamJoiningCode(team_id=team_id, code_hash=_code_hash(raw_code),
                             code_ciphertext=encrypt_joining_code(raw_code),
                             expires_at=None, is_active=True)
    db.add(invite)
    return raw_code, invite


def _unique_team_code(db: Session) -> str:
    for _ in range(20):
        code = "TEAM-" + secrets.token_hex(4).upper()
        if db.scalar(select(Team.id).where(Team.code == code)) is None:
            return code
    raise Unprocessable("Unable to create a unique team code")


def _unique_employee_code(db: Session, role: Role) -> str:
    prefix = "LEAD-" if role == Role.TEAM_LEAD else "EMP-"
    for _ in range(20):
        code = prefix + secrets.token_hex(3).upper()
        if db.scalar(select(User.employee_code).where(User.employee_code == code)) is None:
            return code
    raise Unprocessable("Unable to create a unique account code")


def _team_name(email: str) -> str:
    local = email.split("@", 1)[0].replace(".", " ").replace("_", " ").replace("-", " ").strip()
    words = " ".join(w.capitalize() for w in local.split())
    return f"{words or 'New'} Team"


def register_team_lead(db: Session, email: str, password: str, re_enter_password: str) -> tuple[Principal, str, int, str, str]:
    email = email.strip().lower()
    if password != re_enter_password:
        raise Unprocessable("Passwords do not match")
    if users_repo.get_by_email(db, email):
        raise Conflict("An account with this email already exists")

    try:
        user = User(email=email, employee_code=_unique_employee_code(db, Role.TEAM_LEAD),
                    full_name=_team_name(email).replace(" Team", ""),
                    password_hash=hash_password(password), is_active=True)
        db.add(user)
        db.flush()

        team_name = _team_name(email)
        base_name = team_name
        suffix = 2
        while db.scalar(select(Team.id).where(Team.name == team_name)) is not None:
            team_name = f"{base_name} {suffix}"
            suffix += 1
        team = Team(code=_unique_team_code(db), name=team_name, description=None, lead_user_id=user.id)
        db.add(team)
        db.flush()
        db.add(TeamMembership(user_id=user.id, team_id=team.id, role=Role.TEAM_LEAD))

        raw_code, _ = _create_joining_code(db, team.id)
        principal = users_repo._to_principal(user, Role.TEAM_LEAD, team)
        raw_refresh = _issue(db, user.id, uuid.uuid4())
        db.commit()
    except Exception:
        db.rollback()
        raise
    access, ttl = create_access_token(user.id)
    return principal, access, ttl, raw_refresh, raw_code


def start_employee_registration(db: Session, email: str, password: str, re_enter_password: str) -> str:
    email = email.strip().lower()
    if password != re_enter_password:
        raise Unprocessable("Passwords do not match")
    if users_repo.get_by_email(db, email):
        raise Conflict("An account with this email already exists")

    existing = db.scalar(select(PendingEmployeeRegistration).where(PendingEmployeeRegistration.email == email))
    now = _now()
    if existing:
        if existing.expires_at > now:
            raise Conflict("A registration for this email is already pending")
        db.delete(existing)
    pending = PendingEmployeeRegistration(email=email, password_hash=hash_password(password),
                                          expires_at=now + timedelta(minutes=30))
    db.add(pending)
    db.commit()
    return email


def complete_employee_registration(db: Session, email: str, joining_code: str) -> tuple[Principal, str, int, str]:
    email = email.strip().lower()
    pending = db.scalar(select(PendingEmployeeRegistration).where(PendingEmployeeRegistration.email == email))
    if pending is None or pending.expires_at <= _now():
        if pending is not None:
            db.delete(pending)
            db.commit()
        raise Unprocessable("Registration has expired. Start again.")
    if users_repo.get_by_email(db, email):
        db.delete(pending)
        db.commit()
        raise Conflict("An account with this email already exists")

    digest = _code_hash(joining_code)
    invite = db.scalar(select(TeamJoiningCode).where(
        TeamJoiningCode.code_hash == digest,
        TeamJoiningCode.is_active.is_(True),
    ).with_for_update())
    if invite is None or (invite.expires_at is not None and invite.expires_at <= _now()) or invite.revoked_at is not None:
        raise Unprocessable("Invalid or revoked team joining code")

    team = db.get(Team, invite.team_id)
    if team is None:
        raise Unprocessable("Invalid team joining code")

    try:
        user = User(email=email, employee_code=_unique_employee_code(db, Role.EMPLOYEE),
                    full_name=_team_name(email).replace(" Team", ""),
                    password_hash=pending.password_hash, is_active=True)
        db.add(user)
        db.flush()
        db.add(TeamMembership(user_id=user.id, team_id=team.id, role=Role.EMPLOYEE))
        db.delete(pending)
        principal = users_repo._to_principal(user, Role.EMPLOYEE, team)
        raw_refresh = _issue(db, user.id, uuid.uuid4())
        db.commit()
    except Exception:
        db.rollback()
        raise
    access, ttl = create_access_token(user.id)
    return principal, access, ttl, raw_refresh


def generate_joining_code(db: Session, p: Principal) -> tuple[str, TeamJoiningCode, Team]:
    team = db.scalar(select(Team).where(Team.id == p.team_id).with_for_update())
    if team is None or team.lead_user_id != p.user_id:
        raise Unauthorized("Team ownership could not be verified")
    try:
        db.execute(update(TeamJoiningCode).where(
            TeamJoiningCode.team_id == p.team_id,
            TeamJoiningCode.is_active.is_(True),
        ).values(is_active=False, revoked_at=_now()))
        raw_code, invite = _create_joining_code(db, team.id)
        db.commit()
    except Exception:
        db.rollback()
        raise
    return raw_code, invite, team


def current_joining_code(db: Session, p: Principal) -> tuple[str | None, TeamJoiningCode | None, Team]:
    team = db.scalar(select(Team).where(Team.id == p.team_id).with_for_update())
    if team is None or team.lead_user_id != p.user_id:
        raise Unauthorized("Team ownership could not be verified")
    row = db.scalar(select(TeamJoiningCode).where(
        TeamJoiningCode.team_id == p.team_id,
    ).order_by(TeamJoiningCode.created_at.desc(), TeamJoiningCode.id.desc()))
    if row is None:
        try:
            code, row = _create_joining_code(db, team.id)
            db.commit()
        except Exception:
            db.rollback()
            raise
        return code, row, team
    valid_now = row.is_active and row.revoked_at is None and (
        row.expires_at is None or row.expires_at > _now()
    )
    code = decrypt_joining_code(row.code_ciphertext) if valid_now and row.code_ciphertext else None
    return code, row, team


def revoke_joining_code(db: Session, p: Principal) -> None:
    team = db.scalar(select(Team).where(Team.id == p.team_id).with_for_update())
    if team is None or team.lead_user_id != p.user_id:
        raise Unauthorized("Team ownership could not be verified")
    try:
        db.execute(update(TeamJoiningCode).where(
            TeamJoiningCode.team_id == p.team_id,
            TeamJoiningCode.is_active.is_(True),
        ).values(is_active=False, revoked_at=_now()))
        db.commit()
    except Exception:
        db.rollback()
        raise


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
