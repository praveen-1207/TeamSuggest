import { useState, type FormEvent, type ReactNode } from 'react';
import type { Me } from '../../types/api';
import { initials } from '../../utils/format';
import { errorMessage, fieldErrors } from '../../services/api';
import { Alert } from './Feedback';
import { TextField } from '../forms/Field';

interface Props {
  me: Me;
  tone: 'employee' | 'lead';
  rows: { label: string; value: ReactNode; mono?: boolean; accent?: boolean }[];
  noteLabel: string;
  notePlaceholder?: string;
  onSave: (v: { display_name: string; profile_note: string }) => Promise<Me>;
  onSaved: (me: Me) => void;
}

/** Shared by screens 05 (employee) and 10 (team lead): they are the same layout with different labels. */
export function ProfileView({ me, tone, rows, noteLabel, notePlaceholder, onSave, onSaved }: Props) {
  const [name, setName] = useState(me.full_name);
  const [note, setNote] = useState(me.profile_note ?? '');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const [errs, setErrs] = useState<Record<string, string>>({});

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaved(false); setError(''); setErrs({});
    if (name.trim().length < 2) { setErrs({ display_name: 'Display name must be at least 2 characters.' }); return; }
    setBusy(true);
    try {
      const updated = await onSave({ display_name: name.trim(), profile_note: note.trim() });
      onSaved(updated);
      setName(updated.full_name); setNote(updated.profile_note ?? '');
      setSaved(true);
    } catch (err) {
      setError(errorMessage(err)); setErrs(fieldErrors(err));
    } finally { setBusy(false); }
  }

  return (
    <>
      <section className="border border-ink bg-surface-container-lowest rounded-lg p-6 flex flex-col sm:flex-row items-start sm:items-center gap-6">
        <div aria-hidden="true" className={`w-20 h-20 ${tone === 'lead' ? 'bg-ink text-chalk' : 'bg-mineral-blue text-on-mineral-blue'} rounded-lg flex items-center justify-center font-headline text-headline-lg shrink-0`}>
          {initials(me.full_name)}
        </div>
        <div className="flex flex-col gap-1 min-w-0">
          <span className="font-label text-label-sm text-olive-ink uppercase">{me.employee_code} // {me.team.name.toUpperCase()}</span>
          <h1 className="font-headline text-headline-lg text-ink break-words">{me.full_name}</h1>
          <p className="font-body text-body-md text-on-surface-variant break-all">{me.email} · {me.job_title}</p>
        </div>
      </section>

      {saved && <Alert tone="success">Profile saved.</Alert>}
      {error && !Object.keys(errs).length && <Alert tone="error">{error}</Alert>}

      <section className="border border-rule-gray bg-surface-container-lowest rounded-lg overflow-hidden divide-y divide-rule-gray">
        {rows.map((r) => (
          <div key={r.label} className="px-6 py-4 grid grid-cols-1 sm:grid-cols-3 gap-2">
            <span className="font-label text-label-sm text-on-surface-variant uppercase">{r.label}</span>
            <span className={`sm:col-span-2 ${r.mono ? 'font-label text-label-md tabular-nums' : 'font-body text-body-md'} ${r.accent ? 'text-mineral-blue' : 'text-ink'}`}>{r.value}</span>
          </div>
        ))}
      </section>

      <form onSubmit={submit} noValidate className="border border-rule-gray bg-surface-container-lowest rounded-lg p-6 flex flex-col gap-4">
        <h2 className="font-headline text-headline-md text-ink">Editable Preferences</h2>
        <TextField label="Display Name" value={name} maxLength={100} onChange={(e) => setName(e.target.value)} error={errs.display_name} />
        <TextField label={noteLabel} value={note} maxLength={200} placeholder={notePlaceholder} onChange={(e) => setNote(e.target.value)} error={errs.profile_note} />
        <div className="flex justify-end pt-2">
          <button type="submit" disabled={busy}
            className="px-5 py-2.5 bg-mineral-blue text-on-mineral-blue border border-mineral-blue rounded-md font-label text-label-lg uppercase hover:bg-ink hover:border-ink transition-colors duration-state-change disabled:opacity-60">
            {busy ? 'Saving…' : 'Save Preferences'}
          </button>
        </div>
      </form>
    </>
  );
}
