"""What a boat wears („Łódka”, a place of its own from Hammer Client 3.0.6): figureheads, shields, sails, tails – real things of boxes round the
game's own boat, never another boat. Modelled in the clay of the pets (gen_big_pets.Clay: a painter gets the place of every texture
pixel in the thing's own space, creases are darker by themselves), four texture pixels to a pixel.

The space of a boat (pixels): its middle is (0, 0, 0), y grows downwards, −z is the bow, +x the driver's left – the frame the game turns
its boat in (BoatRenderer) before it lays the model across. The hull there: sides at x ±8…±10, the bow board z −16…−14, the stern z 14…16,
their upper edge y −3, the keel y 6. Oars sweep at z −8…4 outside the hull: nothing stands far out there. The driver sits at z 0 and
looks over the bow from y −13; the second seat is at z 10.

    TALL: what stands up in front of the driver's eyes. Who drives sees it `low` pixels lower in first person (part "hide": "eyes", item
    "low"), so it stays 6° under the horizon (core/RidesTest measures it); everybody else sees it as it is.

gen_season.py takes these in (BIG_FILES).
    python3 tools/gen_big_boats.py out.png [id …]      look at them on a plain boat
"""
import math
import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gen_big_pets as P  # noqa: E402
import season_kit as K  # noqa: E402
from gen_big_pets import eye, gloss, shell  # noqa: E402
from season_kit import ramp  # noqa: E402

TAU = math.tau
GOLD = ramp('#3a1a06', '#6a340a', '#a05a12', '#d08a22', '#f2b73e', '#ffd973', '#fff6c8')
STEEL = ramp('#0b0d12', '#171b23', '#272d38', '#3d4553', '#5d687b', '#8c98ae', '#c6d0e2', '#ffffff')
IRON = ramp('#08090d', '#12151c', '#1f242e', '#303745', '#465063', '#64708a', '#93a1b8')
WOOD = ramp('#1a0d06', '#331c0d', '#523017', '#754825', '#996437', '#bf8a53', '#e0b680')
TEAK = ramp('#120805', '#26120a', '#42220f', '#623717', '#865024', '#ac7238', '#d29c58')
WHITE = ramp('#8894b0', '#b0bbd2', '#d3dcec', '#eef3fb', '#ffffff')
FIRE = ramp('#6a0c04', '#b82206', '#ee4c08', '#ff7f14', '#ffb02c', '#ffdc66', '#fff8d2')
AMBER = ramp('#3a1204', '#8a3c08', '#d88414', '#ffc642', '#fff0a0')


class Ride(P.Clay):
    """A boat's or a horse's thing while it is built: a pixel here is a pixel of the game's model."""

    def __init__(self, slot):
        super().__init__(2.0)
        self.slot, self.low = slot, 0

    def tall(self, *parts):
        """These stand in front of the driver's eyes."""
        for i in parts:
            self.parts[i]['hide'] = 'eyes'

    def beam(self, on, a, b, wide, skin, deep=None, over=0.0, roll=0.0, **more):
        """A straight piece from a to b, however it leans – a part of its own."""
        a, b = np.array(a, float), np.array(b, float)
        deep = wide if deep is None else deep
        d = b - a
        ln = float(np.linalg.norm(d))
        y = d / ln
        x = np.cross(y, (0, 0, 1.0))
        x = np.array([1.0, 0, 0]) if np.linalg.norm(x) < 1e-3 else x / np.linalg.norm(x)
        m = np.stack([x, y, np.cross(x, y)], 1) @ P._rot((0, roll, 0))
        me = self.part(tuple(np.round(a, 3)), more.pop('anim', ''), on, P.angles(m), own=True, **more)
        self.box(me, (-wide / 2, -over, -deep / 2), (wide / 2, round((ln + over) * 2) / 2, deep / 2), skin)
        return me

    def item(self, name, name_en, **more):
        out = super().item(name, name_en, **{'slot': self.slot, 'density': 4, **({'low': self.low} if self.low else {}), **more})
        ps = out['parts']
        still = []
        for p in ps:
            p['bone'] = 'root'
            still.append(not p['anim'] and (p.get('parent', -1) < 0 or still[p['parent']]))
            if p.get('parent', -1) >= 0:
                if 'hide' in ps[p['parent']]:
                    p['hide'] = ps[p['parent']]['hide']
                if still[p['parent']]:
                    p['parent'] = -1       # (what never moves hangs on nothing: the game draws all of it at once)
        return out


# ───────────────────────────── painters several of them use ─────────────────────────────
def stuff(mat, v=0.5, dv=None, dither=0.35, edge=1.3, grain=0.0, cell=1.4, sy=1.0, seed=3):
    """One stuff with the light of the shape on it; dv(c): lighter or darker by place."""
    def fn(c):
        q = c.q
        val = v + c.lit * edge
        if grain:
            u, w = (c.X, c.Z) if c.face in ('top', 'bottom') else (c.X, c.Y) if c.face in ('front', 'back') else (c.Z, c.Y)
            val = val + (noise(u / cell, w / (cell * sy), seed) - 0.5) * grain
        q.fill(q.all, mat, val + (dv(c) if dv else 0), dither)
        return c
    return fn


def noise(x, y, seed=0, octaves=3):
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


def scales(u, v, size=1.4, tall=1.1):
    """Round scales in rows that lie over one another like tiles: −1 (the shadow under a rim) … 1."""
    row = np.floor(v / (size * tall))
    du = np.abs((u / size + 0.5 * (row % 2)) % 1 - 0.5) * 2
    d = (v / (size * tall)) % 1
    hem = 0.52 + 0.46 * np.sqrt(np.clip(1 - du ** 2, 0, 1))
    return np.where(d > hem, -1.0, np.where(d > hem - 0.22, 0.9, 0.35 - 0.5 * du ** 2))


def over(c):
    """The two ways along a face: (across, down)."""
    return (c.X, c.Z) if c.face in ('top', 'bottom') else (c.X, c.Y) if c.face in ('front', 'back') else (c.Z, c.Y)


def timber(mat, v=0.52, plank=2.5, way='z', gilt=None, seed=5):
    """Planks with a grain, a dark joint between two; gilt(c) → a mask painted in gold and raised."""
    def fn(c):
        q = c.q
        u, w = over(c)
        along_, across = (c.Z, c.Y if c.face in ('left', 'right') else c.X) if way == 'z' and c.face not in ('front', 'back') else (w, u) if way == 'y' else (u, w)
        g = noise(across / 0.35, along_ / 4.0, seed) - 0.5
        i = np.floor(across / plank + 50)
        r = np.random.RandomState(seed).uniform(-0.07, 0.07, 101)[i.astype(int) % 101]
        q.fill(q.all, mat, v + c.lit * 1.3 + g * 0.22 + r, 0.35)
        joint = np.abs((across / plank + 50) % 1 - 0.02) < 0.10 / plank * 1.4
        q._over(joint, mat[0], 0.65)
        if gilt is not None:
            m = gilt(c)
            if m is not None and np.any(m):
                q.relief(m, GOLD, 0.60 + np.clip(c.lit, -0.2, 0.2), 0.25, amp=0.5, line=0.55, drop=0.5)
        return c
    return fn


def metal(mat, v=0.55, spec=0.0):
    def fn(c):
        q = c.q
        q.fill(q.all, mat, v + c.lit * 1.6 + 0.12 * np.sin((c.X + c.Y * 1.4 - c.Z) * 0.9), 0.3)
        q.fill(q.edge_all() & (c.lit > -0.12), mat, v + 0.30 + c.lit, 0.2)
        return c
    return fn


def lamp(mat, v=0.75, speed=1.0, way=None):
    """What shines by itself."""
    def fn(c):
        q = c.q
        r = np.hypot((q.x / c.w - 0.5), (q.y / c.h - 0.5)) * 1.3
        run = 0.12 * np.sin(TAU * (c.t * speed - (way(c) if way else 0)))
        q.light(q.all, mat, np.clip(v + 0.22 - 0.42 * r + run, 0.05, 0.98), dither=0.3)
        return c
    return fn


# ───────────────────────────── Drakkar: a carved dragon, shields along the sides, a tail that rolls up ─────────────────────────────
OXBLOOD = ramp('#1c0606', '#3a0c0a', '#5e1610', '#8a2416', '#b4381e', '#d8583a', '#f48a62')
HORN = ramp('#3a2a1c', '#6a5036', '#a08258', '#d0b484', '#f0dcb4', '#fffbe8')
SHIELDS = (ramp('#3a0a0a', '#7a1414', '#b42420', '#e04a34', '#ff8a62'), ramp('#0a1c3a', '#123a72', '#1e5eb0', '#4a92e0', '#9accff'), ramp('#0a2614', '#144a24', '#247a38', '#4cae58', '#9ae08e'))


def drakkar():
    c = Ride('boat')
    c.low = 18
    hull = c.part((0, 0, 0))
    # the wales: carved boards on the upper edges, meeting at the bow
    c.both(hull, (7.5, -4.5, -14.0), (10.75, -2.5, 15.5), 'wale')
    c.box(hull, (-8.0, -5.0, -17.0), (8.0, -2.5, -13.5), 'wale')
    c.box(hull, (-9.0, -5.0, 13.5), (9.0, -2.5, 17.0), 'wale')
    c.box(hull, (-3.0, -4.0, -19.5), (3.0, 5.0, -15.5), 'stem')
    c.box(hull, (-2.0, -2.0, -21.0), (2.0, 4.0, -18.0), 'stem')
    c.box(hull, (-3.0, -4.0, 15.5), (3.0, 5.0, 19.0), 'stem')
    # shields: round boards with a boss, four on a side, clear of the oars
    for i, z in enumerate((-11.0, 5.5, 12.0)):
        for s in (1, -1):
            me = c.part((s * 10.5, 0.0, z), rot=(0, 0, -8 * s), own=True)
            for a, b in (((0, -4.0, -2.5), (0.75, 4.0, 2.5)), ((0, -2.5, -4.0), (0.75, 2.5, 4.0)), ((0, -3.5, -3.5), (0.75, 3.5, 3.5))):
                c.box(me, (s * a[0], a[1], a[2]), (s * b[0], b[1], b[2]), f'shield{i}')
            c.box(me, (s * 0.5, -1.25, -1.25), (s * 1.75, 1.25, 1.25), 'boss')
            c.box(me, (s * 1.25, -0.75, -0.75), (s * 2.25, 0.75, 0.75), 'boss')
    # the neck: pieces that lean forward and up, thinner and thinner, a crest behind
    pts = [(0, -2.0, -17.5), (0, -6.5, -19.5), (0, -11.0, -20.0), (0, -15.5, -18.6), (0, -19.0, -18.4)]
    neck = []
    for i, (a, b) in enumerate(zip(pts, pts[1:])):
        w = (6.0, 5.0, 4.5, 4.5)[i]
        neck.append(c.beam(0, a, b, w, 'neck', deep=w + 0.5, over=0.5))
        mid = [(a[k] + b[k]) / 2 for k in range(3)]
        for k in (-0.3, 0.3):
            me = c.part((0, mid[1] + (b[1] - a[1]) * k, mid[2] + (b[2] - a[2]) * k + w / 2 + 0.3), rot=(-28 + 8 * i, 0, 0), own=True)
            c.box(me, (-0.5, -2.5, -0.5), (0.5, 0.75, 1.5), 'crest')
            c.box(me, (-0.5, -3.5, 0.5), (0.5, -2.0, 1.5), 'crest')
            neck.append(me)
    head = c.part((0, -20.0, -19.0), rot=(12, 0, 0), own=True)
    c.soft(head, (-3.5, -4.0, -5.5), (3.5, 2.5, 2.5), 'head', 0.75)
    c.soft(head, (-2.5, -2.5, -11.0), (2.5, 0.5, -4.5), 'head', 0.5)                # the upper jaw
    c.box(head, (-3.0, -3.5, -10.5), (3.0, -1.5, -8.0), 'head')                       # nostrils
    c.both(head, (0.75, -4.0, -10.0), (2.5, -3.0, -8.5), 'head')
    c.both(head, (1.5, -5.0, -5.75), (4.25, -3.25, -2.0), 'head')                       # brows
    for z in (-10.0, -8.0, -6.25):
        c.both(head, (1.75, 0.0, z), (2.5, 1.75, z + 0.75), 'tooth')
    c.both(head, (1.5, -0.25, -11.0), (2.5, 2.5, -10.25), 'tooth')
    jaw = c.part((0, -18.0, -21.5), rot=(24, 0, 0), own=True)
    c.box(jaw, (-2.5, -0.5, -7.0), (2.5, 1.5, 2.0), 'jaw')
    c.box(jaw, (-1.25, -1.0, -7.5), (1.25, 0.0, 0.0), 'tongue')
    for z in (-6.5, -4.5, -2.5):
        c.both(jaw, (1.75, -1.75, z), (2.5, 0.0, z + 0.75), 'tooth')
    beard = c.part((0, -16.2, -23.5), rot=(-16, 0, 0), own=True)
    c.box(beard, (-0.75, 0.0, -0.75), (0.75, 3.0, 0.75), 'crest')
    P.eyes(c, head, 3.55, -1.9, -4.3, 2.5, 2.0, yaw=62)
    horns = c.pair((2.4, -23.6, -17.2), '', 0, [((-1.0, -2.5, -1.0), (1.0, 0.5, 1.0), 'horn'), ((-0.75, -5.0, -0.75), (0.75, -2.5, 0.75), 'horn'), ((-0.5, -7.0, -0.5), (0.5, -5.0, 0.5), 'horn')], rot=(-48, 0, 14))
    ears = c.pair((3.6, -21.5, -16.8), '', 0, [((0.0, -1.0, -0.5), (0.75, 1.0, 3.5), 'crest'), ((0.0, -0.5, 3.0), (0.75, 0.5, 5.0), 'crest')], rot=(20, 26, 0))
    c.tall(*neck, head, jaw, beard, *horns, *ears, *[i for i, p in enumerate(c.parts) if p.get('parent') == head])
    # the stern: a tail that rolls up into a snail's shell
    path = [(0, -1.0, 17.0), (0, -6.0, 20.0), (0, -11.5, 21.0), (0, -16.5, 19.0), (0, -18.5, 15.6), (0, -16.4, 13.0), (0, -13.6, 13.6), (0, -12.8, 15.6)]
    for i, (a, b) in enumerate(zip(path, path[1:])):
        w = 5.0 - 0.45 * i
        c.beam(0, a, b, round(w * 2) / 2, 'neck', over=0.5)
        if i < 4:
            mid = [(a[k] + b[k]) / 2 for k in range(3)]
            me = c.part((0, mid[1] - (0.8 if i > 2 else 0), mid[2] + (w / 2 if i < 3 else 0.5)), rot=((-60, -80, -112, -150)[i], 0, 0), own=True)
            c.box(me, (-0.5, -2.5, -0.75), (0.5, 0.5, 0.75), 'crest')
    return c


def paint_drakkar():
    def knot(c):
        # a plait of two bands, all along the board
        if c.face not in ('left', 'right', 'top', 'front', 'back'):
            return None
        u = c.Z if c.face in ('left', 'right') or c.face == 'top' and abs(float(c.X.mean())) > 6 else c.X
        w = (c.Y + 3.5) if c.face != 'top' else (np.abs(c.X) - 9.1 if abs(float(c.X.mean())) > 6 else np.abs(c.Z) - 15.2)
        a = np.abs(w - 0.62 * np.sin(u * TAU / 5.0)) < 0.24
        b = np.abs(w + 0.62 * np.sin(u * TAU / 5.0)) < 0.24
        return a | b

    def neck(c):
        rows = scales(c.x if c.face in ('front', 'back') else c.z, -c.y, 1.5) * 0.13
        c.q.fill(c.q.all, OXBLOOD, 0.50 + c.lit * 1.2 + rows, 0.3)
        front = (c.face == 'front') | (c.face in ('left', 'right')) & (c.z < -1.6)
        c.q.fill(front & np.ones_like(c.x, bool), GOLD, 0.44 + c.lit * 1.1 - 0.22 * (np.abs((c.y + 20) % 1.5 - 0.75) < 0.2), 0.3)
        return c

    def head(c):
        rows = scales(c.X if c.face in ('front', 'back', 'top') else c.z, c.z if c.face == 'top' else c.y, 1.25) * 0.08
        c.q.fill(c.q.all, OXBLOOD, 0.53 + c.lit * 1.3 + rows, 0.3)
        rim = (c.y > -0.6) & (c.z < -4.6) & (c.face != 'top') | (c.y < -4.2) & (c.face != 'bottom') | (c.y < -3.1) & (c.z < -8)
        c.q.fill(np.broadcast_to(rim, c.q.a.shape), GOLD, 0.56 + c.lit * 1.2, 0.3)
        hole = (c.face == 'front') & (c.z < -9.5) & (np.abs(np.abs(c.x) - 1.6) < 0.45) & (np.abs(c.y + 2.6) < 0.4)
        c.q.put(np.broadcast_to(hole, c.q.a.shape), '#120404')
        return c

    def board(i):
        def fn(c):
            q = c.q
            y, z = c.y, c.z
            r, an = np.hypot(y, z), np.arctan2(y, z)
            if c.face in ('left', 'right'):
                part_ = np.floor((an / TAU + (0.02 * r)) * 8) % 2 == 0
                q.fill(q.all, SHIELDS[i], 0.56 + c.lit * 0.8 + 0.16 * (noise(z / 0.4, y / 3, 4) - 0.5), 0.3)
                q.fill(part_, HORN, 0.62 + c.lit * 0.8 + 0.16 * (noise(z / 0.4, y / 3, 4) - 0.5), 0.3)
                ring = np.maximum(np.abs(y), np.abs(z)) + np.minimum(np.abs(y), np.abs(z)) * 0.42
                q.fill(ring > 4.05, IRON, 0.62 + c.lit, 0.2)
                nails = (np.abs(ring - 3.55) < 0.22) & (np.abs((an / TAU * 12) % 1 - 0.5) < 0.16)
                q.fill(nails, GOLD, 0.85, 0)
            else:
                q.fill(q.all, IRON, 0.58 + c.lit, 0.2)
            return c
        return fn
    return {'wale': timber(WOOD, 0.46, 3.0, gilt=knot), 'stem': timber(WOOD, 0.42, 2.0, 'y'), 'neck': neck, 'head': head, 'jaw': stuff(OXBLOOD, 0.46, lambda c: np.where(c.y > 0.9, 0.18, 0)), 'crest': metal(GOLD, 0.52),
            'tooth': gloss(HORN, 0.80), 'tongue': gloss(FIRE, 0.30), 'horn': shell(lambda c: [(None, HORN, 0.10 - 0.05 * c.y), (np.abs((c.y + 20) % 1.25 - 0.6) < 0.18, HORN, -0.14)], 0.36), 'boss': metal(IRON, 0.70),
            **{f'shield{i}': board(i) for i in range(3)}, 'eyeL': eye(AMBER, '#120404', side=1, slit=True, brow=0.8), 'eyeR': eye(AMBER, '#120404', side=-1, slit=True, brow=0.8)}


# ───────────────────────────── Gumowa kaczka ─────────────────────────────
DUCK = ramp('#8a4a02', '#c47a04', '#eda50c', '#ffc81e', '#ffdf4a', '#fff08a', '#fffbd8')
BEAK = ramp('#7a2402', '#b83e06', '#e8620e', '#ff8a26', '#ffb25a', '#ffdcA0')


def duck():
    c = Ride('boat')
    c.low = 14
    body = c.part((0, 0, 0))
    c.soft(body, (-9.0, -5.0, -23.0), (9.0, 5.5, -14.5), 'body', 2.0)                 # the breast
    c.soft(body, (-7.0, -7.0, -21.5), (7.0, 3.0, -14.5), 'body', 1.5)
    c.both(body, (9.5, -4.0, -15.0), (12.0, 5.5, 14.0), 'body')                         # the sides round the hull
    c.both(body, (9.5, -2.5, -16.0), (13.0, 4.0, 15.0), 'body')
    c.soft(body, (-9.5, -4.0, 14.0), (9.5, 5.5, 20.0), 'body', 2.0)
    tail = c.part((0, -3.5, 17.0), rot=(34, 0, 0), own=True)                            # the tail, cocked
    c.soft(tail, (-6.5, -2.5, -2.0), (6.5, 3.0, 5.0), 'body', 1.5)
    c.soft(tail, (-5.0, -1.5, 3.0), (5.0, 2.0, 9.0), 'body', 1.0)
    c.box(tail, (-3.0, -1.0, 8.0), (3.0, 1.0, 11.5), 'body')
    c.box(tail, (-1.5, -0.5, 11.0), (1.5, 0.5, 13.0), 'body')
    for s in (1, -1):                                                                   # wings, tips up
        me = c.part((s * 13.0, -1.0, 1.0), rot=(-5, 5 * s, -6 * s), own=True)
        c.box(me, (0, -4.0, -8.0), (s * 1.75, 3.0, 7.0), 'wing')
        c.box(me, (0, -3.0, -9.5), (s * 1.5, 1.5, 11.0), 'wing')
        c.box(me, (0, -5.0, 3.0), (s * 1.25, 0.0, 13.0), 'wing')
    neck = c.part((0, -6.5, -17.5), own=True)
    c.soft(neck, (-4.5, -4.0, -4.0), (4.5, 2.0, 4.0), 'body', 1.0)
    head = c.part((0, -9.0, -18.5), own=True)
    c.soft(head, (-7.0, -11.5, -7.0), (7.0, 0.5, 6.0), 'body', 2.0)
    c.soft(head, (-6.0, -12.5, -6.0), (6.0, 1.0, 5.0), 'body', 1.5)
    c.box(head, (-1.0, -14.5, -2.0), (1.0, -12.0, 2.0), 'body')                          # a tuft
    c.box(head, (-0.5, -15.5, 0.0), (0.5, -13.5, 3.0), 'body')
    bill = c.part((0, -12.0, -25.0), own=True)
    c.soft(bill, (-3.5, -1.5, -5.5), (3.5, 1.0, 1.5), 'beak', 0.5)
    c.box(bill, (-4.0, -0.5, -4.5), (4.0, 0.5, 1.0), 'beak')
    c.soft(bill, (-3.0, 1.0, -4.0), (3.0, 2.5, 1.5), 'beaklow', 0.5)
    P.eyes(c, head, 3.6, -6.8, -7.05, 3.0, 3.5)
    c.tall(neck, head, bill, *[i for i, p in enumerate(c.parts) if p.get('parent') == head])
    return c


def paint_duck():
    def plastic(c):
        # smooth, with one long gleam where the light falls, and the seam of the mould down its middle
        q = c.q
        q.fill(q.all, DUCK, 0.60 + c.lit * 1.0 + {'top': 0.08, 'bottom': -0.16}.get(c.face, 0) - 0.010 * (c.Y + 4), 0.4)
        if c.face in ('left', 'right', 'front') and c.w > 4 and c.h > 4:
            g = (np.abs(q.y - 1.7 - 0.05 * q.x) < 0.34) & (q.x > c.w * 0.14) & (q.x < c.w * 0.62)
            q._over(g | (q.ell(c.w * 0.74, 1.8, 0.5, 0.34)), np.array([255, 253, 232.0]), 0.75)
        seam = (np.abs(c.X) < 0.13) & (c.face in ('front', 'back', 'top'))
        q._over(np.broadcast_to(seam, q.a.shape), DUCK[1], 0.4)
        return c

    def wing(c):
        q = c.q
        q.fill(q.all, DUCK, 0.62 + c.lit * 1.3, 0.3)
        if c.face in ('left', 'right'):
            for k, z0 in enumerate((4.0, 0.0, -4.0)):        # three rows of soft scallops
                d = np.hypot((c.z - z0) / 1.15, c.y + 1.0 - k * 0.2)
                q._over((np.abs(d - 3.9) < 0.22) & (c.z > z0 - 0.4), DUCK[2], 0.85)
                q._over((np.abs(d - 4.25) < 0.16) & (c.z > z0 - 0.2), DUCK[6], 0.6)
        return c

    def beak(c):
        q = c.q
        q.fill(q.all, BEAK, 0.58 + c.lit * 1.4, 0.3)
        hole = (c.face == 'top') & (np.hypot((np.abs(c.x) - 1.3) / 0.32, (c.z + 1.4) / 0.6) < 1)
        q.put(np.broadcast_to(hole, q.a.shape), BEAK[0])
        return c
    ink = ramp('#0a0a12', '#141420', '#24243a', '#3a3a5a', '#6a6a94')
    return {'body': plastic, 'wing': wing, 'beak': beak, 'beaklow': stuff(BEAK, 0.40), 'eyeL': eye(ink, '#1a0e02', side=1, glow=0.3, rim='#3a2204'), 'eyeR': eye(ink, '#1a0e02', side=-1, glow=0.3, rim='#3a2204')}


# ───────────────────────────── Flaming: an inflatable ring, a long neck, feathers of plastic ─────────────────────────────
PINK = ramp('#6a0c3a', '#a81e5c', '#de3c80', '#ff6ba2', '#ff98c0', '#ffc4da', '#fff0f6')
CORAL = ramp('#7a1230', '#b82646', '#ea4a5e', '#ff7c80', '#ffb0a8', '#ffe0d8')


def flamingo():
    c = Ride('boat')
    c.low = 27
    ring = c.part((0, 0, 0))
    # the ring: a fat tube of air round the hull, in chambers
    for z in (-14.5, -7.0, 0.5, 8.0):
        for s in (1, -1):
            c.box(ring, (s * 10.0, -4.5, z), (s * 14.0, 4.5, z + 7.0), 'tube')
            c.box(ring, (s * 10.0, -3.0, z + 0.5), (s * 15.0, 3.0, z + 6.5), 'tube')
            c.box(ring, (s * 10.5, -5.0, z + 0.5), (s * 13.0, 5.0, z + 6.5), 'tube')
    for z0, z1, zz0, zz1 in ((-21.0, -16.0, -22.0, -16.0), (16.0, 21.0, 16.0, 22.0)):
        c.box(ring, (-13.0, -4.5, z0), (-4.5, 4.5, z1), 'tube')
        c.box(ring, (4.5, -4.5, z0), (13.0, 4.5, z1), 'tube')
        c.box(ring, (-4.0, -5.0, z0 - 0.5 * (z0 < 0)), (4.0, 5.0, z1 + 0.5 * (z0 > 0)), 'tube')
        c.box(ring, (-12.0, -3.0, zz0), (12.0, 3.0, zz1), 'tube')
        c.box(ring, (-14.0, -3.0, z0 + 1), (14.0, 3.0, z1), 'tube')
    c.box(ring, (12.0, -5.75, 5.5), (13.5, -4.75, 7.0), 'valve')
    # the neck in an S, chambers again
    path = [(0, -3.5, -19.5), (0, -9.0, -22.5), (0, -14.5, -22.8), (0, -19.5, -20.2), (0, -24.5, -18.0), (0, -29.0, -18.5), (0, -31.6, -21.4)]
    tall = []
    for i, (a, b) in enumerate(zip(path, path[1:])):
        w = (6.0, 5.5, 5.0, 4.5, 4.5, 4.5)[i]
        tall.append(c.beam(0, a, b, w, 'neck', over=0.0))
        c.box(tall[-1], (-w / 2 + 0.75, -0.75, -w / 2 - 0.5), (w / 2 - 0.75, w, w / 2 + 0.5), 'neck')
    head = c.part((0, -32.5, -23.0), rot=(14, 0, 0), own=True)
    c.soft(head, (-3.5, -3.5, -4.5), (3.5, 3.0, 3.5), 'neck', 1.0)
    c.box(head, (-2.5, -1.5, -8.0), (2.5, 2.5, -4.0), 'bill')
    tip = c.part((0, -30.0, -30.5), rot=(50, 0, 0), own=True)
    c.box(tip, (-2.0, -2.0, -3.0), (2.0, 1.5, 1.5), 'beak')
    c.box(tip, (-1.5, -1.0, -5.0), (1.5, 1.0, -2.5), 'beak')
    P.eyes(c, head, 3.55, -0.6, -2.4, 2.25, 2.25, yaw=78)
    c.tall(*tall, head, tip, *[i for i, p in enumerate(c.parts) if p.get('parent') == head])
    # wings and tail: big feathers of film
    for s in (1, -1):
        for k, (y, z, deg, ln) in enumerate(((-4.5, 0.0, 16, 13), (-5.0, 2.5, 24, 13), (-5.5, 5.0, 33, 12))):
            me = c.part((s * (13.5 + 0.7 * k), y, z), rot=(deg, 7 * s, -14 * s), own=True)
            c.box(me, (0, -2.5, 0), (s * 1.0, 3.0, ln - 3), 'plume')
            c.box(me, (0, -1.5, ln - 3.5), (s * 1.0, 2.0, ln), 'plume')
    for x, deg in ((-4.5, -20), (0, 0), (4.5, 20)):
        me = c.part((x, -4.0, 19.5), rot=(42, deg, 0), own=True)
        c.box(me, (-2.5, -0.5, 0), (2.5, 0.5, 7.0), 'plume')
        c.box(me, (-1.5, -0.5, 6.5), (1.5, 0.5, 9.0), 'plume')
    return c


def paint_flamingo():
    def film(mat, v, seams=True):
        def fn(c):
            q = c.q
            q.fill(q.all, mat, v + c.lit * 1.5, 0.3)
            if c.w > 2.4 and c.h > 2.4 and c.face != 'bottom':
                y = 1.1 if c.face != 'top' else c.h * 0.4
                q._over((np.abs(q.y - y) < 0.26) & (q.x > c.w * 0.18) & (q.x < c.w * 0.60) | q.ell(c.w * 0.74, y, 0.36, 0.26), np.array([255, 250, 252.0]), 0.8)
            if seams:
                q._over(q.edge_all(), mat[1], 0.45)
            return c
        return fn

    def plume(c):
        q = c.q
        z = c.z
        q.fill(q.all, PINK, 0.40 + 0.032 * z + c.lit * 1.1 - 0.12 * (np.abs(((z * 0.9 + np.abs(c.y if c.face in ('left', 'right') else c.x) * 0.9) % 1.5) - 0.75) < 0.2), 0.3)
        q._over(np.abs(c.y if c.face in ('left', 'right') else c.x) < 0.15, PINK[6], 0.55)
        q._over(q.edge_all(), PINK[1], 0.5)
        return c
    ink = ramp('#0c0a10', '#1a1620', '#2c2634', '#463e50', '#7a7086')
    return {'tube': film(PINK, 0.52), 'neck': film(PINK, 0.58), 'plume': plume, 'bill': stuff(WHITE, 0.62), 'beak': gloss(ink, 0.42, spot=0.7), 'valve': stuff(WHITE, 0.7),
            'eyeL': eye(ramp('#4a2a02', '#a8620a', '#f0a81e', '#ffdc6a'), '#1a0410', side=1), 'eyeR': eye(ramp('#4a2a02', '#a8620a', '#f0a81e', '#ffdc6a'), '#1a0410', side=-1)}


# ───────────────────────────── Rekin: he has swallowed the bow, his fins cut the water ─────────────────────────────
HIDE = ramp('#0c1822', '#18303f', '#2a4c5e', '#42707f', '#6496a2', '#93bcc2', '#cbe2e2')
BELLY = ramp('#6a7c86', '#9aacb2', '#c8d6d8', '#eaf2f0', '#ffffff')
GUM = ramp('#2a0608', '#560c12', '#8c1a20', '#c03a3a', '#e87468')


def shark():
    c = Ride('boat')
    c.low = 0
    body = c.part((0, 0, 0))
    # the upper jaw: a broad head that runs out into a snout
    c.soft(body, (-11.5, -7.0, -21.0), (11.5, 0.0, -9.0), 'skin', 1.5)
    c.soft(body, (-10.0, -8.0, -25.0), (10.0, -1.0, -11.0), 'skin', 1.5)
    c.soft(body, (-8.0, -8.0, -29.0), (8.0, -2.0, -20.0), 'skin', 1.5)
    c.soft(body, (-5.5, -7.5, -32.5), (5.5, -3.0, -26.0), 'skin', 1.0)
    c.box(body, (-3.0, -7.0, -34.0), (3.0, -4.0, -30.0), 'skin')
    c.box(body, (-7.5, -1.0, -24.0), (7.5, 1.0, -14.0), 'gum')
    # the lower jaw, open
    jaw = c.part((0, 4.5, -13.0), rot=(8, 0, 0), own=True)
    c.soft(jaw, (-10.5, -1.5, -11.0), (10.5, 3.0, 2.0), 'skin', 1.5)
    c.soft(jaw, (-8.0, -1.0, -14.5), (8.0, 2.5, -8.0), 'skin', 1.0)
    c.box(jaw, (-7.5, -2.0, -11.5), (7.5, -0.5, 0.0), 'gum')
    # teeth: two rows above, one below
    for i in range(9):
        a = math.radians(-78 + 156 * i / 8)
        x, z = 8.3 * math.sin(a), -14.5 - 10.8 * math.cos(a)
        me = c.part((x, 0.2, z), rot=(0, -math.degrees(a), 0), own=True)
        c.box(me, (-1.25, -0.5, -1.0), (1.25, 1.5, 0.0), 'tooth')
        c.box(me, (-0.75, 1.5, -0.75), (0.75, 2.75, -0.25), 'tooth')
        c.box(me, (-0.25, 2.75, -0.75), (0.25, 3.75, -0.25), 'tooth')
        if i % 2 == 1:
            me = c.part((x * 0.96, 3.2, z + 0.6), rot=(0, -math.degrees(a), 0), own=True)
            c.box(me, (-1.0, -1.25, -0.5), (1.0, 0.75, 0.5), 'tooth')
            c.box(me, (-0.5, -2.75, -0.25), (0.5, -1.25, 0.25), 'tooth')
    for s in (1, -1):
        me = c.part((s * 10.2, -5.0, -17.5), rot=(0, -70 * s, 0), own=True, fine=2)
        c.box(me, (-1.5, -1.25, -1.6), (1.5, 1.25, 0.0), 'eye' + ('L' if s > 0 else 'R'), bake=False)
        c.shine(me, ('eyeL', 'eyeR'))
    # his flanks along the hull, gills in them
    c.both(body, (9.75, -5.0, -12.0), (12.5, 5.5, 8.0), 'skin')
    c.both(body, (9.75, -4.0, 7.0), (11.5, 5.0, 18.0), 'skin')
    c.both(body, (10.0, -3.5, -14.0), (13.5, 4.0, 1.0), 'skin')
    c.soft(body, (-10.0, -4.0, 14.5), (10.0, 5.0, 21.0), 'skin', 1.5)
    c.soft(body, (-7.0, -3.5, 19.0), (7.0, 4.0, 26.0), 'skin', 1.5)
    c.soft(body, (-4.0, -3.0, 24.5), (4.0, 3.0, 31.0), 'skin', 1.0)
    # fins
    dorsal = c.part((0, -4.0, 14.5), rot=(22, 0, 0), own=True)
    c.box(dorsal, (-1.5, -4.0, -1.0), (1.5, 1.0, 8.5), 'fin')
    c.box(dorsal, (-1.0, -8.0, 1.0), (1.0, -4.0, 8.0), 'fin')
    c.box(dorsal, (-1.0, -11.5, 3.0), (1.0, -8.0, 8.0), 'fin')
    c.box(dorsal, (-0.5, -14.0, 5.0), (0.5, -11.5, 8.5), 'fin')
    for s in (1, -1):
        me = c.part((s * 13.0, 2.0, -12.0), rot=(6, -22 * s, 26 * s), own=True)
        c.box(me, (0, -1.0, -3.0), (s * 6.0, 0.5, 4.0), 'fin')
        c.box(me, (s * 5.5, -0.75, -1.0), (s * 10.0, 0.25, 4.5), 'fin')
        c.box(me, (s * 9.5, -0.5, 1.5), (s * 13.0, 0.0, 5.0), 'fin')
    tail = c.part((0, 0, 29.5), rot=(0, 0, 0), own=True)
    for y, a in ((1, 0), (-1, 1)):
        me = c.part((0, 0, 29.5), rot=(-38 * y, 0, 0), own=True)
        c.box(me, (-1.0, 0 if y > 0 else -6.0, -1.5), (1.0, 6.0 if y > 0 else 0, 3.5), 'fin')
        c.box(me, (-0.5, 5.5 if y > 0 else -11.0 - a * 2, -0.5), (0.5, 9.0 if y > 0 else -5.5, 3.0), 'fin')
    del tail
    return c


def paint_shark():
    def skin(c):
        q = c.q
        n = noise(c.X / 2.2 + c.Z / 3, c.Y / 1.4 + c.Z / 5, 3) - 0.5
        q.fill(q.all, HIDE, 0.50 + c.lit * 1.4 + n * 0.12, 0.35)
        q.fill((noise(c.X / 0.8 + c.Z * 0.9, c.Y / 0.8, 9) > 0.80) & (c.Y < -1), HIDE, 0.36 + c.lit, 0.3)
        low = c.Y + 0.7 * np.sin(c.Z * 0.42) + 0.5 * (noise(c.Z / 0.7, c.X / 0.7, 6) - 0.5) > (0.6 if c.Z.mean() > -9 else -1.6)
        q.fill(low, BELLY, 0.62 + c.lit * 1.2, 0.35)
        if c.face in ('left', 'right'):       # gills
            for z in (-9.6, -7.8, -6.0, -4.2):
                g = np.abs(c.Z - z - 0.5 * np.sin((c.Y + 3) * 0.8)) < 0.24
                q._over(g & (c.Y > -3.6 + 0.15 * (z + 9)) & (c.Y < 2.4), HIDE[0], 0.9)
                q._over((np.abs(c.Z - z - 0.45 - 0.5 * np.sin((c.Y + 3) * 0.8)) < 0.13) & (c.Y > -3.2) & (c.Y < 2.0), HIDE[6], 0.5)
        hole = (c.face in ('front', 'top')) & (np.hypot((np.abs(c.X) - 2.6) / 0.7, (c.Y + 6.2 if c.face == 'front' else c.Z + 30.0) / 0.45) < 1)
        q.put(np.broadcast_to(hole, q.a.shape), '#081018')
        # a scar over the nose
        if c.face == 'top':
            d = np.abs((c.X - 2.0) - (c.Z + 24) * 0.5)
            m = (d < 0.2) & (c.Z > -27) & (c.Z < -19)
            q._over(m | (np.abs((c.Z * 1.0 + c.X * 0.4) % 1.6 - 0.8) < 0.14) & (d < 0.8) & (c.Z > -26.4) & (c.Z < -19.6), BELLY[1], 0.7)
        return c

    def fin(c):
        q = c.q
        q.fill(q.all, HIDE, 0.44 + c.lit * 1.3 + (noise(c.Z / 0.5, (c.Y + c.X) / 2.6, 8) - 0.5) * 0.16, 0.35)
        q.fill(q.edge_all(), HIDE, 0.30 + c.lit, 0.3)
        return c

    def dead_eye(c):
        q = c.q
        q.put(q.all, '#0a0e14')
        if c.face == 'front':
            q.fill(q.ell(c.w / 2, c.h / 2, c.w * 0.46, c.h * 0.46), ramp('#0a1420', '#16283a', '#2c4a62'), 0.5, 0)
            q.put(q.ell(c.w / 2, c.h / 2, c.w * 0.30, c.h * 0.34), '#02040a')
            q.light(q.ell(c.w * 0.36, c.h * 0.32, 0.42), WHITE, 0.95)
        return c
    return {'skin': skin, 'fin': fin, 'gum': stuff(GUM, 0.46, grain=0.2), 'tooth': gloss(ramp('#8a8470', '#c2bca6', '#ece8d8', '#ffffff'), 0.72), 'eyeL': dead_eye, 'eyeR': dead_eye}


# ───────────────────────────── Gondola: black lacquer, gold, the iron comb at its bow, a lantern at the stern ─────────────────────────────
LACQUER = ramp('#030308', '#0a0a14', '#141424', '#222238', '#383854', '#5e5e86', '#a4a4cc')
VELVET = ramp('#22040a', '#42070f', '#6c0c16', '#9a1620', '#c62a2e', '#ea5a4c')
CANDLE = ramp('#a03c04', '#e8780c', '#ffb02c', '#ffdc72', '#fff6cc')


def gondola():
    c = Ride('boat')
    c.low = 16
    hull = c.part((0, 0, 0))
    c.both(hull, (9.75, -4.0, -16.25), (11.5, 4.0, 16.25), 'side')
    c.both(hull, (7.75, -5.0, -16.5), (11.5, -3.0, 16.5), 'rim')
    # both ends rise in steps
    for s, zs in ((-1, ((-19.0, -14.5, -5.0, 9.5), (-24.0, -18.0, -7.0, 5.0), (-28.5, -23.0, -8.0, 3.5))), (1, ((14.5, 19.0, -5.0, 9.5), (18.0, 24.0, -8.0, 4.5), (23.0, 28.5, -12.0, 3.0), (27.0, 31.0, -16.5, 2.0)))):
        for z0, z1, top, w in zs:
            c.box(hull, (-w, top, z0), (w, 4.5 if abs(z0 + z1) < 34 else top + 6.0, z1), 'side')
            c.box(hull, (-w - 0.5, top - 1.0, z0 - 0.25), (w + 0.5, top + 0.5, z1 + 0.25), 'rim')
    # the iron at the bow: a blade in an S with six teeth that look forward, one back
    iron = c.part((0, -9.0, -28.0), own=True)
    c.box(iron, (-0.75, -9.0, -2.5), (0.75, 7.0, 1.0), 'iron')
    c.box(iron, (-0.75, -14.0, -4.0), (0.75, -8.5, 1.5), 'iron')
    c.box(iron, (-0.75, -15.5, -2.5), (0.75, -13.5, 3.5), 'iron')
    for i in range(6):
        c.box(iron, (-0.5, -7.0 + i * 2.0, -5.5), (0.5, -6.0 + i * 2.0, -2.0), 'iron')
    c.box(iron, (-0.5, -3.0, 0.5), (0.5, -2.0, 4.0), 'iron')
    c.tall(iron)
    # horses of the sea in gold on the sides: a volute each
    for s in (1, -1):
        for z in (-9.0, 9.0):
            me = c.part((s * 11.5, -0.5, z), own=True)
            c.box(me, (0, -2.5, -2.5), (s * 0.75, 2.5, 2.5), 'volute')
    # cushions of velvet behind the driver, a brass rail
    c.soft(hull, (-7.0, -5.5, 12.0), (7.0, -2.0, 14.5), 'velvet', 0.5)
    c.box(hull, (-7.5, -9.0, 14.25), (7.5, -4.5, 15.5), 'velvet')
    c.box(hull, (-8.0, -10.0, 14.0), (8.0, -8.75, 15.75), 'gold')
    c.both(hull, (7.0, -11.0, 14.0), (8.5, -4.5, 15.75), 'gold')
    c.box(hull, (-1.0, -11.5, 14.0), (1.0, -9.5, 15.75), 'gold')
    # the lantern on a bent pole at the stern
    for a, b in (((0, -16.0, 28.5), (0, -25.0, 29.5)), ((0, -25.0, 29.5), (0, -29.5, 27.0)), ((0, -29.5, 27.0), (0, -30.5, 23.0))):
        c.beam(0, a, b, 1.0, 'gold', over=0.25)
    lamp_ = c.part((0, -30.0, 23.0), 'dangle', 0, own=True, phase=0.4, rate=0.8)
    c.box(lamp_, (-0.25, 0.0, -0.25), (0.25, 1.5, 0.25), 'gold')
    c.box(lamp_, (-2.0, 1.5, -2.0), (2.0, 2.5, 2.0), 'gold')
    c.box(lamp_, (-1.0, 1.0, -1.0), (1.0, 2.0, 1.0), 'gold')
    c.box(lamp_, (-1.5, 2.5, -1.5), (1.5, 6.5, 1.5), 'candle')
    c.both(lamp_, (1.25, 2.25, -1.75), (1.75, 6.75, -1.25), 'gold')
    c.both(lamp_, (1.25, 2.25, 1.25), (1.75, 6.75, 1.75), 'gold')
    c.box(lamp_, (-2.0, 6.5, -2.0), (2.0, 7.25, 2.0), 'gold')
    c.box(lamp_, (-0.75, 7.0, -0.75), (0.75, 8.5, 0.75), 'gold')
    c.shine(lamp_, ('candle',))
    # and a small one at the bow
    pole = c.beam(0, (0, -8.5, -24.5), (0, -14.0, -24.0), 0.75, 'gold')
    bow = c.part((0, -15.5, -24.0), own=True)
    c.box(bow, (-1.0, -1.5, -1.0), (1.0, 1.5, 1.0), 'candle')
    c.box(bow, (-1.5, -2.25, -1.5), (1.5, -1.5, 1.5), 'gold')
    c.box(bow, (-1.5, 1.5, -1.5), (1.5, 2.0, 1.5), 'gold')
    c.shine(bow, ('candle',))
    c.tall(pole, bow, len(c.parts) - 1)
    # the pole's loop: a fòrcola of walnut on the right side
    c.box(hull, (-11.5, -8.5, 8.0), (-9.5, -4.0, 10.0), 'walnut')
    c.box(hull, (-12.5, -9.5, 7.0), (-10.0, -7.5, 9.0), 'walnut')
    return c


def paint_gondola():
    def side(c):
        q = c.q
        q.fill(q.all, LACQUER, 0.40 + c.lit * 1.3 + 0.10 * (noise(c.Z / 4, c.Y / 0.5, 3) - 0.5), 0.3)
        if c.face in ('left', 'right'):
            q._over(np.abs(c.Y - 0.35 * np.sin(c.Z / 3) + 2.0) < 0.22, LACQUER[6], 0.5)         # the sky in the lacquer
            wave_ = np.abs(c.Y - 3.0 - 0.45 * np.sin(c.Z * TAU / 3.2)) < 0.20
            if c.h > 6:
                q.relief(wave_, GOLD, 0.62, 0.15, line=0.45, drop=0.4)
        return c

    def rim(c):
        q = c.q
        q.fill(q.all, GOLD, 0.52 + c.lit * 1.4, 0.3)
        u = c.Z if c.face in ('left', 'right', 'top') else c.X
        q._over(np.abs((u + 90) % 1.5 - 0.75) < 0.12, GOLD[1], 0.6)
        return c

    def volute(c):
        q = c.q
        if c.face in ('left', 'right'):
            r, an = np.hypot(c.y, c.z), np.arctan2(c.y, c.z)
            m = np.abs(((np.log(r + 0.45) * 1.5 - an / TAU) % 1) - 0.5) < 0.27
            m &= r < 2.5
            q.a[:] = 0
            q.relief(m | (r < 0.55), GOLD, 0.66, 0.3, amp=0.5, line=0.5, drop=0)
        else:
            q.a[:] = 0
        return c

    def velvet(c):
        q = c.q
        u, w = over(c)
        d = np.abs((u + 90) % 3.5 - 1.75) + np.abs((w + 90) % 3.5 - 1.75)
        q.fill(q.all, VELVET, 0.50 + c.lit * 1.2 + 0.12 * np.cos(d * 1.7), 0.4)
        q.relief(np.hypot((u + 90) % 3.5 - 1.75, (w + 90) % 3.5 - 1.75) < 0.36, GOLD, 0.7, 0.3, line=0.5)
        return c
    return {'side': side, 'rim': rim, 'iron': metal(STEEL, 0.66), 'gold': metal(GOLD, 0.58), 'volute': volute, 'velvet': velvet, 'candle': lamp(CANDLE, 0.72), 'walnut': timber(TEAK, 0.56, 9)}


# ───────────────────────────── Statek piracki: guns, a bowsprit, a chest at the bow, a black flag behind ─────────────────────────────
CLOTH = ramp('#050508', '#0d0d14', '#191922', '#2a2a36', '#444454', '#6e6e82')
BRASS = ramp('#241204', '#4a280a', '#7a4a14', '#ac7424', '#d8a442', '#f4d078', '#fff4c4')


def pirate():
    c = Ride('boat')
    c.low = 0
    hull = c.part((0, 0, 0))
    c.both(hull, (9.75, -5.0, -15.0), (11.5, 5.0, 16.0), 'plank')
    c.both(hull, (7.5, -6.0, -15.5), (12.25, -4.5, 16.5), 'rail')
    c.both(hull, (11.25, 0.75, -15.5), (12.25, 2.0, 16.5), 'rail')
    c.box(hull, (-9.0, -5.0, -18.0), (9.0, 5.0, -15.5), 'plank')
    c.box(hull, (-6.5, -5.5, -20.5), (6.5, 4.0, -17.5), 'plank')
    c.box(hull, (-3.5, -6.0, -23.0), (3.5, 3.0, -20.0), 'plank')
    c.box(hull, (-7.0, -6.5, -21.0), (7.0, -5.0, -15.5), 'rail')
    c.box(hull, (-4.0, -7.0, -23.5), (4.0, -5.5, -19.5), 'rail')
    # the bowsprit with a little lantern under it
    sprit = c.beam(0, (0, -6.0, -19.0), (0, -7.5, -38.0), 1.75, 'spar')
    for f in (0.35, 0.65, 0.95):
        c.box(sprit, (-1.25, 19.5 * f - 0.5, -1.25), (1.25, 19.5 * f + 0.5, 1.25), 'rope')
    # the stern: a castle with two windows lit from inside, a lantern at each corner
    c.box(hull, (-10.0, -9.0, 15.5), (10.0, 5.0, 19.0), 'castle')
    c.box(hull, (-11.0, -10.5, 15.0), (11.0, -9.0, 19.5), 'rail')
    c.both(hull, (10.0, -13.0, 15.5), (11.5, -9.0, 17.0), 'spar')
    c.both(hull, (4.5, -12.5, 16.0), (5.5, -10.5, 17.0), 'spar')
    c.box(hull, (-11.0, -13.5, 15.75), (11.0, -12.5, 17.25), 'rail')
    glass = c.part((0, -4.0, 19.0), own=True)
    c.both(glass, (2.0, -2.5, 0.0), (7.0, 2.0, 0.5), 'window')
    c.shine(glass, ('window',))
    for s in (1, -1):
        me = c.part((s * 10.75, -14.0, 16.25), own=True)
        c.box(me, (-1.0, -3.0, -1.0), (1.0, 0.0, 1.0), 'candle')
        c.box(me, (-1.5, -4.0, -1.5), (1.5, -3.0, 1.5), 'brass')
        c.box(me, (-0.5, -5.0, -0.5), (0.5, -4.0, 0.5), 'brass')
        c.box(me, (-1.25, -0.25, -1.25), (1.25, 0.75, 1.25), 'brass')
        c.shine(me, ('candle',))
    # guns: two on a side, their mouths through the planks
    for s in (1, -1):
        for z in (-12.0, 7.5):
            me = c.part((s * 11.0, -1.75, z), rot=(0, 0, -4 * s), own=True)
            c.box(me, (0, -2.0, -2.0), (s * 0.75, 2.0, 2.0), 'port')
            c.box(me, (s * -0.5, -1.25, -1.25), (s * 5.0, 1.25, 1.25), 'gun')
            c.box(me, (s * 3.5, -1.5, -1.5), (s * 4.25, 1.5, 1.5), 'gun')
            c.box(me, (s * 4.75, -1.5, -1.5), (s * 6.0, 1.5, 1.5), 'gun')
            c.box(me, (s * 5.75, -0.75, -0.75), (s * 6.1, 0.75, 0.75), 'mouth')
    # a chest that does not close any more, at the bow inside
    chest = c.part((0, -3.0, -11.5), rot=(0, 8, 0), own=True)
    c.box(chest, (-4.0, -2.0, -2.5), (4.0, 3.0, 2.5), 'chest')
    c.box(chest, (-3.5, -3.0, -2.0), (3.5, -1.0, 2.0), 'coins')
    c.box(chest, (-1.5, -3.75, -1.0), (2.0, -2.5, 1.0), 'coins')
    lid_ = c.part((0, -5.0, -14.0), rot=(38, 8, 0), own=True)
    c.box(lid_, (-4.0, -4.5, -1.25), (4.0, 0.5, 0.75), 'chest')
    for x, y, z, ph in ((-1.6, -7.0, -11.2, 0.0), (2.0, -6.6, -12.4, 2.1), (0.4, -7.6, -10.6, 4.0)):
        me = c.part((x, y, z), 'glint', -1, own=True, glow=True, phase=ph, rate=1.2)
        c.parts[me]['scale'] = 0.45
        c.parts[me]['boxes'] = [{'origin': [-3.5, -3.5, 0], 'size': [7, 7, 0], 'tex': 'star', 'inflate': 0.0, 'mirror': False, '_bake': False}, {'origin': [0, -3.5, -3.5], 'size': [0, 7, 7], 'tex': 'starside', 'inflate': 0.0, 'mirror': False, '_bake': False}]
    # a mast behind everybody: the flag flies backwards, so nobody's view of the driver is covered
    c.box(hull, (-1.0, -40.0, 17.0), (1.0, -9.0, 19.0), 'spar')
    c.box(hull, (-1.5, -41.5, 16.5), (1.5, -40.0, 19.5), 'brass')
    c.box(hull, (-1.5, -26.0, 16.5), (1.5, -24.5, 19.5), 'rope')
    a = c.part((0, -39.0, 19.0), 'dangle', -1, own=True, rate=0.35, phase=0.0)
    c.box(a, (-0.25, 0, 0), (0.25, 12.0, 8.0), 'flag0')
    b = c.part((0, -39.0, 27.0), 'dangle', a, own=True, rate=0.5, phase=1.2)
    c.box(b, (-0.25, 0.5, 0), (0.25, 11.5, 7.0), 'flag1')
    return c


def paint_pirate():
    def gilt(c):
        if c.face in ('left', 'right') and c.h > 6:
            return np.abs(c.Y + 2.9 - 0.35 * np.sin(c.Z * TAU / 4)) < 0.2
        return None

    def castle(c):
        timber(TEAK, 0.44, 2.4, 'x')(c)
        q = c.q
        if c.face == 'back':
            for x in (-4.5, 4.5):
                q.relief((np.abs(c.X - x) < 3.1) & (np.abs(c.Y + 4.25) < 2.9), BRASS, 0.60, 0.3, line=0.6)
            m = np.abs(c.Y - 0.6 - 0.8 * np.cos(c.X * TAU / 9)) < 0.3
            q.relief(m, BRASS, 0.62, 0.25, line=0.5)
        return c

    def window(c):
        q = c.q
        glow = CANDLE
        q.light(q.all, glow, np.clip(0.72 - 0.05 * np.abs(c.y) + 0.05 * math.sin(TAU * c.t), 0, 0.98), dither=0.3)
        u = np.abs(c.x) - 4.5
        bars = (np.abs((u + 20.0) % 1.25 - 0.62) < 0.12) | (np.abs((c.y + 20.25) % 1.5 - 0.75) < 0.12)
        q.put(bars, TEAK[1])
        q.g[bars] = 0
        return c

    def chest(c):
        timber(WOOD, 0.44, 1.6, 'x', seed=8)(c)
        q = c.q
        q.relief(np.abs(np.abs(c.x) - 2.6) < 0.45, BRASS, 0.60 + np.clip(c.lit, -0.2, 0.2), 0.25, line=0.6)
        q.relief(q.edge_all(), BRASS, 0.52, 0.2, line=0.3, drop=0)
        return c

    def coins(c):
        q = c.q
        u, w = over(c)
        q.fill(q.all, GOLD, 0.30 + c.lit, 0.3)
        r = np.random.RandomState(4)
        for _ in range(26):
            x, y = r.uniform(0, c.w), r.uniform(0, c.h)
            q.relief(q.ell(x, y, 0.72, 0.5), GOLD, 0.74, 0.3, amp=0.5, line=0.6, drop=0.5)
        return c

    def flag(first):
        def fn(c):
            q = c.q
            if c.face not in ('left', 'right'):
                q.fill(q.all, CLOTH, 0.4, 0.2)
                return c
            z = c.Z - 19.0
            y = c.Y + 39.0
            q.fill(q.all, CLOTH, 0.44 + 0.16 * np.sin(z * 0.8 + y * 0.12) + c.lit * 0.4 + 0.06 * np.where((np.floor(q.x * 4) + np.floor(q.y * 4)) % 2 == 0, 1, -1), 0.3)
            if not first:       # the torn end
                q.a[(z > 13.4 + 1.3 * np.sin(y * 1.9) + 0.6 * np.sin(y * 4.1))] = 0
            # a skull with a scarf over two sabres
            sk = lambda px, py, rx, ry: ((z - px) / rx) ** 2 + ((y - py) / ry) ** 2 < 1  # noqa: E731
            for k in (-1, 1):
                d = np.abs((z - 7.4) * 0.62 - k * (y - 7.6)) / 1.18
                blade = (d < 0.42) & (np.abs(z - 7.4) < 5.4) & (y > 3.6) & (y < 11.6)
                q.fill(blade, WHITE, 0.62, 0.3)
            head = sk(7.4, 4.9, 2.9, 2.7) | (np.abs(z - 7.4) < 1.7) & (y > 5.5) & (y < 8.8)
            q._over(q.grow(head, 2) & ~head, CLOTH[0], 0.9)
            q.fill(head, WHITE, 0.72 - 0.05 * (y - 4), 0.3)
            q.fill(head & (y < 3.9), VELVET, 0.60, 0.3)
            q.fill(np.hypot(z - 4.2, y - 4.0) < 0.6, VELVET, 0.52, 0.3)
            q.put(sk(6.2, 5.6, 0.75, 0.85) | sk(8.6, 5.6, 0.75, 0.85) | (np.abs(z - 7.4) < 0.3) & (y > 6.3) & (y < 7.1), '#0a0a10')
            q.put(head & (y > 7.5) & (np.abs((z * 1.0 + 20.1) % 0.85 - 0.4) < 0.13), '#0a0a10')
            return c
        return fn

    def port(c):
        q = c.q
        q.fill(q.all, TEAK, 0.30 + c.lit, 0.3)
        q.relief(q.edge_all() | q.edge(q.all, 1), BRASS, 0.5, 0.2, line=0.3, drop=0)
        return c

    def sheets(s, t):
        s.cross('star', K.star_pic(s.pic(7, 7), 3.5, 3.5, 3.4, ramp('#ffd98a', '#fff0c4', '#ffffff')))
    return {'plank': timber(TEAK, 0.50, 2.5, gilt=gilt), 'castle': castle, 'rail': timber(WOOD, 0.46, 9), 'spar': timber(WOOD, 0.50, 9, 'y'), 'rope': stuff(ramp('#4a3820', '#8a6c40', '#c2a064', '#ecd29a'), 0.5, lambda c: 0.16 * np.sin((c.X + c.Y * 2 + c.Z) * 5)),
            'gun': metal(BRASS, 0.50), 'mouth': lambda c: (c.q.put(c.q.all, '#050507'), c)[1], 'port': port, 'brass': metal(BRASS, 0.58), 'candle': lamp(CANDLE, 0.72), 'window': window, 'chest': chest, 'coins': coins,
            'flag0': flag(True), 'flag1': flag(False), '_sheets': sheets}


# ───────────────────────────── Rakieta: a racing hull, a jet on each side, fire behind it ─────────────────────────────
PEARL = ramp('#3c4660', '#6a7898', '#9eacc8', '#ccd6e8', '#eef3fb', '#ffffff')
RED = ramp('#2c0406', '#5c0a0c', '#981414', '#d42420', '#f8503c', '#ff9478')
CARBON = ramp('#06070a', '#0f1116', '#1a1d25', '#2a2e3a', '#424858', '#6a7288')
PLASMA = ramp('#0a2a8a', '#1a62e8', '#3aa4ff', '#8adcff', '#e6fbff', '#ffffff')


def rocket():
    c = Ride('boat')
    c.low = 0
    hull = c.part((0, 0, 0))
    # the nose
    c.soft(hull, (-9.5, -4.5, -20.0), (9.5, 5.0, -14.5), 'shell', 1.0)
    c.soft(hull, (-8.0, -4.0, -25.0), (8.0, 4.0, -18.0), 'shell', 1.0)
    c.soft(hull, (-5.5, -3.0, -30.0), (5.5, 3.0, -23.0), 'shell', 1.0)
    c.soft(hull, (-3.0, -2.0, -34.0), (3.0, 2.0, -28.5), 'tip', 0.5)
    c.box(hull, (-1.0, -5.5, -27.0), (1.0, -3.0, -15.0), 'stripe')
    # a low screen of smoked glass
    glass = c.part((0, -4.0, -15.5), rot=(-52, 0, 0), own=True)
    c.box(glass, (-7.5, -6.5, -0.25), (7.5, 0.0, 0.5), 'glass')
    c.both(glass, (7.0, -7.0, -0.5), (8.0, 0.5, 0.75), 'carbon')
    # side pods
    c.both(hull, (9.75, -4.5, -17.0), (12.5, 3.5, 6.0), 'shell')
    c.both(hull, (12.0, -3.0, -13.0), (13.5, 1.5, 4.0), 'shell')
    c.both(hull, (9.5, -5.5, -16.0), (11.0, -4.0, 15.0), 'carbon')
    c.both(hull, (9.75, -3.0, 6.0), (11.0, 5.0, 16.0), 'carbon')
    for s in (1, -1):
        lights = c.part((s * 7.6, -1.0, -20.4), rot=(0, -26 * s, 0), own=True)
        c.box(lights, (-1.5, -1.0, -0.25), (1.5, 1.0, 0.75), 'lamp')
        c.shine(lights, ('lamp',))
        # the engine: a turbine in front, a nozzle behind, a flame
        e = c.part((s * 15.0, -1.0, 6.0), own=True)
        for a, b in (((-3.5, -2.5, -5.0), (3.5, 2.5, 9.0)), ((-2.5, -3.5, -5.0), (2.5, 3.5, 9.0)), ((-3.0, -3.0, -5.5), (3.0, 3.0, 9.5))):
            c.box(e, a, b, 'engine')
        c.box(e, (-2.5, -2.5, -6.0), (2.5, 2.5, -4.5), 'fan')
        c.box(e, (-2.5, -2.5, 9.0), (2.5, 2.5, 11.5), 'nozzle')
        c.box(e, (-2.0, -2.0, 11.25), (2.0, 2.0, 11.75), 'core')
        c.shine(e, ('core',))
        c.box(e, (-0.5, -8.0, 3.0), (0.5, -3.0, 9.5), 'fin')
        c.box(e, (-0.5, -9.5, 6.5), (0.5, -7.5, 11.0), 'fin')
        c.box(e, (-s * 6.0, -0.75, -1.0), (0, 0.75, 5.0), 'carbon')
        for k, (ln, w, ph) in enumerate(((11.0, 4.0, 0.0), (7.0, 2.5, 1.4))):
            f = c.part((s * 15.0, -1.0, 17.75), 'flicker', -1, own=True, glow=True, phase=ph + s)
            q = f'jet{k}'
            c.parts[f]['boxes'] = [{'origin': [-w / 2, 0, 0], 'size': [w, 0, ln], 'tex': q, 'inflate': 0.0, 'mirror': False, '_bake': False}, {'origin': [0, -w / 2, 0], 'size': [0, w, ln], 'tex': q + 'side', 'inflate': 0.0, 'mirror': False, '_bake': False}]
    # a spoiler over the stern
    c.box(hull, (-10.0, -5.0, 14.5), (10.0, 4.5, 18.5), 'shell')
    c.both(hull, (6.5, -13.0, 15.0), (7.75, -4.5, 19.0), 'carbon')
    wing = c.part((0, -13.0, 17.5), rot=(-10, 0, 0), own=True)
    c.box(wing, (-13.0, -1.0, -3.0), (13.0, 0.5, 3.5), 'wing')
    c.both(wing, (12.5, -3.5, -3.5), (13.75, 2.0, 4.0), 'fin')
    tail = c.part((0, -1.0, 18.5), own=True)
    c.both(tail, (3.0, -1.0, -0.25), (8.5, 0.5, 0.5), 'brake')
    c.shine(tail, ('brake',))
    return c


def paint_rocket():
    def body(c):
        q = c.q
        q.fill(q.all, PEARL, 0.58 + c.lit * 1.4, 0.3)
        band = (np.abs(c.Y + 0.02 * c.Z - 0.2) < 1.1) & (c.face in ('left', 'right', 'front'))
        q.fill(np.broadcast_to(band, q.a.shape), RED, 0.56 + c.lit * 1.3, 0.3)
        q._over(np.broadcast_to((np.abs(np.abs(c.Y + 0.02 * c.Z - 0.2) - 1.32) < 0.13) & (c.face in ('left', 'right', 'front')), q.a.shape), CARBON[1], 0.9)
        # panels and rivets
        joint = (np.abs((c.Z + 90) % 6.0 - 3.0) < 0.10) & (c.face in ('left', 'right', 'top', 'bottom'))
        q._over(np.broadcast_to(joint, q.a.shape), PEARL[0], 0.6)
        if c.face == 'top':
            q.fill(np.broadcast_to((np.abs(np.abs(c.X) - 4.4) < 0.5) & (c.Z < -14), q.a.shape), RED, 0.58 + c.lit, 0.3)
        return c

    def carbon(c):
        q = c.q
        i, j = np.floor(q.x * 4).astype(int), np.floor(q.y * 4).astype(int)
        q.fill(q.all, CARBON, 0.42 + c.lit * 1.3 + np.where((i + j) % 4 < 2, 0.07, -0.05), 0.2)
        q.fill(q.edge_all(), CARBON, 0.72 + c.lit, 0.2)
        return c

    def engine(c):
        q = c.q
        q.fill(q.all, PEARL, 0.54 + c.lit * 1.4, 0.3)
        q.fill(c.z > 6.2, CARBON, 0.46 + c.lit * 1.3, 0.3)
        q.fill(np.abs(c.z - 6.0) < 0.4, RED, 0.62 + c.lit, 0.2)
        q.fill(np.abs(c.z + 3.6) < 0.35, RED, 0.62 + c.lit, 0.2)
        if c.face in ('left', 'right', 'top'):
            u = c.y if c.face != 'top' else c.x
            q._over((np.abs(u) < 0.95) & (c.z > -1.5) & (c.z < 4) & (np.abs((c.z + 20) % 1.0 - 0.5) < 0.24), CARBON[0], 0.85)
        return c

    def fan(c):
        q = c.q
        r, an = np.hypot(c.x, c.y), np.arctan2(c.y, c.x)
        q.fill(q.all, CARBON, 0.40, 0.2)
        if c.face == 'front':
            q.fill(r < 2.3, STEEL, 0.42 + 0.36 * np.sin(an * 9 + r * 1.6 + TAU * c.t), 0.3)
            q.fill(r < 0.8, STEEL, 0.75 - 0.3 * c.y, 0.2)
        return c

    def nozzle(c):
        q = c.q
        q.fill(q.all, STEEL, 0.40 + c.lit + 0.16 * np.sin(c.z * 5), 0.3)
        q.light((c.z > 10.6) & (c.face != 'back'), PLASMA, 0.35 + 0.1 * math.sin(TAU * c.t))
        return c

    def glass(c):
        q = c.q
        q.fill(q.all, ramp('#081626', '#0e2c48', '#1a4c74', '#3a80ac', '#8ac8e8', '#e6f8ff'), 0.40 + 0.05 * c.y + c.lit * 0.6, 0.3)
        q._over(np.abs((c.x + c.y * 0.9) % 7 - 2) < 0.6, np.array([230, 248, 255.0]), 0.6)
        q._over(q.edge_all(), CARBON[1], 0.9)
        return c

    def lights(mat):
        def fn(c):
            lamp(mat, 0.80)(c)
            return c
        return fn

    def sheets(s, t):
        for k in (0, 1):
            w, h, d = s.size(f'jet{k}')
            p = s.pic(w, d, seed=21 + k)
            K.flame_pic(p, PLASMA if k == 0 else ramp('#8adcff', '#e6fbff', '#ffffff'), 3 + k, t, w=0.9)
            # (a flat box lying: its picture runs away from the viewer – the foot of the flame is at the nozzle)
            top = s.pic(w, d)
            top.rgb, top.a, top.g = p.rgb.copy(), p.a.copy(), p.g.copy()
            s.box(f'jet{k}', top=top, bottom=top)
            side = s.pic(d, w)
            side.rgb, side.a, side.g = (np.rot90(a, 1).copy() for a in (p.rgb, p.a, p.g))
            s.box(f'jet{k}side', right=side, left=side.flip())
    return {'shell': body, 'tip': stuff(RED, 0.56), 'stripe': stuff(RED, 0.60), 'glass': glass, 'carbon': carbon, 'engine': engine, 'fan': fan, 'nozzle': nozzle, 'core': lamp(PLASMA, 0.86), 'fin': stuff(RED, 0.54, lambda c: np.where(c.y < -7.2, -0.3, 0)),
            'wing': body, 'lamp': lights(ramp('#a8c8e8', '#dcecff', '#ffffff')), 'brake': lights(ramp('#6a0406', '#c81410', '#ff4a34', '#ffb09a')), '_sheets': sheets}


# ───────────────────────────── Lodowy smok: grown of ice, crystals for a mane and wings ─────────────────────────────
ICE = ramp('#0e2857', '#1a4a90', '#3079c6', '#5aa9e6', '#94d6f8', '#cdf0ff', '#ffffff')
DEEP = ramp('#081434', '#0f2656', '#19417e', '#2a66ac', '#4a96d4', '#86c8f0', '#d2f2ff')
SNOW = ramp('#7f98c8', '#a5bce0', '#c8daf1', '#e4effb', '#f7fbff', '#ffffff')
COLD = ramp('#1a8ad8', '#4ac8ff', '#a0ecff', '#f0fdff')


def icedragon():
    c = Ride('boat')
    c.low = 19
    hull = c.part((0, 0, 0))
    # floes round the hull
    c.both(hull, (9.75, -3.5, -17.0), (12.0, 5.5, 16.0), 'floe')
    c.both(hull, (8.0, -5.0, -16.0), (11.5, -3.0, 15.0), 'snow')
    c.box(hull, (-9.5, -4.0, -19.0), (9.5, 5.5, -15.0), 'floe')
    c.box(hull, (-8.0, -5.5, -18.5), (8.0, -3.0, -14.0), 'snow')
    c.box(hull, (-6.5, -5.0, -22.5), (6.5, 5.0, -18.0), 'floe')
    c.box(hull, (-9.5, -4.5, 14.5), (9.5, 5.5, 18.5), 'floe')
    c.box(hull, (-8.5, -5.5, 13.5), (8.5, -3.5, 18.0), 'snow')

    def shard(at, rot, ln, w, skin='shard'):
        me = c.part(at, '', -1, rot, own=True)
        c.box(me, (-w / 2, -ln * 0.5, -w / 2), (w / 2, 0.5, w / 2), skin)
        c.box(me, (-w / 2 + 0.5, -ln * 0.8, -w / 2 + 0.5), (w / 2 - 0.5, -ln * 0.5, w / 2 - 0.5), skin)
        c.box(me, (-0.5, -ln, -0.5), (0.5, -ln * 0.8, 0.5), skin)
        return me
    # wings laid back along the sides: a fan of long crystals
    for s in (1, -1):
        for i, (z, back_, out, ln, w) in enumerate(((-9.0, -38, 34, 11, 3.0), (-6.0, -50, 40, 15, 3.0), (-3.0, -62, 46, 18, 3.0), (0.5, -74, 50, 19, 3.0), (4.0, -86, 52, 17, 2.5))):
            shard((s * 11.5, -2.5 + 0.7 * i, z), (back_, 0, s * out * 0.62), ln, w, 'shard' if i % 2 == 0 else 'shard2')
    # the neck
    tall = []
    pts = [(0, -2.0, -19.5), (0, -8.0, -22.5), (0, -13.5, -22.6), (0, -18.5, -20.6)]
    for i, (a, b) in enumerate(zip(pts, pts[1:])):
        w = (7.0, 6.0, 5.5)[i]
        tall.append(c.beam(0, a, b, w, 'scale', over=0.75))
        for k in (0.2, 0.7):
            y, z = a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k
            tall.append(shard((0, y, z + w / 2 - 0.3), (-58 + 14 * i, 0, 0), 5.5 - 0.5 * i, 2.0))
            for s in (1, -1):
                tall.append(shard((s * (w / 2 - 0.4), y, z + 1.6), (-50, 0, 30 * s), 4.5, 1.5, 'shard2'))
    head = c.part((0, -20.0, -21.5), rot=(8, 0, 0), own=True)
    c.soft(head, (-4.0, -4.5, -5.0), (4.0, 2.5, 3.0), 'scale', 0.75)
    c.soft(head, (-3.0, -2.5, -11.0), (3.0, 0.75, -4.0), 'scale', 0.5)
    c.both(head, (1.0, -3.75, -10.5), (2.75, -2.0, -8.5), 'scale')
    c.both(head, (1.25, -5.75, -5.5), (4.5, -3.5, -1.0), 'floe')
    for z in (-10.25, -8.25, -6.25):
        c.both(head, (2.0, 0.25, z), (2.75, 2.25, z + 0.75), 'tooth')
    jaw = c.part((0, -17.6, -23.6), rot=(20, 0, 0), own=True)
    c.box(jaw, (-2.75, -0.5, -7.0), (2.75, 1.5, 2.0), 'scale')
    for z in (-6.5, -4.5):
        c.both(jaw, (1.75, -1.75, z), (2.5, 0.0, z + 0.75), 'tooth')
    P.eyes(c, head, 4.05, -2.0, -3.6, 2.5, 2.0, yaw=64)
    tall += [head, jaw]
    for s in (1, -1):
        tall.append(shard((s * 2.6, -24.0, -19.0), (-52, 0, 12 * s), 9.0, 2.5))
        tall.append(shard((s * 3.8, -21.5, -18.6), (-74, 0, 40 * s), 7.0, 2.0, 'shard2'))
        tall.append(shard((s * 3.2, -17.6, -19.4), (-98, 0, 42 * s), 5.0, 1.5))
    breath = c.part((0, -18.4, -33.5), 'float', -1, own=True, glow=True, rate=0.4)
    c.box(breath, (-1.0, -1.0, -1.0), (1.0, 1.0, 1.0), 'breath')
    breath2 = c.part((0.8, -19.6, -36.0), 'float', -1, own=True, glow=True, rate=0.7, phase=1.7)
    c.box(breath2, (-0.5, -0.5, -0.5), (0.5, 0.5, 0.5), 'breath')
    tall += [breath, breath2]
    c.tall(*tall, *[i for i, p in enumerate(c.parts) if p.get('parent') == head])
    # the tail: up over the stern, a flower of crystals at its end
    path = [(0, 0, 17.0), (0, -4.0, 22.5), (0, -9.5, 26.0), (0, -16.0, 26.5), (0, -21.5, 23.8)]
    for i, (a, b) in enumerate(zip(path, path[1:])):
        w = (6.5, 5.5, 4.5, 3.5)[i]
        c.beam(0, a, b, w, 'scale', over=0.75)
        shard((0, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2 + w / 2 - 0.4), ((-60, -72, -88, -120)[i], 0, 0), 5.0, 2.0)
    for a_, b_, ln, w in ((20, 0, 9.0, 2.5), (-14, 32, 7.0, 2.0), (-14, -32, 7.0, 2.0), (52, 26, 6.5, 1.5), (52, -26, 6.5, 1.5)):
        shard((0, -21.0, 24.0), (a_, 0, b_), ln, w, 'shard' if b_ == 0 else 'shard2')
    for x, z, ln in ((-7.0, -17.0, 5.0), (7.0, -17.0, 5.0), (-5.5, 17.0, 7.0), (6.0, 16.5, 6.0)):
        shard((x, -4.0, z), (0, 20, 14 * (1 if x > 0 else -1)), ln, 2.0, 'shard2')
    return c


def paint_icedragon():
    def scale(c):
        rows = scales(c.x if c.face in ('front', 'back') else c.z, -c.y, 1.7) * 0.15
        q = c.q
        q.fill(q.all, K.blend(DEEP, ICE, 0.55), 0.54 + c.lit * 1.2 + rows, 0.3)
        q.fill((c.face == 'front') & (np.abs(c.x) < 1.8) & (c.z < 0), ICE, 0.66 + c.lit - 0.2 * (np.abs((c.y + 20) % 1.75 - 0.9) < 0.2), 0.3)
        cap = (c.face == 'top') & (noise(c.X / 1.2, c.Z / 1.2, 5) > 0.52)
        c.q.fill(np.broadcast_to(cap, c.q.a.shape), SNOW, 0.72, 0.3)
        return c

    def crystal(mat, v):
        def fn(c):
            q = c.q
            # facets: one side bright, one dark; a light that runs up inside
            side_ = {'right': -0.10, 'left': 0.12, 'front': 0.06, 'back': -0.04, 'top': 0.24, 'bottom': -0.2}[c.face]
            streak = 0.10 * np.sin(c.y * 1.3 + (c.x + c.z) * 1.7)
            q.fill(q.all, mat, v + side_ + streak + c.lit * 0.7 - 0.012 * c.y, 0.3)
            q.fill(q.edge_all(), mat, 0.92 if c.face in ('left', 'top', 'front') else 0.34, 0.2)
            if c.face not in ('top', 'bottom') and c.w >= 2:
                run = np.clip(1 - np.abs(((-c.y / 20 - c.t + 0.02 * c.X) % 1) - 0.5) * 5, 0, 1)
                q.light((np.abs(q.x - c.w * 0.5) < 0.16) & (q.y > 0.4), COLD, 0.30 + 0.68 * run, halo=0.35)
            return c
        return fn

    def floe(c):
        q = c.q
        e, own = P.stones(c, 3.2, 4)
        q.fill(q.all, DEEP, 0.52 + c.lit * 1.2 + (own - 0.5) * 0.26, 0.3)
        q.fill(e < 0.16, ICE, 0.80, 0.2)
        q._over(q.edge_all(), ICE[5], 0.45)
        return c

    def snow(c):
        q = c.q
        q.fill(q.all, SNOW, 0.62 + c.lit * 1.1 + (noise((c.X + c.Z) / 0.9, (c.Y + c.Z) / 0.9, 3) - 0.5) * 0.18, 0.3)
        return c
    return {'scale': scale, 'shard': crystal(ICE, 0.54), 'shard2': crystal(DEEP, 0.58), 'floe': floe, 'snow': snow, 'tooth': gloss(SNOW, 0.8), 'breath': lamp(COLD, 0.7),
            'eyeL': eye(COLD, '#061230', side=1, slit=True, brow=0.7, glow=1.0), 'eyeR': eye(COLD, '#061230', side=-1, slit=True, brow=0.7, glow=1.0)}


# ───────────────────────────── all of them ─────────────────────────────
MADE = {
    'boat_drakkar': (drakkar, paint_drakkar, dict(name='Drakkar', name_en='Viking longship')),
    'boat_duck': (duck, paint_duck, dict(name='Gumowa kaczka', name_en='Rubber duck')),
    'boat_flamingo': (flamingo, paint_flamingo, dict(name='Dmuchany flaming', name_en='Inflatable flamingo')),
    'boat_shark': (shark, paint_shark, dict(name='Rekin ludojad', name_en='Man-eating shark')),
    'boat_gondola': (gondola, paint_gondola, dict(name='Gondola', name_en='Gondola')),
    'boat_pirate': (pirate, paint_pirate, dict(name='Statek piracki', name_en='Pirate ship')),
    'boat_rocket': (rocket, paint_rocket, dict(name='Odrzutowa motorówka', name_en='Jet speedboat', frames=6, fps=10)),
    'boat_icedragon': (icedragon, paint_icedragon, dict(name='Lodowy smok', name_en='Ice dragon', frames=6, fps=6)),
}
_clay = {}


def _paint(iid):
    def fn(s, t):
        _clay[iid].paint(s, MADE[iid][1](), t)
    return fn


PAINT = {iid: _paint(iid) for iid in MADE}


def items(season):
    out = {}
    for iid, (make, _, about) in MADE.items():
        _clay[iid] = make()
        out[iid] = _clay[iid].item(**about)
    return out


# ───────────────────────────── a plain boat to look at them on ─────────────────────────────
def plain(col, w, h, d, seed=3, lines=None):
    """The texture of one box of a stand-in: a colour with a little grain."""
    r = np.random.RandomState(seed)
    k = 4
    W, H = round((2 * d + 2 * w) * k), round((d + h) * k)
    a = np.zeros((max(1, H), max(1, W), 4), np.uint8)
    n = r.uniform(0.93, 1.05, (a.shape[0], a.shape[1], 1))
    if lines:
        n *= np.where(np.arange(a.shape[0])[:, None, None] % round(lines * k) == 0, 0.78, 1.0)
    a[..., :3] = np.clip(np.array(col) * n, 0, 255)
    a[..., 3] = 255
    return a


def stand_in(boxes):
    """[(corner, corner, colour, turn (degrees), about)] → faces for season_look.render."""
    import season_look as look
    out = []
    for i, (a, b, col, rot, at, lines) in enumerate(boxes):
        size = [abs(b[k] - a[k]) for k in range(3)]
        tex = plain(col, *size, seed=i, lines=lines)
        m = look.rot(*(math.radians(v) for v in rot))
        for c, e1, e2, uv, n in look.box_quads({'origin': [min(a[k], b[k]) for k in range(3)], 'size': size, 'uv': (0, 0)}, 4, tex.shape[1], tex.shape[0]):
            out.append({'p': np.array(at, float) + m @ c, 'e1': m @ e1, 'e2': m @ e2, 'uv': uv, 'n': m @ n, 'tex': tex, 'glow': False, 'clear': False, 'alpha': 1, 'soft': False})
    return out


def boat_quads(oars=True):
    """The game's boat by its measures, in plain planks of our own."""
    oak, dark = (176, 138, 86), (148, 112, 66)
    o = (0, 0, 0)
    out = [((-8, 3, -14), (8, 6, 14), dark, o, o, 4), ((8, -3, -14), (10, 3, 14), oak, o, o, 2), ((-10, -3, -14), (-8, 3, 14), oak, o, o, 2), ((-8, -3, -16), (8, 3, -14), oak, o, o, 2), ((-9, -3, 14), (9, 3, 16), oak, o, o, 2)]
    if oars:
        for s in (1, -1):
            r = (0, 0, s * 24)
            at = (s * 9, -5, -3)
            out += [((-1 + s * -4, -1, -1), (s * 13, 1, 1), (122, 90, 52), r, at, None), ((s * 8, -3.5, -0.5), (s * 15, 3.5, 0.5), (150, 114, 68), r, at, None)]
    return stand_in(out)


VIEWS = {'': 32, '-back': 148}      # the picture of a tile, and what one sees from behind


def pictures(entry, texs, folder, name, size=512):
    """The launcher's big pictures (assets/rides/<id>.webp and <id>-back.webp): the thing on a plain boat or horse of ours."""
    from PIL import Image

    import season_look as look
    os.makedirs(folder, exist_ok=True)
    base = boat_quads()
    if entry['slot'] == 'horse':
        import gen_big_horses
        base = gen_big_horses.horse_quads()
    quads = base + look.quads_of(entry, texs[0], t=9.0, skip=('blink',))
    for end, yaw in VIEWS.items():
        big = look.render(quads, (1000, 1000), yaw, 13, centre=(0, 4 if entry['slot'] == 'horse' else -12, 0), scale=12, over=2)
        box = big.getchannel('A').point(lambda a: 255 if a > 20 else 0).getbbox()
        im = big.crop(box)
        k = size * 0.96 / max(im.size)
        im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
        out = Image.new('RGBA', (size, size), (0, 0, 0, 0))
        out.paste(im, ((size - im.width) // 2, (size - im.height) // 2))
        out.save(os.path.join(folder, f'{name}{end}.webp'), quality=88, alpha_quality=90, method=6)


def show(out, ids, size=(620, 520), yaws=(28, 152, -62), pitch=16, scale=9.0, centre=(0, -8, 0), base=boat_quads):
    """A sheet: every thing on its stand-in, from a few sides."""
    from PIL import Image

    import gen_cosmetics as g
    import season_look as look
    g.SEASON.load(g)
    sheet = Image.new('RGB', (size[0] * len(yaws), size[1] * len(ids)), (58, 62, 74))
    for j, iid in enumerate(ids):
        e, tex = g.SEASON.made(iid)
        import settle
        texs = [np.array(t) for t in tex]
        for t in texs:
            settle.windows(e, t)
        q = base() + look.quads_of(e, texs[0], t=9.0)
        for i, yaw in enumerate(yaws):
            im = look.render(q, size, yaw, pitch, centre=centre, scale=scale)
            sheet.paste(im, (i * size[0], j * size[1]), im)
    sheet.save(out)


if __name__ == '__main__':
    if '--sheet' not in sys.argv:
        sys.argv.append('--sheet')       # (gen_season paints only the first picture of what moves then)
    a_ = [v for v in sys.argv[1:] if not v.startswith('--')]
    show(a_[0], [v if v.startswith('boat_') else 'boat_' + v for v in a_[1:]] or list(MADE))
