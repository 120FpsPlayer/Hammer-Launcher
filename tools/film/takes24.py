"""The game takes of TikToks #24 (the emotes), #25 (replays) and #26 (the elytra, the boat, the horse), Minecraft 1.21.11 + Hammer Client 3.0.6:
    CFGPY=cfg22.py CLOCK=0.05 ./session16.sh takes24.py <take> … | all        SCOUT=1 CLOCK=1 …: only a picture of every place → work/probe/chk-*.jpg
Blender's renders beside it: pkill -STOP -f shots24.py before, pkill -CONT -f shots24.py after."""
import json, os, subprocess, sys
NAMES = [a for a in sys.argv[1:] if a != 'all']; sys.argv = sys.argv[:1] + ['-']              # (takes22 runs nothing of its own)
import builtins
import takes22 as B
from takes22 import *
RUN = T['run']; T.clear(); T['run'] = RUN; WATER = tuple(json.loads(os.environ.get('WATER', '[1296.5, 62.6, -800.5, -90]'))); FIELD = tuple(json.loads(os.environ.get('FIELD', '[1120.5, 150, -235.5, -90]')))
RIDER = dict(shirt='streetjacket', pants='streetcargo', shoes='highkicks', hat='headphones', wings='', pet='', cape='', trail='')
STAR = dict(shirt='hoodie', pants='jeans', shoes='highkicks', hat='headphones', wings='', pet='', cape='', trail='')
def tk(f): T[f.__name__] = f; return f
def clean(): mc.cmd('kill @e[type=oak_boat]', 'kill @e[type=horse]', 'kill @e[type=item]')
# ── #26: the boat ──
BOATS = dict(duck=(1.7, 205, 9, -12), shark=(1.5, 213, 4, -12), pirate=(1.5, 215, 8, 10), flamingo=(1.3, 150, 10, -10), rocket=(1.4, 190, 6, 16), icedragon=(1.5, 40, 4, -14), drakkar=(1.2, 210, 9, 10))
@tk
def boats():
    x, y, z, yaw = WATER; hud(0); hold(None); dist(6); mc.remote('off sky', wait=.3); mc.cmd('time set 1500')
    for n in os.environ.get('ONLY', ' '.join(BOATS)).split():
        d, cy, cp, rate = BOATS[n]; yaw = float(os.environ.get('YAW_' + n, yaw)); clean(); wear(**RIDER, boat=f'boat_{n}'); place((x, y + 1, z), yaw, 0, settle=None); mc.cmd(f'summon oak_boat {x} {y + .4} {z} {{Tags:["b"],Rotation:[{yaw}f,0f]}}', f'ride {NICK} mount @e[tag=b,limit=1]'); mc.remote(f'cam {yaw + cy} {cp}', wait=1.5 if G > 1 else .6)
        mc.down('w'); time.sleep((.9 if not SCOUT else .8) * G); take(f'b_{n}', d, yaw_rate=lambda t: rate); mc.up('w'); mc.cmd(f'ride {NICK} dismount')
    clean()
# ── the horse ──
@tk
def field():
    """A riding track of our own over the cherry grove: a meadow in the air between blossoming trees."""
    x, y, z, yaw = FIELD; X, Y, Z = int(x), int(y) - 1, int(z); mc.cmd(f'tp {NICK} {X + 40} {Y + 12} {Z}'); time.sleep(10)
    mc.cmd(f'forceload add {X - 20} {Z - 20} {X + 110} {Z + 20}', wait=3); mc.cmd(f'fill {X - 12} {Y - 2} {Z - 12} {X + 108} {Y - 1} {Z + 12} dirt', f'fill {X - 12} {Y} {Z - 12} {X + 108} {Y} {Z + 12} grass_block', f'fill {X - 12} {Y + 1} {Z - 12} {X + 108} {Y + 14} {Z + 12} air', wait=1)
    import random; r = random.Random(4)
    for i in range(-8, 108, 8):
        for s_ in (-1, 1): mc.cmd(f'place feature minecraft:cherry {X + i + r.randint(-1, 1)} {Y + 1} {Z + s_ * r.randint(8, 10)}', wait=.12)
    for _ in range(150): mc.cmd(f'setblock {X + r.randint(-10, 106)} {Y + 1} {Z + r.randint(-11, 11)} ' + r.choice(['pink_petals[flower_amount=4]', 'pink_petals[flower_amount=2]', 'short_grass', 'short_grass', 'oxeye_daisy']) + ' keep', wait=.03)
    mc.cmd(f'fill {X - 12} {Y + 1} {Z - 3} {X + 108} {Y + 1} {Z + 3} air replace cherry_log', f'forceload remove all')
HORSES = dict(pegasus=(1.9, 62, 6, -14, 1), dragon=(1.6, -50, 5, 16, 3), knight=(1.3, 205, 7, 12, 5), neon=(1.3, 120, 4, -14, 6), royal=(1.1, 40, 6, 14, 0), sakura=(1.2, 210, 8, -12, 2))
@tk
def horses():
    x, y, z, yaw = FIELD; hud(0); hold(None); dist(5.5); mc.remote('off sky', wait=.3)
    for n in os.environ.get('ONLY', ' '.join(HORSES)).split():
        d, cy, cp, rate, v = HORSES[n]; clean(); mc.cmd('time set ' + ('13600' if n == 'neon' else '1500')); mc.remote(*(('on sky', 'set sky sky sky_retro') if n == 'neon' else ('off sky',)), wait=.3); wear(**RIDER, horse=f'horse_{n}'); place((x, y, z), yaw, 0)
        mc.cmd(f'summon horse {x} {y} {z} {{Tame:1b,Tags:["h"],Variant:{v},Rotation:[{yaw}f,0f],equipment:{{saddle:{{id:"minecraft:saddle",count:1}}}},attributes:[{{id:"minecraft:movement_speed",base:0.24}},{{id:"minecraft:jump_strength",base:0.8}}]}}', f'ride {NICK} mount @e[tag=h,limit=1]'); mc.remote(f'cam {yaw + cy} {cp}', wait=1.5 if G > 1 else .6)
        mc.down('w'); time.sleep(.5 * G); take(f'h_{n}', d, yaw_rate=lambda t: rate, events=[(.35, lambda: mc.tap('space', .5))] if n == 'pegasus' else []); mc.up('w'); mc.cmd(f'ride {NICK} dismount')
    clean()
# ── the elytra ──
ELYTRA = dict(hussar=(1.8, 1800, -90, 50, -14), butterfly=(1.3, 2600, -60, 56, 16), galaxy=(1.3, 11800, -120, 54, -16), dragon=(1.3, 12500, -90, 48, 16), fire=(1.3, 12700, -60, 56, -14), mech=(1.1, 6000, -90, 52, 14))
@tk
def wingsuits():
    for n in os.environ.get('ONLY', ' '.join(ELYTRA)).split():
        d, tod, yw, cp, rate = ELYTRA[n]; wear(**RIDER, elytra=f'elytra_{n}'); mc.cmd(f'item replace entity {NICK} armor.chest with minecraft:elytra', f'time set {tod}'); hold('firework_rocket[fireworks={flight_duration:3}]'); hud(0); place(SAD, yw, 12); up(SAD, 62, yw, 12); dist(5); mc.remote(f'cam {yw} {cp}', wait=.1); soar(); take(f'e_{n}', d, yaw_rate=lambda t: rate, pitch_rate=lambda t: -4); rest()
@tk
def rods():
    """The rod in his hand, a cast over the water."""
    x, y, z, yaw = json.loads(os.environ.get('SHORE', '[1296.5, 64, -800.5, 0]')); hud(0); mc.cmd('time set 12300'); place((x, y + 3, z), yaw, 8); X, Y, Z = int(x), int(y) - 1, int(z); mc.cmd(f'fill {X - 1} {Y + 1} {Z - 9} {X + 1} {Y + 2} {Z + 1} air', f'fill {X - 1} {Y} {Z - 9} {X + 1} {Y} {Z + 1} spruce_planks', f'fill {X - 1} {Y - 3} {Z - 5} {X - 1} {Y + 1} {Z - 5} spruce_fence', f'fill {X + 1} {Y - 3} {Z - 5} {X + 1} {Y + 1} {Z - 5} spruce_fence', f'setblock {X - 1} {Y + 2} {Z - 5} lantern', f'setblock {X + 1} {Y + 2} {Z - 5} lantern'); place((x, y, z), yaw, 8); dist(3.6)
    for n, cy in (('dragon', 148), ('sakura', -148)): wear(**RIDER, rod=f'rod_{n}'); hold('fishing_rod'); square(); mc.remote(f'cam {yaw + cy} 4', wait=1.5 if G > 1 else .6); take(f'r_{n}', 1.5, yaw_rate=lambda t: 10 if cy > 0 else -10, events=[(.3, lambda: mc.click(3))]); mc.click(3)
# ── #24: the emotes ──
EMOTES = dict(guitar=(3.4, 'sky_retro', 78, 4.4, 5), trumpet=(3.2, 'sky_moonrise', 104, 4, -6), drums=(3.4, 'sky_violet', 84, 4.8, 5), dj=(3.0, 'sky_cyber', 92, 4.8, -5), breakdance=(2.6, 'sky_galaxy', 84, 4.4, 6), boom=(2.8, 'sky_retro', 90, 6.4, 0), magic=(3.0, 'sky_aurora', 98, 6, -6), hero=(2.4, 'sky_comet', 84, 5.4, 6), rich=(2.6, 'sky_violet', 96, 5.4, -5), trophy=(2.6, 'sky_moonrise', 84, 5.4, 5), backflip=(2.0, 'sky_galaxy', 76, 6, 4), meditate=(2.6, 'sky_aurora', 90, 5.4, 4), robot=(2.0, 'sky_cyber', 96, 5, -4), cheer=(2.4, 'sky_retro', 90, 5.6, 4))
@tk
def quiet():
    """The game's notice about the chat leaves the corner (five of its seconds)."""
    for _ in range(3): mc.glide(540, 1022, .04); mc.click(); time.sleep(2 if SCOUT else 6)   # (whoever died at the end of the session before gets up)
    mc.cmd(f'gamemode creative {NICK}'); time.sleep(0 if SCOUT else 110); chk('quiet')
@tk
def emotes():
    hub(14200); wear(**STAR); hold(None); hud(0); mc.remote('on sky', wait=.5)
    for n in os.environ.get('EMO', ' '.join(EMOTES)).split():
        d, sky, y, far, rate = EMOTES[n]; dist(far * .9); mc.cmd(f'tp {NICK} {HUB[0] + .5} {HUB[1]} {HUB[2] + .5} -90 0'); mc.remote(f'set sky sky {sky}', f'cam {y} -4', wait=1.2 if G > 1 else .6); square(); mc.remote(f'emote {n}', wait=.1 if G > 1 else 1.4); take(f'g_{n}', d, yaw_rate=lambda t: rate); time.sleep(.3 * G); mc.tap('space', .05); time.sleep(.5 * G)
    mc.remote('off sky')
CREW = [('Ola', dict(wings='', shirt='kimono', pants='hakama', hat='')), ('Kumpel', dict(shirt='racing', pants='racingpants')), ('Kowal_77', dict(shirt='puffer', pants='joggers', hat='ushanka')), ('Pixel', dict(shirt='streetjacket', pants='jeans'))]
@tk
def crews():
    """Five players with Hammer Client: the band, the camp fire."""
    subprocess.run(['python3', os.path.join(FILM, 'st.py'), *sum([[n, *[f'{k}={v}' for k, v in w.items()], '--'] for n, w in CREW], [])], check=True)
    p = subprocess.Popen(['python3', os.path.join(FILM, 'bots.py'), '1.21.11', '25607', *[n for n, _ in CREW]], stdout=open(os.path.join(FILM, 'work', 'bots.log'), 'w'), stderr=subprocess.STDOUT); hub(14400); wear(**STAR); hold(None); hud(0); mc.remote('on sky', 'off nametags', wait=.5); time.sleep(8)
    X, Y, Z = HUB[0] + .5, HUB[1], HUB[2] + .5; mc.cmd(f'gamemode creative @a[name=!{NICK}]', 'team add film', 'team modify film nametagVisibility never', 'team join film @a'); open(os.path.join(FILM, 'mock16', 'quiet'), 'w').close()
    import math
    def ring(r, face=True):
        for n, g in zip([NICK] + [n for n, _ in CREW], (180, 128, 232, 78, 282)): a = math.radians(g); x, z = X + r * math.cos(a), Z + r * math.sin(a); mc.cmd(f'tp {n} {x:.2f} {Y} {z:.2f} facing {X} {Y + 1.6} {Z}')
    time.sleep(2.6 * G if G > 1 else 6)
    for n, r, d, sky, y, far in (('teamband', 2.3, 5.4, 'sky_retro', 79, 8.4), ('teamcamp', 2.0, 3.6, 'sky_galaxy', 81, 7.2)):
        ring(r); dist(far); mc.remote(f'set sky sky {sky}', f'cam {y} 9', wait=1.5); mc.remote(f'crew {n} ' + ' '.join(n_ for n_, _ in CREW), wait=.3 * G if G > 1 else 2.2); take(f'g_{n}', d, yaw_rate=lambda t: 4.2); time.sleep(.4 * G); mc.tap('space', .05); time.sleep(.6 * G)
    p.kill(); mc.remote('off sky'); os.remove(os.path.join(FILM, 'mock16', 'quiet'))
# ── #25: the replay ──
FOE = dict(wings='blackwings', shirt='puffer', pants='joggers', hat='knight')
def foe():
    # (whoever died in the fight before would join dead: the server forgets him)
    import hashlib, uuid, glob
    u = str(uuid.UUID(bytes=hashlib.md5(b'OfflinePlayer:Rywal').digest(), version=3)); [os.remove(f) for f in glob.glob(os.path.join(FILM, 'live', 'server', '*', 'playerdata', u + '*'))]
    subprocess.run(['python3', os.path.join(FILM, 'st.py'), 'Rywal', *[f'{k}={v}' for k, v in FOE.items()]], check=True)
    return subprocess.Popen(['python3', os.path.join(FILM, 'bots.py'), '1.21.11', '25607', 'Rywal'], stdout=open(os.path.join(FILM, 'work', 'bots.log'), 'w'), stderr=subprocess.STDOUT)
RIVAL = [None]
def rival(x):
    """The rival joins early: his clothes come from the website some seconds after he does."""
    if RIVAL[0] is not None: return RIVAL[0]
    RIVAL[0] = foe(); hub(13000); X, Y, Z = HUB[0] + .5, HUB[1], HUB[2] + .5; time.sleep(3 if SCOUT else 20); mc.cmd('gamemode creative Rywal', f'tp Rywal {X + x} {Y} {Z} 90 0', f'tp {NICK} {X - 1.2} {Y} {Z} -90 4'); time.sleep(12 if SCOUT else 150); return RIVAL[0]
@tk
def duel():
    """A fight to the last blow – and then the same seconds again, from every side."""
    p = rival(2.6); X, Y, Z = HUB[0] + .5, HUB[1], HUB[2] + .5; wear(**{**HERO, 'wings': 'dragon'}); hold('netherite_sword'); hud(1); mc.remote('on replay', 'on killfx', 'set killfx style lightning', 'on hitfx', 'on swordtrail', 'on sky', 'set sky sky sky_retro', 'eyes', wait=1); time.sleep(6)
    mc.cmd('gamemode survival Rywal', f'gamemode survival {NICK}', f'effect give {NICK} minecraft:resistance infinite 4 true', f'item replace entity Rywal weapon.mainhand with minecraft:iron_sword', f'tp Rywal {X + 2.6} {Y} {Z} 90 0', f'tp {NICK} {X - 1.2} {Y} {Z} -90 4', 'effect give Rywal minecraft:regeneration 2 1 true'); time.sleep(2.2 * G if G > 1 else 5)
    if SCOUT: chk('duel'); mc.tap('f9'); time.sleep(2); chk('replay0'); mc.remote('replay seek 0.95', 'replay speed 0.25', wait=1); chk('replay1'); mc.remote('replay turn 90 0', wait=1); chk('replay2'); mc.tap('esc'); p.kill(); return
    hit = lambda: mc.click(); mc.down('w')
    take('duel', 2.6, events=[(.18, lambda: mc.tap('space', .05)), (.42, hit), (.5, lambda: mc.up('w')), (1.05, lambda: mc.tap('space', .05)), (1.32, hit), (1.36, lambda: mc.cmd('damage Rywal 9 minecraft:generic', wait=0)), (1.80, hit), (1.84, lambda: mc.cmd('damage Rywal 40 minecraft:player_attack by ' + NICK, wait=0))]); time.sleep(.6 * G)
    mc.tap('f9', .1); time.sleep(.5 * G); mc.tap('h', .06); mc.remote('replay speed 0.5', 'replay turn -150 0', 'replay from 1.75', wait=.2); take('replay', 4.7, events=[(.05 * i, lambda: mc.remote('replay turn 3.4 0', wait=0)) for i in range(1, 90)])
    mc.remote('replay speed 0.25', 'replay closer 1.5', 'replay from 0.6', wait=.2); take('replay_near', 3.8, events=[(.05 * i, lambda: mc.remote('replay turn -2.6 0', wait=0)) for i in range(1, 72)])
    mc.tap('esc', .1); p.kill(); RIVAL[0] = None; time.sleep(.5 * G)
@tk
def death():
    """One's own end: the screen has „Obejrzyj powtórkę”."""
    hub(13000); hud(1); mc.remote('eyes', wait=1); mc.cmd('gamerule keep_inventory true', f'gamemode survival {NICK}', f'effect clear {NICK}', f'damage {NICK} 100 minecraft:generic'); time.sleep(1.4 * G if G > 1 else 2); take('death', 1.8, events=[(.3, lambda: mc.glide(540, 1180, .6))]); mc.tap('esc', .05)
@tk
def lost():
    """One's own end as a replay: the rival has the last word."""
    p = rival(1.6); X, Y, Z = HUB[0] + .5, HUB[1], HUB[2] + .5; wear(**{**HERO, 'wings': 'dragon'}); hold('netherite_sword'); hud(1); mc.remote('on replay', 'set killfx style lightning', 'set sky sky sky_retro', 'eyes', wait=1); time.sleep(6)
    mc.cmd('gamerule keep_inventory true', f'gamemode survival {NICK}', f'effect clear {NICK}', 'item replace entity Rywal weapon.mainhand with minecraft:iron_sword', f'tp Rywal {X + 1.6} {Y} {Z} 90 0', f'tp {NICK} {X - 1.2} {Y} {Z} -90 4'); time.sleep(2.4 * G if G > 1 else 5)
    mc.click(); time.sleep(.35 * G); mc.cmd(f'damage {NICK} 11 minecraft:player_attack by Rywal', wait=0); time.sleep(.55 * G); mc.click(); time.sleep(.2 * G); mc.cmd(f'damage {NICK} 60 minecraft:player_attack by Rywal', wait=0); time.sleep(1.9 * G)
    mc.glide(540, 1154, .15); mc.click(); time.sleep(.7 * G); mc.tap('h', .06); mc.remote('replay speed 0.4', 'replay turn 60 0', 'replay from 1.1', wait=.2); take('lost', 3.2, events=[(.05 * i, lambda: mc.remote('replay turn -2 0', wait=0)) for i in range(1, 60)]); mc.tap('esc', .1); time.sleep(.3 * G); mc.tap('esc', .05); p.kill(); RIVAL[0] = None; time.sleep(.5 * G)
@tk
def find():
    """Scouting: where there is water and a field."""
    import re, time as t_
    log = os.path.join(FILM, 'live', 'server', 'server.log')
    for b in ('warm_ocean', 'lukewarm_ocean', 'deep_lukewarm_ocean', 'ocean', 'plains', 'sunflower_plains', 'meadow', 'cherry_grove', 'beach', 'river'): mc.cmd(f'execute positioned 700 64 -300 run locate biome minecraft:{b}', wait=1.5)
    t_.sleep(3); say('\n'.join(l.strip()[-120:] for l in open(log, errors='ignore') if 'nearest' in l))
@tk
def views():
    """Scouting: four sides of every place in PLACES (json)."""
    mc.remote('eyes'); hud(0); mc.cmd('time set 1500')
    for n, p in json.loads(os.environ['PLACES']).items():
        mc.cmd(f'tp {NICK} {p[0]} 200 {p[2]}'); time.sleep(12); mc.cmd(f'execute positioned {p[0]} 0 {p[2]} positioned over motion_blocking_no_leaves run tp {NICK} ~ ~ ~', f'data get entity {NICK} Pos')
        for i, y in enumerate((-90, 0, 90, 180)): mc.cmd(f'execute as {NICK} at @s run tp @s ~ ~ ~ {y} 8'); time.sleep(2); take(f'{n}{y}', .1)
for n in NAMES or [k for k in T if k not in ('find', 'views')]:
    try: T[n]()
    except Exception as e: import traceback; traceback.print_exc(); say('!!', n, e)
say('takes24 done')
