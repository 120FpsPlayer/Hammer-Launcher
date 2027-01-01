"""A stand-in for Hammer's website friends API (HTTPS on localhost) for the live test: logs what the client sends
(header names and whether the sign-in token / session came, never their values) and answers a fixed list."""
import json, ssl, sys, time
from http.server import BaseHTTPRequestHandler, HTTPServer

LOG = open(sys.argv[2], 'a', buffering=1)
now = lambda: int(time.time() * 1000)
MC = lambda n: (n * 32)[:32]
state = {'calls': [{'mc': MC('a1'), 'name': 'Ala', 'server': 'play.example.com', 'at': now()}], 'incoming': [{'mc': MC('d4'), 'name': 'Darek', 'at': now()}]}

def friends():
    return {'me': {'mc': '0123456789abcdef0123456789abcdef', 'name': 'HammerGracz'},
            'friends': [
                {'mc': MC('a1'), 'name': 'Ala', 'status': 'playing', 'server': 'survival.example.pl', 'hosting': None, 'since': 1, 'seen': now()},
                {'mc': MC('b2'), 'name': 'Bartek', 'status': 'playing', 'server': 'localhost:25565', 'hosting': None, 'since': 1, 'seen': now()},
                {'mc': MC('c3'), 'name': 'Celina', 'status': 'online', 'server': '', 'hosting': None, 'since': 1, 'seen': now()},
                {'mc': MC('e5'), 'name': 'Franek', 'status': 'offline', 'server': '', 'hosting': None, 'since': 1, 'seen': now() - 3 * 3600_000}],
            'incoming': state['incoming'], 'outgoing': [{'mc': MC('f6'), 'name': 'Gosia', 'at': now()}], 'calls': state['calls']}

import hashlib, os
from urllib.parse import urlparse, parse_qs
def acc(name):
    h = hashlib.md5(name.encode()).hexdigest()
    return h[:12] + '4' + h[13:16] + '8' + h[17:]
def people():
    """state.json: {"Ala": {"look": {...}, "emote": {"emote": "dance", "at": ms}, "trick": {"trick": "sit", "at": ms}}}"""
    try: return {acc(n): v for n, v in json.load(open('state.json')).items()}
    except Exception: return {}
def going(p, what):
    v = p.get(what)
    if not v: return None
    o = dict(v); o['ago'] = now() - o.pop('at'); return o

class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def answer(self, code, body):
        data = json.dumps(body).encode()
        self.send_response(code)
        self.send_header('content-type', 'application/json')
        self.send_header('content-length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def handle_any(self):
        length = int(self.headers.get('content-length') or 0)
        body = json.loads(self.rfile.read(length) or b'{}') if length else {}
        token = self.headers.get('x-minecraft-token')
        session = self.headers.get('x-hammer-session')
        LOG.write(f"{self.command} {self.path} ua={self.headers.get('user-agent')} token={'yes(len %d)' % len(token) if token else 'no'} session={'S1' if session == 'S1' else ('other' if session else 'no')} body={json.dumps(body)}\n")
        if self.path == '/api/launcher/session' and self.command == 'POST':
            return self.answer(200, {'session': 'S1', 'mc': '0123456789abcdef0123456789abcdef', 'name': 'HammerGracz', 'until': now() + 7 * 86400_000})
        if self.path == '/api/launcher/friends':
            if session != 'S1':
                return self.answer(401, {'error': 'Sesja launchera wygasła – zaloguj się ponownie.'})
            if self.command == 'POST':
                if 'name' in body:
                    return self.answer(200, {'state': 'sent', 'name': body['name']})
                if body.get('action') == 'call':
                    return self.answer(200, {'state': 'called', 'name': 'Celina'})
                if body.get('action') == 'dismiss':
                    state['calls'] = [c for c in state['calls'] if c['mc'] != body.get('mc')]
                if body.get('action') in ('accept', 'decline'):
                    state['incoming'] = []
            return self.answer(200, friends())
        if self.path == '/api/launcher/emote' and self.command == 'POST':
            if session != 'S1':
                return self.answer(401, {'error': 'Sesja launchera wygasła – zaloguj się ponownie.'})
            state['emote'] = body.get('emote')
            return self.answer(200, {'ok': True, 'emote': body.get('emote')})
        q = parse_qs(urlparse(self.path).query); P = people(); of = [u for u in (body.get('uuids') if isinstance(body.get('uuids'), list) else q.get('uuids', [''])[0].split(',')) if u in P]
        if self.path == '/api/launcher/trick' and self.command == 'POST':
            return self.answer(200, {'ok': True})
        if self.path.startswith('/api/launcher/accounts'):
            names = json.load(open('state.json')) if os.path.exists('state.json') else {}
            return self.answer(200, {'accounts': {n: acc(n) for n in q.get('names', [''])[0].split(',') if n in names}})
        if self.path.startswith('/api/launcher/emotes'):
            if os.path.exists('quiet'): return self.answer(503, {'error': 'busy'})      # (the film remote plays the crew itself: nothing may take its emotes away)
            return self.answer(200, {'emotes': {u: going(P[u], 'emote') for u in of if P[u].get('emote')}, 'tricks': {u: going(P[u], 'trick') for u in of if P[u].get('trick')},
                                     'reactions': {u: going(P[u], 'reaction') for u in of if P[u].get('reaction')}})
        if self.path.startswith('/api/launcher/presence'):
            return self.answer(200, {'players': {u: 'p' for u in of}})
        if self.path.startswith('/api/launcher/capes'):
            return self.answer(200, {'capes': {}, 'looks': {u: P[u].get('look', {}) for u in of}})
        return self.answer(404, {'error': 'Nie znaleziono'})

    do_GET = do_POST = do_PUT = handle_any

srv = HTTPServer(('127.0.0.1', int(sys.argv[1])), H)
ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
ctx.load_cert_chain('cert.pem', 'key.pem')
srv.socket = ctx.wrap_socket(srv.socket, server_side=True)
srv.serve_forever()
