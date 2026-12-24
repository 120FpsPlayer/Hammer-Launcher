"""Live test only: players who just stand there. They join an offline server with the least a client has to say (the packet
numbers come from the server's own report, reports/<version>/packets.json).   python3 bots.py <version> <port> Name1 Name2 …"""
import json, os, socket, struct, sys, threading, time, uuid, hashlib, zlib
V, PORT, NAMES = sys.argv[1], int(sys.argv[2]), sys.argv[3:]
P = json.load(open(os.path.join(sys.path[0], 'live', 'reports', 'packets.json')))
PROTO = {'1.21.11': 774}[V]
if PROTO is None:
    PROTO = int(open(os.path.join(sys.path[0], 'reports', V, 'protocol')).read())
def ids(state, way): return {k.split(':')[1]: v['protocol_id'] for k, v in P[state][way].items()}
IN = {s: {v: k for k, v in ids(s, 'clientbound').items()} for s in ('login', 'configuration', 'play')}
OUT = {s: ids(s, 'serverbound') for s in ('handshake', 'login', 'configuration', 'play')}
def var(n):
    n &= 0xFFFFFFFF; o = b''
    while True:
        b = n & 127; n >>= 7
        o += bytes([b | (128 if n else 0)])
        if not n: return o
def text(s): b = s.encode(); return var(len(b)) + b
class Bot:
    def __init__(self, name):
        self.name, self.state, self.pack, self.later = name, 'login', -1, -1
        self.s = socket.create_connection(('127.0.0.1', PORT)); self.buf = b''
        d = hashlib.md5(('OfflinePlayer:' + name).encode()).digest(); d = bytearray(d); d[6] = d[6] & 15 | 48; d[8] = d[8] & 63 | 128; self.id = bytes(d)
        self.send('handshake', 'intention', var(PROTO) + text('127.0.0.1') + struct.pack('>H', PORT) + var(2))
        self.send('login', 'hello', text(name) + self.id)
    def send(self, state, name, body=b''):
        data = var(OUT[state][name]) + body
        if self.pack >= 0: data = var(0) + data
        self.s.sendall(var(len(data)) + data)
    def take(self, n):
        while len(self.buf) < n:
            c = self.s.recv(65536)
            if not c: raise EOFError
            self.buf += c
        o, self.buf = self.buf[:n], self.buf[n:]
        return o
    def tvar(self):
        n = i = 0
        while True:
            b = self.take(1)[0]; n |= (b & 127) << i; i += 7
            if b < 128: return n
    def read(self):
        data = self.take(self.tvar()); at = [0]
        def rv(d):
            n = i = 0
            while True:
                b = d[at[0]]; at[0] += 1; n |= (b & 127) << i; i += 7
                if b < 128: return n
        if self.pack >= 0:
            size = rv(data); data = data[at[0]:]; at[0] = 0
            if size: data = zlib.decompress(data)
        i = rv(data)
        return IN[self.state].get(i, str(i)), data[at[0]:], rv, at
    def run(self):
        try:
            while True:
                name, d, rv, at = self.read(); at[0] = 0
                if name.endswith('disconnect'): print(self.name, 'kicked', self.state, d[:200], flush=True); return
                if self.state == 'login':
                    if name in ('login_compression', 'setup_compression'):
                        # (from 26.4 on it starts only behind the acknowledgement)
                        self.later = rv(d)
                        self.pack = self.later
                    elif name in ('login_finished', 'game_profile'): self.send('login', 'login_acknowledged'); self.state = 'configuration'; self.pack = self.later; self.send('configuration', 'client_information', text('pl_pl') + bytes([2]) + var(0) + b'\x01\x7f' + var(1) + b'\x00\x01' + (var(0) if V != '1.21.1' else b''))
                    elif name == 'apply_options': self.send('login', 'options_applied')
                elif self.state == 'configuration':
                    if name == 'select_known_packs': self.send('configuration', name, d)
                    elif name == 'keep_alive': self.send('configuration', name, d)
                    elif name == 'ping': self.send('configuration', 'pong', d)
                    elif name == 'finish_configuration': self.send('configuration', name); self.state = 'play'; print(self.name, 'in', flush=True)
                    elif name == 'code_of_conduct': self.send('configuration', 'accept_code_of_conduct')
                else:
                    if name == 'keep_alive': self.send('play', name, d)
                    elif name == 'ping': self.send('play', 'pong', d)
                    elif name == 'chunk_batch_finished': self.send('play', 'chunk_batch_received', struct.pack('>f', 20))
                    elif name == 'player_position':
                        t = rv(d); k = at[0]; self.send('play', 'accept_teleportation', var(t) + b'')
                        if 'player_loaded' in OUT['play']: self.send('play', 'player_loaded')
        except (EOFError, OSError) as e: print(self.name, 'gone', repr(e), flush=True)
for n in NAMES:
    b = Bot(n); threading.Thread(target=b.run, daemon=True).start(); print(n, b.id.hex(), flush=True); time.sleep(.4)
while True: time.sleep(5)
