# Idle Fantasy 1.1 — Quests design

Status: rev 1, 2026-12-06, branch `quests` (off `big-world` at `d1f2ac2`). Owner: the quests thread.
Todd: "We need quests."

Quests give the always-forward walk a reason to steer: somewhere to go, something to hunt, a story to chase around the planet. They are a **self-contained module** (`src/quests/`). It reads the world, listens to world events, and pays out through the economy's reward API. The Big World code only needs the hooks it already exposes (design §2.9 of docs/big-world-design.md), plus a handful of one-line call sites in `main.ts`.

## 1. Goals and rules

- **Reasons to steer, not chores.** Every quest points at a place or a kind of foe. The tracked quest can gently bias the autopilot toward its objective ("Head toward quest"). Drag steering always wins.
- **Idle-friendly.** Hunts, travel and exploration progress while the party walks offline. Dungeons, wrecks, guardians, sea monsters, ocean crossings and Star Shards need active play, exactly as in the world itself. A finished quest shows **Ready to claim**. Nothing is auto-claimed.
- **Deterministic.** Boards, dailies and weeklies come from a seeded generator: `hash(world seed, town id or "daily"/"weekly", period)`. The same save on the same day always sees the same quests. This makes them reproducible and testable.
- **No real-money gating.** Rewards are gold, XP, gear and a few Purple Gems (side quests; titles were removed 2026-12-13). No quest can be bought, skipped or sped up with a purchase. The IAP ids and products are not touched.
- **Merge-friendly.** All code lives in `src/quests/` and `tests/quests.test.ts`. Other files only get short call sites marked `// [quests]`.

## 2. Quest sources

| Source | Where | How many | Refresh | Abandon |
| --- | --- | --- | --- | --- |
| `board` | Quest board of the last town or port visited | 4 offers (5 at ports); up to **4 active** | Each local day (seed + town id + day) | Yes |
| `daily` | Quests tab | 3 | Local midnight | No (they just expire) |
| `weekly` | Quests tab | 2 | Local Monday midnight | No |
| `story` | Quests tab | 1 chapter at a time, 12 chapters | Next chapter on claim | No |
| `side` | Quests tab, one chain per biome family | Up to **2 active** chains | Unlocks on entering that family's lands | Yes (restarts the chain) |

### 2.1 Town and port boards

Visiting a town or port (the `town_arrived` / `port_arrived` event) makes it the **current board**. The board stays usable while the party is within 80 tiles of that town. Farther away, the tab offers **Travel** to it (fast travel is free).

Offers are generated from `seed | townId | dayKey`. The generator looks at:
- the **danger tier** at the town (`floor(danger(town))`);
- the town's **region roster** (monster types that actually spawn there: `REGIONS[palette].roster` → `ARCHETYPES`);
- **places near the town**: POIs from the 5×5 chunks around it (dungeons, landmarks, other towns, wrecks, lairs), from the same pure chunk generator the world uses;
- whether it is a **port**.

| Type | Objective | Example | Offline? |
| --- | --- | --- | --- |
| `hunt` | Defeat N of a monster type from the local roster | "Wolves at the Door: defeat 8 Wolves" | Yes |
| `explore` | Reach a named landmark nearby, or a named neighbouring region | "Visit the Weeping Stone" | Yes (passed on the offline walk) |
| `clear` | Clear a named dungeon nearby | "Clear the Sunken Vault" | No |
| `rescue` | Clear a dungeon, flavoured as a rescue | "Lost apprentice in the Gloom Barrow" | No |
| `escort` | Reach a landmark, then defeat N foes on the way back to any town | "See the pilgrim to the Moon Well" | Partly (reach, kills) |
| `deliver` | Arrive at another named town (or port) | "Letters for Brindleford" | Yes (passed on the offline walk) |
| `bounty` (ports) | Defeat N sea monsters, or sink a Kraken / Ghost Ship | "Bounty: 6 sea monsters" | No |
| `salvage` (ports) | Clear a named wreck (or any wreck) | "Salvage the Merry Anchor" | No |
| `voyage` (ports) | Cross an ocean of ≥ N tiles, then arrive at a different port | "Carry the mail across the Glass Sea" | No |

Counts scale gently with the tier. Rewards (§4) scale with the tier.

### 2.2 Dailies and weeklies

- **3 dailies** a day from a template pool: defeat foes, walk N tiles, discover places, visit towns, clear a dungeon or wreck, defeat sea monsters. At most one needs active play.
- **2 weeklies**: bigger versions plus one of "defeat a guardian", "cross an ocean", "clear 3 dungeons or wrecks".
- Generated from `seed | "daily" | dayKey` and `seed | "weekly" | weekKey`, so they are reproducible.
- At rollover, unfinished dailies are replaced. **Finished but unclaimed ones are kept** (their rewards are never lost) until claimed.
- **Streak.** Completing at least one daily on consecutive local days builds a streak. The streak gives **+10% per day to daily and weekly rewards, up to +50%**. A milestone toast shows at 3, 7, 14 and 30 days. Missing a day resets the streak to 0, and the next completion starts at 1.

### 2.3 Local time, DST and timezone changes

- **Day key** = the local calendar date as a day number: `Date.UTC(y, m, d) / 86400000`, with y/m/d read from the *local* calendar. A day is a calendar day, never "24 h since", so DST days of 23 or 25 hours just work.
- **Week key** = the day key of that week's Monday: `day − ((weekday + 6) mod 7)`.
- **Rolls forward only.** A refresh happens only when the new key is greater than the stored one. If the device clock or timezone moves *backwards* (flying west, a manual clock change), the current quests stay. Nothing regenerates, so this can't be farmed. Moving forward rolls normally.
- The streak compares day keys, so a backwards clock change also can't break or double-count it.
- The calendar is injectable (`localCalendar()` / `zonedCalendar(tz)`), and the tests use real IANA zones (America/New_York, Australia/Lord_Howe) across DST changes.

### 2.4 The story: "The Sideways Star" (replaced, 2026-12-07)

> **Superseded by "The Quiet Forge"** (docs/big-world-design.md §12, `src/quests/story.ts`): nine
> main quests in seven chapters walking to the Starforge at the antipode in about a month, with
> `main:<n>` ids, walk (`reach`) and in-person boss steps, no Renown gates, and Proof of Courage as
> main quest 5. Old saves are placed on it once by location and power. The original design is kept
> below for reference.

A star falls over the start meadow and breaks into shards that scatter across the planet. The four heroes, an elderly cartographer named **Pell** and **Glim**, a small talkative shard that hitched a ride, chase the pieces around the world.

**12 chapters**, each leading to a biome family, roughly in danger order. Each chapter has 2–4 steps and short pixel-dialogue beats: an opening, an optional beat mid-chapter, and a closing on claim. The full script is in `src/quests/story.ts`.

| # | Chapter | Biome family | Steps | Highlights |
| --- | --- | --- | --- | --- |
| 1 | A Star Falls Sideways | Meadow | Defeat 5 foes · reach a town · visit a landmark | Meet Pell and Glim |
| 2 | The Briar Remembers | Forest | Reach the forest lands · defeat 12 foes there | |
| 3 | What the Sand Keeps | Desert | Reach the dunes · **clear a dungeon** | First dungeon |
| 4 | Over the Edge of the Map | Ocean | Arrive at a port · **cross an ocean (≥ 150 tiles)** · defeat 3 sea monsters | First ocean crossing; title *Salt-Stained* |
| 5 | Lanterns in the Fen | Fen | Reach the fen · **find a Star Shard** | First shard in the story |
| 6 | Cold Songs | Snow | Reach the snowfields · **defeat a guardian** | |
| 7 | Proof of Courage | Ember | **Waits for Renown ≥ 5** · reach the ember lands · defeat 25 foes there · **defeat a guardian there** · visit a landmark there | Emberjaw the dragon king's trial; title *Dragon-Proven*; sets `quest:proof_of_courage`, which the jobs class change reads (jobs-design §12) |
| 8 | The City That Kept Burning | Ember | Reach the ember lands · clear a dungeon there | |
| 9 | Glass Tides | Coast | Reach the coral lands · salvage a wreck · defeat 5 sea monsters | |
| 10 | Where the Wind Stands Up | Steppe | Reach the steppe · find a Star Shard | |
| 11 | The Crater's Heart | Crater | Reach the crater · defeat a guardian there · find a Star Shard | |
| 12 | The Veilward Rim | Veil | Reach the rim · visit a landmark there | Title *Starbound*; epilogue |

"Reach the X lands" means entering any region whose palette is in that family. When a step starts, it picks the **nearest such region** (by great-circle angle from the party) as the heading target, so "Head toward quest" knows where to go. A shard step aims the bias at the chapter's family region. Shards are rare, about 1 per 120 chunks, so the shard chapters are the long ones.

### 2.5 Side questlines (one per biome family)

Ten short chains of 3–4 steps, one per biome family (Meadow, Forest, Desert, Fen, Snow, Ember, Coast, Steppe, Crater, Veil). Each is written by hand: hunt a family monster, visit a landmark in those lands, clear a dungeon or wreck or reach a town, and sometimes defeat a guardian. Finishing a chain grants gold, XP, a gear piece and a **title** (e.g. *Picnic Paladin*, *Lantern-Keeper*, *Frostbitten but Fine*). A chain is offered the first time the party enters that family's lands. The Meadow chain is offered at once. The data is in `src/quests/side.ts`.

## 3. Data model

```ts
type QuestSource = 'board' | 'daily' | 'weekly' | 'story' | 'side';
type ObjectiveKind = 'kill' | 'sea_kill' | 'region' | 'landmark' | 'town' | 'dungeon' | 'wreck'
  | 'clear' | 'boss' | 'ocean' | 'shard' | 'travel' | 'discover';

interface Objective {
  kind: ObjectiveKind;
  count: number;            // target (tiles for travel)
  label: string;            // "Defeat 8 Wolves"
  monsterType?: string;     // kill / sea_kill ('Wolf', 'kraken', 'ghost')
  family?: number;          // biome family (= region palette 0..9) the event must happen in
  regionId?: number;        // a specific region
  targetId?: string;        // a specific POI id (landmark, dungeon, wreck, town, 'lair:N')
  notId?: string;           // town/port must differ from this one (deliveries)
  port?: boolean;           // town objective: ports only
  distinct?: boolean;       // count distinct ids only (visit 2 different towns)
  minDistance?: number;     // ocean: crossing must be at least this long
  p?: V3;                   // heading target for "Head toward quest" and the globe marker
}

interface Quest {
  id: string;               // 'b:<town>:<day>:<k>' | 'd:<day>:<k>' | 'w:<week>:<k>' | 'story:<n>' | 'side:<family>'
  source: QuestSource;
  type: string;             // hunt, explore, clear, rescue, escort, deliver, bounty, salvage, voyage,
                            // slayer, wanderer, … (analytics quest_type)
  title: string; blurb: string;
  tier: number;             // danger tier at the giver (analytics + reward level)
  giver?: { id: string; name: string };
  steps: Objective[];
  step: number;             // index of the current step
  have: number;             // progress on the current step
  ids?: string[];           // ids counted on the current step (distinct objectives)
  reward: Reward;
  state: 'active' | 'ready' | 'claimed';
  acceptedAt: number;
  milestone?: number;       // last analytics progress milestone sent (0, 50)
}

interface Reward {
  xpMin: number; goldMin: number;   // minutes of income at the quest's level (rates(g, level))
  gearTier?: number;                // +N over tierCap(level), 0 = at cap
  title?: string; cosmetic?: string;
}
```

The saved state lives under `game.modules.quests` through `moduleState(game, 'quests', QUEST_SAVE_VERSION, defaults, migrate)`:

```ts
interface QuestSave {
  quests: Quest[];                         // active and ready quests of every source
  dayKey: number; weekKey: number;         // last generated period (only ever increases)
  dailyIds: string[]; weeklyIds: string[]; // the current period's daily/weekly ids (claimed ones too)
  streak: { count: number; lastDay: number; best: number };
  story: { chapter: number; done: boolean; beats: string[] /* beats seen */ };
  side: Record<string, 'offered' | 'active' | 'done'>;
  board: { townId: string; name: string; regionId: number; p: V3; port: boolean } | null;
  taken: string[];                         // offer ids accepted (≤ 200): a refresh can't re-offer them
  titles: string[]; title: string | null; cosmetics: string[];
  tracked: string | null; autopilot: boolean;
  journalMark: number; counted: string[];  // offline discovery bookkeeping (≤ 300 ids)
  off: { kills: number; walked: number };  // credit already taken from the current away summary
  completed: number; claimed: number;      // lifetime counters
  pendingBeats: string[];                  // story beats waiting to be shown
}
```

Quests are small (a few hundred bytes), and at most ~20 are live at a time, so the save grows by only a few KB.

## 4. Rewards

- Paid out **only on claim**, through the economy API: `grantXp`, `grantGold` and `grantGear(tier)`. Titles and cosmetics are kept in the module's own state.
- **Amounts are minutes of income** at the quest's level: `gold = rates(game, level).gold × 60 × goldMin`, and the same for XP. They stay meaningful at any stage, and the economy's own scaling (shards, trinkets, job perks) carries through.
- The level is `max(quest tier, game.level − 1)`. A low-tier quest finished late still pays something useful, without being farmable.
- Typical sizes:
  - board hunt or explore: 3–5 min;
  - clear, rescue or bounty: 6–8 min, plus gear at tierCap;
  - daily: 4 min;
  - weekly: 15 min, plus gear;
  - story chapter: 10 + 2·chapter min, plus gear every other chapter;
  - side chain: 12 min, plus gear and a title.
- Daily and weekly rewards get the streak bonus (+10% per day, up to +50%).
- **Gear**: `grantGear(g, min(8, tierCap(level) + gearTier))` goes into the weakest row, and equips if it is better. Otherwise it is salvaged for gold, as with all loot.
- **Titles**: unlocked titles are listed in the Quests tab and can be worn. The worn title shows under the tab header. The cosmetic ids `banner:<family>` are recorded for the art thread. They are not drawn yet (stub).

## 5. Hooks

### 5.1 What the module listens to (already on `big-world`, `src/bigworld/events.ts`)

| Event | Drives |
| --- | --- |
| `kill` | `kill` objectives (type, family and region filters) |
| `sea_monster_killed` | `sea_kill` objectives |
| `region_entered` | `region` objectives (plus a presence check every tick and on accept) |
| `landmark_reached` | `landmark`, `discover` |
| `town_arrived`, `port_arrived` | `town`, `discover` (first visit only); sets the current board |
| `dungeon_cleared` | `dungeon`, `clear` |
| `wreck_cleared` | `wreck`, `clear` |
| `boss_defeated` | `boss` |
| `ocean_crossed` | `ocean` (if distance ≥ minDistance) |
| `shard_found` | `shard` |

Travel (`travel` objectives) is measured by the module itself from `world.pos` between ticks. Jumps of more than 40 tiles (fast travel) are ignored.

### 5.2 What the module reads

- `game.seed`, `game.level`, `game.pending` (the away summary), `game.world.journal`;
- `world.pos`, `world.region`, `world.planet.regions`, `world.explorer.journal`, `world.chart.chunk(face, cx, cy)` (the LRU chunk cache, for nearby POIs);
- `danger(seed, p, spawn)` from gen.ts.

These are all wrapped in a narrow `QuestWorld` interface (`src/quests/adapter.ts`). The tests use a fake.

### 5.3 What the module writes

- `world.bias` — the tracked objective's point while "Head toward quest" is on; otherwise `null`, and only if the module set it.
- Economy: `grantXp`, `grantGold`, `grantGear`. The module never spends.
- Its own save state under `game.modules.quests`.

### 5.4 Call sites in `main.ts` (marked `// [quests]`)

1. `const quests = installQuests({ game, world, host })` after the World is created. It subscribes to `world.events`, runs the offline sync, and mounts the Quests tab button, the HUD tracker and the stylesheet.
2. In `refreshHud()`: `quests.refresh()`. This ticks rollover and travel, updates the badge and tracker, and re-renders the open Quests sheet.
3. In `updateActivity()` after `settleAbsence(...)`: `quests.syncOffline()`.
4. In `showMap()`'s draw callback, after `renderGlobe(...)`: `quests.drawGlobe(ctx, view)`.

`host` gives the module the sheet (`open(name, title) → container`, `panel()`, `close()`), `toast`, `sfx` and `save`. If the tab/HUD rework on `fix-gold-hud` lands first, only `ui.ts`'s mount function (where the tab button and tracker are inserted) needs to follow it.

### 5.5 What the lead still needs to expose (nice to have; not blocking)

The hooks on `big-world` (`d1f2ac2`) cover everything the module needs. These would improve it later:
1. **Offline events.** `offlineWalk` could return the POI ids it recorded (today it returns only names). Until then the module diffs the journal by `at` time and id, which works.
2. **Offline kill types.** `idleRewards` counts kills but not their types. The module credits typed hunts with a fixed share of offline kills (§7).
3. **A "nearest POI of kind" finder** (`nearestPoi(seed, p, kind, maxChunks)`) would let story shard steps point at a real shard. Until then they point at the chapter's family region.
4. **Town position on `town_arrived`.** The module looks the town up in the journal by id. Adding `p` to the event would remove that lookup.

## 6. UI

Following the existing style (dark sheet, cream text, gold buttons, `party-row` cards, `chip` filters):
- **Quests tab button** in the bottom nav (⚑ Quests), with the same green `dot` badge as Heroes and Gear. It shows when any quest is ready to claim, or a story beat is unread.
- **HUD tracker**: one slim line under the region strip, e.g. `⚑ Wolves at the Door · 5/8` or `✓ Ready to claim · Wolves at the Door`. Tap it to open Quests. Hidden when nothing is tracked.
- **Quests sheet**:
  - Story card: chapter, step, progress, and a **Read** button for unread beats.
  - "Head toward quest" toggle.
  - Ready to claim.
  - Active: progress bar, Track, Abandon.
  - Dailies, with streak and "resets in 5h 12m".
  - Weekly.
  - Board: current town's offers, with Accept, or Travel to it when it's far.
  - Side questlines: Start or progress.
  - Titles: wear one.
- **Dialogue beats**: a pixel dialogue box in the sheet with a portrait (the hero's sprite, or a small drawn portrait for Pell and Glim), a name and the line. Tap **Next ▸** to advance.
- **Globe markers**: the tracked objective's point is drawn as a gold flag, and other active quest targets as small cream diamonds. Drawn after `renderGlobe`, using `projectGlobe`.
- **Head toward quest**: when on, `world.bias` is set to the tracked objective's point. The world drifts the intended circle toward it by about 6%/s while the autopilot is idle. Dragging overrides it, as the lead's hook guarantees. A toast confirms when it's switched on.

## 7. Offline rules

- On load and on resume, `syncOffline()` looks at the away summary (`game.pending`) and the journal:
  - **Kills.** The new kills since the last sync (`pending.kills − off.kills`) give `floor(new × 0.25)` credit:
    - to every active generic `kill` objective;
    - and a quarter of that (`floor(credit / 4)`) to typed hunts, approximating a 4-type roster.
  - **Travel.** `pending.walked − off.walked` tiles count toward `travel` objectives.
  - **Places.** Journal entries recorded after `journalMark` whose ids haven't been counted feed `landmark`, `town` and `discover` objectives (towns, ports, landmarks, islands, marvels), as if reached.
  - **Regions.** After the walk, the presence check credits `region` objectives for the region the party ended in.
- **Caps** (per sync, deterministic, integer maths):
  - at most 150 kill credit;
  - at most 600 travel tiles (the walk's own cap);
  - at most 10 places.
  - Offline credit can complete a quest (→ Ready to claim) but **never claims it**.
- **Active play only:** `dungeon`, `wreck`, `clear`, `boss`, `shard`, `sea_kill`, `ocean`. These only move on live events, which the world only fires while you play.
- `off` resets to 0 when the away summary is collected (`pending === null`), so every away summary is credited exactly once, even if the app is opened and closed several times while it accumulates.

## 8. Analytics

`src/quests/analytics.ts` exposes `questAnalytics.track(name, params)`, which is a **no-op by default** (no network: the 1.1 rule still holds). The `analytics` branch wires in its real module with one call: `setQuestAnalyticsSink(fn)`.

| Event | When | Extra params |
| --- | --- | --- |
| `quest_accept` | Board/side accepted; daily, weekly or story issued | |
| `quest_progress` | 50% of a step, and each step completed | `step`, `percent` |
| `quest_complete` | Quest becomes ready to claim | `offline` (true if offline credit finished it) |
| `quest_claim` | Reward claimed | `gold`, `xp`, `gear_tier`, `title` |
| `quest_abandon` | Abandoned | `step`, `percent` |
| `daily_streak` | Streak count changes | `streak`, `best` |

Every event carries `quest_id`, `quest_type`, `danger_tier` and `source` (board/daily/weekly/story/side). `daily_streak` uses the daily's id and type.

## 9. Save migration

- `Game.version` stays 3. Quest data is versioned on its own through the project's module mechanism: `moduleState(game, 'quests', 1, defaults, migrate)`.
  - Missing state means defaults.
  - Older versions are merged over the defaults and migrated.
  - New fields always get their defaults.
- On first install the module sets `journalMark = now`, so a migrated save's existing journal (up to 500 places) never floods quests with credit.
- Loading defensively: quests with unknown sources, kinds or malformed steps are dropped. Numbers are clamped and lists are capped.
- Tests: a v2 (1.0) save with no `modules`, and a v3 save without `modules.quests`, both load and get default quest state. A v1 quest state migrates. A round-trip through `JSON.stringify` and `readSave` keeps quest state.

## 10. Test plan (`tests/quests.test.ts`)

1. **Generation determinism.** Same seed, town and day give identical boards. A different day or town gives a different one. Dailies and weeklies are the same for the same key. All generated objectives are well-formed.
2. **Event → progress.** Kill filters (type, family), distinct towns, `notId` for deliveries, ocean minimum distance, multi-step advancement, ready state, no auto-claim.
3. **Claim.** Rewards go through the economy (XP, gold and gear increase). Titles are unlocked. Claiming twice is a no-op.
4. **Daily/weekly rollover.** Local midnight in America/New_York across the spring-forward and fall-back days. Lord_Howe's 30-minute DST shift. Monday week boundaries. A backwards timezone move doesn't regenerate. Ready dailies survive rollover.
5. **Streak.** Consecutive days increment it, a gap resets it, the same day doesn't double count, and the bonus is capped at +50%.
6. **Offline progress.** Kill and travel credit with caps. Journal places. Active-only kinds never move. The same away summary is credited only once. Ready, not claimed.
7. **Save migration.** An old v2 save without quest data, a v3 save without `modules.quests`, a v1 quest state, a JSON round-trip, and garbage quest state.
8. **Story and side data.** 8–12 chapters. Every chapter has 2–4 steps and its beats. The story includes ≥ 1 ocean crossing and ≥ 1 dungeon, and ≥ 4 distinct biome families. All 10 families have a side chain with a title.
9. **Bias.** With autopilot on, `world.bias` is the tracked objective's point. Off, it is cleared.

Commands: `npm test` (tsx --test) and `npm run build` (tsc + vite).

## 11. Implementation status (rev 1, branch `quests`)

**Implemented**
- `src/quests/` holds the module:
  - `types.ts`, `rng.ts` and `calendar.ts`;
  - `generate.ts` (boards, dailies, weeklies), `story.ts` (12 chapters plus dialogue) and `side.ts` (10 chains);
  - `engine.ts` (QuestSystem), `adapter.ts` (QuestWorld / QuestEconomy and the real adapters) and `analytics.ts` (the stub sink);
  - `ui.ts` with `quests.css`, and `index.ts` (installQuests).
- `main.ts` has four call sites, all marked `// [quests]`: install, `refreshHud` → `quests.refresh()`, `updateActivity` → `quests.syncOffline()`, and `showMap` draw → `quests.drawGlobe()`. No other Big World file is touched.
- `tests/quests.test.ts` covers determinism (fake and real planet), events → progress, filters, the board limit, abandon and re-offer, claim, rollover (New York and Lord Howe DST, Monday weeks, backwards clock), streak, offline caps and idempotence, save migration (v2 save, v3 save without quests, v0 state, garbage), the story and side data, and the bias.

**Stubbed / deferred**
- Analytics is a no-op until the `analytics` branch calls `setQuestAnalyticsSink`.
- `banner:<family>` and `banner:star` cosmetics are recorded but not drawn (they need art). Titles are shown and worn in the Quests tab only.
- Story shard steps aim at the chapter's family region, not at an actual shard (needs `nearestPoi`, §5.5).

**For the lead (from big-world §4.5, stage g)**
- **Farm mode wins over the quest bias** — handled in the module: while `game.world.farm` is set, the quest module clears its own bias (no world.ts change needed).
- **Gear rewards** go through `grantGear`. If loot moves to a stash (no auto-equip), quest gear follows automatically. Nothing changes in the module.
- **Optional:** a `party_wiped` event would allow "survive" objectives later. It isn't needed now.

## 12. Job unlocks (coordination with branch `jobs`)

Todd asked for many more jobs (t217u), and the `jobs` branch builds them. Quest rewards can unlock jobs without either branch importing the other.

- **Reward type.** `Reward.unlocks?: RewardUnlock[]`, an extensible union:
  - `{ type: 'unlockJob', jobId }` is an unconditional unlock. The jobs side calls `grantJobUnlock(game, jobId, 'quest')`.
  - `{ type: 'flag', flag }` is a quest flag the jobs unlock rules read. The jobs side calls `setJobFlag(game, 'quest:lost_verse')`.
- **Bridge** (`src/quests/jobs-bridge.ts`). Whichever branch merges second adds one line to `main.ts`:
  `setQuestJobsBridge({ unlockJob: (g, id) => grantJobUnlock(g, id, 'quest'), setFlag: setJobFlag })`.
  - Until that line exists, unlocks wait in `game.modules.quests.jobGrants`.
  - They are delivered exactly once when the bridge is registered, on load or at any time after.
- **Completion data for unlock rules** (`src/quests/flags.ts`, pure, reads the save). `questFlags(game)` returns:
  - `flags`, e.g. `quest:lost_verse`;
  - `completedQuests`, e.g. `story:4`, `side:2`, `side:job:pact_of_stone`;
  - the story `chapter` and `storyDone`;
  - `titles`;
  - `typeCounts`, e.g. `board:hunt`.
  It also has `hasQuestFlag` and `hasCompletedQuest`. The jobs rules can read these directly, without the bridge.
- **Job trials.** Four side questlines (`side.ts` `JOB_CHAINS`) grant the flags behind `JOB_QUEST_FLAGS` on the jobs branch:

  | Questline | Job | Offered in | Flag | Title |
  | --- | --- | --- | --- | --- |
  | The Lost Verse | Bard | Fen | `quest:lost_verse` | Verse-Finder |
  | Pact of Stone | Geomancer | Desert | `quest:pact_of_stone` | Stone-Sworn |
  | Oath of Shadow | Dark Knight | Ember | `quest:oath_of_shadow` | Oathbound |
  | Trial of the Spire | Dragoon | Steppe | `quest:trial_of_the_spire` | Spire-Leaper |

  Each of those jobs keeps its renown alternative on the jobs side, so the trials are a shortcut, never a gate. The side-quest limit is now 3 active.
- **Job ids** follow `src/jobs/data.ts` on the jobs branch, with no underscores: `redmage`, `darkknight`, `timemage`, `bluemage`, `whitemage`, `blackmage`. No content uses `unlockJob` yet. The jobs design gates other jobs by job levels, renown and shards, so direct unlocks are left to the jobs thread to request.

**Class change trial.** Chapter 7, *Proof of Courage*, is the trial the jobs class change waits for. The story holds at that chapter until Renown ≥ 5: the Quests tab says when it begins, and the check runs every tick. Claiming the chapter grants `{type:'flag', flag:'quest:proof_of_courage'}`, which goes through the same bridge (`setFlag` → the jobs branch's `setJobFlag`). The jobs module promotes the heroes once it also sees Renown ≥ 5 and every hero at Lv ≥ 25. Without the quests module, Renown 8 qualifies instead, so neither branch can soft-lock the other.

## 13. Town and castle interiors (big-world §2.10–2.11)

`src/quests/talk.ts` speaks for quests through `world.interiorHooks.talk`. `installQuests` installs it, so main.ts needs no change. Any hook already there stays as the fallback.

- **Quest board** (town). Its bubble says how many notices are posted, or that quests are ready to claim. A toast then points to the Quests tab. It never accepts or claims anything, so the player chooses.
- **Villagers** (about half of them) give a compass hint toward the tracked quest's current step.
- **Innkeeper** mentions today's dailies that are left, and the streak.
- **Priest** names the next story step, or the Renown gate.
- **Castle sage** in the trial hall stays silent except during *Proof of Courage*. It explains the Renown 5 gate and then points the party to Emberjaw.
- Other roles return null, so the world's own lines show.
