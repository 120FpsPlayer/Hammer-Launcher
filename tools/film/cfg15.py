"""The game's settings for the takes of TikTok #15 (emotes with props and effects), written while the game is stopped.

    python3 cfg15.py <instance dir> [fov=50] [gui=2]

options.txt: no HUD clutter (F1 hides it anyway), every particle on, fancy graphics, mouse sensitivity 0 % (0.0096°
per pixel – camera turns are exact), no view bobbing, sound off. hammerclient.json: one profile, no HUD module,
Freelook on in „toggle” mode (left Alt once = the camera swings round the player, who keeps facing where they were),
Emotki on with „Kamera z przodu podczas emotki” off (the takes place the camera themselves), no FPS / RAM / ping module.
"""
import json
import os
import sys

inst = sys.argv[1]
args = dict(a.split('=', 1) for a in sys.argv[2:])
fov = float(args.get('fov', '50'))
gui = args.get('gui', '2')

opts = {
    'version': '4440', 'lang': 'pl_pl', 'onboardAccessibility': 'false', 'tutorialStep': 'none', 'skipMultiplayerWarning': 'true',
    'joinedFirstServer': 'true', 'pauseOnLostFocus': 'false', 'narrator': '0', 'guiScale': gui, 'fullscreen': 'false',
    'renderDistance': '10', 'simulationDistance': '5', 'maxFps': '260', 'enableVsync': 'false', 'graphicsMode': '1',
    'renderClouds': '"true"', 'particles': '0', 'entityShadows': 'true', 'ao': 'true', 'biomeBlendRadius': '2',
    'fov': f'{(fov - 70) / 40:.4f}', 'fovEffectScale': '0.0', 'screenEffectScale': '0.0', 'bobView': 'false', 'gamma': '0.6',
    'mouseSensitivity': '0.0', 'invertYMouse': 'false', 'autoJump': 'false', 'toggleSprint': 'false', 'toggleCrouch': 'false',
    'mainHand': '"right"', 'showSubtitles': 'false', 'darkMojangStudiosBackground': 'false',
    'hideLightningFlashes': 'true', 'damageTiltStrength': '0.0', 'chatVisibility': '0', 'soundCategory_master': '0.0', 'mipmapLevels': '4',
    'entityDistanceScaling': '1.5', 'prioritizeChunkUpdates': '0', 'inactivityFpsLimit': '"minimized"', 'hideServerAddress': 'true',
    'reducedDebugInfo': 'true', 'operatorItemsTab': 'false', 'realmsNotifications': 'false', 'rawMouseInput': 'true',
}
with open(os.path.join(inst, 'options.txt'), 'w') as f:
    for k, v in opts.items():
        f.write(f'{k}:{v}\n')

off = {'enabled': False, 'x': -1.0, 'y': -1.0, 'values': {}}
m = {}
for name in ('fps', 'cps', 'ping', 'clock', 'fpsgraph', 'tps', 'memory', 'session', 'stopwatch', 'keystrokes', 'armor', 'potions', 'speed',
             'scoreboard', 'bossbar', 'minimap', 'coords', 'compass', 'direction', 'biome', 'chunkborders', 'autowalk', 'autosprint', 'motionblur',
             'itemphysics', 'streamer', 'crosshair', 'zoom', 'hitboxes', 'worldmap', 'breakreminder', 'mentions', 'sounds', 'oldanimations',
             'durability', 'waypoints', 'itempreview', 'tabping', 'tabbadge', 'backgroundfps', 'lowhealth', 'title', 'actionbar', 'watermark',
             'sky', 'clouds', 'fog', 'skyfx', 'raindrops', 'breath', 'footprints', 'timechanger', 'weather', 'landingwave', 'ambience',
             'blockanims', 'particles', 'glintcolor', 'chat', 'server', 'day', 'players', 'worldtime', 'weatherhud'):
    m[name] = dict(off)
m['freelook'] = {'enabled': True, 'x': -1.0, 'y': -1.0, 'values': {'key_mode': 'toggle'}}
m['emotes'] = {'enabled': True, 'x': -1.0, 'y': -1.0, 'values': {'camera': False, 'others': True}}
cfg = {'version': 2, 'customMenu': True, 'pauseButtons': True, 'animations': True, 'hudVisible': False, 'welcomed': True, 'accent': 'orange',
       'hudFont': 'minecraft', 'profile': 'default', 'profiles': {'default': {'name': 'Domyślny', 'modules': m, 'servers': []}},
       'hudScale': 1.0, 'hudStyle': 'classic', 'menuBackground': 'default', 'otherCapes': True, 'otherCosmetics': True, 'tutorialDone': True}
os.makedirs(os.path.join(inst, 'config'), exist_ok=True)
json.dump(cfg, open(os.path.join(inst, 'config', 'hammerclient.json'), 'w'), ensure_ascii=False, indent=1)
print('options + hammerclient.json →', inst, '| fov', fov, '| gui', gui)
