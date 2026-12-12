"""The second exploration pass: the first left holes (chunks the map had no time to read). The game flies a denser grid
over the part of the world the film shows (x 800–1520, z -380–940) and looks at the sky at every stop – the picture has
almost nothing to draw then, the game runs faster and the world map reads more chunks per second. Ends with the map
opened in the forest (zoom 2 and the widest zoom) to check it.
    DISPLAY=:91 python3 explore10b.py [wait]        (game started with ./mc10-start.sh 540 960 "" 12 2 explore)
"""
import os
import sys
import time

from mc10 import MC, FILM

mc = MC(slow=1, size='540x960')
PROBE = os.path.join(FILM, 'work', 'probe')
wait = float(sys.argv[1]) if len(sys.argv) > 1 else 12
STOPS = [(x, z) for z in (-330, -90, 150, 390, 630, 870) for x in (830, 1070, 1310, 1500)]
if os.environ.get('STOPS'):
    # the third pass: only the holes the second left. A chunk read while its map tile is still being loaded from disk
    # is skipped for 20 s (WorldMap.scanChunk returns 0 → RESCAN_MS), so these stops wait longer than that.
    STOPS = [tuple(int(v) for v in p.split(',')) for p in os.environ['STOPS'].split()]
time.sleep(3)
mc.cmd('gamemode spectator')
mc.cmd('time set 2000')
mc.cmd('weather clear')
for i, (x, z) in enumerate(STOPS):
    mc.cmd(f'tp @s {x} 170 {z} 0 -90')
    time.sleep(wait)
    print('stop', i, x, z, flush=True)
mc.cmd('tp @s 1200.5 160 150.5 0 -90')
time.sleep(wait)
mc.tap('m')
time.sleep(5)
mc.shot(os.path.join(PROBE, 'ex2-map-a.png'))
for _ in range(6):
    mc.move_to(270, 490)
    mc.wheel(-1)
    time.sleep(0.4)
time.sleep(5)
mc.shot(os.path.join(PROBE, 'ex2-map-b.png'))
mc.tap('esc')
time.sleep(35)                           # the map saves its tiles every 30 s – the game is killed after this
print('done', flush=True)
