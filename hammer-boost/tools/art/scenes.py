"""What stands behind the pages: close looks at real things of a gaming computer, in the dark, with the glow of the hammer's fire.

    python scenes.py [name,name]          → out/bg-<name>.png + out/bg-<name>-depth.png (1920×1080)
The left side and the middle stay dark: that is where the panels are.
"""
from kit import *

W, H = 1920, 1080
random.seed(7)


def haze(size, at, density=.02, color=(1, .8, .6)):
    o = box(size, at, None, 'haze', 0); o['fog'] = True
    m = bpy.data.materials.new('fog'); m.use_nodes = True; n = m.node_tree.nodes; n.clear()
    v = n.new('ShaderNodeVolumePrincipled'); v.inputs['Density'].default_value = density; v.inputs['Color'].default_value = (*color, 1); v.inputs['Anisotropy'].default_value = .5
    u = n.new('ShaderNodeOutputMaterial'); m.node_tree.links.new(v.outputs[0], u.inputs['Volume']); o.data.materials.append(m)
    return o


def start():
    """The hall the core hangs in."""
    reset(130, exposure=.1)
    floor = mat('floor', (.02, .02, .022), .0, .12, coat=.8, rough_var=.1, bump=.02, scale=3)
    box((60, 60, .2), (0, 10, -4.6), floor, 'floor', 0)
    wall = mat('wall', (.03, .03, .033), .9, .42, rough_var=.12, scale=2, bump=.05)
    for k in range(-14, 15):
        x = k * 1.5
        box((1.18, .8, 13), (x, 9 + .02 * k * k, 1.2), wall, 'rib', .08, 3)
        if k % 2 == 0: box((.05, .1, 13), (x + .75, 9.1 + .02 * k * k, 1.2), hot(1.1 if abs(k - 3) < 5 else .22, f'line{abs(k-3) < 5}', (1, .2, .02)), 'line', 0)
    for z in (-3.4, 5.6): box((46, .5, .5), (0, 8.4, z), steel(), 'rail', .06, 3)
    for k in range(-9, 10): cyl(.12, .3, (k * 2.3, 8.1, 5.6), titan(), 'bolt', bev=.02, n=6)
    # a round frame on the floor for the core, and its cables
    c = lathe([(3.0, 0), (3.0, .5), (3.4, .7), (4.4, .7), (4.6, .5), (4.6, 0)], black(), 'dais', 160, bev=.03); c.rotation_euler = (math.pi / 2, 0, 0); c.location = (3.1, 4.2, -4.5)
    r = lathe([(3.9, .72), (3.96, .76), (4.08, .76), (4.14, .72)], hot(3.2, 'ring', (1, .2, .02)), 'ring', 160); r.rotation_euler = (math.pi / 2, 0, 0); r.location = (3.1, 4.2, -4.52)
    for k in range(7):
        a = random.uniform(-.5, .5); x0 = 3.1 + (k - 3) * .8
        curve([(x0, 5.4, 9), (x0 + a, 5.6, 6), (x0 + a * 2, 6.0, 4.5), (x0 * .9 + .4, 6.6, 4.2), (x0, 7.6, 5.6)], .07 + .03 * (k % 3), rubber(), 'cable')
    point((3.1, 3.6, .2), 300, (1, .3, .06), 1.2)
    area((-9, -1, 9), (-2, 8, 0), 4, 900, (.66, .8, 1)); area((14, 1, 5), (4, 8, 0), 2, 700, (1, .5, .2)); area((3, 2, 11), (3, 8, 0), 6, 500, (.9, .92, 1), 1)
    camera((0, -11, -.4), (.4, 6, -.5), 30, (3, 8, 0), 5.6)
    render('bg-start', W, H, (8, 24))


def key(ch, x, y, m, lit, w=1.0, tilt=0):
    """A keycap: narrower at the top, a dish, its letter lit from inside."""
    bm = bmesh.new(); bmesh.ops.create_grid(bm, x_segments=10, y_segments=10, size=.5)
    for v in bm.verts: v.co.z = .62 - .07 * (1 - (v.co.x * 2) ** 2) ; v.co.x *= .74 * w + (w - 1) * .1; v.co.y *= .74
    top = [e for e in bm.edges if e.is_boundary]
    r = bmesh.ops.extrude_edge_only(bm, edges=top); vs = [v for v in r['geom'] if isinstance(v, bmesh.types.BMVert)]
    for v in vs: v.co.z = 0; v.co.x *= 1.24 if w == 1 else 1 + .2 / w; v.co.y *= 1.24
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new('key'); bm.to_mesh(me); bm.free(); o = link(me, 'key', m); bevel(o, .06, 4, 40); o.location = (x, y, 0); o.rotation_euler = (tilt, 0, 0)
    if ch:
        c = bpy.data.curves.new('t', 'FONT'); c.body = ch; c.size = .34; c.align_x = 'CENTER'; c.align_y = 'CENTER'; c.extrude = .004; c.materials.append(lit)
        t = bpy.data.objects.new('t', c); bpy.context.scene.collection.objects.link(t); t.location = (x - (.12 if w == 1 else 0), y + .1, .575)
    return o


def games():
    """WASD, close."""
    reset(130, exposure=.15)
    cap = mat('cap', (.018, .018, .02), 0, .46, bump=.08, scale=260, rough_var=.06); hotcap = mat('hotcap', (.75, .16, .02), 0, .42, bump=.06, scale=260, coat=.2)
    lit = hot(7, 'letter', (1, .45, .14)); dim = hot(2.2, 'letter2', (1, .5, .2))
    rows = [('1234567890-=', 1.5, 1), ('QWERTYUIOP[]', 0, 1.5), ('ASDFGHJKL;', -1.5, 1.75), ('ZXCVBNM,./', -3, 2.25)]
    for text, y, x0 in rows:
        for i, ch in enumerate(text):
            w = ch in 'WASD' and y in (0, -1.5)
            key(ch, (x0 + i) * 1.06, y * .706 * 1.0, hotcap if w else cap, lit if w else dim, tilt=.03)
    for y, w, x in ((0, 1.5, .24), (-1.5, 1.75, .36), (-3, 2.25, .62)): key('', x, y * .706, cap, dim, w)
    box((30, 14, .2), (6, -1, -.24), black(), 'plate', .02)
    for i in range(60):
        b = hot(5, 'led', (1, .3, .05)); box((.5, .06, .02), (random.uniform(0, 13), random.choice([.36, -.7, -1.76, 1.42]), -.1), b, 'led', 0)
    area((8, 6, 5), (5, 0, 0), 3, 330, (.7, .82, 1)); area((-4, 3, 3), (3, 0, 0), 2, 160, (1, .6, .3)); area((3, -5, 6), (4, 0, 0), 3, 60, (1, .9, .8))
    camera((.9, -4.6, 3.5), (3.55, -.35, .2), 52, (2.9, -.6, .6), 1.5)
    render('bg-games', W, H, (4, 12))


def tweaks():
    """The heart of a board: a processor under a cooler of copper and fins."""
    reset(130, exposure=.1)
    pcb = mat('pcb', (.008, .010, .012), 0, .34, coat=.5, bump=.03, scale=30); trace = mat('trace', (.5, .22, .06), 1, .35); chip = mat('chip', (.01, .01, .011), 0, .4, bump=.05, scale=200); solder = mat('solder', (.7, .7, .72), 1, .25)
    box((40, 30, .2), (0, 0, -.1), pcb, 'pcb', 0)
    for k in range(110):  # traces run in bundles, turning by 45 degrees
        b = k // 11; i = k % 11; y = -7 + b * 1.5 + i * .09; x0 = random.choice([-16, -12]); x1 = -3.4 + i * .05
        curve([(x0, y, .012), (x1 - 2, y, .012), (x1 - 2, y, .012), (x1, y + 1.2 * (1 if b % 2 else -1), .012), (x1, y + 1.2 * (1 if b % 2 else -1), .012), (x1 + 3, y + 1.2 * (1 if b % 2 else -1), .012)], .013, trace, 'tr', res=1)
    box((5.2, 5.2, .22), (3.2, 0, .12), mat('sub', (.012, .02, .016), 0, .4), 'substrate', .03)
    box((4.1, 4.1, .34), (3.2, 0, .38), titan(), 'lid', .09, 4)
    c = bpy.data.curves.new('t', 'FONT'); c.body = 'HAMMER\nBOOST'; c.size = .62; c.align_x = 'CENTER'; c.align_y = 'CENTER'; c.extrude = .012; c.materials.append(hot(3.2, 'engrave', (1, .32, .05)))
    t = bpy.data.objects.new('t', c); bpy.context.scene.collection.objects.link(t); t.location = (3.2, .3, .552); t.rotation_euler = (0, 0, math.radians(-90))
    for i in range(34):
        for s in (-1, 1): box((.09, .3, .05), (3.2 + (i - 16.5) * .15, s * 2.75, .03), solder, 'pin', .01, 2); box((.3, .09, .05), (3.2 + s * 2.75, (i - 16.5) * .15, .03), solder, 'pin', .01, 2)
    for x, y, s in [(-1.6, 3.6, 1), (-1.6, 4.9, 1), (-1.6, 2.3, 1), (-3.3, 4.2, .8), (8.2, 3, 1), (8.2, 1.6, 1), (8.2, .2, 1), (8.2, -1.2, 1), (0, -4.6, 1), (1.4, -4.6, 1), (2.8, -4.6, 1), (4.2, -4.6, 1)]:
        cyl(.5 * s, 1.1 * s, (x, y, .55 * s), black(), 'cap', 'Z', 48, .06); cyl(.46 * s, .02, (x, y, 1.11 * s), titan(), 'top', 'Z', 48, .01)
    for k in range(160):
        x, y = random.uniform(-12, 12), random.uniform(-9, 9)
        if abs(x - 3.2) < 3.4 and abs(y) < 3.4: continue
        a = random.choice([0, math.pi / 2]); box((.34, .18, .12), (x, y, .06), chip if k % 3 else mat('cer', (.35, .22, .12), 0, .5), 'smd', .015, 2, (0, 0, a))
        for s in (-1, 1): box((.07, .185, .125), (x + s * .15 * math.cos(a), y + s * .15 * math.sin(a), .06), solder, 'e', .01, 2, (0, 0, a))
    for k in range(4):
        x = 10.8 + k * .75; box((.16, 11, 3), (x, 1, 1.5), black(), 'ram', .03); box((.2, 10.4, .16), (x, 1, 3.02), hot(6, 'rgb', (1, .3, .05)), 'light', .03)
    for x, y in [(-6, 1.5), (-6, -2.5), (-8.5, -.5)]: box((1.7, 1.7, .3), (x, y, .15), chip, 'ic', .04)
    area((-8, 8, 7), (2, 0, 0), 3, 700, (.65, .8, 1)); area((10, -7, 4), (3, 0, 0), 2, 480, (1, .5, .2)); area((3, -8, 7), (3, 0, 0), 2, 160, (1, .9, .8)); point((3.2, 0, 1.6), 26, (1, .4, .1), .4)
    camera((-3.6, -8.4, 4.4), (3.1, .6, .2), 48, (2.6, -.9, .5), 1.4)
    render('bg-tweaks', W, H, (5, 18))


def ping():
    """Light in glass: a bundle of fibres that opens towards us, every end a small lamp."""
    reset(120, exposure=.1)
    glass = [mat(f'fibre{k}', c, .2, .1, coat=1, emit=(1, .24, .03), power=p) for k, (c, p) in enumerate([((.05, .045, .042), .0), ((.06, .05, .045), .035), ((.05, .04, .04), .1)])]
    tips = [hot(p, f'tip{k}', c) for k, (p, c) in enumerate([(9, (1, .2, .02)), (13, (1, .34, .06)), (12, (1, .6, .3)), (5, (1, .14, .012))])]
    box((60, 60, .2), (0, 8, -4.2), mat('table', (.012, .012, .014), 0, .14, coat=.6), 'table', 0)
    root = Vector((9.5, 7.5, 1.6)); n = 420
    for k in range(n):
        a = k * 2.399963; r = ((k + .5) / n) ** .5
        c, q = r * math.cos(a), r * math.sin(a)
        out = Vector((2.6 + c * 4.6 + random.uniform(-.25, .25), -2.6 + abs(c) * .9 + random.uniform(-.9, .9), .35 + q * 3.1 + random.uniform(-.2, .2)))
        neck = Vector((7.0 + c * .55, 4.6 + c * .5, 1.15 + q * .85)); mid = Vector((4.7 + c * 2.0, 1.4 + c * .3, .7 + q * 1.7))
        curve([tuple(root + Vector((c * .5, c * .4, q * .8))), tuple(neck), tuple(mid), tuple(out + (mid - out) * .28), tuple(out)], .016 + .009 * random.random(), glass[k % 3], 'f', res=2)
        bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=2, radius=.036 + .03 * random.random() ** 2); me = bpy.data.meshes.new('t'); bm.to_mesh(me); bm.free(); o = link(me, 't', tips[random.choice([0, 0, 0, 1, 1, 2, 3, 3])]); o.location = out
    area((-4, 5, 7), (3, 1, 0), 3, 420, (.6, .76, 1)); area((11, -3, 3), (5, 1, 0), 2, 380, (1, .5, .2)); point((2.6, -1.2, .4), 26, (1, .3, .06), 1.6)
    camera((-1.6, -10.4, 1.9), (2.1, 0, .35), 46, (1.6, -2.3, .4), 1.1)
    render('bg-ping', W, H, (5, 20))


def clean():
    """An open disk: polished platters and the arm over them."""
    reset(130, exposure=.05)
    mirror = mat('platter', (.5, .48, .46), 1, .13, aniso=.6); box((40, 40, .3), (0, 0, -1.6), black(), 'base', .05)
    for k in range(3): p = lathe([(1.5, 0), (1.5, .06), (6.4, .06), (6.4, 0)], mirror, 'platter', 256, bev=.015); p.rotation_euler = (math.pi / 2, 0, 0); p.location = (3.4, 1.5, -1.0 + k * .5)
    h = lathe([(0.001, .5), (1.0, .5), (1.3, .42), (1.5, .2), (1.5, -.2)], titan(), 'hub', 128, bev=.02); h.rotation_euler = (math.pi / 2, 0, 0); h.location = (3.4, 1.5, .05)
    for k in range(6): a = k * math.pi / 3; cyl(.16, .14, (3.4 + .95 * math.cos(a), 1.5 + .95 * math.sin(a), .56), black(), 'screw', 'Z', 6, .03)
    arm = outline([[(0, .9), (-1, .5), (-5.6, .13), (-6.1, .1), (-6.1, -.1), (-5.6, -.13), (-1, -.5), (0, -.9), (.9, -.6), (.9, .6)], [(-1.3, .3), (-3.6, .13), (-3.6, -.13), (-1.3, -.3)]], .16, titan(), 'arm', .03, 3); arm.rotation_euler = (0, 0, math.radians(-86)); arm.location = (4.6, -6.4, .42)
    cyl(.75, .7, (4.6, -6.4, .3), black(), 'pivot', 'Z', 96, .06); cyl(.42, .1, (4.6, -6.4, .7), gold(), 'pivot2', 'Z', 96, .03)
    a = math.radians(-86 + 180); tip = (4.6 + 6.1 * math.cos(a), -6.4 + 6.1 * math.sin(a)); box((.36, .3, .1), (*tip, .33), black(), 'head', .02, 2, (0, 0, a))
    area((-9, 9, 5), (2, 0, 0), 4, 120, (.62, .78, 1), 3); area((13, 7, 4), (3, 0, 0), 5, 260, (1, .4, .1), 3); area((-2, -9, 8), (3, 0, 0), 4, 420, (1, .92, .85)); area((4, 14, 5), (3, 0, 0), 10, 90, (1, .42, .12), 1.6)
    camera((-3.4, -9.6, 4.6), (2.9, -.6, -.2), 44, (1.9, -1.8, .2), 1.8)
    render('bg-clean', W, H, (6, 20))


def fps():
    """A rev counter, the needle high."""
    reset(130, exposure=.1)
    lathe([(0.001, .3), (4.1, .3), (4.1, .1), (4.3, -.35), (4.6, -.5), (4.95, -.5), (5.1, -.3), (5.1, 1)], black(), 'case', 256, bev=.03); lathe([(4.42, -.46), (4.55, -.56), (4.75, -.56), (4.86, -.5)], titan(), 'rim', 256, bev=.012)
    face = mat('face', (.012, .012, .014), .3, .4, rough_var=.1, scale=80); lathe([(0.001, .26), (4.08, .26)], face, 'face', 192)
    A0, A1 = math.radians(225), math.radians(-45)
    for k in range(61):
        t = k / 60; a = A0 + (A1 - A0) * t; big = k % 10 == 0; red = t > .78
        m = hot(5 if red else 2.4, 'tick-r' if red else 'tick-w', (1, .13, .015) if red else (1, .55, .22))
        L = .52 if big else .26; r = 3.86 - L / 2
        box((L, .03, .085 if big else .04), (r * math.cos(a), .22, r * math.sin(a)), m, 'tick', .008, 2, (0, -a, 0))
        if big:
            c = bpy.data.curves.new('n', 'FONT'); c.body = str(k // 10 * 60); c.size = .5; c.align_x = 'CENTER'; c.align_y = 'CENTER'; c.extrude = .01; c.materials.append(m)
            o = bpy.data.objects.new('n', c); bpy.context.scene.collection.objects.link(o); o.location = (2.88 * math.cos(a), .21, 2.88 * math.sin(a)); o.rotation_euler = (math.pi / 2, 0, 0)
    c = bpy.data.curves.new('n', 'FONT'); c.body = 'FPS'; c.size = .56; c.align_x = 'CENTER'; c.extrude = .01; c.materials.append(hot(2, 'word', (1, .6, .3))); o = bpy.data.objects.new('n', c); bpy.context.scene.collection.objects.link(o); o.location = (0, .21, -1.9); o.rotation_euler = (math.pi / 2, 0, 0)
    a = A0 + (A1 - A0) * .8; n = outline([[(-.9, .1), (3.5, .028), (3.62, 0), (3.5, -.028), (-.9, -.1)]], .09, hot(4.5, 'needle', (1, .2, .02)), 'needle', .012, 2); n.rotation_euler = (math.pi / 2, -a, 0); n.location = (0, -.02, 0)
    lathe([(0.001, -.3), (.42, -.3), (.56, -.2), (.6, .2)], titan(), 'boss', 128, bev=.02)
    area((-6, -6, 7), (0, 0, 0), 3, 520, (.7, .83, 1)); area((8, -3, -1), (0, 0, 0), 1, 560, (1, .48, .16), 7); area((0, -4, -7), (0, 0, 0), 5, 90, (1, .6, .3))
    b = box((60, .3, 40), (0, 2.4, 0), black(), 'panel', 0)
    for x, z in ((-7.4, 3.8), (-7.4, -3.8), (7.4, 3.8), (7.4, -3.8)): cyl(.3, .3, (x, 2.1, z), titan(), 'screw', bev=.05, n=6)
    camera((-5.8, -10.6, 2.2), (-.9, 0, .1), 46, (1.6, -.2, .4), 1.6)
    render('bg-fps', W, H, (8, 18))


def gear(r, teeth, depth, m, hole=.3, spokes=5, name='gear'):
    out = []; rt = r * .1 + .06
    for k in range(teeth):
        a = 2 * math.pi * k / teeth; p = math.pi / teeth
        for d, rr in ((-.52, r - rt), (-.3, r), (.3, r), (.52, r - rt)): out.append((rr * math.cos(a + p * d), rr * math.sin(a + p * d)))
    loops = [out]
    if spokes:
        ri, ro = r * .34, r * .74
        for k in range(spokes):
            a0 = 2 * math.pi * (k + .11) / spokes; a1 = 2 * math.pi * (k + .89) / spokes; pts = [(ro * math.cos(a0 + (a1 - a0) * i / 16), ro * math.sin(a0 + (a1 - a0) * i / 16)) for i in range(17)]
            b0 = 2 * math.pi * (k + .2) / spokes; b1 = 2 * math.pi * (k + .8) / spokes; pts += [(ri * math.cos(b1 + (b0 - b1) * i / 10), ri * math.sin(b1 + (b0 - b1) * i / 10)) for i in range(11)]
            loops.append(pts)
    loops.append([(hole * math.cos(2 * math.pi * k / 40), hole * math.sin(2 * math.pi * k / 40)) for k in range(40)])
    o = outline(loops, depth, m, name, .02, 3); o.rotation_euler = (0, 0, 0); return o


def gears():
    """The inside of a watch: every step back is one tooth."""
    reset(130, exposure=.05)
    box((40, 40, .3), (0, 0, -1.3), mat('plate', (.05, .048, .046), 1, .3, rough_var=.1, bump=.02, scale=20, aniso=.6), 'plate', 0)
    brass = mat('brass', (.9, .45, .14), 1, .22, rough_var=.08, scale=40)
    for r, t, at, m, turn in [(4.2, 64, (4.6, 1.2, -.3), brass, 0), (2.1, 30, (-1.2, 2.4, .1), titan(), .1), (1.5, 24, (1.5, -2.9, .35), titan(), .05), (3.0, 48, (8.9, -3.4, .2), steel(), 0), (1.0, 14, (4.6, 1.2, .35), titan(), 0), (2.4, 38, (-4.6, -1.4, -.5), brass, .04), (1.2, 18, (-1.5, -4.2, 0), steel(), 0)]:
        g = gear(r, t, .3, m, r * .1); g.location = at; g.rotation_euler = (0, 0, turn)
        cyl(r * .1 + .06, .9, (at[0], at[1], at[2]), steel(), 'axle', 'Z', 48, .04); cyl(r * .07 + .05, .08, (at[0], at[1], at[2] + .48), mat('ruby', (.8, .06, .02), 0, .05, coat=1, emit=(1, .15, .02), power=1.2), 'ruby', 'Z', 48, .03)
    pts = [((.25 + .012 * k) * math.cos(k * .22) + 7.4, (.25 + .012 * k) * math.sin(k * .22) + 5.4, .5) for k in range(170)]; curve(pts, .035, titan(), 'spring', res=3)
    for x, y in ((-3, 5), (2.2, 6.2), (10.4, 1.6), (0, -.4)): cyl(.34, .26, (x, y, -1.05), titan(), 'screw', 'Z', 48, .05); box((.5, .08, .06), (x, y, -.93), black(), 'slot', .01, 2, (0, 0, random.random() * 3))
    area((-6, 7, 7), (2, 0, 0), 3, 520, (.68, .82, 1)); area((11, -5, 4), (3, 0, 0), 1.5, 560, (1, .5, .18), 5); area((2, -8, 6), (3, 0, 0), 3, 120, (1, .9, .8))
    camera((-1.8, -8.2, 6.2), (3.3, .2, -.2), 46, (3.0, -1.2, .1), 1.6)
    render('bg-gears', W, H, (6, 18))


SCENES = dict(start=start, games=games, tweaks=tweaks, ping=ping, clean=clean, fps=fps, gears=gears)
if __name__ == '__main__':
    a = args()
    if Q < 1: W, H = 640, 360
    for n in (a[0].split(',') if a else SCENES): SCENES[n]()
