# Agent notes for Idle Fantasy

## Every change goes to internal testing on `develop` first; `main` ships to the stores

**Todd 2026-12-20 ("send changes to internal testing first"): every change he asks for lands on `develop` so he can test it in internal testing (Google Play internal track + TestFlight) before it ships to the public stores.** A normal task is not done until its commit is on `origin/develop` and its internal testing Release run has started. Do **not** push changes straight to `main` unless Todd explicitly asks to release to the Play Store and App Store.

How to finish a task, on any machine (Mac or Linux):

1. **Work in your own worktree from `origin/develop`**, not in the shared `~/workspace/idle-fantasy`
   checkout. Other threads edit that checkout at the same time. If you already edited it, copy only
   your own hunks into a fresh worktree (`git worktree add -b <slug> <dir> origin/develop`, then
   `git diff -- <your files> | git -C <dir> apply`). Leave the other threads' edits where they are.
2. **Commit only your change**, one change per commit, with a `Player-note:` line (below).
3. **Ship to internal testing (`develop`):** `scripts/ship.sh <your-worktree>`. It rebases onto
   `origin/develop`, typechecks, runs the tests your change can affect, then pushes to `develop` (which builds and uploads
   to Google Play's `internal` track and App Store Connect / TestFlight). Exit 0 means pushed and
   queued. Anything else means not shipped: fix it and run it again.
   Use it on the Linux box too (`~/bin/if-integrate.sh` pushed to `main` and is retired).
4. **Promote to stores (`main`) only when Todd asks:** run `scripts/promote.sh <your-worktree>`, which
   releases everything on `develop`. Tell him first what else is on it (`git log origin/main..origin/develop`). Report the commit hash and the tagged `vX.Y.Z`
   version (`git fetch --tags; git tag --points-at <sha>`).

**Running tests (Todd 2026-12-22: take turns, skip unnecessary tests).** Always go through `npm test`; never start
`tsx --test`, `npx tsx` or `xargs` test loops yourself, they skip the queue and overload the machine for every thread.

- `npm test`: only the tests your branch can affect. `npm test -- tests/x.test.ts`: just that file.
  `npm test -- --all`: everything. You don't need `--all` to ship; `promote.sh` runs it before the stores.
- Test runs and ships take turns, two at a time per machine (scripts/test-lock.sh, Todd 2026-12-27). "waiting for my turn" is normal, not a hang: run
  `ship.sh` and long test runs in the background, and don't kill and restart them (that loses your place).
- `ship.sh` runs the tests itself. Don't run the same ones just before it.

The only way to hold a change back from internal testing is when Todd says so: then open a **draft** PR against `develop`.

What happens after pushing (RELEASING.md):

- **Every push to `develop` builds internal testing.** `.github/workflows/release.yml` picks the
  upcoming `version` and a monotonic build number (`10_000_000 + run_number`) without tagging `vX.Y.Z`,
  uploads Android to Google Play `internal` track, and uploads iOS to App Store Connect (TestFlight
  internal testing).
- **`main` refuses to release a commit that isn't on `develop`** (release.yml, first step), so nothing skips internal testing.
- **Every push to `main` is a production release on both stores.** `.github/workflows/release.yml`
  tags the next patch (`v1.1.2`, `v1.1.3`...), builds Android and iOS, sends Google Play production that
  version at once, and uploads the iOS build to App Store Connect. The App Store gets the uploaded builds
  as one batch at most once a day, after Apple approved the previous batch (`scripts/apple-queue.py`,
  hourly; Todd 2026-12-16). Don't submit to either store by hand and never bump versions by hand for a patch. package.json `version` (= iOS `MARKETING_VERSION`
  = Android fallback `versionName`, tests/version-aligned.test.ts) is only the floor: raise all three to
  bump minor/major. The hourly `scripts/store-sync.py` re-runs a failed `main` release for the same version.
- No CI tests gate the release, so `develop` and `main` must always be shippable: the checks in
  `ship.sh` / `promote.sh` are the last ones before testers or players get the change.
- Non-draft PRs to `develop` merge themselves as soon as they open (`.github/workflows/auto-merge.yml`)
  and trigger internal testing. PRs to `main` do **not** auto-merge.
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
the HUD, tab bar, hint, open panel and floating buttons and puts a message in the free band. An open panel
never moves or resizes for a message (Todd 2026-12-27): news from the world (`showWorldNotice`) waits behind it
and shows once it closes; replies to a panel's own buttons (`showNotice`) go just above it, over the dimmed top bar. Takeovers (title,
cutscene, modal window) hold toasts (their clock stops: `NoticeQueue.freeze`); any panel holds item cards
and banners; modal windows queue. Do not position a new pop-up with a fixed `top`/`bottom`: add it to the
host, or mark a floating control `data-overlay="avoid"` so messages keep off it. Check with
`PLAYWRIGHT=<playwright pkg> node tools/overlay-shot/run.mjs` (screenshots in ~/if-screenshots/no-overlap,
exit 1 on any overlap; also tests/overlay-dom.test.ts).

## Monsters

`docs/monsters.md` is the how-to for adding a monster and the index of all of them (by land, by category, with a
coverage table). Monsters are one line each in `src/monsters/roster.ts`; drawings are in `src/monsters/bodies/`. After a
roster change run `npx tsx tools/monster-index.ts` (tests/monster-index.test.ts fails until you do).
