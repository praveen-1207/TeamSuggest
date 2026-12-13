// Runs before `vite build` ON VERCEL (or when CHECK_DEPLOY_CONFIG=1): fail the build instead of deploying a frontend
// whose /api rewrite still points at a placeholder, which would produce a "backend communication error" at runtime.
import { readFileSync } from 'node:fs';

if (!process.env.VERCEL && process.env.CHECK_DEPLOY_CONFIG !== '1' && !process.argv.includes('--check')) {
  console.log('check-deploy-config: not a Vercel build, skipped');
  process.exit(0);
}
const cfg = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
const api = (cfg.rewrites ?? []).find((r) => r.source.startsWith('/api/'));
const direct = (process.env.VITE_API_BASE_URL ?? '').trim();
const fail = (m) => { console.error(`\n✗ DEPLOY CONFIG ERROR: ${m}\n  See docs/DEPLOYMENT.md (section "Vercel").\n`); process.exit(1); };

if (direct) {                                    // direct cross-site mode
  if (!/^https:\/\/[^/\s]+$/.test(direct)) fail(`VITE_API_BASE_URL must be an https origin without path/trailing slash (got "${direct}")`);
  console.log(`check-deploy-config: direct mode -> ${direct} (requires CORS_ORIGINS + COOKIE_SAMESITE=none on the API)`);
} else {                                         // recommended same-origin proxy mode
  if (!api) fail('vercel.json has no "/api/:path*" rewrite and VITE_API_BASE_URL is empty: the frontend would have no backend.');
  if (/YOUR-API|example\.|localhost|127\.0\.0\.1/i.test(api.destination)) fail(`the /api rewrite destination is still a placeholder: ${api.destination}`);
  if (!/^https:\/\/[^/\s]+\/api\/:path\*$/.test(api.destination)) fail(`rewrite destination must look like https://<service>.onrender.com/api/:path* (got ${api.destination})`);
  console.log(`check-deploy-config: proxy mode OK -> ${api.destination}`);
}
