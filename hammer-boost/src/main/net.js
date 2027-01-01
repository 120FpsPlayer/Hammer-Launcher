'use strict';

/**
 * Everything about ping. Nothing is sent anywhere but the questions themselves.
 *   servers(list)     how far each server of a game is (a few questions each)
 *   watch(target)     one question a second to one server – the live graph
 *   where(target)     „Gdzie jest lag?”: router, provider, internet and server asked at the same time for ~30 s → who is to blame
 *   load()            ping while the line is full (bufferbloat), first downloading, then sending: what somebody's film or a backup does to a game
 *   dns()             which phone book of the internet answers fastest
 * What Windows' ping prints is read without knowing its language: an answer has „TTL=” and milliseconds.
 */

const net = require('node:net');
const dns = require('node:dns');
const path = require('node:path');
const https = require('node:https');
const { randomBytes } = require('node:crypto');
const { spawn } = require('node:child_process');
const { run, system, WIN, pool } = require('./sys');

const NEAR = '1.1.1.1';
const LOAD_URLS = ['https://speed.cloudflare.com/__down?bytes=80000000', 'https://proof.ovh.net/files/100Mb.dat'];
const UP_URL = 'https://speed.cloudflare.com/__up';
const RESOLVERS = [
  { id: 'cloudflare', name: 'Cloudflare', servers: ['1.1.1.1', '1.0.0.1'], note: 'Szybki, nie zapisuje historii' },
  { id: 'google', name: 'Google', servers: ['8.8.8.8', '8.8.4.4'], note: 'Szybki i niezawodny' },
  { id: 'quad9', name: 'Quad9', servers: ['9.9.9.9', '149.112.112.112'], note: 'Blokuje znane strony z wirusami' },
];
const NAMES = ['epicgames.com', 'steamcommunity.com', 'riotgames.com', 'discord.com', 'youtube.com', 'hammerclient.com', 'ea.com', 'roblox.com', 'twitch.tv', 'nvidia.com', 'ubisoft.com', 'wikipedia.org'];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const median = (l) => {
  const s = [...l].sort((a, b) => a - b);
  return s.length ? (s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null;
};
const round = (v) => (v === null || v === undefined ? null : Math.round(v * 10) / 10);
/** times: ms, null = lost → { ms (the middle one), jitter, worst, best, loss %, sent } */
function sum(times) {
  const got = times.filter((t) => t !== null);
  const steps = got.slice(1).map((t, i) => Math.abs(t - got[i]));
  return { ms: round(median(got)), jitter: round(steps.length ? steps.reduce((a, b) => a + b, 0) / steps.length : 0), worst: got.length ? round(Math.max(...got)) : null, best: got.length ? round(Math.min(...got)) : null, spikes: got.filter((t) => t - median(got) > 30).length, loss: times.length ? Math.round(((times.length - got.length) / times.length) * 100) : 0, sent: times.length };
}
/** One line of ping: a number of ms, null = this one was lost, undefined = not an answer at all (a header, a summary). */
function pingLine(line) {
  if (/ttl[=: ]\s*\d+/i.test(line)) {
    // (the unit is „ms” in most languages, „мс” in some: the number that stands right before the TTL)
    const m = /([=<])\s*(\d+(?:[.,]\d+)?)\s*[^\s\d]{0,4}\s+ttl/i.exec(line) ?? /([=<])\s*(\d+(?:[.,]\d+)?)\s*ms/i.exec(line);
    return m ? (m[1] === '<' ? 0.5 : Number(m[2].replace(',', '.'))) : undefined;
  }
  return undefined;
}
const pingTimes = (text, sent) => {
  const got = String(text).split(/\r?\n/).map(pingLine).filter((x) => x !== undefined);
  return [...got, ...Array.from({ length: Math.max(0, sent - got.length) }, () => null)];
};
const SAFE = /^[a-z0-9:][a-z0-9.:-]{1,120}$/i;

/** How long a connection takes – for servers that do not answer a ping. */
function connectTime(host, port = 443, ms = 1500) {
  return new Promise((resolve) => {
    const began = performance.now();
    const s = net.connect({ host, port, family: 4 });
    const end = (v) => {
      clearTimeout(timer);
      s.destroy();
      resolve(v);
    };
    const timer = setTimeout(end, ms, null);
    s.once('connect', () => end(performance.now() - began));
    s.once('error', () => end(null));
  });
}
const lookup = (host) => (net.isIP(host) ? Promise.resolve(host) : dns.promises.lookup(host, { family: 4 }).then((r) => r.address, () => null));

function createNet({ exec = run, fetchFn = (...a) => fetch(...a), connect = connectTime, find = lookup, start = spawn, platform = process.platform, upFn = https.request, loadMs = 9000 } = {}) {
  const win = platform === 'win32';
  const icmp = async (host, n = 4, every = 1) => {
    if (!SAFE.test(host)) return Array(n).fill(null);
    const r = await exec(win ? 'ping.exe' : 'ping', win ? ['-4', '-n', String(n), '-w', '1000', host] : ['-4', '-n', '-c', String(n), '-i', String(Math.max(0.2, every)), '-W', '1', host], { encoding: 'latin1', timeout: n * 1600 + 6000 });
    return pingTimes(r.out, n);
  };
  const tcp = async (host, port, n, gap = 120) => {
    const ip = await find(host);
    if (!ip) return Array(n).fill(null);
    const out = [];
    for (let i = 0; i < n; i += 1) {
      out.push(await connect(ip, port));
      if (i + 1 < n) await sleep(gap);
    }
    return out;
  };

  /* Valve's list of its relays, by city. */
  let relays = null;
  async function relay(pop) {
    relays ??= fetchFn('https://api.steampowered.com/ISteamApps/GetSDRConfig/v1/?appid=730', { signal: AbortSignal.timeout(8000) }).then((r) => r.json()).then((j) => j.pops ?? {});
    let pops;
    try {
      pops = await relays;
    } catch {
      relays = null;
      return null;
    }
    // (big cities are in the list two or three times: fra, fra2…)
    const p = pops[pop]?.relays?.length ? pops[pop] : Object.entries(pops).find(([k, v]) => k.startsWith(pop) && v.relays?.length)?.[1];
    const ip = p?.relays?.[0]?.ipv4;
    return net.isIP(ip ?? '') ? ip : null;
  }

  /** A server of the catalogue, or one the player typed („host” or „host:port”) → { how: 'icmp' | 'tcp', host, port } */
  async function resolve(s) {
    if (s.how === 'sdr') {
      const ip = await relay(s.pop);
      return ip ? { how: 'icmp', host: ip } : null;
    }
    const m = /^([^:\s]+)(?::(\d{1,5}))?$/.exec(String(s.host ?? '').trim());
    if (!m || !SAFE.test(m[1])) return null;
    if (s.how === 'mc') {
      const srv = m[2] ? null : (await dns.promises.resolveSrv(`_minecraft._tcp.${m[1]}`).catch(() => []))[0];
      return { how: 'tcp', host: srv?.name ?? m[1], port: srv?.port ?? Number(m[2] ?? 25565) };
    }
    if (s.how === 'tcp') return { how: 'tcp', host: m[1], port: Number(m[2] ?? 443) };
    return { how: 'icmp', host: m[1], port: Number(m[2]) || null };
  }
  async function one(s, n = 4) {
    const t = await resolve(s);
    if (!t) return { id: s.id, ...sum(Array(n).fill(null)) };
    let times = t.how === 'icmp' ? await icmp(t.host, n) : await tcp(t.host, t.port, n + 1).then((l) => l.slice(1)); // (the first connection wakes the line up)
    if (t.how === 'icmp' && t.port && times.every((x) => x === null)) times = await tcp(t.host, t.port, n);
    return { id: s.id, ...sum(times) };
  }
  const servers = (list, onOne = () => {}) => pool(list, 6, async (s) => {
    const r = await one(s);
    onOne(r);
    return r;
  });

  /** One question a second until stop(); onPing(ms | null). */
  async function watch(target, onPing) {
    const t = await resolve(target);
    if (!t) return null;
    let on = true;
    if (t.how === 'tcp') {
      const ip = await find(t.host);
      (async () => {
        while (on) {
          const began = Date.now();
          const ms = ip ? await connect(ip, t.port, 1000) : null;
          if (on) onPing(round(ms));
          await sleep(Math.max(50, 1000 - (Date.now() - began)));
        }
      })();
      return { stop: () => (on = false) };
    }
    const child = start(win ? system('ping.exe') : 'ping', win ? ['-4', '-t', '-w', '1000', t.host] : ['-4', '-n', '-W', '1', t.host], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    child.on('error', () => null);
    child.stdout.setEncoding('latin1');
    let rest = '';
    let lines = 0;
    child.stdout.on('data', (d) => {
      rest += d;
      const all = rest.split(/\r?\n/);
      rest = all.pop();
      for (const l of all) {
        if (!l.trim()) continue;
        const v = pingLine(l);
        lines += 1;
        if (v !== undefined) on && onPing(round(v));
        else if (lines > 1 && win) on && onPing(null); // (after the header every other line is „no answer” in some language)
      }
    });
    return { stop: () => ((on = false), child.kill()) };
  }

  /** The way out of the house: the router, and the first machine of the provider behind it. */
  async function way() {
    let gateway = null;
    if (win) {
      const r = await exec('route.exe', ['print', '-4'], { encoding: 'latin1' });
      gateway = r.out.split(/\r?\n/).map((l) => /^\s*0\.0\.0\.0\s+0\.0\.0\.0\s+(\d+(?:\.\d+){3})\s+\S+\s+(\d+)\s*$/.exec(l)).filter(Boolean).sort((a, b) => a[2] - b[2])[0]?.[1] ?? null;
    }
    const t = win ? await exec('tracert.exe', ['-4', '-d', '-h', '5', '-w', '600', NEAR], { encoding: 'latin1', timeout: 20_000 }) : { out: '' };
    const hops = t.out.split(/\r?\n/).map((l) => /^\s*(\d+)\s.*?(\d{1,3}(?:\.\d{1,3}){3})\s*$/.exec(l)).filter(Boolean).map((m) => m[2]);
    const provider = hops.find((h) => h !== gateway && h !== NEAR && !/^(192\.168|10\.0\.0|172\.(1[6-9]|2\d|3[01]))\./.test(h)) ?? null;
    return { gateway, provider };
  }

  /** onStep(id, result) as each place is done; ends with the verdict (blame()). */
  async function where(target, onStep = () => {}) {
    const w = await way();
    onStep('way', { router: Boolean(w.gateway), provider: Boolean(w.provider) });
    const N = 30;
    const t = target ? await resolve(target) : null;
    const ask = async (id, job) => {
      const r = job ? sum(await job()) : null;
      const quiet = r && r.loss === 100 ? null : r; // many routers simply do not answer – that says nothing about them
      onStep(id, quiet);
      return quiet;
    };
    const [router, provider, internet, server] = await Promise.all([
      ask('router', w.gateway && (() => icmp(w.gateway, N))),
      ask('provider', w.provider && (() => icmp(w.provider, N))),
      ask('internet', () => icmp(NEAR, N)),
      ask('server', t && (() => (t.how === 'icmp' ? icmp(t.host, N) : tcp(t.host, t.port, N, 850)))),
    ]);
    const parts = { router, provider, internet, server };
    return { ...parts, verdict: blame(parts) };
  }

  /** Ping with the line empty and with it full. onStep({ phase, ms, mbps }) */
  /** Fills the line in one direction until told to stop: { bytes(), began(), stop() }. */
  function fillDown() {
    const stop = new AbortController();
    let bytes = 0;
    let began = null;
    const pull = async (url) => {
      const r = await fetchFn(url, { signal: stop.signal, cache: 'no-store' });
      if (!r.ok || !r.body) throw new Error('no');
      for await (const part of r.body) {
        began ??= performance.now();
        bytes += part.length;
      }
    };
    const jobs = Promise.all([0, 1, 2, 3].map(async () => {
      while (!stop.signal.aborted) {
        let ok = false;
        for (const url of LOAD_URLS) {
          try {
            await pull(url);
            ok = true;
            break;
          } catch {
            if (stop.signal.aborted) return;
          }
        }
        if (!ok) return;
      }
    }));
    return { bytes: () => bytes, began: () => began, stop: async () => (stop.abort(), jobs.catch(() => null)) };
  }
  function fillUp() {
    let bytes = 0;
    let began = null;
    let over = false;
    const open = new Set();
    const junk = randomBytes(64 * 1024); // (random, so nothing on the way can squeeze it)
    const push = (size) => new Promise((done) => {
      const r = upFn(UP_URL, { method: 'POST', headers: { 'content-type': 'application/octet-stream', 'content-length': size } });
      open.add(r);
      const end = (ok) => (open.delete(r), done(ok));
      let sent = 0;
      const more = () => {
        if (over) return r.destroy();
        if (sent >= size) return r.end();
        sent += junk.length;
        return r.write(junk, (err) => {
          if (err) return;
          began ??= performance.now();
          bytes += junk.length;
          setImmediate(more); // (on a very fast line the next piece would otherwise go before anything else here gets its turn)
        });
      };
      r.on('response', (x) => (x.resume(), x.on('end', () => end(x.statusCode < 400)), x.on('error', () => end(false))));
      r.on('error', () => end(false));
      r.on('close', () => end(false));
      more();
    });
    const jobs = Promise.all([0, 1, 2, 3].map(async () => {
      for (let bad = 0; !over && bad < 2;) if (!(await push(384 * junk.length))) bad += 1; // (24 MB at a time)
    }));
    return { bytes: () => bytes, began: () => began, stop: async () => ((over = true), [...open].forEach((r) => r.destroy()), jobs.catch(() => null)) };
  }
  const rate = (f) => (f.began() ? round((f.bytes() * 8) / ((performance.now() - f.began()) / 1000) / 1e6) : null);
  /**
   * How a game fares while this very program fills the line: asked by another program (Windows' own curl), because the limit for sending counts per program –
   * games and curl have a rule of their own, this one has not. Where there is no curl, this program asks itself.
   */
  async function prober() {
    const curl = async () => {
      const r = await exec('curl.exe', ['-4', '-s', '-o', 'NUL', '--connect-timeout', '2.5', '--max-time', '4', '-w', '%{time_connect}', `http://${NEAR}/`], { timeout: 6000 });
      const t = Number(String(r.out).trim().replace(',', '.'));
      return t > 0 ? t * 1000 : null;
    };
    return win && (await curl()) !== null ? curl : () => connect(NEAR, 443, 2500);
  }
  async function quiet(onStep, ask) {
    const calm = [];
    for (let i = 0; i < 12; i += 1) {
      calm.push(await ask());
      onStep({ phase: 'calm', ms: round(calm.at(-1)), i });
      await sleep(130);
    }
    return sum(calm);
  }
  /** Ping while the line is full in one direction. → { full, more, mbps, grade } or null when nothing could be sent. */
  async function under(fill, phase, calm, onStep, ms, ask) {
    const f = fill();
    const full = [];
    const t0 = performance.now();
    await sleep(Math.min(1500, ms / 5));
    while (performance.now() - t0 < ms) {
      full.push(await ask());
      onStep({ phase, ms: round(full.at(-1)), mbps: rate(f), i: full.length });
      await sleep(160);
    }
    const mbps = rate(f);
    await f.stop();
    if (!f.bytes()) return null;
    const b = sum(full);
    if (b.ms === null) return { full: b, more: null, mbps, grade: 'F' };
    const more = round(Math.max(0, b.ms - calm.ms));
    return { full: b, more, mbps, grade: gradeOf(more) };
  }
  /** The line full both ways, one after the other. only: 'up' – just sending, for „and now?” after the limit was set. */
  async function load(onStep = () => {}, { only = null } = {}) {
    const ask = await prober();
    const calm = await quiet(onStep, ask);
    if (calm.ms === null) throw new Error('Internet nie odpowiada.');
    const down = only === 'up' ? null : await under(fillDown, 'full', calm, onStep, loadMs, ask);
    if (!only && !down) throw new Error('Nie udało się pobrać pliku do testu. Sprawdź internet i spróbuj ponownie.');
    if (!only) await sleep(loadMs / 6);
    const up = await under(fillUp, 'up', calm, onStep, loadMs, ask);
    if (only && !up) throw new Error('Nie udało się nic wysłać. Sprawdź internet i spróbuj ponownie.');
    return { calm, ...(down ?? {}), up };
  }

  async function dnsTest(current = [], onOne = () => {}) {
    const mine = current.filter((s) => net.isIP(s));
    const known = RESOLVERS.find((r) => r.servers.includes(mine[0]));
    const list = [...(mine.length && !known ? [{ id: 'current', name: 'Twój obecny', servers: mine, note: 'Od dostawcy lub routera' }] : []), ...RESOLVERS];
    const out = [];
    for (const r of list) {
      const res = new dns.promises.Resolver({ timeout: 1500, tries: 1 });
      res.setServers([r.servers[0]]);
      const times = [];
      for (const name of NAMES) {
        const began = performance.now();
        times.push(await res.resolve4(name).then(() => performance.now() - began, () => null));
      }
      const s = { ...r, ...sum(times), current: r.servers.includes(mine[0]) };
      out.push(s);
      onOne(s);
    }
    return out.sort((a, b) => (a.ms ?? 1e9) - (b.ms ?? 1e9));
  }

  return { servers, one, watch, where, load, dns: dnsTest, resolve, relay, icmp };
}

const gradeOf = (more) => (more <= 5 ? 'A+' : more <= 15 ? 'A' : more <= 35 ? 'B' : more <= 80 ? 'C' : more <= 200 ? 'D' : 'F');

/** Is it bad there? Spikes and losses count, not the distance – and one lost question or one spike in half a minute is nothing. */
const sick = (r) => Boolean(r && (r.loss >= 7 || r.jitter > 8 || (r.spikes ?? 0) >= 3));
/** Who is to blame: the first place on the way where it goes wrong – and everything behind it is wrong too. */
function blame({ router, provider, internet, server }) {
  if (!internet && !server && !router) return { who: 'nobody', level: 'bad', title: 'Brak internetu', text: 'Żaden serwer nie odpowiedział. Sprawdź kabel albo Wi-Fi i uruchom router ponownie.' };
  const beyond = sick(internet) || sick(server) || sick(provider);
  if (router && (sick(router) || router.ms > 12)) {
    return beyond || router.ms > 12 || router.loss >= 7
      ? { who: 'router', level: 'bad', title: 'Lag robi się w domu', text: 'Już droga do routera skacze albo gubi pakiety. Podłącz kabel, a jeśli musisz grać przez Wi-Fi: sieć 5 GHz, bliżej routera i bez ściany po drodze.' }
      : { who: 'router', level: 'ok', title: 'Wygląda dobrze', text: 'Router czasem odpowiada wolniej, ale dalej wszystko idzie równo. To normalne, na ping w grze nie wpływa.' };
  }
  if (sick(internet) && (!provider || sick(provider) || provider === null)) return { who: 'provider', level: 'bad', title: 'Lag robi się u dostawcy', text: 'Do routera jest równo, a tuż za nim ping skacze. Zrób test pod obciążeniem obok. Jeśli nikt nic nie pobiera, zgłoś to dostawcy i pokaż mu ten wynik.' };
  if (sick(internet)) return { who: 'internet', level: 'bad', title: 'Lag robi się dalej w internecie', text: 'Dom i dostawca są w porządku. Takie rzeczy zwykle mijają same po kilku godzinach, a jeśli nie, wtedy warto sprawdzić VPN.' };
  if (server && sick(server)) return { who: 'server', level: 'bad', title: 'Winny jest serwer gry', text: 'Twój internet działa równo, skacze tylko ten serwer. Wybierz inny region albo poczekaj. Żadne ustawienie w komputerze tego nie zmieni.' };
  if (server && server.ms > 80) return { who: 'server', level: 'far', title: 'Serwer jest po prostu daleko', text: `Wszystko działa równo, a ${Math.round(server.ms)} ms bierze się z odległości. Wybierz bliższy region.` };
  return { who: 'nobody', level: 'ok', title: 'Wszystko w porządku', text: 'Cała droga do serwera jest równa i nic się nie gubi. Jeśli gra i tak przycina, szukaj w FPS, a nie w internecie.' };
}

module.exports = { createNet, sum, pingLine, pingTimes, blame, sick, gradeOf, connectTime, RESOLVERS, NEAR, dir: path.sep, WIN };
