"""What stands behind the pages: Hammer's evening – the same warm sky, lamps and floating islands as behind the launcher's pages, but smooth and round,
never blocks. One monument per page: a rocket (Start), a gamepad (Gry), gears (Tweaki), a dish (Ping), a raked garden (Porządki), a gauge
(Test FPS), an hourglass (Cofnij, Ustawienia). `start-go` is the rocket with its engine lit: BOOST pressed, or a game running.

    python world.py [name,name]        → out/bg-<name>.png + -depth.png      (ART_Q=0.25: a draft in seconds)
"""
from kit import *
from mathutils import noise

W, H = (640, 360) if Q < 1 else (1664, 936)
CREAM = (.86, .74, .60); ORANGE = (.86, .26, .05); RUST = (.46, .10, .035); PLUM = (.115, .06, .13); GOLD_ = (.95, .46, .10); WOOD = (.20, .095, .045)


def soft(name, color, rough=.6, coat=0.0, sheen=0.0, metal=0.0, vary=0.0):
    if name in bpy.data.materials: return bpy.data.materials[name]
    m = mat(name, color, metal, rough, coat=coat); b = m.node_tree.nodes['Principled BSDF']
    if sheen: b.inputs['Sheen Weight'].default_value = sheen; b.inputs['Sheen Tint'].default_value = (1, .7, .4, 1)
    if vary:
        n = m.node_tree.nodes; l = m.node_tree.links; g = n.new('ShaderNodeTexCoord'); t = n.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = .35; t.inputs['Detail'].default_value = 5
        r = n.new('ShaderNodeValToRGB'); k = 1 - vary; r.color_ramp.elements[0].position = .32; r.color_ramp.elements[1].position = .68
        r.color_ramp.elements[0].color = (*[c * k for c in color], 1); r.color_ramp.elements[1].color = (*[min(1, c * (1 + vary)) for c in color], 1)
        l.new(g.outputs['Object'], t.inputs['Vector']); l.new(t.outputs[0], r.inputs[0]); l.new(r.outputs[0], b.inputs['Base Color'])
    return m


def cream(): return soft('cream', CREAM, .38, .5)
def orange(): return soft('orange', ORANGE, .34, .6)
def rust(): return soft('rust', RUST, .4, .5)
def plum(): return soft('plum', PLUM, .5, .3)
def brass(): return soft('brass', GOLD_, .28, .4, metal=.65)
def wood(): return soft('wood', WOOD, .7)
def stone(): return soft('stone', (.20, .135, .15), .75, vary=.25)
def lamp_(p=9): return hot(p, f'lamp{p}', (1, .50, .16))


def sky(sun=(.30, .95, .16)):
    """Plum above, pink, then fire over the hills; the sun low behind them."""
    s = bpy.context.scene; nt = s.world.node_tree; n = nt.nodes; l = nt.links; bg = n['Background']
    tc = n.new('ShaderNodeTexCoord'); sep = n.new('ShaderNodeSeparateXYZ'); ra = n.new('ShaderNodeValToRGB'); mr = n.new('ShaderNodeMapRange')
    mr.inputs['From Min'].default_value = -.06; mr.inputs['From Max'].default_value = .62
    e = ra.color_ramp.elements; e[0].position = 0; e[0].color = (.98, .27, .055, 1); e[1].position = 1; e[1].color = (.075, .035, .12, 1)
    for p, c in ((.10, (.90, .235, .075)), (.26, (.60, .15, .12)), (.52, (.25, .075, .17))): x = ra.color_ramp.elements.new(p); x.color = (*c, 1)
    l.new(tc.outputs['Generated'], sep.inputs[0]); l.new(sep.outputs['Z'], mr.inputs[0]); l.new(mr.outputs[0], ra.inputs[0])
    # the glow round the sun
    v = n.new('ShaderNodeVectorMath'); v.operation = 'DOT_PRODUCT'; d = Vector(sun).normalized(); v.inputs[1].default_value = d
    pw = n.new('ShaderNodeMath'); pw.operation = 'POWER'; pw.inputs[1].default_value = 34; cl = n.new('ShaderNodeMath'); cl.operation = 'MAXIMUM'; cl.inputs[1].default_value = 0
    mx = n.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'ADD'; mx.inputs[7].default_value = (.85, .30, .05, 1)
    l.new(tc.outputs['Generated'], v.inputs[0]); l.new(v.outputs['Value'], cl.inputs[0]); l.new(cl.outputs[0], pw.inputs[0]); l.new(pw.outputs[0], mx.inputs[0]); l.new(ra.outputs[0], mx.inputs[6]); l.new(mx.outputs[2], bg.inputs[0])
    bg.inputs[1].default_value = .56
    a = bpy.data.lights.new('sun', 'SUN'); a.energy = 3.6; a.color = (1, .42, .15); a.angle = math.radians(5); o = bpy.data.objects.new('sun', a); bpy.context.scene.collection.objects.link(o)
    o.rotation_euler = (-Vector((d.x, d.y, max(d.z, .2)))).to_track_quat('-Z', 'Y').to_euler()
    # from our side, so that what looks at us is not black
    area((-9, -13, 9), (0, 2, 1), 7, 900, (1, .74, .56)); area((12, -9, 6), (0, 3, 1), 5, 420, (1, .56, .30))


def height(x, y, flat=(0, 0, 5)):
    d = math.hypot(x - flat[0], y - flat[1]); k = max(0, min(1, (d - flat[2]) / 9)); k = k * k * (3 - 2 * k)
    far = max(0, y - 6)
    return k * (noise.noise(Vector((x * .09, y * .09, 2))) * 1.5 + noise.noise(Vector((x * .23, y * .23, 7))) * .35 + far * .035 + noise.noise(Vector((x * .045, y * .045, 9))) * far * .11)


def ground(flat=(0, 0, 5), color=(.36, .20, .06), fn=None, n=190, size=70, name='grass'):
    bm = bmesh.new(); bmesh.ops.create_grid(bm, x_segments=n, y_segments=n, size=size / 2)
    for v in bm.verts:
        v.co.y += size / 2 - 14; v.co.z = height(v.co.x, v.co.y, flat) + (fn(v.co.x, v.co.y) if fn else 0)
    me = bpy.data.meshes.new('ground'); bm.to_mesh(me); bm.free()
    return link(me, 'ground', soft(name, color, .85, sheen=.5, vary=.35))


def ball(r, at, m, squash=(1, 1, 1), rough=0.0, seed=0, div=4):
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=div, radius=r)
    for v in bm.verts:
        if rough: v.co *= 1 + rough * noise.noise(v.co * (1.7 / r) + Vector((seed * 7.3, seed, 3)))
        v.co = Vector((v.co.x * squash[0], v.co.y * squash[1], v.co.z * squash[2]))
    me = bpy.data.meshes.new('ball'); bm.to_mesh(me); bm.free(); o = link(me, 'ball', m); o.location = at
    return o


def tree(x, y, s=1.0, z=None, seed=1):
    r = random.Random(seed); z = height(x, y, FLAT) if z is None else z
    cyl(.16 * s, 1.7 * s, (x, y, z + .7 * s), wood(), 'trunk', 'Z', 24, .04 * s, .09 * s)
    ms = [soft('leaf1', (.80, .25, .035), .7, sheen=.4), soft('leaf2', (.90, .38, .06), .7, sheen=.4), soft('leaf3', (.55, .12, .03), .7, sheen=.4)]
    for k in range(6):
        a = k * 2.4 + r.random(); d = .5 * s * (0 if k == 0 else 1)
        ball((.85 if k == 0 else .5 + .2 * r.random()) * s, (x + d * math.cos(a), y + d * math.sin(a), z + (2.05 + (.35 if k == 0 else r.uniform(-.35, .5))) * s), ms[(k + seed) % 3], (1, 1, .86), .22, k + seed, 3)


def island(at, s=1.0, seed=1, house=False):
    r = random.Random(seed); x, y, z = at
    prof = [(0.001, -1.9), (.18, -1.6), (.36, -1.15), (.72, -.75), (1.05, -.35), (1.22, -.1), (1.2, .02), (0.001, .02)]
    o = lathe([(a * s, b * s) for a, b in prof], stone(), 'rock', 48); o.rotation_euler = (math.pi / 2, 0, 0); o.location = at
    for v in o.data.vertices: v.co *= 1 + .16 * noise.noise(v.co * (1.6 / s) + Vector((seed * 3, 1, 5)))
    ball(1.2 * s, (x, y, z), soft('grass', (.36, .20, .06), .85, sheen=.5, vary=.35), (1, 1, .16), .1, seed)
    tree(x - .35 * s, y, .55 * s, z + .1 * s, seed)
    if house:
        cyl(.26 * s, .8 * s, (x + .45 * s, y - .1 * s, z + .5 * s), cream(), 'tower', 'Z', 40, .05 * s); cyl(.36 * s, .42 * s, (x + .45 * s, y - .1 * s, z + 1.08 * s), rust(), 'roof', 'Z', 40, .03 * s, .02 * s)
        ball(.07 * s, (x + .42 * s, y - .35 * s, z + .6 * s), lamp_(14))


def cloud(at, s=1.0, seed=1):
    r = random.Random(seed); m = soft('cloud', (.90, .46, .36), .95); m.node_tree.nodes['Principled BSDF'].inputs['Emission Color'].default_value = (.85, .30, .20, 1); m.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = .22
    for k in range(9): ball((.55 + .5 * r.random()) * s, (at[0] + (k - 4) * .62 * s, at[1] + r.uniform(-.4, .4), at[2] + (.42 - .055 * (k - 4) ** 2 + r.uniform(-.12, .12)) * s), m, (1.15, .8, .72), .08, k, 3)


def lantern(x, y, h=1.5, power=16):
    z = height(x, y, FLAT)
    cyl(.055, h, (x, y, z + h / 2), wood(), 'post', 'Z', 24, .01); cyl(.17, .07, (x, y, z + h), wood(), 'cap', 'Z', 32, .02); cyl(.2, .08, (x, y, z + h + .42), wood(), 'cap', 'Z', 32, .03, .1)
    ball(.17, (x, y, z + h + .21), lamp_(12), (1, 1, 1.15), 0, 0, 3); point((x, y - .02, z + h + .2), power, (1, .48, .16), .2)


def path(points, seed=3):
    r = random.Random(seed)
    for x, y in points:
        for k in range(3):
            px, py = x + r.uniform(-.55, .55), y + r.uniform(-.35, .35); o = cyl(r.uniform(.22, .42), .09, (px, py, height(px, py, FLAT) + .02), stone(), 'slab', 'Z', 28, .035); o.scale = (1, r.uniform(.7, 1), 1)


def pad(at=(0, 0), r=2.6):
    x, y = at
    cyl(r, .34, (x, y, .15), plum(), 'pad1', 'Z', 96, .08); cyl(r * .8, .3, (x, y, .44), cream(), 'pad2', 'Z', 96, .08)
    t = lathe([(r * .9, 0), (r * .93, .035), (r * .97, .035), (r, 0)], lamp_(6), 'trim', 120); t.rotation_euler = (math.pi / 2, 0, 0); t.location = (x, y, .31)


def world(flat, trees=(), islands=(), clouds=(), lamps=(), stones=(), color=(.36, .20, .06), fn=None, n=190):
    global FLAT
    FLAT = flat; ground(flat, color, fn, n)
    for i, t in enumerate(trees): tree(*t, seed=i + 2)
    for i, a in enumerate(islands): island(a[:3], a[3], i + 1, i % 2 == 0)
    for i, a in enumerate(clouds): cloud(a[:3], a[3], i + 1)
    for a in lamps: lantern(*a)
    path(stones)


def far(): return dict(islands=[(-8.5, 19, 6.2, 2.0), (10.5, 23, 8.6, 1.9), (-2.4, 34, 10.2, 1.7)], clouds=[(-13, 40, 13.5, 2.4), (9, 44, 16.5, 2.8), (20, 38, 10.5, 2.0), (-22, 42, 8.5, 1.9)])


def take(name, at=(0, -13, 2.5), look=(0, 4, 2.9), lens=33, depth=(9, 40)):
    camera(at, look, lens); render('bg-' + name, W, H, depth)


def rocket(x, y, z, lit):
    body = [(0.001, 5.3), (.16, 5.18), (.42, 4.75), (.68, 4.1), (.86, 3.3), (.92, 2.5), (.88, 1.6), (.74, .8), (.6, .42), (0.001, .42)]
    def up(p, m, name, n=128): o = lathe(p, m, name, n); o.rotation_euler = (math.pi / 2, 0, 0); o.location = (x, y, z); return o
    up(body, cream(), 'body'); up([(0.001, 5.36), (.17, 5.22), (.44, 4.77), (.62, 4.32), (.60, 4.3)], orange(), 'nose'); up([(.885, 3.18), (.915, 3.16), (.935, 2.96), (.915, 2.94)], orange(), 'band'); up([(.8, 1.12), (.845, 1.1), (.8, .9), (.765, .9)], orange(), 'band2')
    up([(.34, .5), (.38, .44), (.52, .02), (.56, 0), (.5, 0), (.34, .4)], plum(), 'nozzle')
    for k in range(4):
        a = math.radians(45 + 90 * k + 12); f = outline([[(.62, 1.75), (1.05, 1.3), (1.62, .35), (1.66, -.12), (1.5, -.2), (1.12, .22), (.62, .5)]], .16, orange(), 'fin', .06, 5)
        f.rotation_euler = (math.pi / 2, 0, a); f.location = (x, y, z)
    a = math.radians(-14); wx, wy = x + .9 * math.sin(a), y - .9 * math.cos(a)
    for r, d, m in ((.36, .1, brass()), (.27, .13, soft('glass', (.05, .10, .16), .05, 1))): c = cyl(r, d, (wx, wy, z + 3.72 if False else z + 3.55), m, 'window', 'Y', 64, .03); c.rotation_euler = (math.pi / 2 - .10, 0, a)
    if lit:
        for s, p, c in ((1, 7, (1, .22, .02)), (.66, 16, (1, .42, .08)), (.36, 30, (1, .75, .35))):
            f = lathe([(0.001, .3), (.36 * s, .2), (.5 * s, -.3), (.42 * s, -1.1), (.2 * s, -1.9), (0.001, -2.5 * (.6 + .4 * s))], hot(p, f'fire{s}', c), 'fire', 64); f.rotation_euler = (math.pi / 2, 0, 0); f.location = (x, y - (1 - s) * .3, z)
        point((x, y - .9, z - .6), 1500, (1, .42, .12), .6); r = random.Random(4); m = soft('smoke', (.95, .62, .44), .95)
        m.node_tree.nodes['Principled BSDF'].inputs['Emission Color'].default_value = (1, .30, .10, 1); m.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = .16
        for k in range(190):  # many small round puffs, lower and smaller the further they roll
            a = k * 2.399963; d = .8 + 4.5 * (k / 190) ** .8 + r.uniform(-.3, .3); size = r.uniform(.30, .62) * (1.25 - d * .11)
            ball(size, (x + d * math.cos(a), y + d * math.sin(a) * .85, .1 + size * .7 + max(0, 1.0 - d * .24) * r.random()), m, (1, 1, .92), .05, k, 3)


def start(lit=False):
    reset(48, exposure=.12); sky()
    world((.6, 3, 3.4), [(-7.4, 6.5, 1.35), (-10.6, 10, 1.7), (7.6, 9.5, 1.5), (11.5, 14, 1.9), (-5.2, 12.5, 1.1), (5.2, 15, 1.2)], lamps=[(-3.1, .6), (4.3, .9), (-5.8, 4.2), (6.2, 5.2)], stones=[(-.3 + math.sin(k * .7) * .35, -9 + k * 1.15) for k in range(9)], **far())
    pad((.6, 3)); lift = 1.75 if lit else .62
    rocket(.6, 3, lift + .35, lit)
    for k in range(9):  # the tower beside it
        z = .7 + k * .56
        for dx in (-.24, .24): cyl(.045, .6, (3.0 + dx, 3.6, z), rust(), 'mast', 'Z', 16, .01)
        b = cyl(.03, .7, (3.0, 3.6, z), cream(), 'brace', 'X', 12, .005); b.rotation_euler = (0, math.radians(90 + (38 if k % 2 else -38)), 0)
    if not lit:
        for z in (2.6, 4.1): cyl(.06, 1.35, (2.2, 3.4, z), cream(), 'arm', 'X', 16, .02)
    ball(.12, (3.0, 3.6, 5.9), hot(20, 'beacon', (1, .16, .05)))
    take('start-go' if lit else 'start')


def games():
    reset(48, exposure=.12); sky()
    world((2.4, 3, 3.6), [(-7, 6.5, 1.35), (-10.4, 10.5, 1.8), (9.4, 8.5, 1.5), (12.5, 14, 1.8), (-3.6, 13.5, 1.1)], lamps=[(-1.6, .5), (6.4, .8), (-5.6, 4.6)], stones=[(1.2 + math.sin(k * .7) * .35, -9 + k * 1.15) for k in range(9)], **far())
    pad((2.4, 3), 2.9)
    P = [(-1.35, 1.0), (-.7, 1.12), (0, 1.06), (.7, 1.12), (1.35, 1.0), (1.95, .62), (2.3, -.1), (2.5, -.95), (2.36, -1.5), (1.9, -1.62), (1.45, -1.3), (.95, -.62), (0, -.5), (-.95, -.62), (-1.45, -1.3), (-1.9, -1.62), (-2.36, -1.5), (-2.5, -.95), (-2.3, -.1), (-1.95, .62)]
    c = bpy.data.curves.new('pad', 'CURVE'); c.dimensions = '2D'; c.fill_mode = 'BOTH'; c.extrude = .1; c.bevel_depth = .34; c.bevel_resolution = 10
    s = c.splines.new('NURBS'); s.points.add(len(P) - 1); s.use_cyclic_u = True; s.order_u = 4; s.resolution_u = 14
    for p, (x, z) in zip(s.points, P): p.co = (x, z, 0, 1)
    c.offset = -.3; o = bpy.data.objects.new('pad', c); bpy.context.scene.collection.objects.link(o); c.materials.append(cream()); o.rotation_euler = (math.pi / 2, 0, 0)
    parts = [o]
    for x, z in ((-.62, -.02), (.62, -.02)): parts += [cyl(.36, .1, (x, -.43, z), plum(), 'well', 'Y', 64, .03), cyl(.12, .3, (x, -.55, z), plum(), 'stem', 'Y', 48, .02), cyl(.27, .13, (x, -.72, z), orange(), 'stick', 'Y', 64, .05)]
    for (x, z), p in zip(((1.45, .72), (1.75, .42), (1.15, .42), (1.45, .12)), (12, 12, 12, 12)): parts.append(cyl(.135, .13, (x, -.46, z), hot(6, 'btn', (1, .38, .08)), 'button', 'Y', 48, .04))
    for w, h in ((.62, .2), (.2, .62)): parts.append(box((w, .14, h), (-1.45, -.46, .42), plum(), 'cross', .05, 4))
    for x in (-.22, .22): parts.append(box((.22, .08, .1), (x, -.44, .62), rust(), 'small', .04, 4))
    g = group(parts, 'gamepad'); g.location = (2.4, 3, 2.75); g.rotation_euler = (math.radians(-10), math.radians(6), math.radians(-16)); g.scale = (1.12, 1.12, 1.12)
    take('games')


def tweaks():
    reset(48, exposure=.12); sky()
    world((2.6, 3.4, 3.8), [(-7, 6.5, 1.35), (-10.4, 10.5, 1.8), (11.4, 9.5, 1.6), (-3.2, 13.5, 1.1)], lamps=[(-1.8, .6), (7.2, .6), (-5.6, 4.6)], stones=[(1.2 + math.sin(k * .7) * .35, -9 + k * 1.15) for k in range(9)], **far())
    def gear(r, n, at, m, turn=0.0, depth=.5):
        out = []; rt = r * .17
        for k in range(n):
            a = 2 * math.pi * k / n; p = math.pi / n
            for d, rr in ((-.62, r - rt), (-.36, r), (.36, r), (.62, r - rt)): out.append((rr * math.cos(a + p * d + turn), rr * math.sin(a + p * d + turn)))
        hole = [(r * .3 * math.cos(2 * math.pi * k / 48), r * .3 * math.sin(2 * math.pi * k / 48)) for k in range(48)]
        o = outline([out, hole], depth, m, 'gear', .09, 5); o.location = at
        t = lathe([(r * .3, -.02), (r * .33, -.1), (r * .42, -.1), (r * .46, -.02)], brass() if m.name != 'brass' else cream(), 'rim', 96); t.location = (at[0], at[1] - depth / 2 - .06, at[2]); return o
    gear(2.35, 14, (2.2, 3.6, 2.35), orange()); gear(1.45, 9, (5.05, 3.5, 3.72), cream(), .22); gear(1.05, 8, (4.62, 3.4, 1.2), brass(), .1); gear(.8, 7, (-.35, 3.4, .75), rust(), .2)
    take('tweaks')


def ping():
    reset(48, exposure=.12); sky()
    world((3.2, 4, 3.4), [(-7, 6.5, 1.35), (-10.4, 10.5, 1.8), (11.8, 9.5, 1.6), (-2.8, 13.5, 1.1)], lamps=[(-1.4, .6), (7.2, 1.2), (-5.6, 4.6)], stones=[(1.2 + math.sin(k * .7) * .35, -9 + k * 1.15) for k in range(9)], **far())
    pad((3.2, 4), 2.3); cyl(.5, 1.9, (3.2, 4, 1.4), cream(), 'foot', 'Z', 64, .06, .3); ball(.44, (3.2, 4, 2.5), rust())
    prof = [(r, .34 * r * r) for r in [i * 2.1 / 14 for i in range(15)]]; prof[0] = (0.001, 0); prof += [(2.16, 1.56), (2.12, 1.62)] + [(r, .34 * r * r + .11) for r in [i * 2.08 / 14 for i in range(14, 0, -1)]] + [(0.001, .11)]
    d = lathe([(a, -b) for a, b in prof], cream(), 'dish', 128); arm = [d]
    for k in range(3): a = 2 * math.pi * k / 3 + .5; arm.append(curve([(1.7 * math.cos(a), -1.0, 1.7 * math.sin(a)), (.8 * math.cos(a), -1.7, .8 * math.sin(a)), (0, -2.05, 0)], .035, plum(), 'strut'))
    arm += [cyl(.17, .34, (0, -2.05, 0), orange(), 'horn', 'Y', 48, .05)]; tip = ball(.13, (0, -2.3, 0), hot(24, 'tip', (1, .4, .1))); arm.append(tip)
    for k in range(4):
        r = .75 + k * .62; w = lathe([(r - .035, 0), (r, -.035), (r + .035, 0), (r, .035)], hot(5.5 - k * 1.1, f'wave{k}', (1, .34, .07)), 'wave', 96); w.location = (0, -2.7 - k * .75, 0); arm.append(w)
    g = group(arm, 'dish'); g.location = (3.2, 3.9, 2.95); g.rotation_euler = (math.radians(-30), 0, math.radians(-52))
    take('ping')


def clean():
    """A raked garden: rings in the sand round smooth stones."""
    reset(48, exposure=.12); sky()
    S = [(3.1, 3.2, 1.5), (-3.8, 1.2, .95), (7.4, 6.4, 1.1)]
    def rake(x, y):
        ds = [(math.hypot(x - a, y - b) - r, r) for a, b, r in S]; d = min(ds)[0]
        if d < 0 or y > 13 or abs(x) > 15: return 0
        return .055 * math.sin((d if d < 2.6 else y * .9 + .25 * math.sin(x * .4)) * 11)
    world((1.5, 3, 11), [(-8.5, 9.5, 1.5), (-12, 13, 1.9), (12.8, 11.5, 1.8)], lamps=[(-6.6, 3.6), (5.9, 1.2), (9.6, 3.6)], color=(.62, .40, .23), fn=rake, n=520, **far())
    for i, (x, y, r) in enumerate(S):
        ball(r, (x, y, r * .42), stone(), (1.12, 1, .66), .14, i + 3, 5); ball(r * .62, (x - r * .1, y - r * .05, r * 1.18), soft('stone2', (.42, .27, .22), .6, vary=.2), (1.1, 1, .6), .1, i + 9, 5)
        if i < 2: ball(r * .36, (x + r * .02, y - r * .05, r * 1.72), cream(), (1.1, 1, .66), .08, i + 5, 4)
    take('clean')


def fps():
    reset(48, exposure=.12); sky()
    world((2.8, 3.6, 3.8), [(-7, 6.5, 1.35), (-10.4, 10.5, 1.8), (11.6, 9.5, 1.6), (-3.0, 13.5, 1.1)], lamps=[(-1.6, .6), (7.4, .8), (-5.6, 4.6)], stones=[(1.2 + math.sin(k * .7) * .35, -9 + k * 1.15) for k in range(9)], **far())
    pad((2.8, 3.8), 3.1); cx, cz = 2.8, 3.05
    b = lathe([(0.001, .3), (2.55, .3), (2.62, .1), (2.6, -.12), (2.42, -.2), (2.28, -.12), (2.24, .02), (0.001, .02)], cream(), 'case', 160); b.location = (cx, 3.7, cz)
    f = lathe([(0.001, 0), (2.25, 0)], plum(), 'face', 120); f.location = (cx, 3.7, cz)
    for k in range(25):
        a = math.radians(215 - 250 * k / 24); big = k % 4 == 0; hotp = k > 17; L = .34 if big else .18; r = 1.98 - L / 2
        t = box((L, .07, .085 if big else .05), (cx + r * math.cos(a), 3.64, cz + r * math.sin(a)), hot(7 if hotp else 3.2, f'tick{hotp}', (1, .20, .03) if hotp else (1, .62, .30)), 'tick', .02, 3, (0, -a, 0))
    a = math.radians(215 - 250 * .83); n = outline([[(-.4, .1), (1.62, .03), (1.7, 0), (1.62, -.03), (-.4, -.1)]], .09, orange(), 'needle', .02, 3); n.rotation_euler = (math.pi / 2, -a, 0); n.location = (cx, 3.5, cz)
    cyl(.26, .2, (cx, 3.44, cz), brass(), 'boss', 'Y', 64, .06)
    take('fps')


def time_():
    reset(56, exposure=.12); sky()
    world((3, 3.4, 3.6), [(-7, 6.5, 1.35), (-10.4, 10.5, 1.8), (11.6, 9.5, 1.6), (-3.0, 13.5, 1.1)], lamps=[(-1.4, .6), (7.2, .8), (-5.6, 4.6)], stones=[(1.2 + math.sin(k * .7) * .35, -9 + k * 1.15) for k in range(9)], **far())
    pad((3, 3.4), 2.2); x, y = 3, 3.4
    def up(p, m, name, n=128): o = lathe(p, m, name, n); o.rotation_euler = (math.pi / 2, 0, 0); o.location = (x, y, .62); return o
    for z in (0, 4.35): up([(0.001, z), (1.3, z), (1.38, z + .1), (1.38, z + .26), (1.28, z + .36), (0.001, z + .36)], brass(), 'cap')
    for k in range(4): a = math.radians(45 + 90 * k); cyl(.085, 4.1, (x + 1.13 * math.cos(a), y + 1.13 * math.sin(a), 2.95), rust(), 'post', 'Z', 32, .02)
    g = mat('hour', (1, .86, .72), 0, .02, glass=True, ior=1.12); up([(.92, .36), (.98, .9), (.86, 1.5), (.42, 2.05), (.11, 2.35), (.42, 2.65), (.86, 3.2), (.98, 3.8), (.92, 4.35)], g, 'glass')
    s = hot(3.4, 'sand', (1, .40, .08)); up([(0.001, 1.35), (.5, .95), (.82, .62), (.86, .4), (0.001, .4)], s, 'low'); up([(0.001, 2.45), (.12, 2.5), (.38, 2.76), (.66, 3.08), (.4, 3.02), (0.001, 2.92)], s, 'high'); cyl(.022, 1.3, (x, y, .62 + 1.85), s, 'fall', 'Z', 16, 0)
    point((x, y - 1.6, 1.6), 60, (1, .45, .12), .5)
    take('time')


SCENES = {'start': start, 'start-go': lambda: start(True), 'games': games, 'tweaks': tweaks, 'ping': ping, 'clean': clean, 'fps': fps, 'time': time_}
if __name__ == '__main__':
    a = args()
    for n in (a[0].split(',') if a else SCENES): random.seed(7); SCENES[n]()
