"""The game takes of TikTok #14 („ZMIEŃ NIEBO”) – run inside a session (session14.sh) on the slowed clock:

    CLOCK=0.05 SLOW=20 GRAB_FPS=15 VD=14 flock -o <scratch>/mc.lock ./session14.sh "sky=off fx=off fov=70 rd=14 anim=0" takes14.py A
    CLOCK=0.05 SLOW=20 GRAB_FPS=15 VD=14 flock -o <scratch>/mc.lock ./session14.sh "sky=sky_blue fx=meteors_shower,1,aurora_always fov=70 rd=14 anim=0" takes14.py B

A: the hook group at the stone spires (the SAME camera move under the game's own sky and under five skies – only the
   view turns, so every take repeats it exactly), the night and space skies from the saddle (a slow flight forward:
   spectator, the flying speed halved with the wheel), the third-person hero shot under the black hole (= the cover).
B: the day skies, then „Efekty na niebie” over the game's own sky (Niebo switched off in the panel): the meteor shower
   and the aurora at night, the rainbow after a rain by day; the panel itself with three real clicks.
Every sky is picked through the real panel (skies14.pick). After each take a marker <take>.done is written: convq14.sh
(running outside the lock) turns the grabs into 60 fps frames and deletes them. A small picture of every framing goes
to work/probe/chk-<take>.jpg.
"""
import json
import os
import sys
import time
import traceback

from PIL import Image

from mc14 import FILM, MC, RAW
from skies14 import COLS, GEAR, TAB, close, panel_open, pick

P = os.path.join(FILM, 'work', 'probe')
os.makedirs(P, exist_ok=True)
os.makedirs(RAW, exist_ok=True)
mc = MC()
NICK = 'HammerGracz'

SAD = (980.5, 134, -279.5)      # the saddle: snowy peaks to the east, forest hills to the south, a snowy slope north
ST2 = (600.5, 250, -420.5)      # among the stone spires, looking south
W2 = (900.5, 151, -499.5)       # an open view west (the low sun of „Zachód słońca”)
E1 = (720.5, 177, -259.5)       # an open view east („Świt”)
SUMMIT = (608, -392)            # the top block of the stone peak (the player stands there in the hero shot)

state = {'sky': None, 'time': None, 'pos': None}
notes = {}


def log(*a):
    print(time.strftime('%T'), *a, flush=True)


def chk(name):
    f = os.path.join(P, f'chk-{name}.png')
    mc.shot(f)
    im = Image.open(f).convert('RGB')
    px = im.getpixel((540, 250))
    im.resize((270, 480)).save(os.path.join(P, f'chk-{name}.jpg'), quality=88)
    os.remove(f)
    return px


def set_time(t):
    if state['time'] != t:
        mc.cmd(f'time set {t}')
        state['time'] = t
        time.sleep(2.5)


def set_sky(sky):
    if sky is not None and state['sky'] != sky:
        pick(mc, sky)
        state['sky'] = sky


def go(pos, yaw, pitch):
    far = state['pos'] is None or abs(state['pos'][0] - pos[0]) + abs(state['pos'][2] - pos[2]) > 60
    mc.tp(*pos, yaw, pitch, settle=14 if far else 1.6)
    state['pos'] = pos


def take(name, sky, pos, yaw, pitch, dur, tm=12700, dolly=True, yaw_rate=0.0, pitch_rate=0.0, pre=0.5):
    """One take: `dur` game seconds; dolly = fly forward (W held from `pre` game seconds before the recording)."""
    if os.path.exists(os.path.join(FILM, 'work', 'ctl', 'abort')):
        raise SystemExit('aborted')
    try:
        set_time(tm)
        set_sky(sky)
        go(pos, yaw, pitch)
        px = chk(name)
        if dolly:
            mc.down('w')
            mc.wait(pre)
        mc.record(name)
        mc.play(dur, yaw_rate=(lambda t: yaw_rate) if yaw_rate else None, pitch_rate=(lambda t: pitch_rate) if pitch_rate else None)
        mc.stop()
        if dolly:
            mc.up('w')
            state['pos'] = None if dur + pre > 3 else state['pos']
        notes[name] = {'sky': sky, 'pos': pos, 'yaw': yaw, 'pitch': pitch, 'dur': dur, 'time': tm, 'px': px}
        open(os.path.join(RAW, f'{name}.done'), 'w').close()
        log('take', name, sky, 'px', px)
    except Exception:
        mc.up('w')
        log('FAILED', name, traceback.format_exc())


# the camera move of the hook and the switch run (seconds since film frame 12): a slow pan left with a tilt up
HOOK_YAW0, HOOK_YAW_RATE = 26.0, -3.2
HOOK_PITCH0, HOOK_PITCH_RATE = -7.0, -1.3


def hook(name, sky, t0, t1):
    take(name, sky, ST2, HOOK_YAW0 + HOOK_YAW_RATE * t0, HOOK_PITCH0 + HOOK_PITCH_RATE * t0, t1 - t0, tm=6000, dolly=False,
         yaw_rate=HOOK_YAW_RATE, pitch_rate=HOOK_PITCH_RATE)
    notes[name]['t0'] = t0


def start():
    mc.cmd(f'gamemode spectator {NICK}', f'attribute {NICK} minecraft:camera_distance base set 4', 'weather clear')
    time.sleep(4)
    close(mc)
    mc.tap('f1', hold=0.01)
    time.sleep(1.5)
    mc.wheel(-5)                 # spectator: the wheel is the flying speed – half of the usual (about 5 blocks a second)
    time.sleep(0.5)


def session_a():
    start()
    # ── the hook group: the game's own sky first (Niebo is off in this session's settings) ──
    set_time(6000)
    go(ST2, HOOK_YAW0, HOOK_PITCH0)
    time.sleep(10)
    hook('hook-off', None, 0.0, 1.05)
    hook('hook-sky_blackhole', 'sky_blackhole', 0.55, 2.0)
    hook('hook-sky_hellfire', 'sky_hellfire', 1.55, 2.4)
    hook('hook-sky_nebula', 'sky_nebula', 2.05, 2.9)
    hook('hook-sky_toxic', 'sky_toxic', 2.5, 3.4)
    hook('hook-sky_neon', 'sky_neon', 3.0, 3.95)
    # ── the night and space skies ──
    take('sky-sky_hellfire', 'sky_hellfire', ST2, 25, -5, 1.15, yaw_rate=-1.5, pitch_rate=-0.8)
    take('sky-sky_galaxy', 'sky_galaxy', SAD, -44, -9, 1.6, yaw_rate=2.0, pitch_rate=-1.0)
    take('sky-sky_starry', 'sky_starry', SAD, -62, -12, 1.15, yaw_rate=2.0, pitch_rate=-1.0)
    take('sky-sky_aurora', 'sky_aurora', SAD, 182, -15, 1.15, yaw_rate=-2.0, pitch_rate=-0.8)
    take('sky-sky_space', 'sky_space', SAD, -120, -11, 1.1, yaw_rate=2.0, pitch_rate=-0.8)
    take('sky-sky_eclipse', 'sky_eclipse', SAD, -32, -20, 1.1, yaw_rate=2.0, pitch_rate=-0.8)
    take('sky-sky_nebula', 'sky_nebula', SAD, -52, -12, 1.1, yaw_rate=2.0, pitch_rate=-1.0)
    take('sky-sky_bloodmoon', 'sky_bloodmoon', SAD, -82, -8, 1.1, yaw_rate=2.0, pitch_rate=-0.8)
    take('sky-sky_alien', 'sky_alien', SAD, -122, -16, 1.1, yaw_rate=2.0, pitch_rate=-0.8)
    take('sky-sky_amethyst', 'sky_amethyst', SAD, -47, -10, 1.1, yaw_rate=2.0, pitch_rate=-1.0)
    take('sky-sky_neon', 'sky_neon', SAD, 12, -6, 1.1, yaw_rate=-2.0, pitch_rate=-0.6)
    take('sky-sky_retro', 'sky_retro', SAD, 2, -4, 1.1, yaw_rate=-2.0, pitch_rate=-0.5)
    take('sky-sky_toxic', 'sky_toxic', SAD, 31, -10, 0.8, yaw_rate=-1.5, pitch_rate=-0.8)
    take('sky-sky_ocean', 'sky_ocean', SAD, -62, -14, 0.8, yaw_rate=2.0, pitch_rate=-1.0)
    # ── the hero shot (= the cover): the player on the stone peak under the black hole, the camera behind, a slow orbit ──
    try:
        set_time(12700)
        set_sky('sky_blackhole')
        mc.cmd(f'gamemode creative {NICK}', f'attribute {NICK} minecraft:camera_distance base set 14')
        mc.cmd(f'execute positioned {SUMMIT[0]} 300 {SUMMIT[1]} run spreadplayers {SUMMIT[0]} {SUMMIT[1]} 0 1 false {NICK}')
        time.sleep(16)
        mc.cmd(f'execute as {NICK} at @s run tp @s ~ ~ ~ 27 -6.5')
        time.sleep(2)
        mc.tap('f5', hold=0.01)
        time.sleep(2.5)
        px = chk('hero')
        mc.record('hero')
        mc.play(3.7, yaw_rate=lambda t: -3.6, pitch_rate=lambda t: -0.9)
        mc.stop()
        notes['hero'] = {'sky': 'sky_blackhole', 'yaw': 27, 'pitch': -6.5, 'dur': 3.7, 'time': 12700, 'px': px}
        open(os.path.join(RAW, 'hero.done'), 'w').close()
        log('take hero', px)
        chk('hero-end')
    except Exception:
        log('FAILED hero', traceback.format_exc())


def niebo_off():
    """Switches the module „Niebo” off with its switch on the „Świat” page of the panel."""
    close(mc)
    mc.tap('rshift', hold=0.01)
    for _ in range(12):
        time.sleep(0.6)
        if panel_open(mc):
            break
    time.sleep(0.5)
    mc.move_to(*TAB); time.sleep(0.3); mc.click(); time.sleep(0.8)
    mc.move_to(495, 808); time.sleep(0.3); mc.click(); time.sleep(0.8)
    f = os.path.join(P, 'chk-niebo-off.png')
    mc.shot(f)
    Image.open(f).convert('RGB').resize((540, 960)).save(os.path.join(P, 'chk-niebo-off.jpg'), quality=90)
    os.remove(f)
    close(mc)
    state['sky'] = None


def panel_take(name='panel', tiles=None):
    """The real panel: tab „Świat” → „Niebo”; three clicks one beat (29 frames = 0.4833 game s) apart."""
    close(mc)
    mc.tap('rshift', hold=0.01)
    for _ in range(12):
        time.sleep(0.6)
        if panel_open(mc):
            break
    time.sleep(0.5)
    mc.move_to(*TAB); time.sleep(0.3); mc.click(); time.sleep(0.8)
    mc.move_to(*GEAR); time.sleep(0.3); mc.click(); time.sleep(1.0)
    mc.move_to(620, 1120); time.sleep(0.5)
    beat = 29 / 60
    mc.record(name)
    tiles = tiles or [(COLS[3], 863), (COLS[3], 965), (COLS[0], 1067)]      # Galaktyka, Czarna dziura, Zaćmienie
    for k, (x, y) in enumerate(tiles):
        t_click = 0.5 + k * beat
        mc.play(t_click - 0.3)
        mc.glide(x + 14, y + 10, 0.24)
        mc.play(t_click)
        mc.click(hold=0.05)
    mc.play(0.5 + 2 * beat + 0.75)
    mc.stop()
    open(os.path.join(RAW, f'{name}.done'), 'w').close()
    notes[name] = {'clicks': [0.5 + k * beat for k in range(3)], 'tiles': tiles}
    chk(f'{name}-end')
    close(mc)
    state['sky'] = 'sky_eclipse'


def session_b():
    start()
    state['sky'] = 'sky_blue'
    # ── the day skies ──
    take('sky-sky_blue', 'sky_blue', SAD, -62, -10, 1.6, tm=6000, yaw_rate=2.0, pitch_rate=-1.0)
    take('sky-sky_pastel', 'sky_pastel', SAD, -62, -10, 0.8, tm=6000, yaw_rate=2.0, pitch_rate=-1.0)
    take('sky-sky_storm', 'sky_storm', SAD, -62, -12, 0.8, tm=6000, yaw_rate=2.0, pitch_rate=-1.0)
    take('sky-sky_rainbow', 'sky_rainbow', SAD, -88, -22, 0.8, tm=6000, yaw_rate=-1.5, pitch_rate=-0.8)
    take('sky-sky_icy', 'sky_icy', SAD, 182, -15, 0.8, tm=6000, yaw_rate=-2.0, pitch_rate=-0.8)
    take('sky-sky_golden', 'sky_golden', SAD, 68, -6, 0.8, tm=6000, yaw_rate=-1.5, pitch_rate=-0.6)
    take('sky-sky_cherry', 'sky_cherry', SAD, 60, -7, 0.8, tm=6000, yaw_rate=-1.5, pitch_rate=-0.6)
    take('sky-sky_dawn', 'sky_dawn', E1, -90, -5, 0.8, tm=6000, yaw_rate=1.5, pitch_rate=-0.6)
    take('sky-sky_sunset', 'sky_sunset', W2, 90, -4, 1.15, tm=6000, yaw_rate=-1.5, pitch_rate=-0.6)
    # Zaćmienie once more, the camera tilted further up: the corona under the film's headline, not behind it
    take('sky-sky_eclipse', 'sky_eclipse', SAD, -31, -28, 0.8, yaw_rate=1.5, pitch_rate=-0.6)
    # ── the panel (the last sky picked stays: Zaćmienie) ──
    try:
        set_time(12700)
        go(SAD, -32, -18)
        panel_take()
    except Exception:
        log('FAILED panel', traceback.format_exc())
    # ── „Efekty na niebie” over the game's own sky ──
    try:
        niebo_off()
        set_time(18000)
        take('fx-meteors', None, SAD, -60, -36, 4.2, tm=18000, dolly=False, yaw_rate=1.2, pitch_rate=0.0)
        take('fx-aurora', None, SAD, 182, -17, 1.3, tm=18000, dolly=True, yaw_rate=-2.0, pitch_rate=-0.8)
        # the rainbow: a rain, then it stops – the arc fades in over eight game seconds, opposite the afternoon sun
        set_time(9000)
        go(SAD, -90, -19)
        mc.cmd('weather rain')
        time.sleep(9)
        chk('fx-rain')
        mc.cmd('weather clear')
        time.sleep(8)
        mc.wait(6.6)
        take('fx-rainbow', None, SAD, -88, -19, 1.7, tm=9000, dolly=True, yaw_rate=-1.2, pitch_rate=-0.5)
    except Exception:
        log('FAILED fx', traceback.format_exc())


def session_c():
    """Second tries (session B lost its end: an orange evening sky looked like the panel's button to the old check,
    one Esc too many opened the pause menu). This session starts with „Niebo” OFF in the settings."""
    start()
    state['sky'] = None
    # ── „Efekty na niebie” over the game's own sky (no panel needed: the module is off from the start) ──
    try:
        take('fx-meteors', None, SAD, -60, -36, 4.2, tm=18000, dolly=False, yaw_rate=1.2, pitch_rate=0.0)
        take('fx-aurora', None, SAD, 182, -17, 1.3, tm=18000, dolly=True, yaw_rate=-2.0, pitch_rate=-0.8)
        # the rainbow: a rain, then it stops – the arc fades in over eight game seconds, opposite the afternoon sun
        set_time(9000)
        go(SAD, -90, -21)
        mc.cmd('weather rain')
        time.sleep(9)
        chk('fx-rain')
        mc.cmd('weather clear')
        time.sleep(8)
        mc.wait(6.6)
        take('fx-rainbow', None, SAD, -88, -21, 1.7, tm=9000, dolly=True, yaw_rate=-1.2, pitch_rate=-0.5)
    except Exception:
        log('FAILED fx', traceback.format_exc())
    # ── Zachód słońca again, and Zaćmienie with the camera tilted further up (the corona under the film's headline) ──
    take('sky-sky_sunset', 'sky_sunset', W2, 90, -4, 1.15, tm=6000, yaw_rate=-1.5, pitch_rate=-0.6)
    take('sky-sky_eclipse', 'sky_eclipse', SAD, -31, -28, 0.8, yaw_rate=1.5, pitch_rate=-0.6)
    # ── the panel: tiles of the three left columns (the fourth sits under the app's buttons on a phone) ──
    try:
        set_time(12700)
        go(SAD, -32, -18)
        panel_take('panel2', [(COLS[1], 863), (COLS[2], 965), (COLS[0], 965)])   # Zachód słońca, Kosmos, Zorza polarna
    except Exception:
        log('FAILED panel2', traceback.format_exc())


def session_d():
    """The night effects once more with the game's clouds switched off (options.txt renderClouds false): at night the
    cloud layer is a dark shape in front of the aurora and the meteors."""
    start()
    state['sky'] = None
    set_time(18000)
    go(SAD, 182, -19)
    time.sleep(30)                 # the loading overlay fades on the slowed clock
    take('fx-aurora2', None, SAD, 182, -19, 1.3, tm=18000, dolly=True, yaw_rate=-2.0, pitch_rate=-0.8)
    take('fx-meteors2', None, SAD, -60, -36, 5.0, tm=18000, dolly=False, yaw_rate=1.2, pitch_rate=0.0)
    # the panel once more (the first copy's note line was blurred a few pixels too wide)
    try:
        set_time(12700)
        set_sky('sky_eclipse')
        go(SAD, -32, -18)
        panel_take('panel3', [(COLS[1], 863), (COLS[2], 965), (COLS[0], 965)])   # Zachód słońca, Kosmos, Zorza polarna
    except Exception:
        log('FAILED panel3', traceback.format_exc())


EXTRA = []

if __name__ == '__main__':
    which = sys.argv[1] if len(sys.argv) > 1 else 'A'
    t0 = time.time()
    try:
        {'A': session_a, 'B': session_b, 'C': session_c, 'D': session_d}[which]()
    finally:
        mc.up('w')
        json.dump(notes, open(os.path.join(FILM, 'work', f'takes14-{which}.json'), 'w'), indent=1)
        log('session', which, 'done in', round(time.time() - t0), 's')
