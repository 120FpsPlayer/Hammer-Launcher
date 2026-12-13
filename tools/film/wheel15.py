"""TikTok #15: the take of the emote wheel – the real screen of Hammer Client in a 1920×1080 window on the slowed clock.

    python3 wheel15.py           inside session15.sh 0.04 1920 1080

Game seconds since the recording started: 0.3 the emote key (H, a quick tap: the wheel stays open), 1.0 E (the next
page), 1.7 the pointer glides to the slice of „Gitara” (page 2, slice 6), 2.4 the click. At 60 film frames per game
second these are 42 frames apart = two beats of the film (film15.js WHEEL). The pointer is not in the grab; its path is
in takes/raw/wheel-mouse.json and the film draws it.
"""
import math
import os
import time

from mc15 import MC

STAGE = (433, 102, 372)
W, H = 1920, 1080
mc = MC(size=f'{W}x{H}')
mc.pos = [W / 2, H / 2]
x, y, z = STAGE
time.sleep(10)
mc.tap('f1')
mc.cmd('gamemode creative')
mc.cmd(f'tp @s {x + 0.5} {y + 1} {z + 0.5} -90 0')
time.sleep(20)
mc.cmd(f'execute positioned {x} {y} {z} run function film15:stage')
mc.cmd(f'tp @s {x + 0.5} {y + 1} {z + 0.5} -90 0')
mc.cmd('weather clear')
mc.cmd('clear @s')
mc.cmd('kill @e[type=minecraft:item]')
mc.cmd('time set 5000')
mc.cmd('attribute @s minecraft:camera_distance base set 4.6')
mc.camera(-10, -4)
time.sleep(1)

# the wheel's place in the window (EmotesScreen.render at UI scale 2: 960 × 540 units)
scale = 2
uw, uh = W / scale, H / scale
room = uh - 46 / scale - 10
size = max(60, min(min(190, uh * 0.335), (room - 32 - 66) / 2))
cx = uw / 2
cy = 6 + max(0, (room - (32 + 2 * size + 66)) / 2) + 32 + size
ang = -math.pi / 2 + 5 * (2 * math.pi / 8)           # slice 6 („Gitara” on page 2)
tx, ty = (cx + math.cos(ang) * size * 0.66) * scale, (cy + math.sin(ang) * size * 0.66) * scale
print('wheel centre', cx * scale, cy * scale, 'radius', size * scale, 'target', tx, ty, flush=True)

mc.record('wheel')
mc.marks['centre'] = [cx * scale, cy * scale, size * scale]
mc.until(0.3)
mc.marks['key'] = mc.now()
mc.tap('h', 0.07)
mc.move_to(cx * scale, cy * scale + 16)               # the pointer rests in the hub (nothing pointed at)
mc.until(1.0)
mc.marks['page'] = mc.now()
mc.tap('e', 0.03)
mc.until(1.7)
mc.marks['hover'] = mc.now()
mc.glide(tx, ty, 0.36)
mc.until(2.4)
mc.marks['pick'] = mc.now()
mc.click(1, 0.03)
mc.until(3.0)
mc.stop()
print('take wheel done', flush=True)
