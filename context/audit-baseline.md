# Unit 00 — existing repository audit

Date: 2026-11-28 (Asia/Karachi). Workspace: `D:\University projects\5th Sem`.

## Goal and verification

Inventory the current workspace and any accessible Temply source, record Git state, run the discovered build/test commands on an isolated copy, and render the approved V7 reference. The archive and reference hashes identify the inputs because the workspace has no Git history.

## Findings

- `git status --short --branch` returned `fatal: not a git repository`. `rg --files --hidden --no-ignore` initially found the root instructions, 15 context documents, historical research, and the V7 kit. No nested `AGENTS.md`, package manifest, Next.js tree, native project, backend, admin application, mail infrastructure, or automated test configuration was present in the workspace. The bundle README confirms it was distributed separately from the source repository.
- The accessible source candidate `C:\Users\MR RED\Downloads\Temply-React.zip` contains a standalone Vite/React utility prototype, SHA-256 `27DF2C5EE3B7884849C9AD63506BAB204EAAE2C85A909A84419801C5A9D3345D`. Inspected its manifest, lockfile, entry, app, inbox, and demo controller. The app uses local demo state with browser DOM, timers, clipboard, dialogs, and a sample PDF. No Next.js, API, DB, SMTP, native project, or test/lint scripts were present. Preserve the source archive and use semantic table, generator layout, UI states, and original supporting content as migration references. The demo controller is unsuitable for production inbox state or rendering untrusted email.
- Extracted the unchanged archive into `.local/baseline/temply-react`. `npm.cmd ci --ignore-scripts --cache ../../npm-cache --fetch-retries=0` initially failed with registry DNS `ENOTFOUND`, surfaced as npm's exit-handler error. The same command with network access installed 17 packages. `npm.cmd run build` succeeded with Vite 7.3.8 (29 modules). There were no declared tests to run and no external mail to verify.
- `Get-FileHash` matched the supplied V7 SHA-256 `13D291760872F84F9C38B3F45E4046CFA444DD09609D33646A9DC6CA7A3E592B`. The first headless Edge mobile viewport screenshot clipped the wider layout window. `node scripts/capture-v7.mjs` superseded it with Playwright Core 1.65.1 and Edge 158.0.4370.45 on Windows, explicitly verifying each viewport. Captured 117 section screenshots across nine viewports at DPR 1 with reduced motion, no page errors, and document width equal to viewport width. Evidence and images are under `.local/baseline/v7/`. Target diffs, DPR 2, timed motion, full interaction and physical-device coverage remain Units 12/13 and 22 gates.
- `Temply-Anatono-handoff.zip` is a separate historical design handoff. The approved V7 kit is the implementation reference for landing. The React utility prototype is a separate source and has no bearing on V7 landing geometry or motion.
