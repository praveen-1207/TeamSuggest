from __future__ import annotations

from sqlalchemy.orm import Session

from app.core.errors import NotFound
from app.core.principal import Principal
from app.models import Suggestion
from app.repositories import projects as projects_repo
from app.repositories import suggestions as sug_repo
from app.repositories import users as users_repo
from app.schemas.common import Me, ProfileUpdate, ProjectStats, TeamRef
from app.schemas.views import (EmployeeDashboard, EmployeeProject, LeadDashboard, LeadKpis, LeadProject, MemberOut)
from app.services import mappers


def employee_projects(db: Session, p: Principal) -> list[EmployeeProject]:
    return [EmployeeProject(id=pr.id, code=pr.code, name=pr.name, category=pr.category,
                            description=pr.description, suggestion_count=c)
            for pr, c in projects_repo.employee_projects(db, p)]


def employee_dashboard(db: Session, p: Principal) -> EmployeeDashboard:
    projs = employee_projects(db, p)
    return EmployeeDashboard(
        me=mappers.me(p), assigned_projects=projs,
        suggestion_total=sug_repo.count_by_submitter(db, p.user_id),
        recent_suggestions=[mappers.summary(s) for s in
                            sug_repo.recent(db, Suggestion.submitted_by == p.user_id,
                                            Suggestion.team_id == p.team_id, limit=4)])


def lead_projects(db: Session, p: Principal) -> list[LeadProject]:
    stats = projects_repo.project_stats(db, p.team_id)
    members = projects_repo.project_members(db, p.team_id)
    out = []
    for pr in projects_repo.team_projects(db, p.team_id):
        st = stats.get(pr.id, ProjectStats())
        out.append(LeadProject(id=pr.id, code=pr.code, name=pr.name, category=pr.category,
                               description=pr.description, team_name=p.team_name,
                               member_names=members.get(pr.id, []), stats=st, needs_review=st.open > 0))
    return out


def lead_project(db: Session, p: Principal, project_id) -> LeadProject:
    pr = projects_repo.get_team_project(db, p.team_id, project_id)   # team-scoped lookup => IDOR-safe
    if pr is None:
        raise NotFound("Project not found")
    st = projects_repo.project_stats(db, p.team_id, pr.id).get(pr.id, ProjectStats())
    names = projects_repo.project_members(db, p.team_id).get(pr.id, [])
    return LeadProject(id=pr.id, code=pr.code, name=pr.name, category=pr.category, description=pr.description,
                       team_name=p.team_name, member_names=names, stats=st, needs_review=st.open > 0)


def lead_dashboard(db: Session, p: Principal) -> LeadDashboard:
    projects = lead_projects(db, p)
    tot = {k: sum(getattr(pr.stats, k) for pr in projects) for k in ("pending", "under_review", "approved", "rejected")}
    return LeadDashboard(
        me=mappers.me(p), team=TeamRef(id=p.team_id, code=p.team_code, name=p.team_name),
        kpis=LeadKpis(members=projects_repo.count_members(db, p.team_id), projects=len(projects), **tot),
        projects=projects,
        recent_suggestions=[mappers.summary(s) for s in sug_repo.recent(db, Suggestion.team_id == p.team_id, limit=5)])


def members(db: Session, p: Principal) -> list[MemberOut]:
    return [MemberOut(id=m["user"].id, full_name=m["user"].full_name, employee_code=m["user"].employee_code,
                      email=m["user"].email, job_title=m["user"].job_title,
                      assigned_projects=m["assigned_projects"], suggestions_submitted=m["suggestions_submitted"])
            for m in projects_repo.team_members(db, p.team_id)]


def update_profile(db: Session, p: Principal, data: ProfileUpdate) -> Me:
    user = users_repo.get_user(db, p.user_id)
    if "display_name" in data.model_fields_set and data.display_name:
        user.full_name = data.display_name
    if "profile_note" in data.model_fields_set:
        user.profile_note = data.profile_note or None
    try:
        db.commit()
    except Exception:
        db.rollback()
        raise
    return mappers.me(users_repo.get_principal(db, p.user_id))
