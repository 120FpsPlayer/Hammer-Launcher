"""The game takes of TikToks #22 (the story) and #23 (Season 1), Minecraft 1.21.11 + Hammer Client 3.0.5:
    CFGPY=cfg22.py CLOCK=0.05 ./session16.sh takes22.py <take> … | all        SCOUT=1 CLOCK=1 …: only a picture of every place → work/probe/chk-*.jpg"""
import os, sys, time
from PIL import Image
from mc16 import FILM, MC, NICK, RAW
P = os.path.join(FILM, 'work', 'probe'); mc = MC(); G = mc.slow; SCOUT = os.environ.get('SCOUT') == '1'; say = lambda *a: print(time.strftime('%T'), *a, flush=True)
HUB, SAD, E1, ST2 = (608, 272, -392), (980.5, 134, -279.5), (720.5, 177, -259.5), (600.5, 250, -420.5)
HERO = dict(wings='dragon', shirt='streetjacket', pants='streetcargo', shoes='highkicks', hat='headphones', pet='fox', trail='flame', sword='sword_dragon', pickaxe='pickaxe_dragon', cape='')
S1 = dict(wings='s1phoenix', shirt='s1apron', pants='s1smith', shoes='s1magma', hands='s1lava', hat='s1smith', pet='s1phoenix', trail='s1ash', sword='sword_phoenix', pickaxe='pickaxe_phoenix', axe='axe_phoenix', bow='bow_phoenix', shield='shield_phoenix', trident='trident_phoenix', title='title_s1phoenix')
PLAIN = dict(shirt='hoodie', pants='jeans', shoes='sneakers')
LAST = [None]
def place(p, yaw, pitch, settle=None):
    far = LAST[0] is None or abs(p[0] - LAST[0][0]) + abs(p[2] - LAST[0][2]) > 60; LAST[0] = p; mc.cmd(f'tp {NICK} {p[0]} {p[1]} {p[2]} {yaw} {pitch}'); time.sleep(settle or ((45 if G > 1 else 14) if far else 4))
def dist(d): mc.cmd(f'attribute {NICK} minecraft:camera_distance base set {d}')
def hold(item, off=None): mc.cmd(f'item replace entity {NICK} weapon.mainhand with ' + (f'minecraft:{item}' if item else 'air'), f'item replace entity {NICK} weapon.offhand with ' + (f'minecraft:{off}' if off else 'air'))
def chk(name): f = f'{P}/chk-{name}.png'; mc.shot(f); Image.open(f).convert('RGB').resize((360, 680)).save(f[:-3] + 'jpg', quality=88); os.remove(f)
def take(name, dur, **k):
    if SCOUT: time.sleep(1.5); chk(name); say('looked', name); return
    mc.record(name); mc.play(dur, **k); mc.stop(); open(f'{RAW}/{name}.done', 'w').close(); say('take', name)
def hud(on): mc.remote(f'hud {int(on)}', wait=.3)
def hub(tod=12900): place((HUB[0] + .5, HUB[1], HUB[2] + .5), -90, 0); mc.cmd('kill @e[type=item]', f'execute positioned {HUB[0]} {HUB[1]} {HUB[2]} run function film:hub', f'tp {NICK} {HUB[0] + .5} {HUB[1]} {HUB[2] + .5} -90 0', f'time set {tod}'); time.sleep(5 if G > 1 else 3)
def wear(**w): mc.look(**w)
def up(p, h, yaw, pitch): mc.cmd(f'effect give {NICK} minecraft:resistance infinite 5 true', f'gamemode survival {NICK}', f'tp {NICK} {p[0]} {p[1] + h} {p[2]} {yaw} {pitch}', wait=.1)
def soar():
    """Falling with an elytra on: a jump opens it, two rockets."""
    time.sleep(.3 * G); mc.tap('space', .06); time.sleep(.2 * G); mc.click(3); time.sleep(.5 * G); mc.click(3); time.sleep(.2 * G)
def square(): mc.click(); time.sleep(.45 * G)                    # a swing turns the body the way the head looks
def rest(): mc.cmd(f'gamemode creative {NICK}', f'item replace entity {NICK} armor.chest with air', f'effect clear {NICK}')
T = {}
def t(f): T[f.__name__] = f; return f

@t
def run():
    """From behind, over the ridge, with the whole glass HUD."""
    wear(**HERO); hold('netherite_sword'); hud(1); mc.cmd('time set 2000'); place(E1, -90, 0); dist(4.6); mc.remote(f'cam {-90} 8', wait=1)
    mc.down('ctrl', 'w') if not SCOUT else None; time.sleep(.25 * G if not SCOUT else 0); take('run', 2.0, yaw_rate=lambda t: 7, events=[(.7, lambda: mc.tap('space', .06)), (1.35, lambda: mc.tap('space', .06))]); mc.up('w', 'ctrl')
@t
def stand():
    """On the cliff over the forest, the camera goes round him, the whole glass HUD on."""
    wear(**HERO); hold('netherite_sword'); hud(1); mc.cmd('time set 2000'); place(E1, -90, 0); dist(4.8); square(); mc.remote('cam -118 9', wait=1); take('stand', 1.5, yaw_rate=lambda t: 22, events=[(.55, mc.click)])
@t
def quiet():
    """Waits until the game's notice about the chat is gone from the corner."""
    time.sleep(0 if SCOUT else 170)
@t
def fly():
    """Elytra over the peaks, the trail behind."""
    wear(**HERO); mc.cmd(f'item replace entity {NICK} armor.chest with minecraft:elytra', 'time set 23400'); hold('firework_rocket[fireworks={flight_duration:3}]'); hud(0); place(SAD, -90, 12); up(SAD, 62, -90, 12); dist(6)
    mc.remote('cam -90 14', wait=.1); soar()
    take('fly', 1.9, yaw_rate=lambda t: -9, pitch_rate=lambda t: -3); rest()
@t
def panel():
    """The module panel over the world: tiles, a switch, another tab."""
    mc.remote('eyes'); hud(1); mc.cmd('time set 2000'); place(E1, -90, 4); mc.remote('mods', wait=2.5 if SCOUT else .5 * G); take('panel', 2.6, events=[(.2, lambda: mc.glide(540, 900, .35)), (.8, lambda: mc.wheel(-3)), (1.3, lambda: mc.wheel(-3)), (1.8, lambda: mc.wheel(-3))]); mc.remote('close')
@t
def forge():
    mc.remote('eyes'); hold('netherite_sword'); place(E1, -90, 4); mc.remote('forge sword', wait=3 if SCOUT else .8 * G); take('forge', 1.8, events=[(.1, lambda: mc.glide(564, 1050, .16)), (.3, mc.click), (.6, lambda: mc.glide(690, 1050, .14)), (.78, mc.click), (1.1, lambda: mc.glide(435, 1135, .16)), (1.3, mc.click)]); mc.remote('close')
SKY = dict(sky_blackhole=(27, -5), sky_ringworld=(-112, -4), sky_galaxy=(-60, -4), sky_retro=(2, -2), sky_aurora=(182, -4), sky_moonrise=(-72, -3))
@t
def skies():
    """He stands before every sky, the camera behind him."""
    hub(13800); wear(**HERO); hold('netherite_sword'); hud(0); dist(5.6)
    for s in os.environ.get('SKIES', ' '.join(SKY)).split():
        y, p = SKY[s]; mc.cmd(f'tp {NICK} {HUB[0] + .5} {HUB[1]} {HUB[2] + .5} {y} 0'); square(); mc.remote('on sky', f'set sky sky {s}', f'cam {y - 4} {p}', wait=1 if G > 1 else .8); take(s, .75, yaw_rate=lambda t: 8)
    mc.remote('off sky')
@t
def tnt():
    hub(13100); mc.remote('eyes', 'on tnttimer'); hud(0); hold(None); place((HUB[0] - 1.5, HUB[1], HUB[2] + .5), -90, 6)
    for z, f in ((-2.5, 34), (0, 46), (2.6, 58), (1.2, 72)): mc.cmd(f'summon tnt {HUB[0] + 3.5 - abs(z) * .3} {HUB[1]} {HUB[2] + .5 + z} {{fuse:{f}s}}', wait=.02)
    take('tnt', 2.4)
@t
def ping():
    mc.remote('eyes', 'on pings'); hud(1); mc.cmd('time set 2000'); place(E1, -90, 9); take('ping', 2.2, events=[(.25, lambda: mc.remote('ping here', wait=0)), (.8, lambda: mc.rel(900, 60)), (1.2, lambda: mc.remote('ping loot', wait=0)), (1.6, lambda: mc.rel(-1500, 0))])
@t
def enter():
    hub(12700); wear(**HERO); hold('netherite_sword'); hud(0); mc.remote('on entrance'); square(); dist(6); mc.remote('cam 90 -5', wait=2.5 if G > 1 else .4)
    if not SCOUT: mc.remote('enter 0', wait=0); time.sleep(.35 * G - 2.4)
    take('enter', 1.7)
@t
def dance():
    hub(13000); wear(**{**HERO, 'sword': ''}); hold(None); hud(0); dist(5); mc.remote('cam 84 -3', wait=1); mc.remote('emote breakdance', wait=.1); take('dance', 2.4, yaw_rate=lambda t: 5)
# ── Season 1 ──
@t
def s1front():
    hub(13100); wear(**S1); hold('netherite_sword', 'shield'); hud(0); mc.remote('on titles'); square(); dist(5.4); mc.remote('cam 82 -5', wait=2 if G > 1 else .4); take('s1front', 2.6, yaw_rate=lambda t: 13)
@t
def s1back():
    hub(13100); wear(**S1); hold('netherite_sword'); hud(0); square(); dist(5.6); mc.remote('cam -100 -2', wait=2 if G > 1 else .4); take('s1back', 2.2, yaw_rate=lambda t: 9, events=[(.8, lambda: mc.tap('space', .06))])
@t
def s1fly():
    wear(**S1); mc.cmd('time set 13000', f'item replace entity {NICK} armor.chest with minecraft:elytra'); hold('firework_rocket[fireworks={flight_duration:3}]'); hud(0); place(ST2, 0, 8); up(ST2, 48, 0, 8); dist(7); mc.remote('cam 150 -2', wait=.1); soar(); take('s1fly', 1.9, yaw_rate=lambda t: 22); rest()
@t
def s1hold():
    """The season's things in the hand, close."""
    hub(13100); wear(**S1); hud(0); dist(2.7)
    for k, it, off, y in (('sword', 'netherite_sword', None, 52), ('axe', 'netherite_axe', None, 52), ('trident', 'trident', None, 52), ('shield', 'netherite_sword', 'shield', 118)):
        hold(it, off); square(); mc.remote(f'cam {y} -2', wait=1 if G > 1 else .6); take(f's1-{k}', .8, yaw_rate=lambda t: 14, events=[(.25, mc.click)] if k != 'shield' else [])
@t
def menus():
    """The game's menu, the pause menu, the servers, the HUD editor."""
    place(E1, -90, 4); mc.remote('eyes'); hud(1); mc.cmd('time set 2000')
    for n, d in (('menu', 1.8),): mc.remote(n, wait=3 if SCOUT else 1.2 * G); take(n, d, events=[(.1, lambda: mc.glide(560, 1010, .4))]); mc.remote('close', wait=1)
@t
def s1enter():
    hub(12800); wear(**S1); hold('netherite_sword'); hud(0); mc.remote('on entrance'); square(); dist(6.4); mc.remote('cam 90 -6', wait=2 if G > 1 else .4)
    if not SCOUT: mc.remote(f'enter {os.environ.get("S1ENTER", "12")}', wait=0); time.sleep(.35 * G - 2.4)
    take('s1enter', 2.4)
@t
def s1emote():
    hub(13100); wear(**{**S1, 'sword': ''}); hold(None); hud(0); dist(5.2); mc.remote('cam 76 -3', wait=1); mc.remote('emote s1forging', wait=.1); take('s1emote', 2.4, yaw_rate=lambda t: 8)
@t
def look():
    """Scouting: what the places look like."""
    mc.remote('eyes'); hud(0); mc.cmd('time set 2000')
    for n, p in dict(E1=E1, W2=(900.5, 151, -499.5), ST2=ST2, STAGE=(433.5, 102, 372.5)).items():
        for i, y in enumerate((-90, 0, 90, 180)): place(p, y, 10); take(f'{n}{y}', .1)
names = [a for a in sys.argv[1:] if a in T] or ([] if sys.argv[1:] == ['-'] else list(T)); time.sleep(12 if G > 1 else 6)
mc.cmd('gamerule advance_time false', 'gamerule advance_weather false', 'gamerule spawn_mobs false', 'gamerule mob_drops false', 'gamerule fall_damage false', 'weather clear', 'difficulty easy', f'gamemode creative {NICK}', 'time set 2000', f'advancement grant {NICK} everything', f'clear {NICK}', f'effect clear {NICK}', 'gamerule block_drops false', 'kill @e[type=item]'); time.sleep(6)
for n in names:
    try: T[n]()
    except Exception as e: say('!!', n, e)
say('all takes done')
