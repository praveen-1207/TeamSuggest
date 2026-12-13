"""SQLAlchemy 2.x models.

Integrity rules enforced by the database itself (not just by services):
  * a user belongs to exactly one team                      (uq team_memberships.user_id)
  * a project assignment can only link a project and a user of the SAME team (composite FKs)
  * a suggestion's project and submitter must belong to the suggestion's team (composite FKs)
  * review remarks are mandatory for APPROVED / REJECTED     (check constraint)
"""
from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import (Boolean, CheckConstraint, DateTime, Enum, ForeignKey, ForeignKeyConstraint,
                        Index, Integer, Sequence, String, Text, UniqueConstraint, func, text)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.enums import Role, SuggestionStatus

_uuid_pk = dict(primary_key=True, default=uuid.uuid4, server_default=text("gen_random_uuid()"))


def _enum(e, name):
    return Enum(e, name=name, native_enum=False, length=20, create_constraint=True,
                values_callable=lambda x: [m.value for m in x])


class Team(Base):
    __tablename__ = "teams"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), **_uuid_pk)
    code: Mapped[str] = mapped_column(String(20), unique=True)
    name: Mapped[str] = mapped_column(String(100), unique=True)
    description: Mapped[str | None] = mapped_column(Text)
    lead_user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"), unique=True, index=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class TeamJoiningCode(Base):
    __tablename__ = "team_joining_codes"
    __table_args__ = (
        UniqueConstraint("code_hash", name="uq_team_joining_codes_code_hash"),
        Index("ix_team_joining_codes_team_active", "team_id", "is_active"),
    )
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), **_uuid_pk)
    team_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("teams.id", ondelete="CASCADE"), index=True)
    code_hash: Mapped[str] = mapped_column(String(64))
    code_ciphertext: Mapped[str | None] = mapped_column(String(200))
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    is_active: Mapped[bool] = mapped_column(Boolean, server_default=text("true"), default=True)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class User(Base):
    __tablename__ = "users"
    __table_args__ = (CheckConstraint("email = lower(email)", name="email_lowercase"),)
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), **_uuid_pk)
    email: Mapped[str] = mapped_column(String(254), unique=True)
    employee_code: Mapped[str] = mapped_column(String(20), unique=True)
    full_name: Mapped[str] = mapped_column(String(100))
    job_title: Mapped[str | None] = mapped_column(String(100))
    profile_note: Mapped[str | None] = mapped_column(String(200))
    password_hash: Mapped[str] = mapped_column(String(255))
    is_active: Mapped[bool] = mapped_column(Boolean, server_default=text("true"), default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(),
                                                 onupdate=func.now())


class PendingEmployeeRegistration(Base):
    __tablename__ = "pending_employee_registrations"
    __table_args__ = (
        UniqueConstraint("email", name="uq_pending_employee_registrations_email"),
    )
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), **_uuid_pk)
    email: Mapped[str] = mapped_column(String(254))
    password_hash: Mapped[str] = mapped_column(String(255))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class TeamMembership(Base):
    __tablename__ = "team_memberships"
    __table_args__ = (
        UniqueConstraint("user_id", name="uq_team_memberships_user_id"),      # one team per user
        UniqueConstraint("user_id", "team_id", name="uq_team_memberships_user_team"),  # composite-FK target
        Index("ix_team_memberships_team_role", "team_id", "role"),
    )
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), **_uuid_pk)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    team_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("teams.id", ondelete="RESTRICT"))
    role: Mapped[Role] = mapped_column(_enum(Role, "membership_role"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    user: Mapped[User] = relationship()
    team: Mapped[Team] = relationship()


class Project(Base):
    __tablename__ = "projects"
    __table_args__ = (
        UniqueConstraint("team_id", "code", name="uq_projects_team_code"),
        UniqueConstraint("team_id", "name", name="uq_projects_team_name"),
        UniqueConstraint("id", "team_id", name="uq_projects_id_team"),        # composite-FK target
    )
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), **_uuid_pk)
    team_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("teams.id", ondelete="RESTRICT"), index=True)
    code: Mapped[str] = mapped_column(String(20))
    name: Mapped[str] = mapped_column(String(120))
    category: Mapped[str | None] = mapped_column(String(60))
    description: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class ProjectAssignment(Base):
    __tablename__ = "project_assignments"
    __table_args__ = (
        ForeignKeyConstraint(["project_id", "team_id"], ["projects.id", "projects.team_id"],
                             name="fk_assignment_project_team", ondelete="CASCADE"),
        ForeignKeyConstraint(["user_id", "team_id"], ["team_memberships.user_id", "team_memberships.team_id"],
                             name="fk_assignment_member_team", ondelete="CASCADE"),
        Index("ix_project_assignments_user", "user_id"),
    )
    project_id: Mapped[uuid.UUID] = mapped_column(primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(primary_key=True)
    team_id: Mapped[uuid.UUID] = mapped_column()
    assigned_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


suggestion_ref_seq = Sequence("suggestion_ref_no_seq", start=101, metadata=Base.metadata)


class Suggestion(Base):
    __tablename__ = "suggestions"
    __table_args__ = (
        ForeignKeyConstraint(["project_id", "team_id"], ["projects.id", "projects.team_id"],
                             name="fk_suggestion_project_team", ondelete="RESTRICT"),
        ForeignKeyConstraint(["submitted_by", "team_id"], ["team_memberships.user_id", "team_memberships.team_id"],
                             name="fk_suggestion_submitter_team", ondelete="RESTRICT"),
        CheckConstraint("length(btrim(title)) >= 5", name="title_min_len"),
        CheckConstraint("length(btrim(description)) >= 15", name="description_min_len"),
        Index("ix_suggestions_team_status_created", "team_id", "status", "created_at"),
        Index("ix_suggestions_submitter_created", "submitted_by", "created_at"),
        Index("ix_suggestions_project_status", "project_id", "status"),
    )
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), **_uuid_pk)
    ref_no: Mapped[int] = mapped_column(Integer, suggestion_ref_seq, server_default=suggestion_ref_seq.next_value(),
                                        unique=True)
    project_id: Mapped[uuid.UUID] = mapped_column()
    team_id: Mapped[uuid.UUID] = mapped_column()
    submitted_by: Mapped[uuid.UUID] = mapped_column()
    category: Mapped[str] = mapped_column(String(40))
    title: Mapped[str] = mapped_column(String(120))
    description: Mapped[str] = mapped_column(String(500))
    expected_improvement: Mapped[str] = mapped_column(String(250))
    reason: Mapped[str] = mapped_column(String(250))
    status: Mapped[SuggestionStatus] = mapped_column(_enum(SuggestionStatus, "suggestion_status"),
                                                     default=SuggestionStatus.PENDING,
                                                     server_default=SuggestionStatus.PENDING.value)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(),
                                                 onupdate=func.now())

    project: Mapped[Project] = relationship(
        primaryjoin="Suggestion.project_id == Project.id", foreign_keys=[project_id], viewonly=True)
    submitter: Mapped[User] = relationship(
        primaryjoin="Suggestion.submitted_by == User.id", foreign_keys=[submitted_by], viewonly=True)
    reviews: Mapped[list[SuggestionReview]] = relationship(
        back_populates="suggestion", order_by="SuggestionReview.created_at")
    history: Mapped[list[SuggestionStatusHistory]] = relationship(
        back_populates="suggestion", order_by="SuggestionStatusHistory.created_at")

    @property
    def ref(self) -> str:
        return f"SUG-{self.ref_no}"


class SuggestionReview(Base):
    __tablename__ = "suggestion_reviews"
    __table_args__ = (
        CheckConstraint("action IN ('UNDER_REVIEW','APPROVED','REJECTED')", name="action_valid"),
        CheckConstraint("action = 'UNDER_REVIEW' OR length(btrim(remarks)) >= 5", name="decision_needs_remarks"),
        Index("ix_suggestion_reviews_suggestion_created", "suggestion_id", "created_at"),
    )
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), **_uuid_pk)
    suggestion_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("suggestions.id", ondelete="RESTRICT"))
    reviewer_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), index=True)
    action: Mapped[SuggestionStatus] = mapped_column(_enum(SuggestionStatus, "review_action"))
    remarks: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    suggestion: Mapped[Suggestion] = relationship(back_populates="reviews")
    reviewer: Mapped[User] = relationship()


class SuggestionStatusHistory(Base):
    __tablename__ = "suggestion_status_history"
    __table_args__ = (Index("ix_status_history_suggestion_created", "suggestion_id", "created_at"),)
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), **_uuid_pk)
    suggestion_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("suggestions.id", ondelete="RESTRICT"))
    from_status: Mapped[SuggestionStatus | None] = mapped_column(_enum(SuggestionStatus, "history_from_status"))
    to_status: Mapped[SuggestionStatus] = mapped_column(_enum(SuggestionStatus, "history_to_status"))
    changed_by: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    review_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("suggestion_reviews.id", ondelete="RESTRICT"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    suggestion: Mapped[Suggestion] = relationship(back_populates="history")
    actor: Mapped[User] = relationship()


class RefreshToken(Base):
    __tablename__ = "refresh_tokens"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), **_uuid_pk)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    family_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), index=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
