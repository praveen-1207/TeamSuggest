// Resilience E2E against the production topology (Chromium -> prod-sim [Vercel emulation] -> FastAPI -> PostgreSQL).
// Needs: E2E_BASE (https://localhost:5443), E2E_INSECURE=1, NODE_TLS_REJECT_UNAUTHORIZED=0 (self-signed cert),
//        E2E_API_PID + E2E_BACKEND_DIR (restart the local API), E2E_DB_DATA_DIR (local pg_ctl data directory).
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import chromium from '@sparticuz/chromium';
import puppeteer from 'puppeteer-core';
import { assertLoopbackDatabaseUrl, assertLoopbackUrl } from '../scripts/local-target-safety.mjs';

const runFile = promisify(execFile);
process.on('unhandledRejection', (e) => { console.log('FAIL  unhandled rejection  <--', String(e?.message ?? e).slice(0, 200)); process.exit(1); });
const BASE = process.env.E2E_BASE ?? 'https://localhost:5443';
assertLoopbackUrl(BASE, 'E2E_BASE');
const EMAIL = process.env.E2E_EMPLOYEE_EMAIL ?? 'employee@teamsuggest.demo', PW = process.env.E2E_EMPLOYEE_PW ?? 'demo1234';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = []; const problems = [];
let restartedApi = null;
let localBackendDir = null;
const check = (name, ok, extra = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  <-- ' + extra}`); };

const browser = await puppeteer.launch({ args: [...chromium.args, '--no-sandbox', '--ignore-certificate-errors'], executablePath: await chromium.executablePath(), headless: 'shell' });
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 900 });
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
page.on('console', (m) => { if (m.type() === 'error' && !/status of (401|403|409|429|50\d)|ERR_INTERNET_DISCONNECTED|ERR_CONNECTION|ERR_FAILED/.test(m.text())) problems.push(`console: ${m.text().slice(0, 200)}`); });
const timeline = []; const T0 = Date.now();
page.on('response', (r) => { if (r.url().includes('/api/')) timeline.push(`${String(Date.now() - T0).padStart(6)}ms ${r.status()} ${r.request().method()} ${r.url().replace(BASE, '')}`); });
const posts = []; page.on('request', (r) => { if (r.method() === 'POST') posts.push(r.url().replace(BASE, '')); });

const text = (t, timeout = 15000) => page.waitForSelector(`::-p-text(${t})`, { timeout });
const banner = (re = 'waking up', timeout = 12000) => page.waitForFunction((src) => [...document.querySelectorAll('[role=status]')].some((e) => new RegExp(src, 'i').test(e.textContent)), { timeout, polling: 100 }, re);
const noBanner = (timeout = 60000) => page.waitForFunction(() => ![...document.querySelectorAll('[role=status]')].some((e) => /waking up|offline/i.test(e.textContent)), { timeout });
const sim = async (qs) => (await fetch(`${BASE}/__sim/fault?${qs}`, { method: 'POST' })).json();
const api = async (path, init = {}) => fetch(`${BASE}/api/v1${path}`, { ...init, headers: { Origin: BASE, 'content-type': 'application/json', ...(init.headers ?? {}) } });
const cookieValue = async () => (await page.cookies(`${BASE}/api/v1/auth/refresh`)).find((c) => c.name === 'ts_refresh')?.value;
const pgCtl = async (action) => {
  const dataDir = process.env.E2E_DB_DATA_DIR;
  if (!dataDir) throw new Error('E2E_DB_DATA_DIR is required for local PostgreSQL interruption tests');
  const args = ['-D', dataDir, action, '-w'];
  if (action === 'stop') args.push('-m', 'fast');
  await runFile('pg_ctl', args, { windowsHide: true });
};
const localApiTarget = async () => {
  const pid = Number(process.env.E2E_API_PID);
  const backendDir = process.env.E2E_BACKEND_DIR;
  const databaseUrl = process.env.DATABASE_URL;
  if (!Number.isSafeInteger(pid) || pid <= 0 || !backendDir || !databaseUrl) {
    throw new Error('Local API restart requires E2E_API_PID, E2E_BACKEND_DIR, and DATABASE_URL');
  }
  assertLoopbackDatabaseUrl(databaseUrl, 'DATABASE_URL');
  const { stdout } = await runFile('ps', ['-p', String(pid), '-o', 'args='], { windowsHide: true });
  if (!stdout.includes('uvicorn app.main:app') || !stdout.includes('--host 127.0.0.1') || !stdout.includes('--port 8000')) {
    throw new Error('E2E_API_PID does not identify the expected local TeamSuggest API process');
  }
  if (process.env.DATABASE_URL_DIRECT) {
    assertLoopbackDatabaseUrl(process.env.DATABASE_URL_DIRECT, 'DATABASE_URL_DIRECT');
  }
  return { pid, backendDir };
};
const stopLocalApi = async () => {
  const { pid, backendDir } = await localApiTarget();
  localBackendDir = backendDir;
  process.kill(pid, 'SIGTERM');
  await sleep(1500);
};
const restartLocalApi = async () => {
  if (!localBackendDir) throw new Error('Local API must be stopped before it can be restarted');
  const python = process.env.E2E_PYTHON ?? 'python';
  restartedApi = spawn(python, ['-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', '8000', '--no-proxy-headers', '--log-level', 'warning'], {
    cwd: localBackendDir,
    env: process.env,
    stdio: 'ignore',
    windowsHide: true,
  });
  await new Promise((resolve, reject) => {
    restartedApi.once('spawn', resolve);
    restartedApi.once('error', reject);
  });
};

// Each call changes the status filter => a brand-new query key => guaranteed real network GET (never served from cache).
const FILTERS = ['PENDING', 'APPROVED', 'REJECTED', 'UNDER_REVIEW', ''];
let f = 0;
const triggerFetch = async () => { await page.select('main select', FILTERS[f++ % FILTERS.length]); };
const settled = () => page.waitForFunction(() => !document.querySelector('[aria-busy="true"]') && !/LOADING/.test(document.body.textContent), { timeout: 70000 });

try {
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle0' });
  await page.type('#email', EMAIL); await page.type('#password', PW);
  await (await page.waitForSelector('button[type=submit]')).click(); await text('Welcome back');
  await (await page.waitForSelector('nav a[href="/employee/suggestions"]')).click(); await text('SUG-104');

  // ---- R1 cold start on session restore: the API answers 503 twice before it is "awake"
  await page.waitForNetworkIdle({ idleTime: 1000 });        // no background refetch may consume the injected faults
  await sim('reset=1'); await sim('fail=3&status=503');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await banner(); check('R1 cold start: "server is waking up" banner is shown while retrying', true);
  await text('SUG-104', 40000);                          // reload keeps the URL: we are still on My Suggestions
  await noBanner();
  check('R1 cold start: session restored automatically after the 503s (no logout, no manual retry)', page.url().endsWith('/employee/suggestions'));
  check('R1 cold start: banner disappears once the server answers', true);
  await (await page.waitForSelector('nav a[href="/employee/suggestions"]')).click(); await text('SUG-104');

  // ---- R2 slow API (simulated cold-start latency)
  await sim('reset=1'); await sim('delay=6500');
  await triggerFetch();
  await banner(); check('R2 slow API (6.5 s): banner appears for slow requests', true);
  await settled(); await noBanner(15000);
  check('R2 slow API: request completes and banner clears', true);
  await sim('reset=1');

  // ---- R3 network failure and recovery (browser goes offline, then back)
  await page.setOfflineMode(true);
  await triggerFetch(); await banner('offline'); check('R3 network failure: "offline" banner explains the situation', true);
  await sleep(3500); await page.setOfflineMode(false);
  await settled(); await noBanner(30000);
  check('R3 network recovery: data loads automatically once the connection returns (no reload needed)', page.url().endsWith('/employee/suggestions'));

  // ---- R4 expired/invalid access token -> transparent refresh
  let corrupted = false, refreshCalls = 0;
  await page.setRequestInterception(true);
  page.on('response', (r) => { if (r.url().endsWith('/api/v1/auth/refresh')) refreshCalls++; });
  const intercept = (req) => {
    if (!corrupted && req.url().includes('/api/v1/employee/suggestions?') && req.method() === 'GET') { corrupted = true; return req.continue({ headers: { ...req.headers(), authorization: 'Bearer expired.invalid.token' } }); }
    req.continue();
  };
  page.on('request', intercept);
  await triggerFetch(); await settled();
  page.off('request', intercept);                 // detach BEFORE disabling interception (continue() would throw otherwise)
  await page.setRequestInterception(false);
  check('R4 invalid/expired access token: API answered 401, client refreshed once and replayed the request', corrupted && refreshCalls === 1 && page.url().endsWith('/employee/suggestions'), `corrupted=${corrupted} refreshCalls=${refreshCalls}`);

  // ---- R5 refresh-token rotation + reuse detection (cookie value taken from the real browser)
  const before = await cookieValue();
  await page.reload({ waitUntil: 'networkidle0' }); await text('SUG-104');
  const after = await cookieValue();
  check('R5 refresh token rotates on every page load (cookie value changed)', !!before && !!after && before !== after);
  await sleep(11000);                                      // leave the 10 s double-click grace window
  const replay = await api('/auth/refresh', { method: 'POST', headers: { Cookie: `ts_refresh=${before}` } });
  check('R5 an already-rotated refresh token cannot be reused (401)', replay.status === 401, String(replay.status));
  const victim = await api('/auth/refresh', { method: 'POST', headers: { Cookie: `ts_refresh=${after}` } });
  check('R5 reuse detection revoked the whole family (the newest token is dead too)', victim.status === 401, String(victim.status));
  await page.goto(`${BASE}/employee`, { waitUntil: 'networkidle0' });
  check('R5 after theft detection the real user is sent back to /login (no silent access)', page.url().endsWith('/login'));

  // ---- R6 logout invalidates the server-side token
  await page.type('#email', EMAIL); await page.type('#password', PW); await (await page.waitForSelector('button[type=submit]')).click(); await text('Welcome back');
  const live = await cookieValue();
  await (await page.waitForSelector('button::-p-text(Logout)')).click(); await text('Sign in to workspace');
  const afterLogout = await api('/auth/refresh', { method: 'POST', headers: { Cookie: `ts_refresh=${live}` } });
  check('R6 logout revokes the refresh token server-side (replay -> 401)', afterLogout.status === 401, String(afterLogout.status));

  // ---- R7 mutation safety: a failed submit is NOT auto-retried (no duplicates); retrying manually succeeds once
  await page.type('#email', EMAIL); await page.type('#password', PW); await (await page.waitForSelector('button[type=submit]')).click(); await text('Welcome back');
  const countBefore = (await (await api('/employee/suggestions?page_size=1', { headers: { Authorization: `Bearer ${await page.evaluate(async () => (await (await fetch('/api/v1/auth/refresh', { method: 'POST' })).json()).access_token)}` } })).json()).total;
  await page.goto(`${BASE}/employee/submit`, { waitUntil: 'networkidle0' }); await page.waitForSelector('form select');
  const sel = await page.$$('form select'); await sel[0].select((await page.$$eval('form select:first-of-type option', (o) => o[1].value))); await sel[1].select('Performance');
  await page.type('input[maxlength="120"]', 'Resilience test suggestion'); const tas = await page.$$('textarea');
  await tas[0].type('Created by the resilience test to prove no duplicates are created.'); await tas[1].type('Verifies safe failure.'); await tas[2].type('Resilience test run.');
  posts.length = 0; await sim('fail=1&status=503');
  await (await page.waitForSelector('button[type=submit]')).click(); await text('temporarily unavailable', 15000).catch(() => text('went wrong', 3000));
  await sleep(2500);
  check('R7 failed submit shows an error and was sent exactly once (no automatic retry)', posts.filter((u) => u.includes('/employee/suggestions')).length === 1, JSON.stringify(posts));
  posts.length = 0; await (await page.waitForSelector('button[type=submit]')).click(); await text('Suggestion logged with Pending status');
  const tok = await page.evaluate(async () => (await (await fetch('/api/v1/auth/refresh', { method: 'POST' })).json()).access_token);
  const countAfter = (await (await api('/employee/suggestions?page_size=1', { headers: { Authorization: `Bearer ${tok}` } })).json()).total;
  check('R7 exactly ONE suggestion was created after fail + manual retry', countAfter === countBefore + 1, `${countBefore} -> ${countAfter}`);
  await sim('reset=1');
  await page.goto(`${BASE}/employee/suggestions`, { waitUntil: 'networkidle0' }); await text('SUG-');

  // ---- R8 API validation errors (server side, bypassing the UI's own validation)
  const bad = await api('/employee/suggestions', { method: 'POST', headers: { Authorization: `Bearer ${tok}` }, body: JSON.stringify({ project_id: 'x', title: 'a', password: 'leak-me-123' }) });
  const body = await bad.json();
  check('R8 server-side validation: 422 with structured errors and no input echo', bad.status === 422 && body.error.code === 'VALIDATION_ERROR' && !JSON.stringify(body).includes('leak-me-123'), JSON.stringify(body).slice(0, 150));

  // ---- R9 backend restart: kill the API process, bring it back; the user stays logged in
  if (process.env.E2E_API_PID) {
    await stopLocalApi();
    const down = await api('/employee/projects', { headers: { Authorization: `Bearer ${tok}` } });
    check('R9 while the backend is down the proxy answers 502 (not a hang)', down.status === 502, String(down.status));
    await triggerFetch(); await banner(); check('R9 backend down: UI shows the waking/retry banner', true);
    await restartLocalApi();
    await settled(); await noBanner(40000);
    check('R9 backend restarted: UI recovered by itself, session intact (no re-login)', page.url().endsWith('/employee/suggestions'));
  } else check('R9 backend restart: SKIPPED (no E2E_API_PID)', false, 'not run');

  // ---- R10 database interruption: stop only the local server identified by its PostgreSQL data directory
  if (process.env.E2E_DB_DATA_DIR) {
    await pgCtl('stop');
    try {
      await sleep(1500);
      const t0 = Date.now();
      const r = await api('/employee/projects', { headers: { Authorization: `Bearer ${tok}` } }); const j = await r.json();
      check('R10 DB down: API answers 503 DB_UNAVAILABLE with Retry-After and no internals', r.status === 503 && j.error.code === 'DB_UNAVAILABLE' && r.headers.get('retry-after') === '5' && !/psycopg|postgres|127\.0\.0\.1|5432/i.test(JSON.stringify(j)), `${r.status} ${JSON.stringify(j)} (${Date.now() - t0}ms)`);
      const ready = await fetch('http://127.0.0.1:8000/health/ready'); const rj = await ready.json();
      check('R10 DB down: /health/ready reports 503 not_ready (liveness stays up)', ready.status === 503 && rj.checks.database === 'failed' && (await fetch('http://127.0.0.1:8000/health')).status === 200, JSON.stringify(rj));
      await triggerFetch(); await banner(); check('R10 DB down: UI shows the retry banner', true);
    } finally {
      await pgCtl('start');
    }
    await sleep(2500);
    await settled(); await noBanner(60000);
    const rr = await fetch('http://127.0.0.1:8000/health/ready');
    check('R10 DB back: readiness 200 and UI recovered without restarting the API (pool_pre_ping)', rr.status === 200 && page.url().endsWith('/employee/suggestions'), String(rr.status));
  } else check('R10 DB interruption: SKIPPED (no E2E_DB_DATA_DIR)', false, 'not run');

  check('no page errors / unexpected console errors (incl. CSP violations) during the whole run', problems.length === 0, problems.slice(0, 4).join(' | '));
} catch (e) {
  check('resilience run aborted by exception', false, `${e.message.split('\n')[0]} @ ${page.url()}`);
  console.log('--- sim state:', JSON.stringify(await sim('').catch(() => 'n/a')));
  console.log('--- body:', JSON.stringify((await page.evaluate(() => document.body.textContent.replace(/\s+/g, ' ').slice(0, 200)).catch(() => ''))));
  console.log('--- last API responses:\n' + timeline.slice(-10).join('\n'));
} finally {
 if (restartedApi && !restartedApi.killed) restartedApi.kill('SIGTERM');
  await sim('reset=1').catch(() => {}); await browser.close();
  const failed = results.filter((r) => !r).length;
  console.log(`\nRESILIENCE: ${results.length - failed} passed, ${failed} failed, ${results.length} total`);
  if (problems.length) console.log('Browser problems:\n  ' + problems.slice(0, 6).join('\n  '));
  process.exit(failed ? 1 : 0);
}
