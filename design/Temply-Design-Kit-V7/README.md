# Temply design system & Codex handoff — V7.0

**Status:** V7 landing design approved. This package is a reproducible design reference, not a completed production migration.

## Source-of-truth hierarchy
1. `reference/Temply-Landing-V7.html` — exact approved file, including embedded artwork, video, CSS and motion scripts. Open it directly before implementing anything.
2. `reference/Temply-V7-1440-steps.png` and `reference/Temply-V7-390-steps.png` — existing sampled reference screenshots.
3. `implementation/landing-reference.css` — seven original style blocks, in cascade order; the original HTML still controls placement and precedence.
4. `implementation/css-declaration-index.csv` — selector, media condition, declaration and priority inventory. Use this for exact component measurements rather than rounding to a generic spacing system.
5. `tokens/temply.tokens.json`, `temply.tokens.ts`, `landing.css` — portable tokens and selected component/motion values. Not all CSS is reducible to global tokens.
6. `assets/` — SVG logo variants, product video and preview; asset hashes provided.
7. `reference/web-app-earlier-design-kit.html` and `tokens/web-app-legacy.css` — earlier Temp Mail-style utility design. These are a separate reference, not the final landing-page design. Native app and admin UI still require their own approval.

Read `CODEX.md` first, then `implementation/COMPONENTS.md` and `qa/ACCEPTANCE.md`.

## Important distinctions
The approved landing actually uses Georgia/Times serif headings and system sans-serif UI, not the earlier proposed Plus Jakarta Sans/Inter combination. Retain this distinction. The landing has dark sections within a warm light page; do not invent a global dark-mode switch. The earlier app design proposes light/dark themes separately. The SVG artwork is traced from the raster brand sheet, not a designer's master vector. The video and mail interactions are simulations. Do not ship demo addresses or promises as real service behavior.

No hosting, DNS, backend or payment changes were performed. A pixel-identical result cannot be guaranteed without running the acceptance checks against the actual implementation.
