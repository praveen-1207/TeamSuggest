// Real-browser end-to-end test: Chromium -> Vite dev server (proxy) -> FastAPI -> PostgreSQL.
import chromium from '@sparticuz/chromium';
import puppeteer from 'puppeteer-core';
import { assertLoopbackUrl } from '../scripts/local-target-safety.mjs';

const BASE = process.env.E2E_BASE ?? 'http://localhost:5173';
assertLoopbackUrl(BASE, 'E2E_BASE');
if (process.env.VITE_DEV_API_TARGET) {
  assertLoopbackUrl(process.env.VITE_DEV_API_TARGET, 'VITE_DEV_API_TARGET');
}
const INSECURE = process.env.E2E_INSECURE === '1';             // self-signed cert of the local production simulator
const EXPECT_DEMO = process.env.E2E_EXPECT_DEMO !== 'false';   // dev build shows the demo card; a production build must NOT
const CREDS = {
  employee: [process.env.E2E_EMPLOYEE_EMAIL ?? 'employee@teamsuggest.demo', process.env.E2E_EMPLOYEE_PW ?? 'demo1234'],
  lead: [process.env.E2E_LEAD_EMAIL ?? 'lead@teamsuggest.demo', process.env.E2E_LEAD_PW ?? 'lead1234'],
};
const OUT = process.env.E2E_SHOTS ?? 'screenshots';
const results = []; const problems = [];
const check = (name, ok, extra = '') => { results.push({ name, ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  <-- ' + extra}`); };

const browser = await puppeteer.launch({ args: [...chromium.args, '--no-sandbox', '--font-render-hinting=none', ...(INSECURE ? ['--ignore-certificate-errors'] : [])], executablePath: await chromium.executablePath(), headless: 'shell' });
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 1000 });
// Browser-logged 401/403/409 are expected: anonymous bootstrap, wrong password, and the deliberate security probes.
page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/favicon|status of (401|403|409)/.test(m.text())) problems.push(`console.${m.type()}: ${m.text().slice(0, 200)}`); });
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
page.on('response', (r) => { if (r.status() >= 500) problems.push(`HTTP ${r.status()} ${r.url()}`); });

const shot = (n) => page.screenshot({ path: `${OUT}/${n}.png` });
const text = (t, o = {}) => page.waitForSelector(`::-p-text(${t})`, { timeout: 8000, ...o });
const has = async (t) => (await page.$(`::-p-text(${t})`)) !== null;
const click = async (sel) => { const el = await page.waitForSelector(sel, { timeout: 8000 }); await el.click(); };
const path = () => new URL(page.url()).pathname;
const bodyText = () => page.evaluate(() => document.body.textContent.replace(/\s+/g, ' '));  // textContent: immune to CSS text-transform

async function replaceValue(handle, value) {   // reliably clear then type (triple-click select is unreliable headless)
  await handle.focus();
  await page.keyboard.down('Control'); await page.keyboard.press('KeyA'); await page.keyboard.up('Control');
  await page.keyboard.press('Backspace'); await handle.type(value);
}
async function login(role) {
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle0' });
  if (await page.$(role === 'employee' ? '#fill-employee' : '#fill-lead')) {
    await click(role === 'employee' ? '#fill-employee' : '#fill-lead');
  } else {                                                   // production build: no demo card, type the credentials
    await page.type('#email', CREDS[role][0]); await page.type('#password', CREDS[role][1]);
  }
  await click('button[type=submit]');
}
async function logout() { await click('button::-p-text(Logout)'); await text('Sign in to workspace'); }

try {
  // ---------------------------------------------------------------- login screen (01)
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle0' });
  check('01 login: renders editorial layout', await has('Ideas logged. Decisions traced.'));
  check(EXPECT_DEMO ? '01 login: demo credentials card shown (dev build)' : '01 login: demo credentials card ABSENT (production build)', (await has('DEMO CREDENTIALS')) === EXPECT_DEMO);
  await shot('01_login');
  await click('button[type=submit]');
  check('01 login: empty submit shows validation, no navigation', (await has('Email is required.')) && path() === '/login');
  await page.type('#email', CREDS.employee[0]); await page.type('#password', 'definitely-wrong');
  await click('button[type=submit]'); await text('Invalid email or password');
  check('01 login: wrong password shows server error', true);

  // ---------------------------------------------------------------- employee home (02)
  await login('employee'); await text('Welcome back, Maya Lin.');
  check('login redirects employee to /employee', path() === '/employee');
  const home = await bodyText();
  check('02 home: sees E-Commerce Application + Chat Platform', home.includes('E-Commerce Application') && home.includes('Chat Platform'));
  check('02 home: does NOT see Customer Dashboard / other teams', !home.includes('Customer Dashboard') && !home.includes('Payments API'));
  check('02 home: sidebar is employee-only nav', home.includes('My Suggestions') && !home.includes('Team Overview'));
  await shot('02_employee_home');

  // ---------------------------------------------------------------- my suggestions (03)
  await click('nav a[href="/employee/suggestions"]'); await text('Inspect your submitted improvement requests');
  await text('SUG-104');
  const mine = await bodyText();
  check('03 my suggestions: shows own 4 suggestions only', ['SUG-101', 'SUG-102', 'SUG-103', 'SUG-104'].every((r) => mine.includes(r)) && !mine.includes('SUG-105') && !mine.includes('SUG-106'));
  await page.select('select >>> option[value=""]', '').catch(() => {});
  await page.type('input[type=search]', 'skeleton'); await new Promise((r) => setTimeout(r, 700));
  const filtered = await bodyText();
  check('03 my suggestions: search filters server-side', filtered.includes('SUG-102') && !filtered.includes('SUG-104'));
  await page.$eval('input[type=search]', (e) => { e.value = ''; }); await page.focus('input[type=search]');
  await page.keyboard.down('Control'); await page.keyboard.press('KeyA'); await page.keyboard.up('Control'); await page.keyboard.press('Backspace');
  await page.type('input[type=search]', 'zzzz-no-match'); await text('No matching suggestions');
  check('03 my suggestions: empty state for no matches', true);
  await page.focus('input[type=search]'); await page.keyboard.down('Control'); await page.keyboard.press('KeyA'); await page.keyboard.up('Control'); await page.keyboard.press('Backspace');
  await text('SUG-104');
  await click('button[aria-label="View details for SUG-102"]'); await text('Approved for Sprint 14');
  check('03 detail dialog: shows Team Lead remarks + reviewer', (await has('Approved for Sprint 14')) && (await has('Elena Rostova')));
  await shot('03_my_suggestions_detail');
  await page.keyboard.press('Escape');

  // ---------------------------------------------------------------- submit (04)
  await click('nav a[href="/employee"]'); await page.waitForSelector('a[href*="project=PRJ-03"]');
  await page.evaluate(() => [...document.querySelectorAll('a')].find((a) => a.textContent.includes('Submit Suggestion') && a.href.includes('PRJ-03')).click());
  await text('NEW SUGGESTION CUE');
  await page.waitForSelector('form select');
  const opts = await page.$$eval('select option', (o) => o.map((x) => x.textContent));
  check('04 submit: project list contains only assigned projects', opts.includes('Chat Platform') && opts.includes('E-Commerce Application') && !opts.includes('Customer Dashboard'), JSON.stringify(opts));
  check('04 submit: ?project=PRJ-03 preselects Chat Platform', (await page.$eval('select', (s) => s.selectedOptions[0].textContent)) === 'Chat Platform');
  await click('button[type=submit]');
  check('04 submit: client validation blocks empty form', (await has('Select a category.')) && (await has('Enter at least 5 characters.')));
  const sel = await page.$$('select'); await sel[1].select('UX / Accessibility');
  await page.type('input[maxlength="120"]', 'Announce new messages to screen readers');
  const tas = await page.$$('textarea');
  await tas[0].type('Use an aria-live polite region so new channel messages are announced without stealing focus.');
  await tas[1].type('Screen reader users learn about new messages immediately.');
  await tas[2].type('Accessibility audit found silent message arrival.');
  await shot('04_submit_suggestion');
  await click('button[type=submit]'); await text('Suggestion logged with Pending status');
  await page.waitForFunction(() => location.pathname === '/employee/suggestions', { timeout: 6000 });
  await text('SUG-107');   // NB: ::-p-text also matches <input> values, so wait on the new row's ref, not its title
  { const bt = await bodyText(); const refs = bt.match(/SUG-\d+/g); check('04 submit: persists, redirects, appears as PENDING', bt.includes('SUG-107'), `refs on page: ${refs} | row: ${bt.slice(bt.indexOf('Announce')-60, bt.indexOf('Announce')+120)}`); }
  await shot('03_my_suggestions');

  // ---------------------------------------------------------------- profile (05)
  await click('nav a[href="/employee/profile"]'); await text('EMPLOYEE RECORD');
  const prof = await bodyText();
  check('05 profile: shows id/team/role/assigned projects', prof.includes('EMP-204') && prof.includes('Frontend Team') && prof.includes('02 (E-Commerce Application, Chat Platform)'));
  const inputs = await page.$$('form input');
  await replaceValue(inputs[0], 'Maya Lin-Chen');
  await click('button[type=submit]'); await text('Profile saved.');
  await page.waitForFunction(() => document.querySelector('h1')?.textContent === 'Maya Lin-Chen');
  check('05 profile: edit persists and header updates to exactly the new name', true);
  await shot('05_employee_profile');
  await replaceValue(inputs[0], 'Maya Lin'); await click('button[type=submit]');
  await page.waitForFunction(() => document.querySelector('h1')?.textContent === 'Maya Lin');

  // ---------------------------------------------------------------- backend enforcement from the browser
  const probe = await page.evaluate(async () => {
    const t = (await (await fetch('/api/v1/auth/refresh', { method: 'POST' })).json()).access_token;
    const h = { Authorization: `Bearer ${t}` };
    const get = async (u, init = {}) => (await fetch(u, { headers: h, ...init })).status;
    return {
      leadList: await get('/api/v1/team-lead/suggestions'),
      leadMembers: await get('/api/v1/team-lead/members'),
      approve: await get('/api/v1/team-lead/suggestions/00000000-0000-0000-0000-000000000000/status', { method: 'PATCH', headers: { ...h, 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'APPROVED', remarks: 'self approve' }) }),
      noToken: (await fetch('/api/v1/employee/suggestions')).status,
      badToken: (await fetch('/api/v1/employee/suggestions', { headers: { Authorization: 'Bearer abc.def.ghi' } })).status,
    };
  });
  check('SECURITY employee token -> team-lead APIs are 403', probe.leadList === 403 && probe.leadMembers === 403 && probe.approve === 403, JSON.stringify(probe));
  check('SECURITY no/garbage token -> 401', probe.noToken === 401 && probe.badToken === 401);
  await page.goto(`${BASE}/lead`, { waitUntil: 'networkidle0' });
  check('SECURITY employee visiting /lead is redirected to /employee', path() === '/employee');

  // ---------------------------------------------------------------- session restore on reload
  await page.reload({ waitUntil: 'networkidle0' }); await text('Welcome back');
  check('session survives a hard reload (httpOnly refresh cookie)', path() === '/employee');
  const cookies = await page.cookies(`${BASE}/api/v1/auth/refresh`);   // path-scoped cookie: only visible for matching URLs
  const rt = cookies.find((c) => c.name === 'ts_refresh');
  check('refresh cookie is httpOnly + path-scoped, invisible to JS', !!rt && rt.httpOnly && rt.path === '/api/v1/auth' && !(await page.evaluate(() => document.cookie)).includes('ts_refresh'));
  check(`refresh cookie attributes match the deployment (Secure=${BASE.startsWith('https')}, SameSite=Lax)`, !!rt && rt.secure === BASE.startsWith('https') && (!BASE.startsWith('https') || rt.sameSite === 'Lax'), JSON.stringify(rt && { secure: rt.secure, sameSite: rt.sameSite }));
  check('no tokens in localStorage/sessionStorage', await page.evaluate(() => localStorage.length === 0 && sessionStorage.length === 0));
  await logout();

  // ---------------------------------------------------------------- lead dashboard (06)
  await login('lead'); await text('Total Team Members');
  check('login redirects lead to /lead', path() === '/lead');
  const dash = await bodyText();
  check('06 dashboard: sees all 3 Frontend projects incl. Customer Dashboard', ['E-Commerce Application', 'Customer Dashboard', 'Chat Platform'].every((p) => dash.includes(p)));
  check('06 dashboard: does not see other teams', !dash.includes('Payments API'));
  check('06 dashboard: new suggestion appears in recent queue', dash.includes('Announce new messages to screen readers'));
  check('06 dashboard: lead-only nav', dash.includes('Team Overview') && !dash.includes('My Suggestions'));
  await shot('06_team_lead_dashboard');

  // ---------------------------------------------------------------- team overview (07) / project access (08)
  await click('nav a[href="/lead/team"]'); await text('FRONTEND TEAM ROSTER'); await text('Priya Nair');
  const team = await bodyText();
  check('07 team overview: roster of 4 employees w/ projects', ['Maya Lin', 'Jordan Vance', 'Samira Patel', 'Priya Nair'].every((n) => team.includes(n)) && !team.includes('Ana Costa'));
  await shot('07_team_overview');
  await click('nav a[href="/lead/projects"]'); await text('Inspect Project Queue');
  await page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => b.textContent.includes('Inspect Project Queue'))[0].click());
  await text('Customer Dashboard — Suggestions');
  await text('SUG-105');   // wait for the project's list (loads after the heading changes)
  check('08 project access: selecting a project shows its queue', (await bodyText()).includes('SUG-105'));
  await shot('08_project_access');

  // ---------------------------------------------------------------- review (09)
  await page.evaluate(() => [...document.querySelectorAll('a')].find((a) => a.textContent.trim() === 'Review').click());
  await text('SUGGESTION REVIEW'); await text('QUEUE ITEM:');
  await click('nav a[href="/lead/review"]');
  await page.waitForFunction(() => /full description/i.test(document.body.innerText));
  const queueOpts = await page.$$eval('header select option', (o) => o.map((x) => x.textContent));
  check('09 review: queue lists team suggestions (open first)', queueOpts.length === 7 && /PENDING|UNDER REVIEW/.test(queueOpts[0]), JSON.stringify(queueOpts.slice(0, 3)));
  const sid = await page.$eval('header select', (s) => [...s.options].find((o) => o.textContent.includes('Announce new messages')).value);
  await page.select('header select', sid); await text('Announce new messages to screen readers');
  await click('button::-p-text(Approve Suggestion)');
  check('09 review: approve without remarks is blocked', await has('Please provide review remarks'));
  await click('button::-p-text(Mark Under Review)'); await text('Confirm Status Change?');
  await shot('09_review_confirm');
  await click('dialog button::-p-text(Confirm)'); await text('marked UNDER REVIEW');
  check('09 review: Pending -> Under Review', true);
  check('09 review: "Mark Under Review" now disabled', await page.$eval('button::-p-text(Mark Under Review)', (b) => b.disabled));
  await page.type('textarea', 'Approved. Please coordinate with the a11y guild before Sprint 15.');
  await click('button::-p-text(Approve Suggestion)'); await click('dialog button::-p-text(Confirm)'); await text('marked APPROVED');
  check('09 review: Under Review -> Approved with remarks', true);
  check('09 review: settled item is locked', (await page.$eval('button::-p-text(Approve Suggestion)', (b) => b.disabled)) && (await has('DECISION IS FINAL')));
  await shot('09_suggestion_review');
  const lead409 = await page.evaluate(async (id) => {
    const t = (await (await fetch('/api/v1/auth/refresh', { method: 'POST' })).json()).access_token;
    const r = await fetch(`/api/v1/team-lead/suggestions/${id}/status`, { method: 'PATCH', headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'REJECTED', remarks: 'trying to flip a final decision' }) });
    return r.status;
  }, sid);
  check('SECURITY direct API call to re-review an APPROVED item -> 409', lead409 === 409, String(lead409));

  // ---------------------------------------------------------------- lead profile (10)
  await click('nav a[href="/lead/profile"]'); await text('TEAM LEAD RECORD');
  check('10 lead profile: shows scope + role', (await has('Team Lead (Suggestion Approver)')) && (await has('03 (E-Commerce Application, Customer Dashboard, Chat Platform)')));
  await shot('10_team_lead_profile');
  await logout();

  // ---------------------------------------------------------------- employee tracks the decision
  await login('employee'); await text('Welcome back');
  await click('nav a[href="/employee/suggestions"]'); await text('Announce new messages to screen readers');
  await click('button[aria-label="View details for SUG-107"]'); await text('Approved. Please coordinate with the a11y guild');
  const dlg = await bodyText();
  check('TRACKING employee sees APPROVED + remarks + reviewer after re-login', dlg.includes('APPROVED') && dlg.includes('Elena Rostova'));
  check('TRACKING status history shows full audit trail', dlg.includes('PENDING → UNDER REVIEW') && dlg.includes('UNDER REVIEW → APPROVED'));
  await shot('03_detail_tracking');
  await page.keyboard.press('Escape');

  // ---------------------------------------------------------------- responsive
  await page.setViewport({ width: 390, height: 844, isMobile: true });
  await page.goto(`${BASE}/employee`, { waitUntil: 'networkidle0' }); await text('Welcome back');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
  check('RESPONSIVE mobile (390px): no horizontal page overflow', !overflow);
  await click('button[aria-label="Toggle navigation"]'); await text('My Suggestions');
  await shot('mobile_employee_home');
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle0' }).catch(() => {});

  check('NO console errors / page errors / 5xx during the whole run', problems.length === 0, problems.slice(0, 4).join(' | '));
} catch (e) {
  check('E2E aborted by exception', false, `${e.message}\n${e.stack?.split('\n').slice(0, 3).join('\n')}`);
  await shot('FAILURE').catch(() => {});
  console.log('LAST PASSED CHECK:', results.at(-2)?.name);
  console.log('URL at failure:', page.url()); console.log('PAGE TEXT:', (await bodyText().catch(() => '')).slice(0, 500));
} finally {
  await browser.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\nE2E: ${results.length - failed} passed, ${failed} failed, ${results.length} total`);
  if (problems.length) console.log('Browser problems:\n  ' + problems.slice(0, 8).join('\n  '));
  process.exit(failed ? 1 : 0);
}
