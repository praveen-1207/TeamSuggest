#!/usr/bin/env bash
# Creates a LOCAL PostgreSQL role + dev/test databases (never touches Neon). Requires a running local Postgres
# and a superuser you can use (default: sudo -u postgres).
set -euo pipefail
PW="${TS_LOCAL_DB_PASSWORD:-localdevpw}"
if [[ -n "${PSQL:-}" ]]; then
  echo "Refusing PSQL override; this helper only provisions the local PostgreSQL instance."
  exit 2
fi
unset PGHOST PGHOSTADDR PGSERVICE PGSERVICEFILE PGDATABASE PGUSER
sudo -u postgres psql -v ON_ERROR_STOP=1 <<SQL
DO \$\$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'teamsuggest') THEN
    CREATE ROLE teamsuggest LOGIN PASSWORD '${PW}' CREATEDB;
  END IF;
END \$\$;
SELECT 'CREATE DATABASE teamsuggest OWNER teamsuggest' WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname='teamsuggest')\gexec
SELECT 'CREATE DATABASE teamsuggest_test OWNER teamsuggest' WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname='teamsuggest_test')\gexec
SQL
echo "Local databases ready. Use: postgresql://teamsuggest:${PW}@127.0.0.1:5432/teamsuggest"
