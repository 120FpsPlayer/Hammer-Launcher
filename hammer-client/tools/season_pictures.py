"""Pictures of the seasons' things for the launcher and the website, all drawn with the things' own models (season_look.py):
    flat(key)          the small flat ones of the tiles and the figure – assets/cosmetics/<file>-front.png / -back.png (gen_cosmetics.py)
    main()             the big ones of the season's page – assets/season/<kind>-<id>.webp, 256 × 256, see-through, a three-quarter view
                       with its light round it (python3 tools/gen_season.py --pictures), and the stills of the entrances
"""
import json
import math
import os

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

import season_kit as K
import season_look as look
from season_kit import ramp

HERE = os.path.dirname(os.path.abspath(__file__))
UI = os.path.join(HERE, '..', '..', 'hammer-launcher', 'src', 'renderer', 'assets')
SIZE = 256
TAU = math.tau


def _season():
    import gen_cosmetics as g
    g.SEASON.load(g)
    return g.SEASON


def box_of(im, least=10):
    a = np.asarray(im.getchannel('A')) > least
    ys, xs = np.nonzero(a)
    return (xs.min(), ys.min(), xs.max() + 1, ys.max() + 1) if len(xs) else (0, 0, im.width, im.height)


# ───────────────────────────── the flat pictures ─────────────────────────────
def flat(entry, tex, view):
    """→ (picture, where it goes on the launcher's figure in skin pixels) – or (None, None) when nothing shows from this side."""
    slot, px = entry['slot'], 8
    yaw = 0 if view == 'front' else 180
    at, pitch, scale, wing = (0, 0, 0), 0, 1.0, None
    if slot == 'pet':
        at = {'walk': (-13, 24, 4), 'fly': (-12.5, -4.5, 2.5)}[entry['move']]
        pitch = 4
    elif slot == 'halo':
        pitch = 16
    elif slot == 'aura':
        pitch = 15
    elif slot == 'wings':
        wing = {**look.WING, **entry['wing'], 'rest': 9}
    e = {**entry, **({'wing': wing} if wing else {})}
    quads = look.quads_of(e, tex, False, 8.0, 0.0, (), 0, None, at, skip=('glint', 'blink'))
    if slot in ('shirt', 'pants', 'shoes', 'hands', 'neck', 'face'):
        # what lies on the far side of the figure is hidden by it
        sgn = -1 if view == 'front' else 1
        quads = [q for q in quads if (q['p'] + (q['e1'] + q['e2']) / 2)[2] * sgn > (0.4 if slot in ('neck', 'face') else -3.2) and not (abs(q['n'][2]) > 0.7 and (q['p'] + (q['e1'] + q['e2']) / 2)[2] * sgn < 0)]
    if slot == 'hat':      # the inside of its far side: the head stands before it
        sgn = -1 if view == 'front' else 1

        def seen(q):
            c = q['p'] + (q['e1'] + q['e2']) / 2
            return not (c[2] * sgn < -3.6 and abs(q['n'][2]) > 0.7 and abs(c[0]) < 5 and -8.8 < c[1] < 1)
        quads = [q for q in quads if seen(q)]
    if not quads:
        return None, None
    im = look.render(quads, (62 * px, 62 * px), yaw, pitch, centre=(0, 8, 0), scale=px, over=2, bloom=0.0 if slot not in ('aura', 'halo') else 0.35, flat=True)
    x0, y0, x1, y1 = box_of(im)
    if x1 - x0 < 4 or y1 - y0 < 4:
        return None, None
    im = im.crop((x0, y0, x1, y1))
    # the picture's middle is the model's (0, 8); the figure's neck is at (8, 8)
    X, Y, W, H = (x0 / px - 31) + 8, (y0 / px - 31) + 16, (x1 - x0) / px, (y1 - y0) / px
    if slot == 'wings':      # wide ones are drawn smaller, or they would leave the figure's picture
        k = min(1.0, 30 / W)
        X, Y, W, H = 8 - W * k / 2, 10.5 + (Y - 10.5) * k, W * k, H * k
        im = im.resize((round(W * px), round(H * px)), Image.LANCZOS)
    elif slot == 'aura':
        k = min(1.0, 30 / W, 41 / H)
        im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
        X, W, H = 8 - W * k / 2, W * k, H * k
        Y = 33.6 - H
    place = {'x': round(float(max(-12, X)), 3), 'y': round(float(max(-12, Y)), 3), 'w': round(float(W), 3), 'h': round(float(H), 3)}
    if slot in ('shirt', 'pants', 'shoes'):
        place['skin'] = True
    if view == 'front' and slot in ('wings', 'back') or slot == 'aura':
        place['under'] = True
    return im, place


def save_png(im, path):
    """As few bytes as it goes without a visible step: a palette of 256 colours with their transparency – every colour as it is
    when there are no more, else the 256 that lie nearest to all of them (weighed by how often they are and how much one sees)."""
    a = np.asarray(im.convert('RGBA')).copy()
    a[a[..., 3] < 6] = 0
    colours, at, n = np.unique(a.reshape(-1, 4), axis=0, return_inverse=True, return_counts=True)
    at = at.reshape(-1)
    if len(colours) > 256:
        seen = colours.astype(np.float32)
        seen[:, :3] *= seen[:, 3:] / 255       # (what is nearly see-through may be off by more)
        weigh = np.sqrt(n.astype(np.float32))
        order = np.lexsort(((seen * (0.3, 0.59, 0.11, 0.8)).sum(1),))
        cut = np.linspace(0, weigh.sum() * 0.99999, 256)
        mid = seen[order[np.searchsorted(np.cumsum(weigh[order]), cut).clip(0, len(order) - 1)]] + np.random.RandomState(1).normal(0, 0.01, (256, 4))
        for _ in range(24):
            near = ((seen[:, None] - mid[None]) ** 2).sum(-1).argmin(1) if len(seen) < 6000 else np.concatenate([((c[:, None] - mid[None]) ** 2).sum(-1).argmin(1) for c in np.array_split(seen, len(seen) // 4000 + 1)])
            w = np.bincount(near, weigh, 256)
            for c in range(4):
                mid[:, c] = np.where(w > 0, np.bincount(near, weigh * seen[:, c], 256) / np.maximum(w, 1e-6), mid[:, c])
            empty = np.flatnonzero(w == 0)
            if len(empty):      # an idle one goes to where it is worst
                worst = np.argsort(-((seen - mid[near]) ** 2).sum(1) * weigh)[:len(empty)]
                mid[empty[:len(worst)]] = seen[worst]
        near = np.concatenate([((c[:, None] - mid[None]) ** 2).sum(-1).argmin(1) for c in np.array_split(seen, len(seen) // 4000 + 1)])
        near[colours[:, 3] == 0] = (mid ** 2).sum(1).argmin()
        mid[(mid ** 2).sum(1).argmin()] = 0
        alpha = np.clip(mid[:, 3:], 0, 255)
        table = np.concatenate([np.where(alpha > 0.5, mid[:, :3] * 255 / np.maximum(alpha, 0.5), 0), alpha], 1)
        at, colours = near[at], np.clip(table, 0, 255).round().astype(np.uint8)
    order = np.argsort(colours[:, 3], kind='stable')      # (the see-through ones first: a shorter list of transparencies)
    back = np.empty_like(order)
    back[order] = np.arange(len(order))
    colours = colours[order]
    out = Image.fromarray(back[at].reshape(a.shape[:2]).astype(np.uint8), 'P')
    out.putpalette(colours[:, :3].tobytes(), 'RGB')
    out.save(path, 'PNG', optimize=True, transparency=bytes(colours[:np.count_nonzero(colours[:, 3] < 255), 3].tolist()))


# ───────────────────────────── the trails ─────────────────────────────
def trail_paint(p, tid, t=0.15, thick=1.0):
    """What a trail leaves behind, strewn along a path from the right front to the left back."""
    import gen_season1 as S1
    import gen_season2 as S2
    import gen_season3 as S3
    r = np.random.RandomState(sum(map(ord, tid)))
    n = 46
    for i in range(n):
        f = i / (n - 1)
        x = p.w * (0.93 - 0.86 * f)
        base = p.h * (0.86 - 0.34 * f) + p.h * 0.05 * math.sin(f * 7)
        y = base - abs(r.normal(0, p.h * 0.10)) - p.h * 0.16 * math.sin(f * math.pi) * r.uniform()
        s = p.w * 0.052 * (1.25 - 0.55 * f) * r.uniform(0.55, 1.35) * thick
        k = i % 5
        if tid == 's1ash':
            if k in (0, 3):
                q = K.Pic(max(0.5, s * 1.9), max(0.7, s * 2.9), p.k, seed=i)
                K.flame_pic(q, S1.FIRE, i, t)
                over(p, q, x - q.w / 2, y - q.h * 0.7)
            elif k == 1:
                m = p.poly(K.turn([(x - s * 0.6, y - s * 0.3), (x + s * 0.5, y - s * 0.5), (x + s * 0.7, y + s * 0.3), (x - s * 0.3, y + s * 0.5)], r.uniform(0, 90), x, y))
                p.relief(m, S1.ASH, 0.45, s * 0.3, line=0.4, drop=0)
            else:
                p.light(p.ell(x, y, s * 0.26), S1.FIRE, 0.75, halo=0)
        elif tid == 's2hearts':
            if k in (0, 2):
                m = p.poly(K.turn(K.heart_pts(x, y, s * 1.9), r.uniform(-24, 24), x, y))
                K.gem_pic(p, m, S2.PINK, 0.52, lit=True)
            elif k == 1:
                p.light(S2.snowflake(p, x, y, s * 1.0, max(0.12, s * 0.16), r.uniform(0, 1), 1), S2.FROST, 0.92)
            else:
                p.light(p.ell(x, y, s * 0.24), S2.FROST, 0.85)
        else:
            d = np.hypot(p.x - x, p.y - y) / max(0.2, s * (0.95 if k in (0, 2) else 0.45))
            p.light((d < 1) & ~(d < 0.74), S3.BIO, 0.62 + 0.3 * np.clip(-(p.x - x + p.y - y) / s, -1, 1))
            p.light(d < 0.74, S3.BIO, 0.4, alpha=np.where(d < 0.74, 0.22, 0))
            p.light(p.ell(x - s * 0.3, y - s * 0.34, s * 0.2, s * 0.13, -40), ramp('#ffffff', '#ffffff'), 0.9)
    return p


def over(p, q, x, y):
    p_ = K.Pic(p.w, p.h, p.k)
    p_.over(q, x * p.k, y * p.k)
    m = p_.a > 0.02
    p._over(m, p_.rgb, p_.a)
    p.g[m] = p_.g[m]


def bloomed(p, amount=0.8, r=(0.35, 1.0)):
    """A picture with the light of what glows in it round it."""
    a = p.array().astype(float)
    g = p.g[..., :3] * (p.g[..., 3:] / 255) / 255
    b = sum(ndi.gaussian_filter(g, (s * p.k, s * p.k, 0)) * f for s, f in zip(r, (0.8, 0.8))) * amount
    al = a[..., 3] / 255
    ba = np.clip(b.max(-1), 0, 1)
    out = al + ba * 0.8 * (1 - al)
    lit = 255 - (255 - a[..., :3]) * (1 - np.clip(b, 0, 1) * 0.5)
    col = np.where((out > 0)[..., None], (lit * al[..., None] + 255 * b / np.maximum(b.max(-1), 1e-6)[..., None] * (out - al)[..., None]) / np.maximum(out, 1e-6)[..., None], 0)
    return Image.fromarray(np.dstack([np.clip(col, 0, 255), np.clip(out, 0, 1) * 255]).round().astype(np.uint8), 'RGBA')


def flat_trail(tid):
    """The picture at the figure's feet: 18 × 7 skin pixels, like the other trails'."""
    p = trail_paint(K.Pic(18, 7, 8, seed=3), tid, thick=1.15)
    return bloomed(p, 0.6), {'x': -1, 'y': 26, 'w': 18, 'h': 7}


# ───────────────────────────── the big pictures ─────────────────────────────
def fit(im, size=SIZE, fill=0.92, least=40):
    """The picture's solid part in the middle of a square, its light may run out over it."""
    x0, y0, x1, y1 = box_of(im, least)
    k = size * fill / max(x1 - x0, y1 - y0)
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    half = size / 2 / k
    box = (cx - half, cy - half, cx + half, cy + half)
    pad = round(max(0, -box[0], -box[1], box[2] - im.width, box[3] - im.height)) + 2
    big = Image.new('RGBA', (im.width + 2 * pad, im.height + 2 * pad), (0, 0, 0, 0))
    big.paste(im, (pad, pad))
    return premul(big, tuple(v + pad for v in box), size)


def premul(im, box, size):
    """Scaled with the colours weighed by their alpha, so nothing gets a dark rim."""
    a = np.asarray(im).astype(np.float32)
    a[..., :3] *= a[..., 3:] / 255
    ch = [np.asarray(Image.fromarray(a[..., c]).resize((size, size), Image.LANCZOS, box=box)) for c in range(4)]
    al = np.clip(ch[3], 0, 255)
    rgb = np.stack(ch[:3], -1) * 255 / np.maximum(al, 1)[..., None]
    return Image.fromarray(np.dstack([np.clip(rgb, 0, 255), al]).round().astype(np.uint8), 'RGBA')


CAMERA = {  # yaw, pitch, how much of the square it fills
    'wings': (180, 6, 0.96), 'halo': (24, 24, 0.90), 'hat': (28, 12, 0.92), 'pet': (28, 12, 0.92), 'shirt': (26, 10, 0.92), 'pants': (26, 8, 0.92), 'shoes': (32, 20, 0.92), 'hands': (24, 10, 0.94),
    'neck': (18, 8, 0.90), 'face': (26, 8, 0.92), 'back': (204, 8, 0.92), 'aura': (14, 24, 0.97),
}


def thing(S, key):
    e, tex = S.made(key)
    slot = e['slot']
    yaw, pitch, fill = {'pet_s1phoenix': (44, 26, 0.92)}.get(key, CAMERA[slot])
    e2 = e
    if slot == 'wings':
        e2 = {**e, 'wing': {**look.WING, **e['wing'], 'rest': 12}}
    quads = look.quads_of(e2, tex[0], False, 8.0, 0.0, (), 0, None, (0, 0, 0), skip=('blink',))
    if slot in ('neck', 'hands'):     # not the far side of the shell
        quads = [q for q in quads if not (q['n'][2] > 0.7 and slot == 'neck' and abs(q['n'][2]) > 0.7)]
    c = np.mean([q['p'] + (q['e1'] + q['e2']) / 2 for q in quads], 0)
    im = look.render(quads, (900, 900), yaw, pitch, centre=tuple(c), scale=13.5 if slot in ('wings', 'aura') else 22 if slot in ('shirt', 'pants', 'halo', 'back') else 30, over=2, bloom=0.75)
    return fit(im, fill=fill)


def cape(cid):
    """A cape hanging in the wind, seen from behind."""
    import gen_season_capes as C
    face = np.asarray(C.face(cid, 0.12))
    trim = np.array([*C.CAPES[cid][3], 255], np.uint8)
    quads, n = [], 16
    y, z = 0.0, 0.0
    h = face.shape[0] / n
    for i in range(n):
        a = math.radians(4 + 26 * math.sin(i / n * 2.6))
        ln = 16 / n
        ny, nz = y + ln * math.cos(a), z + ln * math.sin(a) + 0.10 * math.sin(i * 0.9)
        e2 = np.array([0, ny - y, nz - z])
        quads.append({'p': np.array([5.0, y, z]), 'e1': np.array([-10.0, 0, 0]), 'e2': e2, 'uv': (0, i * h, face.shape[1], (i + 1) * h), 'n': np.cross([-10.0, 0, 0], e2), 'tex': face, 'glow': False, 'clear': False, 'alpha': 1, 'soft': False})
        side = np.tile(trim * np.array([0.6, 0.6, 0.6, 1]), (2, 2, 1)).astype(np.uint8)
        for x in (5.0, -5.0):
            quads.append({'p': np.array([x, y, z - 0.7]), 'e1': np.array([0, 0, 0.7]), 'e2': e2, 'uv': (0, 0, 2, 2), 'n': np.array([1.0 if x > 0 else -1.0, 0, 0]), 'tex': side, 'glow': False, 'clear': False, 'alpha': 1, 'soft': False})
        y, z = ny, nz
    im = look.render(quads, (900, 900), 204, 6, centre=(0, 8, 3), scale=44, over=2, bloom=0, sun=(-0.3, -0.35, -0.9), ambient=0.74)
    return fit(im, fill=0.93)


BOT = os.path.join(UI, 'emotes', 'hammer-bot.png')


def bot(pose=None):
    return look.figure_quads(np.asarray(Image.open(BOT).convert('RGBA')), False, pose)


def turned(rx=0, ry=0, rz=0):
    return look.rot(math.radians(rx), math.radians(ry), math.radians(rz))


def emote(S, eid):
    if eid == 's1forging':
        pose = {'rightArm': turned(-88, 14, 4), 'leftArm': turned(-34, -20, -6), 'head': turned(16, 0, 0), 'body': turned(8, 0, 0), 'rightLeg': turned(-10, 0, 4), 'leftLeg': turned(14, 0, -4)}
        e, tex = S.made('prop_s1anvil')
        q = bot(pose) + look.quads_of(e, tex[0], False, 8.0, pose=pose)
        yaw, pitch, centre = 40, 14, (0, 10, -4)
    elif eid == 's2skate':
        lean = turned(26, 0, 6)
        pose = {'body': lean, 'head': turned(-4, -14, 0), 'rightArm': turned(20, 0, 78), 'leftArm': turned(-24, 0, -74), 'rightLeg': turned(-26, 0, 2), 'leftLeg': turned(58, 0, -12)}
        e, tex = S.made('shoes_s2skates')
        q = bot(pose) + look.quads_of(e, tex[0], False, 8.0, pose=pose)
        yaw, pitch, centre = 52, 10, (0, 9, 0)
    else:
        flat_ = turned(82, 0, 0)
        pose = {'body': flat_, 'head': turned(18, 0, 0), 'rightArm': turned(-94 + 0, 0, 16), 'leftArm': turned(60, 0, -26), 'rightLeg': turned(96, 0, 6), 'leftLeg': turned(68, 0, -6)}
        q = bot(pose)
        # lying in the water: the legs hang on the body's end
        end = flat_ @ np.array([0, 12.0, 0])
        for b in q[36:]:
            pass
        legs = {'rightLeg', 'leftLeg'}
        out = []
        import season_look as L
        keep = dict(L.BONES)
        L.BONES['rightLeg'], L.BONES['leftLeg'] = tuple(end + np.array([-1.9, 0, 0])), tuple(end + np.array([1.9, 0, 0]))
        q = bot(pose)
        L.BONES.update(keep)
        yaw, pitch, centre = 58, 14, (0, 3, 5)
    im = look.render(q, (900, 900), yaw, pitch, centre=centre, scale=21, over=2, bloom=0.8)
    im = fit(im, fill=0.84)
    p = K.Pic(16, 16, 16, seed=7)
    import gen_season2 as S2
    import gen_season3 as S3
    if eid == 's2skate':       # ice under the blades, a curve cut in it, flakes
        d = np.hypot((p.x - 8) / 7.4, (p.y - 14.2) / 1.7)
        p.light(d < 1, S2.FROST, 0.55 - 0.3 * d, alpha=np.clip(1 - d, 0, 1) ** 0.7 * 0.75)
        p.light(p.line(K.spline([(1.5, 14.8), (6, 14.0), (10, 14.4), (14.4, 13.4)]), 0.12), S2.FROST, 0.98)
        for i in range(14):
            r = np.random.RandomState(i)
            p.light(S2.snowflake(p, r.uniform(0.8, 15.2), r.uniform(0.8, 12.5), r.uniform(0.35, 0.8), 0.13, r.uniform(0, 1), 1), S2.FROST, 0.9, alpha=0.9)
    elif eid == 's3swim':
        for i in range(26):
            r = np.random.RandomState(i + 5)
            x, y, s = r.uniform(0.6, 15.4), r.uniform(0.6, 15.2), r.uniform(0.18, 0.7)
            d = np.hypot(p.x - x, p.y - y) / s
            p.light((d < 1) & (d > 0.72), S3.BIO, 0.7, alpha=0.9)
            p.light(p.ell(x - s * 0.34, y - s * 0.36, s * 0.2), ramp('#ffffff', '#ffffff'), 0.9)
        for y0 in (2.6, 5.2):
            w = np.abs(p.y - y0 - 0.45 * np.sin(p.x * 1.1 + y0))
            p.light(w < 0.13, S3.FOAM, 0.85, alpha=0.55)
    else:                      # sparks off the anvil
        for i in range(30):
            r = np.random.RandomState(i + 90)
            a, ln = r.uniform(-2.9, -0.25), r.uniform(1.2, 6.2)
            x, y = 5.6 + math.cos(a) * ln, 9.4 + math.sin(a) * ln * 0.9
            import gen_season1 as S1
            p.light(p.line([(x, y), (x + math.cos(a) * 0.5, y + math.sin(a) * 0.5)], 0.18, 0.08), S1.FIRE, 0.7 + 0.3 * r.uniform())
    fx = bloomed(p, 0.9)
    out = Image.new('RGBA', (SIZE, SIZE), (0, 0, 0, 0))
    if eid != 's1forging':
        out.alpha_composite(fx)
    out.alpha_composite(im)
    if eid == 's1forging':
        out.alpha_composite(fx)
    return out


# ───────────────────────────── the entrances, as a still ─────────────────────────────
def layer(k=16):
    return K.Pic(16, 16, k * 2, seed=11)


def compose(back, quads, front, yaw=26, pitch=8, scale=6.3, centre=(0, 8, 0), y=0, shine=None):
    out = Image.new('RGBA', (512, 512), (0, 0, 0, 0))
    if back is not None:
        out.alpha_composite(bloomed(back, 0.9, (0.3, 0.9)))
    im = look.render(quads, (512, 512), yaw, pitch, centre=(centre[0], centre[1] - y, centre[2]), scale=scale * 2, over=2, bloom=0.8)
    if shine:
        a = np.asarray(im).astype(float)
        a[..., :3] = 255 - (255 - a[..., :3]) * (1 - np.array(shine) / 255 * 0.16)
        im = Image.fromarray(a.round().astype(np.uint8), 'RGBA')
    out.alpha_composite(im)
    if front is not None:
        out.alpha_composite(bloomed(front, 0.9, (0.3, 0.9)))
    return premul(out, (0, 0, 512, 512), SIZE)


def rebirth():
    """Out of the ashes: a phoenix of fire opens its wings behind the player, the shell of ash bursts."""
    import gen_season1 as S1
    import gen_season_capes as C
    K.Pic.tint = (1.0, 1.35, 1.7)
    b = layer()
    r = np.hypot((b.x - 8) / 7.6, (b.y - 7.6) / 7.6)
    b.light(r < 1, S1.FIRE, 0.35, alpha=np.clip(1 - r, 0, 1) ** 1.6 * 0.75)
    C.great_phoenix(b, 8.0, 5.3, 8.1, 0.2)
    m = b.a > 0
    b.g[..., :3] = np.where(m[..., None], b.rgb, 0)
    b.g[..., 3] = np.where(m, b.a * 150, 0)
    f = layer()
    for i in range(13):       # flames round the feet
        a = i / 13 * TAU
        x, y = 8 + math.cos(a) * 4.9, 13.9 + math.sin(a) * 1.15
        q = K.Pic(1.7, 3.3 + 0.9 * (i % 3), f.k, seed=i)
        K.flame_pic(q, S1.FIRE, i, 0.1 * i)
        over(f if math.sin(a) > -0.15 else b, q, x - q.w / 2, y - q.h)
    for i in range(16):       # the burst shell
        rr = np.random.RandomState(i)
        a, d = rr.uniform(0, TAU), rr.uniform(4.2, 7.2)
        x, y, s = 8 + math.cos(a) * d, 8.2 + math.sin(a) * d * 0.9, rr.uniform(0.35, 0.8)
        pts = K.turn([(x - s, y - s * 0.5), (x + s * 0.4, y - s * 0.8), (x + s, y + s * 0.3), (x - s * 0.2, y + s * 0.8)], rr.uniform(0, 180), x, y)
        m = f.poly(pts)
        f.relief(m, S1.IRON, 0.5, s * 0.4, line=0.5, drop=0)
        f.light(f.edge(m, 2), S1.LAVA, 0.6)
    return compose(b, bot({'rightArm': turned(0, 0, 58), 'leftArm': turned(0, 0, -58), 'head': turned(-10, 0, 0)}), f, scale=5.0, y=2.4, shine=(255, 150, 60))


def blizzard():
    """A whirl of snow and crystals that opens over the player, the lights behind it."""
    import gen_season2 as S2
    K.Pic.tint = (1.5, 1.15, 0.9)
    b, f = layer(), layer()
    r = np.hypot((b.x - 8) / 7.8, (b.y - 8) / 7.8)
    b.light(r < 1, S2.AURORA, 0.35, alpha=np.clip(1 - r, 0, 1) ** 1.3 * 0.55)
    for j, (col, off) in enumerate(((S2.AURORA, 0.0), (S2.VIOLET, 1.8), (S2.PINK, 3.6))):
        crest = 3.0 + j * 0.9 + 1.0 * np.sin(b.x * 0.75 + off) + 0.4 * np.sin(b.x * 1.9 + off)
        d = b.y - crest
        al = np.where(d > 0, np.exp(-d * 0.55), np.exp(d * 1.6)) * (0.5 + 0.5 * np.sin(b.x * 5 + 2 * np.sin(b.x + off))) * np.clip(1.15 - r, 0, 1)
        b.light(al > 0.05, col, 0.62, alpha=al * 0.62)
    for i in range(3, 13):    # a ring of crystals bursting out of the ground
        a = i / 10 * TAU
        x, y = 8 + math.cos(a) * 4.6, 13.9 + math.sin(a) * 1.3
        ln = 3.6 + 1.6 * (i % 3)
        lean = math.cos(a) * 0.36
        p = f if math.sin(a) > 0 else b
        if math.sin(a) > 0:
            ln *= 0.62
        tip = (x + lean * ln, y - ln)
        w = 1.25
        K.shard(p, [(x - w * 0.36, y), (x + lean * ln * 0.55 - w * 0.5, y - ln * 0.6), tip, (x + lean * ln * 0.55 + w * 0.5, y - ln * 0.6), (x + w * 0.36, y)], K.blend(S2.ICE, S2.VIOLET, 0.35 if i % 2 else 0), ((x, y), tip), v=0.56, line=0.5, drop=0, core=S2.FROST if i % 3 == 0 else None)
    for k in range(3):        # the whirl
        for i in range(150):
            q = i / 150
            a = q * TAU * 1.35 + k * TAU / 3
            rad = 2.6 + 5.0 * q
            x, y = 8 + math.cos(a) * rad, 13.6 - 12.2 * q + math.sin(a) * rad * 0.24
            p = f if math.sin(a) > 0 else b
            p.light(p.ell(x, y, 0.10 + 0.16 * q, 0.07 + 0.10 * q), S2.FROST, 0.72 + 0.28 * math.sin(i * 1.7), alpha=0.85)
    for i in range(26):
        rr = np.random.RandomState(i + 3)
        x, y, s = rr.uniform(0.8, 15.2), rr.uniform(0.6, 14.6), rr.uniform(0.3, 0.95)
        (f if i % 2 else b).light(S2.snowflake(f if i % 2 else b, x, y, s, 0.13, rr.uniform(0, 1), 1), S2.FROST, 0.95)
    return compose(b, bot({'rightArm': turned(0, 0, 128), 'leftArm': turned(0, 0, -128), 'head': turned(-12, 0, 0)}), f, scale=5.4, y=0.6, shine=(120, 210, 255))


def great_wave():
    """A wave curls up behind the player and breaks over them."""
    import gen_season3 as S3
    K.Pic.tint = (1.2, 1.08, 1.0)
    b, f = layer(), layer()
    r = np.hypot((b.x - 8) / 7.8, (b.y - 8) / 7.8)
    b.light(r < 1, S3.BIO, 0.3, alpha=np.clip(1 - r, 0, 1) ** 1.4 * 0.5)
    back_ = [(0.3, 15.4), (0.5, 11.0), (1.4, 6.6), (3.6, 3.0), (7.0, 1.0), (10.6, 1.2), (13.4, 3.2), (14.6, 5.8), (13.4, 7.4), (12.6, 5.6), (10.8, 4.2), (8.2, 4.2), (6.0, 6.0), (4.9, 9.0), (5.4, 12.2), (8.6, 14.4), (13.0, 14.9), (15.7, 15.4)]
    m = b.poly(K.spline(back_, closed=True, n=8))
    d = b.inside(m)
    ang = np.arctan2(b.y - 8.4, b.x - 9.2)
    rad = np.hypot(b.x - 9.2, b.y - 8.4)
    stripes = np.sin(rad * 5.2 - ang + 0.8 * np.sin(ang * 3))
    b.fill(m, S3.FOAM[:4], 0.36 + 0.30 * stripes - 0.30 * np.clip(1 - d / 1.6, 0, 1) + 0.25 * np.clip(1 - rad / 9, 0, 1), 0.25, 0.94)
    b.g[m, :3], b.g[m, 3] = b.rgb[m], 90
    b.light(m & (stripes > 0.86), S3.FOAM, 0.85, alpha=0.75)
    crest = [(0.6, 10.4), (1.5, 6.4), (3.7, 2.8), (7.0, 0.9), (10.6, 1.1), (13.5, 3.2), (14.7, 5.9), (13.5, 7.8)]
    path = K.spline(crest, n=10)
    for i, (x, y) in enumerate(path):    # foam along the crest, claws of it at the lip
        rr = np.random.RandomState(i)
        s = 0.34 + 0.50 * (i / len(path))
        b.light(b.ell(x + rr.uniform(-0.25, 0.25), y + rr.uniform(-0.25, 0.25), s * rr.uniform(0.6, 1.1)), S3.FOAM, 0.96)
    for i in range(9):
        q = 0.62 + i * 0.045
        x, y = path[min(len(path) - 1, int(q * len(path)))]
        rr = np.random.RandomState(i + 40)
        b.light(b.line([(x, y), (x - 0.2 + rr.uniform(-0.3, 0.3), y + 1.1), (x - 0.7, y + 1.7 + rr.uniform(0, 0.8))], 0.55, 0.14), S3.FOAM, 0.95)
    for i in range(30):
        rr = np.random.RandomState(i + 70)
        x, y, s = rr.uniform(6, 15.4), rr.uniform(4.6, 13.5), rr.uniform(0.08, 0.3)
        b.light(b.ell(x, y, s), S3.FOAM, 0.9, alpha=0.9)
    low = f.poly(K.spline([(0.4, 15.6), (1.2, 13.6), (3.6, 13.9), (5.8, 14.6), (8.0, 14.0), (10.6, 14.7), (13.0, 13.9), (15.6, 14.3), (15.6, 15.8)], closed=True, n=8))
    f.light(low, S3.FOAM, 0.5 + 0.3 * np.sin(f.x * 2.6 + f.y * 3), alpha=0.8)
    f.light(f.edge(low, 5) & (f.y < 15.2), S3.FOAM, 0.97, alpha=0.95)
    for i in range(18):
        rr = np.random.RandomState(i + 200)
        x, y, s = rr.uniform(0.8, 15.2), rr.uniform(8.5, 15), rr.uniform(0.2, 0.6)
        dd = np.hypot(f.x - x, f.y - y) / s
        f.light((dd < 1) & (dd > 0.72), S3.BIO, 0.75)
        f.light(f.ell(x - s * 0.34, y - s * 0.36, s * 0.2), ramp('#ffffff', '#ffffff'), 0.9)
    return compose(b, bot({'rightArm': turned(-168, 0, 8), 'leftArm': turned(10, 0, -14), 'head': turned(-8, 0, 0)}), f, scale=5.4, y=0.0, centre=(-1.6, 8, 0), shine=(110, 230, 255))


ENTRANCES = {'entrance_s1rebirth': rebirth, 'entrance_s2blizzard': blizzard, 'entrance_s3wave': great_wave}


def title(tid):
    """The title as it stands over a nickname, in the middle of the square, in a light of its two colours."""
    import gen_titles
    st = gen_titles.read()['styles'][tid]
    im = Image.open(os.path.join(UI, 'titles', tid + '.png')).convert('RGBA')
    k = min(3.4, 250 / im.width)
    im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS if k < 1 else Image.NEAREST)
    out = np.zeros((SIZE, SIZE, 4))
    yy, xx = np.mgrid[0:SIZE, 0:SIZE]
    d = np.hypot((xx - 128) / 124, (yy - 128) / 62)
    f = np.clip(xx / SIZE, 0, 1)[..., None]
    out[..., :3] = K.hexc(st['colors'][0]) * (1 - f) + K.hexc(st['colors'][1]) * f
    out[..., 3] = np.clip(1 - d, 0, 1) ** 1.6 * 150
    pic = Image.fromarray(out.round().astype(np.uint8), 'RGBA')
    pic.alpha_composite(im, ((SIZE - im.width) // 2, (SIZE - im.height) // 2))
    return pic


def item_skin(s):
    """A skin at its full size with a light round it."""
    import gen_itemskins3d as solid
    from gen_season_items import THEMES, fine
    if s['made']:
        with fine():
            im = solid.draw(s['made'], 0, (-27, 11, 0), 512, 21.4, (0, 0)) if s['kind'] == 'shield' else solid.pictures('trident', s['made'], 128)[0].resize((512, 512), Image.LANCZOS)
            if s['kind'] == 'trident':
                im = big_trident(s['made'])
    else:
        im = s['textures'][s['id']][0].resize((512, 512), Image.NEAREST)
    a = np.asarray(im).astype(float)
    al = a[..., 3] / 255
    bright = np.clip((a[..., :3].max(-1) - 150) / 105, 0, 1) * al
    g = a[..., :3] * bright[..., None] / 255
    b = sum(ndi.gaussian_filter(g, (r, r, 0)) * f for r, f in ((8, 0.7), (26, 0.7)))
    ba = np.clip(b.max(-1), 0, 1) * 0.9
    out = al + ba * (1 - al)
    col = np.where((out > 0)[..., None], (a[..., :3] * al[..., None] + 255 * b / np.maximum(b.max(-1), 1e-6)[..., None] * (out - al)[..., None]) / np.maximum(out, 1e-6)[..., None], 0)
    return fit(Image.fromarray(np.dstack([np.clip(col, 0, 255), np.clip(out, 0, 1) * 255]).round().astype(np.uint8), 'RGBA'), fill=0.93, least=130)


def big_trident(made):
    import gen_itemskins3d as solid
    short = solid.Skin(made.frames)
    short.sheets = made.sheets
    for box in made.boxes:
        low, high = box['from'][1], box['to'][1]
        if high <= -24.8:
            short.boxes.append(dict(box, **{'from': [box['from'][0], low + 9.4, box['from'][2]], 'to': [box['to'][0], high + 9.4, box['to'][2]]}))
        elif low >= -17.8:
            short.boxes.append(box)
    return solid.draw(short, 0, (-25, 0, -45), 512, 27, (-4.6, -4.8), 2)


def fx(out):
    """Small pictures the season's effects in the game may use (entrances, trails, emotes): textures/season/<name>.png."""
    import gen_season1 as S1
    import gen_season2 as S2
    import gen_season3 as S3
    import gen_season_capes as C
    os.makedirs(out, exist_ok=True)

    def save(name, p):
        save_png(Image.fromarray(p.array(), 'RGBA'), os.path.join(out, name + '.png'))
    K.Pic.tint = (1.0, 1.35, 1.7)
    p = K.Pic(16, 16, 16, seed=1)
    C.great_phoenix(p, 8, 6.4, 9.2, 0.2)
    save('phoenix', p)
    p = K.Pic(4, 8, 8, seed=2)
    K.feather(p, (2, -0.4), (2, 7.9), 3.4, S1.PLUME, bend=0.05, v0=0.9, v1=0.12, lit=S1.FIRE, tipglow=0.4)
    save('feather', p)
    strip = Image.new('RGBA', (40 * 8, 56), (0, 0, 0, 0))
    for i in range(8):
        strip.paste(Image.fromarray(K.flame_pic(K.Pic(5, 7, 8, seed=3), S1.FIRE, 1, i / 8).array(), 'RGBA'), (i * 40, 0))
    save_png(strip, os.path.join(out, 'flame.png'))
    K.Pic.tint = (1.5, 1.15, 0.9)
    p = K.Pic(8, 8, 8)
    p.light(S2.snowflake(p, 4, 4, 3.8, 0.42), S2.FROST, 0.95)
    save('snowflake', p)
    p = K.Pic(4, 12, 8)
    K.shard(p, [(1.0, 12), (0.3, 7), (2.0, 0.1), (3.7, 7), (3.0, 12)], S2.ICE, ((2, 12), (2, 0.1)), v=0.54, line=0.5, core=S2.AURORA)
    save('shard', p)
    p = K.Pic(8, 8, 8)
    K.gem_pic(p, p.poly(K.heart_pts(4, 4, 7.4)), S2.PINK, 0.52, lit=True)
    save('heart', p)
    K.Pic.tint = (1.2, 1.08, 1.0)
    p = K.Pic(8, 8, 8)
    S3.bubble(p, 4, 4, 3.8)
    save('bubble', p)
    p = K.Pic(32, 16, 8, wrap=True, seed=5)     # a wall of water with foam on its crest, its left and right edges meet
    crest = 2.2 + 1.1 * np.sin(TAU * p.x / 32 * 2) + 0.6 * np.sin(TAU * p.x / 32 * 5 + 1)
    streak = np.sin(TAU * (p.x / 32 * 9 + 0.12 * p.y) + p.noise(4, 3) * 5)
    d = p.y - crest
    p.light(d > 0, S3.FOAM[:4], 0.42 + 0.3 * streak - 0.02 * p.y, alpha=np.clip(1.05 - d / 15, 0, 1) * 0.85)
    p.light((d > 0.6) & (streak > 0.8), S3.FOAM, 0.85, alpha=np.clip(1 - d / 13, 0, 1) * 0.8)
    p.light(np.abs(d - 0.2) < 0.55 + 0.45 * p.noise(1.0, 7), S3.FOAM, 0.97)
    save('wave', p)
    return sorted(os.listdir(out))


def main():
    S = _season()
    out = os.path.join(UI, 'season')
    os.makedirs(out, exist_ok=True)
    made, total = [], 0

    def save(kind, tid, im):
        nonlocal total
        path = os.path.join(out, f'{kind}-{tid}.webp')
        im.save(path, quality=86, method=6, alpha_quality=90)
        total += os.path.getsize(path)
        made.append(f'{kind}/{tid}')
    import sys
    only = [a for a in sys.argv[sys.argv.index('--pictures') + 1:] if not a.startswith('--')]
    want = lambda kind, tid: not only or f'{kind}-{tid}' in only or kind in only  # noqa: E731
    for key, item in S.ITEMS.items():
        if want(item['slot'], item['id']):
            save(item['slot'], item['id'], thing(S, key))
    import gen_season_capes as C
    import gen_itemskins as G
    import gen_season_items
    from gen_season_sprays import SEASON as SPRAYS
    for cid in C.CAPES:
        if want('cape', cid):
            save('cape', cid, cape(cid))
    slots = json.load(open(G.DATA, encoding='utf-8'))['slots']
    slots = [s for s in slots if not only or s['id'] in only]
    for s in gen_season_items.skins(slots):
        save(s['slot'], s['id'], item_skin(s))
    for tid in S.TRAILS:
        if want('trail', tid):
            save('trail', tid, bloomed(trail_paint(K.Pic(16, 16, 16, seed=3), tid), 0.8))
    for tid in S.TITLES:
        if want('title', tid):
            save('title', tid, title(tid))
    for sid in SPRAYS:
        if want('spray', sid):
            save('spray', sid, Image.open(os.path.join(UI, 'sprays', sid + '.png')).convert('RGBA'))
    for eid in S.EMOTES:
        if want('emote', eid):
            save('emote', eid, emote(S, eid))
    for eid, fn in ENTRANCES.items():
        if want('entrance', eid):
            path = os.path.join(UI, 'entrances', eid + '.png')
            if not os.path.exists(path) or '--entrances' in sys.argv:     # (later drawn by the effect's own code: ./gradlew :common:entrancePictures)
                fn().save(path, optimize=True)      # (all of its colours: soft light on nothing)
            save('entrance', eid, Image.open(path).convert('RGBA'))
    if not only:
        names = fx(os.path.join(HERE, '..', 'common/src/main/resources/assets/hammerclient/textures/season'))
        print(f'{len(names)} small pictures for the effects')
    print(f'{len(made)} pictures of the season page, {total // 1024} KB')
