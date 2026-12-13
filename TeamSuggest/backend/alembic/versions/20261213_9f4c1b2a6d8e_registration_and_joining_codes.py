"""add registration and team joining code tables

Revision ID: 9f4c1b2a6d8e
Revises: 2d5b2f924556
Create Date: 2026-12-13
"""
from alembic import op
import sqlalchemy as sa


revision = "9f4c1b2a6d8e"
down_revision = "2d5b2f924556"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("teams", sa.Column("lead_user_id", sa.UUID(), nullable=True))
    op.execute(
        """
        UPDATE teams t
        SET lead_user_id = tm.user_id
        FROM team_memberships tm
        WHERE tm.team_id = t.id
          AND tm.role = 'TEAM_LEAD'
        """
    )
    op.create_unique_constraint("uq_teams_lead_user_id", "teams", ["lead_user_id"])
    op.create_index("ix_teams_lead_user_id", "teams", ["lead_user_id"], unique=False)
    op.create_foreign_key(
        "fk_teams_lead_user_id_users", "teams", "users",
        ["lead_user_id"], ["id"], ondelete="RESTRICT",
    )

    op.create_table(
        "team_joining_codes",
        sa.Column("id", sa.UUID(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("team_id", sa.UUID(), nullable=False),
        sa.Column("code_hash", sa.String(length=64), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("is_active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["team_id"], ["teams.id"], name="fk_team_joining_codes_team_id_teams",
                                ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_team_joining_codes")),
        sa.UniqueConstraint("code_hash", name="uq_team_joining_codes_code_hash"),
    )
    op.create_index("ix_team_joining_codes_team_active", "team_joining_codes", ["team_id", "is_active"], unique=False)
    op.create_index("ix_team_joining_codes_team_id", "team_joining_codes", ["team_id"], unique=False)

    op.create_table(
        "pending_employee_registrations",
        sa.Column("id", sa.UUID(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("email", sa.String(length=254), nullable=False),
        sa.Column("password_hash", sa.String(length=255), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_pending_employee_registrations")),
        sa.UniqueConstraint("email", name="uq_pending_employee_registrations_email"),
    )


def downgrade() -> None:
    op.drop_table("pending_employee_registrations")
    op.drop_index("ix_team_joining_codes_team_id", table_name="team_joining_codes")
    op.drop_index("ix_team_joining_codes_team_active", table_name="team_joining_codes")
    op.drop_table("team_joining_codes")
    op.drop_constraint("fk_teams_lead_user_id_users", "teams", type_="foreignkey")
    op.drop_index("ix_teams_lead_user_id", table_name="teams")
    op.drop_constraint("uq_teams_lead_user_id", "teams", type_="unique")
    op.drop_column("teams", "lead_user_id")
