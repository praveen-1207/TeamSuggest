import { X } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';

interface Props {
  open: boolean; onClose: () => void; title: string; eyebrow?: string; children: ReactNode;
  footer?: ReactNode; alert?: boolean; wide?: boolean;
}

/** Native <dialog>: focus trap, Esc-to-close and inert background come from the browser. */
export function Dialog({ open, onClose, title, eyebrow, children, footer, alert, wide }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      role={alert ? 'alertdialog' : 'dialog'}
      aria-labelledby="dlg-title"
      onClose={onClose}
      className={`bg-surface-container-lowest text-ink border border-ink p-6 md:p-8 rounded-md w-full ${wide ? 'max-w-xl' : 'max-w-md'} max-h-[90vh] overflow-y-auto`}
    >
      <header className="border-b border-rule-gray pb-4 mb-5 flex items-start justify-between gap-4">
        <div>
          {eyebrow && <span className="font-label text-label-sm text-olive-ink uppercase block mb-1">{eyebrow}</span>}
          <h2 id="dlg-title" className="font-headline text-headline-md text-ink">{title}</h2>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="p-1.5 border border-rule-gray hover:border-ink rounded-md">
          <X size={16} />
        </button>
      </header>
      {open && children}
      {footer && <footer className="flex items-center justify-end gap-3 border-t border-rule-gray pt-4 mt-6">{footer}</footer>}
    </dialog>
  );
}
