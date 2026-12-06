"""Writes Hammer Client's config for filming: the HUD modules placed inside TikTok's safe area of a 720×1280 window
(GUI scale 2 → 360×640 GUI pixels), no FPS counter (software rendering would show a number that means nothing).
    python3 mc-hud-config.py <instance>/config/hammerclient.json"""
import json
import sys

SW, SH = 360, 640
# module: (x, y, width, height) in GUI pixels – sizes measured from a screenshot
PLACE = {
    'compass': (110, 80, 140, 26),
    'watermark': (38, 112, 92, 16),
    'coords': (38, 132, 119, 33),
    'speed': (38, 168, 106, 13),
    'keystrokes': (38, 186, 64, 65),
    'potions': (209, 112, 107, 13),
    'armor': (274, 150, 42, 90),
}
mods = {}
for name, (x, y, w, h) in PLACE.items():
    mods[name] = {'enabled': True, 'x': round(x / (SW - w), 4), 'y': round(y / (SH - h), 4), 'values': {}}
for name in ('zoom', 'waypoints', 'tabping', 'tabbadge', 'durability'):
    mods[name] = {'enabled': True, 'x': -1.0, 'y': -1.0, 'values': {}}
for name in ('fps', 'cps', 'ping', 'clock', 'fpsgraph', 'tps', 'memory', 'session', 'stopwatch'):
    mods[name] = {'enabled': False, 'x': -1.0, 'y': -1.0, 'values': {}}
cfg = {'version': 2, 'customMenu': True, 'pauseButtons': True, 'animations': True, 'hudVisible': True, 'welcomed': True, 'accent': 'orange', 'hudFont': 'minecraft',
       'profile': 'default', 'profiles': {'default': {'name': 'Domyślny', 'modules': mods}}, 'hudScale': 1.0, 'hudStyle': 'classic', 'menuBackground': 'default',
       'otherCapes': True, 'otherCosmetics': True}
json.dump(cfg, open(sys.argv[1], 'w'), ensure_ascii=False, indent=1)
print('ok')
