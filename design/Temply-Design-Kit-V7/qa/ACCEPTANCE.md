# Acceptance checklist — run on target implementation

Existing screenshots are sampled V7 images, not a complete visual regression suite. Generate fresh reference screenshots from the bundled HTML on the same browser/OS/device pixel ratio as the implementation. Freeze animations at matching states; otherwise random timing and font rasterization will create false diffs.

## Visual checks
- Test at 1440×900, 1280×800, 1024×768, 768×1024, 390×844, 360×640; also landscape mobile. Compare every section, not only the hero.
- Match geometry, text wrapping, typography, color, radius, shadows, artwork, section order and asset crops. Check 1× and 2× display density. Suggested initial tolerance: important bounding boxes ±2 CSS px, screenshot differing pixels ≤1% for stabilized states (adjust only with documented reasons). These are proposed QA targets, not achieved test results.
- No horizontal overflow, clipping, inaccessible controls, broken links/assets, console errors or hydration warnings.

## Behavior checks
- Announcement close, first-visit intro, responsive nav, scroll-aware active links, CTA navigation including modifier clicks.
- Hero SVG path movement and mobile adaptation; no animation updates when offscreen where applicable.
- Phone loop states: waiting, first mail, code, second mail, inbox updated, repeat. Verify timestamps and counters, offscreen pause.
- Film loads, plays muted inline in view, pauses offscreen, resumes on return, respects manual pause and reduced motion. Test browser autoplay policy on actual iOS/Android.
- Demo address and OTP copy (HTTPS or localhost), arrival ordering, count, timer, extend, load/reset, keyboard feedback. No real mail or private data.
- Steps advance 0→1→2 and reverse 2→1→0; manual tabs work; each sequence replays; no stale timer updates after rapid scrolling.
- Features, audience controls, sample deck next cycle, hover fan/lift, six scenario links, FAQ, footer links.
- Reduced motion: no forced autoplay or sticky scroll trap; all text and controls usable. Keyboard-only navigation and screen-reader labels; verify contrast against WCAG target. No hover-only required actions.
- Physical Safari iOS and Chrome Android checks, not just emulation.

## Evidence required
Record commit SHA, browser/version, OS, viewport, DPR, screenshot baseline and output, visual diff, test result and remaining deviations. Run production build, lint, typecheck and automated tests. Do not mark a check passed unless executed. No target code has been built/tested by this handoff package.
