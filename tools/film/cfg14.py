"""The game's settings for the takes of TikTok #14 (Niebo + Efekty na niebie), written while the game is stopped.

    python3 cfg14.py <instance dir> [sky=sky_galaxy|off] [fx=off|<meteors>,<rainbow 0/1>,<aurora>] [fov=70] [rd=12] [gui=2] [clouds=true] [anim=1]

options.txt: no HUD clutter, mouse sensitivity 0 % (0.0096° per pixel – camera turns are exact), no view bobbing, the
chat hidden, sound off. hammerclient.json: one profile, the HUD hidden and every HUD module off; Niebo on with the sky
given (or off: the game's own sky); Efekty na niebie as given (meteors: meteors_off / meteors_rare / meteors_often /
meteors_shower; aurora: aurora_off / aurora_cold / aurora_always). No FPS / RAM / ping module anywhere.
"""
import json
import os
import sys

inst = sys.argv[1]
args = dict(a.split('=', 1) for a in sys.argv[2:])
sky = args.get('sky', 'sky_galaxy')
fx = args.get('fx', 'off')
fov = float(args.get('fov', '70'))
rd = args.get('rd', '12')

opts = {
    'version': '4671', 'lang': 'pl_pl', 'onboardAccessibility': 'false', 'tutorialStep': 'none', 'skipMultiplayerWarning': 'true',
    'joinedFirstServer': 'true', 'pauseOnLostFocus': 'false', 'narrator': '0', 'guiScale': args.get('gui', '2'), 'fullscreen': 'false',
    'renderDistance': rd, 'simulationDistance': '5', 'maxFps': '260', 'enableVsync': 'false', 'graphicsPreset': '"custom"',
    'renderClouds': f'"{args.get("clouds", "true")}"', 'cloudRange': '128', 'particles': '0', 'entityShadows': 'true', 'ao': 'true', 'biomeBlendRadius': '2',
    'fov': f'{(fov - 70) / 40:.4f}', 'fovEffectScale': '0.0', 'screenEffectScale': '0.0', 'bobView': 'false', 'gamma': '0.5',
    'mouseSensitivity': '0.0', 'invertYMouse': 'false', 'autoJump': 'false', 'toggleSprint': 'false', 'toggleCrouch': 'false',
    'mainHand': '"right"', 'showSubtitles': 'false', 'hideLightningFlashes': 'true', 'damageTiltStrength': '0.0', 'chatVisibility': '2',
    'soundCategory_master': '0.0', 'mipmapLevels': '4', 'entityDistanceScaling': '1.0', 'prioritizeChunkUpdates': '0',
    'inactivityFpsLimit': '"minimized"', 'hideServerAddress': 'true', 'reducedDebugInfo': 'true', 'operatorItemsTab': 'false',
    'chunkSectionFadeInTime': '0.0', 'vignette': 'true', 'weatherRadius': '10', 'cutoutLeaves': 'true', 'improvedTransparency': 'false',
    'realmsNotifications': 'false', 'autoSuggestions': 'false',
}
with open(os.path.join(inst, 'options.txt'), 'w') as f:
    for k, v in opts.items():
        f.write(f'{k}:{v}\n')

off = {'enabled': False, 'x': -1.0, 'y': -1.0, 'values': {}}
m = {}
for name in ('lowhealth', 'fpsgraph', 'keystrokes', 'minimap', 'xp', 'air', 'worldtime', 'weatherhud', 'players', 'helditem', 'rotation', 'portal', 'chunk',
             'attack', 'items', 'inventory', 'scoreboard', 'bossbar', 'title', 'actionbar', 'armor', 'compass', 'durability', 'target', 'fps', 'cps', 'ping',
             'coords', 'clock', 'server', 'memory', 'day', 'speed', 'combo', 'reach', 'saturation', 'stopwatch', 'tps', 'session', 'light', 'health', 'kills',
             'blockinfo', 'watermark', 'potions', 'breakreminder', 'overlays', 'crosshair', 'streamer', 'clouds', 'fog', 'raindrops', 'breath', 'footprints',
             'togglesprint', 'autosprint', 'autowalk', 'togglesneak', 'fullbright', 'nohurtcam', 'staticfov', 'timechanger', 'weather', 'landingwave',
             'ambience', 'blockanims', 'sounds', 'outline', 'hitcolor', 'hitboxes', 'chunkborders', 'oldanimations', 'glintcolor', 'motionblur',
             'itemphysics', 'hands', 'particles', 'backgroundfps', 'freelook', 'chat', 'waypoints', 'worldmap', 'tabping', 'tabbadge', 'itempreview'):
    m[name] = dict(off)
m['sky'] = {'enabled': sky != 'off', 'x': -1.0, 'y': -1.0, 'values': {'sky': sky if sky != 'off' else 'sky_galaxy', 'sky_night': True, 'sky_fog': True, 'sky_clouds': True}}
if fx == 'off':
    m['skyfx'] = dict(off)
else:
    met, rb, au = fx.split(',')
    m['skyfx'] = {'enabled': True, 'x': -1.0, 'y': -1.0, 'values': {'skyfx_meteors': met, 'skyfx_rainbow': rb == '1', 'skyfx_aurora': au}}
cfg = {'version': 2, 'customMenu': True, 'pauseButtons': True, 'animations': args.get('anim', '1') == '1', 'hudVisible': False, 'welcomed': True, 'accent': 'orange',
       'hudFont': 'minecraft', 'profile': 'default', 'profiles': {'default': {'name': 'Domyślny', 'modules': m, 'servers': []}},
       'hudScale': 1.0, 'hudStyle': 'classic', 'menuBackground': 'default', 'otherCapes': True, 'otherCosmetics': True, 'tutorialDone': True}
os.makedirs(os.path.join(inst, 'config'), exist_ok=True)
json.dump(cfg, open(os.path.join(inst, 'config', 'hammerclient.json'), 'w'), ensure_ascii=False, indent=1)
print('options + hammerclient.json →', inst, '| sky', sky, '| fx', fx, '| fov', fov, '| rd', rd)
