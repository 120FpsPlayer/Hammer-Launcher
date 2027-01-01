"""Hammer Client's own cosmetics on the boy of the 3D films: the very boxes and pictures of the mod's cosmetics.json, hung on his joints.
    w = Wear(boy, 'wings', 's1phoenix'); w.flap(f, open=1); w.size(k)          (bones: body = his chest, head = his head)"""
import json
from room import *
MODA = os.path.join(ROOT, 'hammer-client/common/src/main/resources/assets/hammerclient'); DATA = json.load(open(os.path.join(MODA, 'cosmetics.json')))['items']
def tex(path, glow, name):
    from PIL import Image
    a = np.asarray(Image.open(path).convert('RGBA')).astype(np.float32) / 255; M = bpy.data.materials.new(name); M.use_nodes = True; nt = M.node_tree; N, L = nt.nodes, nt.links; t = N.new('ShaderNodeTexImage'); t.image = image(name, a); t.interpolation = 'Closest'; b = N['Principled BSDF']
    L.new(t.outputs[0], b.inputs['Base Color']); L.new(t.outputs[1], b.inputs['Alpha']); L.new(t.outputs[0], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = glow; b.inputs['Roughness'].default_value = .55; return M
Q = [((5, 4, 0, 1), 'k p l q', 'wd'), ((2, 3, 7, 6), 'l q m p', 'wd'), ((0, 4, 7, 3), 'j q k r', 'dh'), ((1, 0, 3, 2), 'k q l r', 'wh'), ((5, 1, 2, 6), 'l q n r', 'dh'), ((4, 5, 6, 7), 'n q o r', 'wh')]
def boxes(part, T, density, mats, name):
    V, F, U = [], [], []
    for bx in part['boxes']:
        (w, h, d), g, (u, v) = bx['size'], bx.get('inflate', 0), bx['uv']; x0, y0, z0 = (c - g for c in bx['origin']); x1, y1, z1 = bx['origin'][0] + w + g, bx['origin'][1] + h + g, bx['origin'][2] + d + g; mi = bx.get('mirror')
        if mi: x0, x1 = x1, x0
        C = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]; P = dict(j=u, k=u + d, l=u + d + w, m=u + d + 2 * w, n=u + 2 * d + w, o=u + 2 * d + 2 * w, p=v, q=v + d, r=v + d + h); S = dict(w=w, h=h, d=d)
        for cs, e, need in Q:
            if not all(S[c] > 0 for c in need): continue
            u1, v1, u2, v2 = (P[c] for c in e.split()); uv = [(u2, v1), (u1, v1), (u1, v2), (u2, v2)]; n = len(V); idx = range(3, -1, -1) if mi else range(4)
            V += [C[cs[i]] for i in idx]; U += [(uv[i][0] * density / T[0], 1 - uv[i][1] * density / T[1]) for i in idx]; F.append((n, n + 1, n + 2, n + 3))
    me = bpy.data.meshes.new(name); me.from_pydata(V, [], F); uv = me.uv_layers.new(); uv.data.foreach_set('uv', np.array(U, np.float32).ravel()); me.materials.append(mats[1 if part.get('glow') else 0]); me.update(); return bpy.data.objects.new(name, me)
class Wear:
    def __init__(s, b, slot, id, glow=.05, shine=.5, parent=None):
        it = next(x for x in DATA if x['slot'] == slot and x['id'] == id); f = it.get('file') or next(n for n in (f'{slot}_{id}', id) if os.path.exists(f'{MODA}/textures/cosmetics/{n}.png')); m = [tex(f'{MODA}/textures/cosmetics/{f}.png', g, f'{slot}{g}') for g in (glow, shine)]
        s.it, s.parts, s.groups = it, [], {}; par = it['parts']
        for p in par:
            bone = p['bone']
            if p.get('parent') is None:
                if bone not in s.groups: s.groups[bone] = e = empty((0, 0, 12 * PX) if bone == 'body' else (0, 0, 0), parent or (b.chest if bone == 'body' else b.head)); e.rotation_euler = (-math.pi / 2, 0, 0); e.scale = (PX,) * 3
                up, at = s.groups[bone], p['pivot']
            else: q = par[p['parent']]; up, at = s.parts[p['parent']], [a - c for a, c in zip(p['pivot'], q['pivot'])]
            e = empty(at, up); e.rotation_euler = tuple(math.radians(v) for v in p.get('rot', (0, 0, 0))); s.parts.append(e); o = boxes(p, it['texture'], it.get('density', 1), m, slot); link(o, e); k = p.get('scale', 1); o.scale = (k,) * 3; s.parts[-1]['n'] = len(s.parts)
    def size(s, k):
        for g in s.groups.values(): g.scale = (PX * max(k, .0001),) * 3
    def flap(s, beat, open=0., amp=6., curl=.55, lift=.35):
        """beat in radians; open 0 = folded back at rest, 1 = wide in the air."""
        for p, e in zip(s.it['parts'], s.parts):
            a = p.get('anim', '')
            if a[:4] not in ('flap', 'fold'): continue
            k = 1 if a.endswith('L') else -1; seg = 0 if a[:4] == 'flap' else max(1, p.get('phase', 1)); w = lambda q: math.sin(beat - .55 * q); l = lambda q: math.sin(beat - .55 * q - .7)
            if seg == 0: sw = max(34 + (12 - 34) * open, amp - 3); e.rotation_euler = (0, math.radians(-(sw - amp * w(0)) * k), math.radians(-(7 + 5 * open + lift * amp * l(0)) * k))
            else: e.rotation_euler = (0, math.radians(-((7 - 5 * open) - curl * amp * (w(seg) - w(seg - 1))) * k), math.radians(-(.5 * curl * lift * amp * (l(seg) - l(seg - 1))) * k))
    def all(s): return [*s.parts, *s.groups.values()]
