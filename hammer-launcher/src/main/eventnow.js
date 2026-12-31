'use strict';

/**
 * „Wydarzenia” in the launcher: what goes on on the website right now (hammershop-bot/src/web/events.js) – „zagraj 30 minut, a dostaniesz
 * 100 młotków”, „Podwójne XP”, something the owner announced – and what comes next. The minutes are counted by the website from what the season's
 * clock says anyway (season.js POST season/play), whose answer carries them back (`heard`).
 *
 * createEventNow({ call, emit, now }) → { state(), refresh(), heard(playAnswer), watch() } – `event:update` { event, next, skew }
 */

const EVERY_MS = 5 * 60_000;
const KINDS = ['play', 'double', 'info'];
const line = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');
const int = (v, max) => (Number.isInteger(v) && v >= 0 && v <= max ? v : null);
const when = (v) => int(v, 1e14) || null;

const amounts = (raw) => {
  const hammers = int(raw?.hammers, 1e5);
  const xp = int(raw?.xp, 1e5);
  return { ...(hammers && { hammers }), ...(xp && { xp }) };
};

/** The website's answer, field by field – null when it is something else. */
function clean(raw) {
  if (!raw || typeof raw !== 'object' || !('event' in raw)) return null;
  const e = raw.event;
  let event = null;
  if (e && /^[0-9a-f]{6,32}$/.test(e.id ?? '') && KINDS.includes(e.kind) && when(e.from) && when(e.until) > e.from) {
    const minutes = int(e.minutes, 600) || null;
    const reward = { ...amounts(e.reward), ...(int(e.reward?.double, 9) > 1 && { double: e.reward.double }) };
    const me = e.me && typeof e.me === 'object' && minutes ? { minutes: Math.min(minutes, int(e.me.minutes, 1e5) ?? 0), done: e.me.done === true, ...amounts(e.me) } : null;
    event = { id: e.id, kind: e.kind, title: line(e.title, 80) || 'Wydarzenie', text: line(e.text, 320), from: e.from, until: e.until, minutes, reward: Object.keys(reward).length ? reward : null, me };
  }
  const n = raw.next;
  const next = n && [...KINDS, 'season'].includes(n.kind) && when(n.from) ? { kind: n.kind, title: line(n.title, 80), from: n.from } : null;
  return { event, next, time: when(raw.now) };
}

function createEventNow({ call, emit = () => {}, now = () => Date.now() }) {
  let known = null; // { event, next, skew }
  let timer = null;
  let asking = null;

  const tell = (st) => {
    known = st;
    emit('event:update', st);
    return st;
  };
  /** Asks the website; an older one (404) has none. Never throws – the last answer stays. */
  function refresh() {
    asking ??= (async () => {
      const got = now();
      try {
        const st = clean(await call('GET', '/event'));
        if (st) tell({ event: st.event, next: st.next, skew: st.time ? st.time - got : 0 });
      } catch (err) {
        if (err?.status === 404 && known) tell({ event: null, next: null, skew: 0 });
      }
      return known;
    })().finally(() => (asking = null));
    return asking;
  }
  /** The answer of POST season/play: how far the mission is now. A finished one is asked again – with what it gave. */
  function heard(raw) {
    const e = known?.event;
    const m = raw?.event;
    if (!m || typeof m.id !== 'string') return;
    if (!e || e.id !== m.id) return void refresh(); // (one that began since the last question)
    if (!e.minutes) return;
    const done = m.done === true;
    tell({ ...known, event: { ...e, me: { ...(e.me ?? {}), minutes: Math.min(e.minutes, int(m.minutes, 1e5) ?? 0), done, ...amounts(m) } } });
  }
  function watch() {
    if (timer) return;
    refresh();
    timer = setInterval(refresh, EVERY_MS);
    timer.unref?.();
  }
  return { state: () => known, refresh, heard, watch };
}

module.exports = { createEventNow, clean, EVERY_MS };
