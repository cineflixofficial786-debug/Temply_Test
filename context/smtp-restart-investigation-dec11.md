# SMTP restart investigation — 2026-12-11

## Scope

Read-only review of the Unit 28 Phase 6 report and local Temply source/dependencies. No VPS, production, DNS, or service state was changed. No remediation is proposed in this investigation.

## Finding

The source contains a fatal error-classification path that explains how SMTP error events can produce the reported container restart loop:

1. `smtp-server` 3.21.7 attaches each `SMTPConnection`'s `error` event to its server error handler (`node_modules/smtp-server/dist/esm/smtp-server.js`, `connect`; `node_modules/smtp-server/dist/esm/smtp-connection.js`, `_onError`). Connection socket errors that are not treated internally as quiet pre-envelope disconnects are re-emitted by the `SMTPServer` instance as its own `error` event.
2. `services/mail-ingress/src/start.ts` registers one `server.on('error')` handler for that shared event. It logs the generic line `Local SMTP listener failed`, sets `process.exitCode = 1`, and calls `stop()`, which closes the listener and eventually ends the database pool. The handler discards the `Error` object, so the actual error code/message/connection is not recorded.
3. `infrastructure/compose.yaml` applies `restart: unless-stopped` through the runtime anchor. When this handler closes the process, Compose starts the SMTP container again.

The handoff reports seven container starts and fourteen generic `Local SMTP listener failed` log lines on Dec 11. This is consistent with the application turning one or more propagated SMTP error events into a nonzero process exit and Compose restart. The same handoff reports the SMTP listener came up each time and port 25 continued to answer with a 220 banner; that is consistent with successful restarts and does not indicate a bind-race root cause.

## What the evidence does not establish

The recorded application log line contains no error details. The raw Dec 11 per-event `Error` objects, error codes, and affected connection states were not supplied in the evidence package or present in this workspace. Therefore I cannot attribute the seven restarts to a specific peer reset, timeout, TLS/protocol failure, listener bind error, or other individual trigger. The code-level defect in the fatal handling path is evidenced; the exact triggering error for each restart is not.

## Evidence reviewed

- User-provided `temply-codex-handoff-post-phase6-dec11.md`: seven starts, fourteen generic listener-failure lines, listener/port 25 available on each start.
- `services/mail-ingress/src/start.ts`: generic server error handler, nonzero exit code, graceful stop, and SMTP listen call.
- Installed `smtp-server` 3.21.7 source under `node_modules/smtp-server/dist/esm/`: connection error forwarded to the server's `error` event.
- `infrastructure/compose.yaml`: runtime restart policy is `unless-stopped`; SMTP uses the shared runtime anchor and starts `services/mail-ingress/src/start.ts`.

No fix or production action is authorized by this note.
