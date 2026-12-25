#!/usr/bin/env bash
# Standalone check for EmulatorFingerprints (no Android SDK). Exit 0 on pass.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$ROOT/android/app/src/main/java/com/tbse/idlefantasy/EmulatorFingerprints.java"
OUT="$(mktemp -d)"
trap 'rm -rf "$OUT"' EXIT
javac -d "$OUT" "$SRC"
cat > "$OUT/Check.java" <<'JAVA'
import com.tbse.idlefantasy.EmulatorFingerprints;
public class Check {
  static void assertFalse(boolean v, String msg) { if (v) throw new AssertionError(msg); }
  static void assertTrue(boolean v, String msg) { if (!v) throw new AssertionError(msg); }
  public static void main(String[] a) {
    assertFalse(EmulatorFingerprints.isLikelyEmulator(
      "OnePlus/OnePlus8Pro/OnePlus8Pro:11/RKQ1.201105.002/2102012059:user/release-keys",
      "IN2025", "OnePlus", "OnePlus", "OnePlus8Pro", "OnePlus8Pro", "qcom", "release-keys"),
      "IN2025 must not be blocked by model alone");
    assertFalse(EmulatorFingerprints.isLikelyEmulator(
      "google/tokay/tokay:17/BP11.250926.009/123:user/release-keys",
      "Pixel 10 Pro XL", "Google", "google", "tokay", "tokay", "tokay", "release-keys"),
      "Pixel must not match");
    assertFalse(EmulatorFingerprints.isLikelyEmulator(
      "samsung/dm3qxxx/dm3q:14/UP1A.231005.007/S9280:user/release-keys",
      "SM-S9280", "samsung", "samsung", "dm3q", "dm3qxxx", "qcom", "release-keys"),
      "Samsung must not match");
    assertTrue(EmulatorFingerprints.isLikelyEmulator(
      "generic/sdk_gphone64_arm64/emulator:16/AE3A.240806.036/123:userdebug/test-keys",
      "sdk_gphone64_arm64", "Google", "google", "emu64a", "sdk_gphone64_arm64", "ranchu", "test-keys"),
      "AVD should match");
    assertTrue(EmulatorFingerprints.isLikelyEmulator(
      "generic/generic_x86/generic_x86:11/RSR1.210722.013/123:userdebug/test-keys",
      "Android SDK built for x86", "unknown", "generic", "generic_x86", "sdk_x86", "goldfish", "test-keys"),
      "generic_x86 should match");
    assertTrue(EmulatorFingerprints.isLikelyEmulator(null, null, null, null, null, null, null, null),
      "null Build fields should match");
    System.out.println("EmulatorFingerprints: ok");
  }
}
JAVA
javac -cp "$OUT" -d "$OUT" "$OUT/Check.java"
java -cp "$OUT" Check
