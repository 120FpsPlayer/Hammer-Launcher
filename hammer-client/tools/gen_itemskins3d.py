"""The item skins that are real 3D things in the hand: the shield and the trident (used by gen_itemskins.py).

A sword is a flat picture the game gives a thickness; a shield and a trident are models of the game's own. Their skins
are models too – boxes ("elements") in the very place the game draws its own shield / trident, so the hand, the blocking
pose and the throwing pose fit – with a texture painted here, two texels per model pixel.

    shield(theme)   → a Skin: the plate and handle of the game's shield (12×22×1 and 2×6×6), the front painted per
                      theme, its rim and emblem standing out a little
    trident(theme)  → a Skin: the shaft (25 long), a head with three points, the same size as the game's
    picture(skin)   → the launcher's tile: the model itself drawn from the front, a little turned

Coordinates of the boxes are the game's (1/16 block; the shield's front looks towards +z, the trident's points towards
+y). Parts that shine (cracks, neon, stars) are drawn a second time just above with "light_emission" – Minecraft 1.21.2+
shows those bright in the dark, older versions simply ignore the word.
"""
import math

import numpy as np
from PIL import Image

D = 2           # texels per model pixel
SHEET = 64      # a texture is SHEET × SHEET per frame


def rgb(text):
    t = text.lstrip('#')
    return tuple(int(t[i:i + 2], 16) for i in range(0, 6, 2))


def mix(a, b, t):
    return tuple(int(round(a[i] + (b[i] - a[i]) * t)) for i in range(3))


def noise(seed):
    """A repeatable stream of numbers 0..1."""
    return np.random.RandomState(seed)


class Art:
    """A small picture painted by masks: numpy arrays of the pixel centres and an RGBA image."""

    def __init__(self, w, h):
        self.w, self.h = w, h
        ys, xs = np.mgrid[0:h, 0:w]
        self.x, self.y = xs + 0.5, ys + 0.5
        self.a = np.zeros((h, w, 4), np.uint8)

    def copy(self):
        c = Art(self.w, self.h)
        c.a = self.a.copy()
        return c

    def put(self, mask, color):
        self.a[mask] = tuple(color) + (255,)

    def dot(self, x, y, color):
        if 0 <= x < self.w and 0 <= y < self.h:
            self.a[int(y), int(x)] = tuple(color) + (255,)

    def rect(self, x0, y0, x1, y1, color):
        self.a[max(0, y0):y1, max(0, x0):x1] = tuple(color) + (255,)

    def ramp(self, mask, value, colors):
        """Every pixel of the mask gets the colour its value (0..1) falls on – flat steps, as pixel art has them."""
        idx = np.clip((value * len(colors)).astype(int), 0, len(colors) - 1)
        for i, c in enumerate(colors):
            self.put(mask & (idx == i), c)

    def shade(self, mask, t):
        """Darkens (t < 0) or lightens (t > 0) what is there."""
        part = self.a[mask][:, :3].astype(float)
        self.a[mask, :3] = np.clip(part * (1 + t) if t < 0 else part + (255 - part) * t, 0, 255)

    def rows(self, rows, x0, y0, legend):
        for y, row in enumerate(rows):
            for x, ch in enumerate(row):
                if ch != '.':
                    self.dot(x0 + x, y0 + y, legend[ch])

    def line(self, x0, y0, x1, y1, color):
        n = int(max(abs(x1 - x0), abs(y1 - y0)) * 2) + 1
        for i in range(n + 1):
            self.dot(math.floor(x0 + (x1 - x0) * i / n), math.floor(y0 + (y1 - y0) * i / n), color)


class Skin:
    """One 3D skin: its boxes and what is painted on them. textures: { name: [frames] } – 'main' and 'glow'."""

    def __init__(self, frames):
        self.frames = frames
        self.sheets = {'main': [Art(SHEET, SHEET) for _ in range(frames)], 'glow': [Art(SHEET, SHEET) for _ in range(frames)]}
        self.boxes = []
        self.display = {}

    def paste(self, sheet, arts, x, y):
        """Puts a picture (or one per frame) on the texture; returns its place."""
        arts = arts if isinstance(arts, list) else [arts] * self.frames
        for f, art in enumerate(arts):
            self.sheets[sheet][f].a[y:y + art.h, x:x + art.w] = art.a
        return x, y, arts[0].w, arts[0].h

    def box(self, a, b, faces, glow=False, rotation=None):
        """faces: { side: (x0, y0, x1, y1) in texels, or (sheet, x0, y0, x1, y1) }."""
        self.boxes.append({'from': a, 'to': b, 'faces': faces, 'glow': glow, 'rotation': rotation})

    def glows(self):
        return any(s.a[..., 3].any() for s in self.sheets['glow'])


# ------------------------------------------------------------------------------------------------ the shield

FW, FH = 24, 44  # the front, in texels


def rim(art, colors, corner=5, rivet=None):
    """The metal edge: two texels, lit from the upper left, with a plate in every corner. colors: dark, mid, light, white."""
    dark, mid, light, white = colors
    x, y, w, h = art.x, art.y, art.w, art.h
    edge = np.minimum(np.minimum(x, w - x), np.minimum(y, h - y))
    art.put(edge < 2, mid)
    art.put((edge < 1) & ((x > w - 1) | (y > h - 1)), dark)
    art.put((edge < 1) & ((x < 1) | (y < 1)), light)
    art.put((edge >= 1) & (edge < 2) & ((x < 2) | (y < 2)), mid)
    art.put((edge >= 1) & (edge < 2) & ((x > w - 2) | (y > h - 2)), mix(mid, dark, 0.45))
    for sx in (0, 1):
        for sy in (0, 1):
            cx = x if sx == 0 else w - x
            cy = y if sy == 0 else h - y
            plate = (cx + cy < corner + 2.1) & (cx < corner + 1) & (cy < corner + 1)
            art.put(plate, mid)
            art.put(plate & (cx + cy > corner + 1), mix(mid, dark, 0.5) if sy else light)
            art.put(plate & (cx < 1), dark if sx else light)
            art.put(plate & (cy < 1), dark if sy else light)
            px, py = (2 if sx == 0 else w - 3), (2 if sy == 0 else h - 3)
            art.dot(px, py, rivet or white)
            art.dot(px + 1, py + 1, dark)
    # the middle of each long side: a clasp
    for sx in (0, 1):
        x0 = 0 if sx == 0 else w - 3
        art.rect(x0, h // 2 - 3, x0 + 3, h // 2 + 3, mid)
        art.rect(x0, h // 2 - 3, x0 + 3, h // 2 - 2, light)
        art.rect(x0, h // 2 + 2, x0 + 3, h // 2 + 3, dark)
        art.dot(1 if sx == 0 else w - 2, h // 2 - 1, rivet or white)
        art.dot(1 if sx == 0 else w - 2, h // 2, mix(mid, dark, 0.5))


def inner_shadow(art, amount=-0.4):
    """The field lies lower than the rim: a dark line along the rim's upper and left side."""
    x, y, w, h = art.x, art.y, art.w, art.h
    field = (x > 2) & (x < w - 2) & (y > 2) & (y < h - 2)
    art.shade(field & ((x < 3) | (y < 3)), amount)
    art.shade(field & ((x > w - 3) | (y > h - 3)), amount / 2)


def back(theme, frames=1):
    """The side towards the player: boards with two straps, the rim around."""
    c = {k: rgb(v) for k, v in theme['legend'].items()}
    art = Art(FW, FH)
    r = noise(7)
    boards = [c['y'], mix(c['y'], c['z'], 0.55), mix(c['y'], c['x'], 0.45), mix(c['y'], c['z'], 0.3)]
    for i in range(5):
        x0 = 2 + i * 4
        art.rect(x0, 0, x0 + 4, FH, boards[i % len(boards)])
        art.rect(x0 + 3, 0, x0 + 4, FH, c['x'])
        for _ in range(7):
            y0, n = r.randint(2, FH - 8), r.randint(2, 7)
            art.rect(x0 + r.randint(0, 3), y0, x0 + 3, y0 + n, mix(boards[i % len(boards)], c['x'], 0.35))
    for y0 in (9, 31):
        art.rect(2, y0, FW - 2, y0 + 4, c['d'])
        art.rect(2, y0, FW - 2, y0 + 1, c['m'])
        art.rect(2, y0 + 3, FW - 2, y0 + 4, c['O'])
        for x0 in (4, FW - 6):
            art.dot(x0, y0 + 1, c['h'])
            art.dot(x0 + 1, y0 + 2, c['O'])
    e = np.minimum(np.minimum(art.x, FW - art.x), np.minimum(art.y, FH - art.y))
    art.put(e < 2, c['B'])
    art.put(e < 1, c['A'])
    inner_shadow(art, -0.35)
    return art


def grip(theme):
    """The handle's sides: 12 texels deep (or wide), 12 high – wrapped leather."""
    c = {k: rgb(v) for k, v in theme['legend'].items()}
    art = Art(12, 12)
    art.a[...] = c['y'] + (255,)
    for i in range(12):
        art.put(((art.x + art.y).astype(int) % 4) == 0, c['x'])
        art.put(((art.x + art.y).astype(int) % 4) == 2, c['z'])
    art.rect(0, 0, 12, 1, c['B'])
    art.rect(0, 11, 12, 12, c['A'])
    return art


def shield(theme):
    painter = SHIELDS[theme['id']]
    c = {k: rgb(v) for k, v in theme['legend'].items()}
    fronts, glows, raised = painter(theme, c)
    s = Skin(len(fronts))
    fx, fy, _, _ = s.paste('main', fronts, 0, 0)
    bx, by, _, _ = s.paste('main', back(theme), FW, 0)
    gx, gy, _, _ = s.paste('main', grip(theme), FW * 2, 0)
    s.paste('glow', glows, 0, 0)

    def front(x0, y0, x1, y1, z, glow=False):
        """A piece of the front (in texels) at a depth: where its box stands and what is painted on it."""
        a = [x0 / D - 6, 11 - y1 / D, 2 if not glow else z]
        b = [x1 / D - 6, 11 - y0 / D, z]
        return a, b, (('glow' if glow else 'main'), fx + x0, fy + y0, fx + x1, fy + y1)

    edge = {'west': (fx, fy, fx + 1, fy + FH), 'east': (fx + FW - 1, fy, fx + FW, fy + FH),
            'up': (fx, fy, fx + FW, fy + 1), 'down': (fx, fy + FH - 1, fx + FW, fy + FH)}
    s.box([-6, -11, 1], [6, 11, 2], dict(edge, south=(fx, fy, fx + FW, fy + FH), north=(bx, by, bx + FW, by + FH)))
    # the rim stands out over the field
    rims = [(0, 0, FW, 2, 2.3), (0, FH - 2, FW, FH, 2.3), (0, 2, 2, FH - 2, 2.3), (FW - 2, 2, FW, FH - 2, 2.3)]
    glow_pieces = [(2, 2, FW - 2, FH - 2, 2.0)] + rims
    for x0, y0, x1, y1, z in rims + raised:
        a, b, uv = front(x0, y0, x1, y1, z)
        s.box(a, b, {'south': uv, 'west': (fx + x0, fy + y0, fx + x0 + 1, fy + y1), 'east': (fx + x1 - 1, fy + y0, fx + x1, fy + y1),
                     'up': (fx + x0, fy + y0, fx + x1, fy + y0 + 1), 'down': (fx + x0, fy + y1 - 1, fx + x1, fy + y1)})
    for x0, y0, x1, y1, z in glow_pieces + raised:
        if any(g.a[y0:y1, x0:x1, 3].any() for g in glows):
            a, b, uv = front(x0, y0, x1, y1, z + 0.02, glow=True)
            s.box(a, b, {'south': uv}, glow=True)
    side = (gx, gy, gx + 12, gy + 12)
    s.box([-1, -3, -5], [1, 3, 1], {'west': side, 'east': side, 'north': (gx, gy, gx + 4, gy + 12), 'up': (gx, gy, gx + 4, gy + 12), 'down': (gx, gy, gx + 4, gy + 12)})
    return s


def cells(art, seed, n, stretch=1.0):
    """Voronoi cells: the number of each pixel's cell, how deep in it the pixel lies, and every cell's own number 0..1."""
    r = noise(seed)
    px, py = r.uniform(0, art.w, n), r.uniform(0, art.h, n)
    d = (art.x[..., None] - px) ** 2 + ((art.y[..., None] - py) / stretch) ** 2
    mine = d.argmin(-1)
    apart = np.hypot(px[mine][..., None] - px, (py[mine][..., None] - py) / stretch)
    edge = (d - d.min(-1)[..., None]) / np.maximum(2 * apart, 0.01)
    edge[apart < 0.01] = 99
    return mine, edge.min(-1), r.uniform(0, 1, n)


def shield_hammer(theme, c):
    art = Art(FW, FH)
    # three steel plates, brushed
    r = noise(3)
    streak = np.repeat(r.uniform(-0.09, 0.09, (FH, 1)), FW, 1) + r.uniform(-0.03, 0.03, (FH, FW))
    tone = 0.62 - (art.x / FW) * 0.28 - ((art.y % 14.7) / 14.7) * 0.24 + streak
    steel = [mix(c['O'], c['d'], 0.7), c['d'], mix(c['d'], c['m'], 0.5), c['m'], mix(c['m'], c['l'], 0.45), c['l']]
    art.ramp(art.x > 0, tone, steel)
    for y0 in (14, 29):
        art.rect(0, y0, FW, y0 + 1, c['O'])
        art.rect(0, y0 + 1, FW, y0 + 2, c['l'])
    gold = (c['A'], c['B'], c['C'], rgb('#fff0b0'))
    # gold bands down the plates, above and below the medallion
    for y0, y1 in ((2, 13), (32, 42)):
        art.rect(10, y0, 14, y1, gold[1])
        art.rect(10, y0, 11, y1, gold[2])
        art.rect(13, y0, 14, y1, gold[0])
    for x0, y0 in ((5, 5), (18, 5), (5, 38), (18, 38), (5, 32), (18, 11)):
        art.dot(x0, y0, gold[2])
        art.dot(x0 + 1, y0 + 1, c['O'])
        art.dot(x0 + 1, y0, gold[1])
        art.dot(x0, y0 + 1, gold[0])
    glow = Art(FW, FH)
    # cracks of the forge's fire in the outer plates
    for path in ([(5, 13), (5, 12), (6, 11), (6, 10), (7, 9), (7, 8), (8, 7), (8, 6)], [(4, 12), (3, 11), (3, 10)], [(18, 30), (18, 31), (17, 32), (17, 33), (16, 34), (16, 35), (15, 36), (15, 37)], [(19, 32), (20, 33), (20, 34)]):
        for i, (x0, y0) in enumerate(path):
            col = (c['3'], c['3'], c['2'], c['2'], c['2'], c['1'], c['1'], mix(c['1'], c['O'], 0.35))[i]
            art.dot(x0, y0, col)
            glow.dot(x0, y0, col)
    # the medallion: a gold ring, the forge's glow, the hammer
    dist = np.hypot(art.x - 12, art.y - 22)
    ang = np.arctan2(art.y - 22, art.x - 12)
    art.put(dist < 10.2, c['O'])
    ring = (dist < 9.6)
    lit = np.cos(ang + 2.2)
    art.put(ring, gold[1])
    art.put(ring & (lit > 0.35), gold[2])
    art.put(ring & (lit > 0.86), gold[3])
    art.put(ring & (lit < -0.45), gold[0])
    hot = [c['3'], c['3'], mix(c['3'], c['2'], 0.6), c['2'], c['2'], mix(c['2'], c['1'], 0.6), c['1'], mix(c['1'], c['x'], 0.5)]
    inside = dist < 7.7
    art.ramp(inside, np.clip(dist / 7.7, 0, 0.999), hot)
    glow.ramp(inside, np.clip(dist / 7.7, 0, 0.999), hot)
    hammer = ['.oooooooooo.', 'oCwhhllllmBo', 'oCwhhllllmBo', 'oBhhlllmmdAo', 'oBhllmmmmdAo', 'oAlmmmmdddAo', '.ooooCBoooo.',
              '....ozyo....', '....ozyo....', '....oCBo....', '....ozyo....', '....ozyo....', '....oCBo....', '.....oo.....']
    art.rows(hammer, 6, 15, c)
    for y, row in enumerate(hammer):
        for x, ch in enumerate(row):
            if ch != '.':
                glow.a[15 + y, 6 + x] = 0
    rim(art, gold)
    inner_shadow(art)
    return [art], [glow], [(5, 13, 19, 31, 2.45), (3, 15, 21, 29, 2.45), (6, 15, 18, 21, 2.9)]


def flame(art, t, phase, cx, base, top, half):
    """How deep a pixel lies in one tongue of fire (0 at its edge, 1 in its heart); t 0..1 runs in a circle."""
    v = (base - art.y) / (base - top)
    turn = 2 * math.pi
    sway = (np.sin(turn * (v * 0.9 - t) + phase) * 1.6 + np.sin(turn * (v * 1.7 - 2 * t) + phase * 2.1) * 0.7) * np.clip(v, 0, 1) ** 1.2
    width = half * np.where(v < 0.28, 0.72 + v, 1.0) * np.clip(1.02 - np.clip(v - 0.12, 0, 1) ** 1.15 * 1.12, 0, 1)
    return np.where((v > -0.02) & (v < 1), 1 - np.abs(art.x - cx - sway) / np.maximum(width, 0.01), -1)


def shield_fire(theme, c):
    fronts, glows = [], []
    n = 8
    iron = (c['A'], c['B'], c['C'], c['2'])
    for f in range(n):
        t = f / n
        art, glow = Art(FW, FH), Art(FW, FH)
        ids, deep, own = cells(art, 21, 17, 1.25)
        rock = [c['A'], mix(c['A'], c['B'], 0.5), c['B'], mix(c['B'], c['C'], 0.5), c['C']]
        art.ramp(art.x > 0, own[ids] * 0.55 + 0.12 + np.clip(deep / 9, 0, 0.3), rock)
        crack = deep < 0.62
        pulse = 0.5 + 0.5 * np.sin(2 * math.pi * (t + art.y / FH * 1.5 + own[ids]))
        lava = [c['m'], c['l'], c['h']]
        art.ramp(crack, pulse, lava)
        glow.ramp(crack, pulse, lava)
        art.put((deep >= 0.62) & (deep < 1.25), c['o'])
        # the fire: a tall tongue between two smaller ones
        deepest = np.max([flame(art, t, 0.3, 12, 37, 6, 6.6), flame(art, t, 2.2, 7.6, 37.5, 18, 3.6), flame(art, t, 4.1, 16.4, 37.5, 15, 3.8)], axis=0)
        low = (art.y > 33) & (np.hypot((art.x - 12) / 8.2, (art.y - 34.5) / 4.6) < 1)
        deepest = np.where(low, np.maximum(deepest, 0.5 - np.abs(art.x - 12) / 24), deepest)
        near = np.zeros_like(low)
        body = deepest > 0
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            near |= np.roll(np.roll(body, dx, 1), dy, 0)
        art.put(near & ~body, c['o'])
        heart = np.clip(deepest * (0.75 + 0.35 * (art.y / FH)), 0, 0.999)
        tongues = [c['m'], mix(c['m'], c['l'], 0.6), c['l'], mix(c['l'], c['h'], 0.6), c['h'], c['w'], rgb('#fffbe0')]
        art.ramp(body, heart, tongues)
        glow.ramp(body, heart, tongues)
        # embers flying up
        for i, (ex, speed, start) in enumerate(((5, 1, 0.1), (19, 1, 0.55), (4, 1, 0.75), (20, 1, 0.25), (16, 1, 0.9))):
            p = (start + t * speed) % 1
            ey = 34 - p * 30
            col = c['w'] if p < 0.35 else c['h'] if p < 0.7 else c['l']
            art.dot(ex + round(math.sin(p * 7 + i)), ey, col)
            glow.dot(ex + round(math.sin(p * 7 + i)), ey, col)
        rim(art, iron, rivet=c['h'])
        inner_shadow(art)
        # the shining part keeps one outline in every frame: everything the fire ever touches, painted in every frame
        fronts.append(art)
        glows.append(glow)
    touched = np.max([g.a[..., 3] for g in glows], axis=0) > 0
    x, y = fronts[0].x, fronts[0].y
    touched &= (x > 2) & (x < FW - 2) & (y > 2) & (y < FH - 2)
    for art, glow in zip(fronts, glows):
        glow.a[...] = 0
        # only while it burns there: a texel is either in the glow in every frame or in none, so dark ones are the rock itself
        glow.a[touched] = art.a[touched]
    return fronts, glows, []


def shield_ice(theme, c):
    art, glow = Art(FW, FH), Art(FW, FH)
    ids, deep, own = cells(art, 5, 22, 1.5)
    ice = [c['d'], mix(c['d'], c['m'], 0.5), c['m'], mix(c['m'], c['l'], 0.45), c['l'], mix(c['l'], c['h'], 0.5)]
    slope = ((art.x * 0.9 - art.y * 0.55) % 9) / 9
    art.ramp(art.x > 0, own[ids] * 0.72 + 0.12 + (0.5 - art.y / FH) * 0.18 + np.where(slope < 0.16, 0.16, 0), ice)
    art.put(deep < 0.55, c['h'])
    art.put((deep >= 0.55) & (deep < 1.2), mix(c['l'], c['m'], 0.4))
    # a dark ring of deep ice behind the snowflake
    dist = np.hypot(art.x - 12, art.y - 22)
    ang = np.arctan2(art.y - 22, art.x - 12)
    lit = np.cos(ang + 2.2)
    art.put(dist < 10.2, c['O'])
    ring = dist < 9.6
    art.put(ring, c['B'])
    art.put(ring & (lit > 0.3), c['C'])
    art.put(ring & (lit > 0.85), c['w'])
    art.put(ring & (lit < -0.4), c['A'])
    deep_ice = [c['m'], mix(c['m'], c['d'], 0.5), c['d'], mix(c['d'], c['o'], 0.5), c['o'], c['O']]
    art.ramp(dist < 7.9, np.clip(dist / 7.9, 0, 0.999), deep_ice)
    # the snowflake: six arms with two pairs of twigs, drawn mirrored so it is even
    flake = ['.......hw.......', '.....h.hw.h.....', '......hhwh......', '.h.....hw.....h.', '..h....hw....h..', '.hhh...hw...hhh.', '...hh..hw..hh...', '....hhhwwhhh....',
             '....hhhwwhhh....', '...hh..wh..hh...', '.hhh...wh...hhh.', '..h....wh....h..', '.h.....wh.....h.', '......hwhh......', '.....h.wh.h.....', '.......wh.......']
    art.rows(flake, 4, 14, {'h': c['l'], 'w': c['w']})
    glow.rows(flake, 4, 14, {'h': c['l'], 'w': c['w']})
    # snow lying on the upper rim, icicles hanging from it
    r = noise(12)
    hang = [3, 6, 4, 2, 5, 8, 5, 3, 2, 4, 3, 6, 9, 5, 3, 2, 5, 7, 4, 3]
    for i, n in enumerate(hang):
        for k in range(n):
            col = c['w'] if k < n * 0.45 else c['h'] if k < n * 0.8 else c['l']
            art.dot(2 + i, 2 + k, col)
        art.dot(2 + i, 2 + n, c['d'])
    for x0, y0 in ((6, 36), (17, 34), (8, 39), (15, 40), (4, 33), (19, 38)):
        art.dot(x0, y0, c['w'])
        glow.dot(x0, y0, c['w'])
    rim(art, (c['A'], c['B'], c['C'], c['w']), rivet=c['m'])
    return [art], [glow], [(5, 13, 19, 31, 2.45), (3, 15, 21, 29, 2.45)]


def shield_neon(theme, c):
    art, glow = Art(FW, FH), Art(FW, FH)
    fade = np.clip(art.y / FH, 0, 1)
    art.ramp(art.x > 0, fade * 0.55 + 0.1 + ((art.x.astype(int) + art.y.astype(int)) % 2) * 0.03, [c['m'], mix(c['m'], c['d'], 0.5), c['d'], mix(c['d'], c['O'], 0.4), c['o'], c['O']])
    art.put((art.x.astype(int) % 5 == 1) | (art.y.astype(int) % 5 == 1), mix(c['m'], c['l'], 0.35))

    def tube(points, colors):
        """A neon tube: its line on both pictures, a dim halo beside it."""
        dim, mid, hot = colors
        for (x0, y0), (x1, y1) in zip(points, points[1:]):
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                art.line(x0 + dx, y0 + dy, x1 + dx, y1 + dy, dim)
        for (x0, y0), (x1, y1) in zip(points, points[1:]):
            art.line(x0, y0, x1, y1, mid)
            glow.line(x0, y0, x1, y1, mid)
        for x0, y0 in points:
            art.dot(x0, y0, hot)
            glow.dot(x0, y0, hot)

    cyan, pink = (c['1'], c['2'], c['3']), (c['A'], c['B'], c['C'])
    # circuits up and down
    tube([(7, 4), (7, 8), (11, 12)], cyan)
    tube([(16, 4), (16, 8), (12, 12)], cyan)
    tube([(4, 12), (4, 15)], pink)
    tube([(19, 12), (19, 15)], pink)
    tube([(4, 29), (4, 33), (8, 37), (8, 40)], cyan)
    tube([(19, 29), (19, 33), (15, 37), (15, 40)], cyan)
    tube([(8, 32), (11, 35)], pink)
    tube([(15, 32), (12, 35)], pink)
    # the hexagon with the bolt
    hexagon = [(12, 13), (19, 17), (19, 26), (12, 30), (11, 30), (4, 26), (4, 17), (11, 13)]
    inside = np.ones_like(art.x, bool)
    inside &= (art.y > 13) & (art.y < 31) & (np.abs(art.x - 12) < 8) & (np.abs(art.x - 12) * 0.57 + np.abs(art.y - 22) < 9.6)
    art.put(inside, c['O'])
    tube(hexagon + hexagon[:1], pink)
    for x0, y0 in ((8, 14), (15, 14), (5, 21), (18, 21)):
        art.dot(x0, y0, c['C'])
        glow.dot(x0, y0, c['C'])
    bolt = ['.....223.', '....223..', '...223...', '..2233...', '.2233....', '22333333.', '.1113332.', '....332..', '...332...', '..332....', '..32.....', '.32......', '.2.......']
    art.rows(bolt, 8, 16, c)
    glow.rows(bolt, 8, 16, c)
    rim(art, (c['O'], c['d'], c['l'], c['C']))
    # the rim's own tube
    edge = np.minimum(np.minimum(art.x, FW - art.x), np.minimum(art.y, FH - art.y))
    lamp = (edge >= 1) & (edge < 2) & (np.abs(art.y - 22) > 4) & (np.minimum(art.x, FW - art.x) + np.minimum(art.y, FH - art.y) > 8)
    top = art.y < 22
    for m, col in ((lamp & top, c['B']), (lamp & ~top, c['2'])):
        art.put(m, col)
        glow.put(m, col)
    return [art], [glow], [(4, 14, 20, 30, 2.4), (8, 12, 16, 32, 2.4)]


def shield_emerald(theme, c):
    art, glow = Art(FW, FH), Art(FW, FH)
    gold = (c['A'], c['B'], c['C'], rgb('#fff0b0'))
    # green enamel over fine diamonds
    k = ((art.x.astype(int) + art.y.astype(int)) % 6 == 0) | ((art.x.astype(int) - art.y.astype(int)) % 6 == 0)
    dist = np.hypot((art.x - 12) / 12, (art.y - 22) / 22)
    art.ramp(art.x > 0, np.clip(0.75 - dist * 0.7, 0, 1), [c['O'], c['o'], mix(c['o'], c['d'], 0.5), c['d'], mix(c['d'], c['m'], 0.4)])
    art.put(k, mix(c['o'], c['d'], 0.85))

    # gold scrolls, drawn once and mirrored to the four corners
    def scroll(x, y, col):
        for px in (x, FW - 1 - x):
            for py in (y, FH - 1 - y):
                art.dot(px, py, col)

    curl = ['...........', '...BBB.....', '..C...B....', '..C.C.B..B.', '..C.CB..C..', '...B...C..C', '....BBC..C.', '...B....C..', '..C..BB.C..', '.C..C..CB.C', '.C.C...B.C.', '.B.C.B...C.', '..B.B...C..', '...B....C..']
    for y, row in enumerate(curl):
        for x, ch in enumerate(row):
            if ch != '.':
                scroll(1 + x, 1 + y, gold[1] if ch == 'B' else gold[2])
                if art.a[min(FH - 1, y + 2), 1 + x, 3] and ch == 'C' and y + 1 < len(curl) and curl[y + 1][x] == '.':
                    art.shade((np.floor(art.x) == 1 + x) & (np.floor(art.y) == y + 2), -0.35)

    # the stone: a step cut, eight sides, four steps
    def octagon(rx, ry, cut):
        dx, dy = np.abs(art.x - 12), np.abs(art.y - 22)
        return (dx < rx) & (dy < ry) & (dx + dy < rx + ry - cut)

    art.put(octagon(9, 11.6, 4), c['O'])
    art.put(octagon(8.6, 11, 4), gold[1])
    nx, ny = art.x - 12, (art.y - 22) * 0.75
    lit = -(nx + ny * 1.25) / np.maximum(np.hypot(nx, ny * 1.25), 0.01)
    bezel = octagon(8.6, 11, 4)
    art.put(bezel & (lit > 0.2), gold[2])
    art.put(bezel & (lit > 0.85), gold[3])
    art.put(bezel & (lit < -0.45), gold[0])
    # which of the eight sides of the cut a pixel lies on, and how that side catches the light
    sides = np.round(np.arctan2(art.y - 22, (art.x - 12) * 1.28) / (math.pi / 4)).astype(int) % 8
    catch = np.array([0.18, 0.10, 0.24, 0.40, 0.66, 0.92, 0.80, 0.46])[sides]
    stone = [mix(c['o'], c['d'], 0.3), c['d'], mix(c['d'], c['m'], 0.55), c['m'], mix(c['m'], c['l'], 0.55), c['l'], mix(c['l'], c['h'], 0.5), c['h']]
    for i, (rx, ry, cut) in enumerate(((7.1, 9.5, 3.4), (5.1, 7.3, 2.7), (3.1, 5.0, 1.9))):
        m = octagon(rx, ry, cut)
        inner = octagon(rx - 1, ry - 1, cut)
        for a in (art, glow):
            a.ramp(m, np.clip(catch * (1 - i * 0.12) + i * 0.1, 0, 0.999), stone)
            a.put(m & ~inner & (catch > 0.6), c['h'] if i else c['w'])
            a.put(m & ~inner & (catch < 0.3), c['d'])
    table = octagon(2.6, 4.4, 1.6)
    sheen = ((art.x + (art.y - 22) * 0.8) % 4.4 < 1.5)
    for a in (art, glow):
        a.put(table, c['l'])
        a.put(table & sheen, c['w'])
        for x0, y0 in ((7, 15), (8, 14), (7, 16), (9, 14), (16, 28), (15, 29)):
            a.dot(x0, y0, c['w'])
    rim(art, gold, rivet=c['l'])
    inner_shadow(art)
    # keep only the brightest of the stone in the glow: it sparkles, it does not lamp
    bright = glow.a[..., :3].astype(int).sum(-1) > 480
    glow.a[~bright] = 0
    return [art], [glow], [(4, 13, 20, 31, 2.4), (6, 11, 18, 33, 2.4), (7, 14, 17, 30, 2.9)]


def shield_cosmic(theme, c):
    n = 6
    r = noise(44)
    base = Art(FW, FH)

    def cloud(seed, size):
        s = noise(seed).uniform(0, 1, (FH // size + 3, FW // size + 3))
        gx, gy = base.x / size, base.y / size
        ix, iy = gx.astype(int), gy.astype(int)
        fx, fy = gx - ix, gy - iy
        fx, fy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
        return (s[iy, ix] * (1 - fx) + s[iy, ix + 1] * fx) * (1 - fy) + (s[iy + 1, ix] * (1 - fx) + s[iy + 1, ix + 1] * fx) * fy

    mist = cloud(1, 9) * 0.6 + cloud(2, 5) * 0.4
    band = np.exp(-((base.x - 12) * 0.62 + (base.y - 22) * 0.42) ** 2 / 34)
    space = [c['O'], c['o'], mix(c['o'], c['d'], 0.6), c['d'], mix(c['d'], c['m'], 0.6), c['m'], c['l']]
    base.ramp(base.x > 0, np.clip(mist * 0.55 + band * 0.42 - 0.02, 0, 0.999), space)
    rose = cloud(9, 6) * band
    base.ramp(rose > 0.5, np.clip((rose - 0.5) * 3.2, 0, 0.999), [mix(c['m'], c['p'], 0.55), c['p'], mix(c['p'], c['P'], 0.6), c['P']])
    stars = [(int(r.randint(3, FW - 3)), int(r.randint(3, FH - 3)), int(r.randint(0, n))) for _ in range(46)]
    big = [(5, 8, 0), (18, 6, 2), (17, 37, 4), (6, 35, 3), (12, 40, 1), (10, 5, 5)]
    fronts, glows = [], []
    for f in range(n):
        art, glow = base.copy(), Art(FW, FH)
        for x0, y0, when in stars:
            k = 0.5 + 0.5 * math.cos(2 * math.pi * (f - when) / n)
            col = mix(c['l'], c['w'], k)
            art.dot(x0, y0, col)
            glow.dot(x0, y0, col)
        for x0, y0, when in big:
            k = 0.5 + 0.5 * math.cos(2 * math.pi * (f - when) / n)
            for dx, dy, far in ((0, 0, 0), (1, 0, 1), (-1, 0, 1), (0, 1, 1), (0, -1, 1), (2, 0, 2), (-2, 0, 2), (0, 2, 2), (0, -2, 2)):
                col = (rgb('#ffffff'), mix(c['h'], c['C'], k), mix(c['m'], c['h'], k))[far]
                art.dot(x0 + dx, y0 + dy, col)
                glow.dot(x0 + dx, y0 + dy, col)
        # the planet: striped, lit from the upper left, with its ring in front and behind
        x, y = art.x, art.y
        turn = -0.46
        u = (x - 12) * math.cos(turn) + (y - 22) * math.sin(turn)
        v = -(x - 12) * math.sin(turn) + (y - 22) * math.cos(turn)
        disc = np.hypot(x - 12, y - 22)
        ringd = np.hypot(u / 10.2, v / 3.1)
        ringm = (ringd < 1) & (ringd > 0.74)
        run = (np.arctan2(v / 3.1, u / 10.2) / (2 * math.pi) - f / n) % 1
        ring = [c['P'], mix(c['P'], c['C'], 0.6), rgb('#ffffff'), mix(c['P'], c['C'], 0.6), c['P'], mix(c['P'], c['p'], 0.5), mix(c['P'], c['p'], 0.5), c['P']]
        art.put(disc < 9.4, mix(c['o'], c['d'], 0.35))
        art.put(disc < 8.2, c['d'])
        art.put(disc < 7.3, mix(c['d'], c['m'], 0.8))
        for a in (art, glow):
            a.ramp(ringm & (v < 0), run, ring)
        ball = disc < 6.4
        light = np.clip(0.64 - ((x - 12) + (y - 22) * 1.15) / 21 + np.where(np.abs(np.floor(v) % 4 - 1) < 1, 0.08, -0.07), 0, 0.999)
        body = [c['O'], c['d'], c['m'], c['l'], mix(c['l'], c['h'], 0.6), c['h'], c['w'], rgb('#ffffff')]
        art.ramp(ball, light, body)
        glow.a[ball] = 0
        shadow = ball & (v >= 1.6) & (v < 4.2) & (ringd >= 1)
        art.shade(shadow, -0.3)
        for a in (art, glow):
            a.ramp(ringm & (v >= 0), run, ring)
        rim(art, (c['A'], c['B'], c['C'], c['P']), rivet=c['P'])
        inner_shadow(art)
        inner = (x > 2) & (x < FW - 2) & (y > 2) & (y < FH - 2)
        glow.a[~inner] = 0
        fronts.append(art)
        glows.append(glow)
    return fronts, glows, [(6, 18, 18, 26, 2.35), (8, 16, 16, 28, 2.35)]


SHIELDS = {'hammer': shield_hammer, 'fire': shield_fire, 'ice': shield_ice, 'neon': shield_neon, 'emerald': shield_emerald, 'cosmic': shield_cosmic}


# ------------------------------------------------------------------------------------------------ the trident

class Bench:
    """Paints the boxes of a small model: every box gets its own front, side and end on the texture, packed in rows."""

    def __init__(self, frames):
        self.skin = Skin(frames)
        self.at = [0, 0, 0]  # x, y, height of the row

    def place(self, arts):
        w, h = arts[0].w, arts[0].h
        if self.at[0] + w > SHEET:
            self.at = [0, self.at[1] + self.at[2], 0]
        x, y = self.at[0], self.at[1]
        if y + h > SHEET:
            raise ValueError('the texture is full')
        self.skin.paste('main', arts, x, y)
        self.at = [x + w, y, max(self.at[2], h)]
        return x, y, x + w, y + h

    def part(self, x0, y0, z0, x1, y1, z1, paint, glow=False, turn=None, mirror=False):
        """A box; paint(art, frame, side) with side 'front' | 'side' | 'end'. mirror: the same box on the other side of x = 0 too."""
        def art(w, h, side):
            out = []
            for f in range(self.skin.frames):
                a = Art(max(1, math.ceil(w * D - 0.01)), max(1, math.ceil(h * D - 0.01)))
                paint(a, f / self.skin.frames, side)
                out.append(a)
            return self.place(out)

        front, side, end = art(x1 - x0, y1 - y0, 'front'), art(z1 - z0, y1 - y0, 'side'), art(x1 - x0, z1 - z0, 'end')
        faces = {'south': front, 'north': front, 'east': side, 'west': side, 'up': end, 'down': end}
        middle = ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
        self.skin.box([x0, y0, z0], [x1, y1, z1], faces, glow, (middle, 'z', turn) if turn else None)
        if mirror:
            other = {k: (v[2], v[1], v[0], v[3]) for k, v in faces.items()}
            self.skin.box([-x1, y0, z0], [-x0, y1, z1], other, glow, ((-middle[0],) + middle[1:], 'z', -turn) if turn else None)


def metal(colors, line=None):
    """Lit from the upper left: colors dark → bright; line = a colour down the middle."""
    def paint(a, t, side):
        v = 0.72 - (a.x / a.w) * 0.42 - (a.y / a.h) * 0.14 + (0.0 if side == 'front' else -0.16 if side == 'side' else 0.05)
        a.ramp(a.x > 0, np.clip(v, 0, 0.999), colors)
        if a.h > 2:
            a.put(a.y < 1, colors[-1])
            a.put(a.y > a.h - 1, colors[0])
        if line and side == 'front' and a.w > 2:
            a.put((np.abs(a.x - a.w / 2) < (0.6 if a.w % 2 else 1.1)) & (a.y > 1) & (a.y < a.h - 1), line)
    return paint


def wrap(a_, b_, c_, step=4):
    def paint(a, t, side):
        a.ramp(a.x > 0, (((a.x.astype(int) + a.y.astype(int)) % step) + 0.5) / step, [a_, b_, c_, b_])
    return paint


def gem(colors, frames=False):
    def paint(a, t, side):
        v = 0.95 - ((a.x / a.w) + (a.y / a.h)) * 0.42 + (0.12 * math.sin(2 * math.pi * t) if frames else 0)
        a.ramp(a.x > 0, np.clip(v, 0, 0.999), colors)
    return paint


def blaze(colors):
    """Running fire: hot at the root, licking up to the tip."""
    def paint(a, t, side):
        k = 2 * math.pi
        v = (a.y / a.h) * 0.55 + 0.30 + 0.20 * np.sin(k * (a.y / 5.5 + t) + a.x * 1.7) + 0.08 * np.sin(k * (a.y / 3.1 + 2 * t) - a.x)
        a.ramp(a.x > 0, np.clip(v, 0, 0.999), colors)
    return paint


def night(c):
    """A strip of night sky whose stars twinkle."""
    def paint(a, t, side):
        r = noise(int(a.w * 31 + a.h * 7 + len(side)))
        a.ramp(a.x > 0, np.clip(0.75 - (a.x / a.w) * 0.35 - (a.y / a.h) * 0.35 + r.uniform(-0.12, 0.12, a.x.shape), 0, 0.999), [c['d'], c['m'], c['l'], c['h']])
        for _ in range(max(1, a.w * a.h // 7)):
            x, y, when = r.randint(0, a.w), r.randint(0, a.h), r.uniform()
            a.dot(x, y, mix(c['P'] if when > 0.6 else c['h'], rgb('#ffffff'), 0.5 + 0.5 * math.cos(2 * math.pi * (t - when))))
    return paint


def trident(theme):
    c = {k: rgb(v) for k, v in theme['legend'].items()}
    tid = theme['id']
    b = Bench(8 if tid == 'fire' else 6 if tid == 'cosmic' else 1)
    gold = [c['A'], mix(c['A'], c['B'], 0.6), c['B'], c['C'], mix(c['C'], (255, 255, 255), 0.45)]
    steel = [c['d'], c['m'], c['l'], c['h'], c['w']]
    dark = [c['O'], c['o'], c['d'], c['m'], c['l']]
    wood = [c['x'], c['y'], mix(c['y'], c['z'], 0.6), c['z'], mix(c['z'], c['l'], 0.25)]
    fire = [c['d'], c['m'], c['l'], c['h'], c['w'], rgb('#fffbe0')] if tid == 'fire' else None
    # what the blade, the shaft and the stones of each theme are made of
    blade = {'hammer': metal(steel, c['2']), 'fire': blaze(fire or steel), 'ice': metal([c['m'], c['l'], c['h'], c['w'], c['w']], c['l']),
             'neon': metal([c['o'], c['d'], c['m'], c['l'], c['h']], c['2']), 'emerald': metal([c['d'], c['m'], c['l'], c['h'], c['w']], c['h'])}.get(tid) or night(c)
    fitting = metal(steel if tid == 'ice' else [c['d'], c['m'], c['l'], c['h'], c['C']] if tid == 'neon' else gold)
    shaft = metal({'hammer': dark, 'ice': [c['o'], c['d'], c['m'], c['l'], c['h']], 'neon': [c['o'], c['d'], c['m'], c['l'], c['l']], 'cosmic': [c['O'], c['o'], c['d'], c['m'], c['l']]}.get(tid, wood))
    stone = gem({'hammer': [c['1'], c['2'], c['3'], c['w']], 'fire': [c['m'], c['l'], c['h'], c['w']], 'ice': [c['m'], c['l'], c['h'], c['w']],
                 'neon': [c['A'], c['B'], c['C'], c['w']], 'emerald': [c['m'], c['l'], c['h'], c['w']], 'cosmic': [c.get('p'), c.get('P'), c['w'], (255, 255, 255)]}[tid], b.skin.frames > 1)
    hot = tid == 'fire'

    # the shaft: two lengths with a wrapped grip between them, rings at its ends, a stone in the butt
    b.part(-0.5, -26, -0.5, 0.5, -17, 0.5, shaft)
    b.part(-0.5, -10, -0.5, 0.5, -3.6, 0.5, shaft)
    b.part(-0.65, -17, -0.65, 0.65, -10, 0.65, wrap(c['x'], c['y'], c['z']) if tid != 'neon' else wrap(c['o'], c['l'], c['m']))
    for y in (-17.6, -10.0, -5.2):
        b.part(-0.85, y, -0.85, 0.85, y + 0.75, 0.85, fitting)
    b.part(-0.8, -26.4, -0.8, 0.8, -25, 0.8, fitting)
    b.part(-0.55, -27, -0.55, 0.55, -26.2, 0.55, stone, glow=True)
    # the head: a socket, the bow of the fork, a stone set in it, three points with barbs
    b.part(-1.0, -3.8, -0.9, 1.0, -1.9, 0.9, fitting)
    heavy = tid == 'hammer'
    b.part(-2.6, -2.1, -0.75 if not heavy else -1.0, 2.6, -0.9 if not heavy else -0.6, 0.75 if not heavy else 1.0, metal(dark, c['1']) if heavy else fitting)
    if heavy:
        b.part(2.3, -2.4, -1.15, 3.0, -0.3, 1.15, fitting, mirror=True)
    b.part(-0.75, -2.25, -1.15, 0.75, -0.75, 1.15, stone, glow=True, turn=45)
    b.part(1.55, -0.95, -0.5, 2.55, 2.7, 0.5, blade, glow=hot, mirror=True)
    b.part(1.8, 2.7, -0.35, 2.4, 4.1, 0.35, blade, glow=hot, mirror=True)
    b.part(2.35, 1.0, -0.3, 3.05, 1.7, 0.3, blade, glow=hot, turn=45, mirror=True)
    b.part(-0.6, -0.9, -0.55, 0.6, 3.6, 0.55, blade, glow=hot)
    b.part(-0.35, 3.6, -0.35, 0.35, 5, 0.35, blade, glow=hot)
    b.part(0.4, 1.9, -0.3, 1.1, 2.6, 0.3, blade, glow=hot, turn=45, mirror=True)
    if tid == 'neon':
        # tubes along the points and round the shaft
        pink, cyan = gem([c['B'], c['C'], c['C'], c['w']]), gem([c['2'], c['2'], c['3'], c['w']])
        b.part(2.5, -0.7, -0.2, 2.75, 3.0, 0.2, pink, glow=True, mirror=True)
        b.part(1.35, -0.7, -0.2, 1.6, 2.6, 0.2, cyan, glow=True, mirror=True)
        b.part(-0.2, -0.4, -0.72, 0.2, 4.2, 0.72, cyan, glow=True)
        for y in (-24, -21.5, -19, -8, -6.6):
            b.part(-0.62, y, -0.62, 0.62, y + 0.4, 0.62, cyan if y % 2 else pink, glow=True)
    elif tid == 'ice':
        # crystals grown on the fork
        shard = gem([c['m'], c['l'], c['h'], c['w']])
        b.part(2.6, -1.7, -0.4, 3.4, 0.9, 0.4, shard, turn=-22.5, mirror=True)
        b.part(0.75, -1.3, -0.95, 1.35, 1.1, -0.35, shard, turn=22.5, mirror=True)
        b.part(0.75, -1.3, 0.35, 1.35, 1.1, 0.95, shard, turn=22.5, mirror=True)
        b.part(-1.0, -6.6, 0.2, -0.45, -4.6, 0.75, shard, turn=22.5)
        b.part(0.45, -8.2, -0.7, 1.0, -6.2, -0.15, shard, turn=-22.5)
    elif tid == 'fire':
        coal = gem([c['m'], c['l'], c['h'], c['w']], True)
        for y in (-23.5, -20.5, -7.6):
            b.part(-0.6, y, -0.6, 0.6, y + 0.5, 0.6, coal, glow=True)
        b.part(2.5, -1.9, -0.45, 3.3, 0.5, 0.45, blaze(fire), glow=True, turn=-22.5, mirror=True)
    elif tid == 'emerald':
        leaf = metal([c['d'], c['m'], c['l'], c['h'], c['h']])
        b.part(2.45, -2.0, -0.35, 3.15, -0.2, 0.35, leaf, turn=-22.5, mirror=True)
        b.part(0.9, -5.0, -0.3, 1.5, -3.4, 0.3, leaf, turn=22.5, mirror=True)
        for y in (-23, -20):
            b.part(-0.6, y, -0.6, 0.6, y + 0.6, 0.6, metal(gold))
    elif tid == 'cosmic':
        star = gem([c['h'], c['w'], (255, 255, 255), (255, 255, 255)], True)
        b.part(1.85, 4.1, -0.2, 2.35, 4.6, 0.2, star, glow=True, turn=45, mirror=True)
        b.part(2.75, -1.75, -0.3, 3.35, -1.15, 0.3, star, glow=True, turn=45, mirror=True)
        for y in (-23.5, -20.5, -7.6):
            b.part(-0.6, y, -0.6, 0.6, y + 0.4, 0.6, star, glow=True)
    else:
        for y in (-23.5, -20.5, -7.6):
            b.part(-0.6, y, -0.6, 0.6, y + 0.5, 0.6, gem([c['1'], c['2'], c['3'], c['3']]), glow=True)
    return b.skin


# ------------------------------------------------------------------------------------------------ drawing a model

NORMALS = {'south': (0, 0, 1), 'north': (0, 0, -1), 'east': (1, 0, 0), 'west': (-1, 0, 0), 'up': (0, 1, 0), 'down': (0, -1, 0)}


def corners(a, b, side):
    """A face's corners in the order of its picture: upper left, upper right, lower right, lower left (as the game maps them)."""
    x0, y0, z0 = a
    x1, y1, z1 = b
    return {'south': [(x0, y1, z1), (x1, y1, z1), (x1, y0, z1), (x0, y0, z1)], 'north': [(x1, y1, z0), (x0, y1, z0), (x0, y0, z0), (x1, y0, z0)],
            'east': [(x1, y1, z1), (x1, y1, z0), (x1, y0, z0), (x1, y0, z1)], 'west': [(x0, y1, z0), (x0, y1, z1), (x0, y0, z1), (x0, y0, z0)],
            'up': [(x0, y1, z0), (x1, y1, z0), (x1, y1, z1), (x0, y1, z1)], 'down': [(x0, y0, z1), (x1, y0, z1), (x1, y0, z0), (x0, y0, z0)]}[side]


def turned(p, rotation):
    if not rotation:
        return p
    o, axis, angle = rotation
    s, k = math.sin(math.radians(angle)), math.cos(math.radians(angle))
    x, y, z = (p[i] - o[i] for i in range(3))
    if axis == 'x':
        x, y, z = x, y * k - z * s, y * s + z * k
    elif axis == 'y':
        x, y, z = x * k + z * s, y, -x * s + z * k
    else:
        x, y, z = x * k - y * s, x * s + y * k, z
    return x + o[0], y + o[1], z + o[2]


def draw(skin, frame, view, size, scale, centre, over=4):
    """The model from one side: view = (turn, tilt, roll) in degrees; a plain z-buffer, `over` times finer and averaged."""
    n = size * over
    image, depth = np.zeros((n, n, 4)), np.full((n, n), -1e9)
    ry, rx, rz = (math.radians(v) for v in view)

    def spin(p):
        x, y, z = p
        x, z = x * math.cos(ry) + z * math.sin(ry), -x * math.sin(ry) + z * math.cos(ry)
        y, z = y * math.cos(rx) - z * math.sin(rx), y * math.sin(rx) + z * math.cos(rx)
        x, y = x * math.cos(rz) - y * math.sin(rz), x * math.sin(rz) + y * math.cos(rz)
        return x, y, z

    for box in skin.boxes:
        for side, uv in box['faces'].items():
            sheet, u0, v0, u1, v1 = uv if len(uv) == 5 else ('main',) + tuple(uv)
            tex = skin.sheets[sheet][frame % skin.frames].a
            pts = [spin(turned(p, box['rotation'])) for p in corners(box['from'], box['to'], side)]
            p0, e1, e2 = np.array(pts[0]), np.array(pts[1]) - np.array(pts[0]), np.array(pts[3]) - np.array(pts[0])
            normal = np.cross(e2, e1)
            if normal[2] <= 1e-9:
                continue
            normal = normal / np.linalg.norm(normal)
            light = 1.0 if box['glow'] else min(1.08, 0.62 + 0.46 * max(0, float(normal @ np.array((-0.35, 0.5, 0.79)))))
            sx = [(p[0] - centre[0]) * scale + size / 2 for p in pts]
            sy = [size / 2 - (p[1] - centre[1]) * scale for p in pts]
            x0, x1 = max(0, int(min(sx) * over) - 1), min(n, int(max(sx) * over) + 2)
            y0, y1 = max(0, int(min(sy) * over) - 1), min(n, int(max(sy) * over) + 2)
            if x0 >= x1 or y0 >= y1:
                continue
            gy, gx = np.mgrid[y0:y1, x0:x1]
            wx = ((gx + 0.5) / over - size / 2) / scale + centre[0] - p0[0]
            wy = -((gy + 0.5) / over - size / 2) / scale + centre[1] - p0[1]
            det = e1[0] * e2[1] - e1[1] * e2[0]
            s = (wx * e2[1] - wy * e2[0]) / det
            t = (e1[0] * wy - e1[1] * wx) / det
            hit = (s >= 0) & (s < 1) & (t >= 0) & (t < 1)
            z = p0[2] + s * e1[2] + t * e2[2]
            tx = np.clip(np.floor(u0 + (u1 - u0) * s), 0, SHEET - 1).astype(int)
            ty = np.clip(np.floor(v0 + (v1 - v0) * t), 0, SHEET - 1).astype(int)
            col = tex[ty, tx].astype(float)
            hit &= (col[..., 3] > 0) & (z > depth[y0:y1, x0:x1])
            part, dep = image[y0:y1, x0:x1], depth[y0:y1, x0:x1]
            part[hit, :3] = np.clip(col[hit, :3] * light, 0, 255)
            part[hit, 3] = 255
            dep[hit] = z[hit]
    a = image[..., 3:] / 255
    small = (image[..., :3] * a).reshape(size, over, size, over, 3).mean((1, 3))
    alpha = a.reshape(size, over, size, over, 1).mean((1, 3))
    out = np.zeros((size, size, 4), np.uint8)
    out[..., :3] = np.clip(small / np.maximum(alpha, 1e-6), 0, 255)
    out[..., 3] = np.clip(alpha[..., 0] * 255, 0, 255)
    return Image.fromarray(out, 'RGBA')


# ------------------------------------------------------------------------------------------------ the game's files

def place(rotation, translation, scale=(1, 1, 1)):
    return {'rotation': list(rotation), 'translation': list(translation), 'scale': list(scale)}


# Where a shield and a trident sit in a hand – the numbers of the game itself (Minecraft 1.20.3 – 1.21.11), so ours stands
# exactly where the game's would. Older and newer versions differ in a few of the shield's: build.gradle changes those lines.
HELD = {
    'shield': {
        'thirdperson_righthand': place((0, 90, 0), (10, 6, -4)), 'thirdperson_lefthand': place((0, 90, 0), (10, 6, 12)),
        'firstperson_righthand': place((0, 180, 5), (-10, 2, -10), (1.25,) * 3), 'firstperson_lefthand': place((0, 180, 5), (10, 0, -10), (1.25,) * 3)},
    'trident': {
        'thirdperson_righthand': place((0, 60, 0), (11, 17, -2)), 'thirdperson_lefthand': place((0, 60, 0), (3, 17, 12)),
        'firstperson_righthand': place((0, -90, 25), (-3, 17, 1)), 'firstperson_lefthand': place((0, 90, -25), (13, 17, 1))},
}
USED = {
    'shield': ('blocking', {
        'thirdperson_righthand': place((45, 155, 0), (-3.49, 11, -2)), 'thirdperson_lefthand': place((45, 155, 0), (11.51, 7, 2.5)),
        'firstperson_righthand': place((0, 180, -5), (-15, 5, -11), (1.25,) * 3), 'firstperson_lefthand': place((0, 180, -5), (5, 5, -11), (1.25,) * 3)}),
    'trident': ('throwing', {
        'thirdperson_righthand': place((0, 90, 180), (8, -17, 9)), 'thirdperson_lefthand': place((0, 90, 180), (8, -17, -7)),
        'firstperson_righthand': place((0, -90, 25), (-3, 17, 1)), 'firstperson_lefthand': place((0, 90, -25), (13, 17, 1))}),
}
# the game reads boxes only from -16 to 32: the trident (27 pixels of shaft below its zero) is written this much higher and
# every place in the hand takes it back
LIFT = {'shield': 0, 'trident': 11}


def lowered(display, lift):
    """The same places for a model that stands `lift` pixels higher: translation − R · S · lift (R = the game's X·Y·Z turns)."""
    if not lift:
        return display
    out = {}
    for name, p in display.items():
        rx, ry, rz = (math.radians(v) for v in p['rotation'])
        x, y, z = 0.0, lift * p['scale'][1], 0.0
        x, y = x * math.cos(rz) - y * math.sin(rz), x * math.sin(rz) + y * math.cos(rz)
        x, z = x * math.cos(ry) + z * math.sin(ry), -x * math.sin(ry) + z * math.cos(ry)
        y, z = y * math.cos(rx) - z * math.sin(rx), y * math.sin(rx) + z * math.cos(rx)
        t = p['translation']
        out[name] = place(p['rotation'], [round(t[0] - x, 4), round(t[1] - y, 4), round(t[2] - z, 4)], p['scale'])
    return out


def number(v):
    v = round(float(v), 4)
    return int(v) if v == int(v) else v


def model(sid, kind, skin):
    """models/item/<id>.json and the model of its pose in use → { name: json }."""
    lift = LIFT[kind]
    elements = []
    for box in skin.boxes:
        e = {'from': [number(box['from'][0]), number(box['from'][1] + lift), number(box['from'][2])],
             'to': [number(box['to'][0]), number(box['to'][1] + lift), number(box['to'][2])]}
        if min(e['from']) < -16 or max(e['to']) > 32:
            raise ValueError(f'{sid}: a box reaches out of the game\'s -16 … 32: {e}')
        if box['rotation']:
            o, axis, angle = box['rotation']
            e['rotation'] = {'origin': [number(o[0]), number(o[1] + lift), number(o[2])], 'axis': axis, 'angle': angle}
        if box['glow']:
            e['shade'] = False
            e['light_emission'] = 15
        e['faces'] = {}
        for side, uv in box['faces'].items():
            sheet, *r = uv if len(uv) == 5 else ('main',) + tuple(uv)
            e['faces'][side] = {'uv': [number(v * 16 / SHEET) for v in r], 'texture': f'#{sheet}'}
        elements.append(e)
    textures = {'particle': f'hammerclient:item/{sid}', 'main': f'hammerclient:item/{sid}'}
    if skin.glows():
        textures['glow'] = f'hammerclient:item/{sid}_glow'
    step, pose = USED[kind]
    return {
        sid: {'gui_light': 'front', 'textures': textures, 'elements': elements, 'display': lowered(HELD[kind], lift),
              'overrides': [{'predicate': {step: 1}, 'model': f'hammerclient:item/{sid}_{step}'}]},
        f'{sid}_{step}': {'parent': f'hammerclient:item/{sid}', 'display': lowered(pose, lift)},
    }


def write_model(path, value):
    """One box and one place in the hand per line – easy to compare, and build.gradle finds the shield's places by their line."""
    import json
    lines = []
    for key, v in value.items():
        if isinstance(v, (list, dict)) and v:
            many = [json.dumps(k) + ': ' + json.dumps(x) for k, x in v.items()] if isinstance(v, dict) else [json.dumps(x) for x in v]
            a, b = ('{', '}') if isinstance(v, dict) else ('[', ']')
            lines.append(f'  {json.dumps(key)}: {a}\n    ' + ',\n    '.join(many) + f'\n  {b}')
        else:
            lines.append(f'  {json.dumps(key)}: {json.dumps(v)}')
    with open(path, 'w', encoding='utf-8') as f:
        f.write('{\n' + ',\n'.join(lines) + '\n}\n')


def build(kind, theme):
    skin = {'shield': shield, 'trident': trident}[kind](theme)
    shape = [s.a[..., 3].tobytes() for s in skin.sheets['glow']]
    if any(s != shape[0] for s in shape):  # the game mixes the colours between two frames, but never their transparency
        raise ValueError(f"{kind}_{theme['id']}: what shines changes its outline between frames")
    return skin


def pictures(kind, skin, size=128):
    """The launcher's tile, one picture per frame. The trident is drawn with a shorter shaft, or it would be a thin line."""
    if kind == 'shield':
        return [draw(skin, f, (-27, 11, 0), size, 5.35, (0, 0)) for f in range(skin.frames)]
    short = Skin(skin.frames)
    short.sheets = skin.sheets
    up = 9.4
    for box in skin.boxes:
        low, high = box['from'][1], box['to'][1]
        if high <= -24.9:
            a, b = list(box['from']), list(box['to'])
            a[1] += up
            b[1] += up
            short.boxes.append(dict(box, **{'from': a, 'to': b}))
        elif low >= -17.7:
            short.boxes.append(box)
    return [draw(short, f, (-25, 0, -45), size, 7.0, (-4.3, -4.4)) for f in range(skin.frames)]
