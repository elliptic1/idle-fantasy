# 02 — Procedural Pixel-Art Equipment

**Signature feature:** every upgrade changes how your gear looks. A Lv 1 sword is a stubby bronze blade. By Lv 50 it has a gold winged guard and gems. By Lv 200 it glows with its element. All of it is generated from a seed, so we never hand-draw 500 icons per item.

Prototype: `sprite-forge.html` (open in any browser). Headless check and preview renderer: `node sprite-forge-check.mjs [seeds] [out.png]`. Preview: `sprite-forge-preview.png`, with rows sword, dagger, axe, spear, staff, shield, helmet, armor, ring and columns Lv 1, 5, 10, 25, 50, 100, 200, 500.

## Approach

1. **Inputs → two RNG streams.** `generate(seed, type, level)` hashes strings (FNV-1a) into mulberry32 RNGs:
   - **Line RNG** `seed|type|line`: the item's lifelong identity. It picks the element affinity, the accent cloth color and the signature gem, which stay the same from Lv 1 to Lv 500.
   - **Look RNG** `seed|type|look|⌊level/5⌋`: the current shape. It rerolls every 5 levels.
2. **Modular parts on a 24×24 grid.** Each type has a builder that combines parameterized parts:
   - **Sword/dagger:** a blade shape (straight, taper, leaf, broad, saber, flamberge), plus fuller and serration flags, a guard (bar, upswept, drooped, knobbed, winged), a wrapped grip and a pommel (knob, ball, spiked, jeweled).
   - **Axe:** a flared bit with an exponent and edge curvature, a socket, a poll, back-spike or second bit, a top spike, a grip wrap and a butt cap.
   - **Spear, staff, shield, helmet, armor, ring** follow the same pattern. Staff heads are knob, rod, orb-in-claw, crystal or ring. Shields come as round, heater, kite or tower, with heraldic emblems. Helmets come as cap, nasal, barbute or visor, with plume, horns, wings or crown.
3. **Diagonal weapon space.** Long weapons are drawn in (s, v) coordinates: along and across the bottom-left→top-right axis. A blade is just "|v| ≤ width(s)", so profiles and tips are 1-line functions. Mirroring v gives exact pixel symmetry. Upright items are mirrored around x = 11.
4. **Finishing pass:** shared by every item type.
   - Center the bounding box.
   - **Auto-shade** each part with light from the upper-left: the lit edge gets the highlight, the far edge the darkest shade, the interior the mid tone. Builders can override tones for fullers, grip wraps, gems and gradients.
   - Draw a 4-neighbour dark **outline**.
   - At high tiers, add a translucent **glow ring**, a dithered second ring and sparkles.
5. **Palettes:** 4 tones per material.
   - Metals: bronze, iron, steel, silver, gold, azurite (our mythril-blue), crimson, obsidian, crystal.
   - Organics: wood, leather, flint, bone, feather, cloth ×4.
   - Gems: ×6.
   - Elements: fire, ice, storm, shadow, holy, venom.
   - Plus one shared outline color. That's 8-bit-era-like: about 4–5 colors per part, under ~16 per sprite.
6. **Names** come from the same RNG: `{Quality} {Material} {Noun}` up to tier 3 ("Tempered Iron Blade"), then compounds ("Gilded Wyrmfang", "Runed Starneedle"), then elemental ("Blazing Ashneedle"), then epithets at Lv 500 ("Staredge of the Last Dawn"). Shape-aware nouns: a saber blade is named "Saber", a double-bit axe "Battleaxe", a round shield "Buckler". Every word list is our own.

## Level → look rule

| Rule | Value |
|---|---|
| New look | every **5 levels** (`look = ⌊level/5⌋`); Lv 51–54 share a look |
| New tier | Lv **1, 5, 10, 25, 50, 100, 200, 500** (8 tiers) |
| Size | continuous `f = ln(level)/ln(500)` drives blade length, axe bit size, shield and orb radius |

| Tier | Level | Unlocks |
|---|---|---|
| 0 | 1 | bronze/flint/wood/leather, plain bar guard, no gems |
| 1 | 5 | iron, leather grip wrap, nasal helms, chainmail |
| 2 | 10 | steel, fullers, shaped guards, metal shields, plumes, orb staves |
| 3 | 25 | silver, broad/saber blades, painted shields + emblems, horns, plate |
| 4 | 50 | **gold fittings + gems** in guard, pommel, boss and band; winged guards; double axes |
| 5 | 100 | azurite/crimson, flamberge, studs, spiked pauldrons, metal glints |
| 6 | 200 | **element** palette + glow ring + sparkles; the element is the line's affinity |
| 7 | 500 | crystal/mythic: double dithered glow, star sparkles, rune-lit fuller, epithet names |

To tune pacing, change `LOOK_EVERY` and `LEVEL_TIERS`. Nothing else depends on them. If the game goes past Lv 500, add tiers (e.g. "ascended" palettes, animated glow) instead of stretching existing ones.

## Porting to the game engine

- **Persist only `(seed, type, level)`.** The sprite is a pure function of these. The generator is around 600 lines of dependency-free JS and only uses integer and float math plus string hashing. Port it 1:1 to Kotlin/Swift/C#/GDScript. Determinism risk: `Math.round` on .5 and `Math.hypot`. Port with identical semantics and lock it down with golden tests: hash the pixels of e.g. 3 seeds × 9 types × 8 levels from the JS reference and assert them in the engine's test suite.
- **Cache as textures.** Generate on equip/level-up (well under 1 ms per sprite) into an RGBA 24×24 buffer. Upload with nearest-neighbour filtering at an integer scale (×3–×5). Keep an LRU of recently shown looks. An idle game shows few items at once, so this is trivial.
- **Use the `kind` buffer** (body/outline/glow) to animate glow, e.g. pulse its alpha or palette-cycle the element tones, without regenerating.
- **Server-side option:** the same JS runs in Node, so the backend can render share images or store-page icons without an engine.
- **Seed policy:** per-character seed + item type, so every player's sword line is unique, but the same for them on every device. Rerolls ("reforge" as a gem-sink monetization hook) just change the seed.

## Known weaknesses

- **Diagonal granularity.** Blade width jumps in coarse steps (1.4, 2.1, 3.5 px), so mid-tier swords can look alike. Lv 25 and Lv 50 sometimes differ mostly in color and guard. More blade profiles, or a 32×32 tier for endgame, would help.
- **Same-hue merging.** When fitting and body share a hue (gold crown on a holy-gold helmet, bronze on wood), parts blur together. Fixed for tier 0 by using flint and iron. A general contrast check (reject a fitting palette too close to the body palette) is the real fix.
- **Rule-bound variety.** Within a tier, looks vary by recombination, not new silhouettes. After about 50 rerolls a player will spot the parts. Adding 2–3 part variants per tier per type is the cheapest content win and fits the existing design.
- **Glow alpha isn't strictly 8-bit-era.** It's a stylistic exception. Swap in dithered solid pixels if we want purity.
- **Armor and rings** are the least distinctive types: the silhouette barely changes, only materials and trim. They need a few more silhouettes (robes, ringmail, signets).
- **Names** can collide ("Moonward" twice). Add a per-line suffix memory if uniqueness matters.
- **Art-direction ceiling:** a good pixel artist will still beat this on any single icon. The real value is coverage, not peak quality. Plan for hand-authored overrides for bosses and legendary drops, keyed by seed.
