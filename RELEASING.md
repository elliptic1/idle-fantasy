# Releasing Idle Fantasy

Idle Fantasy uses two long-lived release branches:

- **`develop`** → **Internal testing** (Google Play `internal` track + Apple TestFlight internal testers). Every commit pushed or merged to `develop` builds both apps for testing without going to public review.
- **`main`** → **Production stores** (Google Play `production` + App Store Connect daily batch). Only tested changes promoted from `develop` to `main` go to players.

## Version numbers

- Format: `major.minor.patch`, e.g. `1.1.32`. Both stores always use the same version format.
- **Every release on `main` adds 1 to the patch** over the newest `vX.Y.Z` tag and creates an annotated tag `vX.Y.Z` (recording `build:<code>`).
- **`develop` internal builds** preview the upcoming version number (`nextVersion`) without creating a `vX.Y.Z` tag.
- To bump minor or major, set `version` in `package.json`, the iOS `MARKETING_VERSION`, and the Android fallback `versionName` to the new number (for example `1.2.0`).
- **Build number:** `10,000,000 + GITHUB_RUN_NUMBER` in `.github/workflows/release.yml` (fallback `major × 1,000,000 + minor × 10,000 + patch`). Sharing one workflow counter across `develop` and `main` guarantees build numbers strictly increase and never collide between internal testing and production.

## Internal testing (`develop`)

1. **Merge or push.** Non-draft PRs targeting `develop` auto-merge (`.github/workflows/auto-merge.yml`) and trigger `release.yml` on `develop`. Agents ship work via `scripts/ship.sh`.
2. **Build both.** `release.yml` builds:
   - Signed Android AAB (`VITE_ANALYTICS=1`, `VITE_PLAY_GAMES=1`) → uploaded immediately to **Google Play `internal` track** (`submit_internal`).
   - Signed iOS archive → uploaded to **App Store Connect**, with TestFlight "What to Test" notes and internal beta group distribution (`scripts/store-submit.py testflight`). Export compliance (`ITSAppUsesNonExemptEncryption = false`) is already set in `Info.plist`, so processed builds are available to TestFlight internal testers automatically.

## Store production (`main`)

1. **Promote.** When `develop` is tested and ready to ship to players, promote `develop` to `main` (`scripts/promote.sh`, which runs the full test suite first, or merge a PR to `main`; PRs to `main` never auto-merge).
2. **Check.** The Release run stops at once, without a version or a build, if the commit isn't on `develop` (or a merge of it): everything goes through internal testing first (Todd 2026-12-20).
   Then `release.yml` picks the next `vX.Y.Z` patch, creates and pushes an annotated git tag `vX.Y.Z` (`build:<code>`), and writes the "What's new" text from `Player-note:` lines since the previous tag.
3. **Build both.** Android and iOS build from tag `vX.Y.Z` with the exact same version and build code.
4. **Submit to Google Play.** Once both builds succeed, `submit` checks `scripts/store-submit.py prepare` and uploads the AAB to Google Play `production` at 100%.
5. **App Store: the daily batch.** The iOS build waits in App Store Connect. Every hour on `main`, `scripts/apple-queue.py` checks for the newest succeeded `main` release tag (`build:<code>` / succeeded `release.yml` run on `main`, so `develop` TestFlight builds are never picked) and submits one batch a day at **8 pm New York** once Apple has approved the previous batch.
6. **Retries.** Every hour, `scripts/store-sync.py` checks the canonical `vX.Y.Z` run on `main` and re-runs failed jobs if needed (up to 24 attempts).

## Browser version

Every push to `main` also publishes the same code to GitHub Pages (`.github/workflows/pages.yml`):
`docs/` as it is, plus a fresh `npm run build` in `play/` (https://elliptic1.github.io/idle-fantasy/play/).
The built game is no longer committed under `docs/play`. Pages is set to "GitHub Actions" in the repo
settings. To republish by hand: `gh workflow run pages.yml --ref main`.

## Where to look

- GitHub → Actions → **Release**: each run's summary shows whether it is **Internal testing (`develop`)** or **Releasing (`main`)**, its version, build number, and "What's new" text.
- Google Play Console → Internal testing / Production, and App Store Connect → TestFlight / App Store tab.

## Secrets (GitHub → Settings → Secrets)

- Google Play: `PLAY_SERVICE_ACCOUNT_JSON`, plus the signing key `IF_KEYSTORE_B64`, `IF_STORE_PASSWORD`, `IF_KEY_ALIAS` and `IF_KEY_PASSWORD`.
- App Store Connect: `ASC_KEY_ID`, `ASC_ISSUER_ID` and `ASC_KEY_P8` (Admin role for cloud signing).
