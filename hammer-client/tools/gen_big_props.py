"""What the emotes of 30 December hold (EmoteEffects.prop): a DJ's desk with its speakers and headphones, a purse full of coins, a golden
cup, dark glasses and a magician's table – hat, cloth and rabbit. Drawn only while that emote plays, never worn and never sold; the mod
gets them, the launcher does not. Built and painted like the things of the seasons (season_kit.py), a light moves on the desk, the
cup and the glasses.

Bones: „root” stands on the ground in front of the player (y 24 is the ground, −z ahead), „head”, and the arms (pivot at the shoulder,
the hand 10 pixels down). A thing in a hand is turned so that it stands upright in the pose the emote holds it in (Emotes.java).

gen_cosmetics.py takes them in with one line, right after it has loaded the seasons:
    import gen_big_props; gen_big_props.install(SEASON)

    python3 tools/gen_big_props.py        only these five, painted anew and put into the mod's list (nothing else is touched)
"""
import json
import math
import os
import sys

import numpy as np

import season_kit as K
from season_kit import ramp, star_pts

GOLD = ramp('#3a1c06', '#6b3a0c', '#a06416', '#cf9128', '#f0bd48', '#ffdf86', '#fff6cf')
STEEL = ramp('#12161e', '#262d3a', '#434d60', '#66738a', '#8f9db3', '#bccad9', '#e6eef6', '#ffffff')
BLACK = ramp('#050508', '#0c0d12', '#14161d', '#1e212b', '#2b2f3c', '#3d4354', '#5a6278')
VINYL = ramp('#030305', '#08080c', '#101016', '#1a1a22', '#2a2a36', '#444456', '#7a7a92')
FELT = ramp('#060509', '#0e0c14', '#181521', '#242032', '#332d46', '#484060', '#6a6088')
VELVET = ramp('#1c0836', '#32105c', '#4c1a86', '#6a2ab0', '#8c42d6', '#b272f0', '#dcb4ff')
CRIMSON = ramp('#2a0408', '#520a10', '#86141c', '#bb2428', '#e24a3c', '#ff8a6c', '#ffc9ae')
LEATHER = ramp('#1c0e07', '#35200f', '#54341a', '#784d28', '#9c6a3a', '#c18d56', '#e2b984')
MARBLE = ramp('#0a0c12', '#151923', '#232936', '#343c4c', '#4a5468', '#6a768e', '#98a6bc')
WHITE = ramp('#7a8090', '#9ea4b4', '#c2c8d4', '#dde2ea', '#f0f3f7', '#ffffff')
PINK = ramp('#a85468', '#d07a8c', '#eea2ae', '#ffc8ce')
CYAN = ramp('#04505e', '#0a94a8', '#20d8ec', '#8af6ff', '#eaffff')
MAGENTA = ramp('#5a0a4c', '#a8128c', '#f02cc4', '#ff86e2', '#ffe2f8')
AMBER = ramp('#7a2a04', '#d06a08', '#ffa61c', '#ffd860', '#fff6cc')
WARM = ramp('#ffd98a', '#fff0c4', '#ffffff')
GILT = ramp('#f0a828', '#ffce4e', '#fff0b0')

box = part = lit = None  # from gen_season, see install()


def sides(face):
    return face in ('front', 'back', 'left', 'right')


def window(p, tex, face='front', grow=0.04):
    """The light of one face alone: a flat pane a hair before it, painted where that face shines (a whole glowing twin of a big box is a lot of empty texture)."""
    b = next(b for b in p['boxes'] if b['tex'] == tex)
    (x, y, z), (w, h, d) = b['origin'], b['size']
    pane = box((x, y, round(z - grow, 4)), (w, h, 0), tex + '_g') if face == 'front' else box((x, round(y - grow, 4), z), (w, 0, d), tex + '_g')
    return {**{k: v for k, v in p.items() if k != 'boxes'}, 'boxes': [pane], 'glow': True}


def hoop(q, x, y, r0, r1):
    """A round line on a face: between two radii."""
    d = np.hypot(q.x - x, q.y - y)
    return (d > r0) & (d < r1)


# ───────────────────────────── the desk of „DJ” ─────────────────────────────
def desk():
    z = -11.4  # (the desk stands a hand under the elbows: the hands of the pose lie on the records)
    root = lambda at, *b, **more: part('root', at, *b, **more)  # noqa: E731
    case = root((0, 24, z), box((-11, -11.6, -4), (22, 11.6, 8), 'desk'))
    parts = [case, root((0, 24, z), box((-11.4, -12.4, -4.5), (22.8, 0.8, 9), 'top'))]
    # metal corners up the front, a rail along its foot
    parts.append(root((0, 24, z), *[box((x, -11.7, d), (1, 11.7, 1), 'corner') for x in (-11.4, 10.4) for d in (-4.4, 3.4)], box((-10.4, -0.9, -4.35), (20.8, 0.9, 0.6), 'rail')))
    for side in (-1, 1):
        x = side * 6.9
        parts.append(root((x, 11.6, z), box((-3.9, -1.0, -3.9), (7.8, 1.0, 7.8), 'deck')))
        # the record: a round body out of three boxes, its picture laid over them
        parts.append(root((x - 0.4, 10.6, z), box((-3.2, -0.45, -1.5), (6.4, 0.45, 3), 'disc'), box((-1.5, -0.45, -3.2), (3, 0.45, 6.4), 'disc'), box((-2.5, -0.44, -2.5), (5, 0.44, 5), 'disc')))
        parts.append(root((x - 0.4, 10.12, z), box((-3.25, 0, -3.25), (6.5, 0, 6.5), 'record')))
        # the arm with its needle
        parts.append(root((x + 3.1, 10.6, z - 2.9), box((-0.6, -1.3, -0.6), (1.2, 1.3, 1.2), 'knob'), box((-0.25, -1.1, 0), (0.5, 0.4, 4.6), 'arm'), rot=[0, -24, 0]))
        # a stack of two speakers on either side
        parts.append(root((side * 15.6, 24, z), box((-3.5, -8.4, -3.5), (7, 8.4, 7), 'sub')))
        parts.append(root((side * 15.6, 15.6, z), box((-3.0, -6.0, -3.0), (6, 6.0, 6), 'horn')))
    mixer = root((0, 11.6, z), box((-2.4, -1.4, -3.8), (4.8, 1.4, 7.6), 'mixer'))
    parts += [mixer, root((0, 10.2, z), *[box((x, -0.55, d), (0.7, 0.55, 0.7), 'cap') for x in (-1.6, -0.35, 0.9) for d in (-3.0, -1.6)], *[box((x, -0.5, d), (0.9, 0.5, 0.5), 'fader') for x, d in ((-1.7, 1.2), (-0.45, 2.1), (0.8, 0.7))])]
    # the headphones: a padded band over the head, two cups with a ring of light
    phones = part('head', (0, 0, 0), box((-5.0, -9.5, -0.9), (10, 0.9, 1.8), 'band'), *[box((x, -8.7, -0.75), (0.8, 3.4, 1.5), 'bow') for x in (-5.4, 4.6)])
    cups = part('head', (0, 0, 0), box((-6.1, -5.9, -1.9), (1.4, 3.8, 3.8), 'cup'), box((4.7, -5.9, -1.9), (1.4, 3.8, 3.8), 'cup'), *[box((x, -5.6, -1.6), (0.5, 3.2, 3.2), 'pad') for x in (-4.8, 4.3)])
    parts += [phones, cups]
    lights = [window(case, 'desk'), window(mixer, 'mixer', 'top')] + [window(p, p['boxes'][0]['tex']) for p in parts if p['boxes'][0]['tex'] in ('sub', 'horn')]
    ears = lit([{**cups, 'boxes': cups['boxes'][:2]}])
    return {'slot': 'prop', 'density': 4, 'frames': 6, 'fps': 13, 'parts': parts + lights + ears}


def paint_desk(s, t):
    turn_ = t * math.tau

    def bars(q, f):
        """The front: dark mesh in a frame, eleven columns of light that dance."""
        if f != 'front':
            if sides(f):
                q.relief(q.rect(1.2, 1.6, q.w - 1.2, q.h - 1.6), BLACK, 0.42, 0.4, line=0.5)
            return
        q.put(q.rect(1.3, 0.9, q.w - 1.3, q.h - 1.1), '#07070c')
        n, w = 11, (q.w - 3.6) / 11
        for i in range(n):
            wave = 0.52 + 0.3 * math.sin(turn_ + i * 1.7) + 0.2 * math.sin(2 * turn_ + i * 2.9)
            full = max(1, round(wave * 7))
            x = 1.9 + i * w
            for j in range(7):
                m = q.rect(x, q.h - 2.5 - j * 1.18, x + w - 0.42, q.h - 1.7 - j * 1.18)
                if j < full:
                    q.light(m, CYAN if j < 3 else MAGENTA if j < 5 else AMBER, 0.62 + 0.05 * j, halo=0.25)
                else:
                    q.put(m, '#15161f')
        K.frame(q, STEEL, 0.55, 0.42, line=0.4)
    s.box('desk', all=K.plate(BLACK, 0.5, 0.34, seed=1, line=0.4, tex=0.08, then=bars))
    s.box('top', all=K.plate(FELT, 0.35, 0.44, seed=2, line=0.35, tex=0.1, then=lambda q, f: q.relief(q.rect(-1, 0.22, 99, 0.62), GOLD, 0.6, 0.2, line=0.2) if sides(f) else None))
    s.box('corner', all=K.plate(STEEL, 0.4, 0.55, seed=3, line=0.3, then=lambda q, f: K.rivets(q, [(0.5, 0.7), (0.5, q.h - 0.7)], STEEL, 0.28) if sides(f) else None))
    s.box('rail', all=K.plate(GOLD, 0.3, 0.55, seed=4, line=0.3))

    def deck(q, f):
        if f == 'top':
            q.relief(hoop(q, 3.5, 3.9, 3.35, 3.75), STEEL, 0.6, 0.25, line=0.3)
            q.light(q.ell(6.9, 6.9, 0.35), MAGENTA, 0.7)
            q.relief(q.rect(6.7, 3.6, 7.2, 5.6), STEEL, 0.5, 0.2, line=0.4)
    s.box('deck', all=K.plate(STEEL, 0.4, 0.4, seed=5, line=0.4, tex=0.06, then=deck))
    s.box('disc', all=K.plate(VINYL, 0.2, 0.3, seed=6, line=0.3))
    p = s.pic(6.5, 6.5, seed=7)
    c = 3.25
    r, a = np.hypot(p.x - c, p.y - c), np.arctan2(p.y - c, p.x - c)
    disc = r < 3.2
    groove = 0.26 + 0.10 * (np.floor(r * 4) % 2) + 0.42 * np.clip(np.cos(2 * (a - turn_ / 2)) - 0.62, 0, 1) / 0.38
    p.fill(disc, VINYL, groove, 0.2)
    p.fill(r < 1.35, AMBER, 0.5 + 0.22 * np.sign(np.cos(a * 2 - turn_)), 0.2)
    p.put(r < 0.32, '#0a0a10')
    s.box('record', top=p, bottom=p)
    s.box('knob', all=K.plate(STEEL, 0.4, 0.55, seed=8, line=0.4))
    s.box('arm', all=K.plate(STEEL, 0.2, 0.75, seed=9, line=0.2))

    def cone(big):
        def go(q, f):
            if f != 'front':
                return
            hit = 0.5 + 0.5 * math.cos(turn_)
            K.frame(q, STEEL, 0.4, 0.34, line=0.4)
            if big:
                x, y, rr = q.w / 2, q.h / 2 + 0.1, 2.9
                q.relief(q.ell(x, y, rr), BLACK, 0.5, 0.5, line=0.5)
                q.light(hoop(q, x, y, rr - 0.5, rr - 0.18), CYAN, 0.35 + 0.5 * hit, halo=0.3)
                d = np.hypot(q.x - x, q.y - y)
                q.fill(d < rr - 0.6, VINYL, 0.5 - 0.42 * (1 - d / rr) + 0.12 * hit, 0.3)
                q.relief(q.ell(x, y, 0.95 + 0.12 * hit), BLACK, 0.72, 0.7, line=0.3)
            else:
                q.relief(q.ell(3, 2.0, 1.45), BLACK, 0.55, 0.5, line=0.5)
                q.light(q.ell(3, 2.0, 0.62), MAGENTA, 0.4 + 0.45 * hit, halo=0.35)
                q.put(q.rect(0.9, 3.95, 5.1, 5.2), '#08080c')
                for i in range(6):
                    q.relief(q.rect(1.1 + i * 0.68, 4.1, 1.5 + i * 0.68, 5.05), STEEL, 0.5, 0.15, line=0.3)
        return go
    s.box('sub', all=K.plate(BLACK, 0.5, 0.36, seed=10, line=0.4, tex=0.12, cell=0.5, then=cone(True)))
    s.box('horn', all=K.plate(BLACK, 0.5, 0.4, seed=11, line=0.4, tex=0.12, cell=0.5, then=cone(False)))

    def lights(q, f):
        if f != 'top':
            return
        for i in range(3):
            q.put(q.rect(0.75 + i * 1.25, 3.7, 1.15 + i * 1.25, 7.0), '#08080c')
        for j in range(7):
            on = j < 3 + round(3 * (0.5 + 0.5 * math.sin(turn_ + j * 0.3)))
            q.light(q.rect(4.1, 6.9 - j * 0.5, 4.5, 7.25 - j * 0.5), AMBER if j > 4 else CYAN, 0.7 if on else 0.12)
    s.box('mixer', all=K.plate(STEEL, 0.4, 0.28, seed=12, line=0.45, tex=0.06, then=lights))
    s.box('cap', all=K.plate(STEEL, 0.25, 0.7, seed=13, line=0.3))
    s.box('fader', all=K.plate(WHITE, 0.2, 0.6, seed=14, line=0.4))
    s.box('band', all=K.plate(BLACK, 0.4, 0.5, seed=15, line=0.4, then=lambda q, f: q.relief(q.rect(1, q.h / 2 - 0.2, q.w - 1, q.h / 2 + 0.2), GOLD, 0.6, 0.2, line=0.2) if f == 'top' else None))
    s.box('bow', all=K.plate(STEEL, 0.3, 0.6, seed=16, line=0.35))

    def ear(q, f):
        if f in ('left', 'right'):
            x, y = q.w / 2, q.h / 2
            q.relief(q.ell(x, y, 1.6), STEEL, 0.4, 0.5, line=0.4)
            q.light(hoop(q, x, y, 0.9, 1.28), CYAN, 0.62, halo=0.35)
            q.relief(q.ell(x, y, 0.62), GOLD, 0.62, 0.5, line=0.4)
    s.box('cup', all=K.plate(BLACK, 0.5, 0.5, seed=17, line=0.4, then=ear))
    s.box('pad', all=K.plate(LEATHER, 0.4, 0.3, seed=18, line=0.4))


# ───────────────────────────── the purse of „Deszcz monet” ─────────────────────────────
def purse():
    """In the left palm, upright while the arm reaches ahead: a leather bag, its mouth open, heaped with coins."""
    at, rot = (1, 9.6, -2.1), [68, 0, 0]
    on = lambda *b, **more: part('leftArm', at, *b, rot=rot, **more)  # noqa: E731
    parts = [on(box((-2.9, -3.8, -2.9), (5.8, 3.8, 5.8), 'bag'), box((-2.3, -4.7, -2.3), (4.6, 0.9, 4.6), 'neck'), box((-2.8, -5.6, -2.8), (5.6, 0.9, 5.6), 'mouth'), box((-2.3, -6.2, -2.3), (4.6, 0.7, 4.6), 'heap'), box((-0.5, -4.9, -2.9), (1, 1.6, 0.7), 'knot'))]
    turn = lambda p, r: part('leftArm', p, box((-1.1, -0.25, -1.1), (2.2, 0.5, 2.2), 'coin'), rot=[rot[0] + r[0], r[1], r[2]])  # noqa: E731
    # coins standing out of the heap: (across, up, ahead) of the bag → where the hand has them
    a = math.radians(rot[0])
    for (x, up, z), r in (((-1.2, -6.5, -0.9), (24, 0, -18)), ((1.1, -6.6, -1.1), (30, 0, 22)), ((0.1, -6.9, 0.7), (-14, 0, 8)), ((1.5, -6.4, 1.2), (-30, 0, 30)), ((-1.4, -6.4, 1.3), (-26, 0, -34)), ((0.1, -7.2, -0.6), (70, 0, 6))):
        parts.append(turn((at[0] + x, round(at[1] + up * math.cos(a) - z * math.sin(a), 3), round(at[2] + up * math.sin(a) + z * math.cos(a), 3)), r))
    return {'slot': 'prop', 'density': 4, 'parts': parts + lit(parts[1:])}


def paint_purse(s, t):
    def bag(w, h, f):
        q = s.pic(w, h, seed=21)
        K.hide(q, q.all, LEATHER, 0.5 + K.FACE_LIGHT[f], seed=3, bevel=0.7)
        if sides(f):
            for x in (0.9, 2.9, 4.9):   # the folds under the string
                q.shade(q.line([(x, -0.2), (x + 0.2, 1.7)], 0.45, 0.2), 0.62)
            K.stitches(q, [(0.3, h - 0.55), (w - 0.3, h - 0.55)], '#e2b984')
        if f == 'front':
            q.relief(q.ell(2.9, 2.2, 1.3), GOLD, 0.62, 0.45, line=0.6)
            q.relief(q.poly(star_pts(2.9, 2.25, 0.85, 0.36, 5)), GOLD, 0.8, 0.3, line=0.4)
        return q
    s.box('bag', all=bag)
    s.box('neck', all=K.plate(LEATHER, 0.3, 0.26, seed=22, line=0.4, then=lambda q, f: q.relief(q.rect(-1, 0.25, 99, 0.7), CRIMSON, 0.55, 0.2, line=0.3) if sides(f) else None))
    s.box('mouth', all=K.plate(LEATHER, 0.45, 0.62, seed=23, line=0.4, tex=0.14))
    s.box('knot', all=K.plate(CRIMSON, 0.35, 0.55, seed=24, line=0.4))

    def heap(w, h, f):
        q = s.pic(w, h, seed=25)
        q.fill(q.all, GOLD, 0.3)
        r = np.random.RandomState(4)
        for _ in range(26 if f == 'top' else 10):
            q.relief(q.ell(r.uniform(0, w), r.uniform(0, h), 0.8, 0.62), GOLD, r.uniform(0.5, 0.75), 0.3, line=0.55)
        return q
    s.box('heap', all=heap)

    def coin(q, f):
        if f in ('top', 'bottom'):
            q.relief(q.ell(1.1, 1.1, 0.78), GOLD, 0.56, 0.2, line=0.35)
            q.light(q.line([(0.5, 0.75), (0.95, 0.4)], 0.24), WARM, 0.8)
    s.box('coin', all=K.plate(GOLD, 0.25, 0.68, seed=26, line=0.35, tex=0.05, then=coin))


# ───────────────────────────── the cup of „Zwycięstwo” ─────────────────────────────
def cup():
    """Between both hands, over the head: it hangs on the right arm, turned over – that arm points up."""
    at, rot = (5, 10.2, 0), [180, 0, 0]
    on = lambda *b, **more: part('rightArm', at, *b, rot=rot, **more)  # noqa: E731
    body = on(box((-6.2, -1.5, -3.4), (12.4, 1.5, 6.8), 'plinth'), box((-4.6, -2.9, -2.7), (9.2, 1.4, 5.4), 'step'), box((-2.6, -3.7, -2.6), (5.2, 0.8, 5.2), 'foot'),
              box((-1.0, -6.0, -1.0), (2, 2.3, 2), 'stem'), box((-1.6, -5.4, -1.6), (3.2, 1.0, 3.2), 'ball'), box((-2.6, -7.0, -2.6), (5.2, 1.0, 5.2), 'under'),
              box((-3.6, -10.2, -3.6), (7.2, 3.2, 7.2), 'bowl'), box((-4.1, -12.8, -4.1), (8.2, 2.6, 8.2), 'wall'), box((-4.5, -13.6, -4.5), (9, 0.8, 9), 'rim'))
    handles = on(*[box((x, y, -0.65), (w, h, 1.3), tex) for side in (-1, 1) for x, y, w, h, tex in (
        ((4.0 if side > 0 else -7.0), -12.6, 3.0, 1.1, 'grip'), ((6.0 if side > 0 else -7.1), -11.6, 1.1, 3.4, 'bend'), ((3.3 if side > 0 else -6.6), -8.7, 3.3, 1.1, 'grip'))])
    # what stands out of the front: a star with a red stone
    star = on(box((-1.9, -11.9, -4.75), (3.8, 3.8, 0.7), 'star'))
    return {'slot': 'prop', 'density': 4, 'frames': 6, 'fps': 7, 'parts': [body, handles, star, *lit([{**body, 'boxes': [b for b in body['boxes'] if b['tex'] in ('bowl', 'wall')]}, star])]}


def paint_cup(s, t):
    def shine(q, f):
        """A streak of light that goes round it."""
        if not sides(f):
            return
        at = ('left', 'front', 'right', 'back').index(f) / 4 + 0.0
        x = ((t - at) % 1.0) * 4 * q.w * 1.1 - q.w * 0.4
        m = np.abs(q.x - x - (q.y - q.h / 2) * 0.5) < 0.42
        q.light(m & (q.a > 0), WARM, 0.75, alpha=0.8)
    gold = lambda v, seed, then=None: K.plate(GOLD, 0.6, v, seed=seed, line=0.4, tex=0.05, cell=2.4, then=then)  # noqa: E731

    def plate_(q, f):
        if f in ('front', 'back'):
            q.relief(q.rect(3.4, 0.3, 9.0, 1.22), GOLD, 0.66, 0.25, line=0.5)
            for x in (4.2, 5.2, 6.2, 7.2, 8.2):
                q.shade(q.rect(x - 0.28, 0.62, x + 0.28, 0.9), 0.55)
    s.box('plinth', all=K.plate(MARBLE, 0.4, 0.42, seed=31, line=0.4, tex=0.26, cell=2.6, then=plate_))
    s.box('step', all=K.plate(MARBLE, 0.4, 0.52, seed=32, line=0.4, tex=0.26, cell=2.6))
    for k_, v in (('foot', 0.58), ('stem', 0.5), ('ball', 0.7), ('under', 0.46)):
        s.box(k_, all=gold(v, 33))

    def flutes(q, f):
        if sides(f):
            for i in range(6):
                x = (i + 0.5) * q.w / 6
                q.relief(q.poly([(x - 0.42, q.h), (x - 0.5, 1.2), (x, 0.4), (x + 0.5, 1.2), (x + 0.42, q.h)]), GOLD, 0.66, 0.3, line=0.35)
            shine(q, f)

    def laurel(q, f):
        if sides(f):
            for i in range(5):   # leaves up both sides of the star
                for m in (1, -1):
                    x, y = q.w / 2 + m * (2.5 + 0.12 * i), 2.35 - i * 0.44
                    q.relief(q.ell(x, y, 0.55, 0.24, m * -38), GOLD, 0.82, 0.2, line=0.5)
            shine(q, f)
    s.box('bowl', all=gold(0.54, 34, flutes))
    s.box('wall', all=gold(0.62, 35, laurel))

    def mouth(q, f):
        if f == 'top':
            q.fill(q.rect(0.7, 0.7, q.w - 0.7, q.h - 0.7), GOLD, 0.12 + 0.1 * (q.y / q.h))
    s.box('rim', all=gold(0.78, 36, mouth))
    s.box('grip', all=gold(0.66, 37))
    s.box('bend', all=gold(0.6, 38))
    p = s.pic(3.8, 3.8, seed=39)
    p.relief(p.poly(star_pts(1.9, 2.0, 1.9, 0.86, 5)), GOLD, 0.9, 0.5, line=0.75)
    K.gem_pic(p, p.ell(1.9, 2.0, 0.72), CRIMSON, 0.6 + 0.12 * math.sin(t * math.tau), lit=True, halo=0.4)
    s.box('star', front=p, back=p.flip())


# ───────────────────────────── the glasses of „Wybuch” ─────────────────────────────
def shades():
    front = part('head', (0, 0, 0), box((-4.7, -5.2, -5.3), (9.4, 0.8, 0.7), 'brow'), *[box((x, -4.5, -5.25), (3.9, 1.9, 0.6), 'lens') for x in (-4.4, 0.5)], box((-0.6, -4.5, -5.2), (1.2, 0.6, 0.5), 'bridge'))
    ears = part('head', (0, 0, 0), *[box((x, -5.1, -4.7), (0.5, 0.7, 5.4), 'temple') for x in (-4.95, 4.45)], *[box((x, -5.0, 0.4), (0.5, 1.7, 0.7), 'tip') for x in (-4.95, 4.45)])
    return {'slot': 'prop', 'density': 4, 'frames': 6, 'fps': 6, 'parts': [front, ears, *lit([front])]}


def paint_shades(s, t):
    s.box('brow', all=K.plate(BLACK, 0.3, 0.5, seed=41, line=0.3, then=lambda q, f: q.relief(q.rect(0.4, 0.1, q.w - 0.4, 0.34), GOLD, 0.62, 0.12, line=0.0) if f == 'front' else None))

    def lens(w, h, f):
        q = s.pic(w, h, seed=42)
        q.fill(q.all, BLACK, 0.22 + (0.4 * (1 - q.y / h) if f == 'front' else 0.1), 0.25)
        if f == 'front':
            q.cut(~q.poly([(0, 0), (w, 0), (w, h * 0.55), (w - 0.6, h), (0.6, h), (0, h * 0.55)]))
            # the fire behind is seen in nothing – but the sky is, and a glint that runs over them
            x = -1.5 + ((t * 1.0) % 1) * 9
            q.light((np.abs(q.x - x + q.y * 0.6) < 0.34) & (q.a > 0), WARM, 0.8, alpha=0.9)
            q.light((np.abs(q.x - x - 0.9 + q.y * 0.6) < 0.14) & (q.a > 0), WARM, 0.6, alpha=0.6)
        return q
    s.box('lens', all=lens)
    s.box('bridge', all=K.plate(GOLD, 0.2, 0.55, seed=43, line=0.3))
    s.box('temple', all=K.plate(BLACK, 0.25, 0.46, seed=44, line=0.3, then=lambda q, f: q.relief(q.rect(0.5 if f == 'left' else q.w - 1.6, 0.15, 1.6 if f == 'left' else q.w - 0.5, 0.5), GOLD, 0.65, 0.12) if f in ('left', 'right') else None))
    s.box('tip', all=K.plate(BLACK, 0.25, 0.4, seed=45, line=0.3))


# ───────────────────────────── the table, the hat and the rabbit of „Magik” ─────────────────────────────
TABLE = (-4.8, -11.0)


def magic():
    x, z = TABLE
    root = lambda y, *b, **more: part('root', (x, y, z), *b, **more)  # noqa: E731
    cloth_ = root(24, box((-5.6, -9.6, -5.4), (11.2, 9.4, 10.8), 'cloth'), box((-6.0, -10.0, -5.8), (12, 0.8, 11.6), 'table'))
    fringe = root(24, box((-5.8, -0.9, -5.6), (11.6, 0.9, 11.2), 'fringe'))
    # the hat upside down, open: four walls and a floor, the brim round its mouth
    y, w, h = 14.0, 3.6, 5.6
    hat = root(y, box((-w, -h, -w), (2 * w, h, 0.7), 'hatside'), box((-w, -h, w - 0.7), (2 * w, h, 0.7), 'hatside'), box((-w, -h, -w + 0.7), (0.7, h, 2 * w - 1.4), 'hatend'), box((w - 0.7, -h, -w + 0.7), (0.7, h, 2 * w - 1.4), 'hatend'), box((-w + 0.7, -0.8, -w + 0.7), (2 * w - 1.4, 0.8, 2 * w - 1.4), 'floor'))
    band = root(y, box((-w - 0.15, -h + 0.2, -w - 0.15), (2 * w + 0.3, 1.3, 0.5), 'bandx'), box((-w - 0.15, -h + 0.2, w - 0.35), (2 * w + 0.3, 1.3, 0.5), 'bandx'), box((-w - 0.15, -h + 0.2, -w), (0.5, 1.3, 2 * w), 'bandz'), box((w - 0.35, -h + 0.2, -w), (0.5, 1.3, 2 * w), 'bandz'))
    b = w + 1.9
    brim = root(y - h, box((-b, -0.7, -b), (2 * b, 0.7, b - w + 0.6), 'brimx'), box((-b, -0.7, w - 0.6), (2 * b, 0.7, b - w + 0.6), 'brimx'), box((-b, -0.7, -w + 0.6), (b - w + 0.6, 0.7, 2 * w - 1.2), 'brimz'), box((w - 0.6, -0.7, -w + 0.6), (b - w + 0.6, 0.7, 2 * w - 1.2), 'brimz'))
    # the rabbit sits on the right hand: upright once that arm is up, head down in the hat before
    at, rot = (-1, 10.0, 0.4), [174, 0, 0]
    on = lambda *bs, **more: part('rightArm', at, *bs, rot=rot, **more)  # noqa: E731
    rabbit = [on(box((-2.1, -4.0, -2.2), (4.2, 4.0, 5.2), 'fur'), box((-1.7, -4.4, -2.7), (3.4, 3.0, 0.7), 'belly'), box((-0.9, -2.4, 2.8), (1.8, 1.8, 1.4), 'tail'), *[box((q, -1.0, -3.7), (1.5, 1.0, 2.4), 'paw') for q in (-2.2, 0.7)], *[box((q, -3.3, -3.2), (1.1, 1.9, 1.1), 'paw') for q in (-1.6, 0.5)]),
              on(box((-2.2, -7.9, -3.0), (4.4, 3.9, 4.2), 'face'), box((-1.2, -5.7, -3.7), (2.4, 1.4, 0.9), 'snout'))]
    a = math.radians(rot[0])
    for side in (-1, 1):
        up, d = -7.6, -0.3
        rabbit.append(part('rightArm', (at[0] + side * 1.1, round(at[1] + up * math.cos(a) - d * math.sin(a), 3), round(at[2] + up * math.sin(a) + d * math.cos(a), 3)), box((-0.8, -5.0, -0.4), (1.6, 5.0, 0.8), 'ear'), rot=[rot[0] - (6 if side < 0 else 22), 0, 9 * side]))
    return {'slot': 'prop', 'density': 4, 'parts': [cloth_, fringe, hat, band, brim, *rabbit, window(cloth_, 'cloth')]}


def paint_magic(s, t):
    def drape(w, h, f):
        q = s.pic(w, h, seed=51)
        K.cloth(q, q.all, VELVET, 0.44 + K.FACE_LIGHT.get(f, 0) * 0.8, seed=5)
        if sides(f):
            folds = np.sin(q.x / w * math.tau * 3.5 + 0.8 * np.sin(q.y * 0.5))
            q.shade(np.clip(-folds, 0, 1) * (0.25 + 0.75 * q.y / h), 0.6)
            q.shade(np.clip(folds, 0, 1) * 0.5 * (0.25 + 0.75 * q.y / h), 1.22)
            for x, y, size in ((0.17, 0.24, 1.0), (0.5, 0.36, 1.55), (0.84, 0.2, 0.75), (0.31, 0.56, 0.6), (0.71, 0.6, 0.85), (0.13, 0.74, 0.7), (0.47, 0.8, 0.65), (0.88, 0.8, 0.95)):
                q.light(q.poly(star_pts(x * w, y * (h - 0.9), size, size * 0.34, 4)), GILT if size > 0.8 else WARM, 0.55, halo=0.3)
        return q
    s.box('cloth', all=drape)
    s.box('table', all=K.plate(VELVET, 0.4, 0.6, seed=52, line=0.35, tex=0.12, then=lambda q, f: q.relief(q.rect(-1, 0.5, 99, 1), GOLD, 0.62, 0.15, line=0.3) if sides(f) else None))

    def tassels(w, h, f):
        q = s.pic(w, h, seed=53)
        if sides(f):
            for i in range(int(w / 0.5)):
                q.relief(q.rect(i * 0.5, 0, i * 0.5 + 0.38, h - 0.25 * (i % 2)), GOLD, 0.55 + 0.1 * (i % 3), 0.15, line=0.3)
        return q
    s.box('fringe', all=tassels)
    silk = lambda v, seed: K.plate(BLACK, 0.5, v, seed=seed, line=0.3, tex=0.08, sy=3.0, cell=1.6)  # noqa: E731

    def side(w, h, f):
        q = silk(0.46, 54)(w, h, f)
        if f in ('front', 'back', 'left', 'right') and w > 1:
            q.shade(np.exp(-((q.x - w * 0.3) / 0.7) ** 2) * 0.9, 1.22)
        return q
    for k_ in ('hatside', 'hatend'):
        s.box(k_, all=side)
    s.box('floor', all=K.plate(CRIMSON, 0.4, 0.3, seed=55))
    for k_ in ('bandx', 'bandz'):
        s.box(k_, all=K.plate(CRIMSON, 0.3, 0.6, seed=56, line=0.4))
    for k_ in ('brimx', 'brimz'):
        s.box(k_, all=silk(0.62, 57))

    def coat(w, h, f):
        q = s.pic(w, h, seed=58)
        q.fill(q.all, WHITE, 0.72 + K.FACE_LIGHT[f] * 0.7 + (q.noise(1.6, 3, 2) - 0.5) * 0.16, 0.3)
        q.shade(q.all * np.clip((q.y / h - 0.6) * 0.6, 0, 1), 0.7)
        return q
    for k_ in ('fur', 'belly', 'tail', 'paw', 'snout'):
        s.box(k_, all=coat)

    def face(w, h, f):
        q = coat(w, h, f)
        if f == 'front':
            for x in (0.95, 3.45):   # round dark eyes with a spark
                q.put(q.ell(x, 1.65, 0.55, 0.68), '#2a1420')
                q.put(q.rect(x - 0.35, 1.05, x + 0.0, 1.45), '#ffffff')
            for x in (0.75, 3.65):
                q.put(q.ell(x, 2.75, 0.5, 0.28), '#ffb6c4', 0.7)
        return q
    s.box('face', all=face)

    def nose(w, h, f):
        q = coat(w, h, f)
        if f == 'front':
            q.put(q.rect(0.8, 0.1, 1.6, 0.55), '#e8728a')
            q.put(q.rect(1.05, 0.55, 1.35, 1.3), '#b8a0a8')
        return q
    s.box('snout', all=nose)

    def ear(w, h, f):
        q = coat(w, h, f)
        if f == 'front':
            q.fill(q.poly([(0.4, h), (0.35, 1.2), (0.8, 0.5), (1.25, 1.2), (1.2, h)]), PINK, 0.75 - 0.3 * q.y / h)
        return q
    s.box('ear', all=ear)


MADE = {'djdesk': (desk, paint_desk), 'purse': (purse, paint_purse), 'goldcup': (cup, paint_cup), 'shades': (shades, paint_shades), 'magichat': (magic, paint_magic)}


def items(season):
    """→ { id: item } in the shape of gen_season's things; `season` is that module."""
    global box, part, lit
    box, part, lit = season.box, season.part, season.lit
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
    """Only the props: their textures, and their places at the end of the mod's cosmetics.json – where the whole generator puts them."""
    sys.dont_write_bytecode = True
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import gen_cosmetics as g
    season = g.SEASON
    season.load(g)
    if not set(MADE) <= set(season.PROPS):
        install(season)
    out, textures = [], os.path.join(g.MOD, 'textures', 'cosmetics')
    for iid in MADE:
        g.painted_like_a_season(iid, season.PROPS[iid], iid, textures, None, out, [])
    path = os.path.join(g.MOD, 'cosmetics.json')
    with open(path, encoding='utf-8') as f:
        data = json.load(f)
    data['items'] = [i for i in data['items'] if i['id'] not in MADE] + out
    with open(path, 'w', encoding='utf-8') as f:
        g.dump_models(data, f)
    print(f'{len(out)} props → {path}')


if __name__ == '__main__':
    main()
