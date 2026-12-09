#!/usr/bin/env python3
"""Splash party, bigger and more detailed (t420u).

Builds public/title/party-run-sheet-hd.png from public/title/party-run-sheet.png (2 run frames x 4
heroes, 22x24 each): every frame grows 1.5x on the splash's own pixel grid (Scale3x, then a 2:1
mode downsample so edges stay smooth and pixels stay the scene's size), gets a clean 1-pixel dark
outline, and a shading pass: a lit top-left rim, a shaded bottom-right rim and a darker band
under the outline, so forms read as rounded instead of flat.

    python3 tools/splash-party.py            # writes the HD sheet (33x36 frames)
"""
from collections import Counter
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'public/title/party-run-sheet.png'
OUT = ROOT / 'public/title/party-run-sheet-hd.png'
FW, FH = 22, 24
OUTLINE = (23, 15, 40, 255)


def lum(c):
    return 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]


def is_dark(c):
    return c[3] > 0 and lum(c) < 48


def scale3x(px, w, h):
    get = lambda x, y: px[min(w - 1, max(0, x)), min(h - 1, max(0, y))]
    out = [[None] * (w * 3) for _ in range(h * 3)]
    for y in range(h):
        for x in range(w):
            A, B, C = get(x - 1, y - 1), get(x, y - 1), get(x + 1, y - 1)
            D, E, F = get(x - 1, y), get(x, y), get(x + 1, y)
            G, H, I = get(x - 1, y + 1), get(x, y + 1), get(x + 1, y + 1)
            if B != H and D != F:
                e = [D if D == B else E,
                     B if (D == B and E != C) or (B == F and E != A) else E,
                     F if B == F else E,
                     D if (D == B and E != G) or (D == H and E != A) else E,
                     E,
                     F if (B == F and E != I) or (H == F and E != C) else E,
                     D if D == H else E,
                     H if (D == H and E != I) or (H == F and E != G) else E,
                     F if H == F else E]
            else:
                e = [E] * 9
            for k in range(9):
                out[y * 3 + k // 3][x * 3 + k % 3] = e[k]
    return out


def down2(grid):
    h, w = len(grid) // 2, len(grid[0]) // 2
    out = [[None] * w for _ in range(h)]
    for y in range(h):
        for x in range(w):
            block = [grid[y * 2][x * 2], grid[y * 2][x * 2 + 1], grid[y * 2 + 1][x * 2], grid[y * 2 + 1][x * 2 + 1]]
            opaque = [c for c in block if c[3] > 0]
            if len(opaque) < 2:
                out[y][x] = (0, 0, 0, 0)
                continue
            # Most common colour; on a tie keep the darker one (outlines and eyes survive).
            n = Counter(opaque).most_common()
            best = n[0][1]
            ties = [c for c, k in n if k == best]
            out[y][x] = min(ties, key=lum)
    return out


def keep_features(px, w, h, grid):
    """Re-stamp 1-pixel interior details (eyes, buckles) the downsample can drop."""
    at = lambda x, y: px[x, y] if 0 <= x < w and 0 <= y < h else (0, 0, 0, 0)
    for y in range(h):
        for x in range(w):
            c = at(x, y)
            if c[3] == 0:
                continue
            ns = [at(x + dx, y + dy) for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))]
            if not all(n[3] > 0 for n in ns):
                continue
            if sum(1 for n in ns if n != c) < 3:
                continue
            gx, gy = min(len(grid[0]) - 1, int(x * 1.5 + 0.75)), min(len(grid) - 1, int(y * 1.5 + 0.75))
            grid[gy][gx] = c
    return grid


def shade(c, k):
    return tuple(max(0, min(255, round(v * k))) for v in c[:3]) + (c[3],)


def lighten(c, t):
    return tuple(round(v + (255 - v) * t) for v in c[:3]) + (c[3],)


def detail(grid):
    h, w = len(grid), len(grid[0])
    at = lambda x, y: grid[y][x] if 0 <= x < w and 0 <= y < h else (0, 0, 0, 0)
    # 1) a clean outline outside every opaque, non-dark edge pixel
    out = [row[:] for row in grid]
    for y in range(h):
        for x in range(w):
            if at(x, y)[3] == 0 and any(at(x + dx, y + dy)[3] > 0 and not is_dark(at(x + dx, y + dy)) for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                out[y][x] = OUTLINE
    grid = out
    out = [row[:] for row in grid]
    edge = lambda c: c[3] == 0 or is_dark(c)
    # 2) rim light top-left, rim shade bottom-right, so each form reads as rounded
    for y in range(h):
        for x in range(w):
            c = at(x, y)
            if c[3] == 0 or is_dark(c):
                continue
            up, left, down, right = at(x, y - 1), at(x - 1, y), at(x, y + 1), at(x + 1, y)
            if edge(up) and edge(left):
                out[y][x] = lighten(c, 0.35)
            elif edge(up) or edge(left):
                out[y][x] = lighten(c, 0.18)
            elif edge(down) and edge(right):
                out[y][x] = shade(c, 0.70)
            elif edge(down) or edge(right):
                out[y][x] = shade(c, 0.82)
    return out


def main():
    src = Image.open(SRC).convert('RGBA')
    cols, rows = src.width // FW, src.height // FH
    ow, oh = FW * 3 // 2, FH * 3 // 2
    sheet = Image.new('RGBA', (cols * ow, rows * oh), (0, 0, 0, 0))
    for r in range(rows):
        for c in range(cols):
            fr = src.crop((c * FW, r * FH, (c + 1) * FW, (r + 1) * FH))
            px = fr.load()
            g = detail(keep_features(px, FW, FH, down2(scale3x(px, FW, FH))))
            img = Image.new('RGBA', (ow, oh))
            img.putdata([p for row in g for p in row])
            sheet.paste(img, (c * ow, r * oh))
    sheet.save(OUT)
    print(f'{OUT.relative_to(ROOT)}: {sheet.width}x{sheet.height} ({ow}x{oh} frames)')


if __name__ == '__main__':
    main()
