# Unit 03 — PostgreSQL schema and migrations

## Goal

Provide versioned database schema for guest ownership, domains, inboxes, accepted SMTP jobs, messages, and attachment metadata. Verify constraints and migration serialization on an isolated PostgreSQL 18 database.

## Design and implementation

Use a checksummed ordered schema ledger and a transaction-scoped PostgreSQL advisory lock. Apply migrations explicitly and fail on missing, reordered, or edited history. Use UUID identifiers, UTC-aware timestamps, foreign keys, digest lengths, canonical addresses, and indexes for owner listing, message ordering, expiry and queued jobs. Attachment bytes remain in private storage. Restrict parent deletion while dependent rows exist so later retention logic must account for private files. Addresses remain reserved while their inbox rows exist. The retention and reassignment policy remains open.

## Dependencies and verification

- Unit 02 Node workspace and isolated PostgreSQL 18.
- Verify fresh migration, concurrent migration, repeat no-op, constraint failures and rollback on the real local server.
- Verify message ordering and inbox-specific idempotency, attachment metadata ownership and queue content bounds.
- Production migration and retention actions remain approval-gated.
