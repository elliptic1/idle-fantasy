# Hero art style: front-facing chibi

> Since 2026-12-27 the Heroes screen, the Details page and all portraits draw the world's own hero up
> close (`src/ui/heroFigure.ts`), wearing the equipped gear. Since 2026-12-28 the title splash has its own,
> finer heroes (next section). What follows after that describes `src/hero-front.ts` and its proof sheet.

## Title splash heroes

`tools/splash/heroes.ts` draws the four, `tools/splash/pixelfig.ts` shades them, and
`npx tsx tools/splash-heroes.ts` writes `public/title/splash-heroes.png`. Then remake the boot picture with
`node tools/boot-art.mjs`, or tests/splash.test.ts fails.

- Grid: 360 x 640, exactly twice as fine as the scene. About 2.6 heads tall.
- 6-tone hue-shifted ramps, light from the upper left, hard pixels (no antialiasing, no dithering), a dark
  coloured outline, and the horizon's warm light on every edge that faces right. The wind blows right.
- Faces: large eyes with iris, catchlight and lashes; brows, a hint of nose and blush, and a mouth each.
- Mira: swept ember hair, long over the shoulders, sword raised, hand on her hip, a bold grin. Knight: open helm
  with a red plume, planted spear, heater shield, a calm smile. Rogue: green hood, teal scarf, two daggers (one up,
  one reversed), a smirk. Iona: star hat, long indigo hair, crystal staff, a spark over her open palm.

One style for any job facing the camera, drawn by one renderer, `src/hero-front.ts`. The overworld and
battles keep the back view (`src/hero-hd.ts`): the party walks away from the camera there.

Proof sheet (all 21 jobs; child row then grown-up row; last row: armour rank 2 and 5, generated
cloaks, two dyes, blink, raise / strike / cheer poses, a breath frame):
`docs/art/hero-front-proof.png`, made by `npx tsx tools/hero-front-sheet.ts`.

## Proportions

- Classic 16-bit chibi, about 2 heads tall. The head is a 22 x 21 px rounded shape (a slightly
  narrower jaw); the body below it is 22 px for a child, 26 px for a grown-up (class-changed)
  hero. Headgear adds height on top.
- The figure is symmetric about the centre line, standing square to the camera, feet 1 px apart
  and arms at the sides. Asymmetry comes from hair, headgear, weapons and capes.
- Grid: one sprite pixel is one pixel of the scene it sits in.

## Faces (the important part)

- In the Heroes panel and world, use rounded dark eyes (`#221830`) just below the middle of
  the head. At portrait size each eye is 5 × 6 pixels with a white catchlight at the upper
  left and violet along the lower edge. Drop the finer details at walking size.
- A blink closes each eye to a line. Mira and Iona keep a tiny outer lash in every job.
- Use warm, round cheeks with a spot of pink under each eye and a tiny upturned smile.
  Keep the blush and smile hidden under masks.
- The title splash uses the simpler 2 × 3 solid eyes and two-pixel mouth.
- Otherwise faces are the same on every job. Hair, headgear and colour carry the character, not facial
  features.

## Hair and headgear

- Mira and Iona have long hair in every job (`Dress.girl`): down the back to the waist, a lock over
  each shoulder, falling from under any hat or helm; out of a hood only the front locks show.
- Hair is a cap over the head with a fringe and side locks; cut by job (swept, short, bob, long,
  tied). Long hair also hangs behind the shoulders.
- The Warrior's hair is swept: thick, uneven clumps all leaning one way, plus one lock off the
  left side. Never an even row of points across the top, and no band or ring round the head, so
  it cannot read as a crown.
- Headgear is drawn over the hair as simple shapes: hood with a face opening, pointed hat that
  bends over, open-faced helm with brow band and plume or dragon crest, horns, feathered cap,
  bandana with knot tails, circlet, crown, wide-brim hat, straw kasa, turban.

## Outline

- Colour outline, never black: each silhouette pixel is outlined in the darkest version of the
  colour it wraps (hair outline is deep brown, robe outline deep purple, and so on).
- Where a part overlaps a part behind it (arms over the torso, the fringe over the face, a scarf
  over the chest) the front part gets a 1 px contour in its own deepest tone. Small trims, belts,
  circlets and eyes have no contour.

## Palette and shading

- Each material uses a 4-tone, hue-shifted ramp (`pix.ts` `ramp`): shadows cooler, highlights
  warmer. Job colours come from `jobs/data.ts` (main, accent, hair, trim); armour rank, dye and
  generated cloaks from `art.ts` `heroDress`, so gear changes the look on these screens too.
- Cel shading, three tones per part: base; shadow on the right third and the bottom row; a
  highlight on the top edge of hair, metal, hats and boots. No dithering, no gradients.
- Light comes from the upper left, in front of the hero.

## Animation

- Idle: 4 breath frames (the upper body rises 1 px on frames 1 and 2; plumes, feathers, scarf
  tails and capes drift 1 px).
- Blink: a random 0.13 s blink every few seconds.
- Hero screen taps: raise / strike for attack, raise / cheer with a hop for victory. The weapon
  and shield there are the equipped items' own icons (mirrored so the blade points outward).

# Walking in town: four directions (GB-135)

Everyone who walks about a town or castle (the party heroes, their companions, every townsperson,
and the wayside folk round towns) faces the way they move: the front view walking down the screen,
the back view walking up, profiles walking left and right. One renderer draws all of it,
`src/hero-hd.ts` `buildHeroHD(..., view)` with view `'back' | 'front' | 'side'`, so the outfit
(`src/outfit.ts`, GB-134) shows from every side. Callers draw through `art.ts` `walker()`;
townspeople through `src/townsfolk.ts` `drawTownsperson()` (the role marks: crown, caps, apron, veil).

- Facing: `src/walk-facing.ts` `facingFrom(dx, dy, last)` on the screen-space movement: the
  dominant axis wins, a near-diagonal keeps the last facing if it fits, standing still keeps it.
  Town NPCs face the camera and turn to the party within 2.6 tiles or while talking; wayside folk
  turn to the party while it talks to them.
- Walk: the same 8-frame cycle as the back view in every direction; idle is the 4 breath frames,
  keeping the facing.
- Front: the face per the rules above, hair as a cap with an uneven
  fringe and side locks; helms are open-faced; the cape, long hair and plume hang behind the body.
- Back: back of the head (hair, no face), back of the clothes, cape over it.
- Side (facing right): one eye at the front of the head, ear mid-head, hair and tails trailing
  back, the cape hanging down the back and trailing while walking, the near arm and leg in front.
  Left is the right profile mirrored, except the weapon: it stays in the right hand, so walking
  left it is carried on the far side, behind the body.

Proof sheets: `npx tsx tools/walk-sheet.ts [outdir]` writes `walk-4dir-town.png` (town zoom, 2 px
per unit), `walk-4dir-chase.png` (low chase camera, 3 px per unit) and `walk-4dir-folk.png` (every
townsfolk look). Tests: `tests/town-walk.test.ts`.

## Kit while walking (GB-135b)

`art.ts` `heroKit(g, i)` reads the gear rows: the weapon icon (row 0), a shield when the armour row
is a shield, the Ranger's bow / Bard's harp instead of the weapon. `walker()` places them per facing:
front: weapon in the right hand (screen-left, blade outward), shield on the left arm in front;
right: weapon on the near arm in front, shield on the far arm behind (rim showing); left: mirrored,
shield on the near arm in front, weapon carried behind; up: weapon in the hand, shield slung across
the back below the head. Bows and harps are carried low, string outward, clear of the face.
The hometown intro (src/hometown/scene.ts) draws its heroes, townsfolk, smith and elder the same
way (`heroFacing` / `folkFacing` from the scripted paths), with the starter weapon once handed over.
Contact sheets: `CHROME=/usr/bin/google-chrome PLAYWRIGHT=<playwright dir> node tools/walk-shot.mjs [outdir]`
(real browser canvas): heroes at the town raster and the chase-camera raster, and every townsfolk look.

## Battle turns (GB-136)

- **Attack run.** The acting hero runs about 2.1x the old step toward a lone foe: melee 1.3 world units (was 0.62), ranged 0.52 (was 0.25). In group fights a melee hero runs to 0.35 short of its target, about 1.7x the old run; the foe line caps it. While running in, the hero faces away or to the side (`battle-moves.ts` `runFacing`) and runs the walk cycle. It strikes in the back view, facing the foe.
- **Run home.** The turn still ends at 0.8 of `HERO_TURN`, so turn timing, impact moment and damage are unchanged; `tests/battle-turns.test.ts` checks them against big-world numbers. After that, the hero runs home on its own clock (`RUN_BACK` 0.42 s at 1x), facing the camera or side-on. It stands side-on for `TURN_IN` 0.14 s, then returns to the back view facing the foe.
- **Victory dance.** For each hero in each fight, `makeDance(danceSeed(fight, hero), hero)` builds a seeded string of moves: look at a friend, face the camera, spin through all four facings, hop, raise the weapon, high-five the nearest friend, side-step. A dance lasts 2.3-2.76 s; a normal win shows about the first 1.15 s, a guardian win about 2.2 s. The win's length is unchanged. The dance does the hopping; world.ts no longer adds its own victory hop.
- **Drawing.** Runs and dances go through `walker()`, so they use the gear-aware, four-direction sprites with weapon, shield and bow. A raised arm stays raised in profile. Facing left with a weapon up, the hero holds it in the near hand. A bow or harp stays low.
- Contact sheet: `node tools/battle-shot.mjs` writes `~/if-screenshots/battle-turns-sheet.png`.

## Campfire rest up close (GB-137)

- **When it plays.** A live rest on the open map (`World.resting`, set by `recover()`) makes `CampScene` (`src/camp-scene.ts`) ease the camera 1.3x closer and draw the camp on the battle stage's screen space (`drawCampStage`). It does not play inside, in a fight, during a fall, afloat or aloft. Props round the camp clear and regrow the way they do for a fight (arena and lane fade).
- **The ring.** Heroes walk from their spots on the map to seats round the fire, growing from the map's hero scale to the stage's 1.5. Heroes 0 and 3 sit side-on at the fire's left and right; heroes 1 and 2 sit behind it facing the camera. The camera side stays open, so nobody sits with their back to us.
- **Seated poses** (`hero-hd.ts`): `POSE.SIT`, `WARM` (hands out to the fire), `STRETCH` (yawn) and `NOD`, all built on the kneel's lowered body. In profile, hands stay forward. Weapons are laid on the ground beside each hero; a shield leans against them.
- **Per rest, seeded:** one hero holds a stick with a marshmallow at the flame's edge, toasting white to golden to brown over 7 s (`toastColor`). The others warm their hands, nod and yawn on a seeded 1.6 s beat. Tent colours vary by rest. There is one tent per hero, up to four (`tentCount`).
- **Fire** (`camp-draw.ts`): crossed logs in a stone ring, six flame frames, a flickering glow pooled on the ground, rising sparks. Pieces are pre-rendered per raster, so a frame is a few `drawImage` calls.
- **Ending.** When the rest ends, the heroes get up and walk back as the camera eases out (0.8 s). A tap on the map skips the scene; the rest goes on. `resync()` (offline catch-up, time skip) aborts it, so rests done away never play a cutscene. Healing is untouched; `tests/campfire.test.ts` checks a rest takes the same frames with and without the scene.
- Sheets: `node tools/camp-shot.mjs` writes `~/if-screenshots/campfire-sheet.png` (scene close-ups) and `campfire-world.png` (the real World view through one rest).
