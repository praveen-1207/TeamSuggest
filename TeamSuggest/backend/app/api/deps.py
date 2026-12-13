"""Reusable authorisation dependencies. Identity and permissions are derived server-side only."""
from __future__ import annotations

import uuid
from urllib.parse import urlsplit

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import Forbidden, NotFound, Unauthorized
from app.core.principal import Principal
from app.db.session import get_db
from app.models.enums import Role
from app.services import auth as auth_service
from app.services.suggestions import verify_project_assignment as _verify_assignment

bearer = HTTPBearer(auto_error=False)


def require_authenticated_user(creds: HTTPAuthorizationCredentials | None = Depends(bearer),
                               db: Session = Depends(get_db)) -> Principal:
    if creds is None or creds.scheme.lower() != "bearer":
        raise Unauthorized("Not authenticated", headers={"WWW-Authenticate": "Bearer"})
    return auth_service.principal_from_access_token(db, creds.credentials)


def require_employee(p: Principal = Depends(require_authenticated_user)) -> Principal:
    if p.role != Role.EMPLOYEE:
        raise Forbidden("Employee access required")
    return p


def require_team_lead(p: Principal = Depends(require_authenticated_user)) -> Principal:
    if p.role != Role.TEAM_LEAD:
        raise Forbidden("Team Lead access required")
    return p


def verify_team_access(p: Principal, team_id: uuid.UUID) -> None:
    """For any route that carries an explicit team id. Answers 404 so other teams' ids can't be probed."""
    if p.team_id != team_id:
        raise NotFound("Not found")


def verify_project_assignment(db: Session, p: Principal, project_id: uuid.UUID):
    return _verify_assignment(db, p, project_id)


def enforce_trusted_origin(request: Request) -> None:
    """CSRF defence for the cookie-authenticated endpoints (refresh/logout): a browser always sends
    Origin on cross-site POSTs, so reject origins that are not on the allow-list."""
    origin = request.headers.get("origin")
    if not origin:
        # Some legitimate clients omit Origin but send Referer. Reduce it to an origin; never
        # accept a missing origin signal in production for cookie-authenticated mutations.
        referer = request.headers.get("referer")
        if referer:
            parsed = urlsplit(referer)
            origin = f"{parsed.scheme}://{parsed.netloc}" if parsed.scheme and parsed.netloc else None
    allowed = get_settings().cors_origins
    if not origin:
        if get_settings().is_production:
            raise Forbidden("Origin required")
        return
    if origin.rstrip("/") not in allowed:
        raise Forbidden("Untrusted origin")
