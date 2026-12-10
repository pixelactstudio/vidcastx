#!/bin/sh
# One-shot, run by the `minio-init` service of docker-compose.prod.yml on every start. With the root
# credentials (MC_HOST_vidcastx) it creates the bucket and a user that may only read and write objects in it,
# whose keys the API and the workers use. The root keys stay with MinIO and this job. Safe to run again: it
# updates the policy and the user's secret.
#
#   BUCKET          the bucket (S3_BUCKET_NAME)
#   APP_USER        the services' access key (MINIO_APP_USER)
#   APP_PASSWORD    the services' secret key (MINIO_APP_PASSWORD), at least 8 characters
set -eu

: "${BUCKET:?BUCKET is not set}"
: "${APP_USER:?APP_USER is not set}"
if [ "${#APP_PASSWORD}" -lt 8 ]; then
  echo "[minio-init] set MINIO_APP_PASSWORD in prod.env (8 characters or more): the services' bucket key" >&2
  exit 1
fi

alias=vidcastx
policy=vidcastx-app

tries=0
until mc ready "$alias" >/dev/null 2>&1; do
  tries=$((tries + 1))
  if [ "$tries" -ge 60 ]; then
    echo "[minio-init] MinIO is not ready after 60 s" >&2
    exit 1
  fi
  sleep 1
done

mc mb --ignore-existing "$alias/$BUCKET"

policy_file="$(mktemp)"
cat >"$policy_file" <<JSON
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["s3:GetBucketLocation", "s3:ListBucket", "s3:ListBucketMultipartUploads"],
      "Resource": ["arn:aws:s3:::$BUCKET"]
    },
    {
      "Effect": "Allow",
      "Action": [
        "s3:GetObject",
        "s3:PutObject",
        "s3:DeleteObject",
        "s3:AbortMultipartUpload",
        "s3:ListMultipartUploadParts"
      ],
      "Resource": ["arn:aws:s3:::$BUCKET/*"]
    }
  ]
}
JSON
mc admin policy create "$alias" "$policy" "$policy_file"
rm -f "$policy_file"

mc admin user add "$alias" "$APP_USER" "$APP_PASSWORD"
if ! output="$(mc admin policy attach "$alias" "$policy" --user "$APP_USER" 2>&1)"; then
  case "$output" in
    *"already in effect"*) ;;
    *)
      echo "$output" >&2
      exit 1
      ;;
  esac
fi
echo "[minio-init] bucket $BUCKET ready; user $APP_USER may read and write its objects"
