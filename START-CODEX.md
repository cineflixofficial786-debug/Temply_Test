# Start Codex
Open the existing Claude Temply repository in Codex. Copy this bundle’s `context/` and `design/` folders into the repo root; merge `AGENTS.md` with existing instructions rather than overwriting user work. Do not replace existing application source. Read all files referenced in AGENTS.md.

## First prompt
Read AGENTS.md and every required context file. Audit the existing Temply repository and render the approved V7 design reference. Record actual implementation state, baseline test results and decisions in context/progress-tracker.md. Create scoped specs for dependency-ready units using context/build-plan.md. Start the highest-priority unblocked unit and run the implement–test–fix–retest–review–document loop. Continue independent units until blocked or session limits. Preserve V7, build real temporary email in separate apps/web (Expo Router + React Native Web) and apps/mobile (Expo Router + React Native Android/iOS), shared backend and lightweight admin. No production changes without approval. Do not merely write a plan.

## Resume prompt
Read AGENTS.md, context/progress-tracker.md and relevant specs. Inspect Git changes and outstanding test failures. Continue the highest-priority unblocked unit; do not restart or duplicate verified work. Update tracker and context before ending.

Mandatory: read context/expo-web-context.md; supersede legacy Next.js guidance, safely migrate existing code if applicable, establish independent Expo build commands and use web-only DOM/CSS/GSAP for V7. Do not collapse web and mobile into one app folder. Continue the full build plan, not just the landing page.
