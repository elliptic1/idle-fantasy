"""Launcher + web icons from app-icon concept S1: the new-game splash/title screen as an icon. The splash
sky (public/title/title-sky-180x320.png, top square at 3x) behind the splash sword with its dithered cyan
glow and sparkles, using the B2 bigger hilt (longer grip recoloured to the splash's maroon/red wrap,
bigger gold pommel) so the hilt reads at launcher size.

Source: docs/brand/app-icon-sword/concept-S1-adaptive-{foreground,background}-432.png and
concept-S1-play-512.png (made by docs/brand/app-icon-sword/s1/make_s1.py). Writes:
  android/app/src/main/res/mipmap-<dpi>/ic_launcher_{foreground,background,monochrome}.png  (108dp)
  android/app/src/main/res/mipmap-<dpi>/ic_launcher{,_round}.png                          (48dp legacy)
  public/icon-512.png, public/icon-192.png, public/apple-touch-icon.png
  docs/brand/app-icon-sword/concept-S1-applied-preview.png (circle + squircle masks, 512 icon)
Then run tools/dev-badge.py so the debug build keeps its DEV badge on the new icon.
"""
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'docs/brand/app-icon-sword'
RES = ROOT / 'android/app/src/main/res'
DPI = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}

fg = Image.open(SRC / 'concept-S1-adaptive-foreground-432.png').convert('RGBA')
bg = Image.open(SRC / 'concept-S1-adaptive-background-432.png').convert('RGBA')
play = Image.open(SRC / 'concept-S1-play-512.png').convert('RGBA')
assert fg.size == bg.size == (432, 432) and play.size == (512, 512)

# Safe zone: everything drawn in the foreground must sit inside the 66dp circle (r = 132px at 432).
a = fg.getchannel('A').load()
far = max(((x - 216) ** 2 + (y - 216) ** 2) ** 0.5 for y in range(432) for x in range(432) if a[x, y] > 8)
assert far <= 132, f'foreground leaves the 66dp safe zone ({far:.1f}px > 132)'

# Monochrome (themed icons): the foreground's shape in white.
mono = Image.new('RGBA', fg.size, (255, 255, 255, 0))
mono.putalpha(fg.getchannel('A'))

full = bg.copy()
full.alpha_composite(fg)
# Legacy icons show the 72dp visible area of the 108dp adaptive canvas.
visible = full.crop((72, 72, 360, 360))


def rounded(im: Image.Image, radius: float) -> Image.Image:
    m = Image.new('L', im.size, 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, im.width - 1, im.height - 1], radius=radius * im.width, fill=255)
    out = im.copy()
    out.putalpha(m)
    return out


def circle(im: Image.Image) -> Image.Image:
    m = Image.new('L', im.size, 0)
    ImageDraw.Draw(m).ellipse([0, 0, im.width - 1, im.height - 1], fill=255)
    out = im.copy()
    out.putalpha(m)
    return out


def scale(im: Image.Image, n: int) -> Image.Image:
    return im if im.width == n else im.resize((n, n), Image.LANCZOS)


for d, k in DPI.items():
    folder = RES / f'mipmap-{d}'
    a108, a48 = round(108 * k), round(48 * k)
    scale(fg, a108).save(folder / 'ic_launcher_foreground.png')
    scale(bg, a108).save(folder / 'ic_launcher_background.png')
    scale(mono, a108).save(folder / 'ic_launcher_monochrome.png')
    hi = visible.resize((a48 * 4, a48 * 4), Image.LANCZOS)
    rounded(hi, 0.12).resize((a48, a48), Image.LANCZOS).save(folder / 'ic_launcher.png')
    circle(hi).resize((a48, a48), Image.LANCZOS).save(folder / 'ic_launcher_round.png')

play.convert('RGB').save(ROOT / 'public/icon-512.png')
play.resize((192, 192), Image.LANCZOS).convert('RGB').save(ROOT / 'public/icon-192.png')
play.resize((180, 180), Image.LANCZOS).convert('RGB').save(ROOT / 'public/apple-touch-icon.png')

# Preview: adaptive composite under circle and squircle masks at 192/96/48, plus the 512 icon.
def squircle(im: Image.Image) -> Image.Image:
    n = im.width
    m = Image.new('L', (n, n), 0)
    px = m.load()
    for y in range(n):
        for x in range(n):
            u, v = (2 * x + 1) / n - 1, (2 * y + 1) / n - 1
            if abs(u) ** 4 + abs(v) ** 4 <= 1:
                px[x, y] = 255
    out = im.copy()
    out.putalpha(m)
    return out

sheet = Image.new('RGBA', (512 + 3 * 220 + 40, 520), (30, 30, 40, 255))
sheet.alpha_composite(play, (10, 4))
x = 540
for size in (192, 96, 48):
    v = visible.resize((size, size), Image.LANCZOS)
    sheet.alpha_composite(circle(v), (x, 20))
    sheet.alpha_composite(squircle(v), (x, 260))
    x += 220
sheet.save(SRC / 'concept-S1-applied-preview.png')
print(f'safe zone ok ({far:.1f}px <= 132); wrote mipmaps for {", ".join(DPI)}, web icons and the preview')
