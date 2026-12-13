
import math, os
from PIL import Image

# Concept B2: concept B with the longer-hilt sword (sword-b2.png from make_sword_b2.py),
# Play icon at 4x instead of 3x. Everything else is make_icons.py unchanged.
ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.dirname(ROOT)  # docs/brand/app-icon-sword
sword = Image.open(f'{ROOT}/sword-b2.png').convert('RGBA')
sword = sword.crop(sword.getbbox())
SW, SH = sword.size

def hexc(h):
    h = h.lstrip('#')
    return tuple(int(h[i:i+2], 16) for i in (0, 2, 4))

def lerp(a, b, t):
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))

def gradient(size, stops, center=(0.5, 0.42), squash=1.0):
    W, H = size
    img = Image.new('RGBA', size)
    px = img.load()
    st = [(p, hexc(c)) for p, c in stops]
    cx, cy = center[0] * W, center[1] * H
    maxd = max(math.hypot(x - cx, (y - cy) * squash) for x in (0, W) for y in (0, H))
    for y in range(H):
        for x in range(W):
            t = min(1.0, math.hypot(x + 0.5 - cx, (y + 0.5 - cy) * squash) / maxd)
            for i in range(len(st) - 1):
                p0, c0 = st[i]; p1, c1 = st[i + 1]
                if p0 <= t <= p1:
                    c = lerp(c0, c1, (t - p0) / (p1 - p0)); break
            px[x, y] = tuple(int(round(v)) for v in c) + (255,)
    return img

def glow(size, center, rx, ry, color, strength, power=1.8):
    W, H = size
    g = Image.new('RGBA', size, (0, 0, 0, 0))
    px = g.load()
    col = hexc(color)
    cx, cy = center
    for y in range(H):
        for x in range(W):
            d = math.hypot((x + 0.5 - cx) / rx, (y + 0.5 - cy) / ry)
            if d < 1:
                px[x, y] = col + (int(round(((1 - d) ** power) * strength * 255)),)
    return g

def nn(img, k):
    return img.resize((img.width * k, img.height * k), Image.NEAREST)

def upscale_grid(grid, f):
    out = []
    for row in grid:
        r = ''.join(ch * f for ch in row)
        out.extend([r] * f)
    return out

GEM = [
    '..kkkk..',
    '.kwpppk.',
    'kwwpppPk',
    'kppppPPk',
    '.kpppPk.',
    '..kpPk..',
    '...kk...',
]
GEM_PAL = {'k': '#10102a', 'w': '#f8f8f8', 'p': '#b080f0', 'P': '#5c3ca0'}

SPARK = [
    '...w...',
    '...c...',
    '..ccc..',
    'wccWccw',
    '..ccc..',
    '...c...',
    '...w...',
]
SPARK_S = [
    '..c..',
    '..c..',
    'ccWcc',
    '..c..',
    '..c..',
]
SPARK_XS = [
    '.c.',
    'cWc',
    '.c.',
]
COOL_SPARK = {'w': '#bff7ff', 'c': '#7fe8ff', 'W': '#ffffff'}

def stamp(canvas, grid, pal, x, y):
    px = canvas.load()
    for j, row in enumerate(grid):
        for i, ch in enumerate(row):
            if ch == '.':
                continue
            X, Y = x + i, y + j
            if 0 <= X < canvas.width and 0 <= Y < canvas.height:
                px[X, Y] = hexc(pal[ch]) + (255,)

def blend_px(px, x, y, col, a):
    old = px[x, y]
    na = a + old[3] / 255 * (1 - a)
    if na == 0:
        return
    out = tuple(int(round((col[i] * a + old[i] * (old[3] / 255) * (1 - a)) / na)) for i in range(3))
    px[x, y] = out + (int(round(na * 255)),)

def ring(canvas, cx, cy, r, color, alpha, thickness=1.0, dash=None):
    px = canvas.load()
    col = hexc(color)
    for y in range(canvas.height):
        for x in range(canvas.width):
            dx = x + 0.5 - cx
            dy = y + 0.5 - cy
            d = math.hypot(dx, dy)
            if abs(d - r) <= thickness / 2:
                if dash:
                    arc = (math.atan2(dy, dx) % (2 * math.pi)) * r
                    if (arc % (dash[0] + dash[1])) > dash[0]:
                        continue
                blend_px(px, x, y, col, alpha)

# tiny rune glyphs 3x5
RUNES = [
    ['.#.', '#.#', '.#.', '#.#', '.#.'],
    ['#.#', '.#.', '#.#', '.#.', '#.#'],
    ['###', '.#.', '.#.', '#.#', '.#.'],
    ['.#.', '###', '.#.', '.#.', '.#.'],
    ['#..', '#.#', '###', '.#.', '..#'],
    ['..#', '#.#', '###', '#.#', '#..'],
]

def stamp_rune(canvas, glyph, x, y, color, alpha):
    px = canvas.load()
    col = hexc(color)
    for j, row in enumerate(glyph):
        for i, ch in enumerate(row):
            if ch == '#':
                X, Y = x + i, y + j
                if 0 <= X < canvas.width and 0 <= Y < canvas.height:
                    blend_px(px, X, Y, col, alpha)

BG = {
    'A': [(0.0, '#3a2d86'), (0.40, '#1b1d66'), (0.75, '#0c1448'), (1.0, '#05081f')],
    'B': [(0.0, '#2a2268'), (0.5, '#15143f'), (1.0, '#05051a')],
    'C': [(0.0, '#b0562e'), (0.28, '#7a3430'), (0.6, '#431c33'), (1.0, '#1a0c22')],
}

def native_canvas(out_size, k):
    nat = math.ceil(out_size / k)
    return Image.new('RGBA', (nat, nat), (0, 0, 0, 0)), nat

def fit(img, out_size):
    if img.size == (out_size, out_size):
        return img
    tmp = Image.new('RGBA', (out_size, out_size), (0, 0, 0, 0))
    ox = (out_size - img.width) // 2
    oy = (out_size - img.height) // 2
    tmp.paste(img, (ox, oy), img)
    return tmp

def decorations(concept, nat, sx, sy):
    deco = Image.new('RGBA', (nat, nat), (0, 0, 0, 0))
    scx = sx + SW / 2
    scy = sy + SH / 2
    if concept == 'B':
        gem = upscale_grid(GEM, 2)  # 16x14
        # place left and right of blade, and one lower-left? 3 gems
        # blade sides around x = sx+8 .. sx+23
        positions = [
            (sx - 22, sy + 26),          # upper left
            (sx + SW + 6, sy + 44),      # middle right
            (sx - 20, sy + 72),          # lower left
        ]
        for gx, gy in positions:
            stamp(deco, gem, GEM_PAL, gx, gy)
        sparks = [
            (SPARK, sx + SW + 10, sy + 14),
            (SPARK_S, sx - 12, sy + 8),
            (SPARK_XS, sx + SW + 16, sy + 84),
            (SPARK_S, sx - 8, sy + 98),
            (SPARK_XS, sx + SW + 4, sy + 104),
        ]
        for g, x, y in sparks:
            stamp(deco, g, COOL_SPARK, x, y)
    if concept == 'C':
        R = 44
        ring(deco, scx, scy, R, '#ffd98a', 0.62, thickness=1.3)
        ring(deco, scx, scy, R - 5, '#ffc46a', 0.40, thickness=1.0, dash=(4, 3))
        # ticks
        px = deco.load()
        for i in range(16):
            ang = 2 * math.pi * i / 16
            for s in range(-1, 3):
                rr = R + 2 + s
                x = int(math.floor(scx + math.cos(ang) * rr))
                y = int(math.floor(scy + math.sin(ang) * rr))
                if 0 <= x < nat and 0 <= y < nat:
                    blend_px(px, x, y, hexc('#ffe6a8'), 0.7)
        # rune glyphs between rings, at diagonals and sides
        for i, glyph in enumerate(RUNES):
            ang = -math.pi / 2 + (i + 0.5) * 2 * math.pi / len(RUNES)
            rr = R - 2.5
            gx = int(round(scx + math.cos(ang) * rr)) - 1
            gy = int(round(scy + math.sin(ang) * rr)) - 2
            stamp_rune(deco, glyph, gx, gy, '#ffe9b0', 0.75)
    return deco

def compose(concept, out_size, k, layer):
    nat_img, nat = native_canvas(out_size, k)
    sx = (nat - SW) // 2
    sy = (nat - SH) // 2

    if layer in ('full', 'bg'):
        bg = gradient((out_size, out_size), BG[concept], center=(0.5, 0.38), squash=0.85)
    else:
        bg = Image.new('RGBA', (out_size, out_size), (0, 0, 0, 0))

    cx = out_size / 2
    cy = out_size / 2
    if layer in ('full', 'bg'):
        if concept == 'A':
            bg.alpha_composite(glow((out_size, out_size), (cx, cy), out_size * 0.34, out_size * 0.50, '#5ec8ff', 0.62, 1.8))
            bg.alpha_composite(glow((out_size, out_size), (cx, cy), out_size * 0.15, out_size * 0.42, '#d4fbff', 0.40, 1.4))
        elif concept == 'B':
            bg.alpha_composite(glow((out_size, out_size), (cx, cy), out_size * 0.30, out_size * 0.48, '#9a74ff', 0.42, 2.0))
        elif concept == 'C':
            bg.alpha_composite(glow((out_size, out_size), (cx, cy), out_size * 0.36, out_size * 0.42, '#ffbe62', 0.48, 1.8))

    deco = decorations(concept, nat, sx, sy)
    deco_big = fit(nn(deco, k), out_size)

    # rune lives on background for adaptive so it sits behind the sword and is part of bg
    if concept == 'C' and layer == 'bg':
        bg.alpha_composite(deco_big)
    if concept == 'C' and layer == 'full':
        bg.alpha_composite(deco_big)

    sword_big = nn(sword, k)
    px0 = (out_size - sword_big.width) // 2
    py0 = (out_size - sword_big.height) // 2

    out = bg.copy()
    if layer in ('full', 'fg'):
        if concept == 'B':
            out.alpha_composite(deco_big)
        if concept == 'A':
            pass
        out.alpha_composite(sword_big, (px0, py0))
    return out

for concept in 'B':
    play = compose(concept, 512, 4, 'full').convert('RGB')
    play.save(f'{OUT}/concept-B2-play-512.png')
    fg = compose(concept, 432, 2, 'fg')
    bg = compose(concept, 432, 2, 'bg').convert('RGB')
    fg.save(f'{OUT}/concept-B2-adaptive-foreground-432.png')
    bg.save(f'{OUT}/concept-B2-adaptive-background-432.png')
print('done', SW, SH)
