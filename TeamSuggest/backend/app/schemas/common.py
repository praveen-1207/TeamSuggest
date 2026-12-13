from __future__ import annotations

import uuid
from datetime import datetime
from typing import Annotated, Generic, TypeVar

from pydantic import BaseModel, ConfigDict, EmailStr, Field, StringConstraints

from app.models.enums import Role, SuggestionStatus

T = TypeVar("T")


class ApiModel(BaseModel):
    model_config = ConfigDict(from_attributes=True, extra="forbid", str_strip_whitespace=True)


class Page(BaseModel, Generic[T]):
    items: list[T]
    total: int
    page: int
    page_size: int


class TeamRef(ApiModel):
    id: uuid.UUID
    code: str
    name: str
    description: str | None = None


class ProjectRef(ApiModel):
    id: uuid.UUID
    code: str
    name: str


class PersonRef(ApiModel):
    id: uuid.UUID
    full_name: str
    employee_code: str


class Me(ApiModel):
    id: uuid.UUID
    email: str
    full_name: str
    employee_code: str
    job_title: str | None
    profile_note: str | None
    role: Role
    team: TeamRef


class ProfileUpdate(ApiModel):
    """Only these fields are user-editable. Email/team/role/codes are intentionally absent (extra=forbid)."""
    display_name: Annotated[str, StringConstraints(min_length=2, max_length=100)] | None = None
    profile_note: Annotated[str, StringConstraints(max_length=200)] | None = None


class ReviewOut(ApiModel):
    id: uuid.UUID
    action: SuggestionStatus
    remarks: str | None
    reviewer: PersonRef
    created_at: datetime


class HistoryOut(ApiModel):
    from_status: SuggestionStatus | None
    to_status: SuggestionStatus
    changed_by: PersonRef
    created_at: datetime


class SuggestionSummary(ApiModel):
    id: uuid.UUID
    ref: str
    title: str
    category: str
    status: SuggestionStatus
    project: ProjectRef
    submitted_by: PersonRef
    created_at: datetime
    updated_at: datetime


class SuggestionDetail(SuggestionSummary):
    description: str
    expected_improvement: str
    reason: str
    reviews: list[ReviewOut]
    history: list[HistoryOut]


class ProjectStats(ApiModel):
    total: int = 0
    pending: int = 0
    under_review: int = 0
    approved: int = 0
    rejected: int = 0

    @property
    def open(self) -> int:
        return self.pending + self.under_review


class SuggestionCreate(ApiModel):
    project_id: uuid.UUID
    category: str
    title: Annotated[str, StringConstraints(min_length=5, max_length=120)]
    description: Annotated[str, StringConstraints(min_length=15, max_length=500)]
    expected_improvement: Annotated[str, StringConstraints(min_length=10, max_length=250)]
    reason: Annotated[str, StringConstraints(min_length=10, max_length=250)]


class StatusChange(ApiModel):
    status: SuggestionStatus
    remarks: Annotated[str, StringConstraints(max_length=1000)] | None = None


class ListParams(ApiModel):
    page: int = Field(1, ge=1, le=10_000)
    page_size: int = Field(20, ge=1, le=100)
    q: Annotated[str, StringConstraints(max_length=100)] | None = None
    status: SuggestionStatus | None = None
    project_id: uuid.UUID | None = None


class RegisterCredentials(ApiModel):
    email: EmailStr
    password: str = Field(min_length=12, max_length=128)
    re_enter_password: str = Field(min_length=12, max_length=128)


class EmployeeJoin(ApiModel):
    email: EmailStr
    joining_code: Annotated[str, StringConstraints(min_length=8, max_length=64)]


class JoiningCodeOut(ApiModel):
    code: str
    team: TeamRef


class JoiningCodeSettingsOut(ApiModel):
    code: str | None
    is_active: bool
    created_at: datetime | None
    expires_at: datetime | None
    team: TeamRef


class PendingRegistrationOut(ApiModel):
    email: str
