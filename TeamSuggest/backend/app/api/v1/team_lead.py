from __future__ import annotations

import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import require_team_lead
from app.core.principal import Principal
from app.db.session import get_db
from app.models.enums import SuggestionStatus
from app.schemas.common import (JoiningCodeSettingsOut, ListParams, Me, Page, ProfileUpdate,
                                StatusChange, SuggestionDetail, SuggestionSummary, TeamRef)
from app.schemas.views import LeadDashboard, LeadProject, MemberOut
from app.services import auth as svc_auth, mappers, suggestions as svc, views

router = APIRouter(prefix="/team-lead", tags=["team-lead"], dependencies=[Depends(require_team_lead)])


def _joining_code_response(code: str | None, row, team) -> JoiningCodeSettingsOut:
    return JoiningCodeSettingsOut(
        code=code,
        is_active=bool(row and row.is_active and row.revoked_at is None and
                       (row.expires_at is None or row.expires_at > datetime.now(timezone.utc))),
        created_at=row.created_at if row else None,
        expires_at=row.expires_at if row else None,
        team=TeamRef(id=team.id, code=team.code, name=team.name, description=team.description),
    )


@router.get("/joining-code", response_model=JoiningCodeSettingsOut)
def get_joining_code(p: Principal = Depends(require_team_lead), db: Session = Depends(get_db)):
    code, row, team = svc_auth.current_joining_code(db, p)
    return _joining_code_response(code, row, team)


@router.post("/joining-code", response_model=JoiningCodeSettingsOut)
def generate_joining_code(p: Principal = Depends(require_team_lead), db: Session = Depends(get_db)):
    code, row, team = svc_auth.generate_joining_code(db, p)
    return _joining_code_response(code, row, team)


@router.post("/joining-code/revoke", status_code=204)
def revoke_joining_code(p: Principal = Depends(require_team_lead), db: Session = Depends(get_db)):
    svc_auth.revoke_joining_code(db, p)


@router.get("/dashboard", response_model=LeadDashboard)
def dashboard(p: Principal = Depends(require_team_lead), db: Session = Depends(get_db)):
    return views.lead_dashboard(db, p)


@router.get("/members", response_model=list[MemberOut])
def members(p: Principal = Depends(require_team_lead), db: Session = Depends(get_db)):
    return views.members(db, p)


@router.get("/projects", response_model=list[LeadProject])
def projects(p: Principal = Depends(require_team_lead), db: Session = Depends(get_db)):
    return views.lead_projects(db, p)


@router.get("/projects/{project_id}", response_model=LeadProject)
def project(project_id: uuid.UUID, p: Principal = Depends(require_team_lead), db: Session = Depends(get_db)):
    return views.lead_project(db, p, project_id)


@router.get("/suggestions", response_model=Page[SuggestionSummary])
def list_suggestions(page: int = Query(1, ge=1, le=10_000), page_size: int = Query(20, ge=1, le=100),
                     q: str | None = Query(None, max_length=100), status_: SuggestionStatus | None = Query(None, alias="status"),
                     project_id: uuid.UUID | None = None,
                     p: Principal = Depends(require_team_lead), db: Session = Depends(get_db)):
    return svc.list_team(db, p, ListParams(page=page, page_size=page_size, q=q, status=status_, project_id=project_id))


@router.get("/suggestions/{suggestion_id}", response_model=SuggestionDetail)
def get_suggestion(suggestion_id: uuid.UUID, p: Principal = Depends(require_team_lead),
                   db: Session = Depends(get_db)):
    return svc.get_team(db, p, suggestion_id)


@router.patch("/suggestions/{suggestion_id}/status", response_model=SuggestionDetail)
def change_status(suggestion_id: uuid.UUID, body: StatusChange, p: Principal = Depends(require_team_lead),
                  db: Session = Depends(get_db)):
    return svc.review_suggestion(db, p, suggestion_id, body)


@router.get("/profile", response_model=Me)
def get_profile(p: Principal = Depends(require_team_lead)):
    return mappers.me(p)


@router.patch("/profile", response_model=Me)
def patch_profile(body: ProfileUpdate, p: Principal = Depends(require_team_lead), db: Session = Depends(get_db)):
    return views.update_profile(db, p, body)
