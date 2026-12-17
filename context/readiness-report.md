# Temply readiness report

Verified on 2026-11-29 in the Windows workspace. Status is **local integration verified, staging gated**. See `progress-tracker.md` for the unit-by-unit record. The working folder has no Git metadata. The original Claude Vite archive and approved V7 design kit were preserved. The workspace implements Expo Router web and native apps with independent builds, one API, one PostgreSQL database, and a separate admin console.

## Verified locally

| Boundary | Evidence |
|---|---|
| Landing | Independent Expo static export. V7 comparison against the original HTML in Edge 158, with 117 captures at each of two pixel densities and nine viewports. Identical measured geometry, film and poster bytes. The maximum changed area after a one-step channel tolerance was 0.663% at DPR 1 and 0.358% at DPR 2. Raw maxima were 6.83% and 7.70%. Motion and landing demo behavior passed the focused desktop and phone-emulated suite. V7 kept the kit's CTA default. |
| Web utility | Guest address allocation, loopback SMTP through the durable queue and MIME worker, live SSE, reload and cookie restore, message reader, OTP copy, attachment byte integrity, ownership denial, and confirmed deletion passed in Edge through the local preview and Caddy. A keyboard opened and dismissed the address dialog and focus returned to the trigger. The export included no private inbox data. |
| API and mail | Real disposable PostgreSQL 18.4 and SMTP, including independent senders, restart durability, scoped access, expiration races, backpressure, deduplication, safe content, private attachment checks and physical retention cleanup. A certificate-verified loopback STARTTLS transaction reached the durable queue. |
| Mobile | Independent Android and iOS Hermes exports with native navigation, SecureStore and notification modules. Native-mode client verified real HTTP and SMTP restore, receive, read, extension and revocation. The test uses the native transport contract with isolated test storage. |
| Admin and push | Short-lived signed admin assertions, MFA, roles, same-origin mutation, aggregate status and transactional audit passed. Native-scoped push registration, notification content, delayed receipts and retry passed with an injected transport. |
| Operations | All Compose profiles passed configuration validation. Caddy validated and served the exported web routes and real API on loopback. Disposable PostgreSQL dump/restore checked attachment SHA-256 and runtime denials for DDL, audit deletion and migration mutations. |

The axe-core 4.14.1 scan reported zero violations across the four utility scenarios after correcting control group and button labels. Original and exported V7 returned identical findings for contrast on 13 elements and link differentiation on one link. Some V7 ARIA, contrast, label and video checks require human review. Evidence is in `.local/web-delivery/accessibility.json`.

## Release gates

| Area | Remaining evidence or approval |
|---|---|
| Deployment | Actual image builds, container-network and volume smoke tests, and architecture-matched images. Docker and Podman engines were unavailable on this host. Validate the full approved deployment on a disposable Compose engine before starting Unit 24. |
| External delivery | Explicit approval and access for an Oracle VPS audit, owned staging domain, certificate, authorized external sender, port 25 and staged MX changes. Compare capacity and recovery in the real hosting environment. |
| Native | Android prebuild generated the launcher and splash resources. Gradle failed during dependency resolution due to intermittent Maven Central and Google Maven DNS on the build host. No APK was produced. See `.local/android-debug-build.log` and `.local/android-debug-retry.log`. iOS native compilation requires macOS/Xcode or an approved build service. Physical-device installs, OS feature tests, live push credentials and delivery, app IDs and signing remain open. |
| Admin | Approved identity gateway, domain and MFA/roles configuration. Test spoofed headers and revoked access through the deployed gateway. |
| Privacy and accessibility | Approve actual retention, backup policy, support/privacy materials and store disclosures. Check accessibility with desktop and mobile assistive technology and run the device/browser scenario matrix. |

## Reproduce local checks

- Run `npm run lint`, `npm run typecheck`, `npm test`, `npm audit`, `npm run test:integration` and `npm run test:restore`. Set `TEMPLY_POSTGRES_BIN` when PostgreSQL tools are outside `PATH`. The SMTP suite optionally accepts a disposable self-signed certificate and key in `TEMPLY_SMTP_TEST_TLS_DIR` for `smtp.temply.test`.
- Run `npm run build:web`, `node scripts/compare-v7-static.mjs`, and `node scripts/test-v7-behavior.mjs`. Set `TEMPLY_COMPARE_DPR=2` for the second-density comparison. Reports and captures are in `.local/v7-static-diff/`, `.local/v7-static-diff-dpr2/`, and `.local/v7-behavior/`.
- Run `npm run test:web:integration`. Set `TEMPLY_CADDY_BIN` to the local Caddy executable to run against the proxy configuration. Edge screenshots and download evidence are in `.local/web-delivery/`. `TEMPLY_AXE_SOURCE` optionally points to a local `axe.min.js` and writes the browser accessibility audit to the same directory.
- Run `npm run test:native:integration` and the `bundle:android` and `bundle:ios` scripts from `@temply/mobile`. Use `mobile-context.md` to continue from bundle verification to installed-device tests.

## Resume in dependency order

1. Run the full container smoke with a disposable project and separate migration/runtime DB users. Use `deployment-operations.md` for bootstrap, restore, and rollback. Keep SMTP, admin, and push disabled during the base smoke.
2. With the approved staging scope, complete Unit 24 from outside the VPS network using the designated receiving domain and sender.
3. Continue Unit 25 independently. Reuse `.local/gradle` and resume `:app:assembleDebug` for ARM64 when the build host has stable DNS and HTTPS access to the official repositories. Continue with native device checks when devices and an approved iOS build environment are available. The local brand, signing configuration and review checklist are in `mobile-context.md`.
4. Update the readiness status only after the corresponding staging and native evidence is recorded.
