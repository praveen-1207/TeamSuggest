import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';

export const controlClass =
  'w-full bg-white text-ink border border-rule-gray px-3 py-2.5 rounded-lg font-body text-body-md placeholder:text-muted-olive focus:border-primary focus:ring-2 focus:ring-primary/15 disabled:opacity-60';

interface ShellProps { label: string; error?: string; counter?: string; children: ReactNode; className?: string }
export function Field({ label, error, counter, children, className = '' }: ShellProps) {
  return (
    <label className={`flex flex-col gap-1.5 ${className}`}>
      <div className="flex items-center justify-between">
        <span className="font-body text-body-sm font-bold text-ink">{label}</span>
        {counter && <span className="font-label text-label-sm text-on-surface-variant tabular-nums">{counter}</span>}
      </div>
      {children}
      {error && <span role="alert" className="font-body text-body-sm text-secondary">{error}</span>}
    </label>
  );
}

type WithShell<T> = T & { label: string; error?: string; counter?: string };
export function TextField({ label, error, counter, className = '', ...rest }: WithShell<InputHTMLAttributes<HTMLInputElement>>) {
  return <Field label={label} error={error} counter={counter}><input className={`${controlClass} ${className}`} aria-invalid={!!error} {...rest} /></Field>;
}
export function TextAreaField({ label, error, counter, ...rest }: WithShell<TextareaHTMLAttributes<HTMLTextAreaElement>>) {
  return <Field label={label} error={error} counter={counter}><textarea className={controlClass} aria-invalid={!!error} {...rest} /></Field>;
}
export function SelectField({ label, error, children, ...rest }: WithShell<SelectHTMLAttributes<HTMLSelectElement>>) {
  return <Field label={label} error={error}><select className={controlClass} aria-invalid={!!error} {...rest}>{children}</select></Field>;
}
