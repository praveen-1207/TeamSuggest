import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError } from 'axios';
import { beforeEach, describe, expect, it } from 'vitest';
import { assigned, detail, employee, employeeDashboard, summary } from './fixtures';
import { net } from './mocks';
import { renderApp } from './utils';

const page = (items: ReturnType<typeof summary>[]) => ({ items, total: items.length, page: 1, page_size: 10 });
const META = { categories: ['UX / Accessibility', 'Performance'], statuses: ['PENDING', 'UNDER_REVIEW', 'APPROVED', 'REJECTED'] };

beforeEach(() => {
  net.refreshSession.mockResolvedValue({ access_token: 't', user: employee });
  net.emp.dashboard.mockResolvedValue(employeeDashboard);
  net.emp.projects.mockResolvedValue(assigned);
  net.meta.mockResolvedValue(META);
});

describe('Employee project visibility', () => {
  it('home lists exactly the projects the API returns, and no others', async () => {
    renderApp('/employee');
    expect(await screen.findByRole('heading', { name: 'E-Commerce Application' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Chat Platform' })).toBeInTheDocument();
    expect(screen.queryByText('Customer Dashboard')).not.toBeInTheDocument();
    expect(screen.getByText('2 SUGGESTIONS')).toBeInTheDocument();
    expect(screen.getByText('1 SUGGESTION')).toBeInTheDocument();         // singular form
  });

  it('submit form only offers assigned projects and ignores a ?project= it is not assigned to', async () => {
    renderApp('/employee/submit?project=PRJ-02');
    const select = await screen.findByLabelText(/assigned project/i);
    const options = within(select).getAllByRole('option').map((o) => o.textContent);
    expect(options).toEqual(['Select assigned project', 'E-Commerce Application', 'Chat Platform']);
    expect(select).toHaveValue('');                                       // PRJ-02 isn't assigned -> not preselected
  });

  it('preselects an assigned project from ?project=', async () => {
    renderApp('/employee/submit?project=PRJ-03');
    expect(await screen.findByLabelText(/assigned project/i)).toHaveValue('p-PRJ-03');
  });

  it('shows an empty state when the employee has no assigned projects', async () => {
    net.emp.dashboard.mockResolvedValue({ ...employeeDashboard, assigned_projects: [], suggestion_total: 0, recent_suggestions: [] });
    renderApp('/employee');
    expect(await screen.findByText(/no projects assigned yet/i)).toBeInTheDocument();
    expect(screen.getByText(/no suggestions yet/i)).toBeInTheDocument();
  });
});

describe('Suggestion form', () => {
  const fill = async (u: ReturnType<typeof userEvent.setup>) => {
    await u.selectOptions(await screen.findByLabelText(/assigned project/i), 'p-PRJ-01');
    await u.selectOptions(screen.getByLabelText(/category/i), 'Performance');
    await u.type(screen.getByLabelText(/suggestion title/i), 'Lazy-load product images');
    await u.type(screen.getByLabelText(/detailed description/i), 'Defer offscreen catalogue images with native lazy loading.');
    await u.type(screen.getByLabelText(/expected improvement/i), 'Lower initial page weight.');
    await u.type(screen.getByLabelText(/reason for suggestion/i), 'LCP regressed last sprint.');
  };

  it('blocks submission and shows every validation message', async () => {
    const u = userEvent.setup();
    renderApp('/employee/submit');
    await u.click(await screen.findByRole('button', { name: /^submit suggestion$/i }));
    expect(await screen.findByText('Select one of your assigned projects.')).toBeInTheDocument();
    expect(screen.getByText('Select a category.')).toBeInTheDocument();
    expect(screen.getByText('Enter at least 5 characters.')).toBeInTheDocument();      // title
    expect(screen.getByText('Enter at least 15 characters.')).toBeInTheDocument();     // description
    expect(screen.getAllByText('Enter at least 10 characters.')).toHaveLength(2);      // improvement + reason
    expect(net.emp.create).not.toHaveBeenCalled();
  });

  it('shows live character counters', async () => {
    const u = userEvent.setup();
    renderApp('/employee/submit');
    await u.type(await screen.findByLabelText(/suggestion title/i), 'abcdef');
    expect(screen.getByText('6 / 120')).toBeInTheDocument();
  });

  it('submits trimmed data to the API and confirms Pending status', async () => {
    net.emp.create.mockResolvedValue(detail());
    const u = userEvent.setup();
    renderApp('/employee/submit');
    await fill(u);
    await u.click(screen.getByRole('button', { name: /^submit suggestion$/i }));
    expect(await screen.findByText(/logged with pending status/i)).toBeInTheDocument();
    expect(net.emp.create).toHaveBeenCalledWith({
      project_id: 'p-PRJ-01', category: 'Performance', title: 'Lazy-load product images',
      description: 'Defer offscreen catalogue images with native lazy loading.', expected_improvement: 'Lower initial page weight.', reason: 'LCP regressed last sprint.',
    });
  });

  it('surfaces a server-side rejection without losing what the user typed', async () => {
    net.emp.create.mockRejectedValue(Object.assign(new AxiosError('x'), { isAxiosError: true, response: { status: 403, data: { error: { code: 'PROJECT_NOT_ASSIGNED', message: 'You are not assigned to this project' } } } }));
    const u = userEvent.setup();
    renderApp('/employee/submit');
    await fill(u);
    await u.click(screen.getByRole('button', { name: /^submit suggestion$/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('You are not assigned to this project');
    expect(screen.getByLabelText(/suggestion title/i)).toHaveValue('Lazy-load product images');
  });
});

describe('My Suggestions: status display, filters, loading and error states', () => {
  it('renders all four statuses with their labels', async () => {
    net.emp.suggestions.mockResolvedValue(page([
      summary({ id: '1', ref: 'SUG-101', status: 'REJECTED' }), summary({ id: '2', ref: 'SUG-102', status: 'APPROVED' }),
      summary({ id: '3', ref: 'SUG-103', status: 'UNDER_REVIEW' }), summary({ id: '4', ref: 'SUG-104', status: 'PENDING' }),
    ]));
    renderApp('/employee/suggestions');
    const table = await screen.findByRole('table', { name: /my suggestions/i });
    for (const label of ['REJECTED', 'APPROVED', 'UNDER REVIEW', 'PENDING']) expect(within(table).getByText(label)).toBeInTheDocument();
    expect(within(table).getAllByText('2026-12-08', { selector: 'td' })).toHaveLength(4);
  });

  it('shows a loading indicator, then the error state with a working retry', async () => {
    let calls = 0;
    net.emp.suggestions.mockImplementation(() => (++calls === 1 ? Promise.reject(new Error('boom')) : Promise.resolve(page([summary()]))));
    const u = userEvent.setup();
    renderApp('/employee/suggestions');
    expect(await screen.findByText(/^LOADING…$/)).toBeInTheDocument();
    expect(await screen.findByRole('alert')).toHaveTextContent(/request failed/i);
    await u.click(screen.getByRole('button', { name: /retry/i }));
    expect(await screen.findByText('SUG-104')).toBeInTheDocument();
  });

  it('shows the empty state when filters match nothing, and sends filters to the API', async () => {
    net.emp.suggestions.mockResolvedValue(page([summary()]));
    const u = userEvent.setup();
    renderApp('/employee/suggestions');
    await screen.findByText('SUG-104');
    net.emp.suggestions.mockResolvedValue(page([]));
    await u.selectOptions(screen.getByLabelText(/^status/i), 'REJECTED');
    expect(await screen.findByText(/no matching suggestions/i)).toBeInTheDocument();
    expect(net.emp.suggestions).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'REJECTED', page: 1 }));
  });

  it('opens the detail dialog with Team Lead remarks and status history', async () => {
    net.emp.suggestions.mockResolvedValue(page([summary({ status: 'APPROVED' })]));
    net.emp.suggestion.mockResolvedValue(detail({
      status: 'APPROVED',
      reviews: [{ id: 'r1', action: 'APPROVED', remarks: 'Approved for Sprint 14.', reviewer: { id: 'u2', full_name: 'Elena Rostova', employee_code: 'LEAD-012' }, created_at: '2026-12-09T09:00:00Z' }],
      history: [
        { from_status: null, to_status: 'PENDING', changed_by: { id: 'u1', full_name: 'Maya Lin', employee_code: 'EMP-204' }, created_at: '2026-12-08T10:00:00Z' },
        { from_status: 'PENDING', to_status: 'APPROVED', changed_by: { id: 'u2', full_name: 'Elena Rostova', employee_code: 'LEAD-012' }, created_at: '2026-12-09T09:00:00Z' },
      ],
    }));
    const u = userEvent.setup();
    renderApp('/employee/suggestions');
    await u.click(await screen.findByRole('button', { name: /view details for sug-104/i }));
    const dlg = await screen.findByRole('dialog');
    expect(await within(dlg).findByText('Approved for Sprint 14.')).toBeInTheDocument();
    expect(within(dlg).getByText(/pending → approved/i)).toBeInTheDocument();
    expect(net.emp.suggestion).toHaveBeenCalledWith('s104');
  });
});
