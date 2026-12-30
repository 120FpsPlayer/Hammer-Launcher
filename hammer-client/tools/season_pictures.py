"""Pictures of the seasons' things for the launcher and the website, all drawn with the things' own models (season_look.py):
    flat(key)          the small flat ones of the tiles and the figure – assets/cosmetics/<file>-front.png / -back.png (gen_cosmetics.py)
    main()             the big ones of the season's page – assets/season/<kind>-<id>.webp, 256 × 256, see-through, a three-quarter view
                       with its light round it (python3 tools/gen_season.py --pictures [<kind> or <kind>-<id> …])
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
    cy = -6 if slot in ('hat', 'halo') else 8  # (the tall ones stand up to 18 pixels over the head)
    im = look.render(quads, (62 * px, 62 * px), yaw, pitch, centre=(0, cy, 0), scale=px, over=2, bloom=0.0 if slot not in ('aura', 'halo') else 0.35, flat=True)
    x0, y0, x1, y1 = box_of(im)
    if x1 - x0 < 4 or y1 - y0 < 4:
        return None, None
    im = im.crop((x0, y0, x1, y1))
    # the picture's middle is the model's (0, cy); the figure's neck is at (8, 8)
    X, Y, W, H = (x0 / px - 31) + 8, (y0 / px - 31) + 8 + cy, (x1 - x0) / px, (y1 - y0) / px
    if slot == 'wings':      # wide ones are drawn smaller, or they would leave the figure's picture
        k = min(1.0, 30 / W)
        X, Y, W, H = 8 - W * k / 2, 10.5 + (Y - 10.5) * k, W * k, H * k
        im = im.resize((round(W * px), round(H * px)), Image.LANCZOS)
    elif slot == 'aura':
        k = min(1.0, 30 / W, 41 / H)
        im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
        X, W, H = 8 - W * k / 2, W * k, H * k
        Y = 33.6 - H
    place = {'x': round(float(max(-12, X)), 3), 'y': round(float(max(-22, Y)), 3), 'w': round(float(W), 3), 'h': round(float(H), 3)}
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
        lying = turned(82, 0, 0)
        pose = {'body': lying, 'head': turned(18, 0, 0), 'rightArm': turned(-94, 0, 16), 'leftArm': turned(60, 0, -26), 'rightLeg': turned(96, 0, 6), 'leftLeg': turned(68, 0, -6)}
        end, bones = lying @ np.array([0, 12.0, 0]), dict(look.BONES)     # the legs hang on the end of a lying body
        look.BONES['rightLeg'], look.BONES['leftLeg'] = tuple(end + np.array([-1.9, 0, 0])), tuple(end + np.array([1.9, 0, 0]))
        q = bot(pose)
        look.BONES.update(bones)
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


# ───────────────────────────── titles and item skins ─────────────────────────────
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
    from gen_season_items import fine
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
    for eid in S.ENTRANCES:     # drawn by the effects' own code: ./gradlew :common:entrancePictures
        if want('entrance', eid):
            save('entrance', eid, Image.open(os.path.join(UI, 'entrances', eid + '.png')).convert('RGBA'))
    print(f'{len(made)} pictures of the season page, {total // 1024} KB')
