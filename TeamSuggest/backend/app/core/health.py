"""Liveness / readiness checks. Responses never include hostnames, URLs, versions of the DB or error text."""
from __future__ import annotations

import time
from functools import lru_cache
from pathlib import Path

from alembic.config import Config
from alembic.script import ScriptDirectory
from sqlalchemy import text

from app.db.session import get_engine

STARTED = time.monotonic()
VERSION = "1.0.0"


@lru_cache
def expected_head() -> str:
    base = Path(__file__).resolve().parents[2]
    cfg = Config(str(base / "alembic.ini"))
    cfg.set_main_option("script_location", str(base / "alembic"))
    return ScriptDirectory.from_config(cfg).get_current_head()


def liveness() -> dict:
    return {"status": "ok", "service": "teamsuggest-api", "version": VERSION,
            "uptime_seconds": int(time.monotonic() - STARTED)}


def readiness() -> tuple[bool, dict]:
    """(ready, body). Verifies a real round-trip to the database AND that migrations are at head."""
    checks = {"database": "failed", "migrations": "unknown"}
    try:
        with get_engine().connect() as conn:
            conn.execute(text("SELECT 1"))
            checks["database"] = "ok"
            try:
                current = conn.execute(text("SELECT version_num FROM alembic_version")).scalar()
            except Exception:
                current = None
            checks["migrations"] = "ok" if current == expected_head() else "outdated"
    except Exception:
        pass
    ready = checks["database"] == "ok" and checks["migrations"] == "ok"
    return ready, {"status": "ready" if ready else "not_ready", "checks": checks}
