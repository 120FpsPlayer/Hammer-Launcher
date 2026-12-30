"""The capes made anew (30 December): six still ones round the logo's hammer, seven moving ones that were flat before and twelve
new moving ones – each a scene of its own with a frame that suits it.

    python3 tools/gen_capes3.py out.png [frames] [ids…]      only to look at them (gen_capes.py / gen_cosmetics.py write the files)

A scene is painted in units (the outside of a cape is 10 × 16) four times finer than it is kept, as light that may be brighter than
white; at the end what is too bright blooms, and the picture is brought down and sharpened. Everything that stands still is painted
once: a scene is a function that prepares it and hands back paint(cv, t), t = 0 … 1 round the loop. All motion runs over whole
periods, so the last frame meets the first."""
import functools
import math
import sys

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi

sys.dont_write_bytecode = True

F = np.float32
TAU = math.tau
W, H = 10, 16                       # units of the outside face
OVER = 4                            # painted so many times finer than kept
STILL_S, MOVE_S = 8, 8              # texture pixels a unit: 512 × 256, a moving one that much a frame (as the seasons' capes)
FRAMES, FPS = 24, 12


# ───────────────────────────── colours ─────────────────────────────
def hx(c):
    return np.array([int(c[i:i + 2], 16) for i in (1, 3, 5)], F) / 255 if isinstance(c, str) else np.asarray(c, F)


def lut(*cols):
    """A material: its colours from the darkest to the brightest, 256 steps."""
    a = np.array([hx(c) for c in cols])
    return np.stack([np.interp(np.linspace(0, len(a) - 1, 256), range(len(a)), a[:, i]) for i in range(3)], -1).astype(F)


def pick(mat, v):
    return mat[np.clip(np.asarray(v) * 255, 0, 255).astype(np.uint8)]


GOLD = lut('#2a1002', '#5e2c04', '#9c560a', '#d68c16', '#f8bf34', '#ffe27a', '#fffbd8')
OLDGOLD = lut('#1e1204', '#4a300c', '#80581a', '#b8872e', '#dcb458', '#f6de9a', '#fffbe6')
BRONZE = lut('#160a06', '#3a1c0e', '#6e3a1a', '#a4602c', '#d08e4a', '#f0c080', '#fff0d0')
SILVER = lut('#121626', '#2e3854', '#5a6a8e', '#90a4c6', '#c4d4ec', '#ecf4ff', '#ffffff')
IRON = lut('#08070a', '#141217', '#242128', '#39343e', '#544d5a', '#7d7484', '#b6adb8')
STEEL = lut('#07080c', '#12151d', '#212632', '#363d4c', '#566072', '#8894a8', '#ccd6e4')
ICE = lut('#0a2a5c', '#165090', '#2e84c4', '#62b8e8', '#a4e0fa', '#dcf6ff', '#ffffff')
FIRE = lut('#120202', '#4a0804', '#98180a', '#e0400a', '#ff7a14', '#ffb636', '#ffe88a', '#fffdf0')
WOOD = lut('#120804', '#2a140a', '#4a2614', '#6e3c20', '#965a32', '#c08450', '#e8b884')
RUBY = lut('#2a0006', '#66000e', '#b0041c', '#ee2038', '#ff6a70', '#ffd0cc')
EMERALD = lut('#00201a', '#005238', '#04945a', '#22d47e', '#86ffb8', '#e6fff0')
SAPPHIRE = lut('#040a3a', '#0c2284', '#1a50d4', '#3a92ff', '#8cd0ff', '#e6f8ff')
AMETHYST = lut('#1a0436', '#46108a', '#7e2ad0', '#b45cff', '#dca6ff', '#faecff')
AMBER = lut('#3a0e00', '#8a3000', '#dc6a00', '#ffa81e', '#ffd86a', '#fff8d8')


# ───────────────────────────── the canvas ─────────────────────────────
def smooth(v):
    v = np.clip(v, 0, 1)
    return v * v * (3 - 2 * v)


def step(a, b, v):
    """0 before a, 1 after b, soft between."""
    return smooth((v - a) / (b - a))


@functools.lru_cache(maxsize=64)
def tile(seed, cells, octaves=4, size=256, ridged=False):
    """Soft noise that closes at its edges, 0 … 1 round 0.5."""
    r = np.random.RandomState(seed)
    out, amp, tot = np.zeros((size, size), F), 1.0, 0.0
    u = np.arange(size) / size
    for _ in range(octaves):
        g = r.uniform(0, 1, (cells, cells)).astype(F)
        i = np.floor(u * cells).astype(int)
        f = smooth(u * cells - i).astype(F)
        j = (i + 1) % cells
        a = g[i][:, i] * (1 - f) + g[i][:, j] * f
        b = g[j][:, i] * (1 - f) + g[j][:, j] * f
        n = a * (1 - f[:, None]) + b * f[:, None]
        out += amp * (1 - np.abs(2 * n - 1) if ridged else n)
        tot += amp
        amp *= 0.5
        cells *= 2
        if cells > size:
            break
    out /= tot
    return np.clip((out - out.mean()) / (out.std() + 1e-6) * 0.2 + 0.5, 0, 1).astype(F)


def samp(tex, u, v):
    """A tile read at (u, v) – both in whole tiles, it goes on for ever."""
    n = tex.shape[0]
    x, y = np.asarray(u, F) * n, np.asarray(v, F) * n
    ix, iy = np.floor(x).astype(np.int32), np.floor(y).astype(np.int32)
    fx, fy = x - ix, y - iy
    ix &= n - 1
    iy &= n - 1
    jx, jy = (ix + 1) & (n - 1), (iy + 1) & (n - 1)
    return (tex[iy, ix] * (1 - fx) + tex[iy, jx] * fx) * (1 - fy) + (tex[jy, ix] * (1 - fx) + tex[jy, jx] * fx) * fy


def flow(tex, u, v, du, dv, t, turns=1):
    """A tile carried along by (du, dv) slowly and without end: two copies, each let go before it has gone too far."""
    out, norm = 0.0, 0.0
    for q in (0, 1):
        s = (t * turns + q * 0.5) % 1
        w = 1 - abs(2 * s - 1)
        out = out + w * (samp(tex, u - du * (s - 0.5) + q * 0.37, v - dv * (s - 0.5) + q * 0.61) - 0.5)
        norm += w * w
    return np.clip(out / math.sqrt(norm) + 0.5, 0, 1)


def spline(pts, n=8, closed=False):
    """A smooth line through the points."""
    p = [np.asarray(q, float) for q in pts]
    p = [p[-1], *p, p[0], p[1]] if closed else [2 * p[0] - p[1], *p, 2 * p[-1] - p[-2]]
    out = []
    for i in range(1, len(p) - 2):
        a, b, c, d = p[i - 1:i + 3]
        for s in range(n):
            t = s / n
            out.append(tuple(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)))
    if not closed:
        out.append(tuple(p[-2]))
    return out


def turn(pts, deg, cx=0.0, cy=0.0, s=1.0, dx=0.0, dy=0.0, flip=1):
    c, q = math.cos(math.radians(deg)) * s, math.sin(math.radians(deg)) * s
    return [(cx + dx + ((x - cx) * c - (y - cy) * q) * flip, cy + dy + (x - cx) * q + (y - cy) * c) for x, y in pts]


def at(pts, cx, cy, s=1.0, flip=1, deg=0.0):
    """A shape drawn round (0, 0) put where it belongs."""
    c, q = math.cos(math.radians(deg)) * s, math.sin(math.radians(deg)) * s
    return [(cx + (x * c - y * q) * flip, cy + x * q + y * c) for x, y in pts]


class Cv:
    """The picture: `c` is light (1 = white, more is allowed)."""

    def __init__(self, k, w=W, h=H):
        self.k, self.w, self.h = k, w, h
        self.W, self.H = round(w * k), round(h * k)
        yy, xx = np.mgrid[0:self.H, 0:self.W].astype(F)
        self.x, self.y = (xx + 0.5) / k, (yy + 0.5) / k
        self.c = np.zeros((self.H, self.W, 3), F)

    def new(self):
        """An empty picture of the same size (the grids are shared)."""
        o = object.__new__(Cv)
        o.__dict__.update(self.__dict__)
        o.c = np.zeros_like(self.c)
        return o

    # ── masks 0 … 1 ──
    def _draw(self, fn):
        im = Image.new('L', (self.W, self.H), 0)
        fn(ImageDraw.Draw(im), self.k)
        return np.asarray(im, F) / 255

    def poly(self, *shapes):
        k = self.k
        return self._draw(lambda d, _: [d.polygon([(x * k, y * k) for x, y in s], fill=255) for s in shapes])

    def dots(self, spots):
        """[(x, y, r[, brightness 0 … 1])…]"""
        def go(d, k):
            for s in spots:
                x, y, r = s[0] * k, s[1] * k, s[2] * k
                d.ellipse((x - r, y - r, x + r, y + r), fill=int(255 * (s[3] if len(s) > 3 else 1)))
        return self._draw(go)

    def stroke(self, pts, w0, w1=None, *more):
        """A line w0 wide at its start and w1 at its end; `more`: further lines, each (pts, w0, w1)."""
        def go(d, k):
            for p, a, b in ((pts, w0, w0 if w1 is None else w1), *more):
                n = len(p)
                for i in range(n - 1):
                    (x0, y0), (x1, y1) = p[i], p[i + 1]
                    ra, rb = (a + (b - a) * i / (n - 1)) * k / 2, (a + (b - a) * (i + 1) / (n - 1)) * k / 2
                    x0, y0, x1, y1 = x0 * k, y0 * k, x1 * k, y1 * k
                    ln = math.hypot(x1 - x0, y1 - y0) or 1
                    nx, ny = -(y1 - y0) / ln, (x1 - x0) / ln
                    d.polygon([(x0 + nx * ra, y0 + ny * ra), (x1 + nx * rb, y1 + ny * rb), (x1 - nx * rb, y1 - ny * rb), (x0 - nx * ra, y0 - ny * ra)], fill=255)
                    if rb > 0.8:
                        d.ellipse((x1 - rb, y1 - rb, x1 + rb, y1 + rb), fill=255)
                r = a * k / 2
                x, y = p[0][0] * k, p[0][1] * k
                d.ellipse((x - r, y - r, x + r, y + r), fill=255)
        return self._draw(go)

    def ell(self, cx, cy, rx, ry=None, deg=0.0):
        ry = rx if ry is None else ry
        x, y = self.x - cx, self.y - cy
        if deg:
            c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg))
            x, y = x * c + y * s, y * c - x * s
        return np.clip((1 - np.hypot(x / rx, y / ry)) * min(rx, ry) * self.k + 0.5, 0, 1)

    def ring(self, cx, cy, r, w):
        return np.clip((w / 2 - np.abs(np.hypot(self.x - cx, self.y - cy) - r)) * self.k + 0.5, 0, 1)

    def rect(self, x0, y0, x1, y1):
        k = self.k
        return np.clip(np.minimum(self.x - x0, x1 - self.x) * k + 0.5, 0, 1) * np.clip(np.minimum(self.y - y0, y1 - self.y) * k + 0.5, 0, 1)

    def under(self, pts):
        """Everything below a line that runs from the left to the right."""
        p = np.asarray(pts, float)
        return np.clip((self.y - np.interp(self.x[0], p[:, 0], p[:, 1])[None].astype(F)) * self.k + 0.5, 0, 1)

    # ── fields ──
    def blur(self, m, r):
        """Blurred over r units – a wide one is worked out on a smaller picture."""
        s = r * self.k
        f = max(1, int(s / 2.5))
        if f == 1:
            return ndi.gaussian_filter(m, s if m.ndim == 2 else (s, s, 0), truncate=2.6)
        h, w = m.shape[0] // f, m.shape[1] // f
        q = m[:h * f, :w * f].reshape(h, f, w, f, -1).mean((1, 3))
        q = np.pad(q, ((1, 1), (1, 1), (0, 0)), mode='edge')
        q = ndi.gaussian_filter(q, (s / f, s / f, 0), truncate=2.6, mode='nearest')
        yy, xx = (np.arange(m.shape[0]) + 0.5) / f + 0.5, (np.arange(m.shape[1]) + 0.5) / f + 0.5
        iy, ix = np.clip(yy.astype(int), 0, h), np.clip(xx.astype(int), 0, w)
        fy, fx = np.clip(yy - iy, 0, 1).astype(F)[:, None, None], np.clip(xx - ix, 0, 1).astype(F)[None, :, None]
        out = (q[iy][:, ix] * (1 - fx) + q[iy][:, ix + 1] * fx) * (1 - fy) + (q[iy + 1][:, ix] * (1 - fx) + q[iy + 1][:, ix + 1] * fx) * fy
        return out[..., 0] if m.ndim == 2 else out

    def shift(self, m, dx, dy):
        a, b = round(dx * self.k), round(dy * self.k)
        out = np.zeros_like(m)
        hh, ww = m.shape[:2]
        out[max(0, b):hh + min(0, b), max(0, a):ww + min(0, a)] = m[max(0, -b):hh + min(0, -b), max(0, -a):ww + min(0, -a)]
        return out

    def deep(self, m):
        """How deep inside a mask a pixel lies, in units; the picture's own edges do not count."""
        q = np.pad(m > 0.5, 2 * self.k, mode='edge')
        p = 2 * self.k
        return (ndi.distance_transform_edt(q)[p:-p, p:-p] / self.k).astype(F)

    def form(self, m, w=0.4, soft=0.05, light=(-0.55, -0.83), power=1.0):
        """A mask as something raised, its edge w wide: how much each pixel is turned to the light, about −1 … 1."""
        d = np.clip(self.deep(m) / w, 0, 1)
        h = ndi.gaussian_filter(np.sin(d * math.pi / 2) ** power * w, max(0.5, soft * self.k))
        gy, gx = np.gradient(h, 1 / self.k)
        return (gx * light[0] + gy * light[1]).astype(F)

    def rim(self, m, dx, dy, w=0.12):
        """The edge of a dark shape that a light behind it catches: the light comes from (dx, dy)."""
        ln = math.hypot(dx, dy) or 1
        return m * np.clip(1 - self.blur(self.shift(m, -dx / ln * w, -dy / ln * w), w * 0.4) * 1.0, 0, 1)

    def fbm(self, seed, cell, dx=0.0, dy=0.0, octaves=4, sx=1.0, sy=1.0, ridged=False, cells=4):
        """Soft noise, `cell` units a lump."""
        s = 1 / (cell * cells)
        return samp(tile(seed, cells, octaves, ridged=ridged), self.x * s / sx + dx, self.y * s / sy + dy)

    # ── paint ──
    def over(self, m, col, a=1.0):
        col = hx(col) if isinstance(col, str) else np.asarray(col, F)
        self.c += (col - self.c) * (np.asarray(m, F) * a)[..., None]
        return self

    def mat(self, m, mat, v, a=1.0):
        return self.over(m, pick(mat, np.broadcast_to(v, m.shape)), a)

    def add(self, f, col, k=1.0):
        """Light laid over what is there."""
        self.c += (np.asarray(f, F) * k)[..., None] * (hx(col) if isinstance(col, str) else np.asarray(col, F))
        return self

    def dark(self, m, k=0.5, col='#000000'):
        """A shadow: what is under it goes towards `col`."""
        self.c *= 1 - (np.asarray(m, F) * k)[..., None] * (1 - hx(col))
        return self

    def sky(self, *stops):
        y = self.y / self.h
        self.c[:] = np.stack([np.interp(y[:, 0], [s[0] for s in stops], [hx(s[1])[i] for s in stops]) for i in range(3)], -1).astype(F)[:, None]
        return self

    def glow(self, x, y, r, col, k=1.0, power=2.0, ry=None):
        """A round light, brightest in its middle."""
        kk, ry = self.k, r if ry is None else ry
        x0, x1 = max(0, int((x - r) * kk)), min(self.W, int((x + r) * kk) + 1)
        y0, y1 = max(0, int((y - ry) * kk)), min(self.H, int((y + ry) * kk) + 1)
        if x1 <= x0 or y1 <= y0:
            return self
        s = (slice(y0, y1), slice(x0, x1))
        v = np.clip(1 - np.hypot((self.x[s] - x) / r, (self.y[s] - y) / ry), 0, 1) ** power * k
        self.c[s] += v[..., None] * (hx(col) if isinstance(col, str) else np.asarray(col, F))
        return self

    def spark(self, x, y, r, col, k=1.0, thin=0.07, deg=0.0):
        """A four-pointed star of light."""
        kk = self.k
        x0, x1 = max(0, int((x - r) * kk)), min(self.W, int((x + r) * kk) + 1)
        y0, y1 = max(0, int((y - r) * kk)), min(self.H, int((y + r) * kk) + 1)
        if x1 <= x0 or y1 <= y0:
            return self
        s = (slice(y0, y1), slice(x0, x1))
        dx, dy = self.x[s] - x, self.y[s] - y
        if deg:
            c, q = math.cos(math.radians(deg)), math.sin(math.radians(deg))
            dx, dy = dx * c + dy * q, dy * c - dx * q
        ax, ay = np.abs(dx) / r, np.abs(dy) / r
        v = np.clip(1 - ax, 0, 1) ** 1.6 * np.exp(-(ay / thin) ** 2) + np.clip(1 - ay, 0, 1) ** 1.6 * np.exp(-(ax / thin) ** 2) + 0.7 * np.exp(-(dx * dx + dy * dy) / (r * r * 0.03))
        self.c[s] += (v * k)[..., None] * (hx(col) if isinstance(col, str) else np.asarray(col, F))
        return self

    def specks(self, spots, col, k=1.0, halo=0.0):
        """Many points of one colour at once, each perhaps with a soft light round it."""
        m = self.dots(spots)
        self.add(m, col, k)
        if halo:
            self.add(self.blur(m, 0.14), col, k * halo)
        return self

    def lay(self, layer):
        """A finished layer (rgb already times its alpha, alpha) laid on."""
        rgb, a = layer
        self.c = self.c * (1 - a[..., None]) + rgb
        return self


def layer(cv, fn):
    """What fn(picture, mask-keeper) paints as a layer to be laid on later: fn(q, put) with put(mask) for everything it covers."""
    q = cv.new()
    q.alpha = np.zeros((cv.H, cv.W), F)

    def cover(m, a=1.0):
        q.alpha = q.alpha + np.asarray(m, F) * a * (1 - q.alpha)
        return m
    fn(q, cover)
    return q.c * q.alpha[..., None], q.alpha


def finish(cv, bloom=0.55):
    """Bright light blooms and turns to white → 0 … 1, still as fine as it was painted."""
    c = cv.c
    if bloom:
        hot = np.clip(c - 0.78, 0, 1.6)
        c = c + cv.blur(hot, 0.16) * bloom * 0.9 + cv.blur(hot, 0.55) * bloom
    c = np.maximum(c, 0)
    c = c + np.clip(c - 1, 0, 3).mean(-1, keepdims=True) * 0.7
    return np.where(c > 0.8, 0.8 + 0.2 * np.tanh((c - 0.8) / 0.2), c)


def small(c, w, h, sharp=0.55):
    """Brought down to w × h pixels and sharpened → 0 … 255."""
    if c.shape[0] % h == 0 and c.shape[1] % w == 0:
        c = c.reshape(h, c.shape[0] // h, w, c.shape[1] // w, 3).mean((1, 3))
    else:
        c = np.stack([np.asarray(Image.fromarray(c[..., i].astype(F), 'F').resize((w, h), Image.BOX)) for i in range(3)], -1)
    c = c + (c - ndi.gaussian_filter(c, (0.75, 0.75, 0), mode='nearest')) * sharp
    return np.clip(c * 255, 0, 255).round().astype(np.uint8)


# ───────────────────────────── frames ─────────────────────────────
def mirrored(cv, pts):
    """A corner's shape in all four corners."""
    return [[(x if a else cv.w - x, y if b else cv.h - y) for x, y in pts] for a in (1, 0) for b in (1, 0)]


CORNERS = {
    'plate': [[(0, 0), (2.5, 0), (2.0, 0.55), (1.3, 0.62), (0.98, 0.98), (0.62, 1.3), (0.55, 2.0), (0, 2.5)]],
    'step': [[(0, 0), (2.2, 0), (2.2, 0.66), (1.5, 0.66), (1.5, 1.08), (1.08, 1.08), (1.08, 1.5), (0.66, 1.5), (0.66, 2.2), (0, 2.2)]],
    'wedge': [[(0, 0), (2.3, 0), (0, 2.3)]],
    'claw': [[(0, 0), (3.1, 0), (2.4, 0.62), (1.7, 0.60), (2.05, 1.5), (1.25, 1.05), (1.05, 1.25), (1.5, 2.05), (0.60, 1.7), (0.62, 2.4), (0, 3.1)]],
    'leaf': [spline([(0, 0), (1.7, 0.05), (2.9, 0.42), (2.0, 0.75), (1.25, 0.72), (1.55, 1.35), (1.35, 1.55), (0.72, 1.25), (0.75, 2.0), (0.42, 2.9), (0.05, 1.7)], closed=True)],
    'none': [],
}


@functools.lru_cache(maxsize=32)
def frame(k, h, mat, w=0.42, corner='plate', gem=None, line=True, v=0.50, spot=(0.62, 0.30), rough=0.0, seed=1, inlay=None, rivets=0, amp=1.0):
    """The raised edge of a cape: a bevelled band, a thin line inside it, a piece in every corner, perhaps a stone on it.
    mat / gem / inlay: names of materials here (a frame is kept). → (rgb × alpha, alpha, the shadow it throws, where its stones are),
    already brought down to the size a cape is kept in"""
    mat, gemm, inl = MATS[mat], MATS[gem] if gem else None, MATS[inlay] if inlay else None
    cv = Cv(k, W, h)
    q = cv.new()
    n = cv.fbm(seed, 0.7, octaves=4) - 0.5
    e4 = np.stack([cv.y, cv.x, W - cv.x, h - cv.y])
    side = e4.argmin(0)
    e = e4.min(0)
    lit = np.array([0.85, 0.55, -0.50, -0.80], F)[side]          # the band's outer slope: above, left, right, below
    env = 0.07 * np.sin((cv.x * 1.0 + cv.y * 0.8) * 1.9)          # what a polished edge mirrors

    def band(a, b, vv, hollow=False):
        """A bead between two distances from the edge."""
        s_ = (e - a) / (b - a)
        slope = np.where(s_ < 0.36, 1.0, np.where(s_ > 0.68, -1.0, 0.12)) * (-1 if hollow else 1)
        m = ((s_ > 0) & (s_ < 1)).astype(F)
        q.mat(m, mat, vv + 0.34 * amp * lit * slope + env + rough * n)
        return m
    alpha = band(-0.02, w, v)
    dark_ = ((e > w) & (e < w + 0.13)).astype(F)
    if inl is not None:
        m = ((e > w * 0.36) & (e < w * 0.68)).astype(F)
        q.mat(m, inl, 0.50 + 0.22 * np.sin((cv.x - cv.y) * 1.7) + 0.4 * n)
    if line:
        q.over(dark_, pick(mat, 0.06))
        alpha = np.maximum(alpha, dark_ * 0.55)
        alpha = np.maximum(alpha, band(w + 0.13, w + 0.29, v + 0.16))
    if CORNERS[corner]:
        corners = cv.poly(*[s for c in CORNERS[corner] for s in mirrored(cv, c)])
        near = np.clip((0.09 - ndi.distance_transform_edt(corners < 0.5) / k) * k, 0, 1) * (1 - corners)
        q.over(near, pick(mat, 0.04))
        alpha = np.maximum(alpha, np.maximum(corners, near))
        d = cv.deep(corners)
        q.mat(corners, mat, v + 0.05 + 0.50 * amp * cv.form(corners, 0.17, 0.02) + env + rough * n)
        q.mat(((d > 0.24) & (d < 0.31)).astype(F), mat, v - 0.24)
        q.over(corners * (e < 0.09), pick(mat, 0.80))
    spots = [(x, y) for x in (spot[0], W - spot[0]) for y in (spot[0], h - spot[0])]
    if rivets:
        rv = [(x, 2.9 + (h - 5.8) * i / (rivets - 1), w * 0.36) for i in range(rivets) for x in (w / 2, W - w / 2)] + [(2.9 + (W - 5.8) * i / 2, y, w * 0.36) for i in range(3) for y in (w / 2, h - w / 2)]
        q.over(cv.dots([(x + 0.03, y + 0.05, r + 0.05) for x, y, r in rv]), pick(mat, 0.04))
        m = cv.dots(rv)
        q.mat(m, mat, v + 0.18 + 0.9 * cv.form(m, w * 0.33, 0.02))
        if corner != 'none' and gemm is None:
            m = cv.dots([(x, y, 0.27) for x, y in spots])
            q.over(cv.dots([(x + 0.03, y + 0.05, 0.33) for x, y in spots]), pick(mat, 0.03))
            q.mat(m, mat, v + 0.16 + 0.7 * cv.form(m, 0.25, 0.02))
    if gemm is not None:
        r = spot[1]
        q.over(cv.dots([(x, y, r + 0.17) for x, y in spots]), pick(mat, 0.05))
        m = cv.dots([(x, y, r + 0.12) for x, y in spots])
        q.mat(m, mat, v + 0.12 + 0.5 * cv.form(m, 0.1, 0.02))
        m = cv.dots([(x, y, r) for x, y in spots])
        q.over(cv.dots([(x, y, r + 0.03) for x, y in spots]), pick(gemm, 0.05))
        q.mat(m, gemm, 0.50 - 0.30 * cv.form(m, r, 0.02))
        q.mat(cv.dots([(x - r * 0.32, y - r * 0.36, r * 0.34) for x, y in spots]), gemm, 0.98)
        alpha = np.maximum(alpha, cv.dots([(x, y, r + 0.17) for x, y in spots]))
    shadow = np.clip(cv.blur(cv.shift((alpha > 0.7).astype(F), 0.05, 0.10), 0.16) * 1.3, 0, 1) * (1 - alpha)
    down = lambda m: m.reshape(cv.H // OVER, OVER, cv.W // OVER, OVER, -1).mean((1, 3))  # noqa: E731
    rgb = np.clip(q.c, 0, 1.0)
    return down(rgb * alpha[..., None]), down(alpha), down(shadow), spots


def framed(pic, *a, dim=0.62, shine=None, **kw):
    """A frame laid on a finished picture (0 … 255), its shadow under it; shine: (colour, how much) its stones glow."""
    s = pic.shape[1] // W
    rgb, alpha, shadow, spots = frame(s * OVER, pic.shape[0] // s, *a, **kw)
    c = pic.astype(F) / 255 * (1 - shadow * dim)
    c = c * (1 - alpha) + rgb
    if shine:
        yy, xx = np.mgrid[0:c.shape[0], 0:c.shape[1]].astype(F)
        f = sum(np.clip(1 - np.hypot((xx + 0.5) / s - x, (yy + 0.5) / s - y) / 0.95, 0, 1) ** 2 for x, y in spots) * shine[1]
        c = 1 - (1 - np.clip(c, 0, 1)) * (1 - np.clip(f, 0, 1)[..., None] * hx(shine[0]))
    return np.clip(c * 255, 0, 255).round().astype(np.uint8)


MATS = {n: v for n, v in globals().items() if n.isupper() and isinstance(v, np.ndarray) and v.shape == (256, 3)}


# ───────────────────────────── the logo's hammer ─────────────────────────────
#: the faces of the logo (tools/brand/mark.svg) by the way they look: the head's front, top and side, the handle's, the grip's
FACES = {'#FFA23A': 'front', '#FFE596': 'top', '#D9561A': 'side', '#C08049': 'hfront', '#86502C': 'hside', '#6E4025': 'gfront', '#4A2A16': 'gside'}


@functools.lru_cache(maxsize=1)
def hammer_faces():
    """The logo's faces in the order they are drawn, the hammer one unit wide round its middle: [(face, quad)…]."""
    import gen_logo  # the same folder
    shapes = [(p, FACES[f]) for p, f, *_ in gen_logo._shapes() if f in FACES]
    xs, ys = [x for p, _ in shapes for x, _ in p], [y for p, _ in shapes for _, y in p]
    x0, w, cy = min(xs), max(xs) - min(xs), (min(ys) + max(ys)) / 2
    return [(f, [((x - x0) / w - 0.5, (y - cy) / w) for x, y in p]) for p, f in shapes]


def hammer_shape(cv, cx, cy, w, deg=0.0, flip=1):
    return cv.poly(*[at(q, cx, cy, w, flip, deg) for _, q in hammer_faces()])


BRAND = {'front': (lut('#8a3204', '#e8700e', '#ffa23a', '#ffc870'), 0.62), 'top': (lut('#d49a3a', '#ffd870', '#ffeaa6', '#fffbe6'), 0.62), 'side': (lut('#4a1202', '#9a2e08', '#d9561a', '#ff8a3c'), 0.55),
         'hfront': (WOOD, 0.74), 'hside': (WOOD, 0.48), 'gfront': (WOOD, 0.42), 'gside': (WOOD, 0.24)}


def of(mat, front=0.60, top=0.86, side=0.30, handle=None, h=(0.58, 0.34), g=(0.40, 0.20)):
    """The hammer of one material (and another one for its handle)."""
    hm = mat if handle is None else handle
    return {'front': (mat, front), 'top': (mat, top), 'side': (mat, side), 'hfront': (hm, h[0]), 'hside': (hm, h[1]), 'gfront': (hm, g[0]), 'gside': (hm, g[1])}


def hammer(cv, cx, cy, w, mats=BRAND, deg=0.0, line='#0a0402', out=0.13, grid=0.30, sheen=0.10, edge='#fff6d0', edges=0.40, bounce=None, flip=1):
    """The logo's hammer w units wide, painted face by face: light runs over every face, its seams stay, its edges catch the light.
    → its mask"""
    k = cv.k
    names = list(mats)
    ids, seams = Image.new('L', (cv.W, cv.H), 0), Image.new('L', (cv.W, cv.H), 0)
    di, ds = ImageDraw.Draw(ids), ImageDraw.Draw(seams)
    for f, q in hammer_faces():     # nearer faces hide the ones behind them
        pts = [(x * k, y * k) for x, y in at(q, cx, cy, w, flip, deg)]
        di.polygon(pts, fill=names.index(f) + 1, outline=names.index(f) + 1, width=2)
        ds.polygon(pts, fill=0)
        ds.line([*pts, pts[0]], fill=255, width=max(1, round(0.045 * k)))
    ids, seams = np.asarray(ids), np.asarray(seams, F) / 255
    whole = (ids > 0).astype(F)
    if out:
        cv.over(np.clip((out + 0.02 - ndi.distance_transform_edt(ids == 0) / k) * k, 0, 1), line)
    c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg))
    x, y = (cv.x - cx) / w * flip, (cv.y - cy) / w
    u, v = x * c + y * s, y * c - x * s
    masks = {f: (ids == i + 1).astype(F) for i, f in enumerate(names)}
    for f, (mat, val) in mats.items():
        slope = {'front': -0.26 * (u * 0.4 + v) - 0.05, 'top': 0.10 * u - 0.10 * v, 'side': -0.36 * v - 0.10 * u}.get(f, -0.10 * v)
        shine = sheen * np.exp(-(((u * 0.8 + v * 0.6 + 0.10) % 0.36 - 0.12) / 0.045) ** 2) * (f in ('front', 'side'))
        m = masks[f]
        cv.mat(m, mat, np.minimum(val + slope + shine, 0.97))
        cv.mat(m * seams, mat, val + slope - 0.20, grid)
    # where two faces meet the edge catches the light
    top, front = masks['top'], masks['front']
    r = cv.rim(np.maximum(top, front), -0.6, -0.8, 0.08)
    e = np.clip(np.clip(cv.blur(top, 0.03) * cv.blur(front, 0.03) * 7 - 0.2, 0, 1) + 0.8 * np.clip(r * 1.6 - 0.3, 0, 1), 0, 1)
    cv.over(e * whole, edge, edges)
    if bounce is not None:     # light from below
        cv.add(np.clip(cv.rim(whole, 0.5, 0.85, 0.13) * 1.5 - 0.3, 0, 1), bounce, 0.8)
    return whole


# ───────────────────────────── the six still ones, each round the hammer ─────────────────────────────
def coin(cv, x, y, r, tilt, deg, v, mat=GOLD):
    """A coin lying in a heap: its thick edge, its raised rim, the light on it."""
    ry, th = r * tilt, r * 0.26
    cv.over(np.maximum(cv.ell(x, y, r + 0.07, ry + 0.07, deg), cv.ell(x, y + th, r + 0.07, ry + 0.07, deg)), pick(mat, 0.10))
    cv.mat(np.maximum(cv.ell(x, y + th, r, ry, deg), cv.ell(x, y + th / 2, r, ry, deg)), mat, v - 0.26 + 0.12 * (x - cv.x) / r)
    lit = (-(cv.x - x) * 0.45 - (cv.y - y) / tilt * 0.85) / r
    cv.mat(cv.ell(x, y, r, ry, deg), mat, v + 0.17 + 0.10 * lit)
    cv.mat(cv.ell(x, y, r * 0.74, ry * 0.70, deg), mat, v - 0.05 - 0.10 * lit)


def jewel(cv, x, y, r, mat, sides=6, deg=0.0, v=0.5, squash=1.0, glow=0.0):
    """A cut stone: a table, facets round it that catch the light each in its own way."""
    a = np.arctan2((cv.y - y) / squash, cv.x - x) - math.radians(deg)
    d = np.hypot(cv.x - x, (cv.y - y) / squash)
    f = np.floor(a / (TAU / sides) + 0.5)
    into = np.cos(a - f * TAU / sides) * d / (r * math.cos(math.pi / sides))
    m = np.clip((1 - into) * r * cv.k + 0.5, 0, 1)
    face = (f * TAU / sides + math.radians(deg))
    catch = -0.55 * np.cos(face) - 0.83 * np.sin(face)
    cv.dark(np.clip(cv.blur(m, 0.10) * 1.4, 0, 1) * (1 - m), 0.6)
    val = np.where(into > 0.56, v + 0.38 * catch, v + 0.16 - 0.24 * (cv.x - x + (cv.y - y)) / r)
    cv.mat(m, mat, val)
    cv.add(m * (np.abs(into - 0.56) < 0.045), pick(mat, 0.9), 0.35)
    cv.over(cv.ell(x - r * 0.22, y - r * 0.26 * squash, r * 0.16, r * 0.10), '#ffffff', 0.9)
    if glow:
        cv.glow(x, y, r * 2.6, pick(mat, 0.7), glow)


def rays(cv, x, y, n, seed, far=14.0, thin=0.5):
    """Light falling out of a point, uneven."""
    a = np.arctan2(cv.y - y, cv.x - x) / TAU
    r = np.random.RandomState(seed)
    v = np.zeros_like(cv.x)
    for m, w in ((n, 0.6), (n * 2 + 1, 0.3), (n * 3 + 2, 0.2)):
        v += w * np.clip(np.sin(TAU * (a * m + r.uniform())), 0, 1)
    return v ** (1 / thin) * np.clip(1 - np.hypot(cv.x - x, cv.y - y) / far, 0, 1)


def plates(cv, size, seed, ox=0.0, oy=0.0, gap=0.045, rise=0.14, bevel=0.10):
    """A wall of square plates of different height: (value of the metal, where the gaps are)."""
    u, v = (cv.x - ox) / size, (cv.y - oy) / size
    iu, iv = np.floor(u), np.floor(v)
    r = np.random.RandomState(seed).uniform(-1, 1, (64, 64)).astype(F)
    own = r[iv.astype(int) % 64, iu.astype(int) % 64]
    fu, fv = (u - iu) * size, (v - iv) * size
    b = bevel
    val = own * rise
    val = val + 0.26 * np.clip(1 - fv / b, 0, 1) + 0.16 * np.clip(1 - fu / b, 0, 1) - 0.24 * np.clip(1 - (size - fv) / b, 0, 1) - 0.16 * np.clip(1 - (size - fu) / b, 0, 1)
    val = val + 0.10 * (1 - fv / size) + 0.05 * own
    g = np.minimum(np.minimum(fu, size - fu), np.minimum(fv, size - fv))
    return val, np.clip((gap - g) * cv.k + 0.5, 0, 1), own


def brand(cv):
    """Hammer: the logo on a round shield of dark steel and gold, before a wall of steel plates with fire behind it."""
    n = cv.fbm(3, 0.5, octaves=4, sx=3.0) - 0.5
    size, cx, cy = 1.25, 5.0, 7.2
    val, gaps, own = plates(cv, size, 5, 0.0, 0.5, gap=0.05, rise=0.10, bevel=0.13)
    dx, dy = cv.x - cx, cv.y - cy
    d = np.hypot(dx, dy * 0.92)
    near = np.clip(1.2 - d / 7.4, 0, 1)
    cv.mat(np.ones_like(d), STEEL, 0.20 + 0.72 * val + 0.22 * n + 0.10 * near)
    cv.c *= (0.55 + 0.75 * near)[..., None] * np.array([1.0, 0.98, 1.02], F)
    # fire behind the shield: every plate's edge that is turned to it catches its light
    fu, fv = ((cv.x - 0.0) / size % 1) * size, ((cv.y - 0.5) / size % 1) * size
    b = 0.17
    hit = sum(np.clip(1 - q / b, 0, 1) * np.clip(-(nx * dx + ny * dy) / np.maximum(d, 0.1), 0, 1) for q, nx, ny in ((fu, -1, 0), (size - fu, 1, 0), (fv, 0, -1), (size - fv, 0, 1)))
    cv.over(gaps, '#040305', 0.9)
    cv.add(hit * near ** 1.6 * (0.7 + 0.6 * own), '#ff8418', 1.25)
    cv.add(np.clip(1.62 - d / 4.05, 0, 1) ** 2 * (d > 3.9), '#ff7a10', 1.1)
    cv.add(rays(cv, cx, cy, 9, 2, 8.5) * (d > 3.4), '#ff9a20', 0.34)
    # the shield
    r = np.hypot(cv.x - cx, cv.y - cy)
    a = np.arctan2(cv.y - cy, cv.x - cx)
    disc = cv.ell(cx, cy, 4.05)
    cv.dark(np.clip(cv.blur(cv.ell(cx + 0.1, cy + 0.35, 4.15), 0.35) * 1.3, 0, 1) * (1 - disc), 0.85)
    sheen = 0.5 + 0.5 * np.cos(2 * (a + 0.9)) * np.cos(a * 3 + 0.4) ** 2
    brushed = samp(tile(6, 4, 5), r * 1.1, a / TAU * 0.06)
    cv.mat(disc, STEEL, 0.17 + 0.30 * sheen + 0.30 * (brushed - 0.5) - 0.05 * r / 3)
    # its ring, with notches
    ring = cv.ring(cx, cy, 3.72, 0.66)
    lit = -0.55 * np.cos(a) - 0.83 * np.sin(a)
    cv.mat(ring, GOLD, 0.50 + 0.26 * np.where(r > 3.72, lit, -lit) + 0.22 * np.cos(2 * (a + 0.9)))
    for i in range(24):
        q = i * TAU / 24
        if i % 6:
            cv.mat(cv.stroke([(cx + math.cos(q) * 3.55, cy + math.sin(q) * 3.55), (cx + math.cos(q) * 3.88, cy + math.sin(q) * 3.88)], 0.13), GOLD, 0.16)
        else:
            jewel(cv, cx + math.cos(q) * 3.72, cy + math.sin(q) * 3.72, 0.34, AMBER, 4, i * 15, 0.6, glow=0.4)
    for rr, w_ in ((4.05, 0.08), (3.38, 0.09)):
        cv.mat(cv.ring(cx, cy, rr, w_), GOLD, 0.62 + 0.3 * lit)
    cv.dark(np.clip(cv.blur(1 - cv.ell(cx, cy, 3.36), 0.35), 0, 1) * cv.ell(cx, cy, 3.36), 0.6)
    cv.glow(cx, cy, 3.3, '#ff8a1c', 0.38, 1.3)
    r_ = np.random.RandomState(4)
    for _ in range(46):
        x, y = r_.uniform(0.7, 9.3), r_.uniform(0.8, 15.2)
        s = r_.uniform(0.03, 0.08)
        cv.glow(x, y, s * 6, '#ff8a20', 0.8)
        cv.over(cv.dots([(x, y, s)]), '#ffe6a0')
    # the hammer, bigger than its shield
    sh = hammer_shape(cv, cx + 0.25, cy + 0.42, 7.9)
    cv.dark(cv.blur(sh, 0.22), 0.75)
    cv.add(cv.blur(sh, 0.55) * (1 - sh), '#ff9320', 0.55)
    hammer(cv, cx, cy, 7.9, bounce='#ff7a10')
    # the bars under it, as the first Hammer cape had them
    for y, half, h_ in ((12.55, 3.3, 0.34), (13.25, 2.2, 0.24)):
        m = cv.poly([(5 - half, y), (5 - half + 0.3, y - h_ / 2), (5 + half - 0.3, y - h_ / 2), (5 + half, y), (5 + half - 0.3, y + h_ / 2), (5 - half + 0.3, y + h_ / 2)])
        cv.dark(cv.blur(cv.shift(m, 0.05, 0.14), 0.1), 0.8)
        cv.mat(m, GOLD, 0.58 + 0.7 * cv.form(m, 0.14, 0.02) + 0.2 * np.exp(-((cv.x - 4.1) / 0.5) ** 2))
    jewel(cv, 5, 12.55, 0.42, AMBER, 4, 0, 0.65, glow=0.6)
    cv.spark(2.75, 4.1, 1.15, '#fff2c0', 0.9)
    cv.spark(6.35, 3.6, 0.7, '#fff2c0', 0.8)


def treasury(cv):
    """Gold: the hammer of gold standing in the heap of a treasury, light falling on it through the vault."""
    n = cv.fbm(11, 1.0, octaves=5) - 0.5
    d = np.hypot((cv.x - 5) / 6.4, (cv.y - 6.2) / 8.4)
    cv.mat(np.ones_like(d), lut('#1c0a02', '#4a1e04', '#8c460a', '#d08018', '#ffc548', '#fff0b0'), 0.92 - 0.86 * np.clip(d, 0, 1) ** 0.8 + 0.10 * n)
    # vaults, one behind the other
    for i, (rx, top, val) in enumerate(((2.3, 3.6, 0.80), (3.1, 2.5, 0.60), (4.0, 1.3, 0.42))):
        arch = np.maximum(cv.ell(5, top + rx * 1.15, rx, rx * 1.15), cv.rect(5 - rx, top + rx * 1.15, 5 + rx, 17))
        wall = 1 - arch
        cv.over(wall, pick(GOLD, val * 0.55 + 0.10 * n - 0.018 * cv.y), 0.80)
        w_ = 0.30 + 0.08 * i
        big = np.maximum(cv.ell(5, top + rx * 1.15, rx + w_, rx * 1.15 + w_), cv.rect(5 - rx - w_, top + rx * 1.15, 5 + rx + w_, 17))
        rib = big * (1 - arch)
        a = np.arctan2(cv.y - (top + rx * 1.15), cv.x - 5)
        cv.mat(rib, GOLD, val * 0.62 + 0.55 * cv.form(rib, w_ * 0.5, 0.03) + 0.05 * np.sign(np.sin(a * 40)) * (cv.y < top + rx * 1.15))
    fall = np.clip(1 - np.abs(cv.x - 5 - cv.y * 0.02) / (1.0 + cv.y * 0.26), 0, 1) * np.clip(1.25 - cv.y / 13, 0, 1)
    cv.add(fall * (0.75 + 0.5 * np.clip(np.sin((cv.x - 5) / (1 + cv.y * 0.26) * 13), 0, 1)), '#ffd46a', 0.42)
    cv.glow(5, 6.8, 5.2, '#ffcf60', 0.5, 1.6)
    # the heap: coins row over row, the hammer's handle standing among them
    r = np.random.RandomState(7)
    hill = lambda x: 11.75 + 0.055 * (x - 5.4) ** 2 + 0.25 * math.sin(x * 1.7)  # noqa: E731
    cv.over(cv.under([(x, hill(x) + 0.35) for x in np.linspace(-1, 11, 40)]), '#4a2002')
    rows = [[(i * 1.30 + 0.65 * (j % 2) - 0.6 + r.uniform(-0.16, 0.16), j * 0.62 + r.uniform(-0.12, 0.12)) for i in range(10)] for j in range(8)]

    def heap(rows):
        for row in rows:
            for x, dy in row:
                coin(cv, x, hill(x) + dy, r.uniform(0.66, 0.80), r.uniform(0.46, 0.62), r.uniform(-16, 16), r.uniform(0.50, 0.66))
    heap(rows[:2])
    for _ in range(60):
        cv.over(cv.dots([(r.uniform(1, 9), r.uniform(1, 12), r.uniform(0.025, 0.06))]), '#fff2c0', r.uniform(0.4, 1))
    sh = hammer_shape(cv, 5.2, 8.0, 8.2, -4)
    cv.dark(cv.blur(sh, 0.28), 0.70, '#3a1400')
    hammer(cv, 5.0, 7.7, 8.2, {'front': (GOLD, 0.62), 'top': (GOLD, 0.88), 'side': (GOLD, 0.36), 'hfront': (GOLD, 0.62), 'hside': (GOLD, 0.34), 'gfront': (RUBY, 0.55), 'gside': (RUBY, 0.32)},
           deg=-4, line='#2a0c00', out=0.15, sheen=0.22, edge='#fffbe0', edges=0.6, bounce='#ffa020')
    heap(rows[2:])
    for x, y, n_ in ((8.35, 12.6, 7), (7.05, 12.9, 3)):      # piles somebody counted
        for i in range(n_):
            coin(cv, x + 0.03 * math.sin(i * 2.1), y - i * 0.26, 0.66, 0.44, 0, 0.58 + 0.02 * i)
    for x, y, s, mat, sides, deg in ((1.55, 14.0, 0.66, RUBY, 6, 12), (3.55, 14.7, 0.50, EMERALD, 8, 0), (7.3, 13.7, 0.70, SAPPHIRE, 6, 20), (8.75, 14.6, 0.48, RUBY, 8, 0), (5.7, 14.6, 0.44, AMETHYST, 6, 5), (2.5, 12.9, 0.36, SAPPHIRE, 6, 0), (6.2, 12.7, 0.32, EMERALD, 6, 0)):
        jewel(cv, x, y, s, mat, sides, deg, 0.55, 0.86, glow=0.35)
    for x, y, s in ((2.7, 3.5, 1.3), (6.7, 3.0, 0.8), (7.9, 7.0, 1.0), (1.2, 13.1, 0.7), (6.3, 13.0, 0.8), (4.4, 13.9, 0.6), (9.0, 13.9, 0.6)):
        cv.spark(x, y, s, '#fff6cc', 0.95)


def fleur(cx, cy, s):
    """A fleur-de-lis: its three petals, the band and the foot."""
    mid = spline([(0, -1.0), (0.22, -0.62), (0.30, -0.28), (0.14, 0.10), (0, 0.18), (-0.14, 0.10), (-0.30, -0.28), (-0.22, -0.62)], closed=True)
    side = spline([(0.12, 0.12), (0.26, -0.24), (0.52, -0.48), (0.80, -0.36), (0.86, -0.04), (0.66, 0.12), (0.62, -0.04), (0.56, -0.16), (0.42, -0.02), (0.34, 0.14)], closed=True)
    foot = spline([(0, 0.86), (-0.12, 0.62), (-0.10, 0.34), (0.10, 0.34), (0.12, 0.62)], closed=True)
    f2 = spline([(0.10, 0.34), (0.30, 0.44), (0.46, 0.66), (0.32, 0.60), (0.12, 0.50)], closed=True)
    band = [(-0.40, 0.12), (0.40, 0.12), (0.40, 0.32), (-0.40, 0.32)]
    return [at(q, cx, cy, s, fl) for q in (mid, side, foot, f2) for fl in (1, -1)] + [at(band, cx, cy, s)]


def velvet(cv):
    """Royal: gold on quilted velvet, a crown over it, curtains held open at both sides."""
    deep = lut('#0a0220', '#1c0846', '#36127a', '#5a24b4', '#8a4ae6', '#c49aff', '#f0e0ff')
    # the quilt: diamonds that swell between the buttons
    s = 1.42
    u, v = (cv.x - 5) / s + (cv.y - 7) / (s * 1.25), (cv.x - 5) / s - (cv.y - 7) / (s * 1.25)
    fu, fv = u - np.floor(u) - 0.5, v - np.floor(v) - 0.5
    puff = (np.cos(fu * math.pi) * np.cos(fv * math.pi)) ** 0.6
    gy, gx = np.gradient(ndi.gaussian_filter(puff, 1.2), 1 / cv.k)
    n = cv.fbm(21, 0.35, octaves=3) - 0.5
    d = np.hypot((cv.x - 5) / 6.0, (cv.y - 6.8) / 8.2)
    cv.mat(np.ones_like(d), deep, 0.50 - 0.38 * d + 0.15 * (-gx * 0.55 - gy * 0.83) + 0.10 * puff - 0.05 + 0.06 * n)
    buttons = [(5 + (i + j) * s / 2, 7 + (i - j) * s * 1.25 / 2) for i in range(-14, 15) for j in range(-14, 15)]
    buttons = [(x, y, 0.10) for x, y in buttons if -0.2 < x < 10.2 and -0.2 < y < 16.2]
    cv.dark(cv.blur(cv.dots([(x, y + 0.03, 0.2) for x, y, _ in buttons]), 0.06), 0.7)
    cv.mat(cv.dots(buttons), GOLD, 0.74)
    cv.glow(5, 7.2, 5.0, '#a860ff', 0.55, 1.5)
    cv.add(rays(cv, 5, 7.2, 8, 5, 7.0), '#c88cff', 0.22)
    # the hammer
    sh = hammer_shape(cv, 5.25, 9.0, 7.3)
    cv.dark(cv.blur(sh, 0.28), 0.8)
    cv.add(cv.blur(sh, 0.7) * (1 - sh), '#ffb84a', 0.30)
    hammer(cv, 5.0, 8.7, 7.3, of(GOLD, 0.60, 0.86, 0.34, h=(0.52, 0.28), g=(0.66, 0.40)), line='#0a0220', sheen=0.20, edge='#fffbe0', edges=0.55, bounce='#b060ff')
    # the crown
    cx, cy = 5.0, 3.55
    pts = [(-1.75, 0.75), (-2.05, -0.95), (-1.05, -0.12), (-0.72, -1.25), (0, -0.25), (0.72, -1.25), (1.05, -0.12), (2.05, -0.95), (1.75, 0.75)]
    pts = [(-1.75, 0.75), (-2.10, -0.85), (-1.02, -0.05), (0, -1.45), (1.02, -0.05), (2.10, -0.85), (1.75, 0.75)]
    m = cv.poly(at(pts, cx, cy))
    cv.dark(cv.blur(cv.shift(m, 0.08, 0.25), 0.2), 0.8)
    cv.add(cv.blur(m, 0.6) * (1 - m), '#ffc050', 0.55)
    cv.over(np.clip(cv.blur(m, 0.05) * 3, 0, 1) * (1 - m), '#1a0830')
    cv.mat(m, GOLD, 0.58 + 0.75 * cv.form(m, 0.26, 0.03) + 0.16 * np.cos((cv.x - cx) * 2.3))
    band = cv.poly(at([(-1.80, 0.28), (1.80, 0.28), (1.72, 0.86), (-1.72, 0.86)], cx, cy))
    cv.mat(band, GOLD, 0.62 + 0.7 * cv.form(band, 0.15, 0.02) + 0.15 * np.cos((cv.x - cx) * 2.3))
    for i, mat in enumerate((SAPPHIRE, RUBY, AMETHYST, RUBY, SAPPHIRE)):
        jewel(cv, cx + (i - 2) * 0.72, cy + 0.57, 0.22, mat, 4 if i % 2 else 8, 0, 0.62)
    for x, y, r in ((-2.10, -0.95, 0.26), (0, -1.58, 0.32), (2.10, -0.95, 0.26)):
        b = cv.ell(cx + x, cy + y, r)
        cv.over(np.clip(cv.blur(b, 0.05) * 3, 0, 1) * (1 - b), '#1a0830')
        cv.mat(b, GOLD, 0.62 + 0.8 * cv.form(b, r, 0.03))
        cv.glow(cx + x - r * 0.3, cy + y - r * 0.35, 0.3, '#ffffff', 0.7)
    jewel(cv, cx, cy - 0.32, 0.36, RUBY, 6, 30, 0.6, 1.3, glow=0.4)
    # the curtains: folds that fall from above and are caught by a golden cord
    red = lut('#0e0226', '#2a0a5c', '#4c1896', '#7a34d2', '#a868fa', '#e0c4ff')
    for fl in (1, -1):
        X = cv.x if fl == 1 else cv.w - cv.x
        y = cv.y
        edge = np.where(y < 9.6, 3.1 - 2.05 * smooth((y - 0.2) / 9.2) ** 0.8, 1.05 + 0.75 * smooth((y - 9.6) / 5.5))
        m = np.clip((edge + 0.10 * np.sin(y * 2.1) - X) * cv.k * 0.5 + 0.5, 0, 1)
        cv.dark(np.clip(cv.blur(cv.shift(m, 0.22 * fl, 0.15), 0.28) * 1.2, 0, 1) * (1 - m), 0.75)
        w = X / np.maximum(edge, 0.3)
        fold = np.sin(w * 11.5 + 0.6 * np.sin(y * 0.5))
        cv.mat(m, red, 0.44 + 0.30 * fold + 0.10 * np.sin(w * 23 + 1) - 0.20 * (1 - w) + 0.05 * n - 0.12 * step(7.5, 9.4, y) * (1 - step(9.6, 11, y)))
        hem = m * np.clip(1 - np.abs(X - edge - 0.10 * np.sin(y * 2.1) + 0.16) / 0.10, 0, 1)
        cv.mat(hem > 0.3, GOLD, 0.60 + 0.25 * np.sin(y * 9))
        c = cv.stroke([(x if fl == 1 else 10 - x, yy) for x, yy in ((0, 9.35), (0.6, 9.62), (1.25, 9.52))], 0.34)
        cv.mat(c, GOLD, 0.60 + 0.6 * cv.form(c, 0.16, 0.02) + 0.14 * np.sin((X + y) * 24))
        t = cv.poly([(x if fl == 1 else 10 - x, yy) for x, yy in ((1.05, 9.7), (1.40, 9.7), (1.60, 11.1), (0.86, 11.1))])
        cv.dark(cv.blur(cv.shift(t, 0.05, 0.1), 0.1), 0.6)
        cv.mat(t, GOLD, 0.52 + 0.26 * np.sin(X * 42) + 0.12 * (10.4 - y))
        k_ = cv.ell(1.22 if fl == 1 else 8.78, 9.62, 0.27)
        cv.mat(k_, GOLD, 0.62 + 0.8 * cv.form(k_, 0.25, 0.02))
    # three lilies at the hem
    for x, y, sz in ((5, 13.75, 0.98), (2.9, 14.05, 0.70), (7.1, 14.05, 0.70)):
        m = cv.poly(*fleur(x, y, sz))
        cv.dark(np.clip(cv.blur(cv.shift(m, 0.05, 0.10), 0.12) * 1.6, 0, 1), 0.75)
        cv.mat(m, GOLD, 0.64 + 0.7 * cv.form(m, 0.12, 0.02) - 0.1 * (cv.y - y))
    for x, y, s_ in ((2.95, 5.0, 1.0), (6.6, 4.9, 0.7), (5.4, 3.0, 0.6), (4.4, 12.95, 0.5)):
        cv.spark(x, y, s_, '#fff2d0', 0.9)
    r = np.random.RandomState(9)
    for _ in range(40):
        cv.over(cv.dots([(r.uniform(2, 8), r.uniform(1, 15), r.uniform(0.025, 0.055))]), '#ffe6b0', r.uniform(0.4, 1))


def shard(cv, pts, axis, mat, v=0.5, amp=0.26, a=1.0, line=0.5):
    """A cut crystal: a ridge along `axis`, one side bright, the other dark, its edges sharp."""
    m = cv.poly(pts)
    (ax, ay), (bx, by) = axis
    ln = math.hypot(bx - ax, by - ay) or 1
    d = ((bx - ax) * (cv.y - ay) - (by - ay) * (cv.x - ax)) / ln
    s = ((bx - ax) * (cv.x - ax) + (by - ay) * (cv.y - ay)) / ln ** 2
    way = 1 if (by - ay) * 0.55 - (bx - ax) * 0.83 > 0 else -1       # which side is turned to the light
    side = np.where(d * way > 0, 1.0, -1.0)
    cv.mat(m, mat, v + side * amp + 0.16 * (s - 0.5) + 0.05 * np.sin(s * 11 + d * 3), a)
    e = np.clip(m - ndi.minimum_filter(m, max(3, round(0.09 * cv.k) | 1)), 0, 1)
    cv.mat(e, mat, np.where(side > 0, 0.97, 0.16), a * line + 0.2)
    cv.mat(m * np.clip(1.4 - np.abs(d) * cv.k * 0.7, 0, 1), mat, 0.98, a * 0.8)
    return m


def spire(cv, x, y, ln, w, deg, mat, v=0.5, amp=0.26, a=1.0):
    """A crystal growing out of (x, y), its point `deg` from straight up."""
    p = [(-w * 0.36, 0), (-w * 0.5, -ln * 0.68), (0, -ln), (w * 0.5, -ln * 0.74), (w * 0.40, 0)]
    q = at(p, x, y, 1, 1, deg)
    return shard(cv, q, (at([(0.06 * w, 0)], x, y, 1, 1, deg)[0], q[2]), mat, v, amp, a)


def iceblock(cv):
    """Frost: the hammer frozen in a block of ice, cold light falling through it."""
    cv.sky((0, '#030a24'), (0.35, '#0a2a66'), (0.62, '#1e6ab4'), (0.82, '#7cc4ee'), (1, '#d8f2ff'))
    cv.add(cv.fbm(31, 2.4, octaves=5) ** 2 * np.clip(1.2 - cv.y / 13, 0, 1), '#3a8ad8', 0.45)
    cv.glow(5, 6.6, 6.6, '#7ad0ff', 0.85, 1.6)
    cv.add(rays(cv, 5, 1.0, 7, 4, 15), '#a8e4ff', 0.30)
    r = np.random.RandomState(12)
    # the cave: walls of ice on both sides, the far ones pale
    for x, y, ln, w, deg, v in ((-0.4, 16.4, 9.6, 2.6, 4, 0.34), (10.4, 16.4, 10.4, 2.8, -5, 0.30), (1.0, 16.6, 6.4, 2.0, -9, 0.44), (9.2, 16.6, 6.0, 1.9, 10, 0.42)):
        spire(cv, x, y, ln, w, deg, ICE, v, 0.16)
    for i, x in enumerate(np.arange(0.5, 10, 0.62)):         # icicles
        ln = (1.7, 2.9, 1.3, 3.6, 2.0, 1.2, 2.5)[i % 7] * (0.75 + 0.5 * abs(x - 5) / 5)
        shard(cv, [(x - 0.26, 0), (x + 0.26, 0), (x + 0.02, ln)], ((x, 0), (x + 0.02, ln)), ICE, 0.52, 0.24)
    # the ground
    cv.over(cv.under([(x, 13.7 + 0.3 * math.sin(x * 1.2)) for x in np.linspace(-1, 11, 40)]), '#bfe6fa')
    # the block
    out = [(1.8, 3.0), (5.2, 2.05), (8.4, 2.95), (9.15, 6.4), (8.95, 11.9), (7.9, 13.9), (2.3, 13.9), (1.05, 11.9), (0.85, 6.0)]
    inn = [(2.35, 3.85), (5.2, 3.15), (7.95, 3.75), (8.5, 6.5), (8.3, 11.6), (7.4, 12.8), (2.75, 12.8), (1.75, 11.6), (1.50, 6.2)]
    block, front = cv.poly(out), cv.poly(inn)
    cv.dark(np.clip(cv.blur(cv.shift(block, 0.15, 0.3), 0.5) * 1.1, 0, 1) * (1 - block), 0.55, '#04163c')
    cv.over(block, '#0b3a80', 0.86)
    cv.add(front * np.clip(1 - np.hypot((cv.x - 5) / 4, (cv.y - 7.6) / 5.4), 0, 1) ** 1.2, '#3aa4ee', 0.62)
    sh = hammer_shape(cv, 5.3, 8.55, 6.5)
    cv.dark(cv.blur(sh, 0.25) * front, 0.55, '#031030')
    hammer(cv, 4.98, 8.1, 6.5, {'front': (SILVER, 0.62), 'top': (SILVER, 0.95), 'side': (lut('#0a2454', '#1c4e94', '#4688c8', '#94c8ee'), 0.44), 'hfront': (SILVER, 0.48), 'hside': (SILVER, 0.27), 'gfront': (SAPPHIRE, 0.52), 'gside': (SAPPHIRE, 0.30)},
           line='#04163c', edge='#ffffff', edges=0.7, bounce='#5ad0ff', sheen=0.16)
    # the ice over it: a cold veil, bands of light, bubbles and cracks
    n = cv.fbm(33, 1.3, octaves=5)
    cv.over(front, '#6cc4f0', 0.10)
    near = np.clip(1 - cv.deep(front) / 1.1, 0, 1) * front
    cv.over(near ** 1.5 * (0.35 + 0.9 * n), '#d4f2ff', 0.75)
    for x0, w_, k in ((3.9, 0.55, 0.30), (4.9, 0.20, 0.34), (9.4, 0.85, 0.20)):
        cv.over(front * np.clip(1 - np.abs(cv.x + cv.y * 0.42 - x0 - 2.4) / w_ * 1.0, 0, 1) ** 0.4, '#e8faff', k)
    for i, (a, b) in enumerate(zip(out, out[1:] + out[:1])):
        q = [a, b, inn[(i + 1) % 9], inn[i]]
        m = cv.poly(q)
        dx, dy = b[1] - a[1], -(b[0] - a[0])
        ln = math.hypot(dx, dy)
        cv.mat(m, ICE, 0.52 - 0.29 * dy / ln - 0.20 * dx / ln + 0.12 * (n - 0.5), 0.86)
    for q, w_ in ((out, 0.10), (inn, 0.08)):
        cv.over(cv.stroke([*q, q[0]], w_), '#f2fcff', 0.9)
    cv.over(cv.stroke(out[0:1] + inn[0:1], 0.07, None, *[([a, b], 0.07, 0.07) for a, b in zip(out[1:], inn[1:])]), '#f2fcff', 0.8)
    for x, y, dirs in ((7.2, 4.6, (120, 165, 78)), (2.7, 10.9, (-60, -20, -100))):
        for a in dirs:
            q = [(x, y)]
            for _ in range(5):
                a += r.uniform(-26, 26)
                q.append((q[-1][0] + math.cos(math.radians(a)) * r.uniform(0.25, 0.6), q[-1][1] + math.sin(math.radians(a)) * r.uniform(0.25, 0.6)))
            cv.over(cv.stroke(q, 0.10, 0.02) * front, '#ffffff', 0.85)
    for _ in range(26):
        x, y, s_ = r.uniform(2.4, 7.7), r.uniform(4.2, 12.6), r.uniform(0.05, 0.13)
        cv.over(cv.ring(x, y, s_, 0.05), '#e8faff', 0.75)
    # snow on it and round it
    for base, amp, seed in (([(2.0, 3.0), (3.6, 2.55), (5.3, 2.05), (6.8, 2.5), (8.3, 2.95)], 0.36, 1),):
        top = spline([(x, y - amp * (0.7 + 0.5 * math.sin(i * 2.2 + seed))) for i, (x, y) in enumerate(base)], 10)
        low = spline([(x, y + (0.16, 0.42, 0.12, 0.46, 0.18)[i % 5]) for i, (x, y) in enumerate(base)], 10)
        m = cv.poly(top + low[::-1])
        cv.mat(m, SILVER, 0.86 + 0.4 * cv.form(m, 0.3, 0.05))
    drift = cv.under(spline([(-0.5, 13.0), (1.2, 13.35), (2.8, 13.75), (5, 13.55), (7.2, 13.85), (8.8, 13.3), (10.5, 12.9)], 12))
    cv.mat(drift, SILVER, 0.92 - 0.10 * (cv.y - 13.2) + 0.30 * (cv.fbm(34, 1.6, octaves=4, sx=2.0) - 0.5) + 0.25 * cv.form(drift, 0.35, 0.06))
    for x, y, ln, w, deg in ((0.9, 14.9, 3.0, 0.86, -16), (1.9, 15.2, 2.2, 0.72, 14), (9.1, 14.9, 2.8, 0.84, 15), (8.2, 15.3, 1.9, 0.66, -12), (0.4, 15.4, 1.9, 0.7, 24)):
        spire(cv, x, y, ln, w, deg, ICE, 0.60, 0.26)
    low = cv.under(spline([(-0.5, 14.4), (2.2, 15.0), (5, 14.75), (7.6, 15.05), (10.5, 14.3)], 12))
    cv.mat(low, SILVER, 0.96 - 0.08 * (cv.y - 14.6) + 0.2 * (cv.fbm(35, 1.2, octaves=4, sx=2.0) - 0.5))
    for _ in range(70):
        x, y, s_ = r.uniform(0.6, 9.4), r.uniform(0.8, 15), r.choice((0.04, 0.06, 0.09))
        cv.over(cv.dots([(x, y, s_)]), '#ffffff', r.uniform(0.5, 1))
    for x, y, s_ in ((2.6, 3.7, 1.1), (7.0, 5.7, 0.9), (8.3, 3.0, 0.8), (3.0, 12.3, 0.7), (4.2, 5.0, 0.6)):
        cv.spark(x, y, s_, '#eafaff', 0.9)


def ribbon(cv, path, width, twist, mat, v=0.5, amp=0.34, taper=0.0, line=None):
    """A band of cloth along a path that turns as it goes: twist(s) = how far it is turned (radians), s = 0 … 1."""
    n = len(path)
    p = np.array(path)
    t = np.gradient(p, axis=0)
    t /= np.maximum(np.hypot(t[:, 0], t[:, 1]), 1e-6)[:, None]
    lo, hi = [], []
    for i in range(n):
        s = i / (n - 1)
        w = width / 2 * (1 - taper * s) * (0.16 + 0.84 * abs(math.cos(twist(s))))
        nx, ny = -t[i, 1], t[i, 0]
        lo.append((p[i, 0] + nx * w, p[i, 1] + ny * w))
        hi.append((p[i, 0] - nx * w, p[i, 1] - ny * w))
    k = cv.k
    val, own = Image.new('L', (cv.W, cv.H), 0), Image.new('L', (cv.W, cv.H), 0)
    dv, do = ImageDraw.Draw(val), ImageDraw.Draw(own)
    for i in range(n - 1):
        a = twist(i / (n - 1))
        q = [(x * k, y * k) for x, y in (lo[i], lo[i + 1], hi[i + 1], hi[i])]
        dv.polygon(q, fill=int(np.clip(v + amp * math.sin(a * 1.0 + 0.7) * (1 if math.cos(a) > 0 else -0.8) - (0.10 if math.cos(a) < 0 else 0), 0.04, 0.98) * 255))
        do.polygon(q, fill=255, outline=255)
    m = np.asarray(own, F) / 255
    if line:
        cv.over(np.clip(cv.blur(m, 0.05) * 3.2, 0, 1), line, 0.85)
    vv = ndi.gaussian_filter(np.asarray(val, F) / 255, 1.6) / np.maximum(ndi.gaussian_filter(m, 1.6), 0.2)
    cv.mat(m, mat, vv)
    cv.add(m * np.clip(1 - cv.deep(m) / 0.08, 0, 1), pick(mat, 0.8), 0.35)
    return m


def towers(x, y, s, plan):
    """The outline of a castle: plan = [(dx, half width, height, roof: height of its cone, 0 = battlements)…]."""
    out = []
    for dx, w, h, roof in plan:
        cx, top = x + dx * s, y - h * s
        w *= s
        out.append([(cx - w, y + 2), (cx - w, top), (cx + w, top), (cx + w, y + 2)])
        if roof:
            out.append([(cx - w * 1.35, top + 0.02), (cx, top - roof * s), (cx + w * 1.35, top + 0.02)])
        else:
            n = 3
            for i in range(n):
                a = cx - w * 1.12 + 2.24 * w * i / (n - 0.45)
                out.append([(a, top + 0.02), (a, top - 0.20 * s), (a + 2.24 * w / (n - 0.45) * 0.55, top - 0.20 * s), (a + 2.24 * w / (n - 0.45) * 0.55, top + 0.02)])
    return out


def bat(x, y, s, f=0.0, deg=0.0):
    """A bat, its wings up or down (f −1 … 1)."""
    wing = [(0, -0.05), (0.18, -0.12), (0.55, -0.34 - 0.18 * f), (1.0, -0.12 - 0.40 * f), (0.80, 0.02 - 0.20 * f), (0.60, 0.0 - 0.06 * f), (0.44, 0.16), (0.28, 0.08), (0.10, 0.24), (0, 0.30)]
    ear = [(0.02, -0.10), (0.05, -0.26), (0.13, -0.12)]
    return [at(q, x, y, s, fl, deg * fl) for q in (wing, ear) for fl in (1, -1)]


def bloodmoon(cv):
    """Crimson: a blood moon over a black castle, red silk winding round the hammer's handle."""
    cv.sky((0, '#060104'), (0.4, '#22030a'), (0.75, '#6a0a12'), (1, '#2a0208'))
    clouds = cv.fbm(41, 3.2, octaves=5, sx=1.9)
    cv.mat(step(0.44, 0.72, clouds), lut('#120206', '#3a0610', '#80101c', '#d02a2a'), clouds * 1.2 - 0.25 + 0.03 * cv.y, 0.85)
    cx, cy, R = 5.0, 6.3, 4.0
    cv.glow(cx, cy, 7.4, '#ff2020', 0.55, 1.8)
    d = np.hypot(cv.x - cx, cv.y - cy) / R
    moon = cv.ell(cx, cy, R)
    seas = cv.fbm(43, 2.6, octaves=5)
    pits = cv.fbm(44, 0.9, octaves=3, ridged=True)
    mm = lut('#6a0408', '#b01010', '#ea3420', '#ff6a34', '#ffa860', '#ffe0b0')
    cv.mat(moon, mm, 0.90 - 0.34 * step(0.50, 0.70, seas) - 0.12 * (pits > 0.66) - 0.26 * d ** 5 + 0.10 * (0.5 - (cv.x - cx + cv.y - cy) / R / 2))
    cv.add(cv.blur(moon, 0.35) * (1 - moon), '#ff4a2a', 0.8)
    for y, w_, a in ((3.6, 3.6, 0.8), (7.6, 4.4, 0.75), (8.9, 3.4, 0.6)):       # torn clouds across it
        band = np.exp(-((cv.y - y - 0.25 * np.sin(cv.x * 0.9)) / 0.42) ** 2) * np.clip((clouds - 0.38) * 5, 0, 1)
        cv.over(band, '#3a0410', a)
    # hills and the castle
    far = cv.under(spline([(-0.5, 12.0), (1.6, 11.2), (3.4, 12.1), (5.6, 11.6), (8, 12.2), (10.5, 11.0)], 10))
    cv.over(far, '#5c0812')
    cv.add(cv.rim(far, 0, -1, 0.10), '#ff4a2a', 0.5)
    rock = [(-0.5, 17), (-0.5, 14.2), (1.6, 13.6), (3.6, 14.1), (4.9, 13.2), (5.5, 12.2), (9.0, 12.1), (10.5, 11.6), (10.5, 17)]
    black = cv.poly(rock, *towers(7.3, 12.3, 1.12, [(-1.25, 0.30, 1.3, 0.8), (-0.70, 0.26, 2.3, 0.85), (-0.1, 0.46, 1.3, 0), (0.42, 0.30, 3.1, 1.2), (1.05, 0.40, 1.7, 0), (1.62, 0.30, 2.4, 0.95)]))
    cv.over(black, '#0c0206')
    cv.add(cv.rim(black, -0.35, -1, 0.10), '#ff3a20', 0.6)
    cv.over(cv.dots([(7.77, 9.6, 0.10), (7.77, 10.4, 0.10), (6.52, 10.5, 0.09), (9.1, 10.4, 0.09), (8.45, 11.2, 0.09), (7.2, 11.6, 0.10), (5.9, 11.6, 0.08), (7.8, 11.5, 0.08)]), '#ffc860')
    for x, y, s_, f, deg in ((7.6, 3.2, 0.78, 0.6, -12), (2.0, 2.6, 0.55, -0.3, 10), (8.7, 5.4, 0.42, 0.2, 8), (3.1, 1.7, 0.36, 0.7, -5), (6.3, 1.9, 0.44, -0.2, 14)):
        cv.over(cv.poly(*bat(x, y, s_, f, deg)), '#100206')
    r = np.random.RandomState(3)
    for _ in range(44):
        x, y, s_ = r.uniform(0.6, 9.4), r.uniform(1, 15), r.uniform(0.03, 0.07)
        cv.glow(x, y, s_ * 6, '#ff3018', 0.7)
        cv.over(cv.dots([(x, y, s_)]), '#ffb080')
    silk = lut('#1c0008', '#4a0210', '#8c0a20', '#cc1a30', '#fa4a54', '#ffb0a4')
    sh = hammer_shape(cv, 5.25, 7.9, 7.5)
    cv.dark(cv.blur(sh, 0.30), 0.72, '#1a0004')
    hammer(cv, 4.95, 7.5, 7.5, {'front': (GOLD, 0.58), 'top': (GOLD, 0.86), 'side': (lut('#3a0404', '#7a1008', '#c43c10', '#f08a2a'), 0.52), 'hfront': (IRON, 0.62), 'hside': (IRON, 0.38), 'gfront': (GOLD, 0.55), 'gside': (GOLD, 0.30)},
           line='#140004', edge='#fff0c8', edges=0.55, bounce='#ff3a28', sheen=0.16)
    # red silk thrown over the rocks, and the ends of the band tied round the handle
    for path, w_ in (([(2.5, 9.9), (1.8, 9.2), (1.0, 9.7), (0.3, 9.0), (-0.6, 9.5)], 0.62), ([(3.0, 10.3), (3.7, 11.0), (3.4, 11.9), (4.3, 12.5), (4.1, 13.6)], 0.74)):
        ribbon(cv, spline(path, 16), w_, lambda s: 0.8 * math.sin(0.6 + 8.0 * s), silk, 0.50, 0.32, line='#1a0006')
    for i in range(3):
        x, y = 2.45 + i * 0.27, 10.5 - i * 0.36
        m = cv.stroke([(x - 0.42, y - 0.36), (x + 0.42, y + 0.30)], 0.26)
        cv.over(cv.stroke([(x - 0.42, y - 0.36), (x + 0.42, y + 0.30)], 0.36), '#1a0006')
        cv.mat(m, silk, 0.60 - 0.5 * (cv.x - x))
    top = spline([(-0.6, 12.9), (1.4, 13.5), (3.4, 12.9), (5.4, 13.9), (7.6, 13.5), (10.6, 14.6)], 14)
    m = cv.under(top)
    cv.dark(np.clip(cv.blur(cv.shift(m, 0, -0.15), 0.3), 0, 1) * (1 - m), 0.7)
    dy = cv.y - np.interp(cv.x[0], *np.array(top).T)[None]
    f = dy * 1.7 + 1.1 * np.sin(cv.x * 0.85 + 0.6) + 0.35 * cv.x + 0.5 * np.sin(cv.x * 1.9 + dy)
    fold = 0.62 * np.sin(f * 2.1) + 0.38 * np.sin(f * 4.3 + 1.2)
    cv.mat(m, silk, 0.42 + 0.36 * fold * np.abs(fold) ** 0.3 + 0.10 * np.clip(1 - dy / 0.5, 0, 1))
    cv.over(m * np.clip(1 - dy / 0.10, 0, 1), '#ff9a88', 0.8)
    for x, y, s_ in ((2.9, 4.3, 1.1), (6.6, 3.8, 0.7), (8.4, 7.2, 0.7)):
        cv.spark(x, y, s_, '#fff0d0', 0.85)


def fire(cv, base, height, t, seed=1, lump=1.5, tear=0.62, sway=0.5, turns=1):
    """Flames standing on `base` (a number or a field), about `height` high: how hot each pixel is, ≤ 0 = no fire."""
    up = (base - cv.y) / height
    w = 1 / (lump * 4)
    a = samp(tile(seed, 4, 3), cv.x * w * 0.6 + 0.3, cv.y * w * 0.45 + t * turns)
    x = cv.x + (a - 0.5) * sway * np.clip(up, 0, 1.4) * 3.2
    n1 = samp(tile(seed + 1, 4, 3), x * w * 1.15, cv.y * w * 0.50 + t * turns)
    n2 = samp(tile(seed + 2, 4, 3), x * w * 2.4 + 0.4, cv.y * w * 1.1 + 2 * t * turns)
    return 1.0 - up - (0.5 - n1) * 4.4 * tear * (0.35 + np.clip(up, 0, 1)) - (0.5 - n2) * 2.0 * tear


def bricks(cv, w, h, seed, mat, v=0.36, mortar='#0a0504'):
    """A wall of bricks: (nothing) painted over the whole picture."""
    iv = np.floor(cv.y / h)
    x = cv.x + (iv % 2) * w / 2
    iu = np.floor(x / w)
    fu, fv = (x / w - iu) * w, (cv.y / h - iv) * h
    own = np.random.RandomState(seed).uniform(-1, 1, (64, 64)).astype(F)[iv.astype(int) % 64, iu.astype(int) % 64]
    n = cv.fbm(seed, 0.5, octaves=4) - 0.5
    g = np.minimum(np.minimum(fu, w - fu), np.minimum(fv, h - fv))
    val = v + 0.10 * own + 0.5 * n + 0.14 * np.clip(1 - fv / 0.1, 0, 1) - 0.14 * np.clip(1 - (h - fv) / 0.12, 0, 1)
    cv.mat(np.ones_like(g), mat, val)
    cv.over(np.clip((0.055 - g) * cv.k + 0.5, 0, 1), mortar)


def forge(cv):
    """Ember: the hammer glowing white-hot over the anvil, the mouth of the forge roaring behind it."""
    stone = lut('#0a0506', '#1e1012', '#3a2020', '#5c3630', '#885648', '#c08a6c')
    bricks(cv, 1.35, 0.66, 5, stone, 0.34)
    cx, cy, R = 5.0, 6.7, 3.55
    d = np.hypot(cv.x - cx, cv.y - cy)
    a = np.arctan2(cv.y - cy, cv.x - cx)
    hole = np.maximum(cv.ell(cx, cy, R), cv.rect(cx - R, cy, cx + R, 17))
    big = np.maximum(cv.ell(cx, cy, R + 0.95), cv.rect(cx - R - 0.95, cy, cx + R + 0.95, 17))
    # the arch's stones
    q = np.where(cv.y < cy, a / (math.pi / 11), (cv.y - cy) / 1.0 + 40 * (cv.x > cx))
    i = np.floor(q)
    own = np.random.RandomState(8).uniform(-1, 1, 128).astype(F)[i.astype(int) % 128]
    ln = np.where(cv.y < cy, math.pi / 11 * np.maximum(d, 0.1), 1.0)
    g = np.minimum(q - i, 1 - (q - i)) * ln
    side = np.where(cv.y < cy, d, np.abs(cv.x - cx))
    into = np.minimum(side - R, R + 0.95 - side)
    n = cv.fbm(51, 0.5, octaves=4) - 0.5
    arch = big * (1 - hole)
    cv.dark(np.clip(cv.blur(big, 0.25) * 1.2, 0, 1) * (1 - big), 0.7)
    cv.mat(arch, stone, 0.50 + 0.12 * own + 0.4 * n - 0.16 * (into - 0.4) + 0.20 * np.clip(1 - into / 0.12, 0, 1) * np.where(side > R + 0.5, 1, -1))
    cv.over(arch * np.clip((0.06 - g) * cv.k + 0.5, 0, 1), '#080304')
    # what burns inside
    cv.over(hole, pick(FIRE, 0.10 + 0.26 * np.clip((cv.y - 3.5) / 9, 0, 1)))
    cv.add(hole * np.clip(1 - np.hypot((cv.x - 5) / 4.2, (cv.y - 12.5) / 8.5), 0, 1) ** 1.2, '#ff6a10', 0.9)
    heat = fire(cv, 14.6, 7.2, 0.30, 5, 1.6)
    v = np.clip(heat * 0.62, 0, 0.93)
    cv.over(hole * np.clip(heat * 5, 0, 1), pick(FIRE, 0.22 + 0.78 * v))
    cv.dark(hole * np.clip(1 - cv.deep(hole) / 0.7, 0, 1), 0.55)
    inner = np.clip(1 - (into) / 0.5, 0, 1) * arch           # the fire's light on the inside of the arch
    cv.add(inner, '#ff7a1a', 0.75)
    cv.add(np.clip(1 - np.hypot((cv.x - 5) / 6.5, (cv.y - 11.5) / 8), 0, 1) * (1 - hole), '#ff5a0a', 0.42)
    # the anvil
    anvil = spline([(1.2, 12.5), (2.6, 12.35)], 4) + [(8.4, 12.35), (8.4, 13.35)] + spline([(7.4, 13.5), (6.5, 14.0), (6.4, 14.6), (7.6, 15.3)], 6) + [(7.6, 16.5), (2.6, 16.5)] + spline([(2.6, 15.3), (3.7, 14.6), (3.6, 14.0), (2.9, 13.5), (1.2, 12.5)], 6)
    m = cv.poly(anvil)
    cv.over(np.clip(cv.blur(m, 0.06) * 3, 0, 1), '#060304')
    cv.mat(m, IRON, 0.32 + 0.42 * cv.form(m, 0.35, 0.05) + 0.3 * n)
    top = cv.poly([(1.25, 12.5), (2.6, 12.33), (8.4, 12.33), (8.4, 12.62), (2.4, 12.66)])
    cv.mat(top, FIRE, 0.66 + 0.24 * np.exp(-((cv.x - 6.2) / 1.8) ** 2))
    cv.add(cv.rim(m, 0, -1, 0.14), '#ff8a2a', 0.8)
    r = np.random.RandomState(6)
    for _ in range(70):
        a_ = r.uniform(-math.pi, 0)
        q = r.uniform(0, 1) ** 0.7
        x, y = 6.3 + math.cos(a_) * q * 5.2, 12.2 + math.sin(a_) * q * 9
        if 0.5 < x < 9.5 and y > 0.7:
            s_ = r.uniform(0.03, 0.075)
            cv.glow(x, y, s_ * 6, '#ff7a14', 0.8)
            ln = r.uniform(0.0, 0.35)
            cv.over(cv.stroke([(x, y), (x + math.cos(a_) * ln, y + math.sin(a_) * ln)], s_ * 1.7, s_), '#ffe8a0')
    # the hammer: hot from its face to its neck
    sh = hammer_shape(cv, 5.1, 7.3, 8.1)
    cv.over(np.clip(cv.blur(sh, 0.5) * 1.3, 0, 1), '#1c0402', 0.75)
    cv.add(cv.blur(sh, 0.9) * (1 - sh), '#ff7a1c', 0.75)
    hot = lut('#a02004', '#f0560a', '#ff941e', '#ffcc58', '#fff0b4', '#fffdf0')
    hammer(cv, 5.1, 7.0, 8.1, {'front': (hot, 0.60), 'top': (hot, 0.88), 'side': (hot, 0.30), 'hfront': (WOOD, 0.52), 'hside': (WOOD, 0.30), 'gfront': (IRON, 0.56), 'gside': (IRON, 0.34)}, line='#1c0402', edge='#ffffff', edges=0.6, bounce='#ff7a18', sheen=0.12)
    cv.glow(6.2, 12.3, 1.9, '#ffb040', 0.9, 2.2)
    cv.spark(6.2, 12.3, 1.9, '#fff4d0', 1.0)
    for x, y, s_ in ((2.9, 3.9, 1.1), (8.1, 6.3, 0.7)):
        cv.spark(x, y, s_, '#fffbe8', 0.8)


# ───────────────────────────── the seven moving ones made anew ─────────────────────────────
# From here on a scene is prepared once and hands back paint(t).
def keys(t, *pts):
    """A value that goes through (when, what) with soft turns, round the loop."""
    t %= 1
    p = [*pts, (pts[0][0] + 1, pts[0][1])]
    if t < p[0][0]:
        t += 1
    for (a, va), (b, vb) in zip(p, p[1:]):
        if a <= t <= b:
            q = (t - a) / max(b - a, 1e-6)
            return va + (vb - va) * q * q * (3 - 2 * q)
    return pts[0][1]


def embers(cv, t, n, seed, col='#ffb040', x=(0.6, 9.4), y=(15.4, 0.8), size=(0.03, 0.075), sway=0.5, halo=0.8, hot='#fff0b8', most=2):
    """Points of light that rise (or fall) without end."""
    r = np.random.RandomState(seed)
    spots = []
    for _ in range(n):
        ph, x0, sp, s_, w = r.uniform(), r.uniform(*x), r.randint(1, most + 1), r.uniform(*size), r.uniform()
        q = (ph + t * sp) % 1
        v = math.sin(q * math.pi) ** 0.6
        spots.append((x0 + sway * math.sin(TAU * (q + w)), y[0] + (y[1] - y[0]) * q, s_ * (0.5 + 0.7 * v), v))
    m = cv.dots(spots)
    cv.add(cv.blur(m, 0.13), col, 2.2 * halo)
    cv.over(m, hot)


def sparks(cv):
    """Sparks: the hammer comes down on the anvil and the iron spits gold."""
    r = np.random.RandomState(31)
    vio = lut('#07020f', '#160a30', '#2c1658', '#50309a', '#8a5ce0', '#c8a8ff', '#f4ecff')
    hx_, hy = 6.25, 11.25                     # where it strikes
    d = np.hypot(cv.x - hx_, cv.y - hy)
    base = cv.new()
    bricks(base, 1.5, 0.75, 9, lut('#05030c', '#110a22', '#231742', '#3a2a66', '#5e4a98', '#9a86d4'), 0.40, '#030208')
    base.c *= (0.62 + 0.5 * np.clip(1 - np.hypot(cv.x - 5, cv.y - 6) / 8, 0, 1))[..., None]
    # a round window with the night in it
    wx, wy, wr = 3.3, 4.6, 2.35
    pane = cv.ell(wx, wy, wr)
    base.over(cv.ell(wx, wy, wr + 0.42), '#08040f')
    rim_ = cv.ring(wx, wy, wr + 0.2, 0.36)
    base.mat(rim_, vio, 0.44 - 0.25 * ((cv.x - wx) * 0.5 + (cv.y - wy) * 0.8) / wr)
    base.over(pane, pick(vio, 0.42 + 0.10 * (wy - cv.y) + 0.30 * (cv.fbm(66, 1.8, octaves=4) - 0.5)))
    base.over(cv.ell(wx + 0.75, wy - 0.7, 0.78) * pane, '#f6f0ff')
    base.over(cv.ell(wx + 0.42, wy - 0.86, 0.68) * pane, pick(vio, 0.52))
    base.over(cv.dots([(r.uniform(1, 5.6), r.uniform(2.3, 7), 0.045) for _ in range(16)]) * pane, '#ffffff')
    base.over(np.maximum(cv.rect(wx - 0.10, wy - wr, wx + 0.10, wy + wr), cv.rect(wx - wr, wy - 0.10, wx + wr, wy + 0.10)) * pane, '#0a0614')
    base.dark(np.clip((cv.y - 12) / 4, 0, 1), 0.7)
    # the anvil
    anvil = spline([(2.3, 11.9), (3.5, 11.65)], 4) + [(9.0, 11.65), (9.0, 12.75)] + spline([(8.2, 12.95), (7.5, 13.5), (7.4, 14.2), (8.5, 14.9)], 6) + [(8.5, 17), (3.7, 17)] + spline([(3.7, 14.9), (4.8, 14.2), (4.7, 13.5), (4.0, 12.95), (2.3, 11.9)], 6)
    m = cv.poly(anvil)
    form = cv.form(m, 0.4, 0.05)
    base.over(np.clip(cv.blur(m, 0.07) * 3, 0, 1), '#040208')
    base.mat(m, vio, 0.34 + 0.42 * form + 0.12 * (cv.fbm(5, 0.4, octaves=3) - 0.5))
    top = cv.poly([(2.4, 11.88), (3.5, 11.62), (9.0, 11.62), (9.0, 11.92), (3.4, 11.98)])
    base.mat(top, vio, 0.78)
    arim = cv.rim(m, 0.0, -1, 0.16)
    lit_ = np.clip(1 - d / 8.5, 0, 1) ** 1.6
    ray = rays(cv, hx_, hy, 11, 7, 12)
    sprk = []
    for i in range(130):
        a = -math.pi / 2 + r.normal(0, 0.72)
        sprk.append((a, r.uniform(5, 23), r.uniform(0.45, 0.98), r.uniform(0.05, 0.12), r.uniform(-0.6, 0.6)))
    gx, gy = -0.42, 0.46       # the end of the grip, from the hammer's middle

    def paint(t):
        q = cv.new()
        q.c = base.c.copy()
        hit = 0.85 * math.exp(-t * 11)                     # the flash of the blow
        warm = 0.22 + 0.10 * math.sin(TAU * 2 * t) + 1.0 * math.exp(-t * 5)
        s_ = flow(tile(61, 4, 5), cv.x / 14, cv.y / 11, 0.05, 0.22, t)
        q.add(np.clip(s_ - 0.52, 0, 1) * np.clip(1.2 - cv.y / 13, 0, 1), '#8a60ff', 0.8)
        q.add(lit_, '#ff9a30', 0.30 * warm + 0.10)
        q.add(ray, '#ffc050', 0.75 * hit)
        q.add(arim, '#ffb040', 0.35 + 1.0 * warm)
        # the glowing iron on it
        b = cv.poly([(4.6, 11.35), (7.8, 11.35), (7.8, 11.72), (4.6, 11.72)])
        q.over(b, pick(FIRE, np.clip(0.95 - np.abs(cv.x - hx_) * 0.26 + 0.2 * hit, 0, 0.99)))
        q.glow(hx_, hy, 3.2, '#ff8a20', 0.5 + 0.4 * warm)
        # the hammer: up slowly, down at once
        deg = keys(t, (0.0, 22), (0.10, 9), (0.46, -25), (0.72, -29), (0.90, -8)) if t < 0.90 else -8 + 30 * ((t - 0.90) / 0.10) ** 1.4
        w = 6.7
        px, py = 1.15, 10.75
        c, s2 = math.cos(math.radians(deg)), math.sin(math.radians(deg))
        cx, cy = px - (gx * c - gy * s2) * w, py - (gx * s2 + gy * c) * w
        sh = hammer_shape(cv, cx + 0.25, cy + 0.35, w, deg)
        q.dark(cv.blur(sh, 0.25), 0.6)
        if t > 0.90:         # it leaves a trail
            for i in range(1, 5):
                dd = deg - i * 5
                c2, s3 = math.cos(math.radians(dd)), math.sin(math.radians(dd))
                q.add(hammer_shape(cv, px - (gx * c2 - gy * s3) * w, py - (gx * s3 + gy * c2) * w, w, dd), '#ffb050', 0.10)
        hammer(q, cx, cy, w, of(GOLD, 0.60, 0.86, 0.34, WOOD, (0.66, 0.40), (0.42, 0.24)), deg, line='#07020f', edge='#fff6d0', edges=0.6, bounce=hx('#ff9a30') * (0.4 + 0.9 * warm), sheen=0.12)
        # what flies off
        lines, dots_ = [], []
        for a, v, life, sz, drag in sprk:
            u = t / life
            if u >= 1:
                continue
            def where(tt):
                k = (1 - math.exp(-2.6 * tt)) / 2.6
                return hx_ + math.cos(a) * v * k * 1.05 + drag * tt, hy + math.sin(a) * v * k + 9.0 * tt * tt
            tt = t * 1.0
            p1, p0 = where(tt + 0.012), where(max(0, tt - 0.040 * (1 - u * 0.4)))
            f = 1 - u ** 2
            lines.append((([p0, p1]), sz * 0.7 * f, sz * 2.0 * f))
            dots_.append((*p1, sz * f))
        if lines:
            m_ = cv.stroke(*lines[0], *lines[1:])
            q.add(cv.blur(m_, 0.14), '#ff9a20', 1.7)
            q.over(m_, '#ffd870')
            q.over(cv.dots(dots_), '#fffbe0')
        if hit > 0.05:
            q.glow(hx_, hy, 3.4, '#ffd890', 1.0 * hit, 2.6)
            q.spark(hx_, hy, 4.2 * hit ** 0.4, '#fffbe8', 1.5 * hit, 0.05)
            q.add(cv.ring(hx_, hy, 0.6 + 7 * t, 0.20) * (cv.y < 11.7), '#ffd080', 0.9 * hit)
        embers(q, t, 26, 5, '#b070ff', y=(14.5, 0.8), hot='#ecd8ff')
        return q
    return paint


def flame(cv):
    """Flame: a great fire in a bronze brazier between the columns of a temple."""
    base = cv.new()
    stone = lut('#080304', '#1c0a0a', '#3a1814', '#62301f', '#9a5a34', '#d89a60', '#ffd8a0')
    n = cv.fbm(71, 1.1, octaves=5) - 0.5
    base.mat(np.ones_like(cv.x), stone, 0.24 + 0.3 * n - 0.012 * cv.y)
    # a niche behind the fire
    niche = np.maximum(cv.ell(5, 4.6, 3.0, 3.2), cv.rect(2.0, 4.6, 8.0, 17))
    base.over(np.clip(cv.blur(niche, 0.12) * 1.8, 0, 1), '#0a0303')
    base.over(niche, pick(stone, 0.10 + 0.16 * n + 0.014 * cv.y))
    for i in range(3):
        r_ = 3.0 + 0.30 + i * 0.36
        m = np.maximum(cv.ell(5, 4.6, r_ + 0.13, r_ + 0.33), cv.rect(5 - r_ - 0.13, 4.6, 5 + r_ + 0.13, 17)) - np.maximum(cv.ell(5, 4.6, r_ - 0.13, r_ + 0.07), cv.rect(5 - r_ + 0.13, 4.6, 5 + r_ - 0.13, 17))
        base.mat(np.clip(m, 0, 1), stone, 0.42 - i * 0.07 + 0.2 * n)
    cols = np.zeros_like(cv.x)
    for fl in (1, -1):
        X = cv.x if fl == 1 else cv.w - cv.x
        c = cv.rect(-1, 0, 11, 17) * (np.abs(X - 1.05) < 0.78)
        u = (X - 1.05) / 0.78
        flute = np.sin(np.arcsin(np.clip(u, -1, 1)) * 7)
        base.over(np.clip(cv.blur(c.astype(F), 0.14) * 1.6, 0, 1), '#060202')
        base.mat(c, stone, 0.40 + 0.26 * u + 0.13 * flute + 0.14 * n)
        for y0, h_ in ((1.55, 0.5), (14.2, 0.7)):
            cap = cv.rect(-1, y0, 11, y0 + h_) * (np.abs(X - 1.05) < 1.02)
            base.mat(cap, stone, 0.56 + 0.2 * u - 0.4 * (cv.y - y0) / h_)
        cols = np.maximum(cols, c)
    floor = cv.under([(-1, 14.6), (11, 14.6)])
    base.mat(floor, stone, 0.40 + 0.3 * n - 0.10 * (cv.y - 14.6) + 0.10 * np.sin(cv.x * 4.2))
    side_ = np.clip(1 - np.hypot((cv.x - 5) / 6.2, (cv.y - 7.5) / 9.5), 0, 1)
    # the brazier: a bowl with a rim, chains, feet like claws
    b = cv.poly(spline([(1.85, 11.0), (2.3, 12.4), (3.6, 13.4), (5, 13.65), (6.4, 13.4), (7.7, 12.4), (8.15, 11.0)], 8) + [(1.85, 11.0)])
    foot = cv.poly([(4.45, 13.4), (5.55, 13.4), (5.35, 14.4), (6.5, 15.3), (3.5, 15.3), (4.65, 14.4)])
    legs = np.maximum(cv.stroke(spline([(2.9, 12.8), (2.2, 13.8), (2.7, 14.8), (1.9, 15.5)], 8), 0.52, 0.30), cv.stroke(spline([(7.1, 12.8), (7.8, 13.8), (7.3, 14.8), (8.1, 15.5)], 8), 0.52, 0.30))
    lip = cv.poly([(1.45, 10.62), (8.55, 10.62), (8.4, 11.32), (1.6, 11.32)])
    whole = np.clip(b + foot + legs + lip, 0, 1)
    base.over(np.clip(cv.blur(whole, 0.08) * 2.6, 0, 1), '#080202')
    base.mat(np.maximum(foot, legs), BRONZE, 0.44 + 0.55 * cv.form(np.maximum(foot, legs), 0.25, 0.04))
    u = (cv.x - 5) / 3.15
    base.mat(b, BRONZE, 0.62 - 0.34 * np.abs(u) ** 1.6 - 0.16 * (cv.y - 11.2) + 0.12 * np.sin(np.arcsin(np.clip(u, -1, 1)) * 14))
    base.mat(lip, BRONZE, 0.66 + 0.5 * cv.form(lip, 0.2, 0.03) - 0.18 * np.abs(u))
    base.over(cv.dots([(2.1 + i * 0.725, 10.97, 0.12) for i in range(9)]), pick(BRONZE, 0.2))
    base.mat(cv.dots([(2.08 + i * 0.725, 10.94, 0.09) for i in range(9)]), BRONZE, 0.95)
    for x, mat in ((5, RUBY), (3.3, AMBER), (6.7, AMBER)):
        jewel(base, x, 12.25, 0.42 if x == 5 else 0.30, mat, 6, 0, 0.6, 1.1, glow=0.4)
    rimlit = cv.rim(whole, 0, -1, 0.14)
    colrim = cols * np.clip(1 - np.abs(np.abs(cv.x - 5) - 3.35) / 0.5, 0, 1)

    def paint(t):
        q = cv.new()
        q.c = base.c.copy()
        fl = 1 + 0.10 * math.sin(TAU * 2 * t) + 0.07 * math.sin(TAU * 5 * t + 1)
        q.add(side_ ** 1.5, '#ff6a14', 0.62 * fl)
        q.add(colrim, '#ff7a26', 0.22 * fl)
        q.add(floor * np.clip(1 - np.abs(cv.x - 5) / 4.5, 0, 1), '#ff7a20', 0.35 * fl)
        up = np.clip((11.0 - cv.y) / 9.6, 0, 1.3)
        w = 1 / 7.0
        a = samp(tile(5, 4, 3), cv.x * w * 0.5 + 0.3, cv.y * w * 0.42 + t)
        x = cv.x - 5 + (a - 0.5) * 4.2 * up
        half = np.interp(up, (0, 0.10, 0.28, 0.5, 0.75, 0.95, 1.3), (2.9, 3.15, 2.85, 2.10, 1.15, 0.45, 0.1)).astype(F)
        n1 = samp(tile(6, 4, 3), x * w * 1.9, cv.y * w * 0.55 + t)
        n2 = samp(tile(7, 4, 3), x * w * 3.4, cv.y * w * 1.0 + 2 * t)
        heat = 1.16 - (np.abs(x) / half) ** 1.6 - (0.5 - n1) * 2.3 * (0.32 + 0.6 * up) - (0.5 - n2) * 1.5 * (0.3 + 0.8 * up) - 1.6 * np.clip(up - 0.72, 0, 1)
        heat = heat * np.clip((11.15 - cv.y) * 3, 0, 1)
        v = np.clip(heat * 0.62, 0, 1) * np.clip(1.10 - 0.50 * up, 0, 1)
        q.over(np.clip(heat * 6, 0, 1), pick(FIRE, 0.34 + 0.64 * v))
        core = np.clip(heat - 0.55, 0, 1) * np.clip(1 - up * 1.35, 0, 1)
        q.add(core, '#ffd070', 0.30)
        q.add(cv.blur(np.clip(heat, 0, 1), 0.7), '#ff5a10', 0.42)
        q.add(rimlit, '#ffb050', 1.0 * fl)
        # the lip again: the fire stands in the bowl
        coals = cv.rect(1.9, 10.45, 8.1, 10.72)
        q.over(coals, pick(FIRE, 0.62 + 0.36 * samp(tile(9, 8, 3), cv.x / 5, np.full_like(cv.x, 0.3) + 0) ** 0.7))
        embers(q, t, 60, 12, '#ff7a14', x=(1.6, 8.4), y=(11, 0.8), sway=0.9, hot='#ffe08a')
        return q
    return paint


def waves(cv):
    """Waves: a breaker curling over the rising sun, a small boat in the ring of water."""
    cx, cy = 4.15, 6.7                         # the middle of the curl
    sea = lut('#021c3a', '#04406e', '#0874a6', '#16a6c8', '#52d6de', '#a8f4ea', '#f4fffb')
    dx, dy = cv.x - cx, cv.y - cy
    r = np.hypot(dx, dy * 0.96)
    a = np.arctan2(dy, dx)                      # 0 to the right, grows downwards
    up = (math.pi / 2 - a) % TAU                # 0 in the trough, π/2 on the wall, π over the curl, 1.5π at the lip's end
    inner = 2.45 + 0.52 * np.cos(up * 1.0 + 0.5) * 0.4 + 0.30 * up / TAU + 0.15
    outer = np.interp(up, (0, 0.9, 1.5, 2.2, 2.9, 3.6, 4.2, 4.75, 5.05), (9, 9, 7.6, 5.4, 4.45, 3.95, 3.55, 3.05, 2.6)).astype(F)
    far = step(0.0, 0.5, 5.02 - up) * step(0.10, 0.85, up)        # out of the trough it rises little by little
    base = cv.new()
    base.sky((0, '#1c3c8c'), (0.16, '#5a5cae'), (0.30, '#c8688e'), (0.42, '#f08a5c'), (0.50, '#ffb45a'), (1, '#ff9a5a'))
    puffs = cv.fbm(81, 2.6, octaves=5, sx=1.7)
    base.over(step(0.52, 0.74, puffs) * np.clip(1.1 - cv.y / 9, 0, 1), '#ffc49a', 0.55)
    sx, sy = 4.05, 7.0
    base.glow(sx, sy, 4.2, '#ffb040', 0.42, 1.6)
    base.add(rays(cv, sx, sy, 10, 3, 7), '#ffd890', 0.16)
    base.over(cv.ell(sx, sy, 1.62), '#fff3b0')
    base.over(cv.ell(sx, sy, 1.40), '#fffbe6')
    # the open sea behind, the sun's road on it
    seafar = cv.under([(-1, 7.75), (11, 7.75)])
    boat = [[(3.25, 7.72), (5.15, 7.62), (4.8, 8.12), (3.6, 8.14)], [(4.18, 5.55), (4.26, 5.55), (4.26, 7.7), (4.18, 7.7)], [(4.32, 5.65), (5.10, 7.35), (4.32, 7.42)], [(4.12, 5.95), (4.12, 7.42), (3.45, 7.40)]]
    ring_t = tile(82, 4, 4, ridged=True)
    soft_t = tile(83, 4, 5)

    def paint(t):
        q = cv.new()
        q.c = base.c.copy()
        g = flow(soft_t, cv.x / 10, np.sqrt(np.clip(cv.y - 7.7, 0, 9)) * 0.8, 0.0, 0.22, t)
        q.mat(seafar, sea, 0.42 + 0.9 * (g - 0.5) - 0.03 * (cv.y - 8))
        road = seafar * np.exp(-((cv.x - sx) / (0.55 + 0.42 * (cv.y - 7.7))) ** 2) * step(0.46, 0.62, g)
        q.over(road, '#fff2b8', 0.9)
        rock_ = 3.5 * math.sin(TAU * t)
        for i, p in enumerate(boat):
            p = turn(p, rock_, 4.2, 7.9, dy=0.10 * math.cos(TAU * t))
            q.over(cv.poly(p), ('#5a2a18', '#3a1c12', '#fff4e4', '#ffd8b8')[i])
        # the breaker: water runs up its wall and over
        # along = how far round the curl, across = how far from its inner edge
        lip = inner + 0.16 * np.sin(up * 9 - TAU * 2 * t) + 0.10 * np.sin(up * 17 - TAU * 3 * t)
        out_ = outer + 0.12 * np.sin(up * 7 - TAU * t) + 0.08 * np.sin(up * 15 - TAU * 2 * t)
        m = np.clip((r - lip) * cv.k * 0.8, 0, 1) * np.clip((out_ - r) * cv.k * 0.8, 0, 1) * far
        across = (r - inner) / np.maximum(outer - inner, 0.3)
        s1 = samp(ring_t, up / TAU * 1.0 - t, np.sqrt(np.clip(r - 1.6, 0, 9)) * 0.62 + up * 0.045)
        s2 = samp(ring_t, up / TAU * 2.0 - t + 0.3, np.sqrt(np.clip(r - 1.6, 0, 9)) * 1.3 + up * 0.08)
        val = 0.34 + 0.30 * np.clip((up - 0.9) / 2.2, 0, 1) - 0.16 * np.clip(across, 0, 1) + 0.55 * (s1 - 0.5) + 0.30 * (s2 - 0.5)
        val += 0.24 * np.exp(-((r - inner) / 0.8) ** 2)                        # the sun shines through the thin wall
        q.over(np.clip(cv.blur(m, 0.10) * 1.4, 0, 1) * (1 - m) * 0.7, '#0a5a86')
        q.mat(m, sea, val)
        q.add(m * np.exp(-((r - inner) / 1.0) ** 2) * np.clip(1 - np.abs(up - 2.0) / 2.6, 0, 1), '#ffd070', 0.20)
        q.over(m * step(0.60, 0.72, 0.6 * s1 + 0.4 * s2), '#eafffb', 0.8)
        # foam: along the crest, thick at the end of the lip
        edge = np.minimum(np.abs(r - lip) * 1.6 * (1.15 - 0.30 * np.clip(up - 2.4, 0, 2)), np.abs(out_ - r) * (1.0 - 0.10 * np.clip(up - 1, 0, 3)))
        fz = samp(soft_t, up / TAU * 2 - t, r * 0.36) * 0.5 + samp(soft_t, up / TAU * 5 - 2 * t, r * 0.8) * 0.5
        width = 0.09 + 0.13 * np.clip(up - 1.6, 0, 3.2)
        foam = m * step(0.0, 0.12, width * (0.35 + 1.3 * fz) - edge * 0.9) * (up > 1.1)
        q.over(np.clip(cv.blur(foam, 0.05), 0, 1) * m, '#9adce8', 0.5)
        q.over(foam, '#ffffff', 0.98)
        # fingers of foam thrown forward, spray
        rr = np.random.RandomState(8)
        dots_ = []
        for i in range(90):
            u0, sp, d0, sz, ph = rr.uniform(2.5, 4.95), rr.uniform(0.5, 2.4), rr.uniform(-0.2, 0.5), rr.uniform(0.05, 0.15), rr.uniform()
            k = (t + ph) % 1
            uu = u0 + 0.35 * k
            r0 = float(np.interp(uu, (2.2, 2.9, 3.6, 4.2, 4.75, 5.3), (5.4, 4.45, 3.95, 3.55, 3.05, 2.6)))
            if i % 3 == 0:                      # falls off the lip into the ring
                r0 = 2.7 - 0.2
                x, y = cx + math.sin(uu) * r0 - 0.2 * k, cy + math.cos(uu) * r0 + 2.6 * k * k + 0.2 * k
            else:
                rad = r0 + d0 + sp * k * 0.7
                x, y = cx + math.sin(uu) * rad - 0.7 * k, cy + math.cos(uu) * rad + 1.5 * k * k
            dots_.append((x, y, sz * (1 - k * 0.7)))
        q.over(cv.dots(dots_), '#ffffff', 0.95)
        # the water in front, drifting
        for i, (y0, amp, sp, v0) in enumerate(((12.3, 0.45, 1, 0.42), (13.5, 0.5, -1, 0.32), (14.8, 0.45, 1, 0.22))):
            top = y0 + amp * np.sin(TAU * (cv.x / 10 * (1 + i % 2) + sp * t) + i * 2) + 0.18 * np.sin(TAU * (cv.x / 10 * 3 - sp * t) + i)
            mm = np.clip((cv.y - top) * cv.k * 0.8, 0, 1)
            nn = samp(ring_t, cv.x / 10 + sp * t, (cv.y - top) * 0.22 + i * 0.3)
            q.mat(mm, sea, v0 + 0.55 * (nn - 0.5) + 0.12 * np.clip(1 - (cv.y - top) / 0.8, 0, 1))
            q.over(mm * step(0.0, 0.10, 0.07 + 0.55 * np.clip(nn - 0.5, 0, 1) - (cv.y - top) * 0.55), '#f4fffd', 0.95)
            q.over(mm * step(0.63, 0.72, nn), '#8ae4ea', 0.5)
        return q
    return paint


def galaxy(cv):
    """Galaxy: a great spiral wheeling over a hill, somebody small looking at it through a telescope."""
    cx, cy, tilt, sq, R = 5.0, 6.0, -30.0, 0.60, 6.6
    c, s_ = math.cos(math.radians(tilt)), math.sin(math.radians(tilt))
    dx, dy = cv.x - cx, cv.y - cy
    u, v = dx * c + dy * s_, (dy * c - dx * s_) / sq
    r = np.hypot(u, v)
    a = np.arctan2(v, u)
    wind = a - 2.15 * np.log(np.maximum(r, 0.12))
    arm = np.clip(np.cos(wind * 2) * 0.5 + 0.5, 0, 1)
    arm2 = np.clip(np.cos(wind * 2 + 1.9) * 0.5 + 0.5, 0, 1) ** 3 * 0.6
    fall = np.exp(-r / 3.0) * np.clip((R - r) / 1.6, 0, 1)
    base = cv.new()
    base.sky((0, '#05031a'), (0.4, '#0e0834'), (0.75, '#2a1258'), (1, '#5a2478'))
    neb = cv.fbm(91, 3.4, octaves=5)
    base.add(np.clip(neb - 0.48, 0, 1) ** 1.2, '#c03aa8', 0.85)
    base.add(np.clip(cv.fbm(92, 3.0, octaves=5) - 0.52, 0, 1) ** 1.2, '#2a6aff', 0.85)
    rr = np.random.RandomState(5)
    sky_ = [(rr.uniform(0.4, 9.6), rr.uniform(0.4, 13), rr.choice((0.025, 0.035, 0.05), p=(0.6, 0.3, 0.1)), rr.uniform(0.4, 1)) for _ in range(150)]
    base.over(cv.dots(sky_), '#dfe6ff')
    big = [(rr.uniform(0.9, 9.1), rr.uniform(0.9, 11.5), rr.uniform(0.35, 0.8), rr.uniform(), rr.choice(('#ffffff', '#bcd6ff', '#ffd2f0'))) for _ in range(9)]
    orbit = [(rr.uniform(0.5, 5.4), rr.uniform(0, 1), rr.choice((0.03, 0.045, 0.065), p=(0.5, 0.35, 0.15)), rr.randint(3)) for _ in range(120)]
    cold, warm = lut('#0a0830', '#2a1e8a', '#5440dc', '#7a86ff', '#a8c4ff', '#d8ecff'), lut('#2a0830', '#7a1a78', '#d848b0', '#ff9ad0', '#ffe0f0', '#ffffff')
    dust = tile(93, 8, 5)
    hill = cv.under(spline([(-0.5, 14.6), (1.6, 13.7), (3.6, 13.0), (5.4, 13.05), (7.4, 13.9), (10.5, 14.7)], 12))
    # the watcher bent to a telescope on its three legs
    ox, oy = 3.35, 13.25
    who = cv.poly(*[at(q, ox, oy, 1.25) for q in (
        spline([(-0.36, 0.1), (-0.40, -0.70), (-0.30, -1.15), (0.02, -1.36), (0.34, -1.10), (0.30, -0.6), (0.34, 0.1)], 6, True),      # a long coat
        [(0.02, -1.22), (0.92, -1.36), (0.95, -1.18), (0.20, -0.86)], [(-0.20, -1.22), (-0.95, -0.98), (-1.42, -0.46), (-1.02, -0.62), (-0.28, -0.90)])])     # an arm, a scarf in the wind
    who = np.maximum(who, cv.dots([(ox + 0.14, oy - 1.98, 0.36)]))
    tx, ty = 5.35, 11.65
    who = np.maximum(who, cv.stroke([(tx - 1.25, ty + 0.42), (tx + 0.2, ty - 0.26), (tx + 1.45, ty - 0.86)], 0.24, 0.62, ([(tx, ty), (tx - 0.85, 13.3)], 0.16, 0.13), ([(tx, ty), (tx + 0.1, 13.3)], 0.16, 0.13), ([(tx, ty), (tx + 1.0, 13.6)], 0.16, 0.13)))
    front = np.clip(hill + who, 0, 1)
    edge = cv.rim(front, 0.25, -1, 0.11)
    grass = cv.fbm(95, 0.35, octaves=2, sx=0.5)

    def paint(t):
        q = cv.new()
        q.c = base.c.copy()
        # the disc: its arms stand, the dust and the stars in them go round
        n = 0
        for k in (0, 1):
            st = (t + k * 0.5) % 1
            w_ = 1 - abs(2 * st - 1)
            aa = a + (st - 0.5) * 1.5 / (0.6 + r * 0.55) + k * 2.1
            n = n + w_ / math.sqrt(t_norm(t)) * (samp(dust, r * np.cos(aa) * 0.075 + 0.5, r * np.sin(aa) * 0.075 + 0.5) - 0.5)
        n = np.clip(n + 0.5, 0, 1)
        lit = fall * (0.12 + 0.95 * arm ** 1.8 + 0.30 * arm2) * (0.15 + 1.5 * n)
        q.c += pick(cold, np.clip(lit * 1.15, 0, 1)) * np.clip(lit * 2.4, 0, 1)[..., None] * 0.85
        knots = fall * arm ** 3 * step(0.60, 0.80, n)
        q.c += pick(warm, 0.62) * (knots * 1.9)[..., None]
        lane = np.clip(np.cos(wind * 2 - 0.95), 0, 1) ** 5 * np.clip(fall * 2.4, 0, 1) * step(0.40, 0.62, 1 - n + 0.1)
        q.dark(lane, 0.60, '#1a0420')
        core = np.exp(-(r / 0.95) ** 1.3)
        q.add(core, '#ffb870', 0.80)
        q.add(np.exp(-(np.hypot(dx, dy) / 0.42) ** 1.5), '#fff6e0', 1.1)
        q.add(np.exp(-np.hypot(dx, dy) / 2.2), '#ff8ac0', 0.22)
        # stars on their orbits: each comes to where the next one was
        spots = ([], [], [])
        for rad, ph, sz, col in orbit:
            m_ = max(5, int(3 + rad * 2.2))
            for j in range(m_ if rad > 1 else 3):
                an = TAU * (ph + (j + t) / m_) if rad > 1 else TAU * (ph + (j + t) / 3)
                x_, y_ = rad * math.cos(an), rad * math.sin(an) * sq
                w2 = an - 2.15 * math.log(rad)
                b_ = 0.35 + 0.65 * (0.5 + 0.5 * math.cos(2 * w2)) ** 1.5
                if (j * 7 + int(ph * 50)) % 3 == 0 or b_ > 0.75:
                    spots[col].append((cx + x_ * c - y_ * s_, cy + x_ * s_ + y_ * c, sz, b_))
        for sp, col in zip(spots, ('#ffffff', '#c8d8ff', '#ffd0ec')):
            q.add(cv.dots(sp), col, 0.95)
        for x_, y_, s2, ph, col in big:
            q.spark(x_, y_, s2 * (0.65 + 0.35 * math.sin(TAU * (t + ph))), col, 0.7 + 0.3 * math.sin(TAU * (t + ph)), 0.06)
        # a falling star
        k = (t - 0.35) / 0.30
        if 0 < k < 1:
            x_, y_ = 8.8 - 4.6 * k, 1.4 + 2.6 * k
            q.add(cv.stroke([(x_ + 2.0 * min(1, k * 2), y_ - 1.13 * min(1, k * 2)), (x_, y_)], 0.01, 0.13), '#ffffff', math.sin(k * math.pi))
        q.over(front, pick(lut('#04020e', '#0c0624', '#1c0e44'), 0.4 + 0.8 * (grass - 0.5)))
        q.add(edge, '#d08aff', 0.75)
        q.glow(tx + 1.5, ty - 0.9, 0.8, '#a8d0ff', 0.7)
        return q
    return paint


def t_norm(t):
    """How strong two copies laid over one another are, half a loop apart (see flow)."""
    a = 1 - abs(2 * (t % 1) - 1)
    return a * a + (1 - a) ** 2


def curtain(cv, t, y0, amp, seed, phase, long, low, high, k):
    """One curtain of the northern lights: sharp below, its rays fading far up, folds running along it."""
    x = cv.x / 10
    crest = y0 + amp * np.sin(TAU * (x * 1.0 + t + phase)) + amp * 0.45 * np.sin(TAU * (x * 2.0 - t + phase * 2.3))
    fold = 0.5 + 0.5 * np.sin(TAU * (x * 2.0 + 0.35 * np.sin(TAU * (x + t + phase)) + phase) + 1.2)
    ray = flow(tile(seed, 16, 3), x * 1.1 + 0.05 * np.sin(TAU * (x * 1.5 + t)), np.full_like(x, 0.31 * phase), 0.10, 0.0, t)
    d = cv.y - crest
    up = np.where(d > 0, np.exp(-d * 3.4), np.exp(d / (long * (0.45 + 0.9 * fold))))
    f = up * (0.22 + 0.78 * fold) * (0.30 + 1.25 * np.clip((ray - 0.25) * 1.5, 0, 1)) * k
    h = np.clip(-d / long / 1.5, 0, 1)[..., None]
    cv.c += f[..., None] * (hx(low) * (1 - h) + hx(high) * h)
    cv.c += (np.clip(f - 0.55, 0, 1) * 0.6)[..., None]


def firs(y, seed, n, size, x=(-0.3, 10.3)):
    """The outlines of a row of firs standing on y (a number or a function of x)."""
    r = np.random.RandomState(seed)
    out = []
    for i in range(n):
        cx = x[0] + (x[1] - x[0]) * (i + r.uniform(0.1, 0.9)) / n
        h = r.uniform(*size)
        by = y(cx) if callable(y) else y
        q = [(cx, by - h)]
        for j in range(1, 6):
            w = h * 0.052 * j + 0.03
            q += [(cx + w, by - h + h * j / 5.6), (cx + w * 0.55, by - h + h * j / 5.6 - 0.01)]
        q += [(cx + 0.04 * h, by + 0.1), (cx - 0.04 * h, by + 0.1)]
        for j in range(5, 0, -1):
            w = h * 0.052 * j + 0.03
            q += [(cx - w * 0.55, by - h + h * j / 5.6 - 0.01), (cx - w, by - h + h * j / 5.6)]
        out.append(q)
    return out


def northern(cv):
    """Aurora: a whale made of stars swimming through the northern lights over a still lake."""
    lake = 12.35
    base = cv.new()
    base.sky((0, '#03051c'), (0.35, '#06183e'), (0.62, '#0c3a5e'), (0.78, '#1a6474'), (1, '#0c3a5e'))
    r = np.random.RandomState(14)
    base.over(cv.dots([(r.uniform(0.4, 9.6), r.uniform(0.4, 11), r.choice((0.025, 0.04, 0.055), p=(0.6, 0.3, 0.1)), r.uniform(0.4, 1)) for _ in range(120)]), '#e8f6ff')
    hills = cv.under(spline([(-0.5, 11.0), (1.3, 10.2), (3.0, 11.3), (5.2, 11.75), (7.4, 11.1), (8.9, 9.9), (10.5, 10.9)], 10))
    trees = np.maximum(cv.under([(-1, lake - 0.55), (11, lake - 0.5)]), cv.poly(*firs(lake - 0.3, 21, 17, (0.9, 2.3))))
    hrim = cv.rim(hills, 0, -1, 0.12)
    stars_in = [(r.uniform(-3.4, 3.4), r.uniform(-1.0, 1.1), r.choice((0.03, 0.045, 0.07), p=(0.5, 0.35, 0.15)), r.uniform()) for _ in range(90)]
    trail = [(r.uniform(0, 1), r.uniform(-0.8, 0.8), r.uniform(0.03, 0.08), r.uniform(0.4, 1.4)) for _ in range(46)]
    top = [(-3.62, 0.12), (-3.35, -0.42), (-2.5, -0.82), (-1.2, -1.02), (0.1, -0.92), (0.9, -0.86), (1.42, -1.22), (1.55, -0.72), (2.5, -0.40), (3.4, -0.17)]
    low = [(3.4, 0.12), (2.4, 0.38), (1.0, 0.92), (-0.4, 1.26), (-1.8, 1.22), (-2.9, 0.86), (-3.5, 0.45)]
    fluke = [(3.3, -0.12), (3.75, -0.62), (4.35, -1.12), (4.95, -1.28), (4.72, -0.62), (4.22, 0.02), (4.86, 0.40), (5.10, 0.98), (4.42, 0.82), (3.8, 0.42), (3.3, 0.10)]
    fin = [(-1.70, 0.62), (-1.55, 1.40), (-0.95, 2.35), (-0.25, 2.95), (-0.10, 2.70), (-0.35, 1.90), (-0.65, 1.0), (-0.95, 0.60)]
    whale = lut('#06164a', '#0e3a86', '#1a72bc', '#30b8d4', '#8cf6e6', '#f0fffa')
    wx, wy, ws, deg = 4.55, 5.75, 0.86, -13
    yy = np.arange(cv.H)

    def paint(t):
        q = cv.new()
        q.c = base.c.copy()
        curtain(q, t, 5.2, 0.8, 101, 0.10, 3.4, '#3a38e8', '#b04ae8', 0.50)
        curtain(q, t, 8.2, 0.9, 102, 0.55, 4.2, '#18f090', '#3a6af0', 0.92)
        curtain(q, t, 9.9, 0.6, 103, 0.85, 3.2, '#5affa0', '#18a8c0', 0.55)

        def place(pts):       # the body bends as it swims, more towards the tail
            pp = [(x, y + 0.42 * ((x + 3.6) / 7.6) ** 2 * math.sin(TAU * t - (x + 3.6) * 0.42) + 0.10 * math.sin(TAU * t + 1.0)) for x, y in pts]
            return at(pp, wx, wy + 0.16 * math.sin(TAU * t), ws, 1, deg)
        body = cv.poly(place(spline(top, 6) + spline(low, 6)), place(spline(fluke, 5)))
        far_fin = cv.poly(place([(x * 0.8 - 0.75 + 0.10 * (y - 0.6) * math.sin(TAU * t + 0.6), 0.5 + (y - 0.6) * (0.62 + 0.14 * math.sin(TAU * t + 0.6))) for x, y in spline(fin, 5)]))
        near_fin = cv.poly(place([(x + 0.18 * (y - 0.6) * math.sin(TAU * t), 0.6 + (y - 0.6) * (0.86 + 0.24 * math.sin(TAU * t))) for x, y in spline(fin, 5)]))
        whole = np.clip(body + far_fin + near_fin, 0, 1)
        q.add(cv.blur(whole, 0.75), '#30e0d0', 0.50)
        q.over(np.clip(cv.blur(whole, 0.09) * 1.8, 0, 1), '#04123c', 0.70)
        q.mat(far_fin, whale, 0.24)
        c, s_ = math.cos(math.radians(-deg)), math.sin(math.radians(-deg))
        lx, ly = cv.x - wx, cv.y - wy
        bx, by = (lx * c - ly * s_) / ws, (lx * s_ + ly * c) / ws
        by = by - 0.42 * ((np.clip(bx, -3.6, 5) + 3.6) / 7.6) ** 2 * np.sin(TAU * t - (bx + 3.6) * 0.42)
        v = 0.30 + 0.24 * by + 0.12 * (flow(tile(104, 4, 4), bx / 7, by / 7, 0.12, 0, t) - 0.5) * 2
        q.mat(body, whale, v)
        # its throat: pale, with grooves
        belly = body * step(0.25, 0.62, by + 0.10 * (bx + 1)) * step(1.6, 0.2, bx)
        q.mat(belly, whale, 0.60 + 0.20 * np.sin((by * 1.0 - 0.10 * bx) * 26), 0.85)
        jaw = cv.stroke(place(spline([(-3.6, 0.22), (-2.9, 0.36), (-2.2, 0.28), (-1.75, 0.42)], 6)), 0.08, 0.05)
        q.over(jaw, '#8afcf0', 0.9)
        ex, ey = place([(-2.05, 0.08)])[0]
        q.over(cv.dots([(ex, ey, 0.15)]), '#04103a')
        q.over(cv.dots([(ex - 0.03, ey - 0.04, 0.075)]), '#ffffff')
        q.mat(near_fin, whale, 0.38 + 0.5 * cv.form(near_fin, 0.3, 0.05))
        rim_ = np.clip(cv.rim(body, -0.1, -1, 0.10) + cv.rim(near_fin, -0.8, -0.3, 0.08) + 0.6 * cv.rim(far_fin, -0.8, -0.3, 0.08), 0, 1)
        q.add(rim_, '#8afff0', 0.95)
        spots = [(*place([(x, y)])[0], sz * (0.7 + 0.6 * math.sin(TAU * (t + ph)) ** 2), 0.5 + 0.5 * math.sin(TAU * (t + ph)) ** 2) for x, y, sz, ph in stars_in]
        m = cv.dots(spots) * np.clip(body + near_fin, 0, 1)
        q.add(m, '#d8fffa', 1.0)
        q.add(cv.blur(m, 0.12), '#7af0ff', 1.2)
        # star dust it leaves behind
        tail = place([(4.4, 0)])[0]
        dust = []
        for ph, dy, sz, sp in trail:
            k = (t + ph) % 1
            dust.append((tail[0] - 0.6 + k * 2.4 * sp, tail[1] + dy * (0.4 + k) + 0.3 * k, sz * (1 - k), 1 - k))
        m = cv.dots(dust)
        q.add(m + cv.blur(m, 0.12) * 1.6, '#a8fff0', 0.9)
        q.over(hills, '#0a2c48')
        q.add(hrim, '#5affc0', 0.40)
        q.over(trees, '#03101e')
        # the lake: all of it upside down, drawn out and broken by small waves
        h = int(lake * cv.k)
        dyy = (yy[h:] - h) / cv.k
        src = np.clip(h - 1 - (dyy * 2.6 * cv.k).astype(int), 0, h - 1)
        wob = (0.05 + 0.10 * dyy)[:, None] * np.sin(cv.x[h:] * 2.2 + 26 * np.sqrt(dyy + 0.15)[:, None] - TAU * 2 * t) + 0.03 * np.sin(60 * np.sqrt(dyy + 0.1)[:, None] + TAU * t)
        xi = np.clip(np.arange(cv.W)[None] + (wob * cv.k).astype(int), 0, cv.W - 1)
        q.c[h:] = q.c[src[:, None], xi] * np.array([0.62, 0.78, 0.82], F) + np.array([0.0, 0.02, 0.05], F)
        gl = np.clip(np.sin(30 * np.sqrt(dyy + 0.12)[:, None] - TAU * 2 * t + 1.5 * np.sin(cv.x[h:] * 1.7)) - 0.80, 0, 1) * 5
        q.c[h:] += (gl * 0.10)[..., None] * hx('#a8ffe8')
        q.add(np.exp(-((cv.y - lake) / 0.07) ** 2), '#7affd8', 0.35)
        # a boat with a lantern
        bx0, by0, rk = 5.0, 13.85 + 0.05 * math.sin(TAU * t), 2.5 * math.sin(TAU * t + 0.6)
        q.glow(bx0 + 0.95, by0 - 0.62, 2.2, '#ffb040', 0.60)
        q.add(np.exp(-((cv.x - bx0 - 0.95) / 0.30) ** 2) * np.clip(1 - np.abs(cv.y - by0 - 0.9) / 1.3, 0, 1) * (0.6 + 0.4 * np.sin(cv.y * 16 - TAU * 2 * t)), '#ffb850', 0.65)
        pts = [turn(p_, rk, bx0, by0) for p_ in (at([(-1.35, -0.30), (-0.9, -0.05), (0.9, -0.05), (1.35, -0.30), (0.95, 0.34), (-0.95, 0.34)], bx0, by0), at(spline([(-0.42, -0.02), (-0.46, -0.62), (-0.22, -0.98), (0.06, -0.62), (0.10, -0.02)], 5, True), bx0, by0), at([(-0.1, -0.62), (0.90, -0.95), (0.90, -0.85), (0, -0.45)], bx0, by0))]
        m = np.maximum(cv.poly(*pts), cv.dots([(*turn([(bx0 - 0.18, by0 - 1.12)], rk, bx0, by0)[0], 0.24)]))
        q.over(np.clip(cv.blur(m, 0.05) * 2, 0, 1) * 0.6, '#02101c')
        q.over(m, '#040c18')
        q.add(cv.rim(m, 1, -0.6, 0.09), '#ffb860', 0.9)
        lx_, ly_ = turn([(bx0 + 0.95, by0 - 0.70)], rk, bx0, by0)[0]
        q.over(cv.dots([(lx_, ly_, 0.17)]), '#fff2c0')
        return q
    return paint


def lightning(seed, x, y0, y1, spread=1.0):
    """A bolt and its branches: [(points, width)…]."""
    r = np.random.RandomState(seed)
    pts = [(x, y0)]
    while pts[-1][1] < y1:
        px, py = pts[-1]
        pts.append((px + r.uniform(-0.62, 0.62) * spread, py + r.uniform(0.45, 1.0)))
    out = [(pts, 0.20)]
    for i in range(2, len(pts) - 3, 4):
        q, m = [pts[i]], 1 if (i // 4) % 2 else -1
        for _ in range(r.randint(4, 7)):
            q.append((q[-1][0] + m * r.uniform(0.25, 0.65) * spread, q[-1][1] + r.uniform(0.2, 0.62)))
        out.append((q, 0.09))
    return out


def tempest(cv):
    """Storm at sea: a galleon with its lanterns lit riding the waves, lightning over it."""
    sea = lut('#020814', '#06182e', '#0c3050', '#165476', '#3088a0', '#8cd0d4', '#f2ffff')
    r = np.random.RandomState(41)
    bolts = [lightning(3, 2.7, -0.2, 8.6, 0.9), lightning(8, 7.6, -0.2, 7.0, 0.9)]
    bm = [cv.stroke(b[0][0], b[0][1], b[0][1] * 0.5, *[(p, w, 0.03) for p, w in b[1:]]) for b in bolts]
    bg = [cv.blur(m, 0.20) * 1.7 + cv.blur(m, 0.8) * 2.6 for m in bm]
    where = [np.clip(1 - np.hypot((cv.x - x) / 6.5, (cv.y - 2.0) / 6.5), 0, 1) for x in (2.7, 7.6)]
    c1, ring_t = tile(111, 4, 5), tile(82, 4, 4, ridged=True)
    drops = [(r.uniform(-2, 13), r.uniform(0, 17), r.uniform(0.5, 1.1), r.choice((2, 3))) for _ in range(120)]
    strikes = lambda t, a: 1.0 if (t - a) % 1 < 0.05 else 0.30 if (t - a) % 1 < 0.09 else 0.9 if (t - a) % 1 < 0.14 else max(0.0, 0.75 * (1 - ((t - a) % 1 - 0.14) / 0.22))  # noqa: E731
    hull = spline([(-2.75, -0.35), (-2.2, 0.18), (-1.2, 0.34), (0.7, 0.34)], 5) + [(0.85, -0.12), (1.75, -0.22), (1.85, -0.72), (2.95, -0.98), (2.85, -0.2), (2.55, 0.9), (1.8, 1.7), (-1.0, 1.7), (-2.0, 0.95)]
    masts = [(-1.45, 0.3, 3.3), (0.05, 0.3, 4.5), (1.65, -0.2, 3.3)]
    timber = lut('#0a0406', '#24100c', '#4a2214', '#7a3e20', '#b4683a', '#eab070')
    cloth_ = lut('#1a1420', '#4a3a44', '#86706c', '#c0a890', '#eedcc0', '#fffaf0')

    def paint(t):
        q = cv.new()
        s1, s2 = strikes(t, 0.10), strikes(t, 0.58)
        lit = min(1.0, s1 + s2)
        q.sky((0, '#060a1c'), (0.35, '#16264a'), (0.56, '#4a6a8e'), (0.66, '#7a94a8'), (1, '#0a1a30'))
        q.c *= 1 + 0.5 * lit
        a = flow(c1, cv.x / 12, cv.y / 9, 0.22, 0.0, t)
        b = flow(c1, cv.x / 6 + 0.4, cv.y / 4.6 + 0.2, 0.34, 0.0, t)
        c = 0.62 * a + 0.38 * b
        cl = step(0.36, 0.60, c + 0.40 - cv.y * 0.052)
        shade = np.clip(0.18 + 1.5 * (c - 0.42) + 0.5 * (b - 0.5), 0, 1)
        q.mat(cl, lut('#04060f', '#101a34', '#263a60', '#48628c', '#8098b8'), shade)
        for m, g, w, s_ in ((bm[0], bg[0], where[0], s1), (bm[1], bg[1], where[1], s2)):
            q.c *= 1 + (w * s_ * 0.55)[..., None]
            q.add(w * cl * np.clip(c - 0.40, 0, 1) * 3, '#8a9cf0', 0.40 * s_)
            q.add(g, '#5a74ff', 0.55 * s_)
            q.over(np.clip(cv.blur(m, 0.04) * 1.6, 0, 1), '#f4f6ff', min(1, s_ * 1.4))
        # waves behind the ship
        def swell(y0, amp, n_, sp, ph, v0, foam):
            x = cv.x / 10
            top = y0 - amp * (np.abs(np.sin(math.pi * (x * n_ + sp * t + ph))) ** 1.5 - 0.5) * 2 + 0.10 * np.sin(TAU * (x * 5 - sp * 2 * t))
            m = np.clip((cv.y - top) * cv.k * 0.8, 0, 1)
            d = cv.y - top
            nn = samp(ring_t, x + sp * t, d * 0.16 + ph) * 0.6 + samp(ring_t, x * 2 + sp * t, d * 0.34 + ph) * 0.4
            q.mat(m, sea, v0 + 0.55 * (nn - 0.5) + 0.22 * np.clip(1 - d / 0.8, 0, 1) + 0.16 * lit)
            q.over(m * step(0.0, 0.10, foam * (0.4 + 1.6 * nn) - d * 0.75), '#eafcff', 0.92)
            q.over(m * step(0.64, 0.74, nn), '#9ad4dc', 0.45)
        swell(9.9, 0.45, 2, 1, 0.1, 0.34, 0.08)
        swell(10.9, 0.55, 2, -1, 0.35, 0.30, 0.10)
        # the ship
        deg = 7.5 * math.sin(TAU * t)
        sx, sy, ss = 5.05, 10.9 + 0.42 * math.cos(TAU * t), 1.12
        P = lambda pts: at(pts, sx, sy, ss, 1, deg)  # noqa: E731
        rig = []
        for x, y, h_ in masts:
            rig.append((P([(x, y), (x, y - h_)]), 0.17, 0.09))
        rig.append((P([(-2.5, -0.15), (-4.0, -1.05)]), 0.16, 0.06))
        ropes = [(P([(-3.9, -1.0), (-1.45, -2.9)]), 0.045, 0.045), (P([(-3.4, -0.7), (0.05, -4.0)]), 0.045, 0.045), (P([(0.05, -4.1), (2.8, -0.9)]), 0.045, 0.045), (P([(-1.45, -2.9), (0.05, -3.4)]), 0.045, 0.045), (P([(1.65, -3.3), (2.9, -0.95)]), 0.045, 0.045)]
        q.over(cv.stroke(*ropes[0], *ropes[1:]), '#0a0610', 0.8)
        q.over(cv.stroke(*rig[0], *rig[1:]), '#1c0c08')
        gust = 0.10 * math.sin(TAU * 2 * t)
        for i, (x, y, h_) in enumerate(masts):
            for j in range(3 if i == 1 else 2):
                y1 = y - h_ * (0.95 - 0.30 * j if i == 1 else 0.93 - 0.40 * j)
                y2 = y1 + h_ * (0.26 if i == 1 else 0.35)
                w1, w2 = (0.62 + 0.20 * j) * (1.1 if i == 1 else 0.9), (0.78 + 0.22 * j) * (1.1 if i == 1 else 0.9)
                bl = 0.34 + gust * (1 if (i + j) % 2 else -1)
                sail = spline([(x - w1, y1), (x + w1, y1)], 3) + spline([(x + w1, y1), (x + w1 - 0.05 + bl * 0.4, (y1 + y2) / 2), (x + w2, y2)], 5) + spline([(x + w2, y2), (x - bl * 0.2, y2 - 0.22), (x - w2, y2)], 5) + spline([(x - w2, y2), (x - w1 - bl, (y1 + y2) / 2), (x - w1, y1)], 5)
                m = cv.poly(P(sail))
                q.over(np.clip(cv.blur(m, 0.05) * 2.6, 0, 1), '#0c0810', 0.9)
                g = cv.form(m, 0.5, 0.08)
                q.mat(m, cloth_, 0.46 + 0.45 * g + 0.30 * lit - 0.05 * j)
                q.over(cv.stroke(P([(x - w1 - 0.12, y1), (x + w1 + 0.12, y1)]), 0.10), '#1c0c08')
        up_ = [(0.05 + 0.27 * k_, -4.78 + 0.10 * math.sin(k_ * 1.1 - TAU * 2 * t) * k_ / 5) for k_ in range(7)]
        flag = [*up_, *[(x_, y_ + 0.62 * (1 - k_ / 6)) for k_, (x_, y_) in reversed(list(enumerate(up_)))]]
        q.over(cv.stroke(P([(0.05, -4.1), (0.05, -4.85)]), 0.10), '#1c0c08')
        q.over(cv.poly(P(flag)), '#e02034')
        m = cv.poly(P(hull))
        q.over(np.clip(cv.blur(m, 0.06) * 2.6, 0, 1), '#080306')
        loc = (cv.y - sy) * math.cos(math.radians(deg)) - (cv.x - sx) * math.sin(math.radians(deg))
        q.mat(m, timber, 0.44 + 0.42 * cv.form(m, 0.35, 0.05) + 0.07 * np.sign(np.sin(loc * 17)) + 0.18 * lit - 0.12 * loc)
        q.over(cv.stroke(P([(-2.3, 0.42), (-1.0, 0.58), (0.8, 0.56), (2.65, 0.25)]), 0.10), pick(GOLD, 0.72))
        q.over(cv.stroke(P([(1.85, -0.72), (2.95, -0.98)]), 0.12), pick(GOLD, 0.72))
        win = P([(1.45, 0.02), (1.95, -0.05), (2.45, -0.15), (-1.4, 0.88), (-0.6, 0.94), (0.2, 0.94), (1.0, 0.92)])
        q.over(cv.dots([(x, y, 0.16) for x, y in win[:3]] + [(x, y, 0.12) for x, y in win[3:]]), '#ffc850')
        lamp = P([(3.02, -1.35), (-2.6, -0.65), (0.4, -0.05)])
        for i, (x, y) in enumerate(lamp):
            q.glow(x, y, 1.7 if i == 0 else 1.1, '#ffa030', 0.95 + 0.12 * math.sin(TAU * (3 * t + i * 0.3)))
            q.over(cv.dots([(x, y, 0.15)]), '#fff4c8')
        q.glow(*P([(1.9, 0.0)])[0], 1.5, '#ff9020', 0.55)
        q.add(cv.rim(m, -0.3 + 0.6 * (s2 > s1), -1, 0.09), '#c0d0ff', 0.9 * lit)
        # and before it
        swell(12.25, 0.62, 2, 1, 0.62, 0.28, 0.17)
        bow = P([(-2.2, 1.1)])[0]
        rr = np.random.RandomState(9)
        spray = []
        for _ in range(46):
            ph, a_, sp, sz = rr.uniform(), rr.uniform(-2.7, -0.7), rr.uniform(0.8, 2.6), rr.uniform(0.04, 0.12)
            k = (2 * t + ph) % 1
            spray.append((bow[0] - 0.2 + math.cos(a_) * sp * k, bow[1] + math.sin(a_) * sp * k + 1.7 * k * k, sz * (1 - k * 0.6)))
        q.over(cv.dots(spray), '#f0feff', 0.9)
        swell(13.6, 0.70, 1, -1, 0.15, 0.22, 0.17)
        swell(15.0, 0.55, 2, 1, 0.4, 0.15, 0.12)
        lines = []
        for x, y, ln, sp in drops:
            yy_ = (y + t * 17 * sp) % 17 - 0.6
            xx_ = x - yy_ * 0.22
            lines.append(([(xx_, yy_), (xx_ - ln * 0.22, yy_ + ln)], 0.03, 0.05))
        q.add(cv.stroke(*lines[0], *lines[1:]), '#b8d0f0', 0.32 + 0.25 * lit)
        return q
    return paint


def snowfir(cv, x, y, h, lights=None, t=0.0, green=lut('#04101c', '#0a2630', '#124240', '#1e6450', '#3c9068')):
    """A fir with snow on every tier; lights: a string of small lamps on it."""
    tiers = 5
    for i in range(tiers - 1, -1, -1):      # from the lowest up: the upper ones lie on it
        y0, y1 = y - h + h * 0.165 * i, y - h + h * (0.30 + 0.168 * i)
        w = h * (0.13 + 0.072 * i)
        jag = [(x + w * (2 * k / 8 - 1), y1 + (0.05 if k % 2 else -0.02) * h * 0.6 + 0.03 * h * (1 - abs(2 * k / 8 - 1))) for k in range(9)]
        m = cv.poly([(x, y0), *jag[::-1]])
        cv.dark(np.clip(cv.blur(cv.shift(m, 0, 0.12 * h / 4), 0.05 * h), 0, 1), 0.5)
        cv.mat(m, green, 0.50 + 0.55 * (x - cv.x) / (w * 2) - 0.30 * (cv.y - y0) / (y1 - y0) + 0.10)
        sn = [(x, y0 - 0.02 * h)] + [(x + w * (0.98 - 0.24 * k), y0 + (y1 - y0) * ((0.98 - 0.24 * k) * (0.93 if k % 2 else 0.62) + 0.06)) for k in range(5)] + [(x - w * (0.02 + 0.24 * k), y0 + (y1 - y0) * ((0.02 + 0.24 * k) * (0.62 if k % 2 else 0.93) + 0.06)) for k in range(5)]
        s_ = cv.poly(sn)
        cv.mat(s_, SILVER, 0.80 + 0.36 * (x - cv.x) / (w * 2) - 0.06)
    if lights:
        spots = [(x + h * (0.13 + 0.072 * i) * (k / 2 - 1) * 0.8, y - h + h * (0.245 + 0.168 * i) + 0.03 * h * math.cos((k / 2 - 1) * 2), i * 5 + k) for i in range(tiers) for k in range(5)]
        for x_, y_, n in spots:
            on = 0.55 + 0.45 * math.sin(TAU * (t + n * 0.37))
            cv.glow(x_, y_, 0.42, lights[n % len(lights)], 1.0 * on)
            cv.over(cv.dots([(x_, y_, 0.075)]), '#fff8e0', 0.6 + 0.4 * on)


def winter(cv):
    """Winter night: a log cabin with light in its windows, firs under snow, a great moon."""
    base = cv.new()
    base.sky((0, '#060c30'), (0.30, '#14286a'), (0.52, '#3a5cae'), (0.68, '#94b4e6'), (1, '#c8dcf8'))
    r = np.random.RandomState(17)
    base.over(cv.dots([(r.uniform(0.4, 9.6), r.uniform(0.4, 8), r.choice((0.03, 0.045)), r.uniform(0.5, 1)) for _ in range(70)]), '#ffffff')
    mx, my, mr = 3.1, 3.5, 1.65
    base.glow(mx, my, 6.2, '#90b8ff', 0.75, 2.0)
    base.over(cv.ell(mx, my, mr), '#fdf8e4')
    pits = cv.fbm(121, 1.4, octaves=4)
    base.over(cv.ell(mx, my, mr) * step(0.52, 0.66, pits), '#d8d4d0', 0.75)
    base.dark(cv.ell(mx, my, mr) * np.clip(np.hypot(cv.x - mx + 0.5, cv.y - my + 0.5) / mr - 0.7, 0, 1), 0.6, '#8aa0d0')
    for pts, sh, v in (([(-0.5, 8.9), (1.2, 7.0), (2.4, 8.3), (4.0, 6.0), (5.4, 7.8), (6.6, 6.5), (8.2, 8.6), (9.2, 7.5), (10.5, 9.0)], '#4c6cb4', 0.9),):
        m = cv.under(pts)
        base.over(m, sh, v)
        dy = cv.y - np.interp(cv.x[0], *np.array(pts).T)[None]
        ways = np.interp(cv.x[0], *np.array(pts).T)
        slope = np.gradient(ways)[None]
        cap = m * step(1.25, 0.9, dy + 0.34 * np.abs(np.sin(cv.x * 4.6 + 1)) + 0.2 * np.sin(cv.x * 11))
        base.over(cap, np.where((slope < 0)[..., None], hx('#f4f9ff'), hx('#a8c0ea')), 0.95)
        base.over(m * np.clip((cv.y - 7.6) / 2.2, 0, 1), '#a8c4f0', 0.65)
    base.over(cv.poly(*firs(lambda x: 10.2 + 0.3 * math.sin(x), 5, 20, (1.0, 2.1))), '#3c5c9a')
    base.over(cv.poly(*firs(lambda x: 10.7 + 0.3 * math.sin(x * 1.3), 9, 15, (1.3, 2.7))), '#22407a')
    hill = cv.under(spline([(-0.5, 11.2), (1.6, 10.7), (4.2, 10.9), (7.0, 10.6), (10.5, 11.2)], 10))
    base.mat(hill, SILVER, 0.68 - 0.035 * (cv.y - 11) + 0.18 * (cv.fbm(122, 2.4, octaves=4, sx=2.2) - 0.5))
    snowfir(base, 1.35, 11.6, 4.2)
    snowfir(base, 9.05, 11.3, 3.7)
    # the cabin
    x0, x1, y0, y1 = 3.35, 7.95, 9.0, 12.1
    logs = lut('#1a0a08', '#3c1a10', '#6a3018', '#98502a', '#c8804a', '#f0b478')
    base.dark(np.clip(cv.blur(cv.rect(x0 - 0.5, y1 - 0.4, x1 + 0.7, y1 + 0.5), 0.25), 0, 1), 0.55, '#3a5090')
    wall = np.maximum(cv.rect(x0, y0, x1, y1), cv.poly([(x0, y0 + 0.05), (5.65, 6.65), (x1, y0 + 0.05)]))
    base.over(np.clip(cv.blur(wall, 0.06) * 2, 0, 1), '#120608')
    lg = (cv.y - y0) / 0.42
    base.mat(wall, logs, 0.44 + 0.30 * np.cos((lg % 1 - 0.35) * TAU) * 0.8 + 0.16 * (cv.fbm(123, 0.6, octaves=3, sx=4) - 0.5))
    for x in (x0 + 0.05, x1 - 0.05):
        ends = [(x, y0 + 0.21 + 0.42 * i, 0.20) for i in range(8) if y0 + 0.21 + 0.42 * i < y1]
        base.over(cv.dots([(a, b, c + 0.05) for a, b, c in ends]), '#1a0a08')
        base.mat(cv.dots(ends), logs, 0.70)
        base.mat(cv.dots([(a, b, 0.09) for a, b, _ in ends]), logs, 0.42)
    door = cv.rect(5.15, 10.35, 6.15, 12.1)
    base.over(cv.rect(5.05, 10.25, 6.25, 12.1), '#1a0a08')
    base.mat(door, logs, 0.34 + 0.10 * np.sign(np.sin(cv.x * 26)))
    base.over(cv.dots([(5.98, 11.3, 0.07)]), pick(GOLD, 0.8))
    base.over(cv.ring(5.65, 10.85, 0.24, 0.12), '#2c8a50')
    base.over(cv.dots([(5.65, 11.08, 0.07)]), '#e02030')
    panes = []
    for cx, cy, w, h_ in ((4.25, 10.75, 0.52, 0.56), (7.05, 10.75, 0.52, 0.56), (5.65, 8.5, 0.42, 0.46)):
        base.over(cv.rect(cx - w - 0.12, cy - h_ - 0.12, cx + w + 0.12, cy + h_ + 0.12), '#2a1008')
        panes.append(cv.rect(cx - w, cy - h_, cx + w, cy + h_) * (1 - np.maximum(cv.rect(cx - 0.05, 0, cx + 0.05, 16), cv.rect(0, cy - 0.05, 10, cy + 0.05))))
        sill = cv.poly([(cx - w - 0.2, cy + h_ + 0.24), (cx - w - 0.15, cy + h_ + 0.04), (cx + w + 0.15, cy + h_ + 0.04), (cx + w + 0.2, cy + h_ + 0.24)])
        base.mat(sill, SILVER, 0.92)
    pane = np.clip(sum(panes), 0, 1)
    # its roof under a thick cap of snow
    chim = cv.rect(6.75, 5.75, 7.5, 8.0)
    base.over(np.clip(cv.blur(chim, 0.05) * 2, 0, 1), '#120608')
    base.mat(chim, lut('#1c0c10', '#4a2428', '#7e4440', '#b87864'), 0.55 + 0.25 * np.sign(np.sin(cv.y * 15)) * 0.4 - 0.3 * (cv.x - 7.1))
    base.mat(cv.poly(spline([(6.62, 5.86), (6.7, 5.52), (7.15, 5.42), (7.58, 5.55), (7.63, 5.86)], 5)), SILVER, 0.94)
    roof = spline([(2.55, 9.75), (2.65, 9.2), (4.0, 7.75), (5.3, 6.25), (5.65, 6.0), (6.0, 6.25), (7.3, 7.75), (8.65, 9.2), (8.75, 9.75)], 8) + spline([(8.75, 9.75), (8.4, 9.72), (7.2, 8.45), (5.65, 6.95), (4.1, 8.45), (2.9, 9.72), (2.55, 9.75)], 8)
    m = cv.poly(roof)
    base.dark(np.clip(cv.blur(cv.shift(m, 0, 0.35), 0.2) * wall, 0, 1), 0.6)
    base.over(np.clip(cv.blur(m, 0.05) * 1.6, 0, 1) * (1 - m), '#28407c', 0.8)
    base.mat(m, SILVER, 0.86 + 0.5 * cv.form(m, 0.35, 0.06))
    ice = [[(x - 0.07, y), (x + 0.07, y), (x, y + ln)] for x, y, ln in ((3.0, 9.65, 0.5), (3.35, 9.30, 0.35), (3.75, 8.90, 0.45), (7.55, 8.90, 0.4), (7.95, 9.30, 0.5), (8.3, 9.65, 0.4))]
    base.over(cv.poly(*ice), '#d4ecff')
    # the ground before it, a path of light, a fence, the tree with lamps
    near = cv.under(spline([(-0.5, 12.6), (2.0, 12.0), (4.4, 12.15), (5.7, 12.05), (7.6, 12.2), (10.5, 12.0)], 10))
    base.mat(near, lut('#28407c', '#5a7cc0', '#9cb8e8', '#d8e6fb', '#ffffff'), 0.70 - 0.050 * (cv.y - 12) + 0.24 * (cv.fbm(124, 1.8, octaves=4, sx=2.4) - 0.5))
    path = cv.poly(spline([(5.15, 12.1), (5.0, 12.9), (4.2, 13.9), (3.4, 16.3)], 6) + spline([(6.6, 16.3), (6.3, 14.2), (6.35, 13.0), (6.15, 12.1)], 6))
    base.over(cv.blur(path, 0.08), '#8ea8dc', 0.75)
    pool = [(np.exp(-((cv.x - cx - (cv.y - 12) * dx) / (0.75 + 0.35 * (cv.y - 12))) ** 2) * np.clip(1 - (cv.y - 12) / 3.2, 0, 1) * near) for cx, dx in ((4.1, -0.25), (7.2, 0.25))]
    pool = np.clip(pool[0] + pool[1] + 0.5 * cv.blur(path, 0.3) * np.clip(1 - (cv.y - 12) / 2.6, 0, 1), 0, 1)
    fl = [[(r.uniform(0.2, 9.8), r.uniform(), r.uniform(0.045, 0.075), r.uniform(0.1, 0.4), r.uniform()) for _ in range(70)], [(r.uniform(0.2, 9.8), r.uniform(), r.uniform(0.09, 0.15), r.uniform(0.2, 0.6), r.uniform()) for _ in range(30)]]
    puff = [i / 9 for i in range(9)]

    def paint(t):
        q = cv.new()
        q.c = base.c.copy()
        for ph in puff:         # smoke
            k = (t + ph) % 1
            x, y, s_ = 7.12 + 0.95 * k + 0.32 * math.sin(k * 7 + 1), 5.4 - 4.3 * k, 0.24 + 0.62 * k
            q.over(cv.blur(cv.ell(x, y, s_, s_ * 0.86), 0.10), '#dce6fa', 0.62 * (1 - k) * min(1, k * 8))
        fl_ = 1 + 0.07 * math.sin(TAU * 2 * t) + 0.05 * math.sin(TAU * 5 * t)
        q.over(pane, pick(lut('#ff9a20', '#ffc040', '#ffe890'), 0.5 + 0.3 * (fl_ - 1) * 4 - 0.4 * (cv.y - 10.7)))
        q.add(cv.blur(pane, 0.55), '#ff9a30', 1.3 * fl_)
        q.over(pool, '#ffd08a', 0.75 * fl_)
        snowfir(q, 1.75, 14.9, 5.2, ('#ff4a3a', '#ffd040', '#4ad0ff', '#7aff7a'), t)
        x_, y_ = 1.75, 9.62
        q.glow(x_, y_, 1.0, '#ffd060', 0.8 + 0.2 * math.sin(TAU * t))
        q.over(cv.poly([(x_ + math.cos(-math.pi / 2 + i * math.pi / 5) * (0.36 if i % 2 == 0 else 0.15), y_ + math.sin(-math.pi / 2 + i * math.pi / 5) * (0.36 if i % 2 == 0 else 0.15)) for i in range(10)]), '#fff0a0')
        for layer_, sp, col in ((fl[0], 1, '#e8f2ff'), (fl[1], 1, '#ffffff')):
            q.over(cv.dots([(x + w * math.sin(TAU * ((t + ph) + o)), -0.3 + ((ph + t * sp) % 1) * 16.6, s_) for x, ph, s_, w, o in layer_]), col, 0.95)
        return q
    return paint


# ───────────────────────────── the twelve new ones ─────────────────────────────
def limb(cv, pts, widths, n=8):
    """A body, a neck, a tail: a line through the points as wide as it says at each of them. → (mask, its middle line, its half widths)"""
    mid = spline(pts, n)
    w = np.interp(np.linspace(0, len(pts) - 1, len(mid)), range(len(pts)), widths) / 2
    p = np.array(mid)
    t = np.gradient(p, axis=0)
    t /= np.maximum(np.hypot(t[:, 0], t[:, 1]), 1e-6)[:, None]
    nx, ny = -t[:, 1] * w, t[:, 0] * w
    a, b = np.stack([p[:, 0] + nx, p[:, 1] + ny], 1), np.stack([p[:, 0] - nx, p[:, 1] - ny], 1)
    m = np.maximum(cv.poly([*map(tuple, a), *map(tuple, b[::-1])]), cv.dots([(x, y, r) for (x, y), r in zip(mid, w)]))
    return m, p, w


def dragonfire(cv):
    """Dragonfire: a black dragon with its wings spread over a castle that burns in its breath."""
    base = cv.new()
    base.sky((0, '#2c0812'), (0.13, '#6e1614'), (0.28, '#c43a18'), (0.46, '#ee6c1e'), (0.66, '#fa942c'), (1, '#ffb84c'))
    base.glow(5.2, 5.4, 6.0, '#ffb050', 0.42, 1.4)
    far = towers(5.0, 13.4, 1.0, [(-5.0, 0.5, 1.2, 0), (-3.9, 0.36, 2.0, 0.8), (-2.6, 0.7, 0.8, 0), (2.2, 0.6, 0.9, 0), (3.6, 0.34, 2.2, 0.9), (4.6, 0.5, 1.4, 0)])
    base.over(cv.poly(*far), '#9a2c12', 0.75)
    keep = [(-3.2, 0.66, 2.3, 1.35), (-1.9, 0.85, 0.9, 0), (-0.7, 0.46, 1.9, 1.05), (0.75, 1.0, 1.35, 0), (0.75, 0.46, 2.6, 1.15), (2.1, 0.8, 0.8, 0), (3.2, 0.62, 2.2, 1.3), (4.4, 0.7, 0.9, 0)]
    castle = cv.poly(*towers(5.0, 15.0, 1.0, keep), [(-1, 14.5), (11, 14.3), (11, 17), (-1, 17)])
    crim = cv.rim(castle, -0.5, -1, 0.11)
    stone = cv.fbm(131, 0.5, octaves=3) - 0.5
    wins = [(1.8, 13.4, 0.14), (1.8, 14.0, 0.12), (4.3, 13.7, 0.12), (5.75, 13.0, 0.13), (5.75, 13.7, 0.12), (5.2, 14.4, 0.12), (6.4, 14.4, 0.12), (8.2, 13.4, 0.13), (8.2, 14.0, 0.12), (3.1, 14.6, 0.12), (7.1, 14.7, 0.12), (4.3, 14.4, 0.11)]
    smoke = tile(132, 4, 5)
    skin = lut('#060208', '#180812', '#34101a', '#641c1c', '#b04422', '#ffa04a')
    web = lut('#12030a', '#3c0a12', '#701414', '#a82c16', '#e05a20', '#ffa04a')

    def wing(q, sx, sy, fl, up, fold, sc, lit):
        """fl: 1 the right one, −1 the left one; up: degrees; fold: how far its fingers are drawn in."""
        def P(pts, more=0.0):
            return at(pts, sx, sy, sc, fl, -up - more)
        elbow, wrist = (1.45, -1.30), (2.55, -2.95)
        tips = [(4.15 - 0.3 * fold, -2.75), (4.45 - 0.5 * fold, -0.85 - 0.3 * fold), (3.75 - 0.5 * fold, 1.05 - 0.2 * fold), (2.35 - 0.3 * fold, 2.25)]
        root = (0.45, 1.75)
        outline = [(0, 0.2), *spline([(0, -0.25), elbow, wrist], 6), *spline([wrist, (3.35, -3.15), tips[0]], 5)]
        for i, (a, b) in enumerate(zip(tips, [*tips[1:], root])):
            mx, my = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
            k = 0.30 if i < 3 else 0.22
            outline += spline([a, (mx + (wrist[0] - mx) * k, my + (wrist[1] - my) * k), b], 7)
        m = cv.poly(P(outline))
        q.over(np.clip(cv.blur(m, 0.06) * 2.4, 0, 1), '#120208', 0.9)
        wx, wy = P([wrist])[0]
        d = np.hypot(cv.x - wx, cv.y - wy)
        a = np.arctan2(cv.y - wy, (cv.x - wx) * fl)
        q.mat(m, web, lit + 0.085 * np.sin(a * 15) + 0.045 * (d - 2.5) + 0.050 * (cv.y - sy))
        veins = m * (np.abs(np.sin(a * 11 + 0.5 * np.sin(d * 2.2))) < 0.10)
        q.over(veins, pick(web, 0.16), 0.35)
        bones = [(P(spline([(0, -0.1), elbow, wrist], 6)), 0.62 * sc, 0.34 * sc)] + [(P(spline([wrist, ((wrist[0] + b[0]) / 2 + 0.16, (wrist[1] + b[1]) / 2 - 0.16), b], 6)), 0.27 * sc, 0.07 * sc) for b in tips]
        bm = cv.stroke(*bones[0], *bones[1:])
        q.over(np.clip(cv.blur(bm, 0.05) * 1.7, 0, 1) * m, '#120208', 0.55)
        q.mat(bm, skin, 0.30 + 0.45 * cv.form(bm, 0.16, 0.03))
        q.add(cv.rim(bm, -fl * 0.3, -1, 0.08), '#ff9a4a', 0.40)
        claw = cv.poly(P([(2.36, -2.95), (2.38, -3.85), (2.80, -3.05)]))
        q.over(claw, '#ffd8a0')

    def paint(t):
        q = cv.new()
        q.c = base.c.copy()
        n = flow(smoke, cv.x / 11, cv.y / 9, 0.10, 0.30, t)
        q.over(step(0.48, 0.72, n + 0.10 - cv.y * 0.022), '#3a0c14', 0.55)
        beat = math.sin(TAU * t)
        # the castle against what burns behind it
        top = np.interp(cv.x[0], (0, 1.8, 3.1, 4.3, 5.2, 5.75, 7.1, 8.2, 10), (13.8, 13.2, 14.4, 13.6, 14.2, 13.0, 14.6, 13.3, 14.5))[None].astype(F)
        blaze = fire(cv, top + 0.9, 3.7, t, 9, 1.3, 0.62, 0.6)
        lick = np.clip(blaze * 5, 0, 1) * np.clip((cv.y - 9.0) / 1.5, 0, 1)
        q.add(cv.blur(lick, 0.7), '#ff6a14', 0.55)
        q.over(lick, pick(FIRE, 0.42 + 0.32 * np.clip(blaze, 0, 1)))
        q.over(castle, pick(lut('#0a0308', '#200a10', '#4a1812'), 0.42 + 1.1 * stone - 0.04 * (cv.y - 14)))
        q.over(cv.dots(wins), '#ffd060')
        q.add(crim, '#ff9a3a', 0.9)
        low = fire(cv, 16.2, 1.3, t, 19, 1.0, 0.66, 0.5)
        lk = np.clip(low * 5, 0, 1)
        q.over(lk, pick(FIRE, 0.40 + 0.36 * np.clip(low, 0, 1)), 0.95)
        cx, cy = 5.35, 6.55 + 0.30 * math.sin(TAU * t + 1.9)
        sc = 0.98
        # tail and hind legs
        P = lambda pts: at(pts, cx, cy, sc)  # noqa: E731
        w1, w2 = math.sin(TAU * t), math.sin(TAU * t - 1.2)
        tail, mid, half = limb(cv, P([(0.0, 1.6), (0.25, 2.7), (0.95 + 0.10 * w1, 3.7), (0.80 + 0.22 * w1, 4.75), (-0.25 + 0.30 * w2, 5.35), (-1.05 + 0.36 * w2, 4.95), (-1.30 + 0.40 * w2, 4.25)]), (1.25, 0.92, 0.62, 0.44, 0.30, 0.18, 0.08))
        ex_, ey_ = mid[-1]
        spade = [(ex_ - 0.05, ey_ + 0.12), (ex_ - 0.50, ey_ - 0.22), (ex_ + 0.02, ey_ - 0.95), (ex_ + 0.42, ey_ - 0.15)]
        fins = []
        for i in range(8, len(mid) - 6, 5):
            ax, ay = mid[i + 1] - mid[i - 1]
            ln = math.hypot(ax, ay)
            nx, ny = ay / ln, -ax / ln
            fins.append([(mid[i][0] + nx * half[i] * 0.8 - ax / ln * 0.2, mid[i][1] + ny * half[i] * 0.8 - ay / ln * 0.2), (mid[i][0] + nx * (half[i] + 0.30) + ax / ln * 0.12, mid[i][1] + ny * (half[i] + 0.30) + ay / ln * 0.12), (mid[i][0] + nx * half[i] * 0.8 + ax / ln * 0.2, mid[i][1] + ny * half[i] * 0.8 + ay / ln * 0.2)])
        tw = np.clip(tail + cv.poly(spade, *fins), 0, 1)
        q.over(np.clip(cv.blur(tw, 0.06) * 2.4, 0, 1), '#120208', 0.9)
        q.over(cv.poly(spade, *fins), '#7a2018')
        q.mat(tail, skin, 0.42 + 0.50 * cv.form(tail, 0.3, 0.04, light=(-0.55, 0.6)) + 0.07 * np.sign(np.sin(cv.y * 13 + cv.x * 3)))
        # the wings
        wing(q, cx + 0.45, cy - 0.35, 1, 11 * beat + 4, 0.5 - 0.5 * beat, sc, 0.40)
        wing(q, cx - 0.45, cy - 0.35, -1, 11 * beat + 4, 0.5 - 0.5 * beat, sc, 0.44)
        # legs, body, neck
        legs = np.zeros_like(cv.x)
        for fl in (1, -1):
            legs = np.maximum(legs, cv.stroke(P([(fl * x, y) for x, y in ((0.45, 1.3), (1.10, 1.95), (0.95, 2.85), (1.15, 3.25))]), 0.95, 0.26))
        claws = cv.poly(*[P([(fl * (1.05 + dx), 3.15), (fl * (1.12 + dx * 1.7), 3.85), (fl * (1.27 + dx), 3.2)]) for fl in (1, -1) for dx in (-0.28, -0.03, 0.22)])
        q.over(np.clip(cv.blur(np.maximum(legs, claws), 0.06) * 2.4, 0, 1), '#120208', 0.9)
        q.over(claws, '#ffd8a0')
        q.mat(legs, skin, 0.42 + 0.50 * cv.form(legs, 0.35, 0.04, light=(-0.5, 0.7)))
        body, bmid, bhalf = limb(cv, P([(0.0, 2.05), (0.0, 1.2), (0.0, 0.1), (0.05, -0.75), (0.42, -1.75), (0.38 + 0.05 * w1, -2.65), (-0.20 + 0.06 * w1, -3.25), (-0.80 + 0.06 * w1, -3.35)]), (0.95, 1.55, 1.95, 1.45, 0.92, 0.78, 0.72, 0.62))
        spikes = []
        for i in range(26, len(bmid) - 4, 5):
            ax, ay = bmid[i + 1] - bmid[i - 1]
            ln = math.hypot(ax, ay)
            nx, ny = -ay / ln, ax / ln
            x, y, h_ = *bmid[i], bhalf[i]
            spikes.append([(x + nx * h_ * 0.8 - ax / ln * 0.18, y + ny * h_ * 0.8 - ay / ln * 0.18), (x + nx * (h_ + 0.34) - ax / ln * 0.22, y + ny * (h_ + 0.34) - ay / ln * 0.22), (x + nx * h_ * 0.8 + ax / ln * 0.18, y + ny * h_ * 0.8 + ay / ln * 0.18)])
        q.over(np.clip(cv.blur(np.clip(body + cv.poly(*spikes), 0, 1), 0.06) * 2.4, 0, 1), '#120208', 0.9)
        q.over(cv.poly(*spikes), '#c0502a')
        q.mat(body, skin, 0.42 + 0.52 * cv.form(body, 0.5, 0.05, light=(-0.75, 0.3)) + 0.07 * np.sign(np.sin((cv.x + cv.y) * 9) * np.sin((cv.x - cv.y) * 9)))
        # the plates of its belly, fire shining between them
        bl = cv.poly(P(spline([(0, 1.75), (-0.50, 1.1), (-0.62, 0.1), (-0.42, -0.8), (0.02, -1.7), (-0.05, -2.5), (0.22, -2.5), (0.42, -1.7), (0.40, -0.7), (0.52, 0.1), (0.42, 1.1)], 6, True)))
        rows = ((cv.y - cy) * 2.35 + 0.35 * np.abs(cv.x - cx)) % 1
        hot = 0.55 + 0.25 * math.sin(TAU * 2 * t) + 0.20 * np.sin((cv.y - cy) * 1.4 + TAU * t)
        q.over(bl, pick(FIRE, np.clip(0.46 + 0.26 * hot, 0, 1)))
        q.mat(bl * (rows > 0.26), lut('#5a1c10', '#a84a1c', '#e8943a', '#ffd48a'), 0.72 - 0.62 * rows + 0.12)
        # the head, looking down to the left
        hx0, hy0 = P([(-0.95 + 0.06 * w1, -3.36)])[0]
        dg = -24 + 3 * w1
        Hh = lambda pts: at(pts, hx0, hy0, 1.42, 1, dg)  # noqa: E731
        horns = cv.stroke(Hh(spline([(0.10, -0.26), (0.62, -0.66), (1.12, -0.86)], 5)), 0.30, 0.06, (Hh(spline([(0.24, -0.06), (0.80, -0.26), (1.24, -0.30)], 5)), 0.25, 0.05))
        skull = cv.poly(Hh([(0.42, -0.24), (0.12, -0.44), (-0.34, -0.40), (-0.74, -0.22), (-1.18, -0.20), (-1.34, 0.00), (-1.14, 0.12), (-0.5, 0.08), (-0.12, 0.20), (0.3, 0.32)]), Hh([(0.25, 0.30), (-0.15, 0.22), (-0.52, 0.44), (-0.94, 0.66), (-1.04, 0.84), (-0.58, 0.76), (-0.1, 0.54)]))
        q.over(np.clip(cv.blur(np.maximum(skull, horns), 0.06) * 2.4, 0, 1), '#120208', 0.95)
        q.over(horns, pick(lut('#6a3018', '#d89858', '#fff0c8'), 0.62 + 0.3 * (hy0 - cv.y)))
        q.mat(skull, skin, 0.52 + 0.55 * cv.form(skull, 0.22, 0.03, light=(-0.6, 0.6)))
        ex, ey = Hh([(-0.30, -0.17)])[0]
        # its breath falls on the towers
        mx, my = Hh([(-0.95, 0.38)])[0]
        tx, ty = 1.75, 14.0
        ln = math.hypot(tx - mx, ty - my)
        ux, uy = (tx - mx) / ln, (ty - my) / ln
        along, side = (cv.x - mx) * ux + (cv.y - my) * uy, (cv.y - my) * ux - (cv.x - mx) * uy
        w = 0.20 + 0.155 * np.clip(along, 0, 20) ** 0.95
        n1 = samp(tile(133, 4, 3), side / 6 + 0.2, along / 11 - t)
        n2 = samp(tile(134, 4, 3), side / 2.4, along / 5.0 - 2 * t)
        heat = 1.10 - (np.abs(side + (n1 - 0.5) * 1.5 * np.clip(along / 4, 0, 1)) / w) ** 1.6 - (0.5 - n2) * 1.7 * np.clip(along / 2.5, 0.1, 1) - np.clip((along - ln * 0.86) / (ln * 0.30), 0, 9)
        heat = heat * (along > -0.05)
        fm = np.clip(heat * 5, 0, 1)
        q.add(cv.blur(fm, 0.5), '#ff7a18', 0.62)
        q.over(fm, pick(FIRE, 0.42 + 0.46 * np.clip(heat * 0.9, 0, 1)))
        q.glow(mx, my, 1.2, '#ffd070', 0.8)
        q.glow(ex, ey, 0.55, '#ffe040', 0.9)
        q.over(cv.dots([(ex, ey, 0.13)]), '#fff8b0')
        embers(q, t, 56, 15, '#ff7a18', x=(0.6, 9.4), y=(14.5, 0.8), sway=0.8, hot='#ffe0a0')
        return q
    return paint


def blossoms(cv, r, spots, dark_=lut('#5a1038', '#b03070', '#f070a0', '#ffb0cc', '#ffe6f0', '#ffffff')):
    """Cherry blossom in clumps: [(x, y, size)…]."""
    for x, y, s_ in spots:
        petals = []
        for i in range(5):
            a = TAU * i / 5 + r.uniform(0, 1.2)
            petals.append(cv.ell(x + math.cos(a) * s_ * 0.55, y + math.sin(a) * s_ * 0.55, s_ * 0.52))
        m = np.clip(sum(petals), 0, 1)
        cv.over(np.clip(cv.blur(cv.shift(m, 0.03, 0.06), 0.05) * 1.5, 0, 1), '#5a1038', 0.7)
        cv.mat(m, dark_, 0.74 + 0.30 * ((x - cv.x) * 0.5 + (y - cv.y) * 0.8) / s_ + r.uniform(-0.12, 0.08))
        cv.over(cv.dots([(x, y, s_ * 0.24)]), '#d83070', 0.9)


def ronin(cv):
    """Samurai: a wanderer in a straw hat before a great moon, petals drifting past, grass bending in the wind."""
    r = np.random.RandomState(71)
    base = cv.new()
    base.sky((0, '#160a3a'), (0.28, '#40186a'), (0.55, '#a03a86'), (0.76, '#f08a8e'), (1, '#ffd0a0'))
    base.over(cv.dots([(r.uniform(0.4, 9.6), r.uniform(0.4, 7), r.choice((0.03, 0.045)), r.uniform(0.4, 0.9)) for _ in range(60)]), '#ffe8f4')
    mx, my, mr = 4.9, 6.5, 3.95
    base.glow(mx, my, 7.4, '#ff9ac0', 0.60, 1.8)
    moon = cv.ell(mx, my, mr)
    seas = cv.fbm(141, 2.8, octaves=5)
    base.mat(moon, lut('#d8688a', '#f89a94', '#ffc8a0', '#ffe4b8', '#fff4d8'), 0.86 - 0.42 * step(0.50, 0.68, seas) - 0.30 * (np.hypot(cv.x - mx, cv.y - my) / mr) ** 5)
    band = cv.fbm(142, 2.6, octaves=5, sx=2.8)
    for y, w_, k in ((4.4, 0.42, 0.6), (8.7, 0.55, 0.7)):
        base.over(np.exp(-((cv.y - y - 0.2 * np.sin(cv.x)) / w_) ** 2) * np.clip((band - 0.42) * 6, 0, 1), '#e87a9e', k)
    for pts, c, mist in (([(-0.5, 11.3), (1.2, 10.4), (2.6, 11.2), (4.2, 10.7), (6.2, 11.4), (8.2, 10.1), (10.5, 11.2)], '#a0407e', '#ffb0a8'), ([(-0.5, 12.1), (1.6, 11.6), (3.8, 12.4), (6.5, 12.0), (8.8, 11.5), (10.5, 12.2)], '#6a2468', '#e8809a')):
        m = cv.under(spline(pts, 10))
        base.over(m, c)
        base.over(m * np.clip((cv.y - 11.4) / 2.2, 0, 1), mist, 0.65)
    # a pagoda far off
    px, py = 1.75, 12.3
    pag = [[(px - 0.05, py - 4.6), (px + 0.05, py - 4.6), (px + 0.05, py - 3.6), (px - 0.05, py - 3.6)]]
    for i in range(4):
        w_ = 0.62 + 0.20 * i
        y = py - 3.7 + 0.95 * i
        pag += [spline([(px - w_ - 0.18, y + 0.24), (px - w_ * 0.62, y + 0.20), (px - 0.25, y - 0.16), (px + 0.25, y - 0.16), (px + w_ * 0.62, y + 0.20), (px + w_ + 0.18, y + 0.24), (px + w_, y + 0.36), (px - w_, y + 0.36)], 4, True), [(px - w_ * 0.55, y + 0.3), (px + w_ * 0.55, y + 0.3), (px + w_ * 0.55, y + 0.98), (px - w_ * 0.55, y + 0.98)]]
    base.over(cv.poly(*pag), '#42185a')
    base.over(cv.dots([(px, py - 2.35 + 0.95 * i, 0.10) for i in range(3)]), '#ffd070')
    ground = cv.under(spline([(-0.5, 13.9), (2.0, 13.6), (4.6, 13.0), (6.6, 13.15), (8.6, 13.9), (10.5, 14.3)], 10))
    # the wanderer
    fx, fy, sc = 5.35, 13.75, 1.10
    P = lambda pts: at(pts, fx, fy, sc)  # noqa: E731
    robe = lut('#0a0618', '#181038', '#2a1c5a', '#46348a', '#7a62c4', '#d0b0f0')
    legs = cv.poly(P(spline([(-1.45, 0.1), (-1.20, -1.4), (-0.85, -3.2), (0.85, -3.2), (1.15, -1.5), (1.40, 0.1)], 6) + [(0.35, 0.1), (0.02, -1.5), (-0.30, 0.1)]))
    torso = cv.poly(P(spline([(-1.0, -2.95), (-1.20, -4.2), (-1.02, -5.05), (-0.42, -5.55), (0.42, -5.55), (1.02, -5.05), (1.20, -4.2), (1.0, -2.95)], 6)))
    arm1 = cv.poly(P(spline([(0.75, -5.2), (1.35, -4.75), (1.85, -3.75), (2.05, -2.85), (1.30, -2.75), (1.05, -3.7), (0.80, -4.3)], 6, True)))
    arm2 = cv.poly(P(spline([(-0.75, -5.2), (-1.35, -4.7), (-1.80, -3.6), (-1.85, -2.7), (-1.05, -2.75), (-0.95, -3.7), (-0.75, -4.3)], 6, True)))
    hands = cv.dots([(*P([(1.72, -2.72)])[0], 0.24), (*P([(-1.45, -2.66)])[0], 0.22)])
    hat = cv.poly(P(spline([(-1.95, -5.55), (-0.95, -6.30), (0, -7.05), (0.95, -6.30), (1.95, -5.55)], 5) + spline([(1.95, -5.55), (0.9, -5.28), (0, -5.22), (-0.9, -5.28), (-1.95, -5.55)], 5)))
    sheath = P(spline([(1.0, -3.25), (-0.6, -2.95), (-2.75, -1.95)], 6))
    man = np.clip(legs + torso + arm1 + arm2, 0, 1)
    figure = np.clip(man + hat + hands, 0, 1)
    rims = np.clip(cv.rim(figure, -1, -0.25, 0.10) + 0.8 * cv.rim(figure, 1, -0.25, 0.09) + cv.rim(hat, 0, -1, 0.10), 0, 1)
    blade = [P([(1.62, -2.95), (2.35, -1.75), (2.95, -0.55), (3.35, 0.45)])]
    grass = [(r.uniform(-0.3, 10.3), r.uniform(0.6, 1.9), r.uniform(-0.2, 0.3), r.uniform()) for _ in range(150)]
    gy = lambda x: float(np.interp(x, (-0.5, 2.0, 4.6, 6.6, 8.6, 10.5), (13.9, 13.6, 13.0, 13.15, 13.9, 14.3)))  # noqa: E731
    # the branch above
    b1 = cv.stroke(spline([(10.4, 1.0), (8.4, 1.5), (6.4, 1.3), (4.4, 2.0), (2.6, 1.75), (1.4, 2.3)], 8), 0.46, 0.08, (spline([(8.0, 1.45), (7.0, 2.4), (5.9, 2.7)], 6), 0.20, 0.06), (spline([(5.6, 1.5), (4.9, 0.8), (3.9, 0.7)], 6), 0.18, 0.06), (spline([(9.6, 1.1), (9.4, 2.6), (8.7, 3.7)], 6), 0.24, 0.06))
    clumps = [(9.3, 1.2, 0.52), (8.5, 0.85, 0.46), (8.7, 1.9, 0.50), (7.6, 1.2, 0.48), (9.35, 2.7, 0.50), (8.8, 3.5, 0.42), (6.9, 2.35, 0.44), (6.1, 2.75, 0.38), (6.6, 1.1, 0.42), (5.5, 1.6, 0.44), (4.9, 0.95, 0.40), (4.0, 0.75, 0.36), (4.3, 2.05, 0.42), (3.3, 1.8, 0.38), (2.5, 1.8, 0.36), (1.6, 2.25, 0.32), (9.7, 3.4, 0.36), (7.4, 0.7, 0.40)]
    petals = [(r.uniform(-1, 11), r.uniform(), r.uniform(0.13, 0.23), r.uniform(0.2, 0.8), r.uniform(), r.choice((1, 1, 2))) for _ in range(60)]
    pink = ('#ff8ab4', '#f0609a', '#ffc4da')

    def paint(t):
        q = cv.new()
        q.c = base.c.copy()
        wind = lambda x: math.sin(TAU * (t - x * 0.11)) * 0.5 + math.sin(TAU * (2 * t - x * 0.2)) * 0.25  # noqa: E731
        # far petals
        def leaf(big):
            out = ([], [], [])
            for i, (x, ph, s_, w, o, sp) in enumerate(petals):
                if (i % 3 == 0) != big:
                    continue
                k = (ph + t * sp) % 1
                xx = x + 2.2 - 4.4 * k + w * math.sin(TAU * (2 * k + o))
                yy = -0.4 + 16.8 * k
                a = 360 * (2 * k + o)
                z = s_ * (1.35 if big else 0.8)
                sq = 0.35 + 0.65 * abs(math.sin(TAU * (3 * k + o)))
                out[i % 3 if not big else i // 3 % 3].append(at([(-1, 0), (-0.4, -0.62 * sq), (0.7, -0.45 * sq), (1, 0), (0.7, 0.45 * sq), (-0.4, 0.62 * sq)], xx, yy, z, 1, a))
            for ps, c in zip(out, pink):
                if ps:
                    q.over(cv.poly(*ps), c)
        leaf(False)
        # the scarf, streaming to the left
        sx, sy = P([(-0.35, -5.25)])[0]
        for off, ln, wd in ((0.0, 4.4, 0.62), (0.32, 3.5, 0.50)):
            path = [(sx - ln * k / 9, sy + off + 0.10 * k + (0.06 + 0.055 * k) * math.sin(TAU * (t * 2 - k * 0.17) + off * 4)) for k in range(10)]
            ribbon(q, spline(path, 5), wd, lambda s, off=off: 0.75 * math.sin(TAU * (2 * t - s * 1.6) + off * 5), lut('#3a0412', '#8a0a24', '#d81e3a', '#ff5a5e', '#ffc0a8'), 0.52, 0.30, 0.25, line='#2a0618')
        q.over(cv.stroke(sheath, 0.26, 0.18), '#0c0618')
        q.over(cv.stroke([(x, y - 0.06) for x, y in sheath], 0.06), '#b06ad0', 0.8)
        q.over(np.clip(cv.blur(figure, 0.05) * 2, 0, 1), '#0a0418', 0.9)
        q.mat(legs, robe, 0.26 + 0.10 * np.sin((cv.x - fx) * 9 + (cv.y - fy) * 0.8 * np.sign(cv.x - fx)) + 0.03 * (fy - cv.y))
        q.mat(np.maximum(arm1, arm2), robe, 0.34 + 0.45 * cv.form(np.maximum(arm1, arm2), 0.35, 0.06))
        q.mat(torso, robe, 0.38 + 0.40 * cv.form(torso, 0.5, 0.06))
        # the cloth crossing on his back, the sash
        q.over(cv.stroke(P([(-0.40, -5.45), (0.10, -4.3), (0.30, -3.3)]), 0.12, 0.10, (P([(0.40, -5.45), (-0.05, -4.4)]), 0.12, 0.10)), pick(robe, 0.80), 0.8)
        belt = cv.poly(P([(-1.03, -3.50), (1.03, -3.50), (1.0, -2.98), (-1.0, -2.98)]))
        q.over(belt, '#b81a34')
        q.over(cv.poly(P([(-0.26, -3.62), (0.26, -3.62), (0.34, -2.86), (-0.34, -2.86)])), '#e83a4a')
        q.over(hands, '#e8b08c')
        u = (cv.x - fx) / sc
        q.mat(hat, lut('#4a2410', '#8a4c20', '#c88a40', '#f0c878', '#fff0c0'), 0.58 - 0.16 * u + 0.09 * np.sin(np.arctan2(cv.y - (fy - 7.3 * sc), cv.x - fx) * 44) - 0.10 * ((cv.y - fy) / sc + 6.2))
        q.over(cv.stroke(P(spline([(-1.95, -5.55), (-0.9, -5.30), (0, -5.24), (0.9, -5.30), (1.95, -5.55)], 5)), 0.09), '#5a2a14')
        q.add(rims, '#ffb8d0', 0.80)
        # the sword: a light runs down it
        q.over(cv.stroke(blade[0], 0.27, 0.12), '#1a1030')
        q.over(cv.stroke(blade[0], 0.17, 0.06), '#e8f0ff')
        q.over(cv.stroke(P([(1.62, -2.95), (1.30, -3.55)]), 0.22), '#241038')
        q.over(cv.dots([(*P([(1.66, -2.88)])[0], 0.19)]), pick(GOLD, 0.75))
        k = (t * 1.0 + 0.2) % 1
        if k < 0.5:
            bx, by = np.interp(k * 2, (0, 0.33, 0.66, 1), [p[0] for p in blade[0]]), np.interp(k * 2, (0, 0.33, 0.66, 1), [p[1] for p in blade[0]])
            q.spark(bx, by, 1.5 * math.sin(k * 2 * math.pi), '#ffffff', 1.1, 0.06)
        q.over(ground, pick(lut('#140a26', '#2a1442', '#4a2060'), 0.75 - 0.22 * (cv.y - 13.2)))
        blades = ([], [])
        for i, (x, h_, lean, ph) in enumerate(grass):
            y = gy(x) + (0.15 if i % 2 else 1.1 + ph)
            b_ = -(0.35 + lean + 0.45 * wind(x)) * h_ * 0.6
            blades[i % 2].append((spline([(x, y), (x + b_ * 0.35, y - h_ * 0.6), (x + b_, y - h_)], 3), 0.13, 0.03))
        for bl, c in ((blades[1], '#7a3078'), (blades[0], '#241038')):
            q.over(cv.stroke(*bl[0], *bl[1:]), c)
        q.over(b1, '#2a1024')
        q.add(cv.rim(b1, 0, 1, 0.07), '#d06a90', 0.6)
        blossoms(q, np.random.RandomState(5), clumps)
        leaf(True)
        return q
    return paint


def photons(cv, cx, cy, size, tilt, roll, steps=260):
    """Light bent round a black hole: for every pixel where its ray meets the disc (first and second time) and where it ends.
    Everything in radii of the hole; the eye is 16 away, `tilt` degrees over the disc."""
    c, s_ = math.cos(math.radians(roll)), math.sin(math.radians(roll))
    px, py = (cv.x - cx) / size, -(cv.y - cy) / size
    px, py = px * c - py * s_, px * s_ + py * c
    a = math.radians(tilt)
    eye = np.array([0, math.sin(a) * 16, -math.cos(a) * 16], F)
    fwd = -eye / 16
    right = np.array([1, 0, 0], F)
    up = np.cross(fwd, right)
    d = fwd + right * (px / 16)[..., None] + up * (py / 16)[..., None]
    d = (d / np.linalg.norm(d, axis=-1, keepdims=True)).astype(F)
    p = np.broadcast_to(eye, d.shape).astype(F).copy()
    h2 = (np.cross(p, d) ** 2).sum(-1).astype(F)
    hits = [np.zeros((cv.H, cv.W, 2), F) for _ in range(3)]
    n = np.zeros((cv.H, cv.W), int)
    alive = np.ones((cv.H, cv.W), bool)
    for _ in range(steps):
        r2 = (p * p).sum(-1)
        r = np.sqrt(r2)
        dt = np.clip(r * 0.10, 0.03, 0.9)[..., None]
        d = d - p * (1.5 * h2 / np.maximum(r2 * r2 * r, 1e-3))[..., None] * dt
        q = p + d * dt
        cross = alive & (p[..., 1] * q[..., 1] < 0)
        if cross.any():
            k = p[..., 1] / (p[..., 1] - q[..., 1] + 1e-9)
            x, z = p[..., 0] + (q[..., 0] - p[..., 0]) * k, p[..., 2] + (q[..., 2] - p[..., 2]) * k
            rad = np.hypot(x, z)
            ok = cross & (rad > 2.4) & (rad < 9.5)
            for i in range(3):
                m = ok & (n == i)
                hits[i][m, 0], hits[i][m, 1] = rad[m], np.arctan2(z, x)[m]
            n[ok] += 1
        p = np.where(alive[..., None], q, p)
        alive &= (r > 1.02)
        if ((r > 20) | ~alive).all():
            break
    return hits, n, ~alive, d / np.linalg.norm(d, axis=-1, keepdims=True)


def blackhole(cv):
    """Black hole: its shadow, the glowing disc bent over and under it, two jets of light, the stars drawn round it."""
    cx, cy = 5.0, 6.9
    hits, n, hole, d = photons(cv, cx, cy, 0.76, 8.0, -20.0)
    # the sky behind, bent
    u, v = np.arctan2(d[..., 0], d[..., 2]) / TAU, np.arcsin(np.clip(d[..., 1], -1, 1)) / math.pi
    r = np.random.RandomState(3)
    sky_ = np.zeros((512, 512), F)
    for _ in range(620):
        y, x = r.randint(512), r.randint(512)
        b = r.uniform(0.3, 1.2) ** 2
        sky_[y, x] += b
        sky_[y, (x + 1) & 511] += b * 0.7
        sky_[(y + 1) & 511, x] += b * 0.7
        sky_[(y + 1) & 511, (x + 1) & 511] += b * 0.6
    su, sv = u * 3.6, v * 2.4
    base = cv.new()
    neb = samp(tile(151, 4, 5), u * 2.6, v * 2.0)
    neb2 = samp(tile(152, 4, 5), u * 2.2 + 0.3, v * 1.8)
    base.sky((0, '#03040f'), (0.5, '#070818'), (1, '#0c0a20'))
    base.add(np.clip(neb - 0.50, 0, 1), '#5a3aff', 0.75)
    base.add(np.clip(neb2 - 0.52, 0, 1), '#ff3a8a', 0.55)
    base.c *= (~hole)[..., None]
    twin = np.random.RandomState(4).uniform(0, 1, (64, 64)).astype(F)[(sv * 40).astype(int) % 64, (su * 40).astype(int) % 64]
    stars = samp(sky_, su, sv) * ~hole
    tex, tex2 = tile(153, 8, 4), tile(154, 16, 3)
    c, s_ = math.cos(math.radians(-20)), math.sin(math.radians(-20))
    jx, jy = (cv.x - cx) * c + (cv.y - cy) * s_, (cv.y - cy) * c - (cv.x - cx) * s_
    heatmap = lut('#1a0400', '#6a1402', '#c83c06', '#ff7a14', '#ffb84a', '#ffe8b0', '#ffffff')
    # peaks of a dead moon in front
    rock = cv.poly([(-0.5, 17), (-0.5, 13.9), (0.5, 13.3), (1.2, 13.9), (2.0, 12.9), (2.6, 13.8), (3.5, 14.4), (4.6, 14.0), (5.4, 14.6), (6.6, 14.1), (7.5, 13.2), (8.1, 13.8), (8.9, 12.6), (9.6, 13.4), (10.5, 12.9), (10.5, 17)])
    rn = cv.fbm(155, 1.0, octaves=5, ridged=True)
    rrim = cv.rim(rock, -0.1, -1, 0.13)

    def paint(t):
        q = cv.new()
        q.c = base.c.copy()
        q.add(np.clip(stars, 0, 1.4), '#e8f0ff', 0.95 * (0.75 + 0.35 * np.sin(TAU * (t + twin))))
        # the jets, behind the disc
        for sg in (-1, 1):
            along = jy * sg
            w = 0.10 + 0.085 * np.clip(along, 0, 20)
            k = np.clip(along - 0.4, 0, 1) * np.exp(-along / 5.0)
            knots = 0.95 + 0.38 * np.sin(TAU * (along * 0.34 - t)) + 0.22 * np.sin(TAU * (along * 0.8 - 2 * t))
            tw = 0.35 * w * np.sin(TAU * (along * 0.30 - t))
            q.add(np.exp(-((jx - tw) / w) ** 2) * k * np.clip(knots, 0.15, 2), '#8ac8ff', 1.25)
            q.add(np.exp(-((jx) / (w * 3.0)) ** 2) * k, '#3a5cff', 0.55)
        q.c *= np.where(hole, 0.0, 1.0)[..., None]
        for i in (2, 1, 0):
            rad, ph = hits[i][..., 0], hits[i][..., 1]
            m = (n > i)
            if not m.any():
                continue
            v_ = 0.0
            for k in (0, 1):                 # the gas goes round, faster further in
                st = (t + k * 0.5) % 1
                w = 1 - abs(2 * st - 1)
                turn_ = ph + (st - 0.5) * 9.0 / np.maximum(rad, 2.0) ** 1.3 + k * 2.0
                v_ = v_ + w / math.sqrt(t_norm(t)) * (0.6 * samp(tex, turn_ / TAU * 1.0, rad * 0.21) + 0.4 * samp(tex2, turn_ / TAU * 1.0, rad * 0.45) - 0.5)
            fall = np.clip((rad - 2.5) * 2.4, 0, 1) * np.clip((9.4 - rad) / 3.6, 0, 1) ** 1.3 * (3.4 / np.maximum(rad, 2.4)) ** 1.15
            boost = (1 + 0.50 * np.cos(ph)) ** 1.7        # what comes towards us is brighter
            b = np.clip(fall * boost * (0.62 + 1.9 * v_), 0, 1.6)
            al = np.clip(fall * 2.6, 0, 1) * m * (0.92 if i == 0 else 0.85)
            q.over(al, pick(heatmap, np.clip(b * 0.80 + 0.08, 0, 1)) * (0.95 + 0.5 * np.clip(b - 0.7, 0, 1))[..., None])
        # the ring of light at the edge of the shadow
        edge = np.clip(cv.blur(hole.astype(F), 0.05), 0, 1)
        ring = np.clip(edge * (1 - edge) * 4, 0, 1) ** 2
        q.add(ring * (0.7 + 0.3 * np.sin(np.arctan2(jy, jx) - TAU * t)), '#ffd9a0', 0.9)
        q.add(np.exp(-(np.hypot(jx / 5.2, jy / 2.6)) ** 2 * 1.6) * (1 - edge * (n == 0)), '#ff6a1a', 0.26)
        q.over(rock, pick(lut('#040308', '#100a14', '#2a1820', '#5a3428'), 0.30 + 0.9 * (rn - 0.4) - 0.10 * (cv.y - 13.5)))
        q.add(rrim, '#ffa050', 0.9)
        q.spark(2.0, 3.0, 0.7 + 0.2 * math.sin(TAU * t), '#c8dcff', 0.8, 0.06)
        q.spark(8.3, 11.2, 0.6 + 0.2 * math.sin(TAU * t + 2), '#ffd8f0', 0.7, 0.06)
        return q
    return paint


def nightexpress(cv):
    """Night train: it comes straight at you through the lit city, rain in its headlights."""
    vx, vy = 5.0, 6.1
    dx, dy = cv.x - vx, cv.y - vy
    r = np.random.RandomState(12)
    base = cv.new()
    base.sky((0, '#070824'), (0.25, '#141450'), (0.42, '#4a2478'), (0.50, '#8a3a90'), (1, '#1a1030'))
    base.glow(vx, vy, 5.0, '#ff5ab0', 0.55, 1.8)
    sky_ = [(x, w, h_) for x, w, h_ in ((2.9, 0.5, 2.2), (3.7, 0.42, 3.1), (4.35, 0.36, 2.3), (5.0, 0.30, 3.6), (5.6, 0.4, 2.6), (6.3, 0.44, 3.3), (7.0, 0.5, 2.4))]
    base.over(cv.poly(*[[(x - w, vy + 1), (x - w, vy - h_), (x + w, vy - h_), (x + w, vy + 1)] for x, w, h_ in sky_]), '#2a1858', 0.9)
    base.over(cv.dots([(x + r.uniform(-w, w) * 0.8, vy - r.uniform(0.2, h_ - 0.2), 0.045) for x, w, h_ in sky_ for _ in range(12)]), '#ffb0e0', 0.8)
    # walls of houses on both sides: how far away each pixel of them is, how high over the rails
    side = np.where(dx > 0, 1, 0)
    wall_x = 3.7
    z = wall_x / np.maximum(np.abs(dx), 0.05)                    # 1 at the picture's edge, grows towards the middle
    hh = -dy * z                                                  # height in units at the front
    zf = 4.6 / np.maximum(dy, 0.05)                               # the ground
    blocks = 3
    lb = 1.15
    tall = np.array([[7.2, 4.6, 9.2], [5.2, 9.6, 6.6]], F)
    tone = np.array([[0.30, 0.55, 0.18], [0.5, 0.22, 0.42]], F)
    glowc = np.array([[hx('#ffc860'), hx('#5ae0ff'), hx('#ff7ad0')], [hx('#7af0ff'), hx('#ffd070'), hx('#c090ff')]])
    lamps_on = r.uniform(0, 1, (2, 3, 32, 8)).astype(F)
    drops = [(r.uniform(-1, 12), r.uniform(0, 17), r.uniform(0.5, 1.2), r.choice((2, 3))) for _ in range(110)]
    body = lut('#04060e', '#0e1630', '#1c2c5a', '#34508e', '#6a90c8', '#c0dcf4', '#ffffff')

    def paint(t):
        q = cv.new()
        q.c = base.c.copy()
        go = -blocks * lb * t                 # we ride before it: the houses fall back
        zz = z + go
        b = np.floor(zz / lb).astype(int) % blocks
        f = (zz / lb) % 1
        top = tall[side, b]
        m = ((hh < top) & (np.abs(dx) > 0.42) & (hh > -4.6)).astype(F)
        gap = (f > 0.05) & (f < 0.95)
        far = np.clip(1.0 / np.maximum(z, 0.4), 0, 1)                # near = 1
        col = pick(lut('#0c0c2c', '#24246a', '#4a3c9c', '#7a5cc8'), tone[side, b] * 0.9 + 0.12 - 0.03 * hh) * (0.60 + 0.5 * far)[..., None]
        q.over(m, col)
        q.over(m * ~gap, '#05051a', 0.9)
        # windows
        wu, wv = f * 3, (hh + 4.6) / 1.30
        iu, iv = np.floor(wu).astype(int), np.floor(wv).astype(int)
        fu, fv = wu - iu, wv - iv
        on = lamps_on[side, b, np.clip(iv, 0, 31), np.clip(iu, 0, 7)]
        pane = m * gap * (fu > 0.16) * (fu < 0.84) * (fv > 0.20) * (fv < 0.80) * (hh < top - 0.5) * (hh > -3.4)
        q.over(pane, '#141440', 0.7)
        q.over(pane * (on > 0.30), glowc[side, b] * (0.45 + 0.65 * on)[..., None])
        edge_ = m * (np.abs(hh - top) < 0.16)
        q.over(edge_, '#b8a0f0', 0.6)
        # neon: long signs standing out of the walls
        sign = m * ((b == 1) & (f > 0.34) & (f < 0.62) & (hh > -1.6) & (hh < 3.0))
        frame_ = sign * ((f < 0.40) | (f > 0.56) | (hh < -1.2) | (hh > 2.6))
        q.over(sign, '#1a0630')
        sc_ = np.where(side == 1, 1.0, 0.0)[..., None] * hx('#ff3a9a') + np.where(side == 1, 0.0, 1.0)[..., None] * hx('#30e0ff')
        q.over(np.clip(frame_ + sign * ((np.floor((hh + 1.6) * 1.7) % 2 == 0) & (f > 0.44) & (f < 0.52)), 0, 1), sc_ * 1.25)
        q.add(cv.blur(frame_, 0.4), '#d060ff', 0.8)
        # the ground: wet, the sleepers run under the train
        gm = np.clip((dy - 0.35) * 3, 0, 1) * (np.abs(dx) < np.maximum(dy, 0) * 0.86)
        q.over(np.clip((dy - 0.5) * 2, 0, 1) * (hh < -4.6), '#0a0a1e')
        sl = (zf * 2.0 + go * 2.0 / lb) % 1
        q.over(gm, '#12122c')
        q.over(gm * (sl < 0.42) * (np.abs(dx) < dy * 0.60), '#4a3a60')
        wet = samp(tile(161, 8, 3), dx / np.maximum(dy, 0.3) * 0.6, zf * 0.12)
        q.add(gm * np.clip(wet - 0.42, 0, 1), '#c05aff', 0.65)
        q.add(np.exp(-(dx / (0.22 + 0.30 * np.maximum(dy, 0))) ** 2) * np.clip((dy - 5.6) / 3, 0, 1), '#ffd890', 0.35)
        for k in (-1, 1):
            rail = np.clip(1 - np.abs(dx - k * dy * 0.40) / (0.030 * np.maximum(dy, 0.2) + 0.02), 0, 1) * (dy > 0.4)
            q.over(rail, '#dcd8ff', 0.95)
        # the train
        sh = 0.045 * math.sin(TAU * 6 * t)
        ty = 0.03 * math.cos(TAU * 5 * t)
        X = lambda pts: [(vx + x + sh, y + ty) for x, y in pts]  # noqa: E731
        roof = cv.poly(X([(-1.85, 6.75), (-0.42, 5.55), (0.42, 5.55), (1.85, 6.75)]))
        q.over(np.clip(cv.blur(roof, 0.05) * 2, 0, 1), '#02030a')
        q.mat(roof, body, 0.34 + 0.18 * np.sin(dx * 3.2 / np.maximum(cv.y - 4.9, 0.2)))
        nose = spline([(-2.05, 11.6), (-2.2, 9.6), (-2.05, 7.6), (-1.45, 6.55), (0, 6.25), (1.45, 6.55), (2.05, 7.6), (2.2, 9.6), (2.05, 11.6)], 8)
        front = cv.poly(X(nose + [(1.6, 12.2), (-1.6, 12.2)]))
        q.over(np.clip(cv.blur(front, 0.07) * 2.2, 0, 1), '#02030a')
        fo = cv.form(front, 0.7, 0.08)
        q.mat(front, body, 0.44 + 0.42 * fo - 0.05 * (cv.y - 9))
        band = cv.poly(X(spline([(-2.18, 9.75), (0, 10.25), (2.18, 9.75)], 6) + spline([(2.14, 10.45), (0, 11.0), (-2.14, 10.45)], 6)))
        q.over(band * front, '#e8264a')
        q.over(cv.stroke(X(spline([(-2.18, 9.7), (0, 10.2), (2.18, 9.7)], 6)), 0.10) * front, '#ffd0d8')
        glass = cv.poly(X(spline([(-1.62, 8.95), (-1.55, 7.75), (-1.05, 7.05), (0, 6.85), (1.05, 7.05), (1.55, 7.75), (1.62, 8.95), (0, 9.25)], 7, True)))
        q.over(np.clip(cv.blur(glass, 0.05) * 1.8, 0, 1) * front, '#04060e')
        q.over(glass, pick(lut('#1a2a5a', '#5a4a80', '#ffb050', '#ffe0a0'), 0.30 + 0.50 * np.clip((cv.y - 7.2) / 2, 0, 1) - 0.05 * np.abs(dx)))
        q.over(cv.poly(X(spline([(-0.95, 9.1), (-0.90, 8.45), (-0.62, 8.2), (-0.35, 8.45), (-0.30, 9.15)], 5))) * glass, '#140a1c')
        q.over(cv.dots([(vx - 0.62 + sh, 8.0 + ty, 0.22)]) * glass, '#140a1c')
        q.over(cv.stroke(X([(0, 6.85), (0, 9.2)]), 0.10) * glass, '#04060e')
        q.over(glass * np.clip(1 - np.abs(dx * 0.9 + (cv.y - 8) * 0.7 - 0.9) / 0.16, 0, 1), '#ffffff', 0.35)
        plow = cv.poly(X([(-1.95, 11.55), (1.95, 11.55), (1.45, 12.65), (0, 12.95), (-1.45, 12.65)]))
        q.over(np.clip(cv.blur(plow, 0.05) * 2, 0, 1), '#02030a')
        q.mat(plow, IRON, 0.46 + 0.4 * cv.form(plow, 0.3, 0.04) + 0.16 * np.sign(np.sin(dx * 9)))
        # its lights
        fl = 1 + 0.05 * math.sin(TAU * 4 * t)
        for lx, ly, rr in ((-1.38, 10.75, 0.40), (1.38, 10.75, 0.40), (0, 6.62, 0.22)):
            x, y = vx + lx + sh, ly + ty
            q.over(cv.dots([(x, y, rr + 0.12)]), '#0a0c18')
            q.over(cv.dots([(x, y, rr)]), '#fffbe8')
            q.glow(x, y, 2.6 if rr > 0.3 else 1.5, '#ffd890', 0.62 * fl, 2.6)
            q.spark(x, y, 2.1 * fl if rr > 0.3 else 1.0, '#fff4d8', 0.60, 0.045)
        cone = sum(np.clip(1 - np.abs(cv.x - (vx + k * 1.38) - k * (cv.y - 10.75) * 0.30) / (0.4 + (cv.y - 10.75) * 0.42), 0, 1) * (cv.y > 10.75) for k in (-1, 1))
        q.add(cone * np.clip(1 - (cv.y - 10.75) / 6.5, 0, 1), '#ffe0a0', 0.22)
        # a spark on the wire
        k = (t * 1.0) % 1
        if k < 0.22 or 0.5 < k < 0.58:
            z_ = 1.0 - (k % 0.5) / 0.22
            q.glow(vx + 0.3, 5.5, 2.2, '#8ac8ff', 0.9 * max(0, z_))
            q.spark(vx + 0.3, 5.5, 1.5 * max(0.2, z_), '#eaf6ff', 1.2 * max(0, z_), 0.06, 20)
        q.over(cv.stroke([(vx - 0.1, 5.6), (vx + 0.55, 5.2), (vx - 0.05, 4.95)], 0.07, 0.07, ([(vx - 0.5, 4.92), (vx + 0.5, 4.92)], 0.07, 0.07)), '#0a0c1c')
        lines = []
        for x, y, ln, sp in drops:
            yy = (y + t * 17 * sp) % 17 - 0.7
            xx = x - yy * 0.10
            lines.append(([(xx, yy), (xx - ln * 0.10, yy + ln)], 0.03, 0.055))
        rain = cv.stroke(*lines[0], *lines[1:])
        q.add(rain, '#a8b8ff', 0.32)
        q.add(rain * np.clip(1 - np.hypot(dx / 4.2, (cv.y - 11.3) / 4), 0, 1), '#ffe8b8', 1.0)
        return q
    return paint


def shaggy(pts, jag, n=6, every=2):
    """An outline with fur: teeth along it, jag[i] long at its i-th corner."""
    line = spline(pts, n, True)
    j = np.interp(np.arange(len(line)) / n, range(len(jag) + 1), [*jag, jag[0]])
    out = []
    m = len(line)
    for i, (x, y) in enumerate(line):
        (x0, y0), (x1, y1) = line[i - 1], line[(i + 1) % m]
        ln = math.hypot(x1 - x0, y1 - y0) or 1
        tx, ty = (x1 - x0) / ln, (y1 - y0) / ln
        k = j[i] * (1.45, 0.55, 1.0, 0.35, 1.25, 0.8)[i // every % 6] if i % every == 0 else 0
        out.append((x + ty * k + tx * k * 0.7, y - tx * k + ty * k * 0.7))
    return out


def wolfmoon(cv):
    """Wolf moon: a wolf made of the night howls at the moon and the moon answers it with light."""
    r = np.random.RandomState(81)
    base = cv.new()
    base.sky((0, '#040a1e'), (0.35, '#0c2448'), (0.62, '#1c5478'), (0.80, '#3c8a9c'), (1, '#0e2c44'))
    base.over(cv.dots([(r.uniform(0.4, 9.6), r.uniform(0.4, 11), r.choice((0.03, 0.045)), r.uniform(0.4, 1)) for _ in range(110)]), '#e0f4ff')
    mx, my, mr = 4.55, 5.0, 3.95
    base.glow(mx, my, 8.0, '#7ad0ff', 0.62, 1.9)
    d = np.hypot(cv.x - mx, cv.y - my) / mr
    moon = cv.ell(mx, my, mr)
    ball = np.sqrt(np.clip(1 - d * d, 0, 1))
    u, v = (cv.x - mx) / (0.45 + 0.55 * ball), (cv.y - my) / (0.45 + 0.55 * ball)       # drawn on a ball
    seas = samp(tile(171, 4, 5), u / 11 + 0.2, v / 11 + 0.1)
    fine = samp(tile(172, 8, 4), u / 7, v / 7)
    val = 0.84 - 0.44 * step(0.48, 0.62, seas) + 0.22 * (fine - 0.5) - 0.26 * d ** 4
    for _ in range(46):
        a, q = r.uniform(0, TAU), math.sqrt(r.uniform(0, 1)) * 3.5
        s_ = r.uniform(0.12, 0.34) if r.uniform() < 0.8 else r.uniform(0.4, 0.62)
        x, y = math.cos(a) * q, math.sin(a) * q
        dd = np.hypot(u - x, v - y) / s_
        val = val - 0.20 * np.exp(-(dd / 0.75) ** 4) + 0.22 * np.exp(-((dd - 1) / 0.22) ** 2) * (0.55 - 0.6 * ((u - x) + (v - y)) / s_ / 2)
    base.mat(moon, lut('#1c4866', '#4a88a8', '#92c6d8', '#d0eef6', '#f8ffff'), np.clip(val, 0, 1))
    mist = tile(173, 4, 5)
    peaks = [(-0.5, 11.4), (0.9, 9.7), (2.0, 11.0), (3.2, 10.2), (4.6, 11.9), (6.3, 10.9), (7.9, 9.5), (9.0, 10.9), (10.5, 10.1)]
    far = cv.under(peaks)
    frim = cv.rim(far, 0.1, -1, 0.12)
    trees = np.maximum(cv.under([(-1, 12.7), (11, 12.6)]), cv.poly(*firs(12.9, 33, 15, (1.6, 3.6))))
    rock = cv.poly([(1.2, 17), (1.7, 15.6), (1.3, 15.0), (2.3, 14.3), (3.1, 13.95), (6.4, 13.85), (8.1, 14.1), (9.6, 13.7), (10.6, 14.0), (10.6, 17)])
    rn = cv.fbm(175, 0.9, octaves=5, ridged=True)
    rlit = cv.form(rock, 0.5, 0.05)
    body = [(-1.62, -6.72), (-1.06, -6.20), (-0.56, -5.86), (-0.02, -5.92), (0.62, -6.02), (0.22, -5.40), (0.72, -4.75), (1.10, -3.95), (1.50, -3.0), (1.86, -2.0), (2.05, -1.0), (2.25, -0.42), (3.0, -0.52), (3.75, -0.10), (3.95, 0.32), (3.1, 0.42), (2.0, 0.22),
            (0.95, 0.20), (0.25, 0.20), (0.34, -0.06), (0.72, -0.30), (0.42, -1.05), (0.10, -1.45), (0.0, -0.75), (0.02, 0.20), (-0.78, 0.20), (-0.72, -0.05), (-0.52, -0.32), (-0.62, -1.5), (-0.98, -2.35), (-1.26, -3.15), (-1.20, -3.95), (-1.02, -4.70), (-1.22, -5.22), (-1.52, -5.62), (-1.92, -6.18), (-1.80, -6.28), (-1.26, -5.80)]
    jag = [0, 0, 0.03, 0.04, 0, 0.08, 0.13, 0.15, 0.13, 0.10, 0.08, 0.10, 0.17, 0.17, 0.02, 0.17, 0.07, 0, 0, 0, 0, 0.05, 0.05, 0, 0, 0, 0, 0, 0.05, 0.14, 0.20, 0.20, 0.12, 0.04, 0, 0, 0, 0]
    fx, fy, sc = 5.15, 13.95, 1.06
    hide = lut('#02060f', '#081628', '#12304a', '#24587a', '#4a96b4', '#a4e0ec', '#ffffff')
    fur_t = tile(176, 16, 3)
    marks = [[(-0.62, -5.30), (0.10, -4.70), (0.55, -3.80), (0.85, -2.80), (1.20, -1.85), (1.15, -1.0)], [(-0.75, -4.35), (-0.30, -3.75), (-0.05, -2.95), (0.30, -2.30)], [(-0.88, -3.25), (-0.52, -2.65), (-0.38, -1.95), (-0.32, -1.2)], [(1.55, -1.35), (1.35, -0.65), (1.75, -0.15), (2.7, -0.06), (3.4, 0.12)], [(-1.02, -5.92), (-0.72, -5.62), (-0.35, -5.55)]]

    def paint(t):
        q = cv.new()
        q.c = base.c.copy()
        nose = (fx - 1.80 * sc, fy - 6.55 * sc)
        # the howl: rings of light going up to the moon
        dist = np.hypot(cv.x - nose[0], cv.y - nose[1])
        ang = np.arctan2(cv.y - nose[1], cv.x - nose[0])
        cone = np.clip(1 - np.abs(ang + 1.95) / 0.85, 0, 1) ** 0.7
        for i in range(4):
            k = (t + i / 4) % 1
            q.add(np.exp(-((dist - 0.3 - 5.6 * k) / (0.07 + 0.10 * k)) ** 2) * cone, '#e8ffff', 0.75 * (1 - k) * min(1, k * 6))
        c1 = flow(mist, cv.x / 15, cv.y / 6.5, 0.26, 0.0, t)
        band = np.exp(-((cv.y - 6.9 - 0.3 * np.sin(cv.x * 0.7)) / 0.75) ** 2) + 0.8 * np.exp(-((cv.y - 3.0 - 0.2 * np.sin(cv.x)) / 0.45) ** 2)
        q.over(np.clip((c1 - 0.44) * 5, 0, 1) * np.clip(band, 0, 1), '#3a7c9c', 0.72)
        q.over(far, '#1a4a68')
        q.add(frim, '#c0f0ff', 0.55)
        q.over(np.clip((cv.y - 10.4) / 2.4, 0, 1) * far, '#58a4b4', 0.55)
        q.over(trees, '#082238')
        c2 = flow(mist, cv.x / 12 + 0.3, cv.y / 5, -0.30, 0.0, t)
        q.over(np.clip((c2 - 0.40) * 3.2, 0, 1) * np.exp(-((cv.y - 13.0) / 1.2) ** 2), '#7cc4cc', 0.60)
        q.over(np.clip(cv.blur(rock, 0.06) * 2, 0, 1), '#02060f')
        q.mat(rock, hide, 0.30 + 0.45 * rlit + 0.7 * (rn - 0.42) - 0.08 * (cv.y - 14))
        # the wolf: its fur stirs
        stir = lambda i: 1 + 0.35 * math.sin(TAU * (t + i * 0.13))  # noqa: E731
        sway = 0.05 * math.sin(TAU * t)
        pts = [(x + sway * np.clip((-y - 3) / 3, 0, 1) - (0.08 * math.sin(TAU * t + 1) if i in (12, 13, 14, 15) else 0), y - 0.05 * math.sin(TAU * t) * (y < -2) - (0.12 * math.sin(TAU * t) if i in (13, 14) else 0)) for i, (x, y) in enumerate(body)]
        m = cv.poly(at(shaggy(pts, [j * stir(i) for i, j in enumerate(jag)]), fx, fy, sc))
        q.add(cv.blur(m, 0.7) * (1 - m), '#5ad8ff', 0.42)
        q.over(np.clip(cv.blur(m, 0.05) * 2, 0, 1), '#02050c')
        X, Y = (cv.x - fx) / sc, (cv.y - fy) / sc
        strand = samp(fur_t, (X * 0.9 + Y * 0.42) * 0.30, (Y * 0.9 - X * 0.42) * 0.075 + 0.02 * math.sin(TAU * t))
        fo = cv.form(m, 0.65, 0.05, light=(-0.75, -0.65))
        q.mat(m, hide, 0.24 + 0.42 * fo + 0.42 * (strand - 0.5))
        q.add(np.clip(cv.rim(m, -0.8, -0.6, 0.12) * 1.3, 0, 1), '#c8f6ff', 0.85)
        lines = [(at(spline(p_, 5), fx, fy, sc), 0.13, 0.04) for p_ in marks]
        glow_ = cv.stroke(*lines[0], *lines[1:]) * m
        run = 0.5 + 0.5 * np.sin(TAU * (t + Y * 0.22))
        q.add(cv.blur(glow_, 0.16) * (0.4 + run), '#28c8ff', 1.2)
        q.over(glow_, np.array([0.55, 0.96, 1.0], F) * (0.65 + 0.6 * run)[..., None])
        ex, ey = at([(-0.78, -5.80)], fx, fy, sc)[0]
        q.over(cv.stroke([(ex - 0.12, ey - 0.02), (ex + 0.13, ey + 0.09)], 0.10, 0.05), '#e8ffff')
        # breath
        for i in range(6):
            k = (t + i / 6) % 1
            q.over(cv.blur(cv.ell(nose[0] - 0.15 - 0.9 * k, nose[1] - 0.2 - 1.7 * k, 0.14 + 0.45 * k), 0.12), '#dcfaff', 0.42 * (1 - k))
        embers(q, t, 30, 9, '#40d0ff', x=(0.6, 9.4), y=(15.2, 6.5), sway=0.7, hot='#e0fbff', most=1)
        return q
    return paint


def gear(cv, q, cx, cy, teeth, arms, module, phase, mat, v=0.52, thick=0.16, hub=0.30, rim=0.20, gem=None, solid=False):
    """A cog wheel seen from the front: its thick edge, its rim, its arms with light through between them, its hub."""
    R = teeth * module / 2
    dx, dy = cv.x - cx, cv.y - cy

    def shape(dx, dy):
        r = np.hypot(dx, dy)
        a = np.arctan2(dy, dx) - phase
        f = np.abs(((a * teeth / TAU) % 1) - 0.5) * 2            # 0 in the middle of a gap … 1 on a tooth
        edge = R - module * 0.62 + module * 1.18 * np.clip((f - 0.36) / 0.24, 0, 1)
        m = np.clip((edge - r) * cv.k + 0.5, 0, 1)
        if not solid:
            b = (a * arms / TAU) % 1
            off = np.minimum(b, 1 - b) * TAU / arms * r             # how far from the nearest arm
            r0, r1 = R * hub, R * (1 - rim) - module * 0.55
            wide = 0.09 * R + 0.05 * r
            hole = np.clip((off - wide) * cv.k * 0.8, 0, 1) * np.clip((r - r0) * cv.k * 0.8, 0, 1) * np.clip((r1 - r) * cv.k * 0.8, 0, 1)
            m = m * (1 - hole)
        m = m * np.clip((r - R * 0.07) * cv.k + 0.5, 0, 1)
        return m, r, a
    m, r, a = shape(dx, dy)
    under, _, _ = shape(dx - thick * 0.45, dy - thick)
    q.dark(np.clip(cv.blur(cv.shift(under, 0.10, 0.22), 0.16) * 1.1, 0, 1), 0.62)
    q.mat(under, mat, v - 0.36)
    th = np.arctan2(dy, dx)
    lit = -0.55 * np.cos(th) - 0.83 * np.sin(th)
    rr = r / R
    val = v + 0.13 * np.cos(2 * (th + 0.95)) + 0.10 * np.cos(3 * th + 1.0)            # the shine of turned metal stands still
    val = val + 0.05 * np.sin(rr * 70)
    c0 = 1 - rim - module * 0.55 / R
    val = val + 0.34 * lit * np.exp(-((rr - 0.97) / 0.045) ** 2) - 0.26 * lit * np.exp(-((rr - c0 - 0.03) / 0.03) ** 2) + 0.30 * lit * np.exp(-((rr - hub * 0.98) / 0.05) ** 2) - 0.22 * np.exp(-((rr - 0.86) / 0.018) ** 2)
    q.mat(m, mat, val)
    lite = np.clip(m - cv.shift(m, 0.05, 0.08), 0, 1)
    q.add(lite, pick(mat, 0.85), 0.42)
    if gem is not None:
        jewel(q, cx, cy, R * hub * 0.62, gem, 8, 0, 0.6, glow=0.35)
    else:
        b = cv.ell(cx, cy, R * hub * 0.5)
        q.mat(b, mat, v + 0.14 + 0.5 * cv.form(b, R * hub * 0.3, 0.03))
    return m


def mesh(a, b, phase_a, teeth_a, teeth_b):
    """How wheel b has to be turned so its teeth go between those of wheel a."""
    al = math.atan2(b[1] - a[1], b[0] - a[0])
    f = ((al - phase_a) * teeth_a / TAU) % 1
    return al + math.pi - (0.5 - f) * TAU / teeth_b


def clockwork(cv):
    """Clockwork: golden wheels that really drive one another, a dial over them, a pendulum under them."""
    base = cv.new()
    n = cv.fbm(181, 1.4, octaves=5) - 0.5
    val, gaps, _ = plates(cv, 2.0, 3, 0.0, 0.2, gap=0.04, rise=0.05, bevel=0.12)
    dark_ = lut('#060a10', '#0e1c24', '#1a343c', '#2c545a', '#4c8080', '#98c4b8')
    base.mat(np.ones_like(cv.x), dark_, 0.34 + 0.6 * val + 0.36 * n)
    base.over(gaps, '#03060a')
    base.mat(cv.dots([(x, y, 0.11) for x in np.arange(0.25, 10, 2.0) for y in np.arange(0.45, 16, 2.0)] + [(x, y, 0.11) for x in np.arange(1.75, 10, 2.0) for y in np.arange(1.95, 16, 2.0)]), BRONZE, 0.6)
    base.glow(5, 6.0, 5.6, '#ffb040', 0.42, 1.6)
    base.glow(5, 12.5, 4.0, '#ff9a30', 0.26, 1.6)
    M = 0.30
    ring_ = np.arctan2(cv.y - 5.35, cv.x - 5.0)
    steps_ = 4                                         # teeth that go by in one loop: every wheel has a fourth as many arms as teeth

    def paint(t):
        q = cv.new()
        q.c = base.c.copy()
        go = TAU * steps_ * t
        # the row at the back
        b1 = (0.95, 3.2)
        gear(cv, q, *b1, 28, 7, 0.27, go / 28 + 0.1, BRONZE, 0.36, rim=0.16)
        b2 = (b1[0] + math.cos(0.86) * 6.48, b1[1] + math.sin(0.86) * 6.48)
        gear(cv, q, *b2, 20, 5, 0.27, -(go / 20) + mesh(b1, b2, 0.1, 28, 20), BRONZE, 0.40)
        b3 = (b2[0] + math.cos(-1.02) * 4.86, b2[1] + math.sin(-1.02) * 4.86)
        gear(cv, q, *b3, 16, 4, 0.27, go / 16 + mesh(b2, b3, mesh(b1, b2, 0.1, 28, 20), 20, 16), BRONZE, 0.38)
        # under the dial: the great wheel and what it drives
        c1, p1 = (2.0, 11.35), 0.0
        gear(cv, q, *c1, 24, 6, M * 0.98, go / 24 + p1, lut('#2a0c06', '#5a1e0c', '#9a441c', '#d8782e', '#f8b064', '#ffe4b8'), 0.50, gem=RUBY)
        r1, r2, r3 = 24 * M * 0.98 / 2, 12 * M * 0.98 / 2, 20 * M * 0.98 / 2
        al = 0.30
        c2 = (c1[0] + math.cos(al) * (r1 + r2), c1[1] + math.sin(al) * (r1 + r2))
        p2 = mesh(c1, c2, p1, 24, 12)
        al = -0.62
        c3 = (c2[0] + math.cos(al) * (r2 + r3), c2[1] + math.sin(al) * (r2 + r3))
        p3 = mesh(c2, c3, p2, 12, 20)
        gear(cv, q, *c3, 20, 5, M * 0.98, go / 20 + p3, GOLD, 0.46, gem=SAPPHIRE)
        gear(cv, q, *c2, 12, 3, M * 0.98, -go / 12 + p2, SILVER, 0.52, hub=0.42)
        # the pendulum
        sw = 0.33 * math.sin(TAU * t)
        px, py = 5.0, 7.6
        L = 6.2
        bx, by = px + math.sin(sw) * L, py + math.cos(sw) * L
        rod = cv.stroke([(px, py), (bx, by)], 0.20)
        q.dark(cv.blur(cv.shift(np.maximum(rod, cv.ell(bx, by, 1.15)), 0.18, 0.32), 0.16), 0.65)
        q.over(cv.stroke([(px, py), (bx, by)], 0.30), '#1a0a02')
        q.mat(rod, GOLD, 0.62 + 0.4 * cv.form(rod, 0.1, 0.02))
        bob = cv.ell(bx, by, 1.10)
        q.over(cv.ell(bx, by, 1.20), '#1a0a02')
        th = np.arctan2(cv.y - by, cv.x - bx)
        rb = np.hypot(cv.x - bx, cv.y - by) / 1.10
        q.mat(bob, GOLD, 0.60 + 0.22 * np.cos(2 * (th + 0.95)) + 0.26 * (-0.55 * np.cos(th) - 0.83 * np.sin(th)) * np.where(rb > 0.84, 1.0, np.where(rb > 0.72, -1.0, 0.15)))
        jewel(q, bx, by, 0.50, AMBER, 8, math.degrees(-sw), 0.62, glow=0.6)
        # the dial: a ring with stones for the hours, open in the middle, a wheel turning in it
        cx, cy = 5.0, 5.35
        rd = np.hypot(cv.x - cx, cv.y - cy)
        lit = -0.55 * np.cos(ring_) - 0.83 * np.sin(ring_)
        q.dark(np.clip(cv.blur(cv.shift(cv.ring(cx, cy, 3.15, 1.1), 0.1, 0.28), 0.2) * 1.2, 0, 1), 0.65)
        q.dark(cv.ell(cx, cy, 2.7), 0.35)
        gear(cv, q, cx, cy, 16, 4, 0.27, go / 16, GOLD, 0.50, hub=0.34)
        face = cv.ring(cx, cy, 3.15, 1.10)
        q.over(cv.ring(cx, cy, 3.15, 1.24), '#140a04')
        q.mat(face, lut('#1a2430', '#22384a', '#d8c8a0', '#f4e8c8', '#fffaf0'), 0.74 + 0.12 * lit + 0.10 * np.cos(2 * (ring_ + 0.95)))
        for rr_, w_ in ((3.66, 0.20), (2.62, 0.15)):
            q.over(cv.ring(cx, cy, rr_, w_ + 0.09), '#2a1204')
            q.mat(cv.ring(cx, cy, rr_, w_), GOLD, 0.58 + 0.32 * lit * np.where(rd > rr_, 1, -1) + 0.18 * np.cos(2 * (ring_ + 0.95)))
        for i in range(12):
            a = TAU * i / 12 - math.pi / 2
            x, y = cx + math.cos(a) * 3.14, cy + math.sin(a) * 3.14
            if i % 3 == 0:
                jewel(q, x, y, 0.29, RUBY if i else SAPPHIRE, 4, math.degrees(a) + 45, 0.6, glow=0.25)
            else:
                q.over(cv.stroke([(cx + math.cos(a) * 2.90, cy + math.sin(a) * 2.90), (cx + math.cos(a) * 3.38, cy + math.sin(a) * 3.38)], 0.17), '#2a1608')
        def hand(a, ln, w_, col, tail=0.5):
            c, s_ = math.cos(a), math.sin(a)
            pts = [(cx - c * tail, cy - s_ * tail), (cx + c * ln * 0.55 - s_ * w_, cy + s_ * ln * 0.55 + c * w_), (cx + c * ln, cy + s_ * ln), (cx + c * ln * 0.55 + s_ * w_, cy + s_ * ln * 0.55 - c * w_)]
            m = cv.poly(pts)
            q.dark(cv.blur(cv.shift(m, 0.08, 0.16), 0.08), 0.55)
            q.over(np.clip(cv.blur(m, 0.05) * 2.4, 0, 1), '#0a0604')
            q.mat(m, col, 0.60 + 0.6 * cv.form(m, w_ * 0.8, 0.02))
        tick = (math.floor(t * 12) + smooth(np.float32(min(1, (t * 12 % 1) * 2.2)))) / 12
        hand(-math.pi / 2 - 1.02, 2.25, 0.24, SAPPHIRE)
        hand(-math.pi / 2 + 1.02, 3.05, 0.20, SAPPHIRE)
        a = -math.pi / 2 + TAU * float(tick)
        q.over(cv.stroke([(cx - math.cos(a) * 0.8, cy - math.sin(a) * 0.8), (cx + math.cos(a) * 3.3, cy + math.sin(a) * 3.3)], 0.15, 0.06), '#e02a30')
        b = cv.ell(cx, cy, 0.34)
        q.over(cv.ell(cx, cy, 0.42), '#1a0a02')
        q.mat(b, GOLD, 0.66 + 0.5 * cv.form(b, 0.3, 0.03))
        # the glass before it: one long light
        q.add(cv.ell(cx, cy, 3.6) * np.clip(1 - np.abs((cv.x - cx) * 0.8 + (cv.y - cy) * 0.6 + 1.3) / 0.42, 0, 1), '#fff4d8', 0.14)
        for x, y, ph, s_ in ((3.0, 2.7, 0.0, 1.0), (7.6, 8.1, 0.4, 0.8), (1.0, 9.3, 0.7, 0.7), (bx - 0.45, by - 0.5, 0.2, 0.9)):
            q.spark(x, y, s_ * (0.55 + 0.45 * math.sin(TAU * (t + ph))), '#fff4cc', 0.9)
        return q
    return paint


def swim(cv, m, spine):
    """For the pixels of a mask: how far along a line (0 … 1) and how far beside it (0 and far away outside the mask)."""
    p = np.array(spine, F)
    pos = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p, axis=0).T))])
    t = np.gradient(p, axis=0)
    t /= np.maximum(np.hypot(t[:, 0], t[:, 1]), 1e-6)[:, None]
    ys, xs = np.nonzero(m)
    X, Y = cv.x[ys, xs], cv.y[ys, xs]
    i = ((X[:, None] - p[:, 0]) ** 2 + (Y[:, None] - p[:, 1]) ** 2).argmin(1)
    dx, dy = X - p[i, 0], Y - p[i, 1]
    s, d = np.full_like(cv.x, -1), np.full_like(cv.x, 9)
    s[ys, xs] = (pos[i] + dx * t[i, 0] + dy * t[i, 1]) / pos[-1]
    d[ys, xs] = t[i, 0] * dy - t[i, 1] * dx
    return s, d


def koi(cv, q, x, y, deg, ln, t, seed, skin, spots, beats=2, bend=0.0, phase=0.0, fins='#ffd8c8'):
    """A koi seen from above, its body going from side to side."""
    ca, sa = math.cos(math.radians(deg)), math.sin(math.radians(deg))
    n = 46
    loc = []
    for i in range(n):
        s_ = i / (n - 1)
        off = (0.02 + 0.115 * s_ ** 1.6) * ln * math.sin(TAU * (beats * t - s_ * 0.85 + phase)) + bend * ln * (s_ - 0.35) ** 2
        loc.append((off, (s_ - 0.42) * ln))
    line = [(x + a * ca - b * sa, y + a * sa + b * ca) for a, b in loc]
    p = np.array(line)
    tan = np.gradient(p, axis=0)
    tan /= np.hypot(tan[:, 0], tan[:, 1])[:, None]
    nor = np.stack([-tan[:, 1], tan[:, 0]], 1)
    wide = lambda s_: ln * np.interp(s_, (0, 0.03, 0.09, 0.18, 0.32, 0.5, 0.7, 0.86, 1.0), (0.0, 0.045, 0.080, 0.104, 0.112, 0.094, 0.058, 0.032, 0.030))  # noqa: E731

    def fin(i, side, pts):
        i = int(i * (n - 1))
        return [tuple(p[i] + nor[i] * side * (wide(i / (n - 1)) * 0.7 + a * ln) + tan[i] * b * ln) for a, b in pts]
    fl = math.sin(TAU * (beats * t + phase))
    end, tn, nn = p[-1], tan[-1], nor[-1]
    lag = 0.10 * math.cos(TAU * (beats * t - 0.85 + phase))
    tail = [tuple(end + nn * a * ln + tn * b * ln + nn * lag * ln * (b / 0.26)) for a, b in spline([(0.0, -0.04), (0.055, 0.05), (0.13, 0.20), (0.11, 0.30), (0.05, 0.24), (0.0, 0.17), (-0.05, 0.24), (-0.11, 0.30), (-0.13, 0.20), (-0.055, 0.05)], 5, True)]
    side_f = [spline(fin(0.24, sd, [(-0.02, 0.0), (0.07, 0.0 - 0.012 * fl * sd), (0.155, 0.055 - 0.03 * fl * sd), (0.15, 0.12), (0.08, 0.13), (0.01, 0.07)]), 5, True) for sd in (1, -1)]
    back_f = [spline(fin(0.55, sd, [(-0.02, 0.0), (0.05, 0.02), (0.085, 0.07), (0.05, 0.09), (0.0, 0.05)]), 4, True) for sd in (1, -1)]
    fm = cv.poly(tail, *side_f, *back_f)
    hwid = np.array([wide(i / (n - 1)) for i in range(n)])[:, None] + 0.12
    s_, d = swim(cv, np.maximum(cv.poly([*map(tuple, p + nor * hwid), *map(tuple, (p - nor * hwid)[::-1])]), cv.dots([(*p[0], 0.3)])) > 0, line)
    hw = wide(np.clip(s_, 0, 1)).astype(F)
    body = np.clip((hw - np.abs(d)) * cv.k + 0.5, 0, 1) * (s_ > -0.005) * (s_ < 1.0)
    all_ = np.maximum(fm, body)
    q.dark(cv.blur(cv.shift(all_, 0.42, 0.62), 0.22), 0.55, '#001418')
    # fins: thin, with rays
    ray = np.sin(np.arctan2(cv.y - end[1] + tn[1] * 0.4, cv.x - end[0] + tn[0] * 0.4) * 26)
    q.over(fm, hx(fins) * (0.74 + 0.20 * ray)[..., None], 0.80)
    q.over(np.clip(fm - ndi.minimum_filter(fm, 3), 0, 1), '#ffffff', 0.55)
    u = np.clip(d / np.maximum(hw, 0.02), -1, 1)
    nz = samp(tile(seed, 4, 3), s_ * 0.55 + 0.1, d / ln * 0.9 + 0.5)
    scale = np.sin(s_ * ln * 17 + u * 1.4) * np.cos(u * 9)
    round_ = 0.80 - 0.42 * np.abs(u) ** 2.4 - 0.10 * u * ca + 0.045 * scale * (s_ > 0.16)
    q.mat(body, skin, round_)
    for mat, blots in spots:       # (where along it, how far to the side, how long, how wide)…
        f = sum(np.exp(-((s_ - a) / b1) ** 2 - ((u - o) / b2) ** 2) for a, o, b1, b2 in blots) + (nz - 0.5) * 0.9
        q.mat(step(0.46, 0.54, f) * body, mat, round_ - 0.12)
    q.add(np.exp(-((u + 0.18) / 0.16) ** 2) * (s_ > 0.12) * (s_ < 0.85) * body, '#ffffff', 0.22)
    q.over((np.abs(u) < 0.07) * (s_ > 0.30) * (s_ < 0.72) * body, hx(fins) * 0.8, 0.7)
    for sd in (1, -1):
        i = 4
        ex = p[i] + nor[i] * sd * wide(i / (n - 1)) * 0.78
        q.over(cv.dots([(*ex, 0.020 * ln)]), '#1a0a10')
        b0 = p[1] + nor[1] * sd * 0.030 * ln
        q.over(cv.stroke([tuple(b0), tuple(b0 + nor[1] * sd * 0.03 * ln - tan[1] * 0.035 * ln)], 0.05), hx(fins))
    q.over(np.clip(body - ndi.minimum_filter(body, 3), 0, 1), '#3a1018', 0.35)


def pad(cv, q, x, y, r, deg, mat, v=0.55):
    """A water-lily leaf with its notch and its veins."""
    dx, dy = cv.x - x, cv.y - y
    d = np.hypot(dx, dy)
    a = (np.arctan2(dy, dx) - math.radians(deg)) % TAU
    edge = r * (1 + 0.025 * np.sin(a * 9))
    m = np.clip((edge - d) * cv.k + 0.5, 0, 1) * np.clip((np.minimum(a, TAU - a) - 0.16) * d * cv.k + 0.5, 0, 1)
    q.dark(cv.blur(cv.shift(m, 0.16, 0.24), 0.12), 0.5, '#001418')
    rib = np.abs(((a / TAU * 13) % 1) - 0.5) * 2
    q.mat(m, mat, v + 0.10 * (d / r) + 0.12 * (-dx * 0.5 - dy * 0.8) / r + 0.10 * np.cos(rib * math.pi) * -1 * (d / r))
    q.over(m * np.clip((rib - 0.86) * 9, 0, 1), pick(mat, 0.92), 0.55)
    q.over(m * np.clip(1 - (edge - d) / 0.07, 0, 1), pick(mat, 0.95), 0.65)
    return m


def lotus(cv, q, x, y, r, open_=1.0):
    pink = lut('#8a1a5a', '#d84a90', '#ff8abc', '#ffc4dc', '#fff0f6', '#ffffff')
    q.dark(cv.blur(cv.ell(x + 0.2, y + 0.3, r), 0.2), 0.5, '#001418')
    whole = np.zeros_like(cv.x)
    for n, ln, w_, v, o in ((8, 1.0, 0.40, 0.55, 0.0), (8, 0.76, 0.36, 0.68, 0.4), (6, 0.50, 0.30, 0.82, 0.1)):
        for i in range(n):
            a = 360 * i / n + o * 57
            pts = spline([(0, 0), (w_ * 0.5, 0.35 * ln), (w_ * 0.42, 0.72 * ln), (0, ln * open_), (-w_ * 0.42, 0.72 * ln), (-w_ * 0.5, 0.35 * ln)], 4, True)
            m = cv.poly(at(pts, x, y, r, 1, a))
            whole = np.maximum(whole, m)
            q.over(np.clip(cv.blur(m, 0.04) * 1.6, 0, 1), '#8a1a5a', 0.45)
            dd = np.hypot(cv.x - x, cv.y - y) / r
            q.mat(m, pink, v + 0.30 - 0.42 * dd / ln + 0.10 * math.sin(math.radians(a) * 1.0 + 2.4))
    q.mat(cv.ell(x, y, r * 0.24), AMBER, 0.75)
    return whole


def koipond(cv):
    """Koi pond: two koi seen from above between lily leaves, light playing over the bottom, petals drifting."""
    base = cv.new()
    base.sky((0, '#0c6a72'), (0.5, '#0a4e5e'), (1, '#062e42'))
    r = np.random.RandomState(91)
    stones = lut('#04242c', '#0c4048', '#1c6464', '#3c8a80', '#7ab8a0')
    for _ in range(90):
        x, y, s_ = r.uniform(-0.3, 10.3), r.uniform(-0.3, 16.3), r.uniform(0.25, 0.75)
        m = cv.ell(x, y, s_, s_ * r.uniform(0.65, 0.95), r.uniform(0, 180))
        base.dark(cv.blur(cv.shift(m, 0.06, 0.12), 0.1), 0.5)
        base.mat(m, stones, r.uniform(0.30, 0.62) + 0.22 * ((x - cv.x) * 0.5 + (y - cv.y) * 0.8) / s_)
    base.c = cv.blur(base.c, 0.05)
    base.over(np.ones_like(cv.x), '#0a5a68', 0.45)
    base.dark(np.clip(np.hypot((cv.x - 5) / 6.5, (cv.y - 7.5) / 10) - 0.45, 0, 1), 0.8, '#00161e')
    ca, web_ = tile(191, 4, 3), tile(192, 8, 2, ridged=True)
    leaf = lut('#04281c', '#0c5030', '#1e7e40', '#4cae52', '#98dc78', '#e4ffc0')
    drops = [(2.2, 4.2, 0.0), (7.9, 8.9, 0.5)]

    def plants(q, cover):
        for x, y, rr, dg, v in ((8.55, 2.7, 1.75, 150, 0.52), (6.2, 1.6, 1.10, 60, 0.60), (1.2, 13.6, 1.65, -40, 0.54), (3.3, 14.8, 1.15, 200, 0.46), (9.3, 14.4, 1.05, 100, 0.58)):
            cover(pad(cv, q, x, y, rr, dg, leaf, v))
        q.over(cv.dots([(8.0, 3.4, 0.12), (9.1, 2.2, 0.09), (1.7, 13.1, 0.11)]), '#dcfff0', 0.75)
        cover(lotus(cv, q, 7.75, 2.35, 1.10))
        cover(lotus(cv, q, 1.75, 14.25, 0.78, 0.95))
    green = layer(cv, plants)
    under = cv.blur(cv.shift(green[1], 0.24, 0.36), 0.16)
    petals = [(r.uniform(0.5, 9.5), r.uniform(), r.uniform(0.17, 0.26), r.uniform(0, 360), r.uniform(0.1, 0.4)) for _ in range(12)]
    red = lut('#5a0a06', '#a81c0c', '#e83c18', '#ff6a34', '#ffa878', '#ffe0cc')
    white = lut('#6a7890', '#b0bccc', '#e4e8f0', '#fffaf4', '#ffffff')
    gold_ = lut('#6a2c02', '#b86208', '#f09a18', '#ffc84a', '#ffec9c', '#fffbe0')
    ink = lut('#04060c', '#0c1220', '#1c263c', '#34466a', '#7088b0')

    def paint(t):
        q = cv.new()
        q.c = base.c.copy()
        # light on the bottom
        a = samp(web_, cv.x / 7.5 + 0.030 * math.sin(TAU * t) + 0.02 * np.sin(cv.y + TAU * t), cv.y / 7.5 + 0.02 * math.cos(TAU * t))
        b = samp(web_, cv.x / 6.1 + 0.3 - 0.030 * math.sin(TAU * t + 1), cv.y / 6.1 + 0.035 * math.cos(TAU * t) + 0.02 * np.sin(cv.x * 1.3 - TAU * t))
        q.add(np.clip((a * b - 0.30) * 6, 0, 1) ** 1.5, '#7af0dc', 0.36)
        koi(cv, q, 3.75 + 0.12 * math.sin(TAU * t), 6.15 + 0.22 * math.cos(TAU * t), 160, 7.9, t, 201, white, [(red, [(0.07, 0.0, 0.055, 0.9), (0.27, -0.35, 0.085, 1.0), (0.47, 0.35, 0.07, 1.0), (0.66, -0.1, 0.055, 1.6), (0.88, 0, 0.05, 2)])], 1, 0.16, 0.0, '#ffe6da')
        koi(cv, q, 6.75 - 0.10 * math.sin(TAU * t), 10.0 + 0.20 * math.cos(TAU * t + 2), -20, 7.6, t, 207, gold_, [(ink, [(0.17, 0.5, 0.05, 0.6), (0.36, -0.5, 0.06, 0.7), (0.55, 0.4, 0.05, 0.8), (0.74, -0.2, 0.05, 1.2)])], 1, 0.16, 0.45, '#ffdf9a')
        # what moves on the water: rings from drops, a sheen
        for x, y, ph in drops:
            for i in range(2):
                k = (t + ph + i * 0.22) % 1
                rr = 0.15 + 2.5 * k
                d = np.hypot(cv.x - x, cv.y - y)
                w_ = np.exp(-((d - rr) / 0.075) ** 2) - 0.8 * np.exp(-((d - rr - 0.16) / 0.08) ** 2)
                f = (1 - k) ** 1.3
                q.add(np.clip(w_, 0, 1) * f, '#e0fffa', 0.75)
                q.dark(np.clip(-w_, 0, 1) * f, 0.4)
        sh = flow(ca, cv.x / 6 + cv.y / 14, cv.y / 12, 0.0, 0.22, t)
        q.add(np.clip(sh - 0.66, 0, 1), '#dafff6', 0.8)
        bob = 0.09 * math.sin(TAU * t)
        q.dark(cv.shift(under, bob * 0.5, -bob), 0.5, '#001418')
        q.lay((cv.shift(green[0], bob, -bob * 0.6), cv.shift(green[1], bob, -bob * 0.6)))
        ps = []
        for x, ph, s_, a0, sw in petals:
            k = (ph + t) % 1
            ps.append(at([(-1, 0), (-0.3, -0.55), (0.75, -0.42), (1, 0), (0.75, 0.42), (-0.3, 0.55)], x + sw * math.sin(TAU * (k + ph)), -0.6 + 17.2 * k, s_, 1, a0 + 70 * math.sin(TAU * k)))
        m = cv.poly(*ps)
        q.dark(cv.blur(cv.shift(m, 0.12, 0.18), 0.08), 0.4)
        q.over(m, '#ffcfe0')
        return q
    return paint


def skyisland(cv):
    """Sky island: a castle on a rock that floats over the clouds, its river falling out of the sky."""
    base = cv.new()
    base.sky((0, '#1248b4'), (0.28, '#2a7ee0'), (0.55, '#5cb4f4'), (0.80, '#a4dcfb'), (1, '#d0eeff'))
    base.glow(1.6, 1.8, 6.0, '#ffe8a0', 0.45, 2.2)
    base.add(rays(cv, 1.6, 1.8, 9, 4, 11), '#fff0b8', 0.13)
    base.over(cv.ell(1.75, 1.95, 0.95), '#fff8d0')
    cl = tile(211, 4, 5)
    stone = lut('#2a2440', '#4c4466', '#7a6c88', '#a898a8', '#d4c8cc', '#fff8f0')
    grass = lut('#0c4a28', '#1c7a34', '#46ae3c', '#8cdc4c', '#d0fa7a', '#f8ffc8')
    wall = lut('#4a5890', '#8494c4', '#bccaea', '#eef2fc', '#ffffff')
    roof = lut('#12205e', '#1e3c9c', '#2e66dc', '#5a9cff', '#b0d8ff')
    tree = lut('#0c4030', '#14703c', '#34a444', '#7cd450', '#ccf680')

    def island(q, cx, cy, s_, seed, haze=0.0):
        """The rock and its meadow; → its mask."""
        rr = np.random.RandomState(seed)
        P = lambda pts: at(pts, cx, cy, s_)  # noqa: E731
        low = [(-3.95, 0.15), (-3.3, 1.0), (-2.75, 1.7), (-2.5, 2.7), (-1.75, 3.0), (-1.45, 4.1), (-0.75, 4.7), (-0.35, 6.0), (0.05, 6.5), (0.35, 5.3), (0.95, 4.4), (1.25, 3.3), (2.05, 2.8), (2.45, 1.8), (3.25, 1.2), (3.95, 0.1)]
        m = cv.poly(P([*low, (3.6, -0.3), (-3.6, -0.3)]))
        n = cv.fbm(seed, 0.9 * s_ + 0.2, octaves=5, ridged=True)
        q.over(np.clip(cv.blur(m, 0.05) * 1.8, 0, 1), '#2a2440', 0.7)
        q.mat(m, stone, 0.52 + 0.55 * cv.form(m, 0.8 * s_, 0.06) + 0.75 * (n - 0.42) - 0.05 * (cv.y - cy) / s_)
        crack = [(P(spline([(x, 0.3), (x * 0.8 + rr.uniform(-0.2, 0.2), 1.5), (x * 0.55, 2.4 + rr.uniform(0, 1.2))], 4)), 0.10 * s_, 0.03) for x in (-2.6, -1.3, -0.2, 0.9, 2.2)]
        q.dark(cv.stroke(*crack[0], *crack[1:]) * m, 0.45, '#2a2440')
        top = spline([(-4.1, 0.10), (-3.3, -0.32), (-1.8, -0.50), (0, -0.55), (1.9, -0.48), (3.4, -0.30), (4.1, 0.08)], 6)
        fringe = [(4.1 - 8.2 * i / 30, 0.18 + (0.36 if i % 2 else 0.06) * (1 + 0.6 * math.sin(i * 1.7)) + 0.26 * math.sin(math.pi * i / 30)) for i in range(31)]
        g = cv.poly(P(top + fringe))
        q.dark(np.clip(cv.blur(cv.shift(g, 0, 0.16 * s_), 0.08), 0, 1) * m, 0.45, '#2a2440')
        q.mat(g, grass, 0.62 + 0.50 * cv.form(g, 0.3 * s_, 0.04) + 0.3 * (cv.fbm(seed + 1, 0.4, octaves=3) - 0.5) - 0.25 * (cv.y - cy) / s_)
        both = np.clip(m + g, 0, 1)
        if haze:
            q.over(both, '#9ad0f4', haze)
        return both
    far = cv.new()
    fa = np.maximum(island(far, 8.35, 5.25, 0.30, 5, 0.45), island(far, 1.35, 6.4, 0.24, 6, 0.52))
    tw = cv.poly(*towers(8.35, 5.2, 0.42, [(-0.5, 0.34, 1.1, 0.9), (0.35, 0.40, 1.8, 1.0)]))
    far.over(tw, '#b4d0f0')
    fa = np.maximum(fa, tw)

    def make(q, cover):
        cx, cy = 5.05, 8.2
        # the castle: towers behind, the keep, towers in front
        def tower(x, w, h_, rh, v=0.70, y=-0.35, flat=False):
            X0, X1, Y0, Y1 = cx + x - w, cx + x + w, cy + y - h_, cy + y + 0.2
            b = cv.rect(X0, Y0, X1, Y1)
            q.over(cover(cv.rect(X0 - 0.06, Y0 - 0.02, X1 + 0.06, Y1)), '#3a4a82')
            u = (cv.x - (X0 + X1) / 2) / w
            q.mat(b, wall, v - 0.06 - 0.30 * u - 0.10 * u * u + 0.03 * np.sign(np.sin(cv.y * 12)) * (np.abs(np.sin(cv.x * 9 + np.floor(cv.y * 12 / math.pi) * 1.5)) > 0.3))
            if flat:
                teeth_ = [[(X0 - 0.10 + (2 * w + 0.2) * i / 4.6, Y0 + 0.05), (X0 - 0.10 + (2 * w + 0.2) * i / 4.6, Y0 - 0.32), (X0 - 0.10 + (2 * w + 0.2) * (i + 0.6) / 4.6, Y0 - 0.32), (X0 - 0.10 + (2 * w + 0.2) * (i + 0.6) / 4.6, Y0 + 0.05)] for i in range(5)] + [[(X0 - 0.12, Y0 + 0.16), (X0 - 0.12, Y0 - 0.06), (X1 + 0.12, Y0 - 0.06), (X1 + 0.12, Y0 + 0.16)]]
                m = cv.poly(*teeth_)
                q.over(cover(np.clip(cv.blur(m, 0.04) * 2, 0, 1)), '#3a4a82')
                q.mat(m, wall, v + 0.12 - 0.2 * u)
            else:
                pts = [(X0 - 0.20, Y0 + 0.08), *spline([(X0 - 0.20, Y0 + 0.08), (X0 + w * 0.45, Y0 - rh * 0.45), (cx + x, Y0 - rh)], 5), *spline([(cx + x, Y0 - rh), (X1 - w * 0.45, Y0 - rh * 0.45), (X1 + 0.20, Y0 + 0.08)], 5)]
                m = cv.poly(pts)
                q.over(cover(np.clip(cv.blur(m, 0.05) * 2, 0, 1)), '#101a4a')
                q.mat(m, roof, 0.58 - 0.36 * u + 0.06 * np.sign(np.sin((cv.y - Y0) * 16)))
                k = cv.dots([(cx + x, Y0 - rh - 0.04, 0.11)])
                q.mat(cover(k), GOLD, 0.85)
        tower(-0.95, 0.36, 3.5, 1.35, 0.62)
        tower(2.45, 0.34, 2.8, 1.25, 0.62)
        tower(0.85, 0.52, 4.5, 1.75, 0.68)
        tower(0.75, 1.55, 2.0, 0, 0.72, flat=True)
        tower(-0.65, 0.42, 2.5, 1.25, 0.76)
        tower(2.15, 0.44, 2.2, 1.20, 0.76)
        gate = cv.poly(at(spline([(-0.40, 0.4), (-0.40, -0.55), (0, -0.98), (0.40, -0.55), (0.40, 0.4)], 4), cx + 0.75, cy - 0.4))
        q.over(np.clip(cv.blur(gate, 0.05) * 1.8, 0, 1), '#6a7ab0')
        q.over(gate, '#4a2414')
        win = [(0.85, -4.0), (0.85, -3.2), (-0.65, -2.1), (2.15, -1.9), (-0.95, -3.2), (2.45, -2.6), (0.15, -1.55), (1.35, -1.55)]
        q.over(cv.poly(*[at([(-0.09, 0.2), (-0.09, -0.1), (0, -0.24), (0.09, -0.1), (0.09, 0.2)], cx + x, cy - 0.4 + y) for x, y in win]), '#ffb83a')
        cover(island(q, cx, cy, 1.0, 3))
        # the great tree
        tx, ty = 2.55, 7.85
        trunk = cv.stroke(spline([(tx, ty + 0.15), (tx + 0.10, ty - 0.8), (tx - 0.05, ty - 1.5)], 5), 0.48, 0.30, ([(tx + 0.05, ty - 0.9), (tx + 0.7, ty - 1.7)], 0.2, 0.12), ([(tx, ty - 0.9), (tx - 0.7, ty - 1.6)], 0.2, 0.12))
        q.over(cover(np.clip(cv.blur(trunk, 0.04) * 2, 0, 1)), '#2a1410')
        q.mat(trunk, WOOD, 0.52 + 0.5 * cv.form(trunk, 0.2, 0.03))
        for x, y, s_ in ((-0.95, -1.75, 0.72), (0.95, -1.80, 0.70), (0.0, -1.70, 0.80), (-0.55, -2.45, 0.76), (0.60, -2.50, 0.74), (0.05, -3.05, 0.74)):
            m = cv.poly([(tx + x + math.cos(a) * s_ * (1 + 0.08 * math.sin(a * 7)), ty + y + math.sin(a) * s_ * 0.92 * (1 + 0.08 * math.sin(a * 7))) for a in np.linspace(0, TAU, 50)])
            q.over(cover(np.clip(cv.blur(m, 0.04) * 1.7, 0, 1)), '#0a3828')
            q.mat(m, tree, 0.56 + 0.40 * ((tx + x - cv.x) * 0.5 + (ty + y - cv.y) * 0.8) / s_ + 0.5 * (cv.fbm(212, 0.35, octaves=3) - 0.5))
        for x, y, s_ in ((7.95, 7.95, 0.34), (8.45, 8.05, 0.24), (1.45, 8.05, 0.22), (7.4, 8.05, 0.2)):
            m = cv.ell(x, y, s_, s_ * 0.85)
            q.over(cover(np.clip(cv.blur(m, 0.04) * 1.7, 0, 1)), '#0a3828')
            q.mat(m, tree, 0.60 + 0.4 * ((x - cv.x) * 0.5 + (y - cv.y) * 0.8) / s_)
        # crystals in the rock
        for x, y, ln, w, dg in ((3.0, 10.4, 1.15, 0.40, 215), (6.75, 10.9, 1.25, 0.42, 150), (5.25, 13.4, 1.25, 0.40, 178), (4.35, 12.0, 0.8, 0.3, 200), (6.05, 12.3, 0.9, 0.3, 160)):
            cover(spire(q, x, y, ln, w, dg, lut('#0a3a8a', '#1a7ad8', '#3ac8ff', '#a0f4ff', '#ffffff'), 0.58, 0.24))
        # the river to the edge
        q.over(cv.poly(spline([(3.95, 7.75), (3.75, 8.0), (3.65, 8.45), (3.60, 8.75)], 5) + spline([(4.55, 8.75), (4.45, 8.45), (4.35, 8.0), (4.25, 7.75)], 5)), '#8ae4ff')
    isle = layer(cv, make)
    fall_t = tile(213, 16, 3)
    birds = [(6.6, 2.4, 0.34, 0.0), (7.5, 2.9, 0.26, 0.3), (5.9, 3.1, 0.22, 0.6), (8.4, 2.2, 0.20, 0.8)]
    flags = [(5.05 - 0.95, 8.2 - 0.35 - 3.5 - 1.35), (5.05 + 0.85, 8.2 - 0.35 - 4.5 - 1.75), (5.05 + 2.45, 8.2 - 0.35 - 2.8 - 1.25)]

    def paint(t):
        q = cv.new()
        q.c = base.c.copy()
        a = flow(cl, cv.x / 15, cv.y / 7, -0.16, 0.0, t)
        q.over(np.clip((a - 0.54) * 5, 0, 1) * np.clip(1.1 - np.abs(cv.y - 4.4) / 4.2, 0, 1), '#e4f2ff', 0.80)
        fb = 0.07 * math.sin(TAU * t + 1.5)
        q.c = q.c * (1 - cv.shift(fa, 0, fb)[..., None]) + cv.shift(far.c * fa[..., None], 0, fb)
        # clouds behind the rock
        b = flow(cl, cv.x / 11 + 0.3, cv.y / 5.6 + 0.2, 0.22, 0.0, t)
        deep = np.clip((cv.y - 11.0) / 3.4, 0, 1)
        q.over(np.clip((b - 0.62 + 0.34 * deep) * 5, 0, 1) * np.clip((cv.y - 8.6) / 1.2, 0, 1), pick(lut('#5c9ce0', '#9ccaf4', '#dceefc', '#ffffff'), 0.10 + 1.3 * (b - 0.40)), 0.95)
        bob = round(0.17 * math.sin(TAU * t) * cv.k) / cv.k
        rgb, al = isle
        q.lay((cv.shift(rgb, 0, bob), cv.shift(al, 0, bob)))
        for i, (x, y) in enumerate(flags):
            y += bob
            wv = [(x + 0.16 * j, y - 0.62 + 0.05 * math.sin(j * 1.4 - TAU * 2 * t + i)) for j in range(6)]
            q.over(cv.stroke([(x, y), (x, y - 0.68)], 0.07), '#4a3a2a')
            q.over(cv.poly([*wv, *[(xx, yy + 0.34 * (1 - j / 6)) for j, (xx, yy) in reversed(list(enumerate(wv)))]]), '#ff3a3a')
        # the fall
        y0 = 8.55 + bob
        dy = cv.y - y0
        half = 0.42 + 0.055 * np.clip(dy, 0, 9)
        x0 = 4.08
        s1 = samp(fall_t, (cv.x - x0) / half * 0.14 + 0.2, cv.y / 13 - t)
        s2 = samp(fall_t, (cv.x - x0) / half * 0.30 + 0.6, cv.y / 8 - 2 * t)
        m = np.clip((half - np.abs(cv.x - x0) + 0.35 * (s1 - 0.5)) * cv.k * 0.5, 0, 1) * (dy > 0) * np.clip(1.35 - dy / 5.6 + 0.8 * (s1 - 0.5), 0, 1)
        q.over(m, pick(lut('#2a86e0', '#5ab8f8', '#a8e6ff', '#f0fdff', '#ffffff'), 0.52 + 1.5 * (0.5 * s1 + 0.5 * s2 - 0.5) + 0.05 * dy), 0.96)
        q.over(np.clip(1 - np.abs(cv.y - y0) / 0.12, 0, 1) * (np.abs(cv.x - x0) < 0.46), '#ffffff', 0.9)
        rr = np.hypot(cv.x - 5.9, cv.y - 15.2)
        for i, c in enumerate(('#ff5a5a', '#ffb040', '#fff060', '#60e070', '#50b0ff', '#a070ff')):
            q.over(np.exp(-((rr - 3.6 + i * 0.17) / 0.10) ** 2) * np.clip((14.6 - cv.y) / 2.0, 0, 1), c, 0.55)
        # the sea of clouds in front
        c = flow(cl, cv.x / 12 + 0.7, cv.y / 5.2 + 0.5, -0.28, 0.0, t)
        deep = np.clip((cv.y - 12.7) / 2.3, 0, 1)
        m = np.clip((c - 0.76 + 0.60 * deep) * 6, 0, 1) * np.clip((cv.y - 11.6) / 1.2, 0, 1)
        q.over(m, pick(lut('#4a86d4', '#86b8ee', '#c8e2fa', '#ffffff'), 0.30 + 1.9 * (c - 0.42) - 0.04 * (cv.y - 14)))
        for x, y, s_, ph in birds:
            x = x - 0.5 * math.sin(TAU * t + ph * 6) * 0.4
            f = math.sin(TAU * (2 * t + ph))
            q.over(cv.stroke(spline([(x - s_, y - s_ * 0.55 * f), (x - s_ * 0.45, y - s_ * 0.35 - s_ * 0.12 * f), (x, y), (x + s_ * 0.45, y - s_ * 0.35 - s_ * 0.12 * f), (x + s_, y - s_ * 0.55 * f)], 4), 0.09), '#20407a')
        return q
    return paint


def stainedglass(cv):
    """Stained glass: the sun and the moon in one circle, day on one side and night on the other, a light walking behind them."""
    cx, cy = 5.0, 6.75
    dx, dy = cv.x - cx, cv.y - cy
    r, a = np.hypot(dx, dy), np.arctan2(dy, dx)
    night = dx > 0.12 * np.sin(dy * 1.4)
    rs = np.random.RandomState(121)
    ids = np.zeros_like(cv.x, int)
    col = np.zeros_like(cv.c)

    def put(m, key, c):
        """Panes: where, which one (a number or a field), their colour (one or a field of them)."""
        nonlocal ids, col
        ids = np.where(m, key, ids)
        col = np.where(m[..., None], c, col)
    # the ground: broken panes, blue day on the left, violet night on the right
    pts = np.stack([rs.uniform(0, 10, 52), rs.uniform(0, 16, 52)], 1).astype(F)
    for _ in range(3):             # spread evenly
        g = np.stack(np.meshgrid(np.linspace(0, 10, 50), np.linspace(0, 16, 80)), -1).reshape(-1, 2)
        near = ((g[:, None] - pts[None]) ** 2).sum(-1).argmin(1)
        pts = np.array([g[near == i].mean(0) if (near == i).any() else pts[i] for i in range(len(pts))], F)
    dd = (cv.x[..., None] - pts[:, 0]) ** 2 + (cv.y[..., None] - pts[:, 1]) ** 2
    cell = dd.argmin(-1)
    own = rs.uniform(0, 1, 52).astype(F)[cell]
    py = pts[cell, 1]
    day = pick(lut('#1a7ae0', '#3ab0f8', '#8ae0ff', '#e0fbff'), 0.15 + 0.55 * own + 0.02 * py)
    dusk = pick(lut('#1a0a5a', '#3a1c9c', '#6a34d0', '#3a50e0'), own)
    earth_d = pick(lut('#0c7a3a', '#3ab04a', '#a0dc4a'), own)
    earth_n = pick(lut('#0a4a5a', '#0c7a80', '#1a5a90'), own)
    hill = py > 12.0
    put(np.ones_like(night), 1000 + cell + 200 * night, np.where((hill & ~night)[..., None], earth_d, np.where((hill & night)[..., None], earth_n, np.where(night[..., None], dusk, day))))
    # a ring of small panes
    k = np.floor(a / TAU * 28).astype(int)
    band = (r > 3.42) & (r < 4.02)
    gems = np.array([hx('#e8203a'), hx('#ffb820'), hx('#1a5ae8'), hx('#ffb820')])[k % 4]
    put(band, 2000 + k, gems)
    # rays: long and short ones, the day's of fire, the night's of silver
    fi = np.floor(a / TAU * 16)
    f2 = (a / TAU * 16 + 0.5)
    f2i = np.floor(f2)
    ff2 = np.abs(f2 - f2i - 0.5) * 2
    inner = (r > 1.72) & (r <= 3.42)
    put(inner, 3000 + fi.astype(int), np.where(night[..., None], np.array([hx('#2a2aa0'), hx('#4a22a8')])[fi.astype(int) % 2], np.array([hx('#d8301a'), hx('#b81a30')])[fi.astype(int) % 2]))
    longr = inner & (ff2 < 0.92 * (1 - (r - 1.72) / 1.72))
    put(longr, 4000 + f2i.astype(int) * 2 + ((f2 - f2i) > 0.5), np.where(night[..., None], np.where(((f2 - f2i) > 0.5)[..., None], hx('#a8d0ff'), hx('#e4f2ff')), np.where(((f2 - f2i) > 0.5)[..., None], hx('#ff9a14'), hx('#ffd840'))))
    # the sun and the moon
    disc = r <= 1.72
    moon = disc & (np.hypot(dx + 0.62, dy) > 1.40)
    put(disc & ~moon, 5000 + (np.floor(a / TAU * 8)).astype(int) * (r > 0.72), np.where((r > 0.72)[..., None], np.array([hx('#ffb414'), hx('#ffcc30')])[np.floor(a / TAU * 8).astype(int) % 2], hx('#ffe878')))
    put(moon, 5100 + (dy > 0.55) * 1 + (dy < -0.55) * 2, np.where((np.abs(dy) < 0.55)[..., None], hx('#f4faff'), hx('#c4dcff')))
    # stars in the night, two birds in the day
    for i, (x, y, s_) in enumerate(((7.9, 2.35, 0.62), (6.7, 1.9, 0.38), (8.75, 11.0, 0.46), (7.0, 11.55, 0.34), (8.95, 3.9, 0.34))):
        m = cv.poly([(x + math.cos(-math.pi / 2 + j * math.pi / 4) * (s_ if j % 2 == 0 else s_ * 0.40), y + math.sin(-math.pi / 2 + j * math.pi / 4) * (s_ if j % 2 == 0 else s_ * 0.40)) for j in range(8)]) > 0.5
        put(m, 6000 + i, hx('#fff4b0'))
    for i, (x, y, s_) in enumerate(((2.1, 2.6, 1.05), (1.75, 11.35, 0.80))):
        for j, q_ in enumerate(([(-1, -0.25), (-0.3, -0.42), (0.05, 0.0), (-0.35, 0.05)], [(0.05, 0.0), (0.35, -0.55), (1.0, -0.62), (0.45, 0.06)], [(-0.35, 0.05), (0.45, 0.06), (0.05, 0.40), (-0.2, 0.30)])):
            put(cv.poly(at(q_, x, y, s_)) > 0.5, 6100 + i * 4 + j, hx(('#ffffff', '#eef6ff', '#dce8ff')[j]))
    # the lowest row: three roses
    for i, (x, c1, c2) in enumerate(((2.35, '#ff5a7a', '#c81a40'), (5.0, '#ffd040', '#e8801a'), (7.65, '#b088ff', '#5a30c8'))):
        rr, aa = np.hypot(cv.x - x, cv.y - 13.65), np.arctan2(cv.y - 13.65, cv.x - x)
        n_ = np.floor(aa / TAU * 6 + 0.25).astype(int)
        put(rr < 1.12, 7000 + 10 * i + n_, np.where((n_ % 2 == 0)[..., None], hx(c1), hx(c2)))
        put(rr < 0.42, 7100 + i, hx('#fff0a0'))
    # lead between the panes
    e = (ids != np.roll(ids, 1, 0)) | (ids != np.roll(ids, 1, 1))
    lead = np.clip(1.40 - ndi.distance_transform_edt(~e) / cv.k / 0.055, 0, 1).astype(F)
    thick = np.clip(cv.blur(lead, 0.03) * 1.3, 0, 1)
    # the window: a pointed arch cut in stone
    def arch(g):
        rr = 7.3 - g
        return np.where(cv.y > 6.4, (np.abs(cv.x - 5) < 4.15 - g), (np.hypot(cv.x - (5 + 3.15), (cv.y - 6.4) * 1.0) < rr) & (np.hypot(cv.x - (5 - 3.15), (cv.y - 6.4) * 1.0) < rr)) & (cv.y < 15.15 - g)
    open_ = arch(0.0).astype(F)
    stone = lut('#0c0a14', '#221e30', '#443c54', '#74687e', '#aca0a8', '#e4dcd8')
    sn = cv.fbm(221, 0.8, octaves=5) - 0.5
    wall = cv.new()
    val, gaps, _ = plates(cv, 1.6, 8, 0.3, 0.1, gap=0.045, rise=0.06, bevel=0.10)
    wall.mat(np.ones_like(cv.x), stone, 0.34 + 0.5 * val + 0.4 * sn)
    wall.over(gaps, '#0a0810')
    big = arch(-0.55).astype(F)
    mould = big * (1 - open_)
    wall.over(np.clip(cv.blur(big, 0.10) * 1.8, 0, 1), '#0a0810', 0.8)
    wall.mat(mould, stone, 0.58 + 0.75 * cv.form(np.clip(big - cv.blur(open_, 0.03), 0, 1), 0.24, 0.04) + 0.3 * sn)
    lit_edge = mould * np.clip(1 - cv.deep(1 - open_) / 0.35, 0, 1)
    grain, ripples = cv.fbm(222, 0.6, octaves=3, sx=0.5), cv.fbm(223, 1.6, octaves=3)
    ownid = ((ids * 7919) % 97) / 97.0
    tones = 0.80 + 0.34 * (grain - 0.5) * 2 + 0.22 * (ripples - 0.5) * 2 + 0.22 * (ownid - 0.5)
    r2 = np.random.RandomState(5)
    dust = [(r2.uniform(1, 9), r2.uniform(), r2.uniform(0.03, 0.07), r2.uniform()) for _ in range(40)]

    def paint(t):
        q = cv.new()
        # the light behind the glass goes round once, a second one the other way
        lx, ly = 5 + 2.7 * math.cos(TAU * t), 6.75 + 4.2 * math.sin(TAU * t)
        l1 = np.exp(-(((cv.x - lx) / 2.5) ** 2 + ((cv.y - ly) / 2.8) ** 2))
        l2 = np.exp(-(((cv.x - 5 + 2.4 * math.cos(TAU * t + 0.8)) / 2.2) ** 2 + ((cv.y - 7.4 + 4.6 * math.sin(TAU * t + 0.8)) / 2.6) ** 2))
        g = 0.88 + 0.80 * l1 + 0.42 * l2 + 0.13 * np.sin(TAU * (t + ownid))
        g = g + 0.10 * np.exp(-(r / 1.7) ** 2)
        c = col ** (1.25 - 0.35 * np.clip(g - 0.5, 0, 1))[..., None] * (g * tones)[..., None]
        q.c = c * open_[..., None]
        q.add(l1 * open_ * np.clip(tones - 0.80, 0, 1), '#fff4d0', 0.8)
        shine = cv.blur(q.c, 0.9)
        # lead: dark, with a thin light on its edge
        q.over(thick * open_, '#0a0810', 0.96)
        q.add(np.clip(thick - cv.shift(thick, 0.03, 0.05), 0, 1) * open_ * 0.35, '#8a90b0', 0.7)
        q.dark(open_ * np.clip(1 - cv.deep(open_) / 0.35, 0, 1), 0.6)
        q.c = q.c * open_[..., None] + wall.c * (1 - open_)[..., None]
        q.c += shine * (lit_edge * 0.95 + (1 - open_) * 0.22)[..., None]
        q.c += shine * 0.16
        ds = [(x + 0.4 * math.sin(TAU * (t + o)), 15.0 - 14 * ((ph + t) % 1), s_, math.sin(math.pi * ((ph + t) % 1))) for x, ph, s_, o in dust]
        q.add(cv.dots(ds), '#fff0c8', 0.55)
        for i, (x, y) in enumerate(((7.9, 2.35), (5.0, 6.75), (8.75, 11.0))):
            q.spark(x, y, (1.1 if i != 1 else 1.9) * (0.55 + 0.45 * math.sin(TAU * (t + i * 0.37))), '#fff8d8', 0.75, 0.05)
        return q
    return paint


def mirrored_water(q, cv, line, tone, add_, t, stretch=1.6, wave=0.07):
    """Everything under `line` becomes water that shows what is over it, broken by small waves."""
    h = int(line * cv.k)
    dyy = (np.arange(cv.H - h) + 0.5).astype(F) / cv.k
    src = np.clip(h - 1 - (dyy * stretch * cv.k).astype(int), 0, h - 1)
    wob = (wave * (0.4 + dyy))[:, None] * np.sin(cv.x[h:] * 1.8 + 24 * np.sqrt(dyy + 0.15)[:, None] - TAU * 2 * t) + 0.02 * np.sin(55 * np.sqrt(dyy + 0.1)[:, None] + TAU * t)
    xi = np.clip(np.arange(cv.W)[None] + (wob * cv.k).astype(int), 0, cv.W - 1)
    q.c[h:] = q.c[src[:, None], xi] * np.array(tone, F) + np.array(add_, F)
    gl = np.clip(np.sin(28 * np.sqrt(dyy + 0.12)[:, None] - TAU * 2 * t + 1.6 * np.sin(cv.x[h:] * 1.9)) - 0.80, 0, 1) * 5
    return h, gl


def crystalcave(cv):
    """Crystal cave: a crown of crystals over black water, light climbing in them, drops falling from the roof."""
    r = np.random.RandomState(131)
    base = cv.new()
    base.sky((0, '#0a0420'), (0.4, '#1c0c48'), (0.75, '#2a1a6a'), (1, '#0a0828'))
    base.glow(5, 7.0, 6.2, '#b03aff', 0.62, 1.5)
    base.glow(5, 9.0, 4.5, '#3ad8ff', 0.42, 1.6)
    base.add(np.clip(cv.fbm(231, 2.2, octaves=5) - 0.5, 0, 1), '#ff5ae0', 0.5)
    rose = lut('#2a0448', '#6a1090', '#c030c8', '#ff70dc', '#ffc4f4', '#ffffff')
    cyan = lut('#041c4a', '#0a5494', '#1ca4d8', '#5ce4f8', '#c0fcff', '#ffffff')
    vio = lut('#12063e', '#34149a', '#6a3ae8', '#a488ff', '#dcd0ff', '#ffffff')
    water = 12.6
    rock_c = lut('#04020c', '#0e0820', '#1e1440', '#3a2a6c', '#6a52a4', '#a890dc')
    n = cv.fbm(232, 1.3, octaves=5, ridged=True)
    # far crystals, dim
    for x, y, ln, w, dg in ((1.9, 12.8, 5.2, 0.9, -10), (8.2, 12.8, 5.8, 1.0, 9), (3.0, 12.8, 4.0, 0.8, 8), (7.0, 12.8, 4.2, 0.8, -6), (5.3, 12.8, 7.4, 1.1, 3)):
        spire(base, x, y, ln, w, dg, vio, 0.34, 0.12, 0.65)
    # the crown
    glowers = []
    crown = ((5.0, 12.9, 9.6, 2.05, 0, cyan), (3.75, 12.9, 7.6, 1.60, -15, rose), (6.30, 12.9, 7.9, 1.65, 14, rose), (2.55, 12.9, 5.0, 1.25, -30, vio), (7.55, 12.9, 5.2, 1.30, 29, vio), (4.35, 13.0, 5.2, 1.20, -7, vio), (5.75, 13.0, 4.7, 1.15, 8, cyan), (3.25, 13.1, 3.1, 0.95, -22, cyan), (6.85, 13.1, 3.2, 0.95, 20, rose), (5.05, 13.1, 3.0, 0.95, 1, rose))
    shape = np.zeros_like(cv.x)
    for x, y, ln, w, dg, mat in crown:
        m0 = cv.poly(at([(-w * 0.36, 0), (-w * 0.5, -ln * 0.68), (0, -ln), (w * 0.5, -ln * 0.74), (w * 0.40, 0)], x, y, 1, 1, dg))
        base.over(np.clip(cv.blur(m0, 0.07) * 2, 0, 1), '#0c0428', 0.75)
        m = spire(base, x, y, ln, w, dg, mat, 0.44, 0.24)
        cs, sn = math.cos(math.radians(dg)), math.sin(math.radians(dg))
        along = ((cv.x - x) * sn - (cv.y - y) * cs) / ln
        across = ((cv.x - x) * cs + (cv.y - y) * sn) / w
        for g in glowers:
            g[0] *= 1 - m
        glowers.append([m.copy(), along, across, pick(mat, 0.72), r.uniform()])
        shape = np.maximum(shape, m)
    # the roof and the walls: rock hanging into the picture, a few crystals on it
    roof = np.maximum(1 - cv.under(shaggy_line(r, 1.9, 1.3, 26)), np.maximum(cv.poly([(-1, -1), (1.4, -1), (1.7, 2.5), (0.95, 5.0), (1.35, 8.0), (0.7, 10.5), (1.6, 12.2), (1.9, 13.0), (-1, 13.4)]), cv.poly([(11, -1), (8.7, -1), (8.3, 2.7), (9.1, 5.2), (8.7, 7.7), (9.4, 10.2), (8.5, 12.0), (8.2, 13.0), (11, 13.4)])))
    hang = [(3.0, 3.6), (4.1, 2.7), (5.0, 3.3), (6.35, 4.3), (7.2, 3.0), (2.3, 4.7), (8.0, 4.4)]
    roof = np.maximum(roof, cv.poly(*[[(x - 0.42, 0.8), (x + 0.42, 0.8), (x + 0.04, y), (x - 0.04, y)] for x, y in hang]))
    for x, y, ln, w, dg, mat in ((0.7, 5.4, 2.6, 0.66, 58, rose), (0.6, 5.7, 2.0, 0.5, 96, vio), (9.4, 4.7, 2.7, 0.66, -60, cyan), (9.5, 5.2, 1.9, 0.5, -100, vio), (0.5, 10.7, 2.1, 0.6, 46, cyan), (9.6, 10.4, 2.2, 0.6, -48, rose), (3.45, 0.9, 2.6, 0.55, 171, cyan), (6.9, 1.0, 2.7, 0.55, 190, rose), (4.4, 1.0, 1.9, 0.4, 186, vio)):
        spire(base, x, y, ln, w, dg, mat, 0.56, 0.25)
    base.over(np.clip(cv.blur(roof, 0.10) * 1.8, 0, 1), '#06020e', 0.8)
    base.mat(roof, rock_c, 0.30 + 0.45 * cv.form(roof, 0.5, 0.05, light=(0, 0.95)) + 0.75 * (n - 0.45))
    rim_ = np.clip(cv.rim(roof, 0.0, 1, 0.12) + 0.8 * cv.rim(roof, 1, 0.2, 0.12) * (cv.x < 5) + 0.8 * cv.rim(roof, -1, 0.2, 0.12) * (cv.x > 5), 0, 1)
    # somebody with a lantern on a ledge
    lx, ly = 1.95, 12.62
    ledge = cv.poly([(-1, 12.0), (1.3, 12.2), (2.6, 12.5), (3.0, 12.75), (2.4, 13.3), (-1, 13.8)])
    who = np.maximum(cv.poly(at(spline([(-0.27, 0.05), (-0.32, -0.7), (-0.16, -1.1), (0.16, -1.1), (0.30, -0.7), (0.24, 0.05)], 5, True), lx, ly), at([(0.10, -0.95), (0.62, -0.72), (0.60, -0.58), (0.05, -0.70)], lx, ly), at([(-0.42, -1.34), (0.42, -1.34), (0.24, -1.60), (-0.24, -1.60)], lx, ly)), cv.dots([(lx, ly - 1.32, 0.24)]))
    drip = [(5.0, 3.3, 0.0), (6.37, 4.35, 0.45), (3.0, 3.65, 0.72)]
    bits = [(r.uniform(1.4, 8.6), r.uniform(2.6, 12.2), r.uniform(0.35, 0.9), r.uniform()) for _ in range(16)]

    def paint(t):
        q = cv.new()
        q.c = base.c.copy()
        lit = np.zeros_like(cv.c)
        for m, along, across, c, ph in glowers:            # a wave of light climbs in every crystal
            k = np.exp(-(((along - (t + ph) + 0.5) % 1 - 0.5) / 0.16) ** 2) + 0.45 * np.exp(-(((along - 2 * t - ph) % 1 - 0.5) / 0.10) ** 2)
            lit += (m * k * np.exp(-(across / 0.34) ** 2))[..., None] * c
        q.c += lit * 0.42
        q.c += cv.blur(lit, 0.8) * 0.45
        br = 0.8 + 0.2 * math.sin(TAU * t)
        q.add(rim_, '#d05aff', 0.55 * br)
        q.add(cv.blur(shape, 0.9) * (1 - shape), '#b050ff', 0.30 * br)
        for x, y, s_, ph in bits:
            v = math.sin(TAU * (t + ph))
            if v > 0:
                q.spark(x, y, s_ * v, '#fbe8ff', 0.85 * v, 0.06)
        # drops
        for x, y, ph in drip:
            k = (t + ph) % 1
            if k < 0.30:
                q.over(cv.dots([(x, y + 0.05 + 0.10 * k / 0.3, 0.05 + 0.07 * k / 0.3)]), '#d8fbff')
            elif k < 0.62:
                yy = y + 0.15 + (water + 0.7 - y) * ((k - 0.30) / 0.32) ** 2
                q.over(cv.stroke([(x, yy - 0.42), (x, yy)], 0.03, 0.17), '#c8f8ff')
        h, gl = mirrored_water(q, cv, water, [0.50, 0.55, 0.72], [0.01, 0.01, 0.05], t, 1.9)
        q.c[h:] += (gl * 0.12)[..., None] * hx('#e0b0ff')
        for x, y, ph in drip:
            k = ((t + ph) % 1 - 0.62) % 1
            if k < 0.75:
                k /= 0.75
                for i in range(2):
                    rr = 0.1 + 2.6 * k - 0.35 * i
                    if rr > 0:
                        dd = np.hypot(cv.x - x, (cv.y - water - 0.9) / 0.34)
                        q.add(np.exp(-((dd - rr) / 0.10) ** 2) * (cv.y > water), '#c8f4ff', 0.85 * (1 - k) ** 1.4)
                if k < 0.25:
                    q.over(cv.dots([(x + dx * k * 3, water + 0.8 - 1.6 * k * 4 * (1 - k * 4) - 0.1, 0.07) for dx in (-0.5, 0.0, 0.55)]), '#e0fbff')
        q.over(ledge, pick(rock_c, 0.24 + 0.8 * (n - 0.42)))
        q.add(cv.rim(ledge, 0.2, -1, 0.10), '#ff9ad8', 0.55)
        fl = 1 + 0.08 * math.sin(TAU * 3 * t)
        q.glow(lx + 0.70, ly - 0.42, 2.3, '#ffb040', 0.85 * fl)
        q.over(np.clip(cv.blur(who, 0.05) * 2, 0, 1), '#06020e', 0.8)
        q.over(who, '#0e0620')
        q.add(cv.rim(who, 1, 0.1, 0.09), '#ffc070', 0.95)
        q.over(cv.dots([(lx + 0.70, ly - 0.42, 0.15)]), '#fff4c8')
        return q
    return paint


def shaggy_line(r, y, amp, n):
    return [(-0.5 + 11 * i / n, y + amp * (0.5 if i % 2 else -0.35) * r.uniform(0.3, 1.1)) for i in range(n + 1)]


def round_(x, y, r, a0=0.0, a1=360.0, n=16, sq=1.0):
    return [(x + r * math.cos(math.radians(a0 + (a1 - a0) * i / n)), y + r * sq * math.sin(math.radians(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]


#: signs of no alphabet, one unit high round (0, 0): (lines, dots)
SIGNS = [
    ([[(0, -0.5), (0.34, -0.08), (0, 0.30), (-0.34, -0.08), (0, -0.5)], [(0, 0.30), (0, 0.54)], [(-0.20, 0.44), (0.20, 0.44)]], [(0, -0.09)]),       # a drop on a stand
    ([round_(0, 0.02, 0.36, 60, 300)], [(0.16, 0.02), (0.40, -0.32), (0.40, 0.36)]),                                                                   # a moon and three stars
    ([[(-0.32, -0.46), (0.32, -0.46), (-0.32, 0.46), (0.32, 0.46), (-0.32, -0.46)]], [(-0.30, 0.0), (0.30, 0.0)]),                                    # an hourglass
    ([[(0.16, -0.54), (-0.22, -0.02), (0.18, 0.02), (-0.16, 0.54)]], [(-0.32, -0.34), (0.32, 0.34)]),                                                 # a flash
    ([round_(0, 0.24, 0.46, 215, 325), round_(0, -0.24, 0.46, 35, 145)], [(0, 0.0), (0, -0.46), (0, 0.46)]),                                          # an eye
    ([round_(0.34, -0.10, 0.54, 130, 230), round_(-0.34, -0.10, 0.54, -50, 50), [(0, -0.30), (0, 0.54)]], [(-0.34, 0.40), (0.34, 0.40)]),            # a leaf
    ([[(-0.34, 0.44), (-0.34, 0.06), (0, 0.06), (0, -0.30), (0.34, -0.30)], [(-0.02, 0.44), (0.34, 0.44), (0.34, 0.06)]], [(-0.30, -0.36)]),               # stairs
]


def spellbook(cv):
    """Spellbook: an old book lies open, its signs rise from the pages in a pillar of light, a page turns by itself."""
    r = np.random.RandomState(141)
    base = cv.new()
    base.sky((0, '#0a0620'), (0.45, '#1a1044'), (0.8, '#2a1650'), (1, '#120824'))
    # shelves with books on both sides
    wood = lut('#0a0508', '#1e0e14', '#3a1c22', '#623230', '#965a44', '#d09068')
    tones = ('#5a1c30', '#1c3a6a', '#2a5a48', '#6a4a1c', '#4a2a6a', '#7a2a24', '#24506a')
    for fl in (1, -1):
        for j in range(6):
            y1 = 2.55 + j * 2.0
            x = 0.42
            while x < 2.5:
                w, h_ = r.uniform(0.20, 0.36), r.uniform(1.15, 1.62)
                x0 = x if fl == 1 else 10 - x - w
                c = hx(tones[r.randint(7)])
                m = cv.rect(x0 + 0.02, y1 - h_, x0 + w - 0.02, y1)
                u = (cv.x - x0) / w - 0.5
                base.over(m, c * (0.80 - 0.9 * u * u - 0.35 * u)[..., None])
                for yy in (0.18, 0.75):
                    base.over(m * cv.rect(0, y1 - h_ * (1 - yy * 0.2) + 0.12, 10, y1 - h_ * (1 - yy * 0.2) + 0.20), pick(GOLD, 0.62), 0.7)
                x += w + 0.01
            b = cv.rect(-1, y1, 2.62, y1 + 0.26) if fl == 1 else cv.rect(7.38, y1, 11, y1 + 0.26)
            base.dark(cv.blur(cv.shift(b, 0, 0.2), 0.12), 0.6)
            base.mat(b, wood, 0.55 - 1.3 * (cv.y - y1) + 0.14 * np.sin(cv.x * 9 + np.sin(cv.y * 30)))
        b = cv.rect(2.55, -1, 2.95, 17) if fl == 1 else cv.rect(7.05, -1, 7.45, 17)
        base.dark(cv.blur(b, 0.2), 0.5)
        base.mat(b, wood, 0.52 - 1.0 * np.abs(cv.x - (2.75 if fl == 1 else 7.25)) + 0.12 * np.sin(cv.y * 5 + np.sin(cv.x * 20)))
    base.c *= (0.42 + 0.75 * np.clip(1 - np.hypot((cv.x - 5) / 6.5, (cv.y - 8) / 8.5), 0, 1))[..., None]
    # the table
    table = cv.under([(-1, 13.75), (11, 13.75)])
    base.over(np.clip(cv.blur(table, 0.2) * 1.5, 0, 1) * (1 - table), '#04020a', 0.7)
    base.mat(table, wood, 0.50 - 0.10 * (cv.y - 13.75) + 0.12 * np.sin(cv.y * 9 + 1.5 * np.sin(cv.x * 0.9)) + 0.2 * (cv.fbm(241, 0.7, octaves=4, sx=5) - 0.5))
    cx, cy = 5.0, 12.2
    paper = lut('#4a2c2a', '#9a6a4c', '#dcb888', '#f8e4bc', '#fffaea', '#ffffff')
    leather = lut('#12040c', '#300a1c', '#5c1430', '#8e2444', '#c84a68', '#ffa0a8')

    def leaf(fl, lift=0.0, wide=3.55, top=-0.95, bottom=1.25):
        """The outline of one side of the open book."""
        up = [(0, top + 0.28), (0.9, top - 0.22 - lift), (2.2, top - 0.12 - lift), (wide * 0.93, top + 0.10)]
        lo = [(wide, bottom), (2.3, bottom - 0.28 - lift), (0.95, bottom - 0.34 - lift), (0, bottom + 0.10)]
        return at(spline(up, 6) + spline(lo, 6), cx, cy, 1, fl)
    cover_ = cv.poly(*[at([(0, -0.86), (3.75, -1.0), (4.05, 1.62), (0, 1.78)], cx, cy, 1, fl) for fl in (1, -1)])
    base.dark(cv.blur(cv.shift(cover_, 0.1, 0.4), 0.3), 0.8)
    base.over(np.clip(cv.blur(cover_, 0.06) * 2, 0, 1), '#0a0208')
    base.mat(cover_, leather, 0.50 + 0.5 * cv.form(cover_, 0.2, 0.03))
    for fl in (1, -1):
        for x, y in ((3.72, 1.32), (3.52, -0.76)):
            m = cv.poly(at([(0.24, 0.26), (-0.42, 0.28), (0.10, -0.40)] if y > 0 else [(0.24, -0.24), (-0.42, -0.22), (0.12, 0.34)], cx + fl * x, cy + y, 1, fl))
            base.mat(m, GOLD, 0.62 + 0.5 * cv.form(m, 0.12, 0.02))
    for i in range(5, 0, -1):            # the block of pages
        m = cv.poly(leaf(1, wide=3.55 + 0.03 * i, bottom=1.25 + 0.065 * i), leaf(-1, wide=3.55 + 0.03 * i, bottom=1.25 + 0.065 * i))
        base.mat(m, paper, 0.42 + (0.16 if i % 2 else 0.0))
    pages = cv.poly(leaf(1), leaf(-1))
    u = np.abs(cv.x - cx)
    base.mat(pages, paper, 0.66 - 0.40 * np.exp(-(u / 0.55) ** 1.3) + 0.10 * np.sin(np.clip(u / 3.5, 0, 1) * math.pi) - 0.10 * step(2.6, 3.6, u))
    # what is written there
    rows = []
    for fl in (1, -1):
        for j in range(5):
            y = cy - 0.72 + j * 0.36
            x = 0.62
            while x < 3.0:
                w = r.uniform(0.14, 0.42)
                bend = -0.26 * math.sin(math.pi * min(1, x / 3.2))
                rows.append(([(cx + fl * x, y + bend), (cx + fl * (x + w), y + bend - 0.02)], 0.085, 0.085))
                x += w + r.uniform(0.10, 0.2)
    ink = cv.stroke(*rows[0], *rows[1:]) * pages
    # candles
    can = ((1.55, 13.95, 1.75), (8.5, 13.9, 2.25), (9.05, 14.5, 1.25))
    wax = lut('#5a3a3a', '#b08a70', '#ecd8b0', '#fffae8')
    for x, y, h_ in can:
        w = 0.30
        base.dark(cv.blur(cv.ell(x + 0.1, y + 0.08, 0.5, 0.18), 0.1), 0.7)
        base.mat(cv.ell(x, y, 0.55, 0.20), GOLD, 0.52)
        m = cv.poly([(x - w, y), (x - w, y - h_), (x + w, y - h_), (x + w, y)])
        base.over(np.clip(cv.blur(m, 0.05) * 1.8, 0, 1), '#120610')
        base.mat(m, wax, 0.66 - 0.6 * (cv.x - x) + 0.14 * (y - h_ + 0.6 - cv.y > 0))
        base.mat(cv.poly(*[[(x + dx - 0.07, y - h_), (x + dx + 0.07, y - h_), (x + dx + 0.05, y - h_ + ln), (x + dx - 0.05, y - h_ + ln)] for dx, ln in ((-0.22, 0.7), (0.05, 0.4), (0.2, 0.95))]), wax, 0.95)
        base.mat(cv.ell(x, y - h_, w, 0.09), wax, 0.85)
    fly = [(i / 11 + r.uniform(-0.03, 0.03), (i * 4 % 11) / 11 * TAU - i / 11 * TAU, r.uniform(0.95, 1.25), i % 7) for i in range(11)]
    rc, rcy = 5.0, 5.0
    column = np.clip(1 - np.abs(cv.x - cx) / (1.2 + (12.2 - cv.y) * 0.18), 0, 1) * np.clip((12.3 - cv.y) * 0.8, 0, 1) * np.clip(1.25 - (12.2 - cv.y) / 12.5, 0, 1)

    def write(gl, x, y, s_, deg=0.0, sx=1.0, w=0.15):
        lines, dots = gl
        ls = [(at([(px * sx, py) for px, py in ln], x, y, s_, 1, deg), w * s_, w * s_) for ln in lines]
        return ls, [(*at([(dx * sx, dy)], x, y, s_, 1, deg)[0], w * s_ * 0.75) for dx, dy in dots]

    def paint(t):
        q = cv.new()
        q.c = base.c.copy()
        pulse = 0.85 + 0.15 * math.sin(TAU * t)
        q.add(column ** 1.4, '#5a6aff', 0.62 * pulse)
        q.add(np.clip(1 - np.abs(cv.x - cx) / (0.55 + (12.2 - cv.y) * 0.07), 0, 1) ** 1.5 * (cv.y < 12.2) * np.clip(1.15 - (12.2 - cv.y) / 11, 0, 1), '#8af0ff', 0.55 * pulse)
        q.glow(rc, rcy, 4.6, '#7a4aff', 0.40)
        # the circle over the book, turning by one of its twelve signs
        tn = TAU * t / 12
        lines, dots = [], []
        for i in range(12):
            a = TAU * i / 12 + tn
            l_, d_ = write(SIGNS[0], rc + math.cos(a) * 2.42, rcy + math.sin(a) * 2.42, 0.62, math.degrees(a) + 90, w=0.16)
            lines += l_
            dots += d_
        lines.append(([(rc + math.cos(TAU * (k * 3 - t) / 7) * 1.92, rcy + math.sin(TAU * (k * 3 - t) / 7) * 1.92) for k in range(8)], 0.085, 0.085))      # a star of seven points
        m = np.clip(cv.stroke(*lines[0], *lines[1:]) + cv.dots(dots) + cv.ring(rc, rcy, 2.92, 0.13) + cv.ring(rc, rcy, 1.95, 0.09) + cv.ring(rc, rcy, 0.95, 0.09) + cv.ring(rc, rcy, 3.08, 0.05), 0, 1)
        q.over(np.clip(cv.blur(m, 0.10) * 1.6, 0, 1), '#0a1450', 0.6)
        q.add(cv.blur(m, 0.20), '#2a70f0', 0.42 * pulse)
        q.over(m, '#78d8ff', 0.95)
        q.glow(rc, rcy, 1.4, '#80e0ff', 0.55 * pulse)
        q.spark(rc, rcy, 1.7 * pulse, '#f0ffff', 0.9, 0.055)
        # the book shines
        q.over(ink, '#4a2430', 0.85)
        q.add(ink * (0.5 + 0.5 * np.sin(TAU * (t - np.abs(cv.x - cx) * 0.28))), '#38b8ff', 0.9)
        q.add(pages * np.exp(-(u / 1.6) ** 2), '#6ad0ff', 0.26 * pulse)
        # a page turning, from the right to the left
        k = (t - 0.15) / 0.55
        if 0 < k < 1:
            k = k * k * (3 - 2 * k)
            an = math.pi * k
            tip = math.cos(an) * 3.45
            lift = math.sin(an) * 2.35
            curl = math.sin(an) * 0.55
            far = [(cx + tip * f + curl * math.sin(f * math.pi) * (1 if k < 0.5 else -1) * 0.8, cy - 0.68 - lift * f ** 1.25 - 0.28 * math.sin(f * math.pi) * (1 - math.sin(an))) for f in np.linspace(0, 1, 9)]
            near = [(x, y + 2.02 - 0.12 * f) for (x, y), f in zip(far, np.linspace(0, 1, 9))]
            m = cv.poly([*far, *near[::-1]])
            q.dark(cv.blur(cv.shift(m, 0.05, 0.25), 0.2) * pages, 0.35)
            q.over(np.clip(cv.blur(m, 0.05) * 1.7, 0, 1), '#5a3a30', 0.7)
            q.mat(m, paper, 0.74 + 0.16 * math.cos(an) - 0.12 * np.abs(cv.x - cx) / 3.5 * abs(math.cos(an)))
            q.add(m, '#7ae0ff', 0.16)
        # the signs that come off the pages and climb round the light
        back, front = ([], []), ([], [])
        for ph, a0, s_, g in fly:
            z = (ph + t) % 1
            a = a0 + TAU * z * 1.0
            rad = 0.4 + 2.75 * math.sin(math.pi * min(1, z * 1.1 + 0.05)) ** 0.8
            x, y = cx + math.cos(a) * rad, 11.9 - z * 11.4 + 0.32 * math.sin(a)
            v = math.sin(math.pi * z) ** 0.5
            l_, d_ = write(SIGNS[g], x, y, s_ * (0.45 + 0.75 * v) * (1 + 0.16 * math.sin(a)), 14 * math.sin(a), 1.0, 0.145)
            (front if math.sin(a) > 0 else back)[0].extend(l_)
            (front if math.sin(a) > 0 else back)[1].extend(d_)
        for (ls, ds), c, hot, al in ((back, '#5a4aff', '#a8a0ff', 0.85), (front, '#ff9a10', '#ffdc78', 1.0)):
            if ls:
                m = np.maximum(cv.stroke(*ls[0], *ls[1:]), cv.dots(ds))
                near = np.clip(cv.blur(m, 0.10) * 2.4, 0, 1)
                q.over(near, '#0a0424', 0.55 * al)
                q.add(near, c, 0.30 * al)
                q.over(m, hot, al)
        for i, (x, y, h_) in enumerate(can):
            f = 1 + 0.10 * math.sin(TAU * (3 * t + i * 0.3)) + 0.06 * math.sin(TAU * (5 * t + i * 0.7))
            sw = 0.06 * math.sin(TAU * (2 * t + i * 0.4))
            q.glow(x, y - h_ - 0.4, 2.4, '#ff9a30', 0.62 * f)
            fl_ = cv.poly(spline([(x - 0.15, y - h_ - 0.18), (x - 0.12 + sw * 0.4, y - h_ - 0.45), (x + sw, y - h_ - 0.92 * f), (x + 0.13 + sw * 0.4, y - h_ - 0.45), (x + 0.15, y - h_ - 0.18), (x, y - h_ - 0.05)], 5, True))
            q.over(fl_, '#ffb030')
            q.over(cv.ell(x + sw * 0.3, y - h_ - 0.32, 0.085, 0.18), '#fffbe0')
        embers(q, t, 40, 21, '#6a8aff', x=(2.6, 7.4), y=(12, 0.8), sway=0.6, hot='#e4f8ff')
        return q
    return paint


def cloudlet(cv, q, x, y, s_, flip=1, mat=None):
    """A cloud of the old eastern pictures: curls rolled into one another over a long flat tail."""
    mat = lut('#0c4a54', '#2a8a88', '#7accb4', '#d4f4dc', '#ffffff') if mat is None else mat
    balls = ((-1.25, 0.05, 0.52), (-0.55, -0.35, 0.68), (0.35, -0.22, 0.60), (1.05, 0.12, 0.44))
    tail = cv.poly(at(spline([(-2.3, 0.42), (-1.2, 0.26), (0, 0.18), (1.2, 0.30), (2.9, 0.40), (1.3, 0.56), (0, 0.62), (-1.3, 0.58)], 5, True), x, y, s_, flip))
    m = np.maximum(tail, cv.dots([(x + bx * s_ * flip, y + by * s_, r_ * s_) for bx, by, r_ in balls]))
    q.dark(np.clip(cv.blur(cv.shift(m, 0.06, 0.16), 0.12) * 1.2, 0, 1), 0.45, '#04242e')
    q.over(np.clip(cv.blur(m, 0.05) * 2.2, 0, 1), '#06303c', 0.95)
    q.mat(m, mat, 0.70 - 0.30 * (cv.y - y) / s_)
    for bx, by, r_ in balls:
        px, py = x + bx * s_ * flip, y + by * s_
        d = np.hypot(cv.x - px, cv.y - py) / (r_ * s_)
        a = np.arctan2(cv.y - py, (cv.x - px) * flip)
        disc = np.clip((1 - d) * r_ * s_ * cv.k + 0.5, 0, 1)
        q.mat(disc, mat, 0.86 - 0.26 * d ** 2 - 0.20 * (cv.y - py) / (r_ * s_))
        turns_ = ((d * 1.75 - a / TAU) % 1)
        q.over(disc * np.clip(1 - np.abs(turns_ - 0.5) / 0.13, 0, 1) * (d > 0.10) * (d < 0.97), '#1c7474', 0.80)


def jadedragon(cv):
    """Jade dragon: a long dragon of the east winding through the clouds after a burning pearl."""
    base = cv.new()
    base.sky((0, '#3a0612'), (0.35, '#8a1218'), (0.65, '#d23a1c'), (1, '#f8923a'))
    sx, sy = 5.0, 6.3
    base.glow(sx, sy, 7.0, '#ffb040', 0.62, 1.6)
    smoke = cv.fbm(251, 2.6, octaves=5, sx=2.2)
    base.add(np.clip(smoke - 0.50, 0, 1), '#ff9a40', 0.9)
    base.over(cv.ell(sx, sy, 3.75), pick(lut('#f88a28', '#ffc850', '#fff0a8'), 0.62 - 0.12 * (cv.y - sy) + 0.5 * (smoke - 0.5)))
    base.over(cv.ring(sx, sy, 4.05, 0.12), '#ffd870', 0.8)
    for pts, c in (([(-0.5, 13.6), (1.3, 11.6), (2.4, 12.9), (3.6, 11.9), (5.2, 13.8), (6.8, 12.4), (8.3, 11.2), (9.4, 12.7), (10.5, 12.0)], '#a8281c'), ([(-0.5, 14.6), (1.0, 13.6), (2.6, 14.6), (4.4, 13.7), (6.2, 14.8), (8.0, 13.5), (10.5, 14.4)], '#6a1218')):
        m = cv.under(spline(pts, 6))
        base.over(m, c)
        base.add(cv.rim(m, 0, -1, 0.10), '#ffb060', 0.5)
        base.over(m * np.clip((cv.y - 12.6) / 3.2, 0, 1), '#ff9a50', 0.35)
    jade = lut('#02201e', '#065048', '#0c8a70', '#24c890', '#80f4b8', '#e0ffe4')
    gold_ = lut('#4a1c02', '#9a5006', '#e09418', '#ffcc48', '#fff0a4', '#fffce4')
    # the way of the body: down from the top in three great bends; knots move with the wind of its flight
    way = [(9.3, 15.3), (6.2, 14.7), (2.6, 14.2), (1.5, 12.2), (3.3, 10.7), (6.3, 10.5), (8.55, 9.2), (8.3, 6.6), (5.9, 5.65), (3.4, 5.75), (1.75, 4.55), (2.2, 2.75), (3.7, 2.25)]
    n = 200

    def spine(t):
        pts = []
        for i, (x, y) in enumerate(way):
            k = 0.26 * min(1, (len(way) - 1 - i) / 3 + 0.25)
            pts.append((x + k * math.sin(TAU * t - i * 1.15), y + k * 0.8 * math.cos(TAU * t - i * 1.15)))
        line = np.array(spline(pts, 24))
        seg = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(line, axis=0).T))])
        q_ = np.linspace(0, seg[-1], n)
        return np.stack([np.interp(q_, seg, line[:, 0]), np.interp(q_, seg, line[:, 1])], 1), seg[-1]
    width = lambda s: np.interp(s, (0, 0.06, 0.2, 0.45, 0.75, 0.92, 1), (0.10, 0.42, 0.86, 1.16, 1.18, 0.98, 0.92))  # noqa: E731
    clouds_b = [(8.0, 12.55, 0.80, 1), (1.6, 8.35, 0.85, -1), (8.3, 3.2, 0.70, -1)]
    clouds_f = [(2.6, 15.3, 1.05, 1), (7.5, 15.0, 0.95, -1), (6.8, 7.75, 0.66, 1), (4.4, 12.35, 0.70, -1)]

    def paint(t):
        q = cv.new()
        q.c = base.c.copy()
        for i, (x, y, s_, fl) in enumerate(clouds_b):
            cloudlet(cv, q, x + 0.28 * math.sin(TAU * t + i * 2), y, s_, fl, lut('#8a2a1c', '#d8643a', '#ffb070', '#ffe6b8', '#fff8e8'))
        p, length = spine(t)
        s = np.linspace(0, 1, n)
        w = width(s) / 2
        tan = np.gradient(p, axis=0)
        tan /= np.maximum(np.hypot(tan[:, 0], tan[:, 1]), 1e-6)[:, None]
        nor = np.stack([-tan[:, 1], tan[:, 0]], 1)
        whole = cv.poly([*map(tuple, p + nor * w[:, None]), *map(tuple, (p - nor * w[:, None])[::-1])])
        q.dark(cv.blur(cv.shift(whole, 0.22, 0.45), 0.25), 0.45, '#3a0410')
        # the mane along its back
        fins = []
        for i in range(8, n - 12, 5):
            o = nor[i] * -1
            h_ = 0.26 + 0.34 * w[i] * 2 * (0.75 + 0.25 * math.sin(i * 1.3 - TAU * 2 * t))
            a, b = p[i - 3] + o * w[i] * 0.85, p[i + 3] + o * w[i] * 0.85
            c_ = p[i] + o * (w[i] + h_) - tan[i] * 0.34
            fins.append([tuple(a), tuple(c_), tuple(b)])
        fm = cv.poly(*fins)
        q.over(np.clip(cv.blur(fm, 0.05) * 2.4, 0, 1), '#3a0410', 0.95)
        q.mat(fm, lut('#7a0c10', '#d82a1c', '#ff7a30', '#ffd070'), 0.45)
        q.over(np.clip(cv.blur(whole, 0.06) * 2.6, 0, 1), '#02181a', 0.95)
        near = np.zeros(cv.x.shape, np.int32)
        side = np.zeros_like(cv.x)
        ys, xs = np.nonzero(whole > 0.5)
        X, Y = cv.x[ys, xs], cv.y[ys, xs]
        d2 = (X[:, None] - p[:, 0].astype(F)) ** 2 + (Y[:, None] - p[:, 1].astype(F)) ** 2
        i = d2.argmin(1)
        near[ys, xs] = i
        side[ys, xs] = tan[i, 0] * (Y - p[i, 1]) - tan[i, 1] * (X - p[i, 0])
        along = np.zeros_like(cv.x)
        along[ys, xs] = s[i] * length + (X - p[i, 0]) * tan[i, 0] + (Y - p[i, 1]) * tan[i, 1]
        f = side / np.maximum(w[near], 0.05)          # −1 the back … 1 the belly
        nx, ny = nor[near, 0], nor[near, 1]
        lit = (nx * f * -0.55 + ny * f * -0.83)
        # scales: rows that lie over one another, running to the tail
        row = along * 3.1
        col_ = f * 2.6 + 0.5 * (np.floor(row) % 2)
        cu, cv_ = row - np.floor(row), np.abs(col_ - np.floor(col_) - 0.5) * 2
        sc = np.clip(1.15 - cu - 0.55 * (1 - cv_ ** 2), -0.4, 1)
        shimmer = 0.10 * np.sin(TAU * (along / length * 3 + t))
        val = 0.50 + 0.30 * lit - 0.16 * np.abs(f) ** 3 + 0.24 * (sc - 0.35) + shimmer
        q.mat(whole, jade, val)
        belly = whole * step(0.30, 0.42, f)
        q.mat(belly, gold_, 0.66 + 0.20 * lit + 0.22 * np.sign(np.sin(along * 15)) * 0.6 - 0.12 * f)
        q.over(whole * np.clip(1 - np.abs(f - 0.36) / 0.07, 0, 1), '#02302c', 0.65)
        q.add(whole * np.exp(-((f + 0.45) / 0.16) ** 2) * np.clip(lit + 0.7, 0, 1), '#c8ffe0', 0.26)
        # its legs, each with golden claws
        for i, bend in ((66, 0.5), (84, -0.4), (140, 0.5), (160, -0.5)):
            o = nor[i] * (1 if nor[i][1] > 0 else -1)
            a = p[i] + o * w[i] * 0.5
            wob = 0.12 * math.sin(TAU * t + i)
            b = a + o * 0.95 + tan[i] * (bend * 0.7 + wob)
            c_ = b + o * 0.45 + tan[i] * (-bend * 0.6 + 0.55 + wob)
            m = cv.stroke(spline([tuple(a), tuple(b), tuple(c_)], 5), 0.56, 0.26)
            q.over(np.clip(cv.blur(m, 0.05) * 2.4, 0, 1), '#02181a')
            q.mat(m, jade, 0.54 + 0.5 * cv.form(m, 0.2, 0.03))
            dr = c_ - b
            dr /= np.hypot(*dr)
            ps = np.array([-dr[1], dr[0]])
            cl = cv.poly(*[[tuple(c_ + ps * (g - 0.11)), tuple(c_ + dr * 0.55 + ps * g * 2.2), tuple(c_ + ps * (g + 0.11))] for g in (-0.22, 0.0, 0.22)])
            q.over(np.clip(cv.blur(cl, 0.04) * 2, 0, 1), '#3a0c04')
            q.mat(cl, gold_, 0.72)
        # the tuft of its tail
        tl = p[0]
        q.over(cv.poly(*[[tuple(p[4] + nor[4] * 0.12), tuple(tl - tan[0] * ln + nor[0] * g + nor[0] * 0.12 * math.sin(TAU * t + g * 3)), tuple(p[4] - nor[4] * 0.12)] for ln, g in ((1.0, 0.0), (0.75, 0.45), (0.75, -0.45))]), '#e8402a')
        # the head
        hd = p[-1]
        dg = 8 + 5 * math.sin(TAU * t + 0.6)
        S_ = 1.42
        Hh = lambda pts: at(pts, hd[0], hd[1], S_, 1, dg)  # noqa: E731 – drawn looking to the right
        mane = []
        for j in range(11):
            a = math.radians(105 + j * 17)
            ln = 1.05 + 0.25 * math.sin(j * 2.3)
            sw = 0.16 * math.sin(TAU * t - j * 0.7)
            mane.append(Hh([(-0.05 + 0.32 * math.cos(a - 0.35), -0.02 + 0.42 * math.sin(a - 0.35)), (-0.10 + ln * math.cos(a) - 0.25, 0.0 + ln * math.sin(a) + sw), (-0.05 + 0.32 * math.cos(a + 0.35), -0.02 + 0.42 * math.sin(a + 0.35))]))
        m = cv.poly(*mane)
        q.over(np.clip(cv.blur(m, 0.05) * 2.4, 0, 1), '#3a0410')
        q.mat(m, lut('#8a1010', '#e83a20', '#ff8a38', '#ffe08a'), 0.62 - 0.22 * np.hypot(cv.x - hd[0], cv.y - hd[1]))
        horn = cv.stroke(Hh(spline([(0.0, -0.34), (-0.42, -0.85), (-1.05, -1.02)], 5)), 0.26, 0.10, (Hh(spline([(-0.42, -0.82), (-0.50, -1.20), (-0.40, -1.42)], 4)), 0.17, 0.07), (Hh(spline([(0.18, -0.36), (0.0, -0.95), (-0.50, -1.35)], 5)), 0.22, 0.08))
        q.over(np.clip(cv.blur(horn, 0.05) * 2.4, 0, 1), '#3a0c04')
        q.mat(horn, gold_, 0.70 + 0.4 * cv.form(horn, 0.12, 0.02))
        upper = spline([(-0.42, 0.22), (-0.48, -0.18), (-0.10, -0.44), (0.32, -0.42), (0.58, -0.24), (1.00, -0.24), (1.28, -0.36), (1.50, -0.20), (1.46, 0.04), (1.10, 0.10), (0.55, 0.12), (0.20, 0.24)], 5, True)
        lower = spline([(-0.30, 0.18), (0.20, 0.22), (0.60, 0.36), (1.10, 0.44), (1.30, 0.52), (1.12, 0.68), (0.60, 0.66), (0.05, 0.56)], 5, True)
        m = cv.poly(Hh(upper), Hh(lower))
        q.over(np.clip(cv.blur(m, 0.06) * 2.6, 0, 1), '#02181a')
        q.over(cv.poly(Hh([(0.15, 0.10), (1.35, 0.02), (1.20, 0.50), (0.3, 0.42)])), '#8a0c18')
        teeth = cv.poly(*[Hh([(x, 0.06), (x + 0.15, 0.05), (x + 0.07, 0.27)]) for x in (0.62, 0.88, 1.16)], *[Hh([(x, 0.42), (x + 0.14, 0.46), (x + 0.06, 0.24)]) for x in (0.70, 1.0)])
        jm, um = cv.poly(Hh(lower)), cv.poly(Hh(upper))
        q.mat(jm, jade, 0.52 + 0.5 * cv.form(jm, 0.2, 0.03))
        q.over(teeth, '#fffbe8')
        q.mat(um, jade, 0.62 + 0.55 * cv.form(um, 0.26, 0.03))
        nose = cv.poly(Hh(spline([(1.05, -0.24), (1.28, -0.38), (1.52, -0.20), (1.46, 0.02), (1.15, 0.0)], 5, True)))
        q.mat(nose, gold_, 0.64 + 0.5 * cv.form(nose, 0.15, 0.03))
        ex, ey = Hh([(0.42, -0.14)])[0]
        q.over(cv.poly(Hh([(0.16, -0.18), (0.62, -0.38), (0.72, -0.24), (0.30, -0.22)])), '#02302c')
        q.over(cv.dots([(ex, ey, 0.19)]), '#fff4b0')
        q.over(cv.dots([(ex + 0.05, ey + 0.01, 0.09)]), '#2a0404')
        q.glow(ex, ey, 0.8, '#ffe060', 0.45)
        for y0, ln, ph in ((-0.02, 2.4, 0.0), (0.06, 2.0, 0.3)):       # whiskers
            bx, by = Hh([(1.40, y0)])[0]
            pts = [(bx + 0.10 * j * ln * (0.75 if j < 4 else 0.5) * (1 if y0 < 0 else -0.35), by + (-0.02 if y0 < 0 else 0.13) * j * ln * 0.8 + 0.05 * j * math.sin(TAU * (t - j * 0.14) + ph)) for j in range(8)]
            q.over(cv.stroke(spline(pts, 4), 0.15, 0.04), '#5a2404')
            q.over(cv.stroke(spline(pts, 4), 0.09, 0.03), '#ffd870')
        # the pearl it follows
        px, py = 7.35 + 0.16 * math.cos(TAU * t), 2.55 + 0.20 * math.sin(TAU * t)
        q.glow(px, py, 2.2, '#ffe080', 0.42 + 0.10 * math.sin(TAU * 2 * t))
        for j in range(9):       # flames round it
            a = TAU * j / 9 + 0.35 * math.sin(TAU * t + j * 1.7)
            ln = 0.95 + 0.26 * math.sin(TAU * (2 * t + j * 0.37))
            q.over(cv.poly([(px + math.cos(a - 0.36) * 0.50, py + math.sin(a - 0.36) * 0.50), (px + math.cos(a + 0.18) * ln, py + math.sin(a + 0.18) * ln - 0.15), (px + math.cos(a + 0.36) * 0.50, py + math.sin(a + 0.36) * 0.50)]), '#ff5a1c' if j % 2 else '#ffa028')
        pearl = cv.ell(px, py, 0.60)
        q.over(cv.ell(px, py, 0.68), '#6a2404')
        q.mat(pearl, lut('#2a7a9c', '#7cc8dc', '#c8f0f4', '#f4dcf0', '#ffffff'), 0.55 - 0.62 * ((cv.x - px) * 0.5 + (cv.y - py) * 0.8))
        q.over(cv.dots([(px - 0.20, py - 0.22, 0.14)]), '#ffffff')
        q.spark(px - 0.18, py - 0.2, 1.3 * (0.6 + 0.4 * math.sin(TAU * t)), '#ffffff', 0.9, 0.05)
        for i, (x, y, s_, fl) in enumerate(clouds_f):
            cloudlet(cv, q, x - 0.34 * math.sin(TAU * t + i * 1.7), y + 0.05 * math.cos(TAU * t + i), s_, fl, lut('#a8401c', '#f08a48', '#ffd498', '#fff6dc', '#ffffff'))
        embers(q, t, 36, 31, '#ffb030', hot='#fff4c0')
        return q
    return paint


# ───────────────────────────── the list ─────────────────────────────
# id: (Polish name, English name, the scene, its frame, the still cape a client older than all moving ones shows)
STILL = {
    'hammer': ('Hammer', 'Hammer', brand, dict(mat='GOLD', corner='plate', gem='AMBER'), None),
    'gold': ('Złota', 'Gold', treasury, dict(mat='GOLD', corner='leaf', gem='RUBY'), None),
    'ember': ('Żar', 'Ember', forge, dict(mat='IRON', corner='step', rivets=7), None),
    'royal': ('Królewska', 'Royal', velvet, dict(mat='GOLD', corner='claw', gem='AMETHYST'), None),
    'frost': ('Mróz', 'Frost', iceblock, dict(mat='SILVER', corner='claw', gem='SAPPHIRE'), None),
    'crimson': ('Karmazyn', 'Crimson', bloodmoon, dict(mat='IRON', corner='claw', gem='RUBY', v=0.44), None),
}
MOVING = {
    'flame': ('Płomień', 'Flame', flame, dict(mat='BRONZE', corner='plate', gem='RUBY'), 'ember'),
    'sparks': ('Iskry', 'Sparks', sparks, dict(mat='GOLD', corner='step', gem='AMETHYST'), 'royal'),
    'waves': ('Fale', 'Waves', waves, dict(mat='SILVER', corner='leaf', gem='SAPPHIRE'), 'frost'),
    'aurora': ('Zorza', 'Aurora', northern, dict(mat='SEA', corner='claw', gem='EMERALD'), 'frost'),
    'galaxy': ('Galaktyka', 'Galaxy', galaxy, dict(mat='VIOLET', corner='claw', gem='AMETHYST'), 'royal'),
    'winternight': ('Zimowa noc', 'Winter Night', winter, dict(mat='SNOW', corner='plate', gem='RUBY'), 'frost'),
    'storm': ('Burza nad morzem', 'Storm at Sea', tempest, dict(mat='STEEL', corner='step', rivets=7), 'royal'),
    'dragonfire': ('Smoczy ogień', 'Dragonfire', dragonfire, dict(mat='IRON', corner='claw', gem='AMBER'), 'ember'),
    'jadedragon': ('Nefrytowy smok', 'Jade Dragon', jadedragon, dict(mat='GOLD', corner='leaf', gem='EMERALD', inlay='EMERALD'), 'crimson'),
    'ronin': ('Wędrowny samuraj', 'Wandering Samurai', ronin, dict(mat='LACQUER', corner='step', gem='RUBY'), 'royal'),
    'blackhole': ('Pożeracz gwiazd', 'Star Eater', blackhole, dict(mat='STEEL', corner='wedge', gem='AMBER'), 'royal'),
    'wolfmoon': ('Wilczy księżyc', 'Wolf Moon', wolfmoon, dict(mat='SILVER', corner='claw', gem='SAPPHIRE', v=0.40), 'frost'),
    'nightexpress': ('Nocny ekspres', 'Night Express', nightexpress, dict(mat='STEEL', corner='step', gem='RUBY'), 'royal'),
    'clockwork': ('Serce zegara', 'Heart of the Clock', clockwork, dict(mat='BRONZE', corner='step', rivets=7), 'gold'),
    'koipond': ('Staw koi', 'Koi Pond', koipond, dict(mat='BAMBOO', corner='none', line=False, w=0.50), 'frost'),
    'skyisland': ('Podniebna wyspa', 'Sky Island', skyisland, dict(mat='GOLD', corner='leaf', gem='SAPPHIRE'), 'frost'),
    'stainedglass': ('Witraż', 'Stained Glass', stainedglass, dict(mat='IRON', corner='plate', gem='RUBY'), 'royal'),
    'crystalcave': ('Kryształowa grota', 'Crystal Cave', crystalcave, dict(mat='VIOLET', corner='claw', gem='CYAN'), 'royal'),
    'spellbook': ('Księga zaklęć', 'Spellbook', spellbook, dict(mat='OLDGOLD', corner='leaf', gem='SAPPHIRE', inlay='AMETHYST'), 'royal'),
}
MATS.update({
    'SEA': lut('#04141e', '#0c3440', '#1c6468', '#3ca090', '#84dcc0', '#d8fff0'),
    'VIOLET': lut('#0c0618', '#22123e', '#42286e', '#6e4aa8', '#a884dc', '#e4d0ff'),
    'SNOW': lut('#4a6aa8', '#7c9cd4', '#b0c8ee', '#dce8fa', '#f8fcff', '#ffffff'),
    'LACQUER': lut('#120206', '#3a060e', '#74101a', '#b0202a', '#e8524a', '#ffb49a'),
    'CYAN': lut('#04305a', '#0a78b0', '#28c8ec', '#a4f6ff', '#ffffff'),
    'BAMBOO': lut('#1a2408', '#3e5414', '#6e8a24', '#a4bc48', '#d8e48a', '#fafbd4'),
})
CAPES = {**STILL, **MOVING}
# how much what is bright spreads
BLOOM = {**dict.fromkeys(STILL, 0.55), **dict.fromkeys(MOVING, 0.36), 'spellbook': 0.22, 'stainedglass': 0.26, 'crystalcave': 0.26, 'wolfmoon': 0.22, 'ronin': 0.22, 'sparks': 0.5, 'storm': 0.5, 'nightexpress': 0.5, 'aurora': 0.5}


@functools.lru_cache(maxsize=4)
def scene(cid, k):
    """A cape's scene, prepared → paint(t)."""
    make = CAPES[cid][2]
    if cid in STILL:
        cv = Cv(k)
        make(cv)
        return lambda _: cv
    return make(Cv(k))


def picture(cid, t=0.0, s=None):
    """The scene without its frame as fine as it is painted, and how many pixels a unit the cape has."""
    s = s or (STILL_S if cid in STILL else MOVE_S)
    return finish(scene(cid, s * OVER)(t), BLOOM[cid]), s


def bordered(cid, pic, s, h=H):
    f = CAPES[cid][3]
    out = framed(pic, **f)
    if cid == 'koipond':
        rgb, a = bamboo(s, h)
        out = np.clip(out * (1 - a) + rgb * 255, 0, 255).round().astype(np.uint8)
    return out


@functools.lru_cache(maxsize=4)
def bamboo(s, h):
    """The knots of the bamboo canes a frame is made of, and the cord that ties them at the corners → (rgb × alpha, alpha)."""
    cv = Cv(s * OVER, W, h)
    q = cv.new()
    a = np.zeros_like(cv.x)
    w = 0.50
    lines = []
    for i in range(1, 5):
        y = h * i / 5
        lines += [([(0, y), (w, y)], 0.12, 0.12), ([(W - w, y), (W, y)], 0.12, 0.12)]
    for i in range(1, 4):
        lines += [([(W * i / 4, 0), (W * i / 4, w)], 0.12, 0.12), ([(W * i / 4, h - w), (W * i / 4, h)], 0.12, 0.12)]
    m = cv.stroke(*lines[0], *lines[1:])
    q.mat(m, MATS['BAMBOO'], 0.12)
    a = np.maximum(a, m)
    m = cv.shift(m, 0.08, 0.08) * (1 - m)
    q.mat(m, MATS['BAMBOO'], 0.92)
    a = np.maximum(a, m)
    for x, sx in ((0, 1), (W, -1)):
        for y, sy in ((0, 1), (h, -1)):
            for d in range(4):
                ln = [(x + sx * (0.32 + d * 0.24), y), (x, y + sy * (0.32 + d * 0.24))]
                m = cv.stroke(ln, 0.21)
                q.mat(cv.stroke(ln, 0.27), WOOD, 0.10)
                a = np.maximum(a, cv.stroke(ln, 0.27))
                q.mat(m, lut('#5a2a12', '#a8622c', '#e8b070', '#fff0c8'), 0.62 + 0.8 * cv.form(m, 0.1, 0.02))
    down = lambda m: m.reshape(cv.H // OVER, OVER, cv.W // OVER, OVER, -1).mean((1, 3))  # noqa: E731
    return down(q.c * a[..., None]), down(a)


def face(cid, t=0.0, s=None):
    """What others see from behind."""
    pic, s = picture(cid, t, s)
    return Image.fromarray(bordered(cid, small(pic, W * s, H * s), s), 'RGB').convert('RGBA')


def sheet(cid, t=0.0, s=None):
    """The 64 × 32 cape layout: the picture outside, quieter inside, and on the elytra's wings with a frame of their own."""
    pic, s = picture(cid, t, s)
    out = Image.new('RGBA', (64 * s, 32 * s), (0, 0, 0, 0))
    edge = tuple(int(v * 255) for v in pick(MATS[CAPES[cid][3]['mat']], 0.34)) + (255,)
    front = Image.fromarray(bordered(cid, small(pic, W * s, H * s), s), 'RGB')
    out.paste(edge, (s, 0, 21 * s, s))
    out.paste(edge, (0, s, s, 17 * s))
    out.paste(edge, (11 * s, s, 12 * s, 17 * s))
    out.paste(front.convert('RGBA'), (s, s))
    out.paste(front.point(lambda v: round(v * 0.6)).convert('RGBA'), (12 * s, s))
    # the elytra (a 10 × 20 × 2 wing at 22, 0): the middle of the scene on both of its faces, the frame's colour on its edges
    out.paste(edge, (22 * s, 0, 46 * s, 22 * s))
    cut = pic.shape[1] // W
    wing = Image.fromarray(bordered(cid, small(pic[:, cut:-cut], 10 * s, 20 * s), s, 20), 'RGB').convert('RGBA')
    out.paste(wing, (24 * s, 2 * s))
    out.paste(wing, (36 * s, 2 * s))
    return out


def strip(cid, s=None):
    """A still cape: one layout of 512 × 256; a moving one: FRAMES layouts of that size, one under the other."""
    if cid in STILL:
        return sheet(cid, 0.0, s)
    s = s or MOVE_S
    out = Image.new('RGBA', (64 * s, 32 * s * FRAMES), (0, 0, 0, 0))
    for f in range(FRAMES):
        out.paste(sheet(cid, f / FRAMES, s), (0, 32 * s * f))
    scene.cache_clear()
    return out


def save_palette(im, path):
    """Saved with 255 colours and one see-through one. The colours are chosen so that a small red stone keeps its red: how often
    a colour is there counts only a little."""
    a = np.asarray(im.convert('RGBA'))
    seen = a[..., 3] > 127
    c = a[..., :3][seen].astype(np.int64)
    key = (c[:, 0] >> 2) << 12 | (c[:, 1] >> 2) << 6 | c[:, 2] >> 2
    n = np.bincount(key, minlength=1 << 18)
    used = np.nonzero(n)[0]
    mean = np.stack([np.bincount(key, c[:, i], 1 << 18)[used] / n[used] for i in range(3)], -1)
    w = n[used] ** 0.55
    many = np.repeat(mean.round().astype(np.uint8), np.maximum(1, (w / w.sum() * 60000)).astype(int), 0)
    first = Image.fromarray(many[None], 'RGB').quantize(255, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    pal = np.array(first.getpalette()[:765], float).reshape(-1, 3)
    eye = np.sqrt([0.30, 0.50, 0.20])                                          # how much the eye sees of each channel
    for _ in range(7):
        near = np.concatenate([(((part[:, None] - pal[None]) * eye) ** 2).sum(-1).argmin(1) for part in np.array_split(mean, len(mean) // 4096 + 1)])
        t = np.bincount(near, w, len(pal))
        for i in range(3):
            pal[:, i] = np.where(t > 0, np.bincount(near, w * mean[:, i], len(pal)) / np.maximum(t, 1e-9), pal[:, i])
    of = np.zeros(1 << 18, np.uint8)
    of[used] = near
    out = np.full(seen.shape, 255, np.uint8)
    out[seen] = of[key]
    p = Image.fromarray(out, 'P')
    flat = pal.round().astype(int).ravel().tolist()
    p.putpalette(flat + [0] * (768 - len(flat)))
    p.save(path, optimize=True, transparency=255)


def main():
    args = sys.argv[1:]
    if not args:
        print(__doc__)
        return
    n = int(args[1]) if len(args) > 1 and args[1].isdigit() else 3
    ids = [a for a in args[1:] if not a.isdigit()] or list(CAPES)
    im = Image.new('RGB', (n * 246, len(ids) * 392), (40, 40, 44))
    for j, c in enumerate(ids):
        for i in range(1 if c in STILL else n):
            im.paste(face(c, i / n).convert('RGB').resize((240, 384), Image.NEAREST), (i * 246 + 3, j * 392 + 4))
    im.save(args[0])


if __name__ == '__main__':
    main()
