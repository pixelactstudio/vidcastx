#!/bin/sh
# The `backup-bucket` service of docker-compose.prod.yml (profile `backup`): copies the bucket to
# /backups/bucket every BACKUP_INTERVAL_HOURS, then, with BACKUP_S3_PATH set, copies /backups (the database dumps
# and the bucket) off the machine. A run copies only what changed. `once` runs one copy and exits; `restore` copies
# /backups/bucket back into the bucket.
#
#   MC_HOST_vidcastx        the bucket's server (the services' bucket user)
#   BACKUP_S3_URL           optional: the off-site S3 server, https://ACCESS_KEY:SECRET_KEY@host
#   BUCKET                  the bucket (S3_BUCKET_NAME)
#   BACKUP_S3_PATH          optional: bucket/prefix on the off-site server
#   BACKUP_INTERVAL_HOURS   hours between copies (default 24)
set -eu

: "${BUCKET:?BUCKET is not set}"
interval_hours="${BACKUP_INTERVAL_HOURS:-24}"
if [ -n "${BACKUP_S3_PATH:-}" ]; then
  : "${BACKUP_S3_URL:?BACKUP_S3_PATH is set, so set BACKUP_S3_URL too}"
  export MC_HOST_offsite="$BACKUP_S3_URL"
fi

copy() {
  mkdir -p /backups/bucket
  # --remove: a video deleted from the bucket leaves the local copy too; the database dumps keep its history.
  mc mirror --overwrite --remove "vidcastx/$BUCKET" /backups/bucket
  if [ -n "${BACKUP_S3_PATH:-}" ]; then
    # Off the machine nothing is removed: old dumps and deleted videos stay until you expire them there.
    mc mirror --overwrite /backups "offsite/$BACKUP_S3_PATH"
  fi
  echo "[backup-bucket] copied $BUCKET"
}

case "${1:-loop}" in
  once)
    copy
    ;;
  restore)
    mc mirror --overwrite /backups/bucket "vidcastx/$BUCKET"
    echo "[backup-bucket] restored $BUCKET"
    ;;
  loop)
    while true; do
      copy
      sleep "$((interval_hours * 3600))"
    done
    ;;
  *)
    echo "usage: backup-bucket.sh [loop|once|restore]" >&2
    exit 2
    ;;
esac
