# Releasing Idle Fantasy

Every change that lands on `main` goes to players on both stores. There are no manual steps, no testers and no staged rollout.

## Version numbers

- Format: `major.minor.patch`, e.g. `1.1.2`. Both stores always use the same number for the same code.
- **Every merge to main adds 1 to the patch**: 1.1.2, 1.1.3, 1.1.4...
- Git tags record it: each release is tagged `v1.1.2` and so on. The newest tag is the latest version.
- To bump minor or major, set `version` in `package.json`, the iOS `MARKETING_VERSION` and the Android fallback `versionName` to the new number (for example `1.2.0`). The next merge ships it, and patches count up from there.
- Build number: one number for both stores, worked out from the version: `major × 1,000,000 + minor × 10,000 + patch`. 1.1.2 becomes 1010002. It always goes up, as both stores require. The Play versionCode and the iOS build number are the same value.

## What happens on each merge

1. **Merge.** A pull request to `main` merges as soon as it opens (`.github/workflows/auto-merge.yml`). There are no approvals or checks to wait on. Make it a **draft** to hold it back. Pushes straight to `main` count too: agents ship each change with `scripts/ship.sh` (or `if-integrate.sh` on the Linux box), one change per release.
2. **Version.** The Release workflow (`.github/workflows/release.yml`) picks the next version, tags the commit and writes the "What's new" text from the commits' `Player-note:` lines.
3. **Build both.** In parallel, the workflow:
   - builds the signed Android app with the same GitHub Actions build that `play-internal.yml` used (same signing secrets, analytics and Play Games switches);
   - builds the iOS app with Xcode on a Mac runner and uploads it to App Store Connect using the App Store Connect API key.

   Uploading isn't submitting. Neither store has been asked to review anything yet.
4. **Submit both, together.** One final job in the same workflow run submits the same version to both stores, back to back:
   1. `scripts/store-submit.py prepare` gets the App Store side ready (details under "Apple" below), but doesn't send it yet.
   2. The same Google Play Action as before (`r0adkll/upload-google-play`) sends the release to production at 100%, which also submits it for Google's review.
   3. `scripts/store-submit.py send` sends the App Store review submission right after, set to release automatically when approved.
5. If merges arrive during a release, they wait and go out together as the next version.

## Same version, submitted to both stores at the same time

The newest `vX.Y.Z` git tag is the **canonical version**. Every release submits that version to Google Play and the App Store in the same step of the same run, triggered by the same merge. After that, only the review times differ.

How the pipeline enforces it:

- **One place picks the number.** Only the first step of the Release workflow picks a version (`scripts/next-version.mjs`) and tags it. Both builds get that version and build number. Numbers only go up.
- **One place submits.** The `submit` job in `.github/workflows/release.yml` is the only code that submits to either store, and both platforms run in that one workflow run. It runs only after **both** builds succeed, and it does Play and Apple back to back. If either build fails, neither store gets anything.
- **Apple is checked first.** Anything Apple could refuse happens before Google gets the release. If Apple can't take it now, nothing is submitted to either store, and the run turns red.
- **Retries keep them together.** Every hour, `scripts/store-sync.py` checks the canonical version's run. If it failed, it re-runs the failed jobs with the same version and build number, so both stores are submitted together again. It gives up after about a day (24 tries), and by then the next merge usually brings a new version anyway. A store that already has the version is skipped on a retry. Nothing ever submits an older version over a newer one.
- **Every version goes to both stores.** No number is submitted to only one store. A version replaced by a newer one before it was approved never reaches players on either store, and the newer one goes out on both.

## Review timing

Neither store publishes instantly. Both review every production update.

- **Google Play:** an update to an app that is already published is usually reviewed within a few hours, and sometimes takes a day or more. New permissions, a changed Data safety form or a policy flag can make it take longer. If a newer release arrives while one is still in review, Google reviews the newer one instead.
- **Apple:** a review usually takes about a day. **Apple allows only one version in review at a time.** To submit the new version alongside Play, the pipeline withdraws any older version that is still waiting for review and turns it into the new version. **Cost: every merge sends iOS to the back of Apple's queue.** If merges come more often than Apple finishes a review (roughly daily), iOS players won't get updates until there's a quiet day. If Apple has already started reviewing, or is releasing an approved version, and won't let it be withdrawn, nothing is submitted to either store until that finishes. The hourly sync then submits both.
- **Rejections:** if either store rejects a version, fix what the reviewer flagged in a normal change. The next merge submits a new version to both stores.

## Where to look

- GitHub → Actions → **Release**: each run's summary shows the version, the build number and the "What's new" text.
- Play Console → Production, and App Store Connect → App Store tab, show review status.

## Secrets (GitHub → Settings → Secrets)

- Google Play: `PLAY_SERVICE_ACCOUNT_JSON`, plus the signing key `IF_KEYSTORE_B64`, `IF_STORE_PASSWORD`, `IF_KEY_ALIAS` and `IF_KEY_PASSWORD`.
- App Store Connect: `ASC_KEY_ID`, `ASC_ISSUER_ID` and `ASC_KEY_P8`, the API key file's text. The key needs the Admin role, because the iOS build uses Apple's cloud signing.
