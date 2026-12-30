"""The second round of graffiti: new ones, and old ones drawn anew under their old ids (gen_sprays.draw looks here first);
the rest of the first 24 keep their drawing and get the light of this file (RELIT at the end).
They are painted with a light: every part is a rounded form lit from the upper left, with two steps of shade, a breath of
the can between them, a coloured rim light on the far side and a shine that swells and fades like the stroke of a cap."""
import math

import numpy as np
from scipy import ndimage as ndi

import gen_sprays as G
from gen_sprays import INK, K, N, OFF, XX, YY, blob, both, box, cloud, ell, heart_mask, minus, poly, rgb, shift, spline, star, union

LIGHT = np.array([-0.54, -0.66, 0.52], dtype=np.float32)
BOUNCE = np.array([0.74, 0.67], dtype=np.float32)


# ───────────── the brushes ─────────────

def X(x, s):
    """The same place on the other half of a face (s = −1)."""
    return 256 + s * (x - 256)


def mir(pts):
    """The left half of an outline and its mirror image, one closed line."""
    return pts + [(512 - x, y) for x, y in reversed(pts)]


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def window(m, pad=0.0):
    ys, xs = np.where(m.max(axis=1) > 0.004)[0], np.where(m.max(axis=0) > 0.004)[0]
    if not len(ys):
        return None
    p = int(pad * K) + 1
    return slice(max(0, ys[0] - p), min(N, ys[-1] + p + 1)), slice(max(0, xs[0] - p), min(N, xs[-1] + p + 1))


def grown(m, r):
    """gen_sprays.grown, only where the mask is."""
    w = window(m, r + 2)
    out = np.zeros_like(m)
    if w:
        out[w] = np.clip((r - ndi.distance_transform_edt(m[w] < 0.5) / K) * K + 0.5, 0, 1)
    return out


def shrunk(m, r):
    w = window(m, 2)
    out = np.zeros_like(m)
    if w:
        out[w] = np.clip((ndi.distance_transform_edt(m[w] > 0.5) / K - r) * K + 0.5, 0, 1)
    return out


def soft(m, r):
    w = window(m, r * 3.2)
    out = np.zeros_like(m)
    if w:
        out[w] = ndi.gaussian_filter(m[w], r * K)
    return out


def brush(pts, w, shape='leaf', smooth=True, closed=False):
    """A line whose width lives: 'leaf' thin – fat – thin, 'out' fat to thin, 'in' thin to fat, or a list of widths."""
    path = spline(pts, closed=closed, steps=20) if smooth and len(pts) > 2 else list(pts)
    seg = np.cumsum([0] + [math.hypot(b[0] - a[0], b[1] - a[1]) for a, b in zip(path, path[1:])])
    n = max(2, int(seg[-1] * 1.4))
    t = np.linspace(0, seg[-1], n)
    xs, ys = np.interp(t, seg, [p[0] for p in path]), np.interp(t, seg, [p[1] for p in path])
    u = t / max(1e-6, seg[-1])
    if shape == 'leaf':
        k = np.sin(np.pi * np.clip(u, 0.0, 1.0)) ** 0.7
    elif shape == 'out':
        k = (1 - u) ** 0.75
    elif shape == 'in':
        k = u ** 0.75
    else:
        k = np.interp(u, np.linspace(0, 1, len(shape)), shape)

    def go(d):
        for x, y, q in zip(xs, ys, k):
            r = max(0.7, w * q / 2) * K
            x, y = (x + OFF) * K, (y + OFF) * K
            d.ellipse((x - r, y - r, x + r, y + r), fill=255)
    return G._draw(go)


def at(pts, deg=0.0, cx=256, cy=256, dx=0.0, dy=0.0, k=1.0):
    """Points turned round (cx, cy), scaled and moved."""
    c, s = math.cos(math.radians(deg)) * k, math.sin(math.radians(deg)) * k
    return [(cx + (x - cx) * c - (y - cy) * s + dx, cy + (x - cx) * s + (y - cy) * c + dy) for x, y in pts]


def across(sl, m, cols, angle):
    """Colours along a line over the mask's own box."""
    x, y = XX[sl], YY[sl]
    a = math.radians(angle)
    ux, uy = math.cos(a), math.sin(a)
    q = (x * ux + y * uy)
    on = q[m > 0.5]
    lo, hi = (on.min(), on.max()) if len(on) else (0, 1)
    t = np.clip((q - lo) / max(1e-3, hi - lo), 0, 1)
    cols = [rgb(c) for c in cols]
    pos = np.linspace(0, 1, len(cols))
    return np.stack([np.interp(t, pos, [c[k] for c in cols]) for k in range(3)], axis=-1).astype(np.float32)


class Art(G.Paint):
    """A layer of paint that knows where the light comes from."""

    def put(self, m, colour, alpha=1.0):
        w = window(m)
        if not w:
            return self
        if isinstance(colour, (list, tuple)) and isinstance(colour[0], str):
            colour = across(w, m[w], colour, 90)
        elif isinstance(colour, (str, tuple, list)):
            colour = rgb(colour)
        else:
            colour = colour[w]
        q = m[w] * alpha
        a, c = self.a[w], self.c[w]
        out = q + a * (1 - q)
        k = np.where(out > 1e-6, q / np.maximum(out, 1e-6), 0)[..., None]
        self.c[w] = colour * k + c * (1 - k)
        self.a[w] = out
        return self

    def light(self, m, colour, alpha=1.0):
        """Paint that glows: it only makes lighter what is there."""
        w = window(m)
        if w:
            self.c[w] = 1 - (1 - self.c[w]) * (1 - rgb(colour) * (m[w] * alpha)[..., None])
        return self

    def dark(self, m, colour, alpha=1.0):
        """Paint that shades: it only makes darker what is there."""
        w = window(m)
        if w:
            k = (m[w] * alpha)[..., None]
            self.c[w] = self.c[w] * (1 - k) + self.c[w] * rgb(colour) * k
        return self

    def form(self, m, cols, dark='#2a0a4a', rim=None, w=9.0, R=None, angle=90, ink=INK, deep=0.5, hot='#fff8d8', shine=0.92, streak=1.0, bend=0.24, tone=0.0, rimw=8.0):
        """
        One rounded part. `cols` from its top down (or along `angle`), `dark` the colour of its shade, `rim` the light from
        behind, `R` how far from the edge it is round, `deep` how strong the shade is, `tone` the step of a halftone in it.
        """
        sl = window(m, w + 3)
        if not sl:
            return m
        q = m[sl]
        if w > 0:
            self.put(grown(m, w), ink)
        d = ndi.distance_transform_edt(q > 0.5) / K
        top = float(d.max())
        R = min(top, R or 46.0)
        h = R * np.sqrt(np.clip(1 - (1 - np.clip(d / max(R, 1e-3), 0, 1)) ** 2, 0, 1))
        h = ndi.gaussian_filter(h, max(0.8, R * bend) * K * 0.5)
        gy, gx = np.gradient(h, 1.0 / K)
        ln = np.sqrt(gx * gx + gy * gy + 1)
        nx, ny, nz = -gx / ln, -gy / ln, 1 / ln
        lit = nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]
        base = across(sl, q, cols, angle) if isinstance(cols, (list, tuple)) and isinstance(cols[0], str) else np.broadcast_to(rgb(cols), q.shape + (3,)).copy() if isinstance(cols, str) else cols[sl]
        dk = rgb(dark)
        # shade: the colour itself, deeper, and then the colour of the dark side
        low = base * (0.42 + 0.58 * dk) * 0.80 + dk * 0.20
        lower = low * 0.45 + dk * 0.45
        c = base
        lt = step(0.56, 0.96, lit) * 0.42
        c = c + (rgb(hot) - c) * lt[..., None]
        air = (1 - step(0.18, 0.56, lit)) * 0.42 * deep * 2
        c = c + (low - c) * np.clip(air, 0, 1)[..., None]
        edge = 0.24
        if tone:
            edge = edge + (0.5 - np.clip(self._dots(sl, tone), 0, 1)) * 0.22
        one = np.clip((edge - lit) * 26 + 0.5, 0, 1) * min(1, deep * 1.5)
        c = c + (low - c) * one[..., None]
        two = np.clip((-0.14 - lit) * 22 + 0.5, 0, 1) * min(1, deep * 1.3)
        c = c + (lower - c) * two[..., None]
        if rim:
            side = nx * BOUNCE[0] + ny * BOUNCE[1]
            ww = rimw * step(0.42, 0.86, side) * min(1, top / 9)
            band = np.clip((ww - np.abs(d - ww * 0.5 - 0.6) * 2) * K * 0.6, 0, 1) * (ww > 0.8)
            c = c + (rgb(rim) - c) * (band * 0.95)[..., None]
        if shine and streak:
            side = -(nx * BOUNCE[0] + ny * BOUNCE[1])
            ww = 6.5 * streak * step(0.55, 0.95, side) * min(1, top / 12)
            off = min(9.0, top * 0.34)
            band = np.clip((ww * 0.5 - np.abs(d - off)) * K * 0.8 + 0.3, 0, 1) * (ww > 0.9)
            c = c + (1 - c) * (band * shine)[..., None]
        full = np.zeros((N, N, 3), dtype=np.float32)
        full[sl] = c
        self.put(m, full)
        return m

    @staticmethod
    def _dots(sl, s, angle=30):
        a = math.radians(angle)
        u = (XX[sl] * math.cos(a) + YY[sl] * math.sin(a)) / s
        v = (-XX[sl] * math.sin(a) + YY[sl] * math.cos(a)) / s
        return np.hypot(u - np.floor(u) - 0.5, v - np.floor(v) - 0.5) / 0.7

    def ink(self, *pts, w=7, shape='leaf', colour=INK, inside=None, alpha=1.0, smooth=True):
        """Drawn lines, each with a living width."""
        m = union(*[brush(p, w, shape, smooth) for p in pts])
        return self.put(both(m, inside) if inside is not None else m, colour, alpha)

    def gleam(self, x, y, r, colour='#ffffff', ink=None, rot=-90):
        """A star of light."""
        m = union(star(x, y, r, r * 0.16, 4, rot=rot), star(x, y, r * 0.5, r * 0.18, 4, rot=rot + 45))
        if ink:
            self.put(grown(m, 5), ink)
        self.put(soft(m, r * 0.14), colour, 0.6)
        return self.put(m, colour)


# ───────────── what stands behind ─────────────

def swoosh(x0, y0, x1, y1, w, seed=0, bend=0.0, dry=0.45):
    """One pull of a wide brush: full where it starts, torn into bristles where it ends."""
    rnd = np.random.RandomState(seed)
    ln = math.hypot(x1 - x0, y1 - y0)
    ux, uy = (x1 - x0) / ln, (y1 - y0) / ln
    u = ((XX - x0) * ux + (YY - y0) * uy) / ln
    v = (-(XX - x0) * uy + (YY - y0) * ux) / w + bend * ln / w * 4 * u * (1 - u)
    lines = 34
    ends = ndi.gaussian_filter1d(rnd.rand(lines * 8), 3.2)
    ends = (ends - ends.min()) / np.ptp(ends)
    begin = ndi.gaussian_filter1d(rnd.rand(lines * 8), 5)
    begin = (begin - begin.min()) / np.ptp(begin)
    at_ = np.clip((v + 0.5) * (lines * 8 - 1), 0, lines * 8 - 1).astype(int)
    m = (np.abs(v) < 0.5 - 0.04 * begin[at_]) & (u > -0.03 + 0.05 * begin[at_]) & (u < 1 - dry * ends[at_])
    # the hairs of the brush: long gaps that open toward the end
    gaps = ndi.gaussian_filter1d(rnd.rand(lines * 8), 1.1)
    gaps = (gaps - gaps.min()) / np.ptp(gaps)
    m &= ~((gaps[at_] > 0.72) & (u > 1 - dry * 1.6 * gaps[at_]))
    return m.astype(np.float32)


def dotfade(cx, cy, r0, r1, s=13, angle=24):
    """Halftone that gets smaller with the way out: full at r0, gone at r1."""
    a = math.radians(angle)
    u = (XX * math.cos(a) + YY * math.sin(a)) / s
    v = (-XX * math.sin(a) + YY * math.cos(a)) / s
    far = np.clip((r1 - np.hypot(XX - cx, YY - cy)) / (r1 - r0), 0, 1)
    return (np.hypot(u - np.floor(u) - 0.5, v - np.floor(v) - 0.5) < 0.72 * far ** 0.8 - 0.06).astype(np.float32)


def splash(seed, cx, cy, r, n=17, reach=1.5, squash=1.0):
    """Paint thrown at the wall: a wobbly pool, tongues that get thin on their way out, drops that flew on."""
    rnd = np.random.RandomState(seed)
    ms = [blob([(cx + math.cos(i * math.tau / 22) * r * (0.84 + rnd.rand() * 0.22), cy + math.sin(i * math.tau / 22) * r * squash * (0.84 + rnd.rand() * 0.22)) for i in range(22)])]
    for i in range(n):
        a = (i + (rnd.rand() - 0.5) * 0.7) * math.tau / n
        far = 1.0 + (reach - 1.0) * rnd.rand() ** 1.3
        w = r * (0.26 + rnd.rand() * 0.20)
        c, s_ = math.cos(a), math.sin(a) * squash
        turn = (rnd.rand() - 0.5) * 0.12
        ms.append(brush([(cx + c * r * 0.70, cy + s_ * r * 0.70), (cx + (c - s_ * turn) * r * (0.7 + far) / 2, cy + (s_ + c * turn) * r * (0.7 + far) / 2), (cx + c * r * far, cy + s_ * r * far)], w, [1.35, 0.92, 0.54, 0.33, 0.25, 0.26, 0.33, 0.26]))
        if rnd.rand() < 0.5:
            q, f2 = w * (0.10 + rnd.rand() * 0.08), far + 0.09 + rnd.rand() * 0.10
            ms.append(ell(cx + c * r * f2, cy + s_ * r * f2, q * (1.1 + rnd.rand() * 0.5), q, math.degrees(math.atan2(s_, c))))
    return union(*ms)


def lick(x, y, h, w, sway=0.3, lean=0.0, up=-90.0, cut=1.0, thin=1.0):
    """A lick of fire: it swells, swings to one side and ends in a hooked point. `cut` shortens it, `thin` makes it slim."""
    pts = [(0, 0), (-sway * 0.55, 0.26), (sway * 0.10, 0.52), (sway * 0.62 + lean * 0.5, 0.74), (sway * 0.18 + lean, 1.0)]
    a = math.radians(up)
    ux, uy = math.cos(a), math.sin(a)
    path = [(x + (ux * v - uy * q) * h * (cut if i else 1), y + (uy * v + ux * q) * h * (cut if i else 1)) for i, (q, v) in enumerate(pts)]
    return brush(path, w * thin, [0.86, 1.0, 0.94, 0.74, 0.46, 0.2, 0.02])


def blaze(f, licks, cols, base=None, ink='#0a0630', w=10, dark='#1a0050', rim=None, spill=(0.74, 0.46), **kw):
    """
    A fire of many licks (x, y, h, w, sway, lean[, up]): one outline round all, then each layer of heat on its own.
    `cols` = a list of gradients from the outer flame to the core.
    """
    low = [] if base is None else [base]
    whole = union(*[lick(*q) for q in licks], *low)
    f.form(whole, cols[0], dark=dark, rim=rim, w=w, ink=ink, R=kw.pop('R', 16), streak=0, deep=kw.pop('deep', 0.5), **kw)
    for i, c in enumerate(cols[1:]):
        k = spill[min(i, len(spill) - 1)]
        m = union(*[lick(*q, cut=0.40 + 0.52 * k, thin=k) if len(q) == 7 else lick(*q, -90.0, 0.40 + 0.52 * k, k) for q in licks], *[shrunk(z, 14 + 20 * i) for z in low])
        f.put(both(m, whole), c)
    return whole


def bolt(pts, w, seed=0, rough=0.35):
    """A zigzag of lightning along the points: sharp corners, a sharp end."""
    rnd = np.random.RandomState(seed)
    path = [pts[0]]
    for a, b in zip(pts, pts[1:]):     # a small step back in the middle of each stretch
        ln = math.hypot(b[0] - a[0], b[1] - a[1])
        nx, ny = -(b[1] - a[1]) / ln, (b[0] - a[0]) / ln
        k = (0.5 + rnd.rand() * 0.5) * ln * rough * (1 if rnd.rand() < 0.5 else -1) * 0.5
        path += [(a[0] * 0.38 + b[0] * 0.62 + nx * k, a[1] * 0.38 + b[1] * 0.62 + ny * k), (a[0] * 0.56 + b[0] * 0.44 - nx * k * 0.5, a[1] * 0.56 + b[1] * 0.44 - ny * k * 0.5), b]
    left, right = [], []
    n = len(path) - 1
    for i, (x, y) in enumerate(path):
        x0, y0 = path[max(0, i - 1)]
        x1, y1 = path[min(n, i + 1)]
        ln = math.hypot(x1 - x0, y1 - y0) or 1
        q = w / 2 * (1 - (i / n) ** 1.5) * (0.75 if i == 0 else 1.15 if i % 3 else 0.9)
        left.append((x - (y1 - y0) / ln * q, y + (x1 - x0) / ln * q))
        right.append((x + (y1 - y0) / ln * q, y - (x1 - x0) / ln * q))
    return poly(left + right[::-1])


def lock(x0, y0, x1, y1, w, bend=0.2):
    """A pointed lock of fur, swept to one side."""
    ln = math.hypot(x1 - x0, y1 - y0)
    nx, ny = -(y1 - y0) / ln, (x1 - x0) / ln
    line = lambda k, o: [((1 - t) ** 2 * (x0 + nx * o) + 2 * t * (1 - t) * ((x0 + x1) / 2 + nx * (k * ln + o)) + t * t * x1, (1 - t) ** 2 * (y0 + ny * o) + 2 * t * (1 - t) * ((y0 + y1) / 2 + ny * (k * ln + o)) + t * t * y1) for t in np.linspace(0, 1, 14)]  # noqa: E731
    return poly(line(bend, w / 2) + line(bend * 0.8, -w / 2)[::-1])


# ───────────── the whole picture ─────────────

def closed(m, most=1500):
    """The mask without its small holes (square units); a big one stays open."""
    holes, n = ndi.label(ndi.binary_fill_holes(m > 0.5) & (m <= 0.5))
    if not n:
        return m
    size = np.bincount(holes.ravel()) / (K * K)
    size[0] = 0
    return np.maximum(m, ((size > 0) & (size < most))[holes].astype(np.float32))


def wall(front, back=None, white='#ffffff', halo=('#ff4fa0', '#7a2aff'), angle=60, fog=None, seed=1, w1=8, w2=9, drip=(), length=(16, 44), speck=150, haze=0.6):
    """
    The outlines, the drips and the mist round a picture → RGBA. Like gen_sprays.finish, with a second outline that goes
    from one colour to another and wet drips.
    """
    out = Art()
    fog = fog or halo[0]
    core = (front.a > 0.5).astype(np.float32)
    first = closed(grown(core, w1)) if w1 else core
    second = grown((first > 0.5).astype(np.float32), w2)
    second = closed(second)
    runs = G.drips(second, seed, drip, length=length, floor=566) if drip else None
    if runs is not None:
        second = union(second, runs)
    whole = second if back is None else np.maximum(second, back.a)
    solid = (whole > 0.5).astype(np.float32)
    d = ndi.distance_transform_edt(solid < 0.5) / K
    grain = G.noise(seed + 10, (0.8, 0.5), (3, 0.6), (12, 0.5))
    x0, y0, x1, y1 = G.bounds(solid)
    side = max(x1 - x0, y1 - y0) + 2 * G.MIST
    left, top = (x0 + x1 - side) / 2, (y0 + y1 - side) / 2
    edge = np.clip(np.minimum.reduce([XX - left, YY - top, left + side - XX, top + side - YY]) / 22, 0, 1)
    mist = np.exp(-(d / 30) ** 2) * (0.75 + 0.25 * grain) * edge
    t = np.clip(((XX - 256) * math.cos(math.radians(angle)) + (YY - 256) * math.sin(math.radians(angle))) / 460 + 0.5, 0, 1)[..., None]
    c0, c1 = rgb(halo[0]), rgb(halo[1])
    out.put(np.clip(mist, 0, 1), (rgb(fog) * (1 - t) + (rgb(fog) * 0.35 + c1 * 0.65) * t).astype(np.float32), haze)
    rnd = np.random.RandomState(seed + 20)
    ims = [G.Image.new('L', (N, N), 0) for _ in range(2)]
    pens = [G.ImageDraw.Draw(i) for i in ims]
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
        pens[0 if rnd.rand() < 0.72 else 1].ellipse((px - r, py - r, px + r, py + r), fill=255)
        speck -= 1
    out.put(np.asarray(ims[0], dtype=np.float32) / 255, fog, 0.95)
    out.put(np.asarray(ims[1], dtype=np.float32) / 255, white, 0.95)
    if back is not None:
        out.over(back)
    out.put(second, (c0 * (1 - t) + c1 * t).astype(np.float32))
    out.put(minus(second, shift(second, 4, 5)), '#ffffff', 0.35)
    if runs is not None:     # wet paint: a thread of light down each run
        r = both(second, minus(runs, first))
        out.put(both(shrunk(r, 1.6), minus(shrunk(r, 1.6), shift(shrunk(r, 1.6), 2.6, 1))), '#ffffff', 0.6)
    out.put(first, white)
    out.over(front)
    tone = 1 + 0.028 * G.noise(seed + 30, (0.6, 0.8), (5, 0.6))
    out.c = np.clip(out.c * tone[..., None], 0, 1)
    return G.fit(np.dstack([out.c * out.a[..., None], out.a]), left, top, side)


# ───────────── the pictures ─────────────

GOLD = ['#fffab8', '#ffdc3a', '#ffa814', '#d8640a']


def crown_on(f, cx, cy, w, h, deg=0.0, gems=('#ff3f6a', '#2ae0ff', '#ff3f6a'), rim='#ff9ad8', back=True, line=10):
    """A heavy crown seen a little from below, its middle at (cx, cy) on the band."""
    T = lambda p: at(p, deg, cx, cy)  # noqa: E731
    a = w / 2
    if back:       # the inside of the far half
        f.form(poly(T([(cx - a * 0.92, cy - h * 0.24), (cx - a * 0.62, cy - h * 0.62), (cx - a * 0.3, cy - h * 0.30), (cx, cy - h * 0.56), (cx + a * 0.3, cy - h * 0.30), (cx + a * 0.62, cy - h * 0.62), (cx + a * 0.92, cy - h * 0.24), (cx, cy - h * 0.02)])),
               ['#b8560a', '#7a2a08'], dark='#3a0a14', w=line, streak=0, R=8)
    pts = [(cx - a, cy - h * 0.02), (cx - a * 1.16, cy - h * 0.72), (cx - a * 0.60, cy - h * 0.30), (cx - a * 0.52, cy - h * 0.34), (cx - a * 0.02, cy - h * 1.06), (cx + a * 0.02, cy - h * 1.06), (cx + a * 0.52, cy - h * 0.34), (cx + a * 0.60, cy - h * 0.30), (cx + a * 1.16, cy - h * 0.72), (cx + a, cy - h * 0.02),
           (cx + a * 0.5, cy + h * 0.13), (cx, cy + h * 0.18), (cx - a * 0.5, cy + h * 0.13)]
    m = poly(T(pts))
    m = (grown(shrunk(m, 3), 3) > 0.5).astype(np.float32)
    f.form(m, GOLD, dark='#7a1a14', rim=rim, w=line, R=22, deep=0.6, tone=9)
    # light on the points
    for px, py, q in ((-0.86, -0.36, 1), (0.0, -0.66, 1.2), (0.86, -0.36, 1)):
        x, y = T([(cx + a * px, cy + h * py)])[0]
        f.form(ell(x, y, w * 0.034 * q, w * 0.05 * q, deg), ['#fffbe0', '#ffb82a'], w=3.5, streak=0, R=6)
    for px, py, c, q in ((-1.16, -0.76, gems[1], 1), (0, -1.12, gems[0], 1.25), (1.16, -0.76, gems[1], 1)):
        x, y = T([(cx + a * px, cy + h * py)])[0]
        r = w * 0.055 * q
        f.form(ell(x, y, r), [c, c], dark='#2a0040', w=line * 0.8, R=r, rim='#ffffff', rimw=4)
    # the band with its stones
    arc = lambda k, up: [(cx + a * t, cy + h * (0.18 * (1 - t * t) + up) + 0.0) for t in np.linspace(-1.03, 1.03, 13) * k]  # noqa: E731
    band = poly(T(arc(1, -0.10) + arc(1, 0.14)[::-1]))
    f.form(band, ['#fff2a0', '#ffc020', '#d06a08'], dark='#7a1a14', rim=rim, w=line * 0.9, R=14, deep=0.6)
    for t, c, q in ((-0.72, gems[1], 0.8), (-0.37, gems[2], 0.9), (0, gems[0], 1.25), (0.37, gems[2], 0.9), (0.72, gems[1], 0.8)):
        x, y = T([(cx + a * t, cy + h * (0.18 * (1 - t * t) + 0.02))])[0]
        r = w * 0.042 * q
        f.form(poly(at([(x, y - r * 1.25), (x + r * (1.1 - abs(t) * 0.4), y), (x, y + r * 1.25), (x - r * (1.1 - abs(t) * 0.4), y)], deg, x, y)), ['#ffffff', c, c], dark='#2a0040', w=line * 0.5, R=r, streak=0)


def spray_fireskull():
    """A laughing skull with a crown, in a fire of ghosts."""
    f = Art()
    bone, dk = ['#ffffff', '#fff4dc', '#ffd0b0'], '#4a1070'
    # the jaw hangs open
    jaw = blob(mir([(150, 366), (146, 404), (162, 448), (196, 480), (236, 494), (256, 495)]) )
    f.form(jaw, ['#ffe8cc', '#f0c0a0'], dark=dk, rim='#4af0ff', R=34, deep=0.6)
    f.put(both(shrunk(jaw, 5), blob(mir([(180, 380), (190, 424), (222, 446), (256, 450)]))), ['#2a0838', '#5a1060'])
    skull = blob(mir([(256, 132), (194, 138), (140, 170), (112, 228), (114, 280), (132, 316), (124, 342), (142, 366), (178, 372), (194, 396), (228, 406), (256, 407)]))
    f.form(skull, bone, dark=dk, rim='#4af0ff', w=11, R=74, deep=0.62, tone=10, rimw=11)
    # hollows of the temples and under the cheekbones
    for s in (1, -1):
        f.dark(both(skull, soft(blob([(X(118, s), 232), (X(150, s), 240), (X(146, s), 292), (X(120, s), 300)]), 5)), '#8a3a80', 0.55)
        f.dark(both(skull, soft(blob([(X(140, s), 346), (X(182, s), 340), (X(204, s), 372), (X(180, s), 384), (X(146, s), 370)]), 5)), '#8a3a80', 0.6)
        eye = blob([(X(140, s), 256), (X(158, s), 236), (X(196, s), 250), (X(234, s), 282), (X(230, s), 312), (X(196, s), 330), (X(156, s), 318), (X(138, s), 290)])
        f.put(grown(eye, 6), INK)
        f.put(eye, ['#1c0430', '#3a0a6a'])
        f.light(both(eye, soft(ell(X(190, s), 294, 34, 30), 9)), '#1a6aff', 1.0)
        fire = blob([(X(168, s), 306), (X(160, s), 284), (X(172, s), 270), (X(166, s), 246), (X(188, s), 264), (X(204, s), 258), (X(214, s), 286), (X(212, s), 308), (X(190, s), 318)])
        f.put(fire, ['#8af8ff', '#2ab8ff'])
        f.put(blob([(X(178, s), 306), (X(176, s), 288), (X(186, s), 276), (X(200, s), 288), (X(200, s), 304), (X(189, s), 311)]), '#ffffff')
        # the brow, heavy and angry
        f.form(blob([(X(124, s), 232), (X(150, s), 212), (X(196, s), 226), (X(244, s), 270), (X(240, s), 286), (X(204, s), 258), (X(156, s), 240), (X(134, s), 250)]), bone, dark=dk, w=0, R=14, streak=0.8, deep=0.5)
        f.ink([(X(134, s), 250), (X(156, s), 240), (X(204, s), 258), (X(240, s), 288)], w=8, shape='in')
        f.ink([(X(136, s), 330), (X(160, s), 342), (X(188, s), 344)], w=7, inside=skull)
    nose = blob([(256, 316), (240, 338), (236, 360), (248, 364), (256, 354), (264, 364), (276, 360), (272, 338)])
    f.put(grown(nose, 3), INK)
    f.put(nose, ['#3a0a5a', '#1c0430'])
    # teeth, one by one
    f.put(both(skull, brush([(172, 374), (214, 384), (256, 386), (298, 384), (340, 374)], 8, 'leaf')), INK)
    for x, w, y, h in ((187, 21, 379, 27), (209, 23, 383, 31), (233, 24, 385, 34), (257, 24, 385, 34), (281, 23, 383, 31), (303, 21, 379, 27)):
        f.form(box(x, y, w - 1, h, 7), ['#ffffff', '#ffeccb'], dark=dk, w=4.5, R=9, streak=0.7, deep=0.55)
    for x, w, y, h in ((191, 21, 437, 26), (213, 21, 443, 28), (235, 21, 446, 29), (257, 21, 446, 29), (279, 21, 443, 28), (301, 20, 437, 26)):
        f.form(box(x, y, w - 1, h, 7), ['#fff6e2', '#f0cfae'], dark=dk, w=4.5, R=9, streak=0.5, deep=0.55)
    f.ink([(348, 178), (330, 200), (344, 214), (322, 236)], w=8, shape='out', smooth=False)
    f.ink([(344, 214), (360, 222)], w=5, shape='out', smooth=False)
    f.ink([(170, 470), (186, 452)], [(214, 488), (220, 476)], [(300, 488), (294, 476)], w=5)
    crown_on(f, 252, 156, 214, 104, -7, gems=('#ff2f6a', '#3af0a0', '#ff2f6a'), rim='#7af4ff')
    # the fire of ghosts
    b = Art()
    licks = []
    for s, q in ((1, 1), (-1, -1)):
        licks += [(X(150, s), 440, 330, 150, -0.30 * q, -0.30 * q), (X(140, s), 400, 400, 130, 0.20 * q, -0.16 * q), (X(170, s), 470, 230, 130, 0.30 * q, -0.40 * q), (X(176, s), 330, 330, 110, -0.22 * q, -0.10 * q), (X(222, s), 280, 300, 84, 0.18 * q, -0.02 * q), (X(190, s), 480, 150, 110, -0.2 * q, -0.5 * q)]
    blaze(b, licks, [['#d88aff', '#8a4aff', '#3a3af0', '#141a9a'], ['#9af8ff', '#2ac0ff', '#2a5aff'], ['#ffffff', '#c8fbff']], rim='#ff6ae0', spill=(0.66, 0.34), R=22)
    for x, y, r in ((66, 150, 10), (52, 196, 6), (452, 138, 11), (470, 190, 7), (120, 74, 7), (404, 66, 8)):
        b.form(poly([(x, y - r * 1.7), (x + r, y), (x, y + r * 1.2), (x - r, y)]), ['#ffffff', '#5ad8ff'], w=5, R=r, streak=0, ink='#0a0630')
    return wall(f, b, white='#eafcff', halo=('#ff4fd0', '#6a2aff'), seed=101, drip=(150, 238, 330, 392), length=(10, 30), fog='#5a6aff', w1=0, w2=9)


def petal(f, x, y, r, deg, cols=('#ffe0ee', '#ff8ab8'), ink='#5a0a3a', w=4):
    """A cherry petal with its notch."""
    m = blob(at([(x, y + r), (x - r * 0.72, y + r * 0.1), (x - r * 0.5, y - r * 0.8), (x, y - r * 0.55), (x + r * 0.5, y - r * 0.8), (x + r * 0.72, y + r * 0.1)], deg, x, y))
    f.form(m, list(cols), dark='#8a1a6a', w=w, R=r * 0.6, streak=0.5, ink=ink)


def spray_samurai():
    """The war mask of a samurai in front of a red sun."""
    f = Art()
    navy, gold, red = ['#6a7aff', '#2e34b0', '#14145a'], GOLD, ['#ff8a5a', '#f0202e', '#8a0630']
    # the neck guard: four plates a side, laced in red, each lying over the next
    for i in (3, 2, 1, 0):
        for s in (1, -1):
            y, o = 262 + i * 44, i * 15
            m = blob([(X(176, s), y - 16), (X(118 - o, s), y - 12), (X(74 - o * 1.25, s), y + 18), (X(48 - o * 1.3, s), y + 56), (X(74 - o, s), y + 62), (X(122 - o * 0.6, s), y + 46), (X(184, s), y + 40)])
            f.form(m, navy, dark='#0a0630', rim='#ff5a9a', w=9, R=20, deep=0.6)
            low = both(m, minus(m, shift(m, 0, -9)))
            f.put(low, ['#ffe27a', '#e08a14'])
            for k in range(6):
                u = k / 5
                x0, y0 = 160 - u * (86 + o), y - 2 + u * u * 34
                f.put(both(shrunk(m, 3), brush([(X(x0, s), y0), (X(x0 - 3, s), y0 + 22)], 9, [1, 1], smooth=False)), '#ff3a4a')
                f.put(both(shrunk(m, 3), brush([(X(x0 + 2, s), y0 + 3), (X(x0, s), y0 + 13)], 3, [1, 1], smooth=False)), '#ffc0a0')
    # the dark behind the eyes
    f.form(blob(mir([(256, 214), (166, 220), (134, 262), (136, 330), (180, 360), (256, 370)])), ['#1a0a2c', '#0c0418'], w=9, streak=0, deep=0.2)
    # the mask
    mask = blob(mir([(256, 262), (232, 268), (214, 300), (172, 292), (136, 292), (130, 336), (146, 388), (180, 432), (222, 458), (256, 464)]))
    f.form(mask, red, dark='#3a0036', rim='#ffb04a', w=10, R=56, deep=0.62, tone=10)
    for s in (1, -1):
        f.ink([(X(150, s), 316), (X(180, s), 322), (X(206, s), 344), (X(196, s), 372)], [(X(146, s), 342), (X(168, s), 350), (X(180, s), 374)], w=9, inside=mask)
        f.put(both(mask, brush([(X(146, s), 306), (X(178, s), 309), (X(208, s), 326)], 9)), '#ffc09a', 0.9)
    mouth = blob(mir([(256, 368), (222, 366), (182, 380), (184, 410), (212, 430), (256, 434)]))
    f.put(grown(mouth, 7), INK)
    f.put(mouth, ['#2a0418', '#6a0a2a'])
    for x, y, w, h in ((206, 372, 20, 20), (226, 370, 20, 22), (246, 369, 20, 23), (266, 370, 20, 22), (286, 372, 20, 20)):
        f.form(box(x, y - 4, w - 1, h, 4), ['#ffffff', '#ffe6b0'], dark='#7a3a10', w=3.5, R=8, streak=0.6)
    for s in (1, -1):
        f.form(poly([(X(186, s), 378), (X(206, s), 374), (X(192, s), 412)]), ['#ffffff', '#ffe6b0'], dark='#7a3a10', w=4, R=8, streak=0.6)
        f.form(poly([(X(200, s), 428), (X(222, s), 432), (X(208, s), 396)]), ['#ffffff', '#ffe6b0'], dark='#7a3a10', w=4, R=8, streak=0.6)
    for x in (228, 246, 265):
        f.form(box(x, 416, 18, 16, 4), ['#ffffff', '#ffe6b0'], dark='#7a3a10', w=3.5, R=7, streak=0.4)
    nose = blob(mir([(256, 246), (246, 262), (234, 306), (222, 332), (236, 346), (256, 350)]))
    f.form(nose, red, dark='#3a0036', rim='#ffb04a', w=8, R=22, deep=0.6)
    f.put(union(ell(240, 340, 7, 4, -16), ell(272, 340, 7, 4, 16)), INK)
    # a white moustache and a beard, every hair a stroke
    for s in (1, -1):
        for pts, w in (([(X(244, s), 354), (X(204, s), 350), (X(160, s), 366), (X(128, s), 412)], 22), ([(X(236, s), 356), (X(196, s), 358), (X(166, s), 382), (X(152, s), 420)], 15), ([(X(248, s), 350), (X(210, s), 338), (X(168, s), 344), (X(134, s), 372)], 14)):
            m = brush(pts, w, 'out')
            f.form(m, ['#ffffff', '#d8e0ff'], dark='#4a3a9a', w=5, R=8, streak=0)
    for x, l, b in ((214, 62, -10), (298, 62, 10), (234, 78, -6), (278, 78, 6), (256, 92, 0)):
        f.form(brush([(x, 446), (x + b * 0.3, 446 + l * 0.5), (x + b, 446 + l)], 24, 'out'), ['#ffffff', '#c8d2ff'], dark='#4a3a9a', w=6, R=9, streak=0)
    # the eyes burn in the gap
    for s in (1, -1):
        eye = poly([(X(152, s), 254), (X(188, s), 258), (X(238, s), 288), (X(222, s), 298), (X(180, s), 292), (X(158, s), 278)])
        f.light(soft(eye, 10), '#ff7a1a', 1.0)
        f.form(eye, ['#ffffff', '#fff07a', '#ffb01a'], dark='#d84a00', w=0, R=10, streak=0, deep=0.4)
        f.put(both(eye, ell(X(204, s), 278, 6, 12, 20 * s)), INK)
    # the bowl of the helmet with its ribs
    bowl = blob(mir([(256, 74), (196, 84), (148, 120), (122, 178), (122, 240), (190, 226), (256, 222)]))
    f.form(bowl, navy, dark='#0a0630', rim='#ff5a9a', w=11, R=70, deep=0.6)
    for q in (-0.84, -0.46, 0.46, 0.84):
        x1 = 256 + q * 128
        f.ink([(256 + q * 36, 82), (256 + q * 106, 144), (x1, 232)], w=9, shape='in', inside=bowl)
        f.ink([(256 + q * 36 - 3, 84), (256 + q * 106 - 4, 146), (x1 - 4, 232)], w=5, shape='in', inside=bowl, colour='#ffd84a')
    # the turned-back cheek plates
    for s in (1, -1):
        m = blob([(X(134, s), 196), (X(92, s), 186), (X(60, s), 206), (X(64, s), 246), (X(104, s), 268), (X(140, s), 250)])
        f.form(m, red, dark='#3a0036', rim='#ffb04a', w=9, R=16)
        f.form(ell(X(98, s), 226, 15), gold, dark='#7a1a14', w=5, R=10)
    brim = poly(spline(mir([(256, 208), (190, 214), (130, 238), (104, 274), (128, 276), (178, 252), (256, 244)]), steps=8))
    f.form(brim, gold, dark='#7a1a14', rim='#ff9ad8', w=9, R=14, deep=0.6)
    for x, y in ((150, 252), (184, 237), (220, 229), (292, 229), (328, 237), (362, 252)):
        f.put(ell(x, y, 4.6), '#7a2a08')
        f.put(ell(x - 1, y - 1, 2.2), '#fff6c0')
    # the great horns
    for s in (1, -1):
        m = poly(spline([(X(252, s), 212), (X(196, s), 184), (X(136, s), 128), (X(98, s), 62), (X(92, s), 6), (X(116, s), 26), (X(150, s), 84), (X(196, s), 132), (X(252, s), 160)], steps=10))
        f.form(m, ['#fffce0', '#ffe04a', '#ffa814', '#d8640a'], dark='#7a1a14', rim='#ff9ad8', w=10, R=20, deep=0.65, angle=70)
    f.form(poly(spline(mir([(256, 132), (234, 160), (226, 192), (240, 218), (256, 226)]), steps=8)), red, dark='#3a0036', w=9, R=18)
    f.form(poly([(256, 158), (272, 184), (256, 210), (240, 184)]), ['#ffffff', '#ffe04a', '#f08a0c'], w=5, R=10, streak=0)
    # the sun, cut by dry strokes of the brush
    b = Art()
    sun = ell(256, 236, 246)
    b.form(sun, ['#ffb04a', '#ff4a3a', '#e0103a', '#90042e'], dark='#5a0030', rim='#ffd06a', w=10, R=60, deep=0.4, streak=0.8, tone=13)
    b.dark(both(sun, dotfade(256, 460, 60, 330, 15)), '#7a0030', 0.55)
    for y, x0, x1, w, sd in ((92, 20, 300, 12, 1), (122, 330, 520, 9, 2), (330, -10, 150, 13, 3), (300, 372, 540, 10, 4)):
        b.put(both(sun, swoosh(x0, y, x1, y, w, sd, dry=0.7)), '#ffe0b0', 0.8)
    for x, y, r, d in ((40, 92, 17, 30), (470, 70, 15, -40), (28, 210, 12, 80), (488, 214, 14, 110), (442, 28, 10, 10), (74, 30, 10, -70)):
        petal(b, x, y, r, d)
    return wall(f, b, white='#fff6e6', halo=('#ff9a2a', '#ff2a6a'), seed=102, drip=(150, 214, 300, 366), length=(8, 26), fog='#ff5a2a', w1=6, w2=7)


def wet(T, runs):
    """Short runs of wet paint at the given places (x, y, how long)."""
    return union(*[brush(T([(x, y), (x, y + h)]), 9, [0.8, 0.6, 0.6, 1.1], smooth=False) for x, y, h in runs])


def spray_catmask():
    """A street cat: a hood, a mask with a grin painted on it, headphones that glow."""
    f = Art()
    fur, dk = ['#7a6ad8', '#3a2f86', '#1a1446'], '#080420'
    T = lambda p: at(p, -6, 256, 280)  # noqa: E731
    # the hood behind and the shoulders
    hood = blob(T(mir([(256, 66), (168, 84), (92, 160), (62, 270), (74, 380), (46, 452), (60, 512), (256, 524)])))
    f.form(hood, ['#3af0d0', '#0fa8b0', '#0a5a8a'], dark='#06205a', rim='#ff6ad0', w=12, R=60, deep=0.6, tone=11)
    f.form(blob(T(mir([(256, 112), (184, 126), (124, 188), (104, 290), (124, 392), (180, 452), (256, 470)]))), ['#0a3a6a', '#061a40'], w=7, streak=0, deep=0.3)
    f.ink(T([(120, 420), (100, 460), (104, 500)]), T([(392, 420), (412, 460), (408, 500)]), T([(160, 462), (150, 490), (156, 508)]), T([(352, 462), (362, 490), (356, 508)]), w=9, inside=hood, colour='#063a66')
    # the ears come through it
    for s in (1, -1):
        f.form(blob(T([(X(118, s), 208), (X(92, s), 118), (X(92, s), 30), (X(108, s), 26), (X(172, s), 78), (X(224, s), 140)])), fur, dark=dk, rim='#3ae8ff', w=11, R=26, deep=0.6)
        f.form(blob(T([(X(134, s), 172), (X(114, s), 108), (X(114, s), 66), (X(154, s), 100), (X(188, s), 140)])), ['#ff8ad8', '#e02a9a', '#7a0a6a'], dark='#4a0050', w=0, R=16, streak=0)
        for q in ((120, 150, 142, 182), (134, 130, 160, 168)):
            f.ink(T([(X(q[0], s), q[1]), (X(q[2], s), q[3])]), w=9, colour='#3a2f86', smooth=False)
    head = blob(T(mir([(256, 122), (196, 130), (134, 168), (98, 232), (92, 300), (74, 326), (104, 336), (96, 372), (130, 376), (166, 424), (214, 446), (256, 450)])))
    f.form(head, fur, dark=dk, rim='#3ae8ff', w=12, R=70, deep=0.6, tone=10)
    for x0, x1, ln in ((236, 240, 186), (256, 256, 200), (276, 272, 186)):
        f.ink(T([(x0, 128), (x1, ln)]), w=13, shape='out', smooth=False, colour='#120c38')
    # half closed eyes that shine out of the dark
    for s in (1, -1):
        eye = blob(T([(X(126, s), 268), (X(150, s), 244), (X(194, s), 240), (X(228, s), 266), (X(224, s), 292), (X(186, s), 308), (X(146, s), 300)]))
        f.light(both(head, soft(eye, 14)), '#7aff3a', 0.55)
        f.put(grown(eye, 7), INK)
        f.form(eye, ['#4ae020', '#c8ff3a', '#f8ffa0'], dark='#0a6a3a', w=0, R=22, streak=0, deep=0.35, shine=0)
        f.put(both(eye, ell(*T([(X(182, s), 276)])[0], 11, 30, -6)), INK)
        lid = both(eye, poly(T([(X(110, s), 220), (X(240, s), 220), (X(240, s), 268), (X(110, s), 252)])))
        f.put(lid, '#2a2068')
        f.ink(T([(X(120, s), 254), (X(176, s), 260), (X(234, s), 270)]), w=9)
        f.put(ell(*T([(X(182, s) - 12, 272)])[0], 8, 7), '#ffffff')
        f.put(ell(*T([(X(182, s) + 14, 290)])[0], 4, 4), '#ffffff', 0.9)
        f.ink(T([(X(132, s), 222), (X(170, s), 212), (X(212, s), 230)]), w=10, colour='#120c38')
    # the mask
    mask = blob(T(mir([(256, 306), (228, 312), (176, 330), (112, 340), (116, 380), (146, 424), (196, 456), (256, 464)])))
    f.form(mask, ['#ff7ae0', '#f02a9a', '#a00a80'], dark='#3a0058', rim='#ffd04a', w=10, R=44, deep=0.6, tone=10)
    f.ink(T([(120, 352), (180, 346), (234, 328)]), T([(392, 352), (332, 346), (278, 328)]), T([(134, 402), (180, 420), (220, 442)]), T([(378, 402), (332, 420), (292, 442)]), w=5, inside=mask, colour='#6a0060')
    # a grin, sprayed on it in one go
    up = [(140, 362), (170, 374), (200, 384), (228, 390), (256, 392), (284, 390), (312, 384), (342, 374), (372, 362)]
    low = [(150, 394), (184, 414), (220, 428), (256, 432), (292, 428), (328, 414), (362, 394)]
    grin = poly(T(up + low[::-1]))
    f.put(both(mask, soft(grown(grin, 6), 5)), '#fff04a', 0.8)
    f.put(grown(grin, 3), '#6a0058')
    f.put(grin, '#2a0638')
    for i in range(8):
        (x0, y0), (x1, y1) = up[i], up[i + 1]
        f.put(poly(T([(x0 + 2, y0 + 1), (x1 - 2, y1 + 1), ((x0 + x1) / 2, (y0 + y1) / 2 + 27)])), ['#ffffff', '#fff27a'])
    for i in range(6):
        (x0, y0), (x1, y1) = low[i], low[i + 1]
        f.put(poly(T([(x0 + 3, y0 - 1), (x1 - 3, y1 - 1), ((x0 + x1) / 2, (y0 + y1) / 2 - 22)])), ['#ffffff', '#fff27a'])
    f.put(both(mask, wet(T, ((176, 404, 22), (238, 430, 24), (306, 422, 26)))), '#fff27a')
    # whiskers over the cloth, a piece out of one ear
    for s in (1, -1):
        for y0, y1 in ((330, 318), (346, 350)):
            f.ink(T([(X(112, s), y0), (X(44, s), y1)]), w=6, shape='out', smooth=False, colour='#e8f6ff')
    # the headphones
    arc = minus(blob(T(mir([(256, 50), (170, 62), (88, 130), (56, 232), (80, 240)]) )), blob(T(mir([(256, 84), (186, 92), (116, 148), (88, 232), (92, 262)]))))
    f.form(both(arc, 1 - box(-70, 262, 660, 330)), ['#fff27a', '#ffb01e', '#ff5a1e'], dark='#7a0a3a', rim='#ff6ad0', w=10, R=15, deep=0.6)
    for s in (1, -1):
        x, y = T([(X(70, s), 278)])[0]
        f.form(ell(x, y, 40, 62, -6), ['#fff27a', '#ffb01e', '#e0401e'], dark='#7a0a3a', rim='#ff6ad0', w=11, R=22, deep=0.6)
        f.form(ell(x, y, 27, 46, -6), ['#1a1446', '#0c0828'], w=5, streak=0)
        ring = minus(ell(x, y, 21, 38, -6), ell(x, y, 13, 28, -6))
        f.light(soft(ring, 8), '#2ae8ff', 0.9)
        f.put(ring, ['#c8ffff', '#2ae8ff'])
        f.gleam(x, y, 13)
    # sound flying off
    b = Art()
    for i, (r, c) in enumerate(((250, '#ff2f9a'), (218, '#7a2aff'), (186, '#2ac8ff'))):
        m = star(256, 262, r, r * 0.80, 18, rot=-90 + i * 7, jitter=0.16, seed=40 + i)
        b.form(m, [c, c], dark='#1a0050', w=9 if i == 0 else 5, R=14, streak=0, deep=0.35)
    b.put(both(ell(256, 262, 250), dotfade(256, 262, 150, 262, 15)), '#ffffff', 0.35)
    return wall(f, b, white='#ffffff', halo=('#fff04a', '#ff7a1a'), seed=103, drip=(120, 196, 318, 402), length=(8, 26), fog='#ff3aa8', w1=6, w2=7)


def spray_tntcube():
    """A crate of trouble: its fuse is almost gone and it knows it."""
    f = Art()
    red = ['#ff8a5a', '#f5302a', '#a80a2a']
    # three faces of a cube, a little bent as if something inside pushed
    front = poly(spline([(84, 190), (190, 206), (330, 222), (338, 330), (326, 452), (210, 446), (98, 414), (84, 300)], steps=12, closed=True))
    front = blob([(80, 186), (84, 184), (206, 200), (330, 218), (334, 222), (344, 336), (328, 456), (322, 458), (206, 448), (100, 418), (94, 414), (76, 300)])
    side = blob([(332, 220), (336, 218), (390, 186), (440, 156), (444, 158), (456, 262), (430, 384), (426, 388), (380, 426), (330, 458), (326, 454), (344, 336)])
    top = blob([(82, 184), (86, 180), (140, 146), (196, 118), (202, 116), (320, 132), (438, 152), (440, 156), (390, 190), (336, 220), (330, 220), (206, 202)])
    f.put(grown(union(front, side, top), 12), INK)
    f.form(side, ['#c81a2a', '#8a0a2c', '#5a0628'], dark='#2a0028', rim='#ffb04a', w=0, R=26, streak=0)
    f.form(top, ['#ffb07a', '#ff6a3a'], dark='#a01030', w=0, R=20, streak=0.7)
    f.form(front, red, dark='#4a0030', w=0, R=34, deep=0.6)
    f.ink([(334, 222), (344, 336), (326, 456)], [(82, 186), (206, 201), (334, 220)], [(334, 220), (390, 188), (440, 156)], w=10, shape=[1, 1, 1])
    # the sticks it is made of
    for u in (0.2, 0.4, 0.6, 0.8):
        x0, x1 = 82 + u * 250, 98 + u * 230
        f.ink([(x0, 186 + u * 36), (x0 - 6 + u * 14, 316), (x1, 414 + u * 44)], w=6, shape=[1, 1, 1], inside=front, colour='#6a0430')
        f.put(both(front, brush([(x0 + 8, 190 + u * 36), (x0 + 2 + u * 14, 316), (x1 + 8, 414 + u * 44)], 6, [1, 1, 1])), '#ffb08a', 0.55)
    for u in (0.25, 0.5, 0.75):
        f.ink([(334 + u * 106, 220 - u * 64), (344 + u * 112, 330 - u * 66), (326 + u * 102, 456 - u * 72)], w=6, shape=[1, 1, 1], inside=side, colour='#3a0024')
    for u in (0.25, 0.5, 0.75):
        f.ink([(84 + u * 118, 184 - u * 68), (334 + u * 106, 220 - u * 64)], w=5, shape=[1, 1], inside=top, colour='#a01a2a', smooth=False)
    # the band with the face
    band = both(grown(front, 5), poly([(60, 244), (206, 262), (345, 282), (345, 410), (210, 398), (60, 372)]))
    f.form(band, ['#fffdf0', '#ffeec0', '#f0b878'], dark='#7a2a4a', w=8, R=20, deep=0.5, tone=10)
    bs = both(grown(side, 4), poly([(338, 282), (460, 206), (460, 322), (338, 410)]))
    f.form(bs, ['#e8b070', '#b8703a'], dark='#4a0a3a', rim='#ffe08a', w=8, R=14, streak=0)
    # eyes: one far too big
    for x, y, r, p, d in ((152, 302, 40, 13, 4), (264, 318, 31, 8, -4)):
        f.form(ell(x, y, r, r * 1.06, 6), ['#ffffff', '#f6fbff', '#c8d4ff'], dark='#4a3a9a', w=8, R=r * 0.8, streak=0, deep=0.4)
        for a in range(5):
            q = math.radians(200 + a * 34)
            f.ink([(x + math.cos(q) * r * 0.95, y + math.sin(q) * r), (x + math.cos(q + 0.2) * r * 0.55, y + math.sin(q + 0.2) * r * 0.6)], w=4, shape='out', colour='#ff3a4a', smooth=False)
        f.put(ell(x + d, y - 4, p, p * 1.1), INK)
        f.put(ell(x + d - p * 0.3, y - 4 - p * 0.35, p * 0.34), '#ffffff')
    f.ink([(104, 262), (140, 244), (184, 254)], w=15, shape='out')
    f.ink([(300, 276), (268, 268), (236, 282)], w=14, shape='out')
    grit = blob([(118, 352), (160, 346), (220, 352), (290, 362), (314, 364), (308, 386), (282, 396), (210, 390), (146, 382), (122, 372)])
    f.put(grown(grit, 6), INK)
    f.put(grit, ['#ffffff', '#ffe8b8'])
    for i in range(1, 8):
        x = 118 + i * 25
        f.ink([(x - 2, 340), (x + 2, 400)], w=5, shape=[1, 1], inside=grit, smooth=False)
    f.ink([(116, 363), (166, 362), (228, 370), (314, 378)], w=5, shape=[1, 1], inside=grit)
    # sweat
    for x, y, r in ((106, 214, 11), (316, 254, 10), (72, 236, 7)):
        f.form(blob([(x, y - r * 1.8), (x + r * 0.9, y + r * 0.2), (x, y + r), (x - r * 0.9, y + r * 0.2)]), ['#ffffff', '#5ad8ff'], dark='#0a4ab0', w=5, R=r)
    # light breaks out of the cracks
    for pts in ([(208, 206), (196, 224), (214, 236), (202, 252)], [(108, 414), (118, 396), (104, 386)], [(300, 452), (290, 430), (306, 418), (296, 402)], [(392, 196), (384, 216), (400, 228), (392, 244)], [(430, 340), (410, 332), (408, 350), (392, 352)]):
        f.put(brush(pts, 15, 'leaf', smooth=False), INK)
        f.light(soft(brush(pts, 12, 'leaf', smooth=False), 8), '#ff9a1a', 0.9)
        f.put(brush(pts, 8, 'leaf', smooth=False), '#fff6a0')
    # the fuse and its spark
    f.form(ell(262, 166, 30, 13, 6), ['#5a1a30', '#2a0a20'], w=7, streak=0)
    fuse = brush([(262, 166), (252, 128), (276, 104), (316, 108), (330, 82)], 17, [1, 1, 1, 0.9])
    f.form(fuse, ['#ffffff', '#d8c0a0'], dark='#4a2040', w=8, R=8)
    for x, y, d in ((256, 146, 70), (256, 122, -10), (276, 104, 10), (300, 106, 50)):
        f.ink(at([(x - 8, y - 5), (x + 8, y + 5)], d, x, y), w=5, shape=[1, 1], inside=fuse, smooth=False)
    f.form(star(342, 60, 74, 27, 11, rot=-84, jitter=0.35, seed=5), ['#ffb01a', '#ff5a14'], dark='#c8141a', w=9, R=20, streak=0, deep=0.4)
    f.put(star(342, 60, 50, 20, 9, rot=-70, jitter=0.3, seed=6), '#fff06a')
    f.put(star(342, 60, 28, 13, 7, rot=-60), '#ffffff')
    for x, y, r in ((430, 40, 8), (404, 100, 6), (270, 34, 7), (292, 70, 5), (420, 76, 5)):
        f.form(ell(x, y, r), ['#ffffff', '#ffc21a'], w=4, R=r, streak=0)
    # what is about to happen
    b = Art()
    b.form(star(262, 268, 268, 188, 15, rot=-84, jitter=0.22, seed=9), ['#ffe04a', '#ff9a14', '#ff4a1a'], dark='#c0102a', w=10, R=16, streak=0, deep=0.4)
    m = star(262, 268, 220, 154, 15, rot=-84, jitter=0.22, seed=9)
    b.put(m, ['#fffbd0', '#ffe04a', '#ffb01a'])
    b.put(both(m, dotfade(262, 268, 120, 240, 15)), '#ff7a14', 0.75)
    return wall(f, b, white='#ffffff', halo=('#3af0ff', '#2a5aff'), seed=104, drip=(130, 214, 300, 380), length=(10, 28), fog='#ff8a1a', w1=6, w2=7)


def zap(f, pts, w, ink='#120a4a', cols=('#ffffff', '#8af4ff'), line=6, seed=0, rough=0.35):
    """A bolt with its outline."""
    m = bolt(pts, w, seed, rough)
    f.put(grown(m, line), ink)
    f.put(m, list(cols))


def spray_stormwolf():
    """A wolf made of a thunderstorm, its coat torn away by the wind."""
    f = Art()
    ink = '#0a0636'
    ice, blue, deep = ['#ffffff', '#d8faff', '#7ad4ff'], ['#9af6ff', '#2aa8ff', '#2a4af0'], ['#7a6aff', '#4a22e0', '#240a8a']
    kw = dict(dark='#12005a', rim='#ff5ae8', ink=ink, streak=0, deep=0.55)
    # the coat streams back in four rows, the darkest the furthest
    for x0, y0, x1, y1, w, k in ((300, 130, 420, 10, 92, -0.16), (330, 160, 506, 66, 96, -0.14), (340, 210, 540, 150, 96, -0.10), (340, 260, 546, 248, 96, 0.04), (330, 310, 530, 346, 96, 0.10), (310, 350, 486, 440, 96, 0.14), (280, 380, 404, 508, 92, 0.16), (244, 390, 306, 540, 84, 0.12)):
        f.form(lock(x0, y0, x1, y1, w, k), deep, w=10, R=22, angle=0, **kw)
    for x0, y0, x1, y1, w, k in ((300, 150, 446, 60, 80, -0.14), (316, 190, 492, 122, 84, -0.12), (320, 236, 500, 200, 84, -0.05), (316, 280, 494, 296, 84, 0.07), (300, 320, 462, 386, 84, 0.12), (270, 350, 392, 462, 80, 0.14), (236, 366, 304, 488, 70, 0.12)):
        f.form(lock(x0, y0, x1, y1, w, k), blue, w=9, R=20, angle=0, **kw)
    # the ears: the far one, the near one
    f.form(poly(spline([(206, 150), (214, 86), (248, 18), (268, 70), (282, 136)], steps=6)), blue, w=11, R=20, **kw)
    f.form(poly([(222, 134), (230, 86), (246, 52), (256, 92), (262, 134)]), ['#8a1ad0', '#3a0a90'], dark='#2a0060', w=0, R=12, streak=0)
    ear = poly(spline([(258, 160), (276, 84), (338, 4), (362, 74), (356, 150), (326, 206)], steps=6))
    f.form(ear, ['#ffffff', '#8adcff', '#2a7af0'], dark='#12005a', rim='#ff5ae8', ink=ink, w=11, R=24)
    f.form(poly([(280, 158), (294, 98), (332, 42), (344, 88), (334, 148), (312, 182)]), ['#ff9af4', '#d02ae0', '#5a0aa0'], dark='#2a0060', w=6, R=14, streak=0, ink=ink)
    for x0, y0, x1, y1, w, k in ((296, 196, 440, 150, 66, -0.10), (300, 236, 446, 232, 68, 0.02), (290, 276, 428, 314, 68, 0.10), (270, 310, 372, 396, 66, 0.14), (240, 334, 304, 436, 58, 0.14)):
        f.form(lock(x0, y0, x1, y1, w, k), ice, w=8, R=16, angle=0, **kw)
    # the open jaws
    jaw = poly(spline([(262, 316), (256, 356), (226, 398), (180, 422), (132, 434), (104, 426), (100, 408), (128, 396), (166, 376), (196, 340)], steps=6))
    f.form(jaw, blue, dark='#12005a', rim='#ff5ae8', ink=ink, w=11, R=22)
    f.put(both(poly([(94, 290), (190, 292), (262, 300), (250, 344), (220, 380), (174, 404), (126, 412), (104, 408)]), union(jaw, poly([(60, 280), (262, 290), (250, 350), (196, 350), (170, 380), (118, 402)]))), ['#3a0440', '#8a0a5a'])
    f.form(blob([(232, 318), (206, 346), (170, 366), (136, 380), (124, 394), (150, 400), (198, 388), (230, 364), (248, 334)]), ['#ff9af0', '#ff2ab0', '#8a0a8a'], dark='#4a0060', w=5, R=16, ink=ink)
    for x, y, h, d in ((116, 418, 44, 10), (142, 410, 24, 6), (164, 400, 22, 0), (186, 388, 20, -8), (206, 372, 18, -16)):
        f.form(poly(at([(x - 10, y + 5), (x + 10, y + 3), (x - 2, y - h)], d, x, y)), ['#ffffff', '#d8f0ff'], dark='#3a3ad0', w=5, R=8, ink=ink, streak=0.6)
    # the head: a straight muzzle, a clear step up to the brow, the cheek in tufts
    head = poly(spline([(58, 250), (66, 226), (98, 214), (146, 206), (176, 192), (196, 158), (232, 136), (280, 142)], closed=False, steps=6) + [(322, 176), (346, 214), (328, 220), (350, 258), (326, 258), (338, 304), (308, 292), (304, 338), (276, 312), (258, 330), (246, 304)]
                + spline([(246, 304), (200, 302), (150, 304), (104, 304), (70, 294), (56, 274), (58, 250)], closed=False, steps=6))
    f.form(head, ['#ffffff', '#c8f4ff', '#5ab4ff', '#3a5af0'], dark='#1a0a7a', rim='#ff5ae8', w=12, R=38, ink=ink, deep=0.6, tone=10)
    # the dark of the brow, down the bridge of the nose
    f.dark(both(shrunk(head, 3), soft(poly([(96, 214), (176, 192), (200, 156), (236, 134), (290, 142), (336, 196), (290, 190), (250, 176), (214, 194), (186, 214), (110, 226)]), 3)), '#5a5ae8', 0.75)
    for x, y, h, d in ((82, 292, 22, 8), (110, 298, 52, 6), (142, 303, 26, 2), (166, 303, 23, 0), (190, 302, 21, -4), (212, 301, 17, -6)):
        f.form(poly(at([(x - 11, y - 8), (x + 11, y - 6), (x - 1, y + h)], d, x, y)), ['#ffffff', '#d8f0ff'], dark='#3a3ad0', w=5, R=8, ink=ink, streak=0.6)
    f.ink([(64, 286), (110, 296), (170, 299), (222, 298), (256, 288)], w=9, shape=[0.4, 1, 1, 1, 0.4], colour=ink)
    f.ink([(108, 274), (130, 250), (166, 240)], [(136, 286), (160, 264), (194, 258)], [(170, 288), (194, 274), (220, 272)], w=8, colour='#1a1a9a', inside=head)
    f.form(blob([(52, 250), (58, 228), (86, 218), (102, 228), (96, 250), (72, 262), (56, 262)]), ['#6a5af0', '#180a4a'], dark='#0a0020', w=8, R=14, ink=ink)
    # the eye is only light, and it runs over
    eye = poly([(182, 222), (206, 200), (252, 196), (266, 206), (244, 224), (206, 232)])
    f.light(both(head, soft(grown(eye, 10), 14)), '#ffe04a', 0.7)
    f.put(grown(eye, 8), ink)
    f.put(eye, ['#ffffff', '#fff27a'])
    f.form(poly([(164, 210), (196, 176), (264, 174), (292, 192), (256, 194), (206, 200), (184, 220)]), ['#c8f8ff', '#3a8aff'], dark='#1a0a7a', w=6, R=9, ink=ink)
    for pts, w in (([(262, 246), (286, 238), (312, 244)], 9), ([(254, 272), (280, 264), (308, 274)], 8), ([(262, 150), (286, 162), (306, 184)], 7)):
        f.ink(pts, w=w, colour='#1a1a9a', inside=head)
    for pts, w, sd in (([(256, 214), (290, 222), (300, 256), (336, 270)], 13, 4), ([(372, 60), (420, 96), (404, 150), (470, 210)], 26, 1), ([(340, 336), (404, 356), (398, 420), (470, 486)], 28, 2), ([(196, 420), (222, 452), (204, 484), (240, 548)], 24, 3)):
        zap(f, pts, w, ink, ('#ffffff', '#fff6a0', '#ffd21a'), 7 if w > 15 else 5, seed=sd, rough=0.5)
    b = Art()
    storm = cloud([(110, 140, 84), (190, 76, 80), (300, 60, 80), (400, 110, 84), (450, 220, 84), (440, 340, 88), (350, 430, 88), (220, 440, 86), (110, 400, 84), (50, 300, 72), (56, 210, 66), (250, 260, 170)])
    b.form(storm, ['#5a3ac0', '#2c1a80', '#140a4a'], dark='#06021c', rim='#6a6aff', w=9, R=50, ink='#06021c', streak=0.5, tone=12)
    zap(b, [(96, 76), (70, 116), (104, 140), (66, 196)], 20, '#06021c', ('#ffffff', '#8af4ff'), 5, seed=7, rough=0.5)
    zap(b, [(44, 330), (70, 372), (40, 400), (70, 460)], 20, '#06021c', ('#ffffff', '#8af4ff'), 5, seed=8, rough=0.5)
    return wall(f, b, white='#eafcff', halo=('#2ae8ff', '#c82aff'), seed=105, drip=(110, 176, 320), length=(8, 26), fog='#4a6aff', w1=6, w2=7, haze=0.7)


def sweet(f, x, y, r, cols, deg=0, ink=INK):
    """A wrapped sweet with stripes."""
    for s in (-1, 1):
        f.form(poly(at([(x + s * r * 0.8, y), (x + s * r * 2.0, y - r * 0.85), (x + s * r * 1.75, y), (x + s * r * 2.0, y + r * 0.85)], deg, x, y)), [cols[0], cols[1]], dark='#4a0060', w=5, R=8, ink=ink)
    m = ell(x, y, r)
    f.form(m, [cols[0], cols[1]], dark='#4a0060', rim='#ffffff', w=6, R=r, ink=ink)
    for k in (-1, 0, 1):
        f.put(both(m, brush(at([(x + k * r * 0.75 - r * 0.4, y - r * 1.1), (x + k * r * 0.75 + r * 0.1, y), (x + k * r * 0.75 + r * 0.6, y + r * 1.1)], deg, x, y), r * 0.3, [1, 1, 1])), '#ffffff', 0.9)
    f.put(ell(x - r * 0.35, y - r * 0.4, r * 0.24, r * 0.15, -35), '#ffffff')


def spray_astronaut():
    """An astronaut adrift among the sweets of space, a planet of icing under him."""
    f = Art()
    suit, dk = ['#ffffff', '#f2f4ff', '#b8c4f4'], '#3a2a9a'
    R_ = lambda p: at(p, -14, 256, 256)  # noqa: E731
    # the planet: a doughnut with icing
    px, py = 268, 408
    dough = ell(px, py, 196, 92, -10)
    hole = ell(px + 4, py - 14, 62, 20, -10)
    f.form(minus(dough, hole), ['#ffd08a', '#e8904a', '#a84a2a'], dark='#5a1040', rim='#ffe08a', w=11, R=54, deep=0.6)
    icing = blob(at([(88, 392), (110, 346), (180, 318), (268, 310), (356, 320), (428, 348), (452, 392), (440, 428), (414, 416), (392, 446), (366, 432), (330, 462), (296, 440), (258, 468), (222, 442), (184, 456), (160, 428), (128, 436), (104, 416)], -10, px, py))
    icing = minus(both(icing, dough), hole)
    f.form(icing, ['#ffb0ec', '#ff5ac8', '#d01a9a'], dark='#5a0070', rim='#ffe0ff', w=6, R=26, deep=0.55)
    f.put(minus(grown(hole, 7), hole), INK)
    rnd = np.random.RandomState(4)
    for i in range(34):
        a, q = rnd.rand() * math.tau, 0.50 + rnd.rand() * 0.34
        x, y = at([(px + math.cos(a) * 190 * q, py - 6 + math.sin(a) * 78 * q)], -10, px, py)[0]
        if icing[int((y + OFF) * K), int((x + OFF) * K)] < 0.5:
            continue
        d = rnd.rand() * 180
        m = both(icing, brush(at([(x - 8, y), (x + 8, y)], d, x, y), 9, [1, 1], smooth=False))
        f.put(both(icing, grown(m, 2.6)), '#7a0a7a')
        f.put(m, ['#fff27a', '#5af0ff', '#7aff9a', '#ffffff', '#ff9a3a'][i % 5])
    # the pack on his back
    f.form(blob(R_([(184, 236), (160, 250), (156, 330), (176, 366), (330, 366), (352, 330), (350, 250), (326, 236)])), ['#c8d0f0', '#7a86c8', '#4a4a9a'], dark='#1a1060', rim='#ff7ae0', w=11, R=20)
    # far arm waves, legs float
    f.form(brush(R_([(196, 270), (140, 262), (100, 214), (84, 168)]), 54, [1, 0.96, 0.9, 0.8]), suit, dark=dk, rim='#5af0ff', w=11, R=24)
    f.form(brush(R_([(284, 340), (322, 384), (374, 392), (410, 372)]), 62, [1, 0.98, 0.9, 0.86]), suit, dark=dk, rim='#ff7ae0', w=11, R=28)
    f.form(blob(R_([(396, 336), (428, 332), (452, 352), (446, 398), (418, 412), (396, 396)])), ['#ffb04a', '#ff6a1a', '#c82a1a'], dark='#5a0a3a', w=10, R=18)
    f.form(brush(R_([(224, 344), (214, 398), (176, 436), (160, 464)]), 62, [1, 0.98, 0.9, 0.86]), suit, dark=dk, rim='#ff7ae0', w=11, R=28)
    f.form(blob(R_([(124, 448), (142, 430), (186, 446), (196, 470), (172, 494), (128, 484)])), ['#ffb04a', '#ff6a1a', '#c82a1a'], dark='#5a0a3a', w=10, R=18)
    # the body
    body = blob(R_([(188, 238), (254, 226), (320, 238), (336, 300), (322, 362), (256, 376), (190, 362), (174, 300)]))
    f.form(body, suit, dark=dk, rim='#ff7ae0', w=11, R=40, deep=0.6)
    f.form(blob(R_([(212, 292), (256, 286), (300, 292), (300, 338), (256, 344), (212, 338)])), ['#8a94d8', '#4a4aa8'], dark='#1a1060', w=6, R=10)
    for x, y, c, r in ((230, 306, '#ff3a6a', 9), (256, 304, '#ffe04a', 9), (282, 306, '#3af0a0', 9)):
        x, y = R_([(x, y)])[0]
        f.form(ell(x, y, r), ['#ffffff', c, c], dark='#2a0040', w=4, R=r, streak=0)
    f.put(brush(R_([(228, 328), (284, 328)]), 8, [1, 1], smooth=False), '#5af0ff')
    for x, y, d in ((92, 172, 0),):       # the glove, fingers spread
        x, y = R_([(x, y)])[0]
        for a in (-150, -118, -88, -56, -8):
            q = math.radians(a - 14)
            f.form(brush([(x, y), (x + math.cos(q) * 44, y + math.sin(q) * 44)], 24, [1, 0.94], smooth=False), ['#ffb04a', '#ff6a1a'], dark='#5a0a3a', w=9, R=11)
        f.form(ell(x, y, 28), ['#ffb04a', '#ff6a1a', '#c82a1a'], dark='#5a0a3a', w=0, R=20)
    # the lollipop in the other hand
    lx, ly = 414, 128
    f.form(brush([(368, 316), (414, 128)], 14, [1, 1], smooth=False), ['#ffffff', '#d8e0ff'], dark=dk, w=8, R=6)
    lolly = ell(lx, ly, 74)
    f.form(lolly, ['#ff9ae8', '#ff3aa0'], dark='#7a0070', rim='#ffe04a', w=11, R=40)
    for k in range(3):
        t = np.linspace(0, 1, 26)
        for c, o, w in (('#ffffff', 0, 17), ('#5af0ff', 0.55, 13)):
            pts = [(lx + math.cos(k * math.tau / 3 + o + u * 4.2) * 72 * u, ly + math.sin(k * math.tau / 3 + o + u * 4.2) * 72 * u) for u in t]
            f.put(both(shrunk(lolly, 1), brush(pts, w, [0.35, 1, 1.1], smooth=False)), c)
    d = np.hypot(XX - lx + 20, YY - ly + 22)
    f.dark(both(lolly, step(52, 96, d)), '#7a1a9a', 0.7)
    f.put(brush([(lx - 58, ly - 8), (lx - 46, ly - 40), (lx - 14, ly - 58)], 11), '#ffffff')
    f.form(brush(R_([(312, 268), (366, 292), (398, 278)]), 54, [1, 0.94, 0.86]), suit, dark=dk, rim='#ff7ae0', w=11, R=24)
    hx, hy = 382, 262
    f.form(blob([(hx - 30, hy - 14), (hx - 6, hy - 32), (hx + 26, hy - 24), (hx + 36, hy + 6), (hx + 18, hy + 30), (hx - 18, hy + 28)]), ['#ffb04a', '#ff6a1a', '#c82a1a'], dark='#5a0a3a', w=10, R=20)
    f.ink([(hx - 4, hy - 14), (hx + 24, hy - 12)], [(hx - 4, hy + 2), (hx + 28, hy + 4)], w=6)
    # the helmet
    cx, cy = R_([(256, 156)])[0]
    for s in (1, -1):
        x, y = at([(cx - s * 108, cy + 4)], -14, cx, cy)[0]
        f.form(ell(x, y, 22, 34, -14), ['#ffb04a', '#ff6a1a', '#c82a1a'], dark='#5a0a3a', w=10, R=14)
    helm = ell(cx, cy, 112, 106, -14)
    f.form(helm, suit, dark=dk, rim='#ff7ae0', w=12, R=60, deep=0.6, tone=10)
    glass = ell(cx + 2, cy + 8, 84, 70, -14)
    f.put(grown(glass, 13), INK)
    f.put(grown(glass, 7), ['#ffe27a', '#f08a1a'])
    f.put(glass, G.radial(cx - 10, cy + 60, 150, ['#ff7ad0', '#9a2ae0', '#3a1aa0', '#12083a']))
    f.put(both(glass, ell(cx + 40, cy + 34, 26)), ['#ffe07a', '#ff7a4a'])
    f.put(both(glass, minus(ell(cx + 40, cy + 34, 44, 10, -24), ell(cx + 40, cy + 34, 34, 5, -24))), '#ffffff', 0.9)
    for x, y, r in ((-46, 20, 9), (-20, 44, 5), (10, -6, 6), (-8, 18, 3), (30, -30, 4), (56, -8, 3)):
        f.put(both(glass, star(cx + x, cy + y, r, r * 0.3, 4)), '#ffffff')
    f.put(both(shrunk(glass, 8), minus(ell(cx - 6, cy + 2, 74, 60, -14), ell(cx + 6, cy + 16, 78, 64, -14))), '#ffffff', 0.92)
    f.put(both(glass, brush([(cx - 6, cy - 46), (cx + 20, cy - 48)], 9)), '#ffffff', 0.9)
    # sweets around
    sweet(f, 74, 356, 22, ('#8affd8', '#1ac89a'), -30)
    sweet(f, 464, 262, 19, ('#fff27a', '#ff9a1a'), 40)
    f.form(star(60, 90, 34, 17, 5, rot=-70), ['#fff6a0', '#ffc21a', '#ff8a14'], dark='#a02a00', w=8, R=12)
    b = Art()
    neb = cloud([(140, 140, 100), (260, 90, 96), (380, 120, 96), (440, 230, 92), (400, 350, 80), (90, 270, 90), (120, 380, 70), (256, 256, 160)])
    b.form(neb, ['#8a3aff', '#4a1ac0', '#1a0a6a'], dark='#0a0436', rim='#ff5ad0', w=9, R=46, ink='#0a0430', streak=0.4, tone=12)
    for i in range(26):
        r = np.random.RandomState(60 + i)
        b.put(both(neb, star(r.uniform(30, 480), r.uniform(20, 400), r.uniform(4, 11), 2, 4)), '#ffffff')
    return wall(f, b, white='#ffffff', halo=('#4af4ff', '#ff4ad0'), seed=106, drip=(150, 262, 372), length=(8, 26), fog='#8a4aff', w1=6, w2=7)


def spray_shark():
    """A shark straight through the wall."""
    f = Art()
    skin, dk = ['#9ae0ff', '#3a8ad8', '#1a3a98'], '#0a0a4a'
    belly = ['#ffffff', '#e6f4ff', '#a8c4ec']
    # fins push the bricks away
    for s in (1, -1):
        f.form(blob([(X(150, s), 330), (X(92, s), 340), (X(30, s), 384), (X(-6, s), 440), (X(60, s), 432), (X(130, s), 420), (X(176, s), 390)]), skin, dark=dk, rim='#ff6ab0', w=12, R=24, deep=0.6)
        for i in range(3):
            f.ink([(X(56 + i * 22, s), 424 - i * 2), (X(70 + i * 20, s), 392 - i * 10)], w=7, shape='out')
    f.form(blob([(238, 70), (250, 10), (276, -30), (300, -24), (292, 20), (300, 76)]), skin, dark=dk, rim='#ff6ab0', w=12, R=20)
    # the head, nose up at whoever stands there
    head = blob(mir([(256, 34), (206, 52), (156, 104), (116, 178), (92, 262), (96, 350), (126, 420), (176, 462), (256, 478)]))
    f.form(head, skin, dark=dk, rim='#ff6ab0', w=13, R=80, deep=0.62, tone=11, rimw=11)
    low = both(shrunk(head, 1), blob(mir([(256, 172), (200, 178), (140, 214), (104, 276), (92, 360), (120, 430), (180, 474), (256, 490)])))
    f.form(low, belly, dark='#3a3a9a', w=0, R=60, deep=0.5, streak=0)
    f.ink(mir([(256, 172), (200, 178), (140, 214), (104, 276), (94, 340)])[:5], mir([(256, 172), (200, 178), (140, 214), (104, 276), (94, 340)])[5:], w=6, shape=[1, 1, 1], inside=head, colour='#1a2a7a')
    # the mouth
    gap = blob(mir([(256, 214), (206, 222), (152, 262), (124, 324), (136, 388), (180, 432), (256, 446)]))
    f.form(gap, ['#ff8ab0', '#f02a6a', '#a00a4a'], dark='#4a0040', w=11, R=22, deep=0.55, streak=0)
    throat = blob(mir([(256, 250), (212, 260), (172, 298), (160, 340), (180, 386), (216, 408), (256, 412)]))
    f.put(grown(throat, 4), '#4a0030')
    f.put(throat, G.radial(256, 330, 110, ['#0a0010', '#240420', '#6a0a3a']))
    f.form(blob(mir([(256, 352), (216, 360), (190, 388), (214, 410), (256, 416)])), ['#ff9ac0', '#f03a7a'], dark='#6a0040', w=5, R=18)
    f.ink([(256, 362), (256, 408)], w=6, colour='#8a0a4a')
    # teeth in two rows, all round
    def teeth(ring, n, size, cols, a0, a1, seed, w):
        rnd = np.random.RandomState(seed)
        for i in range(n):
            a = math.radians(a0 + (a1 - a0) * (i + 0.5) / n)
            x, y = 256 + math.cos(a) * ring[0], ring[2] + math.sin(a) * ring[1]
            ln = size * (0.85 + rnd.rand() * 0.35) * (1.15 if abs(math.sin(a)) > 0.8 else 0.92)
            nx, ny = -math.cos(a), -math.sin(a)
            tx, ty = -ny, nx
            wd = size * 0.40
            f.form(poly([(x + tx * wd, y + ty * wd), (x - tx * wd, y - ty * wd), (x + nx * ln + tx * 2, y + ny * ln + ty * 2)]), cols, dark='#4a4ab0', w=w, R=9, streak=0.7)
    teeth((104, 86, 330), 26, 30, ['#c8d4f0', '#8a94c8'], 0, 360, 1, 3)
    teeth((122, 108, 330), 13, 50, ['#ffffff', '#f4faff', '#c8dcf8'], 180, 360, 2, 5)
    teeth((122, 104, 330), 11, 42, ['#ffffff', '#f4faff', '#c8dcf8'], 8, 172, 3, 5)
    # nostrils, eyes, scars, gills
    for s in (1, -1):
        f.put(blob([(X(222, s), 148), (X(208, s), 140), (X(200, s), 150), (X(212, s), 160)]), INK)
        eye = blob([(X(128, s), 186), (X(144, s), 160), (X(176, s), 158), (X(190, s), 182), (X(170, s), 200), (X(140, s), 206)])
        f.put(grown(eye, 7), INK)
        f.form(eye, ['#fff27a', '#ffb01a', '#ff5a14'], dark='#8a0a1a', w=0, R=14, streak=0)
        f.put(both(eye, ell(X(162, s), 180, 7, 15, 10 * s)), INK)
        f.put(ell(X(162, s) - 8, 172, 5, 5), '#ffffff')
        f.form(poly([(X(112, s), 178), (X(140, s), 142), (X(206, s), 166), (X(202, s), 182), (X(148, s), 166)]), ['#5ab0f0', '#1a4ab0'], dark=dk, w=7, R=9)
        for i in range(3):
            f.ink([(X(104 - i * 3, s), 286 + i * 22), (X(118 - i * 2, s), 300 + i * 22), (X(112, s), 318 + i * 20)], w=7, inside=head)
    for x, y in ((236, 84), (276, 84), (256, 104), (228, 112), (284, 112)):
        f.put(ell(x, y, 4), '#1a3a98')
    f.ink([(300, 60), (322, 92), (330, 120)], w=8, colour='#d8f4ff')
    f.ink([(302, 88), (326, 80)], [(310, 108), (336, 98)], w=5, colour='#d8f4ff', smooth=False)
    # the hole, and the bricks that were there
    b = Art()
    brick = [['#ffa07a', '#e0523a', '#9a2430'], ['#ffb88a', '#e86a3a', '#a83a2a'], ['#e8806a', '#c03a3a', '#7a1a34']]
    hole = star(256, 262, 262, 216, 13, rot=-80, jitter=0.18, seed=3)
    b.form(hole, ['#3a1a5a', '#1a0a34', '#0c0418'], dark='#060210', w=11, R=22, streak=0, ink='#0c0418')
    b.put(both(hole, dotfade(256, 262, 190, 268, 14)), '#5a2a8a', 0.8)
    rnd = np.random.RandomState(12)
    for i in range(19):
        a = i * math.tau / 19 + rnd.rand() * 0.16
        r = 216 + rnd.rand() * 62
        x, y = 256 + math.cos(a) * r, 262 + math.sin(a) * r * 0.98
        w_, h_ = 26 + rnd.rand() * 12, 15 + rnd.rand() * 5
        d = math.degrees(a) + 90 + (rnd.rand() - 0.5) * 60
        q = poly(at([(x - w_, y - h_), (x + w_ * (0.6 + rnd.rand() * 0.4), y - h_), (x + w_, y + h_ * 0.4), (x + w_ * 0.7, y + h_), (x - w_, y + h_)], d, x, y))
        q2 = shift(q, 7, 8)
        b.put(grown(union(q, q2), 7), INK)
        b.put(q2, '#5a1430')
        b.form(q, brick[i % 3], dark='#4a0a30', rim='#ffd08a', w=0, R=9)
    for i in range(26):
        a, r = rnd.rand() * math.tau, 250 + rnd.rand() * 50
        q = 4 + rnd.rand() * 6
        x, y = 256 + math.cos(a) * r, 262 + math.sin(a) * r
        b.form(poly(at([(x - q, y - q), (x + q, y - q * 0.7), (x + q * 0.4, y + q)], rnd.rand() * 360, x, y)), ['#ffb88a', '#d8483a'], dark='#4a0a30', w=4, R=5, streak=0)
    return wall(f, b, white='#ffffff', halo=('#ffe04a', '#ff7a1a'), seed=107, drip=(170, 256, 340), length=(8, 22), fog='#ff9a4a', w1=6, w2=7)


def bloom(f, cx, cy, r, cols, lip='#ffb0c8', dark='#3a0040', rim='#ffb04a', rings=((1.0, 5, 40, -90), (0.80, 5, 40, -54), (0.60, 4, 48, -84), (0.42, 3, 62, -40)), w=9):
    """A rose from above: rings of petals with rolled edges, the inner ones over the outer ones, a bud in the middle."""
    P = lambda a, q: (cx + math.cos(math.radians(a)) * q, cy + math.sin(math.radians(a)) * q)  # noqa: E731
    for j, (k, n, wide, a0) in enumerate(rings):
        for i in sorted(range(n), key=lambda q: -math.sin(math.radians(a0 + q * 360 / n)) * (1 if j % 2 else -1)):
            a = a0 + i * 360 / n
            q = r * k
            m = blob([P(a - wide * 0.3, q * 0.25), P(a - wide * 1.02, q * 0.66), P(a - wide * 0.86, q * 0.93), P(a - wide * 0.36, q * 1.02), P(a + wide * 0.04, q * 0.97), P(a + wide * 0.46, q * 1.03), P(a + wide * 0.90, q * 0.90), P(a + wide * 1.02, q * 0.62), P(a + wide * 0.3, q * 0.25)])
            f.form(m, cols, dark=dark, rim=rim, w=w - j * 0.9, R=r * 0.24, angle=a, deep=0.6, streak=0, rimw=6)
            c, s_ = math.cos(math.radians(a)), math.sin(math.radians(a))
            roll = both(m, minus(m, shift(m, -c * r * 0.075, -s_ * r * 0.075)))
            f.put(roll, lip, 0.7)
            f.put(both(roll, minus(m, shift(m, -c * r * 0.026, -s_ * r * 0.026))), '#ffffff', 0.4)
    # the bud
    m = ell(cx, cy, r * 0.27, r * 0.25)
    f.form(m, [cols[-1], cols[1], cols[0]], dark=dark, w=w * 0.7, R=r * 0.2, streak=0.6)
    turn = [(cx + math.cos(t) * r * (0.22 - t * 0.016), cy + math.sin(t) * r * (0.20 - t * 0.0145)) for t in np.linspace(-0.6, 11.5, 40)]
    f.put(both(m, brush(turn, w * 0.8, [0.4, 1, 1, 0.8, 0.5], smooth=False)), INK)


def leaf(f, x0, y0, x1, y1, w, bend=0.12, cols=('#c8ff6a', '#2fc84a', '#0a6a4a')):
    m = blob_leaf(x0, y0, x1, y1, w, bend)
    ang = math.degrees(math.atan2(y1 - y0, x1 - x0))
    f.form(m, list(cols), dark='#063a4a', rim='#7af4ff', w=9, R=w * 0.34, angle=ang + 180)
    ln = math.hypot(x1 - x0, y1 - y0)
    nx, ny = -(y1 - y0) / ln, (x1 - x0) / ln
    mid = lambda t: ((x0 + (x1 - x0) * t) + nx * bend * ln * 4 * t * (1 - t) * 0.5, (y0 + (y1 - y0) * t) + ny * bend * ln * 4 * t * (1 - t) * 0.5)  # noqa: E731
    f.ink([mid(0), mid(0.5), mid(0.94)], w=7, shape='out', inside=m, colour='#064a3a')
    for t in (0.25, 0.45, 0.65):
        x, y = mid(t)
        ux, uy = (x1 - x0) / ln, (y1 - y0) / ln
        for q in (1, -1):
            f.ink([(x, y), (x + ux * w * 0.34 + nx * q * w * 0.36, y + uy * w * 0.34 + ny * q * w * 0.36)], w=4.5, shape='out', inside=m, colour='#064a3a', smooth=False)
    return m


def blob_leaf(x0, y0, x1, y1, w, bend):
    ln = math.hypot(x1 - x0, y1 - y0)
    ux, uy, nx, ny = (x1 - x0) / ln, (y1 - y0) / ln, -(y1 - y0) / ln, (x1 - x0) / ln
    p = lambda t, o: (x0 + ux * ln * t + nx * (o * w + bend * ln * 2 * t * (1 - t)), y0 + uy * ln * t + ny * (o * w + bend * ln * 2 * t * (1 - t)))  # noqa: E731
    one = [p(t, o) for t, o in ((0, 0), (0.12, 0.30), (0.34, 0.50), (0.58, 0.42), (0.80, 0.20), (1.0, 0))]
    two = [p(t, -o) for t, o in ((0, 0), (0.12, 0.30), (0.34, 0.50), (0.58, 0.42), (0.80, 0.20), (1.0, 0))]
    return poly(spline(one, closed=False, steps=8) + spline(two, closed=False, steps=8)[::-1])


def spray_dagger():
    """A rose and the dagger that went through it."""
    f = Art()
    D = lambda p: at(p, 14, 256, 256)  # noqa: E731
    steel, dk = ['#ffffff', '#b8f0ff', '#5a9af0'], '#1a1a7a'
    # stem and leaves
    f.form(brush([(250, 300), (214, 372), (196, 430), (150, 486)], 26, [1, 0.9, 0.8, 0.7]), ['#8af06a', '#1a9a4a'], dark='#063a4a', rim='#7af4ff', w=9, R=10)
    for x, y, d in ((222, 372, 200), (194, 408, 20), (184, 452, 210)):
        f.form(poly(at([(x - 9, y + 8), (x + 26, y), (x - 9, y - 9)], d, x, y)), ['#c8ff6a', '#1a9a4a'], dark='#063a4a', w=6, R=6)
    leaf(f, 210, 300, 24, 352, 92, 0.14)
    leaf(f, 232, 340, 66, 470, 82, -0.12)
    leaf(f, 320, 300, 486, 330, 92, -0.16)
    leaf(f, 316, 200, 470, 96, 78, 0.12)
    leaf(f, 190, 190, 52, 118, 78, -0.12)
    # the blade: two bevels and a groove
    blade = poly(D([(218, 100), (212, 190), (216, 380), (232, 470), (256, 540), (280, 470), (296, 380), (300, 190), (294, 100)]))
    f.form(blade, steel, dark=dk, rim='#ff7ad8', w=12, R=16, deep=0.5, angle=20)
    f.put(both(blade, poly(D([(256, 90), (256, 540), (320, 470), (320, 90)]))), '#3a4ac8', 0.55)
    f.ink(D([(256, 100), (256, 536)]), w=7, shape=[1, 1, 0.8, 0.3], inside=blade, colour='#1a1a7a', smooth=False)
    f.put(both(blade, brush(D([(236, 390), (238, 440), (252, 500)]), 7)), '#ffffff')
    for y, a in ((430, 26), (452, 20)):
        f.put(both(blade, poly(D([(200, y), (320, y - 40), (320, y - 40 + a * 0.5), (200, y + a * 0.5)]))), '#ffffff', 0.75)
    # the hilt
    grip = poly(D([(238, -2), (234, 40), (238, 84), (274, 84), (278, 40), (274, -2)]))
    f.form(grip, ['#8a4af0', '#4a1ab0'], dark='#1a0050', rim='#ff7ad8', w=11, R=16)
    for y in (6, 24, 42, 60, 78):
        f.put(both(grip, brush(D([(228, y + 7), (284, y - 7)]), 8, [1, 1], smooth=False)), INK)
        f.put(both(grip, brush(D([(228, y + 5), (284, y - 9)]), 4, [1, 1], smooth=False)), '#ffd84a')
    f.form(blob(D([(230, -8), (232, -34), (256, -48), (280, -34), (282, -8), (256, 2)])), GOLD, dark='#7a1a14', rim='#ff9ad8', w=10, R=18)
    x, y = D([(256, -24)])[0]
    f.form(ell(x, y, 11), ['#c8ffff', '#1ac8f0', '#0a5ad0'], dark='#0a0a5a', w=5, R=9)
    guard = blob(D([(256, 74), (296, 82), (336, 72), (366, 44), (386, 54), (380, 86), (344, 112), (296, 118), (256, 128), (216, 118), (168, 112), (132, 86), (126, 54), (146, 44), (176, 72), (216, 82)]))
    f.form(guard, GOLD, dark='#7a1a14', rim='#ff9ad8', w=11, R=18, deep=0.65)
    x, y = D([(256, 100)])[0]
    f.form(poly(at([(x, y - 19), (x + 17, y), (x, y + 19), (x - 17, y)], 14, x, y)), ['#ffd0e8', '#ff2a7a', '#a00050'], dark='#4a0030', w=6, R=12)
    # the rose
    bloom(f, 254, 250, 142, ['#3a0024', '#a80038', '#e8103e', '#ff4a5e'], lip='#ff7a86')
    for x, y, r in ((166, 208, 9), (330, 318, 10), (344, 206, 7), (190, 330, 7)):
        f.form(ell(x, y, r, r * 1.2), ['#ffffff', '#9af0ff'], dark='#0a4ab0', w=3.5, R=r, ink='#5a0040')
    # loose petals
    for x, y, r, d in ((420, 420, 22, 40), (464, 226, 15, -30), (90, 236, 14, 110), (356, 478, 14, 160)):
        petal(f, x, y, r, d, ('#ff7a9a', '#e0144a'), ink=INK, w=7)
    b = Art()
    b.form(splash(148, 256, 262, 196, 19, 1.42), ['#5affea', '#12b8d8', '#1a5ad8'], dark='#0a1a7a', rim='#c8ffff', w=9, R=24, ink='#0a1a5a', streak=0.7, tone=12)
    b.put(both(shrunk(splash(148, 256, 262, 196, 19, 1.42), 8), dotfade(256, 262, 130, 226, 15)), '#c8fff6', 0.6)
    return wall(f, b, white='#ffffff', halo=('#ffe04a', '#ff5a8a'), seed=108, drip=(150, 236, 330, 390), length=(8, 26), fog='#2ae0e0', w1=6, w2=7)


def prism(f, x0, y0, x1, y1, w0, w1, cols=('#ffffff', '#8aeaff', '#2a8af0'), ink=INK, line=9, cap=True):
    """A bar of cut crystal: a bright side, a clear face, a dark side, a slanted end."""
    ln = math.hypot(x1 - x0, y1 - y0)
    ux, uy = (x1 - x0) / ln, (y1 - y0) / ln
    nx, ny = -uy, ux
    if nx * 0.54 + ny * 0.66 > 0:     # the first side is the one toward the light
        nx, ny = -nx, -ny
    p = lambda t, o: (x0 + ux * ln * t + nx * o * (w0 + (w1 - w0) * t) / 2, y0 + uy * ln * t + ny * o * (w0 + (w1 - w0) * t) / 2)  # noqa: E731
    c = 0.16 * (w0 / ln) if cap else 0
    m = poly([p(-0.02, 0.86), p(c, 1), p(1 - c, 1), p(1, 0.6), p(1, -0.6), p(1 - c, -1), p(c, -1), p(-0.02, -0.86)])
    f.put(grown(m, line), ink)
    f.put(m, cols[1])
    f.put(both(m, poly([p(-0.1, 1.2), p(1.1, 1.2), p(1.1, 0.36), p(-0.1, 0.44)])), cols[0])
    f.put(both(m, poly([p(-0.1, -1.2), p(1.1, -1.2), p(1.1, -0.30), p(-0.1, -0.22)])), cols[2])
    f.put(both(m, poly([p(1 - c * 1.4, -1.2), p(1 - c * 1.4, 1.2), p(1.1, 1.2), p(1.1, -1.2)])), '#ffffff', 0.45)
    f.put(both(m, poly([p(0.24, 0.4), p(0.40, 0.4), p(0.58, -0.28), p(0.42, -0.28)])), '#ffffff', 0.7)
    f.ink([p(0, 0.40), p(1, 0.36)], [p(0, -0.24), p(1, -0.30)], w=3.5, shape=[1, 1], inside=m, colour='#0a3a9a', smooth=False, alpha=0.7)
    return m


def brilliant(f, cx, cy, w, cols=('#ffffff', '#ffc8f0', '#ff6ad0', '#e01aa0', '#8a0a7a'), ink=INK, deg=0.0, line=11):
    """A cut stone from the side."""
    h = w * 0.80
    P = lambda x, y: at([(cx + x * w / 2, cy + y * h)], deg, cx, cy)[0]  # noqa: E731
    a, b, c, d = P(-0.62, -0.46), P(0.62, -0.46), P(1, -0.14), P(-1, -0.14)
    tip = P(0, 0.56)
    m = poly([a, b, c, tip, d])
    f.put(grown(m, line), ink)
    f.put(m, cols[2])
    q = [P(-1, -0.14), P(-0.40, -0.12), P(0.40, -0.12), P(1, -0.14)]
    t = [P(-0.62, -0.46), P(-0.02, -0.46), P(0.62, -0.46)]
    for tri, col in (([t[0], q[0], q[1]], cols[1]), ([t[0], t[1], q[1]], cols[0]), ([t[1], q[1], q[2]], cols[1]), ([t[1], t[2], q[2]], cols[2]), ([t[2], q[2], q[3]], cols[3]),
                     ([q[0], q[1], tip], cols[1]), ([q[1], q[2], tip], cols[2]), ([q[2], q[3], tip], cols[4]), ([q[0], P(-0.7, -0.13), tip], cols[0]), ([q[2], P(0.7, -0.13), tip], cols[3])):
        f.put(both(m, poly(tri)), col)
    for ln in ([q[0], q[1], q[2], q[3]], [t[0], q[1], tip], [t[2], q[2], tip], [q[1], t[1], q[2]], [P(-0.7, -0.13), tip], [P(0.7, -0.13), tip]):
        f.ink(ln, w=4.5, shape=[1, 1, 1], inside=m, colour='#ffffff', smooth=False, alpha=0.9)
    f.put(both(m, poly([P(-0.74, -0.06), P(-0.58, -0.06), P(-0.16, 0.30), P(-0.20, 0.36)])), '#ffffff', 0.9)
    return m


def spray_diamondhand():
    """A hand of cut crystal holding up its stone with the tips of the fingers."""
    f = Art()
    ice, ice2 = ('#ffffff', '#8af0ff', '#2a8af0'), ('#e8fcff', '#5ad0ff', '#1a5ad8')
    # the stone on top
    brilliant(f, 256, 122, 268, line=13)
    # the wrist and a golden band
    prism(f, 257, 410, 257, 536, 128, 142, ice)
    palm = poly([(150, 356), (176, 316), (222, 298), (292, 298), (342, 320), (368, 362), (346, 424), (318, 452), (198, 452), (168, 420)])
    f.put(grown(palm, 12), INK)
    f.put(palm, '#4ac0f8')
    for face, c in (([(150, 356), (176, 316), (222, 298), (228, 354)], '#ffffff'), ([(222, 298), (292, 298), (288, 354), (228, 354)], '#c8f8ff'), ([(292, 298), (342, 320), (368, 362), (288, 354)], '#5ab8f4'), ([(150, 356), (228, 354), (212, 404), (168, 420)], '#a8f0ff'),
                    ([(228, 354), (288, 354), (302, 404), (212, 404)], '#6ad8ff'), ([(288, 354), (368, 362), (346, 424), (302, 404)], '#1a5ad8'), ([(168, 420), (212, 404), (198, 452)], '#5ac8ff'), ([(212, 404), (302, 404), (318, 452), (198, 452)], '#2a8af0'), ([(302, 404), (346, 424), (318, 452)], '#1a3ab0')):
        f.put(both(palm, poly(face)), c)
        f.ink(face + [face[0]], w=4, shape=[1, 1], inside=palm, colour='#ffffff', smooth=False, alpha=0.75)
    cuff = poly([(172, 446), (342, 446), (350, 486), (164, 486)])
    f.form(cuff, GOLD, dark='#7a1a14', rim='#ff9ad8', w=10, R=14, deep=0.6)
    for x in (204, 257, 310):
        f.form(poly([(x, 452), (x + 13, 466), (x, 480), (x - 13, 466)]), ['#ffffff', '#ff5ac8', '#c80a8a'], dark='#5a0050', w=4, R=8, streak=0)
    # the fingers: out from the palm, over a knuckle, the tips on the stone
    for pts, w, c in (([(166, 350), (92, 288), (76, 206), (128, 148)], (62, 60, 54, 44), ice), ([(352, 366), (426, 306), (440, 222), (386, 158)], (68, 66, 60, 48), ice2),
                      ([(194, 322), (160, 244), (186, 170)], (60, 58, 46), ice), ([(320, 326), (352, 248), (328, 174)], (60, 58, 46), ice2), ([(257, 316), (257, 242), (257, 186)], (60, 58, 46), ice)):
        n = len(pts) - 1
        for i in range(n):
            prism(f, *pts[i], *pts[i + 1], w[i], w[i + 1], c, line=10)
        x, y = pts[-1]
        f.light(soft(ell(x, y, 16), 7), '#ff7ae0', 0.7)
    f.gleam(176, 74, 46, ink=INK)
    f.gleam(370, 60, 26)
    f.gleam(96, 250, 26)
    f.gleam(330, 392, 26)
    f.gleam(212, 326, 20)
    for x, y, r, d in ((40, 120, 20, 20), (476, 120, 22, -20), (72, 416, 20, 40), (446, 420, 24, 10), (30, 330, 13, 0), (488, 316, 13, 30)):     # splinters
        q = poly(at([(x, y - r * 1.5), (x + r * 0.7, y), (x, y + r * 1.5), (x - r * 0.7, y)], d, x, y))
        f.put(grown(q, 7), INK)
        f.put(q, '#8af0ff')
        f.put(both(q, poly(at([(x, y - r * 1.5), (x, y + r * 1.5), (x - r * 0.7, y)], d, x, y))), '#ffffff')
    b = Art()
    rays = union(*[poly([(256, 210), (256 + math.cos(math.radians(a - 6)) * r, 210 + math.sin(math.radians(a - 6)) * r), (256 + math.cos(math.radians(a + 6)) * r, 210 + math.sin(math.radians(a + 6)) * r)]) for a, r in [(i * 20 - 80, 262 if i % 2 else 232) for i in range(18)]], ell(256, 210, 190))
    b.form(rays, ['#ffb04a', '#ff3a7a', '#8a1ad0'], dark='#3a0070', rim='#ffe04a', w=10, R=16, streak=0, ink='#2a0050')
    b.put(both(rays, ell(256, 210, 172)), G.radial(256, 200, 172, ['#ffffff', '#fff6a0', '#ffb04a', '#ff4a7a']))
    b.put(both(rays, minus(dotfade(256, 210, 140, 250, 15), ell(256, 210, 166))), '#ffe04a', 0.8)
    return wall(f, b, white='#ffffff', halo=('#ffe04a', '#ff8a1a'), seed=109, drip=(200, 256, 312), length=(8, 22), fog='#ff4aa0', w1=6, w2=7)


def spray_robot():
    """A robot that has had enough: one lens, one cracked screen, sparks where the ear was."""
    f = Art()
    paint, dk = ['#ffe88a', '#ffb81e', '#f07a0a'], '#6a1a2a'
    iron, dk2 = ['#e0e8ff', '#8a94c8', '#4a4a90'], '#14104a'
    T = lambda p: at(p, 7, 256, 260)  # noqa: E731
    # cables and the neck
    f.form(poly(T([(200, 420), (312, 420), (330, 520), (182, 520)])), iron, dark=dk2, rim='#ff7ad8', w=11, R=22)
    for y in (446, 470, 494):
        f.ink(T([(170, y), (256, y + 12), (342, y)]), w=9, shape=[1, 1, 1], colour='#1a1450')
    for pts, c in (([(150, 396), (120, 450), (150, 500), (196, 512)], ['#ff6a8a', '#d01a4a']), ([(362, 396), (398, 446), (372, 500), (320, 514)], ['#5af0ff', '#1a8ad8'])):
        f.form(brush(T(pts), 20, [1, 1, 1, 1]), c, dark='#2a0050', w=9, R=9)
    # antennas
    f.form(brush(T([(170, 92), (150, 40), (166, -10)]), 13, [1, 0.9, 0.8]), iron, dark=dk2, w=8, R=6)
    x, y = T([(168, -18)])[0]
    f.form(ell(x, y, 21), ['#ff9ab0', '#ff2a4a', '#a00a3a'], dark='#4a0030', rim='#ffe04a', w=9, R=20)
    f.form(brush(T([(336, 92), (352, 62), (330, 34)]), 13, [1, 0.9, 0.8]), iron, dark=dk2, w=8, R=6)
    # ears
    for s in (1, -1):
        x, y = T([(X(84, s), 236)])[0]
        f.form(poly(T([(X(112, s), 170), (X(62, s), 186), (X(46, s), 236), (X(62, s), 288), (X(112, s), 304)])), iron, dark=dk2, rim='#ff7ad8', w=11, R=18)
        f.form(ell(x, y, 25, 34, 7), ['#5af0ff', '#1a9ae0', '#1a3ab0'], dark='#0a0a5a', w=8, R=16)
        f.put(both(ell(x, y, 25, 34, 7), brush([(x - 14, y + 24), (x + 14, y - 24)], 8, [1, 1], smooth=False)), INK)
    # the jaw on its pistons
    for s in (1, -1):
        f.form(poly(T([(X(128, s), 316), (X(152, s), 316), (X(156, s), 380), (X(132, s), 380)])), iron, dark=dk2, w=9, R=10)
    jaw = poly(T(mir([(256, 360), (146, 352), (118, 372), (128, 424), (170, 452), (256, 458)])))
    jaw = (grown(shrunk(jaw, 8), 8) > 0.5).astype(np.float32)
    f.form(jaw, paint, dark=dk, rim='#ff7ad8', w=12, R=26, deep=0.62)
    # the head
    head = poly(T(mir([(256, 78), (166, 82), (118, 112), (104, 200), (112, 320), (150, 350), (256, 356)])))
    head = (grown(shrunk(head, 14), 14) > 0.5).astype(np.float32)
    f.form(head, paint, dark=dk, rim='#ff7ad8', w=13, R=40, deep=0.62, tone=10, rimw=10)
    # plates, rivets, a stripe of warning
    for ln in ([(108, 168), (180, 160), (256, 164), (332, 160), (404, 168)], [(256, 84), (256, 160)]):
        f.ink(T(ln), w=6, shape=[1, 1, 1, 1], inside=head, colour='#7a2a14')
        f.put(both(head, brush(T([(x + 2, y + 5) for x, y in ln]), 3.5, [1, 1, 1])), '#fff6c0', 0.9)
    strip = both(shrunk(head, 9), poly(T([(268, 90), (400, 90), (410, 154), (268, 152)])))
    f.put(strip, '#2a1a3a')
    for i in range(6):
        x = 262 + i * 32
        f.put(both(strip, poly(T([(x, 156), (x + 16, 156), (x + 44, 84), (x + 28, 84)]))), '#ffe04a')
    for x, y in ((138, 128), (138, 186), (374, 186), (138, 328), (374, 328), (236, 110), (236, 142)):
        x, y = T([(x, y)])[0]
        f.form(ell(x, y, 7), ['#ffffff', '#a8783a'], dark=dk, w=3.5, R=6, streak=0)
    # rust and scratches
    f.ink(T([(150, 104), (176, 132), (168, 150)]), T([(182, 98), (196, 124)]), w=6, shape='out', colour='#8a3a14', smooth=False)
    f.dark(both(head, soft(blob(T([(112, 296), (140, 286), (160, 320), (150, 350), (116, 344)])), 6)), '#c04a1a', 0.7)
    # the lens
    x, y = T([(186, 240)])[0]
    f.form(ell(x, y, 66), iron, dark=dk2, rim='#7af4ff', w=10, R=16)
    for k in range(8):
        a = k * math.tau / 8 + 0.2
        f.put(ell(x + math.cos(a) * 57, y + math.sin(a) * 57, 4.4), '#1a1450')
    f.put(ell(x, y, 50), INK)
    f.put(ell(x, y, 45), G.radial(x, y, 45, ['#ffffff', '#ffd04a', '#ff3a2a', '#a00a2a', '#3a0420']))
    for q, al in ((36, 0.5), (24, 0.5)):
        f.put(minus(ell(x, y, q), ell(x, y, q - 3)), '#5a0a1a', al)
    f.light(soft(ell(x, y, 58), 14), '#ff4a2a', 0.45)
    f.put(ell(x - 18, y - 20, 13, 9, -40), '#ffffff')
    f.put(ell(x + 18, y + 20, 5, 4, -40), '#ffffff', 0.9)
    lid = poly(T([(112, 196), (142, 164), (232, 176), (258, 214), (232, 212), (190, 196), (142, 200)]))
    f.form(lid, paint, dark=dk, rim='#ff7ad8', w=9, R=12)
    # the screen
    scr = poly(T([(276, 206), (376, 198), (384, 276), (282, 284)]))
    scr = (grown(shrunk(scr, 8), 8) > 0.5).astype(np.float32)
    f.form(grown(scr, 9), iron, dark=dk2, w=8, R=10, streak=0)
    f.put(grown(scr, 2), INK)
    f.put(scr, ['#0a4a6a', '#062a4a'])
    cross = union(brush(T([(306, 222), (352, 262)]), 15, [1, 1], smooth=False), brush(T([(352, 220), (308, 264)]), 15, [1, 1], smooth=False))
    f.light(both(scr, soft(grown(cross, 4), 8)), '#1affd0', 1.0)
    f.put(both(scr, cross), ['#ffffff', '#7affe0'])
    f.dark(both(scr, (np.floor(YY / 4) % 2).astype(np.float32)), '#3a8a9a', 0.5)
    f.ink(T([(376, 204), (352, 226), (362, 240), (338, 258), (346, 282)]), w=6, shape=[1, 0.8, 0.8, 0.6, 0.4], inside=scr, colour='#ffffff', smooth=False)
    f.form(poly(T([(270, 196), (296, 168), (392, 178), (398, 194), (330, 190)])), paint, dark=dk, rim='#ff7ad8', w=9, R=10)
    # the grille of the mouth
    gr = poly(T([(166, 312), (346, 312), (356, 346), (338, 414), (174, 414), (156, 346)]))
    gr = (grown(shrunk(gr, 9), 9) > 0.5).astype(np.float32)
    f.form(gr, iron, dark=dk2, rim='#7af4ff', w=10, R=11, streak=0)
    f.put(shrunk(gr, 10), INK)
    for x in (174, 198, 222, 246, 270, 294, 318):
        for y, h, c in ((323, 36, ['#ffffff', '#c8d4ff']), (364, 38, ['#e0e8ff', '#8a94d0'])):
            f.form(both(shrunk(gr, 12), poly(T([(x, y), (x + 20, y), (x + 20, y + h), (x, y + h)]))), c, dark=dk2, w=0, R=6, streak=0.5)
    # sparks from the torn wire
    x, y = T([(330, 30)])[0]
    zap(f, [(x, y), (x + 40, y - 30), (x + 60, y + 6), (x + 118, y - 14)], 17, INK, ('#ffffff', '#8af4ff'), 6, seed=5)
    f.form(star(x, y, 40, 15, 9, jitter=0.3, seed=2), ['#ffffff', '#8af4ff', '#2ab0ff'], w=7, R=12, streak=0, deep=0.3)
    f.put(star(x, y, 22, 9, 7), '#ffffff')
    # a wheel of the machine behind
    b = Art()
    n = 12
    cog = union(ell(256, 256, 206), *[poly(at([(256 - 34, 256 - 190), (256 - 24, 256 - 252), (256 + 24, 256 - 252), (256 + 34, 256 - 190)], i * 360 / n)) for i in range(n)])
    b.form(cog, ['#5affd8', '#12a8b0', '#1a4aa0'], dark='#0a0a5a', rim='#ff7ad8', w=11, R=20, ink='#0a1040', tone=12)
    b.put(minus(ell(256, 256, 180), ell(256, 256, 170)), '#0a3a7a', 0.8)
    b.put(both(cog, dotfade(256, 256, 170, 252, 15)), '#c8fff0', 0.4)
    return wall(f, b, white='#ffffff', halo=('#ff5ad0', '#7a2aff'), seed=110, drip=(150, 256, 372), length=(8, 24), fog='#2ad8d8', w1=6, w2=7)


def fin(f, x, y, deg, wide, ln, cols, dark='#7a1030', rim='#ffe04a', rays=7, w=9, wave=0.09, seed=0, curl=0.0):
    """A fin like a veil: rays from one point, swept round by `curl` degrees, a wavy hem."""
    rnd = np.random.RandomState(seed)

    def P(a, r):
        a = math.radians(a + curl * r * r)
        return x + math.cos(a) * ln * r, y + math.sin(a) * ln * r
    one, two = deg - wide / 2, deg + wide / 2
    pts = [P(one - 40, 0.05), P(one - 8, 0.35), P(one - 2, 0.7)]
    n = rays * 2
    for i in range(n + 1):
        pts.append(P(one + wide * i / n, (1 if i % 2 else 1 - wave) * (0.92 + rnd.rand() * 0.10) * (0.78 + 0.22 * math.sin(math.pi * (0.15 + 0.7 * i / n)))))
    pts += [P(two + 2, 0.7), P(two + 8, 0.35), P(two + 40, 0.05)]
    m = blob(pts)
    f.form(m, cols, dark=dark, rim=rim, w=w, R=ln * 0.12, angle=deg + curl * 0.5, streak=0, deep=0.5)
    for i in range(rays):
        a = one + wide * (i + 0.5) / rays
        f.ink([P(a, r) for r in (0.16, 0.4, 0.65, 0.9)], w=5, shape=[0.5, 1, 0.8, 0.3], inside=m, colour='#8a0a2a', alpha=0.7)
        f.ink([P(a + wide / rays * 0.36, r) for r in (0.28, 0.5, 0.8)], w=5, shape=[0.4, 1, 0.3], inside=m, colour='#fff0b0', alpha=0.8)
    return m


def along(path, t):
    """The place and the direction at the share t of a line."""
    seg = np.cumsum([0] + [math.hypot(b[0] - a[0], b[1] - a[1]) for a, b in zip(path, path[1:])])
    d = t * seg[-1]
    i = int(np.clip(np.searchsorted(seg, d), 1, len(path) - 1))
    (x0, y0), (x1, y1) = path[i - 1], path[i]
    ln = seg[i] - seg[i - 1] or 1
    k = (d - seg[i - 1]) / ln
    return x0 + (x1 - x0) * k, y0 + (y1 - y0) * k, (x1 - x0) / ln, (y1 - y0) / ln


def scales(f, m, path, wide, rows, across_, colour, t0=0.1, t1=0.95, w=5, alpha=0.7, light=None, size=1.0):
    """Scales along a body: `wide(t)` its half width, every other row set off by half a scale."""
    for i in range(rows):
        t = t0 + (t1 - t0) * i / rows
        x, y, ux, uy = along(path, t)
        q = wide(t)
        n = across_ + (i % 2)
        for j in range(n):
            o = (j - (n - 1) / 2) / (across_ / 2) * q * 0.92
            if abs(o) > q * 1.05:
                continue
            r = q / across_ * 1.08 * size
            k = math.sqrt(max(0.05, 1 - (o / (q * 1.08)) ** 2))     # they get narrow toward the edge of the body
            cx, cy = x - uy * o, y + ux * o
            pts = [(cx - uy * r * k * math.cos(a) + ux * r * 0.95 * math.sin(a), cy + ux * r * k * math.cos(a) + uy * r * 0.95 * math.sin(a)) for a in np.linspace(0, math.pi, 7)]
            f.ink(pts, w=w, shape=[0.4, 1, 0.4], inside=m, colour=colour, alpha=alpha)
            if light:
                f.ink([(px - ux * w * 0.9, py - uy * w * 0.9) for px, py in pts[1:4]], w=w * 0.6, inside=m, colour=light, alpha=0.8)


def seigaiha(m, r, y0, cols):
    """Waves like scales, rings in rings: a picture of colours for the mask, the lower rows over the upper ones."""
    c = np.zeros((N, N, 3), dtype=np.float32)
    todo = m > 0.5
    ys = np.arange(y0, 600, r * 0.52)
    for i in range(len(ys) - 1, -1, -1):
        dx = XX - (i % 2) * r - np.round((XX - (i % 2) * r) / (2 * r)) * 2 * r
        d = np.hypot(dx, YY - ys[i] - r) / r
        on = todo & (d <= 1)
        c[on] = np.stack([rgb(q) for q in cols])[np.minimum((d[on] * len(cols)).astype(int), len(cols) - 1)]
        todo &= ~on
    c[todo] = rgb(cols[-1])
    return c


def spray_koi():
    """A koi leaping round in its own splash."""
    f = Art()
    path = spline([(170, 58), (134, 130), (140, 214), (196, 286), (276, 326), (338, 372), (366, 436)], closed=False, steps=16)
    prof = [0.40, 0.72, 0.92, 1.0, 1.0, 0.92, 0.80, 0.64, 0.46, 0.28, 0.22]
    W = 144
    veil = ['#d81a2a', '#ff3a1a', '#ff6a1e', '#ffa03a', '#ffe08a']
    # the tail: long veils, then the fins at the sides
    fin(f, 362, 420, 70, 40, 128, veil, seed=4, rays=4, curl=-30)
    fin(f, 362, 418, 18, 54, 176, veil, seed=2, rays=6, curl=-62)
    fin(f, 360, 420, 118, 54, 176, veil, seed=3, rays=6, curl=58)
    fin(f, 196, 160, -4, 62, 196, veil, seed=5, rays=7, curl=46)
    fin(f, 92, 186, 164, 58, 130, veil, seed=6, rays=6, curl=-50)
    fin(f, 292, 286, -26, 44, 116, veil, seed=7, rays=5, curl=40)
    fin(f, 188, 326, 112, 46, 116, veil, seed=8, rays=5, curl=40)
    body = brush(path, W, prof, smooth=False)
    f.form(body, ['#ffffff', '#ffffff', '#ffeede'], dark='#7a3a9a', rim='#7af4ff', w=13, R=60, deep=0.6)
    wide = lambda t: W / 2 * np.interp(t, np.linspace(0, 1, len(prof)), prof)  # noqa: E731

    def patches(spots, wild):
        m = np.zeros_like(body)
        for t, o, rx, ry in spots:
            x, y, ux, uy = along(path, t)
            n = np.random.RandomState(int(t * 1000))
            m = np.maximum(m, blob([(x - uy * (o + ry * math.sin(a) * q) + ux * rx * math.cos(a) * q, y + ux * (o + ry * math.sin(a) * q) + uy * rx * math.cos(a) * q) for a, q in [(a, 1 + (n.rand() - 0.5) * wild) for a in np.linspace(0, math.tau, 10)[:-1]]]))
        return both(m, body)
    lay = Art()
    lay.form(body, ['#ff9a2a', '#ff5a14', '#f03a14'], dark='#7a0a3a', rim='#ffe04a', w=0, R=60, deep=0.6)
    f.put(patches(((0.10, 0, 34, 40), (0.36, -8, 56, 62), (0.62, 10, 40, 40), (0.86, 0, 26, 22)), 0.45), lay.c)
    lay.form(body, ['#5a4aa8', '#1c1248'], dark='#0a0420', rim='#7af4ff', w=0, R=60)
    f.put(patches(((0.235, 40, 18, 22), (0.46, 44, 26, 18), (0.53, -40, 18, 16), (0.74, -20, 16, 14), (0.72, 24, 14, 12)), 0.7), lay.c)
    scales(f, shrunk(body, 3), path, wide, 15, 5, '#6a1a5a', 0.27, 0.97, 5, 0.7, light='#ffffff')
    # the fin on its back, folded flat
    top = [along(path, t) for t in np.linspace(0.36, 0.66, 9)]
    for h, w_, c in ((8, 17, '#6a1030'), (8, 10, '#ff6a1e'), (10, 4, '#ffe0b0')):
        f.put(both(brush([(x + uy * h, y - ux * h) for x, y, ux, uy in top], w_), body), c)
    # the head
    x, y, ux, uy = along(path, 0.0)
    H = lambda a, o: (x + ux * a - uy * o, y + uy * a + ux * o)  # noqa: E731
    f.ink([H(112, -64), H(92, -34), H(86, 0), H(92, 34), H(112, 64)], w=10, inside=body, colour='#6a1a5a')
    f.put(both(body, brush([H(118, -58), H(99, -30), H(94, 0), H(99, 30), H(118, 58)], 6)), '#ffffff', 0.9)
    for s in (1, -1):
        e = H(46, s * 47)
        f.form(ell(e[0], e[1], 13, 15, 20), ['#fff27a', '#ff9a1a'], dark='#8a3a00', w=7, R=9, streak=0)
        f.put(ell(e[0], e[1], 7.5, 9), INK)
        f.put(ell(e[0] - 3, e[1] - 4, 3.4), '#ffffff')
        f.put(ell(*H(14, s * 11), 4, 3), INK)
        for a, o, l, w_ in ((0, 24, 40, 12), (14, 34, 28, 10)):       # barbels
            f.form(brush([H(a, s * o), H(a - 20, s * (o + l * 0.45)), H(a - 14, s * (o + l * 0.9)), H(a + 8, s * (o + l * 1.15))], w_, 'out'), ['#ffb04a', '#ff6a1e'], dark='#7a1030', w=6, R=5, streak=0)
    f.ink([H(-18, -17), H(-6, 0), H(-18, 17)], w=8)
    # drops in front
    for px, py, r in ((262, 40, 13), (298, 76, 8), (44, 92, 11), (466, 330, 13), (440, 366, 8), (96, 404, 13), (62, 372, 8), (240, 452, 10)):
        f.form(blob([(px, py - r * 1.7), (px + r, py + r * 0.1), (px, py + r), (px - r, py + r * 0.1)]), ['#ffffff', '#6ae4ff'], dark='#0a4ab0', w=6, R=r, streak=0)
    # the pond: a red sun going down behind the waves
    b = Art()
    pond = ell(262, 262, 236)
    b.form(pond, ['#1a2a9a', '#3a5ae0', '#ff8ac0', '#ffd08a'], dark='#0a0a5a', rim='#7affe0', w=11, R=30, ink='#0a0a40', streak=0.7)
    b.put(both(pond, ell(330, 176, 92)), ['#ffe04a', '#ff5a2a', '#e01a4a'])
    b.put(both(both(pond, ell(330, 176, 92)), dotfade(330, 260, 20, 130, 13)), '#ffe88a', 0.6)
    water = both(shrunk(pond, 4), 1 - box(-70, -70, 700, 306 + 0))
    b.put(water, seigaiha(water, 46, 236, ['#1a3ab0', '#c8ffff', '#1a4ac0', '#8af0ff', '#1a5ad0', '#4ad0ff', '#0a1a7a']))
    b.dark(both(water, ell(262, 262, 236) * step(330, 520, YY)), '#2a2ab0', 0.6)
    foam = cloud([(22, 262, 24), (56, 240, 28), (98, 246, 24), (134, 240, 20), (300, 250, 22), (340, 238, 24), (384, 246, 26), (428, 232, 28), (470, 244, 28), (500, 268, 22), (26, 296, 18), (496, 300, 20)])
    b.form(foam, ['#ffffff', '#e0faff', '#8ad8f8'], dark='#1a3aa0', w=8, R=22, ink='#0a0a40')
    for pts, w_ in (([(470, 236), (500, 190), (488, 140), (452, 132)], 34), ([(436, 226), (452, 186), (436, 158)], 24), ([(40, 236), (6, 200), (10, 150), (44, 138)], 34), ([(84, 236), (62, 206), (72, 176)], 22)):
        b.form(brush(pts, w_, [1, 0.9, 0.7, 0.45, 0.1]), ['#ffffff', '#5ad8ff'], dark='#1a3aa0', w=8, R=12, ink='#0a0a40')
    return wall(f, b, white='#ffffff', halo=('#ffe04a', '#ff5a3a'), seed=111, drip=(200, 300, 420), length=(8, 24), fog='#2ac0ff', w1=6, w2=7)


def toadstool(f, x, y, k, cap, deg=0):
    """A small mushroom standing at (x, y)."""
    T = lambda p: at([(x + px * k, y + py * k) for px, py in p], deg, x, y)  # noqa: E731
    f.form(blob(T([(-13, 0), (-10, -30), (10, -30), (14, 0), (0, 5)])), ['#fff6e0', '#e8c8a0'], dark='#7a3a6a', w=8, R=12 * k)
    m = blob(T([(-40, -28), (-34, -56), (0, -74), (34, -56), (40, -28), (0, -20)]))
    f.form(m, cap, dark='#4a0050', rim='#ffe04a', w=8, R=22 * k)
    for px, py, r in ((-16, -50, 7), (10, -58, 5.5), (18, -38, 6.5), (-6, -32, 4)):
        a, b = T([(px, py)])[0]
        f.put(both(m, ell(a, b, r * k, r * k * 0.86)), '#fff6e0')


def spray_mushking():
    """The king of the mushrooms, and he is not amused."""
    f = Art()
    cap, flesh = ['#ff8a6a', '#f0283a', '#a8083a'], ['#fffaf0', '#ffe6c4', '#e8b088']
    # the cloak, lined with white
    cloak = blob([(150, 296), (108, 372), (70, 452), (52, 502), (150, 512), (256, 498), (362, 512), (462, 502), (440, 452), (404, 372), (362, 296)])
    f.form(cloak, ['#a06aff', '#5a22d8', '#2a0a90'], dark='#12004a', rim='#ff7ad8', w=12, R=30, deep=0.6)
    for x0, x1 in ((120, 92), (146, 132), (396, 424), (370, 384)):
        f.ink([(x0, 392), (x1, 496)], w=9, shape='in', inside=cloak, colour='#1a0060')
    hem = both(grown(cloak, 2), minus(cloak, shift(cloak, 0, -30)))
    hem = both(hem, box(-60, 440, 640, 100))
    f.form(hem, ['#ffffff', '#e8ecff'], dark='#6a5ab0', w=7, R=12, streak=0)
    for x, y in ((74, 494), (112, 500), (152, 502), (360, 502), (400, 500), (438, 494)):
        f.put(ell(x, y - 2, 4, 7), INK)
    # the body
    stem = blob([(176, 292), (160, 372), (150, 440), (170, 494), (256, 508), (342, 494), (362, 440), (352, 372), (336, 292)])
    f.form(stem, flesh, dark='#7a2a6a', rim='#ff9ad8', w=12, R=54, deep=0.58, tone=10)
    # the gills under the hat
    gill = blob([(74, 282), (150, 254), (256, 246), (362, 254), (438, 282), (384, 316), (256, 332), (128, 316)])
    f.form(gill, ['#8a2a5a', '#f0b0a0'], dark='#4a0a3a', w=11, R=20, streak=0)
    for i in range(17):
        x = 86 + i * 21.3
        f.ink([(256 + (x - 256) * 0.62, 258), (x, 326)], w=5, shape=[1, 1], inside=gill, colour='#6a1a4a', smooth=False)
    hat = blob([(28, 262), (40, 176), (104, 96), (196, 56), (316, 56), (408, 96), (472, 176), (484, 262), (440, 290), (356, 276), (256, 268), (156, 276), (72, 290)])
    f.form(hat, cap, dark='#4a0040', rim='#ffc24a', w=13, R=78, deep=0.62, tone=11, rimw=11)
    for x, y, rx, ry, d in ((118, 178, 36, 32, -30), (400, 190, 32, 36, 24), (196, 226, 26, 18, -6), (322, 222, 30, 20, 8), (72, 246, 18, 16, -30), (446, 250, 16, 18, 20), (178, 112, 24, 17, -26), (346, 116, 22, 16, 26), (256, 172, 34, 26, 0)):
        m = both(shrunk(hat, 2), ell(x, y, rx, ry, d))
        f.form(m, ['#ffffff', '#fff2d8', '#ffd0a8'], dark='#8a1a5a', w=4, R=11, streak=0.8, ink='#6a0438')
    # the face
    for s in (1, -1):
        f.form(blob([(X(178, s), 366), (X(196, s), 348), (X(232, s), 356), (X(236, s), 382), (X(210, s), 398), (X(184, s), 388)]), ['#ffffff', '#e8f0ff'], dark='#5a3a9a', w=7, R=16, streak=0)
        f.put(ell(X(216, s), 376, 11, 14), '#2a7a3a')
        f.put(ell(X(217, s), 376, 6.5, 10), INK)
        f.put(ell(X(216, s) - 4, 370, 4), '#ffffff')
        f.form(blob([(X(158, s), 346), (X(184, s), 322), (X(226, s), 336), (X(250, s), 362), (X(236, s), 368), (X(202, s), 354), (X(172, s), 360)]), ['#ffffff', '#d8d0f0'], dark='#4a3a8a', w=7, R=11)
        f.put(both(stem, soft(ell(X(178, s), 412, 18, 10), 4)), '#ff7a7a', 0.7)
    f.form(blob([(238, 376), (256, 366), (274, 376), (284, 404), (256, 416), (228, 404)]), ['#ffd0a8', '#ff9a7a'], dark='#8a2a4a', w=7, R=15)
    f.ink([(224, 456), (256, 446), (288, 456)], w=11)
    for s in (1, -1):       # the moustache
        f.form(blob([(X(258, s), 418), (X(228, s), 412), (X(188, s), 424), (X(150, s), 414), (X(128, s), 388), (X(130, s), 426), (X(160, s), 450), (X(212, s), 450), (X(256, s), 436)]), ['#ffffff', '#d8d0f0'], dark='#4a3a8a', rim='#ff9ad8', w=9, R=14)
        f.ink([(X(236, s), 428), (X(190, s), 438), (X(154, s), 428)], w=5, colour='#8a7ac0')
    crown_on(f, 262, 66, 156, 84, 6, gems=('#2af0ff', '#4aff9a', '#ff4ab0'), rim='#ff9ad8')
    # the sceptre in a small fist
    f.form(brush([(446, 516), (424, 330)], 17, [1, 1], smooth=False), GOLD, dark='#7a1a14', w=9, R=8, angle=0)
    f.form(blob([(378, 412), (396, 388), (438, 384), (462, 404), (458, 434), (424, 446), (388, 440)]), flesh, dark='#7a2a6a', rim='#ff9ad8', w=10, R=18)
    f.ink([(414, 402), (446, 400)], [(412, 418), (448, 418)], w=6)
    f.form(ell(422, 318, 27, 12, -6), GOLD, dark='#7a1a14', w=8, R=9)
    brilliant(f, 420, 286, 62, ('#ffffff', '#c8ffe0', '#4affa0', '#0ac870', '#0a7a5a'), line=8, deg=-6)
    # his people
    toadstool(f, 58, 500, 1.15, ['#7af0ff', '#1a9ae0', '#1a3ab0'], -8)
    toadstool(f, 116, 510, 0.8, ['#ffe07a', '#ff9a1e', '#d84a14'], 8)
    toadstool(f, 372, 512, 0.85, ['#7af0ff', '#1a9ae0', '#1a3ab0'], -6)
    b = Art()
    n = cloud([(110, 150, 104), (200, 80, 90), (312, 76, 92), (412, 146, 104), (462, 280, 84), (440, 410, 84), (70, 400, 84), (48, 280, 84), (256, 280, 190), (256, 440, 110)])
    b.form(n, ['#c8ff5a', '#2ac85a', '#0a7a6a'], dark='#04304a', rim='#fff27a', w=10, R=44, ink='#04203a', streak=0.7, tone=12)
    b.put(both(shrunk(n, 6), dotfade(256, 256, 190, 300, 15)), '#f0ffa0', 0.5)
    return wall(f, b, white='#ffffff', halo=('#ffe04a', '#ff7a2a'), seed=112, drip=(150, 256, 350), length=(8, 20), fog='#4ae07a', w1=6, w2=7)


def deep_letters(f, polys, cols, side, vp=(256, 640), depth=0.16, steps=22, w=11, dark='#8a0a6a', rim='#ffffff', line=INK, **kw):
    """Letters with a thick side that runs toward one point, drawn from the back to the front."""
    masks = []
    for pts, holes in polys:
        def put(k, pts=pts, holes=holes):
            z = lambda ps: [(x + (vp[0] - x) * k, y + (vp[1] - y) * k) for x, y in ps]  # noqa: E731
            m = poly(z(pts))
            m = (grown(shrunk(m, 3), 3) > 0.5).astype(np.float32)
            return minus(m, *[poly(z(h)) for h in holes])
        body = np.zeros((N, N), dtype=np.float32)
        layers = []
        for i in range(steps, -1, -1):
            m = put(depth * i / steps)
            body = np.maximum(body, m)
            layers.append(m)
        masks.append((put(0), body, layers))
    for (m, body, layers), c in zip(masks, cols):
        f.put(grown(body, w), line)
        for i, q in enumerate(layers):
            t = i / max(1, steps)
            f.put(q, tuple(rgb(side[1]) * (1 - t) + rgb(side[0]) * t))
        # planks of light along the side
        f.dark(both(minus(body, m), (np.sin(np.arctan2(YY - vp[1], XX - vp[0]) * 90) > 0.35).astype(np.float32)), '#8a6ae0', 0.45)
        f.form(m, c, dark=dark, rim=rim, w=w * 0.62, ink=line, **kw)
    return [m for m, _, _ in masks]


def spray_wow():
    """WOW in letters that jump off the wall."""
    f = Art()

    def W(x, y, w, h, a, b, deg):
        """A wide W; `a` and `b` are the arrows its two ends run out into."""
        P = lambda u, v: (x + u * w, y + v * h)  # noqa: E731
        pts = [P(0.0, 0.05), *[P(*q) for q in a], P(0.27, -0.03), P(0.345, 0.50), P(0.415, 0.10), P(0.60, 0.08), P(0.68, 0.50), P(0.73, -0.05), *[P(*q) for q in b], P(1.02, 0.02), P(0.90, 1.0), P(0.63, 1.03), P(0.51, 0.62), P(0.41, 1.04), P(0.15, 1.0)]
        return at(pts, deg, x + w / 2, y + h / 2)
    one = W(22, 150, 196, 262, [(-0.06, 0.02), (-0.12, 0.12), (-0.30, -0.10), (0.02, -0.24), (0.0, -0.13), (0.12, -0.08)], [], -8)
    two = W(294, 150, 196, 262, [], [(0.86, -0.10), (0.94, -0.17), (0.88, -0.25), (1.20, -0.32), (1.22, -0.02), (1.12, -0.09), (1.06, -0.02)], 8)
    r = [(256 + math.copysign(abs(math.cos(t)) ** 0.72, math.cos(t)) * 98, 252 + math.copysign(abs(math.sin(t)) ** 0.72, math.sin(t)) * 150) for t in np.linspace(0, math.tau, 49)[:-1]]
    hole = [(256 + math.cos(math.radians(-90 + i * 45)) * (56 if i % 2 == 0 else 26), 252 + math.sin(math.radians(-90 + i * 45)) * (94 if i % 2 == 0 else 34)) for i in range(8)]
    hot = ['#fffbc0', '#ffe03a', '#ff8a1a', '#ff2a6a', '#c81aa0']
    kw = dict(R=18, deep=0.5, tone=10)
    ms = deep_letters(f, [(one, []), (two, []), (r, [hole])], [hot, hot, ['#ffffff', '#8affff', '#1ac8ff', '#1a6aff', '#5a2aff']], ('#7a1ad8', '#1a0560'), vp=(256, 600), depth=0.20, dark='#7a0a5a', rim='#fff6a0', **kw)
    # the horizon in the paint: a dark skyline and light over it, as in chrome
    for i, m in enumerate(ms):
        inner = shrunk(m, 9)
        y0 = 296 if i < 2 else 262
        ridge = poly([(0, y0 + 90)] + [(x, y0 + 13 * math.sin(x / 13.0) + 9 * math.sin(x / 5.3 + 1)) for x in range(-20, 540, 4)] + [(540, y0 + 90)])
        f.put(both(inner, minus(ridge, shift(ridge, 0, 7))), '#ffffff', 0.9)
        for x, y, q in ((66, 214, 10), (86, 246, 6), (424, 214, 9), (446, 244, 6), (106, 368, 8), (398, 372, 8), (204, 178, 11), (220, 212, 6), (304, 336, 8)):
            f.put(both(inner, ell(x, y, q, q * 1.2)), '#ffffff', 0.85)
        for pts in ([(160, 176), (150, 208), (164, 222), (152, 256)], [(354, 176), (364, 208), (350, 222), (362, 256)], [(322, 190), (304, 210), (316, 226), (298, 250)]):
            f.ink(pts, w=7, shape='out', inside=inner, smooth=False)
    f.gleam(52, 160, 44, ink=INK)
    f.gleam(306, 118, 34, ink=INK)
    f.gleam(440, 392, 32, ink=INK)
    # stars and a crown of strokes over it
    for x, y, r_, d in ((160, 84, 28, 10), (356, 72, 24, -14), (92, 470, 24, 20), (430, 466, 26, -10)):
        f.form(star(x, y, r_, r_ * 0.48, 5, rot=-90 + d), ['#fffbc0', '#ffd02a', '#ff8a14'], dark='#a02a00', w=8, R=10)
    for x, y, x1, y1 in ((232, 66, 220, 14), (257, 60, 258, -2), (282, 66, 296, 14)):
        f.form(brush([(x, y), (x1, y1)], 17, [0.4, 1], smooth=False), ['#8affff', '#1ab0ff'], dark='#1a1a8a', w=8, R=8, streak=0)
    b = Art()
    s_ = splash(152, 256, 270, 200, 19, 1.36)
    b.form(s_, ['#8aff7a', '#1ad86a', '#0a8a6a'], dark='#04404a', rim='#f0ff7a', w=7, R=16, ink='#04303a', streak=0.8, tone=12)
    b.put(both(shrunk(s_, 8), dotfade(256, 270, 150, 250, 15)), '#d8ff8a', 0.7)
    return wall(f, b, white='#ffffff', halo=('#ff5ad0', '#8a2aff'), seed=113, drip=(70, 150, 262, 356, 430), length=(12, 40), fog='#3af08a', w1=6, w2=7)


def spray_can():
    """A can of paint with a mind of its own, spraying."""
    f = Art()
    metal, dk = ['#ffffff', '#c8d4f8', '#7a84c8'], '#1a144a'
    T = lambda p: at(p, 15, 256, 300, 0, -38)  # noqa: E731
    # the arm on the far side, a glove that waves
    f.form(brush(T([(338, 288), (400, 268), (426, 212)]), 32, [1, 0.94, 0.9]), ['#4a3a9a', '#1a1050'], dark='#0a0428', rim='#ff7ad8', w=10, R=14)
    gx, gy = T([(430, 186)])[0]
    for a, l in ((-118, 52), (-92, 58), (-20, 34)):
        q = math.radians(a + 6)
        f.form(brush([(gx, gy), (gx + math.cos(q) * l, gy + math.sin(q) * l)], 28, [1, 0.95], smooth=False), ['#ffffff', '#d8e0ff'], dark='#4a3a9a', rim='#ff7ad8', w=9, R=13)
    f.form(blob([(gx - 32, gy - 8), (gx - 8, gy - 26), (gx + 24, gy - 18), (gx + 34, gy + 12), (gx + 12, gy + 34), (gx - 22, gy + 28)]), ['#ffffff', '#d8e0ff'], dark='#4a3a9a', rim='#ff7ad8', w=9, R=18)
    f.ink([(gx + 2, gy - 10), (gx + 6, gy + 8)], [(gx + 16, gy - 8), (gx + 20, gy + 8)], w=6)
    # legs in big shoes
    for x0, x1 in ((206, 180), (300, 318)):
        f.form(brush(T([(x0, 470), (x1, 520)]), 26, [1, 1], smooth=False), ['#4a3a9a', '#1a1050'], dark='#0a0428', w=9, R=11)
    for pts in ([(196, 492), (232, 512), (236, 540), (190, 552), (122, 548), (100, 530), (118, 506), (156, 498)], [(292, 500), (330, 498), (380, 512), (408, 536), (392, 556), (320, 556), (282, 540)]):
        f.form(blob(T(pts)), ['#ff8a5a', '#ff2a4a', '#a80a4a'], dark='#4a0040', rim='#ffe04a', w=10, R=16)
        sole = both(blob(T(pts)), minus(blob(T(pts)), shift(blob(T(pts)), 0, -11)))
        f.put(sole, '#ffffff')
    # the can
    can = blob(T([(166, 176), (164, 330), (168, 470), (180, 488), (254, 498), (330, 488), (342, 470), (346, 330), (344, 176), (256, 164)]))
    f.form(can, metal, dark=dk, rim='#ff7ad8', w=13, R=56, deep=0.6, angle=10)
    label = both(shrunk(can, 0.5), poly(T([(150, 206), (256, 218), (360, 206), (360, 452), (256, 464), (150, 452)])))
    f.form(label, ['#ff7ae8', '#f02ab0', '#8a1ad0', '#3a1ad8'], dark='#1a0060', rim='#7af4ff', w=7, R=56, deep=0.6, angle=80, tone=10)
    f.put(both(label, swoosh(*T([(150, 420)])[0], *T([(380, 366)])[0], 46, 5, -0.08, 0.35)), '#ffe04a')
    f.put(both(label, swoosh(*T([(150, 446)])[0], *T([(330, 420)])[0], 20, 6, -0.06, 0.4)), '#2af0d0')
    f.ink(T([(166, 470), (254, 481), (344, 470)]), w=6, shape=[1, 1, 1], inside=can)
    # shoulder, neck, cap
    f.form(blob(T([(160, 182), (176, 148), (206, 126), (256, 120), (306, 126), (336, 148), (350, 182), (306, 196), (256, 200), (206, 196)])), metal, dark=dk, rim='#ff7ad8', w=11, R=26)
    f.form(blob(T([(210, 132), (212, 108), (256, 100), (300, 108), (302, 132), (256, 142)])), ['#8a94d0', '#4a4a98'], dark=dk, w=9, R=12)
    cap = blob(T([(216, 112), (212, 60), (222, 44), (256, 38), (292, 44), (300, 60), (296, 112), (256, 122)]))
    f.form(cap, ['#fff27a', '#ffc21a', '#ff7a14'], dark='#8a1a2a', rim='#ff7ad8', w=11, R=24)
    nx, ny = T([(216, 78)])[0]
    f.form(ell(nx, ny, 9, 12, 15), ['#5a1a2a', '#2a0a20'], w=5, streak=0)
    # the face: eyes on stalks of white, a grin with a tongue
    for x, y, r, px, py in ((214, 270, 41, -14, -6), (292, 264, 47, -16, -8)):
        a, c = T([(x, y)])[0]
        f.form(ell(a, c, r, r * 1.14, 15), ['#ffffff', '#ffffff', '#c8d8ff'], dark='#5a3ab0', w=9, R=r * 0.8, streak=0, deep=0.4)
        f.put(ell(a + px, c + py, r * 0.42, r * 0.48), '#1ac88a')
        f.put(ell(a + px, c + py, r * 0.28, r * 0.33), INK)
        f.put(ell(a + px - 5, c + py - 7, r * 0.13), '#ffffff')
    f.ink(T([(166, 232), (196, 212), (236, 226)]), T([(262, 214), (304, 198), (342, 222)]), w=14)
    mouth = blob(T([(178, 330), (216, 340), (262, 342), (318, 328), (336, 322), (330, 372), (292, 416), (240, 422), (196, 394)]))
    f.put(grown(mouth, 8), INK)
    f.put(mouth, ['#6a0a4a', '#2a0424'])
    f.put(both(mouth, poly(T([(160, 312), (350, 306), (340, 350), (300, 362), (250, 366), (200, 360), (176, 348)]))), ['#ffffff', '#e8ecff'])
    for x in (206, 234, 262, 290, 316):
        f.ink(T([(x, 320), (x + 2, 370)]), w=4.5, shape=[1, 1], inside=both(mouth, poly(T([(160, 312), (350, 306), (340, 350), (300, 362), (250, 366), (200, 360), (176, 348)]))), smooth=False)
    tongue_ = blob(T([(222, 396), (250, 380), (284, 384), (300, 410), (298, 446), (274, 462), (246, 452), (228, 424)]))
    f.form(tongue_, ['#ff9ac0', '#ff3a7a', '#c80a5a'], dark='#6a0040', rim='#ffe04a', w=8, R=18)
    f.ink(T([(258, 392), (268, 436)]), w=6, inside=tongue_, colour='#a00a4a')
    f.ink(T([(168, 326), (180, 334)]), T([(330, 316), (346, 318)]), w=9, shape=[1, 1])
    # the near arm, a fist on the hip
    f.form(brush(T([(168, 300), (112, 340), (146, 396)]), 32, [1, 0.94, 0.9]), ['#4a3a9a', '#1a1050'], dark='#0a0428', rim='#ff7ad8', w=10, R=14)
    hx, hy = T([(156, 408)])[0]
    f.form(blob([(hx - 30, hy - 12), (hx - 4, hy - 28), (hx + 26, hy - 16), (hx + 30, hy + 14), (hx + 4, hy + 30), (hx - 24, hy + 20)]), ['#ffffff', '#d8e0ff'], dark='#4a3a9a', rim='#ff7ad8', w=9, R=18)
    f.ink([(hx - 8, hy + 2), (hx - 4, hy + 20)], [(hx + 8, hy + 2), (hx + 10, hy + 20)], w=6)
    # what it sprays: a cloud that opens to the left
    b = Art()
    jet = union(poly([(nx, ny - 5), (nx, ny + 6), (nx - 110, ny + 60), (nx - 130, ny - 56)]), cloud([(nx - 130, ny + 4, 62), (nx - 178, ny - 30, 58), (nx - 176, ny + 46, 60), (nx - 226, ny + 6, 62), (nx - 218, ny + 84, 50), (nx - 150, ny + 98, 44)]))
    s_ = splash(154, 292, 300, 190, 17, 1.40)
    b.form(s_, ['#ffe86a', '#ffa81a', '#ff5a2a'], dark='#8a0a3a', rim='#fff6c0', w=7, R=16, ink='#4a0628', tone=12)
    b.put(grown(jet, 10), '#06304a')
    b.form(jet, ['#d8ff8a', '#2af0a0', '#0a9ac8'], dark='#0a3a7a', rim='#ffffff', w=0, R=30, tone=12)
    b.put(both(jet, dotfade(nx, ny, 60, 250, 13)), '#ffffff', 0.45)
    return wall(f, b, white='#ffffff', halo=('#4af4ff', '#3a5aff'), seed=114, drip=(60, 150, 270, 380), length=(10, 34), fog='#ff9a2a', w1=6, w2=7)


def fang(f, x, y, w, h, deg, cols=('#ffffff', '#fff0c8'), dark='#7a3a5a', ink=INK, line=5):
    """A bent tooth, its root at (x, y)."""
    f.form(poly(spline(at([(x - w / 2, y - 4), (x + w / 2, y - 4), (x + w * 0.34, y + h * 0.5), (x - w * 0.10, y + h), (x - w * 0.30, y + h * 0.5)], deg, x, y), steps=5)), list(cols), dark=dark, w=line, R=w * 0.4, ink=ink, streak=0.6)


def spray_dragonring():
    """A dragon that bites its own tail, and what it guards in the ring."""
    f = Art()
    cx, cy, r = 256, 282, 164
    red, dk = ['#ff9a4a', '#f5302e', '#b00a3e', '#6a0440'], '#2a0030'
    ring = [(cx + math.cos(math.radians(a)) * r, cy + math.sin(math.radians(a)) * r) for a in np.linspace(-116, -424, 90)]
    prof = [0.80, 0.98, 1.0, 1.0, 1.0, 0.96, 0.86, 0.72, 0.54, 0.38, 0.26]
    W = 92
    wide = lambda t: W / 2 * np.interp(t, np.linspace(0, 1, len(prof)), prof)  # noqa: E731
    # the mane along its back: locks of blue fire blown toward the tail
    for i in range(20):
        t = 0.95 - i * 0.045
        x, y, ux, uy = along(ring, t)
        q = wide(t)
        ox, oy = -uy, ux        # outward
        f.form(lock(x + ox * q * 0.62, y + oy * q * 0.62, x + ox * q * 1.95 + ux * q * 1.25, y + oy * q * 1.95 + uy * q * 1.25, q * 0.86, -0.18), ['#ffffff', '#5affe8', '#12a8c8'], dark='#0a2a7a', rim='#ffe04a', w=8, R=9, streak=0, angle=math.degrees(math.atan2(-oy, -ox)))
    body = brush(ring, W, prof, smooth=False)
    f.form(body, red, dark=dk, rim='#ffb04a', w=12, R=40, deep=0.62)
    scales(f, shrunk(body, 3), ring, wide, 40, 6, '#5a0230', 0.02, 0.97, 4.6, 0.75, light='#ffc08a')
    # plates of the belly on the inner side
    ts = np.linspace(0.0, 1.0, 80)
    inner, mid = [], []
    for t in ts:
        x, y, ux, uy = along(ring, t)
        q = wide(t)
        inner.append((x + uy * q * 1.1, y - ux * q * 1.1))
        mid.append((x + uy * q * 0.34, y - ux * q * 0.34))
    belly = both(body, poly(inner + mid[::-1]))
    f.form(belly, ['#fff2a0', '#ffc02a', '#f08a14'], dark='#8a1a2a', w=5, R=12, streak=0, deep=0.6)
    for i in range(44):
        x, y, ux, uy = along(ring, 0.01 + i * 0.022)
        q = wide(0.01 + i * 0.022)
        f.ink([(x + uy * q * 0.30, y - ux * q * 0.30), (x + uy * q * 1.1 - ux * 5, y - ux * q * 1.1 - uy * 5)], w=4.5, shape=[1, 1], inside=belly, colour='#8a2a14', smooth=False)
    # the head over its neck, facing right
    H = lambda p: at([(188 + x, 134 + y) for x, y in p], -6, 188, 134, 0, 0, 1.30)  # noqa: E731
    for a, b, c, d, w, k in ((-10, -20, -92, -34, 44, 0.2), (-16, 6, -104, 14, 44, 0.12), (-12, 30, -84, 62, 44, -0.10), (0, -40, -64, -78, 40, 0.2), (14, 40, -34, 88, 36, -0.16)):
        (x0, y0), (x1, y1) = H([(a, b), (c, d)])
        f.form(lock(x0, y0, x1, y1, w, k), ['#ffffff', '#5affe8', '#12a8c8'], dark='#0a2a7a', rim='#ffe04a', w=9, R=13, streak=0, angle=math.degrees(math.atan2(y0 - y1, x0 - x1)))
    for pts, w in (([(24, -46), (2, -84), (-36, -100), (-72, -92)], 24), ([(-4, -84), (4, -112), (-10, -126)], 15), ([(50, -48), (44, -86), (22, -106)], 20)):
        f.form(brush(H(pts), w * 1.3, [1, 0.85, 0.66, 0.4, 0.08]), GOLD, dark='#7a1a14', rim='#ff9ad8', w=9, R=12, angle=0)
    jaw = blob(H([(18, 34), (52, 22), (90, 24), (124, 20), (146, 10), (154, 24), (136, 44), (92, 54), (46, 58), (14, 52)]))
    f.form(jaw, red, dark=dk, rim='#ffb04a', w=11, R=22)
    f.put(both(blob(H([(34, 0), (150, -20), (152, 18), (120, 30), (60, 34), (30, 32)])), 1 - brush(ring[-24:], W * 0.40, [1, 0.9], smooth=False)), ['#3a0424', '#8a0a3a'])
    for x, h in ((66, 15), (86, 13), (108, 13), (134, 22)):
        (a, b), = H([(x, 26)])
        fang(f, a, b, 15, h * 1.25, 176)
    # the end of the tail between its teeth
    tail = brush(ring[-26:], W * 0.38, [1, 0.94, 0.9], smooth=False)
    f.form(tail, red, dark=dk, rim='#ffb04a', w=9, R=14)
    f.ink(*[[(along(ring, t)[0] - along(ring, t)[3] * 12, along(ring, t)[1] + along(ring, t)[2] * 12), (along(ring, t)[0] + along(ring, t)[3] * 14, along(ring, t)[1] - along(ring, t)[2] * 14)] for t in (0.80, 0.84, 0.88, 0.92)], w=5, inside=tail, colour='#5a0230', smooth=False)
    head = blob(H([(-26, -18), (-4, -50), (34, -64), (62, -54), (88, -40), (116, -44), (140, -56), (162, -44), (166, -20), (150, -4), (116, -2), (86, 0), (58, 12), (38, 34), (4, 46), (-22, 24)]))
    f.form(head, red, dark=dk, rim='#ffb04a', w=12, R=36, deep=0.6, tone=10)
    for x, h in ((74, 15), (94, 14), (114, 14), (142, 30)):
        (a, b), = H([(x, -2)])
        fang(f, a, b, 16, h * 1.25, -4)
    f.put(ell(*H([(146, -38)])[0], 8, 6, -20), INK)
    f.ink(H([(128, -20), (142, -30), (156, -24)]), H([(96, -14), (104, -26), (120, -30)]), H([(30, 34), (40, 20), (62, 8)]), w=8, inside=head)
    eye = poly(H([(48, -36), (62, -46), (88, -30), (78, -20), (58, -20)]))
    f.light(soft(grown(eye, 6), 8), '#fff06a', 0.6)
    f.put(grown(eye, 7), INK)
    f.put(eye, ['#ffffff', '#c8ff5a'])
    f.put(both(eye, ell(*H([(70, -30)])[0], 5, 11, -14)), INK)
    f.form(blob(H([(30, -46), (54, -66), (92, -44), (104, -28), (84, -34), (58, -44), (38, -34)])), ['#ffd06a', '#ff6a1e'], dark=dk, w=7, R=10)
    f.form(blob(H([(10, -14), (-26, -40), (-46, -28), (-40, -4), (-14, 8), (8, 4)])), ['#ffc08a', '#f5302e'], dark=dk, rim='#ffb04a', w=9, R=12)
    for pts in ([(150, -14), (186, -34), (204, -10), (190, 10), (202, 30)], [(136, -2), (166, 34), (150, 62), (166, 84)]):     # whiskers
        f.form(brush(H(pts), 15, 'out'), ['#fff2a0', '#ffb01e'], dark='#8a1a2a', w=7, R=6, streak=0)
    # what it guards
    top, f = f, Art()
    orb = ell(cx, cy, 128)
    f.put(orb, G.radial(cx, cy, 128, ['#5a3aff', '#3a1ac0', '#1a0a6a', '#0a0430']))
    f.put(both(orb, minus(dotfade(cx, cy, 30, 150, 13), ell(cx, cy, 60))), '#8a5aff', 0.6)
    f.put(soft(ell(cx, cy + 4, 58), 18), '#2af0ff', 0.85)
    gem = ell(cx, cy + 4, 54)
    f.form(gem, ['#ffffff', '#7affff', '#12b0f0', '#1a4ad0'], dark='#0a0a6a', rim='#ff7ae8', w=10, R=46, deep=0.6)
    f.put(both(gem, minus(ell(cx + 4, cy + 10, 44), ell(cx - 6, cy - 2, 45))), '#ffffff', 0.35)
    zap(f, [(cx - 20, cy - 22), (cx + 2, cy), (cx - 6, cy + 14), (cx + 20, cy + 36)], 15, '#0a3a9a', ('#ffffff', '#fff6a0'), 3, seed=2, rough=0.5)
    for a, l, sd in ((200, 100, 1), (320, 98, 2), (80, 100, 3), (140, 92, 4), (20, 96, 5)):
        q = math.radians(a)
        zap(f, [(cx + math.cos(q) * 56, cy + 4 + math.sin(q) * 56), (cx + math.cos(q + 0.2) * 76, cy + 4 + math.sin(q + 0.2) * 76), (cx + math.cos(q) * l, cy + 4 + math.sin(q) * l)], 11, '#0a0a5a', ('#ffffff', '#8affff'), 4, seed=sd)
    f.over(top)
    b = Art()
    s_ = splash(160, 256, 270, 214, 21, 1.30)
    b.form(s_, ['#b06aff', '#6a1ad8', '#2a0a8a'], dark='#12004a', rim='#ff7ae8', w=7, R=16, ink='#14043a', tone=12)
    return wall(f, b, white='#fff6e0', halo=('#ffd02a', '#ff3a5a'), seed=115, drip=(140, 230, 330, 400), length=(8, 24), fog='#b03aff', w1=6, w2=7)


def spray_dragon():
    """The green dragon, roaring fire."""
    f = Art()
    green, dk = ['#d8ff6a', '#4ae04a', '#0a9a5a', '#0a5a5a'], '#06123a'
    A = lambda p: at(p, 6, 256, 256, 28, 4, 0.96)  # noqa: E731
    one = lambda x, y: A([(x, y)])[0]  # noqa: E731
    # spikes down the neck
    for x, y, r, d in ((404, 146, 54, 48), (446, 206, 56, 66), (474, 280, 54, 80), (484, 356, 50, 92), (478, 428, 44, 98)):
        f.form(poly(spline(A(at([(x - r * 0.5, y + r * 0.6), (x - r * 0.28, y - r * 0.2), (x + r * 0.26, y - r * 1.15), (x + r * 0.30, y - r * 0.1), (x + r * 0.56, y + r * 0.6)], d, x, y)), steps=6)), ['#ff5a14', '#ffb01e', '#fff6a0'][::-1], dark='#7a0a2a', rim='#ff7ad8', w=9, R=14)
    neck = blob(A([(286, 230), (340, 130), (416, 176), (464, 290), (478, 420), (462, 540), (280, 540), (286, 470), (326, 400), (322, 320)]))
    f.form(neck, green, dark=dk, rim='#ff7ad8', w=13, R=56, deep=0.62, tone=11, rimw=10)
    belly = both(neck, blob(A([(270, 290), (330, 320), (350, 400), (330, 470), (340, 540), (240, 540), (250, 400)])))
    f.form(belly, ['#fff6b0', '#ffc83a', '#f08a1a'], dark='#8a2a2a', w=6, R=26, streak=0)
    for y in (344, 380, 416, 452, 488):
        f.ink(A([(270, y + 26), (316, y + 10), (362, y)]), w=7, shape=[1, 1, 0.6], inside=belly, colour='#9a3a14')
    for x, y in ((384, 250), (412, 300), (376, 316), (430, 360), (394, 372), (428, 430), (392, 440), (372, 196), (350, 256)):
        a, b_ = one(x, y)
        f.ink([(a - 14, b_ - 6), (a, b_ + 9), (a + 14, b_ - 6)], w=6.5, inside=neck, colour='#065a4a')
        f.ink([(a - 11, b_ - 11), (a, b_ + 2)], w=4, inside=neck, colour='#d8ff9a')
    # horns
    for pts, w in (([(330, 116), (372, 66), (436, 44), (500, 60)], 52), ([(272, 98), (296, 44), (352, 6), (420, 2)], 52)):
        m = brush(A(pts), w, [1, 0.92, 0.74, 0.5, 0.24, 0.02])
        f.form(m, ['#fffbe6', '#f0d090', '#b8743a'], dark='#4a1a3a', rim='#ff7ad8', w=11, R=18)
        path = spline(A(pts), closed=False, steps=10)
        for t in (0.12, 0.26, 0.40, 0.54):
            x, y, ux, uy = along(path, t)
            f.ink([(x - uy * 24, y + ux * 24), (x + ux * 6, y + uy * 6), (x + uy * 24, y - ux * 24)], w=5.5, inside=m, colour='#7a3a2a')
    # the fire, out from between the jaws
    maw = blob(A([(98, 220), (170, 226), (236, 230), (310, 236), (320, 280), (270, 326), (206, 356), (150, 372), (128, 368), (170, 330), (150, 290), (106, 262)]))
    f.put(maw, ['#8a0a3a', '#3a0424'])
    x0, y0 = one(222, 296)
    licks = [(x0 + 26, y0 - 12, 300, 92, 0.16, 0.0, 172.0), (x0 + 26, y0 + 2, 330, 116, -0.12, 0.02, 160.0), (x0 + 20, y0 + 6, 290, 96, 0.16, -0.04, 148.0), (x0 - 60, y0 + 0, 200, 80, 0.22, 0.04, 184.0), (x0 - 70, y0 + 40, 230, 80, -0.20, -0.04, 140.0)]
    blaze(f, licks, [['#ff7a1e', '#f5301e', '#b00a3a'], ['#ffe04a', '#ff9a1e'], ['#ffffff', '#fff6a0']], ink=INK, w=11, dark='#5a0030', rim='#ff7ad8', spill=(0.76, 0.46), R=20)
    # the lower jaw, wide open
    jaw = blob(A([(336, 236), (330, 310), (284, 370), (220, 404), (156, 420), (112, 414), (100, 394), (124, 378), (176, 366), (222, 340), (254, 300), (266, 256)]))
    for x, y, d in ((124, 384, 10), (150, 376, 4), (176, 368, 0), (202, 352, -10), (226, 332, -20)):
        a, b_ = one(x, y)
        fang(f, a, b_ + 6, 24, 56 if x == 124 else 38, 180 + d)
    f.form(jaw, green, dark=dk, rim='#ff7ad8', w=12, R=26, deep=0.6)
    for x, y, r in ((240, 404, 22), (194, 420, 20), (148, 424, 17)):
        f.form(poly(A(at([(x - r * 0.5, y - 6), (x + r * 0.5, y - 10), (x + r * 0.4, y + r * 1.2)], 0, x, y))), ['#fff6a0', '#ffa01e'], dark='#7a0a2a', w=7, R=8, streak=0)
    # the head
    head = blob(A([(46, 206), (52, 172), (78, 156), (108, 164), (148, 150), (186, 118), (236, 90), (302, 86), (356, 118), (382, 174), (370, 232), (328, 262), (282, 256), (236, 242), (188, 240), (140, 244), (94, 244), (58, 232)]))
    f.form(head, green, dark=dk, rim='#ff7ad8', w=13, R=46, deep=0.62, tone=10, rimw=10)
    f.ink(A([(66, 236), (110, 246), (180, 242), (240, 246), (290, 260), (330, 256)]), w=11, shape=[0.5, 1, 1, 1, 0.5])
    for x, h, w in ((78, 30, 20), (106, 52, 26), (136, 28, 20), (162, 30, 20), (188, 28, 20), (212, 26, 19), (236, 22, 17)):
        a, b_ = one(x, 242)
        fang(f, a, b_, w, h, 4)
    # nostril with smoke, ridges on the nose
    a, b_ = one(74, 182)
    f.put(ell(a, b_, 13, 9, -24), INK)
    f.ink(A([(56, 176), (74, 160), (96, 174)]), A([(100, 196), (128, 180), (160, 184)]), A([(112, 216), (146, 204), (184, 210)]), w=8, inside=head, colour='#065a4a')
    for x, y, r in ((112, 156, 15), (146, 144, 17), (178, 122, 19)):
        f.form(poly(A(at([(x - r * 0.7, y + r * 0.5), (x + r * 0.2, y - r * 1.2), (x + r * 0.7, y + r * 0.3)], 8, x, y))), ['#fff6a0', '#ffa01e'], dark='#7a0a2a', w=7, R=8, streak=0)
    # the eye under a heavy brow
    eye = blob(A([(196, 178), (222, 156), (270, 160), (288, 182), (256, 202), (214, 200)]))
    f.light(both(head, soft(grown(eye, 8), 12)), '#ffe04a', 0.6)
    f.put(grown(eye, 8), INK)
    f.form(eye, ['#fff27a', '#ffc21a', '#ff6a14'], dark='#8a0a1a', w=0, R=14, streak=0)
    a, b_ = one(236, 180)
    f.put(both(eye, ell(a, b_, 7, 24, -10)), INK)
    f.put(ell(a - 12, b_ - 8, 6, 5), '#ffffff')
    f.form(blob(A([(170, 172), (206, 132), (270, 128), (318, 162), (326, 190), (286, 170), (232, 156), (196, 172)])), ['#a8ff5a', '#1aa850'], dark=dk, rim='#ffe04a', w=9, R=14)
    for x, y, r in ((330, 168, 7), (352, 192, 6), (330, 212, 8), (300, 224, 6), (356, 164, 5)):
        a, b_ = one(x, y)
        f.form(ell(a, b_, r, r * 0.8), ['#d8ff8a', '#1aa850'], dark=dk, w=3, R=r, streak=0, ink='#065a4a')
    # the frill at the jaw
    for x1, y1, k in ((470, 196, -0.1), (464, 252, 0.0), (424, 304, 0.12)):
        (x0, y0), (x2, y2) = A([(334, 236), (x1, y1)])
        f.form(lock(x0, y0, x2, y2, 50, k), ['#ff5a14', '#ffb01e', '#fff6a0'], dark='#7a0a2a', rim='#ff7ad8', w=9, R=13, streak=0, angle=math.degrees(math.atan2(y2 - y0, x2 - x0)))
    for x, y, r in ((44, 214, 9), (18, 262, 7), (70, 470, 10), (150, 500, 7), (20, 420, 7)):
        f.form(poly([(x, y - r * 1.6), (x + r, y), (x, y + r * 1.2), (x - r, y)]), ['#fff6a0', '#ff8a14'], w=5, R=r, streak=0)
    b = Art()
    s_ = splash(161, 262, 262, 214, 21, 1.30)
    b.form(s_, ['#c08aff', '#7a2af0', '#2a0a9a'], dark='#12004a', rim='#ff7ae8', w=7, R=16, ink='#14043a', tone=12)
    b.put(both(shrunk(s_, 8), dotfade(256, 256, 170, 270, 15)), '#e8c8ff', 0.5)
    return wall(f, b, white='#ffffff', halo=('#ffe04a', '#ff6a1a'), seed=125, drip=(120, 330, 420), length=(8, 24), fog='#8a4aff', w1=6, w2=7)


def spray_flame():
    """The flame with the bad grin."""
    f = Art()
    licks = [(256, 420, 440, 190, 0.20, 0.02), (180, 400, 330, 130, -0.28, -0.10), (336, 400, 340, 130, 0.26, 0.12), (120, 410, 220, 100, -0.36, -0.12), (398, 410, 230, 100, 0.34, 0.14), (226, 380, 400, 110, -0.2, -0.06), (300, 380, 380, 110, 0.12, 0.08)]
    base = blob([(256, 250), (350, 262), (418, 320), (430, 400), (380, 466), (300, 492), (212, 492), (132, 466), (82, 400), (94, 320), (162, 262)])
    whole = blaze(f, licks, [['#ff9a1e', '#ff4a1e', '#e0103a', '#9a0a5a'], ['#ffe04a', '#ffa81e', '#ff6a1a'], ['#fffbd0', '#ffe86a', '#ffc02a']], base=base, ink=INK, w=13, dark='#4a0050', rim='#ff7ae8', R=30, spill=(0.80, 0.56), tone=11, rimw=10)
    f.light(both(whole, soft(ell(256, 420, 120, 70), 26)), '#ffd84a', 0.35)
    # eyes cut out of the fire
    for s in (1, -1):
        eye = poly(spline([(X(140, s), 316), (X(178, s), 330), (X(238, s), 366), (X(222, s), 394), (X(182, s), 398), (X(150, s), 368)], steps=6))
        f.put(grown(eye, 5), '#c81a1a')
        f.form(eye, ['#3a0a3a', '#14041e'], w=0, streak=0, deep=0.2)
        f.put(both(eye, ell(X(196, s), 374, 13, 15)), ['#ffffff', '#8affff'])
        f.light(both(eye, soft(ell(X(196, s), 374, 16), 7)), '#2ac8ff', 0.9)
        f.put(both(eye, ell(X(196, s), 374, 11, 13)), '#ffffff')
        f.form(poly(spline([(X(118, s), 296), (X(150, s), 282), (X(204, s), 312), (X(252, s), 352), (X(242, s), 364), (X(190, s), 336), (X(140, s), 316)], steps=6)), ['#ff8a2a', '#c81030'], dark='#4a0040', rim='#ffe04a', w=7, R=12)
    mouth = poly(spline([(138, 404), (184, 424), (256, 432), (328, 424), (374, 404), (362, 446), (318, 472), (256, 480), (194, 472), (150, 446)], steps=6))
    f.put(grown(mouth, 6), '#c81a1a')
    f.put(mouth, ['#14041e', '#4a0a3a'])
    ups, lows = [(140, 406), (168, 418), (198, 426), (228, 431), (256, 432), (284, 431), (314, 426), (344, 418), (372, 406)], [(158, 450), (190, 470), (222, 478), (256, 480), (290, 478), (322, 470), (354, 450)]
    for (x0, y0), (x1, y1) in zip(ups, ups[1:]):
        f.put(both(mouth, poly([(x0 + 1, y0 - 4), (x1 - 1, y1 - 4), ((x0 + x1) / 2, (y0 + y1) / 2 + 24)])), ['#ffffff', '#fff0b0'])
    for (x0, y0), (x1, y1) in zip(lows, lows[1:]):
        f.put(both(mouth, poly([(x0 + 2, y0 + 4), (x1 - 2, y1 + 4), ((x0 + x1) / 2, (y0 + y1) / 2 - 20)])), ['#ffffff', '#fff0b0'])
    # single flames that broke off
    for x, y, h, w, sw in ((66, 190, 84, 34, 0.5), (440, 170, 90, 34, -0.5), (150, 70, 60, 24, 0.4), (376, 44, 62, 24, -0.4)):
        blaze(f, [(x, y, h, w, sw, 0.0)], [['#ffb01e', '#ff4a1e', '#c81040'], ['#fff6a0', '#ffc02a']], ink=INK, w=9, R=9, dark='#4a0050')
    b = Art()
    s_ = splash(117, 256, 296, 208, 19, 1.30)
    b.form(s_, ['#5affff', '#1a9aff', '#2a3ae0'], dark='#0a0a6a', rim='#ffffff', w=7, R=16, ink='#0a0a40', tone=12)
    b.put(both(shrunk(s_, 8), dotfade(256, 296, 160, 260, 15)), '#c8ffff', 0.6)
    return wall(f, b, white='#fff6d8', halo=('#ffe04a', '#ff5ac8'), seed=117, drip=(150, 256, 366), length=(10, 30), fog='#2a9aff', w1=6, w2=7)


def thick(f, m, cols, side, by=(-22, 30), w=12, dark='#0a0a6a', rim=None, **kw):
    """A sign with a deep side, `by` how far and where to it runs."""
    n = 16
    body = m
    for i in range(1, n + 1):
        body = np.maximum(body, shift(m, by[0] * i / n, by[1] * i / n))
    f.put(grown(body, w), INK)
    a = math.degrees(math.atan2(by[1], by[0]))
    f.put(body, side)
    f.dark(both(minus(body, m), (np.sin((XX * by[1] - YY * by[0]) / math.hypot(*by) / 3.4) > 0.3).astype(np.float32)), '#8a7ae0', 0.5)
    f.form(m, cols, dark=dark, rim=rim, w=w * 0.6, **kw)
    return body, a


def spray_arrow():
    """An arrow folded from a ribbon, off to the upper right."""
    f = Art()
    front, back = ['#c8ffff', '#3af0ff', '#1a9aff', '#3a3af0'], ['#ff8ae8', '#f02ab0', '#8a0ab0']
    w = 46
    P = [(22, 232), (98, 440), (188, 246), (252, 424), (366, 178)]     # the folds

    def strip(a, b, wa=w, wb=w):
        """A piece of the ribbon between two folds, its ends cut level."""
        return poly([(a[0] - wa, a[1]), (a[0] + wa, a[1]), (b[0] + wb, b[1]), (b[0] - wb, b[1])])
    head = poly([(512, -6), (490, 270), (418, 226), (404, 256), (300, 196), (324, 154), (232, 108)])
    kw = dict(R=20, deep=0.55, tone=10)
    # the pieces that lie behind, then the ones in front
    end = poly([(P[0][0] - w - 6, P[0][1] - 26), (P[0][0], P[0][1] + 8), (P[0][0] + w, P[0][1] - 34), (P[1][0] + w, P[1][1]), (P[1][0] - w, P[1][1])])
    thick(f, end, back, ['#5a0a8a', '#2a0460'], dark='#4a0060', rim='#ffe04a', **kw)
    thick(f, strip(P[2], P[3]), back, ['#5a0a8a', '#2a0460'], dark='#4a0060', rim='#ffe04a', **kw)
    # a small arrow that splits off
    small2 = poly([(300, 356), (400, 344), (394, 306), (496, 366), (424, 448), (414, 404), (300, 420)])
    thick(f, small2, back, ['#5a0a8a', '#2a0460'], by=(-14, 20), dark='#4a0060', rim='#ffe04a', w=11, R=14, deep=0.55)
    thick(f, strip(P[1], P[2]), front, ['#1a2ab0', '#0a0a5a'], dark='#1a0a8a', rim='#ff7ae8', **kw)
    big = union(strip(P[3], P[4]), head)
    big = (grown(shrunk(big, 4), 4) > 0.5).astype(np.float32)
    thick(f, big, ['#ffffff', '#7affff', '#1ac0ff', '#2a5aff', '#5a2aff'], ['#1a2ab0', '#0a0a5a'], dark='#1a0a8a', rim='#ff7ae8', angle=130, **{**kw, 'R': 26})
    # shadows under the folds, light and drops in the paint
    f.dark(both(strip(P[1], P[2]), soft(poly([(40, 446), (180, 446), (190, 384), (70, 380)]), 10)), '#1a0a8a', 0.6)
    f.dark(both(big, soft(poly([(196, 440), (320, 440), (340, 376), (226, 366)]), 10)), '#1a0a8a', 0.6)
    for x, y, r in ((462, 56, 11), (438, 92, 7), (464, 150, 8), (284, 118, 8), (312, 104, 5), (276, 350, 8), (292, 316, 5), (116, 396, 8), (130, 364, 5)):
        f.put(ell(x, y, r * 0.8, r * 1.2, 24), '#ffffff', 0.9)
    f.ink([(404, 84), (372, 128), (394, 142), (360, 196)], [(158, 300), (142, 330), (158, 342), (136, 376)], w=8, shape='out', smooth=False)
    f.gleam(482, 32, 46, ink=INK)
    f.gleam(70, 428, 30, ink=INK)
    for x, y, r, d in ((130, 150, 34, 12), (196, 60, 24, -16), (64, 84, 18, 20)):
        f.form(star(x, y, r, r * 0.48, 5, rot=-90 + d), ['#fffbc0', '#ffd02a', '#ff8a14'], dark='#a02a00', w=8, R=10)
    b = Art()
    s_ = splash(116, 256, 262, 194, 19, 1.40)
    b.form(s_, ['#fff27a', '#ffb01a', '#ff5a1a'], dark='#a00a3a', rim='#ffffff', w=7, R=16, ink='#4a0628', tone=12)
    b.put(both(shrunk(s_, 8), dotfade(256, 262, 120, 250, 15)), '#fff6a0', 0.7)
    return wall(f, b, white='#ffffff', halo=('#ff5ad0', '#8a2aff'), seed=116, drip=(70, 120, 250, 300, 440), length=(12, 40), fog='#ff9a2a', w1=6, w2=7)


def spray_smile():
    """The smile, its cap on backwards, a wink for whoever looks."""
    f = Art()
    yel, dk = ['#fffb9a', '#ffe02a', '#ffb014', '#f07a0a'], '#a0143a'
    T = lambda p: at(p, -8, 256, 280)  # noqa: E731
    face = blob(T([(256, 88), (346, 104), (420, 168), (446, 262), (424, 362), (350, 436), (256, 458), (162, 436), (88, 362), (66, 262), (92, 168), (166, 104)]))
    runs = union(*[brush(T([(x, y), (x + 2, y + h * 0.6), (x, y + h)]), w, [1.5, 0.9, 0.72, 0.9]) for x, y, h, w in ((126, 390, 84, 26), (170, 420, 116, 32), (226, 440, 76, 26), (312, 430, 108, 32), (366, 404, 72, 26))])
    face = union(face, runs)
    f.form(face, yel, dark=dk, rim='#ff7ad8', w=13, R=80, deep=0.62, tone=11, rimw=11)
    # the eyes: one wide open, one winks
    ex, ey = T([(186, 256)])[0]
    f.form(ell(ex, ey, 46, 58, -8), ['#ffffff', '#ffffff', '#d8e4ff'], dark='#5a3ab0', w=9, R=30, streak=0, deep=0.4)
    f.put(ell(ex + 10, ey + 6, 26, 35, -8), INK)
    f.put(ell(ex + 1, ey - 10, 10, 13), '#ffffff')
    f.put(ell(ex + 18, ey + 24, 5, 7), '#ffffff')
    f.ink(T([(278, 262), (320, 238), (376, 258)]), w=22)
    f.ink(T([(372, 256), (396, 246)]), T([(376, 264), (400, 266)]), T([(364, 270), (380, 286)]), w=10, shape='out', smooth=False)
    f.ink(T([(128, 176), (176, 154), (226, 172)]), w=17)
    f.ink(T([(288, 196), (332, 184), (380, 206)]), w=17)
    for s, y in ((1, 326), (-1, 318)):
        x, y = T([(X(104, s), y)])[0]
        f.put(both(face, soft(ell(x, y, 26, 14), 5)), '#ff6a4a', 0.85)
    # the grin with a gap in it, the tongue out
    mouth = blob(T([(116, 316), (178, 338), (256, 344), (336, 334), (398, 308), (386, 366), (336, 412), (262, 424), (180, 410), (132, 370)]))
    f.put(grown(mouth, 9), INK)
    f.put(mouth, ['#8a0a3a', '#2a0424'])
    teeth = both(mouth, poly(T([(100, 296), (410, 290), (404, 344), (336, 364), (256, 372), (176, 366), (112, 346)])))
    f.put(teeth, ['#ffffff', '#ffffff', '#d8e0ff'])
    f.put(both(minus(teeth, shift(teeth, 0, -9)), teeth), '#a8b4e8', 0.8)
    for x in (154, 190, 226, 262, 298, 334, 368):
        f.ink(T([(x, 300), (x + (x - 256) * -0.03, 376)]), w=5, shape=[1, 1], inside=teeth, smooth=False)
    f.put(both(teeth, poly(T([(299, 300), (334, 300), (333, 376), (299, 376)]))), GOLD[1])
    f.put(both(teeth, poly(T([(303, 336), (314, 336), (314, 356), (303, 356)]))), '#fff6c0')
    tong = blob(T([(196, 398), (226, 376), (276, 378), (296, 404), (288, 452), (258, 474), (224, 462), (202, 434)]))
    f.form(tong, ['#ffb0d0', '#ff4a8a', '#d00a5a'], dark='#6a0040', rim='#ffe04a', w=9, R=24)
    f.ink(T([(246, 390), (248, 446)]), w=7, inside=tong, colour='#a00a4a')
    # the cap, back to front
    cap = blob(T([(72, 196), (84, 110), (150, 42), (256, 16), (362, 42), (428, 110), (440, 196), (356, 160), (256, 148), (156, 160)]))
    f.form(cap, ['#8af4ff', '#2a9aff', '#2a3ae0', '#1a1a9a'], dark='#0a0450', rim='#ff7ad8', w=13, R=56, deep=0.6, tone=10)
    for x0, x1, x2 in ((250, 180, 150), (262, 332, 362)):
        f.ink(T([(x0, 20), (x1, 76), (x2, 158)]), w=6, shape=[1, 1, 1], inside=cap, colour='#0a0a5a')
    f.form(ell(*T([(256, 18)])[0], 17, 9, -8), ['#ffe04a', '#ff8a14'], dark='#7a1a14', w=8, R=8, streak=0)
    hole = both(cap, blob(T([(196, 158), (204, 120), (256, 106), (308, 120), (316, 158), (256, 150)])))
    f.put(grown(hole, 6), INK)
    f.put(hole, ['#ffb014', '#ffe02a'])
    band = poly(spline(T([(66, 204), (156, 164), (256, 150), (356, 164), (446, 204)]), closed=False, steps=10) + spline(T([(442, 176), (356, 134), (256, 120), (156, 134), (70, 176)]), closed=False, steps=10))
    f.form(band, ['#ffe04a', '#ff9a1a', '#ff5a1a'], dark='#7a0a3a', rim='#ff7ad8', w=9, R=12, deep=0.6)
    for x, y in ((206, 142), (230, 137), (282, 137), (306, 142)):
        f.put(ell(*T([(x, y)])[0], 5), INK)
    f.form(star(*T([(150, 100)])[0], 25, 12, 5, rot=-100), ['#ffffff', '#fff27a'], dark='#a05a00', w=7, R=10)
    f.gleam(*T([(96, 238)])[0], 24)
    f.gleam(*T([(318, 330)])[0], 26, ink=INK)
    b = Art()
    s_ = splash(121, 256, 272, 212, 21, 1.30)
    b.form(s_, ['#ff8ae8', '#f02aa8', '#8a0ab0'], dark='#3a0060', rim='#ffe04a', w=7, R=16, ink='#2a0440', tone=12)
    b.put(both(shrunk(s_, 8), dotfade(256, 270, 190, 270, 15)), '#ffd0f4', 0.6)
    return wall(f, b, white='#ffffff', halo=('#4af4ff', '#2a6aff'), seed=121, drip=(110, 250, 400), length=(8, 26), fog='#ff5ac8', w1=6, w2=7)


def spray_crown():
    """The crown: heavy gold, big stones, still wet."""
    f = Art()
    T = lambda p: at(p, -7, 256, 280)  # noqa: E731
    rim, dk = '#ff9ad8', '#7a1a14'
    # the far half of it, in shade, with the red cap inside
    f.form(poly(T([(70, 300), (92, 152), (162, 236), (206, 120), (256, 214), (306, 120), (350, 236), (420, 152), (442, 300)])), ['#d87a14', '#8a3a0a'], dark='#3a0a24', w=12, R=10, streak=0)
    f.form(blob(T([(76, 320), (94, 236), (160, 190), (256, 176), (352, 190), (418, 236), (436, 320), (256, 360)])), ['#ff5a7a', '#d00a4a', '#7a0440'], dark='#3a0030', w=9, R=40, streak=0.8)
    for x0, x1 in ((176, 130), (226, 210), (286, 302), (336, 382)):
        f.ink(T([(256 + (x0 - 256) * 0.7, 190), (x0, 240), (x1, 330)]), w=8, shape='in', colour='#6a0438')
    # the near half: three great leaves and two between them
    pts = T([(64, 392), (38, 232), (12, 132), (66, 174), (124, 250), (136, 262), (152, 214), (164, 262), (178, 262), (222, 150), (256, 28), (290, 150), (334, 262), (348, 262), (360, 214), (376, 262), (388, 250), (446, 174), (500, 132), (474, 232), (448, 392), (352, 418), (256, 426), (160, 418)])
    m = poly(spline(pts, steps=5))
    m = (grown(shrunk(m, 4), 4) > 0.5).astype(np.float32)
    f.form(m, GOLD, dark=dk, rim=rim, w=13, R=34, deep=0.65, tone=10, rimw=10)
    inner = shrunk(m, 17)
    f.put(minus(inner, shrunk(inner, 5)), '#a8480a', 0.9)
    f.put(both(minus(inner, shrunk(inner, 5)), 1 - shift(inner, 3, 4)), '#fff6b0', 0.9)
    f.dark(shrunk(inner, 5), '#ffd070', 0.30)
    # scrolls in the gold
    for s in (1, -1):
        for q in ([(X(196, s), 352), (X(186, s), 312), (X(212, s), 294), (X(224, s), 318), (X(206, s), 326)], [(X(96, s), 340), (X(84, s), 296), (X(104, s), 276), (X(122, s), 296), (X(106, s), 308)], [(X(222, s), 252), (X(232, s), 222), (X(244, s), 240)]):
            f.ink(T(q), w=8, colour='#8a3a0a', shape=[0.5, 1, 1, 0.8, 0.4])
            f.ink([(x - 2, y - 3) for x, y in T(q)], w=3.6, colour='#fffbd0', shape=[0.5, 1, 1, 0.8, 0.4])
    # balls on the points
    for x, y, r, c in ((14, 122, 24, ['#c8ffff', '#1ac8f0', '#0a4ab0']), (152, 200, 17, ['#ffffff', '#ffe0f0', '#d88ab8']), (256, 18, 32, ['#ffc0dc', '#ff2a7a', '#8a0050']), (360, 200, 17, ['#ffffff', '#ffe0f0', '#d88ab8']), (498, 122, 24, ['#c8ffff', '#1ac8f0', '#0a4ab0'])):
        a, b_ = T([(x, y)])[0]
        f.form(ell(a, b_, r), c, dark='#2a0040', rim='#ffffff', w=10, R=r, rimw=5)
        f.put(ell(a - r * 0.34, b_ - r * 0.38, r * 0.28, r * 0.18, -35), '#ffffff')
    # the great stone, others at its sides
    a, b_ = T([(256, 262)])[0]
    st = poly(at([(a, b_ - 74), (a + 42, b_ - 22), (a + 36, b_ + 34), (a, b_ + 64), (a - 36, b_ + 34), (a - 42, b_ - 22)], -7, a, b_))
    f.form(grown(st, 8), GOLD, dark=dk, w=6, R=8, streak=0)
    f.form(st, ['#e0a8ff', '#9a3aff', '#4a0ac0'], dark='#1a0050', w=6, R=20, streak=0, deep=0.4)
    c_ = at([(a - 18, b_ - 18), (a + 18, b_ - 18), (a + 15, b_ + 22), (a - 15, b_ + 22)], -7, a, b_)
    f.put(both(st, poly(at([(a, b_ - 74), (a - 42, b_ - 22), (a - 18, b_ - 18)], -7, a, b_))), '#ffffff', 0.75)
    f.put(both(st, poly(at([(a - 42, b_ - 22), (a - 18, b_ - 18), (a - 15, b_ + 22), (a - 36, b_ + 34)], -7, a, b_))), '#ffffff', 0.4)
    f.put(both(st, poly(at([(a + 18, b_ - 18), (a + 42, b_ - 22), (a + 36, b_ + 34), (a + 15, b_ + 22)], -7, a, b_))), '#2a0080', 0.45)
    f.put(both(st, poly(c_)), '#ffffff', 0.22)
    # the band
    lo = lambda u: 26 * (1 - u * u)  # noqa: E731
    us = np.linspace(-1.02, 1.02, 15)
    band = poly(T([(256 + 200 * u, 368 + lo(u)) for u in us] + [(256 + 200 * u, 434 + lo(u)) for u in us[::-1]]))
    f.form(band, ['#fffab8', '#ffd02a', '#e87a0c'], dark=dk, rim=rim, w=12, R=22, deep=0.62)
    for v, c in ((9, '#a8480a'), (57, '#a8480a')):
        f.ink(T([(256 + 200 * u, 368 + v + lo(u)) for u in us]), w=4.5, shape=[1, 1], inside=band, colour=c)
    for u, c, r in ((-0.80, ['#d0ffe0', '#1ad880', '#0a6a5a'], 14), (-0.42, ['#c8ffff', '#1ac8f0', '#0a4ab0'], 17), (0, ['#ffc0dc', '#ff2a5a', '#8a0040'], 23), (0.42, ['#c8ffff', '#1ac8f0', '#0a4ab0'], 17), (0.80, ['#d0ffe0', '#1ad880', '#0a6a5a'], 14)):
        a, b_ = T([(256 + 200 * u, 401 + lo(u))])[0]
        e = ell(a, b_, r * (1.25 - abs(u) * 0.5), r, -7)
        f.form(e, c, dark='#1a0040', rim='#ffffff', w=7, R=r * 0.8, rimw=4)
        f.put(ell(a - r * 0.36, b_ - r * 0.38, r * 0.34, r * 0.2, -30), '#ffffff')
    for u in (-0.61, -0.21, 0.21, 0.61):
        a, b_ = T([(256 + 200 * u, 401 + lo(u))])[0]
        f.form(ell(a, b_, 7.5), ['#ffffff', '#e0d0f0'], dark='#5a3a8a', w=5, R=6, streak=0)
    f.gleam(*T([(206, 130)])[0], 38, ink=INK)
    f.gleam(*T([(428, 214)])[0], 30, ink=INK)
    f.gleam(*T([(88, 384)])[0], 32, ink=INK)
    b = Art()
    s_ = splash(119, 256, 268, 206, 21, 1.32)
    b.form(s_, ['#8a5aff', '#5a1ae0', '#1a0a8a'], dark='#0a0040', rim='#4af4ff', w=7, R=16, ink='#0e0436', tone=12)
    b.put(both(shrunk(s_, 8), dotfade(256, 262, 150, 270, 15)), '#c8a8ff', 0.6)
    return wall(f, b, white='#ffffff', halo=('#ffb01a', '#ff3a7a'), seed=119, drip=(96, 170, 240, 330, 410), length=(18, 60), fog='#9a4aff', w1=6, w2=7)


def plume(f, x0, y0, x1, y1, w, cols, bend=0.0, dark='#3a2a9a', rim=None, line=9):
    """A white feather of a wing: a round end, a shaft, two splits."""
    ln = math.hypot(x1 - x0, y1 - y0)
    ux, uy, nx, ny = (x1 - x0) / ln, (y1 - y0) / ln, -(y1 - y0) / ln, (x1 - x0) / ln
    p = lambda t, o: (x0 + ux * ln * t + nx * (o * w + bend * ln * 4 * t * (1 - t) * 0.5), y0 + uy * ln * t + ny * (o * w + bend * ln * 4 * t * (1 - t) * 0.5))  # noqa: E731
    m = blob([p(0, -0.24), p(0.35, -0.46), (p(0.72, -0.48)), p(0.95, -0.24), p(1.0, 0.02), p(0.93, 0.30), p(0.70, 0.48), p(0.35, 0.42), p(0, 0.22)])
    f.form(m, cols, dark=dark, rim=rim, w=line, R=w * 0.34, angle=math.degrees(math.atan2(uy, ux)), streak=0.5, deep=0.55)
    f.ink([p(0.1, 0), p(0.5, 0.02), p(0.86, 0.02)], w=5, shape='out', inside=m, colour=dark, alpha=0.7)
    for t in (0.62, 0.78):
        f.ink([p(t, 0.10), p(t + 0.12, 0.46)], w=5, shape='in', inside=m, colour=dark, smooth=False)
    return m


def spray_heart():
    """A heart with the wing of an angel and the wing of a devil."""
    f = Art()
    white = ['#c8d8ff', '#ffffff', '#ffffff']
    # the good wing: three rows of feathers
    for x1, y1, w, k in ((14, 60, 52, 0.10), (-10, 122, 52, 0.08), (-8, 186, 52, 0.05), (14, 246, 50, 0.0), (48, 298, 48, -0.05), (90, 338, 44, -0.08)):
        plume(f, 176, 226, x1, y1, w, white, k, rim='#5af0ff')
    for x1, y1, w, k in ((62, 86, 42, 0.12), (42, 138, 42, 0.08), (48, 190, 42, 0.04), (70, 238, 40, 0.0), (104, 276, 38, -0.05)):
        plume(f, 184, 218, x1, y1, w, white, k, rim='#5af0ff', line=8)
    f.form(brush([(196, 226), (150, 170), (92, 92), (42, 34)], 48, [1, 0.96, 0.8, 0.5]), ['#ffffff', '#e8f0ff', '#b8c8f8'], dark='#3a2a9a', rim='#5af0ff', w=10, R=18)
    for x, y in ((150, 176), (124, 142), (98, 108), (74, 76)):
        f.ink([(x - 14, y + 12), (x - 2, y + 16), (x + 8, y + 6)], w=5.5, colour='#5a5ac0')
    # the bad one: skin between fingers of bone
    skin = poly([(330, 226), (366, 150), (440, 70), (496, 20)] + spline([(496, 20), (500, 96), (528, 146)], closed=False, steps=8) + spline([(528, 146), (488, 176), (508, 246)], closed=False, steps=8) + spline([(508, 246), (456, 244), (450, 318)], closed=False, steps=8) + spline([(450, 318), (404, 288), (366, 332)], closed=False, steps=8))
    f.form(skin, ['#ff5a8a', '#b01060', '#5a0a5a', '#2a0640'], dark='#14002a', rim='#ffb04a', w=12, R=22, streak=0, deep=0.6)
    for x, y, c in (((528), 146, (430, 150)), (508, 246, (420, 212)), (450, 318, (392, 262))):
        f.form(brush([(372, 146), c, (x - 4, y - 3)], 19, [1, 0.8, 0.5, 0.1]), ['#6a3aa8', '#2a1058'], dark='#0a0424', rim='#ffb04a', w=7, R=7)
    f.form(brush([(322, 236), (366, 150), (436, 76), (494, 24)], 36, [1, 0.92, 0.7, 0.3]), ['#7a4ac0', '#3a1870'], dark='#0a0424', rim='#ffb04a', w=10, R=14)
    f.form(poly(spline([(428, 96), (416, 50), (436, 16), (446, 48), (456, 78)], steps=6)), ['#fff6d8', '#e0a878'], dark='#4a1a3a', w=8, R=8)
    # a halo on one side, a horn on the other
    halo = minus(ell(196, 126, 58, 21, -14), ell(196, 126, 41, 11, -14))
    f.put(soft(grown(halo, 6), 9), '#fff27a', 0.9)
    f.form(halo, ['#ffffff', '#ffe04a', '#ffa81a'], dark='#a04a00', w=8, R=8, streak=0)
    f.form(poly(spline([(290, 178), (290, 128), (324, 84), (352, 74), (342, 112), (352, 150), (340, 184)], steps=8)), ['#ff8a5a', '#e01a3a', '#7a0430'], dark='#3a0024', rim='#ffb04a', w=10, R=16)
    # the heart
    h = heart_mask(256, 268, 9.0)
    h = union(h, *[brush([(x, y), (x, y + q * 0.6), (x, y + q)], w, [1.6, 0.85, 0.7, 0.95]) for x, y, q, w in ((220, 366, 70, 20), (284, 372, 96, 25), (174, 322, 52, 17), (330, 326, 60, 19))])
    f.form(h, ['#ff9ab0', '#ff2a5a', '#d00a4a', '#7a0450'], dark='#3a0048', rim='#ffb04a', w=13, R=78, deep=0.62, tone=11, rimw=11)
    f.put(brush([(154, 266), (142, 222), (160, 184), (196, 166)], 22, [0.3, 0.9, 1, 0.5]), '#ffffff')
    f.put(ell(168, 288, 8, 11, -20), '#ffffff')
    f.put(both(shrunk(h, 6), brush([(280, 186), (308, 170), (334, 172)], 10)), '#ffd0dc', 0.9)
    # a stitched crack that will not open
    crack = [(256, 204), (240, 236), (266, 260), (244, 294), (262, 322), (251, 348)]
    f.put(brush(crack, 15, [0.7, 1, 1, 0.9, 0.6, 0.1], smooth=False), '#4a0030')
    f.put(brush([(x + 4, y + 2) for x, y in crack], 4, [0.7, 1, 1, 0.9, 0.6, 0.1], smooth=False), '#ff8aa8', 0.9)
    for x, y, d in ((248, 220, 24), (254, 249, -30), (255, 278, 30), (252, 309, -24)):
        q = brush(at([(x - 22, y), (x + 22, y)], d, x, y), 10, [1, 1], smooth=False)
        f.put(grown(q, 4), INK)
        f.put(q, ['#ffffff', '#ffe04a'])
    f.gleam(344, 230, 28)
    b = Art()
    s_ = splash(171, 256, 262, 196, 21, 1.38)
    b.form(s_, ['#5affff', '#1ab0ff', '#2a4af0'], dark='#0a0a6a', rim='#ffffff', w=7, R=16, ink='#0a0a40', tone=12)
    b.put(both(shrunk(s_, 8), dotfade(256, 262, 150, 260, 15)), '#d8ffff', 0.6)
    return wall(f, b, white='#ffffff', halo=('#4af4ff', '#ff3a7a'), angle=0, seed=171, drip=(180, 256, 330), length=(10, 26), fog='#ff5a9a', w1=6, w2=7)


def spray_swords():
    """Fire against ice: two swords at the moment they meet."""
    f = Art()

    def sword(a, kind):
        """Drawn standing at x = 256, turned by `a` degrees round the place where they cross."""
        long = lambda x, y: (x, y + (92 if y > 300 else 0))  # noqa: E731
        T = lambda p: at([long(x, y) for x, y in p], a, 256, 214, 0, 14, 0.94)  # noqa: E731
        hot = kind == 'fire'
        if hot:
            edge = [(218, 330), (216, 270), (194, 240), (218, 224), (212, 140), (188, 104), (218, 94), (216, 30), (200, -6), (230, -12), (256, -90), (284, -20), (306, 14), (292, 50), (296, 122), (320, 152), (294, 170), (298, 240), (318, 270), (296, 284), (294, 330)]
            blade = poly(T(edge))
            cols, dk, rim = ['#fff27a', '#ffa01e', '#f5301e', '#a80a3a'], '#4a0030', '#fff6a0'
        else:
            edge = [(218, 330), (212, 60), (228, -20), (256, -86), (284, -20), (300, 60), (294, 330)]
            blade = poly(T(edge))
            cols, dk, rim = ['#ffffff', '#a8f0ff', '#3aa8ff', '#2a4ae0'], '#0a0a6a', '#ff7ae8'
        f.form(blade, cols, dark=dk, rim=rim, w=13, R=17, deep=0.55, streak=0.8)
        f.dark(both(blade, poly(T([(256, -100), (256, 340), (340, 340), (340, -100)]))), '#ff7a6a' if hot else '#5a6af0', 0.6)
        core = poly(T([(249, 330), (247, 40), (256, -40), (265, 40), (263, 330)]))
        f.put(both(blade, grown(core, 4)), '#6a0a2a' if hot else '#1a2a9a')
        f.put(both(blade, core), ['#ffffff', '#fff27a'] if hot else ['#ffffff', '#8af4ff'])
        f.put(both(blade, brush(T([(230, 270), (228, 90), (244, -20)]), 9, [0.4, 1, 0.2])), '#ffffff', 0.9)
        if not hot:
            for y, s in ((40, 1), (100, -1), (276, -1), (150, 1)):        # facets of ice
                f.ink(T([(256 + s * 10, y), (256 + s * 40, y - 26)]), w=5, shape=[1, 0.6], inside=blade, colour='#ffffff', smooth=False)
        # grip, guard, pommel
        T = lambda p: at([(x, y + 92) for x, y in p], a, 256, 214, 0, 14, 0.94)  # noqa: E731
        grip = poly(T([(242, 338), (240, 392), (244, 442), (268, 442), (272, 392), (270, 338)]))
        f.form(grip, ['#7a2a3a', '#3a0a2a'] if hot else ['#3a4aa8', '#14145a'], dark='#0a0420', rim=rim, w=11, R=12)
        for y in (356, 376, 396, 416, 434):
            f.put(both(grip, brush(T([(236, y + 7), (276, y - 5)]), 8, [1, 1], smooth=False)), INK)
            f.put(both(grip, brush(T([(236, y + 4), (276, y - 8)]), 4.5, [1, 1], smooth=False)), '#ffc83a' if hot else '#c8f4ff')
        metal = GOLD if hot else ['#ffffff', '#d0dcff', '#7a8ad8', '#3a3a9a']
        if hot:
            guard = blob(T([(256, 312), (290, 318), (322, 304), (352, 268), (368, 268), (366, 304), (338, 342), (296, 352), (256, 356), (216, 352), (174, 342), (146, 304), (144, 268), (160, 268), (190, 304), (222, 318)]))
        else:
            guard = poly(T([(256, 306), (286, 318), (330, 306), (372, 318), (350, 334), (356, 356), (316, 346), (290, 356), (256, 364), (222, 356), (196, 346), (156, 356), (162, 334), (140, 318), (182, 306), (226, 318)]))
        f.form(guard, metal, dark='#7a1a14' if hot else '#1a1050', rim='#ff9ad8', w=12, R=17, deep=0.6)
        x, y = T([(256, 335)])[0]
        f.form(poly(at([(x, y - 21), (x + 17, y), (x, y + 21), (x - 17, y)], a, x, y)), ['#ffffff', '#ff3a5a', '#a00040'] if hot else ['#ffffff', '#2ae8ff', '#0a6ad0'], dark='#2a0040', w=6, R=12, streak=0)
        x, y = T([(256, 460)])[0]
        f.form(ell(x, y, 23), metal, dark='#7a1a14' if hot else '#1a1050', rim='#ff9ad8', w=11, R=18)
        f.form(ell(x, y, 10), ['#ff9ab0', '#e01a4a'] if hot else ['#c8ffff', '#1ab0f0'], dark='#2a0040', w=5, R=8, streak=0)
        return T
    sword(44, 'ice')
    sword(-44, 'fire')
    # the flash where they meet
    f.put(both(soft(ell(256, 228, 44), 16), f.a), '#fff6c0', 0.95)
    f.form(star(256, 228, 82, 21, 9, rot=-90, jitter=0.4, seed=5), ['#fff27a', '#ffb01a', '#ff6a14'], dark='#c81a1a', w=9, R=16, streak=0, deep=0.3)
    f.put(star(256, 228, 58, 17, 9, rot=-90, jitter=0.4, seed=5), '#fffbd0')
    f.put(star(256, 228, 30, 12, 7, rot=-60), '#ffffff')
    for a, r in ((-90, 120), (-72, 96), (-108, 100), (90, 116), (70, 98), (110, 98), (0, 116), (180, 116)):
        q = math.radians(a)
        x, y = 256 + math.cos(q) * r, 228 + math.sin(q) * r
        f.form(poly(at([(x - 16, y), (x, y - 5), (x + 20, y), (x, y + 5)], a, x, y)), ['#ffffff', '#ffd02a'], w=6, R=6, streak=0)
    b = Art()
    # one half burns, one half is frozen
    s_ = splash(172, 256, 262, 204, 21, 1.24)
    left = (XX - 256 + 20 * np.sin(YY / 24.0) < 0).astype(np.float32)
    b.form(s_, ['#ffb01e', '#ff4a1e', '#c80a3a', '#6a0440'], dark='#3a0030', rim='#fff27a', w=7, R=16, ink='#1a0630', tone=12)
    lay = Art()
    lay.form(s_, ['#8affff', '#2ab0ff', '#2a4af0', '#1a1a9a'], dark='#0a0a50', rim='#ffffff', w=0, R=16, tone=12)
    b.put(both(s_, left), lay.c)
    b.put(both(both(shrunk(s_, 8), dotfade(256, 256, 130, 260, 15)), left), '#d8ffff', 0.6)
    b.put(both(both(shrunk(s_, 8), dotfade(256, 256, 130, 260, 15)), 1 - left), '#ffe07a', 0.6)
    b.put(both(s_, minus(left, shift(left, -7, 0))), '#ffffff')
    return wall(f, b, white='#ffffff', halo=('#4af4ff', '#ffb01a'), angle=0, seed=172, drip=(120, 196, 320, 396), length=(8, 26), fog='#ff8a4a', w1=6, w2=7)


def spray_bigwave():
    """The great wave, its claws over a sun going down."""
    f = Art()
    ink = '#0a0a40'
    # bands of water that follow the curl from its back to its hollow
    back = spline([(540, 500), (530, 330), (492, 180), (414, 84), (306, 44), (204, 76), (138, 158), (122, 214)], closed=False, steps=12)
    hollow = spline([(20, 500), (110, 482), (196, 446), (252, 388), (278, 316), (262, 244), (208, 212), (150, 236)], closed=False, steps=12)
    lerp = lambda k: [(a[0] * (1 - k) + b[0] * k, a[1] * (1 - k) + b[1] * k) for a, b in zip(back, hollow)]  # noqa: E731
    whole = union(poly(back + hollow[::-1]), poly([(20, 500), (540, 500), (300, 440)]))
    whole = both(whole, 1 - box(-70, 486, 700, 200))
    f.form(whole, ['#5ae0ff', '#1a7af0', '#1a2ab8', '#120a6a'], dark='#0a0440', rim='#ff7ae8', w=13, R=40, ink=ink, deep=0.55, streak=0)
    cols = ['#8af8ff', None, '#c8ffff', None, '#3ac8ff', None, '#ffffff', None, '#2a9aff', None, '#8af0ff']
    for i, c in enumerate(cols):
        if c:
            k0 = 0.05 + i * 0.086
            band = poly(lerp(k0) + lerp(k0 + 0.052 + 0.014 * (i % 4 == 2))[::-1])
            f.put(both(shrunk(whole, 4), band), c, 0.95)
    f.dark(both(whole, soft(poly(lerp(0.80) + lerp(1.05)[::-1]), 8)), '#2a2aa8', 0.75)
    f.dark(both(whole, step(360, 500, YY)), '#4a4ad0', 0.55)
    f.put(both(shrunk(whole, 6), both(dotfade(420, 420, 30, 190, 13), box(300, 250, 270, 240))), '#8af0ff', 0.5)
    # claws of foam along the lip
    rnd = np.random.RandomState(8)

    def claw(x, y, deg, q):
        """A crooked finger of foam with two smaller ones."""
        for d, l, w in ((26, 0.72, 0.62), (-24, 0.66, 0.56), (0, 1.0, 0.8)):
            a = math.radians(deg + d)
            ux, uy = math.cos(a), math.sin(a)
            pts = [(x, y), (x + ux * q * l * 0.5 + uy * q * 0.10, y + uy * q * l * 0.5 - ux * q * 0.10), (x + ux * q * l * 0.9, y + uy * q * l * 0.9), (x + ux * q * l * 1.06 - uy * q * 0.22, y + uy * q * l * 1.06 + ux * q * 0.22)]
            f.form(brush(pts, q * w, [1, 0.86, 0.6, 0.34, 0.12]), ['#ffffff', '#f0fbff', '#a8dcf8'], dark='#1a3aa0', w=8, R=q * 0.2, ink=ink, streak=0)
    lip = spline([(150, 240), (116, 214), (124, 158), (170, 96), (244, 56), (320, 44), (398, 72), (458, 128), (500, 200)], closed=False, steps=12)
    for i in range(15):
        t = 0.96 - i * 0.066
        x, y, ux, uy = along(lip, t)
        claw(x, y, math.degrees(math.atan2(-uy, -ux)) + (62 if t > 0.12 else 30) + rnd.rand() * 14, 40 + 22 * (1 - abs(t - 0.35)) + rnd.rand() * 8)
    for x, y, d, q in ((226, 214, 118, 44), (188, 214, 128, 50), (150, 232, 140, 54), (258, 238, 104, 34)):      # and under it, into the hollow
        claw(x, y, d, q)
    puffs = [(along(lip, t)[0] + 6, along(lip, t)[1] + 8, 17 + 7 * math.sin(t * 40)) for t in np.linspace(0.04, 0.97, 21)]
    crest = cloud(puffs + [(176, 210, 20), (210, 204, 17), (240, 216, 14)])
    f.form(crest, ['#ffffff', '#f4fdff', '#b8e4fa'], dark='#1a3aa0', w=0, R=16, streak=0, deep=0.45)
    for x, y, r in puffs[::2]:
        f.ink([(x - r * 0.5, y + r * 0.2), (x, y + r * 0.62), (x + r * 0.6, y + r * 0.2)], w=5, colour='#5aa8e8')
    # the foot of the wave
    foot = cloud([(10, 470, 30), (52, 452, 30), (98, 464, 32), (146, 456, 30), (196, 468, 32), (244, 458, 28), (292, 470, 30), (342, 462, 30), (392, 470, 30), (440, 460, 30), (486, 470, 30), (524, 460, 26), (260, 486, 40), (120, 486, 40), (400, 486, 40)])
    f.form(foot, ['#ffffff', '#e8faff', '#8ad0f8'], dark='#1a3aa0', rim='#ff9ae8', w=11, R=26, ink=ink, deep=0.5)
    for x, y, r in ((52, 456, 15), (146, 462, 14), (244, 464, 13), (342, 468, 14), (440, 466, 14)):
        f.ink([(x - r, y), (x - r * 0.2, y + r * 0.9), (x + r, y + r * 0.2)], w=6, colour='#5aa8e8')
    for x, y, r in ((90, 300, 9), (64, 330, 6), (112, 336, 7), (76, 276, 6), (132, 308, 5), (46, 366, 8), (92, 370, 6), (150, 350, 6), (60, 190, 8), (76, 150, 6), (104, 100, 8), (150, 46, 7), (214, 20, 8), (40, 240, 6)):
        f.form(ell(x, y, r), ['#ffffff', '#8ae0ff'], dark='#1a3aa0', w=5, R=r, ink=ink, streak=0)
    b = Art()
    sun = ell(196, 232, 206)
    b.form(sun, ['#fff27a', '#ffb01e', '#ff5a2a', '#e0145a'], dark='#7a0a5a', rim='#ffffff', w=11, R=40, ink='#3a0430', deep=0.35, tone=12)
    for y, h_ in ((250, 6), (278, 8), (308, 11), (342, 14), (380, 17)):
        b.put(both(sun, box(-40, y, 480, h_, 4)), '#a80a5a', 0.75)
    b.put(both(shrunk(sun, 5), dotfade(196, 100, 40, 220, 15)), '#fffbc0', 0.6)
    return wall(f, b, white='#ffffff', halo=('#ff5ad0', '#8a2aff'), seed=173, drip=(80, 190, 300, 420), length=(8, 26), fog='#3ab0ff', w1=6, w2=7)


def cube(f, x, y, r, cols=('#fff2b0', '#ffa63a', '#d8501a'), ink=INK, line=6):
    """A small voxel that flew off: its top, its left and its right side."""
    c, h = r * 0.88, r * 0.5
    top, left, right = [(x, y - r), (x + c, y - h), (x, y), (x - c, y - h)], [(x - c, y - h), (x, y), (x, y + r), (x - c, y + h)], [(x + c, y - h), (x, y), (x, y + r), (x + c, y + h)]
    f.put(grown(union(poly(top), poly(left), poly(right)), line), ink)
    for q, col in ((top, cols[0]), (left, cols[1]), (right, cols[2])):
        f.put(grown(poly(q), 0.6), col)
    f.ink([(x - c * 0.8, y - h * 0.9), (x, y - h * 0.1)], w=3.5, shape=[0.6, 1], colour='#ffffff', smooth=False)


def spray_hammer():
    """Our own hammer, just as it struck."""
    f = Art()
    # the planes of the mark, each painted as one piece
    shapes = [q for q in G.gen_logo._shapes() if q[2]]
    x0, y0, x1, y1 = G.gen_logo._box(shapes)
    k = 452 / max(x1 - x0, y1 - y0)
    T = lambda p: [(256 + (x - (x0 + x1) / 2) * k, 252 + (y - (y0 + y1) / 2) * k) for x, y in p]  # noqa: E731
    # which plane one sees at each place: the mark is drawn from the back to the front
    fills = sorted({q[1] for q in shapes})
    seen = G.Image.new('L', (N, N), 0)
    pen = G.ImageDraw.Draw(seen)
    for pts, fill, *_ in shapes:
        p = [((x + OFF) * K, (y + OFF) * K) for x, y in T(pts)]
        pen.polygon(p, fill=fills.index(fill) + 1)
        pen.line(p + [p[0]], fill=fills.index(fill) + 1, width=2)
    seen = np.asarray(seen)
    whole = (seen > 0).astype(np.float32)
    f.put(grown(whole, 14), INK)
    parts = []
    for i, c in enumerate(fills):
        lab, n = ndi.label(seen == i + 1)
        for j in range(1, n + 1):
            m = (lab == j).astype(np.float32)
            if m.sum() < 60 * K * K:
                continue
            base = rgb(c)
            hi, lo = np.clip(base * 1.06 + 0.10, 0, 1), np.clip(base * np.array([0.94, 0.74, 0.62], dtype=np.float32), 0, 1)
            h = lambda v: '#%02x%02x%02x' % tuple(int(round(float(q) * 255)) for q in v)  # noqa: E731
            f.form(m, [h(hi), h(base), h(lo)], dark='#6a0a3a', w=0, R=13, deep=0.35, streak=1.2, angle=60, bend=0.3)
            parts.append((m, base))
    for m, base in parts:       # the edges between the planes
        f.put(both(minus(m, shrunk(m, 2.2)), shrunk(whole, 2)), '#4a0e14', 0.9)
    big = sorted(parts, key=lambda q: -q[0].sum())
    for m, base in big[:6]:     # a few cuts of steel and the light across it
        if base[0] > 0.8 and base[1] > 0.5:
            f.put(both(shrunk(m, 5), (np.abs(np.mod(XX * 0.8 + YY * 0.6, 150) - 40) < 9).astype(np.float32)), '#ffffff', 0.5)
            f.put(both(shrunk(m, 5), (np.abs(np.mod(XX * 0.8 + YY * 0.6, 150) - 60) < 3.5).astype(np.float32)), '#ffffff', 0.5)
        elif base[0] > 0.8:
            f.put(both(shrunk(m, 3), dotfade(410, 330, 10, 130, 12)), '#7a0a2a', 0.55)
    # the far side catches a light of another colour
    side = both(shrunk(whole, 1.5), minus(whole, shift(whole, -6, -5)))
    f.put(side, '#ff8af0', 0.8)
    f.gleam(170, 46, 40, ink=INK)
    f.gleam(428, 216, 34, ink=INK)
    for x, y, r in ((70, 150, 24), (40, 236, 15), (112, 60, 14), (420, 398, 26), (470, 320, 16), (372, 450, 14), (446, 92, 22), (388, 40, 13)):
        cube(f, x, y, r)
    for pts, w, sd in (([(396, 110), (440, 60), (430, 40), (500, -4)], 20, 3), ([(250, 356), (276, 410), (262, 440), (296, 506)], 20, 4), ([(96, 196), (52, 186), (40, 204), (-6, 180)], 18, 5)):
        zap(f, pts, w, INK, ('#ffffff', '#fff27a', '#ffb01a'), 6, seed=sd, rough=0.5)
    b = Art()
    s_ = splash(203, 262, 250, 208, 21, 1.30)
    b.form(s_, ['#9a6aff', '#5a22e0', '#1a0a80'], dark='#0a0040', rim='#4af4ff', w=7, R=16, ink='#0e0436', tone=12)
    b.put(both(shrunk(s_, 8), dotfade(262, 250, 120, 260, 15)), '#c8a8ff', 0.6)
    return wall(f, b, white='#fff7e6', halo=('#ffd02a', '#ff5a1a'), seed=203, drip=(80, 130, 300, 360), length=(10, 34), fog='#ff8a2a', w1=6, w2=8)


# ───────────── the first pictures in the new light ─────────────

class Relit(Art):
    """Takes the strokes the first pictures were painted with (gen_sprays.Paint.shape) and paints them as rounded parts."""
    glow = None

    def shape(self, m, colour, ink=INK, w=9, shade=None, amt=0.34, by=(9, 11), shine=0.55, rim=7, tone=None, angle=90):
        if amt <= 0 and shine <= 0:
            if w > 0:
                self.put(grown(m, w), ink)
            return self.put(m, colour)
        d = max(by)
        self.form(m, colour if not isinstance(colour, str) else [colour, colour], dark=shade or '#7a1450', rim=self.glow if d > 8 and w >= 7 else None, w=w, R=min(80, 18 + d * 3.4), angle=angle, ink=ink, deep=0.36 + amt * 0.5,
                  streak=min(1, shine * 1.4), tone=tone or 0)
        return self


# id: the light from behind, the second outline from – to, the splash behind it (None: the picture has something there)
RELIT = {
    'spray_gg': ('#fff27a', ('#ffe03a', '#ff7a1a'), None),
    'spray_skull': ('#4af4ff', ('#ff5ad0', '#7a2aff'), ('#ff7ad8', '#d81a9a', '#5a0a8a')),
    'spray_bolt': ('#ff9ad8', ('#ff5ad0', '#8a2aff'), None),
    'spray_ghost': ('#ff8ae8', ('#b06aff', '#4a3aff'), ('#6affea', '#1ab8d8', '#1a4ac0')),
    'spray_alien': ('#fff27a', ('#c86aff', '#5a2aff'), None),
    'spray_rocket': ('#ff8ad8', ('#4af4ff', '#3a5aff'), ('#a06aff', '#5a22d8', '#1a0a80')),
    'spray_pizza': ('#ff9ad8', ('#ff5a9a', '#a82aff'), ('#6affea', '#1ab0e0', '#1a3ac0')),
    'spray_rose': ('#ffb04a', ('#4af4d8', '#1a8aff'), None),
    'spray_eye': ('#ffb04a', ('#4affd8', '#1a9aff'), ('#ffe86a', '#ff8a1a', '#d81a5a')),
    'spray_wolf': ('#8af4ff', ('#5ab0ff', '#4a2aff'), None),
    'spray_kitty': ('#fff27a', ('#fff04a', '#ff8a1a'), ('#6af4ff', '#1a9af0', '#2a2ac0')),
    'spray_duck': ('#ff8ad8', ('#ff5ab0', '#a82aff'), ('#5affd8', '#12b8b8', '#0a5aa0')),
    'spray_lol': ('#ffffff', ('#ff5ad8', '#8a2aff'), None),
    'spray_rip': ('#5af4ff', ('#a86aff', '#4a1ad8'), ('#8aff9a', '#1ab87a', '#0a4a6a')),
    'spray_boom': ('#ffffff', ('#4af0ff', '#2a5aff'), None),
}


def relit(sid):
    """One of the first pictures, its own strokes and shapes, painted with the light of this file."""
    glow, halo, behind = RELIT[sid]

    def finish(front, back=None, white='#ffffff', fog=None, seed=1, drip=(), length=(26, 70), **_):
        if back is None and behind:
            back = Art()
            s_ = splash(seed + 200, 256, 262, 186, 21, 1.27)
            back.form(s_, list(behind), dark='#1a0050', rim='#ffffff', w=7, R=16, ink='#140630', tone=12)
            back.put(both(shrunk(s_, 8), dotfade(256, 262, 140, 262, 15)), '#ffffff', 0.4)
        return wall(front, back, white=white, halo=halo, seed=seed, drip=drip, length=(length[0] * 0.5, length[1] * 0.7), fog=fog or behind and behind[1] or halo[0], w1=6, w2=8)
    new = {'Paint': type('Lit', (Relit,), {'glow': glow}), 'finish': finish, 'grown': grown, 'shrunk': shrunk, 'soft': soft}
    old = {k: getattr(G, k) for k in new}
    try:
        for k, v in new.items():
            setattr(G, k, v)
        return getattr(G, sid)()
    finally:
        for k, v in old.items():
            setattr(G, k, v)


def __getattr__(name):
    if name in RELIT:
        return lambda: relit(name)
    raise AttributeError(name)
