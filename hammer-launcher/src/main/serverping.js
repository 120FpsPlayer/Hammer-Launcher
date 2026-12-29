'use strict';

/**
 * Minecraft server status (Server List Ping, 1.7+): online players, version, MOTD and latency – the same thing the
 * multiplayer screen shows. Follows SRV records (_minecraft._tcp.host) like the game does.
 */

const net = require('node:net');
const dns = require('node:dns').promises;

function varInt(n) {
  const out = [];
  let v = n >>> 0;
  do {
    let b = v & 0x7f;
    v >>>= 7;
    if (v) b |= 0x80;
    out.push(b);
  } while (v);
  return Buffer.from(out);
}

function readVarInt(buf, offset = 0) {
  let value = 0;
  let shift = 0;
  let i = offset;
  for (;;) {
    if (i >= buf.length) return null;
    const b = buf[i++];
    value |= (b & 0x7f) << shift;
    if (!(b & 0x80)) return { value, size: i - offset };
    shift += 7;
    if (shift > 35) throw new Error('VarInt too big');
  }
}

function packet(id, ...parts) {
  const body = Buffer.concat([varInt(id), ...parts]);
  return Buffer.concat([varInt(body.length), body]);
}

function mcString(s) {
  const b = Buffer.from(s, 'utf8');
  return Buffer.concat([varInt(b.length), b]);
}

/** Chat component / § codes → plain text. */
function motdText(d) {
  if (d == null) return '';
  if (typeof d === 'string') return d.replace(/§[0-9a-fk-or]/gi, '');
  return `${motdText(d.text ?? '')}${(d.extra ?? []).map(motdText).join('')}`.replace(/§[0-9a-fk-or]/gi, '');
}

const MAX_ANSWER = 1024 * 1024; // a status with a favicon is tens of kilobytes

/**
 * How long the SRV record is waited for. Some routers and resolvers drop such questions without a word, and Node then asks for
 * half a minute – while the server itself would have answered at once.
 */
const SRV_MS = 2500; // (a line with a ping of half a second still gets its answer through)
const srvOf = (name) => new dns.Resolver({ timeout: SRV_MS, tries: 1 }).resolveSrv(name);
/** …and never longer than that, whatever the resolver makes of its own limit. */
function inTime(promise, ms) {
  let timer;
  return Promise.race([promise, new Promise((_, reject) => (timer = setTimeout(reject, ms, new Error('SRV: no answer'))))]).finally(() => clearTimeout(timer));
}

async function resolveTarget(address, { resolveSrv = srvOf, srvMs = SRV_MS } = {}) {
  const m = /^\s*([^:\s]+)(?::(\d{1,5}))?\s*$/.exec(String(address ?? ''));
  if (!m) throw new Error('Nieprawidłowy adres serwera.');
  const host = m[1];
  if (m[2] && !(Number(m[2]) >= 1 && Number(m[2]) <= 65535)) throw new Error('Nieprawidłowy adres serwera.');
  if (m[2]) return { host, port: Number(m[2]), shownHost: host };
  try {
    const [srv] = await inTime(resolveSrv(`_minecraft._tcp.${host}`), srvMs);
    if (srv) return { host: srv.name, port: srv.port, shownHost: host };
  } catch {
    // no SRV record (or nobody who tells) – the default port
  }
  return { host, port: 25565, shownHost: host };
}

/**
 * { online, players: { online, max, sample }, version, motd, favicon, latency } – online:false on failure. An address DNS
 * sends on to another one (an SRV record) is asked by the name the player typed, as the game's list does it, and when that
 * gets no answer by the name it leads to, as joining does: playit.gg finds a server by its own name only, so „Mój serwer”
 * under moj-survival.hammerclient.com looked offline.
 */
async function ping(address, { timeout = 5000, protocol = 767, resolveSrv, srvMs } = {}) {
  let target;
  try {
    target = await resolveTarget(address, { resolveSrv, srvMs });
  } catch (err) {
    return { online: false, error: err.message };
  }
  const first = await ask(target, { timeout, protocol });
  return first.online || target.shownHost === target.host ? first : ask({ ...target, shownHost: target.host }, { timeout, protocol });
}

/** One connection: the question and its answer. */
function ask(target, { timeout, protocol }) {
  return new Promise((resolve) => {
    let asked = 0; // when the question left – connecting has taken a round trip of its own, and the game's list does not count it
    const socket = net.createConnection({ host: target.host, port: target.port });
    let data = Buffer.alloc(0);
    const done = (result) => {
      socket.destroy();
      resolve(result);
    };
    socket.setTimeout(timeout, () => done({ online: false, error: 'Serwer nie odpowiada.' }));
    // A server that answers a byte at a time never goes quiet: the whole ping has its own limit, and so has the answer.
    const whole = setTimeout(() => done({ online: false, error: 'Serwer nie odpowiada.' }), timeout * 3);
    // (a server that is just starting takes the connection and hangs up without a word)
    socket.once('close', () => (clearTimeout(whole), resolve({ online: false, error: 'Serwer nie odpowiada.' })));
    socket.on('error', () => done({ online: false, error: 'Serwer jest offline.' }));
    socket.on('connect', () => {
      const port = Buffer.alloc(2);
      port.writeUInt16BE(target.port);
      asked = Date.now();
      socket.write(packet(0x00, varInt(protocol), mcString(target.shownHost), port, varInt(1)));
      socket.write(packet(0x00));
    });
    socket.on('data', (chunk) => {
      data = Buffer.concat([data, chunk]);
      if (data.length > MAX_ANSWER) return done({ online: false, error: 'Serwer nie odpowiada.' });
      try {
        const len = readVarInt(data);
        if (!len || data.length < len.size + len.value) return;
        const id = readVarInt(data, len.size);
        const strLen = readVarInt(data, len.size + id.size);
        const start = len.size + id.size + strLen.size;
        const json = JSON.parse(data.subarray(start, start + strLen.value).toString('utf8'));
        done({
          online: true,
          latency: Date.now() - asked,
          version: json.version?.name ?? null,
          protocol: json.version?.protocol ?? null,
          players: { online: json.players?.online ?? 0, max: json.players?.max ?? 0, sample: (json.players?.sample ?? []).map((p) => p.name).slice(0, 12) },
          motd: motdText(json.description).trim(),
          favicon: typeof json.favicon === 'string' && json.favicon.startsWith('data:image/png;base64,') ? json.favicon : null,
        });
      } catch {
        done({ online: false, error: 'Nieprawidłowa odpowiedź serwera.' });
      }
    });
  });
}

module.exports = { ping, motdText, varInt, readVarInt, packet, mcString };
