from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.api.deps import require_employee
from app.core.principal import Principal
from app.db.session import get_db
from app.models.enums import SuggestionStatus
from app.schemas.common import (ListParams, Me, Page, ProfileUpdate, SuggestionCreate, SuggestionDetail,
                                SuggestionSummary)
from app.schemas.views import EmployeeDashboard, EmployeeProject
from app.services import mappers, suggestions as svc, views

router = APIRouter(prefix="/employee", tags=["employee"], dependencies=[Depends(require_employee)])


@router.get("/dashboard", response_model=EmployeeDashboard)
def dashboard(p: Principal = Depends(require_employee), db: Session = Depends(get_db)):
    return views.employee_dashboard(db, p)


@router.get("/projects", response_model=list[EmployeeProject])
def projects(p: Principal = Depends(require_employee), db: Session = Depends(get_db)):
    return views.employee_projects(db, p)


@router.get("/suggestions", response_model=Page[SuggestionSummary])
def list_suggestions(page: int = Query(1, ge=1, le=10_000), page_size: int = Query(20, ge=1, le=100),
                     q: str | None = Query(None, max_length=100), status_: SuggestionStatus | None = Query(None, alias="status"),
                     project_id: uuid.UUID | None = None,
                     p: Principal = Depends(require_employee), db: Session = Depends(get_db)):
    params = ListParams(page=page, page_size=page_size, q=q, status=status_, project_id=project_id)
    return svc.list_employee(db, p, params)


@router.post("/suggestions", response_model=SuggestionDetail, status_code=status.HTTP_201_CREATED)
def create_suggestion(body: SuggestionCreate, p: Principal = Depends(require_employee),
                      db: Session = Depends(get_db)):
    return svc.create_suggestion(db, p, body)


@router.get("/suggestions/{suggestion_id}", response_model=SuggestionDetail)
def get_suggestion(suggestion_id: uuid.UUID, p: Principal = Depends(require_employee),
                   db: Session = Depends(get_db)):
    return svc.get_employee(db, p, suggestion_id)


@router.get("/profile", response_model=Me)
def get_profile(p: Principal = Depends(require_employee)):
    return mappers.me(p)


@router.patch("/profile", response_model=Me)
def patch_profile(body: ProfileUpdate, p: Principal = Depends(require_employee), db: Session = Depends(get_db)):
    return views.update_profile(db, p, body)
