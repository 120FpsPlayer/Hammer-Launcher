"""Hammer Client's config for the takes of TikTok #10 (world map, minimap, waypoints, chunk borders).

    python3 mc10-config.py <instance dir> [explore|film]

Every HUD module is switched off explicitly (no FPS, RAM, ping, clock, coordinates of the machine…); on stay only the
four modules the film is about: the world map (M), waypoints (B, markers with the distance), the minimap (top right,
no coordinates under it – the take scripts switch it on and off with the mod's HUD key where needed) and the chunk
borders in the film's own colours (gold own chunk, aqua grid, emerald neighbours – off until a take turns them on with
the key bound below). Writes config/hammerclient.json and config/hammerclient/waypoints.json (the two places the player
had marked before: Dom on the cherry island, Kopalnia under the snowy peak).
"""
import json
import os
import sys

inst = sys.argv[1]
mode = sys.argv[2] if len(sys.argv) > 2 else 'film'
WORLD = 'sp:Survival z ziomkami'
ALL = ['fps', 'cps', 'ping', 'clock', 'fpsgraph', 'tps', 'memory', 'session', 'stopwatch', 'keystrokes', 'armor', 'potions', 'speed', 'scoreboard', 'bossbar', 'minimap',
       'coords', 'chunkborders', 'itemphysics', 'oldanimations', 'sounds', 'streamer', 'glintcolor', 'autowalk', 'motionblur', 'compass', 'inventory', 'items', 'combo', 'reach',
       'target', 'health', 'blockinfo', 'saturation', 'server', 'day', 'light', 'kills', 'helditem', 'xp', 'air', 'attack', 'players', 'worldtime', 'weatherhud', 'rotation',
       'portal', 'chunk', 'watermark', 'title', 'actionbar', 'zoom', 'freelook', 'waypoints', 'worldmap', 'chat', 'emotes', 'togglesprint', 'autosprint', 'togglesneak',
       'durability', 'lowhealth', 'breakreminder', 'crosshair', 'fullbright', 'timechanger', 'weather', 'tabping', 'tabbadge', 'overlays', 'outline', 'hitcolor', 'hitboxes',
       'hands', 'particles', 'backgroundfps', 'itempreview', 'nohurtcam', 'staticfov']
m = {name: {'enabled': False, 'x': -1.0, 'y': -1.0, 'values': {}} for name in ALL}


def on(name, x=-1.0, y=-1.0, **values):
    m[name] = {'enabled': True, 'x': x, 'y': y, 'values': values}


on('worldmap', worldmap_remember=True, worldmap_waypoints=True, worldmap_grid=False, worldmap_caves=True)
on('waypoints', death_point=True, show_distance=True, marker_scale=2.0, chat_links=True)
if mode == 'film':
    on('minimap', map_size=170.0, map_range=96.0, map_waypoints=True, map_coords=False, map_caves=True, background=True, scale=1.3)
    m['chunkborders'] = {'enabled': False, 'x': -1.0, 'y': -1.0,
                         'values': {'chunk_color': 0xFFFFC23D, 'chunk_grid': True, 'chunk_grid_color': 0xD066F2DC, 'chunk_neighbours': True,
                                    'chunk_neighbour_color': 0xFF34E08A, 'chunk_sections': False, 'chunk_height': 0}}
    on('nohurtcam')
cfg = {'version': 2, 'customMenu': True, 'pauseButtons': True, 'animations': True, 'hudVisible': True, 'welcomed': True, 'accent': 'orange', 'hudFont': 'minecraft',
       'profile': 'default', 'profiles': {'default': {'name': 'Domyślny', 'modules': m, 'servers': []}}, 'hudScale': 1.0, 'hudStyle': 'classic',
       'menuBackground': 'default', 'otherCapes': True, 'otherCosmetics': True, 'friends': False, 'tutorialDone': True}
os.makedirs(os.path.join(inst, 'config', 'hammerclient'), exist_ok=True)
json.dump(cfg, open(os.path.join(inst, 'config', 'hammerclient.json'), 'w'), ensure_ascii=False, indent=1)


def signed(v):
    return v - (1 << 32) if v >= 1 << 31 else v


wp = {WORLD: [
    {'name': 'Dom', 'x': 1046, 'y': 104, 'z': 545, 'dim': 'minecraft:overworld', 'color': signed(0xFFFF9F43), 'visible': True, 'death': False},
    {'name': 'Kopalnia', 'x': 1000, 'y': 112, 'z': 340, 'dim': 'minecraft:overworld', 'color': signed(0xFFB18CFF), 'visible': True, 'death': False},
]}
path = os.path.join(inst, 'config', 'hammerclient', 'waypoints.json')
if mode == 'film' or not os.path.exists(path):
    json.dump(wp, open(path, 'w'), ensure_ascii=False, indent=1)
print('config', mode)
