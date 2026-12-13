"""Fail-closed target checks for database operations that reset test/demo data."""
from __future__ import annotations

from ipaddress import ip_address

from sqlalchemy.exc import ArgumentError
from sqlalchemy.engine import make_url


def _host(url: str) -> str:
    parsed = make_url(url)
    host = (parsed.host or "").lower()
    if host == "localhost":
        return "loopback"
    try:
        if host and ip_address(host).is_loopback:
            return "loopback"
    except ValueError:
        pass
    if host.endswith(".neon.tech"):
        host = host.replace("-pooler.", ".", 1)
    return host


def is_loopback_database(url: str) -> bool:
    try:
        host = make_url(url).host
    except (ArgumentError, TypeError):
        return False
    if not host:
        return False
    if host.lower() == "localhost":
        return True
    try:
        return ip_address(host).is_loopback
    except ValueError:
        return False


def validate_destructive_test_target(
    test_url: str,
    production_urls: tuple[str, ...],
    environment: str,
    production_branch_id: str | None,
    test_branch_id: str | None,
) -> None:
    if environment.lower() == "production":
        raise ValueError("test execution is disabled when ENVIRONMENT=production")

    try:
        test = make_url(test_url)
    except (ArgumentError, TypeError) as exc:
        raise ValueError("TEST_DATABASE_URL must be a valid PostgreSQL URL") from exc
    if test.get_backend_name() != "postgresql":
        raise ValueError("TEST_DATABASE_URL must target PostgreSQL")
    if not (test.database or "").endswith("_test"):
        raise ValueError('TEST_DATABASE_URL database name must end in "_test"')

    test_host = _host(test_url)
    for production_url in production_urls:
        if not production_url:
            continue
        try:
            production = make_url(production_url)
            production_host = _host(production_url)
        except (ArgumentError, TypeError) as exc:
            raise ValueError("configured production database URL is invalid") from exc

        same_host = test_host and test_host == production_host
        same_database = (
            same_host
            and (test.port or 5432) == (production.port or 5432)
            and test.database == production.database
        )
        same_remote_host = same_host and not is_loopback_database(test_url)
        if same_database or same_remote_host:
            raise ValueError("TEST_DATABASE_URL overlaps a configured production database endpoint")

    if test_host.endswith(".neon.tech"):
        if not production_branch_id or not test_branch_id:
            raise ValueError(
                "Neon test targets require NEON_PRODUCTION_BRANCH_ID and NEON_TEST_BRANCH_ID"
            )
        if production_branch_id.casefold() == test_branch_id.casefold():
            raise ValueError("Neon test branch must differ from NEON_PRODUCTION_BRANCH_ID")
