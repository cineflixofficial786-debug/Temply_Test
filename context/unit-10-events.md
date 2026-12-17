# Unit 10 — authorized inbox events

## Goal

Deliver committed inbox and message updates to authorized clients over SSE, with reconnect cursors and resource limits.

## Design and implementation

Record minimal event descriptors transactionally in PostgreSQL using the same database writes that create or change messages and revoke inboxes. Stream hints only to the currently authorized inbox owner. Recheck credential and expiry during the stream, close on expiry/revocation and backpressure, and bound connections per session and process. Use a bounded database polling interval, keepalive records and last-event cursors. A ready event tells consumers to reconcile their inbox state.

## Dependencies and verification

- Unit 08 message authorization and persistence. Unit 09 retention removes events from released inbox reservations.
- Verify committed events on a real HTTP stream, replay after reconnect, no cross-session data, closure/revocation, and connection limits.
- Events carry IDs and types only. Database state remains authoritative for clients.
