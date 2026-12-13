# Decision log (party AI)

A ring buffer of the last 2000 decisions the walking party's autopilot made, with time, place and a short
reason. Added 2026-12-11 after the party got stuck by a Rock Golem group in Sunpetal Downs (dev+61d9de6):
next time the heroes do something odd, pull the log and send it.

- Code: `src/bigworld/decide-log.ts` (the pure ring buffer), `src/decideSink.ts` (where it goes on a
  device), calls in `src/world.ts` (`this.decide(...)` / `this.decideNote(...)`), native side
  `android/app/src/main/java/com/tbse/idlefantasy/DecideLogPlugin.java` (JS name `IdleDecideLog`).
- Kept across restarts: the buffer is saved to `localStorage` and restored at launch.
- Cheap: one entry per decision or change, never per frame; the same entry twice in a row only bumps a
  count (`(x12 until 20:41:07)`), a state re-checked every second (the current target, the route kind)
  is logged only when it changes.

## Getting it off the phone

The phone (Pixel 10 Pro XL) talks adb to the **Mac mini** (wireless debugging, `/opt/homebrew/bin/adb`),
not to the AOSP box. Builds reach it through `~/bin/if-push-phone.sh` (AOSP box -> scp -> the Mac's own
`~/bin/if-push-phone.sh`). Only the debug app `com.tbse.idlefantasy.debug` (any `dev+<sha>` build from
this change on) has the log; `run-as` works because it is a debuggable build.

On the Mac mini:

```sh
# the serial (wireless adb): the Pixel in `adb devices`
S=$(adb devices | awk 'NR>1 && $2=="device"{print $1; exit}')

# the whole log (last 2000 decisions, oldest first), saved every 10 s and when the app goes to the background
adb -s "$S" shell run-as com.tbse.idlefantasy.debug cat files/decide-log.txt > decide-log.txt

# live, as it happens (new lines are mirrored to logcat once a second)
adb -s "$S" logcat -s IFDecide
# or what logcat still holds
adb -s "$S" logcat -d -s IFDecide > decide-logcat.txt
```

From the AOSP box, through the Mac:

```sh
ssh -i ~/.ssh/t3_mac_mini todds-mac-mini \
  'S=$(/opt/homebrew/bin/adb devices | awk "NR>1 && \$2==\"device\"{print \$1; exit}"); /opt/homebrew/bin/adb -s "$S" shell run-as com.tbse.idlefantasy.debug cat files/decide-log.txt' > decide-log.txt
```

Tip: background the app for a second first (or wait 10 s) so the file has the newest entries.

In a browser build (or over `chrome://inspect` on the phone), the console has `ifDecideLog.text()`.

## Reading it

```
# Idle Fantasy decision log, com.tbse.idlefantasy.debug 0.0.1-dev+abc1234. Oldest first; times are the phone's local time.
2026-12-11 20:31:02.114 f1:137391.0,444628.4 berth    Rock Golem +1 4.1 ahead, -0.6 across: step round on the right at 4.0 tiles (4.8 to walk)
2026-12-11 20:31:02.114 f1:137391.0,444628.4 target   goal: berth Rock Golem +1 on the right (then toward Shrine of Dawn)
2026-12-11 20:31:05.002 f1:137393.2,444631.0 berth    Rock Golem +1: stepped round it, walk on
```

Columns: local time, where the party stood (`f<cube face>:<a>,<b>` in tiles on that face), kind, message.

| kind | what |
| --- | --- |
| `app` | app started (version) |
| `dest` | a Walk there / story destination set, cleared, arrived |
| `target` | what the autopilot is walking to right now and why (`dest`, `goal`, `wander`, `route`, `free`), logged on change |
| `plan` | a route planned round mountains / water: kind (`goal`, `exit`, `nearest`), detour side, bent |
| `stall` | pressed against something (walked, barely moved): replan, flip the detour side |
| `detour` | a detour that got no closer: other side, or given up |
| `noway` | no way on foot to the destination |
| `foe` | a wild group appeared: the party's call (`fight` / `ignore` / `avoid`) and why; dropped when far |
| `chase` | a group it passed up gives chase (and whether it will catch the party) |
| `berth` | stepping round a group it passes up: side and room, done, or why not (goal beside it, no room) |
| `bump` | touched a group: that is a fight |
| `fight` | a fight started / ended |
| `skip` | a group walked past or outrun |
| `heal` | off to heal (and where), a healer that did not help, trip over |
| `camp` | a detour to a castle camp |
| `danger` | turning aside from a region that is too dangerous |
| `stuck` / `escalate` | no net progress for 10 s (`STUCK_WINDOW`): 1 replan, 2 wider step-round on the other side / drop the side trip, 3 fight the group in the way (or walk on through it on a healing trip or if it is dangerous), 4+ drop every side goal and head straight for the destination |
