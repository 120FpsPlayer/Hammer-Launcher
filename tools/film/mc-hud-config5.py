"""Hammer Client's config for filming TikTok #5: several HUD profiles in one file, switched in the game's own module
panel (sidebar → „Profil”). The window is 1080×1920 with GUI scale 3 → 360×640 GUI pixels; every module sits inside
TikTok's safe area (output x 130–950, y 230–1230). No FPS counter, FPS graph, RAM, TPS or ping in any profile
(software rendering and the slowed clock would show numbers that mean nothing), no Hammer+.

    python3 mc-hud-config5.py <instance>/config/hammerclient.json [first profile]
"""
import json
import sys

SW, SH = 360, 640
ALL = ('fps cps keystrokes coords compass armor potions ping clock inventory items combo reach target health blockinfo speed saturation server tps memory day light '
       'session stopwatch kills fpsgraph helditem xp air attack players worldtime weatherhud rotation portal chunk watermark zoom freelook waypoints chat togglesprint '
       'togglesneak durability lowhealth crosshair fullbright timechanger weather tabping tabbadge overlays nohurtcam staticfov').split()
assert len(ALL) == 55
# module: (x, y, width, height) in GUI pixels – sizes measured from screenshots
FULL = {
    'compass': (110, 80, 140, 26),
    'watermark': (44, 112, 92, 16),
    'coords': (44, 132, 119, 33),
    'speed': (44, 168, 106, 13),
    'keystrokes': (44, 186, 64, 65),
    'cps': (112, 186, 52, 13),
    'potions': (208, 110, 108, 25),   # two effects = two lines
    'armor': (274, 139, 42, 72),
    'items': (228, 139, 42, 72),    # four item rows
}
CROSS = {'crosshair_style': 'cross', 'size': 7.0, 'gap': 3.0, 'thickness': 2.0, 'color': 0xFFFF9F43, 'outline': True}
FEATURES = {'zoom': {'zoom_level': 4.0, 'smooth_zoom': True, 'smooth_camera': False, 'scroll_zoom': True}, 'freelook': {'key_mode': 'hold'}, 'crosshair': CROSS}


def profile(name, place=None, on=(), values=None):
    mods = {m: {'enabled': False, 'x': -1.0, 'y': -1.0, 'values': {}} for m in ALL}
    for m, v in FEATURES.items():
        mods[m] = {'enabled': True, 'x': -1.0, 'y': -1.0, 'values': dict(v)}
    for m, (x, y, w, h) in (place or {}).items():
        mods[m].update(enabled=True, x=round(x / (SW - w), 4), y=round(y / (SH - h), 4))
    for m in on:
        mods[m]['enabled'] = True
    for m, v in (values or {}).items():
        mods[m]['values'].update(v)
    return {'name': name, 'modules': mods}


LIGHT = {'light': (44, 132, 60, 13)}
MINI = {'compass': (110, 80, 140, 26), 'coords': (44, 112, 119, 33)}
profiles = {
    'default': profile('Domyślny', FULL),
    'clean': profile('Czysty'),
    'mini': profile('Zwiad', MINI, on=('waypoints',), values={'waypoints': {'marker_scale': 2.0, 'show_distance': True, 'death_point': False}}),
    'dark': profile('Ciemno', LIGHT),
    'bright': profile('Jasno', LIGHT, on=('fullbright',)),
    'noon': profile('Południe', on=('timechanger',), values={'timechanger': {'time_of_day': 'time_noon'}}),
    'sunset': profile('Zachód', on=('timechanger',), values={'timechanger': {'time_of_day': 'time_sunset'}}),
    'night': profile('Noc', on=('timechanger',), values={'timechanger': {'time_of_day': 'time_night'}}),
    'sunrise': profile('Wschód', on=('timechanger',), values={'timechanger': {'time_of_day': 'time_sunrise'}}),
}
first = sys.argv[2] if len(sys.argv) > 2 else 'default'
cfg = {'version': 2, 'customMenu': True, 'pauseButtons': True, 'animations': True, 'hudVisible': True, 'welcomed': True, 'accent': 'orange', 'hudFont': 'minecraft',
       'profile': first, 'profiles': profiles, 'hudScale': 1.0, 'hudStyle': 'classic', 'menuBackground': 'default', 'otherCapes': False, 'otherCosmetics': False}
json.dump(cfg, open(sys.argv[1], 'w'), ensure_ascii=False, indent=1)
print('ok:', ', '.join(f'{k} ({p["name"]})' for k, p in profiles.items()))
