# Deployment checklist

Status key: ☐ to do. **No Neon resources have been inspected or changed, and nothing has been deployed to Render or Vercel.** Confirm the production branch ID and authentication before any Neon access.

## 0. Before anything
- ☐ Rotate any secret that ever appeared in a chat/log. Never commit `.env`.

## 1. Neon
- ☐ Identify and confirm the existing organization, project, and production branch; do not create a duplicate project or branch and do not run `neon init` / `neon deploy`.
- ☐ Copy that branch's **pooled** URL (host has `-pooler`) and **direct, non-pooler** URL; both keep `?sslmode=require`. Keep these backend-only and preserve `DATABASE_URL_DIRECT` for Alembic.
- ☐ Before migration, inspect existing tables and `alembic current`; review the migration and apply only `alembic upgrade head`. Never run the test suite or a downgrade against production.
- ☐ For DB tests, inventory branches first; after explicit approval use an expiring schema-only test branch, create a separate `teamsuggest_test` database, and set distinct production/test branch IDs. The test harness rejects known production overlap.

## 2. Render (API) — free plan sleeps after ~15 min idle; first request ≈ 1 min
- ☐ New Blueprint → **Blueprint Path = `backend/render.yaml`** (Render defaults to a root-level file), or create the web service by hand with the same values.
- ☐ Env: `DATABASE_URL` (pooled), `DATABASE_URL_DIRECT`, `CORS_ORIGINS=https://<your-vercel-domain>`, `COOKIE_SAMESITE=lax`, `TRUSTED_PROXY_HOPS=2`, `ENVIRONMENT=production`, generated `JWT_SECRET`, and `TEAM_JOINING_CODE_ENCRYPTION_KEY` (`python -c "import secrets;print(secrets.token_urlsafe(48))"`; store securely and keep stable).
- ☐ Deploy; logs show `alembic upgrade head` then uvicorn.
- ☐ `GET https://<api>.onrender.com/health` → 200 · `GET /health/ready` → `{"status":"ready","checks":{"database":"ok","migrations":"ok"}}`.
- ☐ (optional) seed: see DEPLOYMENT.md §4.

## 3. Vercel (frontend)
- ☐ Root dir `frontend`; leave `VITE_API_BASE_URL` **empty** for same-origin proxy mode.
- ☐ Edit `frontend/vercel.json`: replace `YOUR-API-SERVICE.onrender.com` with the real Render host (the build **fails** while the placeholder remains).
- ☐ Deploy; add the Vercel production domain to Render's `CORS_ORIGINS` (every domain users open the app on, incl. custom domains).

## 4. Verify on the public URLs
- ☐ Login (employee, lead) · hard-reload keeps the session · logout → reload shows login.
- ☐ Employee submits; lead approves with remarks; employee sees status + remarks (data present in Neon).
- ☐ DevTools: `/api/*` requests are same-origin; cookie `ts_refresh` is `HttpOnly; Secure; SameSite=Lax`.
- ☐ Wake test: wait 20 min, open the app → "server is waking up" banner, then it loads.
- ☐ Client IP: attempt a wrong login, find `login_failed … ip=` in Render logs, compare with your public IP. If it shows a Vercel/Render address, adjust `TRUSTED_PROXY_HOPS` (1–3).
- ☐ Mobile viewport check.
