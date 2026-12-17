# Unit 05 — domain and inbox API

## Goal

Create a real inbox record with an allocated address, list active domains and owned inboxes, and implement change, delete and limited extension. Address existence and ownership must be enforced in PostgreSQL.

## Design and implementation

Keep one active inbox per guest in the initial flow. Serialize creation and mutations with a lock on the active session, and keep creation and change atomic. Generate random addresses with 160 bits of entropy unless a valid requested name is available. Return server time and effective expiration, constrained by session expiration and a configurable local extension window. Preserve a revoked address reservation through its existing inbox row until a retention unit explicitly handles it. Only configured active domains are eligible. Local development uses an isolated `.test` domain provisioned in the test database.

## Dependencies and verification

- Verified guest sessions and migration history from Units 03–04.
- Exercise domain listing, unique names, concurrent quota enforcement, expiry, extension bounds, and same-origin mutation checks against PostgreSQL.
- Verify a concurrent duplicate or failed replacement leaves the existing inbox intact, and that guessing an inbox ID in a second session reveals no data.
- Production domain, lifetime, and retention settings require owner approval before deployment.
