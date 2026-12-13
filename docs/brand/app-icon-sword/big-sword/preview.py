"""Preview + comparison sheets for the big-sword icon variants, beside the current S1 icon.

Usage: python3 docs/brand/app-icon-sword/big-sword/preview.py [out_dir]
Writes into this folder (and out_dir, if given):
  concept-big-sword-preview.png  chosen icon large (Play 512 + adaptive composite), its circle / squircle / rounded-square
                                 masks, the monochrome (themed) icon, and every variant
  concept-big-sword-compare.png  each variant and S1 at 48, 96 and 192 px, circle and squircle masks
"""
import sys
import shutil
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
BRAND = HERE.parent
sys.path.insert(0, str(HERE))
from make_big_sword import VARIANTS, CHOSEN  # noqa: E402

BG = (30, 30, 40, 255)


def font(n):
    for p in ('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', '/usr/share/fonts/TTF/DejaVuSans-Bold.ttf'):
        if Path(p).exists():
            return ImageFont.truetype(p, n)
    return ImageFont.load_default()


def visible(prefix):
    fg = Image.open(BRAND / f'{prefix}-adaptive-foreground-432.png').convert('RGBA')
    bg = Image.open(BRAND / f'{prefix}-adaptive-background-432.png').convert('RGBA')
    full = bg.copy()
    full.alpha_composite(fg)
    return full.crop((72, 72, 360, 360))


def mask(im, kind):
    n = im.width
    big = 4 * n
    m = Image.new('L', (big, big), 0)
    if kind == 'circle':
        ImageDraw.Draw(m).ellipse([0, 0, big - 1, big - 1], fill=255)
    elif kind == 'rounded':
        ImageDraw.Draw(m).rounded_rectangle([0, 0, big - 1, big - 1], radius=0.2 * big, fill=255)
    else:  # squircle (superellipse n=4, Pixel / One UI style)
        yy, xx = np.mgrid[0:big, 0:big]
        uu, vv = (2 * xx + 1) / big - 1, (2 * yy + 1) / big - 1
        m = Image.fromarray(((np.abs(uu) ** 4 + np.abs(vv) ** 4) <= 1).astype(np.uint8) * 255)
    out = im.copy()
    out.putalpha(m.resize((n, n), Image.LANCZOS))
    return out


def at(im, size):
    # downscale through the full-size icon, as a launcher would
    return im.resize((size, size), Image.LANCZOS)


ENTRIES = [('S1 (current)', 'concept-S1')] + [(f'Variant {v} ({VARIANTS[v]["style"]}, {VARIANTS[v]["pal"]})'
                                                + (' - chosen' if v == CHOSEN else ''), f'big-sword/variant-{v}')
                                               for v in VARIANTS]


def compare():
    row_h = 2 * 200 + 50
    sheet = Image.new('RGBA', (230 + 3 * 210 + 60, 60 + len(ENTRIES) * row_h), BG)
    d = ImageDraw.Draw(sheet)
    d.text((20, 15), 'Launcher icon at 48 / 96 / 192 px (72dp visible area of the adaptive layers)',
           font=font(20), fill=(230, 230, 240))
    y = 60
    for name, prefix in ENTRIES:
        v = visible(prefix)
        d.text((20, y + 6), name, font=font(20), fill=(255, 220, 140) if 'chosen' in name else (230, 230, 240))
        for r, kind in enumerate(('circle', 'squircle')):
            x = 230
            yy = y + 40 + r * 200
            d.text((20, yy + 80), kind, font=font(18), fill=(170, 170, 190))
            for size in (48, 96, 192):
                sheet.alpha_composite(mask(at(v, size), kind), (x + (192 - size) // 2, yy + (192 - size) // 2))
                x += 210
        y += row_h
    return sheet


def preview():
    chosen = f'big-sword/variant-{CHOSEN}'
    play = Image.open(BRAND / f'{chosen}-play-512.png').convert('RGBA')
    v = visible(chosen)
    mono = Image.open(BRAND / f'{chosen}-adaptive-monochrome-432.png').convert('RGBA').crop((72, 72, 360, 360))
    W = 20 + 512 + 20 + 3 * 300 + 20
    H = 60 + 512 + 40
    sheet = Image.new('RGBA', (W, H), BG)
    d = ImageDraw.Draw(sheet)
    d.text((20, 15), f'Big sword icon: variant {CHOSEN} ({VARIANTS[CHOSEN]["style"]}, {VARIANTS[CHOSEN]["pal"]})',
           font=font(24), fill=(255, 220, 140))
    sheet.alpha_composite(play, (20, 60))
    d.text((20, 60 + 512 + 6), 'Play 512 (opaque)', font=font(16), fill=(200, 200, 210))
    x = 20 + 512 + 20
    for kind in ('circle', 'squircle', 'rounded'):
        sheet.alpha_composite(mask(v, kind), (x, 60))
        d.text((x, 60 + 288 + 6), f'adaptive, {kind} mask', font=font(16), fill=(200, 200, 210))
        x += 300
    # themed (monochrome) icon on a tinted plate, as Android 13 shows it
    plate = Image.new('RGBA', (288, 288), (40, 60, 52, 255))
    tint = Image.new('RGBA', (288, 288), (190, 240, 215, 255))
    tint.putalpha(mono.getchannel('A'))
    plate.alpha_composite(tint)
    sheet.alpha_composite(mask(plate, 'circle').resize((180, 180), Image.LANCZOS), (20 + 512 + 20, 60 + 330))
    d.text((20 + 512 + 20, 60 + 330 + 186), 'themed (monochrome)', font=font(16), fill=(200, 200, 210))
    # all variants, Play 512 at 180
    x = 20 + 512 + 20 + 220
    for vv in VARIANTS:
        p = Image.open(HERE / f'variant-{vv}-play-512.png').convert('RGBA').resize((180, 180), Image.LANCZOS)
        sheet.alpha_composite(mask(p, 'rounded'), (x, 60 + 330))
        d.text((x, 60 + 330 + 186), f'variant {vv}' + (' (chosen)' if vv == CHOSEN else ''), font=font(16),
               fill=(200, 200, 210))
        x += 200
    return sheet


if __name__ == '__main__':
    out = Path(sys.argv[1]) if len(sys.argv) > 1 else None
    c, p = compare(), preview()
    c.save(HERE / 'concept-big-sword-compare.png')
    p.save(HERE / 'concept-big-sword-preview.png')
    if out:
        out.mkdir(parents=True, exist_ok=True)
        shutil.copy(HERE / 'concept-big-sword-compare.png', out)
        shutil.copy(HERE / 'concept-big-sword-preview.png', out)
        shutil.copy(HERE / 'concept-big-sword-play-512.png', out)
    print('wrote preview + compare sheets')
