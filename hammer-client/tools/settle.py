"""The last touch on every cosmetic before it is written (gen_cosmetics.py): no two faces share one place.

The owner's recording of 29 December: glasses and everything of glass flickered. A pair of glasses is a sheet without any
thickness, so its front and its back lay in the very same place and the picture jumped between them; a lens lay exactly on
the second layer of the skin. The computer cannot tell which of two such faces is in front – it guesses anew for every
pixel and every picture, in the launcher and in the game alike. So here
  * a flat box gets a thickness of a hair (its `inflate`; both programs draw a box that way anyway),
  * a face that lies in another one looking the same way – of the same thing, or of the player's skin and its second
    layer – moves out by a hair: what is drawn later lies on top.
A hair is 0.03 – 0.04 of a pixel of the skin: far too little to see, plenty for the depth of any graphics card."""
import numpy as np

HAIR = 0.03  # half of a sheet's thickness, in pixels of the skin
STEP = 0.04  # how far a face moves out of another one
NEAR = 0.03  # faces nearer than this fight
# the player: the skin's boxes and how far its second layer stands off (Minecraft's own model)
SKIN = {
    'head': ((-4, -8, -4), (8, 8, 8), 0.5), 'body': ((-4, 0, -2), (8, 12, 4), 0.25),
    'rightArm': ((-3, -2, -2), (4, 12, 4), 0.25), 'leftArm': ((-1, -2, -2), (4, 12, 4), 0.25),
    'rightLeg': ((-2, 0, -2), (4, 12, 4), 0.25), 'leftLeg': ((-2, 0, -2), (4, 12, 4), 0.25),
}
# what a boat's and a horse's things lie on (gen_big_boats.py, gen_big_horses.py): the game's hull, the horse's body – with the saddle and the armour it may wear
RIDES = {
    'boat': (((8, -3, -14), (2, 6, 28), 0), ((-10, -3, -14), (2, 6, 28), 0), ((-8, -3, -16), (16, 6, 2), 0), ((-9, -3, 14), (18, 6, 2), 0), ((-8, 3, -14), (16, 3, 28), 0)),
    'horse': (((-5, 3, -12), (10, 10, 22), 0.05), ((-5, 3, -12), (10, 10, 22), 0.1), ((-5, 3, -4), (10, 9, 9), 0.5)),
}
X, Y, Z = np.eye(3)


def turned(rot):
    """The game's order: x first, then y, then z."""
    a, b, c = np.radians(rot)
    rx = np.array([[1, 0, 0], [0, np.cos(a), -np.sin(a)], [0, np.sin(a), np.cos(a)]])
    ry = np.array([[np.cos(b), 0, np.sin(b)], [0, 1, 0], [-np.sin(b), 0, np.cos(b)]])
    rz = np.array([[np.cos(c), -np.sin(c), 0], [np.sin(c), np.cos(c), 0], [0, 0, 1]])
    return rz @ ry @ rx


def faces(b, pic, k):
    """The drawn sides of a box in its part's own space: (direction, its pixels, a corner, along the picture, down it)."""
    (w, h, d), (u, v), f = b['size'], b['uv'], b.get('inflate', 0)
    o, s = np.array(b['origin'], float) - f, np.array([w, h, d], float) + 2 * f
    out = []
    for n, fu, fv, fw, fh, at, right, down in (
            (-Y, u + d, v, w, d, Z, X, -Z), (Y, u + d + w, v, w, d, Y + Z, X, -Z), (-X, u, v + d, d, h, Z, -Z, Y),
            (-Z, u + d, v + d, w, h, 0 * X, X, Y), (X, u + d + w, v + d, d, h, X, Z, Y), (Z, u + 2 * d + w, v + d, w, h, X + Z, -X, Y)):
        a, c = round(fw * k), round(fh * k)
        if a < 1 or c < 1:
            continue
        px = pic if pic.ndim == 2 else pic[round(fv * k):round(fv * k) + c, round(fu * k):round(fu * k) + a, 3]
        if pic.ndim != 2 and (px.shape != (c, a) or not (px > 24).any()):
            continue
        out.append((n, px[:, ::-1] if b.get('mirror') else px, o + at * s, right * s, down * s))
    return out


def placed(entry, pic):
    """Every side of the thing as it stands at rest: (part, box, bone, direction, pixels, corner, right, down)."""
    out = []
    for pi, p in enumerate(entry['parts']):
        if p.get('anim') == 'blink':
            continue  # (eyelids: there only while they shut)
        m, at, scale = turned(p.get('rot', [0, 0, 0])) * p.get('scale', 1), np.array(p['pivot'], float), p.get('scale', 1)
        for bi, b in enumerate(p['boxes']):
            sides = faces(b, pic, entry['density'])
            # (a box with a hole in a side, or without one of its six sides: its inner sides can be seen)
            hollow = min(b['size']) > 0 and (p.get('clear', False) or any((px <= 24).any() for _, px, *_ in sides))
            out += [(pi, bi, p['bone'], m @ n / scale, px, m @ o + at, m @ r, m @ d, p.get('arms'), hollow) for n, px, o, r, d in sides]
    return out


def skin_sides(bones, slot=None):
    """The player's own sides, both layers – a cosmetic never lies exactly in one of them. A boat's, a horse's: the hull's, the body's."""
    whole = np.full((1, 1), 255)
    out = []
    for bone, (corner, size, off) in [(b, SKIN[b]) for b in sorted(bones & SKIN.keys())] + [('root', r) for r in RIDES.get(slot, ())]:
        for grow in (0, off) if off else (0,):
            b = {'origin': corner, 'size': size, 'uv': (0, 0), 'inflate': grow}
            (w, h, d), o, s = size, np.array(corner, float) - grow, np.array(size, float) + 2 * grow
            for n, at, right, down in ((-Y, Z, X, -Z), (Y, Y + Z, X, -Z), (-X, Z, -Z, Y), (-Z, 0 * X, X, Y), (X, X, Z, Y), (Z, X + Z, -X, Y)):
                out.append((-1, b['inflate'], bone, n, whole, o + at * s, right * s, down * s, None, False))
    return out


def shared(a, b):
    """How much of side `a` (in pixels of its picture) lies in side `b`, both drawn there – and both seen: looking the same
    way, or one of them the inner side of a box one looks into (goggles, a frame: its back lay in the player's face)."""
    if a[2] != b[2] or (a[8] and b[8] and a[8] != b[8]):
        return 0
    same = a[3] @ b[3]
    if same < 0.9999 and not (same < -0.9999 and (a[9] or b[9])):
        return 0
    # (quickly: planes further apart than that never touch – the sides are parallel)
    if abs((a[5] - b[5]) @ b[3]) >= NEAR:
        return 0
    h, w = a[4].shape
    ys, xs = np.nonzero(a[4] > 24)
    pts = a[5] + np.outer((xs + 0.5) / w, a[6]) + np.outer((ys + 0.5) / h, a[7]) - b[5]
    u, v = pts @ b[6] / (b[6] @ b[6]), pts @ b[7] / (b[7] @ b[7])
    on = (u > 0) & (u < 1) & (v > 0) & (v < 1)
    if not on.any():
        return 0
    bh, bw = b[4].shape
    return int((b[4][(v[on] * bh).astype(int), (u[on] * bw).astype(int)] > 24).sum())


def fights(entry, pic):
    """[(part, box) of the one on top, what it lies in, how many pixels] – every pair of sides that share a place."""
    own = placed(entry, pic)
    all_ = skin_sides({s[2] for s in own}, entry['slot']) + own
    first = len(all_) - len(own)
    # (light laid over light leaves no depth behind, and what circles never stands where it stands at rest: those do not fight)
    light = [p.get('anim') == 'orbit' or (p.get('glow', entry.get('glow', False)) and p.get('anim') in ('glow', 'glint', 'pulse')) for p in entry['parts']]
    out = []
    for i in range(first, len(all_)):
        for j in range(i):
            a, b = all_[i], all_[j]
            if a[:2] == b[:2] or (light[a[0]] and b[0] >= 0 and light[b[0]]):
                continue
            n = shared(a, b)
            if n:
                out.append((a[:2], b[:2], n))
    return out


def settle(entry, pic):
    """Changes the boxes' `inflate` where it is needed. entry: an item as it stands in cosmetics.json, pic: its texture (RGBA)."""
    pic = np.asarray(pic.convert('RGBA') if hasattr(pic, 'convert') else pic)
    for p in entry['parts']:
        for b in p['boxes']:
            if min(b['size']) == 0 and b.get('inflate', 0) * p.get('scale', 1) < HAIR:
                b['inflate'] = round(HAIR / p.get('scale', 1), 4)
    for _ in range(14):
        under = {}
        for a, b, _ in fights(entry, pic):
            under.setdefault(a, set()).add(b)
        if not under:
            break
        # each box as few steps out as its neighbours allow (a ring of twelve pieces needs two or three, not a staircase)
        level = {}
        for box in sorted(under):
            taken = {level.get(b, 0) for b in under[box]}
            level[box] = next(n for n in range(len(taken) + 1) if n not in taken)
        for (pi, bi), n in level.items():
            p = entry['parts'][pi]
            p['boxes'][bi]['inflate'] = round(p['boxes'][bi].get('inflate', 0) + n * STEP / p.get('scale', 1), 4)
    return entry


def hips(entry):
    """A pet that sits leans its body back on straight front legs, and a gap opened between its belly and their tops (seen in
    the game on 29 December, looking for things that hang in the air). Every leg of a trotting pet goes on a little way
    inside the body, a bit thinner than the leg: nobody sees it standing, and sitting it fills the gap."""
    if entry['slot'] != 'pet' or entry.get('move') != 'walk' or entry.get('gait', 'trot') != 'trot':
        return
    for p in entry['parts']:
        if p.get('anim') in ('legFL', 'legFR', 'legBL', 'legBR'):
            leg = p['boxes'][0]
            (x, y, z), (w, h, d) = leg['origin'], leg['size']
            hip = dict(leg, origin=[x, round(y - 1.4, 4), z], size=[w, min(2, h), d], inflate=round(leg.get('inflate', 0) - 0.2, 4))
            p['boxes'].append(hip)


def windows(entry, px):
    """A thin box with a hole in its front (a visor, a frame, goggles) has no rim over the hole: seen from the front that rim
    was a dark line straight across the player's face (the owner's knight's helmet, 29 December). Clears it in the texture
    (an array, RGBA) and says how many of its pixels went."""
    k, gone = entry['density'], 0
    for p in entry['parts']:
        for b in p['boxes']:
            (w, h, d), (u, v) = b['size'], b['uv']
            if not 0 < d * p.get('scale', 1) <= 1.1 or w * k < 1 or h * k < 1:
                continue
            n = lambda c: round(c * k)  # noqa: E731
            front = px[n(v + d):n(v + d) + n(h), n(u + d):n(u + d) + n(w), 3] > 24
            back = px[n(v + d):n(v + d) + n(h), n(u + 2 * d + w):n(u + 2 * d + w) + n(w), 3][:, ::-1] > 24
            if front.shape != back.shape or not front.any():
                continue
            solid = front | back
            for area, seen in ((px[n(v):n(v) + n(d), n(u + d):n(u + d) + n(w)], solid[0][None, :]), (px[n(v):n(v) + n(d), n(u + d + w):n(u + d + w) + n(w)], solid[-1][None, :]),
                               (px[n(v + d):n(v + d) + n(h), n(u):n(u) + n(d)], solid[:, 0][:, None]), (px[n(v + d):n(v + d) + n(h), n(u + d + w):n(u + d + w) + n(d)], solid[:, -1][:, None])):
                if area.size == 0:
                    continue
                hole = np.broadcast_to(~seen, area.shape[:2]) & (area[..., 3] > 24)
                gone += int(hole.sum())
                area[hole] = 0
    return gone
