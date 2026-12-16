# Agent notes for Idle Fantasy

## Finishing a task: ship it with `~/bin/if-integrate.sh` (mandatory)

Work that is committed in a worktree but never reaches `main` is lost work
(audit 2026-12-10: finished branches sat unmerged for hours; threads raced each other's test runs).
When your task is done, commit on your branch in your own worktree and run, as its own user unit:

```
systemd-run --user --unit=if-integrate-<slug> ~/bin/if-integrate.sh <your-worktree> --no-phone
```

**Merges are one at a time; Play builds are batched (Todd 2026-12-13).**

- `if-integrate.sh` takes a machine-wide lock (one integration at a time), rebases onto `main`,
  runs the per-merge checks: `npx tsc --noEmit`, a web build (`vite build` to a temp dir) and the
  tests RELATED to your change (`scripts/related-tests.mjs`: changed tests, tests within 2 import
  hops of a changed file, long simulation tests only when 1 hop away, tests that name a changed
  file, smoke tests; the full suite when package/tsconfig/vite config change or most tests are
  related; `--full` forces it). Then it fast-forwards `main` and pushes it to GitHub. Exit 0 means
  merged and pushed; anything else is not done: read the message, fix, re-run. Never fast-forward
  `main` by hand outside this script. Log: `~/if-integrate-log.txt`, details in `~/if-integrate-logs/`.
- A push does **not** build. `~/bin/if-batch-build.sh` (systemd `--user` timer `if-batch-build.timer`,
  every 5 min, the only automatic dispatcher) starts `.github/workflows/play-internal.yml` once the
  integration queue is empty (no `if-integrate-*` unit, nothing on the lock) and `main` has
  commits newer than the last successful Play build. While merges keep flowing it still builds at
  most every ~45 min. One run = one batch: the FULL test suite (4 shards), the signed AAB, and only
  if every shard passes, the upload to the Play **internal** track named with the bare package.json version (e.g. `1.1.1`, Todd 2026-12-15:
  every store and track shows the same version); builds of one version differ only by versionCode (1000 + run).
  One version for every store: package.json `version`, the iOS `MARKETING_VERSION` and the Android fallback
  `versionName` must match (tests/version-aligned.test.ts); bump all three to the next version once a store release ships.
  Both stores ship the SAME version with the same notes; fixes bump the patch (1.1.1, 1.1.2...). Play production:
  `gh workflow run play-internal.yml --ref main -f production=true -f release_notes="..."` (versionName = the bare
  package.json version, goes to Play review). iOS: archive + upload with that MARKETING_VERSION, submit in App Store Connect.
- Batch status: `~/bin/if-batch-build.sh --status` (tip, last Play build, unbuilt commits, queue,
  what it will do). Log: `~/if-integrate-logs/batch-build.log`. Force a build now:
  `~/bin/if-batch-build.sh --now`. The run's summary page lists the batch's commits and the What's new text.
- Tradeoff: per merge only related tests run, so a merge can break an unrelated test without being
  stopped. The batch run then fails, nothing uploads, its summary names the batch's commits and the
  failing tests; fix it through `if-integrate.sh` like any change. The next batch starts from the last
  successful Play build, so nothing is skipped in the notes. A failed tip is retried once
  automatically (transient errors), then waits for a new commit (or `--now`).
- `tests/ci-env-sensitive.txt` lists test files that read the real clock and fail on GitHub's fast
  runners but pass here: CI only warns on them, and every merge runs them locally instead. Make such a
  test deterministic and remove its line rather than adding more.
- Dev (debug) builds no longer go to the phone by default (Todd plays the Play build); `--phone`
  opts in for a one-off.

## Commit messages: add a `Player-note:` line (Play "What's new", Todd 2026-12-12)

Every batched Play build uploads to the Play internal track, and its "What's new" text is built
from all the commits since the previous Play build (the whole batch) by `scripts/whatsnew.mjs`
(500-character limit, English, one `• ` bullet per change: duplicates dropped, newest first, notes
over 140 characters shortened, whole bullets only, the rest summed up as "• And more."). Give every commit a trailer line in its message body:

```
Lava fields have lava: lava pools and rivers in the lava biome; lava is impassable (Todd 2026-12-12)

Player-note: The lava fields now have glowing lava pools and rivers
```

- Player-facing change: `Player-note: <one short sentence a player understands>` (no file names,
  no jargon, about 80 characters at most). Several `Player-note:` lines make several bullets.
- Not player-facing (tests, CI, refactors, tooling, docs): `Player-note: none`.
- If any commit since the last Play build has a `Player-note:` line (even `none`), the notes are
  made of `Player-note:` lines only, so one line per feature is enough: put it on the feature's
  last commit (or an empty `git commit --allow-empty` "Release notes for ..." commit).
- With no `Player-note:` anywhere the script guesses from the subjects (skips `chore:`/`test:`/
  `CI:`/`refactor:`/`docs:`/merge commits, commits touching only tools/, tests/, scripts/, docs,
  screenshots or CI, and subjects naming code like `HeldCounter: ...`), which is often clumsy.
- Try it: `node scripts/whatsnew.mjs --base origin/main --out /tmp/wn` prints the notes for
  your commits. The run summary and the CI log show them under "What's new", and the "Report Play
  track state" step prints the batch's commits and the `releaseNotes` Play stored for each release.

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

