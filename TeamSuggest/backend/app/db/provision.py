"""Explicit CLI provisioning for organization-managed users."""
from __future__ import annotations

import argparse
import getpass

from sqlalchemy import select

from app.core.security import hash_password
from app.models import Team, TeamMembership, User
from app.models.enums import Role


def provision_user(
    db,
    *,
    email: str,
    employee_code: str,
    full_name: str,
    team_code: str,
    role: Role,
    password: str,
    job_title: str | None = None,
) -> tuple[str, bool]:
    email = email.strip().lower()
    employee_code = employee_code.strip()
    full_name = full_name.strip()
    team_code = team_code.strip().upper()

    if len(password) < 12:
        raise ValueError("Password must be at least 12 characters")

    existing = db.scalar(select(User).where(User.email == email))
    if existing is not None:
        raise ValueError(f"User already exists: {email}; existing password was not changed")

    team = db.scalar(select(Team).where(Team.code == team_code))
    if team is None:
        raise ValueError(f"Team does not exist: {team_code}")

    code_owner = db.scalar(select(User).where(User.employee_code == employee_code))
    if code_owner is not None:
        raise ValueError(f"Employee code already exists: {employee_code}")

    user = User(
        email=email,
        employee_code=employee_code,
        full_name=full_name,
        job_title=job_title,
        password_hash=hash_password(password),
        is_active=True,
    )
    db.add(user)
    db.flush()
    db.add(TeamMembership(user_id=user.id, team_id=team.id, role=role))
    db.commit()
    return str(user.id), True


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--email", required=True)
    parser.add_argument("--employee-code", required=True)
    parser.add_argument("--full-name", required=True)
    parser.add_argument("--team-code", required=True)
    parser.add_argument("--role", required=True, choices=[role.value for role in Role])
    parser.add_argument("--job-title")
    parser.add_argument("--password-env", help="Environment variable containing a one-time password")
    args = parser.parse_args(argv)

    import os
    password = os.environ.get(args.password_env) if args.password_env else getpass.getpass("Password: ")
    if not password:
        print("Password is required.")
        return 2

    from app.db.session import get_sessionmaker

    try:
        with get_sessionmaker()() as db:
            user_id, _ = provision_user(
                db,
                email=args.email,
                employee_code=args.employee_code,
                full_name=args.full_name,
                team_code=args.team_code,
                role=Role(args.role),
                password=password,
                job_title=args.job_title,
            )
    except ValueError as exc:
        print(str(exc))
        return 2

    print(f"Provisioned active user {args.email.strip().lower()} (id={user_id}).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
