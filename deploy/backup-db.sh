#!/bin/sh
# The `backup-db` service of docker-compose.prod.yml (profile `backup`): dumps the database to
# /backups/db/vidcastx-<UTC time>.dump every BACKUP_INTERVAL_HOURS and deletes dumps older than
# BACKUP_KEEP_DAYS. `once` takes one dump and exits; `restore <file>` loads a dump into an empty database.
#
#   OWNER_URL               the owner's connection URL (the migrate job's)
#   BACKUP_INTERVAL_HOURS   hours between dumps (default 24)
#   BACKUP_KEEP_DAYS        days a dump is kept (default 14)
set -eu

: "${OWNER_URL:?OWNER_URL is not set}"
directory=/backups/db
interval_hours="${BACKUP_INTERVAL_HOURS:-24}"
keep_days="${BACKUP_KEEP_DAYS:-14}"

dump() {
  mkdir -p "$directory"
  file="$directory/vidcastx-$(date -u +%Y%m%dT%H%M%SZ).dump"
  # Written under a temporary name, so a failed dump never looks like a finished one.
  pg_dump --dbname="$OWNER_URL" --format=custom --file="$file.partial"
  mv "$file.partial" "$file"
  chmod 600 "$file"
  find "$directory" -name 'vidcastx-*.dump' -mtime "+$keep_days" -exec rm -f {} +
  echo "[backup-db] wrote $file"
}

case "${1:-loop}" in
  once)
    dump
    ;;
  restore)
    file="${2:?usage: restore <dump file>}"
    # The grants are left out: the API's role may not exist yet, and postgres-roles grants the tables on start.
    pg_restore --dbname="$OWNER_URL" --no-owner --no-privileges --exit-on-error "$file"
    echo "[backup-db] restored $file"
    ;;
  loop)
    while true; do
      dump
      sleep "$((interval_hours * 3600))"
    done
    ;;
  *)
    echo "usage: backup-db.sh [loop|once|restore <file>]" >&2
    exit 2
    ;;
esac
