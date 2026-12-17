# Temply v3-steps staging UI acceptance evidence

Date: 2026-12-06. Reference checklist: `temply-app-ui-v3steps-acceptance-checklist-66.md` from the supplied Dec 6 package. This records source-level implementation and automated evidence only. No physical-device run, screenshots, or recording was available; therefore no visual/device acceptance item is represented as passed.

## Test evidence

- `node --test apps/api/test/*.test.ts packages/api-client/test/*.test.ts apps/mobile/test/*.test.ts services/mail-ingress/test/*.unit.test.ts`: PASS, 19/19.
- `node scripts/test-local-database.mjs --schema --inbox`: PASS against disposable PostgreSQL 18.4. This covered the 3600-second configured default and selected initial TTLs, invalid TTL rejection, friendly generated address, collision retry, ownership, replacement, quotas, extension increment/cap, and readiness. It did not verify that an unconfigured environment defaults to 3600.
- TypeScript: PASS: `tsc -p apps/mobile/tsconfig.json --noEmit`, `tsc -p apps/api/tsconfig.json --noEmit`, `tsc -p packages/api-client/tsconfig.json --noEmit`.
- `npm run bundle:android -w @temply/mobile` and `npm run bundle:ios -w @temply/mobile`: PASS (Expo JS exports, not native binary builds).
- Android `:app:assembleDebug`: NOT VERIFIED. Gradle failed to connect to its local daemon; no APK evidence. ADB has no usable emulator/device; Windows has no Xcode for iOS native compilation.
- Device screenshots/recordings: NOT CAPTURED. The 66 checks are not claimed as 66/66 passed.

## Per-check map

Status labels: **Implemented, not device-verified** means code exists but no screenshot/interaction run proves it. **Partial / mismatch** means an explicit difference from the sample/check. **Not verified** means no evidence of runtime behavior.

| # | Acceptance check | Evidence / status |
|---:|---|---|
| 1 | Welcome headline, body, Begin, Skip | `apps/mobile/src/Onboarding.tsx`; implemented, not device-verified. |
| 2 | Begin opens use-case | Onboarding step transition; implemented, not device-verified. |
| 3 | Welcome Skip opens Ready with defaults | Skip handler resets defaults and completes onboarding; implemented, not device-verified. |
| 4 | Four use-cases and reassurance | Onboarding use-case view; implemented, not device-verified. |
| 5 | Verification-codes selection and consequence | Use-case selection/presentation; implemented, not device-verified. |
| 6 | Sign-ups selection and confirmation-link consequence | Use-case selection/presentation; implemented, not device-verified. |
| 7 | Shopping selection and receipt/extend consequence | Use-case selection/presentation; implemented, not device-verified. |
| 8 | Browsing selection and quiet-inbox consequence | Use-case selection/presentation; implemented, not device-verified. |
| 9 | Continue disabled until selection | Onboarding selection state; implemented, not device-verified. |
| 10 | Back retains use-case | Shared persisted preference; implemented, not device-verified. |
| 11 | Use-case Skip opens Ready with defaults | Skip/default reset handler; implemented, not device-verified. |
| 12 | Good-choice echoes verification codes | Affirmation derives from selected use-case; implemented, not device-verified. |
| 13 | Good-choice echoes sign-ups | Same selection-derived view; implemented, not device-verified. |
| 14 | Good-choice echoes shopping | Same selection-derived view; implemented, not device-verified. |
| 15 | Good-choice echoes browsing | Same selection-derived view; implemented, not device-verified. |
| 16 | Proof card shows code, timer, privacy | Onboarding proof card; implemented, not device-verified. |
| 17 | 10/30/60/120 options, default 60 | `preferences.tsx`, onboarding timer selection; API integration passed default 3600s. |
| 18 | 10 minutes updates preview/default | Preference and selected lifetime flow; API integration passed 600s. |
| 19 | 30 minutes updates preview/default | Preference and selected lifetime flow; API integration passed 1800s. |
| 20 | 120 minutes updates preview/default | Preference and selected lifetime flow; API integration passed 7200s. |
| 21 | Timer Back retains both choices | Shared preference state; implemented, not device-verified. |
| 22 | Timer Skip uses 60-minute default | Skip resets preferences; API default 3600s tested. Visual flow not device-verified. |
| 23 | Privacy bullets before notification preference | Onboarding privacy priming precedes preference toggle; implemented, not device-verified. |
| 24 | Notification preview has Copy/Open actions | `notification-preview.tsx`, `notifications.tsx`; implemented, not device-verified. |
| 25 | Alerts ON does not prompt during onboarding | OS permission path only runs after first new message/code and completed onboarding; source-reviewed, not device-verified. |
| 26 | Alerts OFF skips prompt/banner | Preference gates notification registration and banners; source-reviewed, not device-verified. |
| 27 | Light theme applies throughout | Shared theme preferences; implemented, not device-verified. |
| 28 | Dark theme applies throughout | Shared theme preferences; implemented, not device-verified. |
| 29 | System theme follows OS | `theme.tsx` uses system appearance; implemented, not device-verified. |
| 30 | Ready echoes all four choices | Ready view derives use-case, timer, alerts, theme; implemented, not device-verified. |
| 31 | Address server-generated on temply.top | **Partial / environment-dependent.** Server generates address when `localPart` omitted and test proves friendly format, but local integration domain is `temply.test`; no staging `temply.top` test was run. |
| 32 | Open starts countdown from server expiry | **Accepted by design.** Server TTL starts at address allocation because the API has no activation-on-open endpoint. Ready copy now states that the timer starts when the address is created and opening the inbox does not reset it. |
| 33 | Change choices retains selections | Settings route returns to onboarding with persisted values; implemented, not device-verified. |
| 34 | Choices survive app restart | Preferences stored in SecureStore; source-reviewed, not restart-tested on device. |
| 35 | Settings reflects and syncs choices | Settings uses the same preference store; implemented, not device-verified. |
| 36 | Hero address, timer, status | `apps/mobile/app/(tabs)/index.tsx`; implemented, not device-verified. |
| 37 | Address tap copies with morph feedback | Address copy implemented; exact morph animation not verified and may not match sample. |
| 38 | Copy chip copies address | Home action implemented; not device-verified. |
| 39 | Sender, subject, snippet, time | Inbox list implemented; not device-verified. |
| 40 | CODE badge for detected code | Shared code extraction and inbox view; extractor unit tests passed. |
| 41 | Badge tap copies code and remaining-time toast | Code copy path implemented; toast/remaining-time behavior not device-verified. |
| 42 | Sticky spaced-code pill | Message detail shows spaced, digit-labeled code; sticky positioning was not demonstrated and is not claimed. |
| 43 | Copy exact code | Message detail copies selected extracted code; extractor unit tests passed; native clipboard not device-verified. |
| 44 | Copy verification link only | Link copy action implemented; not device-verified. |
| 45 | Confirm delete and remove message | Delete confirmation and mutation implemented; not device-verified. |
| 46 | Pulsing envelope and last checked | Waiting screen with reduced-motion-aware pulse; last-checked presentation not device-verified. |
| 47 | Stagger new mail without layout jump | Row entrance animation implemented; no live arrival recording/layout measurement. |
| 48 | Extend offers +5/+10/+30 | **Accepted by design.** The approved server contract extends by +600s per action. The UI offers +10 only; +5/+30 are outside the approved API contract. |
| 49 | Adds selected minutes exactly | +600s server extension covered by PostgreSQL integration; UI exposes +10 only. |
| 50 | Cannot exceed 24-hour cap | PostgreSQL integration verified cap. |
| 51 | Under 60s amber and Extend pulses | Amber expiring state implemented; extension pulse is not claimed/verified. |
| 52 | At zero, expired address/CTA | Expiry screen and guarded replacement implemented; device timing/visual state not verified. |
| 53 | Guarded fresh inbox | Replacement confirmation and API allocation implemented; integration covers replacement/quotas, not UI. |
| 54 | First code prompts only if alerts ON | Source gates permission on first message arrival, alert preference, and onboarding completion; no device permission run. |
| 55 | Notification Copy action copies code | Category/action and copy handler implemented; `push-provider` unit test passed for generic payload/category. No OS action test. |
| 56 | Notification Open opens correct message | Route handler resolves notification message ID; no OS tap/device test. |
| 57 | Offline cached mail/stale/server countdown | Offline route implemented; actual offline cache and countdown were not verified. |
| 58 | Retry reconnects and refreshes | Retry action implemented; no network-interruption test. |
| 59 | Multi-code candidates/reasons | Code extraction unit tests passed, including ranking and plain reasons; picker not device-verified. |
| 60 | Copies chosen candidate only | Extractor test passed selected-candidate behavior; UI/clipboard not device-verified. |
| 61 | Copy full message fallback | Message copy path implemented; not device-verified. |
| 62 | Clipboard auto-clear | 60-second guarded clear implementation exists; no device timer/clipboard test. |
| 63 | 200% scaling without overflow | **Not verified.** No emulator/device/browser screenshots at 200% scaling. |
| 64 | Screen-reader reads digits individually | Digit-by-digit accessibility labels implemented on codes; no TalkBack/VoiceOver run. |
| 65 | Reduced motion fades/instant swaps | Reduced-motion checks gate onboarding/wait/list animations; source-reviewed, no OS accessibility setting test. |
| 66 | Zero runtime errors and WCAG AA | **Not verified.** No device runtime console/log capture or contrast audit across screens. |

## API and staging limits

- Native session uses `POST /api/v1/sessions/guest` with `{ "client": "native" }`, SecureStore bearer persistence, `GET /api/v1/session` restore, and `DELETE /api/v1/session` revoke.
- Native inbox creation omits `localPart` by default. The API generates adjective-noun-number addresses, retries random collisions up to eight times, blocks reserved names through existing validation, and keeps optional custom local parts.
- Initial lifetime accepts only 600/1800/3600/7200 seconds, defaults to 3600, and is bounded by server policy/session expiry and 86400 seconds. Extension remains server-defined +600 seconds per action up to 24h.
- **Staging policy configuration is a blocking gate until deployed and observed:** the stage template and development fallbacks are now set to session 86400 and inbox 3600/86400/600. The prior integration fixture explicitly set 3600/86400/600; it did not prove the defaults. Before staging mobile E2E, confirm the effective runtime values without printing secrets, then verify every timer selection and extension against the running API. No production configuration was changed.
- Stage push is **not configured or enabled**: `TEMPLY_PUSH_ENABLED=false`; Expo project ID/FCM credentials absent. Permission prompts and actions have source implementation but no remote notification or background-device evidence. Production push remains off.
- The current Unit 24 VPS stage release predates these API changes. Do not test this mobile build against it until a separately reviewed staging release updates the API and configures the stage origin. No production server, DNS, or deployment state was changed for this work.
