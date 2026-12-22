// Analytics configuration. One checked-in key per platform; nothing here is secret.

/**
 * Master switch (build time): analytics is OFF unless the build sets VITE_ANALYTICS=1. When off, no backend
 * is created (no gtag.js, no native plugin calls) and the Android build keeps Firebase deactivated
 * (manifest placeholder, see android/app/build.gradle -Panalytics=on). Turn on once the Firebase setup and
 * the privacy policy / Data safety answers for it are live.
 */
export const ANALYTICS_ENABLED = (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_ANALYTICS === '1';
//
// Web (GitHub Pages build): GA4 measurement ID of the Firebase web app "Idle Fantasy Web"
// (Firebase project tbse-play-apps, app 1:599790673078:web:ba0c6e510b3a130de4da17), which streams
// into GA4 property "TBSE Play Apps - Prod" (properties/567595571). Set to '' to disable web analytics.
export const WEB_MEASUREMENT_ID = 'G-RLHQX3N823';

// Android: configured by android/app/google-services.json (Firebase apps com.tbse.idlefantasy and
// com.tbse.idlefantasy.debug in tbse-play-apps). Without that file the Firebase SDK is not
// initialised and the native plugin silently no-ops.
//
// iOS: ios/App/App/GoogleService-Info.plist (Firebase app 1:599790673078:ios:47b22c1402a1d2cbe4da17,
// com.tbse.idlefantasy). Debug builds keep collection deactivated (Info.plist), Release sends.

/** Send web analytics from `vite dev` too (normally dev only logs to the console). */
export const WEB_SEND_IN_DEV = false;
