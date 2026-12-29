#!/usr/bin/env python3
"""The wardrobe of Hammer Client 3.1 – a part of gen_cosmetics.py (run that one; this file only holds the new things).

Clothes drawn over the skin (slots `shirt`, `pants`, `shoes`), things on the back (`back`) and the face (`face`), auras
round the player (`aura`), more pets and more hats. Everything is boxes on the player's bones like the other cosmetics:
    body                – pivot at the neck: x -4…4, y 0…12 (down), z -2…2 (-z is the chest)
    rightArm / leftArm  – pivot at the shoulder: the arm hangs 12 pixels down (a wide arm is 4 pixels, a slim one 3:
                          a sleeve has one box for each, marked `arms`: 'wide' | 'slim')
    rightLeg / leftLeg  – pivot at the hip, the foot 12 pixels down
    head                – pivot at the neck, the head above it (y -8…0)
    root                – the model itself: y 24 is the ground under the feet
Clothes are a thin shell round a body part (`inflate`): 0.32 trousers, 0.42 shirts, 0.47 shoes – over the skin's own
second layer (0.25), under armour (0.5 and 1.0). Their textures have two texture pixels per model pixel.
gen_cosmetics.py calls install() with itself (its helpers are used here), then items() and paint().
"""
import colorsys
import math

from PIL import Image, ImageDraw, ImageFilter

G = None  # gen_cosmetics, set by install()
MORE = None  # gen_wardrobe2, set by install()
SHIRT_GROW, PANTS_GROW, SHOE_GROW = 0.42, 0.32, 0.47


def install(g):
    global G, MORE
    G = g
    import gen_wardrobe2  # noqa: E402 – the things added later (it uses this file's helpers)
    MORE = gen_wardrobe2
    WINGS.update(MORE.WINGS)
    WING_STYLES.update(MORE.WING_STYLES)
    HALOS.update(MORE.HALOS)
    HALO_NAMES.update(MORE.HALO_NAMES)
    HALO_SPIN.update(MORE.HALO_SPIN)
    HALO_SPARKS.update(MORE.HALO_SPARKS)
    TRAILS.update(MORE.TRAILS)


def box(origin, size, tex=None, inflate=0.0, mirror=False):
    return {'origin': list(origin), 'size': list(size), 'tex': tex, 'inflate': inflate, 'mirror': mirror}


# ───────────────────────────── colours ─────────────────────────────
def tone(c, f):
    return tuple(max(0, min(255, round(v * f))) for v in c[:3])


def mix(a, b, t):
    t = max(0.0, min(1.0, t))
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))


def hsh(*n):
    """A fixed „random” number 0…1 for a pixel."""
    v = 0x9E3779B1
    for k in n:
        v = ((v ^ (int(k) & 0xFFFFFFFF)) * 0x85EBCA6B) & 0xFFFFFFFF
        v ^= v >> 13
    v = (v * 0xC2B2AE35) & 0xFFFFFFFF
    return ((v ^ (v >> 16)) & 0xFFFF) / 65535.0


def raw(c, a=255):
    """A colour that is not shaded (a light, a print's brightest pixel)."""
    return (c[0], c[1], c[2], a)


WHITE, BLACK = (246, 246, 244), (26, 24, 30)
GOLD, GOLD_L, GOLD_D = (246, 190, 60), (255, 232, 140), (186, 126, 24)
SKIN_SHADOW = (20, 16, 22)

# ───────────────────────────── clothes ─────────────────────────────
FACES = ('top', 'bottom', 'right', 'front', 'left', 'back')
LIGHT = {'front': 1.0, 'back': 0.93, 'left': 0.86, 'right': 0.86, 'top': 1.1, 'bottom': 0.66}


class At:
    """One texture pixel of a garment, as a design sees it: kind ('torso', 'arm', 'leg', 'hips' or the box's own
    name), side ('R' | 'L' | ''), face, x / y in texture pixels of that face (w × h), and round the part: `ring` –
    0…1 round the body starting at the middle of the front and going to the wearer's left."""

    def __init__(self, key, face, x, y, w, h, size, k):
        self.key, self.face, self.x, self.y, self.w, self.h = key, face, x, y, w, h
        self.kind = {'torso': 'torso', 'armR': 'arm', 'armL': 'arm', 'armRs': 'arm', 'armLs': 'arm', 'legR': 'leg', 'legL': 'leg', 'hips': 'hips', 'cuffs': 'cuff'}.get(key, key)
        self.side = 'R' if key in ('armR', 'armRs', 'legR') else 'L' if key in ('armL', 'armLs', 'legL') else ''
        self.k = k
        # model pixels from the top of the part and from the wearer's right
        self.my = y / k
        self.mx = x / k
        self.wide, self.deep = size[0] * k, size[2] * k
        self.mid = abs(x + 0.5 - w / 2)  # how far from the middle of this face (texture pixels)
        # a mirror, so both arms / legs get the same picture: on the front and the back 0 is the outer edge of the
        # limb, on its sides 0 is the edge at the back
        if face == 'front':
            self.out = (w - 1 - x) if self.side == 'L' else x
        elif face == 'back':
            self.out = (w - 1 - x) if self.side == 'R' else x
        elif face == 'left':
            self.out = w - 1 - x
        else:
            self.out = x

    def edge(self, n=1):
        return self.x < n or self.x >= self.w - n


def garment(px, areas, k, design, seed=1, light=True):
    """Paints every box of a garment: design(At) → None (the skin shows), (r, g, b) – shaded by where it is: light from
    above, the sides and the back darker, a little grain – or (r, g, b, a): taken as it is."""
    for key, area in areas.items():
        fns = {}
        for face in FACES:
            def fn(x, y, w, h, key=key, face=face, size=area['size']):
                c = design(At(key, face, x, y, w, h, size, k))
                if c is None or len(c) == 4 or not light:
                    return c
                f = LIGHT[face]
                if face not in ('top', 'bottom'):
                    f *= 1.07 - 0.17 * y / max(1, h - 1)
                f *= 0.975 + 0.05 * hsh(x, y, seed, len(key))
                return tone(c, f)
            fns[face] = fn
        G.paint_box(px, area, k, fns)


def shirt_parts(extra=(), grow=SHIRT_GROW, sleeves=True, glow=False):
    """The shell of a shirt: the torso and both arms (wide and slim). extra: more parts (a hood, a collar…)."""
    more = {'glow': True} if glow else {}
    parts = [{'bone': 'body', 'pivot': [0, 0, 0], 'boxes': [box((-4, 0, -2), (8, 12, 4), 'torso', inflate=grow)], **more}]
    if sleeves:
        parts += [
            {'bone': 'rightArm', 'pivot': [0, 0, 0], 'arms': 'wide', 'boxes': [box((-3, -2, -2), (4, 12, 4), 'armR', inflate=grow)], **more},
            {'bone': 'leftArm', 'pivot': [0, 0, 0], 'arms': 'wide', 'boxes': [box((-1, -2, -2), (4, 12, 4), 'armL', inflate=grow)], **more},
            {'bone': 'rightArm', 'pivot': [0, 0, 0], 'arms': 'slim', 'boxes': [box((-2, -2, -2), (3, 12, 4), 'armRs', inflate=grow)], **more},
            {'bone': 'leftArm', 'pivot': [0, 0, 0], 'arms': 'slim', 'boxes': [box((-1, -2, -2), (3, 12, 4), 'armLs', inflate=grow)], **more},
        ]
    return parts + list(extra)


def pants_parts(extra=(), grow=PANTS_GROW, glow=False):
    """The shell of trousers: the hips and both legs. The left leg is a hair bigger than the right one and the hips a
    hair bigger again – where two shells meet, one is always in front (nothing flickers)."""
    more = {'glow': True} if glow else {}
    return [
        {'bone': 'body', 'pivot': [0, 0, 0], 'boxes': [box((-4, 9, -2), (8, 3, 4), 'hips', inflate=round(grow + 0.04, 3))], **more},
        {'bone': 'rightLeg', 'pivot': [0, 0, 0], 'boxes': [box((-2, 0, -2), (4, 12, 4), 'legR', inflate=grow)], **more},
        {'bone': 'leftLeg', 'pivot': [0, 0, 0], 'boxes': [box((-2, 0, -2), (4, 12, 4), 'legL', inflate=round(grow + 0.02, 3))], **more},
    ] + list(extra)


def shoe_parts(high=4, toe=True, extra=()):
    """Both shoes: `high` pixels up the leg, a toe cap sticking out in front (not while boots are worn)."""
    parts = []
    for bone, more in (('rightLeg', 0), ('leftLeg', 0.02)):
        parts.append({'bone': bone, 'pivot': [0, 0, 0], 'boxes': [box((-2, 12 - high, -2), (4, high, 4), 'shoe', inflate=SHOE_GROW + more)]})
        if toe:
            parts.append({'bone': bone, 'pivot': [0, 0, 0], 'hide': 'feet', 'boxes': [box((-2, 10, -3), (4, 2, 1), 'toe', inflate=SHOE_GROW + more)]})
    return parts + list(extra)


def both_legs(make):
    """The same extra piece on each leg: make(bone, sign) → part (sign: -1 the right leg, 1 the left one)."""
    return [make('rightLeg', -1), make('leftLeg', 1)]


HOOD = {'bone': 'body', 'pivot': [0, 0, 0], 'hide': 'chest', 'boxes': [box((-3.5, -0.7, 1.7), (7, 4, 2), 'hood', inflate=0.3)]}


def cuffs(a, long=19, hem=3):
    """Where a long sleeve ends (texture rows): True in the cuff's rows; None rows (the hand) are left to the caller."""
    return long - hem <= a.y < long


def hammer_stamp(tint, shade, n=16):
    """The logo's hammer (its 16-pixel drawing, cut to what is painted) as a little picture → ({(x, y): rgb}, size)."""
    mark = G.logo_mark(16, tint, shade)
    return {(x, y): mark.getpixel((x, y))[:3] for y in range(mark.height) for x in range(mark.width) if mark.getpixel((x, y))[3]}, mark.size


TINY_HAMMER = ['.##.', '####', '####', '.#..', '.#..', '.#..']


def stamp_at(a, picture, size, cx, cy):
    """A pixel of a little picture laid with its middle at (cx, cy) of the face – or None."""
    return picture.get((a.x - (cx - size[0] // 2), a.y - (cy - size[1] // 2)))


DIGITS = {'1': ['.#.', '##.', '.#.', '.#.', '###'], '0': ['###', '#.#', '#.#', '#.#', '###'], '7': ['###', '..#', '.#.', '.#.', '.#.'], '9': ['###', '#.#', '###', '..#', '###']}


def text_at(a, text, cx, cy, scale=1):
    """Is this pixel on the digits `text` laid with their middle at (cx, cy)?"""
    width = (len(text) * 4 - 1) * scale
    x, y = a.x - (cx - width // 2), a.y - (cy - (5 * scale) // 2)
    if x < 0 or y < 0 or y >= 5 * scale or x >= width:
        return False
    col, row = x // scale, y // scale
    if col % 4 == 3:
        return False
    return DIGITS[text[col // 4]][row][col % 4] == '#'


def design_shirt(iid):
    """The picture of each shirt: a function of the pixel (At)."""
    if iid == 'hoodie':
        base, dark, light, rib = (232, 122, 36), (188, 88, 20), (250, 158, 70), (170, 76, 16)
        mark, msize = hammer_stamp((255, 226, 120), (150, 70, 10))

        def d(a):
            if a.face == 'bottom':
                return None
            if a.kind == 'hood':
                if a.face == 'top':
                    return light
                return dark if a.y >= a.h - 2 or (a.face == 'back' and a.mid < 1) else base
            if a.kind == 'arm':
                if a.y >= 20:
                    return None
                if a.y >= 17:
                    return rib if a.x % 2 else tone(rib, 1.15)  # ribbed cuff
                return light if a.face == 'top' else dark if (a.y + a.out) % 9 == 8 and a.face in ('left', 'right') else base
            # torso
            if a.face == 'top':
                return light
            if a.y >= 21:
                return rib if a.x % 2 else tone(rib, 1.15)  # ribbed hem
            if a.face == 'front':
                m = stamp_at(a, mark, msize, 8, 8)
                if m and a.y < 14:
                    return raw(m)
                if a.y < 6 and a.x in (6, 9):  # drawstrings with metal ends
                    return raw((236, 236, 230)) if a.y < 5 else raw((150, 150, 158))
                if a.y < 3 and 5 <= a.x <= 10:
                    return dark  # the neck's opening under the hood
                if 14 <= a.y <= 20 and 3 <= a.x <= 12:  # kangaroo pocket
                    if a.y == 14 or a.x in (3, 12):
                        return dark
                    if (a.x in (4, 11)) and a.y <= 17:
                        return tone(dark, 0.8)  # the openings for the hands
                    return tone(base, 0.96)
            if a.face == 'back' and a.y < 5 and 3 <= a.x <= 12:
                return dark  # the shadow under the hood
            return base
        return d
    if iid == 'suit':
        cloth, cloth_d, cloth_l, shirt, tie, tie_d = (38, 40, 52), (24, 26, 36), (62, 66, 82), (240, 240, 244), (176, 28, 40), (120, 14, 26)

        def d(a):
            if a.face == 'bottom':
                return None
            if a.kind == 'arm':
                if a.y >= 21:
                    return None
                if a.y >= 19:
                    return shirt  # the shirt's cuff
                if a.y == 17 and a.face in ('left', 'right') and a.out in (1, 3):
                    return raw((70, 74, 92))  # sleeve buttons
                return cloth_l if a.face == 'top' else cloth
            if a.face == 'front':
                v = max(0, 7 - a.y * 0.55)  # the V of the jacket: wide at the neck, closing at the belly
                if a.mid < v:
                    if a.mid < 1.2 and a.y < 13:
                        return tie_d if (a.y // 2) % 3 == 2 and a.y > 2 else tie  # the tie with its knot
                    if a.y < 2 and a.mid < 3:
                        return tone(shirt, 0.9)  # collar
                    return shirt
                if a.mid < v + 2.2 and a.y < 13:
                    return cloth_l  # lapels
                if a.y in (15, 18) and a.x == 8:
                    return raw((90, 94, 112))  # buttons
                if a.y == 6 and 11 <= a.x <= 13:
                    return raw((230, 60, 70))  # pocket square
                if a.y == 16 and (2 <= a.x <= 5 or 10 <= a.x <= 13):
                    return cloth_d  # pockets
                if a.x == 7 and a.y > 13:
                    return cloth_d  # where the jacket closes
            if a.face == 'back' and a.x in (7, 8) and a.y > 14:
                return cloth_d  # the vent
            return cloth_l if a.face == 'top' else cloth
        return d
    if iid == 'leather':
        hide, hide_l, hide_d, steel, tee = (58, 40, 34), (92, 66, 54), (36, 24, 22), (196, 200, 210), (232, 228, 220)

        def d(a):
            if a.face == 'bottom':
                return None
            crease = hsh(a.x // 2, a.y // 3, 7) > 0.82
            if a.kind == 'collar':
                return hide_l if a.face == 'top' or a.y == 0 else hide
            if a.kind == 'arm':
                if a.y >= 20:
                    return None
                if a.y in (18, 19):
                    return hide_d
                if a.face in ('left', 'right') and a.out == a.w - 2 and 12 <= a.y <= 17:
                    return raw(steel)  # the zip on the cuff
                if a.face == 'top':
                    return hide_l
                if a.y in (1, 2) and a.face in ('front', 'back'):
                    return hide_d if a.y == 2 else raw(steel) if a.x % 3 == 1 else hide_l  # studded shoulder strap
                return hide_l if crease else hide
            if a.face == 'top':
                return hide_l
            if a.y >= 21:
                return hide_d if a.y > 21 else raw(steel) if a.x % 4 == 1 else hide_d  # belt with studs
            if a.face == 'front':
                if a.y < 5 and a.mid < 3 - a.y * 0.5:
                    return tee  # the T-shirt under it
                zipx = 9 - a.y * 0.14  # the zip runs off the middle, like a biker jacket's
                if abs(a.x - zipx) < 0.6:
                    return raw(steel)
                if a.y < 9 and abs(a.x - zipx) < 3.4 - a.y * 0.25:
                    return hide_l if (a.x + a.y) % 5 else raw(steel)  # lapels with a stud
                if a.y in (13, 14) and (1 <= a.x <= 4):
                    return raw(steel) if a.y == 13 else hide_d  # zipped pocket
                if a.y in (15, 16) and (11 <= a.x <= 14):
                    return raw(steel) if a.y == 15 else hide_d
            if a.face == 'back' and 6 <= a.y <= 15 and 3 <= a.x <= 12:
                # a pair of wings stitched on the back
                if a.y - 6 == abs(a.x - 7.5) // 1 or (a.y == 10 and abs(a.x - 7.5) > 1):
                    return hide_l
            return hide_l if crease else hide
        return d
    if iid == 'tracksuit':
        blue, blue_d, blue_l, white = (30, 84, 200), (18, 54, 140), (70, 130, 240), (246, 246, 250)

        def d(a):
            if a.face == 'bottom':
                return None
            if a.kind == 'collar':
                return white if a.y == 0 else blue
            if a.kind == 'arm':
                if a.y >= 20:
                    return None
                if a.y >= 18:
                    return white if a.y == 18 else blue_d  # cuff
                if a.face in ('left', 'right') and a.w >= 8 and a.out in (2, 4, 6):
                    return white  # three stripes down the outside of the sleeve
                return blue_l if a.face == 'top' else blue
            if a.face == 'top':
                return blue_l
            if a.y >= 21:
                return blue_d if a.y > 21 else white
            if a.face == 'front':
                if a.x in (7, 8):
                    return raw((220, 224, 232)) if a.x == 7 else blue_d  # zip
                if 5 <= a.y <= 7 and 10 <= a.x <= 13:
                    return white if (a.x - 10 + a.y) % 2 == 0 else blue  # a small crest
                if a.y == 15 and (2 <= a.x <= 5 or 10 <= a.x <= 13):
                    return blue_d
            if a.face in ('left', 'right') and a.x in (2, 4, 6) and a.y < 21:
                return white  # the stripes go on down the sides
            if a.face == 'back' and 4 <= a.y <= 5 and 2 <= a.x <= 13:
                return white  # a stripe across the shoulders
            return blue
        return d
    if iid == 'kimono':
        silk, silk_d, red, red_d, gold = (244, 240, 232), (214, 206, 196), (190, 34, 44), (130, 18, 30), GOLD

        def blossom(a, seed):
            h1 = hsh(a.x // 4, a.y // 4, seed)
            if h1 > 0.72 and (a.x % 4, a.y % 4) in ((1, 1), (2, 1), (1, 2), (2, 2), (0, 1), (3, 2), (1, 0), (2, 3)):
                return (246, 150, 170) if (a.x % 4, a.y % 4) in ((1, 1), (2, 2)) else (252, 196, 206)
            return None

        def d(a):
            if a.face == 'bottom':
                return None
            if a.kind == 'cuff':  # the wide ends of the sleeves
                if a.face == 'top':
                    return None
                return red if a.y >= a.h - 2 else blossom(a, 5) or silk
            if a.kind == 'arm':
                if a.y >= 16:
                    return None
                return blossom(a, 3) or (silk_d if a.face == 'top' else silk)
            if a.face == 'top':
                return silk
            if 14 <= a.y <= 19:  # the sash, with a golden cord
                if a.y in (16, 17):
                    return gold if a.face != 'front' or a.mid > 1.5 else GOLD_L
                return red_d if a.y in (14, 19) else red
            if a.face == 'front':
                # the left side folds over the right: a diagonal red hem from the neck to the sash
                edge = 12 - a.y * 0.75
                if a.y < 14 and abs(a.x - edge) < 1.1:
                    return red
                if a.y < 14 and a.x > edge and a.x < 16 - (12 - a.y * 0.75) + 4 and a.x - edge < 1.2:
                    return red
                if a.y < 4 and a.x < edge and a.x > 4 + a.y:
                    return (236, 196, 170, 255) if False else silk_d
            if a.y >= 20:
                return blossom(a, 9) or silk
            return blossom(a, 1) or silk
        return d
    if iid == 'spacesuit':
        white, grey, grey_d, orange, blue, glass = (238, 240, 246), (176, 182, 196), (110, 116, 132), (240, 120, 30), (44, 90, 200), (120, 220, 255)

        def d(a):
            if a.face == 'bottom':
                return None
            if a.kind == 'pack':  # the control box on the chest
                if a.face == 'front':
                    if (a.x, a.y) in ((1, 1), (2, 1)):
                        return raw((90, 240, 120))
                    if (a.x, a.y) in ((5, 1), (6, 1)):
                        return raw((250, 70, 60))
                    if a.y in (3, 4) and 1 <= a.x <= 6:
                        return raw(glass) if (a.x + a.y) % 2 else raw((60, 140, 200))
                    return grey_d if a.edge() or a.y in (0, a.h - 1) else grey
                return grey_d if a.face != 'top' else grey
            if a.kind == 'ring':  # the neck ring the helmet locks onto
                return grey if a.y == 0 or a.face == 'top' else grey_d
            if a.kind == 'arm':
                if a.y >= 22:
                    return None
                if a.y >= 18:
                    return grey_d if a.y in (18, 21) else grey  # the glove's ring
                if a.y in (5, 6):
                    return orange  # mission stripe
                if a.y in (11, 12) and a.face in ('front', 'back'):
                    return grey  # the elbow's folds
                if a.face in ('left', 'right') and 8 <= a.y <= 9 and 2 <= a.out <= 5:
                    return blue
                return white
            if a.face == 'top':
                return white
            if a.y >= 21:
                return grey_d if a.y in (21, 23) else grey
            if a.face == 'front':
                if a.y in (16, 17):
                    return grey  # hose ring
                if 2 <= a.y <= 4 and 11 <= a.x <= 13:
                    return raw(GOLD) if (a.x, a.y) == (12, 3) else blue  # the mission patch: a star
            if a.face == 'back' and 2 <= a.y <= 14 and 3 <= a.x <= 12:
                return grey_d if a.x in (3, 12) or a.y in (2, 14) else orange if a.y in (5, 6) else grey  # life support
            if a.x % 8 == 0 and a.face in ('left', 'right'):
                return grey
            return white
        return d
    if iid == 'xmassweater':
        red, red_d, green, white, brown = (186, 28, 36), (140, 16, 28), (30, 130, 70), (248, 246, 240), (130, 84, 48)
        deer = ['#.....#', '##...##', '.#...#.', '.#####.', '..###..', '.#####.', '.##o##.', '..###..', '...r...']

        def knit(a, c):
            return tone(c, 0.93) if (a.x + a.y) % 2 else c  # the knit's stitches

        def band(a, y):
            """A row of the pattern round the whole sweater."""
            if y in (0, 6):
                return white
            if y == 3:
                return white if a.x % 4 == 1 else green if a.x % 4 == 3 else None  # snowflakes and dots
            if y in (2, 4):
                return white if a.x % 4 in (0, 2) else None
            if y in (1, 5):
                return green if a.x % 2 else None
            return None

        def d(a):
            if a.face == 'bottom':
                return None
            if a.kind == 'arm':
                if a.y >= 20:
                    return None
                if a.y >= 17:
                    return knit(a, green if a.x % 2 else tone(green, 0.8))
                if a.face == 'top':
                    return red
                if 5 <= a.y <= 11:
                    return knit(a, band(a, a.y - 5) or red)
                return knit(a, red)
            if a.face == 'top':
                return red
            if a.y >= 21:
                return knit(a, green if a.x % 2 else tone(green, 0.8))
            if a.y < 2:
                return knit(a, green if a.x % 2 else tone(green, 0.8))  # the neck's ribbing
            if a.face == 'front' and 8 <= a.y <= 16 and 4 <= a.x <= 10:
                ch = deer[a.y - 8][a.x - 4]
                if ch == '#':
                    return knit(a, brown)
                if ch == 'o':
                    return raw((30, 22, 20))
                if ch == 'r':
                    return raw((255, 60, 50))  # the red nose
            if 2 <= a.y <= 7 and band(a, a.y - 2) and a.y != 2:
                return knit(a, band(a, a.y - 2))
            if 17 <= a.y <= 20 and a.face != 'front':
                return knit(a, white if (a.x + a.y) % 4 == 0 else red)
            if a.y in (18, 19):
                return knit(a, white if a.x % 4 == (0 if a.y == 18 else 2) else red)
            return knit(a, red_d if hsh(a.x, a.y, 4) > 0.94 else red)
        return d
    if iid == 'tshirt':
        white, grey, navy = (244, 244, 246), (214, 216, 224), (30, 40, 80)
        heart = ['.##.##.', '#######', '#######', '.#####.', '..###..', '...#...']

        def d(a):
            if a.face == 'bottom':
                return None
            if a.kind == 'arm':
                if a.y >= 9:
                    return None
                return navy if a.y == 8 else grey if a.face == 'top' else white  # a short sleeve with a dark hem
            if a.face == 'top':
                return white
            if a.y >= 22:
                return None
            if a.face == 'front':
                if a.y < 3 and a.mid < 3.2 - a.y:
                    return None  # the neck
                if a.y < 4 and a.mid < 4.2 - a.y:
                    return navy
                if 7 <= a.y <= 12 and 4 <= a.x <= 10 and heart[a.y - 7][a.x - 4] == '#':
                    return raw((236, 52, 78)) if not ((a.x, a.y) == (5, 8)) else raw((255, 170, 186))  # a pixel heart
            if a.face == 'back' and a.y < 2 and a.mid < 3:
                return navy
            return grey if a.y == 21 else white
        return d
    if iid == 'jersey':
        a1, a2, trim, num = (222, 34, 44), (250, 250, 250), (20, 30, 90), (250, 250, 250)

        def d(a):
            if a.face == 'bottom':
                return None
            if a.kind == 'arm':
                if a.y >= 9:
                    return None
                return trim if a.y >= 7 else a1
            if a.face == 'top':
                return a1
            if a.y >= 22:
                return None
            if a.face == 'front':
                if a.y < 3 and a.mid < 3.2 - a.y:
                    return None
                if a.y < 4 and a.mid < 4.2 - a.y:
                    return trim
                if 5 <= a.y <= 7 and 10 <= a.x <= 12:
                    return raw(GOLD) if (a.x + a.y) % 2 == 0 else trim  # the club's badge
                if text_at(a, '10', 5, 7):
                    return raw(num)
            if a.face == 'back':
                if a.y < 2 and a.mid < 3:
                    return trim
                if text_at(a, '10', 8, 11, 2):
                    return raw(num)  # the number, big
            stripe = (a.x // 2) % 2 if a.face in ('front', 'back') else (a.x // 2 + 1) % 2
            c = a1 if stripe else a2
            return trim if a.y == 21 else c
        return d
    if iid == 'neonvest':
        dark, dark_l, dark_d = (30, 32, 44), (52, 56, 74), (16, 18, 26)

        def d(a):
            if a.face == 'bottom':
                return None
            if a.kind == 'arm':
                if a.y >= 20:
                    return None
                if a.y >= 18:
                    return dark_d
                return dark_l if a.face == 'top' or (a.y % 6 == 5) else dark
            if a.face == 'top':
                return dark_l
            if a.face == 'front':
                if a.x in (7, 8):
                    return dark_d
                if a.y in (5, 6, 14, 15) and (1 <= a.x <= 5 or 10 <= a.x <= 14):
                    return dark_l  # pouches
            return dark_d if a.y >= 22 else dark
        return d
    if iid == 'flannel':
        red, black, tee, cream = (190, 36, 40), (30, 26, 30), (232, 230, 224), (240, 226, 200)

        def plaid(a):
            h1, v1 = (a.y // 2) % 3 == 0, ((a.x + (2 if a.face in ('left', 'right') else 0)) // 2) % 3 == 0
            if h1 and v1:
                return black
            if h1 or v1:
                return mix(red, black, 0.55)
            if a.y % 6 == 3 or a.x % 6 == 3:
                return mix(red, cream, 0.25)
            return red

        def d(a):
            if a.face == 'bottom':
                return None
            if a.kind == 'collar':
                return plaid(a)
            if a.kind == 'arm':
                if a.y >= 14:
                    return None  # sleeves rolled up to the elbow
                return mix(red, black, 0.6) if a.y >= 12 else plaid(a)
            if a.face == 'front':
                if a.mid < 1.6 + max(0, 3 - a.y * 0.6):
                    return tee  # worn open over a T-shirt
                if a.mid < 2.6 + max(0, 3 - a.y * 0.6):
                    return mix(red, black, 0.6)
                if a.y == 8 and (a.x in (2, 3, 4) or a.x in (11, 12, 13)):
                    return black  # chest pockets
            return plaid(a)
        return d
    if iid == 'puffer':
        base, light, dark, zipc, lining = (40, 120, 110), (80, 170, 150), (22, 80, 76), (230, 232, 236), (240, 150, 40)

        def d(a):
            if a.face == 'bottom':
                return None
            if a.kind == 'collar':
                return lining if a.face == 'top' else light if a.y == 0 else base
            if a.kind == 'arm':
                if a.y >= 20:
                    return None
                if a.y >= 18:
                    return dark
                q = a.y % 6
                return dark if q == 5 else light if q == 0 or a.face == 'top' else base
            if a.face == 'top':
                return light
            q = a.y % 6
            if a.face == 'front' and a.x in (7, 8):
                return raw(zipc) if a.x == 7 else dark
            if a.y >= 22:
                return dark
            return dark if q == 5 else light if q == 0 else base
        return d
    raise KeyError(iid)


def design_neon(colour, lines):
    """Lines of light on dark clothes: lines(At) → True where it glows."""
    def d(a):
        if a.face == 'bottom':
            return None
        return raw(colour(a)) if lines(a) else None
    return d


def neon_colour(a):
    t = (a.y / max(1, a.h - 1) + (0.5 if a.kind == 'arm' else 0)) % 1
    return mix((60, 240, 255), (255, 60, 220), t)


def neon_shirt_lines(a):
    if a.kind == 'arm':
        return a.y < 18 and ((a.face in ('left', 'right') and a.out == a.w // 2) or a.y == 3)
    if a.face == 'front':
        return (a.y == 2 and 2 <= a.x <= 13) or (a.x in (2, 13) and 2 <= a.y <= 19) or (a.y == 19 and (a.x <= 5 or a.x >= 10)) or (abs(a.x - 7.5) == (a.y - 7) * 0.5 + 0.5 and 7 <= a.y <= 12)
    if a.face == 'back':
        return (a.y in (3, 18) and 3 <= a.x <= 12) or (a.x in (7, 8) and 3 <= a.y <= 18) or (abs(a.x - 7.5) == 3.5 and 7 <= a.y <= 14)
    return a.face in ('left', 'right') and a.x == a.w // 2 and 4 <= a.y <= 19


def neon_pants_lines(a):
    if a.kind == 'hips':
        return a.y == 1
    if a.kind == 'leg':
        return a.y < 21 and ((a.face in ('left', 'right') and a.out == a.w // 2) or (a.y in (9, 10) and a.face == 'front' and 1 <= a.x <= 6 and (a.x + a.y) % 2 == 0) or (a.y == 18 and a.face != 'top'))
    return False


def design_pants(iid):
    if iid == 'jeans':
        denim, denim_d, denim_l, stitch, belt = (58, 96, 160), (38, 66, 120), (96, 136, 196), (220, 170, 80), (90, 56, 30)

        def d(a):
            if a.face == 'bottom':
                return None
            weave = denim_l if hsh(a.x, a.y // 2, 3) > 0.86 else denim
            if a.kind == 'hips':
                if a.y < 2:
                    if a.face == 'front' and a.mid < 1.2:
                        return raw(GOLD)  # buckle
                    return belt if a.x % 5 else tone(denim_d, 0.9)  # the belt in its loops
                if a.face == 'front' and a.x in (7, 8):
                    return denim_d  # the fly
                if a.face == 'back' and a.y == 3 and (2 <= a.x <= 5 or 10 <= a.x <= 13):
                    return stitch
                return weave
            if a.kind == 'leg':
                if a.y >= 22:
                    return None
                if a.y == 21:
                    return denim_l  # turned-up hem
                if a.face in ('left', 'right') and a.out == a.w // 2:
                    return stitch if a.y % 2 else denim_d  # the outside seam
                if a.face == 'front' and a.y < 4 and a.out == 5 - a.y:
                    return stitch  # the front pocket's curve
                if a.face == 'back' and 1 <= a.y <= 5 and 2 <= a.x <= 5:
                    return stitch if a.y in (1, 5) or a.x in (2, 5) else weave  # the back pocket
                if a.face == 'front' and 9 <= a.y <= 13 and 2 <= a.x <= 5:
                    return denim_l  # worn knees
                return weave
            return weave
        return d
    if iid == 'joggers':
        grey, grey_d, grey_l, white, cord = (128, 132, 142), (92, 96, 108), (164, 168, 178), (244, 244, 246), (236, 236, 230)

        def d(a):
            if a.face == 'bottom':
                return None
            melange = grey_l if hsh(a.x, a.y, 11) > 0.8 else grey
            if a.kind == 'hips':
                if a.y < 2:
                    if a.face == 'front' and a.x in (6, 9):
                        return raw(cord)
                    return grey_d if a.x % 2 else tone(grey_d, 1.12)  # elastic waist
                if a.face == 'front' and a.x in (6, 9) and a.y < 5:
                    return raw(cord)
                return melange
            if a.kind == 'leg':
                if a.y >= 22:
                    return None
                if a.y >= 19:
                    return grey_d if a.x % 2 else tone(grey_d, 1.12)  # the cuff at the ankle
                if a.face in ('left', 'right') and a.out in (3, 4):
                    return white  # a stripe down the side
                return melange
            return melange
        return d
    if iid == 'camo':
        c1, c2, c3, c4, belt = (86, 104, 62), (58, 74, 44), (128, 122, 82), (40, 46, 34), (50, 44, 36)

        def blot(a):
            v = hsh(a.x // 3, a.y // 2, 21) * 0.6 + hsh((a.x + 1) // 2, (a.y + 1) // 3, 22) * 0.4
            return c4 if v > 0.8 else c3 if v > 0.6 else c2 if v > 0.38 else c1

        def d(a):
            if a.face == 'bottom':
                return None
            if a.kind == 'pocket':  # cargo pockets on the thighs
                if a.face == 'top':
                    return c2
                return c4 if a.y == 1 or a.edge() else blot(a)
            if a.kind == 'hips':
                if a.y < 2:
                    return raw((170, 170, 160)) if a.face == 'front' and a.mid < 1.2 else belt
                return blot(a)
            if a.kind == 'leg':
                if a.y >= 22:
                    return None
                if a.y in (20, 21):
                    return c4  # tucked into the boots
                return blot(a)
            return blot(a)
        return d
    if iid == 'shorts':
        sand, sand_d, sand_l, cord = (226, 170, 80), (180, 126, 50), (246, 200, 120), (250, 246, 236)

        def d(a):
            if a.face == 'bottom':
                return None
            if a.kind == 'hips':
                if a.y < 2:
                    return raw(cord) if a.face == 'front' and a.x in (6, 9) else sand_d
                if a.face == 'front' and a.x in (6, 9) and a.y < 5:
                    return raw(cord)
                return sand
            if a.kind == 'leg':
                if a.y >= 11:
                    return None  # to just above the knee
                if a.y == 10:
                    return sand_d
                if a.face in ('left', 'right') and a.out >= a.w - 2:
                    return sand_l  # a light panel on the side
                if a.face == 'back' and a.y in (2, 3) and 2 <= a.x <= 5:
                    return sand_d
                return sand_l if (a.x + a.y * 3) % 11 == 0 else sand
            return sand
        return d
    if iid == 'suitpants':
        cloth, cloth_d, cloth_l, belt = (38, 40, 52), (24, 26, 36), (60, 64, 80), (20, 18, 20)

        def d(a):
            if a.face == 'bottom':
                return None
            if a.kind == 'hips':
                if a.y < 2:
                    return raw((210, 212, 220)) if a.face == 'front' and a.mid < 1.2 else belt
                return cloth_d if a.face == 'front' and a.x in (7, 8) else cloth
            if a.kind == 'leg':
                if a.y >= 23:
                    return None
                if a.face in ('front', 'back') and a.x in (3, 4):
                    return cloth_l if a.x == 3 else cloth_d  # the pressed crease
                return cloth
            return cloth
        return d
    if iid == 'trackpants':
        blue, blue_d, white = (30, 84, 200), (18, 54, 140), (246, 246, 250)

        def d(a):
            if a.face == 'bottom':
                return None
            if a.kind == 'hips':
                if a.y < 2:
                    return white if a.y == 1 else blue_d
                return blue
            if a.kind == 'leg':
                if a.y >= 22:
                    return None
                if a.y >= 20:
                    return blue_d
                if a.face in ('left', 'right') and a.out in (2, 4, 6):
                    return white
                return blue
            return blue
        return d
    if iid == 'rippedjeans':
        denim, denim_d, denim_l, thread = (40, 42, 50), (24, 26, 32), (74, 78, 90), (196, 200, 210)

        def d(a):
            if a.face == 'bottom':
                return None
            weave = denim_l if hsh(a.x, a.y // 2, 5) > 0.88 else denim
            if a.kind == 'hips':
                if a.y < 2:
                    if a.face == 'front' and a.mid < 1.2:
                        return raw((200, 204, 214))
                    return raw((150, 154, 166)) if a.x % 3 == 0 and a.y == 0 else denim_d  # a studded belt
                if a.face in ('left', 'right') and a.y >= 2 and (a.x + a.y) % 3 == 0 and a.x < 5:
                    return raw((180, 184, 196))  # a chain on the hip
                return weave
            if a.kind == 'leg':
                if a.y >= 22:
                    return None
                if a.face == 'front':
                    # the rips: open at the knee, a smaller one on the thigh of the other leg
                    knee = 9 <= a.y <= 13 and 1 <= a.x <= 6
                    if knee and a.side == 'R':
                        return raw(thread) if a.y in (9, 11, 13) and a.x % 2 == 0 else None
                    if a.side == 'L' and 4 <= a.y <= 6 and 2 <= a.x <= 5:
                        return raw(thread) if a.y == 5 and a.x % 2 else None
                    if a.side == 'L' and a.y in (14, 15) and 1 <= a.x <= 4:
                        return raw(thread) if a.x % 2 else denim_l
                return weave
            return weave
        return d
    if iid == 'spacepants':
        white, grey, grey_d, orange = (238, 240, 246), (176, 182, 196), (110, 116, 132), (240, 120, 30)

        def d(a):
            if a.face == 'bottom':
                return None
            if a.kind == 'hips':
                return grey_d if a.y in (0,) else grey if a.y == 1 else white
            if a.kind == 'leg':
                if a.y >= 23:
                    return None
                if a.y >= 19:
                    return grey_d if a.y in (19, 22) else grey  # the boot's ring
                if a.face == 'front' and 8 <= a.y <= 13 and 1 <= a.x <= 6:
                    return grey_d if a.y in (8, 13) or a.x in (1, 6) else grey  # knee pad
                if a.y in (3, 4):
                    return orange
                if a.face in ('left', 'right') and a.out == a.w // 2:
                    return grey
                return white
            return white
        return d
    if iid == 'hakama':
        navy, navy_d, navy_l, sash = (34, 44, 84), (22, 28, 58), (58, 72, 124), (236, 232, 222)

        def d(a):
            if a.face == 'bottom':
                return None
            if a.kind == 'hips':
                if a.y < 3:
                    return sash if a.y < 2 else tone(sash, 0.8)  # tied at the waist
                return navy
            if a.kind == 'leg':
                if a.y >= 23:
                    return None
                fold = a.x % 3  # deep pleats
                return navy_l if fold == 0 else navy_d if fold == 2 else navy
            return navy
        return d
    if iid == 'neonpants':
        dark, dark_l, dark_d = (30, 32, 44), (52, 56, 74), (16, 18, 26)

        def d(a):
            if a.face == 'bottom':
                return None
            if a.kind == 'hips':
                return dark_d if a.y < 1 else dark
            if a.kind == 'leg':
                if a.y >= 22:
                    return None
                if a.y >= 19:
                    return dark_d
                return dark_l if a.y % 7 == 6 else dark
            return dark
        return d
    raise KeyError(iid)


def design_shoes(iid):
    if iid == 'sneakers':
        red, white, sole, lace = (214, 40, 48), (246, 246, 246), (236, 232, 222), (250, 250, 250)

        def d(a):
            if a.face == 'bottom':
                return (60, 56, 60)
            if a.face == 'top':
                return lace if a.kind == 'toe' else None
            if a.y >= a.h - 2:
                return sole if a.y == a.h - 2 else tone(sole, 0.85)  # the rubber sole
            if a.kind == 'toe':
                return white
            if a.face in ('left', 'right') and a.y in (2, 3, 4) and abs(a.x - 3 - (a.y - 2)) < 1:
                return white  # a swoosh-free stripe: a plain diagonal
            if a.face == 'front' and a.y < 5 and a.x in (2, 5):
                return lace
            if a.y == 0:
                return white
            return red
        return d
    if iid == 'boots':
        black, black_l, sole, lace, steel = (34, 30, 34), (64, 58, 66), (20, 18, 20), (220, 180, 60), (150, 154, 166)

        def d(a):
            if a.face == 'bottom':
                return sole
            if a.face == 'top':
                return black_l if a.kind == 'toe' else None
            if a.y >= a.h - 2:
                return sole
            if a.kind == 'toe':
                return black_l if a.y == 0 else black
            if a.face == 'front' and a.x in (2, 5) and a.y % 2 == 0:
                return raw(steel)  # eyelets
            if a.face == 'front' and a.x in (3, 4) and a.y % 2 == 1:
                return lace  # yellow laces
            if a.y == 0:
                return black_l
            return black
        return d
    if iid == 'goldshoes':
        def d(a):
            if a.face == 'bottom':
                return GOLD_D
            if a.face == 'top':
                return GOLD_L if a.kind == 'toe' else None
            if a.y >= a.h - 2:
                return (250, 250, 240)
            shine = (a.x + a.y) % 5 == 0
            return GOLD_L if shine or a.y == 0 else GOLD
        return d
    if iid == 'neonkicks':
        dark, dark_l = (30, 32, 44), (60, 64, 84)

        def d(a):
            if a.face == 'bottom':
                return raw((60, 240, 255))
            if a.face == 'top':
                return dark_l if a.kind == 'toe' else None
            if a.y >= a.h - 2:
                return raw(mix((60, 240, 255), (255, 60, 220), a.x / max(1, a.w - 1)))  # the sole glows
            if a.face in ('left', 'right') and a.y == 3:
                return raw((255, 60, 220))
            return dark_l if a.y == 0 else dark
        return d
    if iid == 'bunnyslippers':
        white, pink, eye = (250, 246, 248), (250, 170, 196), (40, 30, 40)

        def d(a):
            if a.kind == 'ear':
                return pink if a.face == 'front' and not a.edge() and a.y > 0 else white
            if a.face == 'bottom':
                return pink
            if a.face == 'top':
                return white if a.kind == 'toe' else None
            if a.kind == 'toe' and a.face == 'front':
                if (a.x, a.y) in ((1, 1), (6, 1)):
                    return raw(eye)
                if a.y == 2 and a.x in (3, 4):
                    return raw(pink)
                return white
            return tone(white, 0.94) if (a.x + a.y) % 3 == 0 else white
        return d
    if iid == 'wingedshoes':
        tan, tan_d, strap, feather, feather_d = (196, 140, 80), (150, 100, 52), GOLD, (250, 250, 252), (206, 214, 232)

        def d(a):
            if a.kind == 'wing':
                if a.face not in ('left', 'right', 'front', 'back'):
                    return None
                # three feathers fanning back and up
                row = a.y
                long = a.w - row
                if a.x >= long:
                    return None
                return feather_d if (a.x + row) % 3 == 2 or a.x == long - 1 else feather
            if a.face == 'bottom':
                return tan_d
            if a.face == 'top':
                return tan if a.kind == 'toe' else None
            if a.y >= a.h - 1:
                return tan_d
            if a.y in (0, 3):
                return strap
            return tan
        return d
    raise KeyError(iid)


SHIRTS = {
    'hoodie': ('Bluza Hammer', 'Hammer hoodie'),
    'suit': ('Garnitur', 'Suit'),
    'leather': ('Skórzana kurtka', 'Leather jacket'),
    'tracksuit': ('Bluza dresowa', 'Track jacket'),
    'kimono': ('Kimono', 'Kimono'),
    'spacesuit': ('Skafander', 'Space suit'),
    'xmassweater': ('Sweter świąteczny', 'Christmas jumper'),
    'tshirt': ('T-shirt z sercem', 'Heart T-shirt'),
    'jersey': ('Koszulka piłkarska', 'Football shirt'),
    'neonvest': ('Neonowa bluza', 'Neon jacket'),
    'flannel': ('Koszula w kratę', 'Plaid shirt'),
    'puffer': ('Puchówka', 'Puffer jacket'),
}
PANTS = {
    'jeans': ('Jeansy', 'Jeans'),
    'joggers': ('Dresy', 'Joggers'),
    'camo': ('Bojówki moro', 'Camo cargo'),
    'shorts': ('Szorty', 'Shorts'),
    'suitpants': ('Spodnie od garnituru', 'Suit trousers'),
    'trackpants': ('Spodnie dresowe', 'Track pants'),
    'rippedjeans': ('Dziurawe jeansy', 'Ripped jeans'),
    'spacepants': ('Spodnie skafandra', 'Space suit trousers'),
    'hakama': ('Hakama', 'Hakama'),
    'neonpants': ('Neonowe spodnie', 'Neon trousers'),
}
SHOES = {
    'sneakers': ('Trampki', 'Sneakers'),
    'boots': ('Glany', 'Combat boots'),
    'goldshoes': ('Złote buty', 'Golden shoes'),
    'neonkicks': ('Neonowe buty', 'Neon kicks'),
    'bunnyslippers': ('Kapcie króliczki', 'Bunny slippers'),
    'wingedshoes': ('Skrzydlate sandały', 'Winged sandals'),
}


def collar(tex='collar', grow=0.3):
    """A standing collar round the neck."""
    return {'bone': 'body', 'pivot': [0, 0, 0], 'hide': 'chest', 'boxes': [box((-3, -1, -2), (6, 1, 4), tex, inflate=grow)]}


def sleeve_ends(tex='cuff'):
    """Wide ends of a kimono's sleeves, hanging under the forearms."""
    out = []
    for bone, arms, x, w in (('rightArm', 'wide', -3, 4), ('leftArm', 'wide', -1, 4), ('rightArm', 'slim', -2, 3), ('leftArm', 'slim', -1, 3)):
        out.append({'bone': bone, 'pivot': [0, 0, 0], 'arms': arms, 'hide': 'chest', 'boxes': [box((x, 4, -2), (w, 5, 5), tex + ('s' if arms == 'slim' else ''), inflate=0.75)]})
    return out


def clothes():
    """id → item (slot shirt / pants / shoes)."""
    items = {}
    extras = {
        'hoodie': [HOOD],
        'leather': [collar()],
        'tracksuit': [collar()],
        'flannel': [collar()],
        'puffer': [collar(grow=0.6)],
        'kimono': sleeve_ends(),
        'spacesuit': [{'bone': 'body', 'pivot': [0, 0, 0], 'hide': 'chest', 'boxes': [box((-2, 5, -4), (4, 3, 1), 'pack', inflate=0.2), box((-3, -1, -3), (6, 1, 6), 'ring', inflate=0.3)]}],
    }
    for iid, (name, name_en) in SHIRTS.items():
        grow = 0.46 if iid == 'puffer' else SHIRT_GROW  # (thicker, but still under leggings and a chestplate)
        parts = shirt_parts(extras.get(iid, ()), grow=grow)
        if iid == 'neonvest':
            # the lines of light: a second shell just over the first, drawn at full brightness
            parts += [{**p, 'glow': True, 'boxes': [{**b, 'tex': b['tex'] + '_glow', 'inflate': grow + 0.06} for b in p['boxes']]} for p in shirt_parts(grow=grow)]
        items[iid] = {'slot': 'shirt', 'name': name, 'nameEn': name_en, 'density': 2, 'parts': parts}
    pants_extra = {
        'camo': both_legs(lambda bone, s: {'bone': bone, 'pivot': [0, 0, 0], 'hide': 'legs', 'boxes': [box((2 if s > 0 else -3, 3, -1), (1, 3, 2), 'pocket', inflate=PANTS_GROW)]}),
    }
    for iid, (name, name_en) in PANTS.items():
        grow = 0.4 if iid == 'hakama' else PANTS_GROW  # wide, but still under leggings
        parts = pants_parts(pants_extra.get(iid, ()), grow=grow)
        if iid == 'neonpants':
            parts += [{**p, 'glow': True, 'boxes': [{**b, 'tex': b['tex'] + '_glow', 'inflate': grow + 0.06} for b in p['boxes']]} for p in pants_parts(grow=grow)]
        items[iid] = {'slot': 'pants', 'name': name, 'nameEn': name_en, 'density': 2, 'parts': parts}
    shoe_extra = {
        # ears that flop about on the toes
        'bunnyslippers': both_legs(lambda bone, s: {'bone': bone, 'pivot': [0, 9.6, -2.6], 'hide': 'feet', 'anim': 'dangle', 'rate': 0.5, 'phase': 0.0 if s < 0 else 1.7,
                                                    'boxes': [box((-1.5, -3, -0.5), (1, 3, 1), 'ear'), box((0.5, -3, -0.5), (1, 3, 1), 'ear')]}),
        # a little wing on the outside of each ankle
        'wingedshoes': both_legs(lambda bone, s: {'bone': bone, 'pivot': [2.6 * s, 9.5, 0.5], 'hide': 'feet', 'anim': 'flapL' if s > 0 else 'flapR',
                                                  'boxes': [box((0, -3, 0), (4, 4, 0), 'wing') if s > 0 else box((-4, -3, 0), (4, 4, 0), 'wing', mirror=True)]}),
    }
    for iid, (name, name_en) in SHOES.items():
        high = {'boots': 7, 'neonkicks': 5, 'wingedshoes': 4, 'bunnyslippers': 3}.get(iid, 4)
        items[iid] = {'slot': 'shoes', 'name': name, 'nameEn': name_en, 'density': 2, 'parts': shoe_parts(high, toe=iid != 'wingedshoes', extra=shoe_extra.get(iid, ()))}
    items['wingedshoes']['wing'] = {'rest': 30, 'spread': 10, 'idle': 8, 'beat': 30, 'tempo': 2.6, 'lag': 0.2, 'curl': 0.4, 'lift': 0.2, 'shape': 2, 'shiver': 1.5, 'tuck': 10}
    return items


def paint_clothes(iid, item, px, areas, k):
    slot = item['slot']
    plain = {key: a for key, a in areas.items() if not key.endswith('_glow')}
    lit = {key: a for key, a in areas.items() if key.endswith('_glow')}
    design = {'shirt': design_shirt, 'pants': design_pants, 'shoes': design_shoes}[slot](iid)
    garment(px, plain, k, design, seed=sum(map(ord, iid)))
    if lit:
        lines = neon_shirt_lines if slot == 'shirt' else neon_pants_lines
        named = {key[:-5]: a for key, a in lit.items()}
        garment(px, named, k, design_neon(neon_colour, lines), light=False)


# ───────────────────────────── painting helpers for boxes ─────────────────────────────
def painter(px, areas, k):
    """P(key, front=fn, side=fn, all=fn …) paints one box (see gen_cosmetics.paint_box); a missing key is passed over."""
    def P(key, **fns):
        if key in areas:
            G.paint_box(px, areas[key], k, fns)
    return P


def solid(c):
    return lambda x, y, w, h: c


def edged(base, light=None, dark=None):
    """A side: a lighter top row, a darker bottom row."""
    light = light or tone(base, 1.18)
    dark = dark or tone(base, 0.78)
    return lambda x, y, w, h: light if y == 0 else dark if y == h - 1 else base


def framed(base, edge):
    return lambda x, y, w, h: edge if x in (0, w - 1) or y in (0, h - 1) else base


def speck(base, other, mod=5, a=1, b=2, at=0):
    return lambda x, y, w, h: other if (x * a + y * b) % mod == at else base


def face_with(base, at, eye=(28, 22, 30), shine=(255, 255, 255), size=2, more=None):
    """A face: two eyes (the top-left pixel of each in `at`) with a shine, on `base` (a colour or a function); more:
    {(x, y): colour} – a nose, a mouth."""
    def fn(x, y, w, h):
        if more and (x, y) in more:
            return more[(x, y)]
        for ex, ey in at:
            if ex <= x < ex + size and ey <= y < ey + size:
                return shine if (x, y) == (ex, ey) and size > 1 else eye
        return base(x, y, w, h) if callable(base) else base
    return fn


def rows_at(rows, colours, base=None):
    """A little picture given as rows of letters, laid on the top-left of a face."""
    def fn(x, y, w, h):
        if y < len(rows) and x < len(rows[y]) and rows[y][x] != '.':
            return colours[rows[y][x]]
        return base(x, y, w, h) if callable(base) else base
    return fn


def centred(rows, colours, base=None, dx=0, dy=0):
    """The same picture in the middle of a face."""
    def fn(x, y, w, h):
        ox, oy = (w - len(rows[0])) // 2 + dx, (h - len(rows)) // 2 + dy
        if 0 <= y - oy < len(rows) and 0 <= x - ox < len(rows[0]) and rows[y - oy][x - ox] != '.':
            return colours[rows[y - oy][x - ox]]
        return base(x, y, w, h) if callable(base) else base
    return fn


STAR5 = ['..a..', '..b..', 'abWba', '..b..', '..a..']
FLAME5 = ['..o..', '..O..', '.oYo.', '.OYO.', 'oYWYo', '.OYO.']


def star_pane(px, areas, k, key, light, glow, rows=STAR5):
    if key in areas:
        rows = [''.join(ch * k for ch in row) for row in rows for _ in range(k)]  # (a pane has k texture pixels per pixel)
        G.stamp(px, areas[key], k, rows, {'W': (255, 255, 255, 255), 'b': (*light, 235), 'a': (*glow, 150), 'o': (*glow, 170), 'O': (*light, 235), 'Y': (255, 236, 150, 255)})


# ───────────────────────────── pets ─────────────────────────────
def pp(*a, **k):
    return G.pet_part(*a, **k)


def pets():
    leg, lids, behind = G.leg, G.lids, G.behind
    P = {}
    # the kitten: a slim body, a round head with pointed ears, a thin tail held up with a curl at its end
    P['cat'] = {'name': 'Kotek', 'nameEn': 'Kitten', 'move': 'walk', 'size': 1.15, 'parts': [
        pp((0, -4.5, -3), [box((-2.5, -3.5, -1), (5, 4, 8), 'body'), box((-2, -3, -1.5), (4, 3, 1), 'chest')], 'body'),
        pp((0, -7.5, -3.5), [box((-3, -5, -5), (6, 5, 5), 'head'), box((-1, -2, -6), (2, 2, 1), 'muzzle')], 'head', 0),
        pp((0, -7.5, 4.5), [box((-0.5, -0.5, 0), (1, 1, 5), 'tail')], 'tail', 0, rot=[55, 0, 0]),
        leg((1.5, -4, -3), 'legFL'), leg((-1.5, -4, -3), 'legFR'), leg((1.5, -4, 3.5), 'legBL'), leg((-1.5, -4, 3.5), 'legBR'),
        pp(behind((0, -7.5, 4.5), 5, 55), [box((-0.5, -0.5, 0), (1, 1, 4), 'tail2')], 'tail', 2, rot=[30, 0, 0]),
        pp((2, -12.5, -6), [box((-1, -2, -0.5), (2, 2, 1), 'ear'), box((-0.5, -3, -0.5), (1, 1, 1), 'eartip')], 'ear', 1, phase=0),
        pp((-2, -12.5, -6), [box((-1, -2, -0.5), (2, 2, 1), 'ear'), box((-0.5, -3, -0.5), (1, 1, 1), 'eartip')], 'ear', 1, phase=1),
        lids(1, (0, -7.5, -3.5), [(-3, -3), (1, -3)], -5),
    ]}
    # the puppy: a golden coat, floppy ears, a red collar with a tag, its tongue out, a tail that never stops
    P['dog'] = {'name': 'Piesek', 'nameEn': 'Puppy', 'move': 'walk', 'size': 1.2, 'parts': [
        pp((0, -5, -3.5), [box((-3, -4, -1.5), (6, 5, 9), 'body'), box((-3, -4, -2.5), (6, 5, 1), 'collar', inflate=0.15)], 'body'),
        pp((0, -8.5, -4.5), [box((-3.5, -5.5, -5), (7, 6, 5), 'head'), box((-2, -2.5, -8), (4, 3, 3), 'snout'), box((-1, 0.5, -7.5), (2, 2, 1), 'tongue')], 'head', 0),
        pp((0, -8.2, 3.6), [box((-1, -1, 0), (2, 2, 5), 'tail')], 'tail', 0, rot=[52, 0, 0]),
        leg((2, -4, -3.5), 'legFL'), leg((-2, -4, -3.5), 'legFR'), leg((2, -4, 4), 'legBL'), leg((-2, -4, 4), 'legBR'),
        pp((3.5, -13.5, -7), [box((0, 0, -1.5), (1, 5, 3), 'ear')], 'ear', 1, phase=0),
        pp((-3.5, -13.5, -7), [box((-1, 0, -1.5), (1, 5, 3), 'ear', mirror=True)], 'ear', 1, phase=1),
        # (the tag hangs on the collar: it was under the belly once, in the air between the front legs)
        pp((0, -6.4, -6.4), [box((-1, 0, -0.5), (2, 2, 1), 'tag')], 'tail', 0),
        lids(1, (0, -8.5, -4.5), [(-3, -3.5), (1, -3.5)], -5),
    ]}
    # the panda: round and heavy – black legs, a black band over the shoulders, black ears and patches round the eyes
    P['panda'] = {'name': 'Panda', 'nameEn': 'Panda', 'move': 'walk', 'size': 1.2, 'parts': [
        pp((0, -5, -3.5), [box((-4, -5, -2), (8, 6, 10), 'body')], 'body'),
        pp((0, -9, -5), [box((-4, -6, -5), (8, 7, 6), 'head'), box((-2, -2.5, -6), (4, 2, 1), 'muzzle')], 'head', 0),
        pp((0, -8, 4.3), [box((-1.5, -1.5, 0), (3, 3, 2), 'tail')], 'tail', 0),
        leg((2.5, -4, -3.5), 'legFL', (3, 4, 3)), leg((-2.5, -4, -3.5), 'legFR', (3, 4, 3)), leg((2.5, -4, 5), 'legBL', (3, 4, 3)), leg((-2.5, -4, 5), 'legBR', (3, 4, 3)),
        pp((3.5, -15, -7.5), [box((-1.5, -2, -1), (3, 2, 2), 'ear')], 'ear', 1, phase=0),
        pp((-3.5, -15, -7.5), [box((-1.5, -2, -1), (3, 2, 2), 'ear')], 'ear', 1, phase=1),
        lids(1, (0, -9, -5), [(-3, -4), (1, -4)], -5),
    ]}
    # the penguin stands upright and waddles: flippers out for balance, orange feet, a little tail
    P['penguin'] = {'name': 'Pingwin', 'nameEn': 'Penguin', 'move': 'walk', 'gait': 'waddle', 'size': 1.2, 'parts': [
        pp((0, -1, 0), [box((-3, -9, -2.5), (6, 9, 5), 'body')], 'body'),
        pp((0, -10, 0), [box((-3, -5, -3), (6, 5, 6), 'head'), box((-1, -2, -5), (2, 1, 2), 'beak')], 'head', 0),
        pp((3, -9, 0), [box((0, 0, -1.5), (1, 6, 3), 'flipper')], 'beatL', 0),
        pp((-3, -9, 0), [box((-1, 0, -1.5), (1, 6, 3), 'flipper', mirror=True)], 'beatR', 0),
        pp((1.5, -1, -0.5), [box((-1, 0, -2.5), (2, 1, 3), 'foot')], 'legFL', 0),
        pp((-1.5, -1, -0.5), [box((-1, 0, -2.5), (2, 1, 3), 'foot')], 'legFR', 0),
        pp((0, -2.5, 2.5), [box((-1, -1, 0), (2, 1, 2), 'tail')], 'tail', 0),
        lids(1, (0, -10, 0), [(-2, -3), (1, -3)], -3, size=1),
    ]}
    # the owl flies by the shoulder: a big head with big round eyes, tufts, wide soft wings
    P['owl'] = {'name': 'Sowa', 'nameEn': 'Owl', 'move': 'fly', 'hover': 1.5, 'parts': [
        pp((0, 0, 0), [box((-3, -3, -2.5), (6, 7, 5), 'body')], 'body'),
        pp((0, -3, 0), [box((-3.5, -6, -3), (7, 6, 6), 'head'), box((-0.5, -3, -4), (1, 2, 1), 'beak')], 'head', 0),
        pp((3, -2, 0), [box((0, -6, 0), (10, 14, 0), 'wing0')], 'beatL', 0, fine=2),
        pp((-3, -2, 0), [box((-10, -6, 0), (10, 14, 0), 'wing0', mirror=True)], 'beatR', 0, fine=2),
        pp((8, -2, 0), [box((0, -6, 0), (8, 14, 0), 'wing1')], 'beatL', 2, fine=2),
        pp((-8, -2, 0), [box((-8, -6, 0), (8, 14, 0), 'wing1', mirror=True)], 'beatR', 3, fine=2),
        leg((1.5, 4, -0.5), 'legFL', (1, 2, 1), 'foot'), leg((-1.5, 4, -0.5), 'legFR', (1, 2, 1), 'foot'),
        pp((0, 3, 2.5), [box((-2, 0, 0), (4, 3, 1), 'tail')], 'tail', 0, rot=[-25, 0, 0]),
        pp((2.5, -9, -1.5), [box((-1, -2, -0.5), (2, 2, 1), 'tuft')], 'ear', 1, phase=0),
        pp((-2.5, -9, -1.5), [box((-1, -2, -0.5), (2, 2, 1), 'tuft')], 'ear', 1, phase=1),
        lids(1, (0, -3, 0), [(-3, -4.5), (1, -4.5)], -3),
    ]}
    # the axolotl: low on its short legs, a wide smiling head with three feathery gills on each side, a finned tail
    P['axolotl'] = {'name': 'Aksolotl', 'nameEn': 'Axolotl', 'move': 'walk', 'size': 1.25, 'parts': [
        pp((0, -2, -3), [box((-2.5, -3, -1), (5, 3, 8), 'body'), box((-0.5, -4, 0), (1, 1, 6), 'ridge')], 'body'),
        pp((0, -3, -4), [box((-3.5, -4, -5), (7, 4, 5), 'head')], 'head', 0),
        pp((0, -3.5, 4), [box((-0.5, -2, 0), (1, 4, 6), 'tail')], 'tail', 0),
        leg((2.5, -2, -3), 'legFL', (1, 2, 1)), leg((-2.5, -2, -3), 'legFR', (1, 2, 1)), leg((2.5, -2, 3), 'legBL', (1, 2, 1)), leg((-2.5, -2, 3), 'legBR', (1, 2, 1)),
        *[pp((3.5, -6.5 + i * 1.2, -5.5), [box((0, -0.5, -0.5), (3, 1, 1), 'gill')], 'ear', 1, phase=i * 2, rot=[0, 0, (-28, 0, 28)[i]]) for i in range(3)],
        *[pp((-3.5, -6.5 + i * 1.2, -5.5), [box((-3, -0.5, -0.5), (3, 1, 1), 'gill', mirror=True)], 'ear', 1, phase=i * 2 + 1, rot=[0, 0, (28, 0, -28)[i]]) for i in range(3)],
        lids(1, (0, -3, -4), [(-3, -3), (2, -3)], -5, size=1),
    ]}
    # the slime hops: see-through jelly with a darker core inside it, squashed by every landing
    P['slime'] = {'name': 'Glutek', 'nameEn': 'Slime', 'move': 'walk', 'gait': 'hop', 'size': 1.15, 'parts': [
        pp((0, 0, 0), [box((-3, -1, -3), (6, 1, 6), 'base')], 'body'),
        pp((0, -4, 0), [box((-2, -2, -2), (4, 4, 4), 'core')], 'head', 0),
        pp((0, 0, 0), [box((-4, -8, -4), (8, 8, 8), 'jelly')], '', 0, clear=True),
        lids(2, (0, 0, 0), [(-3, -6), (1, -6)], -4),
    ]}
    # the little robot hovers on its jet: lamps for eyes, a blinking antenna, arms that hang and trail behind
    P['robot'] = {'name': 'Robocik', 'nameEn': 'Little robot', 'move': 'fly', 'gait': 'hover', 'hover': 1.4, 'parts': [
        pp((0, 0, 0), [box((-3, -3, -2.5), (6, 6, 5), 'body'), box((-1, 3, -1), (2, 1, 2), 'jet'), box((-1, -3.8, -1), (2, 1, 2), 'jet')], 'body'),  # (the jet's piece again: its neck)
        pp((0, -3.5, 0), [box((-3.5, -5, -3), (7, 5, 6), 'head'), box((-0.5, -7, -0.5), (1, 2, 1), 'antenna'), box((-4.5, -3.5, -1), (1, 2, 2), 'bolt'), box((3.5, -3.5, -1), (1, 2, 2), 'bolt')], 'head', 0),
        pp((3, -2, 0), [box((0, 0, -1), (2, 4, 2), 'arm'), box((0, 4, -1), (2, 1, 2), 'claw')], 'legFL', 0),
        pp((-3, -2, 0), [box((-2, 0, -1), (2, 4, 2), 'arm', mirror=True), box((-2, 4, -1), (2, 1, 2), 'claw', mirror=True)], 'legFR', 0),
        pp((0, -3.5, 0), [box((-2.5, -3.5, -3.12), (5, 2, 0), 'eyes')], 'pulse', 1, glow=True),
        pp((0, -11, 0), [box((-1, -1, -1), (2, 2, 2), 'lamp')], 'pulse', 1, glow=True, phase=5),
        pp((0, 4, 0), [box((-2.5, 0, 0), (5, 6, 0), 'flame'), box((0, 0, -2.5), (0, 6, 5), 'flameside')], 'flicker', 0, glow=True),
    ]}
    # the turtle crawls: a domed shell, legs that splay with each step, a head it draws in when it settles down
    P['turtle'] = {'name': 'Żółwik', 'nameEn': 'Turtle', 'move': 'walk', 'gait': 'crawl', 'size': 1.2, 'parts': [
        pp((0, -2, 0), [box((-3, -2, -4), (6, 2, 8), 'belly'), box((-4, -5, -4.5), (8, 3, 9), 'shell'), box((-3, -6, -3.5), (6, 1, 7), 'shelltop')], 'body'),
        pp((0, -3, -4.5), [box((-2, -2.5, -4), (4, 3, 4), 'head')], 'head', 0),
        pp((0, -2.7, 3.8), [box((-0.5, -0.5, 0), (1, 1, 2), 'tail')], 'tail', 0),
        leg((3, -2, -3), 'legFL', (2, 2, 2)), leg((-3, -2, -3), 'legFR', (2, 2, 2)), leg((3, -2, 3), 'legBL', (2, 2, 2)), leg((-3, -2, 3), 'legBR', (2, 2, 2)),
        lids(1, (0, -3, -4.5), [(-2, -1.5), (1, -1.5)], -4, size=1),
    ]}
    # the bat flutters: big ears, leathery wings in two pieces, little fangs
    P['bat'] = {'name': 'Nietoperz', 'nameEn': 'Bat', 'move': 'fly', 'gait': 'flutter', 'hover': 1.55, 'parts': [
        pp((0, 0, 0), [box((-2, -2, -2), (4, 5, 4), 'body')], 'body'),
        pp((0, -2, 0), [box((-2.5, -4, -2.5), (5, 4, 5), 'head')], 'head', 0),
        pp((2, -1, 0), [box((0, -9, 0), (10, 13, 0), 'wing0')], 'beatL', 0, fine=2),
        pp((-2, -1, 0), [box((-10, -9, 0), (10, 13, 0), 'wing0', mirror=True)], 'beatR', 0, fine=2),
        pp((7, -1, 0), [box((0, -9, 0), (10, 13, 0), 'wing1')], 'beatL', 2, fine=2),
        pp((-7, -1, 0), [box((-10, -9, 0), (10, 13, 0), 'wing1', mirror=True)], 'beatR', 3, fine=2),
        leg((1, 3, 0), 'legFL', (1, 1, 1), 'foot'), leg((-1, 3, 0), 'legFR', (1, 1, 1), 'foot'),
        pp((1.5, -6, -0.5), [box((-1, -3, -0.5), (2, 3, 1), 'ear')], 'ear', 1, phase=0),
        pp((-1.5, -6, -0.5), [box((-1, -3, -0.5), (2, 3, 1), 'ear')], 'ear', 1, phase=1),
        lids(1, (0, -2, 0), [(-2, -3), (1, -3)], -2.5, size=1),
    ]}
    out = {}
    for pid, pet in P.items():
        size = pet.pop('size', 1)
        if size != 1:
            G.scaled(pet, size)
        out[pid] = {'slot': 'pet', 'density': 1, **pet}
    return out


def feather_wing(w, h, light, mid, dark, tip, line):
    """A small feathered wing with its root on the left: rows of feathers that get longer towards the tip."""
    im = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    px = im.load()
    for x in range(w):
        f = x / max(1, w - 1)
        top = round(h * (0.34 - 0.3 * math.sin(f * math.pi * 0.62)))
        bottom = round(h * (0.52 + 0.46 * math.sin(f * math.pi * 0.78))) - (1 if x % 3 == 2 else 0)
        for y in range(max(0, top), min(h, bottom)):
            band = (y - top) / max(1, bottom - top)
            c = mid if band < 0.3 else (light if (x // 3 + int(band * 4)) % 2 else mid) if band < 0.75 else tip
            if x % 3 == 0 and band > 0.3:
                c = dark
            if y == top or y == bottom - 1:
                c = line
            px[x, y] = (*c, 255)
    return im


def paint_pet(pid, px, areas, k):
    P = painter(px, areas, k)
    if pid == 'cat':
        grey, light, dark, white, pink, green = (124, 126, 138), (158, 160, 172), (84, 86, 98), (248, 246, 242), (246, 160, 170), (120, 220, 110)

        def tabby(x, y, w, h):
            return dark if (x + (y % 2)) % 4 == 1 and y < h - 1 else light if y == 0 else grey
        P('body', top=lambda x, y, w, h: dark if y % 3 == 1 and 1 <= x < w - 1 else grey, bottom=solid(white), front=solid(white), all=lambda x, y, w, h: white if y == h - 1 else tabby(x, y, w, h))
        P('chest', all=speck(white, (228, 226, 222), 4))
        face = {(2, 3): pink, (3, 3): pink, (0, 4): white, (1, 4): white, (4, 4): white, (5, 4): white, (2, 4): white, (3, 4): white}
        P('head', front=face_with(lambda x, y, w, h: dark if y == 0 and x in (2, 3) else dark if y == 1 and x in (1, 4) else grey, [(0, 2), (4, 2)], eye=(40, 60, 30), shine=green, more=face),
          top=lambda x, y, w, h: dark if x in (1, 3, 4) and y % 2 else grey, bottom=solid(white), side=lambda x, y, w, h: white if y >= h - 1 else dark if (x % 3 == 1 and y in (1, 2)) else grey)
        P('muzzle', front=lambda x, y, w, h: pink if y == 0 else white, all=solid(white))
        P('ear', front=lambda x, y, w, h: pink if (x, y) == (0, 1) or (x, y) == (1, 1) else grey, all=solid(dark))
        P('eartip', all=solid(dark))
        P('leg', all=lambda x, y, w, h: white if y >= h - 1 else grey, top=solid(grey), bottom=solid(pink))
        P('tail', all=lambda x, y, w, h: dark if x % 2 else grey)
        P('tail2', all=lambda x, y, w, h: dark if x % 2 == 0 else grey, back=solid(white))
        P('lid', all=lambda x, y, w, h: dark if y == h - 1 else grey)
    elif pid == 'dog':
        gold, light, dark, cream, black, red, tongue = (222, 164, 84), (242, 196, 120), (176, 118, 52), (250, 236, 208), (36, 28, 28), (206, 34, 44), (240, 110, 130)
        P('body', top=lambda x, y, w, h: light if (x + y) % 5 == 0 else gold, bottom=solid(cream), front=solid(cream), all=lambda x, y, w, h: light if y == 0 else cream if y == h - 1 else gold)
        P('collar', all=lambda x, y, w, h: None if y not in (1, 2) else red, top=solid(None), bottom=solid(None), front=lambda x, y, w, h: red if y in (1, 2) else None)
        P('head', front=face_with(lambda x, y, w, h: light if y == 0 else cream if y >= 4 and 1 <= x <= 5 else gold, [(1, 2), (4, 2)], eye=black), top=speck(gold, light, 4), bottom=solid(cream),
          side=lambda x, y, w, h: light if y == 0 else gold)
        P('snout', front=lambda x, y, w, h: black if y == 0 and x in (1, 2) else black if y == 2 and x in (1, 2) else cream, top=solid(cream), all=solid(cream))
        P('tongue', all=lambda x, y, w, h: (255, 150, 164) if x == 0 and y == 0 else tongue)
        P('ear', all=lambda x, y, w, h: dark if y < h - 1 else tone(dark, 0.8))
        P('leg', all=lambda x, y, w, h: cream if y == h - 1 else gold, top=solid(gold), bottom=solid(dark))
        P('tail', all=lambda x, y, w, h: light if y == 0 else gold, back=solid(cream))
        P('tag', all=lambda x, y, w, h: GOLD_L if (x, y) == (0, 0) else GOLD)
        P('lid', all=lambda x, y, w, h: dark if y == h - 1 else gold)
    elif pid == 'panda':
        white, shade, black, black_l, pink = (248, 248, 244), (220, 222, 224), (34, 32, 38), (64, 62, 72), (240, 150, 160)
        P('body', top=lambda x, y, w, h: black if 1 <= y <= 3 else white, bottom=solid(shade), front=lambda x, y, w, h: black if y < 4 else white,
          side=lambda x, y, w, h: black if 1 <= x <= 3 else shade if y == h - 1 else white, back=lambda x, y, w, h: shade if y == h - 1 else white)
        patch = {(1, 2): black, (2, 2): black, (5, 2): black, (6, 2): black, (1, 3): black, (6, 3): black, (0, 3): black, (7, 3): black, (1, 4): black, (6, 4): black}
        P('head', front=face_with(lambda x, y, w, h: shade if y == h - 1 else white, [(2, 3), (5, 3)], eye=(255, 255, 255), size=1, more={**patch, (2, 3): (250, 250, 250), (5, 3): (250, 250, 250)}),
          top=solid(white), bottom=solid(shade), side=lambda x, y, w, h: shade if y == h - 1 else white)
        P('muzzle', front=lambda x, y, w, h: black if y == 0 and x in (1, 2) else pink if y == 1 and x in (1, 2) else white, all=solid(white))
        P('ear', all=lambda x, y, w, h: black_l if y == 0 else black)
        P('leg', all=lambda x, y, w, h: black_l if y == 0 else black, bottom=solid((90, 80, 84)))
        P('tail', all=solid(white), back=solid(shade))
        P('lid', all=solid(black))
    elif pid == 'penguin':
        black, black_l, white, shade, orange, orange_d, yellow = (36, 40, 56), (66, 72, 96), (250, 250, 248), (220, 226, 236), (250, 150, 40), (206, 104, 20), (255, 214, 90)
        P('body', front=lambda x, y, w, h: black if x in (0, w - 1) else yellow if y == 0 and 1 < x < w - 2 else shade if y == h - 1 else white, top=solid(black), bottom=solid(shade), all=lambda x, y, w, h: black_l if y == 0 else black)
        P('head', front=face_with(lambda x, y, w, h: white if y >= 2 and 1 <= x <= 4 else black, [(1, 2), (4, 2)], eye=(20, 20, 30), size=1, more={(0, 3): yellow, (5, 3): yellow}),
          top=solid(black_l), all=lambda x, y, w, h: black_l if y == 0 else black)
        P('beak', all=lambda x, y, w, h: orange, bottom=solid(orange_d), top=solid(yellow))
        P('flipper', all=lambda x, y, w, h: black_l if y == 0 else shade if y == h - 1 else black)
        P('foot', all=solid(orange), bottom=solid(orange_d), top=lambda x, y, w, h: orange_d if y == h - 1 and x != 0 else orange)
        P('tail', all=solid(black))
        P('lid', all=solid(black_l))
    elif pid == 'owl':
        brown, light, dark, cream, yellow, beak = (140, 100, 62), (176, 134, 88), (98, 66, 40), (240, 222, 190), (255, 204, 40), (230, 160, 60)
        P('body', front=lambda x, y, w, h: brown if x in (0, w - 1) else dark if (x + y) % 2 == 0 and y % 2 == 1 else cream, top=solid(light), bottom=solid(dark),
          all=lambda x, y, w, h: light if y == 0 else dark if (x + 2 * y) % 5 == 0 else brown)
        disc = {(1, 1): cream, (2, 1): cream, (4, 1): cream, (5, 1): cream, (0, 2): cream, (3, 2): brown, (6, 2): cream, (0, 3): cream, (6, 3): cream, (1, 4): cream, (2, 4): cream, (4, 4): cream, (5, 4): cream}
        P('head', front=face_with(lambda x, y, w, h: light if y == 0 else brown, [(1, 2), (4, 2)], eye=(30, 22, 16), shine=yellow, more={**disc, (2, 3): yellow, (5, 3): yellow, (1, 3): yellow, (4, 3): yellow, (2, 2): (30, 22, 16), (5, 2): (30, 22, 16)}),
          top=lambda x, y, w, h: dark if (x + y) % 3 == 0 else light, all=lambda x, y, w, h: light if y == 0 else dark if (x + 2 * y) % 5 == 0 else brown)
        P('beak', all=solid(beak), bottom=solid(tone(beak, 0.75)))
        P('tuft', all=lambda x, y, w, h: dark if y == 0 else brown)
        P('foot', all=solid(beak))
        P('tail', all=lambda x, y, w, h: cream if y == h - 1 else dark if x % 2 else brown)
        P('lid', all=lambda x, y, w, h: dark if y == h - 1 else light)
        _split_wing(px, areas, k, feather_wing, (light, brown, dark, cream, (70, 46, 28)))
    elif pid == 'axolotl':
        pink, light, dark, gill, gill_l, eye = (250, 176, 200), (255, 210, 226), (226, 132, 166), (226, 60, 120), (255, 120, 170), (40, 24, 40)
        P('body', top=lambda x, y, w, h: light if x in (1, w - 2) and y % 2 == 0 else pink, bottom=solid(light), all=lambda x, y, w, h: light if y == 0 else dark if y == h - 1 else pink)
        P('ridge', all=solid(gill_l))
        smile = {(2, 3): dark, (3, 3): dark, (4, 3): dark, (1, 2): dark, (5, 2): dark, (0, 2): (255, 150, 180), (6, 2): (255, 150, 180)}
        P('head', front=face_with(lambda x, y, w, h: light if y == 0 else pink, [(1, 1), (5, 1)], eye=eye, size=1, more=smile), top=speck(pink, light, 5), bottom=solid(light), all=lambda x, y, w, h: light if y == 0 else pink)
        P('gill', all=lambda x, y, w, h: gill_l if x % 2 else gill)
        P('leg', all=lambda x, y, w, h: dark if y == h - 1 else pink)
        P('tail', side=lambda x, y, w, h: None if (y in (0, h - 1) and x < 1) or (x == w - 1 and y in (0, h - 1)) else gill_l if y in (0, h - 1) else light if y == 1 else pink, all=solid(gill_l))
        P('lid', all=solid(dark))
    elif pid == 'slime':
        green, light, dark, core, eye = (110, 200, 90), (170, 236, 140), (60, 140, 60), (70, 160, 70), (24, 50, 30)

        def jelly(x, y, w, h):
            edge = x in (0, w - 1) or y in (0, h - 1)
            return (*light, 200) if edge else (*green, 120)

        def jelly_face(x, y, w, h):
            if (x, y) in ((1, 2), (2, 2), (1, 3), (2, 3), (5, 2), (6, 2), (5, 3), (6, 3)):
                return (255, 255, 255, 255) if (x, y) in ((1, 2), (5, 2)) else (*eye, 255)
            if (x, y) in ((3, 5), (4, 5)):
                return (*eye, 255)  # a little mouth
            return jelly(x, y, w, h)
        P('jelly', front=jelly_face, top=lambda x, y, w, h: (255, 255, 255, 150) if (x, y) in ((1, 1), (2, 1), (1, 2)) else jelly(x, y, w, h), all=jelly)
        P('core', all=lambda x, y, w, h: tone(core, 1.2) if y == 0 else dark if y == h - 1 else core)
        P('base', all=solid(dark), top=solid(tone(dark, 1.15)))
        P('lid', all=solid(green))
    elif pid == 'robot':
        steel, light, dark, blue, blue_d, cyan, red = (176, 184, 198), (220, 226, 236), (110, 118, 136), (60, 130, 230), (30, 80, 170), (90, 240, 255), (255, 70, 60)
        panel = ['.....', '.gy..', '.....', '.bbb.', '.....']

        def chest(x, y, w, h):
            if x in (0, w - 1) or y in (0, h - 1):
                return dark
            if (x, y) == (1, 1):
                return (90, 240, 120)
            if (x, y) == (2, 1):
                return (255, 214, 90)
            if y == 3 and 1 <= x <= 4:
                return blue if x % 2 else blue_d
            return steel
        P('body', front=chest, top=framed(light, steel), bottom=solid(dark), all=lambda x, y, w, h: dark if x in (0, w - 1) or y == h - 1 else light if y == 0 else steel)
        P('jet', all=solid(dark), bottom=solid((255, 170, 60)))
        P('head', front=lambda x, y, w, h: dark if x in (0, w - 1) or y in (0, h - 1) else (24, 30, 44) if 1 <= y <= 2 else steel if y == 3 and x not in (2, 3, 4) else dark if y == 3 else steel,
          top=framed(light, steel), bottom=solid(dark), all=lambda x, y, w, h: dark if x in (0, w - 1) or y == h - 1 else light if y == 0 else steel)
        P('antenna', all=solid(dark))
        P('bolt', all=lambda x, y, w, h: light if (x, y) == (0, 0) else blue)
        P('arm', all=lambda x, y, w, h: blue if y == 0 else dark if y == h - 1 else steel)
        P('claw', all=solid(dark))
        P('eyes', front=lambda x, y, w, h: (*cyan, 255) if x in (0, 1, 3, 4) else None, back=solid(None))
        P('lamp', all=lambda x, y, w, h: (255, 200, 190, 255) if (x, y) == (0, 0) else (*red, 255))
        star_pane(px, areas, k, 'flame', (120, 220, 255), (60, 130, 255), ['.OYO.', 'oYWYo', '.OYO.', '.oYo.', '..O..', '..o..'])
        star_pane(px, areas, k, 'flameside', (120, 220, 255), (60, 130, 255), ['.OYO.', 'oYWYo', '.OYO.', '.oYo.', '..O..', '..o..'])
    elif pid == 'turtle':
        green, light, dark, shell, shell_l, shell_d, belly = (110, 176, 90), (150, 210, 120), (70, 124, 62), (96, 122, 60), (140, 168, 84), (62, 82, 42), (226, 214, 150)

        def plates(x, y, w, h):
            if x in (0, w - 1) or y in (0, h - 1):
                return shell_d
            return shell_d if (x % 3 == 0 or y % 3 == 0) else shell_l if (x % 3 == 1 and y % 3 == 1) else shell
        P('shell', top=plates, bottom=solid(belly), all=lambda x, y, w, h: shell_d if y == h - 1 or x % 3 == 0 else shell_l if y == 0 else shell)
        P('shelltop', top=plates, all=lambda x, y, w, h: shell_l if x % 3 == 1 else shell)
        P('belly', all=solid(belly), bottom=speck(belly, tone(belly, 0.85), 4))
        P('head', front=face_with(lambda x, y, w, h: light if y == 0 else green, [(0, 1), (3, 1)], eye=(24, 30, 20), size=1, more={(1, 2): dark, (2, 2): dark}), top=speck(green, light, 4), bottom=solid(belly),
          all=lambda x, y, w, h: light if y == 0 else green)
        P('leg', all=lambda x, y, w, h: dark if y == h - 1 else green, bottom=solid(dark))
        P('tail', all=solid(green))
        P('lid', all=solid(dark))
    elif pid == 'bat':
        fur, light, dark, ear, eye, fang = (74, 58, 90), (108, 88, 128), (46, 36, 60), (150, 90, 130), (255, 210, 60), (250, 250, 250)
        P('body', front=lambda x, y, w, h: light if 1 <= x <= 2 and y >= 1 else fur, all=lambda x, y, w, h: light if y == 0 else dark if y == h - 1 else fur)
        P('head', front=face_with(lambda x, y, w, h: light if y == 0 else fur, [(1, 1), (3, 1)], eye=eye, size=1, more={(2, 2): dark, (1, 3): fang, (3, 3): fang}), top=speck(fur, light, 4),
          all=lambda x, y, w, h: light if y == 0 else fur)
        P('ear', front=lambda x, y, w, h: ear if y >= 1 else dark, all=solid(dark))
        P('foot', all=solid(dark))
        P('lid', all=solid(dark))
        _split_wing(px, areas, k, lambda w, h, *_: G.bat_wing(w, h, bone=dark, bone_light=light, skin_light=(150, 104, 150), skin=(112, 72, 118), skin_dark=(74, 46, 84), claw=(230, 224, 236), small=True), ())
    else:
        raise KeyError(pid)


def _split_wing(px, areas, k, make, colours):
    """One wing picture cut in the two pieces a pet's wing is made of (and mirrored on their back faces)."""
    w0, w1, wh = areas['wing0']['size'][0], areas['wing1']['size'][0], areas['wing0']['size'][1]
    pic = make((w0 + w1) * k, wh * k, *colours)
    src = pic.load()
    at = 0
    for key in ('wing0', 'wing1'):
        a = areas[key]
        w = a['size'][0] * k
        f = G.faces(*a['uv'], a['size'], k)
        for face, flip in (('front', False), ('back', True)):
            x0, y0 = round(f[face][0]), round(f[face][1])
            for y in range(wh * k):
                for x in range(w):
                    c = src[at + (w - 1 - x if flip else x), y]
                    if c[3]:
                        px[x0 + x, y0 + y] = c
        at += w


# ───────────────────────────── hats ─────────────────────────────
def piece(bone, pivot, boxes, anim='', **more):
    """A piece that moves by itself: its boxes are given where they sit on the bone and hang at `pivot`."""
    rel = [box([round(o - c, 4) for o, c in zip(b['origin'], pivot)], b['size'], b['tex'], b['inflate'], b['mirror']) for b in boxes]
    part = {'bone': bone, 'pivot': list(pivot), 'boxes': rel, **more}
    if anim:
        part['anim'] = anim
    return part


def pane_star(bone, at, anim, size=5, scale=0.5, tex='star', **more):
    """Two crossed panes of light at `at`."""
    half = size / 2
    return {'bone': bone, 'pivot': list(at), 'scale': scale, 'anim': anim, 'glow': True, **more,
            'boxes': [box((-half, -half, 0), (size, size, 0), tex), box((0, -half, -half), (0, size, size), tex + 'side')]}


def hats():
    hat, moving, glint = G.hat, G.moving, G.glint
    H = {}
    # a low straw cone with a red cord down both cheeks
    H['strawhat'] = ('Kapelusz słomkowy', 'Straw hat', hat(
        box((-8, -9.2, -8), (16, 1, 16), 'rim'), box((-6, -10.2, -6), (12, 1, 12), 'ring1'), box((-4, -11.2, -4), (8, 1, 8), 'ring2'), box((-2, -12.2, -2), (4, 1, 4), 'tip'),
        box((-5, -8.2, -1), (1, 7, 1), 'cord'), box((4, -8.2, -1), (1, 7, 1), 'cord')))
    # an astronaut's helmet: a white shell with a window, a see-through gold visor in it, a lamp on the antenna
    H['astronaut'] = ('Hełm astronauty', 'Astronaut helmet', [
        {'bone': 'head', 'pivot': [0, 0, 0], 'boxes': [box((-4, -8, -4), (8, 8, 8), 'shell', inflate=1.3), box((-6, 0.4, -6), (12, 1, 12), 'collar'),
                                                         box((3, -12.3, 2), (1, 3, 1), 'antenna'), box((-6.3, -5, -1), (1, 2, 2), 'knob'), box((5.3, -5, -1), (1, 2, 2), 'knob')]},
        {'bone': 'head', 'pivot': [0, 0, 0], 'clear': True, 'boxes': [box((-4, -7, -5.2), (8, 6, 0), 'visor')]},
        {'bone': 'head', 'pivot': [3.5, -12.8, 2.5], 'anim': 'pulse', 'glow': True, 'boxes': [box((-0.5, -0.5, -0.5), (1, 1, 1), 'lamp')]},
    ])
    # a rabbit's ears on a band: one stands, the other is bent at the middle; both flick
    H['bunnyears'] = ('Uszy królika', 'Bunny ears', [
        {'bone': 'head', 'pivot': [0, 0, 0], 'boxes': [box((-4, -8.7, -1), (8, 1, 2), 'band', inflate=0.2), box((-4.7, -8, -1), (1, 3, 2), 'bandside'), box((3.7, -8, -1), (1, 3, 2), 'bandside')]},
        moving((2.5, -8.7, 0), [box((1.5, -15.7, -0.5), (2, 7, 1), 'ear')], 'twitch', phase=0),
        moving((-2.5, -8.7, 0), [box((-3.5, -12.7, -0.5), (2, 4, 1), 'earlow')], 'twitch', phase=1),
        {**moving((-2.5, -12.7, 0), [box((-3.5, -16.7, -0.5), (2, 4, 1), 'eartop')], 'dangle', parent=2, rate=0.5), 'rot': [0, 0, -55]},
    ])
    # a pirate's hat: the front turned up with a skull on it, gold braid, a red feather that sways
    H['pirate'] = ('Kapelusz pirata', 'Pirate hat', [
        {'bone': 'head', 'pivot': [0, 0, 0], 'boxes': [box((-5, -9.2, -5), (10, 1, 10), 'brim'), box((-4, -12.2, -4), (8, 3, 8), 'crown'),
                                                         box((-6, -14.2, -5.8), (12, 5, 1), 'flap'), box((-6, -13.2, 4.8), (12, 4, 1), 'flapback')]},
        moving((4, -11.6, 3.5), [box((3.5, -17.6, 3), (2, 6, 1), 'feather')], 'dangle', rate=0.45),
    ])
    # a chef's tall white hat
    H['chef'] = ('Czapka kucharza', 'Chef hat', hat(
        box((-4, -10.6, -4), (8, 3, 8), 'band', inflate=0.3), box((-5, -15.6, -5), (10, 5, 10), 'puff'), box((-4, -16.6, -4), (8, 1, 8), 'pufftop')))
    # a cowboy hat: a wide brim rolled up at the sides, a dented crown, a band with a star
    H['cowboy'] = ('Kapelusz kowboja', 'Cowboy hat', [
        {'bone': 'head', 'pivot': [0, 0, 0], 'boxes': [box((-7, -9.2, -6), (14, 1, 12), 'brim'), box((-8, -10.2, -5), (1, 1, 10), 'roll'), box((7, -10.2, -5), (1, 1, 10), 'roll'),
                                                         box((-4, -13.2, -4), (8, 4, 8), 'crown'), box((-4, -10.4, -4), (8, 1, 8), 'ribbon', inflate=0.15), box((-1, -11, -4.6), (2, 2, 1), 'badge')]},
        glint((0, -10.2, -4.9), 0.7, 1.7),
    ])
    # a winter hat with a turned-up rim and a pom-pom that swings (like every hat it ends over the eyes)
    H['beanie'] = ('Czapka z pomponem', 'Bobble hat', [
        {'bone': 'head', 'pivot': [0, 0, 0], 'boxes': [box((-4, -8.3, -4), (8, 2, 8), 'knit', inflate=0.7), box((-4, -7.5, -4), (8, 2, 8), 'fold', inflate=0.95)]},
        moving((0, -9, 0), [box((-1.5, -11.9, -1.5), (3, 3, 3), 'pompom')], 'dangle', rate=0.4),
    ])
    # a cap in four colours with a propeller that spins on top
    H['propeller'] = ('Czapka ze śmigłem', 'Propeller cap', [
        {'bone': 'head', 'pivot': [0, 0, 0], 'boxes': [box((-4, -8, -4), (8, 2, 8), 'cap', inflate=0.6), box((-3, -6.8, -7.4), (6, 1, 3), 'peak'), box((-0.5, -10.6, -0.5), (1, 2, 1), 'stem')]},
        {'bone': 'head', 'pivot': [0, -10.7, 0], 'anim': 'rotor', 'boxes': [box((-5, 0, -1), (10, 0, 2), 'blade'), box((-0.5, -0.5, -0.5), (1, 1, 1), 'hub')]},
    ])
    # a toadstool's cap: red with white spots
    H['mushroom'] = ('Kapelusz muchomora', 'Toadstool cap', hat(
        box((-6, -11, -6), (12, 3, 12), 'cap'), box((-4, -13, -4), (8, 2, 8), 'captop'), box((-5, -8.4, -5), (10, 1, 10), 'gills')))
    return {iid: {'slot': 'hat', 'name': name, 'nameEn': en, 'density': 1, 'parts': parts} for iid, (name, en, parts) in H.items()}


SKULL = ['.www.', 'wbwbw', 'wwwww', '.wbw.', '.www.']


def paint_hat(iid, px, areas, k):
    P = painter(px, areas, k)
    if iid == 'strawhat':
        straw, light, dark, red = (226, 190, 110), (246, 220, 150), (176, 138, 66), (200, 40, 44)

        def weave(x, y, w, h):
            return dark if (x + y) % 4 == 0 else light if (x - y) % 4 == 0 else straw
        for key in ('rim', 'ring1', 'ring2', 'tip'):
            P(key, top=lambda x, y, w, h: dark if x in (0, w - 1) or y in (0, h - 1) else weave(x, y, w, h), bottom=solid(dark), side=lambda x, y, w, h: light if x % 2 else straw)
        P('cord', all=lambda x, y, w, h: GOLD if y == h - 1 else red)
    elif iid == 'astronaut':
        white, grey, grey_d, orange, blue = (240, 242, 248), (186, 192, 206), (120, 126, 142), (240, 120, 30), (44, 90, 200)

        def front(x, y, w, h):
            if 1 <= x <= w - 2 and 1 <= y <= h - 3:
                return None  # the window
            if x in (0, w - 1) or y == 0 or y == h - 2:
                return grey if (1 <= x <= w - 2 or 1 <= y <= h - 3) else white
            return white
        P('shell', front=front, top=lambda x, y, w, h: orange if y in (3, 4) else grey if x in (0, w - 1) else white, bottom=solid(grey_d),
          side=lambda x, y, w, h: orange if x in (3, 4) and y < 3 else blue if (x, y) in ((5, 5), (6, 5), (5, 6), (6, 6)) else grey if y == h - 1 else white,
          back=lambda x, y, w, h: grey_d if 2 <= x <= 5 and 3 <= y <= 6 and (x + y) % 2 else grey if y == h - 1 else white)
        P('collar', all=lambda x, y, w, h: grey_d if x % 3 == 0 else grey, top=framed(grey, grey_d), bottom=solid(grey_d))
        P('antenna', all=solid(grey_d))
        P('knob', all=lambda x, y, w, h: grey_d if (x + y) % 2 else orange)

        def visor(x, y, w, h):
            # gold glass: darker towards the bottom, two streaks of reflected light
            t = y / max(1, h - 1)
            c = mix((255, 214, 110), (206, 120, 30), t)
            if x - y in (1, 2) or (x - y == 5 and y < 3):
                return (255, 250, 220, 200)
            return (*c, 150)
        P('visor', front=visor, back=visor)
        P('lamp', all=solid((255, 80, 70, 255)))
    elif iid == 'bunnyears':
        white, shade, pink, band = (250, 248, 250), (222, 220, 230), (250, 170, 196), (236, 120, 160)
        for key in ('ear', 'earlow', 'eartop'):
            P(key, front=lambda x, y, w, h, key=key: pink if (key != 'earlow' and 0 < y) or key == 'earlow' else white, all=lambda x, y, w, h: shade if x == 0 else white, top=solid(white))
            # pink only down the middle: with two pixels of width the inside is one column on each
        P('ear', front=lambda x, y, w, h: white if y == 0 else pink if x == 0 else white, back=solid(white), all=solid(shade))
        P('earlow', front=lambda x, y, w, h: pink if x == 1 else white, back=solid(white), all=solid(shade))
        P('eartop', front=lambda x, y, w, h: white if y == 0 else pink if x == 1 else white, back=solid(white), all=solid(shade))
        P('band', all=lambda x, y, w, h: band if x % 3 else tone(band, 1.2))
        P('bandside', all=solid(band))
    elif iid == 'pirate':
        black, black_l, black_d, gold, white, red, red_d = (34, 30, 36), (62, 56, 66), (18, 16, 20), GOLD, (240, 238, 230), (206, 36, 44), (140, 20, 30)
        P('brim', top=framed(black, gold), bottom=solid(black_d), side=solid(black_l))
        P('crown', top=framed(black, black_l), all=lambda x, y, w, h: gold if y == h - 1 else black)
        cols = {'w': white, 'b': black}

        def flap(x, y, w, h):
            if y == 0 or x in (0, w - 1):
                return gold
            ox, oy = (w - 5) // 2, 0
            if 0 <= y - oy < 5 and 0 <= x - ox < 5 and SKULL[y - oy][x - ox] != '.':
                return cols[SKULL[y - oy][x - ox]]
            if y == 3 and abs(x - w / 2 + 0.5) in (3.5, 4.5):
                return white  # the crossed bones
            return black
        P('flap', front=flap, back=solid(black_l), all=solid(gold))
        P('flapback', back=lambda x, y, w, h: gold if y == 0 or x in (0, w - 1) else black, front=solid(black_l), all=solid(gold))
        P('feather', all=lambda x, y, w, h: (255, 120, 110) if y == 0 else red_d if x == w // 2 and w > 1 else red)
    elif iid == 'chef':
        white, shade, dark = (250, 250, 250), (226, 230, 238), (196, 202, 214)
        P('band', all=lambda x, y, w, h: shade if y == h - 1 else white)
        P('puff', side=lambda x, y, w, h: dark if x % 3 == 0 and y > 0 else shade if x % 3 == 1 else white, top=solid(white), bottom=solid(dark))
        P('pufftop', all=solid(white), top=lambda x, y, w, h: shade if (x + y) % 3 == 0 else white)
    elif iid == 'cowboy':
        brown, light, dark, band = (150, 98, 54), (186, 132, 80), (104, 64, 34), (60, 36, 24)
        P('brim', top=framed(brown, light), bottom=solid(dark), side=solid(light))
        P('roll', all=solid(light), bottom=solid(dark))
        P('crown', top=lambda x, y, w, h: dark if 2 <= x <= w - 3 and 3 <= y <= 4 else light if x in (0, w - 1) or y in (0, h - 1) else brown,
          side=lambda x, y, w, h: light if y == 0 else brown if (x + y) % 6 else dark)
        P('ribbon', side=lambda x, y, w, h: band if x % 4 else (190, 190, 200), top=solid(None), bottom=solid(None))
        P('badge', front=lambda x, y, w, h: GOLD_L if (x, y) == (0, 0) else GOLD, all=solid(GOLD_D))
        star_pane(px, areas, k, 'star', (255, 246, 190), (255, 220, 120))
        star_pane(px, areas, k, 'starside', (255, 246, 190), (255, 220, 120))
    elif iid == 'beanie':
        blue, blue_l, white, red = (40, 96, 190), (80, 140, 230), (246, 246, 250), (214, 50, 56)

        def knit(x, y, w, h):
            return white if y == 1 and x % 2 == 0 else red if y == 1 else blue_l if (x + y) % 2 else blue
        P('knit', side=knit, top=lambda x, y, w, h: blue_l if (x + y) % 2 else blue, bottom=solid(None))
        P('fold', side=lambda x, y, w, h: white if x % 2 else (220, 224, 234), top=solid(white), bottom=solid(None))
        P('pompom', all=lambda x, y, w, h: white if (x * 7 + y * 3) % 5 else (216, 220, 230))
    elif iid == 'propeller':
        quarters = [(226, 50, 50), (250, 200, 50), (50, 150, 230), (60, 180, 90)]

        def side(n):
            return lambda x, y, w, h: quarters[(n + (1 if x >= w // 2 else 0)) % 4]
        P('cap', top=lambda x, y, w, h: quarters[(0 if y < h // 2 else 3) if x < w // 2 else (1 if y < h // 2 else 2)], bottom=solid(None),
          front=lambda x, y, w, h: quarters[3 if x < w // 2 else 2], back=lambda x, y, w, h: quarters[1 if x < w // 2 else 0],
          right=lambda x, y, w, h: quarters[0 if x < w // 2 else 3], left=lambda x, y, w, h: quarters[2 if x < w // 2 else 1])
        P('peak', top=solid((50, 150, 230)), bottom=solid((30, 100, 170)), all=solid((40, 120, 200)))
        P('stem', all=solid((250, 200, 50)))
        P('hub', all=solid((226, 50, 50)))
        P('blade', top=lambda x, y, w, h: (226, 50, 50) if x < w // 2 - 1 else (50, 150, 230) if x > w // 2 else (250, 200, 50), bottom=lambda x, y, w, h: (170, 30, 30) if x < w // 2 - 1 else (30, 100, 170) if x > w // 2 else (200, 150, 30))
    elif iid == 'mushroom':
        red, red_l, red_d, white, cream = (214, 40, 40), (240, 84, 70), (150, 20, 26), (250, 250, 246), (240, 230, 206)

        def spots(x, y, w, h):
            return white if hsh(x // 2, y // 2, 31) > 0.7 else red_l if (x, y) == (0, 0) else red
        P('cap', top=spots, side=lambda x, y, w, h: red_d if y == h - 1 else white if hsh(x // 2, y, 33) > 0.74 else red, bottom=solid(cream))
        P('captop', top=spots, side=lambda x, y, w, h: red_l if y == 0 else white if hsh(x // 2, y, 35) > 0.74 else red)
        P('gills', all=lambda x, y, w, h: cream if x % 2 else tone(cream, 0.86))
    else:
        raise KeyError(iid)


# ───────────────────────────── the face, the back, an aura ─────────────────────────────
def faces_items():
    F = {}
    lens_l, lens_r = box((-3.5, -5, -4.59), (3, 2, 0), 'lens'), box((0.5, -5, -4.59), (3, 2, 0), 'lens')
    # (the frame a hair in front of the lenses, the temples reach it: nothing in one place with the skin's second layer)
    frame = [box((-4.5, -5.5, -4.68), (9, 3, 0), 'frame'), box((-4.58, -5, -4.68), (0, 1, 5), 'temple'), box((4.58, -5, -4.68), (0, 1, 5), 'temple')]
    # round glasses: a thin gold frame, see-through lenses with a streak of light
    F['glasses'] = ('Okulary', 'Glasses', [{'bone': 'head', 'pivot': [0, 0, 0], 'boxes': frame}, {'bone': 'head', 'pivot': [0, 0, 0], 'clear': True, 'boxes': [lens_l, lens_r]}])
    # sunglasses: black lenses with a shine
    F['sunglasses'] = ('Okulary przeciwsłoneczne', 'Sunglasses', [{'bone': 'head', 'pivot': [0, 0, 0], 'boxes': frame}, G.glint((-2, -4.6, -4.9), 0.5, 2.2)])
    # a ninja's mask over the nose and the mouth, tied at the back – the ends of the knot flutter
    F['ninjamask'] = ('Maska ninja', 'Ninja mask', [
        # (from under the eyes to the chin – it covered the eyes and hung over the chin; the owner, 29 December: smaller masks)
        {'bone': 'head', 'pivot': [0, 0, 0], 'boxes': [box((-4, -3, -4), (8, 2.5, 8), 'mask', inflate=0.27), box((-1, -2.8, 4.2), (2, 2, 1), 'knot')]},
        piece('head', (0.5, -2.2, 4.9), [box((0, -2.2, 4.9), (1, 4, 0), 'tie')], 'dangle', rate=0.8, rot=[20, 0, -14]),
        piece('head', (-0.5, -2.2, 4.9), [box((-1, -2.2, 4.9), (1, 5, 0), 'tie')], 'dangle', rate=1.0, phase=1.4, rot=[26, 0, 12]),
    ])
    # a bandana over the face: red with white dots, its point hanging down over the chin
    F['bandana'] = ('Bandana', 'Bandana', [
        {'bone': 'head', 'pivot': [0, 0, 0], 'boxes': [box((-4, -3, -4), (8, 2, 8), 'cloth', inflate=0.32), box((-3, -1, -4.4), (6, 2, 0), 'point'), box((-1, -2.9, 4.2), (2, 2, 1), 'knot')]},
    ])
    # an eye patch on a strap
    F['eyepatch'] = ('Opaska pirata', 'Eye patch', [
        {'bone': 'head', 'pivot': [0, 0, 0], 'boxes': [box((-4, -5.5, -4), (8, 1, 8), 'strap', inflate=0.3), box((0.5, -5.5, -4.62), (3, 3, 0), 'patch')]},
    ])
    # a visor of light across the eyes: a bright band with a spot that runs along it
    F['cybervisor'] = ('Cyber wizjer', 'Cyber visor', [
        {'bone': 'head', 'pivot': [0, 0, 0], 'boxes': [box((-4, -5.5, -4), (8, 2, 5), 'rim', inflate=0.5)]},
        {'bone': 'head', 'pivot': [0, 0, 0], 'glow': True, 'anim': 'pulse', 'boxes': [box((-4, -5, -4.62), (8, 1, 0), 'beam')]},
    ])
    return {iid: {'slot': 'face', 'name': name, 'nameEn': en, 'density': 2, 'parts': parts} for iid, (name, en, parts) in F.items()}


def paint_face(iid, px, areas, k):
    P = painter(px, areas, k)
    if iid in ('glasses', 'sunglasses'):
        gold = GOLD if iid == 'glasses' else (24, 22, 28)
        gold_l = GOLD_L if iid == 'glasses' else (70, 66, 80)

        def frame(x, y, w, h):
            # two lenses (6 × 4 texture pixels each) in rims, a bridge between them
            for x0 in (2, 10):
                if x0 <= x <= x0 + 5 and 1 <= y <= 4:
                    rim = x in (x0, x0 + 5) or y in (1, 4)
                    corner = (x in (x0, x0 + 5)) and y in (1, 4)
                    if corner and iid == 'glasses':
                        return None
                    if rim:
                        return gold_l if y == 1 else gold
                    if iid == 'sunglasses':
                        return (255, 255, 255) if (x - x0, y) in ((1, 2),) else (60, 64, 84) if x - x0 + y == 5 else (16, 16, 22)
                    return None
            if y == 2 and (8 <= x <= 9 or x in (0, 1, 16, 17)):
                return gold
            return None
        P('frame', front=frame, back=frame)
        P('temple', all=lambda x, y, w, h: gold if y == 0 else None)

        def lens(x, y, w, h):
            return (255, 255, 255, 170) if x - y in (1,) else (190, 226, 255, 70)
        P('lens', front=lens, back=lens)
        star_pane(px, areas, k, 'star', (255, 255, 255), (200, 220, 255))
        star_pane(px, areas, k, 'starside', (255, 255, 255), (200, 220, 255))
    elif iid == 'ninjamask':
        cloth, light, dark, red = (36, 38, 50), (62, 66, 84), (20, 22, 30), (196, 30, 40)

        def mask(x, y, w, h):
            if y == 0:
                return red  # a red hem along the top
            return dark if (x + y * 2) % 7 == 0 else light if y == 1 else cloth
        P('mask', front=mask, side=mask, top=solid(None), bottom=solid(None))
        P('knot', all=solid(red))
        P('tie', all=lambda x, y, w, h: red if y < h - 1 else tone(red, 0.7))
    elif iid == 'bandana':
        red, red_d, white = (206, 36, 44), (150, 20, 30), (248, 244, 236)

        def cloth(x, y, w, h):
            if y == 0:
                return red_d
            return white if (x % 4, y % 4) in ((1, 1), (3, 3)) else red
        P('cloth', front=cloth, side=cloth, top=solid(None), bottom=solid(None))
        P('point', front=lambda x, y, w, h: None if abs(x + 0.5 - w / 2) > (h - y) * 1.5 else white if (x % 4, y % 4) == (1, 1) else red, back=solid(None))
        P('knot', all=solid(red_d))
    elif iid == 'eyepatch':
        black, black_l = (24, 22, 28), (60, 56, 68)
        P('strap', side=lambda x, y, w, h: black, top=solid(None), bottom=solid(None))
        P('patch', front=lambda x, y, w, h: None if (x in (0, w - 1) and y in (0, h - 1)) else black_l if y == 0 else black, back=solid(None))
    elif iid == 'cybervisor':
        steel, dark = (60, 66, 86), (30, 34, 48)
        P('rim', front=lambda x, y, w, h: dark if 1 <= y <= h - 2 else steel, side=lambda x, y, w, h: steel if y in (0, h - 1) else dark, top=solid(steel), bottom=solid(dark), back=solid(None))
        P('beam', front=lambda x, y, w, h: (*mix((60, 240, 255), (255, 60, 220), x / max(1, w - 1)), 255), back=solid(None))
    else:
        raise KeyError(iid)


def straps():
    """Two straps over the shoulders, on the chest (hidden under a chestplate)."""
    return {'bone': 'body', 'pivot': [0, 0, 0], 'hide': 'chest', 'boxes': [box((-3.5, -0.3, -2.5), (1, 8, 0), 'strap'), box((2.5, -0.3, -2.5), (1, 8, 0), 'strap')]}


def backs():
    B = {}
    # a backpack: a flap with a buckle, a pocket, a bottle in the side net, a little hammer swinging on the zip
    B['backpack'] = ('Plecak', 'Backpack', [
        {'bone': 'body', 'pivot': [0, 0, 0], 'boxes': [box((-3, 1, 2), (6, 8, 3), 'pack'), box((-3, 0.6, 2), (6, 3, 3), 'flap', inflate=0.25), box((-2, 5, 5), (4, 3, 1), 'pocket'), box((3, 5, 2.5), (1, 3, 2), 'bottle')]},
        straps(),
        piece('body', (-1, 5.6, 6.1), [box((-2, 5.6, 6.1), (2, 3, 0), 'charm')], 'dangle', rate=0.9),
    ])
    # a sword in its scabbard slung across the back, the hilt over the right shoulder
    B['katana'] = ('Miecz na plecach', 'Sword on the back', [
        {'bone': 'body', 'pivot': [0, 5.5, 2.6], 'rot': [0, 0, -38], 'boxes': [box((-0.5, -5, 0), (1, 13, 1), 'sheath'), box((-1.5, -6, -0.5), (3, 1, 2), 'guard'), box((-0.5, -10, 0), (1, 4, 1), 'hilt'), box((-0.5, -11, 0), (1, 1, 1), 'pommel')]},
        {'bone': 'body', 'pivot': [0, 0, 0], 'hide': 'chest', 'boxes': [box((-4, 0, -2.5), (8, 12, 0), 'sash'), box((-4, 0, 2.5), (8, 12, 0), 'sashback')]},
    ])
    # a jetpack: two tanks, a core between them, blue flames that never quite go out
    B['jetpack'] = ('Plecak odrzutowy', 'Jetpack', [
        {'bone': 'body', 'pivot': [0, 0, 0], 'boxes': [box((-3.5, 1, 2), (3, 8, 3), 'tank'), box((0.5, 1, 2), (3, 8, 3), 'tank'), box((-1, 2, 2), (2, 5, 2), 'core'),
                                                         box((-3, 9, 2.5), (2, 1, 2), 'nozzle'), box((1, 9, 2.5), (2, 1, 2), 'nozzle')]},
        straps(),
        {'bone': 'body', 'pivot': [-2, 10, 3.5], 'scale': 0.5, 'anim': 'flicker', 'glow': True, 'phase': 0.0, 'boxes': [box((-2.5, 0, 0), (5, 6, 0), 'flame'), box((0, 0, -2.5), (0, 6, 5), 'flameside')]},
        {'bone': 'body', 'pivot': [2, 10, 3.5], 'scale': 0.5, 'anim': 'flicker', 'glow': True, 'phase': 2.3, 'boxes': [box((-2.5, 0, 0), (5, 6, 0), 'flame'), box((0, 0, -2.5), (0, 6, 5), 'flameside')]},
    ])
    # a guitar on a strap, its neck over the left shoulder
    B['backguitar'] = ('Gitara na plecach', 'Guitar on the back', [
        {'bone': 'body', 'pivot': [0.5, 7.5, 3.1], 'rot': [0, 180, 30], 'boxes': [box((-4, -1, -1), (8, 6, 2), 'gbody'), box((-3, -4, -1), (6, 3, 2), 'gtop'), box((-1, -15, -0.5), (2, 11, 1), 'gneck'),
                                                                                box((-1.5, -18, -0.75), (3, 3, 1.5), 'ghead')]},
        {'bone': 'body', 'pivot': [0, 0, 0], 'hide': 'chest', 'boxes': [box((-4, 0, -2.5), (8, 12, 0), 'sash')]},
    ])
    # a quiver full of arrows
    B['quiver'] = ('Kołczan', 'Quiver', [
        {'bone': 'body', 'pivot': [1, 5.5, 2.6], 'rot': [0, 0, -24], 'boxes': [box((-1.5, -4, 0), (3, 9, 2), 'quiver'), box((-1.5, -7, 0.5), (1, 3, 1), 'arrow'), box((-0.25, -8, 0.5), (1, 4, 1), 'arrow2'), box((0.75, -6.5, 0.5), (1, 3, 1), 'arrow')]},
        {'bone': 'body', 'pivot': [0, 0, 0], 'hide': 'chest', 'boxes': [box((-4, 0, -2.5), (8, 12, 0), 'sash')]},
    ])
    # a round shield with the hammer on it
    B['backshield'] = ('Tarcza na plecach', 'Shield on the back', [
        {'bone': 'body', 'pivot': [0, 0, 0], 'boxes': [box((-4.5, 0.5, 2.3), (9, 10, 1), 'shield'), box((-1, 4.5, 3.2), (2, 2, 1), 'boss')]},
        straps(),
    ])
    return {iid: {'slot': 'back', 'name': name, 'nameEn': en, 'density': 2, 'parts': parts} for iid, (name, en, parts) in B.items()}


def diagonal_sash(colour, dark, flip=False):
    """A strap across the chest from one shoulder to the other hip (on a pane as big as the chest)."""
    def fn(x, y, w, h):
        d = (x if not flip else w - 1 - x) - y * (w - 3) / (h - 1)
        if -0.5 <= d < 2.5:
            return dark if d < 0.5 or d >= 1.9 else colour
        return None
    return fn


def paint_back(iid, px, areas, k):
    P = painter(px, areas, k)
    leather, leather_d = (120, 76, 44), (78, 46, 26)
    P('strap', front=lambda x, y, w, h: leather_d if x == 0 else leather, back=solid(None))
    if iid == 'backpack':
        blue, blue_l, blue_d, orange, grey = (44, 110, 190), (84, 150, 226), (26, 72, 136), (244, 150, 40), (200, 204, 214)

        def back_face(x, y, w, h):
            if x in (0, w - 1) or y == h - 1:
                return blue_d
            return blue_l if (x + y) % 9 == 0 else blue
        P('pack', back=back_face, top=solid(blue_l), bottom=solid(blue_d), all=lambda x, y, w, h: blue_d if y == h - 1 else blue)

        def flap(x, y, w, h):
            if y == h - 1:
                return blue_d
            if abs(x + 0.5 - w / 2) < 1 and y >= h - 3:
                return raw(grey)  # the buckle
            return orange if y == 0 else blue_l
        P('flap', back=flap, top=lambda x, y, w, h: orange if y == h - 1 else blue_l, bottom=solid(None), all=lambda x, y, w, h: blue_d if y == h - 1 else blue_l)
        P('pocket', back=lambda x, y, w, h: raw(grey) if y == 1 and 1 <= x <= w - 2 else blue_d if x in (0, w - 1) or y in (0, h - 1) else orange, all=solid(blue_d))
        P('bottle', all=lambda x, y, w, h: (250, 250, 250) if y == 0 else (90, 210, 240) if y < h - 1 else (50, 150, 190))
        charm = rows_at(TINY_HAMMER, {'#': GOLD})
        P('charm', front=charm, back=charm)
    elif iid == 'katana':
        red, red_d, gold, wrap, wrap_d, steel = (150, 24, 34), (100, 14, 22), GOLD, (30, 28, 36), (236, 232, 222), (200, 204, 214)
        P('sheath', all=lambda x, y, w, h: gold if y in (1, 2) or y >= h - 2 else red_d if x == 0 else red)
        P('guard', all=solid(gold), top=framed(GOLD_L, GOLD_D), bottom=solid(GOLD_D))
        P('hilt', all=lambda x, y, w, h: wrap_d if (x + y) % 2 else wrap)
        P('pommel', all=solid(gold))
        P('sash', front=diagonal_sash(leather, leather_d), back=solid(None))
        P('sashback', back=diagonal_sash(leather, leather_d), front=solid(None))
    elif iid == 'jetpack':
        steel, light, dark, red, yellow = (170, 176, 190), (214, 220, 232), (100, 106, 122), (214, 44, 44), (250, 204, 60)
        P('tank', back=lambda x, y, w, h: dark if y in (0, h - 1) else yellow if y in (3, 4) and x % 2 == 0 else (40, 40, 48) if y in (3, 4) else light if x == 1 else steel,
          top=solid(red), bottom=solid(dark), all=lambda x, y, w, h: dark if y in (0, h - 1) else steel)
        P('core', back=lambda x, y, w, h: (90, 240, 120) if (x, y) == (1, 2) else red if (x, y) == (2, 2) else dark, all=solid(dark))
        P('nozzle', all=solid(dark), bottom=solid((255, 170, 60)))
        rows = ['.OYO.', 'oYWYo', '.OYO.', '.oYo.', '..O..', '..o..']
        star_pane(px, areas, k, 'flame', (120, 220, 255), (60, 130, 255), rows)
        star_pane(px, areas, k, 'flameside', (120, 220, 255), (60, 130, 255), rows)
    elif iid == 'backguitar':
        G.paint_prop('guitar', px, areas, k)
        P('sash', front=diagonal_sash((36, 34, 44), (20, 18, 26), flip=True), back=solid(None))
    elif iid == 'quiver':
        hide, hide_l, hide_d, wood, feather, feather2 = (140, 90, 50), (176, 122, 74), (94, 56, 28), (190, 150, 96), (240, 240, 244), (214, 50, 56)
        P('quiver', all=lambda x, y, w, h: GOLD if y in (0, 1) else hide_d if y == h - 1 or (x + y) % 7 == 0 else hide_l if x == 1 else hide, top=solid(hide_d), bottom=solid(hide_d))
        P('arrow', all=lambda x, y, w, h: feather if y < h - 2 and (x + y) % 2 == 0 else feather2 if y < h - 2 else wood)
        P('arrow2', all=lambda x, y, w, h: feather2 if y < h - 3 and (x + y) % 2 == 0 else feather if y < h - 3 else wood)
        P('sash', front=diagonal_sash(leather, leather_d), back=solid(None))
    elif iid == 'backshield':
        wood, wood_d, steel, steel_l, steel_d = (150, 100, 56), (104, 66, 34), (176, 182, 196), (224, 228, 238), (108, 114, 130)
        mark, msize = hammer_stamp((255, 214, 90), (160, 100, 10))

        def shield(x, y, w, h):
            cx, cy = (w - 1) / 2, (h - 1) / 2
            r = math.hypot((x - cx) / (w / 2), (y - cy) / (h / 2))
            if r > 1.02:
                return None
            if r > 0.84:
                return steel_l if y < cy and x < cx else steel_d if y > cy and x > cx else steel
            m = mark.get((x - (w - msize[0]) // 2, y - (h - msize[1]) // 2))
            if m:
                return raw(m)
            return wood_d if x % 4 == 0 else wood
        P('shield', back=shield, front=lambda x, y, w, h: None if shield(x, y, w, h) is None else wood_d, all=solid(steel_d))
        P('boss', all=solid(steel), back=lambda x, y, w, h: steel_l if (x, y) == (0, 0) else steel)
    else:
        raise KeyError(iid)


GROUND = 23.7  # just above the ground under the feet (the model's y 24)


def auras():
    A = {}
    # a circle of runes on the ground: two rings turning against each other, sparks rising round the player
    A['magiccircle'] = ('Magiczny krąg', 'Magic circle', 2, [
        {'bone': 'root', 'pivot': [0, GROUND, 0], 'anim': 'spin', 'rate': 0.5, 'glow': True, 'boxes': [box((-14, 0, -14), (28, 0, 28), 'circle')]},
        {'bone': 'root', 'pivot': [0, GROUND - 0.25, 0], 'anim': 'spin', 'rate': -0.9, 'glow': True, 'boxes': [box((-9, 0, -9), (18, 0, 18), 'inner')]},
        *[pane_star('root', (0, 19 - i * 6, 10 + i % 2 * 2), 'orbit', phase=round(i * math.tau / 4, 4), rate=0.55 + i * 0.1) for i in range(4)],
    ])
    # stars going round the player at every height, each at its own speed
    A['stars'] = ('Gwiezdny wir', 'Star swirl', 1, [
        *[pane_star('root', (0, (20, 12, 3, -5, 8, 16)[i], (11, 13, 12, 10, 15, 14)[i]), 'orbit', size=5, scale=(0.7, 0.55, 0.8, 0.6, 0.5, 0.65)[i], phase=round(i * math.tau / 6 * 2.4, 4),
                    rate=(0.8, -0.6, 0.7, -0.9, 0.5, -0.75)[i], tex=('star', 'star2')[i % 2]) for i in range(6)],
        {'bone': 'root', 'pivot': [0, GROUND, 0], 'anim': 'spin', 'rate': 0.4, 'glow': True, 'boxes': [box((-12, 0, -12), (24, 0, 24), 'dust')]},
    ])
    # three little planets on their rounds – one with a ring – and a tiny sun that glows
    A['planets'] = ('Układ planetarny', 'Planets', 1, [
        {'bone': 'root', 'pivot': [0, 6, 0], 'anim': 'spin', 'rate': 1.6, 'boxes': [box((9, -1.5, -1.5), (3, 3, 3), 'earth')]},
        {'bone': 'root', 'pivot': [0, 10, 0], 'anim': 'spin', 'rate': -1.1, 'phase': 2.1, 'rot': [8, 0, 0], 'boxes': [box((12, -2, -2), (4, 4, 4), 'saturn'), box((10, 0, -4), (8, 0, 8), 'saturnring')]},
        {'bone': 'root', 'pivot': [0, 1, 0], 'anim': 'spin', 'rate': 2.3, 'phase': 4.0, 'rot': [-10, 0, 0], 'boxes': [box((-11, -1, -1), (2, 2, 2), 'mars')]},
        {'bone': 'root', 'pivot': [0, -13, 0], 'anim': 'float', 'rate': 0.6, 'glow': True, 'boxes': [box((-1.5, -1.5, -1.5), (3, 3, 3), 'sun')]},
        pane_star('root', (0, -13, 0), 'flicker', size=9, scale=1.0, tex='corona'),
    ])
    # a shield of energy round the player: a see-through shell of hexagons that breathes
    A['bubble'] = ('Tarcza energii', 'Energy shield', 1, [
        {'bone': 'root', 'pivot': [0, 7, 0], 'anim': 'shimmer', 'glow': True, 'boxes': [box((-10, -18, -10), (20, 35, 20), 'shell')]},
    ])
    # paper lanterns floating round the player, each bobbing by itself
    A['lanterns'] = ('Lampiony', 'Lanterns', 2, [
        {'bone': 'root', 'pivot': [0, GROUND, 0], 'anim': 'spin', 'rate': 0.35, 'glow': True, 'boxes': [box((-10, 0, -10), (20, 0, 20), 'light')]},
        *[{'bone': 'root', 'pivot': [round(12 * math.sin(i * math.tau / 4 + 0.6), 3), (GROUND - 22, GROUND - 14, GROUND - 26, GROUND - 17)[i], round(12 * math.cos(i * math.tau / 4 + 0.6), 3)], 'anim': 'float',
           'parent': 0, 'phase': round(i * 1.9, 3), 'rate': 1.2, 'glow': True,
           'boxes': [box((-1.5, -2, -1.5), (3, 4, 3), 'lantern'), box((-1, -2.5, -1), (2, 0.5, 2), 'cap'), box((-1, 2, -1), (2, 0.5, 2), 'cap'), box((0, 2.5, -0.5), (0, 2, 1), 'tassel')]} for i in range(4)],
    ])
    # a ring of little flames on the ground, each flickering by itself
    A['firering'] = ('Krąg ognia', 'Ring of fire', 1, [
        {'bone': 'root', 'pivot': [0, GROUND, 0], 'anim': 'spin', 'rate': 0.6, 'glow': True, 'boxes': [box((-11, 0, -11), (22, 0, 22), 'embers')]},
        *[{'bone': 'root', 'pivot': [round(10 * math.sin(i * math.tau / 8), 3), GROUND, round(10 * math.cos(i * math.tau / 8), 3)], 'rot': [0, i * 45, 0], 'scale': 0.75, 'anim': 'flicker', 'parent': 0,
           'phase': round(i * 1.7, 3), 'glow': True, 'boxes': [box((-2.5, -6, 0), (5, 6, 0), 'flame'), box((0, -6, -2.5), (0, 6, 5), 'flameside')]} for i in range(8)],
    ])
    return {iid: {'slot': 'aura', 'name': name, 'nameEn': en, 'density': density, 'parts': parts} for iid, (name, en, density, parts) in A.items()}


RUNES = ['#.#', '.#.', '#.#'], ['###', '#..', '###'], ['.#.', '###', '.#.'], ['#.#', '###', '..#'], ['##.', '.#.', '.##'], ['#..', '###', '..#']


def ring_texture(px, rect, colour, light, rings, runes=0, spokes=0, star=0, seed=1, fade=0.0):
    """A flat magic circle painted into `rect` (both the top and the bottom of a flat box get it): thin rings at the
    given radii (0…1), runes between the two outer ones, spokes, a star of `star` points."""
    x0, y0, x1, y1 = (round(v) for v in rect)
    n = x1 - x0
    c = (n - 1) / 2
    for y in range(n):
        for x in range(n):
            dx, dy = x - c, y - c
            r = math.hypot(dx, dy) / (n / 2)
            a = math.atan2(dy, dx)
            alpha = 0
            col = colour
            for rr in rings:
                d = abs(r - rr) * n / 2
                if d < 0.75:
                    alpha, col = 255, light
                elif d < 1.6:
                    alpha = max(alpha, 150)
            if spokes and 0.2 < r < rings[-1] and abs(math.sin(a * spokes / 2)) < 0.035 / max(0.15, r):
                alpha, col = max(alpha, 210), light
            if star and r < rings[-1]:
                # the edges of a star polygon: lines between every second point
                for i in range(star):
                    a0, a1 = i * math.tau / star, (i + 2) * math.tau / star
                    p0 = (math.cos(a0) * rings[-1], math.sin(a0) * rings[-1])
                    p1 = (math.cos(a1) * rings[-1], math.sin(a1) * rings[-1])
                    px_, py_ = dx / (n / 2), dy / (n / 2)
                    ex, ey = p1[0] - p0[0], p1[1] - p0[1]
                    t = max(0, min(1, ((px_ - p0[0]) * ex + (py_ - p0[1]) * ey) / (ex * ex + ey * ey)))
                    if math.hypot(px_ - p0[0] - t * ex, py_ - p0[1] - t * ey) * n / 2 < 0.7:
                        alpha, col = max(alpha, 235), light
            if runes and len(rings) >= 2 and rings[0] > r > rings[1]:
                seg = int((a + math.pi) / math.tau * runes) % runes
                mid_a = (seg + 0.5) / runes * math.tau - math.pi
                mid_r = (rings[0] + rings[1]) / 2 * n / 2
                lx, ly = dx - math.cos(mid_a) * mid_r, dy - math.sin(mid_a) * mid_r
                gx, gy = round(lx + 1), round(ly + 1)
                if 0 <= gx < 3 and 0 <= gy < 3 and RUNES[(seg * 5 + seed) % len(RUNES)][gy][gx] == '#':
                    alpha, col = 255, (255, 255, 255)
            if fade and alpha == 0 and r < 1:
                alpha = round(fade * 255 * (1 - r) ** 1.5)
            if alpha:
                px[x0 + x, y0 + y] = (*col, alpha)


def flat_faces(areas, key, k):
    f = G.faces(*areas[key]['uv'], areas[key]['size'], k)
    return f['top'], f['bottom']


def paint_aura(iid, px, areas, k):
    P = painter(px, areas, k)
    if iid == 'magiccircle':
        violet, light = (170, 90, 255), (226, 190, 255)
        for rect in flat_faces(areas, 'circle', k):
            ring_texture(px, rect, violet, light, (0.96, 0.74, 0.7), runes=14, star=0, seed=2, fade=0.12)
        for rect in flat_faces(areas, 'inner', k):
            ring_texture(px, rect, (255, 120, 220), (255, 214, 246), (0.95, 0.5), star=6, fade=0.1)
        star_pane(px, areas, k, 'star', light, violet)
        star_pane(px, areas, k, 'starside', light, violet)
    elif iid == 'stars':
        star_pane(px, areas, k, 'star', (255, 246, 190), (255, 214, 110))
        star_pane(px, areas, k, 'starside', (255, 246, 190), (255, 214, 110))
        star_pane(px, areas, k, 'star2', (214, 236, 255), (120, 190, 255))
        star_pane(px, areas, k, 'star2side', (214, 236, 255), (120, 190, 255))
        for rect in flat_faces(areas, 'dust', k):
            x0, y0, x1, y1 = (round(v) for v in rect)
            n = x1 - x0
            for y in range(n):
                for x in range(n):
                    r = math.hypot(x - (n - 1) / 2, y - (n - 1) / 2) / (n / 2)
                    if 0.55 < r < 1 and hsh(x, y, 77) > 0.86:
                        px[x0 + x, y0 + y] = (*((255, 246, 190) if hsh(x, y, 5) > 0.5 else (170, 214, 255)), 230 if hsh(x, y, 9) > 0.5 else 130)
    elif iid == 'planets':
        P('earth', all=lambda x, y, w, h: (70, 190, 90) if hsh(x, y, 3) > 0.55 else (250, 250, 250) if y == 0 and x == 1 else (50, 120, 230))
        P('saturn', all=lambda x, y, w, h: (236, 200, 130) if y % 2 == 0 else (206, 160, 96))
        for rect in flat_faces(areas, 'saturnring', k):
            ring_texture(px, rect, (236, 214, 170), (255, 240, 200), (0.95, 0.78))
        P('mars', all=lambda x, y, w, h: (214, 96, 60) if (x + y) % 2 else (176, 70, 44))
        P('sun', all=lambda x, y, w, h: (255, 255, 220, 255) if (x, y) == (1, 1) else (255, 214, 90, 255))
        star_pane(px, areas, k, 'corona', (255, 236, 150), (255, 170, 60), ['....a....', '.a..b..a.', '..b.b.b..', '...bWb...', 'abbWWWbba', '...bWb...', '..b.b.b..', '.a..b..a.', '....a....'])
        star_pane(px, areas, k, 'coronaside', (255, 236, 150), (255, 170, 60), ['....a....', '.a..b..a.', '..b.b.b..', '...bWb...', 'abbWWWbba', '...bWb...', '..b.b.b..', '.a..b..a.', '....a....'])
    elif iid == 'bubble':
        cyan, light = (90, 220, 255), (220, 250, 255)

        def hexes(x, y, w, h):
            # a honeycomb: bright lines, a faint fill; the corners of every face fade out, so the shell reads as round
            fx, fy = (x + 0.5) / w - 0.5, (y + 0.5) / h - 0.5
            round_off = max(0.0, 1 - (abs(fx * 2) ** 4 + abs(fy * 2) ** 4))
            if round_off <= 0.05:
                return None
            row = y // 3
            xx = x + (3 if row % 2 else 0)
            line = (y % 3 == 0 and xx % 6 in (1, 2, 3)) or (y % 3 != 0 and xx % 6 in (0, 4))
            a = (170 if line else 26) * round_off
            return (*(light if line else cyan), round(a))
        P('shell', all=hexes)
    elif iid == 'lanterns':
        red, red_l, gold, dark = (236, 70, 50), (255, 150, 90), (255, 214, 110), (120, 30, 24)
        P('lantern', side=lambda x, y, w, h: (*gold, 255) if x == w // 2 and 1 <= y < h - 1 else (*(red_l if 1 <= y < h - 1 and x % 2 else red), 255), top=solid((*dark, 255)), bottom=solid((*dark, 255)))
        P('cap', all=solid((*dark, 255)))
        P('tassel', all=lambda x, y, w, h: (*gold, 255) if y % 2 == 0 else (*red, 255))
        for rect in flat_faces(areas, 'light', k):
            ring_texture(px, rect, (255, 170, 90), (255, 220, 150), (0.9,), fade=0.3)
    elif iid == 'firering':
        for rect in flat_faces(areas, 'embers', k):
            ring_texture(px, rect, (255, 120, 40), (255, 214, 110), (0.93, 0.86), fade=0.18)
        star_pane(px, areas, k, 'flame', (255, 150, 40), (232, 70, 20), FLAME5)
        star_pane(px, areas, k, 'flameside', (255, 150, 40), (232, 70, 20), FLAME5)
    else:
        raise KeyError(iid)


# ───────────────────────────── wings, halos, trails ─────────────────────────────
WINGS = {
    'batwings': ('Nietoperza', 'Bat', dict(width=16, height=20, top=-6, cuts=(7, 12))),
    'fairy': ('Wróżki', 'Fairy', dict(width=14, height=20, top=-7, cuts=(5, 10))),
    'mech': ('Mechaniczne', 'Mechanical', dict(width=16, height=20, top=-6, cuts=(6, 11))),
    'galaxy': ('Galaktyczne', 'Galaxy', dict()),
}
WING_STYLES = {
    # leather like the dragon's, but lighter and quicker
    'batwings': {'rest': 24, 'spread': 6, 'idle': 5, 'beat': 32, 'tempo': 1.15, 'lag': 0.7, 'curl': 1.4, 'lift': 0.6, 'shape': 1, 'shiver': 0, 'tuck': 32},
    # a fairy's: fast little flutters that never quite stop
    'fairy': {'rest': 18, 'spread': 12, 'idle': 10, 'beat': 26, 'tempo': 2.4, 'lag': 0.2, 'curl': 0.4, 'lift': 0.12, 'shape': 2, 'shiver': 1.2, 'tuck': 30},
    # a machine: stiff plates, slow and exact
    'mech': {'rest': 30, 'spread': 10, 'idle': 3, 'beat': 22, 'tempo': 0.7, 'lag': 0.45, 'curl': 0.9, 'lift': 0.3, 'shape': 1, 'shiver': 0, 'tuck': 24},
    # wide and calm like the angel's
    'galaxy': {'rest': 26, 'spread': 6, 'idle': 5, 'beat': 28, 'tempo': 0.9, 'lag': 0.66, 'curl': 1.4, 'lift': 0.55, 'shape': 0, 'shiver': 0.4, 'tuck': 26},
}


def wing_picture(kind, w, h):
    """A new wing as seen from behind with its root on the left (gen_cosmetics.wing_shape passes these on)."""
    if kind in MORE.WINGS:
        return MORE.wing_picture(kind, w, h)
    if kind == 'batwings':
        return G.bat_wing(w, h, bone=(30, 26, 38), bone_light=(78, 68, 96), skin_light=(96, 78, 124), skin=(58, 46, 80), skin_dark=(32, 26, 48), claw=(214, 208, 226))
    if kind == 'galaxy':
        src = G.wing_shape('angel', w, h)
        out = Image.new('RGBA', src.size, (0, 0, 0, 0))
        s, o = src.load(), out.load()
        for y in range(h):
            for x in range(w):
                r, g, b, a = s[x, y]
                if not a:
                    continue
                lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255
                t = x / max(1, w - 1) * 0.75 + y / max(1, h - 1) * 0.25
                base = mix((60, 40, 150), (40, 110, 230), t * 2) if t < 0.5 else mix((40, 110, 230), (236, 80, 200), (t - 0.5) * 2)
                c = tone(base, 0.35 + lum * 0.95) if lum > 0.62 else (20, 16, 60)
                if lum > 0.62 and hsh(x, y, 41) > 0.93:
                    c = (255, 255, 255)
                elif lum > 0.62 and hsh(x, y, 43) > 0.95:
                    c = (255, 236, 170)
                o[x, y] = (*c, 255)
        return out
    if kind == 'fairy':
        mask = G.smooth_mask(w, h, [('ellipse', (-0.25, -0.02, 1.0, 0.62)), ('ellipse', (-0.3, 0.42, 0.72, 1.0))])
        dist = G.edge_distance(mask)

        def colour(x, y):
            fx, fy = x / max(1, w - 1), y / max(1, h - 1)
            base = mix((255, 170, 220), (150, 240, 220), fx) if fy < 0.55 else mix((200, 170, 255), (150, 220, 255), fx)
            d = dist.get((x, y), 5)
            # veins fanning out from the root, a pale rim
            ang = math.atan2(y - h * (0.3 if fy < 0.55 else 0.62), x + 2)
            if abs(math.sin(ang * 7)) < 0.16 and d > 1.2:
                return tone(base, 0.72)
            if d < 2.2:
                return mix(base, (255, 255, 255), 0.6)
            if hsh(x, y, 61) > 0.955:
                return (255, 255, 255)
            return base
        return G.wing_mask_colours(mask, colour, (250, 250, 255))
    if kind == 'mech':
        im = Image.new('RGBA', (w, h), (0, 0, 0, 0))
        d = ImageDraw.Draw(im)
        X = lambda f: f * (w - 1)  # noqa: E731
        Y = lambda f: f * (h - 1)  # noqa: E731
        steel, light, dark, line, cyan = (150, 158, 176), (206, 212, 226), (92, 98, 116), (44, 48, 62), (90, 240, 255)
        # five plates fanning out from the arm, the outer ones longer – each with a lit edge
        n = 5
        for i in range(n - 1, -1, -1):
            f = i / (n - 1)
            x = X(0.1 + f * 0.72)
            top = Y(0.2 - f * 0.1)
            bottom = Y(0.56 + f * 0.42)
            lean = 2 + f * 3.5
            d.polygon([(x - 3, top), (x + 3, top), (x + 3.5 + lean, bottom - 4), (x + 1 + lean, bottom), (x - 2 + lean * 0.6, bottom - 4)], fill=(*(steel if i % 2 else light), 255), outline=(*line, 255))
            d.line([(x + 0.5, top + 3), (x + 0.5 + lean * 0.75, bottom - 4)], fill=(*cyan, 255))
        arm = [(0, Y(0.3)), (X(0.3), Y(0.08)), (X(0.62), 0), (w - 1, Y(0.1)), (X(0.86), Y(0.24)), (X(0.5), Y(0.28)), (X(0.2), Y(0.4)), (0, Y(0.46))]
        d.polygon(arm, fill=(*dark, 255), outline=(*line, 255))
        px = im.load()
        for fx, fy in ((0.12, 0.34), (0.3, 0.18), (0.5, 0.12), (0.7, 0.1), (0.88, 0.16)):
            x, y = round(X(fx)), round(Y(fy))
            if px[x, y][3]:
                px[x, y] = (*cyan, 255)  # lamps along the arm
                if x + 1 < w and px[x + 1, y][3]:
                    px[x + 1, y] = (*light, 255)
        return im
    raise KeyError(kind)


# (light, middle, dark) of the ring and the glow under it – like gen_cosmetics.HALOS
HALOS = {
    'haloneon': ((200, 255, 255), (60, 240, 255), (255, 60, 220), (120, 220, 255)),
    'halonature': ((214, 255, 170), (110, 210, 90), (40, 130, 60), (150, 240, 130)),
    'halostar': ((255, 255, 255), (190, 214, 255), (110, 130, 236), (200, 220, 255)),
}
HALO_NAMES = {'haloneon': ('Neonowa', 'Neon'), 'halonature': ('Leśna', 'Forest'), 'halostar': ('Gwiezdna', 'Starry')}
HALO_SPIN = {'haloneon': 2.2, 'halonature': 0.45, 'halostar': -1.0}
HALO_SPARKS = {'haloneon': (4, 2.0), 'halonature': (2, 0.5), 'halostar': (5, -1.1)}


def rgb(c):
    return c[0] << 16 | c[1] << 8 | c[2]


TRAILS = {
    'notes': {'name': 'Nutki', 'nameEn': 'Notes', 'particles': [
        {'type': 'note', 'every': 2}, {'type': 'dust', 'every': 1, 'count': 3, 'size': 1.3, 'colors': [0x6EE7FF, 0xFF7AD9, 0xFFE06E, 0x8CFF9A]}]},
    'electric': {'name': 'Błyskawice', 'nameEn': 'Lightning', 'particles': [
        {'type': 'electric_spark', 'every': 1, 'count': 3}, {'type': 'dust', 'every': 1, 'count': 3, 'size': 1.2, 'colors': [0x7FE9FF, 0xFFFFFF, 0xFFF27A]}]},
    'magic': {'name': 'Magia', 'nameEn': 'Magic', 'particles': [
        {'type': 'enchant', 'every': 1, 'count': 3}, {'type': 'dust', 'every': 1, 'count': 3, 'size': 1.4, 'colors': [0xB46BFF, 0xE3B8FF, 0x7A3DF0]}]},
    'cherry': {'name': 'Płatki wiśni', 'nameEn': 'Cherry petals', 'particles': [
        {'type': 'cherry', 'every': 1, 'count': 2}, {'type': 'dust', 'every': 1, 'count': 2, 'size': 1.3, 'colors': [0xFFC2D9, 0xFF8FB8, 0xFFE3EE]}]},
    'stardust': {'name': 'Gwiezdny pył', 'nameEn': 'Stardust', 'particles': [
        {'type': 'firework', 'every': 2}, {'type': 'end_rod', 'every': 3}, {'type': 'dust', 'every': 1, 'count': 5, 'size': 1.5, 'colors': [0x4F6BFF, 0xB07BFF, 0xFFFFFF, 0x6EE7FF]}]},
}


# ───────────────────────────── what gen_cosmetics takes from here ─────────────────────────────
def items():
    """Every new item, in the order the launcher shows them: more wings, halos, hats and pets, then the new slots."""
    out = {}
    for wid, (name, en, shape) in WINGS.items():
        out[wid] = {'slot': 'wings', 'name': name, 'nameEn': en, 'density': 2, 'parts': G.wing_parts(**shape)}
    for hid, (name, en) in HALO_NAMES.items():
        out[hid] = {'slot': 'halo', 'name': name, 'nameEn': en, 'density': 1, 'glow': True, 'parts': G.halo_parts(hid)}
    out.update(hats())
    out.update(pets())
    out.update(clothes())
    out.update(faces_items())
    out.update(backs())
    out.update(auras())
    out.update(MORE.load())
    return out


PAINTED_HERE = ('shirt', 'pants', 'shoes', 'hands', 'neck', 'face', 'back', 'aura')


def paints(iid, item):
    """Does this file paint the item's texture (True) or gen_cosmetics itself?"""
    return item['slot'] in PAINTED_HERE or (item['slot'] in ('hat', 'pet') and iid in NEW)


NEW = set()


def paint(iid, item, px, areas, k):
    slot = item['slot']
    if MORE.paints(iid):
        MORE.paint(iid, item, px, areas, k)
    elif slot in ('shirt', 'pants', 'shoes'):
        paint_clothes(iid, item, px, areas, k)
    elif slot == 'hat':
        paint_hat(iid, px, areas, k)
    elif slot == 'pet':
        paint_pet(iid, px, areas, k)
    elif slot == 'face':
        paint_face(iid, px, areas, k)
    elif slot == 'back':
        paint_back(iid, px, areas, k)
    elif slot == 'aura':
        paint_aura(iid, px, areas, k)


# where each bone is on the launcher's flat figure (skin pixels from the neck: the figure's (8, 8))
BONE_AT = {'head': (0, 0), 'body': (0, 0), 'rightArm': (-5, 2), 'leftArm': (5, 2), 'rightLeg': (-2, 12), 'leftLeg': (2, 12), 'root': (0, 0)}
PX = 4


def project_worn(item, tex, areas, view):
    """Clothes (or a thing on the face or the back) seen straight from the front or from behind on the launcher's flat
    figure: the front (back) faces of the boxes, far ones first. What a flat picture cannot show is left out: what is
    wholly on the far side of the figure, slim sleeves, what comes and goes."""
    k = item['density']
    slot = item['slot']
    boxes = []
    for part in item['parts']:
        if part.get('anim') in ('glint', 'orbit', 'blink') or part.get('arms') == 'slim':
            continue
        ox_, oy_ = BONE_AT[part['bone']]
        cx, cy, cz = part['pivot']
        s = part.get('scale', 1)
        rot = part.get('rot')
        for b in part['boxes']:
            (ox, oy, oz), (w, h, d), g = b['origin'], b['size'], b['inflate']
            corners = [(x, y, z) for x in (ox - g, ox + w + g) for y in (oy - g, oy + h + g) for z in (oz - g, oz + d + g)]
            if rot:
                rz = math.radians(rot[2])
                ry = math.radians(rot[1])
                corners = [(x * math.cos(ry) + z * math.sin(ry), y, -x * math.sin(ry) + z * math.cos(ry)) for x, y, z in corners]
                corners = [(x * math.cos(rz) - y * math.sin(rz), x * math.sin(rz) + y * math.cos(rz), z) for x, y, z in corners]
            xs, ys, zs = zip(*[(ox_ + cx + x * s, oy_ + cy + y * s, cz + z * s) for x, y, z in corners])
            if slot not in ('back', 'aura'):
                if view == 'front' and min(zs) >= 0:
                    continue
                if view == 'back' and max(zs) <= 0:
                    continue
            boxes.append((min(xs), min(ys), min(zs), max(xs), max(ys), max(zs), b, rot))
    if not boxes:
        return None, None
    x0 = min(b[0] for b in boxes)
    x1 = max(b[3] for b in boxes)
    # (the neck is under the head; `tall`: a thing that stands up over the head – balloons, a banner – is shown whole)
    y0 = max(-1.0, min(b[1] for b in boxes)) if slot in ('shirt', 'back', 'neck') and not item.get('tall') else min(b[1] for b in boxes)
    y1 = max(b[4] for b in boxes)
    out = Image.new('RGBA', (math.ceil((x1 - x0) * PX), math.ceil((y1 - y0) * PX)), (0, 0, 0, 0))
    order = sorted(boxes, key=lambda b: -b[2] if view == 'front' else b[5])
    for bx0, by0, bz0, bx1, by1, bz1, b, rot in order:
        name = 'front' if view == 'front' else 'back'
        turned = rot and abs(rot[1]) == 180  # (a thing hung on the back the other way round shows its front from behind)
        if turned:
            name = 'back' if name == 'front' else 'front'
        f = G.faces(*areas[b['tex']]['uv'], b['size'], k)[name]
        face = tex.crop(tuple(round(v) for v in f))
        if face.width == 0 or face.height == 0:
            continue
        if b['mirror'] != bool(turned):
            face = face.transpose(Image.FLIP_LEFT_RIGHT)
        if rot and rot[2]:
            # leaning: the face is turned in the picture's plane (the other way round seen from behind)
            fw, fh = round(b['size'][0] * PX + b['inflate'] * 2 * PX), round(b['size'][1] * PX + b['inflate'] * 2 * PX)
            face = face.resize((max(1, fw), max(1, fh)), Image.NEAREST).rotate(-rot[2] if view == 'front' else rot[2], resample=Image.NEAREST, expand=True)
            w, h = face.size
            midx = (bx0 + bx1) / 2 if view == 'front' else -(bx0 + bx1) / 2
            left = (midx - (x0 if view == 'front' else -x1)) * PX - w / 2
            top = ((by0 + by1) / 2 - y0) * PX - h / 2
            out.alpha_composite(face, (max(0, round(left)), max(0, round(top))))
            continue
        w, h = round((bx1 - bx0) * PX), round((by1 - by0) * PX)
        face = face.resize((max(1, w), max(1, h)), Image.NEAREST)
        left = bx0 - x0 if view == 'front' else x1 - bx1
        top = by0 - y0
        if top < 0:
            if round(-top * PX) >= face.height:
                continue
            face = face.crop((0, round(-top * PX), face.width, face.height))
            top = 0
        if face.height > 0:
            out.alpha_composite(face, (round(left * PX), round(top * PX)))
    place = {'x': round(8 + (x0 if view == 'front' else -x1), 3), 'y': round(8 + y0, 3), 'w': round(x1 - x0, 3), 'h': round(y1 - y0, 3)}
    return out, place


def aura_picture(iid, item, tex, areas):
    """An aura round the launcher's figure: the circle on the ground seen from the side (a flat ellipse), what floats
    and goes round drawn where it rests."""
    k = item['density']
    left, top, wide, high = -6, -8, 28, 41  # skin pixels: room on both sides of the figure, over its head and down to its feet
    out = Image.new('RGBA', (wide * PX, high * PX), (0, 0, 0, 0))
    for part in item['parts']:
        cx, cy, cz = part['pivot']
        s = part.get('scale', 1)
        for b in part['boxes']:
            (ox, oy, oz), (w, h, d) = b['origin'], b['size']
            f = G.faces(*areas[b['tex']]['uv'], b['size'], k)
            if h == 0 and w > 0 and d > 0:
                face = tex.crop(tuple(round(v) for v in f['top']))
                pw, ph = round(w * s * PX), max(2, round(d * s * PX * 0.26))
                face = face.resize((pw, ph), Image.BILINEAR)
                x = (cx + ox * s - left + 8) * PX
                # (the circle lies under the feet: its far half shows behind the legs, the picture ends at the ground)
                y = min((cy + oy * s - top + 8) * PX - ph / 2, high * PX - ph)
            elif w == 0:
                continue
            else:
                face = tex.crop(tuple(round(v) for v in f['front']))
                if face.width == 0 or face.height == 0:
                    continue
                pw, ph = max(1, round(w * s * PX)), max(1, round(h * s * PX))
                face = face.resize((pw, ph), Image.NEAREST)
                # what goes round stands at its place on the round; seen from the front the round is a flat ellipse
                x = (cx + ox * s - left + 8) * PX
                y = (cy + oy * s - top + 8) * PX
                if part.get('anim') == 'orbit':
                    a = part.get('phase', 0)
                    r = math.hypot(cx, cz)
                    x = (math.sin(a) * r + ox * s - left + 8) * PX
            layer = Image.new('RGBA', out.size, (0, 0, 0, 0))
            layer.paste(face, (round(x), round(y)))
            out.alpha_composite(layer)
    return out, {'x': left, 'y': top, 'w': wide, 'h': high}
