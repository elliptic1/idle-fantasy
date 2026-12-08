#!/bin/bash
# StoreKit end-to-end test (AppTests/StoreKitFlowTests) on an iOS simulator from the command line.
# iOS 26 storekitd only accepts StoreKitTest sessions from apps "installed for development": the app's
# own executable must carry a get-task-allow __TEXT,__entitlements section (Xcode's Cmd-U does this).
# Usage: ios/scripts/storekit-test.sh <simulator-udid> [derived-data-dir]
set -euo pipefail
cd "$(dirname "$0")/../App"
SIM="$1"; DD="${2:-build/storekit-dd}"
ENT="$PWD/../scripts/sim-get-task-allow.plist"
xcodebuild build-for-testing -project App.xcodeproj -scheme App -destination "id=$SIM" -derivedDataPath "$DD" \
  CODE_SIGNING_ALLOWED=NO ENABLE_DEBUG_DYLIB=NO \
  OTHER_LDFLAGS="\$(inherited) -Xlinker -sectcreate -Xlinker __TEXT -Xlinker __entitlements -Xlinker $ENT"
xcodebuild test-without-building -project App.xcodeproj -scheme App -destination "id=$SIM" -derivedDataPath "$DD" \
  -only-testing:AppTests/StoreKitFlowTests
