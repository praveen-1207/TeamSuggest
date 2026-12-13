from __future__ import annotations

import logging
import uuid

from sqlalchemy.orm import Session

from app.core.errors import Conflict, Forbidden, NotFound, Unprocessable
from app.core.principal import Principal
from app.models import Suggestion, SuggestionReview, SuggestionStatusHistory
from app.models.enums import CATEGORIES, DECISION_STATUSES, TRANSITIONS, SuggestionStatus
from app.repositories import projects as projects_repo
from app.repositories import suggestions as repo
from app.schemas.common import ListParams, Page, StatusChange, SuggestionCreate, SuggestionDetail, SuggestionSummary
from app.services import mappers

log = logging.getLogger("teamsuggest.suggestions")
MIN_REMARKS = 5


def _page(rows, total, params) -> Page[SuggestionSummary]:
    return Page(items=[mappers.summary(s) for s in rows], total=total, page=params.page,
                page_size=params.page_size)


# ------------------------------------------------------------------ employee
def verify_project_assignment(db: Session, p: Principal, project_id: uuid.UUID):
    """Authorisation gate: the project must be in the caller's team AND assigned to the caller.
    Same answer for 'does not exist' and 'not yours' so ids can't be probed."""
    project = projects_repo.get_assigned_project(db, p, project_id)
    if project is None:
        raise Forbidden("You are not assigned to this project", code="PROJECT_NOT_ASSIGNED")
    return project


def create_suggestion(db: Session, p: Principal, data: SuggestionCreate) -> SuggestionDetail:
    if data.category not in CATEGORIES:
        raise Unprocessable("Unknown category", details=[{"field": "category", "message": "Unknown category"}])
    project = verify_project_assignment(db, p, data.project_id)
    try:
        s = Suggestion(project_id=project.id, team_id=p.team_id, submitted_by=p.user_id,
                       category=data.category, title=data.title, description=data.description,
                       expected_improvement=data.expected_improvement, reason=data.reason,
                       status=SuggestionStatus.PENDING)
        db.add(s)
        db.flush()
        db.add(SuggestionStatusHistory(suggestion_id=s.id, from_status=None, to_status=SuggestionStatus.PENDING,
                                       changed_by=p.user_id))
        db.commit()
    except Exception:
        db.rollback()
        raise
    log.info("suggestion_created id=%s user=%s", s.id, p.user_id)
    return mappers.detail(repo.get_for_employee(db, p.user_id, p.team_id, s.id))


def list_employee(db: Session, p: Principal, params: ListParams) -> Page[SuggestionSummary]:
    rows, total = repo.list_for_employee(db, p.user_id, p.team_id, params)
    return _page(rows, total, params)


def get_employee(db: Session, p: Principal, suggestion_id: uuid.UUID) -> SuggestionDetail:
    s = repo.get_for_employee(db, p.user_id, p.team_id, suggestion_id)
    if s is None:                       # 404, not 403: don't reveal that someone else's record exists
        raise NotFound("Suggestion not found")
    return mappers.detail(s)


# ------------------------------------------------------------------ team lead
def list_team(db: Session, p: Principal, params: ListParams) -> Page[SuggestionSummary]:
    if params.project_id and not projects_repo.get_team_project(db, p.team_id, params.project_id):
        raise NotFound("Project not found")
    rows, total = repo.list_for_team(db, p.team_id, params)
    return _page(rows, total, params)


def get_team(db: Session, p: Principal, suggestion_id: uuid.UUID) -> SuggestionDetail:
    s = repo.get_for_team(db, p.team_id, suggestion_id)
    if s is None:
        raise NotFound("Suggestion not found")
    return mappers.detail(s)


def _record_history(db: Session, s: Suggestion, old: SuggestionStatus, new: SuggestionStatus,
                    actor: uuid.UUID, review_id: uuid.UUID) -> None:
    db.add(SuggestionStatusHistory(suggestion_id=s.id, from_status=old, to_status=new,
                                   changed_by=actor, review_id=review_id))


def review_suggestion(db: Session, p: Principal, suggestion_id: uuid.UUID, change: StatusChange) -> SuggestionDetail:
    """Atomic review: lock row -> validate transition -> insert review + update status + history -> commit.

    The row lock (SELECT ... FOR UPDATE) serialises concurrent reviewers, so two leads can never both
    'win' on the same suggestion: the second one re-reads the new status and gets a 409.
    """
    remarks = (change.remarks or "").strip() or None
    if change.status in DECISION_STATUSES and (remarks is None or len(remarks) < MIN_REMARKS):
        raise Unprocessable(f"Review remarks (at least {MIN_REMARKS} characters) are required to "
                            f"{change.status.value.lower()} a suggestion",
                            code="REMARKS_REQUIRED", details=[{"field": "remarks", "message": "required"}])
    try:
        s = repo.get_for_team_locked(db, p.team_id, suggestion_id)   # team boundary enforced in the query
        if s is None:
            raise NotFound("Suggestion not found")
        old = s.status
        if change.status not in TRANSITIONS[old]:
            raise Conflict(f"Cannot change status from {old.value} to {change.status.value}",
                           code="INVALID_TRANSITION", details={"from": old.value, "to": change.status.value})
        review = SuggestionReview(suggestion_id=s.id, reviewer_id=p.user_id, action=change.status, remarks=remarks)
        db.add(review)
        db.flush()
        s.status = change.status
        _record_history(db, s, old, change.status, p.user_id, review.id)
        db.commit()
    except Exception:
        db.rollback()
        raise
    log.info("suggestion_reviewed id=%s %s->%s by=%s", suggestion_id, old.value, change.status.value, p.user_id)
    return mappers.detail(repo.get_for_team(db, p.team_id, suggestion_id))
