#!/usr/bin/env python3
"""Draws the pictures of Reakcje (core/Reactions.java) – one atlas, textures/reactions.png: a row of 32 × 32 cells in
the order of Reactions.IDS (gg, heart, laugh, thumbsup, wow, sad, fire, hammer). Pixel art drawn here pixel by pixel
(no emoji font, nothing taken from anywhere): flat colours with a light and a shaded side, and a dark outline round
every picture so it reads over a bright sky, snow or a dark cave alike. The texture has no .mcmeta: the game draws it
with sharp pixels at any size. The hammer is the logo's own pixel hammer (gen_logo.sprite).

    python3 tools/gen_reactions.py [--sheet <dir>]     (from hammer-client/; --sheet also writes the pictures at 1× and 4×)
"""
import math
import os
import sys

from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gen_logo  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TEX = os.path.join(ROOT, 'common/src/main/resources/assets/hammerclient/textures')
IDS = ['gg', 'heart', 'laugh', 'thumbsup', 'wow', 'sad', 'fire', 'hammer']
CELL = 32
OUTLINE = (27, 15, 7, 255)


def hexc(h, a=255):
    h = h.lstrip('#')
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), a)


class Pic:
    """A CELL × CELL picture to paint pixel by pixel; None = see-through."""

    def __init__(self):
        self.px = [[None] * CELL for _ in range(CELL)]

    def put(self, x, y, c):
        if 0 <= x < CELL and 0 <= y < CELL:
            self.px[y][x] = c

    def fill(self, inside, colour):
        """Every pixel whose middle is inside(x, y) gets `colour` (a colour, or a function (x, y) → colour)."""
        for y in range(CELL):
            for x in range(CELL):
                if inside(x + 0.5, y + 0.5):
                    self.px[y][x] = colour(x + 0.5, y + 0.5) if callable(colour) else colour

    def rows(self, x0, y0, rows, palette):
        for dy, row in enumerate(rows):
            for dx, ch in enumerate(row):
                if ch in palette:
                    self.put(x0 + dx, y0 + dy, palette[ch])

    def image(self):
        im = Image.new('RGBA', (CELL, CELL), (0, 0, 0, 0))
        for y in range(CELL):
            for x in range(CELL):
                if self.px[y][x]:
                    im.putpixel((x, y), self.px[y][x])
        return im


def outlined(im):
    """A dark line round everything that is drawn (the 8 pixels around each)."""
    out = im.copy()
    a = im.load()
    o = out.load()
    for y in range(CELL):
        for x in range(CELL):
            if a[x, y][3]:
                continue
            near = any(0 <= x + dx < CELL and 0 <= y + dy < CELL and a[x + dx, y + dy][3] for dx in (-1, 0, 1) for dy in (-1, 0, 1))
            if near:
                o[x, y] = OUTLINE
    return out


def shade(cx, cy, r, light, base, dark):
    """A ball's three tones: lit towards the top left, in shadow at the bottom right."""
    def colour(x, y):
        nx, ny = (x - cx) / r, (y - cy) / r
        k = -0.62 * nx - 0.78 * ny
        return light if k > 0.45 else dark if k < -0.5 else base
    return colour


def disk(cx, cy, r):
    return lambda x, y: (x - cx) ** 2 + (y - cy) ** 2 <= r * r


def face(p):
    """The yellow face of the smileys."""
    p.fill(disk(16, 16.5, 13), shade(16, 16.5, 13, hexc('FFE27A'), hexc('FFC93D'), hexc('E89A1F')))


EYE = hexc('4A2A12')


def gg():
    p = Pic()
    # a speech bubble with its tail at the bottom left
    bubble = lambda x, y: (2 <= x <= 30 and 6 <= y <= 24) and not any(
        (x - cx) ** 2 + (y - cy) ** 2 > 25 and (x < cx if cx < 16 else x > cx) and (y < cy if cy < 15 else y > cy)
        for cx, cy in ((7, 11), (25, 11), (7, 19), (25, 19)))
    tail = lambda x, y: 6 <= x <= 12 and 23 <= y <= 29 and (x - 6) <= (29 - y) * 0.9 + 0.5 and y <= 23 + (12 - x) * 1.1
    p.fill(lambda x, y: bubble(x, y) or tail(x, y), lambda x, y: hexc('E3D2B6') if y > 21 else hexc('FFF6E6'))
    g = ['.######.',
         '###..###',
         '###.....',
         '###.####',
         '###.####',
         '###...##',
         '###...##',
         '.#######']
    pal = {'#': hexc('E8892F')}
    p.rows(6, 11, g, pal)
    p.rows(17, 11, g, pal)
    # the lower half of the letters a shade darker: they look cut in
    for y in range(15, 19):
        for x in range(6, 26):
            if p.px[y][x] == pal['#']:
                p.px[y][x] = hexc('C2651A')
    return p


def heart():
    p = Pic()
    def inside(x, y):
        u, v = (x - 16) / 13.5, -(y - 15.2) / 12.5
        return (u * u + v * v - 1) ** 3 - u * u * v ** 3 <= 0
    p.fill(inside, shade(16, 15, 13, hexc('FF8FA3'), hexc('FF3B5C'), hexc('C81E3C')))
    for x, y in ((8, 8), (9, 8), (8, 9), (10, 7)):
        p.put(x, y, hexc('FFFFFF'))
    return p


def laugh():
    p = Pic()
    face(p)
    # happy closed eyes ^ ^
    for x0 in (8, 18):
        for i, (dx, dy) in enumerate(((0, 3), (1, 2), (2, 1), (3, 1), (4, 2), (5, 3))):
            p.put(x0 + dx, 9 + dy, EYE)
            p.put(x0 + dx, 10 + dy, EYE)
    # a wide open laugh: teeth on top, the tongue below
    mouth = lambda x, y: y >= 17 and (x - 16) ** 2 / 81 + (y - 17) ** 2 / 64 <= 1
    p.fill(mouth, lambda x, y: hexc('FFFFFF') if y < 19 else hexc('F0626E') if (x - 16) ** 2 / 25 + (y - 25) ** 2 / 9 <= 1 else hexc('6B1E16'))
    # tears of joy flying off
    for x, y in ((4, 13), (3, 14), (4, 14), (3, 15), (27, 13), (28, 14), (27, 14), (28, 15)):
        p.put(x, y, hexc('7FD3FF'))
    p.put(3, 13, hexc('D9F3FF'))
    p.put(28, 13, hexc('D9F3FF'))
    return p


def thumbsup():
    p = Pic()
    skin, skin_d, line, light = hexc('F7C68B'), hexc('D9955A'), hexc('A9662F'), hexc('FFE1B8')
    # the thumb, pointing up
    p.fill(lambda x, y: 11 <= x <= 17 and 3 <= y <= 15 and not ((x < 12 or x > 16) and y < 5), lambda x, y: light if x < 13 else skin)
    # the fist: four folded fingers
    p.fill(lambda x, y: 10 <= x <= 25 and 13 <= y <= 27 and not ((x > 24) and (y < 14 or y > 26)), lambda x, y: skin_d if x > 22 else skin)
    for y in (17, 21, 25):
        for x in range(17, 25):
            p.put(x, y, line)
    for y in range(14, 27):
        p.put(16, y, line)
    # the sleeve
    p.fill(lambda x, y: 4 <= x <= 9 and 13 <= y <= 28, lambda x, y: hexc('7FD0FF') if x < 6 else hexc('3BA4F0'))
    for y in range(13, 29):
        p.put(9, y, hexc('1E6FB8'))
    return p


def wow():
    p = Pic()
    face(p)
    # eyebrows up high
    for x0 in (7, 19):
        for dx, dy in ((0, 2), (1, 1), (2, 0), (3, 0), (4, 1)):
            p.put(x0 + dx, 6 + dy, EYE)
    # wide eyes
    for cx in (10, 22):
        p.fill(disk(cx, 12.5, 3.2), hexc('FFFFFF'))
        p.fill(disk(cx, 13, 1.6), EYE)
    # the round "oh!"
    p.fill(lambda x, y: (x - 16) ** 2 / 12.5 + (y - 22) ** 2 / 20 <= 1, hexc('6B1E16'))
    p.fill(lambda x, y: (x - 16) ** 2 / 6 + (y - 24.2) ** 2 / 3 <= 1, hexc('F0626E'))
    return p


def sad():
    p = Pic()
    face(p)
    # brows tilted up in the middle
    for x0, d in ((7, 1), (20, -1)):
        for i in range(5):
            p.put(x0 + i, 8 + (i if d < 0 else 4 - i) // 2, EYE)
    for cx in (11, 21):
        p.fill(lambda x, y, cx=cx: (x - cx) ** 2 / 2.3 + (y - 13.5) ** 2 / 4 <= 1, EYE)
    # the frown
    for x in range(10, 23):
        y = 24 - round(3.2 * math.sin(math.pi * (x - 10) / 12))
        p.put(x, y, EYE)
        p.put(x, y + 1, EYE)
    # a tear
    p.fill(lambda x, y: (x - 9.5) ** 2 + (y - 20) ** 2 <= 4 or (8.5 <= x <= 10.5 and 16 <= y <= 19 and abs(x - 9.5) <= (y - 16) * 0.5 + 0.2), hexc('7FD3FF'))
    p.put(9, 18, hexc('D9F3FF'))
    return p


def fire():
    p = Pic()

    def flame(scale, lift):
        def inside(x, y):
            # a round base and a tip licking up and leaning to the right
            cx, cy, r = 16, 21 + lift, 9.5 * scale
            if (x - cx) ** 2 + (y - cy) ** 2 <= r * r:
                return True
            top = cy - 19 * scale
            if not (top <= y <= cy):
                return False
            t = (cy - y) / (cy - top)
            mid = cx + 3.2 * scale * math.sin(t * math.pi * 0.9) - 1.0 * t
            half = r * (1 - t) ** 0.9
            # a side tongue on the left
            tongue = (x - (cx - 6 * scale)) ** 2 / (2.4 * scale) ** 2 + (y - (cy - 8 * scale)) ** 2 / (4.5 * scale) ** 2 <= 1
            return abs(x - mid) <= half or tongue
        return inside
    p.fill(flame(1.0, 0), hexc('E8361C'))
    p.fill(flame(0.74, 1.2), hexc('FF8A1F'))
    p.fill(flame(0.46, 2.6), hexc('FFD84A'))
    p.fill(flame(0.22, 3.6), hexc('FFF8D0'))
    return p


def hammer():
    p = Pic()
    im = gen_logo.sprite(32, sparks=False)
    box = im.getbbox()
    im = im.crop(box)
    ox, oy = (CELL - im.width) // 2, (CELL - im.height) // 2
    for y in range(im.height):
        for x in range(im.width):
            c = im.getpixel((x, y))
            if c[3] > 0:
                p.put(ox + x, oy + y, (c[0], c[1], c[2], 255))
    # two sparks of the logo's gold, where the head strikes
    for x, y in ((27, 3), (29, 7)):
        if p.px[y][x] is None:
            p.put(x, y, hexc('FFF1C2'))
    return p


DRAW = {'gg': gg, 'heart': heart, 'laugh': laugh, 'thumbsup': thumbsup, 'wow': wow, 'sad': sad, 'fire': fire, 'hammer': hammer}


def atlas():
    out = Image.new('RGBA', (CELL * len(IDS), CELL), (0, 0, 0, 0))
    for i, rid in enumerate(IDS):
        out.paste(outlined(DRAW[rid]().image()), (i * CELL, 0))
    return out


def sheet(im, scale):
    """The atlas over a sky, grass and a dark cave, so the outline can be judged."""
    w, h = im.width * scale, im.height * scale
    bg = Image.new('RGBA', (w, h * 3 + 8), (0, 0, 0, 255))
    for k, colour in enumerate(((135, 190, 255, 255), (98, 160, 66, 255), (24, 20, 28, 255))):
        band = Image.new('RGBA', (w, h), colour)
        band.alpha_composite(im.resize((w, h), Image.NEAREST))
        bg.paste(band, (0, k * (h + 4)))
    return bg


def main():
    im = atlas()
    os.makedirs(TEX, exist_ok=True)
    im.save(os.path.join(TEX, 'reactions.png'), optimize=True)
    if '--sheet' in sys.argv:
        out = sys.argv[sys.argv.index('--sheet') + 1]
        os.makedirs(out, exist_ok=True)
        sheet(im, 1).save(os.path.join(out, 'reakcje-1x.png'))
        sheet(im, 4).save(os.path.join(out, 'reakcje-4x.png'))
    print('reactions.png', im.size)


if __name__ == '__main__':
    main()
