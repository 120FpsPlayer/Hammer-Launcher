"""The heart of the app: a turbine of blackened steel and titanium with hot metal behind its blades and the hammer on its hub.

    python core.py still|housing|rotor [cold|hot]
Layers (all from the same camera, transparent): the housing, the ring of 60 lamps (lit – the app shows as much of it as is done),
the rotor in FRAMES pictures of one blade's step (a full turn is BLADES of them), the hub with the hammer.
"""
from kit import *

BLADES = 24
FRAMES = 24
SIZE = 1000


def hammer(m_head, m_grip, m_edge, s=1.0):
    """A forged sledge hammer seen from the side, about 2 high: a head with chamfered faces, a collar, a wrapped grip."""
    o = []
    head = box((1.5 * s, .5 * s, .56 * s), (0, 0, .62 * s), m_head, 'head', .07 * s, 4)
    o.append(head)
    for x in (-1, 1):
        o.append(box((.16 * s, .6 * s, .66 * s), (x * .74 * s, 0, .62 * s), m_edge, 'face', .06 * s, 4))
        o.append(box((.05 * s, .54 * s, .6 * s), (x * .5 * s, 0, .62 * s), m_edge, 'band', .015 * s, 3))
    o.append(box((.3 * s, .54 * s, .7 * s), (0, 0, .62 * s), m_edge, 'collar', .04 * s, 3))
    o.append(cyl(.1 * s, 1.5 * s, (0, 0, -.42 * s), m_grip, 'grip', 'Z', 48, .02 * s))
    for k in range(9):
        o.append(cyl(.118 * s, .05 * s, (0, 0, (-.5 - k * .075) * s), m_grip, 'wrap', 'Z', 48, .02 * s))
    o.append(cyl(.14 * s, .12 * s, (0, 0, -1.18 * s), m_edge, 'pommel', 'Z', 48, .03 * s))
    return o


def housing():
    o = []
    # the outer body: stepped, with a deep groove for the lamps
    o.append(lathe([(2.62, .9), (3.42, .9), (3.5, .8), (3.5, .1), (3.4, -.05), (3.1, -.12), (3.06, -.02), (2.86, -.02), (2.82, -.16), (2.62, -.22), (2.52, -.12), (2.44, .2), (2.44, .9), (2.62, .9)], black(), 'body', 256, bev=.018))
    o.append(lathe([(2.4, .6), (2.4, -.02), (2.46, -.2), (2.58, -.285), (2.66, -.27), (2.66, -.2), (2.52, -.1), (2.46, .1), (2.46, .6)], titan(), 'lip', 256, bev=.012))
    o.append(lathe([(3.36, -.06), (3.44, -.1), (3.54, .02), (3.54, .16), (3.46, .16)], titan(), 'edge', 256, bev=.01))
    o.append(lathe([(3.12, -.13), (3.17, -.17), (3.3, -.14), (3.34, -.08)], steel(), 'step', 256, bev=.008))
    # clamps and bolts
    for k in range(6):
        a = math.pi / 6 + k * math.pi / 3
        g = group([box((.7, .5, .4), (0, .1, 3.38), steel(), 'clamp', .05, 4), box((.5, .1, .2), (0, -.18, 3.38), titan(), 'plate', .02, 3), cyl(.055, .06, (-.16, -.24, 3.38), black(), 'b', bev=.012, n=6), cyl(.055, .06, (.16, -.24, 3.38), black(), 'b', bev=.012, n=6)])
        g.rotation_euler = (0, a, 0); o.append(g)
    for k in range(36):
        a = 2 * math.pi * (k + .5) / 36
        if min(abs((a - (math.pi / 6 + j * math.pi / 3) + math.pi) % (2 * math.pi) - math.pi) for j in range(6)) < .13: continue
        o.append(cyl(.045, .05, (3.225 * math.sin(a), -.16, 3.225 * math.cos(a)), titan(), 'bolt', bev=.01, n=6))
    return o


def lamps(power):
    o = []
    m = hot(power, 'lamp', (1.0, .26, .03)) if power else mat('lamp-off', (.05, .03, .02), 0, .25, coat=1)
    for k in range(60):
        a = 2 * math.pi * (k + .5) / 60
        b = box((.13, .06, .19), (0, 0, 0), m, 'lamp', .02, 3)
        b.location = (2.96 * math.sin(a), -.055, 2.96 * math.cos(a)); b.rotation_euler = (0, a, 0); o.append(b)
    return o


def rotor(turn=0.0):
    o = []
    bm = bmesh.new(); U, V = 14, 18
    grid = []
    for i in range(U + 1):
        t = i / U; r = 1.06 + t * 1.3
        tw = .95 - .55 * t; sweep = .34 * t * t
        half = .235 + .125 * t
        row = []
        for j in range(V + 1):
            s = (j / V - .5) * 2
            thick = .035 * (1 - s * s) + .004
            u = s * half; camber = .1 * (1 - s * s)
            x = u * math.cos(tw) - camber * math.sin(tw); d = u * math.sin(tw) + camber * math.cos(tw)
            ang = x / r + sweep
            row.append((r * math.sin(ang), d, r * math.cos(ang), thick))
        grid.append(row)
    top = [[bm.verts.new((x, y - th, z)) for x, y, z, th in row] for row in grid]
    bot = [[bm.verts.new((x, y + th, z)) for x, y, z, th in row] for row in grid]
    for i in range(U):
        for j in range(V):
            bm.faces.new((top[i][j], top[i][j + 1], top[i + 1][j + 1], top[i + 1][j]))
            bm.faces.new((bot[i][j], bot[i + 1][j], bot[i + 1][j + 1], bot[i][j + 1]))
        bm.faces.new((top[i][0], top[i + 1][0], bot[i + 1][0], bot[i][0])); bm.faces.new((top[i][V], bot[i][V], bot[i + 1][V], top[i + 1][V]))
    for j in range(V):
        bm.faces.new((top[U][j], top[U][j + 1], bot[U][j + 1], bot[U][j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new('blade'); bm.to_mesh(me); bm.free()
    b = link(me, 'blade', titan())
    o += copies(b, BLADES)
    o.append(lathe([(1.12, .5), (1.12, -.1), (1.06, -.2), (.96, -.24), (.92, -.2), (.92, .5)], steel(), 'root', 160, bev=.012))
    g = group(o, 'rotor'); g.rotation_euler = (0, turn, 0)
    return g


def hub(lit):
    o = [lathe([(0.001, -.36), (.72, -.36), (.8, -.33), (.88, -.24), (.9, -.1), (.9, .4)], black(), 'cap', 192, bev=.012),
         lathe([(.82, -.335), (.85, -.36), (.905, -.27), (.885, -.23)], gold(), 'trim', 192, bev=.006)]
    h = hammer(gold(), titan(), gold(), .56)
    g = group(h, 'mark'); g.location = (-.015, -.42, -.015); g.rotation_euler = (0, math.radians(40), 0)
    o.append(g)
    return o


def furnace(power):
    """The hot metal behind the blades."""
    m = bpy.data.materials.new('furnace'); m.use_nodes = True; nt = m.node_tree; n = nt.nodes; n.clear()
    tc = n.new('ShaderNodeTexCoord'); no = n.new('ShaderNodeTexNoise'); no.inputs['Scale'].default_value = 1.7; no.inputs['Detail'].default_value = 8
    ra = n.new('ShaderNodeValToRGB'); e = n.new('ShaderNodeEmission'); ou = n.new('ShaderNodeOutputMaterial')
    ra.color_ramp.elements[0].position = .32; ra.color_ramp.elements[0].color = (.55, .035, .002, 1)
    ra.color_ramp.elements[1].position = .7; ra.color_ramp.elements[1].color = (1, .32, .05, 1)
    e.inputs[1].default_value = power
    l = nt.links; l.new(tc.outputs['Object'], no.inputs['Vector']); l.new(no.outputs[0], ra.inputs[0]); l.new(ra.outputs[0], e.inputs[0]); l.new(e.outputs[0], ou.inputs[0])
    return lathe([(.3, .95), (2.5, .95)], m, 'furnace', 128)


def view():
    # a little from the left and from above: one sees that it is deep
    camera((-3.6, -12.6, 2.1), (0, .1, 0), 58)


def light(k=1.0, warm=1.0):
    area((-3, -7, 7), (0, 0, 0), 4.5, 620 * k, (1, .95, .9))
    area((-8, -4, 0), (0, 0, 0), 1.0, 420 * k, (.6, .75, 1), 7)
    area((8, -2.5, -1), (0, 0, 0), 1.0, 620 * k * warm, (1, .5, .2), 7)
    area((0, -5, -7), (0, 0, 0), 5, 120 * k * warm, (1, .6, .3))
    area((1.5, -10, 2.5), (0, 0, 0), 1.2, 90 * k, (1, 1, 1), 3)
    area((3.4, -8, -1.5), (0, -.4, 0), 2.6, 170 * k, (1, .86, .68), 2.6)  # what the gold of the hammer mirrors


def hold(objs):
    """Seen only as a shadow and a reflection: what belongs to another layer."""
    for o in objs:
        for x in [o, *o.children_recursive]: x.is_holdout = True


def build(kind, state, turn=0.0):
    lit = state == 'hot'
    s = reset(150, True)
    parts = {'housing': housing(), 'lamps': lamps(5.2 if lit else 0), 'rotor': [rotor(turn)], 'hub': hub(lit), 'furnace': [furnace(11 if lit else 1.5)]}
    light(1.0 if lit else .85, 1.25 if lit else .8)
    view()
    show = {'still': ['housing', 'lamps', 'rotor', 'hub', 'furnace'], 'housing': ['housing', 'lamps'], 'rotor': ['rotor', 'hub', 'furnace']}[kind]
    for k, v in parts.items():
        if k not in show: hold(v)
    return s


if __name__ == '__main__':
    a = args(); kind = a[0] if a else 'still'; state = a[1] if len(a) > 1 else 'hot'
    size = int(os.environ.get('ART_SIZE', SIZE))
    build(kind, state)
    if kind == 'rotor':
        g = bpy.data.objects['rotor']
        only = [int(x) for x in a[2].split(',')] if len(a) > 2 else range(FRAMES)
        for f in only:
            g.rotation_euler = (0, 2 * math.pi / BLADES * f / FRAMES, 0)
            render(f'rotor-{state}-{f:02d}', size, size)
    else:
        render(f'core-{kind}-{state}', size, size)
