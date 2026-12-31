"""Big-sword launcher icon (Todd 2026-12-12: "the sword is kind of small ... I want to get the idea of a big,
powerful, magical sword when I look at the icon").

One big broadsword on the diagonal, pommel lower-left, tip upper-right, so it runs corner to corner of the icon
while the crossguard, grip and pommel stay readable. The wide icy blade has a glowing rune channel (fuller).
The foreground layer holds only the sword and its dark outline (so the themed/monochrome icon is a clean
silhouette); the aura, light rays and sparks live in the background layer, which fills the 108dp canvas.

Variants (all the same sword geometry):
  A  pixel  - pixel art on a 0.5dp grid (the S1 splash sword's pixel size), splash palette, dithered glow.
  B  smooth - the same sword redrawn crisp and anti-aliased, soft bloom, rays and sparks.
  C  arcane - pixel art like A, but violet/magenta magic instead of cyan.

Usage:  python3 docs/brand/app-icon-sword/big-sword/make_big_sword.py   (from the repo root or anywhere)
Writes into this folder: variant-<v>-adaptive-{foreground,background,monochrome}-432.png, variant-<v>-play-512.png
and, for the chosen variant, concept-big-sword-*.png (read by tools/launcher-icon.py).
"""
from pathlib import Path
import math
import numpy as np
from PIL import Image, ImageFilter

HERE = Path(__file__).resolve().parent
CHOSEN = 'A'

# ---------------------------------------------------------------- geometry (sword units: L = 1, pommel end u = 0)
POMMEL_C, POMMEL_R, GEM_R = 0.056, 0.056, 0.026
GRIP_U0, GRIP_U1, GRIP_W = 0.09, 0.238, 0.039
GUARD_U, GUARD_HALF, GUARD_T, GUARD_BEND, KNOB_R = 0.255, 0.185, 0.034, 0.035, 0.037
BLADE_U0, BLADE_W0, BLADE_W1, TIP_U = 0.265, 0.097, 0.086, 0.81
FULLER_W, FULLER_U0, FULLER_U1 = 0.03, 0.32, 0.77

# Part labels
NONE, BLADE, FULLER, RUNE, GUARD, GEM, GRIP, BAND, POMMEL = range(9)

# Rune glyphs: strokes in (a, b) with a along the blade (0..1 per glyph cell), b across (-1..1 of the fuller).
RUNES = [
    [((0.1, 0), (0.9, 0)), ((0.5, -0.8), (0.9, 0)), ((0.5, 0.8), (0.9, 0))],          # arrow up
    [((0.1, -0.7), (0.9, 0.7)), ((0.1, 0.7), (0.9, -0.7))],                            # cross
    [((0.1, 0), (0.9, 0)), ((0.3, -0.8), (0.3, 0.8)), ((0.7, -0.8), (0.7, 0.8))],      # double bar
    [((0.1, -0.7), (0.5, 0.7)), ((0.5, 0.7), (0.9, -0.7)), ((0.5, -0.1), (0.5, 0.7))],  # chevron
    [((0.1, 0), (0.9, 0)), ((0.5, 0), (0.15, 0.8)), ((0.5, 0), (0.85, -0.8))],         # branch
]


def seg_dist(a, b, p0, p1):
    (a0, b0), (a1, b1) = p0, p1
    da, db = a1 - a0, b1 - b0
    t = np.clip(((a - a0) * da + (b - b0) * db) / (da * da + db * db), 0, 1)
    return np.hypot(a - (a0 + t * da), b - (b0 + t * db))


def blade_halfwidth(u):
    w = BLADE_W0 + (BLADE_W1 - BLADE_W0) * np.clip((u - BLADE_U0) / (TIP_U - BLADE_U0), 0, 1)
    tip = BLADE_W1 * np.clip((1 - u) / (1 - TIP_U), 0, 1) ** 0.75
    return np.where(u < TIP_U, w, tip)


def labels(u, v, px):
    """Part label per sample. u, v in sword units; px = one output pixel in sword units (for rune stroke width)."""
    lab = np.zeros(u.shape, np.uint8)
    shade = np.zeros(u.shape, np.float32)  # -1 (shadow) .. 1 (lit), per part
    # pommel
    d = np.hypot(u - POMMEL_C, v)
    m = d <= POMMEL_R
    lab[m] = POMMEL
    shade[m] = np.clip(((v - (u - POMMEL_C)) / 1.414 / POMMEL_R)[m] * 1.2, -1, 1)
    lab[d <= GEM_R] = GEM
    shade[d <= GEM_R] = np.clip(((v - (u - POMMEL_C)) / 1.414 / GEM_R)[d <= GEM_R], -1, 1)
    # grip (slightly barrel shaped), with diagonal wrap bands
    gw = GRIP_W * (1 + 0.12 * np.sin(np.pi * np.clip((u - GRIP_U0) / (GRIP_U1 - GRIP_U0), 0, 1)))
    m = (u >= GRIP_U0) & (u <= GRIP_U1) & (np.abs(v) <= gw)
    band = (((u - GRIP_U0) * 1.0 + v * 0.55) / 0.034) % 1.0 < 0.30
    lab[m] = GRIP
    lab[m & band] = BAND
    shade[m] = (v / gw)[m]
    # crossguard: quillons curving toward the tip, round knobs at the ends, a diamond centre with a red gem
    vn = v / GUARD_HALF
    uc = GUARD_U + GUARD_BEND * vn ** 2
    t = GUARD_T * (1 - 0.25 * np.abs(vn))
    m = (np.abs(vn) <= 1) & (np.abs(u - uc) <= t)
    for s in (-1, 1):
        m |= np.hypot(u - (GUARD_U + GUARD_BEND), v - s * GUARD_HALF) <= KNOB_R
    diamond = np.abs(v) / 0.07 + np.abs(u - GUARD_U) / 0.058 <= 1
    m |= diamond
    lab[m] = GUARD
    shade[m] = np.clip(((u - uc) / GUARD_T)[m], -1, 1)
    gem = np.abs(v) / 0.036 + np.abs(u - GUARD_U) / 0.03 <= 1
    lab[gem] = GEM
    shade[gem] = np.clip((v / 0.03)[gem], -1, 1)
    # blade
    w = blade_halfwidth(u)
    m = (u >= BLADE_U0) & (u <= 1) & (np.abs(v) <= w) & (lab == NONE)
    lab[m] = BLADE
    shade[m] = (v / np.maximum(w, 1e-6))[m]
    # fuller (rune channel), rounded ends
    fu = np.clip(u, FULLER_U0, FULLER_U1)
    f = (np.hypot(u - fu, v) <= FULLER_W) & (lab == BLADE)
    lab[f] = FULLER
    # runes along the fuller
    cell = 0.075
    n = int((FULLER_U1 - FULLER_U0 - 0.03) / cell)
    start = FULLER_U0 + 0.02
    for i in range(n):
        a = (u - (start + i * cell)) / (cell * 0.72)
        b = v / (FULLER_W * 0.78)
        inside = (a >= -0.2) & (a <= 1.2) & f
        if not inside.any():
            continue
        dmin = np.full(u.shape, 9.0, np.float32)
        for p0, p1 in RUNES[i % len(RUNES)]:
            dmin = np.minimum(dmin, seg_dist(a, b, p0, p1) * cell * 0.72)
        lab[inside & (dmin <= px * 0.62)] = RUNE
    return lab, shade, w


# ---------------------------------------------------------------- palettes (splash sword / B2 hilt colours)
OUTLINE = (20, 15, 38)
GOLD = [(126, 59, 44), (192, 109, 47), (234, 165, 60), (255, 216, 106), (255, 247, 194)]
GRIPC = [(80, 22, 52), (110, 49, 82), (156, 76, 102), (200, 32, 79), (255, 92, 120)]
GEMC = [(115, 18, 63), (200, 32, 79), (255, 92, 120), (255, 194, 198)]
PAL = {
    'cyan': dict(
        blade=[(37, 63, 156), (47, 127, 208), (79, 198, 236), (165, 244, 244), (244, 255, 251)],
        fuller=(34, 62, 158), rune=(150, 255, 248), rune_hot=(255, 255, 255),
        glow=(127, 246, 238), aura=(70, 170, 255), sky0=(8, 6, 28), sky1=(36, 18, 78), sky2=(22, 44, 124)),
    'violet': dict(
        blade=[(62, 36, 140), (112, 70, 214), (170, 130, 250), (220, 196, 255), (252, 246, 255)],
        fuller=(54, 22, 110), rune=(255, 140, 240), rune_hot=(255, 236, 252),
        glow=(236, 150, 255), aura=(190, 90, 255), sky0=(14, 6, 30), sky1=(52, 16, 80), sky2=(96, 34, 150)),
}


def ramp(cols, s):
    """Pick from a dark..light colour ramp by shade s in [0, 1]."""
    idx = np.clip(np.round(s * (len(cols) - 1)).astype(int), 0, len(cols) - 1)
    return np.array(cols, np.float32)[idx]


def colorize(lab, shade, u, w, pal):
    h, wd = lab.shape
    rgb = np.zeros((h, wd, 3), np.float32)
    B = pal['blade']
    # blade: lit upper-left half, shadow lower-right half; bright edge bevel on both sides; hotter toward the tip
    m = lab == BLADE
    s = shade[m]
    k = np.zeros_like(s)
    k[s > 0] = 3            # lit flat
    k[s <= 0] = 2           # shadow flat
    k[s > 0.74] = 4         # lit edge
    k[s < -0.74] = 3        # shadow edge bevel
    k[(s < -0.74) & (s > -0.86)] = 1  # groove line before the shadow edge
    tipglow = u[m] > 0.9
    k[tipglow & (s > 0)] = 4
    rgb[m] = np.array(B, np.float32)[k.astype(int)]
    rgb[lab == FULLER] = pal['fuller']
    rgb[lab == RUNE] = pal['rune']
    m = lab == GUARD
    rgb[m] = ramp(GOLD[1:], (shade[m] + 1) / 2)
    m = lab == POMMEL
    rgb[m] = ramp(GOLD[1:], (shade[m] + 1) / 2)
    m = lab == GRIP
    rgb[m] = ramp(GRIPC[2:], (shade[m] + 1) / 2)
    m = lab == BAND
    rgb[m] = ramp(GRIPC[:3], (shade[m] + 1) / 2)
    m = lab == GEM
    rgb[m] = ramp(GEMC, (shade[m] + 1) / 2)
    return rgb


def shift(a, dx, dy, fill):
    out = np.full_like(a, fill)
    h, w = a.shape[:2]
    out[max(dy, 0):h + min(dy, 0), max(dx, 0):w + min(dx, 0)] = a[max(-dy, 0):h + min(-dy, 0), max(-dx, 0):w + min(-dx, 0)]
    return out


def dilate(mask, r):
    out = mask.copy()
    for _ in range(r):
        o = out.copy()
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            o |= shift(out, dx, dy, False)
        out = o
    return out


def part_rims(lab, r):
    """Pixels on the edge of a hilt part next to another part: drawn in the part's darkest tone."""
    rim = np.zeros(lab.shape, bool)
    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        nb = shift(lab, dx, dy, NONE)
        hilt = np.isin(lab, (GUARD, POMMEL, GRIP))
        rim |= hilt & (nb != NONE) & ~np.isin(nb, (GUARD, POMMEL, GRIP, GEM, BAND)) | \
            (np.isin(lab, (GUARD, POMMEL)) & np.isin(nb, (GRIP, BAND))) | \
            ((lab == BLADE) & np.isin(nb, (GUARD, GEM))) | \
            (np.isin(lab, (GUARD,)) & (nb == GEM)) | \
            ((lab == FULLER) & (nb == BLADE) & (dx + dy > 0))
    if r > 1:
        rim = dilate(rim, r - 1) & (lab != NONE)
    return rim


# ---------------------------------------------------------------- scene
def sword_coords(n, length, cx, cy, angle=45):
    """Sample grid n x n (pixel centres, canvas units 0..1) -> sword (u, v). length and centre in canvas units."""
    th = math.radians(angle)
    d = np.array([math.cos(th), -math.sin(th)])    # pommel -> tip, screen coords (y down)
    nrm = np.array([-math.sin(th), -math.cos(th)])  # toward the upper-left: the lit side
    ys, xs = np.mgrid[0:n, 0:n].astype(np.float32)
    x, y = (xs + 0.5) / n - cx, (ys + 0.5) / n - cy
    u = (x * d[0] + y * d[1]) / length + 0.5
    v = (x * nrm[0] + y * nrm[1]) / length
    return u, v


def render_sword(n, length, style, pal, cx=0.5, cy=0.5):
    """RGBA sword (with outline) on an n x n canvas. style 'pixel': n is the native pixel grid; 'smooth': 4x SS."""
    ss = 1 if style == 'pixel' else 4
    N = n * ss
    u, v = sword_coords(N, length, cx, cy)
    px = 1 / (N * length)
    lab, shade, w = labels(u, v, px * (1 if style == 'pixel' else ss * 0.9))
    rgb = colorize(lab, shade, u, w, pal)
    solid = lab != NONE
    rim = part_rims(lab, 1 if style == 'pixel' else ss)
    darkest = {GUARD: GOLD[0], POMMEL: GOLD[0], GRIP: GRIPC[0], BAND: GRIPC[0], BLADE: pal['blade'][0],
               FULLER: pal['blade'][0], GEM: GEMC[0]}
    for part, col in darkest.items():
        rgb[rim & (lab == part)] = col
    outline = dilate(solid, 1 if style == 'pixel' else round(ss * 1.0)) & ~solid
    rgb[outline] = OUTLINE
    alpha = (solid | outline).astype(np.float32) * 255
    rune = (lab == RUNE)
    img = Image.fromarray(np.dstack([rgb, alpha]).clip(0, 255).astype(np.uint8), 'RGBA')
    if ss > 1:
        img = img.resize((n, n), Image.BOX)
        rune = np.array(Image.fromarray(rune.astype(np.uint8) * 255).resize((n, n), Image.BOX)) / 255.0
    else:
        rune = rune.astype(np.float32)
    return img, rune, (lab != NONE)


def bayer(n):
    m = np.array([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]], np.float32) / 16 + 1 / 32
    return np.tile(m, (n // 4 + 1, n // 4 + 1))[:n, :n]


def render_background(n, length, style, pal, seed=7, cx=0.5, cy=0.5):
    """Background: dark sky, radial magic glow centred on the blade, light rays, a soft aura hugging the sword
    silhouette and pixel sparkles. n = grid (native pixels for 'pixel')."""
    ys, xs = np.mgrid[0:n, 0:n].astype(np.float32)
    x, y = (xs + 0.5) / n - cx, (ys + 0.5) / n - cy
    u, v = sword_coords(n, length, cx, cy)
    # glow centre: middle of the blade
    gu = 0.62
    du, dv = (u - gu) * length, v * length
    r = np.hypot(x, y)
    sky0, sky1, sky2 = (np.array(c, np.float32) for c in (pal['sky0'], pal['sky1'], pal['sky2']))
    t = np.clip(r / 0.72, 0, 1)
    base = sky2[None, None] * (1 - t[..., None]) ** 1.2 + sky1[None, None] * (t[..., None] * (1 - t[..., None])) * 2.2 \
        + sky0[None, None] * t[..., None] ** 2
    glowc = np.array(pal['glow'], np.float32)
    aurac = np.array(pal['aura'], np.float32)
    # elongated aura along the blade
    ell = np.exp(-(du / 0.40) ** 2 - (dv / 0.11) ** 2)
    # round bloom at the blade's centre
    bloom = np.exp(-(np.hypot(du, dv) / 0.24) ** 2)
    # light rays from the blade centre
    ang = np.arctan2(dv, du)
    rng = np.random.default_rng(seed)
    rays = np.zeros_like(x)
    for _ in range(14):
        a0 = rng.uniform(-np.pi, np.pi)
        width = rng.uniform(0.03, 0.07)
        da = np.angle(np.exp(1j * (ang - a0)))
        rays += rng.uniform(0.5, 1.0) * np.exp(-(da / width) ** 2)
    rr = np.hypot(du, dv)
    rays *= np.exp(-(rr / 0.55) ** 2) * np.clip(rr / 0.08, 0, 1)
    col = base + aurac * (0.42 * ell + 0.22 * bloom)[..., None] + glowc * (0.20 * rays + 0.22 * ell ** 3)[..., None]
    # close glow hugging the blade (distance from the blade edge / tip, in canvas units)
    edge = np.abs(v) - blade_halfwidth(u)
    on_blade = u > BLADE_U0  # no upper limit: past the tip the halo fades out by distance (a cut-off showed as a hard edge)
    tipd = np.hypot((u - 1) * length, v * length)
    dist = np.where(on_blade & (u <= 1), np.maximum(edge, 0) * length, tipd)
    halo = np.exp(-(dist / 0.035) ** 2) * on_blade
    col += glowc * (0.75 * halo)[..., None]
    col = np.clip(col, 0, 255)
    if style == 'pixel':
        # posterise to 6 levels per channel with ordered dithering: the splash's dithered glow look
        q = 255 / 6
        col = np.floor(col / q + bayer(n)[..., None]) * q
        col = np.clip(col, 0, 255)
    img = Image.fromarray(col.astype(np.uint8), 'RGB').convert('RGBA')
    # sparkles: 4-point pixel stars and dots scattered around the blade
    sp = np.array(img)
    unit = max(1, n // 216)
    rs = np.random.default_rng(seed + 1)
    placed = 0
    while placed < 22:
        su, sv = rs.uniform(0.25, 1.05), rs.uniform(-0.36, 0.36)
        if abs(sv) < blade_halfwidth(np.array(su)) + 0.05 and su > BLADE_U0 - 0.05:
            continue
        th = math.radians(45)
        sx = cx + ((su - 0.5) * math.cos(th) - sv * math.sin(th)) * length
        sy = cy + (-(su - 0.5) * math.sin(th) - sv * math.cos(th)) * length
        X, Y = int(sx * n), int(sy * n)
        size = rs.choice([0, 1, 1, 2, 3])
        c = (255, 255, 255) if rs.random() < 0.5 else pal['glow']
        pts = [(0, 0)] + [(k * s, 0) for k in range(1, size + 1) for s in (-1, 1)] + \
            [(0, k * s) for k in range(1, size + 1) for s in (-1, 1)]
        for ox, oy in pts:
            for a in range(unit):
                for b in range(unit):
                    xx, yy = X + ox * unit + a, Y + oy * unit + b
                    if 0 <= xx < n and 0 <= yy < n:
                        f = 1.0 if (ox, oy) == (0, 0) else 0.8 if max(abs(ox), abs(oy)) == 1 else 0.55
                        sp[yy, xx, :3] = (np.array(c) * f + sp[yy, xx, :3] * (1 - f)).astype(np.uint8)
        placed += 1
    return Image.fromarray(sp, 'RGBA')


def add_rune_glow(fg, rune, pal, style):
    """Runes glow: rune pixels get the hot colour, plus a soft bloom inside the blade."""
    arr = np.array(fg).astype(np.float32)
    n = arr.shape[0]
    rmask = Image.fromarray((np.clip(rune, 0, 1) * 255).astype(np.uint8))
    blur = np.array(rmask.filter(ImageFilter.GaussianBlur(n / 432 * 6))) / 255.0
    inside = arr[..., 3] > 200
    glow = np.array(pal['rune'], np.float32)
    k = np.clip(blur * 2.2, 0, 0.85)[..., None] * inside[..., None]
    arr[..., :3] = arr[..., :3] * (1 - k) + glow * k
    hot = np.array(pal['rune_hot'], np.float32)
    rr = np.clip(rune, 0, 1)[..., None]
    arr[..., :3] = arr[..., :3] * (1 - rr) + hot * rr
    return Image.fromarray(arr.clip(0, 255).astype(np.uint8), 'RGBA')


def add_glint(sw, length, style, at_u=0.86):
    """A white four-point star glinting on the lit edge near the tip (foreground; not part of the silhouette)."""
    arr = np.array(sw).astype(np.float32)
    n = arr.shape[0]
    th = math.radians(45)
    w = float(blade_halfwidth(np.array(at_u))) * 1.02
    gx = 0.5 + ((at_u - 0.5) * math.cos(th) - w * math.sin(th)) * length
    gy = 0.5 + (-(at_u - 0.5) * math.sin(th) - w * math.cos(th)) * length
    ys, xs = np.mgrid[0:n, 0:n].astype(np.float32)
    dx, dy = (xs + 0.5) / n - gx, (ys + 0.5) / n - gy
    arm, thick = 0.095 * length, 0.005 + 0.5 / n
    plus = np.maximum(np.clip(1 - np.abs(dx) / arm, 0, 1) * (np.abs(dy) < thick * np.clip(1 - np.abs(dx) / arm, 0.3, 1) * 1.6),
                      np.clip(1 - np.abs(dy) / arm, 0, 1) * (np.abs(dx) < thick * np.clip(1 - np.abs(dy) / arm, 0.3, 1) * 1.6))
    rr = np.hypot(dx, dy)
    diag = np.clip(1 - rr / (arm * 0.45), 0, 1) * (np.abs(np.abs(dx) - np.abs(dy)) < thick * 1.2)
    core = (rr < thick * 1.8).astype(np.float32)
    a = np.clip(np.maximum.reduce([plus ** 0.6, diag ** 0.8, core]), 0, 1)
    if style == 'pixel':
        a = np.where(a > 0.66, 1.0, np.where(a > 0.25, 0.6, 0.0))
    col = np.array((255, 255, 255), np.float32)
    arr[..., :3] = arr[..., :3] * (1 - a[..., None]) + col * a[..., None]
    arr[..., 3] = np.maximum(arr[..., 3], a * 255)
    return Image.fromarray(arr.clip(0, 255).astype(np.uint8), 'RGBA')


# ---------------------------------------------------------------- variants
VARIANTS = {
    'A': dict(style='pixel', pal='cyan'),
    'B': dict(style='smooth', pal='cyan'),
    'C': dict(style='pixel', pal='violet'),
}

ADAPTIVE_LEN = 0.597   # of the 108dp canvas: 64.5dp, the sword just fits the 66dp safe circle
PLAY_LEN = 1.06        # of the 512 Play icon (no safe zone: corner to corner inside the rounded mask)


def layer_set(v, size, length, opaque):
    cfg = VARIANTS[v]
    pal = PAL[cfg['pal']]
    if cfg['style'] == 'pixel':
        grid = size // 2      # 0.5dp pixels at 432 (the S1 sword's pixel size)
        sw, rune, _ = render_sword(grid, length, 'pixel', pal)
        sw = add_rune_glow(sw, rune, pal, 'pixel')
        mono = mono_from(sw).resize((size, size), Image.NEAREST)
        sw = add_glint(sw, length, 'pixel')
        bg = render_background(grid, length, 'pixel', pal)
        sw = sw.resize((size, size), Image.NEAREST)
        bg = bg.resize((size, size), Image.NEAREST)
    else:
        sw, rune, _ = render_sword(size, length, 'smooth', pal)
        sw = add_rune_glow(sw, rune, pal, 'smooth')
        mono = mono_from(sw)
        sw = add_glint(sw, length, 'smooth')
        bg = render_background(size, length, 'smooth', pal)
    return sw, bg, mono


def mono_from(sw):
    """Themed icon: the sword's silhouette in white (outline included, so it is the same shape as the foreground)."""
    a = np.array(sw)[..., 3]
    out = np.zeros(a.shape + (4,), np.uint8)
    out[..., :3] = 255
    out[..., 3] = a
    return Image.fromarray(out, 'RGBA')


def build(v):
    fg, bg, mono = layer_set(v, 432, ADAPTIVE_LEN, False)
    a = np.array(fg)[..., 3]
    ys, xs = np.nonzero(a > 8)
    far = float(np.max(np.hypot(xs + 0.5 - 216, ys + 0.5 - 216)))
    assert far <= 132, f'variant {v}: foreground leaves the 66dp safe zone ({far:.1f}px)'
    psw, pbg, _ = layer_set(v, 512, PLAY_LEN, True)
    play = pbg.copy()
    play.alpha_composite(psw)
    play = play.convert('RGB')
    fg.save(HERE / f'variant-{v}-adaptive-foreground-432.png')
    bg.convert('RGB').save(HERE / f'variant-{v}-adaptive-background-432.png')
    mono.save(HERE / f'variant-{v}-adaptive-monochrome-432.png')
    play.save(HERE / f'variant-{v}-play-512.png')
    return far


if __name__ == '__main__':
    for v in VARIANTS:
        far = build(v)
        print(f'variant {v}: furthest foreground pixel {far:.1f}px of 132')
    for kind in ('adaptive-foreground-432', 'adaptive-background-432', 'adaptive-monochrome-432', 'play-512'):
        Image.open(HERE / f'variant-{CHOSEN}-{kind}.png').save(HERE / f'concept-big-sword-{kind}.png')
    print(f'chosen: variant {CHOSEN} -> concept-big-sword-*.png')
