# Agent notes for Idle Fantasy

## Every change ships to both stores. Finishing a task = pushing it to `main` (mandatory)

**Todd 2026-12-16: every change he asks for goes to Google Play and the App Store as its own patch
version** (the App Store in that day's batch). A task is not done until its commit is on `origin/main` and its Release run has started.
Don't stop at "tests pass", don't leave the change uncommitted, and don't ask Todd whether to commit or
push. That is never his job. (Audit 2026-12-16: 7 finished changes never shipped. Threads left them
uncommitted in the shared checkout, or committed them locally and never pushed, "so as not to sweep up
another thread's work".)

How to finish, on any machine (Mac or Linux):

1. **Work in your own worktree from `origin/main`**, not in the shared `~/workspace/idle-fantasy`
   checkout. Other threads edit that checkout at the same time. If you already edited it, copy only
   your own hunks into a fresh worktree (`git worktree add -b <slug> <dir> origin/main`, then
   `git diff -- <your files> | git -C <dir> apply`). Leave the other threads' edits where they are.
2. **Commit only your change**, one change per commit, with a `Player-note:` line (below).
3. **Ship it:** `scripts/ship.sh <your-worktree>`. It rebases onto `origin/main`, typechecks, runs the
   tests, waits for a running Release to finish (pushes made while a release runs are folded into one
   version, so yours would lose its own number), then pushes to `main`. Exit 0 means shipped. Anything
   else means not shipped: fix it and run it again.
   On the Linux box, `systemd-run --user --unit=if-integrate-<slug> ~/bin/if-integrate.sh <worktree> --no-phone`
   does the same with a machine-wide lock. Use either one, but use one.
4. **Report** the commit hash, and the version once the run tags it (`git fetch --tags; git tag --points-at <sha>`).

Two changes you were asked for in one thread are two commits. Ship them one after the other so each
gets its own version. The only way to hold a change back is when Todd says so: then open a **draft** PR.

What happens after the push (RELEASING.md):

- **Every push to `main` is a production release on both stores.** `.github/workflows/release.yml`
  tags the next patch (`v1.1.2`, `v1.1.3`...), builds Android and iOS, sends Google Play production that
  version at once, and uploads the iOS build to App Store Connect. The App Store gets the uploaded builds
  as one batch at most once a day, after Apple approved the previous batch (`scripts/apple-queue.py`,
  hourly; Todd 2026-12-16). Don't submit to either store by hand and never bump versions by hand for a patch. package.json `version` (= iOS `MARKETING_VERSION`
  = Android fallback `versionName`, tests/version-aligned.test.ts) is only the floor: raise all three to
  bump minor/major. The hourly `scripts/store-sync.py` re-runs a failed release for the same version.
- No CI tests gate the release, so `main` must always be shippable: the checks in `ship.sh` /
  `if-integrate.sh` are the last ones before players get the change.
- PRs to `main` merge themselves as soon as they open (`.github/workflows/auto-merge.yml`) and then release.
- `tests/ci-env-sensitive.txt` lists test files that read the real clock and fail on GitHub's fast
  runners but pass here. CI only warns on them, and every ship runs them locally. Make such a test
  deterministic and remove its line rather than adding more.
- Dev (debug) builds don't go to the phone by default (Todd plays the store build). `--phone` opts in.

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

