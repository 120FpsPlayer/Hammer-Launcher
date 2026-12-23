#!/usr/bin/env python3
"""
Tytuły nad nickiem: draws the 28 titles – like a rank tag in a premium lobby: heavy pixel letters of our own (titlefont.py) in
two colours running into each other, with a lit top edge, a dark thickness and an outline, the title's own little picture on the
left (titleicons.py), and for the best eight a plate with a lit border and a soft glow.

assets/hammerclient/titles.json is the one list: "styles" (the names in both languages, the two colours, the picture's number, plate
or not) is written by hand and read here; everything else in it is written by this script and read by the mod (core/Titles).

    python3 tools/gen_titles.py          → textures/titles_pl.png, titles_en.png (+ .mcmeta), titles.json and the launcher's
                                           assets/titles/<id>.png, <id>-en.png (64 px high, transparent)
    python3 tools/gen_titles.py sheet x.png [scale]   → every title on grass, sky and night, to look at

An atlas holds every title four times – LEVELS: at 4, 2, 1 and ½ texels per pixel – so that a title far away is drawn from a
small picture (the game has no mip levels here and a big one would flicker); then once more as a mask at 2, the letters and
the border in white, which the moving shine is drawn with; and one spark. A title's place at level 0 is in the json, the other
levels are that divided by 2, 4, 8 plus the level's corner.
"""
import json
import os
import sys

import numpy as np
from PIL import Image

import titlefont
from titleicons import ICONS

HERE = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.join(HERE, '..', 'common', 'src', 'main', 'resources', 'assets', 'hammerclient')
LAUNCHER = os.path.join(HERE, '..', '..', 'hammer-launcher', 'src', 'renderer', 'assets', 'titles')
FILE = os.path.join(ASSETS, 'titles.json')

UNIT = 4        # texels per pixel of the drawing at level 0
HEIGHT = 16     # a title's height, in pixels of the drawing
TEXT_Y = 2      # where the font's top row lies
ICON_Y = 1      # where the picture's top row lies
CENTRE = 7.0    # the middle of the letters and of the picture
ATLAS_W = 1024
PAD = 8         # between titles at level 0: one texel at the smallest level
LEVELS = [1, 2, 4, 8]


def rgb(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], float) / 255


def mix(a, b, t):
    return a + (b - a) * t


def grown(m, r=1, corners=True):
    """The shape and everything within r pixels of it."""
    out = m.copy()
    for _ in range(r):
        p = np.pad(out, 1)
        n = p[1:-1, 1:-1] | p[:-2, 1:-1] | p[2:, 1:-1] | p[1:-1, :-2] | p[1:-1, 2:]
        if corners:
            n |= p[:-2, :-2] | p[:-2, 2:] | p[2:, :-2] | p[2:, 2:]
        out = n
    return out


def moved(m, dx, dy):
    out = np.zeros_like(m)
    h, w = m.shape
    ys, xs = np.nonzero(m)
    ok = (ys + dy >= 0) & (ys + dy < h) & (xs + dx >= 0) & (xs + dx < w)
    out[ys[ok] + dy, xs[ok] + dx] = m[ys[ok], xs[ok]]
    return out


def up(m, n=UNIT):
    return np.repeat(np.repeat(m, n, 0), n, 1)


class Canvas:
    """A picture with straight alpha, written by laying colours over each other."""

    def __init__(self, w, h):
        self.rgb = np.zeros((h, w, 3))
        self.a = np.zeros((h, w))

    def lay(self, colour, alpha):
        colour = np.broadcast_to(colour, self.rgb.shape)
        alpha = np.broadcast_to(np.asarray(alpha, float), self.a.shape)
        out = alpha + self.a * (1 - alpha)
        safe = np.where(out > 0, out, 1)[..., None]
        self.rgb = (colour * alpha[..., None] + self.rgb * (self.a * (1 - alpha))[..., None]) / safe
        self.a = out


def draw(style, name):
    """One title at level 0 → (Canvas, the shine's mask at level 0), as wide as it needs."""
    plate = bool(style.get('plate'))
    c1, c2 = rgb(style['colors'][0]), rgb(style['colors'][1])
    side = 5 if plate else 1
    icon_name, palette, rows = ICONS[style['icon']]
    icon_w = max(len(r) for r in rows)
    text = titlefont.mask(name)
    text_x = side + icon_w + 3
    W = text_x + text.shape[1] + (side + 1 if plate else 2)
    letters = np.zeros((HEIGHT, W), bool)
    letters[TEXT_Y:TEXT_Y + text.shape[0], text_x:text_x + text.shape[1]] = text.astype(bool)
    icon = np.zeros((HEIGHT, W), bool)
    icon_rgb = np.zeros((HEIGHT, W, 3))
    for y, row in enumerate(rows):
        for x, ch in enumerate(row):
            if ch != '.':
                icon[ICON_Y + y, side + x] = True
                icon_rgb[ICON_Y + y, side + x] = rgb(palette[ch])

    w, h = W * UNIT, HEIGHT * UNIT
    out = Canvas(w, h)
    fx = (np.arange(w) + .5) / UNIT
    fy = (np.arange(h) + .5) / UNIT
    X, Y = np.meshgrid(fx, fy)
    along = np.clip((X - text_x) / max(1, text.shape[1]), 0, 1)
    along = along * along * (3 - 2 * along)
    two = mix(c1, c2, along[..., None])
    dark = mix(mix(c1, c2, .5), np.array([.02, .02, .06]), .86)
    shine = np.zeros((h, w))

    if plate:
        x0, x1, y0, y1 = 3, W - 2, 1, 14
        cut = 2
        # how far inside the plate a point is (its corners are cut), in pixels of the drawing
        inside = np.minimum.reduce([X - x0, x1 - X, Y - y0, y1 - Y,
                                    ((X - x0) + (Y - y0) - cut) * .7071, ((x1 - X) + (Y - y0) - cut) * .7071,
                                    ((X - x0) + (y1 - Y) - cut) * .7071, ((x1 - X) + (y1 - Y) - cut) * .7071])
        wide = np.clip((X - x0) / (x1 - x0), 0, 1)
        edge = mix(c1, c2, wide[..., None])
        # the glow outside: in steps, like everything here, and never under a tenth (the game drops what is fainter)
        for reach, alpha in ((2, .16), (1, .34)):
            out.lay(edge, np.where((inside < 0) & (inside > -reach), alpha, 0))
        body = mix(edge * .34, edge * .10, np.clip((Y - y0) / (y1 - y0), 0, 1)[..., None])
        out.lay(body, np.where(inside >= 0, .93, 0))
        # slanted light in the plate, and the light its upper half catches
        stripe = ((X + Y) % 9) < 3
        out.lay(edge, np.where((inside >= 1) & stripe, .10, 0))
        out.lay(np.ones(3), np.where((inside >= 1) & (Y < CENTRE), .07 * (1 - (Y - y0) / (CENTRE - y0)), 0))
        border = (inside >= 0) & (inside < 1)
        lit = mix(edge, np.ones(3), np.clip(.55 - (Y - y0) / 14, 0, 1)[..., None])
        out.lay(mix(lit, edge * .62, np.clip((Y - 9) / 5, 0, 1)[..., None]), np.where(border, 1, 0))
        out.lay(np.zeros(3), np.where((inside >= 1) & (inside < 1.5), .42, 0))
        shine = np.maximum(shine, np.where(border, .9, np.where(inside >= 1, .16, 0)))

    # the dark outline, round the letters with their thickness and round the picture
    thick = moved(letters, 0, 1) | letters
    round_text, round_icon = grown(thick), grown(icon, 1, False)
    out.lay(dark, np.where(up(round_text | round_icon), 1, 0))
    # the letters' thickness, then their faces
    out.lay(two * .42, np.where(up(thick & ~letters), 1, 0))
    big = up(letters)
    top = big & ~np.vstack([np.zeros((1, w), bool), big[:-1]])
    left = big & ~np.hstack([np.zeros((h, 1), bool), big[:, :-1]])
    low = big & ~np.vstack([big[1:], np.zeros((1, w), bool)])
    down = np.clip((Y - (TEXT_Y + 1)) / 8, 0, 1)
    face = mix(two, np.ones(3), (.50 * (1 - down) ** 1.7)[..., None])
    face = np.where((Y > CENTRE)[..., None], face * (.97 - .11 * np.clip((Y - CENTRE) / 4, 0, 1))[..., None], face)
    out.lay(face, np.where(big, 1, 0))
    out.lay(np.ones(3), np.where(left, .28, 0))
    out.lay(np.ones(3), np.where(top, .72, 0))
    out.lay(two * .55, np.where(low, .45, 0))
    # the picture, lit from above like the letters
    big = up(icon)
    top = big & ~np.vstack([np.zeros((1, w), bool), big[:-1]])
    low = big & ~np.vstack([big[1:], np.zeros((1, w), bool)])
    out.lay(np.stack([up(icon_rgb[..., i]) for i in range(3)], -1), np.where(big, 1, 0))
    out.lay(np.ones(3), np.where(top, .38, 0))
    out.lay(np.zeros(3), np.where(low, .22, 0))
    shine = np.where(up(round_text | round_icon), 0, shine)
    shine = np.maximum(shine, np.where(up(letters), 1, 0))
    shine = np.maximum(shine, np.where(up(icon), .62, 0))
    return out, shine


def smaller(c, a, n):
    """n × n texels into one, weighing the colours with their alpha."""
    if n == 1:
        return c, a
    h, w = a.shape
    sum_a = a.reshape(h // n, n, w // n, n).sum((1, 3))
    sum_c = (c * a[..., None]).reshape(h // n, n, w // n, n, 3).sum((1, 3))
    return sum_c / np.where(sum_a > 0, sum_a, 1)[..., None], sum_a / (n * n)


def bled(c, a):
    """The see-through texels take the colour of their neighbours, so a smoothed edge does not go black."""
    c, known = c.copy(), a > 0
    for _ in range(3):
        p, k = np.pad(c * known[..., None], ((1, 1), (1, 1), (0, 0))), np.pad(known.astype(float), 1)
        s, n = np.zeros_like(c), np.zeros_like(a)
        for dy in (0, 1, 2):
            for dx in (0, 1, 2):
                s += p[dy:dy + a.shape[0], dx:dx + a.shape[1]]
                n += k[dy:dy + a.shape[0], dx:dx + a.shape[1]]
        fill = ~known & (n > 0)
        c[fill] = s[fill] / n[fill][:, None]
        known |= fill
    return c


def image(c, a):
    return Image.fromarray((np.dstack([np.clip(c, 0, 1), np.clip(a, 0, 1)]) * 255 + .5).astype(np.uint8), 'RGBA')


def spark(n=32):
    """A four-pointed spark: a hot middle, long thin points, a soft light round it."""
    y, x = np.mgrid[0:n, 0:n]
    x, y = (x + .5) / n * 2 - 1, (y + .5) / n * 2 - 1
    r = np.hypot(x, y)
    a = np.clip(1.25 - r * 4.2, 0, 1) + np.clip(1 - np.abs(x) * 11 - np.abs(y) * 1.12, 0, 1) + np.clip(1 - np.abs(y) * 11 - np.abs(x) * 1.12, 0, 1)
    a += .34 * np.clip(1 - r * 1.5, 0, 1)
    return np.ones((n, n, 3)), np.clip(a, 0, 1)


def atlas(titles, lang):
    """The atlas of a language → (Image, its part of titles.json)."""
    drawn = {i: draw(s, s[lang]) for i, s in titles.items()}
    rects, x, y = {}, 0, 0
    step = HEIGHT * UNIT + PAD
    # the widest first, each into the first row it fits in
    lines = []
    for i in sorted(drawn, key=lambda k: -drawn[k][0].a.shape[1]):
        w = drawn[i][0].a.shape[1]
        w8 = -(-w // 8) * 8
        line = next((l for l in lines if l[0] + w8 <= ATLAS_W), None)
        if line is None:
            line = [0, len(lines) * step]
            lines.append(line)
        rects[i] = [line[0], line[1], w]
        line[0] += w8 + PAD
    H = len(lines) * step
    corners, below = [], 0
    for n in LEVELS:
        corners.append([0, below] if n < 4 else [ATLAS_W // 2 if n == 8 else 0, below])
        if n != 4:
            below += H // n if n != 8 else 0
    corners[3] = [ATLAS_W // 4 + 8, corners[2][1]]
    mask_at = [ATLAS_W // 2, corners[1][1]]
    spark_at = [ATLAS_W // 2, corners[2][1] + 8, 32]
    total = corners[2][1] + H // 4
    c, a = np.zeros((total, ATLAS_W, 3)), np.zeros((total, ATLAS_W))

    def put(cx, cy, colour, alpha):
        h, w = alpha.shape
        c[cy:cy + h, cx:cx + w] = colour
        a[cy:cy + h, cx:cx + w] = alpha

    for i, (canvas, shine) in drawn.items():
        rx, ry, w = rects[i]
        grow = -(-w // 8) * 8 - w
        col, al = np.pad(canvas.rgb, ((0, 0), (0, grow), (0, 0))), np.pad(canvas.a, ((0, 0), (0, grow)))
        for n, (ox, oy) in zip(LEVELS, corners):
            put(ox + rx // n, oy + ry // n, *smaller(col, al, n))
        _, m = smaller(np.ones_like(col), np.pad(shine, ((0, 0), (0, grow))), 2)
        put(mask_at[0] + rx // 2, mask_at[1] + ry // 2, np.ones((*m.shape, 3)), m)
    put(spark_at[0], spark_at[1], *spark())
    return image(bled(c, a), a), {'atlas': [ATLAS_W, total], 'levels': [[ox, oy, n] for n, (ox, oy) in zip(LEVELS, corners)],
                                  'mask': mask_at, 'spark': spark_at, 'rects': {i: rects[i] for i in titles}}


def read():
    with open(FILE, encoding='utf-8') as f:
        return json.load(f)


def write(data):
    """One title a line: the file is read by people too."""
    out = ['{', '  "//": %s,' % json.dumps(data['//'], ensure_ascii=False), '  "height": %d,' % HEIGHT, '  "unit": %d,' % UNIT, '  "styles": {']
    out.append(',\n'.join('    %s: %s' % (json.dumps(i), json.dumps(s, ensure_ascii=False)) for i, s in data['styles'].items()))
    out.append('  },')
    for n, lang in enumerate(('pl', 'en')):
        d = data[lang]
        out.append('  "%s": {' % lang)
        out.append('    "atlas": %s, "levels": %s, "mask": %s, "spark": %s,' % tuple(json.dumps(d[k]) for k in ('atlas', 'levels', 'mask', 'spark')))
        out.append('    "rects": {')
        out.append(',\n'.join('      %s: %s' % (json.dumps(i), json.dumps(r)) for i, r in d['rects'].items()))
        out.append('    }')
        out.append('  }' + (',' if n == 0 else ''))
    out.append('}')
    with open(FILE, 'w', encoding='utf-8') as f:
        f.write('\n'.join(out) + '\n')


def sheet(data, path, scale=1):
    """Every title over three grounds."""
    cells = [(i, lang) for i in data['styles'] for lang in ('pl', 'en')]
    cw, ch, cols = 520, 80, 4
    im = Image.new('RGBA', (cw * cols, ch * -(-len(cells) // cols)), (120, 170, 235, 255))
    for n, (i, lang) in enumerate(cells):
        x, y = n % cols * cw, n // cols * ch
        im.paste([(128, 178, 240, 255), (92, 140, 62, 255), (18, 20, 34, 255)][n // cols % 3], (x, y, x + cw, y + ch))
        canvas, _ = draw(data['styles'][i], data['styles'][i][lang])
        t = image(canvas.rgb, canvas.a)
        im.alpha_composite(t, (x + 12, y + 8))
    if scale != 1:
        im = im.resize((int(im.width * scale), int(im.height * scale)), Image.LANCZOS)
    im.convert('RGB').save(path)


def main():
    data = read()
    if len(sys.argv) > 2 and sys.argv[1] == 'sheet':
        return sheet(data, sys.argv[2], float(sys.argv[3]) if len(sys.argv) > 3 else 1)
    os.makedirs(LAUNCHER, exist_ok=True)
    for lang in ('pl', 'en'):
        im, data[lang] = atlas(data['styles'], lang)
        name = os.path.join(ASSETS, 'textures', 'titles_%s.png' % lang)
        im.save(name, optimize=True)
        with open(name + '.mcmeta', 'w') as f:
            f.write('{\n  "texture": { "blur": true, "clamp": true }\n}\n')
        for i, s in data['styles'].items():
            canvas, _ = draw(s, s[lang])
            image(bled(canvas.rgb, canvas.a), canvas.a).save(os.path.join(LAUNCHER, i + ('' if lang == 'pl' else '-en') + '.png'), optimize=True)
    write(data)
    print('%d titles in two languages, atlases %s and %s' % (len(data['styles']), data['pl']['atlas'], data['en']['atlas']))


if __name__ == '__main__':
    main()
