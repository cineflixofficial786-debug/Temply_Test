# Research Summary

This covers everything I've done so far across the temporary email market, infrastructure, customer feedback, and design. I've labeled the strength of each claim. Several points conflict across sources, and I flag those.

## 1. Scope and method

- **Competitors examined:** Temp Mail (temp-mail.org and the Temp Mail app), temp-mail.io, 10 Minute Mail, Guerrilla Mail, EmailOnDeck, YOPmail, Internxt, and AdGuard Temp Mail.
- **Sources:** search result snippets, app store and Google Play listings and aggregators, review sites, Trustpilot pages, TechRadar reviews, vendor documentation, and your two screenshots of temp-mail.org.
- **Not examined:** Tempail, TempMailo, and detailed mobile app screens. Also not examined: Mail.tm's commercial-use terms.
- **Important limit:** I can't render live sites or view screenshots of competitors, so all visual conclusions come from page text and your screenshots. Colors, spacing, and typography have not been checked against live pages.

## 2. Competitor findings

| Service | Model | Verified strengths | Weaknesses and complaints | Confidence |
|---|---|---|---|---|
| **Temp Mail** (temp-mail.org) | Free with ads, Premium subscription | Strong install base. Premium adds custom names, multiple mailboxes, premium domains, extended storage, no ads. Your screenshots show a "Virtual Number" product alongside email. | Repeated complaints about pop-up ads and captchas. A reviewer reported buying Premium on the website and being asked to pay again through Google Play to use it in the app. | High for features. Medium for pricing: sources conflict. |
| **Temp Mail app** (Privatix) | Free with ads, in-app purchases | Google Play listing shows 10M+ downloads and about 4.5 stars. | Ad complaints. The same cross-platform entitlement issue as above. | Downloads and rating from aggregators. One listing shows 4.09 instead of 4.5. |
| **temp-mail.io** | Free, Premium | Clear homepage action row. Free addresses last 10 minutes, Premium 1 hour (per its FAQ). API, extensions, and apps are offered. | The homepage repeats the Premium upsell in several places. Its FAQ says 10 minutes free, while its upsell says Premium keeps an address up to 30 days. | High for structure. The lifetime conflict is on the site itself. |
| **10 Minute Mail** | Free, donations | Simple and fast. Extend button ("Give me 10 more minutes") with a maximum of 100 minutes. Countdown is visible. | TechRadar calls it very basic and says deleted addresses can't be recovered. Donation prompts. | High. The vendor's claims about memory-only storage and 6.3M users are unverified. |
| **Guerrilla Mail** | Free, no account | Can send and receive. Domain choice. Chrome extension (3.5 stars from 6 ratings). | Bare-bones, with few advanced features. Some report captcha delays. | Medium. Mostly older reviews. |
| **EmailOnDeck** | Free, Pro | Fast creation. Chrome and Firefox extensions. | Trustpilot complaints about being charged without warning, and about recovery promises not being met. Pro priced in crypto (per one source; may be outdated). Sources disagree on whether it allows sending: its own blog says no, others say yes. | Medium. Conflicting. |
| **YOPmail** | Free, ad-supported | Custom usernames. Emails kept 8 days. | Ad-supported inbox. Merchant reviews on Trustpilot allege fraud through its addresses, a serious trust issue. Can only send to YOPmail addresses. | Medium-high. |
| **Internxt** | Free, part of a cloud-storage company | Ad-free. Clear expiry: address and inbox expire after 3 hours of inactivity. | No attachments. Brand is tied to a cloud product. | Medium. |
| **AdGuard Temp Mail** | Free, ad-free | Honest limits: "Do not use for important accounts." Keeps mailboxes until deleted, with no automatic expiry on the permanent option. | Labeled Beta in one source. No attachments. A 2024 source says 24-hour retention, which may be outdated. | Medium. |

**Market pattern:** the most common complaints are ads, upsell pressure, billing confusion across platforms, and emails not arriving. Ad-free positioning and one clear upsell are open spaces.

## 3. Email infrastructure research

**Cloudflare Email Routing and Email Workers** (the option most aligned with owning domains):
- Limits: 200 routing rules per domain, 25 MiB maximum message size, 200 destination addresses per account.
- Workers on the free plan can fail with EXCEEDED_CPU errors on complex or large emails. Cloudflare recommends the paid Workers plan for heavier processing. This matters for OTP extraction if it runs in a Worker.
- Emails sent from Workers show as "dropped" in the Email Routing summary even when delivered.
- Sending: new accounts start with a conservative daily quota that rises over time. Sends to verified addresses are free.

**Mail.tm:**
- Free public API. Documentation says available without restriction and with no API key. The rate limit is 8 requests per second per IP.
- Wrapper apps must credit Mail.tm with a link. **Whether commercial use is allowed is not verified.**
- Using it means depending on a competitor's service, which conflicts with owning infrastructure.

## 4. Blocking and deliverability

- Major platforms block disposable domains. Sources cite Reddit, Wikipedia, and WordPress.
- Clerk's disposable-email blocking is included on every plan and off by default.
- Public blocklists are widely used. Bulk-created domains get listed quickly, and "hyper-disposable" domains can live for only hours (AtData figures, cited by Mailbird).
- Temp-mail.io's own FAQ says it rotates domains to avoid blacklisting.

**Implication:** Temply can't promise that its addresses will work everywhere. The product should say so openly. The spec also forbids designing ways around these restrictions, and the research supports that choice.

## 5. Customer feedback themes

- **Ads and captchas** (most frequent, across Temp Mail and YOPmail reviews).
- **Emails not arriving** (Temp Mail review).
- **Billing confusion**: unclear Premium terms, forced payments, cross-platform entitlement failures.
- **Trust issues**: fraud associated with some disposable domains (YOPmail), and unverified privacy claims.
- **Recovery failures**: users losing addresses and being pushed to pay to recover them.

## 6. Design research

**temp-mail.io homepage structure:**
- Header with navigation (API, Email Forwarding, Apps, Extensions, Blog, Help) and a Premium link.
- Title and address generator, with copy, random, change, delete, and more actions.
- Messages section with a refresh control and an empty state ("No messages / Waiting for incoming messages").
- Inline Premium upsell under the inbox, then a mid-page upsell and a footer CTA.
- Long SEO content below the tool: definitions, use cases, FAQ, and blog posts.

**temp-mail.org screenshots (yours):**
- Dark hero with a dashed-border address box, a copy button, a QR button, and a row of Copy, Refresh, Change, and Delete buttons.
- Inbox table with Sender, Subject, and View columns and an empty state.
- SEO text and "Popular Articles" below the tool.
- Apps (App Store, Google Play), a "Virtual Number" button, and a yellow Premium button in the header.

**Pattern for Temply:** clear primary action, one upsell location, visible expiry, honest limits, and SEO content below the tool.

## 7. Palette and accessibility verification

I calculated contrast by hand from sRGB values. These need re-verification with a script.

- Deep Indigo on Warm Cloud: 15.3:1
- White on Electric Indigo (button): 5.4:1
- Electric Indigo on Warm Cloud (link text): 4.9:1
- Updated Muted #5A5770 on Warm Cloud: 6.3:1
- Updated Muted on Light Neutral: 5.2:1
- **Light Neutral as input border on white: ~1.2:1 (fails).**
- **Electric Indigo as text on dark background: ~2.9:1 (fails).** Use #8B82FF in dark mode.
- Semantic colors (light / dark): Success 5.3:1 / 10.2:1, Warning 5.9:1 / ~10:1, Error 6.6:1 / 8.3:1, Info 6.5:1 / 9.2:1.

## 8. Deliverables produced

1. **temply-style-tiles.html**: three concepts (Minimal, Modern SaaS, Privacy-First), each with light and dark panels.
2. **temply-concept-b-prototype.html**: split-panel prototype with mock data. Retired.
3. **temply-concept-b-v2.html**: single-column prototype with the reference structure, styled in Temply's tokens. Current.

All three use mock data only, with no backend and no real email.

## 9. Conflicts and unverified claims

- **Temp Mail Premium price:** $10/month (TechRadar, Mailmodo), $7.99/month (App Store), $4.99/month (one blog). Verify on the live site.
- **temp-mail.io lifetimes:** the FAQ says 10 minutes free and 1 hour Premium. The upsell says up to 30 days. Only the site itself can resolve this.
- **EmailOnDeck sending:** conflicting sources.
- **Temp Mail rating:** 4.5 on two listings, 4.09 on another.
- **Vendor claims:** 10 Minute Mail's memory-only storage, its 6.3M users, and its "fully free" status come from its own pages. Unverified.
- **Mail.tm commercial terms:** unverified.

## 10. Gaps still open

- Tempail and TempMailo not researched.
- App screens (splash, onboarding, inbox, detail, OTP, premium) not visually analyzed. Only text descriptions from listings.
- Competitor screenshots not provided, so visual comparison is limited to your two screenshots and text.
- No live check of current pricing, lifetimes, or features.
- Contrast ratios need a scripted check.
- Cloudflare's Worker CPU limits need testing against real OTP-extraction code.
- Blocking-list exposure of Temply's own domains is unknown until a domain is registered (not yet purchased).

## 11. Recommended next steps

1. Send me competitor app and website screenshots (desktop and mobile), so I can complete the visual comparison.
2. Confirm the Temply logo SVG.
3. Review the v2 prototype and decide between stacked and split layout.
4. Let me run a script for the contrast checks and the design-token file.
5. Research Tempail and TempMailo, then close the competitor matrix.
6. Once the layout is approved, design the Android and iOS screens.

## Sources

- [temp-mail.io](https://temp-mail.io/en)
- [Temp Mail on the App Store](https://apps.apple.com/us/app/id1214259095)
- [Temp Mail on Google Play (AppBrain)](https://www.appbrain.com/app/temp-mail-temporary-email/com.tempmail)
- [TechRadar: Temp Mail review](https://www.techradar.com/reviews/temp-mail-temporary-email)
- [TechRadar: 10 Minute Mail review](https://www.techradar.com/reviews/10-minute-mail-temporary-email)
- [TechRadar: Guerrilla Mail review](https://www.techradar.com/reviews/guerrilla-mail-secure-email)
- [10 Minute Mail (vendor)](https://10minutemail.com/security)
- [Mail.tm API docs](https://docs.mail.tm)
- [Cloudflare Email Routing limits](https://developers.cloudflare.com/email-routing/limits/)
- [Cloudflare Email Service limits](https://developers.cloudflare.com/email-service/platform/limits/)
- [Clerk: block disposable emails](https://clerk.com/docs/guides/protect/protections/block-disposable-email-addresses)
- [Mailbird: why platforms block disposable emails](https://www.getmailbird.com/why-platforms-block-disposable-emails/)
- [Trustpilot: temp-mail.org (UK)](https://uk.trustpilot.com/review/temp-mail.org)
- [Trustpilot: EmailOnDeck (Canada)](https://ca.trustpilot.com/review/www.emailondeck.com)
- [Trustpilot: YOPmail (Australia)](https://au.trustpilot.com/review/yopmail.com)
- [Internxt temporary email](https://internxt.com/temporary-email)
- [AdGuard Temp Mail](https://adguard.com/adguard-temp-mail/overview.html)