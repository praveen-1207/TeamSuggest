from __future__ import annotations

import uuid

from sqlalchemy import String, func, or_, select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.models import Suggestion, SuggestionReview, SuggestionStatusHistory
from app.schemas.common import ListParams

_SUMMARY_LOAD = (joinedload(Suggestion.project), joinedload(Suggestion.submitter))
_DETAIL_LOAD = (*_SUMMARY_LOAD,
                selectinload(Suggestion.reviews).joinedload(SuggestionReview.reviewer),
                selectinload(Suggestion.history).joinedload(SuggestionStatusHistory.actor))


def _like(q: str) -> str:
    return "%" + q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"


def _conditions(params: ListParams) -> list:
    conds = []
    if params.status:
        conds.append(Suggestion.status == params.status)
    if params.project_id:
        conds.append(Suggestion.project_id == params.project_id)
    if params.q:
        pat = _like(params.q.strip())
        conds.append(or_(Suggestion.title.ilike(pat, escape="\\"),
                         func.concat("SUG-", Suggestion.ref_no.cast(String)).ilike(pat, escape="\\")))
    return conds


def _paged(db: Session, scope: list, params: ListParams) -> tuple[list[Suggestion], int]:
    conds = [*scope, *_conditions(params)]
    total = db.scalar(select(func.count()).select_from(Suggestion).where(*conds)) or 0
    rows = db.scalars(
        select(Suggestion).options(*_SUMMARY_LOAD).where(*conds)
        .order_by(Suggestion.created_at.desc(), Suggestion.ref_no.desc())
        .limit(params.page_size).offset((params.page - 1) * params.page_size)).unique().all()
    return list(rows), total


def list_for_employee(db, user_id: uuid.UUID, team_id: uuid.UUID, params: ListParams):
    return _paged(db, [Suggestion.submitted_by == user_id, Suggestion.team_id == team_id], params)


def list_for_team(db, team_id: uuid.UUID, params: ListParams):
    return _paged(db, [Suggestion.team_id == team_id], params)


def _one(db: Session, *conds, for_update: bool = False, detail: bool = True) -> Suggestion | None:
    stmt = select(Suggestion).where(*conds)
    if for_update:
        # Lock ONLY the suggestion row (no eager joins; FOR UPDATE can't apply to outer joins).
        stmt = stmt.with_for_update()
    else:
        stmt = stmt.options(*(_DETAIL_LOAD if detail else _SUMMARY_LOAD))
    return db.scalars(stmt).unique().one_or_none()


def get_for_employee(db, user_id, team_id, suggestion_id) -> Suggestion | None:
    return _one(db, Suggestion.id == suggestion_id, Suggestion.submitted_by == user_id,
                Suggestion.team_id == team_id)


def get_for_team(db, team_id, suggestion_id) -> Suggestion | None:
    return _one(db, Suggestion.id == suggestion_id, Suggestion.team_id == team_id)


def get_for_team_locked(db, team_id, suggestion_id) -> Suggestion | None:
    return _one(db, Suggestion.id == suggestion_id, Suggestion.team_id == team_id, for_update=True)


def recent(db: Session, *scope, limit: int) -> list[Suggestion]:
    return list(db.scalars(select(Suggestion).options(*_SUMMARY_LOAD).where(*scope)
                           .order_by(Suggestion.created_at.desc(), Suggestion.ref_no.desc())
                           .limit(limit)).unique())


def count_by_submitter(db: Session, user_id: uuid.UUID) -> int:
    return db.scalar(select(func.count()).select_from(Suggestion).where(Suggestion.submitted_by == user_id)) or 0
