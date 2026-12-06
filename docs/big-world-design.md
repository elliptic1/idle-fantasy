# Idle Fantasy 1.1.0 — "Big World" design

Status: draft for build on branch `big-world` (2026-12-06). v1.0.0 (vc1, tag `v1.0.0` = `19a27b3`) is untouched.

> Todd: "I wanted it to be procedurally huge with lots of places to explore, the player would steer them."

## 1. What changes for the player

v1.0 is a road that runs forward forever. 1.1 replaces it with a **huge seeded overworld** you can steer across.

- The curved-planet view stays. The camera now follows the party's **heading** instead of always facing +z.
- If you do nothing, the party still **auto-explores, auto-fights and loots**: this stays an idle game.
- If you want to steer:
  - **tap the ground** to walk there;
  - **drag left/right** to turn;
  - **tap a spot on the map**, or **Travel** from the journal.

  The party pathfinds around water, cliffs and mountains.

Fixed in 1.1:
- Experience and gold pools, tap-to-spend, Level all / Upgrade best.
- Auto-equipping loot.
- The 8 IAP products and purchase handling.
- No ads, analytics, network use or new permissions.

## 2. World generator (`src/bigworld/`)

**Grid.** One tile is 1 world unit. The party walks at about 2.25 tiles/s. Each **chunk** is 32×32 tiles, generated deterministically from `(worldSeed, cx, cy)` with integer hashing and value noise. There is no `Math.random` and no wall-clock input. The world is effectively endless: coordinates are int32 chunk indices, roughly ±68 billion tiles.

**Rings = the starting continent.** Distance from the origin `d = |(x, y)|` defines danger rings of width **W = 240 tiles**. Ring 0–9 are the v1 regions, in order, so v1's 10 regions become the inner continent: Sunpetal Downs at the centre, The Veilward Rim at r 2160–2400. Rings ≥ 10 continue endlessly; they cycle the ten palettes with hue shifts and generated names ("the Far Ashlands of Kesh").

**Terrain per tile.** Three noise fields: elevation, moisture and warmth.
- Elevation gives deep water and mountains. Both are **impassable**; shallow water and forests are passable.
- Moisture and warmth pick the local variant inside the ring's palette: meadow, wood, marsh, dune, snow, ash, coral, steppe, crystal or veil. Each ring is mostly its own biome, with neighbour-biome patches near the ring edges.
- Roads are carved between towns.
- Within 6 tiles of the origin there are never blocking tiles.

**Points of interest (POIs).** Each chunk gets 0–2 POIs from its hash, rejected if the tile is impassable or the POI would sit within 10 tiles of another POI.

| Kind | Rate | Effect when the party reaches it |
| --- | --- | --- |
| Town | ~1 per 6 chunks | Journal entry. "Rested" XP+gold burst (≈90 s of income). Becomes a fast-travel point. |
| Dungeon | ~1 per 5 chunks | A **delve**: 3 back-to-back fights at danger +0.5, then a chest with a guaranteed tier-capped item. Re-delvable after 10 min. |
| Landmark | ~1 per 4 chunks | Journal entry, flavour line, small XP burst. |
| Rare discovery | ~1 per 40 chunks | Star Shard: a permanent +1% XP and gold, capped at +25%. Recorded in the journal. |
| Guardian lair | 1 per ring | Fixed seeded spot in the ring's outer half. It holds the ring's guardian (v1 boss). |

**Difficulty scaling.**
- Enemy danger comes from distance: `danger = d / W`.
- The economy uses `effRegion(danger)`. This is linear up to ring 9, then grows at 0.6× per ring, so numbers stay in thousands and millions rather than billions.
- Loot tier is capped by `tierCap(effRegion)`, as in v1.
- **The mist wall.** Rings beyond `unlocked + 1` are shrouded in mist and impassable. A ring opens when you defeat the previous ring's guardian. After 24 kills in the frontier ring the lair is "rumoured" (journal plus a map pin), and autopilot will head there. This keeps v1's rule that guardians fall only while you watch, and that idle time can't skip content.

## 3. Steering and pathfinding

- **Inputs:**
  - Tap on the 3D view: the existing baked ray table already maps each screen pixel to local ground coordinates, so it gives the world target directly.
  - Drag: turn the heading at up to 2.4 rad/s.
  - Map or journal: a destination.
  - ←/→ keys turn; ↑ walks to the next POI.
- **Pathfinding.** A* on the tile grid in a 96×96-tile window around the party, with 8-neighbour moves and an octile heuristic.
  - Node cap is 6000. If that's exceeded or the goal is outside the window, the party walks to the best partial node, which acts as a waypoint, and replans.
  - It replans when it reaches a waypoint, when it's blocked, or every 3 s.
  - Smoothing: the party steers toward the farthest path node with a clear line of sight.
- **Autopilot** (no input for 6 s). Target priority:
  1. a visible foe or chest within 10 tiles;
  2. the guardian lair, once rumoured;
  3. the nearest undiscovered POI in a revealed or adjacent chunk;
  4. the nearest unexplored fog cell in an allowed ring, preferring the frontier ring.
- A destination marker and dotted path show on the map. A tutorial hint ("Tap the ground to steer · drag to turn") appears until the player first steers, or for 3 sessions.

## 4. Exploration rewards

- **Fog of war.** Cells are 4×4 tiles, so a chunk is 8×8 cells = 64 bits, saved as 11 base64 chars per touched chunk. The party reveals a radius of 10 tiles.
- **Journal.** A list of discovered places (name, kind, ring, distance), filterable by kind, with **Travel** to set the destination. It counts discoveries per kind: towns, dungeons, landmarks, Star Shards.
- **Map.** A zoomable map drawn only from explored cells, at 1, 2, 4 or 8 px per cell, with pinch, wheel and +/- zoom and drag to pan. It shows biome colours, POI icons, ring boundaries and the mist edge, the party and its heading, the path, and the destination. Tap to set a destination; double-tap or the "Party" button recentres.

## 5. Offline progress

The v1 rules are unchanged: full rate for 8 h, 60% from 8 to 24 h, 30% from 24 to 48 h, a hard cap of 24.8 equivalent hours, and taper computed over the whole absence. Kills only fill the gate, and guardians and lairs never resolve offline.

What's new:
- While away, the party **walks along its heading** for `min(eff × 2.25 × 0.25, 600)` tiles. That's a quarter of walking speed to allow for fights, and at most 600 tiles.
- It walks a bresenham line, reflecting off the mist wall and impassable tiles.
- It reveals fog along that line and auto-discovers towns and landmarks it passes. Delves and lairs need presence.
- "While you were away" adds "Explored N areas · Found: Mossgate (town), …".
- **timeskip.4h** keeps its v1 semantics: 4 h of idle rewards through `idleRewards`. It also walks the 4 h offline path, so it reveals and discovers along the heading. It never unlocks rings.

## 6. Save migration (v2 → v3)

`Game.version` becomes 3. New fields in a `world` block:
- `seed`, then position `x`/`y` (float tiles) and `heading`;
- `dest`, or null;
- `fog`: chunkKey → base64;
- `journal`: up to 500 entries;
- `found`: ids of resolved POIs, plus delve timestamps;
- `shards` and `tutorial`.

`readSave` accepts v2 and runs `migrateV2toV3`:
- Every v1 field is kept as is: heroes, XP, gold, gear, kills, unlocked, totalKills, chests, IAP ledger (`granted`, `owned`), settings, `introSeen`, `stamp` and `pending`.
- The v2 `seed` becomes the world seed.
- The party is placed in the middle of ring `region`, on the nearest passable tile at angle 0. This is the closest town in that ring if one exists, so a v1 player keeps their place on the continent.
- `unlocked` keeps the same meaning: rings 0..unlocked are open.
- A pending v2 away summary is kept and collected normally.

Saves are written with key `idle-fantasy.v2` (same key, newer version) after migration. A one-time backup of the raw v2 JSON goes to `idle-fantasy.v2.bak`. Unit tests cover:
- the round trip;
- that the IAP ledger is preserved;
- a party standing on a passable tile in the right ring;
- that a migrated save never unlocks anything.

## 7. Performance budget (mid-range phone, 60 fps target)

- **Render.** Unchanged 180×320 low-res canvas, scaled up crisp. The ground costs one rotation and one tile lookup per pixel, about 57.6k per frame.
- **Tile window.** Tiles come from a **96×96-tile window**, a `Uint8Array`, so lookups never touch a Map per pixel. The window is rebuilt from the chunk cache when the party moves more than 16 tiles from its centre.
- **Chunk cache.** Streaming radius is 2 chunks; the window covers 3×3 chunks plus margin. An LRU of **64 chunks** holds terrain (1 KiB each) plus POIs, about 100 KiB. Chunk generation is about 1 ms each, at most 2 per frame, with the rest deferred.
- **Entities.** At most 90 props drawn, 1 roaming foe, 1 chest, 1 battle and 6 POI sprites in view.
- **Saved state.** Fog is capped at 8,000 touched chunks (about 90 KiB), journal at 500 entries, `found` at 4,000 ids. The oldest fog chunks beyond the cap are dropped, which only re-fogs them.
- **Pathfinding.** A* is capped at 6,000 nodes, with replanning at most every 3 s or on a waypoint.
- **Map.** The overlay draws only explored cells and is cached per zoom level.

## 8. Open questions for Todd

1. **Steering default.** Should tapping the ground walk there, with drag to turn (proposed)? Or should drag alone steer, as in 1.0?
2. **Map scale.** Ring width is 240 tiles, so walking straight across the inner continent takes about 36 min. Bigger or smaller?
3. **Towns.** Should they eventually sell things, like a gold sink or cosmetic outfits? 1.1 only gives rest bonuses and fast travel. No IAP changes either way.
4. **Fast travel.** Free and instant between discovered towns (proposed), or a gold cost?
5. **Endless rings beyond ring 9.** Generated names and recoloured palettes for now. Do you want new art or monster families later?
6. **Existing players.** Place them at their v1 region's ring (proposed), or restart them at the centre with progress kept?
7. **Star Shards.** Is the permanent +1% each, capped at +25%, OK as a bonus that can't be bought? It is not sold.
8. **Store text and screenshots for 1.1.** Should the art/listing thread refresh them after this lands?
