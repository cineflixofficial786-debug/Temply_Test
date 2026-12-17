# Temply — Codex repository instructions
Read these context files in order before implementing or changing architecture. Read applicable existing nested AGENTS.md files too; reconcile conflicts explicitly, never silently overwrite existing user work.
1. `context/project-overview.md`
2. `context/architecture.md`
3. `context/ui-context.md`
4. `context/code-standards.md`
5. `context/ai-workflow-rules.md`
6. `context/progress-tracker.md`
Then read `context/email-infrastructure.md`, `context/api-data-contracts.md`, `context/mobile-context.md`, `context/security-privacy.md`, `context/deployment-operations.md`, `context/testing-acceptance.md`, `context/decisions-and-research.md` and `context/build-plan.md`. For landing work, read `design/Temply-Design-Kit-V7/CODEX.md`, `implementation/COMPONENTS.md` and `qa/ACCEPTANCE.md` within that kit and render the original HTML.

**Mission:** deliver real receive-only temporary email on Expo / React Native Web, native Expo Android/iOS, and a secure admin console using one backend. Approved V7 landing is immutable reference. Utility and native/admin screen designs are not equivalently approved. Use existing Claude code when suitable. Audit before installing or migrating. No production DNS/server/payment/store actions without approval.

**Execution:** choose one dependency-ready unit, specify measurable acceptance, implement, run tests, diagnose, fix, retest, review, update progress-tracker, then continue. Mark blocked work honestly and move to independent units. Do not claim mock delivery, screenshot parity, physical-device tests or deployments as verified without evidence. Stop on exhausted tools/session budget or no unblocked work; write a resumable checkpoint. Update affected context files if an authorized scope/architecture/standard changes. Never override explicit user instructions or relax security to pass tests.

## Mandatory frontend architecture — user approved
Read `context/expo-web-context.md` before any frontend or workspace task. Both `apps/web` and `apps/mobile` are separate Expo Router + TypeScript applications. Web uses React Native Web; mobile uses genuine React Native for Android/iOS. Next.js is superseded as the target framework; audit and migrate existing code safely, never delete it blindly. Web-only React DOM/CSS/GSAP/Lenis components are explicitly permitted for exact V7 parity. Share suitable UI, contracts, tokens, hooks and API client through packages. Keep `apps/api` and `apps/admin` separate. The current Expo requirement overrides all historical framework suggestions, including nested design-kit instructions. Verify actual builds independently; do not call the context package a built application.
