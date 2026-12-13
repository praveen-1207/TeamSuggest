# Independent production-readiness review

Review target: the uploaded `DOC-20261212-WA0017.zip` (project root `TeamSuggest/`). The source archive was extracted to a clean working directory; the original upload was not modified. This review continues the delivered implementation and does not redesign working UI/features.

## Existing implementation confirmed from source

- Strict sibling separation: `frontend/` and `backend/`; the frontend does not import backend modules.
- Frontend API calls are centralized through `frontend/src/services/api.ts` and typed endpoint wrappers in `frontend/src/services/endpoints.ts`; the client uses same-origin `/api/v1` by default, `withCredentials`, an in-memory access token, and an HttpOnly refresh cookie.
- Render config is in `backend/render.yaml`; Vercel config is in `frontend/vercel.json`. The intended production path is Vercel `/api/*` rewrite → Render FastAPI → Neon PostgreSQL.
- Backend has Alembic migrations, liveness/readiness endpoints, DB connect retry, `pool_pre_ping`, DB-unavailable error mapping, CSRF Origin checks, CORS allow-list, security headers, and auth/authorization tests.
- Existing resilience harness includes browser scenarios for slow/cold API, transient 503s, offline recovery, refresh rotation, mutation retry safety, API restart (R9), and DB interruption/recovery (R10). R9/R10 require caller-supplied restart/DB stop-start commands.

## Changes made in this review

| Area | Finding / change | Result |
|---|---|---|
| Production DB configuration | Production accepted a missing `DATABASE_URL_DIRECT`, although Alembic uses it for DDL and the deployment guide tells operators to provide a non-pooled URL. | Production now fails closed unless `DATABASE_URL_DIRECT` is set, TLS-protected, and uses a non-pooler hostname. `DATABASE_URL` remains the pooled application URL and must also use TLS. Added validation tests. |
| Cookie configuration | Settings fallback and docs described `SameSite=None` in production even though the supported/recommended Vercel proxy topology is same-origin and Render config explicitly sets `lax`. | Default is now `lax`; direct cross-site mode can still explicitly set `none` with Secure. Updated test expectation and environment documentation. |
| CSRF guard | Cookie-authenticated refresh/logout rejected a supplied untrusted Origin but allowed a missing Origin in production. | Production now requires an allow-listed Origin, or a Referer that resolves to an allow-listed origin. Development/test remains permissive for non-browser test clients. Added tests. |
| Frontend env template | Template suggested setting the Render URL on Vercel, conflicting with the recommended same-origin rewrite. | Clarified that `VITE_API_BASE_URL` stays empty for proxy mode and is only set for direct cross-site mode. |
| Deployment docs | Direct migration URL requirements were not enforced by application startup. | Updated deployment guide, environment-variable reference, security notes, and checklist. |

## Verification performed in this review

| Check | Result |
|---|---|
| Uploaded ZIP integrity | PASS (`ZipFile.testzip()` returned no corrupt member) |
| Python syntax compilation | PASS (`compileall` for backend app, Alembic and tests) |
| Node syntax checks | PASS for production simulator, deployment/bundle guards and E2E scripts |
| Shell syntax checks | PASS for local DB and E2E scripts |
| JSON parsing | PASS for Vercel config and both package manifests |
| Render YAML parsing | PASS |
| Backend test discovery | PASS: 124 tests collected |
| Production DB guard smoke checks | PASS: valid pooled+direct accepted; missing direct, pooled direct, and direct URL without TLS rejected |
| Vercel deployment guard | PASS as a fail-closed check: it exited non-zero because the real Render hostname is not configured yet (expected blocker before deployment) |
| Backend test execution | BLOCKED: 124 setup errors because the environment lacks `psycopg`; package installation could not reach the package index. No test is represented as passed. |
| Frontend unit/build tests | BLOCKED: `npm ci` did not complete in the execution window; installed Node is v22.16.0 while locked `jsdom@31.2.0` declares Node `^22.22.2 || ^24.15.0 || >=26`. Vitest was therefore unavailable. |
| Browser E2E / restart / DB interruption | NOT RUN: requires a running PostgreSQL 16 instance, complete pinned dependencies, Chromium harness, and explicit local API restart + database stop/start commands. The project harness is present but no successful R9/R10 run is claimed. |
| Neon / Render / Vercel | NOT RUN: no credentials or provider access were supplied; no cloud deployment was attempted. |

## Deployment blockers still requiring operator action

1. Create Neon and set both pooled `DATABASE_URL` and direct non-pooler `DATABASE_URL_DIRECT` (both with `sslmode=require`).
2. Set Render `CORS_ORIGINS` to the exact Vercel production/custom domains; set `COOKIE_SAMESITE=lax`, and verify `TRUSTED_PROXY_HOPS` against actual Render/Vercel request headers after deployment.
3. Replace the placeholder Render hostname in `frontend/vercel.json`; the Vercel build guard correctly blocks the current placeholder.
4. Run the full backend suite against a disposable PostgreSQL database whose name ends in `_test`; run frontend `npm ci`, typecheck, unit tests and production build with a compatible Node version; then run browser E2E including R9/R10.
5. Validate real Neon pooler behavior, Render Blueprint path/build/start/health behavior, Vercel rewrite/cookie behavior, and the production cookie attributes in browser DevTools.

## Honest status

**Not production-deployed and not yet fully test-verified.** The repository has been hardened locally at source/configuration level. Syntax/configuration checks passed, but backend/frontend runtime suites and browser fault-injection scenarios could not be executed in this environment. The deployment ZIP is therefore a locally reviewed candidate, not a claim of certified production readiness.
