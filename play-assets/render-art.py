"""Render the Idle Fantasy store art. Run from anywhere with Pillow and Node installed."""

from math import cos, sin, sqrt
from pathlib import Path
from random import Random
import json
import subprocess

from PIL import Image, ImageChops, ImageColor, ImageDraw, ImageFilter, ImageFont

ASSETS = Path(__file__).resolve().parent
ROOT = ASSETS.parent
OPTIONS = ROOT / "icon-options"
PIXELS = Image.Resampling.NEAREST
INK = "#11162e"
CREAM = "#fff3c5"
MINT = "#a6f9e7"
GOLD = "#f2bd67"

SKY = [
    (0.00, "#10132d"), (0.24, "#242354"), (0.45, "#47346e"),
    (0.63, "#704777"), (0.80, "#bd6683"), (0.93, "#ec997e"),
    (1.00, "#ffd19a"),
]
BAYER = ((0, 8, 2, 10), (12, 4, 14, 6), (3, 11, 1, 9), (15, 7, 13, 5))


def sky(width, height, dawn_y, feature=False):
    image = Image.new("RGBA", (width, height))
    colors = [(stop, ImageColor.getrgb(color)) for stop, color in SKY]
    for y in range(height):
        for x in range(width):
            if feature:
                falloff = min(1, abs(x - 131) / 170)
            else:
                falloff = abs(x - 62) / 116
            light = max(0, min(1, y / dawn_y - falloff * 0.20))
            light = min(1, (int(light * 33) + (BAYER[y % 4][x % 4] < (light * 33 % 1) * 16)) / 33)
            for (start, low), (end, high) in zip(colors, colors[1:]):
                if light <= end:
                    step = (light - start) / (end - start)
                    color = tuple(round(a + step * (b - a)) for a, b in zip(low, high))
                    image.putpixel((x, y), (*color, 255))
                    break

    draw = ImageDraw.Draw(image)
    rng = Random(727)
    for _ in range(115 if feature else 90):
        x, y = rng.randrange(width), rng.randrange(round(dawn_y * 0.86))
        if feature and x > 169 and rng.random() > 0.24:
            continue
        draw.point((x, y), rng.choice(("#514976", "#71608f", "#a689ab", "#d3b6c3")))
    return image


def gleam(draw, x, y, radius, edge=MINT, core="#ffffff"):
    draw.polygon([(x, y-radius), (x+1, y-1), (x+radius, y), (x+1, y+1),
                  (x, y+radius), (x-1, y+1), (x-radius, y), (x-1, y-1)], fill=edge)
    draw.point((x, y), core)


def clouds(draw, x, y, width, shadow, light):
    draw.polygon([(x, y), (x+width//6, y), (x+width//6, y-2),
                  (x+width//3, y-2), (x+width//3, y-4), (x+width//2, y-4),
                  (x+width//2, y-2), (x+3*width//4, y-2), (x+3*width//4, y),
                  (x+width, y), (x+width, y+1), (x, y+1)], fill=shadow)
    draw.line((x+width//6, y+2, x+width//2, y+2), fill=light)
    draw.line((x+width//2+4, y+2, x+3*width//4, y+2), fill=light)


def globe(image, cx, cy, radius, ry, seed):
    """Draw the atmosphere, coast, paths, and seeded ground details on a sphere."""
    draw = ImageDraw.Draw(image)
    def top(x):
        return cy - ry * sqrt(max(0, 1 - ((x-cx)/radius)**2))

    left, right = max(0, cx-radius-3), min(image.width-1, cx+radius+3)
    bottom = min(image.height-1, cy+ry+3)
    for y in range(max(0, cy-ry-4), bottom+1):
        for x in range(left, right+1):
            u, v = (x-cx)/radius, (y-cy)/ry
            distance = sqrt(u*u + v*v)
            if distance > 1:
                if v < 0 and distance < 1.07:
                    image.putpixel((x, y), ImageColor.getcolor(
                        "#ffe1a1" if distance < 1.021 else
                        "#e68d91" if distance < 1.044 else "#86578a", "RGBA"))
                continue
            from_rim = y - top(x)
            coast = 0.10 + 0.24*sin(u*8+v*5) + 0.10*cos(v*13-u*7)
            zoned = v > coast or u > 0.66 + 0.14*sin(v*12)
            depth = min(4, max(0, int((v + 1)*(2.25 + 0.66*u)
                         + max(0, distance-0.78) * 3 + 0.20*sin((x+y)/7))))
            turf = ["#7fc07c", "#4a9b75", "#2c806f", "#266667", "#214759"]
            sea = ["#5dbec1", "#3899ab", "#307a99", "#2d587d", "#243c68"]
            if from_rim < 2:
                color = "#dcf4a0"
            elif from_rim < 4:
                color = "#9fce81"
            elif from_rim < 5 + 3*sin(u*4):
                color = "#acd18c" if depth == 0 else "#72ad7f"
            elif not zoned and (abs(v-coast) < 0.036 or abs(u-0.66-0.14*sin(v*12)) < 0.025):
                color = "#80b88c"
            else:
                color = (sea if zoned else turf)[depth]
            draw.point((x, y), fill=color)

    rng = Random(seed)
    for _ in range(int(radius * ry / 12)):
        x, y = rng.randrange(left, right+1), rng.randrange(max(0, cy-ry), bottom+1)
        u, v = (x-cx)/radius, (y-cy)/ry
        if u*u+v*v > 0.86 or y-top(x) < 7:
            continue
        red, green, blue, _ = image.getpixel((x, y))
        if blue > green:
            continue
        if blue > red+18 and blue > green-32:
            tone = (red+20, green+20, blue+18) if rng.random() < 0.42 else (red-5, green-8, blue-4)
            draw.line((x, y, x+rng.randrange(1, 5), y), fill=tone)
        elif rng.random() < 0.25 and x < cx+radius*0.77:
            pine(draw, x, y, rng.choice((1, 1, 1, 2)))
        else:
            delta = rng.choice((-14, 13, 20))
            color = tuple(max(0, c+delta) for c in (red, green, blue))
            draw.line((x, y, x+rng.randint(1, 3), y), fill=color)

    for x in range(max(left+3, cx-int(radius*0.80)), min(right-3, cx+int(radius*0.82))+1):
        y = round(top(x)+5+1.5*sin((x-cx)/7))
        draw.point((x, y), "#e2bc7c")
        if x % 4:
            draw.point((x, y+1), "#a98963")
    return top


def pine(draw, x, y, s):
    draw.line((x, y-2*s, x, y+s), fill="#493f4e", width=s)
    draw.polygon([(x, y-5*s), (x+2*s, y-s), (x+s, y-s),
                  (x+3*s, y), (x-3*s, y), (x-s, y-s), (x-2*s, y-s)], fill="#225755")
    draw.line((x, y-4*s, x-2*s, y-1), fill="#64a579", width=s)


HEROES = [
    # body fabric, dark fabric, hair or steel, metal highlight
    ("#c787de", "#683d90", "#dfb2ed", "#fff2cf"),  # Sage
    ("#6ab869", "#336d56", "#8dd7a2", "#d9e397"),  # Rogue
    ("#579eeb", "#3c5899", "#a7c7df", "#f6f1d1"),  # Knight
    ("#d67762", "#8b4061", "#d2a571", "#ffe294"),  # Warrior
]


def runner(kind, silhouette=False, stride=0):
    """A side-on running pose, with a different prop and profile for each job."""
    body, shade, cap, trim = HEROES[kind]
    base = "#22203c" if silhouette else INK
    sprite = Image.new("RGBA", (18, 17))
    d = ImageDraw.Draw(sprite)

    def poly(points, color):
        d.polygon(points, fill=base if silhouette else color)

    def rect(bounds, color):
        d.rectangle(bounds, fill=base if silhouette else color)

    if kind in (0, 3):
        poly([(7, 6), (5, 8), (2, 8), (0, 10), (5, 10), (7, 9)], shade)
    poly([(7, 9), (9, 10), (8, 13), (5, 14), (5, 15), (2+stride, 15),
          (2+stride, 14), (5, 12)], shade)
    poly([(9, 9), (11, 10), (12, 12-stride), (14+stride, 12-stride),
          (14+stride, 14-stride), (10, 14), (8, 11)], body)
    rect((2+stride, 15, 5, 15), "#6c5267")
    poly([(7, 6), (11, 6), (12, 10), (10, 11), (6, 10), (5, 9)], body)
    rect((7, 10, 10, 10), trim)
    poly([(10, 7), (12, 8), (14, 7), (15, 8), (13, 9), (11, 9)], shade)
    rect((13, 7, 14, 8), "#edac7b")
    if kind == 0:
        poly([(5, 4), (7, 2), (9, 0), (11, 1), (10, 2), (12, 4), (13, 5), (4, 5)], cap)
        rect((15, 4, 15, 14), "#d5a573")
        rect((14, 3, 16, 5), "#83e3d3")
        if not silhouette:
            d.point((15, 3), "#fff5d2")
    elif kind == 1:
        poly([(6, 2), (9, 1), (11, 2), (12, 4), (10, 7), (6, 6), (5, 5)], body)
        poly([(14, 8), (16, 5), (17, 5), (17, 7), (15, 9)], trim)
    elif kind == 2:
        poly([(7, 2), (9, 0), (10, 1), (9, 3), (12, 3), (13, 5), (12, 7), (6, 7), (6, 3)], cap)
        poly([(5, 7), (8, 7), (9, 9), (8, 12), (5, 13), (3, 11), (3, 8)], trim)
        rect((5, 8, 7, 10), body)
    else:
        poly([(6, 3), (8, 2), (8, 0), (10, 0), (11, 2), (13, 3), (12, 6), (6, 6)], trim)
        poly([(13, 9), (12, 8), (15, 5), (16, 2), (17, 2), (17, 5), (15, 8), (16, 9), (15, 10)], "#c6e5e4")
    if not silhouette:
        d.rectangle((9, 5, 11, 6), fill="#efac7e")
        d.point((11, 5), fill=INK)
        d.point((7, 7), fill=trim)
        alpha = sprite.getchannel("A")
        outline = Image.new("RGBA", (20, 19))
        expanded = Image.new("L", outline.size)
        expanded.paste(alpha, (1, 1))
        outline.paste(INK, (0, 0, *outline.size), expanded.filter(ImageFilter.MaxFilter(3)))
        outline.alpha_composite(sprite, (1, 1))
        return outline
    return sprite


def place_party(image, horizon, positions, widths, silhouette=True):
    draw = ImageDraw.Draw(image)
    for kind, (x, width) in enumerate(zip(positions, widths)):
        sprite = runner(kind, silhouette, kind % 2)
        height = round(width * sprite.height / sprite.width)
        y = round(horizon(x)) + (1 if silhouette else 3)
        draw.line((x-width//3, y, x+width//2, y), "#526877")
        image.alpha_composite(sprite.resize((width, height), PIXELS), (x-width//2, y-height+1))


def sword(size, hilt, angle, scale):
    """Carve the cover sword in diagonal weapon coordinates, like the sprite forge."""
    image = Image.new("RGBA", size)
    draw = ImageDraw.Draw(image)

    def facet(points, color):
        coords = [(round(hilt[0]+scale*(s*cos(angle)+v*sin(angle))),
                   round(hilt[1]+scale*(-s*sin(angle)+v*cos(angle)))) for s, v in points]
        draw.polygon(coords, fill=color)

    # Crystal, core facets and bevel.
    facet([(3,-5), (13,-8), (35,-7), (42,-4), (54,0), (44,4), (35,7), (13,8), (3,5)], "#46b4c1")
    facet([(5,-4), (15,-7), (35,-6), (54,0), (36,-3), (16,-2)], "#c8fff2")
    facet([(6,0), (17,-2), (36,-3), (54,0), (37,1), (18,2), (6,4)], "#f2fff5")
    facet([(6,4), (18,2), (37,1), (54,0), (39,5), (30,4), (17,7)], "#3d86b0")
    facet([(16,4), (21,2), (29,2), (24,4), (20,4)], "#8bf9dc")
    facet([(31,3), (37,1), (41,1), (36,3)], "#8bf9dc")
    # Bound grip and faceted pommel.
    facet([(-17,-3), (-2,-3), (0,-1), (0,3), (-17,3)], "#573457")
    for offset in (-13, -10, -7):
        facet([(offset,-3), (offset+2,-3), (offset+1,2), (offset-1,2)], "#be7484")
    facet([(-21,-2), (-18,-5), (-14,-4), (-12,0), (-15,4), (-19,4), (-21,2)], "#c28555")
    facet([(-20,-2), (-18,-4), (-15,-3), (-16,1), (-19,1)], "#ffe0a0")
    # Swept wing guard with a bright gemstone.
    facet([(4,-15), (9,-17), (8,-13), (3,-7), (4,-3), (5,0), (4,3), (3,7),
           (8,13), (9,17), (4,15), (-4,8), (-3,4), (-5,0), (-3,-4), (-4,-8)], "#bd754e")
    facet([(4,-15), (9,-17), (7,-13), (0,-6), (-1,-2), (-4,0), (-3,-5), (0,-11)], "#fff0b0")
    facet([(0,6), (4,9), (9,17), (4,14), (-2,9), (-4,6)], "#ecad61")
    facet([(5,0), (1,-4), (-4,-2), (-5,1), (-1,5), (3,4)], "#523a70")
    facet([(3,0), (1,-3), (-2,-2), (-3,0), (0,3), (2,2)], "#63f5dd")
    facet([(2,-1), (0,-2), (-2,-1), (-1,0), (1,0)], "#f0fff2")

    mask = image.getchannel("A")
    ink = mask.filter(ImageFilter.MaxFilter(3))
    halo = ImageChops.subtract(ink.filter(ImageFilter.MaxFilter(7)), ink)
    glow = Image.new("RGBA", size)
    glow.paste("#6fe9df", (0, 0, *size), halo.point(lambda value: value * 65 // 255))
    glow.paste(INK, (0, 0, *size), ink)
    glow.alpha_composite(image)
    return glow, mask


# Variant composition, expressed on a common pixel grid.
COMPOSITIONS = {
    "sword-forward": ((65, 119, 53, 39), [47, 59, 71, 83], [11, 11, 11, 11],
                      (49, 62), 0.83, 0.98, [(46, 37, 4), (94, 29, 3), (78, 55, 3), (30, 67, 2)]),
    "planet-forward": ((64, 96, 37, 35), [46, 57, 68, 79], [9, 9, 9, 9],
                       (60, 45), 0.59, 0.65, [(43, 35, 3), (91, 28, 3), (79, 48, 2)]),
    "party-forward": ((64, 115, 55, 43), [40, 55, 71, 87], [15, 15, 15, 15],
                      (56, 51), 0.93, 0.76, [(46, 28, 3), (84, 25, 3), (80, 48, 3)]),
}
PICK = "sword-forward"
GRID = (128, 128)


def icon(variant):
    terrain, heroes, widths, hilt, angle, scale, highlights = COMPOSITIONS[variant]
    background = sky(*GRID, dawn_y=84)
    draw = ImageDraw.Draw(background)
    for cloud in [(2, 59, 32), (90, 63, 34), (6, 75, 27), (92, 78, 32), (14, 48, 20)]:
        clouds(draw, *cloud, "#79517d", "#c67e91")
    foreground = Image.new("RGBA", GRID)
    horizon = globe(foreground, *terrain, seed=420)
    blade, _ = sword(GRID, hilt, angle, scale)
    foreground.alpha_composite(blade)
    for x, y, radius in highlights:
        gleam(ImageDraw.Draw(foreground), x, y, radius)
    place_party(foreground, horizon, heroes, widths, silhouette=variant != "party-forward")
    return background, foreground


LETTERS = {
    "A": ("01110", "11011", "11011", "11111", "11011", "11011", "11011"),
    "D": ("11110", "11011", "11011", "11011", "11011", "11011", "11110"),
    "E": ("11111", "11000", "11000", "11110", "11000", "11000", "11111"),
    "F": ("11111", "11000", "11000", "11110", "11000", "11000", "11000"),
    "I": ("1111", "0110", "0110", "0110", "0110", "0110", "1111"),
    "L": ("11000", "11000", "11000", "11000", "11000", "11000", "11111"),
    "N": ("11001", "11001", "11101", "10101", "10111", "10011", "10011"),
    "S": ("01111", "11000", "11000", "01110", "00011", "00011", "11110"),
    "T": ("11111", "00100", "00100", "00100", "00100", "00100", "00100"),
    "Y": ("11001", "11001", "01010", "01110", "00100", "00100", "00100"),
}


def wordmark(image, text, x, y, step, colors):
    mask = Image.new("L", image.size)
    d = ImageDraw.Draw(mask)
    for letter in text:
        glyph = LETTERS[letter]
        for ay, row in enumerate(glyph):
            for ax, cell in enumerate(row):
                if cell == "1":
                    x0, y0 = x+ax*step, y+ay*step
                    d.rectangle((x0, y0, x0+step-1, y0+step-1), fill=255)
        x += len(glyph[0])*step+1
    depth = Image.new("L", mask.size)
    depth.paste(mask, (0, 2))
    image.paste("#3d2853", (0, 0, *image.size), depth.filter(ImageFilter.MaxFilter(5)))
    image.paste(INK, (0, 0, *image.size), mask.filter(ImageFilter.MaxFilter(3)))
    fills = Image.new("RGBA", image.size)
    fill = ImageDraw.Draw(fills)
    for row, color in enumerate(colors):
        fill.rectangle((0, y+row*step, image.width-1, y+(row+1)*step-1), fill=color)
    image.paste(fills, mask=mask)


def forge_samples():
    """Use the game's reference implementation and one item seed for all four levels."""
    source = r"""
const fs = require("node:fs");
const vm = require("node:vm");
const html = fs.readFileSync(process.argv[1], "utf8");
const sandbox = {};
vm.createContext(sandbox);
vm.runInContext(html.match(/<script id="forge">([\s\S]*?)<\/script>/)[1], sandbox);
const samples = [1, 25, 50, 500].map(level => {
  const sword = sandbox.SpriteForge.generate("horizon", "sword", level);
  return {size: sword.size, pixels: Array.from(sword.pixels)};
});
process.stdout.write(JSON.stringify(samples));
"""
    result = subprocess.check_output(["node", "-e", source, str(ROOT / "design/sprite-forge.html")])
    for sample in json.loads(result):
        size = sample["size"]
        sprite = Image.frombytes("RGBA", (size, size), bytes(sample["pixels"]))
        yield sprite.crop(sprite.getbbox())


def feature():
    image = sky(256, 125, dawn_y=94, feature=True)
    draw = ImageDraw.Draw(image)
    # Clouds and the edge of the dawn sit behind the globe and characters.
    for cloud in [(0,70,40), (47,80,37), (82,88,29), (146,74,29),
                  (182,88,45), (208,97,47), (0,99,55), (3,112,64), (187,110,66)]:
        clouds(draw, *cloud, "#875b86", "#cd8595")
    for x, y, r in [(17, 16, 2), (81, 23, 2), (146, 15, 3), (153, 34, 2)]:
        gleam(draw, x, y, r, "#d69cc1", "#ffebd9")
    draw.ellipse((124, 49, 161, 86), fill="#d8738a")
    draw.ellipse((127, 53, 158, 84), fill="#f8a885")
    for y, ink in [(59,"#ffd0a0"), (65,"#f0a487"), (71,"#d58187"), (77,"#965582")]:
        dx = round(sqrt(16**2-(y-69)**2))
        draw.line((143-dx, y, 143+dx, y), ink)
    horizon = globe(image, 125, 129, 69, 48, seed=655)
    draw = ImageDraw.Draw(image)

    # The sword trail follows a rising curve toward the party.
    trail = [(93, 62, 11), (105, 52, 15), (120, 43, 19), (139, 35, 24)]
    for i, (x, y, span) in enumerate(trail):
        gleam(draw, x-5, y+span//2+4, 1+(i > 1), "#fdc4a2")
    for sample, (x, y, span) in zip(forge_samples(), trail):
        height = round(span*sample.height/sample.width)
        image.alpha_composite(sample.resize((span, height), PIXELS), (x-span//2, y-height//2))
    place_party(image, horizon, [100, 119, 140, 161], [18, 19, 20, 22], silhouette=False)

    wordmark(image, "IDLE", 8, 29, 2,
             [CREAM, CREAM, "#ffdda0", "#ffc878", "#efab62", "#d78658", "#c27555"])
    wordmark(image, "FANTASY", 8, 47, 2,
             ["#fff8d9", "#fff8d9", "#fff0c0", "#ffe1a1", "#ffc377", "#eeaa61", "#e19959"])
    gleam(draw, 10, 67, 2, GOLD)
    draw.line((17, 67, 50, 67), fill="#b97177")
    draw.line((19, 66, 39, 66), fill="#e39d81")
    return image.convert("RGB")


def save(image, path, size):
    path.parent.mkdir(parents=True, exist_ok=True)
    image.resize((size, size), PIXELS).save(path, optimize=True)


def contact_sheet(icons):
    sheet = Image.new("RGB", (1096, 575), "#15172b")
    d = ImageDraw.Draw(sheet)
    headline = ImageFont.load_default(size=27)
    label = ImageFont.load_default(size=18)
    small = ImageFont.load_default(size=13)
    d.text((30, 22), "Idle Fantasy / icon studies", fill=CREAM, font=headline)
    for index, (variant, art) in enumerate(icons.items()):
        x = 30+index*350
        d.rounded_rectangle((x, 73, x+334, 550), radius=12, fill="#202540")
        d.text((x+16, 89), variant.replace("-", " ").title(), fill="#eae7f2", font=label)
        if variant == PICK:
            d.text((x+245, 93), "SELECTED", fill=GOLD, font=small)
        sheet.paste(art.resize((288, 288), PIXELS), (x+23, 125))
        for size, offset in [(48, 65), (96, 178)]:
            thumb = art.resize((size, size), PIXELS)
            mask = Image.new("L", (size, size))
            ImageDraw.Draw(mask).ellipse((0, 0, size-1, size-1), fill=255)
            sheet.paste(thumb, (x+offset, 472-size//2), mask)
        d.text((x+16, 527), "48 px / 96 px  ·  circular mask", fill="#a9acc7", font=small)
    return sheet


def export():
    icons = {}
    for variant in COMPOSITIONS:
        background, art = icon(variant)
        composite = Image.alpha_composite(background, art)
        icons[variant] = composite
        for size in (512, 96, 48):
            save(composite, OPTIONS / f"{variant}-{size}.png", size)

    contact_sheet(icons).save(OPTIONS / "contact-sheet.png", optimize=True)
    selected = icons[PICK]
    save(selected, ASSETS / "icon-512.png", 512)
    feature().resize((1024, 500), PIXELS).save(ASSETS / "feature-graphic-1024x500.png", optimize=True)

    # On Android the central 72dp of the 108dp layers lines up with the store art.
    # Bleed the sky beyond that view, with only the sword on the moving layer.
    adaptive = ASSETS / "adaptive"
    # Fully redraw the selected sky and landscape into the layer overscan.
    bg = sky(192, 192, 116)
    bg_draw = ImageDraw.Draw(bg)
    for x, y, width in [(2, 91, 64), (122, 95, 64), (2,107,63), (124,110,62), (18,80,48)]:
        clouds(bg_draw, x, y, width, "#79517d", "#c67e91")
    terrain, heroes, widths, hilt, angle, scale, highlights = COMPOSITIONS[PICK]
    cx, cy, radius, ry = terrain
    horizon = globe(bg, cx+32, cy+32, radius, ry, seed=420)
    place_party(bg, horizon, [x+32 for x in heroes], widths)

    main, cutout = sword(bg.size, (hilt[0]+32, hilt[1]+32), angle, scale)
    mono = Image.new("RGBA", main.size)
    mono.paste("#ffffff", (0, 0, *main.size), cutout)
    for x, y, radius in highlights:
        gleam(ImageDraw.Draw(main), x+32, y+32, radius)
        if radius >= 3:
            gleam(ImageDraw.Draw(mono), x+32, y+32, radius, "#ffffff")
    layers = {"foreground": main, "background": bg, "monochrome": mono}
    for name, layer in layers.items():
        save(layer, adaptive / f"ic_launcher_{name}.png", 432)

    for density, launcher_size in [("mdpi",48), ("hdpi",72), ("xhdpi",96),
                                  ("xxhdpi",144), ("xxxhdpi",192)]:
        folder = adaptive / "res" / f"mipmap-{density}"
        save(selected, folder / "ic_launcher.png", launcher_size)
        for name, layer in layers.items():
            save(layer, folder / f"ic_launcher_{name}.png", launcher_size*9//4)
    xml = adaptive / "res" / "mipmap-anydpi-v26" / "ic_launcher.xml"
    xml.parent.mkdir(parents=True, exist_ok=True)
    xml.write_text("""<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@mipmap/ic_launcher_background" />
    <foreground android:drawable="@mipmap/ic_launcher_foreground" />
    <monochrome android:drawable="@mipmap/ic_launcher_monochrome" />
</adaptive-icon>
""")


if __name__ == "__main__":
    export()
