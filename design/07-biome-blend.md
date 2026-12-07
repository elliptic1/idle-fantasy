# Walking-distance biome blend (fix-gold-hud)

> **Superseded on big-world.** The 1.1 sphere world blends regions by place, not by walking distance (design §2.8: `regionBlend` / `Chart.blendAt`). `src/biome-blend.ts` was not ported when fix-gold-hud was merged into big-world. This note stays as a record of the 1.0 level world.

Todd's feedback on the t240u dev build: the fade between levels should happen "more gradually as they're walking. The landscape eventually slowly and smoothly becomes the next level."

## What players see

- When the region changes (Waystone relit or map travel), nothing switches at once.
- Over about **60 s of walking** (`BLEND_WALK_SECONDS`, tunable 45–90), the land turns into the new region:
  - **Continuous:** the sky gradient, sun to moon, stars, clouds, far-ridge colours, fog, water and path colours are interpolated with eased ends.
  - **Scattered:** ground tiles and trees/rocks pick the old or new region by a world-anchored noise threshold, compared against the blend progress.
    - The new area's grass, trees and rocks appear more and more often while the old ones thin out.
    - The road ahead leads slightly, so the horizon changes first.
    - At the very start and end of a blend the lead is zero, so nothing pops.
  - **Enemies:** the roster (looks and names) comes from the new region with the blend's probability.
- The blend pauses while the party stands still (battles, rests, chests).
- There is no screen-wide fade, flash or pop. Gameplay (stats, rewards, offline math) switches with `game.region` as before; only the presentation lags.
- **Reversal:** if the target goes back to the old region (retreat, travelling back), the blend runs backwards from where it is.
- **A third target mid-blend:** the blend rewinds if it is less than half done, or finishes if it is more, then heads for the new target. It is always continuous.
- **Not saved:** a reload starts on the current region.

## For the big-world lead

`src/biome-blend.ts` is pure (no DOM) and shaped for reuse:
- `BiomeBlend.update(target, step)` takes any step. Use distance walked divided by your blend length, or drive `k` directly from a position between two region centres.
- `localK(ahead)` gives local progress at a point ahead of the camera.
- `regionFor(noise, k)` / `useNew(noise, k)` are the scatter test. Feed them world-anchored noise per tile or prop.
- `colours()` / `blendBiome(a, b, k)` give the interpolated sky, ridge, fog, turf, path and water colours plus a night factor.

For an open world, a natural mapping is `k` = smoothstep of the distance across a border band (for example 60 s of walking wide). That gives the same look both ways with no state at all.

**Music:** fix-gold-hud plays one overworld track for every region, so there is nothing to crossfade yet. If regions get their own tracks, crossfade their gains on the same `k`.
