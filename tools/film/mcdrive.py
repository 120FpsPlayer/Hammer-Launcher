"""Drives the running game on the virtual display (keys, mouse, chat commands) and records the screen.

The game runs slowed down with /tick rate (software OpenGL is slow): at /tick rate 1 everything in the world moves
20x slower, the screen is recorded at 15 fps real time and every 5 recorded frames become one frame of a 60 fps film
(averaged = natural motion blur, or just picked = sharp).  Mouse turns are sent in real time, so they are slowed
by the same factor here.  Mouse sensitivity must be 0 % in options.txt (mouseSensitivity:0.0): 0.0096 degrees per pixel.
"""
import math
import os
import subprocess
import time

from Xlib import X, XK, display
from Xlib.ext import xtest

DISPLAY = os.environ.get('DISPLAY', ':77')
PX_PER_DEG = 1 / (0.2 ** 3 * 8 * 0.15)  # 104.17 px per degree at sensitivity 0 %
KEYS = {'w': 'w', 'a': 'a', 's': 's', 'd': 'd', 'space': 'space', 'shift': 'Shift_L', 'ctrl': 'Control_L', 'rshift': 'Shift_R', 'c': 'c', 'esc': 'Escape',
        'f1': 'F1', 'f3': 'F3', 'e': 'e', 'tab': 'Tab', 'b': 'b', 'alt': 'Alt_L'}


class MC:
    def __init__(self, slow=20.0):
        self.d = display.Display(DISPLAY)
        self.slow = slow  # how many times slower the world runs (20 / tick rate)
        self.rx = self.ry = 0.0

    # --- keys and mouse -------------------------------------------------------------------------------------------
    def _code(self, name):
        return self.d.keysym_to_keycode(XK.string_to_keysym(KEYS.get(name, name)))

    def down(self, *names):
        for n in names:
            xtest.fake_input(self.d, X.KeyPress, self._code(n))
        self.d.sync()

    def up(self, *names):
        for n in names:
            xtest.fake_input(self.d, X.KeyRelease, self._code(n))
        self.d.sync()

    def tap(self, name, hold=0.12):
        self.down(name)
        time.sleep(hold)
        self.up(name)

    def button(self, n=1, hold=0.1):
        xtest.fake_input(self.d, X.ButtonPress, n)
        self.d.sync()
        time.sleep(hold)
        xtest.fake_input(self.d, X.ButtonRelease, n)
        self.d.sync()

    def move_to(self, x, y):
        xtest.fake_input(self.d, X.MotionNotify, x=int(x), y=int(y))
        self.d.sync()

    def rel(self, dx, dy):
        self.rx += dx
        self.ry += dy
        ix, iy = int(self.rx), int(self.ry)
        if ix or iy:
            self.rx -= ix
            self.ry -= iy
            xtest.fake_input(self.d, X.MotionNotify, detail=1, x=ix, y=iy)
            self.d.sync()

    def turn_deg(self, yaw, pitch):
        """Turns the view at once (positive yaw = right, positive pitch = down), in steps the game accepts."""
        steps = max(1, int(max(abs(yaw), abs(pitch)) * PX_PER_DEG / 40))
        for _ in range(steps):
            self.rel(yaw * PX_PER_DEG / steps, pitch * PX_PER_DEG / steps)
            time.sleep(0.004)

    def play(self, seconds, yaw_rate=None, pitch_rate=None, events=()):
        """Runs `seconds` of GAME time: yaw_rate(t) / pitch_rate(t) in degrees per game second, events = [(t, fn)]."""
        events = sorted(events, key=lambda e: e[0])
        i = 0
        start = time.time()
        last = 0.0
        while True:
            t = (time.time() - start) / self.slow
            if t >= seconds:
                break
            while i < len(events) and events[i][0] <= t:
                events[i][1]()
                i += 1
            dt = t - last
            last = t
            self.rel((yaw_rate(t) if yaw_rate else 0) * dt * PX_PER_DEG, (pitch_rate(t) if pitch_rate else 0) * dt * PX_PER_DEG)
            time.sleep(0.008)
        while i < len(events):
            events[i][1]()
            i += 1

    # --- chat commands --------------------------------------------------------------------------------------------
    def cmd(self, text, wait=0.5):
        subprocess.run(['xdotool', 'key', '--clearmodifiers', 'slash'], env={**os.environ, 'DISPLAY': DISPLAY})
        time.sleep(0.7)
        subprocess.run(['xdotool', 'type', '--delay', '10', text], env={**os.environ, 'DISPLAY': DISPLAY})
        time.sleep(0.15)
        subprocess.run(['xdotool', 'key', 'Return'], env={**os.environ, 'DISPLAY': DISPLAY})
        time.sleep(wait)

    # --- recording ------------------------------------------------------------------------------------------------
    def record(self, path, seconds_real, fps=15, size='720x1280', mouse=0):
        """Starts recording the screen (returns the ffmpeg process): lossless H.264, `fps` real frames per second."""
        return subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'x11grab', '-draw_mouse', str(mouse), '-framerate', str(fps), '-video_size', size, '-i', DISPLAY,
                                 '-t', f'{seconds_real:.3f}', '-c:v', 'libx264', '-preset', 'ultrafast', '-qp', '0', '-pix_fmt', 'yuv444p', path])

    def shot(self, path, size='720x1280'):
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'x11grab', '-video_size', size, '-i', DISPLAY, '-frames:v', '1', path])


def smooth(t, a, b):
    """0 before a, 1 after b, smooth in between."""
    if t <= a:
        return 0.0
    if t >= b:
        return 1.0
    x = (t - a) / (b - a)
    return x * x * (3 - 2 * x)
