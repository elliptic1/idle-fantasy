package com.tbse.idlefantasy;

import java.util.Locale;

/**
 * Pure Build-string heuristics for AVD / generic emulator images.
 * No Android framework imports — unit-testable with plain javac.
 * Tuned so real OnePlus / Samsung / Pixel hardware does not match.
 */
public final class EmulatorFingerprints {
    private EmulatorFingerprints() {}

    public static boolean isLikelyEmulator(
            String fingerprint, String model, String manufacturer, String brand,
            String device, String product, String hardware, String tags) {
        String fp = safe(fingerprint);
        String mod = safe(model);
        String man = safe(manufacturer);
        String br = safe(brand);
        String dev = safe(device);
        String prod = safe(product);
        String hw = safe(hardware);
        String tg = safe(tags);

        if (fp.isEmpty() || fp.startsWith("generic") || fp.startsWith("unknown")
                || fp.contains("generic_x86") || fp.contains("emulator") || fp.contains("vbox")) {
            return true;
        }
        if (mod.contains("google_sdk") || mod.contains("emulator") || mod.contains("android sdk built for")
                || mod.contains("sdk_gphone") || mod.equals("sdk") || mod.equals("sdk_x86")
                || mod.equals("sdk_x86_64") || mod.equals("virtualbox")) {
            return true;
        }
        if (man.contains("genymotion") || man.equals("unknown")) return true;
        if (br.startsWith("generic") && dev.startsWith("generic")) return true;
        if (prod.contains("sdk_gphone") || prod.contains("google_sdk") || prod.equals("sdk")
                || prod.contains("sdk_x86") || prod.contains("vbox") || prod.contains("emulator")
                || prod.contains("simulator")) {
            return true;
        }
        if (hw.contains("goldfish") || hw.contains("ranchu") || hw.contains("vbox") || hw.equals("ttvm")) {
            return true;
        }
        // Emulator system images commonly use test-keys; production OEM builds use release-keys.
        if (tg.contains("test-keys") && (prod.contains("sdk") || hw.contains("goldfish") || hw.contains("ranchu"))) {
            return true;
        }
        return false;
    }

    private static String safe(String s) {
        return s == null ? "" : s.toLowerCase(Locale.US);
    }
}
