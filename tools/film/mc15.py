"""Drives the game for the takes of TikTok #15 (emotes) and records the screen (a copy of mc10.py: display :96).

The game runs with its whole clock slowed down (run15.js --clock=0.04: libfaketime in the game's process), so world
ticks, the mod's own animations (zoom easing, menus, switches) and everything else are in the same slow motion.
The screen is grabbed at 12 fps real time; 5 grabbed frames = one frame of the 60 fps film (mc-convert5.sh averages
them: natural motion blur). All times in the take scripts are GAME seconds; this module stretches them by `slow`.
Mouse sensitivity must be 0 % (mouseSensitivity:0.0): 0.0096 degrees per pixel.

    SLOW=1 python3 mc5-takes.py <take>     the same script at normal speed (a game started without --clock), to rehearse
"""
import json
import os
import subprocess
import time

from Xlib import X, XK, display
from Xlib.ext import xtest

DISPLAY = os.environ.get('DISPLAY', ':96')
FILM = os.path.dirname(os.path.abspath(__file__))
RAW = os.path.join(FILM, 'takes', 'raw')
SLOW = float(os.environ.get('SLOW', '25'))
GRAB_FPS = 12
PX_PER_DEG = 1 / (0.2 ** 3 * 8 * 0.15)  # 104.17 px per degree at sensitivity 0 %
KEYS = {'w': 'w', 'a': 'a', 's': 's', 'd': 'd', 'space': 'space', 'shift': 'Shift_L', 'ctrl': 'Control_L', 'rshift': 'Shift_R', 'c': 'c', 'esc': 'Escape', 'h': 'h',
        'f1': 'F1', 'f3': 'F3', 'f5': 'F5', 'e': 'e', 'q': 'q', 'tab': 'Tab', 'b': 'b', 'alt': 'Alt_L', 'enter': 'Return'}
# the emote wheel: every emote in the order of the wheel (Emotes.IDS), eight to a page
EMOTES = ['nod', 'headshake', 'shrug', 'wave', 'dance', 'clap', 'cheer', 'bow', 'facepalm', 'point', 'dab', 'floss', 'robot', 'guitar', 'zombie',
          'salute', 'tpose', 'laugh', 'cry', 'kick', 'think', 'boxing', 'jacks', 'chicken']
ENV = {**os.environ, 'DISPLAY': DISPLAY}


class MC:
    def __init__(self, slow=SLOW, size='1080x1920'):
        self.d = display.Display(DISPLAY)
        self.d.change_keyboard_control(auto_repeat_mode=X.AutoRepeatModeOff)   # a long key hold must stay ONE press (slow clock = long holds)
        self.d.sync()
        self.slow = slow
        self.size = size
        self.rx = self.ry = 0.0
        self.pos = [540.0, 960.0]
        self.log = []          # mouse log of a take: {'t': game seconds since the recording started, 'x', 'y', 'click'?}
        self.t0 = None         # real time the recording started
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

    def press(self, n=1):
        xtest.fake_input(self.d, X.ButtonPress, n)
        self.d.sync()

    def release(self, n=1):
        xtest.fake_input(self.d, X.ButtonRelease, n)
        self.d.sync()

    def click(self, n=1, hold=0.03):
        if self.t0 is not None and n in (1, 3):
            self.log.append({'t': self.now(), 'x': self.pos[0], 'y': self.pos[1], 'click': n})
        self.press(n)
        time.sleep(max(0.25 if self.slow > 1 else 0.06, hold * self.slow))
        self.release(n)

    def wheel(self, notches):
        """Mouse wheel: positive = up / away from you."""
        for _ in range(abs(int(notches))):
            b = 4 if notches > 0 else 5
            xtest.fake_input(self.d, X.ButtonPress, b)
            xtest.fake_input(self.d, X.ButtonRelease, b)
        self.d.sync()

    def move_to(self, x, y):
        """Absolute pointer position (menus)."""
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

    def turn(self, yaw, pitch, seconds=0.0):
        """Turns the view by yaw / pitch degrees (positive = right / down) over `seconds` of game time."""
        steps = max(1, int(max(abs(yaw), abs(pitch)) * PX_PER_DEG / 40), int(seconds * self.slow / 0.01))
        for _ in range(steps):
            self.rel(yaw * PX_PER_DEG / steps, pitch * PX_PER_DEG / steps)
            time.sleep(max(0.004, seconds * self.slow / steps))

    # --- time ------------------------------------------------------------------------------------------------------
    def now(self):
        """Game seconds since the recording started."""
        return (time.time() - self.t0) / self.slow

    def until(self, t):
        d = self.t0 + t * self.slow - time.time()
        if d > 0:
            time.sleep(d)

    def wait(self, seconds):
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
                dy, dp = (yaw_rate(t) if yaw_rate else 0) * dt, (pitch_rate(t) if pitch_rate else 0) * dt
                self.rel(dy * PX_PER_DEG, dp * PX_PER_DEG)
                if self.cam is not None:
                    self.cam[0] += dy
                    self.cam[1] += dp
            time.sleep(0.008)
        while i < len(events):
            events[i][1]()
            i += 1

    # --- chat commands --------------------------------------------------------------------------------------------
    def cmd(self, text, wait=0.0):
        """A chat command. The chat opens on a game tick and the server answers on one, so both waits are in ticks."""
        tick = 0.05 * self.slow
        subprocess.run(['xdotool', 'key', '--clearmodifiers', 'slash'], env=ENV)
        time.sleep(max(0.7, 2.2 * tick))
        subprocess.run(['xdotool', 'type', '--delay', '12', text], env=ENV)
        time.sleep(max(0.15, 0.4 * tick))
        subprocess.run(['xdotool', 'key', 'Return'], env=ENV)
        time.sleep(max(0.5, 2.5 * tick) + wait * self.slow)

    def clear_chat(self):
        """F3 + D empties the chat (messages would otherwise stay for 10 s of game time)."""
        self.down('f3')
        time.sleep(0.4)
        self.down('d')
        time.sleep(max(0.4, 0.06 * self.slow))
        self.up('d')
        time.sleep(0.3)
        self.up('f3')
        time.sleep(max(0.5, 0.06 * self.slow))

    def profile(self, index):
        """Switches the HUD profile in Hammer Client's own panel (right Shift → „Profil” → the row → Esc).
        Rows in the order of mc-hud-config5.py: 0 Domyślny, 1 Czysty, 2 Zwiad, 3 Ciemno, 4 Jasno, 5 Południe, 6 Zachód, 7 Noc, 8 Wschód."""
        tick = 0.05 * self.slow
        self.tap('rshift')
        time.sleep(max(1.5, 0.45 * self.slow + 2 * tick))   # the panel slides in for 0.3 s of game time
        self.move_to(230, 1119)
        time.sleep(0.6)
        self.click()
        time.sleep(max(0.8, 0.6 + tick))
        self.move_to(230, 1147 + 18 * index)
        time.sleep(0.6)
        self.click()
        time.sleep(max(0.8, 0.6 + tick))
        self.tap('esc')
        time.sleep(max(1.0, 3 * tick))

    # --- recording ------------------------------------------------------------------------------------------------
    def record(self, name):
        """Starts recording the screen: GRAB_FPS real frames per second, x264 ultrafast at QP (0 = lossless), no pointer."""
        os.makedirs(RAW, exist_ok=True)
        self.log = []
        self.marks = {}
        path = os.path.join(RAW, f'{name}.mkv')
        self.rec = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'x11grab', '-draw_mouse', '0', '-framerate', str(GRAB_FPS), '-video_size', self.size, '-i', DISPLAY,
                                     '-c:v', 'libx264', '-preset', 'ultrafast', '-qp', os.environ.get('QP', '6'), '-pix_fmt', 'yuv444p', path], stdin=subprocess.PIPE)
        time.sleep(1.2)  # ffmpeg needs a moment before the first frame; the mouse log counts from its own start
        self.t0 = time.time()
        self.name = name
        return self.rec

    def stop(self):
        self.rec.communicate(b'q')
        json.dump({'slow': self.slow, 'grab_fps': GRAB_FPS, 'lead': 1.2, 'marks': self.marks, 'log': self.log}, open(os.path.join(RAW, f'{self.name}-mouse.json'), 'w'))
        self.t0 = None
        print(f'✓ {self.name}')

    def shot(self, path):
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'x11grab', '-draw_mouse', '0', '-video_size', self.size, '-i', DISPLAY, '-frames:v', '1', path])


def _emote_methods():
    def wheel_open(self, emote):
        """Opens the emote wheel (a tap on H) and turns it to the page of `emote`; returns the key (1–8) of its slice."""
        i = EMOTES.index(emote)
        page, slot = divmod(i, 8)
        tick = 0.05 * self.slow
        self.tap('h', 0.07)                              # a quick tap: the wheel stays open and waits for a key or a click
        time.sleep(max(0.5, 2.2 * tick))                 # the screen opens on a game tick
        turns = (page - self.page) % 3
        for _ in range(turns):
            self.tap('e', 0.03)
            time.sleep(0.5)
        self.page = page
        return str(slot + 1)

    def emote(self, emote):
        """Plays an emote through the real wheel (H, the page, the slice's number key). With a recording running the
        moment of the pick is noted as the mark 'pick' (game seconds since the recording started)."""
        key = self.wheel_open(emote)
        if self.t0 is not None:
            self.marks['pick'] = self.now()
        self.tap(key, 0.03)

    def camera(self, yaw, pitch, seconds=0.1):
        """Freelook camera to (yaw, pitch) degrees from the front of the player: yaw + = the camera goes to the player's
        left hand side (the viewer's right), pitch + = the camera rises and looks down. The first call switches Freelook on
        (left Alt, toggle mode: the camera starts behind the player) and swings it round to the front."""
        if self.cam is None:
            self.tap('alt', 0.1)
            time.sleep(max(0.5, 0.1 * self.slow))
            self.turn(180, 0, seconds)
            self.cam = [0.0, 0.0]
        self.turn(yaw - self.cam[0], pitch - self.cam[1], seconds)
        self.cam = [float(yaw), float(pitch)]

    MC.page = 0
    MC.cam = None
    MC.camera = camera
    MC.marks = {}
    MC.wheel_open = wheel_open
    MC.emote = emote


_emote_methods()


def smooth(t, a, b):
    """0 before a, 1 after b, smooth in between."""
    if t <= a:
        return 0.0
    if t >= b:
        return 1.0
    x = (t - a) / (b - a)
    return x * x * (3 - 2 * x)
