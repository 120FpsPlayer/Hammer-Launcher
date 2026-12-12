"""Scouting the film world (normal speed): every spot from four sides at golden hour → work/probe/scout-*.png,
plus a test of the slow motion (/tick rate 1) with a short sprint in third person."""
import os
import sys
import time

from mc11 import FILM, MC

mc = MC()
P = os.path.join(FILM, 'work', 'probe')
SPOTS = [('meadow', -160, -32, 'overworld'), ('cherry', 192, 32, 'overworld'), ('slopes', 96, 32, 'overworld'), ('sunflower', 352, 512, 'overworld'),
         ('flower', 416, 512, 'overworld'), ('spikes', -800, -1632, 'overworld'), ('badlands', -2272, 3680, 'overworld'),
         ('soul', 0, 128, 'the_nether'), ('crimson', 0, 0, 'the_nether'), ('wastes', 128, -128, 'the_nether'), ('warped', 448, -416, 'the_nether')]
only = sys.argv[1:]
time.sleep(3)
mc.tap('f1')
mc.cmd('time set 12300')
mc.cmd('weather clear')
mc.cmd('effect give @s night_vision infinite 0 true') if False else None
for name, x, z, dim in SPOTS:
    if only and name not in only:
        continue
    under = 'under 110 ' if dim == 'the_nether' else ''
    mc.cmd(f'execute in minecraft:{dim} run spreadplayers {x} {z} 0 1 {under}false @s')
    time.sleep(9)
    for yaw in (0, 90, 180, 270):
        mc.cmd(f'tp @s ~ ~ ~ {yaw} 12')
        time.sleep(3)
        mc.shot(os.path.join(P, f'scout-{name}-{yaw}.png'))
    print('scouted', name, flush=True)

# the slow-motion test: third person, sprint for 8 real seconds at /tick rate 1 (= 0.4 game seconds)
mc.cmd('execute in minecraft:overworld run spreadplayers -160 -32 0 1 false @s')
time.sleep(8)
mc.cmd('tp @s ~ ~ ~ -90 10')
mc.tap('f5')
time.sleep(1)
mc.rate(1)
mc.record('test-slow')
mc.down('w', 'ctrl')
time.sleep(8)
mc.up('w', 'ctrl')
time.sleep(1)
mc.stop()
mc.rate(20)
print('test done', flush=True)
