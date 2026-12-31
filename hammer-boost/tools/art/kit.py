"""Hammer Boost – the workshop every picture of the app is made in: materials, light, camera, rendering.

Everything is modelled here from numbers and rendered by Blender's Cycles; nothing is taken from anywhere else.
Look: blackened steel, brushed titanium, smoked glass and the glow of hot metal in Hammer's gold – realistic, never blocks.
"""
import math, os, random, sys
import bpy, bmesh
from mathutils import Vector, Matrix, Euler

OUT = os.environ.get('ART_OUT', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'out'))
os.makedirs(OUT, exist_ok=True)
Q = float(os.environ.get('ART_Q', '1'))  # 0.3 = a draft

HOT = (1.0, 0.36, 0.06)      # the glow
GOLD = (1.0, 0.62, 0.22)
STEEL = (0.055, 0.056, 0.060)
TITAN = (0.42, 0.40, 0.385)


def reset(samples=160, transparent=False, exposure=0.0):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.cycles.device = 'CPU'
    s.cycles.samples = max(8, int(samples * Q))
    s.cycles.use_adaptive_sampling = True
    s.cycles.adaptive_threshold = 0.02
    s.cycles.use_denoising = True
    s.cycles.denoiser = 'OPENIMAGEDENOISE'
    s.cycles.max_bounces = 8
    s.cycles.glossy_bounces = 5
    s.cycles.transmission_bounces = 6
    s.cycles.caustics_reflective = False
    s.cycles.caustics_refractive = False
    s.cycles.sample_clamp_indirect = 6
    s.render.film_transparent = transparent
    s.render.use_persistent_data = True
    s.view_settings.view_transform = 'Filmic'
    s.view_settings.look = 'High Contrast'
    s.view_settings.exposure = exposure
    w = bpy.data.worlds.new('w'); s.world = w
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (0.012, 0.011, 0.013, 1)
    w.node_tree.nodes['Background'].inputs[1].default_value = 1.0
    return s


# ── materials ──
def mat(name, color=(.5, .5, .5), metal=1.0, rough=0.35, emit=None, power=0, aniso=0.0, coat=0.0, bump=0.0, scale=40.0, rough_var=0.0, glass=False, ior=1.45, stretch=(1, 1, 1)):
    if name in bpy.data.materials: return bpy.data.materials[name]
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; n = nt.nodes; b = n['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Metallic'].default_value = metal
    b.inputs['Roughness'].default_value = rough
    if aniso: b.inputs['Anisotropic'].default_value = aniso
    if coat:
        b.inputs['Coat Weight'].default_value = coat
        b.inputs['Coat Roughness'].default_value = 0.06
    if glass:
        b.inputs['Transmission Weight'].default_value = 1
        b.inputs['IOR'].default_value = ior
    if emit:
        b.inputs['Emission Color'].default_value = (*emit, 1)
        b.inputs['Emission Strength'].default_value = power
    if bump or rough_var:
        tc = n.new('ShaderNodeTexCoord'); mp = n.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = stretch
        no = n.new('ShaderNodeTexNoise'); no.inputs['Scale'].default_value = scale; no.inputs['Detail'].default_value = 6
        nt.links.new(tc.outputs['Object'], mp.inputs[0]); nt.links.new(mp.outputs[0], no.inputs['Vector'])
        if bump:
            bp = n.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = bump; bp.inputs['Distance'].default_value = 0.01
            nt.links.new(no.outputs[0], bp.inputs['Height']); nt.links.new(bp.outputs[0], b.inputs['Normal'])
        if rough_var:
            mr = n.new('ShaderNodeMapRange'); mr.inputs['To Min'].default_value = max(0.03, rough - rough_var); mr.inputs['To Max'].default_value = min(1, rough + rough_var)
            nt.links.new(no.outputs[0], mr.inputs[0]); nt.links.new(mr.outputs[0], b.inputs['Roughness'])
    return m


def black(): return mat('black', (0.022, 0.022, 0.025), 1, 0.34, rough_var=.12, bump=.05, scale=60)
def steel(): return mat('steel', (0.10, 0.10, 0.108), 1, 0.28, rough_var=.1, bump=.03, scale=30)
def titan(): return mat('titan', TITAN, 1, 0.26, rough_var=.1, bump=.03, scale=50, aniso=.5)
def gold(): return mat('gold', (1.0, 0.52, 0.16), 1, 0.2, rough_var=.07, scale=30)
def rubber(): return mat('rubber', (0.012, 0.012, 0.013), 0, 0.55, bump=.1, scale=120)
def paint(): return mat('paint', (0.016, 0.016, 0.019), 0.0, 0.42, coat=.6, bump=.02, scale=200)
def hot(power=14, name='hot', color=HOT): return mat(name, (0, 0, 0), 0, 1, emit=color, power=power)
def smoke(): return mat('smoke', (0.35, 0.33, 0.32), 0, 0.03, glass=True)


# ── shapes ──
def link(me, name, m=None, smooth=True):
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    if m: me.materials.append(m)
    if smooth:
        for p in me.polygons: p.use_smooth = True
    return o


def bevel(o, w=0.02, seg=3, angle=30):
    b = o.modifiers.new('b', 'BEVEL'); b.width = w; b.segments = seg; b.limit_method = 'ANGLE'; b.angle_limit = math.radians(angle); b.harden_normals = False
    # (soft shading only across what the bevel rounds)
    o.modifiers.new('n', 'WEIGHTED_NORMAL').keep_sharp = True
    return o


def lathe(profile, m, name='lathe', steps=192, axis='Y', bev=0.0):
    """profile: [(radius, depth), …] turned round the axis that looks at us (−Y is towards the camera)."""
    bm = bmesh.new(); rings = []
    for k in range(steps):
        a = 2 * math.pi * k / steps
        rings.append([bm.verts.new((r * math.cos(a), d, r * math.sin(a))) for r, d in profile])
    for k in range(steps):
        a, b = rings[k], rings[(k + 1) % steps]
        for i in range(len(profile) - 1):
            try: bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
            except ValueError: pass
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = link(me, name, m)
    if bev: bevel(o, bev, 3, 25)
    return o


def box(size, at=(0, 0, 0), m=None, name='box', bev=0.03, seg=3, rot=(0, 0, 0)):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = link(me, name, m); o.location = at; o.rotation_euler = rot
    if bev: bevel(o, bev, seg)
    return o


def cyl(r, h, at=(0, 0, 0), m=None, name='cyl', axis='Y', n=64, bev=0.01, r2=None):
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=n, radius1=r, radius2=r if r2 is None else r2, depth=h)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = link(me, name, m); o.location = at
    if axis == 'Y': o.rotation_euler = (math.pi / 2, 0, 0)
    if axis == 'X': o.rotation_euler = (0, math.pi / 2, 0)
    if bev: bevel(o, bev, 3)
    return o


def curve(points, r, m, name='curve', closed=False, res=6):
    c = bpy.data.curves.new(name, 'CURVE'); c.dimensions = '3D'; c.bevel_depth = r; c.bevel_resolution = res
    s = c.splines.new('NURBS'); s.points.add(len(points) - 1)
    for p, q in zip(s.points, points): p.co = (*q, 1)
    s.use_endpoint_u = not closed; s.use_cyclic_u = closed; s.order_u = 4; s.resolution_u = 12
    o = bpy.data.objects.new(name, c); bpy.context.scene.collection.objects.link(o); c.materials.append(m)
    return o


def outline(loops, depth, m, name='shape', bev=0.02, seg=3, scale=1.0):
    """Closed loops of (x, z) – the first is the outer edge, holes by even-odd – pulled towards the camera and rounded."""
    c = bpy.data.curves.new(name, 'CURVE'); c.dimensions = '2D'; c.fill_mode = 'BOTH'
    c.extrude = depth / 2; c.bevel_depth = bev; c.bevel_resolution = seg
    for loop in loops:
        s = c.splines.new('POLY'); s.points.add(len(loop) - 1); s.use_cyclic_u = True
        for p, (x, z) in zip(s.points, loop): p.co = (x * scale, z * scale, 0, 1)
    c.offset = -bev
    o = bpy.data.objects.new(name, c); bpy.context.scene.collection.objects.link(o); c.materials.append(m)
    o.rotation_euler = (math.pi / 2, 0, 0)
    return o


def copies(o, n, axis='Y', center=(0, 0, 0), start=0.0):
    out = [o]
    base = o.matrix_world.copy() if o.parent else Matrix.LocRotScale(o.location, o.rotation_euler, o.scale)
    for k in range(n):
        r = Matrix.Rotation(start + 2 * math.pi * k / n, 4, axis)
        t = o if k == 0 else o.copy()
        if k: bpy.context.scene.collection.objects.link(t); out.append(t)
        t.matrix_world = Matrix.Translation(center) @ r @ base
    return out


def group(objs, name='group'):
    e = bpy.data.objects.new(name, None); bpy.context.scene.collection.objects.link(e)
    for o in objs:
        m = o.matrix_world.copy() if o.matrix_world != Matrix() else Matrix.LocRotScale(o.location, o.rotation_euler, o.scale)
        o.parent = e; o.matrix_local = m
    return e


def everything(): return [o for o in bpy.context.scene.collection.objects]


# ── light and camera ──
def area(at, look, size, power, color=(1, 1, 1), size_y=None, hide=True):
    l = bpy.data.lights.new('a', 'AREA'); l.energy = power; l.color = color; l.size = size
    if size_y: l.shape = 'RECTANGLE'; l.size_y = size_y
    o = bpy.data.objects.new('a', l); bpy.context.scene.collection.objects.link(o)
    o.location = at; o.rotation_euler = (Vector(look) - Vector(at)).to_track_quat('-Z', 'Y').to_euler()
    o.visible_camera = not hide
    return o


def point(at, power, color=HOT, r=0.1):
    l = bpy.data.lights.new('p', 'POINT'); l.energy = power; l.color = color; l.shadow_soft_size = r
    o = bpy.data.objects.new('p', l); bpy.context.scene.collection.objects.link(o); o.location = at
    o.visible_camera = False
    return o


def camera(at, look, lens=50, dof=None, fstop=2.8):
    c = bpy.data.cameras.new('c'); c.lens = lens
    o = bpy.data.objects.new('c', c); bpy.context.scene.collection.objects.link(o)
    o.location = at; o.rotation_euler = (Vector(look) - Vector(at)).to_track_quat('-Z', 'Y').to_euler()
    if dof is not None:
        c.dof.use_dof = True; c.dof.aperture_fstop = fstop
        c.dof.focus_distance = dof if isinstance(dof, (int, float)) else (Vector(dof) - Vector(at)).length
    bpy.context.scene.camera = o
    return o


def studio(warm=1.0, cool=1.0, k=1.0):
    """The light every single object stands in: a big soft light over it, a cool edge on the left, a warm one on the right."""
    area((-1.5, -5, 6.5), (0, 0, 0), 4, 420 * k, (1, .95, .9))
    area((-7, -1.5, 1.5), (0, 0, 0), 1.2, 300 * k * cool, (.62, .76, 1), 6)
    area((7, -.5, .5), (0, 0, 0), 1.2, 420 * k * warm, (1, .5, .2), 6)
    area((0, 5, 4), (0, 0, 0), 5, 260 * k * warm, (1, .62, .32))


def render(name, w, h, depth=None):
    s = bpy.context.scene
    s.render.resolution_x = int(w); s.render.resolution_y = int(h); s.render.resolution_percentage = 100
    s.render.image_settings.file_format = 'PNG'
    s.render.image_settings.color_mode = 'RGBA' if s.render.film_transparent else 'RGB'
    s.render.filepath = os.path.join(OUT, name + '.png')
    bpy.ops.render.render(write_still=True)
    if depth: depth_of(name, w, h, *depth)
    return s.render.filepath


def depth_of(name, w, h, near, far):
    """The same view as a grey map: white = close. (The app moves the picture by it as the mouse goes.)"""
    s = bpy.context.scene
    m = bpy.data.materials.new('depth'); m.use_nodes = True; n = m.node_tree.nodes; n.clear()
    cd = n.new('ShaderNodeCameraData'); mr = n.new('ShaderNodeMapRange'); e = n.new('ShaderNodeEmission'); o = n.new('ShaderNodeOutputMaterial')
    mr.inputs['From Min'].default_value = near; mr.inputs['From Max'].default_value = far; mr.inputs['To Min'].default_value = 1; mr.inputs['To Max'].default_value = 0
    l = m.node_tree.links; l.new(cd.outputs['View Distance'], mr.inputs[0]); l.new(mr.outputs[0], e.inputs[0]); l.new(e.outputs[0], o.inputs[0])
    keep = (s.cycles.samples, s.view_settings.view_transform, s.view_settings.look, s.view_settings.exposure, s.world, s.cycles.use_denoising)
    s.view_layers[0].material_override = m
    s.world = bpy.data.worlds.new('none'); s.world.use_nodes = True; s.world.node_tree.nodes['Background'].inputs[0].default_value = (0, 0, 0, 1)
    s.cycles.samples = 24; s.view_settings.view_transform = 'Raw'; s.view_settings.look = 'None'; s.view_settings.exposure = 0
    vols = [x for x in bpy.data.objects if x.get('fog')]
    for x in vols: x.hide_render = True
    s.render.resolution_x = int(w / 2); s.render.resolution_y = int(h / 2)
    s.render.filepath = os.path.join(OUT, name + '-depth.png'); bpy.ops.render.render(write_still=True)
    s.view_layers[0].material_override = None
    s.cycles.samples, s.view_settings.view_transform, s.view_settings.look, s.view_settings.exposure, s.world, s.cycles.use_denoising = keep
    for x in vols: x.hide_render = False


def args(): return [a for a in sys.argv[1:] if not a.startswith('-')]
