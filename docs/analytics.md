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
- `index.ts`: picks the backend. On Android the native side decides per build variant (the manifest's `firebase_analytics_collection_deactivated`); the plugin's `info()` reports `available`, `debug` and `deactivated`. `analyticsLive` is true only when events really go out (Settings shows the opt-out toggle then).
- The custom plugin (`android/app/src/main/java/com/tbse/idlefantasy/AnalyticsPlugin.java`, registered in `MainActivity`) is used instead of `@capacitor-firebase/analytics`: same Firebase SDK (BoM 35.2.0, `firebase-analytics` only), no extra dependency.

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
