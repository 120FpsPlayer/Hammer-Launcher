"""The takes of TikTok #15 (emotes with props and effects) – the slowed clock (run15.js --clock=0.04, see mc15.py).

    python3 takes15.py <take> [<take> …]        inside session15.sh, in a 1080×2400 window

A take: the camera (Hammer Client's Freelook, from the front of the player), the emote picked on the real wheel (H, the
page with E, the slice's number), then the screen is recorded for `dur` game seconds while the camera drifts.
The player stands on the stage at STAGE, facing east; the stage is built once with the data pack (film15:stage).
"""
import json
import os
import sys
import time

from mc15 import MC, RAW

STAGE = (433, 102, 372)       # the floor block under the performer
# name: (emote, seconds, camera distance, yaw, pitch, yaw rate °/s, pitch rate °/s, time of day)
TAKES = {
    # „Gitara” turns the body to the player's left: the guitar's face is seen from yaw ≈ +35 (from −24 it is edge-on)
    'guitar-a': ('guitar', 4.05, 3.7, 26, -8, 4.5, 0.0, 5000),       # the hook / cover, the loop, the end card's panel
    'guitar-b': ('guitar', 4.05, 3.1, 56, -6, -9.0, 0.3, 5000),      # bar 1 and after the pick on the wheel
    'guitar-c': ('guitar', 4.05, 3.4, 4, -7, 5.0, 0.0, 5000),        # a spare from the front
    'boxing': ('boxing', 3.0, 3.8, 22, -5, -6.0, 0.0, 5000),
    'cheer': ('cheer', 2.6, 5.6, -6, -12, 4.0, 0.0, 12600),
    'dance': ('dance', 3.9, 5.0, 16, -7, -8.0, 0.0, 18000),
    'cry': ('cry', 2.3, 3.5, -14, 2, 5.0, 0.0, 12900),
    'robot': ('robot', 2.5, 4.4, 12, -5, -5.0, 0.0, 5000),
    'chicken': ('chicken', 2.5, 4.4, -22, -3, 7.0, 0.0, 1500),
    'think': ('think', 2.5, 3.5, 20, -5, -5.0, 0.0, 12600),
    'nod': ('nod', 1.8, 3.6, -8, -3, 3.0, 0.0, 5000),
    'headshake': ('headshake', 1.8, 3.6, 8, -3, -3.0, 0.0, 5000),
    'shrug': ('shrug', 2.2, 3.8, 0, -4, 3.0, 0.0, 5000),
    'dab': ('dab', 1.3, 4.6, -16, -6, 6.0, 0.0, 5000),
    'floss': ('floss', 1.5, 5.0, 12, -5, -6.0, 0.0, 5000),
    'zombie': ('zombie', 1.5, 4.6, 28, -4, -6.0, 0.0, 18000),
    'salute': ('salute', 1.4, 4.0, -12, -6, 5.0, 0.0, 5000),
    'tpose': ('tpose', 1.4, 5.4, 0, -8, 4.0, 0.0, 12600),
    'jacks': ('jacks', 1.5, 6.0, 10, -8, -5.0, 0.0, 5000),
    'kick': ('kick', 1.6, 5.4, 30, -5, -7.0, 0.0, 12600),
    'laugh': ('laugh', 1.6, 4.4, -18, -4, 6.0, 0.0, 5000),
}
PAGE = {e: i // 8 for i, e in enumerate(['nod', 'headshake', 'shrug', 'wave', 'dance', 'clap', 'cheer', 'bow', 'facepalm', 'point', 'dab', 'floss', 'robot',
                                         'guitar', 'zombie', 'salute', 'tpose', 'laugh', 'cry', 'kick', 'think', 'boxing', 'jacks', 'chicken'])}

names = [n for n in sys.argv[1:] if n in TAKES]
mc = MC(size=os.environ.get('SIZE', '1080x2400'))
x, y, z = STAGE
time.sleep(2 if mc.slow == 1 else 10)
mc.tap('f1')
mc.cmd('gamemode creative')
mc.cmd(f'tp @s {x + 0.5} {y + 1} {z + 0.5} -90 0')
time.sleep(6 if mc.slow == 1 else 20)       # the chunks around the stage
mc.cmd(f'execute positioned {x} {y} {z} run function film15:stage')
mc.cmd(f'tp @s {x + 0.5} {y + 1} {z + 0.5} -90 0')
mc.cmd('weather clear')
mc.cmd('clear @s')                               # nothing in the hands but the emote's own prop
mc.cmd('kill @e[type=minecraft:item]')           # banners of the stage before fall as items when it is built again
state = {'tod': None, 'dist': None}
done = []
# the takes of one wheel page after another (fewer page turns), in the order given otherwise
for name in sorted(names, key=lambda n: (TAKES[n][7] != 5000, TAKES[n][7])):
    emote, dur, dist, yaw, pitch, yr, pr, tod = TAKES[name]
    t_start = time.time()
    if tod != state['tod']:
        mc.cmd(f'time set {tod}')
        state['tod'] = tod
    if dist != state['dist']:
        mc.cmd(f'attribute @s minecraft:camera_distance base set {dist}')
        state['dist'] = dist
    mc.camera(yaw, pitch)
    time.sleep(0.5)
    key = mc.wheel_open(emote)
    mc.record(name)
    mc.marks['pick'] = mc.now()
    mc.tap(key, 0.03)
    mc.marks['picked'] = mc.now()
    mc.play(mc.marks['picked'] + dur, yaw_rate=(lambda t, r=yr: r) if yr else None, pitch_rate=(lambda t, r=pr: r) if pr else None)
    mc.stop()
    done.append(name)
    print(f'take {name}: {time.time() - t_start:.0f} s, raw {os.path.getsize(os.path.join(RAW, name + ".mkv")) / 1e6:.0f} MB', flush=True)
print('takes done', done, flush=True)
