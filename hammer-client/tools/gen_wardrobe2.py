#!/usr/bin/env python3
"""More of the wardrobe – a part of gen_cosmetics.py like gen_wardrobe.py (run gen_cosmetics.py; this file only holds
the things added after the first wardrobe): more clothes, things for the face and the back, auras, pets, hats, wings,
halos and trails, and the two slots `hands` (gloves, bracelets) and `neck` (scarves, chains, ties).
Everything is built with gen_wardrobe's own helpers – read its head first (bones, shells, textures)."""
import math

from PIL import Image, ImageDraw

import gen_wardrobe as W
from gen_wardrobe import GOLD, GOLD_D, GOLD_L, box, hsh, mix, raw, tone

DESIGNS = {}  # id → a function that makes the garment's design(At)
GLOWS = {}  # id → (colour(At), lines(At)): the lines of light of a garment's second shell
STEEL, STEEL_L, STEEL_D, STEEL_LINE = (170, 178, 196), (224, 230, 242), (108, 116, 136), (60, 66, 84)
CYAN, MAGENTA = (90, 240, 255), (255, 70, 220)


def design(iid):
    def keep(fn):
        DESIGNS[iid] = fn
        return fn
    return keep


def slim_too(make):
    """The same extra piece for wide and for slim arms: make(bone, arms, x, w) → part; x, w: where the arm is."""
    return [make(bone, arms, x, w) for bone, arms, x, w in (('rightArm', 'wide', -3, 4), ('leftArm', 'wide', -1, 4), ('rightArm', 'slim', -2, 3), ('leftArm', 'slim', -1, 3))]


def shoulders(tex, high=3, out=0.6, deep=5):
    """A plate over each shoulder (not under a chestplate). A slim arm's piece has its own texture: tex + '~'."""
    return slim_too(lambda bone, arms, x, w: {'bone': bone, 'pivot': [0, 0, 0], 'arms': arms, 'hide': 'chest',
                                               'boxes': [box((x - out, -2 - out, -deep / 2), (w + 1, high, deep), tex + ('~' if arms == 'slim' else ''))]})


def lit_shell(parts, grow):
    """The second shell of a garment, just over the first: its lines of light (GLOWS)."""
    return [{**p, 'glow': True, 'boxes': [{**b, 'tex': b['tex'] + '_glow', 'inflate': round(grow + 0.06, 3)} for b in p['boxes']]} for p in parts]


def plain_kind(make):
    """Slim pieces ('name~') are painted like the wide ones."""
    d = make()

    def fn(a):
        if a.kind.endswith('~'):
            a.kind = a.kind[:-1]
        return d(a)
    return fn


def ribbed(a, c):
    return c if a.x % 2 else tone(c, 1.14)


def rivet(a, xs, ys):
    return a.x in xs and a.y in ys


# ───────────────────────────── tops ─────────────────────────────
SHIRTS = {
    'knightarmor': ('Zbroja rycerza', 'Knight armour'),
    'samuraiarmor': ('Zbroja samuraja', 'Samurai armour'),
    'piratecoat': ('Płaszcz pirata', 'Pirate coat'),
    'varsity': ('Kurtka baseballowa', 'Varsity jacket'),
    'basketball': ('Koszulka koszykarska', 'Basketball jersey'),
    'cybersuit': ('Cyber pancerz', 'Cyber armour'),
    'labcoat': ('Fartuch naukowca', 'Lab coat'),
    'hawaiian': ('Koszula hawajska', 'Hawaiian shirt'),
    'wizardrobe': ('Szata czarodzieja', 'Wizard robe'),
    'racing': ('Kombinezon rajdowca', 'Racing suit'),
    'skeletonhoodie': ('Bluza szkielet', 'Skeleton hoodie'),
    'candysweater': ('Sweter z pączkiem', 'Doughnut jumper'),
}


@design('knightarmor')
def _knightarmor():
    belt = (96, 60, 34)

    def d(a):
        if a.face == 'bottom':
            return None
        if a.kind == 'pauldron':
            if a.face == 'top':
                return GOLD if a.edge() or a.y in (0, a.h - 1) else STEEL_L
            return GOLD if a.y == a.h - 1 else STEEL_L if a.y == 0 else STEEL_LINE if a.x % 4 == 3 else STEEL
        if a.kind == 'arm':
            if a.y >= 20:
                return None
            if a.y >= 18:
                return GOLD if a.y == 18 else STEEL_D  # the rim of the vambrace
            if a.y in (10, 11):
                return STEEL_LINE if a.y == 10 else STEEL_D  # the elbow's joint
            if a.face == 'top':
                return STEEL_L
            if a.face in ('left', 'right') and a.out == a.w // 2:
                return STEEL_L  # a ridge down the outside
            return tone(STEEL, 0.9) if a.y % 4 == 3 else STEEL
        if a.face == 'top':
            return STEEL_L
        if a.y < 2:
            return GOLD if a.y == 1 else STEEL_D  # the gorget
        if a.y >= 21:
            if a.face == 'front' and a.mid < 1.6:
                return raw(GOLD_L) if a.y == 22 and a.mid < 1 else raw(GOLD)  # buckle
            return belt if a.y != 21 else tone(belt, 0.7)
        if a.y >= 14:  # the faulds: three plates, each over the next
            row = (a.y - 14) % 3
            if row == 2:
                return STEEL_LINE
            return raw(GOLD_L) if row == 1 and a.x % 5 == 2 and a.face in ('front', 'back') else STEEL_L if row == 0 else STEEL
        if a.face == 'front':
            m = W.stamp_at(a, {(x, y): GOLD for y, r in enumerate(W.TINY_HAMMER) for x, ch in enumerate(r) if ch == '#'}, (4, 6), 8, 8)
            if m:
                return raw(m)
            if a.mid < 1:
                return STEEL_L  # the ridge of the breastplate
            if abs(a.mid - (3 + (a.y - 2) * 0.35)) < 0.6 and a.y > 9:
                return STEEL_D  # the curve under the chest
            if rivet(a, (1, 14), (3, 12)):
                return raw(GOLD_L)
        if a.face == 'back' and (a.mid < 1 or (a.y in (5, 9) and a.mid < 5)):
            return STEEL_D
        return STEEL
    return d


@design('samuraiarmor')
def _samuraiarmor():
    red, red_l, red_d, black, cord, cloth, cloth_l = (176, 30, 36), (220, 66, 60), (104, 14, 24), (30, 28, 36), (240, 196, 84), (34, 42, 82), (58, 70, 124)

    def plates(a, every=4):
        row = a.y % every
        if row == every - 1:
            return red_d
        if row == 0:
            return raw(cord) if a.x % 3 == 1 else red_l  # the lacing that ties a plate to the one above it
        return red

    def d(a):
        if a.face == 'bottom':
            return None
        if a.kind == 'pauldron':  # the sode: a big square guard of laced plates
            if a.face == 'top':
                return black if a.edge() else red_l
            return raw(cord) if a.y == a.h - 1 and a.x % 2 else plates(a, 3)
        if a.kind == 'arm':
            if a.y >= 20:
                return None
            if a.y >= 12:  # the kote: plates over the forearm
                if a.face in ('front', 'back') and a.out < 2:
                    return black
                return raw(cord) if a.y in (12, 19) else red_d if a.y % 3 == 0 else red
            if a.face == 'top':
                return cloth_l
            return cloth_l if (a.x + a.y) % 6 == 0 and a.y % 2 == 0 else cloth  # the sleeve's cloth with a small pattern
        if a.face == 'top':
            return black
        if a.y < 2:
            return black if a.y == 0 else raw(cord)
        if 18 <= a.y <= 20:  # the sash
            if a.face == 'front' and a.mid < 2:
                return raw((250, 250, 244)) if (a.x + a.y) % 2 else raw((210, 210, 204))  # its knot
            return (236, 232, 220) if a.y != 20 else (196, 190, 176)
        if a.y >= 21:
            return plates(a, 3)
        if a.face == 'front' and 3 <= a.y <= 9:
            r = math.hypot(a.x - 7.5, a.y - 6)
            if r < 3.2:  # the crest: a gold ring with a hammer in it
                if r > 2.2:
                    return raw(cord)
                return raw(cord) if W.TINY_HAMMER[min(5, max(0, a.y - 3))][max(0, min(3, a.x - 6))] == '#' and 6 <= a.x <= 9 and a.y <= 8 else black
            return black if a.y < 9 else plates(a)
        if a.y < 9 and a.face != 'front':
            return black if a.y < 4 else plates(a)
        return plates(a)
    return d


@design('piratecoat')
def _piratecoat():
    coat, coat_l, coat_d, linen, linen_d, belt = (128, 26, 34), (168, 48, 52), (80, 12, 22), (242, 238, 226), (206, 200, 186), (70, 44, 26)

    def d(a):
        if a.face == 'bottom':
            return None
        if a.kind == 'collar':
            return raw(GOLD) if a.y == 0 and a.face != 'top' else coat_l
        if a.kind == 'arm':
            if a.y >= 22:
                return None
            if a.y >= 20:
                return linen if a.x % 2 else linen_d  # the frill of the shirt
            if a.y >= 14:  # a wide turned-back cuff with braid and buttons
                if a.y == 14:
                    return raw(GOLD)
                return raw(GOLD_L) if a.face in ('left', 'right') and a.y in (16, 18) and a.out == 4 else coat_d
            return coat_l if a.face == 'top' else coat
        if a.face == 'top':
            return coat_l
        if a.face == 'front':
            open_ = 2.6 if a.y < 17 else 1.2
            if a.mid < open_:
                if 17 <= a.y <= 19:
                    return raw(GOLD_L) if a.mid < 1 and a.y == 18 else raw(GOLD) if a.mid < 2 else belt
                return linen_d if (a.y % 3 == 2 and a.y < 12) or a.mid < 0.6 else linen  # the shirt with its ruffles
            if a.mid < open_ + 1:
                return raw(GOLD)  # braid along the opening
            if a.mid < open_ + 2.2 and a.y % 4 == 2 and a.y < 16:
                return raw(GOLD_L)  # buttons
        if 17 <= a.y <= 19:
            return belt if a.y != 17 else tone(belt, 1.3)
        if a.y == 23:
            return raw(GOLD_D)
        if a.face == 'back' and a.mid < 1 and a.y > 12:
            return coat_d  # the vent of the coat's tails
        return coat_d if hsh(a.x // 3, a.y // 5, 3) > 0.9 else coat
    return d


@design('varsity')
def _varsity():
    navy, navy_l, cream, cream_d, gold = (30, 46, 104), (52, 72, 146), (240, 232, 212), (204, 194, 170), (246, 190, 60)
    mark, msize = W.hammer_stamp((255, 214, 90), (176, 120, 20))
    letter = ['#..#', '#..#', '####', '#..#', '#..#']

    def rib(a):
        return gold if a.y % 3 == 1 else navy if a.x % 2 else navy_l

    def d(a):
        if a.face == 'bottom':
            return None
        if a.kind == 'collar':
            return rib(a) if a.face != 'top' else navy
        if a.kind == 'arm':
            if a.y >= 20:
                return None
            if a.y >= 17:
                return rib(a)
            if a.face == 'top':
                return cream
            if a.y in (3, 5) and a.face in ('left', 'right'):
                return navy  # two stripes round the upper arm
            return cream_d if hsh(a.x, a.y // 3, 9) > 0.88 else cream  # leather sleeves
        if a.face == 'top':
            return navy_l
        if a.y >= 21:
            return rib(a)
        if a.face == 'front':
            if a.mid < 1:
                return raw((236, 236, 240)) if a.y % 4 == 1 else navy_l  # press studs down the front
            lx, ly = a.x - 10, a.y - 4
            if 0 <= lx < 4 and 0 <= ly < 5 and letter[ly][lx] == '#':
                return raw(gold)  # the letter on the heart's side
            if 14 <= a.y <= 19 and a.mid == 2.5 + (a.y - 14) // 2:
                return cream_d  # slanted pockets
        if a.face == 'back':
            m = W.stamp_at(a, mark, msize, 8, 10)
            if m and a.y < 18:
                return raw(m)
        return navy
    return d


@design('basketball')
def _basketball():
    yellow, yellow_d, purple, white = (250, 198, 40), (214, 160, 20), (112, 52, 176), (248, 248, 250)

    def d(a):
        if a.face == 'bottom':
            return None
        if a.kind == 'arm':
            return None
        if a.face in ('left', 'right'):
            return None if a.y < 7 else purple if a.x in (3, 4) else yellow  # the arm hole, a stripe down the side
        if a.face == 'top':
            return (purple if a.x in (2, 13) else yellow) if a.x < 4 or a.x > 11 else None
        neck = 3.2 - a.y * 0.8 if a.face == 'front' else 2.6 - a.y * 1.2
        if a.mid < neck:
            return None
        if a.mid < neck + 1.1 and a.y < 5:
            return purple
        if a.x in (0, 15) and a.y < 8:
            return purple
        if a.y >= 22:
            return purple if a.y == 22 else white
        if W.text_at(a, '7', 8, 11 if a.face == 'front' else 10, 2):
            return raw(purple)
        if any(W.text_at(a, '7', 8 + dx, (11 if a.face == 'front' else 10) + dy, 2) for dx in (-1, 1) for dy in (-1, 1)):
            return raw(white)
        return yellow_d if (a.x + a.y) % 2 == 0 and hsh(a.x, a.y, 5) > 0.5 else yellow  # mesh
    return d


@design('cybersuit')
def _cybersuit():
    dark, plate, plate_l, seam = (30, 34, 48), (54, 62, 84), (86, 96, 124), (14, 16, 24)

    def d(a):
        if a.face == 'bottom':
            return None
        if a.kind == 'pauldron':
            return plate_l if a.face == 'top' or a.y == 0 else seam if a.y == a.h - 1 else plate
        if a.kind == 'arm':
            if a.y >= 20:
                return None
            if a.y >= 12:
                return seam if a.y in (12, 19) else plate_l if a.face in ('left', 'right') and a.out in (2, 5) else plate
            return plate_l if a.face == 'top' else seam if a.y == 6 else dark
        if a.face == 'top':
            return plate_l
        if a.face == 'front':
            if a.y < 13 and a.mid < 6.5 - max(0, a.y - 8) * 0.9:
                return seam if a.mid < 0.6 or a.y == 12 else plate_l if a.y < 2 else plate  # the chest plate
            if a.y >= 14 and a.y % 3 == 2 and a.mid < 5:
                return seam  # the belly's segments
            if a.y >= 14 and a.mid < 5:
                return plate
        if a.face == 'back' and 2 <= a.y <= 16 and a.mid < 2:
            return plate_l if a.y % 4 == 2 else plate  # the spine
        return seam if a.y >= 22 else dark
    return d


def _cyber_lines(a):
    if a.kind == 'arm':
        return a.y < 19 and ((a.face in ('left', 'right') and a.out in (3, 4) and a.y >= 13) or (a.y == 2 and a.face != 'top'))
    if a.face == 'front':
        core = abs(a.x - 7.5) + abs(a.y - 6) < 2.2  # a diamond of light on the chest
        veins = (a.y == 6 and 2.5 < a.mid < 6.5) or (a.mid in (5.5, 6.5) and 6 <= a.y <= 10 and a.mid == 6.5) or (a.mid == 0.5 and 9 <= a.y <= 20 and a.y % 3 != 2)
        return core or veins
    if a.face == 'back':
        return (a.mid == 2.5 and 2 <= a.y <= 16) or (a.y in (2, 16) and a.mid < 3)
    return a.face in ('left', 'right') and a.x == a.w // 2 and 14 <= a.y <= 20


GLOWS['cybersuit'] = (lambda a: MAGENTA if a.kind != 'arm' and a.face == 'front' and abs(a.x - 7.5) + abs(a.y - 6) < 1.2 else CYAN, _cyber_lines)


@design('labcoat')
def _labcoat():
    white, shade, line, teal, tie = (246, 248, 252), (216, 222, 234), (170, 178, 196), (56, 170, 160), (40, 50, 96)

    def d(a):
        if a.face == 'bottom':
            return None
        if a.kind == 'collar':
            return white if a.face == 'top' else shade
        if a.kind == 'arm':
            if a.y >= 21:
                return None
            return line if a.y == 18 else white if a.face == 'top' or a.y % 7 else shade
        if a.face == 'top':
            return white
        if a.face == 'front':
            v = max(0, 4.2 - a.y * 0.45)
            if a.mid < v:
                return tie if a.mid < 1 and a.y > 0 else teal  # the shirt and tie under the coat
            if a.mid < v + 1.2 and a.y < 9:
                return shade  # lapels
            if a.x == 8 and a.y >= 9:
                return line
            if a.x == 9 and a.y in (11, 15, 19):
                return raw((120, 130, 150))  # buttons
            if 10 <= a.x <= 14 and 5 <= a.y <= 9:  # the breast pocket with three pens
                if a.y == 5:
                    return raw({11: (220, 50, 50), 12: (50, 110, 230), 13: (40, 170, 90)}.get(a.x, line))
                return line if a.y == 6 or a.x in (10, 14) or a.y == 9 else white
            if 1 <= a.x <= 5 and 5 <= a.y <= 7:
                return raw((60, 120, 220)) if a.y == 5 else raw((250, 250, 250)) if a.x != 2 else raw((240, 200, 160))  # a badge with a photo
            if a.y in (15, 20) and (1 <= a.x <= 5 or 10 <= a.x <= 14):
                return line  # big pockets
        if a.face == 'back' and (a.mid < 1 and a.y > 13 or (a.y == 13 and a.mid < 4)):
            return line
        return shade if a.y == 23 else white
    return d


@design('hawaiian')
def _hawaiian():
    sea, sea_d, pink, yellow, leaf, white = (26, 158, 172), (16, 120, 140), (255, 110, 160), (255, 220, 80), (60, 200, 110), (250, 250, 246)

    def print_(a):
        # hibiscus flowers on a grid, leaves between them
        gx, gy = (a.x + (3 if (a.y // 6) % 2 else 0)) % 6, a.y % 6
        seed = hsh((a.x + (3 if (a.y // 6) % 2 else 0)) // 6, a.y // 6, 31 + len(a.key))
        petal = pink if seed > 0.5 else white
        if (gx, gy) == (2, 2):
            return raw(yellow)
        if (gx, gy) in ((1, 2), (3, 2), (2, 1), (2, 3)):
            return raw(petal)
        if (gx, gy) in ((4, 4), (5, 5), (0, 5)):
            return leaf
        return sea_d if hsh(a.x, a.y, 2) > 0.9 else sea

    def d(a):
        if a.face == 'bottom':
            return None
        if a.kind == 'collar':
            return print_(a) if a.face != 'top' else sea
        if a.kind == 'arm':
            if a.y >= 10:
                return None
            return sea_d if a.y == 9 else sea if a.face == 'top' else print_(a)
        if a.face == 'top':
            return sea
        if a.face == 'front':
            if a.mid < 2.4 - a.y * 0.5:
                return None  # open at the neck
            if a.mid < 1:
                return raw(white) if a.y % 4 == 2 else sea_d  # buttons
        if a.y == 23:
            return sea_d
        return print_(a)
    return d


@design('wizardrobe')
def _wizardrobe():
    robe, robe_l, robe_d = (74, 38, 134), (112, 68, 180), (44, 20, 88)

    def cloth(a):
        s = hsh(a.x, a.y, 17 + len(a.key))
        if s > 0.965:
            return raw((255, 240, 170))  # stars
        if s > 0.94:
            return raw((200, 190, 255))
        return robe_l if a.face == 'top' else robe_d if (a.x + a.y // 2) % 7 == 0 else robe

    def d(a):
        if a.face == 'bottom':
            return None
        if a.kind == 'cuff':  # the wide ends of the sleeves
            return raw(GOLD) if a.y >= a.h - 2 and a.face != 'top' else cloth(a)
        if a.kind == 'collar':
            return raw(GOLD) if a.face != 'top' and a.y == 0 else robe_l
        if a.kind == 'arm':
            if a.y >= 20:
                return None
            return raw(GOLD) if a.y == 19 else cloth(a)
        if a.face == 'front':
            if a.mid < 1 and a.y < 13:
                return raw(GOLD) if a.mid < 1 and a.y % 2 == 0 else raw(GOLD_D)  # the braid down the front
            moon = math.hypot(a.x - 11.5, a.y - 6.5)
            if moon < 2.6 and math.hypot(a.x - 12.6, a.y - 5.9) > 2.1:
                return raw((255, 240, 170))  # a crescent moon
        if a.y in (14, 15):  # a rope for a belt
            if a.face == 'front' and 5 <= a.x <= 6:
                return raw(GOLD_L)
            return raw(GOLD) if (a.x + a.y) % 2 else raw(GOLD_D)
        if a.face == 'front' and a.x in (5, 6) and 16 <= a.y <= 20:
            return raw(GOLD) if a.y < 20 else raw(GOLD_L)  # … and its hanging ends
        if a.y >= 22:
            return raw(GOLD) if (a.x + (a.y - 22)) % 4 < 2 else robe_d  # the hem: gold teeth
        return cloth(a)
    return d


@design('racing')
def _racing():
    red, red_d, white, black, silver, yellow, blue = (216, 30, 38), (160, 14, 26), (246, 246, 248), (28, 28, 34), (190, 196, 208), (255, 210, 40), (40, 110, 230)

    def d(a):
        if a.face == 'bottom':
            return None
        if a.kind == 'collar':
            return black if a.face != 'top' and a.y == 0 else red
        if a.kind == 'arm':
            if a.y >= 20:
                return None
            if a.y >= 17:
                return black
            if a.face == 'top' or a.y < 3:
                return black  # shoulder pads
            if a.face in ('left', 'right') and a.out in (3, 4):
                return white  # a stripe down the outside
            return raw(yellow) if a.face == 'front' and a.y in (6, 7) and 2 <= a.out <= 5 else red
        if a.face == 'top':
            return black
        if a.y >= 21:
            return raw(silver) if a.face == 'front' and a.mid < 1.5 else black
        if a.face in ('front', 'back'):
            if 5 <= a.y <= 7:
                return black if (a.x // 2 + a.y) % 2 else white  # the chequered band
            if a.face == 'front':
                if a.mid < 1:
                    return raw(silver) if a.y < 2 else red_d  # the zip
                if 10 <= a.x <= 14 and 9 <= a.y <= 11:
                    return raw(yellow) if a.x < 12 else raw(blue)
                if 1 <= a.x <= 5 and 9 <= a.y <= 12:
                    return raw(white) if W.TINY_HAMMER[min(5, a.y - 9 + 1)][min(3, a.x - 1)] == '#' and a.x <= 4 else black
            else:
                if W.text_at(a, '09', 8, 13, 2):
                    return raw(white)
        if a.face in ('left', 'right') and a.x in (3, 4):
            return white
        return red_d if a.y == 20 else red
    return d


@design('skeletonhoodie')
def _skeletonhoodie():
    black, black_l, rib_c, bone, bone_d = (24, 24, 30), (44, 44, 54), (16, 16, 20), (238, 234, 216), (186, 180, 160)

    def d(a):
        if a.face == 'bottom':
            return None
        if a.kind == 'hood':
            return black_l if a.face == 'top' else rib_c if a.y >= a.h - 2 else black
        if a.kind == 'arm':
            if a.y >= 20:
                return None
            if a.y >= 17:
                return ribbed(a, rib_c)
            if a.face in ('left', 'right'):
                x = a.out
                if 1 <= a.y <= 8 and x in (3, 4):
                    return raw(bone)  # the upper arm's bone
                if a.y in (0, 9, 10) and 2 <= x <= 5:
                    return raw(bone_d if a.y == 10 else bone)  # its knobs: the shoulder and the elbow
                if 11 <= a.y <= 16 and x in (2, 5):
                    return raw(bone)  # the two bones of the forearm
            return black_l if a.face == 'top' else black
        if a.face == 'top':
            return black_l
        if a.y >= 21:
            return ribbed(a, rib_c)
        if a.face in ('front', 'back'):
            if a.mid < 1 and 1 <= a.y <= 19:
                return raw(bone if a.y % 2 else bone_d)  # the spine
            if a.y in (3, 6, 9, 12) and 1 <= a.mid < 6:
                return raw(bone)  # ribs …
            if a.y in (4, 7, 10, 13) and 5 <= a.mid < 6.6 and a.face == 'front':
                return raw(bone_d)  # … curving down at their ends
            if a.face == 'front' and a.y in (17, 18, 19) and 1.5 < a.mid < 5.5 - (a.y - 17):
                return raw(bone)  # the hips
            if a.face == 'back' and a.y in (4, 5, 6) and 2 <= a.mid < 5 and a.y - 4 <= a.mid - 2:
                return raw(bone_d)  # shoulder blades
        return black
    return d


@design('candysweater')
def _candysweater():
    pink, pink_d, cream, mint, dough, icing = (255, 150, 196), (236, 110, 166), (255, 244, 232), (130, 228, 200), (214, 150, 80), (255, 110, 170)
    sprinkles = ((90, 200, 255), (255, 230, 90), (255, 255, 255), (150, 240, 150))

    def knit(a):
        c = cream if ((a.x + a.y) // 3) % 2 else pink
        return tone(c, 0.94) if a.x % 2 else c

    def d(a):
        if a.face == 'bottom':
            return None
        if a.kind == 'arm':
            if a.y >= 20:
                return None
            if a.y >= 17:
                return ribbed(a, mint)
            return knit(a)
        if a.y < 2 or a.y >= 21:
            return ribbed(a, mint) if a.face != 'top' else mint
        if a.face == 'top':
            return pink
        if a.face == 'front':
            r = math.hypot(a.x - 7.5, a.y - 11)
            if r < 5.2:  # a doughnut: icing with sprinkles on the dough, a hole in the middle
                if r < 1.4:
                    return knit(a)
                if r > 4.3:
                    return dough if r < 4.8 else tone(dough, 0.8)
                s = hsh(a.x, a.y, 71)
                return raw(sprinkles[int(s * 40) % 4]) if s > 0.8 else pink_d if r < 1.9 else icing
        return knit(a)
    return d


# ───────────────────────────── trousers ─────────────────────────────
PANTS = {
    'knightlegs': ('Nogawice rycerza', 'Knight greaves'),
    'samurailegs': ('Spodnie samuraja', 'Samurai trousers'),
    'piratepants': ('Spodnie pirata', 'Pirate breeches'),
    'basketshorts': ('Spodenki koszykarskie', 'Basketball shorts'),
    'cyberpants': ('Cyber spodnie', 'Cyber trousers'),
    'racingpants': ('Spodnie rajdowca', 'Racing trousers'),
    'plaidpants': ('Spodnie w kratę', 'Tartan trousers'),
    'wizardpants': ('Dół szaty czarodzieja', 'Wizard robe skirt'),
}


@design('knightlegs')
def _knightlegs():
    def d(a):
        if a.face == 'bottom':
            return None
        if a.kind == 'knee':
            return raw(GOLD_L) if (a.x, a.y) in ((3, 2), (4, 2), (3, 3), (4, 3)) and a.face == 'front' else STEEL_L if a.y == 0 or a.face == 'top' else STEEL_LINE if a.y == a.h - 1 else STEEL
        if a.kind == 'hips':
            if a.y < 2:
                return GOLD if a.y == 1 else STEEL_D
            return STEEL_LINE if a.x % 4 == 3 else STEEL_L if a.y == 2 else STEEL  # tassets
        if a.y >= 23:
            return STEEL_D
        if a.y in (8, 14):
            return STEEL_LINE
        if a.y == 22:
            return GOLD
        if a.face == 'front' and a.x in (3, 4):
            return STEEL_L  # the ridge down the shin
        if a.face in ('left', 'right') and a.out == 4 and a.y % 5 == 2:
            return raw(GOLD_L)  # rivets on the straps
        return tone(STEEL, 0.9) if 9 <= a.y <= 13 and a.face == 'back' else STEEL
    return d


@design('samurailegs')
def _samurailegs():
    cloth, cloth_l, red, red_d, cord, black, white = (34, 42, 82), (58, 70, 124), (176, 30, 36), (104, 14, 24), (240, 196, 84), (30, 28, 36), (236, 232, 220)

    def d(a):
        if a.face == 'bottom':
            return None
        if a.kind == 'hips':
            return white if a.y < 2 else red_d if a.y % 3 == 1 else raw(cord) if a.y % 3 == 2 and a.x % 3 == 1 else red
        if a.y >= 23:
            return black
        if a.y < 11 and (a.face == 'front' or (a.face in ('left', 'right') and a.out >= 2)):  # the haidate over the thigh
            return red_d if a.y % 4 == 3 else raw(cord) if a.y % 4 == 0 and a.x % 3 == 1 else red
        if 13 <= a.y <= 21 and a.face in ('front', 'left', 'right'):  # the suneate: splints on the shin
            if a.y in (13, 21):
                return raw(cord)
            return black if a.x % 3 == 0 else (64, 60, 72)
        return cloth_l if (a.x + a.y) % 6 == 0 and a.y % 2 == 0 else cloth
    return d


@design('piratepants')
def _piratepants():
    red, cream, belt, sock, sock_d, patch = (170, 36, 40), (238, 230, 210), (40, 30, 26), (240, 236, 226), (204, 198, 186), (60, 90, 130)

    def d(a):
        if a.face == 'bottom':
            return None
        if a.kind == 'sashend':
            return (200, 40, 44) if a.y < a.h - 2 else raw(GOLD) if a.x % 2 else None
        if a.kind == 'hips':
            if a.y < 4:
                if a.face == 'front' and a.mid < 2.5:
                    return raw(GOLD_L) if a.mid < 1.5 and a.y in (1, 2) else raw(GOLD)  # a big buckle
                return belt if a.y not in (0, 3) else tone(belt, 1.5)
            return red if a.x % 4 < 2 else cream
        if a.y >= 22:
            return None
        if a.y >= 15:
            return sock_d if a.y in (15, 19) else sock  # stockings
        if a.y == 14:
            return belt  # tied under the knee
        if a.face == 'front' and a.side == 'L' and 7 <= a.y <= 11 and 2 <= a.x <= 5:
            return raw((240, 220, 150)) if (a.y in (7, 11) or a.x in (2, 5)) and (a.x + a.y) % 2 else patch  # a stitched patch
        return red if a.x % 4 < 2 else cream
    return d


@design('basketshorts')
def _basketshorts():
    yellow, yellow_d, purple, white = (250, 198, 40), (214, 160, 20), (112, 52, 176), (248, 248, 250)

    def d(a):
        if a.face == 'bottom':
            return None
        if a.kind == 'hips':
            if a.y < 2:
                if a.face == 'front' and a.x in (6, 9):
                    return raw(white)  # the cord
                return purple if a.y == 0 else white
            return purple if a.face in ('left', 'right') and a.x in (3, 4) else yellow
        if a.y >= 14:
            return None
        if a.y >= 12:
            return purple if a.y == 12 else white
        if a.face in ('left', 'right') and a.out in (3, 4):
            return purple
        if a.face == 'front' and a.side == 'L' and W.text_at(a, '7', 4, 7):
            return raw(purple)
        return yellow_d if (a.x + a.y) % 2 == 0 and hsh(a.x, a.y, 5) > 0.5 else yellow
    return d


@design('cyberpants')
def _cyberpants():
    dark, plate, plate_l, seam = (30, 34, 48), (54, 62, 84), (86, 96, 124), (14, 16, 24)

    def d(a):
        if a.face == 'bottom':
            return None
        if a.kind == 'hips':
            return seam if a.y in (0, 2) else plate_l if a.y == 1 else plate if a.face == 'front' and a.mid < 3 else dark
        if a.y >= 23:
            return seam
        if a.face == 'front':
            if 8 <= a.y <= 13 and 1 <= a.x <= 6:
                return plate_l if a.y == 8 else seam if a.y == 13 else plate  # knee plates
            if 1 <= a.y <= 6 and 1 <= a.out <= 4:
                return seam if a.y in (1, 6) or a.out in (1, 4) else plate  # a holster plate on the thigh
        if a.y in (15, 19) and a.face != 'top':
            return plate
        return dark
    return d


GLOWS['cyberpants'] = (lambda a: MAGENTA if a.kind == 'hips' else CYAN,
                       lambda a: (a.kind == 'hips' and a.y == 1 and a.face == 'front' and a.mid < 2) or (a.kind == 'leg' and a.y < 22 and (
                           (a.face in ('left', 'right') and a.out == a.w // 2 and a.y % 4 != 3) or (a.face == 'front' and a.y in (10, 11) and 2 <= a.x <= 5) or (a.y == 17 and a.face in ('front', 'back')))))


@design('racingpants')
def _racingpants():
    red, red_d, white, black, silver = (216, 30, 38), (160, 14, 26), (246, 246, 248), (28, 28, 34), (190, 196, 208)

    def d(a):
        if a.face == 'bottom':
            return None
        if a.kind == 'hips':
            if a.y < 2:
                return raw(silver) if a.face == 'front' and a.mid < 1.5 else black
            return white if a.face in ('left', 'right') and a.x in (3, 4) else red
        if a.y >= 22:
            return black
        if 18 <= a.y <= 20:
            return black if (a.x // 2 + a.y) % 2 else white  # the chequered band at the ankle
        if a.face in ('left', 'right') and a.out in (3, 4):
            return white
        if a.face == 'front' and 9 <= a.y <= 13 and 1 <= a.x <= 6:
            return black if a.y not in (9, 13) else (60, 60, 70)  # knee pads
        return red_d if a.y == 17 else red
    return d


@design('plaidpants')
def _plaidpants():
    red, red_d, black, yellow, steel = (190, 30, 40), (130, 16, 28), (26, 24, 30), (250, 214, 70), (200, 204, 214)

    def tartan(a):
        bx, by = a.x % 8 in (2, 3), a.y % 8 in (2, 3)
        if bx and by:
            return black
        if a.x % 8 == 6 or a.y % 8 == 6:
            return yellow if not (bx or by) else black
        return red_d if bx or by else red

    def d(a):
        if a.face == 'bottom':
            return None
        if a.kind == 'chain':
            u = abs(a.x - (a.w - 1) / 2) / ((a.w - 1) / 2)
            y = (1 - u * u) * (a.h - 1.5)
            return raw(steel) if abs(a.y - y) < 0.8 and (a.x + a.y) % 2 == 0 else raw((120, 124, 136)) if abs(a.y - y) < 0.8 else None
        if a.kind == 'hips':
            if a.y < 2:
                return raw(steel) if a.x % 3 == 1 and a.y == 0 else black  # a studded belt
            return black if a.face == 'front' and a.x in (7, 8) else tartan(a)
        if a.y >= 23:
            return black
        if a.face == 'front' and a.y in (4, 5) and 2 <= a.out <= 5 and a.side == 'R':
            return raw(steel) if a.y == 4 else black  # a zip pocket
        return tartan(a)
    return d


@design('wizardpants')
def _wizardpants():
    robe, robe_l, robe_d = (74, 38, 134), (112, 68, 180), (44, 20, 88)

    def d(a):
        if a.face == 'bottom':
            return None
        if a.kind == 'leg' and a.y >= 21:
            return raw(GOLD) if a.y == 21 or (a.x + a.y) % 4 < 2 else robe_d  # the hem: gold teeth
        s = hsh(a.x, a.y, 23 + len(a.key) + ord(a.side or 'x'))
        if s > 0.965:
            return raw((255, 240, 170))
        if s > 0.94:
            return raw((200, 190, 255))
        if a.kind == 'leg' and a.face in ('front', 'back') and a.x in (2, 5):
            return robe_d  # folds
        return robe_l if a.kind == 'hips' and a.y == 0 else robe
    return d


# ───────────────────────────── shoes ─────────────────────────────
SHOES = {
    'knightboots': ('Buty rycerza', 'Knight sabatons'),
    'samuraisandals': ('Sandały samuraja', 'Samurai sandals'),
    'pirateboots': ('Buty pirata', 'Pirate boots'),
    'basketshoes': ('Buty koszykarskie', 'Basketball shoes'),
    'cyberboots': ('Cyber buty', 'Cyber boots'),
    'cowboyboots': ('Kowbojki z ostrogami', 'Cowboy boots with spurs'),
    'flipflops': ('Klapki', 'Flip-flops'),
    'rocketboots': ('Buty rakietowe', 'Rocket boots'),
}
SHOE_HIGH = {'knightboots': 6, 'samuraisandals': 4, 'pirateboots': 8, 'basketshoes': 6, 'cyberboots': 6, 'cowboyboots': 7, 'flipflops': 2, 'rocketboots': 6}


@design('knightboots')
def _knightboots():
    def d(a):
        if a.face == 'bottom':
            return STEEL_LINE
        if a.kind == 'toe':
            return STEEL_L if a.face == 'top' else STEEL_LINE if a.y == a.h - 1 else STEEL_L if a.y == 0 else STEEL
        if a.face == 'top':
            return None
        if a.y == 0:
            return GOLD
        if a.y >= a.h - 1:
            return STEEL_LINE
        return STEEL_LINE if a.y % 3 == 0 else STEEL_L if a.face == 'front' and a.x in (3, 4) else STEEL  # plates, one over the next
    return d


@design('samuraisandals')
def _samuraisandals():
    sock, sock_d, wood, wood_d, strap = (244, 242, 236), (210, 206, 196), (150, 100, 56), (104, 66, 34), (176, 30, 36)

    def d(a):
        if a.face == 'bottom':
            return wood_d
        if a.kind == 'toe':
            if a.face == 'top':
                return strap if abs(a.x - 3.5) < 1 else sock
            if a.y >= a.h - 1:
                return wood
            return sock_d if a.face == 'front' and a.x in (3, 4) else sock  # the split of the tabi
        if a.face == 'top':
            return None
        if a.y >= a.h - 2:
            return wood if a.y == a.h - 2 else wood_d if a.x % 4 < 2 else None  # the sandal on its two teeth
        if a.face in ('left', 'right') and a.h - 5 <= a.y <= a.h - 3 and abs(a.x - 3 - (a.y - (a.h - 5))) < 1:
            return strap
        return sock_d if a.y == 0 else sock
    return d


@design('pirateboots')
def _pirateboots():
    hide, hide_l, hide_d, sole = (112, 72, 40), (150, 102, 60), (72, 44, 24), (40, 28, 20)

    def d(a):
        if a.face == 'bottom':
            return sole
        if a.kind == 'cuff':  # the wide top, turned down
            return None if a.face in ('top', 'bottom') else hide_d if a.y == a.h - 1 else hide_l
        if a.kind == 'toe':
            return hide_l if a.face == 'top' or a.y == 0 else sole if a.y == a.h - 1 else hide
        if a.face == 'top':
            return None
        if a.y >= a.h - 1:
            return sole
        if a.face == 'front' and a.h - 6 <= a.y <= a.h - 4:
            return raw(GOLD_L) if 3 <= a.x <= 4 and a.y == a.h - 5 else raw(GOLD) if 2 <= a.x <= 5 else hide_d  # a strap with a buckle
        if a.y in (a.h - 6, a.h - 4):
            return hide_d
        return hide_d if hsh(a.x // 2, a.y // 3, 5) > 0.84 else hide
    return d


@design('basketshoes')
def _basketshoes():
    white, grey, purple, yellow = (248, 248, 250), (212, 214, 224), (112, 52, 176), (250, 198, 40)

    def d(a):
        if a.face == 'bottom':
            return purple
        if a.kind == 'toe':
            return white if a.face == 'top' or a.y < a.h - 2 else grey if a.y == a.h - 2 else purple
        if a.face == 'top':
            return None
        if a.y >= a.h - 2:
            return white if a.y == a.h - 2 else purple  # a thick sole
        if a.y < 2:
            return purple if a.y == 0 else grey  # the padded ankle
        if a.face == 'front':
            return raw(yellow) if a.x in (2, 5) and a.y % 2 == 0 else white  # laces
        if a.face in ('left', 'right') and abs(a.x - 3.5) + abs(a.y - 6) < 2.4:
            return raw(yellow)  # a star-like patch on the side
        return purple if a.face == 'back' and a.x in (3, 4) else white
    return d


@design('cyberboots')
def _cyberboots():
    dark, plate, plate_l, seam = (30, 34, 48), (54, 62, 84), (86, 96, 124), (14, 16, 24)

    def d(a):
        if a.face == 'bottom':
            return seam
        if a.kind == 'toe':
            return plate_l if a.face == 'top' or a.y == 0 else seam if a.y == a.h - 1 else plate
        if a.face == 'top':
            return None
        if a.y >= a.h - 2:
            return seam
        return plate_l if a.y == 0 else seam if a.y in (4, 5) and a.face != 'front' else plate if a.y < 4 else dark
    return d


GLOWS['cyberboots'] = (lambda a: CYAN, lambda a: a.kind in ('shoe', 'toe') and a.face not in ('top', 'bottom') and (a.y == a.h - 2 or (a.kind == 'shoe' and a.face == 'back' and a.x in (3, 4) and a.y >= 2)))


@design('cowboyboots')
def _cowboyboots():
    tan, tan_l, tan_d, heel, steel = (156, 100, 52), (200, 144, 84), (104, 62, 30), (52, 34, 22), (206, 210, 220)

    def d(a):
        if a.face == 'bottom':
            return heel
        if a.kind == 'spur':
            return raw(steel) if a.face in ('top', 'bottom') and (abs(a.x - (a.w - 1) / 2) < 1 or abs(a.y - (a.h - 1) / 2) < 1 or abs(abs(a.x - (a.w - 1) / 2) - abs(a.y - (a.h - 1) / 2)) < 0.6) else None
        if a.kind == 'spurarm':
            return steel
        if a.kind == 'toe':
            return tan_d if a.y == a.h - 1 else tan_l if a.face == 'top' else tan_d if a.face == 'front' and a.x in (0, 7) else tan
        if a.face == 'top':
            return None
        if a.y >= a.h - 2:
            return heel if a.face != 'front' or a.y == a.h - 1 else tan_d
        if a.y == 0:
            return tan_l
        if a.face in ('left', 'right'):
            u = a.x - 3.5
            if abs(abs(u) - (a.y - 2) * 0.5) < 0.6 and 2 <= a.y <= 8:
                return raw((244, 226, 180))  # stitching in a V
        if a.face == 'front' and a.y < 3 and abs(a.x - 3.5) < 3 - a.y:
            return None  # the dip at the front of the top
        return tan_d if hsh(a.x, a.y // 2, 7) > 0.9 else tan
    return d


@design('flipflops')
def _flipflops():
    sole, sole_d, strap = (60, 190, 230), (30, 130, 180), (255, 220, 60)

    def d(a):
        if a.face == 'bottom':
            return sole_d
        if a.kind == 'toe':
            if a.face == 'top':
                return strap if abs(abs(a.x - 3.5) - (a.h - 1 - a.y) * 1.5) < 1.2 else None
            if a.y >= a.h - 1:
                return sole_d
            if a.y == a.h - 2:
                return sole if a.x % 3 else (250, 250, 250)
            return strap if a.face == 'front' and a.x in (3, 4) and a.y == a.h - 3 else None
        if a.face == 'top':
            return None
        if a.y >= a.h - 1:
            return sole_d
        if a.y == a.h - 2:
            return sole if a.x % 3 else (250, 250, 250)
        return strap if a.face in ('left', 'right') and abs(a.x - (a.w - 2 if a.face == 'right' else 1)) < 1.5 and a.y == a.h - 3 else None
    return d


@design('rocketboots')
def _rocketboots():
    white, grey, red, red_d, dark = (244, 246, 250), (196, 202, 216), (226, 44, 50), (160, 20, 30), (50, 54, 66)

    def d(a):
        if a.face == 'bottom':
            return dark
        if a.kind == 'fin':
            return red if a.y < a.h - 1 else red_d
        if a.kind == 'nozzle':
            return dark if a.y == a.h - 1 or a.face == 'bottom' else grey
        if a.kind == 'toe':
            return red if a.face == 'top' or a.y == 0 else dark if a.y == a.h - 1 else white
        if a.face == 'top':
            return None
        if a.y >= a.h - 1:
            return dark
        if a.y == 0 or a.y == a.h - 4:
            return red  # rings round the boot
        if a.face in ('left', 'right') and 3 <= a.x <= 4 and 3 <= a.y <= 5:
            return raw((90, 200, 255)) if (a.x, a.y) != (3, 3) else raw((255, 255, 255))  # a porthole
        return grey if a.y % 4 == 2 else white
    return d


def _flames(bone, at, phase, scale=0.4):
    return {'bone': bone, 'pivot': list(at), 'scale': scale, 'anim': 'flicker', 'glow': True, 'phase': phase, 'hide': 'feet',
            'boxes': [box((-2.5, -6, 0), (5, 6, 0), 'flame'), box((0, -6, -2.5), (0, 6, 5), 'flameside')]}


def clothes():
    """id → item (slots shirt / pants / shoes)."""
    items = {}
    sg, pg = W.SHIRT_GROW, W.PANTS_GROW
    extras = {
        'knightarmor': shoulders('pauldron'), 'samuraiarmor': shoulders('pauldron', high=5, out=0.7), 'cybersuit': shoulders('pauldron', high=2, out=0.5),
        'piratecoat': [W.collar(grow=0.5)], 'varsity': [W.collar()], 'labcoat': [W.collar()], 'hawaiian': [W.collar()], 'racing': [W.collar(grow=0.45)],
        'wizardrobe': W.sleeve_ends() + [W.collar(grow=0.5)], 'skeletonhoodie': [W.HOOD],
    }
    for iid, (name, en) in SHIRTS.items():
        parts = W.shirt_parts(extras.get(iid, ()), sleeves=iid != 'basketball')
        if iid in GLOWS:
            parts += lit_shell(W.shirt_parts(), sg)
        items[iid] = {'slot': 'shirt', 'name': name, 'nameEn': en, 'density': 2, 'parts': parts}
    pants_extra = {
        'knightlegs': W.both_legs(lambda bone, s: {'bone': bone, 'pivot': [0, 0, 0], 'hide': 'legs', 'boxes': [box((-2, 4.5, -3), (4, 3, 1), 'knee', inflate=pg)]}),
        'plaidpants': [W.piece('body', (-4.45, 10, 0), [box((-4.45, 10, -2), (0, 4, 4), 'chain')], 'dangle', rate=0.7, hide='legs')],
        'piratepants': [W.piece('body', (3, 11.5, -2.45), [box((2, 11.5, -2.45), (2, 5, 0), 'sashend')], 'dangle', rate=0.6, hide='legs')],
    }
    for iid, (name, en) in PANTS.items():
        grow = 0.4 if iid == 'wizardpants' else pg
        parts = W.pants_parts(pants_extra.get(iid, ()), grow=grow)
        if iid in GLOWS:
            parts += lit_shell(W.pants_parts(grow=grow), grow)
        items[iid] = {'slot': 'pants', 'name': name, 'nameEn': en, 'density': 2, 'parts': parts}
    grow = W.SHOE_GROW
    shoe_extra = {
        'pirateboots': W.both_legs(lambda bone, s: {'bone': bone, 'pivot': [0, 0, 0], 'hide': 'legs', 'boxes': [box((-2, 4, -2), (4, 2, 4), 'cuff', inflate=grow + 0.4)]}),
        # a spur behind each heel: its little wheel turns
        'cowboyboots': W.both_legs(lambda bone, s: {'bone': bone, 'pivot': [0, 0, 0], 'hide': 'feet', 'boxes': [box((-0.5, 10.2, 2.4), (1, 1, 1.4), 'spurarm')]})
        + W.both_legs(lambda bone, s: {'bone': bone, 'pivot': [0, 10.7, 4.4], 'scale': 0.5, 'anim': 'spin', 'rate': 5 * s, 'hide': 'feet', 'boxes': [box((-2.5, 0, -2.5), (5, 0, 5), 'spur')]}),
        # fins on the outside, a nozzle behind the heel and a little fire that never goes out
        'rocketboots': W.both_legs(lambda bone, s: {'bone': bone, 'pivot': [0, 0, 0], 'hide': 'feet', 'boxes': [
            box((2.3, 7, -0.5), (1, 4, 2), 'fin') if s > 0 else box((-3.3, 7, -0.5), (1, 4, 2), 'fin', mirror=True), box((-1, 9, 2.4), (2, 2, 1), 'nozzle')]})
        + W.both_legs(lambda bone, s: _flames(bone, (0, 11.9, 3.6), 0.0 if s < 0 else 2.1)),
    }
    for iid, (name, en) in SHOES.items():
        parts = W.shoe_parts(SHOE_HIGH[iid], toe=True, extra=shoe_extra.get(iid, ()))
        if iid in GLOWS:
            parts += lit_shell(W.shoe_parts(SHOE_HIGH[iid]), grow)
        items[iid] = {'slot': 'shoes', 'name': name, 'nameEn': en, 'density': 2, 'parts': parts}
    return items


def paint_clothes(iid, item, px, areas, k):
    plain = {key: a for key, a in areas.items() if not key.endswith('_glow') and key not in ('flame', 'flameside')}
    W.garment(px, plain, k, plain_kind(DESIGNS[iid]), seed=sum(map(ord, iid)))
    lit = {key[:-5]: a for key, a in areas.items() if key.endswith('_glow')}
    if lit:
        colour, lines = GLOWS[iid]
        W.garment(px, lit, k, W.design_neon(colour, lines), light=False)
    for key in ('flame', 'flameside'):
        W.star_pane(px, areas, k, key, (255, 170, 50), (240, 80, 20), W.FLAME5)


# ───────────────────────────── painting helpers ─────────────────────────────
def rows_pane(px, areas, k, key, rows, colours):
    """A little picture on both sides of a pane (and of its crossed twin key + 'side'), k texture pixels per letter."""
    big = [''.join(ch * k for ch in row) for row in rows for _ in range(k)]
    for name in (key, key + 'side'):
        if name in areas:
            W.G.stamp(px, areas[name], k, big, colours)


def disc(px, rect, fn):
    """Paints a flat round thing: fn(r 0…1, angle, x, y) → rgba or None."""
    x0, y0, x1, y1 = (round(v) for v in rect)
    n = x1 - x0
    c = (n - 1) / 2
    for y in range(n):
        for x in range(n):
            col = fn(math.hypot(x - c, y - c) / (n / 2), math.atan2(y - c, x - c), x, y)
            if col:
                px[x0 + x, y0 + y] = col


def both(areas, key, k):
    return W.flat_faces(areas, key, k)


HEART7 = ['.ab.ab.', 'aWbbbba', 'abbbbba', 'abbbbba', '.abbba.', '..aba..', '...a...']
FLAKE7 = ['...b...', '.a.b.a.', '..aba..', 'bbbWbbb', '..aba..', '.a.b.a.', '...b...']
NOTE7 = ['.bbbbbb', '.bbbbbb', '.b....b', '.b....b', 'bb...bb', 'bb...bb', '.......']
BOLT = ['..bb', '.bb.', 'bbW.', '.bbb', '..b.', '.b..', 'b...']
solid, edged, framed, speck = W.solid, W.edged, W.framed, W.speck


# ───────────────────────────── the face ─────────────────────────────
def faces_items():
    F = {}
    head = lambda *boxes, **more: {'bone': 'head', 'pivot': [0, 0, 0], 'boxes': list(boxes), **more}  # noqa: E731
    strap = box((-4, -5.5, -4), (8, 2, 8), 'strap', inflate=0.35)
    frame = [box((-4.5, -5.5, -4.68), (9, 3, 0), 'frame'), box((-4.58, -5, -4.68), (0, 1, 5), 'temple'), box((4.58, -5, -4.68), (0, 1, 5), 'temple')]
    # a respirator from the future: two filters, vents that glow with every breath
    F['respirator'] = ('Cyber maska', 'Cyber respirator', [
        head(box((-3, -3.3, -5), (6, 3, 1), 'mask'), box((-4.6, -2.8, -4.7), (2, 2, 2), 'filter'), box((2.6, -2.8, -4.7), (2, 2, 2), 'filter'), box((-4, -2.5, -4), (8, 1, 8), 'band', inflate=0.3)),
        head(box((-2, -2.8, -5.06), (4, 2, 0), 'vent'), glow=True, anim='pulse'),
    ])
    # a gentleman's monocle on a little chain
    F['monocle'] = ('Monokl', 'Monocle', [
        head(box((-3.5, -5.5, -4.68), (3, 3, 0), 'ring'), box((-4.6, -4.5, -4.68), (0, 1, 9.2), 'cord'), box((-4.6, -4.5, 4.6), (3, 1, 0), 'cordback')),
        head(box((-3, -5, -4.59), (2, 2, 0), 'lens'), clear=True),
        W.piece('head', (-3.6, -3, -4.6), [box((-4.1, -3, -4.6), (1, 5, 0), 'chain')], 'dangle', rate=0.9),
        W.G.glint((-2.5, -5, -4.9), 1.1, 1.9),
    ])
    # ski goggles: one big mirrored lens, a wide strap with a pattern
    F['skigoggles'] = ('Gogle narciarskie', 'Ski goggles', [head(box((-4, -6, -5), (8, 3, 1), 'goggle', inflate=0.15), strap), W.G.glint((2, -5.2, -5.4), 0.3, 2.0)])
    # cinema glasses: one red lens, one blue
    F['glasses3d'] = ('Okulary 3D', '3D glasses', [head(*frame), head(box((-3.5, -5, -4.59), (3, 2, 0), 'lensr'), box((0.5, -5, -4.59), (3, 2, 0), 'lensc'), clear=True)])
    # heart-shaped sunglasses
    F['heartglasses'] = ('Okulary serduszka', 'Heart glasses', [head(*frame), W.G.glint((2.2, -4.8, -4.9), 2.0, 2.4)])
    # a demon's mask: fangs, golden eyes, two little horns, red cords tied behind the head
    F['onimask'] = ('Maska oni', 'Oni mask', [
        head(box((-4, -7, -4.9), (8, 7, 1), 'mask'), box((-3.5, -9, -4.9), (1, 2, 1), 'horn'), box((2.5, -9, -4.9), (1, 2, 1), 'horn'), box((-4, -5, -4), (8, 1, 8), 'band', inflate=0.3), box((-1, -5.5, 4.3), (2, 2, 1), 'knot')),
        W.piece('head', (0.5, -5, 5), [box((0, -5, 5), (1, 5, 0), 'tie')], 'dangle', rate=0.8, rot=[20, 0, -14]),
        W.piece('head', (-0.5, -5, 5), [box((-1, -5, 5), (1, 6, 0), 'tie')], 'dangle', rate=1.0, phase=1.4, rot=[26, 0, 12]),
    ])
    # a pirate's beard: thick round the jaw, a plait with a golden bead that swings under the chin
    F['beard'] = ('Broda pirata', 'Pirate beard', [
        head(box((-4, -3, -4), (8, 3, 8), 'beard', inflate=0.35), box((-2.5, -3.5, -4.95), (5, 1, 1), 'stache')),
        W.piece('head', (0, 0, -4.4), [box((-2, 0, -4.9), (4, 3, 1), 'chin')], 'dangle', rate=0.35),
    ])
    # a headset: a white box over the eyes with a strip of light that beats
    F['vrheadset'] = ('Gogle VR', 'VR headset', [head(box((-4, -6, -6.2), (8, 3, 2), 'vr', inflate=0.2), strap), head(box((-3, -5, -6.46), (6, 1, 0), 'led'), glow=True, anim='pulse')])
    return {iid: {'slot': 'face', 'name': name, 'nameEn': en, 'density': 2, 'parts': parts} for iid, (name, en, parts) in F.items()}


def paint_face(iid, px, areas, k):
    P = W.painter(px, areas, k)
    W.star_pane(px, areas, k, 'star', (255, 255, 255), (200, 220, 255))
    W.star_pane(px, areas, k, 'starside', (255, 255, 255), (200, 220, 255))
    if iid == 'respirator':
        dark, plate, light = (30, 34, 48), (58, 66, 88), (96, 106, 134)
        P('mask', front=lambda x, y, w, h: light if y == 0 else dark if x in (0, w - 1) or y == h - 1 else (14, 16, 24) if 4 <= x <= 7 and 1 <= y <= 4 else plate, all=edged(plate, light, dark))
        P('filter', front=lambda x, y, w, h: raw(CYAN) if (x, y) in ((1, 1), (2, 2)) else dark if (x + y) % 2 else plate, all=lambda x, y, w, h: light if x % 2 else dark)
        P('band', front=solid(None), all=lambda x, y, w, h: dark)
        P('vent', front=lambda x, y, w, h: raw(CYAN) if x % 3 != 2 and y in (1, 2) else None, back=solid(None))
    elif iid == 'monocle':
        def ring(x, y, w, h):
            r = math.hypot(x - 2.5, y - 2.5)
            return (GOLD_L if y < 2 else GOLD) if 1.8 < r < 3.2 else None
        P('ring', front=ring, back=ring)
        P('lens', front=lambda x, y, w, h: (255, 255, 255, 180) if x - y == 1 else (200, 230, 255, 70), back=solid(None))
        P('chain', front=lambda x, y, w, h: (GOLD if y % 2 else GOLD_D) if x == 1 else None, back=lambda x, y, w, h: GOLD if x == 0 and y % 2 else None)
        # (a fine golden cord from the monocle round the ear, so it does not fall into the soup)
        P('cord', all=lambda x, y, w, h: (GOLD if x % 2 else GOLD_D) if y == 0 else None)
        P('cordback', front=lambda x, y, w, h: (GOLD if x % 2 else GOLD_D) if y == 0 else None, back=lambda x, y, w, h: (GOLD if x % 2 else GOLD_D) if y == 0 else None)
    elif iid == 'skigoggles':
        white, grey = (246, 246, 250), (190, 194, 206)

        def lens(x, y, w, h):
            if x in (0, w - 1) or y in (0, h - 1):
                return white if y < h - 1 else grey
            c = mix(mix((255, 190, 40), (255, 80, 120), x / w), (120, 60, 220), max(0, (x / w - 0.6) * 2.2))
            return (255, 255, 255) if x - y in (2, 3) and y < 4 else tone(c, 1.05 - 0.2 * y / h)
        P('goggle', front=lens, all=edged(white, white, grey))
        P('strap', front=solid(None), all=lambda x, y, w, h: (255, 120, 40) if (x + y) % 6 == 0 else (60, 220, 240) if (x - y) % 6 == 3 else (30, 30, 40))
    elif iid in ('glasses3d', 'heartglasses'):
        card, edge = ((250, 250, 252), (200, 204, 216)) if iid == 'glasses3d' else ((255, 84, 150), (200, 30, 100))
        heart = ['.##.##.', '#######', '#######', '.#####.', '..###..', '...#...']

        def frame(x, y, w, h):
            for x0 in (2, 10):
                if iid == 'heartglasses':
                    hx, hy = x - (x0 - 1 if x0 == 2 else x0), y
                    if 0 <= hx < 7 and heart[hy][hx] == '#':
                        inner = 0 < hx < 6 and hy in (1, 2, 3) and heart[hy - 1][hx] == '#' and heart[hy + 1][hx] == '#' and heart[hy][hx - 1] == '#' and heart[hy][hx + 1] == '#'
                        return ((255, 255, 255) if (hx, hy) == (1, 1) else (120, 10, 60)) if inner else card
                elif x0 <= x <= x0 + 5 and 1 <= y <= 4:
                    return (card if y == 1 else edge) if x in (x0, x0 + 5) or y in (1, 4) else None
            if y == 2 and (8 <= x <= 9 or x in (0, 1, 16, 17)):
                return card
            return None
        P('frame', front=frame, back=frame)
        P('temple', all=lambda x, y, w, h: card if y == 0 else None)
        P('lensr', front=solid((240, 40, 50, 150)), back=solid(None))
        P('lensc', front=solid((40, 200, 240, 150)), back=solid(None))
    elif iid == 'onimask':
        red, red_l, red_d, black, bone = (190, 28, 36), (232, 70, 60), (112, 10, 22), (18, 14, 18), (244, 238, 214)
        face = ['rrrrrrrrrrrrrrrr', 'rddrrrrrrrrrrddr', 'rrdddrrrrrrdddrr', 'rrrrdddrrdddrrrr', 'rkkkkrrrrrrkkkkr', 'rkggkrrrrrrkggkr', 'rrkkrrrddrrrkkrr', 'rrrrrrddddrrrrrr', 'rrrrrrrddrrrrrrr',
                'rkkkkkkkkkkkkkkr', 'rkwkgwgwwgwgkwkr', 'rkwkkkkkkkkkkwkr', 'rrwkkgwggwgkkwrr', 'rrrkkkkkkkkkkrrr']
        colours = {'r': red, 'd': red_d, 'k': black, 'g': raw(GOLD), 'w': raw(bone)}
        P('mask', front=lambda x, y, w, h: colours[face[y][x]] if face[y][x] != 'r' else red_l if y == 0 or hsh(x, y, 3) > 0.9 else red, all=lambda x, y, w, h: red_d, back=solid(None))
        P('horn', all=lambda x, y, w, h: raw(GOLD) if y == 0 else bone if y < 3 else red_d)
        P('band', front=solid(None), all=solid(red_d))
        P('knot', all=solid(red))
        P('tie', front=lambda x, y, w, h: raw(GOLD) if y >= h - 2 else red, back=lambda x, y, w, h: raw(GOLD) if y >= h - 2 else red_d)
    elif iid == 'beard':
        hair, hair_l, hair_d = (96, 60, 34), (132, 88, 52), (62, 36, 18)

        def strands(x, y, w, h):
            return hair_d if (x * 3 + y) % 5 == 0 else hair_l if (x + y * 2) % 7 == 0 else hair
        P('beard', front=lambda x, y, w, h: None if (y < 2 and 6 <= x <= 9) or (y == 0 and 2 <= x <= 13) else strands(x, y, w, h),
          side=lambda x, y, w, h: strands(x, y, w, h), back=solid(None), top=solid(None), bottom=strands)
        # (the sides: only the front half – the sideburns end before the ears)
        f = W.G.faces(*areas['beard']['uv'], areas['beard']['size'], k)
        for name, keep in (('right', lambda x, w: x >= w // 2), ('left', lambda x, w: x < w // 2)):
            x0, y0, x1, y1 = (round(v) for v in f[name])
            for y in range(y0, y1):
                for x in range(x0, x1):
                    if not keep(x - x0, x1 - x0) or (y - y0 < 2 and abs(x - x0 - (x1 - x0) // 2) > 2):
                        px[x, y] = (0, 0, 0, 0)
        P('stache', front=lambda x, y, w, h: hair_d if 4 <= x <= 5 and y == 0 else hair if y == 0 or x < 2 or x > 7 else None, all=solid(hair_d), back=solid(None))
        P('chin', front=lambda x, y, w, h: None if y >= h - 2 and (x < 3 or x > 4) else raw(GOLD) if y >= h - 2 else None if y >= 3 and (x < y - 2 or x > w - 1 - (y - 2)) else strands(x, y, w, h),
          all=lambda x, y, w, h: hair_d if y < 3 else None, back=solid(None))
    elif iid == 'vrheadset':
        white, grey, dark = (244, 246, 250), (190, 196, 210), (26, 28, 38)
        P('vr', front=lambda x, y, w, h: white if x in (0, w - 1) or y in (0, h - 1) else dark, top=lambda x, y, w, h: grey if 5 <= x <= 10 and y % 2 else white, bottom=solid(grey), all=edged(white, white, grey))
        P('strap', front=solid(None), all=lambda x, y, w, h: grey if y in (0, h - 1) else dark)
        P('led', front=lambda x, y, w, h: raw(mix(CYAN, MAGENTA, x / (w - 1))), back=solid(None))
    else:
        raise KeyError(iid)


# ───────────────────────────── the back ─────────────────────────────
def sash(tex='sash'):
    return {'bone': 'body', 'pivot': [0, 0, 0], 'hide': 'chest', 'boxes': [box((-4, 0, -2.5), (8, 12, 0), tex)]}


def backs():
    B = {}
    body = lambda *boxes, **more: {'bone': 'body', 'pivot': [0, 0, 0], 'boxes': list(boxes), **more}  # noqa: E731
    # a turtle's shell
    B['turtleshell'] = ('Skorupa żółwia', 'Turtle shell', [body(box((-4, 0.5, 2), (8, 10, 2), 'shell'), box((-3, 1.5, 4), (6, 8, 1), 'dome')), W.straps()])
    # three balloons on strings, tugging this way and that
    B['balloons'] = ('Balony', 'Balloons', [
        body(box((-1, 3, 2), (2, 2, 1), 'tie')),
        *[{'bone': 'body', 'pivot': [x, 3.5, 2.8], 'rot': [-16, 0, lean], 'anim': 'dangle', 'rate': rate, 'phase': i * 2.1,
           'boxes': [box((-0.5, -long, 0), (1, long, 0), f'string{i}'), box((-1.5, -long - 4, -1.5), (3, 4, 3), f'balloon{i}'), box((-0.5, -long, -0.5), (1, 1, 1), f'neck{i}')]}
          for i, (x, long, lean, rate) in enumerate(((-1, 9, -30, 0.5), (0, 13, 2, 0.4), (1, 8, 32, 0.6)))],
    ])
    # a skateboard slung across the back
    B['skateboard'] = ('Deskorolka na plecach', 'Skateboard on the back', [
        {'bone': 'body', 'pivot': [0, 6, 2.7], 'rot': [0, 0, -28], 'boxes': [box((-2, -8, 0), (4, 16, 1), 'deck'), box((-2.5, -6, 1), (5, 1, 1), 'truck'), box((-2.5, 5, 1), (5, 1, 1), 'truck'),
                                                                             box((-3, -6.5, 1), (1, 2, 2), 'wheel'), box((2, -6.5, 1), (1, 2, 2), 'wheel'), box((-3, 4.5, 1), (1, 2, 2), 'wheel'), box((2, 4.5, 1), (1, 2, 2), 'wheel')]},
        sash(),
    ])
    # a little rucksack with a teddy bear looking out of it
    B['teddy'] = ('Miś w plecaku', 'Teddy in a rucksack', [
        body(box((-3, 4, 2), (6, 6, 3), 'pack'), box((-2, 6.5, 5), (4, 3, 1), 'pocket')),
        W.straps(),
        W.piece('body', (0, 4.5, 3.5), [box((-2.5, -0.5, 2.2), (5, 5, 3), 'bear'), box((-3, -1.5, 3), (2, 2, 1), 'ear'), box((1, -1.5, 3), (2, 2, 1), 'ear'), box((-1, 2, 5.2), (2, 2, 1), 'snout'),
                                        box((-3.5, 3.5, 3.4), (1, 2, 2), 'paw'), box((2.5, 3.5, 3.4), (1, 2, 2), 'paw')], 'dangle', rate=0.25),
    ])
    # a samurai's banner on a pole: it sways over the head
    B['banner'] = ('Sztandar samuraja', 'Samurai banner', [
        body(box((-0.5, -14, 2.6), (1, 20, 1), 'pole'), box((-1.5, 4, 2.3), (3, 3, 2), 'holder'), box((0.5, -14, 2.6), (6, 1, 1), 'bar')),
        W.piece('body', (0.5, -13, 3.1), [box((0.5, -13, 3.1), (6, 11, 0), 'flag')], 'dangle', rate=0.22),
        sash(),
    ])
    # a ship's anchor on a rope
    B['anchor'] = ('Kotwica na plecach', 'Anchor on the back', [
        {'bone': 'body', 'pivot': [0, 6, 2.6], 'rot': [0, 0, 18], 'boxes': [box((-1, -5, 0), (2, 10, 1), 'shank'), box((-2, -8, 0), (4, 3, 1), 'eye'), box((-3.5, -4.5, 0), (7, 1, 1), 'stock'),
                                                                            box((-4.5, 4, 0), (9, 2, 1), 'arms'), box((-4.5, 1, 0), (2, 3, 1), 'fluke'), box((2.5, 1, 0), (2, 3, 1), 'fluke')]},
        sash(),
    ])
    # a boombox: its lights beat, the speakers light up in turn
    B['boombox'] = ('Boombox na plecach', 'Boombox on the back', [
        body(box((-4, 2.5, 2), (8, 6, 3), 'radio'), box((-3, 1, 3), (6, 2, 1), 'handle')),
        W.straps(),
        body(box((-1, 3.2, 5.05), (2, 1, 0), 'eq'), glow=True, anim='pulse'),
        body(box((-3.5, 4.6, 5.05), (3, 3, 0), 'cone'), glow=True, anim='pulse', phase=5),
        body(box((0.5, 4.6, 5.05), (3, 3, 0), 'cone'), glow=True, anim='pulse'),
    ])
    # a two-bladed battle axe
    B['battleaxe'] = ('Topór na plecach', 'Battle axe on the back', [
        {'bone': 'body', 'pivot': [0, 5.5, 2.6], 'rot': [0, 0, 32], 'boxes': [box((-0.5, -9, 0), (1, 18, 1), 'haft'), box((-4.5, -9.5, 0.5), (9, 6, 0), 'blade'), box((-1, 9, -0.25), (2, 1, 1.5), 'pommel')]},
        sash(),
    ])
    return {iid: {'slot': 'back', 'name': name, 'nameEn': en, 'density': 2, 'parts': parts, **({'tall': True} if iid in ('balloons', 'banner') else {})} for iid, (name, en, parts) in B.items()}


def paint_back(iid, px, areas, k):
    P = W.painter(px, areas, k)
    leather, leather_d = (120, 76, 44), (78, 46, 26)
    P('strap', front=lambda x, y, w, h: leather_d if x == 0 else leather, back=solid(None))
    if iid == 'turtleshell':
        green, green_l, green_d, rim = (70, 150, 70), (110, 196, 96), (36, 96, 50), (232, 210, 120)

        def scutes(x, y, w, h):
            if x in (0, 1, w - 2, w - 1) or y in (0, 1, h - 2, h - 1):
                return tone(rim, 0.8) if (x + y) % 4 == 0 else rim
            row = (y - 2) // 4
            xx = x + (3 if row % 2 else 0)
            return green_d if (y - 2) % 4 == 0 or xx % 6 == 0 else green_l if (xx % 6, (y - 2) % 4) == (2, 1) else green
        P('shell', back=scutes, all=lambda x, y, w, h: tone(rim, 0.8) if y == h - 1 else rim, front=solid((206, 180, 110)))
        P('dome', back=lambda x, y, w, h: green_d if x in (0, w - 1) or y in (0, h - 1) or (y % 5 == 0) or (x + (3 if (y // 5) % 2 else 0)) % 6 == 0 else green_l if (x * 3 + y) % 7 == 0 else green, all=solid(green_d))
    elif iid == 'balloons':
        P('tie', all=solid((236, 236, 230)))
        for i, c in enumerate(((236, 60, 64), (255, 214, 70), (70, 150, 255))):
            P(f'balloon{i}', all=lambda x, y, w, h, c=c: (255, 255, 255) if (x, y) == (1, 1) else tone(c, 1.15) if y < 2 else tone(c, 0.8) if y >= h - 1 else c, top=solid(tone(c, 1.2)), bottom=solid(tone(c, 0.7)))
            P(f'neck{i}', all=solid(tone(c, 0.7)))
            P(f'string{i}', front=lambda x, y, w, h: (236, 236, 230) if x == (1 if (y // 3) % 2 else 0) else None, back=lambda x, y, w, h: (236, 236, 230) if x == (0 if (y // 3) % 2 else 1) else None)
    elif iid == 'skateboard':
        mark = {(x, y): (255, 255, 255) for y, r in enumerate(W.TINY_HAMMER) for x, ch in enumerate(r) if ch == '#'}

        def art(x, y, w, h):
            if (y < 2 or y >= h - 2) and (x == 0 or x == w - 1):
                return None  # round ends
            m = mark.get((x - 2, y - 13))
            if m:
                return m
            t = y / (h - 1)
            c = mix((255, 200, 40), (255, 60, 120), t * 1.6) if t < 0.62 else mix((255, 60, 120), (110, 50, 220), (t - 0.62) * 2.6)
            return (20, 20, 28) if x in (0, w - 1) else tone(c, 0.8) if (x + y) % 5 == 0 else c
        P('deck', back=art, front=lambda x, y, w, h: (50, 50, 58) if hsh(x, y, 4) > 0.8 else (34, 34, 40), all=solid((176, 130, 80)))
        P('truck', all=edged((180, 184, 196)))
        P('wheel', all=lambda x, y, w, h: (226, 60, 60) if (x, y) == (w // 2, h // 2) else (244, 240, 226))
        P('sash', front=W.diagonal_sash((40, 40, 48), (20, 20, 26)), back=solid(None))
    elif iid == 'teddy':
        red, red_d, yellow, fur, fur_l, fur_d = (214, 60, 60), (150, 30, 40), (255, 210, 70), (196, 140, 84), (232, 190, 140), (140, 92, 50)
        P('pack', back=lambda x, y, w, h: red_d if x in (0, w - 1) or y == h - 1 else yellow if y == 0 else red, top=solid(None), all=lambda x, y, w, h: red_d if y == h - 1 else red)
        P('pocket', back=lambda x, y, w, h: yellow if y == 0 else red_d if x in (0, w - 1) or y == h - 1 else red, all=solid(red_d))
        face = {(2, 3): (20, 16, 20), (7, 3): (20, 16, 20), (2, 2): (255, 255, 255)}
        P('bear', back=lambda x, y, w, h: face.get((x, y), fur_l if hsh(x, y, 6) > 0.86 else fur), top=solid(fur_l), all=solid(fur))
        P('ear', back=lambda x, y, w, h: (246, 170, 170) if 1 <= x <= 2 and 1 <= y <= 2 else fur, all=solid(fur_d))
        P('snout', back=lambda x, y, w, h: (30, 20, 20) if y == 0 and 1 <= x <= 2 else (60, 30, 30) if y == 2 and 1 <= x <= 2 else fur_l, all=solid(fur_l))
        P('paw', all=solid(fur), bottom=solid(fur_l))
    elif iid == 'banner':
        red, red_d, white, black = (200, 30, 40), (130, 14, 26), (246, 244, 236), (24, 22, 28)
        mark = {(x, y) for y, r in enumerate(W.TINY_HAMMER) for x, ch in enumerate(r) if ch == '#'}

        def flag(x, y, w, h):
            if y < 2 or 16 <= y <= 17:
                return black
            if y >= h - 2:
                return raw(GOLD) if x % 2 == 0 else None  # a fringe
            r = math.hypot(x - 5.5, y - 9)
            if r < 4.6:
                return black if ((x - 4) // 1, (y - 6)) in mark and r < 4 else white
            return red_d if x in (0, w - 1) else red
        P('flag', front=flag, back=flag)
        P('pole', all=lambda x, y, w, h: raw(GOLD) if y < 2 else (60, 44, 34) if y % 6 == 5 else (98, 70, 48))
        P('bar', all=solid((60, 44, 34)))
        P('holder', all=edged((40, 36, 44)))
        P('sash', front=W.diagonal_sash(red, red_d, flip=True), back=solid(None))
    elif iid == 'anchor':
        iron, iron_l, rust = (104, 116, 144), (164, 176, 204), (170, 96, 56)

        def metal(x, y, w, h):
            return rust if hsh(x, y, 13) > 0.9 else iron_l if x == 0 or y == 0 else iron
        for key in ('shank', 'stock', 'arms', 'fluke'):
            P(key, all=metal)
        P('eye', all=lambda x, y, w, h: None if 2 <= x <= 5 and 2 <= y <= 3 and w == 8 else metal(x, y, w, h))
        P('sash', front=lambda x, y, w, h: (lambda c: None if c is None else tone(c, 1.0 if (x + y) % 3 else 0.7))(W.diagonal_sash((214, 180, 110), (150, 116, 60))(x, y, w, h)), back=solid(None))
    elif iid == 'boombox':
        silver, light, dark, black = (176, 182, 196), (222, 226, 236), (96, 102, 120), (24, 24, 30)

        def front(x, y, w, h):
            for cx in (3.5, 11.5):
                r = math.hypot(x - cx, y - 7.5)
                if r < 3.3:
                    return dark if r > 2.4 else (60, 64, 78) if r > 1.2 else black
            if 6 <= x <= 9 and 1 <= y <= 3:
                return (236, 226, 190) if y == 2 else black  # the tape's window
            if y == 1 and x in (1, 3, 12, 14):
                return (230, 60, 60) if x < 8 else (70, 200, 110)
            return dark if x in (0, w - 1) or y in (0, h - 1) else silver
        P('radio', back=front, top=lambda x, y, w, h: light if y % 2 else silver, all=edged(silver, light, dark), front=solid(dark))
        P('handle', back=lambda x, y, w, h: black if y < 2 or x < 2 or x >= w - 2 else None, front=lambda x, y, w, h: black if y < 2 or x < 2 or x >= w - 2 else None, top=solid(black),
          left=lambda x, y, w, h: black, right=lambda x, y, w, h: black, bottom=solid(None))
        P('eq', front=solid(None), back=lambda x, y, w, h: raw(mix(CYAN, MAGENTA, x / (w - 1))) if y >= (1, 0, 1, 0)[x] else None)
        P('cone', front=solid(None), back=lambda x, y, w, h: (255, 170, 60, 230) if 1.3 < math.hypot(x - 2.5, y - 2.5) < 2.6 else (255, 240, 200, 255) if math.hypot(x - 2.5, y - 2.5) < 0.8 else None)
    elif iid == 'battleaxe':
        wood, wood_d, steel = (120, 80, 48), (80, 50, 28), STEEL

        def blade(x, y, w, h):
            cx, cy = (w - 1) / 2, (h - 1) / 2
            u, v = abs(x - cx), abs(y - cy)
            if u < 1.5:
                return STEEL_D if v < 4 else None  # the socket round the haft
            far = u / cx
            edge = 0.35 + 0.65 * far  # the blade widens towards its edge
            if v / cy > edge:
                return None
            return (255, 255, 255) if far > 0.86 else STEEL_L if far > 0.66 else STEEL_LINE if abs(v / cy - edge) < 0.12 else steel
        P('blade', front=blade, back=blade)
        P('haft', all=lambda x, y, w, h: wood_d if (x + y // 2) % 4 == 0 else (60, 40, 30) if 22 <= y <= 30 and y % 2 else wood)
        P('pommel', all=solid(GOLD), bottom=solid(GOLD_D))
        P('sash', front=W.diagonal_sash(leather, leather_d), back=solid(None))
    else:
        raise KeyError(iid)


# ───────────────────────────── auras ─────────────────────────────
GROUND = W.GROUND
BUTTERFLY = {'rest': 34, 'spread': 16, 'idle': 40, 'beat': 46, 'tempo': 3.2, 'lag': 0.2, 'curl': 0.3, 'lift': 0.1, 'shape': 2, 'shiver': 2.0, 'tuck': 0}


def auras():
    A = {}
    star = W.pane_star
    root = lambda at, anim, *boxes, **more: {'bone': 'root', 'pivot': list(at), 'anim': anim, 'boxes': list(boxes), **more}  # noqa: E731
    # three rings of light turning round the body, each at its own tilt and speed
    A['energyrings'] = ('Pierścienie energii', 'Energy rings', 2, [
        root((0, 15, 0), 'spin', box((-9, 0, -9), (18, 0, 18), 'ring'), rot=[16, 0, 10], rate=2.6, glow=True),
        root((0, 8, 0), 'spin', box((-10, 0, -10), (20, 0, 20), 'ring2'), rot=[-12, 0, -14], rate=-2.0, glow=True),
        root((0, 1, 0), 'spin', box((-8, 0, -8), (16, 0, 16), 'ring3'), rot=[10, 0, -8], rate=3.2, glow=True),
        *[star('root', (0, (17, 9, 2)[i], 11), 'orbit', size=5, scale=0.5, phase=round(i * math.tau / 3, 4), rate=(1.2, -1.0, 1.4)[i]) for i in range(3)],
    ])
    # a little storm of your own: a dark cloud over the head, lightning, rain
    A['stormcloud'] = ('Burzowa chmura', 'Storm cloud', 1, [
        root((0, -14, 0), 'float', box((-6, -2, -4), (12, 3, 8), 'cloud'), box((-4, -4, -3), (8, 2, 6), 'cloudtop'), box((-8, -1, -2), (3, 2, 4), 'puff'), box((5, -1.5, -3), (3, 2, 5), 'puff2'), rate=0.9),
        root((-3, -13, 1), 'flicker', box((-2, 0, 0), (4, 7, 0), 'bolt'), box((0, 0, -2), (0, 7, 4), 'boltside'), parent=0, glow=True, phase=0.0),
        root((3.5, -13, -1), 'flicker', box((-2, 0, 0), (4, 7, 0), 'bolt'), box((0, 0, -2), (0, 7, 4), 'boltside'), parent=0, glow=True, phase=3.1, scale=0.8),
        root((0, -13, 0), 'shimmer', box((-5, 0, 0), (10, 9, 0), 'rain'), box((0, 0, -4), (0, 9, 8), 'rainside'), parent=0, clear=True, rate=1.0),
    ])
    # hearts going round, a pink ring on the ground
    A['heartaura'] = ('Wir serduszek', 'Heart swirl', 1, [
        root((0, GROUND, 0), 'spin', box((-11, 0, -11), (22, 0, 22), 'ground'), rate=0.5, glow=True),
        *[star('root', (0, (19, 11, 3, -4, 7, 15)[i], (11, 12, 11, 9, 13, 12)[i]), 'orbit', size=7, scale=(0.6, 0.5, 0.7, 0.55, 0.45, 0.6)[i], phase=round(i * math.tau / 6 * 1.7, 4),
               rate=(0.7, -0.55, 0.8, -0.7, 0.6, -0.65)[i], tex=('heart', 'heart2')[i % 2]) for i in range(6)],
    ])
    # a blizzard of your own: snowflakes whirling, frost on the ground
    A['blizzard'] = ('Śnieżna zamieć', 'Blizzard', 1, [
        root((0, GROUND, 0), 'spin', box((-13, 0, -13), (26, 0, 26), 'frost'), rate=-0.4, glow=True),
        *[star('root', (0, (20, 14, 8, 2, -4, 11, 17)[i], (10, 13, 11, 14, 9, 15, 12)[i]), 'orbit', size=7, scale=(0.5, 0.65, 0.45, 0.6, 0.5, 0.4, 0.55)[i], phase=round(i * 2.3, 4),
               rate=(1.5, 1.1, 1.8, 1.3, 1.6, 2.0, 1.2)[i], tex='flake') for i in range(7)],
    ])
    # butterflies fluttering round the player over a ring of flowers
    spots = [(round(11 * math.sin(i * math.tau / 4 + 0.4), 3), (16, 3, 10, -3)[i], round(11 * math.cos(i * math.tau / 4 + 0.4), 3)) for i in range(4)]
    flutter = [root((0, GROUND, 0), 'spin', box((-11, 0, -11), (22, 0, 22), 'meadow'), rate=1.3)]
    for i, at in enumerate(spots):
        me = len(flutter)
        turn = round(math.degrees(i * math.tau / 4 + 0.4) + 90)
        flutter.append(root(at, 'float', box((-0.5, -1.5, -0.5), (1, 3, 1), 'insect'), parent=0, phase=round(i * 1.9, 3), rate=2.2, rot=[0, turn, 0], scale=0.8))
        flutter.append(root(at, 'flapL', box((0.5, -3, 0), (5, 6, 0), f'wing{i % 2}'), parent=me, scale=0.8))
        flutter.append(root(at, 'flapR', box((-5.5, -3, 0), (5, 6, 0), f'wing{i % 2}', mirror=True), parent=me, scale=0.8))
    A['butterflies'] = ('Rój motyli', 'Butterfly swarm', 2, flutter)
    # a record turning under the feet, notes in the air
    A['musicaura'] = ('Winyl i nutki', 'Vinyl and notes', 2, [
        root((0, GROUND, 0), 'spin', box((-11, 0, -11), (22, 0, 22), 'vinyl'), rate=4.0),
        root((0, GROUND - 0.2, 0), 'spin', box((-13, 0, -13), (26, 0, 26), 'halo'), rate=-0.8, glow=True),
        *[star('root', (0, (18, 9, 1, 13, 5)[i], (11, 13, 12, 14, 10)[i]), 'orbit', size=7, scale=(0.6, 0.5, 0.65, 0.45, 0.55)[i], phase=round(i * math.tau / 5 * 2, 4), rate=(0.9, -0.7, 0.8, -1.0, 0.75)[i],
               tex=('note', 'note2', 'note3')[i % 3]) for i in range(5)],
    ])
    out = {iid: {'slot': 'aura', 'name': name, 'nameEn': en, 'density': density, 'parts': parts} for iid, (name, en, density, parts) in A.items()}
    out['butterflies']['wing'] = BUTTERFLY
    return out


def paint_aura(iid, px, areas, k):
    P = W.painter(px, areas, k)
    W.star_pane(px, areas, k, 'star', (220, 250, 255), CYAN)
    W.star_pane(px, areas, k, 'starside', (220, 250, 255), CYAN)
    if iid == 'energyrings':
        for key, colour, light, dashes in (('ring', CYAN, (220, 250, 255), 6), ('ring2', MAGENTA, (255, 214, 246), 4), ('ring3', (120, 255, 170), (226, 255, 236), 8)):
            for rect in both(areas, key, k):
                def fn(r, a, x, y, colour=colour, light=light, dashes=dashes):
                    on = math.sin(a * dashes) > -0.55  # the ring in dashes, so its turning shows
                    if abs(r - 0.9) < 0.055 and on:
                        return (*light, 255)
                    if abs(r - 0.9) < 0.11 and on:
                        return (*colour, 170)
                    if abs(r - 0.72) < 0.03 and math.sin(a * dashes * 2 + 1) > 0.5:
                        return (*colour, 200)
                    return None
                disc(px, rect, fn)
    elif iid == 'stormcloud':
        grey, light, dark = (86, 90, 108), (130, 134, 152), (52, 54, 70)
        for key in ('cloud', 'cloudtop', 'puff', 'puff2'):
            P(key, top=lambda x, y, w, h: light if hsh(x // 2, y // 2, 3) > 0.4 else grey, bottom=lambda x, y, w, h: dark if hsh(x // 2, y, 5) > 0.3 else (36, 38, 52),
              side=lambda x, y, w, h: light if y == 0 else dark if y == h - 1 else grey)
        rows_pane(px, areas, k, 'bolt', BOLT, {'b': (255, 240, 130, 255), 'W': (255, 255, 255, 255)})
        for key in ('rain', 'rainside'):
            P(key, all=lambda x, y, w, h: (150, 200, 255, 190) if (x * 5 + y) % 7 == 0 and x % 2 == 0 else (200, 230, 255, 120) if (x * 5 + y) % 7 == 1 and x % 2 == 0 else None)
    elif iid == 'heartaura':
        rows_pane(px, areas, k, 'heart', HEART7, {'a': (255, 60, 120, 255), 'b': (255, 110, 160, 255), 'W': (255, 255, 255, 255)})
        rows_pane(px, areas, k, 'heart2', HEART7, {'a': (255, 130, 190, 255), 'b': (255, 190, 220, 255), 'W': (255, 255, 255, 255)})
        for rect in both(areas, 'ground', k):
            W.ring_texture(px, rect, (255, 90, 150), (255, 200, 225), (0.95, 0.82), fade=0.14)

            def fn(r, a, x, y):
                # little hearts between the two rings
                seg = (a + math.pi) / math.tau * 10
                u, v = (seg % 1 - 0.5) * 6.5, (r - 0.885) * 34
                return (255, 220, 235, 255) if abs(v) < 1.2 and abs(u) < 1.3 - abs(v) * 0.6 else None
            disc(px, rect, fn)
    elif iid == 'blizzard':
        rows_pane(px, areas, k, 'flake', FLAKE7, {'a': (170, 220, 255, 220), 'b': (226, 244, 255, 255), 'W': (255, 255, 255, 255)})
        for rect in both(areas, 'frost', k):
            W.ring_texture(px, rect, (150, 210, 255), (236, 248, 255), (0.96, 0.6), spokes=12, star=6, fade=0.16)
            disc(px, rect, lambda r, a, x, y: (255, 255, 255, 230) if 0.62 < r < 0.94 and hsh(x, y, 91) > 0.9 else None)
    elif iid == 'butterflies':
        P('insect', all=lambda x, y, w, h: (40, 30, 40) if y % 2 else (70, 54, 60))
        for i, (a, b, c) in enumerate((((255, 150, 40), (255, 220, 90), (40, 26, 30)), ((90, 150, 255), (190, 230, 255), (30, 30, 70)))):
            def wing(x, y, w, h, a=a, b=b, c=c):
                # a forewing and a hindwing with a dark rim and a spot of light
                fx, fy = x / (w - 1), y / (h - 1)
                top = math.hypot((fx - 0.45) / 0.58, (fy - 0.3) / 0.36)
                low = math.hypot((fx - 0.34) / 0.42, (fy - 0.76) / 0.27)
                m = min(top, low)
                if m > 1:
                    return None
                if m > 0.78:
                    return c
                return (255, 255, 255) if (round(fx * 9), round(fy * 11)) in ((6, 3), (4, 9)) else b if m < 0.4 else a
            P(f'wing{i}', front=wing, back=wing)
        for rect in both(areas, 'meadow', k):
            def fn(r, a, x, y):
                if not 0.6 < r < 0.98:
                    return None
                s = hsh(x // 2, y // 2, 37)
                if s > 0.93:
                    return ((255, 120, 170), (255, 230, 90), (255, 255, 255), (170, 140, 255))[int(s * 400) % 4] + (255,)
                return (80, 190, 90, 255) if hsh(x, y, 11) > 0.86 else None
            disc(px, rect, fn)
    elif iid == 'musicaura':
        for rect in both(areas, 'vinyl', k):
            def fn(r, a, x, y):
                if r > 0.98:
                    return None
                if r < 0.06:
                    return None  # the hole
                if r < 0.36:  # the label, in two colours so the turning shows
                    return (*(MAGENTA if math.sin(a * 2) > 0 else (255, 214, 70)), 255) if r > 0.1 else (250, 250, 250, 255)
                shine = abs(math.sin(a - 0.6)) > 0.96
                return (70, 72, 86, 255) if shine else (38, 38, 48, 255) if int(r * 44) % 3 == 0 else (16, 16, 22, 255)
            disc(px, rect, fn)
        for rect in both(areas, 'halo', k):
            disc(px, rect, lambda r, a, x, y: (*mix(CYAN, MAGENTA, (math.sin(a * 3) + 1) / 2), 220) if abs(r - 0.93) < 0.035 else (*CYAN, 70) if 0.84 < r < 0.98 else None)
        for key, c in (('note', CYAN), ('note2', MAGENTA), ('note3', (255, 230, 90))):
            rows_pane(px, areas, k, key, NOTE7, {'b': (*c, 255)})
    else:
        raise KeyError(iid)


# ───────────────────────────── more hats ─────────────────────────────
def hats():
    hat, moving, glint = W.G.hat, W.G.moving, W.G.glint
    on = lambda *boxes, **more: {'bone': 'head', 'pivot': [0, 0, 0], 'boxes': list(boxes), **more}  # noqa: E731
    H = {}
    # a knight's helmet: closed, with a slit to look through, a ridge and a red plume that sways
    H['knighthelm'] = ('Hełm rycerza', 'Knight helmet', [
        on(box((-4, -8, -4), (8, 8, 8), 'helm', inflate=0.9), box((-5, -5.6, -5.8), (10, 2, 1), 'visor'), box((-0.5, -10.4, -4), (1, 2, 8), 'crest')),
        moving((0, -10.4, 1), [box((-1, -13.4, 0), (2, 3, 6), 'plume')], 'dangle', rate=0.25),
    ])
    # a samurai's helmet: a dark dome, a neck guard of laced plates, a golden crescent over the brow
    H['kabuto'] = ('Hełm samuraja', 'Samurai helmet', [
        on(box((-4, -8.4, -4), (8, 3, 8), 'dome', inflate=0.85), box((-5.9, -4.6, -3), (1, 4, 8), 'guard'), box((4.9, -4.6, -3), (1, 4, 8), 'guard'), box((-5, -4.6, 4.9), (10, 4, 1), 'guardback'),
           box((-5, -6.7, -6.4), (10, 1, 2), 'peak'), box((-1, -10.1, -1), (2, 1, 2), 'knob')),
        on(box((-6, -15, -4.95), (12, 8, 0), 'crest')),
        glint((3.5, -13, -5.5), 0.4, 2.1),
    ])
    # a painter's beret, pulled to one side, with its little stalk
    H['beret'] = ('Beret', 'Beret', [
        on(box((-4, -8, -4), (8, 1, 8), 'band', inflate=0.55), box((-4, -10, -5), (10, 2, 10), 'top'), box((-3, -10.8, -4), (8, 1, 8), 'crown'), box((0.5, -11.6, -0.5), (1, 1, 1), 'stalk')),
    ])
    # a unicorn's horn in a spiral, on a band with two little ears
    H['unicornhorn'] = ('Róg jednorożca', 'Unicorn horn', [
        on(box((-4, -8.7, -1), (8, 1, 2), 'band', inflate=0.2), *W.G.pair([box((2, -10.7, -0.5), (2, 2, 1), 'ear')])),
        {'bone': 'head', 'pivot': [0, -8, -3], 'rot': [-20, 0, 0], 'boxes': [box((-1, -2, -1), (2, 2, 2), 'horn0'), box((-0.5, -5, -0.5), (1, 3, 1), 'horn1'), box((-0.5, -6.5, -0.5), (1, 2, 1), 'horn2', inflate=-0.2)]},
        glint((0.3, -13.2, -5.4), 0.9, 1.6),
    ])
    # a dinosaur's hood: the face looks out of its jaws, spikes down the back of the head
    H['dinohood'] = ('Kaptur dinozaura', 'Dino hood', [
        on(box((-4, -8, -4), (8, 8, 8), 'hood', inflate=0.95), box((-4, -10.4, -5.6), (8, 3, 4), 'snout'), box((-4.6, -12.2, -3.2), (2, 2, 2), 'eye'), box((2.6, -12.2, -3.2), (2, 2, 2), 'eye'),
           *[box((-0.5, -10.9 + i * 0.2, -1.5 + i * 2.6), (1, 2, 2), 'spike') for i in range(3)], box((-0.5, -6, 4.9), (1, 2, 2), 'spike'), box((-0.5, -2.5, 4.9), (1, 2, 2), 'spike')),
    ])
    # a frog cap: two round eyes on top and a wide smile
    H['froghat'] = ('Czapka żabka', 'Frog cap', [
        on(box((-4, -8.4, -4), (8, 3, 8), 'cap', inflate=0.75), box((-4.4, -11.6, -4), (3, 3, 3), 'eye'), box((1.4, -11.6, -4), (3, 3, 3), 'eye')),
    ])
    # a birthday cake on a plate: icing running down, cherries, a candle whose flame flickers
    H['cakehat'] = ('Tort na głowie', 'Cake on the head', [
        on(box((-5, -9, -5), (10, 1, 10), 'plate'), box((-4, -13, -4), (8, 4, 8), 'cake'), box((-4, -13.4, -4), (8, 2, 8), 'icing', inflate=0.25), box((-0.5, -16.5, -0.5), (1, 3, 1), 'candle'),
           box((-3.5, -14.6, -3.5), (1, 1, 1), 'cherry'), box((2.5, -14.6, -3.5), (1, 1, 1), 'cherry'), box((-3.5, -14.6, 2.5), (1, 1, 1), 'cherry'), box((2.5, -14.6, 2.5), (1, 1, 1), 'cherry')),
        {'bone': 'head', 'pivot': [0, -16.5, 0], 'anim': 'flicker', 'glow': True, 'boxes': [box((-1.5, -3, 0), (3, 3, 0), 'flame'), box((0, -3, -1.5), (0, 3, 3), 'flameside')]},
    ])
    # a reindeer's antlers on a band, a little golden bell on one of them
    H['antlers'] = ('Rogi renifera', 'Reindeer antlers', [
        on(box((-4, -8.7, -1), (8, 1, 2), 'band', inflate=0.2), box((1, -16.7, 0), (7, 8, 0), 'antler'), box((-8, -16.7, 0), (7, 8, 0), 'antler', mirror=True),
           *W.G.pair([box((3.4, -9.6, -1), (2, 1, 2), 'ear')])),
        moving((6, -12.2, 0), [box((5.5, -12.2, -0.5), (1, 2, 1), 'bell')], 'dangle', rate=0.8),
    ])
    # a fur hat with ear flaps that swing, a little star on the front
    H['ushanka'] = ('Uszatka', 'Ushanka', [
        # (it ends over the eyes – the owner, 29 December: „skróć trochę tę uszatkę”)
        on(box((-4, -8.4, -4), (8, 3, 8), 'fur', inflate=0.9), box((-4, -9.6, -5.7), (8, 3, 1), 'flap'), box((-1, -9.1, -6.0), (2, 2, 1), 'star')),
        moving((5.3, -5.4, 0), [box((4.8, -5.4, -2.5), (1, 4, 5), 'earflap')], 'dangle', rate=0.12),
        moving((-5.3, -5.4, 0), [box((-5.8, -5.4, -2.5), (1, 4, 5), 'earflap', mirror=True)], 'dangle', rate=0.12, phase=1.6),
    ])
    # a builder's hard hat with a lamp that shines
    H['hardhat'] = ('Kask budowlańca', 'Hard hat', [
        on(box((-4, -8.4, -4), (8, 3, 8), 'shell', inflate=0.85), box((-1, -10.2, -5), (2, 1, 10), 'ridge'), box((-5, -6.6, -7.6), (10, 1, 3), 'peak'), box((-5.3, -6.6, -5), (1, 1, 10), 'rim'), box((4.3, -6.6, -5), (1, 1, 10), 'rim'),
           box((-1.5, -9, -6), (3, 2, 1), 'lamp')),
        {'bone': 'head', 'pivot': [0, -8, -6.1], 'anim': 'pulse', 'glow': True, 'boxes': [box((-1, -0.7, 0), (2, 1.4, 0), 'light')]},
    ])
    # an old television set instead of a head: a face on the screen, two antennas
    H['tvhead'] = ('Telewizor na głowie', 'TV head', [
        on(box((-4, -8, -4), (8, 8, 8), 'tv', inflate=1.35), box((4.4, -3.5, -5.9), (1, 1, 1), 'dial'), box((4.4, -1.8, -5.9), (1, 1, 1), 'dial'), box((-1, -10.4, -1), (2, 1, 2), 'base')),
        {'bone': 'head', 'pivot': [0, -10.4, 0], 'rot': [0, 0, 28], 'boxes': [box((-0.5, -6, -0.5), (1, 6, 1), 'antenna')]},
        {'bone': 'head', 'pivot': [0, -10.4, 0], 'rot': [0, 0, -28], 'boxes': [box((-0.5, -6, -0.5), (1, 6, 1), 'antenna')]},
        # (the lit face lies exactly over the screen's own pixels: six of the set's eight across)
        {'bone': 'head', 'pivot': [-1.3375, -4, -5.42], 'scale': 1.3375, 'anim': 'pulse', 'glow': True, 'boxes': [box((-2, -3, 0), (5, 6, 0), 'screen')]},
    ])
    # a sombrero: a huge brim turned up at the edge, a tall crown with a band in many colours
    H['sombrero'] = ('Sombrero', 'Sombrero', hat(
        box((-9, -9.2, -9), (18, 1, 18), 'brim'), box((-9, -10.2, -9), (18, 1, 1), 'edge'), box((-9, -10.2, 8), (18, 1, 1), 'edge'), box((-9, -10.2, -8), (1, 1, 16), 'edgeside'), box((8, -10.2, -8), (1, 1, 16), 'edgeside'),
        box((-4, -12.2, -4), (8, 3, 8), 'crown'), box((-3, -14.2, -3), (6, 2, 6), 'crown2'), box((-2, -15.2, -2), (4, 1, 4), 'crowntop')))
    return {iid: {'slot': 'hat', 'name': name, 'nameEn': en, 'density': 1, 'parts': parts} for iid, (name, en, parts) in H.items()}


FLAME3 = ['.Y.', 'YWY', 'OYO']
ANTLER = ['.....#.', '#....#.', '#.#..#.', '#.#.##.', '###.#..', '.#.##..', '.###...', '..##...']
CRESCENT = ['#..........#', '##........##', '##........##', '.##......##.', '.###....###.', '..###..###..', '...######...', '....####....']


def paint_hat(iid, px, areas, k):
    P = W.painter(px, areas, k)
    W.star_pane(px, areas, k, 'star', (255, 255, 255), (255, 240, 190))
    W.star_pane(px, areas, k, 'starside', (255, 255, 255), (255, 240, 190))
    if iid == 'knighthelm':
        def plate(x, y, w, h):
            return STEEL_LINE if y in (0, h - 1) else STEEL_L if x % 5 == 0 else STEEL

        def front(x, y, w, h):
            if y in (3, 4) and 1 <= x <= w - 2:
                return None  # the slit: the eyes look through it
            if y >= 6 and x in (2, 5) and y % 2 == 0:
                return (20, 22, 30)  # breathing holes
            return STEEL_L if x in (3, 4) else plate(x, y, w, h)
        P('helm', front=front, top=lambda x, y, w, h: STEEL_L if x in (3, 4) else STEEL, bottom=solid(None), all=plate)
        P('visor', front=lambda x, y, w, h: None if y == 1 and 1 <= x <= w - 2 else GOLD if y == 0 else STEEL_D, back=solid(None), all=solid(STEEL_D))
        P('crest', all=solid(GOLD), top=solid(GOLD_L))
        P('plume', all=lambda x, y, w, h: (150, 20, 30) if (x + y) % 3 == 0 else (226, 50, 50), top=solid((250, 90, 80)))
    elif iid == 'kabuto':
        black, lace, red = (30, 28, 40), (200, 40, 40), (150, 24, 30)
        P('dome', all=lambda x, y, w, h: GOLD if y == h - 1 else (56, 52, 70) if x % 2 == 0 else black, top=lambda x, y, w, h: (56, 52, 70) if (x in (3, 4) or y in (3, 4)) else black)
        for key in ('guard', 'guardback'):
            P(key, all=lambda x, y, w, h: GOLD if y == h - 1 else lace if y % 2 == 1 and x % 2 == 0 else black if y % 2 == 0 else red)
        P('peak', all=solid(black), front=lambda x, y, w, h: GOLD, top=solid((56, 52, 70)))
        P('knob', all=solid(GOLD))
        for name in ('front', 'back'):
            f = W.G.faces(*areas['crest']['uv'], areas['crest']['size'], k)[name]
            x0, y0 = round(f[0]), round(f[1])
            for y, row in enumerate(CRESCENT):
                for x, ch in enumerate(row):
                    if ch == '#':
                        px[x0 + x, y0 + y] = (*(GOLD_L if y < 3 or (x + y) % 5 == 0 else GOLD), 255)
    elif iid == 'beret':
        red, red_l, red_d = (190, 34, 44), (226, 70, 70), (130, 16, 30)
        P('band', all=solid((30, 26, 30)), top=solid(None), bottom=solid(None))
        P('top', top=lambda x, y, w, h: red_l if (x - 3) ** 2 + (y - 3) ** 2 < 6 else red, bottom=solid(red_d), all=lambda x, y, w, h: red if y == 0 else red_d)
        P('crown', top=lambda x, y, w, h: red_l if x + y < 6 else red, all=solid(red))
        P('stalk', all=solid(red_d))
    elif iid == 'unicornhorn':
        white, pink = (255, 250, 246), (255, 170, 210)
        P('band', all=solid(white))
        P('ear', front=lambda x, y, w, h: pink if (x, y) == (0, 1) or (x, y) == (1, 1) else white, all=solid(white))
        for i, key in enumerate(('horn0', 'horn1', 'horn2')):
            P(key, all=lambda x, y, w, h, i=i: raw(GOLD_L) if (x + y + i) % 3 == 0 else raw((255, 236, 250)) if (x + y + i) % 3 == 1 else raw(pink))
    elif iid == 'dinohood':
        green, light, dark, belly = (70, 170, 80), (120, 214, 110), (36, 110, 60), (236, 226, 150)

        def scales(x, y, w, h):
            return dark if (x * 2 + y * 3) % 7 == 0 else light if (x + y * 2) % 9 == 0 else green

        def front(x, y, w, h):
            if 1 <= x <= w - 2 and 1 <= y <= h - 2:
                return None  # the face
            if y == 0 and 1 <= x <= w - 2:
                return (255, 255, 255) if x % 2 else green  # teeth over the brow
            return scales(x, y, w, h)
        P('hood', front=front, bottom=solid(None), all=scales)
        P('snout', front=lambda x, y, w, h: (20, 40, 24) if y == 1 and x in (2, 5) else scales(x, y, w, h), bottom=lambda x, y, w, h: (255, 255, 255) if y == 0 and x % 2 else belly, all=scales)
        P('eye', front=lambda x, y, w, h: (255, 255, 255) if (x, y) == (0, 0) else (20, 20, 24) if x < 2 and y < 2 else green, all=solid(green), top=solid(light))
        P('spike', all=lambda x, y, w, h: (255, 170, 60) if y == 0 else (236, 120, 40))
    elif iid == 'froghat':
        green, light, dark = (96, 190, 80), (150, 226, 120), (50, 130, 60)
        P('cap', front=lambda x, y, w, h: dark if (y == 2 and 1 <= x <= 6) or (y == 1 and x in (0, 7)) else (255, 150, 170) if y == 1 and x in (1, 6) else green, top=speck(green, light, 6), all=lambda x, y, w, h: dark if y == h - 1 else green)
        P('eye', front=lambda x, y, w, h: (20, 24, 20) if (x, y) in ((1, 1), (1, 2)) else (255, 255, 255) if x in (0, 1, 2) and y in (0, 1, 2) and not (x == 2 and y == 2) and (x, y) != (0, 2) else green,
          top=solid(light), all=solid(green))
    elif iid == 'cakehat':
        sponge, sponge_d, cream, pink, pink_l = (232, 190, 130), (196, 150, 96), (255, 250, 240), (255, 130, 180), (255, 190, 220)
        P('plate', all=solid((230, 234, 244)), top=lambda x, y, w, h: (255, 255, 255) if x in (0, w - 1) or y in (0, h - 1) else (214, 220, 234))
        P('cake', all=lambda x, y, w, h: cream if y == 2 else (226, 60, 80) if y == 2 else sponge_d if (x + y) % 4 == 0 else sponge, top=solid(pink))
        P('icing', all=lambda x, y, w, h: (pink_l if y == 0 else pink) if y == 0 or (x * 7 + 3) % 5 < 2 else None, top=lambda x, y, w, h: pink_l if (x + y) % 3 == 0 else pink, bottom=solid(None))
        P('candle', all=lambda x, y, w, h: (255, 255, 255) if y % 2 else (90, 170, 255))
        P('cherry', all=solid((214, 30, 50)), top=solid((255, 110, 110)))
        rows_pane(px, areas, k, 'flame', FLAME3, {'W': (255, 250, 200, 255), 'Y': (255, 214, 90, 255), 'O': (255, 140, 40, 235)})
    elif iid == 'antlers':
        brown, light = (134, 94, 60), (180, 134, 90)
        P('band', all=solid((90, 60, 40)))
        P('ear', all=solid(brown), front=lambda x, y, w, h: (236, 190, 160) if x == 1 else brown)
        for name in ('front', 'back'):
            f = W.G.faces(*areas['antler']['uv'], areas['antler']['size'], k)[name]
            x0, y0 = round(f[0]), round(f[1])
            for y, row in enumerate(ANTLER):
                for x, ch in enumerate(row if name == 'front' else row[::-1]):
                    if ch == '#':
                        px[x0 + x, y0 + y] = (*(light if y < 2 else brown), 255)
        P('bell', all=lambda x, y, w, h: raw(GOLD_L) if y == 0 else raw(GOLD), bottom=solid(raw(GOLD_D)))
    elif iid == 'ushanka':
        fur, fur_l, fur_d, inner = (96, 70, 50), (130, 100, 74), (64, 44, 30), (226, 206, 170)

        def hairs(x, y, w, h):
            return fur_d if hsh(x, y, 5) > 0.72 else fur_l if hsh(x, y, 7) > 0.8 else fur
        P('fur', all=hairs, bottom=solid(None))
        P('flap', front=lambda x, y, w, h: inner if hsh(x, y, 9) > 0.3 else (200, 176, 140), all=solid(inner))
        P('earflap', all=hairs, left=lambda x, y, w, h: inner, bottom=solid(inner))
        P('star', front=lambda x, y, w, h: raw((226, 40, 40)), all=solid(raw((150, 20, 26))))
    elif iid == 'hardhat':
        yellow, light, dark = (250, 200, 40), (255, 232, 120), (200, 140, 16)
        P('shell', all=lambda x, y, w, h: dark if y == h - 1 else light if y == 0 else yellow, top=solid(yellow), bottom=solid(None))
        P('ridge', all=solid(light), top=solid((255, 244, 170)))
        for key in ('peak', 'rim'):
            P(key, all=solid(dark), top=solid(yellow))
        P('lamp', front=lambda x, y, w, h: (255, 255, 230) if x == 1 else (60, 64, 76), all=solid((60, 64, 76)))
        P('light', front=solid((255, 250, 200, 255)), back=solid(None))
    elif iid == 'tvhead':
        wood, wood_d, grey = (150, 100, 60), (104, 66, 38), (60, 62, 72)
        face = ['.....', 'c...c', 'c...c', '.....', 'c...c', '.ccc.']
        P('tv', front=lambda x, y, w, h: (wood_d if x == 0 or y in (0, h - 1) else (60, 200, 160) if face[y - 1][x - 1] == 'c' else (14, 18, 22)) if x < 6 else (wood_d if y in (0, h - 1) or x == w - 1 else grey),
          all=lambda x, y, w, h: wood_d if x in (0, w - 1) or y in (0, h - 1) or y % 3 == 0 else wood, back=lambda x, y, w, h: wood_d if x in (0, w - 1) or y in (0, h - 1) else (30, 30, 36) if y % 2 and 2 <= x <= 5 else grey)
        P('dial', all=solid((230, 230, 236)), front=lambda x, y, w, h: (255, 80, 80))
        P('base', all=solid(grey))
        P('antenna', all=lambda x, y, w, h: (255, 80, 80) if y == 0 else (200, 204, 216))
        P('screen', front=lambda x, y, w, h: raw((110, 255, 200)) if face[y][x] == 'c' else None, back=solid(None))
    elif iid == 'sombrero':
        straw, straw_l, straw_d = (232, 196, 110), (250, 224, 150), (186, 146, 70)
        band = ((226, 50, 60), (60, 170, 90), (255, 255, 255), (60, 120, 230), (255, 200, 40))

        def zig(x, y, w, h):
            return band[(x + (y % 2) * 2) % len(band)]
        P('brim', top=lambda x, y, w, h: (lambda r: zig(x, y, w, h) if 7.2 < r < 8.4 else straw_d if int(r * 2) % 3 == 0 else straw)(max(abs(x - 8.5), abs(y - 8.5))), bottom=solid(straw_d), all=solid(straw))
        for key in ('edge', 'edgeside'):
            P(key, all=lambda x, y, w, h: zig(x, 0, w, h), top=solid(straw_l))
        P('crown', all=lambda x, y, w, h: zig(x, y, w, h) if y >= 1 else straw, top=solid(straw))
        P('crown2', all=lambda x, y, w, h: straw_d if (x + y) % 3 == 0 else straw, top=solid(straw))
        P('crowntop', all=solid(straw_l))
    else:
        raise KeyError(iid)


# ───────────────────────────── more wings ─────────────────────────────
WINGS = {
    'dragonfly': ('Ważki', 'Dragonfly', dict(width=18, height=16, top=-5, cuts=(6, 12))),
    'leafwings': ('Liściaste', 'Leaf', dict(width=15, height=20, top=-6, cuts=(5, 10))),
    'crystalwings': ('Kryształowe', 'Crystal', dict(width=16, height=20, top=-7, cuts=(6, 11))),
    'bonewings': ('Kościane', 'Bone', dict(width=17, height=20, top=-6, cuts=(7, 12))),
    'pixelwings': ('Pikselowe', 'Pixel', dict(width=16, height=20, top=-6, cuts=(6, 11))),
    'cloudwings': ('Chmurkowe', 'Cloud', dict(width=15, height=18, top=-6, cuts=(5, 10))),
}
WING_STYLES = {
    # a dragonfly: stiff glassy wings that whirr and almost never rest
    'dragonfly': {'rest': 10, 'spread': 4, 'idle': 7, 'beat': 16, 'tempo': 3.4, 'lag': 0.1, 'curl': 0.2, 'lift': 0.1, 'shape': 2, 'shiver': 3.0, 'tuck': 36},
    # leaves: they sway as if a wind went through them
    'leafwings': {'rest': 24, 'spread': 8, 'idle': 7, 'beat': 24, 'tempo': 1.0, 'lag': 0.55, 'curl': 1.1, 'lift': 0.4, 'shape': 0, 'shiver': 0.7, 'tuck': 28},
    # crystal: heavy and stiff, small exact beats
    'crystalwings': {'rest': 28, 'spread': 12, 'idle': 3, 'beat': 18, 'tempo': 0.8, 'lag': 0.3, 'curl': 0.5, 'lift': 0.3, 'shape': 0, 'shiver': 0.4, 'tuck': 22},
    # bones: slow deep beats that come down hard, the finger bones rattle after them
    'bonewings': {'rest': 22, 'spread': 5, 'idle': 4, 'beat': 30, 'tempo': 0.85, 'lag': 0.8, 'curl': 1.6, 'lift': 0.65, 'shape': 1, 'shiver': 0.3, 'tuck': 30},
    # pixels: beats that snap from frame to frame
    'pixelwings': {'rest': 20, 'spread': 8, 'idle': 5, 'beat': 26, 'tempo': 1.3, 'lag': 0.4, 'curl': 0.8, 'lift': 0.4, 'shape': 1, 'shiver': 0, 'tuck': 28},
    # clouds: the softest and slowest of all
    'cloudwings': {'rest': 24, 'spread': 8, 'idle': 6, 'beat': 22, 'tempo': 0.75, 'lag': 0.6, 'curl': 1.2, 'lift': 0.5, 'shape': 0, 'shiver': 0, 'tuck': 26},
}


def wing_picture(kind, w, h):
    """A wing as seen from behind with its root on the left."""
    G = W.G
    X = lambda f: f * (w - 1)  # noqa: E731
    Y = lambda f: f * (h - 1)  # noqa: E731
    if kind == 'dragonfly':
        upper = [(0, 0.34), (0.2, 0.14), (0.62, 0.02), (0.94, 0.03), (1.0, 0.13), (0.9, 0.24), (0.5, 0.36), (0, 0.5)]
        lower = [(0, 0.5), (0.4, 0.5), (0.84, 0.64), (0.98, 0.8), (0.9, 0.93), (0.66, 0.92), (0.3, 0.76), (0, 0.64)]
        mask = G.smooth_mask(w, h, [('poly', upper), ('poly', lower)])
        dist = G.edge_distance(mask)

        def colour(x, y):
            fx, fy = x / max(1, w - 1), y / max(1, h - 1)
            up = fy < 0.5 - 0.0 * fx and y < h * (0.44 + 0.06 * (1 - fx))
            base = mix((206, 246, 255), (150, 220, 255), fx)
            if fx > 0.72:
                base = mix(base, (255, 170, 236) if up else (170, 255, 214), (fx - 0.72) * 3)  # the tips shimmer
            axis = (0.36 - 0.3 * fx) if up else (0.56 + 0.3 * fx)
            if abs(fy - axis) < 0.022:
                return (70, 110, 150)  # the main vein
            if (x + (y // 2) * 3) % 5 == 0 and dist.get((x, y), 5) > 1.2:
                return tone(base, 0.78)  # the net of little veins
            if (fx > 0.8 and abs(fy - axis) < 0.06):
                return (60, 80, 120)  # the dark spot near the tip
            return base
        return G.wing_mask_colours(mask, colour, (236, 252, 255))
    if kind == 'leafwings':
        leaves = [((-0.06, -0.02, 1.0, 0.36), 0.17, ((70, 170, 70), (130, 214, 96))), ((-0.06, 0.27, 0.92, 0.67), 0.47, ((96, 186, 60), (170, 226, 90))), ((-0.06, 0.58, 0.72, 0.99), 0.785, ((226, 150, 40), (250, 206, 80)))]
        mask = G.smooth_mask(w, h, [('ellipse', e) for e, _, _ in leaves])
        dist = G.edge_distance(mask)

        def colour(x, y):
            fx, fy = x / max(1, w - 1), y / max(1, h - 1)
            e, mid, (dark, light) = min(leaves, key=lambda leaf: abs(fy - leaf[1]))
            if abs(fy - mid) < 0.02:
                return tone(dark, 0.6)  # the midrib
            side = 1 if fy > mid else -1
            if (x - side * round((fy - mid) * h * 0.9)) % 5 == 0 and dist.get((x, y), 5) > 1.5:
                return tone(dark, 0.78)  # veins leaning to the tip
            return mix(dark, light, min(1, fx * 1.2)) if dist.get((x, y), 5) > 1.6 else light
        return G.wing_mask_colours(mask, colour, (40, 100, 50))
    if kind == 'crystalwings':
        im = Image.new('RGBA', (w, h), (0, 0, 0, 0))
        d = ImageDraw.Draw(im)
        shards = [(0.1, 0.3, 0.2, 0.62, (190, 120, 255)), (0.3, 0.2, 0.44, 0.82, (120, 190, 255)), (0.5, 0.12, 0.68, 0.98, (255, 150, 230)), (0.7, 0.06, 0.9, 0.8, (150, 130, 255)), (0.86, 0.03, 1.0, 0.5, (130, 230, 255))]
        for x0, top, x1, bottom, c in reversed(shards):
            xm = (x0 + x1) / 2
            lean = (x1 - x0) * 0.5
            pts = [(X(x0), Y(top + 0.06)), (X(xm), Y(top)), (X(x1), Y(top + 0.08)), (X(x1 + lean * 0.5), Y(bottom - 0.14)), (X(xm + lean), Y(bottom)), (X(x0 + lean * 0.4), Y(bottom - 0.16))]
            d.polygon(pts, fill=(*c, 255), outline=(*tone(c, 0.45), 255))
            # the lit facet on the left of each shard, a dark one on its right
            d.polygon([pts[0], pts[1], (X(xm + lean * 0.6), Y(bottom - 0.1)), pts[5]], fill=(*mix(c, (255, 255, 255), 0.45), 255))
            d.line([pts[1], (X(xm + lean), Y(bottom))], fill=(*tone(c, 0.7), 255))
            d.line([(X(x0) + 1, Y(top + 0.1)), (X(x0 + lean * 0.3) + 1, Y(bottom - 0.3))], fill=(255, 255, 255, 255))
        arm = [(0, Y(0.3)), (X(0.3), Y(0.12)), (X(0.62), Y(0.02)), (w - 1, Y(0.02)), (X(0.9), Y(0.14)), (X(0.5), Y(0.22)), (X(0.2), Y(0.4)), (0, Y(0.46))]
        d.polygon(arm, fill=(88, 60, 150, 255), outline=(40, 26, 80, 255))
        return im
    if kind == 'bonewings':
        im = Image.new('RGBA', (w, h), (0, 0, 0, 0))
        d = ImageDraw.Draw(im)
        bone, light, dark, rag, rag_d = (226, 218, 196), (250, 246, 232), (120, 110, 96), (70, 50, 86), (44, 30, 58)
        wrist = (X(0.42), Y(0.1))
        tips = [(X(0.98), Y(0.3)), (X(0.94), Y(0.62)), (X(0.74), Y(0.88)), (X(0.46), Y(0.97))]
        # rags of the old membrane hang between the first fingers
        for a, b, cut in ((tips[0], tips[1], 0.55), (tips[1], tips[2], 0.45), (tips[2], tips[3], 0.4)):
            pa = (wrist[0] + (a[0] - wrist[0]) * cut, wrist[1] + (a[1] - wrist[1]) * cut)
            pb = (wrist[0] + (b[0] - wrist[0]) * cut, wrist[1] + (b[1] - wrist[1]) * cut)
            d.polygon([wrist, pa, ((pa[0] + pb[0]) / 2 - 1, (pa[1] + pb[1]) / 2 - 2), pb], fill=(*rag, 255), outline=(*rag_d, 255))
        px = im.load()
        for y in range(h):
            for x in range(w):
                if px[x, y][3] and hsh(x, y, 77) > 0.86:
                    px[x, y] = (0, 0, 0, 0)  # holes
        for i, tip in enumerate(tips):
            d.line([wrist, tip], fill=(*dark, 255), width=4)
            d.line([wrist, tip], fill=(*bone, 255), width=2)
            for t in (0.5, 1.0):  # the knuckles
                kx, ky = wrist[0] + (tip[0] - wrist[0]) * t, wrist[1] + (tip[1] - wrist[1]) * t
                d.rectangle((kx - 1, ky - 1, kx + 1, ky + 1), fill=(*light, 255), outline=(*dark, 255))
        d.line([(0, Y(0.36)), (X(0.2), Y(0.2)), wrist], fill=(*dark, 255), width=5)
        d.line([(0, Y(0.36)), (X(0.2), Y(0.2)), wrist], fill=(*bone, 255), width=3)
        d.rectangle((wrist[0] - 2, wrist[1] - 2, wrist[0] + 2, wrist[1] + 2), fill=(*light, 255), outline=(*dark, 255))
        d.rectangle((0, Y(0.36) - 2, 3, Y(0.36) + 2), fill=(*light, 255), outline=(*dark, 255))
        return im
    if kind == 'pixelwings':
        im = Image.new('RGBA', (w, h), (0, 0, 0, 0))
        px = im.load()
        b = max(2, w // 8)  # one "pixel" of the wing
        cols, rows = w // b, h // b
        for by in range(rows):
            for bx in range(cols):
                top = max(0, 3 - bx) if bx < 4 else (bx - 5 if bx > 5 else 0)
                bottom = min(rows - 1, 4 + bx + (1 if bx > 2 else 0)) if bx < cols - 2 else rows - 3 - (bx - (cols - 2)) * 2
                if not top <= by <= bottom or (bx + by) % 7 == 6 and by > bottom - 2:
                    continue
                t = (bx / cols * 0.6 + by / rows * 0.4)
                c = mix((60, 255, 170), (60, 170, 255), t * 2) if t < 0.5 else mix((60, 170, 255), (200, 90, 255), (t - 0.5) * 2)
                edge = by in (top, bottom) or bx == cols - 1
                c = tone(c, 0.55) if edge else mix(c, (255, 255, 255), 0.5) if (bx * 3 + by * 5) % 11 == 0 else c
                for y in range(by * b, by * b + b):
                    for x in range(bx * b, bx * b + b):
                        if x < w and y < h:
                            px[x, y] = (*(tone(c, 0.8) if (x % b == b - 1 or y % b == b - 1) else c), 255)
        return im
    if kind == 'cloudwings':
        puffs = [(-0.2, 0.1, 0.46, 0.5), (0.2, 0.0, 0.72, 0.42), (0.52, 0.02, 1.0, 0.4), (-0.1, 0.34, 0.5, 0.74), (0.3, 0.28, 0.86, 0.72), (0.05, 0.6, 0.56, 0.98), (0.4, 0.56, 0.76, 0.9)]
        mask = G.smooth_mask(w, h, [('ellipse', e) for e in puffs])
        dist = G.edge_distance(mask)

        def colour(x, y):
            fx, fy = x / max(1, w - 1), y / max(1, h - 1)
            base = mix((255, 255, 255), (200, 226, 255), min(1, fy * 1.1))
            if fx > 0.6:
                base = mix(base, (255, 214, 232), (fx - 0.6) * 1.6)  # the evening sun on the tip
            # the round shadows where one puff lies on another
            for x0, y0, x1, y1 in puffs:
                cx, cy, rx, ry = (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2
                r = math.hypot((fx - cx) / rx, (fy - cy) / ry)
                if 0.86 < r < 1.0 and fy > cy:
                    return tone(base, 0.86)
            return base if dist.get((x, y), 5) > 1.4 else (255, 255, 255)
        return G.wing_mask_colours(mask, colour, (150, 180, 226))
    raise KeyError(kind)


# ───────────────────────────── more halos ─────────────────────────────
# (light, middle, dark) of the ring and the glow under it – like gen_cosmetics.HALOS
HALOS = {
    'halocandy': ((255, 255, 255), (255, 120, 170), (214, 40, 90), (255, 170, 210)),
    'haloroyal': ((255, 246, 180), (250, 200, 60), (196, 130, 20), (255, 220, 110)),
    'halocyber': ((210, 255, 220), (60, 255, 140), (10, 150, 80), (90, 255, 160)),
    'haloheart': ((255, 220, 235), (255, 110, 160), (214, 40, 100), (255, 140, 190)),
}
HALO_NAMES = {'halocandy': ('Cukierkowa', 'Candy'), 'haloroyal': ('Królewska', 'Royal'), 'halocyber': ('Cyfrowa', 'Digital'), 'haloheart': ('Serduszkowa', 'Hearts')}
HALO_SPIN = {'halocandy': 1.4, 'haloroyal': 0.35, 'halocyber': -2.6, 'haloheart': 0.8}
HALO_SPARKS = {'halocandy': (3, 0.9), 'haloroyal': (4, 0.6), 'halocyber': (6, 3.0), 'haloheart': (5, -0.8)}
HEART5 = ['.a.a.', 'abWba', 'abbba', '.aba.', '..a..']
BIT5 = ['.....', '.bbb.', '.bWb.', '.bbb.', '.....']
GEMS = ((226, 40, 60), (50, 120, 240), (50, 200, 110))


def _royal_parts(ring, reach):
    """The royal halo is a crown: six points on the ring, a gem under each."""
    out = []
    for i in range(6):
        out.append({**ring, 'rot': [0, i * 60, 0], 'boxes': [box((-1.5, -3, reach - 1), (3, 2, 2), 'point'), box((-0.5, -5, reach - 1), (1, 2, 2), 'pointtip'), box((-1, -0.5, reach + 0.6), (2, 1, 1), f'gem{i % 3}')]})
    return out


def _royal_paint(px, areas, k):
    P = W.painter(px, areas, k)
    light, mid, dark = HALOS['haloroyal'][:3]
    P('point', all=lambda x, y, w, h: light if y == 0 else mid, bottom=solid(dark))
    P('pointtip', all=lambda x, y, w, h: (255, 255, 255) if y == 0 else light)
    for i, c in enumerate(GEMS):
        P(f'gem{i}', all=lambda x, y, w, h, c=c: mix(c, (255, 255, 255), 0.6) if x == 0 else c)


# What gen_cosmetics does differently for these (its halo_parts / paint_halo / halo_picture ask here):
#   segment(i) → the (light, middle, dark) of ring segment i;  gaps → segments left out (a ring in dashes);
#   parts(ring, reach) → more parts on the turning ring;  paint(px, areas, k) → their paint;  spark → the rows of a spark;
#   top → room over the ring in the launcher's picture;  spikes → points drawn there
HALO_MORE = {
    'halocandy': {'segment': lambda i: ((255, 255, 255), (250, 250, 252), (214, 220, 236)) if i % 2 else ((255, 150, 190), (236, 50, 110), (170, 20, 70))},
    'haloroyal': {'parts': _royal_parts, 'paint': _royal_paint, 'top': 2, 'spikes': True},
    'halocyber': {'gaps': (2, 5, 8, 11), 'spark': BIT5},
    'haloheart': {'spark': HEART5},
}

TRAILS = {
    'souls': {'name': 'Dusze', 'nameEn': 'Souls', 'particles': [
        {'type': 'soul', 'every': 3}, {'type': 'soul_flame', 'every': 2}, {'type': 'dust', 'every': 1, 'count': 3, 'size': 1.3, 'colors': [0x5CE8E0, 0xB6FFF6, 0x2F8F9A]}]},
    'leaves': {'name': 'Jesienne liście', 'nameEn': 'Autumn leaves', 'particles': [
        {'type': 'leaf', 'every': 1, 'count': 2}, {'type': 'dust', 'every': 1, 'count': 3, 'size': 1.3, 'colors': [0xE8902A, 0xC8501E, 0xF2C84B, 0x7FB23A]}]},
    'fireflies': {'name': 'Świetliki', 'nameEn': 'Fireflies', 'particles': [
        {'type': 'firefly', 'every': 1, 'count': 3}, {'type': 'end_rod', 'every': 4}, {'type': 'dust', 'every': 1, 'count': 3, 'size': 1.2, 'colors': [0xE6FF6E, 0xB6F23A, 0xFFF7B0]}]},
    'shadow': {'name': 'Cień', 'nameEn': 'Shadow', 'particles': [
        {'type': 'ash', 'every': 1, 'count': 4}, {'type': 'dust', 'every': 1, 'count': 4, 'size': 1.7, 'colors': [0x1A1424, 0x3A2A55, 0x6B3FA0]}]},
    'ocean': {'name': 'Morska bryza', 'nameEn': 'Sea breeze', 'particles': [
        {'type': 'falling_water', 'every': 1, 'count': 2}, {'type': 'dust', 'every': 1, 'count': 3, 'size': 1.3, 'colors': [0x3AA0FF, 0x9AE0FF, 0xFFFFFF, 0x1E6FD0]}]},
    'toxic': {'name': 'Toksyczna', 'nameEn': 'Toxic', 'particles': [
        {'type': 'spore', 'every': 1, 'count': 3}, {'type': 'dust', 'every': 1, 'count': 4, 'size': 1.4, 'colors': [0x9CFF2E, 0x4FD01A, 0xE6FF8A]}]},
}


# ───────────────────────────── more pets ─────────────────────────────
def pets():
    pp, leg, lids = W.pp, W.G.leg, W.G.lids
    P = {}
    # the bunny hops: long ears that flick, a round tail, a pink nose
    P['bunny'] = {'name': 'Króliczek', 'nameEn': 'Bunny', 'move': 'walk', 'gait': 'hop', 'size': 1.15, 'parts': [
        pp((0, -2.5, 0), [box((-2.5, -2.5, -3), (5, 5, 6), 'body'), box((-2.5, 1.5, -4), (2, 1, 2), 'foot'), box((0.5, 1.5, -4), (2, 1, 2), 'foot'), box((-3, 0.5, 0), (1, 2, 3), 'thigh'), box((2, 0.5, 0), (1, 2, 3), 'thigh')], 'body'),
        pp((0, -5, -2), [box((-2.5, -4.5, -3), (5, 5, 5), 'head')], 'head', 0),
        pp((0, -2.5, 3), [box((-1, -1, 0), (2, 2, 2), 'tail')], 'tail', 0),
        pp((1.5, -9.5, -2.5), [box((-1, -5, -0.5), (2, 5, 1), 'ear')], 'ear', 1, phase=0),
        pp((-1.5, -9.5, -2.5), [box((-1, -5, -0.5), (2, 5, 1), 'ear')], 'ear', 1, phase=1),
        lids(1, (0, -5, -2), [(-1.5, -3.5), (0.5, -3.5)], -3, size=1),
    ]}
    # the duckling waddles: stubby wings out for balance, a flat beak, a tail that wags
    P['duck'] = {'name': 'Kaczuszka', 'nameEn': 'Duckling', 'move': 'walk', 'gait': 'waddle', 'size': 1.2, 'parts': [
        pp((0, -1, 0), [box((-2.5, -5, -3), (5, 5, 6), 'body')], 'body'),
        pp((0, -6, -1.5), [box((-2, -4, -2), (4, 4, 4), 'head'), box((-1.5, -1.5, -4), (3, 1, 2), 'beak'), box((-0.5, -5, -0.5), (1, 1, 2), 'tuft')], 'head', 0),
        pp((2.5, -5, 0), [box((0, 0, -2), (1, 3, 4), 'wing')], 'beatL', 0),
        pp((-2.5, -5, 0), [box((-1, 0, -2), (1, 3, 4), 'wing', mirror=True)], 'beatR', 0),
        pp((1.5, -1, -0.5), [box((-1, 0, -2.5), (2, 1, 3), 'foot')], 'legFL', 0),
        pp((-1.5, -1, -0.5), [box((-1, 0, -2.5), (2, 1, 3), 'foot')], 'legFR', 0),
        pp((0, -5, 3), [box((-1, -2, 0), (2, 2, 2), 'tail')], 'tail', 0, rot=[25, 0, 0]),
        lids(1, (0, -6, -1.5), [(-2, -3), (1, -3)], -2, size=1),
    ]}
    # the hedgehog: low on short legs, a coat of spikes, a pointed snout that sniffs
    P['hedgehog'] = {'name': 'Jeżyk', 'nameEn': 'Hedgehog', 'move': 'walk', 'size': 1.2, 'parts': [
        pp((0, -2, 0), [box((-3, -4, -3), (6, 4, 7), 'body'), box((-3.5, -5, -2), (7, 4, 6), 'spikes'), box((-2.5, -6, -1), (5, 1, 4), 'spikestop'),
                        *[box((x, -7 + (i % 2), z), (1, 1, 1), 'quill') for i, (x, z) in enumerate(((-2, -1), (1, 0), (-1, 2), (2, 2), (0, -1)))]], 'body'),
        pp((0, -3.5, -3), [box((-2, -2.5, -3), (4, 3, 3), 'head'), box((-1, -1.5, -5), (2, 2, 2), 'snout'), box((-0.5, -1.5, -5.5), (1, 1, 1), 'nose'), box((-2.5, -3.5, -1.5), (1, 1, 1), 'ear'), box((1.5, -3.5, -1.5), (1, 1, 1), 'ear')], 'head', 0),
        leg((2, -2, -2), 'legFL', (1, 2, 1)), leg((-2, -2, -2), 'legFR', (1, 2, 1)), leg((2, -2, 3), 'legBL', (1, 2, 1)), leg((-2, -2, 3), 'legBR', (1, 2, 1)),
        lids(1, (0, -3.5, -3), [(-2, -2), (1, -2)], -3, size=1),
    ]}
    # the parrot flies by the shoulder: red, with blue and yellow wings, a hooked beak and a long tail
    P['parrot'] = {'name': 'Papuga', 'nameEn': 'Parrot', 'move': 'fly', 'hover': 1.5, 'parts': [
        pp((0, 0, 0), [box((-2.5, -3, -2), (5, 7, 4), 'body')], 'body'),
        pp((0, -3, 0), [box((-2.5, -5, -2.5), (5, 5, 5), 'head'), box((-1, -3, -4.5), (2, 2, 2), 'beak'), box((-0.5, -1, -3.5), (1, 1, 1), 'beaktip'), box((-0.5, -7, -1), (1, 2, 3), 'crest')], 'head', 0),
        pp((2.5, -2, 0), [box((0, -5, 0), (8, 12, 0), 'wing0')], 'beatL', 0, fine=2),
        pp((-2.5, -2, 0), [box((-8, -5, 0), (8, 12, 0), 'wing0', mirror=True)], 'beatR', 0, fine=2),
        pp((6.5, -2, 0), [box((0, -5, 0), (7, 12, 0), 'wing1')], 'beatL', 2, fine=2),
        pp((-6.5, -2, 0), [box((-7, -5, 0), (7, 12, 0), 'wing1', mirror=True)], 'beatR', 3, fine=2),
        leg((1.5, 4, -0.5), 'legFL', (1, 2, 1), 'foot'), leg((-1.5, 4, -0.5), 'legFR', (1, 2, 1), 'foot'),
        pp((0, 3, 2), [box((-1.5, 0, 0), (3, 7, 1), 'tail')], 'tail', 0, rot=[-28, 0, 0]),
        lids(1, (0, -3, 0), [(-2.5, -4), (1.5, -4)], -2.5, size=1),
    ]}
    # the little unicorn: white, a golden horn, a mane and a tail in the colours of the rainbow
    P['unicorn'] = {'name': 'Jednorożec', 'nameEn': 'Unicorn', 'move': 'walk', 'size': 1.2, 'parts': [
        pp((0, -5, -3), [box((-2.5, -4, -1), (5, 4, 8), 'body')], 'body'),
        pp((0, -8.5, -3.5), [box((-1.5, -2, -2), (3, 4, 3), 'neck'), box((-2, -6, -5), (4, 4, 5), 'head'), box((-0.5, -9, -4), (1, 3, 1), 'horn'), box((-0.5, -6.5, -1.5), (1, 6, 2), 'mane'),
                             box((-2.5, -7, -2), (1, 1, 1), 'ear'), box((1.5, -7, -2), (1, 1, 1), 'ear')], 'head', 0),
        pp((0, -8.5, 4), [box((-1, -0.5, 0), (2, 6, 1), 'tail')], 'tail', 0, rot=[24, 0, 0]),
        leg((1.5, -5, -3), 'legFL', (2, 5, 2)), leg((-1.5, -5, -3), 'legFR', (2, 5, 2)), leg((1.5, -5, 3), 'legBL', (2, 5, 2)), leg((-1.5, -5, 3), 'legBR', (2, 5, 2)),
        lids(1, (0, -8.5, -3.5), [(-2, -5), (1, -5)], -5, size=1),
    ]}
    # a little flying saucer: a glass dome with a green visitor inside, lights that blink round the rim, a beam under it
    P['ufo'] = {'name': 'Mały UFO', 'nameEn': 'Little UFO', 'move': 'fly', 'gait': 'hover', 'hover': 1.3, 'parts': [
        pp((0, 0, 0), [box((-5, -1, -5), (10, 2, 10), 'saucer'), box((-3.5, 1, -3.5), (7, 1, 7), 'under'), box((-3.5, -2, -3.5), (7, 1, 7), 'deck'), box((-1.5, -5, -1.5), (3, 3, 3), 'alien')], 'body'),
        pp((0, -1.8, 0), [box((-3, -4.2, -3), (6, 4, 6), 'dome')], 'head', 0, clear=True),
        pp((0, 0, 0), [box((-5.06, -0.5, -5.06), (10.12, 1, 10.12), 'lights')], 'pulse', 0, glow=True),
        pp((0, 2, 0), [box((-2.5, 0, 0), (5, 6, 0), 'beam'), box((0, 0, -2.5), (0, 6, 5), 'beamside')], 'flicker', 0, glow=True, clear=True),
        lids(0, (0, 0, 0), [(-1.5, -4), (0.5, -4)], -1.5, size=1),
    ]}
    # the little snowman hops along: a carrot nose, a top hat, a red scarf, twig arms that wave
    P['snowman'] = {'name': 'Bałwanek', 'nameEn': 'Snowman', 'move': 'walk', 'gait': 'hop', 'size': 1.15, 'parts': [
        pp((0, 0, 0), [box((-3, -5, -3), (6, 5, 6), 'base'), box((-2.5, -9, -2.5), (5, 4, 5), 'middle'), box((-2.5, -9.4, -2.5), (5, 1, 5), 'scarf', inflate=0.3), box((1.5, -8.6, -3.2), (1, 3, 1), 'scarfend')], 'body'),
        pp((0, -9, 0), [box((-2, -4, -2), (4, 4, 4), 'head'), box((-0.5, -2.5, -4), (1, 1, 2), 'carrot'), box((-2.5, -5, -2.5), (5, 1, 5), 'brim'), box((-1.5, -8, -1.5), (3, 3, 3), 'tophat')], 'head', 0),
        pp((2.5, -7.5, 0), [box((0, -0.5, -0.5), (4, 1, 1), 'twig'), box((3, -1.5, -0.5), (1, 1, 1), 'twig')], 'beatL', 0),
        pp((-2.5, -7.5, 0), [box((-4, -0.5, -0.5), (4, 1, 1), 'twig', mirror=True), box((-4, -1.5, -0.5), (1, 1, 1), 'twig', mirror=True)], 'beatR', 0),
        lids(1, (0, -9, 0), [(-1.5, -3.5), (0.5, -3.5)], -2, size=1),
    ]}
    # the frog hops: wide and flat, two eyes on top of its head, long back legs folded at its sides
    P['frog'] = {'name': 'Żabka', 'nameEn': 'Frog', 'move': 'walk', 'gait': 'hop', 'size': 1.2, 'parts': [
        pp((0, 0, 0), [box((-3.5, -4, -3.5), (7, 4, 7), 'body'), box((-4.5, -2, 0), (1, 2, 4), 'thigh'), box((3.5, -2, 0), (1, 2, 4), 'thigh'), box((-4.5, -1, -2), (2, 1, 3), 'toes'), box((2.5, -1, -2), (2, 1, 3), 'toes'),
                       box((-3, -1, -4.5), (2, 1, 1), 'hand'), box((1, -1, -4.5), (2, 1, 1), 'hand')], 'body'),
        pp((0, -4, -1.5), [box((-3.5, -2, -2), (2, 2, 2), 'eye'), box((1.5, -2, -2), (2, 2, 2), 'eye')], 'head', 0),
        lids(1, (0, -4, -1.5), [(-3.5, -2), (1.5, -2)], -2),
    ]}
    # the capybara: calm and round, a square muzzle, little ears – and a tangerine it carries on its head
    P['capybara'] = {'name': 'Kapibara', 'nameEn': 'Capybara', 'move': 'walk', 'size': 1.25, 'parts': [
        pp((0, -3, -3), [box((-3, -5, -1), (6, 5, 9), 'body')], 'body'),
        pp((0, -7, -3.5), [box((-2.5, -4, -5), (5, 4, 6), 'head'), box((-2, -2.5, -6), (4, 3, 1), 'muzzle'), box((-1, -6, -3), (2, 2, 2), 'fruit'), box((0, -7, -2.5), (1, 1, 1), 'leaf')], 'head', 0),
        leg((2, -3, -3), 'legFL', (2, 3, 2)), leg((-2, -3, -3), 'legFR', (2, 3, 2)), leg((2, -3, 4), 'legBL', (2, 3, 2)), leg((-2, -3, 4), 'legBR', (2, 3, 2)),
        pp((2.5, -11, -2.5), [box((-0.5, -1, -0.5), (1, 1, 1), 'ear')], 'ear', 1, phase=0),
        pp((-2.5, -11, -2.5), [box((-0.5, -1, -0.5), (1, 1, 1), 'ear')], 'ear', 1, phase=1),
        lids(1, (0, -7, -3.5), [(-2.5, -3), (1.5, -3)], -5, size=1),
    ]}
    # the jellyfish drifts by the shoulder: a see-through bell with a light inside, tentacles that trail and wave
    P['jellyfish'] = {'name': 'Meduza', 'nameEn': 'Jellyfish', 'move': 'fly', 'gait': 'hover', 'hover': 1.6, 'glow': True, 'parts': [
        pp((0, 0, 0), [box((-3, -4, -3), (6, 4, 6), 'bell'), box((-3.5, -1, -3.5), (7, 1, 7), 'rim')], 'body', clear=True),
        pp((0, -2, 0), [box((-1.5, -1.5, -1.5), (3, 2, 3), 'core')], 'pulse', 0, glow=True),
        *[pp((x, y, z), [box((-0.5, 0, 0), (1, 6 + (i % 2), 0), 'arm'), box((0, 0, -0.5), (0, 6 + (i % 2), 1), 'armside')], 'wisp', 0, phase=i, clear=True)
          for i, (x, y, z) in enumerate(((-2, 0, -2), (2, 0, -2), (-2, 0, 2), (2, 0, 2), (0, -1.6, 0)))],  # (the middle one hangs from the light inside)
        lids(0, (0, 0, 0), [(-2, -3), (1, -3)], -3, size=1),
    ]}
    return {pid: {'slot': 'pet', 'density': 1, **pet} for pid, pet in P.items()}


def paint_pet(pid, px, areas, k):
    P = W.painter(px, areas, k)
    face_with, speck = W.face_with, W.speck
    if pid == 'bunny':
        white, shade, pink, eye = (250, 248, 244), (222, 218, 214), (250, 160, 180), (60, 30, 40)
        fur = lambda x, y, w, h: shade if hsh(x, y, 4) > 0.86 else white  # noqa: E731
        P('body', all=fur, bottom=solid(shade))
        P('head', front=face_with(fur, [(1, 1), (3, 1)], eye=eye, size=1, more={(2, 2): pink, (2, 3): shade, (0, 3): (255, 214, 224), (4, 3): (255, 214, 224)}), all=fur)
        P('ear', front=lambda x, y, w, h: pink if x == 0 and 1 <= y < h - 1 else white, all=solid(white), back=solid(shade))
        for key in ('foot', 'thigh', 'tail'):
            P(key, all=solid(white), bottom=solid(pink) if key == 'foot' else solid(shade))
        P('lid', all=solid(shade))
    elif pid == 'duck':
        yellow, light, dark, orange, orange_d = (255, 220, 70), (255, 240, 150), (230, 180, 30), (255, 150, 40), (214, 104, 20)
        P('body', all=lambda x, y, w, h: light if y == 0 else dark if y == h - 1 else yellow, front=solid(light), top=solid(yellow), bottom=solid(dark))
        P('head', front=face_with(lambda x, y, w, h: light if y == 0 else yellow, [(0, 1), (3, 1)], eye=(30, 24, 20), size=1), top=solid(light), all=lambda x, y, w, h: light if y == 0 else yellow)
        P('beak', all=solid(orange), bottom=solid(orange_d), top=lambda x, y, w, h: orange_d if y == 0 and x in (0, 2) else orange)
        P('tuft', all=solid(light))
        P('wing', all=lambda x, y, w, h: dark if y == h - 1 or x == w - 1 else yellow)
        P('foot', all=solid(orange), bottom=solid(orange_d))
        P('tail', all=solid(yellow), top=solid(light))
        P('lid', all=solid(dark))
    elif pid == 'hedgehog':
        skin, skin_l, quill, quill_l, quill_d = (226, 190, 150), (244, 218, 184), (110, 80, 60), (190, 160, 120), (64, 44, 34)

        def coat(x, y, w, h):
            return quill_l if (x * 3 + y * 2) % 5 == 0 else quill_d if (x + y * 3) % 4 == 0 else quill
        P('body', all=lambda x, y, w, h: skin_l if y == h - 1 else skin, bottom=solid(skin_l))
        P('spikes', all=coat, bottom=solid(None))
        P('spikestop', all=coat)
        P('quill', all=lambda x, y, w, h: quill_l)
        P('head', front=face_with(skin, [(0, 0), (3, 0)], eye=(30, 22, 22), size=1), all=lambda x, y, w, h: quill if y == 0 else skin, top=coat)
        P('snout', all=solid(skin_l), top=solid(skin))
        P('nose', all=solid((40, 28, 30)))
        P('ear', all=solid(skin), front=solid((240, 170, 160)))
        P('leg', all=solid(skin))
        P('lid', all=solid(skin_l))
    elif pid == 'parrot':
        red, red_l, red_d, blue, yellow, beak, cheek = (226, 44, 44), (255, 100, 80), (160, 20, 30), (40, 110, 230), (255, 214, 50), (60, 54, 60), (250, 244, 236)
        P('body', front=lambda x, y, w, h: red_l if 1 <= x <= w - 2 and y % 2 == 0 else red, top=solid(red_l), bottom=solid(red_d), all=lambda x, y, w, h: yellow if y >= h - 2 and x % 2 else red_d if (x + 2 * y) % 5 == 0 else red)
        P('head', front=face_with(lambda x, y, w, h: red_l if y == 0 else red, [(0, 1), (4, 1)], eye=(20, 20, 26), size=1, more={(0, 2): cheek, (4, 2): cheek, (1, 1): cheek, (3, 1): cheek, (1, 2): cheek, (3, 2): cheek}),
          side=lambda x, y, w, h: cheek if 0 <= x <= 1 and 1 <= y <= 2 else red, top=solid(red_l), all=solid(red))
        P('beak', all=solid(beak), top=solid((96, 90, 96)))
        P('beaktip', all=solid((30, 26, 30)))
        P('crest', all=lambda x, y, w, h: yellow if y == 0 else red_l)
        P('foot', all=solid((120, 120, 130)))
        P('tail', all=lambda x, y, w, h: blue if x == 1 else red if y < 3 else yellow if y >= h - 1 else red_d)
        P('lid', all=solid(cheek))
        W._split_wing(px, areas, k, W.feather_wing, (yellow, red, blue, (30, 60, 170), (90, 14, 24)))
    elif pid == 'unicorn':
        white, shade, gold, eye = (252, 250, 255), (224, 220, 240), GOLD, (60, 40, 110)
        bow = ((255, 90, 110), (255, 170, 60), (255, 230, 90), (110, 220, 130), (90, 170, 255), (190, 120, 255))
        coat = lambda x, y, w, h: shade if hsh(x, y, 6) > 0.9 else white  # noqa: E731
        P('body', all=coat, bottom=solid(shade))
        P('neck', all=coat)
        P('head', front=face_with(coat, [(0, 1), (3, 1)], eye=eye, size=1, more={(1, 3): (255, 180, 200), (2, 3): (255, 180, 200)}), side=lambda x, y, w, h: eye if (x, y) == (1, 1) else (255, 180, 200) if y == h - 1 and x == 0 else coat(x, y, w, h), all=coat)
        P('horn', all=lambda x, y, w, h: raw(GOLD_L) if y % 2 == 0 else raw(gold))
        P('mane', all=lambda x, y, w, h: bow[y % len(bow)])
        P('tail', all=lambda x, y, w, h: bow[(y + x) % len(bow)])
        P('ear', all=solid(white), front=solid((255, 180, 200)))
        P('leg', all=lambda x, y, w, h: gold if y == h - 1 else white)
        P('lid', all=solid(shade))
    elif pid == 'ufo':
        steel, light, dark, green = (150, 158, 180), (210, 216, 232), (84, 90, 112), (110, 230, 110)
        P('saucer', top=lambda x, y, w, h: light if max(abs(x - 4.5), abs(y - 4.5)) > 3.6 else dark if max(abs(x - 4.5), abs(y - 4.5)) > 3 else steel, bottom=solid(dark), all=lambda x, y, w, h: light if y == 0 else steel)
        P('under', all=solid(dark), bottom=lambda x, y, w, h: (255, 240, 150) if 2 <= x <= 4 and 2 <= y <= 4 else dark)
        P('deck', all=solid(dark), top=solid((60, 64, 84)))
        P('alien', front=face_with(green, [(0, 1), (2, 1)], eye=(10, 20, 10), size=1), top=solid((160, 250, 150)), all=solid(green))
        P('dome', all=lambda x, y, w, h: (220, 250, 255, 200) if x in (0, w - 1) or y == 0 else (255, 255, 255, 150) if x - y == 1 else (170, 230, 255, 60), bottom=solid(None))
        lamps = ((255, 80, 80), (255, 220, 80), (90, 255, 140), (90, 190, 255))
        P('lights', all=lambda x, y, w, h: (*lamps[(x // 2) % 4], 255) if x % 2 == 0 else None, top=solid(None), bottom=solid(None))
        for key in ('beam', 'beamside'):
            P(key, all=lambda x, y, w, h: (190, 255, 200, 150 - y * 20) if abs(x - (w - 1) / 2) <= 0.6 + y * 0.4 else None)
        P('lid', all=solid((70, 170, 80)))
    elif pid == 'snowman':
        snow, shade, coal, carrot, red, red_d = (250, 252, 255), (214, 226, 242), (30, 30, 38), (255, 140, 40), (226, 50, 50), (160, 24, 30)
        ball = lambda x, y, w, h: shade if y == h - 1 or hsh(x, y, 8) > 0.9 else snow  # noqa: E731
        P('base', all=ball, front=lambda x, y, w, h: coal if x in (2, 3) and y == 1 else ball(x, y, w, h))
        P('middle', all=ball, front=lambda x, y, w, h: coal if x == 2 and y in (1, 3) else ball(x, y, w, h))
        P('scarf', all=lambda x, y, w, h: red_d if x % 3 == 0 else red, top=solid(None), bottom=solid(None))
        P('scarfend', all=lambda x, y, w, h: (255, 255, 255) if y == h - 1 else red_d if y % 2 else red)
        P('head', front=face_with(ball, [(0, 1), (2, 1)], eye=coal, size=1, more={(0, 3): coal, (1, 3): coal, (2, 3): coal, (3, 2): coal}), all=ball)
        P('carrot', all=solid(carrot), front=solid((230, 110, 20)))
        P('brim', all=solid(coal), top=solid((50, 50, 62)))
        P('tophat', all=lambda x, y, w, h: red if y == h - 1 else coal, top=solid((50, 50, 62)))
        P('twig', all=solid((104, 70, 44)))
        P('lid', all=solid(shade))
    elif pid == 'frog':
        green, light, dark, belly = (90, 190, 80), (150, 230, 120), (44, 130, 60), (236, 240, 170)
        P('body', front=lambda x, y, w, h: dark if (y == 2 and 1 <= x <= 5) or (y == 1 and x in (0, 6)) else belly if y == 3 and 1 <= x <= 5 else green,
          top=lambda x, y, w, h: dark if (x * 3 + y * 5) % 11 == 0 else light if (x + y) % 6 == 0 else green, bottom=solid(belly), all=lambda x, y, w, h: belly if y == h - 1 else green)
        for key in ('thigh', 'toes', 'hand'):
            P(key, all=solid(green if key == 'thigh' else dark), top=solid(light if key == 'thigh' else green))
        P('eye', front=lambda x, y, w, h: (20, 24, 20) if (x, y) == (1, 1) or (x, y) == (0, 1) else (255, 250, 200), top=solid(green), all=solid(green))
        P('lid', all=solid(dark))
    elif pid == 'capybara':
        brown, light, dark, nose = (156, 110, 70), (190, 144, 98), (110, 74, 46), (70, 46, 34)
        fur = lambda x, y, w, h: dark if hsh(x, y, 12) > 0.88 else light if hsh(x, y, 14) > 0.9 else brown  # noqa: E731
        P('body', all=fur, bottom=solid(dark))
        P('head', front=face_with(fur, [(0, 1), (4, 1)], eye=(26, 18, 16), size=1), all=fur)
        P('muzzle', front=lambda x, y, w, h: nose if (y == 0 and x in (1, 2)) or (y == 2 and x in (1, 2)) else light, all=solid(light))
        P('fruit', all=lambda x, y, w, h: (255, 190, 70) if (x, y) == (0, 0) else (255, 150, 30), top=solid((255, 170, 50)))
        P('leaf', all=solid((70, 170, 70)))
        P('ear', all=solid(dark))
        P('leg', all=lambda x, y, w, h: nose if y == h - 1 else dark)
        P('lid', all=solid(dark))
    elif pid == 'jellyfish':
        pink, light, violet = (255, 150, 220), (255, 220, 245), (170, 120, 255)
        P('bell', front=lambda x, y, w, h: (40, 20, 60, 255) if (x, y) in ((1, 1), (4, 1)) else (*light, 210) if y == 0 or x in (0, w - 1) else (*pink, 120),
          top=lambda x, y, w, h: (*light, 220) if (x in (0, w - 1) or y in (0, h - 1)) else (*pink, 150), bottom=solid(None), all=lambda x, y, w, h: (*light, 210) if y == 0 or x in (0, w - 1) else (*pink, 120))
        P('rim', all=lambda x, y, w, h: (*(light if x % 2 else violet), 220), top=solid(None), bottom=solid(None))
        P('core', all=solid((255, 240, 255, 255)), bottom=solid((*violet, 255)))
        for key in ('arm', 'armside'):
            P(key, all=lambda x, y, w, h: (*(pink if y % 2 else violet), 230 - y * 22))
        P('lid', all=solid((*light, 255)))
    else:
        raise KeyError(pid)


# ───────────────────────────── the hands (a slot of its own) ─────────────────────────────
HAND_GROW = 0.52  # over a sleeve (0.42), under armour (1.0)
ARMS = (('rightArm', 'wide', -3, 4, 'R'), ('leftArm', 'wide', -1, 4, 'L'), ('rightArm', 'slim', -2, 3, 'Rs'), ('leftArm', 'slim', -1, 3, 'Ls'))


def cuffs(top, high, tex='glove', grow=HAND_GROW, only=None, **more):
    """A band round each forearm from `top` pixels down the arm (the shoulder is 0, the end of the hand 12), `high` pixels
    long – for wide and for slim arms; only: 'R' or 'L' = on that arm alone. What on_arms adds is given in the arm
    bone's own coordinates: two less (the end of the hand is 10)."""
    return [{'bone': bone, 'pivot': [0, 0, 0], 'arms': arms, 'boxes': [box((x, top - 2, -2), (w, high, 4), tex + side, inflate=grow)], **more}
            for bone, arms, x, w, side in ARMS if only is None or side[0] == only]


def on_arms(make, only=None, **more):
    """Things that stick out of a glove (hidden under a chestplate): make(x, w, side) → boxes, for each kind of arm."""
    return [{'bone': bone, 'pivot': [0, 0, 0], 'arms': arms, 'hide': 'chest', 'boxes': make(x, w, side[0]), **more} for bone, arms, x, w, side in ARMS if only is None or side[0] == only]


def hands_items():
    H = {}
    out = lambda x, w, side: x - 0.9 if side == 'R' else x + w - 0.1  # noqa: E731 – the outer side of an arm
    mid = lambda x, w, n=1: x + (w - n) / 2  # noqa: E731 – the middle of an arm's front
    # winter mittens: red wool, a white cuff, a snowflake on the back of the hand
    H['mittens'] = ('Zimowe rękawiczki', 'Winter mittens', cuffs(8, 4) + on_arms(lambda x, w, side: [box((x, 5.1, -2), (w, 1, 4), 'fluff', inflate=0.85)]))
    # boxing gloves: big, red and round, laced at the wrist
    H['boxinggloves'] = ('Rękawice bokserskie', 'Boxing gloves', cuffs(6, 2, 'wrist') + on_arms(lambda x, w, side: [box((x, 6.5, -2), (w, 3.4, 4), 'fist' + ('s' if w == 3 else ''), inflate=0.95)]))
    # golden bracelets with a gem, one on each wrist
    H['goldbracelets'] = ('Złote bransolety', 'Gold bracelets', cuffs(8.2, 2, 'band', grow=0.62) + on_arms(lambda x, w, side: [box((out(x, w, side), 6.7, -0.5), (1, 1, 1), 'gem'), box((mid(x, w), 6.7, -3.0), (1, 1, 1), 'gem')])
                          + [{'bone': 'rightArm', 'pivot': [-3.3, 6.8, -1.6], 'scale': 0.4, 'anim': 'glint', 'phase': 1.3, 'rate': 2.2, 'hide': 'chest', 'boxes': [box((-2.5, -2.5, 0), (5, 5, 0), 'star'), box((0, -2.5, -2.5), (0, 5, 5), 'starside')]}])
    # gauntlets from the future: dark plates with lines of light
    H['cybergauntlets'] = ('Cyber rękawice', 'Cyber gauntlets', cuffs(5, 7) + cuffs(5, 7, 'gline', grow=HAND_GROW + 0.06, glow=True))
    # a knight's gauntlets: steel plates and a wide flared cuff
    H['knightgauntlets'] = ('Rękawice rycerza', 'Knight gauntlets', cuffs(6, 6) + on_arms(lambda x, w, side: [box((x, 3.4, -2), (w, 2, 4), 'flare' + ('s' if w == 3 else ''), inflate=1.0)]))
    # black leather bands with steel studs
    H['studbands'] = ('Opaski z ćwiekami', 'Studded wristbands', cuffs(7.6, 3, 'band', grow=0.6) + on_arms(
        lambda x, w, side: [box((out(x, w, side), 6.1, z), (1, 1, 1), 'stud', inflate=-0.15) for z in (-1.7, 0.7)] + [box((x + dx, 6.1, z), (1, 1, 1), 'stud', inflate=-0.15) for dx in ((0.3, w - 1.3) if w == 4 else (1,)) for z in (-3.0, 2.0)]))
    # a biker's fingerless gloves: the fingers stay bare
    H['fingerless'] = ('Rękawiczki bez palców', 'Fingerless gloves', cuffs(7, 4) + cuffs(6.6, 1, 'strap', grow=0.66))
    # a smartwatch on the left wrist (its screen is lit), a braided bracelet on the right one
    H['watch'] = ('Zegarek i bransoletka', 'Watch and bracelet', cuffs(8, 2, 'strap', grow=0.6, only='L') + cuffs(8.4, 1, 'braid', grow=0.62, only='R')
                  + on_arms(lambda x, w, side: [box((mid(x, w, 3), 5.5, -3.0), (3, 3, 1), 'case', inflate=-0.1)], only='L')
                  + on_arms(lambda x, w, side: [box((mid(x, w, 2), 6, -2.94), (2, 2, 0), 'screen')], only='L', glow=True, anim='pulse'))
    return {iid: {'slot': 'hands', 'name': name, 'nameEn': en, 'density': 2, 'parts': parts} for iid, (name, en, parts) in H.items()}


def each_arm(P, tex, **fns):
    for side in ('R', 'L', 'Rs', 'Ls'):
        P(tex + side, **fns)


def paint_hands(iid, px, areas, k):
    P = W.painter(px, areas, k)
    W.star_pane(px, areas, k, 'star', (255, 255, 255), (255, 240, 190))
    W.star_pane(px, areas, k, 'starside', (255, 255, 255), (255, 240, 190))
    if iid == 'mittens':
        red, red_d, white = (214, 44, 50), (160, 24, 36), (250, 250, 252)

        def knit(x, y, w, h):
            return red_d if (x + y) % 2 == 0 and y % 2 == 0 else red

        def back(x, y, w, h):
            cross = (x in (w // 2 - 1, w // 2) and 1 <= y <= 6) or (y in (3, 4) and 1 <= x <= w - 2)
            return white if cross and (x + y) % 2 == 0 else knit(x, y, w, h)
        each_arm(P, 'glove', all=knit, left=back, right=back, bottom=solid(red_d), top=solid(white))
        P('fluff', all=lambda x, y, w, h: (226, 230, 240) if hsh(x, y, 3) > 0.7 else white, top=solid(None), bottom=solid(None))
    elif iid == 'boxinggloves':
        red, red_l, red_d, white = (214, 30, 40), (250, 90, 90), (140, 10, 24), (246, 246, 250)
        each_arm(P, 'wrist', all=lambda x, y, w, h: (30, 30, 36) if x % 2 == 0 and y % 2 == 1 else white, top=solid(white), bottom=solid(None))
        for key in ('fist', 'fists'):
            P(key, all=lambda x, y, w, h: red_l if (x, y) in ((1, 1), (2, 1), (1, 2)) else red_d if y >= h - 1 or x == w - 1 else red, top=solid(red), bottom=solid(red_d))
    elif iid == 'goldbracelets':
        each_arm(P, 'band', all=lambda x, y, w, h: raw(GOLD_L) if y == 0 else raw(GOLD_D) if y == h - 1 else raw(GOLD) if (x // 2) % 2 else raw(GOLD_L), top=solid(raw(GOLD)), bottom=solid(raw(GOLD_D)))
        P('gem', all=lambda x, y, w, h: raw((255, 150, 170)) if (x, y) == (0, 0) else raw((226, 30, 60)))
    elif iid == 'cybergauntlets':
        dark, plate, light = (22, 24, 34), (44, 50, 68), (80, 90, 116)
        each_arm(P, 'glove', all=lambda x, y, w, h: light if y in (0, 5) else dark if y in (4, 9) or x in (0, w - 1) else plate, top=solid(light), bottom=solid(dark))

        def lines(x, y, w, h):
            if y in (2, 7) and 1 <= x <= w - 2:
                return raw(CYAN)
            if x == w // 2 and 8 <= y <= 12:
                return raw(MAGENTA)
            return raw(CYAN) if (x, y) in ((1, 10), (w - 2, 10)) else None
        each_arm(P, 'gline', all=lines, top=solid(None), bottom=solid(None))
    elif iid == 'knightgauntlets':
        def plates(x, y, w, h):
            return STEEL_LINE if y % 4 == 3 else STEEL_L if y % 4 == 0 else STEEL
        each_arm(P, 'glove', all=plates, top=solid(STEEL_D), bottom=solid(STEEL_D))
        for key in ('flare', 'flares'):
            P(key, all=lambda x, y, w, h: GOLD if y == 0 else STEEL_LINE if y == h - 1 else STEEL_L, top=solid(None), bottom=solid(None))
    elif iid == 'studbands':
        each_arm(P, 'band', all=lambda x, y, w, h: (60, 56, 64) if y in (0, h - 1) else (28, 26, 32), top=solid((28, 26, 32)), bottom=solid((28, 26, 32)))
        P('stud', all=lambda x, y, w, h: (255, 255, 255) if (x, y) == (0, 0) else STEEL_L)
    elif iid == 'fingerless':
        black, grey, red = (30, 28, 34), (62, 60, 70), (200, 40, 40)

        def leather(x, y, w, h):
            if y >= h - 2:
                return None  # the fingers
            if y == h - 3:
                return grey  # the rolled edge
            return (44, 42, 50) if (x + y) % 4 == 0 else black

        def knuckles(x, y, w, h):
            if y >= h - 2:
                return None
            return grey if y == h - 3 or (3 <= y <= 4 and x % 2 == 1) else leather(x, y, w, h)
        each_arm(P, 'glove', all=leather, left=knuckles, right=knuckles, front=knuckles, top=solid(None), bottom=solid(None))
        # the strap at the wrist: red, with a steel buckle on the front
        each_arm(P, 'strap', all=lambda x, y, w, h: tone(red, 0.75) if y == h - 1 else red, front=lambda x, y, w, h: STEEL_L if abs(x - (w - 1) / 2) < 1.5 else red, top=solid(None), bottom=solid(None))
    elif iid == 'watch':
        P('strapL', all=lambda x, y, w, h: (40, 40, 48) if y in (0, h - 1) else (24, 24, 30), top=solid(None), bottom=solid(None))
        P('strapLs', all=lambda x, y, w, h: (40, 40, 48) if y in (0, h - 1) else (24, 24, 30), top=solid(None), bottom=solid(None))
        beads = ((255, 90, 110), (255, 220, 90), (90, 220, 140), (90, 170, 255), (200, 120, 255))
        for key in ('braidR', 'braidRs'):
            P(key, all=lambda x, y, w, h: beads[(x // 2) % len(beads)] if y == 0 else tone(beads[(x // 2) % len(beads)], 0.7), top=solid(None), bottom=solid(None))
        P('case', all=solid((70, 72, 84)), top=solid((110, 112, 126)), front=lambda x, y, w, h: (150, 152, 166) if x in (0, w - 1) or y in (0, h - 1) else (14, 16, 22))
        face = ['....', '.cc.', '...c', 'mmm.']
        P('screen', all=lambda x, y, w, h: raw(CYAN) if face[y][x] == 'c' else raw(MAGENTA) if face[y][x] == 'm' else None)
    else:
        raise KeyError(iid)


# ───────────────────────────── the neck (a slot of its own) ─────────────────────────────
def neck_shell(high, grow=0.62, tex='collar', **more):
    """A shell over the top of the chest (the neck's hole is the head's): what is painted on it lies over a shirt."""
    return {'bone': 'body', 'pivot': [0, 0, 0], 'boxes': [box((-4, 0, -2), (8, high, 4), tex, inflate=grow)], **more}


def neck_items():
    N = {}
    body = lambda *boxes, **more: {'bone': 'body', 'pivot': [0, 0, 0], 'boxes': list(boxes), **more}  # noqa: E731
    # a striped scarf wound round the neck, one end hanging down the chest and swinging
    N['scarf'] = ('Szalik', 'Scarf', [
        body(box((-4, 0, -2), (8, 2, 4), 'wrap', inflate=0.85)),
        W.piece('body', (-1.5, 2, -2.9), [box((-3, 2, -3), (3, 6, 1), 'end')], 'dangle', rate=0.2, hide='chest'),
    ])
    # a thick golden chain with a hammer on it
    N['goldchain'] = ('Złoty łańcuch', 'Gold chain', [neck_shell(8, tex='chain'), body(box((-1.5, 5, -3.1), (3, 3, 1), 'pendant'), hide='chest'), W.G.glint((0.4, 5.6, -3.5), 0.6, 2.3)])
    # a white collar and a red tie with stripes
    N['tie'] = ('Krawat', 'Tie', [neck_shell(10, tex='tie'), body(box((-1, 0.4, -3), (2, 2, 1), 'knot'), hide='chest')])
    # a bow tie
    N['bowtie'] = ('Muszka', 'Bow tie', [neck_shell(2, tex='band'), body(box((-3.5, 0.3, -3.2), (3, 3, 1), 'bow'), box((0.5, 0.3, -3.2), (3, 3, 1), 'bow', mirror=True), box((-0.75, 1.05, -3.5), (1.5, 1.5, 1), 'bowknot'), hide='chest')])
    # a cowboy's neckerchief: a red triangle with white dots, tied at the back
    N['kerchief'] = ('Chusta kowboja', 'Neckerchief', [neck_shell(6, tex='kerchief', grow=0.66), body(box((-1, 0.5, 2.5), (2, 2, 1), 'tieknot'), hide='chest')])
    # a gold medal on a ribbon
    N['medal'] = ('Medal', 'Medal', [neck_shell(7, tex='ribbon'), W.piece('body', (0, 6, -2.8), [box((-1.5, 6, -3.3), (3, 3, 1), 'disc')], 'dangle', rate=0.12, hide='chest'), W.G.glint((0.5, 7, -3.7), 0.2, 2.6)])
    # headphones resting round the neck, their lights beating
    N['neckphones'] = ('Słuchawki na szyi', 'Headphones round the neck', [
        body(box((-4.7, 0.5, -3.5), (3, 4, 1.5), 'cup'), box((1.7, 0.5, -3.5), (3, 4, 1.5), 'cup', mirror=True), box((-5.1, -0.5, -2.6), (1, 1.5, 5.2), 'arm'), box((4.1, -0.5, -2.6), (1, 1.5, 5.2), 'arm'),
             box((-5.1, -0.5, 2.3), (10.2, 1.5, 1), 'bandback'), hide='chest'),
        body(box((-3.7, 2, -3.54), (1, 1, 0), 'led'), box((2.7, 2, -3.54), (1, 1, 0), 'led'), hide='chest', glow=True, anim='pulse'),
    ])
    # a garland of flowers from the islands
    N['lei'] = ('Wieniec hawajski', 'Flower lei', [neck_shell(7, tex='lei', grow=0.72)])
    return {iid: {'slot': 'neck', 'name': name, 'nameEn': en, 'density': 2, 'parts': parts} for iid, (name, en, parts) in N.items()}


def u_shape(x, y, w, deep, thick=1.0):
    """Is (x, y) of a 16-wide chest on a necklace hanging `deep` pixels down? → how far along it (0 at a shoulder … 1), or None."""
    cx = (w - 1) / 2
    t = (x - cx) / cx  # -1 … 1 across the chest
    line = deep * (1 - t * t)  # a parabola from the shoulders down to the middle
    return (t + 1) / 2 if abs(y - line) <= thick else None


def paint_neck(iid, px, areas, k):
    P = W.painter(px, areas, k)
    W.star_pane(px, areas, k, 'star', (255, 255, 255), (255, 240, 190))
    W.star_pane(px, areas, k, 'starside', (255, 255, 255), (255, 240, 190))
    if iid == 'scarf':
        red, white, red_d = (210, 40, 46), (248, 246, 240), (150, 22, 32)
        stripes = lambda x, y, w, h: (white if (x // 3) % 2 else red) if y != h - 1 else tone(white if (x // 3) % 2 else red, 0.8)  # noqa: E731
        P('wrap', all=stripes, top=lambda x, y, w, h: white if (x // 3) % 2 else red, bottom=solid(red_d))
        P('end', all=lambda x, y, w, h: (white if x % 2 else red) if y >= h - 2 else (white if (y // 3) % 2 else red), back=solid(red_d), bottom=solid(None))
    elif iid == 'goldchain':
        def links(x, y, w, h):
            t = u_shape(x, y, w, 11, 1.1)
            if t is None:
                return None
            return raw(GOLD_L) if int(t * 22) % 2 == 0 else raw(GOLD_D)
        P('chain', front=links, back=lambda x, y, w, h: (raw(GOLD_L) if x % 2 else raw(GOLD_D)) if y <= 1 else None, side=lambda x, y, w, h: (raw(GOLD_L) if x % 2 else raw(GOLD_D)) if y <= 1 else None,
          top=solid(None), bottom=solid(None))
        mark = {(x, y) for y, r in enumerate(W.TINY_HAMMER) for x, ch in enumerate(r) if ch == '#'}
        P('pendant', front=lambda x, y, w, h: raw(GOLD_D) if (x - 1, y) in mark else raw(GOLD_L) if y == 0 or x == 0 else raw(GOLD), all=solid(raw(GOLD_D)))
    elif iid == 'tie':
        white, shade, red, red_d, stripe = (250, 250, 252), (214, 220, 232), (196, 30, 44), (130, 14, 30), (255, 214, 90)

        def front(x, y, w, h):
            mid = abs(x - 7.5)
            if y <= 3 and 1.5 < mid <= 5.5 - y * 0.2 and y <= 4 - (mid - 1.5):
                return shade if y == 3 - int(mid - 1.5) // 2 else white  # the collar's points
            wide = 1.5 + min(1.5, max(0, y - 3) * 0.14)
            if y >= 3 and y <= h - 3 and mid <= wide:
                return stripe if (x + y) % 6 == 0 else red_d if mid > wide - 1 else red
            if h - 3 < y <= h - 1 and mid <= wide - (y - (h - 3)) * 1.0:
                return red_d
            return None
        P('tie', front=front, back=lambda x, y, w, h: (white if y == 0 else shade) if y <= 1 else None, side=lambda x, y, w, h: (white if y == 0 else shade) if y <= 1 else None, top=solid(None), bottom=solid(None))
        P('knot', all=solid(red), front=lambda x, y, w, h: red_d if y == h - 1 or x in (0, w - 1) else red)
    elif iid == 'bowtie':
        silk, silk_l, silk_d = (110, 50, 190), (170, 110, 240), (64, 24, 120)
        P('band', all=lambda x, y, w, h: (250, 250, 252) if y <= 1 else None, top=solid(None), bottom=solid(None))

        def bow(x, y, w, h):
            # a wing of the bow: wide at its outer edge (x = 0), pinched toward the knot
            if abs(y - (h - 1) / 2) > (h / 2) * (1 - 0.55 * x / (w - 1)):
                return None
            return silk_d if x == 0 or y == h - 1 else (255, 255, 255) if (x % 3, y % 3) == (1, 1) else silk_l if y == 0 else silk
        P('bow', front=bow, back=bow, all=solid(None))
        P('bowknot', all=solid(silk_d), front=lambda x, y, w, h: silk_l if y == 0 else silk)
    elif iid == 'kerchief':
        red, red_d, white = (214, 40, 44), (150, 20, 30), (255, 255, 255)

        def cloth(x, y, w, h):
            return white if (x % 4 == 1 and y % 4 == 1) or (x % 4 == 3 and y % 4 == 3) else red

        def front(x, y, w, h):
            mid = abs(x - (w - 1) / 2)
            if y > (w / 2 - mid) * 1.45:
                return None  # a triangle with its point down
            return red_d if y > (w / 2 - mid) * 1.45 - 1.2 else cloth(x, y, w, h)
        P('kerchief', front=front, back=lambda x, y, w, h: cloth(x, y, w, h) if y <= 2 else None, side=lambda x, y, w, h: cloth(x, y, w, h) if y <= 2 else None, top=solid(None), bottom=solid(None))
        P('tieknot', all=solid(red), back=lambda x, y, w, h: red_d if x == y else red)
    elif iid == 'medal':
        blue, white, red = (40, 90, 210), (250, 250, 252), (214, 40, 50)

        def ribbon(x, y, w, h):
            mid = abs(x - (w - 1) / 2)
            at = 7.5 - y * 0.56  # two bands running from the shoulders to the middle of the chest
            d = mid - at
            return None if not -1.6 <= d <= 1.6 or y > 13 else white if abs(d) < 0.5 else blue if d > 0 else red
        P('ribbon', front=ribbon, back=lambda x, y, w, h: (blue if x % 3 == 0 else white if x % 3 == 1 else red) if y <= 1 else None,
          side=lambda x, y, w, h: (blue if x % 3 == 0 else white if x % 3 == 1 else red) if y <= 1 else None, top=solid(None), bottom=solid(None))

        def disc(x, y, w, h):
            r = math.hypot(x - 2.5, y - 2.5)
            return None if r > 3.1 else raw(GOLD_D) if r > 2.3 else raw((255, 255, 240)) if (x, y) == (2, 2) else raw(GOLD_L) if (x, y) in ((2, 3), (3, 2), (3, 3)) else raw(GOLD)
        P('disc', front=disc, back=disc, all=solid(None))
    elif iid == 'neckphones':
        black, grey, red = (28, 28, 36), (70, 72, 86), (226, 50, 60)
        def cushion(x, y, w, h):
            r = math.hypot((x - (w - 1) / 2) / (w / 2), (y - (h - 1) / 2) / (h / 2))
            return black if r > 1.05 else grey if r > 0.78 else red if r > 0.42 else (255, 130, 130) if (x, y) == (2, 2) else tone(red, 0.8)
        P('cup', all=solid(black), front=cushion, top=solid(grey))
        P('arm', all=solid(grey))
        P('bandback', all=lambda x, y, w, h: red if y == 0 else black)
        P('led', all=solid(raw((255, 90, 100))))
    elif iid == 'lei':
        petals = ((255, 110, 160), (255, 220, 80), (255, 255, 255), (255, 150, 60), (200, 120, 255))
        leaf = (70, 170, 80)

        def flowers(x, y, w, h, t):
            n = int(t * 11)
            c = petals[n % len(petals)]
            centre = (int(t * 44) % 4 in (1, 2))
            return leaf if int(t * 22) % 2 == 1 and not centre else (255, 240, 150) if centre and (x + y) % 3 == 0 else c

        def front(x, y, w, h):
            t = u_shape(x, y, w, 10, 1.6)
            return None if t is None else flowers(x, y, w, h, t)
        P('lei', front=front, back=lambda x, y, w, h: flowers(x, y, w, h, x / w) if y <= 2 else None, side=lambda x, y, w, h: flowers(x, y, w, h, x / w + 0.3) if y <= 2 else None, top=solid(None), bottom=solid(None))
    else:
        raise KeyError(iid)


# ───────────────────────────── what gen_wardrobe takes from here ─────────────────────────────
def items():
    out = {}
    out.update(clothes())
    out.update(faces_items())
    out.update(backs())
    out.update(auras())
    out.update(hats())
    out.update(pets())
    out.update(hands_items())
    out.update(neck_items())
    return out


def paints(iid):
    return iid in ITEMS


def paint(iid, item, px, areas, k):
    slot = item['slot']
    if slot in ('shirt', 'pants', 'shoes'):
        paint_clothes(iid, item, px, areas, k)
    elif slot == 'face':
        paint_face(iid, px, areas, k)
    elif slot == 'back':
        paint_back(iid, px, areas, k)
    elif slot == 'aura':
        paint_aura(iid, px, areas, k)
    elif slot == 'hat':
        paint_hat(iid, px, areas, k)
    elif slot == 'pet':
        paint_pet(iid, px, areas, k)
    elif slot == 'hands':
        paint_hands(iid, px, areas, k)
    elif slot == 'neck':
        paint_neck(iid, px, areas, k)
    else:
        raise KeyError(iid)


ITEMS = {}



def load():
    ITEMS.update(items())
    return ITEMS
