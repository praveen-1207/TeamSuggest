import { FilterX } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from './Button';

const TONE = {
  success: 'border-success bg-success-container text-on-success-container',
  error: 'border-error bg-error-container text-on-error-container',
  info: 'border-info bg-info-container text-on-info-container',
};
export function Alert({ tone, children, id }: { tone: keyof typeof TONE; children: ReactNode; id?: string }) {
  return (
    <div id={id} role={tone === 'error' ? 'alert' : 'status'} className={`border px-4 py-3 rounded-md font-body text-body-sm ${TONE[tone]}`}>
      {children}
    </div>
  );
}

export function LoadingBlock({ label = 'LOADING' }: { label?: string }) {
  return (
    <div role="status" aria-busy="true" className="border border-rule-gray bg-surface-container-lowest rounded-lg p-8 flex items-center gap-3">
      <span className="w-2 h-2 bg-mineral-blue inline-block animate-pulse" aria-hidden="true" />
      <span className="font-label text-label-sm text-olive-ink uppercase">{label}…</span>
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="border border-error bg-error-container text-on-error-container rounded-lg p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div>
        <span className="font-label text-label-sm uppercase block mb-1">REQUEST FAILED</span>
        <p className="font-body text-body-md">{message}</p>
      </div>
      {onRetry && <Button variant="outline" size="sm" onClick={onRetry}>Retry</Button>}
    </div>
  );
}

export function EmptyState({ title, text, icon }: { title: string; text: string; icon?: ReactNode }) {
  return (
    <div className="border border-rule-gray bg-surface-container-lowest rounded-lg p-10 text-center flex flex-col items-center gap-3">
      <span className="text-olive-ink" aria-hidden="true">{icon ?? <FilterX size={28} />}</span>
      <p className="font-body text-title-md text-ink font-bold">{title}</p>
      <p className="font-body text-body-sm text-on-surface-variant">{text}</p>
    </div>
  );
}
