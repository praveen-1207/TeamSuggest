from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import select

from app.core.security import decrypt_joining_code
from app.models import PendingEmployeeRegistration, Team, TeamJoiningCode, TeamMembership, User
from app.models.enums import Role
from app.services import auth as auth_service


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
    invite = db.scalar(select(TeamJoiningCode).where(
        TeamJoiningCode.team_id == team.id,
        TeamJoiningCode.is_active.is_(True),
    ))
    assert invite is not None
    active_codes = db.scalars(select(TeamJoiningCode).where(
        TeamJoiningCode.team_id == team.id,
        TeamJoiningCode.is_active.is_(True),
    )).all()
    assert len(active_codes) == 1
    assert invite.code_hash != body["joining_code"]["code"]
    assert decrypt_joining_code(invite.code_ciphertext) == body["joining_code"]["code"]

    current = client.get("/api/v1/team-lead/joining-code", headers={
        "Authorization": f"Bearer {body['access_token']}",
    })
    assert current.status_code == 200
    assert current.json()["code"] == body["joining_code"]["code"]
    assert current.json()["is_active"] is True


def test_legacy_team_lead_without_code_gets_one_without_membership_changes(client, db):
    lead = client.post("/api/v1/auth/login", json={
        "email": "lead@teamsuggest.demo",
        "password": "lead1234",
    })
    assert lead.status_code == 200
    auth = {"Authorization": f"Bearer {lead.json()['access_token']}"}
    team = db.scalar(select(Team).where(Team.lead_user_id == lead.json()["user"]["id"]))
    membership = db.scalar(select(TeamMembership).where(
        TeamMembership.user_id == lead.json()["user"]["id"],
    ))
    assert team is not None
    assert membership is not None
    assert db.scalar(select(TeamJoiningCode.id).where(TeamJoiningCode.team_id == team.id)) is None

    response = client.get("/api/v1/team-lead/joining-code", headers=auth)

    assert response.status_code == 200
    assert response.json()["code"].startswith("TS-")
    assert response.json()["is_active"] is True
    assert response.json()["team"]["id"] == str(team.id)
    persisted = db.scalars(select(TeamJoiningCode).where(
        TeamJoiningCode.team_id == team.id,
        TeamJoiningCode.is_active.is_(True),
    )).all()
    assert len(persisted) == 1
    assert decrypt_joining_code(persisted[0].code_ciphertext) == response.json()["code"]
    assert db.scalar(select(TeamMembership).where(
        TeamMembership.user_id == lead.json()["user"]["id"],
    )).id == membership.id
    again = client.get("/api/v1/team-lead/joining-code", headers=auth)
    assert again.json()["code"] == response.json()["code"]
    assert len(db.scalars(select(TeamJoiningCode).where(
        TeamJoiningCode.team_id == team.id,
        TeamJoiningCode.is_active.is_(True),
    )).all()) == 1


def test_team_lead_registration_rolls_back_if_joining_code_encryption_fails(client, db, monkeypatch):
    def fail_encryption(_code):
        raise RuntimeError("encryption unavailable")

    monkeypatch.setattr(auth_service, "encrypt_joining_code", fail_encryption)
    with pytest.raises(RuntimeError, match="encryption unavailable"):
        auth_service.register_team_lead(
            db, "rollback.lead@example.com", strong_password(), strong_password()
        )

    assert db.scalar(select(User.id).where(User.email == "rollback.lead@example.com")) is None
    assert db.scalar(select(Team.id).where(Team.name == "Rollback Lead Team")) is None
    assert db.scalar(select(TeamMembership.id).join(User).where(
        User.email == "rollback.lead@example.com",
    )) is None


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

    second_pending = client.post("/api/v1/auth/register/employee/pending", json={
        "email": "second.employee@example.com",
        "password": strong_password(),
        "re_enter_password": strong_password(),
    })
    assert second_pending.status_code == 200
    second = client.post("/api/v1/auth/register/employee", json={
        "email": "second.employee@example.com",
        "joining_code": code,
    })
    assert second.status_code == 200, second.text
    assert second.json()["user"]["team"]["id"] == complete.json()["user"]["team"]["id"]


def test_regenerating_code_revokes_old_code_without_moving_members(client, db):
    lead = client.post("/api/v1/auth/register/team-lead", json={
        "email": "regenerate.owner@example.com",
        "password": strong_password(),
        "re_enter_password": strong_password(),
    })
    assert lead.status_code == 200
    first_code = lead.json()["joining_code"]["code"]
    auth = {"Authorization": f"Bearer {lead.json()['access_token']}"}

    pending = client.post("/api/v1/auth/register/employee/pending", json={
        "email": "already.member@example.com",
        "password": strong_password(),
        "re_enter_password": strong_password(),
    })
    assert pending.status_code == 200
    member = client.post("/api/v1/auth/register/employee", json={
        "email": "already.member@example.com",
        "joining_code": first_code,
    })
    assert member.status_code == 200
    member_user = db.scalar(select(User).where(User.email == "already.member@example.com"))
    member_team_id = db.scalar(select(TeamMembership.team_id).where(TeamMembership.user_id == member_user.id))

    regenerated = client.post("/api/v1/team-lead/joining-code", headers=auth)
    assert regenerated.status_code == 200
    second_code = regenerated.json()["code"]
    assert second_code != first_code
    assert regenerated.json()["is_active"] is True
    assert db.scalar(select(TeamMembership.team_id).where(TeamMembership.user_id == member_user.id)) == member_team_id

    stale = client.post("/api/v1/auth/register/employee/pending", json={
        "email": "old.code.user@example.com",
        "password": strong_password(),
        "re_enter_password": strong_password(),
    })
    assert stale.status_code == 200
    rejected = client.post("/api/v1/auth/register/employee", json={
        "email": "old.code.user@example.com",
        "joining_code": first_code,
    })
    assert rejected.status_code == 422


def test_leads_only_retrieve_their_own_codes_and_expired_code_is_rejected(client, db):
    lead_a = client.post("/api/v1/auth/register/team-lead", json={
        "email": "isolation.a@example.com",
        "password": strong_password(),
        "re_enter_password": strong_password(),
    }).json()
    lead_b = client.post("/api/v1/auth/register/team-lead", json={
        "email": "isolation.b@example.com",
        "password": strong_password(),
        "re_enter_password": strong_password(),
    }).json()
    headers_a = {"Authorization": f"Bearer {lead_a['access_token']}"}
    headers_b = {"Authorization": f"Bearer {lead_b['access_token']}"}

    code_a = client.get("/api/v1/team-lead/joining-code", headers=headers_a).json()
    code_b = client.get("/api/v1/team-lead/joining-code", headers=headers_b).json()
    assert code_a["code"] == lead_a["joining_code"]["code"]
    assert code_b["code"] == lead_b["joining_code"]["code"]
    assert code_a["code"] != code_b["code"]
    assert code_a["team"]["id"] == lead_a["user"]["team"]["id"]
    assert code_b["team"]["id"] == lead_b["user"]["team"]["id"]

    row = db.scalar(select(TeamJoiningCode).where(
        TeamJoiningCode.code_hash.is_not(None),
        TeamJoiningCode.team_id == db.scalar(select(Team.id).where(Team.lead_user_id == lead_a["user"]["id"])),
        TeamJoiningCode.is_active.is_(True),
    ))
    row.expires_at = datetime.now(timezone.utc) - timedelta(minutes=1)
    db.commit()
    pending = client.post("/api/v1/auth/register/employee/pending", json={
        "email": "expired.code.user@example.com",
        "password": strong_password(),
        "re_enter_password": strong_password(),
    })
    assert pending.status_code == 200
    rejected = client.post("/api/v1/auth/register/employee", json={
        "email": "expired.code.user@example.com",
        "joining_code": code_a["code"],
    })
    assert rejected.status_code == 422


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
    settings = client.get("/api/v1/team-lead/joining-code", headers=headers)
    assert settings.status_code == 200
    assert settings.json()["code"] is None
    assert settings.json()["is_active"] is False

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
