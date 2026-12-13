import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError } from 'axios';
import { beforeEach, describe, expect, it } from 'vitest';
import { detail, lead, leadDashboard, summary, team } from './fixtures';
import { net } from './mocks';
import { renderApp } from './utils';

const page = (items: ReturnType<typeof summary>[]) => ({ items, total: items.length, page: 1, page_size: 100 });
const reviewer = { id: 'u2', full_name: 'Elena Rostova', employee_code: 'LEAD-012' };

beforeEach(() => {
  net.refreshSession.mockResolvedValue({ access_token: 't', user: lead });
  net.lead.dashboard.mockResolvedValue(leadDashboard);
  net.lead.joiningCode.mockResolvedValue({
    code: 'TS-AB12CD34EF56GH78', is_active: true,
    created_at: '2026-12-13T10:00:00Z', expires_at: null, team,
  });
  net.lead.generateJoiningCode.mockResolvedValue({
    code: 'TS-NEW12345NEW1234', is_active: true,
    created_at: '2026-12-13T11:00:00Z', expires_at: null, team,
  });
  net.lead.revokeJoiningCode.mockResolvedValue(undefined);
  net.lead.suggestions.mockResolvedValue(page([
    summary({ id: 's102', ref: 'SUG-102', title: 'Settled item', status: 'APPROVED', created_at: '2026-12-09T00:00:00Z' }),
    summary({ id: 's104', ref: 'SUG-104', title: 'Open item', status: 'PENDING', created_at: '2026-12-01T00:00:00Z' }),
  ]));
  net.lead.suggestion.mockImplementation(async (id: string) =>
    id === 's102'
      ? detail({ id: 's102', ref: 'SUG-102', title: 'Settled item', status: 'APPROVED', reviews: [{ id: 'r', action: 'APPROVED', remarks: 'Shipped in Sprint 14.', reviewer, created_at: '2026-12-10T00:00:00Z' }] })
      : detail());
});

const btn = (name: RegExp) => screen.findByRole('button', { name });

describe('Team Lead review workflow', () => {
  it('opens on the first OPEN item even when a newer settled item exists', async () => {
    renderApp('/lead/review');
    expect(await screen.findByRole('heading', { name: 'Keyboard shortcut for cart quantity' })).toBeInTheDocument();
    expect(net.lead.suggestion).toHaveBeenCalledWith('s104');
  });

  it('requires remarks to approve or reject, but not to mark under review', async () => {
    net.lead.changeStatus.mockResolvedValue(detail({ status: 'UNDER_REVIEW' }));
    const u = userEvent.setup();
    renderApp('/lead/review/s104');
    await u.click(await btn(/approve suggestion/i));
    expect(await screen.findByText(/please provide review remarks/i)).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: /reject suggestion/i }));
    expect(net.lead.changeStatus).not.toHaveBeenCalled();
    await u.click(screen.getByRole('button', { name: /mark under review/i }));
    await u.click(await screen.findByRole('button', { name: /^confirm$/i }));
    expect(net.lead.changeStatus).toHaveBeenCalledWith('s104', 'UNDER_REVIEW', '');   // endpoint layer turns '' into an omitted field
  });

  it('asks for confirmation, then approves with trimmed remarks and shows success', async () => {
    net.lead.changeStatus.mockResolvedValue(detail({ status: 'APPROVED' }));
    const u = userEvent.setup();
    renderApp('/lead/review/s104');
    await u.type(await screen.findByPlaceholderText(/enter clear technical/i), '  Great idea, scheduled.  ');
    await u.click(screen.getByRole('button', { name: /approve suggestion/i }));
    const dlg = await screen.findByRole('alertdialog');
    expect(within(dlg).getByText(/PENDING/)).toBeInTheDocument();
    expect(within(dlg).getByText(/APPROVED/)).toBeInTheDocument();
    expect(net.lead.changeStatus).not.toHaveBeenCalled();                 // nothing sent before confirmation
    await u.click(within(dlg).getByRole('button', { name: /^confirm$/i }));
    expect(net.lead.changeStatus).toHaveBeenCalledWith('s104', 'APPROVED', 'Great idea, scheduled.');
    expect(await screen.findByText(/marked approved/i)).toBeInTheDocument();
  });

  it('cancelling the confirmation sends nothing', async () => {
    const u = userEvent.setup();
    renderApp('/lead/review/s104');
    await u.type(await screen.findByPlaceholderText(/enter clear technical/i), 'Valid remarks here');
    await u.click(screen.getByRole('button', { name: /reject suggestion/i }));
    await u.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: /cancel/i }));
    expect(net.lead.changeStatus).not.toHaveBeenCalled();
  });

  it('only allows "Under Review" from Pending, and locks settled suggestions', async () => {
    renderApp('/lead/review/s102');
    expect(await screen.findByText('Shipped in Sprint 14.', { selector: 'p.text-ink' })).toBeInTheDocument();
    for (const name of [/mark under review/i, /approve suggestion/i, /reject suggestion/i]) expect(await btn(name)).toBeDisabled();
    expect(screen.getByText(/decision is final/i)).toBeInTheDocument();
    expect(screen.queryByPlaceholderText(/enter clear technical/i)).not.toBeInTheDocument();
  });

  it('disables "Under Review" once a suggestion is already under review', async () => {
    net.lead.suggestion.mockResolvedValue(detail({ status: 'UNDER_REVIEW' }));
    renderApp('/lead/review/s104');
    expect(await btn(/mark under review/i)).toBeDisabled();
    expect(await btn(/approve suggestion/i)).toBeEnabled();
  });

  it('shows the server message when another lead decided first (409) and reloads the item', async () => {
    net.lead.changeStatus.mockRejectedValue(Object.assign(new AxiosError('x'), { isAxiosError: true, response: { status: 409, data: { error: { code: 'INVALID_TRANSITION', message: 'Cannot change status from APPROVED to REJECTED' } } } }));
    const u = userEvent.setup();
    renderApp('/lead/review/s104');
    await u.type(await screen.findByPlaceholderText(/enter clear technical/i), 'Rejecting this one');
    await u.click(screen.getByRole('button', { name: /reject suggestion/i }));
    await u.click(await screen.findByRole('button', { name: /^confirm$/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Cannot change status from APPROVED to REJECTED');
    expect(net.lead.suggestion.mock.calls.length).toBeGreaterThan(1);       // refetched
  });

  it('shows an empty state when the team has no suggestions', async () => {
    net.lead.suggestions.mockResolvedValue(page([]));
    renderApp('/lead/review');
    expect(await screen.findByText(/review queue is empty/i)).toBeInTheDocument();
  });
});

describe('Team Lead dashboard', () => {
  it('shows KPIs, project review state and a review link per suggestion', async () => {
    renderApp('/lead');
    const card = (await screen.findByText('Total Team Members')).closest('article')!;
    expect(within(card).getByText('04')).toBeInTheDocument();                      // members KPI from the API
    const pending = screen.getByText('Pending Reviews').closest('article')!;
    expect(within(pending).getByText('02')).toBeInTheDocument();
    expect(screen.getByText('NEEDS REVIEW')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Review' })).toHaveAttribute('href', '/lead/review/s104');
  });
});

describe('Team Lead joining-code settings', () => {
  it('shows the active code and confirms regeneration before requesting a replacement', async () => {
    const u = userEvent.setup();
    renderApp('/lead/profile');
    expect(await screen.findByText('TS-AB12CD34EF56GH78')).toBeInTheDocument();
    expect(screen.getByText('ACTIVE')).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: /regenerate code/i }));
    const dialog = await screen.findByRole('dialog', { name: /regenerate team code/i });
    expect(within(dialog).getByText(/current code will stop working/i)).toBeInTheDocument();
    expect(net.lead.generateJoiningCode).not.toHaveBeenCalled();
    await u.click(within(dialog).getByRole('button', { name: /^regenerate code$/i }));
    expect(await screen.findByText(/previous code has been revoked/i)).toBeInTheDocument();
    expect(net.lead.generateJoiningCode).toHaveBeenCalledTimes(1);
  });
});
