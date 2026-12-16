# Releasing Idle Fantasy

Every change that lands on `main` goes to players on both stores. There are no manual steps, no testers and no staged rollout.

## Version numbers

- Format: `major.minor.patch`, e.g. `1.1.2`. Both stores always use the same number for the same code.
- **Every merge to main adds 1 to the patch**: 1.1.2, 1.1.3, 1.1.4...
- Git tags record it: each release is tagged `v1.1.2` and so on. The newest tag is the latest version.
- To bump minor or major, set `version` in `package.json`, the iOS `MARKETING_VERSION` and the Android fallback `versionName` to the new number (for example `1.2.0`). The next merge ships it, and patches count up from there.
- Build number: one number for both stores, worked out from the version: `major × 1,000,000 + minor × 10,000 + patch`. 1.1.2 becomes 1010002. It always goes up, as both stores require. The Play versionCode and the iOS build number are the same value.

## What happens on each merge

1. **Merge.** A pull request to `main` merges as soon as it opens (`.github/workflows/auto-merge.yml`). There are no approvals or checks to wait on. Make it a **draft** to hold it back. Pushes straight to `main` (for example from `if-integrate.sh`) count too.
2. **Version.** The Release workflow (`.github/workflows/release.yml`) picks the next version, tags the commit and writes the "What's new" text from the commits' `Player-note:` lines.
3. **Google Play.** It builds the signed app and uploads it to the **production** track for 100% of users. Google reviews it.
4. **App Store.** It builds and uploads to App Store Connect, then submits for review with "release automatically after approval".
5. If merges arrive during a release, they wait and go out together as the next version. If one store's job fails, the other still ships. In GitHub Actions, click "Re-run failed jobs" to retry with the same version.

## Review timing

Neither store publishes instantly. Both review every production update.

- **Google Play:** an update to an app that is already published is usually reviewed within a few hours, and sometimes takes a day or more. New permissions, a changed Data safety form or a policy flag can make it take longer. Players get it once it's approved.
- **Apple:** a review usually takes about a day, and occasionally longer. **Apple reviews one version at a time.** While a version is waiting for or in review, new builds are still uploaded, and a check that runs every hour submits the newest one once the current review finishes. So iOS can skip numbers. For example, Play gets 1.1.2, 1.1.3 and 1.1.4 while iOS goes straight from 1.1.2 to 1.1.4. Each number still means the same code on both stores. We don't swap a waiting review for each new build, because that would send the app to the back of Apple's queue every time.
- **Rejections:** if either store rejects a version, the next merge goes out anyway. On iOS the hourly check submits the newest build. Fix whatever the reviewer flagged in a normal change.

## Where to look

- GitHub → Actions → **Release**: each run's summary shows the version, the build number and the "What's new" text.
- Play Console → Production, and App Store Connect → App Store tab, show review status.

## Secrets (GitHub → Settings → Secrets)

- Google Play: `PLAY_SERVICE_ACCOUNT_JSON`, plus the signing key `IF_KEYSTORE_B64`, `IF_STORE_PASSWORD`, `IF_KEY_ALIAS` and `IF_KEY_PASSWORD`.
- App Store Connect: `ASC_KEY_ID`, `ASC_ISSUER_ID` and `ASC_KEY_P8`, the API key file's text. The key needs the Admin role, because the iOS build uses Apple's cloud signing.
