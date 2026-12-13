from __future__ import annotations

import uuid
from collections import defaultdict

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.principal import Principal
from app.models import Project, ProjectAssignment, Suggestion, TeamMembership, User
from app.models.enums import Role, SuggestionStatus
from app.schemas.common import ProjectStats


def get_assigned_project(db: Session, p: Principal, project_id: uuid.UUID) -> Project | None:
    """Project only if it is in the caller's team AND assigned to the caller."""
    return db.scalar(
        select(Project)
        .join(ProjectAssignment, ProjectAssignment.project_id == Project.id)
        .where(Project.id == project_id, Project.team_id == p.team_id,
               ProjectAssignment.user_id == p.user_id))


def get_team_project(db: Session, team_id: uuid.UUID, project_id: uuid.UUID) -> Project | None:
    return db.scalar(select(Project).where(Project.id == project_id, Project.team_id == team_id))


def employee_projects(db: Session, p: Principal) -> list[tuple[Project, int]]:
    """Assigned projects + this employee's own suggestion count, in ONE query."""
    counts = (select(Suggestion.project_id, func.count().label("cnt"))
              .where(Suggestion.submitted_by == p.user_id)
              .group_by(Suggestion.project_id).subquery())
    rows = db.execute(
        select(Project, func.coalesce(counts.c.cnt, 0))
        .join(ProjectAssignment, ProjectAssignment.project_id == Project.id)
        .outerjoin(counts, counts.c.project_id == Project.id)
        .where(ProjectAssignment.user_id == p.user_id, Project.team_id == p.team_id)
        .order_by(Project.code)).all()
    return [(proj, int(c)) for proj, c in rows]


def team_projects(db: Session, team_id: uuid.UUID) -> list[Project]:
    return list(db.scalars(select(Project).where(Project.team_id == team_id).order_by(Project.code)))


def project_stats(db: Session, team_id: uuid.UUID,
                  project_id: uuid.UUID | None = None) -> dict[uuid.UUID, ProjectStats]:
    S = SuggestionStatus
    q = (select(Suggestion.project_id,
                func.count().label("total"),
                func.count().filter(Suggestion.status == S.PENDING).label("pending"),
                func.count().filter(Suggestion.status == S.UNDER_REVIEW).label("under_review"),
                func.count().filter(Suggestion.status == S.APPROVED).label("approved"),
                func.count().filter(Suggestion.status == S.REJECTED).label("rejected"))
         .where(Suggestion.team_id == team_id).group_by(Suggestion.project_id))
    if project_id:
        q = q.where(Suggestion.project_id == project_id)
    return {r.project_id: ProjectStats(total=r.total, pending=r.pending, under_review=r.under_review,
                                       approved=r.approved, rejected=r.rejected)
            for r in db.execute(q)}


def project_members(db: Session, team_id: uuid.UUID) -> dict[uuid.UUID, list[str]]:
    rows = db.execute(
        select(ProjectAssignment.project_id, User.full_name)
        .join(User, User.id == ProjectAssignment.user_id)
        .where(ProjectAssignment.team_id == team_id).order_by(User.full_name))
    out: dict[uuid.UUID, list[str]] = defaultdict(list)
    for pid, name in rows:
        out[pid].append(name)
    return out


def team_members(db: Session, team_id: uuid.UUID) -> list[dict]:
    """Employees of the team + assigned project names + suggestion counts (3 queries, no N+1)."""
    users = db.execute(
        select(User).join(TeamMembership, TeamMembership.user_id == User.id)
        .where(TeamMembership.team_id == team_id, TeamMembership.role == Role.EMPLOYEE,
               User.is_active.is_(True)).order_by(User.employee_code)).scalars().all()
    projects: dict[uuid.UUID, list[str]] = defaultdict(list)
    for uid, name in db.execute(
            select(ProjectAssignment.user_id, Project.name)
            .join(Project, Project.id == ProjectAssignment.project_id)
            .where(ProjectAssignment.team_id == team_id).order_by(Project.code)):
        projects[uid].append(name)
    counts = dict(db.execute(select(Suggestion.submitted_by, func.count())
                             .where(Suggestion.team_id == team_id).group_by(Suggestion.submitted_by)).all())
    return [dict(user=u, assigned_projects=projects.get(u.id, []), suggestions_submitted=int(counts.get(u.id, 0)))
            for u in users]


def count_members(db: Session, team_id: uuid.UUID) -> int:
    return db.scalar(select(func.count()).select_from(TeamMembership)
                     .join(User, User.id == TeamMembership.user_id)
                     .where(TeamMembership.team_id == team_id, TeamMembership.role == Role.EMPLOYEE,
                            User.is_active.is_(True))) or 0
