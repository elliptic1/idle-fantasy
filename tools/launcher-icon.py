"""Launcher + web icons from the big-sword icon (docs/brand/app-icon-sword/big-sword/, variant A): one big
pixel-art broadsword on the diagonal (pommel lower-left, tip upper-right) with a wide icy blade, glowing rune
channel and tip glint; gold crossguard and pommel, maroon/red grip. The aura, light rays and sparks are in the
background layer, so the foreground is only the sword (and the themed icon a clean sword silhouette).
Replaces concept S1 (the splash screen as the icon), whose sword was small in a lot of dark sky.

Source: docs/brand/app-icon-sword/big-sword/concept-big-sword-adaptive-{foreground,background,monochrome}-432.png
and concept-big-sword-play-512.png (made by docs/brand/app-icon-sword/big-sword/make_big_sword.py). Writes:
  android/app/src/main/res/mipmap-<dpi>/ic_launcher_{foreground,background,monochrome}.png  (108dp)
  android/app/src/main/res/mipmap-<dpi>/ic_launcher{,_round}.png                          (48dp legacy)
  public/icon-512.png, public/icon-192.png, public/apple-touch-icon.png
  ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png (1024, opaque)
  docs/brand/app-icon-sword/big-sword/concept-big-sword-applied-preview.png (circle + squircle masks, 512 icon)
Then run tools/dev-badge.py so the debug build keeps its DEV badge on the new icon.
"""
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'docs/brand/app-icon-sword/big-sword'
RES = ROOT / 'android/app/src/main/res'
DPI = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}

fg = Image.open(SRC / 'concept-big-sword-adaptive-foreground-432.png').convert('RGBA')
bg = Image.open(SRC / 'concept-big-sword-adaptive-background-432.png').convert('RGBA')
mono_src = Image.open(SRC / 'concept-big-sword-adaptive-monochrome-432.png').convert('RGBA')
play = Image.open(SRC / 'concept-big-sword-play-512.png').convert('RGBA')
assert fg.size == bg.size == mono_src.size == (432, 432) and play.size == (512, 512)

# Safe zone: everything drawn in the foreground must sit inside the 66dp circle (r = 132px at 432).
a = fg.getchannel('A').load()
far = max(((x - 216) ** 2 + (y - 216) ** 2) ** 0.5 for y in range(432) for x in range(432) if a[x, y] > 8)
assert far <= 132, f'foreground leaves the 66dp safe zone ({far:.1f}px > 132)'

# Monochrome (themed icons): the sword's silhouette in white (the foreground without the tip glint).
mono = Image.new('RGBA', fg.size, (255, 255, 255, 0))
mono.putalpha(mono_src.getchannel('A'))
ma = mono.getchannel('A').load()
assert all(ma[x, y] <= 8 or ((x - 216) ** 2 + (y - 216) ** 2) ** 0.5 <= 132 for y in range(432) for x in range(432)), \
    'monochrome leaves the 66dp safe zone'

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
# iOS App Store / home-screen icon: the full-bleed Play art at exactly 2x (nearest keeps the pixels square),
# opaque RGB; iOS applies its own rounded mask.
play.resize((1024, 1024), Image.NEAREST).convert('RGB').save(
    ROOT / 'ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png')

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
sheet.save(SRC / 'concept-big-sword-applied-preview.png')
print(f'safe zone ok ({far:.1f}px <= 132); wrote mipmaps for {", ".join(DPI)}, web icons and the preview')
