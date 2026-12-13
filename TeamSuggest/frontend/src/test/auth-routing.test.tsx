import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError } from 'axios';
import { beforeEach, describe, expect, it } from 'vitest';
import { assigned, employee, employeeDashboard, lead, leadDashboard, team } from './fixtures';
import { net } from './mocks';
import { renderApp } from './utils';

const asUser = (u: typeof employee | null) => {
  if (u) net.refreshSession.mockResolvedValue({ access_token: 't', user: u });
  else net.refreshSession.mockRejectedValue(new Error('no session'));
};
const apiError = (status: number, message: string) =>
  Object.assign(new AxiosError(message), { isAxiosError: true, response: { status, data: { error: { code: 'X', message } } } });

beforeEach(() => {
  net.emp.dashboard.mockResolvedValue(employeeDashboard);
  net.lead.dashboard.mockResolvedValue(leadDashboard);
  net.emp.projects.mockResolvedValue(assigned);
  net.lead.projects.mockResolvedValue(leadDashboard.projects);
});

describe('Login form', () => {
  beforeEach(() => asUser(null));

  it('validates empty and malformed input without calling the API', async () => {
    const u = userEvent.setup();
    renderApp('/login');
    await u.click(await screen.findByRole('button', { name: /enter workspace/i }));
    expect(await screen.findByText('Email is required.')).toBeInTheDocument();
    expect(screen.getByText('Password is required.')).toBeInTheDocument();
    await u.type(screen.getByLabelText(/email address/i), 'not-an-email');
    await u.type(screen.getByLabelText(/^password/i), 'x');
    await u.click(screen.getByRole('button', { name: /enter workspace/i }));
    expect(await screen.findByText('Enter a valid email address.')).toBeInTheDocument();
    expect(net.login).not.toHaveBeenCalled();
  });

  it('shows the server error for bad credentials and stays on the page', async () => {
    net.login.mockRejectedValue(apiError(401, 'Invalid email or password'));
    const u = userEvent.setup();
    renderApp('/login');
    await u.type(await screen.findByLabelText(/email address/i), 'employee@teamsuggest.demo');
    await u.type(screen.getByLabelText(/^password/i), 'wrong');
    await u.click(screen.getByRole('button', { name: /enter workspace/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password');
    expect(screen.getByRole('heading', { name: /sign in to workspace/i })).toBeInTheDocument();
  });

  it('shows the lockout message from a 429 response', async () => {
    net.login.mockRejectedValue(apiError(429, 'Too many failed sign-in attempts. Try again later.'));
    const u = userEvent.setup();
    renderApp('/login');
    await u.type(await screen.findByLabelText(/email address/i), 'employee@teamsuggest.demo');
    await u.type(screen.getByLabelText(/^password/i), 'wrong');
    await u.click(screen.getByRole('button', { name: /enter workspace/i }));
    expect(await screen.findByText(/too many failed sign-in attempts/i)).toBeInTheDocument();
  });

  it('routes an employee to the employee workspace after login', async () => {
    net.login.mockResolvedValue({ access_token: 't', user: employee });
    const u = userEvent.setup();
    renderApp('/login');
    await u.type(await screen.findByLabelText(/email address/i), 'employee@teamsuggest.demo');
    await u.type(screen.getByLabelText(/^password/i), 'demo1234');
    await u.click(screen.getByRole('button', { name: /enter workspace/i }));
    expect(await screen.findByText(/welcome back, maya lin/i)).toBeInTheDocument();
    expect(net.login).toHaveBeenCalledWith('employee@teamsuggest.demo', 'demo1234');
  });

  it('routes a team lead to the lead dashboard after login', async () => {
    net.login.mockResolvedValue({ access_token: 't', user: lead });
    const u = userEvent.setup();
    renderApp('/login');
    await u.type(await screen.findByLabelText(/email address/i), 'lead@teamsuggest.demo');
    await u.type(screen.getByLabelText(/^password/i), 'lead1234');
    await u.click(screen.getByRole('button', { name: /enter workspace/i }));
    expect(await screen.findByText(/total team members/i)).toBeInTheDocument();
  });

  it('keeps the registration success popup open until the lead continues', async () => {
    const code = 'TS-AB12CD34EF56GH78';
    net.registerLead.mockResolvedValue({
      access_token: 'registered-token',
      token_type: 'bearer',
      expires_in: 900,
      user: lead,
      joining_code: { code, team },
    });
    net.login.mockResolvedValue({ access_token: 'login-token', token_type: 'bearer', expires_in: 900, user: lead });
    const u = userEvent.setup();
    renderApp('/login');
    await u.click(await screen.findByRole('button', { name: /create an account/i }));
    await u.click(screen.getByRole('button', { name: /create team lead account/i }));
    const dialog = screen.getByRole('dialog', { name: /create account/i });
    await u.type(within(dialog).getByLabelText(/email address/i), 'new.lead@example.com');
    await u.type(within(dialog).getByLabelText(/^new password$/i), 'SecurePassword123!');
    await u.type(within(dialog).getByLabelText(/re-enter new password/i), 'SecurePassword123!');
    await u.click(within(dialog).getByRole('button', { name: /continue/i }));

    expect(await screen.findByText('Team created successfully.')).toBeInTheDocument();
    expect(screen.getByText(code)).toBeInTheDocument();
    expect(screen.queryByText(/total team members/i)).not.toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: /continue to dashboard/i }));
    expect(await screen.findByText(/total team members/i)).toBeInTheDocument();
    expect(net.registerLead).toHaveBeenCalledWith({
      email: 'new.lead@example.com',
      password: 'SecurePassword123!',
      re_enter_password: 'SecurePassword123!',
    });
  });

  it('toggles password visibility and hides demo credentials by default', async () => {
    const u = userEvent.setup();
    renderApp('/login');
    const pw = await screen.findByLabelText(/^password/i);
    expect(pw).toHaveAttribute('type', 'password');
    await u.click(screen.getByRole('button', { name: /show password/i }));
    expect(pw).toHaveAttribute('type', 'text');
    expect(screen.queryByText(/demo credentials/i)).not.toBeInTheDocument();
  });
});

describe('Protected routes and role-based navigation', () => {
  it('sends anonymous visitors to /login', async () => {
    asUser(null);
    renderApp('/employee/suggestions');
    expect(await screen.findByRole('heading', { name: /sign in to workspace/i })).toBeInTheDocument();
  });

  it('sends anonymous visitors from / to /login', async () => {
    asUser(null);
    renderApp('/');
    expect(await screen.findByRole('heading', { name: /sign in to workspace/i })).toBeInTheDocument();
  });

  it('keeps an employee out of Team Lead pages', async () => {
    asUser(employee);
    renderApp('/lead/review');
    expect(await screen.findByText(/welcome back, maya lin/i)).toBeInTheDocument();
    expect(screen.queryByText(/suggestion review/i)).not.toBeInTheDocument();
  });

  it('keeps a team lead out of employee pages', async () => {
    asUser(lead);
    renderApp('/employee/submit');
    expect(await screen.findByText(/total team members/i)).toBeInTheDocument();
  });

  it('shows employee-only navigation to employees', async () => {
    asUser(employee);
    renderApp('/employee');
    const nav = await screen.findByRole('navigation', { name: /employee navigation/i });
    for (const label of ['Home', 'My Suggestions', 'Profile', 'Logout']) expect(within(nav).getByText(label)).toBeInTheDocument();
    expect(within(nav).queryByText(/team overview|project access|suggestion review/i)).not.toBeInTheDocument();
    await waitFor(() => expect(within(nav).getByText('03')).toBeInTheDocument());   // submitted-count badge from API
  });

  it('shows lead-only navigation to team leads', async () => {
    asUser(lead);
    renderApp('/lead');
    const nav = await screen.findByRole('navigation', { name: /team lead navigation/i });
    for (const label of ['Dashboard', 'Team Overview', 'Project Access', 'Suggestion Review', 'Settings', 'Logout']) expect(within(nav).getByText(label)).toBeInTheDocument();
    expect(within(nav).queryByText(/my suggestions/i)).not.toBeInTheDocument();
  });

  it('logs out, clears the session and returns to /login', async () => {
    asUser(employee);
    net.logout.mockResolvedValue(undefined);
    const u = userEvent.setup();
    renderApp('/employee');
    await u.click(await screen.findByRole('button', { name: /logout/i }));
    expect(await screen.findByRole('heading', { name: /sign in to workspace/i })).toBeInTheDocument();
    expect(net.logout).toHaveBeenCalled();
  });

  it('shows the 404 page for unknown routes', async () => {
    asUser(employee);
    renderApp('/nope/nothing');
    expect(await screen.findByText(/isn’t in the index/i)).toBeInTheDocument();
  });
});
