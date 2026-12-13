from __future__ import annotations

from app.core.principal import Principal
from app.models import Suggestion, User
from app.schemas.common import (HistoryOut, Me, PersonRef, ProjectRef, ReviewOut, SuggestionDetail,
                                SuggestionSummary, TeamRef)


def person(u: User) -> PersonRef:
    return PersonRef(id=u.id, full_name=u.full_name, employee_code=u.employee_code)


def summary(s: Suggestion) -> SuggestionSummary:
    return SuggestionSummary(
        id=s.id, ref=s.ref, title=s.title, category=s.category, status=s.status,
        project=ProjectRef(id=s.project.id, code=s.project.code, name=s.project.name),
        submitted_by=person(s.submitter), created_at=s.created_at, updated_at=s.updated_at)


def detail(s: Suggestion) -> SuggestionDetail:
    base = summary(s).model_dump()
    return SuggestionDetail(
        **base, description=s.description, expected_improvement=s.expected_improvement, reason=s.reason,
        reviews=[ReviewOut(id=r.id, action=r.action, remarks=r.remarks, reviewer=person(r.reviewer),
                           created_at=r.created_at) for r in s.reviews],
        history=[HistoryOut(from_status=h.from_status, to_status=h.to_status, changed_by=person(h.actor),
                            created_at=h.created_at) for h in s.history])


def me(p: Principal) -> Me:
    return Me(id=p.user_id, email=p.email, full_name=p.full_name, employee_code=p.employee_code,
              job_title=p.job_title, profile_note=p.profile_note, role=p.role,
              team=TeamRef(id=p.team_id, code=p.team_code, name=p.team_name,
                                       description=p.team_description))
