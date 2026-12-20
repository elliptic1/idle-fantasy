# Game Center and Google Play Games

Release builds enable the shared game services module on both platforms. The stores have matching catalogs of 33 achievements and three high-score leaderboards. These are separate networks. Scores and cloud saves do not transfer between Apple and Google.

## Apple

The Game Center plugin in `ios/App/App/GameCenterPlugin.swift` uses GameKit authentication, native dashboards and best scores. App Store Connect identifiers use `com.tbse.idlefantasy.` followed by the Android resource name. Incremental progress uses the step total in `gamesConfig.ts`.

The iCloud key-value store holds the compressed save under a per-Game-Center-player key. It requires iCloud sign-in. Writes are asynchronous and the local save remains playable offline. Saves of 1,000,000 bytes or more are refused. Test handoff between devices with the same Game Center and iCloud accounts. Check achievements and rankings through TestFlight. Apple uses a shared Game Center environment, so friends may see test scores. The production queue enables Game Center on the app version and includes pending versions of the catalog items in App Review. Internal uploads do not submit anything for review.

Settings opens Game Center’s dashboard, friends, achievements and individual leaderboards. The profile image comes from GameKit.

## Android

Idle Fantasy uses Play Games Services v2 for **achievements**, **leaderboards** and **cloud save** (Saved Games).
It is optional and never in the way. The game works fully offline, signed out, on the web build, and in builds where Play Games hasn't been configured yet.

Settings opens Google’s player search and compares profiles when a player is selected. The app does not import the friends list. Android compares the current snapshot with the last read before writing. A concurrent change triggers another read and conflict check.

## Switching accounts

Both platforms pause cloud sync and score reporting when the platform player changes. The player may return to the previous account or explicitly choose to use the local journey with the new account. Each account has its own achievement queue and submission history. The game still has one active local journey.

## How it fits together

| Piece | File |
|---|---|
| Single source of truth: every achievement and leaderboard (key, name, description, points, type, trigger, hidden, icon) | `src/games/gamesConfig.ts` |
| Tolerant game-state snapshot, the progress metric, and transition detection | `src/games/snapshot.ts` |
| Pure evaluator: idempotent unlocks, offline queue, score throttle | `src/games/evaluator.ts` |
| Cloud-save envelope (gzip + base64) and conflict rules | `src/games/cloud.ts` |
| JS bridge to the native plugin (never throws, never hangs, no-op on web) | `src/games/plugin.ts` |
| Orchestration: 5 s snapshot tick, sign-in state, flush, cloud sync and autosave | `src/games/service.ts` |
| Settings block (avatar and name, sign in, Achievements/Leaderboards, cloud status, Sync now, Load cloud save) | `src/games/settingsRow.ts`, `src/games/games.css` |
| Native Capacitor plugin `PlayGames` (Java, same pattern as `BillingPlugin`) | `android/app/src/main/java/com/tbse/idlefantasy/PlayGamesPlugin.java` |
| Ids (project id 804494729152 set; achievement and leaderboard IDs from Play Console) | `android/app/src/main/res/values/games_ids.xml` |
| Import/verify ids from Play Console | `scripts/import-games-resources.ts` |
| Icons and CSVs for Play Console | `scripts/render-games-icons.ts` → `docs/play-games/` |
| Tests | `tests/games.test.ts` |

Hook points in existing files (kept minimal for easy merges):

- `src/main.ts`: one import, `gamesServices.start({ game, save, toast: showNotice })` after `shop.start()`, and `playGamesRow(),` in `showSettings()`.
- `MainActivity.java`: `registerPlugin(PlayGamesPlugin.class)` and `PlayGamesPlugin.initialize(this)`.
- `android/app/build.gradle`: `com.google.android.gms:play-services-games-v2:22.1.0`.
- `AndroidManifest.xml`:
  - `<meta-data android:name="com.google.android.gms.games.APP_ID" android:value="@string/game_services_project_id"/>`.
  - A `tools:node="remove"` entry for the SDK's `PlayGamesInitProvider`. Otherwise it would auto-initialize PGS at process start even with a placeholder id. `MainActivity` calls `PlayGamesPlugin.initialize(this)` instead, which runs `PlayGamesSdk.initialize()` only for a real numeric id. It runs before `super.onCreate`, so v2's automatic launch sign-in still happens.

Most achievements are **derived from a snapshot of the live save every 5 seconds**, so the game doesn't need event hooks for them.

### Behaviour

- **Sign-in.** v2 signs the player in automatically at launch and shows only Play's small "Welcome back" banner. There is no blocking prompt. If the automatic attempt fails or the player declines, Settings › Google Play Games shows a **Sign in to Google Play Games** button, which calls `signIn()`.
- **Never blocks.** Every native call resolves with `{signedIn:false}` or `{ok:false}` on failure. A native watchdog resolves after 30 s, and the JS side has its own timeout too. Nothing awaits Play Games on the game's main path.
- **Off by default (build flags).** Play Games needs two switches: gradle `-PplayGames=on`, which sets the `play_games_enabled` bool resource, and `VITE_PLAY_GAMES=1` for the web layer (settings row and service start). Without both, nothing initializes. The Play build (`.github/workflows/release.yml`) sets both since 2026-12-15; local and debug builds stay off unless you pass them. Project id 804494729152 (Cloud project idle-fantasy-517001) is in games_ids.xml.
- **Unconfigured builds.** While the flag is off or `game_services_project_id` is a placeholder (not numeric), `PlayGamesPlugin.isConfigured()` is false. `PlayGamesSdk.initialize` is never called, the plugin logs once (`PlayGames: Play Games not configured`), and all calls return `reason:"unconfigured"`. An achievement or leaderboard whose id is still a placeholder returns `reason:"unknown-id"` and stays queued locally.
- **Idempotent achievements.** Unlocked keys are remembered in localStorage `idle-fantasy.games`. Play is called only until it confirms. Incremental achievements use `setStepsImmediate`, which is idempotent.
- **Offline queue.** Unlocks and scores made offline or signed out stay queued. They are flushed when sign-in succeeds, on resume, and on every tick while signed in.
- **Leaderboard throttle.** At most one submission per leaderboard per 60 s, and only when the score beats the last one submitted.
- **Silent first run.** The first evaluation on an existing save unlocks earlier progress without toasts. They are still sent to Play.
- **Toasts.** Signed-in players get Play's own unlock popup. Otherwise the game shows a small in-game notice: `Achievement: <name>`.
- **Web build.** Everything no-ops. Settings shows "Google Play Games · Game services unavailable". Achievements are still tracked locally.

## Resource-name mapping (mechanical)

| Local key in `gamesConfig.ts` | Android string resource |
|---|---|
| achievement `first_kill` | `@string/achievement_first_kill` |
| leaderboard `total_gold` | `@string/leaderboard_total_gold` |
| (project) | `@string/game_services_project_id` (also referenced by the manifest `APP_ID` meta-data) |

So the rule is `achievement_<key>` and `leaderboard_<key>`. The placeholder value is `REPLACE_WITH_ID_FROM_PLAY_CONSOLE`.

Play Console's **Get resources** export names ids after the *display name* (`achievement_steel_christened`), not after our key. The export also defines `package_name`, which would clash with `strings.xml`. **Never paste the export into `res/`.** Use the import script, which maps Console names to keys by display name:

```bash
# Save Console's export (Achievements or Leaderboards page › Get resources › Android) to a file, then:
npx tsx scripts/import-games-resources.ts ~/Downloads/games-ids.xml          # dry run: prints found / missing / extra
npx tsx scripts/import-games-resources.ts ~/Downloads/games-ids.xml --write  # writes res/values/games_ids.xml
npx tsx scripts/import-games-resources.ts --check                             # verify the current games_ids.xml
npx tsx scripts/import-games-resources.ts --placeholders                      # regenerate all placeholders
```

The script exits with code 1 while any id is missing. Create the achievements in Console with **exactly** the names below so the display-name mapping works. Otherwise, rename the Console resource names to `achievement_<key>` before importing.

## Achievements

| # | Key | Name | Description | Points | Type | Hidden | Trigger | Icon |
|---|---|---|---|---|---|---|---|---|
| 1 | `first_kill` | Steel Christened | Defeat your first foe. | 5 | standard | no | totalKills ≥ 1 | `achievement_first_kill.png` |
| 2 | `first_boss` | Waystone Relit | Defeat your first guardian. | 20 | standard | no | bossesDefeated ≥ 1 | `achievement_first_boss.png` |
| 3 | `first_town` | Warm Hearth | Reach your first town. | 10 | standard | no | towns ≥ 1 | `achievement_first_town.png` |
| 4 | `hero_level_10` | Seasoned | Raise a hero to level 10. | 10 | standard | no | maxHeroLevel ≥ 10 | `achievement_hero_level_10.png` |
| 5 | `hero_level_25` | Veteran | Raise a hero to level 25. | 20 | standard | no | maxHeroLevel ≥ 25 | `achievement_hero_level_25.png` |
| 6 | `hero_level_50` | Champion | Raise a hero to level 50. | 40 | standard | no | maxHeroLevel ≥ 50 | `achievement_hero_level_50.png` |
| 7 | `hero_level_100` | Living Legend | Raise a hero to level 100. | 80 | standard | no | maxHeroLevel ≥ 100 | `achievement_hero_level_100.png` |
| 8 | `party_level_100` | Fellowship Rising | Reach a total party level of 100. | 20 | standard | no | partyLevel ≥ 100 | `achievement_party_level_100.png` |
| 9 | `party_level_400` | Banner of Four | Reach a total party level of 400. | 60 | standard | no | partyLevel ≥ 400 | `achievement_party_level_400.png` |
| 10 | `first_ocean_crossing` | Over the Horizon | Cross an ocean by boat. | 25 | standard | no | oceanCrossings ≥ 1 | `achievement_first_ocean_crossing.png` |
| 11 | `first_sea_monster` | Deep Water | Defeat a sea monster. | 15 | standard | no | seaMonsterKills ≥ 1 | `achievement_first_sea_monster.png` |
| 12 | `first_kraken` | Tentacle Tamer | Defeat a Kraken. | 40 | standard | yes | krakenKills ≥ 1 | `achievement_first_kraken.png` |
| 13 | `biome_briarwood` | Into the Briars | Reach Briarwood. | 10 | standard | no | visited biome 1 | `achievement_biome_briarwood.png` |
| 14 | `biome_amber_dunes` | Sand in Your Boots | Reach the Amber Dunes. | 15 | standard | no | visited biome 2 | `achievement_biome_amber_dunes.png` |
| 15 | `biome_moonfen` | Lanterns on the Water | Reach Moonfen. | 15 | standard | no | visited biome 3 | `achievement_biome_moonfen.png` |
| 16 | `biome_rimecrest` | Snowsong | Reach Rimecrest. | 20 | standard | no | visited biome 4 | `achievement_biome_rimecrest.png` |
| 17 | `biome_ember_ruins` | Still Smouldering | Reach the Ember Ruins. | 25 | standard | no | visited biome 5 | `achievement_biome_ember_ruins.png` |
| 18 | `biome_glasscoral_shoals` | Tidewalker | Reach the Glasscoral Shoals. | 30 | standard | no | visited biome 6 | `achievement_biome_glasscoral_shoals.png` |
| 19 | `biome_skyspire_steppe` | Pillars of the Wind | Reach the Skyspire Steppe. | 35 | standard | no | visited biome 7 | `achievement_biome_skyspire_steppe.png` |
| 20 | `biome_starfall_crater` | Where the Star Fell | Reach Starfall Crater. | 40 | standard | no | visited biome 8 | `achievement_biome_starfall_crater.png` |
| 21 | `biome_veilward_rim` | Edge of the Mist | Reach the Veilward Rim. | 60 | standard | no | visited biome 9 | `achievement_biome_veilward_rim.png` |
| 22 | `gold_1k` | Pocket Change | Earn 1,000 gold in total. | 5 | standard | no | goldTotal ≥ 1,000 | `achievement_gold_1k.png` |
| 23 | `gold_100k` | Full Coffers | Earn 100,000 gold in total. | 15 | standard | no | goldTotal ≥ 100,000 | `achievement_gold_100k.png` |
| 24 | `gold_1m` | Treasury | Earn 1,000,000 gold in total. | 30 | standard | no | goldTotal ≥ 1,000,000 | `achievement_gold_1m.png` |
| 25 | `gold_1b` | Mountain of Gold | Earn 1,000,000,000 gold in total. | 75 | standard | no | goldTotal ≥ 1,000,000,000 | `achievement_gold_1b.png` |
| 26 | `first_gear_upgrade` | Fresh from the Forge | Upgrade a piece of gear. | 5 | standard | no | gearUpgraded ≥ 1 | `achievement_first_gear_upgrade.png` |
| 27 | `fully_outfitted` | Fully Outfitted | Upgrade all 12 pieces of your party’s gear. | 20 | incremental (12 steps) | no | gearUpgraded ≥ 12 | `achievement_fully_outfitted.png` |
| 28 | `first_retreat` | Live to Fight Again | Survive a guardian that was too strong, and regroup. | 10 | standard | no | retreats ≥ 1 | `achievement_first_retreat.png` |
| 29 | `first_offline_reward` | While You Were Away | Collect rewards your party earned while you were away. | 5 | standard | no | offlineCollects ≥ 1 | `achievement_first_offline_reward.png` |
| 30 | `first_shard` | Starstruck | Find a Star Shard. | 25 | standard | no | shards ≥ 1 | `achievement_first_shard.png` |
| 31 | `first_spell` | First Spell | Teach a hero their first spell. | 5 | standard | no | spellsKnown ≥ 1 | `achievement_first_spell.png` |
| 32 | `streak_3` | Three Days on the Road | Play on 3 days in a row. | 10 | standard | no | streakDays ≥ 3 | `achievement_streak_3.png` |
| 33 | `streak_7` | A Week of Wandering | Play on 7 days in a row. | 25 | incremental (7 steps) | no | streakDays ≥ 7 | `achievement_streak_7.png` |

Total points: 825 / 1000.

Stats come from `snapshot.ts`. On 1.0 (this branch) they are all derived from the save, except `towns`, `oceanCrossings`, `seaMonsterKills`, `krakenKills` and `shards`: those need Big World events (see below). Biome indices are the ten region palettes in `BIOMES`: 0 Sunpetal Downs, 1 Briarwood, 2 Amber Dunes, 3 Moonfen, 4 Rimecrest, 5 Ember Ruins, 6 Glasscoral Shoals, 7 Skyspire Steppe, 8 Starfall Crater, 9 Veilward Rim. On Big World, every generated region uses one of these palettes (big-world-design §2.6). To add a biome, add a `BIOMES` row; its achievement is generated automatically.

Derived without hooks:
- **Guardian retreat**: the region's gate drops from 24/24 kills, same region.
- **Offline reward collected**: `pending` goes from set to null.
- **Streaks**: local play days, kept by the games module.

## Leaderboards

| Key | Name | Description | Score | Ordering | Icon |
|---|---|---|---|---|---|
| `farthest_explored` | Farthest Explored | Highest region danger level your party has reached. (stat `farthest`) | Numeric, no decimals | Larger is better | `leaderboard_farthest_explored.png` |
| `total_gold` | Total Gold Earned | Lifetime gold earned. (stat `goldTotal`) | Numeric, no decimals | Larger is better | `leaderboard_total_gold.png` |
| `total_hero_level` | Total Hero Level | Sum of all four heroes’ levels. (stat `partyLevel`) | Numeric, no decimals | Larger is better | `leaderboard_total_hero_level.png` |

`farthest` is the region number on 1.0 (`unlocked + 1`). On Big World it is the highest danger level reached: `region_entered.level`, or a `maxLevel` save field if one is added.

## Cloud save (Saved Games)

- One snapshot slot: `idle-fantasy-main`. The payload is a JSON envelope `{v:1, progress, savedAt, enc:'gzip', data:<base64 gzip of the game's own save string>}`. That's a few KB, against Play's 3 MB limit, which is also checked natively.
- The save format and versioning are unchanged. The cloud carries exactly what localStorage `idle-fantasy.v2` holds, and loading it goes through `readSave()`, so migrations apply.
- **Progress metric** (`progressMetric()` in `snapshot.ts`), monotonic during play:
  `progress = farthest × 1e10 + floor(log10(1 + xpTotal + goldTotal) × 1e8)`.
  The region or danger reached dominates, and lifetime earnings break ties. It is also sent as the snapshot's `progressValue`.
- **Rule** (Todd 2026-12-15: keep the furthest-along save, ask when that is ambiguous; `resolveSaves`/`planSync` in `cloud.ts`, tests in `tests/cloud-save.test.ts`). The two saves are compared on three counts: `farthest` (highest danger level beaten, `renown` on save v4), total party level, and lifetime XP + gold.
  - No cloud save: upload. This is how an existing local save moves up on first sign-in.
  - One save is at least as far on every count and ahead on one: it wins without asking. If that is the cloud save, it loads automatically: this device's save is copied to localStorage `idle-fantasy.v2.cloud-backup`, the game reloads, and a toast says "Cloud save loaded". A reinstall or a new device therefore picks up the same journey.
  - Equal on every count: the newer save wins.
  - Each is ahead on something: a "Two saves found" window asks which journey to keep (Settings › Google Play Games offers the same choice if it was closed). Keeping this device's save copies the cloud one to `idle-fantasy.v2.cloud-replaced` before overwriting it. Nothing uploads until the player chooses.
  - A cloud save this version can't read (newer envelope or newer save) is never overwritten.
- The cloud carries the whole save string, so every save field travels, including fields added later (for example a ship location).
- The native Saved Games conflict resolution (two devices writing the same snapshot, `RESOLUTION_POLICY_MANUAL` → `PlayGamesPlugin.prefer`) still uses the snapshot `progressValue` (`progressMetric()`), ties to the newer one.
- **When it syncs**: after sign-in, on app resume (at most once a minute), and on **Sync now**. None of these block the UI.
- **Autosave**: every 3 minutes while signed in and the save changed, and when the app goes to the background. It never overwrites a cloud save with more progress, and it only uploads after the cloud slot has been read this session.

## World events

The game subscribes to the following world events in `main.ts`. Offline rewards are reported directly by `collectAway` because a claim can happen between ticks.

| Event | Feeds |
|---|---|
| `region_entered {biome, level}` | biome achievements, `farthest` leaderboard |
| `town_arrived` / `port_arrived {first}` | `first_town` |
| `ocean_crossed` | `first_ocean_crossing` |
| `sea_monster_killed {monsterType}` | `first_sea_monster`, and `first_kraken` when `monsterType` contains "kraken" |
| `boss_defeated {sea, name}` | `bossesDefeated` (Kraken Matriarch also counts for `first_kraken`) |
| `shard_found {counted, total}` | `first_shard` |
| `retreat` | `first_retreat` when the party retreats from a guardian |
| `offline_collected` | `first_offline_reward` |

## Debug builds

The debug variant is `com.tbse.idlefantasy.debug`. Sign-in only works there if Play Console has an extra Android credential for that package, signed with the debug keystore's SHA-1 (`keytool -list -v -keystore ~/.android/debug.keystore -alias androiddebugkey -storepass android`). Without it, sign-in quietly returns `signedIn:false`. Release testing uses the real package.

## Play Console setup reference

The existing project has credentials, testers, Saved Games enabled and draft resources. Do not recreate it. Use the following checklist only for a fresh setup.

Known facts:
- Package: `com.tbse.idlefantasy`.
- **Upload key certificate SHA-1**: `0A:A8:95:FC:02:89:A6:3B:4B:65:9C:60:49:91:EB:89:A0:37:56:0D`. This is a public certificate fingerprint.
- **App signing key SHA-1**: not known yet. Read it from Play Console › Idle Fantasy › Test and release › App integrity › App signing.

Steps (do **not** publish to production):

1. **Create the PGS project.** Play Console › Idle Fantasy › Grow users › Play Games Services › Setup and management › Configuration. Choose "No, my game doesn't use Google APIs" to create a new Games project, and name it "Idle Fantasy".
2. **Properties.** Set display name, description and category (Role Playing / Casual), and upload the icon and feature graphic from `docs/`.
3. **Credentials.** Configuration › Credentials › Add credential › Android.
   - Package `com.tbse.idlefantasy`. Let Console create (or link) the Google Cloud OAuth client.
   - Add **both** SHA-1s: the upload key above, and the app-signing key from App integrity. The app-signing key is what Play-installed builds are signed with.
   - Optional, for dev builds: package `com.tbse.idlefantasy.debug` with the debug keystore SHA-1.
   - Also complete the OAuth consent screen if Console asks for it (app name, support email, privacy policy `https://elliptic1.github.io/idle-fantasy/privacy.html`).
4. **Achievements.** Create all achievements from the table above (or `docs/play-games/achievements.csv`), in that order.
   - Use exact names, descriptions, points and the Incremental flag with step counts (`fully_outfitted` 12, `streak_7` 7).
   - Set initial state *Hidden* only for `first_kraken`.
   - Icons: `docs/play-games/icons/achievement_<key>.png` (512×512 PNG, as Console requires).
   - Console has no official bulk import, so enter them one by one. The CSV mirrors the form fields.
5. **Leaderboards.** Create the 3 leaderboards from the table (or `leaderboards.csv`): format Numeric, no decimals; ordering Larger is better; no limits; icons `docs/play-games/icons/leaderboard_<key>.png` (512×512).
6. **Saved Games.** Configuration › Properties: turn **Saved Games ON**.
7. **Get resources.** On the Achievements page, use Get resources › Android XML. Save it and hand it to the repo owner, who runs `npx tsx scripts/import-games-resources.ts <file> --write`. Commit the generated `games_ids.xml`; ids are not secret.
8. **Testers.** Setup and management › Testers: add the license-tester / internal-testing Google accounts, including Todd's. Until the PGS project is published, only these accounts can sign in.
9. **Publish PGS changes to testers only.** Review and publish the Games configuration ("Publish" on the Play Games Services page publishes the *Games project*, not the app). Leave app production releases untouched. Ship the app build containing the real ids to the **internal testing** track.

## Testing with a license tester

1. Run `--check`. It must show all ids present, the project id numeric, and exit code 0.
2. Build a release bundle and upload it to the internal testing track. Install it from the Play Store testing link on a device signed in with a tester account.
3. Launch. Expect the "Welcome back" banner, and Settings should show your avatar and name. Earn `first_kill`: it unlocks within about 5 s, and Play shows its popup.
4. Achievements and Leaderboards open Play's UIs. Scores appear within about 60 s.
5. Cloud save:
   - Play for a few minutes, or tap Sync now. "last synced just now" should appear.
   - Clear app data (or reinstall) and relaunch: after the automatic sign-in the game reloads by itself and shows "Cloud save loaded", with your progress back.
   - The old save is kept at `idle-fantasy.v2.cloud-backup`.
6. Offline: enable airplane mode and earn an achievement. It stays queued. Reconnect and resume the app; it is sent.
7. Unconfigured or emulator builds: logcat shows `PlayGames: Play Games not configured` once, and the game behaves normally.
