import uuid

from tests.conftest import BACKEND_LEAD, login, project_id, sug_id

API = "/api/v1/team-lead"


def patch(client, hdr, sid, status, remarks=None):
    body = {"status": status}
    if remarks is not None:
        body["remarks"] = remarks
    return client.patch(f"{API}/suggestions/{sid}/status", headers=hdr, json=body)


# ------------------------------------------------------------------ visibility
def test_lead_sees_all_three_team_projects_with_stats(client, lead):
    r = client.get(f"{API}/projects", headers=lead).json()
    assert [p["name"] for p in r] == ["E-Commerce Application", "Customer Dashboard", "Chat Platform"]
    ecom = r[0]
    assert ecom["stats"] == {"total": 2, "pending": 1, "under_review": 0, "approved": 1, "rejected": 0}
    assert ecom["member_names"] == ["Jordan Vance", "Maya Lin", "Priya Nair"] and ecom["needs_review"] is True


def test_lead_sees_all_team_suggestions_but_none_from_other_teams(client, lead):
    r = client.get(f"{API}/suggestions", headers=lead).json()
    assert r["total"] == 6 and {s["ref"] for s in r["items"]} == {f"SUG-{n}" for n in range(101, 107)}


def test_dashboard_kpis(client, lead):
    d = client.get(f"{API}/dashboard", headers=lead).json()
    assert d["kpis"] == {"members": 4, "projects": 3, "pending": 2, "under_review": 1, "approved": 2, "rejected": 1}
    assert len(d["recent_suggestions"]) == 5 and d["team"]["name"] == "Frontend Team"


def test_members_roster_matches_design(client, lead):
    m = {x["full_name"]: x for x in client.get(f"{API}/members", headers=lead).json()}
    assert list(m) == ["Maya Lin", "Jordan Vance", "Samira Patel", "Priya Nair"]
    assert m["Maya Lin"]["assigned_projects"] == ["E-Commerce Application", "Chat Platform"]
    assert [m[n]["suggestions_submitted"] for n in m] == [4, 1, 1, 0]
    assert "Elena Rostova" not in m                                     # roster = employees only


def test_project_detail_and_filtered_suggestions(client, lead, db):
    pid = project_id(db, "PRJ-03")
    assert client.get(f"{API}/projects/{pid}", headers=lead).json()["stats"]["total"] == 3
    r = client.get(f"{API}/suggestions", headers=lead, params={"project_id": str(pid)}).json()
    assert {s["ref"] for s in r["items"]} == {"SUG-101", "SUG-103", "SUG-106"}


def test_list_filters_and_search(client, lead):
    g = lambda **q: client.get(f"{API}/suggestions", headers=lead, params=q).json()  # noqa: E731
    assert g(status="PENDING")["total"] == 2
    assert {s["ref"] for s in g(q="websocket")["items"]} == {"SUG-106"}
    assert g(page_size=2, page=3)["items"].__len__() == 2 and g(page_size=2)["total"] == 6


# ------------------------------------------------------------------ cross-team isolation
def test_other_team_lead_cannot_see_or_touch_this_teams_data(client, db):
    rahul = login(client, BACKEND_LEAD)
    assert [p["name"] for p in client.get(f"{API}/projects", headers=rahul).json()] == ["Payments API"]
    assert client.get(f"{API}/suggestions", headers=rahul).json()["total"] == 0
    assert client.get(f"{API}/dashboard", headers=rahul).json()["kpis"]["members"] == 1
    fe_project, fe_sug = project_id(db, "PRJ-01"), sug_id(db, 104)
    assert client.get(f"{API}/projects/{fe_project}", headers=rahul).status_code == 404
    assert client.get(f"{API}/suggestions", headers=rahul, params={"project_id": str(fe_project)}).status_code == 404
    assert client.get(f"{API}/suggestions/{fe_sug}", headers=rahul).status_code == 404
    for status in ("UNDER_REVIEW", "APPROVED", "REJECTED"):
        assert patch(client, rahul, fe_sug, status, "cross-team attempt").status_code == 404
    lead = login(client, "lead@teamsuggest.demo")
    assert client.get(f"{API}/suggestions/{fe_sug}", headers=lead).json()["status"] == "PENDING"   # unchanged


def test_unknown_ids_are_404(client, lead):
    assert client.get(f"{API}/projects/{uuid.uuid4()}", headers=lead).status_code == 404
    assert client.get(f"{API}/suggestions/{uuid.uuid4()}", headers=lead).status_code == 404
    assert patch(client, lead, uuid.uuid4(), "APPROVED", "remarks here").status_code == 404


# ------------------------------------------------------------------ review workflow
def test_pending_to_under_review_needs_no_remarks_and_is_recorded(client, lead, db):
    r = patch(client, lead, sug_id(db, 104), "UNDER_REVIEW")
    assert r.status_code == 200 and r.json()["status"] == "UNDER_REVIEW"
    assert r.json()["reviews"][0]["action"] == "UNDER_REVIEW" and r.json()["reviews"][0]["remarks"] is None


def test_approve_and_reject_store_remarks_reviewer_and_history(client, lead, db):
    a = patch(client, lead, sug_id(db, 104), "UNDER_REVIEW").json()
    a = patch(client, lead, sug_id(db, 104), "APPROVED", "  Great idea, scheduled for Sprint 15.  ").json()
    assert a["status"] == "APPROVED"
    assert [h["to_status"] for h in a["history"]] == ["PENDING", "UNDER_REVIEW", "APPROVED"]
    assert a["history"][2]["from_status"] == "UNDER_REVIEW" and a["history"][2]["changed_by"]["full_name"] == "Elena Rostova"
    assert a["reviews"][-1]["remarks"] == "Great idea, scheduled for Sprint 15." and a["reviews"][-1]["reviewer"]["employee_code"] == "LEAD-012"
    r = patch(client, lead, sug_id(db, 105), "REJECTED", "Out of scope for this quarter.").json()   # PENDING -> REJECTED directly
    assert r["status"] == "REJECTED" and r["reviews"][0]["remarks"] == "Out of scope for this quarter."


def test_decisions_require_meaningful_remarks(client, lead, db):
    sid = sug_id(db, 104)
    for status in ("APPROVED", "REJECTED"):
        for remarks in (None, "", "   ", "ok", "abcd"):
            r = patch(client, lead, sid, status, remarks)
            assert r.status_code == 422 and r.json()["error"]["code"] == "REMARKS_REQUIRED", (status, remarks)
    assert client.get(f"{API}/suggestions/{sid}", headers=lead).json()["status"] == "PENDING"
    assert client.get(f"{API}/suggestions/{sid}", headers=lead).json()["reviews"] == []


def test_invalid_transitions_are_rejected_with_409(client, lead, db):
    approved, rejected, under_review = sug_id(db, 102), sug_id(db, 101), sug_id(db, 103)
    for sid in (approved, rejected):                                  # terminal states
        for status in ("PENDING", "UNDER_REVIEW", "APPROVED", "REJECTED"):
            r = patch(client, lead, sid, status, "attempting to re-review")
            assert r.status_code == 409 and r.json()["error"]["code"] == "INVALID_TRANSITION", status
    for status in ("PENDING", "UNDER_REVIEW"):
        assert patch(client, lead, under_review, status, "no going back").status_code == 409
    assert client.get(f"{API}/suggestions/{approved}", headers=lead).json()["status"] == "APPROVED"
    assert len(client.get(f"{API}/suggestions/{approved}", headers=lead).json()["history"]) == 2   # no phantom rows


def test_cannot_set_status_back_to_pending(client, lead, db):
    assert patch(client, lead, sug_id(db, 104), "PENDING", "reset please").status_code == 409


def test_unknown_status_value_is_422(client, lead, db):
    assert patch(client, lead, sug_id(db, 104), "DONE", "remarks here").status_code == 422
    assert client.patch(f"{API}/suggestions/{sug_id(db, 104)}/status", headers=lead, json={}).status_code == 422
    assert client.patch(f"{API}/suggestions/{sug_id(db, 104)}/status", headers=lead,
                        json={"status": "APPROVED", "remarks": "valid remarks", "reviewer_id": str(uuid.uuid4())}).status_code == 422


def test_employee_sees_update_after_review(client, lead, db):
    patch(client, lead, sug_id(db, 104), "REJECTED", "Duplicates SUG-102 scope.")
    emp = login(client, "employee@teamsuggest.demo")
    d = client.get(f"/api/v1/employee/suggestions/{sug_id(db, 104)}", headers=emp).json()
    assert d["status"] == "REJECTED" and d["reviews"][0]["remarks"] == "Duplicates SUG-102 scope."


def test_lead_profile(client, lead):
    p = client.get(f"{API}/profile", headers=lead).json()
    assert p["employee_code"] == "LEAD-012" and p["role"] == "TEAM_LEAD"
    r = client.patch(f"{API}/profile", headers=lead, json={"profile_note": "Triage Mondays"})
    assert r.json()["profile_note"] == "Triage Mondays"
