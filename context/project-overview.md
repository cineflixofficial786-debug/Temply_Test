# Project overview
Temply — Temporary Email. Made Simple. — is a privacy-conscious, receive-only temporary email product for people who need short-lived non-sensitive mailboxes and developers testing their own services. It includes a separately approved animated marketing landing page, a functional Temp Mail-style Expo/React Native Web website, a separate genuine React Native/Expo Android and iOS app, shared API and a lightweight admin console. Initial audience: fewer than 150 users; existing Oracle VPS: 2 CPU cores, 12 GB RAM. Existing Claude repository must be audited; actual implementation state is unknown.

## Goals
1. Create a working address without mandatory account registration; copy in one action.
2. Receive a real external SMTP message, persist to correct inbox and display it on an authorized client.
3. Read safe text/HTML, copy contextually detected OTP, download allowed attachments, delete messages and expire server-side.
4. Match approved V7 landing in stable screenshot comparisons and motion tests; support desktop, tablet and phones.
5. Build both native targets from one Expo codebase with secure session restoration and push notification integration.
6. Operate with minimal recurring infrastructure costs and verifiable isolation between inbox owners.

## Core flow
Open marketing page → CTA opens functional tool → guest session creates inbox → copy address → use only on a service accepting disposable mail → receive actual message → live update or refresh → open/copy code or access safe attachment → delete or expire. Native app follows same lifecycle; push tap restores session and rechecks authorization. Separate devices do not automatically share guest inboxes.

## Scope
- Marketing: exact V7 layout, video, motion, simulated demo isolated from real service.
- Web: dark header and centered generator, Copy/Refresh/Change/Delete row, Sender/Subject/View inbox, responsive reader, domain selection, expiry, light/dark/system themes, QR if feasible, accessible state feedback, original supporting content.
- Mobile: native home/inbox/detail, change/domain, expiry, attachment, settings, notifications; Android/iOS from one codebase.
- Backend: guest auth, domains, addresses, messages, attachments, live events, retention, abuse limits, admin metrics, durable ingress.
- Admin: strong authentication, domain/queue/health/retention controls, aggregate telemetry and audit logs.

## Out of scope for MVP
Outbound sending/replies, virtual numbers/SMS, Chrome extension, paid subscription checkout, ad network, AI email processing, public inbox lookup, disposable-domain restriction evasion, enterprise multi-tenancy, unnecessary Kubernetes/microservices. Optional accounts, multiple inboxes and cross-device pairing are deferred unless existing approved code establishes scope. No fabricated trust claims or store links.

## Success criteria
An authorized external test email is received end to end; a second session cannot read it or its attachment; expiry is enforced by server and cleanup verified; web and native builds/tests run; push works on configured physical devices; visual and motion checks pass; staging deployment and restore are verified before production claims. Distinguish local readiness from live verification.

**Confirmed frontend requirement:** separate `apps/web` and `apps/mobile`, both Expo Router + TypeScript; shared platform-compatible packages and a single backend. The website includes approved V7 marketing and real inbox routes. No new Next.js frontend; safely migrate existing code if present.
