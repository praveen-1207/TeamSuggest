"""Config, HTTP hardening, AI module, seed script and migrations."""
import json
import logging

import httpx
import pytest
from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from pydantic import ValidationError
from sqlalchemy import inspect, text

from app.ai import AIDisabledError, AIProviderError, AIService
from app.core.config import Settings, get_settings, normalize_database_url
from app.db.base import Base
from app.db.provision import provision_user
from app.db.seed import main as seed_main
from app.db.session import get_engine
from app.models.enums import Role
from tests.conftest import alembic_cfg, login

BASE = dict(database_url="postgresql://u:p@h-pooler/db?sslmode=require", database_url_direct="postgresql://u:p@h/db?sslmode=require", jwt_secret="a" * 40)


# --------------------------------------------------------------------------- config
def test_database_url_normalisation_for_neon():
    assert normalize_database_url("postgresql://u:p@ep-x-pooler.eu.aws.neon.tech/db?sslmode=require") == \
        "postgresql+psycopg://u:p@ep-x-pooler.eu.aws.neon.tech/db?sslmode=require"
    assert normalize_database_url("postgres://u:p@h/db").startswith("postgresql+psycopg://")
    with pytest.raises(ValueError):
        normalize_database_url("mysql://u:p@h/db")


def test_settings_validation():
    with pytest.raises(ValidationError):
        Settings(**{**BASE, "jwt_secret": "short"})
    with pytest.raises(ValidationError):
        Settings(**{**BASE, "environment": "production", "jwt_secret": "change-me-" + "x" * 40, "cors_origins": "https://a.b"})
    with pytest.raises(ValidationError):
        Settings(**{**BASE, "environment": "production", "cors_origins": "*"})
    with pytest.raises(ValidationError):
        Settings(**{**BASE, "environment": "production", "cors_origins": "https://a.vercel.app"})
    s = Settings(**{**BASE, "environment": "production", "team_joining_code_encryption_key": "b" * 40,
                    "cors_origins": "https://a.vercel.app/, https://b.app"})
    assert s.cors_origins == ["https://a.vercel.app", "https://b.app"]
    assert s.cookie_secure_effective and s.cookie_samesite_effective == "lax" and not s.docs_enabled
    assert not Settings(**BASE).cookie_secure_effective


def test_secrets_never_appear_in_repr():
    s = Settings(**BASE, openrouter_api_key="sk-or-very-secret", ai_enabled=True, openrouter_model="m")
    assert "very-secret" not in repr(s) and "a" * 40 not in repr(s)


# --------------------------------------------------------------------------- http hardening
def test_security_headers_and_request_id(client):
    r = client.get("/health")
    assert r.headers["x-content-type-options"] == "nosniff" and r.headers["x-frame-options"] == "DENY"
    assert r.headers["x-request-id"]
    assert client.get("/api/v1/meta").headers["cache-control"] == "no-store"


def test_health_endpoints(client):
    root = client.get("/")
    assert root.status_code == 200
    assert root.json()["service"] == "teamsuggest-api"
    assert root.json()["health"] == "/health"
    assert client.get("/health").json()["status"] == "ok"
    assert client.get("/health/ready").json() == {"status": "ready", "checks": {"database": "ok", "migrations": "ok"}}


def test_oversized_body_is_rejected(client):
    r = client.post("/api/v1/auth/login", content=b"x" * (70 * 1024), headers={"content-type": "application/json"})
    assert r.status_code == 413 and r.json()["error"]["code"] == "PAYLOAD_TOO_LARGE"


def test_unknown_routes_and_methods_use_the_error_shape(client):
    assert client.get("/api/v1/nope").json()["error"]["code"] == "NOT_FOUND"
    assert client.delete("/api/v1/employee/projects").status_code == 405


def test_cors_allows_only_configured_origins(client):
    ok = client.options("/api/v1/auth/login", headers={"Origin": "http://localhost:5173",
                        "Access-Control-Request-Method": "POST"})
    bad = client.options("/api/v1/auth/login", headers={"Origin": "https://evil.example",
                         "Access-Control-Request-Method": "POST"})
    assert ok.headers.get("access-control-allow-origin") == "http://localhost:5173"
    assert ok.headers.get("access-control-allow-credentials") == "true"
    assert "access-control-allow-origin" not in bad.headers


def test_passwords_and_tokens_are_not_logged(client, caplog):
    with caplog.at_level(logging.DEBUG):
        client.post("/api/v1/auth/login", json={"email": "employee@teamsuggest.demo", "password": "wrong-pw-123"})
        h = login(client, "employee@teamsuggest.demo")
        client.get("/api/v1/auth/me", headers=h)
    text_ = caplog.text
    assert "wrong-pw-123" not in text_ and "demo1234" not in text_ and h["Authorization"].split()[1] not in text_


def test_password_hashes_are_argon2id_and_never_returned(db, client, emp):
    assert db.scalar(text("SELECT password_hash FROM users WHERE email='employee@teamsuggest.demo'")).startswith("$argon2id$")
    for path in ("/api/v1/auth/me", "/api/v1/employee/dashboard", "/api/v1/employee/profile"):
        assert "argon2" not in client.get(path, headers=emp).text


# --------------------------------------------------------------------------- AI (optional)
def _ai_settings(**kw):
    return Settings(**BASE, **kw)


def test_ai_is_disabled_by_default_and_app_has_no_ai_routes(client):
    assert not get_settings().ai_active
    with pytest.raises(AIDisabledError):
        AIService(get_settings()).complete([{"role": "user", "content": "hi"}])
    assert not [p for p in client.get("/openapi.json").json()["paths"] if "ai" in p.split("/")]


def test_ai_needs_flag_key_and_model():
    assert not _ai_settings(openrouter_api_key="k", openrouter_model="m").ai_active
    assert not _ai_settings(ai_enabled=True, openrouter_model="m").ai_active
    assert not _ai_settings(ai_enabled=True, openrouter_api_key="k").ai_active
    assert _ai_settings(ai_enabled=True, openrouter_api_key="k", openrouter_model="m").ai_active


def test_ai_success_uses_configured_model_and_bearer_key():
    seen = {}

    def handler(req: httpx.Request):
        seen.update(auth=req.headers["authorization"], body=json.loads(req.content), url=str(req.url))
        return httpx.Response(200, json={"choices": [{"message": {"content": "hello"}}]})

    svc = AIService(_ai_settings(ai_enabled=True, openrouter_api_key="sk-test", openrouter_model="vendor/some-model"),
                    transport=httpx.MockTransport(handler))
    assert svc.complete([{"role": "user", "content": "hi"}]) == "hello"
    assert seen["auth"] == "Bearer sk-test" and seen["body"]["model"] == "vendor/some-model"
    assert seen["url"] == "https://openrouter.ai/api/v1/chat/completions"


@pytest.mark.parametrize("handler", [
    lambda r: httpx.Response(500, text="boom sk-test"),
    lambda r: httpx.Response(200, json={"unexpected": True}),
    lambda r: httpx.Response(200, text="not json"),
    lambda r: (_ for _ in ()).throw(httpx.ReadTimeout("slow")),
])
def test_ai_failures_become_provider_error_without_leaking_key(handler):
    svc = AIService(_ai_settings(ai_enabled=True, openrouter_api_key="sk-test", openrouter_model="m"),
                    transport=httpx.MockTransport(handler))
    with pytest.raises(AIProviderError) as e:
        svc.complete([{"role": "user", "content": "hi"}])
    assert "sk-test" not in str(e.value)


# --------------------------------------------------------------------------- seed script
def test_seed_is_idempotent_and_refuses_production(db, monkeypatch, capsys):
    before = db.scalar(text("SELECT count(*) FROM suggestions")), db.scalar(text("SELECT count(*) FROM users"))
    assert seed_main([]) == 0
    assert (db.scalar(text("SELECT count(*) FROM suggestions")), db.scalar(text("SELECT count(*) FROM users"))) == before
    get_settings.cache_clear()
    monkeypatch.setenv("ENVIRONMENT", "production")
    monkeypatch.setenv("CORS_ORIGINS", "https://app.example.com")
    monkeypatch.setenv("JWT_SECRET", "Zk3pQ9vL1xR7mT5bN2cH8wY4fD6gJ0aSeUoIiKlMnPq")   # production-grade secret
    monkeypatch.setenv("DATABASE_URL", "postgresql://u:p@h/db?sslmode=require")        # production requires TLS
    try:
        assert seed_main([]) == 2
        assert seed_main(["--allow-production"]) == 2           # still needs explicit strong passwords
        assert seed_main(["--allow-production", "--reset"]) == 2
    finally:
        monkeypatch.undo()
        get_settings.cache_clear()
    assert db.scalar(text("SELECT count(*) FROM users")) == before[1]


def test_destructive_test_target_must_be_separate_from_production():
    from app.db.test_safety import validate_destructive_test_target

    prod = "postgresql://u:p@ep-prod-pooler.region.aws.neon.tech/neondb?sslmode=require"
    test = "postgresql://u:p@ep-prod.region.aws.neon.tech/teamsuggest_test?sslmode=require"
    with pytest.raises(ValueError, match="overlaps"):
        validate_destructive_test_target(test, (prod,), "test", "br-prod", "br-test")
    with pytest.raises(ValueError, match="must differ"):
        validate_destructive_test_target(
            "postgresql://u:p@ep-test.region.aws.neon.tech/teamsuggest_test?sslmode=require",
            (),
            "test",
            "br-same",
            "BR-SAME",
        )
    with pytest.raises(ValueError, match="require NEON_PRODUCTION_BRANCH_ID"):
        validate_destructive_test_target(
            "postgresql://u:p@ep-test.region.aws.neon.tech/teamsuggest_test?sslmode=require",
            (),
            "test",
            None,
            None,
        )
    with pytest.raises(ValueError, match="ENVIRONMENT=production"):
        validate_destructive_test_target(
            "postgresql://teamsuggest:localdevpw@127.0.0.1/teamsuggest_test",
            (),
            "production",
            None,
            None,
        )


def test_local_test_target_is_allowed_and_remote_reset_is_not():
    from app.db.test_safety import is_loopback_database, validate_destructive_test_target

    local = "postgresql://teamsuggest:localdevpw@127.0.0.1:5432/teamsuggest_test"
    validate_destructive_test_target(local, (), "development", None, None)
    assert is_loopback_database(local)
    assert not is_loopback_database("postgresql://u:p@ep-test.region.aws.neon.tech/neondb")


def test_seed_reset_refuses_remote_target_outside_production(monkeypatch, capsys):
    from app.db.seed import main as seed_main

    monkeypatch.setenv("ENVIRONMENT", "development")
    monkeypatch.setenv("DATABASE_URL", "postgresql://u:p@ep-test.region.aws.neon.tech/neondb")
    monkeypatch.setenv("JWT_SECRET", "a" * 48)
    get_settings.cache_clear()
    try:
        assert seed_main(["--reset"]) == 2
        assert "local loopback database" in capsys.readouterr().out
    finally:
        get_settings.cache_clear()


def test_seed_matches_the_documented_scenario(client):
    emp, lead = login(client, "employee@teamsuggest.demo"), login(client, "lead@teamsuggest.demo")
    assert [p["name"] for p in client.get("/api/v1/employee/projects", headers=emp).json()] == ["E-Commerce Application", "Chat Platform"]
    assert len(client.get("/api/v1/team-lead/projects", headers=lead).json()) == 3
    statuses = {s["status"] for s in client.get("/api/v1/team-lead/suggestions", headers=lead).json()["items"]}
    assert statuses == {"PENDING", "UNDER_REVIEW", "APPROVED", "REJECTED"}


# -------------------------------------------------------------------- account provisioning
def test_provision_user_is_explicit_and_never_overwrites_password(db):
    user_id, created = provision_user(
        db,
        email="Real.User@Example.com",
        employee_code="REAL-001",
        full_name="Real User",
        team_code="TEAM-FE",
        role=Role.EMPLOYEE,
        password="real-user-password",
        job_title="Engineer",
    )
    assert created
    assert db.execute(text("SELECT email FROM users WHERE id=:id"), {"id": user_id}).scalar_one() == "real.user@example.com"

    with pytest.raises(ValueError, match="existing password was not changed"):
        provision_user(
            db,
            email="real.user@example.com",
            employee_code="REAL-002",
            full_name="Duplicate",
            team_code="TEAM-FE",
            role=Role.EMPLOYEE,
            password="another-password",
        )


def test_provision_user_rejects_unknown_team_and_short_password(db):
    with pytest.raises(ValueError, match="at least 12 characters"):
        provision_user(
            db,
            email="short@example.com",
            employee_code="SHORT-001",
            full_name="Short Password",
            team_code="TEAM-FE",
            role=Role.EMPLOYEE,
            password="short",
        )
    with pytest.raises(ValueError, match="Team does not exist"):
        provision_user(
            db,
            email="unknown-team@example.com",
            employee_code="TEAM-001",
            full_name="Unknown Team",
            team_code="TEAM-NONE",
            role=Role.EMPLOYEE,
            password="unknown-team-password",
        )


# --------------------------------------------------------------------------- migrations
def test_models_match_migrations_no_drift():
    with get_engine().connect() as conn:
        diff = compare_metadata(MigrationContext.configure(conn, opts={"compare_type": True}), Base.metadata)
    assert diff == [], diff


def test_migration_downgrade_and_upgrade_roundtrip():
    cfg = alembic_cfg()
    command.downgrade(cfg, "base")
    assert "suggestions" not in inspect(get_engine()).get_table_names()
    command.upgrade(cfg, "head")
    assert {"users", "teams", "team_memberships", "projects", "project_assignments", "suggestions",
            "suggestion_reviews", "suggestion_status_history", "refresh_tokens"} <= set(inspect(get_engine()).get_table_names())
    with get_engine().begin() as c:                              # sequence recreated by the migration
        c.execute(text("ALTER SEQUENCE suggestion_ref_no_seq RESTART WITH 101"))
