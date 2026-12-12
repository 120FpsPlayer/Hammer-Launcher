"""The game takes of TikTok #10 („MAPA ŚWIATA POD M”), one function per take, in the order they are filmed in ONE
session (the waypoints added by one take are on the list of the next). The game runs with the slowed clock in the
1080×1920 window, GUI scale 2 (./mc10-start.sh 1080 1920 0.04 8 2 film). Times are GAME seconds; mc10.py stretches them
by 25. Every take is a real recording of the real game and the real mod; the pointer is not in the picture (the film
draws it from takes/raw/<take>-mouse.json).

    DISPLAY=:91 python3 mc10-takes.py lost zoom drag ppm list chat mini chunks death
    then ./mc-convert10.sh <take> …          → takes/clips/<take>/%04d.jpg at 60 fps
"""
import json
import math
import os
import subprocess
import sys
import time

from PIL import Image

from mc10 import FILM, MC, smooth

mc = MC()
RAW = os.path.join(FILM, 'takes', 'raw')
PROBE = os.path.join(FILM, 'work', 'probe')
U = 2                                     # GUI scale: one UI unit = 2 pixels
MAP_C = (270 * U, 490 * U)                # the middle of the world map's view (m = 12, top = 50, 516 × 880 units)
HOME = (1046, 545)
LOST = (1200, 92, 150)                    # feet in the forest
state = {'f1': False}


def yaw_to(x0, z0, x1, z1):
    """Minecraft's yaw (0 = south, 90 = west) for looking from (x0, z0) at (x1, z1)."""
    return math.degrees(math.atan2(-(x1 - x0), z1 - z0))


def f1(hidden):
    if state['f1'] != hidden:
        mc.tap('f1', 0.06)
        time.sleep(1.5)
        state['f1'] = hidden


def settle(seconds=6):
    time.sleep(seconds)


def prepare_world():
    mc.cmd('time set 1200')
    mc.cmd('weather clear')
    mc.cmd('gamerule sendCommandFeedback false')


def lost():
    """GDZIE JA JESTEM: under the trees, the HUD hidden (F1), the view looks around, then M opens the world map."""
    mc.cmd('gamemode creative')
    x, y, z = LOST
    mc.cmd(f'tp @s {x}.5 {y} {z}.5 -150 -4')
    f1(True)
    mc.clear_chat()
    settle(60)
    mc.move_to(*MAP_C)
    mc.record('lost')
    mc.play(2.5, yaw_rate=lambda t: 80 * (smooth(t, 0.0, 0.25) - smooth(t, 0.45, 0.65)) - 95 * (smooth(t, 0.55, 0.75) - smooth(t, 1.0, 1.2)),
            pitch_rate=lambda t: -10 * (smooth(t, 0.1, 0.3) - smooth(t, 0.5, 0.7)),
            events=[(1.32, lambda: mc.tap('m', 0.06))])
    mc.stop()


def zoom():
    """The map is open at its first zoom (2): one picture per wheel notch out, the pointer in the middle (the zoom keeps
    the block under the pointer in place) – the film zooms smoothly between these real pictures."""
    mc.move_to(*MAP_C)
    time.sleep(3)
    for k in range(8):
        time.sleep(9)
        mc.shot(os.path.join(RAW, f'zoom-{k}.png'))
        mc.wheel(-1)
    # the cover's still: the middle between the forest and home dragged to the centre, then dragged back
    sx = round(MAP_C[0] + ((HOME[0] + LOST[0]) / 2 - LOST[0]) * 0.82402 * U)
    sy = round(MAP_C[1] + ((HOME[1] + LOST[2]) / 2 - LOST[2]) * 0.82402 * U)
    for a, b in (((sx, sy), MAP_C), (MAP_C, (sx, sy))):
        mc.move_to(*a)
        time.sleep(1)
        mc.press(1)
        time.sleep(0.5)
        for k in range(1, 21):
            mc.move_to(a[0] + (b[0] - a[0]) * k / 20, a[1] + (b[1] - a[1]) * k / 20)
            time.sleep(0.15)
        time.sleep(0.5)
        mc.release(1)
        time.sleep(8)
        if a != MAP_C:
            mc.shot(os.path.join(RAW, 'cover-0.png'))
    c = (LOST[0] + 0.5 + (sx - MAP_C[0]) / (0.82402 * U), LOST[2] + 0.5 + (sy - MAP_C[1]) / (0.82402 * U))
    json.dump({'coverC': c}, open(os.path.join(RAW, 'stills.json'), 'w'))
    mc.move_to(*MAP_C)
    time.sleep(3)
    print('✓ zoom stills, cover still centred on', c)


ZMIN = 0.82402 * U                        # px per block at the widest zoom (WorldMapScreen.minZoom for 516 × 880 units)


def drag():
    """Grab home on the map (at its widest) and pull it to the middle, then three notches in over it."""
    time.sleep(4)
    hx = MAP_C[0] + (HOME[0] - LOST[0]) * ZMIN
    hy = MAP_C[1] + (HOME[1] - LOST[2]) * ZMIN
    mc.move_to(round(hx), round(hy))
    time.sleep(1)
    mc.record('drag')
    mc.play(0.25)
    mc.press(1)
    mc.log.append({'t': mc.now(), 'x': mc.pos[0], 'y': mc.pos[1], 'down': 1})
    mc.glide(540, 900, 1.25)
    mc.release(1)
    mc.log.append({'t': mc.now(), 'x': mc.pos[0], 'y': mc.pos[1], 'up': 1})
    mc.play(mc.now() + 0.2)
    for _ in range(3):
        mc.wheel(1)
        mc.log.append({'t': mc.now(), 'x': mc.pos[0], 'y': mc.pos[1], 'wheel': 1})
        mc.play(mc.now() + 0.12)
    mc.play(mc.now() + 0.6)
    mc.stop()
    time.sleep(3)
    mc.shot(os.path.join(RAW, 'drag-end.png'))
    mc.tap('esc', 0.06)
    time.sleep(4)


def ppm():
    """A right click on the map: a new waypoint on the village („Dodano waypoint „Punkt z mapy 3”””). The player stands
    near the village so it is close to the middle of the map (the film keeps the picture inside the phone's safe area)."""
    mc.cmd('gamemode spectator')
    mc.cmd('tp @s 1110 118 790 0 30')
    mc.clear_chat()
    settle(50)
    mc.tap('m', 0.06)
    time.sleep(8)
    mc.move_to(830, 1500)
    time.sleep(2)
    # the village (1084, 812) at zoom 2: 2 units per block from the player in the middle
    tx = MAP_C[0] + (1084 - 1110) * 2 * U
    ty = MAP_C[1] + (812 - 790) * 2 * U
    mc.shot(os.path.join(RAW, 'ppm-start.png'))
    mc.record('ppm')
    mc.play(0.2)
    mc.glide(tx, ty, 0.55)
    mc.play(mc.now() + 0.15)
    mc.click(3)
    mc.play(mc.now() + 1.7)
    mc.stop()
    mc.shot(os.path.join(RAW, 'ppm-end.png'))
    mc.tap('esc', 0.06)
    time.sleep(4)


def list_():
    """B: the waypoint list – type „Diamenty”, pick a colour, „Dodaj tutaj”; then send it to the chat."""
    mc.cmd('gamemode creative')
    mc.cmd('tp @s 1112 76 760 120 20')
    mc.clear_chat()
    settle(25)
    mc.move_to(700, 1300)
    mc.record('list')
    mc.play(0.2)
    mc.tap('b', 0.06)
    mc.play(mc.now() + 0.45)
    mc.glide(260, 684, 0.35)
    mc.click(1)
    mc.play(mc.now() + 0.12)
    for ch in 'Diamenty':
        subprocess.run(['xdotool', 'type', '--delay', '0', ch], env={**os.environ, 'DISPLAY': ':91'})
        mc.log.append({'t': mc.now(), 'type': ch})
        mc.play(mc.now() + 0.07)
    mc.play(mc.now() + 0.12)
    mc.glide(694, 684, 0.25)
    mc.click(1)
    mc.play(mc.now() + 0.12)
    mc.glide(890, 684, 0.25)
    mc.click(1)
    mc.play(mc.now() + 0.55)
    mc.glide(880, 946, 0.3)
    mc.play(mc.now() + 0.12)
    mc.click(1)
    mc.play(mc.now() + 0.8)
    mc.stop()
    mc.shot(os.path.join(RAW, 'list-end.png'))
    mc.tap('esc', 0.06)
    time.sleep(4)


def find_link(path):
    """Where the underlined aqua coordinates are in a screenshot of the open chat (the last such line)."""
    im = Image.open(path).convert('RGB')
    w, h = im.size
    px = im.load()
    pts = [(x, y) for y in range(h // 2, h) for x in range(0, w // 2, 2) if px[x, y][0] < 110 and px[x, y][1] > 200 and px[x, y][2] > 200]
    if not pts:
        return None
    ymax = max(p[1] for p in pts)
    row = [p for p in pts if p[1] > ymax - 22]
    return (sum(p[0] for p in row) / len(row), sum(p[1] for p in row) / len(row))


def chat():
    """A friend's coordinates in the chat (shared the Hammer way): T, the pointer on them (the tip), a click – a waypoint."""
    mc.cmd('tellraw @a "<Ziomek> [Waypoint] Wioska: 1430, 70, 272"')
    time.sleep(3)
    mc.tap('t', 0.06)
    time.sleep(6)
    mc.move_to(1000, 1500)
    time.sleep(2)
    probe = os.path.join(RAW, 'chat-probe.png')
    mc.shot(probe)
    link = find_link(probe) or (300, 1780)
    print('link at', link)
    mc.record('chat')
    mc.play(0.25)
    mc.glide(link[0] + 30, link[1], 0.5)
    mc.play(mc.now() + 0.55)
    mc.click(1)
    mc.play(mc.now() + 1.2)
    mc.stop()
    mc.shot(os.path.join(RAW, 'chat-end.png'))
    mc.tap('esc', 0.06)
    time.sleep(4)


def mini():
    """Back home: flying from the forest toward the „Dom” marker, the minimap turning with the arrow."""
    mc.cmd('gamemode spectator')
    f1(False)
    x, z = 1135, 385                       # past the forest: grass, the river and the cherry island ahead on the minimap
    yaw = yaw_to(x, z, *HOME)
    mc.cmd(f'tp @s {x}.5 128 {z}.5 {yaw - 25:.1f} 14')
    mc.clear_chat()
    settle(60)
    mc.record('mini')
    mc.play(0.15)
    mc.down('w', 'ctrl')
    mc.play(2.6, yaw_rate=lambda t: 18 * (smooth(t, 0.2, 0.6) - smooth(t, 1.4, 1.8)), pitch_rate=lambda t: 4 * (smooth(t, 0.3, 0.6) - smooth(t, 1.6, 1.9)))
    mc.up('w', 'ctrl')
    mc.stop()


def chunks():
    """At home: the chunk borders on (J here – the key is unbound by default), in the film's colours. Spectator (no hand,
    no hotbar), at the north-west corner of home's chunk looking across it to the far corner: two walls of the grid."""
    mc.cmd('gamemode spectator')
    mc.cmd(f"tp @s {os.environ.get('CHUNKS_AT', '1048.5 121 552.5 -45 34')}")
    mc.clear_chat()
    settle(60)
    mc.record('chunks')
    mc.play(0.5)
    mc.tap('j', 0.06)
    mc.play(2.4, yaw_rate=lambda t: 16 * (smooth(t, 0.8, 1.1) - smooth(t, 2.0, 2.3)))
    mc.stop()
    mc.tap('j', 0.06)                      # the borders off again (the death take must not have them)
    time.sleep(3)


def death():
    """Killed far from home: the death screen, „Odrodź się”, and the „Śmierć” point shows the way back."""
    mc.cmd('gamemode survival')
    mc.cmd('tp @s 1150.5 119 330.5 0 0')
    settle(40)
    mc.cmd('kill @s')
    time.sleep(30)                         # the buttons wake up after one game second
    mc.clear_chat()
    mc.move_to(540, 1100)
    time.sleep(2)
    mc.shot(os.path.join(RAW, 'death-screen.png'))
    mc.record('death')
    mc.play(0.35)
    mc.glide(540, 644, 0.3)                # „Odrodź się” (DeathScreen: width / 2 - 100, height / 4 + 72, 200 × 20)
    mc.play(mc.now() + 0.1)
    mc.click(1)
    mc.play(mc.now() + 0.55)
    t = mc.now()
    turn = yaw_to(1046, 545, 1150, 330)    # respawned at the world spawn (home), facing south (yaw 0)
    dur = 0.75

    def rate(u):
        s = (u - t) / dur
        return turn * 6 * s * (1 - s) / dur if 0 <= s <= 1 else 0.0
    mc.play(t + 1.7, yaw_rate=rate)
    mc.stop()


TAKES = {'lost': lost, 'zoom': zoom, 'drag': drag, 'ppm': ppm, 'list': list_, 'chat': chat, 'mini': mini, 'chunks': chunks, 'death': death}
if __name__ == '__main__':
    prepare_world()
    for name in sys.argv[1:]:
        t0 = time.time()
        TAKES[name]()
        print(f'{name}: {time.time() - t0:.0f} s real', flush=True)
