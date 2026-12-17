# Unit 11 — shared API contracts and client

## Goal

Use the same validated REST shapes and request methods on Expo Web and native. Keep browser cookies and native bearer storage separate.

## Design and implementation

Put API response schemas and inferred TypeScript types in `packages/contracts`, input constraints in `packages/validation`, and JSON/binary transport in `packages/api-client`. Validate responses before exposing them to either UI. Keep the fetch implementation and native credential storage injectable. Use same-origin browser requests and explicit native API origin. Keep locked or revoked credentials out of URLs, client logs and persistent UI state.

## Dependencies and verification

- Units 05, 08 and 10 for endpoint and event shapes.
- Verify web cookie requests and native issue/restore/revoke, input and response rejection, bounded pagination, attachment transport and abort behavior.
- Confirm the API uses the shared address validation boundary and both Expo builds can resolve the packages when their utility routes adopt them.
