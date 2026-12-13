"""Demo data for InnovateTech (local development only).

    python -m app.db.seed                # idempotent: creates what is missing
    python -m app.db.seed --reset        # wipes all app tables first (refused in production)

Passwords come from SEED_EMPLOYEE_PASSWORD / SEED_LEAD_PASSWORD. Outside production they default to the
documented local-dev values shown on the login screen (demo1234 / lead1234). In production the script
refuses to run unless --allow-production is given AND both variables are set (>= 12 chars).
"""
from __future__ import annotations

import argparse
import os
import sys
from datetime import datetime, timedelta, timezone

from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import hash_password
from app.db.test_safety import is_loopback_database
from app.models import (Project, ProjectAssignment, Suggestion, SuggestionReview, SuggestionStatusHistory, Team,
                        TeamMembership, User)
from app.models.enums import Role, SuggestionStatus as S

DEFAULT_EMPLOYEE_PW, DEFAULT_LEAD_PW = "demo1234", "lead1234"

TEAMS = [("TEAM-FE", "Frontend Team", "Customer-facing web applications, real-time messaging interfaces and client portal experiences."),
         ("TEAM-BE", "Backend Team", "Core services, APIs and payment infrastructure."),
         ("TEAM-DA", "Data Team", "Analytics, warehousing and reporting."),
         ("TEAM-DO", "DevOps Team", "CI/CD, infrastructure and reliability.")]

# (team code, email, employee_code, name, title, role, profile_note)
USERS = [
    ("TEAM-FE", "lead@teamsuggest.demo", "LEAD-012", "Elena Rostova", "Team Lead", Role.TEAM_LEAD,
     "Daily triage at 10:00 PST; Sprint 14 freeze Friday"),
    ("TEAM-FE", "employee@teamsuggest.demo", "EMP-204", "Maya Lin", "Frontend Engineer", Role.EMPLOYEE,
     "Checkout accessibility & local-first state"),
    ("TEAM-FE", "jordan.vance@teamsuggest.demo", "EMP-209", "Jordan Vance", "Frontend Engineer", Role.EMPLOYEE, None),
    ("TEAM-FE", "samira.patel@teamsuggest.demo", "EMP-214", "Samira Patel", "Frontend Engineer", Role.EMPLOYEE, None),
    ("TEAM-FE", "priya.nair@teamsuggest.demo", "EMP-221", "Priya Nair", "Frontend Engineer", Role.EMPLOYEE, None),
    ("TEAM-BE", "lead.backend@teamsuggest.demo", "LEAD-021", "Rahul Mehta", "Team Lead", Role.TEAM_LEAD, None),
    ("TEAM-BE", "ana.costa@teamsuggest.demo", "EMP-301", "Ana Costa", "Backend Engineer", Role.EMPLOYEE, None),
    ("TEAM-DA", "lead.data@teamsuggest.demo", "LEAD-031", "Chen Wei", "Team Lead", Role.TEAM_LEAD, None),
    ("TEAM-DA", "omar.haddad@teamsuggest.demo", "EMP-401", "Omar Haddad", "Data Engineer", Role.EMPLOYEE, None),
    ("TEAM-DO", "lead.devops@teamsuggest.demo", "LEAD-041", "Sofia Marin", "Team Lead", Role.TEAM_LEAD, None),
    ("TEAM-DO", "tomas.ruiz@teamsuggest.demo", "EMP-501", "Tomás Ruiz", "DevOps Engineer", Role.EMPLOYEE, None),
]

# (team, code, name, category, description)
PROJECTS = [
    ("TEAM-FE", "PRJ-01", "E-Commerce Application", "Web Commerce", "Customer storefront checkout, catalog filtering, and order confirmation flows."),
    ("TEAM-FE", "PRJ-02", "Customer Dashboard", "Client Portal", "Self-service billing history, invoice exports, and account telemetry."),
    ("TEAM-FE", "PRJ-03", "Chat Platform", "Real-Time Messaging", "Real-time team messaging channels, thread replies, and unread state sync."),
    ("TEAM-BE", "PRJ-11", "Payments API", "Core Services", "Payment authorisation, refunds and ledger APIs."),
    ("TEAM-DA", "PRJ-21", "Analytics Warehouse", "Data Platform", "Event ingestion and reporting marts."),
    ("TEAM-DO", "PRJ-31", "CI/CD Pipeline", "Infrastructure", "Build, test and release automation."),
]

# project assignments by employee email  (matches the Team Overview screen)
ASSIGN = {
    "employee@teamsuggest.demo": ["PRJ-01", "PRJ-03"],
    "jordan.vance@teamsuggest.demo": ["PRJ-01", "PRJ-02"],
    "samira.patel@teamsuggest.demo": ["PRJ-02", "PRJ-03"],
    "priya.nair@teamsuggest.demo": ["PRJ-01"],
    "ana.costa@teamsuggest.demo": ["PRJ-11"],
    "omar.haddad@teamsuggest.demo": ["PRJ-21"],
    "tomas.ruiz@teamsuggest.demo": ["PRJ-31"],
}

D = lambda s: datetime.fromisoformat(s).replace(tzinfo=timezone.utc)  # noqa: E731
# ref_no, author, project, category, title, description, improvement, reason, status, created, remarks
SUGGESTIONS = [
    (101, "employee@teamsuggest.demo", "PRJ-03", "Layout", "Auto-collapse sidebar on 1024px viewports",
     "Collapse channel rail automatically below 1100px width.", "Gives message thread more horizontal room.",
     "Laptop users felt cramped on split screens.", S.REJECTED, D("2026-11-28T09:30"),
     "Keep rail pinned at 1024px; collapse only below 768px."),
    (102, "employee@teamsuggest.demo", "PRJ-01", "UI Polish", "Skeleton state for order history table",
     "Replace full-page spinner with 4-row rule-aligned skeleton cells during fetch.",
     "Prevents layout shift on slow 3G connections.", "CLS metric spiked to 0.24 on account page.",
     S.APPROVED, D("2026-12-03T11:15"), "Approved for Sprint 14. Aligns with chalk table spec."),
    (103, "employee@teamsuggest.demo", "PRJ-03", "Performance", "Persist draft message per channel locally",
     "Store unsent composer text keyed by channel ID so switching rooms never drops drafts.",
     "Eliminates lost long-form replies during channel switching.", "Reported twice in internal dogfooding.",
     S.UNDER_REVIEW, D("2026-12-06T14:00"), "Checking IndexedDB quota impact with Samira."),
    (104, "employee@teamsuggest.demo", "PRJ-01", "UX / Accessibility", "Keyboard shortcut for cart quantity",
     "Allow +/- keys when focusing cart line items to adjust quantity without mouse clicks.",
     "Reduces checkout friction for keyboard-only shoppers.", "Accessibility audit flagged stepper buttons.",
     S.PENDING, D("2026-12-08T10:00"), None),
    (105, "jordan.vance@teamsuggest.demo", "PRJ-02", "Data Export", "Export CSV audit log from billing tab",
     "Add CSV export for invoice rows in the billing tab of the dashboard.", "Saves manual copy-paste for finance.",
     "Top client request.", S.PENDING, D("2026-12-09T16:20"), None),
    (106, "samira.patel@teamsuggest.demo", "PRJ-03", "Reliability", "Reduce WebSocket reconnect backoff cap",
     "Cap exponential backoff at 8 seconds with jitter.", "Faster recovery after brief Wi-Fi drops.",
     "Users waited 30s+ on reconnect.", S.APPROVED, D("2026-12-07T08:45"), "Approved. Cap at 8s with jitter."),
]


def seed_demo(db: Session, employee_hash: str, lead_hash: str) -> None:
    """Create any missing demo rows (idempotent). Caller commits."""
    teams = {c: db.scalar(select(Team).where(Team.code == c)) for c, *_ in TEAMS}
    for code, name, desc in TEAMS:
        if teams[code] is None:
            teams[code] = Team(code=code, name=name, description=desc)
            db.add(teams[code])
    db.flush()

    users: dict[str, User] = {}
    for team, email, code, name, title, role, note in USERS:
        u = db.scalar(select(User).where(User.email == email))
        if u is None:
            u = User(email=email, employee_code=code, full_name=name, job_title=title, profile_note=note,
                     password_hash=lead_hash if role == Role.TEAM_LEAD else employee_hash)
            db.add(u)
            db.flush()
            db.add(TeamMembership(user_id=u.id, team_id=teams[team].id, role=role))
        users[email] = u
    db.flush()

    projects: dict[str, Project] = {}
    for team, code, name, cat, desc in PROJECTS:
        p = db.scalar(select(Project).where(Project.team_id == teams[team].id, Project.code == code))
        if p is None:
            p = Project(team_id=teams[team].id, code=code, name=name, category=cat, description=desc)
            db.add(p)
            db.flush()
        projects[code] = p

    team_of = {email: team for team, email, *_ in USERS}
    for email, codes in ASSIGN.items():
        for c in codes:
            exists = db.get(ProjectAssignment, (projects[c].id, users[email].id))
            if not exists:
                db.add(ProjectAssignment(project_id=projects[c].id, user_id=users[email].id,
                                         team_id=teams[team_of[email]].id))
    db.flush()

    lead = users["lead@teamsuggest.demo"]
    for ref, email, prj, cat, title, desc, imp, reason, status, created, remarks in SUGGESTIONS:
        if db.scalar(select(Suggestion.id).where(Suggestion.ref_no == ref)):
            continue
        author = users[email]
        s = Suggestion(ref_no=ref, project_id=projects[prj].id, team_id=projects[prj].team_id, submitted_by=author.id,
                       category=cat, title=title, description=desc, expected_improvement=imp, reason=reason,
                       status=status, created_at=created, updated_at=created)
        db.add(s)
        db.flush()
        db.add(SuggestionStatusHistory(suggestion_id=s.id, from_status=None, to_status=S.PENDING,
                                       changed_by=author.id, created_at=created))
        if status != S.PENDING:
            at = created + timedelta(days=1)
            r = SuggestionReview(suggestion_id=s.id, reviewer_id=lead.id, action=status, remarks=remarks, created_at=at)
            db.add(r)
            db.flush()
            db.add(SuggestionStatusHistory(suggestion_id=s.id, from_status=S.PENDING, to_status=status,
                                           changed_by=lead.id, review_id=r.id, created_at=at))
            s.updated_at = at
    db.flush()
    # keep the SUG-<n> sequence ahead of explicitly numbered seed rows
    db.execute(text("SELECT setval('suggestion_ref_no_seq', GREATEST((SELECT COALESCE(MAX(ref_no),100) FROM suggestions), 100))"))


APP_TABLES = ("suggestion_status_history, suggestion_reviews, suggestions, project_assignments, projects, "
              "team_memberships, refresh_tokens, users, teams")


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--reset", action="store_true", help="truncate all app tables first (never in production)")
    ap.add_argument("--allow-production", action="store_true")
    args = ap.parse_args(argv)
    s = get_settings()
    emp_pw, lead_pw = os.getenv("SEED_EMPLOYEE_PASSWORD"), os.getenv("SEED_LEAD_PASSWORD")
    if s.is_production:
        if not args.allow_production:
            print("Refusing to seed demo data in production (use --allow-production if you really mean it).")
            return 2
        if args.reset:
            print("--reset is never allowed in production.")
            return 2
        if not (emp_pw and lead_pw and len(emp_pw) >= 12 and len(lead_pw) >= 12):
            print("In production set SEED_EMPLOYEE_PASSWORD and SEED_LEAD_PASSWORD (>= 12 chars each).")
            return 2
    if args.reset and not is_loopback_database(s.database_url):
        print("--reset is allowed only for a local loopback database.")
        return 2
    emp_pw, lead_pw = emp_pw or DEFAULT_EMPLOYEE_PW, lead_pw or DEFAULT_LEAD_PW

    from app.db.session import get_sessionmaker
    with get_sessionmaker()() as db:
        try:
            if args.reset:
                db.execute(text(f"TRUNCATE {APP_TABLES} RESTART IDENTITY CASCADE"))
                db.execute(text("ALTER SEQUENCE suggestion_ref_no_seq RESTART WITH 101"))
            seed_demo(db, hash_password(emp_pw), hash_password(lead_pw))
            db.commit()
        except Exception:
            db.rollback()
            raise
    print("Seed complete. Demo accounts: employee@teamsuggest.demo / lead@teamsuggest.demo "
          "(passwords from SEED_*_PASSWORD or the documented local defaults).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
