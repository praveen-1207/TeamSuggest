"""The complete employee -> team lead -> employee workflow, end to end, against real PostgreSQL."""
from sqlalchemy import select

from app.models import Suggestion
from tests.conftest import EMPLOYEE, LEAD, login, new_client, project_id, sug_id, valid_suggestion


def test_full_workflow_employee_submits_lead_reviews_employee_tracks(db):
    emp_client, lead_client = new_client(), new_client()

    # 1-2. Employee logs in, sees ONLY assigned projects
    emp = login(emp_client, EMPLOYEE)
    projects = emp_client.get("/api/v1/employee/projects", headers=emp).json()
    assert sorted(p["name"] for p in projects) == ["Chat Platform", "E-Commerce Application"]
    assert "Customer Dashboard" not in [p["name"] for p in projects]

    # 3-4. Submits a suggestion; it is persisted in PostgreSQL as PENDING
    chat = next(p for p in projects if p["name"] == "Chat Platform")
    r = emp_client.post("/api/v1/employee/suggestions", headers=emp, json=valid_suggestion(
        chat["id"], category="UX / Accessibility", title="Announce new messages to screen readers",
        description="Use an aria-live region so new channel messages are announced politely."))
    assert r.status_code == 201
    new_id = r.json()["id"]
    row = db.scalar(select(Suggestion).where(Suggestion.id == new_id))
    assert row is not None and row.status.value == "PENDING" and row.submitted_by is not None

    # 5-6. Team Lead logs in and sees it in the team queue
    lead = login(lead_client, LEAD)
    queue = lead_client.get("/api/v1/team-lead/suggestions", headers=lead, params={"status": "PENDING"}).json()
    assert new_id in [s["id"] for s in queue["items"]]
    assert lead_client.get("/api/v1/team-lead/dashboard", headers=lead).json()["kpis"]["pending"] == 3

    # 7. Marks it Under Review
    r = lead_client.patch(f"/api/v1/team-lead/suggestions/{new_id}/status", headers=lead, json={"status": "UNDER_REVIEW"})
    assert r.status_code == 200 and r.json()["status"] == "UNDER_REVIEW"

    # 8. Approves with remarks
    r = lead_client.patch(f"/api/v1/team-lead/suggestions/{new_id}/status", headers=lead,
                          json={"status": "APPROVED", "remarks": "Approved. Please coordinate with the a11y guild."})
    assert r.status_code == 200 and r.json()["status"] == "APPROVED"

    # 9-10. Employee logs in again (fresh session) and sees status + remarks + audit trail
    emp2_client = new_client()
    emp2 = login(emp2_client, EMPLOYEE)
    d = emp2_client.get(f"/api/v1/employee/suggestions/{new_id}", headers=emp2).json()
    assert d["status"] == "APPROVED"
    assert d["reviews"][-1]["remarks"] == "Approved. Please coordinate with the a11y guild."
    assert [h["to_status"] for h in d["history"]] == ["PENDING", "UNDER_REVIEW", "APPROVED"]
    assert all(h["changed_by"]["full_name"] for h in d["history"])
    listing = emp2_client.get("/api/v1/employee/suggestions", headers=emp2, params={"status": "APPROVED"}).json()
    assert new_id in [s["id"] for s in listing["items"]]
    assert lead_client.get("/api/v1/team-lead/dashboard", headers=lead).json()["kpis"]["approved"] == 3


def test_unauthorised_access_attempts_in_the_same_scenario(db):
    c = new_client()
    emp = login(c, EMPLOYEE)
    priya = login(c, "priya.nair@teamsuggest.demo")
    ana = login(c, "ana.costa@teamsuggest.demo")
    maya_sug = sug_id(db, 104)
    # colleague on the same team / same project, and an employee of another team
    assert c.get(f"/api/v1/employee/suggestions/{maya_sug}", headers=priya).status_code == 404
    assert c.get(f"/api/v1/employee/suggestions/{maya_sug}", headers=ana).status_code == 404
    # unassigned / foreign projects
    for hdr, code in ((emp, "PRJ-02"), (priya, "PRJ-03"), (ana, "PRJ-01")):
        r = c.post("/api/v1/employee/suggestions", headers=hdr, json=valid_suggestion(project_id(db, code)))
        assert r.status_code == 403
    # employees cannot reach reviewer functionality, in any role-confusion form
    assert c.patch(f"/api/v1/team-lead/suggestions/{maya_sug}/status", headers=emp,
                   json={"status": "APPROVED", "remarks": "self approval"}).status_code == 403
    assert c.get("/api/v1/team-lead/suggestions", headers=emp).status_code == 403
    assert c.get("/api/v1/employee/suggestions").status_code == 401
    assert db.scalar(select(Suggestion.status).where(Suggestion.id == maya_sug)).value == "PENDING"
