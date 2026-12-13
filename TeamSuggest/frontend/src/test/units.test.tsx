import { render, screen } from '@testing-library/react';
import { AxiosError } from 'axios';
import { describe, expect, it } from 'vitest';
import { StatusBadge } from '../components/common/StatusBadge';
import { errorCode, errorMessage, fieldErrors } from '../services/api';
import { fmtDate, initials, pad2, plural } from '../utils/format';

describe('StatusBadge', () => {
  it.each([['PENDING', 'PENDING'], ['UNDER_REVIEW', 'UNDER REVIEW'], ['APPROVED', 'APPROVED'], ['REJECTED', 'REJECTED']] as const)(
    'renders %s as "%s"', (status, label) => {
      render(<StatusBadge status={status} />);
      expect(screen.getByText(label)).toBeInTheDocument();
    });
});

describe('formatting helpers', () => {
  it('formats ids, dates and plurals', () => {
    expect(pad2(4)).toBe('04'); expect(pad2(12)).toBe('12');
    expect(fmtDate('2026-12-08T10:00:00Z')).toBe('2026-12-08');
    expect(initials('Maya Lin')).toBe('ML'); expect(plural(1, 'SUGGESTION')).toBe('1 SUGGESTION'); expect(plural(0, 'SUGGESTION')).toBe('0 SUGGESTIONS');
  });
});

describe('API error helpers', () => {
  const err = (status: number, body: unknown) => Object.assign(new AxiosError('x'), { isAxiosError: true, response: { status, data: body } });
  it('prefers the backend message and never leaks unknown shapes', () => {
    expect(errorMessage(err(409, { error: { code: 'C', message: 'Nope' } }))).toBe('Nope');
    expect(errorMessage(err(500, '<html>stack trace</html>'))).toMatch(/something went wrong/i);
    expect(errorMessage(Object.assign(new AxiosError('net'), { isAxiosError: true }))).toMatch(/cannot reach the server/i);
    expect(errorMessage(new Error('internal detail'))).not.toMatch(/internal detail/);
    expect(errorCode(err(403, { error: { code: 'FORBIDDEN', message: 'm' } }))).toBe('FORBIDDEN');
  });
  it('maps validation details to field errors', () => {
    expect(fieldErrors(err(422, { error: { code: 'V', message: 'm', details: [{ field: 'title', message: 'too short' }] } }))).toEqual({ title: 'too short' });
    expect(fieldErrors(new Error('x'))).toEqual({});
  });
});
