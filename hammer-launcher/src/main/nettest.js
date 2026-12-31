'use strict';

/**
 * „Test internetu” (Serwery → „Test internetu”): about fifteen seconds of measuring, piece by piece along the way a game's data takes – the
 * computer, the Wi-Fi or the cable to the router, the internet behind it, the servers – so that the judge (renderer/js/netjudge.js) can say WHICH of
 * them lags. Nothing is sent anywhere: the results stay in the window. Only the names below are asked, besides the player's own servers:
 *
 *   the router        ping (Windows' own ping.exe; the address of the router from „route print”)
 *   the internet      how long a connection takes: 1.1.1.1 (Cloudflare), Modrinth, Mojang, hammerclient.com
 *   names (DNS)       how long the internet's phone book takes for those names
 *   the speed         a few megabytes of Minecraft itself from Mojang, four seconds at most
 *
 * What Windows prints is read without knowing its language: a line of an answer has „TTL=” and milliseconds, the strength of Wi-Fi a per cent sign.
 */

const os = require('node:os');
const net = require('node:net');
const dns = require('node:dns');
const path = require('node:path');
const { execFile } = require('node:child_process');

const HOSTS = ['api.modrinth.com', 'piston-meta.mojang.com', 'hammerclient.com'];
const NEAR = '1.1.1.1';
const FILE = 'https://piston-data.mojang.com/v1/objects/a7e5a6024bfd3cd614625aa05629adf760020304/client.jar'; // Minecraft 1.21.4, 28 MB – cut off long before its end
const PINGS = 10;
const CONNECT_MS = 1500;
const SPEED_MS = 4000;
const SPEED_BYTES = 16 * 1024 * 1024;
const SERVER_PINGS = 5;
const MAX_OWN = 6;
const MAX_FEATURED = 2;
/** The addresses phones and Windows' own „hotspot” give themselves. */
const HOTSPOTS = [/^192\.168\.43\./, /^172\.20\.10\./, /^192\.168\.137\./, /^192\.168\.49\./];

const median = (list) => {
  const s = [...list].sort((a, b) => a - b);
  return s.length ? (s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null;
};
const round = (v) => (v === null ? null : Math.round(v * 10) / 10);
/** { ms, jitter (how much one answer differs from the next), worst, loss (0–1), sent } of the times of `sent` questions. */
function sum(times, sent) {
  const steps = times.slice(1).map((t, i) => Math.abs(t - times[i]));
  return { ms: round(median(times)), jitter: round(steps.length ? steps.reduce((n, x) => n + x, 0) / steps.length : 0), worst: round(times.length ? Math.max(...times) : null), loss: sent ? Math.round(((sent - Math.min(sent, times.length)) / sent) * 100) / 100 : 0, sent };
}

/* ── what the system prints ── */
/** The times of ping's answers, in ms – Windows in any language, Linux, macOS. „<1ms” counts as half of one. */
function pingTimes(text) {
  return String(text).split(/\r?\n/).filter((l) => /ttl[=: ]\s*\d+/i.test(l)).map((l) => {
    const m = /([=<])\s*(\d+(?:[.,]\d+)?)\s*ms/i.exec(l);
    return m ? (m[1] === '<' ? 0.5 : Number(m[2].replace(',', '.'))) : null;
  }).filter((x) => x !== null);
}
/**
 * The router and the computer's own address on the way out: { gateway, local, vpn }. Windows „route print -4”: the lines „0.0.0.0 0.0.0.0 <router>
 * <own address> <cost>”; a VPN takes the way with a lower cost and names no router. Linux „ip -4 route”.
 */
function wayOut(text, platform = process.platform) {
  const ip = String.raw`(\d{1,3}(?:\.\d{1,3}){3})`;
  if (platform === 'win32') {
    const lines = String(text).split(/\r?\n/);
    const rows = lines.map((l) => new RegExp(String.raw`^\s*0\.0\.0\.0\s+0\.0\.0\.0\s+(\S.*?)\s+${ip}\s+(\d+)\s*$`).exec(l)).filter(Boolean).map((m) => ({ gateway: /^\d+(\.\d+){3}$/.test(m[1]) ? m[1] : null, local: m[2], cost: Number(m[3]) })).sort((a, b) => a.cost - b.cost);
    // (half of the internet each: how WireGuard and OpenVPN take the whole way without touching the old one)
    const halves = lines.some((l) => /^\s*0\.0\.0\.0\s+128\.0\.0\.0\s/.test(l)) && lines.some((l) => /^\s*128\.0\.0\.0\s+128\.0\.0\.0\s/.test(l));
    const real = rows.find((r) => r.gateway);
    return { gateway: real?.gateway ?? null, local: real?.local ?? rows[0]?.local ?? null, vpn: halves || Boolean(rows.length && !rows[0].gateway) };
  }
  const rows = String(text).split('\n').map((l) => /^default(?:\s+via\s+(\S+))?\s+dev\s+(\S+)(?:.*?metric\s+(\d+))?/.exec(l)).filter(Boolean).map((m) => ({ gateway: m[1] ?? null, dev: m[2], cost: Number(m[3] ?? 0) })).sort((a, b) => a.cost - b.cost);
  const real = rows.find((r) => r.gateway);
  return { gateway: real?.gateway ?? null, local: null, dev: real?.dev ?? null, vpn: Boolean(rows[0] && (!rows[0].gateway || /^(tun|wg|ppp|nordlynx)/.test(rows[0].dev))) };
}
/**
 * „netsh wlan show interfaces” → { signal (%), band: '2.4' | '5' | '6' | null } of the connected card, null without one. The name of the network
 * and the addresses are read by nobody.
 */
function wifiOf(text) {
  const lines = String(text).split(/\r?\n/);
  const signal = lines.map((l) => /:\s*(\d{1,3})\s*%\s*$/.exec(l)?.[1]).find(Boolean);
  if (!signal) return null;
  const ghz = lines.map((l) => /:\s*(2[.,]4|5|6)\s*GHz/i.exec(l)?.[1]).find(Boolean);
  const channel = Number(lines.map((l) => /^\s*(?:Channel|Kana\S*|Canal\S*|Canale)\s*:\s*(\d{1,3})\s*$/i.exec(l)?.[1]).find(Boolean) ?? NaN);
  return { signal: Math.min(100, Number(signal)), band: ghz ? ghz.replace(',', '.') : channel <= 14 ? '2.4' : channel > 14 ? '5' : null };
}
const WIRELESS = /wi-?fi|wlan|wireless|bezprzew|^wl/i;
const CABLE = /ethernet|^eth|^en[opsx]|lokaln|local area/i;
/** Wi-Fi or cable, from the name of the card that has the computer's own address on the way out. */
function cardOf(way, interfaces) {
  const name = way.dev ?? Object.entries(interfaces).find(([, list]) => list?.some((a) => a.address === way.local))?.[0] ?? '';
  return WIRELESS.test(name) ? 'wifi' : CABLE.test(name) ? 'cable' : 'unknown';
}

/* ── measuring ── */
/** What a program of the system prints. (Ten pings take nine seconds; latin1: only digits and signs are read, whatever the system's letters are.) */
const system = (file) => (process.platform === 'win32' ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', file) : file); // Windows' own, never one of that name from another folder
const print = (file, args) => new Promise((resolve, reject) => execFile(system(file), args, { windowsHide: true, timeout: 25_000, encoding: 'latin1' }, (err, stdout) => (err ? reject(Object.assign(err, { stdout })) : resolve(stdout))));
function connectTime(host, port = 443, ms = CONNECT_MS) {
  return new Promise((resolve) => {
    const began = performance.now();
    const socket = net.connect({ host, port });
    const end = (v) => {
      clearTimeout(timer);
      socket.destroy();
      resolve(v);
    };
    const timer = setTimeout(end, ms, null);
    socket.once('connect', () => end(performance.now() - began));
    socket.once('error', () => end(null));
  });
}
function cpuNow() {
  const all = os.cpus().map((c) => c.times);
  const of = (fn) => all.reduce((n, t) => n + fn(t), 0);
  return { busy: of((t) => t.user + t.nice + t.sys + t.irq), all: of((t) => t.user + t.nice + t.sys + t.irq + t.idle) };
}

/**
 * run(file, args) → what a program of the system prints; ping(address) → serverping.js; the rest are stand-ins for the tests.
 */
function createNetTest({ run = print, ping, fetchFn = (...a) => fetch(...a), platform = process.platform, connect = connectTime, resolver = () => new dns.promises.Resolver({ timeout: 2000, tries: 1 }), lookup = dns.promises.lookup, interfaces = os.networkInterfaces, cpu = cpuNow, memory = () => ({ free: os.freemem(), total: os.totalmem() }), sleep = (ms) => new Promise((r) => setTimeout(r, ms)), clock = () => performance.now(), now = Date.now }) {
  let running = null;
  const ask = (file, args) => Promise.resolve().then(() => run(file, args)).catch((err) => String(err?.stdout ?? '')); // (ping ends with an error when nobody answered – what it printed counts all the same)

  async function link() {
    const win = platform === 'win32';
    const way = wayOut(await ask(win ? 'route.exe' : 'ip', win ? ['print', '-4'] : ['-4', 'route']), platform);
    const wifi = win ? wifiOf(await ask('netsh.exe', ['wlan', 'show', 'interfaces'])) : null;
    let kind = cardOf(way, interfaces());
    if (kind === 'unknown' && wifi) kind = 'wifi';
    return { ...way, kind, signal: kind === 'wifi' ? (wifi?.signal ?? null) : null, band: kind === 'wifi' ? (wifi?.band ?? null) : null, hotspot: HOTSPOTS.some((h) => h.test(way.gateway ?? '')) };
  }
  async function router(gateway) {
    if (!gateway) return null;
    const args = platform === 'win32' ? ['-n', String(PINGS), '-w', '1000', gateway] : ['-n', '-c', String(PINGS), '-i', '0.7', '-W', '1', gateway];
    const times = pingTimes(await ask(platform === 'win32' ? 'ping.exe' : 'ping', args));
    return times.length ? sum(times, PINGS) : null; // no answer at all: many routers simply do not answer a ping – that says nothing about them
  }
  async function names() {
    const r = resolver();
    const times = [];
    let failed = 0;
    for (const host of HOSTS) {
      const began = clock();
      const ok = await r.resolve4(host).then(() => true, () => lookup(host).then(() => true, () => false));
      if (ok) times.push(clock() - began);
      else failed += 1;
    }
    return { ms: round(median(times)), failed, asked: HOSTS.length };
  }
  async function internet(rounds) {
    const near = [];
    const far = [];
    let farSent = 0;
    for (let i = 0; i < rounds; i += 1) {
      const host = HOSTS[i % HOSTS.length];
      const [a, b] = await Promise.all([connect(NEAR, 443), connect(host, 443), sleep(900)]);
      if (a !== null) near.push(a);
      farSent += 1;
      if (b !== null) far.push(b);
    }
    // (a network that lets 1.1.1.1 through nowhere – a school, some providers: the others speak for the internet)
    const of = near.length || !far.length ? sum(near, rounds) : sum(far, farSent);
    return { ...of, ok: near.length + far.length > 0 };
  }
  /** Megabits a second – and how long a connection takes while the line is full: what a brother's film does to a game. */
  async function speed() {
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), SPEED_MS + 3000);
    timer.unref?.();
    const busy = [];
    let bytes = 0;
    let began = null;
    let last = null;
    try {
      const res = await fetchFn(FILE, { signal: stop.signal });
      if (!res.ok || !res.body) return null;
      let on = true;
      const beside = (async () => {
        await sleep(500);
        for (let i = 0; i < 4 && on; i += 1) {
          const t = await connect(NEAR, 443);
          if (t !== null && on) busy.push(t);
          await sleep(400);
        }
      })();
      for await (const part of res.body) {
        began ??= clock(); // from the first piece on: the way there is not the speed
        last = clock();
        if (last > began) bytes += part.length;
        if (last - began > SPEED_MS || bytes > SPEED_BYTES) break;
      }
      on = false;
      beside.catch(() => null);
    } catch {
      if (bytes < 256 * 1024) return null;
    } finally {
      clearTimeout(timer);
      stop.abort();
    }
    const seconds = (last - began) / 1000;
    return seconds > 0.05 ? { mbps: round((bytes * 8) / seconds / 1e6), loaded: round(median(busy)) } : null;
  }
  async function server(s) {
    const times = [];
    for (let i = 0; i < SERVER_PINGS; i += 1) {
      const r = await ping(s.address, { timeout: 2500 }).catch(() => null);
      if (r?.online && Number.isFinite(r.latency)) times.push(r.latency);
      else if (i === 1 && !times.length) break; // twice nothing: it is off
      if (i + 1 < SERVER_PINGS) await sleep(250);
    }
    return { ...s, online: times.length > 0, ...sum(times, times.length ? SERVER_PINGS : 0) };
  }

  /**
   * servers: [{ name, address, own }]. onStep(id, result): 'link' | 'router' | 'internet' | 'servers' | 'speed' as each is there. Two clicks: one test.
   */
  function start({ servers = [], onStep = () => {} } = {}) {
    running ??= (async () => {
      const own = servers.filter((s) => s.own).slice(0, MAX_OWN);
      const asked = [...own, ...servers.filter((s) => !s.own && !own.some((o) => o.address.toLowerCase() === s.address.toLowerCase())).slice(0, MAX_FEATURED)];
      const before = cpu();
      const way = await link();
      onStep('link', way);
      const [toRouter, out, book, list] = await Promise.all([
        router(way.gateway).then((r) => (onStep('router', r), r)),
        internet(PINGS).then((r) => (onStep('internet', r), r)),
        names(),
        Promise.all(asked.map(server)).then((r) => (onStep('servers', r), r)),
      ]);
      const after = cpu();
      const mem = memory();
      const fast = out.ok ? await speed() : null;
      onStep('speed', fast);
      const { gateway, local, dev, ...shown } = way; // the addresses stay here
      return {
        at: now(),
        link: { ...shown, known: Boolean(gateway) },
        router: toRouter,
        internet: out,
        dns: book,
        speed: fast,
        servers: list,
        computer: { cpu: after.all > before.all ? Math.round(((after.busy - before.busy) / (after.all - before.all)) * 100) / 100 : null, freeMb: Math.round(mem.free / 1048576), totalMb: Math.round(mem.total / 1048576) },
      };
    })().finally(() => (running = null));
    return running;
  }
  return { start };
}

module.exports = { createNetTest, connectTime, pingTimes, wayOut, wifiOf, cardOf, sum, HOSTS, NEAR, PINGS };
