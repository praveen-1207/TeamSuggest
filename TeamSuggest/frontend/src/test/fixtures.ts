import type { EmployeeDashboard, LeadDashboard, Me, SuggestionDetail, SuggestionSummary } from '../types/api';

export const team = { id: 't1', code: 'TEAM-FE', name: 'Frontend Team', description: 'Customer-facing web apps.' };
export const employee: Me = { id: 'u1', email: 'employee@teamsuggest.demo', full_name: 'Maya Lin', employee_code: 'EMP-204', job_title: 'Frontend Engineer', profile_note: 'Checkout a11y', role: 'EMPLOYEE', team };
export const lead: Me = { id: 'u2', email: 'lead@teamsuggest.demo', full_name: 'Elena Rostova', employee_code: 'LEAD-012', job_title: 'Team Lead', profile_note: null, role: 'TEAM_LEAD', team };

export const person = { id: 'u1', full_name: 'Maya Lin', employee_code: 'EMP-204' };
export const project = (code: string, name: string) => ({ id: `p-${code}`, code, name });

export const summary = (over: Partial<SuggestionSummary> = {}): SuggestionSummary => ({
  id: 's104', ref: 'SUG-104', title: 'Keyboard shortcut for cart quantity', category: 'UX / Accessibility', status: 'PENDING',
  project: project('PRJ-01', 'E-Commerce Application'), submitted_by: person, created_at: '2026-12-08T10:00:00Z', updated_at: '2026-12-08T10:00:00Z', ...over,
});
export const detail = (over: Partial<SuggestionDetail> = {}): SuggestionDetail => ({
  ...summary(), description: 'Allow +/- keys when focusing cart line items.', expected_improvement: 'Reduces friction.', reason: 'Audit flagged steppers.',
  reviews: [], history: [{ from_status: null, to_status: 'PENDING', changed_by: person, created_at: '2026-12-08T10:00:00Z' }], ...over,
});

export const assigned = [
  { id: 'p-PRJ-01', code: 'PRJ-01', name: 'E-Commerce Application', category: 'Web Commerce', description: 'Storefront.', suggestion_count: 2 },
  { id: 'p-PRJ-03', code: 'PRJ-03', name: 'Chat Platform', category: 'Real-Time Messaging', description: 'Messaging.', suggestion_count: 1 },
];
export const employeeDashboard: EmployeeDashboard = { me: employee, assigned_projects: assigned, suggestion_total: 3, recent_suggestions: [summary()] };
export const leadDashboard: LeadDashboard = {
  me: lead, team, kpis: { members: 4, projects: 3, pending: 2, under_review: 1, approved: 2, rejected: 1 },
  projects: [{ id: 'p-PRJ-01', code: 'PRJ-01', name: 'E-Commerce Application', category: 'Web Commerce', description: 'x', team_name: 'Frontend Team', member_names: ['Maya Lin'], stats: { total: 2, pending: 1, under_review: 0, approved: 1, rejected: 0 }, needs_review: true }],
  recent_suggestions: [summary()],
};
