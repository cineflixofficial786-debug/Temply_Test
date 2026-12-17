# Unit 12 — static V7 landing in Expo Web

## Goal

Render the approved V7 document at Expo Router's public root through static HTML. Keep the original reference immutable, preserve the semantic DOM and effective CSS cascade, and reproduce media bytes in the export.

## Design and implementation

Derive the trusted landing markup from the pinned V7 reference at build time. Keep style blocks in cascade order, preserve rendered SVG geometry and copy the byte-identical film and poster as local public assets. Render the reference in a web-only React DOM route with landing-scoped changes to the Expo scroll reset. Verify titles, media references, styles, geometry, and stabilized visuals. Unit 13 restores and verifies the browser-only motion and interactive demo with route lifecycle cleanup.

## Dependencies and verification

- Verified Expo Web workspace and original V7 hash from Units 00 and 02.
- Export the root and inbox directly as static pages. Leave the inbox's indexing policy intact.
- Compare original and exported structure and rendered CSS at the approved viewport sizes in the same Chromium build and DPR.
- Verify video and poster served from the export match the immutable media hashes.
- Do not mark motion QA as passed from static images.
