# Unit 29 — Gate 6 Android phone session checklist

Status: prepared for Master's PC session; no physical-device evidence has been supplied yet. This checklist is for the isolated staging API only. The current app uses `EXPO_PUBLIC_TEMPLY_API_URL` at bundle time, and native sessions use SecureStore. Do not use `temply.top`, a production API origin, or production credentials.

## Evidence rules

- Record date/time with timezone, phone manufacturer/model, Android version/API level, app build/commit, Expo dev-client version, and `adb devices -l` output (redact serial if desired).
- Record each check as `PASS`, `FAIL`, `NOT RUN`, or `ACCEPTED BY DESIGN`; attach an artifact ID (screen recording timestamp, screenshot, or redacted log excerpt). A code/source reference alone is not device evidence.
- Make one continuous screen recording for the normal flows; pause only when capturing OS permission/settings or accessibility controls. Add focused screenshots for states too brief to read. Keep the phone status bar clock visible where practical.
- Before sharing, redact the generated full address, inbox/session IDs, bearer credentials, SMTP recipient, email body, push token, device serial, and any personal notification content. Never record or share SecureStore contents or full unfiltered Logcat.
- Use synthetic staging mail only. The evidence should show the UI behavior and sanitized status; do not capture an actual OTP from personal email.
- Checks 32 and 48 are `ACCEPTED BY DESIGN` (TTL starts at allocation; extension is +10 minutes only). They are not failures and must remain labeled this way.
- If Android permission prompt or real push registration is unavailable because staging push configuration is off, record the preference/deferred-prompt evidence and mark actual push delivery/action checks `NOT RUN — staging push disabled`; do not enable production push.

## 1. Prepare the phone and staging tunnel

On the PC, confirm the USB-authorized device and that the isolated staging release is still the approved r5-based app/API build. The operator should verify the stage release/image, effective policy (session 86400; inbox default 3600, max 86400, extension 600), health, and loopback-only bindings before the session. Do not print environment secrets.

PowerShell terminal A (keep open):

```powershell
ssh -N `
  -L 18080:127.0.0.1:18080 `
  -L 12525:127.0.0.1:12525 `
  ubuntu@80.225.243.169
```

PowerShell terminal B — check the tunnel and attach Android loopback ports:

```powershell
Invoke-WebRequest -Uri 'http://127.0.0.1:18080/' -Method Head
adb devices -l
adb reverse tcp:18080 tcp:18080
adb reverse tcp:8081 tcp:8081
adb reverse --list
```

Expected: web responds successfully; exactly the intended phone is `device`; reverse list includes 18080 and 8081. Port 18080 reaches the VPS stage web/API proxy through SSH; 8081 reaches the local Metro bundler. The app's API origin must be injected as `http://127.0.0.1:18080`, which is reachable from the phone through `adb reverse`.

PowerShell terminal C, from the workspace root, with API URL set before Metro starts:

```powershell
$env:EXPO_PUBLIC_TEMPLY_API_URL = 'http://127.0.0.1:18080'
npm run dev -w @temply/mobile -- --dev-client --localhost
```

For error evidence, start Android Studio Logcat filtered to the Temply app process and levels Error/Fatal immediately before launch; stop it after the full pass. Do not export unfiltered Logcat. Also capture the app's visible error state if a step fails. If only adb is available, capture a short filtered interval and inspect/redact locally before sharing:

```powershell
adb logcat -c
adb logcat -v time AndroidRuntime:E ReactNativeJS:E ReactNative:V '*:S'
```

Stop with Ctrl+C. Do not attach the raw output until checked for addresses, IDs, content, and tokens.

Open the installed Temply development client and connect to the local Metro project. If no compatible development client is installed, stop and report that prerequisite; do not silently switch to Expo Go or production. Verify in the app that a guest session can be created and the stage-generated address ends in `@temply.test` (record only a redacted form). Never use `temply.top`.

To clean up after the session, stop Metro, press Ctrl+C in terminal A, then:

```powershell
adb reverse --remove tcp:18080
adb reverse --remove tcp:8081
adb reverse --list
```

Revoke the test guest session from Settings before ending. Confirm stage test inbox cleanup with the operator; do not clear app data as a shortcut because that can orphan a still-valid server session.

## 2. Capture plan

1. Start a continuous screen recording before first launch. Include the full first-open choices, Ready, home, Settings, inbox, and message detail flows. Use synthetic data and keep the app UI readable.
2. For first-arrival notification behavior, use the stage-only SMTP listener through the second SSH forward. Send one synthetic message to the current test inbox using STARTTLS and the staging CA; capture the permission sheet (if present), then the generic notification and its actions only if stage push is genuinely configured. If push is disabled, capture the in-app arrival and preference state; mark OS notification delivery/action checks not run.
3. Capture focused screenshots for expired, offline, multiple-code picker, 200% font scale, TalkBack, and reduced-motion states. These are separate conditions and should not be implied by the normal recording.
4. Capture a short, filtered runtime log beginning immediately before launch and ending after the flows. Prefer Android Studio Logcat filtered to the app process/package. Export only the filtered excerpt; redact addresses, IDs, tokens, payload/body text, and device identifiers. The acceptance criterion is zero uncaught JS/native errors, unhandled promise rejections, or fatal exceptions during the run.
5. Record the capture filename, timestamp range, and evidence IDs in the table below. Keep original artifacts privately; share redacted copies only.

For reproducible Android font scaling, record the current system value, set 2.0 for the #63 pass, and restore the captured value afterward:

```powershell
$oldFontScale = (adb shell settings get system font_scale).Trim()
adb shell settings put system font_scale 2.0
# Capture and inspect the required screens, then restore:
adb shell settings put system font_scale $oldFontScale
```

For reduced-motion comparison (#46/#65), record the three current scales and set all to zero, then restore each original value after capture:

```powershell
$oldAnim = (adb shell settings get global animator_duration_scale).Trim()
$oldTransition = (adb shell settings get global transition_animation_scale).Trim()
$oldWindow = (adb shell settings get global window_animation_scale).Trim()
adb shell settings put global animator_duration_scale 0
adb shell settings put global transition_animation_scale 0
adb shell settings put global window_animation_scale 0
# Capture and inspect, then restore all three:
adb shell settings put global animator_duration_scale $oldAnim
adb shell settings put global transition_animation_scale $oldTransition
adb shell settings put global window_animation_scale $oldWindow
```

### Evidence artifact naming

Use `G6-<check-number>-<short-state>-<YYYYMMDD>.<png|mp4|txt>`, e.g. `G6-01-welcome-20261217.png`. For shared recordings covering several checks, reference the recording plus timecode per row. Do not put email addresses or message content in filenames.

## 3. Run sequence and 66-check evidence map

For each row, mark the result and artifact/timecode. `Recording` below means the continuous screen recording unless a focused artifact is specified.

| # | Perform / observe on the phone | Minimum evidence to attach |
|---:|---|---|
| 1 | Fresh install/open shows Welcome headline, body, Begin, Skip. | Welcome screenshot + recording timecode. |
| 2 | Tap Begin; confirm use-case step appears. | Recording timecode at transition. |
| 3 | From Welcome tap Skip; confirm Ready uses safe defaults, then reset onboarding through Settings for the main path. | Ready screenshot showing defaults; timecode; reset step recorded. |
| 4 | Inspect the four use-cases and the reassurance copy. | Use-case screen screenshot. |
| 5 | Select Verification codes; verify its stated consequence. | Screenshot/timecode with selection and consequence. |
| 6 | Select Sign-ups; verify confirmation-link consequence. | Screenshot/timecode. |
| 7 | Select Shopping; verify receipt/extend consequence. | Screenshot/timecode. |
| 8 | Select Browsing; verify quiet-inbox consequence. | Screenshot/timecode. |
| 9 | Clear selection; verify Continue disabled; select one and verify enabled. | Recording timecode; screenshot in disabled state. |
| 10 | Continue, go Back; verify selected use-case remains. | Recording timecode showing selection before/after Back. |
| 11 | Use-case Skip; verify Ready with default selections. | Ready screenshot/timecode. |
| 12 | Choose codes; verify “Good choice” affirmation echoes codes. | Screenshot/timecode. |
| 13 | Choose sign-ups; verify affirmation echoes sign-ups. | Screenshot/timecode. |
| 14 | Choose shopping; verify affirmation echoes shopping. | Screenshot/timecode. |
| 15 | Choose browsing; verify affirmation echoes browsing. | Screenshot/timecode. |
| 16 | Inspect proof card for example code, timer, and privacy explanation. | Proof-card screenshot. |
| 17 | Timer step shows 10/30/60/120 minutes and 60-minute default. | Timer screenshot; API check output for default 3600s. |
| 18 | Select 10 minutes; verify selected preview and create inbox; compare server expiry to serverNow. | Timer screenshot/timecode + redacted API verifier pass for 600s. |
| 19 | Select 30 minutes; create/replace inbox and verify 1800s server lifetime. | Timer screenshot/timecode + verifier pass. |
| 20 | Select 120 minutes; create/replace inbox and verify 7200s server lifetime. | Timer screenshot/timecode + verifier pass. |
| 21 | Change use-case and timer, go Back; verify both selections retained. | Recording timecode showing both values retained. |
| 22 | Timer Skip; verify 60-minute default is selected and used for next inbox. | Ready/default screenshot + verifier default 3600s. |
| 23 | Verify privacy priming bullets appear before notification preference. | Recording timecode/screenshot showing order. |
| 24 | Inspect notification preview and Copy/Open actions. | Preview screenshot; note preview-only vs OS notification. |
| 25 | Turn alerts ON during onboarding; verify no OS permission sheet and no device registration before arrival. | Recording plus stage/operator device-registration count before arrival. |
| 26 | Turn alerts OFF; complete onboarding; verify no notification prompt/banner on message arrival. | Recording of OFF state + arrival; operator registration count remains unchanged. |
| 27 | Choose Light; verify onboarding and subsequent app surfaces use Light. | Light screenshots from onboarding and home. |
| 28 | Choose Dark; verify onboarding and subsequent surfaces use Dark. | Dark screenshots from onboarding and home. |
| 29 | Choose System; change Android appearance and verify app follows system. | Screenshots in both OS modes + Android display setting evidence. |
| 30 | Ready screen echoes use-case, timer, alert state, and theme. | Ready screenshot with choices visible. |
| 31 | Create without custom localPart; verify server-generated friendly address at stage domain. | Redacted home screenshot + API/server evidence of friendly format; redact full address. |
| 32 | Observe expiry/countdown semantics: timer begins at allocation; opening inbox does not reset it. | `ACCEPTED BY DESIGN`; screenshot/capture of Ready copy and unchanged server expiry before/after opening. |
| 33 | In Settings choose different defaults, use Change first-open choices, verify values remain selected. | Settings and onboarding screenshots/timecodes. |
| 34 | Force-stop and relaunch; verify session and preferences restore. | Before/after screenshots + redacted Logcat; never inspect SecureStore contents. |
| 35 | Change use-case, timer, alert, and theme in Settings; revisit onboarding and confirm both-way sync. | Settings + onboarding + Ready screenshots/timecodes. |
| 36 | Home shows address, timer, and status. | Redacted home screenshot. |
| 37 | Tap address to copy; verify confirmation/morph feedback. | Recording timecode + generic clipboard confirmation (do not show clipboard address). |
| 38 | Tap Copy address chip/action; verify copy feedback. | Recording timecode; keep address redacted. |
| 39 | Deliver synthetic message; inbox row shows sender, subject, snippet, and time. | Inbox screenshot with sender/address/body redacted; recording timecode. |
| 40 | Deliver code message; verify CODE badge appears. | Redacted inbox screenshot + arrival timecode. |
| 41 | Tap CODE badge; verify code-copy feedback and remaining-time toast. | Recording timecode; redact actual code from captures/logs. |
| 42 | Open detail; inspect spaced digit-labelled code pill and whether it stays sticky while scrolling. | Detail screenshots at top/scrolled positions; report sticky mismatch honestly. |
| 43 | Copy exact detected code; paste only into a local disposable text field, then clear clipboard. | Recording timecode; do not retain code in evidence. |
| 44 | Use confirmation-link message; copy link only and verify feedback. | Recording timecode; redact link/token. |
| 45 | Delete a message; cancel once, then confirm and verify row removed. | Recording timecodes before/after. |
| 46 | Open waiting state; inspect envelope pulse and last-checked status; toggle Android reduced motion for comparison. | Normal/reduced-motion screenshots or short clips. |
| 47 | Deliver another message; verify row entrance does not shift existing content abruptly. | Before/after short recording; note any layout jump. |
| 48 | Inspect Extend action: only +10 minutes, one extension adds exactly 600s, max lifetime 86400s. | `ACCEPTED BY DESIGN`; UI screenshot + redacted API verifier output for +600/cap. |
| 49 | Extend once; compare expiry before/after and verify exactly +600 seconds. | Redacted verifier output + screen recording. |
| 50 | At/near cap, attempt another extension; verify server refuses/clamps without exceeding 24h. | Redacted API verifier output and UI result. |
| 51 | Set remaining time below 60s; verify amber state and any extend pulse. | Focused screenshot/clip; report missing pulse if absent. |
| 52 | Let test inbox expire (or use a disposable short-lived inbox); verify expired screen and CTA. | Expired-screen screenshot + operator/API expiry evidence. |
| 53 | Use guarded fresh-inbox flow; cancel then confirm replacement; verify new address/lifetime and old inbox inaccessible. | Recording before/after + redacted API status evidence. |
| 54 | With alerts ON, deliver first message after onboarding; verify permission prompt occurs only then. | Recording + permission sheet if configured; otherwise `NOT RUN — staging push disabled`; server registration count. |
| 55 | Exercise notification Copy code action, only if actual stage push notification arrives. | Notification shade/action recording; otherwise `NOT RUN — staging push disabled`. |
| 56 | Exercise notification Open inbox action; verify correct authorized message opens, only if actual push arrives. | Recording/timecode; otherwise `NOT RUN — staging push disabled`. |
| 57 | With a loaded inbox, disconnect network; verify cached mail, stale status, and server-authoritative countdown behavior. | Offline screenshot + recording; redact content/address. |
| 58 | Restore network and tap Retry; verify reconnect and refresh. | Recording + redacted Logcat; no stack trace/errors. |
| 59 | Deliver a message containing multiple code candidates; verify picker lists candidates and reasons. | Redacted picker screenshot; do not expose actual codes. |
| 60 | Select one candidate; verify only the chosen candidate is copied. | Recording timecode; local clipboard check then clear; no code in artifact. |
| 61 | Use Copy full message fallback. | Recording timecode; verify paste locally then clear; do not capture message text. |
| 62 | Enable clipboard auto-clear; copy synthetic code and verify clipboard clears after 60 seconds if app remains active. | Timed screen recording or timestamped observations; clipboard value never shown. |
| 63 | Enable Android font/display scaling at 200%; inspect onboarding, home, settings, detail, picker, expired/offline for clipped text/overflow. | Screenshots at 200% for each surface; Android setting screenshot; report any overflow. |
| 64 | Enable TalkBack; navigate to code and verify it is announced digit-by-digit, controls have useful labels/order. | Short screen recording with spoken feedback captions if available or observer notes; do not capture code value. |
| 65 | Enable Android Remove animations; repeat onboarding transitions, waiting/list arrival; verify fades/instant swaps without spring motion. | OS setting screenshot + comparison clip. |
| 66 | Complete full flow with Logcat monitoring; verify no runtime errors, then run a focused WCAG/native accessibility review (contrast, labels, focus/order, touch targets). | Filtered redacted Logcat covering run + checklist notes and focused screenshots; zero-error claim only if log is complete. |

### Synthetic message procedure for arrival checks

The stage SMTP listener is loopback-only at VPS port 12525, forwarded locally as PC port 12525 by terminal A. Use a synthetic sender/subject/body, and verify the stage CA/hostname before STARTTLS. The phone's generated address is sensitive test data: type it only into the local sender prompt and redact it from command history/output. Do not use `temply.top` recipients or personal mail. If the stage CA is not available locally or validation fails, stop this portion and ask the operator to run the already-reviewed stage synthetic-send helper; do not disable TLS verification or send over public SMTP.

## 4. Closeout checklist

- [ ] Save the recording, screenshots, filtered Logcat, API timer verification, SMTP send/worker evidence, and stage health/bindings evidence with timestamps.
- [ ] Update `context/v3steps-acceptance-evidence.md` row by row with artifact links and honest result labels. Do not convert source-reviewed/implemented rows to device-passed without the listed artifact.
- [ ] Keep #32 and #48 accepted by design.
- [ ] Mark push permission/delivery/action checks not run if stage push is disabled; notification onboarding preference/deferred behavior can still be evidenced without push.
- [ ] Revoke guest session, delete test inbox/messages, confirm no test messages remain, remove `adb reverse` rules, stop SSH tunnel and Metro.
- [ ] Preserve landing design as undecided until the owner picks A, B, or C. No landing implementation from this checklist.
- [ ] No production changes, tempDesign retirement, reboot, or `pg_hba` edits are part of Gate 6.

## Current known limitations to keep visible

- The current acceptance record has no physical-device screenshots/recordings; this is the first Gate 6 run.
- Real OS notification permission, registration, and action checks are conditional on stage push actually being configured. Production push stays off.
- Check 31's production domain condition is not applicable to stage; prove friendly generation on the stage domain, not `temply.top`.
- Native builds and device checks are Android-only in this session; no iOS device/build/store evidence is requested.
