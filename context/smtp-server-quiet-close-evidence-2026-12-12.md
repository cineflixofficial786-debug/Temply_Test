# SMTP socket-reset diagnosis — 2026-12-15

## Scope

This note addresses staging r5/r6 Gate 5's zero application error-event logs and the staging-only r7/r8 diagnostics. Operator-reported r7 evidence: the raw accepted-socket logger recorded 16 errorful closes for 16 malformed probes; its STARTTLS probe failed before connecting because `smtplib.SMTP()` had no configured host. Operator-reported r8 then passed: 32 close records, all 32 errorful, 16 errorful closes at `mail_from`, restart count 0→0, forced bind `EADDRINUSE` fatal, and 220 listener retained. Stage r8 is running with rollback tag retained; production remains unchanged with 23 reported restarts. Gate 5 staging logging is proven. Production r2 remains frozen pending a separate approval for the production proposal.

## Root cause from source

The workspace pins `smtp-server` 3.21.7 in both `services/mail-ingress/package.json` and root `package-lock.json`. The runtime Dockerfile copies those lockfiles then runs `npm ci --omit=dev` from `/srv/temply`. This is the version expected in the image; the actual running VPS image cannot be inspected from this workstation. The updated stage probe prints and asserts the runtime package version.

In `node_modules/smtp-server/dist/esm/smtp-connection.js`:

- Lines 92–93 list quiet socket error codes (`ECONNRESET`, `EPIPE`, `ETIMEDOUT`, `EHOSTUNREACH`, `ENETUNREACH`).
- Lines 767–781 show `_onError` attaching `remoteAddress`, then returning without emitting `error` for those codes outside a MAIL transaction.
- Lines 710–718 show `_onCloseEvent(hadError)` calling internal logging and `_onClose`, without emitting `error`. `_onClose` removes the connection and calls the library's no-op close hook; it does not report `hadError` to the app.
- Lines 1886–1916 set `session.envelope.mailFrom` only after the MAIL callback succeeds.

In `smtp-server.js`, lines 121–123 forward only an emitted connection `error` event, and lines 315–317 re-emit it on SMTPServer. A TCP RST reported by Node as `socket.close(hadError=true)` does not traverse that path. This best explains the operator's zero `smtp_connection_error_dropped` delta even after valid EHLO and MAIL. Temply's `onMailFrom` only checks sender length and calls back; Temply has no reset-on-close handler. EHLO resets the envelope before MAIL, as SMTP requires; nothing in Temply resets it after the accepted MAIL reply.

### Checks requested

1. **Envelope:** no reset after accepted MAIL in Temply source; the library sets `mailFrom` after the callback.
2. **Classifier:** an SMTP connection error reaching `start.ts` would not be tagged in `listenerErrors`; that WeakSet is populated only by the underlying net.Server error listener. It would be logged as nonfatal. The unchanged process is consistent with the absence of a propagated Error event.
3. **Image:** Dockerfile + package lock pin 3.21.7, and the operator confirmed 3.21.7 inside the r6 container. The probe rechecks the version in the actual running container.
4. **Grep:** pattern matches the JSON event emitted by `console.error(JSON.stringify(...))`; Docker logs capture stderr. A record should match. The missing record is best explained by the close-only path; the stage evidence file itself was not available for direct inspection here.

## Staging-first correction

The r6 probe used plaintext EHLO/MAIL, so its raw accepted socket was the active SMTP socket at that point; it did not test a TLS-upgraded session. r6 logged only `hadError=true`, and its logs were lost during rollback, so the operator's zero-event result cannot distinguish `hadError=false` from a missing hook. The probe connected through the loopback-published Docker port, so a proxy may have translated the client reset into a clean container-side close. This remains a hypothesis, not an established cause.

Source review found a second instrumentation gap: during STARTTLS, `smtp-server` removes listeners from the raw accepted socket and moves its connection to a `TLSSocket`; the r6/r7 raw-socket-only hook would miss closes after that transition. The staging r7 logger correction attaches to `onSecure`'s active TLS socket as well as raw accepted sockets and tracks phase in a per-session WeakMap. The r7 probe's Python client-construction bug was fixed in r8 to use `smtplib.SMTP(target[0], target[1], timeout=3)`, setting the hostname required for STARTTLS. The corrected probe retained the private bridge target, count reporting before assertions, and mode-600 logs before rollback; operator evidence now confirms the TLS-session close and `mail_from` phase.

## Evidence status

- Mail-ingress typecheck and the current focused SMTP unit suite pass locally. The probe's embedded Python syntax check passes.
- The stage run must show >=32 expected close records and at least one `hadError=true` close at phase `mail_from` on the TLS-upgraded connection, with zero restarts, for Gate 5 logging to pass. If all are `hadError=false`, report that explicitly; keep Gate 5 unproven and inspect the direct Docker bridge route before changing code again. A clean close is diagnostic data and is not alone evidence of abuse.
- Gate 5 staging logging: **PASS** on operator-reported r8 evidence. Production behavior remains unverified; the separate r3 proposal requires approval and first-hours evidence. No production changes have been made.
