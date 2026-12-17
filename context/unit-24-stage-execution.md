# Unit 24 — isolated stage execution sequence

**Status: Phases A and B executed and reviewed; Phase C is next.** The user approved the isolated staging scope and exact sequence. This sequence does not change public DNS/firewall, public ports, or tempDesign. It does not enable admin or push. Use synthetic data only. Stop after any failed assertion and report the result.

The verified source archive is release `temply-stage-2026-12-02-r1`, SHA-256 `546bac57e61bee37bc2a7306b7da726dac38a094966bc85daa22ffbd0c8d41be`. VPS checksum and extraction were reported successful. The render-only Compose checks passed, including exactly the approved 127.0.0.1:18080 and 127.0.0.1:12525 mappings.

Run these phases in order, pausing after each evidence block for review. Never paste `.env.stage`, its generated secrets, the cookie jar, or complete Compose JSON.

## A. Preflight and ARM64 image build

This rechecks local disk/memory and the already reviewed Compose model. Build is serial to constrain peak resource use. Pull the database image separately, then record image IDs and repository digests for the three runnable images. No service starts here.

~~~bash
set -euo pipefail
cd /home/ubuntu/temply-stage
test -r .env.stage
test "$(stat -c '%a' .env.stage)" = 600
df -h /
free -h
docker system df
docker compose --env-file .env.stage -p temply-stage --profile smtp-edge \
  -f infrastructure/compose.yaml -f infrastructure/compose.stage.yaml config --quiet

docker compose --parallel 1 --env-file .env.stage -p temply-stage --profile smtp-edge \
  -f infrastructure/compose.yaml -f infrastructure/compose.stage.yaml build --pull
docker compose --env-file .env.stage -p temply-stage --profile smtp-edge \
  -f infrastructure/compose.yaml -f infrastructure/compose.stage.yaml pull db
{
  printf 'release_id=temply-stage-2026-12-02-r1\n'
  date -u '+recorded_at=%Y-%m-%dT%H:%M:%SZ'
  docker image inspect temply-runtime:local temply-web:local postgres:18.7-bookworm \
    --format '{{index .RepoTags 0}} id={{.Id}} platform={{.Os}}/{{.Architecture}} repo_digests={{json .RepoDigests}}'
} | tee stage-image-digests.txt
df -h /
~~~

**Review evidence:** build result; each image ID/platform/repository digest; disk availability. All three runnable images must report linux/arm64. Do not run prune or push images to a registry.

## B. Start database and create restricted roles

Start only the project-scoped database. Check it becomes healthy and has no host port binding.

~~~bash
docker compose --env-file .env.stage -p temply-stage --profile smtp-edge \
  -f infrastructure/compose.yaml -f infrastructure/compose.stage.yaml up -d db
docker compose --env-file .env.stage -p temply-stage --profile smtp-edge \
  -f infrastructure/compose.yaml -f infrastructure/compose.stage.yaml ps --all db
DB_ID="$(docker compose --env-file .env.stage -p temply-stage --profile smtp-edge \
  -f infrastructure/compose.yaml -f infrastructure/compose.stage.yaml ps -q db)"
docker inspect "$DB_ID" --format '{{.Name}} state={{.State.Status}} health={{.State.Health.Status}} bindings={{json .HostConfig.PortBindings}}'
~~~

Create the two restricted logins from the generated URL passwords already in the protected env file. The Python process emits SQL only into the psql pipe; it never displays the secrets. Run once against this new staging database.

~~~bash
set -euo pipefail
cd /home/ubuntu/temply-stage
python3 - <<'PY' | docker compose --env-file .env.stage -p temply-stage --profile smtp-edge \
  -f infrastructure/compose.yaml -f infrastructure/compose.stage.yaml \
  exec -T db psql -X -q -v ON_ERROR_STOP=1 -U temply_stage_owner -d temply_stage
import re
from pathlib import Path
from urllib.parse import unquote, urlsplit

values = {}
for line in Path('.env.stage').read_text(encoding='utf-8').splitlines():
    if line and not line.lstrip().startswith('#'):
        key, sep, value = line.partition('=')
        if sep:
            values[key] = value

def password(key, username):
    url = urlsplit(values[key])
    secret = unquote(url.password or '')
    if url.scheme != 'postgres' or url.hostname != 'db' or url.username != username:
        raise SystemExit(f'Unexpected URL shape: {key}')
    if not re.fullmatch(r'[0-9a-f]{64}', secret):
        raise SystemExit(f'Unexpected generated secret format: {key}')
    return secret

migration = password('MIGRATION_DATABASE_URL', 'temply_stage_migrator')
runtime = password('DATABASE_URL', 'temply_stage_runtime')
print("SET password_encryption = 'scram-sha-256';")
print(f"CREATE ROLE temply_stage_migrator WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD '{migration}';")
print("ALTER DATABASE temply_stage OWNER TO temply_stage_migrator;")
print(f"CREATE ROLE temply_stage_runtime WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD '{runtime}';")
print("REVOKE ALL ON DATABASE temply_stage FROM PUBLIC;")
print("GRANT CONNECT ON DATABASE temply_stage TO temply_stage_migrator, temply_stage_runtime;")
print("REVOKE ALL ON SCHEMA public FROM PUBLIC;")
print("GRANT USAGE, CREATE ON SCHEMA public TO pg_database_owner;")
PY

docker compose --env-file .env.stage -p temply-stage --profile smtp-edge \
  -f infrastructure/compose.yaml -f infrastructure/compose.stage.yaml \
  exec -T db psql -X -U temply_stage_owner -d temply_stage -c \
  "SELECT rolname, rolsuper, rolcreatedb, rolcreaterole FROM pg_roles WHERE rolname IN ('temply_stage_migrator','temply_stage_runtime') ORDER BY rolname;"
~~~

**Review evidence:** database healthy; bindings empty; migration/runtime role flags all false for superuser/createdb/createrole. If rerunning after a partial failure, stop and review first rather than rerunning CREATE ROLE.

## C. Migrate, grant runtime access, start core services

Keep the one-shot migration container so Compose can see its successful completion for API/worker dependencies. Wait for exit status zero before applying runtime grants.

~~~bash
set -euo pipefail
cd /home/ubuntu/temply-stage
docker compose --env-file .env.stage -p temply-stage --profile smtp-edge \
  -f infrastructure/compose.yaml -f infrastructure/compose.stage.yaml up -d migrate
MIGRATE_ID="$(docker compose --env-file .env.stage -p temply-stage --profile smtp-edge \
  -f infrastructure/compose.yaml -f infrastructure/compose.stage.yaml ps --all -q migrate)"
test -n "$MIGRATE_ID"
for attempt in $(seq 1 60); do
  state="$(docker inspect --format '{{.State.Status}}' "$MIGRATE_ID")"
  [ "$state" = exited ] && break
  [ "$state" = running ] || { echo "Unexpected migration state: $state" >&2; exit 1; }
  sleep 2
done
test "$(docker inspect --format '{{.State.Status}}' "$MIGRATE_ID")" = exited
test "$(docker inspect --format '{{.State.ExitCode}}' "$MIGRATE_ID")" = 0
docker logs "$MIGRATE_ID"
~~~

Apply runtime grants using the migration owner, then start only API, worker, retention, and web. The SMTP listener remains stopped in this phase.

~~~bash
docker compose --env-file .env.stage -p temply-stage --profile smtp-edge \
  -f infrastructure/compose.yaml -f infrastructure/compose.stage.yaml \
  cp infrastructure/runtime-grants.sql db:/tmp/runtime-grants.sql
docker compose --env-file .env.stage -p temply-stage --profile smtp-edge \
  -f infrastructure/compose.yaml -f infrastructure/compose.stage.yaml \
  exec -T db psql -X -v ON_ERROR_STOP=1 -U temply_stage_migrator -d temply_stage \
  -v runtime_role=temply_stage_runtime -f /tmp/runtime-grants.sql
docker compose --env-file .env.stage -p temply-stage --profile smtp-edge \
  -f infrastructure/compose.yaml -f infrastructure/compose.stage.yaml \
  up -d api worker retention web
~~~

Check health and actual host bindings:

~~~bash
set -euo pipefail
cd /home/ubuntu/temply-stage
docker compose --env-file .env.stage -p temply-stage --profile smtp-edge \
  -f infrastructure/compose.yaml -f infrastructure/compose.stage.yaml ps --all
for service in db api worker retention web; do
  cid="$(docker compose --env-file .env.stage -p temply-stage --profile smtp-edge \
    -f infrastructure/compose.yaml -f infrastructure/compose.stage.yaml ps -q "$service")"
  test -n "$cid"
  docker inspect "$cid" --format '{{.Name}} state={{.State.Status}} health={{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}} bindings={{json .HostConfig.PortBindings}}'
done
docker compose --env-file .env.stage -p temply-stage --profile smtp-edge \
  -f infrastructure/compose.yaml -f infrastructure/compose.stage.yaml \
  exec -T api node -e 'fetch("http://127.0.0.1:3001/health/ready").then(async r => { console.log("api_ready=" + r.status + " " + await r.text()); if (!r.ok) process.exitCode = 1; })'
curl -fsS -o /dev/null -w 'web_root_status=%{http_code}\n' http://127.0.0.1:18080/
curl -fsS -o /dev/null -w 'web_inbox_status=%{http_code}\n' http://127.0.0.1:18080/inbox
sudo ss -ltnup '( sport = :25 or sport = :80 or sport = :443 or sport = :18080 or sport = :12525 )'
~~~

Expected: API and DB healthy; web root and /inbox return 200; only Temply web maps to 127.0.0.1:18080. The existing tempDesign listeners remain on public 80/443/25. Stop if any Temply binding is public or any health check fails.

### Phase C network recovery after the reported overlap failure

The first `up -d api worker retention web` attempt failed because Docker assigned `temply-stage_database` `172.19.0.0/16`, overlapping the reviewed gateway subnet `172.19.0.0/24`. Migrations 0001–0007 and runtime grants succeeded; DB is healthy; no core service started. User read-only checks confirmed `172.20.0.0/24` has no host route/interface or Docker network overlap.

The r2 render check confirmed the subnet assertion when `TEMPLY_DATABASE_SUBNET=172.20.0.0/24` was supplied inline, but the protected `.env.stage` and template lacked the variable. Use corrected release `temply-stage-2026-12-02-r3`, archive SHA-256 `4502040c7ba64bbad54bb94b250d10b8ed51eddbd4a433c91f0643dc7c45abe6`. It retains the 251-file source archive, pins the database network to `172.20.0.0/24`, and adds that value to `env.stage.example`; gateway remains `172.19.0.0/24`. SMTP and push networks remain unchanged because those profiles are out of scope. Do not use r2 for recovery.

The user reports r3 checksum, protected env mode, subnet value, and rendered network assertions passed. The stack is unchanged. Recovery below is authorized; it stops/removes only the `temply-stage` project containers and networks. It does not remove volumes. Stop on any failed assertion and share Phase C results before Phase D.

~~~bash
set -euo pipefail
cd /home/ubuntu/temply-stage
sha256sum -c temply-stage-2026-12-02-r3.tar.gz.sha256
tar --no-same-owner --no-same-permissions -xzf temply-stage-2026-12-02-r3.tar.gz \
  -C . ./infrastructure/compose.stage.yaml ./infrastructure/env.stage.example
test "$(stat -c '%a' .env.stage)" = 600
test "$(grep -c '^TEMPLY_DATABASE_SUBNET=' .env.stage || true)" = 0
printf '\nTEMPLY_DATABASE_SUBNET=172.20.0.0/24\n' >> .env.stage
chmod 600 .env.stage
test "$(grep -c '^TEMPLY_DATABASE_SUBNET=172.20.0.0/24$' .env.stage)" = 1
test "$(stat -c '%a' .env.stage)" = 600
docker compose --env-file .env.stage -p temply-stage --profile smtp-edge \
  -f infrastructure/compose.yaml -f infrastructure/compose.stage.yaml config --quiet
docker compose --env-file .env.stage -p temply-stage --profile smtp-edge \
  -f infrastructure/compose.yaml -f infrastructure/compose.stage.yaml config --format json \
  | jq -e '.networks.database.ipam.config[0].subnet == "172.20.0.0/24" and .networks.gateway.ipam.config[0].subnet == "172.19.0.0/24"' \
  >/dev/null
~~~

Once the rendered model is reviewed, recovery can remove only the project containers/networks with `docker compose down` (do not pass `-v` or `--volumes`). Confirm the `temply-stage_database` volume remains present. Then recreate only `db`; verify its network subnet is `172.20.0.0/24`, it is healthy, and it has no host port bindings. The migration runner is safe to rerun: it checks the full recorded migration sequence and hashes, then applies only pending migrations. Re-run `migrate` so Compose has a successful completion dependency for the API and workers. Do not rerun role creation. The five prior GRANT statements are durable and idempotent; verify runtime privileges read-only and repeat grants only if that check shows they are absent. Continue with `up -d api worker retention web`, then the Phase C health and port checks above. Stop for review before generating a certificate or starting SMTP.

## D. Generate the test CA/certificate, then start SMTP

This creates a seven-day test CA and a hostname-matched leaf certificate for smtp.stage.temply.test. The CA private key stays outside the SMTP bind mount. It does not alter public TLS or DNS. The runtime image’s node user is UID 1000, so stop if the VPS ubuntu account has a different UID.

~~~bash
set -euo pipefail
cd /home/ubuntu/temply-stage
command -v openssl >/dev/null
umask 077
install -d -m 700 stage-ca stage-tls
openssl req -x509 -newkey rsa:2048 -nodes -sha256 -days 7 \
  -keyout stage-ca/ca-key.pem -out stage-ca/ca.pem \
  -subj '/CN=Temply Stage Test CA' \
  -addext 'basicConstraints=critical,CA:TRUE,pathlen:0' \
  -addext 'keyUsage=critical,keyCertSign,cRLSign'
openssl req -new -newkey rsa:2048 -nodes -sha256 \
  -keyout stage-tls/key.pem -out stage-tls/server.csr \
  -subj '/CN=smtp.stage.temply.test'
openssl x509 -req -in stage-tls/server.csr -CA stage-ca/ca.pem \
  -CAkey stage-ca/ca-key.pem -CAcreateserial -out stage-tls/cert.pem -days 7 -sha256 \
  -extfile <(printf '%s\n' \
    'subjectAltName=DNS:smtp.stage.temply.test' \
    'basicConstraints=critical,CA:FALSE' \
    'keyUsage=critical,digitalSignature,keyEncipherment' \
    'extendedKeyUsage=serverAuth')
chmod 600 stage-ca/ca-key.pem stage-tls/key.pem
chmod 644 stage-ca/ca.pem stage-tls/cert.pem
sudo chgrp 1000 stage-tls stage-tls/key.pem
chmod 710 stage-tls
chmod 640 stage-tls/key.pem
test "$(stat -c '%g %a' stage-tls)" = '1000 710'
test "$(stat -c '%g %a' stage-tls/key.pem)" = '1000 640'
test "$(stat -c '%a' stage-tls/cert.pem)" = 644
test "$(stat -c '%a' stage-ca)" = 700
test "$(stat -c '%a' stage-ca/ca-key.pem)" = 600
openssl verify -CAfile stage-ca/ca.pem -verify_hostname smtp.stage.temply.test stage-tls/cert.pem
openssl x509 -in stage-tls/cert.pem -noout -fingerprint -sha256 -ext subjectAltName
~~~

Only after that succeeds, start the SMTP service and verify its actual loopback binding and STARTTLS handshake:

~~~bash
set -euo pipefail
cd /home/ubuntu/temply-stage
docker compose --env-file .env.stage -p temply-stage --profile smtp-edge \
  -f infrastructure/compose.yaml -f infrastructure/compose.stage.yaml up -d smtp
docker compose --env-file .env.stage -p temply-stage --profile smtp-edge \
  -f infrastructure/compose.yaml -f infrastructure/compose.stage.yaml ps smtp
SMTP_ID="$(docker compose --env-file .env.stage -p temply-stage --profile smtp-edge \
  -f infrastructure/compose.yaml -f infrastructure/compose.stage.yaml ps -q smtp)"
test -n "$SMTP_ID"
docker inspect "$SMTP_ID" --format '{{.Name}} state={{.State.Status}} bindings={{json .HostConfig.PortBindings}}'
sudo ss -ltnup '( sport = :25 or sport = :12525 )'
printf 'EHLO stage-check\r\nQUIT\r\n' | timeout 15 openssl s_client -quiet -crlf -starttls smtp \
  -connect 127.0.0.1:12525 -servername smtp.stage.temply.test \
  -CAfile stage-ca/ca.pem -verify_return_error -verify_hostname smtp.stage.temply.test
~~~

Expected: SMTP listens only at 127.0.0.1:12525 and the TLS handshake verifies against the local CA and test hostname. tempDesign remains bound to public port 25. Phase D sends no message; the one synthetic receipt check is isolated to phase E.

**Phase D evidence reviewed and passed (user-reported):** seven-day CA/leaf verified for `smtp.stage.temply.test`; SMTP is running with zero restarts and bound only to 127.0.0.1:12525; fresh STARTTLS probes verified both certificates and received EHLO capabilities. The 15-second `s_client` probe ended with timeout status 124 after the verified handshake because its input was consumed during STARTTLS; no message was sent. No change to DNS or tempDesign. The first immediate post-start probe raced readiness; later probes passed.

## E. One synthetic end-to-end receive check

This stage smoke check sends one synthetic message to an inbox on the reserved `.test` domain. It uses no MX/DNS and no real recipient. Run all phase E blocks in the same Bash session so the shell variables persist. The temporary cookie stays in a mode-0700 directory and is removed after the check. The inbox uses the five-minute synthetic TTL from `.env.stage`.

First seed the stage-only domain using the restricted runtime role, then create a web guest session and inbox over the loopback API:

~~~bash
set -euo pipefail
cd /home/ubuntu/temply-stage
docker compose --env-file .env.stage -p temply-stage --profile smtp-edge \
  -f infrastructure/compose.yaml -f infrastructure/compose.stage.yaml \
  exec -T db psql -X -v ON_ERROR_STOP=1 -U temply_stage_runtime -d temply_stage -c \
  "INSERT INTO domains (hostname, is_active) VALUES ('temply.test', true) ON CONFLICT (hostname) DO UPDATE SET is_active = EXCLUDED.is_active RETURNING hostname;"

umask 077
TEST_DIR="$(mktemp -d /tmp/temply-stage-smoke.XXXXXX)"
COOKIE_JAR="$TEST_DIR/cookies.txt"
BASE='http://127.0.0.1:18080'

# Confirm SMTP accepts a connection and returns its greeting before sending the synthetic message.
python3 - <<'PY'
import socket
import time

deadline = time.monotonic() + 15
last_error = None
while time.monotonic() < deadline:
    try:
        with socket.create_connection(('127.0.0.1', 12525), timeout=1) as smtp:
            smtp.settimeout(1)
            greeting = smtp.recv(512)
            if not greeting.startswith(b'220 '):
                raise RuntimeError('SMTP listener returned no 220 greeting')
        print('smtp_ready=true')
        break
    except (OSError, RuntimeError) as error:
        last_error = error
        time.sleep(0.5)
else:
    raise SystemExit(f'SMTP did not become ready: {last_error}')
PY

curl -fsS -c "$COOKIE_JAR" -o "$TEST_DIR/session.json" \
  -H 'Origin: http://127.0.0.1:18080' -H 'Content-Type: application/json' \
  --data '{"client":"web"}' "$BASE/api/v1/sessions/guest"
curl -fsS -b "$COOKIE_JAR" -o "$TEST_DIR/domains.json" \
  -H 'Origin: http://127.0.0.1:18080' "$BASE/api/v1/domains"
DOMAIN_ID="$(jq -r '.domains[] | select(.hostname == "temply.test") | .id' "$TEST_DIR/domains.json")"
test -n "$DOMAIN_ID"
jq -nc --arg domainId "$DOMAIN_ID" '{domainId: $domainId, localPart: "stagecheck"}' > "$TEST_DIR/create-inbox.json"
curl -fsS -b "$COOKIE_JAR" -o "$TEST_DIR/inbox.json" \
  -H 'Origin: http://127.0.0.1:18080' -H 'Content-Type: application/json' \
  --data-binary @"$TEST_DIR/create-inbox.json" "$BASE/api/v1/inboxes"
ADDRESS="$(jq -r '.address' "$TEST_DIR/inbox.json")"
INBOX_ID="$(jq -r '.id' "$TEST_DIR/inbox.json")"
test -n "$ADDRESS"
test -n "$INBOX_ID"
printf 'synthetic_recipient=%s\n' "$ADDRESS"
~~~

Send the message through loopback STARTTLS using `smtplib`, which sequences EHLO, STARTTLS, the TLS handshake, and post-TLS EHLO. Its socket override connects to loopback while retaining `smtp.stage.temply.test` as the TLS server name for certificate validation. Then wait for worker processing and check the message through the same session:

~~~bash
set -euo pipefail
ADDRESS="$ADDRESS" python3 - <<'PY'
import os
import smtplib
import socket
import ssl
from email.message import EmailMessage

address = os.environ['ADDRESS']
context = ssl.create_default_context(cafile='stage-ca/ca.pem')

class LoopbackSMTP(smtplib.SMTP):
    def _get_socket(self, host, port, timeout):
        # Connect to loopback, but keep the SMTP hostname for TLS SNI/verification.
        return socket.create_connection(('127.0.0.1', port), timeout, self.source_address)

message = EmailMessage()
message['From'] = 'stage-sender@temply.test'
message['To'] = address
message['Subject'] = 'Temply synthetic stage test'
message.set_content('Synthetic staging mail only.')

with LoopbackSMTP('smtp.stage.temply.test', 12525, timeout=15) as smtp:
    smtp.ehlo('stage-check')
    code, _ = smtp.starttls(context=context)
    assert code == 220, code
    smtp.ehlo('stage-check')
    code, _ = smtp.mail('stage-sender@temply.test')
    assert code == 250, code
    code, _ = smtp.rcpt(address)
    assert code == 250, code
    code, response = smtp.data(message.as_string())
    response_text = response.decode(errors='replace')
    print('data_code=', code)
    print('data_resp=', response_text)
    assert code == 250 and 'Message durably queued' in response_text
PY
for attempt in $(seq 1 20); do
  curl -fsS -b "$COOKIE_JAR" -o "$TEST_DIR/messages.json" \
    -H 'Origin: http://127.0.0.1:18080' "$BASE/api/v1/inboxes/$INBOX_ID/messages"
  message_count="$(jq '.messages | length' "$TEST_DIR/messages.json")"
  [ "$message_count" -gt 0 ] && break
  sleep 1
done
jq -e '.messages[0].subject == "Temply synthetic stage test"' "$TEST_DIR/messages.json"
~~~

Report only the SMTP 250 queue confirmation and the synthetic message subject/count. Revoke the temporary inbox/session and remove the cookie file afterward:

**Phase E attempt 1 stopped safely at queue confirmation:** stage domain seed and SMTP readiness passed; a fresh guest session and inbox were created; STARTTLS verification passed. The SMTP pipe never reached DATA, and read-only diagnostics showed zero ingress jobs/messages. Cleanup revoked the inbox/session and removed the cookie jar. The user disclosed using `|| true` to capture OpenSSL timeout and an EXIT cleanup trap; no test mail was queued. Attempt 2 then completed with the `smtplib` send block below.

**Phase E attempt 2 passed (user-reported, 2026-12-03):** idempotent `temply.test` seed; SMTP greeting ready; synthetic recipient `stagecheck@temply.test`; verified STARTTLS; SMTP DATA returned 250 `Message durably queued`; worker/inbox poll found exactly one message with subject `Temply synthetic stage test`; inbox/session revoked and cookie removed. This verifies the synthetic stage SMTP→queue→worker→inbox API path. It does not verify external MX delivery or production-domain DNS.

~~~bash
curl -fsS -o /dev/null -X DELETE -b "$COOKIE_JAR" \
  -H 'Origin: http://127.0.0.1:18080' "$BASE/api/v1/inboxes/$INBOX_ID"
curl -fsS -o /dev/null -X DELETE -b "$COOKIE_JAR" \
  -H 'Origin: http://127.0.0.1:18080' "$BASE/api/v1/session"
rm -f -- "$COOKIE_JAR"
~~~

## Approval and reporting gate

The exact isolated staging sequence A–E is complete and reviewed. Phase E verified one synthetic `.test` message through SMTP STARTTLS, durable queue, worker, and inbox API; temporary inbox/session and cookie were cleaned up. The stage profile remains loopback-only. This does not establish external MX delivery or production-domain operation. DNS, public firewall, tempDesign, cutover, admin, push, broad Docker cleanup, and retirement are not authorized without separate approval.

Phase C recovery succeeded after r3: database volume and all stage volumes were preserved; DB is healthy on `172.20.0.0/24` with no host binding; migrations exited 0; schema/table privilege checks returned true. Gateway network created. The first runtime start exposed the production-mode loopback origin issue, fixed in r4.

### API loopback origin correction — release r4

Keep `NODE_ENV=production`. The API source reads NODE_ENV only in guest/inbox config. Staging supplies the web origin, session/inbox TTLs, and attachment root explicitly, so switching to development is unnecessary. Instead, r4 adds `TEMPLY_STAGE_ALLOW_HTTP_LOOPBACK_ORIGIN=true` only to the API in the stage overlay. `readGuestConfig` accepts HTTP only for `localhost`, `127.0.0.1`, or `[::1]` when this explicit flag is set; other HTTP origins remain rejected. Production and development behavior without the flag is unchanged. Focused guest-config tests (3/3) and `npm run typecheck -w @temply/api` passed locally.

Release `temply-stage-2026-12-02-r4`, SHA-256 `17def634525224dc511f7882b5bf15a02f091ddd1c3b5f255934dea30ccee36e`. Transfer archive and sidecar, then run render-only checks before rebuilding or restarting anything:

~~~bash
set -euo pipefail
cd /home/ubuntu/temply-stage
sha256sum -c temply-stage-2026-12-02-r4.tar.gz.sha256
tar --no-same-owner --no-same-permissions -xzf temply-stage-2026-12-02-r4.tar.gz \
  -C . ./apps/api/src/guest/config.ts ./apps/api/test/guest-config.test.ts \
  ./infrastructure/compose.stage.yaml
docker compose --env-file .env.stage -p temply-stage --profile smtp-edge \
  -f infrastructure/compose.yaml -f infrastructure/compose.stage.yaml config --quiet
docker compose --env-file .env.stage -p temply-stage --profile smtp-edge \
  -f infrastructure/compose.yaml -f infrastructure/compose.stage.yaml config --format json \
  | jq -e '.services.api.environment.TEMPLY_STAGE_ALLOW_HTTP_LOOPBACK_ORIGIN == "true" and .services.api.environment.TEMPLY_WEB_ORIGIN == "http://127.0.0.1:18080"' \
  >/dev/null
~~~

Then build only the shared runtime image for API (`api`, ARM64 is enforced by the stage overlay); web image does not change:

~~~bash
docker compose --env-file .env.stage -p temply-stage --profile smtp-edge \
  -f infrastructure/compose.yaml -f infrastructure/compose.stage.yaml build --pull api
docker image inspect temply-runtime:local \
  --format 'id={{.Id}} platform={{.Os}}/{{.Architecture}} repo_digests={{json .RepoDigests}}'
~~~

Require `linux/arm64`, record the new ID/digest, then run `up -d api worker retention web`. Do not rerun migrations or role creation; the database, schema, and grants are already verified. Confirm the running API still has `NODE_ENV=production`, the stage flag is true, API/web are healthy, and the only stage host binding is `127.0.0.1:18080`. Run the Phase C health/route/socket checks above.

**Phase C r4 evidence reviewed and passed (user-reported):** new runtime image `sha256:f749afae0c294e5e08dd1cc3c10cb31bb6f32dd18e9a262543878efe0f5908f3`, platform `linux/arm64`; DB/API healthy with empty bindings; worker/retention running; web healthy on `127.0.0.1:18080`; `NODE_ENV=production` and stage allow flag present; API readiness 200; web `/` and `/inbox` both 200; no listener on 12525; tempDesign remains on public 80/443/25. The migrate container was recreated and exited 0 with no pending migrations. Phase D is authorized under the approved stage sequence. Generate and validate the isolated seven-day test CA/certificate first; start SMTP only after verification succeeds. Stop for review before Phase E.

No DNS, public firewall, tempDesign, cutover, admin, push, broad Docker cleanup, or retirement actions are authorized. Report evidence phase by phase: build/digests, DB/roles, migration/grants, core health/bindings, then certificate/SMTP TLS and the synthetic receipt check. Stop on first failure.

