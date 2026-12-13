#!/usr/bin/env bash
# Toggle Firebase Analytics DebugView for the side-by-side DEBUG app and tail its analytics logs.
#   scripts/analytics-debug.sh [serial] [on|off]
# Only targets com.tbse.idlefantasy.debug; the Play package (com.tbse.idlefantasy) is untouched.
set -euo pipefail
SERIAL="${1:-}"; MODE="${2:-on}"
ADB=(adb); [[ -n "$SERIAL" ]] && ADB=(adb -s "$SERIAL")
if [[ "$MODE" == off ]]; then
  "${ADB[@]}" shell setprop debug.firebase.analytics.app .none.
  echo "DebugView off"; exit 0
fi
"${ADB[@]}" shell setprop debug.firebase.analytics.app com.tbse.idlefantasy.debug
"${ADB[@]}" shell setprop log.tag.FA VERBOSE
"${ADB[@]}" shell setprop log.tag.FA-SVC VERBOSE
echo "DebugView on for com.tbse.idlefantasy.debug — restart the app, then open Firebase → Analytics → DebugView"
"${ADB[@]}" logcat -v time -s IdleAnalytics FA FA-SVC
