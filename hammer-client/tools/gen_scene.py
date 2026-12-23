#!/usr/bin/env python3
"""
The set pieces of the living backdrop behind Hammer's own game screens (screens/Scene.java): „a forge above the
clouds at dusk” – floating voxel islands drawn in isometric projection, clouds, a light shaft. Our own art, made here
from numbers, nothing taken from anywhere.

Writes  common/src/main/resources/assets/hammerclient/textures/scene.png (+ .mcmeta)  – one atlas
        common/src/main/resources/assets/hammerclient/scene.json                      – where each piece is in it

Run: python3 tools/gen_scene.py  (needs Pillow and numpy; the result is committed, the build does not run this)
"""
import json
import math
import os
import random

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.join(HERE, '..', 'common', 'src', 'main', 'resources', 'assets', 'hammerclient')
SS = 2          # drawn twice as big, then scaled down – smooth edges
A = 6 * SS      # half the width of a voxel's top face
B = 7 * SS      # the height of a voxel's side
ATLAS = 1024


# ───────────── small helpers ─────────────

def hash2(x, y, seed):
    n = (int(x) * 374761393 + int(y) * 668265263 + seed * 1442695041) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((n ^ (n >> 16)) & 0xFFFF) / 65535.0


def noise2(x, y, seed):
    """Smooth value noise, 0..1."""
    x0, y0 = math.floor(x), math.floor(y)
    fx, fy = x - x0, y - y0
    fx, fy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
    a, b = hash2(x0, y0, seed), hash2(x0 + 1, y0, seed)
    c, d = hash2(x0, y0 + 1, seed), hash2(x0 + 1, y0 + 1, seed)
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy


def jitter(rgb, rnd, amount=0.07):
    k = 1 + rnd.uniform(-amount, amount)
    return tuple(max(0, min(255, int(c * k))) for c in rgb)


def mix(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


# ───────────── voxel models ─────────────

class Model:
    """Voxels: (x, y, z) → (r, g, b, glows). z is up; +x goes right-down on the picture, +y left-down."""

    def __init__(self, seed):
        self.v = {}
        self.rnd = random.Random(seed)
        self.seed = seed
        self.anchors = {}

    def put(self, x, y, z, rgb, glow=False, plain=False):
        self.v[(x, y, z)] = (rgb if plain else jitter(rgb, self.rnd)) + (glow,)

    def box(self, x0, y0, z0, x1, y1, z1, rgb, glow=False):
        for x in range(x0, x1 + 1):
            for y in range(y0, y1 + 1):
                for z in range(z0, z1 + 1):
                    self.put(x, y, z, rgb, glow)

    def anchor(self, name, x, y, z):
        self.anchors[name] = (x, y, z)


GRASS = [(150, 112, 52), (166, 124, 54), (132, 100, 50), (176, 138, 60)]
PATH = [(104, 90, 82), (92, 80, 74), (116, 100, 90)]
EARTH = (82, 54, 38)
ROCK = (66, 54, 52)
DEEP = (40, 32, 40)
EMBER = (255, 138, 44)
LAVA = [(255, 176, 60), (255, 132, 36), (255, 206, 96)]
BRICK = [(128, 72, 50), (112, 62, 44), (140, 84, 56), (98, 56, 42)]
SLATE = [(62, 52, 66), (72, 60, 76), (54, 46, 58)]
IRON = (74, 74, 86)
WOOD = (96, 62, 42)
LEAVES = [(236, 142, 40), (255, 178, 58), (206, 96, 30), (255, 206, 96), (222, 120, 34)]
LIGHT = (255, 214, 130)
GOLD = [(255, 162, 58), (255, 210, 122), (240, 138, 44), (255, 229, 150)]


def island(m, R, D, grass=True):
    """A floating rock: a flat top (z = 0) with a wavy edge and a ragged underside that narrows to a point."""
    rnd, seed = m.rnd, m.seed
    ph = [rnd.uniform(0, 6.28) for _ in range(3)]
    tops = {}
    for x in range(-R - 3, R + 4):
        for y in range(-R - 3, R + 4):
            r = math.hypot(x + 0.5, y + 0.5)
            th = math.atan2(y + 0.5, x + 0.5)
            edge = R * (1 + 0.13 * math.sin(2 * th + ph[0]) + 0.08 * math.sin(3 * th + ph[1]) + 0.05 * math.sin(5 * th + ph[2]))
            if r > edge:
                continue
            k = r / edge
            depth = D * (1 - k ** 1.8) * (0.7 + 0.6 * noise2(x * 0.3, y * 0.3, seed)) + 1.2
            if noise2(x * 1.3, y * 1.3, seed + 7) > 0.74 and k < 0.75:
                depth += rnd.randint(2, 4)   # a stalactite
            depth = int(depth)
            tops[(x, y)] = k
            for z in range(0, -depth - 1, -1):
                if z == 0:
                    stone = not grass or k > 0.9 - 0.12 * noise2(x * 0.5, y * 0.5, seed + 3)
                    m.put(x, y, z, rnd.choice(PATH if stone else GRASS))
                elif z >= -2:
                    m.put(x, y, z, EARTH)
                else:
                    t = min(1.0, -z / max(4.0, D))
                    vein = abs(noise2(x * 0.45 + z * 0.3, y * 0.45 - z * 0.2, seed + 11) - 0.5) < 0.035 and z < -3
                    if vein:
                        m.put(x, y, z, EMBER, glow=True)
                    elif z == -depth and depth > D * 0.75 and rnd.random() < 0.5:
                        m.put(x, y, z, LIGHT, glow=True)   # a crystal at the tip
                    else:
                        m.put(x, y, z, mix(ROCK, DEEP, t))
    return tops


def tree(m, x, y, h=5, crown=3):
    for z in range(1, h + 1):
        m.put(x, y, z, WOOD)
    for dx in range(-crown, crown + 1):
        for dy in range(-crown, crown + 1):
            for dz in range(-crown + 1, crown + 1):
                d = math.sqrt(dx * dx + dy * dy + (dz * 1.25) ** 2)
                if d <= crown - 0.3 + m.rnd.uniform(-0.6, 0.4):
                    m.put(x + dx, y + dy, h + 1 + dz, m.rnd.choice(LEAVES), plain=True)


def lantern(m, x, y, h=3):
    for z in range(1, h + 1):
        m.put(x, y, z, (52, 46, 48))
    m.put(x, y, h + 1, LIGHT, glow=True, plain=True)


def forge_island():
    m = Model(3)
    island(m, 14, 16)
    # a stone yard in the middle
    for x in range(-6, 8):
        for y in range(-5, 8):
            if (x, y, 0) in m.v and m.rnd.random() < 0.85:
                m.put(x, y, 0, m.rnd.choice(PATH))
    # the forge: brick walls, a slate roof, a glowing doorway and window, a chimney
    x0, y0, x1, y1 = -8, -8, -2, -3
    for z in range(1, 6):
        for x in range(x0, x1 + 1):
            for y in range(y0, y1 + 1):
                if x in (x0, x1) or y in (y0, y1):
                    m.put(x, y, z, m.rnd.choice(BRICK))
    for z in range(1, 4):                      # doorway, towards the yard
        m.put(-5, y1, z, LAVA[0], glow=True, plain=True)
        m.put(-4, y1, z, LAVA[2], glow=True, plain=True)
    for z in range(2, 4):                      # window on the right wall
        m.put(x1, -6, z, LIGHT, glow=True, plain=True)
        m.put(x1, -5, z, LIGHT, glow=True, plain=True)
    for i in range(0, 4):                      # the roof, stepped
        for x in range(x0 - 1 + i, x1 + 2 - i):
            for y in range(y0 - 1, y1 + 2):
                m.put(x, y, 6 + i, m.rnd.choice(SLATE))
    for z in range(6, 13):                     # chimney
        for x in (x0 + 1, x0 + 2):
            for y in (y0 + 1, y0 + 2):
                m.put(x, y, z, m.rnd.choice(BRICK))
    m.put(x0 + 1, y0 + 1, 13, EMBER, glow=True, plain=True)
    m.put(x0 + 2, y0 + 2, 13, LAVA[0], glow=True, plain=True)
    m.anchor('chimney', x0 + 2, y0 + 2, 14)
    m.anchor('door', -4, y1 + 1, 2)
    m.anchor('pool', 6, -5, 1)
    # the anvil on a stone block, in the yard
    m.box(2, 1, 1, 5, 3, 1, (84, 74, 70))
    m.box(3, 2, 2, 4, 2, 2, IRON)
    m.box(2, 1, 3, 5, 3, 3, (104, 104, 120))
    m.put(6, 2, 3, (104, 104, 120))
    m.anchor('anvil', 4, 2, 4)
    # a lava basin with a fall over the edge
    for x in range(4, 9):
        for y in range(-7, -3):
            if (x, y, 0) in m.v:
                m.put(x, y, 0, m.rnd.choice(LAVA), glow=True, plain=True)
    fall = None
    for x in range(9, 15):
        if (x, -5, 0) in m.v:
            m.put(x, -5, 0, m.rnd.choice(LAVA), glow=True, plain=True)
            fall = x
    if fall is not None:
        for z in range(0, -13, -1):
            m.put(fall + 1, -5, z, LAVA[(-z) % 3], glow=True, plain=True)
        m.anchor('fall', fall + 1, -5, -13)
    # trees, lanterns, crates
    tree(m, -8, 5, 6, 4)
    tree(m, 6, 9, 5, 3)
    tree(m, 10, 3, 4, 2)
    lantern(m, 0, 5)
    lantern(m, 7, -1)
    lantern(m, -1, -1)
    m.box(-2, 6, 1, -1, 7, 1, (120, 84, 50))
    m.put(-2, 6, 2, (134, 94, 56))
    return m


def tree_island():
    m = Model(11)
    island(m, 6, 8)
    tree(m, -1, 0, 5, 3)
    lantern(m, 3, 2, 2)
    m.put(2, -2, 1, (104, 90, 82))
    return m


def tower_island():
    m = Model(23)
    island(m, 5, 9, grass=False)
    for z in range(1, 10):
        for x in range(-1, 2):
            for y in range(-1, 2):
                if (x, y) != (0, 0):
                    m.put(x, y, z, m.rnd.choice(BRICK))
    for z in (3, 6):
        m.put(1, 0, z, LIGHT, glow=True, plain=True)
        m.put(0, 1, z, LIGHT, glow=True, plain=True)
    m.box(-2, -2, 10, 2, 2, 10, SLATE[0])
    for x, y in ((-2, -2), (2, -2), (-2, 2), (2, 2)):
        m.put(x, y, 11, SLATE[1])
        m.put(x, y, 12, SLATE[1])
    m.put(0, 0, 11, LAVA[0], glow=True, plain=True)
    m.put(0, 0, 12, LAVA[2], glow=True, plain=True)
    m.box(-2, -2, 13, 2, 2, 13, SLATE[2])
    m.anchor('beacon', 0, 0, 14)
    return m


def crystal_island():
    m = Model(31)
    island(m, 4, 7, grass=False)
    for x, y, h in ((0, 0, 5), (1, -1, 3), (-1, 1, 4), (2, 1, 2), (-2, -1, 2)):
        for z in range(1, h + 1):
            m.put(x, y, z, LIGHT if z == h else (255, 176, 70), glow=True, plain=True)
    return m


def rock(seed, R, D):
    m = Model(seed)
    island(m, R, D, grass=False)
    return m


def hammer():
    """The hammer of the logo as voxels: the head upright, the handle towards the viewer – it hangs over the anvil."""
    m = Model(5)
    for y in range(3, 17):                    # the handle, along +y
        for x in (0, 1):
            for z in (2, 3):
                m.put(x, y, z, (134, 80, 44) if (y // 2) % 2 else (200, 138, 85))
    for x in (0, 1):                          # its end cap
        for z in (2, 3):
            m.put(x, 17, z, (217, 86, 26), plain=True)
    for x in range(-1, 3):                    # the head: 4 × 4 × 8, a band at each end
        for y in range(-1, 3):
            for z in range(-2, 7):
                band = z in (-2, -1, 5, 6)
                wide = band or (x in (0, 1) or y in (0, 1))
                if not wide:
                    continue                  # the middle of the head is a little slimmer at its corners
                m.put(x, y, z, (217, 86, 26) if z in (-1, 5) else m.rnd.choice(GOLD), plain=z in (-1, 5))
    m.anchor('face', 1, 1, -2)
    return m


# ───────────── drawing a model ─────────────

def render(m, haze_from=-2, haze_depth=14, size=1.0):
    """The model as a picture; `size` 1 = a voxel 12 px wide."""
    half, tall = A * size, B * size

    def project(x, y, z):
        return (x - y) * half, (x + y) * half / 2.0 - z * tall

    v = m.v
    pts = []
    for (x, y, z) in v:
        for dx, dy, dz in ((0, 0, 0), (1, 0, 0), (0, 1, 0), (1, 1, 0), (0, 0, 1), (1, 0, 1), (0, 1, 1), (1, 1, 1)):
            pts.append(project(x + dx, y + dy, z + dz))
    pad = 26 * SS
    minx = min(p[0] for p in pts) - pad
    miny = min(p[1] for p in pts) - pad
    w = int(max(p[0] for p in pts) - minx + pad)
    h = int(max(p[1] for p in pts) - miny + pad)
    base = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    glow = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    db, dg = ImageDraw.Draw(base), ImageDraw.Draw(glow)

    def P(x, y, z):
        px, py = project(x, y, z)
        return (px - minx, py - miny)

    def shade(rgb, k, tint=(0, 0, 0)):
        return tuple(max(0, min(255, int(c * k + t))) for c, t in zip(rgb, tint)) + (255,)

    for (x, y, z) in sorted(v, key=lambda p: (p[0] + p[1] + p[2], p[2])):
        r, g, b, lit = v[(x, y, z)]
        rgb = (r, g, b)
        haze = 0.0 if z >= haze_from else min(1.0, (haze_from - z) / haze_depth)
        faces = []
        if (x, y, z + 1) not in v:
            k = 1.0
            for n in ((x + 1, y, z + 1), (x - 1, y, z + 1), (x, y + 1, z + 1), (x, y - 1, z + 1)):
                if n in v:
                    k -= 0.1                                    # a wall beside it shades the floor
            rim = (x - 1, y, z) not in v or (x, y - 1, z) not in v
            faces.append(([P(x, y, z + 1), P(x + 1, y, z + 1), P(x + 1, y + 1, z + 1), P(x, y + 1, z + 1)], k + (0.22 if rim else 0), (20, 9, -8)))
        if (x + 1, y, z) not in v:
            k = 0.7 - (0.1 if (x + 1, y, z - 1) in v else 0)
            faces.append(([P(x + 1, y, z + 1), P(x + 1, y + 1, z + 1), P(x + 1, y + 1, z), P(x + 1, y, z)], k, (10, 2, -4)))
        if (x, y + 1, z) not in v:
            k = 0.46 - (0.08 if (x, y + 1, z - 1) in v else 0)
            faces.append(([P(x, y + 1, z + 1), P(x + 1, y + 1, z + 1), P(x + 1, y + 1, z), P(x, y + 1, z)], k, (0, -1, 9)))
        for poly, k, tint in faces:
            if lit:
                c = (r, g, b, 255)
                dg.polygon(poly, fill=c)
            else:
                k *= 1 - 0.5 * haze
                c = shade(mix(rgb, (60, 40, 70), haze * 0.35), k, tint)
            db.polygon(poly, fill=c)

    # what glows gets a halo: under the model (round its outline) and a little over it
    halo = glow.filter(ImageFilter.GaussianBlur(9 * SS))
    wide = glow.filter(ImageFilter.GaussianBlur(22 * SS))
    def strength(img, k):
        a = np.asarray(img).astype(np.float32)
        a[..., 3] = np.clip(a[..., 3] * k, 0, 255)
        return Image.fromarray(a.astype(np.uint8), 'RGBA')
    out = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    out = Image.alpha_composite(out, strength(wide, 2.2))
    out = Image.alpha_composite(out, strength(halo, 2.0))
    out = Image.alpha_composite(out, base)
    out = Image.alpha_composite(out, strength(halo, 0.7))
    out = out.resize((w // SS, h // SS), Image.LANCZOS)
    box = out.getbbox()
    out = out.crop(box)
    anchors = {}
    for name, (x, y, z) in m.anchors.items():
        px, py = P(x, y, z)
        anchors[name] = [round(px / SS - box[0], 1), round(py / SS - box[1], 1)]
    return out, anchors


# ───────────── clouds and light ─────────────

def fbm(w, h, seed, scale, tile_x=False):
    """Layered smooth noise as an array (h, w), 0..1; with tile_x it repeats along x."""
    rng = np.random.default_rng(seed)
    out = np.zeros((h, w), np.float32)
    amp, total = 1.0, 0.0
    for octave in range(5):
        gw = max(2, int(w / scale * 2 ** octave))
        gh = max(2, int(h / scale * 2 ** octave))
        grid = rng.random((gh + 1, gw + 1)).astype(np.float32)
        if tile_x:
            grid[:, gw] = grid[:, 0]
        img = Image.fromarray((grid * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC)
        out += np.asarray(img).astype(np.float32) / 255.0 * amp
        total += amp
        amp *= 0.5
    return out / total


def cloud(w, h, seed, sea=False):
    """A bank of dusk cloud: lit peach from the upper right, plum in its shadow. A „sea” repeats along x."""
    n = fbm(w, h, seed, 96, tile_x=sea)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    if sea:
        # the two ends must meet: near the edges the noise gives way to itself moved by half its width
        edge = np.abs(xx / (w - 1) - 0.5) * 2
        edge = np.clip((edge - 0.6) / 0.4, 0, 1)
        n = n * (1 - edge) + np.roll(n, w // 2, axis=1) * edge
        env = 1.7 * np.tanh(np.clip((yy / h - 0.12) * 2.6, 0, None) / 1.7)   # thicker towards the bottom, closed at the very bottom
        env = env * (0.86 + 0.14 * np.sin(xx / w * 2 * math.pi * 2 + 1.0))
    else:
        ex = (xx - w / 2) / (w / 2)
        ey = (yy - h * 0.58) / (h * 0.42)
        env = np.clip(1 - (ex * ex + ey * ey), 0, 1)
        env = env * np.clip((h * 0.92 - yy) / (h * 0.18), 0, 1)    # a flatter underside
    dens = n * 0.75 + env * 0.75 - 0.62
    alpha = np.clip(dens * 3.2, 0, 1)
    alpha = alpha * alpha * (3 - 2 * alpha)
    # light: the density falls towards the upper right → that side is lit
    shift = np.roll(np.roll(dens, 7, axis=0), -7, axis=1)
    lit = np.clip((dens - shift) * 5 + 0.42, 0, 1)
    lit = lit * np.clip(1.25 - yy / h, 0.25, 1)
    dark, mid, high = np.array([46, 28, 44]), np.array([150, 82, 60]), np.array([255, 190, 124])
    t = lit[..., None]
    rgb = np.where(t < 0.5, dark + (mid - dark) * (t * 2), mid + (high - mid) * ((t - 0.5) * 2))
    img = np.dstack([rgb, alpha[..., None] * 255]).astype(np.uint8)
    out = Image.fromarray(img, 'RGBA')
    return out.filter(ImageFilter.GaussianBlur(1.2))


def shaft(size):
    """A soft ray of light: bright at the lower right corner (the sun), fading out towards the upper left."""
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    along = ((size - xx) + (size - yy)) / (2 * size)   # 0 at the lower right, 1 at the upper left
    across = (xx - yy) / size                          # 0 on the diagonal
    width = 0.05 + 0.16 * along                        # it widens on its way
    a = np.exp(-(across / width) ** 2) * np.clip(along * 9, 0, 1) * np.clip((1 - along) * 1.5, 0, 1) ** 1.6
    img = np.dstack([np.full_like(a, 255), np.full_like(a, 255), np.full_like(a, 255), a * 255]).astype(np.uint8)
    return Image.fromarray(img, 'RGBA')


# ───────────── the atlas ─────────────

def main():
    pieces = []   # name, image, anchors

    def add(name, model, **kw):
        img, anchors = render(model, **kw)
        pieces.append((name, img, anchors))

    add('forge', forge_island(), size=1.5)
    add('isle_tree', tree_island(), haze_depth=9)
    add('isle_tower', tower_island(), haze_depth=9)
    add('isle_crystal', crystal_island(), haze_depth=8)
    add('rock_a', rock(41, 3, 5), haze_depth=6)
    add('rock_b', rock(47, 2, 4), haze_depth=5)
    add('hammer', hammer(), size=1.1)
    pieces.append(('cloud_a', cloud(420, 170, 5), {}))
    pieces.append(('cloud_b', cloud(300, 120, 9), {}))
    pieces.append(('sea', cloud(512, 150, 13, sea=True), {}))
    pieces.append(('shaft', shaft(220), {}))

    atlas = Image.new('RGBA', (ATLAS, ATLAS), (0, 0, 0, 0))
    index = {}
    x = y = row = 0
    gap = 4
    for name, img, anchors in sorted(pieces, key=lambda p: -p[1].height):
        if x + img.width + gap > ATLAS:
            x, y, row = 0, y + row + gap, 0
        if y + img.height > ATLAS:
            raise SystemExit('the atlas is full: ' + name)
        atlas.paste(img, (x, y))
        index[name] = {'x': x, 'y': y, 'w': img.width, 'h': img.height}
        for key, at in anchors.items():
            index[name][key] = at
        x += img.width + gap
        row = max(row, img.height)
    atlas.save(os.path.join(ASSETS, 'textures', 'scene.png'), optimize=True)
    with open(os.path.join(ASSETS, 'textures', 'scene.png.mcmeta'), 'w') as f:
        f.write('{"texture":{"blur":true,"clamp":true}}\n')
    with open(os.path.join(ASSETS, 'scene.json'), 'w') as f:
        json.dump({'width': ATLAS, 'height': ATLAS, 'pieces': index}, f, separators=(',', ':'))
        f.write('\n')
    for name in sorted(index):
        print(name, index[name])
    print('used height', y + row, 'of', ATLAS, '·', os.path.getsize(os.path.join(ASSETS, 'textures', 'scene.png')) // 1024, 'KB')


if __name__ == '__main__':
    main()
