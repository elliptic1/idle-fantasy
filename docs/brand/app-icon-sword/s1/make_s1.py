# Concept S1: splash-screen style icon. Usage: python3 make_s1.py <repo_root> <b2_sword_png> <out_dir>
#   e.g. python3 docs/brand/app-icon-sword/s1/make_s1.py . docs/brand/app-icon-sword/b2/sword-b2.png docs/brand/app-icon-sword
# Sources: <repo_root>/public/title/title-sky-180x320.png, public/title/title-sword-180x320.png, and the sword master
# (sword-master.png = the solid sword pixels of title-sword; identical to docs/brand sword-master). b2_sword_png = sword-b2.png.
import sys
from PIL import Image
REPO, B2PATH, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
SKY = Image.open(f'{REPO}/public/title/title-sky-180x320.png').convert('RGBA')
SWL = Image.open(f'{REPO}/public/title/title-sword-180x320.png').convert('RGBA')
B2 = Image.open(B2PATH).convert('RGBA'); B2 = B2.crop(B2.getbbox())

def sword_master():
    # solid (alpha 255) sword pixels of the title sword layer, cropped: 32x114 at (74,29)
    sm = Image.new('RGBA', (32, 114), (0, 0, 0, 0))
    for y in range(114):
        for x in range(32):
            p = SWL.getpixel((74 + x, 29 + y))
            if p[3] == 255:
                sm.putpixel((x, y), p)
    return sm

def bg_square(S):
    big = SKY.crop((0, 0, 180, 180)).resize((540, 540), Image.NEAREST)
    o = (540 - S) // 2
    return big.crop((o, o, o + S, o + S))

def glow_for(mask):
    W, H = mask.size
    px = mask.load()
    solid = set((x, y) for y in range(H) for x in range(W) if px[x, y] > 0)
    cand = set()
    for (sx, sy) in solid:
        for dy in range(-6, 7):
            for dx in range(-6, 7):
                x, y = sx + dx, sy + dy
                if 0 <= x < W and 0 <= y < H and (x, y) not in solid:
                    cand.add((x, y))
    g = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    for (x, y) in cand:
        best = 99
        for dy in range(-6, 7):
            for dx in range(-6, 7):
                if (x + dx, y + dy) in solid:
                    d = (dx * dx + dy * dy) ** .5
                    if d < best: best = d
        if best > 5.01: continue
        if not (best < 3.3 or (x % 2 == y % 2)): continue
        a = int(round(153 - (best - 1) * 12.25))
        g.putpixel((x, y), (0x7f, 0xf6, 0xee, max(0, min(255, a))))
    return g

def sparkles():
    sm = sword_master()
    solid = set((74 + x, 29 + y) for y in range(114) for x in range(32) if sm.getpixel((x, y))[3] == 255)
    sparks = Image.new('RGBA', SWL.size, (0, 0, 0, 0))
    for y in range(SWL.height):
        for x in range(SWL.width):
            p = SWL.getpixel((x, y))
            if p[3] == 255 and (x, y) not in solid:
                sparks.putpixel((x, y), p)
    # move the outer sparkles inward so all foreground content stays in the adaptive safe zone
    SHIFT = {(34, 118): (9, -6), (45, 37): (6, 8), (128, 130): (-9, -6), (107, 13): (0, 8), (138, 28): (-8, 8)}
    sp = sparks.load()
    pts = set((x, y) for y in range(sparks.height) for x in range(sparks.width) if sp[x, y][3] > 0)
    out = Image.new('RGBA', sparks.size, (0, 0, 0, 0))
    while pts:
        s = pts.pop(); comp = [s]; stack = [s]
        while stack:
            x, y = stack.pop()
            for dx in (-1, 0, 1):
                for dy in (-1, 0, 1):
                    q = (x + dx, y + dy)
                    if q in pts:
                        pts.remove(q); comp.append(q); stack.append(q)
        key = (min(p[0] for p in comp), min(p[1] for p in comp))
        dx, dy = SHIFT.get(key, (0, 0))
        for (x, y) in comp:
            out.putpixel((x + dx, y + dy), sparks.getpixel((x, y)))
    return out

GRIP_RECOLOR = {  # B2 gold grip -> splash maroon/red grip, brightened so it reads at 48 px
    (0x7e, 0x3b, 0x2c): (0x6e, 0x31, 0x52),
    (0xc0, 0x6d, 0x2f): (0x9c, 0x4c, 0x66),
    (0xea, 0xa5, 0x3c): (0xc8, 0x20, 0x4f),
    (0xff, 0xd8, 0x6a): (0xff, 0x5c, 0x78),
    (0xff, 0xf7, 0xc2): (0xff, 0xc2, 0xc6),
}

def s1_sword():
    im = B2.copy(); px = im.load()
    for y in range(72, 89):  # grip rows only; guard and pommel unchanged
        for x in range(im.width):
            p = px[x, y]
            if p[3] > 0 and p[:3] in GRIP_RECOLOR:
                px[x, y] = GRIP_RECOLOR[p[:3]] + (255,)
    return im

def compose(S, k, layer):
    bg = bg_square(S) if layer in ('full', 'bg') else Image.new('RGBA', (S, S), (0, 0, 0, 0))
    if layer == 'bg':
        return bg
    sw = s1_sword()
    sword = Image.new('RGBA', SWL.size, (0, 0, 0, 0))
    sword.alpha_composite(sw, (90 - 16, 29))
    glow = glow_for(sword.split()[3].point(lambda p: 255 if p > 0 else 0))
    top, bot = 29, 29 + sw.height
    fg = Image.new('RGBA', SWL.size, (0, 0, 0, 0))
    fg.alpha_composite(glow)
    fg.alpha_composite(sword)
    fg.alpha_composite(sparkles())
    big = fg.resize((SWL.width * k, SWL.height * k), Image.NEAREST)
    out = bg.copy()
    ox = int(round(S / 2 - 90 * k)); oy = int(round(S / 2 - (top + bot) / 2 * k))
    out.alpha_composite(big, (ox, oy))
    return out

if __name__ == '__main__':
    compose(512, 4, 'full').convert('RGB').save(f'{OUT}/concept-S1-play-512.png')
    compose(432, 2, 'fg').save(f'{OUT}/concept-S1-adaptive-foreground-432.png')
    compose(432, 2, 'bg').convert('RGB').save(f'{OUT}/concept-S1-adaptive-background-432.png')
    print('done')
