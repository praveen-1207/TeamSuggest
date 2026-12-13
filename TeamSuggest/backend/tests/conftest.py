"""Test harness: runs against a REAL PostgreSQL database (never SQLite).

SAFETY: the suite TRUNCATES tables, so it refuses to run unless the database name ends with "_test".
Set TEST_DATABASE_URL to point at a disposable Postgres (local, or a throw-away Neon branch).
"""
import os
import sys
from pathlib import Path

import pytest
from dotenv import dotenv_values

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

from app.db.test_safety import validate_destructive_test_target  # noqa: E402

_initial_env = dict(os.environ)
_backend_env = dotenv_values(Path(__file__).resolve().parents[1] / ".env")


def _setting(name: str) -> str:
    return _initial_env.get(name) or _backend_env.get(name) or ""


TEST_URL = _setting("TEST_DATABASE_URL") or (
    "postgresql://teamsuggest:localdevpw@127.0.0.1:5432/teamsuggest_test"
)
_production_urls = tuple(
    _setting(name)
    for name in (
        "DATABASE_URL",
        "DATABASE_URL_DIRECT",
        "PRODUCTION_DATABASE_URL",
        "PRODUCTION_DATABASE_URL_DIRECT",
    )
    if _setting(name)
)
try:
    validate_destructive_test_target(
        TEST_URL,
        _production_urls,
        _setting("ENVIRONMENT"),
        _setting("NEON_PRODUCTION_BRANCH_ID") or None,
        _setting("NEON_TEST_BRANCH_ID") or None,
    )
except ValueError as exc:
    pytest.exit(f"Refusing to run destructive database tests: {exc}", returncode=2)

os.environ.update(
    ENVIRONMENT="test",
    DATABASE_URL=TEST_URL,
    DATABASE_URL_DIRECT="",
    JWT_SECRET="test-only-jwt-secret-0123456789abcdef-xyz",
    CORS_ORIGINS="http://localhost:5173",
    AI_ENABLED="false",
    OPENROUTER_API_KEY="",
    OPENROUTER_MODEL="",
)

from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import select, text  # noqa: E402

from app.core import rate_limit  # noqa: E402
from app.core.security import hash_password  # noqa: E402
from app.db.seed import APP_TABLES, seed_demo  # noqa: E402
from app.db.session import get_sessionmaker  # noqa: E402
from app.main import app  # noqa: E402
from app.models import Project, Suggestion, User  # noqa: E402

EMP_PW, LEAD_PW = "demo1234", "lead1234"
EMPLOYEE, LEAD = "employee@teamsuggest.demo", "lead@teamsuggest.demo"
BACKEND_LEAD = "lead.backend@teamsuggest.demo"
_HASHES: dict[str, str] = {}


def alembic_cfg() -> Config:
    return Config(os.path.join(os.path.dirname(os.path.dirname(__file__)), "alembic.ini"))


@pytest.fixture(scope="session", autouse=True)
def _migrated_database():
    """Build the schema from the real Alembic migration (so migrations are exercised by every run)."""
    cfg = alembic_cfg()
    command.downgrade(cfg, "base")
    command.upgrade(cfg, "head")
    _HASHES["emp"], _HASHES["lead"] = hash_password(EMP_PW), hash_password(LEAD_PW)
    yield


@pytest.fixture(autouse=True)
def _fresh_data(_migrated_database):
    with get_sessionmaker()() as s:
        s.execute(text(f"TRUNCATE {APP_TABLES} RESTART IDENTITY CASCADE"))
        s.execute(text("ALTER SEQUENCE suggestion_ref_no_seq RESTART WITH 101"))
        seed_demo(s, _HASHES["emp"], _HASHES["lead"])
        s.commit()
    rate_limit.reset_all()
    yield


@pytest.fixture
def db():
    with get_sessionmaker()() as s:
        yield s


@pytest.fixture
def client():
    with TestClient(app) as c:
        yield c


def new_client() -> TestClient:
    return TestClient(app)


def login(client: TestClient, email: str, password: str | None = None) -> dict:
    pw = password or (LEAD_PW if "lead" in email else EMP_PW)
    r = client.post("/api/v1/auth/login", json={"email": email, "password": pw})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture
def emp(client):
    return login(client, EMPLOYEE)


@pytest.fixture
def lead(client):
    return login(client, LEAD)


# ---- lookups straight from the DB (test-only convenience) --------------------------------
def sug_id(db, ref: int):
    return db.scalar(select(Suggestion.id).where(Suggestion.ref_no == ref))


def project_id(db, code: str):
    return db.scalar(select(Project.id).where(Project.code == code))


def user_id(db, email: str):
    return db.scalar(select(User.id).where(User.email == email))


def valid_suggestion(project, **over) -> dict:
    body = dict(project_id=str(project), category="Performance", title="Lazy-load product images",
                description="Defer offscreen catalogue images using native lazy loading.",
                expected_improvement="Lower initial page weight on mobile.", reason="LCP regressed last sprint.")
    body.update(over)
    return body
