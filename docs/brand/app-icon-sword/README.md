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

The app's launcher icon (android/app/src/main/res/mipmap-*) is unchanged.
