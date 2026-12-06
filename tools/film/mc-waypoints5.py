"""Waypoints for the „WAYPOINTY” shot of TikTok #5, written the way Hammer Client stores them itself
(config/hammerclient/waypoints.json, one list per world; singleplayer worlds are keyed "sp:<folder name>").
Run only while the game is not running.

    python3 mc-waypoints5.py <instance>/config/hammerclient/waypoints.json
"""
import json
import os
import sys


def argb(rgb):                      # the mod keeps colours as a signed 32-bit ARGB int
    v = 0xFF000000 | rgb
    return v - (1 << 32) if v >= (1 << 31) else v


# spread over the view of the flight along z = -262.5 (from x = -372 to the west, 90 blocks up): one near on the left,
# one on the right, two far ahead
POINTS = [('Dom', -456, 72, -249, 0xFF9F43), ('Farma', -481, 70, -280, 0x4ADE80), ('Kopalnia', -568, 66, -254, 0x60A5FA), ('Portal', -620, 78, -322, 0xC084FC)]
out = {'sp:Film': [{'name': n, 'x': x, 'y': y, 'z': z, 'dim': 'minecraft:overworld', 'color': argb(c), 'visible': True, 'death': False} for n, x, y, z, c in POINTS]}
os.makedirs(os.path.dirname(sys.argv[1]), exist_ok=True)
json.dump(out, open(sys.argv[1], 'w'), ensure_ascii=False, indent=2)
print('ok:', ', '.join(p[0] for p in POINTS))
