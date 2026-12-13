"""Scouting by hand inside one game session: runs the python snippets dropped into work/ctl/*.py (in name order) with
`mc` (the driver) in scope, writes work/ctl/<name>.done, and ends when work/ctl/stop appears (or after MAX seconds).
    flock -o <lock> ./session14.sh "<cfg>" ctl14.py [max seconds]"""
import glob
import os
import sys
import time
import traceback

from mc14 import FILM, MC, smooth  # noqa

mc = MC()
C = os.path.join(FILM, 'work', 'ctl')
P = os.path.join(FILM, 'work', 'probe')
os.makedirs(C, exist_ok=True)
os.makedirs(P, exist_ok=True)
for f in glob.glob(os.path.join(C, '*')):
    os.remove(f)
open(os.path.join(C, 'ready'), 'w').close()
end = time.time() + float(sys.argv[1] if len(sys.argv) > 1 else 900)
g = {'mc': mc, 'P': P, 'time': time, 'os': os, 'smooth': smooth}
while time.time() < end and not os.path.exists(os.path.join(C, 'stop')):
    todo = sorted(f for f in glob.glob(os.path.join(C, '*.py')) if not os.path.exists(f + '.done'))
    if not todo:
        time.sleep(0.5)
        continue
    f = todo[0]
    try:
        exec(open(f).read(), g)
        res = 'ok'
    except Exception:
        res = traceback.format_exc()
    open(f + '.done', 'w').write(res)
    print(os.path.basename(f), res[:300], flush=True)
print('ctl done', flush=True)
