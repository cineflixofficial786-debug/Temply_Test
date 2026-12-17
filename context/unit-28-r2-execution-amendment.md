# Unit 28 — r2 execution amendment

**Applies to:** frozen release `temply-prod-2026-12-03-r2`, SHA-256 `6f5fa9cd016e480bc13482440785fbf092b968df5ae21c7c913476dbfb717d19`.

This operator addendum supplements the archived Unit 28 runbook without changing the frozen release archive. Use it together with the runbook in the archive. No VPS, OCI, DNS, or production action is authorized by this amendment.

## 2026-12-04 cutover incident and repair gate

Phase 5.1 DNS is reported complete and propagated; MX has not been published. Phase 5.2 stopped tempDesign using `docker compose stop`; its files and volumes remain present. Production DB, migrations 0001–0009, roles and grants are reported healthy. The domain bootstrap SQL in r2 inserted `temply.top` inactive but failed to activate it or write its audit row because the data-modifying CTE attempted to update the same table within the same statement. Current reported production state: `temply.top` exists inactive and has no `domain.status_changed` audit row; web has not started. The one-time bootstrap SQL must not be rerun.

The workspace generator now emits a guarded sequential transaction: select and lock the one inactive domain; fail if missing or already audited; update that row and assert exactly one affected row; insert the `false → true` audit row; commit. Its regression test passes. This fix is for the next release only; it does not change frozen r2 or repair production. The live recovery remains blocked pending the owner's explicit approval of the proposed one-time repair SQL.

Approved recovery acceptance must verify in one read-only query result: exactly one `temply.top` row with `is_active=true`; exactly one `domain.status_changed` row for that domain with `old_enabled=false` and `new_enabled=true`; no duplicate domain; API active-domains response includes `temply.top`; guest inbox allocation on that domain succeeds. Only then remove `production-roles.sql` after Gate 5A passes and continue backup rehearsal. On any mismatch, stop and retain tempDesign rollback availability.

## Phase 5.3 watch items after the bootstrap defect

- Do not start the API/web or SMTP before verifying migration ledger current at 0009 and the single active-domain/audit invariant above. A healthy API alone does not prove the domain is active.
- Before expecting Caddy ACME issuance, confirm A propagation on authoritative, Cloudflare and Google resolvers and inbound TCP 80 reachability to this host; then validate apex, `www`, and `mail` certificate names independently. A valid web certificate does not prove the SMTP hostname certificate sync succeeded.
- Run the certificate sync readiness poll and STARTTLS verification only after SMTP presents its `220` greeting. Verify the copied certificate SAN, chain, expiry and fingerprint match `mail.temply.top`; on failure do not publish MX.
- Verify the SMTP listener and release image are the approved r2 ARM64 artifacts, with only public port 25 bound. Test both reserved operator recipients, their pending alerts and guest-allocation refusal, plus unknown-recipient 550 before Gate 5B.
- Since tempDesign is stopped and DNS now points at Temply, the public site remains unavailable until the cutover gates pass or rollback restarts tempDesign. Keep MX absent until Gate 5B review. If recovery or Phase 5.3 misses the approved window, use the reviewed pre-MX rollback and preserve all volumes.

## Release identifier audit

The archived `context/unit-28-production-execution-runbook.md` has **zero** executable occurrences of `temply-prod-2026-12-03-r1`. Its production values are r2 for `TEMPLY_RELEASE_TAG`, runtime/web image tags, release directory, backup/certificate environment paths, and the domain-bootstrap argument. The previously verified archive SHA-256 therefore remains valid.

## Phase 2 evidence addition

Before the disposable PostgreSQL 18 runner, record that migrations `0001_core.sql` through `0009_operator_mailboxes.sql` are all present in the release. The runner must apply the full set and confirm the migration ledger is current. Include the `0009_operator_mailboxes.sql` assertions for operator mailbox kinds, unique delivery key, 1 MiB MIME bound, and pending-alert index in the Phase 2 evidence. Do not run migrations against production during this check.

## Gate 5B operator-mailbox acceptance

After migration 0009 is applied to production, but before publishing MX, use only synthetic mail and a disposable guest session:

1. SMTP `RCPT TO` for both `abuse@temply.top` and `postmaster@temply.top` returns `250`.
2. Send one synthetic message to each reserved address. Require `250 Message durably queued`, one corresponding pending `operator_alerts` row, and the content-free SMTP log alert for each newly stored message.
3. Run the operator reader through the protected SSH/Docker path and verify both reports can be read. Keep message content out of evidence and acknowledge the synthetic alerts after review; the 24-hour retention job removes those messages and their alert rows. Do not delete unrelated operator reports.
4. SMTP `RCPT TO` for an unknown `@temply.top` address returns `550`.
5. With a disposable guest session, API inbox creation for `abuse` and `postmaster` on `temply.top` each returns HTTP `409` with `RESERVED_ADDRESS`. Revoke the session and remove its cookie/credential artifacts.

Gate 5B does not pass if any reserved address routes through guest storage, fails to create its alert, or can be allocated by a guest.

## Phase 6 operator-alert cadence

The operator checks the pending-alert reader and SMTP alert log at least twice each day, with no interval longer than 12 hours. At each check, also review the Phase 6 health/queue/backup/disk signals. Report new operator mail or any same-day threshold breach to the owner that day; acknowledge an operator alert only after review and action. Record timestamps, pending-alert counts by mailbox, and actions taken, without including sender, subject, or message content. The message-retention service removes live operator mail after 24 hours, so the twice-daily check leaves time to review it.

## Alert-route verdict

The proposed RED route satisfies the runbook's same-day alert requirement when RED performs these checks at least twice daily and sends any alert or threshold breach to the owner on the same day. The mechanism is human-mediated through the protected local database/log and the operator's report; it does not provide an automatic off-server push notification. Keep the cutover gate closed unless the assigned operator, check cadence, and owner reporting channel are confirmed in the execution window plan.

## Gate 5C review — 2026-12-04

**Review verdict: PASS based on the operator's supplied evidence.** MX `10 mail.temply.top` was published at 15:33 UTC with TTL 600. Authoritative and public DNS checks reported the expected MX/A records, no AAAA, one strict receive-only SPF record, DMARC `p=reject`, and the approved CAA. For the authoritative rerun, one Gmail-origin and one Outlook-origin synthetic message each produced an exact 0→1 inbox count, a processed ingress job on attempt 1, an inbox-visible message, and subsequent revocation/410 with no live test messages. The final 19:02 UTC snapshot reported healthy web/API, only approved public bindings, drained queues/no dead letters, a verified backup, and tempDesign stopped with volumes intact. Two additional owner demo messages were delivered exactly once and cleaned up.

**Evidence limitation:** the application does not preserve raw headers or expose `Authentication-Results`, `Received-SPF`, or Message-ID. Sender and envelope domains were observed as `gmail.com` and `outlook.com`, and the operator reports that the test sends came from those providers. This supports the operational delivery test, but SPF/DKIM/DMARC authentication of those specific messages was not verified. Do not describe sender-domain authentication as verified. Temply's own DNS SPF/DMARC policy was checked separately. Header retention/authentication is an optional next-release decision, not a retroactive change to r2.

**Phase 6:** begin the seven-full-day observation after the final synthetic demo cleanup. Record the exact observation start timestamp in UTC; do not count the 19:02 snapshot as start if tests were still being sent afterward. Keep admin and push disabled and tempDesign stopped/intact. Record daily queue depth/age and dead letters, SMTP 4xx/5xx, web/API health, CPU/RAM/disk, backup success/checksum, and the assigned twice-daily operator-mail alert check. Same-day escalation thresholds remain queue depth >50 sustained, disk >80%, any backup failure, or any data-loss signal. Retirement remains separately gated on seven healthy days and explicit owner approval. The pg_hba loopback-trust item remains separate hardening work.
