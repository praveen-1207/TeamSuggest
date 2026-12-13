#!/usr/bin/env bash
# Real-browser E2E: boots the API + Vite dev server against a LOCAL, freshly re-seeded dev database,
# runs tests/e2e.mjs in headless Chromium, then stops everything. Screenshots go to docs/screenshots.
# WARNING: runs `seed --reset`, which truncates the database in backend/.env -> never point that at Neon.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
( cd "$ROOT/tests" && [ -d node_modules ] || npm install --silent )
cd "$ROOT/backend" && source .venv/bin/activate
python -m app.db.seed --reset
uvicorn app.main:app --port 8000 --log-level warning & API=$!
cd "$ROOT/frontend" && VITE_SHOW_DEMO_CREDENTIALS=true VITE_DEV_API_TARGET=http://127.0.0.1:8000 npx vite --port 5173 --strictPort >/dev/null 2>&1 & WEB=$!
trap 'kill $API $WEB 2>/dev/null || true' EXIT
sleep 6
cd "$ROOT/tests" && E2E_SHOTS="$ROOT/docs/screenshots" node e2e.mjs
