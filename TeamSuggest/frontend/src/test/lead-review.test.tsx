import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { detail, lead, leadDashboard, summary, team } from './fixtures';
import { net } from './mocks';
import { renderApp } from './utils';

const page = (items: ReturnType<typeof summary>[]) => ({ items, total: items.length, page: 1, page_size: 100 });
const reviewer = { id: 'u2', full_name: 'Elena Rostova', employee_code: 'LEAD-012' };

beforeEach(() => {
  net.refreshSession.mockResolvedValue({ access_token: 't', user: lead });
  net.lead.dashboard.mockResolvedValue(leadDashboard);
  net.lead.projects.mockResolvedValue(leadDashboard.projects);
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
    await u.click(await btn(/^approve$/i));
    expect(await screen.findByText(/please provide review remarks/i)).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: /decline/i }));
    expect(net.lead.changeStatus).not.toHaveBeenCalled();
    await u.click(screen.getByRole('button', { name: /mark as reviewing/i }));
    await u.click(await screen.findByRole('button', { name: /^confirm$/i }));
    expect(net.lead.changeStatus).toHaveBeenCalledWith('s104', 'UNDER_REVIEW', '');   // endpoint layer turns '' into an omitted field
  });

  it('asks for confirmation, then approves with trimmed remarks and shows success', async () => {
    net.lead.changeStatus.mockResolvedValue(detail({ status: 'APPROVED' }));
    const u = userEvent.setup();
    renderApp('/lead/review/s104');
    await u.type(await screen.findByPlaceholderText(/share helpful feedback/i), '  Great idea, scheduled.  ');
    await u.click(screen.getByRole('button', { name: /^approve$/i }));
    const dlg = await screen.findByRole('alertdialog');
    expect(within(dlg).getByText(/Pending/)).toBeInTheDocument();
    expect(within(dlg).getByText(/Approved/)).toBeInTheDocument();
    expect(net.lead.changeStatus).not.toHaveBeenCalled();                 // nothing sent before confirmation
    await u.click(within(dlg).getByRole('button', { name: /^confirm$/i }));
    expect(net.lead.changeStatus).toHaveBeenCalledWith('s104', 'APPROVED', 'Great idea, scheduled.');
    expect(await screen.findByText(/marked approved/i)).toBeInTheDocument();
  });

  it('cancelling the confirmation sends nothing', async () => {
    const u = userEvent.setup();
    renderApp('/lead/review/s104');
    await u.type(await screen.findByPlaceholderText(/share helpful feedback/i), 'Valid remarks here');
    await u.click(screen.getByRole('button', { name: /decline/i }));
    await u.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: /cancel/i }));
    expect(net.lead.changeStatus).not.toHaveBeenCalled();
  });

  it('only allows "Under Review" from Pending, and locks settled suggestions', async () => {
    renderApp('/lead/review/s102');
    expect(await screen.findByText('Shipped in Sprint 14.', { selector: 'p.text-ink' })).toBeInTheDocument();
    for (const name of [/mark as reviewing/i, /^approve$/i, /decline/i]) expect(await btn(name)).toBeDisabled();
    expect(screen.getByText(/decision is final/i)).toBeInTheDocument();
    expect(screen.queryByPlaceholderText(/share helpful feedback/i)).not.toBeInTheDocument();
  });

  it('disables "Under Review" once a suggestion is already under review', async () => {
    net.lead.suggestion.mockResolvedValue(detail({ status: 'UNDER_REVIEW' }));
    renderApp('/lead/review/s104');
    expect(await btn(/mark as reviewing/i)).toBeDisabled();
    expect(await btn(/^approve$/i)).toBeEnabled();
  });

  it('shows the server message when another lead decided first (409) and reloads the item', async () => {
    net.lead.changeStatus.mockRejectedValue(Object.assign(new AxiosError('x'), { isAxiosError: true, response: { status: 409, data: { error: { code: 'INVALID_TRANSITION', message: 'Cannot change status from APPROVED to REJECTED' } } } }));
    const u = userEvent.setup();
    renderApp('/lead/review/s104');
    await u.type(await screen.findByPlaceholderText(/share helpful feedback/i), 'Rejecting this one');
    await u.click(screen.getByRole('button', { name: /decline/i }));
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
    const card = (await screen.findByText('Team members')).closest('article')!;
    expect(within(card).getByText('4')).toBeInTheDocument();
    const pending = screen.getByText('Waiting for review').closest('article')!;
    expect(within(pending).getByText('2')).toBeInTheDocument();
    expect(screen.getByText('Needs review')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Review' })).toHaveAttribute('href', '/lead/review/s104');
  });
});

describe('Team Lead joining-code settings', () => {
  it('copies the active code and the real team invite link', async () => {
    const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    const originalClipboard = Object.getOwnPropertyDescriptor(window.navigator, 'clipboard');
    const originalShare = Object.getOwnPropertyDescriptor(window.navigator, 'share');
    const writeText = vi.fn().mockResolvedValue(undefined);
    const clipboard = { writeText };
    try {
      const u = userEvent.setup();
      Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        value: { clipboard, share: undefined },
      });
      Object.defineProperty(window.navigator, 'clipboard', { configurable: true, value: clipboard });
      Object.defineProperty(window.navigator, 'share', { configurable: true, value: undefined });
      renderApp('/lead/profile');
      const code = 'TS-AB12CD34EF56GH78';
      expect(await screen.findByText(code)).toBeInTheDocument();

      const copyButton = screen.getByRole('button', { name: /copy code/i });
      expect(copyButton).toBeEnabled();
      await u.click(copyButton);
      expect(writeText).toHaveBeenLastCalledWith(code);
      expect(await screen.findByText('Joining code copied.')).toBeInTheDocument();

      await u.click(screen.getByRole('button', { name: /share invite link/i }));
      expect(writeText).toHaveBeenLastCalledWith(`${window.location.origin}/login?join=${encodeURIComponent(code)}`);
      expect(await screen.findByText('Invite link copied.')).toBeInTheDocument();
    } finally {
      if (originalNavigator) Object.defineProperty(globalThis, 'navigator', originalNavigator);
      else Reflect.deleteProperty(globalThis, 'navigator');
      if (originalClipboard) Object.defineProperty(window.navigator, 'clipboard', originalClipboard);
      else Reflect.deleteProperty(window.navigator, 'clipboard');
      if (originalShare) Object.defineProperty(window.navigator, 'share', originalShare);
      else Reflect.deleteProperty(window.navigator, 'share');
    }
  });

  it('shows the active code and confirms regeneration before requesting a replacement', async () => {
    const u = userEvent.setup();
    renderApp('/lead/profile');
    expect(await screen.findByText('TS-AB12CD34EF56GH78')).toBeInTheDocument();
    expect(screen.getByText('Active')).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: /regenerate code/i }));
    const dialog = await screen.findByRole('dialog', { name: /regenerate team code/i });
    expect(within(dialog).getByText(/current code will stop working/i)).toBeInTheDocument();
    expect(net.lead.generateJoiningCode).not.toHaveBeenCalled();
    await u.click(within(dialog).getByRole('button', { name: /^regenerate code$/i }));
    expect(await screen.findByText(/previous code has been revoked/i)).toBeInTheDocument();
    expect(net.lead.generateJoiningCode).toHaveBeenCalledTimes(1);
  });
});
