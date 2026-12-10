# Hero art style: front-facing chibi

One style for every hero that looks at the camera: the title splash, the Heroes list portraits,
the Hero status (detail) screen and quest dialogue portraits. All of them are drawn by one
renderer, `src/hero-front.ts`, so they cannot drift apart. The overworld and battles keep the back
view (`src/hero-hd.ts`): the party walks away from the camera there.

Proof sheet (all 21 jobs; child row then grown-up row; last row: armour rank 2 and 5, generated
cloaks, two dyes, blink, raise / strike / cheer poses, a breath frame):
`docs/art/hero-front-proof.png`, made by `npx tsx tools/hero-front-sheet.ts`, which also writes
the splash sheet `public/title/splash-heroes.png`.

## Proportions

- Classic 16-bit chibi, about 2 heads tall. The head is a 22 x 21 px rounded shape (a slightly
  narrower jaw); the body below it is 22 px for a child, 26 px for a grown-up (class-changed)
  hero. Headgear adds height on top.
- The figure is symmetric about the centre line, standing square to the camera, feet 1 px apart
  and arms at the sides. Asymmetry comes from hair, headgear, weapons and capes.
- Grid: one sprite pixel is one pixel of the scene it sits in. The splash heroes are on the title
  scene's own 180 x 320 grid (no finer overlay grid); the Hero screen's stage is drawn at sprite
  pixel resolution and scaled by a whole number.

## Faces (the important part)

- Eyes: two solid 2 x 3 dark ovals (`#221830`), 6 px apart, set just below the middle of the
  head. No whites, no catchlights, no irises, no pupils looking sideways.
- Blink: each eye becomes a 2 x 1 line on its bottom row.
- Mouth: 2 px wide, 1 px tall, in the darkest skin tone, 3 px below the eyes. A scarf or mask can
  hide it (Ninja, Blue Mage).
- No nose, no eyebrows, no cheeks or blush. The fringe or the hat brim casts a 1 px shadow on
  the forehead; the right cheek has a soft shadow band. That is all the face gets.
- Faces are the same on every job. Hair, headgear and colour carry the character, not facial
  features.

## Hair and headgear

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
