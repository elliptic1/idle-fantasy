# Idle Fantasy 1.1.0 — "Big World" design (rev 2: the planet)

Status: rev 2, 2026-12-06, branch `big-world`. **This replaces rev 1** (infinite flat plane, distance rings, mist walls, tap-to-walk). v1.0.0 (vc1, tag `v1.0.0` = `19a27b3`) is untouched.

> Todd: "I wanted it to be procedurally huge with lots of places to explore, the player would steer them."
> Correction: one huge procedurally generated **sphere**; always walking forward; drag-only steering; fully open, no gates; **oceans crossed by boat**.

## 1. What the player sees

- 1.0's tiny round world becomes **one huge seeded planet**. It wraps seamlessly in every direction: there is no edge and no end. Walking straight, you eventually come back round to where you started.
- The party is **always walking forward** on its own, auto-fighting, looting and visiting places it passes.
- **Steering is drag-only, as in 1.0.** Drag left/right (or ←/→) to turn the heading. There is no tap-to-walk. Let go and the party keeps walking along the new heading.
- The party **avoids terrain on its own**, but only **cliffs and mountains**. It walks around them, then returns to its heading.
- **Water is not an obstacle.** A meaningful share of the planet is **ocean**, with continents and islands. When the forward walk reaches the shore, the four heroes **board a boat**, with a smooth embark animation, and keep going. They fight **sea monsters** at sea, find islands and wrecks, and disembark smoothly on the far shore.
- **Fully open.** No gates, no mist walls, nothing to unlock. Guardians remain as optional big fights with big rewards.
- Difficulty comes from **where you are**. Each region of the planet has a danger level. Danger grows with distance from where you started, and there are tough pockets you can steer around. Your party's strength also lifts the floor (§4).
- New: towns and ports (free fast travel), dungeons, landmarks, islands, wrecks, rare Star Shards, fog of war, a **globe map** and a journal of discovered places.

Unchanged from 1.0:
- The gold pool, tap-to-spend, Upgrade best (XP levels heroes by itself since 2026-12-27), and auto-equipping loot.
- The 8 IAP products and their purchase handling.
- No ads, analytics, network use or new permissions.

Deferred: town shops; the store listing refresh (done later by Todd's team).

## 2. The planet

### 2.1 Size

| | Value |
| --- | --- |
| Tile | 1 world unit. The party walks 2.25 tiles/s, as in 1.0. |
| Circumference | **32,768 tiles** (cube-sphere face edge N = 8,192; 4 faces round = 4N). |
| Radius | R = C / 2π ≈ **5,215 tiles** (1.0's planet was 34). |
| Walk all the way round | ≈ **4.0 h** of pure walking, or about 7–8 h with fights and detours. |
| Farthest point (antipode) | ≈ 2 h of walking. |
| Surface | 6 · 8,192² ≈ 4.0 × 10⁸ tiles = 393,216 chunks of 32×32. |

About 40% of the surface is ocean, so the land alone is about 2.4 × 10⁸ tiles. That's big enough that circling it takes an evening, and no one will "finish" it. It's also small enough that the planet's shape matters: you can come round to your own fog trail, and the antipode is a real destination.

### 2.2 Coordinates: an equi-angular cube-sphere

- A surface point is a unit vector **p**. Tiles live on 6 cube faces, each N×N, indexed `(face, i, j)`.
- The mapping from p to a tile is: pick the face by the largest |component|, then `i = N·(atan(a)·4/π + 1)/2`, and the same for j. This is the *equi-angular* cube map: tiles stay within about 1.3× of each other in size, with no poles and no singularities.
- Chunks are 32×32 tiles per face (256×256 chunks per face), with key `face:cx:cy`.
- **Seamless by construction.** Every terrain field is a function of the 3D point `p·R`, so face edges show no seams. Only bookkeeping (chunks, fog cells, POI ids) uses face coordinates.

### 2.3 Party position and motion

- The state is a position **p** (unit vector) and a heading **f** (a unit tangent at p). The side vector is r = f × p.
- Walking s tiles is a rotation along the great circle: `p' = p·cos(s/R) + f·sin(s/R)`, `f' = f·cos(s/R) − p·sin(s/R)`. Both are renormalised every frame.
- Turning rotates f about p.
- On a sphere a straight line is a great circle, so "keep walking forward" really does go round the world.

### 2.4 Local chart: render and pathfinding stay as cheap as the flat version

- Around an anchor point we keep a **96×96-tile local tangent chart**, aligned to the anchor face's (i, j) axes. Each cell is filled with the global tile under its 3D position.
- Away from face edges this is an exact 1:1 copy of the face tiles. Within 48 tiles of an edge or corner, cells are nearest-sampled across the seam. That's a tiny fraction of the surface, and it's visually fine.
- The chart is rebuilt when the party moves more than 16 tiles from the anchor.
- Ground rendering, collisions, props and A* all work in chart coordinates, so per-pixel cost is the same as the flat prototype. Distortion over ±48 tiles on R = 5,215 is below 0.01 tile.

### 2.5 Terrain (per tile, from 3D value noise)

- **Continents and oceans.** A low-frequency continental field (period ~6,000 tiles), with mid-frequency detail and domain warping, sets the elevation. Sea level is placed so that **about 40% of the surface is ocean**.
  - The result is several continents, archipelagos and scattered islands, plus inland lakes. The spawn is always inland on a continent, away from the coast.
  - **Water tiles:** `Sea` (deep) and `Shallows` (coast and reefs, within about 3 tiles of land). Lakes use the same tiles. **All water is passable by boat.**
- **Mountains and cliffs** are the only impassable terrain.
  - Ridged noise raises mountain ranges, which are cut by **passes** wherever a second low-frequency field dips, so a range is never a closed wall.
  - **Cliffs** are escarpments where the elevation step between neighbouring tiles is steep. Some coasts are cliffed, but a coast always has landing beaches within about 40 tiles.
- **Land tiles:** ground, forest, flowers, sand (beaches), road. Moisture picks variants inside the local biome palette: meadow, marsh, dune and so on. A trail field carves roads between towns and ports.
- **Spawn safety.** Spawn is a seeded inland walkable point. Nothing impassable is generated within 6 tiles of it, and an elevation lift keeps the first ~30 tiles open.
- **Verified by tests:**
  - determinism;
  - seamless values across all 12 cube edges and the 8 corners;
  - the ocean share is 35–45% over 20k random sample points;
  - a flood fill from spawn over a 512×512 chart, land and water together, reaches at least 95% of non-mountain tiles;
  - random forward walks with avoidance never get stuck for more than 10 s.

### 2.5.1 Boats and the shoreline

- **The rule.** The party is "at sea" while the tile under it is water.
- **Embark.** About 1.5 tiles before the shoreline, a 0.6 s transition plays. The boat sprite (a 16-bit pixel boat with a sail, tinted by the region palette) slides in under the four heroes. The heroes hop into their seats and the bob animation starts. They keep moving the whole time.
- **Disembark** plays the reverse when land comes within 1.5 tiles ahead. The boat beaches, the heroes hop off, and the boat fades.
- **Hysteresis.** A single water or land tile does not toggle the state. It takes 2 consecutive tiles of the other kind, so the party doesn't flicker over a stream or a sandbar.
- **Speed.** Boat speed equals walking speed (2.25 tiles/s), so offline walk distance needs no special case.
- **At sea:** wave glints, foam at the bow and gull sprites. The ground renderer draws animated water. Shallows show sand and reef texture through the water.
- **Battles at sea** stage the foe on the water in front of the boat, and the heroes attack from the boat.

### 2.5.2 Elevation, water and altitude biomes (rev 6)

Todd: a real heightfield drives the land. Lowlands collect water, highlands rise into foothills, plateaus, cliffs, passes and snowy peaks. The map, the skyline, movement and enemies all read the same heights.

**One altitude function** (`altitudeOf` in `gen.ts`). It uses the same lattice fields as every tile, so tiles, the chart, the skyline heightfield (§3.2) and enemy bands always agree.
- Altitude is in tiles above sea level (0 at the shore, about 60 on the highest peaks).
- **Lowland and plateau.** `min(lift, 0.3) · 50`, where `lift` is elevation minus sea level from the continental fBm. It caps at 15, so broad high ground becomes flat-topped **plateaus**.
- **Ranges.** Ridged noise adds `(ridge − 0.86) · 900` wherever the pass field is above 0.42.
  - The 0.86–0.90 band is **foothills** (higher ground, still walkable).
  - Above that come **cliffs** and then **mountains** (impassable, as before).
  - Where the pass field dips the range drops away: those are the **passes**, so a range is never a closed wall.
- **Continent and ocean masks are unchanged.** The sea level still gives ~40% ocean (tested).

**Snow line and altitude biomes.**
- The snow line sits at `40 − 16·latitude²` tiles (latitude −1..1 from the planet's axis), plus ±3 from moisture. It is lower toward the poles but always above the plateaus (at most 15), so snow caps the ranges and never blankets lowland.
- Walkable ground above it becomes **Snow**. Peaks above it are drawn with white caps, on the map and on the skyline alike.
- **Marsh** forms on wet lowland: altitude under 3, moisture above 0.56, and not forest. It also fans out around river mouths as **deltas**.
- The region palette (§2.6, tied to danger) still sets the base colours. Altitude, moisture and latitude decide which tile appears: snow, marsh, forest, sand, meadow.

**Rivers and lakes: a flow and drainage pass.**
- **Hydro cells.** Cells are 64 tiles (2×2 chunks), 128×128 per cube face. The whole face is computed in one pass, once, and cached (6 faces): about 0.4 s on desktop the first time the party is on that face. One pass per face keeps drainage consistent everywhere. An earlier version used overlapping blocks, and their routes looped at the seams.
  - **Drainage surface.** The terrain altitude plus a gentle uncapped tilt with raw elevation (12 × lift), so flat plateaus still slope toward the coast.
  - **Flow: priority flood.** Fill depressions from the outlets inward (sea cells and the face edge) with a min-heap. Each land cell's downstream cell is the one it was reached from. Its filled **level** is at least its own altitude and strictly above its downstream cell's.
  - **Drainage.** Cells are processed from high to low level. Each passes its accumulated catchment downstream, weighted by rainfall (0.5 + moisture) × cell area. Catchment is in chunk-cell units.
- **Rivers.** A cell whose catchment reaches 32 becomes a river that runs to its downstream cell. That is about 13% of land cells.
  - Width grows with the log of the catchment, from 1 to 4 tiles. Rivers 3 or more tiles wide are open water (Shallows, crossed by boat).
  - The course is warped up to 7 tiles by smooth noise, so it meanders instead of running cell to cell in straight lines.
  - Following downstream, the filled level falls at every step (tested). Rivers end at the sea or the face edge and never loop.
- **Lakes and deltas.**
  - A filled depression (level more than 0.75 above the ground) that collects at least 20 becomes a **lake**: a noisy disc of Shallows, 4–14 tiles in radius. That is about 3% of land cells. The lake spills into its downstream cell, so the river continues below it.
  - A river cell that drains into the sea gets a **delta** of marsh and sand at its mouth.
- **Kept clear.** Water never covers the spawn clearing (12 tiles) or the tiles within 3 tiles of a castle, wonder or guardian lair. Those are still placed from the water-free terrain, so their placement doesn't depend on hydrology.
- **Limits.**
  - Rivers stop at cube-face edges (the flood doesn't cross faces); the face edge counts as an outlet.
  - Rivers are too thin to show on the skyline. Lakes and seas do.

**Movement.**
- **Slopes.** Speed is scaled by `1 / (1 + 0.06 · grade)`, where grade is the altitude change per tile along the heading. Uphill is slower than downhill, so a steep climb runs at about 60% speed.
- **Terrain.** Snow costs 15% and marsh 25%.
- **Rivers.** River tiles can't be walked. Crossings are:
  - **fords** (shallow, 45% speed) in the middle third of every narrow river segment, so a crossing is never more than about one segment (64–90 tiles) away;
  - **bridges** wherever the trail field crosses a river (a road over water);
  - **wide rivers and lakes** by boat (§2.5.1).
  - A* routes to the nearest crossing (§3). The offline walk slides along a river like any obstacle.
- **Cliffs and mountains** stay impassable, so the party goes round through the passes.

**Rendering.**
- **Hillshade.** Each chart cell stores its altitude. The ground is lit from the north-west by the altitude gradient, at ±18% brightness.
  - **Contour lines** are darkened every 6 altitude units, and only on slopes, so plains stay clean.
  - Cliff and mountain tiles keep their own edge art.
- **Height offset.** Standing sprites (trees, peaks, places, foes, the party) rise by half a pixel per altitude unit relative to the party, clamped to ±8 px. Hilltops sit visibly higher, and the party's own feet stay put.
- **New tile art:**
  - flowing river water with glints;
  - fords drawn as shallow riffles with stepping stones;
  - bridges as planks;
  - marsh as dark wet ground with reeds;
  - snow as white with blue shading.
- **Skyline.** The skyline heightfield (§3.2) is now `altitudeOf` at each cell, with the same snow line, so distant snowcaps match what the party finds.

**Enemies by altitude and water** (`src/bigworld/fauna.ts`, pure and tested):
- **Mountain roster**, each species with its own minimum altitude (normalised altitude `a` = altitude / 60):

  | Species | Minimum `a` |
  | --- | --- |
  | Harpy | 0.30 |
  | Rock Golem | 0.40 |
  | Mountain Troll | 0.45 |
  | Yeti | above the snow line |
  | Griffon | 0.55 |
  | Wyvern | 0.62 |

  The chance of drawing from it is `smoothstep(0.25, 0.55, a)`.
- **Water roster** by local wetness (the share of water, river and marsh tiles within 5 tiles):

  | Species | Needs |
  | --- | --- |
  | Frog | wetness 0.15 |
  | Lizardfolk | wetness 0.2 |
  | Crab | wetness 0.25 |
  | Water Serpent | wetness 0.4 |
  | Bog Wraith | marsh share 0.2 |

  The chance of drawing from it is `0.7 · wetness` (it fades with altitude).
- **Otherwise** the biome roster (§2.8), so all three blend gradually, like the biome blend.
- **Rare peak spawns.** Above `a` = 0.65 there is a 4% chance of an elder: Elder Wyvern, Storm Griffon or Frost Titan. Walkable ground that high is scarce, so elders stay rare. An elder is a size-2 foe with a guaranteed gear drop at the region's tier cap (like a guardian).
- Foe level stays the continuous danger field (§4.1). Altitude changes who you meet, not how hard the land is.
- **Deterministic by seed.** Nothing new is saved, so saves are unchanged.

**Tests** (`tests/terrain.test.ts`):
- Following any river downstream, the filled level falls at every step. It reaches the sea or the face edge and never loops; most rivers reach the sea.
- River tiles appear in chunks.
- Lakes sit in filled depressions (level above the ground) and spill onward.
- The snow line falls with latitude.
- Mountain species are only ever picked above their band, and water species only at their wetness.
- Elders only appear above 0.65.
- The ocean share and spawn connectivity still hold.

### 2.6 Regions and biomes

- The planet is split into **~400 named regions**: a spherical Voronoi of seeded, jittered Fibonacci-sphere points, with noise-warped borders.
  - Average region area is about 10⁶ tiles (~1,000×1,000), so a region takes about 7 min to walk across.
  - Lookup uses a coarse 32×32-per-face bucket grid of nearby seeds.
- Each region has: a name (generated, e.g. "Amberwick Downs", "The Hollow Briars"), a biome palette (one of 1.0's ten), a hue variant, a **level** (§4) and one guardian lair.
- **Ocean regions.** A region whose seed point lies in ocean is an ocean region, named like "The Glass Sea" or "Kesh Deeps".
  - Its guardian is a great sea monster whose lair is a whirlpool or reef.
  - Its water uses its palette's water colour with a deep-sea tint.
  - Coastal tiles of land regions keep their land region.
- **Biome follows danger.** palette ≈ level × 0.8, plus or minus one from a moisture/climate jitter.
  - The start is Sunpetal-like meadow. The world grows stranger the farther you go, through Briarwood, Ashlands and so on, out to Veil-like lands near the antipode.
  - 1.0's region order keeps its meaning, which also makes save migration natural (§7).

### 2.7 Points of interest

Each chunk gets 0–2 POIs from its hash. Land kinds roll in chunks that are mostly land; ocean kinds roll in chunks that are mostly sea.
- A POI is placed only on a walkable tile, at least 10 tiles from any other POI.
- POI ids are stable: `face:cx:cy:k`.

| Kind | Rate | Reaching it |
| --- | --- | --- |
| Town | 1 / 10 chunks | Journal entry, plus a "Rested" XP and gold burst (≈90 s of income; again after 30 min). It becomes a **free fast-travel** point. Often a peaceful walk-in visit (§2.11). |
| Dungeon | 1 / 8 chunks | An enterable multi-floor interior (§2.10). The boss needs active play. |
| Castle | ~1 / 3 land regions | An enterable castle (§2.10): ruler, armory and shop offers, chapel heal, and a fast-travel point. Ruined castles are dungeons. |
| Landmark | 1 / 5 chunks | Journal entry, a flavour line and a small XP burst. |
| Star Shard | 1 / 120 chunks | A permanent +1% XP and gold, up to +25%. Not sold. Active play only. It can lie on land or float at sea. |
| Port | Towns on a coast | A town with a pier. Same effect as a town, plus a fast-travel point. |
| Island | 1 / 12 ocean chunks | A small seeded island with a name ("Gull's Rest"). Journal entry and a small XP burst. Most also hold a landmark or a chest. |
| Wreck | 1 / 10 ocean chunks | A ghost-ship hull on the reef: a 2-floor sunken-ship dungeon (§2.10). |
| Sea marvel | 1 / 8 ocean chunks | Ocean landmarks such as the Drowned Bell, a Coral Arch, the Leviathan's Rib or a Lighthouse. Journal entry, flavour line and a small XP burst. |
| Guardian lair | 1 per region | Optional boss fight (§4.3). |

A straight walk sweeps about 1.3 chunks every 14 s, so a POI comes into view about every 20–25 s. Autopilot makes short detours (≤14 tiles) to things in view. Collecting 25 shards takes roughly 30–40 h of play.

### 2.8 Seamless region transitions: one open world, true gradients (rev 4)

Todd's feedback, first on 1.0 and again on the old level-based dev build: area changes were too abrupt. 1.1 is **one seamless open world**. There are no levels, stages or area loads anywhere. A biome is a continuous region of the one planet, and every change of place must read as the party walking there, over minutes.

**Rules (all hold in the roaming top-down view, §3.1):**
1. No level, stage or area load. Chunks stream in the background around the party (§2.4); nothing ever pauses the walk.
2. Wide blend bands with noise-weighted mixing (below).
3. Props thin out and change species gradually.
4. Ground palette, sky (the battle backdrop and fast-travel tint), fog and lighting interpolate continuously.
5. The enemy mix shifts gradually.
6. Music crossfades through the music thread's `setMusicContext({ biome, blend: { to, mix } })`.
7. Never a hard cut, a fade to black or a title card. A subtle region-name toast mid-band is fine. Bosses never trigger a scene change: guardians and dungeon bosses fight on the same battle stage over the dimmed map.

**Blend weights (generator).**
- **Band width.** `BLEND_BAND` is **360 tiles** (it was 48): 180 tiles each side of the noise-warped border.
  - At walking speed (2.25 tiles/s) a straight crossing takes about 2.7 minutes, or about 11 screens.
  - A region is ~1,000 tiles across, so each still keeps a pure core roughly 600 tiles wide.
- **Every nearby region gets a weight.** For each region `i` among the bucket candidates, `gap_i` is the distance (tiles) from the point to the bisector with the nearest region. Its weight is `w_i = 1 − smoothstep(gap_i / 180)`.
  - The nearest region always has weight 1, and on a border both sides have 1.
  - Weights change continuously everywhere, including at three-region corners. The old top-two rule jumped there when the second and third regions swapped.
  - `regionBlend` still returns the nearest region `a`, the next `b` and `t = w_b / (w_a + w_b)` (0.5 on the border, 0 at the band edge).
  - `paletteBlend` sums the weights per biome palette, so two neighbouring regions with the same biome don't blend with themselves.
- **Noise-weighted mix.** The chunk generator samples palette weights and a 40-tile value-noise field every 8 tiles, and interpolates both per tile.
  - The mix toward the second palette is pushed up or down by the noise (up to ±0.2 around the middle of the band, fading to nothing at the band edges).
  - So the neighbouring biome arrives as organic fingers and islands, not as a straight ramp.
  - The stored per-tile `mix` (0..1) is continuous; it is the colour weight.
- **Per-tile biome.** Each tile belongs to the neighbouring biome when its noisy mix beats 0.5 plus a ±0.15 per-tile jitter.
  - The first stray tiles appear roughly 120 tiles before the border. They grow into patches, then become the majority past the border.
  - The per-tile biome picks prop species and enemy rosters. The colour always uses the continuous mix.
- **Tile types.** Terrain types (ground, forest, sand, mountain, water…) come from planet-wide noise fields that never had region borders. A forest or a coast runs straight through a band; only its colours and species change.

**What changes across the band.**
- **Ground.** Every pixel lerps between the two palettes' colours for its tile type by the tile's mix. There is no dithered seam, only drifting colour.
- **Props.** Tree density lerps between the two biomes' density curves by the mix. Species (round tree, pine, cactus, reed, snow pine, dead tree, coral, spire, crystal, veil) follow the per-tile biome. Over the band a meadow's round trees thin out while the first cacti appear in noisy clumps.
- **Lighting and fog.** Each biome has a light tint and a fog colour and strength (dusky violet for Moonfen and Veilward, cold blue for Rimecrest, warm haze for the dunes, ember red for the ashlands).
  - They come from the ambient blend: palette weights averaged at the party and around it, plus 20 tiles ahead, smoothed with a ~2 s time constant. They are applied as a full-screen multiply tint and an edge fog every frame.
  - With all ten weights averaged, there is no jump even where three biomes meet.
- **Sky.** There is no sky in the top-down view. The battle-stage backdrop and the fast-travel tint use the ambient lerp of turf, path and sky colours.
- **Weather.** Particles per biome (petals, leaves, sand, fireflies, snow, ash, spray, seeds, sparkles, motes) scale with that biome's share of the ambient blend.
- **Enemies.** A new foe's roster, colours and name adjective come from the palette under its spawn tile, drawn with the tile's mix: palette B with probability `mix`, otherwise A. Mid-band you meet both biomes' monsters in proportion, shifting as you walk. Danger (and so foe level) is the continuous danger field (§4.1), so it never steps at a border.
- **Region name.** The held region flips only once the party is clearly past the border (mix toward the old one below 0.4). That flip shows a small region toast ("name · Lv"), the only on-screen sign of a border, landing in the middle of the band.
- **Music.** `world.ambience` carries the held biome (the music `area`/`biome`), the strongest other biome (`neighborBiome`) and `mix`, its share of the two (0..1).
  - The held biome hands over at mix ≥ 0.6 and hands back below 0.4, which matches the director's dead band.
  - `musicContextOf()` turns this into `{ biome, blend: { to, mix } }`. `main.ts` calls `setMusicContext(musicContextOf(world.ambience))` every frame when the audio module provides it (after the `music-themes` merge). Until then it is a no-op.
  - The director thins the texture through the band and hands over through a pivot chord at the next bar. World never cuts the music.

**Transitions that are not borders.** None of these may cut or fade to black:
- **Interiors (§2.10, §2.11).** Entering, leaving and taking stairs freeze the last frame and dissolve it into the new view over 0.7 s. There is no iris and no title card. The place name arrives as a toast, and the dungeon's floor shows in the HUD label.
- **Fast travel.** The party walks out for 1.2 s, the view dissolves into the arrival (party 6 tiles before the town, already walking in), and a toast names the town.
- **Guardian and dungeon-boss wins.** A 1.5 s victory beat follows: the foe fades and the party walks on from where it stands.
- **A wipe (§4.5).** The heroes fall and the view dims to at most 45%, never black. Then the view dissolves to the party getting up at camp.
- Offline and timeskip are unaffected (no rendering).

### 2.9 Hooks for optional modules (quests)

Quests are built in a separate module (branch `quests`, docs/quests-design.md). Big World only exposes narrow hooks for it:
- **Events:** `world.events.on(type, fn)` returns an unsubscribe function, and a handler that throws can't break the game (src/bigworld/events.ts). The events are:
  - `kill` and `sea_monster_killed` (monster type, region, danger tier);
  - `region_entered`;
  - `landmark_reached` (landmarks, islands and sea marvels);
  - `town_arrived` and `port_arrived` (first visit or not, fast travel or not; at most once a minute per town);
  - `dungeon_cleared`, `wreck_cleared` and `boss_defeated`;
  - `ocean_crossed` (distance in tiles, emitted on landing);
  - `shard_found`.
- **Rewards:** `grantXp`, `grantGold` and `grantGear(tier, slot?)` in economy.ts. Titles and cosmetics live in the module's own state.
- **Read access:**
  - the world: `game.seed`, `world.pos`, `world.heading`, `world.region`, `world.placeLevel` and `world.ambience`;
  - the planet: `regionAt`, `regionBlend` and `danger` from gen.ts, `world.planet.regions`, `world.chart.pois` for nearby places, and the journal.
- **Heading bias:** set `world.bias` to a target point. While the autopilot is idle, it drifts the intended circle toward that point by about 6% a second. Drag steering always overrides, and `null` clears it.
- **Saves:** `moduleState(game, key, version, defaults, migrate?)` keeps versioned module state under `game.modules[key]`. New fields get their defaults, and older versions are merged and migrated.

### 2.10 Castles and dungeons (enterable interiors)

Todd asked for castles and real dungeons in the classic JRPG style. Walking onto a castle or dungeon tile switches to an **interior view**. Interiors are seeded, so a save only stores progress and opened chests.

**Placement and kinds**
- **Castles** are new POIs: one in about a third of the land regions (~80 on a planet, a few per continent). Each belongs to its region's kingdom and is named after it ("Castle Amberwick"). Its ruler is a king or queen from a seeded name list.
  - The castle sits near its region's centre, on land and away from the guardian lair. The start region always has an intact castle within ~300 tiles.
  - **Ruined and haunted castles:** in regions above danger 4, about half of the castles are ruined (and some haunted). These act as 3-floor dungeons whose boss is the fallen ruler.
- **Dungeons** keep their 1.0 rate (1 per 8 land chunks) but become real multi-floor interiors. Wrecks become short 2-floor sunken-ship dungeons, entered from the boat.
- **Themes** come from the region palette, plus some seeded variety (a quarter of dungeons are towers anywhere). Each theme has its own tileset palette and wall style:
  - cave (Sunpetal Downs, Briarwood, Starfall Crater), ruins (Amber Dunes, Moonfen), ice cavern (Rimecrest), volcano (Ember Ruins), tower (Skyspire Steppe, Veilward Rim);
  - plus sunken ship (wrecks, Glasscoral Shoals) and haunted keep (ruined castles).

**Dungeon layout** (per seed, POI id and floor; generated on entry in ~1 ms)
- **Depth** is 2–5 floors: `2 + floor(D/3)`, plus a seeded 0/1, capped at 5. Wrecks have 2 floors and ruined castles 3.
- **Floors** are 24×24 tiles (towers are 16×16 rings). Each has 6–9 rooms joined by corridors, with the stairs up in the first room and the stairs down in the room farthest from them.
- **Chests:** 1–3 per floor in dead-end rooms, with gold or a gear drop at the floor's tier. The floor-1 entrance stair doubles as the exit.
- **Mini-boss:** a great foe guards the stairs down on the middle floor (dungeons with 3+ floors).
- **Boss:** a size-3 foe in the bottom chamber guards the treasure: a guaranteed loot-tier item plus a gold chest.

**Difficulty**
- It follows the regional danger tier. Interior encounter level is `L = max(D_entrance + 0.35·floor, P − 1.5)`: the mini-boss is L + 0.5 (great size) and the boss is L + 1.
- Everything inside uses the §4.5 HP rules: damage, resting at a campfire when low, and wipes.
- A wipe inside plays the normal defeat sequence and regroups the party at its camp outside. The floor reached and the opened chests are kept.
- Encounters come every 14–22 steps and use the region's roster, tinted for the theme.

**Idle and active play**
- The autopilot walks each floor by itself: it opens the floor's chests in nearest order, takes the stairs down, and fights the mini-boss.
- **A boss needs active play** (the same rule as guardians and quests): the party stops at the boss door with "Tap to face <boss>".
  - After 60 s with no tap, it climbs back out and walks on. Progress is kept, so the next visit starts at the deepest floor reached.
- **Leave:** a small Leave button in the interior view exits at any time (progress is kept).
- **After clearing,** the party exits through the boss chamber's portal with a transition and stands at the entrance facing away. A cleared dungeon shows "Cleared" in the journal and is not re-entered.
- **Offline time never progresses an interior.** If the app closes inside, the party rests there: idle income is paid at the floor's level, with no walking. Next session it resumes at the start of that floor.

**Castles (intact)**
- A castle is one floor: courtyard, then great hall, then throne room, with side rooms for the armory, shop, chapel and barracks. NPCs stand at fixed spots:
  - the ruler on the throne;
  - 2–4 guards;
  - a smith (armory) and a merchant (shop);
  - a sage in the trial hall (inactive unless a module hooks it).
- **A visit:** the party crosses the courtyard and greets the ruler (a seeded flavour line), then passes the armory and the shop. Each offers one item, then the chapel heals the party to full, and the party leaves.
  - The autopilot visits a castle at most once per 10 min; otherwise it walks past.
  - Castles count as towns: a Rested burst, a camp for wipe respawns, and a fast-travel point.
- **Offers stay player-driven** (§4.5: power only from spending). The armory offers a weapon or armor piece and the shop a trinket, each at `tierCap(L)`.
  - Each offer is shown in-canvas as "Buy Tier N Armor · 1.2k G"; the price is ≈5 min of gold income.
  - The party waits ~6 s at each counter. A tap buys and equips the item. Offers restock daily per castle.

**Transitions:** entering, each staircase and leaving dissolve the last frame into the new view over 0.7 s (§2.8 rule 7: no iris, no title card, no fade to black). The name arrives as a toast, and the HUD label shows the floor ("The Hollow Crypt · B1").

**Hooks for other modules**
- **Quests and jobs.** These events go on the same `world.events` bus (§2.9):
  - `castle_visited` (id, name, region, ruler, first);
  - `npc_met` (castleId, role: ruler / guard / smith / merchant / sage, name);
  - `dungeon_entered` (id, name, theme, floors) and `dungeon_floor` (id, floor);
  - `dungeon_cleared` (now with theme and floors) and `boss_defeated` (with dungeon id).
- **`world.interiorHooks.talk(role, castle)`** may return `{ line, action? }` to replace an NPC's line, which is the quests thread's quest-giver hook. A non-null `action` callback runs when the party meets that NPC. The class-change trial (jobs, quests) hangs off the sage.
- **Music.** `world.ambience` gains `inCastle` and `interior: { theme, floor, depth, boss }`, and the music adapter maps them to a `castle` or `dungeon` scene plus a theme for music-themes.
- **Analytics stubs:** `track('dungeon_enter' | 'dungeon_clear' | 'castle_visit', props)` in src/bigworld/track.ts. Big World sends nothing itself: a 50-entry in-memory ring for QA, plus an optional sink. After the merge, the analytics module (branch `analytics`, src/analytics/) installs the sink with `setTrackSink`.

**Saves:** `WorldSave.interiors` maps a POI id to `{ f: deepest floor, c: opened-chest bitmask per floor, m?: mini-boss beaten, b?: cleared time, o?: last offer day }`. It is capped at 300 entries, dropping the oldest. `WorldSave.inside = { id, floor }` while inside. Everything else is regenerated from the seed.

### 2.11 Peaceful town visits

Todd asked for calm town stops between the fights. Towns and ports (§2.7) become small **walkable town interiors**, built on the §2.10 interior system.

**When the party goes in**
- Walking onto a town or port still gives the Rested burst and the `town_arrived` / `port_arrived` events. Then the party enters the town if both of these hold:
  - no town visit in the last **2.5 min** (1.5 min when the region is at least a level below party power);
  - not this same town in the last 10 min.
- Otherwise it walks through as before. Towns come about every couple of minutes of travel, so this means one visit every few minutes, and more often in safe lands.

**The town**
- One seeded screen of 24×22 tiles per town id: a hedge border with a gate, a cross of roads, and four buildings (inn, shop, church, a house).
  - There's also a quest board by the crossroads, a well, and trees.
  - Ports add a strip of harbour water with a pier.
- The tileset uses a calm grass-and-road palette, and NPCs stand at fixed spots:
  - an innkeeper, a shopkeeper and a priest at their doors;
  - 4–6 villagers on the streets.
- **No encounters.** Damage, resting and wipes can't happen in town.

**The visit** (idle default ≈ 30–90 s)
- The party walks a seeded route:
  - 3 villager chats, then the shop, the inn, the church and the quest board, in a shuffled order;
  - a hidden item, if today's is still there; then out through the gate.
- **Villagers** talk in pixel speech bubbles above their heads (~3 s each). Lines are procedurally flavoured from four pools:
  - **rumours** about the nearest dungeon or castle in view, with its compass direction ("They say the Ember Vault lies north-east of here");
  - **lore** about the region;
  - **hints** toward Star Shards ("a star fell to the south-west") and quests;
  - **jokes.**
- **Inn:** heals the party to full.
- **Shop:** the same tap-to-buy offer as a castle shop (§2.10), one per town per day. The party waits ~4 s.
- **Church:** a blessing line.
- **Quest board:** `npc_met` role `board`, through `world.interiorHooks.talk('board', …)`. The quests module (branch `quests`) supplies the line and action; without it, a flavour line shows.
- **Hidden item:** a sparkle on one seeded tile, which gives a small gold or gear find. It's found once per town per day.
- Walking out of the gate dissolves back to the overworld (§2.8), and roaming and fights resume.

**Player taps**
- **Leave:** the same Leave button as other interiors; leaves now.
- **Stay:** toggles lingering. While on, the party keeps wandering between villagers instead of leaving (a "Staying" label shows).
- **Tap an NPC:** the party walks to that NPC and talks to it next.

**Hooks**
- Ambience: `inTown: true` plus `interior.theme` 'town' or 'port', so the music adapter returns `scene: 'town'` for calm town music.
- Events: `town_visited` {id, name, regionId, port}, and `npc_met` with the new town roles: villager, innkeeper, shopkeeper, priest, board.
- Analytics stubs: `track('town_visit')` and `track('npc_talk', { role })` (§2.10 sink).

**Saves:** `interiors[id]` gains `h` (the day the hidden item was found). The rest is the same as §2.10, including resuming inside after a reload.

## 3. Steering and movement

- **Input is drag only, as in 1.0.** Horizontal drag turns at up to 2.4 rad/s, proportional to the drag offset. ←/→ and A/D keys work too. There is no tap-to-walk.
- The party **always moves forward**, on land or by boat. It stops only for fights, delves and chests. Drag steering works the same at sea.
- **Intended heading.** The player's last steer (or the autopilot's choice) sets an intended great-circle heading.
  - Obstacle avoidance (mountains and cliffs only; water is never avoided) can bend the path temporarily, and the party then rejoins the intended line.
  - Concretely: a goal point is projected 40 tiles ahead along the intended heading. When whisker probes (1.5 and 3 tiles at 0° and ±25°) see a mountain or cliff, A* runs on the chart toward the goal. The A* uses 8 neighbours, an octile heuristic and a cap of 6,000 nodes; it falls back to the best partial node, replans every 3 s or when blocked, and smooths the path by line of sight.
- **Autopilot** takes over after 6 s with no input. It keeps the intended heading, with these adjustments:
  1. Short detours to a foe, chest or undiscovered POI within 14 tiles.
  2. **Danger avoidance.** It samples level 40 tiles ahead at 0° and ±35°. If the level ahead is more than 1.0 above party power (§4), it bends toward the lowest-danger direction and shows a toast: "The Hollow Briars look too dangerous, turning aside".
  3. **Novelty.** If more than 85% of the chart is already explored, it drifts the heading up to 30° toward unexplored fog.
- **Fast travel**: from the journal or map, **Travel** to any discovered town is free and instant. Tapping any other discovered place offers **Head there**, which sets the intended heading along the great circle to it. The party still walks forward; there's still no tap-to-walk.
- A tutorial hint ("Drag left or right to turn", with pulsing arrows) shows until the player has steered for about 1.2 s. Then a toast confirms that the party walks on its own, and the bar settles to "Drag to turn · the party walks on its own". The flag is `world.tutorial` in the save, so migrated 1.0 players see it once too.


#### 2.10.1 Dungeon squads (no single file)

In dungeons the party does not walk in single file. All four heroes head for the same goal (the next
chest, the stairs, the boss door), but each takes its own path (`src/bigworld/squad.ts`):

- **One flow field per goal.** A BFS distance field is cached per goal (up to 12 per floor), so there
  is no per-frame A*. Each hero steps cell to cell downhill on it, diagonals included where both sides
  are open.
- **Each hero's own path.** A seeded per-hero taste for cells and a lane side break ties, so the four
  routes differ. Each hero also has its own pace (0.9-1.1x), and a small lateral offset applies where
  there is room.
- **Local avoidance.** Heroes reserve the cell they are in and the one they are entering. The hero
  nearest the goal moves first; the others wait or sidestep. Doorways and corridors therefore take
  one or two at a time, and the heroes fan out again in the next room.
- **Cohesion.** The front-runner slows when the last hero is more than 3 tiles of path behind, and
  waits beyond 5. Stragglers hurry.
- **Glances.** Now and then a hero stops for about a second to look at a torch, a statue, some bones
  or a pool (seeded decor drawn into the floor art), shows a "?", and catches up.
- **Goals and fights.** Whoever reaches a chest first opens it. Encounters count the steps of the
  hero nearest the goal. When an encounter starts, all four join the same fight: the view eases in on
  the party (the overworld's seamless staging, §3.3), the heroes run from their own spots to their
  battle spots, and foes step in from where they were met. After a win, everyone walks back out and
  carries on along their own paths.
- **View.** Dungeons now use the same close camera as towns (18 px per tile on screen, the overworld
  hero size).

Towns and castles already split the party (companions, §2.11.1). On the overworld, each hero drifts
on its own over the loose side-by-side group (`Drift`): its own pace ahead or behind, a slow wander
across the line, and give-way spacing.

#### 2.11.1 Towns, rev 2 (procedural districts, companions, exploration)

- **Sizes.** Towns are seeded procedural maps in three tiers (`town-gen.ts`). A screen at the town camera shows about 10 x 12 tiles.
  - Hamlet: 16x14, about 1.5 screens. One lane and a green, an inn and a shop, maybe a house and a field.
  - Town: 22x24, about 4 screens.
  - City: 32x36, about 9.5 screens.
  - Ports are never hamlets.
- **Districts.** Every town has a market square with a fountain (a well in hamlets), stalls and the quest board. It also has a temple quarter, an inn quarter, residential lanes and outskirts with barns and fields.
  - Ports add docks with piers.
  - Cities add a river with bridges, a terrace with great stairs, and the castle approach (an avenue to the castle gate).
  - Streets wind; side streets branch off the main street; lanes to doors become alleys.
- **Buildings.** The shop, armory, inn, church, library and houses are enterable. They have plank floors, counters, shelves, pews and an altar, with the keeper inside.
  - Roofs are drawn in depth order and lift away while the leader is inside.
  - About half the houses have a cellar trapdoor or an attic ladder with a chest.
- **Hidden corners.**
  - A secret garden: a hedge ring with one gap, usually against the town wall.
  - A quest-locked house: it opens once a quest has been claimed, through `InteriorHooks.questsDone`. Its chest spot counts only once it is open.
  - An old well.
  - An outside stair up to the rooftops; heroes stand higher there.
- **Exploration.** Spots are tracked per town in `InteriorProgress.x`, with the total in `xn`. A spot counts as found when the leader or a companion comes within a tile.
  - The action bar shows "exploring n/N".
  - The journal shows "explored n/N" on the town's row.
  - Finding every spot pays out once (`xr`): gold scaled with the number of spots.
- **The visit.**
  - The leader does the stops on a nearest-first route.
  - Companions take job agendas at the spots, preferring unfound ones, and then explore other districts.
  - Before leaving, the leader also visits unfound spots nobody has claimed.
  - A visit lasts 40 s plus 9 s per unfound spot, between 45 and 150 s.
  - There is no Stay button.
- **Ending a visit.** Leave, or the end of the visit, regroups everyone at the gate. The app going to the background, or a reload, ends a town or castle visit at once: the party is put back outside. Offline time is never spent in town. Dungeons still resume.
- **Camera and controls.**
  - Towns and castles are drawn 1.5x closer: 18 px per tile, heroes at full size as on the map. The camera eases after the leader and is clamped to the map.
  - A 16-bit action bar above the nav tabs shows the place name, the progress and a pointer to Leave. Dungeons use the same bar, showing the floor.

### 3.1 Roaming instead of the straight road (rev 3)

Todd's feedback on rev 2: the party walked forever down one straight road to a vanishing point. Rev 3 replaces both the view and the idle pathing.

**View: top-down 3/4 overworld** (replaces the pseudo-3D ground of §2.4 / §8)
- The ground is an orthographic map of the 96×96 chart, at **10 px per tile** (18×32 tiles on screen). The party stands just below the centre.
- It uses the same per-pixel affine chart lookup as before, so it costs the same. Each pixel still blends the two region palettes (§2.8), with sub-tile speckle, water glints and shoreline foam.
- Trees, peaks, rocks, palms, places, roaming foes, chests and the heroes are **standing sprites sorted by screen row**, as in the classic 8/16-bit overworlds. Forests are thick, ranges read as walls of peaks, and towns and castles are visible landmarks.
- **Camera "up"** starts at north and is parallel-transported along the sphere every frame, so nothing breaks near the poles, and crossing a cube face only re-anchors the chart. Since rev 5 (§3.2) it also turns slowly (≤12°/s, eased) toward the *intended* heading, never toward the meander, so whatever the party travels toward stands on the horizon.
- The sky, horizon and fog-distance tables are gone. Weather particles stay as an overlay.
- **Battles:** the map dims, and the fight plays on a strip-shaped stage in front of it (foe above, heroes below). Interiors use the same stage.
- The four heroes follow the leader's trail (a position every ~0.45 tiles) instead of walking in a line abreast. In the boat they sit in it.

**Idle pathing: wander between waypoints**
- **Waypoints.** While idle, the autopilot heads for a waypoint, picks the next one on arrival (or after a timeout), and doesn't revisit the last 6. Candidates within ~45 tiles:
  - **Places:** unvisited POIs score high (towns, dungeons, castles, landmarks, shards); visited ones score low.
  - **Natural features:** 28 random samples 10–36 tiles out, classified from the tiles around them: a **lakeshore** or **quiet beach** (water nearby), a **hilltop** (mountains nearby), a **grove** (a forest edge), a **meadow** (flowers), and **the trail** (roads, considered on only 1 in 4 picks, so roads are used sometimes, mostly between towns). Anything else is open country.
  - Everything above the danger limit is ruled out (§4.5, farm mode included).
- **Trend.** Candidates are scored by angle from the intended heading (the drag-set great circle, a quest's heading bias, danger bending). Most samples lie within ±80°, and one in seven looks wider (±150°) for backtracking and side trips. The party roams, but over minutes it still travels the chosen way.
- **Meander.** A gentle two-sine wobble on the turn request curves straight stretches. Obstacles are still handled by chart A* (§3), which makes natural detours around lakes and ranges.
- **Arriving at a feature:** a 1 s look-around with a small label ("a grove"). There's an 8% chance of a chest and a 6% chance of a small event: a toast with a flavour line and ≈20 s of XP.
- **Discovering a place:** a 1.2 s pause before the usual toast and journal entry. Landmarks, islands and sea marvels have a 15% chance of a hidden chest.
- **Encounters** still spawn while roaming. Pick-up and engage checks are now distance-based (any direction), so foes and chests aren't dropped when the party turns. Towns stay peaceful (§2.11).
- Drag steering is unchanged: it sets the intended heading, a chevron shows it for a moment, and roaming resumes after 6 s.

**Offline:** the offline walk keeps its straight-line steering. It's a statistical simulation of distance and fights, and its numbers (§4.5) don't depend on the wander shape.

### 3.2 A real, reachable horizon (rev 5)

Todd: distant features on the horizon must come from the actual world in that direction, not a painted backdrop. As the party walks toward one, it grows continuously until the party arrives and can climb or explore it. Tapping a visible landmark steers toward it.

**Layout.** The top-down map (§3.1) now ends at a horizon line at screen y = 116, just under the HUD. Above it:
- A sky gradient, lerped from the ambient biome blend (§2.8).
- A skyline strip showing what really lies beyond the top of the map, in a ±50° fan around camera "up". Camera up eases toward the intended heading, so the fan is where the party is going.
- The map's last 16 px fade into haze, so the flat map meets the skyline as distance.

**Projection** (pure functions in `src/bigworld/skyline.ts`, shared by the renderer, tap picking and tests):
- **Screen x.** Bearing `b` relative to camera up (positive to the right) maps to `x = 90 + tan(b) · 75.5`.
- **Scale.** Distance `d` tiles scales by `s(d) = 60 / (d + 60)`. It is 0.83 at the map's edge and 0.09 at 600 tiles, so a feature grows smoothly as the party approaches.
- **Curvature.** A feature's base sits at `100 + (12 + d²/2R) · s(d)`. The `d²/2R` term is the planet's curvature drop (R = 5,215), so far bases sink below the horizon line.
  - At 600 tiles a range has dropped 34 tiles, so only tall peaks, volcanoes and towers peek over the curve.
  - Terrain is drawn out to **600 tiles** (about 4.5 min of walking), landmarks out to **750**.

**Data: a low-res heightfield plus a landmark index (cheap).**
- **Heightfield cells** every 16 tiles of face coordinates (`skyCell`). Each cell holds a height, a water flag, a forest flag, a mountain flag and the two-palette biome mix.
  - Heights come from the same lattice fields as the tiles: elevation, ridge and pass, plus the forest canopy. Mountains are exaggerated for silhouette.
  - Cells are computed on demand (at most 60 per frame) and cached (up to 30,000), so a fresh view fills in over a few frames and moving costs only the new edge.
  - Samples are bilinear between cells, so near ridges aren't blocky.
- **Landmark index per region** (`landmarksOf`): its castle (§2.10) and its **wonder**, both pure functions of seed and region, cached on the planet. Only regions whose seed is within 1,300 tiles are scanned.

**Wonders (new, reachable).** Every land region has one tall, named wonder, placed 60–400 tiles from its centre (in the start region 150–300 tiles from the spawn, so one is on the first horizon). It always stands on a walkable tile. Its kind follows the biome:

| Biome | Wonder | Inside |
| --- | --- | --- |
| Sunpetal, Briarwood, Moonfen | Great tree | Root caves |
| Amber Dunes, Glasscoral | Obelisk / coral spire | Ruins |
| Rimecrest | Ice peak | Ice cavern |
| Ember Ruins | Volcano (smoking) | Volcano |
| Skyspire, Veilward | Tower | Tower |
| Starfall | Crystal | Ruins |

- A wonder is a POI (`wonder:<region>`, kind `wonder`). Its chunk places it like a castle, and it shows on the map as a tall sprite.
- Walking into it enters a multi-floor interior (§2.10) with that theme: the climb or the delve, with a boss at the top or bottom. It is journaled under Sights and can't be re-entered once cleared.

**Rendering** (rebuilt when the party has moved ¾ tile or the camera has turned ½°, re-marching half the columns per frame, interleaved; otherwise blitted):
- **Terrain.** A voxel-space ray march per 2-px column (90 columns), near to far. Steps grow with distance, from 20 to 600 tiles.
  - Each sample's top is `base(d) − h · s(d)`. Only the part rising above everything nearer is drawn, so ranges occlude ranges.
  - Each column also keeps a distance-sorted occlusion profile and the visible segments, for landmarks and taps.
- **Colour.**
  - The tile colour of the cell's biome mix (§2.8): turf, forest, mountain grey, sea, plus snow on high peaks.
  - Atmospheric perspective: lerped toward a pale blue haze (sky horizon colour mixed with `#bed2f0`) by `1 − e^(−d/260)`.
  - The result reads as layered parallax: near hills strong and dark and sliding fast, mid ranges paler, far peaks faint blue and nearly still.
- **Landmarks** are drawn after the terrain as pixel silhouettes in the same haze: tower, volcano with smoke, great tree, ice peak, crystal, castle.
  - Each stands on its terrain height and is clipped by the occlusion profile of nearer terrain in its column, so a castle can hide behind a ridge.
  - Once its map sprite is on the visible map (about 8.6 tiles ahead) it leaves the skyline; there is no gap in between.

**Steering by tapping.** A tap above the horizon line first checks the landmark boxes, then the terrain segment under the finger in that column, giving its world point and distance.
- `headToward` sets the intended heading along the great circle toward it ("Heading for Castle Ravenhold" or "Heading for the peaks"). Roaming then trends there (§3.1), and the camera turns so it stays centred on the horizon.
- Mountains themselves are walls. The party arrives at their foot and A* finds the passes (§3); summits are climbed through wonders.

**Correctness test** (`tests/skyline.test.ts`): for many positions and camera headings, every landmark projected onto the skyline at screen x has a bearing, recomputed from the world data (`castleOf`/`wonderOf` position), that maps back to the same x (to 0.5 px). A tap at that x picks the same landmark, and `pointAt(bearing, d)` lands on the landmark's tile. The heightfield's mountain cells match the tile generator's mountains. Walking toward a landmark makes its projected size grow monotonically.

### 3.3 The chase camera (rev 6)

The overworld is seen from a tilted third-person camera behind and above the party (40° pitch),
not from overhead: a world-map view in the late-16-bit tradition, still pure pixel art.

- **Projection** (`bigworld/view3d.ts`): a pinhole camera with lens shift, so screen rows map to
  ground depth and verticals stay vertical (sprites stand upright). Ground pixels shrink toward the
  horizon. The planet curves away: the drop is a parabola out to the visual horizon (radius ≈ 520
  tiles in the close view), then a straight continuation, so far peaks and landmarks still clear
  the horizon. Party feet stand on row 256 at 18 px per tile; heroes draw at 1x.
- **Ground** (`bigworld/ground3d.ts`): a per-column heightfield ray march ("voxel space") into the
  180x320 buffer, scaled up nearest-neighbour. Near field: the tile chart (now centred 14 tiles
  ahead of the party, where the camera looks), with per-biome texels (grass blades, sand ripples,
  snow sparkle, rock strata, canopy, pebbled roads, planked bridges), bilinear altitude, hillshade,
  shaded slope faces with lit ridge rims, and water with drifting world-anchored wave bands,
  sparkles and shore foam. Far field: the skyline heightfield (§3.2) out to 700 tiles, lit by
  slope and fading into a region-tinted haze. Each column keeps an occlusion profile (sprites
  behind a ridge are clipped) and a depth buffer (tap picking).
- **Billboards**: trees, palms and cacti, rocks, reeds, peaks, places, foes, chests and the
  party, sorted far to near and scaled with distance. Props between the camera and the party
  turn see-through where they cover it. Far landmarks (castles, towers, wonders, peaks) come from
  the landmark index (§3.2), shrink with distance and grow on approach; tapping one heads there,
  and tapping open ground or the far lands sets the heading too.
- **The party**: all four heroes abreast in a loose V with breathing offsets, their gear and job
  colours on the walk sprites. The line pivots to face the heading while the camera catches up,
  squeezes into a staggered 2x2 in narrow passes and while turning hard, then spreads out again.
- **Camera follow**: eases toward the intended heading (up to 50°/s); drag-to-steer is unchanged.
  Pinch, the mouse wheel or a double tap pulls out to a wider view (half the scale); the default
  stays close.
- **Fights on the map** (no cut to a battle screen): when an encounter starts, the party stops,
  the camera eases about 1.35x closer over 0.7 s, and heroes and foes walk from their map spots to
  their battle spots on the same terrain (foes without a map spot, such as sea monsters, step in
  from a little way off). The fight plays out there with the existing turn pacing, effects,
  numbers and groups of 1-6, without dimming the map. A won fight ends in a victory hop, the reward
  pop and any chest reveal, then the party walks back into formation as the camera eases out over
  0.8 s. Wipes and retreats use the same camera. Castles and dungeons keep their stage.
  Presentation only: the battle logic and the offline simulation are unchanged.
- **Low-end phones**: render time is measured every frame. Over budget, columns drop to half
  resolution, then the far field shortens to 380 tiles, then columns drop to a third; each step
  comes back when frames are fast. The far field always runs at half horizontal resolution, and
  rows hidden under the bottom bar are not marched.

## 4. Difficulty: a danger field plus a party floor

This is the cleanest fit for a sphere. **Danger is a smooth field over the planet**, and the **party's own strength sets a floor**.

### 4.1 Danger field

`D(p) = 11 · (θ / π)^0.8 + w(θ) · (2 · (n(p) − 0.5) + 3 · dread(p))`

- θ is the great-circle angle from the spawn point. That gives 0 at spawn, about 6.3 at the equator from spawn, and 11 at the antipode. The power curve (1.1 balance; it was a smoothstep) makes danger rise right away near the start, so an idle party meets its frontier within the first ~1,000 tiles.
- `n` is low-frequency noise (period ~1,500 tiles), which adds ±1 level of local variation.
- `dread` is ridged noise, thresholded into **Dread zones** (~8% of the surface) that add up to +3. They're marked red on the map. At sea they show as Maelstrom waters. These are the tough zones you steer around.
- `w(θ)` ramps from 0 to 1 over the first 3,000 tiles, so the start is never a noise spike.
- A region's displayed level is D at its seed point. Encounters use D where the encounter happens, so levels change smoothly across borders.

### 4.2 Party power and encounter level

- **Party power P** is the level at which the party kills a normal foe in about 4 s: `P = log₃.₄(partyDps · 4 / 28)`.
- **Encounter level** is `L = max(D(p), P − 1.5)`. The party floor keeps old zones worth fighting in, so walking forever stays interesting. Zones above the floor are where the challenge is.
- Economy formulas take a continuous level instead of 1.0's integer region:
  - `monsterHp = 28 · 3.4^e(L) · SIZE_HP[size]`, plus the 1.0 XP and gold formulas;
  - `e(L) = L` up to 9, then `9 + 0.6 (L − 9)`, so numbers stay readable forever;
  - loot tier ≤ `tierCap(e(L))`.
- **Fights can fail.** A normal fight that lasts 30 s ends with "The party retreats", with no penalty; then autopilot turns away. At L = P + 2 a fight takes about 46 s, so zones more than about two levels above you are effectively walls. They're soft walls you outgrow, not gates.
- **Renown** replaces 1.0's `unlocked` for the caps. It is the highest L of a foe defeated **while watched**, rounded to the nearest level (rounding, not floor, so the party floor P − 1.5 can never freeze renown below the caps it needs):
  - `levelCap = 12 + 10·renown`, `gearCap = 15 + 12·renown`.
  - Offline time and purchases never raise renown, so they can't skip the adventure.
- The HUD shows region name · Lv N, and a colour against party power: green ≤ P, yellow ≤ P+1, red above.

### 4.3 Sea monsters

- At sea, encounters roll from a **separate sea roster** rather than the region's land roster, scaled by the same encounter level L.
- The roster (as shipped in 1.1.0): Kraken, Ghost Ship, Sea Serpent, Giant Crab, Drift Jelly, Storm Ray, Reef Golem and Brine Drake. Kraken and Ghost Ship are new hand-drawn sprites. The others reuse 1.0's monster forge archetypes with sea hues.
- Ocean region guardians are giant krakens or ghost ships, named per region.
- Audio cues at sea: a splash and sail sound on embark, a thump on landing, and a soft wave swell every 3–6 s while afloat.
- Sea fights use the same rules, rewards and 30 s retreat. Chests at sea are floating crates.

### 4.4 Guardians (optional)

- Each region's lair holds its guardian, using 1.0's boss art and rules: level = region level + 1, a 40 s timer, and retreat with no penalty.
- **Reward**: ≈10 min of income, a guaranteed top-tier item and a journal entry. It respawns after 24 h.
- Guardians gate nothing. 1.0's "24 kills to summon the boss" is gone.

### 4.5 Party HP, wipes and the frontier stall (core balance)

Todd's 1.0 feedback: enemies never hurt the heroes, so a party left running would beat the game in 30–45 minutes. In 1.1, **power comes only from the player spending**, and **enemies hurt**, so an idle party stalls at its frontier.

- **Spending is the only source of power.**
  - XP and gold are still earned automatically, but hero levels, skills and gear upgrades only rise when the player taps Level or Upgrade. Unspent XP and gold do nothing.
  - **Found loot no longer auto-equips.** A better drop waits in the Gear panel ("Equip found Tier N", with a Gear badge) until the player taps it. Paid grants still equip directly, because the purchase is the player's action.
- **Party HP.** The party shares one HP pool (`game.hp`, 0..1 of max).
  - Max HP is the sum of the heroes' HP. Hero HP grows with level and the armor row (Warrior and Knight are sturdier).
  - **Toughness** T is defined like power P: the log₃.₄ of max HP over a reference, passed through `eff`. A new party has T ≈ P ≈ 1.
- **Damage.** In a fight the party loses `0.02 × 3.4^(eff(L) − eff(T)) × size factor × Knight guard` of max HP per second.
  - Size factors: normal 1, great 1.6, guardian 1.
  - A fight lasts `monsterHp / partyDps`, so a normal foe at L = P = T costs about **8% HP**. The damage per fight scales as 3.4^(2L − P − T).
  - So at P + 0.5 one fight costs ~27%, a great foe ~70%, and a few fights wipe the party. Both offence (levels, weapon) and defence (levels, armor) matter.
- **Recovery.**
  - Walking regenerates 3% of max HP per second.
  - Below 30% the party stops and **rests** at a campfire (8%/s) until 95%, then walks on.
  - Towns and ports heal 5× faster.
  - No potions and no immortality.
- **Wipe.** At 0 HP the heroes fall and fade (≈1.2 s), the screen dims, and they **reappear at a camp**: "The party regroups at …".
  - **Castle camps (2026-12-10, `bigworld/camps.ts`).** The camp is a *castle camp*: little watchtower-and-tents checkpoints on rings around home graded by monster level (Lv 5, 10, 15 … 65; several per ring, one on the main story's road), plus **Hearth Camp** a few steps from home, always unlocked. Reaching a camp unlocks it and rests the party to full; camps within ~1,500 tiles are heard of (Map rumours) and one within 600 tiles not yet reached gets a short autopilot detour (offline too).
  - A wipe carries the party to the **nearest unlocked camp whose danger is at most `retreatLevel(P, level fallen at)`** (two zones under the weaker of the two), else Hearth Camp. Never the death spot; a "Walk there" into lands beyond the autopilot's limit is dropped so it doesn't lead straight back. Toast: "Carried back to <camp>".
  - At a camp, a **free warp** goes to the next-easier unlocked camp (the highest ring strictly below, nearest within it), else Hearth Camp: never sideways or up. Unlocked camps are ordinary gem warp targets. Saves keep `world.camps` (ids); older saves get Hearth Camp plus the camps beside their trail/journal.
  - The party respawns at 60% HP, facing the way it was going, and rests at the camp fire before walking on.
  - There is no gold or item penalty, and purchases are never touched. The penalty is the walk back.
- **No death loops.**
  - After **2 wipes within 45 minutes** with no real power gain (P not more than 0.1 above P at the last wipe), the party enters **farm mode**.
  - In farm mode the autopilot turns away from anything above P − 0.2 and stays within ~300 tiles of the camp. The HUD shows **"Your heroes need upgrades"**: a badge on Heroes and Gear plus a one-time toast.
  - Farm mode ends as soon as spending lifts P by more than 0.1: "Stronger! The party heads for the frontier again." It also lapses after **3 hours without a wipe**, so a party that can't upgrade (level cap) tries the frontier again instead of farming forever.
  - Outside farm mode the autopilot avoids zones above P + 0.6, so it pushes to the frontier but not far past it.
- **Offline and timeskip use the same simulation** (shared code in bigworld/offline.ts):
  - It runs in encounter cycles: walk → fight at L = encounterLevel(D, P) (a great foe every ~5.5 fights) → regen, resting when low.
  - It handles wipes, respawn and farm mode exactly as online, and the walk is still capped at 600 tiles.
  - Rewards are paid at the encounter level the party ends up fighting at, so a party pushed back after a wipe earns farm-zone rates.
  - Idling forever can't beat the game or reach the far side: without spending, P never rises.
- **Tuning targets** (measured with the stage-g sim, since replaced by tools/progress.ts; stated in §9):
  - A never-upgrading party stalls (first wipe, then farm mode) within roughly **15–30 minutes of walking**.
  - An engaged player who logs in twice a day and spends keeps pushing the frontier for **weeks**.
  - The antipode (danger ≈ 11) is a long-term goal.
- **Measured** (stage g, with the old `tools/balance.ts`, now removed; current pacing is §11.7 / `npx tsx tools/progress.ts <seed> 30`):
  - Never spends, seed 7: first wipe at 35 min, farm mode at 50 min, never more than 1,024 tiles from the start in 6 h.
  - Never spends, seed 11: first wipe at 100 min, farm at 110 min, max 811 tiles. Its start region is a coast-bound pocket, so the party walks ~350 tiles per 5 min but keeps turning back near spawn. The stall is the same; it is just reached later.
  - Never spends, 48 h offline (test): stays within 2,500 tiles.
  - Engaged, 2 × 30 min/day: day 1 P ≈ 5.1–5.4, renown 4–5. Day 7 P ≈ 6.7, renown 5–6. Day 42 P ≈ 7.2, renown 7, frontier danger ≈ 6.8–6.9, 5,600–8,300 tiles out. Progress keeps coming for weeks but slows (exponential level costs, tier caps), so the far side (danger 9–11) is months of play.
  - Seed 11 also exposed a pre-existing spawn bug: the start clearing could sit inside a mountain massif. `findSpawn` now requires at least 6 of 16 rays from the spawn to be free of blocked tiles out to 90 tiles (tested on six seeds).

## 5. Exploration UI

- **Fog of war** covers land and sea alike. Cells are 4×4 face tiles, so a chunk is 64 bits, saved as base64 per touched chunk under `face:cx:cy`. The party reveals a radius of 10 tiles.
- **Journal.** Discovered places with name, kind, region, level and distance, filterable by kind, with Travel (towns) or Head there. It counts towns and ports, dungeons, landmarks, islands, wrecks, sea marvels, shards and guardians.
- **Map** is a single zoomable globe (as built; the separate local chart view was dropped because the zoomed globe covers it):
  - An orthographic planet. Drag rotates it; the zoom buttons (or wheel) go from the whole planet to about 1 px per fog cell, and the map opens zoomed in on the party. Explored cells are drawn in biome colour (sea in blue tones) and unexplored ones dark, so coastlines appear as you explore. It shows Dread zones, discovered POI icons, the start point, the party with its heading arrow, and the intended great circle. It's rendered per pixel at 180×180 from fog.
  - **Party** recentres the map. Tapping a POI (on the globe or in the journal list) selects it, with Travel / Head there.

## 6. Offline progress and timeskip

- **Rewards follow 1.0's rules:** full rate for 8 h, 60% from 8 to 24 h, 30% from 24 to 48 h, a cap of 24.8 equivalent hours, computed over the whole absence. The rate is evaluated at the encounter level where the party stands.
- **The walk.** The party continues forward along its heading for `min(eff × 2.25 × 0.25, 600)` tiles, along the great circle.
  - It uses the pure `tileAt(p)` for terrain, and bends around mountains and cliffs with a coarse probe.
  - It **crosses oceans by boat** like the live walk.
  - It **refuses to enter zones above P + 0.5** (stricter than online): it turns toward lower danger, or stops.
- It reveals fog and discovers the **towns, ports, landmarks, islands and sea marvels** it passes. Dungeons, wrecks, guardians and Star Shards need active play. Offline time never raises renown.
- The away summary adds "Walked N tiles · Found: Mossgate (town), …".
- **timeskip.4h** grants 4 h of idle rewards through `idleRewards` (unchanged), plus the same 4 h offline walk.

## 7. Save migration (v2 → v3)

- `Game.version` becomes 3. The save key stays `idle-fantasy.v2`.
- The raw v2 JSON is backed up once to `idle-fantasy.v2.bak` before the first v3 write.
- New `world` block:
  - `seed`;
  - `p` [x, y, z] and `f` [x, y, z], renormalised on load;
  - `intended` heading;
  - `fog`;
  - `journal` (≤ 500);
  - `found` (resolved POI ids, delve/guardian timestamps; ≤ 4,000);
  - `shards`, `renown`, `tutorial`.
- **Preserved as-is:**
  - heroes, XP, gold and their totals;
  - gear, chests, totalKills;
  - the IAP ledger (`granted`, `owned`);
  - settings, `introSeen`, `stamp`;
  - a pending away summary (collected normally).
- **Placement.** `renown = v2.unlocked`.
  - A v2 player in region r is placed in the region whose level is closest to r, preferring one with 1.0 region r's biome. They start at that region's nearest town, or its seed point snapped to walkable.
  - A fresh or region-0 player starts at spawn.
  - Old `kills`, `region`, `x` and `z` are kept, unused, for the record.
- **Unit tests:**
  - round trip;
  - IAP ledger untouched;
  - backup written;
  - placed on a walkable tile at a level within ±1.25 of r (the region grid is coarse, so the nearest matching region can be a quarter level off);
  - renown equals unlocked, so caps are unchanged;
  - corrupt or missing world block falls back safely.

## 8. Rendering and performance (mid-range phone, 60 fps)

- **Same look as 1.0.** It's the same 180×320 canvas, baked ray table, dithered sky and sprites.
  - True curvature at R = 5,215 would look flat, so the horizon keeps a **stylised view curvature** (the ray table's visual radius goes from 34 to about 60, which pushes the horizon a little farther out). The ray table returns local arc coordinates (side, forward) in tiles, which map through the chart.
  - Sky parallax follows accumulated heading.
- **Ground.** Each pixel costs one 2×2 transform plus a chart lookup (~57.6k per frame). Tile type and biome come from Uint8Arrays.
- **Chunk cache.** An LRU of 64 chunks, about 100 KiB. Chunks are prefetched within a radius of 2, at most 2 generated per frame, and the chart is rebuilt every 16 tiles.
- **Props.** At most 90 drawn, nearest first: trees on forest, peaks on mountains, palms on beaches, rocks and reefs in the shallows. At most 6 POI sprites, 1 roaming foe, 1 chest, and the boat when at sea.
- **Saved state** is capped: fog at 8,000 chunks (oldest dropped, which only re-fogs them), journal at 500, found at 4,000.
- **Globe map** is 32k pixels, cached and redrawn only while rotating.

## 9. Build stages (each one buildable and playable, committed and pushed)

- **(a)** Cube-sphere geometry, 3D-noise terrain with continents and oceans, regions, the danger field, chunk cache and local chart, the new renderer, great-circle motion, and the boat with embark/disembark.
- **(b)** Drag steering, intended heading, whisker avoidance, chart A*, autopilot detours, danger avoidance and fight retreat.
- **(c)** Fog of war, journal, globe and local map, fast travel and Head there.
- **(d)** Level-based economy and renown, offline walk and timeskip, v2→v3 migration, and tests (migration, determinism, seams, connectivity).
- **(e)** Polish: POI, boat and sea-monster art, audio cues (waves, embark), UI, the tutorial hint and a performance pass. Then v1.1.0 / vc2 AAB, screenshots, merge and the Pages update.
- **(g)** Core balance (§4.5): party HP and damage, rest, wipes and camp respawn, farm mode and the upgrade nudge, loot stash (no auto-equip), the offline/timeskip simulation with wipes, and pacing-sim tuning (now tools/progress.ts).
- **(h)** Castles and dungeons (§2.10): castle placement and names, interior generator (themes, floors, chests, mini-boss and boss), interior view and auto-walk, boss tap, castle visit with offers, saves, events, analytics stub, ambience and music fields, and tests.
- **(i)** Peaceful town visits (§2.11): town and port interiors, villager speech bubbles with rumours, lore, hints and jokes, inn, shop, church, quest board, hidden item, Stay / Leave / tap-to-talk, pacing, events, track stubs, and the town music scene.
- **(j)** Roaming (§3.1): top-down 3/4 overworld renderer with parallel-transported camera, standing sprites, battle stage, follower trail; wandering waypoints (places and natural features), meander, discovery pauses and small finds.
- **(f)** Seamless transitions (§2.8): generator blend weights, dithered and lerped ground, crossfaded props, ambient sky, fog and weather blend, `world.ambience` plus the `place` signal for the music layer, guardian victory walk-on, and fast-travel walk-out and arrival.
- **(m)** Terrain elevation (§2.5.2): shared altitude, snow line by latitude, marsh, rivers by flow and drainage with fords and bridges, lakes, deltas, hillshade and contours, height offsets, slope speed, altitude and water enemy rosters with rare peak elders, tests.
- **(l)** Real horizon (§3.2): skyline strip from a cached low-res heightfield and per-region landmark index, curvature, atmospheric perspective, camera easing toward the intended heading, reachable wonders (new POI kind with themed interiors), tap-to-steer on the skyline, tests.
- **(k)** True gradients (§2.8 rev 4): 360-tile bands with all-region weights and noise-weighted mixing, per-biome lighting and fog, gradual enemy mix, held-biome music blend via `setMusicContext`, dissolves instead of the iris, title card, fast-travel fade and wipe blackout.

## 10. Open questions for Todd (defaults are used until answered)

1. **Size**: about 4 h of walking to circle the planet (R ≈ 5,215 tiles). Bigger or smaller?
2. **Danger shape**: grows toward the antipode, plus Dread zones. Or would you prefer a few high-danger "continents" scattered around?
3. **Party floor** `P − 1.5`: should old areas stay this relevant, or be allowed to become trivially easy?
4. **Head there** (map-chosen heading): OK as a steering aid, or should the only steering be drag?
5. **Ocean share**: about 40% (proposed). More sea for longer voyages, or less?

## 11. World rev 7: a much bigger world, discovered by playing (Todd, 2026-12-06)

Rev 7 keeps every earlier system (tiles, chunks, regions, interiors, the danger field, offline sim)
and makes the planet 100x larger, fills it from a seeded place catalog, and turns the Map into the
way you find and travel to places.

### 11.1 Scale and the catalog
- `sphere.SCALE = 100`: N = 819,200 tiles per face edge, radius ~521,500 tiles, ~1.64M tiles to the
  antipode. Continents, biomes and the danger field are scaled with it; tile-level detail (cliffs,
  forests, rivers every few hundred tiles) is unchanged. 1,600 named regions (~40,000 tiles across).
- `places.ts`: about 240 places per seed. Home (a town beside the start), three starters a few hours
  out (a hamlet, a dungeon, a shrine), then a Poisson-disk spread over the land, denser near home.
  Kinds: town (hamlet / town / walled city), port (on a coast, facing open water), castle, dungeon,
  cave, tower, shrine, ruins, volcano (in lava country). Names are unique; castles and ruins carry a
  ruler. Places are POIs in their chunks (ids `pl:n`), so the overworld, interiors, quests and the
  journal all see them. Wonders are retired; castles, ruins, towers, volcanoes and walled cities are
  the skyline landmarks.

### 11.2 Terrain and biomes
- `biomeAt`: Plains near home; then heat (latitude on a seeded climate axis, cooled by altitude) and
  moisture pick Lava, Tundra, Mountains, Hills, Coast, Desert, Swamp, Forest or Plains; the Veil past
  94% of the way round. A region's palette (and so its monster roster) is the biome at its seed.
- Walking speed by biome (`PALETTE_SPEED`): deserts, swamps, snow and highlands are slower; the sea
  is faster once aboard (`SEA_SPEED` 1.6).
- The Map globe draws the whole planet from a lazy cube-map of biome and height (`globe-terrain.ts`),
  with texture dots (trees, dunes, pools, snow, lava cracks, snowcaps), animated waves, beaches, and
  explored ground brighter than unexplored. Close up, explored ground shows the real tiles.

### 11.3 Places on the Map
- Pixel glyphs per kind and town tier (`glyphs.ts`), a '?' for places only heard of, a danger ring
  coloured against the party's power (Easy / Fair / Tough / Dangerous / Deadly, skulls in the list).
- Tapping a place (globe or list) selects it: the globe recentres, the glyph pulses and is named.
- The list: known places grouped by idle travel time (within a day, a few days, up to two weeks, far
  lands), each with its ETA, monster level and danger; filters All / Towns / Dungeons / Castles / Other.

### 11.4 Discovery
- A new game knows home (visited) and the three starters (rumoured).
- Rumours (`pickRumour`) pick an unknown place a little beyond the farthest one the party knows of,
  near whoever tells it, so discovery pushes outward. Sources: a villager's rumour in town (one new
  place per town per day), shrines (two), about one dungeon chest in four (an old map), and claimed
  board, story and side quests. The line says what, which way and roughly how far ("a tower past
  the eastern woods, about two days' walk"); the place appears on the globe and in the list.

### 11.5 Difficulty by distance
- `dangerAt(s) = DANGER_MAX * s^DANGER_EXP` (9.5, 0.3 since §12; was 0.65) for s = great-circle
  fraction from home (0 at home, 1 at the antipode), plus local variation that fades in over the first
  30,000 tiles. Shown as "Lv" via `displayLevel`: Lv 1-3 in the tutorial lands, ~10 a day out (s 0.016),
  ~29 a fifth of the way, ~65 at the antipode. The climb is front-loaded so every long leg of the story
  asks for upgrades (§12.3).
- Renown is the highest encounter level beaten while watching, so it follows the distance travelled.

### 11.6 Real travel
- `IDLE_PACE` 1.05 tiles per real second since §12 (was 0.8; fights and rests included), times the
  biome speed: ~18 days of straight idle travel from home to the antipode (the story route winds and
  waits for power, ~30 days). The Map shows the same ETA (`etaSeconds`, "~19 days").
- "Walk there" sets a destination the party walks to on its own, live and offline, re-aiming as it
  goes; a long drag cancels it. Offline, the first 600 tiles are walked tile by tile, then a coarse
  walk covers the rest at the idle pace (no cap), fighting on the way, bending around lands too
  dangerous for it (it waits there for more power), finding towns it passes, and staying at the
  destination once it arrives. Without a destination the walk keeps on outward along the frontier.
  The path is sampled into a trail drawn on the globe.
- Warp stays free and only goes to visited towns, ports and castles.

### 11.7 Level cap and pacing
- Hero level hard cap 65 (`MAX_HERO_LEVEL`); the cap is still 12 + 6 x renown below that. Job levels
  keep their own cap. Level costs are the FF-pacing curve (1.13^level).
- `tools/progress.ts` / `tests/progress.test.ts`: a casual player (2 x 30 min a day) reaches renown
  4 on day 7, 6-7 on day 14, 9 on day 21, renown 10 around day 22-24 and Lv 65 around day 24-25, and
  stands at the antipode by day 30 (94-96% of the way) with power ~9.55 (the antipode is 9.5): just
  strong enough (seeds 7 and 1337; gear UPGRADE_SCALE 300). A day-7 save left 14 days and then spent
  out reaches Lv 29-31 (under its renown cap of 36) with power 6.5: no skipping the walk.
- Lv 65 is set mostly by XP (levelCost), not gear gold: UPGRADE_SCALE 240-300 moves it only from day
  ~19-24 to ~24-25. Moving it later needs a levelCost change.

### 11.8 Save migration
- `world.gen` marks the world revision. An older world is re-laid on load (`migrate.ts`): the seed is
  kept (it lays out the same new world every time), and so are heroes, gold, XP, gear, renown, Star
  Shards, quests, settings and the IAP ledger. The party starts again at home knowing home and the
  starters; old fog, journal, dungeon progress and camps (which pointed at places that no longer
  exist) are cleared. The player is told once ("The world has grown").

## 12. The main story: a month-long walk to the Starforge (Todd, 2026-12-07)

The spine of the quest system. The Starforge, the planet's inner energy source from the prologue,
has gone quiet; its last working heart lies at the antipode of the party's home (per seed). A player
who checks in once or twice a day reaches it in about a month of real time. Afterwards the world
stays open for free roaming: every place, board and side quest remains.

### 12.1 One tuning table (`src/bigworld/pacing.ts`)
- Planet size (`PLANET_SCALE` 100), walking speed (`IDLE_PACE` 1.05, `SEA_SPEED` 1.6), the threat
  climb (`DANGER_MAX` 9.5, `DANGER_EXP` 0.3), the Starforge's fixed threat (`STARFORGE_THREAT` 8.9),
  the stall pay (`STALL_RATE` 0.5), the wall (`RING_SLACK` 0) and the legs (`LEGS`) live together;
  sphere.ts, gen.ts and travel.ts read their constants from it.
- The legs: chapter 1 is a tutorial of three short walks (Brookmere hamlet ~320 tiles, Castle
  Dawnhold ~700, Hushwater Hollow ~1,100: a few minutes each); chapter 2 a dungeon about a day out
  (s 0.016, hours of walking plus levelling to its Lv ~10); chapters 3-7 a leg each at s 0.2 / 0.4 /
  0.6 / 0.8 / 1.0 (5-7 days apart), ending at the Starforge (pl:900, a five-floor volcano dungeon on
  the land nearest the antipode; boss "The Hollow Heart").
- `tools/story-sim.ts` simulates a player with two ~30-minute sessions on odd days and one on even
  days; `tests/story.test.ts` checks it. Seeds 7 / 1337 / 42 / 99 finish on days 26.8 / 27.8 /
  27.8 / 29.8 with 1-2 stalls each and no offline boss fights. Quest 4 ~day 2, 5 ~day 8-10, 6 ~13-14,
  7 ~18-20, 8 ~23-26.

### 12.2 The route and the quests (`story-route.ts`, `quests/story.ts`)
- **Home is the North Pole, the Starforge the South Pole** (Todd, 2026-12-22; `src/bigworld/north.ts`). The
  Map's up, compass words and the sun read north from there. Within ~18,000 tiles of a pole a fixed grid north
  is used (no spinning compass), turning into the true one by ~36,000. The climate has its own, tilted axis.
- `storyPath(seed, s)` (places.ts; Todd 2026-12-22: "a path that starts at the top and ends at the bottom
  and covers the whole globe"): a spiral from home (s 0) to the antipode (s 1), `STORY_TURNS` (2) times
  round, turned to cross the most land. Monster level goes by distance from home, so it climbs steadily
  along it. Each leg's site is the dungeon / cave / tower / volcano / ruins nearest the path at the leg's
  s; stops (`via`) about 35 degrees apart keep the walk on the path, and the giver is the last of them
  (report-back legs: the town nearest the site). Armories take the road's own towns where one fits.
  Half the land lies within ~20 degrees of the road, all of it within ~55. Stops are places of the catalog.
- **The last quest goes round the big towns by the Starforge first** (Todd, 2026-12-26; story-route.ts
  `forgeTowns`, `RouteLeg.ring`): every town, city and port (no hamlets) within 30 degrees of it, at least the
  nearest 3, in a short order, flown by airship. Older saves on that quest get them on load. Armories are
  picked without them (`roadStops`), so they stay where saves know them.
- The road is ~3 times the straight way, so the away walk follows it `ROAD_PACE` (2.1) times as fast
  (ETAs and Hurry too): seeds 7 / 1337 / 42 / 99 finish on days ~27-32.
- `straightRoute` is the road of before; only the ring camps (camps.ts) are still laid along it, as saves
  hold them by number. Saves from then have no `story.road`: engine.ts `layRoad` lays their quest again.
- "The Quiet Forge": nine main quests (`main:1`..`main:9`) in seven chapters. Steps are walks
  (`reach`, within 30 tiles, live or offline) and, on every leg past the tutorial, a boss (a
  `dungeon` clear of the site: active only). Quests 3, 5 and 7 end by walking back to the giver; the
  reward is always claimed in person. Quest 5 is "Proof of Courage" and sets
  `quest:proof_of_courage` (the jobs class change). No Renown gates (`storyGate()` returns null):
  the distance rings gate the story.
- The engine steers: the active main quest sets the world's "Walk there" to its next place,
  chaining the remaining walks up to the boss door, which is held. A destination the player chose
  wins. Stops passed while away are credited on return (`world.reached`).

### 12.3 Progress gates
- Power < threat stops progress: a destination walk stops where the distance ring's threat passes
  the party's power (local spikes are crossed while fights are winnable; narrow dread pockets are
  sidestepped or crossed). Wipes heal and regroup at the last safe camp; losses pay nothing.
- Stalled time (beaten back, farming the last safe ground, or held at the wall) earns idle rewards at
  `STALL_RATE`. The away report says "Stuck near <place> · upgrade to push on".
- Offline and idle alone are not quite enough: a player who never spends stops at the tutorial boss,
  and one who never returns gets nowhere near the antipode (both in tests/story.test.ts).
- A main boss needs the player there: an idle walk parks the party at the door (`hold`); nothing
  fights it offline. Arrival is noted ("Its master waits for you").

### 12.4 On the way: the travel journal
- The offline walk logs notes (at most 30 per absence): biomes entered, chests every 25,000 tiles
  (ten minutes of gold), small dungeons within 2,500 tiles of the path cleared when the party clearly
  out-powers them, up to three rumours heard in towns passed, stops passed, arrival, and where it got
  stuck. Chest and dungeon gold is paid with the away rewards. "While you were away" shows the last
  three notes, with the rest behind a tap.

### 12.5 Local notifications (`src/notify`)
- Device-local only (@capacitor/local-notifications, inexact alarms: `SCHEDULE_EXACT_ALARM` is
  stripped from the manifest). No server, push service or network use; no analytics.
- `forecast.ts` runs the same offline walk ahead on a copy of the save, an hour at a time for up to
  7 days, and notes arrivals, the boss door, getting stuck, and 25 / 50 / 75% of a long leg.
  `plan.ts` turns that into at most 4 notifications: "Your party reached <place>", "Boss awaits at
  <dungeon>", "Your party is stuck near <place>: upgrade to push on", "<n>% of the way to <place>".
  Quiet hours 10pm-8am local move them to 8am; when several land together the most important wins
  (boss > stuck > arrival > milestone). Fixed ids, so each re-plan replaces the last.
- Re-planned on every open and every pause. POST_NOTIFICATIONS (Android 13+) is asked once, in the
  foreground, when main quest 4 (the first long leg) is active, never at launch. Settings → Travel
  notifications switches them off (and cancels what is pending).

### 12.6 Save migration
- `story.v` (`STORY_SPINE` 2) marks the new spine. An older save (the 12-chapter "Sideways Star") is
  placed once by where the party is and how strong it is: anyone past home starts at quest 4, then
  every leg whose site is no farther out than the party and no stronger than it (+0.3) counts as
  done. Skipped quests pay nothing; titles and flags stay, and a party placed past quest 5 gets the
  class-change flag. New games start at quest 1.
