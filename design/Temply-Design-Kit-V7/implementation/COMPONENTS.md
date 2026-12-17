# Component and motion inventory

All selectors below refer to actual V7 HTML. CSS declaration index is the exact value lookup; original file is the complete executable baseline. The five extracted behavior scripts are reference code, not drop-in React hooks. Preserve original DOM order.

| Component | Selector / anchor | Required appearance and behavior |
|---|---|---|
| Announcement and navigation | `.top`, `nav`, `.logo`, `.seg`, `.links`, `.pill` | Compact sticky nav with logo, segmented links, CTA and mobile menu; dismissible announcement; hides on down-scroll, returns on up-scroll; active pill follows section. First-visit intro uses localStorage `temply-intro`, removes after 820ms. |
| Hero | `#hero`, `.mail-flow`, `.flow-art`, `.flow-hub` | Original V3 text and layout; flowing SVG text paths, colored ribbon and notification companion. Keep 420×174 compact SVG vs 1440×250 desktop paths (≤600px). Use reference path strings and update on resize. |
| Mobile showcase | `#how`, `.stage`, `.lanes`, `.phone2`, `.floating-note` | Deep background, three icon lanes (50s / reverse 58s / 44s), phone 322×655 desktop, native-style simulated inbox, notifications and dynamic message count. Preserve responsive scaling and edge fades. |
| Product film | `#product-film`, `.film-frame video` | Dark indigo section after phone showcase, original 32-second film, poster, inline muted loop; controls retained. Visibility threshold 45%; pause away, resume back, respect manual pause and reduced motion; reversible scale .91–1, y 30–0px, opacity .5–1. |
| Interactive inbox | `#demo`, `#load`, `#sample-mail`, `#empty`, `#v7-second` | Browser chrome, address, copy, load/reset sample, simulated messages, status feedback; 30-minute demo countdown, extend 5 min, animated progress. Initial automatic arrival after 1700ms in view; second 2400ms after first. No real email requests. |
| Three-step walkthrough | `#steps`, `.how-pin`, `.how-nav`, `.how-card`, `.st` | Generate/Copy/Receive, pinned scroll sequence both directions; active tab and content synchronized. At ≤900px use 300svh section and 100svh pin; ≤560px tighter card; ≤650px viewport height compact layout. Manual selection retained; reduced motion uses unpinned section. |
| Inbox features | `#easy`, `.easy-demo`, `.dm`, `.ef` | Four previews: copy address, copy code, attachments, timer; selected panels animate and sticky preview stays in context. Active feature changes on scroll where supported; manual controls remain. |
| Audience selector | `#foryou`, `#audience` | Three audience options update title, description and sample visual. |
| Sample deck | `#check`, `.deck`, `.vc`, `#next-card` | Four sample cards, three visible in stacked p0/p1/p2 positions; next rotates order. Front lifts on hover, rear cards fan out. Touch uses next button. |
| Scenarios | `#scenarios`, `.reviews .rv` | Six pastel cards, varied tilts, icon and link movement on hover, staggered scroll reveal, functional demo/feature links. |
| FAQ | `#faq`, `.faq-q`, `.faq-a` | Accordion and chat answer panel, simulated typing delay 450ms; preserve mobile behavior and keyboard access. |
| Final CTA and footer | `.final2`, `.foot2`, `.brand-end` | Branded closing section, original CTA, product navigation and scalable large reversed wordmark. |

## Timeline details
- Mobile: reset to waiting / 0 messages; 900ms receive Northwind verification message; 2800ms code-ready toast; 5200ms receive Storefront attachment / 2 messages; 7600ms inbox updated; 10800ms repeat while visible. Pause/reset off-screen. Reference uses shorter timings in reduced motion; production migration should avoid repeated automatic motion in reduced-motion mode and disclose this accessibility fix.
- Steps: reveal individual elements over 450ms; generated address at 800ms, stickers 1150ms onward; copy at 800ms, paste at 1500ms; receive at 850ms, code at 1150ms, copy at 1900ms. Cancel outstanding animations on step exit; replay on reentry. Preserve SVG cursor and press states.
- Heading reveals: 800ms with 45ms word stagger; ScrollTrigger at top 88%; phone entrance 1100ms; scenario cards 650ms / 80ms stagger; CTA expands from button bounds to viewport in 600ms before navigation.
- Source scripts: 05 main flow, navigation and interactions; 06 GSAP/Lenis, FAQ and launch; 07 mobile sequence; 08 staged walkthrough; 09 film, live inbox, scenario/deck behavior. Some old handlers are overwritten by later scripts; port effective behavior only.

## Responsive and accessibility
Do not replace exact breakpoints with Tailwind defaults. Source media queries include 560, 600, 900, 901 and 1100px plus 650px height. Check short phone screens, sticky section clipping, native scroll and reverse direction. Preserve readable headings, selectable address, visible focus, ARIA state, semantic links/buttons, reduced-motion and muted film playback. Keep demo labels honest. The reference includes unfinished edge cases: timer reaches zero without full expiry flow; exact demo controls and mobile native app are not production features. Log improvements separately rather than silently changing approved design.
