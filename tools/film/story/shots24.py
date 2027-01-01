"""The 3D shots of TikToks #27 „TEN LAUNCHER WCIĄGA”, #28 „MAMA MYŚLI, ŻE ŚPIĘ” and #29 „MÓJ KOMP WYJE”, built like those of #22 (shots.py):
    python shots24.py <shot> [--draft | --scale=.62 --spp=10 --from= --to= --out=folder]
w… = #27 (the room, a tunnel, our own block world), p… = #28 (the room at night), k… = #29 (the computer that takes off)."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from shots import *
import shots as S22
from wear import Wear
TAU = 2 * math.pi
S22.TEXT.update(wgra='eeyoeaa', wcojest='eoieiee', wciaga='oaieooy', wgdzie='ieaee', wskrzydla='eaaaie', wjazda='aeaa', wmamo='aoieeaoiae', pjeden='eeyoeeoio', pspie='aaauie', pjest='eoioyiey', pups='u', krusz='oeuie', konie='oieieieie', kwracaj='aau', kklik='oaeoiie', kplynnie='oaeyie', klink='ooeeayeiaie')
SIT_L = ((.27, 1.46, .885), (1, -.2, -.6), (-80, 0, 180))
class Bits:
    """Little boxes in the air (papers, dust, sparks): put(i, at, size, turn)."""
    def __init__(s, n, mats, dims=(1, 1, 1)): s.o = [box(-dims[0] / 2, -dims[1] / 2, -dims[2] / 2, dims[0] / 2, dims[1] / 2, dims[2] / 2, mats[i % len(mats)], 0) for i in range(n)]; s.R = random.Random(11); s.r = [[s.R.random() for _ in range(8)] for _ in range(n)]
    def put(s, i, at, size, turn=(0, 0, 0)): o = s.o[i]; o.location = at; o.scale = (max(size, .0001),) * 3; o.rotation_euler = turn
def vortex():
    """The screen that pulls: a turning whirl of gold blocks → work/story/screens/vortex."""
    from PIL import Image
    d = os.path.join(WORK, 'screens', 'vortex'); 
    if os.path.exists(os.path.join(d, '0060.jpg')): return
    os.makedirs(d, exist_ok=True); W, H = 192, 108; y, x = np.mgrid[0:H, 0:W]; x = (x - W / 2 + .5) / H; y = (y - H / 2 + .5) / H; r = np.hypot(x, y) + 1e-3; a = np.arctan2(y, x)
    for n in range(60):
        t = n / 60 * TAU; s = .5 + .5 * np.sin(a * 3 + 5.5 * np.log(r) + 3 * t); q = .5 + .5 * np.sin(a * 5 - 7 * np.log(r) + 2 * t); v = np.clip(s * .75 + q * .35, 0, 1) ** 1.6; core = np.exp(-(r / .17) ** 2); rim = np.clip((r - .55) / .4, 0, 1)
        c = hx('2a0d3a') * (1 - v[..., None]) + hx('ff8a1c') * v[..., None]; c = c + hx('ffe9a8') * (np.clip(v - .72, 0, 1)[..., None] * 2.6); c = c * (1 - .55 * rim[..., None]) + core[..., None] * np.array([1.2, 1.1, .85]); Image.fromarray(np.uint8(np.clip(c, 0, 1) * 255)).resize((1600, 900), 0).save(f'{d}/{n + 1:04d}.jpg', quality=92)
def glow_screen(r, k): r.screen.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = k; 
def key_screen(r, f): r.screen.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].keyframe_insert('default_value', frame=f)
def flesh(b, hipz, at, rot):
    """He hangs in the air: the whole body turned about its hips."""
    b.root.location = at; b.root.rotation_euler = tuple(math.radians(v) for v in rot); b.hips.location = (0, 0, hipz)

# ───────────── #27 ─────────────
def w_drag():
    """He runs from the monitor towards us – and it pulls him in, feet first."""
    vortex(); r = Room(**screen('vortex', 60), screen_glow=2.4); b = Boy(); N = 56; c = Cam(25, 4.5); ang = 0; pap = Bits(16, [mat('f2efe6', .7), mat('ffd9a0', .7), mat('dfe6ff', .7)], (.15, .002, .21)); b.phones.location = (0, 0, 0)
    fr = area((.5, -1.1, 1.9), (0, .5, 1.2), 'ffdcb8', 46, .8); area((-1.2, -.4, 1.6), (0, .6, 1.2), '7fa0ff', 24, .6)
    for f in range(0, N + 2):
        ang += 1.3; spin(r, f, ang); fl = .5 + .5 * math.sin(f * 1.7) * math.sin(f * .6); r.power_on(.8 + .4 * fl); tone(r, 'ffa040', 20 + 14 * fl)
        r.chair.location = (1.05 - .3 * ss(f, 0, 50), .25 + .35 * ss(f, 0, 50), 0); r.chair.rotation_euler = (0, 0, 1.2 + f * .11)
        up = ss(f, 9, 21); go = ei(f, 43, 54, 2.3); pull = ss(f, 0, 12); y = mix(mix(.34, .62, pull), 1.27, up) + .05 * math.sin(f * .8) * up * (1 - go) + 1.25 * go; z = mix(14 * PX, 1.20, up) - .02 * go; sh = math.sin(f * 2.1) * .018 * up
        k = 1 - .5 * ss(f, 46, 54); b.root.scale = (k,) * 3; flesh(b, 0, (sh, y, z + sh * .6), (88 * up, 0, 5 * math.sin(f * .5) * up)); w = f * 1.15; rs = (1 - up); wave = math.sin(f * .95)
        b.pose(lean=mix(20, -12 + 5 * wave, up), head=(mix(4, -66, up), 7 * math.sin(f * .7), 6 * wave * up), arm=((mix(40 + 50 * math.sin(w), 165 + 14 * math.sin(f * 1.3), up), mix(8, 20, up), 0), (mix(40 - 50 * math.sin(w), 165 + 14 * math.sin(f * 1.3 + 2), up), mix(8, 20, up), 0)), elbow=(mix(70, 24 + 20 * math.sin(f * 1.3 + 1), up), mix(70, 24 + 20 * math.sin(f * 1.3 + 3), up)),
               leg=((55 * math.sin(w) * rs - 8 * up, 4), (-55 * math.sin(w) * rs - 8 * up, 4)), knee=(50 * max(0, math.sin(w + 1.8)) * rs + 10 * up, 50 * max(0, math.sin(w + 5)) * rs + 10 * up), look=(.2 * math.sin(f * .5), .1), lid=0, brow=(.9, 14), mouth=talk('wciaga', f, 15, ('open', .75 + .25 * abs(wave)), 26), wide=1.12)
        for i, q in enumerate(pap.r): t = ((f / 26 + q[0]) % 1); p = (mix(math.copysign(.62 + 1.1 * abs(q[1] - .5) * 2, q[1] - .5), (q[1] - .5) * .2, t ** 1.9), mix(-.6 + q[2], 1.84, t ** 1.8), mix(.3 + 1.8 * q[3], 1.17, t ** 1.5)); pap.put(i, p, .9 * (1 - t ** 5), (f * .2 * (q[4] - .3) + q[5] * 6, f * .24 * (q[6] - .4), q[7] * 6))
        shk = .012 + .02 * up; c.put((.10 + shk * math.sin(f * 2.3), mix(-1.30, -1.06, ss(f, 0, 40)) + shk * math.sin(f * 1.9), mix(1.12, 1.24, up) + shk * math.cos(f * 2.7)), (0, 1.2, mix(1.12, 1.17, up)), roll=mix(4, -5, ss(f, 0, N)) + 1.5 * math.sin(f * 1.1) * up, lens=mix(25, 29, ss(f, 12, 44)), focus=spot(b, 0, -4, 3), f=f); keyall(r, b, f, pap.o)
    return N
def w_calm():
    """„Jeszcze tylko jedna gra.”"""
    r = Room(); b = Boy(); N = 42; c = Cam(44, 1.8); portrait(); r.mon.location.z = -9; ang = 0
    for f in range(0, N + 2):
        ang += 1.1; spin(r, f, ang); r.power_on(1); tone(r, 'ffb469', 5.2); seat(b, r, 180, (0, .92)); a = loud('wgra', f, 5); go = ss(f, 26, 38); nod = spring(f, 4, .42, .12)
        b.pose(lean=12 + 2 * go, side=2 * math.sin(f * .1), head=(-2 + 5 * nod + 3 * a, mix(4, -8, go), mix(4, -2, go)), **SIT, look=(mix(.1, -.2, go), 0), lid=1 if f in (21, 22) else .1, brow=(mix(.5, .3, go), 2), mouth=talk('wgra', f, 5, ('smile', .55)))
        reach(b, 1, (-.24, 1.36, .95), (-1, 0, -1), (-90, 0, 180)); reach(b, 0, mix((.22, 1.32, .96), (.30, 1.36, .885), go), (1, -.2, -.6), (-80, 0, 180)); t = f / N
        c.put(mix((.42, 1.94, 1.40), (.34, 1.90, 1.38), t), (-.09, .95, 1.37), roll=mix(3, -2, t), lens=mix(23, 26, t), focus=spot(b), f=f); keyall(r, b, f)
    return N
def w_glow():
    """The light of the screen turns gold, papers fly by, he is not sure any more."""
    r = Room(); b = Boy(); N = 44; c = Cam(44, 1.8); portrait(.8); r.mon.location.z = -9; ang = 0; pap = Bits(9, [mat('f2efe6', .7), mat('ffd9a0', .7)], (.10, .002, .14))
    for f in range(0, N + 2):
        ang += 1.3; spin(r, f, ang); g = ss(f, 2, 10); fl = .5 + .5 * math.sin(f * 1.5) * math.sin(f * .53); r.power_on(.8 + .5 * fl * g); tone(r, 'ffa838', 3.4 + (5 + 6 * fl) * g); a = back(f, 5, 13, 1.5); sl = ss(f, 20, 42); seat(b, r, 180, (0, .88 + .16 * sl)); j = .7 * math.sin(f * 2.1) * g
        b.pose(lean=12 - 14 * a + 14 * sl, head=(-4 * a + j + 3 * loud('wcojest', f, 8), 10 * math.sin(f * .3) * (1 - sl), j), **SIT, look=(.3 * math.sin(f * .5), .1), lid=0, brow=(.3 + .8 * a, 10 * a), mouth=talk('wcojest', f, 8, ('flat', 0) if f < 8 else ('open', .5)), wide=1 + .12 * a)
        for i in (0, 1): reach(b, i, mix(((.27, -.27)[i], 1.44, .885), ((.40, -.40)[i], .84, .86), a), ((1, -1)[i], -.4, -.2), (-60, 0, 180))
        for i, q in enumerate(pap.r): t = f / 34 - q[0] * .9; p = (mix((q[1] - .5) * 2.4, (q[1] - .5) * .5, cl(t)), mix(.1, 2.1, cl(t)), 1.1 + .9 * q[3]); pap.put(i, p, 1 if 0 < t < 1 else 0, (f * .22 + q[5] * 6, f * .2 * (q[6] - .4), q[7] * 6))
        t = f / N; sk = .006 * g; c.put((mix(-.06, .02, t) + sk * math.sin(f * 2.3), 1.97, 1.31 + sk * math.cos(f * 1.9)), (0, .95, 1.41), roll=mix(-3, 3, t) + .8 * math.sin(f * 1.3) * g, lens=mix(30, 27, t), focus=spot(b), f=f); keyall(r, b, f, pap.o)
    return N
def w_tunnel():
    """Down the shaft of light."""
    b = Boy(); N = 30; c = Cam(20, 5.6); w = bpy.data.worlds.new('w'); bpy.context.scene.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.012, .006, .03, 1); R = random.Random(5)
    ms = [emit('ff6a0c', 1.5), emit('ffa81c', 1.7), emit('7a24ff', 1.8), emit('1ca8ff', 1.4)]; dk = [mat('2a1a3a', .6), mat('3a2030', .6)]
    for k in range(34):
        y = k * 1.15; m = ms[(k // 2) % 4]
        for i in range(18):
            a = i / 18 * TAU + k * .07; d = 2.2 + .35 * R.random(); s = .17 + .12 * R.random(); o = box(-s, -s, -s, s, s, s, m if (i + k) % 3 == 0 else R.choice(dk), .01); o.location = (math.cos(a) * d, y, math.sin(a) * d); o.rotation_euler = (0, -a, 0)
    L = [lamp((0, 0, 0), c_, 130, .2) for c_ in ('ffc890', 'a890ff')]; bits = Bits(26, [emit('ffd98a', 9)], (.05, .05, .05))
    for f in range(0, N + 2):
        y = f * .62; flesh(b, 0, (.35 * math.sin(f * .14), y + 2.9 - 1.1 * ss(f, 0, N), .25 * math.cos(f * .17)), (72 + f * 12, 14 * math.sin(f * .3), 20 * math.sin(f * .2))); w1 = f * .9
        b.pose(lean=-8, head=(-22, 12 * math.sin(f * .5), 0), arm=((100 + 50 * math.sin(w1), 50, 0), (100 + 50 * math.sin(w1 + 2.5), 50, 0)), elbow=(30, 30), leg=((30 * math.sin(w1), 18), (-30 * math.sin(w1), 18)), knee=(40, 40), lid=0, brow=(.9, 12), mouth=('open', 1), wide=1.1)
        L[0].location = (.8, y + .9, .9); L[1].location = (-1.0, y + 3.4, -.8)
        for i, q in enumerate(bits.r): a = q[0] * TAU; d = .5 + 1.4 * q[1]; yy = y + ((q[2] * 14 - f * .55) % 14); bits.put(i, (math.cos(a) * d, yy, math.sin(a) * d), .5 + q[3], (f * .3, 0, f * .2))
        c.put((.1 * math.sin(f * .3), y, .1 * math.cos(f * .26)), (0, y + 5, 0), roll=f * 5.2, lens=20, focus=tuple(b.root.location), f=f); key(b.all() + L + bits.o, f)
    return N
def haze(M, near=22., far=190., color='f09a62', most=.86):
    """The air of the evening: what is far away takes its colour."""
    nt = M.node_tree; N, L = nt.nodes, nt.links; out = next(n for n in N if n.type == 'OUTPUT_MATERIAL'); src = out.inputs[0].links[0].from_socket; cd = N.new('ShaderNodeCameraData'); mr = N.new('ShaderNodeMapRange'); mr.inputs['From Min'].default_value = near; mr.inputs['From Max'].default_value = far; mr.inputs['To Max'].default_value = most
    e = N.new('ShaderNodeEmission'); e.inputs[0].default_value = lin(color) + (1,); e.inputs[1].default_value = .95; mx = N.new('ShaderNodeMixShader'); L.new(cd.outputs['View Distance'], mr.inputs[0]); L.new(mr.outputs[0], mx.inputs[0]); L.new(src, mx.inputs[1]); L.new(e.outputs[0], mx.inputs[2]); L.new(mx.outputs[0], out.inputs[0])
def world(time='dusk'):
    """Our own block world over the clouds: tools/scenes builds the islands, the sky and the sun."""
    from scenes import island, tree, lantern, mesh, colored, hammer_vox, far_isles, ridge, clouds, sunblock, world_sky, light, materials, box as vbox, DUSK, RN, n2, R_
    cam = bpy.context.scene.camera; m = materials(lava=1.1, lamp=2.6, win=1.5)
    for M in m.values():
        for n in [n for n in M.node_tree.nodes if n.type == 'BEVEL']: M.node_tree.nodes.remove(n)          # (round edges cost half of the time)
    for M in m.values(): haze(M)
    w = {}; island(w, 0, 0, 12, 'grass', 11, 4, glow='lava')
    for (x, y, z), b in list(w.items()):
        if z == -1 and abs(x - 1.1 * math.sin(y * .45)) < 1.6 and RN.random() < .9: w[(x, y, z)] = 'path' if RN.random() < .75 else 'cobble'
        if z == -1 and b == 'grass' and abs(x) > 2.4 and n2(x * .4, y * .4, 9) > .72: w[(x, y, 0)] = 'lo' if RN.random() < .5 else 'ly'
    tree(w, -7, 3, 0, 6, 3.4, 'lo', 2, 'ly'); tree(w, 8, 5, 0, 5, 3.0, 'ly', 5, 'lo'); tree(w, -6, -7, 0, 4, 2.4, 'ly', 8, 'lo')
    for (x, y, z), b in list(w.items()):
        if z == -1 and b == 'grass' and (x, y, 0) not in w and RN.random() < .3: w[(x, y, 0)] = 'flo' if RN.random() < .16 else 'tuft'
    lantern(m, 3.4, -1.2, 0, 2.2, -1); lantern(m, -3.8, 5.6, 0, 2.4, 1); mesh('isle', w, m); far_isles(m, ((-30, 52, 6, 8, 21), (27, 44, 11, 7, 22), (-30, 98, 20, 9, 23), (46, 84, 2, 12, 24), (-62, 96, 12, 12, 25)))
    ridge(m, 210, 9, -6, 31, 6); clouds(m, [(-22, 26, -3, 4), (18, 24, -4, 4), (0, 40, -5, 6), (-44, 44, 9, 5), (40, 44, 7, 5), (6, 12, -6, 5), (-8, 10, -7, 4)], 3, 4)
    sunblock((2, 260, 26), 40, power=2.2); world_sky([(0, 'a8604e'), (.2, 'd08a5e'), (.275, 'f0a462'), (.30, 'ffbe6e'), *DUSK[4:]], 2.3); light('SUN', (0, 0, 0), 'ffb166', 7, look=(.25, -1, -.42), angle=.03)
    for M in bpy.data.materials:
        if M.name.startswith('cl'): haze(M)
    for o in bpy.data.objects:
        if o.type == 'LIGHT' and o.data.type == 'AREA': o.visible_camera = False
    bpy.context.scene.camera = cam; return m
def w_land():
    """He falls out of the sky onto the island, gets up, looks round."""
    b = Boy(); N = 84; c = Cam(28, 4); world(); dust = Bits(22, [mat('c9b18a', .9), mat('8a6a48', .9), mat('7fae52', .9)], (.13, .13, .13)); area((-2.2, -5.5, 2.6), (0, -2, 1), 'ffdcb0', 230, 1.6); area((2.6, -5, 2), (0, -2, 1.2), 'ffb48c', 60, 1.4); H = 11; at = (0, -2.2)
    for f in range(0, N + 2):
        k = ei(f, 0, H, 1.5); hit_ = ss(f, H, H + 1); lie = 1 - ss(f, 30, 38); up = back(f, 30, 42, 1.4) if f > 30 else 0; bump = abs(math.sin((f - H) * .75)) * math.exp(-.28 * (f - H)) * .35 if f > H else 0
        z = mix(9.5, .13, k) if f < H else mix(.13 + bump, 14 * PX, cl(up)) + .16 * math.sin(cl((f - 30) / 10) * math.pi); rx = mix(300, 90, k) if f < H else 90 * (1 - cl(up)); flesh(b, 0, (at[0], at[1], z), (rx, 0, 0))
        w1 = f * .9; fly = f < H; look = ss(f, 44, 50) * (1 - ss(f, 74, 82)); ya = 55 * math.sin((f - 44) * .16) * look; shake = math.sin(f * 1.6) * (1 if 38 < f < 46 else 0)
        b.pose(lean=(-6 if fly else mix(0, 2, up)), twist=.25 * ya, head=((-20 if fly else mix(-4 if f < 24 else -34 * ss(f, 24, 29), -3 - 6 * look, up)), ya + 9 * shake, 0), arm=(((120 + 50 * math.sin(w1), 50, 0), (120 + 50 * math.sin(w1 + 2), 50, 0)) if fly else ((mix(150, 8 + 30 * look, up), mix(42, 10, up), 0), (mix(150, 8, up), mix(42, 10, up), 0))), elbow=((30, 30) if fly else (mix(12, 20 + 60 * look, up), mix(12, 20, up))),
               leg=((30 * math.sin(w1), 15), (-30 * math.sin(w1), 15)) if fly else ((mix(-3, 0, up), mix(16, 3, up)), (mix(-3, 0, up), mix(16, 3, up))), knee=(20, 20) if fly else (0, 0), look=(.4 * math.sin((f - 44) * .16) * look, .1), lid=1 if (not fly and f < 24) or f in (52, 53, 70) else 0, brow=(.7, 8), mouth=('open', 1) if fly else talk('wgdzie', f, 46, ('o', .4) if f > 40 else ('flat', 0)), wide=1.1 if f > 40 else 1)
        for i, q in enumerate(dust.r): t = (f - H) / 20; a = q[0] * TAU; d = (.3 + 1.5 * q[1]) * eo(f, H, H + 18, 2); dust.put(i, (at[0] + math.cos(a) * d, at[1] + math.sin(a) * d, max(.06, (1.4 * q[2] + .4) * t * 2.2 * (1 - t) * 1.6)), (.5 + q[3]) * (1 - ss(f, H + 14, H + 26)) if t > 0 else 0, (q[4] * 6 + f * .2, q[5] * 6, 0))
        t = ss(f, 24, 74); sk = .06 * math.exp(-.22 * (f - H)) * math.sin(f * 2.6) if f >= H else 0; c.put(mix((1.1, -5.7, .75 + sk), (-.45, -4.7, 1.60), t), mix((0, -1.9, 1.15 + sk), (0, -2.0, 1.42), t), roll=mix(-3, 2, t), lens=mix(25, 36, t), focus=(at[0], at[1] - .2, max(.4, min(2, z + .4))), f=f); key(b.all() + dust.o, f)
    return N
def w_wings():
    """Something opens on his back."""
    b = Boy(yaw=0); N = 62; c = Cam(28, 3.5); world(); W_ = Wear(b, 'wings', 's1phoenix'); sp = Bits(34, [emit('ffb23a', 9), emit('ffe08a', 12), emit('ff6a1c', 8)], (.06, .06, .06)); at = (0, -2.2, 0); F = 9; area((-2.4, -6, 2.8), (0, -2, 1), 'ffdcb0', 260, 1.6); area((2.8, -5.4, 2), (0, -2, 1.2), 'ffb48c', 66, 1.4); fl = lamp((0, -1.7, 1.5), 'ff9a30', 0, .3)
    for f in range(0, N + 2):
        o = back(f, F, F + 12, 1.9) if f >= F else 0; W_.size(o); W_.flap(f * .30, .55 + .45 * ss(f, 30, 44), 9 + 12 * ss(f, 34, 46)); fl.data.energy = 900 * (1 - eo(f, F, F + 18, 2)) if f >= F else 0; fl.data.keyframe_insert('energy', frame=f); hop = .22 * math.sin(cl((f - F) / 9) * math.pi) + .12 * abs(math.sin((f - 44) * .3)) * ss(f, 44, 50)
        b.root.location = (at[0], at[1], hop); l1 = ss(f, 15, 20) * (1 - ss(f, 30, 35)); l2 = ss(f, 31, 36) * (1 - ss(f, 46, 51)); ya = 62 * l1 - 62 * l2; j = ss(f, 48, 54)
        b.pose(lean=-10 * math.sin(cl((f - F) / 10) * math.pi) - 3, twist=.3 * ya, head=(-4 - 4 * j, ya, 0), hips=(0, 0, 14 * PX), arm=((mix(10, 24, l1) + 120 * j, mix(14, 52, o if f > F else 0) * (1 - .4 * j), 0), (mix(10, 24, l2) + 120 * j, mix(14, 52, o if f > F else 0) * (1 - .4 * j), 0)), elbow=(30, 30), leg=((4, 5), (-4, 5)), knee=(4, 4), look=(ya / 90, 0), lid=1 if f in (28, 29) else 0, brow=(.5 + .6 * cl(o), 6), mouth=talk('wskrzydla', f, 15, ('o', .5) if f < 15 else ('smile', 1)), wide=1 + .15 * cl(o))
        for i, q in enumerate(sp.r): t = (f - F) / (16 + 20 * q[3]); a = q[0] * TAU; d = (.4 + 2.2 * q[1]) * (1 - (1 - cl(t)) ** 2); sp.put(i, (math.cos(a) * d, at[1] + .4 - .5 * q[4], 1.25 + math.sin(a) * d * .8 - .9 * t * t), (1.3 - .9 * q[2]) * (1 - cl(t) ** 2) if 0 < t < 1 else 0, (f * .3, q[5] * 6, f * .2))
        t = back(f, F - 1, F + 14, .6) if f >= F - 1 else 0; c.put(mix(mix((.35, -4.3, 1.55), (.30, -7.0, 1.20), t), (-.5, -6.3, 1.15), ss(f, 24, N)), mix((0, -2.2, 1.42), (0, -2.2, 1.28), t), roll=mix(2, -2, f / N), lens=mix(30, 29, t), focus=(0, -2.3, 1.3), f=f); key(b.all() + W_.all() + sp.o + [fl], f)
    return N
def w_leap():
    """He runs to the edge and flies into the sun."""
    b = Boy(); N = 70; c = Cam(24, 5.6); world(); W_ = Wear(b, 'wings', 's1phoenix'); J = 20; sp = Bits(30, [emit('ffb23a', 9), emit('ff7a1c', 8)], (.05, .05, .05)); tr = []; area((-3, 8, 3), (0, 12, 1), 'ffcf9a', 200, 2)
    for f in range(0, N + 2):
        run = 1 - ss(f, J - 2, J + 2); u = max(0, f - J); y = -1.5 + .52 * min(f, J) + (.52 * u + .006 * u * u); x = .9 * math.sin(u * .055) * ss(f, J, 45); z = 14 * PX + .05 * abs(math.sin(f * .62)) * run + (1.1 * math.sin(cl(u / 22) * math.pi * .5) - .5 * math.sin(cl((u - 12) / 16) * math.pi) + .05 * max(0, u - 22)); tr.append((x, y, z)); flat = ss(f, J + 2, J + 12); roll = 360 * ss(f, 46, 62)
        flesh(b, 0, (x, y, z), (0, 0, 0)); q = Euler((0, 0, math.pi)).to_matrix() @ Euler((math.radians(74 * flat - 14 * math.sin(cl(u / 10) * math.pi)), 0, 0)).to_matrix() @ Euler((0, 0, math.radians(roll))).to_matrix(); b.root.rotation_euler = q.to_euler('XYZ', b.root.rotation_euler); w1 = f * .62
        W_.flap(f * (.34 + .2 * flat), .6 + .4 * flat, 10 + 20 * flat); b.pose(lean=14 * run - 6 * flat, head=(-52 * flat, 0, 0), arm=((60 * math.sin(w1) * run + 168 * flat, 6 + 10 * flat, 0), (-60 * math.sin(w1) * run + (20 if f > 30 else 168) * flat, 6 + 14 * flat, 0)), elbow=(60 * run + 6, 60 * run + 6), leg=((-58 * math.sin(w1) * run - 4 * flat, 3), (58 * math.sin(w1) * run + 4 * flat, 3)), knee=(50 * max(0, math.sin(w1 + 2)) * run + 8, 50 * max(0, math.sin(w1 + 5.1)) * run + 8))
        for i, q_ in enumerate(sp.r): k = int(q_[0] * 16); p = tr[max(0, f - 1 - k)]; sd = 1 if i % 2 else -1; sp.put(i, (p[0] + sd * (.5 + .9 * q_[1]), p[1] - .2, p[2] + .2 - .03 * k + .3 * (q_[2] - .5)), (1.2 - k / 16) * ss(f, J, J + 6), (f * .3, 0, f * .2))
        e = ss(f, 0, 30); g = tr[max(0, f - 3)]; c.put((g[0] * .7 + mix(.9, -.25, e) , g[1] - mix(3.5, 3.0, e), max(.5, g[2]) + mix(.05, .55, e)), (x * .8, y + 2, z + mix(.5, .35, e)), roll=-6 * math.sin(u * .055) * flat + mix(2, 0, e), lens=mix(25, 22, e), focus=(x, y, z), f=f); key(b.all() + W_.all() + sp.o, f)
    return N
def w_tv():
    """What the monitor shows at home (16:9): he waves from the other side."""
    b = Boy(yaw=0); N = 66; c = Cam(40, 4); world(); W_ = Wear(b, 'wings', 's1phoenix'); at = (0, -2.2, 0); area((-2.0, -5.5, 2.6), (0, -2, 1.2), 'ffdcb0', 210, 1.6); area((2.4, -5, 2), (0, -2, 1.2), 'ffb48c', 50, 1.4)
    for f in range(0, N + 2):
        W_.flap(f * .26, .6, 11); b.root.location = (0, at[1], .05 * abs(math.sin(f * .22))); wv = math.sin(f * .75); b.pose(lean=6, side=3 * math.sin(f * .2), head=(-3 + 3 * loud('wmamo', f, 8), 5 * math.sin(f * .2), 5 * math.sin(f * .24)), hips=(0, 0, 14 * PX), arm=((10, 18, 0), (162, 18 + 14 * wv, 0)), elbow=(16, 22 + 18 * wv), lid=1 if f in (30, 31) else 0, brow=(.6, 3), mouth=talk('wmamo', f, 8, ('smile', 1)))
        t = f / N; c.put((.12, -4.7, 1.62), (.05, -2.2, 1.50), roll=1.5 * math.sin(f * .1), lens=mix(38, 41, t), focus=(0, -2.4, 1.5), f=f); key(b.all() + W_.all(), f)
    return N
def w_home():
    """The empty room: the chair still turns, he is on the screen."""
    p = os.path.join(FILM_TAKES, '3d-w_tv', '0001.jpg'); r = Room(screen=p if os.path.exists(p) else None, seq=66 if os.path.exists(p) else None, screen_glow=1.5); N = 66; c = Cam(26, 4); ang = 0; b = Boy((0, -9, 0)); pap = Bits(7, [mat('f2efe6', .7), mat('ffd9a0', .7)], (.15, .002, .21)); area((.9, -1.4, 2.0), (0, .8, .8), 'ffd9b0', 20, 1)
    for f in range(0, N + 2):
        ang += 1.1; spin(r, f, ang); r.power_on(.9); tone(r, 'ffb47a', 13); r.chair.location = (-.52, .62, 0); r.chair.rotation_euler = (0, 0, 2.2 + 2.6 * (1 - math.exp(-f * .035)))
        for i, q in enumerate(pap.r): z = max(.03, 1.9 * q[3] + .5 - f * .030); k = 1 if z > .03 else 0; pap.put(i, ((q[1] - .5) * 2.2 + .10 * math.sin(f * .2 + q[5] * 6) * k, .1 + 1.0 * q[2], z), 1, (math.pi / 2 + .5 * math.sin(f * .22 + q[6] * 6) * k, .5 * math.sin(f * .17 + q[4] * 6) * k, q[7] * 6))
        t = ss(f, 0, 62) ** 1.1; c.put(mix((.55, -1.45, 1.55), (.02, .82, 1.19), t), mix((.05, 1.8, 1.10), (0, 1.86, 1.17), t), roll=mix(3, 0, t), lens=mix(26, 33, t), focus=(0, 1.86, 1.17), f=f); keyall(r, b, f, pap.o)
    return N

# ───────────── #28 ─────────────
def night(r, k=1.):
    """Only the screen and the street lamps: everything else of the room is off."""
    r.power_on(.05 * k); r.fairy.node_tree.nodes['E'].inputs[1].default_value = .0; r.fairy_light.data.energy = 0; r.moon.data.energy = 60
def p_whisper():
    """„Jeszcze tylko jeden poziom…”"""
    r = Room(); b = Boy(); N = 56; c = Cam(44, 1.8); r.mon.location.z = -9; ang = 0; area((-1.15, .30, 1.95), (0, .95, 1.42), '5f86ff', 46, .35)
    for f in range(0, N + 2):
        ang += .4; spin(r, f, ang); night(r); fl = .5 + .5 * math.sin(f * .37) * math.sin(f * .91); tone(r, 'ffb060' if (f // 9) % 3 else 'ffd9a0', 6.5 + 2.5 * fl); sneak = ss(f, 1, 8); pk = ss(f, 2, 7) * (1 - ss(f, 13, 18)); seat(b, r, 180, mix((0, .86), (0, .94), ss(f, 14, 30))); br = math.sin(f * .14)
        b.pose(lean=15 + br * .6, head=(1 + 2 * loud('pjeden', f, 14), -24 * pk, 4 + 2 * br), **SIT, look=(-.85 * pk + .15 * math.sin(f * .2) * (1 - pk), 0), lid=1 if f in (19, 20, 44, 45) else .14, brow=(.35 + .3 * pk, 4), mouth=talk('pjeden', f, 14, ('smile', .5) if f > 40 else ('flat', 0)))
        reach(b, 1, (-.24, 1.38, .93), (-1, 0, -1), (-90, 0, 180)); reach(b, 0, *SIT_L); t = f / N; c.put(mix((-.20, 1.98, 1.27), (-.10, 1.93, 1.31), t), (0, .95, 1.38), roll=mix(-4, 1, t), lens=mix(28, 32, t), focus=spot(b), f=f); keyall(r, b, f)
    return N
def mum_door(r):
    """The door behind him opens into the lit hall; she stands there, hands on her hips – only her shape."""
    hall = emit('ffdf9a', 0); plane((.675, -2.855, 1.04), .95, 2.08, hall, (math.pi / 2, 0, math.pi)); hinge = empty((1.15, -2.84, 0), name='hinge'); d = box(-.95, -.02, 0, 0, .02, 2.07, wood('d0c8d8', 'e4def0', 1.3, .5), .008, hinge); cyl((-.88, .04, 1.02), .018, .08, mat('9a9ca4', .3, .9), 'X', parent=hinge)
    k = mat('0d0808', .95); M = empty((.62, -2.70, 0), name='mum'); p = PX
    for a in ((-4.6, -2, 0, 4.6, 2, 13), (-4, -2, 12, 4, 2, 24), (-4, -4, 24, 4, 4, 32), (-4.5, -4.4, 29, 4.5, 4.5, 33), (-2.2, .5, 32.5, 2.2, 4.9, 36.6), (-4.9, 1, 22, -3.8, 4, 31), (3.8, 1, 22, 4.9, 4, 31)): box(*(v * p for v in a), k, .03, M)
    for s in (-1, 1):
        for (x0, z0), (x1, z1) in (((4.6, 23), (8.6, 18.4)), ((8.6, 18.4), (4.4, 14.6))): L = math.hypot(x1 - x0, z1 - z0); o = box(-1.5 * p, -1.5 * p, -L / 2 * p - .04, 1.5 * p, 1.5 * p, L / 2 * p + .04, k, .03, M); o.location = (s * (x0 + x1) / 2 * p, 0, (z0 + z1) / 2 * p); o.rotation_euler = (0, math.atan2(s * (x1 - x0), z1 - z0), 0)
    L = area((.675, -2.80, 1.2), (.1, 1.5, 1.0), 'ffcf80', 0, .8, 1.9); return hall, hinge, M, L
def open_door(D, k, f):
    hall, hinge, M, L = D; hall.node_tree.nodes['E'].inputs[1].default_value = 3.4 * cl(k * 3); hall.node_tree.nodes['E'].inputs[1].keyframe_insert('default_value', frame=f); hinge.rotation_euler = (0, 0, -math.radians(78) * k); L.data.energy = 150 * k; L.data.keyframe_insert('energy', frame=f); key([hinge, M], f)
def p_door():
    """Over his shoulder to the door: light."""
    r = Room(); b = Boy(); N = 46; c = Cam(20, 4.5); r.mon.location.z = -9; r.tow.location.z = -9; ang = 0; D = mum_door(r)
    for f in range(0, N + 2):
        ang += .4; spin(r, f, ang); night(r); tone(r, 'ffb060', 4.5); o = back(f, 6, 20, .7) if f > 6 else 0; open_door(D, o, f); D[2].rotation_euler = (0, math.radians(2.5 * math.sin(f * .35)), 0); wow = ss(f, 13, 17); seat(b, r, 180, (-.10, .86)); tr = math.sin(f * 2.2) * ss(f, 20, 24)
        b.pose(lean=12 - 6 * wow, head=(0, -14 * wow + 1.2 * tr, 0), **SIT, look=(mix(0, -.9, wow), 0), lid=mix(.12, 0, wow), brow=(.2 + .9 * wow, 12 * wow), mouth=('flat', 0) if f < 15 else ('o', .35), wide=1 + .2 * wow); reach(b, 1, (-.34, 1.40, .92), (-1, 0, -1), (-90, 0, 180)); reach(b, 0, (.17, 1.46, .885), (1, -.2, -.6), (-80, 0, 180))
        t = ss(f, 0, N); c.put(mix((.56, 2.10, 1.40), (.60, 2.04, 1.44), t), mix((.20, .9, 1.26), (.26, .9, 1.25), t), roll=mix(2, -1, t), lens=mix(20, 21.5, t), focus=spot(b) if f < 24 else mix(spot(b), (.62, -2.7, 1.3), ss(f, 24, 32)), f=f); keyall(r, b, f)
    return N
def p_fake():
    """He hides the screen with his back and sleeps standing. Of course."""
    r = Room(**screen('launcher', 60), screen_glow=2.6); b = Boy(); N = 78; c = Cam(30, 3); ang = 0; D = area((.4, -2.7, 1.3), (0, 1.1, 1.1), 'ffcf80', 60, .8, 1.9); r.chair.location = (1.25, .30, 0); r.chair.rotation_euler = (0, 0, 2.2); z = [b.lids[0], b.lids[1]]; area((-1.3, -.7, 1.9), (0, 1.2, 1.35), '7f9cff', 17, .5); area((.9, -.5, 1.7), (0, 1.2, 1.35), 'ff9a50', 5, .5)
    for f in range(0, N + 2):
        ang += .4; spin(r, f, ang); night(r); tone(r, 'ffa850', 26); a = eo(f, 0, 6); dark = ss(f, 50, 58); D.data.energy = 62 * (1 - dark); D.data.keyframe_insert('energy', frame=f); sq = spring(f, 5, .7, .2); snore = math.sin(f * .28); peek = ss(f, 59, 62); grin = ss(f, 66, 70)
        b.root.location = (mix(.5, 0, a), 1.22, 0); b.root.rotation_euler = (0, 0, 0); b.pose(lean=-4 - 3 * sq + .8 * snore, side=mix(-16, 2, a), head=(mix(0, 15 + 3 * snore, ss(f, 7, 12)) * (1 - .8 * peek), 18 * peek * (1 - grin), mix(0, 17, ss(f, 7, 12)) * (1 - peek)), hips=(0, 0, 14 * PX), arm=((-6, mix(20, 74, a), 0), (-6, mix(20, 74, a), 0)), elbow=(8, 8), leg=((3, 7), (3, 7)), knee=(2, 2), look=(.8 * peek * (1 - grin), 0), lid=1 if f < 59 else 0, brow=(.1 + .5 * peek, -4 + 8 * peek), mouth=talk('pspie', f, 11, ('o', .25 + .2 * snore) if 10 < f < 59 else ('smile', 1.0 * grin) if f > 64 else ('flat', 0)))
        if 59 <= f < 66: z[0].scale = (1, 1, 1.28)                              # first only one eye
        t = f / N; c.put(mix((.22, -1.15, 1.42), (.10, -.72, 1.40), t), mix((0, 1.3, 1.16), (0, 1.3, 1.24), t), roll=mix(-2, 1, t), lens=mix(30, 35, t), focus=spot(b), f=f); keyall(r, b, f)
    return N
def p_boom():
    """Level 30: the room lights up, the wings open – and then he hears her."""
    vortex(); r = Room(**screen('vortex', 60), screen_glow=2.0); b = Boy(); N = 112; c = Cam(24, 4); ang = 0; W_ = Wear(b, 'wings', 's1phoenix', .05, .5); J = 7; sp = Bits(46, [emit('ffb23a', 8), emit('ffe08a', 10), emit('ff6a1c', 7), mat('ffc23a', .3, .8)], (.045, .012, .045)); fr = area((.5, -1.5, 1.7), (0, .4, 1.1), 'ffd2a0', 0, .8); r.chair.location = (1.3, -.2, 0); r.chair.rotation_euler = (0, 0, 2.5); ST = 62
    for f in range(0, N + 2):
        ang += 1.2; spin(r, f, ang); off = ss(f, ST, ST + 3); k = eo(f, J - 1, J + 4) if f >= J - 1 else 0; fl = .5 + .5 * math.sin(f * .9) * math.sin(f * .37); r.power_on(.06 + (1.0 + .5 * fl) * k * (1 - .75 * off)); tone(r, 'ffae48', 14 + 40 * k * (1 - .6 * off)); fr.data.energy = 10 + 52 * k * (1 - .45 * off); fr.data.keyframe_insert('energy', frame=f)
        o = back(f, J, J + 12, 1.8) if f >= J else 0; W_.size(o * .92); stop = 1 - ss(f, ST - 2, ST + 2); W_.flap(min(f, ST) * .34, .75, 14); cr = ss(f, 0, 5) * (1 - ss(f, 5, 9)); hop = (.30 * math.sin(cl((f - J) / 12) * math.pi) + .10 * abs(math.sin((f - 20) * .34)) * ss(f, 20, 24)) * stop if f < ST else 0
        b.root.location = (0, .42, hop); b.root.rotation_euler = (0, 0, 0); a = back(f, J - 1, J + 7, 1.5) if f >= J - 1 else 0; sh = 10 * math.sin(f * .68) * stop; ey = ss(f, ST + 2, ST + 5); dart = (-.9 if (f // 9) % 2 else .9) * ey * (1 - ss(f, 96, 100)); dn = ss(f, 84, 100); tr = math.sin(f * 2.4) * ey * .6
        b.pose(lean=mix(0, 16, cr) - 6 * a * stop, side=3 * math.sin(f * .34) * stop, head=(-10 * a * stop + tr, (26 * ey - 26 * dn), 4 * math.sin(f * .34) * stop), hips=(0, 0, 14 * PX - .10 * cr), arm=((mix(-20 * cr, 158 - 34 * dn, cl(a)), 20 + sh, 0), (mix(-20 * cr, 158 - 34 * dn, cl(a)), 20 - sh, 0)), elbow=(mix(40, 26, cl(a)) + 26 * dn, mix(40, 26, cl(a)) + 26 * dn), leg=((18 * cr, 6), (18 * cr, 6)), knee=(36 * cr, 36 * cr), look=(dart if ey else 0, .05), lid=1 if f in (34, 35, 88, 89) else 0, brow=(.6 + .5 * ey, 3 + 12 * ey), mouth=talk('pjest', f, J, ('smile', 1)) if f < ST else talk('pups', f, 94, ('flat', 0)), wide=1 + .2 * ey)
        for i, q in enumerate(sp.r): t = (f - J) / 62; a_ = q[0] * TAU; v = .8 + 1.6 * q[1]; x = math.cos(a_) * v * (1 - math.exp(-t * 5)); z = 1.2 + math.sin(a_) * v * .6 * (1 - math.exp(-t * 5)) + .5 * t - 2.6 * t * t; sp.put(i, (x, .5 + (q[2] - .4) * 1.6, max(.03, z)), (1.5 - q[3]) if t > 0 else 0, (f * .25 * (1 if z > .03 else 0) + q[5] * 6, q[6] * 6 + f * .2 * (1 if z > .03 else 0), 0))
        t = ss(f, J - 3, J + 16); u = ss(f, ST + 1, ST + 8); v = ss(f, ST + 8, N); c.put(mix(mix((-.25, -1.15, 1.25), (.20, -2.15, .95), t), mix((.06, -1.0, 1.36), (.02, -.86, 1.38), v), u), mix(mix((0, .6, 1.25), (0, .6, 1.26), t), (0, .42, 1.43), u), roll=mix(3, -2, t) * (1 - u), lens=mix(mix(26, 24, t), 31, u), focus=(0, .25, 1.35), f=f); keyall(r, b, f, W_.all() + sp.o)
    return N

# ───────────── #29 ─────────────
def rings(r, k=1.35):
    for m in r.rgb: m.node_tree.nodes['E'].inputs[1].default_value = k
def rgb_to(r, a, c0, c1, t, f):
    """The colour of the computer's lights between two."""
    rings(r)
    for i, m in enumerate(r.rgb + [r.gpu, r.power]): n = m.node_tree.nodes['E'].inputs[0]; n.default_value = tuple(mix(lin(c0[i % len(c0)]), lin(c1[i % len(c1)]), t)) + (1,); n.keyframe_insert('default_value', frame=f)
    for l in r.inner: l.data.color = mix(lin(c0[0]), lin(c1[0]), t); l.data.keyframe_insert('color', frame=f)
RED, FINE = ('ff1e08', 'ff3a0c', 'ff1030'), ('ff7a1c', '33c8ff', 'ffb340')
class Smoke(Bits):
    def __init__(s, n=20): Bits.__init__(s, n, [mat('5a565c', .95), mat('77727a', .95), mat('403c44', .95)], (.1, .1, .1))
    def blow(s, f, at, amount=1., rise=1.0):
        for i, q in enumerate(s.r): t = (f / 30 + q[0]) % 1; a = q[1] * TAU; d = .03 + .34 * t * q[2]; s.put(i, (at[0] + math.cos(a) * d + .12 * t * math.sin(f * .1 + q[3] * 6), at[1] + math.sin(a) * d * .7, at[2] + rise * t * (.7 + .5 * q[4])), (.35 + 1.5 * t) * (1 - t ** 3) * amount, (q[5] * 6 + f * .05, q[6] * 6, f * .06 * (q[7] - .5)))
def k_howl():
    """The computer: red, smoking, shaking itself off the desk."""
    r = Room(**screen('game', 90)); b = Boy((0, -9, 0)); N = 56; c = Cam(36, 2.6); ang = 0; sm = Smoke(22); area((.1, .9, 1.9), (.86, 1.7, 1.0), 'ffb090', 20, .6); base = Vector(r.tow.location)
    for f in range(0, N + 2):
        ang += 1.9; spin(r, f, ang); q = .6 + .4 * math.sin(f * .8); r.power_on(1.2 + .6 * q); rgb_to(r, None, RED, RED, 0, f); tone(r, 'ff8a5a', 8); s = .006 + .012 * ss(f, 10, 50); r.tow.location = base + Vector((s * math.sin(f * 2.9), s * .5 * math.sin(f * 3.7), abs(s * 1.2 * math.sin(f * 2.3)))); r.tow.rotation_euler = (1.2 * s * math.sin(f * 2.1), 2.4 * s * math.sin(f * 2.7), 0)
        sm.blow(f, (.86 + r.tow.location.x - base.x, 1.74, 1.26), .55 + .6 * ss(f, 0, 40)); t = f / N; k = .004 + .010 * ss(f, 10, 50); c.put((mix(.30, .42, t) + k * math.sin(f * 2.6), mix(.70, .62, t), mix(1.00, 1.14, t) + k * math.cos(f * 3.1)), (.84, 1.66, mix(1.02, 1.12, t)), roll=mix(-5, 4, t) + 1.2 * math.sin(f * 1.7), lens=mix(24, 26, t), focus=(.80, 1.52, 1.05), f=f); keyall(r, b, f, sm.o + [r.tow])
    return N
def k_lag():
    """„No weź! Rusz się!” – he hammers at the mouse."""
    r = Room(); b = Boy(); N = 44; c = Cam(44, 1.8); portrait(); r.mon.location.z = -9; ang = 0
    for f in range(0, N + 2):
        ang += 1.6; spin(r, f, ang); r.power_on(1); rgb_to(r, None, RED, RED, 0, f); tone(r, 'd8e0ff', 4.2); seat(b, r, 180, (0, .92)); a = loud('krusz', f, 7); bang = abs(math.sin(f * .62)); sh = math.sin(f * 1.24)
        b.pose(lean=14 + 3 * bang, side=2 * sh, head=(4 + 4 * a - 2 * bang, 7 * sh * .5, 4 * sh), **SIT, look=(0, -.2), lid=.24, brow=(-.45, -18), mouth=talk('krusz', f, 7, ('flat', 0) if f < 7 else ('open', .25))); reach(b, 1, (-.24, 1.36, .98), (-1, 0, -1), (-90, 0, 180)); reach(b, 0, (.28, 1.36, .90 + .07 * bang), (1, -.2, -.6), (-80, 0, 180))
        t = f / N; c.put(mix((.40, 1.96, 1.36), (.28, 1.94, 1.34), t), (-.10, .95, 1.36), roll=mix(5, -3, t), lens=mix(23, 27, t), focus=spot(b), f=f); keyall(r, b, f)
    return N
def k_rocket():
    """The fans are so fast that it takes off; he jumps and hangs on it."""
    r = Room(**screen('game', 90)); b = Boy(); N = 92; c = Cam(24, 5.6); ang = 0; sm = Smoke(24); base = Vector(r.tow.location); fr = area((-.9, -2.0, 1.9), (.2, .6, 1.3), 'ffd6ae', 74, .9); area((.9, -1.0, 2.3), (.3, .6, 2.0), 'ffc0a0', 30, .5); area((1.8, -.9, 1.5), (.3, .6, 1.3), '7fa0ff', 34, .7); L = 12; G = 34
    for f in range(0, N + 2):
        ang += 2.2; spin(r, f, ang); q = .6 + .4 * math.sin(f * .9); r.power_on(1.1 + .5 * q); rgb_to(r, None, RED, RED, 0, f); tone(r, 'ff9a6a', 9); sh = .012 * math.sin(f * 2.9); g = ss(f, L, 32); u = ss(f, 40, 66); wob = math.sin(f * .23)
        T = Vector(mix(tuple(base), (.24, .62, 1.56), g)) + Vector((.10 * wob * g, .06 * math.cos(f * .19) * g, .62 * u + .05 * math.sin(f * .31) * g)) + Vector((sh, 0, abs(sh))); r.tow.location = T; r.tow.rotation_euler = (math.radians(6 * math.cos(f * .21)) * g, math.radians(9 * wob) * g, .5 * g)
        jump = ss(f, 24, G); hang = ss(f, G - 1, G + 2); sway = math.sin(f * .23 - .7)
        if f < 22:
            t = ss(f, 8, 20); b.root.location = mix((-.35, .78, 0), (-.05, .55, 0), t); b.root.rotation_euler = (0, 0, math.radians(mix(70, 12, t))); r.chair.location = (-.8, .5, 0); r.chair.rotation_euler = (0, 0, 2.3 + .5 * t)
            b.pose(lean=-6 + 10 * ss(f, 14, 22), head=(-20 * g - 4, mix(-50, -14, t), 0), hips=(0, 0, 14 * PX - .12 * ss(f, 16, 22)), arm=((60 * t, 30, 0), (60 * t, 30, 0)), elbow=(70, 70), leg=((26 * ss(f, 16, 22), 5), (26 * ss(f, 16, 22), 5)), knee=(50 * ss(f, 16, 22), 50 * ss(f, 16, 22)), look=(.5, .8), lid=0, brow=(.95, 13), mouth=talk('konie', f, 3, ('open', .6)), wide=1.15)
        else:
            hz = mix(14 * PX - .12, T.z - 1.29, jump); b.root.location = (mix(-.05, T.x + .02 - .16 * sway, jump), mix(.55, T.y - .05, jump), 0); b.root.rotation_euler = (0, 0, math.radians(12 + 8 * sway)); kick = math.sin(f * .7) * hang
            b.pose(lean=-3, side=-7 * sway * hang, head=(-14 + 8 * hang + 3 * loud('kwracaj', f, 52), 8 * math.sin(f * .31), 5 * sway), hips=(.10 * sway * hang, 0, hz), arm=((160 * jump, 12, 0), (160 * jump, 12, 0)), elbow=(20, 20), leg=((40 * kick + 10, 8), (-40 * kick + 10, 8)), knee=(40 + 30 * kick, 40 - 30 * kick), look=(.2 * math.sin(f * .3), .4), lid=1 if f in (48, 49, 76) else 0, brow=(.95, 13), mouth=talk('kwracaj', f, 52, ('open', .55 + .3 * abs(kick))), wide=1.15)
            for i, x in enumerate((-.085, .085)): reach(b, i, (T.x + x, T.y - .12, T.z + .03), ((-1, 1)[i], -.3, -.2), (180, 0, 0), jump)
        sm.blow(f, tuple(T + Vector((0, 0, .48))), .9, .55); t = ss(f, 0, 70); k = .010; c.put((mix(-1.0, -.45, t) + k * math.sin(f * 2.2), mix(-1.45, -1.75, t), mix(1.30, 1.20, t) + k * math.cos(f * 2.7)), mix((.20, .9, 1.12), (.14, .6, 1.52), t), roll=mix(-3, 3, t), lens=mix(24, 23, t), focus=(.05, .55, 1.4), f=f); keyall(r, b, f, sm.o + [r.tow])
    return N
def k_foot():
    """One click. With the foot."""
    r = Room(**screen('launcher', 60)); b = Boy(); N = 32; c = Cam(44, 2.6); ang = 0; area((-.4, .8, 1.5), (.3, 1.5, .8), 'ffd6ae', 16, .6); r.tow.location.z = -9
    for f in range(0, N + 2):
        ang += 2; spin(r, f, ang); r.power_on(1); tone(r, 'ffc890', 7); near = ss(f, 2, 13); p = math.sin(cl((f - 16) / 7) * math.pi); wob = (1 - ss(f, 10, 15)) * .05 * math.sin(f * .9); m = Vector((.30, 1.50, .769)); r.mouse.location = (.30, 1.50, .769 - .003 * p)
        hz = .765 + .060 + 13.95 * PX + .16 * (1 - near) - .020 * p; b.root.location = (m.x + 2 * PX + wob, m.y - .02 - .10 * (1 - near), 0); b.root.rotation_euler = (0, 0, math.pi); b.pose(hips=(0, 0, hz), leg=((0, 0), (40, 12)), knee=(0, 60), foot=(10 * (1 - near) + 9 * p, 0)); b.root.location.x = m.x - 2 * PX + wob if False else m.x - 2 * PX + wob
        r.mring.node_tree.nodes['E'].inputs[1].default_value = 7 + 26 * p; t = f / N; c.put(mix((-.26, .84, 1.02), (-.20, .90, .94), t), mix((.24, 1.50, .98), (.26, 1.50, .92), t), roll=mix(5, -2, t), lens=mix(24, 28, t), focus=(.24, 1.42, .84), f=f); keyall(r, b, f)
    return N
def k_down():
    """It comes down, the red goes out of it, one last puff."""
    r = Room(**screen('launcher', 60)); b = Boy((0, -9, 0)); N = 58; c = Cam(36, 2.8); ang = 0; sm = Smoke(10); area((.1, .9, 1.9), (.86, 1.7, 1.0), 'ffd0a0', 24, .6); base = Vector(r.tow.location); H = 11
    for f in range(0, N + 2):
        cool = ss(f, 15, 32); ang += mix(2.2, .22, cool); spin(r, f, ang); r.power_on(1.1); rgb_to(r, None, RED, FINE, cool, f); tone(r, 'ffb070', 9); z = .95 * (1 - ei(f, 0, H, 1.9)) if f < H else .09 * abs(math.sin((f - H) * .42)) * math.exp(-.16 * (f - H)); wb = spring(f, H, .9, .13) * .05; r.tow.location = base + Vector((0, 0, z)); r.tow.rotation_euler = (wb * .4, wb, 0); br = 1 + .012 * math.sin((f - 34) * .28) * ss(f, 34, 40); r.tow.scale = (1 / br, 1, br * (1 - .05 * abs(spring(f, H, .9, .2))))
        for i, q in enumerate(sm.r): t = (f - 24 - 6 * q[0]) / 22; sm.put(i, (.86 + .10 * (q[1] - .5) + .08 * t, 1.74 + .1 * (q[2] - .5), 1.27 + .5 * cl(t)), (.4 + .9 * t) * (1 - t) * 1.8 if 0 < t < 1 else 0, (q[5] * 6, q[6] * 6, f * .05))
        t = f / N; sk = .03 * math.exp(-.3 * (f - H)) * math.sin(f * 2.5) if f >= H else 0; c.put((mix(.36, .26, t), mix(.70, .60, t), mix(1.12, 1.08, t) + sk), (.84, 1.66, 1.06 + sk), roll=mix(4, -3, t), lens=mix(25, 24, t), focus=(.80, 1.52, 1.05), f=f); keyall(r, b, f, sm.o + [r.tow])
    return N
def k_wow():
    """„Wow! Ale płynnie!”"""
    r = Room(); b = Boy(); N = 40; c = Cam(44, 1.8); portrait(); r.mon.location.z = -9; ang = 0; cols = ['ff9a4a', '7ad0ff', 'ffc070', '9affc0']
    for f in range(0, N + 2):
        ang += .5; spin(r, f, ang); r.power_on(1); tone(r, cols[(f // 8) % 4], 4.6); seat(b, r, 180, (0, .92)); a = back(f, 0, 9, 1.5); b.pose(lean=13 - 7 * a, side=3 * math.sin(f * .3), head=(-4 * a + 3 * loud('kplynnie', f, 5), 5 * math.sin(f * .3), 5 * math.sin(f * .3)), **SIT, look=(.3 * math.sin(f * .45), .1), lid=1 if f in (30, 31) else 0, brow=(.4 + .5 * a, 4), mouth=talk('kplynnie', f, 5, ('smile', 1))); reach(b, 1, (-.24, 1.38, .93), (-1, 0, -1), (-90, 0, 180)); reach(b, 0, *SIT_L)
        t = f / N; c.put(mix((-.36, 1.93, 1.36), (-.24, 1.90, 1.36), t), (.05, .95, 1.39), roll=mix(-5, 1, t), lens=mix(24, 28, t), focus=spot(b), f=f); keyall(r, b, f)
    return N
def k_turn():
    """„Twój komp też tak wyje? Link masz w bio.”"""
    r = Room(**screen('game', 90)); b = Boy(); N = 118; c = Cam(30, 2.6); ang = 0; front = area((.95, -1.55, 1.95), (0, .55, 1.2), 'ffd9b0', 60, .9); area((-1.3, -.5, 1.7), (0, .6, 1.25), '7fa8ff', 22, .6); P = 66
    for f in range(0, N + 2):
        ang += .5; spin(r, f, ang); r.power_on(1); rgb_to(r, None, FINE, FINE, 0, f); tone(r, 'ff9a50', 12); q = back(f, 2, 19, 1.1); yaw = mix(180, 352, q); front.data.energy = 14 + 62 * ss(f, 2, 15); front.data.keyframe_insert('energy', frame=f); seat(b, r, yaw, mix((0, .86), (0, .62), ss(f, 2, 20))); says = loud('klink', f, 18); point = back(f, P, P + 10, 1.5); jab = max(0, math.sin((f - P - 13) * .42)) if f > P + 13 else 0; nod = spring(f, 20, .4, .09)
        b.pose(lean=5 + 2 * nod, twist=mix(0, -6, point), head=(-3 + 2.5 * nod + 4 * says, 4 + 14 * (1 - q), mix(9, 0, point) * ss(f, 20, 26) + 3 * math.sin(f * .09)), leg=((86, 9), (86, 9)), knee=(80, 80), foot=(4, 4), look=(0, 0), lid=1 if f in (28, 29, 60, 61, 100, 101) else .04, brow=(.45 + .3 * math.sin(f * .2), 3), mouth=talk('klink', f, 18, ('smile', .9)))
        C = Vector(b.root.location); reach(b, 0, mix((C.x - .34, C.y - .18, .80), (C.x - .30, C.y - .50, .98 - .055 * jab), point), (-1, .1, -.2), mix((-60, 0, 0), (0, 0, 0), point)); reach(b, 1, (C.x + .34, C.y - .18, .80), (1, .1, -.2), (-60, 0, 0)); b.fbox.hide_render = False; b.finger.location = (-.2 * PX, .2 * PX, -1.9 * PX)
        t = ss(f, 0, 40); c.put(mix((-.42, -1.42, 1.50), (0, -1.22, 1.34), t), mix((0, .9, 1.12), (.0, .6, 1.10), t), roll=mix(-3, 0, t), lens=mix(33, 36, ss(f, 0, N)), focus=spot(b), f=f); keyall(r, b, f)
    return N
FILM_TAKES = os.path.join(HERE, '..', 'takes', 'clips')
WORLD = ('w_land', 'w_wings', 'w_leap', 'w_tv'); SHOTS = {k: v for k, v in globals().items() if k[:2] in ('w_', 'p_', 'k_') and callable(v)}
if __name__ == '__main__':
    o = dict(a[2:].split('=') for a in sys.argv[2:] if '=' in a); name = sys.argv[1]; start(); draft = '--draft' in sys.argv
    if name in WORLD: sys.path.insert(0, os.path.join(ROOT, 'tools', 'scenes'))
    N = SHOTS[name](); tv = name == 'w_tv'; setup(*((1280, 720) if tv else (1080, 1920)), scale=float(o.get('scale', .22 if draft else .62)), spp=int(o.get('spp', 8 if draft else 10)), blur=not draft and '--still' not in sys.argv, exposure=float(o.get('exposure', .25 if name in WORLD else .95)))
    fr = range(int(o.get('from', 1)), int(o.get('to', N)) + 1, int(o.get('step', 6 if draft else 1))); shoot(o.get('out', os.path.join(WORK, 'draft', name) if draft else os.path.join(FILM_TAKES, f'3d-{name}')), fr); print('DONE', name, N)
