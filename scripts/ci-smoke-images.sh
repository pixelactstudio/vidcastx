#!/bin/sh
# Smoke-tests freshly built images (ghcr.io/pixelactstudio/vidcastx-<image>:$VIDCASTX_TAG) by starting docker-compose.prod.yml as shipped
# (no test overlay) on empty volumes, then checking each requested service:
#
#   api     the migrate step brings the empty database to the current schema; /health and /ready answer 200
#   app     the server renders the sign-in page
#   worker       the transcoder's health endpoint answers 200
#   live-worker  the live worker's health endpoint answers 200 (it runs in the `live` profile)
#
#   scripts/ci-smoke-images.sh <service>...     (api, app, worker, live-worker)
#
# Compose starts what each service depends on (the app and the worker need the API), so those images must exist
# too. Every check runs; the script fails if any did, after printing the services' logs.

# The checks are functions that `check` and the EXIT trap call indirectly.
# shellcheck disable=SC2329
set -eu

[ "$#" -gt 0 ] || {
  echo "usage: $0 <service>... (api, app, worker, live-worker)" >&2
  exit 2
}

project=vidcastx-smoke
app_port=14000
api_port=14001
root="$(git rev-parse --show-toplevel)"
env_file="$(mktemp)"
status=0

# The `live` profile is on so the live services can be named; `up` still starts only the requested ones.
compose() {
  docker compose --project-name "$project" --project-directory "$root" --env-file "$env_file" \
    -f "$root/docker-compose.prod.yml" --profile live "$@"
}

clean_up() {
  compose down --volumes --remove-orphans >/dev/null 2>&1 || true
  rm -f "$env_file"
}
trap clean_up EXIT

secret() {
  openssl rand -hex 24
}

# The settings prod.env.example asks for, with fresh secrets.
write_settings() {
  cat >"$env_file" <<EOF
APP_URL=http://localhost:$app_port
API_PUBLIC_URL=http://localhost:$api_port
S3_PUBLIC_ENDPOINT=http://localhost:19000
APP_PORT=$app_port
API_PORT=$api_port
MINIO_PORT=19000
MINIO_CONSOLE_PORT=19001
POSTGRES_PASSWORD=$(secret)
REDIS_PASSWORD=$(secret)
MINIO_ROOT_PASSWORD=$(secret)
POSTGRES_APP_PASSWORD=$(secret)
MINIO_APP_PASSWORD=$(secret)
BETTER_AUTH_SECRET=$(secret)
JWT_SECRET=$(secret)
PLAYBACK_SIGNING_SECRET=$(secret)
TRANSCODER_SECRET=$(secret)
LIVE_READ_SECRET=$(secret)
VIDCASTX_TAG=${VIDCASTX_TAG:-system}
EOF
}

# check <description> <command>...: runs the command and records a failure without stopping.
check() {
  description="$1"
  shift
  if "$@"; then
    echo "✔ $description"
  else
    echo "::error::Smoke test failed: $description"
    status=1
  fi
}

http_ok() {
  curl --fail --silent --show-error --max-time 10 --output /dev/null "$1"
}

migrations_applied() {
  expected="$(jq '.entries | length' "$root/packages/database/drizzle/meta/_journal.json")"
  # The variables expand inside the postgres container, not here.
  # shellcheck disable=SC2016
  applied="$(compose exec -T postgres sh -c \
    'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tAc "select count(*) from drizzle.__drizzle_migrations"')"
  echo "  applied $applied of $expected migrations"
  [ "$(compose ps --all --format '{{.ExitCode}}' migrate)" = 0 ] && [ "$applied" = "$expected" ]
}

sign_in_rendered() {
  page="$(curl --fail --silent --show-error --max-time 30 "http://127.0.0.1:$app_port/sign-in")" || return 1
  printf '%s' "$page" | grep -q 'Sign in' && printf '%s' "$page" | grep -q '<form'
}

worker_healthy() {
  compose exec -T worker node -e \
    "fetch('http://127.0.0.1:4100/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"
}

live_worker_healthy() {
  compose exec -T live-worker node -e \
    "fetch('http://127.0.0.1:4200/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"
}

smoke() {
  case "$1" in
    api)
      check "api: migrates an empty database" migrations_applied
      check "api: /health answers 200" http_ok "http://127.0.0.1:$api_port/health"
      check "api: /ready answers 200 (Postgres and Redis reachable)" http_ok "http://127.0.0.1:$api_port/ready"
      ;;
    app) check "app: the server renders the sign-in page" sign_in_rendered ;;
    worker) check "worker: the transcoder's /health answers 200" worker_healthy ;;
    live-worker) check "live-worker: the live worker's /health answers 200" live_worker_healthy ;;
    *)
      echo "::error::Unknown service $1 (expected api, app, worker or live-worker)"
      status=1
      ;;
  esac
}

write_settings
echo "Starting $* on empty volumes"
if compose up --detach --no-build --wait --wait-timeout 240 "$@"; then
  for service in "$@"; do smoke "$service"; done
else
  echo "::error::The stack did not turn healthy: $*"
  status=1
fi

if [ "$status" -ne 0 ]; then
  echo "::group::Service logs"
  compose logs --no-color --timestamps --tail 300 || true
  echo "::endgroup::"
fi
exit "$status"
