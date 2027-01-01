"""A small software camera for cosmetics: draws items of cosmetics.json (boxes, textures, the pose and the animation the game
gives them – core/Cosmetics.java) on a player's figure, from any side. gen_season.py makes the launcher's pictures with it and
the sheets one looks at while drawing.
"""
import math

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

BONES = {'head': (0, 0, 0), 'body': (0, 0, 0), 'rightArm': (-5, 2, 0), 'leftArm': (5, 2, 0), 'rightLeg': (-1.9, 12, 0), 'leftLeg': (1.9, 12, 0), 'root': (0, 0, 0), 'pet': (0, 0, 0)}
TAU = math.tau
WING = {'rest': 24, 'spread': 8, 'idle': 5, 'beat': 26, 'tempo': 1, 'lag': 0.55, 'curl': 1.2, 'lift': 0.5, 'shape': 0, 'shiver': 0, 'tuck': 26}


def rot(rx, ry, rz):
    """Rz · Ry · Rx (radians) – the game's model parts."""
    cx, sx, cy, sy, cz, sz = math.cos(rx), math.sin(rx), math.cos(ry), math.sin(ry), math.cos(rz), math.sin(rz)
    return np.array([[cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx], [sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx], [-sy, cy * sx, cy * cx]])


def box_quads(b, density, tw, th):
    """The faces of a box as the game builds them: [(corner of (u0,v0), edge along u, edge along v, uv rect, normal)]."""
    ox, oy, oz = b['origin']
    w, h, d = b['size']
    g = b.get('inflate', 0)
    x0, y0, z0, x1, y1, z1 = ox - g, oy - g, oz - g, ox + w + g, oy + h + g, oz + d + g
    if b.get('mirror'):
        x0, x1 = x1, x0
    c = np.array([(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], float)
    u, v = b['uv']
    j, k, l, m, n, o = u, u + d, u + d + w, u + d + 2 * w, u + 2 * d + w, u + 2 * d + 2 * w
    p, q, r = v, v + d, v + d + h
    out = []

    def quad(idx, u1, v1, u2, v2, nrm):
        # the game's order: corner 0 has (u2, v1), 1 (u1, v1), 2 (u1, v2), 3 (u2, v2)
        a, bb, cc, dd = (c[i] for i in idx)
        nrm = np.array(nrm, float)
        if b.get('mirror'):
            nrm[0] = -nrm[0]
        out.append((bb, a - bb, cc - bb, (u1 * density, v1 * density, u2 * density, v2 * density), nrm))
    if w * d > 0:
        quad((5, 4, 0, 1), k, p, l, q, (0, -1, 0))
        quad((2, 3, 7, 6), l, q, m, p, (0, 1, 0))
    if d * h > 0:
        quad((0, 4, 7, 3), j, q, k, r, (-1, 0, 0))
        quad((5, 1, 2, 6), l, q, n, r, (1, 0, 0))
    if w * h > 0:
        quad((1, 0, 3, 2), k, q, l, r, (0, 0, -1))
        quad((4, 5, 6, 7), n, q, o, r, (0, 0, 1))
    return out


def wave(p, shape):
    if shape == 1:
        return math.sin(p + 0.55 * math.sin(p))
    if shape == 2:
        rest = max(0, min(1, 0.4 + 1.5 * math.sin(p / 3.5)))
        return math.sin(p) * rest + 0.6 * (1 - rest)
    return math.sin(p)


def move(entry, part, t, flight):
    """dx, dy, dz (model pixels), rx, ry, rz, size, alpha of a part – the same as Cosmetics.animate for a player who stands or flies."""
    o = [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 1.0, 1.0]
    a, ph, rate = part.get('anim', ''), part.get('phase', 0), part.get('rate', 1)
    bob = math.sin(t * TAU / 64) * 0.7
    pet = part['bone'] == 'pet'
    if a in ('flapL', 'flapR', 'foldL', 'foldR'):
        w = {**WING, **(entry.get('wing') or {})}
        left, root = a.endswith('L'), a.startswith('flap')
        sign = 1 if left else -1
        seg = 0 if root else max(1, ph)
        beat = t * TAU / (58 - 47 * flight)
        phase = beat * w['tempo']
        amp = w['idle'] + (w['beat'] - w['idle']) * flight
        here, lift = wave(phase - w['lag'] * seg, w['shape']), wave(phase - w['lag'] * seg - 0.7, w['shape'])
        if root:
            sweep = max(w['rest'] + (w['spread'] - w['rest']) * flight, amp - 3)
            o[4] = math.radians(-(sweep - amp * here) * sign)
            o[5] = math.radians(-(7 + 5 * flight + w['lift'] * amp * lift) * sign)
        else:
            before, lb = wave(phase - w['lag'] * (seg - 1), w['shape']), wave(phase - w['lag'] * (seg - 1) - 0.7, w['shape'])
            curl = 7 + (2 - 7) * flight
            o[4] = math.radians(-(curl - w['curl'] * amp * (here - before)) * sign)
            o[5] = math.radians(-(0.5 * w['curl'] * w['lift'] * amp * (lift - lb)) * sign)
    elif a == 'bob':
        o[1] = bob
        if rate != 1 or ph:
            o[4] = t * TAU / 220 * rate + ph
    elif a == 'glow':
        o[1], o[7] = bob, 0.85
    elif a == 'orbit':
        r = t * TAU / 110 * rate + ph
        far = math.hypot(part['pivot'][0], part['pivot'][2])
        o[0], o[2] = math.sin(r) * far - part['pivot'][0], math.cos(r) * far - part['pivot'][2]
        o[1], o[4] = bob + math.sin(t * TAU / 37 + ph * 2) * 0.9, r
    elif a == 'flicker':
        n = math.sin(t * 0.9 + ph) * 0.5 + math.sin(t * 1.63 + ph * 1.7) * 0.3 + math.sin(t * 2.71 + ph * 0.6) * 0.2
        o[6], o[7] = 0.92 + 0.2 * n, max(0.6, min(1, 0.9 + 0.2 * n))
    elif a == 'glint':
        # (in the game now and then; in a picture there)
        o[5] = 0.3
    elif a in ('spin', 'rotor'):
        o[4] = t * TAU / 220 * rate + ph
    elif a in ('turn', 'roll'):
        o[5 if a == 'turn' else 3] = t * TAU / 110 * rate + ph
    elif a == 'sway':
        o[4] = math.sin(t * TAU / 24 * rate + ph) * 0.45
    elif a == 'float':
        o[1] = math.sin(t * TAU / 71 + ph) * 1.3 * rate
    elif a == 'shimmer':
        o[7] = 0.7
    elif a == 'blink':
        o[7] = 0
    elif pet and a in ('beatL', 'beatR'):
        s = 1 if a == 'beatL' else -1
        on = entry['parts'][part['parent']] if part.get('parent', -1) >= 0 else {}
        flap = t * 0.55 + 1.0
        if on.get('anim') in ('beatL', 'beatR'):
            o[5] = math.radians((6 + 20 * (math.sin(flap - 0.9) - math.sin(flap))) * -s)
        else:
            o[4], o[5] = math.radians(-18 * s), math.radians((12 + 24 * math.sin(flap)) * -s)
    return o


def matrices(entry, t=0.0, flight=0.0):
    """For every part: (3×3, offset) on its bone, size and alpha."""
    out = []
    for p in entry['parts']:
        o = move(entry, p, t, flight)
        piv = np.array(p['pivot'], float)
        m = rot(*o[3:6]) * o[6]
        par = p.get('parent', -1)
        if par >= 0:
            pm, pt, ppiv = out[par][0], out[par][1], out[par][3]
            out.append((pm @ m, pt + pm @ (piv - ppiv + np.array(o[:3])), o[7], piv))
        else:
            out.append((m, piv + np.array(o[:3]), o[7], piv))
    return out


def quads_of(entry, tex, slim=False, t=0.0, flight=0.0, covered=(), lift=0.0, pose=None, at=(0, 0, 0), skip=()):
    """Every face of an item in the figure's space (y down, −z in front): [dict(p, e1, e2, uv, n, tex, glow, clear, alpha, soft)]."""
    quads = []
    tw, th = entry['texture']
    for p, (m, off, alpha, _) in zip(entry['parts'], matrices(entry, t, flight)):
        if p.get('arms') and (p['arms'] == 'slim') != slim or p.get('hide') in covered or alpha <= 0.01 or p.get('anim') in skip:
            continue
        glow = p.get('glow', entry.get('glow', False))
        r0 = rot(*(math.radians(v) for v in p.get('rot', (0, 0, 0))))
        s = p.get('scale', 1)
        bone = np.array(BONES[p['bone']], float) + np.array(at)
        bm = (pose or {}).get(p['bone'], np.eye(3))
        full, foff = bm @ m, bone + bm @ (off + np.array([0, lift, 0]))
        for b in p['boxes']:
            for c, e1, e2, uv, n in box_quads(b, entry['density'], tw, th):
                q = full @ r0
                quads.append({'p': foff + q @ (c * s), 'e1': q @ (e1 * s), 'e2': q @ (e2 * s), 'uv': uv, 'n': q @ n, 'tex': tex, 'glow': glow, 'clear': p.get('clear', False), 'alpha': alpha,
                              'soft': glow and p.get('anim') in ('glow', 'glint', 'pulse')})
    return quads


def figure_quads(skin, slim=False, pose=None):
    """The player: 64×64 skin (array), both layers."""
    aw = 3 if slim else 4
    out = []
    spec = [('head', (-4, -8, -4), (8, 8, 8), (0, 0), 0), ('head', (-4, -8, -4), (8, 8, 8), (32, 0), 0.5), ('body', (-4, 0, -2), (8, 12, 4), (16, 16), 0), ('body', (-4, 0, -2), (8, 12, 4), (16, 32), 0.25),
            ('rightArm', (-3 if not slim else -2, -2, -2), (aw, 12, 4), (40, 16), 0), ('leftArm', (-1, -2, -2), (aw, 12, 4), (32, 48), 0),
            ('rightLeg', (-2, 0, -2), (4, 12, 4), (0, 16), 0), ('leftLeg', (-2, 0, -2), (4, 12, 4), (16, 48), 0)]
    for bone, o, s, uv, g in spec:
        bm = (pose or {}).get(bone, np.eye(3))
        for c, e1, e2, r, n in box_quads({'origin': o, 'size': s, 'uv': uv, 'inflate': g}, 1, 64, 64):
            out.append({'p': np.array(BONES[bone], float) + bm @ c, 'e1': bm @ e1, 'e2': bm @ e2, 'uv': r, 'n': bm @ n, 'tex': skin, 'glow': False, 'clear': False, 'alpha': 1, 'soft': False})
    return out


def armour_quads(pose=None):
    """Plain iron armour over the figure – to see what would poke through it."""
    tex = np.full((8, 8, 4), 255, np.uint8)
    tex[..., :3] = (168, 172, 182)
    tex[::2, :, :3] = (150, 154, 166)
    out = []
    for bone, o, s, g in [('head', (-4, -8, -4), (8, 8, 8), 1.0), ('body', (-4, 0, -2), (8, 12, 4), 1.01), ('rightArm', (-3, -2, -2), (4, 12, 4), 1.0), ('leftArm', (-1, -2, -2), (4, 12, 4), 1.0),
                          ('body', (-4, 7, -2), (8, 5, 4), 0.51), ('rightLeg', (-2, 0, -2), (4, 12, 4), 0.5), ('leftLeg', (-2, 0, -2), (4, 12, 4), 0.5), ('rightLeg', (-2, 6, -2), (4, 6, 4), 1.0), ('leftLeg', (-2, 6, -2), (4, 6, 4), 1.0)]:
        for c, e1, e2, r, n in box_quads({'origin': o, 'size': s, 'uv': (0, 0), 'inflate': g}, 1, 8, 8):
            out.append({'p': np.array(BONES[bone], float) + c, 'e1': e1, 'e2': e2, 'uv': (0, 0, 8, 8), 'n': n, 'tex': tex, 'glow': False, 'clear': False, 'alpha': 1, 'soft': False})
    return out


def render(quads, size, yaw=0.0, pitch=0.0, centre=(0, 8, 0), scale=10.0, over=2, bloom=0.7, flat=False, sun=(-0.42, -0.72, -0.55), ambient=0.62):
    """The faces from one side: yaw 0 = the front, 180 = the back; scale: picture pixels per model pixel. → RGBA picture.
    flat: plain light from the front (for the launcher's pictures of clothes)."""
    w, h = size[0] * over, size[1] * over
    sc = scale * over
    view = rot(math.radians(pitch), 0, 0) @ rot(0, math.radians(yaw), 0)
    sun = view.T @ (np.array(sun) / np.linalg.norm(sun)) if False else np.array(sun) / np.linalg.norm(sun)
    col = np.zeros((h, w, 3))
    alp = np.zeros((h, w))
    dep = np.full((h, w), 1e9)
    glo = np.zeros((h, w, 3))
    c = np.array(centre, float)

    def prep(q):
        p, e1, e2, n = view @ (q['p'] - c), view @ q['e1'], view @ q['e2'], view @ q['n']
        return p, e1, e2, n / max(1e-9, np.linalg.norm(n))

    solid = [q for q in quads if not (q['glow'] or q['clear'])]
    # what glows and has a body next (it is written into the depth), glass and light last, the far ones first
    rest = [q for q in quads if q['glow'] or q['clear']]
    rest.sort(key=lambda q: (q['soft'], -(view @ (q['p'] + (q['e1'] + q['e2']) / 2 - c))[2]))
    for q in solid + rest:
        p, e1, e2, n = prep(q)
        det = e1[0] * e2[1] - e1[1] * e2[0]
        if abs(det) < 1e-6:
            continue
        xs = [p[0], p[0] + e1[0], p[0] + e2[0], p[0] + e1[0] + e2[0]]
        ys = [p[1], p[1] + e1[1], p[1] + e2[1], p[1] + e1[1] + e2[1]]
        x0, x1 = max(0, int(min(xs) * sc + w / 2) - 1), min(w, int(max(xs) * sc + w / 2) + 2)
        y0, y1 = max(0, int(min(ys) * sc + h / 2) - 1), min(h, int(max(ys) * sc + h / 2) + 2)
        if x0 >= x1 or y0 >= y1:
            continue
        gx = (np.arange(x0, x1) + 0.5 - w / 2) / sc - p[0]
        gy = ((np.arange(y0, y1) + 0.5 - h / 2) / sc - p[1])[:, None]
        s = (gx * e2[1] - gy * e2[0]) / det
        t = (e1[0] * gy - e1[1] * gx) / det
        hit = (s >= 0) & (s < 1) & (t >= 0) & (t < 1)
        z = p[2] + s * e1[2] + t * e2[2]
        sub = np.s_[y0:y1, x0:x1]
        hit &= z < dep[sub] - (1e-4 if q['glow'] else 0)
        if not hit.any():
            continue
        u1, v1, u2, v2 = q['uv']
        tex = q['tex']
        tx = np.clip(np.floor(u1 + (u2 - u1) * s), 0, tex.shape[1] - 1).astype(int)
        ty = np.clip(np.floor(v1 + (v2 - v1) * t), 0, tex.shape[0] - 1).astype(int)
        px = tex[ty, tx]
        a = px[..., 3] / 255 * q['alpha']
        if not (q['glow'] or q['clear']):
            hit &= a > 0.1
            a = hit.astype(float)
        else:
            hit &= a > 0.02
            a = np.where(hit, a, 0)
        if not hit.any():
            continue
        if q['glow']:
            light = 1.0
        else:
            nn = n if n[2] < 0 else -n  # both sides are drawn: the one we see
            light = 1.0 if flat else min(1.12, ambient + 0.52 * max(0.0, float(nn @ sun)))
            if flat:
                light = 0.8 + 0.2 * abs(n[2])
        c3 = np.clip(px[..., :3] * light, 0, 255)
        al = a[..., None]
        base, ba = col[sub], alp[sub][..., None]
        outa = al + ba * (1 - al)
        col[sub] = np.where(hit[..., None], (c3 * al + base * ba * (1 - al)) / np.maximum(outa, 1e-6), base)
        alp[sub] = np.where(hit, outa[..., 0], alp[sub])
        if q['glow']:
            glo[sub] = np.where(hit[..., None], c3 * al + glo[sub] * (1 - al), glo[sub])
        else:
            glo[sub] = np.where(hit[..., None], glo[sub] * (1 - al), glo[sub])
        if not q['soft']:
            dep[sub] = np.where(hit & (a > (0.0 if q['glow'] else 0.5)), z, dep[sub])
    def down(a):
        return a.reshape(h // over, over, w // over, over, -1).mean((1, 3))
    pm = down(col * alp[..., None])
    al = down(alp[..., None])[..., 0]
    rgb = pm / np.maximum(al, 1e-6)[..., None]
    if bloom:
        g = down(glo) / 255
        b = sum(ndi.gaussian_filter(g, (r, r, 0)) * k for r, k in ((scale * 0.35, 0.6), (scale * 1.1, 0.55), (scale * 2.6, 0.4))) * bloom
        ba = np.clip(b.max(-1), 0, 1)
        lit = 255 - (255 - rgb) * (1 - np.clip(b, 0, 1) * 0.55)
        outa = al + ba * 0.75 * (1 - al)
        glowc = 255 * b / np.maximum(b.max(-1), 1e-6)[..., None]
        rgb = np.where((outa > 0)[..., None], (lit * al[..., None] + glowc * (outa - al)[..., None]) / np.maximum(outa, 1e-6)[..., None], 0)
        al = outa
    return Image.fromarray(np.dstack([np.clip(rgb, 0, 255), np.clip(al, 0, 1) * 255]).round().astype(np.uint8), 'RGBA')


def mannequin(slim=False):
    """A plain grey-brown figure to hang things on (no player's skin)."""
    s = np.zeros((64, 64, 4), np.uint8)
    rnd = np.random.RandomState(4)

    def paint(u, v, w, h, d, col, bottom=None):
        for x0, y0, ww, hh, k in ((u + d, v, w, d, 1.08), (u + d + w, v, w, d, 0.6), (u, v + d, 2 * d + 2 * w, h, 1.0)):
            n = rnd.uniform(0.94, 1.04, (hh, ww, 1))
            s[y0:y0 + hh, x0:x0 + ww, :3] = np.clip(np.array(col) * k * n, 0, 255)
            s[y0:y0 + hh, x0:x0 + ww, 3] = 255
    skin, hair = (222, 178, 146), (84, 54, 40)
    aw = 3 if slim else 4
    paint(0, 0, 8, 8, 8, skin)
    s[0:8, 8:16, :3] = hair
    s[8:10, 0:32, :3] = hair
    s[8:14, 24:32, :3] = hair
    s[8:13, 0:4, :3] = hair
    s[8:13, 20:24, :3] = hair
    s[12:13, 10:12] = s[12:13, 13:15] = (250, 250, 250, 255)
    s[12:13, 11:12] = s[12:13, 13:14] = (70, 110, 170, 255)
    s[14:15, 11:13, :3] = (176, 120, 100)
    for u, v, w, h, col in ((16, 16, 8, 12, (92, 98, 112)), (0, 16, 4, 12, (58, 62, 76)), (16, 48, 4, 12, (58, 62, 76)), (40, 16, aw, 12, (92, 98, 112)), (32, 48, aw, 12, (92, 98, 112))):
        paint(u, v, w, h, 4, col)
    for u, v in ((40, 16), (32, 48)):
        s[v + 12:v + 16, u:u + 8 + 2 * aw, :3] = skin
    return s
