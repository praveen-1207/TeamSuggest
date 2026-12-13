export type Role = 'EMPLOYEE' | 'TEAM_LEAD';
export type SuggestionStatus = 'PENDING' | 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED';

export interface TeamRef { id: string; code: string; name: string; description?: string | null }
export interface ProjectRef { id: string; code: string; name: string }
export interface PersonRef { id: string; full_name: string; employee_code: string }

export interface Me {
  id: string; email: string; full_name: string; employee_code: string;
  job_title: string | null; profile_note: string | null; role: Role; team: TeamRef;
}
export interface TokenResponse { access_token: string; token_type: 'bearer'; expires_in: number; user: Me }

export interface SuggestionSummary {
  id: string; ref: string; title: string; category: string; status: SuggestionStatus;
  project: ProjectRef; submitted_by: PersonRef; created_at: string; updated_at: string;
}
export interface Review { id: string; action: SuggestionStatus; remarks: string | null; reviewer: PersonRef; created_at: string }
export interface HistoryEntry { from_status: SuggestionStatus | null; to_status: SuggestionStatus; changed_by: PersonRef; created_at: string }
export interface SuggestionDetail extends SuggestionSummary {
  description: string; expected_improvement: string; reason: string; reviews: Review[]; history: HistoryEntry[];
}
export interface Page<T> { items: T[]; total: number; page: number; page_size: number }

export interface EmployeeProject { id: string; code: string; name: string; category: string | null; description: string | null; suggestion_count: number }
export interface EmployeeDashboard { me: Me; assigned_projects: EmployeeProject[]; suggestion_total: number; recent_suggestions: SuggestionSummary[] }

export interface ProjectStats { total: number; pending: number; under_review: number; approved: number; rejected: number }
export interface LeadProject {
  id: string; code: string; name: string; category: string | null; description: string | null;
  team_name: string; member_names: string[]; stats: ProjectStats; needs_review: boolean;
}
export interface LeadDashboard {
  me: Me; team: TeamRef;
  kpis: { members: number; projects: number; pending: number; under_review: number; approved: number; rejected: number };
  projects: LeadProject[]; recent_suggestions: SuggestionSummary[];
}
export interface Member { id: string; full_name: string; employee_code: string; email: string; job_title: string | null; assigned_projects: string[]; suggestions_submitted: number }
export interface Meta { categories: string[]; statuses: SuggestionStatus[] }

export interface SuggestionCreate {
  project_id: string; category: string; title: string; description: string; expected_improvement: string; reason: string;
}
export interface ListParams { page?: number; page_size?: number; q?: string; status?: SuggestionStatus | ''; project_id?: string }
export interface ProfileUpdate { display_name?: string; profile_note?: string }

export interface RegisterCredentials { email: string; password: string; re_enter_password: string }
export interface PendingRegistration { email: string }
export interface EmployeeJoin { email: string; joining_code: string }
export interface LeadRegistration extends TokenResponse { joining_code: { code: string; team: TeamRef } }
export interface JoiningCodeSettings {
  code: string | null;
  is_active: boolean;
  created_at: string | null;
  expires_at: string | null;
  team: TeamRef;
}

export interface ApiErrorBody { error: { code: string; message: string; details?: unknown } }
