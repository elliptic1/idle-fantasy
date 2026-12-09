#!/usr/bin/env python3
"""Export the splash's centre sword as a standalone transparent PNG (t420u).

Reads public/title/title-sword-180x320.png (the splash's sword layer, which also carries a few
background stars), keeps the sword itself (the 8-connected opaque shape through the blade, glow
included) and writes:
  docs/brand/sword-master.png      16x nearest-neighbour (crisp pixels, highest resolution)
  docs/brand/sword-master-1x.png   native pixels
The splash art itself is not changed.
"""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'public/title/title-sword-180x320.png'
SCALE = 16

im = Image.open(SRC).convert('RGBA')
w, h = im.size
px = im.load()
seed = next((90, y) for y in range(60, 140) if px[90, y][3] > 0)
keep, stack = set(), [seed]
while stack:
    x, y = stack.pop()
    if (x, y) in keep or not (0 <= x < w and 0 <= y < h) or px[x, y][3] == 0:
        continue
    keep.add((x, y))
    stack += [(x + dx, y + dy) for dx in (-1, 0, 1) for dy in (-1, 0, 1) if dx or dy]
out = Image.new('RGBA', (w, h), (0, 0, 0, 0))
op = out.load()
for x, y in keep:
    op[x, y] = px[x, y]
out = out.crop(out.getbbox())
(ROOT / 'docs/brand').mkdir(parents=True, exist_ok=True)
out.save(ROOT / 'docs/brand/sword-master-1x.png')
out.resize((out.width * SCALE, out.height * SCALE), Image.NEAREST).save(ROOT / 'docs/brand/sword-master.png')
print(f'sword {out.width}x{out.height} native, {out.width * SCALE}x{out.height * SCALE} at {SCALE}x')
