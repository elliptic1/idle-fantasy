# Idle Fantasy monster improvement wishlist

**How to use this list.** Pick an item by its stable W-ID, tick its box when it ships, and append the commit SHA to that line. Effort tags are relative. Use **S** for a local art or timing edit, **M** for a new pose set, move or integration, and **L** for a new sprite or shared system. **TOP10** marks the ten items ranked below.

**Audit scope.** 73 roster entries and 448 checklist items at `21e64c2c4ae601ee92f309b80800b57387c9fec2`, the local `big-world` HEAD and the same commit as local `fix-gold-hud`. It includes the Purple Gems work (`9edbcee`, `8acf744`, `144d09e`). The count covers 16 land families, 14 terrain species, 8 water encounters, 16 named lair guardians, 16 Captain variants and 3 procedural dungeon boss entries. Biome tints, generated names, sizes and individual spawn rolls are variants of those entries.

| Monster | Current state | Top wish |
| --- | --- | --- |
| Sea guardians | Six guardian names share two parity-selected sprites | Bind each sea guardian name to matching art and moves. |
| The Hollow Heart | Final boss is a palette guardian in a five-floor forge | Build a dedicated forge-heart silhouette for the finale. |
| All monsters | Idle art driven by shared transforms and effects | Add attack, hit and defeat poses synced to the battle queue. |
| Yeti | Blue Wolf with a canine muzzle on snowy terrain | Replace the blue Wolf with an upright snowy Yeti. |
| Giant Frog | The rendered frog is a round Slime with tiny feet | Replace the Slime recolor with a readable frog silhouette. |
| The Fallen King / Queen | A king or queen can look like a Boar, Scorpion or another guardian | Give both ruler titles a crowned spectral body. |
| Slime | Glossy little blob with two tiny eyes and feet | Add a four-pose squash-and-snap Bite. |
| Bat (including Sunny Bat) | Wide wing silhouette and pinpoint eyes, including Sunny Bat | Add five dive poses to complement the existing flap. |
| Thornhide Boar | Big silver plate and small face on a purple Boar | Turn Crushing Blow into a telegraphed Thorn Charge. |
| Storm Ray | Blue Bat with pointed ears, no ray tail | Replace the Bat silhouette with a banked ray and whip tail. |

## Top 10

1. **Sea guardians** · W-437 · Bind each sea guardian name to matching art and moves.
2. **The Hollow Heart** · W-432 · Build a dedicated forge-heart silhouette for the finale.
3. **All monsters** · W-438 · Add attack, hit and defeat poses synced to the battle queue.
4. **Yeti** · W-115 · Replace the blue Wolf with an upright snowy Yeti.
5. **Giant Frog** · W-133 · Replace the Slime recolor with a readable frog silhouette.
6. **The Fallen King / Queen** · W-426 · Give both ruler titles a crowned spectral body.
7. **Slime** · W-003 · Add a four-pose squash-and-snap Bite.
8. **Bat (including Sunny Bat)** · W-032 · Add five dive poses to complement the existing flap.
9. **Thornhide Boar** · W-231 · Turn Crushing Blow into a telegraphed Thorn Charge.
10. **Storm Ray** · W-211 · Replace the Bat silhouette with a banked ray and whip tail.

## Art sheets

- [Contact sheet at in-game battle scale](monster-wishlist/contact-sheet.png) · 1 logical unit per game unit at 2 backing pixels per logical pixel, matching the Android battle canvas.
- [Contact sheet at 2×](monster-wishlist/contact-sheet-2x.png) · nearest-neighbor enlargement of the in-game sheet.
- [Idle frame sheet](monster-wishlist/frames.png) · all eight battle idle slots for one representative look per Forge entry, both sea-lair forms, and eight time samples per hand-drawn sprite. All eight Forge slots use the live renderer, with repeated poses where the geometry repeats.

The sheets call the live Canvas 2D monster renderers in headless Chromium, with an isolated background and a stable seed (6) at rest. They show all 48 regional hue assignments, both wild size classes where available, each Captain in one legal tint (its other tints match the Greats above it), and all 10 palette lookups for each dungeon boss recipe. The dungeon-boss cells are palette fixtures. In seed 42 the Starforge uses P9, and the Fallen Queen Fiora of Ruins of Gullwall (pl:29) uses P3. A fixture shows what the lookup renders for that palette, including when a particular world seed never places a qualifying dungeon there. Regular sea and fauna cells use their listed base hues as representative samples. All specials also include the waterline drawn by the game. The render bypasses temporary approach scaling, hit transforms, HUD and scenery.

## Current behavior and coverage

### Levels and biome palettes

There are no species-specific level bands. Biome controls the roster and hue, and encounter location and party power control the level. Each entry cites one or more of these level rules. **D** is the local danger score, **P** is party power, and **E** is dungeon entrance threat.

| Rule | Source and range |
| --- | --- |
| Wild | Internal level `max(0, D, P − 1.5)` from the party’s current position. Terrain danger starts at 0, has a nominal far-end value of 9.5, and adds local noise and Dread. **Lv 1–65** is the nominal world progression, with local spikes and the power floor able to push it higher. The display range is **Lv 1–70**. |
| Lair | Internal level `max(region danger, wild level) + 1` at engagement. Formula minimum 1 (**Lv 3**). A nominal far-end wild 9.5 gives 10.5 (**Lv 67**). Display range **Lv 3–70**, subject to the site and party. |
| Dungeon | Begin at `max(0, E, P − 1.5)` and multiply threat by **1.05 per zero-based floor** using the effective threat curve. Formula starts at **Lv 1** and uses the same **Lv 70** display cap. Normal fights use their current floor. Captains occupy the middle floor (index 1 or 2 in a 3–5-floor dungeon). Full bosses use the last floor (index 1–4), or index 2 for a three-floor haunted keep. |
| Starforge | Fixed entrance threat **8.9**, floor index **4**, then the same floor multiplier and party power floor. Minimum internal level ≈**9.06** (**Lv 60** displayed), rising up to the **Lv 70** display cap as party power increases. |

Wild land leaders roll the blended palette at the spawn point. Wild packs range from 1 to 6, and standard Greats are an 18% roll when the encounter has room for a Great leader. At least six prior kills are required before wild packs can appear. About 55% of recruited pack members are leader kin. The rest draw from the local land palette or the six ordinary water templates. Terrain species can lead and have kin, and the two hand-drawn sea specials are solitary. Regular dungeon enemies draw from the containing region’s palette even in wrecks. The region palette wins over the floor theme. Lair escort thresholds are internal level 3 (one) and 6 (two), with no sea escorts. Wild temperament, chase speed and ambush chance derive from the lead archetype. The offline fine simulation rolls archetype-index temperament and size for abstract combat. The coarse simulation uses threat and generic encounters. Neither creates another rendered species or named foe.

| Palette | Climate and source region | Land adjectives | Dungeon boss look by palette |
| --- | --- | --- | --- |
| P0 | Plains · Sunpetal Downs | Meadow, Dew, Clover, Sunny | Boar [14] · hue 290° (Thornhide Boar) |
| P1 | Forest · Briarwood | Moss, Bramble, Thorn, Bark | Treant [10] · hue 275° (Elder Barkwalker) |
| P2 | Desert · Amber Dunes | Dune, Amber, Scorch, Sandy | Scorpion [13] · hue 220° (Dunestinger Matriarch) |
| P3 | Swamp · Moonfen | Fen, Murk, Lantern, Bog | Moth [12] · hue 10° (Gloom Moth Queen) |
| P4 | Tundra · Rimecrest | Rime, Frost, Snow, Glacier | Golem [9] · hue 20° (Frostbound Colossus) |
| P5 | Lava · Ember Ruins | Ember, Ash, Cinder, Slag | Drake [15] · hue 195° (Cinderwing Drake) |
| P6 | Coast · Glasscoral Shoals | Coral, Tide, Brine, Pearl | Crab [7] · hue 350° (Tidecrown Crab) |
| P7 | Hills · Skyspire Steppe | Gale, Spire, Dusk, Cloud | Boar [14] · hue 90° (Skyhorn Charger) |
| P8 | Mountains · Starfall Crater | Prism, Star, Comet, Glint | Crystal [11] · hue 130° (Prism Heart) |
| P9 | Veil · The Veilward Rim | Veil, Hollow, Gloam, Aurora | Drake [15] · hue 50° (Veil Warden) |

### Animation, attacks and visual effects

- **Forge** means `src/art.ts` → `monster()` → `buildMonster()` → `MONSTERS[archetype]`. Its four base phase slots are sampled as eight tweened slots at battle raster resolution (2× backing pixels). Bat, Moth and Drake use 9 base slots/s before tweening (18 sampled slots/s). All others use 5 (10 sampled slots/s). Body geometry may repeat between slots. Forge scale multipliers are 1.0×, 1.4× and 2.0× for size classes 1, 2 and 3. The cache rounds hues to 10° increments and uses the seed’s low four bits for features such as eye color, horn shape and details.
- **Hand-drawn sea** means `src/bigworld/sprites.ts` → `seaMonster()`. Its scale multipliers are 1.0×, 1.3× and 1.7×. Its idle is time-driven, with no fixed total frame count. The waterline foam alternates in two states.
- **All entries** have **attack frames none, hit frames none, death frames none** as dedicated sprites. The idle keeps playing through attacks, recoil and knockout. The action queue still supplies meaningful motion: foe lunges, 0.3 s recoil with a 0.4 s starting cooldown, body impact sparks, spell bursts, numbers, and a 0.6 s KO hop/squash/fade with dust and rising motes. The renderer supports a white flash, but live battle draws with `flash=false`. With reduced motion, recoil is disabled and the lunge is damped.
- **Normal and Captain** moves are one single-target hit per enemy turn. The name and style change presentation. Move damage follows the shared foe formula. Venom, Spores and Hex have no standalone status riders in this path. The family weakness and Blue Mage copy element apply through the encounter’s lead family, keyed by the base archetype or special ID rather than the display name.
- **Boss kit** means **Fury** (2–3 hits), **Sweep** (one queued hit per standing, grounded hero), a no-damage **Gathering power** warning, then **Crushing Blow** (one strong hit). Below 50% HP, the boss enrages (toast, shorter three-turn cycle instead of four, 1.2× regular damage). Crushing Blow has its own 1.85× multiplier. Ward/Cover AI sees the warning, Sweep bypasses Cover, and full boss fights have a 10-round limit. All of these use the shared flurry reach and slash hit marks. Lair entrants get an awakening toast, and full bosses get battle music and a 1.5 s victory beat.
- **Water guardians** select the display name with `(h >>> 16) % 6` but choose art by the region ID’s parity (even ship, odd kraken). Both set underlying archetype **6 Serpent**, and their defensive family resolves to the actual `ghost` or `kraken` art key. Seed 42 generates both parities for all six names. For example, Tidecrown Crab is a ship in region 44 and a kraken in region 81. The land Tidecrown Crab has its own mapping and art.
- **IDs** in headings and sheets identify wishlist entries. The actual runtime keys are archetype indices / names, the `kraken` and `ghost` special keys, the generated `lair:<regionId>` / dungeon place IDs, and `pl:900` for the Starforge. There is no separate registry of combat IDs for fauna, recolors or Captains.

### Work in flight

The battle arena clear-out and forest backdrop work were outside this audit. The advertised arena snapshot (`8385c22`) changes arena presentation and has no new monster definitions. No branch-only monster was confirmed from the reviewed refs. The lead has already queued the **Shadow Wolf** redesign. This base contains Wolf and its regional names. The current dog-like silhouette is documented below so its follow-ups can be evaluated after that work lands.

## Wishlist by monster

### Land archetypes and biome tints

#### Slime · `land-00`

**Current state.** Glossy little blob with two tiny eyes and feet.

- **Spawn and level.** P0 Sunpetal Downs (110°), P2 Amber Dunes (30°), P3 Moonfen (160°), P6 Glasscoral Shoals (185°). Wild and Dungeon rules. Uses the palette’s adjective list for the wild display name (including the Great prefix). Dungeon naming uses the same adjectives with the same roll as the roster index, so those choices can be correlated. Guardian escorts use the bare family name.
- **Sprite and frames.** Forge [0], size 1 / 2 (1.0× / 1.4×). Idle 8 battle slots at 10 slots/s (4 base). Attack none, hit none, death none as dedicated frames.
- **Boss no.** Bite (style 0, lunge + tooth marks). Family weakness fire/storm. Copy element earth when this is the encounter lead.

**Size/presence**

- [ ] `W-001` **M** · Prototype 1.0× → 1.15× for singles so the nucleus reads before the first hero strikes.

**Detail/art**

- [ ] `W-002` **S** · Separate the translucent rim and yellow-green nucleus by one value step across all four tints.

**Animations**

- [ ] `W-003` **M** **TOP10** · Give Bite a 4-pose squash, coil, snap and resettle sequence. Stretch the body to 1.25× height on the snap.

**Attacks**

- [ ] `W-004` **M** · Add a Great-only Gel Lob on every second turn, keeping Bite as the first move.

**Attack VFX / fun-to-watch**

- [ ] `W-005` **S** · Drop three 1–2 px gel beads from the impact point in a 180 ms arc.

**Cuteness check**

- [ ] `W-006` **S** · High mascot risk. Have the defeated blob split into two rolling beads without a hurt face.

#### Beetle · `land-01`

**Current state.** Dome and tall horn read clearly on Greats.

- **Spawn and level.** P1 Briarwood (140°), P5 Ember Ruins (35°). Wild and Dungeon rules. Uses the palette’s adjective list for the wild display name (including the Great prefix). Dungeon naming uses the same adjectives with the same roll as the roster index, so those choices can be correlated. Guardian escorts use the bare family name.
- **Sprite and frames.** Forge [1], size 1 / 2 (1.0× / 1.4×). Idle 8 battle slots at 10 slots/s (4 base). Attack none, hit none, death none as dedicated frames.
- **Boss no.** Ram (style 1, charge + expanding dust). Family weakness fire. Copy element earth when this is the encounter lead.

**Size/presence**

- [ ] `W-007` **S** · Extend the small beetle horn 2 logical px vertically so it reads above the shell.

**Detail/art**

- [ ] `W-008` **S** · Add a two-tone seam and two rivet-sized highlights along the wing cases.

**Animations**

- [ ] `W-009` **M** · Make a 4-pose Ram with lowered horn and a 2-frame legs-splayed hit reaction.

**Attacks**

- [ ] `W-010` **M** · Give Greats a one-turn shell brace before a 1.25× Ram. Indicate the brace above the HP bar.

**Attack VFX / fun-to-watch**

- [ ] `W-011` **S** · Add three short grit streaks from the horn tip on contact.

**Cuteness check**

- [ ] `W-012` **S** · Low pet risk. Keep eye glints to single pixels and use an empty shell for the defeat beat.

#### Wisp · `land-02`

**Current state.** Bright floating face with a narrow flame tail.

- **Spawn and level.** P3 Moonfen (190°), P5 Ember Ruins (15°), P7 Skyspire Steppe (300°), P8 Starfall Crater (290°). Wild and Dungeon rules. Uses the palette’s adjective list for the wild display name (including the Great prefix). Dungeon naming uses the same adjectives with the same roll as the roster index, so those choices can be correlated. Guardian escorts use the bare family name.
- **Sprite and frames.** Forge [2], size 1 / 2 (1.0× / 1.4×). Idle 8 battle slots at 10 slots/s (4 base). Attack none, hit none, death none as dedicated frames.
- **Boss no.** Gust (style 3, cast lift + vertical bolt and starburst). Family weakness holy. Copy element storm when this is the encounter lead.

**Size/presence**

- [ ] `W-013` **S** · Lengthen the trailing flame 3 logical px so the float reads consistently in a pack.

**Detail/art**

- [ ] `W-014` **S** · Split the solid face highlight into a pale core plus a darker ring around the eyes.

**Animations**

- [ ] `W-015` **M** · Add 3 casting poses with the tail winding around the core and 3 extinguishing poses.

**Attacks**

- [ ] `W-016` **M** · Add Lantern Flicker, a weaker two-target Gust for Great Wisps with a split flame preview.

**Attack VFX / fun-to-watch**

- [ ] `W-017` **S** · Start the bolt as a dim 5 px ring and pull it inward before the existing impact cross.

**Cuteness check**

- [ ] `W-018` **S** · Moderate mascot risk. Snuff the core in two sparks and leave an empty motelike silhouette for one beat.

#### Wolf · `land-03`

**Current state.** Upright pointed ears, skinny legs and an upturned tail read as a dog.

- **Spawn and level.** P0 Sunpetal Downs (35°), P1 Briarwood (210°), P4 Rimecrest (200°), P7 Skyspire Steppe (250°). Wild and Dungeon rules. Uses the palette’s adjective list for the wild display name (including the Great prefix). Dungeon naming uses the same adjectives with the same roll as the roster index, so those choices can be correlated. Guardian escorts use the bare family name.
- **Sprite and frames.** Forge [3], size 1 / 2 (1.0× / 1.4×). Idle 8 battle slots at 10 slots/s (4 base). Attack none, hit none, death none as dedicated frames.
- **Boss no.** Bite (style 0, lunge + tooth marks). Family weakness fire. Copy element slash when this is the encounter lead.

**Size/presence**

- [ ] `W-019` **S** · After the queued redesign lands, compare its idle outline with the current ~26 px silhouette in a six-pack.

**Detail/art**

- [ ] `W-020` **S** · Review all four regional tints of the queued art against the same backdrop and confirm the face reads at native scale.

**Animations**

- [ ] `W-021` **M** · After the redesign, add 4 attack poses keyed to a low crouch, push-off, bite and landing.

**Attacks**

- [ ] `W-022` **M** · Test a Great-only Pounce with a target mark 250 ms before impact.

**Attack VFX / fun-to-watch**

- [ ] `W-023` **S** · Replace the floating tooth rows for Pounce with a 2-arc ground scrape at landing.

**Cuteness check**

Shadow Wolf redesign is already assigned by the lead. The shipped Wolf still reads as a pet. Track that redesign in its existing queue.

#### Mushroom · `land-04`

**Current state.** Spotted cap and stubby legs look like a tiny villager.

- **Spawn and level.** P0 Sunpetal Downs (20°), P1 Briarwood (30°). Wild and Dungeon rules. Uses the palette’s adjective list for the wild display name (including the Great prefix). Dungeon naming uses the same adjectives with the same roll as the roster index, so those choices can be correlated. Guardian escorts use the bare family name.
- **Sprite and frames.** Forge [4], size 1 / 2 (1.0× / 1.4×). Idle 8 battle slots at 10 slots/s (4 base). Attack none, hit none, death none as dedicated frames.
- **Boss no.** Spores (style 2, arcing square projectile + colored impact cross). Family weakness fire. Copy element shadow when this is the encounter lead.

**Size/presence**

- [ ] `W-024` **S** · Give the Great cap a 3 px overhang on one side so it reads as a canopy.

**Detail/art**

- [ ] `W-025` **S** · Shade a 2 px gill band under the bright rim to separate cap from face.

**Animations**

- [ ] `W-026` **M** · Add a 4-pose cap compress, lift, spore shake and replant cycle.

**Attacks**

- [ ] `W-027` **M** · Add Dust Ring for Greats every third turn, with one shaking-cap cue before hitting two heroes.

**Attack VFX / fun-to-watch**

- [ ] `W-028` **S** · Replace the square spore bullet with three staggered floating dots that pop in a 6 px cloud.

**Cuteness check**

- [ ] `W-029` **S** · High cute risk. Let it fold into a stationary cap that releases spores when defeated.

#### Bat · `land-05`

**Current state.** Wide wing silhouette and pinpoint eyes, including Sunny Bat.

- **Spawn and level.** P0 Sunpetal Downs (280°), P1 Briarwood (260°), P4 Rimecrest (220°), P7 Skyspire Steppe (270°). Wild and Dungeon rules. Uses the palette’s adjective list for the wild display name (including the Great prefix). Dungeon naming uses the same adjectives with the same roll as the roster index, so those choices can be correlated. Guardian escorts use the bare family name.
- **Sprite and frames.** Forge [5], size 1 / 2 (1.0× / 1.4×). Idle 8 battle slots at 18 slots/s (4 base). Attack none, hit none, death none as dedicated frames.
- **Boss no.** Bite (style 0, lunge + tooth marks). Family weakness storm. Copy element shadow when this is the encounter lead.

**Size/presence**

- [ ] `W-030` **S** · Raise the resting bat 3 logical px and keep the feet anchor fixed.

**Detail/art**

- [ ] `W-031` **S** · Add a 1 px inner wing rib on each side so the purple wings read through night palettes.

**Animations**

- [ ] `W-032` **M** **TOP10** · Keep the existing 8-slot idle flap and add 5 dedicated dive poses from high wings through folded strike to recovery.

**Attacks**

- [ ] `W-033` **M** · Give Great Bats a Swoop on round two with a 250 ms shadow under the chosen hero.

**Attack VFX / fun-to-watch**

- [ ] `W-034` **S** · Draw a 5 px crescent under the fold on impact and time it to the Bite damage number.

**Cuteness check**

- [ ] `W-035` **S** · Moderate cute risk. Keep the broad wing silhouette on defeat and let it flap out of the stage.

#### Serpent · `land-06`

**Current state.** Clean stack of coils, with a very thin tongue.

- **Spawn and level.** P2 Amber Dunes (50°), P3 Moonfen (150°), P6 Glasscoral Shoals (160°). Wild and Dungeon rules. Uses the palette’s adjective list for the wild display name (including the Great prefix). Dungeon naming uses the same adjectives with the same roll as the roster index, so those choices can be correlated. Guardian escorts use the bare family name.
- **Sprite and frames.** Forge [6], size 1 / 2 (1.0× / 1.4×). Idle 8 battle slots at 10 slots/s (4 base). Attack none, hit none, death none as dedicated frames.
- **Boss no.** Venom (style 2, arcing square projectile + colored impact cross). Family weakness ice. Copy element ice when this is the encounter lead.

**Size/presence**

- [ ] `W-036` **S** · Add 2 logical px of neck height when alert so the head clears the upper coil.

**Detail/art**

- [ ] `W-037` **S** · Shade the first underside segment lighter and draw two bent belly bands beneath the jaw.

**Animations**

- [ ] `W-038` **M** · Add 4 Venom poses that compress the neck, show the fangs and recoil. Stop tongue flicks during release.

**Attacks**

- [ ] `W-039` **M** · Add a Great-only Coiled Strike as a melee alternative, signaled by a one-beat neck pullback.

**Attack VFX / fun-to-watch**

- [ ] `W-040` **S** · Give Venom an angled two-drop trail and a 160 ms splash on contact.

**Cuteness check**

- [ ] `W-041` **S** · Low pet risk. Unspool into a retreating shape after KO without a prolonged collapse.

#### Crab · `land-07`

**Current state.** Bright raised pincers and wide-set eyes.

- **Spawn and level.** P2 Amber Dunes (20°), P6 Glasscoral Shoals (170°). Wild and Dungeon rules. Uses the palette’s adjective list for the wild display name (including the Great prefix). Dungeon naming uses the same adjectives with the same roll as the roster index, so those choices can be correlated. Guardian escorts use the bare family name.
- **Sprite and frames.** Forge [7], size 1 / 2 (1.0× / 1.4×). Idle 8 battle slots at 10 slots/s (4 base). Attack none, hit none, death none as dedicated frames.
- **Boss no.** Pinch (style 0, lunge + tooth marks). Family weakness storm. Copy element slash when this is the encounter lead.

**Size/presence**

- [ ] `W-042` **S** · Increase one Great claw by 2 px and check the widest pairing in group layout.

**Detail/art**

- [ ] `W-043` **S** · Cut a darker 2 px notch into both claws so open and shut read at native scale.

**Animations**

- [ ] `W-044` **M** · Add a 4-pose Pinch and a 2-pose shell tuck reaction.

**Attacks**

- [ ] `W-045` **M** · Add alternating Left Pinch and Right Pinch to Greats, with the lead claw raised 200 ms before each hit.

**Attack VFX / fun-to-watch**

- [ ] `W-046` **S** · Stamp a brief V-shaped claw mark at impact in place of the tooth rows.

**Cuteness check**

- [ ] `W-047` **S** · Moderate cartoon risk. Have the crab duck into its shell and scuttle out after defeat.

#### Imp · `land-08`

**Current state.** Flared ears, horns and spade tail frame the face.

- **Spawn and level.** P3 Moonfen (300°), P5 Ember Ruins (0°), P7 Skyspire Steppe (290°), P9 The Veilward Rim (230°). Wild and Dungeon rules. Uses the palette’s adjective list for the wild display name (including the Great prefix). Dungeon naming uses the same adjectives with the same roll as the roster index, so those choices can be correlated. Guardian escorts use the bare family name.
- **Sprite and frames.** Forge [8], size 1 / 2 (1.0× / 1.4×). Idle 8 battle slots at 10 slots/s (4 base). Attack none, hit none, death none as dedicated frames.
- **Boss no.** Hex (style 3, cast lift + vertical bolt and starburst). Family weakness holy. Copy element fire when this is the encounter lead.

**Size/presence**

- [ ] `W-048` **S** · Shift the wing tips out 2 px on Greats so the horns remain the tallest points.

**Detail/art**

- [ ] `W-049` **S** · Brighten the spade-tail tip one value so it reads against the dark wings.

**Animations**

- [ ] `W-050` **M** · Add 4 cast poses with a visible palm opening, turning and snapping shut.

**Attacks**

- [ ] `W-051` **M** · Add Trick Hex to Greats on every third turn, previewing the target before a weaker two-target burst.

**Attack VFX / fun-to-watch**

- [ ] `W-052` **S** · Spawn a half-ring from the raised palm before the target bolt appears.

**Cuteness check**

- [ ] `W-053` **S** · Low pet risk. Use a surprised smoke outline instead of a lingering prone pose.

#### Golem · `land-09`

**Current state.** Blocky face, round fists and subtle chest runes.

- **Spawn and level.** P4 Rimecrest (210°), P5 Ember Ruins (25°), P8 Starfall Crater (300°), P9 The Veilward Rim (260°). Wild and Dungeon rules. Uses the palette’s adjective list for the wild display name (including the Great prefix). Dungeon naming uses the same adjectives with the same roll as the roster index, so those choices can be correlated. Guardian escorts use the bare family name.
- **Sprite and frames.** Forge [9], size 1 / 2 (1.0× / 1.4×). Idle 8 battle slots at 10 slots/s (4 base). Attack none, hit none, death none as dedicated frames.
- **Boss no.** Slam (style 1, charge + expanding dust). Family weakness storm. Copy element earth when this is the encounter lead.

**Size/presence**

- [ ] `W-054` **S** · Increase fist silhouette by 2 px in the Great slam pose while keeping its rest footprint.

**Detail/art**

- [ ] `W-055` **S** · Turn the four chest dots into a one-stroke rune that survives all four stone tints.

**Animations**

- [ ] `W-056` **M** · Add 5 Slam poses with split shoulder motion and 3 collapse poses that break the torso into blocks.

**Attacks**

- [ ] `W-057` **M** · Add a Great-only Fault Line. Telegraph a single projected crack for 300 ms before it hits two heroes.

**Attack VFX / fun-to-watch**

- [ ] `W-058` **S** · Pop four chips along the strike direction instead of a circular dust spray.

**Cuteness check**

- [ ] `W-059` **S** · Low cute risk. Leave rune-less rubble for one short beat after defeat.

#### Treant · `land-10`

**Current state.** Leaf clusters cap a thin brown trunk with a readable face.

- **Spawn and level.** P1 Briarwood (95°), P9 The Veilward Rim (220°). Wild and Dungeon rules. Uses the palette’s adjective list for the wild display name (including the Great prefix). Dungeon naming uses the same adjectives with the same roll as the roster index, so those choices can be correlated. Guardian escorts use the bare family name.
- **Sprite and frames.** Forge [10], size 1 / 2 (1.0× / 1.4×). Idle 8 battle slots at 10 slots/s (4 base). Attack none, hit none, death none as dedicated frames.
- **Boss no.** Root lash (style 1, charge + expanding dust). Family weakness fire. Copy element earth when this is the encounter lead.

**Size/presence**

- [ ] `W-060` **S** · Raise the central crown 3 px and keep the outer branch tips within the group width.

**Detail/art**

- [ ] `W-061` **S** · Add 2 broken vertical bark seams and a knot below the eyes.

**Animations**

- [ ] `W-062` **M** · Add 4 lash poses with one branch breaking the silhouette and one root planted throughout.

**Attacks**

- [ ] `W-063` **M** · Add Great Root Snare as a one-turn warning into a two-target lash. Draw the two root endpoints during the warning.

**Attack VFX / fun-to-watch**

- [ ] `W-064` **S** · Send three segmented roots racing along the floor to the attack target.

**Cuteness check**

- [ ] `W-065` **S** · Moderate tree-person empathy. At KO, lower the canopy into a stump and shake off three leaves.

#### Crystal · `land-11`

**Current state.** Faceted gem and orbiters read separately, with a seam jump at the loop boundary.

- **Spawn and level.** P4 Rimecrest (190°), P6 Glasscoral Shoals (175°), P8 Starfall Crater (310°), P9 The Veilward Rim (200°). Wild and Dungeon rules. Uses the palette’s adjective list for the wild display name (including the Great prefix). Dungeon naming uses the same adjectives with the same roll as the roster index, so those choices can be correlated. Guardian escorts use the bare family name.
- **Sprite and frames.** Forge [11], size 1 / 2 (1.0× / 1.4×). Idle 8 battle slots at 10 slots/s (4 base). Attack none, hit none, death none as dedicated frames.
- **Boss no.** Shard (style 3, cast lift + vertical bolt and starburst). Family weakness earth. Copy element holy when this is the encounter lead.

**Size/presence**

- [ ] `W-066` **S** · Increase the orbit radius by 2 px for a Great and measure the six-foe fit.

**Detail/art**

- [ ] `W-067` **S** · Give adjacent facets a 2-step value gap so the shape stays readable in pale coast tints.

**Animations**

- [ ] `W-068` **M** · Make the 3-shard orbit tile seamlessly across all 8 slots. Add 3 attack poses that gather and release the satellites.

**Attacks**

- [ ] `W-069` **M** · Add a Great-only Split Shard on turn two. Two separated satellite glints identify the two targets.

**Attack VFX / fun-to-watch**

- [ ] `W-070` **S** · Use a pointed shard from an orbit socket and split it into 3 chips at impact.

**Cuteness check**

- [ ] `W-071` **S** · Low cute risk. Extinguish the central eye before the shards fall.

#### Moth · `land-12`

**Current state.** Large central eyeball and four wing lobes distinguish it from Bat.

- **Spawn and level.** P3 Moonfen (280°), P6 Glasscoral Shoals (195°), P8 Starfall Crater (320°), P9 The Veilward Rim (280°). Wild and Dungeon rules. Uses the palette’s adjective list for the wild display name (including the Great prefix). Dungeon naming uses the same adjectives with the same roll as the roster index, so those choices can be correlated. Guardian escorts use the bare family name.
- **Sprite and frames.** Forge [12], size 1 / 2 (1.0× / 1.4×). Idle 8 battle slots at 18 slots/s (4 base). Attack none, hit none, death none as dedicated frames.
- **Boss no.** Dust (style 3, cast lift + vertical bolt and starburst). Family weakness fire. Copy element shadow when this is the encounter lead.

**Size/presence**

- [ ] `W-072` **S** · Widen the two lower lobes by 2 px on Greats to reinforce the moth silhouette.

**Detail/art**

- [ ] `W-073` **S** · Keep the white eye as the focal point and place a darker one-pixel ring around each wing spot.

**Animations**

- [ ] `W-074` **M** · Add a 4-pose Dust shake, including one fully open hold and a 2-frame blink on hit.

**Attacks**

- [ ] `W-075` **M** · Add Great Dazzle Dust every third turn, with a preview expanding from the wings toward two targets.

**Attack VFX / fun-to-watch**

- [ ] `W-076` **S** · Pulse out 5 low-alpha scale flecks from the wing edges and end the effect within 250 ms.

**Cuteness check**

- [ ] `W-077` **S** · Low pet risk. Fade the wings into dust around a closing eye.

#### Scorpion · `land-13`

**Current state.** Tall segmented tail is clear, and pincers merge into the body at rest.

- **Spawn and level.** P2 Amber Dunes (40°). Wild and Dungeon rules. Uses the palette’s adjective list for the wild display name (including the Great prefix). Dungeon naming uses the same adjectives with the same roll as the roster index, so those choices can be correlated. Guardian escorts use the bare family name.
- **Sprite and frames.** Forge [13], size 1 / 2 (1.0× / 1.4×). Idle 8 battle slots at 10 slots/s (4 base). Attack none, hit none, death none as dedicated frames.
- **Boss no.** Sting (style 2, arcing square projectile + colored impact cross). Family weakness ice. Copy element slash when this is the encounter lead.

**Size/presence**

- [ ] `W-078` **S** · Hold the stinger 2 px higher during Great wind-up and check clearance beneath its HP bar.

**Detail/art**

- [ ] `W-079` **S** · Darken alternate tail joints and carve a 1 px opening in each claw.

**Animations**

- [ ] `W-080` **M** · Add 5 tail poses that bridge rear-up, strike, recoil and recovery while the claws stay grounded.

**Attacks**

- [ ] `W-081` **M** · Alternate long-range Sting and close Claw Feint on Greats, each with a distinct tell at 250 ms.

**Attack VFX / fun-to-watch**

- [ ] `W-082` **S** · Draw a hooked 5 px streak at the stinger and scatter two venom drops on contact.

**Cuteness check**

- [ ] `W-083` **S** · Low cute risk. Let the tail fold in on knockout and fade the remaining shell.

#### Boar · `land-14`

**Current state.** Small quadruped with a silver back plate and little tusk.

- **Spawn and level.** P7 Skyspire Steppe (260°). Wild and Dungeon rules. Uses the palette’s adjective list for the wild display name (including the Great prefix). Dungeon naming uses the same adjectives with the same roll as the roster index, so those choices can be correlated. Guardian escorts use the bare family name.
- **Sprite and frames.** Forge [14], size 1 / 2 (1.0× / 1.4×). Idle 8 battle slots at 10 slots/s (4 base). Attack none, hit none, death none as dedicated frames.
- **Boss no.** Gore (style 1, charge + expanding dust). Family weakness ice. Copy element earth when this is the encounter lead.

**Size/presence**

- [ ] `W-084` **S** · Add 2 px of shoulder height at the front while keeping its feet and rear footprint.

**Detail/art**

- [ ] `W-085` **S** · Read the tusk as a 2 px ivory hook at native scale and break the back plate into three readable strips.

**Animations**

- [ ] `W-086` **M** · Draw 5 Gore poses including a planted foreleg and plate rattle before the dash.

**Attacks**

- [ ] `W-087` **M** · Give Great Boars a Backkick if the previous move was Gore, previewed by a lifted rear hoof.

**Attack VFX / fun-to-watch**

- [ ] `W-088` **S** · Draw a staggered 3-puff hoof trail that ends before the damage number appears.

**Cuteness check**

- [ ] `W-089` **S** · Moderate livestock read. Defeat with a dust exit and a dropped piece of armor.

#### Drake · `land-15`

**Current state.** Side-facing miniature dragon with a narrow wing and lifted muzzle.

- **Spawn and level.** P5 Ember Ruins (10°), P8 Starfall Crater (330°), P9 The Veilward Rim (250°). Wild and Dungeon rules. Uses the palette’s adjective list for the wild display name (including the Great prefix). Dungeon naming uses the same adjectives with the same roll as the roster index, so those choices can be correlated. Guardian escorts use the bare family name.
- **Sprite and frames.** Forge [15], size 1 / 2 (1.0× / 1.4×). Idle 8 battle slots at 18 slots/s (4 base). Attack none, hit none, death none as dedicated frames.
- **Boss no.** Fire (style 2, arcing square projectile + colored impact cross). Family weakness ice. Copy element fire when this is the encounter lead.

**Size/presence**

- [ ] `W-090` **S** · Widen the Great wing by 3 px at full extension and verify its wingtip clears the bar.

**Detail/art**

- [ ] `W-091` **S** · Add a contrasting throat patch and an amber glint inside the muzzle before Fire.

**Animations**

- [ ] `W-092` **M** · Make a 5-pose breath attack with a throat swell, jaw open and one frame of recoil.

**Attacks**

- [ ] `W-093` **M** · Add Great Tail Fan after one round of Fire, marked by a raised tail before hitting two adjacent heroes.

**Attack VFX / fun-to-watch**

- [ ] `W-094` **S** · Replace the generic pellet with a 3-part flame wedge anchored at the muzzle.

**Cuteness check**

- [ ] `W-095` **S** · Moderate hatchling read. Have it exit with a single wing flap and a few scales on defeat.

### Mountain fauna

#### Harpy · `fauna-harpy`

**Current state.** Orange Bat with no humanoid head or talons.

- **Spawn and level.** Walkable mountainside at ≥30% of ALT_MAX. Wild rule. Regular or Great, with the Great prefix when shown for a leader.
- **Sprite and frames.** Forge [5], size 1 / 2 (1.0× / 1.4×). Idle 8 battle slots at 18 slots/s (4 base). 5 Bat with 30° base hue plus 0–19° spawn jitter. Attack none, hit none, death none as dedicated frames.
- **Boss no.** Bite (style 0, lunge + tooth marks). Family weakness storm. Copy element shadow when this is the encounter lead.

**Size/presence**

- [ ] `W-096` **S** · Add a 3 px leg extension on the size-2 frame to show talons on the downstroke.

**Detail/art**

- [ ] `W-097` **M** · Give the Harpy a hooked profile and feather tips distinct from the Bat membrane.

**Animations**

- [ ] `W-098` **M** · Animate a 4-pose talon rake with legs trailing on recovery.

**Attacks**

- [ ] `W-099` **M** · Rename Bite to Talon Rake and alternate it with one telegraphed Screech on Greats.

**Attack VFX / fun-to-watch**

- [ ] `W-100` **S** · Add two short diagonal rakes at the target and a fading feather at takeoff.

**Cuteness check**

- [ ] `W-101` **S** · Low pet risk after the silhouette split. Use a retreating feather burst on defeat.

#### Rock Golem · `fauna-rock-golem`

**Current state.** Tan Golem with near-spherical shoulders.

- **Spawn and level.** Walkable mountainside at ≥40% of ALT_MAX. Wild rule. Regular or Great, with the Great prefix when shown for a leader.
- **Sprite and frames.** Forge [9], size 1 / 2 (1.0× / 1.4×). Idle 8 battle slots at 10 slots/s (4 base). 9 Golem with 35° base hue plus 0–19° spawn jitter. Attack none, hit none, death none as dedicated frames.
- **Boss no.** Slam (style 1, charge + expanding dust). Family weakness storm. Copy element earth when this is the encounter lead.

**Size/presence**

- [ ] `W-102` **S** · Widen alternate shoulder slabs by 2 px to make rough rock asymmetry read.

**Detail/art**

- [ ] `W-103` **S** · Add three stratified sandstone edges and replace the neat chest dots with a cracked ore seam.

**Animations**

- [ ] `W-104` **M** · Make a 4-pose overhead Slam where one arm stays lodged for a beat.

**Attacks**

- [ ] `W-105` **M** · Add a Great Boulder Toss with a lifted forearm rock visible 300 ms before release.

**Attack VFX / fun-to-watch**

- [ ] `W-106` **S** · Burst 4 coarse tan chunks from the ground on Slam.

**Cuteness check**

- [ ] `W-107` **S** · Low cute risk. Let the body break into sandstone layers with the rune going dark first.

#### Mountain Troll · `fauna-mountain-troll`

**Current state.** Green stone Golem, with no troll silhouette.

- **Spawn and level.** Walkable mountainside at ≥45% of ALT_MAX. Wild rule. Regular or Great, with the Great prefix when shown for a leader.
- **Sprite and frames.** Forge [9], size 1 / 2 (1.0× / 1.4×). Idle 8 battle slots at 10 slots/s (4 base). 9 Golem with 95° base hue plus 0–19° spawn jitter. Attack none, hit none, death none as dedicated frames.
- **Boss no.** Slam (style 1, charge + expanding dust). Family weakness storm. Copy element earth when this is the encounter lead.

**Size/presence**

- [ ] `W-108` **S** · Add 3 px of forward hunch over planted feet.

**Detail/art**

- [ ] `W-109` **M** · Replace the metal-like fists with long arms, uneven fingers and a broad brow.

**Animations**

- [ ] `W-110` **M** · Add a 4-pose off-balance club swing and a 2-pose stagger.

**Attacks**

- [ ] `W-111` **M** · Swap Slam for Club Sweep with a 300 ms raised-club tell and two adjacent targets on Greats.

**Attack VFX / fun-to-watch**

- [ ] `W-112` **S** · Add a wood-brown arc which kicks gravel into the outer end of the sweep.

**Cuteness check**

- [ ] `W-113` **S** · Low pet risk. Skip sad expressions and have the troll stumble away behind a dust patch.

#### Yeti · `fauna-yeti`

**Current state.** Blue Wolf with a canine muzzle on snowy terrain.

- **Spawn and level.** Walkable mountainside at ≥40% of ALT_MAX and local snow share >20%. Wild rule. Regular or Great, with the Great prefix when shown for a leader.
- **Sprite and frames.** Forge [3], size 1 / 2 (1.0× / 1.4×). Idle 8 battle slots at 10 slots/s (4 base). 3 Wolf with 200° base hue plus 0–19° spawn jitter. Attack none, hit none, death none as dedicated frames.
- **Boss no.** Bite (style 0, lunge + tooth marks). Family weakness fire. Copy element slash when this is the encounter lead.

**Size/presence**

- [ ] `W-114` **M** · Build an upright 26 px size-1 silhouette, with raised shoulders and long forearms.

**Detail/art**

- [ ] `W-115` **L** **TOP10** · Replace the wolf body with a two-legged snowy Yeti using slate shadows and a dark face recess.

**Animations**

- [ ] `W-116` **M** · Animate 4 heavy idle shifts, 5 pound poses and 2 fur-shake hit poses.

**Attacks**

- [ ] `W-117` **M** · Replace Bite with Knuckle Pound and add a snowball wind-up on Greats.

**Attack VFX / fun-to-watch**

- [ ] `W-118` **S** · Scatter 5 short snow trails from the knuckle contact point.

**Cuteness check**

- [ ] `W-119` **S** · Present it as a solitary snow creature. Let it retreat into a snow puff on defeat.

#### Griffon · `fauna-griffon`

**Current state.** Gold Drake with long muzzle and no bird head.

- **Spawn and level.** Walkable mountainside at ≥55% of ALT_MAX. Wild rule. Regular or Great, with the Great prefix when shown for a leader.
- **Sprite and frames.** Forge [15], size 1 / 2 (1.0× / 1.4×). Idle 8 battle slots at 18 slots/s (4 base). 15 Drake with 42° base hue plus 0–19° spawn jitter. Attack none, hit none, death none as dedicated frames.
- **Boss no.** Fire (style 2, arcing square projectile + colored impact cross). Family weakness ice. Copy element fire when this is the encounter lead.

**Size/presence**

- [ ] `W-120` **S** · Extend forequarter feathers 2 px above the neck so the beak reads in silhouette.

**Detail/art**

- [ ] `W-121` **M** · Draw a hooked ivory beak, feather fans and two grounded lion paws.

**Animations**

- [ ] `W-122` **M** · Add 5 rake poses with one feather fan held through the downward strike.

**Attacks**

- [ ] `W-123` **M** · Change Fire to Talon Rake and give Greats an alternate wind gust telegraphed by spread wings.

**Attack VFX / fun-to-watch**

- [ ] `W-124` **S** · Drop two bright feather streaks along the dive path.

**Cuteness check**

- [ ] `W-125` **S** · Moderate animal empathy. Let it take flight out of the encounter after defeat.

#### Wyvern · `fauna-wyvern`

**Current state.** Green Drake has four-footed proportions in profile.

- **Spawn and level.** Walkable mountainside at ≥62% of ALT_MAX. Wild rule. Regular or Great, with the Great prefix when shown for a leader.
- **Sprite and frames.** Forge [15], size 1 / 2 (1.0× / 1.4×). Idle 8 battle slots at 18 slots/s (4 base). 15 Drake with 130° base hue plus 0–19° spawn jitter. Attack none, hit none, death none as dedicated frames.
- **Boss no.** Fire (style 2, arcing square projectile + colored impact cross). Family weakness ice. Copy element fire when this is the encounter lead.

**Size/presence**

- [ ] `W-126` **S** · Trade 2 px of foreleg silhouette for 2 px of extra tail length.

**Detail/art**

- [ ] `W-127` **M** · Join the front limbs to the wing as wing-arms and give the tail a distinct hooked tip.

**Animations**

- [ ] `W-128` **M** · Add a 5-pose bank-and-sting sequence and a 2-pose folded-wing hit reaction.

**Attacks**

- [ ] `W-129` **M** · Swap every second Great Fire for Tail Sting and use a visibly coiled barb as the tell.

**Attack VFX / fun-to-watch**

- [ ] `W-130` **S** · Track a green, 1 px thick arc from the tail tip to the target.

**Cuteness check**

- [ ] `W-131` **S** · Moderate hatchling read. Keep a long angular muzzle and end KO with a winged exit.

### Waterside fauna

#### Giant Frog · `fauna-giant-frog`

**Current state.** The rendered frog is a round Slime with tiny feet.

- **Spawn and level.** Lowland near water with ≥15% local wetness. Wild rule. Regular or Great, with the Great prefix when shown for a leader.
- **Sprite and frames.** Forge [0], size 1 / 2 (1.0× / 1.4×). Idle 8 battle slots at 10 slots/s (4 base). 0 Slime with 110° base hue plus 0–19° spawn jitter. Attack none, hit none, death none as dedicated frames.
- **Boss no.** Bite (style 0, lunge + tooth marks). Family weakness fire/storm. Copy element earth when this is the encounter lead.

**Size/presence**

- [ ] `W-132` **S** · Give the crouch a 24 px footprint with widely planted back feet.

**Detail/art**

- [ ] `W-133` **L** **TOP10** · Draw visible haunches, high-set eyes and a straight mouth line to make the frog identifiable at 1×.

**Animations**

- [ ] `W-134` **M** · Add 3 crouch-to-hop frames and a 4-pose tongue flick, using the existing origin.

**Attacks**

- [ ] `W-135` **M** · Replace Bite with Tongue Snap. Show the retracted head for 220 ms before release.

**Attack VFX / fun-to-watch**

- [ ] `W-136` **S** · Add a 1 px tongue trail and three blue droplets as it snaps back.

**Cuteness check**

- [ ] `W-137` **S** · High cute risk with bulging eyes. Finish with a leap into a small splash.

#### Lizardfolk · `fauna-lizardfolk`

**Current state.** Green horned Imp, with wings and a spade tail.

- **Spawn and level.** Lowland near water with ≥20% local wetness. Wild rule. Regular or Great, with the Great prefix when shown for a leader.
- **Sprite and frames.** Forge [8], size 1 / 2 (1.0× / 1.4×). Idle 8 battle slots at 10 slots/s (4 base). 8 Imp with 140° base hue plus 0–19° spawn jitter. Attack none, hit none, death none as dedicated frames.
- **Boss no.** Hex (style 3, cast lift + vertical bolt and starburst). Family weakness holy. Copy element fire when this is the encounter lead.

**Size/presence**

- [ ] `W-138` **S** · Make the body 3 px taller without raising the crest past the present horn tips.

**Detail/art**

- [ ] `W-139` **M** · Remove wing membranes and replace the spade tail with a long tapered tail and scale collar.

**Animations**

- [ ] `W-140` **M** · Add a 4-pose spear thrust with the tail counterbalancing the release.

**Attacks**

- [ ] `W-141` **M** · Trade Hex for Spear Jab. Give Greats a guard-then-jab on every second turn.

**Attack VFX / fun-to-watch**

- [ ] `W-142` **S** · Show a pale spearhead glint that follows the thrust and terminates at contact.

**Cuteness check**

- [ ] `W-143` **S** · Low pet risk. A shield drop followed by retreat keeps the defeat readable.

#### Shore Crab · `fauna-shore-crab`

**Current state.** Warm-colored Crab with bright, symmetrical claws.

- **Spawn and level.** Lowland near water with ≥25% local wetness. Wild rule. Regular or Great, with the Great prefix when shown for a leader.
- **Sprite and frames.** Forge [7], size 1 / 2 (1.0× / 1.4×). Idle 8 battle slots at 10 slots/s (4 base). 7 Crab with 12° base hue plus 0–19° spawn jitter. Attack none, hit none, death none as dedicated frames.
- **Boss no.** Pinch (style 0, lunge + tooth marks). Family weakness storm. Copy element slash when this is the encounter lead.

**Size/presence**

- [ ] `W-144` **S** · Make the sand-side claw 2 px wider so it survives against warm shore palettes.

**Detail/art**

- [ ] `W-145` **S** · Add sand flecks to the top rim and contrast the lower legs against the beach.

**Animations**

- [ ] `W-146` **M** · Add a 4-pose sideways scuttle and a 2-pose claw fold on hit.

**Attacks**

- [ ] `W-147` **M** · Let Greats precede every third Pinch with a brief sand burrow cue under their feet.

**Attack VFX / fun-to-watch**

- [ ] `W-148` **S** · Toss a 180 ms fan of sand from the leading claw.

**Cuteness check**

- [ ] `W-149` **S** · Moderate cartoon risk. Duck under the sand and leave two bubbles at defeat.

#### Water Serpent · `fauna-water-serpent`

**Current state.** Blue Serpent keeps a dry, compact stack of coils.

- **Spawn and level.** Lowland near water with ≥40% local wetness. Wild rule. Regular or Great, with the Great prefix when shown for a leader.
- **Sprite and frames.** Forge [6], size 1 / 2 (1.0× / 1.4×). Idle 8 battle slots at 10 slots/s (4 base). 6 Serpent with 195° base hue plus 0–19° spawn jitter. Attack none, hit none, death none as dedicated frames.
- **Boss no.** Venom (style 2, arcing square projectile + colored impact cross). Family weakness ice. Copy element ice when this is the encounter lead.

**Size/presence**

- [ ] `W-150` **S** · Expose a 2 px dorsal loop behind the head without moving the feet anchor.

**Detail/art**

- [ ] `W-151` **S** · Use a pale water reflection band across the front coil and a darker stripe on the neck.

**Animations**

- [ ] `W-152` **M** · Animate 4 Swimming Lunge poses, including the head diving below the waterline.

**Attacks**

- [ ] `W-153` **M** · Alternate Venom with a Great-only Water Jet, preceded by 250 ms of cheek swelling.

**Attack VFX / fun-to-watch**

- [ ] `W-154` **S** · Put a narrow ripple ring at the tail and keep the jet foam out of the damage-label band.

**Cuteness check**

- [ ] `W-155` **S** · Low pet risk. Let the final pose slip below the surface.

#### Bog Wraith · `fauna-bog-wraith`

**Current state.** Friendly mint Wisp with neat eyes and dots.

- **Spawn and level.** Lowland near water with ≥20% local marsh share. Wild rule. Regular or Great, with the Great prefix when shown for a leader.
- **Sprite and frames.** Forge [2], size 1 / 2 (1.0× / 1.4×). Idle 8 battle slots at 10 slots/s (4 base). 2 Wisp with 160° base hue plus 0–19° spawn jitter. Attack none, hit none, death none as dedicated frames.
- **Boss no.** Gust (style 3, cast lift + vertical bolt and starburst). Family weakness holy. Copy element storm when this is the encounter lead.

**Size/presence**

- [ ] `W-156` **S** · Extend a ragged lower veil 4 px into the empty float gap.

**Detail/art**

- [ ] `W-157` **M** · Break up the round lamp face into dark eye holes and a torn marsh-green mantle.

**Animations**

- [ ] `W-158` **M** · Add 4 poses for a veil spread and close and a 3-step vapor death.

**Attacks**

- [ ] `W-159` **M** · Change Gust to Marsh Grasp on Greats, with a reed silhouette under the target before it lands.

**Attack VFX / fun-to-watch**

- [ ] `W-160` **S** · Pull 4 motes inward from reeds before a pale horizontal vapor streak.

**Cuteness check**

- [ ] `W-161` **S** · High mascot risk in the current face. Leave a dissolving veil with no expression.

### Rare high-peak elders

#### Elder Wyvern · `fauna-elder-wyvern`

**Current state.** Red Drake at class 2, no distinctive elder form.

- **Spawn and level.** Walkable high peaks at ≥65% of ALT_MAX, 4% elder roll split between the three species. Wild rule. Fixed size-2 leader with ordinary size-1 kin in packs and a guaranteed loot roll at the computed tier.
- **Sprite and frames.** Forge [15], size 2 (1.4×), size 1 (1.0×) for kin. Idle 8 battle slots at 18 slots/s (4 base). 15 Drake with 0° base hue plus 0–19° spawn jitter. Attack none, hit none, death none as dedicated frames.
- **Boss no.** Fire (style 2, arcing square projectile + colored impact cross). Family weakness ice. Copy element fire when this is the encounter lead.

**Size/presence**

- [ ] `W-162` **S** · Give the size-2 elder a 4 px longer wingspan and verify five-member layouts.

**Detail/art**

- [ ] `W-163` **M** · Add torn wing membranes and one chipped horn over the red palette.

**Animations**

- [ ] `W-164` **M** · Hold the breath charge for 2 poses and release across 3 new frames.

**Attacks**

- [ ] `W-165` **M** · Add Cinder Dive every third turn, with a two-target shadow painted for one beat.

**Attack VFX / fun-to-watch**

- [ ] `W-166` **S** · Leave a short broken ember arc under the dive path.

**Cuteness check**

- [ ] `W-167` **S** · Moderate pet risk. Angle the head down to age it and use an aerial exit.

#### Storm Griffon · `fauna-storm-griffon`

**Current state.** Blue Drake shares the Griffon and Wyvern build.

- **Spawn and level.** Walkable high peaks at ≥65% of ALT_MAX, 4% elder roll split between the three species. Wild rule. Fixed size-2 leader with ordinary size-1 kin in packs and a guaranteed loot roll at the computed tier.
- **Sprite and frames.** Forge [15], size 2 (1.4×), size 1 (1.0×) for kin. Idle 8 battle slots at 18 slots/s (4 base). 15 Drake with 220° base hue plus 0–19° spawn jitter. Attack none, hit none, death none as dedicated frames.
- **Boss no.** Fire (style 2, arcing square projectile + colored impact cross). Family weakness ice. Copy element fire when this is the encounter lead.

**Size/presence**

- [ ] `W-168` **S** · Broaden the shoulder silhouette by 3 px while staying in class 2.

**Detail/art**

- [ ] `W-169` **M** · Add forked wing tips, a hooked beak and a white ruff across the neck.

**Animations**

- [ ] `W-170` **M** · Animate 5 thunderclap poses with symmetrical wings folding toward the chest.

**Attacks**

- [ ] `W-171` **M** · Convert Fire to Thunderclap. Trail 2 marked targets every second turn.

**Attack VFX / fun-to-watch**

- [ ] `W-172` **S** · Bridge the two marks with a 2-segment lightning arc at impact.

**Cuteness check**

- [ ] `W-173` **S** · Moderate animal empathy. Leave a flash of feather-shaped sparks as it takes flight.

#### Frost Titan · `fauna-frost-titan`

**Current state.** Icy tint on the same body as Rock Golem and Mountain Troll.

- **Spawn and level.** Walkable high peaks at ≥65% of ALT_MAX, 4% elder roll split between the three species. Wild rule. Fixed size-2 leader with ordinary size-1 kin in packs and a guaranteed loot roll at the computed tier.
- **Sprite and frames.** Forge [9], size 2 (1.4×), size 1 (1.0×) for kin. Idle 8 battle slots at 10 slots/s (4 base). 9 Golem with 190° base hue plus 0–19° spawn jitter. Attack none, hit none, death none as dedicated frames.
- **Boss no.** Slam (style 1, charge + expanding dust). Family weakness storm. Copy element earth when this is the encounter lead.

**Size/presence**

- [ ] `W-174` **S** · Lift the size-2 shoulder outline 4 px to frame the head like an ice shelf.

**Detail/art**

- [ ] `W-175` **M** · Add asymmetrical ice spines and a bright, broken core line through the chest.

**Animations**

- [ ] `W-176` **M** · Add 5 ground-pound poses and 3 staggered ice-crack hit poses.

**Attacks**

- [ ] `W-177` **M** · Add Ice Shelf every third move with a widening frost strip visible 300 ms before impact.

**Attack VFX / fun-to-watch**

- [ ] `W-178` **S** · Launch 5 low ice chips from the first contact point across the strip.

**Cuteness check**

- [ ] `W-179` **S** · Low cute risk. Let the shell shear into 3 big slabs and vanish as snow dust.

### Water encounters

#### Kraken · `sea-00`

**Current state.** Purple dome, expressive yellow eyes and four curling arms.

- **Spawn and level.** Sea and Shallows spawn tiles. Wild rule. Ordinary and Great solitaires with no pack members.
- **Sprite and frames.** Hand-drawn sea `kraken`, size 1 / 2 (1.0× / 1.3×). Idle time-driven (no fixed frames), with four sinuous tentacles, blink, bob, two-state foam. Combat family `kraken` (attack index 6 Serpent). Base hue 280° plus 0–29° wild jitter tints the attack effect. The art has its own palette. Attack none, hit none, death none as dedicated frames.
- **Boss no.** Venom (style 2, arcing square projectile + colored impact cross). Family weakness storm. Copy element ice when this is the encounter lead.

**Size/presence**

- [ ] `W-180` **S** · Keep the regular width and let one tentacle reach 6 px above rest during wind-up.

**Detail/art**

- [ ] `W-181` **M** · Separate suction cups and rings with alternating values and add one shaded mid-water tentacle.

**Animations**

- [ ] `W-182` **M** · Add 5 coordinated tentacle strike poses on top of the existing timed sway.

**Attacks**

- [ ] `W-183` **M** · Replace generic Venom with Tentacle Lash, announced by lifting the striking arm for 250 ms.

**Attack VFX / fun-to-watch**

- [ ] `W-184` **S** · Send a 6 px foam arc from the actual tentacle tip at impact.

**Cuteness check**

- [ ] `W-185` **S** · Moderate mascot risk. Have the head glance away and sink with the arms after defeat.

#### Ghost Ship · `sea-01`

**Current state.** Translucent ship has a flat hull, block sails and green lanterns.

- **Spawn and level.** Sea and Shallows spawn tiles. Wild rule. Ordinary and Great solitaires with no pack members.
- **Sprite and frames.** Hand-drawn sea `ghost`, size 1 / 2 (1.0× / 1.3×). Idle time-driven (no fixed frames), with bob, opacity drift, two-state lanterns and foam. Combat family `ghost` (attack index 9 Golem). Base hue 150° plus 0–29° wild jitter tints the attack effect. The art has its own palette. Attack none, hit none, death none as dedicated frames.
- **Boss no.** Slam (style 1, charge + expanding dust). Family weakness holy. Copy element shadow when this is the encounter lead.

**Size/presence**

- [ ] `W-186` **S** · Lengthen the upper pennant by 3 px so movement reads while the hull barely bobs.

**Detail/art**

- [ ] `W-187` **S** · Angle the bow and add 2 diagonal tears per sail to break the horizontal striping.

**Animations**

- [ ] `W-188` **M** · Add 4 broadsiding poses with hull roll and a 3-step sinking silhouette.

**Attacks**

- [ ] `W-189` **M** · Replace Slam with Lantern Broadside. Preview two lit gunports 250 ms before the shot.

**Attack VFX / fun-to-watch**

- [ ] `W-190` **S** · Puff green gun smoke out of each lit port and fade it by the damage tick.

**Cuteness check**

- [ ] `W-191` **S** · No pet read. Keep defeat cues in the sails and lanterns with no crew silhouettes.

#### Sea Serpent · `sea-02`

**Current state.** Teal recolor of the upright land Serpent.

- **Spawn and level.** Sea and Shallows spawn tiles. Wild rule. Ordinary and Great forms, also available as ordinary pack members.
- **Sprite and frames.** Forge [6], size 1 / 2 (1.0× / 1.4×). Idle 8 battle slots at 10 slots/s (4 base). Combat family 6 Serpent. Base hue 175° plus 0–29° wild jitter tints the sprite and effects. Attack none, hit none, death none as dedicated frames.
- **Boss no.** Venom (style 2, arcing square projectile + colored impact cross). Family weakness ice. Copy element ice when this is the encounter lead.

**Size/presence**

- [ ] `W-192` **S** · Lift 2 body humps above the waterline behind the head to span ~29 logical px.

**Detail/art**

- [ ] `W-193` **M** · Redraw the base coils as waterline humps and add a dark dorsal fin.

**Animations**

- [ ] `W-194` **M** · Give Venom 4 head-rear, spit and dive poses, with a surfacing idle beat.

**Attacks**

- [ ] `W-195` **M** · Add Wake Lash on every second Great turn, telegraphed by a visible trailing wake.

**Attack VFX / fun-to-watch**

- [ ] `W-196` **S** · Add 2 expanding foam rings that remain behind the weapon sparks.

**Cuteness check**

- [ ] `W-197` **S** · Low cute risk. End with the fin sliding beneath the surface.

#### Giant Crab · `sea-03`

**Current state.** Rust Crab silhouette, modest size in class 1.

- **Spawn and level.** Sea and Shallows spawn tiles. Wild rule. Ordinary and Great forms, also available as ordinary pack members.
- **Sprite and frames.** Forge [7], size 1 / 2 (1.0× / 1.4×). Idle 8 battle slots at 10 slots/s (4 base). Combat family 7 Crab. Base hue 8° plus 0–29° wild jitter tints the sprite and effects. Attack none, hit none, death none as dedicated frames.
- **Boss no.** Pinch (style 0, lunge + tooth marks). Family weakness storm. Copy element slash when this is the encounter lead.

**Size/presence**

- [ ] `W-198` **S** · Increase the shell width from ~18 to 22 logical px. Preserve the outer claw extent for packs.

**Detail/art**

- [ ] `W-199` **S** · Add a worn red shell ridge and one chunk chipped out of the heavy claw.

**Animations**

- [ ] `W-200` **M** · Add 4 alternating claw poses and a 2-pose shell recoil.

**Attacks**

- [ ] `W-201` **M** · Add Giant Clamp on Greats after a conspicuous wide-open claw pose.

**Attack VFX / fun-to-watch**

- [ ] `W-202` **S** · Pop a foam fan under the legs and a 2 px ivory snap at the selected hero.

**Cuteness check**

- [ ] `W-203` **S** · Moderate cartoon risk. Fold the pincers and back away under the water.

#### Drift Jelly · `sea-04`

**Current state.** Magenta Slime with feet and a bright nucleus.

- **Spawn and level.** Sea and Shallows spawn tiles. Wild rule. Ordinary and Great forms, also available as ordinary pack members.
- **Sprite and frames.** Forge [0], size 1 / 2 (1.0× / 1.4×). Idle 8 battle slots at 10 slots/s (4 base). Combat family 0 Slime. Base hue 300° plus 0–29° wild jitter tints the sprite and effects. Attack none, hit none, death none as dedicated frames.
- **Boss no.** Bite (style 0, lunge + tooth marks). Family weakness fire/storm. Copy element earth when this is the encounter lead.

**Size/presence**

- [ ] `W-204` **S** · Suspend the new bell 6 logical px above the waterline.

**Detail/art**

- [ ] `W-205` **M** · Replace feet with 4 thin trailing filaments and a transparent scalloped bell.

**Animations**

- [ ] `W-206` **M** · Add 6 bell-pulse idle poses and 4 filament discharge poses.

**Attacks**

- [ ] `W-207` **M** · Swap Bite for Tingle Pulse, with the bell lighting up 250 ms before it discharges.

**Attack VFX / fun-to-watch**

- [ ] `W-208` **S** · Send a widening, dotted circular ripple under the bell and a pinprick flash at the target.

**Cuteness check**

- [ ] `W-209` **S** · High mascot risk in the existing face. Let the bell flatten into a translucent ripple.

#### Storm Ray · `sea-05`

**Current state.** Blue Bat with pointed ears, no ray tail.

- **Spawn and level.** Sea and Shallows spawn tiles. Wild rule. Ordinary and Great forms, also available as ordinary pack members.
- **Sprite and frames.** Forge [5], size 1 / 2 (1.0× / 1.4×). Idle 8 battle slots at 18 slots/s (4 base). Combat family 5 Bat. Base hue 205° plus 0–29° wild jitter tints the sprite and effects. Attack none, hit none, death none as dedicated frames.
- **Boss no.** Bite (style 0, lunge + tooth marks). Family weakness storm. Copy element shadow when this is the encounter lead.

**Size/presence**

- [ ] `W-210` **S** · Use a ~29 px wide flattened silhouette and check Great wing reach in sea packs.

**Detail/art**

- [ ] `W-211` **L** **TOP10** · Give Storm Ray a swept diamond body, whip tail and 6 banked ripple poses to replace the Bat silhouette.

**Animations**

- [ ] `W-212` **M** · Add 4 charge and discharge poses which flex from the tail tip to the wings.

**Attacks**

- [ ] `W-213` **M** · Replace Bite with Arc Streak and add a weaker two-target Great variant with visible links.

**Attack VFX / fun-to-watch**

- [ ] `W-214` **S** · Travel a tiny electrical fork along the tail before a 180 ms strike.

**Cuteness check**

- [ ] `W-215` **S** · Low pet risk. Finish with a bank below the waterline and a narrow wake.

#### Reef Golem · `sea-06`

**Current state.** Pale teal Golem with barely visible runes.

- **Spawn and level.** Sea and Shallows spawn tiles. Wild rule. Ordinary and Great forms, also available as ordinary pack members.
- **Sprite and frames.** Forge [9], size 1 / 2 (1.0× / 1.4×). Idle 8 battle slots at 10 slots/s (4 base). Combat family 9 Golem. Base hue 165° plus 0–29° wild jitter tints the sprite and effects. Attack none, hit none, death none as dedicated frames.
- **Boss no.** Slam (style 1, charge + expanding dust). Family weakness storm. Copy element earth when this is the encounter lead.

**Size/presence**

- [ ] `W-216` **S** · Add 3 px of coral growth on one shoulder to vary the upper contour.

**Detail/art**

- [ ] `W-217` **M** · Break the stone surface with two branching coral fans and a barnacle patch.

**Animations**

- [ ] `W-218` **M** · Add a 4-pose rise and slam, plus a 3-pose crumble through the waterline.

**Attacks**

- [ ] `W-219` **M** · Give Great Reef Golems a visible one-beat brace then a two-target Tidal Slam.

**Attack VFX / fun-to-watch**

- [ ] `W-220` **S** · Send a horizontal splash 12 px each side from the fist impact.

**Cuteness check**

- [ ] `W-221` **S** · Low pet risk. Sink the coral-covered blocks in staggered beats.

#### Brine Drake · `sea-07`

**Current state.** Cyan Drake with a plain, dark rear wing.

- **Spawn and level.** Sea and Shallows spawn tiles. Wild rule. Ordinary and Great forms, also available as ordinary pack members.
- **Sprite and frames.** Forge [15], size 1 / 2 (1.0× / 1.4×). Idle 8 battle slots at 18 slots/s (4 base). Combat family 15 Drake. Base hue 190° plus 0–29° wild jitter tints the sprite and effects. Attack none, hit none, death none as dedicated frames.
- **Boss no.** Fire (style 2, arcing square projectile + colored impact cross). Family weakness ice. Copy element fire when this is the encounter lead.

**Size/presence**

- [ ] `W-222` **S** · Extend the dorsal fin and tail by 2 px while preserving the grouped footprint.

**Detail/art**

- [ ] `W-223` **S** · Recolor the darkest wing folds with sea-glass edges and add a pale throat stripe.

**Animations**

- [ ] `W-224` **M** · Add 4 salt-spray poses with a jaw flare and fin fan on release.

**Attacks**

- [ ] `W-225` **M** · Swap Fire for Brine Jet and alternate with a telegraphed tail sweep on Greats.

**Attack VFX / fun-to-watch**

- [ ] `W-226` **S** · Use a narrow white foamy cone from the muzzle in place of the square pellet.

**Cuteness check**

- [ ] `W-227` **S** · Moderate hatchling risk. Dive away leaving a short wake.

### Land lair guardians

#### Thornhide Boar · `lair-00`

**Current state.** Big silver plate and small face on a purple Boar.

- **Spawn and level.** P0 Sunpetal Downs / Plains land lair. Lair rule. Zero to two escorts by level.
- **Sprite and frames.** Forge [14], size 3 (2.0×). Idle 8 battle slots at 10 slots/s (4 base). Base hue 290°. Attack none, hit none, death none as dedicated frames.
- **Boss yes.** Boss kit. Family 14 Boar, weakness ice, copy element earth.

**Size/presence**

- [ ] `W-228` **S** · Raise its armored shoulders 4 logical px and clear the HP bar.

**Detail/art**

- [ ] `W-229` **M** · Add thorn studs to the plate and extend both ivory tusks 2 px.

**Animations**

- [ ] `W-230` **M** · Add 5 hoof-scrape and head-drop poses for the charge plus 3 armor-shed defeat poses.

**Attacks**

- [ ] `W-231` **M** **TOP10** · Make Crushing Blow a one-turn-telegraphed Thorn Charge, with a hoof scrape and one marked hero.

**Attack VFX / fun-to-watch**

- [ ] `W-232` **S** · Send a 3-puff furrow down the charge path, aligned to the damage tick.

**Cuteness check**

- [ ] `W-233` **S** · Moderate livestock read. Leave a dropped thorn plate in the dust after the boar escapes.

#### Elder Barkwalker · `lair-01`

**Current state.** Purple treetop on the familiar slim Treant trunk.

- **Spawn and level.** P1 Briarwood / Forest land lair. Lair rule. Zero to two escorts by level.
- **Sprite and frames.** Forge [10], size 3 (2.0×). Idle 8 battle slots at 10 slots/s (4 base). Base hue 275°. Attack none, hit none, death none as dedicated frames.
- **Boss yes.** Boss kit. Family 10 Treant, weakness fire, copy element earth.

**Size/presence**

- [ ] `W-234` **S** · Add 5 px of root flare across its base for a stronger stance.

**Detail/art**

- [ ] `W-235` **M** · Split the canopy into three different silhouettes and add a bright growth ring at the chest.

**Animations**

- [ ] `W-236` **M** · Add 5 root-rise poses and 3 canopy-drop defeat poses.

**Attacks**

- [ ] `W-237` **M** · Replace Sweep with Root Fan, previewing its outward root pattern during the first arm lift.

**Attack VFX / fun-to-watch**

- [ ] `W-238` **S** · Raise three root pillars along the fan and shake 5 leaves loose at impact.

**Cuteness check**

- [ ] `W-239` **S** · Moderate tree-person empathy. Let a small shoot emerge from the stump on defeat.

#### Dunestinger Matriarch · `lair-02`

**Current state.** Blue scaled-up Scorpion with a clear arched tail.

- **Spawn and level.** P2 Amber Dunes / Desert land lair. Lair rule. Zero to two escorts by level.
- **Sprite and frames.** Forge [13], size 3 (2.0×). Idle 8 battle slots at 10 slots/s (4 base). Base hue 220°. Attack none, hit none, death none as dedicated frames.
- **Boss yes.** Boss kit. Family 13 Scorpion, weakness ice, copy element slash.

**Size/presence**

- [ ] `W-240` **S** · Add 4 px at the raised stinger tip while keeping boss and escort bars distinct.

**Detail/art**

- [ ] `W-241` **M** · Add two amber sandstone bands to the dorsal plates and one split pincer tip.

**Animations**

- [ ] `W-242` **M** · Animate 5 frames of forward tail travel and 2 carapace-scrape recoil poses.

**Attacks**

- [ ] `W-243` **M** · Replace Crushing Blow with Dune Sting, showing a targeted shadow and raised tail for the prep turn.

**Attack VFX / fun-to-watch**

- [ ] `W-244` **S** · Draw a sand-colored curl from tail to victim followed by three grit pixels.

**Cuteness check**

- [ ] `W-245` **S** · Low cute risk. Sink the carapace into a small sand mound at KO.

#### Gloom Moth Queen · `lair-03`

**Current state.** Large orange single eye with red wings.

- **Spawn and level.** P3 Moonfen / Swamp land lair. Lair rule. Zero to two escorts by level.
- **Sprite and frames.** Forge [12], size 3 (2.0×). Idle 8 battle slots at 18 slots/s (4 base). Base hue 10°. Attack none, hit none, death none as dedicated frames.
- **Boss yes.** Boss kit. Family 12 Moth, weakness fire, copy element shadow.

**Size/presence**

- [ ] `W-246` **S** · Widen lower wing lobes by 4 px during Sweep and test with an escort.

**Detail/art**

- [ ] `W-247` **M** · Add a scalloped dark edge and a pale crescent in each wing lobe.

**Animations**

- [ ] `W-248` **M** · Add 4 dust-fan poses and a 3-frame eye-close collapse.

**Attacks**

- [ ] `W-249` **M** · Turn Sweep into Gloom Fan. Spread both wings in the cue and resolve all four hits from the same fan.

**Attack VFX / fun-to-watch**

- [ ] `W-250` **S** · Draw a low-opacity 30 px dust wedge beneath the HP labels.

**Cuteness check**

- [ ] `W-251` **S** · Low pet risk. Leave falling wing scales around an extinguished eye.

#### Frostbound Colossus · `lair-04`

**Current state.** Broad tan fists and a small chest rune read as ordinary stone.

- **Spawn and level.** P4 Rimecrest / Tundra land lair. Lair rule. Zero to two escorts by level.
- **Sprite and frames.** Forge [9], size 3 (2.0×). Idle 8 battle slots at 10 slots/s (4 base). Base hue 20°. Attack none, hit none, death none as dedicated frames.
- **Boss yes.** Boss kit. Family 9 Golem, weakness storm, copy element earth.

**Size/presence**

- [ ] `W-252` **S** · Extend one raised fist 4 px from the resting outline on the slam beat.

**Detail/art**

- [ ] `W-253` **M** · Give it jagged ice shelves and a cyan crack from eye to chest to match Frostbound.

**Animations**

- [ ] `W-254` **M** · Add 5 slam frames and 3 falling-ice defeat frames.

**Attacks**

- [ ] `W-255` **M** · Turn Sweep into Ice Shelf. Show a floor crack before a single group-wide release.

**Attack VFX / fun-to-watch**

- [ ] `W-256` **S** · Send pale ice lines outward and cap the bright impact at 120 ms.

**Cuteness check**

- [ ] `W-257` **S** · Low cute risk. Leave an unlit core among the melting ice blocks.

#### Cinderwing Drake · `lair-05`

**Current state.** Bright cyan scales and dark wings clash with the name Cinderwing.

- **Spawn and level.** P5 Ember Ruins / Lava land lair. Lair rule. Zero to two escorts by level.
- **Sprite and frames.** Forge [15], size 3 (2.0×). Idle 8 battle slots at 18 slots/s (4 base). Base hue 195°. Attack none, hit none, death none as dedicated frames.
- **Boss yes.** Boss kit. Family 15 Drake, weakness ice, copy element fire.

**Size/presence**

- [ ] `W-258` **S** · Enlarge the nearer wing 4 logical px at full flare, checking escort and HUD clearance.

**Detail/art**

- [ ] `W-259` **M** · Replace cyan with charcoal scales, orange throat and lit cinder veins on the wings.

**Animations**

- [ ] `W-260` **M** · Add 5 chest-charge/fire-release poses and 2 smoldering recoil poses.

**Attacks**

- [ ] `W-261` **M** · Swap Sweep for Cinder Breath. Warn with an amber throat before releasing a target-wide fan.

**Attack VFX / fun-to-watch**

- [ ] `W-262` **S** · Stretch a plume of 6 ember clusters from its jaw along the damage front.

**Cuteness check**

- [ ] `W-263` **S** · Moderate hatchling risk. Use a jagged neck silhouette and a dive into ash at defeat.

#### Tidecrown Crab · `lair-06`

**Current state.** Red shell and spaced-out eyes read as a larger Crab.

- **Spawn and level.** P6 Glasscoral Shoals / Coast land lair. Lair rule. Zero to two escorts by level.
- **Sprite and frames.** Forge [7], size 3 (2.0×). Idle 8 battle slots at 10 slots/s (4 base). Base hue 350°. Attack none, hit none, death none as dedicated frames.
- **Boss yes.** Boss kit. Family 7 Crab, weakness storm, copy element slash.

**Size/presence**

- [ ] `W-264` **S** · Raise the shell crown 4 px into the gap between the claw tips.

**Detail/art**

- [ ] `W-265` **M** · Add a coral circlet and asymmetrical barnacle crust on the large claw.

**Animations**

- [ ] `W-266` **M** · Add 5 claw-closure poses and a 3-step shell tuck for defeat.

**Attacks**

- [ ] `W-267` **M** · Replace Crushing Blow with Crown Clamp, lifting one claw and previewing one target for the prep turn.

**Attack VFX / fun-to-watch**

- [ ] `W-268` **S** · Send two inward foam crescents to meet on the target.

**Cuteness check**

- [ ] `W-269` **S** · Moderate cartoon risk. Let the crown float as the crab sinks away.

#### Skyhorn Charger · `lair-07`

**Current state.** Green Boar and silver plate share the starter guardian silhouette.

- **Spawn and level.** P7 Skyspire Steppe / Hills land lair. Lair rule. Zero to two escorts by level.
- **Sprite and frames.** Forge [14], size 3 (2.0×). Idle 8 battle slots at 10 slots/s (4 base). Base hue 90°. Attack none, hit none, death none as dedicated frames.
- **Boss yes.** Boss kit. Family 14 Boar, weakness ice, copy element earth.

**Size/presence**

- [ ] `W-270` **S** · Extend the forehead horn by 5 px and narrow the rear torso by 2 px.

**Detail/art**

- [ ] `W-271` **M** · Give the forequarters a ridged horn and cloud-tone shoulder armor.

**Animations**

- [ ] `W-272` **M** · Add 4 airborne bound and 2 grounded skid poses.

**Attacks**

- [ ] `W-273` **M** · Give Crushing Blow a one-turn Skydive tell with a traveling shadow above a single target.

**Attack VFX / fun-to-watch**

- [ ] `W-274` **S** · Draw a 15 px thin wind ribbon that collapses at landing.

**Cuteness check**

- [ ] `W-275` **S** · Moderate livestock read. Leave a spinning armor band and a dust escape.

#### Prism Heart · `lair-08`

**Current state.** Green crystal has a large solid facet and tiny satellites.

- **Spawn and level.** P8 Starfall Crater / Mountains land lair. Lair rule. Zero to two escorts by level.
- **Sprite and frames.** Forge [11], size 3 (2.0×). Idle 8 battle slots at 10 slots/s (4 base). Base hue 130°. Attack none, hit none, death none as dedicated frames.
- **Boss yes.** Boss kit. Family 11 Crystal, weakness earth, copy element holy.

**Size/presence**

- [ ] `W-276` **S** · Move the satellites 4 px farther out for a wider pulse silhouette.

**Detail/art**

- [ ] `W-277` **M** · Add three internal lattice lines and a warm core distinct from the ordinary eye.

**Animations**

- [ ] `W-278` **M** · Animate 6 ring-collapse-and-refraction poses and 3 facet-split defeat poses.

**Attacks**

- [ ] `W-279` **M** · Turn Sweep into Prism Split. Show one runic facet per hero before resolving the split beam.

**Attack VFX / fun-to-watch**

- [ ] `W-280` **S** · Render 3 narrow beam segments with a short white-to-mint fade.

**Cuteness check**

- [ ] `W-281` **S** · Low pet risk. Crack the central glow into facets that fade independently.

#### Veil Warden · `lair-09`

**Current state.** Gold Drake with the same wing profile as other drakes.

- **Spawn and level.** P9 The Veilward Rim / Veil land lair. Lair rule. Zero to two escorts by level.
- **Sprite and frames.** Forge [15], size 3 (2.0×). Idle 8 battle slots at 18 slots/s (4 base). Base hue 50°. Attack none, hit none, death none as dedicated frames.
- **Boss yes.** Boss kit. Family 15 Drake, weakness ice, copy element fire.

**Size/presence**

- [ ] `W-282` **S** · Raise a 5 px mantle behind the horns to change its resting height.

**Detail/art**

- [ ] `W-283` **M** · Paint a near-black wing perimeter and a pale inner rim with broken veil markings.

**Animations**

- [ ] `W-284` **M** · Add 5 veil-unfurl attack poses and 3 cloak-inversion defeat poses.

**Attacks**

- [ ] `W-285` **M** · Replace the first enraged Sweep with Veil Rift, previewing all targeted heroes as dim floor silhouettes.

**Attack VFX / fun-to-watch**

- [ ] `W-286` **S** · Fold a pair of dark ribbons into a 130 ms rim light at impact.

**Cuteness check**

- [ ] `W-287` **S** · Low mascot risk with a masked head. End in a strip of dissipating veil.

### Sea lair guardians

#### Kraken Matriarch · `sea-lair-00`

**Current state.** May be a flat-sailed ship despite the Matriarch name.

- **Spawn and level.** Ocean region maelstrom. Lair rule, always alone.
- **Sprite and frames.** Hand-drawn sea `ghost` (even) or `kraken` (odd), size 3 (1.7×). Idle time-driven (no fixed frames), with ship bob/opacity/lanterns or kraken swell/sway/blink, plus two-state foam in either form. Attack none, hit none, death none as dedicated frames.
- **Boss yes.** Boss kit at hue 190°. Attack index 6 Serpent under both art forms. Weakness/copy storm/ice as kraken and holy/shadow as ship.

**Size/presence**

- [ ] `W-288` **S** · Use the Kraken’s class-3 1.7× scale with a raised central arm silhouette.

**Detail/art**

- [ ] `W-289` **M** · Give the Matriarch a jagged head ridge and two thicker front arms once its art is mapped by name.

**Animations**

- [ ] `W-290` **M** · Add 5 crossing-arm Sweep poses and a 3-pose all-arm sink.

**Attacks**

- [ ] `W-291` **M** · Replace Crushing Blow with Grapple using a one-turn coil around one marked target.

**Attack VFX / fun-to-watch**

- [ ] `W-292` **S** · Drive a small foam sheet across the two front arms on impact.

**Cuteness check**

- [ ] `W-293` **S** · Moderate mascot risk. Reduce eye size by 1 px and keep focus on the sinking arms.

#### Hollow Galleon · `sea-lair-01`

**Current state.** May be a purple squid despite the Galleon name.

- **Spawn and level.** Ocean region maelstrom. Lair rule, always alone.
- **Sprite and frames.** Hand-drawn sea `ghost` (even) or `kraken` (odd), size 3 (1.7×). Idle time-driven (no fixed frames), with ship bob/opacity/lanterns or kraken swell/sway/blink, plus two-state foam in either form. Attack none, hit none, death none as dedicated frames.
- **Boss yes.** Boss kit at hue 190°. Attack index 6 Serpent under both art forms. Weakness/copy storm/ice as kraken and holy/shadow as ship.

**Size/presence**

- [ ] `W-294` **S** · At 1.7×, lift a 4 px pennant and check mast clearance under the boss label.

**Detail/art**

- [ ] `W-295` **M** · Give the galleon a cracked lantern prow and three readable gunports in the mapped ship art.

**Animations**

- [ ] `W-296` **M** · Add 4 broadsiding hull poses and 3 stages of sail collapse.

**Attacks**

- [ ] `W-297` **M** · Turn Sweep into Lantern Volley with gunports lighting in the order of the hit queue.

**Attack VFX / fun-to-watch**

- [ ] `W-298` **S** · Open 3 pea-green muzzle flashes that trail off into individual smoke wisps.

**Cuteness check**

- [ ] `W-299` **S** · No pet read. Extinguish the lanterns one at a time during the sink.

#### Abyssal Leviathan · `sea-lair-02`

**Current state.** Parity chooses a ship or squid, never a visible long body.

- **Spawn and level.** Ocean region maelstrom. Lair rule, always alone.
- **Sprite and frames.** Hand-drawn sea `ghost` (even) or `kraken` (odd), size 3 (1.7×). Idle time-driven (no fixed frames), with ship bob/opacity/lanterns or kraken swell/sway/blink, plus two-state foam in either form. Attack none, hit none, death none as dedicated frames.
- **Boss yes.** Boss kit at hue 190°. Attack index 6 Serpent under both art forms. Weakness/copy storm/ice as kraken and holy/shadow as ship.

**Size/presence**

- [ ] `W-300` **M** · Stage a ~90 logical px diagonal leviathan with a fixed point at its head.

**Detail/art**

- [ ] `W-301` **L** · Draw a jaw and 3 partly submerged spinal humps for a recognizable sea guardian.

**Animations**

- [ ] `W-302` **M** · Add 5 breach poses and 3 submerge poses, holding the tail silhouette through impact.

**Attacks**

- [ ] `W-303` **M** · Replace Crushing Blow with Breach, using a dark foam-edged oval to preview the target for one turn.

**Attack VFX / fun-to-watch**

- [ ] `W-304` **S** · Lift a short water curtain behind the head and place the damage float above it.

**Cuteness check**

- [ ] `W-305` **S** · Low pet risk. Fade the body underwater before the final ripple.

#### Tidecrown Crab · `sea-lair-03`

**Current state.** Ship or squid shares a name with the red land lair Crab.

- **Spawn and level.** Ocean region maelstrom. Lair rule, always alone.
- **Sprite and frames.** Hand-drawn sea `ghost` (even) or `kraken` (odd), size 3 (1.7×). Idle time-driven (no fixed frames), with ship bob/opacity/lanterns or kraken swell/sway/blink, plus two-state foam in either form. Attack none, hit none, death none as dedicated frames.
- **Boss yes.** Boss kit at hue 190°. Attack index 6 Serpent under both art forms. Weakness/copy storm/ice as kraken and holy/shadow as ship.

**Size/presence**

- [ ] `W-306` **S** · Size the dedicated shell for about 70 logical px claw-to-claw.

**Detail/art**

- [ ] `W-307` **M** · Adapt the land Tidecrown palette with dark wet legs and an asymmetrical reef-encrusted claw.

**Animations**

- [ ] `W-308` **M** · Add 5 claw-cross Sweep poses and a 3-step retreat underwater.

**Attacks**

- [ ] `W-309` **M** · Use Tidal Clamp as Crushing Blow with a one-turn shadow of the open claw.

**Attack VFX / fun-to-watch**

- [ ] `W-310` **S** · Pop a wide foam ring and two bright shell chips on the clamp tick.

**Cuteness check**

- [ ] `W-311` **S** · Moderate cartoon risk. Close the claws over the face as it sinks away.

#### Storm Serpent · `sea-lair-04`

**Current state.** Ship or squid gives no warning of a serpent or storm.

- **Spawn and level.** Ocean region maelstrom. Lair rule, always alone.
- **Sprite and frames.** Hand-drawn sea `ghost` (even) or `kraken` (odd), size 3 (1.7×). Idle time-driven (no fixed frames), with ship bob/opacity/lanterns or kraken swell/sway/blink, plus two-state foam in either form. Attack none, hit none, death none as dedicated frames.
- **Boss yes.** Boss kit at hue 190°. Attack index 6 Serpent under both art forms. Weakness/copy storm/ice as kraken and holy/shadow as ship.

**Size/presence**

- [ ] `W-312` **M** · Keep the main coil below the HP bar and extend a 64 px wake to frame it.

**Detail/art**

- [ ] `W-313` **L** · Build an S-curved serpent art variant with a jagged crest and two lit sockets.

**Animations**

- [ ] `W-314` **M** · Animate 5 crest-charge poses and a 3-frame dive after impact.

**Attacks**

- [ ] `W-315` **M** · Turn Sweep into Forked Storm, previewing the hero chain with faint forked paths.

**Attack VFX / fun-to-watch**

- [ ] `W-316` **S** · Connect each marked hero with a jittered 1 px arc, then clear the path in 180 ms.

**Cuteness check**

- [ ] `W-317` **S** · Low pet risk. Leave only grounded sparks and a thin wake after defeat.

#### Drift Jelly Queen · `sea-lair-05`

**Current state.** Ship or squid lacks the floating bell of a jelly queen.

- **Spawn and level.** Ocean region maelstrom. Lair rule, always alone.
- **Sprite and frames.** Hand-drawn sea `ghost` (even) or `kraken` (odd), size 3 (1.7×). Idle time-driven (no fixed frames), with ship bob/opacity/lanterns or kraken swell/sway/blink, plus two-state foam in either form. Attack none, hit none, death none as dedicated frames.
- **Boss yes.** Boss kit at hue 190°. Attack index 6 Serpent under both art forms. Weakness/copy storm/ice as kraken and holy/shadow as ship.

**Size/presence**

- [ ] `W-318` **M** · Give the bell a ~56 logical px span and suspend it above the waterline.

**Detail/art**

- [ ] `W-319` **L** · Draw a transparent crown-shaped bell and five long trailing filaments.

**Animations**

- [ ] `W-320` **M** · Add 6 bell contraction poses and 3 collapsing-ring defeat poses.

**Attacks**

- [ ] `W-321` **M** · Replace Fury with Crown Pulse, adding a broad ring telegraph before the enraged version.

**Attack VFX / fun-to-watch**

- [ ] `W-322` **S** · Send low-opacity dots through the bell edge into two radial ripples.

**Cuteness check**

- [ ] `W-323` **S** · Moderate mascot risk if given a face. Use an off-center glow and no eyes.

### Dungeon Captains

#### Slime Captain · `captain-00`

**Current state.** Great Slime silhouette at the stair gate.

- **Spawn and level.** 3–5-floor dungeon stair gate, single mini-boss selected by place-ID hash modulo the region roster length. Dungeon rule at floor index 1 or 2. Palette/hue choices P0 (110°), P2 (30°), P3 (160°), P6 (185°).
- **Sprite and frames.** Forge [0], size 2 (1.4×). Idle 8 battle slots at 10 slots/s (4 base). Attack none, hit none, death none as dedicated frames.
- **Mini-boss yes, full boss no.** `boss=false` with a Captain encounter toast, increased gold payout and the normal single-target move. Bite (style 0, lunge + tooth marks). Family weakness fire/storm. Copy element earth when this is the encounter lead.

**Size/presence**

- [ ] `W-324` **S** · Add a 2 px raised shape on the upper gel rim.

**Detail/art**

- [ ] `W-325` **S** · Show a suspended stair-key silhouette through the center of the gel.

**Animations**

- [ ] `W-326` **M** · Give Bite 4 Captain-specific poses as the suspended key twists with the compression.

**Attacks**

- [ ] `W-327` **M** · Add a bigger Gel Lob on its second turn with one held recoil cue.

**Attack VFX / fun-to-watch**

- [ ] `W-328` **S** · Make the key glint at release and drop two gel drops from the hit.

**Cuteness check**

- [ ] `W-329` **S** · High mascot risk. Defeat with a gel split and a stationary key drop.

#### Beetle Captain · `captain-01`

**Current state.** Great Beetle horn and case are the only rank cues.

- **Spawn and level.** 3–5-floor dungeon stair gate, single mini-boss selected by place-ID hash modulo the region roster length. Dungeon rule at floor index 1 or 2. Palette/hue choices P1 (140°), P5 (35°).
- **Sprite and frames.** Forge [1], size 2 (1.4×). Idle 8 battle slots at 10 slots/s (4 base). Attack none, hit none, death none as dedicated frames.
- **Mini-boss yes, full boss no.** `boss=false` with a Captain encounter toast, increased gold payout and the normal single-target move. Ram (style 1, charge + expanding dust). Family weakness fire. Copy element earth when this is the encounter lead.

**Size/presence**

- [ ] `W-330` **S** · Add a 2 px shoulder plate on the horn side.

**Detail/art**

- [ ] `W-331` **S** · Mark the shell with a single pale rank stripe.

**Animations**

- [ ] `W-332` **M** · Hold the lowered horn in frame 2 of a 4-pose Ram.

**Attacks**

- [ ] `W-333` **M** · Add a one-turn wing-case brace on round two before its follow-up Ram.

**Attack VFX / fun-to-watch**

- [ ] `W-334` **S** · Rattle 3 shell chips out of the brace impact.

**Cuteness check**

- [ ] `W-335` **S** · Low pet risk. Leave the escutcheon behind when the shell folds.

#### Wisp Captain · `captain-02`

**Current state.** Great Wisp remains a small bright lamp face.

- **Spawn and level.** 3–5-floor dungeon stair gate, single mini-boss selected by place-ID hash modulo the region roster length. Dungeon rule at floor index 1 or 2. Palette/hue choices P3 (190°), P5 (15°), P7 (300°), P8 (290°).
- **Sprite and frames.** Forge [2], size 2 (1.4×). Idle 8 battle slots at 10 slots/s (4 base). Attack none, hit none, death none as dedicated frames.
- **Mini-boss yes, full boss no.** `boss=false` with a Captain encounter toast, increased gold payout and the normal single-target move. Gust (style 3, cast lift + vertical bolt and starburst). Family weakness holy. Copy element storm when this is the encounter lead.

**Size/presence**

- [ ] `W-336` **S** · Extend the tail 3 px into a loop during its cast tell.

**Detail/art**

- [ ] `W-337` **S** · Outline the core with three square stones to look like a bound dungeon flame.

**Animations**

- [ ] `W-338` **M** · Add a 4-pose cast where the binding stones spread then rejoin.

**Attacks**

- [ ] `W-339` **M** · Add Gate Gust on turn two, with two marked targets and lower per-target damage.

**Attack VFX / fun-to-watch**

- [ ] `W-340` **S** · Reverse three embers into the center before firing from the flame.

**Cuteness check**

- [ ] `W-341` **S** · Moderate mascot risk. Close the bound core into its stone ring on defeat.

#### Wolf Captain · `captain-03`

**Current state.** Large version of the pet-like Wolf.

- **Spawn and level.** 3–5-floor dungeon stair gate, single mini-boss selected by place-ID hash modulo the region roster length. Dungeon rule at floor index 1 or 2. Palette/hue choices P0 (35°), P1 (210°), P4 (200°), P7 (250°).
- **Sprite and frames.** Forge [3], size 2 (1.4×). Idle 8 battle slots at 10 slots/s (4 base). Attack none, hit none, death none as dedicated frames.
- **Mini-boss yes, full boss no.** `boss=false` with a Captain encounter toast, increased gold payout and the normal single-target move. Bite (style 0, lunge + tooth marks). Family weakness fire. Copy element slash when this is the encounter lead.

**Size/presence**

- [ ] `W-342` **S** · After the queued Wolf art lands, validate the 1.4× Captain’s clearance over the stairs.

**Detail/art**

- [ ] `W-343` **S** · After the redesign, test a 2 px shadow ridge for readability as a rank cue.

**Animations**

- [ ] `W-344` **M** · After the redesign, fit a 4-pose Captain Pounce to the new silhouette.

**Attacks**

- [ ] `W-345` **M** · Give the Captain a 250 ms group-facing warning growl before the first Pounce.

**Attack VFX / fun-to-watch**

- [ ] `W-346` **S** · Trace a two-stroke shadow streak into the Pounce landing.

**Cuteness check**

Use the lead’s Shadow Wolf redesign for this shared silhouette.

#### Mushroom Captain · `captain-04`

**Current state.** Spotted cap and stubby feet look identical to a Great.

- **Spawn and level.** 3–5-floor dungeon stair gate, single mini-boss selected by place-ID hash modulo the region roster length. Dungeon rule at floor index 1 or 2. Palette/hue choices P0 (20°), P1 (30°).
- **Sprite and frames.** Forge [4], size 2 (1.4×). Idle 8 battle slots at 10 slots/s (4 base). Attack none, hit none, death none as dedicated frames.
- **Mini-boss yes, full boss no.** `boss=false` with a Captain encounter toast, increased gold payout and the normal single-target move. Spores (style 2, arcing square projectile + colored impact cross). Family weakness fire. Copy element shadow when this is the encounter lead.

**Size/presence**

- [ ] `W-347` **S** · Add a taller cap by 2 logical px as a rank cue.

**Detail/art**

- [ ] `W-348` **S** · Paint one broken white ring along the rim.

**Animations**

- [ ] `W-349` **M** · Add 4 heavy cap-quiver poses ahead of its first Spores.

**Attacks**

- [ ] `W-350` **M** · Add an alternating Stair Spores burst with a 250 ms ring preview.

**Attack VFX / fun-to-watch**

- [ ] `W-351` **S** · Let two of the attack flecks visibly land on the step line.

**Cuteness check**

- [ ] `W-352` **S** · High cute risk. Retract the feet and leave a dormant cap.

#### Bat Captain · `captain-05`

**Current state.** Wide Great Bat with ordinary eyes and wing outline.

- **Spawn and level.** 3–5-floor dungeon stair gate, single mini-boss selected by place-ID hash modulo the region roster length. Dungeon rule at floor index 1 or 2. Palette/hue choices P0 (280°), P1 (260°), P4 (220°), P7 (270°).
- **Sprite and frames.** Forge [5], size 2 (1.4×). Idle 8 battle slots at 18 slots/s (4 base). Attack none, hit none, death none as dedicated frames.
- **Mini-boss yes, full boss no.** `boss=false` with a Captain encounter toast, increased gold payout and the normal single-target move. Bite (style 0, lunge + tooth marks). Family weakness storm. Copy element shadow when this is the encounter lead.

**Size/presence**

- [ ] `W-353` **S** · Extend the first wing bend 2 px on each side during its entry.

**Detail/art**

- [ ] `W-354` **S** · Add one asymmetrical notch in the wing tip and a bright inner rib.

**Animations**

- [ ] `W-355` **M** · Add 5 dive poses with a held wings-high warning.

**Attacks**

- [ ] `W-356` **M** · Give the Captain a second-turn dive that briefly marks a hero.

**Attack VFX / fun-to-watch**

- [ ] `W-357` **S** · Show one thin fall streak and a crescent at contact.

**Cuteness check**

- [ ] `W-358` **S** · Moderate cute risk. Let it climb out of the frame on defeat.

#### Serpent Captain · `captain-06`

**Current state.** Great coiled Serpent with no stair-guard cue.

- **Spawn and level.** 3–5-floor dungeon stair gate, single mini-boss selected by place-ID hash modulo the region roster length. Dungeon rule at floor index 1 or 2. Palette/hue choices P2 (50°), P3 (150°), P6 (160°).
- **Sprite and frames.** Forge [6], size 2 (1.4×). Idle 8 battle slots at 10 slots/s (4 base). Attack none, hit none, death none as dedicated frames.
- **Mini-boss yes, full boss no.** `boss=false` with a Captain encounter toast, increased gold payout and the normal single-target move. Venom (style 2, arcing square projectile + colored impact cross). Family weakness ice. Copy element ice when this is the encounter lead.

**Size/presence**

- [ ] `W-359` **S** · Raise the collar 2 px above the highest coil in its tell.

**Detail/art**

- [ ] `W-360` **S** · Add a pale diamond patch behind the head.

**Animations**

- [ ] `W-361` **M** · Give its hood 3 fan-out poses and 2 close poses for a hit response.

**Attacks**

- [ ] `W-362` **M** · Add a second-turn Fang Lunge as an alternative to Venom, with fangs visible before impact.

**Attack VFX / fun-to-watch**

- [ ] `W-363` **S** · Send a 4 px thin fang streak along the lunge direction.

**Cuteness check**

- [ ] `W-364` **S** · Low pet risk. Fade down the tail after the head withdraws.

#### Crab Captain · `captain-07`

**Current state.** Great Crab’s two raised claws look evenly matched.

- **Spawn and level.** 3–5-floor dungeon stair gate, single mini-boss selected by place-ID hash modulo the region roster length. Dungeon rule at floor index 1 or 2. Palette/hue choices P2 (20°), P6 (170°).
- **Sprite and frames.** Forge [7], size 2 (1.4×). Idle 8 battle slots at 10 slots/s (4 base). Attack none, hit none, death none as dedicated frames.
- **Mini-boss yes, full boss no.** `boss=false` with a Captain encounter toast, increased gold payout and the normal single-target move. Pinch (style 0, lunge + tooth marks). Family weakness storm. Copy element slash when this is the encounter lead.

**Size/presence**

- [ ] `W-365` **S** · Increase one claw’s outer height by 3 px during its wind-up.

**Detail/art**

- [ ] `W-366` **S** · Add a stripe to the heavy pincer and darken its open notch.

**Animations**

- [ ] `W-367` **M** · Add 4 poses so the heavy claw takes weight before it snaps.

**Attacks**

- [ ] `W-368` **M** · Cue Heavy Pinch every second turn with a marked hero and raised claw.

**Attack VFX / fun-to-watch**

- [ ] `W-369` **S** · Compress two 3 px slashes into the claw-notch direction at impact.

**Cuteness check**

- [ ] `W-370` **S** · Moderate cartoon risk. Scuttle out sideways after releasing the stairs.

#### Imp Captain · `captain-08`

**Current state.** Great Imp lacks an extra casting prop or uniform cue.

- **Spawn and level.** 3–5-floor dungeon stair gate, single mini-boss selected by place-ID hash modulo the region roster length. Dungeon rule at floor index 1 or 2. Palette/hue choices P3 (300°), P5 (0°), P7 (290°), P9 (230°).
- **Sprite and frames.** Forge [8], size 2 (1.4×). Idle 8 battle slots at 10 slots/s (4 base). Attack none, hit none, death none as dedicated frames.
- **Mini-boss yes, full boss no.** `boss=false` with a Captain encounter toast, increased gold payout and the normal single-target move. Hex (style 3, cast lift + vertical bolt and starburst). Family weakness holy. Copy element fire when this is the encounter lead.

**Size/presence**

- [ ] `W-371` **S** · Lift its spade tail 3 px during the warning pose.

**Detail/art**

- [ ] `W-372` **S** · Add a small rune brand on one ear and a brighter wing edge.

**Animations**

- [ ] `W-373` **M** · Animate 4 tail-and-hand casting poses for the second-turn Hex.

**Attacks**

- [ ] `W-374` **M** · Add Counter Hex, previewing the target that last struck it if that hero is eligible.

**Attack VFX / fun-to-watch**

- [ ] `W-375` **S** · Draw a warm loop from its tail to the raised casting hand.

**Cuteness check**

- [ ] `W-376` **S** · Low pet risk. End with a fading rune and puff of smoke.

#### Golem Captain · `captain-09`

**Current state.** Great Golem reads as ordinary stone with subtle chest dots.

- **Spawn and level.** 3–5-floor dungeon stair gate, single mini-boss selected by place-ID hash modulo the region roster length. Dungeon rule at floor index 1 or 2. Palette/hue choices P4 (210°), P5 (25°), P8 (300°), P9 (260°).
- **Sprite and frames.** Forge [9], size 2 (1.4×). Idle 8 battle slots at 10 slots/s (4 base). Attack none, hit none, death none as dedicated frames.
- **Mini-boss yes, full boss no.** `boss=false` with a Captain encounter toast, increased gold payout and the normal single-target move. Slam (style 1, charge + expanding dust). Family weakness storm. Copy element earth when this is the encounter lead.

**Size/presence**

- [ ] `W-377` **S** · Add 2 px over one shoulder as a stone pauldron.

**Detail/art**

- [ ] `W-378` **S** · Shape the chest rune like a barred door, with a bright center.

**Animations**

- [ ] `W-379` **M** · Add 3 brace and 4 slam poses with exaggerated elbow movement.

**Attacks**

- [ ] `W-380` **M** · Alternate Slam with Gate Brace, visibly bracing before its next regular-damage hit.

**Attack VFX / fun-to-watch**

- [ ] `W-381` **S** · Kick three flat stones forward from the planted foot.

**Cuteness check**

- [ ] `W-382` **S** · Low cute risk. Let the pauldron fall last as the ruin collapses.

#### Treant Captain · `captain-10`

**Current state.** Great Treant retains the small round leaf clusters.

- **Spawn and level.** 3–5-floor dungeon stair gate, single mini-boss selected by place-ID hash modulo the region roster length. Dungeon rule at floor index 1 or 2. Palette/hue choices P1 (95°), P9 (220°).
- **Sprite and frames.** Forge [10], size 2 (1.4×). Idle 8 battle slots at 10 slots/s (4 base). Attack none, hit none, death none as dedicated frames.
- **Mini-boss yes, full boss no.** `boss=false` with a Captain encounter toast, increased gold payout and the normal single-target move. Root lash (style 1, charge + expanding dust). Family weakness fire. Copy element earth when this is the encounter lead.

**Size/presence**

- [ ] `W-383` **S** · Broaden roots by 3 logical px near the feet.

**Detail/art**

- [ ] `W-384` **S** · Make the stair-side branch bent like a shepherd’s crook.

**Animations**

- [ ] `W-385` **M** · Add 4 root-plant poses before its first Root lash.

**Attacks**

- [ ] `W-386` **M** · Add Stair Snag on every third turn, shown as two curved roots beneath the marked hero.

**Attack VFX / fun-to-watch**

- [ ] `W-387` **S** · Draw growing root segments with two leaf specks at release.

**Cuteness check**

- [ ] `W-388` **S** · Moderate tree-person empathy. End in a still trunk with closed bark seams.

#### Crystal Captain · `captain-11`

**Current state.** Great Crystal has three satellites with small separation.

- **Spawn and level.** 3–5-floor dungeon stair gate, single mini-boss selected by place-ID hash modulo the region roster length. Dungeon rule at floor index 1 or 2. Palette/hue choices P4 (190°), P6 (175°), P8 (310°), P9 (200°).
- **Sprite and frames.** Forge [11], size 2 (1.4×). Idle 8 battle slots at 10 slots/s (4 base). Attack none, hit none, death none as dedicated frames.
- **Mini-boss yes, full boss no.** `boss=false` with a Captain encounter toast, increased gold payout and the normal single-target move. Shard (style 3, cast lift + vertical bolt and starburst). Family weakness earth. Copy element holy when this is the encounter lead.

**Size/presence**

- [ ] `W-389` **S** · Open the satellite radius by 3 px for the stair guard.

**Detail/art**

- [ ] `W-390` **S** · Tint the center pale gold while keeping the base biome hue on the main facets.

**Animations**

- [ ] `W-391` **M** · Add 4 inward-spin Shard poses and a 2-frame facet blink on hit.

**Attacks**

- [ ] `W-392` **M** · Launch a second-turn Double Shard with two satellites briefly tracking separate heroes.

**Attack VFX / fun-to-watch**

- [ ] `W-393` **S** · Build two small trailing fragments from the caster’s satellite sockets.

**Cuteness check**

- [ ] `W-394` **S** · Low pet risk. Leave a low unlit gem at the defeat anchor.

#### Moth Captain · `captain-12`

**Current state.** Great Moth has prominent eye and round wing markings.

- **Spawn and level.** 3–5-floor dungeon stair gate, single mini-boss selected by place-ID hash modulo the region roster length. Dungeon rule at floor index 1 or 2. Palette/hue choices P3 (280°), P6 (195°), P8 (320°), P9 (280°).
- **Sprite and frames.** Forge [12], size 2 (1.4×). Idle 8 battle slots at 18 slots/s (4 base). Attack none, hit none, death none as dedicated frames.
- **Mini-boss yes, full boss no.** `boss=false` with a Captain encounter toast, increased gold payout and the normal single-target move. Dust (style 3, cast lift + vertical bolt and starburst). Family weakness fire. Copy element shadow when this is the encounter lead.

**Size/presence**

- [ ] `W-395` **S** · Broaden the lower wings by 3 px in its stair idle.

**Detail/art**

- [ ] `W-396` **S** · Put a single checker stripe on each upper wing to signal rank.

**Animations**

- [ ] `W-397` **M** · Add 4 poses for a deliberate wingclap before Dust.

**Attacks**

- [ ] `W-398` **M** · Add Dust Veil on round two, with a wide wing pose previewing two targets.

**Attack VFX / fun-to-watch**

- [ ] `W-399` **S** · Send 4 pale scale flecks along the dust front.

**Cuteness check**

- [ ] `W-400` **S** · Low pet risk. Close the pupil and drop a few scales in defeat.

#### Scorpion Captain · `captain-13`

**Current state.** Great Scorpion’s tail owns the silhouette.

- **Spawn and level.** 3–5-floor dungeon stair gate, single mini-boss selected by place-ID hash modulo the region roster length. Dungeon rule at floor index 1 or 2. Palette/hue choices P2 (40°).
- **Sprite and frames.** Forge [13], size 2 (1.4×). Idle 8 battle slots at 10 slots/s (4 base). Attack none, hit none, death none as dedicated frames.
- **Mini-boss yes, full boss no.** `boss=false` with a Captain encounter toast, increased gold payout and the normal single-target move. Sting (style 2, arcing square projectile + colored impact cross). Family weakness ice. Copy element slash when this is the encounter lead.

**Size/presence**

- [ ] `W-401` **S** · Extend the lifted barb 3 px during its warning.

**Detail/art**

- [ ] `W-402` **S** · Give the Captain one worn pincer and one pale barb stripe.

**Animations**

- [ ] `W-403` **M** · Add 4 delayed-Sting poses with a high, still warning pose.

**Attacks**

- [ ] `W-404` **M** · Add a feigned claw snap before a second-turn Tail Sting at the marked target.

**Attack VFX / fun-to-watch**

- [ ] `W-405` **S** · Attach a tiny green drop to the lifted barb before launch.

**Cuteness check**

- [ ] `W-406` **S** · Low pet risk. Let the tail fold flat and fade rapidly after defeat.

#### Boar Captain · `captain-14`

**Current state.** Great Boar’s plate is similar to its guardian cousins.

- **Spawn and level.** 3–5-floor dungeon stair gate, single mini-boss selected by place-ID hash modulo the region roster length. Dungeon rule at floor index 1 or 2. Palette/hue choices P7 (260°).
- **Sprite and frames.** Forge [14], size 2 (1.4×). Idle 8 battle slots at 10 slots/s (4 base). Attack none, hit none, death none as dedicated frames.
- **Mini-boss yes, full boss no.** `boss=false` with a Captain encounter toast, increased gold payout and the normal single-target move. Gore (style 1, charge + expanding dust). Family weakness ice. Copy element earth when this is the encounter lead.

**Size/presence**

- [ ] `W-407` **S** · Raise the front armor 2 px in the Gore wind-up.

**Detail/art**

- [ ] `W-408` **S** · Add a cracked stair-guard emblem in the middle of the back plate.

**Animations**

- [ ] `W-409` **M** · Give it 4 short footwork poses between hoof-scrape and Gore.

**Attacks**

- [ ] `W-410` **M** · Replace the second Gore with Gate Ram and show a narrow floor lane during the tell.

**Attack VFX / fun-to-watch**

- [ ] `W-411` **S** · Draw two dust streaks along the lane instead of a circular spray.

**Cuteness check**

- [ ] `W-412` **S** · Moderate livestock read. Drop a plate and exit in dust.

#### Drake Captain · `captain-15`

**Current state.** Great Drake’s throat and wing look like the wild version.

- **Spawn and level.** 3–5-floor dungeon stair gate, single mini-boss selected by place-ID hash modulo the region roster length. Dungeon rule at floor index 1 or 2. Palette/hue choices P5 (10°), P8 (330°), P9 (250°).
- **Sprite and frames.** Forge [15], size 2 (1.4×). Idle 8 battle slots at 18 slots/s (4 base). Attack none, hit none, death none as dedicated frames.
- **Mini-boss yes, full boss no.** `boss=false` with a Captain encounter toast, increased gold payout and the normal single-target move. Fire (style 2, arcing square projectile + colored impact cross). Family weakness ice. Copy element fire when this is the encounter lead.

**Size/presence**

- [ ] `W-413` **S** · Lift the alert head by 3 px above the wing root.

**Detail/art**

- [ ] `W-414` **S** · Give the close wing a pale hooked edge and a brighter throat patch.

**Animations**

- [ ] `W-415` **M** · Add 4 held-breath and release poses for the Captain’s Fire.

**Attacks**

- [ ] `W-416` **M** · Add a short-range Warm Gust on its second turn, telegraphed by wing position.

**Attack VFX / fun-to-watch**

- [ ] `W-417` **S** · Shape a thin orange jet from the muzzle and fade three sparks at the target.

**Cuteness check**

- [ ] `W-418` **S** · Moderate hatchling read. Leave a drifting scale as it retreats.

### Generated dungeon bosses

#### Local dungeon boss · `dungeon-local`

**Current state.** Place-name boss uses its region guardian silhouette across dungeon themes.

- **Spawn and level.** Caves, towers, volcanoes, ordinary ruins, wrecks, wonders and other dungeons with the default final-boss naming rule. Dungeon rule at the last floor. Display name is `<Archetype> of <place>`.
- **Sprite and frames.** Forge, size 3 (2.0×). Uses the containing region’s palette boss and hue listed above, seeded with the place ID hash. Idle 8 battle slots (4 base), at 10 slots/s normally and 18 for Moth or Drake. Attack none, hit none, death none as dedicated frames.
- **Boss yes.** Boss kit. Family weakness and copy element follow the generated archetype in the palette table.

**Size/presence**

- [ ] `W-419` **M** · Give each dungeon theme one boss-scale silhouette attachment bounded within the current 60 px class-3 layout box.

**Detail/art**

- [ ] `W-420` **M** · Add one theme-specific material overlay, such as ice fractures or waterlogged planks, sampled across P0–P9.

**Animations**

- [ ] `W-421` **M** · Add a 4-pose entry keyed to the dungeon doorway and 3 breakup poses keyed to its theme.

**Attacks**

- [ ] `W-422` **M** · Tie the existing boss Sweep slot to one thematic attack with a distinct target cue in each dungeon theme.

**Attack VFX / fun-to-watch**

- [ ] `W-423` **S** · Leave a 6 px dungeon-colored ground decal for the first 250 ms after impact.

**Cuteness check**

- [ ] `W-424` **S** · Apply the base family’s defeat alternative to the dungeon form too, especially the Boar and Drake variants.

#### The Fallen King / Queen · `dungeon-fallen`

**Current state.** A king or queen can look like a Boar, Scorpion or another guardian.

- **Spawn and level.** Haunted keeps with a castle record, including haunted ruins. Dungeon rule on floor index 2. Display name is `The Fallen King <ruler>` or `The Fallen Queen <ruler>`.
- **Sprite and frames.** Forge, size 3 (2.0×). Uses the containing region’s palette boss and hue listed above, seeded with the place ID hash. Idle 8 battle slots (4 base), at 10 slots/s normally and 18 for Moth or Drake. Attack none, hit none, death none as dedicated frames.
- **Boss yes.** Boss kit. Family weakness and copy element follow the generated archetype in the palette table.

**Size/presence**

- [ ] `W-425` **M** · Keep the royal figure around 48 logical px tall to reserve space above the crown.

**Detail/art**

- [ ] `W-426` **L** **TOP10** · Give the Fallen ruler a crown and ragged humanoid mantle using one spectral body for both titles.

**Animations**

- [ ] `W-427` **M** · Animate 5 scepter attack poses, 2 crown recoil poses and 3 empty-mantle defeat poses.

**Attacks**

- [ ] `W-428` **M** · Replace generic Sweep with Royal Edict and mark its targets with pale seals during the tell.

**Attack VFX / fun-to-watch**

- [ ] `W-429` **S** · Send a mint-green seal outward from the scepter and dim it to a ring on contact.

**Cuteness check**

- [ ] `W-430` **S** · Use an empty collapsing mantle and upright crown to avoid a sad humanoid death pose.

#### The Hollow Heart · `dungeon-hollow`

**Current state.** Final boss is a palette guardian in a five-floor forge.

- **Spawn and level.** The Starforge (`pl:900`), a seeded site on or near the antipode. Starforge rule on floor index 4. Display name is always `The Hollow Heart`.
- **Sprite and frames.** Forge, size 3 (2.0×). Uses the containing region’s palette boss and hue listed above, seeded with the place ID hash. Idle 8 battle slots (4 base), at 10 slots/s normally and 18 for Moth or Drake. Attack none, hit none, death none as dedicated frames.
- **Boss yes.** Boss kit. Family weakness and copy element follow the generated archetype in the palette table.

**Size/presence**

- [ ] `W-431` **M** · Set a fixed ~56 px tall silhouette with the heart center safely beneath its HP bar.

**Detail/art**

- [ ] `W-432` **L** **TOP10** · Create a dedicated broken forge casing around a suspended, hollow core so every seed shares a recognizable finale.

**Animations**

- [ ] `W-433` **L** · Draw 6 core-opening attack poses, 3 shell impact poses and 5 collapse poses with independent shards.

**Attacks**

- [ ] `W-434` **L** · Keep the wind-up and punish window and use Forge Overload as its second-phase set piece. Preview the heat lanes for one round.

**Attack VFX / fun-to-watch**

- [ ] `W-435` **M** · Animate 3 concentric rings that shed embers in order as the casing opens, each aligned to its attack beat.

**Cuteness check**

- [ ] `W-436` **S** · Low pet risk. Keep the core faceless and let the casing cool to black before the last ember fades.

## Cross-cutting backlog

- [ ] `W-437` **M** **TOP10** · **Roster identity.** Bind each sea guardian name to one explicit art and move profile. First lock Kraken Matriarch to kraken and Hollow Galleon to ship, then give the other four named forms a clear mapping. Verify names, sprites, quest types and boss IDs across both region parities.
- [ ] `W-438` **L** **TOP10** · **Monster pose playback.** Add optional attack, hit and defeat pose sequences to the monster renderer. Sync release to the queued damage beat at 1× and Fast, preserve the feet anchor and provide the existing transform and fade as fallback. Start with Slime and Bat.
- [ ] `W-439` **M** · **Hit readability.** Add an opt-in 70 ms localized rim highlight on the struck foe, capped at one pulse per 400 ms. Keep recoil, retain existing sparks, and use a steady outline in reduced-motion mode.
- [ ] `W-440` **M** · **Damage numbers.** Reserve separate HP-bar and damage-text lanes in a six-foe fight. Fan floats from their actual victim and consolidate a boss flurry to one accumulated number after its final hit when numbers overlap.
- [ ] `W-441` **M** · **Defeat variety.** Add 3 defeat profiles within the current 0.6 s knockout window for dust/smoke, water sink and shard dissolve. Retest the 0.45 s normal victory payout so the last monster’s exit finishes visibly.
- [ ] `W-442` **M** · **Boss introductions.** Give lairs and final dungeon bosses a 0.5 s silhouette reveal with a readable nameplate before the first queue item. Reuse the current lair announcement and keep reduced motion static.
- [ ] `W-443` **M** · **Boss telegraphs.** Keep a source marker and a target or area marker visible through the full Gathering power turn. Tie the AI brace and the actual redirected target to the resolved move, and give the phase-two cue a different shape.
- [ ] `W-444` **M** · **Area hits.** Present Sweep with one shared area effect and deal its scheduled per-hero impacts through that single animation. Check 1–4 live targets, airborne heroes and escorted bosses.
- [ ] `W-445` **M** · **Group layout.** Measure each new pose envelope, not only idle, against size classes 1–3, their HP bars and foreground heroes. Check six standard foes, five with a Great, and a guardian with two escorts at 180×320.
- [ ] `W-446` **M** · **Overworld behavior.** Visualize passive, territorial and aggressive packs with an idle stance, a brief alert stance and a chase stride, using the existing 0/6/12-tile provocation rules. Keep passive fauna distinguishable before contact.
- [ ] `W-447` **M** · **Captain rank cues.** Add a common rank treatment for all 16 Captain looks using one accent and one distinct ready pose. Preserve the regional hue and the existing size-2 stats.
- [ ] `W-448` **M** · **Attack effects.** Add per-move launch and impact anchors so a muzzle, stinger, horn or claw can emit its own effect. Test in both rows of a group, in sea fights and during reduced motion.

## Source index

- Land pool order, hue assignments, display-name adjectives and named guardian tables are in [content.ts](../src/content.ts). Sprite generation and animation clocks are in [art.ts](../src/art.ts), [pix.ts](../src/pix.ts) and [bigworld/sprites.ts](../src/bigworld/sprites.ts). The design sprite-forge demo does not supply production monster frames.
- Live spawn, groups, sea roster, lair trigger, dungeon naming, boss look and battle draw all run through [world.ts](../src/world.ts). The 10 palette assignments, water tile flags, danger and sea boss names come from [bigworld/gen.ts](../src/bigworld/gen.ts). Terrain thresholds are in [bigworld/fauna.ts](../src/bigworld/fauna.ts).
- Dungeon routes, floors, place IDs and ruler names come from [bigworld/interior.ts](../src/bigworld/interior.ts), [bigworld/places.ts](../src/bigworld/places.ts) and [bigworld/gen.ts](../src/bigworld/gen.ts). The King pool is Aldric, Bramwell, Corin, Davor, Edmund, Fenwick, Garrow, Hollis, Ivor, Jory, Kestrel and Leopold. The Queen pool is Aveline, Brisa, Celestine, Dalia, Elowen, Fiora, Gwenna, Hester, Isolde, Juniper, Katrin and Liora.
- Refer to [economy.ts](../src/economy.ts) and [bigworld/pacing.ts](../src/bigworld/pacing.ts) for threat, [combat.ts](../src/combat.ts) and [jobs/battle.ts](../src/jobs/battle.ts) for attacks and damage, [party.ts](../src/party.ts) and [foe-group.ts](../src/foe-group.ts) for presentation, and [jobs/weakness.ts](../src/jobs/weakness.ts) for elemental traits.
- Wild decisions and offline abstractions live in [bigworld/engage.ts](../src/bigworld/engage.ts) and [bigworld/offline.ts](../src/bigworld/offline.ts). [quests/generate.ts](../src/quests/generate.ts) and [quests/side.ts](../src/quests/side.ts) reference the existing families as objectives.
