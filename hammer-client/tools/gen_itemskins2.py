"""The item skins of the Sklep made anew (30 December, the owner: „żeby naprawdę widać, że jest to takie profesjonalne”): the six looks
that were there – Hammer, Ognisty, Lodowy, Neonowy, Szmaragdowy, Kosmiczny – drawn again under their old ids, and four new ones:
Wampirzy, Sakura, Smoczy, Kościany. Every look has a shape of its own for each of the six kinds, not one shape in other colours.

The same data as the seasons' ones (gen_season_items.py): sword, pickaxe, axe and bow are pictures of 64 × 64 pixels over the very
square the first ones filled (the grip on the same diagonal, the tip in the same corner; the bow with its three steps of
pulling), the shield and the trident are models of boxes with four texels to a pixel, in the size of the game's own.

    skins(slots)      every skin in the shape of gen_itemskins.build() – what the generator takes
    themes()          the looks in the shape of the entries of tools/itemskins.json (names only)
    python3 tools/gen_itemskins2.py out.png [--look fire,ice] [--slot sword,bow] [--frames] [--back] [--scale 4]     only to look at them
"""
import math
import sys

import numpy as np
from PIL import Image

import gen_itemskins3d as solid
import season_kit as K
from season_kit import ramp, spline

TAU = math.tau
R = math.sqrt(0.5)

# ───────────────────────────── materials ─────────────────────────────
STEEL = ramp('#0b0d12', '#171b23', '#272d38', '#3d4553', '#5d687b', '#8c98ae', '#c6d0e2', '#ffffff')
GOLD = ramp('#3a1a06', '#6a340a', '#a05a12', '#d08a22', '#f2b73e', '#ffd973', '#fff6c8')
LAVA = ramp('#5a1004', '#a62406', '#e24a0a', '#ff7d14', '#ffb02e', '#ffdd6a', '#fffad0')
LEATHER = ramp('#1c0e09', '#2f1810', '#482718', '#633823', '#804c30', '#a26843', '#c68a5e')
WHITE = ramp('#ffffff', '#ffffff')

# the looks: names as they stood (tools/itemskins.json), how a shadow colours them, how they move
LOOKS = {
    'hammer': {'name': 'Hammer', 'nameEn': 'Hammer', 'full': '{Slot} Hammer', 'fullEn': 'Hammer {slot}', 'frames': 6, 'frametime': 4, 'tint': (1.0, 1.25, 1.5)},
}
FLAT = {}      # look → { slot: painter(p, t[, state]) }
FRONTS = {}    # look → painter(t) → Face
TRIDENTS = {}  # look → builder(bench)
SLOTS = ('sword', 'pickaxe', 'axe', 'bow', 'rod', 'shield', 'trident')


class Pic(K.Pic):
    """season_kit's picture with the light where everything here has it: from the upper left; and an outline in the
    colour of the thing itself – nearly black in its shadow, a little lighter where the light falls on it."""

    def relief(self, m, mat, v=0.52, bevel=0.6, light=(0.55, 0.84), line=0.0, **more):
        super().relief(m, mat, v, bevel, light=light, **more)
        if line:
            e = self.edge(m)
            lit = e & (self.shift(~m, 1, 0) | self.shift(~m, 0, 1)) & ~(self.shift(~m, -1, 0) | self.shift(~m, 0, -1))
            dark, soft = mat[0] * 0.6, mat[min(len(mat) - 1, 1 + len(mat) // 4)]
            self._over(e, dark * line + soft * (1 - line), 1.0)
            self._over(lit, dark * (line * 0.55) + soft * (1 - line * 0.55), 1.0)
        return self


# ───────────────────────────── the frame of a flat item ─────────────────────────────
WARP = [0.0, 0.0, 1.0]   # a head moved down, its ends bent back, narrower – so it stays in the picture


def P(u, v=0.0):
    """A point of an item that lies across its picture: u – how far up from the lower left corner, v – to its right side."""
    u, v = u - WARP[0] - WARP[1] * v * v, v * WARP[2]
    return 0.9 + R * (u + v), 15.1 - R * (u - v)


def L(*uv):
    return [P(u, v) for u, v in uv]


def head_(shift=0.0, bend=0.0, narrow=1.0):
    WARP[:] = [shift, bend, narrow]


def mir(pts):
    return [(u, -v) for u, v in pts]


def both(half):
    """A shape that is the same on both sides of the shaft: its right half from the bottom to the top."""
    return L(*half, *mir(half)[::-1])


def fields(p):
    """u and v of every pixel."""
    return (p.x - 0.9) * R - (p.y - 15.1) * R, (p.x - 0.9) * R + (p.y - 15.1) * R


def local(cx, cy, deg=0.0, s=1.0, flip=1):
    """A little frame of its own at (cx, cy) of the picture: x to its right, y down, turned by deg (clockwise), flip −1 mirrors x."""
    c, q = math.cos(math.radians(deg)) * s, math.sin(math.radians(deg)) * s

    def at(*pts):
        out = [(cx + x * flip * c - y * q, cy + x * flip * q + y * c) for x, y in pts]
        return out if len(out) > 1 else out[0]
    return at


# ───────────────────────────── fields that move in a circle ─────────────────────────────
def lumps(x, y, seed=0, octaves=2):
    """Soft noise 0…1 at any place, one lump a unit."""
    out, amp, total = np.zeros_like(x, float), 1.0, 0.0
    for o in range(octaves):
        r = np.random.RandomState(seed * 131 + o * 17 + 5).uniform(0, 1, (64, 64))
        fx, fy = x * 2 ** o + 100, y * 2 ** o + 100
        ix, iy = np.floor(fx).astype(int), np.floor(fy).astype(int)
        tx, ty = K.smooth(fx - ix), K.smooth(fy - iy)
        g = lambda j, i: r[(iy + j) % 64, (ix + i) % 64]  # noqa: E731, B023
        out += amp * ((g(0, 0) * (1 - tx) + g(0, 1) * tx) * (1 - ty) + (g(1, 0) * (1 - tx) + g(1, 1) * tx) * ty)
        total += amp
        amp *= 0.5
    return np.clip((out / total - 0.5) * 1.5 + 0.5, 0, 1)


def drift(x, y, t, dx, dy, seed=0, octaves=2):
    """The same noise carried away by (dx, dy) while t runs once round – its end meets its beginning."""
    a, b = lumps(x - dx * t, y - dy * t, seed, octaves), lumps(x - dx * (t - 1), y - dy * (t - 1), seed, octaves)
    return np.clip(0.5 + ((a - 0.5) * (1 - t) + (b - 0.5) * t) / math.hypot(t, 1 - t), 0, 1)


def wave(x, t):
    return 0.5 + 0.5 * np.sin(TAU * (x - t))


# ───────────────────────────── parts of a flat item ─────────────────────────────
def handle(p, u0, u1, w, mat, step=0.95, rings=(), trim=GOLD, style='wrap', v=0.5):
    """A grip from u0 to u1: wound with a strap, or bound in diamonds like a katana's."""
    U, V = fields(p)
    m = p.poly(L((u0, -w / 2), (u1, -w / 2), (u1, w / 2), (u0, w / 2)))
    if style == 'wrap':
        tex = 0.27 * np.sin(TAU * (U + V * 0.8) / step)
    else:
        tex = np.where(np.abs(((U / step) % 1) - 0.5) * 2 + np.abs(V) / (w / 2) * 0.9 < 0.95, 0.30, -0.16)
    p.relief(m, mat, v, w * 0.4, line=0.65, tex=tex, drop=0.4)
    for u in rings:
        band(p, u, w * 1.34, trim)
    return m


def band(p, u, w, mat, h=0.66, v=0.62):
    m = p.poly(L((u - h / 2, -w / 2), (u + h / 2, -w / 2), (u + h / 2, w / 2), (u - h / 2, w / 2)))
    p.relief(m, mat, v, 0.3, line=0.55)
    return m


def shaft(p, mat, u0=0.9, u1=16.0, w=1.05, rings=(1.4, 5.2, 9.6), trim=GOLD, wrap=None, step=0.95, grain=0.3, v=0.5, style='wrap'):
    """The long handle of a pickaxe or an axe, wound where it is held."""
    U, V = fields(p)
    m = p.poly(L((u0, -w / 2), (u1, -w / 2), (u1, w / 2), (u0, w / 2)))
    p.relief(m, mat, v, w * 0.45, line=0.6, tex=(lumps(U / 1.6, V / 0.4, 3) - 0.5) * grain, drop=0.4)
    handle(p, 1.7, 5.0, w * 1.08, wrap if wrap is not None else mat, step, (), trim, style)
    for u in rings:
        band(p, u, w * 1.45, trim, 0.78)
    return m


def knob(p, u, r, mat, core=None, t=0.0, halo=0.5):
    """The end of a grip: a ball of metal, a stone in it."""
    p.relief(p.ell(*P(u), r), mat, 0.6, r * 0.6, line=0.55)
    if core is not None:
        p.light(p.ell(*P(u), r * 0.52), core, 0.55 + 0.35 * math.sin(TAU * t), halo=halo)


def blade(p, left, right, mat, v=0.52, face=0.13, bevel=0.75, amp=0.5, tex=0.0, lit=0.98, mid=0.0, line=0.55, drop=0.0, dark=None):
    """A blade: two faces that meet in its middle, the left one in the light, a bright cutting edge. left / right: (u, v) from the guard to the tip."""
    U, V = fields(p)
    m = p.poly(L(*left, *right[::-1]))
    p.relief(m, mat, v, bevel, amp=amp, line=line, tex=np.where(V < mid, face, -face) + tex, drop=drop)
    e = p.edge(m)
    p.fill(e & (V < mid), mat, lit, 0)
    if dark is not None:
        p.fill(e & (V >= mid), mat, dark, 0)
    return m


def crack(p, m, pts, mat, t, w=0.34, seed=1, twigs=(), halo=0.6, base=0.42):
    """A glowing crack along a line, with twigs ((where 0…1, (du, dv)), …); the light in it runs outwards."""
    U, V = fields(p)
    line_ = L(*pts)
    c = p.line(line_, w, w * 0.6)
    for at, (du, dv) in twigs:
        x = at * (len(pts) - 1)
        a, b, q = pts[int(x)], pts[min(len(pts) - 1, int(x) + 1)], x - int(x)
        o = (a[0] + (b[0] - a[0]) * q, a[1] + (b[1] - a[1]) * q)
        c |= p.line(L(o, (o[0] + du * 0.5, o[1] + dv * 0.62), (o[0] + du, o[1] + dv)), w * 0.8, w * 0.35)
    c &= m
    p._over(p.grow(c, 1) & m & ~c, mat[0] * 0.45, 0.75)
    p.light(c, mat, base + 0.52 * wave(U / 7 + lumps(U, V, seed) * 0.5, t), halo=halo)
    return c


def crystal(p, a, b, w, mat, v=0.52, bulge=0.4, core=None, t=0.0, ph=0.0, drop=0.45, line=0.6, picture=False):
    """A cut crystal between two points (of the diagonal frame, or of the picture itself); a light may run in it."""
    (bx, by), (tx, ty) = (a, b) if picture else (P(*a), P(*b))
    ln = math.hypot(tx - bx, ty - by)
    ux, uy = (tx - bx) / ln, (ty - by) / ln
    at = lambda f, o: (bx + ux * ln * f - uy * o, by + uy * ln * f + ux * o)  # noqa: E731
    pts = [at(0, -w * 0.32), at(bulge, -w * 0.5), at(0.82, -w * 0.36), at(1, 0), at(0.82, w * 0.36), at(bulge, w * 0.5), at(0, w * 0.32)]
    m = K.shard(p, pts, mat, ((bx, by), (tx, ty)), v=v, line=line, drop=drop)
    if core is not None:
        s, d, _ = K.along(p, m, [(bx, by), (tx, ty)])
        c = m & (np.abs(d) < w * 0.17) & (s > 0.06) & (s < 0.88)
        p.light(c, core, 0.38 + 0.58 * np.clip(np.sin(TAU * (s * 0.8 - t + ph)), 0, 1))
    return m


def glint(p, x, y, r, t, ph=0.0, mat=WHITE, m=None):
    """A sparkle that comes and goes on what is there (never past its outline)."""
    k = max(0.0, math.cos(TAU * (t - ph))) ** 1.5
    if k < 0.12:
        return
    d = np.abs(p.x - x), np.abs(p.y - y)
    s = r * (0.35 + 0.65 * k)
    q = ((d[0] < 0.15) & (d[1] < s) | (d[1] < 0.15) & (d[0] < s) | (d[0] + d[1] < s * 0.42)) & (p.a > 0.5)
    p.light(q if m is None else q & m, mat, 0.95, halo=0.35 * k)


# ───────────────────────────── the bow ─────────────────────────────
# how far it is pulled: where the string is held (down to the right) and how far its ends come in – as the seasons' bows
PULL = {'idle': (0.0, 0.0), 'pulling_0': (2.2, 0.25), 'pulling_1': (4.0, 0.55), 'pulling_2': (5.6, 0.95)}


def Q(a, b):
    """A bow's own frame: b along the string (1 … −1, the upper end first), a – away from it, towards what is aimed at (up left)."""
    x0, y0 = 8.85 - a * R * 0.86, 8.85 - a * R * 0.86
    return x0 + b * 8.3 * R, y0 - b * 8.3 * R


def bow_line(bend, deep=5.0, curl=0.2):
    end = 0.98 - 0.05 * bend        # pulled, its ends come in – and stay in the picture
    return spline([Q(curl - bend, end), Q(2.1 - bend * 0.5, 0.80), Q(deep - 0.7, 0.48), Q(deep, 0.16), Q(deep, -0.16), Q(deep - 0.7, -0.48), Q(2.1 - bend * 0.5, -0.80), Q(curl - bend, -end)], n=8)


def string(p, state, mat, t, w=0.26, curl=0.3, ends=None):
    pull, bend = PULL[state]
    nock = Q(-pull, 0.0)
    a, b = ends or (Q(curl - bend, 0.955 - 0.05 * bend), Q(curl - bend, 0.05 * bend - 0.955))
    if state == 'idle':       # not pulled it runs straight, wherever it is tied
        nock = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
    m = p.line([a, nock, b], w)
    p.light(m, mat, 0.72 + 0.2 * np.sin(TAU * ((p.x - p.y) / 9 - t)))
    return nock


def on_arrow(tip):
    """An arrow's own frame: a – forwards from its tip, b – to its side."""
    return lambda a, b: (tip[0] - R * a - R * b, tip[1] - R * a + R * b)


def arrow(p, state, nock, head, fletch, mat, t, shape=((1.5, 0), (-0.7, 1.0), (-0.2, 0), (-0.7, -1.0)), glows=True):
    """The arrow on a pulled bow: its shaft, its head (a shape round its tip), its feathers."""
    if state == 'idle':
        return None
    tip = Q(12.4 - PULL[state][0], 0)
    p.relief(p.line([nock, tip], 0.42), mat, 0.6, 0.2, line=0.5, drop=0.3)
    at = on_arrow(tip)
    h = p.poly([at(*q) for q in shape])
    if glows:
        p.light(h, head, 0.95 - np.hypot(p.x - at(1.2, 0)[0], p.y - at(1.2, 0)[1]) * 0.24, halo=0.5)
    else:
        p.relief(h, head, 0.62, 0.4, amp=0.5, line=0.55)
    b = on_arrow(nock)
    for s in (-1, 1):
        p.relief(p.poly([b(0.4, 0.1 * s), b(1.1, 0.85 * s), b(2.7, 0.85 * s), b(2.1, 0.1 * s)]), fletch, 0.62, 0.3, line=0.55, drop=0.3)
    return tip


def limbs(line_):
    """The two limbs of a bow, each from the grip to its end: (side, points)."""
    n = len(line_)
    return (1, line_[n // 2::-1]), (-1, line_[n // 2:])


def walk(line_, f):
    """The point at f (0…1) of a line and the way it runs there."""
    x = max(0.0, min(0.9999, f)) * (len(line_) - 1)
    a, b, q = line_[int(x)], line_[int(x) + 1], x - int(x)
    ln = math.hypot(b[0] - a[0], b[1] - a[1]) or 1
    return (a[0] + (b[0] - a[0]) * q, a[1] + (b[1] - a[1]) * q), ((b[0] - a[0]) / ln, (b[1] - a[1]) / ln)


def bow_grip(p, mat, w=1.45, a=5.0, b=0.21, style='wrap'):
    s = (p.x - p.y) / 1.1
    tex = 0.24 * np.sin(TAU * s) if style == 'wrap' else np.where(np.abs((s * 0.8 % 1) - 0.5) < 0.24, 0.28, -0.14)
    p.relief(p.line([Q(a, b), Q(a, -b)], w), mat, 0.52, 0.6, line=0.6, tex=tex)


# ───────────────────────────── the shield: a front painted as one picture, its boxes cut out of it ─────────────────────────────
class fine:
    """gen_itemskins3d at four texels a pixel."""

    def __enter__(self):
        self.old = solid.D, solid.SHEET
        solid.D, solid.SHEET = 4, 128

    def __exit__(self, *_):
        solid.D, solid.SHEET = self.old


class Face:
    """A shield's front: its picture (12 × 22), its outline, and what stands out of it: [(mask, how far – 2 is the plate), …]."""

    def __init__(self, seed, shape=None):
        self.p = Pic(12, 22, 4, seed=seed)
        self.shape = self.p.all if shape is None else self.p.poly(shape)
        self.high = []

    def up(self, m, z):
        self.high.append((m, z))


CELL = 2                                          # the grid the boxes are cut on, in texels
LEVELS = (2.35, 2.65, 2.95, 3.25, 3.55, 3.8)     # how far a piece may stand out: only these, so pieces of one height are cut as one


def cells(m):
    """A mask on the grid of the boxes."""
    h, w = m.shape[0] // CELL, m.shape[1] // CELL
    return m[:h * CELL, :w * CELL].reshape(h, CELL, w, CELL).mean((1, 3)) >= 0.5


def blocks(g):
    """Cells cut into rectangles: (x0, y0, x1, y1), as few as a greedy cut finds."""
    g = g.copy()
    h, w = g.shape
    out = []
    while g.any():
        best = None
        run = np.zeros(w, int)
        for y in range(h):
            run = np.where(g[y], run + 1, 0)
            for x in range(w):
                low = run[x]
                for x1 in range(x, w):
                    low = min(low, run[x1])
                    if not low:
                        break
                    size = low * (x1 - x + 1)
                    if best is None or size > best[0]:
                        best = size, x, y - low + 1, x1 + 1, y + 1
        _, x0, y0, x1, y1 = best
        g[y0:y1, x0:x1] = False
        out.append((x0, y0, x1, y1))
    return out


def as_art(p, mask=None, glow=False):
    a = solid.Art(p.W, p.H)
    a.a = p.glow_array() if glow else p.array()
    a.a[..., 3] = np.where((a.a[..., 3] > 100) & (True if mask is None else mask), 255, 0)
    return a


def rim(p, shape, mat, w=1.0, v=0.56, bevel=0.45, line=0.55, shadow=0.55):
    """The metal edge along the outline, the field lying lower."""
    d = p.inside(np.pad(shape, 1)[1:-1, 1:-1]) if not shape.all() else np.minimum(np.minimum(p.x, p.w - p.x), np.minimum(p.y, p.h - p.y))
    q = np.pad(shape, 2)
    d = np.minimum(d, K.ndi.distance_transform_edt(q)[2:-2, 2:-2] / p.k)
    e = shape & (d <= w + 0.01)
    p.shade(np.clip(K.ndi.gaussian_filter(e.astype(float), 3) * 1.3, 0, 1) * (shape & ~e), shadow)
    # (as a piece of its own: outside the outline there is nothing, so its outer edge is rounded too)
    f = Pic(p.w + 2, p.h + 2, p.k, seed=p.seed)
    big = np.pad(e, p.k)
    f.relief(big, mat, v, bevel, line=line, drop=0)
    k = p.k
    p._over(e, f.rgb[k:-k, k:-k], 1.0)
    p.g[e] = 0
    return e


def shield(look):
    th = LOOKS[look]
    K.Pic.tint = th['tint']
    n = th['frames']
    faces = [FRONTS[look](f / n) for f in range(n)]
    # how high every cell stands: 0 – nothing there, 2 – the plate, more – what stands out of it
    high = np.where(cells(faces[0].shape), 2.0, 0.0)
    for m, z in faces[0].high:
        m = cells(m & faces[0].shape) & (high > 0)
        ids, k = K.ndi.label(m)
        for i in range(1, k + 1):      # (crumbs of a cell or two are not worth a box)
            if (ids == i).sum() < 3:
                m &= ids != i
        high = np.where(m, np.maximum(high, min(LEVELS, key=lambda q: abs(q - z))), high)
    grid = np.kron(high > 0, np.ones((CELL, CELL), bool))
    for f in faces:
        thin = grid & (f.p.a < 0.5)
        if thin.any():
            near = K.ndi.distance_transform_edt(f.p.a < 0.5, return_distances=False, return_indices=True)
            f.p.rgb[thin] = f.p.rgb[near[0][thin], near[1][thin]]
            f.p.a[thin] = 1
    keep = np.min([f.p.g[..., 3] for f in faces], 0) > 90      # what shines keeps one outline in every frame
    keep &= grid
    arts = []
    for f in faces:
        a = solid.Art(f.p.W, f.p.H)
        a.a[keep] = np.dstack([np.clip(f.p.rgb, 0, 255), np.full(f.p.a.shape, 255.0)])[keep].round().astype(np.uint8)
        arts.append(a)
    s = solid.Skin(n)
    fw, fh = 48, 88
    s.paste('main', [as_art(f.p, grid) for f in faces], 0, 0)
    backs = [BACKS[look](grid[:, ::-1], f / n) for f in range(n)]
    leather = backs[0][1]
    s.paste('main', [as_art(q[0], grid[:, ::-1]) for q in backs], fw, 0)
    g = Pic(6, 6, 4, seed=43)
    K.hide(g, g.all, leather, 0.5, 4, drop=0)
    g.fill(g.all, leather, 0.46 + 0.28 * np.sin(TAU * (g.x + g.y) / 1.5), 0.3)
    s.paste('main', as_art(g), 0, fh)
    s.paste('glow', arts, 0, 0)
    tall = np.pad(high, 1)
    low = 1.0
    for z in (2.0,) + tuple(q for q in LEVELS if (high == q).any()):
        for cx0, cy0, cx1, cy1 in blocks(high >= z):
            x0, y0, x1, y1 = cx0 * CELL, cy0 * CELL, cx1 * CELL, cy1 * CELL
            a, b = [x0 / 4 - 6, 11 - y1 / 4, low], [x1 / 4 - 6, 11 - y0 / 4, z]
            seen = high[cy0:cy1, cx0:cx1] == z
            # only the sides one can see: not those against a neighbour as high, not a top that lies under something
            sides = {'west': ((x0, y0, x0 + 1, y1), tall[cy0 + 1:cy1 + 1, cx0]), 'east': ((x1 - 1, y0, x1, y1), tall[cy0 + 1:cy1 + 1, cx1 + 1]),
                     'up': ((x0, y0, x1, y0 + 1), tall[cy0, cx0 + 1:cx1 + 1]), 'down': ((x0, y1 - 1, x1, y1), tall[cy1 + 1, cx0 + 1:cx1 + 1])}
            sides = {k: uv for k, (uv, next_) in sides.items() if (next_ < z).any()}
            if seen.any():
                sides['south'] = (x0, y0, x1, y1)
            if z == 2.0:
                sides['north'] = (2 * fw - x1, y0, 2 * fw - x0, y1)
            if sides:
                s.box(a, b, sides)
            if (keep[y0:y1, x0:x1] & np.kron(seen, np.ones((CELL, CELL), bool))).any():
                s.box([a[0], a[1], z + 0.02], [b[0], b[1], z + 0.02], {'south': ('glow', x0, y0, x1, y1)}, glow=True)
        low = z
    side = (0, fh, 24, fh + 24)
    s.box([-1, -3, -5], [1, 3, 1], {'west': side, 'east': side, 'north': (0, fh, 8, fh + 24), 'up': (0, fh, 8, fh + 24), 'down': (0, fh, 8, fh + 24)})
    return s


def boards(shape, plank, strap, trim, seed=41, wide=2.1, rivet=None, after=None):
    """The side towards its bearer: boards, two straps, the edge round them. → (picture, the strap's material)."""
    p = Pic(12, 22, 4, seed=seed)
    for i in range(int(12 / wide) + 1):
        x = 0.8 + i * wide
        p.relief(p.rect(x, -1, x + wide - 0.05, 23), plank, 0.42 + 0.05 * (i % 2), 0.3, line=0.5, tex=(p.noise(0.6, i, 3, sy=6) - 0.5) * 0.3, drop=0)
    if after:
        after(p)
    for y in (4.6, 15.6):
        K.hide(p, p.rect(0.8, y, 11.2, y + 1.9), strap, 0.52, 3)
        K.rivets(p, [(2.2, y + 0.95), (9.8, y + 0.95)], trim if rivet is None else rivet, 0.42)
    rim(p, shape, trim, 0.9, 0.54)
    return p, strap


BACKS = {}


# ───────────────────────────── the trident ─────────────────────────────
class Bench(solid.Bench):
    """gen_itemskins3d's bench with the paint box of the seasons."""

    def __init__(self, frames, seed=0):
        super().__init__(frames)
        self.seed = seed

    def part(self, x0, y0, z0, x1, y1, z1, paint, glow=False, turn=None, mirror=False):
        super().part(round(x0, 3), round(y0, 3), round(z0, 3), round(x1, 3), round(y1, 3), round(z1, 3), paint, glow, turn, mirror)


def mat(m, v=0.5, bevel=0.35, tex=0.10, line=0.4, then=None):
    """A face of the model in one material, its edges cut off; then(pic, side, time): what is painted on it after."""
    def paint(a, time, side):
        p = Pic(a.w / 4, a.h / 4, 4, seed=a.w + a.h)
        d = np.minimum(np.minimum(p.x, p.w - p.x), np.minimum(p.y, p.h - p.y))
        b = min(bevel, p.w / 2, p.h / 2)
        near = np.where(d < b, 1 - d / b, 0)
        up = np.where((p.y <= d + 0.01) | (p.x <= d + 0.01), 1.0, -1.0)
        p.fill(p.all, m, v + {'front': 0.04, 'side': -0.05, 'end': 0.16}[side] + 0.40 * near * up + tex * (p.noise(1.2, a.w + a.h, 2) - 0.5) * 2)
        if line:
            p._over(p.edge_all() & (up < 0), m[0] * 0.6, line)
        if then:
            then(p, side, time)
        a.a[:] = p.array()[:a.h, :a.w]
        a.a[..., 3] = 255
    return paint


def lamp(m, v=0.92, speed=1):
    """A face that shines."""
    def paint(a, time, side):
        p = Pic(a.w / 4, a.h / 4, 4, seed=a.w * 7 + a.h)
        r = np.hypot((p.x / p.w - 0.5) * 1.5, (p.y / p.h - 0.5) * 1.2)
        p.fill(p.all, m, v - 0.42 * r + 0.16 * np.sin(TAU * (speed * time - p.y / 4)), 0.3)
        a.a[:] = p.array()[:a.h, :a.w]
        a.a[..., 3] = 255
    return paint


def wound(m, step=0.95, style='wrap', v=0.48):
    def then(p, side, time):
        if style == 'wrap':
            p.fill(p.all, m, v + 0.30 * np.sin(TAU * (p.y + p.x * 0.8) / step), 0.3)
        else:
            p.fill(p.all, m, v + np.where(np.abs(((p.y / step) % 1) - 0.5) * 2 + np.abs(p.x / p.w - 0.5) * 1.8 < 0.95, 0.30, -0.18), 0.3)
    return mat(m, then=then)


def vein(m, w=0.16, tall=1.5, long=5.0):
    def then(p, side, time):
        if side != 'end' and p.h > tall:
            p.fill(np.abs(p.x - p.w / 2) < w, m, 0.45 + 0.45 * np.sin(TAU * (p.y / long + time)) ** 2, 0.2)
    return then


def pole(b, body, grip, trim, stone, rings=(-17.7, -10.05, -5.4)):
    """The shaft every trident has, where the hand and the throw expect it: two lengths, the wound grip, rings, a stone in the butt."""
    b.part(-0.5, -26, -0.5, 0.5, -17, 0.5, body)
    b.part(-0.5, -10, -0.5, 0.5, -3.6, 0.5, body)
    b.part(-0.68, -17, -0.68, 0.68, -10, 0.68, grip)
    for y in rings:
        b.part(-0.95, y, -0.95, 0.95, y + 0.8, 0.95, trim)
    b.part(-0.85, -26.3, -0.85, 0.85, -24.9, 0.85, trim)
    b.part(-0.55, -27, -0.55, 0.55, -26.2, 0.55, stone, glow=True)


def trident(look):
    th = LOOKS[look]
    K.Pic.tint = th['tint']
    b = Bench(th['frames'])
    TRIDENTS[look](b)
    return b.skin


# ───────────────────────────── Hammer: forged steel, gold, the fire of the forge still in it ─────────────────────────────
def slab(p, pts, mat, v=0.52, bevel=0.55, line=0.6, tex=0.0, drop=0.45, amp=0.5):
    """A flat piece of metal of the diagonal frame, brushed a little."""
    U, V = fields(p)
    m = p.poly(L(*pts))
    p.relief(m, mat, v, bevel, amp=amp, line=line, tex=(lumps(U / 0.35, V / 2.2, 7) - 0.5) * 0.12 + tex, drop=drop)
    return m


def ha_sword(p, t):
    U, V = fields(p)
    handle(p, 2.3, 6.2, 1.2, LEATHER, rings=(2.6,))
    # a broad blade, cut on the anvil: a chisel's tip, notches where it was held, a frame of gold in its foot
    half = [(7.6, 1.15), (8.6, 1.15), (9.0, 1.9), (14.9, 1.62), (15.5, 2.05), (17.2, 1.55), (19.8, 0.0)]
    m = blade(p, mir(half), half, STEEL, 0.50, 0.15, 0.6, tex=(lumps(U / 0.35, V / 2.4, 3) - 0.5) * 0.14)
    foot = [(8.8, 1.15), (10.9, 0.95), (12.3, 0.0)]
    p.relief(p.poly(both([(7.7, 0.95)] + foot)), GOLD, 0.60, 0.3, line=0.5, drop=0.3)
    p.relief(p.poly(both([(7.9, 0.45), (9.8, 0.42), (11.2, 0.0)])), STEEL, 0.36, 0.2, line=0.4, drop=0)
    crack(p, p.shrink(m, 2) & (U > 8.6), [(8.4, 0.0), (10.0, 0.22), (11.6, -0.2), (13.2, 0.28), (14.8, -0.22), (16.4, 0.16), (18.0, 0.0)], LAVA, t, 0.52,
          twigs=((0.30, (1.1, 0.95)), (0.46, (1.2, -0.95)), (0.62, (1.1, 0.85)), (0.76, (1.0, -0.8))), halo=0.7)
    # the guard is a hammer lying across: two heads, gold round their necks, fire in the middle
    for s in (-1, 1):
        slab(p, [(6.0, s * 0.6), (8.1, s * 0.6), (8.1, s * 3.0), (6.0, s * 3.0)], STEEL, 0.62)
        slab(p, [(5.6, s * 2.9), (8.5, s * 2.9), (8.7, s * 3.3), (8.7, s * 4.4), (8.3, s * 4.9), (5.8, s * 4.9), (5.4, s * 4.4), (5.4, s * 3.3)], STEEL, 0.56, 0.5)
        slab(p, [(5.75, s * 2.35), (8.35, s * 2.35), (8.35, s * 3.05), (5.75, s * 3.05)], GOLD, 0.60, 0.3)
        p.light(p.line(L((6.4, s * 4.0), (7.7, s * 4.0)), 0.36), LAVA, 0.5 + 0.4 * math.sin(TAU * (t + 0.25 * s)), halo=0.6)
    slab(p, [(5.5, 0.0), (6.4, -1.35), (7.7, -1.35), (8.7, 0.0), (7.7, 1.35), (6.4, 1.35)], GOLD, 0.60, 0.5)
    K.gem_pic(p, p.ell(*P(7.05), 0.78), LAVA, 0.52 + 0.06 * math.sin(TAU * t), lit=True, halo=0.6)
    knob(p, 1.6, 1.12, GOLD, LAVA, t)


def ha_pickaxe(p, t):
    U, V = fields(p)
    shaft(p, LEATHER, u1=15.2)
    head_(1.9, 0.02, 0.97)
    for s in (-1, 1):
        # an arm in facets, drawn out of a square bar into a point
        arm = [(18.0, s * 1.0), (18.1, s * 3.6), (17.2, s * 6.0), (15.2, s * 7.9), (12.3, s * 8.9), (13.7, s * 6.9), (14.9, s * 5.1), (15.3, s * 3.4), (15.3, s * 1.0)]
        m = slab(p, arm, STEEL, 0.50, 0.7, amp=0.55)
        p.fill(m & p.poly(L((18.4, s * 1.0), (18.4, s * 3.7), (17.4, s * 6.2), (15.4, s * 8.2), (14.7, s * 7.4), (16.5, s * 5.6), (17.2, s * 3.4), (17.2, s * 1.0))) & ~p.edge(m), STEEL, 0.70 + (lumps(U, V, 5) - 0.5) * 0.2, 0.3)
        crack(p, p.shrink(m, 1), [(16.6, s * 1.4), (16.5, s * 3.0), (16.1, s * 4.6), (15.0, s * 6.2), (13.7, s * 7.7)], LAVA, t, 0.46, twigs=((0.4, (-0.9, s * 0.5)), (0.65, (1.0, s * 0.7))), halo=0.7)
        slab(p, [(18.5, s * 3.0), (18.3, s * 4.1), (14.9, s * 3.9), (15.0, s * 2.9)], GOLD, 0.60, 0.3)
    # its middle: a hammer's head, gold at both faces
    slab(p, [(14.3, -1.35), (18.6, -1.55), (18.6, 1.55), (14.3, 1.35)], STEEL, 0.50, 0.5)
    slab(p, [(18.0, -1.95), (19.3, -1.75), (19.3, 1.75), (18.0, 1.95)], GOLD, 0.62, 0.4)
    slab(p, [(13.7, -1.6), (14.7, -1.6), (14.7, 1.6), (13.7, 1.6)], GOLD, 0.60, 0.35)
    K.gem_pic(p, p.poly(L((15.3, 0), (16.35, -0.95), (17.4, 0), (16.35, 0.95))), LAVA, 0.52 + 0.06 * math.sin(TAU * t), lit=True, halo=0.6)


def ha_axe(p, t):
    U, V = fields(p)
    shaft(p, LEATHER, u1=14.6)
    head_(2.2, 0.0, 0.90)
    # a bearded blade, its edge still red from the fire
    pts = [(12.8, -0.6), (12.2, -2.4), (9.6, -4.4), (8.4, -6.6), (11.2, -7.6), (14.2, -7.8), (17.0, -7.0), (18.6, -5.2), (17.6, -3.4), (17.0, -0.6)]
    m = slab(p, pts, STEEL, 0.50, 0.8)
    hot = p.poly(L((8.0, -6.0), (9.4, -6.4), (11.6, -6.7), (14.2, -6.85), (16.6, -6.15), (18.0, -4.6), (19.4, -4.6), (18.0, -7.8), (14.0, -9.0), (8.0, -8.4))) & m
    p.light(hot, LAVA, np.clip(0.30 + 0.62 * p.shrink(hot, 1) + 0.22 * (wave(U / 6, t) - 0.5), 0.12, 0.98), halo=0.65)
    p.light(p.edge(m) & hot, LAVA, 0.86 + 0.12 * wave(U / 6, t))
    p._over(p.poly(L((9.0, -5.75), (11.4, -6.25), (14.2, -6.4), (16.4, -5.7), (17.7, -4.2), (17.5, -4.0), (16.2, -5.4), (14.2, -6.05), (11.4, -5.9), (9.3, -5.45))) & m, STEEL[0], 0.7)
    slab(p, [(13.0, -1.0), (13.4, -3.6), (14.9, -4.9), (16.2, -3.6), (16.7, -1.0)], GOLD, 0.58, 0.35)
    slab(p, [(13.7, -1.0), (14.0, -3.2), (14.9, -4.1), (15.7, -3.2), (16.0, -1.0)], STEEL, 0.40, 0.25, drop=0)
    crack(p, m, [(14.8, -1.6), (14.7, -2.6), (14.95, -3.5)], LAVA, t, 0.42, halo=0.4)
    # behind it a hammer's face
    slab(p, [(13.2, 0.6), (16.5, 0.6), (16.5, 2.9), (13.2, 2.9)], STEEL, 0.66, 0.5)
    slab(p, [(12.5, 2.8), (17.2, 2.8), (17.4, 3.2), (17.4, 4.3), (17.0, 4.7), (12.7, 4.7), (12.3, 4.3), (12.3, 3.2)], STEEL, 0.58, 0.5)
    slab(p, [(12.7, 2.2), (17.0, 2.2), (17.0, 2.9), (12.7, 2.9)], GOLD, 0.60, 0.3)
    slab(p, [(12.4, 0.0), (13.4, -1.45), (16.3, -1.45), (17.3, 0.0), (16.3, 1.45), (13.4, 1.45)], GOLD, 0.60, 0.5)
    K.gem_pic(p, p.ell(*P(14.85), 0.88), LAVA, 0.52 + 0.06 * math.sin(TAU * t), lit=True, halo=0.6)
    slab(p, [(16.6, -0.75), (18.4, -0.75), (19.4, 0.0), (18.4, 0.75), (16.6, 0.75)], GOLD, 0.62, 0.4)


def ha_bow(p, t, state):
    bend = PULL[state][1]
    nock = string(p, state, LAVA, t)
    line_ = bow_line(bend)
    for side, limb in limbs(line_):
        # each limb: a spring of steel with plates bolted on its back, a little hammer at the end
        for f, ln, w in ((0.34, 2.5, 1.8), (0.55, 2.4, 1.7), (0.75, 1.9, 1.4)):
            (x, y), (dx, dy) = walk(limb, f)
            nx, ny = (dy, -dx) if side > 0 else (-dy, dx)
            nx, ny = (nx, ny) if (nx + ny) < 0 else (-nx, -ny)
            q = [(x - dx * w * 0.75, y - dy * w * 0.75), (x - dx * w * 0.35 + nx * ln * 0.8, y - dy * w * 0.35 + ny * ln * 0.8), (x + dx * w * 0.55 + nx * ln, y + dy * w * 0.55 + ny * ln), (x + dx * w * 0.8, y + dy * w * 0.8)]
            p.relief(p.poly(q), GOLD if f == 0.56 else STEEL, 0.58, 0.4, amp=0.5, line=0.6, drop=0.45)
        m = p.line(limb, 1.55, 0.95)
        p.relief(m, STEEL, 0.52, 0.5, amp=0.5, line=0.6)
        s, d, ln = K.along(p, m, limb)
        p.light(m & (np.abs(d) < 0.17) & (s > 0.30) & (s < 0.86), LAVA, 0.40 + 0.55 * wave(s * 1.4, t), halo=0.45)
        (x, y), (dx, dy) = walk(limb, 0.95)
        at = local(x, y, math.degrees(math.atan2(dy, dx)))
        p.relief(p.poly(at((-1.0, -0.62), (0.5, -0.62), (0.5, 0.62), (-1.0, 0.62))), GOLD, 0.62, 0.3, line=0.55)
        p.relief(p.poly(at((-0.35, -1.25), (0.75, -1.25), (0.95, -1.05), (0.95, 1.0), (0.75, 1.2), (-0.35, 1.2))), STEEL, 0.60, 0.4, amp=0.5, line=0.6)
    bow_grip(p, LEATHER, 1.6)
    for b in (0.255, -0.255):
        x, y = Q(4.85, b)
        p.relief(p.poly(K.star_pts(x, y, 1.12, 1.0, 4, a0=0)), GOLD, 0.62, 0.5, line=0.55)
        K.gem_pic(p, p.ell(x, y, 0.52), LAVA, 0.55, lit=True, halo=0.4)
    arrow(p, state, nock, LAVA, GOLD, STEEL, t, ((1.3, -0.7), (1.3, 0.7), (0.9, 1.05), (-0.6, 0.9), (-0.3, 0), (-0.6, -0.9), (0.9, -1.05)))


def ha_front(t):
    f = Face(611, [(1.5, 0), (10.5, 0), (12, 1.5), (12, 14.5), (11, 17.5), (9, 20.5), (7, 22), (5, 22), (3, 20.5), (1, 17.5), (0, 14.5), (0, 1.5)])
    p = f.p
    # plates of steel riveted together, the forge's fire in the cracks between them
    ids, e, own = p.cells(9, 14, 1, 1.3)
    p.relief(p.all, STEEL, 0.42, 0.5, tex=(own - 0.5) * 0.22 + (lumps(p.x / 2.4, p.y / 0.3, 2) - 0.5) * 0.16, drop=0)
    p._over((e < 0.42) & (e >= 0.17), STEEL[0], 0.6)
    p.light(e < 0.17, LAVA, 0.30 + 0.62 * wave(np.hypot(p.x - 6, p.y - 11) / 9, t), halo=0.75)
    for q in ([(4.9, 0), (7.1, 0), (7.1, 8), (4.9, 8)], [(4.9, 14), (7.1, 14), (6.7, 22), (5.3, 22)]):
        p.relief(p.poly(q), GOLD, 0.56, 0.4, line=0.55)
        p.relief(p.poly([(6 + (x - 6) * 0.45, y) for x, y in q]), STEEL, 0.36, 0.25, line=0.4, drop=0)
    K.rivets(p, [(2.3, 2.8), (9.7, 2.8), (2.0, 13.6), (10.0, 13.6), (3.6, 17.4), (8.4, 17.4)], GOLD, 0.46)
    # the medallion: gold, in it the glow of the forge
    d = np.hypot(p.x - 6, p.y - 11.0)
    p.relief(d < 4.75, GOLD, 0.58, 0.6, line=0.6, drop=0.6)
    for a in range(8):
        x, y = 6 + math.cos(a * math.pi / 4 + 0.39) * 4.25, 11.0 + math.sin(a * math.pi / 4 + 0.39) * 4.25
        p.relief(p.ell(x, y, 0.34), GOLD, 0.80, 0.3, line=0.35, drop=0.4)
    p.light(d < 3.75, LAVA, np.clip(0.16 + 0.50 * K.smooth((p.y - 7.6) / 6.0) + 0.24 * (drift(p.x / 1.4, p.y / 1.4, t, 0, -2, 4) - 0.5), 0, 0.999), halo=0.3)
    p._over((d < 3.75) & (d > 3.45), LAVA[0] * 0.5, 0.8)
    f.up(d < 4.75, 2.4)
    # the hammer on it: a head of bright steel with gold round its two faces, a wound handle
    p.shade(p.rect(4.8, 9.0, 7.6, 15.9) & (d < 3.75), 0.45)
    p.relief(p.poly([(5.2, 9.0), (6.8, 9.0), (6.8, 15.2), (5.2, 15.2)]), LEATHER, 0.56, 0.5, line=0.75, tex=0.24 * np.sin(TAU * (p.y + p.x * 0.7) / 1.0), drop=0.6)
    p.relief(p.rect(4.75, 14.5, 7.25, 16.0), GOLD, 0.62, 0.4, line=0.65)
    f.up(p.rect(5.0, 9.0, 7.0, 16.0), 2.8)
    head = p.poly([(2.25, 8.0), (2.6, 7.6), (9.4, 7.6), (9.75, 8.0), (9.75, 10.8), (9.4, 11.2), (2.6, 11.2), (2.25, 10.8)])
    p.relief(head, STEEL, 0.60, 0.7, amp=0.55, line=0.85, drop=0.7, slope=0.12, tex=(lumps(p.x / 2.6, p.y / 0.3, 6) - 0.5) * 0.12)
    p.put(p.edge(head), '#0b0d12', 0.55)
    for x0 in (3.4, 7.7):
        p.relief(p.rect(x0, 7.5, x0 + 0.95, 11.25), GOLD, 0.62, 0.4, line=0.6, drop=0.5)
    K.gem_pic(p, p.poly([(6, 8.1), (7.0, 9.4), (6, 10.7), (5.0, 9.4)]), LAVA, 0.55, lit=True, halo=0.4)
    f.up(p.rect(2.5, 7.5, 9.5, 11.0), 3.2)
    f.up(p.rect(3.5, 7.5, 4.5, 11.0) | p.rect(7.5, 7.5, 8.5, 11.0), 3.45)
    f.up(rim(p, f.shape, GOLD, 1.0), 2.35)
    return f


def ha_trident(b):
    gold, fire = mat(GOLD, 0.58), lamp(LAVA)
    pole(b, mat(STEEL, 0.42, then=vein(LAVA)), wound(LEATHER), gold, fire)
    # the fork is a hammer's head lying across, three chisels grow out of it
    b.part(-1.1, -4.2, -1.0, 1.1, -2.3, 1.0, gold)
    b.part(-2.7, -2.5, -1.1, 2.7, -0.5, 1.1, mat(STEEL, 0.46, 0.5))
    b.part(2.5, -2.8, -1.35, 3.6, -0.2, 1.35, mat(STEEL, 0.60, 0.5), mirror=True)
    b.part(2.05, -2.65, -1.25, 2.55, -0.35, 1.25, gold, mirror=True)
    b.part(-0.9, -2.4, -1.4, 0.9, -0.6, 1.4, fire, glow=True, turn=45)
    b.part(-1.15, -2.65, -1.25, 1.15, -0.35, 1.25, gold)
    for x, y0, y1, top in ((2.35, -0.3, 2.7, 4.2), (0, -0.5, 3.3, 5.0)):
        two = x > 0
        b.part(x - 0.65, y0, -0.55, x + 0.65, y1, 0.55, mat(STEEL, 0.54, 0.4, then=vein(LAVA, 0.2, 1.5, 4.0)), mirror=two)
        b.part(x - 0.9, y1 - 0.9, -0.45, x + 0.9, y1 - 0.2, 0.45, mat(STEEL, 0.66, 0.3), mirror=two)
        b.part(x - 0.4, y1, -0.4, x + 0.4, top - 0.55, 0.4, mat(STEEL, 0.72, 0.3), mirror=two)
        b.part(x - 0.2, top - 0.55, -0.25, x + 0.2, top, 0.25, mat(STEEL, 0.86, 0.2), mirror=two)
        b.part(x - 0.8, y0, -0.7, x + 0.8, y0 + 0.6, 0.7, gold, mirror=two)
    b.part(-0.62, -23.4, -0.62, 0.62, -22.9, 0.62, fire, glow=True)
    b.part(-0.62, -20.4, -0.62, 0.62, -19.9, 0.62, fire, glow=True)
    b.part(-0.62, -7.8, -0.62, 0.62, -7.3, 0.62, fire, glow=True)


FLAT['hammer'] = {'sword': ha_sword, 'pickaxe': ha_pickaxe, 'axe': ha_axe, 'bow': ha_bow}
FRONTS['hammer'] = ha_front
BACKS['hammer'] = lambda shape, t: boards(shape, STEEL, LEATHER, GOLD)
TRIDENTS['hammer'] = ha_trident


# ───────────────────────────── Ognisty: basalt that burns, a blade glowing white in its own flame ─────────────────────────────
FLAME = ramp('#3e0703', '#7c1205', '#bf2a07', '#ee520b', '#ff841a', '#ffb636', '#ffe27a', '#fffbe4')
CHAR = ramp('#0a0706', '#18100e', '#291c18', '#3f2d27', '#5b433a', '#836456', '#b39480')
LOOKS['fire'] = {'name': 'Ognisty', 'nameEn': 'Fire', 'full': 'Ognisty {slot}', 'fullFeminine': 'Ognista {slot}', 'fullEn': 'Fire {slot}', 'frames': 6, 'frametime': 3, 'tint': (1.0, 1.35, 1.7)}


def tongue(base, tip, w, bend=0.25, n=12):
    """The outline of a tongue of fire: round at its foot, bent (to its right, as a share of its length), drawn into a point."""
    (bx, by), (tx, ty) = base, tip
    ln = math.hypot(tx - bx, ty - by) or 1
    ux, uy = (tx - bx) / ln, (ty - by) / ln
    left, right = [], []
    for i in range(n + 1):
        s = i / n
        o = bend * ln * math.sin(s * math.pi) * (1 - 0.35 * s)
        half = w / 2 * (0.80 + 0.35 * math.sin(min(1, s * 2.2) * math.pi / 2)) * (1 - s) ** 0.62
        x, y = bx + ux * ln * s - uy * o, by + uy * ln * s + ux * o
        left.append((x - uy * half, y + ux * half))
        right.append((x + uy * half, y - ux * half))
    return left + right[::-1]


def burn(p, m, t, way=(0.0, -1.0), hot=0.0, mat=None, seed=3, halo=0.0, deep=None, rough=0.42, edge=True):
    """Fire in a fixed outline: hot in its depth, dark red at its edge, running along `way` (picture units a turn: 3)."""
    mat = FLAME if mat is None else mat
    d = p.inside(m)
    top = deep or max(0.3, float(d.max()))
    a, b = p.x * way[1] - p.y * way[0], p.x * way[0] + p.y * way[1]
    n = drift(a / 0.75, b / 1.7, t, 0, 2, seed)
    v = 0.16 + 0.80 * K.smooth(d / top) + hot + rough * (n - 0.5)
    p.light(m, mat, np.clip(v, 0.02, 0.985), halo=halo)
    if edge:
        p.fill(p.edge(m), mat, np.clip(0.06 + 0.42 * n + hot * 0.5, 0, 0.6), 0.2)
    return m


def rock(p, pts, v=0.52, bevel=0.6, line=0.6, drop=0.45, seed=1, picture=False, m=None, mat=None):
    """Burnt stone, chipped."""
    m = p.poly(pts if picture else L(*pts)) if m is None else m
    ids, e, own = p.cells(70, seed)
    p.relief(m, CHAR if mat is None else mat, v, bevel, amp=0.5, line=line, tex=(own - 0.5) * 0.26, drop=drop)
    return m


def fi_sword(p, t):
    U, V = fields(p)
    handle(p, 2.4, 6.2, 1.2, CHAR, rings=(2.7,), trim=CHAR, v=0.44)
    # the flame round the blade: tongues on both sides, never the same height
    m = np.zeros((p.H, p.W), bool)
    for u, v, tu, tv, w, b in ((7.6, 1.0, 12.4, 3.1, 2.3, -0.20), (7.8, -1.0, 11.2, -3.3, 2.2, 0.22), (10.2, -0.9, 14.6, -2.6, 2.1, 0.20), (11.2, 0.9, 15.8, 2.3, 2.0, -0.20), (13.4, -0.6, 17.6, -1.7, 1.7, 0.18), (14.6, 0.5, 18.4, 1.25, 1.5, -0.16), (12.0, 0.0, 19.9, 0.0, 2.6, 0.03)):
        m |= p.poly(tongue(P(u, v), P(tu, tv), w, b))
    m |= p.poly(L((7.0, -1.5), (9.0, -1.7), (14.0, -1.0), (14.0, 1.0), (9.0, 1.7), (7.0, 1.5)))
    burn(p, m, t, (R, -R), seed=5, deep=1.7)
    # the blade itself: white hot, a clean edge
    core = p.poly(both([(7.2, 1.0), (9.0, 0.95), (15.0, 0.62), (18.6, 0.0)]))
    p._over(p.grow(core, 1) & m & ~core, FLAME[2], 0.55)
    p.light(core, FLAME, np.where(V < 0, 0.95, 0.78) - 0.10 * wave(U / 5, t) - 0.22 * np.clip((9.4 - U) / 3, 0, 1))
    p.light(p.line(L((7.4, 0), (17.6, 0)), 0.26) & core, WHITE, 0.9)
    # the guard: two horns of basalt, fire at their points and in their cracks
    for s in (-1, 1):
        burn(p, p.poly(tongue(P(7.3, s * 4.0), P(10.6, s * 5.3), 1.5, -0.2 * s)), t, (R, -R), 0.05, seed=8 + s)
        horn = p.line(L(*spline([(6.5, s * 0.5), (6.0, s * 2.2), (6.4, s * 3.8), (8.2, s * 4.8)], n=8)), 2.0, 0.7)
        rock(p, None, m=horn, seed=3)
        crack(p, horn, [(6.5, s * 1.1), (6.2, s * 2.3), (6.6, s * 3.5), (7.5, s * 4.3)], LAVA, t, 0.36, halo=0.5)
    rock(p, [(5.2, 0), (6.4, -1.5), (8.0, -1.1), (8.7, 0), (8.0, 1.1), (6.4, 1.5)], 0.56)
    K.gem_pic(p, p.poly(L((5.9, 0), (6.9, -0.75), (7.9, 0), (6.9, 0.75))), LAVA, 0.55 + 0.05 * math.sin(TAU * t), lit=True, halo=0.7)
    knob(p, 1.6, 1.12, CHAR, LAVA, t, 0.8)


def fi_pickaxe(p, t):
    U, V = fields(p)
    shaft(p, CHAR, u1=15.0, trim=CHAR, wrap=LEATHER, v=0.42)
    crack(p, p.poly(L((5.6, -0.5), (14, -0.5), (14, 0.5), (5.6, 0.5))), [(5.8, 0.1), (7.6, -0.2), (9.4, 0.2), (11.2, -0.15), (13, 0.1)], LAVA, t, 0.34, halo=0.3)
    head_(2.5, 0.02, 0.95)
    for s in (-1, 1):
        # flames on the back of each arm, blown towards its point
        m = np.zeros((p.H, p.W), bool)
        for u, v, tu, tv, w, b in ((17.0, 1.2, 19.8, 3.4, 2.2, -0.22), (17.0, 2.8, 18.8, 5.6, 2.2, -0.24), (16.4, 4.4, 17.0, 7.6, 2.0, -0.24), (15.2, 5.8, 14.6, 9.0, 1.7, -0.2)):
            m |= p.poly(tongue(P(u, s * v), P(tu, s * tv), w, b * s))
        m |= p.poly(L(*spline([(17.2, s * 0.4), (17.2, s * 2.6), (16.5, s * 4.6), (15.0, s * 6.4), (14.0, s * 5.4), (15.4, s * 2.0), (15.6, s * 0.4)], n=5)))
        burn(p, m, t, (R * (1 if s > 0 else -0.3), -R * (0.3 if s > 0 else 1)), 0.0, seed=11 + s, deep=1.5)
        arm = [(16.9, s * 0.4), (17.0, s * 2.6), (16.2, s * 4.8), (14.6, s * 6.8), (12.0, s * 8.5), (13.5, s * 6.2), (14.5, s * 4.3), (15.0, s * 2.4), (14.9, s * 0.4)]
        a = rock(p, None, m=p.poly(L(*spline(arm[:5], n=5), *spline(arm[4:], n=5))), seed=5)
        crack(p, a, [(16.0, s * 1.2), (15.9, s * 2.7), (15.3, s * 4.4), (14.2, s * 6.0), (13.0, s * 7.4)], LAVA, t, 0.5, twigs=((0.35, (-0.8, s * 0.5)), (0.6, (0.9, s * 0.6))), halo=0.6)
        p.light(a & p.poly(L((13.4, s * 6.6), (14.4, s * 7.2), (12.0, s * 9.0), (11.6, s * 8.2))), FLAME, 0.80 + 0.15 * wave(U / 4, t), halo=0.7)
    burn(p, p.poly(tongue(P(17.4, 0.2), P(20.6, 0.4), 2.2, 0.12)), t, (R, -R), 0.05, seed=15)
    rock(p, [(13.6, 0), (14.6, -1.7), (16.8, -1.8), (18.2, 0), (16.8, 1.8), (14.6, 1.7)], 0.58)
    K.gem_pic(p, p.poly(L((14.5, 0), (15.8, -1.05), (17.2, 0), (15.8, 1.05))), LAVA, 0.55 + 0.05 * math.sin(TAU * t), lit=True, halo=0.7)


def fi_axe(p, t):
    U, V = fields(p)
    shaft(p, CHAR, u1=14.0, trim=CHAR, wrap=LEATHER, v=0.42)
    crack(p, p.poly(L((5.6, -0.5), (13, -0.5), (13, 0.5), (5.6, 0.5))), [(5.8, 0.1), (7.6, -0.2), (9.4, 0.2), (11.2, -0.15), (12.6, 0.1)], LAVA, t, 0.34, halo=0.3)
    head_(2.7, 0.0, 0.88)
    # a blade of fire: long tongues blown back from a white edge
    m = p.poly(L((12.2, -0.4), (11.6, -2.4), (9.0, -4.0), (7.8, -6.6), (11.0, -7.7), (14.0, -7.8), (16.6, -7.0), (18.4, -5.2), (17.4, -3.0), (17.0, -0.4)))
    for u, v, tu, tv, w, b in ((17.2, -3.4, 20.3, -3.6, 2.4, -0.18), (17.2, -1.6, 19.8, -0.6, 2.0, -0.12), (10.6, -3.6, 7.2, -3.4, 2.2, -0.2), (12.2, -2.2, 9.6, -1.4, 1.7, -0.15)):
        m |= p.poly(tongue(P(u, v), P(tu, tv), w, b))
    burn(p, m, t, (R, -R), seed=21, deep=2.6, rough=0.55)
    q = np.clip((-V - 1.2) / 5.6, 0, 1)
    p.light(p.shrink(m, 1), FLAME, np.clip(0.18 + 0.62 * q ** 1.3 + 0.46 * (drift(U / 0.9, V / 2.2, t, 0, -2, 9) - 0.5), 0.05, 0.98))
    edge = p.poly(L((7.6, -6.3), (9.4, -6.55), (11.4, -6.9), (14.0, -6.95), (16.0, -6.3), (17.4, -4.9), (19.2, -5.0), (17.4, -8.2), (14.0, -9.2), (7.4, -8.4))) & m
    p.light(edge, FLAME, 0.93 - 0.10 * wave(U / 5, t))
    p.light(p.edge(m) & edge, WHITE, 0.9)
    # the claw of basalt that holds it
    for a in ([(15.4, -0.6), (16.6, -2.0), (17.0, -4.0), (16.4, -5.2), (15.9, -3.6), (14.8, -2.2)], [(13.4, -0.6), (12.4, -2.0), (11.0, -3.6), (10.0, -5.4), (12.0, -4.4), (13.8, -2.6)], [(13.9, -1.0), (13.9, -3.4), (14.3, -5.4), (14.9, -3.4), (15.1, -1.0)]):
        rock(p, a, 0.54, 0.4)
    # behind: three tongues out of a broken stone
    m = p.poly(tongue(P(14.6, 0.8), P(15.4, 5.6), 2.6, 0.12)) | p.poly(tongue(P(13.6, 0.8), P(12.4, 4.4), 2.0, 0.2)) | p.poly(tongue(P(15.8, 0.8), P(18.2, 3.8), 2.0, -0.2))
    burn(p, m, t, (R, R), 0.02, seed=25)
    rock(p, [(12.0, 0), (13.2, -1.7), (15.8, -1.8), (17.2, 0), (15.8, 1.8), (13.2, 1.7)], 0.58)
    K.gem_pic(p, p.poly(L((13.1, 0), (14.6, -1.1), (16.1, 0), (14.6, 1.1))), LAVA, 0.55 + 0.05 * math.sin(TAU * t), lit=True, halo=0.7)
    rock(p, [(17.0, -0.6), (19.4, 0.0), (17.0, 0.6)], 0.62, 0.3)


def fi_bow(p, t, state):
    bend = PULL[state][1]
    nock = string(p, state, LAVA, t)
    line_ = bow_line(bend)
    for side, limb in limbs(line_):
        m = np.zeros((p.H, p.W), bool)
        for i, (f, ln, w) in enumerate(((0.24, 2.0, 1.5), (0.38, 2.9, 1.7), (0.53, 3.1, 1.8), (0.68, 2.9, 1.7), (0.82, 2.4, 1.4))):
            (x, y), (dx, dy) = walk(limb, f)
            nx, ny = -R, -R
            m |= p.poly(tongue((x, y), (x + nx * ln * 0.80 + dx * ln * 0.62, y + ny * ln * 0.80 + dy * ln * 0.62), w, 0.18 * -side))
        m |= p.line(limb[int(len(limb) * 0.18):], 1.7, 1.1)
        (x, y), (dx, dy) = walk(limb, 0.93)
        m |= p.poly(tongue((x, y), (x + dx * 1.9 - R * 0.5, y + dy * 1.9 - R * 0.5), 1.4, 0.1))
        burn(p, m, t, (-R, -R), 0.02, seed=31 + side, deep=1.25)
        a = rock(p, None, m=p.line(limb, 1.35, 0.75), seed=7)
        s, d, ln = K.along(p, a, limb)
        c = a & (np.abs(d - 0.14 * np.sin(s * 26)) < 0.18) & (s > 0.24)
        p.light(c, LAVA, 0.42 + 0.5 * wave(s * 1.3, t), halo=0.5)
    bow_grip(p, LEATHER, 1.6)
    for b in (0.255, -0.255):
        x, y = Q(4.85, b)
        rock(p, K.star_pts(x, y, 1.2, 1.0, 5, a0=0.4), 0.60, 0.5, picture=True)
        K.gem_pic(p, p.ell(x, y, 0.56), LAVA, 0.55, lit=True, halo=0.5)
    tip = arrow(p, state, nock, FLAME, CHAR, CHAR, t, ((1.5, 0), (0.4, 0.62), (-0.2, 1.35), (-0.4, 0.5), (-1.3, 0.75), (-0.7, 0), (-1.3, -0.75), (-0.4, -0.5), (-0.2, -1.35), (0.4, -0.62)))
    if tip:
        at = on_arrow(tip)
        p.light(p.poly([at(1.0, 0), at(-0.2, 0.42), at(-0.4, 0), at(-0.2, -0.42)]), WHITE, 0.9)


def fi_flames(p, t):
    """The fire that stands over the shield's upper edge – the same seen from both sides."""
    m = p.poly(*[tongue(b, a, w, k) for b, a, w, k in (((2.0, 6), (0.9, 1.6), 3.2, 0.12), ((3.6, 6), (3.5, 0.3), 3.4, -0.10), ((6, 6), (6.2, -0.6), 4.2, 0.08), ((8.4, 6), (8.7, 0.6), 3.4, 0.10), ((10.0, 6), (11.2, 2.0), 3.0, -0.12))])
    return m | p.rect(0.5, 4.6, 11.5, 7)


def fi_front(t):
    f = Face(621)
    p = f.p
    fire_ = fi_flames(p, t)
    plate_ = p.poly(spline([(0, 5.2), (1.6, 4.6), (3.4, 5.6), (6, 4.8), (8.6, 5.6), (10.4, 4.6), (12, 5.2)], n=6) + [(12, 14.6), (10.6, 18.4), (8.2, 21.0), (6.8, 22.2), (5.2, 22.2), (3.8, 21.0), (1.4, 18.4), (0, 14.6)])
    f.shape = fire_ | plate_
    burn(p, fire_, t, (0, -1), 0.04, seed=41, deep=1.9)
    # a mask of basalt, all of it cracked, fire behind its eyes and its teeth
    ids, e, own = p.cells(26, 12, 1, 1.15)
    p.relief(plate_, CHAR, 0.44, 0.6, line=0.7, tex=(own - 0.5) * 0.24 + (lumps(p.x / 0.7, p.y / 0.7, 3) - 0.5) * 0.12, drop=0)
    K.cracks(p, p.shrink(plate_, 3), 26, 12, LAVA, t, 0.13, halo=0.5, dark='#0b0708', sx=1, sy=1.15, base=0.40)
    for s in (-1, 1):
        X = lambda x: 6 + s * x  # noqa: E731, B023
        # an eye, the brow over it, a horn over that, a cheek
        eye = p.poly([(X(0.9), 11.6), (X(4.3), 9.3), (X(4.5), 10.9), (X(3.2), 12.3), (X(1.6), 12.5)])
        p.put(p.grow(eye, 1), '#0a0605', 0.9)
        p.light(eye, FLAME, np.clip(0.98 - np.hypot(p.x - X(2.7), (p.y - 11.3) * 1.4) * 0.22 + 0.16 * (wave(p.y / 3, t) - 0.5), 0.3, 0.99), halo=0.9)
        brow = p.poly([(X(0.2), 10.9), (X(0.9), 9.2), (X(3.2), 7.5), (X(5.6), 6.9), (X(5.2), 8.9), (X(3.0), 9.7), (X(1.0), 11.3)])
        rock(p, None, 0.62, 0.55, m=brow, drop=0.7, line=0.7)
        f.up(brow, 2.8)
        cheek = p.poly([(X(3.6), 12.9), (X(5.6), 11.6), (X(5.7), 14.8), (X(4.8), 16.9), (X(3.7), 15.2)])
        rock(p, None, 0.56, 0.5, m=cheek, drop=0.55)
        f.up(cheek, 2.5)
    nose = p.poly([(6, 10.0), (6.9, 12.6), (7.3, 13.9), (6, 14.5), (4.7, 13.9), (5.1, 12.6)])
    rock(p, None, 0.62, 0.55, m=nose, drop=0.65)
    f.up(nose, 2.9)
    mouth = p.poly([(2.5, 15.6), (4.2, 15.1), (6, 15.4), (7.8, 15.1), (9.5, 15.6), (9.0, 17.6), (7.6, 19.1), (6, 19.6), (4.4, 19.1), (3.0, 17.6)])
    p.put(p.grow(mouth, 1), '#0a0605', 0.9)
    p.light(mouth, FLAME, np.clip(0.45 + 0.5 * K.smooth((p.y - 15.2) / 3.6) + 0.34 * (drift(p.x / 0.9, p.y / 1.4, t, 0, -2, 6) - 0.5), 0.1, 0.98), halo=0.8)
    for x, w, up_ in ((3.6, 1.1, 0), (5.1, 1.2, 0), (6.9, 1.2, 0), (8.4, 1.1, 0), (4.4, 1.0, 1), (6.0, 1.2, 1), (7.6, 1.0, 1)):
        y0, y1 = (15.0, 17.3) if not up_ else (19.7, 17.6)
        tooth = p.poly([(x - w / 2, y0), (x + w / 2, y0), (x, y1)])
        rock(p, None, 0.66, 0.35, m=tooth, drop=0.3)
        f.up(tooth, 2.4)
    ember = [(1.5, 7.6), (10.4, 8.0), (2.4, 18.0), (9.6, 18.2), (6.0, 7.4)]
    for i, (x, y) in enumerate(ember):
        p.light(p.ell(x, y, 0.24), FLAME, 0.6 + 0.35 * math.sin(TAU * (t + i / 5)), halo=0.6)
    p.a[~f.shape] = 0
    return f


def fi_back(shape, t):
    p, strap = boards(shape, CHAR, LEATHER, CHAR, rivet=GOLD)
    fire_ = fi_flames(p, t)
    low = p.poly(spline([(0, 5.2), (1.6, 4.6), (3.4, 5.6), (6, 4.8), (8.6, 5.6), (10.4, 4.6), (12, 5.2)], n=6) + [(12, 23), (0, 23)])
    burn(p, fire_ & ~low, t, (0, -1), 0.04, seed=41, deep=1.9)
    p.relief(p.line(spline([(0, 5.5), (1.6, 4.9), (3.4, 5.9), (6, 5.1), (8.6, 5.9), (10.4, 4.9), (12, 5.5)], n=6), 0.9), CHAR, 0.6, 0.4, line=0.6)
    return p, strap


def blaze(mat_, hot=0.0):
    """A face of the model that burns: running up to its tip."""
    def paint(a, t, side):
        p = Pic(a.w / 4, a.h / 4, 4, seed=a.w * 3 + a.h)
        n = drift(p.x / 0.7 + a.w, p.y / 1.3, t, 0, -2, a.h % 13)
        x = np.abs(p.x / p.w - 0.5) * 2
        v = 0.30 + 0.45 * (p.y / p.h) + hot + 0.55 * (n - 0.5) - 0.22 * x ** 2
        p.fill(p.all, mat_, np.clip(v, 0.05, 0.98), 0.3)
        a.a[:] = p.array()[:a.h, :a.w]
        a.a[..., 3] = 255
    return paint


def fi_trident(b):
    stone_ = mat(CHAR, 0.52, 0.4, 0.22, 0.5)
    cracked = mat(CHAR, 0.46, 0.4, 0.2, then=vein(LAVA, 0.2))
    pole(b, cracked, wound(LEATHER), stone_, lamp(LAVA))
    b.part(-1.1, -4.2, -1.0, 1.1, -2.2, 1.0, stone_)
    b.part(-2.4, -2.4, -0.9, 2.4, -0.8, 0.9, mat(CHAR, 0.54, 0.4, 0.22, 0.5))
    b.part(-0.9, -2.5, -1.35, 0.9, -0.7, 1.35, lamp(LAVA), glow=True, turn=45)
    fire_, hot = blaze(FLAME), blaze(FLAME, 0.2)
    # the claws that hold the fire
    b.part(2.0, -2.2, -0.75, 3.3, 0.2, 0.75, stone_, turn=-22.5, mirror=True)
    b.part(3.0, -0.6, -0.45, 3.7, 1.4, 0.45, stone_, turn=22.5, mirror=True)
    for x, y0, top in ((2.35, -0.4, 4.2), (0, -0.8, 5.0)):
        two = x > 0
        h = top - y0
        b.part(x - 0.75, y0, -0.6, x + 0.75, y0 + h * 0.42, 0.6, fire_, glow=True, mirror=two)
        b.part(x - 0.55, y0 + h * 0.42, -0.45, x + 0.45, y0 + h * 0.70, 0.45, fire_, glow=True, mirror=two)
        b.part(x - 0.25, y0 + h * 0.70, -0.3, x + 0.4, y0 + h * 0.88, 0.3, hot, glow=True, mirror=two)
        b.part(x - 0.05, y0 + h * 0.88, -0.18, x + 0.27, top, 0.18, hot, glow=True, mirror=two)
    b.part(3.0, 0.9, -0.3, 3.5, 2.5, 0.3, fire_, glow=True, turn=-22.5, mirror=True)
    b.part(1.1, 0.2, -0.3, 1.6, 1.8, 0.3, fire_, glow=True, turn=-22.5, mirror=True)
    b.part(0.75, 1.0, -0.28, 1.2, 2.6, 0.28, fire_, glow=True, turn=22.5, mirror=True)
    b.part(-1.1, -7.6, 0.4, -0.55, -5.6, 0.9, stone_, turn=22.5)
    b.part(0.55, -8.8, -0.9, 1.1, -7.0, -0.4, stone_, turn=-22.5)


FLAT['fire'] = {'sword': fi_sword, 'pickaxe': fi_pickaxe, 'axe': fi_axe, 'bow': fi_bow}
FRONTS['fire'] = fi_front
BACKS['fire'] = fi_back
TRIDENTS['fire'] = fi_trident


# ───────────────────────────── Lodowy: icicles, snow that lies on them, a snowflake that holds it all ─────────────────────────────
ICE = ramp('#0e2857', '#1a4a90', '#3079c6', '#5aa9e6', '#94d6f8', '#cdf0ff', '#ffffff')
DEEPICE = ramp('#081434', '#0f2656', '#19417e', '#2a66ac', '#4a96d4', '#86c8f0', '#d2f2ff')
SNOW = ramp('#7f98c8', '#a5bce0', '#c8daf1', '#e4effb', '#f7fbff', '#ffffff')
RIMESTEEL = ramp('#16203e', '#2d3b60', '#51638c', '#8198bd', '#b6cce6', '#e6f3ff', '#ffffff')
NAVY = ramp('#080d24', '#101a3e', '#1a2b5e', '#294384', '#4064ac', '#6c93d0')
LOOKS['ice'] = {'name': 'Lodowy', 'nameEn': 'Ice', 'full': 'Lodowy {slot}', 'fullFeminine': 'Lodowa {slot}', 'fullEn': 'Ice {slot}', 'frames': 6, 'frametime': 4, 'tint': (1.6, 1.2, 0.9)}


def flake(p, cx, cy, r, w, deg=0.0, twigs=((0.42, 0.34), (0.70, 0.26))):
    """The outline of a snowflake: six arms with twigs."""
    m = p.ell(cx, cy, w * 1.15)
    for i in range(6):
        a = math.radians(deg + i * 60)
        ux, uy = math.cos(a), math.sin(a)
        m |= p.line([(cx, cy), (cx + ux * r, cy + uy * r)], w, w * 0.8)
        for f, ln in twigs:
            for s in (-1, 1):
                b = a + s * math.radians(52)
                x, y = cx + ux * r * f, cy + uy * r * f
                m |= p.line([(x, y), (x + math.cos(b) * r * ln, y + math.sin(b) * r * ln)], w * 0.85, w * 0.6)
    return m


def sheen(p, m, t, wide=0.09, long=16.0, mat_=WHITE, v=0.9, alpha=0.85):
    """A streak of light that runs over something, from its foot to its tip, and is gone for a while."""
    U, V = fields(p)
    q = (U + V * 0.55) / long
    p._over(m & (np.abs(q - (-0.15 + 1.5 * t)) < wide), mat_[-1], alpha)


def snow(p, m, v=0.62, seed=1, drop=0.35):
    p.relief(m, SNOW, v, 0.5, amp=0.42, line=0.0, tex=(lumps(p.x / 0.6, p.y / 0.6, seed) - 0.5) * 0.18, drop=drop)
    p.fill(p.edge(m), SNOW, np.where(p.shift(m, 1, 1) & p.edge(m), 0.16, 0.92), 0)


def ice_stone(p, cx, cy, r, t, deg=0.0):
    """A stone of deep ice in a ring of frosted steel."""
    p.relief(p.poly(K.turn(K.star_pts(cx, cy, r, r * 0.95, 4), deg, cx, cy)), RIMESTEEL, 0.62, 0.4, line=0.65)
    K.gem_pic(p, p.ell(cx, cy, r * 0.66), ICE, 0.46 + 0.05 * math.sin(TAU * t), lit=True, halo=0.3)


def seal(p, cx, cy, r, t, deg=-45.0):
    """The sign of the look on a head: a snowflake of white ice, dark round its arms, a stone in its middle."""
    f = flake(p, cx, cy, r, r * 0.21, deg, ((0.62, 0.30),))
    p._over(p.grow(f, 2) & ~f & (p.a > 0), DEEPICE[0], 0.85)
    p._over(p.grow(f, 1) & ~f & (p.a <= 0), DEEPICE[1], 1.0)
    p.relief(f, SNOW, 0.66, 0.35, amp=0.5, line=0.0, drop=0)
    p.light(p.shrink(f, 1), SNOW, 0.86 + 0.12 * np.sin(TAU * (t - np.hypot(p.x - cx, p.y - cy) / 5)))
    ice_stone(p, cx, cy, r * 0.42, t)


def ic_sword(p, t):
    handle(p, 2.5, 6.2, 1.2, NAVY, rings=(2.8, 5.8), trim=RIMESTEEL)
    x, y = P(6.9)
    # the guard: a snowflake of ice, four of its arms free on both sides
    f = flake(p, x, y, 4.5, 1.0, -45, ((0.52, 0.34), (0.80, 0.20)))
    p.relief(f, ICE, 0.60, 0.4, amp=0.5, line=0.65, drop=0.4)
    p.fill(p.edge(f) & p.shift(~f, 1, 1), ICE, 0.97, 0)
    # small icicles along the blade, then the long one
    for u, s, ln, w in ((8.6, 1, 3.4, 1.25), (9.4, -1, 3.0, 1.2), (11.4, 1, 2.8, 1.1), (12.4, -1, 2.5, 1.05), (14.0, 1, 2.2, 0.95), (15.2, -1, 1.9, 0.85)):
        crystal(p, (u, s * 0.8), (u + ln * 0.92, s * (0.9 + ln * 0.52)), w, ICE if s < 0 else DEEPICE, 0.60, line=0.55)
    m = crystal(p, (7.2, 0), (19.8, 0), 3.0, ICE, 0.52, 0.22)
    U, V = fields(p)
    q = np.abs(V + 0.16 * np.sin(U * 2.1)) < 0.34 - (U - 8) * 0.012
    p.fill(m & q & (U < 17.6), DEEPICE, 0.44 + 0.22 * np.sin(U * 1.7), 0.3)
    for u, a in ((9.4, 0.9), (11.0, -0.8), (12.8, 0.8), (14.6, -0.6)):     # cracks frozen in it
        p._over(p.line(L((u, 0), (u + 0.9, a * 0.7), (u + 1.3, a * 1.3)), 0.24) & m, ICE[5], 0.8)
    sheen(p, m, t)
    ice_stone(p, x, y, 1.55, t)
    knob(p, 1.6, 1.1, RIMESTEEL)
    p.light(p.ell(*P(1.6), 0.58), DEEPICE, 0.60 + 0.15 * math.sin(TAU * t), halo=0.3)
    glint(p, *P(18.2, -0.2), 1.3, t, 0.75)


def ic_pickaxe(p, t):
    shaft(p, NAVY, u1=15.0, trim=RIMESTEEL)
    head_(2.0, 0.03, 0.96)
    for s in (-1, 1):
        # icicles hang from the arm, the longest by the shaft
        for v, ln, w in ((2.5, 3.6, 1.45), (3.9, 3.1, 1.35), (5.2, 2.2, 1.1)):
            top = 15.7 - 0.075 * v * v
            crystal(p, (top, s * v), (top - ln, s * (v + 0.35)), w, K.blend(ICE, DEEPICE, 0.55), 0.60, 0.25, line=0.55)
        arm = [(17.3, s * 0.4), (17.5, s * 2.4), (16.9, s * 4.9), (15.3, s * 7.0), (12.2, s * 8.9), (13.7, s * 6.6), (14.7, s * 4.5), (15.1, s * 2.4), (15.0, s * 0.4)]
        m = p.poly(L(*spline(arm[:5], n=6), *spline(arm[4:], n=6)))
        ids, e, own = p.cells(46, 5)
        p.relief(m, K.blend(ICE, DEEPICE, 0.25), 0.54, 0.7, amp=0.55, line=0.7, tex=(own - 0.5) * 0.36)
        p.fill(m & (e < 0.11), ICE, 0.72, 0)
        # snow on its back
        cap = p.poly(L(*spline([(18.2, s * 0.6), (18.3, s * 2.6), (17.6, s * 4.9), (16.3, s * 6.3), (16.2, s * 5.9), (17.0, s * 4.7), (16.8, s * 4.1), (17.3, s * 3.3), (16.9, s * 2.5), (17.4, s * 1.6), (17.1, s * 0.6)], n=5)))
        snow(p, cap, seed=3 + s)
        glint(p, *P(13.4, s * 8.0), 1.2, t, 0.35 + 0.4 * (s > 0))
    crystal(p, (18.1, 0), (20.6, 0), 1.3, ICE, 0.6)
    seal(p, *P(16.2), 2.6, t)


def ic_axe(p, t):
    U, V = fields(p)
    shaft(p, NAVY, u1=13.6, trim=RIMESTEEL)
    head_(3.0, 0.0, 0.90)
    for v, ln, w, m_ in ((-2.2, 3.0, 1.2, DEEPICE), (-3.4, 4.0, 1.35, ICE), (-4.7, 2.7, 1.15, DEEPICE), (-5.8, 3.4, 1.1, ICE)):
        crystal(p, (12.6 + v * 0.18, v), (12.4 + v * 0.18 - ln, v - 0.25), w, m_, 0.58, 0.25, line=0.55)
    pts = [(12.4, -0.5), (11.6, -2.6), (10.2, -4.6), (9.6, -7.0), (12.0, -7.7), (14.6, -7.8), (17.0, -7.0), (18.8, -5.2), (17.8, -3.2), (17.0, -0.5)]
    m = p.poly(L(*pts))
    ids, e, own = p.cells(52, 8, 1, 1.2)
    p.relief(m, K.blend(ICE, DEEPICE, 0.3), 0.46, 0.9, amp=0.5, line=0.65, tex=(own - 0.5) * 0.24 - 0.10 * np.clip((V + 4) / 4, -1, 1))
    p.fill(m & (e < 0.10), ICE, 0.62, 0)
    # frost grown from the shaft to the edge like a fern
    for a0, ln in ((14.7, 4.9),):
        da = (a0 - 14.6) * 0.42
        for i in range(5):
            f = i / 5
            o = (a0 + da * f * 1.4, -1.9 - ln * f)
            tw = 1.9 * (1 - f) + 0.35
            for k in (-1, 1):
                p._over(p.line(L(o, (o[0] + k * tw, o[1] - tw * 0.75)), 0.24) & m, SNOW[3], 0.62)
        p._over(p.line(L((a0, -1.2), (a0 + da * 1.4, -1.6 - ln)), 0.30) & m, SNOW[5], 0.95)
    edge = m & (p.inside(m) < 0.62) & p.poly(L((8.8, -6.0), (12, -6.4), (14.6, -6.5), (16.4, -5.9), (17.9, -4.4), (20, -5), (17, -9), (8, -9)))
    p.fill(edge, ICE, 0.88, 0.3)
    p.fill(p.edge(m) & edge, WHITE, 0.9)
    snow(p, p.poly(L(*spline([(19.6, -5.4), (18.5, -3.3), (17.7, -0.7), (16.7, -0.7), (16.4, -1.6), (17.1, -2.2), (17.0, -3.0), (17.7, -3.7), (18.0, -4.7), (19.0, -5.6)], n=5))), seed=5)
    sheen(p, m, t, 0.07)
    for u, v, a, b, w, m_ in ((13.4, 0.9, 11.6, 4.0, 1.3, DEEPICE), (15.8, 0.9, 17.8, 3.8, 1.3, DEEPICE), (14.6, 0.9, 14.9, 5.6, 1.9, ICE)):
        crystal(p, (u, v), (a, b), w, m_, 0.58, line=0.55)
    crystal(p, (17.0, 0), (20.6, 0), 1.5, ICE, 0.6)
    seal(p, *P(14.6), 2.5, t)
    glint(p, *P(12.6, -7.0), 1.4, t, 0.8)


def ic_bow(p, t, state):
    bend = PULL[state][1]
    nock = string(p, state, SNOW, t)
    line_ = bow_line(bend)
    for side, limb in limbs(line_):
        for i, (f, ln, w) in enumerate(((0.30, 2.3, 1.15), (0.43, 3.0, 1.25), (0.56, 2.5, 1.15), (0.69, 2.9, 1.15), (0.82, 1.9, 1.0))):
            (x, y), (dx, dy) = walk(limb, f)
            crystal(p, (x, y), (x + R * (ln + 0.5) * 0.92 + dx * ln * 0.45, y + R * (ln + 0.5) * 0.92 + dy * ln * 0.45), w, ICE if i % 2 else K.blend(ICE, DEEPICE, 0.6), 0.62, 0.25, picture=True, line=0.55)
        m = p.line(limb, 1.9, 1.05)
        ids, e, own = p.cells(60, 5)
        p.relief(m, K.blend(ICE, DEEPICE, 0.35), 0.54, 0.5, amp=0.55, line=0.7, tex=(own - 0.5) * 0.30)
        p.fill(m & (e < 0.09), ICE, 0.80, 0)
        s, d, ln = K.along(p, m, limb)
        wob = 0.55 + 0.30 * np.sin(s * 19 + side) + 0.12 * np.sin(s * 43)
        back = [(x - R * 0.72, y - R * 0.72) for x, y in limb[int(len(limb) * 0.20):-2]]
        cap = p.line(back, 1.25, 0.8)
        sc, dc, _ = K.along(p, cap, back)
        cap &= (p.x + p.y) * R < (np.interp(sc, np.linspace(0, 1, len(back)), [(x + y) * R for x, y in back]) + 0.40 * wob - 0.12)
        snow(p, cap, seed=7 + side)
        (x, y), (dx, dy) = walk(limb, 0.93)
        ang = math.degrees(math.atan2(dy, dx))
        for turn_, ln, w in ((-52, 1.3, 0.85), (48, 1.2, 0.85), (0, 1.5, 1.05)):
            c_, s_ = math.cos(math.radians(ang + turn_)), math.sin(math.radians(ang + turn_))
            crystal(p, (x - c_ * 0.4, y - s_ * 0.4), (x + c_ * ln, y + s_ * ln), w, ICE, 0.62, 0.4, picture=True, line=0.6)
        p.relief(p.ell(x, y, 0.62), RIMESTEEL, 0.66, 0.4, line=0.6)
    bow_grip(p, NAVY, 1.6)
    for b in (0.25, -0.25):
        ice_stone(p, *Q(4.9, b), 1.2, t)
    for q, ph in ((0.62, 0.1), (0.40, 0.5)):
        (x, y), _ = walk(limbs(line_)[0][1], q)
        glint(p, x, y, 1.0, t, ph)
    tip = arrow(p, state, nock, ICE, SNOW, RIMESTEEL, t, ((1.6, 0), (0.2, 0.9), (-1.0, 0.45), (-1.0, -0.45), (0.2, -0.9)), glows=False)
    if tip:
        crystal(p, on_arrow(tip)(-1.0, 0), on_arrow(tip)(1.6, 0), 1.7, ICE, 0.6, 0.45, picture=True)


def ic_front(t):
    # a slab of ice: snow on its upper edge, icicles where it ends
    low = [(12, 15.6), (11.6, 18.4), (11.0, 16.6), (10.2, 20.2), (9.3, 17.4), (8.3, 21.4), (7.3, 18.6), (6.0, 22.4), (4.7, 18.6), (3.7, 21.0), (2.7, 17.6), (1.8, 19.8), (1.0, 16.6), (0.4, 18.0), (0, 15.6)]
    f = Face(631, [(0, 2.0), (1.6, 0.4), (4.4, 0.9), (6.0, -0.2), (8.2, 0.7), (10.6, 0.3), (12, 2.0)] + low)
    p = f.p
    ids, e, own = p.cells(26, 4, 1, 1.5)
    p.relief(p.all, K.blend(ICE, DEEPICE, 0.45), 0.50, 0.5, tex=(own - 0.5) * 0.42 - 0.012 * (p.y - 11), drop=0)
    p.fill(e < 0.12, ICE, 0.86, 0)
    q = (p.y / 22 + p.x / 30)
    run = np.clip(1 - np.abs(((q - t * 1.0) % 1) - 0.5) * 7, 0, 1)
    p.light((e < 0.12) & (own > 0.25), SNOW, 0.55 + 0.44 * run)
    for i, (x0, x1, xt, y0, y1) in enumerate(((10.4, 12.2, 11.6, 14.6, 18.4), (9.2, 11.1, 10.2, 15.4, 20.2), (7.1, 9.4, 8.3, 16.0, 21.4), (4.6, 7.4, 6.0, 16.2, 22.4), (2.6, 4.8, 3.7, 16.0, 21.0), (0.9, 2.8, 1.8, 15.4, 19.8), (-0.2, 1.2, 0.4, 14.6, 18.0))):
        K.shard(p, [(x0, y0), (x1, y0), ((x1 + xt) / 2 + 0.1, (y0 + y1) / 2 + 0.4), (xt, y1), ((x0 + xt) / 2 - 0.1, (y0 + y1) / 2 + 0.4)], ICE if i % 2 else K.blend(ICE, DEEPICE, 0.4), ((xt, y0), (xt, y1)), v=0.60, line=0.5)
    big = p.poly([(7.1, 16.6), (4.6, 16.6), (6, 22.4)])
    f.up(big & (p.y < 20.5), 2.3)
    # the snowflake: dark ice behind it, its arms in two heights
    d = np.hypot(p.x - 6, p.y - 10.4)
    p.fill(d < 5.35, DEEPICE, 0.16 + 0.30 * np.clip(1 - d / 5.4, 0, 1) + (own - 0.5) * 0.10, 0.4)
    p.relief((d < 5.75) & (d > 5.05), RIMESTEEL, 0.62, 0.3, line=0.6, drop=0.4)
    big = flake(p, 6, 10.4, 4.9, 1.05, -90, ((0.40, 0.36), (0.70, 0.26)))
    p.shade(p.shift(big, 2, 2) & ~big & (d < 5.1), 0.55)
    p.relief(big, SNOW, 0.62, 0.45, amp=0.55, line=0.0, drop=0)
    p._over(p.grow(big, 1) & ~big & (d < 5.1), DEEPICE[0], 0.6)
    p.light(p.shrink(big, 1), SNOW, 0.80 + 0.18 * np.sin(TAU * (t - d / 6)), halo=0.3, halo_col='#4aa8ff')
    p.relief(p.poly(K.star_pts(6, 10.4, 1.7, 1.5, 6)), RIMESTEEL, 0.66, 0.4, line=0.6)
    K.gem_pic(p, p.ell(6, 10.4, 1.0), ICE, 0.55, lit=True, halo=0.4)
    f.up(big, 2.55)
    f.up(flake(p, 6, 10.4, 2.7, 1.2, -90, ()), 2.85)
    f.up(p.ell(6, 10.4, 1.7), 3.2)
    # snow on the upper edge, hanging over
    top = p.poly([(-1, -1), (13, -1), (13, 3.4)] + spline([(12, 3.9), (11.2, 4.6), (10.2, 3.4), (9.0, 3.0), (8.0, 4.0), (7.0, 3.0), (5.6, 2.6), (4.4, 3.7), (3.2, 2.8), (2.0, 3.4), (1.0, 4.9), (0, 3.9)], n=5) + [(-1, 3.4)])
    snow(p, top & f.shape, 0.66, 9, 0.5)
    f.up(top & (p.y < 3.2), 2.75)
    f.up(top, 2.4)
    for i, (x, y) in enumerate(((2.0, 14.4), (10.2, 13.8), (1.4, 7.0), (10.8, 6.6))):
        glint(p, x, y, 1.0, t, i / 4)
    p.a[~f.shape] = 0
    return f


def ic_back(shape, t):
    p = Pic(12, 22, 4, seed=632)
    ids, e, own = p.cells(26, 4, 1, 1.5)
    p.relief(p.all, K.blend(ICE, DEEPICE, 0.75), 0.46, 0.5, tex=(own - 0.5) * 0.34 - 0.012 * (p.y - 11), drop=0)
    p.fill(e < 0.11, ICE, 0.66, 0)
    for y in (4.6, 14.2):
        K.hide(p, p.rect(0.6, y, 11.4, y + 1.9), NAVY, 0.55, 3)
        K.rivets(p, [(2.2, y + 0.95), (9.8, y + 0.95)], RIMESTEEL, 0.42)
    for x in (2.6, 8.0):
        p.relief(p.rect(x, 3.2, x + 1.4, 16.6), RIMESTEEL, 0.5, 0.35, line=0.6, drop=0.4)
    snow(p, shape & (p.y < 3.0 + 0.5 * np.sin(p.x * 1.9)), 0.62, 9, 0.5)
    p.fill(shape & ~K.ndi.binary_erosion(np.pad(shape, 2), iterations=1)[2:-2, 2:-2], ICE, 0.80, 0)
    return p, NAVY


def ic_trident(b):
    st = mat(RIMESTEEL, 0.56, tex=0.06)
    cr = lambda m, v: mat(m, v, 0.32, 0.20, 0.3)  # noqa: E731
    white = mat(SNOW, 0.72, 0.3, 0.12, 0.0)
    pole(b, mat(DEEPICE, 0.52, 0.35, 0.2, then=vein(ICE, 0.16)), wound(NAVY), st, lamp(ICE))
    b.part(-1.1, -4.2, -1.0, 1.1, -2.2, 1.0, st)
    b.part(-2.7, -2.2, -0.75, 2.7, -0.9, 0.75, cr(ICE, 0.52))
    b.part(-2.75, -0.95, -0.85, 2.75, -0.55, 0.85, white)
    # icicles under the fork
    for x, ln in ((1.5, 1.9), (2.2, 1.3)):
        b.part(x - 0.3, -2.2 - ln * 0.6, -0.3, x + 0.3, -2.1, 0.3, cr(DEEPICE, 0.60), mirror=True)
        b.part(x - 0.15, -2.2 - ln, -0.16, x + 0.15, -2.2 - ln * 0.6, 0.16, cr(ICE, 0.80), mirror=True)
    for x, y0, top, w in ((2.2, -0.6, 4.3, 0.70), (0, -0.6, 5.0, 0.80)):
        two = x > 0
        h = top - y0
        b.part(x - w, y0, -w * 0.85, x + w, y0 + h * 0.40, w * 0.85, cr(K.blend(ICE, DEEPICE, 0.4), 0.52), mirror=two)
        b.part(x - w * 0.70, y0 + h * 0.40, -w * 0.6, x + w * 0.70, y0 + h * 0.68, w * 0.6, cr(ICE, 0.62), mirror=two)
        b.part(x - w * 0.42, y0 + h * 0.68, -w * 0.36, x + w * 0.42, y0 + h * 0.88, w * 0.36, cr(ICE, 0.80), mirror=two)
        b.part(x - w * 0.18, y0 + h * 0.88, -w * 0.18, x + w * 0.18, top, w * 0.18, lamp(SNOW), glow=True, mirror=two)
        b.part(x - 0.14, y0 + 0.2, -w * 0.85 - 0.08, x + 0.14, y0 + h * 0.36, w * 0.85 + 0.08, lamp(ICE), glow=True, mirror=two)
    b.part(2.8, -1.8, -0.35, 3.5, 1.2, 0.35, cr(DEEPICE, 0.60), turn=-22.5, mirror=True)
    b.part(0.95, -0.7, -0.35, 1.5, 1.6, 0.35, cr(DEEPICE, 0.60), turn=-22.5, mirror=True)
    # the snowflake in the middle, on both sides
    for a, ln in ((None, 1.75), (45, 1.35), (-45, 1.35)):
        b.part(-0.22, -1.6 - ln, -1.32, 0.22, -1.6 + ln, 1.32, lamp(SNOW, 0.98), glow=True, turn=a)
    b.part(-1.75, -1.82, -1.30, 1.75, -1.38, 1.30, lamp(SNOW, 0.98), glow=True)
    b.part(0.5, -7.6, -0.75, 1.05, -5.4, -0.2, cr(ICE, 0.6), turn=-22.5)
    b.part(-1.05, -9.2, 0.2, -0.5, -6.8, 0.75, cr(DEEPICE, 0.6), turn=22.5)


FLAT['ice'] = {'sword': ic_sword, 'pickaxe': ic_pickaxe, 'axe': ic_axe, 'bow': ic_bow}
FRONTS['ice'] = ic_front
BACKS['ice'] = ic_back
TRIDENTS['ice'] = ic_trident


# ───────────────────────────── Neonowy: black glass cut at angles, tubes of light on its edges, a beam for a blade ─────────────────────────────
GLASS = ramp('#05040c', '#0d0a1c', '#191433', '#281f4e', '#3d3072', '#5f4ea6', '#9a89dc')
CYAN = ramp('#04425e', '#0880a8', '#12c4ec', '#66ecff', '#c8fbff', '#ffffff')
MAGENTA = ramp('#560848', '#a00f8a', '#ee22c6', '#ff74e2', '#ffc8f4', '#ffffff')
LOOKS['neon'] = {'name': 'Neonowy', 'nameEn': 'Neon', 'full': 'Neonowy {slot}', 'fullFeminine': 'Neonowa {slot}', 'fullEn': 'Neon {slot}', 'frames': 6, 'frametime': 3, 'tint': (1.2, 1.5, 0.95)}


def tube(p, pts, mat_, t, w=0.30, m=None, runs=1.0, ph=0.0, base=0.44, halo=0.55, case=True):
    """A neon tube along a line (of the picture): a dark bed, light in it with a brighter piece that runs along."""
    q = p.line(pts, w)
    if m is not None:
        q &= m
    if case:
        p._over(p.grow(q, 1) & ~q & (p.a > 0) & (m if m is not None else True), GLASS[0], 0.75)
    s, d, ln = K.along(p, q, pts)
    run = np.clip(1 - np.abs(((s * runs - t + ph) % 1) - 0.5) * 4.5, 0, 1)
    p.light(q, mat_, base + 0.52 * run, halo=halo)
    return q


def pane(p, pts, v=0.50, bevel=0.4, picture=False, drop=0.4, line=0.75):
    """A piece of black glass: an edge that catches the light, a gleam across it."""
    m = p.poly(pts if picture else L(*pts))
    g = ((p.x + p.y * 0.35) % 3.4) < 0.7
    p.relief(m, GLASS, v, bevel, amp=0.62, line=line, tex=np.where(g, 0.10, 0) - 0.02, drop=drop)
    return m


def ring_lights(p, cx, cy, r, w, n, t, mats=(CYAN, MAGENTA)):
    """A ring of lamps that light one after another."""
    d, a = np.hypot(p.x - cx, p.y - cy), np.arctan2(p.y - cy, p.x - cx) / TAU
    k = np.floor(a * n) % n
    gap = np.abs(((a * n) % 1) - 0.5) < 0.36
    m = (d < r) & (d > r - w) & gap
    for i, mt in enumerate(mats):
        q = m & (k % len(mats) == i)
        p.light(q, mt, 0.42 + 0.55 * np.clip(np.cos(TAU * (k / n - t)), 0, 1) ** 2, halo=0.3)


def core_hex(p, x, y, r, t, deg=0.0, mat_=CYAN):
    m = p.poly([(x + math.cos(math.radians(deg + i * 60)) * r, y + math.sin(math.radians(deg + i * 60)) * r) for i in range(6)])
    p.relief(m, GLASS, 0.62, 0.4, amp=0.6, line=0.7)
    q = p.poly([(x + math.cos(math.radians(deg + i * 60)) * r * 0.62, y + math.sin(math.radians(deg + i * 60)) * r * 0.62) for i in range(6)])
    p.light(q, mat_, 0.98 - np.hypot(p.x - x, p.y - y) / r * 0.75 + 0.10 * math.sin(TAU * t), halo=0.7)


def tech_grip(p, u0, u1, w, t):
    """A grip in ribs, a light between each two."""
    U, V = fields(p)
    m = p.poly(L((u0, -w / 2), (u1, -w / 2), (u1, w / 2), (u0, w / 2)))
    k = ((U - u0) / 0.92) % 1
    p.relief(m, GLASS, 0.52, w * 0.4, amp=0.55, line=0.7, tex=np.where(k < 0.34, -0.2, 0.08), drop=0.4)
    n = np.floor((U - u0) / 0.92)
    q = m & (k > 0.36) & (k < 0.68) & (np.abs(V) < w * 0.22)
    p.light(q, CYAN, 0.40 + 0.5 * np.clip(np.cos(TAU * (n / 5 - t)), 0, 1))


def ne_sword(p, t):
    U, V = fields(p)
    tech_grip(p, 2.4, 6.2, 1.25, t)
    # the beam between two rails of glass, free at the tip
    beam = p.poly(L((7.4, -0.5), (16.8, -0.5), (19.8, 0.0), (16.8, 0.5), (7.4, 0.5)))
    mix_ = np.clip((U - 8) / 10, 0, 1)
    val = 0.62 + 0.30 * wave(U / 4, t) - 0.35 * np.abs(V)
    p.light(beam, MAGENTA, val)
    p.light(beam & (mix_ + p.dither * 0.35 < 0.5), CYAN, val)
    p.light(beam & (np.abs(V) < 0.2), WHITE, 0.9)
    left = [(7.2, -0.62), (7.2, -1.5), (8.6, -2.5), (12.4, -2.0), (12.9, -1.5), (15.6, -1.3), (17.6, -0.62)]
    right = [(7.2, 0.62), (7.2, 1.5), (8.6, 2.5), (10.2, 2.3), (10.7, 1.75), (15.4, 1.5), (18.6, 0.62)]
    for rail, m_, ph in ((left, CYAN, 0.0), (right, MAGENTA, 0.4)):
        m = pane(p, rail, 0.50 if rail is left else 0.40, drop=0)
        s = -1 if rail is left else 1
        tube(p, L(*[(u, v - s * 0.28) for u, v in rail[2:-1]], (rail[-1][0] - 0.5, s * 0.8)), m_, t, 0.30, m, ph=ph)
        p._over(p.poly(L((8.8, s * 1.0), (14.6, s * 0.9), (14.2, s * 0.98), (8.8, s * 1.12))) & m, GLASS[6], 0.6)
    # the guard: two angular fins, a hexagon that beats in the middle
    for s, m_ in ((-1, CYAN), (1, MAGENTA)):
        m = pane(p, [(5.9, s * 0.4), (5.2, s * 2.6), (5.6, s * 3.9), (7.8, s * 5.2), (9.2, s * 4.9), (7.6, s * 3.6), (7.5, s * 2.6), (8.1, s * 0.4)], 0.52)
        tube(p, L((6.6, s * 1.2), (6.2, s * 2.8), (6.6, s * 3.7), (8.2, s * 4.7)), m_, t, 0.32, m, ph=0.2)
    core_hex(p, *P(7.0), 1.45, t, 15)
    m = pane(p, [(0.5, 0), (1.2, -1.05), (2.2, -1.05), (2.7, 0), (2.2, 1.05), (1.2, 1.05)], 0.55)
    p.light(p.poly(L((1.0, 0), (1.6, -0.55), (2.2, 0), (1.6, 0.55))), MAGENTA, 0.62 + 0.3 * math.sin(TAU * t), halo=0.6)


def ne_shaft(p, u1, t):
    m = pane(p, [(0.8, -0.55), (u1, -0.55), (u1, 0.55), (0.8, 0.55)], 0.52, 0.4)
    tech_grip(p, 1.7, 5.2, 1.25, t)
    tube(p, L((6.0, 0), (u1, 0)), MAGENTA, t, 0.30, m)
    for u in (5.5, 9.6):
        pane(p, [(u - 0.45, -0.85), (u + 0.45, -0.85), (u + 0.45, 0.85), (u - 0.45, 0.85)], 0.62, 0.3)
    m = pane(p, [(0.3, 0), (0.9, -0.9), (1.7, -0.9), (2.1, 0), (1.7, 0.9), (0.9, 0.9)], 0.55)
    p.light(p.ell(*P(1.2), 0.4), CYAN, 0.7 + 0.25 * math.sin(TAU * t), halo=0.5)


def ne_pickaxe(p, t):
    U, V = fields(p)
    ne_shaft(p, 15.2, t)
    head_(1.9, 0.0, 0.97)
    for s, a_, b_ in ((-1, CYAN, MAGENTA), (1, MAGENTA, CYAN)):
        # the point is light, held in two arms of glass with a gap between them
        beam = p.poly(L((15.9, s * 4.6), (15.0, s * 6.6), (12.0, s * 9.0), (13.6, s * 6.2), (14.8, s * 4.4)))
        p.light(beam, a_, 0.66 + 0.26 * wave(np.abs(V) / 4, t) + np.where(p.shrink(beam, 1), 0.10, -0.12), halo=0.6)
        p.light(p.line(L((15.3, s * 4.8), (14.2, s * 6.6), (12.8, s * 8.2)), 0.24) & beam, WHITE, 0.9)
        top = pane(p, [(18.4, s * 0.6), (18.6, s * 2.6), (17.6, s * 5.0), (15.6, s * 7.4), (14.6, s * 7.9), (15.7, s * 5.9), (16.5, s * 4.0), (16.7, s * 2.4), (16.9, s * 0.6)], 0.54)
        tube(p, L((17.8, s * 1.0), (17.9, s * 2.5), (17.0, s * 4.6), (15.7, s * 6.6)), b_, t, 0.32, top, ph=0.1)
        low = pane(p, [(15.9, s * 0.6), (15.9, s * 2.2), (15.3, s * 3.9), (14.1, s * 5.9), (13.8, s * 5.0), (14.2, s * 3.2), (14.2, s * 0.6)], 0.44)
        tube(p, L((15.1, s * 1.0), (15.0, s * 2.4), (14.6, s * 4.2)), a_, t, 0.30, low, ph=0.5)
        p.light(p.poly(L((16.8, s * 1.2), (16.8, s * 2.4), (15.9, s * 2.4), (15.9, s * 1.2))) & (p.a <= 0.5), a_, 0.55)
    x, y = P(16.4)
    pane(p, [(x + math.cos(i * TAU / 6 + 0.26) * 2.35, y + math.sin(i * TAU / 6 + 0.26) * 2.35) for i in range(6)], 0.52, 0.4, picture=True)
    ring_lights(p, x, y, 1.85, 0.42, 8, t)
    core_hex(p, x, y, 1.15, t, 15)


def hexes(p, size, dx=0.0, dy=0.0):
    """Hexagons: how far each pixel is from its cell's edge, and the middle of its cell."""
    x, y = p.x - dx, p.y - dy
    w, h = size * math.sqrt(3), size * 1.5
    best = None
    for o in (0, 1):
        r = np.round((y / h - o) / 2) * 2 + o
        c = np.round(x / w - 0.5 * o)
        cx, cy = (c + 0.5 * o) * w, r * h
        ax, ay = np.abs(x - cx), np.abs(y - cy)
        e = size * math.sqrt(3) / 2 - np.maximum(ax, ax * 0.5 + ay * math.sqrt(3) / 2)
        if best is None:
            best = e, cx, cy
        else:
            q = e > best[0]
            best = np.where(q, e, best[0]), np.where(q, cx, best[1]), np.where(q, cy, best[2])
    return best[0], best[1] + dx, best[2] + dy


def field(p, m, t, mat_, size=0.95, way=(1, 0), long=8.0, dim=0.10):
    """A wall of light made of hexagons; a wave of brighter ones runs through it."""
    e, cx, cy = hexes(p, size)
    w = np.clip(np.cos(TAU * ((cx * way[0] + cy * way[1]) / long - t)), 0, 1) ** 2
    own = np.modf(np.abs(np.sin(cx * 12.9 + cy * 78.2) * 43758.5))[0]
    p.light(m, mat_, dim + 0.20 * own + 0.36 * w, dither=0.2)
    p.light(m & (e < 0.13), mat_, 0.46 + 0.42 * w, dither=0.2)


def ne_axe(p, t):
    U, V = fields(p)
    ne_shaft(p, 14.0, t)
    head_(3.0, 0.0, 0.91)
    # a blade of hard light in a frame of glass
    pts = [(12.4, -1.4), (10.8, -3.6), (8.6, -5.4), (9.8, -7.4), (13.2, -8.2), (16.6, -7.4), (19.0, -5.2), (18.0, -3.4), (17.0, -1.4)]
    m = p.poly(L(*pts))
    field(p, m, t, CYAN, 0.92, (-R, -R), 7.0)
    edge = m & p.poly(L((7.8, -5.0), (9.9, -6.5), (13.2, -7.25), (16.2, -6.55), (18.3, -4.6), (20, -5), (17, -9.4), (8, -9.4)))
    p.light(edge, CYAN, 0.74 + 0.20 * wave(U / 5, t), halo=0.5)
    p.light(p.edge(m) & edge, WHITE, 0.9)
    top = pane(p, [(16.2, -0.6), (16.0, -2.6), (17.0, -4.0), (18.4, -5.6), (20.0, -4.8), (18.9, -2.6), (18.4, -0.6)], 0.54)
    tube(p, L((17.4, -1.0), (17.5, -2.7), (18.6, -4.4)), MAGENTA, t, 0.32, top)
    low = pane(p, [(11.4, -0.6), (10.9, -2.2), (9.2, -3.8), (7.4, -5.0), (8.9, -6.0), (11.2, -4.7), (12.8, -2.8), (13.2, -0.6)], 0.50)
    tube(p, L((12.4, -1.0), (11.8, -2.6), (10.2, -4.2), (8.8, -5.1)), MAGENTA, t, 0.32, low, ph=0.4)
    # behind it: a jet that pushes the blow
    pane(p, [(12.6, 0.6), (17.0, 0.6), (17.0, 2.0), (15.9, 3.0), (13.7, 3.0), (12.6, 2.0)], 0.52)
    for i, u in enumerate((13.6, 14.8, 16.0)):
        fire_ = p.poly(L((u - 0.45, 2.7), (u + 0.45, 2.7), (u + 0.3, 3.8), (u, 5.2 if i == 1 else 4.6), (u - 0.3, 3.8)))
        p.light(fire_, MAGENTA, 0.92 - 0.24 * (V - 2.4) + 0.16 * math.sin(TAU * (t * 2 + i / 3)))
        tube(p, L((u, 1.1), (u, 2.5)), MAGENTA, t, 0.3, None, ph=i / 3)
    x, y = P(14.8)
    pane(p, [(x + math.cos(i * TAU / 6 + 0.26) * 2.3, y + math.sin(i * TAU / 6 + 0.26) * 2.3) for i in range(6)], 0.52, 0.4, picture=True)
    ring_lights(p, x, y, 1.8, 0.42, 8, t)
    core_hex(p, x, y, 1.1, t, 15)


def ne_bow(p, t, state):
    bend = PULL[state][1]
    nock = string(p, state, CYAN, t, 0.3, curl=0.9)
    for side, m_, o_ in ((1, CYAN, MAGENTA), (-1, MAGENTA, CYAN)):
        # each limb in three straight pieces, a blade of light on its back, a wheel at its end
        k = [Q(5.0, 0.18 * side), Q(5.2, 0.40 * side), Q(3.6 - bend * 0.3, 0.66 * side), Q(0.9 - bend, 0.95 * side)]
        for i, (a, b) in enumerate(zip(k, k[1:])):
            dx, dy = b[0] - a[0], b[1] - a[1]
            ln = math.hypot(dx, dy)
            dx, dy = dx / ln, dy / ln
            nx, ny = (dy, -dx) if (dy - dx) < 0 else (-dy, dx)
            at = lambda f, o: (a[0] + dx * ln * f + nx * o, a[1] + dy * ln * f + ny * o)  # noqa: E731, B023
            if i:
                fin = p.poly([at(0.05, 0.5), at(0.22, 1.75), at(0.86, 1.35), at(0.98, 0.4)])
                p.light(fin, o_, 0.42 + 0.30 * wave(((p.x - at(0, 0)[0]) * dx + (p.y - at(0, 0)[1]) * dy) / ln, t))
                p.light(p.edge(fin), o_, 0.80)
            w = (0.95, 0.85, 0.65)[i]
            m = pane(p, [at(-0.04, w), at(0.94, w * 0.8), at(1.06, 0), at(0.94, -w * 0.7), at(-0.04, -w * 0.8)], 0.56, 0.35, picture=True)
            tube(p, [at(0.08, 0.0), at(0.95, 0.0)], m_, t, 0.32, m, ph=-i / 3, runs=0.6)
        x, y = k[-1]
        pane(p, [(x + math.cos(i * TAU / 8 + 0.39) * 1.45, y + math.sin(i * TAU / 8 + 0.39) * 1.45) for i in range(8)], 0.52, 0.3, picture=True)
        ring_lights(p, x, y, 1.08, 0.5, 6, t * side)
        p.light(p.ell(x, y, 0.3), WHITE, 0.9)
    a, b = Q(5.1, 0.24), Q(5.1, -0.24)
    pane(p, [(a[0] - 0.7, a[1] - 0.7), (a[0] + 0.75, a[1] + 0.5), (b[0] + 0.5, b[1] + 0.75), (b[0] - 0.7, b[1] - 0.7)], 0.5, 0.5, picture=True)
    core_hex(p, *Q(5.1, 0), 1.0, t, 15)
    tip = arrow(p, state, nock, CYAN, MAGENTA, GLASS, t, ((1.6, 0), (-0.9, 1.2), (-0.3, 0.35), (-1.2, 0), (-0.3, -0.35), (-0.9, -1.2)))
    if tip:
        p.light(p.line([on_arrow(tip)(-1.0, 0), on_arrow(nock)(2.4, 0)], 0.24), CYAN, 0.7)


def ne_front(t):
    f = Face(641, [(2.6, 0), (9.4, 0), (12, 3.4), (12, 18.6), (9.4, 22), (2.6, 22), (0, 18.6), (0, 3.4)])
    p = f.p
    field(p, p.all, t, CYAN, 1.02, (0, 1), 11.0, 0.03)
    d = np.hypot((p.x - 6) / 6, (p.y - 11) / 11)
    p.shade(np.clip(1.15 - d, 0, 1), 0.55)
    # four plates of black glass come in from the frame
    for sx in (-1, 1):
        for sy in (-1, 1):
            X, Y = lambda x: 6 + sx * x, lambda y: 11 + sy * y  # noqa: E731, B023
            m = pane(p, [(X(6.2), Y(3.0)), (X(4.4), Y(4.4)), (X(4.4), Y(6.2)), (X(2.0), Y(8.6)), (X(1.3), Y(11.2)), (X(3.6), Y(11.2)), (X(6.2), Y(7.6))], 0.50, 0.5, picture=True, drop=0.6)
            tube(p, [(X(5.2), Y(4.0)), (X(5.2), Y(6.5)), (X(2.9), Y(8.9)), (X(2.4), Y(10.8))], MAGENTA if sy < 0 else CYAN, t, 0.34, m, ph=0.25 * sx)
            f.up(m, 2.35)
    # the hexagon and its bolt
    hx = lambda r: [(6 + math.cos(math.radians(30 + i * 60)) * r, 11 + math.sin(math.radians(30 + i * 60)) * r * 1.12) for i in range(6)]  # noqa: E731
    m = p.poly(hx(5.0))
    pane(p, hx(5.0), 0.40, 0.6, picture=True, drop=0.7)
    p.fill(p.poly(hx(3.5)), GLASS, 0.05)
    tube(p, hx(4.15) + hx(4.15)[:1], MAGENTA, t, 0.42, None, runs=1.0, base=0.5, halo=0.8)
    f.up(m, 2.6)
    bolt = p.poly([(7.7, 7.0), (3.9, 11.6), (5.8, 11.6), (4.3, 15.2), (8.3, 10.2), (6.3, 10.2)])
    p._over(p.grow(bolt, 1), GLASS[0], 0.9)
    p.light(bolt, CYAN, 0.92 - 0.06 * np.abs(p.y - 11) + 0.10 * math.sin(TAU * t), halo=1.0)
    p.light(p.shrink(bolt, 1), WHITE, 0.9)
    f.up(bolt, 3.0)
    e = rim(p, f.shape, GLASS, 0.9, 0.58)
    f.up(e, 2.45)
    line_ = [(2.8, 0.5), (9.2, 0.5), (11.5, 3.6), (11.5, 18.4), (9.2, 21.5), (2.8, 21.5), (0.5, 18.4), (0.5, 3.6), (2.8, 0.5)]
    q = p.line(line_, 0.32) & f.shape
    s, _, _ = K.along(p, q, line_)
    run = np.clip(1 - np.abs(((s * 2 - t) % 1) - 0.5) * 4, 0, 1)
    low = p.y > 11
    p.light(q & ~low, MAGENTA, 0.44 + 0.5 * run)
    p.light(q & low, CYAN, 0.44 + 0.5 * run)
    return f


def ne_back(shape, t):
    p = Pic(12, 22, 4, seed=642)
    p.relief(p.all, GLASS, 0.42, 0.5, tex=np.where((p.x + p.y * 0.35) % 5 < 0.8, 0.06, 0), drop=0)
    for x in (1.6, 6.9):
        pane(p, [(x, 3.6), (x + 0.8, 2.6), (x + 2.7, 2.6), (x + 3.5, 3.6), (x + 3.5, 18.4), (x + 2.7, 19.4), (x + 0.8, 19.4), (x, 18.4)], 0.52, 0.45, picture=True)
        tube(p, [(x + 1.75, 3.6), (x + 1.75, 18.4)], CYAN if x > 5 else MAGENTA, t, 0.32)
    for y in (4.6, 15.4):
        pane(p, [(0.5, y), (11.5, y), (11.5, y + 2.0), (0.5, y + 2.0)], 0.60, 0.45, picture=True, drop=0.5)
        K.rivets(p, [(2.0, y + 1.0), (10.0, y + 1.0)], CYAN, 0.36)
    rim(p, shape, GLASS, 0.9, 0.60)
    return p, GLASS


def ne_trident(b):
    g, bright = mat(GLASS, 0.52, 0.35, 0.05, 0.6), mat(GLASS, 0.66, 0.3, 0.04, 0.6)
    cy, mg = lamp(CYAN), lamp(MAGENTA)

    def ribs(p, side, time):
        k = (p.y / 0.92) % 1
        p.fill(k < 0.34, GLASS, 0.2, 0)
        n = np.floor(p.y / 0.92)
        p.fill((k > 0.45) & (k < 0.75) & (np.abs(p.x - p.w / 2) < 0.4), CYAN, 0.40 + 0.5 * np.clip(np.cos(TAU * (n / 5 + time)), 0, 1), 0)
    pole(b, mat(GLASS, 0.50, 0.35, 0.05, 0.5, then=vein(MAGENTA, 0.18)), mat(GLASS, 0.55, 0.4, 0.05, 0.6, then=ribs), bright, mg)
    b.part(-1.0, -4.2, -0.95, 1.0, -2.4, 0.95, g)
    # a hub, its lamp; the fork at right angles; a rail of glass with a beam between two of them
    b.part(-1.35, -2.8, -1.1, 1.35, -0.2, 1.1, g, turn=45)
    b.part(-0.75, -2.25, -1.3, 0.75, -0.75, 1.3, cy, glow=True, turn=45)
    b.part(0.9, -2.3, -0.65, 3.4, -1.1, 0.65, bright, mirror=True)
    b.part(1.4, -1.85, -0.75, 3.1, -1.55, 0.75, mg, glow=True, mirror=True)
    b.part(3.0, -2.6, -0.8, 3.9, 0.0, 0.8, g, mirror=True)
    for x0, x1, y0, y1 in ((2.95, 3.35, -0.1, 3.0), (1.75, 2.15, -1.1, 2.4)):
        b.part(x0, y0, -0.5, x1, y1, 0.5, g, mirror=True)
    b.part(2.2, -1.1, -0.3, 2.9, 3.1, 0.3, mg, glow=True, mirror=True)
    b.part(2.35, 3.1, -0.2, 2.75, 4.3, 0.2, lamp(MAGENTA, 1.1), glow=True, mirror=True)
    b.part(3.3, 1.0, -0.4, 3.85, 1.9, 0.4, bright, turn=45, mirror=True)
    b.part(0.4, -0.6, -0.55, 0.85, 2.9, 0.55, g, mirror=True)
    b.part(-0.4, -0.6, -0.32, 0.4, 3.7, 0.32, cy, glow=True)
    b.part(-0.2, 3.7, -0.2, 0.2, 5, 0.2, lamp(CYAN, 1.1), glow=True)
    b.part(0.6, 1.6, -0.45, 1.15, 2.5, 0.45, bright, turn=45, mirror=True)
    for i, y in enumerate((-24.2, -22.8, -21.4, -20.0, -8.9, -7.6)):
        b.part(-0.64, y, -0.64, 0.64, y + 0.4, 0.64, cy if i % 2 else mg, glow=True)


FLAT['neon'] = {'sword': ne_sword, 'pickaxe': ne_pickaxe, 'axe': ne_axe, 'bow': ne_bow}
FRONTS['neon'] = ne_front
BACKS['neon'] = ne_back
TRIDENTS['neon'] = ne_trident


# ───────────────────────────── Szmaragdowy: great cut stones, each side of the cut in a light of its own, set in worked gold ─────────────────────────────
EMERALD = ramp('#021a0c', '#05371a', '#0a5e2d', '#139448', '#33c873', '#82f2aa', '#dfffea')
VELVET = ramp('#04160d', '#092818', '#0f3f26', '#185a36', '#287a4a', '#4aa36c')
LOOKS['emerald'] = {'name': 'Szmaragdowy', 'nameEn': 'Emerald', 'full': 'Szmaragdowy {slot}', 'fullFeminine': 'Szmaragdowa {slot}', 'fullEn': 'Emerald {slot}', 'frames': 6, 'frametime': 4, 'tint': (1.15, 1.2, 1.5)}


def stone(p, pts, mat_=None, w=0.42, steps=2, v=0.5, picture=False, drop=0.45, setting=None, sheen_=None):
    """A step-cut stone of any convex outline: every side of the cut in the light it turns to, steps down to a flat table.
    setting: a material laid round it; sheen_: the time of a gleam that crosses the table."""
    mat_ = EMERALD if mat_ is None else mat_
    pts = pts if picture else L(*pts)
    m = p.poly(pts)
    if setting is not None:
        p.relief(p.grow(m, 2), setting, 0.62, 0.35, line=0.6, drop=drop)
    elif drop:
        p.shade(p.shift(m, 1, 1) & ~m & (p.a > 0), 1 - drop)
    area = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(pts, pts[1:] + pts[:1]))
    dist, catch = [], []
    for (ax, ay), (bx, by) in zip(pts, pts[1:] + pts[:1]):
        ln = math.hypot(bx - ax, by - ay)
        if ln < 0.05:
            continue
        nx, ny = (by - ay) / ln * (1 if area > 0 else -1), -(bx - ax) / ln * (1 if area > 0 else -1)
        dist.append(-((p.x - ax) * nx + (p.y - ay) * ny))
        catch.append(0.5 + 0.5 * (nx * -0.55 + ny * -0.84))
    dist, catch = np.stack(dist), np.array(catch)
    order = np.sort(dist, 0)
    near, d = dist.argmin(0), order[0]
    c = catch[near]
    val = np.where(d < w, 0.10 + 0.86 * c, 0.24 + 0.62 * c) if steps > 1 else 0.12 + 0.82 * c
    if steps > 2:
        val = np.where(d > 2 * w, 0.34 + 0.44 * c, val)
    table = d > steps * w
    q = (p.x - p.y * 0.55)
    val = np.where(table, 0.50 + 0.16 * np.where((q % 2.3) < 0.62, 1, 0) + (v - 0.5), val + (v - 0.5) * 0.6)
    p.light(m, mat_, val, dither=0.15)
    p.light(m & (order[1] - order[0] < 0.16) & ~table & (c > 0.35), mat_, 0.84, dither=0)    # where two sides meet
    p.light(p.edge(m) & (c > 0.72), mat_, 0.98, dither=0)
    p.fill(p.edge(m) & (c < 0.3), mat_, 0.06, 0)
    if sheen_ is not None:
        s = ((p.x + p.y * 0.6) / 14 + 0.25) % 1
        p.light(p.shrink(m, 1) & (np.abs(s - sheen_) < 0.035), mat_, 0.98)
    return m


def scroll(p, pts, w0, w1, mat_=GOLD, bud=0.0, v=0.62, picture=False):
    """A line of worked gold that thins out, a bud at its end."""
    pts = spline(pts, n=8)
    p.relief(p.line(pts if picture else L(*pts), w0, w1), mat_, v, 0.4, amp=0.5, line=0.6, drop=0.45)
    if bud:
        p.relief(p.ell(*(pts[-1] if picture else P(*pts[-1])), bud), mat_, v + 0.08, bud * 0.8, amp=0.5, line=0.55, drop=0.4)


def leaf(p, a, b, w, mat_=GOLD, v=0.60, picture=False, vein_=True):
    """A leaf from a to b: two halves, one in the light, a vein between them."""
    (ax, ay), (bx, by) = (a, b) if picture else (P(*a), P(*b))
    ln = math.hypot(bx - ax, by - ay)
    ux, uy = (bx - ax) / ln, (by - ay) / ln
    at = lambda f, o: (ax + ux * ln * f - uy * o, ay + uy * ln * f + ux * o)  # noqa: E731
    pts = spline([at(0, 0), at(0.22, w * 0.42), at(0.5, w * 0.5), at(0.8, w * 0.26), at(1, 0)], n=5) + spline([at(1, 0), at(0.8, -w * 0.26), at(0.5, -w * 0.5), at(0.22, -w * 0.42), at(0, 0)], n=5)
    m = p.poly(pts)
    d = (p.x - ax) * -uy + (p.y - ay) * ux
    way = 1 if (-uy * -0.55 + ux * -0.84) > 0 else -1
    p.relief(m, mat_, v, 0.4, amp=0.42, line=0.6, tex=np.where(d * way > 0, 0.14, -0.14), drop=0.45)
    if vein_:
        p.fill(p.line([at(0.05, 0), at(0.86, 0)], 0.24) & m, mat_, 0.92, 0)
    return m


def em_sword(p, t):
    handle(p, 2.5, 6.2, 1.2, VELVET, rings=(2.7, 5.9))
    for u in (3.4, 4.2, 5.0):      # a gold wire wound round the velvet
        p.fill(p.line(L((u - 0.3, -0.6), (u + 0.3, 0.6)), 0.24), GOLD, 0.74, 0)
    # the blade is one stone, broadest where a leaf is
    stone(p, [(7.2, -1.05), (13.6, -1.95), (16.4, -1.62), (19.8, 0.0), (16.4, 1.62), (13.6, 1.95), (7.2, 1.05)], w=0.50, steps=2, v=0.52, drop=0, sheen_=(t * 1.4))
    # gold grows up its sides
    for s in (-1, 1):
        leaf(p, (7.6, s * 1.1), (12.6, s * 2.5), 1.5)
        leaf(p, (7.4, s * 0.8), (10.6, s * 0.5), 1.1)
        scroll(p, [(6.7, s * 0.6), (6.1, s * 2.4), (6.7, s * 4.1), (8.2, s * 4.7), (9.0, s * 3.9), (8.3, s * 3.2)], 1.3, 0.55, bud=0.55)
        leaf(p, (6.3, s * 2.2), (4.5, s * 4.2), 1.35)
        stone(p, K.star_pts(*P(7.05, s * 2.55), 0.72, 0.66, 4), w=0.22, steps=1, picture=True, setting=GOLD)
    p.relief(p.ell(*P(6.9), 1.75), GOLD, 0.60, 0.6, line=0.6)
    stone(p, K.star_pts(*P(6.9), 1.18, 1.09, 4, a0=0.39), w=0.34, steps=2, picture=True, drop=0)
    p.relief(p.ell(*P(1.65), 1.15), GOLD, 0.6, 0.6, line=0.6)
    stone(p, K.star_pts(*P(1.65), 0.72, 0.66, 4), w=0.24, steps=1, picture=True, drop=0)
    glint(p, *P(13.6, -1.3), 1.5, t, 0.2)
    glint(p, *P(17.4, 0.5), 1.1, t, 0.65)


def em_pickaxe(p, t):
    shaft(p, LEATHER, u1=15.2, wrap=VELVET)
    head_(2.0, 0.02, 0.97)
    for s in (-1, 1):
        # a back of gold, three stones under it, the last one the point
        scroll(p, [(17.7, s * 0.4), (18.0, s * 2.6), (17.2, s * 5.0), (15.8, s * 6.7), (14.3, s * 7.7)], 1.7, 0.7)
        for v, u in ((2.6, 18.6), (4.6, 18.0), (6.2, 16.9)):
            leaf(p, (u - 0.8, s * (v - 0.7)), (u + 0.7, s * (v + 0.9)), 0.95, vein_=False)
        stone(p, [(17.3, s * 1.1), (17.3, s * 3.0), (14.9, s * 2.9), (14.7, s * 1.1)], w=0.36, v=0.46)
        stone(p, [(17.2, s * 3.1), (16.6, s * 5.1), (14.6, s * 4.8), (14.9, s * 3.0)], w=0.36, v=0.52)
        stone(p, [(16.5, s * 5.2), (14.9, s * 7.1), (11.9, s * 9.0), (13.2, s * 6.5), (14.5, s * 4.9)], w=0.38, v=0.56, steps=2, sheen_=(t * 1.4 + 0.3 * (s > 0)) % 1.4)
        for a, b in (((17.6, s * 3.05), (14.5, s * 2.95)), ((17.0, s * 5.2), (14.1, s * 4.9))):
            p.relief(p.line(L(a, b), 0.55), GOLD, 0.66, 0.3, line=0.6)
        leaf(p, (14.8, s * 0.9), (12.6, s * 2.9), 1.2)
        glint(p, *P(15.6, s * 5.6), 1.2, t, 0.1 + 0.5 * (s > 0))
    p.relief(p.poly(K.star_pts(*P(16.2), 2.55, 2.2, 8)), GOLD, 0.60, 0.6, line=0.6)
    stone(p, K.star_pts(*P(16.2), 1.75, 1.62, 4, a0=0.39), w=0.42, steps=2, picture=True, drop=0, v=0.54)
    leaf(p, (18.0, 0), (20.6, 0), 1.2)
    glint(p, P(16.2)[0] - 0.6, P(16.2)[1] - 0.6, 1.4, t, 0.85)


def em_axe(p, t):
    U, V = fields(p)
    shaft(p, LEATHER, u1=13.8, wrap=VELVET)
    head_(3.4, 0.0, 0.88)
    # three stones fanned out in a frame of gold; the edge is ground into them
    frame_ = [(12.6, -0.4), (11.8, -2.6), (9.4, -4.6), (8.4, -6.6), (11.2, -7.7), (14.6, -8.1), (18.0, -7.2), (20.0, -5.2), (18.8, -3.2), (17.6, -0.4)]
    p.relief(p.poly(L(*frame_)), GOLD, 0.56, 0.6, line=0.65)
    stone(p, [(12.4, -2.0), (13.4, -2.2), (12.2, -7.4), (8.9, -6.5), (10.0, -4.8)], w=0.42, v=0.48, drop=0)
    stone(p, [(13.8, -1.8), (15.6, -1.8), (16.6, -7.2), (14.6, -7.9), (12.7, -7.5)], w=0.46, v=0.54, drop=0, sheen_=(t * 1.4))
    stone(p, [(16.0, -2.1), (17.6, -2.1), (19.4, -5.2), (17.6, -7.0), (17.0, -7.1)], w=0.42, v=0.50, drop=0)
    edge = p.poly(L((8.2, -6.4), (11.2, -7.25), (14.6, -7.55), (17.6, -6.75), (19.5, -4.9), (21, -5), (18, -9), (14, -9.6), (8, -9))) & p.poly(L(*frame_))
    p.light(edge, EMERALD, 0.80 + 0.12 * wave(U / 5, t))
    p.light(p.edge(p.poly(L(*frame_))) & edge, EMERALD, 0.99)
    leaf(p, (12.6, -0.4), (10.2, -3.4), 1.6)
    leaf(p, (17.4, -0.4), (19.4, -2.6), 1.4)
    # behind it: a curl of gold with a stone in it
    scroll(p, [(16.2, 0.4), (17.4, 2.2), (16.8, 4.2), (14.9, 4.8), (13.5, 3.7), (13.9, 2.5)], 1.3, 0.6)
    stone(p, K.star_pts(*P(15.2, 3.1), 1.0, 0.92, 4), w=0.28, steps=1, picture=True, setting=GOLD)
    leaf(p, (13.6, 0.4), (11.4, 2.8), 1.3)
    p.relief(p.poly(K.star_pts(*P(15.0), 2.35, 2.05, 8)), GOLD, 0.60, 0.6, line=0.6)
    stone(p, K.star_pts(*P(15.0), 1.6, 1.48, 4, a0=0.39), w=0.40, steps=2, picture=True, drop=0, v=0.54)
    leaf(p, (17.4, 0), (20.4, 0), 1.2)
    glint(p, *P(15.4, -5.6), 1.6, t, 0.25)
    glint(p, *P(11.0, -6.4), 1.2, t, 0.7)


def em_bow(p, t, state):
    bend = PULL[state][1]
    nock = string(p, state, ramp('#a89a70', '#d8cca0', '#f4ecce', '#ffffff'), t)
    line_ = bow_line(bend)
    for side, limb in limbs(line_):
        # a branch of gold with leaves of stone
        for i, (f, ln, w) in enumerate(((0.26, 2.3, 1.35), (0.40, 2.9, 1.55), (0.54, 2.9, 1.5), (0.68, 2.6, 1.35), (0.81, 2.0, 1.1))):
            (x, y), (dx, dy) = walk(limb, f)
            tx, ty = -R * 0.72 + dx * 0.70, -R * 0.72 + dy * 0.70
            q = math.hypot(tx, ty)
            tx, ty = tx / q, ty / q
            at = lambda a, o: (x + tx * a - ty * o, y + ty * a + tx * o)  # noqa: E731, B023
            stone(p, [at(0.1, -w * 0.18), at(ln * 0.45, -w * 0.5), at(ln, 0), at(ln * 0.45, w * 0.5), at(0.1, w * 0.18)], w=0.30, steps=1, v=0.46 + 0.05 * (i % 2), picture=True, sheen_=(t * 1.4 + i * 0.1) % 1.4)
        for f in (0.33, 0.47, 0.61, 0.75):
            (x, y), (dx, dy) = walk(limb, f)
            leaf(p, (x, y), (x + R * 0.95 + dx * 1.0, y + R * 0.95 + dy * 1.0), 0.85, picture=True, vein_=False)
        m = p.line(limb, 1.25, 0.75)
        s, d, ln = K.along(p, m, limb)
        p.relief(m, GOLD, 0.60, 0.5, amp=0.5, line=0.6, tex=0.13 * np.sin(TAU * (s * ln / 1.5 + d * 0.5)))
        (x, y), (dx, dy) = walk(limb, 0.94)
        scroll(p, [(x, y), (x + dx * 0.9, y + dy * 0.9), (x + dx * 1.2 - R * 0.9, y + dy * 1.2 - R * 0.9), (x + dx * 0.7 - R * 1.4, y + dy * 0.7 - R * 1.4)], 0.85, 0.5, bud=0.42, picture=True)
    bow_grip(p, VELVET, 1.6)
    for b in (0.25, -0.25):
        x, y = Q(4.9, b)
        p.relief(p.ell(x, y, 1.2), GOLD, 0.62, 0.5, line=0.6)
        stone(p, K.star_pts(x, y, 0.80, 0.74, 4, a0=0.39), w=0.26, steps=1, picture=True, drop=0)
    x, y = Q(5.2, 0)
    stone(p, K.star_pts(x, y, 0.95, 0.88, 4, a0=0.39), w=0.30, steps=1, picture=True, setting=GOLD)
    tip = arrow(p, state, nock, EMERALD, GOLD, GOLD, t)
    if tip:
        at = on_arrow(tip)
        stone(p, [at(1.6, 0), at(0.2, 0.95), at(-0.9, 0), at(0.2, -0.95)], w=0.3, steps=1, picture=True)


def em_front(t):
    f = Face(651, spline([(0, 2.4), (1.4, 1.1), (3.2, 1.5), (4.6, 0.9), (6, -0.1), (7.4, 0.9), (8.8, 1.5), (10.6, 1.1), (12, 2.4)], n=5) + spline([(12, 13.6), (11.2, 17.0), (9.2, 19.6), (7.4, 21.0), (6, 22.2), (4.6, 21.0), (2.8, 19.6), (0.8, 17.0), (0, 13.6)], n=5))
    p = f.p
    # green enamel quilted with gold wire, a bead on every crossing
    a, b = (p.x - 6) + (p.y - 10.6) * 0.62, (p.x - 6) - (p.y - 10.6) * 0.62
    qa, qb = np.abs(((a / 2.6) % 1) - 0.5), np.abs(((b / 2.6) % 1) - 0.5)
    d = np.hypot((p.x - 6) / 6, (p.y - 10.6) / 11)
    p.fill(p.all, VELVET, 0.60 - 0.42 * d + 0.36 * (0.5 - np.maximum(qa, qb)) * 1.4 - 0.10 * ((a / 2.6) % 1 > 0.5), 0.4)
    wire = (qa > 0.44) | (qb > 0.44)
    p.fill(wire, GOLD, 0.40 + 0.26 * (qa > 0.44), 0)
    p.fill((qa > 0.40) & (qb > 0.40), GOLD, 0.86, 0)
    # gold leaves above and below, four small stones
    for s in (-1, 1):
        X = lambda x: 6 + s * x  # noqa: E731, B023
        scroll(p, [(X(0.3), 18.6), (X(2.0), 18.2), (X(3.4), 16.6), (X(3.2), 15.2)], 0.9, 0.5, bud=0.5, picture=True)
        leaf(p, (X(0.4), 18.4), (X(1.4), 20.4), 1.1, picture=True)
        leaf(p, (X(2.6), 17.0), (X(4.2), 17.4), 1.0, picture=True)
        for y, r in ((3.7, 0.95), (15.6, 0.0)):
            if r:
                p.relief(p.ell(X(4.1), y, r + 0.45), GOLD, 0.62, 0.45, line=0.6)
                stone(p, K.star_pts(X(4.1), y, r, r * 0.92, 4, a0=0.39), w=0.28, steps=1, picture=True, drop=0)
    # the great stone: in four steps out of the shield, held by eight claws
    oct_ = lambda rx, ry, c: [(6 - rx + c, 10.8 - ry), (6 + rx - c, 10.8 - ry), (6 + rx, 10.8 - ry + c), (6 + rx, 10.8 + ry - c), (6 + rx - c, 10.8 + ry), (6 - rx + c, 10.8 + ry), (6 - rx, 10.8 + ry - c), (6 - rx, 10.8 - ry + c)]  # noqa: E731
    bez_ = p.poly(oct_(4.6, 5.9, 2.0))
    p.relief(bez_, GOLD, 0.60, 0.6, line=0.65, drop=0.7)
    f.up(bez_, 2.4)
    stone(p, oct_(3.9, 5.2, 1.75), w=0.86, steps=3, picture=True, v=0.52, drop=0, sheen_=(t * 1.35))
    f.up(p.poly(oct_(3.9, 5.2, 1.75)), 2.7)
    f.up(p.poly(oct_(3.0, 4.3, 1.4)), 3.0)
    f.up(p.poly(oct_(2.1, 3.4, 1.0)), 3.3)
    for x, y in ((-4.2, -2.6), (4.2, -2.6), (-4.2, 2.6), (4.2, 2.6), (-1.9, -5.5), (1.9, -5.5), (-1.9, 5.5), (1.9, 5.5)):
        q = p.ell(6 + x, 10.8 + y, 0.55)
        p.relief(q, GOLD, 0.76, 0.5, line=0.6, drop=0.5)
        f.up(q, 2.95)
    e = rim(p, f.shape, GOLD, 1.0, 0.58)
    f.up(e, 2.35)
    p.relief(p.poly([(4.7, 1.9), (6, 0.5), (7.3, 1.9), (6, 3.3)]), GOLD, 0.66, 0.5, line=0.6)
    stone(p, [(5.2, 1.9), (6, 1.05), (6.8, 1.9), (6, 2.75)], w=0.24, steps=1, picture=True, drop=0)
    glint(p, 4.2, 7.4, 1.8, t, 0.2)
    glint(p, 8.2, 13.6, 1.3, t, 0.7)
    return f


def em_trident(b):
    gold, bright = mat(GOLD, 0.58), mat(GOLD, 0.70)

    def cut(v=0.0):
        """A face ground like a stone: a bright side, a dark side, a table."""
        def paint(a, time, side):
            p = Pic(a.w / 4, a.h / 4, 4)
            stone(p, [(0, 0), (p.w, 0), (p.w, p.h), (0, p.h)], w=min(0.42, p.w * 0.24), steps=1, v=0.52 + v, picture=True, drop=0, sheen_=(time * 1.4))
            a.a[:] = p.array()[:a.h, :a.w]
            a.a[..., 3] = 255
        return paint
    pole(b, mat(GOLD, 0.50, tex=0.06), wound(VELVET), gold, cut(0.1))
    b.part(-1.1, -4.2, -1.0, 1.1, -2.4, 1.0, gold)
    b.part(-2.6, -2.3, -0.75, 2.6, -1.1, 0.75, gold)
    b.part(-1.25, -2.85, -1.15, 1.25, -0.35, 1.15, gold, turn=45)
    b.part(-0.85, -2.45, -1.35, 0.85, -0.75, 1.35, cut(0.08), glow=True, turn=45)
    for x, y0, top, w in ((2.3, -0.9, 4.2, 0.62), (0, -0.4, 5.0, 0.70)):
        two = x > 0
        h = top - y0
        b.part(x - w - 0.22, y0, -0.68, x + w + 0.22, y0 + 0.75, 0.68, bright, mirror=two)
        b.part(x - w, y0 + 0.75, -0.55, x + w, y0 + h * 0.62, 0.55, cut(), mirror=two)
        b.part(x - w * 0.68, y0 + h * 0.62, -0.40, x + w * 0.68, y0 + h * 0.84, 0.40, cut(0.10), mirror=two)
        b.part(x - w * 0.34, y0 + h * 0.84, -0.24, x + w * 0.34, top, 0.24, cut(0.22), glow=True, mirror=two)
    # leaves of gold curling from the fork and the socket
    b.part(2.7, -2.7, -0.35, 3.6, 0.6, 0.35, bright, turn=-22.5, mirror=True)
    b.part(3.3, 0.0, -0.3, 3.9, 1.5, 0.3, gold, turn=22.5, mirror=True)
    b.part(0.95, -0.9, -0.3, 1.55, 1.4, 0.3, bright, turn=-22.5, mirror=True)
    b.part(0.85, -5.0, -0.35, 1.55, -3.0, 0.35, bright, turn=22.5, mirror=True)
    for z in (0.95, -1.35):
        b.part(-0.45, -5.2, z, 0.45, -3.4, z + 0.4, bright)
    for y in (-23.6, -20.6, -8.0):
        b.part(-0.68, y, -0.68, 0.68, y + 0.9, 0.68, cut(0.05))


FLAT['emerald'] = {'sword': em_sword, 'pickaxe': em_pickaxe, 'axe': em_axe, 'bow': em_bow}
FRONTS['emerald'] = em_front
BACKS['emerald'] = lambda shape, t: boards(shape, LEATHER, VELVET, GOLD)
TRIDENTS['emerald'] = em_trident


# ───────────────────────────── Kosmiczny: a piece of the night sky in silver – planets with rings, a crescent, stars that breathe ─────────────────────────────
SPACE = ramp('#06031e', '#0f093c', '#1e1366', '#3522a4', '#5a3ad2', '#8f66f4', '#c8a8ff', '#f2e8ff')
ROSE = ramp('#340a4c', '#701a82', '#b835b2', '#fb66ce', '#ffb0ea', '#fff0fb')
STARLIGHT = ramp('#4a7ae0', '#86b8ff', '#c8e4ff', '#ffffff')
SILVER = ramp('#17182f', '#31345a', '#575c88', '#8890b8', '#bcc4e4', '#eaeeff', '#ffffff')
MOON = ramp('#3c3a68', '#66659a', '#9896c6', '#c4c4e6', '#e6e8fa', '#ffffff')
LOOKS['cosmic'] = {'name': 'Kosmiczny', 'nameEn': 'Cosmic', 'full': 'Kosmiczny {slot}', 'fullFeminine': 'Kosmiczna {slot}', 'fullEn': 'Cosmic {slot}', 'frames': 6, 'frametime': 4, 'tint': (1.2, 1.4, 0.95)}


def night(p, m, t, seed=1, stars=26, bright=0.0, way=(1.0, -1.0), edge=None):
    """The sky in a shape: violet clouds with rose in them, drifting; stars that breathe, each at its own time."""
    a = drift(p.x / 2.6, p.y / 2.6, t, way[0], way[1], seed, 3)
    b = drift(p.x / 2.0 + 7, p.y / 2.0, t, way[0] * 1.0, way[1] * 1.0, seed + 4, 2)
    p.light(m, SPACE, np.clip(0.04 + 0.74 * a ** 1.3 + bright, 0, 0.92), dither=0.35)
    p.light(m & (b > 0.60), ROSE, np.clip(0.10 + (b - 0.60) * 2.3 + bright, 0, 0.95), dither=0.35)
    if edge is not None:
        p.fill(p.edge(m), edge, 0.5, 0)
    r = np.random.RandomState(seed * 77 + 3)
    ys, xs = np.nonzero(p.shrink(m, 1))
    for i in range(stars if len(ys) else 0):
        j, when = r.randint(len(ys)), r.uniform()
        q = np.zeros_like(m)
        q[ys[j], xs[j]] = True
        k = 0.5 + 0.5 * math.cos(TAU * (t - when))
        p.light(q, STARLIGHT, 0.35 + 0.62 * k)
        if i % 5 == 0 and k > 0.55:
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                p._over(p.shift(q, dx, dy) & m, STARLIGHT[1], 0.75)


def star(p, x, y, r, mat_=SILVER, core=None, t=0.0, points=4, thin=0.30, deg=0.0, drop=0.45):
    """A star of metal: long points with a ridge, light in its middle."""
    pts = K.star_pts(x, y, r, r * thin, points, a0=math.radians(deg - 90))
    m = p.poly(pts)
    a = np.arctan2(p.y - y, p.x - x) / TAU * points * 2 - (deg - 90) / 360 * points * 2
    p.relief(m, mat_, 0.66, 0.35, amp=0.4, line=0.6, tex=np.where(np.floor(a) % 2 == 0, 0.16, -0.14), drop=drop)
    if core is not None:
        p.light(p.ell(x, y, r * 0.26), core, 0.80 + 0.18 * math.sin(TAU * t), halo=0.6)
    return m


def planet(p, x, y, r, t, mats=(SPACE, ROSE), tilt=-20.0, ring=1.75, flat_=0.32, ring_mat=SILVER, bands=True):
    """A planet in stripes, lit from the upper left, its ring before and behind it."""
    c, q = math.cos(math.radians(tilt)), math.sin(math.radians(tilt))
    u, v = (p.x - x) * c + (p.y - y) * q, -(p.x - x) * q + (p.y - y) * c
    e = np.hypot(u / (r * ring), v / (r * ring * flat_))
    band_ = (e < 1) & (e > 0.72)
    run = 0.5 + 0.5 * np.cos(TAU * (np.arctan2(v / flat_, u) / TAU - t))
    p.shade(p.grow(band_, 1) & ~band_ & (p.a > 0), 0.5)
    p._over(p.grow(band_, 1) & ~band_ & (v < 0), ring_mat[0], 0.8)
    p.light(band_ & (v < 0), ring_mat, 0.42 + 0.42 * run)
    ball = np.hypot(p.x - x, p.y - y) < r
    p._over(p.grow(ball, 1) & ~ball, mats[0][0], 0.9)
    lit = 0.66 - ((p.x - x) * 0.55 + (p.y - y) * 0.84) / r * 0.42 + (np.where(np.abs((v / r * 1.7) % 1 - 0.5) < 0.22, 0.12, -0.05) if bands else 0)
    p.fill(ball, mats[0], np.clip(lit, 0.04, 0.99), 0.3)
    p.fill(ball & (np.abs((v / r * 1.7) % 1 - 0.5) < 0.16) & (lit > 0.32), mats[1], np.clip(lit + 0.04, 0.1, 0.95), 0.3)
    p.shade(ball & (v > r * ring * flat_ * 0.55) & (v < r * ring * flat_ * 1.25) & (e >= 1), 0.6)
    p._over(p.grow(band_ & (v >= 0), 1) & ~band_ & (v >= 0) & (e >= 1), ring_mat[0], 0.8)
    p.light(band_ & (v >= 0), ring_mat, 0.42 + 0.52 * run)
    return ball


def moon_rock(p, m, v=0.6, seed=1, holes=(), line=0.6, drop=0.45, bevel=0.6):
    """The Moon: grey-lilac stone with craters."""
    p.relief(m, MOON, v, bevel, amp=0.46, line=line, tex=(lumps(p.x / 0.8, p.y / 0.8, seed, 3) - 0.5) * 0.22, drop=drop)
    for x, y, r in holes:
        q = p.ell(x, y, r) & m
        p.fill(q, MOON, 0.34 + 0.22 * ((p.x - x) * 0.55 + (p.y - y) * 0.84) / r, 0.2)
        p.fill(p.edge(q) & ((p.x - x) * 0.55 + (p.y - y) * 0.84 > r * 0.35), MOON, 0.92, 0)


def co_sword(p, t):
    handle(p, 2.5, 5.8, 1.2, SPACE, rings=(2.8,), trim=SILVER, v=0.36)
    # a slim blade cut from the sky, silver on its edges
    half = [(7.4, 1.15), (12.0, 1.55), (15.6, 1.45), (17.4, 0.95), (19.8, 0.0)]
    m = blade(p, mir(half), half, SILVER, 0.60, 0.12, 0.4)
    inner = p.poly(both([(7.6, 0.62), (12.0, 0.98), (15.6, 0.88), (18.4, 0.0)]))
    p._over(p.grow(inner, 1) & m & ~inner, SPACE[0], 0.7)
    night(p, inner, t, 3, 18, 0.12, way=(1.0, -1.0))
    # an orbit laid round the blade, a little world on it
    x, y = P(12.6)
    c, q = math.cos(math.radians(26)), math.sin(math.radians(26))
    a_, b_ = (p.x - x) * c + (p.y - y) * q, -(p.x - x) * q + (p.y - y) * c
    e = np.hypot(a_ / 3.6, b_ / 1.1)
    o = (e < 1) & (e > 0.76)
    front = o & ((b_ > 0) | ~m)
    p._over(p.grow(front, 1) & ~front & (p.a > 0), SPACE[0], 0.7)
    p.light(front, SILVER, 0.70 + 0.22 * np.cos(TAU * (np.arctan2(b_ * 3.2, a_) / TAU - t)))
    w = (x + c * 3.5, y + q * 3.5)
    p.relief(p.ell(*w, 0.72), ROSE, 0.62, 0.7, amp=0.5, line=0.6)
    # the guard: horns of a crescent, a planet with its ring
    arc = lambda r, o_, k=1: [(6.9 + o_ - math.cos(a) * r, math.sin(a) * r * 1.12) for a in np.linspace(-k, k, 21) * math.pi / 2]  # noqa: E731
    cres = p.poly(L(*arc(4.5, 1.7, 0.96), *arc(4.5, 3.3, 0.78)[::-1]))
    moon_rock(p, cres, 0.62, 2, [(*P(4.6, 1.2), 0.42), (*P(4.7, -1.4), 0.34), (*P(6.0, 3.2), 0.34), (*P(5.9, -3.0), 0.40)])
    planet(p, *P(7.1), 1.85, t, tilt=45, ring=1.95, flat_=0.24)
    star(p, *P(1.55), 1.75, SILVER, ROSE, t, deg=45, thin=0.36)
    glint(p, *P(17.6, 0), 1.7, t, 0.5, STARLIGHT)


def co_pickaxe(p, t):
    shaft(p, SPACE, u1=15.4, trim=SILVER, v=0.36)
    head_(1.7, 0.0, 0.98)
    # the head is a crescent moon: silver light on its back, the sky in its hollow
    out = spline([(11.6, 9.2), (14.6, 7.4), (16.9, 4.6), (18.0, 1.6), (18.1, 0.0)], n=8)
    in_ = spline([(11.6, 9.2), (13.2, 6.6), (14.3, 4.0), (14.8, 1.6), (14.9, 0.0)], n=8)
    m = p.poly(L(*out, *mir(out)[::-1][1:], *mir(in_)[1:], *in_[::-1][1:]))
    holes = [(*P(16.4, 3.4), 0.55), (*P(16.9, -2.6), 0.46), (*P(15.0, 6.0), 0.44), (*P(14.6, -6.6), 0.40), (*P(15.9, -4.8), 0.55)]
    moon_rock(p, m, 0.60, 5, holes, bevel=0.9)
    mid = lambda k: [(a[0] * (1 - k) + b[0] * k, a[1] * (1 - k) + b[1] * k) for a, b in zip(out, in_)]  # noqa: E731
    hollow = p.poly(L(*mid(0.46)[4:], *mir(mid(0.46))[4:][::-1], *mir(in_)[4:], *in_[4:][::-1])) & m
    p._over(p.grow(hollow, 1) & m & ~hollow, SPACE[0], 0.75)
    night(p, hollow, t, 7, 24, 0.04)
    p.fill(p.edge(m) & hollow, SILVER, 0.72, 0)
    p.fill(p.edge(m) & p.shift(~m, 1, 1), MOON, 0.99, 0)
    # two little worlds under it, a star over the shaft
    for s, r, mt in ((-1, 0.95, (ROSE, SPACE)), (1, 0.80, (ramp('#0a2a6a', '#1450b0', '#2f8ae8', '#7cc4ff', '#dcf2ff'), SPACE))):
        x, y = P(12.8, s * 3.6)
        q = p.ell(x, y, r)
        p.relief(q, mt[0], 0.60, r, amp=0.5, line=0.7)
        glint(p, x - r * 0.3, y - r * 0.3, 0.7, t, 0.3 * s, STARLIGHT)
    star(p, *P(16.5), 4.0, SILVER, None, t, deg=45, thin=0.34)
    star(p, *P(16.5), 2.4, SILVER, None, t, deg=0, thin=0.44, drop=0.2)
    K.gem_pic(p, p.ell(*P(16.5), 1.0), ROSE, 0.60 + 0.05 * math.sin(TAU * t), lit=True, halo=0.6)
    glint(p, *P(13.0, 8.2), 1.2, t, 0.15, STARLIGHT)
    glint(p, *P(13.0, -8.2), 1.2, t, 0.65, STARLIGHT)


def co_axe(p, t):
    U, V = fields(p)
    shaft(p, SPACE, u1=13.6, trim=SILVER, v=0.36)
    head_(3.5, 0.0, 0.90)
    # the blade: a crescent of moonlight, the sky between it and the shaft
    out = spline([(20.0, -4.6), (18.4, -6.8), (15.8, -8.1), (12.8, -8.2), (10.2, -7.0), (8.2, -4.6)], n=8)
    in_ = spline([(20.0, -4.6), (17.8, -5.4), (15.6, -5.9), (13.2, -5.9), (10.8, -5.3), (8.2, -4.6)], n=8)
    sky_ = p.poly(L((17.8, -0.4), *in_[5:-5], (11.8, -0.4), (12.4, 0.2), (17.2, 0.2)))
    p.relief(p.grow(sky_, 2), SILVER, 0.56, 0.4, line=0.65)
    night(p, sky_, t, 9, 30, 0.03, (-1.0, 1.0))
    # a ringed world far away in it
    planet(p, *P(15.1, -3.4), 1.0, t, (ROSE, SPACE), tilt=-30, ring=1.7, flat_=0.34)
    m = p.poly(L(*out, *in_[::-1]))
    moon_rock(p, m, 0.62, 4, [(*P(16.6, -6.6), 0.50), (*P(13.4, -7.1), 0.58), (*P(11.0, -6.1), 0.42)], bevel=0.8)
    p.light(p.edge(m) & (np.abs(p.inside(m)) < 1) & (V < -5.7) & ~p.poly(L(*in_, (8, -3), (20, -3))), WHITE, 0.9)
    # behind it: a comet, its tail blown round the shaft
    for v0, a, b, w in ((0.9, (15.8, 5.4), -0.10, 1.9), (0.9, (13.2, 4.8), 0.14, 1.5), (0.9, (17.6, 4.2), -0.16, 1.4)):
        q = p.poly(tongue(P(15.0, v0), P(*a), w, b))
        burn(p, q, t, (R, R), 0.08, SPACE, seed=12, rough=0.5)
    star(p, *P(15.0), 3.0, SILVER, None, t, deg=45, thin=0.40)
    K.gem_pic(p, p.ell(*P(15.0), 1.05), ROSE, 0.60 + 0.05 * math.sin(TAU * t), lit=True, halo=0.6)
    star(p, *P(18.2), 1.9, SILVER, STARLIGHT, t, deg=45, thin=0.34)
    glint(p, *P(14.6, -7.4), 1.6, t, 0.35, STARLIGHT)


def co_bow(p, t, state):
    bend = PULL[state][1]
    nock = string(p, state, ROSE, t)
    line_ = bow_line(bend)
    for side, limb in limbs(line_):
        # spikes of starlight on its back
        for i, (f, r) in enumerate(((0.36, 1.35), (0.58, 1.75), (0.79, 1.35))):
            (x, y), (dx, dy) = walk(limb, f)
            ang = math.degrees(math.atan2(-R * 0.95 + dy * 0.45, -R * 0.95 + dx * 0.45))
            at = local(x, y, ang)
            q = p.poly(at((0, -0.62), (r * 1.55, 0), (0, 0.62)))
            p.relief(q, SILVER, 0.66, 0.3, amp=0.4, line=0.65, tex=np.where(((p.x - x) * -math.sin(math.radians(ang)) + (p.y - y) * math.cos(math.radians(ang))) * side > 0, -0.14, 0.14))
        m = p.line(limb, 2.25, 1.25)
        p.relief(m, SILVER, 0.62, 0.35, amp=0.5, line=0.65)
        inner = p.line(limb[2:-3], 1.45, 0.7)
        p._over(p.grow(inner, 1) & m & ~inner, SPACE[0], 0.6)
        night(p, inner, t, 21 + side, 2, 0.10)
        # a constellation along it
        spots = [walk(limb, f)[0] for f in (0.42, 0.62, 0.82)]
        for i, (x, y) in enumerate(spots):
            k = 0.5 + 0.5 * math.cos(TAU * (t - i / 4))
            p.light(p.ell(x, y, 0.34), STARLIGHT, 0.60 + 0.38 * k, halo=0.3)
        # a crescent at its end
        (x, y), (dx, dy) = walk(limb, 0.96)
        moon = p.ell(x + dx * 0.4, y + dy * 0.4, 1.30) & ~p.ell(x + dx * 1.15 - R * 0.15, y + dy * 1.15 - R * 0.15, 0.95)
        moon_rock(p, moon, 0.72, 3, (), 0.65)
    bow_grip(p, SPACE, 1.6)
    for b in (0.265, -0.265):
        star(p, *Q(4.9, b), 1.5, SILVER, ROSE, t, deg=0, thin=0.44)
    planet(p, *Q(5.35, 0), 1.45, t, tilt=-18, ring=1.8, flat_=0.26)
    tip = arrow(p, state, nock, STARLIGHT, ROSE, SILVER, t, ((1.6, 0), (0.3, 0.36), (0, 1.35), (-0.3, 0.36), (-1.2, 0), (-0.3, -0.36), (0, -1.35), (0.3, -0.36)))
    if tip:
        p.light(p.ell(*on_arrow(tip)(0, 0), 0.36), WHITE, 0.95)


def co_front(t):
    f = Face(661, [(6 + math.copysign(abs(math.cos(a)) ** 0.86, math.cos(a)) * 6.02, 11 + math.copysign(abs(math.sin(a)) ** 0.94, math.sin(a)) * 11.05) for a in np.linspace(0, TAU, 72, endpoint=False)])
    p = f.p
    # a galaxy that turns: two arms, half a turn is the whole way round
    x, y = p.x - 6, (p.y - 11) * 0.80
    r = np.hypot(x, y)
    ang = np.arctan2(y, x)
    arms = 0.5 - 0.5 * np.cos(2 * ang - 3.6 * np.log(r + 0.5) - TAU * t)
    n = lumps(p.x / 1.1, p.y / 1.1, 5, 3)
    v = arms ** 1.3 * np.clip(1.42 - r / 8.4, 0, 1) * (0.50 + 0.55 * n) + 0.10 * n + 0.34 * np.exp(-(r / 1.9) ** 2)
    p.light(p.all, SPACE, np.clip(0.03 + 0.95 * v, 0, 0.98), dither=0.4)
    q = arms ** 2 * (lumps(p.x / 1.6, p.y / 1.6, 11, 2) > 0.52) * np.clip(1.4 - r / 8.0, 0, 1)
    p.light(q > 0.30, ROSE, np.clip(q * 1.15 - 0.08, 0, 0.95), dither=0.4)
    rs = np.random.RandomState(12)
    for i in range(46):
        sx, sy, when = rs.uniform(0.8, 11.2), rs.uniform(0.8, 21.2), rs.uniform()
        k = 0.5 + 0.5 * math.cos(TAU * (t - when))
        m = (np.abs(p.x - sx) < 0.125) & (np.abs(p.y - sy) < 0.125)
        p.light(m, STARLIGHT, 0.3 + 0.68 * k)
    for sx, sy, s_, when in ((3.0, 4.6, 1.2, 0.0), (9.0, 17.6, 1.3, 0.5), (8.4, 3.4, 0.8, 0.3), (2.8, 16.8, 0.9, 0.8)):
        glint(p, sx, sy, s_, t, when, STARLIGHT)
    # the planet: a ball in steps, its ring lying round it
    bx, by, br = 6.0, 11.0, 3.35
    c, s = math.cos(math.radians(-24)), math.sin(math.radians(-24))
    u, w = (p.x - bx) * c + (p.y - by) * s, -(p.x - bx) * s + (p.y - by) * c
    e = np.hypot(u / 5.5, w / 1.75)
    ringm = (e < 1) & (e > 0.66)
    p.shade(np.clip(1.35 - np.hypot(p.x - bx, p.y - by) / 4.0, 0, 1), 0.42)
    planet(p, bx, by, br, t, tilt=-24, ring=5.5 / br, flat_=1.75 / 5.5)
    near, far = ringm & (w >= 0), ringm & (w < 0) & (np.hypot(p.x - bx, p.y - by) > br)
    f.up(far, 2.4)
    for rr, z in ((br, 2.6), (br * 0.84, 2.95), (br * 0.58, 3.2)):
        f.up(p.ell(bx, by, rr) & ~near, z)
    f.up(near, 3.45)
    e_ = rim(p, f.shape, SILVER, 1.0, 0.60)
    f.up(e_, 2.4)
    # four stars set into the rim
    for sx, sy, r_ in ((6, 1.6, 2.0), (6, 20.4, 2.0)):
        m = star(p, sx, sy, r_, SILVER, ROSE, t, thin=0.42)
        f.up(m & (p.ell(sx, sy, 1.2)), 2.75)
    for sx in (0.9, 11.1):
        m = p.ell(sx, 11.0, 1.15)
        moon_rock(p, m & f.shape, 0.7, 6, [(sx + 0.2, 11.2, 0.3)])
        f.up(m, 2.7)
    p.a[~f.shape] = 0
    return f


def co_back(shape, t):
    p = Pic(12, 22, 4, seed=662)
    night(p, p.all, 0.0, 31, 50, -0.08)
    for x in (2.2, 8.0):
        p.relief(p.rect(x, 2.4, x + 1.8, 19.6), SILVER, 0.52, 0.45, line=0.65, drop=0.6)
    for y in (4.8, 15.3):
        K.hide(p, p.rect(0.4, y, 11.6, y + 1.9), SPACE, 0.46, 3)
        K.rivets(p, [(3.1, y + 0.95), (8.9, y + 0.95)], SILVER, 0.42)
    rim(p, shape, SILVER, 0.9, 0.58)
    return p, SPACE


def co_trident(b):
    si, bright = mat(SILVER, 0.56, tex=0.05), mat(SILVER, 0.72, tex=0.05)

    def sky(seed=1, bright_=0.10, rim_=True):
        def paint(a, time, side):
            p = Pic(a.w / 4, a.h / 4, 4, seed=seed)
            night(p, p.all, time, seed, max(2, a.w * a.h // 14), bright_, (0.0, -1.0))
            if rim_ and a.w > 3:
                p.fill((p.x < 0.25) | (p.x > p.w - 0.25), SILVER, np.where(p.x < 0.25, 0.80, 0.42), 0)
            a.a[:] = p.array()[:a.h, :a.w]
            a.a[..., 3] = 255
        return paint
    pole(b, sky(3, 0.06), wound(SPACE, v=0.40), si, lamp(ROSE))
    b.part(-1.1, -4.2, -1.0, 1.1, -2.6, 1.0, si)
    # a planet where the fork parts, its ring lying across it
    def world(p, side, time):
        k = np.abs((p.y / 0.92) % 1 - 0.5)
        p.fill(k < 0.24, ROSE, 0.62 - 0.30 * p.x / p.w, 0.2)
        p.fill((k >= 0.24) & (k < 0.36), SPACE, 0.72 - 0.30 * p.x / p.w, 0.2)
    ball = mat(SPACE, 0.62, 0.4, 0.05, 0.0, then=world)
    b.part(-1.35, -2.45, -1.05, 1.35, -0.55, 1.05, ball)
    b.part(-0.95, -2.95, -0.95, 0.95, -0.05, 0.95, ball)
    b.part(-0.95, -2.35, -1.45, 0.95, -0.65, 1.45, ball)
    b.part(-3.2, -1.72, -1.95, 3.2, -1.36, 1.95, lamp(SILVER, 0.98), glow=True, turn=22.5)
    # the outer points: a crescent's horns
    b.part(1.3, -1.5, -0.6, 2.9, -0.4, 0.6, si, turn=22.5, mirror=True)
    b.part(2.5, -0.9, -0.55, 3.4, 1.6, 0.55, sky(8), mirror=True)
    b.part(2.35, 1.5, -0.45, 3.1, 3.2, 0.45, sky(9, 0.16), mirror=True)
    b.part(2.2, 3.1, -0.3, 2.65, 4.3, 0.3, bright, mirror=True)
    b.part(3.3, -0.4, -0.35, 3.8, 1.4, 0.35, bright, mirror=True)
    b.part(-0.68, -0.6, -0.58, 0.68, 2.9, 0.58, sky(11))
    b.part(-0.42, 2.9, -0.4, 0.42, 4.2, 0.4, sky(12, 0.22))
    b.part(-0.2, 4.2, -0.2, 0.2, 5, 0.2, lamp(STARLIGHT, 1.1), glow=True)
    b.part(-0.45, 2.45, -0.75, 0.45, 3.35, 0.75, lamp(STARLIGHT, 1.05), glow=True, turn=45)
    b.part(2.55, 0.9, -0.7, 3.25, 1.6, 0.7, lamp(STARLIGHT, 1.05), glow=True, turn=45, mirror=True)
    for y in (-23.6, -20.8, -8.2):
        b.part(-0.66, y, -0.66, 0.66, y + 0.5, 0.66, lamp(STARLIGHT), glow=True)


FLAT['cosmic'] = {'sword': co_sword, 'pickaxe': co_pickaxe, 'axe': co_axe, 'bow': co_bow}
FRONTS['cosmic'] = co_front
BACKS['cosmic'] = co_back
TRIDENTS['cosmic'] = co_trident


# ───────────────────────────── Wampirzy: night-black steel with a red edge, bats' wings, rubies, two red eyes ─────────────────────────────
NIGHT = ramp('#08060c', '#130f1a', '#211a2c', '#362c44', '#544664', '#7e6e90', '#b8a8c8', '#f4eafa')
CRIMSON = ramp('#240307', '#50060f', '#8a0c18', '#c8142a', '#f63a3c', '#ff7f68', '#ffd0ba')
BAT = ramp('#0a0509', '#190911', '#2e0f1b', '#491624', '#6c2030', '#96323e', '#c25450')
GOTHIC = ramp('#14111c', '#2a2636', '#484257', '#746d86', '#a8a1ba', '#dcd6ea', '#ffffff')
BLOODLEATHER = ramp('#0d0609', '#1d0c12', '#33131c', '#501d28', '#742c36', '#9e4648')
LOOKS['vampire'] = {'name': 'Wampirzy', 'nameEn': 'Vampire', 'full': 'Wampirzy {slot}', 'fullFeminine': 'Wampirza {slot}', 'fullEn': 'Vampire {slot}', 'frames': 6, 'frametime': 4, 'tint': (1.0, 1.4, 1.2)}


def bat_wing(p, root, joint, tips, t, sag=0.30, bone=0.75, claw=True, mat_=None, glow=True, v=0.52, back=None):
    """A bat's wing (all points on the picture): an arm from its root to the joint, fingers from there to the tips, skin between
    them whose hem hangs in bows; veins of light. back: where its last panel ends (the root, when nothing is said)."""
    mat_ = BAT if mat_ is None else mat_
    back = root if back is None else back
    jx, jy = joint
    ends = list(tips) + [back]
    whole = np.zeros((p.H, p.W), bool)
    for i, (a, b) in enumerate(zip(ends, ends[1:])):
        mx, my = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
        hem = K.bez(a, (mx + (jx - mx) * sag * 2, my + (jy - my) * sag * 2), b, n=14)
        m = p.poly([joint] + hem + ([root] if i == len(tips) - 1 else []))
        da, db = math.atan2(a[1] - jy, a[0] - jx), math.atan2(b[1] - jy, b[0] - jx)
        way = (db - da + math.pi) % TAU - math.pi
        f = ((np.arctan2(p.y - jy, p.x - jx) - da + math.pi) % TAU - math.pi) / (way if abs(way) > 0.05 else 0.05)
        far = np.hypot(p.x - jx, p.y - jy)
        p.fill(m, mat_, v + 0.24 * np.cos(np.clip(f, 0, 1) * TAU) * 0.8 - 0.05 + 0.10 * np.sin(far * 2.2 + i) - 0.14 * np.clip(f, 0, 1), 0.35)
        p.fill(p.edge(m), mat_, 0.12, 0)
        whole |= m
    if glow:
        for i, (a, b) in enumerate(zip(ends, ends[1:])):       # one vein in each panel
            q = [(jx + ((a[0] + b[0]) / 2 - jx) * k + math.sin(k * 7 + i) * 0.14, jy + ((a[1] + b[1]) / 2 - jy) * k) for k in (0.22, 0.42, 0.60)]
            c = p.line(q, 0.26, 0.2) & whole
            p.light(c, CRIMSON, 0.42 + 0.42 * wave(np.hypot(p.x - jx, p.y - jy) / 6, t))
    for a in tips:
        p.relief(p.line([joint, a], bone * 0.8, bone * 0.38), NIGHT, 0.62, 0.3, amp=0.5, line=0.65, drop=0.35)
    p.relief(p.line([root, joint], bone * 1.35, bone), NIGHT, 0.62, 0.4, amp=0.5, line=0.65, drop=0.4)
    if claw:
        ux, uy = jx - root[0], jy - root[1]
        ln = math.hypot(ux, uy)
        ux, uy = ux / ln, uy / ln
        p.relief(p.poly([(jx - ux * 0.3 - uy * 0.42, jy - uy * 0.3 + ux * 0.42), (jx + ux * 1.35, jy + uy * 1.35), (jx - ux * 0.3 + uy * 0.42, jy - uy * 0.3 - ux * 0.42)]), GOTHIC, 0.68, 0.3, line=0.6)
    return whole


def ruby(p, x, y, r, t, deg=45.0):
    """A ruby held in claws of silver, two of them pointed like a bat's ears."""
    at = local(x, y, deg, r)
    for k in (-1, 1):
        p.relief(p.poly(at((k * 0.10, -0.85), (k * 0.80, -2.05), (k * 1.22, -0.55), (k * 0.7, -0.2))), GOTHIC, 0.62, 0.35, amp=0.5, line=0.7)
        p.relief(p.poly(at((k * 0.55, 0.35), (k * 1.45, 1.05), (k * 0.25, 1.15))), GOTHIC, 0.60, 0.35, amp=0.5, line=0.7)
    p.relief(p.poly(at((0, -1.35), (1.18, 0), (0, 1.35), (-1.18, 0))), GOTHIC, 0.58, 0.4, amp=0.5, line=0.7)
    K.gem_pic(p, p.poly(at((0, -0.98), (0.84, 0), (0, 0.98), (-0.84, 0))), CRIMSON, 0.55 + 0.05 * math.sin(TAU * t), lit=True, halo=0.5)


def bat_face(p, x, y, s, t):
    """A bat that looks at you: ears, a snub nose, two red eyes, two small teeth – upright, in pixels of its own size."""
    at = local(x, y, 0, s)
    for k in (-1, 1):
        p.relief(p.poly(at((k * 0.15, -0.60), (k * 0.80, -1.85), (k * 1.12, -0.30))), NIGHT, 0.56, 0.35, amp=0.5, line=0.7)
        p.fill(p.poly(at((k * 0.50, -0.70), (k * 0.78, -1.35), (k * 0.92, -0.50))), CRIMSON, 0.36, 0)
    p.relief(p.poly(spline(at((0, -0.85), (0.8, -0.6), (1.1, 0.1), (0.7, 0.85), (0, 1.2), (-0.7, 0.85), (-1.1, 0.1), (-0.8, -0.6)), closed=True, n=4)), NIGHT, 0.46, 0.6 * s, amp=0.5, line=0.7)
    for k in (-1, 1):
        q = p.poly(at((k * 0.20, 0.10), (k * 0.86, -0.36), (k * 0.80, 0.14), (k * 0.42, 0.30)))
        p.put(p.grow(q, 1), '#08060c', 0.8)
        p.light(q, ramp('#c8142a', '#ff4a30', '#ffb050', '#fff0b0'), 0.66 + 0.28 * math.sin(TAU * t))
        p.fill(p.poly(at((k * 0.16, 0.66), (k * 0.42, 0.66), (k * 0.29, 1.02))), WHITE, 0.9, 0)
    p.fill(p.poly(at((-0.22, 0.30), (0.22, 0.30), (0, 0.56))), NIGHT, 0.05, 0)


def va_sword(p, t):
    U, V = fields(p)
    handle(p, 2.5, 6.0, 1.15, BLOODLEATHER, rings=(2.8,), trim=GOTHIC)
    for s in (-1, 1):
        bat_wing(p, P(6.9, s * 0.5), P(9.0, s * 3.3), [P(10.6, s * 6.0), P(7.6, s * 6.5), P(5.1, s * 5.3), P(4.2, s * 3.0)], t, back=P(5.8, s * 0.5))
    # a narrow blade with two barbs, its right edge red
    half = [(7.2, 1.05), (9.4, 1.05), (10.0, 2.35), (11.2, 1.35), (16.2, 1.30), (17.6, 0.95), (19.8, 0.0)]
    m = blade(p, mir(half), half, NIGHT, 0.50, 0.15, 0.6, drop=0.4)
    e = m & (p.inside(m) < 0.55)
    p.light(e & (U > 9.2), CRIMSON, 0.40 + 0.20 * (V < 0) + 0.34 * wave(U / 6, t), halo=0.3)
    p.light(p.edge(m) & (V < 0) & (U > 9.2), CRIMSON, 0.95)
    groove = p.poly(both([(8.4, 0.0), (9.0, 0.34), (15.4, 0.24), (16.8, 0.0)]))
    p.fill(groove, NIGHT, 0.06, 0)
    p.light(p.line(L((9.0, 0), (16.2, 0)), 0.26), CRIMSON, 0.45 + 0.45 * wave(U / 4.5, t), halo=0.4)
    ruby(p, *P(7.0), 1.32, t)
    p.relief(p.ell(*P(1.65), 1.1), GOTHIC, 0.6, 0.6, line=0.6)
    K.gem_pic(p, p.ell(*P(1.65), 0.66), CRIMSON, 0.55 + 0.05 * math.sin(TAU * t), lit=True, halo=0.5)


def va_pickaxe(p, t):
    U, V = fields(p)
    shaft(p, BLOODLEATHER, u1=15.0, trim=GOTHIC)
    head_(2.1, 0.02, 0.96)
    for s in (-1, 1):
        # a wing spread under each arm, the arm its upper bone: a sickle of black steel
        bat_wing(p, P(15.6, s * 0.8), P(16.4, s * 2.6), [P(13.8, s * 7.4), P(11.6, s * 5.8), P(11.0, s * 3.6)], t, 0.26, claw=False, back=P(13.2, s * 0.6))
        arm = [(17.3, s * 0.4), (17.7, s * 2.6), (17.0, s * 5.0), (15.2, s * 7.2), (12.0, s * 9.0), (13.9, s * 6.8), (15.0, s * 4.6), (15.5, s * 2.4), (15.4, s * 0.4)]
        m = p.poly(L(*spline(arm[:5], n=6), *spline(arm[4:], n=6)))
        p.relief(m, NIGHT, 0.52, 0.7, amp=0.55, line=0.65, drop=0.5)
        lower = m & p.poly(L(*spline(arm[4:], n=6), *[(u + 0.62, v + s * 0.12) for u, v in spline(arm[4:], n=6)][::-1]))
        p.light(lower, CRIMSON, 0.46 + 0.42 * wave(np.abs(V) / 7, t), halo=0.4)
        p.light(p.edge(m) & lower, CRIMSON, 0.94)
        for q in (3.0, 5.0, 6.7):         # thorns on its back
            u = 17.8 - 0.075 * q * q
            p.relief(p.poly(L((u - 0.45, s * (q - 0.55)), (u + 1.15, s * (q + 0.55)), (u - 0.55, s * (q + 0.45)))), NIGHT, 0.64, 0.3, amp=0.5, line=0.65)
    ruby(p, *P(16.3), 1.65, t)
    p.relief(p.poly(L((14.0, 0), (14.6, -0.95), (15.2, 0), (14.6, 0.95))), GOTHIC, 0.62, 0.4, line=0.6)
    K.gem_pic(p, p.ell(*P(14.6), 0.45), CRIMSON, 0.55, lit=True, halo=0.4)


def va_axe(p, t):
    U, V = fields(p)
    shaft(p, BLOODLEATHER, u1=13.6, trim=GOTHIC)
    head_(3.4, 0.0, 0.88)
    # the blade is a wing of steel: four fingers, red between their points
    joint = (16.4, -2.4)
    tips = [(20.6, -3.8), (18.2, -7.4), (13.8, -8.8), (10.0, -7.4), (9.0, -4.2)]
    whole = bat_wing(p, P(15.2, -0.6), P(*joint), [P(*q) for q in tips], t, 0.17, 0.95, False, back=P(12.2, -0.6))
    jx, jy = P(*joint)
    far = np.hypot(p.x - jx, p.y - jy)
    d = p.inside(whole)
    outer = whole & (d < 0.85) & (far > 3.1) & (V < -2.6)
    p.relief(whole & (d < 1.15) & (far > 3.0) & (V < -2.6), NIGHT, 0.60, 0.4, amp=0.5, line=0.4, drop=0.3)
    p.light(outer & (d < 0.62), CRIMSON, 0.48 + 0.40 * wave(np.arctan2(p.y - jy, p.x - jx) / TAU * 3, t), halo=0.45)
    p.light(p.edge(whole) & outer, CRIMSON, 0.96)
    for q in tips:
        x, y = P(*q)
        p.relief(p.line([(jx + (x - jx) * 0.42, jy + (y - jy) * 0.42), (x, y)], 1.0, 0.34), NIGHT, 0.70, 0.3, amp=0.5, line=0.65)
    # behind it: two fangs
    for a in ([(16.6, 0.6), (17.0, 2.6), (16.0, 4.6), (13.6, 5.4), (14.8, 3.8), (15.0, 2.2), (14.8, 0.6)], [(14.4, 0.6), (14.4, 1.8), (13.4, 3.0), (11.6, 3.2), (12.7, 2.2), (12.8, 0.6)]):
        m = p.poly(L(*spline(a, closed=True, n=5)))
        p.relief(m, GOTHIC, 0.62, 0.6, amp=0.5, line=0.65)
    ruby(p, *P(15.0), 1.6, t)
    p.relief(p.poly(L((16.0, -0.7), (20.0, 0), (16.0, 0.7))), GOTHIC, 0.64, 0.4, line=0.6)


def va_bow(p, t, state):
    bend = PULL[state][1]
    nock = string(p, state, CRIMSON, t)
    line_ = bow_line(bend)
    for side, limb in limbs(line_):
        # each limb is a wing's arm: fingers stand from it, skin between them
        roots = [walk(limb, f) for f in (0.20, 0.38, 0.56, 0.74, 0.92)]
        tips = []
        for ((x, y), (dx, dy)), ln in zip(roots, (1.4, 2.4, 2.7, 2.4, 1.3)):
            tx, ty = -R + dx * 0.55, -R + dy * 0.55
            q = math.hypot(tx, ty)
            tips.append((x + tx / q * ln, y + ty / q * ln))
        for i in range(4):
            a, b = tips[i], tips[i + 1]
            (ra, _), (rb, _) = roots[i], roots[i + 1]
            mx, my = (ra[0] + rb[0]) / 2, (ra[1] + rb[1]) / 2
            hem = K.bez(a, ((a[0] + b[0]) / 2 + (mx - (a[0] + b[0]) / 2) * 0.75, (a[1] + b[1]) / 2 + (my - (a[1] + b[1]) / 2) * 0.75), b, n=10)
            m = p.poly([ra] + hem + [rb])
            s = ((p.x - ra[0]) * (rb[0] - ra[0]) + (p.y - ra[1]) * (rb[1] - ra[1])) / ((rb[0] - ra[0]) ** 2 + (rb[1] - ra[1]) ** 2)
            p.fill(m, BAT, 0.50 + 0.20 * np.cos(np.clip(s, 0, 1) * TAU) + 0.08 * (i % 2), 0.35)
            p.light(p.edge(m), CRIMSON, 0.36 + 0.40 * wave((i + np.clip(s, 0, 1)) / 4, t))
        for ((x, y), _), tip in list(zip(roots, tips))[1:4]:
            p.relief(p.line([(x, y), tip], 0.72, 0.36), NIGHT, 0.66, 0.3, amp=0.5, line=0.65)
        m = p.line(limb, 1.5, 0.85)
        p.relief(m, NIGHT, 0.58, 0.5, amp=0.55, line=0.65)
        s, d, ln = K.along(p, m, limb)
        p.light(m & (np.abs(d) < 0.16) & (s > 0.26) & (s < 0.9), CRIMSON, 0.40 + 0.5 * wave(s * 1.4, t), halo=0.3)
        (x, y), (dx, dy) = walk(limb, 0.93)
        c = [(x - dy * 0.55, y + dx * 0.55), (x + dx * 1.2 - R * 0.6, y + dy * 1.2 - R * 0.6), (x + dx * 1.5 - R * 1.7, y + dy * 1.5 - R * 1.7), (x + dx * 0.5 - R * 0.9, y + dy * 0.5 - R * 0.9), (x + dy * 0.45, y - dx * 0.45)]
        p.relief(p.poly(c), GOTHIC, 0.64, 0.4, amp=0.5, line=0.65)
    bow_grip(p, BLOODLEATHER, 1.6)
    for b in (0.26, -0.26):
        x, y = Q(4.85, b)
        p.relief(p.ell(x, y, 1.05), GOTHIC, 0.62, 0.5, line=0.6)
        K.gem_pic(p, p.ell(x, y, 0.62), CRIMSON, 0.55, lit=True, halo=0.4)
    ruby(p, *Q(5.3, 0), 1.1, t, -45)
    arrow(p, state, nock, CRIMSON, BAT, NIGHT, t, ((1.6, 0), (0.2, 0.75), (-1.3, 1.35), (-0.4, 0.3), (-0.4, -0.3), (-1.3, -1.35), (0.2, -0.75)))


def va_front(t):
    top = spline([(0, 5.4), (1.4, 4.2), (3.4, 3.2), (5.0, 1.6), (6, -0.2), (7.0, 1.6), (8.6, 3.2), (10.6, 4.2), (12, 5.4)], n=5)
    f = Face(671, top + [(12, 15.6)] + spline([(12, 15.6), (10.4, 16.6), (9.2, 19.2)], n=5) + spline([(9.2, 19.2), (7.4, 19.4), (6, 22.4), (4.6, 19.4), (2.8, 19.2)], n=5) + spline([(2.8, 19.2), (1.6, 16.6), (0, 15.6)], n=5))
    p = f.p
    # a window in the night: a great red moon, clouds drawn across it
    d = np.hypot(p.x - 6, p.y - 10.6)
    n = drift(p.x / 3.4, p.y / 0.8, t, 1, 0, 5, 2)
    p.fill(p.all, ramp('#0c0408', '#1e0710', '#380c18', '#5a1220', '#861a28', '#b02a30'), np.clip(0.98 - d / 13 + 0.30 * (n - 0.5), 0.02, 0.98), 0.4)
    disc = d < 5.3
    p.light(disc, CRIMSON, np.clip(0.80 - ((p.x - 6) * 0.55 + (p.y - 10.6) * 0.84) / 5.3 * 0.24 + 0.22 * (lumps(p.x / 1.3, p.y / 1.3, 8, 3) - 0.5), 0.2, 0.98), halo=0.9)
    for x, y, r in ((8.6, 7.4, 0.60), (4.4, 6.8, 0.50), (6.2, 14.9, 0.60), (3.6, 14.4, 0.4)):
        p.light(p.ell(x, y, r), CRIMSON, 0.56)
    p._over((n > 0.66) & (p.y > 12.6), hexv(CRIMSON, 0.10), 0.55)
    # the bat before it: black, a red light on the hem of its wings
    wings = np.zeros((p.H, p.W), bool)
    for s in (-1, 1):
        X = lambda x: 6 + s * x  # noqa: E731, B023
        joint, tips = (X(3.0), 8.2), [(X(5.3), 8.0), (X(5.0), 12.0), (X(3.6), 13.0), (X(1.9), 13.6)]
        ends = tips + [(X(0.3), 12.8)]
        w = p.poly([(X(0.2), 10.6), joint, (X(0.2), 12.8)])
        for a, b in zip(ends, ends[1:]):
            mx, my = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
            w |= p.poly([joint] + K.bez(a, (mx + (joint[0] - mx) * 0.5, my + (joint[1] - my) * 0.5), b, n=14) + [(X(0.2), 11.4)])
        p.shade(p.shift(w, 1, 2) & ~w, 0.55)
        p.fill(w, BAT, 0.26 + 0.10 * np.sin(np.arctan2(p.y - joint[1], (p.x - joint[0]) * s) * 9), 0.3)
        p.light(p.edge(w), CRIMSON, 0.34 + 0.40 * wave(np.hypot(p.x - 6, p.y - 11) / 6, t))
        for q in tips:
            m = p.line([joint, q], 0.62, 0.30)
            p.relief(m, NIGHT, 0.52, 0.3, amp=0.5, line=0.6, drop=0)
            f.up(p.line([joint, q], 0.7), 2.7)
        p.relief(p.line([(X(0.4), 11.0), joint], 1.0, 0.8), NIGHT, 0.56, 0.4, amp=0.5, line=0.65, drop=0)
        f.up(p.line([(X(0.4), 11.0), joint], 1.1), 2.95)
        p.relief(p.poly([(X(2.7), 8.9), (X(3.0), 6.9), (X(3.6), 8.7)]), GOTHIC, 0.66, 0.3, line=0.65)
        wings |= w
    f.up(wings, 2.45)
    body = p.poly(spline([(6, 10.6), (7.1, 11.4), (6.8, 13.2), (6, 15.4), (5.2, 13.2), (4.9, 11.4)], closed=True, n=5))
    p.relief(body, NIGHT, 0.44, 0.7, amp=0.5, line=0.7, tex=(lumps(p.x / 0.5, p.y / 0.7, 4) - 0.5) * 0.24)
    f.up(body, 2.95)
    bat_face(p, 6, 10.0, 1.7, t)
    f.up(p.poly([(4.1, 9.4), (4.5, 6.8), (5.9, 9.0), (6.1, 9.0), (7.5, 6.8), (7.9, 9.4), (7.3, 11.8), (4.7, 11.8)]), 3.35)
    e = rim(p, f.shape, NIGHT, 1.05, 0.62)
    f.up(e, 2.4)
    q = f.shape & (np.abs(K.ndi.distance_transform_edt(np.pad(f.shape, 2))[2:-2, 2:-2] - 4.0) < 0.6)
    p.light(q, CRIMSON, 0.34 + 0.50 * wave(np.arctan2(p.y - 11, p.x - 6) / TAU * 2, t))
    for x, y, r in ((6, 3.7, 1.0), (6, 19.0, 0.9), (1.5, 6.4, 0.62), (10.5, 6.4, 0.62)):
        p.relief(p.poly([(x - r * 1.15, y), (x, y - r * 1.5), (x + r * 1.15, y), (x, y + r * 1.5)]), GOTHIC, 0.64, 0.45, line=0.65, drop=0.6)
        K.gem_pic(p, p.poly([(x - r * 0.62, y), (x, y - r * 0.86), (x + r * 0.62, y), (x, y + r * 0.86)]), CRIMSON, 0.55, lit=True, halo=0.4)
    p.a[~f.shape] = 0
    return f


def hexv(mat_, v):
    """The colour of a material at 0…1."""
    return mat_[min(len(mat_) - 1, int(v * len(mat_)))]


def va_trident(b):
    dark, edge = mat(NIGHT, 0.52, 0.4, 0.06, 0.5), mat(NIGHT, 0.56, 0.35, 0.06, 0.5, then=vein(CRIMSON, 0.18, 1.2, 4.0))
    si, ruby = mat(GOTHIC, 0.60, tex=0.05), lamp(CRIMSON)

    def skin(p, side, time):
        p.fill(np.abs((p.x + p.y * 0.4) % 1.1 - 0.5) < 0.16, BAT, 0.72, 0)
        p.fill(p.y > p.h - 0.5, CRIMSON, 0.5, 0)
    web = mat(BAT, 0.50, 0.3, 0.16, 0.4, then=skin)
    pole(b, mat(NIGHT, 0.44, then=vein(CRIMSON)), wound(BLOODLEATHER), si, ruby)
    b.part(-1.1, -4.2, -1.0, 1.1, -2.6, 1.0, si)
    b.part(-2.5, -2.3, -0.8, 2.5, -1.0, 0.8, dark)
    # the bat's head on both sides: ears, eyes
    b.part(-1.05, -2.6, -1.3, 1.05, -0.6, 1.3, dark)
    b.part(0.45, -0.7, -0.5, 1.05, 0.5, 0.5, dark, turn=-22.5, mirror=True)
    b.part(0.22, -1.75, -1.42, 0.82, -1.25, 1.42, lamp(CRIMSON, 1.05), glow=True, turn=22.5, mirror=True)
    b.part(0.2, -2.85, -1.36, 0.45, -2.2, 1.36, mat(GOTHIC, 0.92, 0.1, 0.0, 0.0), mirror=True)
    # wings: a bone, skin hanging from it, claws – they are the outer points
    b.part(1.5, -1.6, -0.5, 3.6, -0.8, 0.5, dark, turn=22.5, mirror=True)
    b.part(2.75, -0.7, -0.5, 3.55, 2.5, 0.5, edge, mirror=True)
    b.part(2.6, 2.4, -0.38, 3.2, 3.6, 0.38, mat(NIGHT, 0.68, 0.3), mirror=True)
    b.part(2.4, 3.5, -0.25, 2.8, 4.3, 0.25, si, mirror=True)
    b.part(3.4, 1.0, -0.3, 4.0, 1.9, 0.3, si, turn=45, mirror=True)
    b.part(1.7, -0.9, -0.12, 2.8, 1.7, 0.12, web, mirror=True)
    b.part(0.7, -0.9, -0.12, 1.75, 0.7, 0.12, web, mirror=True)
    b.part(2.6, -3.6, -0.12, 3.5, -1.5, 0.12, web, turn=-22.5, mirror=True)
    b.part(1.6, -3.3, -0.12, 2.6, -2.1, 0.12, web, mirror=True)
    b.part(-0.65, -0.7, -0.6, 0.65, 2.9, 0.6, edge)
    b.part(0.35, 2.0, -0.4, 1.1, 2.75, 0.4, mat(NIGHT, 0.68, 0.3), turn=45, mirror=True)
    b.part(-0.42, 2.9, -0.42, 0.42, 4.2, 0.42, mat(NIGHT, 0.68, 0.3))
    b.part(-0.2, 4.2, -0.22, 0.2, 5, 0.22, lamp(CRIMSON, 1.0), glow=True)
    for y in (-23.6, -20.8, -8.2):
        b.part(-0.64, y, -0.64, 0.64, y + 0.5, 0.64, ruby, glow=True)


FLAT['vampire'] = {'sword': va_sword, 'pickaxe': va_pickaxe, 'axe': va_axe, 'bow': va_bow}
FRONTS['vampire'] = va_front
BACKS['vampire'] = lambda shape, t: boards(shape, NIGHT, BLOODLEATHER, NIGHT, rivet=GOTHIC)
TRIDENTS['vampire'] = va_trident


# ───────────────────────────── Sakura: a cherry tree in bloom – a katana, a fan, a branch, petals in the wind ─────────────────────────────
PETAL = ramp('#7c1c4a', '#b83c74', '#ea6c9e', '#ff9ec2', '#ffc8dc', '#ffe8f0', '#ffffff')
BARK = ramp('#160b0d', '#2a1719', '#432728', '#613d39', '#83584e', '#ac8272')
KATANA = ramp('#1a2034', '#38425e', '#64718e', '#98a6c0', '#c8d4e6', '#eef4fc', '#ffffff')
PLUM = ramp('#14060f', '#2a0c1f', '#461534', '#69214e', '#93376b', '#c46496')
ROSEGOLD = ramp('#4a1a18', '#803a2a', '#ba6c42', '#e4a066', '#f8d09a', '#ffeed0', '#ffffff')
STAMEN = ramp('#c8681c', '#ffb43c', '#ffe48a', '#fffbe0')
GLEAM = ramp('#d8447e', '#ff80ae', '#ffbcd4', '#ffecf4', '#ffffff')
LOOKS['sakura'] = {'name': 'Sakura', 'nameEn': 'Sakura', 'full': '{Slot} Sakura', 'fullEn': 'Sakura {slot}', 'frames': 6, 'frametime': 4, 'tint': (1.0, 1.35, 1.1)}


def petal(x, y, r, deg, wide=0.62):
    """One petal from (x, y) outwards, a notch in its end."""
    at = local(x, y, deg)
    return spline(at((0, 0), (r * 0.40, r * wide * 0.62), (r * 0.82, r * wide * 0.62), (r * 1.0, r * wide * 0.24)), n=4) + at((r * 0.86, 0.0), (r * 0.86, 0.0)) + spline(at((r * 1.0, -r * wide * 0.24), (r * 0.82, -r * wide * 0.62), (r * 0.40, -r * wide * 0.62), (0, 0)), n=4)


def blossom(p, x, y, r, deg=0.0, v=0.62, drop=0.45, heart=True):
    """A cherry blossom: five petals, deep pink at their feet, nearly white at their ends, stamens in the middle."""
    whole = np.zeros((p.H, p.W), bool)
    d = np.hypot(p.x - x, p.y - y)
    for i in range(5):
        a = deg + i * 72
        m = p.poly(petal(x, y, r, a))
        side = -(p.x - x) * math.sin(math.radians(a)) + (p.y - y) * math.cos(math.radians(a))
        lit = -0.5 * math.cos(math.radians(a)) * 0.55 - 0.5 * math.sin(math.radians(a)) * 0.84
        if drop:
            p.shade(p.shift(m, 1, 1) & ~m & (p.a > 0) & ~whole, 1 - drop)
        p.fill(m, PETAL, np.clip(v - 0.34 + 0.56 * np.clip(d / r, 0, 1) + lit * 0.24 + np.where(side > 0, -0.05, 0.05), 0.12, 0.98), 0.3)
        p._over(p.edge(m), PETAL[1], 0.62)
        whole |= m
    if heart:
        for i in range(5):
            a = math.radians(deg + 36 + i * 72)
            if r > 1.5:
                p.put(p.line([(x, y), (x + math.cos(a) * r * 0.36, y + math.sin(a) * r * 0.36)], 0.24), PETAL[1], 0.8)
                p.light(p.ell(x + math.cos(a) * r * 0.38, y + math.sin(a) * r * 0.38, 0.17), STAMEN, 0.7)
        p.light(p.ell(x, y, max(0.26, r * 0.17)), STAMEN, 0.60)
    return whole


def lone(p, x, y, deg, r=0.9, v=0.8):
    """A petal in the wind."""
    m = p.poly(petal(x, y, r, deg, 0.8))
    p.fill(m, PETAL, v - 0.2 * (p.y - y), 0.2)
    p._over(p.edge(m) & p.shift(~m, -1, -1), PETAL[1], 0.6)


def bud(p, x, y, r=0.42):
    p.relief(p.ell(x, y, r), PETAL, 0.5, r, amp=0.5, line=0.5)


def branch(p, pts, w0, w1, v=0.52, picture=False, seed=3, drop=0.45):
    pts = spline(pts, n=8)
    pts = pts if picture else L(*pts)
    m = p.line(pts, w0, w1)
    p.relief(m, BARK, v, w0 * 0.45, amp=0.5, line=0.65, tex=(lumps(p.x / 0.5, p.y / 0.5, seed, 2) - 0.5) * 0.34, drop=drop)
    return m


def edge_line(p, m, line_, side, t, w=0.52, seed=4):
    """The temper line of a blade: the hardened edge – bright, in waves – and a gleam of pink that runs in it."""
    s, d, ln = K.along(p, m, line_)
    q = m & (d * side > 0) & (p.inside(m) < w + 0.16 * np.sin(s * ln * 3.1) + 0.10 * np.sin(s * ln * 7.3 + seed))
    p.fill(q, KATANA, 0.90, 0.2)
    run = np.clip(1 - np.abs(((s * 1.1 - t) % 1) - 0.5) * 3.2, 0, 1)
    p.light(q & ~p.shrink(q, 1) & p.shrink(m, 1), GLEAM, 0.10 + 0.80 * run)
    p.fill(p.edge(m) & q, KATANA, 0.99, 0)


def sa_sword(p, t):
    U, V = fields(p)
    # the long grip, bound in diamonds, a cord with a blossom hanging from its end
    cord = spline([(1.2, 0.4), (1.6, 2.2), (3.2, 2.8), (4.8, 3.7)], n=6)
    p.relief(p.line(L(*cord), 0.42), PETAL, 0.45, 0.2, line=0.5)
    blossom(p, *P(4.8, 3.7), 1.15, 20)
    handle(p, 1.2, 6.5, 1.25, ramp('#3a0e28', '#6a1c48', '#a83a70', '#e87aa8', '#ffc4da', '#fff0f6'), step=1.32, style='diamond', v=0.46)
    band(p, 1.2, 1.7, ROSEGOLD, 0.8)
    # the blade: one edge, drawn in one bow, the point cut at a slant
    mid = lambda u: -1.15 * math.sin(math.pi * min(1.0, max(0.0, (u - 7.0) / 12.8)) ** 0.92)  # noqa: E731
    us = np.linspace(7.0, 18.2, 26)
    left, right = [(u, mid(u) - 0.98) for u in us], [(u, mid(u) + 0.92) for u in us]
    m = p.poly(L(*left, (19.0, mid(19.0) - 0.70), (19.9, 0.06), (18.7, mid(18.7) + 0.86), *right[::-1]))
    line_ = L(*[(u, mid(u)) for u in np.linspace(7.0, 19.8, 30)])
    p.relief(m, KATANA, 0.50, 0.5, amp=0.42, line=0.6, drop=0, tex=np.where(V < np.interp(U, us, [mid(u) for u in us]), 0.08, -0.14))
    s, d, _ = K.along(p, m, line_)
    p._over(m & (np.abs(d - 0.36) < 0.15) & (s > 0.10) & (s < 0.80), KATANA[1], 0.75)
    edge_line(p, m, line_, -1, t, 0.60)
    p._over(p.line(L((18.2, mid(18.2) - 0.98), (18.7, mid(18.7) + 0.7)), 0.22) & m, KATANA[2], 0.7)
    band(p, 7.5, 2.15, ROSEGOLD, 0.9)
    # the guard is a blossom cast in plum and rose gold, a real one on it
    x, y = P(6.7)
    for i in range(5):
        q = p.poly(petal(x, y, 3.0, i * 72 - 45, 0.80))
        p.relief(q, ROSEGOLD, 0.58, 0.45, line=0.65, drop=0.3)
    for i in range(5):
        q = p.poly(petal(x, y, 2.45, i * 72 - 45, 0.72))
        p.relief(q, PLUM, 0.52, 0.4, line=0.5, drop=0)
    blossom(p, x, y, 2.0, -9)
    for u, v, a, r in ((11.6, -3.0, 200, 1.0), (14.6, 1.7, 30, 0.95), (10.0, 3.1, 80, 0.9), (16.4, -3.0, 150, 0.8)):
        lone(p, *P(u, v), a, r)
    glint(p, *P(17.4, mid(17.4) - 0.5), 1.4, t, 0.55)


def sa_shaft(p, u1):
    shaft(p, BARK, u1=u1, trim=ROSEGOLD, wrap=ramp('#3a0e28', '#6a1c48', '#a83a70', '#e87aa8', '#ffc4da', '#fff0f6'), step=1.3, grain=0.6, style='diamond', rings=(1.4, 5.3))
    branch(p, [(7.6, 0.2), (8.8, 1.5), (9.6, 2.7)], 0.62, 0.35)
    bud(p, *P(9.8, 2.9))
    blossom(p, *P(8.7, 1.6), 1.05, 10)
    branch(p, [(10.4, -0.2), (11.4, -1.3), (11.6, -2.0)], 0.55, 0.35)


def sa_pickaxe(p, t):
    sa_shaft(p, 15.2)
    head_(1.9, 0.02, 0.97)
    for s in (-1, 1):
        arm = [(17.2, s * 0.4), (17.8, s * 2.6), (17.2, s * 5.0), (15.4, s * 7.2), (12.0, s * 9.0), (13.9, s * 6.7), (15.0, s * 4.6), (15.4, s * 2.6), (15.1, s * 0.4)]
        m = p.poly(L(*spline(arm[:5], n=6), *spline(arm[4:], n=6)))
        line_ = L(*spline([(16.2, s * 0.4), (16.7, s * 2.6), (16.1, s * 4.8), (14.7, s * 7.0), (12.0, s * 9.0)], n=8))
        p.relief(m, KATANA, 0.50, 0.7, amp=0.5, line=0.65)
        edge_line(p, m, line_, s, t, 0.62, seed=s)
        # a twig laid along it, in flower
        branch(p, [(16.8, s * 0.6), (17.6, s * 2.0), (17.5, s * 3.6), (16.8, s * 4.8)], 0.72, 0.4, drop=0.6)
        blossom(p, *P(17.3, s * 4.4), 1.25, 30 * s)
        bud(p, *P(18.5, s * 2.6), 0.45)
        bud(p, *P(16.0, s * 6.4), 0.45)
        blossom(p, *P(14.2, s * 2.5), 1.20, 14 * s)
        branch(p, [(14.6, s * 1.0), (14.2, s * 2.4), (13.2, s * 3.4)], 0.5, 0.3)
        bud(p, *P(13.0, s * 3.6), 0.42)
        lone(p, *P(11.6, s * 5.0), 100 + 40 * s, 0.95)
    blossom(p, *P(16.3), 3.0, -45 - 18, drop=0.6)
    glint(p, *P(13.6, -7.6), 1.3, t, 0.15)
    glint(p, *P(13.6, 7.6), 1.3, t, 0.65)


def sa_axe(p, t):
    sa_shaft(p, 13.0)
    head_(3.8, 0.0, 0.90)
    # the blade is an open fan: ribs of lacquer, painted paper, an edge of steel
    x, y = P(14.4, -0.4)
    dx, dy = p.x - x, p.y - y
    # angles counted from "straight to the left of the shaft"; + towards its top
    a = np.degrees(np.arctan2(dx * R - dy * R, -(dx * R + dy * R)))
    d = np.hypot(dx, dy)
    a0, a1, n, r1 = -56.0, 60.0, 9, 7.1
    k = (a - a0) / (a1 - a0) * n
    fold_ = np.abs((k % 1) - 0.5)
    within = (a > a0) & (a < a1)
    rr = r1 - 0.28 * (1 - np.abs((k % 1) - 0.5) * 2)
    paper = within & (d < rr) & (d > 2.9)
    steel_ = within & (d < rr) & (d > rr - 0.95)
    val = 0.86 - 0.46 * np.clip((d - 2.9) / 4.6, 0, 1) ** 1.2
    p.light(paper, PETAL, np.clip(val + np.where((k % 1) < 0.5, 0.10, -0.10), 0.1, 0.98), dither=0.35)
    # a branch painted on it
    pts = [(x + math.cos(math.radians(q)) * r_, y + math.sin(math.radians(q)) * r_) for q, r_ in ((180 + 45 - 50, 3.2), (180 + 45 - 28, 4.6), (180 + 45 - 4, 5.2), (180 + 45 + 22, 5.0), (180 + 45 + 44, 5.6))]
    b = p.line(spline(pts, n=8), 0.5, 0.26) & paper
    p.fill(b, BARK, 0.36, 0.2)
    for (q, r_), s in zip(((180 + 45 - 36, 4.9), (180 + 45 - 6, 4.2), (180 + 45 + 20, 5.7), (180 + 45 + 40, 4.3)), (1.15, 1.35, 1.2, 1.0)):
        cx, cy = x + math.cos(math.radians(q)) * r_, y + math.sin(math.radians(q)) * r_
        for i in range(5):
            m = p.poly(petal(cx, cy, s, i * 72 + q)) & paper
            p.fill(m, PETAL, 0.97, 0)
            p._over(p.edge(m), PETAL[1], 0.55)
        p.light(p.ell(cx, cy, 0.25), STAMEN, 0.4)
    p._over(paper & (fold_ > 0.44), PETAL[0], 0.42)
    p.relief(steel_, KATANA, 0.64, 0.4, amp=0.5, line=0.6, drop=0.35)
    edge_ = steel_ & (d > rr - 0.42)
    p.fill(edge_, KATANA, 0.96, 0)
    p.light(steel_ & (np.abs(d - (rr - 0.62)) < 0.14), GLEAM, 0.12 + 0.8 * np.clip(1 - np.abs((k / n - t * 1.4 + 0.2)) * 5, 0, 1))
    for i in range(n + 1):
        q = math.radians(a0 + (a1 - a0) * i / n)
        # the direction of that angle, back in the picture
        ex, ey = -math.cos(q) * R + math.sin(q) * R, -math.cos(q) * R - math.sin(q) * R
        out = r1 - (0.25 if 0 < i < n else -0.1)
        rib = p.line([(x + ex * 0.6, y + ey * 0.6), (x + ex * (3.4 if 0 < i < n else out), y + ey * (3.4 if 0 < i < n else out))], 0.62 if 0 < i < n else 0.85, 0.42 if 0 < i < n else 0.7)
        p.relief(rib, PLUM if 0 < i < n else ROSEGOLD, 0.60, 0.3, amp=0.5, line=0.6, drop=0.35)
    # behind it a tassel, flowers on the pivot
    p.relief(p.line(L(*spline([(14.6, 0.6), (15.6, 2.4), (14.9, 3.8)], n=6)), 0.45), PETAL, 0.4, 0.2, line=0.5)
    for i in range(5):
        p.relief(p.line(L((14.8, 3.9), (12.6 - 0.25 * abs(i - 2) * -1, 3.9 + (i - 2) * 0.55 + 0.8)), 0.55, 0.42), PETAL, 0.44 + 0.10 * (i % 2), 0.25, line=0.5, drop=0.3)
    p.relief(p.ell(*P(14.9, 3.9), 0.72), ROSEGOLD, 0.64, 0.5, line=0.6)
    branch(p, [(16.8, 0.2), (18.2, 1.4), (18.6, 2.8)], 0.6, 0.35)
    blossom(p, *P(18.5, 2.6), 1.3, 40)
    blossom(p, x + 0.3, y + 0.3, 2.35, -45 - 18, drop=0.6)
    p.relief(p.poly(L((15.6, -0.6), (18.6, -0.5), (19.4, 0), (18.6, 0.5), (15.6, 0.6))), ROSEGOLD, 0.64, 0.4, line=0.6)
    lone(p, *P(9.6, 2.6), 120, 0.95)
    lone(p, *P(11.0, 4.8), 60, 0.8)


def sa_bow(p, t, state):
    bend = PULL[state][1]
    nock = string(p, state, GLEAM, t)
    line_ = bow_line(bend)
    for side, limb in limbs(line_):
        # twigs on the back of a grown branch, most of them in flower
        for i, (f, ln, r) in enumerate(((0.34, 1.5, 1.30), (0.52, 2.1, 1.55), (0.70, 1.7, 1.35), (0.86, 1.1, 1.05))):
            (x, y), (dx, dy) = walk(limb, f)
            tx, ty = x - R * ln * 0.80 + dx * ln * 0.55, y - R * ln * 0.80 + dy * ln * 0.55
            branch(p, [(x, y), ((x + tx) / 2 - dx * 0.2, (y + ty) / 2 - dy * 0.2), (tx, ty)], 0.62, 0.35, picture=True, drop=0.3)
            blossom(p, tx, ty, r, 20 + i * 31)
        m = branch(p, limb, 1.45, 0.75, picture=True, seed=8)
        for f in (0.30, 0.46, 0.62, 0.78):         # bound with cord
            (x, y), (dx, dy) = walk(limb, f)
            q = p.line([(x - dy * 0.9, y + dx * 0.9), (x + dy * 0.9, y - dx * 0.9)], 0.62) & p.grow(m, 1)
            p.relief(q, ROSEGOLD if f in (0.30, 0.62) else PETAL, 0.60, 0.3, line=0.55)
        for f, r, o in ((0.44, 1.0, 0.7), (0.74, 0.9, 0.6)):
            (x, y), _ = walk(limb, f)
            blossom(p, x + R * o, y + R * o, r, 50)
        (x, y), (dx, dy) = walk(limb, 0.97)
        p.relief(p.ell(x, y, 0.72), ROSEGOLD, 0.64, 0.5, line=0.6)
        bud(p, x + dx * 0.8, y + dy * 0.8, 0.52)
    s = (p.x - p.y) / 1.35
    p.relief(p.line([Q(5.0, 0.22), Q(5.0, -0.22)], 1.65), ramp('#3a0e28', '#6a1c48', '#a83a70', '#e87aa8', '#ffc4da', '#fff0f6'), 0.46, 0.6, line=0.65, tex=np.where(np.abs((s % 1) - 0.5) * 2 + np.abs((p.x + p.y - sum(Q(5.0, 0))) * R) / 0.8 * 0.9 < 0.95, 0.30, -0.16))
    for b in (0.25, -0.25):
        p.relief(p.ell(*Q(4.9, b), 1.0), ROSEGOLD, 0.62, 0.5, line=0.6)
        blossom(p, *Q(4.9, b), 1.25, 12, drop=0.3)
    tip = arrow(p, state, nock, KATANA, PETAL, PLUM, t, ((1.7, 0), (0.3, 0.75), (-0.9, 0.55), (-0.9, -0.55), (0.3, -0.75)), glows=False)
    if tip:
        p.light(p.line([on_arrow(tip)(-0.8, 0), on_arrow(tip)(1.4, 0)], 0.24), GLEAM, 0.85)


def sa_shape():
    out = np.zeros((88, 48), bool)
    p = Pic(12, 22, 4)
    for cx, cy, rx, ry in ((6, 5.0, 4.9, 5.05), (6, 17.0, 4.9, 5.05), (3.7, 11, 3.75, 6.6), (8.3, 11, 3.75, 6.6)):
        out |= p.ell(cx, cy, rx, ry)
    return out


def sa_front(t):
    f = Face(681)
    p = f.p
    f.shape = sa_shape()
    # an evening: a pale moon, a mountain with snow, mist
    sky_ = ramp('#2c0c30', '#521846', '#86285e', '#bf4478', '#ec7898', '#ffb0b8', '#ffdcd0')
    n = drift(p.x / 3.6, p.y / 0.9, t, 1, 0, 9, 2)
    p.fill(p.all, sky_, np.clip(0.02 + p.y / 22 * 1.05 + 0.10 * (n - 0.5), 0, 0.98), 0.5)
    d = np.hypot(p.x - 7.7, p.y - 5.4)
    p.light(d < 2.7, ramp('#ffc8c8', '#ffe2da', '#fff6ee', '#ffffff'), 0.74 - 0.22 * (d / 2.7) + 0.14 * (lumps(p.x / 0.9, p.y / 0.9, 3) - 0.5), halo=0.9, halo_col='#ff9cb4')
    top = lambda x: 9.6 + abs(x - 3.6) * 0.86 + 0.25 * np.sin(x * 4.1)  # noqa: E731
    hill = p.y > np.array([top(x) for x in p.x[0]])[None]
    p.fill(hill, ramp('#3a1640', '#552458', '#7a3c74', '#a4608e', '#cc8ca8'), np.clip(0.42 + 0.10 * (p.y - 11) / 6 + np.where(p.x < 3.6, 0.16, -0.10), 0, 0.98), 0.4)
    snow_ = hill & (p.y < np.array([top(x) + 1.5 + 0.55 * math.sin(x * 5.2) for x in p.x[0]])[None])
    p.fill(snow_, PETAL, np.where(p.x < 3.6, 0.95, 0.74), 0.2)
    p.fill(p.y > 17.6 + 0.4 * np.sin(p.x * 1.3), ramp('#5a2050', '#8a3466', '#c05a84', '#ee92aa'), np.clip(0.3 + 0.5 * wave(p.y / 1.4 + 0.2 * np.sin(p.x * 2), t * 1.0), 0, 0.98), 0.3)
    # the branch across it
    for pts, w0, w1 in (([(-0.4, 16.2), (2.0, 14.4), (4.2, 13.6), (6.6, 11.2), (9.2, 10.2), (12.2, 8.0)], 1.5, 0.6), ([(3.4, 13.8), (4.0, 10.6), (3.2, 7.4), (3.8, 4.4)], 0.9, 0.4), ([(7.6, 10.8), (9.0, 12.8), (10.8, 13.6)], 0.8, 0.4)):
        m = branch(p, pts, w0, w1, picture=True)
        f.up(m & f.shape, 2.35)
    for x, y, r, a in ((3.8, 3.9, 1.35, 10), (2.6, 7.4, 1.25, 40), (4.4, 9.4, 1.1, 70), (10.2, 9.0, 1.45, 25), (10.6, 13.6, 1.35, 5), (1.7, 14.8, 1.4, 55), (9.0, 6.9, 0.0, 0)):
        if r:
            blossom(p, x, y, r, a)
            f.up(p.ell(x, y, r * 0.8), 2.6)
    # one great blossom in front
    m = blossom(p, 6, 14.4, 4.1, -90, 0.66, 0.7)
    f.up(m, 2.6)
    f.up(p.ell(6, 14.4, 2.5) & m, 2.9)
    c = p.ell(6, 14.4, 0.95)
    p.relief(c, ROSEGOLD, 0.66, 0.6, line=0.55)
    p.light(p.ell(6, 14.4, 0.55), STAMEN, 0.70 + 0.2 * math.sin(TAU * t), halo=0.3)
    f.up(c, 3.2)
    for x, y, a in ((9.4, 17.8, 20), (2.4, 18.4, 140), (8.6, 2.6, 60), (5.9, 7.6, 200), (3.9, 19.9, 80)):
        lone(p, x, y, a, 0.85)
    e = rim(p, f.shape, PLUM, 1.0, 0.60)
    f.up(e, 2.35)
    q = f.shape & (np.abs(K.ndi.distance_transform_edt(np.pad(f.shape, 2))[2:-2, 2:-2] - 2.0) < 0.6)
    p.fill(q, ROSEGOLD, 0.66 + 0.16 * np.where(p.x + p.y < 17, 1, -1), 0)
    for x, y in ((1.55, 5.3), (10.45, 5.3), (1.55, 16.7), (10.45, 16.7)):
        p.relief(p.ell(x, y, 0.72), ROSEGOLD, 0.66, 0.5, line=0.6)
    p.a[~f.shape] = 0
    return f


def flower_card(b, x, y, z, r, deg=0.0, back=True):
    """A blossom cut out of a thin plate, on both sides of the model (its picture is clear round it)."""
    def paint(a, time, side):
        a.a[:] = 0
        if side != 'front':
            return
        p = Pic(a.w / 4, a.h / 4, 4)
        blossom(p, p.w / 2, p.h / 2, r, deg - 90, 0.66)
        q = p.array()
        q[..., 3] = np.where(q[..., 3] > 110, 255, 0)
        a.a[:] = q[:a.h, :a.w]
    b.part(x - r, y - r, -z if back else z - 0.05, x + r, y + r, z, paint)


def sa_trident(b):
    st, rg = mat(KATANA, 0.62, 0.35, 0.05, 0.4, then=vein(GLEAM, 0.14, 1.5, 6.0)), mat(ROSEGOLD, 0.60, tex=0.05)
    bk = mat(BARK, 0.50, 0.35, 0.34, 0.4)
    silk = ramp('#3a0e28', '#6a1c48', '#a83a70', '#e87aa8', '#ffc4da', '#fff0f6')
    pole(b, bk, wound(silk, 1.3, 'diamond', 0.46), rg, lamp(GLEAM))
    b.part(-1.05, -4.2, -1.0, 1.05, -2.6, 1.0, rg)
    # a sai: a long point, two short ones that lean out and turn up again
    b.part(-2.3, -2.4, -0.7, 2.3, -1.3, 0.7, mat(PLUM, 0.56, tex=0.05))
    b.part(1.7, -2.2, -0.62, 3.1, -1.2, 0.62, rg, turn=22.5, mirror=True)
    b.part(2.4, -1.5, -0.5, 3.3, 0.9, 0.5, st, turn=-22.5, mirror=True)
    b.part(2.75, 0.6, -0.42, 3.45, 2.6, 0.42, st, mirror=True)
    b.part(2.9, 2.6, -0.28, 3.3, 3.7, 0.28, mat(KATANA, 0.80, 0.2, 0.0, 0.2), mirror=True)
    b.part(-0.68, -1.4, -0.6, 0.68, 2.6, 0.6, st)
    b.part(-0.50, 2.6, -0.45, 0.50, 4.0, 0.45, mat(KATANA, 0.74, 0.3, 0.04, 0.3))
    b.part(-0.24, 4.0, -0.25, 0.24, 5, 0.25, mat(KATANA, 0.88, 0.2, 0.0, 0.0))
    b.part(1.15, -1.4, -0.35, 1.7, 0.9, 0.35, bk, turn=-22.5, mirror=True)
    # flowers: a great one in the middle, small ones on the twigs and the shaft
    flower_card(b, 0, -1.7, 1.25, 2.1)
    b.part(-0.4, -2.1, -1.45, 0.4, -1.3, 1.45, lamp(STAMEN), glow=True, turn=45)
    flower_card(b, 2.0, 0.9, 0.6, 1.0, 30)
    flower_card(b, -2.0, 0.9, 0.6, 1.0, 10)
    flower_card(b, 0.8, -7.4, 0.75, 1.05, 20)
    flower_card(b, -0.8, -8.8, 0.72, 0.85, 50)
    b.part(0.5, -7.2, -0.3, 1.0, -5.6, 0.3, bk, turn=-22.5)


FLAT['sakura'] = {'sword': sa_sword, 'pickaxe': sa_pickaxe, 'axe': sa_axe, 'bow': sa_bow}
FRONTS['sakura'] = sa_front
BACKS['sakura'] = lambda shape, t: boards(shape, BARK, PLUM, ROSEGOLD)
TRIDENTS['sakura'] = sa_trident


# ───────────────────────────── Smoczy: a golden dragon – scales, a red mane, eyes of jade, a blade between its teeth ─────────────────────────────
DRAKE = ramp('#341204', '#66290a', '#a05210', '#d48a1c', '#f4bc3c', '#ffe084', '#fffbd8')
MANE = ramp('#2a0408', '#580a12', '#921418', '#ce2c1c', '#f45c2a', '#ff9a54')
HORN = ramp('#4c3826', '#806648', '#b4986e', '#dcc79a', '#f6eac8', '#ffffff')
JADE = ramp('#04403a', '#0a8674', '#22d4ac', '#90ffe0', '#f0fffa')
SILK = ramp('#22040a', '#480a14', '#78121c', '#a81e24', '#d43c30', '#f4785a')
SUNSTEEL = ramp('#4a2208', '#8c4c12', '#cc8a2a', '#f2c45c', '#ffe8a4', '#fffbe4', '#ffffff')
LOOKS['dragon'] = {'name': 'Smoczy', 'nameEn': 'Dragon', 'full': 'Smoczy {slot}', 'fullFeminine': 'Smocza {slot}', 'fullEn': 'Dragon {slot}', 'frames': 6, 'frametime': 4, 'tint': (1.0, 1.3, 1.6)}


def scaled(p, m, line_, size=0.85, mat_=DRAKE, v=0.54, belly=None, bevel=0.6, line=0.65, drop=0.45, flip=1, seed=0):
    """A body in scales that lie along a line, each lit at its rim; belly: the material of its smooth under side (flip says which side)."""
    s, d, ln = K.along(p, m, line_)
    a, b = s * ln / size, d / size
    best = np.full(a.shape, -9.0)
    for o in (0, 1):
        r = np.floor((a - o) / 2) * 2 + o
        q = (b + 0.5 * ((r // 1) % 2)) % 1 - 0.5
        f = a - r - 0.0
        e = np.where(f < 1.55, 1 - np.hypot(q * 1.9, np.clip(f - 0.55, 0, 9) / 1.0), -1)
        best = np.where(e > 0, np.maximum(best, r * 100 + np.clip(e, 0, 0.99)), best)
    e = best - np.floor(best / 100) * 100
    tex = np.where(best < 0, -0.26, np.where(e < 0.24, 0.20, 0.10 - 0.22 * e))
    p.relief(m, mat_, v, bevel, amp=0.46, line=line, tex=tex, drop=drop)
    if belly is not None:
        wide = max(0.4, float(np.abs(d[m]).max()) if m.any() else 1)
        q = m & (d * flip > wide * 0.30)
        p.fill(q, belly, 0.60 - 0.30 * (np.abs(((s * ln / 0.7) % 1) - 0.5) > 0.34) - 0.12 * (d * flip / wide), 0.2)
    return s, d, ln


def fins(p, line_, f0, f1, n, size, side, mat_=MANE, lean=0.5, v=0.56):
    """A crest of flames along a line, on one of its sides; the tallest in the middle."""
    for i in range(n):
        f = f0 + (f1 - f0) * i / max(1, n - 1)
        (x, y), (dx, dy) = walk(line_, f)
        nx, ny = -dy * side, dx * side
        h = size * (0.72 + 0.28 * math.sin(math.pi * i / max(1, n - 1)))
        w = size * 0.52
        p.relief(p.poly([(x - dx * w, y - dy * w), (x + nx * h * 0.55 - dx * w * 0.5, y + ny * h * 0.55 - dy * w * 0.5), (x + nx * h + dx * h * lean, y + ny * h + dy * h * lean), (x + dx * w * 0.9, y + dy * w * 0.9)]), mat_, v + 0.06 * (i % 2), 0.35, amp=0.5, line=0.65, drop=0.35)


def drake_head(p, x, y, deg, s, t, up=1, bite=16.0, part='all', mane=True, whisker=True):
    """A dragon's head from its side, looking along deg. up: which way its brow is (1: to the left of the way it looks).
    part: 'low' the jaw, the mane, the horns behind – 'top' the skull over what it bites – 'all' both."""
    at_ = local(x, y, deg if up > 0 else deg + 180, s, 1 if up > 0 else -1)

    def turned(pts, a, ox=-1.0, oy=0.45):
        c, q = math.cos(math.radians(a)), math.sin(math.radians(a))
        return [(ox + (px - ox) * c - (py - oy) * q, oy + (px - ox) * q + (py - oy) * c) for px, py in pts]
    small = s < 1.0      # few pixels: thinner outlines, no slit in the eye, two fangs instead of a row of dots
    ln_ = 0.42 if small else 0.7
    if part in ('all', 'low'):
        if mane:
            for (bx, by), (tx, ty), w, v in (((-1.0, 0.9), (-3.3, 2.9), 1.5, 0.40), ((-1.5, 0.3), (-4.3, 1.4), 1.6, 0.50), ((-1.6, -0.5), (-4.6, -0.3), 1.6, 0.58), ((-1.2, -1.1), (-3.9, -1.7), 1.3, 0.52)):
                a, b = at_((bx, by), (tx, ty))
                m = p.poly(tongue(a, b, w * s, -0.14 * up))
                p.relief(m, MANE, v, 0.5 * s, amp=0.5, line=0.65, drop=0.4)
        for k, v in ((0.35, 0.50), (0.0, 0.66)):       # two horns, the far one darker
            q = spline(at_((-0.7 + k, -1.2), (-1.8 + k, -2.3), (-3.0 + k, -2.75), (-4.0 + k, -2.65)), n=6)
            m = p.line(q, 0.95 * s, 0.24 * s)
            sq, _, lq = K.along(p, m, q)
            p.relief(m, HORN, v, 0.4 * s, amp=0.45, line=0.65, tex=np.where((sq * lq / 0.62) % 1 < 0.3, -0.16, 0.04), drop=0.4)
        jaw = turned([(-1.5, 0.35), (0.0, 0.55), (1.5, 0.78), (2.75, 0.52), (2.9, 0.95), (2.1, 1.35), (0.7, 1.50), (-0.7, 1.55), (-1.6, 1.1)], bite)
        mouth = at_((-0.6, 0.0), *turned([(2.5, 0.75), (0.2, 1.0), (-0.9, 0.9)], bite))
        p.fill(p.poly(mouth), SILK, 0.16, 0)
        p.relief(p.poly(at_(*jaw)), DRAKE, 0.56 if small else 0.48, 0.5 * s, amp=0.5, line=ln_)
        for q in ((0.7, 0.55, 0.55), (1.5, 0.62, 0.5), (2.35, 0.55, 0.85)) if not small else ((2.3, 0.55, 0.95),):
            p.fill(p.poly(at_(*turned([(q[0] - 0.24, q[1] + 0.25), (q[0] + 0.02, q[1] - q[2]), (q[0] + 0.28, q[1] + 0.25)], bite))), HORN, 0.90, 0)
        p.relief(p.poly(at_(*turned([(0.2, 1.4), (0.5, 2.4), (1.3, 1.4)], bite))), DRAKE, 0.56, 0.3 * s, amp=0.5, line=0.65)
    if part in ('all', 'top'):
        skull_ = [(-1.8, 0.65), (-2.0, -0.4), (-1.5, -1.35), (-0.5, -1.75), (0.45, -1.35), (1.3, -1.15), (2.1, -1.45), (2.9, -1.30), (3.3, -0.65), (3.1, -0.05), (2.3, -0.02), (1.2, 0.20), (0.0, 0.35), (-0.8, 0.95)]
        m = p.poly(at_(*skull_))
        p.shade(p.shift(m, 1, 1) & ~m & (p.a > 0), 0.55)
        p.relief(m, DRAKE, 0.66 if small else 0.60, 0.6 * s, amp=0.5, line=ln_)
        # scales on its cheek, a plate over the nose
        for cx, cy in ((-1.35, 0.25), (-0.75, 0.15), (-1.45, -0.35), (-0.95, -0.35), (-0.25, 0.0)) if not small else ():
            q = p.ell(*at_((cx, cy)), 0.30 * s)
            p.fill(q & ~p.shift(q, -1, -1), DRAKE, 0.28, 0)
        p.relief(p.poly(at_((0.4, -1.2), (1.3, -1.0), (2.1, -1.25), (2.0, -0.75), (1.0, -0.62))), DRAKE, 0.78, 0.25 * s, amp=0.4, line=0.4, drop=0)
        for q in ((0.55, 0.12, 0.62), (1.35, 0.05, 0.60), (2.15, -0.08, 0.62), (2.85, -0.12, 1.05)) if not small else ((1.1, 0.05, 0.7), (2.7, -0.12, 1.1)):
            p.fill(p.poly(at_((q[0] - 0.24, q[1] - 0.1), (q[0] + 0.04, q[1] + q[2]), (q[0] + 0.28, q[1] - 0.1))), HORN, 0.92, 0)
        p.put(p.ell(*at_((2.72, -0.92)), 0.20 * s), '#2a0a02', 0.95)
        eye = p.poly(at_((-0.70, -0.60), (0.05, -1.08), (0.65, -0.62), (0.0, -0.34)))
        p._over(p.grow(eye, 1) & m, DRAKE[0], 0.85)
        p.light(eye, JADE, 0.74 + 0.18 * math.sin(TAU * t), halo=0.3)
        if not small:
            p.put(p.line([at_((0.05, -0.95)), at_((0.0, -0.42))], 0.25) & eye, '#04302a', 0.9)
        p.relief(p.poly(at_((-1.1, -1.1), (-0.2, -1.85), (0.75, -1.25), (0.70, -0.86), (-0.05, -1.22), (-0.85, -0.75))), DRAKE, 0.80, 0.3 * s, amp=0.45, line=ln_, drop=0.2 if small else 0.4)
        if whisker:
            q = spline(at_((2.6, -0.5), (2.9, 0.6), (2.2, 1.9), (2.7, 3.0)), n=6)
            p.relief(p.line(q, 0.34 * s, 0.2 * s), DRAKE, 0.74, 0.2, line=0.55, drop=0.3)


def dr_sword(p, t):
    U, V = fields(p)
    handle(p, 2.2, 5.4, 1.2, SILK, rings=(2.5,), trim=DRAKE)
    for u in (3.2, 4.1, 5.0):
        p.fill(p.line(L((u - 0.3, -0.6), (u + 0.3, 0.6)), 0.24), DRAKE, 0.80, 0)
    drake_head(p, *P(6.9, -0.5), -45 - 9, 1.14, t, 1, 34, 'low')
    # a broad sabre of sun-coloured steel, clouds cut into its back
    left = [(7.6, -0.75), (11.0, -1.15), (14.0, -1.75), (16.4, -1.9), (18.4, -1.2), (19.8, 0.05)]
    right = [(7.6, 0.85), (11.0, 0.95), (13.6, 1.35), (14.3, 1.95), (15.1, 1.35), (16.4, 1.45), (17.1, 1.75), (17.8, 1.10), (19.8, 0.05)]
    m = p.poly(L(*spline(left, n=5), *spline(right, n=3)[::-1]))
    p.relief(m, SUNSTEEL, 0.54, 0.7, amp=0.5, line=0.65, drop=0.3, tex=np.where(V < -0.1, 0.08, -0.12))
    e = m & (V < 0) & (p.inside(m) < 0.5)
    p.fill(e, SUNSTEEL, 0.90, 0.2)
    p.fill(p.edge(m) & (V < 0), WHITE, 0.9, 0)
    # its breath runs up the blade
    br = p.poly(L((7.6, 0.45), (10.0, 0.62), (12.6, 0.50), (15.2, 0.12), (17.6, -0.25), (14.6, -0.55), (11.6, -0.45), (9.0, -0.25))) & m
    p._over(p.grow(br, 1) & m & ~br, SUNSTEEL[0], 0.55)
    p.light(br, FLAME, np.clip(0.52 + 0.42 * wave(U / 5, t) - 0.30 * np.clip((U - 14) / 4, 0, 1) + 0.24 * (drift(U / 1.1, V / 0.6, t, 2, 0, 3) - 0.5), 0.1, 0.98), halo=0.5)
    drake_head(p, *P(6.9, -0.5), -45 - 9, 1.14, t, 1, 34, 'top')
    # its tail is the end of the grip
    q = L(*spline([(2.2, 0.1), (1.2, -0.7), (0.9, 0.4), (1.7, 1.2), (2.6, 0.9)], n=6))
    tail = p.line(q, 1.15, 0.5)
    p.relief(tail, DRAKE, 0.58, 0.5, amp=0.5, line=0.65)
    p.relief(p.poly(L((2.3, 0.7), (2.9, 2.0), (3.2, 1.0), (2.9, 0.4))), MANE, 0.56, 0.3, line=0.6)
    glint(p, *P(17.6, -1.0), 1.5, t, 0.6)


def dr_shaft(p, u1):
    shaft(p, LEATHER, u1=u1, trim=DRAKE, wrap=SILK, rings=(1.4, 5.3))
    # a dragon's tail wound round it
    U, V = fields(p)
    for i, u in enumerate((6.6, 8.2, 9.8, 11.4) if u1 > 13 else (6.6, 8.1, 9.6, 11.1)):
        q = p.line(L((u - 0.55, -0.72), (u + 0.55, 0.72)), 0.95 + i * 0.07)
        p.relief(q, DRAKE, 0.56, 0.45, amp=0.5, line=0.65, tex=np.where(np.abs((V * 1.6) % 1 - 0.5) < 0.2, -0.12, 0.06), drop=0.5)


def dr_pickaxe(p, t):
    U, V = fields(p)
    dr_shaft(p, 15.2)
    head_(2.6, 0.02, 0.93)
    for s in (-1, 1):
        # two necks part from the shaft, each head holds a spike of steel
        neck = L(*spline([(15.4, s * 0.2), (17.2, s * 1.8), (17.5, s * 3.6), (16.5, s * 5.2)], n=8))
        fins(p, neck, 0.16, 0.86, 5, 1.5, -s, lean=0.5)
        tip = (11.9, s * 9.1)
        spike = p.poly(L(*spline([(15.4, s * 5.7), (14.6, s * 7.3), tip], n=5), *spline([tip, (13.6, s * 6.6), (14.3, s * 5.2)], n=5)))
        x, y = P(16.3, s * 5.3)
        tx, ty = P(*tip)
        deg = math.degrees(math.atan2(ty - y, tx - x))
        drake_head(p, x, y, deg, 0.94, t, 1 if s < 0 else -1, 20, 'low', mane=False)
        p.relief(spike, SUNSTEEL, 0.58, 0.5, amp=0.5, line=0.65)
        p.light(p.line(L((15.2, s * 5.8), (14.2, s * 7.0), (12.9, s * 8.3)), 0.36, 0.2) & spike, FLAME, 0.50 + 0.42 * wave(np.abs(V) / 5, t), halo=0.4)
        scaled(p, p.line(neck, 2.2, 1.7), neck, 0.78, belly=SILK, flip=s)
        drake_head(p, x, y, deg, 0.94, t, 1 if s < 0 else -1, 20, 'top', mane=False, whisker=False)
    # where they part: a stone in gold
    p.relief(p.poly(L((13.6, 0), (15.2, -1.75), (17.4, -1.35), (18.6, 0), (17.4, 1.35), (15.2, 1.75))), DRAKE, 0.60, 0.6, amp=0.5, line=0.7)
    K.gem_pic(p, p.poly(L((14.5, 0), (15.9, -1.05), (17.4, 0), (15.9, 1.05))), JADE, 0.55 + 0.05 * math.sin(TAU * t), lit=True, halo=0.6)
    for v in (-0.9, 0, 0.9):
        p.relief(p.poly(L((17.7, v - 0.5), (19.8 - abs(v) * 0.9, v * 1.5), (17.7, v + 0.5))), MANE, 0.58, 0.3, amp=0.5, line=0.65)


def dr_axe(p, t):
    U, V = fields(p)
    dr_shaft(p, 12.4)
    head_(3.7, 0.0, 0.90)
    # the head looks away from the shaft, its mane behind it, an axe's blade between its teeth
    drake_head(p, *P(15.0, -0.3), -135 + 8, 1.24, t, -1, 34, 'low')
    outer = spline([(8.2, -5.4), (10.2, -7.2), (13.0, -8.2), (15.8, -8.0), (18.2, -6.9), (19.8, -5.2)], n=8)
    inner = spline([(19.8, -5.2), (17.6, -4.9), (15.8, -4.0), (15.4, -2.2), (13.4, -2.0), (12.6, -3.6), (10.8, -4.8), (8.2, -5.4)], n=6)
    m = p.poly(L(*outer, *inner))
    p.relief(m, SUNSTEEL, 0.52, 0.8, amp=0.5, line=0.65, drop=0.45)
    e = m & p.poly(L(*outer, *[(u + (14 - u) * 0.10, v + 0.95) for u, v in outer[::-1]]))
    p.fill(e, SUNSTEEL, 0.88, 0.2)
    p.fill(p.edge(m) & e, WHITE, 0.9, 0)
    br = p.poly(L((14.5, -1.8), (15.2, -4.0), (17.6, -5.8), (15.0, -5.6), (13.4, -6.3), (13.0, -5.4), (10.6, -5.8), (12.8, -4.4), (13.8, -1.8))) & p.shrink(m, 1)
    p._over(p.grow(br, 1) & m & ~br, SUNSTEEL[0], 0.5)
    p.light(br, FLAME, np.clip(0.60 + 0.36 * wave(-V / 5, t) - 0.10 * (-V - 2) / 4 + 0.24 * (drift(U / 0.8, V / 1.1, t, 0, -2, 3) - 0.5), 0.1, 0.98), halo=0.5)
    drake_head(p, *P(15.0, -0.3), -135 + 8, 1.24, t, -1, 34, 'top')
    glint(p, *P(12.6, -7.4), 1.6, t, 0.4)


def dr_bow(p, t, state):
    bend = PULL[state][1]
    line_ = bow_line(bend)
    nock = string(p, state, FLAME, t, ends=[walk(limb, 0.76)[0] for _, limb in limbs(line_)])
    for side, limb in limbs(line_):
        # each limb is a dragon: a crest on its back, the string held behind its head
        body = limb[:int(len(limb) * 0.72)]
        fins(p, body, 0.22, 0.98, 6, 1.75, -1 if side > 0 else 1, lean=0.6)
        scaled(p, p.line(body, 1.95, 1.45), body, 0.78, belly=SILK, flip=1 if side > 0 else -1)
        (x, y), (dx, dy) = walk(limb, 0.73)
        deg = math.degrees(math.atan2(dy - R * 0.30, dx - R * 0.30))
        drake_head(p, x, y, deg, 0.80, t, 1 if side > 0 else -1, 20, mane=False, whisker=False)
    p.relief(p.line([Q(5.0, 0.20), Q(5.0, -0.20)], 1.7), SILK, 0.52, 0.6, line=0.65, tex=0.24 * np.sin(TAU * (p.x - p.y) / 1.1))
    for b in (0.245, -0.245):
        p.relief(p.ell(*Q(4.9, b), 1.1), DRAKE, 0.62, 0.5, line=0.65)
    x, y = Q(5.15, 0)
    p.relief(p.poly(K.star_pts(x, y, 1.35, 1.2, 4, a0=0)), DRAKE, 0.62, 0.45, line=0.65)
    K.gem_pic(p, p.ell(x, y, 0.80), JADE, 0.55 + 0.05 * math.sin(TAU * t), lit=True, halo=0.5)
    arrow(p, state, nock, FLAME, MANE, DRAKE, t, ((1.7, 0), (0.4, 0.62), (-1.2, 1.25), (-0.5, 0.35), (-1.0, 0), (-0.5, -0.35), (-1.2, -1.25), (0.4, -0.62)))


def dr_front(t):
    # horns stand over the upper edge
    f = Face(691)
    p = f.p
    plate_ = p.poly([(0, 6.2), (1.2, 5.0), (3.2, 4.4), (4.4, 3.4), (6, 2.2), (7.6, 3.4), (8.8, 4.4), (10.8, 5.0), (12, 6.2), (12, 14.4), (10.6, 18.0), (8.4, 20.6), (6, 22.2), (3.6, 20.6), (1.4, 18.0), (0, 14.4)])
    horns = np.zeros((p.H, p.W), bool)
    lines = {}
    for s in (-1, 1):
        X = lambda x: 6 + s * x  # noqa: E731, B023
        lines[s] = spline([(X(1.7), 8.0), (X(3.4), 6.6), (X(4.7), 4.4), (X(4.6), 2.0), (X(3.5), -0.1)], n=8)
        horns |= p.line(lines[s], 2.0, 0.6)
    f.shape = plate_ | (horns & (p.y < 8))
    # red scales, gold rim
    size = 1.5
    r = np.floor(p.y / (size * 0.62))
    val = np.full(p.x.shape, 0.2)
    for o in (1, 0):
        row = r - o
        cx = (np.floor(p.x / size - 0.5 * (row % 2)) + 0.5 + 0.5 * (row % 2)) * size
        cy = row * size * 0.62 + size * 0.45
        d = np.hypot((p.x - cx) / 0.96, p.y - cy) / (size * 0.62)
        inn = (d < 1) & (p.y >= row * size * 0.62)
        val = np.where(inn, np.where(d > 0.76, 0.18, 0.62 - 0.34 * (p.y - row * size * 0.62) / size), val)
    p.fill(p.all, MANE, val * 0.86 - 0.10 * np.clip(np.abs(p.x - 6) / 6, 0, 1), 0.35)
    e = rim(p, plate_, DRAKE, 0.95, 0.58)
    f.up(e & plate_, 2.35)
    # the mane: flames on both sides of the face
    for s in (-1, 1):
        X = lambda x: 6 + s * x  # noqa: E731, B023
        for (a, b), (c, d), w, v in (((2.6, 13.4), (4.6, 17.6), 1.8, 0.46), ((3.0, 11.8), (5.5, 14.8), 1.9, 0.54), ((3.0, 10.2), (5.7, 11.4), 1.8, 0.62), ((2.8, 8.8), (5.4, 8.0), 1.7, 0.56)):
            m = p.poly(tongue((X(a), b), (X(c), d), w, 0.12 * s))
            p.relief(m, MANE, v, 0.5, amp=0.5, line=0.7, drop=0.6)
            f.up(m, 2.5)
    # the lower jaw, fire in the open mouth
    jaw = p.poly([(3.4, 15.0), (8.6, 15.0), (8.3, 18.2), (7.2, 19.8), (4.8, 19.8), (3.7, 18.2)])
    p.relief(jaw, DRAKE, 0.50, 0.7, amp=0.5, line=0.7, drop=0.7)
    f.up(jaw, 2.7)
    mouth = p.poly([(3.9, 14.6), (8.1, 14.6), (7.7, 17.6), (6.8, 18.5), (5.2, 18.5), (4.3, 17.6)])
    p.light(mouth, FLAME, np.clip(0.34 + 0.44 * K.smooth((p.y - 14.8) / 3.4) + 0.36 * (drift(p.x / 0.9, p.y / 1.2, t, 0, -2, 6) - 0.5), 0.08, 0.98), halo=0.5)
    for x, w, h in ((4.65, 0.85, 1.9), (5.6, 0.7, 1.1), (6.4, 0.7, 1.1), (7.35, 0.85, 1.9)):
        q = p.poly([(x - w / 2, 18.7), (x, 18.7 - h), (x + w / 2, 18.7)])
        p.relief(q, HORN, 0.72, 0.35, line=0.6, drop=0.3)
    # horns, brows, eyes
    for s in (-1, 1):
        X = lambda x: 6 + s * x  # noqa: E731, B023
        h = p.line(lines[s], 2.0, 0.6)
        sq, _, lq = K.along(p, h, lines[s])
        p.relief(h, HORN, 0.60, 0.7, amp=0.46, line=0.7, tex=np.where((sq * lq / 0.95) % 1 < 0.28, -0.18, 0.04), drop=0.6)
        f.up(h & f.shape & (p.y > 4), 2.8)
        f.up(h & f.shape & (p.y <= 4), 2.35)
        ear = p.poly([(X(2.9), 9.2), (X(4.9), 9.0), (X(5.3), 10.6), (X(3.2), 11.0)])
        p.relief(ear, DRAKE, 0.56, 0.5, amp=0.5, line=0.7, drop=0.6)
        f.up(ear, 2.7)
        cheek = p.poly([(X(0.8), 8.4), (X(3.3), 8.6), (X(3.7), 11.2), (X(3.2), 13.6), (X(1.4), 14.0)])
        p.relief(cheek, DRAKE, 0.54, 0.7, amp=0.5, line=0.7, drop=0.5)
        f.up(cheek, 2.8)
        for cx, cy in ((2.7, 11.8), (2.1, 12.6), (3.0, 12.9)):
            q = p.ell(X(cx), cy, 0.42)
            p.fill(q & ~p.shift(q, -1, -1), DRAKE, 0.28, 0)
        eye = p.poly([(X(0.95), 10.75), (X(3.1), 9.3), (X(3.35), 10.3), (X(2.0), 11.2)])
        p.put(p.grow(eye, 1), '#2a0e04', 0.9)
        p.light(eye, JADE, 0.92 - 0.22 * np.hypot(p.x - X(2.1), p.y - 10.4) + 0.10 * math.sin(TAU * t), halo=0.8)
        p.put(p.poly([(X(1.95), 9.9), (X(2.25), 9.7), (X(2.3), 11.0), (X(2.05), 11.1)]) & eye, '#04302a', 0.9)
        brow = p.poly([(X(0.3), 10.3), (X(0.9), 8.7), (X(2.6), 7.7), (X(4.2), 7.4), (X(3.6), 8.9), (X(2.2), 9.6), (X(0.9), 10.9)])
        p.relief(brow, DRAKE, 0.72, 0.5, amp=0.5, line=0.7, drop=0.7)
        f.up(brow, 3.2)
    # the nose: a ridge down to a broad snout, two nostrils that glow, fangs under it
    ridge = p.poly([(5.0, 7.0), (6, 5.6), (7.0, 7.0), (7.1, 12.6), (4.9, 12.6)])
    p.relief(ridge, DRAKE, 0.62, 0.7, amp=0.5, line=0.7, drop=0.6)
    for y in (7.6, 8.8, 10.0, 11.2):
        p._over(p.poly([(5.1, y), (6, y + 0.6), (6.9, y), (6.9, y + 0.25), (6, y + 0.85), (5.1, y + 0.25)]), DRAKE[0], 0.6)
    f.up(ridge, 3.15)
    snout = p.poly([(5.0, 11.2), (7.0, 11.2), (8.0, 12.6), (8.5, 14.4), (7.7, 15.6), (6.6, 15.2), (5.4, 15.2), (4.3, 15.6), (3.5, 14.4), (4.0, 12.6)])
    p.relief(snout, DRAKE, 0.62, 0.9, amp=0.5, line=0.75, drop=0.7)
    f.up(snout, 3.5)
    for s in (-1, 1):
        X = lambda x: 6 + s * x  # noqa: E731, B023
        q = p.poly([(X(1.0), 14.3), (X(1.25), 13.5), (X(2.05), 13.3), (X(1.75), 14.1)])
        p.put(q, '#240802', 0.95)
        p.relief(p.poly([(X(0.9), 13.6), (X(1.4), 12.8), (X(2.3), 13.0), (X(2.1), 13.4), (X(1.4), 13.3)]), DRAKE, 0.80, 0.25, line=0.5, drop=0)
        fang = p.poly([(X(1.5), 15.4), (X(2.5), 15.4), (X(2.15), 17.9)])
        p.relief(fang, HORN, 0.80, 0.4, line=0.65, drop=0.5)
        f.up(fang, 3.2)
        q = p.poly([(X(0.3), 15.5), (X(0.95), 15.5), (X(0.6), 16.7)])
        p.relief(q, HORN, 0.76, 0.3, line=0.6, drop=0.4)
        f.up(q, 3.0)
        p.relief(p.line(spline([(X(2.6), 14.2), (X(4.2), 15.4), (X(4.2), 17.0), (X(5.0), 18.0)], n=6), 0.42, 0.26), DRAKE, 0.80, 0.2, line=0.6, drop=0.5)
    nose = p.poly([(5.2, 13.6), (6, 10.6), (6.8, 13.6), (6, 14.3)])
    p.relief(nose, HORN, 0.66, 0.5, amp=0.5, line=0.7, drop=0.6)
    f.up(nose, 3.75)
    p.relief(p.poly([(5.1, 4.4), (6, 2.9), (6.9, 4.4), (6, 5.9)]), DRAKE, 0.66, 0.5, line=0.65)
    K.gem_pic(p, p.poly([(5.45, 4.4), (6, 3.5), (6.55, 4.4), (6, 5.3)]), JADE, 0.6, lit=True, halo=0.4)
    p.a[~f.shape] = 0
    return f


def dr_back(shape, t):
    p, strap = boards(shape, LEATHER, SILK, DRAKE)
    for s in (-1, 1):       # the horns seen from behind
        line_ = spline([(6 + s * 4.7, 5.6), (6 + s * 4.75, 4.0), (6 + s * 4.5, 2.0), (6 + s * 3.5, -0.1)], n=8)
        m = p.line(line_, 1.9, 0.9) & (p.y < 5.4)
        sq, _, lq = K.along(p, m, line_)
        p.relief(m, HORN, 0.52, 0.6, amp=0.46, line=0.7, tex=np.where((sq * lq / 0.95) % 1 < 0.28, -0.18, 0.04), drop=0.5)
    return p, strap


def dr_trident(b):
    def scales_(p, side, time):
        for o in (0, 1):
            y = (p.y / 0.75 - o * 0.5) % 1
            x = (p.x / 0.75 + o * 0.5) % 1 - 0.5
            p.fill((np.hypot(x, y - 0.1) > 0.36) & (np.hypot(x, y - 0.1) < 0.52) & (y > 0.1), DRAKE, 0.30, 0)
    gold, bright = mat(DRAKE, 0.58, 0.4, 0.05), mat(DRAKE, 0.72, 0.35, 0.05)
    skin, red = mat(DRAKE, 0.60, 0.4, 0.05, 0.45, then=scales_), mat(MANE, 0.56, 0.35, 0.10, 0.5)
    claw, tip_ = mat(HORN, 0.66, 0.35, 0.08, 0.4), mat(HORN, 0.86, 0.25, 0.03, 0.2)
    pole(b, mat(LEATHER, 0.50, 0.3, 0.2), wound(SILK), gold, lamp(JADE))
    # a dragon's foot closed on a stone: a scaled wrist, three toes, a claw on each
    b.part(-1.15, -5.0, -1.05, 1.15, -2.4, 1.05, skin)
    b.part(-1.6, -3.0, -1.2, 1.6, -0.9, 1.2, skin)
    b.part(-0.95, -2.5, -1.5, 0.95, -0.6, 1.5, lamp(JADE), glow=True, turn=45)
    b.part(-1.2, -2.75, -1.35, 1.2, -0.35, 1.35, gold, turn=45)
    b.part(1.2, -2.0, -0.85, 3.2, -0.7, 0.85, skin, turn=22.5, mirror=True)
    b.part(2.3, -1.2, -0.95, 3.6, 0.3, 0.95, bright, mirror=True)
    b.part(2.4, 0.2, -0.6, 3.4, 2.0, 0.6, claw, mirror=True)
    b.part(2.3, 1.9, -0.45, 3.0, 3.4, 0.45, claw, mirror=True)
    b.part(2.15, 3.3, -0.28, 2.6, 4.3, 0.28, tip_, mirror=True)
    b.part(-0.85, -0.8, -0.95, 0.85, 0.7, 0.95, bright)
    b.part(-0.62, 0.6, -0.62, 0.62, 2.8, 0.62, claw)
    b.part(-0.42, 2.8, -0.45, 0.42, 4.2, 0.45, claw)
    b.part(-0.2, 4.2, -0.25, 0.2, 5, 0.25, tip_)
    # a crest of red down the wrist and beside the toes
    b.part(3.3, -2.0, -0.25, 4.0, 0.4, 0.25, red, turn=-22.5, mirror=True)
    b.part(1.0, -4.8, -0.25, 1.9, -2.8, 0.25, red, turn=-22.5, mirror=True)
    b.part(0.9, -6.6, -0.22, 1.6, -5.0, 0.22, red, turn=-22.5, mirror=True)
    b.part(-0.3, -5.8, 0.95, 0.3, -3.6, 1.6, red)
    b.part(-0.3, -5.8, -1.6, 0.3, -3.6, -0.95, red)
    for y in (-24.0, -22.2, -20.4, -8.6, -7.2):
        b.part(-0.72, y, -0.72, 0.72, y + 0.8, 0.72, skin)


FLAT['dragon'] = {'sword': dr_sword, 'pickaxe': dr_pickaxe, 'axe': dr_axe, 'bow': dr_bow}
FRONTS['dragon'] = dr_front
BACKS['dragon'] = dr_back
TRIDENTS['dragon'] = dr_trident


# ───────────────────────────── Kościany: skulls, ribs, horns and a jaw full of teeth, a green light that has not gone out ─────────────────────────────
BONE = ramp('#251e17', '#4b4031', '#7b6b52', '#ae9b7c', '#d8caab', '#f2ead4', '#fffef6')
GHOST = ramp('#143404', '#2f6c08', '#62bc12', '#a4f034', '#dcff8c', '#fbffe4')
RAG = ramp('#15100d', '#2a211b', '#43372c', '#615242', '#84745e', '#aa9a80')
ANTLER = ramp('#1a1512', '#352b24', '#574839', '#806c54', '#ac9676', '#d4c29e')
LOOKS['bone'] = {'name': 'Kościany', 'nameEn': 'Bone', 'full': 'Kościany {slot}', 'fullFeminine': 'Kościana {slot}', 'fullEn': 'Bone {slot}', 'frames': 6, 'frametime': 4, 'tint': (1.1, 1.2, 1.4)}


def bone(p, m, v=0.60, bevel=0.6, line=0.7, drop=0.5, seed=2, mat_=None, tex=0.0):
    """A bone: smooth, stained, with fine cracks."""
    n = lumps(p.x / 0.9, p.y / 0.9, seed, 3) - 0.5
    p.relief(m, BONE if mat_ is None else mat_, v, bevel, amp=0.46, line=line, tex=n * 0.24 + tex, drop=drop)
    return m


def horn(p, pts, w0, w1, v=0.58, mat_=None, picture=False, step=0.75, drop=0.5):
    """A horn in rings along a line."""
    pts = spline(pts, n=8)
    pts = pts if picture else L(*pts)
    m = p.line(pts, w0, w1)
    s, d, ln = K.along(p, m, pts)
    p.relief(m, ANTLER if mat_ is None else mat_, v, w0 * 0.45, amp=0.48, line=0.7, tex=np.where((s * ln / step) % 1 < 0.30, -0.17, 0.05), drop=drop)
    return m


def knuckle(p, x, y, dx, dy, r, v=0.62):
    """The end of a bone: two round heads side by side."""
    for o in (-1, 1):
        bone(p, p.ell(x - dy * o * r * 0.62, y + dx * o * r * 0.62, r * 0.72), v, r * 0.6)


def skull(p, x, y, s, deg, t, v=0.62, jaw=True):
    """A skull that looks at you: a round head, dark eyes with a light in them, a nose, a row of teeth."""
    at = local(x, y, deg, s)
    if jaw:
        bone(p, p.poly(at((-0.62, 0.62), (0.62, 0.62), (0.56, 1.42), (0.30, 1.62), (-0.30, 1.62), (-0.56, 1.42))), v - 0.10, 0.35 * s)
    head = p.poly(spline(at((0, -1.38), (0.74, -1.18), (1.16, -0.52), (1.08, 0.18), (0.74, 0.52), (0.60, 0.98), (0, 1.06), (-0.60, 0.98), (-0.74, 0.52), (-1.08, 0.18), (-1.16, -0.52), (-0.74, -1.18)), closed=True, n=5))
    bone(p, head, v, 0.7 * s, drop=0.55)
    for k in (-1, 1):
        q = p.poly(spline(at((k * 0.13, 0.04), (k * 0.30, -0.42), (k * 0.82, -0.40), (k * 0.92, 0.12), (k * 0.52, 0.40)), closed=True, n=4))
        p.put(q, '#100b06', 1.0)
        e = p.ell(*at((k * 0.50, 0.0)), max(0.26, 0.20 * s))
        p.light(e, GHOST, 0.72 + 0.22 * math.sin(TAU * t), halo=0.25)
        p.fill(p.line([at((k * 0.16, -0.46)), at((k * 0.84, -0.66))], 0.16 * s) & head & ~q, BONE, 0.80, 0)
    p.put(p.poly(at((0, 0.22), (0.17, 0.56), (-0.17, 0.56))), '#1a120a', 0.95)
    p._over(p.line(at((-0.5, 0.80), (0.5, 0.80)), 0.26), BONE[0], 0.85)
    for k in (-0.36, -0.12, 0.12, 0.36):
        p._over(p.line([at((k, 0.66)), at((k, 1.0))], 0.24) & (((p.x * 4).astype(int) + (p.y * 4).astype(int)) % 2 == 0), BONE[1], 0.75)
    return head


def ghost_line(p, pts, w, t, m=None, runs=1.3, halo=0.55, base=0.40):
    q = p.line(pts, w)
    if m is not None:
        q &= m
    s, _, _ = K.along(p, q, pts)
    p._over(p.grow(q, 1) & ~q & (p.a > 0), BONE[0], 0.7)
    p.light(q, GHOST, base + 0.52 * wave(s * runs, t), halo=halo)
    return q


def bo_sword(p, t):
    U, V = fields(p)
    handle(p, 2.4, 5.8, 1.2, RAG, step=0.8)
    for s in (-1, 1):       # ribs close round the foot of the blade
        horn(p, [(6.6, s * 0.8), (6.0, s * 3.0), (7.4, s * 4.9), (10.0, s * 4.6)], 1.45, 0.5, mat_=BONE, v=0.62, step=9)
        horn(p, [(7.6, s * 0.8), (7.6, s * 2.3), (9.0, s * 3.4), (11.2, s * 2.9)], 1.2, 0.45, mat_=BONE, v=0.52, step=9)
    # the blade: a jaw ground to an edge, its teeth still in it
    left = [(7.6, -1.0), (9.2, -1.35)]
    for i in range(6):
        u = 9.4 + i * 1.42
        left += [(u, -1.30 + i * 0.05), (u + 1.35, -2.45 + i * 0.13), (u + 1.05, -1.25 + i * 0.05)]
    left += [(18.4, -0.75), (19.8, 0.1)]
    right = [(7.6, 1.0), (10.0, 1.35), (13.4, 1.15), (16.4, 1.30), (18.4, 0.80), (19.8, 0.1)]
    m = p.poly(L(*left, *spline(right, n=5)[::-1]))
    bone(p, m, 0.58, 0.65, drop=0.2, tex=np.where(V < 0.1, 0.10, -0.10))
    p.fill(p.edge(m) & (V < 0), BONE, 0.99, 0)
    ghost_line(p, L((8.4, 0.15), (10.2, -0.1), (11.6, 0.35), (13.2, 0.0), (14.8, 0.4), (16.4, 0.05), (17.8, 0.2)), 0.44, t, m, 1.2, 0.7)
    for u, du, dv in ((10.2, 0.9, -0.7), (11.6, 0.8, 0.75), (13.2, 1.0, -0.8), (14.8, 0.8, 0.6)):
        p.light(p.line(L((u, 0.1), (u + du, 0.1 + dv)), 0.24) & m, GHOST, 0.44 + 0.4 * wave(U / 6, t))
    skull(p, *P(6.7), 1.95, 45, t, jaw=False)
    x, y = P(1.7)
    knuckle(p, x, y, R, -R, 1.05)
    glint(p, *P(18.2, -0.2), 1.2, t, 0.7)


def bo_shaft(p, u1, t):
    """A long bone, wound with rags where it is held."""
    m = p.poly(both([(1.4, 0.55), (4.6, 0.48), (9.0, 0.44), (u1, 0.60)]))
    bone(p, m, 0.58, 0.45, drop=0.4)
    handle(p, 2.2, 5.2, 1.25, RAG, 0.8)
    handle(p, 9.4, 10.8, 1.2, RAG, 0.7)
    x, y = P(1.2)
    knuckle(p, x, y, R, -R, 0.95)
    ghost_line(p, L((6.2, 0.0), (7.4, 0.12), (8.8, -0.06)), 0.26, t, m, 1.0, 0.3)


def bo_pickaxe(p, t):
    U, V = fields(p)
    bo_shaft(p, 15.0, t)
    head_(2.2, 0.02, 0.97)
    for s in (-1, 1):
        # a horn on each side, teeth under it
        for v, u, ln in ((3.2, 16.4, 3.4), (4.7, 16.0, 3.1), (6.0, 15.1, 2.6)):
            q = p.poly(L((u, s * (v - 0.75)), (u - ln, s * (v + 0.45)), (u, s * (v + 0.75))))
            bone(p, q, 0.72, 0.4)
        m = horn(p, [(16.2, s * 0.6), (17.4, s * 2.6), (17.0, s * 5.2), (15.0, s * 7.5), (12.6, s * 8.9)], 2.6, 0.45, 0.56, mat_=K.blend(ANTLER, BONE, 0.45), step=0.95)
        p.fill(m & (np.abs(V) > 6.6) & p.edge(m), BONE, 0.95, 0)
        ghost_line(p, L((16.7, s * 2.4), (16.7, s * 4.0), (15.9, s * 5.6), (14.6, s * 7.0)), 0.36, t, p.shrink(m, 1), 1.2, 0.5)
    skull(p, *P(16.3), 2.5, 45, t)


def bo_axe(p, t):
    U, V = fields(p)
    bo_shaft(p, 13.6, t)
    head_(3.4, 0.0, 0.90)
    # a shoulder blade: a ridge across it, its edge broken into teeth
    pts = [(12.8, -0.4), (12.0, -2.6), (10.0, -4.4)]
    edge_ = [(8.6, -5.6), (9.0, -7.0), (10.6, -6.9), (10.9, -8.0), (12.6, -7.5), (13.4, -8.6), (14.8, -7.7), (16.2, -8.3), (16.9, -7.0), (18.6, -6.9), (18.6, -5.5), (20.2, -4.6)]
    m = p.poly(L(*pts, *edge_, (18.4, -3.0), (17.6, -0.4)))
    bone(p, m, 0.56, 0.9)
    p.fill(p.edge(m) & (V < -5), BONE, 0.99, 0)
    hole = p.poly(L(*spline([(13.0, -3.4), (14.6, -3.0), (15.4, -4.2), (14.4, -5.6), (12.6, -5.2)], closed=True, n=5)))
    p._over(p.grow(hole, 1), BONE[0], 0.9)
    p.light(hole, GHOST, np.clip(0.34 + 0.34 * wave(np.hypot(p.x - P(14.2, -4.3)[0], p.y - P(14.2, -4.3)[1]) / 3, t) + 0.5 * (drift(p.x / 0.9, p.y / 0.9, t, 1, -1, 5) - 0.5), 0.1, 0.95), halo=0.6)
    ghost_line(p, L((15.4, -4.6), (16.6, -5.6), (17.6, -5.5)), 0.28, t, m, halo=0.4)
    ghost_line(p, L((12.8, -5.2), (11.6, -5.8), (10.4, -5.8)), 0.28, t, m, halo=0.4)
    bone(p, p.line(L((17.2, -1.0), (17.4, -3.2), (18.4, -5.0)), 0.95, 0.5), 0.72, 0.4)
    bone(p, p.line(L((12.9, -1.2), (12.4, -3.0), (10.8, -4.7)), 0.95, 0.5), 0.66, 0.4)
    # behind it: vertebrae in a row, each with its spike
    for i, (u, ln) in enumerate(((13.0, 2.6), (14.7, 3.8), (16.4, 3.0))):
        q = p.poly(L((u - 0.7, 0.6), (u - 0.45, 2.0), (u + 0.15 + (i - 1) * 0.6, 0.8 + ln), (u + 0.5, 2.0), (u + 0.75, 0.6)))
        bone(p, q, 0.62, 0.45)
    skull(p, *P(15.0), 2.45, 45, t)
    horn(p, [(17.6, 0.0), (18.8, 0.15), (20.0, 0.0)], 1.1, 0.3, mat_=BONE, v=0.66, step=9)
    handle(p, 11.6, 12.6, 1.7, RAG, 0.6)


def bo_bow(p, t, state):
    bend = PULL[state][1]
    nock = string(p, state, GHOST, t)
    line_ = bow_line(bend)
    for side, limb in limbs(line_):
        # each limb a rib grown thick, thorns on its back, light in the joints between its bones
        for f, h, w in ((0.28, 2.1, 0.95), (0.44, 3.0, 1.1), (0.60, 3.1, 1.05), (0.76, 2.4, 0.9)):
            (x, y), (dx, dy) = walk(limb, f)
            nx, ny = (dy, -dx) if (dy - dx) < 0 else (-dy, dx)
            bone(p, p.poly(spline([(x - dx * w, y - dy * w), (x + nx * h * 0.55 - dx * w * 0.1, y + ny * h * 0.55 - dy * w * 0.1), (x + nx * h + dx * h * 0.45, y + ny * h + dy * h * 0.45)], n=5) + spline([(x + nx * h + dx * h * 0.45, y + ny * h + dy * h * 0.45), (x + nx * h * 0.5 + dx * w * 0.9, y + ny * h * 0.5 + dy * w * 0.9), (x + dx * w, y + dy * w)], n=5)), 0.60, 0.4, drop=0.4)
        m = bone(p, p.line(limb, 2.0, 1.1), 0.62, 0.6)
        for f in (0.33, 0.61):
            (x, y), (dx, dy) = walk(limb, f)
            for k in (-1, 1):
                q = p.poly([(x + dx * (0.1 + k * 0.55) - dy * 1.12, y + dy * (0.1 + k * 0.55) + dx * 1.12), (x + dx * (0.1 + k * 0.55) + dy * 1.12, y + dy * (0.1 + k * 0.55) - dx * 1.12), (x + dx * k * 1.15 + dy * 0.8, y + dy * k * 1.15 - dx * 0.8), (x + dx * k * 1.15 - dy * 0.8, y + dy * k * 1.15 + dx * 0.8)])
                bone(p, q, 0.70, 0.4, drop=0.4)
            q = p.line([(x - dy * 0.75, y + dx * 0.75), (x + dy * 0.75, y - dx * 0.75)], 0.34)
            p.light(q, GHOST, 0.62 + 0.3 * math.sin(TAU * (t - f)), halo=0.5)
        s, d, ln = K.along(p, m, limb)
        q = m & (np.abs(d - 0.12 * np.sin(s * 30)) < 0.15) & (((s > 0.40) & (s < 0.55)) | ((s > 0.68) & (s < 0.84)))
        p.light(q, GHOST, 0.42 + 0.5 * wave(s * 1.4, t), halo=0.4)
    p.relief(p.line([Q(5.0, 0.21), Q(5.0, -0.21)], 1.6), RAG, 0.54, 0.6, line=0.65, tex=0.26 * np.sin(TAU * (p.x - p.y) / 0.95))
    skull(p, *Q(5.3, 0), 1.9, -45, t, jaw=False)
    arrow(p, state, nock, GHOST, RAG, BONE, t, ((1.7, 0), (0.2, 0.75), (-1.1, 0.95), (-0.5, 0.25), (-0.5, -0.25), (-1.1, -0.95), (0.2, -0.75)))


def bo_front(t):
    # a chest of ribs round a green light; the skull over it
    ribs_y = (10.3, 13.6, 16.8)
    f = Face(701, [(0.6, 3.6), (2.6, 2.2), (3.4, 0.8), (6, -0.2), (8.6, 0.8), (9.4, 2.2), (11.4, 3.6), (12, 6.0), (12, 15.4), (11.0, 16.2), (11.2, 17.8), (9.6, 18.4), (9.4, 20.0), (7.6, 20.4), (6, 22.4), (4.4, 20.4), (2.6, 20.0), (2.4, 18.4), (0.8, 17.8), (1.0, 16.2), (0, 15.4), (0, 6.0)])
    p = f.p
    p.fill(p.all, ramp('#080a04', '#101606', '#1c270a', '#2c3d0e'), 0.5 + 0.3 * (lumps(p.x / 1.6, p.y / 1.6, 3) - 0.5), 0.4)
    d = np.hypot((p.x - 6) / 5.4, (p.y - 13.4) / 6.6)
    n = drift(p.x / 1.5, p.y / 2.0, t, 0, -2, 7, 3)
    p.light(d < 0.98, GHOST, np.clip(0.72 - 0.78 * d + 0.62 * (n - 0.5), 0.02, 0.96), dither=0.4)
    # the spine, five vertebrae
    for i, y in enumerate((8.7, 11.1, 13.6, 16.0, 18.4, 20.5)):
        w = (1.25, 1.35, 1.35, 1.25, 1.05, 0.75)[i]
        m = p.poly([(6 - w, y - 0.75), (6 + w, y - 0.75), (6 + w * 0.8, y + 0.95), (6 - w * 0.8, y + 0.95)])
        bone(p, m, 0.60, 0.45, drop=0.6)
        q = p.poly([(6 - w * 0.45, y - 0.3), (6, y - 0.75), (6 + w * 0.45, y - 0.3), (6, y + 0.9)])
        p.relief(q, BONE, 0.74, 0.3, line=0.55, drop=0)
        f.up(m, 2.45)
    # ribs: they come round from the spine and end in points towards the middle
    for i, y in enumerate(ribs_y):
        k = (1.0, 1.0, 0.86)[i]
        for s in (-1, 1):
            X = lambda x: 6 + s * x * k  # noqa: E731, B023
            line_ = spline([(X(1.0), y - 1.0), (X(3.2), y - 1.5), (X(5.0), y - 0.3), (X(4.9), y + 1.6), (X(3.4), y + 2.5), (X(1.9), y + 2.1)], n=8)
            m = p.line(line_, 1.55, 0.60)
            p.shade(p.shift(m, 1, 2) & ~m, 0.45)
            bone(p, m, 0.62, 0.5, drop=0, seed=5 + i)
            f.up(m & (np.abs(p.x - 6) > 2.6 * k), 2.75)
            f.up(m, 2.45)
    # collar bones
    for s in (-1, 1):
        X = lambda x: 6 + s * x  # noqa: E731, B023
        m = p.line(spline([(X(1.2), 7.6), (X(3.2), 6.6), (X(5.2), 5.4)], n=6), 1.3, 1.1)
        bone(p, m, 0.66, 0.5, drop=0.6)
        knuckle(p, X(5.2), 5.3, 0.88 * s, -0.47, 0.95)
        f.up(m | p.ell(X(5.0), 5.4, 1.1), 2.6)
        horn(p, [(X(2.2), 3.0), (X(4.0), 2.8), (X(5.2), 3.9), (X(4.6), 5.0)], 1.5, 0.35, picture=True, step=0.7)
        f.up(p.line([(X(2.0), 2.9), (X(4.4), 2.9)], 1.4) & f.shape, 2.8)
    # the skull
    head = skull(p, 6, 4.3, 3.35, 0, t, 0.66)
    f.up(p.poly([(4.0, 6.4), (8.0, 6.4), (7.8, 9.2), (7.0, 9.8), (5.0, 9.8), (4.2, 9.2)]), 2.75)
    f.up(head, 3.0)
    f.up(p.ell(6, 2.7, 3.0, 2.2) | p.rect(5.2, 3.0, 6.8, 6.0), 3.35)
    p.a[~f.shape] = 0
    return f


def bo_back(shape, t):
    p, strap = boards(shape, ANTLER, RAG, BONE, wide=1.6)
    return p, strap


def bo_trident(b):
    bn = lambda v=0.60: mat(BONE, v, 0.4, 0.14, 0.45)  # noqa: E731
    gl = lamp(GHOST)
    pole(b, bn(0.56), wound(RAG, 0.8), bn(0.66), gl, rings=(-17.7, -10.05, -5.0))
    # the bones of a hand: a wrist, three fingers in joints, light where they meet
    b.part(-1.3, -4.2, -1.0, -0.1, -2.2, 1.0, bn(0.56))
    b.part(0.1, -4.2, -1.0, 1.3, -2.2, 1.0, bn(0.60))
    b.part(-0.25, -4.0, -0.75, 0.25, -2.0, 0.75, gl, glow=True)
    b.part(-1.9, -2.6, -1.0, 1.9, -1.2, 1.0, bn(0.64))
    b.part(-0.65, -2.35, -1.15, 0.65, -1.45, 1.15, gl, glow=True, turn=45)
    b.part(1.5, -2.2, -0.75, 3.0, -1.2, 0.75, bn(0.58), turn=22.5, mirror=True)
    for x, js in ((2.75, ((-1.6, -0.6, 0.85), (-0.6, 1.3, 0.55), (1.3, 1.9, 0.72), (1.9, 3.1, 0.45), (3.1, 4.3, 0.26))), (0, ((-1.3, -0.4, 0.85), (-0.4, 1.7, 0.56), (1.7, 2.4, 0.76), (2.4, 3.8, 0.47), (3.8, 5.0, 0.27)))):
        for i, (y0, y1, w) in enumerate(js):
            o = 0.18 * i if x else 0
            b.part(x - w - o * 0.4, y0, -w * 0.9, x + w - o * 0.4, y1, w * 0.9, bn((0.66, 0.56, 0.70, 0.60, 0.82)[i]), mirror=x > 0)
        for y in (js[1][0], js[2][1]):
            b.part(x - 0.42, y - 0.12, -0.66, x + 0.36, y + 0.12, 0.66, gl, glow=True, mirror=x > 0)
    # a thumb's bone on each side, splinters on the shaft
    b.part(3.1, -2.6, -0.35, 3.75, -0.4, 0.35, bn(0.60), turn=-22.5, mirror=True)
    b.part(3.6, -0.8, -0.25, 4.05, 0.9, 0.25, bn(0.76), mirror=True)
    b.part(0.6, -8.4, -0.35, 1.15, -6.4, 0.2, bn(0.60), turn=-22.5)
    b.part(-1.15, -9.4, -0.2, -0.6, -7.6, 0.35, bn(0.60), turn=22.5)
    for y in (-24.0, -20.8):
        b.part(-0.72, y, -0.72, 0.72, y + 1.0, 0.72, bn(0.68))


FLAT['bone'] = {'sword': bo_sword, 'pickaxe': bo_pickaxe, 'axe': bo_axe, 'bow': bo_bow}
FRONTS['bone'] = bo_front
BACKS['bone'] = bo_back
TRIDENTS['bone'] = bo_trident


# ───────────────────────────── what the generator takes ─────────────────────────────
def states(slot):
    """The pictures of a flat skin beside its first one: a bow's steps, a rod with its line out."""
    return PULL if slot == 'bow' else ('', 'cast') if slot == 'rod' else ('',)


def painter(look, slot):
    if slot == 'rod':       # (they are painted in a file of their own, with the brushes of this one)
        import gen_itemskins_rods
        return gen_itemskins_rods.RODS[look]
    return FLAT[look][slot]


def flat(look, slot):
    """The textures of a flat skin: { its name's ending: [frame, …] }."""
    th = LOOKS[look]
    K.Pic.tint = th['tint']
    out = {}
    for state in states(slot):
        frames = []
        for f in range(th['frames']):
            p = Pic(16, 16, 4, seed=sum(map(ord, look + slot)))
            head_()
            painter(look, slot)(p, f / th['frames'], *([state] if slot in ('bow', 'rod') else []))
            head_()
            a = p.array()
            a[..., 3] = np.where(a[..., 3] > 110, 255, 0)
            a[a[..., 3] == 0] = 0
            frames.append(a)
        for a in frames:        # one outline in every frame, so the item keeps its shape in the hand
            if (a[..., 3] != frames[0][..., 3]).any():
                raise ValueError(f'{slot}_{look} {state}: the outline changes between frames')
        out['' if state in ('', 'idle') else '_' + state] = [Image.fromarray(a, 'RGBA') for a in frames]
    return out


def themes():
    return [{'id': k, **{n: v[n] for n in ('name', 'nameEn', 'full', 'fullFeminine', 'fullEn', 'frametime') if n in v}} for k, v in LOOKS.items()]


def skins(slots, looks=None):
    """Every skin in the shape of gen_itemskins.build(). 'fine': its boxes have to be read at four texels a pixel (as the seasons')."""
    import gen_itemskins as G
    out = []
    for slot in slots:
        for look, th in LOOKS.items():
            if looks and look not in looks:
                continue
            sid = f"{slot['id']}_{look}"
            made = None
            if slot.get('model'):
                with fine():
                    made = {'shield': shield, 'trident': trident}[slot['model']](look)
                textures = {sid: [Image.fromarray(a.a) for a in made.sheets['main']]}
                if made.glows():
                    textures[sid + '_glow'] = [Image.fromarray(a.a) for a in made.sheets['glow']]
            else:
                textures = {sid + end: frames for end, frames in flat(look, slot['id']).items()}
            full = th.get('fullFeminine', th['full']) if slot.get('feminine') else th['full']
            out.append({'id': sid, 'slot': slot['id'], 'theme': look, 'parent': slot.get('parent'), 'kind': slot.get('model'), 'made': made, 'fine': True, 'name': th['name'], 'nameEn': th['nameEn'],
                        'full': G.full_name(full, slot['name']), 'fullEn': G.full_name(th['fullEn'], slot['nameEn']), 'frametime': th['frametime'], 'textures': textures})
    return out


def main():
    import json

    import gen_itemskins as G
    arg = lambda name, d: sys.argv[sys.argv.index(name) + 1] if name in sys.argv else d  # noqa: E731
    data = json.load(open(G.DATA, encoding='utf-8'))
    looks = [q for q in arg('--look', ','.join(LOOKS)).split(',')]
    want = arg('--slot', ','.join(SLOTS)).split(',')
    k = int(arg('--scale', '4'))
    size = 64 * k
    rows = []
    for look in looks:
        cells = []
        for slot in sorted((s for s in data['slots'] if s['id'] in want), key=lambda s: SLOTS.index(s['id'])):
            s = skins([slot], [look])[0]
            if s['made']:
                with fine():
                    if s['kind'] == 'shield':
                        views = [(-27, 11, 0)] + ([(153, 6, 0), (-55, 20, 0)] if '--back' in sys.argv else []) + ([(0, 0, 0)] if '--face' in sys.argv else [])
                        cells += [solid.draw(s['made'], f, w, size, 5.35 * size / 128, (0, 0)) for f in (range(s['made'].frames) if '--frames' in sys.argv else (0,)) for w in views]
                    else:
                        pics = [q.resize((size, size), Image.NEAREST) for q in solid.pictures(s['kind'], s['made'], 128)]
                        cells += pics if '--frames' in sys.argv else pics[:1]
                        if '--back' in sys.argv:
                            cells.append(solid.draw(s['made'], 0, (-25, 8, 0), size, 8.6 * size / 128, (0, -2.5)))
            else:
                for end, frames in s['textures'].items():
                    if slot['id'] == 'bow' and '--steps' not in sys.argv and not (end == s['id'] or end.endswith('_2')):
                        continue
                    cells += [f.resize((size, size), Image.NEAREST) for f in (frames if '--frames' in sys.argv else frames[:1])]
        rows.append(cells)
    wide = max(len(r) for r in rows)
    if len(rows) == 1 and wide > 6:
        rows = [rows[0][i:i + 6] for i in range(0, wide, 6)]
        wide = 6
    g = size + 8
    im = Image.new('RGB', (wide * g, len(rows) * g), (44, 47, 58))
    for y, r in enumerate(rows):
        for x, c in enumerate(r):
            im.paste(c, (x * g + 4, y * g + 4), c)
    im.save(sys.argv[1])


if __name__ == '__main__':
    main()
