#!/usr/bin/env python3
"""Draws the 24 graffiti of Hammer Client (module „Graffiti”, core/Sprays.java) – every one drawn here in code: fat dark
outlines, bright fills with a cel shade and a shine, a white and a coloured outline round the whole picture like a
sticker or a throw-up on a wall, paint drips, a cloud or a splash behind it, overspray speckle and a little grain.
Nothing is taken from a game, a font or a brand; the hammer is our own mark (tools/brand/mark.svg).

    python3 tools/gen_sprays.py [--sheet <png>] [--only id,id]     (from hammer-client/)

Writes
  common/src/main/resources/assets/hammerclient/textures/sprays/<id>.png (+ .mcmeta: smooth), 256 × 384: the picture at
      256 px and under it at 128 and 64 px – the game takes the size that fits the distance, so a far one does not
      shimmer (Sprays.level); one file each, so only the graffiti somebody uses are loaded;
  hammer-launcher/src/renderer/assets/sprays/<id>.png (256 × 256, see-through) for the launcher and the website.
"""
import json
import math
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as ndi
from scipy.spatial import cKDTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gen_logo  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, 'common/src/main/resources/assets/hammerclient')
LAUNCHER = os.path.join(os.path.dirname(ROOT), 'hammer-launcher/src/renderer/assets/sprays')

CELL = 256
MIST = 17      # free room round the solid paint (of the 512)
K = 2          # pictures are designed round a 512 × 512 square and drawn K times bigger, then fitted into their cell
OFF = 70       # room round that square, so nothing is cut off
N = (512 + 2 * OFF) * K
OUT = 1024     # the fitted picture, before it is scaled down to a cell
INK = '#160f1e'


# ───────────── masks: float arrays N × N, 0 or 1 ─────────────

def _draw(fn):
    im = Image.new('L', (N, N), 0)
    fn(ImageDraw.Draw(im))
    return np.asarray(im, dtype=np.float32) / 255.0


def poly(pts):
    return _draw(lambda d: d.polygon([((x + OFF) * K, (y + OFF) * K) for x, y in pts], fill=255))


def spline(pts, closed=True, steps=16):
    """A smooth curve through the points (Catmull–Rom)."""
    n = len(pts)
    out = []
    for i in range(n if closed else n - 1):
        p0 = pts[(i - 1) % n] if closed or i > 0 else pts[0]
        p1, p2 = pts[i], pts[(i + 1) % n]
        p3 = pts[(i + 2) % n] if closed or i + 2 < n else pts[-1]
        for s in range(steps):
            t = s / steps
            out.append(tuple(0.5 * (2 * p1[k] + (p2[k] - p0[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t
                                    + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t ** 3) for k in (0, 1)))
    if not closed:
        out.append(pts[-1])
    return out


def blob(pts):
    return poly(spline(pts))


def ell(cx, cy, rx, ry=None, rot=0):
    ry = rx if ry is None else ry
    c, s = math.cos(math.radians(rot)), math.sin(math.radians(rot))
    pts = []
    for i in range(96):
        a = i * math.tau / 96
        x, y = math.cos(a) * rx, math.sin(a) * ry
        pts.append((cx + x * c - y * s, cy + x * s + y * c))
    return poly(pts)


def stroke(pts, w0, w1=None, smooth=True, closed=False, square=False):
    """A fat line along the points, `w0` wide at the start and `w1` at the end (round ends)."""
    w1 = w0 if w1 is None else w1
    path = spline(pts, closed=closed, steps=24) if smooth and len(pts) > 2 else list(pts)
    # even steps along the line
    dense = []
    for a, b in zip(path, path[1:] + ([path[0]] if closed else [])):
        n = max(1, int(math.hypot(b[0] - a[0], b[1] - a[1]) / 1.0))
        dense += [(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n) for i in range(n)]
    dense.append(path[0] if closed else path[-1])

    def go(d):
        m = len(dense) - 1
        for i, (x, y) in enumerate(dense):
            x, y = x + OFF, y + OFF
            r = (w0 + (w1 - w0) * i / max(1, m)) / 2 * K
            d.ellipse((x * K - r, y * K - r, x * K + r, y * K + r), fill=255)
    return _draw(go)


def box(x, y, w, h, r=0):
    x, y = x + OFF, y + OFF
    return _draw(lambda d: d.rounded_rectangle((x * K, y * K, (x + w) * K, (y + h) * K), radius=r * K, fill=255))


def star(cx, cy, r0, r1, n, rot=-90, jitter=0, seed=0):
    rnd = np.random.RandomState(seed)
    pts = []
    for i in range(n * 2):
        a = math.radians(rot + 180 * i / n)
        r = (r1 if i % 2 else r0) * (1 + (rnd.rand() - 0.5) * jitter)
        pts.append((cx + math.cos(a) * r, cy + math.sin(a) * r))
    return poly(pts)


def union(*ms):
    out = ms[0]
    for m in ms[1:]:
        out = np.maximum(out, m)
    return out


def minus(a, *bs):
    for b in bs:
        a = np.minimum(a, 1 - b)
    return a


def both(a, b):
    return np.minimum(a, b)


def shift(m, dx, dy):
    dx, dy = int(round(dx * K)), int(round(dy * K))
    out = np.zeros_like(m)
    h, w = m.shape
    out[max(0, dy):h + min(0, dy), max(0, dx):w + min(0, dx)] = m[max(0, -dy):h - max(0, dy), max(0, -dx):w - max(0, dx)]
    return out


def turned(m, deg, cx=256, cy=256, dx=0, dy=0, scale=1.0):
    """The mask turned round (cx, cy), scaled and moved."""
    a = math.radians(-deg)
    c, s = math.cos(a) / scale, math.sin(a) / scale
    # output (row, col) → input
    mat = np.array([[c, s], [-s, c]])
    centre = np.array([(cy + OFF) * K, (cx + OFF) * K])
    off = centre - mat @ (centre + np.array([dy * K, dx * K]))
    return (ndi.affine_transform(m, mat, offset=off, order=1) > 0.5).astype(np.float32)


def grown(m, r):
    """The mask grown by r (units), as a soft-edged float."""
    if m.max() <= 0:
        return m
    d = ndi.distance_transform_edt(m < 0.5) / K
    return np.clip((r - d) * K + 0.5, 0, 1).astype(np.float32)


def shrunk(m, r):
    d = ndi.distance_transform_edt(m > 0.5) / K
    return np.clip((d - r) * K + 0.5, 0, 1).astype(np.float32)


def soft(m, r):
    return ndi.gaussian_filter(m, r * K)


def bounds(m):
    ys, xs = np.where(m > 0.5)
    return (xs.min() / K - OFF, ys.min() / K - OFF, xs.max() / K - OFF, ys.max() / K - OFF) if len(xs) else (0, 0, 512, 512)


def rgb(h):
    if not isinstance(h, str):
        return np.array(h, dtype=np.float32)
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)], dtype=np.float32)


YY, XX = np.mgrid[0:N, 0:N].astype(np.float32) / K - OFF


def ramp(m, stops, angle=90):
    """Colours along a line over the mask's own box: angle 90 = from the top down."""
    x0, y0, x1, y1 = bounds(m)
    a = math.radians(angle)
    ux, uy = math.cos(a), math.sin(a)
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    half = max(1e-3, abs(ux) * (x1 - x0) / 2 + abs(uy) * (y1 - y0) / 2)
    t = np.clip(((XX - cx) * ux + (YY - cy) * uy) / half * 0.5 + 0.5, 0, 1)
    cols = [rgb(c) for c in stops]
    pos = np.linspace(0, 1, len(cols))
    return np.stack([np.interp(t, pos, [c[k] for c in cols]) for k in range(3)], axis=-1).astype(np.float32)


def radial(cx, cy, r, stops):
    t = np.clip(np.hypot(XX - cx, YY - cy) / r, 0, 1)
    cols = [rgb(c) for c in stops]
    pos = np.linspace(0, 1, len(cols))
    return np.stack([np.interp(t, pos, [c[k] for c in cols]) for k in range(3)], axis=-1).astype(np.float32)


def dots(step=9, r=3.0, angle=30):
    """A halftone: dots on a turned grid."""
    a = math.radians(angle)
    u = (XX * math.cos(a) + YY * math.sin(a)) / step
    v = (-XX * math.sin(a) + YY * math.cos(a)) / step
    return (np.hypot(u - np.floor(u) - 0.5, v - np.floor(v) - 0.5) * step < r).astype(np.float32)


# ───────────── a layer of paint ─────────────

class Paint:
    def __init__(self):
        self.c = np.zeros((N, N, 3), dtype=np.float32)
        self.a = np.zeros((N, N), dtype=np.float32)

    def put(self, m, colour, alpha=1.0):
        if isinstance(colour, (str, tuple, list)):
            colour = np.broadcast_to(rgb(colour), (N, N, 3))
        m = m * alpha
        out = m + self.a * (1 - m)
        k = np.where(out > 1e-6, m / np.maximum(out, 1e-6), 0)[..., None]
        self.c = colour * k + self.c * (1 - k)
        self.a = out
        return self

    def over(self, other):
        return self.put(other.a, other.c)

    def shape(self, m, colour, ink=INK, w=9, shade=None, amt=0.34, by=(9, 11), shine=0.55, rim=7, tone=None, angle=90):
        """
        One part of a picture: a dark outline `w` wide, the fill (a colour or a list from top to bottom), a cel shade
        along its lower right side, a line of shine along the upper left.
        """
        if w > 0:
            self.put(grown(m, w), ink)
        fill = ramp(m, colour, angle) if isinstance(colour, (list, tuple)) and isinstance(colour[0], str) else colour
        self.put(m, fill)
        if amt > 0:
            dark = minus(m, shift(m, -by[0], -by[1]))
            self.put(dark, shade if shade else ink, amt)
            if tone:
                self.put(both(minus(m, shift(m, -by[0] * 2.2, -by[1] * 2.2)), dots(tone, tone * 0.33)), shade if shade else ink, amt)
        if shine > 0:
            ins = shrunk(m, rim)
            self.put(minus(ins, shift(ins, 4.5, 5.5)), '#ffffff', shine)
        return self

    def gloss(self, *ms, alpha=0.92):
        for m in ms:
            self.put(m, '#ffffff', alpha)
        return self


def noise(seed, *octaves):
    rnd = np.random.RandomState(seed)
    out = np.zeros((N, N), dtype=np.float32)
    for r, k in octaves:
        n = ndi.gaussian_filter(rnd.rand(N, N).astype(np.float32), r * K, mode='wrap')
        n = (n - n.mean()) / (n.std() + 1e-6)
        out += n * k
    return out


# ───────────── things that stand behind a picture ─────────────

def cloud(puffs):
    """A bubble cloud of circles (x, y, r)."""
    return union(*[ell(x, y, r) for x, y, r in puffs])


def splat(seed, cx=256, cy=256, r=150, arms=15, reach=1.4):
    """A paint splash: a wobbly blob with arms that end in drops, and loose drops round it."""
    rnd = np.random.RandomState(seed)
    ms = [blob([(cx + math.cos(i * math.tau / 18) * r * (0.86 + rnd.rand() * 0.2), cy + math.sin(i * math.tau / 18) * r * (0.86 + rnd.rand() * 0.2)) for i in range(18)])]
    for i in range(arms):
        a = (i + rnd.rand() * 0.7) * math.tau / arms
        far = r * (1.05 + rnd.rand() * (reach - 1.05))
        w = 9 + rnd.rand() * 15
        p0 = (cx + math.cos(a) * r * 0.7, cy + math.sin(a) * r * 0.7)
        p1 = (cx + math.cos(a) * far, cy + math.sin(a) * far)
        ms.append(stroke([p0, p1], w * 2.2, w * 0.7, smooth=False))
        ms.append(ell(p1[0], p1[1], w * 0.72))
        if rnd.rand() < 0.6:
            f2 = far + w + 6 + rnd.rand() * 16
            ms.append(ell(cx + math.cos(a) * f2, cy + math.sin(a) * f2, 3 + rnd.rand() * 6))
    return union(*ms)


# ───────────── the whole picture ─────────────

def drips(m, seed, spots, width=(7, 12), length=(26, 70), floor=500):
    """Paint running down from the lower edge of the mask at the x of `spots`."""
    rnd = np.random.RandomState(seed)
    out = []
    for x in spots:
        col = np.where(m[:, min(N - 1, max(0, int((x + OFF) * K)))] > 0.5)[0]
        if not len(col):
            continue
        y = col.max() / K - OFF
        w = width[0] + rnd.rand() * (width[1] - width[0])
        ln = min(length[0] + rnd.rand() * (length[1] - length[0]), floor - y - w * 0.7)
        if ln < 8:
            continue
        # it leaves the edge wide, gets thin and ends in a drop
        out.append(stroke([(x, y - 10), (x, y + ln * 0.35)], w * 1.5, w * 0.8, smooth=False))
        out.append(stroke([(x, y), (x, y + ln)], w * 0.8, w * 0.8, smooth=False))
        out.append(ell(x, y + ln, w * 0.66, w * 0.86))
    return union(*out) if out else np.zeros((N, N), dtype=np.float32)


def finish(front, back=None, white='#fff7ea', halo='#ff4fa0', fog=None, seed=1, w1=9, w2=9, drip=(), drip_white=(), speck=130, haze=0.5, length=(26, 70)):
    """Puts the outlines, the drips, the mist and the speckle round a picture → RGBA (N × N)."""
    fog = fog or halo
    out = Paint()
    core = (front.a > 0.5).astype(np.float32)
    first = grown(core, w1)
    # small holes between the parts are closed, so the sticker has one clean edge
    first = np.maximum(first, ndi.binary_fill_holes(first > 0.5).astype(np.float32))
    second = grown((first > 0.5).astype(np.float32), w2)
    if drip:
        second = union(second, drips(second, seed, drip, length=length))
    if drip_white:
        first = union(first, drips(first, seed + 5, drip_white, width=(5, 8), length=(length[0] * 0.6, length[1] * 0.6)))
        second = union(second, grown((first > 0.5).astype(np.float32), w2 * 0.55))
    whole = second if back is None else np.maximum(second, back.a)
    solid = (whole > 0.5).astype(np.float32)
    d = ndi.distance_transform_edt(solid < 0.5) / K
    grain = noise(seed + 10, (0.8, 0.5), (3, 0.6), (12, 0.5))
    # the square of this picture: everything solid with a little room for the mist round it
    x0, y0, x1, y1 = bounds(solid)
    side = max(x1 - x0, y1 - y0) + 2 * MIST
    left, top = (x0 + x1 - side) / 2, (y0 + y1 - side) / 2
    edge = np.clip(np.minimum.reduce([XX - left, YY - top, left + side - XX, top + side - YY]) / 22, 0, 1)
    # mist of the can: thickest right at the paint, grainy, gone before the edge of the picture
    mist = np.exp(-(d / 30) ** 2) * (0.75 + 0.25 * grain) * edge
    out.put(np.clip(mist, 0, 1), fog, haze)
    # speckle: many tiny dots near the paint, a few bigger ones further off
    rnd = np.random.RandomState(seed + 20)
    im = Image.new('L', (N, N), 0)
    pen = ImageDraw.Draw(im)
    im2 = Image.new('L', (N, N), 0)
    pen2 = ImageDraw.Draw(im2)
    tries = 0
    while speck > 0 and tries < 20000:
        tries += 1
        x, y = left + 7 + rnd.rand() * (side - 14), top + 7 + rnd.rand() * (side - 14)
        px, py = (x + OFF) * K, (y + OFF) * K
        if not (0 <= px < N and 0 <= py < N):
            continue
        dd = d[int(py), int(px)]
        if dd < 2 or rnd.rand() > math.exp(-dd / 26):
            continue
        r = (0.8 + rnd.rand() ** 3 * 4.2) * K
        (pen if rnd.rand() < 0.75 else pen2).ellipse((px - r, py - r, px + r, py + r), fill=255)
        speck -= 1
    out.put(np.asarray(im, dtype=np.float32) / 255, fog, 0.95)
    out.put(np.asarray(im2, dtype=np.float32) / 255, white, 0.95)
    if back is not None:
        out.over(back)
    # the coloured outline has a lighter upper and a deeper lower side
    c = rgb(halo)
    out.put(second, ramp(second, [tuple(np.clip(c * 1.12 + 0.08, 0, 1)), tuple(c), tuple(c * 0.72)]))
    out.put(first, white)
    out.over(front)
    # paint on a wall: a little uneven, tiny misses at the rim
    tone = 1 + 0.045 * noise(seed + 30, (0.6, 0.8), (5, 0.6))
    out.c = np.clip(out.c * tone[..., None], 0, 1)
    return fit(np.dstack([out.c * out.a[..., None], out.a]), left, top, side)


def fit(pre, left, top, side):
    """The square (left, top, side) of a picture (colours times alpha) → RGBA, OUT × OUT."""
    k = side * K / OUT
    at = [((top + OFF) * K + (k - 1) / 2), ((left + OFF) * K + (k - 1) / 2)]
    t = np.dstack([ndi.affine_transform(pre[..., c], np.array([k, k]), offset=at, output_shape=(OUT, OUT), order=1) for c in range(4)])
    own = al = np.clip(t[..., 3:4], 0, 1)
    # the outermost pixels are clear: the smaller sizes lie right beside them in the texture
    al = al * rim(OUT)
    return np.dstack([np.clip(np.where(own > 1e-4, t[..., :3] / np.maximum(own, 1e-4), 0), 0, 1), al])


def rim(n):
    """1 inside, 0 at the very edge: n × n × 1."""
    d = np.minimum(np.arange(n), np.arange(n)[::-1]) / (n / 256)
    line = np.clip((d - 1) / 4, 0, 1)
    return (line[:, None] * line[None, :])[..., None]


def small(px, size):
    """RGBA float OUT × OUT → an Image of size × size (averaged with the alpha weighed in, so no dark rims)."""
    a = px[..., 3:4]
    pre = np.dstack([px[..., :3] * a, a])
    f = OUT // size
    s = pre.reshape(size, f, size, f, 4).mean(axis=(1, 3))
    al = s[..., 3:4]
    col = np.where(al > 1e-4, s[..., :3] / np.maximum(al, 1e-4), 0)
    # see-through pixels keep a neighbour's colour: the game blends between pixels
    col = bleed(col, al[..., 0])
    return Image.fromarray(np.round(np.clip(np.dstack([col, al]), 0, 1) * 255).astype(np.uint8), 'RGBA')


def bleed(col, al):
    empty = al < 0.02
    if empty.all():
        return col
    idx = ndi.distance_transform_edt(empty, return_distances=False, return_indices=True)
    return col[idx[0], idx[1]]


def paletted(im):
    """The picture with 255 colours of its own (a third of the bytes; the grain hides the steps)."""
    a = np.asarray(im).astype(np.float32) / 255
    al = a[..., 3:4].reshape(-1, 1)
    # a colour counts as much as it is seen – but a little even where it is not, for the blending at the rims
    w = np.maximum(al, 0.12)
    feat = np.hstack([a[..., :3].reshape(-1, 3) * w, al * 1.2])
    rnd = np.random.RandomState(1)
    seen = np.unique(np.round(feat * 40), axis=0) / 40
    start = seen[rnd.choice(len(seen), 255, replace=len(seen) < 255)]
    for _ in range(14):
        near = cKDTree(start).query(feat)[1]
        n = np.bincount(near, minlength=255)
        sums = np.stack([np.bincount(near, weights=feat[:, k], minlength=255) for k in range(4)], axis=1)
        start = np.where(n[:, None] > 0, sums / np.maximum(n, 1)[:, None], start)
    near = cKDTree(start).query(feat)[1]
    pal_a = np.clip(start[:, 3] / 1.2, 0, 1)
    pal_a[pal_a < 0.012] = 0
    pal = np.clip(start[:, :3] / np.maximum(pal_a, 0.12)[:, None], 0, 1)
    out = Image.fromarray(near.astype(np.uint8).reshape(a.shape[:2]), 'P')
    out.putpalette(np.round(pal * 255).astype(np.uint8).tobytes())
    return out, bytes(np.round(pal_a * 255).astype(np.uint8))


# ───────────── fat letters ─────────────

def letter(ch, x, y, w, h, fat, slant=0.0):
    """A bubble letter in the box (x, y, w, h): its skeleton as a fat line."""
    def p(*pts):
        return [(x + u * w + (0.5 - v) * slant * h, y + v * h) for u, v in pts]
    if ch == 'L':
        return union(stroke(p((0.14, 0.0), (0.1, 0.96)), fat, smooth=False), stroke(p((0.1, 0.98), (0.92, 0.94)), fat, smooth=False))
    if ch == 'O':
        return minus(ell(x + w / 2, y + h / 2, w / 2 + fat / 2, h / 2 + fat / 2), ell(x + w / 2, y + h / 2, max(4, w / 2 - fat / 2), max(6, h / 2 - fat / 2)))
    if ch == 'R':
        return union(stroke(p((0.08, 0.0), (0.05, 1.0)), fat, smooth=False), stroke(p((0.08, 0.02), (0.62, 0.02), (0.92, 0.26), (0.62, 0.52), (0.1, 0.54)), fat),
                     stroke(p((0.42, 0.54), (0.95, 1.0)), fat, smooth=False))
    if ch == 'I':
        return stroke(p((0.5, 0.0), (0.5, 1.0)), fat, smooth=False)
    if ch == 'P':
        return union(stroke(p((0.1, 0.0), (0.08, 1.0)), fat, smooth=False), stroke(p((0.1, 0.02), (0.64, 0.02), (0.95, 0.28), (0.64, 0.56), (0.12, 0.58)), fat))
    if ch == 'B':
        return union(stroke(p((0.08, 0.0), (0.08, 1.0)), fat, smooth=False), stroke(p((0.08, 0.02), (0.6, 0.02), (0.82, 0.24), (0.6, 0.47), (0.12, 0.48)), fat),
                     stroke(p((0.12, 0.49), (0.66, 0.49), (0.95, 0.74), (0.66, 0.98), (0.08, 0.98)), fat))
    if ch == 'M':
        return stroke(p((0.02, 1.0), (0.1, 0.0), (0.5, 0.62), (0.9, 0.0), (0.98, 1.0)), fat, smooth=False)
    raise ValueError(ch)


def big_g(cx, cy, rx, ry, fat, slant=0.1):
    """A G nobody takes for a 6: a wide open gap on the upper right and a straight bar under it."""
    def at(u, v):
        return cx + u * rx - v * slant * ry, cy + v * ry

    def egg(ax, ay, n=2.7):
        pts = []
        for i in range(120):
            c, s = math.cos(i * math.tau / 120), math.sin(i * math.tau / 120)
            pts.append((math.copysign(abs(c) ** (2 / n), c) * ax, math.copysign(abs(s) ** (2 / n), s) * ay))
        return poly([(cx + x - y * slant, cy + y) for x, y in pts])

    c = minus(egg(rx, ry), egg(rx - fat, ry - fat * 0.92), poly([at(0.02, -0.34), at(1.5, -0.62), at(1.5, 0.02), at(0.02, 0.02)]))
    bar = poly([at(-0.1, 0.02), at(1.1, 0.02), at(1.1, 0.7), at(1 - fat / rx, 0.7), at(1 - fat / rx, 0.36), at(-0.1, 0.36)])
    m = union(c, both(bar, egg(rx + 4, ry + 4)))
    return (grown(shrunk(m, 7), 7) > 0.5).astype(np.float32)


def block(front, m, colours, side, depth=(12, 15), w=9, **kw):
    """A letter or a sign with a thick side to the lower right, drawn before its face."""
    n = 14
    body = m
    for i in range(1, n + 1):
        body = np.maximum(body, shift(m, depth[0] * i / n, depth[1] * i / n))
    front.put(grown(body, w), INK)
    front.put(body, side)
    front.shape(m, colours, w=w * 0.62, **kw)


# ───────────── the 24 pictures ─────────────

def eye_shine(p, x, y, r):
    p.put(ell(x - r * 0.3, y - r * 0.35, r * 0.34), '#ffffff')
    p.put(ell(x + r * 0.3, y + r * 0.35, r * 0.16), '#ffffff', 0.85)


def back_shape(m, colours, line, w=8, shade=0.25):
    """Something behind the picture (a cloud, a splash): flat paint with an outline and dots."""
    b = Paint()
    b.shape(m, colours, ink=line, w=w, shade=line, amt=shade, by=(10, 12), shine=0.35, tone=10)
    return b


def spray_hammer():
    f = Paint()
    size = 430
    im = Image.new('RGBA', (N, N), (0, 0, 0, 0))
    mark = gen_logo.mark(size * K, pad=0, sparks=False)
    im.paste(mark, ((N - size * K) // 2, (N - size * K) // 2), mark)
    px = np.asarray(im, dtype=np.float32) / 255
    m = (px[..., 3] > 0.5).astype(np.float32)
    f.put(grown(m, 9), INK)
    # the mark's own faces, a little brighter – paint, not metal
    f.put(m, np.clip((px[..., :3] - 0.5) * 1.22 + 0.53, 0, 1) * np.array([1.0, 0.97, 0.9], dtype=np.float32))
    f.put(minus(m, shift(m, 5, 6)), '#fff3d0', 0.75)
    f.put(minus(m, shift(m, -7, -8)), '#3a1206', 0.35)
    b = back_shape(union(splat(7, 256, 262, 150, 17, 1.42)), ['#ffd23e', '#ff8a1c', '#f2431b'], '#7a1408')
    for x, y, r in ((110, 150, 20), (418, 380, 24), (404, 128, 12), (96, 330, 12)):
        f.shape(star(x, y, r, r * 0.34, 4), '#fff2b8', w=5, amt=0, shine=0)
    return finish(f, b, white='#fff7e6', halo='#ff7a14', seed=3, drip=(150, 172, 330), drip_white=(214,), fog='#ff9a2e')


def spray_gg():
    f = Paint()
    top = ['#f4ff6a', '#6df03c', '#12b84a']
    block(f, big_g(366, 272, 100, 126, 56), top, '#5a1fb0', depth=(13, 17), shade='#0a5a3a', shine=0.8, rim=9)
    block(f, big_g(152, 224, 114, 144, 62), top, '#5a1fb0', depth=(13, 17), shade='#0a5a3a', shine=0.8, rim=9)
    f.gloss(ell(82, 162, 9, 21, 20), ell(70, 204, 6, 9, 8), ell(304, 214, 8, 17, 20), ell(301, 248, 5, 8))
    f.shape(star(408, 116, 34, 11, 4), '#ffffff', w=7, amt=0, shine=0)
    f.shape(star(78, 398, 24, 8, 4), '#ffffff', w=6, amt=0, shine=0)
    b = back_shape(cloud([(120, 200, 92), (210, 120, 76), (320, 130, 82), (410, 210, 74), (400, 320, 76), (300, 370, 74), (190, 376, 82), (96, 310, 74), (256, 250, 130)]),
                   ['#ff8fd6', '#ff3fa8', '#c81f9a'], '#4a0a56')
    return finish(f, b, halo='#ffe03a', white='#ffffff', seed=11, drip=(120, 176, 300, 372), fog='#ff5cc0', w2=7)


def spray_smile():
    f = Paint()
    face = blob([(256, 70), (350, 88), (424, 160), (440, 254), (412, 350), (340, 418), (254, 434), (164, 416), (94, 346), (70, 254), (92, 158), (162, 90)])
    face = union(face, drips(face, 4, (150, 190, 318, 356), width=(18, 26), length=(26, 56), floor=478))
    f.shape(face, ['#fff36b', '#ffd21c', '#ff9d0c'], w=12, shade='#c2410c', amt=0.55, by=(16, 18), shine=0.85, rim=11, tone=11)
    for x in (184, 322):
        f.shape(ell(x, 200, 32, 50, 4 if x < 256 else -4), '#1b1220', w=6, amt=0, shine=0)
        f.gloss(ell(x - 9, 176, 11, 16), ell(x + 11, 224, 5, 7))
    f.put(stroke([(140, 132), (172, 112), (210, 120)], 13, 9), INK)
    f.put(stroke([(300, 116), (338, 104), (374, 126)], 9, 13), INK)
    mouth = blob([(112, 272), (180, 292), (256, 298), (332, 290), (402, 266), (388, 330), (330, 384), (252, 396), (174, 380), (124, 330)])
    f.shape(mouth, ['#7a1030', '#3a0620'], w=9, amt=0, shine=0)
    f.put(both(mouth, ell(262, 402, 84, 52)), '#ff6f91')
    f.put(both(mouth, stroke([(262, 356), (262, 400)], 6, 4, smooth=False)), '#c2335c')
    teeth = both(mouth, poly([(100, 250), (410, 250), (410, 308), (330, 326), (256, 332), (180, 326), (100, 306)]))
    f.put(teeth, '#ffffff')
    for x in (150, 196, 256, 316, 362):
        f.put(both(teeth, box(x - 2, 250, 4, 90)), '#b9c3d8')
    f.put(minus(teeth, shift(teeth, 0, -9)), '#a9bbd8', 0.8)
    f.gloss(ell(122, 160, 11, 30, 36), ell(101, 208, 7, 11, 8))
    f.put(both(face, ell(108, 252, 22, 13, -14)), '#ff7a3c', 0.6)
    f.put(both(face, ell(408, 248, 22, 13, 14)), '#ff7a3c', 0.6)
    return finish(f, None, halo='#18c8ff', white='#ffffff', seed=5, drip=(120, 238, 400), length=(18, 40), haze=0.6)


def spray_arrow():
    f = Paint()
    # a wild arrow: the tail winds up from the left, the head points to the upper right, two spurs on the way
    tail = stroke([(58, 360), (94, 424), (170, 420), (214, 352), (262, 330), (306, 268), (336, 210)], 50, 74)
    spur = poly([(64, 392), (26, 290), (96, 330)])
    spur2 = poly([(236, 356), (310, 452), (322, 356), (296, 300)])
    head = poly([(214, 172), (470, 50), (420, 330), (366, 268), (322, 232), (280, 210)])
    m = union(tail, spur, spur2, head)
    m = (grown(shrunk(m, 5), 6) > 0.5).astype(np.float32)
    block(f, m, ['#b8fff6', '#22d3ee', '#1f5bff'], '#1a1a7a', depth=(14, 18), shade='#0b2a9a', shine=0.85, rim=9, amt=0.5, by=(13, 14))
    f.gloss(ell(330, 136, 30, 8, -25), ell(372, 116, 7, 6), ell(74, 372, 7, 16, -18), ell(196, 344, 16, 6, -50))
    for x, y, r in ((150, 130, 34), (420, 420, 28), (460, 366, 13), (96, 196, 15), (204, 78, 13)):
        f.shape(star(x, y, r, r * 0.33, 4), '#fff17a', w=6, amt=0, shine=0)
    b = back_shape(splat(21, 246, 262, 140, 15, 1.4), ['#ff7ad9', '#ff2f92', '#d4145a'], '#560a3c')
    return finish(f, b, halo='#ffe23a', white='#ffffff', seed=8, drip=(90, 150, 300), fog='#ff4fb0', w2=7)


def spray_crown():
    f = Paint()
    gold = ['#fff4a0', '#ffd02a', '#f08a00']
    crown = poly([(86, 372), (62, 158), (168, 262), (256, 92), (344, 262), (450, 158), (426, 372)])
    crown = (grown(shrunk(crown, 6), 6) > 0.5).astype(np.float32)
    f.shape(both(ell(256, 372, 174, 40), box(0, 330, 512, 42)), ['#8a1f1f', '#c2283a'], w=10, amt=0, shine=0)
    f.shape(crown, gold, w=12, shade='#a03c00', amt=0.55, by=(14, 15), shine=0.95, rim=11)
    # the points' balls
    for x, y, r, c in ((62, 148, 24, ['#8ff6ff', '#16a8f0']), (256, 78, 30, ['#ff9ad0', '#f01e7a']), (450, 148, 24, ['#8ff6ff', '#16a8f0'])):
        f.shape(ell(x, y, r), c, w=10, amt=0.35, by=(6, 7), shine=0)
        f.gloss(ell(x - r * 0.3, y - r * 0.36, r * 0.3, r * 0.22, -30))
    band = union(box(76, 344, 360, 58, 20))
    f.shape(band, ['#fff0a0', '#ffc21a', '#e87a00'], w=11, shade='#8a3000', amt=0.5, by=(6, 14), shine=0.9, rim=8)
    for x, c, r in ((130, ['#7dffb0', '#0fb45c'], 15), (256, ['#ff8fb8', '#e0114f'], 21), (382, ['#7dffb0', '#0fb45c'], 15)):
        f.shape(turned(box(x - r, 373 - r, r * 2, r * 2, 4), 45, x, 373), c, w=7, amt=0.4, by=(5, 6), shine=0.8, rim=4)
    for x in (193, 319):
        f.shape(ell(x, 373, 10), '#ffffff', w=6, amt=0.25, by=(3, 4), shine=0)
    # the big stone in the middle point
    f.shape(poly([(256, 196), (290, 246), (256, 306), (222, 246)]), ['#c9a4ff', '#7a2ff0', '#4a10b0'], w=8, amt=0.4, by=(8, 9), shine=0.9, rim=6)
    f.gloss(poly([(256, 210), (256, 240), (236, 244)]), alpha=0.7)
    for x, y, r in ((160, 110, 22), (366, 92, 26), (412, 440, 16)):
        f.shape(star(x, y, r, r * 0.3, 4), '#ffffff', w=6, amt=0, shine=0)
    return finish(f, None, halo='#b43cff', white='#ffffff', seed=14, drip=(110, 170, 300, 404), length=(28, 64), haze=0.6)


def spray_flame():
    f = Paint()
    outer = blob([(256, 36), (300, 106), (292, 168), (346, 146), (356, 92), (412, 176), (440, 282), (408, 388), (334, 446), (250, 456), (164, 440), (92, 372), (72, 276), (104, 190), (128, 232), (158, 214), (150, 146), (190, 84)])
    f.shape(outer, ['#ff5a1f', '#f2201c', '#b50a2a'], w=13, shade='#5c0020', amt=0.5, by=(15, 14), shine=0.7, rim=11, tone=11)
    mid = blob([(252, 138), (284, 204), (278, 252), (322, 228), (352, 262), (374, 330), (340, 402), (256, 430), (172, 404), (134, 336), (150, 268), (184, 290), (206, 262), (208, 192)])
    f.shape(mid, ['#ffd23a', '#ff9a14', '#ff6a0c'], w=0, amt=0, shine=0.5, rim=6)
    core = blob([(252, 262), (274, 304), (302, 306), (324, 350), (300, 398), (252, 412), (202, 396), (182, 350), (206, 318), (232, 304)])
    f.shape(core, ['#ffffff', '#fff28a', '#ffd23a'], w=0, amt=0, shine=0)
    # a cheeky face
    for s in (-1, 1):
        x = 256 + s * 48
        f.put(blob([(x + s * 32, 300), (x + s * 34, 346), (x + s * 8, 378), (x - s * 20, 366), (x - s * 26, 332), (x - s * 6, 322)][::s]), INK)
        f.gloss(ell(x + 2, 340, 8, 11))
    grin = blob([(206, 398), (256, 410), (308, 396), (292, 424), (256, 434), (220, 426)])
    f.shape(grin, '#ffffff', ink=INK, w=5, amt=0, shine=0)
    for x in (236, 256, 277):
        f.put(both(grin, box(x - 1.5, 390, 3, 50)), INK)
    f.gloss(stroke([(122, 262), (112, 310), (128, 356)], 11, 5))
    # sparks flying off
    for x, y, r in ((86, 118, 14), (430, 84, 17), (62, 170, 8), (460, 140, 9), (330, 52, 10)):
        f.shape(turned(box(x - r, y - r, r * 2, r * 2, 3), 45, x, y), ['#ffe26a', '#ff7a14'], w=6, amt=0, shine=0)
    return finish(f, None, halo='#ffb400', white='#fff6d8', seed=17, drip=(180, 330), length=(16, 34), fog='#ff5a14', haze=0.75)


def spray_skull():
    f = Paint()
    # crossed bones behind
    for deg in (35, -35):
        bone = union(box(60, 372, 392, 30, 10), ell(66, 366, 23), ell(66, 408, 23), ell(446, 366, 23), ell(446, 408, 23))
        f.shape(turned(bone, deg * 0.7, 256, 380, 0, -14), ['#ffffff', '#cfd9ee'], w=10, shade='#4a5a9a', amt=0.45, by=(6, 9), shine=0.3)
    head = blob([(256, 58), (346, 74), (414, 140), (430, 222), (404, 290), (372, 318), (366, 372), (316, 398), (256, 404), (196, 398), (146, 372), (140, 318), (108, 290), (82, 222), (98, 140), (166, 74)])
    f.shape(head, ['#ffffff', '#f2f5ff', '#c3cfee'], w=13, shade='#3f4f9c', amt=0.5, by=(16, 17), shine=0, tone=11)
    for x, s in ((178, 1), (334, -1)):
        socket = blob([(x - 48, 214), (x - 26, 178), (x + 18, 176), (x + 48, 204), (x + 42, 252), (x + 4, 274), (x - 40, 258)])
        f.shape(socket, ['#120a1c', '#3a0d4a'], w=7, amt=0, shine=0)
    # one eye glows
    f.put(soft(ell(334, 226, 34), 9), '#ff2fd0', 0.9)
    f.put(ell(334, 226, 19), '#ff8af0')
    f.put(ell(334, 226, 10), '#ffffff')
    f.put(ell(178, 228, 9), '#ff5ad8')
    f.put(blob([(256, 262), (276, 308), (262, 316), (256, 304), (250, 316), (236, 308)]), INK)
    # teeth
    jaw = both(head, box(150, 336, 212, 80))
    f.put(both(head, stroke([(150, 336), (200, 346), (256, 350), (312, 346), (362, 336)], 9)), INK)
    for x in (178, 208, 240, 272, 304, 334):
        f.put(both(jaw, stroke([(x, 344), (x + (x - 256) * 0.02, 400)], 7, 5, smooth=False)), INK)
    # a crack
    f.put(both(head, stroke([(228, 62), (244, 94), (226, 112), (248, 146), (238, 164)], 9, 3, smooth=False)), INK)
    f.gloss(ell(140, 142, 13, 28, 40), ell(116, 182, 7, 11, 10))
    return finish(f, None, halo='#ff2fa8', white='#ffffff', seed=22, drip=(150, 238, 300, 372), length=(24, 56), haze=0.6)


def spray_dragon():
    f = Paint()
    green = ['#c8ff5a', '#3fd84a', '#0a8a4a']
    # fire out of the mouth
    fire = blob([(196, 330), (138, 300), (150, 340), (84, 322), (104, 362), (40, 372), (100, 398), (72, 436), (138, 418), (150, 452), (188, 408), (226, 392)])
    f.shape(fire, ['#ff7a1c', '#f0301a'], w=10, amt=0.3, shade='#6a0020', shine=0)
    f.shape(blob([(204, 344), (150, 336), (124, 364), (92, 378), (138, 392), (152, 414), (206, 384)]), ['#fff28a', '#ffc21a'], w=0, amt=0, shine=0)
    # spikes down the neck
    for x, y, r, d in ((372, 84, 44, 40), (430, 150, 44, 66), (456, 232, 42, 86), (462, 318, 40, 98), (452, 398, 36, 108)):
        f.shape(turned(poly([(x - r * 0.7, y + r * 0.6), (x, y - r), (x + r * 0.7, y + r * 0.6)]), d, x, y), ['#ffb03a', '#ff5a1c'], w=9, amt=0.35, shade='#7a1000', by=(6, 8), shine=0.5, rim=5)
    neck = blob([(290, 210), (372, 120), (430, 190), (446, 300), (434, 420), (372, 470), (276, 466), (262, 420), (318, 366), (316, 300)])
    f.shape(neck, green, w=12, shade='#06504a', amt=0.55, by=(15, 12), shine=0, tone=11)
    belly = both(neck, blob([(268, 420), (322, 362), (322, 300), (356, 330), (360, 410), (330, 474), (262, 480)]))
    f.shape(belly, ['#fff6b0', '#ffd45a'], w=5, amt=0.2, shine=0)
    for y in (352, 388, 424, 456):
        f.put(both(belly, stroke([(262, y + 14), (320, y), (372, y - 12)], 6)), '#a8641c')
    # horns
    f.shape(blob([(322, 116), (352, 64), (420, 30), (456, 36), (412, 74), (386, 128), (350, 152)]), ['#fffbe6', '#e0c890', '#a8763c'], w=11, amt=0.4, shade='#5a2a10', shine=0.6)
    f.shape(blob([(264, 104), (280, 56), (330, 18), (362, 16), (330, 56), (318, 112), (290, 134)]), ['#fffbe6', '#e0c890', '#a8763c'], w=11, amt=0.4, shade='#5a2a10', shine=0.6)
    # the lower jaw, then the head with its snout to the left
    f.shape(blob([(330, 300), (300, 350), (240, 366), (176, 356), (120, 330), (150, 316), (220, 314), (286, 276)]), green, w=11, shade='#06504a', amt=0.5, shine=0)
    f.shape(blob([(140, 316), (220, 318), (290, 280), (300, 300), (240, 336), (176, 336)]), ['#8a1030', '#c2203c'], w=0, amt=0, shine=0)
    for x, y in ((150, 320), (182, 326), (216, 324)):
        f.shape(poly([(x - 9, y + 8), (x, y - 16), (x + 10, y + 7)]), '#ffffff', w=4, amt=0, shine=0)
    head = blob([(58, 236), (66, 204), (110, 190), (160, 182), (206, 128), (268, 98), (340, 116), (378, 172), (374, 240), (334, 296), (276, 286), (220, 304), (150, 300), (92, 292), (62, 270)])
    f.shape(head, green, w=13, shade='#06504a', amt=0.55, by=(12, 15), shine=0.8, rim=10, tone=11)
    for x, y, h in ((92, 290, 26), (126, 298, 30), (164, 300, 28), (202, 300, 24), (238, 292, 18)):
        f.shape(poly([(x - 11, y - 6), (x + 11, y - 6), (x + 1, y + h)]), '#ffffff', w=5, amt=0, shine=0)
    # nostril, brow, eye
    f.put(ell(92, 222, 11, 8, -20), INK)
    f.shape(blob([(214, 196), (258, 162), (314, 168), (318, 206), (270, 226), (226, 220)]), ['#fff28a', '#ffb000'], w=8, amt=0, shine=0)
    f.put(blob([(268, 170), (280, 196), (270, 222), (259, 196)]), INK)
    f.gloss(ell(288, 184, 8, 6), ell(252, 204, 5, 4))
    f.shape(poly([(196, 190), (232, 146), (330, 158), (326, 174), (246, 170)]), ['#1fae4c', '#0a7a42'], w=6, amt=0, shine=0.5, rim=4)
    f.gloss(ell(140, 206, 26, 6, -12), ell(106, 206, 6, 5))
    # an ear like a fin
    f.shape(blob([(330, 214), (392, 186), (440, 196), (412, 226), (424, 254), (384, 256), (376, 284), (340, 262)]), ['#ffb03a', '#ff5a1c'], w=10, amt=0.35, shade='#7a1000', shine=0.5)
    return finish(f, None, halo='#7a3cff', white='#ffffff', seed=25, drip=(300, 356, 410), length=(10, 22), haze=0.6)


def heart_mask(cx, cy, s):
    pts = []
    for i in range(120):
        t = i * math.tau / 120
        pts.append((cx + s * 16 * math.sin(t) ** 3, cy - s * (13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t))))
    return poly(pts)


def spray_heart():
    f = Paint()
    # an arrow of light through the heart
    f.shape(stroke([(44, 386), (468, 122)], 17, smooth=False), ['#ffffff', '#bfe9ff'], w=9, amt=0, shine=0)
    f.shape(poly([(488, 108), (420, 116), (452, 168)]), ['#eaffff', '#5ad8ff'], w=10, amt=0.35, shade='#0a4aa0', shine=0.4)
    for i in range(3):
        x, y = 48 + i * 24, 384 - i * 15
        f.shape(stroke([(x, y), (x - 30, y - 6)], 11, 6, smooth=False), '#5ad8ff', w=6, amt=0, shine=0)
        f.shape(stroke([(x, y), (x - 6, y + 32)], 11, 6, smooth=False), '#5ad8ff', w=6, amt=0, shine=0)
    h = heart_mask(256, 236, 11.4)
    h = union(h, drips(h, 6, (176, 222, 312), width=(18, 26), length=(30, 64), floor=470))
    f.shape(h, ['#ff7a9c', '#f51d4e', '#b80042'], w=13, shade='#5c0038', amt=0.55, by=(17, 17), shine=0.75, rim=12, tone=11)
    f.gloss(ell(146, 158, 17, 36, 38), ell(114, 212, 9, 14, 10))
    f.put(both(h, stroke([(330, 118), (388, 150), (396, 214)], 9, 4)), '#ffb8cc', 0.75)
    small_heart = heart_mask(404, 372, 2.6)
    f.shape(small_heart, ['#ffc2d6', '#ff5a92'], w=8, amt=0.3, by=(5, 5), shine=0.8, rim=5)
    f.shape(heart_mask(100, 78, 1.9), ['#ffc2d6', '#ff5a92'], w=7, amt=0.3, by=(4, 4), shine=0.8, rim=4)
    return finish(f, None, halo='#2ad4ff', white='#ffffff', seed=28, drip=(120, 262, 356), length=(20, 44), fog='#ff3f8a', haze=0.6)


def spray_bolt():
    f = Paint()
    m = poly([(300, 34), (126, 268), (232, 268), (150, 476), (404, 200), (284, 200), (386, 34)])
    m = (grown(shrunk(m, 3), 3) > 0.5).astype(np.float32)
    block(f, m, ['#ffffff', '#fff04a', '#ffa400'], '#c23a00', depth=(16, 14), w=11, shade='#d85a00', amt=0.45, by=(12, 8), shine=0.95, rim=9)
    f.gloss(poly([(300, 62), (322, 62), (214, 212), (196, 212)]), alpha=0.65)
    # little forks of electricity round it
    for pts in ([(84, 126), (126, 146), (108, 176), (156, 196)], [(436, 262), (396, 286), (430, 312), (386, 348)], [(446, 92), (420, 122), (446, 136), (420, 164)], [(66, 330), (108, 338), (96, 366), (134, 384)]):
        f.shape(stroke(pts, 13, 6, smooth=False), '#eaffff', ink='#0a2a8a', w=7, amt=0, shine=0)
    b = back_shape(star(256, 256, 226, 138, 13, jitter=0.24, seed=6), ['#5ae0ff', '#2a7dff', '#4a2af0'], '#0c1460')
    return finish(f, b, halo='#ff3fd0', white='#ffffff', seed=31, drip=(170, 240), length=(8, 14), fog='#3aa0ff', w2=7)


def spray_swords():
    f = Paint()
    def sword(deg, blade, gem):
        parts = Paint()
        parts.shape(poly([(228, 330), (228, 60), (256, 2), (284, 60), (284, 330)]), blade, w=10, shade='#0a3a8a', amt=0.5, by=(22, 0), shine=0, angle=0)
        parts.put(poly([(250, 320), (250, 70), (256, 46), (262, 70), (262, 320)]), '#ffffff', 0.55)
        parts.gloss(poly([(233, 260), (233, 96), (241, 82), (241, 250)]), alpha=0.9)
        parts.shape(box(246, 336, 20, 92, 6), ['#8a3a1c', '#4a1a10'], w=9, amt=0, shine=0)
        for y in (352, 374, 396):
            parts.put(both(box(246, 336, 20, 92, 6), stroke([(244, y + 8), (268, y - 4)], 6, smooth=False)), '#f0b060')
        parts.shape(blob([(180, 322), (200, 312), (256, 326), (312, 312), (332, 322), (322, 346), (256, 350), (190, 346)]), ['#fff0a0', '#ffc21a', '#d87400'], w=9, shade='#7a3000', amt=0.5, by=(5, 9), shine=0.8, rim=5)
        parts.shape(ell(256, 438, 19), ['#fff0a0', '#ffb01a', '#d87400'], w=9, amt=0.4, by=(5, 6), shine=0)
        parts.shape(ell(256, 334, 12), gem, w=6, amt=0, shine=0)
        parts.gloss(ell(252, 330, 4), ell(250, 432, 5, 4))
        a = math.radians(-deg)
        # turned as a whole
        c, s = math.cos(a), math.sin(a)
        mat = np.array([[c, s], [-s, c]])
        centre = np.array([(256 + OFF) * K, (256 + OFF) * K])
        off = centre - mat @ centre
        out = Paint()
        pre = np.dstack([parts.c * parts.a[..., None], parts.a])
        t = np.dstack([ndi.affine_transform(pre[..., k], mat, offset=off, order=1) for k in range(4)])
        out.a = np.clip(t[..., 3], 0, 1)
        out.c = np.where(out.a[..., None] > 1e-3, t[..., :3] / np.maximum(out.a[..., None], 1e-3), 0)
        return out
    f.over(sword(-42, ['#c9f7ff', '#6fd8ff', '#3a9cf0'], '#ff2f6a'))
    f.over(sword(42, ['#ffd0f0', '#ff8ad0', '#e0389a'], '#2ae0a0'))
    # the flash where they meet
    f.shape(star(256, 226, 58, 15, 8, rot=-68, jitter=0.2, seed=3), ['#ffffff', '#fff6a8'], ink='#ff7a00', w=6, amt=0, shine=0)
    b = back_shape(splat(33, 256, 262, 132, 14, 1.35), ['#ff6a3a', '#e0182f', '#8a0a3a'], '#3a0420')
    return finish(f, b, halo='#ffd21a', white='#ffffff', seed=34, drip=(190, 256, 330), fog='#ff3a3a', w2=7)


def spray_ghost():
    f = Paint()
    body = blob([(256, 50), (346, 76), (392, 160), (404, 230), (456, 214), (470, 254), (420, 292), (414, 340), (436, 420), (396, 452), (352, 416), (312, 462), (262, 424), (214, 466), (168, 420), (120, 452), (82, 418), (100, 340), (92, 292), (42, 254), (56, 214), (108, 230), (120, 160), (168, 76)])
    f.shape(body, ['#ffffff', '#e6f7ff', '#9fc4ff'], w=13, shade='#5a4ad0', amt=0.42, by=(17, 14), shine=0, tone=11)
    f.gloss(ell(166, 128, 12, 30, 34))
    for x in (208, 312):
        f.put(ell(x, 194, 27, 40), INK)
        f.gloss(ell(x - 8, 176, 10, 14), ell(x + 9, 212, 5, 7))
    mouth = blob([(190, 262), (260, 274), (330, 262), (322, 322), (262, 350), (198, 322)])
    f.shape(mouth, ['#4a0a4a', '#1c0626'], w=7, amt=0, shine=0)
    tongue = blob([(230, 306), (262, 296), (298, 304), (302, 360), (272, 396), (238, 378), (226, 340)])
    f.shape(tongue, ['#ff7ab0', '#ff3f8a'], w=7, shade='#8a0a50', amt=0.4, by=(8, 8), shine=0.7, rim=5)
    f.put(both(tongue, stroke([(262, 308), (264, 362)], 6, 3, smooth=False)), '#b81c60')
    f.put(ell(162, 246, 22, 13), '#ff9ad0', 0.8)
    f.put(ell(358, 246, 22, 13), '#ff9ad0', 0.8)
    for x, y, r in ((74, 116, 24), (438, 112, 18), (430, 60, 9), (110, 66, 9)):
        f.shape(star(x, y, r, r * 0.32, 4), '#fff6a0', w=6, amt=0, shine=0)
    return finish(f, None, halo='#8a3cff', white='#d8fbff', seed=37, drip=(116, 214, 310, 400), length=(8, 26), fog='#8a5cff', haze=0.75)


def spray_alien():
    f = Paint()
    for s in (-1, 1):
        f.shape(stroke([(256 + s * 58, 110), (256 + s * 86, 66), (256 + s * 120, 48)], 15, 11), ['#b6ff5a', '#2fc84a'], w=9, amt=0, shine=0)
        f.shape(ell(256 + s * 128, 46, 21), ['#ffb0f0', '#ff2fc0'], w=9, amt=0.35, by=(5, 6), shine=0)
        f.gloss(ell(256 + s * 128 - 6, 39, 6, 5))
    head = blob([(256, 82), (348, 98), (420, 168), (430, 250), (392, 332), (330, 400), (286, 440), (256, 450), (226, 440), (182, 400), (120, 332), (82, 250), (92, 168), (164, 98)])
    f.shape(head, ['#d8ff6a', '#5ee84a', '#12a05a'], w=13, shade='#04504a', amt=0.55, by=(16, 16), shine=0.8, rim=12, tone=11)
    for s in (-1, 1):
        e = turned(ell(256 + s * 82, 262, 47, 78), s * 32, 256 + s * 82, 262)
        f.shape(e, ['#2a1a4a', '#0c0818'], w=7, amt=0, shine=0)
        f.put(both(e, turned(ell(256 + s * 82, 300, 40, 50), s * 32, 256 + s * 82, 262)), '#5a2ad0', 0.55)
        f.gloss(ell(256 + s * 82 - 14, 226, 15, 22, s * 32), ell(256 + s * 82 + 12, 268, 6, 9, s * 32))
        f.put(star(256 + s * 82 + 4, 300, 10, 3.4, 4), '#ffffff')
    f.put(stroke([(212, 386), (240, 402), (274, 402), (304, 380)], 8, 11), INK)
    f.put(ell(244, 346, 5, 7), INK)
    f.put(ell(270, 346, 5, 7), INK)
    f.gloss(ell(156, 146, 11, 28, 48), ell(122, 184, 7, 11, 20))
    for x, y, r in ((170, 118, 7), (330, 122, 9), (354, 142, 5), (256, 128, 6)):
        f.put(ell(x, y, r, r * 0.8), '#0f9a50', 0.6)
    b = Paint()
    # a ringed planet and stars peeking out behind
    b.shape(ell(438, 386, 40), ['#ffc27a', '#ff5a5a'], w=9, amt=0.4, shade='#5a0a50', shine=0.5)
    ring = minus(ell(438, 386, 66, 18, -22), ell(438, 386, 51, 10, -22))
    b.shape(minus(ring, both(ell(438, 386, 40), poly([(360, 300), (512, 300), (512, 372), (360, 400)]))), '#ffe9a0', w=5, amt=0, shine=0)
    b.shape(star(66, 396, 26, 9, 4), '#ffe9a0', w=7, amt=0, shine=0)
    b.shape(star(456, 132, 18, 6, 4), '#ffe9a0', w=6, amt=0, shine=0)
    return finish(f, b, halo='#b02aff', white='#ffffff', seed=40, drip=(200, 246, 300), length=(12, 30), fog='#a03cff', haze=0.65)


def spray_rocket():
    f = Paint()
    def t(m):
        return turned(m, 40, 256, 256, 14, -14)
    # the fire at the tail, wild and three-coloured
    f.shape(t(blob([(212, 372), (190, 420), (204, 452), (222, 440), (236, 500), (256, 476), (278, 506), (290, 444), (310, 456), (320, 418), (300, 372)])), ['#ffd23a', '#ff5a14'], w=11, shade='#8a0a10', amt=0.3, shine=0)
    f.put(t(blob([(228, 376), (222, 424), (240, 432), (256, 466), (272, 430), (290, 424), (286, 376)])), '#fff6b0')
    for s in (-1, 1):
        f.shape(t(blob([(256 + s * 54, 236), (256 + s * 126, 308), (256 + s * 132, 392), (256 + s * 96, 366), (256 + s * 50, 352)][::s])), ['#ff6a8a', '#e01050', '#8a0040'], w=11, shade='#40002a', amt=0.45, shine=0.6, rim=8)
    body = t(blob([(256, 22), (304, 84), (326, 170), (320, 280), (300, 372), (256, 380), (212, 372), (192, 280), (186, 170), (208, 84)]))
    f.shape(body, ['#ffffff', '#e8f0ff', '#a9bce8'], w=13, shade='#2a3a8a', amt=0.5, by=(16, 10), shine=0, tone=11, angle=20)
    f.shape(both(body, t(poly([(150, 0), (360, 0), (360, 100), (256, 124), (150, 100)]))), ['#ff6a8a', '#e01050'], w=0, amt=0.35, shade='#40002a', shine=0)
    f.put(both(body, t(stroke([(170, 100), (256, 126), (342, 100)], 10))), INK)
    f.put(both(body, t(box(170, 318, 180, 20))), '#ff9a14')
    f.shape(t(ell(256, 196, 45)), ['#ffc83a', '#e07a00'], w=9, amt=0.35, shine=0.6, rim=5)
    f.shape(t(ell(256, 196, 30)), ['#7af0ff', '#1a6af0', '#1a2a9a'], w=6, amt=0, shine=0)
    f.gloss(t(ell(246, 184, 10, 14, 20)), t(ell(268, 210, 4, 6)), t(ell(214, 176, 7, 40, 4)), t(ell(222, 94, 7, 18, 20)))
    for x, y, r in ((96, 128, 34), (424, 330, 28), (182, 60, 15), (468, 250, 12), (56, 240, 14)):
        f.shape(star(x, y, r, r * 0.42, 5, rot=-80), ['#fff6a8', '#ffc21a'], w=8, amt=0.25, by=(4, 5), shine=0)
    # smoke
    b = back_shape(cloud([(92, 420, 46), (146, 448, 42), (56, 380, 32), (120, 384, 44), (196, 440, 30)]), ['#ffffff', '#c9d4ff'], INK, shade=0.35)
    return finish(f, b, halo='#1ec8ff', white='#ffffff', seed=43, drip=(150, 330, 400), length=(18, 48), fog='#2a7aff', haze=0.6)


def spray_pizza():
    f = Paint()
    def t(m):
        return turned(m, -9, 256, 256)
    slice_ = t(blob([(74, 128), (150, 108), (256, 100), (362, 108), (438, 128), (424, 176), (360, 296), (296, 420), (258, 474), (218, 420), (152, 296), (88, 176)]))
    # melted cheese running over the edge
    cheese = union(slice_, *[t(stroke([(x, y), (x, y + h)], w, w * 0.8, smooth=False)) for x, y, h, w in ((168, 290, 74, 28), (206, 360, 60, 24), (324, 340, 84, 28), (366, 262, 60, 24))])
    f.shape(cheese, ['#ffe76a', '#ffc21a', '#ff9d14'], w=12, shade='#b84a00', amt=0.5, by=(13, 15), shine=0.7, rim=9)
    crust = t(blob([(60, 116), (74, 82), (150, 62), (256, 54), (362, 62), (438, 82), (454, 118), (438, 150), (362, 134), (256, 126), (150, 134), (76, 150)]))
    f.shape(crust, ['#ffd08a', '#e08a3a', '#a84a14'], w=12, shade='#5a1a08', amt=0.45, by=(8, 13), shine=0.85, rim=9)
    for x, y in ((130, 92), (206, 82), (300, 84), (384, 98)):
        f.put(t(ell(x, y, 12, 5, 8)), '#a84a14', 0.6)
    for x, y, r in ((142, 182, 27), (372, 184, 28), (262, 398, 23), (256, 158, 17)):
        p = both(t(ell(x, y, r)), slice_)
        f.shape(p, ['#ff6a4a', '#d8201c', '#a00a20'], w=6, shade='#4a0010', amt=0.35, by=(5, 6), shine=0.5, rim=4)
        f.put(both(t(ell(x - 6, y + 7, 4)), p), '#ffb08a')
        f.put(both(t(ell(x + 9, y + 1, 3)), p), '#ffb08a')
    # sunglasses and a grin
    for s in (-1, 1):
        g = t(blob([(256 + s * 12, 222), (256 + s * 88, 214), (256 + s * 86, 252), (256 + s * 60, 276), (256 + s * 26, 268)][::s]))
        f.shape(g, ['#3a2a6a', '#0c0818'], w=8, amt=0, shine=0)
        f.put(both(g, t(poly([(256 + s * 50 - 22, 206), (256 + s * 50 - 6, 206), (256 + s * 50 - 28, 290), (256 + s * 50 - 44, 290)]))), '#7af0ff', 0.75)
    f.put(t(stroke([(236, 226), (276, 226)], 14, smooth=False)), INK)
    grin = t(blob([(206, 308), (256, 316), (312, 302), (292, 342), (254, 352), (222, 338)]))
    f.shape(grin, '#ffffff', w=7, amt=0, shine=0)
    f.put(both(grin, t(stroke([(200, 328), (256, 334), (316, 322)], 4))), INK)
    for x in (232, 256, 280):
        f.put(both(grin, t(box(x - 1.5, 296, 3, 60))), INK)
    # basil
    for x, y, d in ((196, 148, 30), (322, 150, -36)):
        f.shape(t(ell(x, y, 17, 9, d)), ['#7aff6a', '#0f9a3c'], w=5, amt=0.3, by=(3, 4), shine=0)
    return finish(f, None, halo='#ff2f7a', white='#ffffff', seed=46, drip=(150, 352), length=(18, 40), fog='#ff5a3a', haze=0.6)


def spray_rose():
    f = Paint()
    # the stem with thorns and two leaves
    f.shape(stroke([(262, 300), (276, 360), (258, 420), (270, 476)], 20, 16), ['#5ae06a', '#0a7a3c'], w=10, shade='#04402a', amt=0.5, by=(7, 0), shine=0.5, rim=4)
    for x, y, s in ((282, 356, 1), (250, 410, -1), (276, 444, 1)):
        f.shape(poly([(x, y - 10), (x + s * 24, y - 12), (x, y + 10)]), ['#3ac85a', '#0a7a3c'], w=6, amt=0, shine=0)
    for pts, vein in (([(264, 412), (198, 402), (134, 352), (110, 300), (176, 310), (232, 346)], [(258, 406), (190, 362), (132, 316)]),
                      ([(272, 392), (330, 390), (396, 344), (428, 290), (356, 298), (300, 334)], [(278, 386), (344, 346), (404, 306)])):
        leaf = blob(pts)
        f.shape(leaf, ['#a6ff6a', '#2fc84a', '#0a7a44'], w=11, shade='#04402a', amt=0.5, by=(9, 11), shine=0.7, rim=7)
        f.put(both(leaf, stroke(vein, 7, 3)), '#04402a', 0.7)
    red = ['#ff7a9a', '#f0184a', '#a00038']
    kw = dict(shade='#4a0028', amt=0.55, by=(12, 13), shine=0.7, rim=8)
    # petals from the outside in
    f.shape(blob([(256, 318), (166, 310), (100, 246), (92, 168), (130, 120), (190, 150), (256, 210)]), red, w=11, **kw)
    f.shape(blob([(256, 318), (346, 310), (412, 246), (420, 168), (382, 120), (322, 150), (256, 210)]), red, w=11, **kw)
    f.shape(blob([(150, 150), (166, 84), (236, 46), (300, 52), (352, 90), (366, 152), (300, 200), (210, 200)]), ['#ff9ab4', '#f52a5a', '#b0003c'], w=11, **kw)
    f.shape(blob([(136, 200), (178, 178), (236, 214), (262, 262), (256, 326), (196, 318), (142, 266)]), red, w=10, **kw)
    f.shape(blob([(376, 200), (334, 178), (276, 214), (250, 262), (256, 326), (316, 318), (370, 266)]), red, w=10, **kw)
    f.shape(blob([(176, 172), (188, 122), (240, 94), (304, 102), (338, 148), (322, 206), (264, 240), (200, 220)]), ['#ff8aa8', '#e8104a', '#90003a'], w=10, **kw)
    # the spiral of the bud
    f.shape(blob([(206, 172), (222, 136), (262, 124), (302, 144), (306, 182), (272, 212), (226, 206)]), ['#ff9ab4', '#f52a5a'], w=8, shade='#4a0028', amt=0.45, by=(8, 9), shine=0.6, rim=5)
    f.put(stroke([(284, 150), (252, 142), (230, 164), (240, 190), (268, 190), (276, 170), (258, 164)], 9, 4), INK)
    f.gloss(ell(118, 178, 8, 22, 12), ell(202, 80, 22, 7, -32), ell(398, 190, 6, 14, -14))
    # dew
    for x, y, r in ((158, 262, 9), (352, 256, 8), (326, 110, 7)):
        f.shape(ell(x, y, r, r * 1.15), '#d8f6ff', ink='#6a0030', w=3, amt=0, shine=0)
        f.gloss(ell(x - r * 0.3, y - r * 0.4, r * 0.35))
    b = back_shape(splat(48, 256, 220, 132, 15, 1.55), ['#fff28a', '#ffc21a', '#ff8a14'], '#7a2a00')
    return finish(f, b, halo='#2ae0c0', white='#ffffff', seed=49, drip=(150, 340), length=(18, 60), fog='#ffb01a', w2=7)


def spray_eye():
    f = Paint()
    # rays like lashes all round
    for i in range(18):
        a = math.radians(i * 20 - 90)
        far = 206 if i % 2 == 0 else 172
        x0, y0 = 256 + math.cos(a) * 128, 246 + math.sin(a) * 86
        x1, y1 = 256 + math.cos(a) * far, 246 + math.sin(a) * (far - 14)
        f.shape(stroke([(x0, y0), (x1, y1)], 24, 5, smooth=False), ['#fff28a', '#ffb01a'] if i % 2 == 0 else ['#ff9ad8', '#ff2fa0'], w=8, amt=0, shine=0)
    lid = blob([(42, 254), (110, 170), (190, 128), (262, 118), (340, 132), (412, 178), (470, 250), (404, 322), (330, 362), (254, 372), (176, 358), (100, 318)])
    f.shape(lid, ['#7a2ff0', '#c23af0', '#ff4fb0'], w=12, shade='#2a0a6a', amt=0.45, by=(10, 14), shine=0.75, rim=9, tone=11)
    white = blob([(82, 254), (142, 196), (206, 168), (262, 162), (324, 174), (382, 208), (430, 252), (376, 296), (318, 324), (254, 332), (188, 320), (132, 292)])
    f.shape(white, ['#d8ecff', '#ffffff', '#f2f6ff'], w=8, amt=0, shine=0)
    f.put(minus(white, shift(white, 0, 15)), '#5a6ad0', 0.5)
    iris = ell(256, 248, 78)
    vis = grown(white, 0)
    f.put(both(grown(iris, 7), vis), INK)
    f.put(both(iris, vis), radial(256, 248, 78, ['#f4ff8a', '#3ff0a0', '#12b8d8', '#1a4ad0']))
    for i in range(28):
        a = i * math.tau / 28
        f.put(both(both(stroke([(256 + math.cos(a) * 42, 248 + math.sin(a) * 42), (256 + math.cos(a) * 72, 248 + math.sin(a) * 72)], 5, 2, smooth=False), iris), vis), '#eaffff' if i % 2 else '#0a2a7a', 0.55)
    f.put(ell(256, 248, 36), INK)
    f.shape(star(256, 248, 26, 7, 4), '#ff3fb0', w=0, amt=0, shine=0)
    f.gloss(ell(224, 214, 18, 24, 34), ell(290, 280, 8, 11, 30))
    # tears of paint
    for x, y, h, w in ((158, 330, 92, 20), (206, 350, 48, 15), (330, 344, 100, 22)):
        f.shape(union(stroke([(x, y), (x, y + h)], w * 0.8, w, smooth=False), ell(x, y + h, w * 0.68, w * 0.84)), ['#8af6ff', '#1ab0ff'], w=8, shade='#0a2a9a', amt=0.4, by=(5, 5), shine=0.8, rim=4)
    return finish(f, None, halo='#1ef0c8', white='#ffffff', seed=52, drip=(120, 250, 390), length=(18, 44), fog='#c23af0', haze=0.65)


def spray_bigwave():
    f = Paint()
    # the sun
    sun = ell(170, 170, 112)
    f.shape(sun, ['#fff28a', '#ff9d1a', '#ff3f5a'], w=11, amt=0.25, shade='#8a0a3a', shine=0.5, rim=8)
    for y in (190, 214, 238, 260):
        f.put(both(sun, box(40, y, 280, 7 + (y - 190) * 0.09)), '#b81a4a', 0.8)
    # the wave behind: a lower hill of water to the right
    f.shape(blob([(300, 440), (340, 330), (396, 262), (452, 250), (490, 292), (506, 372), (492, 452), (400, 470)]), ['#2ac0ff', '#1a4ad0'], w=11, shade='#0a1a6a', amt=0.4, by=(9, 10), shine=0.7, rim=7)
    # the wave: it rises to the right and curls over to the left
    wave = blob([(24, 440), (56, 384), (120, 388), (186, 372), (236, 322), (260, 244), (300, 176), (370, 140), (300, 116), (228, 142), (190, 196), (154, 184), (170, 124), (230, 66), (314, 40), (398, 62), (442, 128), (446, 216), (430, 300), (448, 384), (490, 438), (400, 474), (230, 480), (80, 474)])
    f.shape(wave, ['#8af8ff', '#1aa8f8', '#1a3ac0'], w=13, shade='#0a1a6a', amt=0.55, by=(14, 13), shine=0, tone=11)
    # streaks that follow the curl
    for pts, w0, w1, c in (([(84, 440), (200, 424), (276, 356), (304, 262), (346, 194), (394, 176)], 18, 7, '#c8fbff'), ([(160, 458), (262, 432), (326, 346), (350, 258), (398, 218)], 14, 6, '#5ad0ff'),
                           ([(262, 460), (344, 410), (376, 316), (410, 262)], 13, 5, '#c8fbff'), ([(350, 462), (396, 424), (404, 350)], 11, 4, '#5ad0ff')):
        f.put(both(shrunk(wave, 3), stroke(pts, w0, w1)), c, 0.9)
    # the foam: claws of bubbles along the crest and the foot
    for a in (((150, 196), (120, 232), (128, 262)), ((186, 212), (168, 252), (182, 282)), ((222, 176), (214, 214), (232, 240))):
        f.shape(stroke(list(a), 24, 9), ['#ffffff', '#d8f2ff'], w=9, amt=0, shine=0)
    crest = cloud([(164, 182, 27), (196, 200, 22), (172, 138, 28), (204, 100, 30), (250, 68, 31), (302, 46, 30), (354, 44, 27), (398, 66, 23), (428, 102, 18), (222, 150, 21), (258, 112, 19), (146, 158, 16)])
    f.shape(crest, ['#ffffff', '#f2fdff', '#b8e4ff'], w=10, shade='#2a5ac0', amt=0.42, by=(8, 10), shine=0)
    f.put(both(crest, minus(shrunk(crest, 6), shrunk(crest, 9), box(0, 120, 512, 400))), '#9ad0f8', 0.6)
    foot = cloud([(38, 436, 27), (80, 410, 30), (124, 426, 28), (168, 450, 26), (62, 466, 25), (112, 470, 27), (216, 470, 22), (258, 478, 16), (24, 404, 12), (102, 378, 11), (424, 458, 22), (462, 446, 27), (496, 460, 18), (440, 480, 20)])
    f.shape(foot, ['#ffffff', '#f2fdff', '#b8e4ff'], w=10, shade='#2a5ac0', amt=0.42, by=(8, 10), shine=0)
    for x, y, r in ((98, 268, 9), (70, 246, 6), (146, 296, 7), (206, 290, 7), (60, 344, 8), (228, 16, 8), (134, 96, 8), (344, 4, 7), (440, 40, 9), (470, 210, 8)):
        f.shape(ell(x, y, r), '#ffffff', w=6, amt=0.25, shade='#2a5ac0', by=(3, 3), shine=0)
    return finish(f, None, halo='#ff4fa0', white='#ffffff', seed=55, drip=(130, 260, 360, 440), length=(10, 24), fog='#2aa0ff', haze=0.6)


def spray_wolf():
    f = Paint()
    def mirror(pts):
        return pts + [(512 - x, y) for x, y in reversed(pts)]
    # ears first
    for s in (0, 1):
        ear = [(112, 226), (92, 44), (212, 142)]
        inn = [(130, 186), (118, 92), (184, 146)]
        if s:
            ear, inn = [(512 - x, y) for x, y in ear], [(512 - x, y) for x, y in inn]
        f.shape(poly(ear), ['#c9d8f8', '#6a80b8', '#3a4a80'], w=13, shade='#101840', amt=0.45, shine=0.6, rim=8)
        f.shape(poly(inn), ['#ff8ac8', '#c22a8a'], w=6, amt=0.3, shine=0)
    # the ruff: sharp tufts
    head = poly(mirror([(256, 96), (214, 118), (166, 128), (128, 172), (104, 230), (46, 262), (92, 280), (42, 330), (102, 330), (72, 388), (134, 372), (142, 420), (186, 398), (224, 452), (256, 470)]))
    f.shape(head, ['#dfe9ff', '#8a9ed0', '#46588f'], w=13, shade='#101840', amt=0.5, by=(13, 13), shine=0.65, rim=9, tone=11)
    # the dark mask over the brow and the white muzzle
    f.put(both(shrunk(head, 2), poly(mirror([(256, 104), (222, 130), (180, 146), (146, 196), (196, 210), (232, 236), (240, 300), (256, 310)]))), '#2f3d70')
    muzzle = poly(mirror([(256, 252), (232, 262), (222, 306), (150, 300), (118, 316), (150, 344), (172, 384), (214, 392), (256, 452)]))
    f.shape(both(muzzle, shrunk(head, 3)), ['#ffffff', '#e4ecff', '#a9bae8'], w=0, shade='#3a4a90', amt=0.45, by=(9, 10), shine=0)
    for s in (1, -1):
        X = lambda x: 256 + s * (x - 256)
        eye = poly([(X(150), 226), (X(180), 226), (X(228), 268), (X(184), 272), (X(158), 256)])
        f.shape(eye, ['#fff7a0', '#ffc21a', '#ff7a00'], w=9, amt=0, shine=0)
        f.put(both(eye, ell(X(192), 252, 9, 15)), INK)
        f.gloss(ell(X(192) - 4, 246, 5, 5))
        f.put(poly([(X(136), 200), (X(178), 206), (X(236), 258), (X(228), 268), (X(176), 224), (X(146), 222)]), INK)
        f.put(both(shrunk(head, 6), stroke([(X(96), 300), (X(128), 296)], 8, 3, smooth=False)), '#dfe9ff', 0.85)
        f.put(both(shrunk(head, 6), stroke([(X(116), 354), (X(146), 344)], 8, 3, smooth=False)), '#dfe9ff', 0.7)
    nose = blob([(218, 330), (256, 322), (294, 330), (282, 360), (256, 374), (230, 360)])
    f.shape(nose, ['#4a3a6a', '#120a20'], w=6, amt=0, shine=0)
    f.gloss(ell(244, 336, 11, 5, -8))
    f.put(stroke([(256, 370), (256, 392)], 8, smooth=False), INK)
    snarl = poly(mirror([(256, 390), (222, 398), (184, 380), (196, 408), (224, 428), (256, 430)]))
    f.shape(snarl, ['#8a1040', '#3a0620'], w=6, amt=0, shine=0)
    for s in (1, -1):
        X = lambda x: 256 + s * (x - 256)
        f.put(poly([(X(200), 390), (X(220), 397), (X(212), 424)]), '#ffffff')
        f.put(poly([(X(226), 398), (X(240), 395), (X(234), 412)]), '#ffffff')
    # a full moon behind
    b = Paint()
    b.shape(ell(256, 236, 190), ['#fff6b8', '#ffd84a', '#ff9a2a'], ink='#7a2a00', w=10, shade='#c24a00', amt=0.25, shine=0.4, tone=12)
    for x, y, r in ((256, 66, 14), (386, 128, 20), (420, 200, 11), (96, 168, 12)):
        b.put(ell(x, y, r), '#e88a1a', 0.55)
    return finish(f, b, halo='#3a6aff', white='#ffffff', seed=58, drip=(142, 220, 300, 374), length=(14, 34), fog='#ff9a2a', w2=8)


def spray_kitty():
    f = Paint()
    pink = ['#ffd0ec', '#ff8ac8', '#e84aa4']
    # the band of the headphones behind the ears
    f.shape(minus(ell(256, 226, 196, 184), ell(256, 232, 168, 158), box(0, 260, 512, 252)), ['#7af6ff', '#1a9af0'], w=11, amt=0.4, shade='#0a2a8a', shine=0.8, rim=6)
    for s in (1, -1):
        X = lambda x: 256 + s * (x - 256)
        f.shape(blob([(X(108), 214), (X(92), 120), (X(110), 62), (X(162), 88), (X(218), 134)][::s]), pink, w=12, amt=0.4, shade='#8a0a5a', shine=0.7, rim=9)
        f.shape(blob([(X(128), 182), (X(118), 128), (X(126), 98), (X(158), 118), (X(186), 146)][::s]), ['#ff5aa8', '#c2187a'], w=5, amt=0, shine=0)
    head = blob([(256, 122), (340, 134), (406, 188), (430, 264), (408, 344), (344, 400), (256, 418), (168, 400), (104, 344), (82, 264), (106, 188), (172, 134)])
    f.shape(head, pink, w=13, shade='#8a0a5a', amt=0.5, by=(15, 16), shine=0.75, rim=11, tone=11)
    for x in (226, 256, 286):
        f.put(both(shrunk(head, 1), stroke([(x, 122), (256 + (x - 256) * 0.8, 170)], 15, 5, smooth=False)), '#d82a90')
    for s in (1, -1):
        X = lambda x: 256 + s * (x - 256)
        f.shape(ell(X(180), 262, 34, 40), ['#1a1030', '#2a1a5a'], w=5, amt=0, shine=0)
        f.put(ell(X(180), 284, 24, 14), '#7a4af0', 0.75)
        f.gloss(ell(X(180) - 10, 244, 13, 16), ell(X(180) + 12, 276, 6, 7))
        f.put(ell(X(130), 314, 22, 12), '#ff3f8a', 0.6)
        for dy, dx in ((-8, 0), (10, 4)):
            f.put(stroke([(X(118 + dx), 304 + dy), (X(62), 296 + dy * 2.4)], 7, 3, smooth=False), INK)
        # the cups
        f.shape(box(X(82) - 27, 200, 54, 104, 24), ['#8af8ff', '#1ab0f5', '#1a4ad0'], w=11, amt=0.45, shade='#0a1a7a', by=(8, 10), shine=0.85, rim=7)
        f.shape(star(X(82), 252, 17, 7, 5), '#fff28a', w=0, amt=0, shine=0)
    f.shape(blob([(240, 304), (256, 300), (272, 304), (256, 322)]), ['#ff4f8a', '#c2104a'], w=5, amt=0, shine=0)
    f.put(stroke([(256, 322), (250, 340), (226, 346), (212, 332)], 8, 6), INK)
    f.put(stroke([(256, 322), (262, 340), (286, 346), (300, 332)], 8, 6), INK)
    f.shape(blob([(244, 344), (268, 344), (268, 366), (256, 374), (244, 366)]), '#ff4f8a', w=4, amt=0, shine=0)
    # notes
    for x, y, c, k in ((436, 96, '#fff28a', 1.0), (64, 416, '#7affc8', 1.0)):
        note = union(ell(x - 10, y + 28, 14, 11, -20), stroke([(x + 1, y + 26), (x + 1, y - 26)], 8, smooth=False), stroke([(x + 1, y - 24), (x + 22, y - 12), (x + 18, y + 8)], 10, 5))
        f.shape(note, c, w=8, amt=0, shine=0)
    return finish(f, None, halo='#fff04a', white='#ffffff', seed=61, drip=(180, 250, 330), length=(22, 56), fog='#ff5ac0', haze=0.65)


def spray_duck():
    f = Paint()
    yellow = ['#fff68a', '#ffd81e', '#ff9d0a']
    kw = dict(shade='#b84a00', amt=0.5, shine=0.75)
    # water
    body = blob([(104, 306), (76, 238), (130, 250), (204, 262), (258, 262), (330, 260), (402, 298), (420, 356), (380, 412), (296, 434), (200, 430), (132, 390)])
    f.shape(body, yellow, w=13, by=(14, 16), rim=11, tone=11, **kw)
    f.shape(blob([(164, 330), (230, 312), (300, 326), (326, 348), (286, 384), (222, 392), (180, 372)]), ['#ffe94a', '#ffb814'], w=9, by=(9, 11), rim=7, **kw)
    f.put(stroke([(204, 366), (244, 372), (280, 362)], 7, 4), '#c25a00')
    head = blob([(290, 58), (364, 76), (406, 138), (402, 214), (352, 270), (280, 278), (214, 248), (186, 186), (198, 112), (238, 70)])
    f.shape(head, yellow, w=13, by=(14, 15), rim=11, **kw)
    # a tuft
    f.shape(blob([(276, 68), (248, 24), (280, 34), (296, 14), (306, 40), (334, 32), (314, 70)]), yellow, w=10, by=(5, 6), rim=5, **kw)
    # the beak
    f.shape(blob([(370, 196), (420, 184), (474, 196), (482, 214), (440, 232), (378, 232)]), ['#ffb04a', '#ff6a14', '#d83a00'], w=11, shade='#7a1000', amt=0.4, by=(7, 8), shine=0.7, rim=6)
    f.shape(blob([(368, 230), (430, 234), (452, 240), (420, 260), (372, 256)]), ['#ff7a1c', '#c22a00'], w=9, amt=0.3, shine=0)
    # sunglasses
    for pts in ([(212, 128), (296, 130), (292, 170), (264, 192), (228, 180)], [(320, 132), (396, 132), (394, 166), (370, 188), (334, 176)]):
        g = blob(pts)
        f.shape(g, ['#ff3fb0', '#5a1ad0', '#120a2a'], w=10, amt=0, shine=0)
        x = pts[0][0]
        f.put(both(g, poly([(x + 26, 110), (x + 42, 110), (x + 18, 204), (x + 2, 204)])), '#ffffff', 0.6)
        f.put(both(g, poly([(x + 52, 110), (x + 58, 110), (x + 34, 204), (x + 28, 204)])), '#ffffff', 0.6)
    f.put(stroke([(290, 138), (324, 138)], 15, smooth=False), INK)
    f.put(stroke([(212, 134), (184, 128)], 12, 8, smooth=False), INK)
    # the pool
    pool = union(blob([(40, 414), (96, 392), (140, 412), (196, 396), (252, 414), (310, 396), (366, 412), (424, 392), (476, 414), (460, 456), (380, 474), (256, 480), (130, 474), (56, 456)]))
    f.shape(pool, ['#9af8ff', '#2ab8ff', '#1a5ae0'], w=11, shade='#0a1a8a', amt=0.4, by=(8, 12), shine=0.9, rim=8)
    f.put(both(pool, stroke([(120, 440), (176, 430), (232, 442)], 8, 4)), '#ffffff', 0.85)
    f.put(both(pool, stroke([(296, 446), (350, 434), (404, 444)], 8, 4)), '#ffffff', 0.85)
    for x, y, r in ((86, 120, 22), (112, 174, 13), (72, 192, 8), (444, 326, 14), (464, 290, 8)):
        f.shape(ell(x, y, r), ['#eaffff', '#7ad8ff'], w=7, amt=0.25, shade='#1a4ad0', by=(3, 4), shine=0)
        f.gloss(ell(x - r * 0.35, y - r * 0.35, r * 0.3))
    return finish(f, None, halo='#ff3f9a', white='#ffffff', seed=64, drip=(120, 220, 330, 410), length=(6, 18), fog='#ffb01a', haze=0.6)


def spray_lol():
    f = Paint()
    hot = ['#fff28a', '#ff9a1a', '#ff2f5a']
    block(f, letter('L', 60, 158, 104, 184, 60), hot, '#6a0a6a', depth=(12, 16), shade='#8a0a3a', shine=0.85, rim=8)
    block(f, letter('L', 368, 170, 98, 180, 60), hot, '#6a0a6a', depth=(12, 16), shade='#8a0a3a', shine=0.85, rim=8)
    # the O laughs so hard it cries
    o = ell(262, 250, 100, 110, -8)
    block(f, o, ['#fffbb0', '#ffdf2a', '#ff9d0a'], '#6a0a6a', depth=(11, 14), shade='#c24a00', shine=0.8, rim=9, amt=0.45, by=(13, 14))
    for s in (-1, 1):
        x = 262 + s * 40
        f.put(stroke([(x - 25, 232), (x, 202), (x + 25, 232)], 12), INK)
        f.shape(blob([(x + s * 26, 238), (x + s * 46, 262), (x + s * 48, 292), (x + s * 32, 300), (x + s * 20, 280)][::s]), ['#d8fbff', '#2ab8ff'], w=6, amt=0.3, shade='#0a3ab0', by=(3, 4), shine=0)
    mouth = blob([(198, 262), (262, 272), (326, 262), (314, 314), (262, 338), (210, 314)])
    f.shape(mouth, ['#7a1030', '#3a0620'], w=8, amt=0, shine=0)
    f.put(both(mouth, poly([(190, 250), (334, 250), (322, 284), (262, 290), (202, 284)])), '#ffffff')
    f.put(both(mouth, ell(264, 346, 42, 34)), '#ff6f91')
    f.gloss(ell(84, 186, 7, 18, 8), ell(392, 196, 7, 18, 8), ell(196, 184, 8, 18, 36))
    for x, y, r in ((106, 98, 22), (420, 104, 26), (180, 412, 16), (356, 420, 20)):
        f.shape(star(x, y, r, r * 0.32, 4), '#ffffff', w=6, amt=0, shine=0)
    b = back_shape(cloud([(96, 230, 66), (156, 142, 66), (254, 112, 66), (352, 138, 66), (430, 214, 58), (440, 312, 56), (352, 372, 62), (254, 392, 62), (152, 372, 62), (80, 320, 56), (256, 250, 130)]), ['#7afff0', '#1ac8ff', '#1a7af0'], '#0a1a6a')
    return finish(f, b, halo='#ff4fd8', white='#ffffff', seed=67, drip=(110, 210, 410), fog='#2ac0ff', w2=7)


def spray_rip():
    f = Paint()
    stone = blob([(96, 446), (92, 330), (94, 206), (120, 120), (184, 66), (256, 52), (328, 66), (392, 120), (418, 206), (420, 330), (416, 446), (256, 452)])
    side = shift(stone, 20, 6)
    f.put(grown(union(side, stone), 13), INK)
    f.put(union(side, stone), '#4a4a82')
    f.shape(stone, ['#e4e9ff', '#a6b0dc', '#6a74ac'], w=8, shade='#1a1a4a', amt=0.45, by=(13, 14), shine=0.85, rim=11, tone=11)
    f.put(minus(shrunk(stone, 24), shrunk(stone, 30)), '#4a5290', 0.7)
    # the letters cut into the stone
    for ch, x, w in (('R', 138, 62), ('I', 226, 44), ('P', 304, 66)):
        m = letter(ch, x, 164, w, 100, 32)
        f.put(shift(m, 4, 5), '#ffffff', 0.8)
        f.put(grown(m, 4), INK)
        f.put(m, ramp(m, ['#ff5ab0', '#8a1ae0']))
        f.put(minus(m, shift(m, 5, 6)), '#3a0a5a', 0.75)
    # a crack and moss
    f.put(both(stone, stroke([(414, 128), (372, 146), (384, 116), (346, 106), (352, 84)], 4, 10, smooth=False)), INK)
    f.put(both(stone, stroke([(104, 356), (146, 338), (150, 368), (188, 356)], 9, 3, smooth=False)), INK)
    f.shape(both(blob([(84, 216), (110, 130), (170, 74), (206, 62), (196, 92), (160, 104), (146, 142), (122, 158), (122, 204)]), stone), ['#a6ff5a', '#2fb84a'], w=5, amt=0.35, shade='#04502a', by=(5, 6), shine=0)
    # a small skull with a flower
    f.shape(union(ell(256, 336, 40, 35), box(234, 352, 44, 30, 8)), ['#ffffff', '#d8e2ff'], w=8, amt=0.35, shade='#3a4a90', by=(6, 7), shine=0)
    for s in (-1, 1):
        f.put(ell(256 + s * 16, 338, 10, 12), INK)
    f.put(poly([(256, 350), (250, 360), (262, 360)]), INK)
    for x in (246, 256, 266):
        f.put(stroke([(x, 368), (x, 382)], 4, smooth=False), INK)
    # grass
    blades = []
    rnd = np.random.RandomState(9)
    for i in range(26):
        x = 48 + i * 17
        h = 40 + rnd.rand() * 38
        blades.append(poly([(x - 12, 470), (x + (rnd.rand() - 0.5) * 22, 462 - h), (x + 12, 470)]))
    grass = union(*blades, box(44, 446, 440, 26, 12))
    f.shape(grass, ['#c8ff5a', '#3fd84a', '#0a7a3c'], w=11, amt=0.4, shade='#04402a', by=(6, 8), shine=0)
    for x, y, c in ((104, 420, '#ff5ab0'), (404, 414, '#ffd23a')):
        for k in range(5):
            a = k * math.tau / 5
            f.shape(ell(x + math.cos(a) * 13, y + math.sin(a) * 13, 10), c, w=5, amt=0, shine=0)
        for k in range(5):
            a = k * math.tau / 5
            f.put(ell(x + math.cos(a) * 13, y + math.sin(a) * 13, 10), c)
        f.put(ell(x, y, 8), '#fff6c0')
    # a wisp of a soul
    f.shape(blob([(430, 140), (412, 96), (430, 56), (466, 52), (480, 88), (470, 122), (492, 150), (452, 164)]), ['#eaffff', '#7ae0ff'], w=8, amt=0.25, shade='#2a4ad0', by=(5, 5), shine=0)
    f.put(ell(438, 92, 5, 8), INK)
    f.put(ell(458, 90, 5, 8), INK)
    return finish(f, None, halo='#8a4aff', white='#ffffff', seed=70, drip=(), fog='#7a4aff', haze=0.75)


def spray_boom():
    f = Paint()
    burst = star(256, 256, 236, 152, 14, rot=-84, jitter=0.2, seed=12)
    f.shape(burst, ['#ff7a2a', '#f0201c', '#a80030'], w=12, shade='#4a0020', amt=0.45, by=(12, 14), shine=0.5, rim=9)
    inner = star(256, 256, 186, 122, 14, rot=-84, jitter=0.2, seed=12)
    f.shape(inner, ['#fffbb0', '#ffd81e', '#ff9d0a'], w=6, shade='#ff5a00', amt=0.4, by=(8, 9), shine=0, tone=12)
    # the word leaps out, big in the middle
    blue = ['#ffffff', '#7af4ff', '#1a8aff']
    kw = dict(shade='#0a2a9a', shine=0.9, rim=6, amt=0.45, by=(6, 8), w=10, depth=(11, 15))
    lets = [('B', 30, 188, 74, 134, 44, -10), ('O', 152, 164, 66, 136, 46, -4), ('O', 264, 164, 66, 136, 46, 4), ('M', 378, 186, 104, 134, 40, 10)]
    whole = Paint()
    for ch, x, y, w, h, fat, d in lets:
        m = letter(ch, x, y, w, h, fat)
        m = turned(m, d, x + w / 2, y + h / 2)
        block(whole, m, blue, '#3a0a7a', **kw)
    f.over(whole)
    for x, y, r, d in ((78, 92, 22, 0), (440, 86, 18, 20), (432, 428, 24, 10), (76, 420, 17, 30), (250, 50, 10, 0)):
        f.shape(star(x, y, r, r * 0.34, 4, rot=-90 + d), '#ffffff', w=7, amt=0, shine=0)
    return finish(f, None, halo='#2ae0ff', white='#ffffff', seed=73, drip=(170, 268, 350), length=(6, 18), fog='#ff6a1a', haze=0.7, w1=7, w2=8)


# ───────────── files ─────────────

def ids():
    s = json.load(open(os.path.join(ASSETS, 'styles.json'), encoding='utf-8'))
    return s['spray']['free'] + s['spray']['sold'] + [i for i in s.get('season', {}) if i.startswith('spray_')]


def draw(sid):
    import gen_sprays2  # the later ones, and the ones drawn anew: they come before their first pictures here
    if hasattr(gen_sprays2, sid):
        return getattr(gen_sprays2, sid)(), sid
    if sid in globals():
        return globals()[sid](), sid
    import gen_season_sprays  # the seasons' own
    return getattr(gen_season_sprays, sid)(), sid


def main():
    args = sys.argv[1:]
    sheet = args[args.index('--sheet') + 1] if '--sheet' in args else None
    only = ['spray_' + x.replace('spray_', '') for x in args[args.index('--only') + 1].split(',')] if '--only' in args else None
    names = only or ids()
    if '--new' in args:     # only the ones that have no picture yet
        names = [n for n in names if not os.path.exists(os.path.join(ASSETS, 'textures/sprays', n + '.png'))]
    from multiprocessing import Pool
    with Pool(3) as pool:
        pictures = {sid: px for px, sid in pool.map(draw, names, chunksize=1)}
    if sheet:
        size, cols = (256, 6) if len(names) > 6 else (512, 3)
        rows = (len(names) + cols - 1) // cols
        im = Image.new('RGB', (cols * size, rows * size), (128, 126, 122))
        # bricks behind, to see it on a wall
        d = ImageDraw.Draw(im)
        for y in range(0, im.height, 16):
            for x in range(-32, im.width, 32):
                d.rectangle((x + (y // 16 % 2) * 16, y, x + (y // 16 % 2) * 16 + 30, y + 14), fill=(122 + (x * 7 + y * 3) % 18, 120 + (x * 7 + y * 3) % 18, 116 + (x * 5 + y) % 18))
        for i, sid in enumerate(names):
            p = small(pictures[sid], size)
            im.paste(p, (i % cols * size, i // cols * size), p)
        im.save(sheet)
    if only:
        return
    game = os.path.join(ASSETS, 'textures/sprays')
    os.makedirs(LAUNCHER, exist_ok=True)
    os.makedirs(game, exist_ok=True)
    total = 0
    for sid in names:
        big = small(pictures[sid], CELL)
        p, tr = paletted(big)
        p.save(os.path.join(LAUNCHER, sid + '.png'), transparency=tr, optimize=True)
        tex = Image.new('RGBA', (CELL, CELL * 3 // 2), (0, 0, 0, 0))
        tex.paste(big, (0, 0))
        tex.paste(small(pictures[sid], CELL // 2), (0, CELL))
        tex.paste(small(pictures[sid], CELL // 4), (CELL // 2, CELL))
        p, tr = paletted(tex)
        out = os.path.join(game, sid + '.png')
        p.save(out, transparency=tr, optimize=True)
        with open(out + '.mcmeta', 'w') as f:
            json.dump({'texture': {'blur': True, 'clamp': True}}, f)
        total += os.path.getsize(out)
    print(f'{len(names)} graffiti, {total // 1024} KB in the game')


if __name__ == '__main__':
    main()
