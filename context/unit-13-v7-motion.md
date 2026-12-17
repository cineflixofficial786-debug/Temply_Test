# Unit 13 — V7 motion and marketing demo

## Goal

Restore V7's browser-only behavior in its Expo route, including the demo, product video, navigation, pinned walkthrough, features, FAQ and CTA transition. Match the reference motion and teardown behavior through route remounts.

## Design and implementation

Extract the exact embedded animation libraries and the approved behavior from the hash-pinned source. Execute behavior after hydration with scoped DOM access and ownership of browser listeners, RAF, observers, timers, GSAP animations and Lenis. Keep the original CTA URL unless a validated override is supplied. Preserve modifier navigation, and use the reduced-motion phone preview without repeated automatic choreography. Interaction stays confined to the marketing route and uses its simulated data.

## Dependencies and verification

- Unit 12 Expo static landing baseline.
- Recognize the pinned Lucide, GSAP, ScrollTrigger, SplitText and Lenis versions and retain the original notices.
- Exercise desktop and touch widths, normal and reduced motion, video visibility and manual pause, timer and sample order, scroll reversal and user controls, back navigation and cleanup. Capture timed evidence without real inbox allocation.
- Record remaining physical-browser or screen-reader gaps separately.

## Evidence

2026-11-28: `npm run build:web` generated the route with the original libraries and behavior isolated to the Expo route. `node scripts/test-v7-behavior.mjs` passed in Edge 158.0.4370.45 on Windows. The initial run found a bad FAQ test selector. The corrected check verifies the rendered answer. Timed captures from the passing run are in `.local/v7-behavior/`. The reduced-motion phone preview stays in its waiting state to avoid repeating automatic choreography.
