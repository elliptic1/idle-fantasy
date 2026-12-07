# Analytics (GA4 / Google Analytics for Firebase)

Idle Fantasy sends anonymous gameplay events to GA4. It sends no advertising ID, no user ID, and no personal data.

## Where the data goes

| | Value |
| --- | --- |
| Firebase project | `tbse-play-apps` (number `599790673078`, Spark plan) |
| GA4 property | "TBSE Play Apps - Prod", `properties/567595571` (Firebase link `properties/567595571/firebaseLinks/16488761615`) |
| Android app (release) | `com.tbse.idlefantasy`, "Idle Fantasy", app ID `1:599790673078:android:c7417033245cb1fde4da17` |
| Android app (debug) | `com.tbse.idlefantasy.debug`, "Idle Fantasy (debug)", app ID `1:599790673078:android:5ff5e88e256ff5b9e4da17` |
| Web app | "Idle Fantasy Web", app ID `1:599790673078:web:ba0c6e510b3a130de4da17`, measurement ID **`G-RLHQX3N823`** |
| Android config | `android/app/google-services.json` holds both Idle Fantasy clients only. A full copy is in `~/firebase-config/com.tbse.idlefantasy/` and `~/firebase-config/com.tbse.idlefantasy.debug/`. |
| Web config | `src/analytics/config.ts` → `WEB_MEASUREMENT_ID` |

Debug builds report to their own stream, so dev traffic stays out of the release stream. In GA4, filter by stream or by `app_id` / package name. If you use a comparison or filter, exclude `com.tbse.idlefantasy.debug` from production reports.

## Architecture

```
game code ──► analytics (src/analytics/index.ts, GameAnalytics)
                 │  validates names, trims params to GA4 limits, batches earnings
                 ├── Android: IdleAnalytics Capacitor plugin (AnalyticsPlugin.java) ──► FirebaseAnalytics
                 ├── Web:     gtag.js (G-RLHQX3N823), with the same event names and params
                 └── none:    no-op. Silent in production; logs to the console in dev.
```

- `src/analytics/taxonomy.ts` defines event names, user properties, GA4 limits and sanitizers. It is pure code.
- `src/analytics/core.ts` holds the backend interface, the no-op and memory backends, and `AnalyticsCore`, which validates every call and swallows any error.
- `src/analytics/game.ts` holds the typed helpers below, the earnings batcher, user-property sync and the world-bus bridge.
- `src/analytics/index.ts` picks the backend for the platform and exports the `analytics` singleton.
- The native plugin is registered in `MainActivity` next to `BillingPlugin`, following the same pattern.

### Public API (stable: other modules can call it)

```ts
import { analytics } from './analytics';
analytics.track('event_name', { param: 'value' });     // any valid GA4 event
analytics.screen('heroes');                             // screen_view (de-duplicated)
analytics.setUserProperties({ furthest_danger_tier: 4 });
analytics.flush();                                      // send batched earnings (called on pause)
```

Plus one typed helper per event below (for example `analytics.questAccept({...})` or `analytics.partyWipe(regionId)`).

### Limits enforced in code (`taxonomy.ts`)

- Event names: 40 characters or fewer, `[A-Za-z][A-Za-z0-9_]*`. Reserved names (`session_start`, `first_open`, `in_app_purchase`, …) and the prefixes `firebase_`, `google_` and `ga_` are rejected.
- Each event keeps at most 25 params. Param names are 40 characters or fewer, and string values are cut to 100 characters. `items` keeps at most 200 entries.
- Booleans become `"true"` / `"false"`. `null`, `undefined`, NaN and Infinity are dropped.
- Keys that look like PII are always dropped: `email`, `user_id`, `player_id`, `player_name`, `display_name`, `lat`, `lng`, `location`, `ad_id`, …
- User properties: names are 24 characters or fewer and values 36 characters or fewer. A property is sent only when its value changes.

## Event taxonomy

Legend: ✅ fires on this branch · 🔌 helper ready; another module or branch must call it (see "Hooks for other threads").

### Session, tutorial and settings

| Event | Status | Params | Fired when |
| --- | --- | --- | --- |
| `screen_view` | ✅ | `screen_name`, `screen_class` | Each screen: `title`, `prologue`, `world`, `heroes`, `gear`, `map`, `shop`, `settings`, `away` (later `quests`, `journal`, …). Never logged twice in a row. |
| `game_start` | ✅ | `returning`, `hero_total_level`, `days_since_install` | The player presses Start/Continue on the title screen |
| `tutorial_begin` | ✅ | `tutorial_name=prologue` | The first prologue starts |
| `tutorial_complete` | ✅ | `tutorial_name`, `skipped` | The first prologue finishes |
| `prologue_replay` | ✅ | — | Settings → Replay the prologue |
| `session_return` | ✅ | `offline_return_duration` (s), `offline_effective_duration` (s), `duration_bucket`, `capped`, `kills`, `loot_count`, `region_id` | The player taps Collect on "While you were away". This only happens after an absence of 90 s or more. |
| `setting_change` | ✅ | `setting` (`sfx` · `music` · `battle_speed` · `usage_stats`), `enabled` or `value` | Settings toggles |
| `time_skip_use` | ✅ | `duration` (s), `duration_bucket`, `source` (`iap` · `reward` · `quest` · `other`) | Time-skip purchase granted. 🔌 for other sources. |

**session_start choice.** GA4 logs `session_start` and `first_open` / `first_visit` automatically, and they cannot be logged by hand (the code rejects them). The game logs `game_start` (the player actually pressed Start) and `session_return` (they came back to offline rewards) instead. Neither one double-counts sessions.

### Progression

| Event | Status | Params | Fired when |
| --- | --- | --- | --- |
| `level_up` | ✅ | `character` (`hero_0`…`hero_3`), `level`, `level_from`, `levels_gained`, `job`, `method` (`single` · `all`) | One event per hero that gained levels |
| `job_change` | ✅ | `character`, `job` | The job dropdown on Heroes changes |
| `gear_upgrade` | ✅ | `slot`, `item`, `level_from`, `level_to`, `tier_from`, `tier_to`, `cost`, `virtual_currency_name=gold`, `upgrades`, `method` (`single` · `best` · `all`), `upgrade_best`, `upgrade_all` | A single upgrade, or one aggregated event for "Upgrade best" (`slot=multiple`) |
| `loot_found` | ✅ | `tier`, `slot`, `equipped`, `source` (`battle` · `chest` · …) | A battle drop or chest loot |
| `chest_open` | ✅ | `region_id`, `reward` (`gold` · `loot`) | The party opens a treasure chest |

### Virtual currency

| Event | Status | Params | Notes |
| --- | --- | --- | --- |
| `spend_virtual_currency` | ✅ | `virtual_currency_name` (`xp` · `gold` · `shards`), `value`, `item_name` (`hero_level` · `hero_level_all` · `gear_single` · `gear_best`), `quantity` | Sent alongside each level-up or upgrade |
| `earn_virtual_currency` | ✅ | `virtual_currency_name`, `value`, `source` (`adventure` · `offline` · `iap` · `quest` · `exploration`) | **Batched.** Kills happen every few seconds, so earnings build up and go out as one event per (currency, source) every 5 minutes and whenever the app goes to the background. `adventure` is the growth in lifetime XP/gold totals that no other source claims (battles, chests, salvage). |

### Shop and Google Play Billing (Android only)

| Event | Status | Params | Fired when |
| --- | --- | --- | --- |
| `view_item_list` | ✅ | `item_list_id=shop`, `item_list_name`, `store_state` (`web` · `connecting` · `ready` · `unavailable`), `items[]` | Shop tab opened |
| `select_item` | ✅ | `item_list_id`, `items[1]` (`item_id`, `item_name`, `item_category` = `pack` · `bundle` · `time_skip`, `index`) | A buy button is tapped |
| `view_item` | 🔌 | — | Reserved for a future product-detail view |
| `begin_checkout` | ✅ | `currency`, `value`, `items[1]` | The Play purchase sheet launched |
| `purchase` | ✅ | `transaction_id` (Play order id `GPA.…`), `currency`, `value` (from `priceMicros`), `items[1]` | **Only** when a new Play purchase token is granted. Never fires for restores or already-acknowledged purchases. |
| `purchase_pending` | ✅ | `item_id` | Play reports PENDING (once per token) |
| `purchase_cancel` | ✅ | — | The user cancelled the Play sheet |
| `purchase_error` | ✅ | `error_code` | A billing error, or the sheet failed to launch |

The web build has no payment path, so these never fire there except `view_item_list` / `select_item`, which carry `store_state=web`.

**Revenue double-count warning.** On Android, Firebase may also log `in_app_purchase` automatically for Play purchases. GA4's *Total revenue* adds `purchase` and `in_app_purchase` together. Use *Purchase revenue* (from `purchase`) or *In-app purchase revenue*, not both. To keep only one, turn off automatic in-app purchase collection for the Idle Fantasy stream, or stop logging `purchase`. Both options are config changes and need no code rewrite.

### World

| Event | Status | Params | Fired when |
| --- | --- | --- | --- |
| `region_discovered` | ✅ (classic) / 🔌 (Big World) | `region_id`, `region_name`, `danger`, `biome`, `sea` | The first time a region is reached on this install. The region list is persisted, so it fires once per region. Classic world: when a guardian falls and the next region opens. |
| `region_enter` | 🔌 | `region_id`, `danger`, `biome`, `sea`, `method` | Big World `region_entered` (through the bridge) |
| `boss_encounter` | ✅ | `boss_id`, `region_id`, `danger` | A guardian appears |
| `boss_result` | ✅ | `boss_id`, `region_id`, `result` (`win` · `loss` · `retreat`), `danger`, `duration` (s), `hero_total_level` | A guardian fight ends |
| `fast_travel` | ✅ | `from`, `to`, `destination_type` (`region` · `town` · `port`) | Map → Travel (classic). Big World town/port fast travel goes through the bridge. |
| `party_wipe` | 🔌 | `region_id`, `danger`, `cause`, `foe_id` | Big World: the whole party falls |
| `party_respawn` | 🔌 | `region_id`, `respawn_point` (`town` · `port` · `camp` · `waystone` · `spawn`), `danger` | Big World: the party respawns |
| `ocean_embark` | 🔌 | `region_id`, `biome`, `port_id` | Big World: the party boards the boat |
| `ocean_disembark` | 🔌 | `region_id`, `distance`, `biome` | Big World `ocean_crossed` (through the bridge) |
| `town_discovered` | 🔌 | `town_id`, `region_id`, `port` | Big World first arrival at a town or port |
| `landmark_discovered` | 🔌 | `landmark_id`, `kind`, `region_id` | Big World `landmark_reached` |
| `dungeon_cleared` / `wreck_cleared` | 🔌 | `dungeon_id` / `wreck_id`, `region_id` | Big World |
| `dungeon_enter` | 🔌 | `theme`, `floors`, `floor` | Big World `src/bigworld/track.ts`, via `setTrackSink` |
| `dungeon_clear` | 🔌 | `theme`, `floors` | Same. Kept alongside the event-bus `dungeon_cleared`, so a cleared dungeon logs both. |
| `castle_visit` | 🔌 | `first`, `region` | Same |
| `town_visit` | 🔌 | `port`, `first`, `region` | Same. Overlaps the bus-driven `town_discovered` on a first visit. |
| `npc_talk` | 🔌 | `role` (villager · innkeeper · shopkeeper · priest · board · ruler · guard · smith · merchant · sage), `kind` (`town` · `castle`) | Same |
| `shard_found` | 🔌 | `shard_id`, `counted`, `total` | Big World. Also counts toward `earn_virtual_currency` with `shards` / `exploration`. |

The classic world uses `danger` = region index + 1. Big World passes its own danger/encounter level.

### Quests (API for the quests module)

| Event | Status | Params |
| --- | --- | --- |
| `quest_accept` | 🔌 | `quest_id`, `quest_type`, `danger`, `source` (`board` · `daily` · `weekly` · `story` · `side`), `region_id` |
| `quest_complete` | 🔌 | same |
| `quest_claim` | 🔌 | same + `reward_xp`, `reward_gold`. Also tags those earnings with source `quest`. |
| `quest_abandon` | 🔌 | same |

`quest_id` is turned into a slug, so pass a stable id and never player-entered text.

## User properties

| Property | Value | Updated |
| --- | --- | --- |
| `hero_total_level` | Sum of the four heroes' levels | On level-ups, at game start, and every 5 min |
| `furthest_danger_tier` | Highest danger tier reached. It only rises and is persisted. Classic world: unlocked region index + 1. Big World: call `setFurthestDanger(level)` or emit `region_entered`. | Same |
| `payer` | `true` once a real Play purchase is granted (taken from the IAP ledger), otherwise `false` | On purchase and on sync |
| `days_since_install` | Whole days since analytics first ran on this install | On sync |

## Hooks for other threads

**Big World (lead).** Wire the event bus in one line once `src/bigworld/events.ts` lands:

```ts
import { analytics, bridgeWorldEvents } from './analytics';
bridgeWorldEvents(analytics, world.events);
```

`WORLD_EVENT_MAP` in `src/analytics/game.ts` maps the bus events to analytics events: `region_entered`, `boss_defeated`, `town_arrived`, `port_arrived`, `landmark_reached`, `dungeon_cleared`, `wreck_cleared`, `shard_found` and `ocean_crossed`. It also accepts the proposed events `party_wiped {regionId, level}`, `party_respawned {regionId, at}` and `ocean_embarked {regionId, portId}`. You can emit those, or call `analytics.partyWipe()`, `analytics.partyRespawn()` and `analytics.oceanEmbark()` directly. Big World's `src/bigworld/track.ts` stubs (`dungeon_enter`, `dungeon_clear`, `castle_visit`, `town_visit`, `npc_talk`) connect with one more line: `setTrackSink((name, props) => analytics.track(name, props))`. `kill` is deliberately left out, because earnings are batched from the save totals. Big World also replaces the classic boss, region and travel call sites in `world.ts` / `main.ts`. When merging, keep the `analytics.*` one-liners next to the matching code.

**Quests.** Call `analytics.questAccept({ quest_id, quest_type, danger, source, region_id })`, then `questComplete`, `questClaim` (with `reward_xp` / `reward_gold`) and `questAbandon`. Use `analytics.screen('quests')` for a quests screen if it does not go through `showSheet` (which logs automatically).

**Play Games.** Do **not** pass player names, IDs or emails to analytics. The sanitizer drops those keys anyway. If you want achievement or leaderboard events, use `analytics.track('unlock_achievement', { achievement_id })` and `analytics.track('post_score', { score, leaderboard_id })`. Those are GA4 recommended names with non-personal ids.

**Music.** Only `setting_change` for the music and sfx toggles is logged. The audio engine is untouched.

## Privacy defaults

- `AndroidManifest.xml` removes `com.google.android.gms.permission.AD_ID`, `ACCESS_ADSERVICES_AD_ID` and `ACCESS_ADSERVICES_ATTRIBUTION` with `tools:node="remove"`. It sets `google_analytics_adid_collection_enabled=false`, `google_analytics_default_allow_ad_personalization_signals=false`, `…allow_ad_user_data=false` and `…allow_ad_storage=false`.
- No `setUserId`, ever. No Play Games identity, no location params.
- Web: `gtag('consent','default', {ad_storage, ad_user_data, ad_personalization: 'denied'})`, `allow_google_signals: false`, `allow_ad_personalization_signals: false` and `send_page_view: false`.
- Players can turn collection off in **Settings → Anonymous usage stats**. The choice is persisted and calls `setAnalyticsCollectionEnabled(false)` on Android or `ga-disable-<id>` on the web.
- Only Firebase Analytics is included through the BoM: no Crashlytics, Performance, AdMob or Remote Config.
- Recommended GA4 setting: Admin → Data retention → 2 months, with Google signals off for the property. This is a property-wide choice, so check it with GB-25.

## DebugView

Android debug build (`com.tbse.idlefantasy.debug`, built by `scripts/install-dev.sh`):

```bash
adb shell setprop debug.firebase.analytics.app com.tbse.idlefantasy.debug   # enable DebugView
adb shell setprop debug.firebase.analytics.app .none.                       # disable
adb logcat -s IdleAnalytics FA FA-SVC                                       # watch events
```

`scripts/analytics-debug.sh [serial] [on|off]` wraps these. For a release build, use `com.tbse.idlefantasy` instead. Never do this on a phone that has the Play build installed unless you mean to. In debug builds the plugin also logs every call under the `IdleAnalytics` tag, and the WebView console shows `[analytics:firebase] …`.

Firebase cannot switch DebugView on from inside the app at runtime, so the variant relies on the adb property.

Web: open `https://elliptic1.github.io/idle-fantasy/play/?analytics_debug`. Every event then gets `debug_mode: true` and shows in DebugView, and calls are logged to the console. `npm run dev` only logs to the console unless `WEB_SEND_IN_DEV` is true.

## Verifying

- `npm test`: `tests/analytics.test.ts` covers name validation, param trimming, currency formatting, the no-op backend, batching, the quest API and the world bridge. It also checks that this document lists every event name.
- Merged-manifest check: `android/app/build/intermediates/merged_manifests/debug/processDebugManifest/AndroidManifest.xml` must not contain `AD_ID`.
