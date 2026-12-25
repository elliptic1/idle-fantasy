package com.tbse.idlefantasy;

import android.content.ContentResolver;
import android.content.Context;
import android.os.Build;
import android.provider.Settings;

/**
 * Detects automated test farms (Firebase Test Lab / Play Pre-Launch Report) and common emulators
 * so Analytics can be fully suppressed before they inflate GA4 first_open / activeUsers.
 *
 * Do not hardcode consumer device models (e.g. IN2025): real players may own those phones.
 * Emulator Build-string checks live in {@link EmulatorFingerprints} (plain-javac testable).
 */
public final class TestEnvironment {

    public static final String REASON_NONE = "";
    public static final String REASON_FIREBASE_TEST_LAB = "firebase_test_lab";
    public static final String REASON_TEST_HARNESS = "test_harness";
    public static final String REASON_EMULATOR = "emulator";

    private TestEnvironment() {}

    /** Why analytics should stay off, or {@link #REASON_NONE} when this looks like a normal device. */
    public static String suppressReason(Context context) {
        if (context == null) return REASON_NONE;
        String lab = firebaseTestLabReason(context.getContentResolver());
        if (!lab.isEmpty()) return lab;
        if (isRunningInTestHarness()) return REASON_TEST_HARNESS;
        if (EmulatorFingerprints.isLikelyEmulator(
                Build.FINGERPRINT, Build.MODEL, Build.MANUFACTURER, Build.BRAND,
                Build.DEVICE, Build.PRODUCT, Build.HARDWARE, Build.TAGS)) {
            return REASON_EMULATOR;
        }
        return REASON_NONE;
    }

    public static boolean shouldSuppress(Context context) {
        return !suppressReason(context).isEmpty();
    }

    /**
     * Firebase Test Lab / Google Play Pre-Launch Report set this system setting to {@code "true"}.
     * See https://firebase.google.com/docs/test-lab/android/android-studio#analyze_test_results
     */
    static String firebaseTestLabReason(ContentResolver resolver) {
        if (resolver == null) return REASON_NONE;
        try {
            if ("true".equals(Settings.System.getString(resolver, "firebase.test.lab"))) {
                return REASON_FIREBASE_TEST_LAB;
            }
        } catch (Exception ignored) {
            // Settings can throw on locked-down / headless environments; treat as not Test Lab.
        }
        return REASON_NONE;
    }

    static boolean isRunningInTestHarness() {
        try {
            return android.app.ActivityManager.isRunningInTestHarness()
                    || android.app.ActivityManager.isUserAMonkey();
        } catch (Exception e) {
            return false;
        }
    }

}
