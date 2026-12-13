"""Scouting for TikTok #15 at the normal clock: candidate places from four sides, then the stage, the camera and a
first look at „Gitara” (screenshots → work/probe/)."""
import os
import subprocess
import sys
import time

from mc15 import FILM, MC

mc = MC()
P = os.path.join(FILM, 'work', 'probe')
os.makedirs(P, exist_ok=True)
SPOTS = {'meadow': (433, 103, 372), 'cherry': (250, 104, 30), 'cherry2': (438, 104, 400), 'sunflower': (290, 88, 564)}
time.sleep(4)
mc.tap('f1')
mc.cmd('gamemode creative')
mc.cmd('weather clear')
mc.cmd('time set 5000')
if 'spots' in sys.argv:
    for name, (x, y, z) in SPOTS.items():
        mc.cmd(f'tp @s {x + 0.5} {y + 1} {z + 0.5} 0 0')
        time.sleep(7)
        for yaw in (0, 90, 180, 270):
            mc.cmd(f'tp @s ~ ~ ~ {yaw} 0')
            time.sleep(2.5)
            mc.shot(os.path.join(P, f'spot-{name}-{yaw}.png'))
        print('scouted', name, flush=True)
if 'stage' in sys.argv:
    x, y, z = [int(v) for v in os.environ.get('STAGE', '433 102 372').split()]
    mc.cmd(f'tp @s {x + 0.5} {y + 1} {z + 0.5} -90 0')
    time.sleep(6)
    mc.cmd(f'execute positioned {x} {y} {z} run function film15:stage')
    time.sleep(2)
    mc.cmd(f'tp @s {x + 0.5} {y + 1} {z + 0.5} -90 0')
    time.sleep(2)
    mc.shot(os.path.join(P, 'stage-first.png'))
    mc.tap('alt')                       # Freelook: the camera goes behind the player …
    time.sleep(0.5)
    mc.turn(180, 0, 0.4)                # … and round to the front
    time.sleep(1)
    for tod in (5000, 11800, 12600, 18000):
        mc.cmd(f'time set {tod}')
        time.sleep(1.5)
        mc.shot(os.path.join(P, f'stage-front-{tod}.png'))
    mc.cmd('time set 5000')
    for dist in (4.0, 3.0, 2.2):
        mc.cmd(f'attribute @s minecraft:camera_distance base set {dist}')
        time.sleep(1)
        mc.emote('guitar')
        for i in range(4):
            time.sleep(0.55)
            mc.shot(os.path.join(P, f'guitar-d{dist}-{i}.png'))
        time.sleep(2.5)
    # how many pictures a second does the game draw here? 4 s grabbed at 30 fps during an emote
    mc.emote('cheer')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'x11grab', '-draw_mouse', '0', '-framerate', '30', '-video_size', mc.size, '-i', os.environ.get('DISPLAY', ':96'),
                    '-t', '3', '-c:v', 'libx264', '-preset', 'ultrafast', '-qp', '0', os.path.join(P, 'fps-test.mkv')])
    # the wheel itself
    key = mc.wheel_open('guitar')
    time.sleep(0.6)
    mc.shot(os.path.join(P, 'wheel.png'))
    mc.tap(key)
    time.sleep(1.0)
    mc.shot(os.path.join(P, 'after-wheel.png'))
    mc.turn(-40, -8, 0.4)
    time.sleep(0.6)
    mc.emote('boxing')
    for i in range(3):
        time.sleep(0.5)
        mc.shot(os.path.join(P, f'boxing-{i}.png'))
    time.sleep(2)
    mc.cmd('time set 18000')
    mc.emote('dance')
    for i in range(3):
        time.sleep(0.7)
        mc.shot(os.path.join(P, f'dance-{i}.png'))
print('scout done', flush=True)
