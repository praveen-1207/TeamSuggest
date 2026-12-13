// Runs after `vite build`: asserts the PUBLIC bundle contains nothing it must not.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = fileURLToPath(new URL('../dist', import.meta.url));
const frontendDir = fileURLToPath(new URL('..', import.meta.url));

function readEnvFile(name) {
  const env = {};
  try {
    for (const line of readFileSync(join(frontendDir, name), 'utf8').split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)\s*$/);
      if (!match) continue;
      const value = match[2].trim();
      env[match[1]] = value.startsWith('"') && value.endsWith('"') ? value.slice(1, -1) : value;
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  return env;
}

// Match Vite precedence sufficiently for bundle guards: process env, then .env.local, then .env.
const fileEnv = { ...readEnvFile('.env'), ...readEnvFile('.env.local') };
const env = { ...fileEnv, ...process.env };

const files = [];
(function walk(d) { for (const f of readdirSync(d)) { const p = join(d, f); statSync(p).isDirectory() ? walk(p) : files.push(p); } })(dist);
const text = files.filter((f) => /\.(js|css|html|map)$/.test(f)).map((f) => [f, readFileSync(f, 'utf8')]);
const problems = [];
const forbid = (label, re) => { for (const [f, t] of text) if (re.test(t)) problems.push(`${label} found in ${f.replace(dist, 'dist')}`); };

forbid('loopback API address (127.0.0.1)', /127\.0\.0\.1/);
forbid('dev API port (:8000)', /:8000\b/);
forbid('source map reference', /sourceMappingURL/);
forbid('database URL', /postgres(ql)?(\+\w+)?:\/\//i);
forbid('Bearer/JWT-looking token', /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\./);
forbid('OpenRouter key', /sk-or-[A-Za-z0-9-]{10,}/);
if (env.VITE_SHOW_DEMO_CREDENTIALS !== 'true') forbid('demo credentials', /demo1234|lead1234|@teamsuggest\.demo/);
if (files.some((f) => f.endsWith('.map'))) problems.push('source map files are present in dist');

const base = (env.VITE_API_BASE_URL ?? '').trim();
const apiPrefixPresent = text.some(([, t]) => t.includes('/api/v1'));
if (!apiPrefixPresent) problems.push('API prefix /api/v1 not found in bundle');
if (base && !base.startsWith('https://')) problems.push(`VITE_API_BASE_URL must be https (got ${base})`);

if (problems.length) { console.error('✗ bundle check failed:\n  - ' + problems.join('\n  - ')); process.exit(1); }
console.log(`✓ bundle check passed (${files.length} files; no loopback, secrets, DB URLs, source maps${env.VITE_SHOW_DEMO_CREDENTIALS === 'true' ? '' : ', demo credentials'}).`);
