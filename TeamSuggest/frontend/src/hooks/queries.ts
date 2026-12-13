import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { employeeApi, leadApi, metaApi } from '../services/endpoints';
import type { ListParams, SuggestionCreate, SuggestionStatus } from '../types/api';

const MIN = 60_000;
export const qk = {
  meta: ['meta'] as const,
  emp: ['employee'] as const,
  lead: ['lead'] as const,
};

export const useMeta = () => useQuery({ queryKey: qk.meta, queryFn: metaApi.get, staleTime: 60 * MIN });

// ---- employee
export const useEmployeeDashboard = (enabled = true) => useQuery({ queryKey: [...qk.emp, 'dashboard'], queryFn: employeeApi.dashboard, staleTime: MIN / 2, enabled });
export const useEmployeeProjects = () => useQuery({ queryKey: [...qk.emp, 'projects'], queryFn: employeeApi.projects, staleTime: MIN });
export const useEmployeeSuggestions = (p: ListParams) =>
  useQuery({ queryKey: [...qk.emp, 'suggestions', p], queryFn: () => employeeApi.suggestions(p), placeholderData: keepPreviousData });
export const useEmployeeSuggestion = (id: string | null) =>
  useQuery({ queryKey: [...qk.emp, 'suggestion', id], queryFn: () => employeeApi.suggestion(id!), enabled: !!id });
export const useCreateSuggestion = () => {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (b: SuggestionCreate) => employeeApi.create(b), onSuccess: () => qc.invalidateQueries({ queryKey: qk.emp }) });
};

// ---- team lead
export const useLeadDashboard = (enabled = true) => useQuery({ queryKey: [...qk.lead, 'dashboard'], queryFn: leadApi.dashboard, staleTime: MIN / 2, enabled });
export const useLeadMembers = () => useQuery({ queryKey: [...qk.lead, 'members'], queryFn: leadApi.members, staleTime: MIN / 2 });
export const useLeadProjects = () => useQuery({ queryKey: [...qk.lead, 'projects'], queryFn: leadApi.projects, staleTime: MIN / 2 });
export const useLeadJoiningCode = () => useQuery({ queryKey: [...qk.lead, 'joining-code'], queryFn: leadApi.joiningCode, staleTime: 0 });
export const useGenerateLeadJoiningCode = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: leadApi.generateJoiningCode,
    onSuccess: () => qc.invalidateQueries({ queryKey: [...qk.lead, 'joining-code'] }),
  });
};
export const useRevokeLeadJoiningCode = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: leadApi.revokeJoiningCode,
    onSuccess: () => qc.invalidateQueries({ queryKey: [...qk.lead, 'joining-code'] }),
  });
};
export const useLeadSuggestions = (p: ListParams, enabled = true) =>
  useQuery({ queryKey: [...qk.lead, 'suggestions', p], queryFn: () => leadApi.suggestions(p), placeholderData: keepPreviousData, enabled });
export const useLeadSuggestion = (id: string | null) =>
  useQuery({ queryKey: [...qk.lead, 'suggestion', id], queryFn: () => leadApi.suggestion(id!), enabled: !!id });
export const useChangeStatus = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: string; status: SuggestionStatus; remarks?: string }) => leadApi.changeStatus(v.id, v.status, v.remarks),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.lead }),
  });
};
