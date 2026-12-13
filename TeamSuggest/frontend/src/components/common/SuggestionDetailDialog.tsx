import { Dialog } from './Dialog';
import { ErrorState, LoadingBlock } from './Feedback';
import { StatusBadge } from './StatusBadge';
import { Button } from './Button';
import { errorMessage } from '../../services/api';
import type { SuggestionDetail } from '../../types/api';
import { fmtDateTime, STATUS_LABEL } from '../../utils/format';
import type { UseQueryResult } from '@tanstack/react-query';

const Label = ({ children }: { children: string }) => <span className="font-label text-label-sm text-on-surface-variant uppercase block mb-1">{children}</span>;

/** Read-only detail incl. Team Lead remarks and the full status audit trail (employee tracking view). */
export function SuggestionDetailDialog({ id, query, onClose }: { id: string | null; query: UseQueryResult<SuggestionDetail>; onClose: () => void }) {
  const d = query.data;
  const lastRemark = d ? [...d.reviews].reverse().find((r) => r.remarks) : undefined;
  return (
    <Dialog open={!!id} onClose={onClose} wide eyebrow={d?.ref ?? '…'} title={d?.title ?? 'Suggestion details'}
      footer={<Button variant="outline" onClick={onClose}>Close</Button>}>
      {query.isLoading && <LoadingBlock label="LOADING DETAILS" />}
      {query.isError && <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} />}
      {d && (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-4 border-b border-rule-gray pb-4">
            <div><Label>Project</Label><span className="font-body text-body-md text-ink font-bold">{d.project.name}</span></div>
            <div><Label>Status</Label><StatusBadge status={d.status} /></div>
          </div>
          <div><Label>Detailed Description</Label><p className="font-body text-body-md text-ink whitespace-pre-wrap break-words">{d.description}</p></div>
          <div><Label>Expected Improvement</Label><p className="font-body text-body-md text-ink break-words">{d.expected_improvement}</p></div>
          <div><Label>Reason</Label><p className="font-body text-body-md text-ink break-words">{d.reason}</p></div>
          <div className="border border-rule-gray bg-surface-container-low rounded-md p-4">
            <Label>Team Lead Remarks</Label>
            {lastRemark
              ? <><p className="font-body text-body-md text-ink break-words">{lastRemark.remarks}</p>
                  <span className="font-label text-label-sm text-olive-ink uppercase block mt-2">— {lastRemark.reviewer.full_name} · {fmtDateTime(lastRemark.created_at)}</span></>
              : <p className="font-body text-body-sm text-on-surface-variant">No remarks yet. A Team Lead will review this suggestion.</p>}
          </div>
          <div>
            <Label>Status History</Label>
            <ol className="border border-rule-gray rounded-md divide-y divide-rule-gray">
              {d.history.map((h, i) => (
                <li key={i} className="px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-label text-label-sm text-ink uppercase">
                    {h.from_status ? `${STATUS_LABEL[h.from_status]} → ` : 'SUBMITTED → '}{STATUS_LABEL[h.to_status]}
                  </span>
                  <span className="font-label text-label-sm text-on-surface-variant tabular-nums">{h.changed_by.full_name} · {fmtDateTime(h.created_at)}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}
    </Dialog>
  );
}
