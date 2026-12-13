#!/usr/bin/env node
// Local EMULATION of the Vercel layer, for testing the production topology without Vercel:
//   browser --HTTPS--> this server --(rewrite /api/*)--> FastAPI --> PostgreSQL
// It reads the project's REAL frontend/vercel.json (rewrites + headers incl. CSP) and serves the REAL production build.
// It validates OUR configuration and logic; it is not Vercel and cannot prove Vercel's own behaviour.
//
// Fault injection for resilience tests (control plane, only on this simulator):
//   POST /__sim/fault?fail=N&status=503   -> the next N /api requests get that status without reaching the API
//   POST /__sim/fault?delay=MS            -> every /api request is delayed by MS (simulated cold start)
//   POST /__sim/fault?reset=1             -> clear all faults
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, statSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { assertLoopbackUrl } from './local-target-safety.mjs';

const ROOT = new URL('..', import.meta.url).pathname;
const PORT = Number(process.env.SIM_PORT ?? 5443);
const API = assertLoopbackUrl(process.env.API_ORIGIN ?? 'http://127.0.0.1:8000', 'API_ORIGIN');
const DIST = join(ROOT, 'frontend', 'dist');
const cfg = JSON.parse(readFileSync(join(ROOT, 'frontend', 'vercel.json'), 'utf8'));

// ---- self-signed TLS (so Secure cookies / HSTS / https-only CORS behave exactly like production)
const dir = mkdtempSync(join(tmpdir(), 'prodsim-'));
execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', join(dir, 'k.pem'), '-out', join(dir, 'c.pem'),
  '-days', '1', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost'], { stdio: 'ignore' });
const tls = { key: readFileSync(join(dir, 'k.pem')), cert: readFileSync(join(dir, 'c.pem')) };

// ---- vercel.json -> matchers (path-to-regexp subset used by this project)
const toRegex = (src) => new RegExp('^' + src.replace(/:path\*/g, '(.*)').replace(/\/\(\.\*\)$/, '/(.*)') + '$');
const apiRewrite = cfg.rewrites.find((r) => r.source.startsWith('/api/'));
const spaRewrite = cfg.rewrites.find((r) => r.destination === '/index.html');
const headerRules = (cfg.headers ?? []).map((h) => ({ re: toRegex(h.source), headers: h.headers }));
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.txt': 'text/plain', '.json': 'application/json' };

const fault = { fail: 0, status: 503, delay: 0 };
const HOP = new Set(['connection', 'keep-alive', 'transfer-encoding', 'upgrade', 'proxy-authorization', 'te', 'trailer', 'host']);

function ruleHeaders(path) {            // response headers configured in vercel.json for this path
  const out = {};
  for (const rule of headerRules) if (rule.re.test(path)) for (const h of rule.headers) if (!h.key.toLowerCase().startsWith('x-vercel')) out[h.key] = h.value;
  return out;
}

function proxy(req, res, path) {
  const send = () => {
    const headers = Object.fromEntries(Object.entries(req.headers).filter(([k]) => !HOP.has(k)));
    // Vercel sets X-Forwarded-For to the visitor's address (never trusting a client-supplied value);
    // the Render load balancer then APPENDS the address of its peer (here: this proxy) => "<visitor>, <proxy>".
    const visitor = req.socket.remoteAddress.replace('::ffff:', '');
    headers['x-forwarded-for'] = `${visitor}, 76.76.21.9`;
    headers['x-forwarded-proto'] = 'https';
    headers['x-forwarded-host'] = req.headers.host;
    const up = http.request({ host: API.hostname, port: API.port, method: req.method, path: req.url, headers }, (ur) => {
      const out = { ...ur.headers }; delete out['transfer-encoding'];
      res.writeHead(ur.statusCode, { ...out, ...ruleHeaders(path) });   // node keeps multiple Set-Cookie as an array
      ur.pipe(res);
    });
    up.on('error', () => { if (!res.headersSent) { res.writeHead(502, { 'content-type': 'application/json' }); res.end('{"error":{"code":"BAD_GATEWAY","message":"upstream unreachable"}}'); } });
    req.pipe(up);
  };
  if (fault.fail > 0) { fault.fail--; res.writeHead(fault.status, { 'content-type': 'application/json' }); return res.end('{"error":{"code":"DB_UNAVAILABLE","message":"The database is temporarily unavailable. Please retry shortly."}}'); }
  fault.delay ? setTimeout(send, fault.delay) : send();
}

function serveStatic(req, res, path) {
  let file = normalize(join(DIST, path === '/' ? 'index.html' : path));
  if (!file.startsWith(DIST)) { res.writeHead(403); return res.end(); }
  if (!(existsSync(file) && statSync(file).isFile())) {
    if (spaRewrite && toRegex(spaRewrite.source.replace('(?!assets/|api/)', '')).test(path) && !path.startsWith('/assets/') && !path.startsWith('/api/')) file = join(DIST, 'index.html');
    else { res.writeHead(404); return res.end('not found'); }
  }
  res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream', ...ruleHeaders(path) });
  res.end(readFileSync(file));
}

https.createServer(tls, (req, res) => {
  const url = new URL(req.url, 'https://localhost');
  const path = url.pathname;
  if (path === '/__sim/fault' && req.method === 'POST') {
    const q = url.searchParams;
    if (q.get('reset')) Object.assign(fault, { fail: 0, status: 503, delay: 0 });
    if (q.get('fail')) fault.fail = Number(q.get('fail'));
    if (q.get('status')) fault.status = Number(q.get('status'));
    if (q.get('delay')) fault.delay = Number(q.get('delay'));
    res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify(fault));
  }
  if (apiRewrite && toRegex(apiRewrite.source).test(path)) return proxy(req, res, path);
  if (path.startsWith('/api/')) { res.writeHead(404); return res.end(); }
  serveStatic(req, res, path);
}).listen(PORT, () => console.log(`prod-sim (Vercel emulation) https://localhost:${PORT}  ->  ${API.origin}   [${apiRewrite.source} rewrite from vercel.json]`));
