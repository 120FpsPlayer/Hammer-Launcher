"""Drives the game for the takes of TikToks #16 and #17 and records the screen (display :97, 1080×2040).

The whole game process AND the world server run on a slowed clock (libfaketime ×0.05): the entrances, the effects, the
pets, the dying mobs, the flames – everything stays in step. The screen is grabbed 15 times a real second = 300 grabs a
game second, five of them make one frame of the 60 fps film (convert16.py). All take times are GAME seconds. Commands go
into the server's console; Hammer Client's switches are set through FilmRemote (config/film.txt), never on screen.
"""
import json
import os
import subprocess
import time

from Xlib import X, XK, display
from Xlib.ext import xtest

DISPLAY = os.environ.get('DISPLAY', ':97')
FILM = os.path.dirname(os.path.abspath(__file__))
RAW = os.path.join(FILM, 'takes', 'raw')
GAME = os.path.join(FILM, 'live', 'mc-1.21.11', 'instances', 'film')
FIFO = os.path.join(FILM, 'live', 'server', 'in.fifo')
SLOW = float(os.environ.get('SLOW', '20'))
GRAB_FPS = int(os.environ.get('GRAB_FPS', '15'))
NICK = os.environ.get('PLAYER_NAME', 'NowyGracz')
PX_PER_DEG = 1 / (0.2 ** 3 * 8 * 0.15)  # 104.17 px per degree at sensitivity 0 %
KEYS = {'w': 'w', 'a': 'a', 's': 's', 'd': 'd', 'space': 'space', 'shift': 'Shift_L', 'ctrl': 'Control_L', 'rshift': 'Shift_R', 'esc': 'Escape',
        'f1': 'F1', 'f3': 'F3', 'f5': 'F5', 'f8': 'F8', 'f9': 'F9', 'enter': 'Return'}
ENV = {**os.environ, 'DISPLAY': DISPLAY}


class MC:
    def __init__(self, slow=SLOW, size='1080x2040'):
        self.d = display.Display(DISPLAY)
        self.d.change_keyboard_control(auto_repeat_mode=X.AutoRepeatModeOff)   # a long key hold must stay ONE press
        self.d.sync()
        self.slow = slow
        self.size = size
        self.rx = self.ry = 0.0
        self.pos = [540.0, 960.0]
        self.log = []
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

    def tap(self, name, hold=0.1):
        """A key press of `hold` game seconds (at least three frames of the game)."""
        self.down(name)
        time.sleep(max(0.3 if self.slow > 1 else 0.08, hold * self.slow))
        self.up(name)

    def click(self, n=1, hold=0.03):
        if self.t0 is not None and n in (1, 3):
            self.log.append({'t': self.now(), 'x': self.pos[0], 'y': self.pos[1], 'click': n})
        xtest.fake_input(self.d, X.ButtonPress, n)
        self.d.sync()
        time.sleep(max(0.25 if self.slow > 1 else 0.06, hold * self.slow))
        xtest.fake_input(self.d, X.ButtonRelease, n)
        self.d.sync()

    def wheel(self, notches):
        for _ in range(abs(int(notches))):
            b = 4 if notches > 0 else 5
            xtest.fake_input(self.d, X.ButtonPress, b)
            xtest.fake_input(self.d, X.ButtonRelease, b)
            self.d.sync()
            time.sleep(0.12)

    def move_to(self, x, y):
        self.pos = [float(x), float(y)]
        xtest.fake_input(self.d, X.MotionNotify, x=int(round(x)), y=int(round(y)))
        self.d.sync()
        if self.t0 is not None:
            self.log.append({'t': self.now(), 'x': self.pos[0], 'y': self.pos[1]})

    def glide(self, x, y, seconds):
        """Moves the pointer smoothly to (x, y) in `seconds` of game time."""
        x0, y0 = self.pos
        start = time.time()
        dur = max(0.05, seconds * self.slow)
        while True:
            u = min(1.0, (time.time() - start) / dur)
            e = u * u * (3 - 2 * u)
            self.move_to(x0 + (x - x0) * e, y0 + (y - y0) * e)
            if u >= 1:
                break
            time.sleep(0.02)

    def rel(self, dx, dy):
        """Relative mouse movement (turning the view in the world)."""
        self.rx += dx
        self.ry += dy
        ix, iy = int(self.rx), int(self.ry)
        if ix or iy:
            self.rx -= ix
            self.ry -= iy
            xtest.fake_input(self.d, X.MotionNotify, detail=1, x=ix, y=iy)
            self.d.sync()

    # --- time ------------------------------------------------------------------------------------------------------
    def now(self):
        return (time.time() - self.t0) / self.slow

    def wait(self, seconds):
        """Game seconds."""
        time.sleep(seconds * self.slow)

    def play(self, until, yaw_rate=None, pitch_rate=None, events=()):
        """Runs until game time `until` (since the recording started): turns the view with yaw_rate(t) / pitch_rate(t)
        in degrees per game second and fires events [(t, fn)] at their times."""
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
            time.sleep(0.008)
        while i < len(events):
            events[i][1]()
            i += 1

    def remote(self, *lines, wait=None):
        f = os.path.join(GAME, 'config', 'film.txt')
        open(f + '.new', 'w').write('\n'.join(lines) + '\n')
        os.replace(f + '.new', f)
        time.sleep(0.4 if wait is None else wait)

    def look(self, **worn):
        """What the player wears (the launcher's file, read again at once)."""
        subprocess.run(['python3', os.path.join(FILM, 'look.py'), '1.21.11', *[f'{k}={v}' for k, v in worn.items()]], check=True)
        self.remote('look', wait=1.2)

    # --- the server's console ---------------------------------------------------------------------------------------
    def cmd(self, *lines, wait=0.35):
        """Commands typed into the server's console (real time, nothing shows up in the game's chat)."""
        for text in lines:
            with open(FIFO, 'w') as f:
                f.write(text + '\n')
            time.sleep(wait)

    def tp(self, x, y, z, yaw, pitch, settle=None):
        self.cmd(f'tp {NICK} {x} {y} {z} {yaw} {pitch}')
        # the client takes the teleport on its next frame; the chunks around are already there
        time.sleep(1.5 if settle is None else settle)

    # --- Hammer Client's panel: Niebo ---------------------------------------------------------------------------------
    def shot(self, path):
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'x11grab', '-draw_mouse', '0', '-video_size', self.size, '-i', DISPLAY, '-frames:v', '1', path])

    # --- recording ------------------------------------------------------------------------------------------------
    def record(self, name, fps=None):
        """Starts recording the screen: lossless, GRAB_FPS real frames per second, no pointer in the picture."""
        os.makedirs(RAW, exist_ok=True)
        self.log = []
        path = os.path.join(RAW, f'{name}.mkv')
        self.rec = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'x11grab', '-draw_mouse', '0', '-framerate', str(fps or GRAB_FPS), '-video_size', self.size, '-i', DISPLAY,
                                     '-c:v', 'libx264', '-preset', 'ultrafast', '-qp', '0', '-pix_fmt', 'yuv444p', path], stdin=subprocess.PIPE)
        time.sleep(1.2)
        self.t0 = time.time()
        self.name = name
        return self.rec

    def stop(self):
        self.rec.communicate(b'q')
        json.dump({'slow': self.slow, 'grab_fps': GRAB_FPS, 'lead': 1.2, 'log': self.log}, open(os.path.join(RAW, f'{self.name}-mouse.json'), 'w'))
        self.t0 = None
        print(f'✓ {self.name}', flush=True)


def smooth(t, a, b):
    """0 before a, 1 after b, smooth in between."""
    if t <= a:
        return 0.0
    if t >= b:
        return 1.0
    x = (t - a) / (b - a)
    return x * x * (3 - 2 * x)
