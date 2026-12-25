'use strict';

/**
 * „Mój serwer” under its own name: moj-survival.hammerclient.com instead of playit.gg's random words (the owner, 25 December).
 * The website keeps a signpost in DNS from the name to the playit.gg address of this computer
 * (hammershop-bot/src/web/serveraddress.js); the game's traffic goes to playit.gg as before. The website may have it
 * switched off, be away, or have no free name – then friends simply use the playit.gg address, which always works.
 *
 *   follow(id, target)   the server runs and playit.gg gave it `target`: its name is asked for (from the server's name the
 *                        first time, a free one like it when it is taken) and once more every twelve hours – a name
 *                        nobody starts for a month goes back. null, null: no server runs.
 *   choose(id, wish, target)   the player types another name: a refusal is thrown with the website's own words
 *   release(id)          the server was deleted: its name goes back
 *   site()               { domain, max } | null – does the website give names at all
 *
 * A name is shown (`ready`) only after DNS on this computer knows it. It is looked up some seconds after it was made and
 * never before: „there is no such name” is remembered by DNS servers for up to half an hour.
 *
 * In server.json: domain { name, address, target, ok (seen in DNS for this target) }.
 */

const dns = require('node:dns').promises;
const { clean, MIN } = require('../renderer/js/domainname');

const SERVICE = '_minecraft._tcp.';
const SITE_MS = 10 * 60_000; // the website's answer „names are given” is kept this long, a „no” or no answer:
const NO_SITE_MS = 60_000;
const FIRST_LOOK_MS = 8000; // a new record needs a few seconds until DNS has it
const LOOKS = [5000, 10_000, 20_000, 30_000, 60_000, 120_000, 300_000];
const LOOKING_MS = 45 * 60_000; // longer than any DNS server remembers that there was no such name
const AGAIN = [30_000, 60_000, 300_000]; // the website did not answer, or had no name to give
const TOUCH_MS = 12 * 3_600_000;

/**
 * ask(method, body) → the answer of /api/launcher/server-address with this account's session (social.call) · about() →
 * { domain, max } (throws; status 404: switched off) · server(id) → server.json · others(id) → the other servers' ·
 * save(id, domain) · changed(id).
 */
function createHostDomain({ ask, about, server, others = () => [], save, changed = () => {}, fetchFn = (...a) => fetch(...a), resolveSrv = (host) => new dns.Resolver({ timeout: 4000, tries: 2 }).resolveSrv(host), now = () => Date.now(), sleep = null }) {
  const timers = new Set();
  const wait = sleep ?? ((ms) => new Promise((resolve) => {
    const timer = setTimeout(() => (timers.delete(timer), resolve()), ms);
    timer.unref?.();
    timers.add(timer);
  }));

  let known = null; // { at, value, off } – what the website said about names
  let asking = null;
  async function site() {
    if (known && now() - known.at < (known.value ? SITE_MS : NO_SITE_MS)) return known.value;
    asking ??= (async () => {
      try {
        const a = await about();
        const domain = typeof a?.domain === 'string' && /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(a.domain) ? a.domain : null;
        known = { at: now(), value: domain ? { domain, max: Number(a.max) || 24 } : null, off: !domain };
      } catch (err) {
        known = { at: now(), value: null, off: err?.status === 404 };
      }
      asking = null;
      return known.value;
    })();
    return asking;
  }

  /* ── DNS ── */
  const none = (err) => err?.code === 'ENOTFOUND' || err?.code === 'ENODATA';
  /** Where the game goes for this address: "host:port" | null (no such record). A resolver that does not work here (some VPNs): over https. */
  async function where(address) {
    const [host, port] = address.split(':');
    if (port) return address;
    try {
      const [srv] = await resolveSrv(SERVICE + host);
      return srv ? `${srv.name.replace(/\.$/, '').toLowerCase()}:${srv.port}` : null;
    } catch (err) {
      if (none(err)) return null;
    }
    const res = await fetchFn(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(SERVICE + host)}&type=SRV`, { headers: { accept: 'application/dns-json' }, signal: AbortSignal.timeout(6000) });
    const srv = ((await res.json()).Answer ?? []).find((a) => a.type === 33);
    const m = /^\d+ \d+ (\d+) (\S+?)\.?$/.exec(srv?.data ?? '');
    return m ? `${m[2].toLowerCase()}:${m[1]}` : null;
  }
  /** Does the name lead to the playit.gg address? */
  async function leads(address, target) {
    const [mine, theirs] = await Promise.all([where(address), where(target)]);
    return Boolean(mine) && mine === (theirs ?? `${target}:25565`);
  }

  const looking = new Map(); // id → the address being looked up
  async function look(id, address, target, fresh) {
    const key = `${address} ${target}`;
    if (looking.get(id) === key) return;
    looking.set(id, key);
    const until = now() + LOOKING_MS;
    if (fresh) await wait(FIRST_LOOK_MS);
    for (let i = 0; looking.get(id) === key; i += 1) {
      const d = domainOf(id);
      if (d?.address !== address || d.target !== target) break;
      if (await leads(address, target).catch(() => false)) {
        const still = domainOf(id);
        if (looking.get(id) === key && still?.address === address && still.target === target) {
          save(id, { ...still, ok: true });
          looking.delete(id);
          changed(id);
        }
        return;
      }
      if (now() > until) break;
      await wait(LOOKS[Math.min(i, LOOKS.length - 1)]);
    }
    if (looking.get(id) === key) looking.delete(id);
  }

  /* ── the name ── */
  function domainOf(id) {
    try {
      return server(id).domain ?? null;
    } catch {
      return null; // deleted meanwhile
    }
  }
  /** The name to ask for the first time: the server's – with a number when another server of this computer has it. */
  function wish(id) {
    const name = clean(server(id).name);
    const used = new Set(others(id).map((s) => s.domain?.name).filter(Boolean));
    if (!used.has(name)) return name;
    for (let i = 2; ; i += 1) if (!used.has(`${name.slice(0, 20)}${i}`)) return `${name.slice(0, 20)}${i}`;
  }
  function keep(id, got, target) {
    if (typeof got?.name !== 'string' || typeof got.address !== 'string' || !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(got.address)) throw new Error('Strona Hammer Launchera nie odpowiedziała poprawnie.');
    const before = domainOf(id);
    const ok = Boolean(before?.ok && !got.fresh && before.address === got.address && before.target === target);
    save(id, { name: got.name, address: got.address, target, ok });
    changed(id);
    if (!ok) look(id, got.address, target, got.fresh === true).catch(() => null);
  }

  let run = null; // { id, target } – the server that runs now
  function follow(id = null, target = null) {
    if (run && run.id === id && run.target === target) return;
    run = id && target ? { id, target } : null;
    if (run) loop(run).catch(() => null);
  }
  async function loop(mine) {
    for (let tries = 0; run === mine; tries += 1) {
      let pause = AGAIN[Math.min(tries, AGAIN.length - 1)];
      if (await site()) {
        try {
          const d = domainOf(mine.id);
          const got = await ask('PUT', { name: d?.name ?? wish(mine.id), target: mine.target, auto: true });
          if (run !== mine) return;
          if (domainOf(mine.id)?.name === d?.name) keep(mine.id, got, mine.target); // (else the player chose another one meanwhile)
          pause = TOUCH_MS;
        } catch (err) {
          if (run !== mine) return;
          if ([400, 403, 404].includes(err?.status)) lost(mine.id); // refused for good – anything else is „not now”
        }
      } else if (known?.off) lost(mine.id);
      await wait(pause);
    }
  }
  /** The website took the name away or stopped giving them: friends get the playit.gg address again. */
  function lost(id) {
    const d = domainOf(id);
    if (!d?.ok) return;
    save(id, { ...d, ok: false });
    changed(id);
  }

  /** The player's own choice. Without a playit.gg address yet it is only remembered – asked for at the first start. */
  async function choose(id, text, target) {
    const name = clean(text);
    if (name.length < MIN) throw new Error(`Adres musi mieć co najmniej ${MIN} znaki: litery, cyfry i myślniki.`);
    const other = others(id).find((s) => s.domain?.name === name);
    if (other) throw new Error(`Ten adres ma już Twój serwer „${other.name}”.`);
    const before = domainOf(id);
    if (before?.name === name && before.ok) return;
    if (!target) {
      save(id, { name });
      changed(id);
      return;
    }
    const got = await ask('PUT', { name, target, ...(before?.name && before.name !== name && { drop: before.name }) });
    looking.delete(id);
    keep(id, got, target);
  }

  async function release(domain, rest) {
    if (!domain?.address || rest.some((s) => s.domain?.name === domain.name)) return;
    await ask('DELETE', { name: domain.name }).catch(() => null); // (else it goes back by itself after a month)
  }

  return {
    site, follow, choose, release,
    zone: () => known?.value?.domain ?? null,
    /** What the page shows of it: { name, address, ready, waiting } – `ready`: the address to give to friends. */
    view(s, target) {
      const d = s.domain;
      if (!d?.address) return { name: d?.name ?? null, address: null, ready: false, waiting: false };
      const ready = Boolean(d.ok && (!target || d.target === target));
      return { name: d.name, address: d.address, ready, waiting: !ready && looking.has(s.id) };
    },
    stop() {
      run = null;
      looking.clear();
      for (const timer of timers) clearTimeout(timer);
      timers.clear();
    },
  };
}

module.exports = { createHostDomain, FIRST_LOOK_MS, TOUCH_MS };
