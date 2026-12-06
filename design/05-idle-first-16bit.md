# 05 — Idle-first loop, 16-bit presentation, experience currency

Added 2026-12-06 after Todd's follow-up (t169u). This supersedes earlier shop-chore and "coins as the main number" guidance in `01-core-loop-economy.md` where they conflict. Original assets only; no franchise names, monsters, spells, music, or art.

## 1. Presentation

- **Look:** 16-bit (SNES-era) pixel art: richer palettes and shading than 8-bit, still crisp nearest-neighbour pixels. Overworld, party, monsters, and UI should feel like a 16-bit JRPG, not a 1-bit or Game Boy sketch.
- **Sound:** original 16-bit / SNES-style chiptune soundtrack and SFX (WebAudio synthesis is fine). Title, overworld, battle, and a short town/rest sting. Mute in settings. No ripped, commercial, or licensed tracks; no paid libraries or signups.
- **Title screen:** a cool intro still (logo, party on the curved world) before gameplay.
- **Story intro:** a short original prologue, under 60 seconds, skippable with a tap. Remember skip/completion so it does not replay every launch. Offer a replay in settings.

## 2. Idle first

The fantasy is "open it and watch." The party must automatically roam, explore, fight, loot, and progress with **zero required input**.

- Auto-equip better gear when it drops or is forged.
- Auto-learn and auto-upgrade spells/skills when the player has the experience and the unlocks.
- Auto-spend experience (and secondary gold if needed) on the next sensible upgrades. No tap-to-upgrade chores.
- Optional light control only: pick a destination or target on the planet map, maybe choose a spell or inspect/override gear. Steering may remain as a gentle nudge, but the party keeps roaming if the player does nothing.
- If the player goes away, the same systems keep running (subject to the offline cap below).

## 3. Depth (original "classic JRPG" content)

- Many distinct monster types.
- Items, magic/spells, weapons and armor with visible upgrade tiers (procedural gear art stays the signature hook).
- Mysterious regions on a planet map to unlock and explore. New regions gate power, not just paint.

## 4. Currency

- **Primary idle currency: experience.** The big number the player watches should be XP (and party/hero levels), not a coin counter that demands shopping.
- Gold/loot is secondary: used for optional purchases, cosmetics later, or flavour. Do not make gold the thing you must tap-spend to stay current.

## 5. Offline progress

Rewards accrue while the app or tab is closed, then show a **While you were away** summary (XP, loot, notable drops, regions reached, levels gained).

To stop a 10–15 day absence from finishing the game:

- Full idle rate for about the first **8 hours**.
- Then **diminishing returns** (taper the rate).
- **Hard cap** around **24–48 hours** of equivalent progress (pick one number, document it, and stick to it).
- Progress is also **gated by content and zone unlocks**: you cannot skip into endgame regions or top-tier gear just by waiting. Chests, region flags, and story beats that require being present (or being in an already-unlocked region) stay gated.
- Clock-rollback should not grant extra rewards (keep the existing high-water timestamp idea).

## 6. Shipping order

Keep https://elliptic1.github.io/idle-fantasy/play/ working (GitHub Pages serves `/docs` from `main`; the game build lives in `docs/play/`). Ship a playable iteration there first, then retake store screenshots and only then finalize the signed Play AAB and listing copy so the store matches the idle-first, XP-first game.
