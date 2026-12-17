# Unit 27 — Production Cutover Plan

**Status: PLAN APPROVED — execution still requires separate final approval.** This is a planning record only: no DNS records, VPS services, firewall rules, production data, paid services, or mobile releases have been changed. Unit 24's isolated synthetic staging path is verified; the operator runbook is Unit 28.

## Goal

Move the receive-only Temply service to `temply.top` on the existing Oracle ARM64 VPS during one reviewed maintenance window. Verify the website and real inbound mail from Gmail and Outlook, then observe for seven days. Keep the existing tempDesign containers, files, and volumes available for rollback. Do not retire them without a later, separate approval.

## Scope and user decisions captured

- Domain and DNS at cutover: `A` records for `temply.top`, `www.temply.top`, and `mail.temply.top` to `80.225.243.169`, TTL 600; MX priority 10 to `mail.temply.top`; apex SPF TXT `v=spf1 -all`; `_dmarc.temply.top` TXT `v=DMARC1; p=reject` with no `rua`; CAA `0 issue "letsencrypt.org"`; no DKIM. `www` redirects to the apex with HTTP 301.
- Inbox lifetime: 3600-second initial TTL, 86400-second maximum lifetime, 86400-second session TTL, and 600-second extension increment.
- Retention/quotas: carry forward the verified Unit 05/06/09 behavior and caps, with the production TTL/max-lifetime compatibility decision below made explicit before release.
- Backups: daily custom-format PostgreSQL dump plus attachment snapshot in a private Oracle Object Storage bucket, OCI-managed encryption and 14-day retention; daily RPO accepted. Privacy text must disclose that 14-day window.
- Admin: post-launch work. Google OIDC through oauth2-proxy, user's Google account as sole operator with 2-Step Verification; a sidecar must mint the short-lived RS256 `amr=mfa`, `temply_roles=operator` assertion required by the API. Keep admin disabled and unpublished until that path passes staging verification.
- Push: Expo-managed Android delivery backed by FCM is accepted; no direct-FCM rewrite. Push stays disabled through cutover and seven-day observation.
- Android release: after web/mail launch, build an `.aab` via GitHub Actions with application ID `top.temply.app` and scheme `temply`. No iOS build/signing/store work; Play publication is separate.
- Privacy/terms: final user-approved text, with global GDPR/CCPA-style rights language and neutral governing-law wording, must be supplied, implemented and reviewed before public launch. Contact/abuse address is `abuse@temply.top`, forwarded to the user's monitored mailbox.
- Cutover: one maintenance window; stop tempDesign while preserving its containers/files/volumes; start Temply on public 80/443/25; Caddy obtains public HTTPS certificates; test incoming mail from Gmail and Outlook; observe for seven days; retire tempDesign only after the observation and separate approval.

## Codebase and policy conflicts to resolve before cutover

1. **SMTP certificate coverage:** Caddy must issue a trusted HTTP-01 certificate covering `mail.temply.top`. A reviewed sync step must copy only that certificate and key into the SMTP mount, validate them, and restart SMTP on renewal. Rehearse sync/renewal before cutover. Do not mount Caddy's whole private storage into SMTP.
2. **Inbox extension cap:** accepted production values are session 86400 seconds, initial TTL 3600, max lifetime 86400, and 600-second extension. Unit 05's old 180-second max fixture cannot be copied. Add and pass a focused API integration assertion for the exact 600-second increment and the 24-hour cap. Preserve the one-active-inbox-per-session rule, 8 allocations per session per minute, and listing cap of 10.
3. **Retention windows:** the Unit 09 integration fixture used a one-hour address hold and one-hour orphan-file grace. This plan carries those forward as the requested production values (`3600` seconds each). Backup retention is separate and still needs a duration aligned with the approved privacy text.
4. **SMTP and queue limits:** preserve the current tested limits unless a separately measured change is approved: 1 MiB raw message, five envelope recipients, 12 concurrent SMTP connections, pending queue of 100 jobs/32 MiB, 200 unique deliveries per inbox lifetime, and at most eight supported attachments/768 KiB total attachment bytes. These are code limits, not a tested VPS capacity guarantee. Establish alarms and observe actual queue/disk/resource use on the two-OCPU host.
5. **SPF/DMARC:** decision resolved to strict receive-only SPF `v=spf1 -all` and DMARC `p=reject` without `rua`. SPF authorizes sending MTAs; DMARC applies to mail claiming `temply.top` as its author domain, not incoming Gmail/Outlook mail addressed to Temply. See [RFC 7208](https://www.rfc-editor.org/rfc/rfc7208.html) and [RFC 9989](https://www.rfc-editor.org/rfc/rfc9989.html).
6. **PTR/rDNS:** a PTR is not a prerequisite for this receive-only service to accept inbound SMTP. Google documents PTR plus matching forward DNS for *sending* SMTP servers. If Temply later sends mail (including reports or transactional mail), request Oracle rDNS and align the PTR hostname with its A record. OCI says PTR for Oracle-owned public IPs is requested through a service request after the forward A record resolves. No PTR request is included in this cutover. [Google sender guidelines](https://support.google.com/mail/answer/81126?hl=en-en) · [OCI reverse DNS](https://docs.oracle.com/en-us/iaas/Content/Network/Concepts/reverse_dns.htm).
7. **Admin integration:** the code does not implement Google sign-in. It verifies short-lived RS256/ES256 bearer assertions from an identity-aware gateway, requiring the configured issuer/audience/JWKS, `amr` containing `mfa`, and `temply_roles`. Google OIDC must be upstream of a gateway that enforces MFA, maps only the user's stable subject to `temply:operator`, strips client-supplied `Authorization`, and emits those assertions. Until that gateway passes staging verification, keep the admin profile disabled and its hostname/route unpublished.
8. **Push provider:** code currently calls the Expo Push Service endpoint and requires an Expo access token. This can be Android-only while Expo uses configured FCM credentials, but it is not direct Firebase Cloud Messaging. The plan assumes Android-only through the existing Expo provider; if “FCM only” means direct FCM HTTP v1, provider code and tests must change before enabling push. Push remains disabled during web/mail cutover either way.
9. **Android CI and package ID:** no `.github` workflow exists yet. `apps/mobile/app.config.ts` supports `TEMPLY_ANDROID_PACKAGE` and `TEMPLY_NATIVE_SCHEME`; production defaults are not the requested package/scheme. A reviewed workflow must set `TEMPLY_ANDROID_PACKAGE=top.temply.app`, choose a stable production scheme (proposed `temply`), use the production HTTPS API origin, and sign an Android artifact from protected GitHub secrets. Build and verify an `.aab`; do not publish it to Google Play without separate approval. The current `apps/mobile/eas.json` is not a GitHub Actions workflow.
10. **Database subnet:** base Compose pins the gateway subnet but leaves the internal database subnet to Docker auto-allocation. Unit 24 demonstrated that this can overlap. Production needs a reviewed production overlay/config that pins database and gateway networks to two separately checked, nonoverlapping subnets. Do not copy staging CIDRs without read-only route/network preflight.
11. **Production environment:** only a staging example exists. Create a reviewed production template/config; never copy `.env.stage` or enable the stage-only HTTP loopback flag in production.
12. **Unit 24 evidence scope:** the completed Unit 24 verifies synthetic SMTP→queue→worker→inbox delivery on `.test`; it did not test external MX. Gmail and Outlook will be the first genuine external-sender acceptance in this production cutover.

## Remaining execution inputs

- Read-only DNS baseline and cached TTLs, including existing AAAA/MX/TXT/CAA.
- Final approved policy/terms text and verified forwarding for `abuse@temply.top`.
- Object Storage namespace, compartment, bucket name and approved least-privilege instance-principal IAM policy.
- Phase 1 route/network clearance, external port-25 banner evidence, release/image checksums, and passed 600-second extension test.
- Successful SMTP certificate sync/renewal rehearsal and operator timing/alert notification path.
- These inputs belong in the runbook evidence package. Any production execution still requires separate final approval.

## Production release and environment checklist

### Release identity and artifacts

- [ ] Freeze a release identifier and source checksum; record migrations and image digests.
- [ ] Build all server images for `linux/arm64`; record IDs, RepoDigests, scan results, and exact Compose files.
- [ ] Use a distinct `temply-prod` Compose project, networks, database, and volumes. Never point production at stage data or reuse stage credentials.
- [ ] Verify no stale stage listeners on 18080/12525 and no stage services consuming production capacity; stop stage services at cutover while preserving their volumes.
- [ ] Validate the production Caddyfile for apex and `www`; verify Caddy ACME/HTTP-01 reachability on 80 and the web certificate SANs.
- [ ] Validate the independent SMTP certificate/key for `mail.temply.top`, readable only by the intended service/admin group, and document renewal and restart handling.

### Protected production environment

- [ ] Create a new `.env.production` with mode 0600, owner access restricted, and no values printed or committed. Generate unique production secrets; do not reuse stage secrets.
- [ ] Use a bootstrap DB administrator only for role creation. Use separate migration-owner and restricted runtime URLs; verify runtime role lacks superuser/createdb/createrole and is denied DDL/audit deletion.
- [ ] Set `TEMPLY_WEB_ORIGIN=https://temply.top`; configure the Caddy site for `temply.top` and `www.temply.top`; set SMTP hostname `mail.temply.top`.
- [ ] Set inbox default 3600 seconds, session TTL 86400, maximum lifetime 86400, and extension increment 600 seconds; verify the focused API integration test.
- [ ] Set address-hold and orphan-grace to 3600 seconds each; retain the Unit 06 SMTP/queue/message/attachment caps above.
- [ ] Set production `TEMPLY_PROXY_IP`, pinned production `TEMPLY_GATEWAY_SUBNET`, and a separately pinned internal database subnet after route/network checks.
- [ ] Enable SMTP edge only at cutover with the verified `mail.temply.top` certificate path. Set no public SMTP authentication or relay behavior; test unknown recipients and relay refusal.
- [ ] Keep `TEMPLY_STAGE_ALLOW_HTTP_LOOPBACK_ORIGIN` absent/false. Keep admin and push profiles disabled for initial web/mail cutover; no FCM/Expo token in the production env until push is separately approved.
- [ ] Keep `TEMPLY_ADMIN_*` unset until gateway verification; then populate issuer, audience, HTTPS JWKS URL, and origin together through a protected change.
- [ ] Verify `docker compose ... config --quiet` and rendered-model assertions without outputting the rendered environment: only web 80/443 TCP+UDP and SMTP 25 are public; DB/API/worker/retention have no host ports; admin is off or loopback-only after its separate gateway gate; no stage ports are present.
- [ ] Confirm OS/OCI rules expose only the approved SSH management path and required HTTP/HTTPS/SMTP; PostgreSQL, API 3001, admin 3002, SMTP 2525, and staging ports are not public.

### DNS record proposal (not applied)

| Type | Name | Value | TTL | Gate |
|---|---|---|---:|---|
| A | `@` | `80.225.243.169` | 600 | Publish during approved window after record snapshot |
| A | `www` | `80.225.243.169` | 600 | Caddy redirects 301 to apex |
| A | `mail` | `80.225.243.169` | 600 | Must resolve authoritatively and publicly before ACME/MX |
| MX | `@` | Priority 10, `mail.temply.top.` | 600 | Publish only after SMTP readiness and TLS checks |
| TXT | `@` | `v=spf1 -all` | 600 | Ensure exactly one SPF record at apex |
| TXT | `_dmarc` | `v=DMARC1; p=reject` | 600 | No rua; confirm no conflicting existing record |
| CAA | `@` | `0 issue "letsencrypt.org"` | 600 | Preserve compatible entries; stop if existing CAA conflicts |

Do not add an AAAA record unless IPv6 routing, firewall, and listening sockets are configured and tested. Snapshot existing A/AAAA/MX/TXT/CAA and TTLs first. If DMARC aggregate reports are desired, decide and provision a monitored report destination; none is specified in the user record yet.

## Phases, evidence gates, and rollback

| Phase | Work and evidence gate | Stop conditions | Rollback path |
|---|---|---|---|
| 0. Plan approval | User approved this plan/amendments; prepare and review Unit 28 exact runbook. Obtain separate final execution approval with the precise window and evidence inputs. No live actions. | Missing legal text/forwarding proof, Object Storage identity/bucket, SMTP sync rehearsal, alert path, Phase 1 evidence, or separate execution approval. | No change has occurred. Revise plan/runbook only. |
| 1. Read-only preflight | Capture Docker projects/containers/images/networks/ports/volumes; confirm ARM64, disk/RAM, firewall/NSG and port 25; from an external host connect to `80.225.243.169:25` and capture the current 220 banner; inspect current DNS records/TTLs and clear `172.23.0.0/24` gateway + `172.24.0.0/24` database candidates. Save redacted evidence and rollback record. | Unknown port owner, missing volume inventory, subnet overlap, insufficient disk, failed external TCP/banner check, or port 25 not reachable/allowed. | No change. Keep current stacks/DNS. |
| 2. Release/config readiness | Build and record ARM64 production artifacts; prepare protected env, production network override, Caddy config, SMTP mail certificate and Compose render. Confirm admin/push off. Verify API/web build and no stage-mode config. | Config assertion, signature/image scan, migration checksum, TLS coverage, secret scan, or route test fails. | Discard/revise local artifact; no production stack/DNS change. |
| 3. Backup/restore readiness | Provision private Object Storage bucket with OCI-managed encryption and 14-day retention rule; test daily `pg_dump -Fc --no-owner --no-acl` plus attachment snapshot and isolated restore. Snapshot tempDesign files, volume inventory/data and Redis RDB before the window. Record RPO/RTO. | Restore mismatch, backup upload/readback failure, missing attachment bytes, retention/privacy mismatch, or tempDesign snapshot incomplete. | Keep current production cutover blocked. Preserve existing stack; no DNS/traffic changes. |
| 4. Go/no-go rehearsal | Review exact commands, DNS snapshots, order, certificate renewal, live monitors, rollback owner, and user approvals. Confirm privacy/terms are live in the candidate release. Test DNS record rendering and all binding assertions without applying changes. | Any public port exposure beyond 80/443/25, admin/push accidentally enabled, missing privacy pages, or no rollback owner. | No change. Keep tempDesign running. |
| 5. One-window cutover | Take final backup. Apply A/CAA/TXT records (TTL 600); wait for authoritative and public resolver A answers before ACME. Stop tempDesign with `stop` only; stop stage runtime, preserve all volumes. Start Temply DB/migration/grants/API/worker/retention/web; verify bindings and ACME for apex/www/mail, retrying within the approved window while monitoring DNS. Sync only the mail cert/key into SMTP's mount and verify renewal hook; start SMTP on public 25 and test TLS/relay refusal. Publish MX last. Verify external banner, then Gmail/Outlook delivery. | Any health failure, binding leak, TLS mismatch, relay, valid-recipient rejection, delivery failure, data-loss signal, tempDesign resource change, DNS not converged by window cutoff, or cert unavailable by cutoff. | **Before MX:** stop Temply, revert changed DNS records if needed, restart tempDesign via captured project/file; retain volumes. **After MX:** preserve Temply data/queue; repair forward or return temporary SMTP failure for sender retry. Revert MX only with cache-aware operator decision. Do not route mail to tempDesign unless its domain/data path is separately proven. Never use `down -v`, prune, or remove resources. |
| 6. Seven-day observation | Keep tempDesign stopped but intact. Daily review queue depth/age, SMTP 4xx/5xx, API/web health, CPU/RAM/disk, backup completion. Same-day alert: queue >50 sustained, disk >80%, any backup failure or data-loss signal. Push stays off. | Any alert threshold, data loss, exposure, unauthorized access, or critical/high security finding. | Prefer forward fix while preserving Temply DB/attachment volumes. If SMTP is unhealthy, return temporary failures so senders retry; do not route to tempDesign without proven domain/data compatibility. Preserve accepted mail/queues and restore only from a matching verified backup. |
| 7. Retirement (separate approval) | After seven full days pass and backups/restore, queue, and real-mail checks remain healthy, present evidence and a separate retirement request. | No separate written approval or any unresolved issue. | Keep tempDesign stopped with its files and volumes. Do not delete or prune. |

### Cutover ordering notes

- A records are required before public Caddy ACME validation; publish MX last so new mail does not route before Temply SMTP is ready. All DNS changes remain inside the approved maintenance window.
- The requested TTL 600 does not erase previously cached values. Record current TTLs and allow for existing caches during both cutover and rollback. Verify A answers on authoritative and public resolvers before expecting ACME; retry inside the approved window without rapidly hammering issuance.
- Caddy handles web HTTPS; the SMTP process has its own certificate mount. Confirm the SMTP TLS certificate for `mail.temply.top` before MX.
- Seed/activate `temply.top` as a receiving domain only after release, backups, and recipient checks pass. Until the admin gateway is verified, use a separately reviewed/audited bootstrap procedure; do not expose admin as a shortcut.
- Gmail/Outlook tests are inbound sender tests. No Temply-originated outbound mail, DMARC reports, DNS automation, store publication, or real push notification is included.

## Acceptance for Unit 27 planning

- [x] Production decisions and code conflicts captured.
- [x] Phases include evidence gates, stop-on-failure conditions, and rollback paths.
- [x] Production release/environment and public-binding checklist included.
- [x] Backup, privacy, admin, push, and Android release gates documented.
- [x] No DNS, server, production data, or paid service changes performed.
- [x] User approved this plan and amendments on 2026-12-03.
- [ ] Any production execution requires separate explicit approval after review of the exact Unit 28 runbook and final preflight evidence.
