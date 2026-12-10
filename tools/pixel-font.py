#!/usr/bin/env python3
"""Build src/ui/fonts/idle-pixel.woff2 and idle-pixel-bold.woff2: the pixel title face.

Idle Pixel is Pixelify Sans (OFL 1.1, (c) 2021 The Pixelify Sans Project Authors, bundled via
@fontsource/pixelify-sans) with two fixes Todd asked for on his phone (2026-12-10, "The e and the
fi look bad"):

  * No ligatures. Pixelify's `liga` swaps f+i / f+l / f+f for joined glyphs that read as a capital
    A ("Outfit dyes" showed as "OutAt dyes"). CSS can switch them off for DOM text, but canvas text
    (world labels, title cards, treasure notes) has no such switch, so the feature is emptied here.
  * A clean lowercase e. Pixelify's e is a c with a short bar floating inside it (the bar never
    meets the right stem), and in bold its two counters are only ~35 units tall: under a pixel at
    title sizes, so "Purple Gems" smeared into blobs. This e is the classic pixel e on Pixelify's
    own grid (same outer box, corner notches and stems as its o), the bar joined to the right stem:

        .XXX.
        X...X
        XXXXX
        X....
        .XXX.

Everything else (metrics, kerning, other glyphs) is Pixelify's, so nothing reflows.

Regenerate (needs fonttools + brotli, e.g. in a venv):
  python3 -m venv /tmp/v && /tmp/v/bin/pip install fonttools brotli
  /tmp/v/bin/python tools/pixel-font.py
"""
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.pens.ttGlyphPen import TTGlyphPen

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'node_modules/@fontsource/pixelify-sans/files'
OUT = ROOT / 'src/ui/fonts'
FAMILY = 'Idle Pixel'
NO_LIGATURES = ('liga', 'clig', 'dlig', 'rlig')

# Per weight: the e's outline on Pixelify's grid. x: outer left, corner notch, stem inner (left),
# stem inner (right), corner notch, outer right. y: baseline overshoot, bottom notch, bottom stroke
# top, crossbar bottom, crossbar top, top stroke bottom, top notch, x-height. Outer box, notches and
# stems are the o's; the bold strokes are trimmed a little so both counters stay open (~84 units).
E_GRID = {
    400: dict(x=(60, 151, 161, 423, 433, 525), y=(-12, 78, 88, 169, 270, 350, 359, 450)),
    700: dict(x=(61, 149, 188, 414, 453, 542), y=(-11, 74, 99, 183, 273, 357, 381, 467)),
}


def draw_e(weight):
    (L, a, li, ri, rn, R) = E_GRID[weight]['x']
    (B, n1, i1, c0, c1, i2, n2, T) = E_GRID[weight]['y']
    pen = TTGlyphPen(None)
    # Outer contour (clockwise): up the left, over the top, down the right stem to the crossbar,
    # back along the bar's underside, then the bottom stroke (open to the right, like an e).
    outer = [(a, B), (a, n1), (L, n1), (L, n2), (a, n2), (a, T), (rn, T), (rn, n2), (R, n2), (R, c0),
             (li, c0), (li, i1), (rn, i1), (rn, B)]
    # Upper counter (counter-clockwise).
    hole = [(li, c1), (ri, c1), (ri, i2), (li, i2)]
    for contour in (outer, hole):
        pen.moveTo(contour[0])
        for p in contour[1:]:
            pen.lineTo(p)
        pen.closePath()
    return pen.glyph()


def build(weight, out_name):
    f = TTFont(SRC / f'pixelify-sans-latin-{weight}-normal.woff2')
    # No ligatures: keep the feature records (other tables refer to them by index) but empty them.
    for rec in f['GSUB'].table.FeatureList.FeatureRecord:
        if rec.FeatureTag in NO_LIGATURES:
            rec.Feature.LookupListIndex = []
            rec.Feature.LookupCount = 0
    glyf = f['glyf']
    name = f.getBestCmap()[ord('e')]
    g = draw_e(weight)
    g.recalcBounds(glyf)
    glyf[name] = g
    adv, _ = f['hmtx'][name]
    f['hmtx'][name] = (adv, g.xMin)
    style = 'Bold' if weight == 700 else 'Regular'
    names = f['name']
    for rec in list(names.names):
        if rec.nameID in (1, 3, 4, 6, 16, 17):
            names.removeNames(nameID=rec.nameID)
    names.setName(FAMILY, 1, 3, 1, 0x409)
    names.setName(style, 2, 3, 1, 0x409)
    names.setName(f'{FAMILY} {style}; Pixelify Sans without ligatures, clean e', 3, 3, 1, 0x409)
    names.setName(f'{FAMILY} {style}', 4, 3, 1, 0x409)
    names.setName(f'IdlePixel-{style}', 6, 3, 1, 0x409)
    f.flavor = 'woff2'
    f.save(OUT / out_name)
    print(out_name, (OUT / out_name).stat().st_size, 'bytes')


if __name__ == '__main__':
    build(400, 'idle-pixel.woff2')
    build(700, 'idle-pixel-bold.woff2')
