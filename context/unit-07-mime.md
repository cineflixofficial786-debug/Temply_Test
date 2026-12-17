# Unit 07 — MIME processing and persistence

## Goal

Turn a durable SMTP job into one correctly attributed message per actual envelope inbox, clear raw bytes on terminal processing, and retain only bounded private attachments.

## Design and implementation

Use bounded MailParser parsing in a separate worker entry point. Claim jobs with a timed PostgreSQL lease and fence competing workers by attempt count. Recheck active owner, domain and inbox before committing. Persist plain body text and allowlisted sanitized HTML only. Restrict attachment count and decoded size, require supported content signature and type, and keep bytes in a private directory with random internal keys. Keep raw and dangerous content out of logs. Store validated attachments as downloads, subject to an approved production scanning/quarantine policy.

## Dependencies and verification

- Unit 06 real SMTP and durable job handoff.
- Verify actual multipart/Unicode parsing, envelope versus visible headers, deduplication, allowed and rejected attachments, hostile markup stripping, and active ownership at commit.
- Verify processing/failure state, its retry delay under a stale lease, and raw payload removal on terminal transition.
- External SMTP, UI presentation and production attachment policy are later gates.
