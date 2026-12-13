import type { SuggestionStatus } from '../../types/api';
import { STATUS_LABEL } from '../../utils/format';

const STYLE: Record<SuggestionStatus, { pill: string; dot: string }> = {
  PENDING: { pill: 'bg-warning-container text-on-warning-container border-warning/20', dot: 'bg-warning' },
  UNDER_REVIEW: { pill: 'bg-info-container text-on-info-container border-info/20', dot: 'bg-info' },
  APPROVED: { pill: 'bg-success-container text-on-success-container border-success/20', dot: 'bg-success' },
  REJECTED: { pill: 'bg-error-container text-on-error-container border-error/20', dot: 'bg-error' },
};

export function StatusBadge({ status, label }: { status: SuggestionStatus; label?: string }) {
  const s = STYLE[status];
  return (
    <span className={`inline-flex items-center justify-center gap-1.5 min-w-28 px-3 py-1 border rounded-full font-body text-body-sm font-semibold ${s.pill}`}>
      <span className={`w-1.5 h-1.5 rounded-full inline-block ${s.dot}`} aria-hidden="true" />
      {label ?? STATUS_LABEL[status]}
    </span>
  );
}

export function ReviewStateBadge({ needsReview }: { needsReview: boolean }) {
  return needsReview
    ? <span className="inline-flex items-center justify-center gap-1.5 min-w-28 px-3 py-1 border rounded-full font-body text-body-sm font-semibold bg-warning-container text-on-warning-container border-warning/20"><span className="w-1.5 h-1.5 rounded-full inline-block bg-warning" aria-hidden="true" />Needs review</span>
    : <span className="inline-flex items-center justify-center gap-1.5 min-w-28 px-3 py-1 border rounded-full font-body text-body-sm font-semibold bg-success-container text-on-success-container border-success/20"><span className="w-1.5 h-1.5 rounded-full inline-block bg-success" aria-hidden="true" />Up to date</span>;
}
