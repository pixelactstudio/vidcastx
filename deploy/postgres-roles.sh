#!/bin/sh
# One-shot, run by the `postgres-roles` service of docker-compose.prod.yml after the migrate job, on every start.
# The owner (POSTGRES_USER, a superuser in the postgres image, or MIGRATION_DATABASE_URL's user) runs the
# migrations; the API connects as APP_USER, which may read and write the tables but not change the schema, read
# files or run programs. Safe to run again: it updates the password and grants the tables new migrations added.
#
#   OWNER_URL      the owner's connection URL (the migrate job's)
#   APP_USER       the API's role (POSTGRES_APP_USER)
#   APP_PASSWORD   its password (POSTGRES_APP_PASSWORD)
set -eu

: "${OWNER_URL:?OWNER_URL is not set}"
: "${APP_USER:?APP_USER is not set}"
if [ -z "${APP_PASSWORD:-}" ]; then
  echo "[postgres-roles] set POSTGRES_APP_PASSWORD in prod.env: the API's database password" >&2
  exit 1
fi

# Default privileges are set for the connected role, the owner that creates the tables.
psql "$OWNER_URL" -v ON_ERROR_STOP=1 -v app_user="$APP_USER" -v app_password="$APP_PASSWORD" <<'SQL'
SELECT format('CREATE ROLE %I LOGIN', :'app_user')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'app_user') \gexec
ALTER ROLE :"app_user" WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD :'app_password';
SELECT format('GRANT CONNECT ON DATABASE %I TO %I', current_database(), :'app_user') \gexec
GRANT USAGE ON SCHEMA public TO :"app_user";
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO :"app_user";
GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO :"app_user";
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO :"app_user";
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO :"app_user";
SQL
echo "[postgres-roles] role $APP_USER may read and write the tables"
