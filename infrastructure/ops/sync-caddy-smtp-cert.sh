#!/usr/bin/env bash
set -euo pipefail
umask 077

: "${TEMPLY_RELEASE_DIR:?Set the immutable release directory}"
: "${TEMPLY_PROD_ENV_FILE:?Set the protected Compose env file}"
: "${TEMPLY_SMTP_CERT_DIR:?Set the SMTP certificate mount directory}"

PROJECT="${TEMPLY_COMPOSE_PROJECT:-temply-prod}"
HOSTNAME="${TEMPLY_SMTP_HOSTNAME:-mail.temply.top}"
PROBE_HOST="${TEMPLY_SMTP_PROBE_HOST:-127.0.0.1}"
PROBE_PORT="${TEMPLY_SMTP_PROBE_PORT:-25}"
GROUP_ID="${TEMPLY_SMTP_GROUP_ID:-1000}"
OVERLAY_FILE="${TEMPLY_COMPOSE_OVERLAY:-infrastructure/compose.production.yaml}"
CA_FILE="${TEMPLY_SMTP_CA_FILE:-}"
LOCK_FILE="${TEMPLY_CERT_SYNC_LOCK:-/run/lock/temply-smtp-cert-sync.lock}"

exec 9>"$LOCK_FILE"
flock -n 9 || exit 0
cd "$TEMPLY_RELEASE_DIR"

compose() {
  docker compose --env-file "$TEMPLY_PROD_ENV_FILE" -p "$PROJECT" \
    -f infrastructure/compose.yaml -f "$OVERLAY_FILE" "$@"
}

web_id="$(compose ps -q web)"
[[ -n "$web_id" ]] || { logger -t temply-cert-sync 'Caddy container missing'; exit 1; }

mapfile -t cert_paths < <(docker exec "$web_id" sh -ec \
  "find /data/caddy/certificates -type f -path '*/$HOSTNAME/$HOSTNAME.crt' -print")
[[ "${#cert_paths[@]}" -eq 1 ]] || { logger -t temply-cert-sync 'Expected one managed SMTP certificate'; exit 1; }

cert_path="${cert_paths[0]}"
key_path="${cert_path%.crt}.key"
docker exec "$web_id" test -r "$key_path"
mkdir -p "$TEMPLY_SMTP_CERT_DIR"
chown "root:$GROUP_ID" "$TEMPLY_SMTP_CERT_DIR"
chmod 0710 "$TEMPLY_SMTP_CERT_DIR"

tmp="$(mktemp -d "${TEMPLY_SMTP_CERT_DIR}/.sync.XXXXXX")"
trap 'rm -rf -- "$tmp"' EXIT
docker cp "$web_id:$cert_path" "$tmp/cert.pem" >/dev/null
docker cp "$web_id:$key_path" "$tmp/key.pem" >/dev/null
openssl x509 -in "$tmp/cert.pem" -noout -checkhost "$HOSTNAME"
openssl x509 -in "$tmp/cert.pem" -noout -checkend 86400
cert_pub="$(openssl x509 -in "$tmp/cert.pem" -pubkey -noout | openssl pkey -pubin -outform DER | sha256sum | cut -d' ' -f1)"
key_pub="$(openssl pkey -in "$tmp/key.pem" -pubout -outform DER | sha256sum | cut -d' ' -f1)"
[[ "$cert_pub" == "$key_pub" ]] || { logger -t temply-cert-sync 'SMTP cert/key mismatch'; exit 1; }
fingerprint="$(openssl x509 -in "$tmp/cert.pem" -noout -fingerprint -sha256 | cut -d= -f2)"

smtp_greeting_ready() {
  python3 - "$PROBE_HOST" "$PROBE_PORT" <<'PY'
import socket
import sys
import time

host, port = sys.argv[1], int(sys.argv[2])
deadline = time.monotonic() + 15
while time.monotonic() < deadline:
    try:
        with socket.create_connection((host, port), timeout=1) as sock:
            sock.settimeout(1)
            if sock.recv(512).startswith(b"220 "):
                raise SystemExit(0)
    except OSError:
        pass
    time.sleep(0.25)
raise SystemExit(1)
PY
}

if [[ -r "$TEMPLY_SMTP_CERT_DIR/cert.pem" && -r "$TEMPLY_SMTP_CERT_DIR/key.pem" ]]; then
  current="$(openssl x509 -in "$TEMPLY_SMTP_CERT_DIR/cert.pem" -noout -fingerprint -sha256 | cut -d= -f2)"
  if [[ "$current" == "$fingerprint" ]]; then
    exit 0
  fi
  cp -p "$TEMPLY_SMTP_CERT_DIR/cert.pem" "$tmp/previous-cert.pem"
  cp -p "$TEMPLY_SMTP_CERT_DIR/key.pem" "$tmp/previous-key.pem"
else
  current=''
fi

install -o root -g "$GROUP_ID" -m 0640 "$tmp/key.pem" "$TEMPLY_SMTP_CERT_DIR/key.pem.new"
install -o root -g root -m 0644 "$tmp/cert.pem" "$TEMPLY_SMTP_CERT_DIR/cert.pem.new"
mv -f "$TEMPLY_SMTP_CERT_DIR/cert.pem.new" "$TEMPLY_SMTP_CERT_DIR/cert.pem"
mv -f "$TEMPLY_SMTP_CERT_DIR/key.pem.new" "$TEMPLY_SMTP_CERT_DIR/key.pem"

probe_args=(-starttls smtp -connect "$PROBE_HOST:$PROBE_PORT" -servername "$HOSTNAME" \
  -verify_hostname "$HOSTNAME" -verify_return_error -brief)
if [[ -n "$CA_FILE" ]]; then probe_args+=(-CAfile "$CA_FILE"); fi

if ! compose --profile smtp-edge up -d --force-recreate smtp >/dev/null || \
   ! smtp_greeting_ready || \
   ! timeout 12 openssl s_client "${probe_args[@]}" </dev/null >/dev/null 2>&1; then
  if [[ -n "$current" ]]; then
    install -o root -g root -m 0644 "$tmp/previous-cert.pem" "$TEMPLY_SMTP_CERT_DIR/cert.pem"
    install -o root -g "$GROUP_ID" -m 0640 "$tmp/previous-key.pem" "$TEMPLY_SMTP_CERT_DIR/key.pem"
    compose --profile smtp-edge up -d --force-recreate smtp >/dev/null || true
  fi
  logger -t temply-cert-sync 'SMTP certificate deployment or TLS probe failed'
  exit 1
fi

logger -t temply-cert-sync "SMTP certificate synced fingerprint=$fingerprint previous=$current"
