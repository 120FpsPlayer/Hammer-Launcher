"""The world-map takes of TikTok #10 at the NORMAL clock. With the slowed clock the world map writes empty chunks
around the player (every chunk in the client's range reads as „nothing” right after a teleport and is not read again
for 20 game seconds = 8 real minutes), so the map shots are made here: the game at its normal speed, the view up at the
sky (almost nothing to draw – the game runs as fast as it can), every motion done at half speed and grabbed at 30
frames per second (= 60 per film second when the film plays them twice as fast; the script's clock is MC(slow=2)).
    DISPLAY=:91 python3 mc10-map.py            (game started with ./mc10-start.sh 1080 1920 "" 12 2 film)
Hammer Client's own screens (the map, the waypoint list) use one UI unit per real pixel in a 1080×1920 window
(Ui.uiScale: min(1920/480, 1080/800) = 1.35 → 1), whatever the game's GUI scale: the map's centre is (540, 970), it
opens at 2 px per block, the widest is 1.70457 px per block.
Writes takes/raw/map-open / map-in3 / map-in6 / map-min / cover-0.png, stills.json, drag / ppm / list .mkv
(+ -mouse.json), ppm-start/-end.png, list-end.png.
"""
import json
import os
import subprocess
import time

import mc10
from mc10 import FILM, MC

mc10.GRAB_FPS = 30
mc = MC(slow=2)
RAW = os.path.join(FILM, 'takes', 'raw')
MAP_C = (540, 970)
HOME = (1046, 545)
LOST = (1200, 92, 150)
ZMIN = 1.70457                            # px per block at the widest zoom
Z0 = 2.0                                  # px per block when the map opens


def at_spot(x, z, y=170, wait=26):
    """Fly over (x, z), look at the sky and wait until the world map has read the chunks around (> 20 s: a chunk read
    while its tile still loads from disk is skipped for 20 s)."""
    mc.cmd(f'tp @s {x} {y} {z} 0 -90')
    time.sleep(wait)


def zoom():
    """Stills of the map: as it opens (2 px per block), three and six wheel notches in, and the widest; then the cover's
    still (the middle between the forest and home dragged to the centre, at the widest)."""
    mc.move_to(*MAP_C)
    time.sleep(3)
    mc.shot(os.path.join(RAW, 'map-open.png'))
    for name in ('map-in3', 'map-in6'):
        mc.wheel(3)
        time.sleep(3)
        mc.shot(os.path.join(RAW, f'{name}.png'))
    mc.wheel(-7)
    time.sleep(3)
    mc.shot(os.path.join(RAW, 'map-min.png'))
    sx = round(MAP_C[0] + ((HOME[0] + LOST[0]) / 2 - LOST[0]) * ZMIN)
    sy = round(MAP_C[1] + ((HOME[1] + LOST[2]) / 2 - LOST[2]) * ZMIN)
    for a, b in (((sx, sy), MAP_C), (MAP_C, (sx, sy))):
        mc.move_to(*a)
        time.sleep(0.5)
        mc.press(1)
        time.sleep(0.3)
        for k in range(1, 21):
            mc.move_to(a[0] + (b[0] - a[0]) * k / 20, a[1] + (b[1] - a[1]) * k / 20)
            time.sleep(0.05)
        time.sleep(0.3)
        mc.release(1)
        time.sleep(3)
        if a != MAP_C:
            mc.move_to(1075, 1915)                  # the pointer off the map: no label, no coordinates in the footer
            time.sleep(1.5)
            mc.shot(os.path.join(RAW, 'cover-0.png'))
            mc.move_to(*MAP_C)
            time.sleep(0.5)
    c = (LOST[0] + 0.5 + (sx - MAP_C[0]) / ZMIN, LOST[2] + 0.5 + (sy - MAP_C[1]) / ZMIN)
    json.dump({'coverC': c}, open(os.path.join(RAW, 'stills.json'), 'w'))
    print('✓ map stills, cover centred on', c, flush=True)


def drag():
    """Grab home on the map (at its widest) and pull it to the middle, then three notches in over it."""
    hx = MAP_C[0] + (HOME[0] - LOST[0]) * ZMIN
    hy = MAP_C[1] + (HOME[1] - LOST[2]) * ZMIN
    mc.move_to(round(hx), round(hy))
    time.sleep(2)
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
    time.sleep(1)
    mc.shot(os.path.join(RAW, 'drag-end.png'))


def ppm():
    """Three notches in over the village, then a right click on it: a new waypoint („Dodano waypoint „Punkt z mapy 3”””)."""
    mc.move_to(*MAP_C)
    time.sleep(1)
    mc.wheel(3)
    time.sleep(2)
    z = Z0 * 1.25 ** 3
    tx = MAP_C[0] + (1084.5 - 1110.5) * z
    ty = MAP_C[1] + (812.5 - 790.5) * z
    mc.move_to(830, 1500)
    time.sleep(2)
    mc.shot(os.path.join(RAW, 'ppm-start.png'))
    mc.record('ppm')
    mc.play(0.2)
    mc.glide(tx, ty, 0.55)
    mc.play(mc.now() + 0.15)
    mc.click(3)
    mc.play(mc.now() + 1.7)
    mc.stop()
    mc.shot(os.path.join(RAW, 'ppm-end.png'))


def list_():
    """B: the waypoint list – type „Diamenty”, pick a colour, „Dodaj tutaj”; then „Wyślij na czat” on its row.
    Layout (WaypointsScreen, 1 unit = 1 px): panel 540 × 420 at (270, 750), name field centre (400, 822), colour dots
    at x 531 + 17 i, „Dodaj tutaj” centre (731, 822), rows from y 850 every 30, „Wyślij na czat” at x 726."""
    mc.move_to(700, 1300)
    time.sleep(1)
    mc.record('list')
    mc.play(0.2)
    mc.tap('b', 0.06)
    mc.play(mc.now() + 0.45)
    mc.glide(400, 822, 0.35)
    mc.click(1)
    mc.play(mc.now() + 0.12)
    for ch in 'Diamenty':
        subprocess.run(['xdotool', 'type', '--delay', '0', ch], env={**os.environ, 'DISPLAY': ':91'})
        mc.log.append({'t': mc.now(), 'type': ch})
        mc.play(mc.now() + 0.07)
    mc.play(mc.now() + 0.12)
    mc.glide(531 + 17 * 6, 822, 0.25)
    mc.click(1)
    mc.play(mc.now() + 0.12)
    mc.glide(731, 822, 0.25)
    mc.click(1)
    mc.play(mc.now() + 0.55)
    mc.glide(726, 850 + 2 * 30 + 13, 0.3)      # row 3: Dom, Kopalnia, Diamenty
    mc.play(mc.now() + 0.12)
    mc.click(1)
    mc.play(mc.now() + 0.8)
    mc.stop()
    mc.shot(os.path.join(RAW, 'list-end.png'))


if __name__ == '__main__':
    time.sleep(3)
    mc.cmd('gamerule sendCommandFeedback false')
    mc.cmd('time set 1200')
    mc.cmd('weather clear')
    mc.cmd('gamemode spectator')
    mc.clear_chat()
    for hx, hz in ((1110, -10), (1330, -10), (1385, 235)):     # the last holes of the map near the forest
        at_spot(hx, hz, wait=24)
    at_spot(LOST[0], LOST[2])
    mc.cmd(f'tp @s {LOST[0]} {LOST[1]} {LOST[2]} -159 -90')
    time.sleep(4)
    mc.tap('m')
    time.sleep(5)
    zoom()
    drag()
    mc.tap('esc')
    time.sleep(2)
    # the list before the right click: a map point's default name is „Punkt z mapy %d” in Hammer Client 2.7.0
    # (Lang.t fills only %s) – it must not be in the list's rows
    mc.cmd('tp @s 1112 -54 760 120 -90')        # deep in the deepslate: the diamonds' level (spectator)
    time.sleep(3)
    mc.clear_chat()
    list_()
    mc.tap('esc')
    time.sleep(2)
    mc.clear_chat()
    at_spot(1110, 790)
    mc.tap('m')
    time.sleep(5)
    ppm()
    mc.tap('esc')
    time.sleep(2)
    print('done', flush=True)
