"""The pets that came with launcher 3.0.1 – a whelp with three heads, an owl of brass, a golden beetle that carries the sun, a cat in a space suit, a chest
that bites and a little mushroom. Built and painted in clay like the other pets of the Sklep (gen_big_pets – its head comment says how).
    python3 tools/gen_season.py --sheet out.png cerberus clockowl scarab astrocat mimic mushroomling --solo --yaw 0,180,30
"""
import math

import numpy as np

import season_kit as K
import gen_big_pets as P
from gen_big_pets import Clay, WHITE, _rot, angles, back, coat, eye, eyes, gloss, legs, lid, lids, quills, shell, side, along, stones, toes
from season_kit import ramp, smooth

LAVA = ramp('#6a0c04', '#c02a06', '#ff5a0c', '#ff9320', '#ffcd48', '#fff3a8', '#ffffff')
ASH = ramp('#0c0709', '#191012', '#2a1b1d', '#40292a', '#5c3c3a', '#80564f', '#aa7c70')
IRON = ramp('#10131a', '#222834', '#3a4352', '#586476', '#8290a2', '#b4c0cd', '#e2eaf1')
BONE = ramp('#4a3f33', '#7f715d', '#b3a48c', '#dccfb8', '#f6efdf', '#ffffff')
BRASS = ramp('#241206', '#472809', '#754a12', '#a8751f', '#d2a13a', '#f0cd6c', '#fff0bc')
COPPER = ramp('#2a0c06', '#4c170a', '#7c2a10', '#ad451a', '#d66a2a', '#f29a4c', '#ffcf8e')
LAMP = ramp('#6a2c04', '#c0640a', '#ffa824', '#ffdc70', '#fffbe0')
LAPIS = ramp('#050b34', '#0a1a66', '#14349c', '#2a5ad0', '#5a8cf0', '#a8c8ff', '#eaf3ff')
TURQ = ramp('#02343a', '#06606a', '#0f949c', '#35c6c4', '#84ecdf', '#dcfff6')
GOLD = ramp('#3a1c06', '#6b3a0c', '#a06416', '#cf9128', '#f0bd48', '#ffdf86', '#fff6cf')
WOOD = ramp('#1c0e06', '#3a1e0c', '#5c3314', '#824d20', '#aa6c34', '#cf9454', '#edc088')
TONGUE = ramp('#5a0a1a', '#96142c', '#d4304a', '#f86a7a', '#ffa8ac')
CAP = ramp('#4a060c', '#820c14', '#bc1a1e', '#e43a2c', '#fa6a4a', '#ffa684')
STEM = ramp('#8a7458', '#b89e7c', '#dcc6a4', '#f2e2c6', '#fcf4e2', '#fffdf6')
FUR = ramp('#4a2410', '#7a4018', '#ac6224', '#d8873a', '#f4ac5c', '#ffd090', '#ffeac8')


def alight(mat, v=0.62, amp=0.18, pace=1.0, run=0.12):
    """Something that shines by itself and breathes."""
    def fn(c):
        c.q.light(c.q.all, mat, np.clip(v + c.lit * 0.7 + amp * np.sin(math.tau * (pace * c.t - c.y * run)), 0.05, 0.99), dither=0.2)
        return c
    return fn


def turned_head(c, body, joint, rot, build):
    """A head that is turned from the start: everything on it is given from its joint (build(part)); returns its number and its turn."""
    me = c.part(joint, 'head', body, rot=rot, own=True)
    build(me)
    return me, _rot(rot)


def eyes_on(c, head, joint, m, x, y, z, w, h, skin='eye'):
    for sgn, k_ in ((1, 'L'), (-1, 'R')):
        at = np.array(joint, float) + m @ np.array([sgn * x, y, z - 0.1])
        me = c.part(tuple(np.round(at, 3)), '', head, rot=angles(m), fine=2, own=True)
        c.box(me, (-w / 2, -h / 2, 0), (w / 2, h / 2, 0), skin + k_, bake=False)
        c.shine(me, (skin + k_,))
    me = c.part(joint, 'blink', head, rot=angles(m), own=True)
    first = None
    for sgn in (1, -1):
        a = c.box(me, (sgn * x - w / 2 - 0.1, y - h / 2 - 0.1, z - 0.24), (sgn * x + w / 2 + 0.1, y + h / 2 + 0.1, z - 0.24), 'lid', like=first, bake=False)
        first = first or a


def apart(c, twin, tol=0.04):
    """A glowing twin of many boxes that lie through one another: every one is grown by as much as it takes for none of its sides to lie in
    the plane of another box of the pet."""
    planes = []

    def of(p, b, more=0.0):
        o = np.array(p['_at'], float) + np.array(b['origin']) / p['_fine']
        e = o + np.array(b['size']) / p['_fine']
        g = b['inflate'] / p['_fine'] + more
        return [(k, 0, o[k] - g) for k in range(3)] + [(k, 1, e[k] + g) for k in range(3)]
    for i, p in enumerate(c.parts):
        if i != twin and 'rot' not in p:
            for b in p['boxes']:
                planes += of(p, b)
    me = c.parts[twin]
    for b in me['boxes']:
        for n in range(60):
            mine = of(me, b, 0.013 * n)
            if all(abs(v - w) > tol for k, e, v in mine for q, f, w in planes if q == k and f == e):
                break
        b['inflate'], b['_grow'] = round(b['inflate'] + 0.013 * n * me['_fine'], 4), b['_grow'] + 0.013 * n * me['_fine']
        planes += of(me, b)


# ───────────────────────────── Mały cerber ─────────────────────────────
def cerberus():
    c = Clay(1.25)
    body = c.part((0, -4.8, -3.0), 'body')
    c.soft(body, (-3.0, -8.5, -3.5), (3.0, -4.0, 4.5), 'fur', 0.5)
    c.soft(body, (-3.5, -8.0, 0.75), (3.5, -3.5, 5.0), 'fur', 0.5)
    c.soft(body, (-4.0, -9.25, -5.5), (4.0, -3.5, -1.5), 'fur', 1.0)
    c.box(body, (-2.5, -7.0, -6.25), (2.5, -3.25, -4.75), 'fur')
    c.shine(body, ('fur',))
    lit_ = len(c.parts) - 1
    # embers stand up along its back
    for z, h in ((-3.5, 1.5), (-1.5, 1.75), (0.5, 1.5), (2.5, 1.25)):
        c.box(body, (-0.5, -8.5 - h, z), (0.5, -8.0, z + 1.25), 'ridge')
    c.shine(body, ('ridge',))
    # one wide collar for three necks, studs and a lock on it
    c.soft(body, (-4.25, -9.0, -5.9), (4.25, -7.75, -2.25), 'collar', 0.5)
    for x in (-3.25, -1.75, 1.25, 2.75):
        c.box(body, (x, -8.75, -6.5), (x + 0.5, -8.0, -5.75), 'stud')
    c.soft(body, (-0.75, -8.25, -6.75), (0.75, -6.75, -5.75), 'lock', 0.5)

    def face(k_):
        def build(h):
            c.soft(h, (-2.5 * k_, -4.5 * k_, -5.0 * k_), (2.5 * k_, 0.0, -0.25), 'face', 0.5)
            c.box(h, (-2.0 * k_, -5.0 * k_, -4.25 * k_), (2.0 * k_, -4.25 * k_, -1.0), 'face')
            c.soft(h, (-1.25 * k_, -2.25 * k_, -7.25 * k_), (1.25 * k_, -0.6, -3.7 * k_), 'snout', 0.5)
            c.box(h, (-0.9 * k_, -0.85, -6.6 * k_), (0.9 * k_, 0.2, -3.9 * k_), 'jaw')
            c.box(h, (-0.75, -2.8 * k_, -7.6 * k_), (0.75, -1.6 * k_, -6.4 * k_), 'nose')
            for sgn in (1, -1):
                c.box(h, (sgn * 0.5, -0.75, -7.0 * k_), (sgn * 1.0, 0.25, -6.5 * k_), 'fang')
                # ears that stand, their insides red; small horns before them
                c.box(h, (sgn * 1.0 * k_, -6.0 * k_, -2.25), (sgn * 2.5 * k_, -4.25 * k_, -1.25), 'ear')
                c.box(h, (sgn * 1.5 * k_, -7.25 * k_, -2.0), (sgn * 2.25 * k_, -5.75 * k_, -1.5), 'ear')
                c.box(h, (sgn * 0.5 * k_, -5.75 * k_, -4.0 * k_), (sgn * 1.0 * k_, -4.75 * k_, -3.25 * k_), 'horn')
        return build
    for joint, rot, k_ in (((0, -8.6, -4.0), (0, 0, 0), 1.1), ((3.0, -7.9, -3.4), (2, -34, 9), 0.95), ((-3.0, -7.9, -3.4), (2, 34, -9), 0.95)):
        h, m = turned_head(c, body, joint, rot, face(k_))
        eyes_on(c, h, joint, m, 1.35 * k_, -2.9 * k_, -5.0 * k_, 1.5, 1.75)
    # a tail that ends in a flame
    t1 = c.part((0, -7.2, 4.4), 'tail', body, rot=(30, 0, 0))
    c.box(t1, (-0.75, -0.75, -0.6), (0.75, 0.75, 3.0), 'tail')
    j = back((0, -7.2, 4.4), 2.8, 30)
    t2 = c.part(j, 'tail', t1, rot=(66, 0, 0))
    c.box(t2, (-0.5, -0.5, -0.4), (0.5, 0.5, 2.5), 'tail')
    j = back(j, 2.3, 66)
    fire = c.part(j, 'flicker', t2, glow=True, fine=2, own=True, phase=0.7)
    c.sheet(fire, (-1.5, -4.0, 0), (1.5, 0.5, 0), 'flame')
    c.sheet(fire, (0, -4.0, -1.5), (0, 0.5, 1.5), 'flameside')
    legs(c, 2.1, -3.0, 3.0, -4.4, 'leg', w=2.5, thigh=3.5, paw=(3.0, 1.0, 3.25), drop=2.25)
    apart(c, lit_)
    return c


def paint_cerberus():
    def molten(pick, where, v=0.5):
        base = coat(pick, v, 0.13, 3.0)

        def fn(c):
            base(c)
            e, own = stones(c, 2.5, 21)
            m = (e < 0.20) & where(c)
            c.q.light(m, LAVA, np.clip(0.34 + 0.42 * (0.5 + 0.5 * np.sin(math.tau * (c.t + own * 2))), 0, 0.9), halo=0.35)
            return c
        return fn

    def fur(c):
        return [(None, ASH, 0.02), ((c.Y > -4.9) | (c.Z < -5.0) & (np.abs(c.X) < 2), ASH, -0.14)]

    def face(c):
        front = c.face == 'front'
        x = np.abs(c.x)
        mask = front & (c.y > -2.4) | (c.face == 'bottom')
        brow = front & (np.hypot((x - 1.5) / 0.7, (c.y + 4.35) / 0.35) < 1)
        return [(None, ASH, 0.10), (mask, ASH, -0.12), (brow, LAVA, -0.1)]
    ear = lambda c: [(None, ASH, 0.05), ((c.face == 'front') & (c.w > 1), TONGUE, -0.05)]  # noqa: E731

    def sheets(s, t):
        for key in [k_ for k_ in s.areas if k_.split('~')[0] in ('flame', 'flame_g')]:
            break
        s.cross('flame', K.flame_pic(s.pic(6, 9, seed=8), LAVA, 3, t, w=0.9))
    return {'fur': molten(fur, lambda c: (c.Y < -4.6) & (c.Z > -4.6)), 'face': coat(face, 0.52, 0.09), 'snout': coat(lambda c: [(None, ASH, -0.02)], 0.50, 0.05), 'jaw': coat(lambda c: [(None, ASH, -0.14)], 0.5, 0.05), 'ear': coat(ear, 0.5, 0.07),
            'tail': coat(lambda c: [(None, ASH, 0.04)], 0.5, 0.12), 'leg': coat(lambda c: [(None, ASH, 0.02), (c.Y > -1.2, ASH, -0.16), toes(c, LAVA, -0.05, 0.55)], 0.5, 0.10), 'nose': gloss(ASH, 0.3, spot=0.9), 'fang': gloss(BONE, 0.8), 'horn': gloss(BONE, 0.45),
            'ridge': alight(LAVA, 0.5, 0.2), 'collar': shell(lambda c: [(None, ramp('#2a0408', '#560a10', '#8e141a', '#c62c28', '#f05a44'), -0.02), (np.abs(c.Y + 8.4) > 0.42, GOLD, 0.0)], 0.5), 'stud': gloss(IRON, 0.7), 'lock': shell(lambda c: [(None, GOLD, 0.05), ((c.face == 'front') & (np.abs(c.X) < 0.27) & (np.abs(c.Y + 7.4) < 0.4), GOLD, -0.6)], 0.58),
            'eyeL': eye(LAVA, side=1, glow=1.0, round_=0.55, brow=0.35, slit=True), 'eyeR': eye(LAVA, side=-1, glow=1.0, round_=0.55, brow=0.35, slit=True), 'lid': lid(ASH, 0.5), '_sheets': sheets}


# ───────────────────────────── Mechaniczna sowa ─────────────────────────────
def clockowl():
    c = Clay(1.05)
    body = c.part((0, 0, 0), 'body')
    c.soft(body, (-3.5, -3.5, -2.5), (3.5, 4.0, 3.0), 'plate', 1.0)
    c.soft(body, (-3.0, -2.75, -3.25), (3.0, 3.25, -1.0), 'breast', 0.5, ways='xy')
    c.soft(body, (-3.75, 1.5, -2.75), (3.75, 2.5, 3.25), 'belt', 0.5)
    c.box(body, (-2.0, 3.75, -1.5), (2.0, 4.75, 1.75), 'copper')
    # the works, seen through a round window in its breast
    gear = c.part((0, -0.4, -3.35), 'turn', body, own=True, rate=2.2)
    for a, b in ((1.5, 0.5), (0.5, 1.5), (1.0, 1.0)):
        c.box(gear, (-a, -b, -0.25), (a, b, 0.25), 'gear')
    c.box(gear, (-0.25, -2.0, -0.2), (0.25, 2.0, 0.2), 'gear')
    c.box(gear, (-2.0, -0.25, -0.2), (2.0, 0.25, 0.2), 'gear')
    c.box(gear, (-0.5, -0.5, -0.5), (0.5, 0.5, 0.0), 'hub')
    head = c.part((0, -3, 0), 'head', body)
    c.soft(head, (-4.0, -9.5, -3.0), (4.0, -2.75, 3.5), 'plate', 1.0)
    c.box(head, (-3.0, -10.0, -2.0), (3.0, -9.25, 2.5), 'belt')
    for sgn in (1, -1):    # great lamps in rims of copper
        c.soft(head, (sgn * 0.25, -8.25, -4.25), (sgn * 3.75, -4.25, -2.75), 'rim', 0.5, ways='xy')
        c.box(head, (sgn * 3.9, -7.0, -0.75), (sgn * 4.6, -5.5, 0.75), 'copper')
    c.box(head, (-0.75, -8.75, -4.0), (0.75, -6.5, -2.75), 'copper')
    c.box(head, (-0.75, -5.75, -5.25), (0.75, -4.5, -3.75), 'beak')
    c.box(head, (-0.5, -4.75, -5.5), (0.5, -3.5, -4.5), 'beak')
    eyes(c, head, 2.0, -3.25, -4.25, 2.5, 2.5)
    c.pair((2.9, -9.0, -1.8), 'ear', head, [((-0.75, -1.25, -0.5), (1.0, 0.75, 0.75), 'plate'), ((-0.25, -2.5, -0.5), (0.75, -1.25, 0.25), 'copper'), ((0.25, -3.5, -0.25), (0.75, -2.5, 0.25), 'rim')], rot=(-8, -10, 22))
    quills(c, (3.3, -2.6, 0.4), 4.25, ((0, 1.0, 0.8, 5.0, 2.0, 3), (0, 2.5, 0.8, 5.5, 2.0, 8), (0, 3.8, 0.7, 5.5, 2.0, 14), (1, 0.8, 0.4, 5.5, 2.0, 24), (1, 1.8, 0.2, 5.0, 2.0, 38), (1, 2.5, 0.0, 4.0, 2.0, 54)), arm=((4.25, 1.5), (3.0, 1.0)))
    c.pair((1.6, 4.4, -0.4), ('legFL', 'legFR'), body, [((-0.5, 0.0, -0.5), (0.5, 1.5, 0.5), 'rim'), ((-0.75, 1.25, -1.75), (-0.25, 2.0, 0.0), 'claw'), ((0.25, 1.25, -1.75), (0.75, 2.0, 0.0), 'claw'), ((-0.25, 1.25, 0.0), (0.25, 2.0, 1.0), 'claw')])
    # the key that winds it up turns slowly in its back
    key = c.part((0, -0.5, 3.2), 'turn', body, own=True, rate=1.0)
    c.box(key, (-0.5, -0.5, -0.25), (0.5, 0.5, 2.0), 'rim')
    for sgn in (1, -1):
        for a, b in (((0.25, -1.25, 1.75), (2.75, -0.5, 2.5)), ((0.25, 0.5, 1.75), (2.75, 1.25, 2.5)), ((2.0, -1.25, 1.75), (2.75, 1.25, 2.5))):
            c.box(key, (sgn * a[0], a[1], a[2]), (sgn * b[0], b[1], b[2]), 'key')
    tail = c.part((0, 2.8, 2.5), 'tail', body, rot=(-34, 0, 0))
    for x in (-1.5, -0.5, 0.5):
        c.box(tail, (x, 0.0, -0.25), (x + 1.0, 0.5, 4.0 + 0.5 * (x == -0.5)), 'quill')
    lids(c, head, 2.0, -3.25, -4.25, 2.7, 2.7)
    return c


def paint_clockowl():
    def plate(c):
        # riveted plates: seams, rows of rivets
        seam = (c.face == 'back') & (np.abs(c.X) < 0.26) | side(c) & (np.abs(c.Z - 0.4) < 0.26)
        riv = ((np.floor(c.X * 2 + 60) % 4 == 0) if not side(c) else (np.floor(c.Z * 2 + 60) % 4 == 0)) & (np.floor((c.Y if c.face not in ('top', 'bottom') else c.Z) * 2 + 60) % 7 == 0)
        return [(None, BRASS, 0.04), (seam, BRASS, -0.30), (riv & ~seam, BRASS, 0.26)]

    def breast(c):
        r = np.hypot(c.X, c.Y + 0.4)
        front = c.face == 'front'
        scale = (np.floor((c.Y + 20) * 2) % 3 == 0) & (np.floor(c.X * 2 + 40 + (np.floor((c.Y + 20) * 2 / 3) % 2) * 2) % 4 < 2)
        return [(None, COPPER, 0.05), (front & scale & (r > 2.6), COPPER, -0.18), (front & (r < 2.6), BRASS, 0.12), (front & (r < 2.15), ramp('#08060a', '#140e10', '#22181a'), -0.1)]
    quill = lambda c: [(None, BRASS, 0.10), ((np.abs(c.x) < 0.27) & (c.face in ('front', 'back')), COPPER, 0.05), (c.y > c.p['_long'] - 1.0, COPPER, 0.0)]  # noqa: E731
    return {'plate': shell(plate, 0.54), 'breast': shell(breast, 0.54), 'belt': shell(lambda c: [(None, COPPER, 0.0), (np.floor(along(c) * 2 + 60) % 3 == 0, BRASS, 0.12)], 0.5), 'copper': shell(lambda c: [(None, COPPER, 0.04)], 0.54), 'rim': shell(lambda c: [(None, COPPER, 0.10)], 0.56), 'gear': shell(lambda c: [(None, GOLD, 0.05)], 0.6),
            'hub': gloss(IRON, 0.6), 'beak': gloss(IRON, 0.55), 'claw': gloss(IRON, 0.45), 'key': shell(lambda c: [(None, GOLD, 0.08)], 0.58), 'cover': shell(lambda c: [(None, BRASS, 0.0), (c.y > 0.9, BRASS, 0.18)], 0.5), 'quill': shell(quill, 0.5, edge=1.2),
            'eyeL': eye(LAMP, side=1, round_=0.85, glow=1.0), 'eyeR': eye(LAMP, side=-1, round_=0.85, glow=1.0), 'lid': lid(COPPER, 0.5)}


# ───────────────────────────── Złoty skarabeusz ─────────────────────────────
def scarab():
    c = Clay(1.1)
    body = c.part((0, 0, 0), 'body')
    c.soft(body, (-3.0, -2.0, -1.5), (3.0, 2.0, 5.0), 'belly', 1.0)
    c.soft(body, (-2.0, -1.5, 3.5), (2.0, 1.5, 6.0), 'belly', 0.5)
    c.soft(body, (-3.5, -3.0, -4.0), (3.5, 1.5, -1.0), 'thorax', 1.0)
    c.soft(body, (-2.5, -3.5, -3.25), (2.5, -2.25, -1.5), 'thorax', 0.5)
    head = c.part((0, -0.8, -3.8), 'head', body)
    c.soft(head, (-2.5, -2.5, -6.5), (2.5, 1.0, -3.5), 'head', 0.5)
    c.box(head, (-2.0, -1.5, -7.25), (2.0, 0.25, -6.0), 'head')
    eyes(c, head, 1.6, -0.35, -2.75, 1.5, 1.75)
    # a forked horn holds the sun
    c.box(head, (-0.5, -3.75, -6.25), (0.5, -2.25, -5.25), 'horn')
    c.box(head, (-0.5, -4.75, -7.0), (0.5, -3.25, -6.0), 'horn')
    for sgn in (1, -1):
        c.box(head, (sgn * 0.25, -5.75, -7.5), (sgn * 1.25, -4.5, -6.5), 'horn')
        c.box(head, (sgn * 1.0, -7.25, -7.5), (sgn * 1.75, -5.5, -6.75), 'horn')
    sun = c.part((0, -8.0, -7.1), 'pulse', head, glow=True, own=True)
    for a, b, d in ((1.5, 1.0, 1.0), (1.0, 1.5, 1.0), (1.0, 1.0, 1.5), (1.25, 1.25, 0.5), (1.25, 0.5, 1.25), (0.5, 1.25, 1.25)):
        c.box(sun, (-a, -b, -d), (a, b, d), 'sun', bake=False)
    ring = c.part((0, -8.0, -7.1), 'turn', head, glow=True, own=True, fine=2, rate=0.8)
    c.sheet(ring, (-3.5, -3.5, 0), (3.5, 3.5, 0), 'rays')
    # the wing cases stand open, under them two pairs of gauze that buzz
    c.pair((0.5, -2.9, -0.9), ('ear', 'ear'), body, [((-0.25, -0.5, 0.0), (2.75, 0.5, 5.5), 'case'), ((0.25, -0.25, 5.0), (2.25, 0.5, 6.25), 'case'), ((2.5, 0.0, 0.5), (3.25, 1.5, 5.0), 'case')], rot=(34, 24, -26))
    for sgn, anim in ((1, 'buzzL'), (-1, 'buzzR')):
        w = c.part((sgn * 1.2, -2.4, 0.4), anim, body, own=True, fine=2, rot=(8, sgn * -14, 0))
        c.sheet(w, (0, 0, -1.5), (sgn * 7.0, 0, 3.0), 'gauze', mirror=sgn < 0)
    for x, z, deg in ((2.6, -2.6, 20), (3.0, 0.4, -6), (2.6, 3.2, -30)):
        c.pair((x, 1.0, z), '', body, [((-0.25, -0.25, -0.5), (1.75, 0.5, 0.5), 'leg'), ((1.25, 0.0, -0.25), (1.75, 2.5, 0.25), 'leg'), ((1.0, 2.0, -0.5), (2.0, 2.75, 0.5), 'leg')], rot=(0, deg, 24))
    lids(c, head, 1.6, -0.35, -2.75, 1.7, 1.95)
    return c


def paint_scarab():
    def case(c):
        # lapis set in gold: rows of inlay that follow the case
        rim = (c.x > 2.2) | (c.x < 0.3) | (c.z > 5.2) | (c.z < 0.5)
        row = (c.z + 20.0) % 1.5
        return [(None, LAPIS, 0.08), (c.x > 1.3, TURQ, -0.02), ((row < 0.5), GOLD, 0.02), (np.abs(c.x - 1.3) < 0.27, GOLD, 0.06), (rim, GOLD, 0.06), (c.face == 'bottom', GOLD, -0.2)]

    def thorax(c):
        # a falcon's wings in gold over its shoulders
        x, z = np.abs(c.X), c.Z + 2.6
        wing = (c.face == 'top') & (np.abs(z - 0.25 * x) < 0.55) & (x > 0.7)
        disc = (c.face == 'top') & (np.hypot(x, z) < 0.75)
        return [(None, GOLD, 0.04), (wing, LAPIS, 0.05), (disc, ramp('#7a1a0a', '#bb3412', '#e85e2a', '#ff9a62'), 0.05), (side(c) & (np.floor(c.Y * 2 + 40) % 3 == 0), GOLD, -0.16)]
    belly = lambda c: [(None, GOLD, -0.05), (np.abs((c.Z + 20) % 1.25 - 0.6) < 0.26, GOLD, -0.26)]  # noqa: E731

    def sheets(s, t):
        q = s.pic(14, 9, seed=5)
        m = q.poly([(0.2, 3.0), (4, 0.8), (9.5, 0.2), (13.2, 1.4), (13.8, 3.6), (11.0, 6.6), (6.0, 8.6), (1.4, 6.6)])
        q.light(m, TURQ, 0.62 + 0.2 * (q.x / 14), alpha=0.42)
        for a, b in (((0.2, 3.0), (13.0, 1.6)), ((0.4, 3.6), (12.4, 4.6)), ((0.6, 4.2), (8.4, 7.4)), ((6.0, 2.4), (7.0, 7.9)), ((9.6, 2.0), (10.6, 6.6))):
            q.light(q.line([a, b], 0.34) & m, GOLD, 0.8, alpha=0.9)
        q.light(q.edge(m), GOLD, 0.72, alpha=0.9)
        s.pane('gauze', q)
        r = s.pic(14, 14, seed=6)
        x, y = r.x - 7, r.y - 7
        d, a = np.hypot(x, y), np.arctan2(y, x)
        r.light((d > 3.4) & (d < 6.9) & (np.cos(a * 8) > 0.55 + 0.05 * d), LAMP, 0.9 - 0.09 * d, alpha=np.clip((6.9 - d) / 2.6, 0, 1))
        s.pane('rays', r)
    sunny = ramp('#c03c0a', '#f47a1c', '#ffb840', '#ffe690', '#fffef0')
    return {'case': shell(case, 0.54, edge=1.3), 'thorax': shell(thorax, 0.56), 'belly': shell(belly, 0.5), 'head': shell(lambda c: [(None, GOLD, 0.06), ((c.face == 'top') & (np.abs(c.X) < 0.6), LAPIS, 0.05)], 0.55), 'horn': shell(lambda c: [(None, LAPIS, 0.05), (np.floor(c.Y * 2 + 40) % 3 == 0, GOLD, 0.05)], 0.54), 'leg': shell(lambda c: [(None, GOLD, 0.0), (c.y > 1.8, LAPIS, 0.05)], 0.5),
            'sun': alight(sunny, 0.62, 0.1), 'eyeL': eye(TURQ, side=1, glow=1.0, round_=0.7), 'eyeR': eye(TURQ, side=-1, glow=1.0, round_=0.7), 'lid': lid(GOLD, 0.5), '_sheets': sheets}


# ───────────────────────────── Kot astronauta ─────────────────────────────
BUBBLE = ((5.5, 3.5, 3.5), (3.5, 5.0, 3.5), (3.5, 3.5, 5.5), (5.0, 4.5, 2.5), (5.0, 2.5, 5.0), (2.5, 4.5, 5.0), (4.5, 4.0, 4.5))


def astrocat():
    c = Clay(1.0)
    body = c.part((0, 0, 0), 'body')
    c.soft(body, (-3.0, -2.75, -2.25), (3.0, 3.25, 2.5), 'suit', 0.5)
    c.soft(body, (-2.0, -1.75, -3.0), (2.0, 0.75, -1.75), 'panel', 0.5, ways='xy')
    c.box(body, (-3.25, 1.5, -2.5), (3.25, 2.25, 2.75), 'belt')
    c.soft(body, (-3.5, -3.75, -3.0), (3.5, -2.5, 3.0), 'neck', 0.5)
    c.soft(body, (-2.25, -2.5, 2.25), (2.25, 2.0, 4.5), 'pack', 0.5)
    for sgn in (1, -1):
        c.box(body, (sgn * 0.5, 1.75, 2.75), (sgn * 1.75, 3.0, 4.0), 'nozzle')
    c.shine(body, ('panel', 'pack'))
    head = c.part((0, -3.25, 2.75), 'head', body)
    c.soft(head, (-3.5, -8.75, -2.75), (3.5, -3.25, 2.75), 'face')
    c.box(head, (-4.0, -5.75, -1.75), (4.0, -3.75, 1.25), 'face')
    c.soft(head, (-1.5, -5.25, -3.75), (1.5, -3.25, -2.25), 'snout')
    c.box(head, (-0.5, -5.5, -4.0), (0.5, -5.0, -3.5), 'nose')
    eyes(c, head, 1.9, -3.1, -5.5, 2.0, 2.5)
    c.pair((2.1, -8.35, -0.1), 'ear', head, [((-1.25, -1.0, -0.5), (1.25, 0.75, 0.75), 'ear'), ((-0.75, -1.75, -0.5), (0.75, -1.0, 0.5), 'ear')], rot=(-4, -10, 8))
    # the helmet: a ball of glass on a steel ring, a little aerial with a lamp
    glass = c.part((0, -7.0, -0.4), '', head, clear=True, own=True)
    for a_, b_, d_ in BUBBLE:
        c.box(glass, (-a_, -b_, -d_), (a_, b_, d_), 'glass', bake=False)
    c.box(head, (5.0, -8.25, -0.75), (6.25, -5.75, 0.5), 'steel')
    c.box(head, (5.5, -12.0, -0.25), (6.0, -8.0, 0.25), 'steel')
    lamp = c.part((5.75, -12.4, 0.0), 'pulse', head, glow=True, own=True, phase=4)
    c.box(lamp, (-0.5, -0.5, -0.5), (0.5, 0.5, 0.5), 'lamp')
    c.pair((3.1, -1.6, 0), ('legFL', 'legFR'), body, [((-0.25, -0.75, -1.0), (1.5, 2.25, 1.0), 'suit'), ((-0.25, 1.5, -1.0), (1.5, 2.25, 1.0), 'belt'), ((-0.5, 2.0, -1.25), (1.75, 3.5, 1.0), 'glove')], rot=(-16, 0, -14))
    c.pair((1.6, 2.9, 0.2), ('legBL', 'legBR'), body, [((-1.25, 0.0, -1.25), (1.25, 2.0, 1.25), 'suit'), ((-1.25, 1.5, -2.25), (1.25, 3.0, 1.25), 'glove')])
    t1 = c.part((0, 1.9, 2.4), 'tail', body, rot=(-16, 26, 0))
    c.box(t1, (-0.75, -0.75, -0.4), (0.75, 0.75, 3.2), 'suit')
    t2 = c.part((1.25, 2.7, 5.0), 'tail', t1, rot=(26, 30, 0))
    c.box(t2, (-0.75, -0.75, -0.4), (0.75, 0.75, 2.8), 'tail')
    t3 = c.part((2.4, 1.6, 7.1), 'tail', t2, rot=(72, 20, 0))
    c.box(t3, (-0.75, -0.75, -0.4), (0.75, 0.75, 2.2), 'tail')
    for sgn in (1, -1):
        f = c.part((sgn * 1.1, 2.9, 3.4), 'flicker', body, glow=True, fine=2, own=True, phase=1.0 + sgn)
        c.sheet(f, (-1.25, 0, 0), (1.25, 3.5, 0), 'jet')
        c.sheet(f, (0, 0, -1.25), (0, 3.5, 1.25), 'jetside')
    for i, (x, y, z) in enumerate(((-6.4, -2.4, -1.4), (6.2, 3.0, -2.0), (-5.6, 4.0, 2.4))):
        b = c.part((x, y, z), 'float', body, glow=True, phase=round(i * 1.9, 2), rate=1.0, own=True, fine=2)
        c.sheet(b, (-1.25, -1.25, 0), (1.25, 1.25, 0), 'twinkle')
    lids(c, head, 1.9, -3.1, -5.5)
    return c


SUIT = ramp('#5a6480', '#8893ac', '#b2bccf', '#d3dae6', '#ebeff5', '#fbfcfe')
ORANGE = ramp('#5a1c06', '#94360a', '#d05a10', '#f88830', '#ffbc78', '#ffe4c4')
CYAN = ramp('#06405a', '#0a86a8', '#1cd0e8', '#82f6ff', '#f0ffff')
GLASSY = ramp('#3a6ab8', '#6aa4e8', '#a4d4ff', '#e0f4ff', '#ffffff')


def paint_astrocat():
    def suit(c):
        fold = np.abs((c.Y + 0.25 * np.sin(c.X * 2) + 20) % 2.25 - 1.1) < 0.24
        return [(None, SUIT, 0.10), (fold & (c.face != 'top'), SUIT, -0.10), (side(c) & (np.abs(c.Z) < 0.3) & (c.p['anim'] != 'tail'), ORANGE, 0.05)]

    def face(c):
        x, y = np.abs(c.x), c.y + c.frill(c.x if not side(c) else c.z, 0.3, 0.8)
        muzzle = (c.face != 'top') & (y > -1.55 + 0.3 * np.maximum(0, x - 1.6)) & (c.z < -3.0) | (c.face == 'front') & (x < 0.8 - 0.1 * (y + 3.5)) & (y > -4.2) & (y < -1.2)
        sign = (c.face == 'front') & (y < -4.3) & ((np.abs(x - 0.75) < 0.26) | (np.abs(x - 2.2) < 0.26)) | (c.face == 'top') & (np.abs((x + 0.25) % 1.5 - 1.0) < 0.27)
        cheek = side(c) & (np.abs((c.y + 0.25 * c.z + 20) % 1.6 - 0.8) < 0.3) & (c.z > -4.4) & (c.y < -1.4)
        return [(None, FUR, 0.06), (sign | cheek | (c.face == 'back') & P.stripes(c.y, 1.8, 0.35), FUR, -0.24), (muzzle, P.SNOW, 0.10)]

    def snout(c):
        mouth = (c.face == 'front') & ((np.abs(c.x) < 0.25) & (c.y > -1.6) & (c.y < -0.9) | (np.abs(np.abs(c.x) - 0.6) < 0.27) & (np.abs(c.y + 0.62) < 0.27))
        return [(None, P.SNOW, 0.12), (mouth, FUR, -0.35)]

    def panel(c):
        q = c.q
        q.fill(q.all, IRON, 0.40 + c.lit)
        if c.face == 'front':
            on = int(round(c.t * 6))
            for i, (x, mat) in enumerate(((-1.2, ORANGE), (-0.2, CYAN), (0.8, P.LEAF))):
                q.light((np.abs(c.x - x) < 0.3) & (np.abs(c.y + 1.2) < 0.3), mat, 0.85 if (on + i * 2) % 6 < 3 else 0.35)
            beat = np.abs(c.y + 0.1 + 0.4 * np.sin((c.x - c.t * 3.0) * 4.2) * (np.abs(((c.x - c.t * 3.0) % 1.5) - 0.7) < 0.4)) < 0.25
            q.light(beat & (np.abs(c.x) < 1.6), CYAN, 0.7)
        return c

    def pack(c):
        q = c.q
        q.fill(q.all, SUIT, 0.52 + c.lit * 1.3, 0.3)
        if c.face == 'back':
            q.fill(np.abs(c.X) < 0.3, ORANGE, 0.5, 0)
            q.light((np.abs(np.abs(c.X) - 1.2) < 0.3) & (np.floor((c.Y + 20) * 2) % 2 == 0) & (np.abs(c.Y + 0.4) < 1.3), CYAN, 0.45 + 0.25 * np.sin(math.tau * (c.t - c.Y * 0.3)))
        return c

    def glass(c):
        q = c.q
        p = np.stack([c.x, c.y, c.z], -1)
        hid = np.zeros_like(q.a, bool)
        for a_, b_, d_ in BUBBLE:
            hid |= (np.abs(p[..., 0]) < a_ - 0.01) & (np.abs(p[..., 1]) < b_ - 0.01) & (np.abs(p[..., 2]) < d_ - 0.01)
        u = p / np.linalg.norm(p, axis=-1, keepdims=True)
        sun = np.clip(u @ np.array([-0.52, -0.66, -0.54]), 0, 1)
        rim = 1 - np.clip(np.abs(u @ np.array(c.n)), 0, 1)
        q.fill(~hid, GLASSY, np.clip(0.46 - 0.02 * c.y + 0.5 * sun ** 6, 0, 0.99), 0.3, np.clip(0.07 + 0.40 * rim + 0.7 * smooth((sun - 0.955) / 0.02), 0, 0.92))
        return c

    def sheets(s, t):
        p = s.pic(5, 7, seed=9)
        q = K.flame_pic(s.pic(5, 7, seed=9), ramp('#1a2ac0', '#2a6cff', '#4cc0ff', '#b4f2ff', '#ffffff'), 5, t, w=0.9)
        p.rgb, p.a, p.g = q.rgb[::-1].copy(), q.a[::-1].copy(), q.g[::-1].copy()
        s.cross('jet', p)
        s.pane('twinkle', K.star_pic(s.pic(5, 5), 2.5, 2.5, 2.4, GLASSY))
    tail = lambda c: [(None, FUR, 0.05), (P.stripes(c.z + (2.2 if c.p['rot'][0] == 72 else 0), 1.5, 0.5), FUR, -0.22)]  # noqa: E731
    return {'suit': shell(suit, 0.58), 'panel': panel, 'pack': pack, 'belt': shell(lambda c: [(None, ORANGE, 0.05), ((c.face == 'front') & (np.abs(c.X) < 0.6), IRON, 0.1)], 0.52), 'neck': shell(lambda c: [(None, IRON, 0.16), (np.abs(c.Y + 3.1) < 0.27, IRON, -0.12)], 0.54), 'nozzle': shell(lambda c: [(None, IRON, -0.02), (c.face == 'bottom', CYAN, 0.2)], 0.45),
            'steel': shell(lambda c: [(None, IRON, 0.1)], 0.5), 'glove': shell(lambda c: [(None, ORANGE, 0.02), (c.face == 'bottom', IRON, 0.0)], 0.54), 'face': coat(face, 0.56, 0.08), 'snout': coat(snout, 0.58, 0.04), 'ear': coat(lambda c: [(None, FUR, -0.06), ((c.face == 'front') & (np.abs(c.x) < 0.8 + 0.25 * c.y), P.ROSE, 0.06)], 0.52, 0.06),
            'tail': coat(tail, 0.55, 0.1), 'nose': gloss(P.ROSE, 0.62), 'glass': glass, 'lamp': alight(ramp('#a8141c', '#ff3a3a', '#ff9a8a', '#ffeae0'), 0.6, 0.25), 'eyeL': eye(P.LEAF, side=1), 'eyeR': eye(P.LEAF, side=-1), 'lid': lid(FUR, 0.5), '_sheets': sheets}


# ───────────────────────────── Mimik ─────────────────────────────
def mimic():
    c = Clay(1.15)
    body = c.part((0, -2.6, 0), 'body')
    c.box(body, (-5.0, -5.5, -3.75), (5.0, -0.5, 3.75), 'wood')
    for x in (-5.25, 3.75):
        c.box(body, (x, -5.75, -4.0), (x + 1.5, -0.25, 4.0), 'band')
    c.box(body, (-5.25, -6.0, -4.0), (5.25, -5.0, -3.25), 'band')
    c.box(body, (-5.25, -6.0, 3.25), (5.25, -5.0, 4.0), 'band')
    c.box(body, (-5.25, -6.0, -3.5), (-4.5, -5.0, 3.5), 'band')
    c.box(body, (4.5, -6.0, -3.5), (5.25, -5.0, 3.5), 'band')
    # gold to the brim, coins that stand out, a goblet
    c.box(body, (-4.5, -6.0, -3.25), (4.5, -5.25, 3.25), 'gold')
    for x, y, z in ((-3.5, -6.75, 0.5), (-1.75, -6.5, 1.75), (1.0, -6.75, 1.25), (2.75, -6.5, -0.25), (-2.75, -6.5, -1.5)):
        c.box(body, (x, y, z), (x + 1.5, y + 1.0, z + 1.5), 'gold')
    c.box(body, (2.5, -8.0, 1.5), (4.0, -6.5, 3.0), 'goblet')
    # teeth along the edge, a lock that is its nose
    for i, x in enumerate((-4.25, -2.75, -1.25, 0.25, 1.75, 3.25)):
        h = (1.75, 1.25, 1.5, 1.5, 1.25, 1.75)[i]
        c.box(body, (x, -6.0 - h, -3.9), (x + 1.0, -5.75, -3.15), 'tooth')
        c.box(body, (x + 0.25, -6.5 - h, -3.75), (x + 0.75, -5.75 - h, -3.25), 'tooth')
    for sgn in (1, -1):
        for z in (-1.75, 0.5):
            c.box(body, (sgn * 4.4, -7.25, z), (sgn * 5.1, -5.75, z + 1.0), 'tooth')
    # a tongue that lolls out over the front
    t1 = c.part((-0.6, -5.9, -2.6), 'wisp', body, rot=(8, 0, 0), phase=0.4, rate=0.5)
    c.box(t1, (-1.5, -0.25, -2.0), (1.5, 0.5, 0.5), 'tongue')
    t2 = c.part((-0.6, -5.8, -4.5), 'wisp', t1, rot=(-62, 0, 0), phase=1.1, rate=0.6)
    c.box(t2, (-1.25, -0.25, -2.25), (1.25, 0.5, 0.25), 'tongue')
    t3 = c.part((-0.6, -3.9, -5.5), 'wisp', t2, rot=(-96, 0, 0), phase=1.8, rate=0.8)
    c.box(t3, (-1.0, -0.25, -2.0), (1.0, 0.5, 0.25), 'tongue')
    # two eyes in the dark inside
    c.box(body, (-4.0, -10.5, 1.0), (4.0, -5.5, 3.5), 'dark')
    eyes(c, body, 1.8, -6.75, 1.0, 2.25, 2.25)
    # the lid stands open and snaps
    hinge = np.array([0, -6.0, 3.6])
    top = c.part(tuple(hinge), 'ear', body, rot=(-50, 0, 0), own=True, phase=0.8, rate=0.7)
    c.box(top, (-5.0, -1.25, -7.25), (5.0, 0.0, 0.25), 'wood')
    c.box(top, (-5.0, -2.75, -6.5), (5.0, -1.25, -0.5), 'wood')
    c.box(top, (-5.0, -3.5, -5.25), (5.0, -2.75, -1.75), 'wood')
    for x in (-5.25, 3.75):
        c.box(top, (x, -1.5, -7.5), (x + 1.5, 0.25, 0.5), 'band')
        c.box(top, (x, -3.0, -6.75), (x + 1.5, -1.5, -0.25), 'band')
        c.box(top, (x, -3.75, -5.5), (x + 1.5, -2.9, -1.5), 'band')
    c.box(top, (-5.25, -0.5, -7.6), (5.25, 0.25, -6.9), 'band')
    for i, x in enumerate((-3.5, -2.0, -0.5, 1.0, 2.5)):
        h = (1.5, 1.25, 1.75, 1.25, 1.5)[i]
        c.box(top, (x, 0.0, -7.4), (x + 1.0, h, -6.65), 'tooth')
        c.box(top, (x + 0.25, h - 0.25, -7.25), (x + 0.75, h + 0.5, -6.75), 'tooth')
    c.soft(top, (-1.25, -1.5, -8.25), (1.25, 1.25, -7.25), 'lock', 0.5, ways='xy')
    c.pair((3.0, -1.4, -0.2), ('legFL', 'legFR'), body, [((-1.0, 0.0, -1.25), (1.0, 1.0, 1.25), 'dark'), ((-1.25, 0.6, -2.5), (1.25, 1.4, 1.25), 'foot')])
    lids(c, body, 1.8, -6.75, 1.0, 2.45, 2.5)
    return c


def paint_mimic():
    def wood(c):
        v = c.y if c.p['anim'] == 'ear' else c.Y
        u = c.x if not side(c) else c.z
        plank = np.floor((v if c.face not in ('top', 'bottom') else c.z) / 1.5 + 40)
        gap = ((v if c.face not in ('top', 'bottom') else c.z) + 60) % 1.5 < 0.5
        grain = 0.05 * np.sin(u * 2.1 + plank * 2.4 + 0.8 * np.sin(u * 0.7 + plank))
        return [(None, WOOD, 0.03 + grain + 0.05 * (plank % 2)), (gap, WOOD, -0.16)]

    def band(c):
        u = (c.y if c.p['anim'] == 'ear' else c.Y) if c.face not in ('top', 'bottom') else c.z
        w = along(c)
        riv = (np.floor(u * 2 + 60) % 4 == 1) & (np.floor(w * 2 + 60) % 3 == 1)
        return [(None, IRON, 0.02), (riv, IRON, 0.30)]
    gold = lambda c: [(None, GOLD, 0.10), ((np.floor(c.X * 2 + 60) + np.floor((c.Z if c.face in ('top', 'bottom') else c.Y) * 2 + 60)) % 3 == 0, GOLD, -0.18)]  # noqa: E731
    lock = lambda c: [(None, GOLD, 0.06), ((c.face == 'front') & (np.hypot(c.x, c.y + 0.35) < 0.55) | (c.face == 'front') & (np.abs(c.x) < 0.27) & (c.y > -0.4) & (c.y < 0.9), GOLD, -0.7)]  # noqa: E731
    gaze = ramp('#6a1a04', '#d0520a', '#ffb024', '#ffe878', '#fffde0')
    return {'wood': shell(wood, 0.54, 0.35, 1.5), 'band': shell(band, 0.50), 'gold': shell(gold, 0.60), 'goblet': shell(lambda c: [(None, GOLD, 0.05), (np.floor(c.Y * 2 + 40) % 3 == 1, ramp('#45030c', '#860918', '#cc1a2c', '#f84a4a'), 0.05)], 0.58), 'tooth': gloss(BONE, 0.78), 'tongue': shell(lambda c: [(None, TONGUE, 0.05), ((c.face == 'top') & (np.abs(c.x) < 0.27), TONGUE, -0.18)], 0.55),
            'dark': shell(lambda c: [(None, ramp('#050306', '#0d080c', '#1a1016'), -0.1)], 0.4), 'lock': shell(lock, 0.58), 'foot': shell(lambda c: [(None, WOOD, 0.0), (c.Z < -1.9, IRON, 0.1)], 0.48), 'eyeL': eye(gaze, side=1, glow=1.0, round_=0.6, brow=0.4, slit=True), 'eyeR': eye(gaze, side=-1, glow=1.0, round_=0.6, brow=0.4, slit=True), 'lid': lid(ramp('#050306', '#0d080c', '#1a1016'), 0.4)}


# ───────────────────────────── Grzybek ─────────────────────────────
def mushroomling():
    c = Clay(1.15)
    body = c.part((0, -2.6, 0), 'body')
    c.soft(body, (-2.75, -6.0, -2.5), (2.75, -1.25, 2.75), 'stem', 0.5)
    c.soft(body, (-3.25, -3.5, -3.0), (3.25, -1.5, 3.25), 'stem', 0.5)
    c.soft(body, (-3.5, -6.25, -3.25), (3.5, -5.5, 3.5), 'skirt', 0.5)
    for x, z in ((-3.25, -2.5), (-1.5, -3.25), (0.5, -3.25), (2.25, -2.5), (-3.5, 0.25), (2.5, 0.5), (-1.25, 2.5), (0.75, 2.5)):
        c.box(body, (x, -5.75, z), (x + 1.0, -4.9, z + 1.0), 'skirt')
    head = c.part((0, -5.8, 0), 'head', body)
    c.soft(head, (-3.25, -9.75, -2.75), (3.25, -5.75, 2.75), 'face', 0.5)
    eyes(c, head, 1.6, -2.0, -2.75, 2.0, 2.25)
    # the cap: gills under it, a wide brim, a round crown
    c.box(head, (-5.25, -9.75, -4.75), (5.25, -9.0, 4.75), 'gill')
    c.soft(head, (-7.0, -11.75, -6.5), (7.0, -9.5, 6.5), 'cap', 1.5)
    c.soft(head, (-6.0, -13.5, -5.5), (6.0, -11.25, 5.5), 'cap', 1.0)
    c.soft(head, (-4.5, -14.75, -4.0), (4.5, -13.0, 4.0), 'cap', 1.0)
    c.soft(head, (-2.5, -15.5, -2.25), (2.5, -14.25, 2.25), 'cap', 0.5)
    for x, y, z, w, h, d in ((-4.0, -12.9, -5.9, 2.5, 1.75, 0.75), (1.5, -13.25, -5.8, 1.75, 1.25, 0.75), (4.5, -11.4, -6.6, 1.25, 1.0, 0.5), (-6.5, -11.3, -6.0, 1.0, 1.0, 0.75), (-1.5, -15.9, -1.75, 2.25, 0.75, 2.25), (2.5, -15.1, 0.5, 1.5, 0.75, 1.5), (-4.0, -15.1, 1.25, 1.5, 0.75, 1.5), (-2.5, -13.0, 5.1, 2.5, 1.75, 0.75), (2.0, -12.75, 5.2, 1.75, 1.25, 0.75),
                             (5.6, -13.0, -2.5, 0.75, 1.5, 2.0), (5.7, -12.75, 1.5, 0.75, 1.25, 1.5), (-6.4, -13.1, -1.75, 0.75, 1.5, 2.25), (-6.4, -12.6, 2.25, 0.75, 1.0, 1.25)):
        c.box(head, (x, y, z), (x + w, y + h, z + d), 'dot')
    c.shine(head, ('dot',))
    # a leaf and a small one that grows on its brim
    bud = c.part((4.4, -13.2, -3.0), 'ear', head, rot=(0, 0, 14), phase=1.4, rate=0.9)
    c.box(bud, (-0.25, -2.0, -0.25), (0.25, 0.25, 0.25), 'stem')
    c.soft(bud, (-1.25, -3.0, -1.25), (1.25, -1.75, 1.25), 'bud', 0.5)
    c.pair((3.1, -4.6, -0.4), ('beatL', 'beatR'), body, [((-0.25, -0.5, -0.75), (1.25, 1.75, 0.75), 'stem'), ((-0.25, 1.5, -1.0), (1.5, 2.75, 0.75), 'stem')], rot=(-8, 0, -18))
    c.pair((1.5, -1.9, -0.1), ('legFL', 'legFR'), body, [((-1.0, 0.0, -1.0), (1.0, 1.2, 1.0), 'stem'), ((-1.25, 0.9, -2.0), (1.25, 1.9, 1.25), 'boot')])
    lids(c, head, 1.6, -2.0, -2.75, 2.2, 2.5)
    return c


def paint_mushroomling():
    def cap(c):
        r = np.hypot(c.X, c.Z)
        edge_ = (c.Y > -10.2) & (c.face not in ('top',))
        return [(None, CAP, 0.05 + 0.02 * (6 - r) * (c.face == 'top')), (edge_, CAP, -0.12), (c.face == 'bottom', STEM, -0.2)]

    def face(c):
        x, y = np.abs(c.x), c.y
        rosy = (c.face == 'front') & (np.hypot((x - 2.6) / 0.6, (y + 0.95) / 0.4) < 1)
        smile = (c.face == 'front') & ((np.abs(y + 0.62) < 0.27) & (np.abs(x - 0.6) < 0.27) | (np.abs(y + 0.18) < 0.27) & (x < 0.5))
        return [(None, STEM, 0.08), (rosy, TONGUE, 0.22), (smile, ramp('#2a1408', '#4a2814'), 0.0)]
    gill = lambda c: [(None, STEM, -0.08), ((np.floor(np.arctan2(c.X, c.Z) / math.tau * 40 + 80) % 2 == 0) if c.face == 'bottom' else (np.floor(along(c) * 2 + 60) % 2 == 0), STEM, -0.26)]  # noqa: E731
    stem = lambda c: [(None, STEM, 0.04), ((np.floor(along(c) * 2 + 60) % 5 == 0) & (c.face not in ('top', 'bottom')), STEM, -0.10)]  # noqa: E731
    return {'cap': shell(cap, 0.54, 0.35, 1.4), 'dot': lambda c: (c.q.light(c.q.all, ramp('#c8b89a', '#f0e4cc', '#fffaf0', '#ffffff'), np.clip(0.5 + c.lit * 1.2 + 0.08 * np.sin(math.tau * c.t), 0.1, 0.95)), c)[1], 'gill': shell(gill, 0.5), 'face': shell(face, 0.58), 'stem': shell(stem, 0.56), 'skirt': shell(lambda c: [(None, STEM, 0.12)], 0.58),
            'bud': shell(lambda c: [(None, ramp('#0a3a4a', '#12708a', '#24a8c0', '#6ae0e4', '#c8fff8'), 0.05), ((np.floor(c.X * 2 + 60) + np.floor(c.Z * 2 + 60)) % 4 == 0, STEM, 0.1)], 0.54), 'boot': shell(lambda c: [(None, ramp('#1a3a14', '#2e5e20', '#4c8c34', '#7cba54', '#b8e48a'), 0.0), (c.Y > -0.4, ramp('#3a1c0a', '#6a3a1a', '#9a6030'), 0.0)], 0.52),
            'eyeL': eye(ramp('#1a0c04', '#4a240c', '#8a4c1c', '#d08a44', '#ffcf90'), side=1, round_=0.7), 'eyeR': eye(ramp('#1a0c04', '#4a240c', '#8a4c1c', '#d08a44', '#ffcf90'), side=-1, round_=0.7), 'lid': lid(STEM, 0.5)}


MADE = {
    'cerberus': (cerberus, paint_cerberus, dict(name='Mały cerber', name_en='Little Cerberus', move='walk', frames=6, fps=6)),
    'clockowl': (clockowl, paint_clockowl, dict(name='Mechaniczna sowa', name_en='Clockwork owl', move='fly', hover=1.5)),
    'scarab': (scarab, paint_scarab, dict(name='Złoty skarabeusz', name_en='Golden scarab', move='fly', hover=1.45, frames=6, fps=6)),
    'astrocat': (astrocat, paint_astrocat, dict(name='Kot astronauta', name_en='Astronaut cat', move='fly', gait='hover', hover=1.45, frames=6, fps=7)),
    'mimic': (mimic, paint_mimic, dict(name='Mimik', name_en='Mimic', move='walk', gait='hop')),
    'mushroomling': (mushroomling, paint_mushroomling, dict(name='Grzybek', name_en='Little mushroom', move='walk', gait='waddle', frames=6, fps=5)),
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
