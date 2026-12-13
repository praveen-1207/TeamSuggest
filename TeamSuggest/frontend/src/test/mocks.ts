import { vi, type Mock } from 'vitest';
import * as api from '../services/api';
import * as endpoints from '../services/endpoints';

// Registered as a Vitest setup file: the network layer is mocked for every frontend test (no real I/O).
vi.mock('../services/api', async (orig) => ({
  ...(await orig<typeof import('../services/api')>()),
  refreshSession: vi.fn(), setAccessToken: vi.fn(), setSessionLostHandler: vi.fn(),
}));
vi.mock('../services/endpoints', () => {
  const f = () => vi.fn();
  return {
    authApi: {
      login: f(), logout: f(), registerLead: f(), registerEmployeePending: f(), registerEmployee: f(),
    },
    metaApi: { get: f() },
    employeeApi: { dashboard: f(), projects: f(), suggestions: f(), suggestion: f(), create: f(), updateProfile: f() },
    leadApi: {
      dashboard: f(), joiningCode: f(), generateJoiningCode: f(), revokeJoiningCode: f(),
      members: f(), projects: f(), suggestions: f(), suggestion: f(), changeStatus: f(), updateProfile: f(),
    },
  };
});

const m = <T,>(fn: T) => fn as unknown as Mock;
export const net = {
  refreshSession: m(api.refreshSession),
  login: m(endpoints.authApi.login), logout: m(endpoints.authApi.logout),
  registerLead: m(endpoints.authApi.registerLead),
  registerEmployeePending: m(endpoints.authApi.registerEmployeePending),
  registerEmployee: m(endpoints.authApi.registerEmployee),
  meta: m(endpoints.metaApi.get),
  emp: Object.fromEntries(Object.entries(endpoints.employeeApi).map(([k, v]) => [k, m(v)])) as Record<keyof typeof endpoints.employeeApi, Mock>,
  lead: Object.fromEntries(Object.entries(endpoints.leadApi).map(([k, v]) => [k, m(v)])) as Record<keyof typeof endpoints.leadApi, Mock>,
};
