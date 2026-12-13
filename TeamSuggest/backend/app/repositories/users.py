from __future__ import annotations

import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.principal import Principal
from app.models import Team, TeamMembership, User


def _principal_query():
    return (select(User, TeamMembership.role, Team)
            .join(TeamMembership, TeamMembership.user_id == User.id)
            .join(Team, Team.id == TeamMembership.team_id))


def _to_principal(user: User, role, team: Team) -> Principal:
    return Principal(user_id=user.id, email=user.email, full_name=user.full_name,
                     employee_code=user.employee_code, job_title=user.job_title,
                     profile_note=user.profile_note, role=role, team_id=team.id,
                     team_code=team.code, team_name=team.name,
                     team_description=team.description)


def get_principal(db: Session, user_id: uuid.UUID) -> Principal | None:
    row = db.execute(_principal_query().where(User.id == user_id, User.is_active.is_(True))).first()
    return _to_principal(*row) if row else None


def get_by_email(db: Session, email: str) -> User | None:
    return db.scalar(select(User).where(User.email == email.lower()))


def get_user(db: Session, user_id: uuid.UUID) -> User | None:
    return db.get(User, user_id)
