package com.tbse.idlefantasy;

import android.app.Application;
import android.util.Log;

import com.google.firebase.FirebaseApp;
import com.google.firebase.analytics.FirebaseAnalytics;

/**
 * Earliest practical place to mute Firebase Analytics on Test Lab / emulator devices, before
 * Capacitor / the WebView start logging game events. Firebase's own InitProvider still runs first;
 * this stops collection before first_open is usually dispatched.
 */
public class IdleFantasyApp extends Application {
    private static final String TAG = "IdleAnalytics";

    @Override
    public void onCreate() {
        super.onCreate();
        String reason = TestEnvironment.suppressReason(this);
        if (reason.isEmpty()) return;
        try {
            if (FirebaseApp.getApps(this).isEmpty()) {
                Log.i(TAG, "test environment (" + reason + "): Firebase not configured; nothing to suppress");
                return;
            }
            FirebaseAnalytics.getInstance(this).setAnalyticsCollectionEnabled(false);
            Log.i(TAG, "test environment (" + reason + "): analytics collection disabled");
        } catch (Exception e) {
            Log.w(TAG, "test environment suppress failed", e);
        }
    }
}
