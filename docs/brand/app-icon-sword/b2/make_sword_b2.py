from PIL import Image
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from sword_grid import PAL, SWORD


# Wider, brighter grip: 11 px wide (was 7), warm leather with gold wrap bands.
GRIP = [
    '....3333333....',
    '...37BBAAAB3...',
    '...37BA99AB3...',
    '...37BAAAAB3...',
    '...37BBAAAB3...',
    '...379BBAA93...',
    '...37BB9AAB3...',
    '...37BA99AB3...',
    '...37BAAAAB3...',
    '...37BBAAAB3...',
    '...379BBAA93...',
    '...37BB9AAB3...',
    '...37BA99AB3...',
    '...37BAAAAB3...',
    '...37BBAAAB3...',
    '...379BBAAB3...',
]
# Bigger gold pommel with a red gem, 15 px wide (was 11), 10 tall (was 8)
POMMEL = [
    '....338999A33....',
    '...389AAAAAB3....',
    '..389AAECCAB93...',
    '..38AAECFCAAB3...',
    '..39AAECCAA9B3...',
    '..389AAAAA9BB3...',
    '...379AAAA9B3....',
    '....337999B3.....',
    '......33333......',
]

def build(blade_keep_end=83, drop=None, grip_rows=None):
    blade = SWORD[:blade_keep_end+1]
    if drop:
        a,b = drop
        blade = blade[:a] + blade[b:]
    guard = SWORD[84:94]
    grip = grip_rows if grip_rows is not None else GRIP
    rows = blade + guard + grip + POMMEL
    W = 40
    out = []
    for r in rows:
        pad = (W - len(r))
        l = pad // 2
        out.append('.'*l + r + '.'*(pad-l))
    return out

def render(rows, path, scale=6):
    H = len(rows); W = len(rows[0])
    im = Image.new('RGBA', (W, H), (0,0,0,0))
    px = im.load()
    for y,r in enumerate(rows):
        for x,ch in enumerate(r):
            if ch != '.':
                h = PAL[ch].lstrip('#')
                px[x,y] = tuple(int(h[i:i+2],16) for i in (0,2,4)) + (255,)
    im.save(path)
    return im

if __name__ == '__main__':
    rows = build(drop=(44, 66))
    im = render(rows, os.path.join(HERE, 'sword-b2.png'))
    print(im.size, len(rows))
    for i,r in enumerate(rows):
        print(i, r)
