"""The gameplay takes of the trailer, filmed in the real game (see mcdrive.py for how the slow-motion capture works).

    DISPLAY=:77 python3 mc-takes.py canyon cherry village sunset     (the game must be running in the world "Film")

Each take writes takes/raw/<name>.mkv (lossless, 15 fps real time = 300 fps game time at /tick rate 1);
mc-convert.sh turns them into 60 fps clips.  Places come from the height maps made by worldmap.py.
"""
import json
import math
import os
import subprocess
import sys
import time

FILM = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, FILM)
from mcdrive import MC, smooth  # noqa: E402
from flightplan import plan  # noqa: E402

RAW = os.path.join(FILM, 'takes', 'raw')
os.makedirs(RAW, exist_ok=True)
mc = MC(slow=20)
hud_hidden = False


def hud(hidden):
    global hud_hidden
    if hidden != hud_hidden:
        mc.tap('f1')
        hud_hidden = hidden
        time.sleep(0.3)


def normal_speed():
    """Back to 20 ticks per second (the chat opens on a game tick, so wait for one)."""
    subprocess.run(['xdotool', 'key', 'slash'])
    time.sleep(2.2)
    subprocess.run(['xdotool', 'type', '--delay', '10', 'tick rate 20'])
    subprocess.run(['xdotool', 'key', 'Return'])
    time.sleep(1.0)


def fly_speed(notches):
    """Spectator: the mouse wheel changes the flying speed (0.05 + 0.005 per notch, at most 0.2)."""
    for _ in range(40):
        mc.button(5, hold=0.01)  # all the way down …
    for _ in range(10 + notches):
        mc.button(4, hold=0.01)  # … then up: 10 notches = the default 0.05
    time.sleep(0.2)


def fly_take(name, pl, y, pitch0, time_of_day, seconds, speed_notches, pitch_rate=None, mode='spectator', hide=True, sprint=True, settle=9):
    x, z, yaw = pl['start']
    mc.cmd(f'gamemode {mode}')
    mc.cmd(f'time set {time_of_day}')
    mc.cmd(f'tp @s {x:.2f} {y} {z:.2f} {yaw:.2f} {pitch0}', wait=settle)
    if mode == 'spectator':
        fly_speed(speed_notches)
    hud(hide)
    mc.cmd('tick rate 1', wait=1.6)
    keys = ('w', 'ctrl') if sprint else ('w',)
    mc.down(*keys)
    yaws = pl['yaw']
    pre = pl['preroll']

    def yaw_rate(t):  # t in game seconds from the key press; ticks are 0.05 s
        i = t * 20
        a = min(int(i), len(yaws) - 2)
        return (yaws[a + 1] - yaws[a]) * 20

    start = time.time()
    rec = None
    total = pre / 20 + seconds
    last = 0.0
    while True:
        t = (time.time() - start) / mc.slow
        if rec is None and t >= pre / 20 - 0.02:
            rec = mc.record(os.path.join(RAW, f'{name}.mkv'), seconds * mc.slow + 1.0)
        if t >= total + 0.06:
            break
        dt = t - last
        last = t
        from mcdrive import PX_PER_DEG
        mc.rel(yaw_rate(t) * dt * PX_PER_DEG, (pitch_rate(t - pre / 20) if pitch_rate and t >= pre / 20 else 0) * dt * PX_PER_DEG)
        time.sleep(0.008)
    rec.wait()
    mc.up(*keys)
    time.sleep(1.2)
    normal_speed()
    hud(False)
    print(f'✓ {name}')


def straight(x0, z0, x1, z1, fly, ticks, preroll=30, sprint=True):
    return plan([(x0, z0), (x1, z1)], fly_speed=fly, sprint=sprint, ticks=ticks, preroll_ticks=preroll, max_turn=0.0)


def take_canyon():
    """Sunrise run through the river canyon, low over the water, 65 m/s."""
    pts = [(1013, 441), (1060, 431), (1100, 423), (1150, 430), (1200, 441), (1232, 462), (1262, 505)]
    pl = plan(pts, fly_speed=0.15, lookahead=30, max_turn=2.0, ticks=84)
    fly_take('canyon', pl, 66, -5, 23850, 4.0, 20, pitch_rate=lambda t: -2.5 * smooth(t, 2.6, 3.4) + 1.5 * math.sin(t * 2.0))


def take_cherry():
    """Skimming the cherry-blossom plateau, then off the cliff over the lake."""
    pl = straight(1030, 560, 1270, 560, 0.15, 70)
    fly_take('cherry', pl, 124, 16, 4500, 3.4, 20, pitch_rate=lambda t: -4.0 * smooth(t, 2.0, 3.2) + 2.0 * math.sin(t * 2.4))


def take_village():
    """Creative flight over the village with the Hammer Client HUD on screen (placed by mc-hud-config.py)."""
    mc.cmd('gamemode creative')
    for c in ('clear @s', 'item replace entity @s weapon.mainhand with minecraft:mace', 'item replace entity @s armor.head with minecraft:netherite_helmet',
              'item replace entity @s armor.chest with minecraft:netherite_chestplate', 'item replace entity @s armor.legs with minecraft:netherite_leggings',
              'item replace entity @s armor.feet with minecraft:netherite_boots', 'item replace entity @s hotbar.1 with minecraft:golden_apple 16',
              'item replace entity @s hotbar.2 with minecraft:ender_pearl 16', 'item replace entity @s hotbar.3 with minecraft:diamond_pickaxe', 'effect give @s minecraft:speed 600 1 true'):
        mc.cmd(c, wait=0.35)
    pl = plan([(-352, -262), (-420, -250), (-470, -246), (-540, -262), (-600, -300)], fly_speed=0.05, lookahead=26, max_turn=1.6, ticks=76, preroll_ticks=30)
    fly_take('village', pl, 90, 21, 11700, 3.6, 0, pitch_rate=lambda t: 2.0 * math.sin(t * 1.8) - 1.2, mode='creative', hide=False)


def take_sunset():
    """A slow drift over the lake towards the setting sun – the calm background of the end card."""
    pl = straight(-520, -318, -640, -318, 0.02, 170, preroll=20, sprint=False)
    pl['yaw'] = [pl['yaw'][0] + 5.0 * math.sin(i / 60.0) for i in range(len(pl['yaw']))]
    fly_take('sunset', pl, 71, -8, 12750, 8.0, -6, mode='spectator', sprint=False)


if __name__ == '__main__':
    for name in sys.argv[1:]:
        globals()[f'take_{name}']()
