import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { refreshSession, setAccessToken, setSessionLostHandler } from '../services/api';
import { authApi } from '../services/endpoints';
import type { Me } from '../types/api';

type Status = 'loading' | 'authenticated' | 'anonymous';
interface AuthValue {
  status: Status;
  user: Me | null;
  login: (email: string, password: string) => Promise<Me>;
  logout: () => Promise<void>;
  setUser: (u: Me) => void;
}
const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [user, setUser] = useState<Me | null>(null);
  const qc = useQueryClient();

  const clear = useCallback(() => {
    setAccessToken(null);
    setUser(null);
    setStatus('anonymous');
    qc.clear();                         // never keep one user's cached data around for the next login
  }, [qc]);

  // Bootstrap: the in-memory token is gone after a reload, so trade the httpOnly refresh cookie for a new one.
  useEffect(() => {
    let alive = true;
    refreshSession()
      .then((r) => { if (alive) { setUser(r.user); setStatus('authenticated'); } })
      .catch(() => { if (alive) { setUser(null); setStatus('anonymous'); } });
    return () => { alive = false; };
  }, []);

  useEffect(() => { setSessionLostHandler(clear); return () => setSessionLostHandler(null); }, [clear]);

  const login = useCallback(async (email: string, password: string) => {
    const r = await authApi.login(email, password);
    qc.clear();
    setAccessToken(r.access_token);
    setUser(r.user);
    setStatus('authenticated');
    return r.user;
  }, [qc]);

  const logout = useCallback(async () => {
    try { await authApi.logout(); } catch { /* the local session is cleared regardless */ }
    clear();
  }, [clear]);

  const value = useMemo(() => ({ status, user, login, logout, setUser }), [status, user, login, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

export const homePathFor = (role: Me['role']) => (role === 'TEAM_LEAD' ? '/lead' : '/employee');
