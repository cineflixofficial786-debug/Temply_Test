# Unit 28 — Production Execution Runbook

**Status: AMENDED; PHASE 1 READ-ONLY PREFLIGHT APPROVED.** The user approved these amendments and authorized Phase 1 read-only checks. The operator runs those checks and returns evidence. All later phases remain gated on review of Phase 1 evidence and a separate final execution approval naming the release and maintenance window. Until then: no DNS updates, VPS writes, Compose actions, bucket/IAM changes, or production data changes.

## Purpose and invariants

This runbook is for the operator to execute one approved maintenance window on the existing Ubuntu 24.04 ARM64 Oracle VPS (`80.225.243.169`). The public cutover will bind only Caddy TCP 80/443, Caddy UDP 443, and Temply SMTP TCP 25. PostgreSQL, API 3001, admin 3002, SMTP container 2525, and stage ports 18080/12525 must have no public host binding. Do not enable admin or push. Do not run `down -v`, `docker volume rm`, `docker system prune`, or delete tempDesign files/volumes.

Fixed production values: project `temply-prod`; release ID `temply-prod-2026-12-03-r2`; gateway `172.23.0.0/24` with Caddy `172.23.0.10`; database `172.24.0.0/24`; web origin `https://temply.top`; inbox/session/max lifetime `3600/86400/86400` seconds; extension `600` seconds; address hold/orphan grace `3600` seconds; SPF `v=spf1 -all`; DMARC `v=DMARC1; p=reject`; CAA `0 issue "letsencrypt.org"`; no `rua`; `www` 301 to apex. Any existing DNS collision or subnet conflict is a stop condition, not permission to choose another value silently.

## Required values before a final approval

Fill these from read-only or account-owner evidence and attach them to the approval request: actual tempDesign Compose file and project labels; current DNS record/TTL snapshot; Object Storage namespace, compartment OCID, private bucket name, and approved instance-principal dynamic group/policy; backup destination and restore operator; final privacy/terms artifact; release archive checksum and ARM64 image IDs; free-space estimate; maintenance window start/end and operator contact method; same-day operator-mail alert check schedule; privacy-safe SMTP response-code aggregation implementation/test. Do not put credentials, `.env.production`, private keys, full rendered Compose JSON, or private email content in the evidence report.

**Abuse-contact implementation in r2:** reserved `abuse@temply.top` and `postmaster@temply.top` addresses bypass guest allocation and accept mail only into the operator mailbox tables; unknown recipients continue to receive SMTP 550. Operator messages are exempt from disposable inbox/session expiry and are deleted from live storage after 24 hours by the retention service (which runs every 15 seconds); database backups may retain them for up to the separately disclosed 15-day window. Each newly committed operator message creates a pending alert row and emits a content-free SMTP container log event. Before admin exists, the operator reads pending messages by running `node /srv/temply/services/mail-ingress/src/operator-mail-cli.ts` inside the API container through authenticated production SSH/Docker access; it displays From, Subject, and text/plain only (HTML and attachments are not rendered), and supports explicit acknowledgement by alert ID. Check the alert log and reader at least once per day; alert events contain no sender, subject, or content. This is a local operator route, not an external push notification. The r2 implementation has not been deployed or verified on the VPS.

Pre-admin operator check (run at least once each calendar day; output containing message content stays private):

```bash
compose logs --since 24h --no-log-prefix smtp | grep -F 'Operator alert: reserved mailbox mail received' || true
compose exec -T api node /srv/temply/services/mail-ingress/src/operator-mail-cli.ts
# After reviewing a specific report, acknowledge only its alert ID:
compose exec -T api node /srv/temply/services/mail-ingress/src/operator-mail-cli.ts --ack <alert-uuid>
```

The pending database alert is the durable source; the SMTP service log is the immediate content-free signal. No external push/email notification is configured because outbound mail and push are disabled. The daily SSH/Docker check is the same-day operator alert path and must be assigned to the operator in the cutover schedule.

## Phase 0 — Final authorization gate

**Action now:** run only the approved read-only Phase 1 checks and return their evidence. Review this runbook and evidence, attach the remaining unresolved values above, then issue a separate explicit approval naming the exact release, maintenance window, DNS change, bucket/IAM actions, and execution authority before Phase 2 or any mutation. The operator stops after each evidence gate below for review. A prior approval of Unit 27 is not cutover approval.

## Phase 1 — Read-only preflight (no mutation)

**Evidence received from the operator (2026-12-03): PASS with OCI CLI follow-up.** Oracle Cloud Shell connected to `80.225.243.169:25` and received a `220` tempmail receiver banner. The VPS is Ubuntu 24.04 ARM64 with Docker 29.10.1 / Compose 5.8.0. Production candidates `172.23.0.0/24` and `172.24.0.0/24` are clear of Docker networks, host routes, and VCN `10.0.0.0/16`; stage uses `172.21.0.0/16` and push-egress `172.22.0.0/16`. Public listeners are 22/25/80/443 TCP plus 443 UDP; stage binds only `127.0.0.1:18080` and `127.0.0.1:12525`, with no host listeners on 2525/3000. Capacity was 30 GB free on 45 GB and 11 GiB RAM with 1.1 GiB used. tempDesign is project `tempdesign`, Compose file `/home/ubuntu/tempdesign/docker-compose.yml`, working directory `/home/ubuntu/tempdesign`, Redis container `tempdesign-redis-1`, with Caddy/API/mailer/Redis running and volumes `tempdesign_caddy_config`, `tempdesign_caddy_data`, `tempdesign_redis_data`. DNS baseline: four Porkbun NS records (TTL 86400); apex parking A records `207.207.210.107` and `207.207.210.229` (TTL about 16 seconds); no AAAA/MX/TXT/CAA; `www`, `mail`, and `_dmarc` resolve through wildcard `pixie.porkbun.com` CNAME (TTL 600). No live state changed. The OCI CLI is absent on the VPS (exit 127); Phase 3 must install it and verify instance-principal auth before any bucket verification.

Run on the VPS in Bash. Save the complete output privately and redact identifiers before sharing where appropriate.

```bash
set -euo pipefail
printf '%s\n' '=== host and architecture ==='
uname -a
. /etc/os-release
printf 'os=%s version=%s arch=' "$ID" "$VERSION_ID"
dpkg --print-architecture
docker version --format 'docker={{.Server.Version}} os={{.Server.Os}} arch={{.Server.Arch}}'
docker compose version
printf '%s\n' '=== compose projects, containers, ports ==='
docker ps --no-trunc --format 'name={{.Names}} image={{.Image}} ports={{.Ports}} status={{.Status}}'
docker ps -q | xargs -r docker inspect --format '{{.Name}} project={{index .Config.Labels "com.docker.compose.project"}} service={{index .Config.Labels "com.docker.compose.service"}} files={{index .Config.Labels "com.docker.compose.project.config_files"}} workdir={{index .Config.Labels "com.docker.compose.project.working_dir"}}'
printf '%s\n' '=== networks and subnets ==='
docker network ls --format '{{.Name}}'
docker network ls -q | xargs -r docker network inspect --format '{{.Name}} {{range .IPAM.Config}}{{.Subnet}} {{end}}'
ip -4 route show
ip -4 -o addr show
printf '%s\n' '=== listeners, volumes, capacity ==='
sudo ss -ltnp '( sport = :22 or sport = :25 or sport = :80 or sport = :443 or sport = :2525 or sport = :3000 )'
docker volume ls
docker ps -q | xargs -r docker inspect --format '{{.Name}} {{range .Mounts}}{{.Type}}:{{.Name}}{{.Source}}->{{.Destination}};{{end}}'
df -h /
free -h
docker system df
```

From **Oracle Cloud Shell** (external to the VPS), prove current TCP/25 reachability and capture tempDesign's SMTP 220 banner:

```bash
python3 - <<'PY'
import socket
with socket.create_connection(('80.225.243.169', 25), timeout=8) as s:
    s.settimeout(8)
    banner = s.recv(512).decode('ascii', 'replace').strip()
    if not banner.startswith('220 '):
        raise SystemExit('Expected SMTP 220 banner')
    print('connected_to=80.225.243.169:25')
    print('banner=' + banner)
PY
```

Require TCP connect success and a single SMTP `220` banner from the known tempDesign listener. A timeout, non-SMTP listener, or missing banner blocks the runbook; do not alter firewall rules as a workaround.

Check OCI CLI presence and instance-principal authentication without changing OCI state:

```bash
command -v oci
oci --version
oci os ns get --auth instance_principal --query 'data' --raw-output
```

Require the namespace request to return successfully. Redact account/namespace identifiers in shared output while retaining its exit status. This does not create or modify any bucket, policy, or lifecycle rule.

Capture existing public DNS from an external resolver. Preserve all answers and TTLs, including absence:

```bash
for t in A AAAA MX TXT CAA; do
  printf '\n=== temply.top %s ===\n' "$t"
  dig +noall +answer temply.top "$t"
done
for n in www mail _dmarc; do
  for t in A AAAA MX TXT CAA; do
    printf '\n=== %s.temply.top %s ===\n' "$n" "$t"
    dig +noall +answer "$n.temply.top" "$t"
  done
done
dig +short NS temply.top
```

Read-only subnet gate: no route, host address, Docker network, or OCI VCN route may overlap gateway `172.23.0.0/24` or database `172.24.0.0/24`; confirm the reviewed Caddy address `172.23.0.10` is free. Confirm the stage `smtp-edge` network on `172.21.0.0/16` is present/understood and production auto-assigned networks will not overlap. Record disk needed for images, backup staging, and snapshots; require at least 20% disk free after projected image/backup use.

In OCI Console, read the VCN's IPv4 CIDR and attached route tables in the instance's compartment. Confirm neither candidate subnet overlaps the VCN CIDR or a more-specific route and record the VCN/route-table evidence. Do not edit VCNs, route rules, security lists or NSGs. If the required compartment is not identifiable from the instance page, stop and ask the owner to locate it; do not guess.

**Evidence gate 1:** operator evidence is reviewed and accepted with one deferred item: OCI CLI absent, so no instance-principal check was possible. Required Ubuntu/ARM64, subnet, listener, tempDesign, capacity and DNS-baseline evidence is recorded above. Install/verify OCI CLI in Phase 3 before bucket verification; do not treat the skipped authentication check as passed. This read-only preflight pass does not authorize Phase 2 VPS execution or any live changes.

## Phase 2 — Release, environment and render readiness

### 2.1 Source and focused inbox-policy test

The source integration uses the approved TTLs and asserts a 600-second increase plus the 24-hour cap in `apps/api/test/inbox.integration.ts`. R2 adds tests for accepting both reserved operator recipients, refusing their guest inbox creation, continuing to reject unknown recipients with SMTP 550, emitting an alert after durable receipt, and deleting operator mail after 24 hours. `apps/api/test/inbox-policy-vps-runner.ts` runs the inbox, retention, SMTP and metrics integration against disposable PostgreSQL 18. Local API, mail-ingress and web typechecks and standalone units pass. PostgreSQL-backed tests run only against the disposable PostgreSQL 18 instance after the candidate archive's runtime image is built in Phase 2.6; do not run them against production or any persistent database.

### 2.2 Freeze and transfer the release

On the source workstation, set the release ID from the authorization and produce a reviewed archive that excludes `.git`, `.env*`, `.local`, all `node_modules`, signing materials, build outputs, keys, credentials, and local caches. From a Bash shell at the workspace root:

```bash
RELEASE_ID=temply-prod-2026-12-03-r2
ARCHIVE="${RELEASE_ID}.tar.gz"
tar -czf "$ARCHIVE" \
  --exclude='./.git' --exclude='./.local' --exclude='node_modules' \
  --exclude='./context/progress-tracker.md' \
  --exclude='dist' --exclude='build' --exclude='.expo' --exclude='.gradle' \
  --exclude='coverage' --exclude='*.apk' --exclude='*.aab' --exclude='*.aar' \
  --exclude='.env*' --exclude='**/.env*' \
  --exclude='*.pem' --exclude='*.key' --exclude='*.p12' \
  --exclude='*.jks' --exclude='*.keystore' .
if tar -tzf "$ARCHIVE" | grep -Eq '(^|/)(\.git/|\.env($|\.)|node_modules/|\.local/|dist/|build/|\.expo/|\.gradle/|coverage/|context/progress-tracker\.md$)|\.(pem|key|p12|pfx|jks|keystore|apk|aab|aar|p8)$'; then
  echo 'forbidden archive path'; exit 1
fi
sha256sum "$ARCHIVE" > "${ARCHIVE}.sha256"
sha256sum -c "${ARCHIVE}.sha256"
```

Retain the source manifest and SHA-256 sidecar. Record the exact checksum. Transfer to `/home/ubuntu/temply-prod/releases/<release-id>/` using the operator's approved authenticated channel; verify `sha256sum -c` on the VPS before extraction. Extract as `ubuntu`, without preserving arbitrary owners/permissions. Never include `.env.production` or SMTP private keys in this archive.

The r2 archive includes the owner-approved Privacy Policy and Terms of Service at `/privacy` and `/terms`, linked from the landing footer; the policy date is the r2 freeze date. It includes migration `0009_operator_mailboxes.sql` and the private operator reader. Confirm both legal routes are present in the web export before DNS/cutover.

```bash
cd /home/ubuntu/temply-prod/releases/<release-id>
sha256sum -c temply-prod-2026-12-03-r2.tar.gz.sha256
tar -tzf temply-prod-2026-12-03-r2.tar.gz | grep -E '(^|/)(\.env($|\.)|node_modules/|\.local/|.*(\.pem|\.key)$)' && { echo 'forbidden archive path'; exit 1; } || true
tar --no-same-owner --no-same-permissions -xzf temply-prod-2026-12-03-r2.tar.gz
```

The archive path filter must be reviewed against the exact archive list: no credentials, local state, build output, or signing key may be present. Do not accept an archive only because the checksum matches; checksum proves transfer integrity, not safe contents.

### 2.3 Production Compose overlay

`infrastructure/compose.production.yaml` and `infrastructure/Caddyfile.production` are prepared review artifacts in this workspace and must be included in the release archive. The Compose overlay pins all services to `linux/arm64`, sets DB/gateway subnets from the approved env values, and mounts only the production Caddyfile. Do not apply it until Phase 1 clears both candidate subnets. Do not change public port definitions in base Compose. Leave `admin` and `push` profiles disabled.

Approved production network values after clearance:

```dotenv
TEMPLY_GATEWAY_SUBNET=172.23.0.0/24
TEMPLY_PROXY_IP=172.23.0.10
TEMPLY_DATABASE_SUBNET=172.24.0.0/24
```

### 2.4 Production Caddy configuration

`infrastructure/Caddyfile.production` must serve the existing built V7 web assets for `temply.top`, retain `/api/admin` denial, proxy only `/api/v1/*`, retain no-store/noindex utility headers and static 404 behavior, add `www.temply.top { redir https://temply.top{uri} permanent }`, and add a `mail.temply.top` site that returns a harmless 404 while allowing Caddy automatic HTTPS/HTTP-01 to manage that hostname. Use only Let's Encrypt via the approved CAA record. Validate using the same pinned Caddy image as the release. Do not change the approved landing page.

Require validation success and a reviewed config diff showing the apex website, 301 `www` redirect, `mail` certificate hostname, admin denial, and no other hostnames. Run Caddy validation after the ARM64 Caddy image pull in Phase 2.6.

### 2.5 Protected environment

Create `/home/ubuntu/temply-prod/shared/.env.production` and first-run role SQL with owner `ubuntu`, mode `0600`, parent directory mode `0700`. `infrastructure/ops/create-production-secrets.py` generates unique URL-safe hex secrets and writes both protected files without echoing credentials. Run only on the VPS after final approval and confirmed release transfer:

```bash
install -d -o ubuntu -g ubuntu -m 0700 /home/ubuntu/temply-prod/shared
python3 infrastructure/ops/create-production-secrets.py /home/ubuntu/temply-prod/shared
stat -c '%U:%G %a %n' /home/ubuntu/temply-prod/shared /home/ubuntu/temply-prod/shared/.env.production /home/ubuntu/temply-prod/shared/production-roles.sql
```

Never `cat`, `env`, `set -x`, `docker inspect .Config.Env`, or print the rendered Compose model. The generated non-secret values are:

```dotenv
POSTGRES_DB=temply_prod
POSTGRES_USER=temply_prod_bootstrap
POSTGRES_PASSWORD=<unique random secret>
TEMPLY_RELEASE_TAG=temply-prod-2026-12-03-r2
DATABASE_URL=postgres://temply_prod_runtime:<runtime secret>@db:5432/temply_prod
MIGRATION_DATABASE_URL=postgres://temply_prod_migrator:<migration secret>@db:5432/temply_prod
TEMPLY_WEB_ORIGIN=https://temply.top
TEMPLY_WEB_HOST=temply.top
TEMPLY_PROXY_IP=172.23.0.10
TEMPLY_GATEWAY_SUBNET=172.23.0.0/24
TEMPLY_DATABASE_SUBNET=172.24.0.0/24
TEMPLY_SESSION_TTL_SECONDS=86400
TEMPLY_INBOX_TTL_SECONDS=3600
TEMPLY_INBOX_MAX_TTL_SECONDS=86400
TEMPLY_INBOX_EXTEND_SECONDS=600
TEMPLY_ADDRESS_HOLD_SECONDS=3600
TEMPLY_ORPHAN_GRACE_SECONDS=3600
TEMPLY_SMTP_HOST=mail.temply.top
TEMPLY_SMTP_TLS_DIRECTORY=/home/ubuntu/temply-prod/shared/smtp-tls
TEMPLY_ADMIN_ORIGIN=
TEMPLY_ADMIN_ISSUER=
TEMPLY_ADMIN_AUDIENCE=
TEMPLY_ADMIN_JWKS_URL=
TEMPLY_PUSH_ENABLED=false
TEMPLY_EXPO_PUSH_ACCESS_TOKEN=
```

The workspace includes a candidate no-echo env/role generator, backup script/timer, and SMTP certificate sync script/timer. Review these artifacts, render them, and rehearse them in isolated staging before live installation. Confirm file mode/owner and required values by boolean assertions that never print values.

### 2.6 Compose render, Caddy validation and public-binding assertions

From the extracted release directory, define a shell helper for the exact approved project/files. This helper does not start services:

```bash
export PROD_ENV=/home/ubuntu/temply-prod/shared/.env.production
compose() {
  docker compose --env-file "$PROD_ENV" -p temply-prod \
    -f infrastructure/compose.yaml -f infrastructure/compose.production.yaml "$@"
}
compose config --quiet
docker pull --platform linux/arm64 node:24-bookworm-slim
docker pull --platform linux/arm64 caddy:2-alpine
docker pull --platform linux/arm64 postgres:18.7-bookworm
docker image inspect node:24-bookworm-slim caddy:2-alpine postgres:18.7-bookworm \
  --format '{{.RepoTags}} id={{.Id}} platform={{.Os}}/{{.Architecture}} digests={{json .RepoDigests}}'
compose build api web
docker run --rm --platform linux/arm64 \
  -v "$PWD/infrastructure/Caddyfile.production:/etc/caddy/Caddyfile:ro" \
  temply-web:temply-prod-2026-12-03-r2 validate --config /etc/caddy/Caddyfile --adapter caddyfile
```

Then run the inbox-policy and SMTP-metrics integration on a disposable PostgreSQL 18 container. It has no published host port; the test runtime shares only that disposable database's network namespace. Never print either env file:

```bash
set -euo pipefail
umask 077
TEST_DB_PASSWORD="$(openssl rand -hex 32)"
printf 'POSTGRES_USER=temply_policy_test\nPOSTGRES_PASSWORD=%s\nPOSTGRES_DB=temply_policy_test\n' "$TEST_DB_PASSWORD" > pg-test.env
printf 'TEMPLY_TEST_DATABASE_URL=postgres://temply_policy_test:%s@127.0.0.1:5432/temply_policy_test\n' "$TEST_DB_PASSWORD" > runner-test.env
unset TEST_DB_PASSWORD
chmod 0600 pg-test.env runner-test.env
cleanup_policy_test() {
  docker stop temply-inbox-policy-test >/dev/null 2>&1 || true
  rm -f -- pg-test.env runner-test.env
}
trap cleanup_policy_test EXIT
docker run --rm -d --name temply-inbox-policy-test --platform linux/arm64 \
  --env-file pg-test.env -v /var/lib/postgresql postgres:18.7-bookworm >/dev/null
ready=0
for _ in $(seq 1 60); do
  if docker exec temply-inbox-policy-test pg_isready -U temply_policy_test -d temply_policy_test >/dev/null 2>&1; then ready=1; break; fi
  sleep 1
done
test "$ready" -eq 1
docker run --rm --platform linux/arm64 --network container:temply-inbox-policy-test \
  --env-file runner-test.env --tmpfs /tmp:rw,noexec,nosuid,size=256m \
  temply-runtime:temply-prod-2026-12-03-r2 node apps/api/test/inbox-policy-vps-runner.ts
docker stop temply-inbox-policy-test >/dev/null
rm -f -- pg-test.env runner-test.env
trap - EXIT
```

Require PostgreSQL major version 18 and exit 0 for the 600-second extension and SMTP 4xx/5xx aggregation tests. The runner tests actual SMTP protocol replies, confirms daily counts/classes, and asserts the metric table contains only day/code/class/count fields. Save version, passing assertion lines and exit code; never save or print credentials. On failure, stop and prepare a new release ID/archive after fixing the source. No production service starts in this phase.

Continue image evidence collection:

```bash
docker image inspect temply-runtime:temply-prod-2026-12-03-r2 temply-web:temply-prod-2026-12-03-r2 postgres:18.7-bookworm \
  --format '{{.RepoTags}} id={{.Id}} platform={{.Os}}/{{.Architecture}} digests={{json .RepoDigests}}'
```

Require all production-built and pulled images to report `linux/arm64`; record full IDs and RepoDigests (a locally built image may have no RepoDigest, so preserve its immutable local image ID and the source archive checksum). Do not run `up`/`start` in this phase.

Run a protected rendered-model assertion without storing or printing the JSON:

```bash
compose --profile smtp-edge config --format json | jq -e '
  [.services | to_entries[] | (.value.ports // [])[] | select(.host_ip == "0.0.0.0") |
    "\(.host_ip):\(.published)->\(.target)/\(.protocol)"] | sort ==
    ["0.0.0.0:25->2525/tcp", "0.0.0.0:443->443/tcp", "0.0.0.0:443->443/udp", "0.0.0.0:80->80/tcp"]
' >/dev/null
compose --profile smtp-edge config --format json | jq -e '
  ([.services.api, .services.db, .services.worker, .services.retention] | all((.ports // []) | length == 0)) and
  (.services.admin.profiles == ["admin"]) and (.services.push.profiles == ["push"]) and
  ([.services.admin.ports[]? | select(.host_ip != "127.0.0.1")] | length == 0) and
  ((.services.push.ports // []) | length == 0)
' >/dev/null
```

Also assert the exact TTL values, `TEMPLY_WEB_ORIGIN`, SMTP host, stage HTTP-loopback flag absent, admin identity fields empty, push disabled, and image platform `linux/arm64` without printing secrets. Confirm the Phase 6 observation query column names against `apps/api/migrations/0001_core.sql`: `ingress_jobs.status`, `ingress_jobs.received_at`; retain the source lines/grep output in the review evidence. A schema mismatch blocks release. If Compose/JQ schema differs or any assertion fails, stop and revise the runbook/artifact for review. Do not weaken an assertion to proceed.

Privacy-safe SMTP 4xx/5xx aggregation is implemented in this candidate. The test must prove representative 4xx/5xx increments and that emitted metric rows/logs contain no sender, recipient, message ID, address, subject, body or raw SMTP text. It is a Phase 2 blocking gate; require the PostgreSQL-backed integration to pass before the go/no-go rehearsal.

**Evidence gate 2:** attach source checksum, disposable PostgreSQL 18 integration exit-0 evidence, SMTP response-code aggregation test evidence, Compose/Caddy validation exit codes, `ingress_jobs` column confirmation, four exact public mappings, private-service zero-port result, env permission/boolean checks, image IDs/platform/digests, migration checksum list and secret-scan result. No production service has started yet. Stop for review.

## Phase 3 — Backups and rollback snapshots

This phase occurs only after final execution approval, before the maintenance window. The owner creates the dedicated Object Storage bucket, 14-day time-bound retention rule and daily lifecycle DELETE policy in the OCI Console; the operator does not create or change them with CLI. Require private access (`NoPublicAccess`), OCI-managed encryption, and an instance-principal policy scoped to objects in this bucket only. Lifecycle processing is daily; the approved privacy wording is “backups are gone within 15 days” (14-day schedule plus daily processing). Do not lock the retention rule. [OCI retention rules](https://docs.oracle.com/en-us/iaas/Content/Object/Tasks/usingretentionrules_topic-To_create_a_retention_rule.htm) · [OCI lifecycle timing](https://docs.oracle.com/en-us/iaas/Content/Object/Tasks/usinglifecyclepolicies.htm) · [OCI instance principals](https://docs.oracle.com/en-us/iaas/Content/API/SDKDocs/cliusing.htm).

After the owner creates the bucket/rules in the Console, verify them read-only using the owner-provided identifiers:

The Phase 1 check found `oci` absent. After final execution approval and before bucket verification, install the pinned Oracle CLI on the VPS's native ARM64 Ubuntu host, then verify instance-principal auth. This is a Phase 3 host change and is not authorized before the separate final approval:

```bash
set -euo pipefail
test "$(uname -m)" = aarch64
curl -fL --retry 3 -o /tmp/oci-cli-install-3.97.0.sh \
  https://raw.githubusercontent.com/oracle/oci-cli/v3.97.0/scripts/install/install.sh
sha256sum /tmp/oci-cli-install-3.97.0.sh
sed -n '1,100p' /tmp/oci-cli-install-3.97.0.sh
sudo bash /tmp/oci-cli-install-3.97.0.sh --accept-all-defaults \
  --oci-cli-version 3.97.0 --install-dir /opt/oci-cli-3.97.0 \
  --exec-dir /usr/local/bin --script-dir /usr/local/lib/oci-cli
oci --version
oci os ns get --auth instance_principal --query data --raw-output
rm -f /tmp/oci-cli-install-3.97.0.sh
```

Do not create an API-key config or private key; `--auth instance_principal` uses the instance identity. The unscoped `GetNamespace` request needs no IAM permission; omit `--compartment-id` so the object-scoped bucket policy remains sufficient. If it fails, stop before bucket operations and review the dynamic-group/policy with the owner. [Oracle CLI install](https://docs.oracle.com/en-us/iaas/Content/API/SDKDocs/cliinstall.htm) · [GetNamespace permission](https://docs.oracle.com/en-us/iaas/Content/Identity/policyreference/objectstoragepolicyreference.htm).

```bash
oci os bucket get --name "$BACKUP_BUCKET" --auth instance_principal \
  --query 'data.{name:name,publicAccess:"public-access-type",kms:"kms-key-id",versioning:versioning}'
oci os retention-rule list --bucket-name "$BACKUP_BUCKET" --auth instance_principal
oci os object-lifecycle-policy get --bucket-name "$BACKUP_BUCKET" --auth instance_principal
```

Use a new dedicated bucket with versioning disabled. Inspect bucket, retention and lifecycle state first; never replace an existing lifecycle policy blindly because `put` replaces the bucket's rule set. If the bucket exists or has any rules, stop and review/merge before applying. Apply the supplied `infrastructure/ops/oci-lifecycle-rules.json` only to the dedicated bucket. OCI-managed default encryption is expected; do not set a customer-managed KMS key. Upload objects under unique UTC release/date prefixes with `--no-overwrite --verify-checksum`; verify them with `oci os object get` into a protected temporary directory and compare SHA-256.

Create a protected tempDesign snapshot directory (`0700`) with free space for a full copy. Record Docker project/container/volume inventory JSON. Ask Redis for an RDB snapshot, wait until `LASTSAVE` advances, copy `/data/dump.rdb`, then hash it. Archive `/home/ubuntu/tempdesign` including its `.env` only into that owner-only directory. For every mounted tempDesign Docker volume, verify its mountpoint is beneath `/var/lib/docker/volumes/` and archive it with numeric owners/ACLs; include the anonymous Redis volume. Hash each archive and the inventory. Upload this rollback snapshot under `temply/tempdesign-rollback/` to the same private bucket and 14-day policy; never paste the secret-bearing archive or Redis data into chat.

Example snapshot commands (replace the Redis container name only with the Phase 1 label-derived name; run as `ubuntu` with sudo for volume reads):

```bash
set -euo pipefail
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
SNAP="/home/ubuntu/temply-backups/tempdesign-$STAMP"
install -d -o ubuntu -g ubuntu -m 0700 "$SNAP/volumes"
docker ps -a --filter label=com.docker.compose.project=tempdesign --no-trunc > "$SNAP/containers.txt"
docker volume ls --filter label=com.docker.compose.project=tempdesign > "$SNAP/volumes.txt"
docker ps -aq --filter label=com.docker.compose.project=tempdesign | xargs -r docker inspect \
  --format '{{.Name}} {{range .Mounts}}{{.Type}}:{{.Name}}{{.Source}}->{{.Destination}};{{end}}' > "$SNAP/mounts.txt"
REDIS=tempdesign-redis-1
LAST_BEFORE="$(docker exec "$REDIS" redis-cli LASTSAVE)"
docker exec "$REDIS" redis-cli BGSAVE
for _ in $(seq 1 60); do
  LAST_AFTER="$(docker exec "$REDIS" redis-cli LASTSAVE)"
  [[ "$LAST_AFTER" -gt "$LAST_BEFORE" ]] && break
  sleep 1
done
[[ "${LAST_AFTER:-0}" -gt "$LAST_BEFORE" ]]
docker cp "$REDIS:/data/dump.rdb" "$SNAP/redis-dump.rdb"
tar --numeric-owner --acls --xattrs -czf "$SNAP/tempdesign-files.tar.gz" -C /home/ubuntu tempdesign
chmod 0600 "$SNAP/tempdesign-files.tar.gz" "$SNAP/redis-dump.rdb"
while IFS= read -r volume; do
  [[ -n "$volume" ]] || continue
  mount="$(docker volume inspect -f '{{.Mountpoint}}' "$volume")"
  [[ "$mount" == /var/lib/docker/volumes/*/_data && -d "$mount" ]]
  sudo tar --numeric-owner --acls --xattrs -C "$mount" -cpf "$SNAP/volumes/$volume.tar" .
  sudo chown ubuntu:ubuntu "$SNAP/volumes/$volume.tar"
  chmod 0600 "$SNAP/volumes/$volume.tar"
done < <(docker volume ls -q --filter label=com.docker.compose.project=tempdesign)
(cd "$SNAP" && find . -type f ! -name SHA256SUMS -print0 | sort -z | xargs -0 sha256sum > SHA256SUMS)
```

If Redis replies `NOAUTH`, stop and arrange a protected interactive `redis-cli --askpass` invocation from the operator's credential store; do not print or put the password in command arguments. Upload each file and `SHA256SUMS` by unique object name, read back and verify checksums. Keep the snapshot directory owner-only until upload is verified, then retain/remove it only according to the approved secure handling process.

Install the candidate scripts and timer with owner-only paths. Both systemd units include `/run/docker.sock` in `ReadWritePaths`; during rehearsal, start each unit and verify Docker socket access succeeds under `ProtectSystem=strict`, while confirming no other writable paths were introduced. `/etc/temply-prod/backup.env` contains only the release/env paths, Object Storage namespace and bucket name; it contains no passwords. Start with a manual backup rehearsal and verify journal status/object readback before enabling the daily timer:

```bash
install -d -o root -g root -m 0700 /etc/temply-prod
install -o root -g root -m 0750 infrastructure/ops/backup-temply-to-oci.sh /usr/local/sbin/backup-temply-to-oci.sh
install -o root -g root -m 0644 infrastructure/ops/temply-backup.service /etc/systemd/system/temply-backup.service
install -o root -g root -m 0644 infrastructure/ops/temply-backup.timer /etc/systemd/system/temply-backup.timer
install -o root -g root -m 0644 infrastructure/ops/sync-caddy-smtp-cert.sh /usr/local/sbin/sync-caddy-smtp-cert.sh
install -o root -g root -m 0644 infrastructure/ops/temply-smtp-cert-sync.service /etc/systemd/system/temply-smtp-cert-sync.service
install -o root -g root -m 0644 infrastructure/ops/temply-smtp-cert-sync.timer /etc/systemd/system/temply-smtp-cert-sync.timer
systemctl daemon-reload
```

Create the root-only backup env file without credentials:

```bash
cat > /etc/temply-prod/backup.env <<'EOF'
TEMPLY_RELEASE_DIR=/home/ubuntu/temply-prod/releases/temply-prod-2026-12-03-r2
TEMPLY_PROD_ENV_FILE=/home/ubuntu/temply-prod/shared/.env.production
TEMPLY_OBJECT_NAMESPACE=<approved namespace>
TEMPLY_OBJECT_BUCKET=<approved dedicated bucket>
EOF
chmod 0600 /etc/temply-prod/backup.env
```

Create `/etc/temply-prod/cert-sync.env` with the release/env paths, SMTP cert directory, Compose project `temply-prod`, overlay `infrastructure/compose.production.yaml`, hostname `mail.temply.top`, probe host `127.0.0.1`, and port `25`; mode `0600`. Before enabling either timer, run the service manually once. Confirm `systemctl status` and journal records show only backup prefix, cert fingerprint/expiry and pass/fail, no secrets. The certificate sync script must poll for a valid `220` SMTP greeting for up to 15 seconds before its STARTTLS probe. Rehearse immediate post-recreate startup and confirm the readiness poll prevents a false failure; also rehearse actual cert rotation and unchanged-cert no-restart behavior. Enable the SMTP timer after initial SMTP verification. Enable the backup timer after upload/readback and isolated restore pass. `temply-backup.timer` proposes 03:15 UTC; change only before approval if the operator selects another time. The cert timer checks every five minutes. Alert routing is a separate required monitor input; journal-only failures do not satisfy the same-day alert decision.

```bash
systemctl start temply-backup.service
systemctl status --no-pager temply-backup.service
journalctl -u temply-backup.service --since '15 minutes ago' --no-pager
systemctl enable --now temply-backup.timer
```

Temply backup rehearsal: with worker and retention paused so attachment bytes cannot be created/deleted during the file snapshot, take the custom PostgreSQL dump, archive the attachment volume, checksum both, upload, download to an isolated location, restore to an isolated DB/volume, and verify migration ledger, attachment hashes/references and readiness. Resume worker/retention and verify queue drains. For daily backups repeat the same coordinated sequence and keep SMTP queue acceptance enabled only if queue capture is verified; alert if a backup misses. Do not lock the retention rule.

**Evidence gate 3:** bucket is private, encryption/14-day rule verified, tempDesign source/volumes/Redis checksummed and retrievable, Temply restore rehearsal passed, and daily backup job/restore path documented. Stop for review if any piece fails. No DNS changes have occurred.

## Phase 4 — Go/no-go rehearsal

Before opening the window, reconfirm final privacy/terms are in the candidate web release (including that backups are gone within 15 days and the reserved operator contact), reserved operator addresses accept mail and the SSH/Docker reader displays pending reports, production domain is seeded with an audited bootstrap event, release digest matches approval, and current DNS is unchanged from the captured baseline. Confirm daily backup timer is enabled, alerts have an owner, disk remains below 80%, and the infrastructure-alert route has been verified. Ensure admin/push are off and no Android or store release is mixed into cutover.

Run every Phase 2 Compose render assertion again against the exact release. Run API/web health and queue checks only if the stack is already running; otherwise retain offline evidence. Review the exact DNS edits in the Porkbun UI without saving. A/MX/TXT/CAA records must match the approved values; no AAAA record is added. Confirm one operator is responsible for each stop/go decision.

**Evidence gate 4:** reviewer receives final DNS diff, exact command transcript with no secrets, no public admin/push, monitoring/backup evidence, and explicit start/stop times. No mutations before approval of the maintenance-window start.

## Phase 5 — Single maintenance window

The operator runs these blocks sequentially and stops at every gate. Use the captured exact tempDesign project and Compose file; do not guess them.

### 5.1 Final snapshots and DNS A/CAA/TXT

Take the final Temply backup and verify its checksum/readback. Repeat Redis RDB and tempDesign volume-inventory snapshot if it has changed since Phase 3. In Porkbun, set/create `A @`, `A www`, `A mail` to `80.225.243.169` TTL 600; set apex SPF `v=spf1 -all`, `_dmarc` `v=DMARC1; p=reject`, and apex CAA `0 issue "letsencrypt.org"` TTL 600. Preserve compatible existing records; stop on duplicate SPF, conflicting DMARC/CAA, unexpected AAAA, or conflicting MX. Do not create or change MX yet.

Replace `<authoritative-ns>` with a value from `dig NS temply.top`; first confirm authoritative A/TXT/CAA records were accepted:

```bash
for host in temply.top www.temply.top mail.temply.top; do
  dig @<authoritative-ns> +noall +answer "$host" A
done
dig @<authoritative-ns> +noall +answer temply.top CAA
dig @<authoritative-ns> +noall +answer temply.top TXT
dig @<authoritative-ns> +noall +answer _dmarc.temply.top TXT
```

Require authoritative A answers to contain only `80.225.243.169`, and exact SPF/DMARC/CAA values. Once authoritative records are correct, stop tempDesign and stage promptly; do not leave tempDesign serving the new hostname while recursive caches update. Public resolver propagation is checked after Temply is serving and before ACME. Allow a 30-minute ACME/DNS buffer in the approved window.

### 5.2 Release start, with tempDesign preserved

Record current container IDs and volume names. Immediately after authoritative A/TXT/CAA verification, stop tempDesign using its verified original file/project; use **stop**, never down:

```bash
docker compose --env-file /home/ubuntu/tempdesign/.env -p tempdesign \
  -f /home/ubuntu/tempdesign/docker-compose.yml stop
docker ps -a --filter label=com.docker.compose.project=tempdesign
docker volume ls
```

If the captured path/project differs, use the read-only Phase 1 evidence and substitute only after review. Verify all tempDesign containers remain `Exited` and every recorded volume still exists. Stop Temply stage services with `stop` only; preserve stage database/attachment volumes:

```bash
docker compose --env-file /home/ubuntu/temply-stage/.env.stage -p temply-stage \
  -f /home/ubuntu/temply-stage/infrastructure/compose.yaml \
  -f /home/ubuntu/temply-stage/infrastructure/compose.stage.yaml stop
```

Do not stop shared host Docker/Caddy outside the captured project.

Start only DB and wait healthy; run migrations once; create/check restricted migrator/runtime roles; apply `infrastructure/runtime-grants.sql` after migrations; verify runtime role cannot create/alter/drop, mutate migration ledger, or delete admin audit. Then start API, worker, retention and web:

```bash
compose up -d db
compose ps db
compose exec -T db psql -U temply_prod_bootstrap -d temply_prod -v ON_ERROR_STOP=1 \
  < /home/ubuntu/temply-prod/shared/production-roles.sql
compose run --rm migrate
compose exec -T db psql -U temply_prod_migrator -d temply_prod -v ON_ERROR_STOP=1 \
  -v runtime_role=temply_prod_runtime < infrastructure/runtime-grants.sql
python3 infrastructure/ops/create-domain-bootstrap-sql.py \
  temply-prod-2026-12-03-r2 /home/ubuntu/temply-prod/shared/activate-domain.sql
compose exec -T db psql -U temply_prod_migrator -d temply_prod -v ON_ERROR_STOP=1 \
  < /home/ubuntu/temply-prod/shared/activate-domain.sql
compose up -d api worker retention web
```

`production-roles.sql` is generated privately from the protected passwords, mode `0600`, and fed on stdin; keep it until Gate 5A passes, then unlink it and verify it is absent. Do not claim secure overwrite on SSD. The SQL sets database/schema ownership for the migrator, removes `PUBLIC` schema access, and creates the non-superuser runtime role. Do not put passwords in command-line `-v` arguments. After runtime grants, the domain bootstrap generator creates one-time SQL that inserts `temply.top` inactive, activates it and inserts an `admin_audit` row in a single transaction. Its actor hash is deterministic from the release ID and must be described as the release/bootstrap operator record in the change log, not misrepresented as a Google user's identity. The SQL refuses to continue if the domain already exists; confirm exactly one `domain.status_changed` audit record after it runs. Do not expose the admin console as a bootstrap shortcut.

Check web through loopback HTTP with the production Host header before any certificate exists; record status and Location without disabling TLS verification on an HTTPS request:

```bash
curl -sS -D - -o /dev/null -H 'Host: temply.top' http://127.0.0.1/
curl -sS -D - -o /dev/null -H 'Host: temply.top' http://127.0.0.1/inbox
```

At this gate, the expected pre-certificate HTTP behavior is Caddy's redirect to HTTPS; this confirms the Host route responds. Do not demand HTTPS 200 until Gate 5B. After all Gate 5A checks pass, securely unlink the one-time `/home/ubuntu/temply-prod/shared/production-roles.sql` file and verify it is absent; never unlink it before the gate.

**Gate 5A:** DB healthy, no DB host binding, migration exit 0/current ledger, restricted role checks pass, API healthy, worker/retention running, domain active with audit row, and loopback HTTP Host-header checks above return the expected redirect. Stop on any failure. Before MX, stop Temply and restart tempDesign using `start`; retain all volumes and restore DNS A/CAA/TXT baseline if necessary.

### 5.3 Caddy ACME and SMTP certificate sync

After Temply is serving, poll apex/www/mail A records on the authoritative server, Cloudflare `1.1.1.1`, and Google `8.8.8.8` every 60 seconds. Require all to return only `80.225.243.169` before expecting ACME issuance. If they have not converged, wait within the approved 30-minute buffer; do not attempt ACME early. Once converged, request HTTPS for apex and mail from an external client; Caddy's mail site returns 404 over HTTPS but must present a valid chain/SAN. Caddy's automatic HTTPS may retry issuance: review its logs and retry the HTTPS request at 60-second intervals. Do not edit CAA or repeatedly hammer ACME. If resolver answers are correct but certificates are unavailable at the cutoff, stop before MX and run pre-MX rollback.

```bash
for resolver in <authoritative-ns> 1.1.1.1 8.8.8.8; do
  for host in temply.top www.temply.top mail.temply.top; do
    dig @"$resolver" +noall +answer "$host" A
  done
done
```

The workspace includes `infrastructure/ops/sync-caddy-smtp-cert.sh` and its systemd unit/timer. Install the reviewed script as root-owned mode `0750`; the unit environment file contains only paths/project/hostname, not secrets:

```bash
install -d -o root -g root -m 0700 /etc/temply-prod
install -o root -g root -m 0750 infrastructure/ops/sync-caddy-smtp-cert.sh /usr/local/sbin/sync-caddy-smtp-cert.sh
install -o root -g root -m 0644 infrastructure/ops/temply-smtp-cert-sync.service /etc/systemd/system/temply-smtp-cert-sync.service
install -o root -g root -m 0644 infrastructure/ops/temply-smtp-cert-sync.timer /etc/systemd/system/temply-smtp-cert-sync.timer
```

Create `/etc/temply-prod/cert-sync.env` mode `0600` with `TEMPLY_RELEASE_DIR`, `TEMPLY_PROD_ENV_FILE`, `TEMPLY_SMTP_CERT_DIR=/home/ubuntu/temply-prod/shared/smtp-tls`, `TEMPLY_COMPOSE_PROJECT=temply-prod`, `TEMPLY_COMPOSE_OVERLAY=infrastructure/compose.production.yaml`, `TEMPLY_SMTP_HOSTNAME=mail.temply.top`, `TEMPLY_SMTP_PROBE_HOST=127.0.0.1`, and `TEMPLY_SMTP_PROBE_PORT=25`. It contains no secret values.

SMTP TLS mount preparation: create `/home/ubuntu/temply-prod/shared/smtp-tls` owned `root:1000`, mode `0710`; certificate mode `0644`, private key `root:1000` mode `0640`. Run the sync service once after Caddy has obtained the cert; it finds the unique Caddy-managed `mail.temply.top` cert/key below `/data/caddy/certificates/`, copies only those two files, checks hostname/expiry and key match, atomically installs them, then recreates SMTP and verifies local STARTTLS. It never mounts/copies Caddy's whole `/data` tree. Stop if zero/multiple cert candidates or any validation fails. Never print the key or include it in logs.

After initial successful sync and SMTP acceptance, run `systemctl daemon-reload`, manually run the sync service and verify TLS, then `systemctl enable --now temply-smtp-cert-sync.timer`. It polls every five minutes. On fingerprint change, it stages and validates only `mail.temply.top` cert/key, atomically installs the pair, then recreates SMTP; it records timestamp/fingerprint/status only and restores the previous pair if TLS verification fails. In Phase 2, rehearse in a disposable Caddy/SMTP Compose project bound only to loopback port 12526: issue an internal test cert, sync it, replace it with a second test leaf for the same hostname, run the sync again and verify the served fingerprint changes; run once more unchanged and verify no restart. Supply the test CA only through `TEMPLY_SMTP_CA_FILE`; never use a self-signed/staging cert in production. Verify timer service points only to the immutable production release and protected env path.

Start SMTP only after sync checks pass:

```bash
compose --profile smtp-edge up -d smtp
compose ps smtp
sudo ss -ltnp '( sport = :25 )'
openssl s_client -starttls smtp -connect mail.temply.top:25 \
  -servername mail.temply.top -verify_hostname mail.temply.top -brief </dev/null
```

Require only public TCP 25 for SMTP, expected hostname/certificate verification success, `220` greeting, STARTTLS, no restart loop and no relay. Test unauthorized relay refusal and an unknown recipient refusal from an external client. Test a valid synthetic recipient with a controlled message before MX; require `250 Message durably queued`, worker delivery and API visibility. Delete/revoke the test data afterward. No real personal email in this gate.

For the valid-recipient case, run this explicit sequence from the VPS after Gate 5A and certificate sync: create an owner-only temp directory and cookie jar; `POST https://temply.top/api/v1/sessions/guest` with `{"client":"web"}` and `Origin: https://temply.top`; fetch `/api/v1/domains`, select active `temply.top`, then `POST /api/v1/inboxes` with its `domainId` and `localPart: "cutovercheck"`; retain only the generated inbox ID/address in the private shell. Send one synthetic message with Python `smtplib.SMTP('mail.temply.top', 25)` using `ehlo()`, `starttls(context=ssl.create_default_context())`, a second `ehlo()`, `mail()`, `rcpt()`, and `data()`. Require response 250 containing `Message durably queued`. Poll `GET /api/v1/inboxes/<id>/messages` with the session cookie until the exact synthetic subject appears. Then `DELETE /api/v1/inboxes/<id>` and `DELETE /api/v1/session`, remove the cookie jar and temp directory, and assert the revoke requests succeeded. Do not log the session cookie, bearer credential, message body or any real address.

**Gate 5B:** external resolvers converge; apex/www/mail TLS valid; www returns HTTP 301 to apex; SMTP certificate SAN/chain matches, timer simulation passed, public 25 banner/STARTTLS works, relay and unknown recipient are rejected, valid synthetic mail is durably delivered, and all bindings match. Stop for review before MX.

### 5.4 Publish MX and prove external delivery

Only after Gate 5B review, publish MX `@ 10 mail.temply.top` TTL 600 in Porkbun. Verify authoritative and public MX/A answers. Then create a fresh disposable inbox via `https://temply.top/inbox`; send one synthetic message from Gmail and one from Outlook. Preserve message headers/IDs with addresses redacted. Verify SMTP acceptance, durable queue, worker completion, exactly one inbox-visible delivery for each, subject/body, and no private data in logs. Confirm SPF/DMARC/CAA still exact and no duplicate SPF or AAAA record.

**Gate 5C — cutover acceptance:** homepage/API health, public ports 80/443/25 only, mail TLS verified, relay refused, Gmail and Outlook both delivered end-to-end, backups complete, queue drains to zero, and tempDesign containers/files/volumes remain present and stopped. If either external sender fails, stop launch acceptance and follow the after-MX rollback policy; do not call Unit 24 staging proof of external delivery.

## Phase 6 — Seven-day observation

For seven full days after Gate 5C, keep tempDesign stopped and intact; keep admin and push disabled. Daily evidence record: queue depth and oldest age, SMTP 4xx/5xx counts, API/web health, CPU/RAM/disk, backup success/object checksum, and one controlled Gmail/Outlook check as scheduled. Queue query (outputs counts/age only):

```bash
compose exec -T db psql -X -A -t -F '|' -U temply_prod_runtime -d temply_prod -c \
  "SELECT count(*) FILTER (WHERE status='pending'),
          COALESCE(floor(extract(epoch FROM now()-min(received_at) FILTER (WHERE status='pending'))),0),
          count(*) FILTER (WHERE status='dead')
   FROM ingress_jobs;"
compose exec -T db psql -X -A -t -F '|' -U temply_prod_runtime -d temply_prod -c \
  "SELECT response_day, reply_code, result_class, response_count
     FROM smtp_response_daily
    WHERE response_day >= (now() AT TIME ZONE 'UTC')::date - 6
    ORDER BY response_day, reply_code;"
compose exec -T api node -e "fetch('http://127.0.0.1:3001/health/ready').then(async r=>{console.log('api_ready='+r.status);process.exit(r.ok?0:1)},()=>process.exit(1))"
curl -sS -o /dev/null -w 'web_root=%{http_code}\n' https://temply.top/
curl -sS -o /dev/null -w 'www_redirect=%{http_code} %{redirect_url}\n' https://www.temply.top/
docker stats --no-stream --format '{{.Name}} {{.CPUPerc}} {{.MemUsage}}'
df -h /
free -h
journalctl -u temply-backup.service --since '24 hours ago' --no-pager
```

The Phase 2 release adds SMTP wire-response aggregation (4xx/5xx only), persisted as daily totals by response code and result class; it never records envelope addresses or response text. The query above is the observation source. Same-day operator alert for sustained queue depth >50, disk >80%, any backup failure, or any data-loss signal. Preserve logs with secrets/message content redacted. If a critical alert occurs, pause retirement and use rollback rules below; record incident start, response, impact and resolution.

Android `.aab` GitHub Actions work is a separate post-launch track: `top.temply.app`, scheme `temply`, Expo-managed FCM; no Play publication without separate approval. Admin oauth2-proxy + assertion-minting sidecar is also post-launch and stays unpublished until verified on staging. No iOS build/signing/store work. Push remains disabled for the entire observation window.

## Rollback and stop actions

- **Before any DNS write:** no rollback needed; leave services unchanged.
- **After A/CAA/TXT but before MX:** `compose --profile smtp-edge stop` Temply services; revert only records changed in this window to the exact captured baseline; verify DNS; `docker compose --env-file /home/ubuntu/tempdesign/.env -p tempdesign -f /home/ubuntu/tempdesign/docker-compose.yml start`; confirm prior HTTP/API/SMTP health and volume inventory. Never remove either project's volumes.
- **After MX:** preserve Temply database, attachment files and queued mail. First attempt a forward fix. If SMTP must stop, SMTP returns temporary failure / connection unavailable so sender retries. Revert MX only with operator review of resolver caches and accepted-message state; do not send mail to tempDesign unless its support for `temply.top` and data path are separately proven. Keep a record of accepted Temply mail and never restore an older database over newer accepted mail without a reviewed reconciliation plan.
- **During observation:** leave tempDesign stopped; preserve all Temply data. Use a matching release/database/attachment restore in isolation before switching traffic. Web-only rollback to an older image is allowed only if migration/schema compatibility is proven.
- **Retirement:** never part of this runbook. After seven healthy days, present evidence and request separate approval. Until then tempDesign files and all named/anonymous volumes remain preserved.

## Evidence report template

Report one phase at a time: UTC/PKT start/end, release/checksum/image IDs and ARM64 proof; only redacted command outputs; exact listener bindings; subnet set; DNS answers by authoritative and public resolver; certificate hostname/expiry/fingerprint (never key); DB health/migration/grant result; health routes; queue counts; sender test IDs/outcomes; backup object names/checksums/restore result; tempDesign container and volume preservation; pass/fail and stop/rollback decision. Never include secret values, `.env` content, private keys, cookies, bearer tokens, full raw email, or unredacted recipient addresses.

## Runbook acceptance

- [x] Incorporates user-approved DNS, inbox, retention, backup, TLS, admin, push, Android, privacy and observation decisions.
- [x] Adds external TCP/25 + SMTP banner preflight and authoritative/public DNS propagation before ACME.
- [x] Adds tempDesign source/volume/Redis snapshot as a pre-window rollback layer.
- [x] Uses only the approved and Phase 1-cleared 172.23/24 gateway and 172.24/24 database subnet candidates; explicitly avoids stage smtp-edge 172.21/16 and push-egress 172.22/16.
- [x] Commands are gated; no live action has been performed.
- [x] Includes the operator's Phase 1 pass evidence and the Phase 3 OCI CLI installation/authentication prerequisite.
- [x] Includes the actual confirmed tempDesign Compose path `/home/ubuntu/tempdesign/docker-compose.yml`.
- [x] Includes privacy-safe SMTP wire-response daily aggregation, unit tests, and the required disposable PostgreSQL 18 integration.
- [x] Uses the release web image for Caddyfile validation and records local image IDs/platforms plus repository digests where present.
- [x] R2 reserves `abuse@temply.top` and `postmaster@temply.top`, blocks guest allocation, preserves SMTP 550 for unknown recipients, queues a durable content-free alert, and provides the pre-admin SSH/Docker reader.
- [x] R2 publishes the verbatim owner-approved `/privacy` and `/terms` text (policy date December 3, 2026) and adds both landing footer links without changing the V7 source artifact.
- [x] Operator mail is retained outside disposable inbox expiry and removed from live storage after 24 hours; database backups follow the existing 15-day disclosure.
- [ ] The same-day operator check schedule and infrastructure-alert route must be assigned and verified before cutover; reserved-mail alerts are local log/database events, not an external push notification.
- [ ] Requires Unit 27 plan plus final separate execution approval and evidence gates before any live work.
- [ ] Focused PostgreSQL 18 inbox/SMTP/operator-retention integration must pass on the disposable VPS database before accepting this candidate; local run was blocked by missing `initdb`.
