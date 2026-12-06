# 03: Tech Stack & Overworld Rendering Architecture

Status: proposal v1 (2026-12-06). Covers the engine choice, the curved-planet overworld renderer, procedural world generation, auto-battle on the move, offline progress, saves, project layout, and milestones.

---

## 1. Engine choice

### What matters, in priority order
1. **Opens instantly and looks good on the first frame.** Idle games live or die on fast "open, glance, close" sessions.
2. **Todd's speed.** He writes Kotlin, Compose, and KMP every day, so the less new language and tooling he has to learn, the faster this ships.
3. **Pixel-perfect 2D plus one custom pseudo-3D shader.** The globe effect is a single fragment shader. Every engine we compare can run it, so this is not a deciding factor.
4. **Ads/IAP.** Play Billing, AdMob rewarded ads, and Play Games saves.
5. **APK size.**
6. **iOS later.** Nice to have, not committed.

### Comparison

| | **libGDX + KTX (Kotlin)** | **Godot 4** | **KorGE (Kotlin MPP)** | **Custom GL / Compose Canvas** | **Unity** |
|---|---|---|---|---|---|
| Language fit | Kotlin end to end. It's a normal Android app module, and Compose works for menus | GDScript/C#. New language and a new editor | Kotlin everywhere | Kotlin | C#. New stack |
| Pixel-perfect 2D | Yes (FBO + nearest filtering, integer upscale) | Yes, very good built-in pixel snap | Yes | Yes, but you build it yourself | Yes, with Pixel Perfect Camera |
| Curved-horizon shader | GLSL on a quad, trivial | Godot shader on a quad, trivial | Possible, less documented | GLSL (GLSurfaceView) or AGSL `RuntimeShader` (API 33+ only) | Shader Graph/HLSL, trivial |
| Min APK (per ABI, AAB) | **~3–6 MB** | ~20–30 MB stock templates (~12–15 MB custom-stripped) | ~8–12 MB | **~2–4 MB** | ~15–25 MB |
| Cold start to first frame | **~0.3–0.6 s** (an Activity plus a GL context) | ~1–2.5 s (engine boot + splash) | ~0.5–1 s | **Fastest** | ~1.5–3 s |
| Ads / IAP | **Native SDKs directly** (Play Billing, Google Mobile Ads, PGS), APIs Todd already uses | Official Play Billing plugin. AdMob through community plugins that lag SDK releases | Native via expect/actual | Native directly | Best in class (LevelPlay, Unity IAP) |
| iOS later | MobiVM backend (community-maintained, works but is the weak spot) | **Excellent** | **Excellent** (KMP) | Rewrite the renderer in Metal/SwiftUI | Excellent |
| Maturity / docs | 10+ years, huge community | Large, fast-moving | Small community, API churn between majors | You own everything (sprite batcher, input, audio) | Huge |
| Editor / tooling | Code-only, plus a desktop launcher for fast iteration | Full scene editor | IntelliJ plugin | None | Full editor |

Not chosen:
- **Unity**: heavy runtime, slow cold start, C#, licensing churn. Overkill for one shader and some sprites.
- **Plain Compose Canvas**: fine for the shop UI. As the world renderer it needs AGSL, which means API 33+, and you hand-roll batching, so it drops a chunk of the install base. A custom GLSurfaceView renderer is the leanest option, but it means rebuilding the 20% of libGDX you'd actually use.
- **KorGE**: the KMP story is great, but it's the riskiest bet on docs, community, and breaking changes.

### Recommendation: **libGDX (with KTX) for rendering, a pure-Kotlin KMP-ready `core` for all game logic, and Jetpack Compose for menus/shop**

Reasons:
- **Instant start and a tiny APK.** No engine boot, and the app is a normal Android Activity. The first frame can show the saved world position within about half a second.
- **Todd's whole toolbox applies**: Kotlin, Gradle, Compose, Play Billing, AdMob, Play Games, ntfy CI hooks, Android Studio profilers. There's no plugin gap for monetization.
- **Composited UI.** The libGDX view is embedded with `AndroidFragmentApplication` / `initializeForView` and Compose overlays sit on top for the shop, upgrades, and the "while you were away" dialog. In-world things (damage numbers, HP pips) are drawn in GL.
- **Option value on iOS.** All simulation, worldgen, economy, and save code lives in a `core` module with **no libGDX and no `java.*` imports**, so it can move into KMP `commonMain` unchanged. If iOS happens, we either use the MobiVM backend or put a thin native or Godot/KorGE renderer on top of the same core. The renderer is the smallest part of this game.
- **When to switch to Godot instead:** if iOS within about 6 months becomes a firm requirement, or a visual scene editor turns out to matter more than Kotlin speed.

> Environment note: **Godot 4.7.2 is installed** (`/opt/homebrew/bin/godot` and `/Applications/Godot.app`), but **no Android export templates are installed** (`~/Library/Application Support/Godot/export_templates` is missing). The Android SDK and NDK are present at `~/Library/Android/sdk`. That makes Godot cheap to spike as a fallback if needed. Nothing was installed.

---

## 2. Overworld rendering: the curved planet

### Pick: **an analytic ray-sphere shader on a full-screen quad, drawn into a low-res FBO**
- Render the world at a fixed **internal resolution of 180×320** (portrait, 9:16). Integer-upscale with `GL_NEAREST` and letterbox the remainder. That's 57.6k fragments per frame, which is trivial even on low-end GPUs and keeps every pixel chunky and NES-honest.
- The **logical world is an infinite flat tilemap.** The planet exists only in the renderer. Each screen ray is intersected with a sphere of radius `R` under the camera, and the hit point is "unwrapped" back to flat map coordinates by arc length. Rays that miss the sphere are sky, which gives a correctly curved horizon for free, and distant things rise over the horizon like ships at sea.
- Why not the alternatives:
  - **Per-scanline Mode 7 (HDMA style)** fakes curvature with a per-row term. It's cheaper but can't curve the horizon *sideways*. Keep it as a fallback (formula below).
  - **A real 3D sphere mesh** needs a texture of an infinite world on a finite sphere, plus pole distortion. Too much work for no benefit.

Suggested constants (tune by feel): tile = 16 px source art, camera height `H ≈ 5 tiles`, pitch ≈ 0.5 rad down, focal ≈ 160 px, `R ≈ 300 tiles`, which puts the horizon at about √(2RH) ≈ 55 tiles. A smaller `R` gives a more "tiny planet" look.

### Ground data on the GPU
- **`uTileIdx`**: a 256×256 R8 texture used as a **toroidal ring buffer** of tile IDs centered on the party (one texel per tile). As the party crosses tile rows or columns, only the new strip is uploaded with `glTexSubImage2D`.
- **`uAtlas`**: the tile atlas, 16×16 tiles of 16 px each. Animated water/lava uses `id + frame` offsets.
- **`uLod`**: a 16×16 texture holding each tile's average color, used far away to kill shimmer.
- **Precision gotcha:** float32 loses sub-tile precision past about 10⁶ tiles, and a long idle run gets there. The CPU keeps party position as `Long` tile + `Float` offset. The shader only ever sees **camera-relative** coordinates, plus the ring-buffer origin modulo 256. Use `precision highp float` and require GLES 3.0.

### Shader sketch (GLSL ES 3.0)
```glsl
uniform vec2 uRes;  uniform float uFocal, uPitch, uH, uR, uYaw, uTime;
uniform vec2 uCamFrac;          // party pos within the ring buffer (0..256), float
uniform sampler2D uTileIdx, uAtlas, uLod;
uniform vec3 uSkyTop, uSkyHorizon, uFog;

void main() {
  vec2 p = gl_FragCoord.xy - vec2(uRes.x * 0.5, uRes.y * 0.62);   // horizon ~38% from top
  vec3 d = normalize(vec3(p.x, p.y, uFocal));
  float c = cos(uPitch), s = sin(uPitch);
  d = vec3(d.x, d.y * c - d.z * s, d.y * s + d.z * c);            // tilt down

  // camera at (0, R+H, 0) relative to planet centre
  vec3 o = vec3(0.0, uR + uH, 0.0);
  float b = dot(o, d), disc = b*b - (dot(o,o) - uR*uR);
  if (disc < 0.0) { fragColor = vec4(mix(uSkyHorizon, uSkyTop, clamp(d.y*4.0,0.,1.)),1.); gl_FragDepth = 1.0; return; }
  float t = -b - sqrt(disc);
  vec3 hit = o + t * d;                                            // on sphere surface

  // unwrap sphere -> flat map (arc length), then rotate by heading
  vec2 local = uR * vec2(atan(hit.x, hit.y), atan(hit.z, hit.y));  // (side, forward)
  mat2 rot = mat2(cos(uYaw), sin(uYaw), -sin(uYaw), cos(uYaw));
  vec2 w = uCamFrac + rot * local;                                 // ring-buffer tile coords

  float id = texture(uTileIdx, (floor(mod(w, 256.0)) + 0.5) / 256.0).r * 255.0;
  vec2 cell = vec2(mod(id, 16.0), floor(id / 16.0));
  vec3 near = texture(uAtlas, (cell + fract(w)) / 16.0).rgb;
  vec3 far  = texture(uLod, (cell + 0.5) / 16.0).rgb;
  float horizonT = sqrt(2.0 * uR * uH);
  vec3 col = mix(near, far, smoothstep(0.35, 0.6, t / horizonT));  // LOD
  col = mix(col, uFog, smoothstep(0.6, 1.0, t / horizonT));        // haze into horizon
  fragColor = vec4(col, 1.0);
  gl_FragDepth = t / (horizonT * 1.2);                              // lets sprites occlude correctly
}
```
Optional polish: quantize `col` to the game's palette (a 16×16×16 LUT) so far-distance blends stay on-palette, and add day/night by swapping the sky/fog uniforms.

**Fallback (per-scanline Mode 7):** for row `y` below the horizon `y0`, use `z = H·f / (y − y0)` and `x_world = (sx − cx)·z / f`, then add a curvature drop by remapping `y' = y − k·z²` (build it as a 320-entry row LUT on the CPU). Use it only if a device can't run the quad shader, which is unlikely.

### Sprites (party, monsters, trees, towns, damage numbers)
- **Billboards** that always face the camera, drawn into the same 180×320 FBO after the ground, with depth test on (the ground wrote `gl_FragDepth`).
- **CPU projection** mirrors the shader exactly (one Kotlin function in `render/`, unit-tested against the shader math):
  1. `local = rot(−yaw) · (worldPos − camPos)` using Long/Double, giving `(side, fwd)`.
  2. Sphere point: `hit = R · normalize(tan(side/R), 1, tan(fwd/R))`, the inverse of the `atan` unwrap.
  3. `v = hit − o`, un-pitch it, then `screen = center + f · v.xy / v.z`, with `depth = |v|`.
  4. Horizon cull: if `dot(v, hit) > 0` the base is over the horizon. Draw it anyway: the depth test plus the sky's depth of 1.0 let **tall objects (castles, towers) poke up over the horizon** naturally.
- **Scale with distance:** `scale = f · worldHeight / depth`, **quantized to about 5 steps** (1, ¾, ½, ⅜, ¼). Each step uses a **pre-downsampled, palette-requantized sprite mip** generated at load (or at gear-gen time) rather than nearest-scaling at draw time, which would make pixel art sparkle. Snap screen positions to integer FBO pixels.
- **Sort** back to front by depth (one `sortBy` per frame over a few hundred sprites at most).
- **The party** is fixed at bottom-center (about 82% down the screen) in a 4-wide marching line with a 2-frame walk cycle. The world rotates and scrolls underneath. Steering turns `yaw`.
- **Trees, rocks, and grass** within about 25 tiles are billboards from a per-chunk scatter list. Beyond that they're baked into the tile art (forest tiles already look like canopy), which caps the sprite count.

### Steering
A horizontal drag sets the target turn rate (`yawRate = k · dragDx`, clamped and critically damped). Releasing the drag eases the turn back to straight. Forward speed is constant, about 4 tiles/s, with upgrades raising it. There's also a tiny camera roll proportional to `yawRate` for the "flyover" feel.

---

## 3. Infinite procedural world

### Determinism contract
- The world is a **pure function of `(worldSeed, genVersion, tileX: Long, tileY: Long)`**. All generation runs on the **CPU in Kotlin** (never in a shader, because GPU float behavior varies across vendors). Kotlin/JVM float math is IEEE-strict, so the same seed produces the same world on every device.
- Integer hashing (SplitMix64 / xxHash-style) of `(seed, x, y, salt)` drives every random decision. Continuous fields come from **OpenSimplex2 noise** (vendor the single-file MIT FastNoiseLite Java port into `core` as Kotlin, with no new dependency).
- Save `genVersion`. Never change the generator's output for an existing version. Ship new versions only for new saves, or migrate deliberately.

### Chunks
- 32×32 tiles per chunk, keyed by `(cx, cy)`. Generate on a background coroutine. An LRU of about 64 chunks covers the 256×256 ring plus the area ahead. Generating one chunk is about 1k noise samples × 4 layers, roughly 1 ms.
- Chunk output: `tileIds: ByteArray(1024)`, `walk: BitSet`, a scatter list of decor, and POIs.

### Layers → biomes
| Layer | Recipe |
|---|---|
| `continent` | Very low-frequency fBm (about 1/2000 tiles) with domain warp. Controls land vs. ocean |
| `elevation` | `continent` + mid fBm + **ridged noise** for mountain chains |
| `moisture` | Separate low-frequency fBm, plus a bonus near water |
| `temperature` | Very low-frequency fBm (bands of climate, since an infinite world has no latitude) minus `elevation` |

Classification:
- `elevation < sea` → **Ocean**, with **Coast/Beach** in a thin band above.
- Ridged peak above the mountain line → **Mountains**. Very cold peaks get snowcaps.
- Otherwise use a Whittaker-style temperature × moisture lookup:
  - Cold → **Snow**
  - Hot and dry → **Desert**
  - Hot and wet, or low and wet → **Swamp**
  - Temperate and wet → **Forest**
  - Temperate and dry → **Grassland**
- Tile variant = `hash(x, y) % variants`. Edges use simple 4-neighbor autotile (marching squares) so coasts and forest borders look hand-placed.

### Points of interest
- **Jittered-grid placement** gives even spacing without Poisson bookkeeping:
  - **Towns**: one candidate per 8×8-chunk cell, at a hashed position snapped to the nearest land.
  - **Castles**: one per 24×24-chunk cell.
  - **Caves, chests, monster nests**: per-chunk rolls weighted by biome (caves in mountains, nests in forest and swamp).
- POI ID = `hash(seed, kind, cellX, cellY)`. It's stable forever and is what the save file references ("chest 0x9F3A… opened").
- **Zone level** = f(distance from origin), smoothed with noise, so difficulty is a property of the place. It's coordinated with the economy doc.
- **Roads (optional, M4+):** each town connects to its east and south neighbor-cell towns with a noise-wobbled line (Bresenham plus a perpendicular noise offset). Each edge is decided only by its two cells, which keeps it deterministic. **Rivers:** defer.

### Never getting stuck
The player expresses a *desired* heading. The party follows the best walkable heading near it.
1. **Mountains are slow, not walls.** Speed drops to 50% and the camera bobs. Only snow peaks are impassable, and ridged noise guarantees passes because the ridge mask is thresholded with gaps from a second noise.
2. **Water blocks until the Boat upgrade**, which turns oceans into a progression gate. Shallow coast and fords stay walkable. **Bridges** are placed wherever a road crosses water.
3. **Soft auto-steer** (every tick): cast 9 rays across ±70° around the desired heading, each 6 tiles long, against the `walk` bitset. Pick the clear ray with the smallest angular deviation and blend it into `yaw`. Running along a coastline then feels like *deliberately* following the shore.
4. **Failsafe:** if net progress is under 1 tile in 3 s, run BFS over the loaded chunks to the nearest walkable tile that's at least 20 tiles out in the desired half-plane, and auto-path there. Show a "the party finds a path…" toast. If the party is boxed in by ocean with no boat, a coastal town always offers a ferry. Every town placed on a coast spawns a dock.

---

## 4. Auto-battle on the move

### Spawning
- **Nests** are fixed POIs (deterministic, respawn on a timer, and their IDs can be marked cleared).
- **Roamers** are spawned 30–45 tiles ahead inside the view cone (so they visibly approach). They use an RNG seeded by `(seed, encounterCounter)`, with rate tuned by zone and biome. Only one active battle at a time, with at most 1–2 roamers queued.

### Flow
1. Contact radius of 3 tiles. The party **slows to about 25%** rather than stopping, so the world keeps gently scrolling. Monsters lock to a formation slot ahead of the party.
2. The battle **sim runs at a fixed 10 Hz** with ATB-style timers (`speed` → gauge fill). Each actor acts when its gauge fills: attack, skill, or spell, with a target chosen by simple job AI (White Mage heals when anyone is under 40% HP, Black Mage AoEs when there are 3+ enemies, Thief steals or crits, Knight taunts).
3. Target duration is 2–6 s. Victory gives coins, XP, and a loot roll, and the party speeds back up. A wipe makes the party "retreat" to the last town for a 10 s respawn and loses nothing permanent. It's an idle game, so failure is soft.

### Sim vs. what's shown
- **`core/sim/battle`** is a pure, deterministic function `step(state, dt) → events`. Events look like `Attack(a, b, dmg, crit)`, `Cast(a, spell, targets)`, `Heal`, `Died`, `Loot`. It has no rendering knowledge.
- **`render/battle`** consumes events through a small timeline queue, roughly:
  - lunge sprite toward the target: 120 ms
  - weapon-swing frame: 80 ms
  - hit flash and screen nudge
  - pixel-font damage number that floats up 12 px and fades over 600 ms
  - spell effect as a palette-cycled sprite burst

  The presentation may lag the sim by up to about 300 ms. If the queue backs up, animations speed up (2×, then 4×) rather than falling behind.
- The **same sim runs headless** for offline progress and balance testing: `simulate(10_000 battles)` in a JVM unit test produces economy curves for the balance doc.

---

## 5. Offline progress

- On `onStop`, persist `lastWallMs = System.currentTimeMillis()`, `lastElapsedRealtimeMs = SystemClock.elapsedRealtime()`, `bootCount = Settings.Global.BOOT_COUNT`, and `rateSnapshot`:
  - coins/s, XP/s, and kills/s
  - measured as an EMA of the last session's actual earnings, *or* computed analytically from party power vs. zone. Use whichever is lower, so nobody exploits a lucky streak.
- On resume:
  - `elapsed = clamp(now − lastWallMs, 0, offlineCap)`, where `offlineCap` starts at 8 h and upgrades to 24 h.
  - `reward = rateSnapshot × elapsed × offlineEfficiency` (starts at 50%; a rewarded ad doubles it).
  - It's a closed-form calculation, so it's instant. Don't fast-forward the sim.
  - Optionally advance the party's world position by `speed × elapsed × 0.1`, capped, so the scenery has changed.
- **Anti-clock-cheat basics** (single-player, so just keep it honest):
  - If `now < lastWallMs`, the clock went backwards: grant 0. Keep `maxSeenWallMs` monotonic and always measure from the max.
  - Same boot (`bootCount` unchanged): trust `elapsedRealtime` delta over the wall-clock delta. If the wall delta exceeds the realtime delta by more than 5 min, use the realtime one.
  - When online, compare against a trusted time (the HTTP `Date` header from any HTTPS endpoint we already hit, e.g. the ads SDK config or a tiny Firebase function). On a large mismatch, use the trusted time.
  - The cap bounds the worst case anyway. Never block play on being offline.

---

## 6. Save system

- **Local first:** one `save.json` (kotlinx.serialization) in `filesDir`. It holds `schemaVersion`, `worldSeed`, `genVersion`, the party/jobs/gear seeds, currency, upgrades, party position (Long + Float), timestamps, and **only world deltas**: a set of cleared/opened POI IDs. Trim old entries far behind the party. The world itself is never saved, because it regenerates from the seed.
- **Atomic writes:** write `save.json.tmp`, `fsync`, then rename. Keep the previous file as `save.bak` and fall back to it on parse failure. That error handling prevents data loss, so it is not optional.
- Autosave every 30 s and on `onPause`. Migrations are `when (schemaVersion)` steps in `core/save`, with a test per version.
- **Free cloud from day one:** Android Auto Backup (on by default, `fullBackupContent` includes `save.json`) restores on reinstall or a new phone with zero code.
- **Later:** Google Play Games **Saved Games** snapshots. Conflict rule: keep the save with the higher `lifetimeProgress` (total coins earned plus levels); ties go to the newer one. A Firebase or Firestore backup is the alternative if accounts are ever needed for iOS.

---

## 7. Project skeleton & milestones

### Modules
```
idle-quest/
├─ core/                 # pure Kotlin, NO libGDX / java.* imports (KMP-commonMain-ready)
│  ├─ rng/               # SplitMix64, hash(seed, x, y, salt)
│  ├─ noise/             # OpenSimplex2 (vendored FastNoiseLite port)
│  ├─ world/             # Biome, ChunkGen, Poi, Walkability, AutoSteer
│  ├─ sim/               # Party, Jobs, Battle (fixed-tick, event out), Economy, Offline
│  ├─ gear/              # seed -> pixel grid (teammate's prototype lands here)
│  └─ save/              # SaveModel, Migrations, atomic store interface
├─ render/               # libGDX: Mode7Renderer, TileRing, SpriteProjector,
│                        #   BillboardBatch, BattlePresenter, PixelFont, PaletteLut
├─ android/              # app: MainActivity (libGDX view + Compose overlay),
│                        #   shop/upgrades UI, Billing, AdMob, Play Games, splash
├─ desktop/              # lwjgl3 launcher for fast iteration (keyboard steering)
├─ tools/                # worldgen-preview: dump a seed's 4096×4096 biome map to PNG
└─ assets/               # shaders/*.glsl, tiles.png, sprites, palette, font
```
Tests live in `core` (plain JUnit): worldgen determinism golden-hash, projector-vs-shader math parity, battle sim balance, offline clamp and clock-cheat cases, save migrations.

### Milestones
1. **M1: Run & steer (about 2 weeks).** Infinite deterministic worldgen with all 7 biomes, chunk streaming into the tile ring, the curved-planet shader, the party billboard with a walk cycle, drag steering, auto-steer on water and mountains, and desktop plus Android builds.
   - *Exit:* 60 fps on a mid-range phone, under 1 s cold start to a moving world, and the same seed gives the same PNG from `tools/`.
2. **M2: Encounters & inline battles.** Roamers and nests as billboards, the 10 Hz battle sim, the event presenter (swings, spells, damage numbers), XP/coins, and soft-fail retreat.
3. **M3: Idle loop.** Coins/s, the Compose upgrade shop, save/load with atomic writes and Auto Backup, and offline earnings with clock checks.
4. **M4: Jobs, gear, POIs.** The 5 jobs with AI, procedural equipment sprites (gear seed → pixel grid → atlas + mips) shown on party sprites, towns (shop/inn), chests, caves, roads, and bridges.
5. **M5: Ship.** Rewarded ads (2× offline, revive), Play Billing (remove ads, starter pack), Play Games saved games, audio, Play internal track with ntfy CI notifications, then production.
6. **(Optional) M6: iOS spike.** Move `core` to KMP `commonMain` and evaluate the MobiVM backend vs. a Godot renderer over the shared core.
