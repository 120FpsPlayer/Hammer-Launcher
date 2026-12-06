"""Real-time take in the game's main menu (no world behind it, so software rendering keeps ~45 fps):
Hammer Client's own menu → „Hammer Mody” → the module panel opens → four modules are switched on, the list scrolls.

    DISPLAY=:77 python3 mc-panel-take.py      (the game must be at its main menu, 720×1280 window)

Writes takes/raw/panel.mkv (60 fps, frame times = wall clock) and takes/raw/panel-mouse.json (where the mouse was
and when it clicked) – the film draws its own cursor from that, the screen recording has none.
"""
import json
import os
import subprocess
import sys
import time

FILM = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, FILM)
from mcdrive import MC, DISPLAY  # noqa: E402

mc = MC(slow=1)
RAW = os.path.join(FILM, 'takes', 'raw')
log = []
pos = [430.0, 960.0]


def put(x, y):
    pos[0], pos[1] = x, y
    mc.move_to(x, y)
    log.append({'t': time.time(), 'x': x, 'y': y})


def glide(x, y, seconds):
    x0, y0 = pos
    start = time.time()
    while True:
        u = min(1.0, (time.time() - start) / seconds)
        e = u * u * (3 - 2 * u)
        put(x0 + (x - x0) * e, y0 + (y - y0) * e)
        if u >= 1:
            break
        time.sleep(0.006)


def click():
    log.append({'t': time.time(), 'x': pos[0], 'y': pos[1], 'click': True})
    mc.button(1, hold=0.05)


def until(t0, t):
    d = t0 + t - time.time()
    if d > 0:
        time.sleep(d)


put(*pos)
time.sleep(0.4)
rec = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'x11grab', '-draw_mouse', '0', '-use_wallclock_as_timestamps', '1', '-framerate', '60', '-video_size', '720x1280', '-i', DISPLAY,
                        '-copyts', '-c:v', 'libx264', '-preset', 'ultrafast', '-qp', '0', '-pix_fmt', 'yuv444p', os.path.join(RAW, 'panel.mkv')], stdin=subprocess.PIPE)
time.sleep(1.2)
t0 = time.time()
log.append({'t': t0, 'x': pos[0], 'y': pos[1], 'mark': 'start'})
until(t0, 0.55)
glide(160, 672, 0.36)          # to „Hammer Mody”
until(t0, 1.0)
click()                         # the panel opens
until(t0, 1.12)
toggles = [(669, 661), (496, 661), (323, 741), (496, 741)]  # Zegar, Ping, Podgląd ekwipunku, Licznik przedmiotów
times = [1.35, 1.52, 1.69, 1.86]
for (x, y), t in zip(toggles, times):
    glide(x, y, max(0.08, t0 + t - time.time() - 0.02))
    until(t0, t)
    click()
until(t0, 2.1)
glide(560, 700, 0.2)
for i in range(14):             # the list scrolls: many more modules
    mc.button(5, hold=0.01)
    time.sleep(0.07)
until(t0, 3.6)
for i in range(8):
    mc.button(4, hold=0.01)
    time.sleep(0.05)
until(t0, 5.0)
rec.communicate(b'q')
json.dump({'t0': t0, 'log': log}, open(os.path.join(RAW, 'panel-mouse.json'), 'w'))
print('ok')
