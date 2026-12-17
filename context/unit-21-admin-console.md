# Unit 21 — separate operations console

## Goal

Give authorized Temply operators a separate operations page with aggregate health and queue state, receiving domain controls and an audit trail.

## Design and verification

Render a small server-side console with no browser token handling. The identity-aware gateway must overwrite incoming Authorization with the authenticated short-lived assertion. The backend re-verifies it on every data request and enforces viewer/operator roles. Domain forms require the configured origin and changes are audited. Local integration uses signed disposable assertions and HTTP loopback services. Production identity integration and live access remain separate gates.
