import uuid
from datetime import datetime, timedelta, timezone

import jwt
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.core.config import get_settings
from app.core.security import create_access_token
from app.main import app
from tests.conftest import EMPLOYEE, LEAD, LEAD_PW, login, new_client, user_id

COOKIE = get_settings().refresh_cookie_name


def test_login_success_returns_token_user_and_httponly_cookie(client):
    r = client.post("/api/v1/auth/login", json={"email": EMPLOYEE, "password": "demo1234"})
    assert r.status_code == 200
    body = r.json()
    assert body["token_type"] == "bearer" and body["expires_in"] == 15 * 60
    assert body["user"]["role"] == "EMPLOYEE" and body["user"]["team"]["name"] == "Frontend Team"
    assert "password" not in r.text and "hash" not in r.text
    cookie = r.headers["set-cookie"].lower()
    assert COOKIE in cookie and "httponly" in cookie and "path=/api/v1/auth" in cookie


def test_login_is_case_insensitive_on_email(client):
    r = client.post("/api/v1/auth/login", json={"email": EMPLOYEE.upper(), "password": "demo1234"})
    assert r.status_code == 200


def test_invalid_credentials_give_identical_response_for_wrong_password_and_unknown_user(client):
    a = client.post("/api/v1/auth/login", json={"email": EMPLOYEE, "password": "wrong-password"})
    b = client.post("/api/v1/auth/login", json={"email": "nobody@teamsuggest.demo", "password": "wrong-password"})
    assert a.status_code == b.status_code == 401
    assert a.json() == b.json()          # no user enumeration


def test_inactive_user_cannot_login(client, db):
    db.execute(text("UPDATE users SET is_active=false WHERE email=:e"), {"e": EMPLOYEE})
    db.commit()
    assert client.post("/api/v1/auth/login", json={"email": EMPLOYEE, "password": "demo1234"}).status_code == 401


def test_validation_error_never_echoes_the_password(client):
    r = client.post("/api/v1/auth/login", json={"email": "not-an-email", "password": "hunter2-secret"})
    assert r.status_code == 422
    assert "hunter2-secret" not in r.text and r.json()["error"]["code"] == "VALIDATION_ERROR"


def test_me_requires_a_token(client):
    r = client.get("/api/v1/auth/me")
    assert r.status_code == 401 and r.json()["error"]["code"] == "UNAUTHORIZED"


def test_me_returns_identity_from_valid_token(client, emp):
    r = client.get("/api/v1/auth/me", headers=emp)
    assert r.status_code == 200 and r.json()["email"] == EMPLOYEE


def _bearer(tok):
    return {"Authorization": f"Bearer {tok}"}


def test_token_validation_rejects_bad_tokens(client, db):
    s = get_settings()
    uid = user_id(db, EMPLOYEE)
    secret = s.jwt_secret.get_secret_value()
    now = datetime.now(timezone.utc)
    base = {"sub": str(uid), "jti": "x", "type": "access", "iss": s.jwt_issuer,
            "iat": int(now.timestamp()), "exp": int((now + timedelta(minutes=5)).timestamp())}
    good, _ = create_access_token(uid)
    bad = {
        "tampered": good[:-3] + ("AAA" if not good.endswith("AAA") else "BBB"),
        "expired": create_access_token(uid, now=now - timedelta(hours=1))[0],
        "wrong_secret": jwt.encode(base, "x" * 40, algorithm="HS256"),
        "alg_none": jwt.encode(base, key=None, algorithm="none"),
        "wrong_type": jwt.encode({**base, "type": "refresh"}, secret, algorithm="HS256"),
        "wrong_issuer": jwt.encode({**base, "iss": "evil"}, secret, algorithm="HS256"),
        "missing_sub": jwt.encode({k: v for k, v in base.items() if k != "sub"}, secret, algorithm="HS256"),
        "unknown_user": jwt.encode({**base, "sub": str(uuid.uuid4())}, secret, algorithm="HS256"),
        "garbage": "not.a.jwt",
    }
    for name, tok in bad.items():
        assert client.get("/api/v1/auth/me", headers=_bearer(tok)).status_code == 401, name
    assert client.get("/api/v1/auth/me", headers=_bearer(good)).status_code == 200


def test_deactivated_user_loses_access_immediately_even_with_valid_token(client, emp, db):
    db.execute(text("UPDATE users SET is_active=false WHERE email=:e"), {"e": EMPLOYEE})
    db.commit()
    assert client.get("/api/v1/auth/me", headers=emp).status_code == 401


def test_refresh_rotates_token_and_issues_new_access_token(client):
    login(client, EMPLOYEE)
    old = client.cookies.get(COOKIE)
    r = client.post("/api/v1/auth/refresh")
    assert r.status_code == 200 and r.json()["access_token"]
    assert client.cookies.get(COOKIE) != old
    assert client.get("/api/v1/auth/me", headers=_bearer(r.json()["access_token"])).status_code == 200


def test_refresh_without_cookie_is_rejected(client):
    assert client.post("/api/v1/auth/refresh").status_code == 401


def test_replayed_refresh_token_revokes_the_whole_family(client, db):
    login(client, EMPLOYEE)
    stolen = client.cookies.get(COOKIE)
    assert client.post("/api/v1/auth/refresh").status_code == 200      # legit rotation
    newest = client.cookies.get(COOKIE)
    # pretend the rotation happened a minute ago (outside the double-click grace window)
    db.execute(text("UPDATE refresh_tokens SET revoked_at = now() - interval '1 minute' WHERE revoked_at IS NOT NULL"))
    db.commit()
    attacker = new_client()
    r = attacker.post("/api/v1/auth/refresh", headers={"Cookie": f"{COOKIE}={stolen}"})
    assert r.status_code == 401
    # the legitimate (newest) token is now dead too -> forces re-login
    r2 = new_client().post("/api/v1/auth/refresh", headers={"Cookie": f"{COOKIE}={newest}"})
    assert r2.status_code == 401


def test_immediate_double_refresh_is_tolerated_without_killing_the_session(client):
    login(client, EMPLOYEE)
    first = client.cookies.get(COOKIE)
    assert client.post("/api/v1/auth/refresh").status_code == 200
    newest = client.cookies.get(COOKIE)
    r = new_client().post("/api/v1/auth/refresh", headers={"Cookie": f"{COOKIE}={first}"})
    assert r.status_code == 401 and r.json()["error"]["code"] == "REFRESH_RACE"   # replay still refused...
    assert "set-cookie" not in r.headers          # ...but the winner's fresh cookie must NOT be deleted
    assert new_client().post("/api/v1/auth/refresh", headers={"Cookie": f"{COOKIE}={newest}"}).status_code == 200  # ...session survives


def test_logout_revokes_refresh_token_and_clears_cookie(client):
    login(client, EMPLOYEE)
    raw = client.cookies.get(COOKIE)
    r = client.post("/api/v1/auth/logout")
    assert r.status_code == 204
    assert new_client().post("/api/v1/auth/refresh", headers={"Cookie": f"{COOKIE}={raw}"}).status_code == 401


def test_logout_is_idempotent_without_cookie(client):
    assert client.post("/api/v1/auth/logout").status_code == 204


def test_cookie_endpoints_reject_untrusted_origin(client):
    login(client, EMPLOYEE)
    assert client.post("/api/v1/auth/refresh", headers={"Origin": "https://evil.example"}).status_code == 403
    assert client.post("/api/v1/auth/logout", headers={"Origin": "https://evil.example"}).status_code == 403
    assert client.post("/api/v1/auth/refresh", headers={"Origin": "http://localhost:5173"}).status_code == 200


def test_login_lockout_after_repeated_failures_is_per_account_and_ip(client):
    for _ in range(5):
        assert client.post("/api/v1/auth/login", json={"email": EMPLOYEE, "password": "nope-nope"}).status_code == 401
    locked = client.post("/api/v1/auth/login", json={"email": EMPLOYEE, "password": "demo1234"})  # even correct pw
    assert locked.status_code == 429 and int(locked.headers["retry-after"]) > 0
    other = client.post("/api/v1/auth/login", json={"email": LEAD, "password": LEAD_PW})
    assert other.status_code == 200                                       # other accounts unaffected


def test_successful_login_resets_failure_counter(client):
    for _ in range(4):
        client.post("/api/v1/auth/login", json={"email": EMPLOYEE, "password": "nope-nope"})
    assert client.post("/api/v1/auth/login", json={"email": EMPLOYEE, "password": "demo1234"}).status_code == 200
    for _ in range(4):
        client.post("/api/v1/auth/login", json={"email": EMPLOYEE, "password": "nope-nope"})
    assert client.post("/api/v1/auth/login", json={"email": EMPLOYEE, "password": "demo1234"}).status_code == 200
