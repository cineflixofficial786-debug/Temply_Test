# Temply production SMTP resilience r3 — deployment record

**Status: deployed and verified; recurrence resolved per owner-accepted signed-in report.** The owner approved r3, and the operator reports no rollback. This release changes SMTP error handling only. It performs no database migration, web/API/worker/retention restart, DNS edit, Caddy change, tempDesign action, push/admin enablement, or credential rotation.

Release: `temply-prod-2026-12-15-r3`  
Base: frozen `temply-prod-2026-12-03-r2`, SHA-256 `6f5fa9cd016e480bc13482440785fbf092b968df5ae21c7c913476dbfb717d19`.

## Change set

- Replace the r2 SMTP process-wide fatal error handler with classification: errors from the listening `net.Server` remain fatal (`smtp_listener_error` and nonzero exit); per-connection SMTP/TLS errors are sanitized and logged as `smtp_connection_error_dropped`, then dropped without stopping the listener.
- Add the r8-verified socket-close observer. `TEMPLY_SMTP_LOG_CONNECTION_CLOSES` must be explicitly `false` in the production Compose overlay. The code only logs per-close diagnostics when the value is exactly `true`; production is not to set it true.
- Add focused tests for error sanitization and listener-versus-connection classification.
- Update the no-echo first-run env generator's release tag default to r3 for consistency. Do not run it against the existing production secrets or role files.
- No dependency or migration changes. Compose builds only the runtime image and recreates only the SMTP service.

## Phase 0 — approval and baseline gate

This phase required owner approval of the proposal, maintenance window and exact r3 archive. Before changing anything, the operator was to record:

- Current SMTP container ID, immutable image ID, configured image tag, architecture, health, restart count (owner-reported current count: 23), restart policy and port binding.
- API/web health; external 220 and STARTTLS check; public listener set; queue pending/oldest/dead-letter counts; current `smtp_connection_error_dropped` and `smtp_listener_error` counts.
- Certificate-sync timer/service state (require timer enabled and active before proceeding) and current protected env-file metadata. Do not print env contents.

Require the currently running SMTP image to be the production r2 baseline and the certificate-sync timer to be both enabled and active. Save its exact immutable image ID under `temply-runtime:prod-r2-rollback-20261215` and verify the tag resolves to that same ID. If the live image or timer state does not match, stop and revise the rollback target/runbook before proceeding.

```bash
SMTP_ID="$(docker ps -q --filter label=com.docker.compose.project=temply-prod --filter label=com.docker.compose.service=smtp)"
test -n "$SMTP_ID"
R2_IMAGE_ID="$(docker inspect --format '{{.Image}}' "$SMTP_ID")"
docker image inspect "$R2_IMAGE_ID" --format 'id={{.Id}} platform={{.Os}}/{{.Architecture}}'
if docker image inspect temply-runtime:prod-r2-rollback-20261215 >/dev/null 2>&1; then
  test "$(docker image inspect temply-runtime:prod-r2-rollback-20261215 --format '{{.Id}}')" = "$R2_IMAGE_ID"
else
  docker tag "$R2_IMAGE_ID" temply-runtime:prod-r2-rollback-20261215
fi
test "$(docker image inspect temply-runtime:prod-r2-rollback-20261215 --format '{{.Id}}')" = "$R2_IMAGE_ID"
```

**Stop conditions:** missing or mismatched rollback image, unhealthy baseline, queue/dead-letter anomaly, unexpected public binding, or unavailable certificate-sync configuration. Do not continue until reviewed.

## Phase 1 — transfer, verify and render

Copy the archive and sidecar to `/home/ubuntu/temply-prod/incoming/`. Verify the sidecar, the archive SHA-256, the forbidden-path scan and ARM64 source image plan. Extract into a new immutable release directory; keep r2 files intact.

```bash
cd /home/ubuntu/temply-prod/incoming
sha256sum -c temply-prod-2026-12-15-r3.tar.gz.sha256
python3 - temply-prod-2026-12-15-r3.tar.gz <<'PY'
import pathlib, sys, tarfile
forbidden_suffixes = {'.pem', '.key', '.p12', '.pfx', '.jks', '.keystore', '.mobileprovision', '.apk', '.aab', '.ipa', '.p8', '.sqlite', '.db'}
forbidden_parts = {'.git', '.local', 'node_modules', 'signing', 'signing-materials', 'credentials', 'private-keys'}
with tarfile.open(sys.argv[1], 'r:gz') as archive:
    for member in archive.getmembers():
        path = pathlib.PurePosixPath(member.name)
        parts = tuple(part for part in path.parts if part not in ('', '.'))
        base = parts[-1].lower() if parts else ''
        assert not path.is_absolute() and '..' not in parts, 'unsafe archive path'
        assert not (member.issym() or member.islnk()), 'archive link not allowed'
        assert not any(part.lower() in forbidden_parts for part in parts), 'forbidden archive path'
        assert not (base.startswith('.env') and base != '.env.example'), 'environment file in archive'
        assert base not in {'credentials.json', 'service-account.json', 'google-services.json'}, 'credential file in archive'
        assert pathlib.PurePosixPath(base).suffix.lower() not in forbidden_suffixes, 'signing/key/database artifact in archive'
print('forbidden_path_scan=clean')
PY
mkdir -p /home/ubuntu/temply-prod/releases/temply-prod-2026-12-15-r3
tar --no-same-owner --no-same-permissions -xzf temply-prod-2026-12-15-r3.tar.gz \
  -C /home/ubuntu/temply-prod/releases/temply-prod-2026-12-15-r3
```

Set shell variables without printing secrets:

```bash
RELEASE_ID=temply-prod-2026-12-15-r3
RELEASE_DIR=/home/ubuntu/temply-prod/releases/$RELEASE_ID
PROD_ENV=/home/ubuntu/temply-prod/shared/.env.production
PROJECT=temply-prod
compose() {
  TEMPLY_RELEASE_TAG="$RELEASE_ID" docker compose --env-file "$PROD_ENV" -p "$PROJECT" \
    --profile smtp-edge -f "$RELEASE_DIR/infrastructure/compose.yaml" \
    -f "$RELEASE_DIR/infrastructure/compose.production.yaml" "$@"
}
compose config --quiet
compose config --format json | jq -e '
  .services.smtp.environment.TEMPLY_SMTP_LOG_CONNECTION_CLOSES == "false"
' >/dev/null
compose config --format json | jq -e '
  [.services | to_entries[] | (.value.ports // [])[] |
    select(.host_ip == "0.0.0.0") | "\(.host_ip):\(.published)->\(.target)/\(.protocol)"] | sort ==
  ["0.0.0.0:25->2525/tcp", "0.0.0.0:443->443/tcp", "0.0.0.0:443->443/udp", "0.0.0.0:80->80/tcp"]
' >/dev/null
```

Do not save or print rendered Compose JSON. Also assert admin and push profiles remain off, the SMTP-only host binding is unchanged, `smtp-server` remains 3.21.7, and all image platforms are `linux/arm64`. No env values or secret-bearing config may be displayed.

## Phase 2 — protect certificate-sync pin and build only SMTP runtime

The existing `temply-smtp-cert-sync.timer` recreates SMTP from its configured release directory. It must not keep pointing at r2 while r3 is active.

1. Stop the enabled timer for the short release window. If its oneshot service is active, allow it to finish before editing its environment file; never kill it mid-certificate update. Require the timer and service to be inactive.
2. Save `/etc/temply-prod/cert-sync.env` to a root-only backup (mode 0600) after the oneshot has finished. Atomically update only `TEMPLY_RELEASE_DIR` to the r3 directory and set `TEMPLY_RELEASE_TAG=temply-prod-2026-12-15-r3` in that protected systemd environment file. Preserve every other entry and its owner/mode. Do not alter `.env.production` or credentials.
3. Build only SMTP's runtime image and record immutable image ID/platform:

```bash
sudo systemctl stop temply-smtp-cert-sync.timer
for _ in $(seq 1 60); do
  if ! sudo systemctl is-active --quiet temply-smtp-cert-sync.service; then break; fi
  sleep 1
done
! sudo systemctl is-active --quiet temply-smtp-cert-sync.service
! sudo systemctl is-active --quiet temply-smtp-cert-sync.timer
sudo install -o root -g root -m 0600 /etc/temply-prod/cert-sync.env \
  /etc/temply-prod/cert-sync.env.pre-r3

# Keep this updater under root's protected temporary directory and run it with sudo.
sudo python3 - /etc/temply-prod/cert-sync.env "$RELEASE_DIR" "$RELEASE_ID" <<'PY'
import os, pathlib, stat, sys, tempfile
path = pathlib.Path(sys.argv[1])
if not path.is_file() or path.is_symlink(): raise SystemExit('cert-sync env must be a regular file')
updates = {'TEMPLY_RELEASE_DIR': sys.argv[2], 'TEMPLY_RELEASE_TAG': sys.argv[3]}
st = path.stat()
lines = path.read_text().splitlines()
seen = set()
for i, line in enumerate(lines):
    key = line.partition('=')[0]
    if key in updates:
        if key in seen: raise SystemExit('duplicate release pin; stop')
        lines[i] = f'{key}={updates[key]}'
        seen.add(key)
for key, value in updates.items():
    if key not in seen: lines.append(f'{key}={value}')
fd, tmp = tempfile.mkstemp(prefix='.cert-sync.env.', dir=path.parent)
try:
    with os.fdopen(fd, 'wb') as output:
        os.fchown(output.fileno(), st.st_uid, st.st_gid)
        os.fchmod(output.fileno(), stat.S_IMODE(st.st_mode))
        output.write(('\n'.join(lines) + '\n').encode())
        output.flush()
        os.fsync(output.fileno())
    os.replace(tmp, path)
    dirfd = os.open(path.parent, os.O_RDONLY | getattr(os, 'O_DIRECTORY', 0))
    os.fsync(dirfd); os.close(dirfd)
except BaseException:
    try: os.close(fd)
    except OSError: pass
    try: os.unlink(tmp)
    except FileNotFoundError: pass
    raise
check = dict(line.partition('=')[::2] for line in path.read_text().splitlines() if '=' in line)
assert all(check.get(k) == v for k, v in updates.items())
print('cert_sync_release_pin_updated=true')
PY

compose build smtp
docker image inspect "temply-runtime:$RELEASE_ID" \
  --format 'id={{.Id}} platform={{.Os}}/{{.Architecture}} digests={{json .RepoDigests}}'
```

Require `linux/arm64`. No migration command is run. Do not run `compose up` without `--no-deps`.

## Phase 3 — recreate SMTP only

Record all production container IDs again, then recreate only SMTP:

```bash
compose up -d --no-deps smtp
SMTP_ID="$(compose ps -q smtp)"
docker inspect "$SMTP_ID" --format 'id={{.Id}} image={{.Image}} state={{.State.Status}} restarts={{.RestartCount}}'
docker port "$SMTP_ID" 2525/tcp
```

Require the SMTP container to use the r3 image, be healthy/running, have restart count zero, and retain the existing public port-25 mapping. Assert `TEMPLY_SMTP_LOG_CONNECTION_CLOSES` is false using a boolean-only in-container check; never dump the container environment. Confirm API, web, worker, retention and DB container IDs did not change. Confirm no admin/push containers started and `smtp_connection_socket_closed` diagnostics are not emitted in production.

```bash
docker exec "$SMTP_ID" node -e 'console.log("close_log_enabled="+(process.env.TEMPLY_SMTP_LOG_CONNECTION_CLOSES === "true"))' | grep -Fx 'close_log_enabled=false'
python3 - <<'PY'
import socket
with socket.create_connection(('127.0.0.1', 25), timeout=5) as sock:
    sock.settimeout(5)
    assert sock.recv(512).startswith(b'220 ')
print('smtp_220=PASS')
PY
timeout 12 openssl s_client -starttls smtp -connect 127.0.0.1:25 \
  -servername mail.temply.top -verify_hostname mail.temply.top -verify_return_error -brief </dev/null
sudo systemctl start temply-smtp-cert-sync.timer
sudo systemctl is-active --quiet temply-smtp-cert-sync.timer
```

Validate public STARTTLS from an external client too. Do not send a message or change DNS/MX. After SMTP health and certificate checks pass, start the existing certificate-sync timer (do not change its recorded enabled/disabled state). It must now use the r3 release directory and tag; the next unchanged-certificate poll should exit without recreating SMTP. Verify the timer is active and that the SMTP container ID/restart count remain unchanged after its first poll.

## Phase 4 — first-hours logging and resilience evidence

Create `/home/ubuntu/temply-prod/diagnostics/r3` as owner-only mode 0700; keep captured logs mode 0600 and redact peer IPs before returning evidence. Record baseline counts before the probe. Perform exactly one controlled invalid STARTTLS handshake against `127.0.0.1:25`: read the 220 greeting, send EHLO and read its multiline 250 reply, send STARTTLS and read 220, then send a short non-TLS byte string and close. Send no `MAIL FROM`, `RCPT TO`, or `DATA`; no message can be queued.

```bash
DIAG=/home/ubuntu/temply-prod/diagnostics/r3
sudo install -d -o ubuntu -g ubuntu -m 0700 "$DIAG"
umask 077
SMTP_ID="$(docker ps -q --filter label=com.docker.compose.project=temply-prod --filter label=com.docker.compose.service=smtp)"
RESTARTS_BEFORE="$(docker inspect --format '{{.RestartCount}}' "$SMTP_ID")"
DROPPED_BEFORE="$(docker logs "$SMTP_ID" 2>&1 | grep -Fc '"event":"smtp_connection_error_dropped"' || true)"
LISTENER_BEFORE="$(docker logs "$SMTP_ID" 2>&1 | grep -Fc '"event":"smtp_listener_error"' || true)"
CLOSES_BEFORE="$(docker logs "$SMTP_ID" 2>&1 | grep -Fc '"event":"smtp_connection_socket_closed"' || true)"
python3 - <<'PY'
import socket, time

def reply(sock):
    lines = []
    while True:
        line = bytearray()
        while not line.endswith(b'\r\n'):
            part = sock.recv(1)
            if not part: raise RuntimeError('SMTP closed before reply')
            line.extend(part)
        lines.append(bytes(line))
        if len(line) < 4 or line[3:4] != b'-': return b''.join(lines)

sock = socket.create_connection(('127.0.0.1', 25), timeout=5)
sock.settimeout(5)
assert reply(sock).startswith(b'220 ')
sock.sendall(b'EHLO temply-r3-probe.invalid\r\n')
assert reply(sock).splitlines()[-1].startswith(b'250 ')
sock.sendall(b'STARTTLS\r\n')
assert reply(sock).startswith(b'220 ')
sock.sendall(b'not-a-tls-clienthello\r\n')
try: sock.recv(256)
except (ConnectionError, TimeoutError): pass
sock.close()
time.sleep(1)
print('controlled_invalid_starttls_probe=sent_no_mail_transaction')
PY
docker logs --timestamps "$SMTP_ID" >"$DIAG/smtp-first-error-probe.log" 2>&1
chmod 600 "$DIAG/smtp-first-error-probe.log"
DROPPED_AFTER="$(grep -Fc '"event":"smtp_connection_error_dropped"' "$DIAG/smtp-first-error-probe.log" || true)"
LISTENER_AFTER="$(grep -Fc '"event":"smtp_listener_error"' "$DIAG/smtp-first-error-probe.log" || true)"
CLOSES_AFTER="$(grep -Fc '"event":"smtp_connection_socket_closed"' "$DIAG/smtp-first-error-probe.log" || true)"
RESTARTS_AFTER="$(docker inspect --format '{{.RestartCount}}' "$SMTP_ID")"
python3 - "$DIAG/smtp-first-error-probe.log" "$DROPPED_BEFORE" <<'PY'
import json, sys
path, baseline = sys.argv[1], int(sys.argv[2])
events = []
for line in open(path, encoding='utf-8'):
    try: item = json.loads(line.split(' ', 1)[1])
    except (IndexError, json.JSONDecodeError): continue
    if item.get('event') == 'smtp_connection_error_dropped': events.append(item)
new_events = events[baseline:]
assert any(isinstance(e.get('code'), str) and e['code'] != 'UNKNOWN'
           and isinstance(e.get('message'), str) and e['message']
           and isinstance(e.get('remoteAddress'), str) for e in new_events)
print('new_dropped_error_context=complete')
PY
printf 'dropped_events_before=%s after=%s delta=%s\n' "$DROPPED_BEFORE" "$DROPPED_AFTER" "$((DROPPED_AFTER-DROPPED_BEFORE))"
printf 'listener_errors_before=%s after=%s\n' "$LISTENER_BEFORE" "$LISTENER_AFTER"
printf 'per_close_events_before=%s after=%s\n' "$CLOSES_BEFORE" "$CLOSES_AFTER"
printf 'restart_count_before=%s after=%s\n' "$RESTARTS_BEFORE" "$RESTARTS_AFTER"
test "$((DROPPED_AFTER-DROPPED_BEFORE))" -ge 1
test "$LISTENER_AFTER" -eq "$LISTENER_BEFORE"
test "$CLOSES_AFTER" -eq "$CLOSES_BEFORE"
test "$RESTARTS_AFTER" = "$RESTARTS_BEFORE"
```

The TLS-handshake failure should emit at least one `smtp_connection_error_dropped` event with sanitized error code/message and connection context, while the listener stays healthy. The per-close event count should remain unchanged because the production flag is false. Require no `smtp_listener_error`, no SMTP restart, valid STARTTLS on a separate normal probe, and unchanged public bindings.

At 0, 5, 15, 30, 60, 120 and 240 minutes, capture SMTP container ID/image/restart count, health, listener bindings, counts of `smtp_connection_error_dropped`, `smtp_listener_error` and `smtp_connection_socket_closed`, API/web health, queue depth/age/dead letters, CPU/RAM/disk and certificate-sync timer state. Expected first-four-hour bar:

- `RestartCount` stays zero on the r3 container at every checkpoint.
- At least one controlled `smtp_connection_error_dropped` event is visible; the controlled probe does not exit the process.
- No `smtp_listener_error`, no `smtp_connection_socket_closed`, and no unexpected service/container recreation.
- Normal SMTP 220/STARTTLS, API/web readiness, no queue loss/dead letters, unchanged public 80/443/25 bindings.

If the controlled error event is absent, if restart count changes, if a listener error appears, or if health/queue/bindings regress, stop acceptance and roll back. Because the owner reports about five old SMTP restarts per day, four hours is only the immediate safety gate; require a 24-hour follow-up report before stating recurrence is resolved. Keep the seven-day production observation/retirement policy unchanged.

## Rollback to the captured r2 SMTP image

Rollback only SMTP; keep DNS/MX, web, API, DB and tempDesign untouched. Preserve the failing r3 SMTP logs and container metadata in the protected diagnostic directory before stopping it. Stop the cert-sync timer, update its protected environment file back to the frozen r2 release directory and set its release tag to `prod-r2-rollback-20261215`, then atomically retain the original owner/mode. Re-run the same atomic pin updater from Phase 2 with `R2_DIR=/home/ubuntu/temply-prod/releases/temply-prod-2026-12-03-r2` and `R2_TAG=prod-r2-rollback-20261215`. The tag must resolve to the r2 image ID captured in Phase 0.

```bash
R2_DIR=/home/ubuntu/temply-prod/releases/temply-prod-2026-12-03-r2
R2_TAG=prod-r2-rollback-20261215
TEMPLY_RELEASE_TAG="$R2_TAG" docker compose --env-file "$PROD_ENV" -p temply-prod \
  --profile smtp-edge -f "$R2_DIR/infrastructure/compose.yaml" \
  -f "$R2_DIR/infrastructure/compose.production.yaml" up -d --no-deps smtp
```

Verify the replacement uses the captured r2 image ID, port 25/220/STARTTLS are restored, and the certificate-sync timer is pointed at r2 and re-enabled only after the rollback checks pass. Preserve the known r2 recurrence as an open incident; rollback is recovery, not resolution.

## Execution status and follow-up

Operator reports Phases 1–4 passed, the r3 SMTP image remains active, the certificate-sync timer is polling without recreating SMTP, and production r2's rollback image tag remains available. Initial checks included: release checksum and scan clean; production close-logging false; public bindings exact; ARM64 image; SMTP-only recreate with restart count 0; external STARTTLS verification exit 0; other production containers unchanged; one invalid STARTTLS probe produced `smtp_connection_error_dropped` delta +2 with `ERR_SSL_WRONG_VERSION_NUMBER`, listener-error delta 0, per-close delta 0, and unchanged restart count. The 5/15-minute checkpoints and four-hour public health check passed.

At `2026-12-17 01:36 PKT` (~23 hours post-deploy), the signed-in report showed SMTP restarts 0; 20 bad connections logged and dropped; listener errors 0; per-close events 0; queue 0 pending / 0 dead; web/API healthy; certificate-sync timer enabled and active; bindings 25/80/443. The owner accepted the recurrence bar one hour early and declared recurrence **RESOLVED**. The evidence was appended to `~/prod-r3.log`, which this workstation did not inspect independently. Continue the separate seven-day production observation and keep tempDesign retirement behind its separate approval.
