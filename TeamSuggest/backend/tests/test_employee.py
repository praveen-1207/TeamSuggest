import uuid

from sqlalchemy import select

from app.models import SuggestionStatusHistory
from tests.conftest import EMPLOYEE, login, project_id, sug_id, valid_suggestion

API = "/api/v1/employee"


def test_employee_sees_only_assigned_projects(client, emp):
    r = client.get(f"{API}/projects", headers=emp)
    assert r.status_code == 200
    assert [p["name"] for p in r.json()] == ["E-Commerce Application", "Chat Platform"]
    assert {p["suggestion_count"] for p in r.json()} == {2}
    assert "Customer Dashboard" not in r.text and "Payments API" not in r.text


def test_dashboard_contains_assigned_projects_and_recent_suggestions(client, emp):
    d = client.get(f"{API}/dashboard", headers=emp).json()
    assert d["me"]["employee_code"] == "EMP-204" and d["suggestion_total"] == 4
    assert len(d["assigned_projects"]) == 2 and len(d["recent_suggestions"]) == 4
    assert {s["submitted_by"]["full_name"] for s in d["recent_suggestions"]} == {"Maya Lin"}


def test_submit_suggestion_persists_as_pending_with_history(client, emp, db):
    body = valid_suggestion(project_id(db, "PRJ-01"))
    r = client.post(f"{API}/suggestions", headers=emp, json=body)
    assert r.status_code == 201, r.text
    s = r.json()
    assert s["status"] == "PENDING" and s["ref"] == "SUG-107" and s["reviews"] == []
    assert s["history"][0]["from_status"] is None and s["history"][0]["to_status"] == "PENDING"
    assert s["history"][0]["changed_by"]["full_name"] == "Maya Lin"
    rows = db.scalars(select(SuggestionStatusHistory).where(SuggestionStatusHistory.suggestion_id == uuid.UUID(s["id"]))).all()
    assert len(rows) == 1
    # visible in the list afterwards
    assert client.get(f"{API}/suggestions", headers=emp).json()["total"] == 5


def test_submit_requires_valid_fields(client, emp, db):
    p = project_id(db, "PRJ-01")
    cases = {
        "short_title": valid_suggestion(p, title="abcd"),
        "long_title": valid_suggestion(p, title="x" * 121),
        "short_desc": valid_suggestion(p, description="too short"),
        "long_desc": valid_suggestion(p, description="x" * 501),
        "short_improvement": valid_suggestion(p, expected_improvement="short"),
        "short_reason": valid_suggestion(p, reason="short"),
        "bad_category": valid_suggestion(p, category="Made Up"),
        "bad_project_uuid": valid_suggestion("not-a-uuid"),
        "whitespace_title": valid_suggestion(p, title="      "),
    }
    for name, body in cases.items():
        r = client.post(f"{API}/suggestions", headers=emp, json=body)
        assert r.status_code == 422, name
    missing = {k: v for k, v in valid_suggestion(p).items() if k != "reason"}
    assert client.post(f"{API}/suggestions", headers=emp, json=missing).status_code == 422
    assert client.get(f"{API}/suggestions", headers=emp).json()["total"] == 4        # nothing persisted


def test_cannot_submit_to_unassigned_same_team_project(client, emp, db):
    r = client.post(f"{API}/suggestions", headers=emp, json=valid_suggestion(project_id(db, "PRJ-02")))
    assert r.status_code == 403 and r.json()["error"]["code"] == "PROJECT_NOT_ASSIGNED"


def test_cannot_submit_to_other_team_or_unknown_project(client, emp, db):
    for pid in (project_id(db, "PRJ-11"), uuid.uuid4()):
        r = client.post(f"{API}/suggestions", headers=emp, json=valid_suggestion(pid))
        assert r.status_code == 403 and r.json()["error"]["code"] == "PROJECT_NOT_ASSIGNED"
    assert client.get(f"{API}/suggestions", headers=emp).json()["total"] == 4


def test_employee_lists_only_own_suggestions(client, emp):
    r = client.get(f"{API}/suggestions", headers=emp).json()
    refs = [s["ref"] for s in r["items"]]
    assert r["total"] == 4 and refs == ["SUG-104", "SUG-103", "SUG-102", "SUG-101"]   # newest first
    assert "SUG-105" not in refs and "SUG-106" not in refs


def test_other_employees_see_their_own_data_only(client):
    jordan = login(client, "jordan.vance@teamsuggest.demo")
    refs = [s["ref"] for s in client.get(f"{API}/suggestions", headers=jordan).json()["items"]]
    assert refs == ["SUG-105"]
    names = [p["name"] for p in client.get(f"{API}/projects", headers=jordan).json()]
    assert names == ["E-Commerce Application", "Customer Dashboard"]


def test_idor_employee_cannot_read_someone_elses_suggestion(client, emp, db):
    for ref in (105, 106):                                   # same team, different author
        assert client.get(f"{API}/suggestions/{sug_id(db, ref)}", headers=emp).status_code == 404
    assert client.get(f"{API}/suggestions/{uuid.uuid4()}", headers=emp).status_code == 404
    assert client.get(f"{API}/suggestions/not-a-uuid", headers=emp).status_code == 422


def test_other_team_employee_cannot_read_suggestion(client, db):
    ana = login(client, "ana.costa@teamsuggest.demo")
    assert client.get(f"{API}/suggestions/{sug_id(db, 104)}", headers=ana).status_code == 404
    assert client.get(f"{API}/suggestions", headers=ana).json()["total"] == 0


def test_detail_shows_review_remarks_reviewer_and_history(client, emp, db):
    d = client.get(f"{API}/suggestions/{sug_id(db, 102)}", headers=emp).json()
    assert d["status"] == "APPROVED" and d["project"]["name"] == "E-Commerce Application"
    assert d["reviews"][0]["remarks"].startswith("Approved for Sprint 14")
    assert d["reviews"][0]["reviewer"]["full_name"] == "Elena Rostova"
    assert [h["to_status"] for h in d["history"]] == ["PENDING", "APPROVED"]
    assert "email" not in str(d)                                    # no email leakage


def test_filters_search_and_escaping(client, emp, db):
    g = lambda **q: client.get(f"{API}/suggestions", headers=emp, params=q).json()  # noqa: E731
    assert [s["ref"] for s in g(status="PENDING")["items"]] == ["SUG-104"]
    assert [s["ref"] for s in g(status="APPROVED")["items"]] == ["SUG-102"]
    assert g(project_id=str(project_id(db, "PRJ-03")))["total"] == 2
    assert [s["ref"] for s in g(q="skeleton")["items"]] == ["SUG-102"]
    assert [s["ref"] for s in g(q="sug-103")["items"]] == ["SUG-103"]
    assert g(q="%")["total"] == 0 and g(q="_")["total"] == 0            # LIKE wildcards are escaped
    assert g(q="'; DROP TABLE suggestions;--")["total"] == 0           # injection attempt is inert
    assert g(status="PENDING", project_id=str(project_id(db, "PRJ-03")))["total"] == 0
    assert client.get(f"{API}/suggestions", headers=emp, params={"status": "BOGUS"}).status_code == 422


def test_pagination(client, emp, db):
    p = project_id(db, "PRJ-01")
    for i in range(25):
        assert client.post(f"{API}/suggestions", headers=emp,
                           json=valid_suggestion(p, title=f"Bulk suggestion {i:02d}")).status_code == 201
    pages = [client.get(f"{API}/suggestions", headers=emp, params={"page": n, "page_size": 10}).json() for n in (1, 2, 3, 4)]
    assert [len(x["items"]) for x in pages] == [10, 10, 9, 0] and all(x["total"] == 29 for x in pages)
    ids = [s["id"] for x in pages for s in x["items"]]
    assert len(ids) == len(set(ids)) == 29
    assert client.get(f"{API}/suggestions", headers=emp, params={"page_size": 101}).status_code == 422
    assert client.get(f"{API}/suggestions", headers=emp, params={"page": 0}).status_code == 422


def test_profile_read_and_update(client, emp):
    assert client.get(f"{API}/profile", headers=emp).json()["employee_code"] == "EMP-204"
    r = client.patch(f"{API}/profile", headers=emp, json={"display_name": "Maya L.", "profile_note": "New focus"})
    assert r.status_code == 200 and r.json()["full_name"] == "Maya L." and r.json()["profile_note"] == "New focus"
    assert client.get(f"{API}/profile", headers=emp).json()["full_name"] == "Maya L."
    assert client.patch(f"{API}/profile", headers=emp, json={"profile_note": ""}).json()["profile_note"] is None
    assert client.patch(f"{API}/profile", headers=emp, json={"display_name": "x"}).status_code == 422
