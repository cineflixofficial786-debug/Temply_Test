# Deployment and operations
Oracle VPS (confirmed 2026-12-02): Ubuntu 24.04 LTS, `aarch64` / Ampere A1, VM.Standard.A1.Flex, 2 OCPU and 12 GB RAM, Mumbai (`ap-mumbai-1`), `80.225.243.169`. User reports Docker CE 29.10.1 and Compose v5.8.0. Existing live `tempDesign` stack uses Caddy on host 80/443, Fastify API on 3000, SMTP on host 25 forwarding to 2525, and Redis 7. Do not deploy x86_64 images. Temply’s base Compose currently binds Caddy to 80/443 and its optional SMTP profile to host 25, so it cannot be started alongside those existing listeners without a reviewed isolated override or an approved integration/migration. User will run reviewed commands; no SSH private key will be provided. No server, port, DNS, MX, TLS or `.env` changes are authorized yet. Stage any future test under an isolated project and private loopback ports, retaining the current volumes and containers.

### Read-only inventory to run on the VPS

Run the following in Bash via the user's authorized Oracle Cloud Shell session. It reads Docker metadata and host status only. It does not print container environment variables, mount file contents, certificates, or application logs. Return the complete output for review before any Compose project is prepared.

```bash
set -eu
printf '%s\n' '=== host ==='
uname -a
. /etc/os-release
printf 'OS=%s %s\n' "$ID" "$VERSION_ID"
printf 'arch='; dpkg --print-architecture
printf '%s\n' '=== docker ==='
docker version --format 'server={{.Server.Version}} os={{.Server.Os}} arch={{.Server.Arch}}'
docker compose version
printf '%s\n' '=== containers ==='
docker ps --no-trunc --format 'name={{.Names}} image={{.Image}} ports={{.Ports}} status={{.Status}}'
printf '%s\n' '=== compose ownership ==='
docker ps -q | xargs -r docker inspect --format '{{.Name}} project={{index .Config.Labels "com.docker.compose.project"}} service={{index .Config.Labels "com.docker.compose.service"}} config={{index .Config.Labels "com.docker.compose.project.config_files"}} working_dir={{index .Config.Labels "com.docker.compose.project.working_dir"}}'
printf '%s\n' '=== networks and mounts (metadata only) ==='
docker ps -q | xargs -r docker inspect --format '{{.Name}} networks={{json .NetworkSettings.Networks}} mounts={{range .Mounts}}{{.Type}}:{{.Name}}{{.Source}}->{{.Destination}};{{end}}'
printf '%s\n' '=== host listeners ==='
sudo ss -ltnp '( sport = :22 or sport = :25 or sport = :80 or sport = :443 or sport = :2525 or sport = :3000 )'
printf '%s\n' '=== disk and memory ==='
docker info --format 'docker_root={{.DockerRootDir}}'
df -h /
free -h
```

Before pasting output, redact public identifiers if desired. Do not run `docker compose down`, `docker system prune`, `docker rm`, `docker volume rm`, configuration edits, or DNS commands during this inventory.

## Environments
Local isolated database and SMTP fixtures; separate staging and production config/volumes/credentials. `.env.example` names only. CI frozen lockfile, lint/types/unit/integration/build, Playwright, Expo checks, dependency/secret scan. No automatic production deploy until authorized. Versioned migrations, backup before risky changes, rollback documented; never destructive reset.

## Operations
Monitor queue depth/failures, processing latency, disk/CPU/RAM, DB connections, delivery errors, active inbox counts and abuse limits. Test controlled local/staging load (not unrelated/public systems); record workload assumptions and measured capacity, no arbitrary capacity promises. Set alerts/thresholds from baseline. Encrypted appropriate off-server backups, bounded retention aligned with disposable data, restore test in isolation. Document incident response and recovery. Real DNS/MX, external delivery, SSL, push credentials and physical-device/store verification remain separate gates. Approval request specifies exact action, cost, risk and rollback.

## Expo web hosting
Prefer `npx expo export --platform web` with Expo Router static output for public SEO and browser-side authorized inbox fetches. Serve generated output through Caddy/Nginx; verify actual generated route paths, direct navigation, refresh, assets, MIME types and 404 behavior. Do not blindly use SPA fallback for static output. If server output is justified, verify installed SDK support and deploy its documented runtime rather than treating it as static files. Route `/api/v1` to shared API on the same origin where practical, disable private response caching, preserve SSE streaming and timeout settings, and avoid leaking session data into static HTML. Build off VPS if necessary. Native release builds are separate from web deployment; no app store or paid EAS actions without approval.

## Unit 23 deployment configuration

`infrastructure/compose.yaml` defines a private PostgreSQL network, a one-shot migrator, the API, mail processing and expiry workers, and the public web proxy. Inbound SMTP, the admin listener, and Expo push dispatch are separate opt-in profiles. The API trusts only the configured Caddy peer for forwarded client addresses. Caddy serves static routes, forwards `/api/v1/*` with streaming enabled, and denies `/api/admin` on the public host. The read-only Node containers run as the image's `node` user. The API mounts the attachment volume read-only. Steady-state CPU and memory limits across all profiles total 1.90 CPUs and about 2.8 GiB, excluding the one-shot migrator, image builds, host services, and actual workload variation. These caps are provisional and require staging measurements.

### Bootstrap and smoke check

1. Use a disposable Compose project for local testing. Make an encrypted, access-controlled environment file for staging. Choose a unique project name, subnet, origin, web hostname, and fixed proxy IP within that subnet. Supply approved expiry, session, extension, address-hold and orphan-grace values. Validate without printing credentials with `docker compose --env-file <file> -p <project> -f infrastructure/compose.yaml config --quiet`.
2. Build release images off-host for the verified VPS architecture. Record the exact image digests and the release's migration checksums. Review mounted volume ownership and available disk before starting services.
3. Start `db` alone. As the database bootstrap administrator, create a dedicated migration login and an independent runtime login with SCRAM secrets, `NOSUPERUSER`, `NOCREATEDB`, and `NOCREATEROLE`. Grant only the migration login ownership of the application database/schema. Restrict database and schema access for `PUBLIC`. Set `MIGRATION_DATABASE_URL` and `DATABASE_URL` using the respective logins and the private `db` host.
4. Run the `migrate` service. After it exits successfully, apply `infrastructure/runtime-grants.sql` with `psql -v runtime_role=<role> -f <file>` using the migration login. Repeat after subsequent migrations. PostgreSQL bootstrap credentials stay with the database operator. Check the runtime credential can read the ledger and is denied schema changes, ledger updates, and audit deletion.
5. Start `api`, `worker`, `retention` and `web`. Verify the database and API health, direct `/` and `/inbox` navigation, real static asset content types, 404, utility noindex/no-store, cross-session denial, and same-origin SSE streaming. Check that API and database ports are private. Apply host firewall restrictions for the approved interfaces and ports. Enable edge profiles individually only when their credentials, security tests and approvals are ready.

For `smtp-edge`, provide a readable full chain and key as `cert.pem` and `key.pem` in `TEMPLY_SMTP_TLS_DIRECTORY`. Use an owned `TEMPLY_SMTP_HOST` matching the certificate. Limit filesystem access to the intended service user and administrators, rotate the certificate on an approved schedule, and restart the listener after rotation. Hold public MX changes until authorized external SMTP and load tests pass. For `push`, provide credentials and explicitly set `TEMPLY_PUSH_ENABLED=true`. Push devices and credential use require approval before the profile starts.

### Administrator boundary

Publish the admin only through an approved identity-aware gateway. The optional Compose profile binds host loopback port 3002. The gateway must strip all client-provided `Authorization` headers and inject its own signed bearer after authentication and MFA. Set the canonical `TEMPLY_ADMIN_ORIGIN`, dedicated issuer, audience and HTTPS JWKS URL together. Assertions require `sub`, `iat`, `exp`, `amr` containing `mfa`, and a `temply_roles` array containing `temply:viewer` or `temply:operator`. The API accepts RS256/ES256 assertions with a maximum 15-minute lifetime. Viewer reads aggregate queue/domain status and audit history. Operator also changes a domain's delivery state. Domain changes require same origin and include an audit record in the same transaction. Test the gateway's spoofed-header rejection, revoked identity, revoked MFA, and operator separation before enabling its public hostname.

### Backup, restore and rollback

- Set backup retention from the approved privacy policy before copying any real content. For a consistent initial backup, drain ingress and put HTTP mutations and all writers into maintenance, including worker and retention. Dump PostgreSQL in custom format with `pg_dump --no-owner --no-acl`. Archive the private attachment volume from the same interval. Encrypt both artifacts before sending them to approved off-host storage and record checksums. Resume the stack and monitor queue recovery.
- Restore first into a separate database and attachment volume using `pg_restore --exit-on-error --no-owner --no-acl`. Recreate role grants, compare schema checksums, verify attachment hashes and references, and run retention before exposing restored data. Keep ingress and push disabled throughout the rehearsal. Record recovery time and data loss window. `npm run test:restore` exercises the database dump, separate restore, attachment checksum, and restricted roles with disposable data.
- For a failed release with unchanged schema, restart the prior pin and check readiness, mail queue and SSE. If a migration ran, keep writers stopped. The API requires the exact ledger for its image; an older API may fail readiness against a newer schema. Use an approved forward fix or the verified matching database and attachment restore, then recheck access, expiry and fresh mail. Retain the failed volumes for authorized diagnosis. Avoid removing volumes, modifying migration checksums, or routing production traffic to the restored copy until checks pass.

References [Compose configuration validation](https://docs.docker.com/reference/cli/docker/compose/config/) · [Caddy reverse proxy](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy) · [PostgreSQL dump](https://www.postgresql.org/docs/18/app-pgdump.html) · [PostgreSQL restore](https://www.postgresql.org/docs/18/app-pgrestore.html)

### Unit 24 authorized staging acceptance

Use an isolated project, approved disposable receiving subdomain, synthetic attachments and a designated external sender. First confirm the VPS OS, architecture, disk, port ownership, public IP and existing workloads with read-only access. Approve each required NSG/firewall rule, certificate issuance, domain change and external test before execution. Confirm inbound TCP 25 and a correctly named STARTTLS certificate from the authorized external network before adding the test MX. Record the original DNS records and TTLs for rollback.

Add the approved receiving domain to the staging `domains` table with delivery disabled during bootstrap. Record that operation and use the authenticated admin control to enable delivery when the routing check passes. SMTP host and receiving domain can differ. After MX resolves, allocate a test inbox via HTTPS. Send a multipart synthetic message from the approved external sender. Confirm accepted envelope, one durable job and one inbox event, then open it on web and installed mobile. Verify attachment bytes, OTP behavior, same-session visibility, retry deduplication, relay refusal, cross-session denial, deletion and expiry. Capture redacted timestamps and queue latency. Verify remote logs omit mail content. Confirm backups, resource limits and alerts under authorized synthetic load. Remove or revert the test MX and stop the edge if routing, privacy or capacity checks fail. No records or ports are changed by the repository tests.
