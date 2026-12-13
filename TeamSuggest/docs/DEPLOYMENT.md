# Deployment guide (Neon + Render + Vercel)

> **Status: NOT DEPLOYED / Neon NOT VERIFIED.** No Neon, Render or Vercel credentials or network access were available. Everything below is configuration + instructions; the topology was exercised locally with a PostgreSQL 16 database, the real FastAPI app in `ENVIRONMENT=production`, the real production frontend build, and a **local emulation of Vercel's rewrite layer** (`scripts/prod-sim.mjs`). Provider facts below were checked against current Render/Vercel/Neon documentation.

Provider facts that shape the design (verified in docs): Render free web services spin down after ~15 min idle and take ~1 min to wake; Render Blueprints default to `render.yaml` at the repo root, a custom path is supported; Vercel external rewrites act as a reverse proxy, send the visitor IP in `x-forwarded-for`, and (for newer projects) may cache upstream responses; Neon's pooled host (`-pooler`) is PgBouncer in transaction mode and compute scales to zero.

## Architecture decision: same-origin `/api` proxy (not cross-site cookies)
```
Browser ──https──> Vercel (static SPA + rewrite /api/*) ──https──> Render (FastAPI) ──TLS──> Neon
```
The refresh token is an httpOnly cookie. With the API on another site it would be a third-party cookie (blocked by Safari, increasingly by others). Proxying makes it first-party: `SameSite=Lax; Secure`. `VITE_API_BASE_URL` stays empty. Alternative direct mode (`VITE_API_BASE_URL=https://api…`, `COOKIE_SAMESITE=none`) is supported but not recommended.

## 1. Neon
Use the **existing** Neon organization, project, and production branch. Confirm their IDs and branch identity in the Neon Console/CLI before using a connection string; do not run `neon init`, `neon deploy`, or a project/branch creation command for this integration. Do not copy credentials into this repository or any `VITE_*` setting.

Configure Render with the branch's pooled URL (`DATABASE_URL`) and direct, non-pooler URL (`DATABASE_URL_DIRECT`, Alembic only); keep `?sslmode=require` on both. Production startup fails closed if either URL lacks TLS or the required direct URL points at a pooler. The app uses psycopg 3, disables prepared statements on `-pooler` hosts, pre-pings connections, and retries new connections with back-off (scale-to-zero wake-up). Pool limits and connect timeout/retries are configurable with `DB_POOL_SIZE`, `DB_MAX_OVERFLOW`, `DB_CONNECT_TIMEOUT`, and `DB_CONNECT_RETRIES`.

Before any live migration, inspect the target project's identity, production branch, existing tables, and current Alembic revision. Apply only the reviewed forward migration with `alembic upgrade head`; never run `downgrade` against production. The current initial migration creates the application tables on upgrade and drops them on downgrade. The backend test suite also downgrades and truncates its database. It now rejects production mode, configured production endpoint overlap, and matching Neon production/test branch IDs; run it only against an approved, disposable `_test` database on a distinct test branch. See [DATABASE.md](DATABASE.md) for the schema-only branch workflow.

## 2. Render
Use `backend/render.yaml` (Blueprint Path `backend/render.yaml`) or create the service manually: root dir `backend`, build `pip install -r requirements.txt`, start
`alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port $PORT --no-proxy-headers`, health check `/health`.
Variables: see [ENVIRONMENT_VARIABLES.md](ENVIRONMENT_VARIABLES.md). Set database credentials only in Render's backend environment or a git-ignored `backend/.env` for local work. The app refuses to boot in production with a weak secret, missing/non-https/wildcard `CORS_ORIGINS`, a pooled DB URL without `sslmode=require`, or a missing/pooled/non-TLS `DATABASE_URL_DIRECT`.
* Migrations run on each start (fine for one instance). With several instances use a pre-deploy command or run `alembic upgrade head` from your machine against the direct URL first.
* **Never** add `--proxy-headers` / `--forwarded-allow-ips='*'`: it lets clients spoof their IP and bypass the login lockout (see SECURITY.md).

## 3. Vercel
Root directory `frontend`. In `frontend/vercel.json` replace `YOUR-API-SERVICE.onrender.com` with your Render host. On Vercel the build runs `check-deploy-config.mjs` and **fails** if the placeholder is still there, then `check-bundle.mjs` (no loopback/DB URLs/secrets/demo creds/source maps). `vercel.json` also opts `/api/*` out of edge caching, and sets a strict CSP. Add the Vercel domain(s) to Render's `CORS_ORIGINS` (it also drives the CSRF Origin check).

## 4. First data
Migrations create the schema. Create production accounts through the public registration flow; do not seed demo data in production. The seed command refuses whenever `ENVIRONMENT=production`.

For local development or an isolated test database only:
```bash
cd backend && source .venv/bin/activate     # Windows: .venv\Scripts\Activate.ps1
python -m app.db.seed
```
`--reset` is restricted to a local loopback database and truncates application tables; never use it against production.

## 5. Troubleshooting "backend communication error"
| Symptom | Likely cause | Check |
|---|---|---|
| First request after idle fails/slow | Render cold start (~1 min) | app shows the "waking up" banner and retries GETs/auth for ≈ 1 min; wait |
| Every API call 404/HTML from Vercel | rewrite missing/placeholder | `vercel.json`; Network tab shows `/api/v1/...` returning `index.html` |
| 403 on refresh/logout | frontend origin not in `CORS_ORIGINS` | exact `https://` origin, no trailing slash |
| Logged out on every reload | cookie dropped (cross-site mode / wrong SameSite) | cookie `ts_refresh` present? use proxy mode + `COOKIE_SAMESITE=lax` |
| 503 `DB_UNAVAILABLE` | Neon waking / URL wrong | `/health/ready` on Render |
| `/health/ready` reports migrations outdated | schema migration not applied or unexpected branch | confirm the selected branch, inspect `alembic current` and `alembic heads`, then review before `alembic upgrade head` |
| TLS/SSL connection failure | URL is missing the TLS parameter or uses the wrong endpoint | check both Render URLs include `sslmode=require`; keep `DATABASE_URL_DIRECT` non-pooled |
| backend tests refuse to start | production mode, endpoint overlap, missing Neon branch IDs, or no `_test` database | configure a separate approved disposable target and distinct `NEON_PRODUCTION_BRANCH_ID` / `NEON_TEST_BRANCH_ID`; never bypass the guard |
| browser E2E refuses its target | `E2E_BASE`, `API_ORIGIN`, or dev API proxy points outside loopback | run E2E only against local services; the harness blocks remote targets, the API restart is a fixed local uvicorn process, and DB interruption uses `pg_ctl` with a local data directory |
| 429 on login | lockout | wait `Retry-After`; check `TRUSTED_PROXY_HOPS` |
| Service won't start | production config guard | read the startup error in Render logs |
