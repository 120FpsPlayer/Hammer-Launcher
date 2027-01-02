'use strict';

/**
 * A made-up computer for the preview and the tests of the window: runs in the page (Playwright's addInitScript) in place of src/preload.js. The
 * tweaks, the words of the judge and the catalogue are the app's own (prepared by scripts/preview.js); nothing of Windows is touched.
 */
/* global window */
module.exports = (data) => {
  const fns = [];
  const say = (name, d) => fns.forEach((f) => f(name, d));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const copy = (v) => JSON.parse(JSON.stringify(v));
  const s = copy(data);
  const log = [];
  const ours = [];
  const speed = s.speed ?? 1;
  const own = {};
  const wave = (base, i) => Math.round((base + Math.sin(i / 3) * 2 + (i % 23 === 11 ? 48 : 0) + Math.random() * 3) * 10) / 10;
  let ticker = null;
  let tests = s.fps;
  const calls = (window.fakeCalls = []);
  const DAY = 86_400_000;
  const acc = s.access;
  const seen = () => copy({ ...acc, ok: ['trial', 'active'].includes(acc.state), left: acc.until ? Math.max(0, acc.until - Date.now()) : null });
  const lookNow = () => api.lookX();
  const api = {
    start: () => ({ version: '0.2.1', facts: s.facts, findings: s.findings, proofs: s.proofs, known: !s.fresh, games: s.fresh ? [] : s.games, catalog: s.catalog, settings: s.settings, session: s.session ?? null, played: s.played, fps: tests, hasTool: true, weak: false, names: { 'onedrive.exe': 'OneDrive' }, admin: false, platform: 'win32', access: seen() }),
    look: async () => {
      if (s.lookFails) {
        if (s.lookFails++ === 1) throw new Error('Windows nie odpowiedział na czas.');
        s.fresh = false;
      }
      return lookNow();
    },
    lookX: async () => (await wait(s.fresh ? 1e9 : 60 * speed), { facts: s.facts, findings: s.findings, games: s.games, weak: false }),
    tweaks: async () => (await wait(40), copy(s.tweaks)),
    apply: async ({ ids }) => {
      for (const [i, id] of ids.entries()) {
        const t = s.tweaks.find((x) => x.id === id);
        say('step', { id, i, of: ids.length, admin: t.scope === 'machine' });
        await wait(260 * speed);
        Object.assign(t, { on: true, ours: Date.now() });
        ours.push(t);
      }
      log.unshift({ at: Date.now(), what: 'on', ids });
      return { done: ids, failed: [], cancelled: false, tweaks: copy(s.tweaks) };
    },
    revert: async ({ ids }) => {
      const list = ids ?? ours.map((t) => t.id);
      for (const t of s.tweaks) if (list.includes(t.id)) Object.assign(t, { on: false, ours: null });
      for (const id of list) ours.splice(ours.findIndex((t) => t.id === id), 1);
      log.unshift({ at: Date.now(), what: 'off', ids: list });
      if (!ids) for (const g of Object.values(s.graphics ?? {})) Object.assign(g, { copy: false, active: null });
      return { done: list, failed: [], theirs: 0, tweaks: copy(s.tweaks), history: api.history() };
    },
    history: () => ({ log: copy(log), ours: ours.map((t) => ({ id: t.id, title: t.title, at: t.ours, admin: t.scope === 'machine', changes: t.changes.map((c) => ({ ...c, before: 'brak wpisu' })) })), plan: false, graphics: Object.values(s.graphics ?? {}).filter((g) => g.copy).map((g) => ({ id: g.game, name: s.games.find((x) => x.id === g.game)?.name })) }),
    set: ({ key, value }) => ((s.settings[key] = value), copy(s.settings)),
    closeApps: ({ list }) => ((s.settings.closeApps = list), copy(s.settings)),
    games: () => copy(s.games),
    addGame: () => (s.games.push({ ...copy(s.games[0]), id: 'own-1', name: 'Moja gra', from: 'own', art: null, servers: [], tips: [], config: null, launch: null, color: '#ff9a2e' }), copy(s.games)),
    removeGame: ({ id }) => ((s.games = s.games.filter((g) => g.id !== id)), copy(s.games)),
    unhide: () => copy(s.games),
    play: () => ({ ok: true }),
    icon: () => null,
    addServer: ({ game, address }) => (s.games.find((g) => g.id === game).servers.push({ id: `own-${address}`, name: address, how: 'icmp', host: address, own: true }), copy(s.games)),
    removeServer: ({ game, id }) => {
      const g = s.games.find((x) => x.id === game);
      g.servers = g.servers.filter((x) => x.id !== id);
      return copy(s.games);
    },
    graphics: () => copy(s.graphics),
    configState: ({ game }) => copy(s.graphics[game]),
    configApply: ({ game, preset, scale }) => {
      const g = s.graphics[game];
      Object.assign(g, { copy: true, active: preset });
      if (g.scale && scale) Object.assign(g.scale, { now: scale, set: scale });
      return { changed: 11, ...copy(g) };
    },
    configRestore: ({ game }) => copy(Object.assign(s.graphics[game], { copy: false, active: null })),
    pings: async ({ game }) => {
      const list = s.games.find((g) => g.id === game).servers;
      const out = [];
      for (const [i, x] of list.entries()) {
        await wait(90);
        const r = { id: x.id, ms: [24, 31, 38, 44, 104, 127, 61][i % 7], jitter: 1.2, loss: 0, best: 20, worst: 40, sent: 4 };
        out.push(r);
        say('ping-one', { game, ...r });
      }
      return out;
    },
    watch: () => {
      clearInterval(ticker);
      let i = 0;
      if (s.pingNow) for (; i < 84; i += 1) say('ping', i === 60 ? null : wave(27, i));
      ticker = setInterval(() => say('ping', wave(27, (i += 1))), 1000);
      return { ok: true };
    },
    unwatch: () => (clearInterval(ticker), { ok: true }),
    where: async () => {
      const r = { router: { ms: 1.4, jitter: 0.4, worst: 3, loss: 0 }, provider: { ms: 9.2, jitter: 14.8, worst: 96, loss: 5 }, internet: { ms: 12.1, jitter: 15.2, worst: 101, loss: 5 }, server: { ms: 27.4, jitter: 16.1, worst: 118, loss: 5 } };
      for (const [id, v] of Object.entries(r)) {
        await wait(300 * speed);
        say('where', { id, r: v });
      }
      return { ...r, verdict: { who: 'provider', level: 'bad', title: 'Lag robi się u dostawcy', text: 'Do routera jest równo, a tuż za nim ping skacze. Zrób test pod obciążeniem obok. Jeśli nikt nic nie pobiera, zgłoś to dostawcy i pokaż mu ten wynik.' } };
    },
    load: async ({ only } = {}) => {
      await wait(300);
      const up = { full: { ms: own.cap ? 19 : 164 }, more: own.cap ? 7 : 152, mbps: own.cap ? 33 : 37, grade: own.cap ? 'A' : 'D' };
      return only ? { calm: { ms: 12 }, up } : { calm: { ms: 12 }, full: { ms: 74 }, more: 62, mbps: 284, grade: 'C', up };
    },
    checked: ({ id }) => copy((s.findings = s.findings.filter((f) => f.id !== id))),
    cap: () => ({ mbps: own.cap ?? null, missing: 0 }),
    capSet: ({ mbps }) => ({ mbps: (own.cap = mbps === null ? null : Math.round(mbps * 9) / 10) }),
    dnsTest: async () => (await wait(200), [{ id: 'cloudflare', name: 'Cloudflare', servers: ['1.1.1.1'], note: 'Szybki, nie zapisuje historii', ms: 11 }, { id: 'google', name: 'Google', servers: ['8.8.8.8'], note: 'Szybki i niezawodny', ms: 15 }, { id: 'current', name: 'Twój obecny', servers: ['192.168.1.1'], note: 'Od dostawcy lub routera', ms: 29 }, { id: 'quad9', name: 'Quad9', servers: ['9.9.9.9'], note: 'Blokuje znane strony z wirusami', ms: 33 }]),
    dnsSet: ({ id }) => ((s.facts.nic.dns = [id === 'cloudflare' ? '1.1.1.1' : '192.168.1.1']), (s.facts.nic.dnsFixed = s.facts.nic.dnsOurs = id !== null), { facts: copy(s.facts) }),
    fix: ({ what, hz }) => {
      if (what === 'hz') {
        const before = s.facts.screens[0].hz;
        s.facts.screens[0].hz = hz;
        if (hz > 60) s.findings = s.findings.filter((f) => f.id !== 'hz');
        return { facts: copy(s.facts), findings: copy(s.findings), before, now: hz };
      }
      return { facts: s.facts, findings: s.findings, games: s.games };
    },
    cleanScan: () => copy(s.places),
    cleanRun: ({ ids }) => {
      const bytes = s.places.filter((p) => ids.includes(p.id)).reduce((n, p) => n + p.bytes, 0);
      s.places = s.places.map((p) => (ids.includes(p.id) ? { ...p, bytes: 0, count: 0 } : p));
      return { bytes, count: 10, held: 3, places: copy(s.places) };
    },
    startupList: () => copy(s.startup),
    startupSet: ({ id, on }) => ((s.startup.find((x) => x.id === id).on = on), copy(s.startup)),
    programs: () => copy(s.programs),
    closeProgram: ({ id }) => ((s.programs = s.programs.filter((p) => p.id !== id)), copy(s.programs)),
    measure: ({ id, label }) => {
      const g = Array.from({ length: 120 }, (_, i) => Math.round(182 + Math.sin(i / 7) * 14 - (i % 37 === 9 ? 70 : 0)));
      tests = [{ id: `t${tests.length + 1}`, game: id, name: s.games.find((x) => x.id === id).name, at: Date.now(), label, avg: 184, low1: 121, low01: 88, frames: 5520, seconds: 30, stutters: 3, gpuShare: 71, limit: 'cpu', graph: g, brakes: [], load: { gpuTemp: 71, gpuBusy: 71, vram: 63, cpuBusy: 84, others: 4 } }, ...tests];
      return copy(tests);
    },
    fpsRemove: ({ id }) => ((tests = tests.filter((t) => t.id !== id)), copy(tests)),
    access: () => seen(),
    accessTrial: () => (Object.assign(acc, { state: 'trial', until: Date.now() + 3 * DAY, kind: 'trial' }), (acc.trial.used = true), seen()),
    accessCode: ({ code }) => {
      if (!/^HB-/i.test(code)) throw new Error('Nie ma takiego kodu. Sprawdź, czy przepisałeś go bez błędu.');
      Object.assign(acc, { state: 'active', until: Date.now() + 31 * DAY, kind: 'gift', code: code.toUpperCase() });
      return seen();
    },
    accessBuy: ({ plan, consent }) => {
      if (!consent) throw new Error('Zaznacz zgodę na natychmiastowe dostarczenie, żeby przejść do płatności.');
      acc.waiting = { plan };
      if (s.pays) setTimeout(() => (Object.assign(acc, { waiting: null, state: 'active', until: Date.now() + 31 * DAY, kind: plan, code: 'HB-7K2M-9QXR-4TWZ', devices: 1, sub: plan === 'sub' ? { state: 'active', periodEnd: Date.now() + 31 * DAY, text: '9,99 zł' } : null }), say('access', seen())), s.pays);
      return seen();
    },
    accessAgain: () => seen(),
    accessGiveUp: () => ((acc.waiting = null), seen()),
    accessLeave: () => (Object.assign(acc, { state: 'over', until: null, code: null }), seen()),
    accessSubscription: ({ action }) => ((acc.sub.state = action === 'cancel' ? 'ending' : 'active'), seen()),
    openDir: () => null, window: () => null, open: () => null,
  };
  window.fakeSay = say;
  window.boost = {
    call: async (name, input) => {
      calls.push([name, input]);
      if (!api[name]) throw new Error(`Nieznane polecenie: ${name}`);
      return (await api[name](input ?? {})) ?? null;
    },
    on: (fn) => fns.push(fn),
  };
};
