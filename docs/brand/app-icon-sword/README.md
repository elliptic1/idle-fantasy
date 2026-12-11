# Idle Fantasy app icon concepts: splash-screen sword

Three concepts built from the vertical sword in the centre of the new-game title/splash screen
(public/title/title-sword-180x320.png). sword-master.png is that sword with its dithered glow and
background stars removed (32x114 native pixels).

- concept-A-*: sword on a deep midnight-purple to blue radial gradient, with a soft cyan magic glow.
- concept-B-*: sword with three small Purple Gems (the game's pgem icon from src/ui/icons.ts) and sparkles at its sides.
- concept-C-*: sword with a faint golden circular rune ring behind it, on a warm ember/burgundy background.

Each concept has:
- concept-X-play-512.png: 512x512 Play Store icon, opaque. Sword scaled 3x nearest-neighbour (342 px = 67% of height).
- concept-X-adaptive-foreground-432.png / concept-X-adaptive-background-432.png: adaptive icon layers, 432 px (108dp at xxxhdpi).
  Sword scaled 2x (228 px = 79% of the 288 px visible area). All content is inside the 66dp safe zone (radius 132 px).

preview-sheet.png compares the concepts with current-icon.png at 48, 96 and 192 px in circle and squircle masks
(adaptive layers composited and cropped to the visible 72dp area).
make_icons.py regenerates the concept PNGs.

(When these concepts were made the launcher icon was unchanged; concept B was later applied, and is now
replaced by B2 below.)

## Concept B2: more hilt (current launcher icon)

Todd liked the concept B sword but found it all blade with no visible handle. B2 keeps concept B's
composition and changes only the sword:
- the blade's straight middle is 22 native rows shorter (rows 44-65 of the original grid dropped);
- the dark plum grip is replaced by a longer, wider (11 px), brighter gold-brown grip with wrap bands;
- the pommel is bigger (15 px wide), gold, with the red gem. The crossguard is unchanged.
The sword is now 32x97 native pixels. The Play icon scales it 4x (was 3x), the adaptive foreground 2x.
All foreground content stays inside the adaptive safe zone (furthest pixel 122.8 px of 132).

Files:
- b2/sword_grid.py (palette + original sword grid), b2/make_sword_b2.py (writes b2/sword-b2.png),
  b2/make_icons_b2.py (make_icons.py with only the sword image and the Play scale changed).
- concept-B2-play-512.png, concept-B2-adaptive-foreground-432.png, concept-B2-adaptive-background-432.png
  (sha256 4c693aa3..., feab02ae..., 75a54ee2...; the background is byte-identical to concept B's).
- concept-B2-applied-preview.png, written by tools/launcher-icon.py.

To regenerate: python3 docs/brand/app-icon-sword/b2/make_sword_b2.py; python3 docs/brand/app-icon-sword/b2/make_icons_b2.py;
python3 tools/launcher-icon.py; python3 tools/dev-badge.py.
