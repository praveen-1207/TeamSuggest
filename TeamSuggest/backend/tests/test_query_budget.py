"""Performance guard: SQL statements per request must be constant, independent of data volume (no N+1)."""
import pytest
from sqlalchemy import event, select

from app.db.session import get_engine
from app.models import Suggestion, SuggestionReview, SuggestionStatusHistory
from app.models.enums import SuggestionStatus as S
from tests.conftest import login, project_id, sug_id, user_id

ENDPOINTS = [
    ("emp", "/api/v1/employee/dashboard"), ("emp", "/api/v1/employee/projects"),
    ("emp", "/api/v1/employee/suggestions?page_size=100"), ("emp", "/api/v1/employee/suggestions/{sid}"),
    ("lead", "/api/v1/team-lead/dashboard"), ("lead", "/api/v1/team-lead/members"),
    ("lead", "/api/v1/team-lead/projects"), ("lead", "/api/v1/team-lead/suggestions?page_size=100"),
    ("lead", "/api/v1/team-lead/suggestions/{sid}"),
]


class Counter:
    def __init__(self):
        self.n = 0

    def __enter__(self):
        event.listen(get_engine(), "before_cursor_execute", self._hit)
        return self

    def __exit__(self, *a):
        event.remove(get_engine(), "before_cursor_execute", self._hit)

    def _hit(self, *a, **k):
        self.n += 1


def _measure(client, hdrs, db):
    sid = sug_id(db, 102)
    out = {}
    for who, url in ENDPOINTS:
        with Counter() as c:
            r = client.get(url.format(sid=sid), headers=hdrs[who])
        assert r.status_code == 200, (url, r.text)
        out[url] = c.n
    return out


def test_query_count_is_constant_as_data_grows(client, db):
    hdrs = {"emp": login(client, "employee@teamsuggest.demo"), "lead": login(client, "lead@teamsuggest.demo")}
    before = _measure(client, hdrs, db)

    maya, lead, fe_team = user_id(db, "employee@teamsuggest.demo"), user_id(db, "lead@teamsuggest.demo"), None
    from app.models import Team
    fe_team = db.scalar(select(Team.id).where(Team.code == "TEAM-FE"))
    for i in range(120):                                   # 10x more suggestions, each with reviews + history
        prj = project_id(db, "PRJ-01" if i % 2 else "PRJ-03")
        s = Suggestion(project_id=prj, team_id=fe_team, submitted_by=maya, category="Performance", title=f"Bulk idea {i:03d}",
                       description="A sufficiently long description.", expected_improvement="x" * 12, reason="y" * 12,
                       status=S.APPROVED if i % 3 == 0 else S.PENDING)
        db.add(s); db.flush()
        db.add(SuggestionStatusHistory(suggestion_id=s.id, from_status=None, to_status=S.PENDING, changed_by=maya))
        if s.status == S.APPROVED:
            db.add(SuggestionReview(suggestion_id=s.id, reviewer_id=lead, action=S.APPROVED, remarks="Looks good."))
    db.commit()

    after = _measure(client, hdrs, db)
    assert after == before, {u: (before[u], after[u]) for u in before if before[u] != after[u]}
    for url, n in after.items():                            # absolute budget per endpoint (incl. 1 auth lookup)
        assert n <= 8, (url, n)
    print("\nSQL statements per request:", after)
