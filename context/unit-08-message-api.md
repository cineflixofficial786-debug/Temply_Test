# Unit 08 — authorized messages and attachment downloads

## Goal

Allow the owner of an active inbox to list, retrieve, mark and delete its incoming messages, and download approved attachment bytes. Keep message and attachment identifiers unusable as credentials.

## Design and implementation

Reuse session and inbox transaction locks. Use bounded descending cursor pagination and exclude revoked, expired or removed content. Return safe text and stored allowlisted HTML, and recognize verification codes only with explicit nearby context. Deliver attachment bytes as forced downloads with integrity and size checks, no-store headers and safe filenames. Mark message deletion immediately and leave physical byte cleanup to Unit 09.

## Dependencies and verification

- Unit 07 durable storage and private attachment volume.
- From a real guest and inbox, send mail over local SMTP, run the worker, list and open the message, verify OTP detection and attachment bytes, then delete it.
- Exercise cross-session reads, changes and downloads, extra input, cursor validation, mail-supplied HTML, attachment corruption and revoked/expired resources on PostgreSQL.
