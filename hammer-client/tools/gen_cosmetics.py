#!/usr/bin/env python3
"""Draws the moving Hammer+ capes and the cosmetics Hammer Client puts on players (wings, a halo, hats, pets).

    python3 tools/gen_cosmetics.py [--mod-only]

Moving capes are vertical strips: FRAMES pictures of the standard cape layout (64×32 at 4×, so 256×128 each), one
under the other, the first one at the top, played FPS frames per second in a loop. The mod cuts a strip into one
texture per frame; the launcher shows the same strip frame by frame. Both learn frames and fps from the cape lists
(capes.json, written by gen_capes.py – this script runs it at the end).
    common/src/main/resources/assets/hammerclient/textures/capes/<id>.png     (mod)
    ../hammer-launcher/src/renderer/assets/capes/<id>.png                      (launcher)

Cosmetics are a few boxes on the head or the body, built the way Minecraft builds its models: the six faces of a
box come from one unfolded area of the texture (top and bottom in the first row, then right, front, left and back
side by side). This script places those areas in the texture, paints them and writes where they are:
    common/src/main/resources/assets/hammerclient/cosmetics.json               (boxes, textures, animations)
    common/src/main/resources/assets/hammerclient/textures/cosmetics/<id>.png
The launcher gets flat pictures of the same things for its tiles and its skin preview (front and back view, placed in
skin pixels: the head is x 4–12, y 0–8, the figure is 16×32):
    ../hammer-launcher/src/renderer/assets/cosmetics/cosmetics.json + <id>-front.png / <id>-back.png
--mod-only writes just the mod's files and leaves the launcher's alone. The logo on the capes is the pixel-art hammer
of gen_logo.py.
"""
import copy
import json
import math
import os
import random
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MOD = os.path.join(ROOT, 'common/src/main/resources/assets/hammerclient')
LAUNCHER = os.path.join(ROOT, '..', 'hammer-launcher', 'src', 'renderer', 'assets')
MOD_ONLY = '--mod-only' in sys.argv

# ───────────────────────────── moving capes ─────────────────────────────
S = 4  # pixels per texel of the 64×32 cape layout
FRAMES = 16
FPS = 10
# id: (Polish name, English name, the still cape older Hammer Clients show instead)
ANIMATED = {
    'flame': ('Płomień', 'Flame', 'ember'),
    'sparks': ('Iskry', 'Sparks', 'royal'),
    'waves': ('Fale', 'Waves', 'frost'),
    'aurora': ('Zorza', 'Aurora', 'frost'),
    'galaxy': ('Galaktyka', 'Galaxy', 'royal'),
}


def lerp(a, b, t):
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(len(a)))


def clamp01(v):
    return 0.0 if v < 0 else 1.0 if v > 1 else v


class Noise:
    """Value noise that repeats every `px` × `py` cells – so a picture made from it moves in a seamless loop."""

    def __init__(self, seed, px, py):
        rnd = random.Random(seed)
        self.px, self.py = px, py
        self.v = [[rnd.random() for _ in range(px)] for _ in range(py)]

    def at(self, x, y):
        x0, y0 = math.floor(x), math.floor(y)
        fx, fy = x - x0, y - y0
        fx, fy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
        v = self.v
        a = v[y0 % self.py][x0 % self.px]
        b = v[y0 % self.py][(x0 + 1) % self.px]
        c = v[(y0 + 1) % self.py][x0 % self.px]
        d = v[(y0 + 1) % self.py][(x0 + 1) % self.px]
        return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy


def palette(stops, t):
    """A colour from a list of (position, rgb) stops – picked, not blended, so it stays pixel art."""
    t = clamp01(t)
    best = stops[0][1]
    for pos, col in stops:
        if t >= pos:
            best = col
    return best


def logo_mark(n, tint, shade):
    """The logo's pixel-art hammer (gen_logo.py, the n × n one without sparks) in the tint, its darker pixels a step or
    two towards `shade` – so the head and the handle still read."""
    sys.dont_write_bytecode = True
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import gen_logo  # noqa: E402 – the same folder
    src = gen_logo.sprite(n, sparks=False)
    src = src.crop(src.getbbox())
    out = Image.new('RGBA', src.size, (0, 0, 0, 0))
    for y in range(src.height):
        for x in range(src.width):
            r, g, b, a = src.getpixel((x, y))
            if a:
                lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255
                out.putpixel((x, y), (*lerp(tint, shade, 0 if lum >= 0.68 else 0.2 if lum >= 0.5 else 0.4), 255))
    return out


def outline(mark, color):
    """The mark with a one-pixel outline around it."""
    w, h = mark.size
    out = Image.new('RGBA', (w + 2, h + 2), (0, 0, 0, 0))
    a = mark.getchannel('A')
    ring = Image.new('RGBA', mark.size, (*color, 255))
    ring.putalpha(a)
    for dx, dy in ((0, 1), (2, 1), (1, 0), (1, 2)):
        out.alpha_composite(ring, (dx, dy))
    out.alpha_composite(mark, (1, 1))
    return out


class Flame:
    """Fire licking up the cape: tongues of flame sway and rise from the bottom edge, embers fly up past the logo."""
    stops = [(0.0, None), (0.36, (82, 16, 6)), (0.46, (150, 30, 8)), (0.56, (212, 66, 12)), (0.66, (244, 122, 24)), (0.77, (255, 178, 54)), (0.88, (255, 226, 122)), (0.97, (255, 248, 214))]

    def __init__(self):
        self.n1 = Noise('flame-1', 8, 8)
        self.n2 = Noise('flame-2', 16, 16)
        rnd = random.Random('flame-embers')
        self.embers = [(rnd.random(), rnd.random(), 1 + rnd.randrange(2)) for _ in range(12)]
        self.mark = outline(logo_mark(24, (255, 214, 140), (120, 28, 6)), (120, 28, 6))

    def back(self, y, h):
        return lerp((22, 9, 7), (52, 15, 6), y / h)

    def heat(self, x, y, w, h, t, base):
        """0…1+: how hot this spot is – the colour comes from the stops."""
        cx, cy = x / w, y / h
        loop = 2 * math.pi * t
        # tongues: columns of fire that sway; between them the flames are lower
        sway = math.sin(loop + cx * 4.0) * 0.06 + math.sin(loop * 2 + cx * 9.0) * 0.025
        tongue = 0.5 + 0.5 * math.sin((cx + sway) * 2 * math.pi * 2.5)
        # noise in tall cells rising one period per loop (seamless), finer noise on top
        n = 0.7 * self.n1.at(x / 5.0, y / 9.0 + t * 8) + 0.3 * self.n2.at(x / 2.5, y / 4.5 + t * 16)
        return (cy * 0.86 - 0.47 + tongue * 0.24 + (n - 0.5) * 0.62) * base + 0.42

    def paint(self, im, x0, y0, w, h, t, base=1.0, logo=True):
        px = im.load()
        for y in range(0, h, 2):  # two by two pixels: chunky like the game's own fire
            for x in range(0, w, 2):
                c = palette(self.stops, self.heat(x + 1, y + 1, w, h, t, base)) or self.back(y, h)
                for dy in (0, 1):
                    for dx in (0, 1):
                        if x + dx < w and y + dy < h:
                            px[x0 + x + dx, y0 + y + dy] = (*c, 255)
        # embers drifting up and flickering
        for ex, phase, speed in self.embers:
            p = (t * speed + phase) % 1.0
            x = int(ex * (w - 2) + math.sin((p * speed + ex) * 6.28) * 2)
            y = int(h * 0.75 - p * h * 0.7)
            if 0 <= x < w - 1 and 0 <= y < h:
                glow = (255, 236, 160) if int(p * 32) % 4 else (255, 150, 50)
                px[x0 + x, y0 + y] = (*glow, 255)
                if p < 0.6:
                    px[x0 + x + 1, y0 + y] = (*glow, 255)
        if logo:
            gx = x0 + (w - self.mark.width) // 2
            im.alpha_composite(self.mark, (gx, y0 + 7))


class Sparks:
    """A night-sky cape full of twinkling stars and sparkles drifting up."""

    def __init__(self):
        rnd = random.Random('sparks')
        spots = [(rnd.randrange(3, 37), rnd.randrange(3, 61)) for _ in range(60)]
        spots = [(x, y) for x, y in spots if not (y < 28 and 8 < x < 32)][:22]  # none over the logo
        self.stars = [(x, y, rnd.random(), rnd.choice([(255, 255, 255), (255, 226, 140), (170, 230, 255), (255, 190, 250)])) for x, y in spots]
        self.dust = [(rnd.random(), rnd.random(), rnd.choice([1, 2])) for _ in range(18)]
        self.n = Noise('sparks-sky', 8, 12)
        self.mark = outline(logo_mark(24, (255, 230, 160), (60, 24, 110)), (60, 24, 110))

    def back(self, x, y, w, h):
        g = int(y / h * 7) / 6  # in bands, like pixel art
        neb = self.n.at(x / 6, y / 6)
        base = lerp((12, 10, 44), (52, 16, 84), g)
        if neb > 0.62:
            base = lerp(base, (110, 40, 150), 0.35)
        elif neb > 0.52:
            base = lerp(base, (80, 30, 130), 0.25)
        return base

    def star(self, px, x0, y0, w, h, sx, sy, size, col):
        def put(x, y, c):
            if 0 <= x < w and 0 <= y < h:
                px[x0 + x, y0 + y] = (*c, 255)
        dim = lerp(col, (40, 30, 90), 0.55)
        if size <= 0:
            put(sx, sy, dim)
            return
        put(sx, sy, (255, 255, 255))
        for d in range(1, size + 1):
            c = col if d < size else dim
            for dx, dy in ((d, 0), (-d, 0), (0, d), (0, -d)):
                put(sx + dx, sy + dy, c)
        if size >= 2:
            for dx, dy in ((1, 1), (-1, 1), (1, -1), (-1, -1)):
                put(sx + dx, sy + dy, dim)

    def paint(self, im, x0, y0, w, h, t, base=1.0, logo=True):
        px = im.load()
        for y in range(h):
            for x in range(w):
                px[x0 + x, y0 + y] = (*self.back(x * 40 / w, y * 64 / h, 40, 64), 255)
        for dx, phase, size in self.dust:
            p = (t + phase) % 1.0
            x = int(dx * (w - 1))
            y = int((1 - p) * (h - 1))
            c = lerp((255, 220, 255), (90, 60, 160), abs(p - 0.5) * 2)
            if size == 2 and x + 1 < w:
                px[x0 + x + 1, y0 + y] = (*c, 255)
            px[x0 + x, y0 + y] = (*c, 255)
        for sx, sy, phase, col in self.stars:
            sx, sy = int(sx * w / 40), int(sy * h / 64)
            # each star grows to a sparkle and shrinks back once per loop, at its own moment
            p = (t + phase) % 1.0
            size = (0, 0, 1, 2, 3, 2, 1, 0)[int(p * 8)] if base >= 1 else (0, 1, 1, 0)[int(p * 4)]
            self.star(px, x0, y0, w, h, sx, sy, size, col)
        if logo:
            gx = x0 + (w - self.mark.width) // 2
            im.alpha_composite(self.mark, (gx, y0 + 6))


class Waves:
    """The sea: rounded waves with white crests roll across the cape (each row the other way), under a bright sky."""
    sky = [(0, (132, 216, 242)), (5, (104, 200, 236)), (8, (80, 184, 228))]
    water = [(52, 170, 212), (34, 136, 192), (24, 106, 168), (16, 80, 142), (10, 56, 112), (6, 36, 84)]

    def __init__(self):
        self.mark = outline(logo_mark(24, (255, 255, 255), (16, 90, 140)), (16, 90, 140))
        rnd = random.Random('waves')
        # rows of waves, in cells of two pixels: (top row, phase, wave length, height, direction)
        self.bands = [(10.5 + i * 4.6, rnd.random() * 6.28, 8 + rnd.random() * 5, 1.1 + rnd.random() * 0.6, 1 if i % 2 else -1) for i in range(5)]

    def paint(self, im, x0, y0, w, h, t, base=1.0, logo=True):
        px = im.load()
        cw, ch = w // 2, h // 2  # cells
        k = ch / 32
        cells = [[None] * cw for _ in range(ch)]
        for cy in range(ch):
            c = self.sky[0][1]
            for pos, col in self.sky:
                if cy / k >= pos:
                    c = col
            for cx in range(cw):
                cells[cy][cx] = c
        for i, (top, ph, lam, amp, direction) in enumerate(self.bands):
            for cx in range(cw):
                xx = cx / k
                # a rounded wave: the crest is the top of a sine raised to a power, moving one wave length per loop
                s1 = 0.5 + 0.5 * math.sin(2 * math.pi * (xx / lam + direction * t) + ph)
                crest = top - amp * (s1 ** 2) * 1.6 + 0.4 * math.sin(2 * math.pi * (xx / (lam * 0.5) - direction * t * 2) + ph)
                row = int(round(crest * k))
                for cy in range(max(0, row), ch):
                    cells[cy][cx] = self.water[min(i, len(self.water) - 1)]
                if 0 <= row < ch:
                    band = self.water[min(i, len(self.water) - 1)]
                    # white caps on the tops of the waves, a lighter edge everywhere else
                    cells[row][cx] = (238, 252, 255) if s1 > 0.5 else lerp(band, (255, 255, 255), 0.35)
                    if row + 1 < ch and s1 > 0.8:
                        cells[row + 1][cx] = (184, 236, 252)
        for cy in range(ch):
            for cx in range(cw):
                c = cells[cy][cx]
                for dy in (0, 1):
                    for dx in (0, 1):
                        px[x0 + cx * 2 + dx, y0 + cy * 2 + dy] = (*c, 255)
        if logo:
            gx = x0 + (w - self.mark.width) // 2
            im.alpha_composite(self.mark, (gx, y0 + 3))


class Aurora:
    """Northern lights: two curtains of green and violet light ripple over a starry night sky."""
    curtains = (((150, 255, 196), (36, 196, 132), 0.36, 0.09, 0.0), ((214, 150, 255), (112, 58, 214), 0.6, 0.07, 2.1))

    def __init__(self):
        rnd = random.Random('aurora')
        self.stars = [(rnd.randrange(1, 39), rnd.randrange(1, 63), rnd.random()) for _ in range(30)]
        self.mark = outline(logo_mark(24, (226, 255, 240), (18, 64, 70)), (18, 64, 70))

    def light(self, cx, cy, t, base):
        """The colour of the sky at (cx, cy) – fractions of the picture – with the curtains of light over it."""
        loop = 2 * math.pi * t
        c = lerp((5, 9, 28), (14, 28, 56), cy)
        for top, bottom, off, amp, ph in self.curtains:
            centre = off + amp * math.sin(loop + cx * 5.0 + ph) + 0.035 * math.sin(2 * loop + cx * 11.0 + ph)
            d = cy - centre
            # a curtain: a sharp bright edge on top, light that fades out below it
            v = max(0.0, 1 - d / 0.24) if d >= 0 else max(0.0, 1 + d / 0.05)
            v *= (0.72 + 0.28 * math.sin(cx * 38 + loop * 2 + ph)) * base
            if v > 0.1:
                v = round(v * 4) / 4  # in steps, like pixel art
                c = lerp(c, lerp(bottom, top, min(1.0, v)), min(1.0, v))
        return c

    def paint(self, im, x0, y0, w, h, t, base=1.0, logo=True):
        px = im.load()
        for y in range(0, h, 2):
            for x in range(0, w, 2):
                c = self.light((x + 1) / w, (y + 1) / h, t, base)
                for dy in (0, 1):
                    for dx in (0, 1):
                        if x + dx < w and y + dy < h:
                            px[x0 + x + dx, y0 + y + dy] = (*c, 255)
        for sx, sy, phase in self.stars:
            x, y = int(sx * w / 40), int(sy * h / 64)
            if sum(px[x0 + x, y0 + y][:3]) > 200:
                continue  # no stars in the light
            p = (t + phase) % 1.0
            px[x0 + x, y0 + y] = (255, 255, 255, 255) if p < 0.25 else (150, 170, 210, 255)
        if logo:
            gx = x0 + (w - self.mark.width) // 2
            im.alpha_composite(self.mark, (gx, y0 + 5))


class Galaxy:
    """Deep space: a spiral galaxy turning slowly below the logo, clouds of nebula and twinkling stars."""
    stops = [(0.0, None), (0.18, (58, 22, 104)), (0.34, (110, 40, 170)), (0.5, (196, 74, 200)), (0.66, (255, 128, 196)), (0.82, (255, 206, 236)), (0.94, (255, 250, 255))]

    def __init__(self):
        rnd = random.Random('galaxy')
        self.stars = [(rnd.randrange(1, 39), rnd.randrange(1, 63), rnd.random(), rnd.choice([(255, 255, 255), (190, 220, 255), (255, 220, 250)])) for _ in range(34)]
        self.n = Noise('galaxy-cloud', 8, 12)
        self.mark = outline(logo_mark(24, (255, 236, 255), (66, 18, 92)), (66, 18, 92))

    def paint(self, im, x0, y0, w, h, t, base=1.0, logo=True):
        px = im.load()
        loop = 2 * math.pi * t
        for y in range(0, h, 2):
            for x in range(0, w, 2):
                cx, cy = (x + 1) / w, (y + 1) / h
                neb = self.n.at(cx * 6, cy * 9)
                c = lerp((6, 6, 22), (20, 12, 44), cy)
                if neb > 0.6:
                    c = lerp(c, (60, 24, 96), 0.5)
                elif neb > 0.5:
                    c = lerp(c, (40, 18, 74), 0.4)
                # the galaxy: two arms that turn half a circle per loop (so the loop is seamless), a bright core
                dx, dy = (cx - 0.5) * 1.0, (cy - 0.64) * 1.6
                r = math.hypot(dx, dy)
                ang = math.atan2(dy, dx)
                arms = (0.5 + 0.5 * math.cos(2 * ang - r * 14 - loop)) ** 3 * math.exp(-r * 3.2)
                core = math.exp(-(r * r) * 60)
                v = (arms * 1.15 + core) * base
                g = palette(self.stops, v)
                if g:
                    c = g
                for ddy in (0, 1):
                    for ddx in (0, 1):
                        if x + ddx < w and y + ddy < h:
                            px[x0 + x + ddx, y0 + y + ddy] = (*c, 255)
        for sx, sy, phase, col in self.stars:
            x, y = int(sx * w / 40), int(sy * h / 64)
            p = (t + phase) % 1.0
            if p < 0.15 and 0 < x < w - 1 and 0 < y < h - 1:
                for ddx, ddy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    px[x0 + x + ddx, y0 + y + ddy] = (*lerp(col, (40, 20, 80), 0.4), 255)
            px[x0 + x, y0 + y] = (*col, 255) if p < 0.6 else (*lerp(col, (40, 20, 80), 0.5), 255)
        if logo:
            gx = x0 + (w - self.mark.width) // 2
            im.alpha_composite(self.mark, (gx, y0 + 5))


EFFECTS = {'flame': Flame, 'sparks': Sparks, 'waves': Waves, 'aurora': Aurora, 'galaxy': Galaxy}
TRIM = {'flame': (255, 150, 40), 'sparks': (255, 214, 110), 'waves': (226, 250, 255), 'aurora': (150, 255, 200), 'galaxy': (232, 168, 255)}


def darker(im, box, amount):
    region = im.crop(box)
    shade = Image.new('RGBA', region.size, (0, 0, 0, round(255 * amount)))
    region.alpha_composite(shade)
    im.paste(region, box[:2])


def cape_frame(cid, effect, t):
    im = Image.new('RGBA', (64 * S, 32 * S), (0, 0, 0, 0))
    trim = TRIM[cid]
    # outside – what others see from behind
    effect.paint(im, 1 * S, 1 * S, 10 * S, 16 * S, t)
    d = ImageDraw.Draw(im)
    d.rectangle((1 * S, 1 * S, 11 * S - 1, 17 * S - 1), outline=(*trim, 255), width=1)
    # inside, the edges and the elytra (which use the cape texture) – the same effect, quieter
    effect.paint(im, 12 * S, 1 * S, 10 * S, 16 * S, t, base=0.8, logo=False)
    darker(im, (12 * S, 1 * S, 22 * S, 17 * S), 0.35)
    effect.paint(im, 22 * S, 0, 24 * S, 22 * S, t, base=0.9, logo=False)
    d.rectangle((22 * S, 0, 46 * S - 1, 22 * S - 1), outline=(*trim, 255), width=1)
    for box in ((1, 0, 11, 1), (11, 0, 21, 1), (0, 1, 1, 17), (11, 1, 12, 17)):
        d.rectangle((box[0] * S, box[1] * S, box[2] * S - 1, box[3] * S - 1), fill=(*lerp(trim, (0, 0, 0), 0.45), 255))
    return im


def save_small(im, path):
    """Pixel art with few colours: saved with a palette (4× smaller files, the same picture)."""
    if len(im.getcolors(1 << 16) or ()) > 256 or not im.getcolors(1 << 16):
        im = im.quantize(256, method=Image.Quantize.FASTOCTREE).convert('RGBA')
    colours = im.getcolors(256)
    pal = Image.new('P', im.size)
    lookup = {c: i for i, (_, c) in enumerate(colours)}
    pal.putpalette([v for _, c in colours for v in c[:3]] + [0] * (768 - 3 * len(colours)))
    pixels = im.get_flattened_data() if hasattr(im, 'get_flattened_data') else im.getdata()
    pal.putdata([lookup[c] for c in pixels])
    alpha = bytes(c[3] for _, c in colours)
    pal.save(path, optimize=True, transparency=alpha)


def cape_strip(cid):
    effect = EFFECTS[cid]()
    strip = Image.new('RGBA', (64 * S, 32 * S * FRAMES), (0, 0, 0, 0))
    for f in range(FRAMES):
        strip.paste(cape_frame(cid, effect, f / FRAMES), (0, f * 32 * S))
    return strip


# ───────────────────────────── cosmetics ─────────────────────────────
# Boxes: origin and size in model pixels (the head is x −4…4, y −8…0, z −4…4 around the neck; the body is x −4…4,
# y 0…12, z −2…2; −z is the front, y grows downwards), `inflate` makes a box bigger without changing its texture
# (like the second skin layer), `mirror` flips its texture (the right wing uses the left one's), `tex` names a texture
# area several boxes share. A part hangs on a bone ("head" / "body") at `pivot`, turned by `rot` (degrees, applied
# z, then y, then x – like Minecraft), scaled by `scale`, and moved by its animation:
#   flapL / flapR – a wing's piece on the back: breathing slowly when standing, beating wide and fast while flying or
#                   falling, streaming back at a run, folded away while sneaking (how: the item's `wing`, WING_STYLES)
#   foldL / foldR – a wing's outer piece: it hangs on the piece before it (`parent`) and trails behind its beat
#   bob           – floats up and down; with a `rate` it also turns slowly (a halo's ring)
#   glow          – the light under a halo: floats with it and breathes
#   orbit         – a spark going round the head, as far from its middle as the part's pivot is
#   flicker       – a little flame that jumps
#   (a hat's and a pet's own animations are listed by HIDDEN_AT_REST and by PETS)
# A part may hang on an earlier part (`parent`: its place in the list; the pivot stays where the part is at rest) and
# then moves with it. `phase`: where in its animation's cycle a part is, `rate`: how fast or how far it goes.
# `density` = texture pixels per model pixel. `glow`: drawn at full brightness, see-through where the texture is – of
# an item, or of one part of it.

def box(origin, size, tex=None, inflate=0.0, mirror=False):
    return {'origin': list(origin), 'size': list(size), 'tex': tex, 'inflate': inflate, 'mirror': mirror}


def wing_parts(width=16, height=20, top=-5, cuts=(6, 11)):
    """A pair of wings, each in three pieces from the back outwards: the first hangs on the back (flapL / flapR), the
    next two each on the piece before it (foldL / foldR, `phase` = which piece) – so a beat runs out along the wing
    and the tips trail behind it. The three pieces share one picture, cut at `cuts`."""
    edges = [0, *cuts, width]
    parts = []
    for side, flap, fold in ((1, 'flapL', 'foldL'), (-1, 'flapR', 'foldR')):
        first = len(parts)
        for i in range(3):
            w = edges[i + 1] - edges[i]
            piece = box((0, top, 0), (w, height, 0), f'wing{i}') if side > 0 else box((-w, top, 0), (w, height, 0), f'wing{i}', mirror=True)
            part = {'bone': 'body', 'pivot': [side * (1.0 + edges[i]), 2.5, 3.2], 'anim': fold if i else flap, 'boxes': [piece]}
            if i:
                part.update(parent=first + i - 1, phase=i)
            parts.append(part)
    return parts


# How each pair of wings moves (Cosmetics.WingStyle; degrees): rest / spread – swept back standing and in the air;
# idle / beat – how far a beat goes standing and in the air; tempo – faster or slower than plain wings; lag – how far
# each outer piece trails behind the one before it (radians of the beat) and curl – how much it bends for that; lift –
# how much of the beat goes up and down; shape – 0 even, 1 heavy (slow up, hard down), 2 a flutter that rests open;
# shiver – a fast tremble; tuck – how much further back they fold while sneaking.
WING_STYLES = {
    # a butterfly: quick flutters, then held open; the wings stay almost flat
    'butterfly': {'rest': 14, 'spread': 10, 'idle': 9, 'beat': 30, 'tempo': 1.9, 'lag': 0.25, 'curl': 0.5, 'lift': 0.15, 'shape': 2, 'shiver': 0, 'tuck': 34},
}
WING_PICTURES = {}  # the whole wing of each kind as it was painted (root on the left) – for the launcher's picture


HALO_Y = -12.5
HALO_R = 4.2
HALO_SEG = 0.5


# How fast each ring turns (a round in 11 s at 1; below 0 the other way) and what goes with it.
HALO_SPIN = {'halo': 0.8, 'halofrost': 0.55, 'halofire': 1.15, 'halorainbow': 1.7, 'halovoid': -0.7}
HALO_SPARKS = {'halo': (3, 1.0), 'halofrost': (3, 0.6), 'halofire': (2, 1.6), 'halorainbow': (2, -1.3), 'halovoid': (3, 0.9)}  # how many go round it, how fast


def halo_parts(kind):
    """The ring of twelve segments (it floats and turns slowly), the light under it (it breathes) and sparks going
    round it. The golden ring has two lights running round it, the rainbow one a colour per segment, the frost one
    icicles, the fire one little flames that flicker, the dark one spikes."""
    parts = []
    n = 12
    more = HALO_MORE.get(kind, {})
    seg = 2 * math.pi * HALO_R / n / HALO_SEG + 0.6  # a little longer than the gap, so the ring is closed
    ring = {'bone': 'head', 'pivot': [0, HALO_Y, 0], 'scale': HALO_SEG, 'anim': 'bob', 'rate': HALO_SPIN[kind]}
    for i in range(n):
        if i in more.get('gaps', ()):
            continue
        tex = f'ring{i}' if kind == 'halorainbow' or 'segment' in more else 'ring'
        if kind in ('halo', 'haloneon'):
            tex = {0: 'ringb', 6: 'ringb', 1: 'ringa', 11: 'ringa', 5: 'ringa', 7: 'ringa'}.get(i, 'ring')
        parts.append({**ring, 'rot': [0, i * 360 / n, 0], 'boxes': [box((-seg / 2, -1, HALO_R / HALO_SEG - 1), (round(seg), 2, 2), tex)]})
    if kind in ('halovoid', 'halonature'):
        for i in range(6):
            parts.append({**ring, 'rot': [0, 15 + i * 60, 0], 'boxes': [box((-1, -4, HALO_R / HALO_SEG - 1), (2, 3, 2), 'spike')]})
    if 'parts' in more:
        parts.extend(more['parts'](ring, HALO_R / HALO_SEG))
    if kind == 'halofrost':
        for i, length in enumerate((3, 2, 4, 2, 3, 2)):
            parts.append({**ring, 'rot': [0, 20 + i * 60, 0], 'boxes': [box((-0.5, 1, HALO_R / HALO_SEG - 0.5), (1, length, 1), f'icicle{length}')]})
    if kind == 'halofire':
        # flames stand on the ring and go round with it; each flickers by itself
        for i in range(6):
            a = math.radians(30 + i * 60)
            parts.append({'bone': 'head', 'pivot': [round(HALO_R * math.sin(a), 4), HALO_Y - 0.5, round(HALO_R * math.cos(a), 4)], 'rot': [0, 30 + i * 60, 0], 'scale': HALO_SEG,
                          'anim': 'flicker', 'parent': 0, 'phase': round(i * 1.7, 3),
                          'boxes': [box((-2.5, -6, 0), (5, 6, 0), 'flame'), box((0, -6, -2.5), (0, 6, 5), 'flameside')]})
    parts.append({'bone': 'head', 'pivot': [0, HALO_Y, 0], 'scale': 0.8, 'anim': 'glow', 'boxes': [box((-8, 0.25, -8), (16, 0, 16), 'glow')]})
    count, speed = HALO_SPARKS[kind]
    for i in range(count):
        # (the mod takes the round's radius from the pivot's distance to the middle of the head)
        parts.append({'bone': 'head', 'pivot': [0, HALO_Y - 0.3 + 0.5 * (i % 2), HALO_R + 1.5], 'scale': HALO_SEG, 'anim': 'orbit', 'phase': round(i * 2 * math.pi / count, 4), 'rate': speed,
                      'boxes': [box((-2.5, -2.5, 0), (5, 5, 0), 'spark'), box((0, -2.5, -2.5), (0, 5, 5), 'sparkside')]})
    return parts


# What a later halo does differently (gen_wardrobe2.HALO_MORE says what each key is).
HALO_MORE = {}
# The halos: (light, middle, dark) colours of the ring and the colour of the glow under it; None = the rainbow.
HALOS = {
    'halo': ((255, 244, 170), (255, 222, 90), (240, 180, 40), (255, 226, 120)),
    'halofrost': ((244, 253, 255), (176, 230, 255), (104, 176, 238), (170, 226, 255)),
    'halofire': ((255, 238, 150), (255, 150, 40), (214, 58, 18), (255, 132, 44)),
    'halorainbow': None,
    'halovoid': ((206, 150, 255), (124, 52, 206), (58, 14, 108), (150, 64, 236)),
}
RAINBOW_GLOW = (255, 236, 250)


def rainbow(i, n=12, light=0.0):
    import colorsys
    sat, val = (0.78 - light * 0.5, 1.0) if light >= 0 else (0.9, 0.8)  # light > 0: paler; light < 0: darker
    r, g, b = colorsys.hsv_to_rgb(i / n, sat, val)
    return round(r * 255), round(g * 255), round(b * 255)


def hat(*boxes):
    return [{'bone': 'head', 'pivot': [0, 0, 0], 'boxes': list(boxes)}]


def pair(left, mirror=True):
    """Boxes on the left of the head and the same boxes mirrored to the right (ears, horns…)."""
    right = [box((-(b['origin'][0] + b['size'][0]), b['origin'][1], b['origin'][2]), b['size'], b['tex'], b['inflate'], mirror) for b in left]
    return left + right


def moving(pivot, boxes, anim, parent=-1, **more):
    """A piece of a hat that moves by itself (the anims are listed below): its boxes are given where they sit on the
    head and hang at `pivot`; `parent`: the piece (its place in the list) it hangs on."""
    rel = [box([round(o - c, 4) for o, c in zip(b['origin'], pivot)], b['size'], b['tex'], b['inflate'], b['mirror']) for b in boxes]
    part = {'bone': 'head', 'pivot': list(pivot), 'anim': anim, 'boxes': rel, **more}
    if parent >= 0:
        part['parent'] = parent
    return part


def glint(at, phase=0.0, rate=1.0):
    """A star of light that opens for a moment, turns and is gone (a gem, a buckle): two crossed panes, at `at`."""
    return {'bone': 'head', 'pivot': list(at), 'scale': 0.5, 'anim': 'glint', 'glow': True, 'phase': phase, 'rate': rate,
            'boxes': [box((-2.5, -2.5, 0), (5, 5, 0), 'star'), box((0, -2.5, -2.5), (0, 5, 5), 'starside')]}


# What moves on a hat (anim; Cosmetics.animate):
#   dangle  – hangs and swings behind the head's moves (a pom-pom); `rate`: how far
#   glint   – a star of light now and then; `phase`: when, `rate`: how seldom
#   twitch  – an ear: still, then a quick flick; `phase` 0 / 1: the left and the right one, at their own times
#   pulse   – a light beating like music
#   flicker – a small flame's jumping (the tips of the horns)
#   orbit   – goes round the head (pollen over the flowers)
# Pieces that come and go (glint, orbit, blink) are not in the launcher's pictures.
HIDDEN_AT_REST = ('glint', 'orbit', 'blink')

ITEMS = {  # (angel, dragon, phoenix and ice wings are big ones now: gen_wings.py)
    'butterfly': {'slot': 'wings', 'name': 'Motyle', 'nameEn': 'Butterfly', 'density': 2, 'parts': wing_parts(15, 18, -4, cuts=(5, 10))},
    'halo': {'slot': 'halo', 'name': 'Złota', 'nameEn': 'Golden', 'density': 1, 'glow': True, 'parts': halo_parts('halo')},
    'halofrost': {'slot': 'halo', 'name': 'Lodowa', 'nameEn': 'Frost', 'density': 1, 'glow': True, 'parts': halo_parts('halofrost')},
    'halofire': {'slot': 'halo', 'name': 'Ognista', 'nameEn': 'Fire', 'density': 1, 'glow': True, 'parts': halo_parts('halofire')},
    'halorainbow': {'slot': 'halo', 'name': 'Tęczowa', 'nameEn': 'Rainbow', 'density': 1, 'glow': True, 'parts': halo_parts('halorainbow')},
    'halovoid': {'slot': 'halo', 'name': 'Mroczna', 'nameEn': 'Dark', 'density': 1, 'glow': True, 'parts': halo_parts('halovoid')},
    # the crown: gems that stand out of the band, the four middle points taller, and a glint on a gem now and then
    'crown': {'slot': 'hat', 'name': 'Korona', 'nameEn': 'Crown', 'density': 1, 'parts': [
        {'bone': 'head', 'pivot': [0, 0, 0], 'boxes': [box((-4, -10.5, -4), (8, 3, 8), 'band', inflate=0.62)]
         + [box((x - 0.5, -13.6, z - 0.5), (1, 3, 1), 'spike', inflate=0.12) for x, z in ((-4.1, -4.1), (4.1, -4.1), (4.1, 4.1), (-4.1, 4.1))]
         + [box((x - 0.5, -14.7, z - 0.5), (1, 4, 1), 'point', inflate=0.12) for x, z in ((0, -4.1), (4.1, 0), (0, 4.1), (-4.1, 0))]
         + [box((-1, -10, -5.0), (2, 2, 1), 'ruby'), box((-1, -10, 4.0), (2, 2, 1), 'sapphire'),
            box((4.0, -10, -1), (1, 2, 2), 'emerald'), box((-5.0, -10, -1), (1, 2, 2), 'emerald')]},
        glint((0.4, -9.4, -5.2), 0.0, 1.0), glint((-4.1, -14.9, -4.3), 2.4, 1.5), glint((4.3, -13.9, -4.3), 4.4, 1.9),
    ]},
    'tophat': {'slot': 'hat', 'name': 'Cylinder', 'nameEn': 'Top hat', 'density': 1, 'parts': [
        {'bone': 'head', 'pivot': [0, 0, 0], 'boxes': [
            box((-6, -9.6, -6), (12, 1, 12), 'brim'),
            box((-3.5, -15.6, -3.5), (7, 6, 7), 'crown'),
            box((-3.5, -11.6, -3.5), (7, 2, 7), 'ribbon', inflate=0.12),
            box((-1, -11.6, -4.0), (2, 2, 1), 'buckle'),
        ]},
        glint((0.5, -11.1, -4.2), 1.0, 1.6),
    ]},
    # the santa hat flops over to the side: its end hangs beside the head and the pom-pom swings on it
    'santa': {'slot': 'hat', 'name': 'Czapka Mikołaja', 'nameEn': 'Santa hat', 'density': 1, 'parts': [
        {'bone': 'head', 'pivot': [0, 0, 0], 'boxes': [
            box((-4.5, -10, -4.5), (9, 2, 9), 'fur', inflate=0.2),
            box((-4, -13, -4), (8, 3, 8), 'cone1'),
            box((-2.5, -15, -3), (6, 2, 6), 'cone2'),
            box((0, -16.5, -2), (4, 2, 4), 'cone3'),
        ]},
        moving((3.5, -15.5, 0), [box((3.5, -16, -1.5), (3, 2, 3), 'tip'), box((5.5, -14, -1), (2, 3, 2), 'end')], 'dangle', rate=0.55),
        moving((6.5, -11.2, 0), [box((5, -11.5, -1.5), (3, 3, 3), 'pompom')], 'dangle', parent=1, rate=0.9, phase=1.3),
    ]},
    # the wizard's hat: the tip bends and sways, a star twinkles by it, a golden buckle on the band
    'wizard': {'slot': 'hat', 'name': 'Kapelusz czarodzieja', 'nameEn': 'Wizard hat', 'density': 1, 'parts': [
        {'bone': 'head', 'pivot': [0, 0, 0], 'boxes': [
            box((-6.5, -9.6, -6.5), (13, 1, 13), 'brim'),
            box((-4, -12.6, -4), (8, 3, 8), 'cone1'),
            box((-3, -14.6, -2.6), (6, 2, 6), 'cone2'),
            box((-2, -16.6, -0.9), (4, 2, 4), 'cone3'),
            box((-1, -11.6, -4.5), (2, 2, 1), 'buckle'),
        ]},
        moving((0, -16.6, 1.6), [box((-1, -18.3, 1.2), (2, 2, 2), 'tip')], 'dangle', rate=0.4),
        moving((0, -17.6, 3.2), [box((-0.5, -18.6, 3.0), (1, 1, 2), 'tip2')], 'dangle', parent=1, rate=0.6, phase=2.0),
        glint((0.3, -19.4, 5.4), 0.6, 1.2), glint((-3.2, -13.4, -4.3), 3.6, 2.1),
    ]},
    'viking': {'slot': 'hat', 'name': 'Hełm wikinga', 'nameEn': 'Viking helmet', 'density': 1, 'parts': hat(
        box((-4.5, -9.4, -4.5), (9, 2, 9), 'band'),
        box((-4, -11.4, -4), (8, 2, 8), 'dome1'),
        box((-3, -12.4, -3), (6, 1, 6), 'dome2'),
        box((-0.5, -9.4, -5.1), (1, 4, 1), 'nasal'),
        box((-0.5, -12.8, -3.5), (1, 1, 7), 'ridge'),
        *pair([box((4.4, -11.2, -1), (2, 2, 2), 'horn1'), box((5.9, -13.1, -0.5), (1, 2, 1), 'horn2'), box((6.5, -14.8, -0.5), (1, 2, 1), 'horn3')]),
    )},
    # a headset: the lights on the cups beat like music, a microphone on its arm by the mouth
    'headphones': {'slot': 'hat', 'name': 'Słuchawki', 'nameEn': 'Headphones', 'density': 1, 'parts': [
        {'bone': 'head', 'pivot': [0, 0, 0], 'boxes': [
            box((-5.5, -9.7, -0.5), (11, 1, 1), 'band'),
            *pair([box((4.5, -9.1, -0.5), (1, 3, 1), 'side'), box((4.4, -6.4, -2), (2, 4, 4), 'cup')]),
            box((5, -3.4, -6), (1, 1, 5), 'arm'),
            box((2.6, -3.4, -6.2), (3, 1, 1), 'mic'),
        ]},
        {'bone': 'head', 'pivot': [0, 0, 0], 'anim': 'pulse', 'glow': True, 'boxes': pair([box((6.46, -6.4, -2), (0, 4, 4), 'light')])},
    ]},
    # cat ears: taller, pink inside, and each flicks now and then by itself
    'catears': {'slot': 'hat', 'name': 'Kocie uszy', 'nameEn': 'Cat ears', 'density': 1, 'parts': [
        moving((2.8, -8.7, -0.5), [box((0.8, -10.6, -1.5), (4, 2, 2), 'ear1'), box((1.3, -11.6, -1.5), (3, 1, 2), 'ear2'),
                                   box((1.8, -12.6, -1.0), (2, 1, 1), 'ear3'), box((2.3, -13.5, -1.0), (1, 1, 1), 'ear4')], 'twitch', phase=0),
        moving((-2.8, -8.7, -0.5), [box((-4.8, -10.6, -1.5), (4, 2, 2), 'ear1', mirror=True), box((-4.3, -11.6, -1.5), (3, 1, 2), 'ear2', mirror=True),
                                    box((-3.8, -12.6, -1.0), (2, 1, 1), 'ear3', mirror=True), box((-3.3, -13.5, -1.0), (1, 1, 1), 'ear4', mirror=True)], 'twitch', phase=1),
    ]},
    # devil horns: the tips smoulder
    'devilhorns': {'slot': 'hat', 'name': 'Diabelskie rogi', 'nameEn': 'Devil horns', 'density': 1, 'parts': [
        {'bone': 'head', 'pivot': [0, 0, 0], 'boxes': pair([box((1.4, -10.4, -2), (2, 2, 2), 'horn1'), box((3.0, -12.2, -1.5), (1, 2, 1), 'horn2'), box((3.6, -13.5, -1.5), (1, 1, 1), 'horn3')])},
        {'bone': 'head', 'pivot': [4.1, -13.0, -1.0], 'anim': 'flicker', 'glow': True, 'phase': 0.0, 'boxes': [box((-1, -1.2, -1), (2, 2, 2), 'ember')]},
        {'bone': 'head', 'pivot': [-4.1, -13.0, -1.0], 'anim': 'flicker', 'glow': True, 'phase': 2.6, 'boxes': [box((-1, -1.2, -1), (2, 2, 2), 'ember')]},
    ]},
    'partyhat': {'slot': 'hat', 'name': 'Imprezowa czapka', 'nameEn': 'Party hat', 'density': 1, 'parts': [
        {'bone': 'head', 'pivot': [0, 0, 0], 'boxes': [
            box((-2, -10.5, -3), (6, 2, 6), 'cone1'),
            box((-1, -12.5, -2), (4, 2, 4), 'cone2'),
            box((0, -14.5, -1), (2, 2, 2), 'cone3'),
        ]},
        moving((1, -14.5, 0), [box((-0.5, -16.5, -1.5), (3, 2, 3), 'ball')], 'dangle', rate=0.5),
    ]},
    'cap': {'slot': 'hat', 'name': 'Czapka z daszkiem', 'nameEn': 'Cap', 'density': 1, 'parts': hat(
        box((-4, -10.6, -4), (8, 3, 8), 'crown', inflate=0.55),
        box((-4, -7.9, -8.6), (8, 1, 4), 'visor'),
        box((-1, -11.6, -1), (2, 1, 2), 'button'),
    )},
    # a flower crown: grains of pollen glint as they go round it
    'flowercrown': {'slot': 'hat', 'name': 'Wianek', 'nameEn': 'Flower crown', 'density': 1, 'parts': [
        {'bone': 'head', 'pivot': [0, 0, 0], 'boxes': [
            box((-4, -9.2, -4), (8, 1, 8), 'leaves', inflate=0.58),
            *[box((x - 0.5, -10.1, z - 0.5), (1, 1, 1), ('rose', 'daisy', 'violet')[i % 3], inflate=0.22)
              for i, (x, z) in enumerate(((-2.4, -4.6), (2.4, -4.6), (4.6, -1.6), (4.6, 2.4), (1.4, 4.6), (-2.6, 4.6), (-4.6, 1.6), (-4.6, -2.4)))],
        ]},
        *[{'bone': 'head', 'pivot': [0, -11.6 - 0.5 * i, 5.8], 'scale': 0.5, 'anim': 'orbit', 'glow': True, 'phase': round(i * math.pi, 4), 'rate': 0.7,
           'boxes': [box((-1.5, -1.5, 0), (3, 3, 0), 'pollen'), box((0, -1.5, -1.5), (0, 3, 3), 'pollenside')]} for i in range(2)],
    ]},
}
for _iid, _style in WING_STYLES.items():
    ITEMS[_iid]['wing'] = _style


# ───────────── pets (Hammer+): a little friend that follows its player through the world ─────────────
# A pet lives in its own frame (bone "pet"): the mod moves it through the world by itself (Pets.java) – the fox walks
# on the ground beside its player, the others fly next to the player's head. The frame's origin is the ground under the
# pet's middle for a walker and the pet's middle for a flyer; y grows downwards and the pet looks towards -z, like
# Minecraft's own models. Parts are given in pet pixels (PS model pixels) at their joints, all in the pet's frame; a part
# with a parent (the index of an earlier part) hangs on it – legs, head, tail and wings on the body – and moves with it.
# What each part does (anim):
#   body                         – bobs while walking, sits down, leans into a jump or into fast flight
#   head                         – looks around while the pet stands still, stays level when the body leans
#   tail                         – wags (faster while walking), lies down while the pet sits
#   legFL / legFR / legBL / legBR – a trot (the diagonal pairs together), tucked up in a jump, folded while sitting,
#                                  paddling in water; a flyer's legs hang down and trail behind in fast flight
#   beatL / beatR                – wings that beat faster the faster the pet flies (a dragon's)
#   buzzL / buzzR                – tiny wings that buzz all the time (a bee's)
PS = 0.5
# where the launcher's pictures put a pet next to the figure (player model pixels: the root is at the neck, the feet
# at y 24): a walker on the ground by the right foot, a flyer by the right shoulder at head height
PICTURE_WALK = (-14, 24, 4)
PICTURE_FLY = (-11.5, -5.5, 2.5)


def pet_part(joint, boxes, anim, parent=-1, rot=None, fine=1, **more):
    """fine: 2 = the boxes are given in half pet pixels (twice the texture detail on the same size – a wing's membrane)."""
    part = {'bone': 'pet', 'pivot': [round(j * PS, 4) for j in joint], 'scale': PS / fine, 'anim': anim, 'parent': parent, 'boxes': boxes, **more}
    if rot:
        part['rot'] = rot
    return part


def leg(joint, anim, size=(2, 4, 2), tex='leg'):
    return pet_part(joint, [box((-size[0] / 2, 0, -size[2] / 2), size, tex)], anim, 0)


def lids(on, joint, eyes, z, size=2):
    """Eyelids: a patch over each eye (its top-left corner in the part's own pet pixels) just in front of the face at
    z – only there for the blink of an eye."""
    return pet_part(joint, [box((x, y, z - 0.1), (size, size, 0), 'lid') for x, y in eyes], 'blink', on)


def behind(joint, length, tilt):
    """Where the end of a piece is that starts at `joint` and runs `length` backwards, tilted up by `tilt` degrees."""
    t = math.radians(tilt)
    return (joint[0], round(joint[1] - length * math.sin(t), 3), round(joint[2] + length * math.cos(t), 3))


# What else a pet's parts do (anim): blink – eyelids, shut for a moment every few seconds; ear – an ear or a feeler
# that flicks now and then (`phase` 0 / 1: left and right, at their own times); wisp – a ghost's hem and arms swaying,
# streaming back in flight; a `tail` on a tail and a `beatL` / `beatR` on a wing trail behind the piece they hang on.
PETS = {
    # the fox trots on the ground: legs 4 pet pixels long under a body 5 high; it sits down when its player stands still
    'fox': {'name': 'Lisek', 'nameEn': 'Fox', 'move': 'walk', 'parts': [
        pet_part((0, -5, -3.5), [box((-3, -4, -1.5), (6, 5, 9), 'body'), box((-3.5, -3.5, -2), (7, 4, 3), 'ruff')], 'body'),
        pet_part((0, -8, -4.5), [box((-4, -5.5, -5.5), (8, 7, 6), 'head'), box((-2, -1.5, -7.5), (4, 2, 2), 'snout')], 'head', 0),
        pet_part((0, -7.5, 4), [box((-2, -2, 0), (4, 4, 5), 'tail')], 'tail', 0, rot=[14, 0, 0]),
        leg((2, -4, -3.5), 'legFL'), leg((-2, -4, -3.5), 'legFR'), leg((2, -4, 2.5), 'legBL'), leg((-2, -4, 2.5), 'legBR'),
        # the bushy end of the tail swings a moment behind the tail
        pet_part(behind((0, -7.5, 4), 5, 14), [box((-2.5, -2.5, -0.5), (5, 5, 4), 'brush'), box((-1.5, -1.5, 3.5), (3, 3, 2), 'tailtip')], 'tail', 2, rot=[22, 0, 0]),
        pet_part((3, -13.5, -7.5), [box((-1, -3, -0.5), (2, 3, 1), 'ear'), box((-0.5, -4, -0.5), (1, 1, 1), 'eartip')], 'ear', 1, phase=0),
        pet_part((-3, -13.5, -7.5), [box((-1, -3, -0.5), (2, 3, 1), 'ear'), box((-0.5, -4, -0.5), (1, 1, 1), 'eartip')], 'ear', 1, phase=1),
        lids(1, (0, -8, -4.5), [(-3, -3.5), (1, -3.5)], -5.5),
    ]},
    'babydragon': {'name': 'Smoczek', 'nameEn': 'Baby dragon', 'move': 'fly', 'hover': 1.5, 'parts': [
        pet_part((0, 0, 0), [box((-3, -3, -3), (6, 6, 7), 'body'), box((-0.5, -4, -1), (1, 1, 1), 'spike'), box((-0.5, -4, 1.5), (1, 1, 1), 'spike')], 'body'),
        pet_part((0, -2, -3), [box((-3, -5, -4), (6, 5, 5), 'head'), box((-2, -3, -7), (4, 3, 3), 'snout'),
                               box((-3, -8, -1), (1, 3, 1), 'horn'), box((2, -8, -1), (1, 3, 1), 'horn')], 'head', 0),
        # the wings: a membrane on its bones, painted twice as fine as the body; the outer half trails behind the beat
        pet_part((3, -2, 0), [box((0, -13, 0), (9, 15, 0), 'wing0')], 'beatL', 0, fine=2),
        pet_part((-3, -2, 0), [box((-9, -13, 0), (9, 15, 0), 'wing0', mirror=True)], 'beatR', 0, fine=2),
        pet_part((0, 1, 4), [box((-1.5, -1.5, 0), (3, 3, 5), 'tail')], 'tail', 0, rot=[18, 0, 0]),
        leg((2, 3, -2), 'legFL', (2, 2, 2)), leg((-2, 3, -2), 'legFR', (2, 2, 2)), leg((2, 3, 3), 'legBL', (2, 2, 2)), leg((-2, 3, 3), 'legBR', (2, 2, 2)),
        pet_part((7.5, -2, 0), [box((0, -13, 0), (9, 15, 0), 'wing1')], 'beatL', 2, fine=2),
        pet_part((-7.5, -2, 0), [box((-9, -13, 0), (9, 15, 0), 'wing1', mirror=True)], 'beatR', 3, fine=2),
        # the end of the tail with its spade
        pet_part(behind((0, 1, 4), 5, 18), [box((-1, -1, 0), (2, 2, 3), 'tail2'), box((-2, -0.5, 2.5), (4, 1, 3), 'spade')], 'tail', 4, rot=[30, 0, 0]),
        lids(1, (0, -2, -3), [(-2, -4), (1, -4)], -4, size=1),
    ]},
    # the ghost: a round head, a ragged tail that waves behind it, little arms
    'ghost': {'name': 'Duszek', 'nameEn': 'Ghost', 'move': 'fly', 'hover': 1.55, 'glow': True, 'parts': [
        pet_part((0, 0, 0), [box((-4, -5, -4), (8, 8, 8), 'body'), box((-3, -6, -3), (6, 1, 6), 'dome')], 'body'),
        pet_part((0, 3, 0), [box((-3.5, 0, -3.5), (7, 2, 7), 'hem1')], 'wisp', 0, phase=0.0, rate=0.6),
        pet_part((0, 5, 0.5), [box((-2.5, 0, -2.5), (5, 2, 5), 'hem2')], 'wisp', 1, phase=1.1, rate=0.9),
        pet_part((0, 7, 1), [box((-1.5, 0, -1.5), (3, 3, 3), 'hem3')], 'wisp', 2, phase=2.2, rate=1.2),
        pet_part((4, 0.5, -0.5), [box((0, -1, -1), (3, 2, 2), 'arm')], 'wisp', 0, phase=0.7, rate=0.8),
        pet_part((-4, 0.5, -0.5), [box((-3, -1, -1), (3, 2, 2), 'arm', mirror=True)], 'wisp', 0, phase=3.9, rate=0.8),
        lids(0, (0, 0, 0), [(-3, -2), (1, -2)], -4),
    ]},
    'bee': {'name': 'Pszczółka', 'nameEn': 'Bee', 'move': 'fly', 'hover': 1.4, 'parts': [
        pet_part((0, 0, 0), [box((-3, -3, -4), (6, 6, 8), 'body'), box((-0.5, 0, 4), (1, 1, 2), 'sting')]
                 + [box((x, 3, z), (1, 2, 1), 'leg') for z in (-2, 1) for x in (-3, 2)], 'body'),
        pet_part((1, -3, 0), [box((0, 0, -2), (6, 0, 4), 'wing')], 'buzzL', 0),
        pet_part((-1, -3, 0), [box((-6, 0, -2), (6, 0, 4), 'wing', mirror=True)], 'buzzR', 0),
        # feelers with little knobs: they flick now and then
        pet_part((1.5, -3, -3.5), [box((-0.5, -3, -0.5), (1, 3, 1), 'feeler'), box((-1, -4, -1), (2, 1, 2), 'knob')], 'ear', 0, phase=0, rot=[18, 0, 0]),
        pet_part((-1.5, -3, -3.5), [box((-0.5, -3, -0.5), (1, 3, 1), 'feeler'), box((-1, -4, -1), (2, 1, 2), 'knob')], 'ear', 0, phase=1, rot=[18, 0, 0]),
        lids(0, (0, 0, 0), [(-3, -2), (1, -2)], -4),
    ]},
    'minihammer': {'name': 'Młotek', 'nameEn': 'Little hammer', 'move': 'fly', 'hover': 1.45, 'parts': [
        pet_part((0, 0, 0), [box((-5, -5, -3), (10, 6, 6), 'head'), box((-1.5, 1, -1.5), (3, 1, 3), 'collar'),
                             box((-1, 2, -1), (2, 6, 2), 'handle'), box((-1.5, 7, -1.5), (3, 3, 3), 'grip')], 'body'),
        lids(0, (0, 0, 0), [(-3, -3), (1, -3)], -3),
    ]},
}


def scaled(pet, k):
    """The same pet k times bigger (joints and boxes together)."""
    for part in pet['parts']:
        part['pivot'] = [round(v * k, 4) for v in part['pivot']]
        part['scale'] = round(part['scale'] * k, 4)
    return pet


# the fox on the ground next to a player looked too small at the flyers' size: up to the knee now
scaled(PETS['fox'], 1.2)
for _pid, _pet in PETS.items():
    ITEMS[_pid] = {'slot': 'pet', 'density': 1, **_pet}


# Props some emotes hold (Hammer Client's EmoteEffects.prop): drawn only while that emote plays, never worn – the mod
# gets them, the launcher does not. Bones: body (pivot from the neck, +x the player's left, +y down, -z forward) and the
# arms (pivot at the shoulder, the hand 10 pixels down).
def glove(side):
    x = -3.5 if side == 'rightArm' else -1.5
    return {'bone': side, 'pivot': [0, 0, 0], 'boxes': [
        box((x, 7.5, -2.5), (5, 5, 5), 'glove'),
        box((x + 0.25, 6.0, -2.25), (4.5, 1.5, 4.5), 'cuff'),
    ]}


PROPS = {
    # an electric guitar held across the belly: the body by the right hand, the neck up to the left hand (the air
    # guitar pose of Emotes.pose "guitar")
    'guitar': {'slot': 'prop', 'density': 2, 'parts': [{'bone': 'body', 'pivot': [-1.5, 9.5, -4.0], 'rot': [12, 0, 70], 'boxes': [
        box((-4, -1, -1), (8, 6, 2), 'gbody'),
        box((-3, -4, -1), (6, 3, 2), 'gtop'),
        box((-1, -15, -0.5), (2, 11, 1), 'gneck'),
        box((-1.5, -18, -0.75), (3, 3, 1.5), 'ghead'),
    ]}]},
    # red boxing gloves with white cuffs on both hands
    'gloves': {'slot': 'prop', 'density': 2, 'parts': [glove('rightArm'), glove('leftArm')]},
}


# ───────────── the wardrobe (gen_wardrobe.py): clothes, the face, the back, auras, more pets, hats, wings, halos ─────────────
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gen_wardrobe  # noqa: E402 – the same folder
import settle  # noqa: E402 – no two faces in one place, no rims over holes

gen_wardrobe.install(sys.modules[__name__])
HALOS.update(gen_wardrobe.HALOS)
HALO_MORE.update(gen_wardrobe.MORE.HALO_MORE)
HALO_SPIN.update(gen_wardrobe.HALO_SPIN)
HALO_SPARKS.update(gen_wardrobe.HALO_SPARKS)
_new = gen_wardrobe.items()
assert not set(_new) & (set(ITEMS) | set(PROPS)), 'an id is used twice'
gen_wardrobe.NEW.update(_new)
ITEMS.update(_new)
for _iid, _style in gen_wardrobe.WING_STYLES.items():
    ITEMS[_iid]['wing'] = _style
# every kind together, in the order the launcher shows the kinds
SLOT_ORDER = ('wings', 'halo', 'hat', 'pet', 'shirt', 'pants', 'shoes', 'hands', 'neck', 'face', 'back', 'aura')
# (and the wings as they always stood on their shelf – most of them come from gen_wings.py now)
WINGS_ORDER = ('angel', 'dragon', 'butterfly', 'phoenix', 'icewings', 'batwings', 'fairy', 'mech', 'galaxy', 'dragonfly', 'leafwings', 'crystalwings', 'bonewings', 'pixelwings', 'cloudwings', 'blackwings')
ITEMS = dict(sorted(ITEMS.items(), key=lambda kv: SLOT_ORDER.index(kv[1]['slot'])))
import gen_season as SEASON  # noqa: E402 – the things of the seasons (after all others; loaded in main, painted there too)


def paint_prop(iid, px, areas, k):
    """Our own pixel art for the props: a cherry-red guitar with a pickguard, pickups and strings; red gloves."""
    if iid == 'guitar':
        red, red_l, red_d, black, white, chrome, wood, wood_d, fret = (200, 30, 40), (240, 80, 70), (120, 14, 24), (26, 22, 26), (236, 232, 222), (190, 196, 206), (92, 58, 36), (62, 38, 24), (214, 206, 190)

        def burst(x, y, w, h):
            # sunburst: light in the middle, dark at the rim, a black binding round the edge
            if x == 0 or y == 0 or x == w - 1 or y == h - 1:
                return black
            r = math.hypot((x + 0.5) / w - 0.5, (y + 0.5) / h - 0.5) * 2
            return lerp(red_l, red_d, min(1, r * 1.1))

        def body_front(x, y, w, h):
            c = burst(x, y, w, h)
            mid = w // 2
            if 3 <= y <= h - 4 and abs(x + 0.5 - mid) < 3.5 and y > h * 0.3:
                c = white  # pickguard
            if y in (round(h * 0.4), round(h * 0.62)) and abs(x + 0.5 - mid) < 3:
                c = black  # pickups
            if y == round(h * 0.82) and abs(x + 0.5 - mid) < 3:
                c = chrome  # bridge
            if x in (mid - 1, mid) and y < round(h * 0.82):
                c = chrome  # strings
            return c

        def top_front(x, y, w, h):
            c = burst(x, y + h // 2, w, h * 2)
            if x in (w // 2 - 1, w // 2):
                c = chrome
            return c

        def neck_front(x, y, w, h):
            if y % 4 == 3:
                return fret
            return chrome if x in (1, w - 2) and w > 3 else wood_d

        def head(x, y, w, h):
            if x in (0, w - 1) and y % 2 == 1:
                return chrome  # tuners
            return black

        paint_box(px, areas['gbody'], k, {'front': body_front, 'all': lambda x, y, w, h: red_d if 0 < x < w - 1 and 0 < y < h - 1 else black})
        paint_box(px, areas['gtop'], k, {'front': top_front, 'all': lambda x, y, w, h: red_d if 0 < x < w - 1 else black})
        paint_box(px, areas['gneck'], k, {'front': neck_front, 'all': lambda x, y, w, h: wood})
        paint_box(px, areas['ghead'], k, {'all': head})
    elif iid == 'gloves':
        red, red_l, red_d, white, white_d, lace = (206, 32, 40), (246, 92, 86), (128, 16, 26), (244, 242, 236), (200, 196, 190), (180, 176, 170)

        def leather(x, y, w, h):
            # light from above and the front, a darker rim
            c = lerp(red_l, red, min(1, (y + 0.5) / h * 1.6))
            if x == 0 or x == w - 1 or y == h - 1:
                c = red_d
            return c

        paint_box(px, areas['glove'], k, {'top': lambda x, y, w, h: red_l, 'bottom': lambda x, y, w, h: red_d, 'side': leather})
        paint_box(px, areas['cuff'], k, {'all': lambda x, y, w, h: lace if x % 3 == 1 and y == h // 2 else (white_d if y == h - 1 else white)})


def paint_pet(pid, px, areas, k, rnd):
    """The textures of the pets: our own pixel art – big eyes on the front face, light from above."""
    def solid(c):
        return lambda x, y, w, h: c

    def eyes(base, at, eye=(28, 22, 30), shine=(255, 255, 255), size=2):
        """A front face with two eyes (top-left pixel of each in `at`) that have a shine in their top corner."""
        def fn(x, y, w, h):
            for ex, ey in at:
                if ex <= x < ex + size and ey <= y < ey + size:
                    return shine if (x, y) == (ex, ey) else eye
            return base(x, y, w, h) if callable(base) else base
        return fn

    if pid == 'fox':
        orange, light, dark, white, cream, black, brown = (232, 118, 40), (248, 152, 70), (184, 84, 28), (252, 248, 240), (236, 226, 210), (40, 30, 30), (74, 44, 32)

        def head_front(x, y, w, h):
            if y >= 4 and (x < 2 or x >= w - 2):
                return white
            return light if y == 0 else orange

        paint_box(px, areas['body'], k, {'top': lambda x, y, w, h: dark if x in (2, 3) and y % 3 == 1 else orange, 'bottom': solid(cream),
                                         'front': lambda x, y, w, h: white if 1 <= x < w - 1 and y >= 1 else orange,
                                         'side': lambda x, y, w, h: light if y == 0 else cream if y == h - 1 else orange})
        paint_box(px, areas['head'], k, {'front': eyes(head_front, [(1, 2), (5, 2)]), 'top': lambda x, y, w, h: light if (x + y) % 4 else orange,
                                         'bottom': solid(white), 'side': lambda x, y, w, h: white if y >= h - 2 else light if y == 0 else orange})
        paint_box(px, areas['snout'], k, {'front': lambda x, y, w, h: black if y == 0 and 1 <= x <= 2 else white, 'top': solid(light), 'all': solid(white)})
        paint_box(px, areas['ear'], k, {'front': lambda x, y, w, h: black if y == 0 else (255, 196, 186) if y == 2 else orange, 'all': lambda x, y, w, h: black if y == 0 else dark})
        paint_box(px, areas['eartip'], k, {'all': solid(black)})
        paint_box(px, areas['leg'], k, {'all': lambda x, y, w, h: black if y == h - 1 else brown, 'top': solid(dark), 'bottom': solid(black)})
        paint_box(px, areas['tail'], k, {'top': lambda x, y, w, h: dark if x in (1, 2) and y % 3 == 1 else light, 'bottom': solid(dark), 'all': lambda x, y, w, h: light if y == 0 else orange})
        # the brush: orange fur going over into the white tip in a ragged line
        paint_box(px, areas['brush'], k, {'top': lambda x, y, w, h: white if y >= h - 1 - (x % 2) else light, 'bottom': lambda x, y, w, h: cream if y <= (x % 2) else dark,
                                          'back': solid(white), 'front': solid(orange),
                                          'right': lambda x, y, w, h: white if x <= (y % 2) else light if y == 0 else orange,
                                          'left': lambda x, y, w, h: white if x >= w - 1 - (y % 2) else light if y == 0 else orange})
        paint_box(px, areas['tailtip'], k, {'all': lambda x, y, w, h: white if (x + y) % 3 else cream})
        # the ruff: white fur on the chest, the orange coat coming down over it at the sides
        paint_box(px, areas['ruff'], k, {'front': lambda x, y, w, h: white if (x + 2 * y) % 5 else cream, 'bottom': solid(cream), 'top': solid(light), 'back': solid(orange),
                                         'side': lambda x, y, w, h: (light if y == 0 else orange) if y < 2 + (x % 2) else white})
        paint_box(px, areas['lid'], k, {'all': lambda x, y, w, h: black if y == h - 1 else light})
    elif pid == 'babydragon':
        red, light, dark, belly, horn, wing, vein, gold = (202, 52, 42), (236, 96, 64), (138, 30, 32), (250, 192, 84), (242, 230, 204), (246, 136, 54), (176, 64, 36), (255, 226, 96)

        def scales(x, y, w, h):
            return light if y == 0 else dark if (x + 2 * y) % 5 == 0 else red

        paint_box(px, areas['body'], k, {'front': lambda x, y, w, h: belly if 1 <= x < w - 1 and y >= 1 else red, 'bottom': solid(belly), 'all': scales})
        paint_box(px, areas['head'], k, {'front': eyes(lambda x, y, w, h: light if y == 0 else red, [(1, 1), (4, 1)], eye=(40, 18, 10), shine=gold, size=1),
                                         'all': scales})
        paint_box(px, areas['snout'], k, {'front': lambda x, y, w, h: dark if y == 0 and x in (0, 3) else belly if y == h - 1 else red, 'top': solid(light), 'all': scales})
        paint_box(px, areas['horn'], k, {'all': lambda x, y, w, h: horn if y < h - 1 else (200, 186, 160)})
        paint_box(px, areas['spike'], k, {'all': solid(gold)})
        paint_box(px, areas['leg'], k, {'all': solid(dark), 'bottom': solid(horn)})
        paint_box(px, areas['tail'], k, {'all': scales, 'top': lambda x, y, w, h: gold if x == w // 2 and y % 2 == 0 else light})
        paint_box(px, areas['tail2'], k, {'all': scales})
        paint_box(px, areas['spade'], k, {'top': lambda x, y, w, h: gold if 0 < x < w - 1 and y > 0 else dark, 'all': solid(dark)})
        paint_box(px, areas['lid'], k, {'all': solid(dark)})
        # the wings: one small bat wing, cut in two where it folds
        w0, w1, wh = areas['wing0']['size'][0], areas['wing1']['size'][0], areas['wing0']['size'][1]
        pic = bat_wing(w0 + w1, wh, bone=dark, bone_light=(226, 84, 60), skin_light=(255, 178, 92), skin=wing, skin_dark=vein, claw=horn, small=True)
        at = 0
        for key in ('wing0', 'wing1'):
            ww = areas[key]['size'][0]
            strip = pic.crop((at, 0, at + ww, wh))
            f = faces(*areas[key]['uv'], areas[key]['size'], k)
            for name, piece in (('front', strip), ('back', strip.transpose(Image.FLIP_LEFT_RIGHT))):
                x0, y0 = round(f[name][0]), round(f[name][1])
                sp = piece.load()
                for y in range(wh):
                    for x in range(ww):
                        if sp[x, y][3]:
                            px[x0 + x, y0 + y] = sp[x, y]
            at += ww
    elif pid == 'ghost':
        white, shade, deep, eye, cheek = (246, 249, 255, 225), (222, 230, 248, 215), (196, 208, 236, 205), (36, 36, 62, 255), (255, 168, 190, 235)

        def face(x, y, w, h):
            if y in (3, 4) and x in (1, 2, 5, 6):
                return (255, 255, 255, 255) if (x, y) in ((1, 3), (5, 3)) else eye
            if y == 6 and 3 <= x <= 4:
                return eye
            if y == 5 and x in (0, 7):
                return cheek
            return hem(x, y, w, h)

        def hem(x, y, w, h):
            return white if y < h // 2 else shade

        def ragged(top, low):
            # a piece of the tail: its last row is torn
            return lambda x, y, w, h: (None if x % 3 == 1 else low) if y == h - 1 else top

        paint_box(px, areas['body'], k, {'front': face, 'top': solid(white), 'bottom': solid(deep), 'all': hem})
        paint_box(px, areas['dome'], k, {'all': solid(white)})
        paint_box(px, areas['hem1'], k, {'side': ragged(shade, deep), 'top': solid(shade), 'bottom': solid(deep)})
        paint_box(px, areas['hem2'], k, {'side': ragged(deep, (176, 190, 226, 190)), 'top': solid(deep), 'bottom': solid((176, 190, 226, 190))})
        paint_box(px, areas['hem3'], k, {'side': lambda x, y, w, h: None if y == h - 1 and x != w // 2 else (176, 190, 226, 190 - 40 * y), 'top': solid((176, 190, 226, 190)), 'bottom': solid((160, 176, 216, 120))})
        paint_box(px, areas['arm'], k, {'all': solid(shade), 'top': solid(white)})
        paint_box(px, areas['lid'], k, {'all': lambda x, y, w, h: eye if y == h - 1 else white})
    elif pid == 'bee':
        yellow, light, black, wing, rim = (250, 200, 46), (255, 226, 110), (44, 34, 30), (228, 242, 255), (170, 200, 232)
        stripes = {1, 2, 5, 6}

        def side(x, y, w, h):
            return black if x in stripes else light if y == 0 else yellow

        paint_box(px, areas['body'], k, {'front': eyes(lambda x, y, w, h: light if y == 0 else yellow, [(0, 1), (4, 1)], eye=black),
                                         'back': solid(yellow), 'top': lambda x, y, w, h: black if y in stripes else light,
                                         'bottom': lambda x, y, w, h: black if y in stripes else yellow, 'side': side})
        paint_box(px, areas['sting'], k, {'all': solid(black)})
        paint_box(px, areas['feeler'], k, {'all': solid(black)})
        paint_box(px, areas['knob'], k, {'all': solid(yellow), 'top': solid(light)})
        paint_box(px, areas['lid'], k, {'all': lambda x, y, w, h: black if y == h - 1 else light})
        paint_box(px, areas['leg'], k, {'all': solid(black)})
        paint_box(px, areas['wing'], k, {'all': lambda x, y, w, h: rim if x in (0, w - 1) or y in (0, h - 1) else wing})
    elif pid == 'minihammer':
        gold, light, dark, steel, steel_l, steel_d = (246, 178, 58), (255, 216, 112), (194, 122, 28), (176, 186, 200), (222, 230, 240), (120, 130, 146)
        wood, wood_d, grip, grip_d, mouth, blush = (156, 98, 52), (118, 70, 36), (214, 96, 32), (160, 64, 20), (92, 46, 18), (255, 140, 96)

        def face(x, y, w, h):
            if y in (2, 3) and x in (2, 3, 6, 7):
                return (28, 20, 18) if (x, y) in ((3, 3), (7, 3)) else (255, 255, 255)  # big eyes looking down a little
            if y == 4 and 4 <= x <= 5:
                return mouth
            if y == 4 and x in (1, 8):
                return blush
            return light if y == 0 else dark if y == h - 1 else gold

        paint_box(px, areas['head'], k, {'front': face, 'back': lambda x, y, w, h: light if y == 0 else dark if y == h - 1 else gold,
                                         'top': lambda x, y, w, h: light if y in (0, h - 1) or x in (0, w - 1) else gold, 'bottom': solid(dark),
                                         'right': lambda x, y, w, h: steel_l if x == 0 or y == 0 else steel_d if y == h - 1 else steel,
                                         'left': lambda x, y, w, h: steel_l if x == 0 or y == 0 else steel_d if y == h - 1 else steel})
        paint_box(px, areas['collar'], k, {'all': lambda x, y, w, h: light if y == 0 else gold})
        paint_box(px, areas['handle'], k, {'all': lambda x, y, w, h: wood_d if (x + y) % 4 == 0 else wood})
        paint_box(px, areas['grip'], k, {'all': lambda x, y, w, h: grip_d if y % 2 else grip, 'bottom': solid(grip_d)})
        paint_box(px, areas['lid'], k, {'all': lambda x, y, w, h: (28, 20, 18) if y == h - 1 else light})


def unfold(size, density):
    """The unfolded area of a box in texture pixels: (width, height) – Minecraft's layout."""
    w, h, d = size
    return math.ceil((2 * d + 2 * w) * density), math.ceil((d + h) * density)


def faces(u, v, size, density):
    """Where each face of a box sits in the texture: name → (x0, y0, x1, y1) in texture pixels."""
    w, h, d = size
    k = density
    return {
        'top': (u + d * k, v, u + (d + w) * k, v + d * k),
        'bottom': (u + (d + w) * k, v, u + (d + 2 * w) * k, v + d * k),
        'right': (u, v + d * k, u + d * k, v + (d + h) * k),
        'front': (u + d * k, v + d * k, u + (d + w) * k, v + (d + h) * k),
        'left': (u + (d + w) * k, v + d * k, u + (2 * d + w) * k, v + (d + h) * k),
        'back': (u + (2 * d + w) * k, v + d * k, u + (2 * d + 2 * w) * k, v + (d + h) * k),
    }


def pack(item):
    """Places the texture areas of an item's boxes (shelves, 64 pixels wide or more); returns (areas, width, height)."""
    areas, sizes = {}, {}
    for part in item['parts']:
        for b in part['boxes']:
            key = b['tex']
            if key not in sizes:
                sizes[key] = (unfold(b['size'], item['density']), b['size'])
    width = 64
    while width < max(w for (w, _), _ in sizes.values()):
        width *= 2
    x = y = row = 0
    for key, ((w, h), size) in sorted(sizes.items(), key=lambda kv: -kv[1][0][1]):
        if x + w > width:
            x, y, row = 0, y + row + 1, 0
        areas[key] = {'uv': (x, y), 'size': size}
        x += w + 1
        row = max(row, h)
    height = 32
    while height < y + row:
        height *= 2
    return areas, width, height


def shade(c, k):
    return tuple(max(0, min(255, round(v * k))) for v in c[:3])


def fill_face(px, rect, fn):
    x0, y0, x1, y1 = (round(v) for v in rect)
    for y in range(y0, y1):
        for x in range(x0, x1):
            c = fn(x - x0, y - y0, x1 - x0, y1 - y0)
            if c is not None:
                px[x, y] = c if len(c) == 4 else (*c, 255)


def paint_box(px, area, density, fns):
    """Paints the six faces of a box; fns: face name (or 'side' for the four sides, 'all') → fn(x, y, w, h) → rgb(a)."""
    rects = faces(*area['uv'], area['size'], density)
    for name, rect in rects.items():
        fn = fns.get(name) or (fns.get('side') if name in ('right', 'front', 'left', 'back') else None) or fns.get('all')
        if fn:
            fill_face(px, rect, fn)


def wing_shape(kind, w, h):
    """A small wing as seen from behind with its root on the left."""
    if kind in gen_wardrobe.WINGS:
        return gen_wardrobe.wing_picture(kind, w, h)
    if kind == 'butterfly':
        return butterfly_wing(w, h)
    raise KeyError(kind)


def bat_wing(w, h, bone=(58, 40, 48), bone_light=(96, 70, 80), skin_light=(124, 58, 80), skin=(86, 36, 58), skin_dark=(54, 20, 38), claw=(226, 216, 196), small=False):
    """A bat-like wing with its root on the left: a membrane scalloped between finger bones (a baby dragon's, a bat's; small: a
    pet's, a few pixels across – thin bones, no claws)."""
    im = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    X = lambda f: f * (w - 1)  # noqa: E731 – fractions of the picture
    Y = lambda f: f * (h - 1)  # noqa: E731
    root, elbow, tip = (0, Y(0.2)), (X(0.55), 0), (w - 1, Y(0.1))
    # finger tips along the bottom, scalloped membrane between them
    fingers = [(X(0.1), Y(0.78)), (X(0.32), Y(0.98)), (X(0.55), Y(0.94)), (X(0.78), Y(0.8)), (w - 1, Y(0.55))]
    pts = [root, elbow, tip] + list(reversed(fingers)) + [(0, Y(0.55))]
    d.polygon(pts, fill=(*skin, 255))
    prev = (0, Y(0.55))
    for f in fingers:
        mid = ((prev[0] + f[0]) / 2, (prev[1] + f[1]) / 2 - Y(0.13))
        d.polygon([prev, mid, f], fill=(0, 0, 0, 0))
        d.line([prev, mid, f], fill=(*skin_dark, 255))
        prev = f
    # light from above on the upper membrane
    d.polygon([root, elbow, tip, (X(0.8), Y(0.2)), (X(0.4), Y(0.14)), (0, Y(0.3))], fill=(*skin_light, 255))
    # finger bones from the elbow, the arm along the top
    for f in fingers:
        d.line([elbow, f], fill=(*bone, 255), width=1)
    d.line([root, elbow, tip], fill=(*bone_light, 255), width=1 if small else 2)
    if not small:
        d.line([(0, Y(0.2) + 2), (elbow[0], 2)], fill=(*bone, 255))
        # claws on the elbow and the tip
        d.polygon([(elbow[0] - 1, 2), (elbow[0] + 2, 2), (elbow[0] + 1, -1)], fill=(*claw, 255))
        d.polygon([(w - 3, Y(0.1)), (w - 1, Y(0.1) - 1), (w - 1, Y(0.1) + 2)], fill=(*claw, 255))
    else:
        im.putpixel((round(elbow[0]), 0), (*claw, 255))
    return im


def wing_mask_colours(mask, colour_at, border):
    """Colours every pixel inside `mask` (an L picture) by colour_at(x, y) and draws a one-pixel border around it."""
    w, h = mask.size
    m = mask.load()
    im = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    px = im.load()
    for y in range(h):
        for x in range(w):
            if m[x, y] < 128:
                continue
            edge = any(not (0 <= x + dx < w and 0 <= y + dy < h) or m[x + dx, y + dy] < 128 for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)))
            px[x, y] = (*(border if edge else colour_at(x, y)), 255)
    return im


def smooth_mask(w, h, shapes, k=8, cut=112):
    """A wing outline drawn k times bigger and shrunk back: smooth curves instead of jagged polygon steps. shapes:
    ('poly', [(fx, fy), …]) or ('ellipse', (fx0, fy0, fx1, fy1)) in fractions of the picture."""
    big = Image.new('L', (w * k, h * k), 0)
    d = ImageDraw.Draw(big)
    for kind, pts in shapes:
        if kind == 'poly':
            d.polygon([(fx * w * k, fy * h * k) for fx, fy in pts], fill=255)
        else:
            fx0, fy0, fx1, fy1 = pts
            d.ellipse((fx0 * w * k, fy0 * h * k, fx1 * w * k, fy1 * h * k), fill=255)
    small = big.resize((w, h), Image.BOX)
    return small.point(lambda v: 255 if v >= cut else 0)


def edge_distance(mask):
    """For every pixel inside the mask: how far (in pixels) the nearest pixel outside it is (the picture's top, right and
    bottom border count as outside; the left one is the wing's root)."""
    w, h = mask.size
    m = mask.load()
    # the left border is where the wing meets the body: not an edge
    out = [(x, y) for y in range(-1, h + 1) for x in range(0, w + 1) if not (0 <= x < w and 0 <= y < h) or m[x, y] < 128]
    dist = {}
    for y in range(h):
        for x in range(w):
            if m[x, y] >= 128:
                dist[x, y] = min(math.hypot(x - ox, y - oy) for ox, oy in out if abs(x - ox) <= 4 and abs(y - oy) <= 4) if any(
                    abs(x - ox) <= 4 and abs(y - oy) <= 4 for ox, oy in out) else 5.0
    return dist


def butterfly_wing(w, h):
    """A butterfly wing seen from behind, root on the left: a big pointed forewing and a rounded hindwing that meet at
    the body, shining blue (dark at the root, bright in the middle) inside a black border with white dots, thin veins
    and a gloss on the forewing."""
    mask = smooth_mask(w, h, [
        # forewing: from the root up the leading edge to a rounded tip, down the outer edge and back to the body
        ('poly', [(0, 0.34), (0.18, 0.2), (0.45, 0.08), (0.72, 0.0), (0.9, 0.0), (0.99, 0.07), (0.98, 0.22), (0.9, 0.38),
                  (0.76, 0.5), (0.5, 0.56), (0.2, 0.56), (0, 0.54)]),
        ('ellipse', (0.78, -0.02, 1.0, 0.2)),
        # hindwing: rounded, a little tail at the bottom
        ('poly', [(0, 0.5), (0.35, 0.5), (0.62, 0.56), (0.74, 0.68), (0.72, 0.82), (0.58, 0.94), (0.42, 1.0), (0.3, 0.96),
                  (0.14, 0.84), (0, 0.72)]),
        ('ellipse', (0.3, 0.52, 0.76, 0.96)),
    ])
    dist = edge_distance(mask)
    root = (0.0, h * 0.53)
    stops = [(0.0, (16, 20, 74)), (0.18, (30, 60, 190)), (0.42, (44, 142, 255)), (0.62, (110, 214, 255)), (0.8, (60, 120, 240)), (1.0, (40, 60, 180))]
    im = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    px = im.load()
    for (x, y), dd in dist.items():
        r = min(1.0, math.hypot(x / w, (y - root[1]) / h * 1.15) / 1.05)
        c = palette(stops, r)
        # gloss: a light streak across the forewing
        g = max(0.0, 1 - abs((x / w) * 0.9 - (1 - y / (h * 0.5)) * 0.55 - 0.18) * 7) if y < h * 0.5 else 0.0
        c = lerp(c, (200, 240, 255), 0.45 * g)
        outer = x > w * 0.2  # the black border runs round the outside, not along the body
        if dd <= 1.0:
            c = (10, 8, 26)
        elif outer and dd <= 2.6:
            c = (18, 14, 40)
        px[x, y] = (*[int(round(v)) for v in c], 255)
    dr = ImageDraw.Draw(im)
    # veins from the root to the border, drawn only over the blue
    for fx, fy in ((0.3, 0.12), (0.58, 0.05), (0.86, 0.1), (0.92, 0.3), (0.7, 0.48), (0.66, 0.72), (0.5, 0.9), (0.28, 0.88)):
        steps = 40
        for i in range(steps):
            t = i / steps
            x, y = round(root[0] + (fx * w - root[0]) * t), round(root[1] + (fy * h - root[1]) * t)
            if (x, y) in dist and dist[x, y] > 2.6:
                r, g, b, _ = px[x, y]
                px[x, y] = (int(r * 0.45), int(g * 0.45), int(b * 0.6), 255)
    # white dots in the black border
    for fx, fy in ((0.94, 0.12), (0.88, 0.04), (0.74, 0.03), (0.95, 0.26), (0.86, 0.4), (0.72, 0.58), (0.7, 0.76), (0.6, 0.88), (0.46, 0.95)):
        best = None
        for (x, y), dd in dist.items():
            if 1.0 < dd <= 2.6 and x > w * 0.2:
                d2 = (x - fx * w) ** 2 + (y - fy * h) ** 2
                if best is None or d2 < best[0]:
                    best = (d2, x, y)
        if best:
            px[best[1], best[2]] = (250, 250, 255, 255)
    return im


# Small pictures for the panes of light (rows of letters; see stamp): a flame, a four-pointed star, a grain.
FLAME = ['..o..', '..O..', '.oYo.', '.OYO.', 'oYWYo', '.OYO.']
STAR = ['..a..', '..b..', 'abWba', '..b..', '..a..']
GRAIN = ['.a.', 'aWa', '.a.']


def stamp(px, area, density, rows, colours):
    """Paints a little picture on every face of a flat box that has room for it (both sides of a pane); rows: one
    string per row, a letter per pixel – its colour in `colours`, '.' = nothing."""
    for rect in faces(*area['uv'], area['size'], density).values():
        if round(rect[2] - rect[0]) == len(rows[0]) and round(rect[3] - rect[1]) == len(rows):
            fill_face(px, rect, lambda x, y, w, h: colours.get(rows[y][x]))


def paint_halo(iid, px, areas, k):
    """A halo: the ring in its colours (the rainbow one segment by segment, two lights on the golden one), spikes on
    the dark one, icicles under the frost one, flames on the fire one, the glow under it and the sparks round it."""
    style = HALOS[iid]
    more = HALO_MORE.get(iid, {})
    rings = sorted(key for key in areas if key.startswith('ring'))
    for key in rings:
        if 'segment' in more:
            gold = list(more['segment'](int(key[4:] or 0)))
        elif style is None:
            i = int(key[4:] or 0)
            gold = [rainbow(i, light=0.6), rainbow(i), rainbow(i, light=-1)]
        else:
            gold = list(style[:3])
            lit = {'ringa': 0.4, 'ringb': 0.85}.get(key, 0)  # the lights that run round the golden ring
            if lit:
                gold = [lerp(c, (255, 255, 240), lit) for c in gold]
        paint_box(px, areas[key], k, {'top': lambda x, y, w, h, g=gold: g[0], 'bottom': lambda x, y, w, h, g=gold: g[2],
                                       'all': lambda x, y, w, h, g=gold: g[1] if y == 0 else g[2]})
    if 'spike' in areas:
        light, mid, dark = style[:3]
        paint_box(px, areas['spike'], k, {'top': lambda x, y, w, h: light, 'side': lambda x, y, w, h: mid if y < h - 1 else dark, 'bottom': lambda x, y, w, h: dark})
    for key in areas:
        if key.startswith('icicle'):
            light, mid, dark = style[:3]
            paint_box(px, areas[key], k, {'all': lambda x, y, w, h: (255, 255, 255) if y == h - 1 else light if y % 2 == 0 else mid})
    if 'flame' in areas:
        colours = {'W': (255, 250, 200, 255), 'Y': (255, 214, 90, 255), 'O': (255, 140, 40, 235), 'o': (232, 70, 20, 170)}
        stamp(px, areas['flame'], k, FLAME, colours)
        stamp(px, areas['flameside'], k, FLAME, colours)
    glow = RAINBOW_GLOW if style is None else style[3]
    light = (255, 255, 255) if style is None else style[0]
    colours = {'W': (255, 255, 255, 255), 'b': (*light, 235), 'a': (*glow, 150 if 'spark' not in more else 255)}
    stamp(px, areas['spark'], k, more.get('spark', STAR), colours)
    stamp(px, areas['sparkside'], k, more.get('spark', STAR), colours)
    if 'paint' in more:
        more['paint'](px, areas, k)
    g = faces(*areas['glow']['uv'], areas['glow']['size'], k)
    for name in ('top', 'bottom'):
        x0, y0, x1, y1 = (round(v) for v in g[name])
        for y in range(y0, y1):
            for x in range(x0, x1):
                dx, dy = x - (x0 + x1 - 1) / 2, y - (y0 + y1 - 1) / 2
                r = math.hypot(dx, dy) / ((x1 - x0) / 2)
                ring = 1 - abs(r - 0.66) / 0.3
                if ring > 0:
                    alpha = (0, 40, 70, 100)[min(3, int(ring * 4))]
                    if alpha:
                        c = rainbow(round((math.atan2(dy, dx) / (2 * math.pi)) * 12) % 12, light=0.3) if style is None else glow
                        px[x, y] = (*c, alpha)


def gem(base, light, dark):
    """A cut stone: a light corner, a dark one."""
    return lambda x, y, w, h: light if (x, y) == (0, 0) else dark if (x, y) == (w - 1, h - 1) else base


def edged(base, light, dark):
    """A side face: a light top row, a dark bottom row, the colour between."""
    return lambda x, y, w, h: light if y == 0 else dark if y == h - 1 else base


def framed(base, edge):
    """A top face with a border."""
    return lambda x, y, w, h: edge if x in (0, w - 1) or y in (0, h - 1) else base


def paint_hat(iid, px, areas, k, rnd):
    """The hats added after the first three: each box painted face by face."""
    P = lambda key, fns: paint_box(px, areas[key], k, fns)  # noqa: E731
    clear = lambda x, y, w, h: None  # noqa: E731
    if iid == 'wizard':
        purple, purple_l, purple_d, star, gold = (78, 44, 150), (118, 78, 200), (44, 22, 96), (255, 232, 112), (246, 192, 60)

        def cloth(x, y, w, h, seed):
            if (x * 7 + y * 5 + seed) % 11 == 0:
                return star
            return purple_l if x == 0 else purple_d if x == w - 1 else purple
        P('brim', {'top': framed(purple, purple_l), 'bottom': lambda x, y, w, h: purple_d, 'side': lambda x, y, w, h: purple_l})
        P('cone1', {'side': lambda x, y, w, h: gold if y == h - 1 else cloth(x, y, w, h, 1), 'top': lambda x, y, w, h: purple, 'bottom': lambda x, y, w, h: purple_d})
        P('cone2', {'side': lambda x, y, w, h: cloth(x, y, w, h, 3), 'top': lambda x, y, w, h: purple, 'bottom': lambda x, y, w, h: purple_d})
        P('cone3', {'side': lambda x, y, w, h: cloth(x, y, w, h, 5), 'top': lambda x, y, w, h: purple, 'bottom': lambda x, y, w, h: purple_d})
        P('tip', {'side': lambda x, y, w, h: cloth(x, y, w, h, 7), 'top': lambda x, y, w, h: purple_l, 'bottom': lambda x, y, w, h: purple_d})
        P('tip2', {'all': lambda x, y, w, h: purple_l, 'back': lambda x, y, w, h: star, 'bottom': lambda x, y, w, h: purple_d})
        P('buckle', {'front': lambda x, y, w, h: purple_d if (x, y) == (w // 2, h // 2) and w > 2 else gold if (x + y) % 2 else star, 'all': lambda x, y, w, h: gold})
        stamp(px, areas['star'], k, STAR, {'W': (255, 255, 255, 255), 'b': (255, 244, 170, 235), 'a': (255, 214, 110, 150)})
        stamp(px, areas['starside'], k, STAR, {'W': (255, 255, 255, 255), 'b': (255, 244, 170, 235), 'a': (255, 214, 110, 150)})
    elif iid == 'viking':
        steel, steel_l, steel_d, rivet = (146, 152, 166), (198, 204, 214), (92, 96, 110), (236, 238, 242)
        bone, bone_d, tip = (238, 228, 202), (204, 190, 156), (150, 132, 100)
        P('band', {'side': lambda x, y, w, h: rivet if y == 0 and x % 3 == 1 else steel_d if y == h - 1 else steel, 'top': lambda x, y, w, h: steel, 'bottom': lambda x, y, w, h: steel_d})
        P('dome1', {'side': edged(steel, steel_l, steel_d), 'top': framed(steel_l, steel), 'bottom': lambda x, y, w, h: steel_d})
        P('dome2', {'all': lambda x, y, w, h: steel_l})
        P('nasal', {'all': lambda x, y, w, h: steel_l if y == 0 else steel})
        P('ridge', {'top': lambda x, y, w, h: rivet if y % 2 == 0 else steel_l, 'all': lambda x, y, w, h: steel_d})
        P('horn1', {'all': lambda x, y, w, h: bone if (x + y) % 3 else bone_d})
        P('horn2', {'all': lambda x, y, w, h: bone_d if y == h - 1 else bone})
        P('horn3', {'all': lambda x, y, w, h: tip if y == 0 else bone_d})
    elif iid == 'headphones':
        black, grey, glow, gold = (28, 28, 34), (62, 62, 74), (70, 230, 255), (246, 192, 60)
        P('band', {'top': lambda x, y, w, h: gold if x == w // 2 else grey, 'all': lambda x, y, w, h: black})
        P('side', {'all': lambda x, y, w, h: grey})
        light = (120, 120, 138)
        # the outer side: a ring (dim – the light that beats lies on top of it) round a dark middle; front and back:
        # grey with a light top, so the cups show from every side
        dim = (30, 112, 132)
        P('cup', {'side': lambda x, y, w, h: (dim if x in (0, w - 1) or y in (0, h - 1) else black) if w > 2 else light if y == 0 else grey,
                  'top': lambda x, y, w, h: light, 'bottom': lambda x, y, w, h: black})
        P('light', {'side': lambda x, y, w, h: (*glow, 255) if x in (0, w - 1) or y in (0, h - 1) else None})
        P('arm', {'all': lambda x, y, w, h: grey, 'top': lambda x, y, w, h: light})
        P('mic', {'all': lambda x, y, w, h: black if (x + y) % 2 else grey, 'front': lambda x, y, w, h: glow if x == 0 else black if (x + y) % 2 else grey})
    elif iid == 'catears':
        fur, fur_l, fur_d, pink = (238, 236, 240), (255, 255, 255), (196, 192, 204), (255, 158, 196)
        for key in ('ear1', 'ear2', 'ear3', 'ear4'):
            P(key, {'front': lambda x, y, w, h: pink if 0 < x < w - 1 else fur_l if w == 1 else fur, 'top': lambda x, y, w, h: fur_l,
                    'side': lambda x, y, w, h: fur if (x + y) % 3 else fur_d, 'bottom': lambda x, y, w, h: fur_d})
    elif iid == 'devilhorns':
        red, red_l, red_d, tip = (198, 28, 30), (240, 82, 62), (128, 14, 20), (80, 6, 10)
        P('horn1', {'all': lambda x, y, w, h: red_l if y == 0 else red if (x + y) % 3 else red_d})
        P('horn2', {'all': lambda x, y, w, h: red_l if x == 0 else red})
        P('horn3', {'all': lambda x, y, w, h: tip})
        P('ember', {'all': lambda x, y, w, h: (255, 110, 36, 130), 'top': lambda x, y, w, h: (255, 196, 84, 170), 'bottom': lambda x, y, w, h: (220, 40, 20, 90)})
    elif iid == 'partyhat':
        stripes = [(255, 92, 144), (92, 200, 255), (255, 222, 84), (140, 230, 120)]
        for key in ('cone1', 'cone2', 'cone3'):
            P(key, {'all': lambda x, y, w, h: stripes[(x + y) % 4]})
        P('ball', {'all': lambda x, y, w, h: (255, 255, 255) if (x * 3 + y + rnd.randrange(2)) % 4 else (255, 236, 150)})
    elif iid == 'cap':
        cloth, cloth_l, cloth_d, gold, gold_d = (34, 36, 46), (58, 60, 74), (20, 20, 28), (246, 192, 60), (196, 140, 30)
        # a little golden hammer on the front: the head on top, the handle under it
        hammer = {(2, 0), (3, 0), (4, 0), (5, 0), (3, 1), (4, 1), (4, 2)}
        P('crown', {'front': lambda x, y, w, h: gold if (x, y) in hammer else cloth_l if y == 0 else cloth, 'side': lambda x, y, w, h: cloth_l if y == 0 else cloth,
                    'top': lambda x, y, w, h: gold if (x, y) in ((w // 2 - 1, h // 2 - 1), (w // 2, h // 2 - 1), (w // 2 - 1, h // 2), (w // 2, h // 2)) else framed(cloth, cloth_l)(x, y, w, h),
                    'bottom': lambda x, y, w, h: cloth_d})
        P('visor', {'top': lambda x, y, w, h: gold if y == 0 else cloth_l, 'bottom': lambda x, y, w, h: gold_d if y == 0 else cloth_d,
                    'side': lambda x, y, w, h: gold})
        P('button', {'top': lambda x, y, w, h: gold, 'all': lambda x, y, w, h: gold_d})
    elif iid == 'flowercrown':
        leaf, leaf_l, leaf_d = (70, 160, 70), (120, 206, 96), (40, 110, 50)
        P('leaves', {'side': lambda x, y, w, h: leaf_l if (x * 5 + rnd.randrange(3)) % 4 == 0 else leaf if x % 2 else leaf_d, 'top': clear, 'bottom': clear})
        petals = {'rose': ((255, 120, 170), (255, 206, 226)), 'daisy': ((255, 255, 250), (255, 214, 70)), 'violet': ((170, 120, 255), (236, 220, 255))}
        for key, (petal, centre) in petals.items():
            if key in areas:
                P(key, {'top': lambda x, y, w, h, c=centre: c, 'all': lambda x, y, w, h, p=petal: p})
        stamp(px, areas['pollen'], k, GRAIN, {'W': (255, 255, 240, 255), 'a': (255, 226, 120, 190)})
        stamp(px, areas['pollenside'], k, GRAIN, {'W': (255, 255, 240, 255), 'a': (255, 226, 120, 190)})


def paint_item(iid, item):
    areas, tw, th = pack(item)
    k = item['density']
    im = Image.new('RGBA', (tw, th), (0, 0, 0, 0))
    px = im.load()
    rnd = random.Random(iid)
    if gen_wardrobe.paints(iid, item):
        gen_wardrobe.paint(iid, item, px, areas, k)
    elif item['slot'] == 'wings':
        # one picture of the whole wing, cut into its three pieces (the back face is the same picture mirrored)
        pieces = [areas[f'wing{i}'] for i in range(3)]
        h = pieces[0]['size'][1]
        pic = wing_shape(iid, sum(a['size'][0] for a in pieces) * k, h * k)
        WING_PICTURES[iid] = pic
        at = 0
        for a in pieces:
            w = a['size'][0]
            strip = pic.crop((at * k, 0, (at + w) * k, h * k))
            f = faces(*a['uv'], a['size'], k)
            im.alpha_composite(strip, (round(f['front'][0]), round(f['front'][1])))
            im.alpha_composite(strip.transpose(Image.FLIP_LEFT_RIGHT), (round(f['back'][0]), round(f['back'][1])))
            at += w
    elif item['slot'] == 'prop':
        paint_prop(iid, px, areas, k)
    elif item['slot'] == 'pet':
        paint_pet(iid, px, areas, k, rnd)
    elif item['slot'] == 'halo':
        paint_halo(iid, px, areas, k)
    elif iid in ('wizard', 'viking', 'headphones', 'catears', 'devilhorns', 'partyhat', 'cap', 'flowercrown'):
        paint_hat(iid, px, areas, k, rnd)
    elif iid == 'crown':
        gold, gold_l, gold_d, velvet, velvet_d = (246, 196, 52), (255, 236, 130), (186, 128, 20), (170, 24, 40), (120, 14, 28)
        gems = [(220, 30, 50), (40, 120, 230), (40, 190, 90)]

        def band_side(x, y, w, h):
            if y == 0:
                return gold_l
            if y == h - 1:
                return gold_d
            if x % 4 == 2:
                return gems[(x // 4) % 3]
            return gold

        def velvet_top(x, y, w, h):
            edge = x == 0 or y == 0 or x == w - 1 or y == h - 1
            return gold_d if edge else (velvet if (x + y) % 3 else velvet_d)

        paint_box(px, areas['band'], k, {'side': band_side, 'top': velvet_top, 'bottom': lambda x, y, w, h: gold_d})
        for key in ('spike', 'point'):
            paint_box(px, areas[key], k, {'top': lambda x, y, w, h: (255, 250, 220), 'side': lambda x, y, w, h: gold_l if y == 0 else gold if y < h - 1 else gold_d,
                                           'bottom': lambda x, y, w, h: gold_d})
        paint_box(px, areas['ruby'], k, {'all': gem((226, 34, 56), (255, 150, 160), (140, 12, 34))})
        paint_box(px, areas['sapphire'], k, {'all': gem((44, 124, 236), (160, 208, 255), (20, 60, 150))})
        paint_box(px, areas['emerald'], k, {'all': gem((44, 196, 96), (170, 246, 190), (16, 110, 50))})
        stamp(px, areas['star'], k, STAR, {'W': (255, 255, 255, 255), 'b': (255, 246, 190, 235), 'a': (255, 220, 120, 150)})
        stamp(px, areas['starside'], k, STAR, {'W': (255, 255, 255, 255), 'b': (255, 246, 190, 235), 'a': (255, 220, 120, 150)})
    elif iid == 'tophat':
        black, black_l, black_d, red, red_l = (30, 28, 34), (58, 54, 66), (16, 14, 18), (176, 28, 36), (226, 70, 70)
        paint_box(px, areas['brim'], k, {'top': lambda x, y, w, h: black_l if (x in (0, w - 1) or y in (0, h - 1)) else black,
                                          'bottom': lambda x, y, w, h: black_d, 'side': lambda x, y, w, h: black_l})
        paint_box(px, areas['crown'], k, {'top': lambda x, y, w, h: black_l if (x in (0, w - 1) or y in (0, h - 1)) else black,
                                           'side': lambda x, y, w, h: black_l if x == 1 else black if x < w - 1 else black_d, 'bottom': lambda x, y, w, h: black_d})
        paint_box(px, areas['ribbon'], k, {'side': lambda x, y, w, h: red_l if y == 0 else red, 'top': lambda x, y, w, h: None,
                                            'bottom': lambda x, y, w, h: None})
        # a little golden buckle on the front of the ribbon
        fr = faces(*areas['ribbon']['uv'], areas['ribbon']['size'], k)['front']
        bx = round(fr[0]) + 3
        px[bx, round(fr[1])] = (255, 214, 90, 255)
        px[bx, round(fr[1]) + 1] = (210, 160, 40, 255)
        # the buckle itself: a golden frame that stands out of the ribbon
        paint_box(px, areas['buckle'], k, {'front': lambda x, y, w, h: (255, 236, 150) if (x, y) == (0, 0) else (246, 196, 60) if (x + y) % 2 == 0 else (200, 150, 36),
                                            'all': lambda x, y, w, h: (210, 160, 40)})
        stamp(px, areas['star'], k, STAR, {'W': (255, 255, 255, 255), 'b': (255, 246, 190, 235), 'a': (255, 220, 120, 150)})
        stamp(px, areas['starside'], k, STAR, {'W': (255, 255, 255, 255), 'b': (255, 246, 190, 235), 'a': (255, 220, 120, 150)})
    elif iid == 'santa':
        red, red_l, red_d = (204, 30, 38), (236, 70, 64), (150, 18, 28)
        white, white_d = (250, 250, 246), (214, 218, 226)

        def fur(x, y, w, h):
            return white if (x * 7 + y * 3 + rnd.randrange(3)) % 5 else white_d

        def cloth(x, y, w, h):
            return red_l if y == 0 and x % 3 == 0 else red_d if (x + y * 2) % 7 == 0 else red

        paint_box(px, areas['fur'], k, {'all': fur})
        for key in ('cone1', 'cone2', 'cone3', 'tip', 'end'):
            paint_box(px, areas[key], k, {'all': cloth, 'top': lambda x, y, w, h: red_l})
        paint_box(px, areas['pompom'], k, {'all': fur})
    return im, areas, tw, th


# ───────────── flat pictures for the launcher (skin pixels; PX picture pixels per skin pixel) ─────────────
PX = 4


def project_hat(item, tex, areas, view):
    """A hat seen straight from the front or from behind: the front (back) faces of its boxes, far ones first."""
    k = item['density']
    boxes = []
    for part in item['parts']:
        if part.get('anim') in HIDDEN_AT_REST or part.get('glow'):
            continue  # what comes and goes, and lights lying on the hat (a flat picture cannot glow)
        cx, cy, cz = part['pivot']
        for b in part['boxes']:
            (ox, oy, oz), (w, h, d), g = b['origin'], b['size'], b['inflate']
            boxes.append((cx + ox - g, cy + oy - g, cz + oz - g, cx + ox + w + g, cy + oy + h + g, cz + oz + d + g, b))
    x0 = min(b[0] for b in boxes)
    x1 = max(b[3] for b in boxes)
    y0 = min(b[1] for b in boxes)
    y1 = max(b[4] for b in boxes)
    width, height = math.ceil((x1 - x0) * PX), math.ceil((y1 - y0) * PX)
    out = Image.new('RGBA', (width, height), (0, 0, 0, 0))
    # far faces first: seen from the front a box's face is at its smallest z, seen from behind at its largest
    order = sorted(boxes, key=lambda b: -b[2] if view == 'front' else b[5])
    for bx0, by0, bz0, bx1, by1, bz1, b in order:
        f = faces(*areas[b['tex']]['uv'], b['size'], k)['front' if view == 'front' else 'back']
        face = tex.crop(tuple(round(v) for v in f))
        if face.width == 0 or face.height == 0:
            continue
        w, h = round((bx1 - bx0) * PX), round((by1 - by0) * PX)
        face = face.resize((max(1, w), max(1, h)), Image.NEAREST)
        if b['mirror']:
            face = face.transpose(Image.FLIP_LEFT_RIGHT)
        left = bx0 - x0 if view == 'front' else x1 - bx1  # seen from behind, left and right swap
        out.alpha_composite(face, (round(left * PX), round((by0 - y0) * PX)))
    # skin pixels of the figure: the head's x 0 is the figure's 8, its y 0 the figure's 8
    place = {'x': round(8 + (x0 if view == 'front' else -x1), 3), 'y': round(8 + y0, 3), 'w': round(x1 - x0, 3), 'h': round(y1 - y0, 3)}
    return out, place


def project_pet(item, tex, areas, view):
    """A pet seen straight from the front or from behind next to the figure (its parts at rest): a walker by the foot, a flyer by the shoulder."""
    k = item['density']
    anchor = PICTURE_WALK if item.get('move') == 'walk' else PICTURE_FLY
    boxes = []
    for part in item['parts']:
        if part.get('anim') in HIDDEN_AT_REST:
            continue
        s = part['scale']
        px_, py_, pz_ = (part['pivot'][i] + anchor[i] for i in range(3))
        for b in part['boxes']:
            (ox, oy, oz), (w, h, d), g = b['origin'], b['size'], b['inflate']
            corners = [(x, y, z) for x in (ox - g, ox + w + g) for y in (oy - g, oy + h + g) for z in (oz - g, oz + d + g)]
            if part.get('rot'):
                rx = math.radians(part['rot'][0])
                corners = [(x, y * math.cos(rx) - z * math.sin(rx), y * math.sin(rx) + z * math.cos(rx)) for x, y, z in corners]
            xs, ys, zs = zip(*[(px_ + x * s, py_ + y * s, pz_ + z * s) for x, y, z in corners])
            boxes.append((min(xs), min(ys), min(zs), max(xs), max(ys), max(zs), b))
    x0 = min(b[0] for b in boxes)
    x1 = max(b[3] for b in boxes)
    y0 = min(b[1] for b in boxes)
    y1 = max(b[4] for b in boxes)
    out = Image.new('RGBA', (math.ceil((x1 - x0) * PX), math.ceil((y1 - y0) * PX)), (0, 0, 0, 0))
    order = sorted(boxes, key=lambda b: -b[2] if view == 'front' else b[5])
    for bx0, by0, bz0, bx1, by1, bz1, b in order:
        f = faces(*areas[b['tex']]['uv'], b['size'], k)['front' if view == 'front' else 'back']
        face = tex.crop(tuple(round(v) for v in f))
        w, h = round((bx1 - bx0) * PX), round((by1 - by0) * PX)
        if face.width == 0 or face.height == 0:
            if b['size'][1] == 0:  # a flat wing lying down: seen edge-on, a thin line
                face = tex.crop(tuple(round(v) for v in faces(*areas[b['tex']]['uv'], b['size'], k)['top']))
                h = max(1, PX // 2)
            else:
                continue
        face = face.resize((max(1, w), max(1, h)), Image.NEAREST)
        if b['mirror']:
            face = face.transpose(Image.FLIP_LEFT_RIGHT)
        left = bx0 - x0 if view == 'front' else x1 - bx1
        out.alpha_composite(face, (round(left * PX), round((by0 - y0) * PX)))
    place = {'x': round(8 + (x0 if view == 'front' else -x1), 3), 'y': round(8 + y0, 3), 'w': round(x1 - x0, 3), 'h': round(y1 - y0, 3)}
    return out, place


def halo_picture(iid='halo'):
    style = HALOS[iid]
    w, h = 11, 4
    more = HALO_MORE.get(iid, {})
    top = 2 if iid in ('halovoid', 'halofire', 'halonature') else more.get('top', 0)  # room for the spikes or the flames above the ring
    low = 1 if iid == 'halofrost' else 0  # … and for the icicles under it
    out = Image.new('RGBA', (w * PX, (h + top + low) * PX), (0, 0, 0, 0))
    d = ImageDraw.Draw(out)
    oy = top * PX
    ring = (3, 3 + oy, w * PX - 4, h * PX - 4 + oy)
    glow = Image.new('RGBA', out.size, (0, 0, 0, 0))
    gc = RAINBOW_GLOW if style is None else style[3]
    ImageDraw.Draw(glow).ellipse((2, 2 + oy, w * PX - 3, h * PX - 3 + oy), outline=(*gc, 150), width=5)
    out.alpha_composite(glow.filter(ImageFilter.GaussianBlur(2)))
    cx, cy, rx, ry = w * PX / 2, oy + h * PX / 2, w * PX / 2 - 4, h * PX / 2 - 4

    def on_ring(fx, front):
        """A point of the ring: fx -1 … 1 across it, on its far or its near side."""
        return cx + fx * rx, cy + (1 if front else -1) * math.sqrt(max(0.0, 1 - fx * fx)) * ry

    if iid == 'halofrost':  # icicles hang from the near side
        light, mid, dark = style[:3]
        for fx, length in ((-0.7, 4), (-0.25, 6), (0.3, 4), (0.75, 5)):
            x, y = on_ring(fx, True)
            d.polygon([(x - 1.5, y), (x + 1.5, y), (x, y + length)], fill=(*light, 255), outline=(*mid, 255))
    if 'segment' in more or 'gaps' in more:
        for i in range(12):
            if i not in more.get('gaps', ()):
                d.arc(ring, i * 30, i * 30 + 31, fill=(*(more['segment'](i)[1] if 'segment' in more else style[1]), 255), width=3)
        d.arc(ring, 190, 350, fill=(255, 255, 255, 140), width=1)
    elif style is None:
        for i in range(12):
            d.arc(ring, i * 30, i * 30 + 31, fill=(*rainbow(i), 255), width=3)
        d.arc(ring, 190, 350, fill=(255, 255, 255, 140), width=1)
    else:
        light, mid, dark = style[:3]
        d.ellipse(ring, outline=(*mid, 255), width=3)
        d.arc(ring, 190, 350, fill=(*light, 255), width=2)
        if iid in ('halovoid', 'halonature') or more.get('spikes'):
            for fx in (-0.8, -0.35, 0.35, 0.8):
                x, y = on_ring(fx, False)
                d.polygon([(x - 3, y), (x + 3, y), (x, y - top * PX - 1)], fill=(*mid, 255), outline=(*dark, 255))
        if iid == 'halofire':
            for fx, tall in ((-0.82, 6), (-0.4, 8), (0.05, 7), (0.5, 8), (0.86, 6)):
                x, y = on_ring(fx, False)
                d.polygon([(x - 2.5, y + 1), (x + 2.5, y + 1), (x + 0.5, y - tall)], fill=(*mid, 255))
                d.polygon([(x - 1, y + 1), (x + 1, y + 1), (x, y - tall * 0.55)], fill=(*light, 255))
    # a spark or two going round it
    spark = (255, 255, 255) if style is None else style[0]
    for fx, front in ((-0.98, True), (0.62, True)):
        x, y = on_ring(fx * 1.12, front)
        x, y = round(x), round(y) + (2 if front else -2)
        d.line((x - 2, y, x + 2, y), fill=(*spark, 230))
        d.line((x, y - 2, x, y + 2), fill=(*spark, 230))
        out.putpixel((max(0, min(out.width - 1, x)), max(0, min(out.height - 1, y))), (255, 255, 255, 255))
    place = {'x': 8 - w / 2, 'y': round(8 + HALO_Y - h / 2 - top, 3), 'w': w, 'h': h + top + low}
    return out, place


def wings_picture(iid, tex, areas, item, under):
    """Both wings seen from behind, raised a little – they fit next to the figure (and above its shoulders)."""
    k = item['density']
    whole = WING_PICTURES[iid]
    pic = whole.transpose(Image.FLIP_LEFT_RIGHT)  # as seen from behind: tip on the left, root on the right
    # skin pixels: each wing 9 wide; the figure is 16 wide, the canvas has one pixel of room on each side
    span_w, span_h = 9.0, whole.height * 9.0 / whole.width
    wing = pic.resize((round(span_w * PX), round(span_h * PX)), Image.NEAREST)
    wing = wing.rotate(-14, resample=Image.NEAREST, expand=True)
    total_w = 18 * PX
    out = Image.new('RGBA', (total_w, wing.height), (0, 0, 0, 0))
    # seen from behind the player's left wing is on the left of the picture – as the back face shows it, root on the
    # right, at the body – and the right wing is its mirror: both grow from the middle out, tips raised outside
    out.alpha_composite(wing, (total_w // 2 - wing.width + PX // 2, 0))
    out.alpha_composite(wing.transpose(Image.FLIP_LEFT_RIGHT), (total_w // 2 - PX // 2, 0))
    if under:
        dark = Image.new('RGBA', out.size, (0, 0, 0, 0))
        dark.paste((20, 14, 24, 255), mask=out.getchannel('A'))
        out = Image.blend(out, dark, 0.45)
        out.putalpha(dark.getchannel('A'))
    place = {'x': -1, 'y': round(8 + 2.5 - wing.height / PX * 0.6, 3), 'w': 18, 'h': round(wing.height / PX, 3)}
    return out, place


# Hammer+ trails: particles Hammer Client leaves behind a walking player (no model – just a list for the mod and a
# small picture for the launcher's tile). particles: what the game spawns – type (end_rod, flame, small_flame, heart,
# snowflake, dust), every = once in how many ticks of walking, count = how many at a time, size = dust size (bigger also
# lasts longer), colors = dust colours (in turn). The game's own particles are small and short-lived, so a trail has to
# be generous to be seen at all: several big dust specks a tick along the whole step, and a sparkle on top now and then.
TRAILS = {
    'sparkle': {'name': 'Iskierki', 'nameEn': 'Sparkles', 'particles': [
        {'type': 'dust', 'every': 1, 'count': 4, 'size': 1.5, 'colors': [0xFFD54A, 0xFFF3B0, 0xFFB300]},
        {'type': 'end_rod', 'every': 2}]},
    'flame': {'name': 'Ogień', 'nameEn': 'Flames', 'particles': [
        {'type': 'flame', 'every': 1, 'count': 2}, {'type': 'small_flame', 'every': 1, 'count': 2},
        {'type': 'dust', 'every': 1, 'count': 2, 'size': 1.3, 'colors': [0xFF9A1F, 0xFFD24A, 0xF0501A]}]},
    'hearts': {'name': 'Serduszka', 'nameEn': 'Hearts', 'particles': [
        {'type': 'heart', 'every': 3}, {'type': 'dust', 'every': 1, 'count': 4, 'size': 1.4, 'colors': [0xFF5C8A, 0xFF9EC0, 0xFF2E6A]}]},
    'snow': {'name': 'Śnieżynki', 'nameEn': 'Snowflakes', 'particles': [
        {'type': 'snowflake', 'every': 1, 'count': 2}, {'type': 'dust', 'every': 1, 'count': 3, 'size': 1.4, 'colors': [0xFFFFFF, 0xCFEFFF, 0x9FDCFF]}]},
    'rainbow': {'name': 'Tęcza', 'nameEn': 'Rainbow', 'particles': [
        {'type': 'dust', 'every': 1, 'count': 6, 'size': 1.8, 'colors': [(lambda c: c[0] << 16 | c[1] << 8 | c[2])(rainbow(i)) for i in range(12)]}]},
}


TRAILS.update(gen_wardrobe.TRAILS)


def trail_picture(tid):
    """The trail on the launcher's tile and at the figure's feet: its own particles strewn on the ground and rising a little."""
    import random
    style = TRAILS[tid]
    rnd = random.Random(tid)
    w, h = 18, 7
    out = Image.new('RGBA', (w * PX, h * PX), (0, 0, 0, 0))
    glow = Image.new('RGBA', out.size, (0, 0, 0, 0))
    d, gd = ImageDraw.Draw(out), ImageDraw.Draw(glow)

    def colour_of(n):
        dust = next((p for p in style['particles'] if p['type'] == 'dust'), None)
        fixed = {'flame': [(255, 170, 40), (255, 230, 120), (240, 90, 20)], 'snow': [(255, 255, 255), (200, 236, 255)],
                 'hearts': [(255, 70, 110), (255, 150, 185)], 'sparkle': [(255, 214, 74), (255, 246, 190)]}.get(tid)
        if fixed:
            return fixed[n % len(fixed)]
        c = dust['colors'][n % len(dust['colors'])]
        return (c >> 16 & 255, c >> 8 & 255, c & 255)

    n = 0
    for i in range(26):
        t = i / 25
        x = 1 + t * (w - 2) * PX + rnd.uniform(-2, 2)
        y = h * PX - 3 - (1 - (2 * t - 1) ** 2) * 3 * PX * rnd.uniform(0.4, 1.0) - rnd.uniform(0, 4)
        c = rainbow(int(t * 11.99)) if tid == 'rainbow' else colour_of(n)  # the rainbow in order along the arc
        n += 1
        s = rnd.choice((2, 2, 3, 3, 4))
        gd.ellipse((x - s - 2, y - s - 2, x + s + 2, y + s + 2), fill=(*c, 120))
        if tid == 'hearts' and s >= 3:
            d.polygon([(x - s, y - 1), (x, y + s), (x + s, y - 1), (x + s / 2, y - s), (x, y - s / 2), (x - s / 2, y - s)], fill=(*c, 255))
        elif tid == 'snow' and s >= 3:
            d.line((x - s, y, x + s, y), fill=(*c, 255), width=1)
            d.line((x, y - s, x, y + s), fill=(*c, 255), width=1)
            d.line((x - s + 1, y - s + 1, x + s - 1, y + s - 1), fill=(*c, 230), width=1)
            d.line((x - s + 1, y + s - 1, x + s - 1, y - s + 1), fill=(*c, 230), width=1)
        elif tid == 'sparkle' and s >= 4:  # a four-pointed glint
            d.polygon([(x, y - s - 1), (x + 1, y - 1), (x + s + 1, y), (x + 1, y + 1), (x, y + s + 1), (x - 1, y + 1), (x - s - 1, y), (x - 1, y - 1)], fill=(255, 250, 220, 255))
        elif tid == 'flame':
            d.polygon([(x - s / 2, y + s / 2), (x + s / 2, y + s / 2), (x, y - s * 1.3)], fill=(*c, 255))
        elif tid == 'notes' and s >= 3:  # a note: a head and a stem with a flag
            d.ellipse((x - s / 2 - 1, y, x + s / 2 - 1, y + s - 1), fill=(*c, 255))
            d.line((x + s / 2 - 1, y + 1, x + s / 2 - 1, y - s - 2), fill=(*c, 255), width=1)
            d.line((x + s / 2 - 1, y - s - 2, x + s / 2 + 2, y - s), fill=(*c, 255), width=1)
        elif tid == 'electric' and s >= 3:  # a little bolt
            d.line([(x + 1, y - s - 1), (x - 1, y), (x + 1, y), (x - 1, y + s + 1)], fill=(255, 255, 255, 255), width=1)
        elif tid == 'cherry':  # a petal
            d.ellipse((x - s / 2, y - s / 3, x + s / 2, y + s / 3), fill=(*c, 255))
        elif tid in ('magic', 'stardust') and s >= 3:  # a four-pointed star
            d.polygon([(x, y - s - 1), (x + 1, y - 1), (x + s + 1, y), (x + 1, y + 1), (x, y + s + 1), (x - 1, y + 1), (x - s - 1, y), (x - 1, y - 1)], fill=(*lerp(c, (255, 255, 255), 0.5), 255))
        else:
            d.rectangle((x - s / 2, y - s / 2, x + s / 2, y + s / 2), fill=(*c, 255))
    out = Image.alpha_composite(glow.filter(ImageFilter.GaussianBlur(2)), out)
    return out, {'x': -1, 'y': 33 - h, 'w': w, 'h': h}


def painted_like_a_season(key, item, name, tex_dir, ui_dir, mod_items, ui_items):
    """One thing gen_season.py paints: a texture for every step of its moving light (<name>.png, <name>_f1.png …), its boxes, its pictures."""
    import season_pictures
    entry, texs = SEASON.made(key)
    texs = [np.array(t) for t in texs]
    for t in texs:
        settle.windows(entry, t)
    for f, tex in enumerate(texs):
        season_pictures.save_png(Image.fromarray(tex, 'RGBA'), os.path.join(tex_dir, name + (f'_f{f}' if f else '') + '.png'))
    entry = copy.deepcopy(entry)
    settle.hips(entry)
    mod_items.append(settle.settle(entry, texs[0]))
    if entry['slot'] == 'prop':
        return
    ui = {'id': entry['id'], 'slot': entry['slot'], **({'file': name, 'season': entry['season']} if entry.get('season') else {}), 'name': item['name'], 'nameEn': item['nameEn']}
    for view in ('front', 'back'):
        pic, place = season_pictures.flat(entry, texs[0], view)
        if pic is not None:
            season_pictures.save_png(pic, os.path.join(ui_dir, f'{name}-{view}.png'))
            ui[view] = place
    ui_items.append(ui)


_dirs = None


def _big(iid):
    mod, ui = [], []
    painted_like_a_season(iid, SEASON.BIG[iid], iid, *_dirs, mod, ui)
    return iid, mod[0], ui[0] if ui else None


def moving_capes():
    """The moving capes as the game reads them: frames, speed, and what an older client shows instead."""
    import gen_capes2
    import gen_capes3  # made anew on 30 December, and twelve new ones
    import gen_season_capes
    entry = lambda cid, own, fallback, **more: {'id': cid, 'frames': own.FRAMES, 'fps': own.FPS, 'fallback': fallback, **more}  # noqa: E731
    first = sys.modules[__name__]
    anew = lambda cid, own: gen_capes3 if cid in gen_capes3.MOVING else own  # noqa: E731
    capes = [entry(cid, anew(cid, first), fallback) for cid, (_, _, fallback) in ANIMATED.items()]
    capes += [entry(cid, anew(cid, gen_capes2), c[4]) for cid, c in gen_capes2.MOVING.items()]
    capes += [entry(cid, gen_capes3, c[4]) for cid, c in gen_capes3.MOVING.items() if cid not in ANIMATED and cid not in gen_capes2.MOVING]
    return capes + [entry(cid, gen_season_capes, c[4], season=c[5]) for cid, c in gen_season_capes.CAPES.items()]


def _cape3(cid):
    import gen_capes3
    strip, to = gen_capes3.strip(cid), os.path.join(MOD, 'textures', 'capes', cid + '.png')
    if cid in gen_capes3.STILL:
        strip.save(to, optimize=True)
    else:
        gen_capes3.save_palette(strip, to)
    return cid


def launcher_capes():
    """The launcher's pictures of every cape: the mod's, with only the side others see left in (a third of the size)."""
    if MOD_ONLY:
        return
    import gen_capes
    for cid in [c['id'] for c in json.load(open(os.path.join(MOD, 'capes.json'), encoding='utf-8'))]:
        im = Image.open(os.path.join(MOD, 'textures', 'capes', cid + '.png'))
        u = im.width // 64
        a = np.array(im)
        y = np.arange(im.height)[:, None] % (32 * u)
        x = np.arange(im.width)[None]
        off = (x < u) | (x >= 11 * u) | (y < u) | (y >= 17 * u)
        to = os.path.join(gen_capes.LAUNCHER, cid + '.png')
        if im.mode == 'P':
            clear = im.info['transparency']
            a[off] = clear if isinstance(clear, int) else clear.index(0)
            out = Image.fromarray(a, 'P')
            out.putpalette(im.getpalette())
            out.save(to, optimize=True, transparency=clear)
        else:
            a[off] = 0
            Image.fromarray(a, im.mode).save(to, optimize=True)


def capes_only(only=None):
    """--capes [id,id…]: only the capes of gen_capes3.py, painted by a few processes at once, and the lists of all capes."""
    from multiprocessing import Pool
    import gen_capes
    import gen_capes3
    with Pool(int(os.environ.get('PAINTERS', 3)), maxtasksperchild=1) as pool:
        for cid in pool.imap_unordered(_cape3, only or list(gen_capes3.CAPES), chunksize=1):
            print(cid, end=' ', flush=True)
    path = os.path.join(MOD, 'cosmetics.json')
    data = json.load(open(path, encoding='utf-8'))
    data['capes'] = moving_capes()
    with open(path, 'w', encoding='utf-8') as f:
        dump_models(data, f)
    gen_capes.write_lists()
    launcher_capes()
    print('→ mod and launcher')


def dump_models(data, f):
    """cosmetics.json: a line for every thing – with thousands of boxes a number a line made it six megabytes, which the game reads at its start."""
    line = lambda v: json.dumps(v, ensure_ascii=False, separators=(',', ':'))  # noqa: E731
    f.write('{"version":' + str(data['version']))
    for name in ('capes', 'items', 'trails'):
        f.write(f',\n"{name}":[\n' + ',\n'.join(line(v) for v in data[name]) + '\n]')
    f.write('}\n')


def paint_bigs(tex_dir, ui_dir, only=None):
    """Everything gen_season.BIG holds (or some of it), painted by a few processes at once → {id: (the mod's entry, the launcher's)}."""
    from multiprocessing import Pool
    global _dirs
    _dirs = tex_dir, ui_dir
    with Pool(int(os.environ.get('PAINTERS', 3))) as pool:
        return {iid: (m, u) for iid, m, u in pool.imap_unordered(_big, only or list(SEASON.BIG), chunksize=1)}


def big_only(only=None):
    """--big [id,id…]: only the things of gen_big_*.py and gen_wings.py – painted anew and put into both lists where they belong; nothing else is touched."""
    SEASON.load(sys.modules[__name__])
    made = paint_bigs(os.path.join(MOD, 'textures', 'cosmetics'), os.path.join(LAUNCHER, 'cosmetics'), only)
    mod_file, ui_file = os.path.join(MOD, 'cosmetics.json'), os.path.join(LAUNCHER, 'cosmetics', 'cosmetics.json')
    mod, ui = json.load(open(mod_file, encoding='utf-8')), json.load(open(ui_file, encoding='utf-8'))
    for iid in only or SEASON.BIG:
        for items, entry in ((mod['items'], made[iid][0]), (ui, made[iid][1])):
            if entry is None:
                continue
            at = next((i for i, e in enumerate(items) if e['id'] == iid and not e.get('season')), None)
            if at is not None:
                items[at] = entry
                continue
            # a new one: after the last of its slot, before the next slot and the seasons' things
            here = [i for i, e in enumerate(items) if not e.get('season') and e['slot'] == entry['slot']]
            items.insert(here[-1] + 1, entry)
    with open(mod_file, 'w', encoding='utf-8') as f:
        dump_models(mod, f)
    with open(ui_file, 'w', encoding='utf-8') as f:
        json.dump(ui, f, ensure_ascii=False, indent=2)
        f.write('\n')
    print(len(only or SEASON.BIG), 'big things → mod and launcher')


def main():
    if '--capes' in sys.argv:
        at = sys.argv.index('--capes') + 1
        return capes_only(sys.argv[at].split(',') if at < len(sys.argv) and not sys.argv[at].startswith('-') else None)
    if '--big' in sys.argv:
        at = sys.argv.index('--big') + 1
        return big_only(sys.argv[at].split(',') if at < len(sys.argv) and not sys.argv[at].startswith('-') else None)
    # moving capes
    cape_dirs = [os.path.join(MOD, 'textures', 'capes')] + ([] if MOD_ONLY else [os.path.join(LAUNCHER, 'capes')])
    for out in cape_dirs:
        os.makedirs(out, exist_ok=True)
    import gen_capes3
    for cid in ANIMATED:
        if cid in gen_capes3.MOVING:
            continue
        strip = cape_strip(cid)
        for out in cape_dirs:
            save_small(strip, os.path.join(out, cid + '.png'))
    import gen_capes2  # the newer moving capes, smoother and with their own number of frames
    for cid in gen_capes2.MOVING:
        if cid in gen_capes3.MOVING:
            continue
        strip = gen_capes2.moving_strip(cid)
        for out in cape_dirs:
            gen_capes2.save_palette(strip, os.path.join(out, cid + '.png'))
    for cid in gen_capes3.MOVING:
        _cape3(cid)
    import gen_season_capes
    import season_pictures
    SEASON.load(sys.modules[__name__])
    import gen_big_props  # what the emotes of 30 December hold: a DJ's desk, a cup, a magician's hat …
    gen_big_props.install(SEASON)
    for cid in gen_season_capes.CAPES:
        strip = gen_season_capes.strip(cid)
        for out in cape_dirs:
            gen_capes2.save_palette(strip, os.path.join(out, cid + '.png'))

    # cosmetics: textures and boxes for the mod, flat pictures for the launcher
    tex_dir = os.path.join(MOD, 'textures', 'cosmetics')
    ui_dir = os.path.join(LAUNCHER, 'cosmetics')
    if MOD_ONLY:  # the launcher's pictures are made all the same, just not saved
        import tempfile
        ui_dir = tempfile.mkdtemp()
    os.makedirs(tex_dir, exist_ok=True)
    os.makedirs(ui_dir, exist_ok=True)
    mod_items, ui_items = [], []
    bigs = paint_bigs(tex_dir, ui_dir)
    for iid, item in {**dict(sorted({**ITEMS, **SEASON.BIG}.items(), key=lambda kv: (SLOT_ORDER.index(kv[1]['slot']), WINGS_ORDER.index(kv[0]) if kv[1]['slot'] == 'wings' else 0))), **PROPS}.items():
        if iid in SEASON.BIG:  # gen_wings.py, gen_big_*.py: made like the seasons' things
            mod_items.append(bigs[iid][0])
            if bigs[iid][1]:
                ui_items.append(bigs[iid][1])
            continue
        tex, areas, tw, th = paint_item(iid, item)
        parts = []
        for p in item['parts']:
            boxes = []
            for b in p['boxes']:
                # the mod reads uv in model pixels and multiplies it by the density, like the box sizes
                u, v = (c / item['density'] for c in areas[b['tex']]['uv'])
                u, v = (int(c) if float(c).is_integer() else c for c in (u, v))
                boxes.append({'origin': [round(c, 4) for c in b['origin']], 'size': b['size'], 'uv': [u, v], 'inflate': b['inflate'], 'mirror': b['mirror']})
            part = {'bone': p['bone'], 'pivot': p['pivot'], 'rot': p.get('rot', [0, 0, 0]), 'scale': p.get('scale', 1), 'anim': p.get('anim', ''), 'boxes': boxes}
            if p.get('parent', -1) >= 0:
                assert p['parent'] < len(parts), f'{iid}: a part hangs on an earlier part'
                part['parent'] = p['parent']
            # where in its animation's cycle, how fast / how far, glowing by itself; see-through like glass; only on
            # wide / slim arms; not drawn while armour is worn there
            for key in ('phase', 'rate', 'glow', 'clear', 'arms', 'hide'):
                if key in p:
                    part[key] = p[key]
            parts.append(part)
        entry = {'id': iid, 'slot': item['slot'], 'texture': [tw, th], 'density': item['density'], 'glow': item.get('glow', False), 'parts': parts}
        if 'wing' in item:
            entry['wing'] = item['wing']
        if item.get('gait'):
            entry['gait'] = item['gait']
        if item['slot'] == 'pet':
            entry['move'] = item['move']
            if item['move'] == 'fly':
                entry['hover'] = item['hover']
        px = np.array(tex)
        if settle.windows(entry, px):
            tex = Image.fromarray(px, 'RGBA')
        tex.save(os.path.join(tex_dir, iid + '.png'), optimize=True)
        settle.hips(entry)
        mod_items.append(settle.settle(entry, px))
        if item['slot'] == 'prop':
            continue  # an emote's prop: only the game needs it
        entry = {'id': iid, 'slot': item['slot'], 'name': item['name'], 'nameEn': item['nameEn']}
        if item['slot'] == 'hat':
            for view in ('front', 'back'):
                pic, place = project_hat(item, tex, areas, view)
                pic.save(os.path.join(ui_dir, f'{iid}-{view}.png'), optimize=True)
                entry[view] = place
        elif item['slot'] == 'pet':
            for view in ('front', 'back'):
                pic, place = project_pet(item, tex, areas, view)
                pic.save(os.path.join(ui_dir, f'{iid}-{view}.png'), optimize=True)
                entry[view] = place
        elif item['slot'] == 'aura':
            pic, place = gen_wardrobe.aura_picture(iid, item, tex, areas)
            for view in ('front', 'back'):
                pic.save(os.path.join(ui_dir, f'{iid}-{view}.png'), optimize=True)
                # the round on the ground lies behind the legs; a shield stands in front of the whole figure
                entry[view] = {**place, **({} if iid == 'bubble' else {'under': True})}
        elif item['slot'] in ('shirt', 'pants', 'shoes', 'hands', 'neck', 'face', 'back'):
            for view in ('front', 'back'):
                pic, place = gen_wardrobe.project_worn(item, tex, areas, view)
                if pic is None:
                    continue  # nothing of it shows from this side (glasses from behind)
                pic.save(os.path.join(ui_dir, f'{iid}-{view}.png'), optimize=True)
                # clothes lie on the skin (under a cape); what hangs on the back is behind the figure seen from the front
                entry[view] = {**place, **({'skin': True} if item['slot'] in ('shirt', 'pants', 'shoes') else {}), **({'under': True} if item['slot'] == 'back' and view == 'front' else {})}
        elif item['slot'] == 'halo':
            pic, place = halo_picture(iid)
            pic.save(os.path.join(ui_dir, f'{iid}-front.png'), optimize=True)
            pic.save(os.path.join(ui_dir, f'{iid}-back.png'), optimize=True)
            entry['front'] = place
            entry['back'] = place
        else:
            pic, place = wings_picture(iid, tex, areas, item, under=False)
            pic.save(os.path.join(ui_dir, f'{iid}-back.png'), optimize=True)
            entry['back'] = place
            pic, place = wings_picture(iid, tex, areas, item, under=True)
            pic.save(os.path.join(ui_dir, f'{iid}-front.png'), optimize=True)
            entry['front'] = {**place, 'under': True}
        ui_items.append(entry)
    # trails: the mod gets the particles, the launcher a picture (behind the legs from the front, in front of them from behind)
    mod_trails = []
    for tid, trail in TRAILS.items():
        mod_trails.append({'id': tid, 'particles': trail['particles']})
        pic, place = trail_picture(tid)
        pic.save(os.path.join(ui_dir, f'{tid}-front.png'), optimize=True)
        pic.save(os.path.join(ui_dir, f'{tid}-back.png'), optimize=True)
        ui_items.append({'id': tid, 'slot': 'trail', 'name': trail['name'], 'nameEn': trail['nameEn'], 'front': {**place, 'under': True}, 'back': place})
    # what the seasons give: marked, after everything that is sold; the files by <slot>_<id>, one texture for every step of a moving light
    for key in [*SEASON.ITEMS, *SEASON.PROPS]:
        painted_like_a_season(key, SEASON.ITEMS.get(key) or SEASON.PROPS[key], key, tex_dir, ui_dir, mod_items, ui_items)
    for tid, trail in SEASON.TRAILS.items():
        mod_trails.append({'id': tid, 'season': trail['season'], 'particles': trail['particles']})
        pic, place = season_pictures.flat_trail(tid)
        for view in ('front', 'back'):
            season_pictures.save_png(pic, os.path.join(ui_dir, f'trail_{tid}-{view}.png'))
        ui_items.append({'id': tid, 'slot': 'trail', 'file': f'trail_{tid}', 'season': trail['season'], 'name': trail['name'], 'nameEn': trail['nameEn'], 'front': {**place, 'under': True}, 'back': place})
    capes = moving_capes()
    with open(os.path.join(MOD, 'cosmetics.json'), 'w', encoding='utf-8') as f:
        dump_models({'version': 1, 'capes': capes, 'items': mod_items, 'trails': mod_trails}, f)
    with open(os.path.join(ui_dir, 'cosmetics.json'), 'w', encoding='utf-8') as f:
        json.dump(ui_items, f, ensure_ascii=False, indent=2)
        f.write('\n')
    if MOD_ONLY:
        import shutil
        shutil.rmtree(ui_dir)
    print(f'{len(ANIMATED) + len(gen_capes2.MOVING)} moving capes, {len({**ITEMS, **SEASON.BIG})} cosmetics, {len(PROPS)} emote props, {len(TRAILS)} trails, {len(SEASON.ITEMS) + len(SEASON.TRAILS) + len(gen_season_capes.CAPES)} things of the seasons → mod' + ('' if MOD_ONLY else ' and launcher'))

    # the cape lists (still and moving) for the mod and the launcher
    sys.dont_write_bytecode = True  # the two generators import each other – no __pycache__ in the repository
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import gen_capes  # noqa: E402 – the same folder
    gen_capes.write_lists()
    launcher_capes()


if __name__ == '__main__':
    main()
