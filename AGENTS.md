# Agent notes for Idle Fantasy

## Finishing a task: ship it with `~/bin/if-integrate.sh` (mandatory)

Work that is committed in a worktree but never reaches `big-world` and the phone is lost work
(audit 2026-12-10: finished branches sat unmerged for hours; threads raced each other's 20-minute
test runs). When your task is done, commit on your branch in your own worktree and run:

```
~/bin/if-integrate.sh <your-worktree>        # add --no-phone only if Todd asked for no install
```

It takes a machine-wide lock (one integration at a time), rebases onto `big-world`, runs
`npx tsc --noEmit` + the full suite, fast-forwards `big-world`, builds the debug APK from that commit
and pushes it to the phone (retrying). Exit 0 means merged AND installed; anything else is not
done: read the message, fix, re-run. Never fast-forward `big-world` by hand outside this script.
Log: `~/if-integrate-log.txt` (one line per run), details in `~/if-integrate-logs/`.

## Commit messages: add a `Player-note:` line (Play "What's new", Todd 2026-12-12)

Every push to `big-world` uploads to the Play internal track, and its "What's new" text is built
from the commits since the previous Play build by `scripts/whatsnew.mjs` (500-character limit,
English, one `• ` bullet per change). Give every commit a trailer line in its message body:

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
- Try it: `node scripts/whatsnew.mjs --base origin/big-world --out /tmp/wn` prints the notes for
  your commits. The CI log shows them under "What's new", and the "Report Play track state" step
  prints the `releaseNotes` Play stored for each release.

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

