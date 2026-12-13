import threading
import uuid

import pytest
from sqlalchemy import func, select, text
from sqlalchemy.exc import IntegrityError

from app.core.errors import Conflict
from app.db.session import get_sessionmaker
from app.models import (Project, ProjectAssignment, Suggestion, SuggestionReview, SuggestionStatusHistory,
                        Team, TeamMembership)
from app.models.enums import SuggestionStatus as S
from app.repositories import users as users_repo
from app.schemas.common import StatusChange
from app.services import suggestions as svc
from tests.conftest import LEAD, project_id, sug_id, user_id


# ------------------------------------------------------------- constraints enforced by Postgres itself
def test_db_rejects_cross_team_project_assignment(db):
    """Even buggy application code cannot assign a Backend project to a Frontend employee."""
    maya, backend_prj = user_id(db, "employee@teamsuggest.demo"), project_id(db, "PRJ-11")
    fe_team = db.scalar(select(Team.id).where(Team.code == "TEAM-FE"))
    be_team = db.scalar(select(Team.id).where(Team.code == "TEAM-BE"))
    for team in (fe_team, be_team):
        db.add(ProjectAssignment(project_id=backend_prj, user_id=maya, team_id=team))
        with pytest.raises(IntegrityError):
            db.flush()
        db.rollback()


def test_db_rejects_suggestion_whose_project_or_author_belongs_to_another_team(db):
    maya, ana = user_id(db, "employee@teamsuggest.demo"), user_id(db, "ana.costa@teamsuggest.demo")
    fe_team = db.scalar(select(Team.id).where(Team.code == "TEAM-FE"))
    row = dict(category="Performance", title="Valid title", description="A sufficiently long description.",
               expected_improvement="x" * 10, reason="y" * 10)
    db.add(Suggestion(project_id=project_id(db, "PRJ-11"), team_id=fe_team, submitted_by=maya, **row))   # project in other team
    with pytest.raises(IntegrityError):
        db.flush()
    db.rollback()
    db.add(Suggestion(project_id=project_id(db, "PRJ-01"), team_id=fe_team, submitted_by=ana, **row))    # author in other team
    with pytest.raises(IntegrityError):
        db.flush()


def test_db_requires_remarks_for_decisions_and_blocks_orphans(db):
    lead, sid = user_id(db, LEAD), sug_id(db, 104)
    db.add(SuggestionReview(suggestion_id=sid, reviewer_id=lead, action=S.APPROVED, remarks="no"))
    with pytest.raises(IntegrityError):
        db.flush()
    db.rollback()
    db.add(SuggestionReview(suggestion_id=uuid.uuid4(), reviewer_id=lead, action=S.UNDER_REVIEW))   # orphan
    with pytest.raises(IntegrityError):
        db.flush()
    db.rollback()
    with pytest.raises(IntegrityError):                                    # status is constrained to the enum values
        db.execute(text("UPDATE suggestions SET status='DONE' WHERE ref_no=104"))
    db.rollback()


def test_db_blocks_deleting_rows_that_are_referenced(db):
    with pytest.raises(IntegrityError):
        db.execute(text("DELETE FROM projects WHERE code='PRJ-01'"))
    db.rollback()
    with pytest.raises(IntegrityError):
        db.execute(text("DELETE FROM users WHERE email='employee@teamsuggest.demo'"))


def test_user_belongs_to_exactly_one_team(db):
    maya, be = user_id(db, "employee@teamsuggest.demo"), db.scalar(select(Team.id).where(Team.code == "TEAM-BE"))
    db.add(TeamMembership(user_id=maya, team_id=be, role="EMPLOYEE"))
    with pytest.raises(IntegrityError):
        db.flush()


def test_email_must_be_lowercase(db):
    with pytest.raises(IntegrityError):
        db.execute(text("UPDATE users SET email='Employee@teamsuggest.demo' WHERE email='employee@teamsuggest.demo'"))


# ------------------------------------------------------------- transactional behaviour
def _lead_principal(session):
    return users_repo.get_principal(session, user_id(session, LEAD))


def test_failed_review_rolls_back_completely(db, monkeypatch):
    """If anything fails mid-review nothing is persisted: status, review row and history all roll back."""
    sid = sug_id(db, 104)

    def boom(*a, **k):
        raise RuntimeError("simulated failure while writing history")

    monkeypatch.setattr(svc, "_record_history", boom)
    with pytest.raises(RuntimeError):
        svc.review_suggestion(db, _lead_principal(db), sid, StatusChange(status=S.APPROVED, remarks="Looks good to me"))
    with get_sessionmaker()() as fresh:
        assert fresh.scalar(select(Suggestion.status).where(Suggestion.id == sid)) == S.PENDING
        assert fresh.scalar(select(func.count()).select_from(SuggestionReview).where(SuggestionReview.suggestion_id == sid)) == 0
        assert fresh.scalar(select(func.count()).select_from(SuggestionStatusHistory).where(SuggestionStatusHistory.suggestion_id == sid)) == 1


def test_failed_submission_rolls_back_suggestion(client, emp, db, monkeypatch):
    """Suggestion + initial history are one unit of work."""
    from app.models import entities
    from tests.conftest import valid_suggestion
    real = entities.SuggestionStatusHistory.__init__

    def failing_init(self, *a, **k):
        raise RuntimeError("history insert failed")

    monkeypatch.setattr(svc, "SuggestionStatusHistory", type("X", (), {"__init__": failing_init}))
    from fastapi.testclient import TestClient
    from app.main import app
    with TestClient(app, raise_server_exceptions=False) as c:
        r = c.post("/api/v1/employee/suggestions", headers=emp, json=valid_suggestion(project_id(db, "PRJ-01")))
    assert r.status_code == 500 and r.json()["error"]["code"] == "INTERNAL_ERROR"
    assert "history insert failed" not in r.text and "Traceback" not in r.text         # no internals leaked
    with get_sessionmaker()() as fresh:
        assert fresh.scalar(select(func.count()).select_from(Suggestion)) == 6          # unchanged


def test_concurrent_reviews_exactly_one_wins(db):
    """Two leads (same account, two sessions) race to decide the same suggestion; row lock serialises them."""
    sid = sug_id(db, 104)
    results, barrier = [], threading.Barrier(2)

    def worker(status):
        with get_sessionmaker()() as s:
            principal = _lead_principal(s)
            barrier.wait()
            try:
                svc.review_suggestion(s, principal, sid, StatusChange(status=status, remarks="decision from worker"))
                results.append(("ok", status))
            except Conflict:
                results.append(("conflict", status))

    threads = [threading.Thread(target=worker, args=(st,)) for st in (S.APPROVED, S.REJECTED)]
    [t.start() for t in threads]
    [t.join(timeout=20) for t in threads]
    assert sorted(r[0] for r in results) == ["conflict", "ok"]
    winner = next(st for kind, st in results if kind == "ok")
    with get_sessionmaker()() as fresh:
        assert fresh.scalar(select(Suggestion.status).where(Suggestion.id == sid)) == winner
        assert fresh.scalar(select(func.count()).select_from(SuggestionReview).where(SuggestionReview.suggestion_id == sid)) == 1
        assert fresh.scalar(select(func.count()).select_from(SuggestionStatusHistory).where(SuggestionStatusHistory.suggestion_id == sid)) == 2


def test_ref_numbers_are_unique_under_concurrent_submissions(db):
    from app.schemas.common import SuggestionCreate
    from tests.conftest import valid_suggestion
    maya_email = "employee@teamsuggest.demo"
    pid, out, barrier = project_id(db, "PRJ-01"), [], threading.Barrier(8)

    def worker(i):
        with get_sessionmaker()() as s:
            p = users_repo.get_principal(s, user_id(s, maya_email))
            barrier.wait()
            out.append(svc.create_suggestion(s, p, SuggestionCreate(**valid_suggestion(pid, title=f"Concurrent idea {i}"))).ref)

    ts = [threading.Thread(target=worker, args=(i,)) for i in range(8)]
    [t.start() for t in ts]
    [t.join(timeout=30) for t in ts]
    assert len(out) == len(set(out)) == 8
