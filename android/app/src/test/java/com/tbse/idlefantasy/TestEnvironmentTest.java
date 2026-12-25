package com.tbse.idlefantasy;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class TestEnvironmentTest {

    @Test
    public void consumerPhonesAreNotTreatedAsEmulators() {
        // OnePlus 8 Pro (IN2025) appears a lot in Pre-Launch Report, but real owners exist — never
        // block by model alone.
        assertFalse(EmulatorFingerprints.isLikelyEmulator(
                "OnePlus/OnePlus8Pro/OnePlus8Pro:11/RKQ1.201105.002/2102012059:user/release-keys",
                "IN2025", "OnePlus", "OnePlus", "OnePlus8Pro", "OnePlus8Pro", "qcom", "release-keys"));
        assertFalse(EmulatorFingerprints.isLikelyEmulator(
                "google/tokay/tokay:17/BP11.250926.009/123:user/release-keys",
                "Pixel 10 Pro XL", "Google", "google", "tokay", "tokay", "tokay", "release-keys"));
        assertFalse(EmulatorFingerprints.isLikelyEmulator(
                "samsung/dm3qxxx/dm3q:14/UP1A.231005.007/S9280:user/release-keys",
                "SM-S9280", "samsung", "samsung", "dm3q", "dm3qxxx", "qcom", "release-keys"));
    }

    @Test
    public void avdAndGenericImagesAreEmulators() {
        assertTrue(EmulatorFingerprints.isLikelyEmulator(
                "generic/sdk_gphone64_arm64/emulator:16/AE3A.240806.036/123:userdebug/test-keys",
                "sdk_gphone64_arm64", "Google", "google", "emu64a", "sdk_gphone64_arm64",
                "ranchu", "test-keys"));
        assertTrue(EmulatorFingerprints.isLikelyEmulator(
                "generic/generic_x86/generic_x86:11/RSR1.210722.013/123:userdebug/test-keys",
                "Android SDK built for x86", "unknown", "generic", "generic_x86", "sdk_x86",
                "goldfish", "test-keys"));
        assertTrue(EmulatorFingerprints.isLikelyEmulator(
                "unknown", "Emulator", "Genymotion", "generic", "generic", "vbox86p", "vbox86", "test-keys"));
    }

    @Test
    public void nullBuildFieldsCountAsEmulator() {
        assertTrue(EmulatorFingerprints.isLikelyEmulator(null, null, null, null, null, null, null, null));
    }

    @Test
    public void firebaseTestLabReasonNeedsTrueSetting() {
        assertEquals(TestEnvironment.REASON_NONE, TestEnvironment.firebaseTestLabReason(null));
    }
}
