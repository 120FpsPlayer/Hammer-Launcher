"""The takes of TikTok #17 („KAŻDY KILL = EFEKT”) on the slowed clock, WITHOUT Hammer+ (everything in this film is free):
    PLUS=0 CLOCK=0.05 ./session16.sh takes17.py kills hits trails more moods
kills  – the arcade (gen_pack16.py film:arena0 … 7): one mob, one hit, one „Efekt zabójstwa” each, seen through the player's eyes
hits   – „Efekty trafienia”: a mob that cannot die, one hit per style;  trails – „Ślad miecza”: a swing per style
more   – Energia, Krąg skoku, Siatka, Rozpad;  moods – „Klimaty”: one place, the game's own look and the ten moods"""
import os, sys, time
from PIL import Image
from mc16 import FILM, MC, NICK, RAW
P = os.path.join(FILM, 'work', 'probe'); os.makedirs(P, exist_ok=True); os.makedirs(RAW, exist_ok=True)
AR = (760, 272, -392)
KILLS = [('bolt', 'zombie'), ('cards', 'skeleton'), ('hearts', 'creeper'), ('party', 'witch'), ('soul', 'drowned'), ('shock', 'husk'), ('pixels', 'zombified_piglin'), ('coins', 'pillager')]
HITS = ['hit_stars', 'hit_sparks', 'hit_slashes', 'hit_hearts', 'hit_snow', 'hit_notes', 'hit_zaps', 'hit_pixels']
TRAILS = ['trail_gradient', 'trail_fire', 'trail_ice', 'trail_storm', 'trail_rainbow']
MOODS = ['noir', 'violet', 'inferno', 'sakura', 'winter', 'cyber', 'dream', 'ocean', 'golden', 'cosmos']
mc = MC(); G = mc.slow; say = lambda *a: print(time.strftime('%T'), *a, flush=True); want = sys.argv[1:]


def place(x, y, z, yaw, pitch, settle=3): mc.cmd(f'tp {NICK} {x} {y} {z} {yaw} {pitch}'); time.sleep(settle)
def arena(n, icon):
    # (the floor is laid anew under the hovering player)
    mc.cmd(f'kill @e[type=!player]', f'execute positioned {AR[0]} {AR[1]} {AR[2]} run function film:arena{n}'); time.sleep(2.5)
def mob(kind, extra='Health:1f', z=3.35):
    mc.cmd(f'summon {kind} {AR[0] + .5} {AR[1]} {AR[2] + .5 + z} {{NoAI:1b,Silent:1b,PersistenceRequired:1b,Rotation:[180f,0f],{extra}}}', f'tp @e[type={kind},limit=1] {AR[0] + .5} {AR[1]} {AR[2] + .5 + z} 180 0')
def save(name): mc.stop(); open(f'{RAW}/{name}.done', 'w').close(); say('take', name)
def chk(name):
    f = f'{P}/chk-{name}.png'; mc.shot(f); Image.open(f).convert('RGB').resize((270, 510)).save(f[:-3] + 'jpg', quality=88); os.remove(f)


time.sleep(12 if G > 1 else 6)
mc.cmd('gamerule advance_time false', 'gamerule advance_weather false', 'gamerule spawn_mobs false', 'gamerule mob_drops false', 'gamerule fall_damage false', 'weather clear', 'difficulty easy', f'gamemode creative {NICK}', 'time set 18000',
       f'advancement grant {NICK} everything', f'clear {NICK}', f'item replace entity {NICK} weapon.mainhand with minecraft:netherite_sword')
time.sleep(10)
IN_ARENA = {'kills', 'hits', 'trails'} & set(want)
if IN_ARENA: place(AR[0] + .5, AR[1], AR[2] + .5, 0, 1, 12 if G > 1 else 4)
if IN_ARENA:
    # hovering a hand's breadth over the floor: the game draws no grey sweep in front of the effect then
    for _ in range(3):
        mc.tap('space', .06); time.sleep(.08 * G); mc.tap('space', .06); time.sleep(.3 * G)
        mc.cmd(f'tp {NICK} {AR[0] + .5} {AR[1] + .12} {AR[2] + .5} 0 1', f'data get entity {NICK} abilities.flying'); time.sleep(.2 * G)
        if '1b' in open(os.path.join(FILM, 'live', 'server', 'server.log')).read().rstrip().split('\n')[-1]: break
    say('flying', open(os.path.join(FILM, 'live', 'server', 'server.log')).read().rstrip().split('\n')[-1][-60:])
if 'kills' in want:
    mc.remote('on killfx', 'set killfx kill_amount 1.5', 'on swordtrail', 'set swordtrail trail_style trail_gradient')
    for n, (k, kind) in enumerate(KILLS):
        if n: time.sleep(1.4 * G)                          # the puff of the mob before is gone from the air
        arena(n, k); mc.remote(f'set killfx kill_style kill_{k}'); mob(kind); place(AR[0] + .5, AR[1] + .12, AR[2] + .5, 0, 1, 3.5)
        if n == 0: time.sleep(12 if G > 1 else 5); chk('arena')
        mc.record(f'kill-{k}'); mc.play(1.75, events=[(.22, mc.click)]); save(f'kill-{k}')
    # and the same hit with everything switched off: what the game itself shows
    time.sleep(1.4 * G); mc.remote('off killfx', 'off swordtrail'); arena(8, 'none'); mob('zombie'); time.sleep(3)
    mc.record('kill-plain'); mc.play(1.6, events=[(.22, mc.click)]); save('kill-plain')
if 'hits' in want:
    arena(8, 'none'); mob('zombie', 'attributes:[{id:"minecraft:max_health",base:1024.0},{id:"minecraft:knockback_resistance",base:1.0}],Health:1024f'); time.sleep(3)
    mc.remote('off swordtrail', 'on hitfx', 'set hitfx hit_amount 2.5')
    for s in HITS:
        mc.remote(f'set hitfx hit_style {s}'); time.sleep(.7 * G)
        mc.record(s); mc.play(.85, events=[(.12, mc.click)]); save(s)
    mc.remote('off hitfx')
if 'trails' in want:
    arena(8, 'none'); mc.remote('on swordtrail', 'set swordtrail trail_length 1.0', 'set swordtrail trail_width 1.6')
    for s in TRAILS:
        mc.remote(f'set swordtrail trail_style {s}'); time.sleep(.8 * G)
        mc.record(s); mc.play(.62, events=[(.08, mc.click)]); save(s)
HUB = (608, 272, -392)
VIEW = tuple(float(v) for v in os.environ.get('VIEW', '720.5,175,-259.5,-90,4').split(','))      # x, y, z, the way the player looks
def land():
    """Feet on the ground: out of creative flight, nothing in the hands."""
    mc.remote('off killfx', 'off hitfx', 'off swordtrail'); mc.cmd('kill @e[type=!player]', f'clear {NICK}', f'gamemode survival {NICK}'); time.sleep(.2 * G); mc.cmd(f'gamemode creative {NICK}'); time.sleep(.2 * G)
if 'more' in want:
    land(); mc.cmd(f'attribute {NICK} minecraft:camera_distance base set 5.4', 'time set 12900'); place(HUB[0] + .5, HUB[1], HUB[2] + .5, -90, 0, 25 if G > 1 else 6)
    mc.cmd(f'execute positioned {HUB[0]} {HUB[1]} {HUB[2]} run function film:hub', f'tp {NICK} {HUB[0] + .5} {HUB[1]} {HUB[2] + .5} -90 0'); time.sleep(.3 * G)
    mc.remote('cam 84 6'); mc.remote('on aura', 'set aura aura_style aura_circle', 'set aura aura_amount 2'); time.sleep(1.4 * G); chk('aura')
    mc.record('aura'); mc.play(.9, yaw_rate=lambda t: 16); save('aura'); mc.remote('off aura'); time.sleep(1.2 * G)
    mc.remote('cam 98 10', 'on jumpring', 'set jumpring ring_style ring_runes', 'set jumpring ring_size 2'); time.sleep(.5 * G)
    mc.record('jumpring'); mc.play(1.0, yaw_rate=lambda t: -14, events=[(.12, lambda: mc.tap('space', .08))]); save('jumpring'); time.sleep(.6 * G); mc.remote('off jumpring')
    mc.cmd('time set 18000', f'attribute {NICK} minecraft:camera_distance base set 7'); mc.remote('cam 80 24', 'on neongrid'); time.sleep(1.2 * G); chk('grid')
    mc.record('neongrid'); mc.play(.95, yaw_rate=lambda t: 18); save('neongrid'); mc.remote('off neongrid')
if 'moods' in want:
    land(); mc.cmd(f'attribute {NICK} minecraft:camera_distance base set 5.5'); place(*VIEW, 30 if G > 1 else 12)
    mc.cmd('time set 5000'); mc.remote(f'cam {VIEW[3]} 6'); time.sleep(1.0 * G); chk('mood-off')
    mc.record('mood-off'); mc.play(.8, yaw_rate=lambda t: 9); save('mood-off')
    for i, m in enumerate(MOODS):
        mc.remote(f'mood {i}', f'cam {VIEW[3]} 6'); time.sleep(1.3 * G)
        mc.record(f'mood-{m}'); mc.play(.8, yaw_rate=lambda t: 9); save(f'mood-{m}')
    mc.remote('mood -1')
say('all takes done')
