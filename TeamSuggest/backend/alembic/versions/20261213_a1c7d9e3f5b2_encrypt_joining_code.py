"""store recoverable encrypted joining code for Team Lead settings

Revision ID: a1c7d9e3f5b2
Revises: 9f4c1b2a6d8e
Create Date: 2026-12-13
"""
from alembic import op
import sqlalchemy as sa


revision = "a1c7d9e3f5b2"
down_revision = "9f4c1b2a6d8e"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("team_joining_codes", sa.Column("code_ciphertext", sa.String(length=200), nullable=True))


def downgrade() -> None:
    op.drop_column("team_joining_codes", "code_ciphertext")
