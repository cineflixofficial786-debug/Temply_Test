# Temply

The workspace contains separate Expo Router projects for React Native Web and for native Android/iOS, alongside the shared API and the separate admin entry point. See `context/readiness-report.md` for verification and release gates and `context/progress-tracker.md` for unit status.

## Local development

Use Node 24.3+ and npm 11. Install from the root with `npm ci --ignore-scripts`. Run `npm run lint`, `npm run typecheck` and `npm test` to verify the workspace.

| Command | Result |
|---|---|
| `npm run dev:web` / `npm run build:web` | Run Expo Web or generate static HTML under `apps/web/dist` |
| `npm run preview:web` | Serve the static export on loopback and forward `/api/v1` to the local API |
| `npm run dev:mobile` | Start the separate native Expo project |
| `npm run bundle:android -w @temply/mobile` | Generate an Android JavaScript bundle |
| `npm run bundle:ios -w @temply/mobile` | Generate an iOS JavaScript bundle |
| `npm run dev:api` | Start the API on loopback with `DATABASE_URL` and the environment in `.env.example` |
| `npm run dev:smtp` | Start the receive-only development SMTP listener on `127.0.0.1:2525` |
| `npm run dev:worker` | Process real local SMTP jobs and write allowed attachment bytes to the private directory |
| `npm run dev:retention` | Purge logically deleted and expired data from the configured local database and private directory |
| `npm run dev:admin` | Start the separate console. Requests require the configured identity gateway and signed admin assertion |
| `npm run test:restore` | Verify PostgreSQL and private attachment restore in a disposable cluster |

On a disposable PostgreSQL database, set `DATABASE_URL` and run `npm run db:migrate -w @temply/api` before exercising the API. `npm run test:integration` creates and stops its own local test cluster. Set `TEMPLY_POSTGRES_BIN` to the PostgreSQL `bin` directory if `initdb` and `pg_ctl` are outside `PATH`. The integration run requires permission to bind ephemeral loopback ports. The static export and mobile JS bundles are separate from signed binaries and external-delivery verification.

For the complete browser loop, build the web export and run `npm run test:web:integration` with Microsoft Edge installed. For manual local testing, enable a receiving `.test` domain in the disposable database, start the API, SMTP listener and mail worker, then run the preview. The default `TEMPLY_WEB_ORIGIN` is `http://localhost:8081`. Test senders connect to `127.0.0.1:2525` and use the address shown in the inbox.

For native development, set `EXPO_PUBLIC_TEMPLY_API_URL` to the device-reachable origin of the same API before starting Expo. Native release builds require HTTPS. Supply the final platform identifiers before signing an Android or iOS release.

The deployment configuration and the migration, restore, and rollback procedure are in `infrastructure/` and `context/deployment-operations.md`.

## Context handoff

The original handoff extended the supplied Six-File Context System with API, email, mobile, security, deployment, QA, research, and build planning. The source audit identified a separately archived Vite utility prototype and recorded its baseline in `context/audit-baseline.md`. The V7 HTML, tokens, CSS, motion scripts, and assets in the design kit remain the landing source of truth. Earlier utility references are provisional. The decision log records current provider research separately from the historical Claude report.

### Install the original handoff into another checkout
Extract into a temporary folder, merge AGENTS.md into the existing repository root, copy context and design folders, then use START-CODEX.md. Preserve existing docs and uncommitted code. Context build plan is a proposed dependency backlog; Codex writes per-unit specs just before implementation, rather than precommitting to unverified architecture. Keep original reference immutable; record authorized changes separately.

## Expo architecture

`apps/web` and `apps/mobile` can build independently. The web app uses Expo Router and React Native Web with a dedicated V7 DOM route. The mobile app uses Expo Router and React Native for Android and iOS. Both consume the centralized API. Admin has a separate application and authorization boundary. See `context/expo-web-context.md`.
