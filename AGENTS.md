# Agent notes for Idle Fantasy

## Finishing a task: ship it with `~/bin/if-integrate.sh` (mandatory)

Work that is committed in a worktree but never reaches `main` is lost work
(audit 2026-12-10: finished branches sat unmerged for hours; threads raced each other's test runs).
When your task is done, commit on your branch in your own worktree and run, as its own user unit:

```
systemd-run --user --unit=if-integrate-<slug> ~/bin/if-integrate.sh <your-worktree> --no-phone
```

**Merges are one at a time; every merge to `main` ships to both stores (Todd 2026-12-16).**

- `if-integrate.sh` takes a machine-wide lock (one integration at a time), rebases onto `main`,
  runs the per-merge checks: `npx tsc --noEmit`, a web build (`vite build` to a temp dir) and the
  tests RELATED to your change (`scripts/related-tests.mjs`: changed tests, tests within 2 import
  hops of a changed file, long simulation tests only when 1 hop away, tests that name a changed
  file, smoke tests; the full suite when package/tsconfig/vite config change or most tests are
  related; `--full` forces it). Then it fast-forwards `main` and pushes it to GitHub. Exit 0 means
  merged and pushed; anything else is not done: read the message, fix, re-run. Never fast-forward
  `main` by hand outside this script. Log: `~/if-integrate-log.txt`, details in `~/if-integrate-logs/`.
- **Every push to `main` is a production release on both stores** (Todd 2026-12-16, RELEASING.md):
  `.github/workflows/release.yml` tags the next patch (`v1.1.2`, `v1.1.3`...), builds, and sends it to
  Google Play production and App Store review. No CI tests gate it; only a broken build stops it. So
  `main` must always be shippable: if-integrate's checks are the last ones before players get it.
  Never bump versions by hand for a patch. package.json `version` (= iOS `MARKETING_VERSION` = Android
  fallback `versionName`, tests/version-aligned.test.ts) is only the floor: raise all three to bump
  minor/major (e.g. 1.2.0). The old batch builds (play-internal.yml, `if-batch-build.timer`) and the
  Play internal track are retired.
- One version, submitted to both stores at the same time: the newest `vX.Y.Z` tag is the canonical
  version. Only the `submit` job of release.yml submits, after both builds: App Store readied, the Play
  Action uploads to production, App Store sent, back to back. Never submit to one store alone. The hourly `scripts/store-sync.py` re-runs a failed
  canonical run (RELEASING.md).
- PRs to `main` merge themselves as soon as they open (`.github/workflows/auto-merge.yml`) and then
  release. Open a **draft** PR to hold something back.
- `tests/ci-env-sensitive.txt` lists test files that read the real clock and fail on GitHub's fast
  runners but pass here: CI only warns on them, and every merge runs them locally instead. Make such a
  test deterministic and remove its line rather than adding more.
- Dev (debug) builds no longer go to the phone by default (Todd plays the Play build); `--phone`
  opts in for a one-off.

## Commit messages: add a `Player-note:` line (Play "What's new", Todd 2026-12-12)

Every release's "What's new" (Play and App Store) is built from the commits since the previous
release tag by `scripts/whatsnew.mjs`
(500-character limit, English, one `• ` bullet per change: duplicates dropped, newest first, notes
over 140 characters shortened, whole bullets only, the rest summed up as "• And more."). Give every commit a trailer line in its message body:

```
Lava fields have lava: lava pools and rivers in the lava biome; lava is impassable (Todd 2026-12-12)

Player-note: The lava fields now have glowing lava pools and rivers
```

- Player-facing change: `Player-note: <one short sentence a player understands>` (no file names,
  no jargon, about 80 characters at most). Several `Player-note:` lines make several bullets.
- Not player-facing (tests, CI, refactors, tooling, docs): `Player-note: none`.
- If any commit since the last release has a `Player-note:` line (even `none`), the notes are
  made of `Player-note:` lines only, so one line per feature is enough: put it on the feature's
  last commit (or an empty `git commit --allow-empty` "Release notes for ..." commit).
- With no `Player-note:` anywhere the script guesses from the subjects (skips `chore:`/`test:`/
  `CI:`/`refactor:`/`docs:`/merge commits, commits touching only tools/, tests/, scripts/, docs,
  screenshots or CI, and subjects naming code like `HeldCounter: ...`), which is often clumsy.
- Try it: `node scripts/whatsnew.mjs --base origin/main --out /tmp/wn` prints the notes for
  your commits. The Release run summary shows them, and the "Play track state" step prints the
  `releaseNotes` Play stored for each release.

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

## On-screen messages: never cover anything (Todd 2026-12-12)

Toasts (`#notice`), item cards (`#loot-card`), monster banners (`.bst-banner`) and modal windows
(`PixelModal`) are placed by `src/ui/overlayHost.ts` (geometry in `src/ui/overlayLayout.ts`): it measures
the HUD, tab bar, hint, open panel and floating buttons and puts a message in the free band, above an open
panel (a panel too tall shrinks from its top edge via `--toast-reserve`), behind nothing. Takeovers (title,
cutscene, modal window) hold toasts (their clock stops: `NoticeQueue.freeze`); any panel holds item cards
and banners; modal windows queue. Do not position a new pop-up with a fixed `top`/`bottom`: add it to the
host, or mark a floating control `data-overlay="avoid"` so messages keep off it. Check with
`PLAYWRIGHT=<playwright pkg> node tools/overlay-shot/run.mjs` (screenshots in ~/if-screenshots/no-overlap,
exit 1 on any overlap; also tests/overlay-dom.test.ts).

