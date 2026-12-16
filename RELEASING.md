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

## One version number on both stores

The newest `vX.Y.Z` git tag is the **canonical version**: the one version both stores are heading to. Each number always means the same code on both stores.

How the pipeline enforces it:

- **One place decides the number.** Only the Release workflow's first step picks a version (`scripts/next-version.mjs`) and tags it. The Play job and the App Store job both receive that version and build number. Neither works one out for itself. Numbers only go up.
- **Stores only get the canonical version.** The App Store step (`scripts/asc-release.py --version X`) submits that exact version's build, never "the newest build". Play gets it in the same run.
- **A slow or failed store catches up to the same number.** Every hour, `scripts/store-sync.py` compares the canonical version with what Play production and the App Store have.
  - If one store's job failed, it re-runs that job with the same version and build number, up to 3 attempts.
  - If Apple is busy reviewing an older version, it submits the canonical build as soon as that review ends.
  - The other store never waits for it.
  - The run's summary shows a table: canonical, Play, App Store. A red sync run means a store failed 3 times and needs a look, or a new merge.
- **A lagging store may skip numbers, but never shows a different line.** Suppose Play ships 1.1.3 and then 1.1.4 while Apple is still reviewing 1.1.2. When that review ends, iOS goes straight to 1.1.4, the canonical version, so both stores end on the same number. iOS never ships its own numbering, and it never gets a version Play won't also have. The skip is forced by the stores. Apple reviews one version at a time, so shipping every patch on iOS would fall further behind with every merge. Google also replaces a release that is still in review when a newer one arrives.

## Review timing

Neither store publishes instantly. Both review every production update.

- **Google Play:** an update to an app that is already published is usually reviewed within a few hours, and sometimes takes a day or more. New permissions, a changed Data safety form or a policy flag can make it take longer. Players get it once it's approved.
- **Apple:** a review usually takes about a day, and occasionally longer. **Apple reviews one version at a time.** New builds still upload during a review. The hourly sync submits the canonical version when the current review ends (see above). We don't swap each new build into a waiting review, because that would send the app to the back of Apple's queue every time.
- **Rejections:** if either store rejects a version, the next merge goes out anyway. On iOS the hourly sync submits the canonical build. Fix whatever the reviewer flagged in a normal change.

## Where to look

- GitHub → Actions → **Release**: each run's summary shows the version, the build number and the "What's new" text.
- Play Console → Production, and App Store Connect → App Store tab, show review status.

## Secrets (GitHub → Settings → Secrets)

- Google Play: `PLAY_SERVICE_ACCOUNT_JSON`, plus the signing key `IF_KEYSTORE_B64`, `IF_STORE_PASSWORD`, `IF_KEY_ALIAS` and `IF_KEY_PASSWORD`.
- App Store Connect: `ASC_KEY_ID`, `ASC_ISSUER_ID` and `ASC_KEY_P8`, the API key file's text. The key needs the Admin role, because the iOS build uses Apple's cloud signing.
