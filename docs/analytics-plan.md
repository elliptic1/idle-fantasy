# Idle Fantasy: GA4 measurement plan

What we measure, why, and how to read it. Built backward from the balance and design questions:
every event below exists because a question needs it. The code is `src/analytics/` (typed catalog
`catalog.ts`, API `game.ts`, pure maths `metrics.ts`, volume guard `throttle.ts`, economy tap
`ledger.ts`, game glue `hooks.ts` + `probe.ts`). Plumbing and debugging notes: `docs/analytics.md`.

| | |
| --- | --- |
| GA4 property | "TBSE Play Apps - Prod", `properties/567595571` (account 31887050), Firebase project 599790673078 |
| Release stream | `com.tbse.idlefantasy`, app id `1:599790673078:android:c7417033245cb1fde4da17` (**deactivated until shipped**, see §Shipping) |
| Debug stream | `com.tbse.idlefantasy.debug`, app id `1:599790673078:android:5ff5e88e256ff5b9e4da17` (always on) |
| Web stream | `G-RLHQX3N823` (only with `VITE_ANALYTICS=1`; the Android WebView does not use it) |
| Event retention | 14 months |

Always filter reports to one stream (Stream name / App ID). Debug traffic must never be mixed into production numbers.

## 1. Definitions (shared by every event)

| Term | Meaning |
| --- | --- |
| `level` | The highest hero level in the party (= user property `player_level`). On `level_up` it is the hero's new level. |
| `party_level` | Mean hero level, one decimal. |
| `enemy_level` | The monster level the game shows (gen.levelOf of the foe's danger), unbanded. |
| `threat_band` | `easy` · `fair` · `hard` · `deadly`: the shown monster level against the party's own level (the same rule as the Map's threat colours, glyphs.threatTier). |
| `zone` | Cross-player place key: `<biome>_lv<banded level>` (`forest_lv15`), `home_lv1` for the start region, `sea_lv20` at sea, `<town/castle/dungeon/…>_lv30` inside places. Region *names* are generated per save seed, so they are never sent. |
| `gear_score` | Sum of the 12 gear rows' effective gear levels (economy.gearLevel). `gear_band` buckets it by 25. |
| `gear_id` | `h<hero 0-3>_<weapon/armor/trinket>_t<tier>`, stable across players. |
| `job` | snake_case job (`black_mage`); in snapshots and battles it is the party's `job_mix` code (`BM-KN-TH-WA`). |
| app session, `app_session_n` | One foreground stretch of the app: `app_open` when it comes to the front, exactly one `session_end` when it leaves. `app_session_n` counts them per install (GA's `session_number` is reserved). `minutes_away` on `app_open` separates real returns from quick app switches. |
| `playtime_min` | Foreground minutes since install (frame gaps over a minute do not count). |
| `minutes_since_install` | Wall-clock minutes since analytics first ran on this install. |
| `duration_s` | Seconds of the thing the event closes (fight, session, map visit, rollup window, tutorial step). |
| `damage_taken` / `hp_pct_end` | Percent points of the party HP pool lost in the fight / left at its end. |
| `ttk_s` | Time to kill in battle-sim seconds (wins only; excludes animation pauses). `duration_s` is wall time. |
| `amount` | The event's count or gold: gold earned (battle, chest, quest, idle return), levels or upgrades bought, gems spent (hurry), gems granted (purchase), floors (dungeon), ability uses. |

## 2. Design questions and the data that answers them

### 2.1 Progression pacing
| Question | Data | GA report |
| --- | --- | --- |
| How long (playtime and calendar) and how many sessions does each level take? | `level_up` (`level`, `playtime_min`, `minutes_since_install`, `app_session_n`) | Free-form: rows `level`, values median/avg of `playtime_min`, `minutes_since_install`, `app_session_n`. Also a cohort by first_open week. |
| Where does XP come from, per minute? | `xp_gain` (`source` = battle · discovery · wander · guardian · dungeon · rare_bounty · explore · quest · offline · hurry_route · time_skip · iap …, `xp_gained`, `duration_s`, `level`) — one per source per ≤5-min window, level-up or pause | Free-form: rows `source`, columns `level` bands; metric sum `xp_gained` ÷ sum `duration_s` × 60 (calculated metric "XP/min"). |
| Is exploring better than idling (design intent)? | same, `source` discovery/wander/explore vs battle vs offline | as above, share of XP by source by `level`. |
| Where does the party stand when progress stalls? | `state_snapshot` (`level_up`, `session_end`, `hourly_playtime`) with level, gold, gems, gear score, zone | Free-form: `snapshot_reason` = hourly_playtime, rows `playtime_min` buckets, avg `level`, `gear_score`. |

### 2.2 Economy (gold and gems: reconstructable by source and sink)
| Question | Data | GA report |
| --- | --- | --- |
| Gold/gem income by source, spending by sink, per level band | `earn_virtual_currency` (`virtual_currency_name`, `value`, `source`, `balance_after`, `duration_s`), `spend_virtual_currency` (`sink` = armory · gear_upgrade · hero_level(XP) · warp · hurry · haste · dye · rally · gold_offer …, `balance_after`) | Free-form: rows `source` / `sink`, columns `virtual_currency_name`, metric sum `value`. Filter `level` ranges. |
| Are players gold-starved or hoarding? | `balance_after`, `gold_balance` on snapshots, `armory_visit.outcome` | Free-form: avg `gold_balance` by `level`; share of `armory_visit` with no purchase. |
| Which gem sinks matter? | `spend_virtual_currency` gems by `sink`, `hurry_use`, `store_view.cause` (what the player was short for) | Free-form. |

Every XP/gold/gem change goes through one tagged tap (`earnXp/earnGold/earnGems/spendGems(…, source)` in economy.ts/gems.ts, `src/analytics/ledger.ts`), so income and spend reconcile with the balances.

### 2.3 Difficulty and combat balance
| Question | Data | GA report |
| --- | --- | --- |
| Win / loss / flee rate by zone, threat band, party level, gear score | `battle_win` / `battle_lose` (`cause` wiped · out_of_rounds) / `battle_flee` (`flee_reason`), all with `zone`, `threat_band`, `enemy_id`, `enemy_level`, `party_level`, `gear_score`, `source` (wild · rare · guardian · boss · dungeon · dungeon_mini · dungeon_boss), `outcome` (normal · ambush · tapped) | Free-form: rows `threat_band` (or `zone`), columns event name, metric event count. Win rate = wins ÷ (wins+loses+flees). |
| Is time-to-kill on target (~4 s for a normal foe at par)? | `ttk_s`, `duration_s` by `threat_band`, `source` | Free-form: avg `ttk_s` by `threat_band` × `source`. |
| How hurt do fights leave the party? | `damage_taken`, `hp_pct_end`, `party_alive` | avg by `threat_band`, `enemy_id`. |
| Which monsters are spikes? | `enemy_id` on battle events and `party_wipe` | Free-form: rows `enemy_id`, loss rate, avg `damage_taken`. |
| Wipes and recovery | `party_wipe` (`cause`, foe), `party_revive` (`source` camp · rally_gems, `duration_s` down time) | Free-form; ratio rally_gems ÷ wipes = Rally conversion. |
| Which abilities carry fights? | `ability_id` (most used) + `abilities_used` on battle events; `ability_use` rollup per session (top 10) | Free-form: rows `ability_id`, sum `amount`. |

Volume: `battle_win`/`lose`/`flee` for every fight (≤8 wins a minute), `battle_start` only for notable fights plus the first 5 wild fights of a session.

### 2.4 Onboarding funnels and drop-off
| Question | Data | GA report |
| --- | --- | --- |
| Prologue: who skips, at which card? | `tutorial_begin`/`tutorial_step` (`step_name` card_1…card_6)/`tutorial_complete`/`tutorial_skip` with `source` = prologue | Funnel: begin → card_1 … card_6 → complete (open funnel off). |
| Steering hint learned? | `tutorial_begin`/`tutorial_complete` `source` = steering | Funnel. |
| Hometown intro: finished or skipped, and when? | `tutorial_begin` / `tutorial_complete` / `tutorial_skip` with `source` = hometown. The scene is time-based (src/hometown/plan.ts beats: heroes' turns, elder ~57 s, march, world reveal ~80 s), so `tutorial_skip.duration_s` says where it was skipped. When it plays under the prologue, the clock starts with the prologue. Finer steps: call `analytics.tutorialStep('hometown', '<beat>', n)`. | Free-form: complete vs skip share, histogram of skip `duration_s`. |
| First session milestones | `app_open` (new_install) → `tutorial_complete` → first `battle_win` → first `level_up` → first `armory_visit` → first `quest_start` → `quest_objective_complete` → `quest_claim` | Funnel exploration, "first time" steps, within 1 day; breakdown by `build_channel`. |
| What were players doing before they churned? | `session_end.last_state` (`<state>|<last event>`), the last `state_snapshot` | Path exploration ending at `session_end`; free-form `last_state` for users whose last session is > 7 days ago (segment: users with no `app_open` in the last 7 days). |
| Quests: where do objectives stall? | `quest_start`, `quest_objective_start`/`quest_objective_complete` (`objective_id` = `<quest>_o<step>_<kind>`, `duration_s`), `quest_complete`, `quest_claim`, `quest_abandon` | Funnel per `quest_id` (story `main_N`), avg `duration_s` per `objective_id`. |

### 2.5 Retention and engagement
| Question | Data | GA report |
| --- | --- | --- |
| D1 / D7 / D30 return | GA automatic `first_open` + `app_open` | Cohort exploration: inclusion first_open, return `app_open`, daily/weekly. Built-in Retention report. |
| Session length and sessions per day | `session_end.duration_s`, `app_open.minutes_away`, `app_session_n` | Free-form: avg `duration_s`; sessions/day = `app_open` count ÷ active users per day (filter `minutes_away` ≥ 5 to ignore quick switches). |
| Idle loop: how long away, what was earned, collected? | `idle_return` (`minutes_away`, `xp_gained`, `amount` gold, `outcome` capped · full, `items_found`) | Free-form: distribution of `minutes_away`; share capped (players hitting the offline cap = cap too low/high). |
| Engagement depth by player type | user properties `sessions_band`, `playtime_band`, `job_mix`, `gem_spender` | Any report, as comparison/segment. |

### 2.6 Player choices
| Question | Data | GA report |
| --- | --- | --- |
| Job picks and changes, class promotions | `job_change` (`job` new, `source` old), `job_unlock`, `ability_learned`, `class_change`; `job_mix` user property | Free-form: rows `source` → `job`; `job_mix` share among active users. |
| Gear: worn vs ignored | `item_found` (`outcome` stashed · equipped · salvaged, `item_rarity`, `item_slot`, `gear_id`, `source`), `equip` (manual/auto, `gear_score_before` → `gear_score`) | Funnel found → equip per `gear_id`; equip rate by `item_rarity`. |
| Armories: visits, buys, prices | `armory_visit` (`armory_id` = `armory_t<tier>`, `outcome` shop · shop_first · auto_bought · auto_none, `gold_balance`), `armory_purchase` (`price`, `gear_id`, `source` manual · auto · offer) | Free-form: purchases ÷ visits by `armory_id`; avg `price` vs avg `gold_balance`. |
| Detours | `landmark_discovered` (`source` landmark · island · marvel), `place_visit` (town/port/castle/dungeon/wreck, `outcome` first · enter · cleared), `npc_talk` (`npc_id` role, `source` field · interior), `chest_open` (`reward_type`, `source`), `tap_to_fight`, `fast_travel` | Free-form per active user per playtime hour. |
| Camera and map | `camera_mode_change` (`camera_mode` chase · wide · hill · bird · map · interior, `duration_s` in the previous mode), `zoom_to_map`, `map_open` (`ui_surface` tab · dest_chip · zoom_out · other), `map_close` (`duration_s`, `outcome` walk_set · warp · none) | Free-form: time share per `camera_mode`; map opens per session; map outcome share. |

### 2.7 Monetization
| Question | Data | GA report |
| --- | --- | --- |
| Store funnel | `store_view` (`ui_surface` gems · shop · gems_short, `cause` = what the player was short for) → `select_item` → `begin_checkout` (`product_key`, `value`, `currency`) → `gem_purchase_complete` (`transaction_id`, `amount` gems) / `purchase_cancel` / `purchase_error` / `purchase_pending` | Funnel exploration (closed), breakdown `product_key`. |
| Revenue | Firebase automatic `in_app_purchase` (see §5) | Monetization overview, Purchase revenue. |
| Gem economy | `earn_virtual_currency` gems (`source` iap · starter · chapter_boss · chest · bestiary · rare_bounty), `spend_virtual_currency` gems by `sink`, `hurry_use`, `gem_spender` | Free-form. |
| Who pays, when | `gem_purchase_complete.minutes_since_install`, `app_session_n`, `level`; user properties `payer`, `gem_spender` | Free-form, cohort. |

### 2.8 Feel
| Question | Data | GA report |
| --- | --- | --- |
| Do popups annoy? | `popup_shown` / `popup_dismiss` (`ui_surface` item_card · item_summary, `outcome` tap · auto · replaced, `duration_s` on screen, `item_rarity`) | Free-form: tap share and median `duration_s` per rarity (a fast tap = skipped). |
| Tap-to-fight usage | `tap_to_fight` (`enemy_id`, `threat_band`, `source` wild · rare); `battle_*` `outcome` = tapped | Free-form per user. |
| Do players share, and what? | `share_x` (`source` boss · dungeon · item · level_up · fighting · exploring …, `outcome` app · cancelled (iOS) · intent · failed) | Free-form: rows `source` × `outcome`; share of users who tap it. |
| Settings | `settings_change` (`setting_name` sound · music · battle_speed · armory_auto · usage_stats · replay_prologue …, `setting_value`) | Free-form: share of users who turn music/sound off. |
| Errors | `app_error` (`cause` save_failed · bus_<event>, `ui_surface`), ≤5 per session | Free-form. |
| Screens | `screen_view` (`screen_name`) | Pages and screens report. |

## 3. Event catalog

Generated from `src/analytics/catalog.ts` (the typed source of truth; a test fails if a param is
neither registered nor listed below as an extra, or an event exceeds 25 params). Params not in the
catalog entry are dropped at runtime. GA4 also collects `first_open`, `session_start`,
`user_engagement`, `screen_view` (manual here), `in_app_purchase`, `app_remove`, `app_update`, `os_update` automatically.

| Event | Fires when | Params (**required**, † = not registered yet) | Volume |
| --- | --- | --- | --- |
| `app_open` | Game comes to the foreground (cold start or resume): one per app session | **app_session_n**, **minutes_since_install**, playtime_min, minutes_away, outcome, level, party_level, zone, gold_balance, gem_balance | critical |
| `splash_view` | Title/splash screen shown | **ui_surface**, outcome, app_session_n |  |
| `session_end` | App goes to the background: rollup of the app session (once per app_session_n) | **app_session_n**, **duration_s**, minutes_since_install, playtime_min, level, party_level, zone, last_state, gold_balance, gem_balance, xp_gained, amount, battles_won†, battles_lost†, battles_fled†, levels_gained†, items_found†, events_dropped† | critical |
| `state_snapshot` | Low-frequency state snapshot: session_start, session_end, level_up (<= 1 per 10 min), hourly_playtime | **snapshot_reason**, level, party_level, gold_balance, gem_balance, gear_score, zone, threat_band, minutes_since_install, playtime_min, app_session_n, party_alive, job, xp_gained | critical |
| `app_error` | A caught error (event-bus handler, analytics sink, save); max 5 per session | **cause**, ui_surface |  |
| `screen_view` | A sheet/screen opens (de-duplicated) | **screen_name**, screen_class | ≤20/min |
| `tutorial_begin` | A tutorial starts (source = prologue / hometown / steering) | **source**, app_session_n | critical |
| `tutorial_step` | A tutorial step is reached (step_name), duration_s = time on the previous step | **source**, **step_name**, amount, duration_s | critical |
| `tutorial_complete` | A tutorial finished | **source**, duration_s | critical |
| `tutorial_skip` | A tutorial was skipped/abandoned at step_name | **source**, step_name, duration_s | critical |
| `level_up` | A hero gains a level (XP spent on the Heroes screen) | **level**, **party_level**, job, amount, source, zone, minutes_since_install, playtime_min, app_session_n | critical |
| `xp_gain` | XP earned, aggregated per source over a window (5 min / level-up / pause); never per tick | **source**, **xp_gained**, **duration_s**, level, party_level, zone |  |
| `job_change` | A hero changes job (source = previous job) | **job**, source, level, party_level, zone |  |
| `job_unlock` | A job becomes available | **job**, source, level |  |
| `ability_learned` | A job ability is learned at its milestone level | **ability_id**, **job**, level |  |
| `class_change` | A hero is promoted (outcome = new class) | **job**, outcome, cause, level |  |
| `ability_use` | Ability use rollup per app session (one event per ability, top 10), sent at session_end | **ability_id**, **amount**, job, app_session_n |  |
| `battle_start` | A notable fight begins (boss, guardian, rare, dungeon, tapped, ambush) or one of the first 5 wild fights of a session | **zone**, **enemy_level**, **party_level**, threat_band, enemy_id, gear_score, level, source, party_alive, hp_pct_end, outcome | ≤6/min |
| `battle_win` | Fight won | **zone**, **enemy_level**, **party_level**, threat_band, enemy_id, gear_score, level, source, duration_s, ttk_s, damage_taken, damage_dealt, party_alive, hp_pct_end, xp_gained, amount, ability_id, abilities_used†, job, outcome | ≤8/min |
| `battle_lose` | Fight lost: party wiped, or out of rounds (cause) | **zone**, **enemy_level**, **party_level**, threat_band, enemy_id, gear_score, level, source, duration_s, ttk_s, damage_taken, damage_dealt, party_alive, hp_pct_end, xp_gained, amount, ability_id, abilities_used†, job, outcome, cause | critical |
| `battle_flee` | Party left the fight (flee_reason) | **zone**, **enemy_level**, **party_level**, **flee_reason**, threat_band, enemy_id, gear_score, level, source, duration_s, ttk_s, damage_taken, damage_dealt, party_alive, hp_pct_end, xp_gained, amount, ability_id, abilities_used†, job, outcome | critical |
| `party_wipe` | Every hero is down | **zone**, **cause**, threat_band, enemy_id, enemy_level, party_level, gear_score, level | critical |
| `party_revive` | Party back on its feet (source = camp / rally_gems) | **source**, cause, duration_s, zone, party_level | critical |
| `tap_to_fight` | Player tapped a monster to charge it | **enemy_id**, zone, threat_band, enemy_level, party_level, source | ≤6/min |
| `bestiary_new` | First time a monster species is met | **enemy_id**, zone, outcome, amount | ≤10/min |
| `chest_open` | A chest is opened (reward_type gold / item / gem) | **reward_type**, amount, item_rarity, source, zone, level, party_level | ≤6/min |
| `item_found` | Gear found (outcome stashed / equipped / salvaged) | **item_rarity**, **item_slot**, **source**, gear_id, outcome, amount, job, zone, level, gear_score | ≤10/min |
| `equip` | Found gear equipped (outcome manual / auto) | **gear_id**, **item_rarity**, **item_slot**, **job**, gear_score, gear_score_before†, outcome, level, duration_s |  |
| `unequip` | Gear removed (reserved: the game has no unequip action yet) | **gear_id**, **item_rarity**, **item_slot**, **job**, gear_score, gear_score_before† |  |
| `gear_upgrade` | Gear level bought with gold (source single / best) | **price**, gear_id, item_slot, job, level, amount, source, gear_score, balance_after |  |
| `armory_visit` | Party walks up to an armory counter | **armory_id**, zone, gold_balance, outcome, level, gear_score |  |
| `armory_purchase` | A tier bought at an armory (source manual / auto) | **armory_id**, **price**, gear_id, item_rarity, item_slot, job, balance_after, gear_score, gear_score_before†, source, level |  |
| `zone_enter` | Party crosses into a new region | **zone**, threat_band, enemy_level, level, party_level, outcome | ≤6/min |
| `landmark_discovered` | A landmark / island / marvel is reached (detour) | **landmark_id**, source, zone, level, party_level |  |
| `place_visit` | Town / port / castle / dungeon visited (source = kind, outcome first / repeat / cleared) | **source**, landmark_id, outcome, zone, amount, level |  |
| `npc_talk` | Player talks to an NPC (npc_id = role) | **npc_id**, source, zone, level | ≤10/min |
| `fast_travel` | Warp / fast travel (source town / port / camp) | **source**, zone, amount, level |  |
| `party_unstuck` | Stuck-party safety net warped the party aside (duration_s = free walking time stuck, amount = tiles hopped) | **duration_s**, zone, amount, level, party_level | critical |
| `quest_start` | Quest accepted | **quest_id**, source, level, party_level, zone | critical |
| `quest_objective_start` | A quest objective becomes current | **quest_id**, **objective_id**, source, level, party_level, zone |  |
| `quest_objective_complete` | A quest objective completed | **quest_id**, **objective_id**, source, level, party_level, zone, duration_s |  |
| `quest_complete` | All objectives done (ready to claim) | **quest_id**, source, level, party_level, zone, duration_s, outcome | critical |
| `quest_claim` | Quest reward claimed | **quest_id**, source, level, party_level, zone, xp_gained, amount, reward_type | critical |
| `quest_abandon` | Quest dropped | **quest_id**, source, level, party_level, zone, objective_id, duration_s | critical |
| `earn_virtual_currency` | Gold / gems earned, aggregated per (currency, source) over a window; balance_after reconstructs the economy | **virtual_currency_name**, **value**, **source**, balance_after, duration_s, level, zone | critical |
| `spend_virtual_currency` | Gold / gems / XP spent (sink); one event per player action | **virtual_currency_name**, **value**, **sink**, item_name, balance_after, level, zone | critical |
| `idle_return` | Offline rewards collected (While you were away) | **minutes_away**, reward_type, amount, xp_gained, outcome, items_found†, level, app_session_n | critical |
| `hurry_use` | Gems spent to skip travel time | **amount**, duration_s, zone, level, balance_after | critical |
| `store_view` | Gem store or shop opened (ui_surface) | **ui_surface**, outcome, gem_balance, gold_balance, level, cause |  |
| `select_item` | A store product tapped | **product_key**, ui_surface, item_list_id, items |  |
| `begin_checkout` | Play purchase sheet launched | **product_key**, value, currency, items, gem_balance | critical |
| `gem_purchase_complete` | A NEW Play purchase granted (never restores). Revenue itself comes from Firebase auto in_app_purchase | **product_key**, value, currency, transaction_id, amount, balance_after, level, app_session_n, minutes_since_install | critical |
| `purchase_pending` | Play reports PENDING (once per token) | **product_key** | critical |
| `purchase_cancel` | User cancelled the Play sheet | product_key | critical |
| `purchase_error` | Billing error / sheet failed to launch | **cause**, product_key | critical |
| `popup_shown` | An item card / tap-to-close notice appears (ui_surface) | **ui_surface**, item_rarity, reward_type | ≤6/min |
| `popup_dismiss` | That popup closes (outcome tap / auto), duration_s on screen | **ui_surface**, **outcome**, duration_s, item_rarity | ≤6/min |
| `camera_mode_change` | Camera settles in a new mode for 1.5 s (duration_s = time in the previous mode) | **camera_mode**, duration_s, source, zone | ≤4/min |
| `zoom_to_map` | Scout camera pulled out past bird's-eye into the map | camera_mode, zone |  |
| `map_open` | Map sheet opened (ui_surface = entry point) | **ui_surface**, zone, level |  |
| `map_close` | Map sheet closed (outcome = what was done there) | **duration_s**, outcome, ui_surface |  |
| `share_x` | Share button tapped (source = what the post is about, outcome app / cancelled / intent / failed); the post text is never sent | **source**, **outcome**, zone, level | ≤6/min |
| `settings_change` | A settings toggle | **setting_name**, **setting_value** |  |
| `play_update` | In-game Update pill (Play in-app updates): shown, tapped, downloaded, installing, failed | outcome, source |  |

## 4. User properties

Kept in sync by `GameAnalytics.syncUserProperties` (pure: `metrics.userProperties`): on app open/close, level-ups, the first gem spend, and at most once a minute otherwise; a value is only sent when it changed.

| Property | Values |
| --- | --- |
| `player_level` | highest hero level |
| `job_mix` | sorted two-letter job codes, e.g. `BM-KN-TH-WA` (WA warrior, KN knight, TH thief, BM black mage, WM white mage, MO monk, RM red mage, PA paladin, RA ranger, DR dragoon, SU summoner, BA bard, NI ninja, SA samurai, DK dark knight, TM time mage, BU blue mage, GE geomancer, DA dancer, BE berserker) |
| `days_since_install` | whole days |
| `gem_spender` | `yes` once any gem was spent, else `no` |
| `gear_band` | `gs_0000`, `gs_0025`, … (gear score by 25) |
| `max_zone_reached` | `lv01` … `lv60`: highest banded level stood in |
| `build_channel` | `debug` · `release` |
| `sessions_band` | `s01`, `s02_03`, `s04_07`, `s08_15`, `s16_30`, `s31_60`, `s61_plus` |
| `playtime_band` | `p_lt10m`, `p_10_30m`, `p_30_60m`, `p_1_3h`, `p_3_10h`, `p_10_30h`, `p_30h_plus` |
| `payer` (extra) | `yes` once a real Play purchase is on the IAP ledger |

## 5. Revenue: reported exactly once

Decision: **revenue comes only from Firebase's `in_app_purchase`**. Android: automatic (Google Play
billing, collected by the SDK on the release stream once the Play app is linked to Firebase/GA). iOS: the
app uses StoreKit 2, which the SDK does not see by itself, so `IdleBillingPlugin.swift` calls
`Analytics.logTransaction` once per transaction, right before finishing it. The game never logs GA4
`purchase`. It logs `gem_purchase_complete` (product_key, value, currency, transaction_id,
gems) for the funnel and player context. `value` there is an ordinary param, not revenue, so GA's
Total revenue is not doubled. `gem_purchase_complete` fires once per Play order id (`transaction_id`,
remembered on the device) and never for restores. Refunds: GA collects `app_store_refund`
automatically. Nothing to deduplicate. Debug-stream DEV test purchases grant gems with source
`iap_dev` and no `gem_purchase_complete`.

## 6. Key events to mark (Admin → Events → Mark as key event)

`tutorial_complete`, `level_up`, `quest_complete`, `armory_purchase`, `begin_checkout`,
`gem_purchase_complete`, `idle_return`, `party_revive` (Rally conversion), and the automatic
`in_app_purchase`. Optional: `battle_win` filtered to `source` = guardian (a "guardian beaten" key
event via a custom event rule), `landmark_discovered`.

## 7. How to analyze: explorations to build

All in Explore, stream filter = release (or debug while testing). Save each one.

1. **Onboarding funnel** (Funnel exploration, closed, "within 1 day"): `first_open` → `tutorial_begin` (source=prologue) → `tutorial_complete` OR `tutorial_skip` → `battle_win` → `level_up` → `armory_visit` → `quest_start` → `quest_claim`. Breakdown: `build_channel`; show elapsed time.
2. **Prologue cards** (Funnel): `tutorial_step` with `step_name` = card_1 … card_6, then `tutorial_complete`. Drop between cards = where players skip.
3. **Level pacing** (Free-form, table): rows `level`, values `playtime_min` (avg / median via percentile), `minutes_since_install`, `app_session_n` from `level_up`. Chart as line: the progression curve. Compare against `tools/progress.ts` targets.
4. **XP per minute by source** (Free-form): event `xp_gain`, rows `source`, columns `level` (bucket via a custom dimension filter per band), values sum `xp_gained`, sum `duration_s`; add a calculated metric XP/min = sum(xp_gained)/sum(duration_s)*60.
5. **Economy ledger** (Free-form): events `earn_virtual_currency` + `spend_virtual_currency`; rows `source` / `sink`, columns `virtual_currency_name`, values sum `value`. A second tab by `level` shows faucet vs drain per stage. `balance_after` (avg) shows hoarding.
6. **Combat balance matrix** (Free-form, heat map): events `battle_win`, `battle_lose`, `battle_flee`; rows `threat_band`, columns `event name`, values event count; second tab rows `zone`; third rows `enemy_id` filtered to `source` = guardian/boss. Add avg `ttk_s`, `damage_taken`, `hp_pct_end`.
7. **Wipes & Rally** (Free-form): `party_wipe` by `zone`/`enemy_id`; `party_revive` by `source`.
8. **Churn path** (Path exploration, backward from `session_end`): what users did last; segment "lapsed 7 days" (users with `app_open` count in last 7 days = 0). Free-form on `session_end.last_state` for the same segment.
9. **Retention cohort** (Cohort exploration): inclusion `first_open`, return `app_open`, granularity daily, cohort by `first_open` week; breakdown `job_mix` or `gem_spender`.
10. **Idle loop** (Free-form): `idle_return` rows `minutes_away` (histogram via value buckets), `outcome` capped share, sum `xp_gained`/`amount`.
11. **Gear choice** (Funnel, open): `item_found` → `equip`, breakdown `item_rarity` / `item_slot`; plus Free-form `item_found.outcome`.
12. **Armory** (Free-form): `armory_visit` vs `armory_purchase` by `armory_id`; avg `price`, avg `gold_balance`.
13. **Store funnel** (Funnel, closed): `store_view` → `select_item` → `begin_checkout` → `gem_purchase_complete`; breakdown `product_key`, `store_view.cause`.
14. **Camera & map** (Free-form): `camera_mode_change` sum `duration_s` by `camera_mode`; `map_open` by `ui_surface`; `map_close` by `outcome`.
15. **Feel** (Free-form): `popup_dismiss` by `outcome` and `item_rarity`, median `duration_s`; `settings_change` by `setting_name`/`setting_value`.
16. **Quest objectives** (Free-form): `quest_objective_complete` rows `objective_id`, avg `duration_s`; Funnel per story quest `main_N`.

Dashboards: GA "Library" → create a collection "Idle Fantasy" with reports for Retention, Engagement (events), Monetization and a custom detail report on `level_up` × `level`.

## 8. Volume and limits

- No per-frame, per-step or per-tick events. Economy and XP are rolled up per (currency, source) per ≤5-minute window (flushed early on level-up and pause); abilities per fight and per session; camera modes only after 1.5 s settled.
- `throttle.ts`: at most 40 events per rolling minute overall, plus per-event caps (`perMinute` in the catalog). Critical events (sessions, purchases, quests, tutorials, economy rollups, losses) bypass the cap. Drops are counted and sent as `events_dropped` on `session_end`; debug builds log them.
- `battle_start` only for notable fights and the first 5 wild fights per session.
- Limits checked by `tests/analytics-catalog.test.ts`: ≤ 500 event names, names ≤ 40 chars `[A-Za-z][A-Za-z0-9_]*`, not reserved, ≤ 25 params per event, param names valid and not reserved (`session_number`, `ga_*`, `firebase_*`, `google_*`), string values cut to 100 chars, user-property values ≤ 36 chars.
- Expected volume, active play: ~4-8 events/minute (mostly battle results). Idle in background: none.

## 9. Extra params to register in GA

Collected now, reportable only once registered (Admin → Custom definitions):

| Name | Scope | Type | Events |
| --- | --- | --- | --- |
| `gear_score_before` | Event | Metric (standard) | `equip`, `armory_purchase` |
| `abilities_used` | Event | Metric | `battle_win`, `battle_lose`, `battle_flee` |
| `battles_won` | Event | Metric | `session_end` |
| `battles_lost` | Event | Metric | `session_end` |
| `battles_fled` | Event | Metric | `session_end` |
| `levels_gained` | Event | Metric | `session_end` |
| `items_found` | Event | Metric | `session_end`, `idle_return` |
| `events_dropped` | Event | Metric | `session_end` |
| `payer` | User | Dimension | user property |

GA standard params used (no registration): `virtual_currency_name`, `value`, `currency`, `transaction_id`, `item_name`, `items`, `screen_name`, `screen_class`, `item_list_id`, `item_list_name`.

## 10. Privacy, Play Data safety and the privacy policy

What is collected: the events above (gameplay numbers, ids of game content such as `enemy_id`, job,
zone keys), the Firebase app-instance id, and what Firebase collects automatically (device model, OS
version, app version, country/region from IP, language, session/engagement data, `first_open`,
`in_app_purchase`). No name, email, user id, Play Games identity, Advertising ID or precise location:
`AD_ID` permissions are removed in the manifest, `google_analytics_adid_collection_enabled=false`,
ad personalization/ad user data/ad storage defaults are false, no `setUserId`. Param names that look
like PII are dropped by the sanitizer. Players can turn collection off in Settings → Anonymous usage
stats (shown once analytics is live in that build).

**Play Console → App content → Data safety** (do not submit until the release build has analytics
on; nothing has been submitted):
1. "Does your app collect or share any of the required user data types?" → **Yes**.
2. Data types collected (not shared; processed by Google Analytics for Firebase as a service provider):
   - **App activity → App interactions** (events, screens). Collected, not shared. Purpose: **Analytics**. Optional? No (on by default; the in-game opt-out exists, but Play's "optional" means the user must opt in, so answer "required").
   - **App activity → In-app search history**: no. **Other user-generated content**: no.
   - **App info and performance → Diagnostics** (`app_error`, Firebase's automatic data). Collected, not shared. Purpose: Analytics.
   - **App info and performance → Crash logs**: no (no Crashlytics).
   - **Device or other IDs** → **Yes**: the Firebase app-instance id. Collected, not shared. Purpose: Analytics.
   - **Financial info → Purchase history**: Yes (purchase events with product, price, Play order id). Collected, not shared. Purpose: Analytics. (Payment info itself is handled by Google Play.)
   - **Location → Approximate location**: the app collects none; Google Analytics derives country/region from the IP address. Follow Google's "Firebase data disclosure" page for Analytics when answering; the conservative answer is Yes, collected, not shared, Analytics.
3. "Is all of the user data collected by your app encrypted in transit?" → **Yes**.
4. "Do you provide a way for users to request that their data is deleted?" → **No** (no account; data is keyed by an app-instance id; reinstalling resets it). Optionally Yes via email to the developer address.
5. Advertising ID declaration (App content → Advertising ID): stays **No**.

**App Store Connect → App Privacy** (iOS; matches `ios/App/App/PrivacyInfo.xcprivacy`). Collects data: **Yes**.
Declare **Coarse Location**, **Purchase History**, **Device ID**, **Product Interaction** and **Other Diagnostic Data**.
For each one: purpose **Analytics** only, linked to the user's identity **No**, used for tracking **No**.
No IDFA (IdentitySupport not linked) and no IDFV (`GOOGLE_ANALYTICS_IDFV_COLLECTION_ENABLED` false in Info.plist).

**Privacy policy** (`docs/privacy.html`, published at elliptic1.github.io/idle-fantasy/privacy.html) already describes Google Analytics for Firebase, the app-instance id, no Advertising ID and the opt-out. Add before the release flag goes on:
- a sentence that gameplay events include in-game purchase details (product, price, store order number) and approximate location derived by Google from the IP address (country/region);
- that data is kept up to 14 months (the property's event retention setting) and then deleted;
- that debug/test builds report to a separate test stream (optional).

## 11. Shipping (release builds)

- Debug (`com.tbse.idlefantasy.debug`): analytics always on (`android/app/build.gradle` debug `manifestPlaceholders`), into the debug stream. `build_channel` = debug.
- Release (`com.tbse.idlefantasy`): Firebase stays **deactivated** (`firebase_analytics_collection_deactivated=true`, no collection, no network) unless built with `-Panalytics=on`. **On since 2026-12-13** (Todd): play-internal.yml builds with `VITE_ANALYTICS=1` and `-Panalytics=on`; the privacy policy describing it went live first (main 1a2c36a). The Play Console Data safety answers (§10) still have to be entered by hand.
- Web: `VITE_ANALYTICS=1` (gtag, `G-RLHQX3N823`).
- In GA: link the Play app to Firebase (Project settings → Integrations → Google Play) so `in_app_purchase` revenue arrives.
- **Test Lab / Pre-Launch / emulator / Simulator / WebDriver traffic is fully suppressed in-app** (not tagged). See **docs/analytics.md → Automated / test traffic** for detectors, verification, and GA4 Comparisons to hide historical `IN2025` / `(not set)` / owner-device noise.

## 12. BigQuery export (optional)

Not required for anything above; useful for raw per-event analysis (exact percentiles, survival curves,
economy simulation fits). Firebase console → Project settings → Integrations → BigQuery → Link,
choose daily export (and/or streaming) for the two Idle Fantasy apps. The free BigQuery sandbox
works for daily export within its limits (10 GB storage, 1 TB queries/month, 60-day table expiry);
streaming export needs a billing account on the Google Cloud project (the Firebase project is on the
Spark plan). It cannot be enabled from here; it is optional.

## 13. Hooks for other threads

- **Tutorials** (hometown intro and any new one): `import { analytics } from './analytics';` then
  `analytics.tutorialBegin('hometown')`, `analytics.tutorialStep('hometown', 'meet_mayor', 1)` at each
  step (repeats are ignored; `duration_s` is time on the previous step), `analytics.tutorialComplete('hometown')`
  or `analytics.tutorialSkip('hometown')`. Fire-once per install is handled inside.
- **New events**: add a row to `EVENT_CATALOG` (catalog.ts); `analytics.log('<name>', {...})` is then
  type-checked; the catalog test tells you if a param needs GA registration (add it to `EXTRA_*` and §9).
- **Gold / gems / XP**: pass a source/sink tag: `earnGold(g, n, 'my_source')`, `spendGems(g, n, 'my_sink')`.
- **World**: new bus events map in `WORLD_EVENT_MAP` (game.ts). Never send per-seed names or player text.

## 14. Verifying

`npm test` (tests/analytics*.test.ts). On a device with the debug build:
`adb shell setprop debug.firebase.analytics.app com.tbse.idlefantasy.debug`, restart the app, then
GA → Admin → DebugView, or `adb logcat -s IdleAnalytics FA FA-SVC` (the plugin logs every call in
debug builds).
