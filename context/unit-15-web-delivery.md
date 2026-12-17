# Unit 15 — real Expo Web inbox

## Goal

Wire the web utility to the centralized API. Verify a real message issued over local SMTP appears in the browser inbox, can be read and downloaded, and is removed through the authorized API.

## Design and implementation

Use the shared client and mailbox hooks for client-only session bootstrap, server-time countdown, address actions, message access and pagination. Use SSE hints and an active-tab polling fallback. Proxy the API from a loopback static preview to exercise the same-origin cookie contract and SSE. Use a sandboxed formatted reader, explicit clipboard actions and forced downloads. V7's marketing route stays independent.

## Dependencies and verification

- Units 08–11 and 14, with retention enabled for the tested stack.
- Run the production web export and the real loopback browser-to-API-to-SMTP-to-worker flow against disposable PostgreSQL.
- Verify cookie isolation, direct reload, live arrival, reader, OTP, download and confirmed deletion. Observe no private data in static output.
- External MX and deployment remain later gates.
