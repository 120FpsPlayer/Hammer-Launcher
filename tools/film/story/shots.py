"""The 3D shots of TikTok #22:  python shots.py <shot> [--scale=.75 --spp=28 --step=1 --from=1 --to=N --out=folder --draft]
Every shot is a function: it builds the room, sets the keys of every frame (30 a second) and says how many frames it has."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from room import *
import room as RM
def cl(x, a=0., b=1.): return max(a, min(b, x))
def ss(f, a, b): t = cl((f - a) / (b - a)); return t * t * (3 - 2 * t)                       # soft start and stop
def eo(f, a, b, p=3): return 1 - (1 - cl((f - a) / (b - a))) ** p                             # quick, then it brakes
def ei(f, a, b, p=2): return cl((f - a) / (b - a)) ** p
def back(f, a, b, s=1.9): t = cl((f - a) / (b - a)) - 1; return 1 + (s + 1) * t ** 3 + s * t * t
def spring(f, a, w=.55, d=.16): t = f - a; return 0 if t < 0 else math.exp(-d * t) * math.sin(w * t)
def mix(a, b, t): return tuple(x + (y - x) * t for x, y in zip(a, b)) if hasattr(a, '__len__') else a + (b - a) * t
def seat(b, r, yaw=180, at=(0, .86), drop=0.0, up=0.0):
    """He sits: the hips over the seat; the chair and he turn and roll together."""
    a = math.radians(yaw); r.chair.location = (at[0], at[1] - .06, 0); r.chair.rotation_euler = (0, 0, a - math.pi); r.seat.location = (0, 0, -drop); b.root.location = (at[0], at[1] - .06, 0); b.root.rotation_euler = (0, 0, a); b.hips.location = (0, -.05, .385 + 2 * PX - drop + up)
SIT = dict(leg=((88, 5), (88, 5)), knee=(82, 82), foot=(4, 4))
SEQ = lambda name: os.path.join(WORK, 'screens', name, '0001.jpg')
def screen(name, n): p = SEQ(name); return dict(screen=p, seq=n) if os.path.exists(p) else {}
def keyall(r, b, f, extra=()): key(b.all() + [r.chair, r.seat, r.btn, r.mouse, *r.fans, *extra], f); key_lights(r, f)
import json
VOICE = os.path.join(WORK, 'voice', 'mouth.json'); VOICE = json.load(open(VOICE)) if os.path.exists(VOICE) else {}
TEXT = dict(czekaj='eeaeaoooe', przetestuje='aeaueooaeeuje', kurde='ouealeoyaa', zadarmo='ieaueeaao', link='aaiiaiio')      # the vowels, as they come
def talk(k, f, start, rest=('smile', .4), cut=None):
    """His mouth while the line k plays from frame `start` (30 a second): as far open as the voice is loud, round for o and u."""
    m = VOICE.get(k, {}).get('mouth', []); i = f - start
    if i < 0 or i >= (cut or len(m)): return rest
    a = m[i]; v = TEXT[k][min(len(TEXT[k]) - 1, int(i / len(m) * len(TEXT[k])))]
    return ('flat', 0) if a < .16 else ('o', cl(a * 1.1)) if v in 'ou' else ('open', cl(a * (1 if v in 'ae' else .6)))
def loud(k, f, start): m = VOICE.get(k, {}).get('mouth', []); i = f - start; return m[i] if 0 <= i < len(m) else 0
def spin(r, f, speed): 
    for i, x in enumerate(r.fans): x.rotation_euler = (0, speed * (1 if i % 2 else 1), 0)
def tone(r, color, watts): r.screen_light.data.color = lin(color); r.screen_light.data.energy = watts

def portrait(k=1.):
    """Light for the close shots: blue from the window behind his shoulder, orange from the neon on the other side, a little from above – the face gets a shape."""
    area((-1.15, .30, 1.95), (0, .95, 1.42), '6f95ff', 62 * k, .35); area((1.25, .55, 1.60), (0, .95, 1.40), 'ff7a2a', 40 * k, .3); area((.55, 1.75, 2.15), (0, .9, 1.45), 'ffe2c4', 11 * k, .5)
def power():
    """1. The room is dark. A finger, the button, light."""
    r = Room(); b = Boy((0, 0, 0)); N = 54; c = Cam(46, 2.4); b.fbox.hide_render = False; b.finger.parent = b.hand[1]; ang = 0; P = 7
    btn = Vector((.86, 1.545, 1.238)); area((.2, 1.0, 2.0), (.86, 1.55, 1.2), '6f8fff', 26, .8); r.moon.data.energy = 90
    for f in range(0, N + 2):
        on = f >= P; k = 0 if f < P else (.9 if f in (P + 1, P + 2) else .15 if f in (P + 3, P + 4) else ss(f, P + 4, P + 12)); r.power_on(k if f < P + 9 else k * (1 + .05 * math.sin(f * .7))); wall = ss(f, P + 14, P + 19) if f != P + 16 else .1
        r.neon.node_tree.nodes['E'].inputs[1].default_value = 12 * wall; r.neon2.node_tree.nodes['E'].inputs[1].default_value = 9 * wall; r.neon_light.data.energy = 9 * wall; up = ss(f, P + 18, P + 26); r.ceil.node_tree.nodes['E'].inputs[1].default_value = 6 * up; r.ceil_light.data.energy = 20 * up; r.power.node_tree.nodes['E'].inputs[1].default_value = 0 if not on else 12
        tone(r, 'ffc890', 10 * ss(f, P + 24, P + 32)); ang += .02 + 1.05 * ss(f, P + 1, P + 20) if on else 0; spin(r, f, ang)
        b.root.location = (1.42, 1.28, 0); b.root.rotation_euler = (0, 0, math.radians(232)); b.pose(lean=8, head=(14, 6, 0), hips=(0, 0, 14 * PX), arm=((6, 6, 0), (30, 6, 0)), elbow=(12, 30), lid=.12, mouth=('smile', .3))
        press = ss(f, P - 3, P) * (1 - ss(f, P + 2, P + 6)); lift = 1 - ss(f, -7, P - 3); go = ss(f, P + 4, P + 14); h = btn + Vector((.06 * lift + .16 * go, -.01 * lift, .090 + .06 * lift - .0042 * press + .14 * go)); r.btn.location.z = .473 - .0042 * press
        reach(b, 1, h + Vector((.040, .045, .178)), (.4, -1, .3), (-12, 14, 150)); b.finger.location = (-.7 * PX, .4 * PX, -1.9 * PX)
        t = ss(f, P, 54); c.put(mix((.46, 1.00, 1.50), (.22, .60, 1.34), t), mix((.86, 1.545, 1.245), (.74, 1.66, 1.12), ss(f, P, 44)), roll=mix(-7, 2, t), lens=mix(64, 40, ss(f, P - 2, 54)), focus=mix(tuple(btn), (.80, 1.50, 1.05), ss(f, P + 6, 34)), f=f); keyall(r, b, f)
    return N
def sit():
    """2. He walks in, drops into the chair, turns to the desk; the monitor wakes up."""
    r = Room(**screen('boot', 60)); b = Boy(); N = 66; c = Cam(27, 5.6); ang = 0; r.power_on(1)
    for f in range(0, N + 2):
        ang += 1.1; spin(r, f, ang); r.power_on(1); on = ss(f, 40, 46); tone(r, 'ffd0a0', 16 * on); r.screen.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = 2.6 * on; r.screen.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].keyframe_insert('default_value', frame=f)
        turn = ss(f, 24, 44); land = 19; yaw = mix(62, 180, back(f, 24, 46, .8)); at = mix((.10, .42), (0, .86), ss(f, 24, 46)); hit = -spring(f, land, .62, .17) * .05
        if f < land:
            w = f * .52; g = ss(f, 0, 15); fall = ei(f, 12, land, 1.7); x, y = mix((1.55, .05), (at[0] + .12, at[1]), g); a = mix(100, 62 + 360 * 0, ss(f, 9, 18)); r.chair.location = (at[0], at[1] - .06, 0); r.chair.rotation_euler = (0, 0, math.radians(62) - math.pi); r.seat.location = (0, 0, 0); b.root.location = (x, y - .06 * g, 0); b.root.rotation_euler = (0, 0, math.radians(mix(-80, 62, ss(f, 8, 17)))); st = 1 - ss(f, 10, 15)
            b.pose(lean=6 * st - 14 * fall, side=2.5 * math.sin(w) * st, head=(8 * fall, 0, 0), hips=(0, -.02 - .03 * fall, (14 * PX) * (1 - fall) + (.385 + 2 * PX) * fall + .02 * abs(math.sin(w)) * st + .05 * math.sin(fall * math.pi)), arm=((30 * math.sin(w) * st + 60 * fall, 6 + 26 * fall, 0), (-30 * math.sin(w) * st + 60 * fall, 6 + 26 * fall, 0)), elbow=(22 + 20 * fall, 22 + 20 * fall), leg=((-32 * math.sin(w) * st + 80 * fall, 4), (32 * math.sin(w) * st + 80 * fall, 4)), knee=(max(0, 34 * math.sin(w + .9)) * st + 60 * fall, max(0, -34 * math.sin(w + .9)) * st + 60 * fall), mouth=('smile', .5))
        else:
            e = ss(f, land, land + 9); seat(b, r, yaw, at, -hit); sw = math.sin(cl((f - 24) / 20) * math.pi); kick = 1 - ss(f, land + 2, 34)
            b.pose(lean=mix(-14, 6, ss(f, 26, 46)) - 6 * spring(f, land, .5, .2), twist=10 * sw, head=(mix(10, 2, e), -14 * sw, 0), arm=((mix(60, 30, e), 26 - 18 * e, 0), (mix(60, 30, e), 26 - 18 * e, 0)), elbow=(42, 42), leg=((86 + 10 * kick, 6 + 5 * kick), (86 + 16 * kick, 6 + 5 * kick)), knee=(64 + 18 * (1 - kick) - 30 * kick * spring(f, land, .4, .1), 60 + 22 * (1 - kick)), foot=(6, 6), mouth=('smile', .6))
            k = ss(f, 40, 52); 
            if k: reach(b, 0, (.27, 1.46, .885), (1, -.2, -.6), (-80, 0, 180), k); reach(b, 1, (-.16, 1.44, .885), (-1, -.2, -.6), (-80, 0, 180), k)
        t = ss(f, 0, N); c.put(mix((-1.75, -1.55, 1.75), (-1.30, -1.05, 1.62), t), mix((.25, .75, .92), (.10, 1.25, 1.02), ss(f, 10, 50)), roll=mix(-2, 1, t), lens=mix(25, 29, t), focus=(.1, .8, 1.1), f=f); keyall(r, b, f)
    return N
def scroll():
    """3. Over his shoulder: the feed. The camera flies past him into the picture on the screen."""
    r = Room(**screen('feed', 60), screen_glow=1.35); b = Boy(); N = 48; c = Cam(30, 3.2); ang = 0
    for f in range(0, N + 2):
        ang += 1.1; spin(r, f, ang); r.power_on(.9); tone(r, 'cfd8ff' if (f // 12) % 2 else 'ffd8c0', 15); seat(b, r, 180, (0, .86)); br = math.sin(f * .16)
        b.pose(lean=7 + .5 * br, head=(5, -3, 7), **SIT, lid=.4); reach(b, 0, (.285, 1.46, .885), (1, -.2, -.6), (-80, 0, 180)); reach(b, 1, (-.24, 1.36, 1.02), (-1, 0, -1), (-150, 0, 160)); fl = max(0, math.sin((f % 12) / 12 * math.pi)) if f % 12 < 6 else 0; b.hand[0].rotation_euler.x += .12 * fl
        t = ss(f, 12, 46); p = t ** 1.6; at = mix((.70, -.10, 1.62), (0, 1.395, 1.17), p); at = (at[0] + .30 * math.sin(p * math.pi), at[1], at[2] + .02 * math.sin(p * math.pi)); c.put(at, mix((.12, 1.8, 1.17), (0, 1.86, 1.17), ss(f, 4, 34)), roll=mix(-3, 0, ss(f, 6, 40)), lens=mix(33, 38.2, t), focus=mix((0, 1.2, 1.2), (0, 1.86, 1.17), ss(f, 4, 26)), f=f); keyall(r, b, f)
    return N
def face():
    """4. His face in the light of the screen: bored – what is that? – he leans in."""
    r = Room(); b = Boy(); N = 62; c = Cam(44, 1.8); ang = 0; portrait(); r.mon.location.z = -9
    for f in range(0, N + 2):
        ang += 1.1; spin(r, f, ang); r.power_on(.9); wow = ss(f, 15, 21); near = ss(f, 24, 44); fl = 1 - eo(f, 14, 24) if f >= 14 else 0
        tone(r, 'c8d4ff' if f < 14 else ('ffb060' if (f // 5) % 2 else 'ff8a3a'), (2.6 if f < 14 else 3.6 + 7 * fl)); seat(b, r, 180, mix((0, .82), (0, .92), near)); br = math.sin(f * .16)
        blink = 1 if f in (31, 32) else 0; b.pose(lean=mix(10, 15, near) - 6 * wow * (1 - near) + .5 * br, head=mix((9, -8, 13), (-4, 0, 0), back(f, 15, 24, 1.4)), **SIT, look=mix((-.1, -.6), (0, .1), wow), lid=max(blink, mix(.52, 0, eo(f, 14, 18))), brow=(mix(-.35, .85, back(f, 14, 21)) - .35 * near, mix(3, 7, wow) * (1 - near)), wide=1 + .22 * wow * (1 - .5 * near), mouth=('flat', 0) if f < 18 else talk('czekaj', f, 18, ('smile', .5)))
        reach(b, 1, mix((-.20, .93, 1.13), (-.24, 1.36, .95), ss(f, 17, 27)), (-1, 0, -1), mix((-150, 0, 170), (-90, 0, 180), ss(f, 17, 27))); reach(b, 0, (.27, 1.46, .885), (1, -.2, -.6), (-80, 0, 180))
        t = ss(f, 14, 56); c.put(mix((.10, 1.98, 1.31), (.04, 1.93, 1.33), t), mix((-.01, .9, 1.40), (0, 1.0, 1.38), t), roll=mix(3, -1, t), lens=mix(30, 31, t), focus=spot(b), f=f); keyall(r, b, f)
    return N
def click():
    """5. The mouse, a finger, a click."""
    r = Room(**screen('site', 60)); b = Boy(); N = 24; c = Cam(60, 3.2); ang = 0; b.fbox.hide_render = False
    for f in range(0, N + 2):
        ang += 1.1; spin(r, f, ang); r.power_on(1); tone(r, 'ffc890', 5); seat(b, r, 180, (0, .92)); b.pose(lean=10, head=(4, 0, 0), **SIT); p = math.sin(cl((f - 9) / 7) * math.pi); mv = 1 - ss(f, 0, 8); m = Vector((.30 + .03 * mv, 1.50 - .02 * mv, .769)); r.mouse.location = m
        reach(b, 0, (m.x - .0, m.y - .165, .875), (1, -.3, -.5), (-84, 0, 180)); b.finger.location = (-.7 * PX, .5 * PX, -1.2 * PX); b.finger.rotation_euler = (math.radians(12 - 11 * p), 0, 0); r.mring.node_tree.nodes['E'].inputs[1].default_value = 4 + 16 * p
        t = ss(f, 0, N); c.put(mix((.66, 1.30, 1.10), (.60, 1.33, 1.03), t), (.27, 1.52, .84), roll=mix(-4, 1, t), lens=mix(30, 36, t), focus=(.30, 1.50, .83), f=f); keyall(r, b, f)
    return N
def dive():
    """6. The launcher opens on the monitor, the room answers, the camera goes in."""
    r = Room(**screen('launcher', 60), screen_glow=1.7); b = Boy(); N = 48; c = Cam(30, 3.0); ang = 0
    for f in range(0, N + 2):
        ang += 1.1; spin(r, f, ang); fl = 1 - eo(f, 5, 20) if f >= 5 else 0; r.power_on(.85 + .9 * fl); tone(r, 'ffa050', 9 + 26 * fl); seat(b, r, 180, (0, .88)); b.pose(lean=8 - 5 * spring(f, 5, .3, .1), head=(mix(4, -3, ss(f, 5, 12)), 0, 0), **SIT, mouth=('open', .5)); reach(b, 0, (.27, 1.46, .885), (1, -.2, -.6), (-80, 0, 180)); reach(b, 1, (-.16, 1.44, .885), (-1, -.2, -.6), (-80, 0, 180))
        t = ei(f, 14, 47, 2.2); at = mix((-.72, -.10, 1.58), (-.02, 1.50, 1.17), t); at = (at[0] - .30 * math.sin(t * math.pi), at[1], at[2] + .04 * math.sin(t * math.pi)); c.put(at, mix((-.14, 1.8, 1.17), (-.02, 1.86, 1.17), ss(f, 2, 30)), roll=mix(4, 0, ss(f, 6, 40)), lens=mix(31, 36, t), focus=(0, 1.86, 1.17), f=f); keyall(r, b, f)
    return N
def wow():
    """7. He cannot believe it."""
    r = Room(); b = Boy(); N = 50; c = Cam(44, 1.8); portrait(); r.mon.location.z = -9; ang = 0; cols = ['ff8a3a', '6ad0ff', 'c07aff', '7affb0', 'ffd050']
    for f in range(0, N + 2):
        ang += 1.1; spin(r, f, ang); r.power_on(1); tone(r, cols[(f // 5) % 5], 3.6 + 4 * (1 - (f % 5) / 5)); seat(b, r, 180, (0, .92)); j = .6 * math.sin(f * 1.9) * (1 - ss(f, 4, 20)); a = back(f, 0, 8, 1.6)
        b.pose(lean=12 - 8 * a, head=(-5 * a + j + 3 * loud('zadarmo', f, 6), 0, j + 4 * math.sin(f * .24)), **SIT, look=(.25 * math.sin(f * .55), .1), lid=0, brow=(.5 + .55 * a, 6 * a), mouth=talk('zadarmo', f, 6, ('open', .75 * a) if f < 6 else ('smile', .9)), wide=1 + .28 * a)
        up = back(f, 1, 10, 1.3); reach(b, 0, mix((.27, 1.40, .92), (.335, .90, 1.50), up), (1, .2, -1), mix((-80, 0, 180), (-180, 14, 180), up)); reach(b, 1, mix((-.27, 1.40, .92), (-.335, .90, 1.50), up), (-1, .2, -1), mix((-80, 0, 180), (-180, -14, 180), up))
        t = f / N; c.put(mix((-.10, 1.97, 1.30), (-.03, 1.90, 1.33), t), (0, .95, 1.42), roll=mix(-4, 2, t), lens=mix(31, 35, t), focus=spot(b), f=f); keyall(r, b, f)
    return N
def kurde():
    """7. „O kurde!” – from the other side, closer."""
    r = Room(); b = Boy(); N = 24; c = Cam(44, 1.8); portrait(); r.mon.location.z = -9; ang = 0; cols = ['ff8a3a', '6ad0ff', 'c07aff', '7affb0', 'ffd050']
    for f in range(0, N + 2):
        ang += 1.1; spin(r, f, ang); r.power_on(1); tone(r, cols[(f // 5) % 5], 3.6 + 4 * (1 - (f % 5) / 5)); seat(b, r, 180, (0, .92)); j = .6 * math.sin(f * 1.9) * (1 - ss(f, 4, 20)); a = back(f, 0, 8, 1.6)
        b.pose(lean=12 - 8 * a, head=(-5 * a + j + 3 * loud('kurde', f, 3), 0, j + 4 * math.sin(f * .24)), **SIT, look=(.25 * math.sin(f * .55), .1), lid=0, brow=(.5 + .55 * a, 6 * a), mouth=talk('kurde', f, 3, ('open', .75 * a) if f < 3 else ('smile', .9)), wide=1 + .28 * a)
        up = back(f, 1, 10, 1.3); reach(b, 0, mix((.27, 1.40, .92), (.335, .90, 1.50), up), (1, .2, -1), mix((-80, 0, 180), (-180, 14, 180), up)); reach(b, 1, mix((-.27, 1.40, .92), (-.335, .90, 1.50), up), (-1, .2, -1), mix((-80, 0, 180), (-180, -14, 180), up))
        t = f / N; c.put(mix((.36, 1.80, 1.36), (.26, 1.70, 1.36), t), (0, .95, 1.42), roll=mix(6, 1, t), lens=mix(23, 27, t), focus=spot(b), f=f); keyall(r, b, f)
    return N
def test():
    """5. „No dobra, przetestuję” – he nods and reaches for the mouse."""
    r = Room(); b = Boy(); N = 40; c = Cam(44, 1.8); portrait(); r.mon.location.z = -9; ang = 0; S = -25
    for f in range(0, N + 2):
        ang += 1.1; spin(r, f, ang); r.power_on(1); tone(r, 'ff9a40' if (f // 7) % 2 else 'ffc070', 5.5); seat(b, r, 180, (0, .92)); a = loud('przetestuje', f, S); nod = spring(f, 5, .42, .1); go = ss(f, 20, 34)
        b.pose(lean=13 + 2 * go, side=2 * math.sin(f * .1), head=(-2 + 7 * nod + 3 * a, mix(0, -10, go), mix(5, -2, go)), **SIT, look=(mix(0, -.2, go), mix(.1, -.1, go)), lid=1 if f in (11, 12) else .12, brow=(mix(.75, .35, go), 3), mouth=talk('przetestuje', f, S, ('smile', .85)), wide=1.04)
        reach(b, 1, (-.24, 1.36, .95), (-1, 0, -1), (-90, 0, 180)); reach(b, 0, mix((.20, 1.30, 1.00), (.30, 1.36, .885), go), (1, -.2, -.6), (-80, 0, 180))
        t = f / N; c.put(mix((-.40, 1.90, 1.40), (-.32, 1.86, 1.38), t), (.02, .95, 1.36), roll=mix(-3, 2, t), lens=mix(22, 25, t), focus=spot(b), f=f); keyall(r, b, f)
    return N
def turn():
    """8. He swings round to us and points down: the link in the bio."""
    r = Room(**screen('game', 90)); b = Boy(); N = 98; c = Cam(30, 2.6); ang = 0; front = area((.95, -1.55, 1.95), (0, .55, 1.2), 'ffd9b0', 60, .9); rim = area((-1.3, -.5, 1.7), (0, .6, 1.25), '7fa8ff', 22, .6)
    for f in range(0, N + 2):
        ang += 1.1; spin(r, f, ang); r.power_on(1); tone(r, 'ff9a50', 12); q = back(f, 5, 24, 1.1); yaw = mix(180, 352, q); front.data.energy = 14 + 62 * ss(f, 4, 20); front.data.keyframe_insert('energy', frame=f); seat(b, r, yaw, mix((0, .86), (.02, .52), ss(f, 5, 24))); nod = spring(f, 24, .45, .13); say = .5 + .5 * math.sin(f * .75)
        says = loud('link', f, 24); point = back(f, 42, 52, 1.5); jab = max(0, math.sin((f - 55) * .42)) if 55 < f < 97 else 0; blink = 1 if f in (30, 31, 58, 59, 88, 89) else 0
        b.pose(lean=5 + 3 * nod, twist=mix(0, -6, point), head=(-3 + 2.5 * nod + 4 * says, 4 + 14 * (1 - q) , 3 * math.sin(f * .09)), leg=((86, 9), (86, 9)), knee=(80, 80), foot=(4, 4), look=(0, 0), lid=blink, brow=(.35 + .25 * math.sin(f * .2), 2), mouth=talk('link', f, 24, ('smile', .9)), arm=((30, 8, 0), (22, 12, 0)), elbow=(40, 58))
        C = Vector(b.root.location); reach(b, 0, mix((C.x - .34, C.y - .18, .80), (C.x - .30, C.y - .50, .98 - .055 * jab), point), (-1, .1, -.2), mix((-60, 0, 0), (0, 0, 0), point)); b.fbox.hide_render = False; b.finger.location = (-.2 * PX, .2 * PX, -1.95 * PX)
        t = ss(f, 0, 40); c.put(mix((-.42, -1.42, 1.50), (0, -1.22, 1.34), t), mix((0, .9, 1.12), (.0, .6, 1.10), t), roll=mix(-3, 0, t), lens=mix(33, 36, ss(f, 0, N)), focus=spot(b), f=f); keyall(r, b, f)
    return N
SHOTS = dict(power=power, sit=sit, scroll=scroll, face=face, click=click, dive=dive, wow=wow, kurde=kurde, test=test, turn=turn)
if __name__ == '__main__':
    o = dict(a[2:].split('=') for a in sys.argv[2:] if '=' in a); name = sys.argv[1]; start(); N = SHOTS[name](); draft = '--draft' in sys.argv
    setup(scale=float(o.get('scale', .22 if draft else .75)), spp=int(o.get('spp', 10 if draft else 28)), blur=not draft, exposure=float(o.get('exposure', .95)))
    fr = range(int(o.get('from', 1)), int(o.get('to', N)) + 1, int(o.get('step', 6 if draft else 1))); shoot(o.get('out', os.path.join(WORK, 'draft' if draft else 'shots', name)), fr); print('DONE', name, N)
