# 05 — Idle-first loop, 16-bit presentation, experience and gold

Added 2026-12-06 after Todd's follow-up (t169u), and revised the same day (t170u) for how XP and gold are spent. This supersedes earlier "auto-spend all upgrades" guidance in this file and the shop-only coin loop in `01-core-loop-economy.md` where they conflict. Original assets only; no franchise names, monsters, spells, music, or art.

## 1. Presentation

- **Look:** 16-bit (SNES-era) pixel art: richer palettes and shading than 8-bit, still crisp nearest-neighbour pixels. Overworld, party, monsters, and UI should feel like a 16-bit JRPG, not a 1-bit or Game Boy sketch.
- **Sound:** original 16-bit / SNES-style chiptune soundtrack and SFX (WebAudio synthesis is fine). Title, overworld, battle, and a short town/rest sting. Mute in settings. No ripped, commercial, or licensed tracks; no paid libraries or signups.
- **Title screen:** a cool intro still (logo, party on the curved world) before gameplay.
- **Story intro:** a short original prologue, under 60 seconds, skippable with a tap. Remember skip/completion so it does not replay every launch. Offer a replay in settings.

## 2. Idle first (with satisfying spend taps)

The fantasy is still "open it and watch." The party must automatically roam, explore, fight, and loot with **zero required input**. Steering may remain a gentle nudge; if the player does nothing, the party keeps roaming.

Auto-equip of **found loot** can stay (a better dropped sword can go on a hero without a tap).

What the player **does** tap — and these taps should feel good, not like a chore list:

- **Experience** accrues automatically into a pool (including capped offline earnings). The player taps to **spend XP to level up team members**: hero levels, stats, skills, and spells.
- **Gold / money** comes from fights and loot. The player taps to **spend gold to upgrade items**: weapons, armor, and accessories (procedural gear art still changes as an item is upgraded).
- Offer simple convenience actions such as **Level all** (spend XP across the party in a sensible order) and **Upgrade best** (spend gold on the best available item upgrade). The player can still level or upgrade one thing at a time.

> **Superseded for XP (Todd, 2026-12-27):** there is no XP pool to spend. A fight's XP is divided among the heroes still standing, all other XP among all four, and heroes level up by themselves. No Level all. Gold is unchanged.

Do **not** auto-spend XP or gold, and do not auto-level heroes or auto-upgrade items in the shop. Unspent pools just grow until the player spends them (subject to the offline cap on how fast they accrue).

Optional light control besides spending: pick a destination or target on the planet map, maybe choose a spell or override auto-equip. If the player goes away, roaming, fighting, and loot/XP/gold accrual keep running (subject to the offline cap below); levels and item upgrades wait for a tap.

## 3. Depth (original "classic JRPG" content)

- Many distinct monster types.
- Items, magic/spells, weapons and armor with visible upgrade tiers (procedural gear art stays the signature hook).
- Mysterious regions on a planet map to unlock and explore. New regions gate power, not just paint.

## 4. Currency (t170u)

- **Experience** is the pool for **heroes**. It is the main number you watch go up while idle. Spend it to level up party members (levels, stats, skills, spells).
- **Gold** is the pool for **items**. Earn it from fights and loot; spend it to upgrade weapons, armor, and accessories.
- Show both on the HUD. Do not make the player tap every tiny increment — the Level all / Upgrade best shortcuts exist so a returning player can cash in a large pool in one or two taps, then go back to watching.

## 5. Offline progress

Rewards accrue while the app or tab is closed, then show a **While you were away** summary: XP added to the pool, gold added to the pool, notable loot, regions reached. Do **not** auto-apply hero levels or item upgrades while away; the pools are waiting to be spent.

To stop a 10–15 day absence from finishing the game:

- Full idle rate for about the first **8 hours**.
- Then **diminishing returns** (taper the rate).
- **Hard cap** around **24–48 hours** of equivalent progress (pick one number, document it, and stick to it).
- Progress is also **gated by content and zone unlocks**: you cannot skip into endgame regions or top-tier gear just by waiting. Chests, region flags, and story beats that require being present (or being in an already-unlocked region) stay gated.
- Clock-rollback should not grant extra rewards (keep the existing high-water timestamp idea).

## 6. Shipping order

Keep https://elliptic1.github.io/idle-fantasy/play/ working (GitHub Pages serves `/docs` from `main`; the game build lives in `docs/play/`). Ship a playable iteration there first, then retake store screenshots and only then finalize the signed Play AAB and listing copy so the store matches this loop: idle roam/fight/loot, XP to level heroes, gold to upgrade items.

## 7. As built in v1.0 (numbers live in `src/economy.ts`, tuned with `tools/sim.ts`)

**Loop.** On open: title screen, then the prologue on first launch only (skippable; Settings → Replay the prologue), then the party is already roaming. Autopilot steers toward chests and foes and back to the road. A drag or ←/→ overrides it for 2.5 s.

**Pools (t170u).** Battles add **XP** (primary, big green number on the HUD with a per-minute rate) and **gold**. Nothing is auto-spent.
- *Heroes* screen: tap a hero to buy one level (`8·L^1.5·1.14^L` XP), or **Level all** (always buys the cheapest level next). Levels raise ATK and teach five original spells/skills per job at fixed levels. Spells cast automatically every 4th action.
- *Gear* screen: tap to upgrade a slot with gold (`base·L^1.25·1.15^L·1.6^(tier-1)`), or **Upgrade best** (greedy best power-per-gold). Weapon = attack, armor = speed, trinket = XP/gold find. sprite-forge art changes every 5 levels and on tier jumps; the Gear screen never previews future looks (1.1: they are a surprise, announced by a 'Reforged!' notice when reached).
- Loot from chests and rare monster drops auto-equips if it is a higher tier; otherwise it is salvaged for gold.

**Regions.** Ten regions around the planet (Sunpetal Downs → The Veilward Rim), each with its own palette, flora, monster roster (16 original archetypes × hue × size) and a guardian.
- After 24 kills in the frontier region, its guardian (size 3, 14× HP) appears. Beat it within 40 s to relight the Waystone and unlock the next region. If time runs out it retreats, and 6 more kills bring it back.
- Hero level cap is `12 + 10·unlocked`, gear level cap is `15 + 12·unlocked`, and loot tier is capped by region.
- Map screen: travel to any unlocked region.

**Pacing (sim, greedy spender).** Region 2 in about 4 min, R5 in about 30 min, R7 in about 2.6 h, R8 in about 8 h, R9 in about 26 h of active-equivalent play. At the end XP is about 6.4K/s; nothing approaches billions.

**Offline.** Rewards use the expected kill rate in the current region. Equivalent time:
- the first 8 h count in full;
- 8–24 h count at 60%;
- 24–48 h count at 30%;
- nothing counts after 48 h.

This gives a **hard cap of 24.8 equivalent hours**. The taper is computed over the whole absence, so peeking doesn't reset it. Offline kills fill the gate counter but never fight the guardian, so no region unlocks while away. "While you were away" shows the XP and gold added to the pools (applied on Collect), foes, the region and any loot. The high-water timestamp blocks clock rollback.

**Audio.** `src/audio.ts` is an original WebAudio chiptune engine with pulse/triangle/noise voices, echo and generated reverb. Tracks: title, overworld, battle (guardians), camp (away card), prologue. Plus about 13 SFX. Sound and music toggles are in Settings.

## 8. Optional Google Play purchases

The catalog lives in `src/iap/catalog.ts`. Packs and the time skip are consumable. The Starter Bundle is a one-time purchase. Android displays localized prices supplied by Play. Development placeholders reflect the approved USD prices. The production web Shop displays the catalog with purchases unavailable.

### 8.1 Progress-scaled packs (Todd, 2026-12-07; replaces the hours-of-rate grants)

A purchase sells time skipped. Each pack grants gold and XP sized to what the party needs now, so
a pack feels the same early and late. The product ids are unchanged; only what they grant changed
(`src/iap/packs.ts`, `tests/iap-packs.test.ts`).

- **Need:** the larger, in days of income, of (a) the gold and XP to bring party power up to the
  current main quest's threat (its next place, or its boss +0.3), found greedily (cheapest power per
  day of income first), and (b) one level for every hero plus one upgrade for every gear row.
- **Unit:** the need, but at least a real day's income (a day away, tapered and capped like real
  time away, plus a 30-minute session) and at most 2.5 days of it, so the sizes stay honest.
- **Split:** toward the bottleneck (the gold share of the need, held to 30-70%); gold-named packs
  lean +20% gold, XP-named packs +20% XP, and always at least 65/35 their way.
- **Caps:** never more of either than the party could spend before its caps (hero level cap, job
  level cap, Armory tier cap, gear upgrade cap). What one side cannot use moves to the other. A
  fully capped party is offered nothing and the button is disabled.

| Product (id unchanged) | Approved USD | Pack | Day 0 | Day 7 (seed 7) |
|---|---:|---|---:|---:|
| Gold Sack / XP Scroll | $0.99 | ½ day | ~7K gold + 3.5K XP | ~48M gold + 33M XP |
| Gold Chest / XP Tome | $2.99 | 1 day, +10% | ~15K + 7.8K | ~104M + 72M |
| Hero Pack (`timeskip.4h`) | $2.99 | 1 day, +10%, weighted to the bottleneck, plus one item a tier under the cap | | |
| Gold Vault / XP Grimoire | $4.99 | 3 days, +20% | ~50K + 26K | ~342M + 236M |
| Starter Bundle (one time) | $4.99 | 7 days, +25%, plus one item | ~120K + 62K | ~832M + 574M |

(Day 0 and day 7 figures are for the bottleneck-weighted mix; the named packs lean ±20%.) By day 21
hero and job levels are capped, so packs are all gold. Prices are unchanged; Play titles for
`timeskip.4h` ("4-Hour Time Skip") should be renamed "Hero Pack" in the Console by Todd.

**Frozen offers:** the amounts are computed once when the Shop opens and shown on each row ("+1.2M
gold, +900K XP"). Starting a purchase stores that offer in the save (`iap.quotes[id]`), and when Play
confirms, exactly that offer is applied, however the party has changed. The purchase token makes it
idempotent (`iap.granted`). A purchase that arrives with no stored offer (a restore on another
device) gets a fresh quote once. The best-value row ("Best value for your next quest") is the Hero
Pack when one round covers the need, otherwise the three-day pack on the bottleneck side. Packs no
longer walk the party: bosses and the story walls still need the player.

**Later:** a one-time "Swift Boots" item (faster walking for one leg) has no existing id that fits;
it needs a new product in the Console first.

Pending purchases are displayed without awarding resources. Once Play reports completion, the game saves the grant and token together before consumption or acknowledgement. Startup, reconnect and resume recheck Play ownership. An already acknowledged Starter Bundle appears owned after reinstall. This local-only design does not restore spent currency or a deleted save. Play Console setup and license testing are separate from this implementation.
