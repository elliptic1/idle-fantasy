# Enhanced graphics

In Settings, **Graphics** cycles through Classic, Enhanced 3D and Battery saver. The preference stays on the device. Classic is the default. Battery saver uses Classic and limits painting to roughly 30 frames per second. A failed GPU initialization, shader failure or context loss switches drawing back to Classic and allows a retry.

## Rendering

The field uses the existing ray marcher for pixel colors, the horizon, picking and occlusion. Three.js renders a matching near-field mesh for shadows, water, weather and directional light. The mesh uses the same chart elevations, globe drop, lens shift and building dimensions. Instanced solids stand in for sprites in the shadow pass. The original sprites still draw in depth order on Canvas. Battle and interior art use an orthographic lighting stage. The materials and shadow volumes approximate the art, especially during attacks, on steep steps and on unusual monsters.

The adaptive quality setting controls terrain sampling, shadow distance and resolution. The two higher tiers sample incoming light on sprite surfaces. The highest tier adds a screen-space water reflection. One dominant light casts shadows at a time. Lanterns share a source near the party, and the original light map still draws their individual glows.

## Verification

Set PLAYWRIGHT to the installed Playwright package. Run from the project root.

```sh
node tools/dimensional-check.mjs
ENHANCED=1 QUALITY=0 HOURS=8,12,18,23 node tools/light-shot.mjs
SEED=4242 SECS=30 node tools/live-perf.mjs /tmp/forest classic
ENHANCED=1 SEED=4242 SECS=30 node tools/live-perf.mjs /tmp/forest enhanced
```

The GPU check measures a knight's shadow against an empty floor at eight angles, verifies lamp falloff and simulates context loss. The forest benchmark starts in region 54 and uses the game loop, so encounters and travel can diverge. The debug settings under `?music-debug` let you change the time, weather and sun direction.

Before changing the default, compare sustained frame times and battery use on Android and iOS during a 30-minute walk. Include a forest, castle approach, dungeon, combat, a water crossing and background/resume. Check that gear, spells and taps stay aligned while zooming.
