# Unit 24 — isolated VPS staging and migration plan

**Status: staging preparation approved; no deployment action authorized yet.** User approved the isolated stage inputs and candidate subnet after read-only preflight on 2026-12-02. No SSH, Docker, DNS, firewall, TLS, `.env`, or live service changes have been made.

## Prepared source archive

- Release ID: `temply-stage-2026-12-02-r1` (workspace has no Git commit to use as a release identifier).
- Archive: `.local/vps-release/temply-stage-2026-12-02-r1.tar.gz`.
- SHA-256: `546bac57e61bee37bc2a7306b7da726dac38a094966bc85daa22ffbd0c8d41be`.
- Checksum sidecar: `.local/vps-release/temply-stage-2026-12-02-r1.tar.gz.sha256`.
- Contents audit: 251 archive entries; includes the reviewed stage compose overlay and env template; excludes environment files, dependency/install directories, generated build outputs, local evidence/cache, Git metadata, signing materials, and credentials.
- VPS verification after transferring both files into `/home/ubuntu/temply-stage`:

```bash
cd /home/ubuntu/temply-stage
sha256sum -c temply-stage-2026-12-02-r1.tar.gz.sha256
```

Wait for the matching digest result before extracting. Do not create `.env.stage` or run Compose until the archive checksum is confirmed and the protected stage environment is separately prepared and reviewed.

## VPS extraction and protected stage environment

The user reported the archive checksum as `OK`. These commands extract only after rechecking it, refuse to overwrite an existing source checkout or `.env.stage`, then generate unique 256-bit hexadecimal credentials without printing them. Run as `ubuntu` from the staging directory. They do not start containers.

```bash
set -euo pipefail
cd /home/ubuntu/temply-stage
sha256sum -c temply-stage-2026-12-02-r1.tar.gz.sha256
if [[ -e package.json || -e infrastructure/compose.yaml || -e .env.stage ]]; then
  echo 'Expected an empty extraction directory; refusing to overwrite files.' >&2
  exit 1
fi
tar --no-same-owner --no-same-permissions -xzf temply-stage-2026-12-02-r1.tar.gz -C .
```

Generate `.env.stage` from the reviewed template. Python creates the file with mode `0600` and stops if any secret placeholder remains. The only output is the file path and permissions.

```bash
cd /home/ubuntu/temply-stage
python3 - <<'PY'
import os
import secrets
from pathlib import Path

template_path = Path('infrastructure/env.stage.example')
target_path = Path('.env.stage')
if target_path.exists():
    raise SystemExit('.env.stage already exists; refusing to overwrite it')
text = template_path.read_text(encoding='utf-8')
for placeholder in (
    'REPLACE_WITH_RANDOM_STAGE_OWNER_PASSWORD',
    'REPLACE_WITH_URL_ENCODED_RUNTIME_PASSWORD',
    'REPLACE_WITH_URL_ENCODED_MIGRATION_PASSWORD',
):
    if placeholder not in text:
        raise SystemExit(f'Missing expected placeholder: {placeholder}')
    text = text.replace(placeholder, secrets.token_hex(32), 1)
if 'REPLACE_WITH_' in text:
    raise SystemExit('Unexpected unresolved secret placeholder')
fd = os.open(target_path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
with os.fdopen(fd, 'w', encoding='utf-8') as env_file:
    env_file.write(text)
    env_file.flush()
    os.fsync(env_file.fileno())
os.chmod(target_path, 0o600)
print('Created .env.stage with unique credentials (values not displayed).')
PY
stat -c '%a %n' .env.stage
```

## Render-only assertions (no service start)

Run after extraction and env generation. These commands parse and render the Compose model; they do not create networks, containers, or volumes. They print no environment values. The two jq checks require exactly the expected HTTP and SMTP loopback bindings.

```bash
set -euo pipefail
cd /home/ubuntu/temply-stage
docker compose --env-file .env.stage -p temply-stage \
  --profile smtp-edge -f infrastructure/compose.yaml -f infrastructure/compose.stage.yaml config --quiet
docker compose --env-file .env.stage -p temply-stage \
  --profile smtp-edge -f infrastructure/compose.yaml -f infrastructure/compose.stage.yaml \
  config --format json | jq -e '
    [.services[].ports[]? | {ip: .host_ip, published: .published, target: .target, protocol: .protocol}]
    | sort_by(.published) == [
        {ip: "127.0.0.1", published: "12525", target: 2525, protocol: "tcp"},
        {ip: "127.0.0.1", published: "18080", target: 80, protocol: "tcp"}
      ]
  '
docker compose --env-file .env.stage -p temply-stage \
  --profile smtp-edge -f infrastructure/compose.yaml -f infrastructure/compose.stage.yaml \
  config --format json | jq -e '
    [.services[].ports[]? | select(.published == "18080" or .published == "12525") | .host_ip]
    | all(. == "127.0.0.1")
  '
```

Afterward, share only whether `config --quiet` succeeded and the two jq results. Do not paste `.env.stage` or full rendered JSON. Stop there for review; no `build`, `up`, `run`, `pull`, or `down` commands are part of this stage.

## Inventory facts

- Host `my-free-server`: Ubuntu 24.04, ARM64 (`aarch64`), Oracle Ampere A1, 2 OCPU / 12 GB RAM, Mumbai, public IP `80.225.243.169`.
- Docker CE 29.10.1 and Compose v5.8.0; images must run on `linux/arm64`.
- Existing Compose project `tempdesign`, source `/home/ubuntu/tempdesign/docker-compose.yml`.
- Existing Caddy owns public TCP 80/443 and UDP 443. Existing mailer owns public TCP 25. API and Redis have no published host ports. Do not try to start Temply on those ports while tempDesign is running.
- Reported mounts: Caddy config/data named volumes, Caddy web root and Caddyfile bind mounts, and Redis anonymous volume `fbe59ff4d9c90b18cba746f87c4f0eed20e1719749a8abbc58b19e6d63a66bee`. API and mailer report no mounts. Preserve the Redis volume by its full ID as well as both named Caddy volumes, the full tempDesign directory, and all containers for rollback.
- Docker networks present are only `bridge` (`172.17.0.0/16`), `tempdesign_default` (`172.18.0.0/16`), `host`, and `none`. Route/address check confirmed the VCN is `10.0.0.0/24`, Docker routes are `172.17.0.0/16` and `172.18.0.0/16`, and nothing overlaps candidate stage network `172.19.0.0/24`. The candidate is approved, with Caddy at `172.19.0.10`.
- Root filesystem has 32 GB free; memory has about 10 GB available and there is no swap. Check again immediately before building or starting staging.
- `temply.top` DNS is not pointed and remains paused. Mail domain in tempDesign is still reported as `example.com`.

## Migration sequence and gates

1. **Read-only preflight:** confirm Compose project state and exact names/IDs of tempDesign containers, volumes, networks and files; inspect Docker networks and disk. Save the output locally. Confirm `temply.top` records/TTL in Porkbun without editing them. Resolve the open retention/privacy decisions before using any real content. Use only synthetic test messages and attachments.
2. **Prepare stage inputs locally:** the user reviewed and approved `infrastructure/env.stage.example` and `infrastructure/compose.stage.yaml`. Copy the example to a protected `.env.stage`, create unique stage-only database credentials, and never reuse production credentials. The example uses short lifetimes strictly for synthetic staging data; these are not production privacy/retention decisions. Web origin is `http://127.0.0.1:18080`, Caddy listens on `:80`, and the fixed proxy IP is `172.19.0.10`. Do not enable admin or push profiles. Stage SMTP uses a self-signed test-only certificate and loopback-only port `127.0.0.1:12525`; never advertise its `.test` hostname in DNS.
3. **Transfer and verify source:** transfer a reviewed source archive that excludes `.env*`, `node_modules`, `.local`, build outputs, signing materials, and credentials. On the VPS inspect the archive listing and checksum before extracting into a new `/home/ubuntu/temply-stage` directory. Do not overwrite `/home/ubuntu/tempdesign`.
4. **Compose safety check:** use Compose 5.8's `!override` to replace the inherited public web and SMTP port lists. Run `docker compose ... config --quiet`, then inspect the rendered ports, networks, profiles, and volume names before starting anything. The only published stage ports may be `127.0.0.1:18080->80/tcp` and, if SMTP is enabled, `127.0.0.1:12525->2525/tcp`. There must be no published 25/80/443, UDP 443, database or API ports. Stage must have its own Compose project name, volumes, and non-overlapping subnet.
5. **Build and launch stage:** build on the ARM64 VPS (or explicitly target `linux/arm64` and verify image platform), start only stage database/migration/API/worker/retention/web and optionally the isolated SMTP profile. No public DNS or public firewall changes. Use loopback access via an SSH tunnel if testing from a laptop. Capture health, UI, API, SSE, SMTP STARTTLS, queue, expiry and deletion evidence using synthetic data. If any check fails, diagnose and fix staging only.
6. **Cutover review:** prepare a second concrete checklist after staging evidence is reviewed. It must include DNS record values/TTL, Caddy host and certificate coverage, SMTP hostname/certificate, MX target, delivery-domain enablement, backup/restore evidence, maintenance sequence, rollback commands and the exact temporary outage window. Review those actions together before execution.
7. **Approved cutover only:** preserve tempDesign files and all volumes. Take verified backup/checksums. Stop tempDesign without removing containers or volumes; start Temply with approved public ports; verify HTTPS and health; then update Porkbun A and MX records only after explicit cutover approval. The A record for `temply.top` points to `80.225.243.169`; the MX target/priority and any SMTP host/SAN must be confirmed in the cutover review. Test from an authorized external sender, verify durable receipt and user access, and monitor.
8. **Rollback:** if Temply fails, stop Temply without deleting its volumes, restore the previous DNS values if they were changed, restart the original tempDesign project using its original directory/configuration and unchanged volumes, then verify the old HTTP/API/mail health. Keep both deployments and data until recovery is proven. No `down -v`, `volume rm`, `system prune`, or deletion of tempDesign files during rollback.
9. **Retirement:** only after Temply has passed the agreed real-mail observation window and the user explicitly approves retirement, remove the old tempDesign containers/files/volumes in a separately reviewed operation.

## Read-only preflight commands

Run in Bash on the VPS. These commands do not change services or DNS. Capture the full output. Do not print `.env`, container environment, secrets, logs, or certificate contents.

```bash
set -eu
printf '%s\n' '=== all docker networks ==='
docker network ls
printf '%s\n' '=== network subnets ==='
for n in $(docker network ls --format '{{.Name}}'); do
  docker network inspect "$n" --format '{{.Name}} {{range .IPAM.Config}}{{.Subnet}} {{end}}'
done
printf '%s\n' '=== tempDesign compose project ==='
docker compose -p tempdesign -f /home/ubuntu/tempdesign/docker-compose.yml ps -a
printf '%s\n' '=== tempDesign volumes ==='
docker volume ls --filter label=com.docker.compose.project=tempdesign
printf '%s\n' '=== host IPv4 routes (confirm no 172.19.0.0/24 overlap) ==='
ip -4 route
printf '%s\n' '=== disk and memory now ==='
df -h /
free -h
printf '%s\n' '=== source directory metadata only ==='
sudo find /home/ubuntu/tempdesign -maxdepth 2 -printf '%y %p\n' | sort
```

The `find` command lists paths only. Do not paste any config file contents that may include secrets.

## Stage Compose override to review

The reviewed overlay is [infrastructure/compose.stage.yaml](../infrastructure/compose.stage.yaml). It sets each service platform to `linux/arm64`, replaces the inherited public web and SMTP port arrays, and uses the approved `172.19.0.0/24` subnet. Compose `!override` prevents the base 80/443/25 mappings from merging into the loopback-only stage mappings. The stage env template is [infrastructure/env.stage.example](../infrastructure/env.stage.example). It contains no real credentials and is not runnable until copied to a protected `.env.stage` and secret placeholders are replaced.

The SMTP port is only published when the `smtp-edge` profile is enabled. Its self-signed test certificate SAN must match `smtp.stage.temply.test`; no public MX is involved. Caddy host `:80` serves HTTP only and must be used with loopback binding. Stage `TEMPLY_WEB_ORIGIN` matches `http://127.0.0.1:18080`. Keep admin and push profiles disabled.

## Rendered-model acceptance commands

After the source archive is present in `/home/ubuntu/temply-stage` and a protected `.env.stage` has been created, run these from that directory. Review output locally; `config --environment` and ordinary `config` can expose secrets, so only use `--quiet` here.

```bash
cd /home/ubuntu/temply-stage
docker compose --env-file .env.stage -p temply-stage \
  --profile smtp-edge -f infrastructure/compose.yaml -f infrastructure/compose.stage.yaml config --quiet
docker compose --env-file .env.stage -p temply-stage \
  --profile smtp-edge -f infrastructure/compose.yaml -f infrastructure/compose.stage.yaml \
  config --format json | jq -e '
    [.services[].ports[]? | {ip: .host_ip, published: .published, target: .target, protocol: .protocol}]
    | sort_by(.published) == [
        {ip: "127.0.0.1", published: "12525", target: 2525, protocol: "tcp"},
        {ip: "127.0.0.1", published: "18080", target: 80, protocol: "tcp"}
      ]
  '
docker compose --env-file .env.stage -p temply-stage \
  --profile smtp-edge -f infrastructure/compose.yaml -f infrastructure/compose.stage.yaml \
  config --format json | jq -e '
    [.services[].ports[]? | select(.published == "18080" or .published == "12525") | .host_ip]
    | all(. == "127.0.0.1")
  '
```

These assertions are a minimum; manually inspect the complete rendered JSON locally for project volumes, fixed proxy IP/subnet, no other published ports, no admin/push enablement, and correct stage origin/host. Do not share rendered config if it contains passwords.

**Superseded draft:** Do not run the command sketch below; it used a disposable migration container and interactive password entry. Review the stepwise build/start sequence in [unit-24-stage-execution.md](unit-24-stage-execution.md) instead.

```bash
docker compose --env-file .env.stage -p temply-stage \
  -f infrastructure/compose.yaml -f infrastructure/compose.stage.yaml \
  --profile smtp-edge build --pull
docker compose --env-file .env.stage -p temply-stage \
  -f infrastructure/compose.yaml -f infrastructure/compose.stage.yaml \
  up -d db
docker compose --env-file .env.stage -p temply-stage \
  -f infrastructure/compose.yaml -f infrastructure/compose.stage.yaml \
  exec db psql -U temply_stage_owner -d temply_stage
```

In the interactive `psql` prompt, create the separate migration and runtime users; `\password` prompts without echoing the secret. Use the same passwords in the corresponding `.env.stage` database URLs, URL-encoding them (or use generated hexadecimal secrets, which need no URL escaping). Do not share the password values.

```sql
CREATE ROLE temply_stage_migrator LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE;
\password temply_stage_migrator
ALTER DATABASE temply_stage OWNER TO temply_stage_migrator;
CREATE ROLE temply_stage_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE;
\password temply_stage_runtime
REVOKE ALL ON DATABASE temply_stage FROM PUBLIC;
GRANT CONNECT ON DATABASE temply_stage TO temply_stage_migrator, temply_stage_runtime;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA public TO pg_database_owner;
\q
```

Then apply migrations and runtime grants:

```bash
docker compose --env-file .env.stage -p temply-stage \
  -f infrastructure/compose.yaml -f infrastructure/compose.stage.yaml \
  run --rm migrate
docker compose --env-file .env.stage -p temply-stage \
  -f infrastructure/compose.yaml -f infrastructure/compose.stage.yaml \
  cp infrastructure/runtime-grants.sql db:/tmp/runtime-grants.sql
docker compose --env-file .env.stage -p temply-stage \
  -f infrastructure/compose.yaml -f infrastructure/compose.stage.yaml \
  exec -T db psql -U temply_stage_migrator -d temply_stage \
  -v runtime_role=temply_stage_runtime -f /tmp/runtime-grants.sql
docker compose --env-file .env.stage -p temply-stage \
  -f infrastructure/compose.yaml -f infrastructure/compose.stage.yaml \
  up -d api worker retention web
```

Enable `--profile smtp-edge` only after the test certificate and environment are ready; build does not start the SMTP service. Before bringing the stage SMTP listener up, inspect the rendered 12525-only binding, then run `up -d smtp`. Test via `https://` is not expected for this HTTP-only local stage; use an SSH tunnel for remote browser access. The final mail acceptance still requires an approved public cutover and real external sender.

## Stop / rollback / cleanup commands (do not run now)

Stage-only stop, retaining all stage data:

```bash
docker compose --env-file .env.stage -p temply-stage \
  -f infrastructure/compose.yaml -f infrastructure/compose.stage.yaml stop
```

The live rollback commands are intentionally not supplied as executable commands yet: the inventory does not contain the original Caddy routing behavior, DNS record values/TTLs, tempDesign environment values, or confirmed test and backup acceptance. Those must be captured and reviewed before a production cutover. Do not substitute `docker compose down`, and never add `-v`.

## Evidence required before cutover review

- Source archive checksum and exact Temply release identifier; ARM64 image inspection.
- Successful Compose render assertions and proof no stage listener is public.
- Stage UI/direct-route, API health, cookie/origin, SSE, SMTP TLS, durable queued delivery, worker processing, attachment and retention/delete checks with synthetic data.
- Current tempDesign backup/restore evidence and exact rollback inputs; preserve original project directory and every volume.
- Resolved retention/privacy settings for production, domain-delivery bootstrap procedure, exact Caddy hostname/certificate design including SMTP SAN, DNS values and TTLs.
- Explicit user approval for the cutover window and each live change. This document alone is not that approval.
