"""Render all Idle Fantasy store, launcher and title art (16-bit pass).

    python3 play-assets/render-art.py

Needs only Pillow. Every image is drawn on a small pixel grid by code in
pixelkit.py and enlarged with nearest-neighbour scaling. No AI image tools,
no external fonts, no third-party art.
"""

import json
import sys
from math import pi
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, str(Path(__file__).resolve().parent))
from pixelkit import (INK, NEAREST, PARTY, RAMPS, clouds, glow, hero, lerp, logo, panel,  # noqa: E402
                      planet, rgb, scale, sky, sparkle, sword_grid, text_small)

ASSETS = Path(__file__).resolve().parent
ROOT = ASSETS.parent
OPTIONS = ROOT / "icon-options"
TITLE = ASSETS / "title"
GLOW = "#7ff6ee"
PICK = "sword-forward"


def forged_sword(size, hilt, angle, length, tier="crystal", halo=4):
    """A sword layer (with halo) for one of four visual tiers."""
    tiers = {
        "bronze": dict(blade="bronze", guard="brown", runes=False, blade_w=3.2, guard_w=7, grip=8),
        "steel": dict(blade="steel", guard="bronze", runes=False, blade_w=3.8, guard_w=9, grip=9),
        "gold": dict(blade="gold", guard="amethyst", runes=False, blade_w=4.6, guard_w=11, grip=11),
        "crystal": dict(blade="crystal", guard="gold", runes=True, blade_w=6.5, guard_w=14, grip=15),
    }[tier]
    grid = sword_grid(size, hilt, angle=angle, length=length, **tiers)
    if tier == "bronze":  # plain pommel and no gem on the starter blade
        for y in range(grid.h):
            for x in range(grid.w):
                if grid.mat[y][x] == "ruby":
                    grid.mat[y][x] = "brown"
                    grid.tone[y][x] = None
    blade = grid.render()
    layer = Image.new("RGBA", size)
    if halo:
        colour = {"crystal": GLOW, "gold": "#ffe08a", "steel": "#b8d8ff", "bronze": "#f0b070"}[tier]
        layer.alpha_composite(glow(blade, colour, halo, 0.6 if tier == "crystal" else 0.35))
    layer.alpha_composite(blade)
    return layer, blade


def party(img, horizon, xs, frames=(0, 1, 0, 1), lift=0):
    for name, x, f in zip(PARTY, xs, frames):
        sprite = hero(name, f)
        y = round(horizon(x)) + 3 - sprite.height + lift
        # A soft contact shadow on the path.
        d = ImageDraw.Draw(img)
        for dx in range(-4, 5):
            px = x + dx
            py = round(horizon(px)) + 2
            if 0 <= px < img.width and 0 <= py < img.height:
                base = img.getpixel((px, py))[:3]
                d.point((px, py), lerp(base, (20, 18, 50), 0.45))
        img.alpha_composite(sprite, (x - sprite.width // 2, y))


# --------------------------------------------------------------------------
# Icon variants
# --------------------------------------------------------------------------

def icon_sword_forward(w=128, h=128, ox=0, oy=0):
    """Big glowing crystal blade over the planet's curve; party runs the rim."""
    img = sky(w, h, dawn_y=oy + 96, glow_x=ox + 64, seed=11, stars=0.45)
    for cx, cy, cw in [(ox - 6, oy + 78, 34), (ox + 96, oy + 74, 36), (ox + 12, oy + 88, 26),
                       (ox + 92, oy + 87, 40)]:
        clouds(img, cx, cy, cw, "dusk", seed=cx * 7 + cy)
    horizon = planet(img, ox + 64, oy + 166, 92, 72, seed=11, spin=5.7)
    layer, _ = forged_sword((w, h), (ox + 34, oy + 76), pi / 4, 68)
    img.alpha_composite(layer)
    d = ImageDraw.Draw(img)
    for x, y, r in [(ox + 92, oy + 30, 3), (ox + 30, oy + 44, 2), (ox + 100, oy + 56, 2), (ox + 58, oy + 22, 1)]:
        sparkle(d, x, y, r, "#8ff8f0")
    party(img, horizon, [ox + 58, ox + 72, ox + 86, ox + 100])
    return img


def icon_planet_forward(w=128, h=128, ox=0, oy=0):
    """The whole tiny world with a legendary blade planted in its crown."""
    img = sky(w, h, dawn_y=oy + 128, glow_x=ox + 64, seed=21, stars=0.6)
    horizon = planet(img, ox + 64, oy + 88, 46, 46, seed=9, spin=1.1,
                     light=(-0.6, -0.5, 0.6))
    layer, _ = forged_sword((w, h), (ox + 64, oy + 22), -pi / 2, 30, halo=4)
    img.alpha_composite(layer)
    d = ImageDraw.Draw(img)
    for x, y, r in [(ox + 34, oy + 26, 3), (ox + 96, oy + 34, 2), (ox + 24, oy + 60, 1), (ox + 104, oy + 62, 2)]:
        sparkle(d, x, y, r, "#8ff8f0")
    party(img, horizon, [ox + 34, ox + 46, ox + 82, ox + 94], frames=(0, 1, 1, 0))
    return img


def icon_party_forward():
    """Chunky 64-px composition (8x): four big heroes running the curve under the blade."""
    w = h = 64
    img = sky(w, h, dawn_y=50, glow_x=32, seed=31, stars=0.4)
    clouds(img, -4, 44, 14, "dusk", seed=3)
    clouds(img, 50, 42, 16, "dusk", seed=5)
    horizon = planet(img, 32, 96, 52, 46, seed=11, spin=5.7, trees=False, clouds_on=False)
    # Crystal tier proportions shrunk for this small grid.
    grid = sword_grid((w, h), (17, 33), angle=pi / 4, length=32, blade_w=3.8, guard_w=7, grip=6)
    blade = grid.render()
    img.alpha_composite(glow(blade, GLOW, 3, 0.6))
    img.alpha_composite(blade)
    d = ImageDraw.Draw(img)
    sparkle(d, 50, 9, 2, "#8ff8f0")
    sparkle(d, 12, 14, 1, "#8ff8f0")
    party(img, horizon, [12, 26, 40, 54], frames=(0, 1, 0, 1))
    return img


VARIANTS = {
    "sword-forward": lambda: icon_sword_forward(),
    "planet-forward": lambda: icon_planet_forward(),
    "party-forward": icon_party_forward,
}


def up(img, size):
    """Integer nearest-neighbour upscale, or a box-filtered reduction for small sizes."""
    if size >= img.width and size % img.width == 0:
        return img.resize((size, size), NEAREST)
    return img.resize((size, size), Image.Resampling.BOX)


def contact_sheet(icons):
    sheet = Image.new("RGB", (1120, 640), "#12102a")
    d = ImageDraw.Draw(sheet)
    head = ImageFont.load_default(size=28)
    lab = ImageFont.load_default(size=19)
    small = ImageFont.load_default(size=14)
    d.text((32, 22), "Idle Fantasy / 16-bit icon studies", fill="#fff3c5", font=head)
    for i, (name, art) in enumerate(icons.items()):
        x = 32 + i * 360
        d.rounded_rectangle((x, 74, x + 340, 616), radius=14, fill="#1f1c44")
        d.text((x + 18, 90), name.replace("-", " ").title(), fill="#ecebf6", font=lab)
        if name == PICK:
            d.text((x + 248, 94), "SELECTED", fill="#f7c35a", font=small)
        sheet.paste(up(art, 512).resize((304, 304), Image.Resampling.BOX), (x + 18, 126))
        # Play-style squircle preview, circle at 96 and 48.
        for size, cx, shape in [(96, x + 80, "circle"), (48, x + 190, "circle"), (48, x + 260, "squircle")]:
            thumb = up(art, 512).resize((size, size), Image.Resampling.LANCZOS)
            mask = Image.new("L", (size, size))
            md = ImageDraw.Draw(mask)
            if shape == "circle":
                md.ellipse((0, 0, size - 1, size - 1), fill=255)
            else:
                md.rounded_rectangle((0, 0, size - 1, size - 1), radius=size // 4, fill=255)
            sheet.paste(thumb, (cx - size // 2, 520 - size // 2), mask)
        d.text((x + 18, 584), "96 circle / 48 circle / 48 rounded", fill="#a9a6cc", font=small)
    return sheet


# --------------------------------------------------------------------------
# Adaptive launcher layers (108dp, 216-px grid -> 432 px xxxhdpi)
# --------------------------------------------------------------------------

def adaptive_layers():
    """Rebuild the chosen icon on a 216 grid. The 72dp safe zone is the central
    144 px; the 128-px icon composition sits centred inside it (offset 44)."""
    W = 216
    off = 44
    bg = sky(W, W, dawn_y=off + 96, glow_x=off + 64, seed=11, stars=0.45)
    for cx, cy, cw in [(off - 50, off + 80, 50), (off - 6, off + 78, 34), (off + 96, off + 74, 36),
                       (off + 12, off + 88, 26), (off + 92, off + 87, 40), (off + 134, off + 80, 46)]:
        clouds(bg, cx, cy, cw, "dusk", seed=cx * 7 + cy)
    horizon = planet(bg, off + 64, off + 166, 92, 72, seed=11, spin=5.7)
    party(bg, horizon, [off + 58, off + 72, off + 86, off + 100])

    fg = Image.new("RGBA", (W, W))
    layer, blade = forged_sword((W, W), (off + 34, off + 76), pi / 4, 68)
    fg.alpha_composite(layer)
    d = ImageDraw.Draw(fg)
    for x, y, r in [(off + 92, off + 30, 3), (off + 30, off + 44, 2), (off + 100, off + 56, 2), (off + 58, off + 22, 1)]:
        sparkle(d, x, y, r, "#8ff8f0")

    mono = Image.new("RGBA", (W, W))
    mono.paste((255, 255, 255), (0, 0, W, W), blade.getchannel("A"))
    md = ImageDraw.Draw(mono)
    for x, y, r in [(off + 92, off + 30, 3), (off + 30, off + 44, 2)]:
        sparkle(md, x, y, r, "#ffffff", "#ffffff", "#ffffff")
    # The planet's curve as a thin arc so the themed icon keeps the "tiny world" idea.
    for x in range(off + 4, off + 125):
        y = round(horizon(x - 0))
        if off + 20 < y < off + 128:
            md.point((x, y + 4), (255, 255, 255))
            md.point((x, y + 5), (255, 255, 255))
    return {"foreground": fg, "background": bg, "monochrome": mono}


# --------------------------------------------------------------------------
# Feature graphic (256x125 grid -> 1024x500)
# --------------------------------------------------------------------------

def feature_graphic():
    W, H = 256, 125
    img = sky(W, H, dawn_y=100, glow_x=150, seed=41, stars=1.1)
    # Sun rising behind the world.
    d = ImageDraw.Draw(img)
    sun = [((255, 238, 190), 15), ((255, 205, 140), 18), ((245, 150, 120), 21)]
    for colour, r in reversed(sun):
        d.ellipse((150 - r, 76 - r, 150 + r, 76 + r), fill=colour)
    for y, c in [(64, "#ffcf98"), (70, "#f6a988"), (75, "#e08288")]:
        d.line((133, y, 167, y), fill=c)
    for cx, cy, cw in [(-6, 72, 40), (42, 84, 34), (178, 70, 34), (206, 86, 56), (-4, 102, 52), (190, 104, 70)]:
        clouds(img, cx, cy, cw, "dusk", seed=cx + cy * 3)
    horizon = planet(img, 140, 172, 128, 86, seed=22, spin=5.4)

    # Trail of re-forged blades, bronze -> steel -> gold -> crystal, rising behind the party.
    trail = [((80, 80), "bronze", 18, 2, 76), ((98, 66), "steel", 23, 2, 68), ((117, 52), "gold", 29, 3, 60),
             ((143, 38), "crystal", 40, 4, 52)]
    for (hx, hy), tier, length, halo, deg in trail:
        layer, _ = forged_sword((W, H), (hx, hy), deg * pi / 180, length, tier=tier, halo=halo)
        img.alpha_composite(layer)
    d = ImageDraw.Draw(img)
    for x, y, r in [(80, 58, 1), (100, 44, 2), (124, 28, 2), (174, 10, 3), (196, 34, 2), (22, 16, 2), (236, 20, 2)]:
        sparkle(d, x, y, r, "#ffd9a6" if x < 120 else "#8ff8f0")
    party(img, horizon, [122, 137, 152, 167])

    mark = logo(["IDLE", "FANTASY"])
    img.alpha_composite(mark, (10, 38))
    return img.convert("RGB")


# --------------------------------------------------------------------------
# Title screen and story intro (180x320, the game's native canvas)
# --------------------------------------------------------------------------

STORY = [
    "THE WORLD OF ORRIN IS SMALL. WALK FAR ENOUGH AND YOU COME HOME FROM THE OTHER SIDE.",
    "FOR AN AGE, THE STARFORGE AT ITS HEART LIT EVERY ROAD AND WARMED EVERY BLADE.",
    "THEN THE FORGE-LIGHT DIMMED. MIST ROLLED OVER THE FAR REGIONS, AND STRANGE BEASTS WALKED OUT OF IT.",
    "FOUR FRIENDS FROM SUNPETAL DOWNS SET OUT WITH A BRONZE SWORD, A SPEAR, A KNIFE AND A CROOKED STAFF.",
    "EVERY BATTLE TEACHES THEM SOMETHING. EVERY COIN CAN REFORGE THEIR GEAR.",
    "THEY WILL KEEP WALKING, EVEN WHILE YOU REST. WATCH OVER THEM.",
]


def wrap(text, width):
    words, lines, cur = text.split(), [], ""
    for wd in words:
        trial = (cur + " " + wd).strip()
        if len(trial) * 4 - 1 > width:
            lines.append(cur)
            cur = wd
        else:
            cur = trial
    lines.append(cur)
    return lines


def title_layers():
    W, H = 180, 320
    background = sky(W, H, dawn_y=250, glow_x=90, seed=51, stars=1.2)
    for cx, cy, cw in [(-8, 200, 46), (120, 192, 66), (20, 222, 40), (118, 226, 70), (-10, 238, 60)]:
        clouds(background, cx, cy, cw, "dusk", seed=cx + cy)

    world = Image.new("RGBA", (W, H))
    horizon = planet(world, 90, 400, 170, 150, seed=32, spin=2.4)

    emblem = Image.new("RGBA", (W, H))
    layer, _ = forged_sword((W, H), (90, 120), pi / 2, 92, halo=5)
    emblem.alpha_composite(layer)
    d = ImageDraw.Draw(emblem)
    for x, y, r in [(48, 40, 3), (140, 30, 2), (130, 132, 2), (36, 120, 2), (108, 14, 1)]:
        sparkle(d, x, y, r, "#8ff8f0")

    mark = logo(["IDLE", "FANTASY"], step=2, gap=2, line_gap=4, depth=4)
    return background, world, horizon, emblem, mark


def title_art(with_prompt=False):
    W, H = 180, 320
    background, world, horizon, emblem, mark = title_layers()
    img = background.copy()
    img.alpha_composite(emblem)
    img.alpha_composite(world)
    party(img, horizon, [60, 80, 100, 120])
    img.alpha_composite(mark, ((W - mark.width) // 2, 66))
    tag = text_small("A TINY WORLD. FOUR HEROES.", "#ffe6b0", outline="#2a1040")
    img.alpha_composite(tag, ((W - tag.width) // 2, 146))
    if with_prompt:
        prompt = text_small("TAP TO BEGIN", "#fff6d6", outline="#140f26")
        img.alpha_composite(prompt, ((W - prompt.width) // 2, 176))
        foot = text_small("2026 TBS ENTERPRISES", "#e8d6f0", outline="#140f26")
        img.alpha_composite(foot, ((W - foot.width) // 2, 309))
    return img


def skip_button():
    label = text_small("SKIP >", "#fff6d6", "#140f26")
    b = panel(label.width + 10, 13)
    b.alpha_composite(label, (5, 4))
    return b


def story_card(index):
    W, H = 180, 320
    background, world, horizon, emblem, _ = title_layers()
    img = background.copy()
    # Dim the emblem so the text panel leads.
    dim = emblem.copy()
    dim.putalpha(dim.getchannel("A").point(lambda a: a * 2 // 5))
    img.alpha_composite(dim)
    img.alpha_composite(world)
    party(img, horizon, [60, 80, 100, 120], frames=(1, 0, 1, 0))
    lines = wrap(STORY[index], 148)
    box = panel(164, 14 + len(lines) * 8)
    for i, line in enumerate(lines):
        box.alpha_composite(text_small(line, "#fff6d6", "#140f26"), (8, 7 + i * 8))
    # Little "more" arrow in the corner.
    bd = ImageDraw.Draw(box)
    ax, ay = box.width - 10, box.height - 6
    bd.polygon([(ax, ay - 2), (ax + 4, ay - 2), (ax + 2, ay)], fill=(255, 216, 106))
    img.alpha_composite(box, (8, 196 - box.height))
    sb = skip_button()
    img.alpha_composite(sb, (W - sb.width - 6, 8))
    dots = Image.new("RGBA", (len(STORY) * 6, 3))
    dd = ImageDraw.Draw(dots)
    for i in range(len(STORY)):
        dd.rectangle((i * 6, 0, i * 6 + 2, 2), fill=(255, 216, 106) if i == index else (110, 90, 150))
    img.alpha_composite(dots, ((W - dots.width) // 2, 204))
    return img


def party_sheet():
    sheet = Image.new("RGBA", (22 * 2, 24 * 4))
    for row, name in enumerate(PARTY):
        for f in range(2):
            sheet.alpha_composite(hero(name, f), (f * 22, row * 24))
    return sheet


def export_title():
    TITLE.mkdir(parents=True, exist_ok=True)
    background, world, horizon, emblem, mark = title_layers()
    background.save(TITLE / "title-sky-180x320.png", optimize=True)
    world.save(TITLE / "title-planet-180x320.png", optimize=True)
    emblem.save(TITLE / "title-sword-180x320.png", optimize=True)
    mark.save(TITLE / "logo.png", optimize=True)
    logo(["IDLE", "FANTASY"]).save(TITLE / "logo-small.png", optimize=True)
    party_sheet().save(TITLE / "party-run-sheet.png", optimize=True)
    text_small("TAP TO BEGIN", "#fff6d6", outline="#140f26").save(TITLE / "prompt-tap-to-begin.png", optimize=True)
    skip_button().save(TITLE / "button-skip.png", optimize=True)
    panel(164, 46).save(TITLE / "story-panel-164x46.png", optimize=True)

    still = title_art(with_prompt=False)
    still.save(ASSETS / "title-art.png", optimize=True)
    scale(still, 2).save(ASSETS / "title-art-360x640.png", optimize=True)
    mock = title_art(with_prompt=True)
    scale(mock, 4).save(TITLE / "title-mock-720x1280.png", optimize=True)
    for i in range(len(STORY)):
        card = story_card(i)
        card.save(TITLE / f"story-card-{i + 1}.png", optimize=True)
    scale(story_card(0), 4).save(TITLE / "intro-mock-720x1280.png", optimize=True)

    story = {
        "planet": "Orrin",
        # Sentence case for HTML text; the pixel font in the stills is caps-only.
        "cards": [{"text": s, "seconds": 7.5} for s in STORY_SENTENCE],
        "totalSeconds": 7.5 * len(STORY_SENTENCE),
        "skip": "Tap SKIP (top right) or press Back at any time; tap anywhere else to advance a card.",
    }
    (TITLE / "intro-story.json").write_text(json.dumps(story, indent=2) + "\n")


STORY_SENTENCE = [
    "The world of Orrin is small. Walk far enough and you come home from the other side.",
    "For an age, the Starforge at its heart lit every road and warmed every blade.",
    "Then the forge-light dimmed. Mist rolled over the far regions, and strange beasts walked out of it.",
    "Four friends from Sunpetal Downs set out with a bronze sword, a spear, a knife and a crooked staff.",
    "Every battle teaches them something. Every coin can reforge their gear.",
    "They will keep walking, even while you rest. Watch over them.",
]


# --------------------------------------------------------------------------

def export():
    OPTIONS.mkdir(exist_ok=True)
    icons = {}
    for name, build in VARIANTS.items():
        art = build()
        icons[name] = art
        up(art, 512).save(OPTIONS / f"{name}-512.png", optimize=True)
        for size in (96, 48):
            up(art, 512).resize((size, size), Image.Resampling.LANCZOS).save(
                OPTIONS / f"{name}-{size}.png", optimize=True)
    contact_sheet(icons).save(OPTIONS / "contact-sheet.png", optimize=True)
    up(icons[PICK], 512).save(ASSETS / "icon-512.png", optimize=True)

    feature_graphic().resize((1024, 500), NEAREST).save(ASSETS / "feature-graphic-1024x500.png", optimize=True)

    layers = adaptive_layers()
    adaptive = ASSETS / "adaptive"
    for name, layer in layers.items():
        scale(layer, 2).save(adaptive / f"ic_launcher_{name}.png", optimize=True)
    store = up(icons[PICK], 512)
    for density, k in [("mdpi", 1), ("hdpi", 1.5), ("xhdpi", 2), ("xxhdpi", 3), ("xxxhdpi", 4)]:
        folder = adaptive / "res" / f"mipmap-{density}"
        folder.mkdir(parents=True, exist_ok=True)
        side = int(108 * k)
        for name, layer in layers.items():
            big = scale(layer, 2)
            (big if side == 432 else big.resize((side, side), Image.Resampling.BOX)).save(
                folder / f"ic_launcher_{name}.png", optimize=True)
        legacy = int(48 * k)
        store.resize((legacy, legacy), Image.Resampling.LANCZOS).save(folder / "ic_launcher.png", optimize=True)
        round_icon = store.resize((legacy, legacy), Image.Resampling.LANCZOS)
        mask = Image.new("L", (legacy * 4, legacy * 4))
        ImageDraw.Draw(mask).ellipse((0, 0, legacy * 4 - 1, legacy * 4 - 1), fill=255)
        round_icon.putalpha(mask.resize((legacy, legacy), Image.Resampling.LANCZOS))
        round_icon.save(folder / "ic_launcher_round.png", optimize=True)
    xml = """<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@mipmap/ic_launcher_background" />
    <foreground android:drawable="@mipmap/ic_launcher_foreground" />
    <monochrome android:drawable="@mipmap/ic_launcher_monochrome" />
</adaptive-icon>
"""
    anydpi = adaptive / "res" / "mipmap-anydpi-v26"
    anydpi.mkdir(parents=True, exist_ok=True)
    (anydpi / "ic_launcher.xml").write_text(xml)
    (anydpi / "ic_launcher_round.xml").write_text(xml)
    export_title()


if __name__ == "__main__":
    export()
