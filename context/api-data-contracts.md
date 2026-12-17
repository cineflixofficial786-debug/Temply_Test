# API and data contracts
Use existing equivalent contracts if suitable; proposed versioned REST/OpenAPI below. Shared validated DTOs, typed client, cursor pagination, stable error codes, request IDs. Guest credentials in HttpOnly cookies on web (CSRF defense) and SecureStore on native. No access secrets in URLs, logs or analytics.

| Method | Route | Purpose |
|---|---|---|
| POST | /api/v1/sessions/guest | Create guest |
| GET/DELETE | /api/v1/session | Restore/revoke |
| GET | /api/v1/domains | Available domains |
| POST/GET | /api/v1/inboxes | Create/list authorized inboxes |
| GET/PATCH/DELETE | /api/v1/inboxes/:id | Read/change/delete |
| POST | /api/v1/inboxes/:id/extend | Policy-limited extension |
| GET | /api/v1/inboxes/:id/messages | Paginated list |
| GET/PATCH/DELETE | /api/v1/inboxes/:id/messages/:messageId | Read/status/delete |
| GET | /api/v1/attachments/:id | Authorized bytes |
| POST | /api/v1/devices | Register push |
| DELETE/PATCH | /api/v1/devices/:id | Revoke/preferences |
| GET | /api/v1/events | Authorized live subscription |
| GET | /health/live, /health/ready | Minimal operational health |

Internal ingestion boundary separately authenticated; admin API separate roles. Model sessions (hashed credential, expiry/revocation), domains (status), inboxes (owner, unique canonical address, expiry, state), messages (inbox FK, envelope, sender metadata, body, timestamp, read state), attachments (message FK, storage key, MIME, length, hash), jobs, device tokens, audit and aggregate events. Use transactional inserts, unique constraints, UTC and indexes on inbox/time, expiry/job readiness. Define reuse protection and canonicalization. High entropy addresses and independent credentials. Custom username validation and quotas; no immediate reassignment. Server time defines expiry; return expiresAt and serverNow. Development lifetime 30 min is provisional only. Event types message.received/updated/deleted, inbox.expiring/expired/deleted; authorized subscriptions, bounded connections, heartbeat/reconnect/resync and polling fallback. No event-only message storage.

## Local API implemented through Unit 08

- Guest creation accepts `{client: "web" | "native"}`. Web receives a host-only session cookie and must send the configured same-origin `Origin` on mutations. Native creation returns the bearer credential for secure storage. Session restore returns metadata only.
- Domain and inbox routes require a valid session. Inbox creation/change accepts `{domainId?, localPart?}`, with `{}` selecting the active default domain and generating a random address. Replacing an inbox returns its new ID and revokes the old inbox atomically. Responses carry ISO `expiresAt` and `serverNow` in UTC. A signed-in owner receives 410 when its inbox is gone. A different session receives 404.
- The message list accepts `limit` (1–50) and opaque `cursor`. Responses include message summaries with `readAt` and `attachmentCount`, and `nextCursor`. Detail includes `bodyText`, allowlisted `html`, nullable `otp`, and attachment metadata without a private storage path. `PATCH` accepts `{isRead: boolean}`. `DELETE` immediately hides the message. Attachment bytes are authorized separately, hash checked, no-store and sent as forced downloads.
- `GET /api/v1/events?inboxId=<uuid>` emits `ready` with `resync: true` and minimal typed message/inbox hints over SSE. Clients can resume with `Last-Event-ID` and reconcile by refetching. Credentials remain in the cookie or native Authorization header. The stream checks authorization during polling and closes on session revocation, inbox expiry/delete, and backpressure. Initial event limits are two streams per session and 64 per process. Event replay records are pruned after one day or parent deletion.
- Native bearer sessions can list their device metadata with `GET /api/v1/devices`, register with `POST {token, platform}`, change consent with `PATCH {enabled}`, and revoke with `DELETE`. Inputs accept Expo push tokens only. Responses exclude the token. Outbound dispatch is explicitly enabled separately.
