import type { ReactNode } from 'react';

export function DataTable({ columns, children, caption }: { columns: string[]; children: ReactNode; caption?: string }) {
  return (
    <div className="w-full overflow-x-auto surface-card">
      <table className="w-full border-collapse text-left [&_th:last-child]:border-r-0 [&_td:last-child]:border-r-0">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead className="bg-surface-container-low border-b border-rule-gray">
          <tr>
            {columns.map((c) => (
              <th key={c} scope="col" className="px-4 py-3 border-r border-rule-gray font-body text-body-sm text-on-surface-variant font-bold whitespace-nowrap">{c}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-rule-gray">{children}</tbody>
      </table>
    </div>
  );
}

export const Row = ({ children }: { children: ReactNode }) => (
  <tr className="hover:bg-primary-container/30 transition-colors duration-state-change">{children}</tr>
);
const CELL = 'px-4 py-3 border-r border-rule-gray align-top';
export const TdId = ({ children }: { children: ReactNode }) => <td className={`${CELL} font-label text-label-md text-olive-ink tabular-nums whitespace-nowrap`}>{children}</td>;
export const TdTitle = ({ children }: { children: ReactNode }) => <td className={`${CELL} font-body text-body-md text-ink font-bold`}>{children}</td>;
export const TdMuted = ({ children }: { children: ReactNode }) => <td className={`${CELL} font-body text-body-sm text-on-surface-variant`}>{children}</td>;
export const TdMono = ({ children, className = 'text-on-surface-variant' }: { children: ReactNode; className?: string }) =>
  <td className={`${CELL} font-label text-label-sm tabular-nums whitespace-nowrap ${className}`}>{children}</td>;
export const Td = ({ children }: { children: ReactNode }) => <td className={CELL}>{children}</td>;

export function Pager({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const btn = 'px-3 py-1.5 border border-rule-gray rounded-lg font-body text-body-sm hover:bg-surface-container-low transition-colors duration-state-change disabled:opacity-40 disabled:pointer-events-none';
  return (
    <nav aria-label="Pagination" className="flex items-center justify-between gap-3 pt-1">
      <span className="font-body text-body-sm text-on-surface-variant tabular-nums">Page {page} of {pages} · {total} results</span>
      <div className="flex gap-2">
        <button type="button" className={btn} disabled={page <= 1} onClick={() => onPage(page - 1)}>← Prev</button>
        <button type="button" className={btn} disabled={page >= pages} onClick={() => onPage(page + 1)}>Next →</button>
      </div>
    </nav>
  );
}
