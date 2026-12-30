"""The room of TikTok #22 and the boy who lives in it – everything is built here from boxes and numbers (Blender's `bpy`, see
tools/scenes/README.md for the installation). Metres, z up; the desk stands at the wall y = 2.2, the boy looks along +y.
Nothing of Minecraft's and nobody real: the boy, his face and his hoodie are our own."""
import bpy, math, os, random, sys
import numpy as np
from mathutils import Vector, Matrix, Euler
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..')); WORK = os.path.join(HERE, '..', 'work', 'story')
A = os.path.join(ROOT, 'hammer-launcher/src/renderer/assets')
sys.path.insert(0, os.path.join(ROOT, 'tools', 'scenes'))
PX = 0.056                                               # one pixel of the boy in metres
ORANGE, GOLD, PURPLE, CYAN = 'ff7a1c', 'ffb340', '8a3cff', '33c8ff'
def hx(s): return np.array([int(s[i:i + 2], 16) for i in (0, 2, 4)], float) / 255
def lin(c): return tuple(float(v) for v in (hx(c) if isinstance(c, str) else np.asarray(c, float)) ** 2.2)
def link(o, parent=None):
    bpy.context.collection.objects.link(o)
    if parent is not None: o.parent = parent
    return o
def empty(at=(0, 0, 0), parent=None, name='e'):
    o = bpy.data.objects.new(name, None); o.location = at; return link(o, parent)
def image(name, arr):
    arr = np.asarray(arr, np.float32); arr = np.dstack([arr, np.ones(arr.shape[:2], np.float32)]) if arr.shape[2] == 3 else arr
    h, w = arr.shape[:2]; b = bpy.data.images.new(name, w, h, alpha=True); b.pixels.foreach_set(arr[::-1].ravel()); b.pack(); return b

# ── materials ──
CACHE = {}
def mat(color='888888', rough=.5, metal=0.0, glow=0.0, bump=0.0, scale=40, coat=0.0, key=None, noise=0.0):
    k = key or (str(color), rough, metal, glow, bump, scale, coat, noise)
    if k in CACHE: return CACHE[k]
    M = bpy.data.materials.new('m'); M.use_nodes = True; nt = M.node_tree; N, L = nt.nodes, nt.links; b = N['Principled BSDF']; c = lin(color) + (1,)
    b.inputs['Base Color'].default_value = c; b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal; b.inputs['Coat Weight'].default_value = coat
    if glow: b.inputs['Emission Color'].default_value = c; b.inputs['Emission Strength'].default_value = glow
    if bump or noise:
        tc = N.new('ShaderNodeTexCoord'); n = N.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = 5; L.new(tc.outputs['Object'], n.inputs['Vector'])
        if bump: bp = N.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = bump; bp.inputs['Distance'].default_value = .01; L.new(n.outputs[0], bp.inputs['Height']); L.new(bp.outputs[0], b.inputs['Normal'])
        if noise:
            r = N.new('ShaderNodeValToRGB'); e = r.color_ramp.elements; e[0].position = .3; e[1].position = .7; e[0].color = tuple(v * (1 - noise) for v in c[:3]) + (1,); e[1].color = tuple(min(1, v * (1 + noise)) for v in c[:3]) + (1,); L.new(n.outputs[0], r.inputs[0]); L.new(r.outputs[0], b.inputs['Base Color'])
    CACHE[k] = M; return M
def emit(color, power):
    """A light one sees. power may be animated: M['node'].inputs[1]"""
    M = bpy.data.materials.new('emit'); M.use_nodes = True; nt = M.node_tree; nt.nodes.clear(); e = nt.nodes.new('ShaderNodeEmission'); e.name = 'E'; e.inputs[0].default_value = lin(color) + (1,); e.inputs[1].default_value = power; o = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(e.outputs[0], o.inputs[0]); return M
def wood(c0, c1, scale=2.2, rough=.42, stretch=(1, 9, 9), coat=.15):
    M = bpy.data.materials.new('wood'); M.use_nodes = True; nt = M.node_tree; N, L = nt.nodes, nt.links; b = N['Principled BSDF']; tc = N.new('ShaderNodeTexCoord'); mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = stretch; n = N.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = 8; n.inputs['Distortion'].default_value = .6
    r = N.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].position = .32; r.color_ramp.elements[1].position = .68; r.color_ramp.elements[0].color = lin(c0) + (1,); r.color_ramp.elements[1].color = lin(c1) + (1,)
    L.new(tc.outputs['Object'], mp.inputs[0]); L.new(mp.outputs[0], n.inputs['Vector']); L.new(n.outputs[0], r.inputs[0]); L.new(r.outputs[0], b.inputs['Base Color']); bp = N.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = .12; bp.inputs['Distance'].default_value = .01; L.new(n.outputs[0], bp.inputs['Height']); L.new(bp.outputs[0], b.inputs['Normal'])
    b.inputs['Roughness'].default_value = rough; b.inputs['Coat Weight'].default_value = coat; b.inputs['Coat Roughness'].default_value = .2; return M
def glass(tint='20242a', share=.10):
    M = bpy.data.materials.new('glass'); M.use_nodes = True; nt = M.node_tree; N, L = nt.nodes, nt.links; N.clear(); o = N.new('ShaderNodeOutputMaterial'); t = N.new('ShaderNodeBsdfTransparent'); t.inputs[0].default_value = (.82, .84, .88, 1); g = N.new('ShaderNodeBsdfGlossy'); g.inputs['Roughness'].default_value = .03; f = N.new('ShaderNodeFresnel'); f.inputs[0].default_value = 1.45; m = N.new('ShaderNodeMixShader'); L.new(f.outputs[0], m.inputs[0]); L.new(t.outputs[0], m.inputs[1]); L.new(g.outputs[0], m.inputs[2]); L.new(m.outputs[0], o.inputs[0]); return M
def picmat(img, glow=1.0, rough=.35, closest=False, seq=None, only=False):
    """A picture; seq = (folder pattern, number of frames): a film on a screen. The strength is node 'P', the picture node 'T'."""
    M = bpy.data.materials.new('pic'); M.use_nodes = True; nt = M.node_tree; N, L = nt.nodes, nt.links; t = N.new('ShaderNodeTexImage'); t.name = 'T'; t.image = img if not isinstance(img, str) else bpy.data.images.load(img, check_existing=True); t.interpolation = 'Closest' if closest else 'Cubic'
    if seq: t.image.source = 'SEQUENCE'; t.image_user.frame_duration = seq; t.image_user.use_auto_refresh = True; t.image_user.frame_start = 1
    b = N['Principled BSDF']; b.inputs['Roughness'].default_value = rough
    if only: b.inputs['Base Color'].default_value = (.004, .004, .005, 1)
    else: L.new(t.outputs[0], b.inputs['Base Color'])
    if glow: L.new(t.outputs[0], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = glow
    return M

# ── shapes ──
def bevel(o, w=.006, seg=2):
    if w: m = o.modifiers.new('b', 'BEVEL'); m.width = w; m.segments = seg; m.limit_method = 'ANGLE'; m.harden_normals = False
    for p in o.data.polygons: p.use_smooth = True
    m = o.modifiers.new('w', 'WEIGHTED_NORMAL'); m.keep_sharp = True; return o
QUADS = [((0, -1, 0), [(0, 0, 0), (1, 0, 0), (1, 0, 1), (0, 0, 1)]), ((0, 1, 0), [(1, 1, 0), (0, 1, 0), (0, 1, 1), (1, 1, 1)]), ((-1, 0, 0), [(0, 1, 0), (0, 0, 0), (0, 0, 1), (0, 1, 1)]), ((1, 0, 0), [(1, 0, 0), (1, 1, 0), (1, 1, 1), (1, 0, 1)]), ((0, 0, 1), [(0, 0, 1), (1, 0, 1), (1, 1, 1), (0, 1, 1)]), ((0, 0, -1), [(0, 1, 0), (1, 1, 0), (1, 0, 0), (0, 0, 0)])]
FRONT, BACK, LEFT, RIGHT, TOP, BOTTOM = range(6)
CUBE = [(0, 0, 0), (1, 0, 0), (1, 1, 0), (0, 1, 0), (0, 0, 1), (1, 0, 1), (1, 1, 1), (0, 1, 1)]
def box(x0, y0, z0, x1, y1, z1, m, bev=.006, parent=None, faces=None, name='box'):
    """A box with bevelled edges. m: a material, or a list of six (FRONT …)"""
    V = [(x0 + (x1 - x0) * a, y0 + (y1 - y0) * b, z0 + (z1 - z0) * c) for a, b, c in CUBE]; F, U = [], []
    for _, cs in QUADS: F.append(tuple(CUBE.index(c) for c in cs)); U += [(0, 0), (1, 0), (1, 1), (0, 1)]
    me = bpy.data.meshes.new(name); me.from_pydata(V, [], F); uv = me.uv_layers.new(); uv.data.foreach_set('uv', np.array(U, np.float32).ravel())
    ms = m if isinstance(m, (list, tuple)) else [m]
    for q in ms: me.materials.append(q)
    if len(ms) == 6: me.polygons.foreach_set('material_index', list(range(6)))
    me.update(); o = link(bpy.data.objects.new(name, me), parent); return bevel(o, bev)
def cyl(at, r, h, m, axis='Z', seg=32, parent=None, bev=.003, r2=None):
    bpy.ops.mesh.primitive_cone_add(vertices=seg, radius1=r, radius2=r if r2 is None else r2, depth=h, location=(0, 0, 0)); o = bpy.context.object; o.data.transform({'Z': Matrix(), 'X': Matrix.Rotation(math.pi / 2, 4, 'Y'), 'Y': Matrix.Rotation(math.pi / 2, 4, 'X')}[axis]); o.location = at; o.data.materials.append(m); o.parent = parent; return bevel(o, bev)
def torus(at, R, r, m, axis='Z', parent=None, seg=40):
    bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, major_segments=seg, minor_segments=10, location=(0, 0, 0)); o = bpy.context.object; o.data.transform({'Z': Matrix(), 'X': Matrix.Rotation(math.pi / 2, 4, 'Y'), 'Y': Matrix.Rotation(math.pi / 2, 4, 'X')}[axis]); o.location = at; o.data.materials.append(m); o.parent = parent
    for p in o.data.polygons: p.use_smooth = True
    return o
def plane(at, w, h, m, rot=(math.pi / 2, 0, 0), parent=None):
    me = bpy.data.meshes.new('pl'); me.from_pydata([(-w / 2, -h / 2, 0), (w / 2, -h / 2, 0), (w / 2, h / 2, 0), (-w / 2, h / 2, 0)], [], [(0, 1, 2, 3)]); uv = me.uv_layers.new(); uv.data.foreach_set('uv', np.array([(0, 0), (1, 0), (1, 1), (0, 1)], np.float32).ravel()); me.materials.append(m); me.update(); o = link(bpy.data.objects.new('pl', me), parent); o.location = at; o.rotation_euler = rot; return o
def area(at, look, color, power, size=1.0, size_y=None, parent=None):
    l = bpy.data.lights.new('a', 'AREA'); l.color = lin(color); l.energy = power; l.size = size
    if size_y: l.shape = 'RECTANGLE'; l.size_y = size_y
    o = link(bpy.data.objects.new('a', l), parent); o.location = at; o.rotation_euler = (Vector(look) - Vector(at)).to_track_quat('-Z', 'Y').to_euler(); o.visible_camera = False; return o
def lamp(at, color, power, r=.03, parent=None):
    l = bpy.data.lights.new('p', 'POINT'); l.color = lin(color); l.energy = power; l.shadow_soft_size = r; o = link(bpy.data.objects.new('p', l), parent); o.location = at; o.visible_camera = False; return o

# ── pictures made here ──
def city(w=512, h=384, seed=4):
    """The town at night behind the window, with snow in the air."""
    r = np.random.RandomState(seed); im = np.zeros((h, w, 3)); y = np.linspace(0, 1, h)[:, None, None]; im[:] = hx('0c1430') * (1 - y) + hx('5a4a86') * y; im += (np.clip(y - .62, 0, 1) ** 1.4 * 1.5) * hx('ff9a6a')
    for layer, (dark, base, amp) in enumerate((('2a2b55', .50, .22), ('15183a', .64, .26), ('090b1e', .80, .16))):
        x = 0
        while x < w:
            bw = r.randint(22, 58); t = int(h * (base - amp * r.rand())); im[t:, x:x + bw] = hx(dark)
            for wy in range(t + 6, h - 4, 9):
                for wx in range(x + 4, min(w, x + bw) - 4, 8):
                    if r.rand() < .34 + layer * .06: im[wy:wy + 4, wx:wx + 3] = hx(('ffcf7a', 'ffb45a', 'ffe6b0', '9ad0ff')[r.randint(4)]) * (.6 + .5 * r.rand())
            x += bw + r.randint(0, 8)
    for _ in range(420):
        a, b, s = r.randint(0, h - 3), r.randint(0, w - 3), r.randint(1, 4); im[a:a + s, b:b + s] = im[a:a + s, b:b + s] * .35 + .65 * hx('dfe8ff')
    return np.clip(im, 0, 1)
def hammer_grid():
    """Our hammer, 16×16, seen from the side: the emblem of the hoodie, the mousepad and the poster."""
    g = ['................', '...oooooooo.....', '..oggggggggoo...', '.oGgggggggggDo..', '.oGGgggggggDDo..', '.oGGgggggggDDo..', '.oDGgggggggDDo..', '..oDDDDDDDDoo...', '...oooowwooo....', '.......ww.......', '.......wW.......', '.......ww.......', '.......wW.......', '.......ww.......', '.......oo.......', '................']
    c = {'o': '8a3a10', 'g': 'ffb02e', 'G': 'ffd878', 'D': 'e8790f', 'w': 'c88a55', 'W': '86502c'}; return g, c
def emblem(bg, k=8, size=32, off=(8, 8)):
    im = np.zeros((size, size, 4)); im[:] = tuple(hx(bg)) + (1,)
    g, c = hammer_grid()
    for y, row in enumerate(g):
        for x, ch in enumerate(row):
            if ch != '.': im[off[1] + y, off[0] + x, :3] = hx(c[ch])
    return np.kron(im, np.ones((k, k, 1)))

# ── the boy ──
def cloth(c, seed, w, h, spread=.07):
    r = np.random.RandomState(seed); im = np.ones((h, w, 3)) * hx(c); return np.clip(im * (1 + (r.rand(h, w, 1) - .5) * 2 * spread), 0, 1)
SKIN, HOOD, DARK, JEANS, HAIR, SHOE = 'e6ab82', '26232b', '17151b', '2f3c5c', '5a3420', 'eceef2'
def pixbox(size, faces, parent, at=(0, 0, 0), bev=.012, rough=.8, g=0.0, name='part', bump=.25):
    """A box of the boy in pixels (w, d, h) round its middle, one little picture per side (rows from the top)."""
    w, d, h = size; ms = []
    for i in range(6):
        f = faces.get(i, faces.get('*')); M = picmat(image(name, f), 0, rough, True, only=False); ms.append(M)
        if bump:
            nt = M.node_tree; n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 260; bp = nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = bump; bp.inputs['Distance'].default_value = .002; tc = nt.nodes.new('ShaderNodeTexCoord'); nt.links.new(tc.outputs['Object'], n.inputs['Vector']); nt.links.new(n.outputs[0], bp.inputs['Height']); nt.links.new(bp.outputs[0], nt.nodes['Principled BSDF'].inputs['Normal'])
    o = box((-w / 2 - g) * PX, (-d / 2 - g) * PX, (-h / 2 - g) * PX, (w / 2 + g) * PX, (d / 2 + g) * PX, (h / 2 + g) * PX, ms, bev, parent, name=name); o.location = at; return o
def limb(c, seed, w, h, d): return {FRONT: cloth(c, seed, w, h), BACK: cloth(c, seed + 1, w, h), LEFT: cloth(c, seed + 2, d, h), RIGHT: cloth(c, seed + 3, d, h), TOP: cloth(c, seed + 4, w, d), BOTTOM: cloth(c, seed + 5, w, d)}
class Boy:
    """He looks along -y in his own space (root); `pose()` takes angles in degrees. Every joint is an empty: x = forward / back."""
    def __init__(s, at=(0, 0, 0), yaw=180):
        p = PX; s.root = empty(at, name='boy'); s.root.rotation_euler = (0, 0, math.radians(yaw))
        s.hips = empty((0, 0, 14 * p), s.root); s.chest = empty((0, 0, 0), s.hips)
        # the body: a hoodie with a pocket, strings and the hammer on the back
        fr = cloth(HOOD, 1, 16, 24); fr[14:21, 3:13] = cloth('302c37', 2, 10, 7); fr[13, 3:13] = hx('423d4c') ; fr[2:9, 6] = hx('ff8a2a'); fr[2:8, 9] = hx('ff8a2a'); fr[22:, :] = cloth('ff7a1c', 3, 16, 2)
        bk = cloth(HOOD, 4, 16, 24); g, c = hammer_grid()
        for y, row in enumerate(g):
            for x, ch in enumerate(row):
                if ch != '.': bk[y + 5, x] = hx(c[ch])
        bk[22:, :] = cloth('ff7a1c', 5, 16, 2); sd = cloth(HOOD, 6, 8, 24); sd[22:, :] = cloth('ff7a1c', 7, 8, 2)
        pixbox((8, 4, 12), {FRONT: fr, BACK: bk, LEFT: sd, RIGHT: sd, TOP: cloth(HOOD, 8, 8, 4), BOTTOM: cloth(HOOD, 9, 8, 4)}, s.chest, (0, 0, 6 * p), .02, .9, name='body')
        pixbox((7.4, 2.4, 2.6), {'*': cloth('302c37', 10, 8, 4)}, s.chest, (0, 2.0 * p, 11.6 * p), .03, .9, name='hood'); pixbox((7.0, 1.0, 1.6), {'*': cloth('ff7a1c', 12, 8, 2)}, s.chest, (0, 1.5 * p, 12.2 * p), .02, .9, name='hoodin')
        # the head
        s.neck = empty((0, 0, 12 * p), s.chest); s.head = empty((0, 0, 0), s.neck)
        sk = lambda seed, w=8, h=8: cloth(SKIN, seed, w, h, .025)
        f = sk(20); f[4, 3:5] = hx('d8946c'); f[3, 3:5] = hx('eebb95'); f[5, 0:2] = f[5, 0:2] * .5 + hx('f09a86') * .5; f[5, 6:8] = f[5, 6:8] * .5 + hx('f09a86') * .5
        hd = pixbox((8, 8, 8), {FRONT: f, BACK: sk(21), LEFT: sk(22), RIGHT: sk(23), TOP: sk(24), BOTTOM: sk(25)}, s.head, (0, 0, 4 * p), .016, .55, name='head', bump=.05)
        for m in hd.data.materials: n = m.node_tree.nodes['Principled BSDF']; n.inputs['Subsurface Weight'].default_value = .16; n.inputs['Subsurface Radius'].default_value = (1, .35, .2); n.inputs['Subsurface Scale'].default_value = .02     # skin lets a little light in
        hair = lambda seed, w, h: cloth(HAIR, seed, w, h, .16)
        for i, (sz, at_) in enumerate((((8.9, 8.9, 2.0), (0, 0, 7.45)), ((8.9, 1.4, 7.0), (0, 3.75, 3.9)), ((1.2, 5.4, 4.0), (-3.85, 1.7, 5.4)), ((1.2, 5.4, 4.0), (3.85, 1.7, 5.4)), ((3.0, 1.2, 1.5), (-2.95, -3.95, 6.1)), ((2.2, 1.2, 1.0), (-.6, -3.95, 6.35)), ((3.2, 1.2, 1.6), (2.85, -3.95, 6.05)), ((3.2, 2.8, 1.1), (1.1, -1.6, 8.8)), ((2.6, 3.0, .9), (-1.9, .7, 8.7)), ((2.4, 2.4, .8), (2.1, 1.9, 8.6)))):
            w, d, h = (max(1, round(v)) for v in sz); pixbox(sz, {'*': hair(30 + i, max(w, d), h)}, s.head, tuple(v * p for v in at_), .014, .62, name='hair', bump=.5)
        # the face: eyes with lids, brows, a mouth of three shapes
        W, I, K = mat('f4f6fb', .45), mat('3a7fd0', .5), mat('0c0f18', .5); y = -4.02 * p; s.eyes, s.pupils, s.lids, s.brows = [], [], [], []
        for k in (-1, 1):
            e = empty((k * 2.0 * p, y, 3.95 * p), s.head); s.eyes.append(e); box(-1.0 * p, -.002, -.62 * p, 1.0 * p, .01, .62 * p, W, .002, e)
            q = empty((0, 0, 0), e); s.pupils.append(q); box(-.52 * p, -.0055, -.6 * p, .52 * p, .004, .6 * p, I, .002, q); box(-.26 * p, -.0085, -.4 * p, .26 * p, .002, .4 * p, K, .001, q); box(.06 * p, -.011, .12 * p, .34 * p, 0, .42 * p, mat('ffffff', .2, glow=1.6), 0, q)
            l = empty((0, 0, .66 * p), e); s.lids.append(l); box(-1.06 * p, -.012, -1.0 * p, 1.06 * p, .006, 0, mat('d99b73', .6), .002, l)
            b = empty((k * 2.0 * p, y - .006, 5.05 * p), s.head); s.brows.append(b); box(-1.1 * p, -.006, -.22 * p, 1.1 * p, .008, .22 * p, mat('47281a', .8), .003, b)
        s.mouth = empty((0, y, 1.5 * p), s.head); s.mbox = box(-1.0 * p, -.003, -.5 * p, 1.0 * p, .008, .5 * p, mat('5a1f22', .5), .004, s.mouth); s.teeth = empty((0, -.002, .32 * p), s.mouth); box(-.86 * p, -.005, -.16 * p, .86 * p, .006, .16 * p, mat('fbf7f0', .3), .002, s.teeth); s.tongue = empty((0, -.002, -.3 * p), s.mouth); box(-.5 * p, -.004, -.16 * p, .5 * p, .006, .16 * p, mat('e0645e', .4), .003, s.tongue)
        # headphones
        s.phones = empty((0, 0, 0), s.head); M = mat('1a1a20', .35, .1, coat=.4); s.ring = emit(ORANGE, 0)
        for a in range(9):
            t = math.pi * (a + .5) / 9; o = box(-.052, -.03, -.016, .052, .03, .016, M, .01, s.phones); o.location = (math.cos(t) * 4.95 * p, .5 * p, (4.6 + math.sin(t) * 5.0) * p); o.rotation_euler = (0, -t + math.pi / 2, 0)
        for k in (-1, 1): cyl((k * 5.0 * p, .3 * p, 4.0 * p), 1.75 * p, .06, M, 'X', 36, s.phones, .01); torus((k * 5.55 * p, .3 * p, 4.0 * p), 1.2 * p, .006, s.ring, 'X', s.phones)
        # arms and legs: two boxes and a round joint each
        s.sh, s.el, s.hand, s.hp, s.kn, s.ft = [], [], [], [], [], []
        for k in (-1, 1):
            a = empty((k * 6 * p, 0, 10.4 * p), s.chest); s.sh.append(a); u = limb(HOOD, 50 + k * 5, 4, 7, 4); pixbox((4, 4, 7), u, a, (0, 0, -1.9 * p), .02, .9, name='upper')
            e = empty((0, 0, -5.4 * p), a); s.el.append(e); cyl((0, 0, 0), 2.0 * p, 3.98 * p, mat(HOOD, .9, noise=.12, scale=60), 'X', 28, e, .012)
            fo = limb(HOOD, 60 + k * 5, 4, 4, 4); pixbox((4, 4, 4.4), fo, e, (0, 0, -2.2 * p), .02, .9, name='fore'); pixbox((4.25, 4.25, .9), {'*': cloth('ff7a1c', 66, 4, 1)}, e, (0, 0, -4.2 * p), .012, .9, name='cuff')
            h = empty((0, 0, -4.7 * p), e); s.hand.append(h); pixbox((3.5, 3.6, 2.0), {'*': sk(70, 4, 2)}, h, (0, 0, -.95 * p), .02, .55, name='hand', bump=.05); s_th = pixbox((1.0, 1.4, 1.5), {'*': sk(71, 2, 2)}, h, (-k * 1.9 * p, -.6 * p, -.7 * p), .012, .55, name='thumb', bump=.05)
            a = empty((k * 2 * p, 0, 0), s.hips); s.hp.append(a); pixbox((3.95, 4, 7), limb(JEANS, 80 + k * 5, 4, 7, 4), a, (0, 0, -3.5 * p), .02, .85, name='thigh')
            e = empty((0, 0, -7 * p), a); s.kn.append(e); cyl((0, 0, 0), 2.0 * p, 3.92 * p, mat(JEANS, .85, noise=.12, scale=60), 'X', 28, e, .012); pixbox((3.95, 4, 6), limb(JEANS, 90 + k * 5, 4, 6, 4), e, (0, 0, -3.2 * p), .02, .85, name='shin')
            f_ = empty((0, 0, -6.2 * p), e); s.ft.append(f_); sh = cloth(SHOE, 95, 4, 2, .03); sh[1] = hx('ff7a1c'); pixbox((4.3, 5.4, 1.7), {'*': sh}, f_, (0, -.6 * p, -.1 * p), .016, .5, name='shoe', bump=.05)
        s.finger = empty((0, 0, -1.9 * p), s.hand[0]); s.fbox = pixbox((1.2, 1.2, 2.8), {'*': sk(72, 1, 3)}, s.finger, (.7 * p, -.9 * p, -1.2 * p), .012, .55, name='finger', bump=.05); s.fbox.hide_render = True
    def all(s): return [s.root, s.hips, s.chest, s.neck, s.head, *s.sh, *s.el, *s.hand, *s.hp, *s.kn, *s.ft, *s.eyes, *s.pupils, *s.lids, *s.brows, s.mouth, s.mbox, s.teeth, s.tongue, s.finger]
    def pose(s, lean=0, twist=0, side=0, head=(0, 0, 0), hips=None, arm=((0, 0, 0), (0, 0, 0)), elbow=(0, 0), wrist=((0, 0, 0), (0, 0, 0)), leg=((0, 0), (0, 0)), knee=(0, 0), foot=(0, 0), look=(0, 0), lid=0.0, brow=(0, 0), mouth=('flat', 0.0), wide=1.0):
        """arm = (forward, out, twist) per side (left of the picture first = his right hand), elbow bends forward, leg (forward, out),
        look = pupils (−1…1, −1…1), lid 0 open … 1 closed, brow (up px, inner tilt °), mouth (flat | smile | open, amount)"""
        r = math.radians; s.chest.rotation_euler = (r(lean), r(side), r(twist)); s.head.rotation_euler = (r(head[0]), r(head[2]), r(head[1]))
        if hips is not None: s.hips.location = hips
        for i, k in enumerate((-1, 1)):
            f, o, t = arm[i]; s.sh[i].rotation_euler = Euler((r(-f), r(-k * o), r(k * t)), 'YXZ').to_matrix().to_euler(); s.el[i].rotation_euler = (r(-elbow[i]), 0, 0); s.hand[i].rotation_euler = tuple(r(v) for v in wrist[i])
            s.hp[i].rotation_euler = (r(-leg[i][0]), r(-k * leg[i][1]), 0); s.kn[i].rotation_euler = (r(knee[i]), 0, 0); s.ft[i].rotation_euler = (r(foot[i]), 0, 0)
            s.eyes[i].scale = (1 + (wide - 1) * .5, 1, wide); s.pupils[i].location = (look[0] * .42 * PX, 0, look[1] * .1 * PX); s.lids[i].scale = (1, 1, max(.02, min(1.28, lid * 1.28 + .02))); s.brows[i].location = (k * 2.0 * PX, -4.02 * PX - .006, (5.05 + brow[0]) * PX); s.brows[i].rotation_euler = (0, r(k * brow[1]), 0)
        kind, a = mouth; w, h, z = {'flat': (.72, .16, 0), 'smile': (1 + .5 * a, .22 + .9 * a, 0), 'open': (.75 + .2 * a, .3 + 1.5 * a, -.3 * a), 'o': (.5, .4 + .6 * a, 0)}[kind]; s.mouth.location = (0, -4.02 * PX, (1.55 + z) * PX); s.mbox.scale = (w, 1, h); big = h > .5; s.teeth.scale = (w * .98, 1, 1) if big else (.001,) * 3; s.teeth.location = (0, -.002, (h * .5 - .19) * PX); s.tongue.scale = (w, 1, 1) if h > .9 else (.001,) * 3; s.tongue.location = (0, -.002, (-h * .5 + .2) * PX)

def spot(b, x=0, y=-4, z=4): return tuple(chain(b.head) @ Vector((x * PX, y * PX, z * PX)))
def chain(o):
    M = o.matrix_basis.copy()
    while o.parent: o = o.parent; M = o.matrix_basis @ M
    return M
def reach(b, i, target, pole=(0, 0, -1), rot=None, mix=1.0):
    """His hand (0 = right, 1 = left) to a place of the room; pole = where the elbow points; rot = how the hand lies (euler, degrees, room)."""
    sh, el, h = b.sh[i], b.el[i], b.hand[i]; C = chain(b.chest); inv = C.inverted(); v = inv @ Vector(target) - sh.location; a, l = 5.4 * PX, 5.6 * PX; d = min(max(v.length, abs(a - l) + .01), (a + l) * .999); th = math.pi - math.acos(max(-1, min(1, (a * a + l * l - d * d) / (2 * a * l))))
    p = Vector((0, -l * math.sin(th), -a - l * math.cos(th))); e1 = p.normalized(); E = Vector((0, 0, -a)); n1 = E - E.dot(e1) * e1; n1 = n1.normalized() if n1.length > 1e-6 else Vector((0, 1, 0)); f1 = v.normalized(); g = (inv.to_3x3() @ Vector(pole)).normalized(); g1 = (g - g.dot(f1) * f1).normalized()
    A = Matrix((e1, n1, e1.cross(n1))).transposed(); B = Matrix((f1, g1, f1.cross(g1))).transposed(); R = (B @ A.transposed()).to_quaternion(); q0 = sh.rotation_euler.to_quaternion(); e0 = el.rotation_euler.x
    if q0.dot(R) < 0: R = -R
    sh.rotation_euler = q0.slerp(R, mix).to_euler(); el.rotation_euler = (e0 + (-th - e0) * mix, 0, 0)
    if rot is not None:
        W = chain(el).to_3x3().normalized(); D = Euler(tuple(math.radians(v) for v in rot)).to_matrix(); L = (W.inverted() @ D).to_quaternion(); h.rotation_euler = h.rotation_euler.to_quaternion().slerp(L, mix).to_euler()

# ── the furniture ──
class Room:
    def __init__(s, screen=None, seq=None, screen_glow=2.6, dark=False):
        """screen: the picture (or the first of `seq` pictures) on the monitor."""
        R = random.Random(3); black, grey, alu = mat('141418', .45), mat('2c2d34', .5), mat('9a9ca4', .3, .9); s.fans = []
        # walls and floor
        wall = mat('3b3550', .9, bump=.25, scale=120); wall2 = mat('2f2b45', .9, bump=.25, scale=120)
        box(-2.6, 2.2, 0, 2.6, 2.3, 2.7, wall, 0); box(-2.7, -2.9, 0, -2.6, .1, 2.7, wall2, 0); box(-2.7, 1.5, 0, -2.6, 2.3, 2.7, wall2, 0); box(-2.7, .1, 0, -2.6, 1.5, .85, wall2, 0); box(-2.7, .1, 2.15, -2.6, 1.5, 2.7, wall2, 0); box(2.6, -2.9, 0, 2.7, 2.3, 2.7, wall2, 0); box(-2.7, -3.0, 0, 2.7, -2.9, 2.7, wall, 0); box(-2.7, -3.0, 2.7, 2.7, 2.3, 2.8, mat('4a4560', .95), 0)
        fl = wood('4a2f20', '7d5335', 1.6, .38, (9, 1, 1))
        for i in range(27): x = -2.6 + i * .2; box(x + .002, -2.9, -.03, x + .198, 2.2, 0, fl, .003).location.y = R.uniform(-.0, .0)
        for y0, y1, x in ((-2.9, 2.2, -2.6), ): box(x, y0, 0, x + .015, y1, .09, mat('1d1a28', .5), .003)
        box(-2.6, 2.185, 0, 2.6, 2.2, .09, mat('1d1a28', .5), .003)
        box(-1.25, -1.3, 0, 1.25, 1.0, .018, mat('3a2f58', .98, bump=1, scale=260), .006); box(-1.05, -1.1, .001, 1.05, .8, .0205, mat('ff7a1c', .98, bump=1, scale=260, noise=.1), .004); box(-.97, -1.02, .002, .97, .72, .022, mat('453868', .98, bump=1, scale=260), .004)
        # the window with the town
        plane((-3.4, .8, 1.7), 3.4, 2.6, picmat(image('city', city()), 1.5, 1, only=True), (math.pi / 2, 0, math.pi / 2)); fr = mat('d8d4e0', .4)
        for a in ((-2.68, .1, .85, -2.58, .16, 2.15), (-2.68, 1.44, .85, -2.58, 1.5, 2.15), (-2.68, .1, .85, -2.58, 1.5, .91), (-2.68, .1, 2.09, -2.58, 1.5, 2.15), (-2.66, .78, .85, -2.6, .82, 2.15), (-2.72, .02, .80, -2.48, 1.58, .85)): box(*a, fr, .006)
        for y0, n in ((-.18, 5), (1.38, 5)):
            for i in range(n): cyl((-2.52 + (i % 2) * .03, y0 + i * .085, 1.35), .055, 2.0, mat('6a3a8a', .95, bump=.4, scale=90), 'Z', 14, None, .01)
        cyl((-2.52, .8, 2.36), .012, 2.3, alu, 'Y')
        s.moon = area((-2.5, .8, 1.55), (.4, .4, .7), '7f9cff', 26, 1.2, 1.2)
        # the desk
        top = wood('6a4128', 'a06a3e', 1.3, .33); box(-1.1, 1.36, .72, 1.1, 2.16, .765, top, .008)
        for x in (-1.04, .98): box(x, 1.42, 0, x + .06, 1.48, .72, black, .005); box(x, 2.04, 0, x + .06, 2.10, .72, black, .005); box(x, 1.42, .05, x + .06, 2.10, .09, black, .005)
        s.strip = emit(PURPLE, 0); box(-1.08, 2.155, .70, 1.08, 2.165, .715, s.strip, 0); s.strip_light = area((0, 2.13, .69), (0, 2.6, .2), PURPLE, 0, 2.0, .05)
        s.ceil = emit(ORANGE, 0); box(-2.55, 2.17, 2.60, 2.55, 2.185, 2.615, s.ceil, 0); s.ceil_light = area((0, 2.12, 2.58), (0, 2.9, 1.2), ORANGE, 0, 4.6, .05)
        # mousepad, keyboard, mouse
        pad = emblem('1b1922', 8, 40, (12, 12)); box(-.46, 1.38, .765, .56, 1.68, .769, [mat('1b1922', .95)] * 4 + [mat('1b1922', .95, bump=.6, scale=400)] * 2, .002)
        plane((.0, 1.55, .7695), .22, .22, picmat(image('pad', pad), 0, .95, True), (0, 0, 0)); s.key = []
        kb = empty((-.13, 1.50, .769), name='kb'); kb.rotation_euler = (math.radians(4), 0, 0); s.kb = kb; box(-.21, -.07, 0, .21, .07, .016, mat('202027', .35, .3), .004, kb); s.keys = [emit(c, 0) for c in ('ff4d1c', 'ff8a1c', 'ffc23a', 'ff5c9a', '9a4dff', '4d8dff')]; box(-.202, -.064, .0155, .202, .064, .0165, s.keys[1], 0, kb); cap = mat('111116', .5)
        for r_ in range(5):
            x = -.2; q = random.Random(r_)
            while x < .195:
                w = .026 if r_ < 4 else (.026 if x < -.12 or x > .06 else .17)
                if x + w > .203: break
                box(x + .002, -.062 + r_ * .025, .017, x + w - .002, -.040 + r_ * .025, .027, cap, .003, kb); x += w
        s.mouse = empty((.30, 1.50, .769), name='mouse'); box(-.032, -.055, .004, .032, .055, .034, mat('1a1a20', .3, coat=.5), .014, s.mouse).modifiers['b'].segments = 4; box(-.0012, .0, .0335, .0012, .054, .0348, mat('050506', .6), 0, s.mouse); cyl((0, .03, .034), .009, .007, mat('30303a', .5), 'X', 20, s.mouse); s.mring = emit(ORANGE, 0); box(-.033, -.056, .003, .033, .056, .0065, s.mring, .003, s.mouse)
        # the monitor
        s.mon = empty((0, 1.86, 1.17), name='monitor'); W, H = .78, .439; s.W, s.H = W, H; box(-W / 2 - .012, 0, -H / 2 - .022, W / 2 + .012, .035, H / 2 + .012, black, .006, s.mon); box(-.12, .03, -.1, .12, .07, .1, black, .01, s.mon)
        box(-.03, .05, -.405 + .02, .03, .08, .0, grey, .006, s.mon); box(-.14, -.06, -.404, .14, .14, -.392, grey, .004, s.mon)
        s.screen = picmat(screen if screen is not None else image('off', np.zeros((9, 16, 3))), screen_glow, .22, seq=seq, only=True); plane((0, -.0012, 0), W, H, s.screen, parent=s.mon); s.screen_light = area((0, 1.84, 1.17), (0, 0, 1.17), 'ffffff', 0, W, H)
        s.bar = emit('ffd9a8', 0); box(-.2, -.05, H / 2 + .02, .2, -.02, H / 2 + .036, black, .004, s.mon)
        # speakers, mug, plant, can
        for x in (-.62, .52): box(x - .055, 1.88, .765, x + .055, 2.0, .985, black, .01); cyl((x, 1.878, .835), .038, .01, grey, 'Y', 28); cyl((x, 1.878, .925), .02, .01, grey, 'Y', 24)
        g = cyl((-.74, 1.52, .815), .042, .1, mat('ff7a1c', .25, coat=.6), 'Z', 32); torus((-.792, 1.52, .815), .026, .007, mat('ff7a1c', .25, coat=.6), 'Y'); cyl((-.74, 1.52, .862), .038, .004, mat('2a150a', .15), 'Z', 28)
        pot = cyl((-.95, 1.98, .82), .06, .11, mat('e8e2d8', .5), 'Z', 28, None, .004, .075)
        for i in range(26): a = R.uniform(0, 6.28); l = R.uniform(.04, .15); o = box(-.009, 0, -.002, .009, l, .002, mat(R.choice(['3f9a4a', '2f7a3c', '5ab45a']), .5), .001); o.location = (-.95, 1.98, .875); o.rotation_euler = (R.uniform(.2, 1.35), 0, a)
        s.tower(black, grey, alu); s.chairs(); s.dress(R, alu, black)
        w = bpy.data.worlds.new('w'); bpy.context.scene.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.010, .010, .022, 1)
    def tower(s, black, grey, alu):
        """The computer on the desk: three fans in the front, glass on the boy's side, the button on the top."""
        T = s.tow = empty((.86, 1.72, .765), name='tower'); w, d, h = .115, .23, .47; sh = mat('17171c', .4, .4)
        for a in ((-w, -d, 0, w, d, .02), (-w, -d, h - .02, w, d, h), (w - .008, -d, 0, w, d, h), (-w, d - .01, 0, w, d, h)): box(*a, sh, .005, T)
        for a in ((-w, -d, 0, -w + .012, -d + .02, h), (w - .012, -d, 0, w, -d + .02, h)): box(*a, sh, .004, T)
        plane((-w - .001, 0, h / 2), 2 * d - .01, h - .03, glass(), (math.pi / 2, 0, -math.pi / 2), T); plane((0, -d - .002, h / 2), 2 * w - .02, h - .04, glass(), (math.pi / 2, 0, 0), T)
        s.rgb = [emit(c, 0) for c in ('ff5a14', 'ff3a8a', '9a3cff')]; blade = mat('30303a', .35, coat=.4)
        def fan(at, ax, k, r=.062):
            e = empty(at, T); e.rotation_euler = ax; torus((0, 0, 0), r, .0055, s.rgb[k % 3], 'Y', e); torus((0, .012, 0), r * .98, .003, s.rgb[k % 3], 'Y', e); cyl((0, .004, 0), .017, .02, mat('0f0f13', .4), 'Y', 24, e); cyl((0, -.007, 0), .011, .002, s.rgb[k % 3], 'Y', 20, e); f = empty((0, 0, 0), e); s.fans.append(f)
            for i in range(9): o = box(.014, -.003, -.011, r - .006, .0, .011, blade, .002, f); o.rotation_euler = (.55, -i * 2 * math.pi / 9, 0)
            for q in ((-r - .008, -.012, -r - .008, r + .008, .012, -r), (-r - .008, -.012, r, r + .008, .012, r + .008)): box(*q, mat('101014', .5), .002, e)
        for i in range(3): fan((0, -d + .03, .085 + i * .15), (0, 0, 0), i)
        fan((0, d - .03, h - .11), (0, 0, 0), 1); fan((0, -.06, h - .045), (math.pi / 2, 0, 0), 2, .055); fan((0, .09, h - .045), (math.pi / 2, 0, 0), 0, .055)
        box(w - .02, -d + .06, .05, w - .012, d - .02, h - .04, mat('0e1a18', .5), .002, T); box(-.07, -.13, .165, w - .02, .16, .215, mat('1e1e25', .3, .5), .008, T); s.gpu = emit(ORANGE, 0); box(-.0715, -.11, .184, -.0695, .10, .196, s.gpu, 0, T)
        for i in range(4): box(-.02 + 0, -.02 + i * .016, .27, w - .02, -.012 + i * .016, .40, mat('26262e', .4), .002, T); box(-.022, -.02 + i * .016, .268, -.017, -.012 + i * .016, .402, s.rgb[i % 3], 0, T)
        cyl((.02, .085, .34), .032, .03, mat('121216', .3, coat=.5), 'X', 28, T); torus((.003, .085, .34), .028, .004, s.rgb[1], 'X', T)
        # the button
        s.btn = empty((.0, -d + .055, h + .003), T, 'button'); cyl((0, 0, 0), .017, .008, mat('3a3b44', .25, .9), 'Z', 36, s.btn, .0015); s.power = emit(ORANGE, 0); torus((0, -d + .055, h + .0015), .0205, .0021, s.power, 'Z', T); g = mat('cfd2dc', .3, glow=.05)
        s.sign = emit('ffffff', .15); torus((0, 0, .0042), .0066, .0008, s.sign, 'Z', s.btn); box(-.0009, .002, .0035, .0009, .0095, .0052, s.sign, 0, s.btn)
        s.inner = [lamp((0, -d + .10, .2), ORANGE, 0, .05, T), lamp((0, .05, .37), 'ffa040', 0, .05, T)]
        for x in (.05, .075): box(x - .006, -d + .045, h, x + .006, -d + .065, h + .001, mat('050506', .4), 0, T)
    def chairs(s):
        C = s.chair = empty((0, .80, 0), name='chair'); L, O = mat('1c1b22', .42, coat=.15, bump=.15, scale=200), mat('ff7a1c', .42, coat=.15, bump=.15, scale=200); m = mat('24252c', .35, .6)
        for i in range(5): o = box(-.028, 0, .055, .028, .30, .085, m, .008, C); o.rotation_euler = (0, 0, i * 2 * math.pi / 5 + .3); a = i * 2 * math.pi / 5 + .3; cyl((-math.sin(a) * .28, math.cos(a) * .28, .03), .028, .03, mat('101013', .4), 'X', 18, C)
        cyl((0, 0, .19), .028, .24, m, 'Z', 20, C); s.seat = empty((0, 0, 0), C, 'seat'); box(-.29, -.27, .30, .29, .29, .385, L, .035, s.seat).modifiers['b'].segments = 4
        for k in (-1, 1): box(k * .29 - .045, -.25, .31, k * .29 + .045, .25, .425, O, .03, s.seat).modifiers['b'].segments = 4; box(k * .37 - .03, -.12, .40, k * .37 + .03, .18, .44, mat('101013', .6), .015, s.seat); box(k * .37 - .015, -.06, .32, k * .37 + .015, -.02, .41, m, .005, s.seat)
        B = s.back = empty((0, -.25, .38), s.seat); B.rotation_euler = (math.radians(7), 0, 0); box(-.25, -.05, 0, .25, .05, .60, L, .045, B).modifiers['b'].segments = 4
        for k in (-1, 1): box(k * .275 - .05, -.055, .06, k * .275 + .05, .085, .50, O, .035, B).modifiers['b'].segments = 4
        box(-.17, -.052, .50, .17, .062, .66, O, .035, B).modifiers['b'].segments = 4; plane((0, -.0535, .26), .24, .24, picmat(image('chairlogo', emblem('1c1b22', 8, 20, (2, 2))), .0, .5, True), parent=B)
    def dress(s, R, alu, black):
        """What makes it somebody's room: shelves, pictures, a bed, a lit hammer on the wall."""
        from kit import hammer_vox, fox_vox, colored
        w2 = wood('5a3823', '8a5a36', 1.3, .4)
        for z, x0, x1 in ((1.78, .62, 1.75), (2.10, -1.75, -.62)): box(x0, 1.98, z, x1, 2.2, z + .03, w2, .005)
        x = 1.18; bk = ['c0392b', '2f6fb0', 'e0a030', '3a9a5a', '7a4ab0', 'd86a2a', '2a2a38', 'e6ded0']
        for i in range(11): t = R.uniform(.022, .045); hh = R.uniform(.17, .235); box(x, 2.01, 1.81, x + t, 2.16, 1.81 + hh, mat(R.choice(bk), .6), .003); x += t + .001
        o = colored('trophy', hammer_vox(), .0125, (.80, 2.08, 2.02), (0, math.radians(-32), 0), .55, .25, .12)
        o = colored('foxy', fox_vox(), .0125, (-.86, 2.06, 2.125), (0, 0, .35), 0, .9); x = -1.7
        for i in range(8): t = R.uniform(.022, .045); hh = R.uniform(.17, .24); box(x, 2.01, 2.13, x + t, 2.16, 2.13 + hh, mat(R.choice(bk), .6), .003); x += t + .001
        # posters: our own pictures
        from PIL import Image
        for p, at, w, h, crop in (('sezon', (-1.36, 2.185, 1.52), .56, .80, None), ('graj', (1.42, 2.185, 1.36), .74, .46, None)):
            f = os.path.join(A, 'scenes', p + '.webp')
            if not os.path.exists(f): f = os.path.join(A, 'scenes', 'graj.webp')
            im = Image.open(f).convert('RGB'); W, H = im.size; r = w / h; cw, ch = (W, W / r) if W / r <= H else (H * r, H); im = im.crop((int((W - cw) / 2), int((H - ch) / 2), int((W + cw) / 2), int((H + ch) / 2))).resize((int(700 * w), int(700 * h)), 1); plane(at, w, h, picmat(image('poster' + p, np.asarray(im) / 255.), .02, .45)); 
            for a in ((-w / 2 - .02, -h / 2 - .02, w / 2 + .02, -h / 2), (-w / 2 - .02, h / 2, w / 2 + .02, h / 2 + .02), (-w / 2 - .02, -h / 2, -w / 2, h / 2), (w / 2, -h / 2, w / 2 + .02, h / 2)): box(at[0] + a[0], 2.165, at[2] + a[1], at[0] + a[2], 2.195, at[2] + a[3], black, .003)
        # the hammer of light over the monitor
        s.neon = emit('ff9a2c', 0); s.neon2 = emit('ff5a1c', 0); N = empty((0, 2.17, 1.86), name='neon'); N.rotation_euler = (0, math.radians(-24), 0); r = .0085
        def line(pts, m):
            for (x0, z0), (x1, z1) in zip(pts, pts[1:] + pts[:1]): d = math.hypot(x1 - x0, z1 - z0); o = cyl(((x0 + x1) / 2, 0, (z0 + z1) / 2), r, d, m, 'Z', 12, N, 0); o.rotation_euler = (0, math.atan2(x1 - x0, z1 - z0), 0)
            for x_, z_ in pts: bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=r); b = bpy.context.object; b.location = (x_, 0, z_); b.parent = N; b.data.materials.append(m)
        line([(-.17, .03), (.13, .03), (.18, .07), (.18, .12), (.13, .16), (-.17, .16)], s.neon); line([(-.03, .03), (.02, .03), (.02, -.2), (-.03, -.2)], s.neon2); s.neon_light = area((0, 2.08, 1.86), (0, 0, 1.5), 'ff8a2c', 0, .35, .35)
        # the bed and a rack behind the boy
        box(-2.55, -2.8, .1, -1.35, -.7, .32, w2, .01); box(-2.53, -2.78, .32, -1.37, -.72, .5, mat('d8d4e8', .95, bump=.5, scale=60), .06); box(-2.56, -2.1, .36, -1.33, -.70, .54, mat('ff7a1c', .95, bump=.7, scale=40, noise=.1), .06); box(-2.4, -2.72, .5, -1.5, -2.3, .62, mat('f2f0fa', .95, bump=.5, scale=60), .055); box(-2.58, -2.86, .1, -1.32, -2.78, .9, w2, .01)
        box(1.5, -2.88, 0, 2.55, -2.45, 2.1, wood('3a2c40', '57415c', 1.3, .5), .01)
        for i in range(2): box(1.52 + i * .515, -2.46, .05, 2.02 + i * .515, -2.435, 2.05, wood('4a3850', '6a5070', 1.3, .5), .008); box(1.99 + i * .06, -2.43, 1.0, 2.0 + i * .06, -2.40, 1.2, alu, .003)
        box(.2, -2.9, 0, 1.15, -2.86, 2.08, wood('d0c8d8', 'e4def0', 1.3, .5), .01); box(.13, -2.9, 0, .2, -2.85, 2.15, mat('b8b0c8', .6), .006); box(1.15, -2.9, 0, 1.22, -2.85, 2.15, mat('b8b0c8', .6), .006); cyl((1.06, -2.82, 1.02), .018, .1, alu, 'X')
        s.fairy = emit('ffc878', 5)
        for i in range(26): t = i / 25; bpy.ops.mesh.primitive_uv_sphere_add(segments=8, ring_count=6, radius=.012); b = bpy.context.object; b.location = (-2.4 + 4.8 * t, -2.86, 2.34 + .10 * abs(math.sin(t * math.pi * 5)) - .1); b.data.materials.append(s.fairy)
        s.fairy_light = area((0, -2.7, 2.25), (0, -1.0, .6), 'ffb45a', 9, 4.0, .2)
    def power_on(s, k, tint=None, screen=None):
        """k 0 … 1: how much of the coloured light is on. screen: (colour, watts) of the light the monitor throws."""
        s.power.node_tree.nodes['E'].inputs[1].default_value = 14 * min(1, k * 3); s.strip.node_tree.nodes['E'].inputs[1].default_value = 9 * k; s.strip_light.data.energy = 14 * k; s.ceil.node_tree.nodes['E'].inputs[1].default_value = 7 * k; s.ceil_light.data.energy = 22 * k
        for m in s.rgb: m.node_tree.nodes['E'].inputs[1].default_value = 4.2 * k
        for m in s.keys: m.node_tree.nodes['E'].inputs[1].default_value = 5 * k
        s.gpu.node_tree.nodes['E'].inputs[1].default_value = 9 * k; s.mring.node_tree.nodes['E'].inputs[1].default_value = 7 * k
        for l in s.inner: l.data.energy = 2.4 * k
        s.neon.node_tree.nodes['E'].inputs[1].default_value = 16 * k; s.neon2.node_tree.nodes['E'].inputs[1].default_value = 12 * k; s.neon_light.data.energy = 9 * k
def key_lights(s, f):
    for m in (s.power, s.strip, s.ceil, *s.rgb, *s.keys, s.gpu, s.mring, s.neon, s.neon2): m.node_tree.nodes['E'].inputs[1].keyframe_insert('default_value', frame=f)
    for l in (s.strip_light, s.ceil_light, *s.inner, s.neon_light, s.screen_light): l.data.keyframe_insert('energy', frame=f)
    s.screen_light.data.keyframe_insert('color', frame=f)

# ── camera and render ──
class Cam:
    def __init__(s, lens=30, fstop=2.2):
        c = bpy.data.cameras.new('c'); s.c = c; s.o = link(bpy.data.objects.new('c', c)); s.o.rotation_mode = 'QUATERNION'; bpy.context.scene.camera = s.o; c.sensor_fit = 'VERTICAL'; c.sensor_height = 36; c.lens = lens; c.clip_start = .005; c.dof.use_dof = True; c.dof.aperture_fstop = fstop; s.q = None
    def put(s, at, look, roll=0, lens=None, focus=None, f=None):
        q = (Vector(look) - Vector(at)).to_track_quat('-Z', 'Y')
        if roll: q = q @ Euler((0, 0, math.radians(roll))).to_quaternion()
        if s.q is not None and s.q.dot(q) < 0: q = -q
        s.q = q; s.o.location = at; s.o.rotation_quaternion = q; s.c.dof.focus_distance = (Vector(focus if focus is not None else look) - Vector(at)).length
        if lens: s.c.lens = lens
        if f is not None: s.o.keyframe_insert('location', frame=f); s.o.keyframe_insert('rotation_quaternion', frame=f); s.c.keyframe_insert('lens', frame=f); s.c.dof.keyframe_insert('focus_distance', frame=f)
def setup(w=1080, h=1920, scale=1.0, spp=32, blur=True, exposure=.35):
    s = bpy.context.scene; s.render.engine = 'CYCLES'; c = s.cycles; c.samples = spp; c.use_adaptive_sampling = True; c.adaptive_threshold = .04; c.use_denoising = True; c.denoiser = 'OPENIMAGEDENOISE'; c.denoising_input_passes = 'RGB_ALBEDO_NORMAL'; c.denoising_prefilter = 'FAST'
    c.max_bounces = 5; c.diffuse_bounces = 3; c.glossy_bounces = 3; c.transmission_bounces = 2; c.transparent_max_bounces = 8; c.sample_clamp_indirect = 3; c.sample_clamp_direct = 30; c.caustics_reflective = c.caustics_refractive = False; c.use_light_tree = True; s.render.use_persistent_data = True
    s.render.threads_mode = 'FIXED'; s.render.threads = int(os.environ.get('THREADS', 4)); s.render.resolution_x = w; s.render.resolution_y = h; s.render.resolution_percentage = int(scale * 100); s.render.fps = 30; s.render.use_motion_blur = blur; s.render.motion_blur_shutter = .45; s.view_settings.view_transform = 'AgX'; s.view_settings.exposure = exposure
    try: s.view_settings.look = 'AgX - Medium High Contrast'
    except Exception as x: print('look', x)
    s.render.image_settings.file_format = 'JPEG'; s.render.image_settings.quality = 96; s.render.image_settings.color_mode = 'RGB'
def start():
    CACHE.clear(); bpy.ops.wm.read_factory_settings(use_empty=True); bpy.context.preferences.edit.keyframe_new_interpolation_type = 'LINEAR'
def key(objs, f):
    for o in objs:
        for p in ('location', 'rotation_euler', 'scale'): o.keyframe_insert(p, frame=f)
def shoot(out, frames):
    import time
    os.makedirs(out, exist_ok=True); s = bpy.context.scene
    for f in frames:
        p = os.path.join(out, f'{f:04d}.jpg')
        if os.path.exists(p): continue
        t = time.time(); s.frame_set(f); s.render.filepath = p; bpy.ops.render.render(write_still=True); print(f'FRAME {f} {time.time() - t:.1f}s', flush=True)
