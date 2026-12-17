# Unit 18 — push registration and dispatch

## Goal

Register owner-scoped native devices and queue a generic notification only after a real message commits. Handle Expo tickets and receipts with retries and invalid-token removal.

## Design and implementation

Separate device records and durable push jobs in PostgreSQL. Use the native guest credential for all device operations. Enqueue a device job from a committed message event and recheck the device, session and inbox at dispatch. Send only a generic notification and IDs for authorized navigation. Require explicit outbound enablement and an Expo access token in the worker. Keep the provider transport injectable for local tests.

## Dependencies and verification

- Unit 10 committed inbox events.
- Verify native device registration ownership, web denial, event enqueue, generic payload, receipts, retry and invalid token cleanup on local PostgreSQL.
- Use a controlled local transport for unit and integration evidence. Configured physical devices and provider delivery remain Unit 19 and 25 gates.
