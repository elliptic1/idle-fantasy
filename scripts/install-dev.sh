#!/usr/bin/env bash
# Build the side-by-side DEBUG APK (com.tbse.idlefantasy.debug, "Idle Fantasy (dev)").
# Safe to re-run. Never touches the Play build (com.tbse.idlefantasy) or any release keys:
# it uses the default Android debug keystore.
#
#   scripts/install-dev.sh            # build only
#   scripts/install-dev.sh <serial>   # build, then `adb -s <serial> install -r` the .debug app
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"
SERIAL="${1:-}"

# JDK 21 for Gradle 8.14 / AGP (JDK 25 is too new for this toolchain).
if [[ -z "${JAVA_HOME:-}" ]]; then
  for j in /usr/lib/jvm/java-21-openjdk-amd64 /usr/lib/jvm/java-17-openjdk-amd64; do
    [[ -d "$j" ]] && { export JAVA_HOME="$j"; break; }
  done
fi
SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$HOME/Android/Sdk}}"
[[ -f android/local.properties ]] || echo "sdk.dir=$SDK" > android/local.properties

[[ -d node_modules ]] || npm ci
npm run build
npx cap sync android
(cd android && ./gradlew --no-daemon -q assembleDebug)

SRC="android/app/build/outputs/apk/debug/app-debug.apk"
mkdir -p dist-dev
cp "$SRC" dist-dev/idle-fantasy-dev.apk
APK="$ROOT/dist-dev/idle-fantasy-dev.apk"
echo "package: com.tbse.idlefantasy.debug"
echo "apk:     $APK"
echo "bytes:   $(stat -c %s "$APK")"
echo "sha256:  $(sha256sum "$APK" | cut -d' ' -f1)"

if [[ -n "$SERIAL" ]]; then
  # -r replaces only an existing .debug install; the Play package is a different app id.
  adb -s "$SERIAL" install -r "$APK"
fi
