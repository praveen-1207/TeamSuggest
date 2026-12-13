import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Alert, EmptyState, ErrorState, LoadingBlock } from '../../components/common/Feedback';
import { Dialog } from '../../components/common/Dialog';
import { Button } from '../../components/common/Button';
import { StatusBadge } from '../../components/common/StatusBadge';
import { useChangeStatus, useLeadSuggestion, useLeadSuggestions } from '../../hooks/queries';
import { errorMessage } from '../../services/api';
import type { SuggestionStatus, SuggestionSummary } from '../../types/api';
import { fmtDate, fmtDateTime, STATUS_LABEL } from '../../utils/format';

const MIN_REMARKS = 5;
const isOpen = (s: SuggestionStatus) => s === 'PENDING' || s === 'UNDER_REVIEW';
const Label = ({ children }: { children: string }) => <span className="font-label text-label-sm text-on-surface-variant uppercase block mb-1">{children}</span>;

/** Open items first, then settled ones; newest first inside each group. */
function orderQueue(items: SuggestionSummary[]) {
  return [...items].sort((a, b) => Number(isOpen(b.status)) - Number(isOpen(a.status)) || b.created_at.localeCompare(a.created_at));
}

export default function SuggestionReviewPage() {
  const { suggestionId } = useParams();
  const navigate = useNavigate();
  const queue = useLeadSuggestions({ page_size: 100 });
  const ordered = useMemo(() => orderQueue(queue.data?.items ?? []), [queue.data]);

  // No id in the URL -> land on the first open item (or the first item).
  useEffect(() => {
    if (!suggestionId && ordered.length) navigate(`/lead/review/${ordered[0]!.id}`, { replace: true });
  }, [suggestionId, ordered, navigate]);

  const detail = useLeadSuggestion(suggestionId ?? null);
  const change = useChangeStatus();
  const [remarks, setRemarks] = useState('');
  const [remarksError, setRemarksError] = useState('');
  const [pending, setPending] = useState<SuggestionStatus | null>(null);
  const [toast, setToast] = useState('');
  const [failure, setFailure] = useState('');

  useEffect(() => { setRemarks(''); setRemarksError(''); setPending(null); setToast(''); setFailure(''); }, [suggestionId]);

  const d = detail.data;
  const open = d ? isOpen(d.status) : false;
  const finalReview = d ? [...d.reviews].reverse().find((r) => r.remarks) : undefined;

  function request(status: SuggestionStatus) {
    setFailure(''); setToast('');
    if (status !== 'UNDER_REVIEW' && remarks.trim().length < MIN_REMARKS) {
      setRemarksError('Please provide review remarks before approving or rejecting.');
      return;
    }
    setRemarksError('');
    setPending(status);
  }

  async function confirm() {
    if (!d || !pending) return;
    const status = pending;
    setPending(null);
    try {
      await change.mutateAsync({ id: d.id, status, remarks: remarks.trim() });
      setToast(`${d.ref} marked ${STATUS_LABEL[status]}. The employee can now see this update.`);
      setRemarks('');
    } catch (err) {
      setFailure(errorMessage(err));          // e.g. 409 when another lead already decided
      detail.refetch(); queue.refetch();
    }
  }

  const btn = 'px-4 py-2.5 rounded-md border font-label text-label-md uppercase transition-colors duration-state-change disabled:opacity-40 disabled:pointer-events-none';
  return (
    <>
      <header className="border-b border-ink bg-chalk px-6 py-3.5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link to="/lead" className="font-label text-label-sm text-mineral-blue uppercase hover:underline">← BACK TO DASHBOARD</Link>
          <span className="text-rule-gray" aria-hidden="true">/</span>
          <span className="font-label text-label-md text-ink uppercase">SUGGESTION REVIEW</span>
        </div>
        <label className="flex items-center gap-2">
          <span className="font-label text-label-sm text-on-surface-variant uppercase">QUEUE ITEM:</span>
          <select value={suggestionId ?? ''} onChange={(e) => navigate(`/lead/review/${e.target.value}`)} disabled={!ordered.length}
            className="bg-surface-container-lowest text-ink border border-rule-gray px-3 py-1.5 rounded-md font-label text-label-sm focus:border-ink focus:ring-0 max-w-[16rem] sm:max-w-sm">
            {ordered.map((s) => <option key={s.id} value={s.id}>{s.ref} — {s.title} [{STATUS_LABEL[s.status]}]</option>)}
          </select>
        </label>
      </header>

      <main className="flex-1 p-6 md:p-8 max-w-4xl w-full flex flex-col gap-6">
        {queue.isLoading && <LoadingBlock />}
        {queue.isError && <ErrorState message={errorMessage(queue.error)} onRetry={() => queue.refetch()} />}
        {queue.data && ordered.length === 0 && <EmptyState title="Review queue is empty" text="No suggestions have been submitted by your team yet." />}
        {toast && <Alert tone="success"><span className="font-bold">{toast}</span></Alert>}
        {failure && <Alert tone="error">{failure}</Alert>}
        {suggestionId && detail.isLoading && <LoadingBlock label="LOADING SUGGESTION" />}
        {detail.isError && <ErrorState message={errorMessage(detail.error, 'This suggestion could not be loaded.')} onRetry={() => detail.refetch()} />}

        {d && (
          <article className="border border-ink bg-surface-container-lowest rounded-lg p-6 md:p-8 flex flex-col gap-6">
            <header className="border-b border-rule-gray pb-4 flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0">
                <span className="font-label text-label-sm text-olive-ink uppercase block mb-1">{d.ref}</span>
                <h1 className="font-headline text-headline-lg text-ink break-words">{d.title}</h1>
              </div>
              <StatusBadge status={d.status} />
            </header>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-b border-rule-gray pb-5">
              <div><Label>Project</Label><span className="font-body text-body-md text-ink font-bold">{d.project.name}</span></div>
              <div><Label>Submitted By</Label><span className="font-body text-body-md text-ink font-bold">{d.submitted_by.full_name}</span></div>
              <div><Label>Date & Category</Label><span className="font-label text-label-sm text-ink tabular-nums">{fmtDate(d.created_at)} · {d.category}</span></div>
            </div>

            <div className="flex flex-col gap-4">
              <div><Label>Full Description</Label><p className="font-body text-body-md text-ink whitespace-pre-wrap break-words">{d.description}</p></div>
              <div><Label>Expected Improvement</Label><p className="font-body text-body-md text-ink break-words">{d.expected_improvement}</p></div>
              <div><Label>Reason for Suggestion</Label><p className="font-body text-body-md text-ink break-words">{d.reason}</p></div>
            </div>

            {d.reviews.length > 0 && (
              <div>
                <Label>Review History</Label>
                <ol className="border border-rule-gray rounded-md divide-y divide-rule-gray">
                  {d.reviews.map((r) => (
                    <li key={r.id} className="px-4 py-3 flex flex-col gap-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-label text-label-sm text-ink uppercase">{STATUS_LABEL[r.action]} · {r.reviewer.full_name}</span>
                        <span className="font-label text-label-sm text-on-surface-variant tabular-nums">{fmtDateTime(r.created_at)}</span>
                      </div>
                      {r.remarks && <p className="font-body text-body-sm text-on-surface-variant break-words">{r.remarks}</p>}
                    </li>
                  ))}
                </ol>
              </div>
            )}

            <section className="border-t border-ink pt-6 flex flex-col gap-4">
              {open ? (
                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-ink uppercase">Review Remarks (Required for Approve / Reject)</span>
                  <textarea rows={3} maxLength={1000} value={remarks} onChange={(e) => { setRemarks(e.target.value); if (remarksError) setRemarksError(''); }}
                    placeholder="Enter clear technical or product feedback for the author..."
                    aria-invalid={!!remarksError} className="w-full bg-chalk text-ink border border-rule-gray px-3 py-2.5 rounded-md font-body text-body-md focus:border-ink focus:ring-0" />
                  {remarksError && <span role="alert" className="font-body text-body-sm text-secondary">{remarksError}</span>}
                </label>
              ) : (
                <div className="border border-rule-gray bg-surface-container-low rounded-md p-4">
                  <Label>Final Decision Remarks</Label>
                  <p className="font-body text-body-md text-ink break-words">{finalReview?.remarks ?? '—'}</p>
                  <p className="font-label text-label-sm text-olive-ink uppercase mt-2">DECISION IS FINAL · {STATUS_LABEL[d.status]} SUGGESTIONS CANNOT BE RE-REVIEWED</p>
                </div>
              )}
              <div className="flex flex-wrap items-center justify-end gap-3">
                <button type="button" disabled={d.status !== 'PENDING' || change.isPending} onClick={() => request('UNDER_REVIEW')}
                  className={`${btn} bg-surface-container-lowest text-ink border-ink hover:bg-surface-container`}>Mark Under Review</button>
                <button type="button" disabled={!open || change.isPending} onClick={() => request('REJECTED')}
                  className={`${btn} bg-secondary text-on-secondary border-secondary hover:bg-ink hover:border-ink`}>Reject Suggestion</button>
                <button type="button" disabled={!open || change.isPending} onClick={() => request('APPROVED')}
                  className={`${btn} bg-mineral-blue text-on-mineral-blue border-mineral-blue hover:bg-ink hover:border-ink`}>Approve Suggestion</button>
              </div>
            </section>
          </article>
        )}
      </main>

      <Dialog open={!!pending} onClose={() => setPending(null)} alert title="Confirm Status Change?"
        footer={<><Button variant="outline" onClick={() => setPending(null)}>Cancel</Button><Button onClick={confirm}>Confirm</Button></>}>
        {d && pending && (
          <p className="font-body text-body-md text-on-surface-variant">
            Change <strong className="text-ink">{d.ref}</strong> from <strong className="text-ink">{STATUS_LABEL[d.status]}</strong> to <strong className="text-ink">{STATUS_LABEL[pending]}</strong>? This is recorded with your name and a timestamp.
          </p>
        )}
      </Dialog>
    </>
  );
}
