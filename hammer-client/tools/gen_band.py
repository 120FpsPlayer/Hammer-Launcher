"""The instruments of the band and what else the emotes of 31 December hold (BandEmotes, EmoteEffects.prop): an electric guitar with its
wall of amplifiers, a drum kit, a trumpet, a keytar, a microphone on its stand, the guitar and the marshmallow of the camp fire, a
tambourine – and the mirror ball, the boombox, the pompoms and the glow sticks of the dances. Drawn only while that emote plays, never worn and
never sold; the mod gets them, the launcher does not. Painted like the things of the seasons (season_kit.py), the light in them moves.

Where a thing is held is said twice, here and in BandEmotes.java – the numbers under „the same as in BandEmotes.java” belong together: a hand is
told where the neck of a guitar is, a stick where the skin of a drum (BandEmotesTest looks after it).

Round things are made of flat panes set in a ring, everything else of boxes turned as they need – a part of its own for every turn, but all of
them hang at the same place (pivot 0), so the game draws them as one.

    python3 tools/gen_band.py [id …]            only these, painted anew and put into the mod's list (nothing else is touched)
    python3 tools/gen_band.py --out DIR [id …]  … into another folder, to look at them first
"""
import json
import math
import os
import sys

import numpy as np

import season_kit as K
from season_kit import ramp, star_pts

GOLD = ramp('#3a1c06', '#6b3a0c', '#a06416', '#cf9128', '#f0bd48', '#ffdf86', '#fff6cf')
BRASS = ramp('#4a2404', '#8a4e0a', '#c88316', '#f0b52e', '#ffd75e', '#ffee9e', '#fffbe0')
STEEL = ramp('#12161e', '#262d3a', '#434d60', '#66738a', '#8f9db3', '#bccad9', '#e6eef6', '#ffffff')
CHROME = ramp('#1c222c', '#3c4656', '#6a788c', '#9cabbd', '#c8d4e0', '#eaf1f7', '#ffffff')
BLACK = ramp('#050508', '#0c0d12', '#14161d', '#1e212b', '#2b2f3c', '#3d4354', '#5a6278')
VINYL = ramp('#030305', '#08080c', '#101016', '#1a1a22', '#2a2a36', '#444456', '#7a7a92')
CRIMSON = ramp('#2a0408', '#520a10', '#86141c', '#bb2428', '#e24a3c', '#ff8a6c', '#ffc9ae')
ENAMEL = ramp('#1c0206', '#420610', '#780c14', '#b01a16', '#de3c16', '#f8762a', '#ffb45e', '#ffe6b0')
LEATHER = ramp('#1c0e07', '#35200f', '#54341a', '#784d28', '#9c6a3a', '#c18d56', '#e2b984')
MAPLE = ramp('#5a3414', '#8a5826', '#b57f40', '#d8a860', '#efc988', '#fbe2b2', '#fff4d8')
SPRUCE = ramp('#7a4212', '#a8641e', '#cd8830', '#e6a848', '#f5c56a', '#fddf96', '#fff2c8')
ROSEWOOD = ramp('#160a06', '#2a140b', '#432212', '#5e331c', '#7c4a2a', '#9c6640')
WHITE = ramp('#7a8090', '#9ea4b4', '#c2c8d4', '#dde2ea', '#f0f3f7', '#ffffff')
SKIN = ramp('#8a8478', '#b8b2a4', '#d8d3c6', '#ece8de', '#f8f6f0', '#ffffff')
LAVA = ramp('#5a0c02', '#b02404', '#f0540a', '#ff9420', '#ffd050', '#fff6c0')
CYAN = ramp('#04505e', '#0a94a8', '#20d8ec', '#8af6ff', '#eaffff')
MAGENTA = ramp('#5a0a4c', '#a8128c', '#f02cc4', '#ff86e2', '#ffe2f8')
VIOLET = ramp('#1a0c3c', '#2e1668', '#4a249c', '#6c3ccc', '#9466ee', '#c4a2ff', '#eee0ff')
AMBER = ramp('#7a2a04', '#d06a08', '#ffa61c', '#ffd860', '#fff6cc')
RED = ramp('#4a0408', '#a80c10', '#ff2a1c', '#ff8a5c', '#ffe0c4')
GREEN = ramp('#0a4a18', '#12a030', '#3cf05a', '#a8ffae', '#eeffee')
WARM = ramp('#ffd98a', '#fff0c4', '#ffffff')

box = part = None  # from gen_season, see install()
TAU = math.tau


# ───────────── the same as in BandEmotes.java ─────────────
def unit(v):
    v = np.array(v, float)
    return v / np.sqrt((v * v).sum())


GUITAR, GUITAR_NECK = np.array([-4.4, 11.2, -4.9]), unit((0.86, -0.42, -0.36))
CAMP_GUITAR, CAMP_NECK = np.array([-5.0, 6.4, -4.7]), unit((0.88, -0.27, -0.38))
KEYTAR, KEYTAR_NECK = np.array([-8.2, 10.6, -5.6]), unit((0.93, -0.26, -0.24))
KEYS = 12.5
VALVES, LIPS, BELL = np.array([-1.3, 1.2, -8.6]), np.array([0, -1.6, -4.4]), np.array([0.6, -1.6, -17.6])
AMP = (12.5, 19.4, 10.2, 7.0)  # the amplifiers' cones: how far aside, the lower and the upper one, their front
SNARE, TOM, FLOOR, HAT, CRASH, KICK = (0, 15.2, -12), (3.7, 9.6, -15.2), (-11.2, 14.3, -11), (10.4, 12.4, -12.2), (9.6, 4.6, -14.4), (0, 17.4, -21.6)
STICK, STICK_LIFT = 13.5, 0.275
MIC, MIC_STAND, MONITOR = np.array([0, -0.7, -7.9]), np.array([0, 6.0, -9.7]), np.array([-9.5, 20.6, -12.5])
MARSHMALLOW = np.array([-1, 20.4, -4.2])
DISCO_BALL = np.array([0, -22.0, 0])
BOOMBOX, BOOMBOX_TURN = np.array([12.2, 24.0, 6.0]), 0.3


def aim(d):
    """BandEmotes.aim: how an arm is turned that points along d."""
    x, y, z = unit(d)
    k = 1 / max(1e-4, 1 - z)
    return np.array([[1 - k * x * x, x, -k * x * y], [-k * x * y, y, 1 - k * y * y], [x, z, y]])


# ───────────── building ─────────────
def facing(down, out):
    """The frame of a picture: `down` it, `out` the way it looks → its x, y, z axes as columns (its front looks towards -z)."""
    y = unit(down)
    o = np.array(out, float)
    z = -unit(o - (o @ y) * y)
    return np.stack([np.cross(y, z), y, z], 1)


def angles(m):
    """A turn as the three angles of the game's model parts (degrees, R = Rz · Ry · Rx)."""
    if abs(m[2, 0]) > 0.999999:
        a = (0.0, -math.copysign(math.pi / 2, m[2, 0]), math.atan2(-m[0, 1], m[1, 1]))
    else:
        a = (math.atan2(m[2, 1], m[2, 2]), -math.asin(m[2, 0]), math.atan2(m[1, 0], m[0, 0]))
    return tuple(round(math.degrees(v), 3) + 0.0 for v in a)


def snug(v):
    """A size that ends on a whole pixel of the picture (never smaller)."""
    return math.ceil(v * 4 - 1e-6) / 4


TAPER = {}  # panes that get narrower: how wide they are at the top and at the bottom (texture → model pixels)


class Kit:
    """Collects the boxes of a prop: given anywhere, turned any way, in the frame of what they stand on."""

    def __init__(self):
        self.groups = {}
        self.on('root')

    def on(self, bone, m=np.eye(3), at=(0, 0, 0), **more):
        """What follows hangs on this bone, in a frame of its own; more: anim, rate, pivot (turns round there)."""
        self.bone, self.m, self.at, self.more = bone, np.array(m, float), np.array(at, float), more
        return self

    def box(self, at, origin, size, tex, m=np.eye(3), light=False, glow=False, inflate=0.0):
        """light: what shines in its picture is drawn once more at full brightness; glow: all of it is light."""
        more = dict(self.more)
        hang = np.array(more.pop('pivot', (0, 0, 0)), float)
        turn = self.m @ np.array(m, float)
        p = turn.T @ (self.m @ np.array(at, float) + self.at - hang)
        for g in ((False, True) if light else (glow,)):
            key = (g, self.bone, tuple(sorted(more.items())), tuple(hang), angles(turn))
            b = box([round(v, 4) for v in p + np.array(origin, float)], [round(v, 4) for v in size], tex + ('_g' if g and light else ''), round(inflate + (0.035 if g and light else 0), 4))
            self.groups.setdefault(key, []).append(b)
        return self

    def rod(self, p, q, thick, tex, out=(0, 0, -1), **more):
        """A square bar from p to q."""
        p, q = np.array(p, float), np.array(q, float)
        d = q - p
        ln = math.sqrt(d @ d)
        o = np.array(out, float) if abs(unit(d) @ unit(out)) < 0.95 else np.array([1.0, 0.1, 0.2])
        w, t = thick if isinstance(thick, tuple) else (thick, thick)
        return self.box(p, (-w / 2, 0, -t / 2), (w, snug(ln), t), tex, facing(d, o), **more)

    def pane(self, at, down, out, w, h, tex, middle=False, **more):
        """A flat picture: `at` is the middle of its upper edge (middle: of the whole)."""
        return self.box(at, (-w / 2, -h / 2 if middle else 0, 0), (w, h, 0), tex, facing(down, out), **more)

    def ring(self, p, q, r, n, tex, r1=None, turn=0.0, names=None, **more):
        """A round wall of n panes from p to q (r: at p, r1: at q). names(i): another picture for every pane."""
        p, q = np.array(p, float), np.array(q, float)
        r1 = r if r1 is None else r1
        axis = q - p
        ln = math.sqrt(axis @ axis)
        axis /= ln
        side = np.cross(axis, (0, 0, 1) if abs(axis[2]) < 0.9 else (0, 1, 0))
        side = unit(side)
        other = np.cross(axis, side)
        tan = math.tan(math.pi / n)
        w, h = snug(2 * max(r, r1) * tan), snug(math.hypot(ln, r1 - r))
        for i in range(n):
            a = (i + turn) * TAU / n
            o = side * math.cos(a) + other * math.sin(a)
            down = axis * ln + o * (r1 - r)
            name = tex if names is None else names(i)
            if r != r1:
                TAPER[name] = (2 * r * tan, 2 * r1 * tan)
            self.pane(p + o * r, down, o * ln - axis * (r1 - r), w, h, name, **more)
        return self

    def disc(self, at, out, r, tex, up=(0, -1, 0), **more):
        """A round picture, cut out of a square pane."""
        out = unit(out)
        up = np.array(up, float) if abs(unit(up) @ out) < 0.95 else np.array([0, 0, -1.0])
        d = snug(2 * r)
        return self.pane(at, (up @ out) * out - up, out, d, d, tex, middle=True, **more)

    def slab(self, m, at, pts, thick, tex, edge, light=False, back=0.0):
        """A plate cut along an outline (its picture's own x and y): the picture `tex` in front and behind, walls `edge` round it. back: how far behind `at` its front lies."""
        xs, ys = [p[0] for p in pts], [p[1] for p in pts]
        x0, y0 = math.floor(min(xs) * 4) / 4, math.floor(min(ys) * 4) / 4
        self.box(at, (x0, y0, back), (snug(max(xs) - x0), snug(max(ys) - y0), thick), tex, m, light)
        around = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(pts, pts[1:] + pts[:1]))
        for a, b in zip(pts, pts[1:] + pts[:1]):
            dx, dy = b[0] - a[0], b[1] - a[1]
            ln = math.hypot(dx, dy)
            o = np.array([dy, -dx, 0]) / ln * (1 if around > 0 else -1)
            f = m @ facing((dx, dy, 0), o)
            mid = np.array([a[0], a[1], back + thick / 2]) - o * 0.06
            self.box(np.array(at, float) + m @ mid, (-thick / 2, 0, 0), (thick, max(0.25, round(ln * 4) / 4), 0), edge, f, light)
        return x0, y0

    def parts(self):
        """→ the parts: what is lit by the world first, then what shines, everything of one bone together (the game joins them into one)."""
        out = []
        for (g, bone, more, hang, rot), boxes in sorted(self.groups.items(), key=lambda kv: (kv[0][0], kv[0][1], kv[0][2], kv[0][3])):
            out.append(part(bone, hang, *boxes, rot=list(rot), **dict(more), **({'glow': True} if g else {})))
        return out


# ───────────── painting ─────────────
def wall(mat, v=0.5, tex=0.08, seed=1, fall=0.12, cell=1.2, sx=1.0, sy=1.0, then=None):
    """A pane of a round wall: no edge of its own, a little lighter above."""
    def face(w, h, name):
        p = K.Pic(w, h, seed=seed)
        p.fill(p.all, mat, v + fall * (0.5 - p.y / h) * 2 + tex * 2 * (p.noise(cell, seed, 2, sx=sx, sy=sy) - 0.5), 0.35)
        if then:
            then(p, name)
        return p
    return face


def narrowed(tex, fn):
    """… of a cone: cut along its two slanting edges."""
    top, bottom = TAPER[tex]

    def face(w, h, name):
        p = fn(w, h, name)
        half = (top + (bottom - top) * p.y / h) / 2 + 0.1
        return p.cut(np.abs(p.x - w / 2) > half)
    return face


def round_(fn, grow=0.0):
    """A picture cut to a disc: fn(pic, radius per pixel, angle per pixel)."""
    def face(w, h, name):
        p = K.Pic(w, h, seed=7)
        x, y = p.x - w / 2, p.y - h / 2
        r, a = np.hypot(x, y), np.arctan2(y, x)
        fn(p, r, a)
        return p.cut(r > w / 2 + grow)
    return face


def both(s, tex, pic):
    """The same picture on both sides of a pane."""
    s.box(tex, front=pic, back=pic)


def sides(face):
    return face in ('front', 'back', 'left', 'right')


def brushed(mat, v=0.55, seed=3):
    """Metal that was turned on a lathe: light along it."""
    return wall(mat, v, 0.05, seed, 0.1, 0.5, sy=6)


def outline(s, pts, seed=1):
    """An empty picture as big as a slab's plate, and the outline in its own pixels: (picture, points, x and y of its corner)."""
    xs, ys = [p[0] for p in pts], [p[1] for p in pts]
    x0, y0 = math.floor(min(xs) * 4) / 4, math.floor(min(ys) * 4) / 4
    p = s.pic(snug(max(xs) - x0), snug(max(ys) - y0), seed=seed)
    return p, [(x - x0, y - y0) for x, y in pts], x0, y0


def strings(n, mat, v, run=None):
    """Strings along a picture: every second pixel."""
    def go(p, name):
        for i in range(n):
            m = np.abs(p.x - 0.125 - 0.5 * i) < 0.13
            bright = v if run is None else np.clip(v + 0.55 * np.exp(-(((p.y / p.h - run - i * 0.21 + 0.5) % 1 - 0.5) / 0.13) ** 2), 0, 1)
            p.light(m, mat, bright)
    return go


# ───────────── the electric guitar, and the wall of amplifiers behind it ─────────────
# its body, the neck upwards, the bridge at (0, 0): two horns, two long spikes behind
AXE = [(-1.3, -4.4), (-2.7, -5.0), (-4.9, -8.6), (-5.3, -4.8), (-3.8, -1.3), (-4.5, 1.0), (-6.4, 5.6), (-2.6, 3.7), (0.2, 4.6), (2.4, 4.2), (6.6, 7.4), (5.0, 1.8), (3.4, -1.2), (4.2, -3.8), (5.2, -6.9), (2.4, -5.0), (1.3, -4.4)]
HEADSTOCK = [(-1.1, 0), (-1.5, -1.2), (-1.0, -2.4), (-2.0, -5.8), (0.2, -4.2), (1.9, -6.8), (1.4, -2.2), (1.1, 0)]


def guitar():
    k = Kit()
    m = facing(-GUITAR_NECK, (0, -0.22, -1))
    k.on('body', m, GUITAR)
    k.slab(np.eye(3), (0, 0, 0), AXE, 1.5, 'axe', 'axeside', light=True, back=0.5)
    k.box((0, 0, 0), (-1.25, -18.5, 0.45), (2.5, 14.75, 1.1), 'neck').box((0, 0, 0), (-1.1, -18.5, 0.2), (2.2, 15.5, 0.25), 'board', light=True)
    k.slab(np.eye(3), (0, -18.4, 0), HEADSTOCK, 0.8, 'head', 'headside', light=True, back=0.45)
    for x, y in ((-1.9, -1.7), (-2.0, -3.4), (1.7, -1.7), (1.9, -3.6)):
        k.box((0, -18.4, 0), (x - 0.35, y - 0.45, 0.4), (0.7, 0.9, 0.9), 'peg')
    # two pickups, the bridge, the tremolo arm, knobs
    for y in (-3.4, -1.8):
        k.box((0, 0, 0), (-1.6, y - 0.55, 0.12), (3.2, 1.1, 0.5), 'pickup', light=True)
    k.box((0, 0, 0), (-1.6, -0.5, 0.05), (3.2, 1.0, 0.6), 'bridge').box((0, 0, 0), (-1.4, 1.2, 0.2), (2.8, 0.5, 0.4), 'bridge')
    k.rod((1.4, 0.2, -0.05), (3.6, -2.2, -0.7), 0.4, 'arm')
    for x, y in ((3.6, 2.6), (4.4, 4.2), (2.5, 2.0)):
        k.box((x, y, 0), (-0.55, -0.55, -0.05), (1.1, 1.1, 0.6), 'knob', light=True)
    # the strings: a pane over the board, light runs along them
    k.box((0, 0, 0), (-0.9375, -18.4, 0.0), (1.75, 18.5, 0), 'strings', glow=True)
    # the strap: from the horn over the left shoulder, down the back to the tail
    horn, tail = GUITAR + m @ np.array([-4.4, -7.4, 1.6]), GUITAR + m @ np.array([-0.6, 4.4, 1.6])
    k.on('body')
    k.rod(horn, (4.2, -0.3, -2.7), (1.6, 0.3), 'strap', (0, -0.5, -1)).box((4.2, -0.5, 0), (-0.8, 0, -2.9), (1.6, 0.3, 5.8), 'strap')
    k.rod((4.2, -0.4, 2.75), (-4.0, 10.6, 2.75), (1.6, 0.3), 'strap', (0, 0, 1)).rod((-4.1, 10.4, 2.7), tail, (1.6, 0.3), 'strap', (-1, 0.2, 0.3))
    amplifiers(k)
    return {'slot': 'prop', 'density': 4, 'frames': 6, 'fps': 12, 'parts': k.parts()}


def amplifiers(k):
    k.on('root')
    x, low, high, front = AMP
    for side in (-1, 1):
        c = side * x
        for y in (low, high):
            k.box((c, y + 4.6, 0), (-5.5, -9.2, front), (11, 9.2, 6), 'cabinet', light=True)
            for u in (-1, 1):
                for v in (-1, 1):
                    k.box((c + u * 5.1, y + v * 4.2, front), (-0.7, -0.7, -0.35), (1.4, 1.4, 1.4), 'corner')
            k.ring((c, y, front - 0.75), (c, y, front + 0.1), 3.9, 12, 'collar')
            k.disc((c, y, front - 0.3), (0, 0, -1), 3.95, 'cone', light=True)
        top = high - 4.6
        k.box((c, top, 0), (-5.5, -3.8, front + 0.3), (11, 3.8, 5.2), 'amp', light=True)
        for i in range(5):
            k.box((c - 3.7 + i * 1.35, top - 1.05, front + 0.3), (-0.4, -0.4, -0.5), (0.8, 0.8, 0.5), 'dial')
        k.box((c, top - 3.8, front + 2.9), (-2.2, -0.7, -0.4), (4.4, 0.35, 0.8), 'handle')
        for u in (-2.2, 1.8):
            k.box((c + u, top - 3.8, front + 2.9), (0, -0.5, -0.4), (0.4, 0.5, 0.8), 'corner')


def lava(p, m, t, seed=5, n=9, base=0.55):
    """Cooled rock over a glow that breathes in its cracks."""
    p.relief(m, BLACK, 0.36, 0.9, 0.5, tex=0.30 * (p.noise(0.9, seed, 3) - 0.5), line=0.7)
    K.cracks(p, K.Pic.shrink(p, m, 1), n, seed, LAVA, t, 0.30, 0.7, '#1a0402', base=base)


def paint_guitar(s, t):
    p, pts, x0, y0 = outline(s, AXE, 11)
    m = p.poly(pts)
    # fire from behind: hot at the spikes, burnt black at the horns
    d = p.inside(m)
    lava(p, m, t, 12, 15, 0.7)
    rim = m & (d < 0.62)
    p.relief(rim, ENAMEL, 0.5 + 0.28 * np.clip((p.y / p.h - 0.2), 0, 1), 0.3, 0.5, line=0.6, drop=0)
    glow = m & (d > 0.62) & (d < 0.9)
    run = 0.5 + 0.5 * np.sin(TAU * (t * 1.0 - (p.x * 0.6 + p.y) / 9))
    p.light(glow, LAVA, 0.25 + 0.6 * run, halo=0.35)
    # a black plate under pickups and bridge
    q = p.poly([(x - x0, y - y0) for x, y in ((-2.1, -4.3), (2.1, -4.3), (2.6, -0.5), (1.9, 2.2), (-1.9, 2.2), (-2.6, -0.5))])
    p.relief(q, BLACK, 0.42, 0.35, 0.5, line=0.5)
    p.cut(~m)
    b = s.pic(p.w, p.h, seed=13)
    b.relief(m[:, ::-1], ENAMEL, 0.34, 0.8, 0.5, tex=0.14 * (b.noise(1.6, 3, 2) - 0.5), line=0.7)
    s.box('axe', front=p, back=b)
    s.box('axeside', front=K.plate(ENAMEL, 0.25, 0.52, seed=14, line=0.35))
    s.box('neck', all=K.plate(ROSEWOOD, 0.4, 0.62, seed=15, line=0.3, tex=0.14, sy=5))

    def frets(q, f):
        if f != 'front':
            return
        y, step = 0.9, 1.75
        i = 0
        while y < q.h - 0.3:
            q.put(q.rect(0, y, q.w, y + 0.25), '#c9b27a')
            if i in (1, 3, 5, 7, 10):
                q.light(q.poly([(q.w / 2, y + 0.45), (q.w / 2 + 0.5, y + step * 0.5 + 0.2), (q.w / 2, y + step - 0.1), (q.w / 2 - 0.5, y + step * 0.5 + 0.2)]), LAVA, 0.45 + 0.35 * math.cos(TAU * (t - i / 11)))
            y += step
            step = max(0.8, step * 0.93)
            i += 1
    s.box('board', all=K.plate(ROSEWOOD, 0.2, 0.3, seed=16, line=0.3, tex=0.1, sy=4, then=frets))
    p, pts, _, _ = outline(s, HEADSTOCK, 17)
    m = p.poly(pts)
    lava(p, m, t, 18, 6)
    p.relief(m & (p.inside(m) < 0.45), ENAMEL, 0.62, 0.3, 0.5, line=0.6, drop=0)
    p.cut(~m)
    b = s.pic(p.w, p.h, seed=19)
    b.relief(m[:, ::-1], ENAMEL, 0.34, 0.6, 0.5, line=0.7)
    s.box('head', front=p, back=b)
    s.box('headside', front=K.plate(ENAMEL, 0.2, 0.5, seed=20, line=0.35))
    s.box('peg', all=K.plate(CHROME, 0.25, 0.6, seed=21, line=0.4))

    def coils(q, f):
        if f == 'front':
            for i in range(6):
                q.light(q.rect(0.35 + i * 0.45, 0.4, 0.6 + i * 0.45, 0.7), LAVA, 0.6 + 0.35 * math.sin(TAU * (t + i / 6)), halo=0.5)
    s.box('pickup', all=K.plate(CHROME, 0.25, 0.42, seed=22, line=0.5, then=coils))
    s.box('bridge', all=K.plate(CHROME, 0.3, 0.6, seed=23, line=0.5, then=lambda q, f: K.rivets(q, [(0.5 + i * 0.55, q.h / 2) for i in range(5)], CHROME, 0.2) if f == 'front' and q.h > 0.6 else None))
    s.box('arm', all=K.plate(CHROME, 0.2, 0.65, seed=24, line=0.3))

    def dot(q, f):
        if f == 'front':
            q.light(q.rect(0.45, 0.15, 0.7, 0.6), LAVA, 0.7)
    s.box('knob', all=K.plate(GOLD, 0.3, 0.55, seed=25, line=0.45, then=dot))
    q = s.pic(1.75, 18.5, seed=26)
    strings(4, WARM, 0.45, t)(q, 'front')
    s.box('strings', front=q)

    def belt(q, f):
        if q.w >= 1.5 and q.h > 2:
            for y in np.arange(0.6, q.h, 1.5):
                q.relief(q.poly(star_pts(q.w / 2, y, 0.42, 0.2, 4)), GOLD, 0.7, 0.2, line=0.4)
    s.box('strap', all=K.plate(LEATHER, 0.25, 0.34, seed=27, line=0.4, tex=0.12, then=belt))
    paint_amplifiers(s, t)


def paint_amplifiers(s, t):
    hit = 0.5 + 0.5 * math.cos(TAU * t)

    def cloth(q, f):
        """The front of a cabinet: woven cloth in a frame, four small lamps; the others: rough black leather."""
        if f == 'front':
            q.fill(q.rect(0.9, 0.9, q.w - 0.9, q.h - 0.9), BLACK, 0.34 + 0.22 * ((np.floor(q.x * 4) + np.floor(q.y * 4)) % 2) - 0.1 * np.hypot(q.x - q.w / 2, q.y - q.h / 2) / 5)
            K.frame(q, GOLD, 0.8, 0.42, line=0.6)
            for x in (1.5, q.w - 1.5):
                for y in (1.5, q.h - 1.5):
                    q.light(q.ell(x, y, 0.4), LAVA, 0.45 + 0.4 * hit, halo=0.6)
        elif f == 'back':
            K.frame(q, STEEL, 0.5, 0.3, line=0.5)
            for i in range(6):
                q.put(q.rect(2, 2 + i * 0.9, q.w - 2, 2.4 + i * 0.9), '#050508')
    s.box('cabinet', all=K.plate(BLACK, 0.5, 0.40, seed=31, line=0.4, tex=0.24, cell=0.5, then=cloth))
    s.box('corner', all=K.plate(CHROME, 0.35, 0.5, seed=32, line=0.45))
    s.box('collar', front=wall(BLACK, 0.55, seed=33))

    def cone(p, r, a):
        p.fill(r < 9, BLACK, 0.45, 0.2)
        p.fill(r < 3.05, VINYL, 0.62 - 0.5 * (1 - r / 3.05) + 0.12 * np.cos(a - 2.3) + 0.08 * ((np.floor(r * 4) % 2) - 0.5) + 0.12 * hit, 0.3)
        p.light((r > 3.1) & (r < 3.55), LAVA, 0.35 + 0.55 * hit + 0.12 * np.sin(a * 3 + TAU * t), halo=0.5)
        p.fill(r < 1.15, STEEL, 0.55 - 0.35 * r / 1.15 * np.cos(a - 0.9 * math.pi), 0.2)
        p.light(r < 0.45 + 0.2 * hit, LAVA, 0.6 + 0.3 * hit, halo=0.4)
    s.box('cone', front=round_(cone))

    def head(q, f):
        if f == 'front':
            K.frame(q, GOLD, 0.45, 0.5, line=0.5)
            # behind a grille the tubes glow
            q.put(q.rect(0.9, 0.7, q.w - 0.9, 2.05), '#160402')
            for i in range(6):
                x = 1.7 + i * (q.w - 3.4) / 5
                b = 0.5 + 0.3 * math.sin(TAU * (t + i * 0.37))
                q.light(q.rect(x - 0.45, 0.85, x + 0.45, 2.0), RED, 0.35 + 0.4 * b, halo=0.5)
                q.light(q.rect(x - 0.15, 1.0, x + 0.15, 1.8), WARM, 0.6)
            q.relief(q.rect(0.9, 2.2, q.w - 0.9, q.h - 0.55), GOLD, 0.56, 0.25, tex=0.05 * (q.noise(2, 4, 1, sx=6) - 0.5), line=0.4)
            q.light(q.rect(q.w - 1.9, 2.5, q.w - 1.3, 3.0), RED, 0.75, halo=0.4)
        elif f == 'back':
            for i in range(3):
                q.light(q.rect(2, 1.0 + i * 0.75, q.w - 2, 1.25 + i * 0.75), RED, 0.4)
    s.box('amp', all=K.plate(BLACK, 0.5, 0.42, seed=34, line=0.4, tex=0.24, cell=0.5, then=head))
    s.box('dial', all=K.plate(BLACK, 0.25, 0.7, seed=35, line=0.4, then=lambda q, f: q.put(q.rect(0.25, 0, 0.5, 0.5), '#f6f0e0') if f == 'front' else None))
    s.box('handle', all=K.plate(LEATHER, 0.3, 0.4, seed=36, line=0.4))


# ───────────── the drum kit ─────────────
SHELL = ramp('#0a0626', '#170c48', '#2a1478', '#4320aa', '#6438da', '#9068f8', '#c8b0ff')


def leaning(back):
    """The way down from a skin that leans towards the drummer by so many degrees."""
    a = math.radians(back)
    return np.array([0, math.cos(a), -math.sin(a)])


def drum(k, top, down, r, deep, n, name, legs=0):
    """A drum: its skin at `top`, its shell going `down`, two hoops, lugs between them."""
    top, down = np.array(top, float), unit(down)
    k.ring(top + down * 0.3, top + down * (deep - 0.2), r, n, name)
    k.ring(top - down * 0.25, top + down * 0.55, r + 0.28, n, name + 'hoop', light=True)
    k.ring(top + down * (deep - 0.65), top + down * deep, r + 0.2, n, name + 'foot')
    k.disc(top, -down, r + 0.28, name + 'skin', up=(0, -1, -0.4), light=True)
    k.disc(top + down * deep, down, r + 0.2, name + 'under', up=(0, -1, -0.4))
    side = unit(np.cross(down, (0, 0, 1)))
    other = np.cross(down, side)
    for i in range(6):
        a = (i + 0.5) * TAU / 6
        o = side * math.cos(a) + other * math.sin(a)
        k.box(top + o * (r + 0.05) + down * 0.6, (-0.3, 0, -0.25), (0.6, snug(deep - 1.3), 0.5), 'lug', facing(down, o))


def cymbal(k, at, up, r, name):
    """A cymbal: a shallow cone and its bell, bright on both sides."""
    at, up = np.array(at, float), unit(up)
    lights = lambda i: f'{name}{i % 3}'  # noqa: E731
    k.ring(at + up * 0.75, at, 0.95, 12, name, r1=r, names=lights, light=True)
    k.ring(at + up * 1.35, at + up * 0.72, 0.45, 6, 'bell', r1=0.98)
    k.disc(at + up * 1.36, up, 0.5, 'belltop')
    k.rod(at - up * 0.3, at + up * 1.9, 0.4, 'pole')


def drumkit():
    k = Kit()
    # the bass drum lies with its front to the crowd
    x, y, front = KICK
    back, r = -16.4, 6.3
    k.ring((x, y, front + 0.7), (x, y, back - 0.5), r, 16, 'bass')
    k.ring((x, y, front - 0.35), (x, y, front + 0.75), r + 0.32, 16, 'basshoop', names=lambda i: f'basshoop{i % 4}', light=True)
    k.ring((x, y, back - 0.75), (x, y, back), r + 0.3, 16, 'bassback')
    k.disc((x, y, front), (0, 0, -1), r + 0.3, 'bassfront', light=True).disc((x, y, back - 0.1), (0, 0, 1), r + 0.3, 'bassrear')
    for i in range(8):
        a = (i + 0.5) * TAU / 8
        o = np.array([math.cos(a), math.sin(a), 0])
        k.box(np.array([x, y, front + 0.9]) + o * (r + 0.05), (-0.35, 0, -0.25), (0.7, 3.4, 0.55), 'lug', facing((0, 0, 1), o))
    for side in (-1, 1):
        k.rod((side * 4.6, y + 3.6, front + 2), (side * 7.6, 24, front - 0.6), 0.55, 'pole')
        k.box((side * 7.6, 24, front - 0.6), (-0.5, -0.6, -0.5), (1, 0.6, 1), 'rubber')
    # two toms on it, the snare between the knees, the big one on three legs
    for side in (-1, 1):
        drum(k, (side * TOM[0], TOM[1], TOM[2]), leaning(18), 2.75, 2.9, 12, 'tom')
        k.rod((side * 1.1, 10.9, -17.4), (side * 0.6, 12.0, -17.8), 0.6, 'pole')
    k.box((0, 11.4, -17.6), (-0.7, -0.9, -0.7), (1.4, 1.2, 1.4), 'clamp')
    drum(k, SNARE, (0, 1, 0), 3.2, 2.1, 12, 'snare')
    k.rod((0, 17.2, -12), (0, 21, -12), 0.6, 'pole')
    for a in (0.5, 2.6, 4.7):
        o = np.array([math.cos(a), 0, math.sin(a)])
        k.rod(np.array([0, 18.6, -12]), np.array([0, 17.4, -12]) + o * 2.7, 0.35, 'pole').rod(np.array([0, 21, -12]), np.array([0, 24, -12]) + o * 2.6, 0.4, 'pole')
    drum(k, FLOOR, (0, 1, 0), 3.5, 6.0, 12, 'floor')
    for a in (0.4, 2.5, 4.6):
        o = np.array([math.cos(a), 0, math.sin(a)]) * 3.75
        k.rod(np.array(FLOOR) + o + (0, 2.6, 0), np.array([FLOOR[0], 23.6, FLOOR[2]]) + o * 1.06, 0.45, 'pole').box(np.array([FLOOR[0], 24, FLOOR[2]]) + o * 1.06, (-0.4, -0.6, -0.4), (0.8, 0.6, 0.8), 'rubber')
    # the hi-hat: two cymbals face to face; the big ones on their stands, leaning to the drummer
    hat = np.array(HAT, float)
    cymbal(k, hat, (0, -1, 0), 3.0, 'hat')
    k.ring(hat + (0, 1.0, 0), hat + (0, 0.35, 0), 0.95, 12, 'hatlow', r1=3.0, names=lambda i: f'hat{i % 3}', light=True)
    stand(k, hat + (0, -2.4, 0), hat[1])
    for side in (-1, 1):
        at = np.array([side * CRASH[0], CRASH[1], CRASH[2]])
        cymbal(k, at, (-side * 0.16, -1, 0.34), 4.1, 'crash')
        k.rod(at, at + np.array([side * 0.7, 2.2, -1.6]), 0.5, 'pole')
        stand(k, at + np.array([side * 0.7, 1.6, -1.6]), 4)
    # the pedals, turned the way the feet lie; the stool
    for side in (-1, 1):
        k.box((side * 6.9, 24, -9.6), (-1.5, -0.5, -4.6), (3, 0.5, 6), 'pedal', facing((0, 1, 0), (side * 0.5, 0, -0.87)))
    k.ring((0, 18.9, 1.0), (0, 20.3, 1.0), 3.3, 10, 'seat').disc((0, 18.9, 1.0), (0, -1, 0), 3.4, 'seattop').disc((0, 20.3, 1.0), (0, 1, 0), 3.4, 'seatlow')
    k.rod((0, 20.2, 1.0), (0, 22.6, 1.0), 0.9, 'pole')
    for a in (0.5, 2.6, 4.7):
        o = np.array([math.cos(a), 0, math.sin(a)])
        k.rod(np.array([0, 21.6, 1.0]), np.array([0, 23.9, 1.0]) + o * 3.2, 0.5, 'pole')
    # a stick in each fist: from behind the palm to the tip the poses count with
    tip = np.array([0, math.cos(STICK_LIFT), -math.sin(STICK_LIFT)]) * STICK
    for bone, x in (('rightArm', -1.0), ('leftArm', 1.0)):
        k.on(bone)
        hand = np.array([x, 8.7, -0.7])
        way = unit(tip - hand)
        k.rod(hand - way * 2.4, hand + way * 3.4, 0.62, 'stick').rod(hand + way * 3.3, tip, 0.46, 'stickthin').box(tip, (-0.4, -0.9, -0.4), (0.8, 1.0, 0.8), 'sticktip', facing(way, (0, 0, -1)), light=True)
    return {'slot': 'prop', 'density': 4, 'frames': 6, 'fps': 12, 'parts': k.parts()}


def stand(k, top, y):
    """A pole on three feet under `top`."""
    top = np.array(top, float)
    k.rod(top, (top[0], 22.6, top[2]), 0.55, 'pole').box((top[0], max(y + 3, 15), top[2]), (-0.55, 0, -0.55), (1.1, 1.0, 1.1), 'clamp')
    for a in (0.3, 2.4, 4.5):
        o = np.array([math.cos(a), 0, math.sin(a)])
        k.rod((top[0], 20.2, top[2]), np.array([top[0], 24, top[2]]) + o * 2.4, 0.4, 'pole')


def sparkle(seed, t, v=0.5):
    """The shell of a drum: deep colour under lacquer, full of glitter, a light band across it."""
    def then(q, f):
        band = np.exp(-((q.y / q.h - 0.3) / 0.16) ** 2)
        q.shade(band * 0.5, 1.22)
        g = q.grain(seed)
        q.fill(g > 0.93, SHELL, 0.93, 0)
        twinkle = (g > 0.975) & (((g * 997 + t) % 1) < 0.34)
        q.put(twinkle, '#ffffff')
    return wall(SHELL, v, 0.12, seed, 0.16, 0.8, then=then)


def paint_drumkit(s, t):
    for i, name in enumerate(('bass', 'tom', 'snare', 'floor')):
        s.box(name, front=sparkle(41 + i, t, 0.42 if name == 'bass' else 0.5))
    gold = lambda seed, v=0.6: brushed(GOLD, v, seed)  # noqa: E731
    # lamps chase each other round the front of the bass drum
    for i in range(4):
        def lamp(q, f, i=i):
            on = max(0.0, math.cos(TAU * (t - i / 4)))
            q.light(q.ell(q.w / 2, q.h / 2, 0.36), AMBER, 0.25 + 0.7 * on, halo=0.3 + 0.5 * on)
        s.box(f'basshoop{i}', front=wall(GOLD, 0.6, 0.05, 45, 0.16, then=lamp))
    s.box('bassback', front=gold(46))
    for name in ('tom', 'snare', 'floor'):
        s.box(name + 'hoop', front=wall(GOLD, 0.66, 0.05, 47, 0.14, then=lambda q, f: q.light(q.rect(0, q.h * 0.42, q.w, q.h * 0.42 + 0.25), CYAN, 0.6)))
        s.box(name + 'foot', front=gold(48, 0.5))
        s.box(name + 'under', front=round_(lambda p, r, a: p.fill(r < 9, STEEL, 0.62 - 0.02 * r, 0.3)))

        def skin(p, r, a, big=name):
            edge = p.w / 2
            p.fill(r < 9, SKIN, 0.80 - 0.05 * r + 0.10 * np.cos(a - 2.4) * r / edge, 0.35)
            p.fill(r < edge * 0.42, SKIN, 0.55 + 0.1 * (p.noise(0.7, 4, 2) - 0.5), 0.4)   # where the sticks have worn it
            p.light((r > edge - 0.62) & (r < edge - 0.36), CYAN, 0.62)
            p.fill(r > edge - 0.36, GOLD, 0.72 + 0.2 * np.cos(a + 2.2), 0.2)
        s.box(name + 'skin', front=round_(skin))
    edge = s.size('bassfront')[0] / 2

    def front(p, r, a):
        p.fill(r < 9, BLACK, 0.44 - 0.03 * r + 0.10 * np.cos(a + 2.2), 0.4)
        # rays behind the hammer, a ring of light that runs round
        rays = (np.cos(a * 8 + 0.4) > 0.35) & (r > 1.6) & (r < 4.7)
        p.fill(rays, SHELL, 0.62 - 0.08 * r, 0.4)
        run = 0.5 + 0.5 * np.cos(a * 2 - TAU * t)
        p.light((r > edge - 1.45) & (r < edge - 0.95), CYAN, 0.35 + 0.6 * run, halo=0.6)
        p.light((r > edge - 1.8) & (r < edge - 1.55), MAGENTA, 0.35 + 0.5 * (1 - run))
        p.fill(r > edge - 0.6, GOLD, 0.68 + 0.2 * np.cos(a + 2.2), 0.2)
        hammer(p, p.w / 2, p.h / 2, 3.5, t)
    s.box('bassfront', front=round_(front))
    s.box('bassrear', front=round_(lambda p, r, a: p.fill(r < 9, SKIN, 0.62 - 0.03 * r + 0.08 * np.cos(a - 2.4), 0.35)))
    s.box('lug', all=K.plate(CHROME, 0.25, 0.6, seed=49, line=0.45))
    s.box('pole', all=K.plate(CHROME, 0.2, 0.55, seed=50, line=0.35, sy=5))
    s.box('clamp', all=K.plate(CHROME, 0.3, 0.42, seed=51, line=0.5))
    s.box('rubber', all=K.plate(BLACK, 0.25, 0.5, seed=52, line=0.4))
    s.box('pedal', all=K.plate(CHROME, 0.35, 0.5, seed=53, line=0.5, then=lambda q, f: [q.relief(q.rect(0.5, 0.7 + i * 0.95, q.w - 0.5, 1.15 + i * 0.95), BLACK, 0.5, 0.2, line=0.4) for i in range(int((q.h - 0.7) / 0.95))] if f in ('top', 'bottom') else None))
    for name in ('hat', 'crash'):
        for i in range(3):
            both(s, f'{name}{i}', narrowed(f'{name}{i}', plated(t, i)))
    s.box('bell', front=narrowed('bell', wall(BRASS, 0.72, 0.05, 55)))
    s.box('belltop', front=round_(lambda p, r, a: p.fill(r < 9, BRASS, 0.8, 0.2)))
    s.box('seat', front=wall(CRIMSON, 0.5, 0.08, 56, 0.16, then=lambda q, f: (K.stitches(q, [(0, 0.4), (q.w, 0.4)], '#ffc9ae'), q.relief(q.rect(-1, q.h - 0.5, 99, q.h + 1), GOLD, 0.6, 0.2))))
    s.box('seattop', front=round_(lambda p, r, a: (p.fill(r < 9, CRIMSON, 0.62 - 0.05 * r + 0.10 * np.cos(a * 6) * (r > 0.8), 0.4), p.relief(r < 0.5, GOLD, 0.7, 0.3, line=0.5))))
    s.box('seatlow', front=round_(lambda p, r, a: p.fill(r < 9, BLACK, 0.4, 0.3)))
    s.box('stick', all=K.plate(MAPLE, 0.15, 0.6, seed=57, line=0.2, sy=5))
    s.box('stickthin', all=K.plate(MAPLE, 0.12, 0.66, seed=58, sy=5))
    s.box('sticktip', all=K.glowing(AMBER, v=0.7))


def plated(t, i):
    """A slice of a cymbal: turned brass, and a gleam that wanders round."""
    def go(w, h, f):
        p = K.Pic(w, h, seed=60)
        gleam = max(0.0, math.cos(TAU * (t - i / 3)))
        p.fill(p.all, BRASS, 0.58 + 0.12 * (np.floor(p.y * 4) % 2) + 0.05 * np.sin(p.y * 7) + 0.20 * gleam - 0.1 * (p.y / h), 0.4)
        p.light(p.y > h - 0.3, WARM, 0.3 + 0.6 * gleam, alpha=0.9)
        p.light((np.abs(p.x - w / 2) < 0.22) & (p.y > h * 0.25) & (p.y < h * 0.9), WARM, 0.8, alpha=0.65 * gleam)
        return p
    return go


def hammer(p, cx, cy, size, t, mat=AMBER, deg=-38):
    """Our hammer, burning: the head across the end of its handle."""
    q = size / 3.5
    turn = lambda pts: K.turn([(cx + x * q, cy + y * q) for x, y in pts], deg, cx, cy)  # noqa: E731
    breath = 0.5 + 0.5 * math.sin(TAU * t)
    handle = p.poly(turn([(-0.5, -0.9), (0.5, -0.9), (0.6, 3.6), (-0.6, 3.6)]))
    head = p.poly(turn([(-2.5, -3.3), (2.0, -3.3), (2.7, -2.7), (2.7, -1.4), (2.0, -0.8), (-2.5, -0.8)]))
    p.light(handle, mat, 0.42 + 0.1 * breath, halo=0.5)
    p.light(head, mat, 0.66 + 0.16 * breath, halo=0.6)
    p.light(p.poly(turn([(-2.2, -3.0), (1.9, -3.0), (1.9, -2.5), (-2.2, -2.5)])), mat, 0.97)
    p.light(p.poly(turn([(-2.5, -1.3), (2.3, -1.3), (2.0, -0.8), (-2.5, -0.8)])), mat, 0.4)


# ───────────── the trumpet ─────────────
def trumpet():
    k = Kit()
    # built as it is played – mouthpiece at the lips, bell ahead – and hung on the right arm as that arm lies then
    shoulder = np.array([-5, 2, 0.0])
    m = aim(VALVES - shoulder)
    k.on('rightArm', m.T, m.T @ -shoulder)
    y, low, z0 = LIPS[1], 0.7, LIPS[2]
    right, left = -0.6, BELL[0]
    bend, rear, mouth = -14.9, -7.0, BELL[2]
    # the mouthpiece, the pipe from it to the slide in front, back under it to the valves
    k.ring((0, y, z0 + 0.1), (0, y, z0 - 0.9), 0.85, 8, 'cup', r1=0.5).disc((0, y, z0 + 0.1), (0, 0, 1), 0.85, 'cupin')
    k.rod((0, y, z0 - 0.6), (right, y, z0 - 2.6), 0.62, 'pipe', (0, -1, 0)).rod((right, y, z0 - 2.4), (right, y, bend), 0.75, 'pipe', (0, -1, 0))
    k.rod((right, y - 0.38, bend), (right, low + 0.38, bend), 0.75, 'pipe').rod((right, low, bend), (right, low, -9.6), 0.75, 'pipe', (0, -1, 0))
    k.box((right, (y + low) / 2, bend + 0.9), (-0.25, -0.9, -0.25), (0.5, 1.8, 0.5), 'brace')
    # from the valves back, round, and forward to the bell
    k.rod((left, low, -9.6), (left, low, rear), 0.75, 'pipe', (0, -1, 0)).rod((left, low + 0.38, rear), (left, y - 0.38, rear), 0.75, 'pipe', (0, 0, 1)).rod((left, y, rear), (left, y, -12.2), 0.75, 'pipe', (0, -1, 0))
    for z in (-8.4, -12.0):
        k.box((left, y, z), (-0.5, -0.5, -0.25), (1.0, 1.0, 0.5), 'band')
    for z in (z0 - 3.4, -11.4):
        k.box((right, y, z), (-0.5, -0.5, -0.25), (1.0, 1.0, 0.5), 'band')
    # three valves with pearl on their buttons, the middle one pressed
    for i, z in enumerate((-10.2, -11.5, -12.8)):
        k.ring((0, y - 0.9, z), (0, low + 1.3, z), 0.66, 8, 'valve')
        for at, up in ((y - 0.9, -1), (low + 1.3, 1)):
            k.disc((0, at, z), (0, up, 0), 0.8, 'valvecap', up=(0, 0, -1))
        k.ring((0, y - 1.05, z), (0, y - 0.6, z), 0.8, 8, 'valvering').ring((0, low + 0.9, z), (0, low + 1.35, z), 0.8, 8, 'valvering')
        k.rod((0, y - 2.1 + (0.45 if i == 1 else 0), z), (0, y - 0.8, z), 0.35, 'brace').box((0, y - 2.1 + (0.45 if i == 1 else 0), z), (-0.5, -0.4, -0.5), (1, 0.4, 1), 'pearl')
    # the bell opens in five steps to a wide rim
    z, r = -12.0, 0.45
    for i, (z1, r1) in enumerate(((-13.6, 0.75), (-15.0, 1.15), (-16.2, 1.75), (-17.1, 2.6), (mouth, 3.6))):
        k.ring((left, y, z), (left, y, z1), r, 12, f'flare{i}', r1=r1, names=(lambda j, i=i: f'flare{i}_{j % 3}') if i > 2 else None, light=i > 2)
        z, r = z1, r1
    k.ring((left, y, mouth + 0.05), (left, y, mouth - 0.3), 3.62, 12, 'rim', light=True)
    k.disc((left, y, -13.8), (0, 0, -1), 1.0, 'throat')
    # a small banner hangs under it, as on a herald's
    for z, from_ in ((-12.9, 0.5), (-15.4, 1.4)):
        k.rod((left, y + from_, z), (left, y + 2.1, z), 0.25, 'brace')
    k.box((left, y + 1.95, -14.0), (-0.15, 0, -2.1), (0.3, 0.35, 4.2), 'band')
    k.box((left, y + 2.25, -14.0), (0, 0, -1.9), (0, 5.4, 3.8), 'banner', light=True)
    return {'slot': 'prop', 'density': 4, 'frames': 6, 'fps': 10, 'parts': k.parts()}


def paint_trumpet(s, t):
    def glint(q, f):
        """A light that slides along a tube."""
        at = ((t + 0.1) % 1) * 1.5 - 0.25
        q.light(np.abs(q.y / q.h - at) < 0.05, WARM, 0.85, alpha=0.8) if q.h > 3 else None

    def tube(w, h, f):
        q = s.pic(w, h, seed=71)
        q.fill(q.all, BRASS, 0.40 + 0.42 * np.exp(-((q.x / w - 0.34) / 0.2) ** 2) + K.FACE_LIGHT[f] * 0.7 - 0.12 * (q.x / w), 0.2)
        glint(q, f)
        return q
    s.box('pipe', all=tube)
    s.box('band', all=K.plate(CHROME, 0.25, 0.6, seed=72, line=0.4))
    s.box('brace', all=K.plate(CHROME, 0.15, 0.62, seed=73, line=0.25))
    s.box('pearl', all=K.plate(WHITE, 0.3, 0.75, seed=74, line=0.35))
    both(s, 'cup', narrowed('cup', wall(CHROME, 0.62, 0.04, 75, 0.2)))
    s.box('cupin', front=round_(lambda p, r, a: p.fill(r < 9, CHROME, 0.25 + 0.6 * (r > 0.5), 0.2)))
    s.box('valve', front=wall(BRASS, 0.5, 0.04, 76, 0.08, then=lambda q, f: q.shade(q.rect(-1, q.h * 0.48, 99, q.h * 0.48 + 0.25), 0.5)))
    s.box('valvering', front=wall(CHROME, 0.62, 0.04, 77, 0.2))
    s.box('valvecap', front=round_(lambda p, r, a: p.fill(r < 9, CHROME, 0.62 + 0.25 * np.cos(a - 2.3) * (r > 0.4), 0.2)))

    def flare(i, j=0):
        def go(w, h, f):
            q = s.pic(w, h, seed=78 + i)
            inner = f == 'back'
            gleam = max(0.0, math.cos(TAU * (t - j / 3)))
            v = (0.34 + 0.42 * q.y / h if i > 2 else 0.2 + 0.2 * q.y / h) if inner else 0.5 + 0.2 * (q.y / h) + 0.06 * np.sin(q.y * 9)
            q.fill(q.all, BRASS, v + 0.2 * gleam + 0.12 * np.exp(-((q.x / w - 0.36) / 0.16) ** 2), 0.3)
            if i > 2:
                q.light(np.abs(q.x - w / 2) < 0.14 + 0.1 * gleam, WARM, 0.75, alpha=0.75 * gleam)
            if i == 4 and not inner:   # engraved leaves round the bell
                for y in (0.35, 0.8):
                    q.shade(q.ell(w * 0.3, y, 0.3, 0.14, 35) | q.ell(w * 0.7, y, 0.3, 0.14, -35), 0.6)
            return q
        return go
    for i in range(5):
        for j in range(3) if i > 2 else (0,):
            both(s, name := f'flare{i}_{j}' if i > 2 else f'flare{i}', narrowed(name, flare(i, j)))
    both(s, 'rim', wall(BRASS, 0.85, 0.02, 84, 0.1, then=lambda q, f: q.light(q.rect(-1, 0, 99, 0.25), WARM, 0.75)))
    s.box('throat', front=round_(lambda p, r, a: p.fill(r < 9, BRASS, 0.02 + 0.12 * r, 0.2)))

    def banner(w, h, f):
        """Crimson velvet in folds that move, a gold hem, a burning sun – cut out in two tails below."""
        q = s.pic(w, h, seed=85)
        K.cloth(q, q.all, CRIMSON, 0.5, seed=3)
        q.shade(np.clip(np.sin(q.x / w * 9 + TAU * t), 0, 1) * 0.35, 0.72)
        notch = h - 1.5 + 1.5 * np.abs(q.x - w / 2) / (w / 2)
        q.relief((q.x < 0.4) | (q.x > w - 0.4) | (q.y < 0.35) | (q.y > notch - 0.45), GOLD, 0.66, 0.2, line=0.3)
        # a burning sun
        q.light(q.poly(star_pts(w / 2, 2.05, 1.25, 0.55, 8, a0=-math.pi / 2 + 0.2 * math.sin(TAU * t))), AMBER, 0.55, halo=0.5)
        q.light(q.ell(w / 2, 2.05, 0.62), WARM, 0.5)
        return q.cut(q.y > notch)
    b = banner(3.8, 5.4, 'left')
    s.box('banner', left=b, right=b.flip())


# ───────────── the keytar ─────────────
WHITE_KEYS = 11
# its case and its neck, the neck upwards (the picture's x is down on the player)
CASE = [(-3.6, 1.0), (-4.4, -1.5), (-3.4, -KEYS - 1.0), (-1.6, -KEYS - 2.2), (1.2, -KEYS - 1.8), (3.4, -KEYS - 0.2), (3.4, 0.3), (2.2, 1.2)]
GRIP = [(-1.6, 0.8), (-1.3, -3.6), (-2.6, -6.6), (-0.4, -5.6), (1.2, -7.6), (1.0, -3.6), (1.2, 0.4)]


def keytar():
    k = Kit()
    m = facing(-KEYTAR_NECK, (0, -0.42, -1))
    k.on('body', m, KEYTAR)
    long_ = KEYS + 0.6
    k.slab(np.eye(3), (0, 0, 0), CASE, 1.3, 'case', 'caseside', light=True, back=0.6)
    k.slab(np.eye(3), (-0.2, -long_ - 1.0, 0), GRIP, 1.0, 'grip', 'gripside', light=True, back=0.75)
    # the keys: a white one after another, black ones between them
    step = KEYS / WHITE_KEYS
    for i in range(WHITE_KEYS):
        k.box((0, -i * step, 0), (-0.3, -step + 0.06, 0.1), (3.5, step - 0.12, 0.6), f'white{i % 6}', light=True)
        if i % 7 not in (2, 6) and i < WHITE_KEYS - 1:
            k.box((0, -(i + 1) * step, 0), (-0.35, -0.3, -0.25), (2.1, 0.6, 0.6), f'black{(i * 2 + 1) % 6}', light=True)
    # above them: pads, a small screen, knobs
    for i in range(4):
        k.box((-2.1, -1.4 - i * 1.25, 0.6), (-0.5, -0.5, -0.3), (1.0, 1.0, 0.4), f'pad{i}', light=True)
    k.box((-2.1, -7.9, 0.6), (-0.75, -1.7, -0.25), (1.5, 3.4, 0.4), 'screen', light=True)
    for i in range(2):
        k.box((-2.1, -10.7 - i * 1.3, 0.6), (-0.45, -0.45, -0.6), (0.9, 0.9, 0.6), 'knob', light=True)
    # the ribbon under the fingers of the left hand, and a bar to pull at
    k.box((-0.1, -long_ - 1.2, 0.72), (-0.45, -3.4, -0.1), (0.9, 3.4, 0.2), 'ribbon', light=True)
    k.rod((0.9, -long_ - 1.2, 0.8), (2.4, -long_ - 3.6, 0.0), 0.45, 'bar')
    top, tail = KEYTAR + m @ np.array([-2.0, -long_, 1.4]), KEYTAR + m @ np.array([-2.4, 0.6, 1.4])
    k.on('body')
    k.rod(top, (4.3, -0.3, -2.7), (1.4, 0.3), 'strap', (0, -0.5, -1)).box((4.3, -0.5, 0), (-0.7, 0, -2.9), (1.4, 0.3, 5.8), 'strap')
    k.rod((4.3, -0.4, 2.75), (-4.0, 9.8, 2.75), (1.4, 0.3), 'strap', (0, 0, 1)).rod((-4.1, 9.6, 2.7), tail, (1.4, 0.3), 'strap', (-1, 0.2, 0.3))
    return {'slot': 'prop', 'density': 4, 'frames': 6, 'fps': 12, 'parts': k.parts()}


def paint_keytar(s, t):
    def neon(q, m, seed):
        """Violet lacquer, and a line of neon a little inside its edge that goes from cyan to magenta."""
        d = q.inside(m)
        q.relief(m, VIOLET, 0.24, 0.5, 0.45, tex=0.1 * (q.noise(1.5, seed, 2) - 0.5), line=0.7)
        q.relief(m & (d < 0.45), CHROME, 0.6, 0.25, 0.5, line=0.5, drop=0)
        line_ = m & (d > 0.45) & (d < 0.78)
        u = q.y / q.h
        run = 0.5 + 0.5 * np.sin(TAU * (t + u * 1.5))
        q.light(line_ & (u + 0.12 * np.sin(TAU * t) < 0.52), MAGENTA, 0.35 + 0.5 * run, halo=0.5)
        q.light(line_ & (u + 0.12 * np.sin(TAU * t) >= 0.52), CYAN, 0.35 + 0.5 * run, halo=0.5)
        q.cut(~m)
    for tex, pts, seed in (('case', CASE, 91), ('grip', GRIP, 92)):
        q, shape, _, _ = outline(s, pts, seed)
        m = q.poly(shape)
        neon(q, m, seed)
        b = s.pic(q.w, q.h, seed=seed)
        b.relief(m[:, ::-1], VIOLET, 0.3, 0.6, 0.45, tex=0.1 * (b.noise(1.5, 3, 2) - 0.5), line=0.7)
        b.relief(b.shrink(m[:, ::-1], 1) & (b.inside(m[:, ::-1]) < 0.5), CHROME, 0.5, 0.2, line=0.4, drop=0)
        s.box(tex, front=q, back=b)
        s.box(tex + 'side', front=K.plate(CHROME, 0.2, 0.55, seed=93, line=0.3, then=lambda q, f: q.light(np.abs(q.x - q.w / 2) < 0.15, CYAN, 0.6)))
    on = int(t * 6 + 1e-6)
    for i in range(6):
        hit = i == on or i == (on + 3) % 6
        after = i == (on - 1) % 6 or i == (on + 2) % 6
        hue = CYAN if (i + (i == on)) % 2 else MAGENTA

        def white(w, h, f, i=i, hit=hit, after=after, hue=hue):
            q = K.plate(WHITE, 0.25, 0.72, seed=94, line=0.45)(w, h, f)
            if hit:
                q.light(q.rect(0.25, 0.25, w - 0.25, h - 0.25) if f == 'front' else q.all, hue, 0.75, halo=0.5)
            elif after:
                q.light(q.rect(w * 0.45, 0.25, w - 0.25, h - 0.25) if f == 'front' else q.rect(0, 0, 0, 0), hue, 0.5, alpha=0.6)
            return q
        s.box(f'white{i}', all=white)
        if f'black{i}' in {k.split('~')[0] for k in s.areas}:
            s.box(f'black{i}', all=K.plate(BLACK, 0.25, 0.5, seed=95, line=0.4, then=(lambda q, f, hue=hue: q.light(q.rect(0.25, 0.12, q.w - 0.25, q.h - 0.12), hue, 0.62)) if hit else None))
    for i, hue in enumerate((CYAN, MAGENTA, AMBER, GREEN)):
        b = 0.5 + 0.5 * math.cos(TAU * (t - i / 4))
        s.box(f'pad{i}', all=K.plate(BLACK, 0.25, 0.5, seed=96, line=0.5, then=lambda q, f, hue=hue, b=b: q.light(q.rect(0.22, 0.22, q.w - 0.22, q.h - 0.22), hue, 0.2 + 0.7 * b, halo=0.4) if f == 'front' else None))

    def screen(q, f):
        if f != 'front':
            return
        q.put(q.rect(0.2, 0.2, q.w - 0.2, q.h - 0.2), '#04101a')
        for i in range(6):
            n = 0.25 + 0.7 * (0.5 + 0.5 * math.sin(TAU * t + i * 2.1)) * (0.6 + 0.4 * math.sin(2 * TAU * t + i))
            q.light(q.rect(0.25, 0.3 + i * 0.48, 0.25 + n, 0.55 + i * 0.48), CYAN if i % 2 else MAGENTA, 0.65)
    s.box('screen', all=K.plate(CHROME, 0.2, 0.5, seed=97, line=0.4, then=screen))
    s.box('knob', all=K.plate(CHROME, 0.25, 0.6, seed=98, line=0.45, then=lambda q, f: q.light(q.rect(0.35, 0.1, 0.55, 0.5), CYAN, 0.8) if f == 'front' else None))

    def ribbon(q, f):
        if f == 'front':
            at = 0.5 + 0.4 * math.sin(TAU * t)
            q.light(q.rect(0.22, 0.25, q.w - 0.22, q.h - 0.25), MAGENTA, 0.15 + 0.8 * np.exp(-((q.y / q.h - at) / 0.16) ** 2))
    s.box('ribbon', all=K.plate(BLACK, 0.2, 0.4, seed=99, line=0.4, then=ribbon))
    s.box('bar', all=K.plate(CHROME, 0.2, 0.62, seed=100, line=0.3))

    def belt(q, f):
        if q.w >= 1.25 and q.h > 2:
            for y in np.arange(0.4, q.h, 1.0):
                q.put(q.poly([(0.2, y), (q.w / 2, y + 0.45), (q.w - 0.2, y), (q.w - 0.2, y + 0.3), (q.w / 2, y + 0.75), (0.2, y + 0.3)]), '#f02cc4' if int(y) % 2 else '#20d8ec')
    s.box('strap', all=K.plate(BLACK, 0.25, 0.4, seed=101, line=0.4, then=belt))


# ───────────── the microphone on its stand ─────────────
def micstand():
    k = Kit()
    z = float(MIC_STAND[2]) - 0.2
    k.ring((0, 23.1, z), (0, 24, z), 2.6, 12, 'base', light=True).disc((0, 23.1, z), (0, -1, 0), 2.7, 'basetop', light=True)
    k.ring((0, 22.5, z), (0, 23.2, z), 0.9, 8, 'collar', r1=1.5)
    k.rod((0, 1.6, z), (0, 23, z), 0.75, 'pole')
    k.box((0, 12.4, z), (-0.65, 0, -0.65), (1.3, 1.6, 1.3), 'clutch').box((0, 1.2, z), (-0.55, 0, -0.55), (1.1, 1.2, 1.1), 'clutch')
    # the microphone lies in a clip and leans to the lips
    head = MIC
    foot = np.array([0, 2.6, z - 0.9])
    way = unit(head - foot)
    k.rod(foot, head - way * 0.5, 0.95, 'handle', (0, -1, -0.5), light=True).box(foot + way * 1.7, (-0.7, -0.45, -0.7), (1.4, 0.9, 1.4), 'clutch', facing(way, (0, -1, -0.5)))
    # a round head of steel mesh, a ring of light under it
    k.ring(head - way * 0.95, head - way * 0.55, 1.08, 8, 'lamp', light=True)
    for a, b, r0, r1 in ((-0.6, -0.1, 0.95, 1.25), (-0.1, 0.5, 1.25, 1.25), (0.5, 1.05, 1.25, 0.8)):
        k.ring(head + way * a, head + way * b, r0, 8, f'mesh{r0}_{r1}', r1=r1)
    k.disc(head + way * 1.05, way, 0.88, 'meshtop')
    # scarves tied to it
    for i, (a, ln, tex) in enumerate(((0.5, 8.5, 'scarfa'), (2.2, 6.6, 'scarfb'), (3.9, 9.6, 'scarfa'), (5.2, 7.2, 'scarfb'))):
        o = np.array([math.sin(a), 0, math.cos(a)])
        k.rod(np.array([0, 3.2, z]) + o * 0.45, np.array([0, 3.2 + ln * 0.45, z]) + o * 1.25, (1.3, 0.2), tex, o).rod(np.array([0, 3.2 + ln * 0.44, z]) + o * 1.25, np.array([0, 3.2 + ln, z]) + o * (0.95 + 0.4 * (i % 2)), (1.3, 0.2), tex + 'end', o)
    k.box((0, 2.8, z), (-0.8, 0, -0.8), (1.6, 0.9, 1.6), 'knot')
    # the cable: out of the microphone, down along the pole, over the ground to the monitor
    k.rod(foot, (0.4, 4.4, z - 1.5), 0.35, 'cable').rod((0.4, 4.3, z - 1.5), (0.6, 14, z - 0.6), 0.35, 'cable').rod((0.6, 13.9, z - 0.6), (0.5, 23.7, z - 1.4), 0.35, 'cable')
    path = [(0.5, 23.75, z - 1.4), (1.8, 23.75, z - 3.6), (0.2, 23.75, z - 5.2), (-2.6, 23.75, z - 4.4), (-4.4, 23.75, z - 5.4), (-6.0, 23.75, z - 4.6)]
    for a, b in zip(path, path[1:]):
        k.rod(a, b, 0.35, 'cable', (0, -1, 0))
    monitor(k)
    return {'slot': 'prop', 'density': 4, 'frames': 6, 'fps': 12, 'parts': k.parts()}


def monitor(k):
    """A wedge on the ground that looks up at the singer."""
    turn = facing((0, 1, 0), (-0.42, 0, -0.9))   # (its own z: towards the singer)
    k.on('root', turn, (MONITOR[0], 24, MONITOR[2]))
    # its side, seen from the right: low in front of the singer, high behind
    side = [(-2.6, 0), (2.6, 0), (2.0, -2.0), (-1.4, -6.0), (-2.6, -6.0)]
    across = np.stack([(0, 0, 1.0), (0, 1.0, 0), (-1.0, 0, 0)], 1)
    k.slab(across, (0, 0, 0), side, 8.0, 'wedge', 'wedgeside', back=-4.0)
    slope = np.array([0, 4.0, 3.4])
    out = np.array([0, -3.4, 4.0])
    mid = np.array([0, -4.0, 0.3])
    k.box(mid + unit(out) * 0.1, (-3.7, -2.4, 0), (7.4, 4.8, 0), 'grille', facing(slope, out), light=True)
    k.box((0, -3.2, -2.62), (-3.2, -1.6, 0), (6.4, 3.2, 0), 'monitorback', light=True)
    k.on('root')


def paint_micstand(s, t):
    s.box('base', front=wall(BLACK, 0.5, 0.05, 111, 0.1, then=lambda q, f: q.light(q.rect(-1, 0.3, 99, 0.55), CYAN, 0.55 + 0.25 * math.sin(TAU * t))))

    def foot(p, r, a):
        p.fill(r < 9, BLACK, 0.5 + 0.12 * np.cos(a - 2.3) + 0.05 * (np.floor(r * 4) % 2), 0.3)
        p.light((r > 1.75) & (r < 2.1), CYAN, 0.4 + 0.45 * (0.5 + 0.5 * np.cos(a - TAU * t)), halo=0.5)
    s.box('basetop', front=round_(foot))
    s.box('collar', front=narrowed('collar', wall(CHROME, 0.6, 0.04, 112, 0.2)))

    def pole(q, f):
        at = ((t + 0.15) % 1) * 1.4 - 0.2
        if q.h > 6 and sides(f):
            q.shade(np.exp(-((q.y / q.h - at) / 0.05) ** 2), 1.6)
    s.box('pole', all=K.plate(CHROME, 0.2, 0.6, seed=113, line=0.35, sy=8, then=pole))
    s.box('clutch', all=K.plate(BLACK, 0.3, 0.5, seed=114, line=0.5))
    s.box('handle', all=K.plate(BLACK, 0.25, 0.52, seed=115, line=0.35, then=lambda q, f: q.light(q.rect(q.w / 2 - 0.13, q.h * 0.62, q.w / 2 + 0.13, q.h * 0.62 + 0.5), GREEN, 0.7) if f in ('front', 'left', 'right') else None))
    s.box('lamp', front=wall(CYAN, 0.6, then=lambda q, f: q.light(q.all, CYAN, 0.55 + 0.3 * math.sin(TAU * t))))

    def mesh(q, f):
        q.shade(((np.floor(q.x * 4) + np.floor(q.y * 4)) % 2) * 0.8, 0.55)
    for r0, r1 in ((0.95, 1.25), (1.25, 1.25), (1.25, 0.8)):
        name = f'mesh{r0}_{r1}'
        fn = wall(CHROME, 0.62, 0.04, 116, 0.16, then=mesh)
        s.box(name, front=narrowed(name, fn) if r0 != r1 else fn)
    s.box('meshtop', front=round_(lambda p, r, a: (p.fill(r < 9, CHROME, 0.75 - 0.1 * r, 0.2), mesh(p, 'front'))))
    for tex, mat, col in (('scarfa', CRIMSON, '#ffce4e'), ('scarfb', VIOLET, '#ff86e2')):
        for end in ('', 'end'):
            def cloth_(w, h, f, mat=mat, col=col, end=end):
                q = s.pic(w, h, seed=117)
                K.cloth(q, q.all, mat, 0.55, seed=5)
                q.shade(np.clip(np.sin(q.x * 5 + q.y * 0.7), 0, 1) * 0.4, 0.75)
                for y in np.arange(0.6, h, 1.3):
                    q.put(q.poly(star_pts(w * (0.3 if int(y / 1.3) % 2 else 0.7), y, 0.28, 0.13, 4)), col)
                if end and w > 0.5:
                    q.put(q.y > h - 0.8, col)
                    q.cut((q.y > h - 0.75) & (np.floor(q.x * 4) % 2 == 1))
                return q
            s.box(tex + end, all=cloth_)
    s.box('knot', all=K.plate(CRIMSON, 0.4, 0.55, seed=118, line=0.4, tex=0.14))
    s.box('cable', all=K.plate(BLACK, 0.1, 0.5, seed=119))
    q, pts, _, _ = outline(s, [(-2.6, 0), (2.6, 0), (2.0, -2.0), (-1.4, -6.0), (-2.6, -6.0)], 120)
    m = q.poly(pts)
    q.relief(m, BLACK, 0.4, 0.5, 0.5, tex=0.24 * (q.noise(0.5, 3, 2) - 0.5), line=0.6)
    s.box('wedge', front=q, back=q.flip())
    s.box('wedgeside', front=K.plate(BLACK, 0.4, 0.44, seed=121, line=0.45, tex=0.24, cell=0.5))
    hit = 0.5 + 0.5 * math.cos(TAU * t)

    def grille(q, f):
        q.fill(q.rect(0.6, 0.6, q.w - 0.6, q.h - 0.6), BLACK, 0.3 + 0.22 * ((np.floor(q.x * 4) + np.floor(q.y * 4)) % 2))
        K.frame(q, STEEL, 0.6, 0.4, line=0.5)
        for x, r in ((2.6, 1.75), (5.8, 0.9)):
            d = np.hypot(q.x - x, q.y - q.h / 2)
            q.fill(d < r, VINYL, 0.6 - 0.45 * (1 - d / r), 0.3)
            q.light((d > r - 0.42) & (d < r), CYAN if r > 1 else MAGENTA, 0.35 + 0.5 * hit, halo=0.5)
            q.fill(d < r * 0.3, STEEL, 0.6)
    s.box('grille', front=K.plate(BLACK, 0.3, 0.4, seed=122, line=0.4, then=grille))
    s.box('monitorback', front=K.plate(BLACK, 0.3, 0.34, seed=123, line=0.4, then=lambda q, f: [q.light(q.rect(0.7, 0.7 + i * 0.7, q.w - 0.7, 0.95 + i * 0.7), CYAN, 0.3 + 0.4 * max(0, math.cos(TAU * (t - i / 3)))) for i in range(3)]))


# ───────────── the guitar at the camp fire ─────────────
def bouts(grow=0.0):
    """The outline of an acoustic guitar, the neck upwards, the bridge at (0, 0): a small bout, a waist, a big one."""
    half = [(-7.9, 0.0), (-7.75, 1.3), (-7.2, 2.35), (-6.2, 2.85), (-5.0, 2.7), (-3.9, 2.4), (-3.0, 2.45), (-2.0, 3.0), (-0.8, 3.65), (0.6, 3.9), (1.9, 3.6), (2.9, 2.7), (3.5, 1.4), (3.65, 0.0)]
    pts = [(-(x + (grow if x else 0)), y) for y, x in half] + [((x + (grow if x else 0)), y) for y, x in half[-2:0:-1]]
    return pts


PEGHEAD = [(-1.0, 0), (-1.25, -0.8), (-1.3, -3.4), (-0.6, -3.9), (0, -3.6), (0.6, -3.9), (1.3, -3.4), (1.25, -0.8), (1.0, 0)]


def campguitar():
    k = Kit()
    m = facing(-CAMP_NECK, (0, -0.2, -1))
    k.on('body', m, CAMP_GUITAR)
    k.slab(np.eye(3), (0, 0, 0), bouts(), 2.0, 'wood', 'woodside', back=0.45)
    k.box((0, 0, 0), (-1.0, -17.2, 0.4), (2.0, 10.2, 0.9), 'neck').box((0, 0, 0), (-0.95, -17.2, 0.18), (1.9, 12.0, 0.25), 'board')
    k.slab(np.eye(3), (0, -17.1, 0.1), PEGHEAD, 0.6, 'peghead', 'pegside', back=0.35)
    for side in (-1, 1):
        for i in range(3):
            k.box((side * 1.25, -17.1 - 0.95 - i * 0.95, 0.45), (0 if side > 0 else -0.8, -0.25, 0), (0.8, 0.5, 0.5), 'tuner')
    k.box((0, 0, 0), (-1.75, -0.45, 0.12), (3.5, 0.9, 0.4), 'bridge')
    k.box((0, 0, 0), (-0.6875, -17.1, 0.0), (1.25, 17.0, 0), 'strings')
    # a woven strap, only over the shoulder
    top, tail = CAMP_GUITAR + m @ np.array([-1.0, -9.5, 1.2]), CAMP_GUITAR + m @ np.array([0, 3.6, 1.4])
    k.on('body')
    k.rod(top, (4.2, -0.3, -2.7), (1.5, 0.3), 'strap', (0, -0.5, -1)).box((4.2, -0.5, 0), (-0.75, 0, -2.9), (1.5, 0.3, 5.8), 'strap')
    k.rod((4.2, -0.4, 2.75), (-4.0, 6.6, 2.75), (1.5, 0.3), 'strap', (0, 0, 1)).rod((-4.1, 6.4, 2.7), tail, (1.5, 0.3), 'strap', (-1, 0.2, 0.3))
    return {'slot': 'prop', 'density': 4, 'parts': k.parts()}


def paint_campguitar(s, t):
    p, pts, x0, y0 = outline(s, bouts(), 131)
    m = p.poly(pts)
    d = p.inside(m)
    # spruce with its grain along the neck, darker to the edge, a pale binding
    grain = 0.10 * np.sin(p.x * 9 + 1.4 * p.noise(3, 4, 2, sy=5)) + 0.12 * (p.noise(0.6, 5, 2, sy=9) - 0.5)
    p.relief(m, SPRUCE, 0.66 - 0.34 * np.exp(-d / 0.9), 0.4, 0.3, tex=grain, line=0.7)
    p.fill(m & (d < 0.45), MAPLE, 0.90 - 0.25 * (d < 0.26), 0)
    p.fill(m & (d > 0.45) & (d < 0.75), ROSEWOOD, 0.35, 0)
    hx, hy = -x0, -4.6 - y0
    r = np.hypot(p.x - hx, p.y - hy)
    a = np.arctan2(p.y - hy, p.x - hx)
    p.fill(r < 1.95, ROSEWOOD, 0.45 + 0.4 * (np.cos(a * 12) > 0), 0.2)
    p.fill((r < 1.95) & (r > 1.72), MAPLE, 0.9, 0.2)
    p.fill(r < 1.45, ROSEWOOD, 0.05 + 0.12 * (p.y - hy + 1.4) / 2.8, 0.3)
    guard = p.poly([(hx + 0.9, hy - 1.1), (hx + 2.3, hy - 0.4), (hx + 2.7, hy + 1.7), (hx + 1.4, hy + 2.7), (hx + 0.4, hy + 1.5)]) & (r > 1.95) & m
    p.relief(guard, ROSEWOOD, 0.62, 0.3, 0.4, tex=0.3 * (p.noise(0.8, 6, 2) - 0.5), line=0.5)
    p.cut(~m)
    b = s.pic(p.w, p.h, seed=132)
    b.relief(m[:, ::-1], LEATHER, 0.5, 0.5, 0.4, tex=0.2 * (b.noise(0.8, 7, 2, sy=6) - 0.5), line=0.7)
    b.fill(m[:, ::-1] & (np.abs(b.x - b.w / 2) < 0.2), MAPLE, 0.8)
    s.box('wood', front=p, back=b)

    def side(q, f):
        q.fill(q.x < 0.3, MAPLE, 0.7, 0)
        q.fill(q.x > q.w - 0.3, MAPLE, 0.7, 0)
    s.box('woodside', front=wall(LEATHER, 0.46, 0.12, 133, 0.05, 0.8, sx=5, then=side))
    s.box('neck', all=K.plate(LEATHER, 0.4, 0.5, seed=134, line=0.3, tex=0.14, sy=6))

    def frets(q, f):
        if f == 'front':
            y, step, i = 0.7, 1.45, 0
            while y < q.h - 0.2:
                q.put(q.rect(0, y, q.w, y + 0.25), '#d8c48e')
                if i in (2, 4, 6, 8):
                    q.put(q.ell(q.w / 2, y + step * 0.55 + 0.1, 0.25), '#fbf3da')
                y, step, i = y + step, max(0.7, step * 0.93), i + 1
    s.box('board', all=K.plate(ROSEWOOD, 0.2, 0.4, seed=135, line=0.3, tex=0.12, sy=5, then=frets))
    p, pts, _, _ = outline(s, PEGHEAD, 136)
    m = p.poly(pts)
    p.relief(m, ROSEWOOD, 0.5, 0.35, 0.5, tex=0.12 * (p.noise(0.6, 8, 2, sy=5) - 0.5), line=0.5)
    p.relief(p.poly(star_pts(p.w / 2, 1.9, 0.6, 0.26, 4)), GOLD, 0.8, 0.2, line=0.3)
    p.cut(~m)
    s.box('peghead', front=p, back=p.flip())
    s.box('pegside', front=K.plate(ROSEWOOD, 0.2, 0.5, seed=137, line=0.3))
    s.box('tuner', all=K.plate(GOLD, 0.2, 0.6, seed=138, line=0.4))
    s.box('bridge', all=K.plate(ROSEWOOD, 0.3, 0.55, seed=139, line=0.5, then=lambda q, f: [q.put(q.ell(q.w / 2 - 0.5 + i * 0.5, q.h / 2, 0.16), '#fbf3da') for i in range(3)] if f == 'front' else None))
    q = s.pic(1.25, 17.0, seed=140)
    for i in range(3):
        q.fill(np.abs(q.x - 0.125 - 0.5 * i) < 0.13, CHROME, 0.75 + 0.2 * np.sin(q.y * 1.3 + i), 0.2)
    s.box('strings', front=q)

    def belt(q, f):
        if q.w >= 1.25 and q.h > 2:
            for y in np.arange(0.4, q.h, 1.5):
                q.put(q.poly([(q.w / 2, y), (q.w - 0.25, y + 0.55), (q.w / 2, y + 1.1), (0.25, y + 0.55)]), '#c8402a')
                q.put(q.poly([(q.w / 2, y + 0.3), (q.w / 2 + 0.3, y + 0.55), (q.w / 2, y + 0.8), (q.w / 2 - 0.3, y + 0.55)]), '#f6e0a0')
    s.box('strap', all=K.plate(ramp('#0c2024', '#143a40', '#1e5a60', '#2e7c80', '#52a4a4'), 0.25, 0.5, seed=141, line=0.4, tex=0.12, then=belt))


# ───────────── a marshmallow over the fire ─────────────
def marshmallow():
    k = Kit()
    k.on('rightArm')
    end = MARSHMALLOW
    hand = np.array([-1.0, 8.8, -0.9])
    way = unit(end - hand)
    knee = hand + way * 5.2 + np.array([0.35, 0, -0.25])
    # a branch, not quite straight, a twig on it
    k.rod(hand - way * 2.6, knee, 0.62, 'bark').rod(knee - way * 0.2, end + way * 1.9, 0.45, 'bark').rod(knee - way * 1.2, knee + way * 0.7 + np.array([1.3, 0, -0.4]), 0.35, 'bark')
    k.box(knee + way * 0.7 + np.array([1.3, 0, -0.4]), (-0.5, -0.5, 0), (1.0, 1.25, 0), 'leaf', facing(way + np.array([0.4, 0, 0]), (0.3, 0, -1)))
    f = facing(way, (0, -0.2, -1))
    k.box(end, (-1.35, -1.35, -1.15), (2.7, 2.7, 2.3), 'mallow', f, light=True).box(end, (-1.15, -1.35, -1.35), (2.3, 2.7, 2.7), 'mallow', f, light=True).box(end, (-1.1, -1.6, -1.1), (2.2, 3.2, 2.2), 'mallowcap', f)
    return {'slot': 'prop', 'density': 4, 'frames': 6, 'fps': 8, 'parts': k.parts()}


def paint_marshmallow(s, t):
    s.box('bark', all=K.plate(LEATHER, 0.15, 0.4, seed=151, line=0.3, tex=0.3, cell=0.5, sy=3))
    q = s.pic(1.0, 1.25, seed=152)
    q.relief(q.ell(0.5, 0.65, 0.34, 0.6), ramp('#1c4a14', '#2e7420', '#4ea032', '#86cc52'), 0.6, 0.3, line=0.4)
    both(s, 'leaf', q)
    TOAST = ramp('#4a240c', '#8a4c1c', '#c88240', '#eab878', '#f8e0b8', '#fff6e6', '#ffffff')

    def soft(w, h, f):
        p = s.pic(w, h, seed=153)
        # white above, toasted towards the fire, embers in the darkest places
        n = p.noise(0.8, 6, 2)
        down = p.y / h if f != 'bottom' else np.ones_like(p.y)
        v = 0.98 - 0.62 * np.clip(down - 0.25 + 0.55 * (n - 0.5), 0, 1) + K.FACE_LIGHT[f] * 0.3
        p.fill(p.all, TOAST, v, 0.5)
        hot = (down + 0.5 * (n - 0.5) > 0.86) & (p.noise(0.5, 9, 1) > 0.45)
        p.light(hot, LAVA, 0.35 + 0.45 * np.sin(TAU * (t + p.noise(1.2, 11, 1) * 2)) ** 2, halo=0.5)
        return p
    s.box('mallow', all=soft)
    s.box('mallowcap', all=K.plate(TOAST, 0.5, 0.7, seed=154, tex=0.12))


# ───────────── the tambourine ─────────────
def tambourine():
    k = Kit()
    out = unit((0.72, 0.22, -0.66))
    centre = np.array([-1.0, 12.4, -0.3])
    k.on('rightArm', facing((0, 1, 0), out), centre)
    # a wooden hoop with a skin on one side, seven pairs of little cymbals in it
    r, deep = 3.5, 1.5
    k.ring((0, 0, -deep / 2), (0, 0, deep / 2), r, 14, 'hoop', names=lambda i: 'slot' if i % 2 else 'hoop')
    k.ring((0, 0, deep / 2), (0, 0, -deep / 2), r - 0.4, 14, 'inner')
    k.disc((0, 0, -deep / 2), (0, 0, -1), r, 'skin', light=True).disc((0, 0, -deep / 2 + 0.05), (0, 0, 1), r - 0.2, 'skinback', light=True)
    k.ring((0, 0, deep / 2), (0, 0, deep / 2 - 0.02), r, 14, 'edge', r1=r - 0.4)
    for i in range(7):
        a = (2 * i + 1) * TAU / 14
        o = np.array([math.cos(a), math.sin(a), 0])
        # (the hoop's panes are counted from its own side)
        for z in (-0.32, 0.12):
            k.box(o * (r - 0.05), (-0.85, -0.85, z), (1.7, 1.7, 0.2), 'jingle', light=True)
    # ribbons
    # (held out ahead, „down” is behind the arm: there they hang)
    k.on('rightArm')
    for i, (y, ln, tex) in enumerate(((14.6, 4.6, 'ribbona'), (15.4, 3.6, 'ribbonb'), (13.6, 3.8, 'ribbona'))):
        at = np.array([-1.0 + 0.5 * i, y, 1.2])
        k.rod(at, at + unit((0.12 * (i - 1), 0.32, 1)) * ln, (0.8, 0.1), tex)
    return {'slot': 'prop', 'density': 4, 'frames': 6, 'fps': 12, 'parts': k.parts()}


def paint_tambourine(s, t):
    stripe = lambda q, f: (q.fill((q.y < 0.25) | (q.y > q.h - 0.25), GOLD, 0.72, 0.2), q.put(q.poly([(q.w / 2, 0.4), (q.w / 2 + 0.38, q.h / 2), (q.w / 2, q.h - 0.4), (q.w / 2 - 0.38, q.h / 2)]), '#ffce4e'))  # noqa: E731
    s.box('hoop', front=wall(CRIMSON, 0.55, 0.08, 161, 0.08, then=stripe))
    s.box('slot', front=wall(CRIMSON, 0.5, 0.08, 162, 0.08, then=lambda q, f: (q.fill((q.y < 0.25) | (q.y > q.h - 0.25), GOLD, 0.72, 0.2), q.put(q.rect(0.15, 0.4, q.w - 0.15, q.h - 0.4), '#1a0404'))))
    s.box('inner', front=wall(LEATHER, 0.55, 0.1, 163))
    both(s, 'edge', narrowed('edge', wall(GOLD, 0.7, 0.05, 164)))

    def skin(p, r, a):
        edge = p.w / 2
        p.fill(r < 9, SKIN, 0.86 - 0.04 * r + 0.08 * np.cos(a - 2.4), 0.35)
        sun = p.poly(star_pts(edge, edge, 2.5, 1.35, 12, a0=TAU * t / 12))
        p.light(sun, AMBER, 0.5 + 0.12 * np.cos(a * 3 + TAU * t))
        p.fill(r < 1.25, CRIMSON, 0.66 + 0.12 * np.cos(a - 2.4), 0.3)
        p.light((r < 0.85) & (r > 0.6), AMBER, 0.7)
        p.fill(r > edge - 0.3, GOLD, 0.7 + 0.15 * np.cos(a + 2.2), 0.2)
    s.box('skin', front=round_(skin))
    s.box('skinback', front=round_(skin))

    def jingle(w, h, f):
        q = s.pic(w, h, seed=165)
        if w < 0.5 or h < 0.5:
            q.fill(q.all, BRASS, 0.75)
            return q
        r, a = np.hypot(q.x - w / 2, q.y - h / 2), np.arctan2(q.y - h / 2, q.x - w / 2)
        q.fill(q.all, BRASS, 0.7 + 0.24 * np.cos(2 * (a - TAU * t / 2)) - 0.2 * (r < 0.25), 0.2)
        q.light((r > 0.3) & (np.cos(2 * (a - TAU * t / 2)) > 0.86), WARM, 0.8)
        return q.cut(r > w / 2 + 0.06)
    s.box('jingle', all=jingle)
    for tex, mat in (('ribbona', CRIMSON), ('ribbonb', GOLD)):
        s.box(tex, all=K.plate(mat, 0.15, 0.6, seed=166, tex=0.14, sy=3))


# ───────────── the mirror ball ─────────────
BANDS = 8


def discoball():
    k = Kit()
    r, n = 4.2, 16
    x, y, z = DISCO_BALL
    # it turns by itself, once in five seconds
    k.on('root', at=DISCO_BALL, anim='spin', rate=2.2, pivot=tuple(DISCO_BALL))
    for i in range(BANDS):
        a, b = (i / BANDS) * math.pi, ((i + 1) / BANDS) * math.pi
        # (every pane is a facet: its middle lies on the ball)
        k.ring((0, -r * math.cos(a), 0), (0, -r * math.cos(b), 0), max(0.02, r * math.sin(a)), n, f'tile{i}', r1=max(0.02, r * math.sin(b)), names=lambda j, i=i: f'tile{min(i, BANDS - 1 - i)}{"" if i < BANDS / 2 else "u"}_{(j * 5 + i * 3) % 6}', light=True)
    k.on('root', at=DISCO_BALL)
    k.ring((0, -r - 0.9, 0), (0, -r + 0.25, 0), 0.9, 8, 'cap', r1=1.5).disc((0, -r - 0.9, 0), (0, -1, 0), 1.0, 'captop')
    k.rod((0, -r - 6.5, 0), (0, -r - 0.8, 0), 0.4, 'cable').box((0, -r - 6.5, 0), (-1.5, -1.2, -1.5), (3, 1.2, 3), 'motor', light=True)
    return {'slot': 'prop', 'density': 4, 'frames': 6, 'fps': 10, 'parts': k.parts()}


def paint_discoball(s, t):
    MIRROR = ramp('#1c2234', '#3a4666', '#6478a0', '#96aed0', '#c6daf0', '#eef6ff', '#ffffff')
    hues = (CYAN, MAGENTA, WARM, AMBER, CYAN, MAGENTA)
    for key in {k.split('~')[0] for k in s.areas if k.startswith('tile')}:
        name = key[:-2] if key.endswith('_g') else key
        band, j = name[4:].split('_')
        i, j = int(band.rstrip('u')), int(j)

        def tiles(w, h, f, i=i, j=j):
            q = s.pic(w, h, seed=171)
            cols = 2 if w > 1.2 else 1
            for c in range(cols):
                for row in range(2):
                    own = (j * 7 + c * 3 + row * 5 + i * 4) % 12
                    x0, y0 = c * w / cols, row * h / 2
                    m = q.rect(x0, y0, x0 + w / cols - 0.12, y0 + h / 2 - 0.12)
                    # each little mirror catches the light once in the round
                    flash = max(0.0, math.cos(TAU * (t - own / 12))) ** 3
                    q.fill(m, MIRROR, 0.30 + 0.05 * (own % 5) + 0.25 * (1 - (q.y - y0) / h), 0.2)
                    if flash > 0.25:
                        q.light(m, hues[own % 6], 0.34 + 0.34 * flash, alpha=0.6 + 0.4 * flash)
                        q.light(m & (q.x - x0 < 0.3) & (q.y - y0 < 0.3), WARM, 0.9)
            q.fill(q.a == 0, MIRROR, 0.06, 0)
            return q
        s.box(name, front=narrowed(name, tiles) if name in TAPER else tiles)
    s.box('cap', front=narrowed('cap', wall(CHROME, 0.55, 0.05, 172, 0.2)))
    s.box('captop', front=round_(lambda p, r, a: p.fill(r < 9, CHROME, 0.6, 0.2)))
    s.box('cable', all=K.plate(CHROME, 0.12, 0.5, seed=173, tex=0.2, cell=0.4))
    s.box('motor', all=K.plate(BLACK, 0.35, 0.5, seed=174, line=0.5, then=lambda q, f: q.light(q.rect(0.4, q.h / 2 - 0.13, q.w - 0.4, q.h / 2 + 0.13), MAGENTA, 0.4 + 0.4 * math.sin(TAU * t)) if sides(f) else None))


# ───────────── the boombox (its id is „blaster”: a boombox to carry on the back was there before it) ─────────────
def boombox():
    k = Kit()
    k.on('root', np.array([[math.cos(BOOMBOX_TURN), 0, math.sin(BOOMBOX_TURN)], [0, 1, 0], [-math.sin(BOOMBOX_TURN), 0, math.cos(BOOMBOX_TURN)]]), BOOMBOX)
    w, h, d = 15.0, 8.6, 4.0
    k.box((0, 0, 0), (-w / 2, -h - 0.4, -d / 2), (w, h, d), 'radio', light=True)
    for x in (-5.6, 4.2):
        for z in (-1.4, 0.6):
            k.box((x, 0, z), (0, -0.5, 0), (1.4, 0.5, 0.8), 'foot')
    front = -d / 2
    for x in (-4.35, 4.35):
        k.ring((x, -4.4, front - 0.55), (x, -4.4, front + 0.1), 2.9, 12, 'collar', light=True).disc((x, -4.4, front - 0.25), (0, 0, -1), 2.95, 'cone', light=True)
    # the middle: the dancing lights above, a window for the cassette under them, buttons on top
    k.box((0, -7.8, front), (-1.35, 0, -0.35), (2.7, 2.9, 0.4), 'bars', light=True)
    k.box((0, -4.5, front), (-1.35, 0, -0.35), (2.7, 2.2, 0.4), 'tape', light=True)
    for i in range(6):
        k.box((-3.4 + i * 1.15, -h - 0.4, -0.9), (0, -0.45 + (0.25 if i == 2 else 0), -0.5), (0.95, 0.45 - (0.25 if i == 2 else 0), 1.0), 'button' if i != 4 else 'record')
    for x in (4.6, 6.0):
        k.box((x, -h - 0.4, -0.8), (-0.5, -0.6, -0.5), (1.0, 0.6, 1.0), 'dial')
    # the handle over it, and an aerial
    for x in (-6.6, 6.0):
        k.box((x, -h - 0.4, 1.0), (0, -2.0, -0.35), (0.6, 2.0, 0.7), 'arm')
    k.box((0, -h - 2.4, 1.0), (-6.6, -0.75, -0.55), (13.2, 0.9, 1.1), 'grip')
    k.rod((6.9, -h - 0.4, 1.6), (9.6, -h - 7.6, 2.4), 0.3, 'arm').box((9.6, -h - 7.6, 2.4), (-0.3, -0.5, -0.3), (0.6, 0.6, 0.6), 'ball', light=True)
    return {'slot': 'prop', 'density': 4, 'frames': 6, 'fps': 13, 'parts': k.parts()}


def paint_boombox(s, t):
    hit = 0.5 + 0.5 * math.cos(TAU * t)

    def case(q, f):
        if f == 'front':
            q.relief(q.rect(0.5, 0.5, q.w - 0.5, q.h - 0.5), STEEL, 0.42, 0.4, tex=0.06 * (q.noise(2, 4, 1, sx=8, sy=0.3) - 0.5), line=0.5)
            q.light(q.rect(0.8, q.h - 0.95, q.w - 0.8, q.h - 0.7), MAGENTA, 0.4 + 0.5 * (0.5 + 0.5 * np.sin(TAU * (t - q.x / q.w))), halo=0.4)
            q.light(q.rect(0.8, 0.7, q.w - 0.8, 0.95), CYAN, 0.4 + 0.5 * (0.5 + 0.5 * np.sin(TAU * (t + q.x / q.w))), halo=0.4)
        elif f == 'back':
            K.frame(q, STEEL, 0.5, 0.4, line=0.5)
            for i in range(7):
                q.put(q.rect(3, 1.6 + i * 0.8, q.w - 3, 2.0 + i * 0.8), '#050508')
            q.light(q.rect(1.2, 1.2, 1.7, 1.7) | q.rect(q.w - 1.7, 1.2, q.w - 1.2, 1.7), RED, 0.6)
        elif f in ('left', 'right'):
            q.light(q.rect(q.w / 2 - 0.13, 1, q.w / 2 + 0.13, q.h - 1), CYAN, 0.5)
    s.box('radio', all=K.plate(BLACK, 0.5, 0.46, seed=181, line=0.45, tex=0.08, then=case))
    s.box('foot', all=K.plate(BLACK, 0.2, 0.4, seed=182))
    s.box('collar', front=wall(CHROME, 0.6, 0.05, 183, 0.2))

    def cone(p, r, a):
        p.fill(r < 9, BLACK, 0.5, 0.2)
        n = 24
        seg = np.floor((a / TAU + 0.5) * n)
        on = 0.5 + 0.5 * np.cos(TAU * (t - seg / n * 2))
        p.light((r > 2.2) & (r < 2.65) & (((a / TAU + 0.5) * n) % 1 > 0.12), CYAN, 0.3 + 0.6 * on, halo=0.5)
        p.fill(r < 2.1, VINYL, 0.62 - 0.5 * (1 - r / 2.1) + 0.1 * np.cos(a - 2.3) + 0.12 * hit + 0.08 * (np.floor(r * 4) % 2), 0.3)
        p.fill(r < 0.85, STEEL, 0.6 - 0.3 * r * np.cos(a - 2.8), 0.2)
        p.light(r < 0.3 + 0.2 * hit, MAGENTA, 0.6 + 0.3 * hit, halo=0.5)
    s.box('cone', front=round_(cone))

    def bars(q, f):
        if f != 'front':
            return
        q.put(q.rect(0.2, 0.2, q.w - 0.2, q.h - 0.2), '#06070c')
        for i in range(5):
            full = max(1, round(6 * (0.5 + 0.3 * math.sin(TAU * t + i * 1.9) + 0.2 * math.sin(2 * TAU * t + i * 3.1))))
            for j in range(6):
                m = q.rect(0.25 + i * 0.5, q.h - 0.5 - j * 0.42, 0.5 + i * 0.5, q.h - 0.25 - j * 0.42)
                q.light(m, GREEN if j < 3 else AMBER if j < 5 else RED, 0.6) if j < full else q.put(m, '#16181f')
    s.box('bars', all=K.plate(CHROME, 0.2, 0.5, seed=184, line=0.4, then=bars))

    def tape(q, f):
        if f != 'front':
            return
        q.fill(q.rect(0.25, 0.25, q.w - 0.25, q.h - 0.25), LEATHER, 0.2)
        for x in (0.85, q.w - 0.85):
            r, a = np.hypot(q.x - x, q.y - q.h / 2), np.arctan2(q.y - q.h / 2, q.x - x)
            q.fill(r < 0.55, WHITE, 0.7 + 0.25 * np.sign(np.cos(a * 3 - TAU * t)), 0.1)
            q.put(r < 0.2, '#0a0a10')
        q.light(q.rect(0.25, 0.25, q.w - 0.25, 0.5), AMBER, 0.5)
    s.box('tape', all=K.plate(CHROME, 0.2, 0.5, seed=185, line=0.4, then=tape))
    s.box('button', all=K.plate(CHROME, 0.2, 0.62, seed=186, line=0.4))
    s.box('record', all=K.plate(CRIMSON, 0.2, 0.6, seed=187, line=0.4))
    s.box('dial', all=K.plate(CHROME, 0.25, 0.55, seed=188, line=0.45))
    s.box('arm', all=K.plate(CHROME, 0.2, 0.6, seed=189, line=0.3))
    s.box('grip', all=K.plate(BLACK, 0.3, 0.5, seed=190, line=0.4, tex=0.2, cell=0.4))
    s.box('ball', all=K.glowing(RED, v=0.55 + 0.2 * hit))


# ───────────── pompoms and glow sticks ─────────────
def pompoms():
    k = Kit()
    for bone, x in (('rightArm', -1.0), ('leftArm', 1.0)):
        k.on(bone, at=(x, 11.2, -0.2))
        k.box((0, 0, 0), (-1.1, -1.1, -1.1), (2.2, 2.2, 2.2), 'core')
        # strands to all sides, as evenly as seeds lie in a sunflower
        n = 52
        for i in range(n):
            y = 1 - 2 * (i + 0.5) / n
            a = i * 2.399963
            r = math.sqrt(1 - y * y)
            o = np.array([r * math.cos(a), y, r * math.sin(a)])
            ln = 4.0 + 0.5 * ((i * 7) % 3 - 1)
            # (they hang a little, and stay off the forearm)
            if y < -0.72:
                continue
            k.box(o * 0.5, (-1.0, 0, 0), (2.0, ln, 0), f'strand{i % 4}', facing(o + np.array([0, 0.16, 0]), np.cross(o, (math.sin(i * 1.7), math.cos(i * 1.7), 0.3))), light=True)
    return {'slot': 'prop', 'density': 4, 'frames': 6, 'fps': 9, 'parts': k.parts()}


def paint_pompoms(s, t):
    TINSEL = ramp('#7a2c04', '#b8520a', '#ea8212', '#ffb02a', '#ffd85c', '#fff0b0', '#ffffff')
    s.box('core', all=K.plate(TINSEL, 0.4, 0.3, seed=201, tex=0.3, cell=0.5))
    for i in range(4):
        mat = TINSEL if i % 2 else ramp('#6a0e04', '#a82008', '#e24310', '#ff6c1e', '#ff9c4a', '#ffd09a', '#fff2e0')

        def strand(w, h, f, i=i, mat=mat):
            q = s.pic(w, h, seed=202 + i)
            r = np.random.RandomState(7 + i)
            for c in range(round(w * 4)):   # threads a pixel wide, every one as long as it likes, thinner towards their ends
                x = (c + 0.5) * 0.25
                end = h - r.uniform(0, 0.9) - 0.5 * abs(x - w / 2)
                m = (np.abs(q.x - x - np.round(np.sin(q.y * 1.1 + c) * 0.8) / 4) < 0.13) & (q.y < end) & ((q.y < h * 0.62) | (r.uniform() < 0.72))
                q.fill(m, mat, 0.22 + 0.5 * q.y / h + r.uniform(-0.14, 0.14), 0.4)
                # glitter that runs outwards on some of them
                if r.uniform() < 0.55:
                    at = ((t + r.uniform()) % 1) * h
                    q.light(m & (np.abs(q.y - at) < 0.2), WARM, 0.85)
            return q
        both(s, f'strand{i}', strand)


def glowsticks():
    k = Kit()
    for bone, x, hue in (('rightArm', -1.0, 'm'), ('leftArm', 1.0, 'c')):
        k.on(bone)
        hand = np.array([x, 9.0, -0.4])
        way = unit((0, 0.62, -0.78))
        f = facing(way, (0, -0.78, -0.62))
        k.box(hand, (-0.5, -3.4, -0.5), (1.0, 11.4, 1.0), 'stick' + hue, f, glow=True)
        k.box(hand, (-0.7, -4.0, -0.7), (1.4, 0.9, 1.4), 'cap' + hue, f).box(hand, (-0.7, 7.6, -0.7), (1.4, 0.8, 1.4), 'cap' + hue, f)
        # the light round it
        k.box(hand, (-1.05, 2.0, -1.05), (2.1, 5.6, 2.1), 'halo' + hue, f, glow=True)
        k.box(hand, (-1.75, 1.6, 0), (3.5, 6.4, 0), 'glow' + hue, f, glow=True).box(hand, (0, 1.6, -1.75), (0, 6.4, 3.5), 'glow' + hue + 'side', f, glow=True)
        k.rod(hand - way * 3.6, hand - way * 3.6 + np.array([0.4 * x, 1.6, 0.9]), 0.2, 'cord')
    return {'slot': 'prop', 'density': 4, 'frames': 6, 'fps': 10, 'parts': k.parts()}


def paint_glowsticks(s, t):
    for hue, mat in (('m', MAGENTA), ('c', CYAN)):
        def tube(w, h, f, mat=mat):
            q = s.pic(w, h, seed=211)
            run = 0.5 + 0.5 * np.sin(TAU * (q.y / h * 2 - t))
            q.light(q.all, mat, (0.72 + 0.24 * run - 0.3 * np.abs(q.x / w - 0.5)) if h > 2 else 0.8)
            return q
        s.box('stick' + hue, all=tube)
        s.box('cap' + hue, all=K.plate(BLACK, 0.3, 0.5, seed=212, line=0.45, then=lambda q, f, mat=mat: q.put(q.rect(-1, q.h / 2 - 0.12, 99, q.h / 2 + 0.12), mat[2]) if sides(f) else None))

        def halo(w, h, f, mat=mat):
            q = s.pic(w, h, seed=213)
            if sides(f):
                q.light(q.all, mat, 0.5, alpha=0.20 * np.sin(np.clip(q.y / h, 0, 1) * math.pi))
            return q
        s.box('halo' + hue, all=halo)
        q = s.pic(3.5, 6.4, seed=214)
        near = np.clip(1 - np.abs(q.x - 1.75) / 1.75, 0, 1) ** 1.6 * np.clip(np.sin(q.y / q.h * math.pi), 0, 1) ** 0.8
        q.light(near > 0.02, mat, 0.45 + 0.3 * near, alpha=0.42 * near * (0.85 + 0.15 * math.sin(TAU * t)))
        s.cross('glow' + hue, q)
    s.box('cord', all=K.plate(BLACK, 0.1, 0.55, seed=215))


MADE = {'guitar': (guitar, paint_guitar), 'drumkit': (drumkit, paint_drumkit), 'trumpet': (trumpet, paint_trumpet), 'keytar': (keytar, paint_keytar), 'micstand': (micstand, paint_micstand),
        'campguitar': (campguitar, paint_campguitar), 'marshmallow': (marshmallow, paint_marshmallow), 'tambourine': (tambourine, paint_tambourine),
        'discoball': (discoball, paint_discoball), 'blaster': (boombox, paint_boombox), 'pompoms': (pompoms, paint_pompoms), 'glowsticks': (glowsticks, paint_glowsticks)}


def items(season):
    """→ { id: item } in the shape of gen_season's things; `season` is that module."""
    global box, part
    box, part = season.box, season.part
    return {iid: make() for iid, (make, _) in MADE.items()}


def install(season):
    """The props join those of the seasons (gen_season.PROPS), of no season themselves: painted with them, under their own ids."""
    for iid, item in items(season).items():
        assert iid not in season.PROPS, iid
        item.update(season=0, id=iid)
        season.by_size(item)
        season.PROPS[iid] = item
        season.PAINT[iid] = MADE[iid][1]


def main():
    """Only these props: their textures, and their places at the end of the mod's cosmetics.json – where the whole generator puts them."""
    sys.dont_write_bytecode = True
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    args = sys.argv[1:]
    import gen_cosmetics as g
    home = to = g.MOD
    if '--out' in args:
        at = args.index('--out')
        to = args[at + 1]
        del args[at:at + 2]
    ids = args or list(MADE)
    season = g.SEASON
    season.load(g)
    if not set(MADE) <= set(season.PROPS):
        install(season)
    out, textures = [], os.path.join(to, 'textures', 'cosmetics')
    os.makedirs(textures, exist_ok=True)
    for iid in ids:
        g.painted_like_a_season(iid, season.PROPS[iid], iid, textures, None, out, [])
    # (read, changed and written in one go: others write their things into the same list)
    path = os.path.join(to, 'cosmetics.json')
    with open(path if os.path.exists(path) else os.path.join(home, 'cosmetics.json'), encoding='utf-8') as f:
        data = json.load(f)
    made = {e['id']: e for e in out}
    rest = [i for i in data['items'] if i['slot'] != 'prop' or i['id'] not in MADE]
    old = {i['id']: i for i in data['items'] if i['slot'] == 'prop' and i['id'] in MADE}
    data['items'] = rest + [made.get(i) or old[i] for i in MADE if i in made or i in old]
    with open(path, 'w', encoding='utf-8') as f:
        g.dump_models(data, f)
    for e in out:
        print(e['id'], e['texture'], len(e['parts']), 'parts', sum(len(p['boxes']) for p in e['parts']), 'boxes')


if __name__ == '__main__':
    main()
