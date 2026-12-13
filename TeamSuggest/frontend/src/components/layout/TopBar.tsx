import type { ReactNode } from 'react';

export function TopBar({ index, title, action }: { index: ReactNode; title: string; action?: ReactNode }) {
  return (
    <header className="border-b border-rule-gray bg-white/90 px-4 sm:px-6 lg:px-8 py-4 flex flex-wrap items-center justify-between gap-4">
      <div className="min-w-0">
        <p className="font-body text-body-sm text-on-surface-variant">{index}</p>
        <p className="font-headline text-title-md text-ink">{title}</p>
      </div>
      {action}
    </header>
  );
}

export const PageMain = ({ children }: { children: ReactNode }) => (
  <main className="page-content flex-1">{children}</main>
);

export const SectionHeading = ({ title, meta }: { title: string; meta?: string }) => (
  <div className="flex flex-wrap items-center justify-between gap-2">
    <h2 className="font-headline text-headline-md text-ink">{title}</h2>
    {meta && <span className="font-body text-body-sm text-on-surface-variant text-right">{meta}</span>}
  </div>
);
