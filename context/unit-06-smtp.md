# Unit 06 — durable local SMTP ingress

## Goal

Receive an actual SMTP message from a local sender, validate its envelope recipients, and commit each accepted delivery to PostgreSQL before replying with success.

## Design and implementation

Use Nodemailer's maintained SMTP listener in a separate local-only service. Bind to loopback, disable relay, SMTP authentication and TLS negotiation on this local adapter, and rely on a future authorized SMTP edge for external transport. Validate active recipient, domain and owner session at RCPT and revalidate under transaction locks at DATA. Bound connections, recipients, message size and PostgreSQL queue depth/bytes. Hash raw DATA and envelope sender for retry idempotency per inbox. Return temporary failure on queue/DB backpressure. Only opaque operational errors may be logged.

## Dependencies and verification

- Units 03 and 05 for PostgreSQL jobs and active mailbox allocation.
- Exercise live loopback SMTP for valid recipient, empty recipient list, expired recipient, external-domain relay denial, size limits, data commit, spoofed visible recipient, duplicate delivery, and adapter restart.
- Verify queue failure returns a temporary SMTP error and no partial job is stored.
- External MX, TLS and staging remain later gates.
