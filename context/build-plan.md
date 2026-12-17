# Dependency-ordered build plan
This is a starting backlog, not verified implementation. Audit may mark existing units verified only with tests. Before each unit write a scoped spec (Goal / Design / Implementation / Dependencies / Verification checklist), as prescribed by the supplied skill. Keep units within one system boundary; split when needed. Use context files as contracts. All units initially NOT_STARTED; external gates may become BLOCKED.

| ID | Unit / boundary | Dependencies | Verification |
|---|---|---|---|
| 00 | Audit repo and baseline | none | inventory, Git status, actual test/build logs |
| 01 | Validate stack/provider research | 00 | decision log, official sources, unresolved gates |
| 02 | Local environment and separate Expo web/mobile workspace | 01 | independent manifests, compatible SDKs, reproducible install, local DB, scripts |
| 03 | DB schema and migrations | 02 | isolated migration/constraints tests |
| 04 | Guest auth and authorization | 03 | cross-session negative tests |
| 05 | Inbox/domain API | 04 | unique addresses, quotas, expiry contract |
| 06 | Durable local SMTP ingress | 05 | accept only valid recipients, queue restart, no relay |
| 07 | MIME processing and persistence | 06 | multipart/duplicates/limits/expiry tests |
| 08 | Safe message and attachment API | 07 | safe content, ownership and downloads |
| 09 | Expiry and deletion worker | 08 | DB/bytes cleanup and revoked access |
| 10 | Authorized real-time events | 08 | reconnection, isolation, reconciliation |
| 11 | Shared contracts and API client | 05,08,10 | typed web/native client tests |
| 12 | Landing V7 port into Expo web | 02 | static export, exact structure, CSS/asset screenshots |
| 13 | Landing motion and interactive demo | 12 | all motion checks, no real mail allocation |
| 14 | Expo Router / React Native Web utility shell and themes | 11 | reference layout, responsive UI states, deep-link/refresh tests |
| 15 | Web API wiring and email reader | 14,09 | guest-to-inbox local E2E |
| 16 | Separate native Expo shell and navigation | 02 | Android/iOS bundles where supported |
| 17 | Native API/session/inbox/detail | 16,11,09 | restore, offline, native E2E |
| 18 | Push dispatch backend | 10 | token authorization and receipt tests |
| 19 | Native push integration | 17,18 | dev build and configured device tests |
| 20 | Admin API and secure auth | 09 | role/metrics/audit tests |
| 21 | Admin UI | 20 | operational controls, no private mail default |
| 22 | Integrated security and visual QA | 13,15,17,21 | negative suite, screenshots and accessibility |
| 23 | Deployment configs and restore | 22 | local compose smoke/restore, rollback plan |
| 24 | Isolated staging and synthetic mail verification | 23 | ARM64 stage images, restricted DB roles, migrations/grants, loopback-only bindings, STARTTLS and synthetic SMTP-to-inbox delivery; no public MX |
| 25 | Mobile release readiness | 19,22 | actual builds/device tests, privacy checklist |
| 26 | Final readiness report | 22–25 | evidence, blockers, no unsupported claims |
| 27 | Production cutover plan | 24,26 | reviewed phased plan, production/env checklist, evidence gates, rollback paths, unresolved decisions; execution requires separate approval |
| 28 | Production execution runbook | 27 | exact operator commands, DNS/certificate/backup sequence, external mail and port evidence, stop gates, rollback; no live execution without separate final approval |

Continue all unblocked local work even if units 19,24,25 need external access. Never skip authorization prerequisites. Three-prompt cycle: implement one spec, correct only measured discrepancies, close with verification and progress update; local commit if permitted, no remote push without approval. The root agent may iterate automatically within a session; checkpoint and resume in another session if necessary.

Unit 00 inventories any existing Next.js code without destructive changes. Units 01–02 establish the required Expo web/mobile architecture and incremental migration plan, retaining old working code until replacement parity is verified. Unit 23 verifies generated Expo web routes and API proxy; unit 25 verifies independent native build configurations. Do not substitute a Next.js build for the Expo web acceptance gate.
