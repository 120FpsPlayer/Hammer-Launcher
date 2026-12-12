"""Drives the game for the takes of TikTok #11 (the Hammer+ trails) and records the screen.

Slow motion with the game's own tick rate (as #4): `/tick rate 1` makes the world – the player's run, every particle
of the trail, the clouds, the animations – go 20× slower, and the client follows the server's rate in singleplayer.
The screen is grabbed at 15 fps real time = 300 grabs per game second; mc-convert11.sh averages every five into one
frame of the 60 fps film (natural motion blur). Between takes the world runs at its normal rate again (positioning,
loading chunks, commands). The trails are spawned once a game tick from the world's game time (Trails.java), so they
are exactly what the game draws at normal speed – just recorded slowly. Mouse turns (the camera of Freelook) happen on
the real clock, so a take replays them 20× slower. The enchantment glint also runs on the real clock: cfg11.py sets
its speed to 1/20 of the normal one.

All times in a take are GAME seconds since the recording started; `slow` stretches them.
Mouse sensitivity 0 % (cfg11.py): 0.0096 degrees per pixel.
"""
import json
import os
import subprocess
import time

from Xlib import X, XK, display
from Xlib.ext import xtest

DISPLAY = os.environ.get('DISPLAY', ':92')
FILM = os.path.dirname(os.path.abspath(__file__))
RAW = os.path.join(FILM, 'takes', 'raw')
GRAB_FPS = 15
PX_PER_DEG = 1 / (0.2 ** 3 * 8 * 0.15)  # 104.17 px per degree at sensitivity 0 %
KEYS = {'w': 'w', 'a': 'a', 's': 's', 'd': 'd', 'space': 'space', 'shift': 'Shift_L', 'ctrl': 'Control_L', 'alt': 'Alt_L', 'esc': 'Escape',
        'f1': 'F1', 'f3': 'F3', 'f5': 'F5', 'e': 'e', 'enter': 'Return', 't': 't', '1': '1', '2': '2', '3': '3'}
ENV = {**os.environ, 'DISPLAY': DISPLAY}


class MC:
    def __init__(self, size='1080x1920'):
        self.d = display.Display(DISPLAY)
        self.d.change_keyboard_control(auto_repeat_mode=X.AutoRepeatModeOff)   # a long key hold must stay ONE press
        self.d.sync()
        self.slow = 1.0        # 20 while the world runs at /tick rate 1
        self.size = size
        self.rx = self.ry = 0.0
        self.t0 = None
        self.rec = None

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
        """A key press of `hold` game seconds (at least two game ticks, so the game sees it)."""
        self.down(name)
        time.sleep(max(0.15, hold * self.slow))
        self.up(name)

    def press(self, n=1):
        xtest.fake_input(self.d, X.ButtonPress, n)
        self.d.sync()

    def release(self, n=1):
        xtest.fake_input(self.d, X.ButtonRelease, n)
        self.d.sync()

    def click(self, n=1, hold=0.1):
        self.press(n)
        time.sleep(max(0.12, hold * self.slow))
        self.release(n)

    def rel(self, dx, dy):
        """Relative mouse movement (turning the view / the Freelook camera)."""
        self.rx += dx
        self.ry += dy
        ix, iy = int(self.rx), int(self.ry)
        if ix or iy:
            self.rx -= ix
            self.ry -= iy
            xtest.fake_input(self.d, X.MotionNotify, detail=1, x=ix, y=iy)
            self.d.sync()

    def turn(self, yaw, pitch, real=0.4):
        """Turns the view by yaw / pitch degrees (positive = right / down) over `real` seconds of REAL time."""
        steps = max(1, int(max(abs(yaw), abs(pitch)) * PX_PER_DEG / 60))
        for _ in range(steps):
            self.rel(yaw * PX_PER_DEG / steps, pitch * PX_PER_DEG / steps)
            time.sleep(real / steps)

    # --- time ------------------------------------------------------------------------------------------------------
    def now(self):
        return (time.time() - self.t0) / self.slow

    def play(self, until, yaw_rate=None, pitch_rate=None, events=()):
        """Runs until game time `until` (since the recording started): turns the view / camera with yaw_rate(t) /
        pitch_rate(t) in degrees per game second and fires events [(t, fn)] at their times."""
        events = sorted(events, key=lambda e: e[0])
        i = 0
        last = self.now()
        while True:
            t = self.now()
            while i < len(events) and events[i][0] <= t:
                events[i][1]()
                i += 1
            if t >= until:
                break
            dt = t - last
            last = t
            if yaw_rate or pitch_rate:
                self.rel((yaw_rate(t) if yaw_rate else 0) * dt * PX_PER_DEG, (pitch_rate(t) if pitch_rate else 0) * dt * PX_PER_DEG)
            time.sleep(0.01)
        while i < len(events):
            events[i][1]()
            i += 1

    # --- chat commands --------------------------------------------------------------------------------------------
    def cmd(self, text, wait=0.3):
        """A chat command. The chat opens on a client tick and the command runs on a server tick: both wait for ticks."""
        tick = 0.05 * self.slow
        subprocess.run(['xdotool', 'key', '--clearmodifiers', 'slash'], env=ENV)
        time.sleep(max(0.5, 2.5 * tick))
        subprocess.run(['xdotool', 'type', '--delay', '8', text], env=ENV)
        time.sleep(max(0.15, 0.5 * tick))
        subprocess.run(['xdotool', 'key', 'Return'], env=ENV)
        time.sleep(max(0.4, 3 * tick) + wait)

    def rate(self, r):
        """The world's tick rate: 1 = slow motion (20× slower), 20 = normal."""
        self.cmd(f'tick rate {r}', 0.2)
        self.slow = 20.0 / r
        time.sleep(1.5 * self.slow * 0.05 + 0.5)

    def clear_chat(self):
        """F3 + D empties the chat."""
        self.down('f3')
        time.sleep(0.3)
        self.down('d')
        time.sleep(max(0.3, 0.12 * self.slow))
        self.up('d')
        time.sleep(0.2)
        self.up('f3')
        time.sleep(max(0.3, 0.12 * self.slow))

    # --- recording ------------------------------------------------------------------------------------------------
    def record(self, name):
        """Starts recording the screen: lossless, GRAB_FPS real frames per second, no pointer."""
        os.makedirs(RAW, exist_ok=True)
        path = os.path.join(RAW, f'{name}.mkv')
        self.rec = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'x11grab', '-draw_mouse', '0', '-framerate', str(GRAB_FPS), '-video_size', self.size, '-i', DISPLAY,
                                     '-c:v', 'libx264', '-preset', 'ultrafast', '-qp', '0', '-pix_fmt', 'yuv444p', path], stdin=subprocess.PIPE)
        time.sleep(1.0)
        self.t0 = time.time()
        self.name = name
        return self.rec

    def stop(self):
        self.rec.communicate(b'q')
        json.dump({'slow': self.slow, 'grab_fps': GRAB_FPS, 'lead': 1.0}, open(os.path.join(RAW, f'{self.name}-info.json'), 'w'))
        self.t0 = None
        print(f'✓ {self.name}', flush=True)

    def shot(self, path):
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'x11grab', '-draw_mouse', '0', '-video_size', self.size, '-i', DISPLAY, '-frames:v', '1', path])


def smooth(t, a, b):
    """0 before a, 1 after b, smooth in between."""
    if t <= a:
        return 0.0
    if t >= b:
        return 1.0
    x = (t - a) / (b - a)
    return x * x * (3 - 2 * x)
