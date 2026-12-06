// Analytics configuration. One checked-in key per platform; nothing here is secret.
//
// Web (GitHub Pages build): GA4 measurement ID of the Firebase web app "Idle Fantasy Web"
// (Firebase project tbse-play-apps, app 1:599790673078:web:ba0c6e510b3a130de4da17), which streams
// into GA4 property "TBSE Play Apps - Prod" (properties/567595571). Set to '' to disable web analytics.
export const WEB_MEASUREMENT_ID = 'G-RLHQX3N823';

// Android: configured by android/app/google-services.json (Firebase apps com.tbse.idlefantasy and
// com.tbse.idlefantasy.debug in tbse-play-apps). Without that file the Firebase SDK is not
// initialised and the native plugin silently no-ops.

/** Send web analytics from `vite dev` too (normally dev only logs to the console). */
export const WEB_SEND_IN_DEV = false;
