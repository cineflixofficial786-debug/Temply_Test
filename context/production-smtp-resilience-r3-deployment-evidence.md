# Production SMTP resilience r3 — operator-reported evidence

Report received 2026-12-17 (PKT). The owner approved r3 and the operator reports deployment completed without rollback. The server log `~/prod-r3.log` was not available to inspect from this workstation; the evidence below is attributed to the operator report.

## Deployment and checks

- Baseline r2 SMTP restart count: 34. Rollback tag `prod-r2-rollback-20261215` was captured from the running production image.
- Phase 1 passed: archive checksum and forbidden-path scan; production close-logging false; public bindings matched the reviewed model.
- Phase 2 passed: certificate-sync timer stopped for the change; its environment was backed up root-only; release directory pin replaced and release tag added; r3 image reported ARM64.
- Phase 3 passed: only SMTP was recreated; r3 restart count was 0; external STARTTLS verification exited 0; other production containers were unchanged; certificate-sync timer restarted and polled without recreating SMTP.
- Phase 4 controlled invalid STARTTLS probe passed: `smtp_connection_error_dropped` delta +2 with `ERR_SSL_WRONG_VERSION_NUMBER`; `smtp_listener_error` delta 0; per-close event delta 0; restart count unchanged.
- The 5- and 15-minute checkpoints passed. The four-hour public health check was healthy.

## Signed-in recurrence report

At `2026-12-17 01:36 PKT`, approximately 23 hours after deployment, the signed-in report showed: SMTP restart count 0; 20 bad connections logged and dropped; listener errors 0; per-close diagnostic events 0; queue 0 pending / 0 dead; web and API healthy; certificate-sync timer enabled and active; bindings remained 25/80/443. The owner accepted this as meeting the recurrence bar one hour early and declared the recurrence **RESOLVED**.

The report was appended to `~/prod-r3.log` on the VPS. That file was not inspected from this workstation, so these values remain attributed to the operator report. Continue the separate seven-day production observation and keep tempDesign retirement behind its separate approval.

Production changes beyond the approved r3 deployment, DNS, and tempDesign retirement remain separately gated. Admin and push remain off per the deployment scope.
