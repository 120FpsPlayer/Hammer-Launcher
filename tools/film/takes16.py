"""The takes of TikTok #16 („WEJŚCIE Z EFEKTEM”) on the slowed clock:   CLOCK=0.05 ./session16.sh takes16.py <take> [<take> …] | all
The player stands on the hub (gen_pack16.py) and looks east, the gate and the setting sun are behind them; the camera is
Hammer Client's Freelook in front of them. yaw 0 = straight in front, + = from the player's left; pitch + = from above."""
import os, sys, time
from PIL import Image
from mc16 import FILM, MC, NICK, RAW
P = os.path.join(FILM, 'work', 'probe'); os.makedirs(P, exist_ok=True); os.makedirs(RAW, exist_ok=True)
HUB = (608, 272, -392)
FIT = {
    'plain': {}, 'storm': dict(wings='dragon', shirt='leather', pants='rippedjeans', shoes='boots'),
    'wizard': dict(wings='galaxy', shirt='wizardrobe', pants='wizardpants', hat='wizard'),
    'suit': dict(shirt='suit', pants='suitpants', neck='bowtie', hat='tophat', shoes='goldshoes'),
    'party': dict(shirt='hawaiian', pants='shorts', hat='partyhat', shoes='flipflops', face='sunglasses'),
    'knight': dict(shirt='knightarmor', pants='knightlegs', shoes='knightboots', hat='knighthelm', hands='knightgauntlets'),
    'space': dict(shirt='spacesuit', pants='spacepants', hat='astronaut', back='jetpack', shoes='rocketboots'),
    'ninja': dict(shirt='samuraiarmor', pants='hakama', shoes='samuraisandals', face='ninjamask', back='katana'),
    'angel': dict(wings='angel', halo='halo', shirt='varsity', pants='jeans', shoes='sneakers'),
    'kimono': dict(shirt='kimono', pants='hakama', shoes='samuraisandals', hat='strawhat'),
    'ice': dict(wings='icewings', shirt='puffer', pants='joggers', hat='ushanka', neck='scarf', shoes='boots'),
    'fire': dict(wings='phoenix', shirt='racing', pants='racingpants', hat='devilhorns', shoes='sneakers'),
    'cyber': dict(shirt='cybersuit', pants='cyberpants', shoes='cyberboots', face='cybervisor', hands='cybergauntlets', wings='mech'),
}
# take: (outfit, entrance or None, seconds, distance, yaw, pitch, yaw °/s, pitch °/s, time of day)
TAKES = {
    'plain': ('plain', None, 1.7, 5.8, 0, -5, 0, 0, 12700),
    'bolt': ('storm', 0, 2.2, 5.8, 0, -5, 0, 0, 12700),
    'portal': ('wizard', 1, 3.2, 6.0, -12, -4, 8, 0, 13100),
    'fireworks': ('suit', 2, 3.2, 7.4, 10, -8, -7, 0, 13300),
    'confetti': ('party', 3, 2.6, 5.8, -8, -5, 7, 0, 12500),
    'hammer': ('knight', 4, 2.4, 7.0, 14, -7, -8, 0, 12800),
    'meteor': ('space', 5, 2.4, 7.0, -14, -8, 7, 0, 13400),
    'smoke': ('ninja', 6, 2.4, 5.4, 8, -4, -8, 0, 12900),
    'beam': ('angel', 7, 2.8, 6.4, 0, -7, 4, 0, 12700),
    'blossom': ('kimono', 8, 2.8, 5.8, -10, -4, 8, 0, 12600),
    'ice': ('ice', 9, 2.6, 5.8, 10, -4, -7, 0, 13500),
    'fire': ('fire', 10, 2.8, 6.2, -6, -6, 7, 0, 13300),
    'glitch': ('cyber', 11, 2.6, 5.6, 6, -4, -7, 0, 13500),
}
names = list(TAKES) if sys.argv[1:] == ['all'] else sys.argv[1:]
mc = MC(); say = lambda *a: print(time.strftime('%T'), *a, flush=True)
st = {}


def setup():
    time.sleep(12 if mc.slow > 1 else 6)
    mc.cmd('gamerule advance_time false', 'gamerule advance_weather false', 'gamerule spawn_mobs false', 'gamerule fire_spread_radius_around_player 0', 'gamerule mob_drops false', 'weather clear', f'gamemode creative {NICK}')
    mc.cmd(f'tp {NICK} {HUB[0] + .5} {HUB[1]} {HUB[2] + .5} -90 0'); time.sleep(14 if mc.slow > 1 else 4)
    mc.cmd(f'execute positioned {HUB[0]} {HUB[1]} {HUB[2]} run function film:hub', f'clear {NICK}', f'tp {NICK} {HUB[0] + .5} {HUB[1]} {HUB[2] + .5} -90 0'); time.sleep(8)


def chk(name):
    f = f'{P}/chk-{name}.png'; mc.shot(f); Image.open(f).convert('RGB').resize((270, 510)).save(f[:-3] + 'jpg', quality=88); os.remove(f)


def ready(fit, dist, yaw, pitch, tod):
    if st.get('tod') != tod: mc.cmd(f'time set {tod}'); st['tod'] = tod
    if st.get('dist') != dist: mc.cmd(f'attribute {NICK} minecraft:camera_distance base set {dist}'); st['dist'] = dist
    if st.get('fit') != fit: mc.look(**FIT[fit]); st['fit'] = fit
    mc.remote(f'cam {90 + yaw} {pitch}', wait=2.5 if mc.slow > 1 else .4)


TITLE_IDS = ['title_pvpking', 'title_legend', 'title_ninja', 'title_boss', 'title_dragonslayer', 'title_speedrunner', 'title_millionaire', 'title_nightowl']


def raw_take(name, dur, before=0.0, **k):
    if before: time.sleep(before)
    mc.record(name); mc.play(dur, **k); mc.stop(); open(f'{RAW}/{name}.done', 'w').close(); say('take', name)


def flight():
    """The camera of the entrance itself: out of the eyes, round the player, back in – the strike on the way."""
    mc.cmd('execute positioned 760 272 -392 run fill ~-11 ~-2 ~-9 ~11 ~20 ~23 air')      # #17's arcade stands on the horizon
    mc.cmd('time set 12700', f'attribute {NICK} minecraft:camera_distance base set 4'); st['tod'] = 12700; st['dist'] = 4
    mc.look(title='title_legend', **FIT['storm']); st['fit'] = None
    mc.remote('eyes', wait=2); mc.cmd(f'tp {NICK} {HUB[0] + .5} {HUB[1]} {HUB[2] + .5} -90 0', f'item replace entity {NICK} weapon.mainhand with minecraft:netherite_sword'); time.sleep(5)
    mc.remote('enter 0', wait=0); time.sleep(.35 * mc.slow - 3.4); raw_take('flight', 4.0)
    mc.cmd(f'clear {NICK}'); time.sleep(2)


def titles():
    """One picture, eight titles."""
    mc.cmd('time set 12900', f'attribute {NICK} minecraft:camera_distance base set 3.6'); st['tod'] = 12900; st['dist'] = 3.6
    mc.remote('cam 90 -2', wait=3)
    for t in TITLE_IDS:
        mc.look(title=t, **FIT['cyber']); st['fit'] = None; time.sleep(3.5); raw_take(t, .42)


def crew():
    """Three players of the stand-in website come in at once, each with an entrance of their own."""
    import subprocess
    B = [('Ola', 1, dict(wings='fairy', shirt='kimono', pants='hakama', title='title_legend')), ('Kumpel', 10, dict(wings='phoenix', shirt='racing', pants='racingpants', title='title_boss')),
         ('Kowal_77', 9, dict(wings='icewings', shirt='puffer', pants='joggers', hat='ushanka', title='title_ninja'))]
    subprocess.run(['python3', os.path.join(FILM, 'st.py'), *sum([[n, *[f'{k}={v}' for k, v in w.items()], '--'] for n, _, w in B], [])], check=True)
    p = subprocess.Popen(['python3', os.path.join(FILM, 'bots.py'), '1.21.11', '25607', *[n for n, _, _ in B]], stdout=open(os.path.join(FILM, 'work', 'bots.log'), 'w'), stderr=subprocess.STDOUT)
    time.sleep(12)
    mc.remote('eyes', wait=1)
    mc.cmd(f'gamemode spectator {NICK}', f'gamemode creative @a[name=!{NICK}]', f'tp {NICK} {HUB[0] + 8.5} {HUB[1] + .1} {HUB[2] + .5} 90 -6', 'time set 13000'); st['tod'] = 13000
    for (n, _, _), z in zip(B, (1.7, 0, -1.7)): mc.cmd(f'tp {n} {HUB[0] + (.5 if z else 1.6)} {HUB[1]} {HUB[2] + .5 + z} -90 0')
    time.sleep(3.2 * mc.slow)                             # the website is asked for their looks
    chk('crew')
    mc.record('crew')
    mc.play(3.0, yaw_rate=lambda t: 0, events=[(.10, lambda: mc.remote('name Ola 1', wait=0)), (.42, lambda: mc.remote('name Kowal_77 9', wait=0)), (.72, lambda: mc.remote('name Kumpel 10', wait=0))])
    mc.stop(); open(f'{RAW}/crew.done', 'w').close(); say('take crew'); p.kill(); mc.cmd(f'gamemode creative {NICK}')


setup()
if any(n in TAKES for n in names): mc.tap('f1'); time.sleep(1)
for name in names:
    if name not in TAKES: continue
    fit, k, dur, dist, yaw, pitch, yr, pr, tod = TAKES[name]; t = time.time()
    ready(fit, dist, yaw, pitch, tod)
    if name == 'plain': mc.cmd(f'effect give {NICK} minecraft:invisibility infinite 0 true'); time.sleep(3)
    if k is not None and mc.slow > 1:
        mc.remote(f'enter {k}', wait=0); time.sleep(.35 * mc.slow - 2.4)      # „Wypróbuj” begins 0.35 s later
    mc.record(name)
    ev = [(.75, lambda: mc.cmd(f'effect clear {NICK}', wait=0))] if name == 'plain' else []
    mc.play(dur, yaw_rate=(lambda _: yr) if yr else None, pitch_rate=(lambda _: pr) if pr else None, events=ev)
    mc.stop(); open(f'{RAW}/{name}.done', 'w').close(); say('take', name, f'{time.time() - t:.0f} s', f'{os.path.getsize(f"{RAW}/{name}.mkv") / 1e6:.0f} MB')
    time.sleep(.4 * mc.slow)
if any(n in TAKES for n in names): mc.tap('f1')
if 'flight' in names or names == list(TAKES): flight()
if 'titles' in names or names == list(TAKES): titles()
if 'crew' in names or names == list(TAKES): crew()
say('all takes done')
