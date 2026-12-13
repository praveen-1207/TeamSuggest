from __future__ import annotations

import uuid

from app.schemas.common import ApiModel, Me, ProjectStats, SuggestionSummary, TeamRef


class EmployeeProject(ApiModel):
    id: uuid.UUID
    code: str
    name: str
    category: str | None
    description: str | None
    suggestion_count: int          # this employee's own suggestions on the project


class EmployeeDashboard(ApiModel):
    me: Me
    assigned_projects: list[EmployeeProject]
    suggestion_total: int
    recent_suggestions: list[SuggestionSummary]


class MemberOut(ApiModel):
    id: uuid.UUID
    full_name: str
    employee_code: str
    email: str
    job_title: str | None
    assigned_projects: list[str]
    suggestions_submitted: int


class LeadProject(ApiModel):
    id: uuid.UUID
    code: str
    name: str
    category: str | None
    description: str | None
    team_name: str
    member_names: list[str]
    stats: ProjectStats
    needs_review: bool


class LeadKpis(ApiModel):
    members: int
    projects: int
    pending: int
    under_review: int
    approved: int
    rejected: int


class LeadDashboard(ApiModel):
    me: Me
    team: TeamRef
    kpis: LeadKpis
    projects: list[LeadProject]
    recent_suggestions: list[SuggestionSummary]


class MetaOut(ApiModel):
    categories: list[str]
    statuses: list[str]
