"""Probe of the runways found by flat11.py (normal speed, no recording): at every spot the camera of the trail takes –
Freelook from the front three-quarter (A) and from the side (B) – one screenshot each → work/probe/run-<name>-<A|B>.png."""
import os
import sys
import time

from mc11 import FILM, MC

mc = MC()
P = os.path.join(FILM, 'work', 'probe')
# name, x, y (top block), z – each a runway of 26 blocks to the east
SPOTS = [('meadowA', 398, 102, 386), ('meadowB', 420, 101, 372), ('meadowC', 438, 110, 540), ('cherryA', 438, 102, 400),
         ('cherryB', 250, 102, 30), ('snowA', -884, 69, -1660), ('lake', -890, 62, -1634), ('plainsD', -2248, 67, 3662),
         ('desert', -2386, 63, 3660), ('sunflower', 284, 86, 564)]
only = sys.argv[1:]
time.sleep(2)
mc.tap('f1')
mc.cmd('time set 12300')
mc.cmd('weather clear')
for name, x, y, z in SPOTS:
    if only and name not in only:
        continue
    mc.cmd(f'tp @s {x + 0.5} {y + 1} {z + 0.5} -90 0')
    time.sleep(7)
    for tag, yaw, pitch in (('A', 160, 15), ('B', 95, 12)):
        mc.tap('alt')                      # Freelook on: the camera turns, the player keeps facing east
        time.sleep(0.5)
        mc.turn(yaw, pitch, 0.6)
        time.sleep(1.5)
        mc.shot(os.path.join(P, f'run-{name}-{tag}.png'))
        mc.tap('alt')                      # Freelook off
        time.sleep(0.6)
    print('probed', name, flush=True)
print('probe done', flush=True)
