import type { ReactNode } from 'react';

/** "01 // HOME / ASSIGNED PROJECT INDEX"  + optional primary action on the right. */
export function TopBar({ index, title, action }: { index: ReactNode; title: string; action?: ReactNode }) {
  return (
    <header className="border-b border-ink bg-chalk px-6 py-3.5 flex flex-wrap items-center justify-between gap-4">
      <div className="flex items-center gap-3 min-w-0">
        <span className="font-label text-label-sm text-olive-ink uppercase">{index}</span>
        <span className="text-rule-gray" aria-hidden="true">/</span>
        <span className="font-label text-label-md text-ink uppercase">{title}</span>
      </div>
      {action}
    </header>
  );
}

export const PageMain = ({ children }: { children: ReactNode }) => (
  <main className="flex-1 p-6 md:p-8 flex flex-col gap-8">{children}</main>
);

export const SectionHeading = ({ title, meta }: { title: string; meta?: string }) => (
  <div className="flex items-center justify-between border-b border-ink pb-2 gap-4">
    <h2 className="font-headline text-headline-md text-ink">{title}</h2>
    {meta && <span className="font-label text-label-sm text-olive-ink uppercase text-right">{meta}</span>}
  </div>
);
