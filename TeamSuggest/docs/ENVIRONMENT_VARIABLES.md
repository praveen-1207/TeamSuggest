# Environment variables

Real values live only in Render's backend environment or in local `backend/.env` files that are git-ignored. **Never put a database credential or other secret in a `VITE_*` variable:** everything prefixed `VITE_` is compiled into the public JavaScript bundle. `DATABASE_URL_DIRECT` remains the direct, non-pooler Alembic connection; do not replace it with the pooled runtime URL.

## Backend (Render / local `backend/.env`)

| Variable | Required | Default | Description |
|---|---|---|---|
| `ENVIRONMENT` | yes in prod | `development` | `development` \| `test` \| `production`. `production` enables HSTS, Secure cookies, disables `/docs`, and turns on strict validation below. |
| `DATABASE_URL` | **yes** | — | Neon **pooled** URL (`…-pooler…`), `postgresql://user:pass@host/db?sslmode=require`. Converted to the psycopg 3 driver automatically. In production it **must** contain `sslmode=require` (or `verify-full`). |
| `DATABASE_URL_DIRECT` | **yes in prod** | — | Neon **direct** (non-pooler) URL, used only by Alembic migrations. Production refuses to boot if it is missing, pooled, or lacks TLS. |
| `DB_POOL_SIZE` / `DB_MAX_OVERFLOW` | no | `5` / `5` | SQLAlchemy pool sizing. Keep small on free tiers. |
| `DB_CONNECT_TIMEOUT` | no | `15` | Seconds to wait for a new connection (Neon may need a few seconds to wake from scale-to-zero). |
| `DB_CONNECT_RETRIES` | no | `3` | Attempts per new connection (back-off 0.5 s, 1 s, …). |
| `JWT_SECRET` | **yes** | — | ≥ 32 random chars. Production rejects placeholder-looking values. Generate: `python -c "import secrets;print(secrets.token_urlsafe(64))"`. |
| `TEAM_JOINING_CODE_ENCRYPTION_KEY` | **yes in prod** | — | ≥ 32 random chars. Encrypts recoverable joining codes separately from their lookup hashes. Keep it stable and backed up; changing it makes previously encrypted codes unreadable (their hashes still validate, but leads must regenerate codes to view/share them). Generate: `python -c "import secrets;print(secrets.token_urlsafe(48))"`. |
| `JWT_ALGORITHM` / `JWT_ISSUER` | no | `HS256` / `teamsuggest` | Fixed algorithm list (no `alg` confusion). |
| `ACCESS_TOKEN_MINUTES` | no | `15` | Access-token lifetime. |
| `REFRESH_TOKEN_DAYS` | no | `7` | Refresh-token (cookie) lifetime. |
| `REFRESH_COOKIE_NAME` | no | `ts_refresh` | Name of the httpOnly refresh cookie. |
| `COOKIE_SECURE` | no | `true` in production | Force the `Secure` attribute on/off. |
| `COOKIE_SAMESITE` | no | `lax` | **Set `lax` when using the same-origin Vercel `/api` proxy (recommended).** `none` only for direct cross-site calls (needs Secure; blocked by Safari). |
| `CORS_ORIGINS` | **yes in prod** | `http://localhost:5173` (dev only) | Comma-separated exact origins. In production it must be set explicitly, `https://` only, no `*`. **Also drives the CSRF `Origin` check on `/auth/refresh` and `/auth/logout`**, so it must list the frontend's origin even in proxy mode. |
| `MAX_REQUEST_BYTES` | no | `65536` | Request body cap (413 above). |
| `LOGIN_MAX_FAILURES` | no | `5` | Failed logins per (email, IP) per window before 429. |
| `LOGIN_WINDOW_SECONDS` | no | `900` | Window for the failure counters. |
| `LOGIN_EMAIL_MAX_FAILURES` | no | `10` | Failures per e-mail from **any** IP (spoof-proof cap). Trade-off: an attacker can temporarily lock a known e-mail. |
| `LOGIN_IP_MAX_PER_MINUTE` | no | `30` | Login calls per IP per minute. |
| `TRUSTED_PROXY_HOPS` | no | `0` | Trusted reverse proxies in front of the app. The client IP is the Nth entry **from the right** of `X-Forwarded-For`; `0` = use the socket peer. Vercel rewrite → Render = `2` (verify, see DEPLOYMENT.md). Start uvicorn with `--no-proxy-headers`. |
| `ENABLE_DOCS` | no | on outside production | Serve `/docs` and `/openapi.json`. |
| `LOG_LEVEL` | no | `INFO` | Never logs passwords, tokens or full e-mails. |
| `AI_ENABLED` | no | `false` | Optional AI master switch (see OPENROUTER.md). |
| `OPENROUTER_API_KEY` | no | — | Secret. Backend only. |
| `OPENROUTER_MODEL` | no | — | Model id; deliberately no default. |
| `OPENROUTER_BASE_URL` | no | `https://openrouter.ai/api/v1` | |
| `AI_TIMEOUT_SECONDS` | no | `20` | |

Seed script only (`python -m app.db.seed`): `SEED_EMPLOYEE_PASSWORD`, `SEED_LEAD_PASSWORD` (required, ≥ 12 chars, when seeding with `--allow-production`; local defaults exist for development only). `--reset` is restricted to loopback databases.
Test suite only: `TEST_DATABASE_URL` (database name **must end in `_test`**). For Neon test targets, also set distinct `NEON_PRODUCTION_BRANCH_ID` and `NEON_TEST_BRANCH_ID`; the test harness checks these against each other and compares the test endpoint with configured production URLs. Keep `ENVIRONMENT` non-production. The harness is destructive and only runs after these checks pass.

## Frontend (Vercel / local `frontend/.env`)

| Variable | Default | Description |
|---|---|---|
| `VITE_API_BASE_URL` | *(empty)* | **Leave empty** with the Vercel `/api` proxy and with the Vite dev proxy: requests go to the same origin at `/api/v1`. Set to `https://your-api.onrender.com` only for direct cross-site mode (also requires CORS + `COOKIE_SAMESITE=none`). |
| `VITE_DEV_API_TARGET` | `http://127.0.0.1:8000` | Dev-server proxy target (`vite.config.ts`; not used in production). |

Vercel `vercel.json` is **not** environment-driven: the API origin in its `/api` rewrite is edited in the file (a public URL, not a secret); see DEPLOYMENT.md.
