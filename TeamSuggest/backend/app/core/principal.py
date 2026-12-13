from __future__ import annotations

import uuid
from dataclasses import dataclass

from app.models.enums import Role


@dataclass(frozen=True, slots=True)
class Principal:
    """The authenticated caller. Built ONLY from server-side data (validated JWT -> DB row),
    never from anything the client sends (ids, roles, team ids)."""
    user_id: uuid.UUID
    email: str
    full_name: str
    employee_code: str
    job_title: str | None
    profile_note: str | None
    role: Role
    team_id: uuid.UUID
    team_code: str
    team_name: str
    team_description: str | None = None
