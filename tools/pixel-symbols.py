#!/usr/bin/env python3
"""Build src/ui/fonts/idle-symbols.woff2: the symbols the UI text uses that Pixelify Sans lacks
(arrows, stars, check marks, quest glyphs), drawn on Pixelify's pixel grid so they sit on the
same baseline and cap height. theme.css lists it right after Pixelify Sans, so each missing
glyph falls back to this font instead of a smooth system font.

Regenerate (needs fonttools + brotli, e.g. in a venv):
  python3 -m venv /tmp/v && /tmp/v/bin/pip install fonttools brotli
  /tmp/v/bin/python tools/pixel-symbols.py
"""
from pathlib import Path
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

UNIT = 92          # font units per pixel (Pixelify Sans: cap height 7 px of ~92 units)
BASE = -12         # Pixelify's baseline overshoot
SIDE = 60          # left side bearing, like Pixelify's letters

# Rows top to bottom; the last row sits on the baseline. 'X' = ink.
GLYPHS = {
    '✦': ['...X...', '...X...', '..XXX..', 'XXXXXXX', '..XXX..', '...X...', '...X...'],
    '★': ['...X...', '..XXX..', 'XXXXXXX', '.XXXXX.', '..XXX..', '.XX.XX.', '.X...X.'],
    '◆': ['...X...', '..XXX..', '.XXXXX.', 'XXXXXXX', '.XXXXX.', '..XXX..', '...X...'],
    '❖': ['...X...', '..X.X..', '.X.X.X.', 'X.XXX.X', '.X.X.X.', '..X.X..', '...X...'],
    '✓': ['......X', '.....XX', '....XX.', 'X..XX..', 'XXXX...', '.XX....', '.......'],
    '⚑': ['XXXXX..', 'XXXXXXX', 'XXXXXXX', 'X..XXXX', 'X......', 'X......', 'X......'],
    '☀': ['X..X..X', '.X...X.', '..XXX..', 'XXXXXXX', '..XXX..', '.X...X.', 'X..X..X'],
    '❧': ['..XX...', '.X..X..', '.X.XXX.', '..XXXXX', '...XXX.', '..X....', '.X.....'],
    '✉': ['XXXXXXX', 'XX...XX', 'X.X.X.X', 'X..X..X', 'X.....X', 'X.....X', 'XXXXXXX'],
    '▸': ['.....', 'X....', 'XX...', 'XXX..', 'XX...', 'X....', '.....'],
    '▶': ['X.....', 'XX....', 'XXX...', 'XXXX..', 'XXX...', 'XX....', 'X.....'],
    '◀': ['.....X', '....XX', '...XXX', '..XXXX', '...XXX', '....XX', '.....X'],
    '▼': ['.......', 'XXXXXXX', '.XXXXX.', '..XXX..', '...X...', '.......', '.......'],
    '→': ['.......', '....X..', '.....X.', 'XXXXXXX', '.....X.', '....X..', '.......'],
    '←': ['.......', '..X....', '.X.....', 'XXXXXXX', '.X.....', '..X....', '.......'],
    '➜': ['....X..', '....XX.', 'XXXXXXX', 'XXXXXXX', '....XX.', '....X..', '.......'],
    '↗': ['..XXXXX', '....XXX', '...X.XX', '..X...X', '.X.....', 'X......', '.......'],
    '≈': ['.......', '.XX...X', 'X..XXX.', '.......', '.XX...X', 'X..XXX.', '.......'],
    '≤': ['....XX', '..XX..', 'XX....', '..XX..', '....XX', '......', 'XXXXXX'],
    '●': ['.......', '..XXX..', '.XXXXX.', '.XXXXX.', '.XXXXX.', '..XXX..', '.......'],
    '∞': ['.......', '.......', '.XX.XX.', 'X..X..X', '.XX.XX.', '.......', '.......'],
    '⚒': ['XXX.XXX', 'XXX.XXX', '.X...X.', '..X.X..', '...X...', '..X.X..', '.X...X.'],
    '◈': ['...X...', '..X.X..', '.X.X.X.', 'X.XXX.X', '.X.X.X.', '..X.X..', '...X...'],
    '◎': ['..XXX..', '.X...X.', 'X..X..X', 'X.XXX.X', 'X..X..X', '.X...X.', '..XXX..'],
}


def glyph(rows):
    pen = TTGlyphPen(None)
    h = len(rows)
    for y, row in enumerate(rows):
        for x, c in enumerate(row):
            if c != 'X':
                continue
            x0 = SIDE + x * UNIT
            y0 = BASE + (h - 1 - y) * UNIT
            pen.moveTo((x0, y0)); pen.lineTo((x0, y0 + UNIT)); pen.lineTo((x0 + UNIT, y0 + UNIT)); pen.lineTo((x0 + UNIT, y0)); pen.closePath()
    return pen.glyph(), SIDE * 2 + len(rows[0]) * UNIT


def main():
    names = ['.notdef'] + [f'u{ord(c):04X}' for c in GLYPHS]
    fb = FontBuilder(1000, isTTF=True)
    fb.setupGlyphOrder(names)
    fb.setupCharacterMap({ord(c): f'u{ord(c):04X}' for c in GLYPHS})
    empty = TTGlyphPen(None).glyph()
    glyphs, metrics = {'.notdef': empty}, {'.notdef': (500, 0)}
    for c, rows in GLYPHS.items():
        g, adv = glyph(rows)
        glyphs[f'u{ord(c):04X}'] = g
        metrics[f'u{ord(c):04X}'] = (adv, SIDE)
    fb.setupGlyf(glyphs)
    fb.setupHorizontalMetrics(metrics)
    fb.setupHorizontalHeader(ascent=920, descent=-280)
    fb.setupNameTable({'familyName': 'Idle Symbols', 'styleName': 'Regular'})
    fb.setupOS2(sTypoAscender=920, sTypoDescender=-280, usWinAscent=922, usWinDescent=289, sCapHeight=632)
    fb.setupPost()
    out = Path(__file__).resolve().parent.parent / 'src' / 'ui' / 'fonts' / 'idle-symbols.woff2'
    out.parent.mkdir(parents=True, exist_ok=True)
    fb.font.flavor = 'woff2'
    fb.save(str(out))
    print(out, out.stat().st_size, 'bytes')


if __name__ == '__main__':
    main()
