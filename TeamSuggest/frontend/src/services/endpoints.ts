import { api } from './api';
import type {
  EmployeeDashboard, EmployeeProject, LeadDashboard, LeadProject, ListParams, Me, Member, Meta, Page,
  ProfileUpdate, RegisterCredentials, PendingRegistration, EmployeeJoin, LeadRegistration,
  JoiningCodeSettings, SuggestionCreate, SuggestionDetail, SuggestionStatus, SuggestionSummary, TokenResponse,
} from '../types/api';

const clean = (p: ListParams) => Object.fromEntries(Object.entries(p).filter(([, v]) => v !== '' && v !== undefined));

export const authApi = {
  login: (email: string, password: string) => api.post<TokenResponse>('/auth/login', { email, password }).then((r) => r.data),
  registerLead: (body: RegisterCredentials) => api.post<LeadRegistration>('/auth/register/team-lead', body).then((r) => r.data),
  registerEmployeePending: (body: RegisterCredentials) => api.post<PendingRegistration>('/auth/register/employee/pending', body).then((r) => r.data),
  registerEmployee: (body: EmployeeJoin) => api.post<TokenResponse>('/auth/register/employee', body).then((r) => r.data),
  logout: () => api.post('/auth/logout').then(() => undefined),
};
export const metaApi = { get: () => api.get<Meta>('/meta').then((r) => r.data) };

export const employeeApi = {
  dashboard: () => api.get<EmployeeDashboard>('/employee/dashboard').then((r) => r.data),
  projects: () => api.get<EmployeeProject[]>('/employee/projects').then((r) => r.data),
  suggestions: (p: ListParams) => api.get<Page<SuggestionSummary>>('/employee/suggestions', { params: clean(p) }).then((r) => r.data),
  suggestion: (id: string) => api.get<SuggestionDetail>(`/employee/suggestions/${id}`).then((r) => r.data),
  create: (body: SuggestionCreate) => api.post<SuggestionDetail>('/employee/suggestions', body).then((r) => r.data),
  updateProfile: (body: ProfileUpdate) => api.patch<Me>('/employee/profile', body).then((r) => r.data),
};

export const leadApi = {
  dashboard: () => api.get<LeadDashboard>('/team-lead/dashboard').then((r) => r.data),
  joiningCode: () => api.get<JoiningCodeSettings>('/team-lead/joining-code').then((r) => r.data),
  generateJoiningCode: () => api.post<JoiningCodeSettings>('/team-lead/joining-code').then((r) => r.data),
  revokeJoiningCode: () => api.post('/team-lead/joining-code/revoke').then(() => undefined),
  members: () => api.get<Member[]>('/team-lead/members').then((r) => r.data),
  projects: () => api.get<LeadProject[]>('/team-lead/projects').then((r) => r.data),
  suggestions: (p: ListParams) => api.get<Page<SuggestionSummary>>('/team-lead/suggestions', { params: clean(p) }).then((r) => r.data),
  suggestion: (id: string) => api.get<SuggestionDetail>(`/team-lead/suggestions/${id}`).then((r) => r.data),
  changeStatus: (id: string, status: SuggestionStatus, remarks?: string) =>
    api.patch<SuggestionDetail>(`/team-lead/suggestions/${id}/status`, { status, remarks: remarks || undefined }).then((r) => r.data),
  updateProfile: (body: ProfileUpdate) => api.patch<Me>('/team-lead/profile', body).then((r) => r.data),
};
