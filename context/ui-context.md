# UI context
## Authority
Approved V7 HTML is the exact landing source, including CSS cascade and behavior. The earlier Temp Mail-style utility is a reference, not a final native/admin design. Keep systems separate; no global landing dark-mode control. Use SVG traces included in kit, compare with original; not designer master vectors.
## Named color tokens
| Token | Value | Scope |
|---|---|---|
| `--landing-background` | `#F6F5F1` | landing |
| `--landing-ink` | `#1C1A3B` | landing |
| `--landing-primary` | `#5B4BFF` | landing |
| `--landing-muted` | `#5A5770` | landing |
| `--landing-lavenderSurface` | `#E9E3FA` | landing |
| `--landing-deep` | `#0F0E22` | landing |
| `--landing-band` | `#1C1A3B` | landing |
| `--landing-paleIndigo` | `#CFC6FF` | landing |
| `--landing-pink` | `#FFBCF2` | landing |
| `--landing-lavender` | `#F0D7FF` | landing |
| `--landing-sun` | `#FFA946` | landing |
| `--landing-white` | `#FFFFFF` | landing |
| `--landing-paper` | `#FFFDF9` | landing |
| `--landing-line` | `#D9D6CC` | landing |
| `--landing-primaryBorder` | `#241C81` | landing |
| `--landing-success` | `#1E7A4C` | landing |
| `--app-light-primary` | `#5B4BFF` | app-light |
| `--app-light-primaryHover` | `#4939E8` | app-light |
| `--app-light-ink` | `#1C1A3B` | app-light |
| `--app-light-background` | `#F6F5F1` | app-light |
| `--app-light-surface` | `#FFFFFF` | app-light |
| `--app-light-neutral` | `#E3E0D6` | app-light |
| `--app-light-muted` | `#5A5770` | app-light |
| `--app-light-line` | `#D9D6CC` | app-light |
| `--app-light-control` | `#5A5770` | app-light |
| `--app-light-success` | `#1E7A4C` | app-light |
| `--app-light-warning` | `#8A5A00` | app-light |
| `--app-light-error` | `#B42318` | app-light |
| `--app-light-info` | `#1E5BB8` | app-light |
| `--app-light-link` | `#5B4BFF` | app-light |
| `--app-dark-background` | `#0F0E22` | app-dark |
| `--app-dark-surface` | `#1C1A3B` | app-dark |
| `--app-dark-neutral` | `#2A2753` | app-dark |
| `--app-dark-ink` | `#F6F5F1` | app-dark |
| `--app-dark-muted` | `#A7A3C2` | app-dark |
| `--app-dark-line` | `#2F2C56` | app-dark |
| `--app-dark-control` | `#6F6A96` | app-dark |
| `--app-dark-link` | `#8B82FF` | app-dark |
| `--app-dark-success` | `#5FD39A` | app-dark |
| `--app-dark-warning` | `#F5C451` | app-dark |
| `--app-dark-error` | `#FF8A80` | app-dark |
| `--app-dark-info` | `#8FB4FF` | app-dark |

Use the kit’s actual variable names/cascade for landing; the table gives portable semantic aliases. Use `tokens/temply.tokens.json`, `.ts`, `landing.css`, `web-app-legacy.css`. No arbitrary hex in new UI; exact reference literals are permitted when porting. Validate contrast, especially dark links and functional borders.
## Typography and geometry
Landing: Georgia/Times New Roman serif, system sans body, monospace code. Hero clamp(52px,8.2vw,112px); small clamp(46px,12vw,62px); section headings clamp(46px,6.5vw,92px). Preserve original line height, italic emphasis and text wrapping. Wrap 1200px, gutter 16px, nav top 12px; phone 322×655; radius button 12, small 10, nav 14, phone 54/44, section 48, film frame 22. Exact CSS overrides take precedence.
App provisional: Plus Jakarta Sans headings, Inter UI, JetBrains Mono/code; spacing 4/8/12/16/24/32/48, radius 12, touch target 44px. Use accessible fallbacks and validate on physical devices. Lucide-style outline icons, consistent stroke; use 16/20/24px in app as a provisional convention, landing uses exact source sizes.
## Layout and components
Landing: original sticky nav, hero, phone showcase, film, demo, pinned steps, features, audience, deck, scenarios, FAQ, CTA, footer. See kit component manifest. Breakpoints ≤560, ≤600, ≤900, ≥901, ≤1100 and height ≤650; preserve source media rules. Mobile steps 300svh and pin 100svh; reduced motion unpins.
Utility: dark header/centered generator, four equal Copy/Refresh/Change/Delete actions, Sender/Subject/View inbox with empty/populated/loading/offline/expired states, separate reader; mobile stacked rows, no permanent sidebar. Modals desktop, bottom sheet when appropriate on mobile. Primary Copy, destructive Delete with confirmation. Native home/inbox/details/settings use shared tokens and native navigation; admin pragmatic protected tables/status.
## Motion
Use actual V7 scripts and timings: heading 800ms/45ms stagger, phone loop 10800ms (900/2800/5200/7600), video threshold .45, demo arrivals 1700ms then 2400ms, demo lifetime 1800s extend 300s (not production policy), step 450ms, deck next 520ms, scenario 650ms/80ms stagger, CTA 600ms. Preserve reversible scroll, video pause/resume, manual interaction, keyboard/touch and reduced motion. Source behavior wins over approximate summary; test effective cascade.
## Visual verification
Render same browser/OS/DPR and equivalent animation states. Suggested target ±2 CSS px geometry and ≤1% differing stabilized pixels, not achieved results. Capture each section and actual motion tests. Preserve original assets and notices.

## Expo implementation boundary
Website lives in `apps/web` using Expo Router and React Native Web. Use web-specific React DOM, exact V7 CSS, SVG, video, GSAP and Lenis for the marketing route. Preserve semantic HTML and static-render safety. Utility components may use React Native Web primitives and platform-specific DOM for accessible table/email rendering. `apps/mobile` uses native components and shared tokens; do not import landing CSS or DOM libraries. Keep V7 reference unchanged.
