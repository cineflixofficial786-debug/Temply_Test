# Unit 04 — guest authentication and authorization

## Goal

Create, restore, and revoke anonymous guest sessions. Support same-origin browser cookies and native bearer credentials with independent channel checks and server-side expiry.

## Design and implementation

Use independent, random 256-bit credentials and store only SHA-256 hashes in PostgreSQL. Web responses set an HttpOnly, host-only, SameSite=Strict cookie and return session metadata. Production sets Secure and requires an explicit HTTPS origin. Web writes require an exact Origin match. Native credentials are returned solely through the native creation path and accepted only as bearer credentials. Requests that present the wrong channel or both credential types are rejected. Short-window guest creation limits are in memory and bounded. Production lifetime requires explicit environment configuration.

## Dependencies and verification

- Unit 03 versioned PostgreSQL schema.
- Verify browser creation/restore/revoke, CSRF and origin failures, native restore, channel isolation, expiry and revocation on real PostgreSQL.
- Verify no-store and ability to bind server resource queries to the authenticated session. Inbox-level authorization is exercised in Unit 05 once inbox operations exist.
