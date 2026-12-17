# Unit 17 — native inbox and secure sessions

## Goal

Use the same real backend on native Android and iOS. Resume the guest session from SecureStore, render the address and inbox, and allow native refresh, expiry, copy, change, delete and message reading.

## Design and implementation

Provide one mailbox state above native Expo Router navigation. Use the shared runtime API client with SecureStore adapter and explicit HTTPS API origin for release builds. Reconcile on foreground/resume and while the inbox is visible. Show plain text and verification codes through native views. Use native clipboard, private temporary files and the OS share sheet for attachments. Keep email bodies out of persistent client storage.

## Dependencies and verification

- Verified Units 09, 11 and 16.
- Export Android and iOS independently with the genuine native UI and shared packages. Verify native credentials and local backend contracts without a WebView.
- Verify secure-storage configuration, native modules, offline/resume behavior and real attachment access on authorized devices when available. Distinguish bundle and API evidence from an installed-device run.
