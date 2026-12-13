import type { SuggestionStatus } from '../../types/api';
import { STATUS_LABEL } from '../../utils/format';

// Exact colour pairings from the Stitch `badge()` helper (identical on every screen).
const STYLE: Record<SuggestionStatus, { pill: string; dot: string }> = {
  PENDING: { pill: 'bg-warning-container text-on-warning-container border-warning', dot: 'bg-warning' },
  UNDER_REVIEW: { pill: 'bg-info-container text-on-info-container border-info', dot: 'bg-info' },
  APPROVED: { pill: 'bg-success-container text-on-success-container border-success', dot: 'bg-success' },
  REJECTED: { pill: 'bg-error-container text-on-error-container border-error', dot: 'bg-error' },
};

export function StatusBadge({ status, label }: { status: SuggestionStatus; label?: string }) {
  const s = STYLE[status];
  return (
    <span className={`inline-flex items-center justify-center gap-1.5 w-32 py-1 border rounded-full font-label text-label-sm uppercase ${s.pill}`}>
      <span className={`w-1.5 h-1.5 rounded-full inline-block ${s.dot}`} aria-hidden="true" />
      {label ?? STATUS_LABEL[status]}
    </span>
  );
}

/** Project-level "NEEDS REVIEW / SETTLED" pill used on the Team Lead dashboard. */
export function ReviewStateBadge({ needsReview }: { needsReview: boolean }) {
  return needsReview
    ? <span className="inline-flex items-center justify-center gap-1.5 w-32 py-1 border rounded-full font-label text-label-sm uppercase bg-warning-container text-on-warning-container border-warning"><span className="w-1.5 h-1.5 rounded-full inline-block bg-warning" aria-hidden="true" />NEEDS REVIEW</span>
    : <span className="inline-flex items-center justify-center gap-1.5 w-32 py-1 border rounded-full font-label text-label-sm uppercase bg-success-container text-on-success-container border-success"><span className="w-1.5 h-1.5 rounded-full inline-block bg-success" aria-hidden="true" />SETTLED</span>;
}
