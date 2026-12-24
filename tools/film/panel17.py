"""The client's real page „Efekty zabójstwa” with four picks, at interface scale 3 (readable on a phone):  PLUS=0 CFG="gui=3" ./session16.sh panel17.py"""
import os, time
from mc16 import MC, FILM, NICK
mc = MC(slow=1); time.sleep(6)
mc.cmd(f'gamemode creative {NICK}', 'time set 18000'); mc.remote('on killfx', 'set killfx kill_amount 1.5')
for i, k in enumerate(['cards', 'bolt', 'hearts', 'coins']):
    mc.remote(f'set killfx kill_style kill_{k}'); mc.remote('panel killfx'); time.sleep(1.6); mc.shot(os.path.join(FILM, 'takes', 'panel', f'p{i}.png'))
print('panel done')
