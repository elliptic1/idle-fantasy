#!/usr/bin/env python3
"""Splash heroes: the title screen's party, drawn for the splash (Todd: "Make the characters look
better on the splash screen").

The splash scene is a 180x320 pixel canvas. These heroes are drawn on a grid 1.5x as fine (three
sprite pixels per two splash pixels) and composited on an overlay canvas, so each hero gets real
faces, hair, folds and gear instead of the old 22x24 run sprites scaled up. Four heroes, the
same party and colours as the game (jobs/data.ts): Warrior (red tunic, crimson cape, big sword),
Knight (blue plate, red plume, shield and spear), Rogue (green hood, teal scarf, daggers) and
Arcanist (purple hat and robe, crystal staff).

Each hero is built from shaded shapes back to front, then gets a dark outline, inner contour
lines between overlapping parts, a cool key light from the upper left and a warm sunset rim on
the right. Frames: 4 idle-breath frames (body rises, capes/hair/plume/scarf sway) and the same 4
with the eyes shut for blinks.

    python3 tools/splash-heroes.py              # writes public/title/splash-heroes.png
    python3 tools/splash-heroes.py --preview    # also writes a 6x preview next to it

Sheet layout: rows = heroes (Warrior, Knight, Rogue, Arcanist), columns = frames 0-3 open eyes,
4-7 blinking. Frame size FW x FH, feet on row FEET, horizontal centre CX.
"""
import json
import math
import sys
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'public/title/splash-heroes.png'
FW, FH = 76, 104
CX, FEET = 38, 100
BREATH = [0, 1, 1, 0]          # upper body rise (px) per idle frame
SWAY = [0, 1, 2, 1]            # cloth / hair tip drift per idle frame


def hx(h):
    return (int(h[1:3], 16), int(h[3:5], 16), int(h[5:7], 16))


INK = hx('#1a1028')
RIM = hx('#ffb27a')

R = {k: [hx(c) for c in v] for k, v in {
    'skin':   ['#5a2a36', '#a65a50', '#e09a72', '#f8c99c', '#fff0d8'],
    'red':    ['#4a1426', '#8e2232', '#d0483e', '#f07a54', '#ffb38a'],
    'cape':   ['#2a0a22', '#5a1030', '#901c36', '#c4353e', '#e86450'],
    'hairR':  ['#3d140f', '#7a2c14', '#b8501e', '#e5822e', '#ffbb5c'],
    'hairB':  ['#24140c', '#4a2c18', '#76482a', '#a26a3e', '#d09a60'],
    'hairL':  ['#2a2040', '#4a3e6e', '#7a6aa6', '#ab9cd4', '#e0d6ff'],
    'leath':  ['#2a1418', '#55291f', '#8a4a2a', '#bd7840', '#e8b070'],
    'boot':   ['#1e1016', '#3e2020', '#683828', '#94573a', '#c08058'],
    'gold':   ['#5a2a10', '#a0601a', '#dca03a', '#f8d66a', '#fff6c0'],
    'steel':  ['#262a44', '#4c5878', '#8796b8', '#c4d0e6', '#ffffff'],
    'blue':   ['#1a2050', '#2c4a8e', '#4b7fcc', '#7fb2f0', '#c8e6ff'],
    'plume':  ['#3a0a1e', '#7a1428', '#c02838', '#ec5a4a', '#ffa080'],
    'green':  ['#102a22', '#22583a', '#45914a', '#7cc35c', '#c0ea8c'],
    'teal':   ['#0e2a36', '#17605e', '#2a9a8a', '#4cd0b0', '#a8f4dc'],
    'dark':   ['#140c1a', '#2a1c2e', '#443048', '#665070', '#8e7a98'],
    'purple': ['#22103c', '#45287a', '#7650c0', '#a47ef0', '#dcc4ff'],
    'violet': ['#1c1036', '#352066', '#55389a', '#7a5cc4', '#a88ee8'],
    'wood':   ['#2a1414', '#583020', '#8a5430', '#b88048', '#e0b070'],
    'orb':    ['#1e2470', '#3a5ad8', '#6ab8ff', '#bff0ff', '#ffffff'],
    'white':  ['#4a4466', '#8a86a8', '#c8c6de', '#eeeefa', '#ffffff'],
}.items()}

L = (-0.5, -0.62, 0.6)
_n = math.sqrt(sum(v * v for v in L))
L = tuple(v / _n for v in L)


class Sprite:
    def __init__(self):
        self.mat = [[None] * FW for _ in range(FH)]
        self.tone = [[0.0] * FW for _ in range(FH)]
        self.sid = [[-1] * FW for _ in range(FH)]
        self.fixed = {}
        self.n = 0

    # ---- coverage helpers
    def _paint(self, pts, mat, form, box, bias=0.0, rim=True, edge=True):
        pts = [(x, y) for x, y in pts if 0 <= x < FW and 0 <= y < FH]
        if not pts:
            return
        sid = self.n if edge else (self.n - 1 if self.n else 0)
        if edge:
            self.n += 1
        S = set(pts)
        rows = {}
        for x, y in pts:
            lo, hi = rows.get(y, (x, x))
            rows[y] = (min(lo, x), max(hi, x))
        x0, y0, x1, y1 = box
        for x, y in pts:
            if form == 'sphere':
                cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
                rx, ry = max(1, (x1 - x0) / 2), max(1, (y1 - y0) / 2)
                nx, ny = (x + 0.5 - cx) / rx, (y + 0.5 - cy) / ry
                d = nx * nx + ny * ny
                nz = math.sqrt(max(0.0, 1 - min(1, d)))
                t = 0.18 + 0.85 * max(0.0, nx * L[0] + ny * L[1] + nz * L[2])
            elif form == 'cyl':
                lo, hi = rows[y]
                w = max(1, hi - lo + 1)
                nx = ((x + 0.5 - lo) / w) * 2 - 1
                nz = math.sqrt(max(0.0, 1 - nx * nx))
                t = 0.2 + 0.8 * max(0.0, nx * L[0] + nz * L[2] * 0.95) - 0.12 * ((y - y0) / max(1, y1 - y0))
            else:
                t = 0.58
            t += bias
            if rim:
                if (x - 1, y) not in S or (x, y - 1) not in S:
                    t += 0.14
                if (x + 1, y) not in S or (x, y + 1) not in S:
                    t -= 0.16
            self.mat[y][x] = mat
            self.tone[y][x] = t
            self.sid[y][x] = sid
            self.fixed.pop((x, y), None)

    def ell(self, cx, cy, rx, ry, mat, form='sphere', **kw):
        pts = [(x, y) for y in range(int(cy - ry) - 1, int(cy + ry) + 2) for x in range(int(cx - rx) - 1, int(cx + rx) + 2)
               if ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1.0]
        self._paint(pts, mat, form, (cx - rx, cy - ry, cx + rx, cy + ry), **kw)

    def poly(self, P, mat, form='cyl', **kw):
        xs = [p[0] for p in P]
        ys = [p[1] for p in P]
        pts = []
        for y in range(int(min(ys)) - 1, int(max(ys)) + 2):
            for x in range(int(min(xs)) - 1, int(max(xs)) + 2):
                if inside(P, x + 0.5, y + 0.5):
                    pts.append((x, y))
        self._paint(pts, mat, form, (min(xs), min(ys), max(xs), max(ys)), **kw)

    def cap(self, ax, ay, bx, by, r, mat, form='cyl', **kw):
        """A capsule (thick line with round ends)."""
        pts = []
        for y in range(int(min(ay, by) - r) - 1, int(max(ay, by) + r) + 2):
            for x in range(int(min(ax, bx) - r) - 1, int(max(ax, bx) + r) + 2):
                if seg_dist(x + 0.5, y + 0.5, ax, ay, bx, by) <= r:
                    pts.append((x, y))
        self._paint(pts, mat, form, (min(ax, bx) - r, min(ay, by) - r, max(ax, bx) + r, max(ay, by) + r), **kw)

    def rect(self, x, y, w, h, mat, form='flat', **kw):
        pts = [(i, j) for j in range(y, y + h) for i in range(x, x + w)]
        self._paint(pts, mat, form, (x, y, x + w, y + h), **kw)

    def px(self, x, y, color):
        """A fixed-colour detail pixel (eyes, glints): no shading, no outline logic."""
        if 0 <= x < FW and 0 <= y < FH:
            self.fixed[(x, y)] = color if isinstance(color, tuple) else hx(color)
            if self.mat[y][x] is None:
                self.mat[y][x] = '_fixed'

    def tone_px(self, x, y, mat, level):
        if 0 <= x < FW and 0 <= y < FH:
            self.fixed[(x, y)] = R[mat][level]
            if self.mat[y][x] is None:
                self.mat[y][x] = mat

    # ---- final raster
    def render(self):
        img = Image.new('RGBA', (FW, FH), (0, 0, 0, 0))
        P = img.load()
        filled = lambda x, y: 0 <= x < FW and 0 <= y < FH and self.mat[y][x] is not None
        for y in range(FH):
            for x in range(FW):
                m = self.mat[y][x]
                if m is None:
                    continue
                if (x, y) in self.fixed:
                    P[x, y] = self.fixed[(x, y)] + (255,)
                    continue
                if m == '_fixed':
                    continue
                t = self.tone[y][x]
                lv = 0 if t < 0.2 else 1 if t < 0.42 else 2 if t < 0.7 else 3 if t < 0.97 else 4
                # inner contour: a part directly behind a different part in front gets a dark line
                s = self.sid[y][x]
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    X, Y = x + dx, y + dy
                    if 0 <= X < FW and 0 <= Y < FH and self.sid[Y][X] > s and self.mat[Y][X] not in (None, '_fixed'):
                        lv = 0
                        break
                P[x, y] = R[m][lv] + (255,)
        # outer outline
        out = img.copy()
        O = out.load()
        for y in range(FH):
            for x in range(FW):
                if filled(x, y):
                    continue
                if any(filled(x + dx, y + dy) for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                    O[x, y] = INK + (255,)
        # warm sunset rim on the right-hand silhouette edge (upper body)
        for y in range(FH):
            for x in range(FW):
                if not filled(x, y) or (x, y) in self.fixed or y > FEET - 6:
                    continue
                if not filled(x + 1, y) and not filled(x + 2, y):
                    c = O[x, y]
                    O[x, y] = tuple(int(c[i] * 0.55 + RIM[i] * 0.45) for i in range(3)) + (255,)
        return out


def inside(P, x, y):
    c = False
    n = len(P)
    for i in range(n):
        x1, y1 = P[i]
        x2, y2 = P[(i + 1) % n]
        if (y1 > y) != (y2 > y):
            xi = x1 + (y - y1) * (x2 - x1) / (y2 - y1)
            if x < xi:
                c = not c
    return c


def seg_dist(px, py, ax, ay, bx, by):
    vx, vy = bx - ax, by - ay
    L2 = vx * vx + vy * vy
    t = 0 if L2 == 0 else max(0, min(1, ((px - ax) * vx + (py - ay) * vy) / L2))
    return math.hypot(px - (ax + t * vx), py - (ay + t * vy))


# ---------------------------------------------------------------- shared parts

def eyes(s, ex, ey, blink, iris='#1a1028', gap=6, glint=True):
    """Two eyes for a 3/4 face looking right: the far eye is narrower."""
    for i, x in enumerate((ex, ex + gap)):
        w = 2 if i == 0 else 3
        if blink:
            for k in range(w):
                s.px(x + k, ey + 3, R['skin'][0])
            continue
        for k in range(w):
            for j in range(4):
                s.px(x + k, ey + j, iris)
        if glint:
            s.px(x + w - 1, ey, '#ffffff')
        if w == 3:
            s.px(x, ey + 3, '#3a2a5a')


def blush(s, x, y):
    s.px(x, y, '#f0806a')
    s.px(x + 1, y, '#f0806a')


# ---------------------------------------------------------------- heroes

def warrior(f, blink):
    s = Sprite()
    b, w = BREATH[f], SWAY[f]
    u = -b
    # cape, streaming back (left)
    s.poly([(CX - 8, 54 + u), (CX + 6, 54 + u), (CX + 4, 82), (CX - 4, 96), (CX - 14 - w, 98), (CX - 22 - w, 92 - w), (CX - 16, 70)], 'cape', bias=-0.05)
    s.poly([(CX - 16, 72), (CX - 22 - w, 92 - w), (CX - 19 - w, 93 - w)], 'cape', form='flat', bias=-0.25, rim=False, edge=False)
    # back arm, holding the belt
    s.cap(CX - 9, 58 + u, CX - 11, 70 + u, 3.5, 'red', bias=-0.15)
    s.ell(CX - 11, 72 + u, 3.2, 3, 'leath')
    # legs and boots
    s.cap(CX - 4, 76, CX - 5, 90, 4, 'leath', bias=-0.1)
    s.cap(CX + 5, 76, CX + 7, 90, 4.2, 'leath')
    s.poly([(CX - 10, 87), (CX - 1, 87), (CX + 1, 100), (CX - 11, 100)], 'boot', form='cyl')
    s.poly([(CX + 2, 87), (CX + 11, 87), (CX + 15, 95), (CX + 15, 100), (CX + 2, 100)], 'boot', form='cyl')
    s.rect(CX - 11, 87, 11, 2, 'boot', bias=0.2, rim=False)
    s.rect(CX + 2, 87, 10, 2, 'boot', bias=0.2, rim=False)
    # tunic + skirt
    s.poly([(CX - 10, 54 + u), (CX + 10, 54 + u), (CX + 12, 74), (CX + 14, 84), (CX - 13, 84), (CX - 11, 74)], 'red')
    s.poly([(CX - 1, 76), (CX + 1, 76), (CX + 2, 84), (CX - 1, 84)], 'red', form='flat', bias=-0.3, rim=False, edge=False)
    # chest plate
    s.poly([(CX - 8, 57 + u), (CX + 9, 57 + u), (CX + 9, 66 + u), (CX, 70 + u), (CX - 8, 66 + u)], 'steel', bias=-0.05)
    s.poly([(CX - 1, 57 + u), (CX + 1, 57 + u), (CX + 1, 69 + u), (CX - 1, 68 + u)], 'gold', form='flat', bias=0.1, rim=False)
    # belt + buckle
    s.rect(CX - 12, 72, 25, 4, 'leath', form='cyl')
    s.rect(CX + 2, 71, 6, 6, 'gold', form='sphere')
    s.rect(CX + 4, 73, 2, 2, 'leath', bias=-0.4, rim=False, edge=False)
    # sword, raised in the front hand, resting against the shoulder
    s.poly([(CX + 13, 62 + u), (CX + 17, 62 + u), (CX + 25, 20 + u), (CX + 24, 14 + u), (CX + 22, 19 + u)], 'steel', form='cyl', bias=0.1)
    s.poly([(CX + 15, 60 + u), (CX + 16, 60 + u), (CX + 23, 22 + u), (CX + 22, 22 + u)], 'steel', form='flat', bias=0.5, rim=False, edge=False)
    s.cap(CX + 9, 62 + u, CX + 21, 66 + u, 2, 'gold', form='cyl')
    s.cap(CX + 13, 66 + u, CX + 11, 74 + u, 2, 'leath')
    s.ell(CX + 10.5, 76 + u, 2.5, 2.5, 'gold')
    s.px(CX + 10, 75 + u, '#ff6070')
    # front arm + pauldron + hand on the grip
    s.cap(CX + 7, 58 + u, CX + 11, 67 + u, 3.6, 'red')
    s.ell(CX + 13, 68 + u, 3.4, 3.2, 'leath')
    s.ell(CX + 7, 56 + u, 6.5, 4.5, 'steel')
    s.ell(CX - 8, 56 + u, 5, 4, 'steel', bias=-0.15)
    # head
    s.ell(CX + 2, 42 + u, 12.5, 12, 'skin', bias=0.32)
    # hair: swept up and back, spiky
    hair = [(CX - 6, 48 + u), (CX - 12, 46 + u), (CX - 14, 42 + u), (CX - 24 - w, 41 + u + w), (CX - 15, 36 + u), (CX - 25 - w, 29 + u + w // 2),
            (CX - 14, 29 + u), (CX - 20 - w, 18 + u), (CX - 8, 24 + u), (CX - 7, 14 + u), (CX + 1, 22 + u), (CX + 9, 16 + u),
            (CX + 10, 24 + u), (CX + 17, 27 + u), (CX + 14, 31 + u), (CX + 12, 33 + u), (CX + 9, 32 + u), (CX + 7, 36 + u), (CX + 4, 33 + u),
            (CX + 1, 36 + u), (CX - 2, 34 + u), (CX - 5, 39 + u)]
    s.poly(hair, 'hairR', form='sphere', bias=0.05)
    s.poly([(CX - 12, 28 + u), (CX - 4, 23 + u), (CX - 10, 31 + u)], 'hairR', form='flat', bias=0.3, rim=False, edge=False)
    s.poly([(CX - 5, 17 + u), (CX - 1, 22 + u), (CX - 5, 24 + u)], 'hairR', form='flat', bias=0.3, rim=False, edge=False)
    s.poly([(CX - 16, 37 + u), (CX - 22 - w, 40 + u + w), (CX - 15, 40 + u)], 'hairR', form='flat', bias=-0.25, rim=False, edge=False)
    s.ell(CX - 4, 44 + u, 2.4, 3.2, 'skin', bias=0.2)               # ear
    # headband with tails
    s.poly([(CX - 12, 33 + u), (CX + 14, 31 + u), (CX + 14, 34 + u), (CX - 12, 36 + u)], 'cape', bias=0.05)
    s.poly([(CX - 11, 33 + u), (CX - 19 - w, 36 + u + w), (CX - 22 - w, 41 + u + w), (CX - 15, 37 + u)], 'cape', bias=-0.1)
    # face
    eyes(s, CX + 3, 39 + u, blink)
    for k in range(3):
        s.tone_px(CX + 2 + k, 37 + u - (k == 2), 'hairR', 0)
        s.tone_px(CX + 8 + k, 37 + u - (k == 0), 'hairR', 0)
    blush(s, CX + 1, 45 + u)
    blush(s, CX + 10, 45 + u)
    s.tone_px(CX + 5, 48 + u, 'skin', 1)
    s.tone_px(CX + 6, 49 + u, 'skin', 0)
    s.tone_px(CX + 7, 49 + u, 'skin', 0)
    s.tone_px(CX + 8, 48 + u, 'skin', 1)
    glint = (CX + 24, 16 + u)
    return s, {'glint': glint}


def knight(f, blink):
    s = Sprite()
    b, w = BREATH[f], SWAY[f]
    u = -b
    # spear behind, held upright in the back hand, with a pennant
    s.rect(CX - 14, 10, 3, 90, 'wood', form='cyl')
    s.poly([(CX - 12.5, 0), (CX - 9, 8), (CX - 12.5, 14), (CX - 16, 8)], 'steel', form='sphere', bias=0.1)
    s.rect(CX - 15, 13, 5, 3, 'gold', form='cyl')
    s.poly([(CX - 15, 17), (CX - 24 - w, 19 + w), (CX - 21 - w, 22 + w), (CX - 25 - w, 26 + w), (CX - 15, 25)], 'white', bias=0.05)
    s.poly([(CX - 15, 20), (CX - 22 - w, 21 + w), (CX - 21 - w, 23 + w), (CX - 15, 23)], 'blue', form='flat', bias=0.1, rim=False, edge=False)
    # back arm gripping the spear
    s.cap(CX - 8, 58 + u, CX - 11, 66 + u, 3.6, 'steel', bias=-0.15)
    s.ell(CX - 12.5, 68 + u, 3.4, 3.2, 'leath')
    # legs: greaves and sabatons
    s.cap(CX - 4, 76, CX - 5, 90, 4.2, 'steel', bias=-0.1)
    s.cap(CX + 5, 76, CX + 6, 90, 4.4, 'steel')
    s.poly([(CX - 10, 88), (CX - 1, 88), (CX + 1, 100), (CX - 11, 100)], 'blue', form='cyl', bias=-0.1)
    s.poly([(CX + 1, 88), (CX + 10, 88), (CX + 15, 95), (CX + 15, 100), (CX + 1, 100)], 'blue', form='cyl')
    s.ell(CX - 4.5, 82, 3.5, 2.6, 'gold', bias=-0.05)
    s.ell(CX + 5.5, 82, 3.6, 2.6, 'gold')
    # torso: blue surcoat over plate, gold trim
    s.poly([(CX - 11, 54 + u), (CX + 10, 54 + u), (CX + 12, 74), (CX + 14, 84), (CX - 13, 84), (CX - 12, 74)], 'blue')
    s.rect(CX - 1, 56 + u, 3, 28 - u, 'gold', form='cyl', rim=False)
    s.rect(CX - 12, 72, 25, 3, 'leath', form='cyl')
    s.rect(CX - 13, 82, 27, 2, 'gold', form='cyl', rim=False)
    # head: open-faced helm
    s.ell(CX + 2, 42 + u, 12, 11.5, 'skin', bias=0.32)
    # helm: dome over the top and back, cheek guard, brow band
    s.poly([(CX - 11, 52 + u), (CX - 13, 40 + u), (CX - 10, 30 + u), (CX - 2, 25 + u), (CX + 8, 26 + u), (CX + 14, 31 + u), (CX + 16, 37 + u),
            (CX + 2, 36 + u), (CX - 1, 40 + u), (CX - 2, 52 + u)], 'steel', form='sphere', bias=0.05)
    s.poly([(CX - 1, 36 + u), (CX + 16, 35 + u), (CX + 16, 38 + u), (CX - 1, 39 + u)], 'gold', form='cyl', rim=False)
    s.poly([(CX - 3, 39 + u), (CX + 1, 39 + u), (CX + 2, 50 + u), (CX - 3, 53 + u)], 'steel', bias=-0.05)
    for k in range(3):
        s.tone_px(CX - 8, 43 + u + k * 3, 'steel', 0)
    # plume
    s.poly([(CX - 3, 26 + u), (CX + 4, 19 + u), (CX + 3, 13 + u), (CX - 3, 10 + u - (w > 1)), (CX - 10 - w, 11 + u + w // 2), (CX - 8, 14 + u),
            (CX - 16 - w, 15 + u + w), (CX - 12, 18 + u), (CX - 20 - w, 22 + u + w), (CX - 12, 22 + u), (CX - 14 - w, 26 + u + w), (CX - 6, 25 + u)], 'plume', form='sphere', bias=0.12)
    s.poly([(CX + 1, 14 + u), (CX - 9 - w, 17 + u + w), (CX - 3, 18 + u)], 'plume', form='flat', bias=0.35, rim=False, edge=False)
    s.ell(CX + 1, 25 + u, 3.5, 2.6, 'gold')
    # face
    eyes(s, CX + 3, 41 + u, blink)
    for k in range(3):
        s.tone_px(CX + 2 + k, 39 + u, 'hairB', 1)
        s.tone_px(CX + 9 + k, 39 + u, 'hairB', 1)
    blush(s, CX + 1, 47 + u)
    blush(s, CX + 10, 47 + u)
    s.tone_px(CX + 6, 50 + u, 'skin', 0)
    s.tone_px(CX + 7, 50 + u, 'skin', 0)
    # pauldrons (lames) and the front arm behind the shield
    s.ell(CX - 9, 56 + u, 5, 4, 'steel', bias=-0.15)
    s.cap(CX + 7, 58 + u, CX + 10, 66 + u, 3.6, 'steel')
    s.ell(CX + 7, 55 + u, 6.5, 4.2, 'steel', bias=-0.12)
    s.ell(CX + 7, 58 + u, 6, 3, 'steel', bias=-0.22)
    # heater shield on the front arm
    sh = [(CX + 3, 58 + u), (CX + 21, 58 + u), (CX + 21, 72 + u), (CX + 12, 84 + u), (CX + 3, 72 + u)]
    s.poly(sh, 'gold', form='sphere')
    s.poly([(CX + 5, 60 + u), (CX + 19, 60 + u), (CX + 19, 71 + u), (CX + 12, 81 + u), (CX + 5, 71 + u)], 'blue', form='sphere', bias=0.05, edge=False)
    s.rect(CX + 11, 62 + u, 3, 15, 'gold', form='cyl', rim=False, edge=False)
    s.rect(CX + 7, 66 + u, 11, 3, 'gold', form='cyl', rim=False, edge=False)
    s.ell(CX + 12.5, 67.5 + u, 2.2, 2.2, 'white', edge=False)
    return s, {'glint': (CX - 13, 3)}


def rogue(f, blink):
    s = Sprite()
    b, w = BREATH[f], SWAY[f]
    u = -b
    # cloak behind
    s.poly([(CX - 9, 52 + u), (CX + 6, 52 + u), (CX + 2, 86), (CX - 10, 94), (CX - 18 - w, 92), (CX - 17 - w, 70)], 'green', bias=-0.15)
    # scarf tails streaming back
    s.poly([(CX - 6, 52 + u), (CX - 16 - w, 50 + u + w), (CX - 25 - w, 54 + u + w), (CX - 19 - w, 55 + u + w), (CX - 6, 56 + u)], 'teal', bias=0.05)
    s.poly([(CX - 6, 55 + u), (CX - 15 - w, 58 + u + w), (CX - 21 - w, 63 + u + w), (CX - 14, 61 + u), (CX - 6, 58 + u)], 'teal', bias=-0.1)
    # back arm with a dagger held low
    s.cap(CX - 8, 58 + u, CX - 12, 68 + u, 3.3, 'dark', bias=-0.1)
    s.poly([(CX - 15, 70 + u), (CX - 13, 70 + u), (CX - 20, 82 + u), (CX - 21, 82 + u)], 'steel', form='flat', bias=0.25)
    s.ell(CX - 12.5, 70 + u, 3, 3, 'leath')
    # legs, light boots with cuffs
    s.cap(CX - 4, 76, CX - 6, 90, 3.8, 'dark', bias=-0.05)
    s.cap(CX + 4, 76, CX + 7, 90, 4, 'dark', bias=0.05)
    s.poly([(CX - 11, 86), (CX - 1, 86), (CX + 0, 100), (CX - 12, 100)], 'leath', form='cyl', bias=-0.1)
    s.poly([(CX + 2, 86), (CX + 11, 86), (CX + 15, 95), (CX + 15, 100), (CX + 2, 100)], 'leath', form='cyl')
    s.rect(CX - 12, 85, 12, 3, 'leath', form='cyl', bias=0.15)
    s.rect(CX + 1, 85, 11, 3, 'leath', form='cyl', bias=0.15)
    # tunic
    s.poly([(CX - 10, 54 + u), (CX + 9, 54 + u), (CX + 11, 74), (CX + 12, 80), (CX - 11, 80), (CX - 11, 74)], 'green')
    s.poly([(CX, 56 + u), (CX + 2, 56 + u), (CX + 6, 80), (CX + 4, 80)], 'green', form='flat', bias=-0.3, rim=False, edge=False)
    # belt with pouch and crossed strap
    s.poly([(CX - 9, 56 + u), (CX - 6, 56 + u), (CX + 10, 71), (CX + 7, 72)], 'leath', form='cyl', rim=False)
    s.rect(CX - 11, 71, 23, 4, 'leath', form='cyl')
    s.rect(CX + 3, 71, 4, 4, 'gold', form='sphere', rim=False)
    s.ell(CX - 7, 76, 3.5, 3.5, 'leath', bias=0.05)
    # hood + head
    s.poly([(CX - 12, 48 + u), (CX - 15, 36 + u), (CX - 20 - w, 30 + u + w), (CX - 25 - w, 31 + u + w * 2), (CX - 14, 24 + u),
            (CX - 6, 23 + u), (CX + 6, 24 + u), (CX + 14, 31 + u), (CX + 16, 40 + u), (CX + 15, 52 + u), (CX - 8, 54 + u)], 'green', form='sphere', bias=0.05)
    s.ell(CX + 3, 43 + u, 10.5, 10, 'dark', bias=-0.25, rim=False, edge=False)            # hood shadow
    s.ell(CX + 4, 44 + u, 9, 8.5, 'skin', bias=0.15)
    s.poly([(CX - 6, 34 + u), (CX + 14, 33 + u), (CX + 15, 39 + u), (CX + 10, 36 + u), (CX + 6, 38 + u), (CX + 3, 35 + u), (CX - 2, 39 + u)], 'hairB', form='sphere', bias=-0.15)
    # scarf mask over mouth and nose
    s.poly([(CX - 6, 45 + u), (CX + 15, 44 + u), (CX + 14, 50 + u), (CX + 8, 54 + u), (CX - 6, 55 + u)], 'teal', form='cyl', bias=0.1)
    s.rect(CX - 5, 48 + u, 19, 1, 'teal', bias=-0.35, rim=False, edge=False)
    # face: keen eyes under the hood
    eyes(s, CX + 4, 40 + u, blink, iris='#0f3a2a', gap=6)
    for k in range(3):
        s.tone_px(CX + 3 + k, 39 + u - (k == 2), 'hairB', 0)
        s.tone_px(CX + 9 + k, 38 + u + (k == 2), 'hairB', 0)
    # front arm, dagger in reverse grip
    s.cap(CX + 6, 58 + u, CX + 11, 66 + u, 3.3, 'dark')
    s.cap(CX + 6, 57 + u, CX + 8, 60 + u, 4, 'green', bias=0.05)
    s.poly([(CX + 12, 66 + u), (CX + 14, 66 + u), (CX + 23, 52 + u), (CX + 24, 48 + u), (CX + 20, 52 + u)], 'steel', form='cyl', bias=0.25)
    s.rect(CX + 11, 64 + u, 5, 2, 'gold', form='cyl', rim=False)
    s.ell(CX + 12.5, 68 + u, 3.2, 3.2, 'leath')
    return s, {'glint': (CX + 23, 49)}


def arcanist(f, blink):
    s = Sprite()
    b, w = BREATH[f], SWAY[f]
    u = -b
    # back sleeve
    s.cap(CX - 8, 58 + u, CX - 12, 70 + u, 4, 'purple', bias=-0.2)
    s.ell(CX - 12, 72 + u, 2.8, 2.8, 'skin', bias=-0.05)
    # robe: long, flared, gold hem
    s.poly([(CX - 9, 54 + u), (CX + 9, 54 + u), (CX + 13, 74), (CX + 17, 96), (CX + 14, 100), (CX - 15, 100), (CX - 17 - (w > 1), 96), (CX - 12, 74)], 'purple')
    s.poly([(CX - 15, 94), (CX + 16, 94), (CX + 17, 97), (CX + 14, 100), (CX - 15, 100), (CX - 17, 97)], 'gold', form='cyl', rim=False)
    s.poly([(CX + 1, 70), (CX + 4, 70), (CX + 8, 94), (CX + 3, 94)], 'violet', form='flat', bias=0.0, rim=False)
    s.rect(CX + 9, 98, 6, 2, 'boot', bias=0.1, rim=False)
    # sash
    s.rect(CX - 12, 69, 25, 4, 'gold', form='cyl')
    s.poly([(CX - 9, 71), (CX - 6, 71), (CX - 9 - w, 84), (CX - 12 - w, 83)], 'gold', form='cyl', bias=-0.1)
    # collar with a gem
    s.poly([(CX - 9, 54 + u), (CX + 10, 54 + u), (CX + 6, 60 + u), (CX, 62 + u), (CX - 6, 60 + u)], 'violet', bias=0.1)
    s.ell(CX + 1, 60 + u, 2, 2, 'orb')
    # head + hair
    s.poly([(CX - 12, 54 + u), (CX - 14, 42 + u), (CX - 4, 36 + u), (CX - 3, 54 + u)], 'hairL', form='cyl')
    s.ell(CX + 2, 43 + u, 11.5, 11, 'skin', bias=0.32)
    s.poly([(CX - 11, 50 + u), (CX - 13, 40 + u), (CX - 6, 33 + u), (CX + 14, 33 + u), (CX + 15, 38 + u), (CX + 12, 36 + u), (CX + 9, 39 + u),
            (CX + 6, 36 + u), (CX + 2, 39 + u), (CX - 3, 37 + u), (CX - 4, 50 + u)], 'hairL', form='sphere', bias=0.05)
    # hat: wide brim, tall cone with a bent tip, gold band and star
    s.poly([(CX - 9, 30 + u), (CX + 13, 30 + u), (CX + 7, 14 + u), (CX + 2, 4 + u), (CX - 6 - w, -0 + u + 2), (CX - 13 - w, 6 + u + w), (CX - 8 - w, 7 + u),
            (CX - 4, 10 + u)], 'purple', form='cyl', bias=0.05)
    s.ell(CX + 2, 32 + u, 18, 4.2, 'purple', form='sphere', bias=-0.05)
    s.poly([(CX - 8, 26 + u), (CX + 12, 26 + u), (CX + 13, 30 + u), (CX - 9, 30 + u)], 'gold', form='cyl', rim=False)
    s.poly([(CX + 2, 13 + u), (CX + 3, 16 + u), (CX + 6, 16 + u), (CX + 4, 18 + u), (CX + 5, 21 + u), (CX + 2, 19 + u),
            (CX - 1, 21 + u), (CX, 18 + u), (CX - 2, 16 + u), (CX + 1, 16 + u)], 'gold', form='flat', bias=0.25, rim=False, edge=False)
    # face
    eyes(s, CX + 3, 41 + u, blink, iris='#2a1850')
    for k in range(3):
        s.tone_px(CX + 2 + k, 38 + u, 'hairL', 1)
        s.tone_px(CX + 9 + k, 38 + u, 'hairL', 1)
    blush(s, CX + 1, 47 + u)
    blush(s, CX + 10, 47 + u)
    s.tone_px(CX + 6, 49 + u, 'skin', 1)
    s.tone_px(CX + 7, 50 + u, 'skin', 0)
    s.tone_px(CX + 8, 49 + u, 'skin', 1)
    # staff in the front hand, crystal on top in a claw
    s.rect(CX + 17, 22 + u, 3, 78 - u, 'wood', form='cyl')
    s.poly([(CX + 13, 14 + u), (CX + 16, 20 + u), (CX + 18.5, 24 + u), (CX + 21, 20 + u), (CX + 24, 14 + u), (CX + 22, 21 + u), (CX + 18.5, 26 + u), (CX + 15, 21 + u)], 'gold', form='cyl')
    s.poly([(CX + 18.5, 6 + u), (CX + 23, 13 + u), (CX + 18.5, 21 + u), (CX + 14, 13 + u)], 'orb', form='sphere', bias=0.1)
    s.cap(CX + 7, 58 + u, CX + 14, 66 + u, 4.2, 'purple')
    s.ell(CX + 17.5, 66 + u, 3, 3, 'skin')
    s.ell(CX + 12.5, 66 + u, 4, 3.5, 'violet', bias=0.05)
    return s, {'glint': (CX + 18, 9), 'orb': (CX + 18, 13)}


HEROES = [warrior, knight, rogue, arcanist]


def build():
    sheet = Image.new('RGBA', (FW * 8, FH * len(HEROES)), (0, 0, 0, 0))
    meta = []
    for r, fn in enumerate(HEROES):
        info = None
        for c in range(8):
            s, info_c = fn(c % 4, c >= 4)
            if c == 0:
                info = info_c
            sheet.paste(s.render(), (c * FW, r * FH))
        meta.append(info)
    return sheet, meta


if __name__ == '__main__':
    sheet, meta = build()
    OUT.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(OUT, optimize=True)
    if '--preview' in sys.argv:
        bg = Image.new('RGBA', sheet.size, (120, 70, 110, 255))
        bg.alpha_composite(sheet)
        bg.resize((sheet.width * 5, sheet.height * 5), Image.NEAREST).save(OUT.with_name('splash-heroes-preview.png'))
    # weapon glints / crystal centre (sprite pixels): keep src/intro.ts PARTY_GLINTS and ORB in step
    print(OUT, sheet.size, json.dumps(meta))
