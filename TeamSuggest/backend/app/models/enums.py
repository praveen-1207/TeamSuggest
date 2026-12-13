from enum import StrEnum


class Role(StrEnum):
    EMPLOYEE = "EMPLOYEE"
    TEAM_LEAD = "TEAM_LEAD"


class SuggestionStatus(StrEnum):
    PENDING = "PENDING"
    UNDER_REVIEW = "UNDER_REVIEW"
    APPROVED = "APPROVED"
    REJECTED = "REJECTED"


# Source of truth for the 7 categories that appear across the Stitch screens.
CATEGORIES: tuple[str, ...] = (
    "UX / Accessibility", "Performance", "UI Polish", "Architecture",
    "Layout", "Data Export", "Reliability",
)

# Allowed status transitions (server-enforced). APPROVED / REJECTED are terminal.
TRANSITIONS: dict[SuggestionStatus, frozenset[SuggestionStatus]] = {
    SuggestionStatus.PENDING: frozenset({SuggestionStatus.UNDER_REVIEW, SuggestionStatus.APPROVED,
                                         SuggestionStatus.REJECTED}),
    SuggestionStatus.UNDER_REVIEW: frozenset({SuggestionStatus.APPROVED, SuggestionStatus.REJECTED}),
    SuggestionStatus.APPROVED: frozenset(),
    SuggestionStatus.REJECTED: frozenset(),
}
DECISION_STATUSES = frozenset({SuggestionStatus.APPROVED, SuggestionStatus.REJECTED})
