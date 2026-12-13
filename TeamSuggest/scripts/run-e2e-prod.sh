#!/usr/bin/env bash
# Production-topology E2E, entirely local:  Chromium -> prod-sim (Vercel emulation, HTTPS) -> FastAPI (ENVIRONMENT=production,
# TLS to PostgreSQL) -> PostgreSQL.  Runs the functional E2E and the resilience E2E.
# WARNING: re-seeds (TRUNCATES) the database in backend/.env. LOCAL ONLY. Needs: Linux/macOS/WSL, openssl, local Postgres.
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
LOCAL_DB="${E2E_DATABASE_URL:-postgresql://teamsuggest:localdevpw@127.0.0.1:5432/teamsuggest}"
if ! python - "$LOCAL_DB" <<'PY'
import ipaddress
import sys
from urllib.parse import urlparse

try:
    host = urlparse(sys.argv[1]).hostname
    local = host == "localhost" or (host is not None and ipaddress.ip_address(host).is_loopback)
except ValueError:
    local = False
sys.exit(0 if local else 1)
PY
then
  echo "Refusing: E2E truncates its database; E2E_DATABASE_URL must use localhost or a loopback IP."
  exit 2
fi
PROD_DB="${LOCAL_DB}?sslmode=require"
( cd "$ROOT/tests" && [ -d node_modules ] || npm install --silent )
( cd "$ROOT/frontend" && npm run build >/dev/null )                          # real production build (demo card OFF)
( cd "$ROOT/backend" && source .venv/bin/activate && DATABASE_URL="$LOCAL_DB" python -m app.db.seed --reset >/dev/null ) || {
  echo "Refusing to continue: local database seed/reset failed."
  exit 2
}

export ENVIRONMENT=production DATABASE_URL="$PROD_DB" DATABASE_URL_DIRECT="$PROD_DB"
export JWT_SECRET="$(python -c 'import secrets;print(secrets.token_urlsafe(64))')"
export CORS_ORIGINS=https://localhost:5443 COOKIE_SAMESITE=lax TRUSTED_PROXY_HOPS=2
export E2E_BACKEND_DIR="$ROOT/backend" E2E_PYTHON="$ROOT/backend/.venv/bin/python"
( cd "$ROOT/backend" && source .venv/bin/activate && exec uvicorn app.main:app --host 127.0.0.1 --port 8000 --no-proxy-headers --log-level warning ) >/tmp/e2e-api.log 2>&1 &
API_PID=$!
export E2E_API_PID="$API_PID"
node "$ROOT/scripts/prod-sim.mjs" >/tmp/e2e-sim.log 2>&1 & SIM=$!
trap 'kill "$API_PID" "$SIM" 2>/dev/null || true' EXIT
for i in $(seq 1 20); do curl -fs http://127.0.0.1:8000/health/ready >/dev/null && break; sleep 1; done
curl -fs http://127.0.0.1:8000/health/ready || { echo "API not ready"; exit 1; }; echo

export E2E_BASE=https://localhost:5443 E2E_INSECURE=1 NODE_TLS_REJECT_UNAUTHORIZED=0 E2E_EXPECT_DEMO=false E2E_SHOTS="$ROOT/docs/screenshots"
RC1=0
if [ "${E2E_SKIP_FUNCTIONAL:-}" != 1 ]; then
  echo "================ functional E2E (production build, production API) ================"
  ( cd "$ROOT/tests" && node e2e.mjs ); RC1=$?
fi
if [ "${E2E_SKIP_RESILIENCE:-}" = 1 ]; then exit $RC1; fi
echo; echo "================ resilience E2E ================"
( cd "$ROOT/backend" && source .venv/bin/activate && DATABASE_URL="$LOCAL_DB" python -m app.db.seed --reset >/dev/null ) || {
  echo "Refusing to continue: local database seed/reset failed."
  exit 2
}
( cd "$ROOT/tests" && node e2e-resilience.mjs ); RC2=$?
exit $(( RC1 || RC2 ))
