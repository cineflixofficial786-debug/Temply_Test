# Unit 02 — local workspace and database

## Goal

Run independent Expo web and native commands from one reproducible npm workspace. Provide runnable API health checks on real PostgreSQL and a closed admin development entry point until authorization is implemented.

## Design and implementation

Keep separate manifests, app configuration and route roots. Web exports static HTML and starts on React Native Web. Native exports Android/iOS JS bundles from native components. Share the first portable brand tokens across both apps. The archived Vite baseline remains available under .local until the utility migration. API readiness reports only a binary status. Use a fresh, SCRAM-authenticated loopback PostgreSQL cluster for local smoke tests. No release identifiers are set by default.

## Dependencies and verification

- Unit 01 decisions, Node 24, npm 11, and PostgreSQL 18.
- Resolve dependencies from the SDK 58 template and prove frozen install with the root lockfile.
- Run npm lint, typecheck and tests. Inspect versions and shared React resolution.
- Export web, Android and iOS independently. Check index and inbox HTML and inbox noindex metadata.
- Start the real API against an isolated PostgreSQL cluster, check readiness and shutdown.
- Record hardware, compilation and Expo Doctor gaps separately from Metro bundle evidence.

## Evidence (2026-11-28)

- Resolved Expo 58.1.0, Router 58.0.33, React/React DOM 19.3.0, React Native 0.88.1, React Native Web 0.21.4 and TypeScript 6.0.3. `npm ls` showed a shared React instance. Expo Doctor passed 20 of 20 checks from each app directory.
- `expo export --platform web` generated index, inbox, sitemap and not-found HTML. Android and iOS `expo export` produced separate Hermes bytecode files and metadata. These are JS exports. Native compilation, installation and physical-device validation are separate gates.
- `node scripts/test-local-database.mjs` verified a fresh PostgreSQL 18.4 database with SCRAM on an ephemeral loopback port and an actual HTTP 200 readiness response. Windows required a temporary password file for initdb, a longer initialization timeout, and detached pg_ctl output. The sandbox denied the PostgreSQL bind, so the loopback smoke test ran with approval and stopped its own database afterward.
- Unit checks verified API health behavior and passed lint and TypeScript before the final dependency-advisory refresh. The final lockfile and web metadata checks are recorded in the progress tracker.
