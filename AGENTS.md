# Agent notes for Idle Fantasy

## Dev builds go to Todd's phone

After **every** dev (debug) build, agents must run:

```
~/bin/if-push-phone.sh <path/to/app-debug.apk>
```

- Dev builds are `com.tbse.idlefantasy.debug` ("Idle Fantasy (dev)", `assembleDebug` /
  `scripts/install-dev.sh`). The script refuses any other package. Never touch, uninstall or
  replace the Play-installed `com.tbse.idlefantasy`.
- Debug builds get a monotonically increasing versionCode (minutes since epoch, or
  `-PdevVersionCode=<n>`) and versionName `<release>-dev+<sha>`, so each dev build upgrades the
  previous one in place. Release/Play versionCode is unaffected.
- `android/app/build.gradle` already runs it automatically after `assembleDebug`
  (task `pushDebugToPhone`, non-fatal). Pass `-PskipPhonePush` (or set `IF_SKIP_PHONE_PUSH=1`) to skip it.
  If you built with the push skipped, or the build log shows a `pushDebugToPhone` warning, run the
  script by hand once the problem is fixed.
- On todd-aosp-machine the script scp's the APK to the Mac mini (`todds-mac-mini`, Tailscale,
  `~/idle-fantasy-builds/`) and runs the Mac's `~/bin/if-push-phone.sh`, which does
  `adb install -r` (keeps data) and launches the app. If the Mac is unreachable the APK is left in
  `~/if-outbox/` and the script exits non-zero. Log: `~/if-push-phone.log`.
- Report the result (OK / which failure) and the commit hash that was pushed.
- No Play uploads, release builds or pushes to the remote as part of this.
