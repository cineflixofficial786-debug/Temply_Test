# Temply staging release r5 runbook — 2026-12-11

## Scope and guardrails

This release updates the **isolated** stage API and SMTP service only. Stage host ports stay `127.0.0.1:18080` (web/API proxy) and `127.0.0.1:12525` (SMTP). Production r2, DNS, port 25, `tempDesign`, backups, and public listeners are out of scope. Do not run production Compose files or commands. Stop and report on any failed assertion.

Release: `temply-stage-2026-12-11-r5`  
Archive: `.local/stage-release/temply-stage-2026-12-11-r5.tar.gz`  
The generated SHA-256 sidecar in the same `.local/stage-release/` directory is authoritative. The final digest and size are reported outside this archive to avoid embedding a self-referential checksum.

The archive was created locally. No VPS connection or staging service change has been made by this runbook author. Master/operator transfers the archive and runs each gate, returning redacted full evidence.

## Gate 0 — transfer and immutable release extraction

From Master's PC, transfer the archive and `.sha256` sidecar to `/home/ubuntu/temply-stage/incoming/` using the already-approved SSH access. Do not copy or overwrite `.env.stage`, TLS files, or existing release files.

```bash
cd /home/ubuntu/temply-stage/incoming
sha256sum -c temply-stage-2026-12-11-r5.tar.gz.sha256
```

Expected: `temply-stage-2026-12-11-r5.tar.gz: OK` and checksum exactly as above. Extract into a new release directory only:

```bash
mkdir -p /home/ubuntu/temply-stage/releases/temply-stage-2026-12-11-r5
tar --no-same-owner --no-same-permissions -xzf temply-stage-2026-12-11-r5.tar.gz \
  -C /home/ubuntu/temply-stage/releases/temply-stage-2026-12-11-r5
```

Verify the extracted tree contains only expected source/config files and no `.env*`, credentials, signing materials, `node_modules`, `.local`, build outputs, or symlinks. Preserve the old active stage checkout until the new release passes all gates.

## Gate 1 — protect and set stage policy

From the release root (`/home/ubuntu/temply-stage/releases/temply-stage-2026-12-11-r5`):

```bash
python3 infrastructure/ops/prepare-stage-policy.py
stat -c 'env_mode=%a owner=%U' /home/ubuntu/temply-stage/.env.stage
```

Expected policy output only: session `86400`, inbox default `3600`, inbox maximum `86400`, extension `600`; `.env.stage` remains mode `600`. Never `cat`, `grep`, print, or attach the entire environment file. Do not print `docker compose config` output: it resolves credentials.

Set shell variables (paths only; no secrets):

```bash
cd /home/ubuntu/temply-stage/releases/temply-stage-2026-12-11-r5
export TEMPLY_STAGE_ROOT=/home/ubuntu/temply-stage
dc() { docker compose --env-file "$TEMPLY_STAGE_ROOT/.env.stage" -p temply-stage \
  --profile smtp-edge -f infrastructure/compose.yaml \
  -f infrastructure/compose.stage.yaml "$@"; }
dc config --quiet
```

Before changes, record the current stage service state, container IDs/restart counts, named volume list, network subnets, and host listeners. Assert existing project is `temply-stage`; expected subnets are database `172.20.0.0/24`, gateway `172.19.0.0/24`, with stage smtp-edge/push-egress networks still isolated. Confirm `tempDesign` remains stopped and its containers/volumes untouched. Stop if this state differs from the recorded staging setup.

## Gate 2 — build, platform and migration

Preserve the current runtime image under a rollback tag before building; record the old ID. Do not rebuild/start web:

```bash
OLD_RUNTIME_ID="$(docker image inspect temply-runtime:local --format '{{.Id}}')"
if docker image inspect temply-runtime:stage-rollback-20261211 >/dev/null 2>&1; then
  echo 'rollback tag already exists; stop and choose a fresh tag' >&2
  exit 1
fi
docker tag "$OLD_RUNTIME_ID" temply-runtime:stage-rollback-20261211
dc build --pull=false api smtp
docker image inspect temply-runtime:local --format 'id={{.Id}} platform={{.Os}}/{{.Architecture}}'
```

Expected platform `linux/arm64`; record image ID. Start only the migration job:

```bash
dc up -d db
dc ps db
dc up -d migrate
MIGRATE_ID="$(dc ps -a -q migrate)"
test -n "$MIGRATE_ID"
test "$(docker inspect --format '{{.State.Status}}' "$MIGRATE_ID")" = exited
test "$(docker inspect --format '{{.State.ExitCode}}' "$MIGRATE_ID")" = 0
```

Require healthy DB and migration exit 0. Confirm applied migrations `0001`–`0009` with a read-only migration ledger query; do not print credentials. Reapply the grants using the existing restricted migration login (do not recreate roles):

```bash
dc cp infrastructure/runtime-grants.sql db:/tmp/runtime-grants.sql
dc exec -T db psql -X -v ON_ERROR_STOP=1 -U temply_stage_migrator -d temply_stage -v runtime_role=temply_stage_runtime -f /tmp/runtime-grants.sql
```

Do not echo any role password. Verify runtime remains non-superuser and has required schema/table grants, including `smtp_response_daily`, `operator_messages`, and `operator_alerts`.

## Gate 3 — update isolated API/SMTP only

Start/recreate only API, worker, retention, and SMTP. The existing stage web/Caddy stays in place:

```bash
dc up -d --no-deps api worker retention smtp
```

Wait for API health. Verify, using only allowlisted non-secret env fields, the running API has:

```text
NODE_ENV=production
TEMPLY_STAGE_ALLOW_HTTP_LOOPBACK_ORIGIN=true
TEMPLY_SESSION_TTL_SECONDS=86400
TEMPLY_INBOX_TTL_SECONDS=3600
TEMPLY_INBOX_MAX_TTL_SECONDS=86400
TEMPLY_INBOX_EXTEND_SECONDS=600
TEMPLY_PUSH_ENABLED=false
```

Do not dump the full container environment. Verify container platform and image ID; statuses/restarts; SMTP listener structured logs; and rendered/actual bindings. Actual stage host bindings must be only `127.0.0.1:18080` and `127.0.0.1:12525`. API, worker, retention, DB, and SMTP must have no other host binding. No profile `admin` or `push` may be running. Verify the public listeners/`tempDesign` have not changed.

## Gate 4 — timer contract against the running stage API

On Master's PC, establish the approved SSH tunnel:

```powershell
ssh -N -L 18080:127.0.0.1:18080 ubuntu@80.225.243.169
```

Keep the tunnel terminal open. Confirm local `http://127.0.0.1:18080/health/ready` returns ready. In a second PowerShell terminal, from the extracted release root:

```powershell
$env:TEMPLY_STAGE_API_ORIGIN = 'http://127.0.0.1:18080'
node scripts/verify-stage-inbox-policy.mjs
```

Expected evidence: default 3600 and selections 600/1800/3600/7200 each match `expiresAt - serverNow`; one extension adds exactly 600 seconds; inbox and guest session cleanup completes. The script prints only pass markers, no credential/address. Do not substitute any production hostname or public URL.

## Gate 5 — SMTP error behavior

From the stage release root on VPS:

```bash
bash infrastructure/ops/verify-stage-smtp-errors.sh
```

The script connects only to `127.0.0.1:12525`, sends 16 malformed sessions plus 16 TCP resets **after EHLO and an accepted MAIL FROM**, requires structured `smtp_connection_error_dropped` logs with sanitized error context, and asserts the SMTP container restart count stays unchanged. The valid MAIL step matters: `smtp-server` intentionally quiet-closes common socket resets outside a MAIL transaction, before Temply's error handler can log them. The corrected script's source rationale is documented in `context/smtp-server-quiet-close-evidence-2026-12-12.md`. It then runs a second SMTP process inside the existing container against the occupied port and requires nonzero exit plus `smtp_listener_error`/`EADDRINUSE`; the original listener must remain available and restart count unchanged. It sends no message and does not contact public port 25.

Capture exit code, before/after restart counts, connection error count, bind error code/exit status, and post-test 220 readiness. Redact remote addresses if present. Any missing structured error, restart, or nonzero-bind assertion failure is a stop condition.

## Gate 6 — phone tunnel and evidence close

For USB Android phone testing, retain the SSH `-L` tunnel and run on Master's PC:

```powershell
adb reverse tcp:18080 tcp:18080
$env:EXPO_PUBLIC_TEMPLY_API_URL = 'http://127.0.0.1:18080'
npm run dev -w @temply/mobile -- --dev-client
```

Use the native app against loopback only. Record a short real device capture covering first open/Ready copy, selection/default/session restore, inbox/address, Settings two-way sync, deferred notification permission, received-message screen, timer replace/extend, and server expiry authority. Capture Android device/runtime logs for zero errors. Do not enable push; do not attempt iOS physical-device testing as part of this runbook. For native app local preference/session evidence, redact the generated address and all credentials.

Update `context/v3steps-acceptance-evidence.md` with per-check artifact links. #32 and #48 remain accepted by design. Do not upgrade any implemented/source-reviewed check to device-verified without an actual recording or screenshot. Attach the staging API timer output, SMTP test output, health/bindings, image ID/platform, migration/grant checks, and redacted device evidence.

## Rollback

If any gate fails, stop progression. Do not touch production. On the VPS, restore the preserved runtime image and previous stage release checkout:

```bash
docker tag temply-runtime:stage-rollback-20261211 temply-runtime:local
cd /home/ubuntu/temply-stage
docker compose --env-file .env.stage -p temply-stage --profile smtp-edge \
  -f infrastructure/compose.yaml -f infrastructure/compose.stage.yaml \
  up -d --no-deps api worker retention smtp
```

Do not remove volumes or networks and do not run `down -v`, pruning, or tempDesign commands. Confirm stage health/bindings and report the exact failure and rollback evidence. If failure occurs before service recreation, no rollback is needed beyond preserving the running services and reporting.
