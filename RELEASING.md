# Releasing Idle Fantasy

Every change that lands on `main` goes to players on both stores. Google Play gets each version right away; the App Store gets the day's versions together, once a day. There are no manual steps, no testers and no staged rollout.

## Version numbers

- Format: `major.minor.patch`, e.g. `1.1.2`. Both stores always use the same number for the same code.
- **Every merge to main adds 1 to the patch**: 1.1.2, 1.1.3, 1.1.4...
- Git tags record it: each release is tagged `v1.1.2` and so on. The newest tag is the latest version.
- To bump minor or major, set `version` in `package.json`, the iOS `MARKETING_VERSION` and the Android fallback `versionName` to the new number (for example `1.2.0`). The next merge ships it, and patches count up from there.
- Build number: one number for both stores: `10,000,000 + the Release workflow's run number`. It always goes up, as both stores require. The Play versionCode and the iOS build number are the same value.
- `release.yml` can also send a `develop` branch to Play internal testing and TestFlight, but nothing uses it now (Todd 2026-12-18): every change goes to `main`.

## What happens on each merge

1. **Merge.** A pull request to `main` merges as soon as it opens (`.github/workflows/auto-merge.yml`). There are no approvals or checks to wait on. Make it a **draft** to hold it back. Pushes straight to `main` count too: agents ship each change with `scripts/ship.sh` (or `if-integrate.sh` on the Linux box), one change per release.
2. **Version.** The Release workflow (`.github/workflows/release.yml`) picks the next version, tags the commit and writes the "What's new" text from the commits' `Player-note:` lines.
3. **Build both.** In parallel, the workflow:
   - builds the signed Android app with the same GitHub Actions build that `play-internal.yml` used (same signing secrets, analytics and Play Games switches);
   - builds the iOS app with Xcode on a Mac runner and uploads it to App Store Connect using the App Store Connect API key.

   Uploading isn't submitting. Neither store has been asked to review anything yet.
4. **Submit to Google Play.** Once both builds succeed, the same Google Play Action as before (`r0adkll/upload-google-play`) sends the release to production at 100%, which also submits it for Google's review. `scripts/store-submit.py prepare` first checks that it is still the newest version and that Play doesn't already have a newer one.
5. **App Store: the daily batch.** The iOS build waits in App Store Connect. Every hour `scripts/apple-queue.py` (in the Release workflow's hourly sync job) decides whether to send the waiting builds to Apple. It sends the newest one, with a "What's new" covering every change since the version iPhone players have, when all of these are true:
   - Apple approved the last batch: nothing is waiting for review, in review or waiting to be released.
   - The daily send time, **8 pm New York**, has passed since the last batch was sent. So a batch goes out at 8 pm, or, if Apple was still reviewing the last one at 8 pm, in the first hourly check after Apple approves it. Never more than one batch a day.
   - No Release run is building right now (its build joins the batch an hour later).

   Otherwise the builds keep collecting. Run `python3 scripts/apple-queue.py --dry-run` (with the `ASC_*` variables set) to see what it would do and why; each hourly run's summary says the same.
6. If merges arrive during a release, they wait and go out together as the next version.

## Same version on both stores

The newest `vX.Y.Z` git tag is the **canonical version**. Both builds of a version have the same number and code.

- **One place picks the number.** Only the first step of the Release workflow picks a version (`scripts/next-version.mjs`) and tags it. Both builds get that version and build number. Numbers only go up.
- **Both builds or nothing.** Google Play gets a version only after **both** builds succeed, so every version Play has is also waiting for the App Store.
- **Retries.** Every hour, `scripts/store-sync.py` checks the canonical version's run. If it failed, it re-runs the failed jobs with the same version and build number. It gives up after about a day (24 tries), and by then the next merge usually brings a new version anyway. Nothing ever submits an older version over a newer one.
- **iPhone players skip versions.** The App Store gets only the newest version of each day's batch, which contains all the earlier ones. Its number matches the Play version with the same code.

## Review timing

Neither store publishes instantly. Both review every production update.

- **Google Play:** an update to an app that is already published is usually reviewed within a few hours, and sometimes takes a day or more. New permissions, a changed Data safety form or a policy flag can make it take longer. If a newer release arrives while one is still in review, Google reviews the newer one instead.
- **Apple:** a review usually takes about a day, and Apple reviews one version at a time. That's why iOS updates go in one batch a day and never replace a batch Apple is still reviewing: each batch keeps its place in Apple's queue.
- **Rejections:** if either store rejects a version, fix what the reviewer flagged in a normal change. Play gets the fix at once. A rejection holds the App Store queue until a newer build exists; the fix then goes out as the next batch.

## Where to look

- GitHub → Actions → **Release**: each run's summary shows the version, the build number and the "What's new" text.
- Play Console → Production, and App Store Connect → App Store tab, show review status.

## Secrets (GitHub → Settings → Secrets)

- Google Play: `PLAY_SERVICE_ACCOUNT_JSON`, plus the signing key `IF_KEYSTORE_B64`, `IF_STORE_PASSWORD`, `IF_KEY_ALIAS` and `IF_KEY_PASSWORD`.
- App Store Connect: `ASC_KEY_ID`, `ASC_ISSUER_ID` and `ASC_KEY_P8`, the API key file's text. The key needs the Admin role, because the iOS build uses Apple's cloud signing.
