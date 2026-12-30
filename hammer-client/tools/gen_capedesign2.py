#!/usr/bin/env python3
"""Kreator peleryny 2 (the owner, 30 December: „dodawać kształty różne … i żebym ja mógł decydować, gdzie i jak to jest ułożone”): the
building blocks of a cape made of layers – patterns, frames, shapes and ready designs.

    python3 tools/gen_capedesign2.py [--sheet FILE]     (--sheet: every shape on one picture, to look at)

A design is still a short code and no picture: "k2" + the ground (pattern, two colours, its size, a frame and its colour) + up to 16 layers
(a shape, where it stands, how wide and tall, turned by how much, its colour, its look). The launcher's js/capedesign2.js and the mod's
core/CapeDesign2.java draw the same pixels from it with the same integer steps (capedesign2-fixture.json keeps them equal). This writes
    common/src/main/resources/assets/hammerclient/capedesign2.json
    ../hammer-launcher/src/renderer/js/capedesign2-data.js
The website only checks the numbers (hammershop-bot/src/web/capecode.js – a test compares the counts).

A code names a pattern, a frame and a shape by its PLACE in these lists: add at the end only, never take one out or change the order.
"""
import json
import math
import os
import sys

from PIL import Image, ImageChops, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MOD = os.path.join(ROOT, 'common/src/main/resources/assets/hammerclient/capedesign2.json')
LAUNCHER = os.path.join(ROOT, '..', 'hammer-launcher', 'src', 'renderer', 'js', 'capedesign2-data.js')

# id, Polish name, English name – how each is drawn is code (the same number in both languages)
PATTERNS = [
    ('solid', 'Gładkie', 'Plain'), ('gradient', 'Przejście w dół', 'Fade down'), ('hgradient', 'Przejście w bok', 'Fade across'), ('dgradient', 'Przejście na skos', 'Slanted fade'),
    ('glow', 'Poświata', 'Glow'), ('rays', 'Promienie', 'Rays'), ('stripes', 'Paski', 'Stripes'), ('vstripes', 'Pionowe paski', 'Vertical stripes'),
    ('split', 'Pół na pół', 'Halves'), ('hsplit', 'Góra i dół', 'Top and bottom'), ('thirds', 'Pas w środku', 'Middle band'), ('quarters', 'Ćwiartki', 'Quarters'),
    ('diagonal', 'Skosy w prawo', 'Slants right'), ('backslash', 'Skosy w lewo', 'Slants left'), ('checker', 'Szachownica', 'Checker'), ('argyle', 'Romby', 'Argyle'),
    ('chevron', 'Jodełka', 'Chevron'), ('zigzag', 'Zygzaki', 'Zigzags'), ('waves', 'Fale', 'Waves'), ('dots', 'Kropki', 'Dots'),
    ('rings', 'Kręgi', 'Rings'), ('stars', 'Gwiazdy', 'Stars'), ('bricks', 'Cegły', 'Bricks'), ('scales', 'Łuski smoka', 'Dragon scales'),
    ('camo', 'Moro', 'Camo'), ('grid', 'Kratka', 'Grid'), ('plaid', 'Krata', 'Plaid'), ('saltire', 'Wielki X', 'Big X'),
    ('bigcross', 'Wielki krzyż', 'Big cross'), ('flames', 'Płomienie', 'Flames'), ('drip', 'Zacieki', 'Drips'), ('pixels', 'Piksele', 'Pixels'),
    ('galaxy', 'Galaktyka', 'Galaxy'), ('halftone', 'Komiks', 'Comic dots'),
]
FRAMES = [
    ('none', 'Bez obszycia', 'No trim'), ('classic', 'Klasyczne', 'Classic'), ('thin', 'Cienkie', 'Thin'), ('double', 'Podwójne', 'Double'), ('thick', 'Grube', 'Thick'),
    ('corners', 'Rogi', 'Corners'), ('dashed', 'Szew', 'Stitches'), ('studs', 'Nity', 'Studs'), ('band', 'Pas na dole', 'Bottom band'), ('teeth', 'Zęby na dole', 'Bottom teeth'),
    ('collar', 'Kołnierz', 'Collar'), ('waves', 'Fala na dole', 'Bottom wave'),
]
GROUPS = [('basic', 'Figury', 'Figures'), ('symbols', 'Symbole', 'Symbols'), ('weapons', 'Broń i narzędzia', 'Weapons and tools'), ('nature', 'Natura', 'Nature'), ('animals', 'Zwierzaki i potwory', 'Animals and monsters')]
SWATCHES = ['16110c', '2a2a33', 'f2ece4', '9aa3ad', 'ff9f43', 'ffd166', 'f5c542', 'c98a2b', 'e0402f', '9c1b26', 'ff6fae', 'ff9ec7', '8e44ff', '3b1f7a', '1b2a4a', '2f7de1', '5ad1ff', '19c2b0', '23a85e', '9be564', '6b4a2f', 'b07a4b']

N = 48  # a mask: 48 × 48
K = 10  # drawn that much bigger first
S = N * K


# ───────────── drawing in a square of 100 × 100 ─────────────
class Pen:
    def __init__(self):
        self.im = Image.new('L', (S, S), 0)
        self.d = ImageDraw.Draw(self.im)

    @staticmethod
    def p(pts):
        return [(x * S / 100, y * S / 100) for x, y in pts]

    def poly(self, pts, v=255):
        self.d.polygon(self.p(pts), fill=v)
        return self

    def oval(self, cx, cy, rx, ry=None, v=255):
        ry = rx if ry is None else ry
        self.d.ellipse([c * S / 100 for c in (cx - rx, cy - ry, cx + rx, cy + ry)], fill=v)
        return self

    def box(self, x0, y0, x1, y1, r=0, v=255):
        c = [q * S / 100 for q in (x0, y0, x1, y1)]
        self.d.rounded_rectangle(c, radius=r * S / 100, fill=v) if r else self.d.rectangle(c, fill=v)
        return self

    def line(self, pts, w, v=255, caps=True):
        q = self.p(pts)
        self.d.line(q, fill=v, width=int(w * S / 100), joint='curve')
        if caps:
            for x, y in q:
                r = w * S / 200
                self.d.ellipse((x - r, y - r, x + r, y + r), fill=v)
        return self

    def arc(self, cx, cy, r, a0, a1, w, v=255):
        steps = max(12, int(abs(a1 - a0) / 4))
        return self.line([(cx + r * math.cos(math.radians(a0 + (a1 - a0) * k / steps)), cy + r * math.sin(math.radians(a0 + (a1 - a0) * k / steps))) for k in range(steps + 1)], w, v)

    def bez(self, *curves, v=255):
        """Closed outline of cubic curves: start point, then (c1, c2, end) …"""
        start, pts = curves[0], [curves[0]]
        for c1, c2, end in curves[1:]:
            for k in range(1, 25):
                t = k / 24
                pts.append(tuple((1 - t) ** 3 * start[i] + 3 * (1 - t) ** 2 * t * c1[i] + 3 * (1 - t) * t * t * c2[i] + t ** 3 * end[i] for i in (0, 1)))
            start = end
        return self.poly(pts, v)

    def turn(self, deg):
        self.im = self.im.rotate(-deg, resample=Image.BICUBIC, center=(S / 2, S / 2))
        self.d = ImageDraw.Draw(self.im)
        return self

    def both(self):
        """The left half mirrored to the right."""
        self.im = ImageChops.lighter(self.im, self.im.transpose(Image.FLIP_LEFT_RIGHT))
        self.d = ImageDraw.Draw(self.im)
        return self

    def add(self, other):
        self.im = ImageChops.lighter(self.im, other.im)
        self.d = ImageDraw.Draw(self.im)
        return self

    def cut(self, other):
        self.im = ImageChops.subtract(self.im, other.im)
        self.d = ImageDraw.Draw(self.im)
        return self

    def fit(self, pad=1):
        """As big as the square allows, in the middle – a shape's width and height in the editor are its own."""
        b = self.im.point(lambda v: 255 if v > 127 else 0).getbbox()
        w, h = b[2] - b[0], b[3] - b[1]
        k = (S - 2 * pad * S / 100) / max(w, h)
        part = self.im.crop(b).resize((max(1, round(w * k)), max(1, round(h * k))), Image.LANCZOS)
        self.im = Image.new('L', (S, S), 0)
        self.im.paste(part, ((S - part.width) // 2, (S - part.height) // 2))
        self.d = ImageDraw.Draw(self.im)
        return self


def star(n, inner, a0=-90, r=50):
    return [(50 + (r if k % 2 == 0 else r * inner) * math.cos(math.radians(a0 + 180 * k / n)), 50 + (r if k % 2 == 0 else r * inner) * math.sin(math.radians(a0 + 180 * k / n))) for k in range(2 * n)]


def ngon(n, a0=-90, r=50):
    return [(50 + r * math.cos(math.radians(a0 + 360 * k / n)), 50 + r * math.sin(math.radians(a0 + 360 * k / n))) for k in range(n)]


def heart(p, x=50, y=52, k=1.0, v=255):
    f = lambda a, b: (x + (a - 50) * k, y + (b - 52) * k)
    return p.bez(f(50, 94), (f(20, 70), f(2, 52), f(2, 32)), (f(2, 16), f(14, 6), f(27, 6)), (f(37, 6), f(46, 12), f(50, 21)), (f(54, 12), f(63, 6), f(73, 6)), (f(86, 6), f(98, 16), f(98, 32)), (f(98, 52), f(80, 70), f(50, 94)), v=v)


SHAPES = []


def shape(ident, pl, en, group, fit=True):
    def reg(fn):
        SHAPES.append((ident, pl, en, group, fn, fit))
        return fn
    return reg


# ── Figury ──
shape('circle', 'Koło', 'Circle', 'basic')(lambda: Pen().oval(50, 50, 49))
shape('ring', 'Pierścień', 'Ring', 'basic')(lambda: Pen().oval(50, 50, 49).oval(50, 50, 34, v=0))
shape('half', 'Półkole', 'Half circle', 'basic')(lambda: Pen().oval(50, 75, 49).box(0, 75, 100, 100, v=0))
shape('square', 'Kwadrat', 'Square', 'basic')(lambda: Pen().box(0, 0, 100, 100))
shape('rounded', 'Zaokrąglony kwadrat', 'Rounded square', 'basic')(lambda: Pen().box(1, 1, 99, 99, 24))
shape('border', 'Ramka', 'Box', 'basic')(lambda: Pen().box(0, 0, 100, 100).box(14, 14, 86, 86, v=0))
shape('triangle', 'Trójkąt', 'Triangle', 'basic')(lambda: Pen().poly([(50, 4), (100, 92), (0, 92)]))
shape('corner', 'Róg', 'Corner', 'basic')(lambda: Pen().poly([(0, 0), (100, 0), (0, 100)]))
shape('rhomb', 'Romb', 'Rhomb', 'basic')(lambda: Pen().poly([(50, 0), (100, 50), (50, 100), (0, 50)]))
shape('hexagon', 'Sześciokąt', 'Hexagon', 'basic')(lambda: Pen().poly(ngon(6)))
shape('octagon', 'Ośmiokąt', 'Octagon', 'basic')(lambda: Pen().poly(ngon(8, 22.5)))
shape('star', 'Gwiazda', 'Star', 'basic')(lambda: Pen().poly(star(5, 0.42)))
shape('sparkle', 'Błysk', 'Sparkle', 'basic')(lambda: Pen().poly(star(4, 0.24)))
shape('star8', 'Gwiazda 8', 'Star 8', 'basic')(lambda: Pen().poly(star(8, 0.55)))
shape('burst', 'Wybuch', 'Burst', 'basic')(lambda: Pen().poly(star(12, 0.66)))
shape('plus', 'Plus', 'Plus', 'basic')(lambda: Pen().box(35, 0, 65, 100).box(0, 35, 100, 65))
shape('cross', 'Iks', 'Cross', 'basic')(lambda: Pen().box(36, -10, 64, 110).box(-10, 36, 110, 64).turn(45))
shape('arrow', 'Strzałka', 'Arrow', 'basic')(lambda: Pen().poly([(50, 0), (92, 44), (66, 44), (66, 100), (34, 100), (34, 44), (8, 44)]))
shape('chevron', 'Daszek', 'Chevron', 'basic')(lambda: Pen().poly([(50, 18), (100, 60), (100, 86), (50, 44), (0, 86), (0, 60)]))
shape('bar', 'Pasek', 'Bar', 'basic', fit=False)(lambda: Pen().box(0, 36, 100, 64))
shape('pill', 'Pigułka', 'Pill', 'basic', fit=False)(lambda: Pen().box(0, 32, 100, 68, 18))
shape('moon', 'Księżyc', 'Moon', 'basic')(lambda: Pen().oval(46, 50, 46).oval(66, 42, 38, v=0))
shape('arc', 'Łuk', 'Arc', 'basic')(lambda: Pen().arc(50, 66, 42, 180, 360, 14))
shape('drop', 'Kropla', 'Drop', 'basic')(lambda: Pen().bez((50, 0), ((60, 26), (84, 44), (84, 66)), ((84, 88), (68, 100), (50, 100)), ((32, 100), (16, 88), (16, 66)), ((16, 44), (40, 26), (50, 0))))
shape('wave', 'Fala', 'Wave', 'basic', fit=False)(lambda: Pen().line([(-4 + k * 108 / 60, 50 + 17 * math.sin(k * 4 * math.pi / 60)) for k in range(61)], 17, caps=False))
shape('zigzag', 'Zygzak', 'Zigzag', 'basic', fit=False)(lambda: Pen().line([(-8, 66), (12, 36), (31, 66), (50, 36), (69, 66), (88, 36), (108, 66)], 14))
shape('spiral', 'Spirala', 'Spiral', 'basic')(lambda: Pen().line([(50 + (4 + 40 * k / 90) * math.cos(k * 0.155), 50 + (4 + 40 * k / 90) * math.sin(k * 0.155)) for k in range(91)], 9))
shape('grid9', 'Dziewięć kropek', 'Nine dots', 'basic')(lambda: [p := Pen()] and [p.oval(16 + 34 * a, 16 + 34 * b, 11) for a in range(3) for b in range(3)] and p)
shape('steps', 'Schody', 'Steps', 'basic')(lambda: Pen().poly([(0, 100), (0, 75), (25, 75), (25, 50), (50, 50), (50, 25), (75, 25), (75, 0), (100, 0), (100, 100)]))
shape('ribbon', 'Wstęga', 'Ribbon', 'basic', fit=False)(lambda: Pen().poly([(0, 36), (100, 36), (88, 50), (100, 64), (0, 64), (12, 50)]))

# ── Symbole ──
shape('heart', 'Serce', 'Heart', 'symbols')(lambda: heart(Pen()))


@shape('hammer', 'Młotek', 'Hammer', 'symbols')
def _():
    return Pen().box(43, 34, 57, 100, 5).poly([(14, 8), (70, 8), (86, 16), (92, 40), (76, 34), (14, 40)]).box(8, 5, 26, 43, 3).turn(38)


@shape('crown', 'Korona', 'Crown', 'symbols')
def _():
    p = Pen().poly([(6, 80), (0, 28), (26, 52), (50, 12), (74, 52), (100, 28), (94, 80)]).box(6, 84, 94, 97, 4)
    for x, y in ((3, 24), (50, 9), (97, 24)):
        p.oval(x, y, 8)
    return p


@shape('gem', 'Diament', 'Gem', 'symbols')
def _():
    p = Pen().poly([(22, 10), (78, 10), (100, 38), (50, 96), (0, 38)])
    return p.line([(4, 38), (96, 38)], 3.4, 0, False).line([(34, 38), (50, 92), (66, 38)], 3.4, 0, False).line([(34, 38), (42, 10)], 3.4, 0, False).line([(66, 38), (58, 10)], 3.4, 0, False)


shape('bolt', 'Piorun', 'Bolt', 'symbols')(lambda: Pen().poly([(62, 0), (18, 54), (46, 54), (34, 100), (84, 40), (55, 40)]))


@shape('skull', 'Czaszka', 'Skull', 'symbols')
def _():
    p = Pen().oval(50, 42, 45, 41).box(24, 62, 76, 96, 8)
    p.oval(31, 46, 12.5, 13.5, 0).oval(69, 46, 12.5, 13.5, 0).poly([(50, 58), (58, 72), (42, 72)], 0)
    for x in (37, 50, 63):
        p.box(x - 1.8, 81, x + 1.8, 98, v=0)
    return p


@shape('flame', 'Płomień', 'Flame', 'symbols')
def _():
    p = Pen().bez((52, 0), ((58, 22), (88, 36), (86, 66)), ((85, 88), (68, 100), (50, 100)), ((30, 100), (14, 88), (14, 66)), ((14, 50), (24, 42), (28, 28)), ((34, 36), (38, 40), (42, 40)), ((50, 32), (46, 14), (52, 0)))
    return p.bez((51, 52), ((56, 64), (68, 68), (66, 82)), ((64, 92), (58, 96), (50, 96)), ((42, 96), (34, 92), (34, 81)), ((34, 72), (46, 66), (51, 52)), v=0)


@shape('sun', 'Słońce', 'Sun', 'symbols')
def _():
    p = Pen().oval(50, 50, 24)
    for k in range(8):
        a = math.radians(45 * k)
        c, s = math.cos(a), math.sin(a)
        p.poly([(50 + 31 * c - 8 * s, 50 + 31 * s + 8 * c), (50 + 50 * c, 50 + 50 * s), (50 + 31 * c + 8 * s, 50 + 31 * s - 8 * c)])
    return p


@shape('snowflake', 'Śnieżynka', 'Snowflake', 'symbols')
def _():
    p = Pen()
    for k in range(6):
        a = math.radians(60 * k - 90)
        at = lambda r, o=0: (50 + r * math.cos(a + o), 50 + r * math.sin(a + o))
        p.line([(50, 50), at(47)], 7)
        for r in (26, 40):
            q = at(r)
            for side in (-1, 1):
                p.line([q, (q[0] + 13 * math.cos(a + side * 0.9), q[1] + 13 * math.sin(a + side * 0.9))], 6)
    return p


@shape('eye', 'Oko', 'Eye', 'symbols')
def _():
    return Pen().bez((0, 50), ((22, 14), (78, 14), (100, 50)), ((78, 86), (22, 86), (0, 50))).oval(50, 50, 22, v=0).oval(50, 50, 14).oval(55, 45, 4.5, v=0)


@shape('note', 'Nuta', 'Music note', 'symbols')
def _():
    return Pen().oval(22, 82, 17, 13).oval(76, 74, 17, 13).box(31, 14, 39, 82).box(85, 6, 93, 74).poly([(31, 14), (93, 4), (93, 24), (31, 34)])


shape('target', 'Tarcza', 'Target', 'symbols')(lambda: Pen().oval(50, 50, 49).oval(50, 50, 37, v=0).oval(50, 50, 26).oval(50, 50, 13, v=0).oval(50, 50, 5.5))


@shape('infinity', 'Nieskończoność', 'Infinity', 'symbols', fit=True)
def _():
    return Pen().line([(50 + 42 * math.cos(t) / (1 + math.sin(t) ** 2), 50 + 46 * math.sin(t) * math.cos(t) / (1 + math.sin(t) ** 2)) for t in (k * math.pi / 40 for k in range(81))], 11)


@shape('key', 'Klucz', 'Key', 'symbols')
def _():
    return Pen().oval(50, 22, 22).oval(50, 22, 10, v=0).box(44, 42, 56, 100, 3).box(54, 74, 74, 82).box(54, 88, 70, 96)


@shape('gamepad', 'Pad', 'Gamepad', 'symbols')
def _():
    p = Pen().box(8, 24, 92, 66, 20).oval(17, 66, 16, 20).oval(83, 66, 16, 20)
    return p.box(23, 40, 45, 47, v=0).box(30.5, 32.5, 37.5, 54.5, v=0).oval(64, 48, 4.6, v=0).oval(76, 39, 4.6, v=0)


@shape('dice', 'Kostka', 'Dice', 'symbols')
def _():
    p = Pen().box(2, 2, 98, 98, 18)
    for x, y in ((27, 27), (73, 27), (50, 50), (27, 73), (73, 73)):
        p.oval(x, y, 9, v=0)
    return p


@shape('coin', 'Moneta', 'Coin', 'symbols')
def _():
    p = Pen().oval(50, 50, 49).oval(50, 50, 40, v=0).oval(50, 50, 35.5)
    return p.poly(star(5, 0.42, r=24), 0)


@shape('smile', 'Buźka', 'Smiley', 'symbols')
def _():
    return Pen().oval(50, 50, 49).oval(33, 38, 6.5, 9, 0).oval(67, 38, 6.5, 9, 0).arc(50, 54, 25, 20, 160, 7.5, 0)


@shape('angry', 'Zła mina', 'Angry face', 'symbols')
def _():
    return Pen().poly([(8, 22), (44, 44), (42, 60), (14, 54)]).poly([(92, 22), (56, 44), (58, 60), (86, 54)]).poly([(10, 72), (24, 66), (36, 74), (50, 66), (64, 74), (76, 66), (90, 72), (74, 92), (62, 84), (50, 94), (38, 84), (26, 92)])


@shape('hourglass', 'Klepsydra', 'Hourglass', 'symbols')
def _():
    p = Pen().box(14, 0, 86, 11, 3).box(14, 89, 86, 100, 3).poly([(22, 14), (78, 14), (78, 26), (56, 50), (78, 74), (78, 86), (22, 86), (22, 74), (44, 50), (22, 26)])
    return p.poly([(29, 17), (71, 17), (71, 23), (68, 27), (32, 27), (29, 23)], 0).poly([(50, 56), (70, 77), (66, 78), (50, 68), (34, 78), (30, 77)], 0)


@shape('magic', 'Magiczny krąg', 'Magic circle', 'symbols')
def _():
    p = Pen().oval(50, 50, 49).oval(50, 50, 43, v=0)
    for a0 in (-90, -45):
        p.line(ngon(4, a0, 43) + [ngon(4, a0, 43)[0]], 4.6)
    return p.add(Pen().oval(50, 50, 11).oval(50, 50, 5, v=0))


# ── Broń i narzędzia ──
def blade(p):
    return p.poly([(50, 0), (58, 10), (58, 66), (42, 66), (42, 10)]).box(28, 66, 72, 74, 3).box(45, 74, 55, 92).oval(50, 95, 7)


shape('sword', 'Miecz', 'Sword', 'weapons')(lambda: blade(Pen()).turn(45))
shape('swords', 'Skrzyżowane miecze', 'Crossed swords', 'weapons')(lambda: blade(Pen()).turn(45).add(blade(Pen()).turn(-45)))


@shape('axe', 'Topór', 'Axe', 'weapons')
def _():
    return Pen().box(38, 2, 48, 100, 4).bez((46, 12), ((62, 14), (72, 8), (80, 0)), ((96, 20), (96, 50), (80, 70)), ((72, 58), (62, 50), (46, 48)), ((46, 40), (46, 24), (46, 12))).poly([(40, 18), (22, 22), (22, 40), (40, 42)]).turn(25)


@shape('pickaxe', 'Kilof', 'Pickaxe', 'weapons')
def _():
    return Pen().box(45, 14, 55, 100, 4).bez((0, 44), ((16, 6), (84, 6), (100, 44)), ((82, 26), (66, 24), (50, 24)), ((34, 24), (18, 26), (0, 44))).turn(40)


@shape('bow', 'Łuk z cięciwą', 'Bow', 'weapons')
def _():
    p = Pen().line([(30 + 46 * math.sin(math.pi * k / 24), 4 + 92 * k / 24) for k in range(25)], 9).line([(30, 4), (30, 96)], 3)
    return p.line([(12, 50), (92, 50)], 5).poly([(100, 50), (86, 42), (86, 58)])


@shape('trident', 'Trójząb', 'Trident', 'weapons')
def _():
    p = Pen().box(46, 20, 54, 100, 3).box(20, 46, 80, 53, 3)
    for x in (22, 50, 78):
        p.box(x - 3.6, 16, x + 3.6, 50).poly([(x, 0), (x + 9, 22), (x - 9, 22)])
    return p


shape('shield', 'Tarcza rycerza', 'Knight shield', 'weapons')(lambda: Pen().bez((6, 8), ((24, 10), (40, 6), (50, 0)), ((60, 6), (76, 10), (94, 8)), ((98, 52), (84, 84), (50, 100)), ((16, 84), (2, 52), (6, 8))))


@shape('shieldcross', 'Tarcza z krzyżem', 'Shield with a cross', 'weapons')
def _():
    p = Pen().bez((6, 8), ((24, 10), (40, 6), (50, 0)), ((60, 6), (76, 10), (94, 8)), ((98, 52), (84, 84), (50, 100)), ((16, 84), (2, 52), (6, 8)))
    return p.box(44, 14, 56, 86, v=0).box(18, 36, 82, 48, v=0)


@shape('bomb', 'Bomba', 'Bomb', 'weapons')
def _():
    p = Pen().oval(44, 60, 38).box(52, 14, 72, 32, 3).line([(64, 16), (72, 6), (84, 8)], 6).poly([(92, -2), (95, 6), (103, 8), (95, 12), (93, 20), (88, 12), (80, 9), (88, 6)])
    return p.arc(44, 60, 27, 195, 250, 6, 0)


@shape('potion', 'Mikstura', 'Potion', 'weapons')
def _():
    p = Pen().poly([(40, 10), (60, 10), (60, 36), (90, 80), (82, 98), (18, 98), (10, 80), (40, 36)]).box(34, 0, 66, 10, 3)
    return p.poly([(44, 14), (56, 14), (56, 38), (68, 56), (32, 56), (44, 38)], 0).oval(38, 74, 6, v=0).oval(58, 84, 4.5, v=0)


@shape('arrowhead', 'Strzała', 'Arrow with feathers', 'weapons')
def _():
    p = Pen().box(46.5, 14, 53.5, 90).poly([(50, 0), (64, 22), (50, 17), (36, 22)])
    for y in (74, 84, 94):
        p.poly([(50, y), (66, y + 10), (66, y - 2), (50, y - 12)]).poly([(50, y), (34, y + 10), (34, y - 2), (50, y - 12)])
    return p.turn(45)


@shape('wrench', 'Klucz płaski', 'Wrench', 'weapons')
def _():
    return Pen().box(42, 20, 58, 82, 6).oval(50, 16, 20).box(42, -8, 58, 16, v=0).oval(50, 84, 16).oval(50, 84, 6.5, v=0).turn(35)


@shape('anvil', 'Kowadło', 'Anvil', 'weapons')
def _():
    return Pen().poly([(0, 22), (24, 16), (100, 16), (96, 38), (68, 46), (64, 66), (84, 76), (84, 88), (16, 88), (16, 76), (38, 66), (36, 48), (14, 40)])


# ── Natura ──
@shape('leaf', 'Liść', 'Leaf', 'nature')
def _():
    return Pen().bez((50, 0), ((88, 20), (92, 64), (50, 90)), ((8, 64), (12, 20), (50, 0))).line([(50, 20), (50, 100)], 4, 0).line([(50, 50), (68, 36)], 3.4, 0).line([(50, 50), (32, 36)], 3.4, 0).line([(50, 68), (68, 54)], 3.4, 0).line([(50, 68), (32, 54)], 3.4, 0).box(47.5, 88, 52.5, 100)


@shape('flower', 'Kwiat', 'Flower', 'nature')
def _():
    p = Pen()
    for k in range(6):
        a = math.radians(60 * k)
        p.oval(50 + 28 * math.cos(a), 50 + 28 * math.sin(a), 20)
    return p.oval(50, 50, 16, v=0).oval(50, 50, 11)


@shape('sakura', 'Kwiat wiśni', 'Cherry blossom', 'nature')
def _():
    p = Pen()
    for k in range(5):
        q = Pen().bez((50, 50), ((24, 34), (30, 6), (42, 2)), ((46, 4), (48, 8), (50, 12)), ((52, 8), (54, 4), (58, 2)), ((70, 6), (76, 34), (50, 50)))
        p.add(q.turn(72 * k))
    for k in range(5):
        a = math.radians(72 * k - 90)
        p.line([(50, 50), (50 + 20 * math.cos(a), 50 + 20 * math.sin(a))], 2.6, 0).oval(50 + 22 * math.cos(a), 50 + 22 * math.sin(a), 3, v=0)
    return p


@shape('clover', 'Koniczyna', 'Clover', 'nature')
def _():
    p = Pen()
    for k in range(4):
        p.add(heart(Pen(), 50, 27, 0.5).turn(90 * k + 45))
    return p.line([(50, 50), (56, 76), (70, 98)], 5)


@shape('tree', 'Choinka', 'Fir tree', 'nature')
def _():
    return Pen().poly([(50, 0), (74, 32), (62, 32), (84, 60), (68, 60), (94, 88), (6, 88), (32, 60), (16, 60), (38, 32), (26, 32)]).box(43, 88, 57, 100)


@shape('mountain', 'Góry', 'Mountains', 'nature')
def _():
    p = Pen().poly([(0, 88), (36, 14), (56, 54), (68, 34), (100, 88)])
    return p.line([(23, 42), (32, 48), (37, 40), (43, 48), (51, 44)], 4.5, 0)


shape('cloud', 'Chmura', 'Cloud', 'nature')(lambda: Pen().oval(26, 60, 22).oval(48, 44, 26).oval(74, 58, 23).box(26, 58, 76, 81))


@shape('planet', 'Planeta', 'Planet', 'nature')
def _():
    ring = Pen().oval(50, 50, 50, 14).oval(50, 50, 40, 8, 0)
    ball = Pen().oval(50, 50, 29)
    gap = Pen().oval(50, 50, 53, 17.5).oval(50, 50, 50, 14, 0)
    gap.box(0, 0, 100, 50, v=0)
    back = Pen().oval(50, 50, 29)
    ring.d.rectangle((0, 0, 0, 0))
    top = Pen()
    top.im.paste(ring.im.crop((0, 0, S, S // 2)), (0, 0))
    ring.cut(Pen().add(_and(top, back)))
    return ball.cut(gap).add(ring).turn(-22)


def _and(a, b):
    q = Pen()
    q.im = ImageChops.darker(a.im, b.im)
    q.d = ImageDraw.Draw(q.im)
    return q


@shape('mushroom', 'Grzyb', 'Mushroom', 'nature')
def _():
    p = Pen().bez((2, 52), ((4, 16), (30, 2), (50, 2)), ((70, 2), (96, 16), (98, 52)), ((98, 60), (2, 60), (2, 52))).box(34, 60, 66, 98, 12)
    return p.oval(30, 30, 8, v=0).oval(58, 20, 7, v=0).oval(74, 40, 8, v=0).oval(48, 44, 5.5, v=0)


@shape('pumpkin', 'Dynia', 'Pumpkin', 'nature')
def _():
    p = Pen().oval(26, 58, 24, 32).oval(74, 58, 24, 32).oval(50, 58, 26, 35).box(45, 8, 56, 26, 3)
    return p.poly([(24, 44), (42, 52), (26, 60)], 0).poly([(76, 44), (58, 52), (74, 60)], 0).poly([(18, 70), (32, 74), (40, 70), (50, 76), (60, 70), (68, 74), (82, 70), (66, 86), (34, 86)], 0)


@shape('wings', 'Skrzydła', 'Wings', 'nature')
def _():
    p = Pen()
    arm = [(45, 44), (38, 26), (24, 15), (7, 14)]
    ends = [(2, 32), (5, 47), (11, 60), (19, 71), (28, 79), (37, 84)]
    for k, end in enumerate(ends):
        t = 3 - k * 3 / 5.5
        a = min(2, int(t))
        x, y = (arm[a][i] + (arm[a + 1][i] - arm[a][i]) * (t - a) for i in (0, 1))
        p.line([(x, y), end], 9.4)
    p.line(arm, 11)
    for k, end in enumerate(ends[:-1]):
        n = ends[k + 1]
        p.line([((end[0] + n[0]) / 2, (end[1] + n[1]) / 2 + 3), (18 + 5 * k, 27 + 7 * k)], 2.6, 0, False)
    return p.both()


@shape('feather', 'Pióro', 'Feather', 'nature')
def _():
    p = Pen().bez((50, 0), ((82, 18), (80, 60), (52, 84)), ((20, 62), (18, 20), (50, 0)))
    p.line([(50, 14), (50, 100)], 3.6, 0).poly([(80, 34), (60, 46), (82, 44)], 0).poly([(20, 48), (40, 60), (22, 58)], 0)
    return p.box(48, 80, 52, 100).turn(35)


# ── Zwierzaki i potwory ──
@shape('paw', 'Łapa', 'Paw', 'animals')
def _():
    return Pen().bez((50, 46), ((66, 46), (84, 66), (82, 82)), ((80, 98), (62, 92), (50, 92)), ((38, 92), (20, 98), (18, 82)), ((16, 66), (34, 46), (50, 46))).oval(14, 48, 10, 14).oval(36, 24, 11, 16).oval(64, 24, 11, 16).oval(86, 48, 10, 14)


@shape('cat', 'Kot', 'Cat', 'animals')
def _():
    p = Pen().oval(50, 58, 44, 38).poly([(8, 56), (8, 4), (42, 28)]).poly([(92, 56), (92, 4), (58, 28)])
    p.oval(32, 54, 7.5, 9.5, 0).oval(68, 54, 7.5, 9.5, 0).poly([(44, 68), (56, 68), (50, 75)], 0)
    for y in (68, 76):
        p.line([(4, y - 3), (26, y)], 2.4, 0, False).line([(96, y - 3), (74, y)], 2.4, 0, False)
    return p


@shape('wolf', 'Wilk', 'Wolf', 'animals')
def _():
    p = Pen().poly([(50, 100), (32, 84), (20, 62), (4, 56), (12, 40), (8, 0), (36, 24), (50, 20), (64, 24), (92, 0), (88, 40), (96, 56), (80, 62), (68, 84)])
    return p.poly([(22, 44), (42, 54), (30, 57)], 0).poly([(78, 44), (58, 54), (70, 57)], 0).poly([(42, 84), (58, 84), (50, 93)], 0)


@shape('dragon', 'Smok', 'Dragon', 'animals')
def _():
    p = Pen().poly([(50, 98), (38, 92), (30, 74), (16, 64), (20, 48), (4, 30), (0, 2), (24, 28), (40, 30), (50, 16), (60, 30), (76, 28), (100, 2), (96, 30), (80, 48), (84, 64), (70, 74), (62, 92)])
    return p.poly([(24, 52), (44, 60), (32, 66)], 0).poly([(76, 52), (56, 60), (68, 66)], 0).oval(44, 84, 2.8, v=0).oval(56, 84, 2.8, v=0).line([(50, 28), (50, 54)], 3, 0)


@shape('bat', 'Nietoperz', 'Bat', 'animals')
def _():
    return Pen().poly([(50, 78), (42, 66), (32, 62), (26, 72), (16, 60), (4, 66), (0, 34), (14, 22), (26, 36), (38, 40), (42, 22), (47, 30), (50, 30)]).box(45, 30, 50, 74).both()


@shape('butterfly', 'Motyl', 'Butterfly', 'animals')
def _():
    p = Pen().bez((48, 46), ((40, 14), (12, 0), (2, 12)), ((-4, 30), (12, 52), (48, 52)), ((48, 50), (48, 48), (48, 46))).bez((48, 54), ((22, 54), (8, 68), (14, 86)), ((26, 100), (44, 84), (48, 60)), ((48, 58), (48, 56), (48, 54)))
    p.oval(20, 24, 7, v=0).oval(26, 76, 5.5, v=0)
    return p.box(47, 26, 50, 86).line([(49, 28), (38, 8)], 2.6).both()


@shape('fish', 'Ryba', 'Fish', 'animals')
def _():
    return Pen().bez((0, 50), ((18, 16), (56, 16), (74, 46)), ((82, 36), (90, 26), (100, 22)), ((94, 40), (94, 60), (100, 78)), ((90, 74), (82, 64), (74, 54)), ((56, 84), (18, 84), (0, 50))).oval(20, 45, 5, v=0).arc(26, 50, 16, -50, 50, 3.4, 0)


@shape('spider', 'Pająk', 'Spider', 'animals')
def _():
    p = Pen().oval(50, 62, 17, 21).oval(50, 34, 12)
    for (x1, y1), (x2, y2) in (((20, 20), (12, 0)), ((14, 38), (0, 30)), ((14, 62), (0, 76)), ((22, 78), (14, 100))):
        p.line([(44, 44 + (y1 - 40) / 6), (x1, y1), (x2, y2)], 4.6)
    p.both()
    return p.oval(45, 31, 2.6, v=0).oval(55, 31, 2.6, v=0)


@shape('ghost', 'Duszek', 'Ghost', 'animals')
def _():
    p = Pen().oval(50, 42, 40, 42).box(10, 42, 90, 86)
    for x in (10, 36.7, 63.3):
        p.poly([(x, 86), (x + 26.7, 86), (x + 13.3, 100)])
    return p.oval(36, 42, 8, 11, 0).oval(64, 42, 8, 11, 0).oval(50, 64, 6, 7, 0)


@shape('snake', 'Wąż', 'Snake', 'animals')
def _():
    p = Pen().line([(20 + 30 * math.sin(k * math.pi / 14) + 28, 26 + 64 * k / 42) for k in range(43)], 14)
    return p.oval(50, 16, 15, 13).line([(50, 4), (50, -6)], 3).oval(44, 14, 2.6, v=0).oval(56, 14, 2.6, v=0)


@shape('rabbit', 'Królik', 'Rabbit', 'animals')
def _():
    p = Pen().oval(50, 70, 33, 28).oval(33, 26, 11, 28).oval(67, 26, 11, 28)
    return p.oval(33, 27, 4.4, 18, 0).oval(67, 27, 4.4, 18, 0).oval(37, 66, 5, 6.5, 0).oval(63, 66, 5, 6.5, 0).poly([(45, 76), (55, 76), (50, 82)], 0)


def mask(fn, fit):
    p = fn()
    if fit:
        p.fit()
    im = p.im.resize((N, N), Image.BOX)
    px = im.load()
    return [format(sum(1 << (N - 1 - x) for x in range(N) if px[x, y] > 127), f'0{N // 4}x') for y in range(N)]


# ───────────── the code (the same as capedesign2.js format) ─────────────
D36 = '0123456789abcdefghijklmnopqrstuvwxyz'
two = lambda n: D36[n // 36] + D36[n % 36]
PAT = {p[0]: i for i, p in enumerate(PATTERNS)}
FRM = {f[0]: i for i, f in enumerate(FRAMES)}


def ready(name, en, pattern, base, accent, size, frame, frame_color, *layers):
    ids = {s[0]: i for i, s in enumerate(SHAPES)}
    out = f'k2{two(PAT[pattern])}{base}{accent}{size}{D36[FRM[frame]]}{frame_color}'
    for l in layers:
        shape_id, x, y, w, h, color = l[:6]
        o = {'r': 0, 'flags': 0, **(l[6] if len(l) > 6 else {})}
        flags = (1 if o.get('fx') else 0) | (2 if o.get('fy') else 0) | (4 if o.get('mirror') else 0) | (o.get('edge', 0) << 3) | (o.get('fade', 0) << 5) | (128 if o.get('relief') else 0)
        out += f'-{two(ids[shape_id])}{two(x + 40)}{two(y + 40)}{two(w)}{two(h)}{two(o["r"] % 360)}{color}{two(flags)}'
    return {'name': name, 'nameEn': en, 'code': out}


DARK, LIGHT, GLOW = 1, 2, 3


def ready_ones():
    r = {'relief': 1}
    return [
        ready('Kuźnia', 'Forge', 'gradient', '2a1810', 'e0402f', 3, 'classic', 'ffd166', ('sun', 40, 56, 74, 74, 'ff9f43', {'fade': 2}), ('hammer', 40, 56, 50, 50, 'ffd166', {**r, 'edge': DARK}), ('sparkle', 16, 24, 12, 12, 'fff2c4', {'mirror': 1})),
        ready('Król', 'King', 'glow', '3b1f7a', '8e44ff', 3, 'double', 'f5c542', ('shield', 40, 62, 56, 64, '1b2a4a', {'edge': LIGHT}), ('crown', 40, 56, 38, 32, 'f5c542', {**r, 'edge': DARK}), ('gem', 40, 82, 14, 14, '5ad1ff', r)),
        ready('Kosmos', 'Space', 'galaxy', '0d0b24', '8e44ff', 3, 'thin', '5ad1ff', ('planet', 40, 52, 62, 62, 'ff9f43', {**r, 'edge': GLOW}), ('moon', 18, 100, 16, 16, 'f2ece4', {'edge': GLOW}), ('sparkle', 62, 98, 12, 12, 'f2ece4')),
        ready('Wilcza noc', 'Wolf night', 'gradient', '1b2a4a', '5ad1ff', 3, 'thick', '16110c', ('circle', 40, 46, 58, 58, 'f2ece4', {'edge': GLOW}), ('wolf', 40, 54, 44, 46, '16110c', {'edge': 0}), ('tree', 10, 104, 28, 44, '16110c', {'mirror': 1})),
        ready('Sakura', 'Sakura', 'dgradient', 'ff9ec7', 'f2ece4', 3, 'corners', 'e0402f', ('circle', 40, 46, 50, 50, 'e0402f', {'fade': 1}), ('sakura', 40, 46, 34, 34, 'f2ece4', r), ('sakura', 14, 96, 18, 18, 'ff6fae', {'r': 20}), ('sakura', 62, 108, 24, 24, 'ff6fae', {'r': 300}), ('sakura', 60, 82, 10, 10, 'f2ece4')),
        ready('Smocza łuska', 'Dragon scale', 'scales', '0f3d2a', '23a85e', 3, 'teeth', 'f5c542', ('dragon', 40, 54, 54, 54, 'f5c542', {**r, 'edge': DARK})),
        ready('Neon', 'Neon', 'grid', '16110c', '3b1f7a', 3, 'thin', 'ff6fae', ('triangle', 40, 48, 60, 56, 'ff6fae', {'edge': GLOW}), ('triangle', 40, 51, 44, 40, '16110c'), ('bolt', 40, 52, 22, 32, '5ad1ff', {'edge': GLOW}), ('bar', 40, 102, 60, 14, '5ad1ff', {'edge': GLOW})),
        ready('Rycerz', 'Knight', 'quarters', '9c1b26', 'f2ece4', 3, 'studs', 'f5c542', ('shield', 40, 58, 46, 54, '2a2a33', {**r, 'edge': LIGHT}), ('swords', 40, 58, 36, 36, 'f2ece4', {**r, 'edge': DARK})),
        ready('Pirat', 'Pirate', 'drip', '9c1b26', '16110c', 4, 'none', '16110c', ('skull', 40, 58, 40, 42, 'f2ece4', {**r, 'edge': DARK}), ('swords', 40, 96, 46, 30, '9aa3ad', {'edge': DARK})),
        ready('Ocean', 'Ocean', 'waves', '1b2a4a', '2f7de1', 4, 'waves', 'f2ece4', ('fish', 34, 40, 36, 26, 'ff9f43', {**r, 'edge': DARK}), ('fish', 50, 74, 24, 18, 'ffd166', {**r, 'fx': 1, 'edge': DARK}), ('circle', 62, 26, 7, 7, 'f2ece4', {'fade': 2}), ('circle', 66, 16, 5, 5, 'f2ece4', {'fade': 2})),
        ready('Kot gamer', 'Gamer cat', 'halftone', '2a2a33', 'ff9f43', 3, 'dashed', 'ff9f43', ('cat', 40, 44, 48, 48, 'ff9f43', {**r, 'edge': DARK}), ('gamepad', 40, 90, 44, 32, 'f2ece4', {**r, 'edge': DARK})),
        ready('Anioł', 'Angel', 'glow', '2f7de1', 'f2ece4', 3, 'thin', 'f5c542', ('wings', 40, 60, 74, 52, 'f2ece4', {**r, 'edge': GLOW}), ('ring', 40, 26, 30, 12, 'f5c542', {'edge': GLOW}), ('heart', 40, 62, 20, 20, 'e0402f', r)),
    ]


def main():
    data = {
        'width': 512, 'height': 256, 'maxLayers': 16,
        'sin': [round(math.sin(math.radians(a)) * 1024) for a in range(91)],
        'patterns': [{'id': i, 'name': pl, 'nameEn': en} for i, pl, en in PATTERNS],
        'frames': [{'id': i, 'name': pl, 'nameEn': en} for i, pl, en in FRAMES],
        'groups': [{'id': i, 'name': pl, 'nameEn': en} for i, pl, en in GROUPS],
        'shapes': [{'id': i, 'name': pl, 'nameEn': en, 'group': g, 'mask': ''.join(mask(fn, fit))} for i, pl, en, g, fn, fit in SHAPES],
        'swatches': SWATCHES,
        'ready': ready_ones(),
    }
    ids = [s['id'] for s in data['shapes']]
    assert len(set(ids)) == len(ids) and len({s['name'] for s in data['shapes']}) == len(ids)
    text = json.dumps(data, ensure_ascii=False, separators=(',', ':'))
    with open(MOD, 'w', encoding='utf-8') as f:
        f.write(text + '\n')
    with open(LAUNCHER, 'w', encoding='utf-8') as f:
        f.write("'use strict';\n/* Generated by hammer-client/tools/gen_capedesign2.py – what a cape of layers is made of. Do not edit by hand. */\n(function (data) {\n  if (typeof module === 'object' && module.exports) module.exports = data;\n  if (typeof window === 'object') window.HS_CAPE_DESIGN2_DATA = data;\n})(" + text + ');\n')
    print(f'{len(PATTERNS)} patterns, {len(FRAMES)} frames, {len(ids)} shapes, {len(data["ready"])} ready – {len(text) // 1024} KB')
    if '--sheet' in sys.argv:
        cols = 12
        rows = -(-len(ids) // cols)
        im = Image.new('RGB', (cols * 104, rows * 116), (24, 20, 18))
        d = ImageDraw.Draw(im)
        for k, s in enumerate(data['shapes']):
            m = Image.new('L', (N, N))
            m.putdata([255 if int(s['mask'][y * 12:y * 12 + 12], 16) >> (N - 1 - x) & 1 else 0 for y in range(N) for x in range(N)])
            im.paste((255, 180, 90), (k % cols * 104 + 4, k // cols * 116 + 4), m.resize((96, 96), Image.NEAREST))
            d.text((k % cols * 104 + 4, k // cols * 116 + 102), f'{k} {s["id"]}', fill=(200, 200, 200))
        im.save(sys.argv[sys.argv.index('--sheet') + 1])


if __name__ == '__main__':
    main()
