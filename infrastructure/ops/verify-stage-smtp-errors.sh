#!/usr/bin/env bash
set -euo pipefail

RELEASE_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
STAGE_ROOT="${TEMPLY_STAGE_ROOT:-/home/ubuntu/temply-stage}"
umask 077
DIAGNOSTIC_DIR="$STAGE_ROOT/diagnostics/r8"
mkdir -p "$DIAGNOSTIC_DIR"
chmod 700 "$STAGE_ROOT/diagnostics" "$DIAGNOSTIC_DIR"
RUN_LOG="$DIAGNOSTIC_DIR/probe-r8-$(date -u +%Y%m%dT%H%M%SZ).log"
touch "$RUN_LOG"
chmod 600 "$RUN_LOG"
exec > >(tee -a "$RUN_LOG") 2>&1
trap 'chmod 600 "$RUN_LOG"' EXIT
cd "$RELEASE_ROOT"
compose() {
  docker compose --env-file "$STAGE_ROOT/.env.stage" -p temply-stage --profile smtp-edge \
    -f "$RELEASE_ROOT/infrastructure/compose.yaml" \
    -f "$RELEASE_ROOT/infrastructure/compose.stage.yaml" "$@"
}

SMTP_ID="$(compose ps -q smtp)"
test -n "$SMTP_ID"
printf 'probe_log=%s mode=600\n' "$RUN_LOG"
test "$(docker port "$SMTP_ID" 2525/tcp)" = '127.0.0.1:12525'
SMTP_SERVER_VERSION="$(docker exec "$SMTP_ID" node -p "require('/srv/temply/node_modules/smtp-server/package.json').version")"
printf 'smtp_server_version=%s\n' "$SMTP_SERVER_VERSION"
test "$SMTP_SERVER_VERSION" = '3.21.7'
docker exec "$SMTP_ID" grep -q 'TEMPLY_SMTP_LOG_CONNECTION_CLOSES' /srv/temply/services/mail-ingress/src/server.ts
docker exec "$SMTP_ID" grep -q 'smtp_connection_socket_closed' /srv/temply/services/mail-ingress/src/smtp-errors.ts
SMTP_EDGE_IP="$(docker inspect "$SMTP_ID" --format '{{(index .NetworkSettings.Networks "temply-stage_smtp-edge").IPAddress}}')"
test -n "$SMTP_EDGE_IP"
RESTARTS_BEFORE="$(docker inspect --format '{{.RestartCount}}' "$SMTP_ID")"
SOCKET_CLOSES_BEFORE="$(docker logs "$SMTP_ID" 2>&1 | grep -c '"event":"smtp_connection_socket_closed"' || true)"
ERRORFUL_CLOSES_BEFORE="$(docker logs "$SMTP_ID" 2>&1 | grep '"event":"smtp_connection_socket_closed"' | grep -c '"hadError":true' || true)"
MAIL_FROM_ERRORS_BEFORE="$(docker logs "$SMTP_ID" 2>&1 | grep '"event":"smtp_connection_socket_closed"' | grep -c '"hadError":true,"smtpPhase":"mail_from"' || true)"
TEST_LOG="$DIAGNOSTIC_DIR/smtp-r8-$(date -u +%Y%m%dT%H%M%SZ).log"
capture_smtp_logs() {
  docker logs --timestamps "$SMTP_ID" >"$TEST_LOG" 2>&1 || true
  chmod 600 "$TEST_LOG"
}
trap capture_smtp_logs EXIT

set +e
python3 - "$SMTP_EDGE_IP" 2525 <<'PY'
import socket
import struct
import smtplib
import ssl
import sys
import time

def read_line(sock):
    data = bytearray()
    while len(data) < 2048:
        byte = sock.recv(1)
        if not byte:
            break
        data.extend(byte)
        if data.endswith(b'\r\n'):
            break
    return bytes(data)

def read_reply(sock):
    lines = []
    while True:
        line = read_line(sock)
        assert line, b''.join(lines)
        lines.append(line)
        if len(line) < 4 or line[3:4] != b'-':
            return b''.join(lines)

def final_code(reply, code):
    lines = reply.splitlines()
    return bool(lines) and lines[-1].startswith(code + b' ')

target = (sys.argv[1], int(sys.argv[2]))

for _ in range(16):
    sock = socket.create_connection(target, timeout=3)
    sock.settimeout(3)
    assert read_reply(sock).startswith(b'220 ')
    sock.sendall(b'\x00\xff\r\n')
    try:
        read_reply(sock)
    except (TimeoutError, ConnectionError):
        pass
    sock.setsockopt(socket.SOL_SOCKET, socket.SO_LINGER, struct.pack('ii', 1, 0))
    sock.close()

for _ in range(16):
    smtp = smtplib.SMTP(target[0], target[1], timeout=3)
    code, reply = smtp.ehlo('stage-probe.invalid')
    assert code == 250, (code, reply)
    # This test is only for staging socket-close behavior. TLS certificate
    # validity is verified separately by the SMTP TLS gate.
    smtp.starttls(context=ssl._create_unverified_context())
    code, reply = smtp.ehlo('stage-probe.invalid')
    assert code == 250, (code, reply)
    code, reply = smtp.mail('stage-probe@example.invalid')
    assert code == 250, (code, reply)
    smtp.sock.setsockopt(socket.SOL_SOCKET, socket.SO_LINGER, struct.pack('ii', 1, 0))
    smtp.close()

time.sleep(3)
print('malformed_plain_and_post_MAIL_STARTTLS_resets=32')
PY
PROBE_STATUS=$?
set -e

capture_smtp_logs
SOCKET_CLOSES_AFTER="$(grep -c '"event":"smtp_connection_socket_closed"' "$TEST_LOG" || true)"
ERRORFUL_CLOSES_AFTER="$(grep '"event":"smtp_connection_socket_closed"' "$TEST_LOG" | grep -c '"hadError":true' || true)"
MAIL_FROM_ERRORS_AFTER="$(grep '"event":"smtp_connection_socket_closed"' "$TEST_LOG" | grep -c '"hadError":true,"smtpPhase":"mail_from"' || true)"
SOCKET_CLOSE_DELTA=$((SOCKET_CLOSES_AFTER - SOCKET_CLOSES_BEFORE))
ERRORFUL_CLOSE_DELTA=$((ERRORFUL_CLOSES_AFTER - ERRORFUL_CLOSES_BEFORE))
MAIL_FROM_ERROR_DELTA=$((MAIL_FROM_ERRORS_AFTER - MAIL_FROM_ERRORS_BEFORE))
printf 'direct_target=%s:2525\n' "$SMTP_EDGE_IP"
printf 'socket_close_events_before=%s after=%s delta=%s\n' \
  "$SOCKET_CLOSES_BEFORE" "$SOCKET_CLOSES_AFTER" "$SOCKET_CLOSE_DELTA"
printf 'hadError_true_before=%s after=%s delta=%s\n' \
  "$ERRORFUL_CLOSES_BEFORE" "$ERRORFUL_CLOSES_AFTER" "$ERRORFUL_CLOSE_DELTA"
printf 'mail_from_hadError_before=%s after=%s delta=%s\n' \
  "$MAIL_FROM_ERRORS_BEFORE" "$MAIL_FROM_ERRORS_AFTER" "$MAIL_FROM_ERROR_DELTA"
printf 'probe_exit=%s\n' "$PROBE_STATUS"
printf 'smtp_log_snapshot=%s mode=600\n' "$TEST_LOG"
test "$PROBE_STATUS" -eq 0
test "$SOCKET_CLOSE_DELTA" -ge 32
test "$ERRORFUL_CLOSE_DELTA" -gt 0
test "$MAIL_FROM_ERROR_DELTA" -gt 0
RESTARTS_AFTER="$(docker inspect --format '{{.RestartCount}}' "$SMTP_ID")"
test "$RESTARTS_AFTER" = "$RESTARTS_BEFORE"
printf 'restart_count_before=%s restart_count_after=%s\n' "$RESTARTS_BEFORE" "$RESTARTS_AFTER"

cleanup() {
  if [[ -f "${BIND_LOG:-}" ]]; then chmod 600 "$BIND_LOG"; fi
  chmod 600 "$RUN_LOG"
}
BIND_LOG="$(mktemp "$DIAGNOSTIC_DIR/bind-r8-XXXXXX")"
chmod 600 "$BIND_LOG"
trap 'capture_smtp_logs; cleanup' EXIT
set +e
docker exec -e TEMPLY_SMTP_PORT=2525 "$SMTP_ID" node services/mail-ingress/src/start.ts >"$BIND_LOG" 2>&1
BIND_STATUS=$?
set -e
chmod 600 "$BIND_LOG"
printf 'forced_bind_exit=%s bind_error_log=%s mode=600\n' "$BIND_STATUS" "$BIND_LOG"
test "$BIND_STATUS" -ne 0
grep -q '"event":"smtp_listener_error"' "$BIND_LOG"
grep -q '"code":"EADDRINUSE"' "$BIND_LOG"
printf 'bind_error_code=EADDRINUSE fatal_event=PASS\n'

python3 - <<'PY'
import socket
with socket.create_connection(('127.0.0.1', 12525), timeout=3) as sock:
    sock.settimeout(3)
    assert sock.recv(128).startswith(b'220 ')
print('listener_after_bind_test=PASS')
PY
RESTARTS_FINAL="$(docker inspect --format '{{.RestartCount}}' "$SMTP_ID")"
test "$RESTARTS_FINAL" = "$RESTARTS_BEFORE"
printf 'restart_count_final=%s stage_smtp_error_checks=PASS\n' "$RESTARTS_FINAL"
