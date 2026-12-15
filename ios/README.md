# Idle Fantasy on iOS (Capacitor)

Same web game as Android; `ios/` is the Capacitor 8 iOS shell (SPM, no CocoaPods).

## Build & run
    npm ci && npm run build && npx cap sync ios
    open ios/App/App.xcodeproj   # scheme "App", iPhone simulator

- Bundle ID com.tbse.idlefantasy, team CTKW36F3GP, version 1.1.0 (5) (first App Store release was 1.0.0 (4)). iPhone only (portrait), runs on iPad in iPhone mode.
- Safe areas: index.html uses viewport-fit=cover and src/ui/theme.css pads with env(safe-area-inset-*).
- Audio: WebAudio in WKWebView; AppDelegate sets AVAudioSession .ambient (mixes with music, follows the silent switch).
- Icon: Assets.xcassets/AppIcon (concept B sword, the current Android/Play icon, regenerated at 1024² from docs/brand/app-icon-sword/make_icons.py with k=6; opaque RGB, no alpha). Launch screen: Splash image on #20232e.

## Purchases
- One JS bridge, two native backends, chosen by platform:
  - Android: android/.../BillingPlugin.java (Google Play Billing), unchanged.
  - iOS: ios/App/App/IdleBillingPlugin.swift (StoreKit 2), registered as "IdleBilling" in MainViewController.
- src/iap/billing.ts is shared. Token = Play purchase token on Android, StoreKit transaction id on iOS.
- Product IDs are identical on both stores (src/iap/catalog.ts): 8 packs/bundle + 4 gem packs.
  IdleFantasy.storekit and IdleStore.productIDs mirror it; tests/ios-port.test.ts fails if they drift.
- Restore Purchases (App Review): a button in the Shop, shown only when Capacitor.getPlatform() === 'ios'.
  It calls IdleBilling.restorePurchases (AppStore.sync, then unfinished + currentEntitlements) and grants/owns
  through the same token ledger, so nothing is granted twice. Android never shows it.
- Shop/gem pack wording says "the App Store" on iOS (src/iap/gempacks.ts setPackStore); Android text unchanged.
- Local StoreKit config: ios/App/App/IdleFantasy.storekit (set as the Run action's StoreKit configuration in the App scheme).

## Tests
- AppUITests/testStoreScreens: walks title -> prologue -> overworld -> Heroes/Gear/Map -> Shop and saves screenshots (TEST_RUNNER_SHOT_DIR).
- AppTests/StoreKitFlowTests: hosted end-to-end purchase test (SKTestSession -> shop -> buy Gold Sack + Starter Bundle -> grant/finish/Owned).
  Run it with Cmd-U in Xcode. From a plain shell on iOS 26 simulators storekitd refuses the session ("not installed for development");
  ios/scripts/storekit-test.sh is the CLI attempt (embeds get-task-allow), still blocked as of Dec 8 2026.
