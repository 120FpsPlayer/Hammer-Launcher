#!/usr/bin/env python3
"""Draws the Christmas look of the Hammer menus (shown while the launcher says "season": "christmas").

    python3 tools/gen_christmas.py [--preview out.png]

Writes (common/src/main/resources/assets/hammerclient/):
    textures/christmas_hat.png      a Santa hat for the logo, in the logo's own voxels and 3/4 view, at every size of
                                    logo.png (the client picks the same size as for the logo it sits on); it is drawn
                                    behind the logo, pulled over the far end of the hammer's head
    textures/christmas_background.png
                                    the winter variant of the free menu background: the same kind of blocky hills at
                                    night, under snow, with spruces, stars, the moon's light and the warm windows of
                                    two cabins
    christmas.json                  where the hat goes at each size, and the moon (drawn by the client over the menu's
                                    shade, so it stays bright)
With --preview, also a picture of the hat on the logo at a few sizes.

The hat is built from boxes in the logo's voxel grid (tools/brand/mark.svg: the far end of the head is the 5 × 5 × 2
voxel block at the origin) and painted like the logo: light top faces, a warm side and a dark side, each voxel with a
thin darker seam. Needs Pillow; run gen_logo.py first when the logo changes. The outputs are committed.
"""
import json
import math
import os
import random
import sys

from PIL import Image, ImageDraw

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gen_logo  # noqa: E402  (the logo's shapes, sizes and packing)

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'common/src/main/resources/assets/hammerclient')
TEX = os.path.join(OUT, 'textures')

# ───────────────────────────── the Santa hat ─────────────────────────────

# The logo's voxel grid in mark.svg units: one step along each axis, and where voxel corner (0, 0, 0) lands.
# a runs across the head (to the left), b along the head (towards the viewer, down the picture), c up the handle.
AXIS_A = (-20.36, 0.24)
AXIS_B = (15.16, 21.92)
AXIS_C = (16.0, -20.47)
ORIGIN = (228.0, 155.63)

RED = {'top': (236, 78, 70), 'side': (204, 30, 38), 'end': (150, 18, 28)}
FUR = {'top': (255, 253, 246), 'side': (228, 231, 238), 'end': (190, 197, 210)}

# Boxes (a0, b0, c0, a1, b1, c1) in voxels. The head's far end fills a 0–5, b 0–2, c 0–5; the hat goes on its far
# face (b < 0): a band of fur around it, the cloth narrowing away from it, its tip flopping over, the pompom.
HAT = [
    ((-0.5, -1.3, -0.5, 5.5, 0.0, 5.5), FUR),
    ((0.2, -2.6, 0.2, 4.8, -1.3, 4.8), RED),
    ((0.9, -3.8, 0.9, 4.3, -2.6, 4.1), RED),
    ((1.6, -4.8, 1.6, 4.0, -3.8, 3.6), RED),
    ((2.4, -5.5, 2.2, 4.4, -4.8, 3.4), RED),
    ((3.6, -5.9, 1.6, 5.0, -5.1, 2.8), RED),
    ((4.2, -6.0, 0.2, 5.8, -4.8, 1.8), FUR),
]


def _point(a, b, c):
    return (ORIGIN[0] + a * AXIS_A[0] + b * AXIS_B[0] + c * AXIS_C[0],
            ORIGIN[1] + a * AXIS_A[1] + b * AXIS_B[1] + c * AXIS_C[1])


def _cells(lo, hi):
    """A box side split into voxel-sized steps (the seams between voxels, like the logo's)."""
    n = max(1, round(hi - lo))
    step = (hi - lo) / n
    return [(lo + i * step, lo + (i + 1) * step) for i in range(n)]


def _faces(box, cloth):
    """The three faces the viewer sees (+a, +b, +c), voxel by voxel: (corners, colour)."""
    a0, b0, c0, a1, b1, c1 = box
    out = []
    for p0, p1 in _cells(b0, b1):
        for q0, q1 in _cells(c0, c1):
            out.append(([_point(a1, p0, q0), _point(a1, p1, q0), _point(a1, p1, q1), _point(a1, p0, q1)], cloth['side']))
    for p0, p1 in _cells(a0, a1):
        for q0, q1 in _cells(c0, c1):
            out.append(([_point(p0, b1, q0), _point(p1, b1, q0), _point(p1, b1, q1), _point(p0, b1, q1)], cloth['end']))
    for p0, p1 in _cells(a0, a1):
        for q0, q1 in _cells(b0, b1):
            out.append(([_point(p0, q0, c1), _point(p1, q0, c1), _point(p1, q1, c1), _point(p0, q1, c1)], cloth['top']))
    return out


def _logo_transform(size):
    """mark.svg units → pixels of the logo `size` × `size` (exactly as gen_logo.mark places it)."""
    x0, y0, x1, y1 = gen_logo._box(gen_logo._shapes())
    k = min((size - 2) / (x1 - x0), (size - 2) / (y1 - y0))
    return k, (size - (x1 - x0) * k) / 2 - x0 * k, (size - (y1 - y0) * k) / 2 - y0 * k


def _hat_bounds(size):
    """The hat's pixel rectangle (x0, y0, x1, y1) next to a logo of this size (can reach above and left of it)."""
    k, ox, oy = _logo_transform(size)
    pts = [_point(a, b, c) for box, _ in HAT for a in (box[0], box[3]) for b in (box[1], box[4]) for c in (box[2], box[5])]
    xs = [p[0] * k + ox for p in pts]
    ys = [p[1] * k + oy for p in pts]
    return math.floor(min(xs)) - 1, math.floor(min(ys)) - 1, math.ceil(max(xs)) + 1, math.ceil(max(ys)) + 1


def hat(size):
    """The hat for a logo of `size` pixels: (picture, dx, dy) – where its corner is from the logo's corner."""
    x0, y0, x1, y1 = _hat_bounds(size)
    ss = 16 if size < 100 else 8
    k, ox, oy = _logo_transform(size)
    big = Image.new('RGBA', ((x1 - x0) * ss, (y1 - y0) * ss), (0, 0, 0, 0))
    d = ImageDraw.Draw(big)
    # far boxes first (the viewer looks from +a, +b, +c)
    for box, cloth in sorted(HAT, key=lambda t: sum(t[0]) / 2):
        for corners, colour in _faces(box, cloth):
            p = [((x * k + ox - x0) * ss, (y * k + oy - y0) * ss) for x, y in corners]
            d.polygon(p, fill=colour + (255,))
            seam = tuple(round(v * 0.84) for v in colour) + (255,)
            d.line(p + [p[0]], fill=seam, width=max(1, round(1.3 * k * ss)), joint='curve')
    return big.resize((x1 - x0, y1 - y0), Image.LANCZOS), x0, y0


def hat_atlas():
    pictures = {s: hat(s) for s in gen_logo.LEVELS}
    pos, used = gen_logo.pack({s: pictures[s][0].size for s in gen_logo.LEVELS}, 512)
    atlas = Image.new('RGBA', (512, 1 << math.ceil(math.log2(used))), (0, 0, 0, 0))
    levels = []
    for s in sorted(gen_logo.LEVELS):
        im, dx, dy = pictures[s]
        atlas.paste(im, pos[s])
        levels.append([s, *pos[s], im.width, im.height, dx, dy])
    path = os.path.join(TEX, 'christmas_hat.png')
    atlas.save(path, optimize=True)
    gen_logo.write_mcmeta(path, True)
    return atlas, levels


# ───────────────────────────── the winter background ─────────────────────────────

W, H = 1280, 720
SKY = [(0, (5, 8, 22)), (260, (10, 20, 44)), (470, (27, 46, 80))]
MOON = (618, 206, 44)  # left, top, side: in the sky between the main menu's buttons and its news card
CRATERS = [(8, 8, 8), (24, 4, 4), (28, 20, 12), (8, 28, 8), (20, 32, 4)]  # left, top, side in the moon, like the game's
STAR = (222, 232, 255)
LAYERS = [
    # where the ground is (y), its mounds (x, height, width), the light at the top and the colour lower down, the snow
    dict(base=452, mounds=[(150, 80, 230), (560, 26, 120), (960, 66, 210), (1260, 40, 140)], lit=(66, 90, 138),
         fill=(34, 50, 86), snow=(112, 136, 182)),
    dict(base=500, mounds=[(300, 38, 170), (820, 30, 150), (1160, 44, 160)], lit=(54, 76, 120),
         fill=(22, 34, 62), snow=(156, 178, 218)),
    dict(base=540, mounds=[(70, 30, 150), (640, 10, 160), (1220, 28, 140)], lit=(44, 62, 102),
         fill=(13, 21, 41), snow=(196, 212, 240)),
]
COLUMN = 16
WINDOW = (255, 198, 110)
WOOD = (40, 26, 20)


def _blend(c1, c2, t):
    return tuple(round(a + (b - a) * t) for a, b in zip(c1, c2))


def _sky():
    col = Image.new('RGB', (1, H))
    for y in range(H):
        for (y0, c0), (y1, c1) in zip(SKY, SKY[1:] + [(H, SKY[-1][1])]):
            if y0 <= y < y1 or y1 == H and y >= y0:
                col.putpixel((0, y), _blend(c0, c1, (y - y0) / max(1, y1 - y0)))
                break
    return col.resize((W, H)).convert('RGBA')


def _glow(img, cx, cy, r, colour, strength):
    """A soft round light added on top (1 − d)² like the client's own glow sprite."""
    size = int(r * 2)
    g = Image.new('L', (size, size), 0)
    for y in range(size):
        for x in range(size):
            d = math.hypot(x + 0.5 - r, y + 0.5 - r) / r
            g.putpixel((x, y), int(255 * strength * max(0.0, 1 - d) ** 2))
    layer = Image.new('RGBA', (size, size), colour + (0,))
    layer.putalpha(g)
    img.alpha_composite(layer, (int(cx - r), int(cy - r)))


def _ridge(layer):
    """Height of each 16-pixel column of a hill layer: soft mounds and a slow wave, snapped to 8 pixels (blocky)."""
    tops = []
    for i in range(W // COLUMN + 1):
        x = i * COLUMN + COLUMN / 2
        y = layer['base'] - 6 * math.sin(x * 0.013 + layer['base'])
        for mx, mh, mw in layer['mounds']:
            y -= mh * math.exp(-((x - mx) / mw) ** 2)
        tops.append(round(y / 8) * 8)
    return tops


def _hills(img, layer):
    tops = _ridge(layer)
    mask = Image.new('L', (W, H), 0)
    d = ImageDraw.Draw(mask)
    for i, top in enumerate(tops):
        d.rectangle([i * COLUMN, top, i * COLUMN + COLUMN - 1, H], fill=255)
    # moonlit at the top, darker lower down
    high = min(tops)
    col = Image.new('RGB', (1, H))
    for y in range(H):
        col.putpixel((0, y), _blend(layer['lit'], layer['fill'], min(1.0, max(0.0, (y - high) / 90))))
    img.paste(col.resize((W, H)), (0, 0), mask)
    d = ImageDraw.Draw(img)
    for i, top in enumerate(tops):
        # a layer of snow on every step, a little longer over the edge of a drop
        left = i * COLUMN - (2 if i > 0 and tops[i - 1] > top else 0)
        right = i * COLUMN + COLUMN - 1 + (2 if i + 1 < len(tops) and tops[i + 1] > top else 0)
        d.rectangle([left, top, right, top + 5], fill=layer['snow'])
    return tops


def _ground(tops, x):
    return tops[min(len(tops) - 1, max(0, int(x) // COLUMN))]


def _spruce(img, x, ground, block, foliage, snow, trunk):
    """A blocky spruce standing on `ground`, centred on x: a trunk and tiers that narrow upwards, snow on each tier."""
    d = ImageDraw.Draw(img)
    rows = [1, 1, 7, 5, 5, 3, 3, 1, 1]  # width in blocks, from the bottom
    snowy = {3, 5, 7, 8}                 # rows whose top is a tier's ledge (or the tip)
    y = ground
    for r, wide in enumerate(rows):
        y -= block
        x0 = x - wide * block / 2
        colour = trunk if r < 2 else foliage
        d.rectangle([round(x0), y, round(x0 + wide * block) - 1, y + block - 1], fill=colour)
        if r in snowy:
            cap = max(2, block // 3)
            d.rectangle([round(x0), y, round(x0 + wide * block) - 1, y + cap - 1], fill=snow)
        if r == 2:  # snow on the ledge of the bottom tier, both sides of the next one
            cap = max(2, block // 3)
            d.rectangle([round(x0), y, round(x0 + block) - 1, y + cap - 1], fill=snow)
            d.rectangle([round(x0 + (wide - 1) * block), y, round(x0 + wide * block) - 1, y + cap - 1], fill=snow)


def _cabin(img, x, ground, block, roof_snow):
    """A small log cabin with two warm windows under a roof full of snow; its light is part of the picture."""
    d = ImageDraw.Draw(img)
    w, h = 7 * block, 4 * block
    x0 = x - w // 2
    top = ground - h
    _glow(img, x, top + h * 0.6, w * 1.3, (255, 168, 76), 0.34)
    d = ImageDraw.Draw(img)
    d.rectangle([x0, top, x0 + w - 1, ground - 1], fill=WOOD)
    for i in range(1, 4):  # the logs
        d.rectangle([x0, top + i * block - 1, x0 + w - 1, top + i * block - 1], fill=(30, 19, 15))
    # the chimney, then the roof: steps of snow with a dark eave under them
    d.rectangle([x0 + 5 * block, top - 4 * block, x0 + 6 * block - 1, top - 1], fill=(34, 24, 22))
    d.rectangle([x0 + 5 * block - 1, top - 4 * block - block // 2, x0 + 6 * block, top - 4 * block], fill=roof_snow)
    shade = _blend(roof_snow, (20, 28, 50), 0.35)
    for step in range(4):
        rx0 = x0 - block + step * block
        rx1 = x0 + w + block - step * block - 1
        ry = top - (step + 1) * block
        d.rectangle([rx0, ry, rx1, ry + block - 1], fill=roof_snow)
        d.rectangle([rx0 + (rx1 - rx0) // 2 + 1, ry, rx1, ry + block - 1], fill=shade)  # the side away from the moon
    d.rectangle([x0 - block, top - 1, x0 + w + block - 1, top + max(1, block // 3) - 1], fill=(22, 15, 12))
    for wx in (x0 + block, x0 + 4 * block):
        d.rectangle([wx, top + block, wx + 2 * block - 1, top + 3 * block - 1], fill=WINDOW)
        frame = (128, 72, 36)
        d.rectangle([wx + block - 1, top + block, wx + block, top + 3 * block - 1], fill=frame)
        d.rectangle([wx, top + 2 * block - 1, wx + 2 * block - 1, top + 2 * block], fill=frame)


def _lights(img, x, ground, block):
    """Coloured lights and a star on a spruce (drawn by _spruce with the same block size)."""
    d = ImageDraw.Draw(img)
    colours = [(255, 92, 82), (255, 206, 90), (110, 196, 255), (120, 226, 140)]
    rows = [(3, 6), (4, 4), (5, 4), (6, 2), (7, 2)]  # foliage row, how wide the lights go (blocks)
    k = 0
    for row, wide in rows:
        y = ground - (row + 1) * block + block // 2
        for i in range(wide + 1):
            lx = round(x - wide * block / 2 + i * block)
            c = colours[k % len(colours)]
            k += 1
            _glow(img, lx, y, block * 1.6, c, 0.35)
            d = ImageDraw.Draw(img)
            d.rectangle([lx - 1, y - 1, lx, y], fill=c)
    sy = ground - 9 * block - block // 2
    _glow(img, x, sy, block * 3, (255, 214, 110), 0.5)
    d = ImageDraw.Draw(img)
    d.rectangle([x - 2, sy - 2, x + 1, sy + 1], fill=(255, 230, 150))


def _moon_light(img):
    """Only the moon's light: the client draws the moon itself on top of the menu's shade (christmas.json "moon"),
    so it stays bright – a picture under the shade would come out grey."""
    x, y, s = MOON
    _glow(img, x + s / 2, y + s / 2, 230, (140, 168, 255), 0.30)
    _glow(img, x + s / 2, y + s / 2, 80, (210, 222, 255), 0.50)


def _stars(img, horizon):
    rnd = random.Random(2024)
    d = ImageDraw.Draw(img)
    mx, my, ms = MOON
    for _ in range(170):
        x = rnd.randrange(0, W)
        y = int(rnd.random() ** 1.6 * horizon)
        if math.hypot(x - mx - ms / 2, y - my - ms / 2) < 90:
            continue
        size = 2 if rnd.random() < 0.75 else 3
        bright = rnd.uniform(0.35, 1.0) * (1 - 0.6 * y / horizon)
        base = img.getpixel((x, y))[:3]
        d.rectangle([x, y, x + size - 1, y + size - 1], fill=_blend(base, STAR, bright))
        if size == 3 and bright > 0.75:  # a few bright ones with a little cross
            arm = _blend(base, STAR, bright * 0.45)
            d.rectangle([x - 2, y + 1, x - 1, y + 1], fill=arm)
            d.rectangle([x + 3, y + 1, x + 4, y + 1], fill=arm)
            d.rectangle([x + 1, y - 2, x + 1, y - 1], fill=arm)
            d.rectangle([x + 1, y + 3, x + 1, y + 4], fill=arm)


def _grid(img):
    """The faint 16-pixel grid all Hammer backgrounds have."""
    overlay = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(overlay)
    for x in range(0, W, 16):
        d.line([(x, 0), (x, H)], fill=(255, 255, 255, 7))
    for y in range(0, H, 16):
        d.line([(0, y), (W, y)], fill=(255, 255, 255, 7))
    img.alpha_composite(overlay)


def background():
    img = _sky()
    _moon_light(img)
    _stars(img, 400)
    far, mid, near = LAYERS
    tops = _hills(img, far)
    for x in (380, 470, 690, 812, 1100, 1236):
        _spruce(img, x, _ground(tops, x), 4, (24, 38, 66), (74, 96, 140), (26, 32, 50))
    _cabin(img, 600, _ground(tops, 600), 4, (150, 170, 206))
    tops = _hills(img, mid)
    for x in (236, 420, 900, 1010, 1180):
        _spruce(img, x, _ground(tops, x), 6, (12, 24, 40), (120, 142, 184), (20, 18, 24))
    _cabin(img, 664, _ground(tops, 664), 6, (190, 205, 232))
    _spruce(img, 556, _ground(tops, 556), 6, (12, 24, 40), (120, 142, 184), (20, 18, 24))
    _lights(img, 556, _ground(tops, 556), 6)
    tops = _hills(img, near)
    for x in (88, 300, 520, 860, 1250):
        _spruce(img, x, _ground(tops, x), 8, (8, 16, 28), (168, 186, 220), (16, 12, 14))
    _grid(img)
    out = img.convert('RGB')
    path = os.path.join(TEX, 'christmas_background.png')
    out.save(path, optimize=True)
    gen_logo.write_mcmeta(path, True)
    return out


# ───────────────────────────── output ─────────────────────────────


def preview(path, atlas, levels):
    """The hat on the logo at the menu's sizes, on the menu's dark brown."""
    shown = [lv for lv in levels if lv[0] in (64, 113, 200, 354)]
    width = sum(lv[0] + 60 for lv in shown) + 40
    sheet = Image.new('RGBA', (width, 460), (20, 14, 8, 255))
    x = 40
    for s, u, v, w, h, dx, dy in shown:
        part = atlas.crop((u, v, u + w, v + h))
        sheet.alpha_composite(part, (x + dx, 60 + dy + 30))
        sheet.alpha_composite(gen_logo.mark(s), (x, 90))
        x += s + 60
    sheet.save(path)
    print('preview', path)


def main():
    atlas, levels = hat_atlas()
    with open(os.path.join(OUT, 'christmas.json'), 'w', encoding='utf-8') as f:
        json.dump({'hat': {'width': atlas.width, 'height': atlas.height, 'levels': levels},
                   'moon': {'background': [W, H], 'square': list(MOON), 'craters': [list(c) for c in CRATERS]}}, f, separators=(',', ':'))
        f.write('\n')
    bg = background()
    print(f'christmas_hat.png {atlas.width}x{atlas.height} ({len(levels)} sizes), christmas_background.png {bg.width}x{bg.height}')
    if '--preview' in sys.argv:
        preview(sys.argv[sys.argv.index('--preview') + 1], atlas, levels)


if __name__ == '__main__':
    main()
