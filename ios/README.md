# Idle Fantasy on iOS (Capacitor)

Same web game as Android; `ios/` is the Capacitor 8 iOS shell (SPM, no CocoaPods).

## Build & run
    npm ci && npm run build && npx cap sync ios
    open ios/App/App.xcodeproj   # scheme "App", iPhone simulator

- Bundle ID com.tbse.idlefantasy, team CTKW36F3GP, version 1.1.0 (2). iPhone only (portrait), runs on iPad in iPhone mode.
- Safe areas: index.html uses viewport-fit=cover and src/ui/theme.css pads with env(safe-area-inset-*).
- Audio: WebAudio in WKWebView; AppDelegate sets AVAudioSession .ambient (mixes with music, follows the silent switch).
- Icon: Assets.xcassets/AppIcon (Crystal Moon, 1024², opaque). Launch screen: Splash image on #20232e.

## Purchases
- One JS bridge, two native backends, chosen by platform:
  - Android: android/.../BillingPlugin.java (Google Play Billing), unchanged.
  - iOS: ios/App/App/IdleBillingPlugin.swift (StoreKit 2), registered as "IdleBilling" in MainViewController.
- src/iap/billing.ts is shared. Token = Play purchase token on Android, StoreKit transaction id on iOS.
- Product IDs are identical on both stores (src/iap/catalog.ts).
- Local StoreKit config: ios/App/App/IdleFantasy.storekit (set as the Run action's StoreKit configuration in the App scheme).

## Tests
- AppUITests/testStoreScreens: walks title -> prologue -> overworld -> Heroes/Gear/Map -> Shop and saves screenshots (TEST_RUNNER_SHOT_DIR).
- AppTests/StoreKitFlowTests: hosted end-to-end purchase test (SKTestSession -> shop -> buy Gold Sack + Starter Bundle -> grant/finish/Owned).
  Run it with Cmd-U in Xcode. From a plain shell on iOS 26 simulators storekitd refuses the session ("not installed for development");
  ios/scripts/storekit-test.sh is the CLI attempt (embeds get-task-allow), still blocked as of Dec 8 2026.
