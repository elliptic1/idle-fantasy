# Idle Fantasy 1.1 — Job system design

Todd: "Make more jobs available like white magician, black magician, red magician, thief, paladin, warrior, and a bunch of them."

1.0/1.1 has four fixed jobs (Warrior, Knight, Rogue, Arcanist) that a hero can switch between freely on the Heroes screen. They differ in base attack, one economy perk and five hero-level skills. This design grows that into a classic job system with 21 jobs, job levels, unlocks, abilities, battle AI and a distinct look for each job.

## 1. Rules

- **Party of 4, always.** Every hero always has exactly one job. A job change swaps the hero's job and nothing else. Duplicate jobs are allowed; the economy perks already diminish when stacked.
- **Job change happens at towns.** It's allowed within 80 tiles of the last town or port the party arrived at (the same range quests use for boards), while standing in a town, or before the first fight of a new game. Otherwise the picker explains "Visit a town to change jobs".
- **No progress without spending.** Job levels are bought with XP from the shared pool, like hero levels. Fighting never raises a job level by itself. Unlocks that cost Star Shards happen on their own: the party spends them as soon as the job is otherwise ready.
- **Hero level is kept.** Each hero keeps its hero level (bought with XP, shared by all of that hero's jobs) and has a separate **job level per job** (1–8). Switching back to a job restores its job level.
- **Original names.** The job titles are the generic fantasy classes Todd asked for. All ability, spell, song and summon names are original.
- **Merge-friendly.** All logic lives in `src/jobs/*`, with tests in `tests/jobs.test.ts`. Other files get short call sites marked `// [jobs]`.

## 2. Jobs

The index is the save value (`hero.job`). Indices 0–3 keep their 1.0 meaning, so old saves need no remapping:

| # | Job | Role | Weapon (gear row) | Armor row / class | Attack animation | Perk |
|---|---|---|---|---|---|---|
| 0 | Warrior | Front-line damage | sword | armor · heavy | slash | +20% battle gold |
| 1 | Knight | Guard, cover | spear | shield · heavy | thrust | party attacks faster |
| 2 | Thief (was Rogue) | Steal, flee, speed | dagger | helmet · light | stab / throw | more chests and loot |
| 3 | Black Mage (was Arcanist) | Elemental magic | staff | armor · robe | bolt cast | +15% XP |
| 4 | White Mage | Heal, raise, ward | staff | helmet · robe | holy cast | — |
| 5 | Monk | Fists, counters, self-heal | staff (knuckle staff) | helmet · light | flurry | +20% battle gold |
| 6 | Red Mage | Low-tier white + black magic, rapier | sword | armor · light | slash + cast | +15% XP |
| 7 | Paladin | Cover, shield (holy/heal spells only after the class change) | sword | shield · heavy | overhead smash | party attacks faster |
| 8 | Ranger | Bow volleys | dagger (bow drawn) | helmet · light | bow shot | more chests and loot |
| 9 | Dragoon | Jump | spear | armor · heavy | jump | +20% battle gold |
| 10 | Summoner | Summons | staff | helmet · robe | bolt cast | +15% XP |
| 11 | Bard | Songs (buffs, regen) | dagger (harp drawn) | helmet · light | strum | party attacks faster |
| 12 | Ninja | Throw, speed | dagger | helmet · light | throw | more chests and loot |
| 13 | Samurai | Quick-draw | sword | armor · heavy | quick-draw | +20% battle gold |
| 14 | Dark Knight | Dark sword: power for HP (no spells) | sword | armor · heavy | overhead smash | +20% battle gold |
| 15 | Time Mage | Haste, slow | staff | helmet · robe | bolt cast | party attacks faster |
| 16 | Blue Mage | Monster lore | sword | helmet · light | slash + cast | +15% XP |
| 17 | Geomancer | Terrain magic | axe | helmet · light | overhead smash | more chests and loot |
| 18 | Dancer | Random dances | dagger | helmet · light | spin | more chests and loot |
| 19 | Berserker | Always attacks, hits hard | axe | armor · heavy | overhead smash | +20% battle gold |
| 20 | Sage | Both healing and magic | staff | armor · robe | bolt cast | +15% XP |

**Gear family.** A hero's three gear rows (weapon, armor, trinket) keep their tier and level through a job change. The job decides what the weapon and armor rows *are*: the weapon row's type, whether the armor row is a shield, helmet or body armor, and its class. The class sets damage taken in battle: heavy ×0.8, light ×1.0, robe ×1.15. Ranger and Bard draw a bow or harp in hand while their gear row stays a dagger, so the loot and gear economy needs no new item types.

**Stat growth.** Each job has attack base and growth per hero level (0–3 keep their 1.0 numbers: 6/2.4, 5/2.1, 4.5/2.0, 5.5/2.3), a speed multiplier, HP and magic multipliers. Each job level above 1 adds +3% attack for that job. That bonus is small on purpose, since the abilities are the real reward.

## 3. Job levels and abilities

- **Cost.** Job level n → n+1 costs `ceil(levelCost(max(heroLevel, 3n)) × (0.5 + 0.25n))` XP. It follows the hero's level, so it stays a real choice next to a hero level at every stage of the game.
- **Cap.** `jobLevelCap = min(8, 2 + renown)`. Like the hero and gear caps, it rises only with watched wins.
- **Abilities.** Each job learns 3–5 abilities at job levels 1, 2, 4, 6 (and 8 for some). They're used automatically by the battle AI (§5).
- **Hero-level skills** (the 1.0 "spells", learned with hero levels at 3/9/18/32/55) stay. Jobs 0–3 keep their 1.0 levels and power, but Warrior, Knight and Rogue skills are now physical weapon skills only (§13). New jobs get five original skills on the same power curve. The AI uses them as its default every-4th-action special, as in 1.0.

Ability effect kinds (data in `src/jobs/data.ts`, executed by `src/jobs/battle.ts`):

| Kind | Effect |
|---|---|
| `strike` | Physical hit × power (optional element, multi-hit). |
| `magic` | Spell × power × magic stat; the element can hit a weakness (×1.5). |
| `heal` / `healAll` | Restores power × magic × max HP to the lowest ally, or to everyone. |
| `raise` | Revives a fallen ally at power × max HP. |
| `protect` | Party takes ×0.6 damage for 4 foe turns. |
| `haste` / `slow` | Party acts 25% faster / the foe acts 35% slower, for 6 s. |
| `song` | Party attack ×1.2 and regen 3% per hero turn, for 8 s. |
| `steal` | Once per fight: gold = 1.5 × the foe's gold drop. |
| `flee` | Ends a losing normal fight early (no rewards, no extra penalty). |
| `cover` | For 3 foe turns, hits aimed at a weak ally hit this hero instead, at ×0.7. |
| `jump` | The hero leaves the field for one turn (untargetable), then lands for × power. |
| `summon` | Big elemental hit × power; long cooldown. |
| `drain` | Hit, and heal self by 50% of the damage as HP fraction. |
| `sacrifice` | Costs 12% of own HP for × power. |
| `chakra` | Self-heal. |
| `lore` | Blue Mage: an element chosen from the foe's own family (§5). |
| `terrain` | Geomancer: element from the biome underfoot. |
| `dance` | Random: party heal, party attack song, or a × power hit. |

Every ability has a cooldown in hero turns.

## 4. Unlocks

**Starting jobs:** Warrior, White Mage, Black Mage, Thief, Monk. Unlock conditions are checked live. A condition can be prerequisite job levels (the best job level any hero has in that job), renown, a quest flag, and a Star Shard cost. A job with a shard cost unlocks by itself once its other conditions are met and enough shards are left (cheapest first, ties in job order), and a notice says so. Spent shards are counted in a separate `attuned` counter: shards keep their +1% reward bonus, so the passive income never shrinks. The "?" dialog's **All jobs** list shows every job's needs and ability ladder.

Quest-gated jobs always have a renown alternative, so they stay reachable if quests are off or not merged.

| Job | Unlock |
|---|---|
| Knight | Warrior Lv 2 and Renown 2 |
| Red Mage | White Mage Lv 3 and Black Mage Lv 3, 1 ✦ |
| Ranger | Thief Lv 2, 1 ✦ |
| Paladin | Warrior Lv 4 and White Mage Lv 4, Renown 4 |
| Ninja | Thief Lv 4 and Monk Lv 4, 2 ✦ |
| Bard | quest "The Lost Verse" **or** Renown 5 |
| Dragoon | Knight Lv 3, plus quest "Trial of the Spire" **or** Renown 6 |
| Summoner | Black Mage Lv 4, 3 ✦ |
| Samurai | Warrior Lv 5 and Monk Lv 3, 3 ✦ |
| Time Mage | Red Mage Lv 3, 2 ✦ |
| Blue Mage | Renown 4, 2 ✦ |
| Geomancer | Monk Lv 2, plus quest "Pact of Stone" **or** Renown 5 |
| Dancer | Thief Lv 3 and Bard Lv 2, 1 ✦ |
| Dark Knight | Knight Lv 4 and Black Mage Lv 3, plus quest "Oath of Shadow" **or** Renown 7 |
| Berserker | Warrior Lv 6, Renown 6 |
| Sage | White Mage Lv 6 and Black Mage Lv 6, Renown 8, 5 ✦ |

### Quest API (`src/jobs/index.ts`)

```ts
grantJobUnlock(game, jobId, source = 'quest')   // unconditional unlock (fires the job_unlock hook)
setJobFlag(game, flag)                           // e.g. 'quest:lost_verse'; only sets it, the next refreshUnlocks unlocks and reports
JOB_QUEST_FLAGS                                  // [{ flag, job, title }] for the quest generator
jobUnlockStatus(game, jobId)                     // { unlocked, ready, missing: string[], shards }
applyJobReward(game, { type: 'unlockJob', jobId }) // quest reward shape; true if it unlocked something
// jobId may be canonical ('whitemage', 'darkknight') or snake_case ('white_mage', 'dark_knight')
```

## 5. Battle: turns, HP and the idle AI

The world sim (`world.ts fight()`) keeps deciding *when* each hero acts (`interval()`) and keeps the fight timer, rewards and outcome. Each hero action now asks `src/jobs/battle.ts`:

- **Party HP (merged with big-world stage (g)).** The shared pool `game.hp` and its drain `damageRate()` stay the balance authority: walking regen, campfire rests, wipes and farm mode are unchanged. `JobBattle` adds detail inside a fight:
  - Each fight starts with every hero at the pool's level.
  - Every 2.6 s (×1.35 when Drag slows the foe) a **foe turn** puts the pool damage since the last turn on one seeded living hero, or on the coverer. That's ×4 (one of four shares) × armor class ÷ job HP, so heroes can be knocked out (KO) individually.
  - Ward and Shield Wall (protect) and Drag (slow) scale the pool's drain (`painScale()`).
  - Heals, drain and chakra add to the pool (a full heal on one hero = ¼ of the pool). Dark Knight's life cost takes from it.
- **KO and wipe.** A downed hero is skipped until raised and stands up at the next fight. When the pool hits 0, or all four heroes are down, it's stage (g)'s `wipe()`: fall, camp respawn, farm mode.
- Without the pool (unit tests), `JobBattle` uses its own estimate `0.12 × 3.4^(eff(L) − eff(P)) × size` per foe turn.
- **The AI** (`src/jobs/ai.ts`, pure and unit-tested) walks the job's ordered rule list and takes the first rule whose ability is learned, off cooldown and whose condition holds:
  - White Mage: raise a fallen ally → heal all when 2+ are under 50% → heal the lowest under 55% → ward (protect) on bosses/strong foes → holy magic → attack.
  - Black Mage / Summoner / Sage / Red Mage: heal/raise rules first (Sage and Red Mage only), then elemental magic choosing the **foe's weakness** when a learned spell has it, otherwise the strongest spell.
  - Thief: flee when the party averages under 30% HP and the foe is above 50% (normal fights only) → steal once per fight → attack.
  - Paladin / Knight: cover an ally under 35% while own HP is above 50% → (Paladin) heal under 40% → strike.
  - Dragoon: jump whenever ready. Bard: keep a song up. Time Mage: haste the party, slow bosses. Dark Knight: sacrifice while above 60% HP. Monk: chakra under 50%. Berserker: attack only (+50% damage). Dancer: dance.
- **Weaknesses** (`src/jobs/weakness.ts`): per monster family (Slime: fire/storm, Treant: fire, Golem: storm/earth→ice, Drake: ice, Wisp: holy, Imp: holy, Moth: fire…). The kraken and ghost specials are weak to storm and holy.
- **Presentation** reuses fix-gold-hud's `party.ts`: a half-circle formation, one turn at a time with the hero stepping out, damage numbers fanned per hero, and no white flash (knockback and sparks instead). The jobs layer adds:
  - support turns, which show a green number over the healed hero;
  - real foe turns with red numbers on the hit hero;
  - downed heroes, drawn kneeling and faded;
  - airborne Dragoons, who leave the screen and plunge;
  - per-job attack styles (slash, thrust, stab/throw, bolt, flurry, smash, bow shot, jump, strum, spin, quick-draw), with the weapon (or the drawn bow or harp) always visible.

## 6. Look

Each job has its own palette and silhouette, built with the same lit-pixel `Pix` renderer as the 1.0 heroes:
- **Palette:** a main colour, an accent, hair and skin.
- **Body:** heavy armor, light tunic, robe or gi.
- **Head:** pointed hat, hood, horned helm, plumed helm, dragon helm, bandana, feathered cap, wide straw hat, turban, mask, circlet, or hair only.
- **Extras:** cape, scarf, pauldrons, belt sash.

Jobs 0–3 keep their existing 1.0 sprites exactly (Arcanist's pointed hat was already a Black Mage). Armor tiers still change the metal and trim (fix-gold-hud's `armorLook`).

## 7. Save (v3 → v4)

- `Game.version` becomes 4. The save key stays `idle-fantasy.v2`. A v3 save is migrated on load; v2 saves go v2 → v3 → v4.
- Heroes keep their job index: Warrior→Warrior, Knight→Knight, Rogue→Thief, Arcanist→Black Mage, the nearest new job for each.
- New state lives in `game.modules.jobs` (versioned, defaulted, like quests):
  - `unlocked` job ids;
  - `levels[hero][jobId]`;
  - `flags`;
  - `attuned` (shards spent);
  - `lastTown {id, name, p}`.
- **Migration grants:**
  - The starting jobs are unlocked, plus every job a hero currently has, so a 1.0 Knight stays a Knight.
  - The current job's job level is `min(cap, 1 + floor(heroLevel / 15))`, so long-time players aren't reset to 1.
- **New games** start Warrior, Thief, White Mage, Black Mage.
- Hero validation accepts job indices 0–20. An unknown job in a corrupt save falls back to a new game (as before) rather than crashing.

## 8. Analytics

`src/jobs/analytics.ts` is a tiny adapter with `setJobsAnalytics(sink)`. The analytics thread (GB-43) wires the sink to Firebase. Until then events go to a no-op (and to `console.debug` in dev builds).

| Event | Params |
|---|---|
| `job_change` | `hero`, `from_job`, `to_job`, `job_level`, `hero_level`, `town` |
| `job_level_up` | `hero`, `job`, `job_level`, `cost_xp` |
| `job_unlock` | `job`, `source` (`attune`/`quest`/`rule`/`migration`) |

## 9. UI (Heroes screen)

- Each hero row shows job and job level, e.g. "Mira · White Mage · Lv 14 · JL 3".
- Under it: the learned abilities and the next one, a **Job Lv** button (XP cost), and a **Job** button.
- **Job** opens a picker with every job:
  - unlocked jobs show a portrait, role and that hero's JL;
  - locked jobs show what's missing, shard cost included ("To unlock: a Warrior at Lv 10, 1 Star Shard"), or only the shortfall ("Needs 1 more Star Shard").
- The **?** dialog opens **All jobs**: every job's status, unlock needs, abilities and spells with levels, grown-up form included, and what growing up needs. An open All jobs or picker window redraws when a job unlocks.
- Each automatic unlock is also noted in the Journal, with the shards spent.
- Changing jobs is disabled away from towns, with the reason shown.

## 10. Tests (`tests/jobs.test.ts`)

- **Job data validity:** 21 jobs, unique ids, indices 0–3 unchanged, 3–5 abilities each, sorted job levels, valid elements, gear types and AI rules referencing real abilities, and unlock prerequisites that are acyclic and reachable.
- **Unlock rules:** prerequisites, renown, the quest flag or renown alternative, automatic shard spending (cheapest first, never twice), and the quest API.
- **Job level cost:** monotonic, capped, XP spent exactly, and refused without XP.
- **Migration:** v3 → v4 keeps the IAP ledger, pools and heroes, and grants the jobs held. A v2 save loads through to v4. A corrupt jobs block is defaulted.
- **AI choice:** heal under threshold, raise the fallen, weakness picking, steal once, flee only when losing, cover, jump, berserker.
- **Job change:** the party-of-4 invariant, the town gate, locked jobs refused, levels kept per job, and analytics events fired.

## 11. Hooks and touchpoints for the lead (big-world)

1. `economy.ts`, marked `// [jobs]`:
   - The `jobs` view is derived from `JOBS`.
   - `attack`, `interval` and `heroHp` read the job table.
   - `perk` / `count` work by perk category.
   - `skillList`.
   - `Game.version` is 4, migrated through `readSave`.
   - The new party is Warrior, Thief, White Mage, Black Mage.
2. `world.ts fight()`:
   - `jobs.act()` runs per hero action.
   - `jobs.foeStep(g, dt, pain)` and `painScale()` run around stage (g)'s drain.
   - Heals go back into `g.hp`.
   - `wipe()` and `finish()` call `jobs.end()`.
   - The fix-gold-hud `party.ts` presentation is wired in (the cherry-picked commits are marked `cherry picked from`).
3. Balance:
   - Job abilities raise DPS by roughly 5–20% depending on the party.
   - Protect, slow and heals reduce damage taken.
   - `partyPower()` includes the job-level attack bonus, but not cooldown abilities.
   - The pacing sim (now `tools/progress.ts`) was not re-tuned.


## 12. Class change: growing up (FF1-style, midgame)

Halfway through the journey the four kids grow up. Each hero is promoted once, **permanently**, to
the adult form of their job. They get a taller, more detailed sprite: +3 px of legs and torso, a
mantle, a collar, a gold buckle, gloves, boot cuffs and a crest on the headgear. They also get new
abilities and a stat bump.

**When.** The class change happens automatically (`main.ts refreshHud` → `classChange(game)`) once
all of these are true:

- Renown ≥ 5 (`CLASS_CHANGE.renown`).
- Every hero is Lv ≥ 25 (`CLASS_CHANGE.heroLevel`). This is the "enough experience" part.
- The trial is done: the quests thread's story chapter **"Proof of Courage"**, where a dragon king
  tests the party, sets the flag `quest:proof_of_courage`. Without the quests module, Renown ≥ 8
  counts instead (`questOrRenown`), so the game can never soft-lock.

`classChangeStatus(game)` returns `{done, eligible, missing[], trigger}`, and the Heroes screen
shows the missing items. `classChange(game, true)` forces it, for debugging or a scripted chapter.

**What it gives** (all in `CLASS_CHANGE`):

| | Bonus |
|---|---|
| Attack | ×1.25 (on top of the job and JL multipliers) |
| Max HP | ×1.30 |
| Speed | ×1.05 |
| Gear | +12 upgrade levels on every slot (`rowCap`) |
| Abilities | 2–3 new abilities per job, at JL 1/3/5, used by the same idle AI rules |

Promotion is per hero, not per job. A grown-up who changes job becomes the adult form of the new
job: a promoted hero switching to Monk is a Master. Job levels are unaffected.

**Mapping.** This keeps the spirit of FF1 while fitting our job list. Knight, Ninja, Paladin and
Sage are already base jobs here, so the advanced names avoid clashing with them:

| Job | Grown-up form | New abilities |
|---|---|---|
| Warrior | **Champion** | Valor Rend (JL 1), Rally Cry (JL 5) |
| Knight | **Templar** | Bulwark (JL 1), Grand Lance (JL 5) |
| Thief | **Nightblade** | Mug (JL 1), Blade Storm (JL 5) |
| Black Mage | **Black Wizard** | Firestorm (JL 1), Glacier (JL 3), Thunderhead (JL 5) |
| White Mage | **White Wizard** | Full Mend (JL 1), Rebirth (JL 3), Holy Lance (JL 5) |
| Monk | **Master** | Iron Body (JL 1), Dragon Palm (JL 5) |
| Red Mage | **Red Wizard** | Riposte (JL 1), Frost Flick (JL 3) |
| Paladin | **Lightbringer** | Cure (JL 1), Dawn Guard (JL 3), Holy (JL 5) |
| Ranger | **Sniper** | Deadeye (JL 1), Storm of Arrows (JL 5) |
| Dragoon | **Wyrmlord** | Sky Dive (JL 1), Wyrm Fang (JL 5) |
| Summoner | **Evoker** | Call Tidewyrm (JL 1), Call Starfather (JL 5) |
| Bard | **Minstrel** | Heroic Anthem (JL 1), Requiem (JL 5) |
| Ninja | **Kage** | Mirror Blades (JL 1), Grand Throw (JL 5) |
| Samurai | **Sword Saint** | Moonlit Draw (JL 1), Thousand Petals (JL 5) |
| Dark Knight | **Dread Knight** | Soul Eater (JL 1), Black Moon (JL 5) |
| Time Mage | **Chronomancer** | Hourglass Hold (JL 1), Comet (JL 5) |
| Blue Mage | **Lore Master** | Beast Mimicry (JL 1), White Wind (JL 5) |
| Geomancer | **Earthwarden** | Living World (JL 1), Spring Water (JL 5) |
| Dancer | **Muse** | Starlight Waltz (JL 1), Grand Finale (JL 5) |
| Berserker | **Warlord** | Skull Splitter (JL 1), Blood Feast (JL 5) |
| Sage | **Archsage** | Full Revival (JL 1), Primal Word (JL 5) |

- Warrior → **Champion** rather than Knight, and Thief → **Nightblade** rather than Ninja, because
  Knight and Ninja are unlockable base jobs (§2).
- Knight → **Templar** because Paladin is a base job.
- White Mage → **White Wizard** (not Sage) to keep FF1's pairing, and Sage → **Archsage**.

**Cutscene** (`src/jobs/cutscene.ts`, `playClassChange`). The heroes stand on a night field. One
by one, a pillar of light descends on each hero, who flickers and grows into the adult sprite. A
banner reads "Mira became a Champion!" and a cue plays. Tap to skip, then tap to continue.

- The scene plays when `jobsState.cutscene` is true and no sheet is open, so it also plays after a
  restart. The flag clears when the player dismisses it.
- Sound: built-in sfx (`spell` at the start, `levelup` per hero, `victory` at the finale).
- **Music hook:** `setClassChangeFanfare((cue: 'start' | 'hero' | 'finale', hero?) => …)` lets the
  music-themes branch replace those cues with a real fanfare, for example its `stinger` transition.

**Save.** `modules.jobs.promoted: boolean[4]` and `modules.jobs.cutscene: boolean` are new fields in
the jobs module state. The save version stays 4. A save without them, or with junk in them, is
repaired to "not promoted" by `sanitizeJobsState`. Only literal `true` counts, so corruption can
never promote a hero by accident.

**Analytics.** `class_change {hero, job, to_class, hero_level, job_level, trigger: 'quest' | 'renown' | 'api'}`
fires once per hero.

**Tests.** `tests/jobs.test.ts` covers: data validity (unique names and ids, AI coverage), the
eligibility rules and the renown alternative, `force`, permanence across job change and save round
trip, the stat, HP and gear-cap bump, analytics, and old or corrupt saves.


## 13. Not everybody has everything: strict kits

Hard design rule from Todd: each job has a strict, distinct kit, and **spells belong to magic jobs**.
It is enforced in data (`src/jobs/data.ts`) and by tests that fail if any non-magic job has a spell.

**Schools.** Every ability has a `school`.

- **Spells:** `white`, `black`, `time`, `summon`, `blue`, `geo`. Their tier (1–3) comes from their
  strength via `spellTier()`.
- **Not spells:** `weapon` (Cover, Power Strike, Jump, Steal, Throw, Kick, Aim…), `ki` (Monk),
  `song` (Bard), `dance` (Dancer) and `dark` (the Dark Knight's dark sword).
- Weapon, ki, song and dance skills may only carry a physical element (`slash` or `earth`) or none.

**Who casts.**

- **Mages** may cast only their own schools: White Mage, Black Mage, Red Mage, Time Mage,
  Summoner, Sage, Blue Mage, Geomancer, and their grown-up Wizard forms (`MAGIC_JOB_IDS`).
- **Pure physical jobs** never cast, in either form: Warrior, Knight, Monk / Master, Thief,
  Ninja, Samurai, Berserker, Dragoon, Ranger (`PHYSICAL_JOB_IDS`). Their hero-level skills are
  physical too.
- **Performers** (Bard, Dancer) use songs and dances, not spells.
- **Deliberate, limited hybrids:**
  - **Red Mage / Red Wizard:** tier-1 white and black spells only, plus rapier skills.
  - **Paladin:** no spells at all until the class change. The Lightbringer then gets exactly
    two: Cure (heal) and Holy.
  - **Dark Knight:** a dark sword that costs HP (Dark Edge, Night Fall, Abyss) or drains it
    (Life Thief, Soul Eater). Not spells.

**Gear.**

- Mages never wear heavy armor or shields: their armor class is robe or light.
- Only Knights and Paladins carry shields (`SHIELD_JOB_IDS`), so only they get the best shields.
- Heavy armor goes to Warrior, Knight, Paladin, Dragoon, Samurai, Dark Knight and Berserker.

**Presentation.**

- Only spells use the cast pose, the ranged step, the magic burst and the spell sound.
- Weapon skills, stances, steals, songs and the dark sword swing or strum the weapon instead.
- `JobBattle.act` returns `spell`, and `world.ts` passes `physical = !spell` to the turn
  queue.
- The 1.0 bug where the Knight "cast" Dawn Oath, Aegis Wave and Starlit Charge is fixed both
  here and on fix-gold-hud (`334ec20`). Those skills are now Guardian Strike, Bulwark Charge and
  Lancer's Charge (physical). The Warrior and the Rogue lost their storm and shadow skills the
  same way.

**Matrix** (italic = spell, with school and tier):

| Job | Type | Spells | Abilities | Grown-up adds | Weapon | Armor slot | Armor class |
|---|---|---|---|---|---|---|---|
| Warrior / Champion | Physical | none | Power Slash, Sunder, Brace, Twin Cleave, Last Stand | Valor Rend, Rally Cry | sword | body armor | heavy |
| Knight / Templar | Physical | none | Guard, Lance Drive, Shield Wall, Valor Thrust | Bulwark, Grand Lance | spear | shield (best) | heavy |
| Thief / Nightblade | Physical | none | Pilfer, Slip Away, Backstab, Shadowstep, Gilded Fingers | Mug, Blade Storm | dagger | helmet / hat | light |
| Black Mage / Black Wizard | Mage | black, tier ≤ 3 | *Ember* (black 1), *Frost* (black 1), *Bolt* (black 1), *Inferno* (black 2), *Void Tide* (black 3) | *Firestorm* (black 3), *Glacier* (black 3), *Thunderhead* (black 3) | staff | body armor | robe |
| White Mage / White Wizard | Mage | white, tier ≤ 3 | *Mend* (white 1), *Revive* (white 2), *Ward* (white 1), *Mend All* (white 2), *Radiance* (white 2) | *Full Mend* (white 3), *Rebirth* (white 3), *Holy Lance* (white 3) | staff | helmet / hat | robe |
| Monk / Master | Physical | none | Twin Fist, Inner Calm (ki), Rising Palm, Hundred Blows | Iron Body (ki), Dragon Palm | staff | helmet / hat | light |
| Red Mage / Red Wizard | Hybrid mage | white+black, tier ≤ 1 | *Flicker* (black 1), *Mend* (white 1), *Chill* (black 1), Fencer’s Lunge, *Spark* (black 1) | Riposte, *Frost Flick* (black 1) | sword | body armor | light |
| Paladin / Lightbringer | Hybrid (spells after class change) | — → white, tier ≤ 2 | Shelter, Shield Strike, Vigil, Crusader Strike | *Cure* (white 1), Dawn Guard, *Holy* (white 2) | sword | shield (best) | heavy |
| Ranger / Sniper | Physical | none | Aim, Twin Arrows, Piercing Arrow, Arrow Rain | Deadeye, Storm of Arrows | dagger | helmet / hat | light |
| Dragoon / Wyrmlord | Physical | none | Leap, Wyrm Thrust, High Leap, Wyrmbite | Sky Dive, Wyrm Fang | spear | body armor | heavy |
| Summoner / Evoker | Mage | summon, tier ≤ 3 | *Call Cinderwyrm* (summon 3), *Call Rimefox* (summon 3), *Call Thunderroc* (summon 3), *Call Stonebear* (summon 3), *Call Dawnstag* (summon 3) | *Call Tidewyrm* (summon 3), *Call Starfather* (summon 3) | staff | helmet / hat | robe |
| Bard / Minstrel | Performer | none | Marching Tune (song), Soothing Air (song), Battle Hymn (song), Shrill Note (song) | Heroic Anthem (song), Requiem (song) | dagger | helmet / hat | light |
| Ninja / Kage | Physical | none | Shuriken, Vanish, Throw, Thousand Stars | Mirror Blades, Grand Throw | dagger | helmet / hat | light |
| Samurai / Sword Saint | Physical | none | Quick Draw, Petal Cut, Moon Arc, Golden Edge | Moonlit Draw, Thousand Petals | sword | body armor | heavy |
| Dark Knight / Dread Knight | Physical (dark sword) | none | Dark Edge (dark), Life Thief (dark), Night Fall (dark), Abyss (dark) | Soul Eater (dark), Black Moon (dark) | sword | body armor | heavy |
| Time Mage / Chronomancer | Mage | time, tier ≤ 3 | *Quicken* (time 1), *Drag* (time 1), *Gravity Well* (time 2), *Meteor Rain* (time 3) | *Hourglass Hold* (time 2), *Comet* (time 3) | staff | helmet / hat | robe |
| Blue Mage / Lore Master | Mage | blue, tier ≤ 3 | *Learned Lore* (blue 1), *Dew Drop* (blue 1), *Mimic Roar* (blue 2), *Star Breath* (blue 2) | *Beast Mimicry* (blue 3), *White Wind* (blue 2) | sword | helmet / hat | light |
| Geomancer / Earthwarden | Mage | geo, tier ≤ 3 | *Lay of the Land* (geo 1), *Moss Balm* (geo 1), *Quake* (geo 2), *Wild Ground* (geo 2) | *Living World* (geo 3), *Spring Water* (geo 2) | axe | helmet / hat | light |
| Dancer / Muse | Performer | none | Whirl (dance), Healing Step (dance), Sword Dance, Grand Waltz (dance) | Starlight Waltz (dance), Grand Finale (dance) | dagger | helmet / hat | light |
| Berserker / Warlord | Physical | none | Frenzy, Crushing Blow, Bloodlust, Rampage | Skull Splitter, Blood Feast | axe | body armor | heavy |
| Sage / Archsage | Mage | white+black, tier ≤ 3 | *Kindle* (black 1), *Mend* (white 1), *Revive* (white 2), *Tempest* (black 2), *Aurora* (white 2) | *Full Revival* (white 3), *Primal Word* (white 3) | staff | body armor | robe |

## 14. Spell VFX: procedural casts

Casting is a big moment, and only magic jobs cast (§13). Every spell turn gets an effect generated
for that cast: recognizable as its spell, never identical twice, and bigger as the spell's level
rises.

### Cast sequence (FF3-style, about 1.0–1.6 s)

`SPELL_TURN` is 1.35 s at Normal pace. It shrinks when turns pile up, never below 0.85 s.
**Tapping the battle plays the rest of the cast 2.5× faster** (`rushCast`).

| Turn progress | What happens |
|---|---|
| 0–0.25 | The caster steps forward with the staff raised (cast pose). |
| 0.08–0.82 | A rune circle grows under the caster's feet, rotating, with a star polygon and glyph ticks. An aura in the element colour surrounds the caster with rising motes. The screen dims with a tinted vignette. |
| 0.36–0.96 | The generated effect plays on the target: the foe, one ally, or the whole party. |
| 0.70 | Impact: damage or heal numbers fan out (fix-gold-hud floats), a flash ring, and a scorch decal. |
| 0.5–0.96 | Subtle zoom toward the action on level 4+ spells. There is **never a screen shake**. |

### The generator (`src/jobs/vfx/gen.ts`, pure and deterministic)

`vfxPlan({ id, family, level, seed, target?, sub?, hue?, reduced? })` returns a `SpellPlan`: plain
JSON with no DOM access and no `Math.random`.

- **Identity** comes from the spell id plus the family. It picks the hue range and hue inside the
  element's family, the saturation and lightness, the shape for each layer (for example flame or
  petal tongues), the symmetry, the motion curve (out, inout, back, linear), the spin direction and
  the rune geometry. So Ember and Inferno are both fire but look different, and every Ember looks
  like Ember.
- **Per-cast variation** comes from the spell id, the cast seed and the level. It jitters counts
  (±15%), hue (±6°), spread, timing and the per-particle seeds. The seed is
  `hash(foe.seed, turn, hero)`, so a replayed fight looks the same.
- **Emitters** each have a shape, a motion, an origin, a count, a life window, four colours
  (light, mid, dark, accent), a size, a spread, a symmetry, branching (lightning forks), a spin and
  a seed.
  - Shapes: flame, column, shard, bolt, ring, spiral, petal, mote, feather, clock, bubble, rock,
    silhouette, shield, sparkle.
  - Motions: rise, fall, burst, implode, orbit, sweep, drift, strike, ground (gravity), stay.
  - Origins: target, ground, sky, allies.
- **Families**, each with its own recipe of layers unlocked by level:

| Family | Look | Scorch |
|---|---|---|
| fire | Flame tongues or petals, embers, ground ring, flame columns, a burst of petals, falling fire, a double ring | burn (embers) |
| ice | Imploding shards, frost sparkles, falling icicles, a crystal bloom (6–8-fold symmetry), ice pillars | frost |
| lightning | Forked bolts from the sky (forks grow with level), sparks, then a sweep of bolts across the field | crack |
| holy | A light column from above, sparkles, falling feathers, more columns, a petal burst; light shafts from L2 | glow ring |
| heal | On allies: rising motes, sparkles, a ring at the feet, feathers, a light pillar on each ally | — |
| dark | Imploding spirals and motes, a dark ring, orbiting spirals, dark petals, dark pillars | stain |
| time | A clock face with turning hands, ripple rings, orbiting motes, more clocks, time fracture shards | — |
| summon | A big procedural creature (serpent, bird, fox, bear, stag or giant, chosen from the spell name) rising behind the foe; its element family then strikes | from the element |
| wind | Orbiting gust spirals, sweeping leaves, rings, wide gusts | — |
| earth | Rocks thrown from the ground (gravity), dust, rising spikes, a shockwave, falling boulders, stone pillars | crack |
| poison | Rising and popping bubbles, drifting motes, a ground ring, a burst, orbiting fumes | stain |
| support | On allies: hex shields, sparkles, rising rings, orbiting motes, pillars (haste is gold, protect is blue) | — |

**Levels 1–8.** Higher levels change the effect like this:

- Counts grow ×1.5 per level above each layer's unlock level.
- Size and spread scale by `1 + 0.17 × (level − 1)`.
- New layers unlock at their minimum level.
- Light shafts appear from each family's shaft level.
- Scorch decals appear from L3.
- From L5, a **sweep** spreads the effect across the field (multi-target look).
- The zoom is `1 + 0.012 × (level − 3)` from L4, capped at **1.06**.
- Dim and screen coverage grow with level.

Gallery and test example, Ember: L1 is a small flame burst; L4 adds rings, columns and a petal
burst; L6+ adds falling fire, a sweep, shafts, a scorch and zoom.

**Spell ranks (Todd 2026-12-25: "lightning one, two, and three, each bigger and better").** Every
spell grows as its caster outlevels it: rank II at 10 hero levels past the level that taught it, rank
III at 25 (`data.ts` `spellRank`, `SPELL_RANK_AFTER`). The fight, the hero sheet and the level-up
toast ("Spell grew: Ember II") show the ranked name (`rankedName`). A rank changes the look and the
name only: damage already grows with the hero's level and is bounded by §15.

**Variety spells (same day: "more spells so that we don't see the same one over and over").** Every
magic job has two or three extra attack spells marked `alt` (Stone Spike, Miasma, Blizzard, Gleam,
Zephyr, three more summons, …). The AI never picks one. When it picks an attack spell, `battle.ts`
may cast a known `alt` spell that hits no harder in its place (never the one the hero cast last), and
the chosen spell still goes on cooldown. So a mage shows more spells in the same turns and fights are
no easier (`tests/battle-ai.test.ts` Cinder Drake).

**Set pieces.** Besides its particles each attack family has one big shape it is known by, and it
grows with the level: fire lobs a fireball that bursts (meteors fall from L6), ice raises 2–5
crystals that shatter as the blow lands, rock does the same with spikes, lightning bursts where the
bolt lands (the bolt glows from L3), holy opens a star of rays, dark swells an orb that bursts, wind
stands a whirlwind on the foe, poison lobs a glob. Pillars out of the ground taper and waver.
From L6 an attack spell lights the whole screen for a moment as it lands (`plan.flash`; never when
reduced, never round a miniature fight).

**Which level a cast is.** For job abilities:
`abilityLevel = clamp(2 × spellTier − 1 + 2 × (spellRank − 1) + promoted, 1, 8)`. So Fire-, Fira- and
Firaga-class spells start at L1, L3 and L5, and grow with their rank and the class change. Mages'
hero-level skills use their index (L1–L5), +1 once promoted.

**Family mapping** (`familyOf`):

- heal, healAll and raise → heal
- protect and haste → support
- slow → time
- summon → summon, with the element as a second family
- time-school magic → time, with a meteor second family
- otherwise the element: fire, ice, storm → lightning, holy, shadow → dark, earth
- explicit picks: Tempest and Mimic Roar → wind, Learned Lore → poison

`vfxForAbility` returns `null` for anything that is not a spell.

### Renderer (`src/jobs/vfx/render.ts`)

- **Pixel art.** Every mark is an integer `fillRect` on the 180×320 battle canvas (upscaled with
  pixelated CSS): dots, spans, Bresenham-style lines and ellipse spans.
- **Stateless frames.** Particle positions are closed-form functions of (seed, index, time), with
  no allocation per particle and no simulation state. Frames can be scrubbed (gallery) or sped up
  (tap).
- **Draw order.**
  - `drawUnder` runs before the sprites: dim, vignette, scorch, rune and aura.
  - `drawOver` runs after the sprites: light shafts, emitters and the impact flash.
  - `spellZoom` is a post-process crop with nearest-neighbour scaling.
  - The scorch decal lingers for about 1.6 s after the turn.
- **Phone budget.**
  - Particles per cast are capped at 220 (`VFX_CAP`).
  - Draw ops per frame are capped at 3000 (`OP_BUDGET`). The heaviest family at L8 (lightning)
    wants about 2650.

### Reduced effects

Settings has a **Spell effects: full / reduced** toggle (`localStorage`). It defaults to the OS
reduce-motion setting. Reduced mode means:

- particle cap 70 and op budget 1400;
- half the layers and half the dim;
- at most one light shaft;
- no zoom and no sweep;
- one rune ring with no star polygon.

### Spell gallery (dev)

Open it from Settings → **Spell gallery (dev)** in dev builds, or with `?vfx` in the URL.

- Pick any spell (every spell ability of every job, plus one demo per family).
- Choose L1–L8, or **Compare L1–L6** side by side.
- Recast with a new seed (or tap the canvas), with auto-recast on by default. Toggle reduced
  effects.
- A stats line shows layers, particles, ops, shafts, scorch, zoom and sweep.
- QA hook: `window.__vfx.{pick, level, grid, seed, freeze}`.

### Tests (`tests/vfx.test.ts`)

- **Determinism by seed:** the same input gives a deep-equal plan and identical JSON.
- **Identity:** the shape, motion and rune signature are the same across seeds, while the details
  differ. Different fire spells have different looks.
- **Level growth:** more layers and particles, shafts, scorch, sweep, coverage and dim; zoom ≤ 1.06;
  no shake field.
- **Reduced mode:** the cap holds, with no zoom or sweep.
- **Coverage:** every magic-job spell maps to a family, and weapon skills return `null`.
- **Battle:** only magic jobs' turns carry a plan.
- **Renderer** (with a recorder context): identical draw calls for identical input, integer
  coordinates, and the op budget is never exceeded at any moment of an L8 cast in any family.

## 15. Balance bounds (agreed with the big-world lead)

`src/jobs/balance.ts`, applied in `world.ts` `fight()`:

- **Damage dealt per fight** stays within 0.85×–1.25× of `partyDps(g) × elapsed`.
  - Each action's damage is capped at `1.25·dps·t + 0.3·dps − dealt`, with a minimum of 1 for a damaging hit. The 0.3 s slack lets the first discrete hits land.
  - When dealt falls below `0.85·dps·(t − maxInterval)`, the foe takes the difference as chip damage. This keeps support-heavy parties on pace, and the lag of one interval avoids top-ups between ordinary swings.
- **Drain:** protect and slow can reduce the party's HP drain to ×0.7 at most (`painScaleClamped`). Heals are not clamped.
- The lead re-runs `tools/progress.ts` after the merge and retunes within these bounds.
