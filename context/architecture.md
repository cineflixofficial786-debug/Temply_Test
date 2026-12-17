# Architecture
## Stack (frontend requirements confirmed; remaining choices subject to audit)
| Layer | Technology | Role |
|---|---|---|
| Web | Expo, React Native Web, React, Expo Router, TypeScript | Marketing and utility; static public HTML and browser-only motion |
| Native | React Native, Expo, Expo Router, TypeScript | Android/iOS native screens |
| API | Node.js 24 with Fastify | Authorization, lifecycle, contracts |
| DB | PostgreSQL 18, node-postgres and versioned SQL | Transactional source of truth |
| Events | SSE; polling fallback | Authorized inbox updates |
| Jobs | Durable PostgreSQL queue initially; Redis/BullMQ only if justified | Ingress, cleanup, push |
| Ingress | Postfix/Haraka or approved provider adapter | Receive-only SMTP |
| Storage | Private local volume initially, optional S3-compatible adapter | Attachment bytes |
| Push | Expo Notifications, APNs/FCM | Device notifications |
| Deployment | Docker Compose, Caddy/Nginx | Single VPS, TLS and routing |
| QA | Playwright, existing unit runner, native testing tools | Evidence-based quality |

## Boundaries
Required target boundaries; preserve existing code during migration: `apps/web` owns public/utility UI; `apps/mobile` owns native routes and secure storage; `apps/api` owns business rules/auth/DB; `apps/admin` owns separate admin UI; `services/mail-ingress` accepts mail and durably hands off; `packages/contracts`, `packages/api-client`, `packages/validation`, `packages/design-tokens` share platform-neutral code; `infrastructure` owns deployment; `tests` owns cross-boundary tests. Map existing folders to these required boundaries and migrate incrementally after audit. Do not keep a conflicting frontend framework as the final target. No frontend direct DB access.

## Data flow
External sender → MX → ingress → durable bounded queue → MIME validation/parsing → transactional inbox/message storage → event + push job → authorized web/mobile refresh. Separate marketing simulator never touches real ingress. The DB is authoritative; events are hints, clients reconcile after reconnect.

## Storage model
Postgres stores session credential hashes, inbox ownership and expiry, domain/address state, messages/text/sanitized HTML, attachment metadata, device tokens, durable jobs, audit/aggregate data. Private file store holds bounded attachment bytes and transient raw MIME where required; both get lifecycle cleanup. Cache, if introduced, is disposable and never authoritative. Web uses secure HttpOnly cookie; native uses SecureStore; UI theme preference can use ordinary local storage. No private content in public cache or analytics.

## Access model
Guest session owns inbox; resource-level authorization on every read/write/event/download. Address alone is not authorization. Separate administrator auth and role boundaries; no default access to message bodies. Secure revocation, expiry, optional explicitly authenticated pairing later.

## Invariants
1. One shared backend and canonical DB, no divergent per-platform data.
2. Never acknowledge SMTP acceptance before durable handoff; never run an open relay.
3. No inbox access based on address/ID alone; check ownership and expiry server-side.
4. Untrusted MIME, HTML, attachments and headers cannot execute code or trigger privileged actions.
5. Marketing mock data stays isolated from real email and does not allocate real inboxes.
6. Expiry and quotas are server-authoritative; cleanup covers associated bytes and queue data.
7. No secrets in public bundles, logs or repository. No production changes without approval.
8. Preserve approved V7 and document authorized deviations; no speculative framework migration.

## Required workspace layout
```text
apps/web/       # Expo Router + React Native Web: landing and real inbox
apps/mobile/    # Expo Router + React Native: Android and iOS
apps/api/       # shared Node.js API
apps/admin/     # separate secured admin application
packages/ui/    # share compatible primitives only
packages/design-tokens/
packages/api-client/
packages/hooks/
packages/contracts/
packages/validation/
packages/utils/
packages/config/
services/mail-ingress/
infrastructure/
tests/
```
Both Expo apps have independent package manifests, app configuration, route roots and build scripts. Share compatible versions and workspace dependencies. Preserve web-only DOM/CSS animation code behind platform boundaries. See expo-web-context.md for export, routing and migration requirements.
