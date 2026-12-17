#!/usr/bin/env bash
set -euo pipefail
umask 077

: "${TEMPLY_RELEASE_DIR:?Set the immutable release directory}"
: "${TEMPLY_PROD_ENV_FILE:?Set the protected production env path}"
: "${TEMPLY_OBJECT_NAMESPACE:?Set the Oracle Object Storage namespace}"
: "${TEMPLY_OBJECT_BUCKET:?Set the approved private Object Storage bucket}"

cd "$TEMPLY_RELEASE_DIR"
compose() {
  docker compose --env-file "$TEMPLY_PROD_ENV_FILE" -p temply-prod \
    -f infrastructure/compose.yaml -f infrastructure/compose.production.yaml "$@"
}

backup_id="$(date -u +%Y%m%dT%H%M%SZ)-$(cat /proc/sys/kernel/random/uuid)"
prefix="temply/production/$backup_id"
work="$(mktemp -d /var/tmp/temply-backup.XXXXXX)"
chmod 0700 "$work"
writers_paused=0
resume_writers() {
  if [[ "$writers_paused" -eq 1 ]]; then
    compose start worker retention >/dev/null || logger -t temply-backup 'worker/retention restart failed'
  fi
  rm -rf -- "$work"
}
trap resume_writers EXIT

# Pausing worker and retention freezes attachment creates/deletes while pg_dump
# takes its own MVCC snapshot. SMTP may continue queueing into PostgreSQL.
writers_paused=1
compose stop worker retention >/dev/null
compose exec -T db sh -ec \
  'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc --no-owner --no-acl' \
  > "$work/database.dump"

volumes=( $(docker volume ls -q --filter label=com.docker.compose.project=temply-prod \
  --filter label=com.docker.compose.volume=attachments) )
[[ "${#volumes[@]}" -eq 1 ]] || { logger -t temply-backup 'expected one attachments volume'; exit 1; }
mount="$(docker volume inspect -f '{{.Mountpoint}}' "${volumes[0]}")"
[[ "$mount" == /var/lib/docker/volumes/*/_data && -d "$mount" ]] || {
  logger -t temply-backup 'attachments volume mountpoint outside approved Docker volume root'
  exit 1
}
tar --numeric-owner --xattrs --acls -C "$mount" -cf "$work/attachments.tar" .
(cd "$work" && sha256sum database.dump attachments.tar > SHA256SUMS)

oci os object put --namespace "$TEMPLY_OBJECT_NAMESPACE" --bucket-name "$TEMPLY_OBJECT_BUCKET" \
  --name "$prefix/database.dump" --file "$work/database.dump" --auth instance_principal \
  --no-overwrite --verify-checksum >/dev/null
oci os object put --namespace "$TEMPLY_OBJECT_NAMESPACE" --bucket-name "$TEMPLY_OBJECT_BUCKET" \
  --name "$prefix/attachments.tar" --file "$work/attachments.tar" --auth instance_principal \
  --no-overwrite --verify-checksum >/dev/null
oci os object put --namespace "$TEMPLY_OBJECT_NAMESPACE" --bucket-name "$TEMPLY_OBJECT_BUCKET" \
  --name "$prefix/SHA256SUMS" --file "$work/SHA256SUMS" --auth instance_principal \
  --no-overwrite --verify-checksum >/dev/null

oci os object get --namespace "$TEMPLY_OBJECT_NAMESPACE" --bucket-name "$TEMPLY_OBJECT_BUCKET" \
  --name "$prefix/database.dump" --file "$work/database.readback" --auth instance_principal >/dev/null
oci os object get --namespace "$TEMPLY_OBJECT_NAMESPACE" --bucket-name "$TEMPLY_OBJECT_BUCKET" \
  --name "$prefix/attachments.tar" --file "$work/attachments.readback" --auth instance_principal >/dev/null
cmp -s "$work/database.dump" "$work/database.readback"
cmp -s "$work/attachments.tar" "$work/attachments.readback"

compose start worker retention >/dev/null
writers_paused=0
logger -t temply-backup "backup verified prefix=$prefix"
printf 'backup_status=verified prefix=%s\n' "$prefix"
