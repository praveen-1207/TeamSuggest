import type { SuggestionStatus } from '../types/api';

export const pad2 = (n: number) => String(n).padStart(2, '0');

/** YYYY-MM-DD (UTC) - the cue-sheet date format used by every table in the design. */
export const fmtDate = (iso: string) => iso.slice(0, 10);

export const fmtDateTime = (iso: string) => {
  const d = new Date(iso);
  return `${d.toISOString().slice(0, 10)} ${d.toISOString().slice(11, 16)} UTC`;
};

export const STATUS_LABEL: Record<SuggestionStatus, string> = {
  PENDING: 'PENDING', UNDER_REVIEW: 'UNDER REVIEW', APPROVED: 'APPROVED', REJECTED: 'REJECTED',
};

export const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join('');

export const plural = (n: number, one: string, many = `${one}S`) => `${n} ${n === 1 ? one : many}`;
