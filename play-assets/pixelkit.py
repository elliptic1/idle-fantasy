"""Idle Fantasy 16-bit pixel kit.

Everything here is drawn on small pixel grids and only ever enlarged with
nearest-neighbour scaling. The look aims at the SNES era: 4-6 tone hue-shifted
ramps per material, ordered dithering between tones, selective (coloured)
outlines on the lit side and a dark ink outline on the shadow side.
"""

from math import atan2, cos, pi, sin, sqrt
from random import Random

from PIL import Image, ImageColor, ImageDraw

NEAREST = Image.Resampling.NEAREST
INK = (20, 15, 38)
BAYER = ((0, 8, 2, 10), (12, 4, 14, 6), (3, 11, 1, 9), (15, 7, 13, 5))


def rgb(value):
    return ImageColor.getrgb(value) if isinstance(value, str) else tuple(value[:3])


def ramp(*colors):
    return [rgb(c) for c in colors]


# Hue-shifted ramps, darkest first. Shadows lean violet, lights lean warm.
RAMPS = {
    "ink": ramp("#140f26"),
    "crystal": ramp("#1b1f5e", "#253f9c", "#2f7fd0", "#4fc6ec", "#a5f4f4", "#f4fffb"),
    "gold": ramp("#3d1a2a", "#7e3b2c", "#c06d2f", "#eaa53c", "#ffd86a", "#fff7c2"),
    "steel": ramp("#1e1d3d", "#3d4775", "#6b80a8", "#a5bfd2", "#e2f0f2"),
    "bronze": ramp("#2e1626", "#64302d", "#a35a35", "#d48d4a", "#f2c17a"),
    "leather": ramp("#1f1030", "#43203f", "#6e3152", "#9c4c66", "#c4737c"),
    "ruby": ramp("#2d0828", "#73123f", "#c8204f", "#ff5c78", "#ffc2c6"),
    "emerald": ramp("#0b2335", "#11534f", "#1d9467", "#5fd88a", "#d2ffc0"),
    "amethyst": ramp("#1c0f3d", "#3f1f77", "#7040b8", "#a874ea", "#e8c8ff"),
    "skin": ramp("#5a2a3a", "#a35546", "#e08c66", "#f7c09a", "#fff0d8"),
    "skin2": ramp("#3c1c2e", "#743a3a", "#b36a4e", "#dc9c72", "#f6d1a8"),
    "white": ramp("#5a5a86", "#9aa1c4", "#d3d9ea", "#ffffff"),
    # Hero cloth
    "red": ramp("#2c0b27", "#6d1934", "#b3303e", "#e8614c", "#ffa07a"),
    "blue": ramp("#110f3a", "#1f2f7a", "#2f5fbf", "#56a0ec", "#a8dcff"),
    "green": ramp("#0d1d2c", "#163f3c", "#25724a", "#47a85a", "#93d878"),
    "purple": ramp("#1a0b33", "#3a1867", "#6430a6", "#9a5ed8", "#d4a6ff"),
    "brown": ramp("#1c0f22", "#3d1f2c", "#6a3a35", "#9a5e47", "#c8906a"),
    "hair_red": ramp("#2a0d24", "#5e1d2e", "#9a3a32", "#d0663e", "#f59d5e"),
    "hair_gold": ramp("#3a1d24", "#7a4630", "#c48a44", "#f0c868", "#fff0a8"),
    "hair_dark": ramp("#120c22", "#26193a", "#40284f", "#62406a", "#8e6488"),
    "hair_lilac": ramp("#2a1840", "#5a3478", "#9668b0", "#d0a4dc", "#fbe2f4"),
    "teal": ramp("#082036", "#0e4a5c", "#17807e", "#38b8a2", "#9cf0d0"),
    "cream": ramp("#5c3a46", "#a06a5a", "#d6a77c", "#f4d9a6", "#fff6d6"),
}


def lerp(a, b, t):
    return tuple(round(x + (y - x) * t) for x, y in zip(a, b))


def dither_pick(colors, value, x, y):
    """Pick from an ordered list of colours for value in [0,1] using a 4x4 Bayer matrix."""
    value = max(0.0, min(1.0, value)) * (len(colors) - 1)
    low = int(value)
    if low >= len(colors) - 1:
        return colors[-1]
    frac = value - low
    return colors[low + 1] if BAYER[y % 4][x % 4] < frac * 16 else colors[low]


def gradient(stops, steps):
    """Expand (pos, colour) stops to a list of steps colours."""
    stops = [(p, rgb(c)) for p, c in stops]
    out = []
    for i in range(steps):
        t = i / max(1, steps - 1)
        for (p0, c0), (p1, c1) in zip(stops, stops[1:]):
            if t <= p1:
                out.append(lerp(c0, c1, (t - p0) / max(1e-9, p1 - p0)))
                break
    return out


class Grid:
    """A material grid: each cell holds a material name (or None) and optional tone override."""

    def __init__(self, w, h):
        self.w, self.h = w, h
        self.mat = [[None] * w for _ in range(h)]
        self.tone = [[None] * w for _ in range(h)]

    def inside(self, x, y):
        return 0 <= x < self.w and 0 <= y < self.h

    def get(self, x, y):
        return self.mat[y][x] if self.inside(x, y) else None

    def set(self, x, y, m, tone=None):
        if self.inside(x, y):
            self.mat[y][x] = m
            self.tone[y][x] = tone

    def fill(self, test, m, tone_fn=None):
        for y in range(self.h):
            for x in range(self.w):
                if test(x, y):
                    self.set(x, y, m, tone_fn(x, y) if tone_fn else None)

    def stamp(self, rows, key, ox=0, oy=0, flip=False):
        for y, row in enumerate(rows):
            if flip:
                row = row[::-1]
            for x, ch in enumerate(row):
                if ch in key and key[ch] is not None:
                    m = key[ch]
                    if isinstance(m, tuple):
                        self.set(ox + x, oy + y, m[0], m[1])
                    else:
                        self.set(ox + x, oy + y, m)

    def render(self, light=(-1, -1), outline=True, selout=True, ink=INK, rim=None):
        """Auto-shade every material region and add a selective outline.

        Tone is chosen from the distance to the region edge towards the light
        (highlight) and away from the light (shadow), which gives the bevelled,
        rounded look of 16-bit sprites without hand-placing every tone.
        """
        lx, ly = light
        img = Image.new("RGBA", (self.w, self.h))
        px = img.load()

        def run(x, y, dx, dy, m, cap=3):
            for d in range(1, cap + 1):
                if self.get(x + dx * d, y + dy * d) != m:
                    return d
            return cap + 1

        for y in range(self.h):
            for x in range(self.w):
                m = self.mat[y][x]
                if m is None:
                    continue
                r = RAMPS[m]
                n = len(r)
                t = self.tone[y][x]
                if t is None:
                    toward = run(x, y, lx, ly, m)
                    away = run(x, y, -lx, -ly, m)
                    mid = (n - 1) // 2
                    t = mid
                    if toward == 1:
                        t = n - 1 if away > 2 else n - 2
                    elif toward == 2:
                        t = mid + 1
                    if away == 1 and toward > 1:
                        t = max(0, mid - 1)
                    elif away == 2 and toward > 3:
                        t = mid
                    # A touch of ordered dither in thick interiors.
                    if toward > 3 and away > 3 and BAYER[y % 4][x % 4] < 4:
                        t = max(0, t - 1)
                    t = max(1, t) if n > 3 else t
                elif t < 0:
                    t = n + t
                px[x, y] = (*r[max(0, min(n - 1, t))], 255)

        if outline:
            out = img.copy()
            opx = out.load()
            for y in range(self.h):
                for x in range(self.w):
                    if px[x, y][3]:
                        continue
                    neighbours = [(x + dx, y + dy) for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))]
                    hits = [(nx, ny) for nx, ny in neighbours if self.get(nx, ny) is not None]
                    if not hits:
                        continue
                    colour = ink
                    if selout:
                        # Outline pixels on the lit side take the material's darkest tone.
                        lit = [self.get(nx, ny) for nx, ny in hits
                               if (nx - x) * lx + (ny - y) * ly < 0]
                        if lit and rim is None:
                            colour = RAMPS[lit[0]][1]
                        elif lit and rim:
                            colour = rgb(rim)
                    opx[x, y] = (*colour, 255)
            img = out
        return img


def scale(img, k):
    return img.resize((img.width * k, img.height * k), NEAREST)


def sparkle(draw, x, y, r, edge, core=(255, 255, 255), mid=None):
    """Four-point twinkle with a soft middle ring."""
    edge, core = rgb(edge), rgb(core)
    mid = rgb(mid) if mid else lerp(edge, core, 0.5)
    for i in range(1, r + 1):
        c = edge if i == r else mid
        for dx, dy in ((i, 0), (-i, 0), (0, i), (0, -i)):
            draw.point((x + dx, y + dy), c)
    if r >= 3:
        for dx, dy in ((1, 1), (-1, 1), (1, -1), (-1, -1)):
            draw.point((x + dx, y + dy), mid)
    draw.point((x, y), core)


# --------------------------------------------------------------------------
# Sky
# --------------------------------------------------------------------------

NIGHT_DAWN = [
    (0.00, "#0b0a24"), (0.18, "#17164a"), (0.36, "#2c2368"), (0.52, "#4a2f7c"),
    (0.66, "#773d84"), (0.78, "#b2507f"), (0.88, "#e47a76"), (0.95, "#ffb07a"),
    (1.00, "#ffd99a"),
]


def sky(w, h, dawn_y, glow_x=None, seed=7, stars=1.0, nebula=True):
    """Night-to-dawn sky: 32-step dithered gradient, nebula wisps and varied stars."""
    img = Image.new("RGBA", (w, h))
    px = img.load()
    cols = gradient(NIGHT_DAWN, 40)
    glow_x = w / 2 if glow_x is None else glow_x
    rng = Random(seed)
    phase = rng.random() * 6
    for y in range(h):
        for x in range(w):
            fall = abs(x - glow_x) / max(w, 1)
            t = y / dawn_y - fall * fall * 0.55
            if nebula:
                n = (sin(x * 0.11 + y * 0.05 + phase) + sin(x * 0.043 - y * 0.12 + 2 * phase)
                     + 0.6 * sin((x + y) * 0.21)) / 2.6
                band = max(0.0, 1 - abs(y - (0.42 * dawn_y + 0.18 * x * dawn_y / max(w, 1))) / (0.22 * dawn_y))
                t += 0.035 * n * band
            px[x, y] = (*dither_pick(cols, t, x, y), 255)
    d = ImageDraw.Draw(img)
    count = int(w * h / 95 * stars)
    for _ in range(count):
        x, y = rng.randrange(w), rng.randrange(max(1, int(dawn_y * 0.8)))
        roll = rng.random()
        fade = 1 - y / (dawn_y * 0.8)
        if roll < 0.70:
            c = lerp(px[x, y][:3], (210, 205, 255), 0.35 + 0.4 * fade)
            d.point((x, y), c)
        elif roll < 0.93:
            c = lerp(px[x, y][:3], (255, 245, 230), 0.55 + 0.4 * fade)
            d.point((x, y), c)
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                d.point((x + dx, y + dy), lerp(px[x, y][:3], c, 0.45))
        elif fade > 0.25:
            sparkle(d, x, y, 2, lerp(px[x, y][:3], (190, 200, 255), 0.6), (255, 255, 255))
    return img


def clouds(img, x, y, w, ramp_name="dusk", seed=1):
    """Layered 16-bit cloud bank: rounded puffs, lit tops, dark undersides."""
    tones = {"dusk": ramp("#3a2560", "#5d3577", "#8e4a85", "#c46b8c", "#f19a8e", "#ffd1a4"),
             "night": ramp("#1a1844", "#29245a", "#3e3270", "#5a4486", "#7c5c9c", "#a07cb4")}[ramp_name]
    rng = Random(seed)
    g = Image.new("L", img.size)
    gd = ImageDraw.Draw(g)
    puffs = []
    cx = x
    while cx < x + w:
        r = rng.randint(3, 7)
        puffs.append((cx, y - rng.randint(0, 3), r))
        cx += r + rng.randint(1, 4)
    for px_, py_, r in puffs:
        gd.ellipse((px_ - r, py_ - r, px_ + r, py_ + r), fill=255)
    gd.rectangle((x - 2, y, x + w + 2, y + 3), fill=255)
    gp = g.load()
    ip = img.load()
    for yy in range(max(0, y - 12), min(img.height, y + 5)):
        for xx in range(max(0, x - 10), min(img.width, x + w + 10)):
            if not gp[xx, yy]:
                continue
            above = sum(1 for k in range(1, 4) if yy - k < 0 or not gp[xx, yy - k])
            below = sum(1 for k in range(1, 3) if yy + k >= img.height or not gp[xx, yy + k])
            if yy >= y + 3:
                t = 0
            elif above >= 1:
                t = 5 if above >= 2 else 4
            elif below:
                t = 1
            else:
                t = 2 + (BAYER[yy % 4][xx % 4] < 6)
            ip[xx, yy] = (*tones[t], 255)


# --------------------------------------------------------------------------
# Planet
# --------------------------------------------------------------------------

def _noise(x, y, z, seed):
    v = 0.0
    amp = 1.0
    f = 1.0
    for i in range(4):
        s = seed * 1.7 + i * 3.1
        v += amp * (sin(x * f * 2.1 + s) * cos(y * f * 2.7 - s * 0.7)
                    + sin(z * f * 2.3 + s * 1.3) * cos(x * f * 1.9 + y * f * 1.1)
                    + sin((x + z) * f * 1.6 - y * f * 0.8 + s * 2.0) * 0.6) / 2.6
        amp *= 0.52
        f *= 2.03
    return v


BIOMES = {
    "deep": ramp("#141a4e", "#18286a", "#1f3f86", "#2a5ea0", "#3a86b8"),
    "sea": ramp("#18286a", "#1f4a92", "#2b72b0", "#3f9fc8", "#6fd0dc"),
    "shore": ramp("#2a5a7a", "#3f8a96", "#62b8b0", "#9adcc4", "#d4f6dc"),
    "sand": ramp("#5a3240", "#97594a", "#cd8f5c", "#efc27a", "#fff0b0"),
    "grass": ramp("#14303e", "#1d5a4a", "#2f8a52", "#5cb85a", "#a6e070"),
    "forest": ramp("#0c1c30", "#123c3e", "#1c6044", "#2f8a4c", "#62b860"),
    "rock": ramp("#241c3a", "#463860", "#6c5a80", "#9a88a4", "#cfc0cc"),
    "snow": ramp("#4a4c86", "#7d86b8", "#b4c4e0", "#e4f0f8", "#ffffff"),
    "ember": ramp("#2c1838", "#5c3440", "#96603e", "#cc9448", "#f2cc72"),
}


def planet(img, cx, cy, r, ry=None, seed=3, spin=0.0, light=(-0.55, -0.75, 0.55),
           atmosphere=True, path=True, trees=True, clouds_on=True, poles=None):
    """Render a lit sphere with seeded biomes, dithered shading and a glowing rim.

    Returns horizon(x) -> y for the top silhouette so characters can stand on it.
    """
    ry = ry or r
    if poles is None:  # only a fully visible globe gets ice caps
        poles = cy + ry <= img.size[1] + 2
    lx, ly, lz = light
    ln = sqrt(lx * lx + ly * ly + lz * lz)
    lx, ly, lz = lx / ln, ly / ln, lz / ln
    px = img.load()
    W, H = img.size
    rng = Random(seed)

    def horizon(x):
        u = (x - cx) / r
        return cy - ry * sqrt(max(0.0, 1 - u * u))

    atmo = ramp("#fff1b8", "#ffc98a", "#f39184", "#c35d8c", "#7c3f88", "#4a2a72")
    for y in range(max(0, int(cy - ry - 8)), min(H, int(cy + ry + 8))):
        for x in range(max(0, int(cx - r - 8)), min(W, int(cx + r + 8))):
            u, v = (x + 0.5 - cx) / r, (y + 0.5 - cy) / ry
            dd = u * u + v * v
            if dd > 1:
                if not atmosphere:
                    continue
                dist = (sqrt(dd) - 1) * r
                if dist < 7.5:
                    # Thin bright limb that fades out, strongest on the top (dawn side).
                    k = dist / 7.5 + max(0.0, v) * 0.9
                    if k < 1:
                        idx = k * (len(atmo) - 1)
                        lo = int(idx)
                        hi = min(len(atmo) - 1, lo + 1)
                        c = atmo[hi] if BAYER[y % 4][x % 4] < (idx - lo) * 16 else atmo[lo]
                        if lo >= 4 and BAYER[y % 4][x % 4] > 8:
                            continue
                        base = px[x, y][:3]
                        px[x, y] = (*lerp(base, c, 0.85 if lo < 3 else 0.55), 255)
                continue
            nz = sqrt(1 - dd)
            # Spin the sampling sphere so the surface can scroll.
            sx = u * cos(spin) + nz * sin(spin)
            sz = -u * sin(spin) + nz * cos(spin)
            sy = v
            h = _noise(sx * 1.4, sy * 1.4, sz * 1.4, seed)
            moist = _noise(sx * 2.2 + 9, sy * 2.2, sz * 2.2 - 4, seed + 5)
            lat = abs(sy)
            lam = max(0.0, -(u * lx + v * ly) + nz * lz)
            rimlight = max(0.0, -v) ** 6 * 0.5
            shade = min(1.0, 0.18 + 0.82 * lam + rimlight)
            if h < -0.18:
                biome = "deep"
            elif h < 0.02:
                biome = "sea"
            elif h < 0.06:
                biome = "shore"
            elif h < 0.11:
                biome = "sand"
            elif poles and lat > 0.82 and h > 0.0:
                biome = "snow"
            elif h > 0.62:
                biome = "snow" if h > 0.78 else "rock"
            elif moist < -0.35:
                biome = "sand"
            elif moist < -0.12 and h > 0.3:
                biome = "ember"
            elif moist > 0.15:
                biome = "forest"
            else:
                biome = "grass"
            c = dither_pick(BIOMES[biome], shade, x, y)
            # Ocean glint.
            if biome in ("sea", "deep"):
                spec = max(0.0, -(u * lx + v * ly) + nz * lz)
                if spec > 0.93 and (x + y) % 3 == 0:
                    c = (220, 250, 255)
            px[x, y] = (*c, 255)

    # Trees and peaks as little sprites, denser near the top where the party runs.
    if trees:
        d = ImageDraw.Draw(img)
        for _ in range(int(r * ry / 9)):
            x = rng.randrange(max(0, int(cx - r)), min(W, int(cx + r)))
            y = rng.randrange(max(0, int(cy - ry)), min(H, int(cy + ry)))
            u, v = (x - cx) / r, (y - cy) / ry
            if u * u + v * v > 0.8 or y - horizon(x) < 6:
                continue
            c = px[x, y][:3]
            if c in BIOMES["forest"] or c in BIOMES["grass"]:
                size = 2 if (y - horizon(x)) > ry * 0.35 else 1
                _tree(d, x, y, size, c in BIOMES["forest"])
            elif c in BIOMES["rock"]:
                _peak(d, x, y)

    if path:
        d = ImageDraw.Draw(img)
        for x in range(int(cx - r * 0.86), int(cx + r * 0.86) + 1):
            if not 0 <= x < W:
                continue
            y = round(horizon(x) + 3 + (r / 60) * 2)
            if 0 <= y < H - 1:
                d.point((x, y), (240, 206, 140))
                d.point((x, y + 1), (166, 116, 92))
    if clouds_on:
        crng = Random(seed + 99)
        for _ in range(max(2, int(r / 14))):
            ccx = crng.uniform(cx - r * 0.7, cx + r * 0.7)
            ccy = crng.uniform(cy - ry * 0.75, cy - ry * 0.25)
            length = crng.randint(int(r * 0.12) + 4, int(r * 0.28) + 6)
            for k in range(length):
                xx = int(ccx + k)
                yy = int(ccy + 1.6 * sin(k / 3.0))
                for t in range(2):
                    X, Y = xx, yy + t
                    if 0 <= X < W and 0 <= Y < H and (X - cx) ** 2 / r ** 2 + (Y - cy) ** 2 / ry ** 2 < 0.92 \
                            and Y - horizon(X) > 4:
                        base = px[X, Y][:3]
                        px[X, Y] = (*lerp(base, (255, 248, 240), 0.8 if t == 0 else 0.45), 255)
                        if Y + 3 < H:
                            sb = px[X, Y + 3][:3]
                            px[X, Y + 3] = (*lerp(sb, (12, 16, 50), 0.35), 255)
    return horizon


def _tree(d, x, y, s, dark):
    trunk = (70, 40, 54)
    c0, c1, c2 = ((18, 52, 58), (32, 100, 70), (98, 176, 98)) if dark else \
                 ((24, 74, 62), (48, 132, 80), (140, 210, 110))
    if s == 1:
        d.point((x, y), trunk)
        d.point((x, y - 1), c1)
        d.point((x - 1, y - 1), c0)
        d.point((x, y - 2), c2)
        return
    d.line((x, y - 1, x, y + 1), trunk)
    d.polygon([(x, y - 6), (x + 3, y - 1), (x - 3, y - 1)], fill=c0)
    d.polygon([(x, y - 6), (x + 1, y - 2), (x - 2, y - 2)], fill=c1)
    d.point((x - 1, y - 4), c2)
    d.point((x, y - 5), c2)


def _peak(d, x, y):
    d.polygon([(x, y - 4), (x + 3, y), (x - 3, y)], fill=(70, 56, 96))
    d.polygon([(x, y - 4), (x - 1, y), (x - 3, y)], fill=(150, 136, 164))
    d.point((x, y - 4), (240, 240, 255))
    d.point((x - 1, y - 3), (240, 240, 255))


# --------------------------------------------------------------------------
# Sword
# --------------------------------------------------------------------------

def sword_grid(size, hilt, angle=pi / 4, length=60, blade_w=6.5, guard_w=14, grip=15,
               blade="crystal", guard="gold", runes=True):
    """Carve a high-tier forged sword on a material grid with per-pixel bevel shading."""
    w, h = size
    g = Grid(w, h)
    hx, hy = hilt
    ca, sa = cos(angle), sin(angle)

    def sv(x, y):
        dx, dy = x + 0.5 - hx, y + 0.5 - hy
        return dx * ca - dy * sa, dx * sa + dy * ca

    nb = len(RAMPS[blade])
    for y in range(h):
        for x in range(w):
            s, v = sv(x, y)
            # Blade: flared leaf shape with a long point.
            if 2 <= s <= length:
                t = (s - 2) / (length - 2)
                half = blade_w * (1.0 - 0.18 * t + 0.25 * sin(t * pi * 0.9)) * (1 - t ** 4)
                if t > 0.82:
                    half = min(half, blade_w * 1.1 * (1 - t) / 0.18)
                if abs(v) <= half:
                    q = v / max(half, 0.6)
                    if q < -0.72:
                        tone = nb - 2            # lit edge bevel
                    elif q < -0.12:
                        tone = nb - 3 if (q > -0.45) else nb - 2
                    elif q < 0.12:
                        tone = nb - 1            # bright ridge
                    elif q < 0.62:
                        tone = 2
                    else:
                        tone = 1
                    # Fuller groove on the dark side, glowing runes along it.
                    if 0.22 < q < 0.42 and 8 < s < length * 0.7:
                        tone = 1
                        if runes and int(s) % 6 in (0, 1):
                            g.set(x, y, "amethyst", 4)
                            continue
                    # A cold gradient toward the tip.
                    if t > 0.7 and tone < nb - 1:
                        tone = min(nb - 1, tone + 1)
                    g.set(x, y, blade, tone)
                    continue
            # Swept guard curving toward the tip.
            av = abs(v)
            if av <= guard_w + 1:
                curve = 0.018 * av * av
                thick = 2.6 - av / (guard_w * 2.2)
                if abs(s - curve) <= thick:
                    g.set(x, y, guard)
                    continue
                # Rounded knob ends.
                ex = guard_w
                if (av - ex) ** 2 + (s - 0.018 * ex * ex) ** 2 <= 2.6 ** 2:
                    g.set(x, y, guard)
                    continue
            # Langet tongue running up the blade base.
            if 0 <= s <= 7 and av <= 3.4 - s * 0.35:
                g.set(x, y, guard)
                continue
            # Wrapped grip.
            if -grip <= s < -1.5 and av <= 2.2:
                wrap = int(s * 0.9 + v * 0.9) % 3
                g.set(x, y, "leather", 3 if wrap == 0 else (2 if av < 1.2 else 1))
                continue
            # Pommel.
            ps = -grip - 3.2
            if (s - ps) ** 2 + v * v <= 3.6 ** 2:
                g.set(x, y, guard)
                continue
    # Gem at the cross and in the pommel (drawn last so they sit on top).
    for y in range(h):
        for x in range(w):
            s, v = sv(x, y)
            d2 = (s - 0.4) ** 2 + v * v
            if d2 <= 2.6 ** 2:
                q = (s + v) / 2.6
                tone = 4 if d2 < 0.9 and q < 0 else (3 if q < 0.2 else (2 if q < 0.9 else 1))
                g.set(x, y, "ruby", tone)
            ps = -grip - 3.2
            d3 = (s - ps) ** 2 + v * v
            if d3 <= 1.6 ** 2:
                g.set(x, y, "ruby", 4 if (s - ps + v) < -0.5 else 2)
    return g


def glow(img, colour, radius=4, strength=0.55):
    """Dithered halo around every opaque pixel of img (returned as a new layer underneath)."""
    w, h = img.size
    a = img.getchannel("A").load()
    out = Image.new("RGBA", (w, h))
    op = out.load()
    colour = rgb(colour)
    pts = [(x, y) for y in range(h) for x in range(w) if a[x, y]]
    dist = [[99] * w for _ in range(h)]
    for x, y in pts:
        dist[y][x] = 0
    # Chamfer distance transform (two passes).
    for y in range(h):
        for x in range(w):
            d = dist[y][x]
            if x: d = min(d, dist[y][x - 1] + 1)
            if y: d = min(d, dist[y - 1][x] + 1)
            if x and y: d = min(d, dist[y - 1][x - 1] + 1.4)
            if y and x < w - 1: d = min(d, dist[y - 1][x + 1] + 1.4)
            dist[y][x] = d
    for y in range(h - 1, -1, -1):
        for x in range(w - 1, -1, -1):
            d = dist[y][x]
            if x < w - 1: d = min(d, dist[y][x + 1] + 1)
            if y < h - 1: d = min(d, dist[y + 1][x] + 1)
            if x < w - 1 and y < h - 1: d = min(d, dist[y + 1][x + 1] + 1.4)
            if y < h - 1 and x: d = min(d, dist[y + 1][x - 1] + 1.4)
            dist[y][x] = d
    for y in range(h):
        for x in range(w):
            d = dist[y][x]
            if 0 < d <= radius:
                k = 1 - (d - 1) / radius
                if BAYER[y % 4][x % 4] < k * 16:
                    op[x, y] = (*colour, int(255 * strength * (0.6 + 0.4 * k)))
    return out


# --------------------------------------------------------------------------
# Heroes (material maps; tones come from Grid.render auto-shading)
# --------------------------------------------------------------------------

HERO_KEYS = {
    "warrior": {"H": "hair_red", "K": "skin", "T": "red", "C": "red", "G": "gold", "P": "brown",
                "B": "brown", "M": "steel", "E": ("ink", 0), "W": ("white", -1), "A": "bronze"},
    "knight": {"H": "steel", "K": "skin", "T": "blue", "C": "blue", "G": "gold", "P": "steel",
               "B": "steel", "M": "steel", "E": ("ink", 0), "W": ("white", -1), "A": "steel",
               "R": "red"},
    "rogue": {"H": "green", "K": "skin2", "T": "green", "C": "teal", "G": "gold", "P": "brown",
              "B": "brown", "M": "steel", "E": ("ink", 0), "W": ("white", -1), "A": "leather",
              "D": "hair_dark"},
    "arcanist": {"H": "purple", "K": "skin", "T": "purple", "C": "purple", "G": "gold", "P": "purple",
                 "B": "brown", "M": "brown", "E": ("ink", 0), "W": ("white", -1), "A": "cream",
                 "L": "hair_lilac", "X": ("crystal", 4), "Y": ("crystal", 5)},
}

# 20 x 22 running poses facing right; two frames each. Drawn as material letters.
HEROES = {
    "warrior": [[
        "....................",
        "........HHH.........",
        "......HHHHHHH.......",
        ".....HHHHHHHHH......",
        "....HHHHHHHHHHH.....",
        "....HHHHHKKKKHH.....",
        "...HHHHHKKKKEKK.....",
        "....HHHKKKKKKKK.....",
        "....HHHHKKKKKK......",
        ".....HH.KKKKK.......",
        "...CC.TTTTTTKK......",
        "..CCCTTTTTTKKKMM....",
        ".CCCCTTGTTTT.MMM....",
        ".CCCTTTTTTTT.MM.....",
        "..CCTTTTTTTT........",
        "...CGGGGGGGG........",
        "....PPPPPPPP........",
        "...PPPP..PPPP.......",
        "..BBBB....PPPP......",
        ".BBBB......BBBB.....",
        ".BBB.......BBBBB....",
        "....................",
    ], [
        "....................",
        "....................",
        "........HHH.........",
        "......HHHHHHH.......",
        ".....HHHHHHHHH......",
        "....HHHHHHHHHHH.....",
        "....HHHHHKKKKHH.....",
        "...HHHHHKKKKEKK.....",
        "....HHHKKKKKKKK.....",
        "....HHHHKKKKKK......",
        "..CC.HH.KKKKK.......",
        ".CCC.TTTTTTKK.......",
        "CCCCTTTTTTTKKKMM....",
        ".CCCTTGTTTTT.MMM....",
        "..CCTTTTTTTT.MM.....",
        "...CGGGGGGGG........",
        "....PPPPPPPP........",
        ".....PPPPPP.........",
        ".....PPBBPP.........",
        "....BBBB.BBB........",
        "....BBB..BBBB.......",
        "....................",
    ]],
    "knight": [[
        "....................",
        "........RR..........",
        ".......RRR..........",
        "......HHHHHH........",
        ".....HHHHHHHH.......",
        "....HHHHHHHHHH......",
        "....HHHHHHKKKH......",
        "....HHHHHKKEKH......",
        "....HHHHHKKKKH......",
        "....HHHHHHHHHH......",
        "..C..HHHHHHHH.......",
        ".CC.AAAAAAAAA.......",
        "CCCAAAATTTAAAKK.....",
        "CCAAAAATTTAAKKK.....",
        "CCAAAAAGGGAA........",
        ".CCAAAAAAAAA........",
        "...PPPPPPPPP........",
        "...PPPP..PPPP.......",
        "..BBBB....PPPP......",
        ".BBBB......BBBB.....",
        ".BBB.......BBBBB....",
        "....................",
    ], [
        "....................",
        "....................",
        "........RR..........",
        ".......RRR..........",
        "......HHHHHH........",
        ".....HHHHHHHH.......",
        "....HHHHHHHHHH......",
        "....HHHHHHKKKH......",
        "....HHHHHKKEKH......",
        "....HHHHHKKKKH......",
        "..C.HHHHHHHHHH......",
        ".CC..HHHHHHHH.......",
        "CCCAAAAAAAAAAKK.....",
        "CCAAAAATTTAAKKK.....",
        "CCAAAAAGGGAA........",
        ".CCAAAAAAAAA........",
        "...PPPPPPPPP........",
        ".....PPPPPP.........",
        ".....PPBBPP.........",
        "....BBBB.BBB........",
        "....BBB..BBBB.......",
        "....................",
    ]],
    "rogue": [[
        "....................",
        "......HHH...........",
        ".....HHHHHH.........",
        "....HHHHHHHH........",
        "...HHHHHHHHHH.......",
        "...HHHHHDDDDHH......",
        "..HHHHHDKKKKKH......",
        "..HHHHHKKKKEKK......",
        "...HHHHKKKKKKK......",
        "...HHHHHCCCCC.......",
        "..CCHHHHCCCCC.......",
        ".CCCC.TTTTTTKKM.....",
        "CCCC.TTTTTTTKKMM....",
        ".CC..TTTTTTT..M.....",
        "....ATTTTTTT........",
        "....AGGGGGGG........",
        "....PPPPPPPP........",
        "...PPPP..PPPP.......",
        "..BBBB....PPPP......",
        ".BBBB......BBBB.....",
        ".BBB.......BBBBB....",
        "....................",
    ], [
        "....................",
        "....................",
        "......HHH...........",
        ".....HHHHHH.........",
        "....HHHHHHHH........",
        "...HHHHHHHHHH.......",
        "...HHHHHDDDDHH......",
        "..HHHHHDKKKKKH......",
        "..HHHHHKKKKEKK......",
        "...HHHHKKKKKKK......",
        ".CCHHHHHCCCCC.......",
        "CCCC.HHHCCCCC.......",
        "CCC..TTTTTTTKKMM....",
        ".C...TTTTTTTKKMM....",
        "....ATTTTTTT..M.....",
        "....AGGGGGGG........",
        "....PPPPPPPP........",
        ".....PPPPPP.........",
        ".....PPBBPP.........",
        "....BBBB.BBB........",
        "....BBB..BBBB.......",
        "....................",
    ]],
    "arcanist": [[
        "...........X........",
        ".......H..XYX.......",
        "......HHH..X........",
        ".....HHHHH.M........",
        "....HHHHHHHM........",
        "...HHHHHHHHMH.......",
        "..HHHHHHHHHMHHH.....",
        ".....LLKKKKMK.......",
        ".....LKKKKEMK.......",
        ".....LLKKKKMK.......",
        "....LLLAAAAM........",
        "...LLTTTTTKMK.......",
        "...TTTTTTTKMK.......",
        "..TTTTTTTTTM........",
        "..TTTTTTTTTM........",
        "..TTTTGGGTTM........",
        ".TTTTTTTTTTM........",
        ".TTTTTTTTTTTT.......",
        "TTTTTTTTTTTTTT......",
        "..BBB.....BBB.......",
        ".BBB.......BBB......",
        "....................",
    ], [
        "....................",
        "...........X........",
        ".......H..XYX.......",
        "......HHH..X........",
        ".....HHHHH.M........",
        "....HHHHHHHM........",
        "...HHHHHHHHMH.......",
        "..HHHHHHHHHMHHH.....",
        ".....LLKKKKMK.......",
        ".....LKKKKEMK.......",
        ".....LLKKKKMK.......",
        "....LLLAAAAM........",
        "...LLTTTTTKMK.......",
        "...TTTTTTTKMK.......",
        "..TTTTTTTTTM........",
        "..TTTTGGGTTM........",
        ".TTTTTTTTTTM........",
        ".TTTTTTTTTTTT.......",
        "TTTTTTTTTTTTTT......",
        "...BBB...BBB........",
        "...BB.....BB........",
        "....................",
    ]],
}
PARTY = ["warrior", "knight", "rogue", "arcanist"]


def hero(name, frame=0, light=(-1, -1)):
    rows = HEROES[name][frame]
    g = Grid(len(rows[0]) + 2, len(rows) + 2)
    g.stamp(rows, {k: v for k, v in HERO_KEYS[name].items()}, 1, 1)
    return g.render(light=light).crop((0, 0, g.w, g.h))


def silhouette(img, colour):
    out = Image.new("RGBA", img.size)
    out.paste(rgb(colour), (0, 0, *img.size), img.getchannel("A"))
    return out


def rim_light(img, colour, light=(1, -1)):
    """Repaint pixels whose neighbour toward `light` is empty: a dawn rim on the back edge."""
    out = img.copy()
    a = img.getchannel("A").load()
    p = out.load()
    lx, ly = light
    c = rgb(colour)
    for y in range(img.height):
        for x in range(img.width):
            if not a[x, y]:
                continue
            nx, ny = x + lx, y + ly
            if not (0 <= nx < img.width and 0 <= ny < img.height) or not a[nx, ny]:
                p[x, y] = (*lerp(p[x, y][:3], c, 0.7), 255)
    return out


# --------------------------------------------------------------------------
# Logo lettering (original bitmap glyphs, 7 wide x 9 tall)
# --------------------------------------------------------------------------

GLYPHS = {
    "I": ["11111", "01110", "01110", "01110", "01110", "01110", "01110", "01110", "11111"],
    "D": ["1111100", "1111110", "1110111", "1110011", "1110011", "1110011", "1110111", "1111110", "1111100"],
    "L": ["111000", "111000", "111000", "111000", "111000", "111000", "111000", "111111", "111111"],
    "E": ["1111111", "1111111", "1110000", "1111110", "1111110", "1110000", "1110000", "1111111", "1111111"],
    "F": ["1111111", "1111111", "1110000", "1111110", "1111110", "1110000", "1110000", "1110000", "1110000"],
    "A": ["0011100", "0111110", "1110111", "1110011", "1111111", "1111111", "1110011", "1110011", "1110011"],
    "N": ["1100011", "1110011", "1111011", "1111111", "1111111", "1101111", "1100111", "1100111", "1100011"],
    "T": ["1111111", "1111111", "0011100", "0011100", "0011100", "0011100", "0011100", "0011100", "0011100"],
    "S": ["0111111", "1111111", "1110000", "1111110", "0111111", "0000111", "0000111", "1111111", "1111110"],
    "Y": ["1110011", "1110011", "1110011", "0111110", "0011100", "0011100", "0011100", "0011100", "0011100"],
    "P": ["1111110", "1111111", "1110011", "1110011", "1111111", "1111110", "1110000", "1110000", "1110000"],
    "R": ["1111110", "1111111", "1110011", "1110011", "1111110", "1111100", "1110110", "1110111", "1110011"],
    "O": ["0111110", "1111111", "1110011", "1110011", "1110011", "1110011", "1110011", "1111111", "0111110"],
    "U": ["1110011", "1110011", "1110011", "1110011", "1110011", "1110011", "1110011", "1111111", "0111110"],
    "Q": ["0111110", "1111111", "1110011", "1110011", "1110011", "1110111", "1110110", "1111111", "0111011"],
    "X": ["1110011", "1110011", "0111110", "0011100", "0011100", "0111110", "1110111", "1110011", "1110011"],
    " ": ["000", "000", "000", "000", "000", "000", "000", "000", "000"],
}

SMALL = {  # 3x5 UI font for buttons
    "A": ["010", "101", "111", "101", "101"], "B": ["110", "101", "110", "101", "110"],
    "C": ["011", "100", "100", "100", "011"], "D": ["110", "101", "101", "101", "110"],
    "E": ["111", "100", "110", "100", "111"], "G": ["011", "100", "101", "101", "011"],
    "I": ["111", "010", "010", "010", "111"], "K": ["101", "101", "110", "101", "101"],
    "L": ["100", "100", "100", "100", "111"], "N": ["101", "111", "111", "111", "101"],
    "O": ["010", "101", "101", "101", "010"], "P": ["110", "101", "110", "100", "100"],
    "R": ["110", "101", "110", "101", "101"], "S": ["011", "100", "010", "001", "110"],
    "T": ["111", "010", "010", "010", "010"], "U": ["101", "101", "101", "101", "111"],
    "Y": ["101", "101", "010", "010", "010"], "H": ["101", "101", "111", "101", "101"],
    "W": ["101", "101", "111", "111", "101"], "M": ["101", "111", "111", "101", "101"],
    "F": ["111", "100", "110", "100", "100"], "V": ["101", "101", "101", "101", "010"],
    "Z": ["111", "001", "010", "100", "111"], "J": ["001", "001", "001", "101", "010"],
    "Q": ["010", "101", "101", "110", "011"], "X": ["101", "101", "010", "101", "101"],
    ">": ["100", "110", "111", "110", "100"], " ": ["000", "000", "000", "000", "000"],
    ".": ["000", "000", "000", "000", "010"], "0": ["111", "101", "101", "101", "111"],
    "1": ["010", "110", "010", "010", "111"], "2": ["110", "001", "010", "100", "111"],
    "3": ["110", "001", "010", "001", "110"], "4": ["101", "101", "111", "001", "001"],
    "5": ["111", "100", "110", "001", "110"], "6": ["011", "100", "111", "101", "111"],
    "7": ["111", "001", "010", "010", "010"], "8": ["111", "101", "111", "101", "111"],
    "9": ["111", "101", "111", "001", "110"], "'": ["010", "010", "000", "000", "000"],
    ",": ["000", "000", "000", "010", "100"], "-": ["000", "000", "111", "000", "000"],
    "!": ["010", "010", "010", "000", "010"], "?": ["110", "001", "010", "000", "010"],
}


def logo(text_lines, step=1, gap=1, line_gap=3, depth=3,
         face=("#fffbe0", "#fff0b0", "#ffe08a", "#ffc860", "#f7a548", "#e9853e", "#d0683a", "#ffd37a", "#fff3c0"),
         extrude=("#5a1f3a", "#3a1436"), outline="#140f26", centre=True):
    """Metallic 16-bit wordmark: per-row gold gradient face, bright top bevel,
    reflected light near the base, 3-px extrude and a 1-px ink outline."""
    widths = []
    for line in text_lines:
        widths.append(sum(len(GLYPHS[c][0]) * step + gap for c in line) - gap)
    gh = 9 * step
    W = max(widths) + 2 + depth + 2
    H = len(text_lines) * gh + (len(text_lines) - 1) * line_gap + 2 + depth + 2
    mask = Image.new("L", (W, H))
    md = ImageDraw.Draw(mask)
    for li, line in enumerate(text_lines):
        x = 1 + ((max(widths) - widths[li]) // 2 if centre else 0)
        y = 1 + li * (gh + line_gap)
        for ch in line:
            rows = GLYPHS[ch]
            for ry, row in enumerate(rows):
                for rx, cell in enumerate(row):
                    if cell == "1":
                        md.rectangle((x + rx * step, y + ry * step,
                                      x + rx * step + step - 1, y + ry * step + step - 1), fill=255)
            x += len(rows[0]) * step + gap
    img = Image.new("RGBA", (W, H))
    mp = mask.load()
    ip = img.load()
    faces = [rgb(c) for c in face]
    ex = [rgb(c) for c in extrude]
    # Extrude down-right, then outline everything, then the face.
    for d in range(depth, 0, -1):
        for y in range(H):
            for x in range(W):
                if mp[x, y] and 0 <= x + d // 2 < W and 0 <= y + d < H:
                    ip[x + d // 2, y + d] = (*ex[0 if d < depth else 1], 255)
    alpha = img.getchannel("A").load()
    out = img.copy()
    op = out.load()
    oc = rgb(outline)
    for y in range(H):
        for x in range(W):
            if mp[x, y] or alpha[x, y]:
                continue
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx, ny = x + dx, y + dy
                if 0 <= nx < W and 0 <= ny < H and (mp[nx, ny] or alpha[nx, ny]):
                    op[x, y] = (*oc, 255)
                    break
    for y in range(H):
        for x in range(W):
            if not mp[x, y]:
                continue
            li = min(len(text_lines) - 1, max(0, (y - 1) // (gh + line_gap)))
            ry = (y - 1 - li * (gh + line_gap)) / max(1, gh - 1)
            c = faces[min(len(faces) - 1, int(ry * len(faces)))]
            if y - 1 >= 0 and not mp[x, y - 1]:
                c = (255, 255, 240)
            elif x - 1 >= 0 and not mp[x - 1, y]:
                c = lerp(c, (255, 255, 240), 0.5)
            elif x + 1 < W and not mp[x + 1, y]:
                c = lerp(c, (140, 60, 50), 0.35)
            op[x, y] = (*c, 255)
    return out


def text_small(text, colour, shadow=None, outline=None):
    """3x5 caps pixel font. `outline` draws a full 1-px ring for busy backgrounds."""
    w = sum(len(SMALL[c][0]) + 1 for c in text) - 1
    if outline:
        inner = text_small(text, colour, shadow)
        img = Image.new("RGBA", (inner.width + 2, inner.height + 2))
        a = inner.getchannel("A")
        for dx in (0, 1, 2):
            for dy in (0, 1, 2):
                img.paste(rgb(outline), (dx, dy, dx + inner.width, dy + inner.height), a)
        img.alpha_composite(inner, (1, 1))
        return img
    img = Image.new("RGBA", (w + 1, 6))
    d = ImageDraw.Draw(img)
    x = 0
    for c in text:
        for ry, row in enumerate(SMALL[c]):
            for rx, cell in enumerate(row):
                if cell == "1":
                    if shadow:
                        d.point((x + rx + 1, ry + 1), rgb(shadow))
                    d.point((x + rx, ry), rgb(colour))
        x += len(SMALL[c][0]) + 1
    return img


def panel(w, h, fill="#1d1a4a", border=("#fff3c0", "#c98a4a", "#4a2a52"), corner=2):
    """SNES-menu style window: bevelled gold frame with a vertical blue gradient."""
    img = Image.new("RGBA", (w, h))
    d = ImageDraw.Draw(img)
    top = ramp("#3a3f9c", "#2a2c7a", "#1d1a5a", "#151244")
    for y in range(h):
        c = dither_pick(top, y / max(1, h - 1), 0, y)
        for x in range(w):
            d.point((x, y), dither_pick(top, y / max(1, h - 1), x, y))
    light, mid, dark = (rgb(c) for c in border)
    d.rectangle((0, 0, w - 1, h - 1), outline=INK)
    d.rectangle((1, 1, w - 2, h - 2), outline=mid)
    d.line((1, 1, w - 2, 1), fill=light)
    d.line((1, 1, 1, h - 2), fill=light)
    d.line((2, h - 2, w - 2, h - 2), fill=dark)
    d.line((w - 2, 2, w - 2, h - 2), fill=dark)
    d.rectangle((2, 2, w - 3, h - 3), outline=INK)
    for cx, cy in ((0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)):
        d.point((cx, cy), (0, 0, 0, 0))
    return img
