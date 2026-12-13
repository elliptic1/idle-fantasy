#!/usr/bin/env python3
"""Build src/ui/fonts/idle-digits.woff2 and idle-digits-bold.woff2: clearer digits for the pixel UI.

Pixelify Sans draws 9 and 5 so close to S that "Walked on 98,386 tiles" read as "S" (Todd, t372u),
its 0 is the same box as O, and its 8 is close to B. These faces carry only 0-9, drawn on
Pixelify's own 5x7 pixel grid (same units, baseline, cap height and side bearings), and theme.css
lists them first with unicode-range U+0030-0039, so every number in the game uses them and every
letter stays Pixelify. Bold doubles each stroke one pixel to the right, like Pixelify's bold.

  9: closed top loop, flat right side, hooked tail (never an S)
  5: flat top bar and a square shoulder (S is round on both sides)
  0: slashed (O stays round and empty)
  8: pinched waist, round top and bottom (B has a flat left side)
  6: open top hook, closed bottom loop (the 9 turned over)

Regenerate (needs fonttools + brotli, e.g. in a venv):
  python3 -m venv /tmp/v && /tmp/v/bin/pip install fonttools brotli
  /tmp/v/bin/python tools/pixel-digits.py
"""
from pathlib import Path
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

UNIT = 93          # font units per pixel (Pixelify Sans digits: 5 px = 465 units wide)
BASE = -12         # Pixelify's baseline overshoot
SIDE = 60          # left side bearing, like Pixelify's digits
ADV = 586          # Pixelify's digit advance (regular): numbers keep their width, nothing reflows
ADV_BOLD = 603     # and in bold
ADV_ONE, ADV_ONE_BOLD = 404, 426   # Pixelify's narrow 1

# Rows top to bottom; the last row sits on the baseline. 'X' = ink.
DIGITS = {
    '0': ['.XXX.', 'X...X', 'X..XX', 'X.X.X', 'XX..X', 'X...X', '.XXX.'],
    '1': ['.X.', 'XX.', '.X.', '.X.', '.X.', '.X.', 'XXX'],   # narrow, like Pixelify's 1
    '2': ['.XXX.', 'X...X', '....X', '...X.', '..X..', '.X...', 'XXXXX'],
    '3': ['XXXX.', '....X', '....X', '.XXX.', '....X', '....X', 'XXXX.'],
    '4': ['...X.', '..XX.', '.X.X.', 'X..X.', 'XXXXX', '...X.', '...X.'],
    '5': ['XXXXX', 'X....', 'XXXX.', '....X', '....X', '....X', 'XXXX.'],
    '6': ['..XX.', '.X...', 'X....', 'XXXX.', 'X...X', 'X...X', '.XXX.'],
    '7': ['XXXXX', '....X', '...X.', '..X..', '..X..', '..X..', '..X..'],
    '8': ['.XXX.', 'X...X', 'X...X', '.XXX.', 'X...X', 'X...X', '.XXX.'],
    '9': ['.XXX.', 'X...X', 'X...X', '.XXXX', '....X', '...X.', '.XX..'],
}


def bolden(rows):
    """Pixelify-style bold: each ink pixel also inks the pixel to its right (one column wider)."""
    out = []
    for row in rows:
        r = row + '.'
        out.append(''.join('X' if r[i] == 'X' or (i > 0 and r[i - 1] == 'X') else '.' for i in range(len(r))))
    return out


def glyph(rows, unit):
    pen = TTGlyphPen(None)
    h = len(rows)
    for y, row in enumerate(rows):
        x = 0
        while x < len(row):
            if row[x] != 'X':
                x += 1
                continue
            s = x
            while x < len(row) and row[x] == 'X':
                x += 1
            # One rectangle per horizontal run (fewer contours, no seams between pixels).
            x0, x1 = SIDE + s * unit, SIDE + x * unit
            y0 = BASE + (h - 1 - y) * 92
            pen.moveTo((x0, y0)); pen.lineTo((x0, y0 + 92)); pen.lineTo((x1, y0 + 92)); pen.lineTo((x1, y0)); pen.closePath()
    return pen.glyph()


def build(bold):
    names = ['.notdef'] + [f'digit{c}' for c in DIGITS]
    fb = FontBuilder(1000, isTTF=True)
    fb.setupGlyphOrder(names)
    fb.setupCharacterMap({ord(c): f'digit{c}' for c in DIGITS})
    glyphs, metrics = {'.notdef': TTGlyphPen(None).glyph()}, {'.notdef': (500, 0)}
    for c, rows in DIGITS.items():
        # Bold: 6 px of ink in Pixelify's bold advance (a hair narrower pixels so it still fits).
        r = bolden(rows) if bold else rows
        unit = (ADV_BOLD - 2 * SIDE) // 6 if bold else UNIT
        glyphs[f'digit{c}'] = glyph(r, unit)
        adv = (ADV_ONE_BOLD if bold else ADV_ONE) if c == '1' else (ADV_BOLD if bold else ADV)
        metrics[f'digit{c}'] = (adv, SIDE)
    fb.setupGlyf(glyphs)
    fb.setupHorizontalMetrics(metrics)
    fb.setupHorizontalHeader(ascent=920, descent=-280)
    style = 'Bold' if bold else 'Regular'
    fb.setupNameTable({'familyName': 'Idle Digits', 'styleName': style})
    fb.setupOS2(sTypoAscender=920, sTypoDescender=-280, usWinAscent=922, usWinDescent=289, sCapHeight=632,
                usWeightClass=700 if bold else 400)
    fb.setupPost()
    out = Path(__file__).resolve().parent.parent / 'src' / 'ui' / 'fonts' / f"idle-digits{'-bold' if bold else ''}.woff2"
    out.parent.mkdir(parents=True, exist_ok=True)
    fb.font.flavor = 'woff2'
    fb.save(str(out))
    print(out, out.stat().st_size, 'bytes')


if __name__ == '__main__':
    build(False)
    build(True)
