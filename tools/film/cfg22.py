"""The game's settings for the takes of TikToks #22 and #23 (Hammer Client 3.0.5): like cfg16.py, but Hammer Client is as a new
player gets it – the glass HUD – without the modules that show a number of this machine (FPS, ping, memory, TPS).
    python3 cfg22.py <instance dir> [fov=70] [rd=10] [gui=3]"""
import json
import os
import sys

inst = sys.argv[1]
args = dict(a.split('=', 1) for a in sys.argv[2:])
fov = float(args.get('fov', '70'))
rd = args.get('rd', '10')

opts = {
    'version': '4671', 'lang': 'pl_pl', 'onboardAccessibility': 'false', 'tutorialStep': 'none', 'skipMultiplayerWarning': 'true',
    'joinedFirstServer': 'true', 'pauseOnLostFocus': 'false', 'narrator': '0', 'guiScale': args.get('gui', '3'), 'fullscreen': 'false',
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

off = {'enabled': False}
m = {n: dict(off) for n in ('fps fpsgraph ping pinggraph memory tps lag perfstats server clock session kills nowplaying lyrics breakreminder watermark entrance autosprint summary tabping players backgroundfps afk menufps pausemenu '
                            'chat reactions friendchat weatherhud worldtime day light speed rotation chunk blockinfo clips').split()}
m['freelook'] = {'enabled': True, 'values': {'key_mode': 'toggle'}}
cfg = {'version': 2, 'welcomed': True, 'tutorialDone': True, 'sprayKeyMoved': True, 'hudVisible': True, 'profile': 'default', 'profiles': {'default': {'name': 'Domyślny', 'modules': m, 'servers': []}}, 'otherCapes': True, 'otherCosmetics': True}
os.makedirs(os.path.join(inst, 'config'), exist_ok=True); json.dump(cfg, open(os.path.join(inst, 'config', 'hammerclient.json'), 'w'), ensure_ascii=False, indent=1); print('options + hammerclient.json →', inst)
