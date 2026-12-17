# Unit 20 — secured operations API

## Goal

Expose aggregate operations data and auditable domain controls through a separate admin authorization boundary.

## Design and implementation

Verify short-lived RS256 or ES256 assertions from a configured identity provider with a dedicated issuer, audience, JWKS endpoint and MFA claim. Apply viewer and operator roles. Require the admin origin on mutations. Report aggregate queue, inbox and domain state and audit changes transactionally. The API registers no admin routes until the identity configuration is complete. An identity-aware reverse proxy supplies a verified access assertion to the separate console.

## Verification

- Local signed test assertions cover signature, issuer, audience, expiration, MFA, roles, origin and isolation from guest authentication.
- Check aggregate-only responses and audited domain changes on disposable PostgreSQL.
- Live identity provider and reverse-proxy wiring require staging configuration and explicit approval.
