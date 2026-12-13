import pytest
from sqlalchemy import text

from tests.conftest import EMPLOYEE, LEAD, login, sug_id

EMPLOYEE_ONLY = ["/api/v1/employee/dashboard", "/api/v1/employee/projects", "/api/v1/employee/suggestions",
                 "/api/v1/employee/profile"]
LEAD_ONLY = ["/api/v1/team-lead/dashboard", "/api/v1/team-lead/members", "/api/v1/team-lead/projects",
             "/api/v1/team-lead/suggestions", "/api/v1/team-lead/profile"]


@pytest.mark.parametrize("path", EMPLOYEE_ONLY + LEAD_ONLY + ["/api/v1/auth/me", "/api/v1/meta"])
def test_unauthenticated_requests_are_rejected(client, path):
    assert client.get(path).status_code == 401


@pytest.mark.parametrize("path", LEAD_ONLY)
def test_employee_cannot_use_team_lead_endpoints(client, emp, path):
    r = client.get(path, headers=emp)
    assert r.status_code == 403 and r.json()["error"]["code"] == "FORBIDDEN"


@pytest.mark.parametrize("path", EMPLOYEE_ONLY)
def test_team_lead_cannot_use_employee_endpoints(client, lead, path):
    assert client.get(path, headers=lead).status_code == 403


def test_employee_cannot_approve_or_reject(client, emp, db):
    sid = sug_id(db, 104)
    for status in ("APPROVED", "REJECTED", "UNDER_REVIEW"):
        r = client.patch(f"/api/v1/team-lead/suggestions/{sid}/status", headers=emp,
                         json={"status": status, "remarks": "I approve my own idea"})
        assert r.status_code == 403
    assert client.get(f"/api/v1/employee/suggestions/{sid}", headers=emp).json()["status"] == "PENDING"


def test_role_is_read_from_the_database_not_from_the_token(client, emp, db):
    """A token issued while EMPLOYEE must not keep working as employee after demotion/promotion."""
    assert client.get("/api/v1/employee/projects", headers=emp).status_code == 200
    db.execute(text("UPDATE team_memberships SET role='TEAM_LEAD' WHERE user_id=(SELECT id FROM users WHERE email=:e)"),
                {"e": EMPLOYEE})
    db.commit()
    assert client.get("/api/v1/employee/projects", headers=emp).status_code == 403
    assert client.get("/api/v1/team-lead/projects", headers=emp).status_code == 200


def test_client_supplied_identity_fields_are_rejected(client, emp, db):
    """submitted_by / team_id / role in the body are unknown fields -> 422, never trusted."""
    from tests.conftest import project_id, valid_suggestion
    body = valid_suggestion(project_id(db, "PRJ-01"), submitted_by="00000000-0000-0000-0000-000000000000",
                            team_id="00000000-0000-0000-0000-000000000000", role="TEAM_LEAD")
    assert client.post("/api/v1/employee/suggestions", headers=emp, json=body).status_code == 422
    r = client.patch("/api/v1/employee/profile", headers=emp, json={"role": "TEAM_LEAD", "email": "x@y.z"})
    assert r.status_code == 422


def test_meta_lists_categories_and_statuses(client, emp):
    r = client.get("/api/v1/meta", headers=emp).json()
    assert "Performance" in r["categories"] and r["statuses"] == ["PENDING", "UNDER_REVIEW", "APPROVED", "REJECTED"]
