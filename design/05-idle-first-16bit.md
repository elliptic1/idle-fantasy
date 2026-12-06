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
