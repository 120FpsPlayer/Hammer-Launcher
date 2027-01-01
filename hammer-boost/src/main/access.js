'use strict';

/**
 * Who may use the app: three free days, a month, a year, a monthly subscription, or a code from the owner (the website's side:
 * hammershop-bot/src/web/boost.js and boostpay.js). There is no account – the computer is known by a fingerprint of Windows' own id
 * (SHA-256, so nothing about its owner can be read out of it), and after buying it holds a code that also works on a second one.
 *
 * What the website said last is kept here, sealed by Windows for this user (`seal`), and counts without the internet: a subscription is
 * asked about again within OFFLINE_DAYS. The website is not there at all (it has not learned about the app yet, or is down)? Then the free
 * days start here and it is told later. Going back with the clock gives nothing: time only counts forwards from the last moment seen.
 *
 * Without access the app does nothing new – but looking at the computer and TAKING CHANGES BACK always works (OPEN_ALWAYS in app.js).
 */

const { createHash, randomBytes, randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const SITE = 'https://hammerclient.com';
const DAY = 86_400_000;
const TRIAL_DAYS = 3;
const OFFLINE_DAYS = 14;
const EVERY = 6 * 3600_000;
const PAY_LINK = /^https:\/\/checkout\.stripe\.com\/[^\s"'<>\\]+$/;
/** Shown before the website has told its own (hammershop-bot/src/web/boost.js PLANS – a test there compares them). */
const PLANS = Object.freeze([
  { id: 'month', name: '1 miesiąc', price: 1499, text: '14,99 zł', every: null, days: 31, perMonth: '14,99 zł', less: 0 },
  { id: 'sub', name: 'Subskrypcja', price: 999, text: '9,99 zł', every: 'month', days: 0, perMonth: '9,99 zł', less: 33 },
  { id: 'year', name: '1 rok', price: 7999, text: '79,99 zł', every: null, days: 366, perMonth: '6,67 zł', less: 55 },
]);
const NO_SITE = 'Nie mogę połączyć się z hammerclient.com. Sprawdź internet i spróbuj ponownie.';

const plain = { seal: (text) => Buffer.from(text, 'utf8'), open: (data) => data.toString('utf8') };
/** Only what the window may need of the website's answer, and only in the right shape. */
function clean(a) {
  if (!a || typeof a !== 'object' || !['new', 'trial', 'active', 'over'].includes(a.state)) return null;
  const n = (v) => (Number.isFinite(v) ? v : null);
  const text = (v, max = 40) => (typeof v === 'string' ? v.slice(0, max) : null);
  const plans = Array.isArray(a.plans) ? a.plans.filter((p) => ['month', 'sub', 'year'].includes(p?.id) && text(p.text)).map((p) => ({ id: p.id, name: text(p.name) ?? '', price: n(p.price), text: text(p.text), every: p.every === 'month' ? 'month' : null, days: n(p.days), perMonth: text(p.perMonth), less: n(p.less) ?? 0 })) : [];
  return {
    now: n(a.now), state: a.state, until: n(a.until), kind: text(a.kind), code: text(a.code), devices: n(a.devices), maxDevices: n(a.maxDevices),
    trial: { days: n(a.trial?.days) ?? TRIAL_DAYS, used: Boolean(a.trial?.used), until: n(a.trial?.until) },
    sub: a.sub && typeof a.sub === 'object' ? { state: text(a.sub.state), periodEnd: n(a.sub.periodEnd), text: text(a.sub.text) } : null,
    plans, ready: a.ready === true,
  };
}

/**
 * dir: where the app keeps its files · readId(): Windows' own id or null · seal: { seal(text) → Buffer, open(Buffer) → text } ·
 * openUrl(url) · onChange(view): something the window shows is different
 */
function createAccess({ dir, readId = async () => null, seal = plain, version = '0', fetch: ask = globalThis.fetch, site = SITE, openUrl = () => {}, onChange = () => {}, now: clock = Date.now, every = EVERY, pollEvery = 4000 }) {
  const file = path.join(dir, 'access.bin');
  let saved = {};
  let device = null;
  let there = null; // did the website answer the last time it was asked?
  let waiting = null; // { plan, url, at } – a payment page is open in the browser
  let timers = [];
  let poll = null;
  let stopped = true;

  function load() {
    try {
      const v = JSON.parse(seal.open(fs.readFileSync(file)));
      if (v && typeof v === 'object') return v;
    } catch {
      // nothing yet, or from another user of this computer
    }
    return {};
  }
  function save() {
    fs.mkdirSync(dir, { recursive: true });
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, seal.seal(JSON.stringify(saved)));
    fs.renameSync(tmp, file);
  }
  /** The website's time as well as this computer can tell; it never runs backwards. */
  function time() {
    const t = Math.max(clock() + (saved.offset ?? 0), saved.latest ?? 0);
    if (t - (saved.latest ?? 0) > 600_000) saved.latest = t;
    return t;
  }

  const ready = (async () => {
    saved = load();
    const id = await readId().catch(() => null);
    if (id) device = createHash('sha256').update(`hammer-boost|${String(id).trim().toLowerCase()}`).digest('hex');
    else {
      saved.own ??= randomBytes(32).toString('hex'); // (Windows did not say who it is: this copy of the app is the computer)
      device = saved.own;
      save();
    }
    if (saved.device && saved.device !== device) saved = { ...(saved.own && { own: saved.own }) }; // the file came from another computer
    saved.device = device;
  })();

  // ── What counts now ──
  function current() {
    const t = time();
    const a = saved.answer;
    const local = saved.trialAt ? saved.trialAt + TRIAL_DAYS * DAY : null; // free days begun here, the website does not know yet
    if (a && a.state !== 'new') {
      const runs = a.until === 0 || (a.until ?? 0) > t;
      if (runs && a.state === 'active' && t - (saved.checkedAt ?? 0) > OFFLINE_DAYS * DAY) return { state: 'ask', until: a.until };
      if (runs) return { state: a.state, until: a.until };
      return { state: 'over', until: a.until };
    }
    if (local) return local > t ? { state: 'trial', until: local } : { state: 'over', until: local };
    return { state: 'new', until: null };
  }
  const allowed = () => ['trial', 'active'].includes(current().state);
  function view() {
    const c = current();
    const a = saved.answer;
    return {
      ok: allowed(), state: c.state, until: c.until, left: c.until ? Math.max(0, c.until - time()) : null, kind: c.state === 'trial' ? 'trial' : a?.kind ?? null, code: a?.code ?? null, devices: a?.devices ?? null, maxDevices: a?.maxDevices ?? 2,
      trial: { days: a?.trial.days ?? TRIAL_DAYS, used: Boolean(a?.trial.used || saved.trialAt) }, sub: a?.sub ?? null,
      plans: a?.plans.length ? a.plans : PLANS, ready: Boolean(a?.ready), there, waiting: waiting ? { plan: waiting.plan } : null,
    };
  }
  let told = '';
  /** The window hears of it when something it shows is different. */
  function tell() {
    const v = view();
    const text = JSON.stringify({ ...v, left: null });
    if (text === told) return v;
    told = text;
    onChange(v);
    return v;
  }
  /** The moment the access ends the window has to know at once. */
  let end = null;
  function watchEnd() {
    clearTimeout(end);
    const { left } = view();
    if (left && !stopped) {
      end = setTimeout(() => (tell(), watchEnd()), Math.min(left + 500, 2_000_000_000));
      end.unref?.();
    }
  }

  // ── The website ──
  async function talk(route, body) {
    await ready;
    let res;
    let data = null;
    try {
      res = await ask(`${site}/api/boost/${route}`, {
        method: body ? 'POST' : 'GET', signal: AbortSignal.timeout(20_000), redirect: 'error',
        headers: { accept: 'application/json', 'user-agent': `Hammer-Boost/${version} (hammerclient.com)`, 'x-boost-device': device, ...(body && { 'content-type': 'application/json' }) },
        ...(body && { body: JSON.stringify(body) }),
      });
      data = await res.json();
    } catch {
      data = null;
    }
    // (a page instead of an answer: the website has not learned about the app yet, or something stands in front of it)
    if (!res || !data || typeof data !== 'object' || res.status >= 500) {
      there = false;
      throw Object.assign(new Error(NO_SITE), { offline: true });
    }
    there = true;
    if (!res.ok) throw Object.assign(new Error(typeof data.error === 'string' ? data.error.slice(0, 300) : NO_SITE), { status: res.status });
    return data;
  }
  function take(raw) {
    const a = clean(raw);
    if (!a) throw Object.assign(new Error(NO_SITE), { offline: true });
    const here = clock();
    saved = { ...saved, answer: a, checkedAt: a.now ?? here, latest: a.now ?? here, offset: a.now ? a.now - here : 0 };
    if (a.state !== 'new') delete saved.trialAt; // the website keeps count from here on
    save();
    watchEnd();
    return tell();
  }
  /** Asks the website again. check: also whether an open payment page was paid. Never throws: what is known goes on. */
  async function refresh({ check = false } = {}) {
    try {
      if (saved.trialAt) {
        const begun = await talk('trial', { startedAt: saved.trialAt }).catch((err) => {
          if (err.offline) throw err;
          return null; // (the owner gives no free days any more: these run to their end here)
        });
        if (begun) take(begun);
      }
      return take(await talk(`access${check ? '?check=1' : ''}`));
    } catch (err) {
      if (!err.offline) console.warn('[dostęp]', err.message);
      return tell();
    }
  }

  /** „Zacznij 3 dni za darmo”. Without the website they begin here. */
  async function trial() {
    try {
      return take(await talk('trial', {}));
    } catch (err) {
      if (!err.offline || saved.trialAt || (saved.answer && saved.answer.state !== 'new')) throw err;
      saved.trialAt = time();
      save();
      watchEnd();
      return tell();
    }
  }
  async function enter(code) {
    const text = String(code ?? '').trim().slice(0, 200);
    if (!text) throw new Error('Wpisz kod.');
    return take(await talk('code', { code: text }));
  }
  async function leave() {
    return take(await talk('leave', {}));
  }
  async function subscription(action) {
    return take(await talk('subscription', { action: action === 'resume' ? 'resume' : 'cancel' }));
  }

  // ── Buying: Stripe's page opens in the browser, this computer asks until it is paid ──
  const mark = () => JSON.stringify([saved.answer?.state, saved.answer?.until, saved.answer?.code, saved.answer?.kind]);
  async function buy({ plan, consent }) {
    if (!PLANS.some((p) => p.id === plan)) throw new Error('Wybierz, co chcesz kupić.');
    const r = await talk('checkout', { plan, consent: consent === true, requestId: randomUUID() });
    if (!PAY_LINK.test(r.url ?? '')) throw new Error('Nie udało się otworzyć strony płatności. Spróbuj ponownie.');
    waiting = { plan, url: r.url, at: clock(), before: mark() };
    await openUrl(r.url);
    wait();
    return tell();
  }
  function wait() {
    clearTimeout(poll);
    if (!waiting) return;
    const age = clock() - waiting.at;
    if (age > 3600_000) {
      waiting = null; // Stripe's page lives an hour
      tell();
      return;
    }
    poll = setTimeout(async () => {
      await refresh({ check: true });
      if (waiting && allowed() && mark() !== waiting.before) {
        waiting = null;
        tell();
      }
      wait();
    }, age < 600_000 ? pollEvery : pollEvery * 4);
    poll.unref?.();
  }
  const again = async () => {
    if (waiting) await openUrl(waiting.url);
    return view();
  };
  function giveUp() {
    waiting = null;
    clearTimeout(poll);
    return tell();
  }

  return {
    ready, view: async () => (await ready, view()), allowed, refresh, trial, enter, leave, subscription, buy, again, giveUp,
    async start() {
      await ready;
      stopped = false;
      watchEnd();
      await refresh();
      const t = setInterval(() => refresh(), every);
      t.unref?.();
      timers.push(t);
    },
    stop() {
      stopped = true;
      timers.forEach(clearInterval);
      timers = [];
      clearTimeout(end);
      clearTimeout(poll);
      if (device) {
        time();
        try {
          save();
        } catch {
          // (only the last moment seen is missing then)
        }
      }
    },
  };
}

module.exports = { createAccess, clean, PLANS, TRIAL_DAYS, OFFLINE_DAYS, DAY };
