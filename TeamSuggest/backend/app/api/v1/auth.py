from __future__ import annotations

from fastapi import APIRouter, Depends, Request, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, EmailStr, Field
from sqlalchemy.orm import Session

from app.api.deps import enforce_trusted_origin, require_authenticated_user
from app.core.client_ip import client_ip
from app.core.config import get_settings
from app.core.errors import AppError, error_body
from app.core.principal import Principal
from app.db.session import get_db
from app.schemas.common import (JoiningCodeOut, Me, PendingRegistrationOut, RegisterCredentials,
                                EmployeeJoin, TeamRef)
from app.services import auth as auth_service
from app.services import mappers

router = APIRouter(prefix="/auth", tags=["auth"])


class LoginIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
    user: Me


class LeadRegistrationOut(TokenOut):
    joining_code: JoiningCodeOut


def _set_cookie(resp: Response, raw: str) -> None:
    s = get_settings()
    resp.set_cookie(s.refresh_cookie_name, raw, max_age=s.refresh_token_days * 86400, httponly=True,
                    secure=s.cookie_secure_effective, samesite=s.cookie_samesite_effective,
                    path="/api/v1/auth")


def _clear_cookie(resp: Response) -> None:
    s = get_settings()
    resp.delete_cookie(s.refresh_cookie_name, path="/api/v1/auth", secure=s.cookie_secure_effective,
                       httponly=True, samesite=s.cookie_samesite_effective)


@router.post("/register/team-lead", response_model=LeadRegistrationOut)
def register_team_lead(body: RegisterCredentials, response: Response, db: Session = Depends(get_db)):
    principal, access, ttl, raw, joining_code = auth_service.register_team_lead(
        db, str(body.email), body.password, body.re_enter_password
    )
    _set_cookie(response, raw)
    team = TeamRef(id=principal.team_id, code=principal.team_code, name=principal.team_name,
                   description=principal.team_description)
    return LeadRegistrationOut(access_token=access, expires_in=ttl, user=mappers.me(principal),
                               joining_code=JoiningCodeOut(code=joining_code, team=team))


@router.post("/register/employee/pending", response_model=PendingRegistrationOut)
def start_employee_registration(body: RegisterCredentials, db: Session = Depends(get_db)):
    email = auth_service.start_employee_registration(
        db, str(body.email), body.password, body.re_enter_password
    )
    return PendingRegistrationOut(email=email)


@router.post("/register/employee", response_model=TokenOut)
def complete_employee_registration(body: EmployeeJoin, response: Response, db: Session = Depends(get_db)):
    principal, access, ttl, raw = auth_service.complete_employee_registration(
        db, str(body.email), body.joining_code
    )
    _set_cookie(response, raw)
    return TokenOut(access_token=access, expires_in=ttl, user=mappers.me(principal))


@router.post("/login", response_model=TokenOut)
def login(body: LoginIn, request: Request, response: Response, db: Session = Depends(get_db)):
    principal, access, ttl, raw = auth_service.login(db, body.email, body.password, client_ip(request))
    _set_cookie(response, raw)
    return TokenOut(access_token=access, expires_in=ttl, user=mappers.me(principal))


@router.post("/refresh", response_model=TokenOut, responses={401: {"description": "Session expired"}}, dependencies=[Depends(enforce_trusted_origin)])
def refresh(request: Request, response: Response, db: Session = Depends(get_db)):
    raw = request.cookies.get(get_settings().refresh_cookie_name)
    try:
        principal, access, ttl, new_raw = auth_service.refresh(db, raw)
    except AppError as exc:
        # Build the response ourselves: a cookie deleted on the injected `response` would be discarded.
        err = JSONResponse(error_body(exc.code, exc.message), status_code=exc.status_code)
        if exc.code != "REFRESH_RACE":      # the race winner's fresh cookie must survive
            _clear_cookie(err)
        return err
    _set_cookie(response, new_raw)
    return TokenOut(access_token=access, expires_in=ttl, user=mappers.me(principal))


@router.post("/logout", status_code=204, dependencies=[Depends(enforce_trusted_origin)])
def logout(request: Request, response: Response, db: Session = Depends(get_db)):
    auth_service.logout(db, request.cookies.get(get_settings().refresh_cookie_name))
    _clear_cookie(response)
    response.status_code = 204
    return response


@router.get("/me", response_model=Me)
def me(p: Principal = Depends(require_authenticated_user)):
    return mappers.me(p)
