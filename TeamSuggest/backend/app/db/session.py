from __future__ import annotations

import logging
import time
from collections.abc import Iterator
from functools import lru_cache

from sqlalchemy import Engine, create_engine, event
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import get_settings

log = logging.getLogger("teamsuggest.db")


@lru_cache
def get_engine() -> Engine:
    s = get_settings()
    url = make_url(s.database_url)
    connect_args: dict = {"connect_timeout": s.db_connect_timeout}
    # Neon's pooled endpoint ("-pooler") is PgBouncer in transaction mode: no server-side prepared stmts.
    if url.host and "-pooler" in url.host:
        connect_args["prepare_threshold"] = None
    engine = create_engine(
        url,
        pool_size=s.db_pool_size,
        max_overflow=s.db_max_overflow,
        pool_pre_ping=True,   # Neon scales to zero; dead idle connections are replaced transparently
        pool_recycle=300,
        connect_args=connect_args,
    )

    @event.listens_for(engine, "do_connect")
    def _connect_with_retry(dialect, conn_rec, cargs, cparams):
        """A suspended Neon compute can refuse/stall the first connection while it wakes up: retry with back-off."""
        dbapi = dialect.loaded_dbapi
        for attempt in range(1, s.db_connect_retries + 1):
            try:
                return dbapi.connect(*cargs, **cparams)
            except dbapi.OperationalError:
                if attempt == s.db_connect_retries:
                    raise
                log.warning("db_connect_retry attempt=%d/%d", attempt, s.db_connect_retries)
                time.sleep(0.5 * 2 ** (attempt - 1))

    return engine


@lru_cache
def get_sessionmaker() -> sessionmaker[Session]:
    return sessionmaker(bind=get_engine(), expire_on_commit=False)


def get_db() -> Iterator[Session]:
    """FastAPI dependency. Services own commit/rollback; we only guarantee close."""
    db = get_sessionmaker()()
    try:
        yield db
    finally:
        db.close()
