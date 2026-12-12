"""Fills the world map of „Survival z ziomkami” the honest way: the real game flies (spectator mode, normal clock) to a
row of spots over the land, waits there while the game loads the chunks around it, and Hammer Client's world map reads
what was loaded – as it does for a player who flies around. At the end the map (M) is screenshotted to check it.
    DISPLAY=:91 python3 explore10.py           (game started with ./mc10-start.sh 540 960 "" 12 2 explore)
"""
import os
import subprocess
import sys
import time

from mc10 import MC, FILM

mc = MC(slow=1, size='540x960')
PROBE = os.path.join(FILM, 'work', 'probe')
STOPS = [(1180, -260), (1400, -260), (930, -40), (1170, -40), (1400, -40), (880, 200), (1120, 200), (1360, 200),
         (880, 440), (1120, 440), (1360, 440), (920, 680), (1160, 680), (1390, 680), (1000, 900), (1220, 900), (1060, 1100)]
wait = float(sys.argv[1]) if len(sys.argv) > 1 else 14
time.sleep(3)
mc.cmd('gamemode spectator')
mc.cmd('time set 2000')
mc.cmd('weather clear')
for i, (x, z) in enumerate(STOPS):
    mc.cmd(f'tp @s {x} 170 {z} 0 60')
    time.sleep(wait)
    if i % 4 == 0:
        mc.shot(os.path.join(PROBE, f'ex-{i:02d}.png'))
    print('stop', i, x, z, flush=True)
# candidate spots for the „lost in the forest” shot: eye level under the trees, four directions each
for name, x, y, z in (('A', 1200, 92, 150), ('B', 1180, 80, 60), ('D', 1250, 72, -150)):
    for k, yaw in enumerate((0, 90, 180, 270)):
        mc.cmd(f'tp @s {x}.5 {y} {z}.5 {yaw} 5')
        time.sleep(wait if k == 0 else 3)
        mc.shot(os.path.join(PROBE, f'lost-{name}{k}.png'))
mc.cmd('tp @s 1200 160 150 0 60')
time.sleep(wait)
mc.tap('m')
time.sleep(4)
mc.shot(os.path.join(PROBE, 'ex-map-a.png'))
for _ in range(12):
    mc.move_to(270, 500)
    mc.wheel(-1)
    time.sleep(0.4)
time.sleep(5)
mc.shot(os.path.join(PROBE, 'ex-map-b.png'))
mc.tap('esc')
time.sleep(2)
print('done', flush=True)
