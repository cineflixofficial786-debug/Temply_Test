# Unit 09 — expiry and deletion worker

## Goal

Purge messages, private attachment files and raw queue payloads after expiry or deletion. Preserve address reservations for an explicit limited hold and remove stale storage left by failed writes.

## Design and implementation

Separate logical revocation from physical cleanup. Exclude expired, revoked and deleted content synchronously in the API. Use bounded PostgreSQL batches with row locks to clean eligible records and private files. Keep terminal idempotency keys while an inbox is valid. Retain payload-free inbox reservations through a configured reuse hold. Sweep unattached private files only when they predate an orphan grace period. Apply the worker only with independently configured database and storage inputs.

## Dependencies and verification

- Unit 08 visible deletion and authorized downloads.
- Verify deleted message bytes and expired inbox data are purged, valid inbox data survives, and retry keys still prevent resurrection during the active lifetime.
- Verify the tombstone window, stale-file recovery, recent-file protection and database retry on storage failure.
- Production hold and backup retention require owner approval. This unit covers live storage cleanup only.
