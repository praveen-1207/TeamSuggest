import { act, render, screen } from '@testing-library/react';
import { AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ServerStatusBanner } from '../components/common/ServerStatusBanner';
import { api, serverWake } from '../services/api';

type Step = 'ok' | 'net' | 'timeout' | number;          // number = HTTP status
const original = api.defaults.adapter;
let calls: InternalAxiosRequestConfig[] = [];

function script(steps: Step[], delayMs = 0) {
  let i = 0;
  api.defaults.adapter = async (cfg) => {
    calls.push(cfg);
    const step = steps[Math.min(i++, steps.length - 1)]!;
    if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
    const resp = (status: number) => ({ data: { error: { code: 'X', message: 'm' } }, status, statusText: '', headers: {}, config: cfg }) as AxiosResponse;
    if (step === 'ok') return resp(200);
    if (step === 'net') throw new AxiosError('Network Error', 'ERR_NETWORK', cfg);
    if (step === 'timeout') throw new AxiosError('timeout', 'ECONNABORTED', cfg);
    throw new AxiosError('fail', 'ERR_BAD_RESPONSE', cfg, {}, resp(step));
  };
}
const flush = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

beforeEach(() => { vi.useFakeTimers(); calls = []; });
afterEach(() => { vi.useRealTimers(); api.defaults.adapter = original; });

describe('transient-failure handling (free-tier cold starts)', () => {
  it('retries an idempotent GET through network errors, flags "waking", then recovers', async () => {
    script(['net', 'net', 'ok']);
    const p = api.get('/employee/projects');
    await flush(100);
    expect(serverWake.getSnapshot()).toBe(true);                // visible to the UI while retrying
    await flush(1_500 + 3_000 + 100);
    await expect(p).resolves.toMatchObject({ status: 200 });
    expect(calls).toHaveLength(3);
    expect(serverWake.getSnapshot()).toBe(false);               // cleared on success
  });

  it.each([502, 503, 504])('retries a GET on gateway status %i and gives up after 5 retries', async (status) => {
    script([status]);
    const p = api.get('/team-lead/dashboard').catch((e) => e);
    await flush(1_500 + 3_000 + 5_000 + 8_000 + 12_000 + 100);
    const err = await p;
    expect(err.response.status).toBe(status);
    expect(calls).toHaveLength(6);                              // 1 attempt + 5 retries, then the error surfaces
  });

  it('never retries client errors', async () => {
    script([404]);
    await expect(api.get('/employee/suggestions/x')).rejects.toMatchObject({ response: { status: 404 } });
    expect(calls).toHaveLength(1);
    expect(serverWake.getSnapshot()).toBe(false);
  });

  it('NEVER auto-retries mutations (no duplicate submissions / double reviews), even on network errors or 503', async () => {
    for (const step of ['net', 503, 'timeout'] as Step[]) {
      calls = []; script([step]);
      await expect(api.post('/employee/suggestions', {})).rejects.toBeTruthy();
      await expect(api.patch('/team-lead/suggestions/1/status', {})).rejects.toBeTruthy();
      expect(calls).toHaveLength(2);                            // one attempt each
    }
  });

  it('retries login/refresh when the request provably did not reach the app (503 / connection failure)', async () => {
    script([503, 'net', 'ok']);
    const p = api.post('/auth/login', { email: 'a@b.co', password: 'x' });
    await flush(1_500 + 3_000 + 100);
    await expect(p).resolves.toMatchObject({ status: 200 });
    expect(calls).toHaveLength(3);
  });

  it('does NOT re-send a login/refresh that timed out (it may have been processed and a refresh token rotated)', async () => {
    for (const url of ['/auth/login', '/auth/refresh']) {
      calls = []; script(['timeout', 'ok']);
      await expect(api.post(url, {})).rejects.toMatchObject({ code: 'ECONNABORTED' });
      expect(calls).toHaveLength(1);
    }
  });

  it('uses a 75 s timeout for login/refresh (longer than a cold start) and 25 s for everything else', async () => {
    script(['ok']);
    await api.post('/auth/refresh', {}); await api.get('/employee/projects'); await api.post('/employee/suggestions', {});
    expect(calls.map((c) => c.timeout)).toEqual([75_000, 25_000, 25_000]);
  });

  it('marks the server as waking when a request is merely slow (> 4 s), and clears it afterwards', async () => {
    script(['ok'], 6_000);
    const p = api.get('/employee/dashboard');
    await flush(4_500);
    expect(serverWake.getSnapshot()).toBe(true);
    await flush(2_000);
    await p;
    expect(serverWake.getSnapshot()).toBe(false);
  });

  it('does not flag a fast request', async () => {
    script(['ok'], 200);
    const p = api.get('/employee/dashboard');
    await flush(500); await p;
    expect(serverWake.getSnapshot()).toBe(false);
  });
});

describe('ServerStatusBanner (offline)', () => {
  it('announces loss of connectivity and clears when the connection returns', async () => {
    render(<ServerStatusBanner />);
    const setOnline = (v: boolean) => act(() => { Object.defineProperty(navigator, 'onLine', { value: v, configurable: true }); window.dispatchEvent(new Event(v ? 'online' : 'offline')); });
    setOnline(false);
    expect(screen.getByRole('status')).toHaveTextContent(/offline/i);
    setOnline(true);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});

describe('ServerStatusBanner', () => {
  it('appears while the server is waking and disappears when it responds', async () => {
    render(<ServerStatusBanner />);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    script(['net', 'ok']);
    const p = api.get('/employee/projects');
    await flush(100);
    expect(screen.getByRole('status')).toHaveTextContent(/taking a little longer/i);
    await flush(2_000); await p;
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
