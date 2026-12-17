# Decisions and research
## Confirmed by user/conversation
Temply name/logo/tagline; V7 landing approved (V3 visual base, later notification/video/scroll/asset refinements); Temp Mail-style utility, native React Native/Expo Android+iOS, Expo Router + React Native Web service in a separate folder, shared backend and admin; Oracle VPS 2 CPU / 12 GB, initial fewer than 150; transfer existing Claude work to Codex. Separate marketing demo and real inbox. No approved final native/admin screens or production expiry in supplied materials.

## Proposals to validate during audit
PostgreSQL, NestJS or existing stack, typed shared packages, modular monolith, Docker Compose, Postfix candidate with provider adapter fallback. SSE vs WebSocket, queue choice, storage limits and native state library are implementation decisions pending evidence. Domain ownership/name, architecture/OS/disk, inbound port and provider terms unknown. Final retention, address reuse, abuse limits, app IDs, push credentials, legal data policy, production CTA destination require confirmation. Preserve existing CTA default from kit until real route approved; do not assume current external demo is production.

## Source research
`research/claude-market-research.md` is the supplied historical report, not fresh independent verification. It examined eight services; pricing/lifetimes/ratings conflict; visual/mobile review was limited; Mail.tm commercial rights unverified. Use qualitative lessons (ads, confusing upsells, delivery and recovery, trust) not unverified metrics or guarantees. Earlier split layout retired; user subsequently requested familiar Temp Mail interface. Recheck provider and dependency claims before implementation. Record date, URL, version, evidence, alternatives, decision and unresolved gaps. Never copy competitor code/graphics/text into utility.

## Official documentation to verify
- https://docs.expo.dev/guides/monorepos/
- https://docs.expo.dev/develop/development-builds/introduction/
- https://docs.expo.dev/push-notifications/push-notifications-setup/
- https://docs.expo.dev/versions/latest/sdk/securestore/
- https://docs.expo.dev/router/web/static-rendering/
- https://docs.expo.dev/router/web/server-rendering/
- https://docs.expo.dev/guides/publishing-websites/
- https://docs.expo.dev/workflow/web/
- https://docs.oracle.com/en-us/iaas/
- https://developers.cloudflare.com/email-service/
- https://docs.aws.amazon.com/ses/latest/dg/receiving-email.html
- https://playwright.dev/docs/test-snapshots
- https://cheatsheetseries.owasp.org/
- https://developer.apple.com/app-store/review/guidelines/
- https://support.google.com/googleplay/android-developer/answer/10787469
These are research starting points, not claims of freshly verified versions or permissions. If browsing unavailable record unverified.

## Decision log convention
Record ID, date, status (proposed/accepted/superseded), rationale, alternatives, evidence, impact and approver if needed. Do not silently replace accepted decisions; update affected context and progress.

## Accepted architecture correction — 2026-11-28
User explicitly requires Expo + React Native Web for website and Expo + React Native for Android/iOS, separate apps/web and apps/mobile. Earlier Next.js recommendation is superseded. Existing code must be audited and ported safely. V7 web-only DOM/CSS/GSAP motion is permitted; no visual redesign. Keep separate admin and shared backend. Specific SDK versions and web rendering mode require official documentation and actual compatibility tests.

## Local stack and ingress decisions (2026-11-28)

- **D-01, accepted for local implementation.** Use Expo SDK 58 in both applications with versions from npm's `expo-template-default@sdk-58` (template 58.0.36), React Native Web on web, and `web.output: "static"` explicitly set. SDK 58 defaults to server output. Start with Expo's workspace-aware Metro defaults. Use npm workspaces to retain the prototype's package-manager convention and a separate root lockfile for the Expo workspace. Installed Node 24.19.0 meets the SDK's Node 24 requirement. Actual independent exports and dependency graph checks are Unit 02 gates. [SDK release](https://expo.dev/changelog/sdk-58) · [Expo monorepos](https://docs.expo.dev/guides/monorepos/) · [Static rendering](https://docs.expo.dev/router/web/static-rendering/)
- **D-02, accepted for local implementation.** Use Node 24 and Fastify for the centralized API, versioned SQL migrations and node-postgres for explicit transaction boundaries. No server implementation was available to reuse. The additional NestJS application layer is optional under the Node architecture. PostgreSQL 18 is available locally and has upstream support through November 2030. Verify against a fresh loopback database and use the current minor for production. Use durable PostgreSQL jobs and publish authorized SSE after commit with refresh/reconciliation. No Redis dependency is required for the initial design. [Fastify](https://fastify.dev/docs/latest/Reference/Server/) · [PostgreSQL lifecycle](https://www.postgresql.org/support/versioning/) · [node-postgres transactions](https://node-postgres.com/features/transactions)
- **D-03, proposed for staging.** Plan for Postfix as the public SMTP edge on an owned receiving domain, with delivery handed to the durable internal ingress path; prove recipient validation, retry behavior, and relay denial in isolation. Use a direct bounded SMTP listener locally. Actual OCI ingress depends on public routing, its network controls, OS firewall, and authorized inbound TCP 25 verification. Postfix staging config, deployment, licensing confirmation against the selected distribution package, and real MX testing remain pending. [Postfix parameters](https://www.postfix.org/postconf.5.html) · [OCI security rules](https://docs.oracle.com/en-us/iaas/Content/Network/Concepts/securityrules.htm)
- **D-04, alternatives only.** Cloudflare documents free inbound routing with a 25 MiB limit, 200 rules per domain, and CPU limitations for free Workers. Amazon SES receives in supported regions, routes through receipt rules, and bills per usage. For both, commercial temporary-email acceptance, durability and retry contracts for the chosen handoff, and approved spend remain unresolved. Haraka is a Node SMTP server candidate with a plugin surface. Stalwart is a broader mail server candidate and would introduce services outside the initial receive-only pipeline. Provider terms and package licensing need verification before adoption. The public Mail.tm dependency remains out of scope. [Cloudflare limits](https://developers.cloudflare.com/email-service/platform/limits/) · [Cloudflare pricing](https://developers.cloudflare.com/email-service/platform/pricing/) · [AWS receipt rules](https://docs.aws.amazon.com/ses/latest/dg/receiving-email.html) · [AWS pricing](https://aws.amazon.com/ses/pricing/) · [Haraka](https://haraka.github.io/) · [Stalwart](https://stalw.art/docs/)

## Operational decisions (2026-11-29)

- **D-05, implemented locally and proposed for staging.** Package the tested receive-only SMTP process as an opt-in edge with STARTTLS and the same PostgreSQL recipient validation, no-relay behavior, durable-before-acknowledge policy and retry handling as the local adapter. This avoids an extra queue and a second implementation of recipient validation. D-03's Postfix edge remains an alternative if staging finds issues with SMTP interoperability, abuse or overload. No public edge or MX is approved yet. [Nodemailer SMTP server](https://nodemailer.com/extras/smtp-server)
- **D-06, verified locally.** Protect the separate admin console with a trusted identity-aware gateway and short-lived, independently verified API assertions. The API enforces dedicated issuer/audience, asymmetric signatures, MFA and explicit viewer/operator roles. Keep the console on a private listener and bar admin API routes at the public proxy. Provider selection, claims mapping, MFA enforcement and gateway operation require a separate staging validation.

## Production cutover decisions (2026-12-03)

The user approved Unit 27's plan and supplied these final planning decisions/amendments. They authorize planning artifacts only, not live changes:

- Porkbun DNS at cutover: A `@`, `www`, `mail` -> `80.225.243.169` TTL 600; MX 10 `mail.temply.top`; apex SPF `v=spf1 -all`; DMARC `v=DMARC1; p=reject` with no `rua`; CAA `0 issue "letsencrypt.org"`; DKIM omitted; `www` 301 redirects to apex.
- Inbox TTL/max/session/extension are `3600/86400/86400/600` seconds. Preserve one active inbox, 8 allocations/session/minute and listing cap 10. Add a focused integration test for the 600-second increment and 24-hour cap. Address hold and orphan grace remain 3600 seconds.
- Daily `pg_dump` plus attachment snapshot to private OCI Object Storage; OCI-managed encryption; 14-day retention; daily RPO accepted. Privacy text must cover backup retention. OCI's lifecycle policy runs once daily, so deletion may lag the threshold by about 24 hours; reconcile that with a literal 14-day maximum before public launch.
- Admin is post-launch: oauth2-proxy with Google, sole user account and 2-Step Verification, plus an assertion-minting sidecar for the API's short-lived RS256 `amr=mfa`, `temply_roles=operator`. Keep admin disabled/unpublished until staging verification.
- Expo-managed Android delivery backed by FCM is accepted. Keep push off through cutover and observation. Android `.aab` via GitHub Actions follows web/mail launch with package `top.temply.app` and scheme `temply`; Play publication separate. No iOS build/sign/store work.
- Final policy/terms text is required before launch; global GDPR/CCPA-style rights, neutral governing-law clause, and 14-day backup window. Abuse contact is `abuse@temply.top`, forwarding to the user's monitored mailbox.
- One maintenance window; user operator runs commands/reports evidence; seven-day observation. Same-day flags: queue >50 sustained, disk >80%, any backup failure or data-loss signal. Stop tempDesign but preserve files/volumes; pre-window snapshot includes files, volume inventory/data and Redis state. Retirement needs separate approval.
- Phase 1 must prove external TCP connect plus SMTP banner at `80.225.243.169:25`. Phase 5 waits for authoritative and public A propagation before Caddy ACME and retries issuance within the approved window. Candidate production networks are gateway `172.23.0.0/24` and DB `172.24.0.0/24`, both clearance-gated; avoid stage smtp-edge `172.21.0.0/16`.
- Caddy issues `mail.temply.top` with HTTP-01; sync only that cert/key to SMTP, validate and restart on renewal; renewal simulation is mandatory. Admin/push remain off.

The runbook is `context/unit-28-production-execution-runbook.md`; candidate production overlays and operational helpers are in `infrastructure/`. No live DNS, VPS, Object Storage, IAM, or production-data changes are approved. Receive-only PTR/rDNS is not a prerequisite; if the domain later sends email, Google expects sending IP PTR and matching forward DNS, and OCI documents a service-request process for Oracle-owned public IPs after forward DNS resolves. [Google sender guidelines](https://support.google.com/mail/answer/81126?hl=en-en) · [OCI reverse DNS](https://docs.oracle.com/en-us/iaas/Content/Network/Concepts/reverse_dns.htm).
