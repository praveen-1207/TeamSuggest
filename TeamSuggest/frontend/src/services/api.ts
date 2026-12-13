import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import type { ApiErrorBody, TokenResponse } from '../types/api';

const baseURL = `${(import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '')}/api/v1`;

/**
 * The access token lives ONLY in memory (module scope): nothing sensitive in localStorage/sessionStorage,
 * so an XSS cannot exfiltrate a long-lived credential. The long-lived refresh token is an httpOnly cookie
 * that JavaScript can never read.
 */
let accessToken: string | null = null;
let onSessionLost: (() => void) | null = null;
export const setAccessToken = (t: string | null) => { accessToken = t; };
export const getAccessToken = () => accessToken;
export const setSessionLostHandler = (fn: (() => void) | null) => { onSessionLost = fn; };

export const api = axios.create({ baseURL, withCredentials: true, timeout: 25_000 });

// ---------------------------------------------------------------------------------------------------------------
// Free-tier hosting (Render) sleeps when idle and needs ~1 minute to wake up; Neon needs a few seconds too.
// Requests that are slow or hit a transient failure are tracked so the UI can say "server is waking up".
// ---------------------------------------------------------------------------------------------------------------
type Listener = () => void;
let waking = false;
const listeners = new Set<Listener>();
const setWaking = (v: boolean) => { if (v !== waking) { waking = v; listeners.forEach((l) => l()); } };
export const serverWake = {
  subscribe: (l: Listener) => { listeners.add(l); return () => { listeners.delete(l); }; },
  getSnapshot: () => waking,
};

const SLOW_MS = 4_000;                          // a request pending this long probably means a cold start
const AUTH_TIMEOUT_MS = 75_000;                 // longer than a cold start: WAIT for login/refresh instead of aborting them
const RETRY_DELAYS_MS = [1_500, 3_000, 5_000, 8_000, 12_000];
const isAuthCall = (url?: string) => /\/auth\/(login|refresh)$/.test(url ?? '');
const isIdempotent = (method?: string) => ['get', 'head', 'options'].includes((method ?? 'get').toLowerCase());

type Tracked = InternalAxiosRequestConfig & { _retried?: boolean; _skipRefresh?: boolean; _attempt?: number; _slowTimer?: ReturnType<typeof setTimeout>; _retryDelays?: number[] };

api.interceptors.request.use((cfg: Tracked) => {
  if (accessToken) cfg.headers.Authorization = `Bearer ${accessToken}`;
  if (isAuthCall(cfg.url)) cfg.timeout = AUTH_TIMEOUT_MS;
  clearTimeout(cfg._slowTimer);
  cfg._slowTimer = setTimeout(() => setWaking(true), SLOW_MS);
  return cfg;
});

/** Single-flight: concurrent 401s (and React StrictMode double effects) share ONE refresh call. */
let refreshing: Promise<TokenResponse> | null = null;
export function refreshSession(): Promise<TokenResponse> {
  const attempt = () => api.post<TokenResponse>('/auth/refresh', undefined, { _skipRefresh: true } as object);
  refreshing ??= attempt()
    .catch(async (err) => {
      // Another tab / a fast reload rotated the cookie a moment ago: the browser now holds the winner's
      // new cookie, so one short wait + retry succeeds. Any other failure is a real logout.
      if (errorCode(err) !== 'REFRESH_RACE') throw err;
      await new Promise((r) => setTimeout(r, 300));
      return attempt();
    })
    .then((r) => { accessToken = r.data.access_token; return r.data; })
    .finally(() => { refreshing = null; });
  return refreshing;
}

api.interceptors.response.use(
  (r) => { const c = r.config as Tracked; clearTimeout(c._slowTimer); if (r.status < 500) setWaking(false); return r; },
  async (error: AxiosError<ApiErrorBody>) => {
    const cfg = error.config as Tracked | undefined;
    if (cfg) clearTimeout(cfg._slowTimer);
    const status = error.response?.status;

    // ---- transient failures: retry only where it cannot cause duplicate side effects
    if (cfg) {
      const gatewayDown = status === 502 || status === 503 || status === 504;
      const noResponse = !error.response;
      const timedOut = error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT';
      const retryable = isIdempotent(cfg.method)
        ? noResponse || gatewayDown
        : isAuthCall(cfg.url) && (gatewayDown || (noResponse && !timedOut));   // never re-send a timed-out refresh/login
      const delays = cfg._retryDelays ?? RETRY_DELAYS_MS;
      const attempt = cfg._attempt ?? 0;
      if (retryable && attempt < delays.length) {
        cfg._attempt = attempt + 1;
        setWaking(true);
        await new Promise((r) => setTimeout(r, delays[attempt]));
        return api(cfg);
      }
    }
    if (error.response && error.response.status < 500) setWaking(false);

    // ---- expired/invalid access token: refresh once, then replay the request
    if (status === 401 && cfg && !cfg._retried && !cfg._skipRefresh && !cfg.url?.includes('/auth/login')) {
      cfg._retried = true;
      try {
        await refreshSession();
        return api(cfg);
      } catch {
        accessToken = null;
        onSessionLost?.();
      }
    }
    return Promise.reject(error);
  },
);

/** Human-readable message from the uniform backend error body (never leaks internals). */
export function errorMessage(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (axios.isAxiosError<ApiErrorBody>(err)) {
    if (!err.response) return 'Cannot reach the server. Check your connection and try again.';
    const body = err.response.data?.error;
    if (body?.message) return body.message;
  }
  return fallback;
}

export function errorCode(err: unknown): string | undefined {
  return axios.isAxiosError<ApiErrorBody>(err) ? err.response?.data?.error?.code : undefined;
}

export function fieldErrors(err: unknown): Record<string, string> {
  if (!axios.isAxiosError<ApiErrorBody>(err)) return {};
  const details = err.response?.data?.error?.details;
  if (!Array.isArray(details)) return {};
  return Object.fromEntries(details.filter((d) => d?.field).map((d: { field: string; message: string }) => [d.field, d.message]));
}
