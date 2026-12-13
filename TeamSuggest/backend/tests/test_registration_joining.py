from sqlalchemy import select

from app.models import PendingEmployeeRegistration, Team, TeamJoiningCode, TeamMembership, User
from app.models.enums import Role


def strong_password():
    return "SecurePassword123!"


def test_team_lead_registration_creates_team_membership_and_joining_code(client, db):
    r = client.post("/api/v1/auth/register/team-lead", json={
        "email": "new.lead@example.com",
        "password": strong_password(),
        "re_enter_password": strong_password(),
    })
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["user"]["role"] == "TEAM_LEAD"
    assert body["joining_code"]["code"].startswith("TS-")

    user = db.scalar(select(User).where(User.email == "new.lead@example.com"))
    team = db.scalar(select(Team).where(Team.lead_user_id == user.id))
    membership = db.scalar(select(TeamMembership).where(TeamMembership.user_id == user.id))
    assert team is not None
    assert membership.team_id == team.id
    assert membership.role == Role.TEAM_LEAD
    assert db.scalar(select(TeamJoiningCode).where(
        TeamJoiningCode.team_id == team.id,
        TeamJoiningCode.is_active.is_(True),
    )) is not None


def test_employee_registration_requires_valid_joining_code_and_creates_no_incomplete_user(client, db):
    lead = client.post("/api/v1/auth/register/team-lead", json={
        "email": "owner@example.com",
        "password": strong_password(),
        "re_enter_password": strong_password(),
    })
    code = lead.json()["joining_code"]["code"]

    pending = client.post("/api/v1/auth/register/employee/pending", json={
        "email": "pending.employee@example.com",
        "password": strong_password(),
        "re_enter_password": strong_password(),
    })
    assert pending.status_code == 200
    assert db.scalar(select(PendingEmployeeRegistration).where(
        PendingEmployeeRegistration.email == "pending.employee@example.com"
    )) is not None
    assert db.scalar(select(User).where(User.email == "pending.employee@example.com")) is None

    invalid = client.post("/api/v1/auth/register/employee", json={
        "email": "pending.employee@example.com",
        "joining_code": "TS-NOTVALID",
    })
    assert invalid.status_code == 422
    assert db.scalar(select(User).where(User.email == "pending.employee@example.com")) is None

    complete = client.post("/api/v1/auth/register/employee", json={
        "email": "pending.employee@example.com",
        "joining_code": code,
    })
    assert complete.status_code == 200, complete.text
    assert complete.json()["user"]["role"] == "EMPLOYEE"
    assert db.scalar(select(PendingEmployeeRegistration).where(
        PendingEmployeeRegistration.email == "pending.employee@example.com"
    )) is None


def test_duplicate_registration_and_revoked_joining_code_are_rejected(client):
    lead = client.post("/api/v1/auth/register/team-lead", json={
        "email": "revocable@example.com",
        "password": strong_password(),
        "re_enter_password": strong_password(),
    })
    assert lead.status_code == 200
    code = lead.json()["joining_code"]["code"]
    headers = {"Authorization": f"Bearer {lead.json()['access_token']}"}
    revoked = client.post("/api/v1/team-lead/joining-code/revoke", headers=headers)
    assert revoked.status_code == 204

    employee = client.post("/api/v1/auth/register/employee/pending", json={
        "email": "revoked.employee@example.com",
        "password": strong_password(),
        "re_enter_password": strong_password(),
    })
    assert employee.status_code == 200
    rejected = client.post("/api/v1/auth/register/employee", json={
        "email": "revoked.employee@example.com",
        "joining_code": code,
    })
    assert rejected.status_code == 422

    duplicate = client.post("/api/v1/auth/register/team-lead", json={
        "email": "revocable@example.com",
        "password": strong_password(),
        "re_enter_password": strong_password(),
    })
    assert duplicate.status_code == 409

    mismatch = client.post("/api/v1/auth/register/team-lead", json={
        "email": "mismatch@example.com",
        "password": strong_password(),
        "re_enter_password": "DifferentPassword123!",
    })
    assert mismatch.status_code == 422
