"""Debug-variant launcher icons: the release icon plus a small pixel "DEV" badge.

Reads android/app/src/main/res/mipmap-*/ic_launcher{,_round,_foreground}.png and writes the
badged copies to android/app/src/debug/res/ (which overrides main for the debug build only),
so the side-by-side dev install is easy to tell apart from the Play build. Background and
monochrome layers are not overridden. Re-run after replacing the release icon:
    python3 tools/dev-badge.py
"""
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
MAIN = ROOT / 'android/app/src/main/res'
DEBUG = ROOT / 'android/app/src/debug/res'
GLYPHS = {  # 3x5 pixel font
    'D': ['110', '101', '101', '101', '110'],
    'E': ['111', '100', '110', '100', '111'],
    'V': ['101', '101', '101', '101', '010'],
}
INK, FILL, TEXT = (20, 14, 30, 255), (255, 138, 40, 255), (255, 248, 230, 255)


def badge(im: Image.Image, cx: float, cy: float, unit: int) -> Image.Image:
    """Draw a pill with DEV centred at (cx, cy) (fractions of the size), letter pixel = unit px."""
    im = im.convert('RGBA')
    w, h = (3 * 4 - 1 + 4) * unit, (5 + 4) * unit          # text 11x5 + 2px padding each side
    x0, y0 = round(im.width * cx - w / 2), round(im.height * cy - h / 2)
    d = ImageDraw.Draw(im)
    d.rectangle([x0 - unit, y0 - unit, x0 + w + unit - 1, y0 + h + unit - 1], fill=INK)
    d.rectangle([x0, y0, x0 + w - 1, y0 + h - 1], fill=FILL)
    for i, ch in enumerate('DEV'):
        for r, row in enumerate(GLYPHS[ch]):
            for c, bit in enumerate(row):
                if bit == '1':
                    px, py = x0 + (2 + i * 4 + c) * unit, y0 + (2 + r) * unit
                    d.rectangle([px, py, px + unit - 1, py + unit - 1], fill=TEXT)
    return im


for folder in sorted(MAIN.glob('mipmap-*dpi')):
    out = DEBUG / folder.name
    out.mkdir(parents=True, exist_ok=True)
    for name, (cx, cy, k) in {
        # On the middle of the blade, so the hilt (crossguard, grip, pommel) stays visible (big-sword icon: centre of the diagonal blade).
        'ic_launcher.png': (0.5, 0.44, 48),             # legacy square
        'ic_launcher_round.png': (0.5, 0.44, 48),
        'ic_launcher_foreground.png': (0.5, 0.47, 108),  # adaptive: inside the 66/108 safe zone
    }.items():
        src = folder / name
        if not src.exists():
            continue
        im = Image.open(src)
        unit = max(1, round(im.width / k))               # 1 dp per letter pixel
        badge(im, cx, cy, unit).save(out / name, optimize=True)
        print(out / name, im.size)
