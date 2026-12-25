# Analytics plumbing (GA4 / Google Analytics for Firebase)

The measurement plan (questions, event catalog, user properties, key events, explorations, privacy
and Play Data safety, shipping) is **docs/analytics-plan.md**. This page is the plumbing.

## Where the data goes

| | Value |
| --- | --- |
| Firebase project | `tbse-play-apps` (number `599790673078`, Spark plan) |
| GA4 property | "TBSE Play Apps - Prod", `properties/567595571` |
| Android app (release) | `com.tbse.idlefantasy`, app ID `1:599790673078:android:c7417033245cb1fde4da17`: Firebase **deactivated** unless built with `-Panalytics=on` |
| Android app (debug) | `com.tbse.idlefantasy.debug`, app ID `1:599790673078:android:5ff5e88e256ff5b9e4da17`: always on |
| Web app | measurement ID `G-RLHQX3N823`, only with `VITE_ANALYTICS=1` |
| Android config | `android/app/google-services.json` holds both Idle Fantasy clients (a copy is in `~/firebase-config/`). |

## Architecture

```
game code ──► src/analytics/hooks.ts (one-line, never-throwing hooks) ─┐
economy.ts / gems.ts ──► ledger.ts (tagged XP/gold/gem changes) ───────┤
quests / jobs / world bus ──► sinks + WORLD_EVENT_MAP ─────────────────┤
                                                                        ▼
            GameAnalytics (game.ts): typed log() over catalog.ts, sessions, snapshots, rollups,
            battles, user properties (metrics.ts), RateLimiter (throttle.ts)
                                                                        ▼
            AnalyticsCore (core.ts): name/param validation, GA4 limits, PII filter (taxonomy.ts)
              ├── Android: IdleAnalytics Capacitor plugin (AnalyticsPlugin.java) ──► FirebaseAnalytics
              ├── Web: gtag.js
              └── none: no-op (tests, release builds with Firebase deactivated)
```

- `catalog.ts`: every event, its params and types, registered GA dimensions/metrics/user properties. `analytics.log(name, params)` is checked by `tsc`; params outside the entry are dropped at runtime.
- `probe.ts`: reads the save and the World into `Probe` / `FightFacts` (zone, threat, gear score…).
- `index.ts`: picks the backend. On Android/iOS the native side decides per build variant (manifest / Info.plist deactivated flags); the plugin's `info()` reports `available`, `debug`, `deactivated`, and `testEnvironment` / `testEnvironmentReason`. `analyticsLive` is true only when events really go out (Settings shows the opt-out toggle then).
- The custom plugin (`AnalyticsPlugin.java` / `.swift`, registered in `MainActivity` / Capacitor) is used instead of `@capacitor-firebase/analytics`: same Firebase SDK (BoM 35.2.0, `firebase-analytics` only), no extra dependency.
- User property `build_channel` stays `debug` | `release` (see `metrics.ts`). Automated farms are **not** tagged with a new custom dimension; they are fully suppressed so they never create `first_open` / `activeUsers` rows. Do not redefine or rename the existing `IF ` prefixed custom dimensions on `properties/567595571`.

## Automated / test traffic (in-app suppression)

Prefer **full suppression** over tagging: Test Lab and headless clients must not inflate prod user counts.

| Platform | What is suppressed | How |
| --- | --- | --- |
| Android | Firebase Test Lab / Play Pre-Launch Report | `Settings.System` key `firebase.test.lab == "true"` (`TestEnvironment.java`). Disabled in `IdleFantasyApp.onCreate` (earliest app code) and again in `AnalyticsPlugin.load`. |
| Android | Emulators / monkey / instrumentation harness | `Build` fingerprint / product / hardware heuristics + `ActivityManager.isRunningInTestHarness` / `isUserAMonkey`. **Not** blocked by consumer model names (e.g. never hardcode `IN2025`). |
| iOS | Simulator | `#if targetEnvironment(simulator)` → `setAnalyticsCollectionEnabled(false)` from `AppDelegate` + plugin no-ops. Debug builds already set `FIREBASE_ANALYTICS_COLLECTION_DEACTIVATED=YES`. |
| iOS | XCTest host | `NSClassFromString("XCTestCase")` → same full suppress. |
| Web | WebDriver / HeadlessChrome / Phantom | `navigator.webdriver` and UA checks in `src/analytics/testEnvironment.ts`; gtag is never installed. |

When suppressed: Firebase collection stays off (and cannot be re-enabled via `setEnabled`), native `logEvent` / `setUserProperty` no-op, JS sets `analyticsLive = false`. Player opt-out and real-player event params are unchanged.

### Verify suppression

```bash
# Android debug build on a normal phone: events still flow (DebugView).
adb shell setprop debug.firebase.analytics.app com.tbse.idlefantasy.debug
adb logcat -s IdleAnalytics FA FA-SVC

# Simulate Test Lab on a device/emulator (then launch the app):
adb shell settings put system firebase.test.lab true
# Expect log: "test environment (firebase_test_lab): analytics collection disabled"
# and no new events in DebugView. Clear with:
adb shell settings delete system firebase.test.lab

# Unit coverage: npm test -- tests/analytics-test-environment.test.ts
# Emulator heuristics (no Android SDK): scripts/test-emulator-fingerprints.sh
# Android (needs SDK): ./gradlew -p android :app:testDebugUnitTest --tests com.tbse.idlefantasy.TestEnvironmentTest
```

## Historical GA4 noise (UI filters — already-collected rows)

In-app suppression only stops **future** builds. Rows already in `properties/567595571` (Android stream `16492864472` forensic check, Dec 2025) stay until retention expires. Use a Comparison or Exploration filter; do **not** delete the property or change measurement IDs.

Recommended **Comparison** (Reports → add comparison, or Explorations → Filters):

1. **Exclude Pre-Launch / Test Lab OnePlus farm:** Device model **exactly matches** `IN2025` → Exclude. (These were almost all Android 11, country/city `(not set)`, 2–6 s sessions. Do not put this exclude in app code — a real human may own an IN2025.)
2. **Exclude empty / unknown model bots:** Device model **exactly matches** `(not set)` **OR** is empty / `(not set)` city clusters on Android 16 (Atlanta, Reston, Sunnyvale, Calpella, Frankfurt) with ~19 min or 1–2 s sessions → Exclude. In the UI: Device model = `(not set)` → Exclude. Optionally also Platform = Android + App version filters if you need a tighter slice.
3. **Exclude owner / internal soak device when looking at “external players”:** Device model **exactly matches** `Pixel 10 Pro XL` → Exclude (or build a second Comparison that **only includes** that model for your own soak). Keep `build_channel` as-is; do not invent a second channel for the owner.
4. **Keep real external players:** named models such as `SM-S9280` (and other OEM strings) should remain in the default view once (1)–(3) are excluded.

**Exploration recipe (free-form):** Dimensions = `Device model`, `OS version`, `Country`, `City`, `App version`; Metrics = `Active users`, `Event count`, `Average session duration`. Filter Platform = Android. Sort by Active users desc to spot new farms. Save the Exploration as “Android quality — exclude test farms”.

**Admin data filters:** GA4 internal-traffic / developer filters help for known office IPs; they do **not** replace the in-app Test Lab suppress above, and they cannot rewrite historical `IN2025` rows. Prefer Comparisons for historical cleanup reporting.

## Privacy defaults

- `AndroidManifest.xml` removes `AD_ID`, `ACCESS_ADSERVICES_AD_ID`, `ACCESS_ADSERVICES_ATTRIBUTION`; `google_analytics_adid_collection_enabled=false`; ad personalization, ad user data and ad storage default to false.
- No `setUserId`; no names, emails, Play Games ids or player text in params (the sanitizer drops PII-looking keys; ids are game-content kinds, never per-seed names).
- Settings → Anonymous usage stats: persisted opt-out (`setAnalyticsCollectionEnabled(false)`).

## DebugView

```bash
adb shell setprop debug.firebase.analytics.app com.tbse.idlefantasy.debug   # enable DebugView (debug app only)
adb shell setprop debug.firebase.analytics.app .none.                       # disable
adb logcat -s IdleAnalytics FA FA-SVC                                       # every call is logged in debug builds
```

`scripts/analytics-debug.sh [serial] [on|off]` wraps these. Never point it at the Play package.
