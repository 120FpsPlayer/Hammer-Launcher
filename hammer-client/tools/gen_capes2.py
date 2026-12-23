#!/usr/bin/env python3
"""More Hammer capes (23 December): still ones with a picture of their own (STILL, drawn into the game by gen_capes.py)
and moving ones (MOVING, by gen_cosmetics.py).

Every still cape is painted in units (the outside of a cape is 40 × 64 units) on a canvas eight times that size and
scaled down to 80 × 128 pixels, so its edges are smooth like the logo's; the same picture goes onto both elytra wings.
Run gen_capes.py and gen_cosmetics.py, not this file; `python3 tools/gen_capes2.py --sheet out.png [ids…]` only draws
a sheet to look at. Everything here is our own drawing – no pictures or characters of other games.
"""
import math
import os
import random
import sys

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

W, H = 40, 64  # units of the outside face
K = 8  # canvas pixels per unit


def mix(a, b, t):
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))


class Art:
    """A canvas in units with the few brushes the capes need."""

    def __init__(self, seed='', w=W, h=H, k=K):
        self.w, self.h, self.k = w, h, k
        self.im = Image.new('RGBA', (round(w * k), round(h * k)), (0, 0, 0, 255))
        self.rnd = random.Random(seed)

    # ── whole-canvas brushes ──
    def sky(self, *stops):
        """A vertical gradient: (position 0…1, colour) stops."""
        n = self.im.height
        ys = np.linspace(0, 1, n)
        pos = [s[0] for s in stops]
        rows = np.stack([np.interp(ys, pos, [s[1][c] for s in stops]) for c in range(3)], 1)
        a = np.repeat(rows[:, None, :], self.im.width, 1)
        self.im = Image.fromarray(np.dstack([a, np.full(a.shape[:2], 255.0)]).round().astype(np.uint8), 'RGBA')
        return self

    def shade(self, fn):
        """fn(x, y, rgb) over the whole canvas in units, with numpy arrays → rgb arrays."""
        a = np.asarray(self.im).astype(float)
        yy, xx = np.mgrid[0:self.im.height, 0:self.im.width]
        rgb = fn((xx + 0.5) / self.k, (yy + 0.5) / self.k, a[:, :, :3])
        self.im = Image.fromarray(np.dstack([np.clip(rgb, 0, 255), np.full(rgb.shape[:2], 255.0)]).round().astype(np.uint8), 'RGBA')
        return self

    def layer(self):
        return Image.new('RGBA', self.im.size, (0, 0, 0, 0))

    def put(self, layer, blur=0, alpha=1.0):
        if blur:
            layer = layer.filter(ImageFilter.GaussianBlur(blur * self.k))
        if alpha < 1:
            layer.putalpha(layer.getchannel('A').point(lambda v: round(v * alpha)))
        self.im.alpha_composite(layer)
        return self

    # ── shapes (units) ──
    def _pts(self, pts):
        return [(x * self.k, y * self.k) for x, y in pts]

    def _brush(self, on, *colours):
        """Where to draw: the layer asked for, the picture – or, for a see-through colour on it, a layer laid over it after."""
        if on is None and any(c and len(c) == 4 and c[3] < 255 for c in colours):
            lay = self.layer()
            return ImageDraw.Draw(lay), lambda: self.im.alpha_composite(lay)
        return ImageDraw.Draw(self.im if on is None else on), lambda: None

    def poly(self, pts, fill, on=None, line=None, width=0):
        d, done = self._brush(on, fill, line)
        d.polygon(self._pts(pts), fill=_c(fill))
        if line:
            d.line(self._pts(list(pts) + [pts[0]]), fill=_c(line), width=max(1, round(width * self.k)), joint='curve')
        done()
        return self

    def line(self, pts, fill, width=0.5, on=None):
        d, done = self._brush(on, fill)
        p = self._pts(pts)
        r = width * self.k / 2
        d.line(p, fill=_c(fill), width=max(1, round(r * 2)), joint='curve')
        for x, y in (p[0], p[-1]):
            d.ellipse((x - r, y - r, x + r, y + r), fill=_c(fill))
        done()
        return self

    def ell(self, cx, cy, rx, ry=None, fill=None, on=None, line=None, width=0.4):
        ry = rx if ry is None else ry
        k = self.k
        d, done = self._brush(on, fill, line)
        d.ellipse(((cx - rx) * k, (cy - ry) * k, (cx + rx) * k, (cy + ry) * k), fill=_c(fill) if fill else None, outline=_c(line) if line else None, width=max(1, round(width * k)))
        done()
        return self

    def rect(self, x0, y0, x1, y1, fill, on=None, r=0):
        k = self.k
        if x1 <= x0 or y1 <= y0:
            return self
        d, done = self._brush(on, fill)
        box = (x0 * k, y0 * k, max(x0 * k, x1 * k - 1), max(y0 * k, y1 * k - 1))
        if r:
            d.rounded_rectangle(box, radius=r * k, fill=_c(fill))
        else:
            d.rectangle(box, fill=_c(fill))
        done()
        return self

    def glow(self, cx, cy, r, color, alpha=0.8):
        """Light added round a point – brightens, never covers."""
        yy, xx = np.mgrid[0:self.im.height, 0:self.im.width]
        d = np.hypot((xx + 0.5) / self.k - cx, (yy + 0.5) / self.k - cy) / r
        v = np.clip(1 - d, 0, 1) ** 2 * alpha
        a = np.asarray(self.im).astype(float)
        a[:, :, :3] = 255 - (255 - a[:, :, :3]) * (1 - v[:, :, None] * np.array(color) / 255)
        self.im = Image.fromarray(np.clip(a, 0, 255).round().astype(np.uint8), 'RGBA')
        return self

    def stars(self, n, y0=0, y1=H, color=(255, 255, 255), big=0.12):
        for _ in range(n):
            x, y, s = self.rnd.uniform(1, self.w - 1), self.rnd.uniform(y0, y1), self.rnd.uniform(0.16, 0.34)
            if self.rnd.random() < big:
                for dx, dy in ((1.3, 0), (0, 1.3)):
                    self.line([(x - dx, y - dy), (x + dx, y + dy)], (*color, 230), 0.22)
                s = 0.42
            self.ell(x, y, s, fill=(*color, self.rnd.randrange(130, 255)))
        return self

    def ridge(self, base, amp, fill, rough=0.5, seed=0, step=1.0, peaks=None, on=None):
        """A mountain ridge from side to side: midpoint noise round `base` – or through given peaks [(x, y)…]."""
        pts = peaks or _midpoint(random.Random(f'ridge{seed}'), base, amp, rough, self.w, step)
        self.poly([(-1, self.h + 1), *pts, (self.w + 1, self.h + 1)], fill, on=on)
        return pts

    def fir(self, x, y, h, fill, on=None):
        """A fir tree standing at (x, y)."""
        w = h * 0.46
        for i in range(4):
            t = y - h + h * 0.22 * i
            ww = w * (0.34 + 0.22 * i) / 2 * 1.5
            self.poly([(x, t), (x - ww, t + h * 0.34), (x + ww, t + h * 0.34)], fill, on=on)
        self.rect(x - h * 0.03, y - h * 0.12, x + h * 0.03, y + h * 0.04, fill, on=on)
        return self

    def hammer(self, width, cx, cy, tint=None, glow=None, alpha=1.0):
        """The logo's hammer `width` units wide, its middle at (cx, cy)."""
        import gen_capes
        mark = gen_capes.logo(round(width * self.k), tint)
        x, y = round(cx * self.k - mark.width / 2), round(cy * self.k - mark.height / 2)
        if glow:
            lay = self.layer()
            halo = Image.new('RGBA', mark.size, (*glow, 255))
            halo.putalpha(mark.getchannel('A'))
            lay.paste(halo, (x, y), halo)
            self.put(lay, blur=1.1, alpha=0.9)
        lay = self.layer()
        lay.paste(mark, (x, y), mark)
        return self.put(lay, alpha=alpha)


def _c(c):
    return tuple(c) if len(c) == 4 else (*c, 255)


def _midpoint(rnd, base, amp, rough, w, step):
    pts = [(-2.0, base + rnd.uniform(-amp, amp)), (w + 2.0, base + rnd.uniform(-amp, amp))]
    a = amp
    while pts[1][0] - pts[0][0] > step:
        out = [pts[0]]
        for p, q in zip(pts, pts[1:]):
            out += [((p[0] + q[0]) / 2, (p[1] + q[1]) / 2 + rnd.uniform(-a, a)), q]
        pts = out
        a *= rough
    return pts


def rot(pts, ang, cx=0.0, cy=0.0):
    s, c = math.sin(ang), math.cos(ang)
    return [(cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c) for x, y in pts]


def star_pts(cx, cy, r, r2=None, n=5, a0=-math.pi / 2):
    r2 = r * 0.42 if r2 is None else r2
    return [(cx + (r if i % 2 == 0 else r2) * math.cos(a0 + math.pi * i / n), cy + (r if i % 2 == 0 else r2) * math.sin(a0 + math.pi * i / n)) for i in range(2 * n)]


def heart_pts(cx, cy, s, n=40):
    return [(cx + s * 16 * math.sin(t) ** 3 / 17, cy - s * (13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)) / 17) for t in (2 * math.pi * i / n for i in range(n))]


def bezier(p0, p1, p2, p3, n=24):
    out = []
    for i in range(n + 1):
        t = i / n
        a, b, c, d = (1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3
        out.append((a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]))
    return out


def fbm(seed, w, h, cells, octaves=4):
    """Smooth noise 0…1 of w × h samples."""
    rng = np.random.default_rng(seed)
    out = np.zeros((h, w))
    amp, total = 1.0, 0.0
    for o in range(octaves):
        cy, cx = max(2, round(cells * h / w * 2 ** o)), max(2, round(cells * 2 ** o))
        g = Image.fromarray((rng.random((cy + 1, cx + 1)) * 255).astype(np.uint8), 'L').resize((w, h), Image.BICUBIC)
        out += np.asarray(g).astype(float) / 255 * amp
        total += amp
        amp *= 0.5
    return out / total


# ───────────────────────────── the still capes ─────────────────────────────

def redsun(a):
    """A red sun behind a snow-capped mountain, stylised waves below and a branch in blossom."""
    a.sky((0, (250, 226, 190)), (0.5, (246, 190, 148)), (1, (226, 126, 104)))
    a.ell(20, 23, 14.2, fill=(206, 30, 36))
    a.ell(20, 23, 13.2, fill=(222, 42, 42))
    a.poly([(-1, 47), (6, 41), (12.5, 30.5), (16.6, 24.4), (19, 23.6), (21.6, 24), (24.2, 24.8), (28.4, 31.2), (34.6, 40.6), (41, 46), (41, 66), (-1, 66)], (60, 66, 108))
    a.poly([(12.5, 30.5), (16.6, 24.4), (19, 23.6), (21.6, 24), (24.2, 24.8), (28.4, 31.2), (26.4, 33.6), (24.2, 30.8), (22, 34.6), (19.8, 31.2), (17.4, 35), (15.6, 31.4), (13.8, 33.2)], (250, 246, 240))
    a.poly([(24.2, 24.8), (28.4, 31.2), (26.4, 33.6), (24.2, 30.8), (23, 26)], (214, 214, 226))
    for i, (y, c) in enumerate(((46, (34, 74, 118)), (51.4, (28, 60, 102)), (56.8, (22, 46, 84)), (62, (16, 34, 64)))):
        off = 0 if i % 2 else 4.4
        for n in range(-1, 6):
            cx = n * 8.8 + off
            for r, col in ((5.4, (244, 236, 222)), (4.8, c), (3.6, (244, 236, 222)), (3.05, c), (1.9, (244, 236, 222)), (1.4, c)):
                a.ell(cx, y + 2.4, r, fill=col)
        a.rect(-1, y + 4.6, 41, y + 9, c)
    a.line(bezier((41, 3), (33, 4), (28, 9), (17, 8.4)), (62, 34, 30), 1.0)
    a.line(bezier((31, 5.6), (27, 3.4), (23, 3.6), (20, 2.4)), (62, 34, 30), 0.6)
    for x, y, s in ((17, 8.2, 1.9), (22.4, 9.2, 1.5), (27, 6.8, 2.1), (20.2, 2.6, 1.6), (33.4, 4, 2.2), (24.6, 3.6, 1.2), (36.6, 7, 1.5), (12.2, 13.4, 0.9), (8, 19, 0.8), (30.6, 12, 0.8)):
        flower(a, x, y, s)


def flower(a, x, y, s, petal=(255, 196, 212), core=(222, 70, 110)):
    for i in range(5):
        t = -math.pi / 2 + 2 * math.pi * i / 5
        a.ell(x + math.cos(t) * s * 0.62, y + math.sin(t) * s * 0.62, s * 0.52, fill=petal)
    for i in range(5):
        t = -math.pi / 2 + 2 * math.pi * i / 5
        a.ell(x + math.cos(t) * s * 0.5, y + math.sin(t) * s * 0.5, s * 0.26, fill=mix(petal, (255, 255, 255), 0.55))
    a.ell(x, y, s * 0.26, fill=core)


def synthwave(a):
    """A striped sun over a neon grid, palms and mountains in the back."""
    a.sky((0, (18, 6, 48)), (0.34, (82, 16, 104)), (0.56, (240, 60, 130)), (0.6, (255, 140, 100)), (1, (30, 4, 50)))
    a.stars(34, 1, 22)
    a.glow(20, 27, 24, (255, 90, 160), 0.7)
    lay = a.layer()
    n = 40
    for i in range(n):  # the sun, from yellow to pink
        y0, y1 = 13 + 26 * i / n, 13 + 26 * (i + 1) / n
        half = math.sqrt(max(0, 13 ** 2 - ((y0 + y1) / 2 - 26) ** 2))
        a.rect(20 - half, y0, 20 + half, y1 + 0.1, mix((255, 236, 110), (255, 40, 130), i / n), on=lay)
    d = ImageDraw.Draw(lay)
    for i, y in enumerate((23.4, 26.4, 29.4, 32.2, 35)):
        d.rectangle((0, y * a.k, lay.width, (y + 0.5 + i * 0.32) * a.k), fill=(0, 0, 0, 0))
    a.put(lay)
    a.poly([(-1, 39), (4, 33), (8, 35.6), (13, 30.6), (17, 36), (21, 39.4)], (40, 10, 74), line=(120, 60, 255), width=0.35)
    a.poly([(20, 39.4), (26, 34.6), (30, 36.4), (35.4, 31.4), (41, 37), (41, 40)], (40, 10, 74), line=(120, 60, 255), width=0.35)
    a.rect(-1, 39, 41, 65, (20, 4, 44))
    lay = a.layer()
    for i in range(-14, 15):
        a.line([(20 + i * 1.5, 39), (20 + i * 9, 66)], (255, 60, 214), 0.32, on=lay)
    y, step = 39.2, 0.9
    while y < 66:
        a.line([(-1, y), (41, y)], (72, 226, 255), 0.32, on=lay)
        y, step = y + step, step * 1.34
    a.put(lay.copy(), blur=0.5, alpha=0.9)
    a.put(lay)
    for x, h, lean in ((5.5, 30, 1.6), (35, 25, -1.4)):
        palm(a, x, 48 + (30 - h) * 0.2, h, lean, (8, 2, 24))


def palm(a, x, y, h, lean, c):
    top = (x + lean * 2.4, y - h)
    a.line(bezier((x, y), (x - lean * 0.6, y - h * 0.4), (x + lean, y - h * 0.8), top), c, 0.95)
    for ang, ln in ((-2.9, 9), (-2.35, 8.4), (-1.75, 6.4), (-1.1, 7), (-0.55, 8.6), (0.0, 9), (0.4, 7), (2.75, 7)):
        tip = (top[0] + math.cos(ang) * ln, top[1] + math.sin(ang) * ln * 0.55 + ln * 0.42)
        mid = (top[0] + math.cos(ang) * ln * 0.55, top[1] + math.sin(ang) * ln * 0.75)
        up = bezier(top, mid, mid, tip, 14)
        lo = bezier(tip, (mid[0], mid[1] + 1.9), (mid[0], mid[1] + 1.6), top, 14)
        a.poly(up + lo, c)


def nightpeaks(a):
    """Layers of blue mountains under a full moon, a lake that mirrors it."""
    a.sky((0, (8, 12, 40)), (0.45, (30, 52, 110)), (0.7, (96, 120, 178)), (1, (40, 58, 110)))
    a.stars(60, 1, 30)
    a.glow(28, 13, 17, (170, 200, 255), 0.75)
    a.ell(28, 13, 5.6, fill=(246, 246, 232))
    for x, y, r in ((26.2, 11.6, 1.2), (29.8, 14.6, 1.5), (29.2, 10.4, 0.7), (26.4, 15.6, 0.7)):
        a.ell(x, y, r, fill=(222, 222, 206))
    a.poly([(-1, 34), (5, 27), (9, 30), (15, 20.6), (21, 29), (25, 25), (32, 33), (37, 28.6), (41, 32), (41, 60), (-1, 60)], (74, 98, 160))
    a.poly([(15, 20.6), (11.9, 25.4), (13.6, 26.6), (15, 25), (16.6, 27.2), (18.2, 25)], (232, 240, 255))
    a.poly([(5, 27), (3, 29.4), (5, 30.4), (7.2, 28.6)], (218, 230, 252))
    a.ridge(36, 3, (46, 66, 124), 0.55, seed='np1')
    a.ridge(41, 2.4, (28, 42, 88), 0.55, seed='np2')
    base = a.layer()
    for i in range(16):
        x = -1 + i * 2.8 + a.rnd.uniform(-0.8, 0.8)
        a.fir(x, 48.6, a.rnd.uniform(6, 10.5), (12, 20, 48), on=base)
    a.put(base)
    a.rect(-1, 48, 41, 65, (34, 52, 104))
    a.shade(lambda x, y, c: np.where((y > 48)[..., None], c + np.clip((y - 48) / 16, 0, 1)[..., None] * np.array([-14, -18, -30]), c))
    for i in range(12):
        y = 49.6 + i * 1.22
        w = 3.6 - i * 0.12 + a.rnd.uniform(-0.9, 0.9)
        x = 28 + a.rnd.uniform(-0.8, 0.8)
        a.line([(x - w, y), (x + w, y)], (238, 240, 226, 210 - i * 11), 0.42)
    for _ in range(20):
        y = a.rnd.uniform(49, 63)
        x = a.rnd.uniform(0, 38)
        a.line([(x, y), (x + a.rnd.uniform(1.4, 4.4), y)], (120, 150, 210, 110), 0.24)


def mistwood(a):
    """Firs in the fog, layer behind layer, with an antlered deer in the light between them."""
    a.sky((0, (18, 62, 60)), (0.4, (96, 158, 136)), (0.66, (208, 226, 184)), (1, (70, 120, 98)))
    a.glow(20, 34, 22, (255, 246, 196), 0.6)
    for i, (y, c, hh, n) in enumerate((((40), (120, 172, 148), 20, 9), (46, (74, 130, 112), 25, 8), (52, (38, 88, 78), 30, 6))):
        lay = a.layer()
        for j in range(n):
            x = (j + 0.5) * 40 / n + a.rnd.uniform(-1.6, 1.6)
            if i == 2 and 12 < x < 28:
                continue
            a.fir(x, y, hh * a.rnd.uniform(0.72, 1.05), c, on=lay)
        a.poly([(-1, y - 0.8), (41, y - 0.8), (41, 66), (-1, 66)], c, on=lay)
        a.put(lay)
        fog = a.layer()
        a.rect(-1, y - 1.5, 41, y + 5, (222, 236, 206, 120), on=fog)
        a.put(fog, blur=2.2, alpha=0.8)
    deer(a, 20, 52.6, (14, 40, 38))
    a.poly([(-1, 52), (8, 52.6), (20, 52.2), (32, 53), (41, 52.2), (41, 66), (-1, 66)], (18, 52, 48))
    for _ in range(70):
        x, h = a.rnd.uniform(-1, 41), a.rnd.uniform(1.2, 3.4)
        y = a.rnd.uniform(53, 65)
        a.line([(x, y), (x + a.rnd.uniform(-0.7, 0.7), y - h)], mix((18, 52, 48), (60, 116, 92), a.rnd.random()), 0.26)
    for _ in range(16):
        a.ell(a.rnd.uniform(4, 36), a.rnd.uniform(28, 60), a.rnd.uniform(0.18, 0.42), fill=(255, 244, 170, 230))


def deer(a, x, y, c):
    body = [(-5, -8.6), (-1, -9.4), (2.4, -9.6), (4, -12.6), (4.6, -15), (6.4, -16.2), (8.4, -14.8), (9.2, -13.8), (8.6, -13), (6.8, -13), (6, -10.4), (5.2, -7), (4.6, -5.4), (4.7, 0), (3.8, 0), (3.2, -5), (-1.6, -5), (-3.4, -4.4), (-3.2, 0), (-4.1, 0), (-5, -4.6), (-5.8, -6.8)]
    a.poly([(x + px, y + py) for px, py in body], c)
    a.line([(x - 2.4, y - 5.4), (x - 1.9, y)], c, 0.8)
    a.line([(x + 2.6, y - 5.4), (x + 2.2, y)], c, 0.8)
    for s, ln in ((-1, 1.0), (1, 0.9)):
        b = (x + 5.6 + s * 0.5, y - 16)
        tip = (b[0] + s * 3.4 * ln, b[1] - 7.4 * ln)
        a.line(bezier(b, (b[0] + s * 3.4, b[1] - 1.6), (b[0] + s * 4, b[1] - 4), tip), c, 0.5)
        for t, dx, dy in ((0.35, 0.2, -2.6), (0.6, 0.4, -2.4), (0.82, -1.4, -1.6)):
            p = bezier(b, (b[0] + s * 3.4, b[1] - 1.6), (b[0] + s * 4, b[1] - 4), tip)[round(t * 24)]
            a.line([p, (p[0] + s * dx, p[1] + dy)], c, 0.42)


def sakura(a):
    """A cherry tree in full blossom over a pink sky, petals on the wind."""
    a.sky((0, (255, 226, 236)), (0.6, (252, 180, 206)), (1, (222, 118, 162)))
    a.glow(30, 12, 20, (255, 255, 240), 0.8)
    a.ell(30, 13, 5, fill=(255, 250, 240))
    a.ridge(51, 1.6, (212, 116, 160), 0.5, seed='sk1')
    a.ridge(55.6, 1.2, (170, 74, 128), 0.5, seed='sk2')
    trunk = (70, 32, 50)
    a.poly(bezier((6, 66), (10, 54), (6, 46), (12, 36)) + bezier((14, 35), (10.6, 46), (15, 54), (14.6, 66)), trunk)
    for p, w in ((((12.8, 38), (15, 30), (23, 29), (28, 23)), 1.6), (((12.4, 38), (9, 30), (8, 22), (3, 17)), 1.4), (((13, 36), (14, 26), (17, 20), (16, 12)), 1.3), (((19, 30.2), (25, 32), (31, 32), (36, 29)), 1.0)):
        a.line(bezier(*p), trunk, w)
    clouds = ((27, 21, 8.4), (4, 16, 8), (16, 11, 8.8), (35, 28.6, 6.2), (11, 23, 6), (24, 12, 6.4), (20, 26, 4.6), (1, 25, 5.4), (32, 16.6, 5))
    for shade, n, dy in (((206, 78, 132), 24, 1.6), ((240, 128, 170), 26, 0.4), ((255, 178, 206), 24, -0.8), ((255, 222, 234), 14, -1.8)):
        for cx, cy, r in clouds:
            for _ in range(n):
                t, q = a.rnd.uniform(0, 2 * math.pi), math.sqrt(a.rnd.random()) * r
                a.ell(cx + math.cos(t) * q, cy + dy + math.sin(t) * q * 0.72, a.rnd.uniform(0.6, 1.25), fill=shade)
    for _ in range(34):
        x, y, s, t = a.rnd.uniform(1, 39), a.rnd.uniform(30, 63), a.rnd.uniform(0.5, 1.0), a.rnd.uniform(0, 3.1)
        a.poly(rot([(x - s, y), (x, y - s * 0.5), (x + s, y), (x, y + s * 0.5)], t, x, y), a.rnd.choice(((255, 236, 244), (255, 190, 214), (244, 132, 176))))


def planets(a):
    """A big ringed planet, its moons and a deep, dusty sky."""
    a.sky((0, (10, 8, 34)), (0.5, (36, 18, 78)), (1, (12, 10, 40)))
    n = fbm(11, a.im.width, a.im.height, 3)
    m = fbm(12, a.im.width, a.im.height, 4)
    a.shade(lambda x, y, c: c + (np.clip(n - 0.48, 0, 1) * 4)[..., None] * np.array([130, 40, 150]) + (np.clip(m - 0.52, 0, 1) * 4)[..., None] * np.array([10, 90, 150]))
    a.stars(90)
    cx, cy, r, tilt = 21, 27, 11.2, -0.38
    ring(a, cx, cy, r, tilt, back=True)
    globe(a, cx, cy, r, (255, 176, 92), (150, 52, 60), bands=7, seed=3)
    ring(a, cx, cy, r, tilt, back=False)
    globe(a, 8.4, 49.6, 5.4, (110, 226, 236), (20, 70, 140), bands=0, seed=5)
    globe(a, 32.6, 53, 3.2, (226, 214, 240), (92, 78, 128), bands=0, seed=8)
    globe(a, 33.4, 8.6, 2.2, (255, 130, 170), (110, 30, 90), bands=0, seed=9)
    for (x, y), ln in (((12, 8), 6), ((36, 40), 4.4)):
        for i in range(10):
            a.line([(x + ln * i / 10, y - ln * 0.5 * i / 10), (x + ln * (i + 1) / 10, y - ln * 0.5 * (i + 1) / 10)], (255, 255, 255, 230 - i * 22), 0.42 - i * 0.03)


def globe(a, cx, cy, r, light, dark, bands=0, seed=0):
    n = fbm(seed, a.im.width, a.im.height, 5)

    def fn(x, y, c):
        d = np.hypot(x - cx, y - cy) / r
        inside = np.clip((1 - d) * r * a.k, 0, 1)
        nz = np.sqrt(np.clip(1 - d * d, 0, 1))
        lit = np.clip(-0.58 * (x - cx) / r - 0.55 * (y - cy) / r + 0.6 * nz, 0, 1)
        tex = np.zeros_like(x)
        if bands:
            tex = 0.34 * np.sin(((y - cy) - 0.38 * (x - cx) + (n - 0.5) * 3.4) / r * bands * 2.1)
        else:
            tex = (n - 0.5) * 1.5
        t = np.clip(lit * 0.95 + 0.06 + tex * 0.4 * (0.35 + lit), 0, 1)[..., None]
        col = np.array(dark) * (0.34 + 0.66 * t) * (1 - t) + np.array(light) * t
        rim = np.clip(1 - np.abs(d - 0.97) * 22, 0, 1) * np.clip(lit * 1.6, 0, 1)
        col = col + rim[..., None] * 70
        return c * (1 - inside[..., None]) + col * inside[..., None]

    a.glow(cx, cy, r * 1.5, light, 0.22)
    a.shade(fn)


def ring(a, cx, cy, r, tilt, back):
    def fn(x, y, c):
        u = (x - cx) * math.cos(tilt) + (y - cy) * math.sin(tilt)
        v = -(x - cx) * math.sin(tilt) + (y - cy) * math.cos(tilt)
        q = np.hypot(u, v / 0.26) / r
        on = ((q > 1.28) & (q < 1.86) & ~((q > 1.55) & (q < 1.6))).astype(float) * ((v < 0) if back else (v >= 0))
        s = 0.62 + 0.38 * np.sin(q * 60)
        col = np.array([255, 220, 170]) * s[..., None] + np.array([60, 30, 40]) * (1 - s)[..., None]
        al = (on * 0.92)[..., None]
        return c * (1 - al) + col * al

    a.shade(fn)


def dragoneye(a):
    """A dragon's eye that opens among emerald scales."""
    a.sky((0, (10, 46, 34)), (1, (4, 22, 20)))
    for row in range(-1, 17):
        for col in range(-1, 9):
            x, y = col * 5.2 + (2.6 if row % 2 else 0), row * 4.2
            d = math.hypot(x - 20, (y - 30) * 0.8)
            t = max(0.0, 1 - d / 34)
            base = mix((8, 58, 44), (44, 190, 118), t * 0.8 + 0.1 * a.rnd.random())
            pts = [(x - 3, y - 2.2), (x + 3, y - 2.2), (x + 2.9, y + 1.2), (x + 1.5, y + 3.2), (x, y + 4.4), (x - 1.5, y + 3.2), (x - 2.9, y + 1.2)]
            a.poly(pts, mix(base, (0, 0, 0), 0.62))
            a.poly([(x + (px - x) * 0.84, y - 0.5 + (py - y) * 0.84) for px, py in pts], base)
            a.poly([(x - 1.9, y - 1.8), (x, y - 1.8), (x, y + 2.7), (x - 1.2, y + 1.7), (x - 1.9, y + 0.4)], mix(base, (190, 255, 214), 0.28))
    lid = bezier((2.4, 32), (9, 19.6), (30, 18.6), (38, 27)) + bezier((38, 27), (31, 43), (12, 44), (2.4, 32))
    big = [(20 + (x - 20) * 1.13, 31 + (y - 31) * 1.26) for x, y in lid]
    a.poly(big, (4, 24, 20))
    a.poly([(20 + (x - 20) * 1.06, 31 + (y - 31) * 1.12) for x, y in lid], (22, 104, 72))
    eye = a.layer()
    a.poly(lid, (255, 255, 255), on=eye)
    mask = eye.getchannel('A')
    inner = Art('eye')
    inner.sky((0, (120, 20, 6)), (1, (120, 20, 6)))
    rays = fbm(21, inner.im.width, inner.im.height, 10, 3)

    def iris(x, y, c):
        d = np.hypot(x - 21, (y - 31) * 1.0)
        an = np.arctan2(y - 31, x - 21)
        t = np.clip(1 - d / 15.5, 0, 1)
        streak = 0.5 + 0.5 * np.sin(an * 34 + rays * 9)
        t2 = np.clip(t * 1.25 + streak * 0.2 * (1 - t), 0, 1)[..., None]
        col = np.array([196, 40, 8]) * (1 - t2) + np.array([255, 224, 70]) * t2
        return col * (1 - np.clip((d - 11) / 9, 0, 0.6))[..., None]

    inner.shade(iris)
    inner.poly(bezier((21, 17), (24.4, 26), (24.4, 36), (21, 45)) + bezier((21, 45), (17.6, 36), (17.6, 26), (21, 17)), (16, 4, 4))
    inner.ell(16, 25.6, 2.1, 1.7, fill=(255, 255, 240, 235))
    inner.ell(26, 36.6, 0.9, 0.7, fill=(255, 250, 220, 190))
    a.im.paste(inner.im, (0, 0), mask)
    a.line(bezier((2.4, 32), (9, 19.6), (30, 18.6), (38, 27)), (4, 22, 18), 0.8)
    a.line(bezier((38, 27), (31, 43), (12, 44), (2.4, 32)), (6, 34, 26), 0.6)
    a.glow(21, 31, 20, (255, 150, 30), 0.3)
    for i in range(7):  # the brow of spikes
        x = 5 + i * 4.9
        y = 21.6 - 5.2 * math.sin((i + 0.6) / 7 * math.pi)
        a.poly([(x - 1.9, y + 2.4), (x + 0.4 + (i - 3) * 0.2, y - 4.6), (x + 1.9, y + 1.8)], (214, 190, 120), line=(70, 50, 26), width=0.3)


def ace(a):
    """The ace of spades – a playing card with gold leaves and our hammer in the spade."""
    a.sky((0, (250, 246, 234)), (1, (232, 222, 200)))
    a.rect(2.2, 2.2, 37.8, 61.8, (186, 142, 54), r=2.4)
    a.rect(2.8, 2.8, 37.2, 61.2, (252, 249, 240), r=2)

    def spade(cx, cy, s, c, on=None):
        up = heart_pts(cx, cy, s)
        a.poly([(x, 2 * cy - y) for x, y in up], c, on=on)
        a.poly([(cx - s * 0.1, cy + s * 0.1), (cx + s * 0.1, cy + s * 0.1), (cx + s * 0.5, cy + s * 1.06), (cx - s * 0.5, cy + s * 1.06)], c, on=on)

    black = (22, 20, 28)
    for r in range(5):
        for s in (-1, 1):
            t = 0.35 + r * 0.42
            x, y = 20 + s * (13.8 - r * 0.6), 32 + (r - 2) * 6.4
            leaf(a, x, y, 3.4, s * (0.9 - r * 0.45), (196, 152, 62))
    spade(20, 30.6, 11.4, (196, 152, 62))
    spade(20, 30.6, 10.6, black)
    a.hammer(11, 20, 31, glow=(255, 180, 60))
    for x, y, f in ((6.8, 7.4, 1), (33.2, 56.6, -1)):
        a.poly([(x - 2, y + 2.6 * f), (x - 0.5 * f - 0.0, y - 2.9 * f), (x + 0.5 * f, y - 2.9 * f), (x + 2, y + 2.6 * f), (x + 1.1, y + 2.6 * f), (x + 0.62, y + 1.0 * f), (x - 0.62, y + 1.0 * f), (x - 1.1, y + 2.6 * f)], black)
        a.poly([(x - 0.42, y + 0.2 * f), (x, y - 1.7 * f), (x + 0.42, y + 0.2 * f)], (252, 249, 240))
        if f > 0:
            spade(x, y + 6, 1.9, black)
        else:
            up = heart_pts(x, y - 6, 1.9)
            a.poly(up, black)
            a.poly([(x - 0.2, y - 6), (x + 0.2, y - 6), (x + 0.95, y - 8), (x - 0.95, y - 8)], black)


def leaf(a, x, y, ln, ang, c):
    pts = bezier((0, 0), (ln * 0.3, -ln * 0.36), (ln * 0.75, -ln * 0.3), (ln, 0)) + bezier((ln, 0), (ln * 0.75, ln * 0.3), (ln * 0.3, ln * 0.36), (0, 0))
    a.poly([(x + px - ln / 2, y + py) for px, py in rot(pts, ang, ln / 2, 0)], c)


def crest(a):
    """A knight's coat of arms: a quartered shield, a crown above and two swords behind."""
    a.sky((0, (22, 34, 84)), (1, (10, 14, 44)))
    for i in range(-3, 9):  # a faint damask of diamonds
        for j in range(-1, 12):
            x, y = i * 6 + (3 if j % 2 else 0), j * 6
            a.poly([(x, y - 2), (x + 1.5, y), (x, y + 2), (x - 1.5, y)], (32, 48, 108))
    for s in (-1, 1):
        sword(a, 20 - s * 15, 55, 20 + s * 13.6, 13, 1.0)
    sh = [(8.5, 19)] + bezier((8.5, 19), (8, 38), (12, 45), (20, 50.6)) + bezier((20, 50.6), (28, 45), (32, 38), (31.5, 19))
    a.poly([(20 + (x - 20) * 1.14, 34 + (y - 34) * 1.1) for x, y in sh], (120, 82, 20))
    a.poly([(20 + (x - 20) * 1.1, 34 + (y - 34) * 1.07) for x, y in sh], (240, 192, 80))
    mask = a.layer()
    a.poly(sh, (255, 255, 255), on=mask)
    q = a.layer()
    a.rect(0, 0, 20, 33, (178, 24, 34), on=q)
    a.rect(20, 0, 40, 33, (238, 234, 222), on=q)
    a.rect(0, 33, 20, 64, (238, 234, 222), on=q)
    a.rect(20, 33, 40, 64, (178, 24, 34), on=q)
    a.im.paste(q, (0, 0), mask.getchannel('A'))
    a.line([(20, 19), (20, 50.4)], (240, 192, 80), 0.9)
    a.line([(8.6, 33), (31.4, 33)], (240, 192, 80), 0.9)
    a.poly(star_pts(14, 26.4, 3.9), (250, 206, 92))
    a.poly(star_pts(25.4, 40, 3.7), (250, 206, 92))
    for cx, cy in ((26, 26.2), (14.6, 39.8)):
        fleur(a, cx, cy, 4.2, (24, 40, 104))
    a.shade(lambda x, y, c: np.where(((np.abs(x - 14) < 3.6) & (y > 19.6) & (y < 45))[..., None], c + 9, c))
    crown(a, 20, 12.6, 9.6)


def sword(a, x0, y0, x1, y1, w):
    """From the pommel (x0, y0) to the tip (x1, y1)."""
    dx, dy = x1 - x0, y1 - y0
    ln = math.hypot(dx, dy)
    ux, uy = dx / ln, dy / ln
    p = lambda t, s: (x0 + ux * t - uy * s, y0 + uy * t + ux * s)
    a.poly([p(9, -w), p(ln - 3, -w), p(ln, 0), p(ln - 3, w), p(9, w)], (226, 232, 242))
    a.poly([p(9, 0), p(ln - 3, 0), p(ln, 0), p(ln - 3, w), p(9, w)], (160, 172, 196))
    a.poly([p(8, -4.2), p(9.4, -4.2), p(9.4, 4.2), p(8, 4.2)], (226, 172, 62))
    a.line([p(1.6, 0), p(8, 0)], (98, 52, 28), 1.5)
    a.ell(*p(1, 0), 1.3, fill=(240, 192, 80))


def crown(a, cx, cy, w):
    h = w * 0.72
    base = [(cx - w, cy + h * 0.55), (cx - w * 1.06, cy - h * 0.38), (cx - w * 0.52, cy + h * 0.08), (cx, cy - h * 0.86), (cx + w * 0.52, cy + h * 0.08), (cx + w * 1.06, cy - h * 0.38), (cx + w, cy + h * 0.55)]
    a.poly(base, (244, 190, 66), line=(118, 72, 14), width=0.45)
    a.rect(cx - w, cy + h * 0.34, cx + w, cy + h * 0.72, (255, 222, 120))
    for x, y, c in ((cx - w * 1.06, cy - h * 0.44, (255, 236, 160)), (cx, cy - h * 0.94, (255, 236, 160)), (cx + w * 1.06, cy - h * 0.44, (255, 236, 160))):
        a.ell(x, y, w * 0.13, fill=c)
    for i, c in enumerate(((210, 34, 52), (60, 130, 230), (210, 34, 52), (60, 200, 130), (210, 34, 52))):
        a.ell(cx - w * 0.72 + i * w * 0.36, cy + h * 0.53, w * 0.09, fill=c)


def fleur(a, cx, cy, s, c):
    a.poly(bezier((cx, cy - s), (cx + s * 0.55, cy - s * 0.4), (cx + s * 0.3, cy + s * 0.2), (cx, cy + s * 0.5)) + bezier((cx, cy + s * 0.5), (cx - s * 0.3, cy + s * 0.2), (cx - s * 0.55, cy - s * 0.4), (cx, cy - s)), c)
    for m in (-1, 1):
        a.line(bezier((cx + m * s * 0.12, cy + s * 0.4), (cx + m * s * 0.3, cy - s * 0.3), (cx + m * s * 0.95, cy - s * 0.7), (cx + m * s * 0.86, cy + s * 0.12)), c, s * 0.22)
    a.rect(cx - s * 0.55, cy + s * 0.32, cx + s * 0.55, cy + s * 0.52, c)
    a.poly([(cx - s * 0.12, cy + s * 0.5), (cx + s * 0.12, cy + s * 0.5), (cx + s * 0.3, cy + s), (cx - s * 0.3, cy + s)], c)


def pirate(a):
    """A black flag with a skull and crossed sabres; the hem is torn."""
    a.sky((0, (44, 42, 50)), (0.6, (24, 22, 28)), (1, (14, 12, 18)))
    n = fbm(31, a.im.width, a.im.height, 4)
    a.shade(lambda x, y, c: c + ((n - 0.5) * 34 + 7 * np.sin(x * 0.42 + y * 0.05 + n * 3))[..., None])
    for s in (-1, 1):
        blade = bezier((20 + s * 13.5, 16.6), (20 + s * 11.6, 32), (20 - s * 0.6, 43), (20 - s * 10.4, 47.4))
        back = bezier((20 - s * 9.6, 49), (20 + s * 2.6, 45), (20 + s * 14.6, 34), (20 + s * 13.5, 16.6))
        a.poly(blade + back, (206, 212, 222), line=(80, 84, 98), width=0.25)
        a.line([(20 - s * 10.6, 45.6), (20 - s * 8.2, 50.6)], (224, 170, 60), 1.3)
        a.line([(20 - s * 9.9, 48.2), (20 - s * 14.4, 50.6)], (110, 58, 30), 1.7)
        a.ell(20 - s * 14.9, 50.9, 1.2, fill=(224, 170, 60))
    skull(a, 20, 27.4, 9.4)
    a.rect(9.8, 16.6, 30.2, 20.6, (176, 26, 34))  # the bandana
    a.poly(bezier((10, 20.4), (10.6, 12.6), (29.4, 12.6), (30, 20.4)), (196, 32, 40))
    a.line(bezier((10, 20.4), (16, 18.6), (24, 18.6), (30, 20.4)), (120, 12, 22), 0.6)
    for x, y in ((14, 16.4), (18, 14.9), (22.4, 14.9), (26.4, 16.6), (20, 17.6), (16.2, 18.3), (24.4, 18.3)):
        a.ell(x, y, 0.55, fill=(248, 236, 226))
    a.poly([(30, 19), (35.4, 16.6), (34.4, 20), (36.4, 23), (30.2, 21)], (176, 26, 34))
    torn = [(-1, 66), (-1, 59)]
    x = -1.0
    while x < 41:
        torn.append((x, 59.4 + a.rnd.uniform(-1.2, 3)))
        x += a.rnd.uniform(1.2, 2.8)
    a.poly(torn + [(41, 59), (41, 66)], (92, 14, 20))


def skull(a, cx, cy, s, bone=(240, 234, 218)):
    dark = (22, 18, 24)
    a.ell(cx, cy - s * 0.12, s, s * 0.9, fill=mix(bone, (90, 78, 80), 0.5))
    a.ell(cx - s * 0.04, cy - s * 0.18, s * 0.95, s * 0.86, fill=bone)
    a.rect(cx - s * 0.56, cy + s * 0.42, cx + s * 0.56, cy + s * 1.16, mix(bone, (90, 78, 80), 0.24), r=s * 0.16)
    a.rect(cx - s * 0.54, cy + s * 0.36, cx + s * 0.5, cy + s * 1.08, bone, r=s * 0.16)
    for m in (-1, 1):
        a.ell(cx + m * s * 0.4, cy + s * 0.08, s * 0.29, s * 0.31, fill=dark)
    a.poly([(cx, cy + s * 0.32), (cx + s * 0.14, cy + s * 0.6), (cx - s * 0.14, cy + s * 0.6)], dark)
    for i in range(-2, 3):
        a.line([(cx + i * s * 0.2, cy + s * 0.76), (cx + i * s * 0.2, cy + s * 1.06)], dark, s * 0.05)


def whitered(a):
    """The white and red flag waving, with a golden hammer."""
    a.sky((0, (250, 250, 252)), (0.497, (244, 244, 248)), (0.503, (222, 20, 50)), (1, (196, 10, 40)))
    a.shade(lambda x, y, c: np.where((y + 1.5 * np.sin(x * 0.2 + 0.6) < 32)[..., None], np.array([248.0, 248, 251]), np.array([220.0, 20, 52])))
    a.shade(lambda x, y, c: c * (0.88 + 0.12 * np.sin(x * 0.34 + 0.07 * y + 0.9 * np.sin(y * 0.09)) - 0.06 * np.cos(x * 0.74 + y * 0.05))[..., None])
    lay = a.layer()
    a.ell(20, 32, 12.4, fill=(40, 10, 16, 150), on=lay)
    a.put(lay, blur=1.6)
    a.ell(20, 32, 11.6, fill=(250, 206, 96))
    a.ell(20, 32, 10.6, fill=(30, 18, 24))
    a.ell(20, 32, 9.9, line=(250, 206, 96), width=0.3)
    a.hammer(13.4, 20, 32, glow=(255, 176, 50))
    for i in range(24):
        t = 2 * math.pi * i / 24
        a.ell(20 + math.cos(t) * 11.1, 32 + math.sin(t) * 11.1, 0.26, fill=(120, 74, 16))


def circuit(a):
    """A circuit board: tracks of light run from a chip with our hammer."""
    a.sky((0, (4, 26, 34)), (1, (3, 14, 24)))
    lay = a.layer()
    cyan, green = (60, 240, 226), (90, 255, 150)
    pads = []
    for i in range(7):
        for s in (-1, 1):
            y = 24.6 + i * 2.4
            x0 = 20 + s * 8.4
            x1 = 20 + s * (10.4 + (i % 3) * 2.2)
            y1 = y + (i - 3) * (3.1 + (i % 2) * 1.4)
            x2 = 20 + s * (17.2 + (i % 2) * 1.6)
            pts = [(x0, y), (x1, y), (x1 + s * min(abs(y1 - y), 4), y1), (x2, y1)] if abs(y1 - y) > 0.1 else [(x0, y), (x2, y)]
            a.line(pts, cyan if (i + (s > 0)) % 2 else green, 0.5, on=lay)
            pads.append((x2, y1))
    for i in range(6):
        for s in (-1, 1):
            x = 14 + i * 2.4
            y0 = 32 + s * 8.4
            y1 = 32 + s * (12 + (i % 3) * 3)
            x1 = x + (i - 2.5) * 2.4
            y2 = 32 + s * (24 + (i % 2) * 4)
            a.line([(x, y0), (x, y1), (x1, y1 + s * abs(x1 - x)), (x1, y2)], green if (i + (s > 0)) % 2 else cyan, 0.5, on=lay)
            pads.append((x1, y2))
    for x, y in pads:
        a.ell(x, y, 1.0, fill=(200, 255, 240), on=lay)
        a.ell(x, y, 0.45, fill=(6, 40, 46), on=lay)
    a.put(lay.copy(), blur=0.9, alpha=0.9)
    a.put(lay)
    a.rect(10.8, 22.8, 29.2, 41.2, (150, 190, 200), r=1)
    a.rect(11.6, 23.6, 28.4, 40.4, (16, 26, 36), r=0.8)
    a.rect(12.6, 24.6, 27.4, 39.4, (24, 40, 52), r=0.6)
    a.hammer(11.6, 20, 32, glow=(80, 255, 230))
    for _ in range(40):
        x, y = a.rnd.uniform(1, 38), a.rnd.choice((a.rnd.uniform(1, 9), a.rnd.uniform(55, 62)))
        a.rect(x, y, x + a.rnd.uniform(0.4, 1.6), y + 0.4, (30, 92, 100))


def camo(a):
    """Forest camouflage with stitched edges and a stencilled hammer."""
    a.sky((0, (92, 98, 60)), (1, (84, 90, 54)))
    layers = [(fbm(s, a.im.width, a.im.height, c, 2), t, col) for s, c, t, col in ((41, 4, 0.52, (58, 70, 38)), (42, 4, 0.56, (128, 112, 74)), (43, 5, 0.58, (34, 40, 26)))]

    def fn(x, y, c):
        for n, t, col in layers:
            c = np.where((n > t)[..., None], np.array(col, float), c)
        return c

    a.shade(fn)
    n = fbm(45, a.im.width, a.im.height, 40, 1)
    a.shade(lambda x, y, c: c + ((n - 0.5) * 16 + 3 * np.sin(x * 9) + 3 * np.sin(y * 9))[..., None])
    a.hammer(22, 20, 30, tint=(18, 20, 14), alpha=0.92)
    for y in np.arange(3.6, 61, 2.0):
        for x in (3.4, 36.6):
            a.line([(x, y), (x, y + 1.0)], (196, 186, 140), 0.34)
    for x in np.arange(4.2, 36, 2.0):
        for y in (3.0, 61.0):
            a.line([(x, y), (x + 1.0, y)], (196, 186, 140), 0.34)


def honey(a):
    """Honeycomb with honey running down it and a busy bee."""
    a.sky((0, (255, 190, 40)), (1, (206, 110, 10)))
    r = 4.4
    for row in range(-1, 12):
        for col in range(-1, 7):
            cx, cy = col * r * 1.732 + (r * 0.866 if row % 2 else 0), row * r * 1.5
            t = a.rnd.random()
            hexa = lambda q: [(cx + q * math.sin(math.pi / 3 * i), cy + q * math.cos(math.pi / 3 * i)) for i in range(6)]
            a.poly(hexa(r), (150, 78, 6))
            a.poly(hexa(r * 0.88), mix((226, 128, 12), (255, 206, 70), t))
            a.poly(hexa(r * 0.66), mix((240, 150, 22), (255, 224, 110), t))
            a.line([(cx - r * 0.42, cy - r * 0.16), (cx - r * 0.12, cy - r * 0.42)], (255, 246, 196, 210), 0.42)
    drip = [(-1, -1), (-1, 9)]
    for x, d in ((0, 9), (3, 17), (6.4, 10), (10, 25), (14, 12), (17.6, 9.4), (21.4, 19), (25, 11), (29, 15), (32.4, 10), (36.4, 29), (40.4, 12)):
        drip.append((x, d))
    path = [(-1, -1)]
    for (x0, y0), (x1, y1) in zip(drip[1:], drip[2:]):
        path += bezier((x0, y0), ((x0 + x1) / 2, y0), ((x0 + x1) / 2, y1), (x1, y1), 10)
    path.append((41, -1))
    a.poly([(x + 0.5, y + 0.9) for x, y in path], (120, 56, 4, 150))
    a.poly(path, (236, 140, 14))
    a.poly([(x, y - 1.6 if y > 0 else y) for x, y in path], (255, 186, 44))
    a.line(bezier((2, 3), (12, 5.4), (26, 1.6), (38, 4.4)), (255, 236, 170), 0.9)
    for x, y in ((10, 21), (21.4, 15.4), (36.4, 24.6), (3, 13)):
        a.line([(x - 0.6, y - 3), (x - 0.6, y)], (255, 240, 190), 0.6)
    bx, by = 21, 43  # the bee
    for s, ang in ((1, -0.7), (0.86, -0.2)):
        a.poly(rot([(bx + px * s, by - 4 + py * s) for px, py in bezier((0, 0), (-3.4, -4), (-1.6, -9), (2.6, -8.6)) + bezier((2.6, -8.6), (5, -7), (3, -2), (0, 0))], ang, bx, by - 4), (236, 248, 255, 225), line=(120, 140, 160), width=0.25)
    a.ell(bx, by, 7.4, 5.2, fill=(60, 34, 8))
    a.ell(bx, by, 6.9, 4.7, fill=(255, 206, 52))
    for x, w in ((-2.6, 1.7), (1.4, 1.7), (4.9, 1.1)):
        hh = 4.7 * math.sqrt(max(0, 1 - ((x) / 6.9) ** 2))
        a.rect(bx + x - w / 2, by - hh, bx + x + w / 2, by + hh, (48, 28, 10))
    a.ell(bx - 7.2, by - 0.8, 3.5, fill=(60, 34, 8))
    a.ell(bx - 8.4, by - 1.4, 1.1, fill=(255, 255, 255))
    a.ell(bx - 8.7, by - 1.3, 0.55, fill=(20, 12, 6))
    a.line(bezier((bx - 8.4, by - 4), (bx - 9, by - 7), (bx - 11, by - 7.6), (bx - 12, by - 6.6)), (60, 34, 8), 0.45)
    a.line(bezier((bx - 6.6, by - 4), (bx - 6.6, by - 7.4), (bx - 8, by - 8.8), (bx - 9.4, by - 8.6)), (60, 34, 8), 0.45)
    a.poly([(bx + 6.8, by - 0.9), (bx + 9.4, by + 0.2), (bx + 6.8, by + 1.1)], (48, 28, 10))


def watermelon(a):
    """A slice of watermelon: rind, a bite and seeds."""
    a.sky((0, (255, 92, 104)), (1, (236, 46, 74)))
    n = fbm(51, a.im.width, a.im.height, 10, 3)
    a.shade(lambda x, y, c: c + ((n - 0.5) * 44)[..., None] * np.array([1, 1.4, 1.2]))
    a.shade(lambda x, y, c: np.where((y + 0.012 * (x - 20) ** 2 > 50.6)[..., None], np.array([255.0, 214, 200]), c))
    a.shade(lambda x, y, c: np.where((y + 0.012 * (x - 20) ** 2 > 52)[..., None], np.array([226.0, 246, 190]), c))
    st = fbm(52, a.im.width, a.im.height, 8, 2)
    a.shade(lambda x, y, c: np.where((y + 0.012 * (x - 20) ** 2 > 55)[..., None], np.where((np.sin(x * 1.05 + st * 3) > 0.1)[..., None], np.array([34.0, 120, 48]), np.array([96.0, 190, 76])), c))
    for row in range(6):
        for col in range(5):
            x = 4.4 + col * 7.8 + (3.9 if row % 2 else 0) + a.rnd.uniform(-0.8, 0.8)
            y = 6 + row * 7.6 + a.rnd.uniform(-0.9, 0.9)
            if x > 38 or (x > 24 and y < 17):
                continue
            t = a.rnd.uniform(-0.5, 0.5)
            drop = bezier((x, y - 1.9), (x + 1.7, y + 0.2), (x + 1, y + 1.7), (x, y + 1.7)) + bezier((x, y + 1.7), (x - 1, y + 1.7), (x - 1.7, y + 0.2), (x, y - 1.9))
            a.poly(rot([(px + 0.3, py + 0.4) for px, py in drop], t, x, y), (190, 24, 54))
            a.poly(rot(drop, t, x, y), (38, 18, 20))
            a.ell(x - 0.35, y + 0.2, 0.3, 0.5, fill=(150, 110, 110))
    for cx, cy, r in ((42, 2, 9), (34, -2, 7), (42, 12, 6)):  # a bite in the corner
        a.ell(cx, cy, r + 0.8, fill=(255, 168, 164))
    for cx, cy, r in ((42, 2, 9), (34, -2, 7), (42, 12, 6)):
        a.ell(cx, cy, r, fill=(64, 26, 40))


def crystal(a):
    """A big cut gem with light in its facets, smaller crystals round it."""
    a.sky((0, (26, 10, 58)), (1, (8, 6, 28)))
    a.glow(20, 30, 30, (150, 70, 255), 0.8)
    for i in range(18):
        t = 2 * math.pi * i / 18 + 0.1
        a.poly([(20, 30), (20 + math.cos(t) * 60, 30 + math.sin(t) * 60), (20 + math.cos(t + 0.1) * 60, 30 + math.sin(t + 0.1) * 60)], (190, 130, 255, 26))
    lay = a.layer()
    top = [(11.5, 17), (17, 14.4), (23, 14.4), (28.5, 17)]
    girdle = [(5.6, 26), (13.4, 27.2), (20, 27.8), (26.6, 27.2), (34.4, 26)]
    tip = (20, 51)
    c = [(236, 214, 255), (198, 150, 255), (156, 96, 246), (120, 60, 222), (92, 36, 190), (70, 22, 156)]
    a.poly([top[0], girdle[0], girdle[1]], c[1], on=lay)
    a.poly([top[0], top[1], girdle[1]], c[0], on=lay)
    a.poly([top[1], girdle[1], girdle[2]], c[2], on=lay)
    a.poly([top[1], top[2], girdle[2]], c[1], on=lay)
    a.poly([top[2], girdle[2], girdle[3]], c[3], on=lay)
    a.poly([top[2], top[3], girdle[3]], c[2], on=lay)
    a.poly([top[3], girdle[3], girdle[4]], c[4], on=lay)
    a.poly([girdle[0], girdle[1], tip], c[2], on=lay)
    a.poly([girdle[1], girdle[2], tip], c[1], on=lay)
    a.poly([girdle[2], girdle[3], tip], c[4], on=lay)
    a.poly([girdle[3], girdle[4], tip], c[5], on=lay)
    a.poly([girdle[1], ((girdle[1][0] + girdle[2][0]) / 2, girdle[1][1] + 0.3), (18.4, 42)], c[0], on=lay)
    a.put(lay.copy(), blur=2.4, alpha=0.9)
    a.put(lay)
    for p, q in ((top[0], girdle[1]), (girdle[1], top[1]), (top[1], girdle[2]), (girdle[2], top[2]), (top[2], girdle[3]), (girdle[3], top[3]), (girdle[1], tip), (girdle[2], tip), (girdle[3], tip), *zip(girdle, girdle[1:]), *zip(top, top[1:]), (top[0], girdle[0]), (top[3], girdle[4]), (girdle[0], tip), (girdle[4], tip)):
        a.line([p, q], (246, 234, 255, 200), 0.24)
    for x, y, s, t in ((7, 58, 9, -0.34), (12.4, 62, 7, 0.1), (33.4, 59, 9.6, 0.3), (27.4, 63, 6.6, -0.1), (2.4, 63, 6, -0.6), (38, 63.4, 6, 0.6)):
        sh = [(x - s * 0.2, y), (x - s * 0.24, y - s * 0.8), (x, y - s * 1.2), (x + s * 0.24, y - s * 0.8), (x + s * 0.2, y)]
        a.poly(rot(sh, t, x, y), (122, 62, 224))
        a.poly(rot([sh[0], sh[1], sh[2], (x, y)], t, x, y), (204, 160, 255))
    for x, y, s in ((13.6, 18.4, 2.6), (30, 33, 2.0), (6.6, 12, 1.4), (34, 14, 1.7), (24, 9, 1.1), (9, 40, 1.2)):
        sparkle(a, x, y, s)


def sparkle(a, x, y, s, c=(255, 255, 255)):
    a.glow(x, y, s * 1.7, c, 0.8)
    a.poly([(x, y - s), (x + s * 0.16, y - s * 0.16), (x + s, y), (x + s * 0.16, y + s * 0.16), (x, y + s), (x - s * 0.16, y + s * 0.16), (x - s, y), (x - s * 0.16, y - s * 0.16)], c)


HEART = ('.xx.xx.', 'xxxxxxx', 'xxxxxxx', 'xxxxxxx', '.xxxxx.', '..xxx..', '...x...')


def pixelhearts(a):
    """Pixel hearts like in a game's health bar – full, half and empty."""
    a.sky((0, (54, 10, 44)), (1, (24, 6, 30)))
    for i in range(0, 41, 2):
        a.line([(i, 0), (i, 64)], (74, 18, 58), 0.12)
    for i in range(0, 65, 2):
        a.line([(0, i), (40, i)], (74, 18, 58), 0.12)

    def heart(cx, cy, p, full=1.0, tint=(240, 40, 70)):
        x0, y0 = cx - 3.5 * p, cy - 3.5 * p
        for j, row in enumerate(HEART):  # the outline first
            for i, ch in enumerate(row):
                if ch == 'x':
                    a.rect(x0 + (i - 1) * p, y0 + j * p, x0 + (i + 2) * p, y0 + (j + 1) * p, (18, 4, 20))
                    a.rect(x0 + i * p, y0 + (j - 1) * p, x0 + (i + 1) * p, y0 + (j + 2) * p, (18, 4, 20))
        for j, row in enumerate(HEART):
            for i, ch in enumerate(row):
                if ch != 'x':
                    continue
                c = tint if (i + 1) / 7 <= full + 0.08 else (74, 34, 62)
                if c is tint or c == tint:
                    if (i, j) in ((1, 1), (1, 2), (2, 1)):
                        c = (255, 226, 232)
                    elif j >= 4 or i >= 5:
                        c = mix(tint, (90, 0, 40), 0.34)
                a.rect(x0 + i * p, y0 + j * p, x0 + (i + 1) * p, y0 + (j + 1) * p, c)

    a.glow(20, 27, 24, (255, 60, 110), 0.5)
    heart(20, 27, 3.4)
    for i, f in enumerate((1, 1, 0.5, 0)):
        heart(7 + i * 8.7, 53, 0.95, f)
    for i, f in enumerate((1, 1, 1, 1)):
        heart(7 + i * 8.7, 8, 0.95, f, (255, 190, 50))


def sweater(a):
    """A knitted winter sweater: snowflakes, firs and little reindeer, stitch by stitch."""
    red, white, green, dark = (186, 24, 40), (250, 244, 234), (34, 122, 78), (124, 10, 26)
    rows = 43
    cols = 27
    g = [[red] * cols for _ in range(rows)]

    def stamp(rowsx, x, y, c):
        for j, r in enumerate(rowsx):
            for i, ch in enumerate(r):
                if ch != '.' and 0 <= y + j < rows and 0 <= x + i < cols:
                    g[y + j][x + i] = c

    flake = ('...x...', '.x.x.x.', '..xxx..', 'xxxxxxx', '..xxx..', '.x.x.x.', '...x...')
    tree = ('...x...', '..xxx..', '..xxx..', '.xxxxx.', '.xxxxx.', 'xxxxxxx', '...x...')
    stag = ('x.x......', '.xx......', '..xx.....', '.xxx.....', '...xxxxxx', '...xxxxxx', '...x...xx', '...x....x', '...x....x')
    for y in (1, 41):
        for x in range(cols):
            g[y][x] = white if x % 2 else dark
    for y in (3, 12, 14, 26, 28, 39):
        for x in range(cols):
            g[y][x] = white if y in (3, 39) or (x + y // 2) % 3 else green
    for x in (1, 10, 19):
        stamp(flake, x, 4 + 0, white)
    for x in (0, 9, 18):
        stamp(stag, x, 16, white)
    for x in (1, 10, 19):
        stamp(tree, x, 30, (230, 244, 220))
        for dx, dy in ((3, 0), (2, 3), (4, 5)):
            g[30 + dy][x + dx] = (255, 206, 70)
    for x in range(cols):
        if x % 3 == 0:
            g[13][x] = white
            g[27][x] = white
    sw, sh = 40 / cols, 64 / rows
    a.rect(-1, -1, 41, 65, dark)
    for y in range(rows + 1):
        for x in range(cols):
            c = g[min(y, rows - 1)][x]
            x0, y0 = x * sw, y * sh
            for s in (0, 1):  # a stitch: two strands meeting in a V
                m = -1 if s == 0 else 1
                cx = x0 + sw * (0.27 if s == 0 else 0.73)
                pts = [(cx + m * sw * 0.23, y0 - sh * 0.42), (cx + m * sw * 0.23, y0 + sh * 0.16), (cx - m * sw * 0.19, y0 + sh * 0.92), (cx - m * sw * 0.23, y0 + sh * 0.3)]
                a.poly(pts, mix(c, (0, 0, 0), 0.05 + 0.13 * s))


def paintdrip(a):
    """Thick neon paint running over a dark wall, splashes and a sprayed hammer."""
    a.sky((0, (30, 28, 40)), (1, (18, 16, 26)))
    n = fbm(61, a.im.width, a.im.height, 12, 3)
    a.shade(lambda x, y, c: c + ((n - 0.5) * 30)[..., None])
    for y in range(0, 66, 5):  # bricks
        a.line([(-1, y), (41, y)], (12, 10, 18), 0.4)
        for x in range(-1, 5):
            xx = x * 10 + (5 if (y // 5) % 2 else 0)
            a.line([(xx, y), (xx, y + 5)], (12, 10, 18), 0.4)
    for i, (c, base, seed) in enumerate((((80, 60, 255), 30, 3), ((0, 214, 255), 23, 7), ((255, 40, 170), 16, 12), ((255, 226, 40), 9, 19))):
        rnd = random.Random(seed)
        pts = [(-1, -1)]
        x = -1.0
        y = base
        while x < 41:
            w = rnd.uniform(2.2, 3.6)
            deep = base + (rnd.uniform(5, 21) if rnd.random() < 0.5 else rnd.uniform(-1.5, 1.5))
            pts += bezier((x, y), (x + w * 0.5, y), (x + w * 0.5, deep), (x + w, deep), 8)
            if deep > base + 5:
                a_drop = (x + w, deep)
                pts += bezier(a_drop, (x + w + 0.8, deep + 1.6), (x + w + 1.6, deep + 1.0), (x + w + 1.9, deep - 0.6), 6)
                x += 1.9
                deep -= 0.6
            x, y = x + w, deep
        pts.append((x, -1))
        a.poly([(px + 0.5, py + 0.8) for px, py in pts], (0, 0, 0, 120))
        a.poly(pts, c)
        hi = a.layer()
        a.line([p for p in pts[1:-1]], mix(c, (255, 255, 255), 0.6), 0.5, on=hi)
        a.im.alpha_composite(ImageChops.offset(hi, -3, -5))
        a.poly([(px, py - 1.2) for px, py in pts], c)
    for _ in range(26):
        x, y, r = a.rnd.uniform(1, 39), a.rnd.uniform(36, 62), a.rnd.choice((0.3, 0.4, 0.6, 0.9))
        a.ell(x, y, r, fill=a.rnd.choice(((255, 226, 40), (255, 40, 170), (0, 214, 255), (80, 60, 255))))
    a.hammer(17, 20, 49, tint=(255, 255, 255), glow=(255, 60, 190))


def panda(a):
    """A panda's face between bamboo stems."""
    a.sky((0, (176, 226, 150)), (1, (92, 170, 104)))
    for x, c in ((3.2, (72, 150, 74)), (36.8, (72, 150, 74)), (9.6, (120, 194, 104)), (31, (120, 194, 104))):
        w = 2.1 if c[0] < 100 else 1.5
        a.rect(x - w, -1, x + w, 65, c)
        a.rect(x - w, -1, x - w * 0.3, 65, mix(c, (255, 255, 230), 0.32))
        off = a.rnd.uniform(0, 8)
        for y in np.arange(off - 8, 66, 9.4):
            a.rect(x - w - 0.3, y, x + w + 0.3, y + 0.8, mix(c, (10, 50, 20), 0.45))
    for x, y, t, ln in ((5, 9, 0.5, 9), (34.6, 6, 2.5, 9), (35, 50, 3.5, 9), (4.6, 55, -0.4, 9), (8, 60, 0.2, 7), (31, 12, 2.9, 7)):
        leaf(a, x + math.cos(t) * ln / 2, y + math.sin(t) * ln / 2, ln, t, (42, 128, 62))
    black, white = (34, 32, 40), (252, 250, 246)
    lay = a.layer()
    a.ell(20, 36, 16, 14.4, fill=(20, 60, 30, 130), on=lay)
    a.put(lay, blur=1.4)
    for s in (-1, 1):
        a.ell(20 + s * 11.4, 20.6, 5.2, fill=black)
        a.ell(20 + s * 11.2, 21.2, 2.8, fill=(76, 70, 84))
    a.ell(20, 33, 15.4, 13.6, fill=(214, 210, 206))
    a.ell(20, 32.4, 15.2, 13, fill=white)
    for s in (-1, 1):
        a.poly(rot([(20 + s * 6.4 + 4.3 * math.cos(t), 31.4 + 5.2 * math.sin(t)) for t in np.linspace(0, 2 * math.pi, 40)], s * 0.55, 20 + s * 6.4, 31.4), black)
        a.ell(20 + s * 6, 31, 2.1, fill=(255, 255, 255))
        a.ell(20 + s * 5.7, 31.3, 1.5, fill=(26, 18, 20))
        a.ell(20 + s * 5.7 - 0.5, 30.7, 0.55, fill=(255, 255, 255))
        a.ell(20 + s * 10.4, 37.6, 2.1, 1.3, fill=(255, 176, 186, 190))
    a.ell(20, 36.4, 2.1, 1.4, fill=black)
    a.line([(20, 37.4), (20, 39)], black, 0.4)
    a.line(bezier((16.8, 38.8), (17.4, 41), (19.6, 41), (20, 39)), black, 0.5)
    a.line(bezier((20, 39), (20.4, 41), (22.6, 41), (23.2, 38.8)), black, 0.5)
    for s in (-1, 1):  # paws holding a stem
        a.ell(20 + s * 9.4, 54, 4.6, 4.2, fill=black)
    a.rect(5, 51.6, 35, 54, (120, 194, 104), r=0.8)
    a.rect(5, 51.6, 35, 52.3, (190, 236, 160), r=0.3)
    for x in (12.6, 20.4, 28):
        a.rect(x, 51.3, x + 0.8, 54.3, (52, 124, 60))
    for s in (-1, 1):
        for i in range(3):
            a.ell(20 + s * 9.4 + (i - 1) * 2, 52.2, 1.2, 1.6, fill=(52, 48, 60))


def pumpkin(a):
    """A glowing jack-o'-lantern under a purple night with bats."""
    a.sky((0, (28, 10, 54)), (0.6, (92, 30, 96)), (1, (24, 8, 30)))
    a.stars(26, 1, 24, big=0.05)
    a.glow(9, 11, 12, (255, 220, 150), 0.7)
    a.ell(9, 11, 5, fill=(255, 238, 190))
    a.ell(11, 9.8, 4.5, fill=(66, 24, 82))
    for x, y, s in ((25, 9, 4.6), (33.6, 17, 3), (18, 18.4, 2.4)):
        bat(a, x, y, s, (14, 6, 26))
    a.poly([(-1, 50), (10, 47.6), (24, 49), (41, 47), (41, 66), (-1, 66)], (22, 10, 28))
    a.glow(20, 41, 26, (255, 130, 20), 0.6)
    for dx, rx, c in ((-10.4, 6, (190, 70, 8)), (10.4, 6, (190, 70, 8)), (-6, 7, (226, 98, 14)), (6, 7, (226, 98, 14)), (0, 7, (250, 130, 24))):
        a.ell(20 + dx, 41, rx, 12.6 - abs(dx) * 0.16, fill=mix(c, (60, 10, 0), 0.5))
        a.ell(20 + dx, 40.6, rx * 0.92, 12 - abs(dx) * 0.16, fill=c)
        a.ell(20 + dx - rx * 0.24, 37, rx * 0.34, 6.4, fill=mix(c, (255, 210, 120), 0.28))
    a.poly(bezier((18, 30), (18.6, 26), (17, 24.6), (19, 21.6)) + bezier((22, 22.6), (20.6, 25), (22, 27), (22.6, 30)), (66, 110, 40))
    face = a.layer()
    for s in (-1, 1):
        a.poly([(20 + s * 3.2, 39.4), (20 + s * 11, 39.8), (20 + s * 8.6, 33.4)], (255, 236, 130), on=face)
    a.poly([(20, 40.4), (21.9, 43.4), (18.1, 43.4)], (255, 236, 130), on=face)
    a.poly([(6.8, 43.8), (10.4, 45.6), (12.4, 44.8), (13.6, 47.2), (17, 47.6), (18, 46), (21, 46), (22, 47.6), (26, 47.2), (27.4, 44.8), (29.6, 45.6), (33.2, 43.8), (30, 49.4), (26.4, 51.4), (25.4, 49.8), (22.4, 50.4), (21.6, 52.4), (17.6, 52.4), (16.8, 50.4), (14.4, 49.8), (13, 51.2), (10, 49.4)], (255, 236, 130), on=face)
    a.put(face.copy(), blur=1.8)
    a.put(face)
    for _ in range(18):
        a.ell(a.rnd.uniform(2, 38), a.rnd.uniform(52, 63), a.rnd.uniform(0.2, 0.44), fill=(255, 170, 60, 210))


def bat(a, x, y, s, c):
    half = [(0, -0.12), (0.14, -0.34), (0.2, -0.1), (0.5, -0.42), (1.2, -0.3), (1.5, 0.12), (1.06, -0.02), (0.84, 0.26), (0.56, 0.06), (0.3, 0.36), (0, 0.5)]
    a.poly([(x + px * s, y + py * s) for px, py in half] + [(x - px * s, y + py * s) for px, py in reversed(half)], c)


def goldwings(a):
    """Golden wings spread round a shining gem on a midnight field."""
    a.sky((0, (12, 16, 52)), (1, (4, 6, 22)))
    a.glow(20, 27, 26, (255, 190, 70), 0.55)
    a.stars(24, big=0.08)
    for s in (-1, 1):
        for layer, (n, l0, l1, c) in enumerate(((8, 23, 11, (178, 112, 20)), (7, 17, 9, (226, 158, 40)), (6, 11, 6, (255, 206, 92)))):
            for i in range(n):
                t = i / (n - 1)
                ang = -1.5 + t * 2.05 + layer * 0.05  # from up to down
                ln = l0 + (l1 - l0) * t ** 0.8
                x, y = 20 + s * (3.4 + t * 0.4), 28 + t * 7.4 - layer * 0.4
                fe = bezier((0, -0.9), (ln * 0.4, -2.0), (ln * 0.9, -1.4), (ln, 0.4)) + bezier((ln, 0.4), (ln * 0.8, 1.7), (ln * 0.3, 1.4), (0, 0.9))
                pts = [(x + s * px, y + py) for px, py in rot(fe, ang)]
                a.poly(pts, mix(c, (70, 30, 0), 0.62))
                fe2 = [(px * 0.95, py * 0.68) for px, py in fe]
                a.poly([(x + s * px, y + py) for px, py in rot(fe2, ang)], mix(c, (255, 244, 190), 0.1 * (i % 2)))
                tip = rot([(0.6, -0.1), (ln * 0.86, 0)], ang)
                a.line([(x + s * px, y + py) for px, py in tip], mix(c, (90, 46, 0), 0.4), 0.2)
    a.poly([(20, 17.6), (25, 27), (20, 41), (15, 27)], (120, 70, 10))
    a.poly([(20, 19), (24, 27), (20, 39), (16, 27)], (70, 190, 255))
    a.poly([(20, 19), (20, 39), (16, 27)], (180, 234, 255))
    a.poly([(20, 19), (24, 27), (20, 27.6), (16, 27)], (226, 248, 255))
    sparkle(a, 18.6, 23.6, 2.2)
    for i in range(3):
        fleur(a, 10 + i * 10, 54.6, 3.2, (214, 150, 40))
    a.line([(5, 49), (35, 49)], (214, 150, 40), 0.36)
    a.line([(5, 60), (35, 60)], (214, 150, 40), 0.36)


# little treasure icons, 9 × 9 pixels: a letter is a colour of ARCADE_INK
ICONS = {
    'sword': ('.......ww', '......wsw', '.....wsw.', '....wsw..', 'g..wsw...', '.gwsw....', '..gw.....', '.b.gg....', 'b....g...'),
    'potion': ('...bbb...', '...www...', '....w....', '...w.w...', '..wpppw..', '.wpPpppw.', '.wpppppw.', '.wpppppw.', '..wwwww..'),
    'key': ('..ggg....', '.g...g...', '.g...g...', '..ggg....', '...g.....', '...g.....', '...ggg...', '...g.....', '...ggg...'),
    'gem': ('.........', '..ccccc..', '.cCcccCc.', 'cCCcccccc', '.ccccccc.', '..ccccc..', '...ccc...', '....c....', '.........'),
    'crown': ('.........', 'g...g...g', 'gg.ggg.gg', 'ggggggggg', 'gGgrgrgGg', 'ggggggggg', 'ggggggggg', '.........', '.........'),
    'heart': ('.........', '.rr...rr.', 'rRrr.rrrr', 'rRrrrrrrr', 'rrrrrrrrr', '.rrrrrrr.', '..rrrrr..', '...rrr...', '....r....'),
    'bolt': ('....ggg..', '...ggg...', '..ggg....', '.gggggg..', '...ggg...', '..ggg....', '..gg.....', '.gg......', '.g.......'),
    'coin': ('..ggggg..', '.gGGGGgg.', 'gGgbbgggg', 'gGgbbgggg', 'gGgbbgggg', 'gGgbbgggg', 'gGgbbgggg', '.ggggggg.', '..ggggg..'),
    'star': ('....e....', '....e....', '...eee...', 'eeeeeeeee', '.eeeeeee.', '..eeeee..', '..eeeee..', '.eee.eee.', '.e.....e.'),
}
ARCADE_INK = {
    'w': (236, 240, 255), 's': (120, 200, 255), 'g': (255, 200, 60), 'G': (255, 244, 170), 'b': (170, 96, 40), 'p': (200, 80, 255),
    'P': (244, 200, 255), 'c': (60, 226, 255), 'C': (210, 252, 255), 'r': (255, 64, 110), 'R': (255, 210, 220), 'e': (110, 255, 160),
}


def arcade(a):
    """An arcade screen: pixel treasures in neon frames, the score of a very good round and our hammer."""
    a.sky((0, (24, 12, 60)), (1, (52, 14, 84)))
    a.rect(2.2, 2.2, 37.8, 61.8, (8, 6, 22), r=2)

    def sprite(rows, x, y, c, q):
        for j, r in enumerate(rows):
            for i, ch in enumerate(r):
                if ch != '.':
                    a.rect(x + i * q, y + j * q, x + (i + 1) * q, y + (j + 1) * q, c if c else ARCADE_INK[ch])

    digits = {'0': ('xxx', 'x.x', 'x.x', 'x.x', 'xxx'), '1': ('.x.', 'xx.', '.x.', '.x.', 'xxx'), '2': ('xxx', '..x', 'xxx', 'x..', 'xxx'), '9': ('xxx', 'x.x', 'xxx', '..x', 'xxx'), '5': ('xxx', 'x..', 'xxx', '..x', 'xxx')}
    for i, d in enumerate('120950'):
        sprite(digits[d], 7.4 + i * 4.3, 5.8, (255, 226, 80), 0.98)
    frames = ((255, 70, 150), (90, 220, 255), (110, 255, 160))
    for i, name in enumerate(ICONS):
        x, y = 4.4 + i % 3 * 10.8, 13.6 + i // 3 * 10.8
        c = frames[(i + i // 3) % 3]
        a.rect(x, y, x + 9.6, y + 9.6, c, r=0.9)
        a.rect(x + 0.6, y + 0.6, x + 9, y + 9, (18, 14, 44), r=0.6)
        sprite(ICONS[name], x + 1.2, y + 1.2, None, 0.8)
    a.hammer(9.4, 13.4, 53.4, glow=(255, 160, 50))
    for i in range(5):  # the energy bar
        a.rect(21 + i * 3, 49.6, 23.4 + i * 3, 51.6, (110, 255, 160) if i < 4 else (44, 60, 70))
        a.rect(21 + i * 3, 53, 23.4 + i * 3, 55, (90, 220, 255) if i < 3 else (44, 60, 70))
    a.rect(21, 56.6, 35.4, 57.4, (255, 70, 150))
    glow = a.im.filter(ImageFilter.GaussianBlur(0.9 * a.k))
    a.im = ImageChops.screen(a.im.convert('RGB'), glow.convert('RGB').point(lambda v: round(v * 0.7))).convert('RGBA')
    a.shade(lambda x, y, c: c * (0.88 + 0.12 * np.sin(y * 2 * math.pi))[..., None])


def kitty(a):
    """A black cat with big eyes looking out over a town at night."""
    a.sky((0, (40, 34, 100)), (0.55, (144, 84, 160)), (1, (250, 150, 130)))
    a.stars(30, 1, 22, big=0.1)
    a.glow(20, 26, 26, (255, 236, 180), 0.65)
    a.ell(20, 25, 14.4, fill=(255, 240, 196))
    for x, y, r in ((13, 18, 2), (27.4, 16.4, 1.4), (29.6, 23, 2.3)):
        a.ell(x, y, r, fill=(244, 222, 166))
    x = -1.0
    while x < 41:
        w, h = a.rnd.uniform(3.4, 6), a.rnd.uniform(8, 16)
        a.rect(x, 58 - h, x + w, 66, (70, 40, 92))
        for wy in np.arange(58 - h + 1.4, 57, 2.4):
            for wx in np.arange(x + 0.8, x + w - 0.9, 1.7):
                if a.rnd.random() < 0.55:
                    a.rect(wx, wy, wx + 0.8, wy + 1.1, (255, 206, 110))
        x += w
    black = (26, 20, 40)
    a.line(bezier((29, 54), (39, 54), (39, 42), (33.4, 39)), black, 2.4)
    a.poly(bezier((9.4, 58), (9, 42), (14, 38), (20, 38)) + bezier((20, 38), (26, 38), (31, 42), (30.6, 58)), black)
    a.ell(20, 31.4, 10.6, 9, fill=black)
    for s in (-1, 1):
        a.poly([(20 + s * 10.2, 29.6), (20 + s * 9.6, 17), (20 + s * 2.2, 23.6)], black)
        a.poly([(20 + s * 8.9, 26.4), (20 + s * 8.6, 20), (20 + s * 4.6, 23.6)], (200, 110, 140))
        a.ell(20 + s * 4.5, 31.4, 3.3, fill=(120, 240, 170))
        a.ell(20 + s * 4.5, 31.4, 3.3, line=(230, 255, 200), width=0.3)
        a.ell(20 + s * 4.5, 31.4, 1.15, 2.7, fill=(10, 8, 18))
        a.ell(20 + s * 4.5 - 0.9, 30, 0.8, fill=(255, 255, 255))
        for dy in (-0.8, 0.5, 1.8):
            a.line([(20 + s * 6, 36 + dy * 0.6), (20 + s * 13.6, 35 + dy * 1.4)], (214, 200, 230), 0.2)
    a.poly([(19, 35), (21, 35), (20, 36.3)], (240, 130, 150))
    a.line(bezier((17.8, 37), (18.6, 38.2), (19.8, 38), (20, 36.4)), (214, 200, 230), 0.26)
    a.line(bezier((20, 36.4), (20.2, 38), (21.4, 38.2), (22.2, 37)), (214, 200, 230), 0.26)
    a.rect(13.6, 40.2, 26.4, 41.8, (226, 60, 80), r=0.6)
    a.ell(20, 43, 1.6, fill=(255, 210, 80))
    a.rect(-1, 57.4, 41, 66, (40, 24, 58))
    a.rect(-1, 57.4, 41, 58.2, (110, 66, 130))
    for s in (-1, 1):
        a.ell(20 + s * 4.4, 57, 3, 1.7, fill=black)


def rose(a):
    """A big rose with thorny stems on a dark velvet field."""
    a.sky((0, (30, 6, 22)), (1, (12, 4, 14)))
    n = fbm(71, a.im.width, a.im.height, 5)
    a.shade(lambda x, y, c: c + ((n - 0.5) * 30)[..., None] * np.array([1.4, 0.3, 0.8]))
    a.line(bezier((20, 34), (22, 44), (16, 52), (20, 66)), (28, 84, 48), 1.5)
    for t, s in ((8, 1), (13, -1), (17, 1)):
        p = bezier((20, 34), (22, 44), (16, 52), (20, 66))[t]
        a.poly([(p[0], p[1] - 0.9), (p[0] + s * 2.4, p[1] - 0.9), (p[0], p[1] + 0.9)], (28, 84, 48))
    for x, y, ln, ang in ((10.4, 47, 13, 0.5), (29.6, 50.6, 13, 2.64), (12, 58, 11, 0.24), (27.6, 41.6, 11, 2.5)):
        leaf(a, x, y, ln, ang, (18, 62, 36))
        leaf(a, x, y, ln * 0.92, ang, (46, 128, 70))
        dx, dy = math.cos(ang) * ln * 0.42, math.sin(ang) * ln * 0.42
        a.line([(x - dx, y - dy), (x + dx, y + dy)], (24, 82, 46), 0.3)
    cx, cy = 20, 23
    a.glow(cx, cy, 24, (255, 40, 90), 0.35)
    rnd = random.Random(5)
    for ringi, (rr, n, size) in enumerate(((11.6, 7, 6.6), (8.6, 6, 6), (5.8, 5, 5), (3.2, 4, 3.8), (1.2, 3, 2.4))):
        for i in range(n):
            t = 2 * math.pi * i / n + ringi * 0.55
            x, y = cx + math.cos(t) * rr * 0.72, cy + math.sin(t) * rr * 0.68
            c = mix((120, 4, 34), (240, 44, 80), 0.22 + ringi * 0.17)
            a.ell(x, y, size, size * 0.92, fill=mix(c, (40, 0, 14), 0.6))
            a.ell(x + math.cos(t) * 0.35, y + math.sin(t) * 0.35, size * 0.93, size * 0.85, fill=c)
            a.ell(x + math.cos(t) * size * 0.3, y + math.sin(t) * size * 0.3, size * 0.6, size * 0.5, fill=mix(c, (255, 150, 170), 0.18))
    a.line(bezier((18, 22.6), (18.6, 20), (22.4, 20.4), (21.8, 23.4)), (90, 0, 26), 0.6)
    a.line(bezier((21.8, 23.4), (21.2, 25.4), (18.8, 24.8), (19.6, 22.8)), (90, 0, 26), 0.5)
    for x, y in ((11, 18), (28, 29), (25, 12.4), (14, 31)):
        a.ell(x, y, 0.8, fill=(255, 220, 230, 220))
        a.ell(x - 0.2, y - 0.25, 0.3, fill=(255, 255, 255))


# id: (Polish name, English name, painter, trim, older clients show)
STILL = {
    'redsun': ('Czerwone słońce', 'Red Sun', redsun, (90, 22, 26), 'crimson'),
    'synthwave': ('Synthwave', 'Synthwave', synthwave, (255, 80, 210), 'royal'),
    'nightpeaks': ('Nocne szczyty', 'Night Peaks', nightpeaks, (150, 184, 246), 'frost'),
    'mistwood': ('Mglisty las', 'Misty Forest', mistwood, (206, 226, 178), 'frost'),
    'sakura': ('Kwitnąca wiśnia', 'Cherry in Bloom', sakura, (196, 70, 124), 'crimson'),
    'planets': ('Planety', 'Planets', planets, (255, 196, 128), 'royal'),
    'dragoneye': ('Smocze oko', 'Dragon Eye', dragoneye, (236, 190, 80), 'ember'),
    'ace': ('As pik', 'Ace of Spades', ace, (40, 34, 44), 'gold'),
    'crest': ('Herb rycerza', "Knight's Crest", crest, (240, 192, 80), 'royal'),
    'pirate': ('Czarna bandera', 'Black Flag', pirate, (196, 40, 46), 'hammer'),
    'whitered': ('Biało-czerwona', 'White and Red', whitered, (206, 160, 60), 'crimson'),
    'circuit': ('Układ scalony', 'Circuit', circuit, (80, 240, 220), 'frost'),
    'camo': ('Moro', 'Camo', camo, (44, 48, 30), 'hammer'),
    'honey': ('Miodowa', 'Honey', honey, (120, 62, 6), 'gold'),
    'watermelon': ('Arbuz', 'Watermelon', watermelon, (30, 104, 44), 'crimson'),
    'crystal': ('Kryształ', 'Crystal', crystal, (206, 164, 255), 'royal'),
    'pixelhearts': ('Pikselowe serca', 'Pixel Hearts', pixelhearts, (255, 90, 130), 'crimson'),
    'sweater': ('Zimowy sweter', 'Winter Sweater', sweater, (250, 244, 234), 'crimson'),
    'paintdrip': ('Kapiąca farba', 'Dripping Paint', paintdrip, (255, 60, 190), 'royal'),
    'panda': ('Panda', 'Panda', panda, (40, 104, 56), 'hammer'),
    'pumpkin': ('Dynia', 'Pumpkin', pumpkin, (255, 150, 40), 'ember'),
    'goldwings': ('Złote skrzydła', 'Golden Wings', goldwings, (240, 184, 70), 'gold'),
    'arcade': ('Automat do gier', 'Arcade', arcade, (90, 240, 150), 'royal'),
    'kitty': ('Czarny kot', 'Black Cat', kitty, (255, 206, 140), 'royal'),
    'rose': ('Róża', 'Rose', rose, (214, 40, 80), 'crimson'),
}


# ───────────────────────────── the moving capes ─────────────────────────────
# paint(a, t): one frame, t runs 0…1 and the end meets the beginning. Everything random comes from a fixed seed.

FRAMES = 24
FPS = 12
TAU = 2 * math.pi


def loop_noise(name, a, t, cells=5, r=0.9, octaves=3):
    """Noise that changes with t and comes back: four fields mixed round a circle."""
    key = (name, a.im.size, cells)
    if key not in _FIELDS:
        _FIELDS[key] = [fbm(sum(map(ord, name)) * 7 + i, a.im.width, a.im.height, cells, octaves) for i in range(4)]
    f = _FIELDS[key]
    c, s = math.cos(TAU * t), math.sin(TAU * t)
    w = [max(0.0, c), max(0.0, s), max(0.0, -c), max(0.0, -s)]
    total = math.sqrt(sum(v * v for v in w))
    return 0.5 + sum((f[i] - 0.5) * w[i] for i in range(4)) / total


_FIELDS = {}


def lava(a, t):
    """Black rock that cracks over glowing lava; bubbles and sparks rise."""
    n = fbm(81, a.im.width, a.im.height, 5, 4)
    warp = loop_noise('lava', a, t, 4)
    cells = _voronoi(a, 'lava', 26)

    def fn(x, y, c):
        edge = cells + (warp - 0.5) * 0.9
        heat = np.clip(1.15 - edge * 0.95, 0, 1) ** 1.6
        heat = np.clip(heat * (0.62 + 0.5 * np.sin(TAU * t + n * 9 + y * 0.12)) + np.clip((y - 40) / 40, 0, 1) * 0.5 * warp, 0, 1)
        rock = np.array([44.0, 30, 34]) * (0.55 + 0.9 * n)[..., None]
        hot = _ramp(heat, ((0, (60, 16, 14)), (0.35, (190, 34, 8)), (0.65, (255, 120, 16)), (0.9, (255, 226, 90)), (1, (255, 252, 210))))
        m = np.clip(heat * 2.6, 0, 1)[..., None]
        return rock * (1 - m) + hot * m

    a.shade(fn)
    rnd = random.Random('lava sparks')
    for _ in range(26):
        x, y0, p, s = rnd.uniform(1, 39), rnd.uniform(20, 70), rnd.random(), rnd.uniform(0.25, 0.6)
        u = (t + p) % 1
        y = y0 - u * 34
        a.ell(x + 1.4 * math.sin(TAU * (u * 2 + p)), y, s, fill=(255, 200 + round(40 * p), 90, round(255 * math.sin(math.pi * u))))
    a.hammer(24, 20, 27, glow=(255, 140, 30))


def _voronoi(a, name, n):
    """The distance to the border between cells (units), 0 on the border."""
    key = ('vor', name, a.im.size)
    if key not in _FIELDS:
        rnd = random.Random(name)
        pts = np.array([(rnd.uniform(-4, 44), rnd.uniform(-4, 68)) for _ in range(n)])
        yy, xx = np.mgrid[0:a.im.height, 0:a.im.width]
        x, y = (xx + 0.5) / a.k, (yy + 0.5) / a.k
        d = np.stack([np.hypot(x - px, y - py) for px, py in pts])
        d.sort(axis=0)
        _FIELDS[key] = d[1] - d[0]
    return _FIELDS[key]


def _ramp(v, stops):
    p = [s[0] for s in stops]
    return np.stack([np.interp(v, p, [s[1][c] for s in stops]) for c in range(3)], -1)


def digital(a, t):
    """Columns of our own glyphs falling in green light."""
    a.sky((0, (2, 14, 10)), (1, (0, 6, 6)))
    rnd = random.Random('digital')
    glyphs = [[[rnd.random() < 0.52 for _ in range(3)] for _ in range(5)] for _ in range(24)]
    cw, ch, rows = 2.86, 3.55, 20
    lay = a.layer()
    d = ImageDraw.Draw(lay)
    for col in range(14):
        speed, off, tail = rnd.choice((1, 1, 2)), rnd.random(), rnd.randrange(8, 15)
        pick = [rnd.randrange(24) for _ in range(rows)]
        head = ((t * speed + off) % 1) * rows
        for r in range(rows):
            age = (head - r) % rows
            if age > tail:
                continue
            v = 1 - age / tail
            g = glyphs[(pick[r] + (int(t * FRAMES) // 6 if (r * 7 + col) % 5 == 0 else 0)) % 24]
            c = (214, 255, 226) if age < 1 else mix((0, 50, 30), (40, 240, 120), v)
            x0, y0 = 0.2 + col * cw, r * ch - 3
            for j in range(5):
                for i in range(3):
                    if g[j][i]:
                        q = 0.62
                        d.rectangle(((x0 + i * q * 1.15) * a.k, (y0 + j * q) * a.k, (x0 + i * q * 1.15 + q) * a.k, (y0 + j * q + q) * a.k), fill=(*c, 255))
    a.put(lay.copy(), blur=0.7, alpha=0.8)
    a.put(lay)
    shade = a.layer()
    a.ell(20, 30, 14, fill=(0, 10, 8, 205), on=shade)
    a.put(shade, blur=2.4)
    a.hammer(22, 20, 30, tint=(120, 255, 170), glow=(40, 255, 130))


def winternight(a, t):
    """Snow falling on a cottage with warm windows, smoke from its chimney."""
    a.sky((0, (12, 18, 52)), (0.6, (46, 66, 124)), (1, (96, 120, 176)))
    a.stars(24, 1, 26, big=0.05)
    a.glow(31, 10, 12, (220, 230, 255), 0.7)
    a.ell(31, 10, 4.2, fill=(248, 250, 255))
    a.ridge(38, 2.6, (54, 76, 134), 0.5, seed='wn1')
    a.ridge(43, 1.8, (38, 56, 106), 0.5, seed='wn2')
    for x, h in ((3, 17), (8.6, 12), (35.8, 18), (30.6, 11)):
        a.fir(x, 52, h, (20, 46, 62))
        for i in range(4):
            y = 52 - h + h * 0.22 * i
            w = h * 0.46 * (0.34 + 0.22 * i) * 0.5
            a.line([(x, y + 0.3), (x - w, y + h * 0.17)], (232, 242, 255), 0.5)
    a.poly([(-1, 52), (10, 50.4), (22, 51.6), (34, 50.2), (41, 51.4), (41, 66), (-1, 66)], (222, 234, 252))
    a.shade(lambda x, y, c: np.where((y > 55)[..., None], c - np.clip(y - 55, 0, 9)[..., None] * np.array([5.0, 4, 2]), c))
    a.rect(23.2, 32, 25.8, 39, (104, 60, 48))
    a.rect(12.6, 41, 28, 53.4, (126, 72, 46))
    for y in (43.6, 46.2, 48.8, 51.4):
        a.line([(12.6, y), (28, y)], (92, 50, 34), 0.36)
    a.poly([(10.4, 42), (20.3, 32.4), (30.2, 42)], (92, 48, 40))
    a.poly([(9.8, 41.6), (20.3, 31.2), (30.8, 41.6), (29.6, 42.6), (20.3, 34.4), (11, 42.6)], (244, 250, 255))
    a.rect(22.9, 31, 26.1, 32.6, (244, 250, 255), r=0.6)
    flick = 0.9 + 0.1 * math.sin(TAU * t * 2)
    for x in (14.4, 22.6):
        a.glow(x + 1.6, 46.6, 6, (255, 190, 80), 0.55 * flick)
        a.rect(x, 44.8, x + 3.2, 48.4, (255, 214, 110))
        a.line([(x + 1.6, 44.8), (x + 1.6, 48.4)], (92, 50, 34), 0.36)
        a.line([(x, 46.6), (x + 3.2, 46.6)], (92, 50, 34), 0.36)
    a.rect(18.8, 47.4, 21.4, 53.4, (78, 40, 30))
    for i in range(5):  # smoke
        u = (t + i / 5) % 1
        a.ell(24.5 + 1.6 * math.sin(u * 5) + u * 4, 31 - u * 15, 1 + u * 2.4, fill=(214, 224, 244, round(150 * (1 - u))))
    rnd = random.Random('snow')
    for i in range(110):
        x, y0, s, w, p = rnd.uniform(0, 40), rnd.uniform(0, 66), rnd.uniform(0.22, 0.62), rnd.uniform(0.4, 1.6), rnd.random()
        n = 1 if s < 0.42 else 2
        y = (y0 + t * 66 * n) % 66 - 1
        a.ell((x + w * math.sin(TAU * (t * n + p))) % 40, y, s, fill=(255, 255, 255, 235 if s > 0.36 else 170))


def storm(a, t):
    """A dark sea under storm clouds; two bolts strike."""
    def flash(at):  # it strikes at once, flickers and dies away
        u = (t - at) % 1
        return 1.0 if u < 0.06 else 0.45 if u < 0.09 else 1.0 if u < 0.13 else max(0.0, 1 - (u - 0.13) / 0.14)

    strike, strike2 = flash(0.12), flash(0.6)
    lit = min(1.0, strike + strike2 * 0.8)
    a.sky((0, mix((24, 28, 52), (84, 88, 150), lit)), (0.6, mix((70, 82, 128), (190, 200, 255), lit)), (1, mix((24, 36, 62), (70, 90, 150), lit)))
    clouds = loop_noise('storm', a, t, 3, octaves=4)

    def cl(x, y, c):
        v = np.clip((clouds - 0.40 - (y - 15) * 0.016) * 5, 0, 1)
        body = np.array(mix((34, 36, 60), (132, 134, 204), lit), float) * (0.5 + 1.1 * clouds)[..., None]
        return c * (1 - v[..., None]) + body * v[..., None]

    a.shade(cl)
    for v, x0, seed in ((strike, 13, 'b1'), (strike2, 27, 'b2')):
        if v > 0.05:
            bolt(a, x0, 14, 45, seed, min(1.0, v))
    rnd = random.Random('rain')
    for _ in range(90):
        x, y0, ln, n = rnd.uniform(-6, 44), rnd.uniform(0, 56), rnd.uniform(1.8, 3.8), rnd.choice((2, 3))
        y = (y0 + t * 56 * n) % 56 - 2
        a.line([(x - y * 0.12, y), (x - y * 0.12 - ln * 0.12, y + ln)], (190, 210, 246, 120), 0.2)
    for i, (y, amp, c) in enumerate(((46, 1.1, (40, 70, 110)), (50.6, 1.5, (28, 54, 92)), (56, 1.9, (18, 38, 70)))):
        pts = [(x, y + amp * math.sin(x * 0.42 + TAU * t * (1 if i % 2 else -1) + i * 2) + amp * 0.4 * math.sin(x * 0.9 + TAU * t * 2 + i)) for x in np.arange(-1, 42, 0.8)]
        a.poly(pts + [(41, 66), (-1, 66)], mix(c, (150, 180, 236), lit * 0.35))
        a.line(pts, (206, 226, 248), 0.5)


def bolt(a, x, y0, y1, seed, v):
    rnd = random.Random(seed)
    pts = [(x, y0)]
    while pts[-1][1] < y1:
        px, py = pts[-1]
        pts.append((px + rnd.uniform(-3.2, 3.2), py + rnd.uniform(1.6, 3.8)))
    lay = a.layer()
    a.line(pts, (206, 214, 255), 1.5, on=lay)
    for i in (2, 4, 6):
        if i < len(pts):
            q = [pts[i]]
            m = rnd.choice((-1, 1))
            for _ in range(4):
                q.append((q[-1][0] + m * rnd.uniform(0.8, 2.6), q[-1][1] + rnd.uniform(1, 2.6)))
            a.line(q, (206, 214, 255), 0.75, on=lay)
    a.put(lay.copy(), blur=2.6, alpha=v)
    a.put(lay.copy(), blur=0.7, alpha=v)
    a.put(lay, alpha=v)
    a.line(pts, (255, 255, 255, round(255 * v)), 0.9)


def portal(a, t):
    """A swirling gate of violet light with sparks pulled into it."""
    a.sky((0, (20, 8, 40)), (1, (8, 4, 22)))
    n = fbm(91, a.im.width, a.im.height, 6, 4)
    cx, cy = 20, 31

    def fn(x, y, c):
        dx, dy = (x - cx) / 14.6, (y - cy) / 21.6
        d = np.hypot(dx, dy)
        an = np.arctan2(dy, dx)
        arms = 0.5 + 0.5 * np.sin(an * 3 + 9 * np.log(d + 0.12) + TAU * t + (n - 0.5) * 3)
        fine = 0.5 + 0.5 * np.sin(an * 5 - 13 * np.log(d + 0.1) - TAU * t * 2 + n * 4)
        v = np.clip(arms * 0.72 + fine * 0.34, 0, 1) * np.clip(1.12 - d * 0.42, 0, 1) + np.clip(0.42 - d, 0, 1) * 1.6
        col = _ramp(np.clip(v, 0, 1), ((0, (30, 6, 70)), (0.35, (98, 24, 190)), (0.65, (190, 80, 255)), (0.88, (255, 176, 255)), (1, (255, 246, 255))))
        inside = np.clip((1 - d) * 9, 0, 1)[..., None]
        rim = np.exp(-((d - 1.02) / 0.055) ** 2) + 0.55 * np.exp(-((d - 1.05) / 0.17) ** 2)
        return c * (1 - inside) + col * inside + rim[..., None] * np.array([230.0, 130, 255])

    a.shade(fn)
    for i in range(18):  # the frame's stones
        an = TAU * i / 18
        x, y = cx + math.cos(an) * 16.8, cy + math.sin(an) * 24.4
        s = 1.8
        a.poly(rot([(x - s, y - s * 1.3), (x + s, y - s * 1.1), (x + s * 0.9, y + s * 1.2), (x - s * 0.9, y + s * 1.1)], an, x, y), (42, 30, 66), line=(16, 10, 30), width=0.3)
        gl = 0.5 + 0.5 * math.sin(TAU * t + i * TAU / 6)
        a.rect(x - 0.45, y - 0.45, x + 0.45, y + 0.45, mix((90, 40, 160), (255, 190, 255), gl))
    rnd = random.Random('portal')
    for _ in range(30):
        p, an, w = rnd.random(), rnd.uniform(0, TAU), rnd.uniform(0.6, 1.4)
        u = (t + p) % 1
        r = 1.5 - 1.4 * u
        x, y = cx + math.cos(an + u * 3 * w) * 14.6 * r, cy + math.sin(an + u * 3 * w) * 21.6 * r
        a.ell(x, y, 0.62 * (1 - u) + 0.16, fill=(255, 220, 255, round(255 * min(1, u * 5))))


def rainbow(a, t):
    """Silky waves of every colour rolling down the cape."""

    def fn(x, y, c):
        w = y / 64 * 1.0 + 0.09 * np.sin(x * 0.2 + TAU * t) + 0.05 * np.sin(x * 0.37 - TAU * t + 1.3) - t
        hue = (w % 1.0) * 6
        r = np.clip(np.abs((hue - 3) % 6 - 3) - 1, 0, 1)
        g = np.clip(np.abs((hue - 5) % 6 - 3) - 1, 0, 1)
        b = np.clip(np.abs((hue - 1) % 6 - 3) - 1, 0, 1)
        fold = 0.5 + 0.5 * np.sin((w * 7 + 0.12 * np.sin(x * 0.3)) * TAU)
        col = np.stack([r, g, b], -1) * 200 + 40
        shine = np.clip(fold, 0, 1) ** 6
        return col * (0.66 + 0.42 * fold)[..., None] + shine[..., None] * 90

    a.shade(fn)
    rnd = random.Random('rainbow')
    for _ in range(16):
        x, y, p, s = rnd.uniform(3, 37), rnd.uniform(3, 61), rnd.random(), rnd.uniform(0.9, 2.1)
        v = max(0.0, math.sin(TAU * (t + p)))
        if v > 0.05:
            s *= v
            a.poly([(x, y - s), (x + s * 0.18, y - s * 0.18), (x + s, y), (x + s * 0.18, y + s * 0.18), (x, y + s), (x - s * 0.18, y + s * 0.18), (x - s, y), (x - s * 0.18, y - s * 0.18)], (255, 255, 255, 240))
    a.hammer(23, 20, 31, tint=(255, 255, 255), glow=(60, 20, 90))


def neoncity(a, t):
    """A city at night: windows blink, signs hum, light trails run through the street."""
    a.sky((0, (10, 6, 34)), (0.4, (92, 26, 140)), (0.72, (255, 70, 150)), (1, (30, 8, 50)))
    a.stars(14, 1, 14, big=0.05)
    a.glow(20, 40, 28, (255, 80, 170), 0.6)
    rnd = random.Random('city')
    for layer, (base, c, win) in enumerate(((17, (92, 36, 138), 0.26), (27, (48, 20, 92), 0.4), (38, (20, 10, 48), 0.55))):
        x = -1.0 - layer
        while x < 41:
            w, h = rnd.uniform(5.4, 8.4), rnd.uniform(0, 12)
            top = base + h - 5
            a.rect(x, top, x + w, 57, c)
            if rnd.random() < 0.4:
                a.line([(x + w / 2, top), (x + w / 2, top - 3)], c, 0.4)
                if math.sin(TAU * (t * 2 + rnd.random())) > 0:
                    a.ell(x + w / 2, top - 3.2, 0.5, fill=(255, 60, 80))
            for wy in np.arange(top + 1.4, 55, 2.6):
                for wx in np.arange(x + 1, x + w - 1.2, 2.0):
                    r, p = rnd.random(), rnd.random()
                    col = rnd.choice(((255, 220, 130), (120, 230, 255), (255, 120, 210)))
                    if r < win and not (p < 0.22 and (t + p * 4.5) % 1 < 0.35):
                        a.rect(wx, wy, wx + 1.1, wy + 1.4, mix(c, col, 0.5 + 0.22 * layer))
            x += w + rnd.uniform(-0.4, 0.6)
    a.hammer(13, 20, 11.4 + 0.5 * math.sin(TAU * t), tint=(120, 240, 255), glow=(60, 220, 255), alpha=0.92 if (t * 24) % 24 not in (15, 16) else 0.6)
    lay = a.layer()
    hum = 1 if (t * 24) % 24 not in (7, 9, 10) else 0
    a.rect(4.6, 36, 7.6, 49, (255, 40, 160), on=lay)
    a.rect(5.1, 36.5, 7.1, 48.5, (20, 6, 36), on=lay)
    for i in range(4):
        a.rect(5.5, 37.4 + i * 2.9, 6.7, 39.2 + i * 2.9, (80, 240, 255) if hum or i != 2 else (40, 60, 90), on=lay)
    a.ell(32.4, 38, 3.2, line=(80, 240, 255), width=0.6, on=lay)
    a.poly([(31.3, 36.2), (34.2, 38), (31.3, 39.8)], (255, 226, 80), on=lay)
    a.put(lay.copy(), blur=1.1)
    a.put(lay)
    a.rect(-1, 56.4, 41, 66, (10, 6, 24))
    a.shade(lambda x, y, c: np.where((y > 56.4)[..., None], c + (np.exp(-np.abs(y - 57) / 3.4) * (0.6 + 0.4 * np.sin(x * 0.8 + 3 * np.sin(y))))[..., None] * np.array([110.0, 24, 90]), c))
    for y, c, n, off in ((58.4, (255, 60, 70), 1, 0.1), (59.6, (255, 60, 70), 2, 0.6), (61.4, (255, 246, 210), -1, 0.3), (62.7, (255, 246, 210), -2, 0.8)):
        x = ((t * n + off) % 1) * 62 - 11
        m = -1 if n > 0 else 1
        for i in range(8):
            a.line([(x + m * i * 1.6, y), (x + m * (i + 1) * 1.6, y)], (*c, 235 - i * 28), 0.55)


def reef(a, t):
    """Under the sea: rays of light, swaying weed, corals and fish swimming by."""
    a.sky((0, (70, 200, 224)), (0.45, (20, 120, 180)), (1, (6, 34, 86)))

    def rays(x, y, c):
        v = 0.5 + 0.5 * np.sin((x - y * 0.34) * 0.5 + 1.1 * np.sin(TAU * t) + 0.6 * np.sin(x * 0.21 - TAU * t))
        return c + (np.clip(v - 0.45, 0, 1) * np.clip(1 - y / 46, 0, 1))[..., None] * np.array([110.0, 130, 110])

    a.shade(rays)
    a.poly([(-1, 57), (9, 54.6), (20, 57), (31, 55), (41, 57.4), (41, 66), (-1, 66)], (214, 184, 130))
    a.poly([(-1, 60), (12, 58), (25, 60.6), (41, 58.6), (41, 66), (-1, 66)], (184, 150, 104))
    for x, h, c in ((4, 24, (26, 132, 84)), (7.4, 16, (60, 176, 104)), (35.6, 27, (26, 132, 84)), (32, 15, (60, 176, 104)), (38.4, 17, (60, 176, 104))):
        pts = [(x + (i / 10) ** 1.4 * 2.4 * math.sin(TAU * t + i * 0.55 + x), 58 - h * i / 10) for i in range(11)]
        for i in range(10):
            a.line([pts[i], pts[i + 1]], c, 1.5 - i * 0.12)
        for i in range(1, 10, 2):
            m = 1 if i % 4 == 1 else -1
            a.line([pts[i], (pts[i][0] + m * 1.8, pts[i][1] - 1.5)], c, 0.8)
    for x, y, s, c in ((13, 58, 7, (255, 110, 130)), (27, 59, 6, (255, 160, 70)), (20.4, 60, 4.6, (196, 110, 240))):
        coral(a, x, y, s, -math.pi / 2, c, 4, random.Random(x))
    for y, s, c, stripe, n, off, wob in ((14, 3.6, (255, 150, 30), (255, 250, 240), 1, 0.15, 1.6), (25, 2.6, (255, 226, 70), (40, 90, 200), -1, 0.55, 1.2), (35, 4.2, (70, 120, 255), (255, 220, 60), 1, 0.68, 1.4), (45, 2.1, (255, 110, 170), (255, 236, 244), -1, 0.05, 0.8)):
        u = (t * 1 + off) % 1
        x = -8 + 56 * u if n > 0 else 48 - 56 * u
        fish(a, x, y + wob * math.sin(TAU * (t + off)), s, n, c, stripe, math.sin(TAU * t * 3 + off * 9))
    rnd = random.Random('bubbles')
    for _ in range(16):
        x, p, s = rnd.uniform(3, 37), rnd.random(), rnd.uniform(0.4, 1.1)
        u = (t + p) % 1
        x += 0.9 * math.sin(TAU * (u * 2 + p))
        a.ell(x, 58 - u * 60, s, fill=(200, 244, 255, 70), line=(236, 252, 255), width=0.2)
        a.ell(x - s * 0.35, 58 - u * 60 - s * 0.35, s * 0.24, fill=(255, 255, 255))


def coral(a, x, y, s, ang, c, depth, rnd):
    if depth == 0:
        a.ell(x, y, s * 0.36, fill=mix(c, (255, 255, 255), 0.35))
        return
    x1, y1 = x + math.cos(ang) * s, y + math.sin(ang) * s
    a.line([(x, y), (x1, y1)], mix(c, (60, 10, 50), 0.1 * depth), 0.36 + depth * 0.3)
    for d in (-0.5, 0.42) if depth < 4 else (-0.6, 0, 0.6):
        coral(a, x1, y1, s * rnd.uniform(0.56, 0.7), ang + d + rnd.uniform(-0.1, 0.1), c, depth - 1, rnd)


def fish(a, x, y, s, way, c, stripe, tail):
    m = lambda pts: [(x + way * px * s, y + py * s) for px, py in pts]
    a.poly(m([(-0.8, 0), (-1.7, -0.75 + tail * 0.2), (-1.45, 0), (-1.7, 0.75 + tail * 0.2)]), mix(c, (0, 0, 0), 0.16))
    a.poly(m([(-0.3, -0.55), (0.2, -1.05), (0.62, -0.5)]), mix(c, (0, 0, 0), 0.16))
    a.ell(x, y, s * 1.08, s * 0.66, fill=c)
    for px, w in ((-0.36, 0.17), (0.32, 0.17)):
        h = 0.64 * math.sqrt(1 - (px / 1.08) ** 2)
        a.poly(m([(px - w, -h), (px + w, -h * 0.94), (px + w * 1.2, 0), (px + w, h * 0.94), (px - w, h)]), stripe)
    a.ell(x, y - s * 0.34, s * 0.7, s * 0.14, fill=(255, 255, 255, 70))
    a.ell(x + way * s * 0.7, y - s * 0.12, s * 0.17, fill=(255, 255, 255))
    a.ell(x + way * s * 0.75, y - s * 0.12, s * 0.1, fill=(16, 16, 30))


def equalizer(a, t):
    """Bars that jump with the beat, a pulsing speaker and rings of sound."""
    beat = max(0.0, 1 - ((t * 4) % 1) * 1.7)
    a.sky((0, (12, 6, 34)), (1, (28, 6, 52)))
    a.glow(20, 23, 22 + 5 * beat, (150, 40, 255), 0.45 + 0.35 * beat)
    for i in range(3):  # rings run out on every other beat
        u = ((t * 2) % 1 + i / 3) % 1
        a.ell(20, 23, 10 + u * 20, line=(255, 80, 220, round(200 * (1 - u))), width=0.5)
    r = 11.4 + beat * 0.7
    a.ell(20, 23, r, fill=(46, 24, 84))
    a.ell(20, 23, r, line=(120, 226, 255), width=0.6)
    a.ell(20, 23, r * 0.84, fill=(16, 8, 34))
    a.ell(20, 23, r * (0.72 + 0.05 * beat), fill=(34, 18, 66))
    a.hammer(12.6 + beat * 1.6, 20, 23, glow=(255, 150, 50))
    n = 10
    rnd = random.Random('eq')
    lay = a.layer()
    for i in range(n):
        p, q = rnd.random(), rnd.random()
        v = 0.42 + 0.26 * math.sin(TAU * (t * 2 + p)) + 0.2 * math.sin(TAU * (t * 3 + q)) + 0.24 * beat * (1 - abs(i - 4.5) / 7)
        bars = max(1, min(12, round(v * 12)))
        x = 2.4 + i * 3.55
        for b in range(12):
            y = 60 - b * 1.9
            c = mix((60, 230, 255), (255, 60, 200), b / 8) if b < 8 else mix((255, 60, 200), (255, 226, 80), (b - 8) / 3)
            a.rect(x, y - 1.35, x + 2.9, y, c if b < bars else (36, 20, 62), on=lay)
    a.put(lay.copy(), blur=0.8, alpha=0.6)
    a.put(lay)


def fireworks(a, t):
    """Fireworks over a dark hill – four bursts, one after another."""
    a.sky((0, (10, 12, 44)), (0.6, (44, 36, 104)), (0.85, (140, 70, 130)), (1, (60, 40, 96)))
    a.stars(26, 1, 40, big=0.04)
    lay = a.layer()
    for i, (x, y, r, c, c2) in enumerate(((12, 17, 15, (255, 80, 100), (255, 236, 160)), (27, 27, 16, (70, 210, 255), (240, 252, 255)), (14, 36, 13.4, (140, 255, 110), (255, 252, 190)), (28, 12, 13.4, (240, 110, 255), (255, 226, 255)))):
        u = (t - i / 4) % 1
        if u < 0.16:  # the rocket
            v = u / 0.16
            yy = 60 + (y - 60) * v
            a.line([(x, yy + 5 * (1 - v)), (x, yy)], (255, 230, 170), 0.44, on=lay)
        elif u < 0.86:
            v = (u - 0.16) / 0.7
            grow = 1 - (1 - v) ** 2.6
            fade = 1 - v ** 3
            for ring_i, (rr, n) in enumerate(((1, 18), (0.62, 12), (0.3, 7))):
                for j in range(n):
                    an = TAU * j / n + ring_i * 0.3
                    d1 = r * rr * grow
                    d0 = max(0.0, d1 - r * rr * 0.34 * (1 - v * 0.6))
                    drop = 3.6 * v * v
                    p1 = (x + math.cos(an) * d1, y + math.sin(an) * d1 + drop)
                    a.line([(x + math.cos(an) * d0, y + math.sin(an) * d0 + drop * 0.7), p1], (*mix(c, (20, 10, 40), 1 - fade), round(255 * fade)), 0.8, on=lay)
                    if (j + int(v * 9)) % 2 == 0 or v < 0.5:
                        a.ell(*p1, 0.95 * (0.5 + fade * 0.5), fill=(*c2, round(255 * fade)), on=lay)
            if v < 0.2:
                a.ell(x, y, 3 * (1 - v * 5) + 0.4, fill=(255, 255, 255, 235), on=lay)
    a.put(lay.copy(), blur=1.8)
    a.put(lay.copy(), blur=0.7, alpha=0.8)
    a.put(lay)
    a.poly([(-1, 54), (8, 50.4), (18, 52.6), (27, 49.4), (41, 53), (41, 66), (-1, 66)], (14, 10, 30))
    for x, h in ((5, 6), (9, 4.4), (30, 6.4), (34.6, 5), (26, 4)):
        a.fir(x, 53.4, h, (10, 7, 24))
    for x in (15, 18.6, 22):  # friends watching
        a.ell(x, 50.9, 0.9, fill=(8, 5, 18))
        a.rect(x - 1.1, 51.6, x + 1.1, 55, (8, 5, 18), r=0.6)
    a.line([(18.6, 52.6), (21, 49.4)], (8, 5, 18), 0.5)


# id: (Polish name, English name, painter, trim, older clients show)
MOVING = {
    'lava': ('Lawa', 'Lava', lava, (255, 130, 40), 'ember'),
    'digital': ('Cyfrowy deszcz', 'Digital Rain', digital, (70, 255, 150), 'frost'),
    'winternight': ('Zimowa noc', 'Winter Night', winternight, (226, 238, 255), 'frost'),
    'storm': ('Burza nad morzem', 'Storm at Sea', storm, (190, 206, 255), 'royal'),
    'portal': ('Portal', 'Portal', portal, (226, 130, 255), 'royal'),
    'rainbow': ('Tęczowe fale', 'Rainbow Waves', rainbow, (255, 255, 255), 'gold'),
    'neoncity': ('Neonowe miasto', 'Neon City', neoncity, (255, 70, 170), 'royal'),
    'reef': ('Rafa koralowa', 'Coral Reef', reef, (150, 240, 250), 'frost'),
    'equalizer': ('Mocny bas', 'Heavy Bass', equalizer, (255, 80, 220), 'royal'),
    'fireworks': ('Fajerwerki', 'Fireworks', fireworks, (255, 226, 150), 'crimson'),
}


def moving_face(cid, t, size=(60, 96)):
    a = Art(cid, k=6)
    MOVING[cid][2](a, t)
    return a.im.resize(size, Image.LANCZOS).convert('RGBA')


# ───────────────────────────── the cape layout ─────────────────────────────

def layout(picture, trim, s, frame):
    """The 64 × 32 cape layout at `s` pixels a texel with `picture` outside, quieter inside, and on the elytra's wings."""
    im = Image.new('RGBA', (64 * s, 32 * s), (0, 0, 0, 0))
    dim = lambda p, v: Image.merge('RGBA', [*(c.point(lambda q: round(q * v)) for c in p.split()[:3]), p.getchannel('A')])
    face_im = picture.resize((10 * s, 16 * s), Image.LANCZOS) if picture.size != (10 * s, 16 * s) else picture.copy()
    d = ImageDraw.Draw(face_im)
    for i in range(frame):
        d.rectangle((i, i, 10 * s - 1 - i, 16 * s - 1 - i), outline=(*trim, 255))
    edge = Image.new('RGBA', (22 * s, s), (*mix(trim, (0, 0, 0), 0.45), 255))
    im.paste(edge.crop((0, 0, 20 * s, s)), (s, 0))
    side = Image.new('RGBA', (s, 16 * s), (*mix(trim, (0, 0, 0), 0.45), 255))
    im.paste(side, (0, s))
    im.paste(side, (11 * s, s))
    im.paste(face_im, (s, s))
    im.paste(dim(picture.resize((10 * s, 16 * s), Image.LANCZOS), 0.6), (12 * s, s))  # inside
    # The elytra (a 10 × 20 × 2 wing at 22, 0): the middle of the picture on both of its faces, the trim on its edges.
    im.paste((*mix(trim, (0, 0, 0), 0.45), 255), (22 * s, 0, 46 * s, 22 * s))
    big = picture.resize((round(12.5 * s), 20 * s), Image.LANCZOS)
    cut = (big.width - 10 * s) // 2
    wing = big.crop((cut, 0, cut + 10 * s, 20 * s))
    d = ImageDraw.Draw(wing)
    for i in range(frame):
        d.rectangle((i, i, 10 * s - 1 - i, 20 * s - 1 - i), outline=(*trim, 255))
    im.paste(wing, (24 * s, 2 * s))
    im.paste(wing, (36 * s, 2 * s))
    return im


def still_cape(cid):
    """One still cape in the cape layout, 512 × 256."""
    return layout(face(cid), STILL[cid][3], 8, 2)


def moving_strip(cid):
    """One moving cape: FRAMES layouts of 384 × 192, one under the other."""
    strip = Image.new('RGBA', (384, 192 * FRAMES), (0, 0, 0, 0))
    for f in range(FRAMES):
        strip.paste(layout(moving_face(cid, f / FRAMES), MOVING[cid][3], 6, 1), (0, 192 * f))
    return strip


def save_palette(im, path):
    """Saved with 255 colours and one see-through one – a fifth of the size, the same picture to the eye."""
    alpha = im.getchannel('A')
    pal = im.convert('RGB').quantize(255, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    a = np.asarray(pal).copy()
    a[np.asarray(alpha) == 0] = 255
    out = Image.fromarray(a, 'P')
    p = (pal.getpalette() or [])[:765]
    out.putpalette(p + [0] * (768 - len(p)))
    out.save(path, optimize=True, transparency=255)


def face(cid):
    """The outside of a still cape: 80 × 128 pixels."""
    _, _, paint, _, _ = STILL[cid]
    a = Art(cid)
    paint(a)
    return a.im.resize((W * 2, H * 2), Image.LANCZOS).convert('RGBA')


def main():
    args = sys.argv[1:]
    if '--sheet' not in args:
        print(__doc__)
        return
    out = args[args.index('--sheet') + 1]
    ids = args[args.index('--sheet') + 2:] or list(STILL)
    if ids[0] in MOVING or ids == ['moving']:
        ids = list(MOVING) if ids == ['moving'] else ids
        n = 8
        sheet = Image.new('RGB', (128 * n, 200 * len(ids)), (40, 40, 44))
        for j, cid in enumerate(ids):
            for i in range(n):
                sheet.paste(moving_face(cid, i / n).resize((120, 192), Image.LANCZOS), (i * 128 + 4, j * 200 + 4))
        sheet.save(out)
        return
    cols = 9
    cw, ch = 176, 290
    sheet = Image.new('RGB', (cw * min(cols, len(ids)), ch * -(-len(ids) // cols)), (40, 40, 44))
    d = ImageDraw.Draw(sheet)
    for i, cid in enumerate(ids):
        f = face(cid).resize((160, 256), Image.LANCZOS)
        x, y = i % cols * cw + 8, i // cols * ch + 8
        sheet.paste(f, (x, y))
        d.text((x, y + 262), cid, fill=(230, 230, 230))
    sheet.save(out)


if __name__ == '__main__':
    main()
