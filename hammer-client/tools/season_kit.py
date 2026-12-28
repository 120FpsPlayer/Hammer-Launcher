"""The paint box of the season's things (gen_season.py and its three parts): faces of boxes painted like enamel miniatures –
shapes with a bevel lit from the upper left, metal, leather, cloth, ice, scales, cracks that glow – in the flat colour steps of
pixel art, four texture pixels per model pixel.

    Pic(w, h, k)      a picture w × h model pixels big, k texture pixels each; `wrap`: its left and right edges meet (a ring
                      round a body, an arm, a leg). Masks (poly, ell, line …) are true/false per texture pixel, made from
                      shapes given in model pixels; `relief` paints a mask as something raised; `light` paints what glows –
                      on the picture and on its `lit` twin, which is drawn once more at full brightness.
    ramp('#..', …)    a material: its colours from the darkest to the brightest.
    ring / limb       the four sides of a body part as one picture: right, front, left, back – so a belt goes all the way round.
"""
import math

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi

SS = 4
BAYER = np.array([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]) / 16 - 0.47


def hexc(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], float)


def ramp(*cols):
    return np.array([hexc(c) if isinstance(c, str) else np.array(c, float) for c in cols])


def blend(a, b, t):
    """Two materials mixed (as long as the longer one)."""
    n = max(len(a), len(b))
    pick = lambda r: np.array([np.interp(np.linspace(0, len(r) - 1, n), range(len(r)), r[:, c]) for c in range(3)]).T  # noqa: E731
    return pick(a) * (1 - t) + pick(b) * t


def smooth(v):
    v = np.clip(v, 0, 1)
    return v * v * (3 - 2 * v)


def bez(p0, p1, p2, p3=None, n=16):
    out = []
    for i in range(n + 1):
        t = i / n
        if p3 is None:
            out.append(tuple((1 - t) ** 2 * p0[c] + 2 * t * (1 - t) * p1[c] + t * t * p2[c] for c in (0, 1)))
        else:
            out.append(tuple((1 - t) ** 3 * p0[c] + 3 * t * (1 - t) ** 2 * p1[c] + 3 * t * t * (1 - t) * p2[c] + t ** 3 * p3[c] for c in (0, 1)))
    return out


def spline(pts, closed=False, n=10):
    m, out = len(pts), []
    for i in range(m if closed else m - 1):
        p0 = pts[(i - 1) % m] if closed or i > 0 else pts[0]
        p1, p2 = pts[i], pts[(i + 1) % m]
        p3 = pts[(i + 2) % m] if closed or i + 2 < m else pts[-1]
        for s in range(n):
            t = s / n
            out.append(tuple(0.5 * (2 * p1[c] + (p2[c] - p0[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t * t + (3 * p1[c] - p0[c] - 3 * p2[c] + p3[c]) * t ** 3) for c in (0, 1)))
    if not closed:
        out.append(tuple(pts[-1]))
    return out


def star_pts(cx, cy, r, r2, n, a0=-math.pi / 2):
    return [(cx + math.cos(a0 + i * math.pi / n) * (r if i % 2 == 0 else r2), cy + math.sin(a0 + i * math.pi / n) * (r if i % 2 == 0 else r2)) for i in range(2 * n)]


def heart_pts(cx, cy, s, n=40):
    """A heart `s` wide with its middle at (cx, cy)."""
    out = []
    for i in range(n):
        t = i * math.tau / n
        out.append((cx + s / 34 * 16 * math.sin(t) ** 3, cy - s / 34 * (13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t) + 2.4)))
    return out


def turn(pts, deg, cx=0.0, cy=0.0, dx=0.0, dy=0.0, s=1.0):
    c, q = math.cos(math.radians(deg)) * s, math.sin(math.radians(deg)) * s
    return [(cx + (x - cx) * c - (y - cy) * q + dx, cy + (x - cx) * q + (y - cy) * c + dy) for x, y in pts]


class Pic:
    #: how a shadow colours: each channel's exponent (a season's own – a warm one keeps gold from going green, a cold one ice from going grey)
    tint = (1.0, 1.0, 1.0)

    def __init__(self, w, h, k=4, wrap=False, seed=0):
        self.w, self.h, self.k, self.wrap, self.seed = w, h, k, wrap, seed
        self.W, self.H = max(1, round(w * k)), max(1, round(h * k))
        yy, xx = np.mgrid[0:self.H, 0:self.W]
        self.x, self.y = (xx + 0.5) / k, (yy + 0.5) / k
        self.dither = np.tile(BAYER, (self.H // 4 + 1, self.W // 4 + 1))[:self.H, :self.W]
        self.rgb = np.zeros((self.H, self.W, 3))
        self.a = np.zeros((self.H, self.W))
        self.g = np.zeros((self.H, self.W, 4))  # what glows (rgb, alpha 0…255)

    # ── masks ──
    def _draw(self, fn):
        s = self.k * SS
        im = Image.new('L', (self.W * SS, self.H * SS), 0)
        d = ImageDraw.Draw(im)
        for off in ((-self.w, 0, self.w) if self.wrap else (0,)):
            fn(d, lambda x, y, off=off: ((x + off) * s, y * s), s)
        a = np.asarray(im, float).reshape(self.H, SS, self.W, SS).mean((1, 3)) / 255
        return a >= 0.5

    def poly(self, *shapes):
        """One shape or several (a point list each)."""
        shapes = [shapes[0]] if len(shapes) == 1 else shapes

        def go(d, at, s):
            for pts in shapes:
                d.polygon([at(*p) for p in pts], fill=255)
        return self._draw(go)

    def line(self, pts, w0, w1=None):
        """A line w0 wide at its start, w1 at its end (round ends)."""
        w1 = w0 if w1 is None else w1
        dense = []
        for a, b in zip(pts, pts[1:]):
            n = max(1, int(math.hypot(b[0] - a[0], b[1] - a[1]) * self.k * 2))
            dense += [(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n) for i in range(n)]
        dense.append(pts[-1])

        def go(d, at, s):
            for i, p in enumerate(dense):
                r = (w0 + (w1 - w0) * i / max(1, len(dense) - 1)) / 2 * s
                x, y = at(*p)
                d.ellipse((x - r, y - r, x + r, y + r), fill=255)
        return self._draw(go)

    def ell(self, cx, cy, rx, ry=None, deg=0):
        ry = rx if ry is None else ry
        return self.poly(turn([(cx + math.cos(i * math.tau / 48) * rx, cy + math.sin(i * math.tau / 48) * ry) for i in range(48)], deg, cx, cy))

    def rect(self, x0, y0, x1, y1):
        m = (self.x > x0) & (self.x < x1) & (self.y > y0) & (self.y < y1)
        if self.wrap:
            m |= (self.x - self.w > x0) & (self.x - self.w < x1) & (self.y > y0) & (self.y < y1)
            m |= (self.x + self.w > x0) & (self.x + self.w < x1) & (self.y > y0) & (self.y < y1)
        return m

    @property
    def all(self):
        return np.ones((self.H, self.W), bool)

    def inside(self, m):
        """How deep in the mask a pixel lies, in model pixels (0 outside); the picture's own edges do not count as edges."""
        p = 8
        q = np.pad(m, ((p, p), (0, 0)), mode='edge')
        q = np.pad(q, ((0, 0), (p, p)), mode='wrap' if self.wrap else 'edge')
        return ndi.distance_transform_edt(q)[p:-p, p:-p] / self.k

    def grow(self, m, px=1):
        q = np.pad(m, px + 1, mode='constant')
        if self.wrap:
            q = np.pad(np.pad(m, ((0, 0), (px + 1, px + 1)), mode='wrap'), ((px + 1, px + 1), (0, 0)))
        return ndi.distance_transform_edt(~q)[px + 1:-px - 1, px + 1:-px - 1] <= px + 0.01 if q.any() else m.copy()

    def shrink(self, m, px=1):
        return self.inside(m) * self.k > px + 0.01

    def edge(self, m, px=1):
        return m & ~self.shrink(m, px)

    def shift(self, m, dx, dy):
        out = np.roll(m, dx, 1)
        if not self.wrap:
            if dx > 0:
                out[:, :dx] = 0
            elif dx < 0:
                out[:, dx:] = 0
        out = np.roll(out, dy, 0)
        if dy > 0:
            out[:dy] = 0
        elif dy < 0:
            out[dy:] = 0
        return out

    # ── fields 0…1 ──
    def noise(self, cell=2.0, seed=0, octaves=2, sx=1.0, sy=1.0, dx=0.0, dy=0.0):
        """Soft noise, `cell` model pixels a lump; sx / sy stretch it; dx / dy move it (whole periods close a loop)."""
        out, amp, total = np.zeros((self.H, self.W)), 1.0, 0.0
        for o in range(octaves):
            c = cell / 2 ** o
            nx = max(1, round(self.w / (c * sx))) if self.wrap else 31
            ny = 32
            r = np.random.RandomState((self.seed * 7919 + seed * 131 + o * 17) % (2 ** 31)).uniform(0, 1, (ny, nx))
            fx = self.x / self.w * nx if self.wrap else self.x / (c * sx)
            fx = fx + dx * nx if self.wrap else fx + dx
            fy = self.y / (c * sy) + dy * ny
            ix, iy = np.floor(fx).astype(int), np.floor(fy).astype(int)
            tx, ty = smooth(fx - ix), smooth(fy - iy)
            v = lambda j, i: r[(iy + j) % ny, (ix + i) % nx]  # noqa: E731
            out += amp * ((v(0, 0) * (1 - tx) + v(0, 1) * tx) * (1 - ty) + (v(1, 0) * (1 - tx) + v(1, 1) * tx) * ty)
            total += amp
            amp *= 0.5
        return np.clip((out / total - 0.5) * 1.5 + 0.5, 0, 1)

    def grain(self, seed=0):
        return np.random.RandomState((self.seed * 977 + seed) % (2 ** 31)).uniform(0, 1, (self.H, self.W))

    def cells(self, n, seed=0, sx=1.0, sy=1.0):
        """Broken into n pieces: (which piece, how far from its edge in model pixels, each pixel's piece's own number 0…1)."""
        n = max(3, n)
        r = np.random.RandomState((self.seed * 331 + seed) % (2 ** 31))
        px, py = r.uniform(0, self.w, n), r.uniform(0, self.h, n)
        ids = np.arange(n)
        if self.wrap:
            px, py, ids = np.concatenate([px - self.w, px, px + self.w]), np.tile(py, 3), np.tile(ids, 3)
        d = np.hypot((self.x[..., None] - px) / sx, (self.y[..., None] - py) / sy)
        o = np.argsort(d, -1)[..., :3]
        near = np.take_along_axis(d, o, -1)
        a, b = o[..., 0], o[..., 1]
        apart = np.hypot((px[a] - px[b]) / sx, (py[a] - py[b]) / sy)
        e = (near[..., 1] ** 2 - near[..., 0] ** 2) / np.maximum(2 * apart, 0.01)
        a2 = o[..., 2]
        apart2 = np.hypot((px[a] - px[a2]) / sx, (py[a] - py[a2]) / sy)
        e = np.minimum(e, (near[..., 2] ** 2 - near[..., 0] ** 2) / np.maximum(2 * apart2, 0.01))
        return ids[a], e, r.uniform(0, 1, n)[ids[a]]

    # ── paint ──
    def _over(self, m, col, alpha=1.0):
        al = np.where(m, alpha, 0.0)
        out = al + self.a * (1 - al)
        self.rgb = np.where((out > 0)[..., None], (col * al[..., None] + self.rgb * (self.a * (1 - al))[..., None]) / np.maximum(out, 1e-6)[..., None], self.rgb)
        self.a = out

    def put(self, m, col, alpha=1.0):
        col = hexc(col) if isinstance(col, str) else np.asarray(col, float)
        self._over(m, np.broadcast_to(col, self.rgb.shape), alpha)
        self.g[m, 3] *= 1 - (alpha if np.isscalar(alpha) else 1)
        return self

    def colours(self, mat, v, dither=0.55):
        n = len(mat)
        i = np.clip(np.floor(np.clip(v, 0, 0.9999) * n + self.dither * dither), 0, n - 1).astype(int)
        return mat[i]

    def fill(self, m, mat, v=0.5, dither=0.55, alpha=1.0):
        v = np.broadcast_to(np.asarray(v, float), (self.H, self.W))
        self._over(m, self.colours(mat, v, dither), alpha)
        self.g[m, 3] = 0
        return self

    def shade(self, m, f):
        """Darker (f < 1) or lighter (f > 1: towards white); m may be a soft mask 0…1."""
        m = np.asarray(m, float)[..., None]
        self.rgb = self.rgb * (1 - m) + (self.rgb * np.array([f ** e for e in self.tint]) if f <= 1 else self.rgb + (255 - self.rgb) * (f - 1)) * m
        return self

    def relief(self, m, mat, v=0.52, bevel=0.6, amp=0.42, tex=0.0, line=0.0, drop=0.5, slope=0.0, dither=0.55, light=(-0.55, -0.84), round_=1.0):
        """A raised piece: its edge towards the light bright, the other one dark, a shadow under it. bevel: how wide its edge
        is; tex: added to the light (a field −…+); line: how dark its outline is (0 none, 1 the darkest colour);
        slope: lighter above, darker below."""
        if drop:
            sh = self.shift(m, 1, 1) & ~m
            self.shade(sh & (self.a > 0), 1 - drop)
        d = self.inside(m)
        hgt = np.sin(np.clip(d / max(bevel, 1e-3), 0, 1) * math.pi / 2) ** round_ * bevel
        p = 2
        q = np.pad(np.pad(hgt, ((p, p), (0, 0)), mode='edge'), ((0, 0), (p, p)), mode='wrap' if self.wrap else 'edge')
        gy, gx = np.gradient(ndi.gaussian_filter(q, 0.55), 1 / self.k)
        gy, gx = gy[p:-p, p:-p], gx[p:-p, p:-p]
        lit = (gx * light[0] + gy * light[1])
        val = v + amp * lit + tex + slope * (0.5 - (self.y - self.y[m].min()) / max(0.01, self.y[m].max() - self.y[m].min()) if m.any() else 0)
        self.fill(m, mat, val, dither)
        if line:
            e = self.edge(m)
            self._over(e, mat[0] * 0.6, line)
        return self

    def light(self, m, mat, v=0.6, alpha=1.0, dither=0.4, halo=0.0, halo_col=None):
        """What glows: on the picture and on its lit twin; halo: a soft light on what is round it (0…1)."""
        if halo:
            c = halo_col if halo_col is not None else mat[len(mat) // 2]
            c = hexc(c) if isinstance(c, str) else np.asarray(c, float)
            pad = 6
            q = np.pad(m.astype(float), ((pad, pad), (0, 0)))
            q = np.pad(q, ((0, 0), (pad, pad)), mode='wrap' if self.wrap else 'constant')
            f = np.clip(ndi.gaussian_filter(q, 1.4)[pad:-pad, pad:-pad] * 2.2, 0, 1) * halo * (self.a > 0) * ~m
            self.rgb = 255 - (255 - self.rgb) * (1 - f[..., None] * c / 255)
        v = np.broadcast_to(np.asarray(v, float), (self.H, self.W))
        c = self.colours(mat, v, dither)
        self._over(m, c, alpha)
        self.g[m, :3] = c[m]
        self.g[m, 3] = (alpha if np.isscalar(alpha) else np.asarray(alpha)[m]) * 255
        return self

    def cut(self, m):
        self.a[m] = 0
        self.g[m] = 0
        return self

    def rows(self, rows, x, y, legend, glow=''):
        """A little picture, a letter a texture pixel, its corner at (x, y) in texture pixels; letters in `glow` shine."""
        for j, row in enumerate(rows):
            for i, ch in enumerate(row):
                if ch == '.':
                    continue
                xx, yy = x + i, y + j
                if self.wrap:
                    xx %= self.W
                if 0 <= xx < self.W and 0 <= yy < self.H:
                    c = hexc(legend[ch]) if isinstance(legend[ch], str) else legend[ch]
                    self.rgb[yy, xx], self.a[yy, xx] = c, 1
                    self.g[yy, xx] = (*c, 255) if ch in glow else 0
        return self

    def over(self, other, x=0, y=0):
        """Another picture laid on this one, its corner at (x, y) in texture pixels."""
        x, y = round(x), round(y)
        for yy in range(max(0, -y), min(other.H, self.H - y)):
            xs = np.arange(max(0, -x), min(other.W, self.W - x))
            m = other.a[yy, xs] > 0
            self.rgb[y + yy, x + xs[m]] = other.rgb[yy, xs[m]]
            self.a[y + yy, x + xs[m]] = np.maximum(self.a[y + yy, x + xs[m]], other.a[yy, xs[m]])
            self.g[y + yy, x + xs[m]] = other.g[yy, xs[m]]
        return self

    def flip(self):
        out = Pic(self.w, self.h, self.k, self.wrap, self.seed)
        out.rgb, out.a, out.g = self.rgb[:, ::-1].copy(), self.a[:, ::-1].copy(), self.g[:, ::-1].copy()
        return out

    def crop(self, x0, x1):
        """The part between two model pixels, as a picture of its own."""
        out = Pic(x1 - x0, self.h, self.k, False, self.seed)
        a, b = round(x0 * self.k), round(x0 * self.k) + out.W
        out.rgb, out.a, out.g = self.rgb[:, a:b].copy(), self.a[:, a:b].copy(), self.g[:, a:b].copy()
        return out

    def array(self):
        return np.dstack([np.clip(self.rgb, 0, 255), np.clip(self.a, 0, 1) * 255]).round().astype(np.uint8)

    def glow_array(self):
        g = self.g.copy()
        return np.clip(g, 0, 255).round().astype(np.uint8)


# ───────────────────────────── the six faces of a box on its texture ─────────────────────────────
ORDER = ('right', 'front', 'left', 'back')


def rects(area, k):
    """name → (x0, y0, w, h) in texture pixels – the same places as gen_cosmetics.faces."""
    u, v = area['uv']
    w, h, d = area['size']
    out = {}
    for name, (x, y, ww, hh) in {
        'top': (d, 0, w, d), 'bottom': (d + w, 0, w, d), 'right': (0, d, d, h), 'front': (d, d, w, h), 'left': (d + w, d, d, h), 'back': (2 * d + w, d, w, h)}.items():
        x0, y0 = round(u + x * k), round(v + y * k)
        out[name] = (x0, y0, round(u + (x + ww) * k) - x0, round(v + (y + hh) * k) - y0)
    return out


def paste(sheet, area, k, faces, glow=False):
    """faces: name → Pic (or 'ring' → one picture round the four sides, 'all' → for every face that has none)."""
    where = rects(area, k)
    todo = dict(faces)
    if 'ring' in todo:
        r = todo.pop('ring')
        x = 0
        w, h, d = area['size']
        for name, ww in zip(ORDER, (d, w, d, w)):
            todo.setdefault(name, r.crop(x, x + ww) if ww else None)
            x += ww
    for name, (x0, y0, ww, hh) in where.items():
        p = todo.get(name, todo.get('all'))
        if callable(p):
            p = p(ww / k, hh / k, name) if ww and hh else None
        if p is None or not ww or not hh:
            continue
        a = p.glow_array() if glow else p.array()
        a = a[:hh, :ww]
        sheet[y0:y0 + a.shape[0], x0:x0 + a.shape[1]] = a


def limb_left(ring, wide, deep):
    """The other arm / leg of a ring painted for the right one: mirrored, so the outer side stays outside."""
    r, f, l, b = ring.crop(0, deep), ring.crop(deep, deep + wide), ring.crop(deep + wide, 2 * deep + wide), ring.crop(2 * deep + wide, 2 * deep + 2 * wide)
    out = Pic(ring.w, ring.h, ring.k, True, ring.seed)
    x = 0
    for part in (l.flip(), f.flip(), r.flip(), b.flip()):
        out.rgb[:, x:x + part.W], out.a[:, x:x + part.W], out.g[:, x:x + part.W] = part.rgb, part.a, part.g
        x += part.W
    return out


def slim(ring, wide=4, deep=4):
    """A ring for a wide arm cut down to a slim one (3 wide): one model pixel out of the middle of its front and back."""
    keep = [(0, deep), (deep, deep + 1.5), (deep + 2.5, deep + wide), (deep + wide, 2 * deep + wide), (2 * deep + wide, 2 * deep + wide + 1.5), (2 * deep + wide + 2.5, 2 * deep + 2 * wide)]
    parts = [ring.crop(a, b) for a, b in keep]
    out = Pic(ring.w - 2, ring.h, ring.k, True, ring.seed)
    x = 0
    for p in parts:
        out.rgb[:, x:x + p.W], out.a[:, x:x + p.W], out.g[:, x:x + p.W] = p.rgb, p.a, p.g
        x += p.W
    return out


# ───────────────────────────── ready materials for small boxes ─────────────────────────────
FACE_LIGHT = {'top': 0.16, 'front': 0.04, 'back': 0.0, 'right': -0.05, 'left': -0.05, 'bottom': -0.22}


def plate(mat, bevel=0.45, v=0.5, tex=0.10, seed=1, k=4, amp=0.42, cell=1.2, line=0.0, sy=1.0, then=None):
    """A box of one material, every face with a lit edge. then(pic, face): what is painted on it after."""
    def face(w, h, name):
        p = Pic(w, h, k, seed=seed)
        f = np.zeros((p.H + 2, p.W + 2), bool)
        f[1:-1, 1:-1] = True
        d = ndi.distance_transform_edt(f)[1:-1, 1:-1] / k
        b = min(bevel, w / 2, h / 2)
        hgt = np.sin(np.clip(d / max(b, 1e-3), 0, 1) * math.pi / 2) * b
        gy, gx = np.gradient(np.pad(hgt, 1), 1 / k)
        lit = gx[1:-1, 1:-1] * -0.55 + gy[1:-1, 1:-1] * -0.84
        n = p.noise(cell, seed + len(name), 2, sy=sy) - 0.5
        p.fill(p.all, mat, v + FACE_LIGHT[name] + amp * lit + tex * n * 2)
        if line:
            p._over(p.edge_all(), mat[0] * 0.6, line)
        if then:
            then(p, name)
        return p
    return face


def edge_all(self):
    m = np.zeros((self.H, self.W), bool)
    m[0], m[-1], m[:, 0], m[:, -1] = True, True, True, True
    return m


Pic.edge_all = edge_all


def glowing(mat, k=4, v=0.62, seed=3, t=0.0, core=True):
    """A box that shines: hot in the middle of every face."""
    def face(w, h, name):
        p = Pic(w, h, k, seed=seed)
        r = np.hypot((p.x / w - 0.5) * 1.5, (p.y / h - 0.5) * 1.5) if core else 0
        p.light(p.all, mat, v + 0.3 - 0.5 * r + 0.25 * (p.noise(1.0, seed, 2, dy=t) - 0.5))
        return p
    return face


def scaled_edges(p, mat, m, w=1):
    p.fill(p.edge(m, w), mat, 0.8)


# ───────────────────────────── feathers, shards, flames – what several things share ─────────────────────────────
def along(p, m, spine):
    """For the pixels of a mask: how far along a line (0…1), how far beside it (model pixels, signed), as whole pictures."""
    s, d = np.zeros((p.H, p.W)), np.zeros((p.H, p.W))
    pts = np.array(spine, float)
    seg = np.hypot(*(np.diff(pts, axis=0).T))
    pos = np.concatenate([[0], np.cumsum(seg)])
    n = max(24, int(pos[-1] * p.k))
    q = np.linspace(0, pos[-1], n)
    dense = np.stack([np.interp(q, pos, pts[:, c]) for c in (0, 1)], 1)
    tang = np.gradient(dense, axis=0)
    tang /= np.maximum(np.hypot(tang[:, 0], tang[:, 1]), 1e-9)[:, None]
    ys, xs = np.nonzero(m)
    if not len(ys):
        return s, d, pos[-1]
    X = np.stack([p.x[ys, xs], p.y[ys, xs]], 1)
    dist = ((X[:, None] - dense[None]) ** 2).sum(-1)
    i = dist.argmin(1)
    v = X - dense[i]
    s[ys, xs] = i / (n - 1)
    d[ys, xs] = tang[i, 0] * v[:, 1] - tang[i, 1] * v[:, 0]
    return s, d, pos[-1]


def feather_shape(base, tip, width, bend=0.0, blunt=0.0, fork=0.0):
    """The outline and the shaft of a feather: narrow at its base, widest past the middle, pointed (or blunt)."""
    bx, by = base
    tx, ty = tip
    ln = math.hypot(tx - bx, ty - by) or 1
    nx, ny = -(ty - by) / ln, (tx - bx) / ln
    mid = ((bx + tx) / 2 + nx * bend * ln, (by + ty) / 2 + ny * bend * ln)
    spine = bez(base, mid, tip, n=20)
    left, right = [], []
    for i, (x, y) in enumerate(spine):
        s = i / 20
        a, b = spine[max(0, i - 1)], spine[min(20, i + 1)]
        l2 = math.hypot(b[0] - a[0], b[1] - a[1]) or 1
        ox, oy = -(b[1] - a[1]) / l2, (b[0] - a[0]) / l2
        w = width / 2 * (0.42 + 0.58 * math.sin(min(1, s * 1.25) * math.pi / 2)) * (1 if s < 0.62 else math.cos((s - 0.62) / 0.38 * math.pi / 2 * (1 - blunt * 0.6)) ** 0.75)
        left.append((x + ox * w, y + oy * w))
        right.append((x - ox * w, y - oy * w))
    return left + right[::-1], spine


def feather(p, base, tip, width, mat, bend=0.0, v0=0.85, v1=0.25, line=0.75, shaft=None, lit=None, t=0.0, phase=0.0, drop=0.5, barbs=0.13, blunt=0.0, tipglow=None):
    """One feather of a wing: its colour runs through the material from v0 at the base to v1 at the tip, with barbs, a shaft, a
    dark outline and the shadow it throws. shaft / lit: the colour of the shaft; lit = a material that runs along it (t: when)."""
    pts, spine = feather_shape(base, tip, width, bend, blunt)
    m = p.poly(pts)
    if drop:
        p.shade((p.shift(m, 1, 1) | p.shift(m, 0, 1)) & ~m & (p.a > 0), 1 - drop)
    s, d, ln = along(p, m, spine)
    half = width / 2
    v = v0 + (v1 - v0) * s + np.where(d > 0, -0.10, 0.06) - 0.16 * (np.abs(d) / max(half, 0.1)) ** 2
    v = v + np.where(((s * ln * 1.15 + np.abs(d) * 0.9) % 1.15) < 0.36, -barbs, barbs * 0.4)
    p.fill(m, mat, v, 0.45)
    if line:
        p._over(p.edge(m), mat[0] * 0.55, line)
    sh = m & (np.abs(d) < 0.5 / p.k * 1.3) & (s < 0.86)
    if lit is not None:
        run = 0.5 + 0.5 * np.sin(math.tau * (t - s * 0.9 + phase))
        p.light(sh, lit, 0.35 + 0.6 * run)
        if tipglow:
            e = p.edge(m) & (s > 1 - tipglow)
            p.light(e, lit, 0.25 + 0.65 * run * smooth((s - 1 + tipglow) / tipglow))
    elif shaft is not None:
        p.put(sh, shaft, 0.75)
    return m


def shard(p, pts, mat, axis, v=0.55, line=0.8, drop=0.45, lit=0.32, core=None, alpha=1.0):
    """A cut crystal: a ridge along `axis` ((x, y), (x, y)), one side bright, one dark, bright edges, a streak of light."""
    m = p.poly(pts)
    if drop:
        p.shade(p.shift(m, 1, 1) & ~m & (p.a > 0), 1 - drop)
    (ax, ay), (bx, by) = axis
    ln = math.hypot(bx - ax, by - ay) or 1
    d = ((bx - ax) * (p.y - ay) - (by - ay) * (p.x - ax)) / ln
    s = ((bx - ax) * (p.x - ax) + (by - ay) * (p.y - ay)) / ln ** 2
    way = -((by - ay) / ln * 0.55 * -1 + (bx - ax) / ln * -0.84)
    side = np.where(d * (1 if way > 0 else -1) > 0, 1, -1)
    val = v - side * lit * 0.62 + 0.20 * (1 - s) + 0.10 * np.sin(s * 9 + d * 2.6)
    p.fill(m, mat, val, 0.35, alpha)
    r = m & (np.abs(d) < 0.7 / p.k)
    p.fill(r, mat, 0.97, 0)
    e = p.edge(m)
    p.fill(e, mat, np.where(side < 0, 0.95, 0.14), 0, 1.0)
    if line:
        p._over(e & (side > 0), mat[0] * 0.7, line)
    if core is not None:
        c = m & (np.abs(d) < 1.6 / p.k) & (s > 0.08) & (s < 0.7)
        p.light(c, core, 0.95 - s * 0.7)
    return m


def cracks(p, m, n, seed, mat, t=0.0, width=0.28, halo=0.55, dark=None, sx=1.0, sy=1.0, only=None, base=0.55):
    """Glowing cracks through a mask: between the pieces it is broken into; the light in them runs (t)."""
    ids, e, own = p.cells(n, seed, sx, sy)
    c = m & (e < width)
    if only is not None:
        c &= only
    if dark is not None:
        p._over(m & (e < width * 2.2) & ~c, hexc(dark) if isinstance(dark, str) else dark, 0.6)
    pulse = 0.5 + 0.5 * np.sin(math.tau * (t + p.noise(4, seed + 5, 1) * 1.6))
    p.light(c, mat, base * 0.6 + 0.62 * pulse - e / max(width, 0.01) * 0.12, halo=halo)
    return ids, e, own


def star_pic(p, cx, cy, r, mat, thin=0.16, soft=True):
    """A four-pointed star of light."""
    x, y = p.x - cx, p.y - cy
    d = np.hypot(x, y) / r
    v = np.clip(1.15 - d * 2.6, 0, 1) + np.clip(1 - np.abs(x) / (thin * r) * 0.9 - np.abs(y) / r, 0, 1) + np.clip(1 - np.abs(y) / (thin * r) * 0.9 - np.abs(x) / r, 0, 1)
    al = np.clip(v * 1.4, 0, 1)
    m = al > 0.06
    p.light(m, mat, np.clip(0.3 + v * 0.8, 0, 1), alpha=al)
    return p


def flame_pic(p, mat, seed=0, t=0.0, lean=0.0, w=0.86):
    """A tongue of fire that fills the picture: hot at the foot, torn at the top."""
    u, v = p.x / p.w - 0.5, 1 - p.y / p.h
    sway = (0.13 * np.sin(math.tau * (v * 1.1 - t) + seed) + 0.06 * np.sin(math.tau * (v * 2.3 - 2 * t) + seed * 2.1)) * v ** 0.8 + lean * v
    half = w / 2 * np.where(v < 0.3, 0.68 + 1.07 * v, 1.0) * np.clip(1.03 - np.clip(v - 0.14, 0, 1) ** 1.2 * 1.24, 0, 1)
    deep = 1 - np.abs(u - sway) / np.maximum(half, 1e-3)
    n = p.noise(p.w / 3.2, seed + 3, 2, sy=1.6, dy=t)
    deep = deep - (1 - n) * 0.34 * v
    m = deep > 0
    p.light(m, mat, np.clip(deep * (1.12 - 0.55 * v) + 0.12, 0, 0.999), alpha=np.clip(0.55 + deep * 2.4, 0, 1))
    return p


def gem_pic(p, m, mat, v=0.5, lit=False, halo=0.0):
    """A cut stone: facets, a bright upper left, a sparkle."""
    cx, cy = p.x[m].mean() if m.any() else 0, p.y[m].mean() if m.any() else 0
    ang = np.arctan2(p.y - cy, p.x - cx)
    f = np.round(ang / (math.pi / 4)).astype(int) % 8
    catch = np.array([0.30, 0.16, 0.24, 0.46, 0.74, 0.98, 0.84, 0.52])[f]
    d = p.inside(m)
    deep = np.clip(d / max(d.max(), 1e-3), 0, 1)
    val = np.where(deep > 0.52, 0.62 + 0.3 * catch, catch * 0.85) + (v - 0.5)
    if lit:
        p.light(m, mat, val, halo=halo)
    else:
        p.fill(m, mat, val, 0.3)
    e = p.edge(m)
    p.fill(e, mat, np.where(catch > 0.6, 0.9, 0.04), 0) if not lit else p.light(e, mat, np.where(catch > 0.6, 0.98, 0.12), dither=0)
    return p


# ───────────────────────────── stuffs several seasons wear ─────────────────────────────
def cloth(p, m, mat, v=0.5, seed=0, twill=0.10, folds=0.24):
    """Woven stuff with soft folds."""
    ix, iy = np.floor(p.x * p.k).astype(int), np.floor(p.y * p.k).astype(int)
    weave = np.where((ix + iy) % 4 < 2, twill, -twill) * 0.5
    f = p.noise(3.2, seed, 2, sy=2.6) - 0.5
    p.fill(m, mat, v + weave + f * folds * 2 - 0.12 * (p.y / p.h - 0.4), 0.4)


def hide(p, m, mat, v=0.5, seed=0, bevel=0.45, line=0.6, **kw):
    """Leather: a raised piece with a grain and worn edges."""
    n = (p.noise(1.1, seed + 3, 3) - 0.5) * 0.36 + (p.grain(seed) - 0.5) * 0.07
    p.relief(m, mat, v, bevel, tex=n, line=line, **kw)


def fur(p, m, mat, v=0.6, seed=0, size=1.5, long=1.7):
    """Fur: rows of pointed tufts lying one over the other like tiles, light at their tips, a shadow under each."""
    soft_ = p.noise(3.4, seed + 1, 2) - 0.5
    bend = (p.noise(2.2, seed, 1) - 0.5) * 0.9
    yy = p.y / long + bend * 0.35 + 7
    val = np.full((p.H, p.W), v - 0.26)
    # from the lowest row up: a tuft hangs over the row under it
    row = np.floor(yy).astype(int)
    for back in (0, 1):
        r = row - back
        r_ = np.random.RandomState(seed * 131 + 5).uniform(0, 1, 64)[r % 64]
        u = (p.x / size + 0.5 * (r % 2) + r_ * 0.45 + bend * 0.4) % 1
        tooth = np.abs(u - 0.5) * 2
        deep = yy - r                       # 0 at the tuft's root … 1 at the row's end; hangs over by up to 0.62
        edge_ = 1.0 + 0.62 * (1 - tooth ** 1.3)
        here = deep < edge_
        lit_ = v - 0.13 + 0.26 * np.clip(deep / edge_, 0, 1) ** 1.4 + (0.05 if back else 0) + np.where(u < 0.5, 0.05, -0.05)
        val = np.where(here if back == 1 else here & (val < v - 0.2), lit_, val)
    p.fill(m, mat, val + soft_ * 0.16, 0.3)


def stitches(p, pts, col, gap=0.75, size=0.42):
    """Thread along a line."""
    for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
        n = max(1, int(math.hypot(x1 - x0, y1 - y0) / gap))
        for i in range(n):
            a, b = i / n, (i + size / gap) / n
            p.put(p.line([(x0 + (x1 - x0) * a, y0 + (y1 - y0) * a), (x0 + (x1 - x0) * b, y0 + (y1 - y0) * b)], 0.27), col)


def rivets(p, spots, mat, r=0.36):
    for x, y in spots:
        p.relief(p.ell(x, y, r), mat, 0.62, r, amp=0.5, line=0.0, drop=0.55)


def embers(p, m, n, seed, mat, t=0.0, halo=0.5):
    """Points of light strewn over something, each breathing by itself."""
    r = np.random.RandomState(seed)
    ys, xs = np.nonzero(m)
    for i in range(n if len(ys) else 0):
        j = r.randint(len(ys))
        q = np.zeros_like(m)
        q[ys[j], xs[j]] = True
        p.light(q, mat, 0.35 + 0.6 * (0.5 + 0.5 * math.sin(math.tau * (t + r.uniform()))), halo=halo)


def links(p, pts, mat, size=0.62, gap=0.86):
    """A chain: links lying and standing in turn."""
    dense = []
    for a, b in zip(pts, pts[1:]):
        n = max(1, int(math.hypot(b[0] - a[0], b[1] - a[1]) * 12))
        dense += [(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n) for i in range(n)]
    walked, i, last = 0.0, 0, dense[0]
    for x, y in dense:
        walked += math.hypot(x - last[0], y - last[1])
        last = (x, y)
        if walked >= gap or i == 0:
            walked, i = 0.0, i + 1
            if i % 2:
                p.relief(p.ell(x, y, size, size * 0.92) & ~p.ell(x, y, size * 0.38), mat, 0.6, 0.35, line=0.55, drop=0.6)
            else:
                p.relief(p.ell(x, y, size * 0.52), mat, 0.68, 0.3, line=0.5, drop=0.6)


def ring_band(p, c, r0, r1):
    d = np.hypot(p.x - c, p.y - c)
    return (d > r0) & (d < r1)


def frame(p, mat, w=0.45, v=0.58, bevel=0.25, line=0.3, drop=0.4):
    """A raised edge all round a face."""
    p.relief(p.all & ~p.rect(w, w, p.w - w, p.h - w), mat, v, bevel, line=line, drop=drop)
