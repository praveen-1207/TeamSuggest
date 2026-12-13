"""Deployment hardening: spoof-proof client IP, lockout, production config guards, health/readiness, DB outage."""
import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError
from sqlalchemy.exc import OperationalError

from app.core import client_ip as client_ip_mod
from app.core.config import Settings, get_settings
from app.main import app
from tests.conftest import EMPLOYEE, LEAD, LEAD_PW

BASE = dict(database_url="postgresql://u:p@h-pooler/db?sslmode=require", database_url_direct="postgresql://u:p@h/db?sslmode=require", jwt_secret="a" * 40)
PROD = dict(BASE, environment="production", cors_origins="https://app.example.com")


@pytest.fixture
def hops(monkeypatch):
    """Run a block with TRUSTED_PROXY_HOPS=n (settings are cached, so clear around it)."""
    def set_hops(n: int):
        monkeypatch.setenv("TRUSTED_PROXY_HOPS", str(n))
        get_settings.cache_clear()
    yield set_hops
    monkeypatch.delenv("TRUSTED_PROXY_HOPS", raising=False)
    get_settings.cache_clear()


class _Req:
    def __init__(self, xff=None, peer="10.0.0.1"):
        self.headers = {"x-forwarded-for": xff} if xff is not None else {}
        self.client = type("C", (), {"host": peer})()


# ----------------------------------------------------------------------------- client ip
def test_client_ip_ignores_forwarded_header_when_no_proxy_is_trusted():
    assert client_ip_mod.client_ip(_Req("6.6.6.6")) == "10.0.0.1"


def test_client_ip_reads_from_the_right_so_client_spoofing_is_ignored(hops):
    hops(2)   # e.g. Vercel -> Render: "<client set by Vercel>, <vercel egress appended by Render>"
    assert client_ip_mod.client_ip(_Req("203.0.113.7, 76.76.21.9")) == "203.0.113.7"
    # attacker prepends garbage on the left: the trusted entries on the right still win
    assert client_ip_mod.client_ip(_Req("6.6.6.6, 5.5.5.5, 203.0.113.7, 76.76.21.9")) == "203.0.113.7"


def test_client_ip_falls_back_to_peer_when_header_is_too_short(hops):
    hops(2)
    assert client_ip_mod.client_ip(_Req("6.6.6.6")) == "10.0.0.1"
    assert client_ip_mod.client_ip(_Req(None)) == "10.0.0.1"


# ----------------------------------------------------------------------------- lockout vs. spoofing
def test_lockout_cannot_be_bypassed_by_rotating_spoofed_forwarded_for_headers(client):
    """The exact attack found in the audit: 7 wrong guesses from 'different' IPs, then the right password."""
    for i in range(1, 8):
        r = client.post("/api/v1/auth/login", json={"email": EMPLOYEE, "password": "wrong-guess"},
                        headers={"X-Forwarded-For": f"203.0.113.{i}"})
        assert r.status_code in (401, 429)
    ok = client.post("/api/v1/auth/login", json={"email": EMPLOYEE, "password": "demo1234"},
                     headers={"X-Forwarded-For": "203.0.113.99"})
    assert ok.status_code == 429


def test_email_wide_cap_holds_even_when_the_ip_is_trusted_and_rotating(client, hops):
    hops(1)   # an IP that IS trusted but different each time (e.g. a botnet): per-email cap still applies
    for i in range(10):
        client.post("/api/v1/auth/login", json={"email": LEAD, "password": "nope-nope"}, headers={"X-Forwarded-For": f"198.51.100.{i}"})
    r = client.post("/api/v1/auth/login", json={"email": LEAD, "password": LEAD_PW}, headers={"X-Forwarded-For": "198.51.100.200"})
    assert r.status_code == 429 and int(r.headers["retry-after"]) > 0
    other = client.post("/api/v1/auth/login", json={"email": EMPLOYEE, "password": "demo1234"}, headers={"X-Forwarded-For": "198.51.100.201"})
    assert other.status_code == 200          # other accounts unaffected


# ----------------------------------------------------------------------------- production config guards
def test_production_requires_explicit_https_cors_and_tls_database():
    Settings(**PROD)                                                              # baseline is valid
    with pytest.raises(ValidationError, match="CORS_ORIGINS"):
        Settings(**{k: v for k, v in PROD.items() if k != "cors_origins"})        # dev default must not leak into prod
    with pytest.raises(ValidationError, match="https"):
        Settings(**{**PROD, "cors_origins": "http://app.example.com"})
    with pytest.raises(ValidationError, match="https"):
        Settings(**{**PROD, "cors_origins": "https://ok.example.com,http://localhost:5173"})
    with pytest.raises(ValidationError, match="sslmode"):
        Settings(**{**PROD, "database_url": "postgresql://u:p@h/db"})
    with pytest.raises(ValidationError, match="sslmode"):
        Settings(**{**PROD, "database_url": "postgresql://u:p@h/db?sslmode=disable"})
    Settings(**{**PROD, "database_url": "postgresql://u:p@h-pooler/db?sslmode=verify-full"})
    with pytest.raises(ValidationError, match="DATABASE_URL_DIRECT"):
        Settings(**{k: v for k, v in PROD.items() if k != "database_url_direct"})
    with pytest.raises(ValidationError, match="non-pooler"):
        Settings(**{**PROD, "database_url_direct": "postgresql://u:p@h-pooler/db?sslmode=require"})
    with pytest.raises(ValidationError, match="DATABASE_URL_DIRECT.*sslmode"):
        Settings(**{**PROD, "database_url_direct": "postgresql://u:p@h/db"})
    with pytest.raises(ValidationError, match="Secure"):
        Settings(**{**PROD, "cookie_samesite": "none", "cookie_secure": False})
    with pytest.raises(ValidationError):
        Settings(**{**BASE, "trusted_proxy_hops": 9})




def test_cookie_csrf_guard_rejects_missing_or_untrusted_origin_in_production(monkeypatch):
    from starlette.requests import Request
    from app.api import deps as deps_mod
    production = Settings(**PROD)
    monkeypatch.setattr(deps_mod, "get_settings", lambda: production)
    def request(headers):
        return Request({"type": "http", "method": "POST", "path": "/api/v1/auth/refresh", "headers": [(k.lower().encode(), v.encode()) for k, v in headers.items()], "query_string": b"", "server": ("test", 443), "client": ("127.0.0.1", 1234), "scheme": "https"})
    from app.core.errors import Forbidden
    with pytest.raises(Forbidden, match="Origin required"):
        deps_mod.enforce_trusted_origin(request({}))
    with pytest.raises(Forbidden, match="Untrusted origin"):
        deps_mod.enforce_trusted_origin(request({"Origin": "https://attacker.example"}))
    deps_mod.enforce_trusted_origin(request({"Origin": "https://app.example.com"}))
    deps_mod.enforce_trusted_origin(request({"Referer": "https://app.example.com/account"}))


def test_development_defaults_stay_convenient():
    s = Settings(**BASE)
    assert s.cors_origins == ["http://localhost:5173"] and s.trusted_proxy_hops == 0


# ----------------------------------------------------------------------------- health / readiness
def test_liveness_reports_service_status_without_touching_the_db(client):
    body = client.get("/health").json()
    assert body["status"] == "ok" and body["service"] == "teamsuggest-api" and body["uptime_seconds"] >= 0


def test_readiness_verifies_database_and_migrations(client):
    r = client.get("/health/ready")
    assert r.status_code == 200 and r.json() == {"status": "ready", "checks": {"database": "ok", "migrations": "ok"}}


def test_readiness_fails_when_migrations_are_not_at_head(client, monkeypatch):
    monkeypatch.setattr("app.core.health.expected_head", lambda: "ffffffffffff")
    r = client.get("/health/ready")
    assert r.status_code == 503 and r.json()["checks"] == {"database": "ok", "migrations": "outdated"}


def test_readiness_fails_without_leaking_details_when_database_is_down(client, monkeypatch):
    def boom(*a, **k):
        raise OperationalError("SELECT 1", {}, Exception("connection to server at 'ep-secret-host.neon.tech' refused"))
    monkeypatch.setattr("app.core.health.get_engine", lambda: type("E", (), {"connect": staticmethod(boom)})())
    r = client.get("/health/ready")
    assert r.status_code == 503 and r.json()["checks"]["database"] == "failed"
    assert "neon" not in r.text and "refused" not in r.text


# ----------------------------------------------------------------------------- database outage -> retryable 503
def test_database_outage_during_a_request_is_a_503_not_a_500(emp, monkeypatch):
    def boom(*a, **k):
        raise OperationalError("SELECT", {}, Exception("server closed the connection unexpectedly host=ep-x.neon.tech"))
    monkeypatch.setattr("app.repositories.users.get_principal", boom)
    with TestClient(app, raise_server_exceptions=False) as c:
        r = c.get("/api/v1/employee/projects", headers=emp)
    assert r.status_code == 503 and r.json()["error"]["code"] == "DB_UNAVAILABLE" and r.headers["retry-after"] == "5"
    assert "neon" not in r.text and "closed the connection" not in r.text


def test_new_connections_are_retried_with_backoff(monkeypatch):
    import psycopg
    from sqlalchemy import text
    from app.db import session as session_mod
    calls, real = {"n": 0}, psycopg.connect

    def flaky(*a, **k):
        calls["n"] += 1
        if calls["n"] < 3:
            raise psycopg.OperationalError("connection refused (compute waking up)")
        return real(*a, **k)

    sleeps = []
    monkeypatch.setattr(psycopg, "connect", flaky)
    monkeypatch.setattr(session_mod.time, "sleep", lambda s: sleeps.append(s))
    session_mod.get_engine.cache_clear()
    try:
        with session_mod.get_engine().connect() as conn:
            assert conn.execute(text("SELECT 1")).scalar() == 1
        assert calls["n"] == 3 and sleeps == [0.5, 1.0]
        monkeypatch.setattr(psycopg, "connect", lambda *a, **k: (_ for _ in ()).throw(psycopg.OperationalError("down")))
        session_mod.get_engine.cache_clear()
        with pytest.raises(OperationalError):                      # gives up after the configured attempts
            session_mod.get_engine().connect()
    finally:
        monkeypatch.undo()
        session_mod.get_engine.cache_clear()
