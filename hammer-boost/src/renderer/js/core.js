'use strict';

/* The small tools every page uses, the state of the app and the messages. */
window.HB = (() => {
  const api = window.boost;
  /** el('button.btn.hot', { onclick, 'aria-label': … }, 'text', child, …) – text is always only text. */
  function el(what, props = {}, ...kids) {
    if (typeof props !== 'object' || props === null || props instanceof Node || Array.isArray(props)) {
      kids.unshift(props);
      props = {};
    }
    const [head, ...classes] = what.split('.');
    const [tag, id] = head.split('#');
    const n = document.createElement(tag || 'div');
    if (id) n.id = id;
    if (classes.length) n.className = classes.join(' ');
    for (const [k, v] of Object.entries(props)) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (k === 'css') for (const [p, x] of Object.entries(v)) n.style.setProperty(p, x);
      else if (k in n && k !== 'list' && typeof v !== 'string') n[k] = v;
      else n.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat(3)) if (kid !== null && kid !== undefined && kid !== false) n.append(kid);
    return n;
  }
  const icon = (name, on = false) => el('img', { src: `assets/icons/${name}${on ? '-on' : ''}.webp`, alt: '', draggable: 'false' });
  const clear = (n, ...kids) => {
    n.replaceChildren(...kids.flat(3).filter(Boolean));
    return n;
  };

  const listeners = new Map();
  const bus = {
    on(name, fn) {
      if (!listeners.has(name)) listeners.set(name, new Set());
      listeners.get(name).add(fn);
      return () => listeners.get(name).delete(fn);
    },
    emit: (name, data) => [...(listeners.get(name) ?? [])].forEach((fn) => fn(data)),
  };

  /* numbers in Polish */
  const forms = (n, one, few, many) => {
    const a = Math.abs(n) % 100;
    const b = a % 10;
    return n === 1 ? one : b >= 2 && b <= 4 && !(a >= 12 && a <= 14) ? few : many;
  };
  const count = (n, one, few, many) => `${n} ${forms(n, one, few, many)}`;
  const size = (b) => (b >= 1073741824 ? `${(b / 1073741824).toFixed(1).replace('.', ',')} GB` : b >= 1048576 ? `${Math.round(b / 1048576)} MB` : b > 0 ? 'poniżej 1 MB' : '0 MB');
  const time = (s) => (s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min` : s >= 60 ? `${Math.floor(s / 60)} min` : `${Math.round(s)} s`);
  const num = (v, d = 0) => (v === null || v === undefined ? '–' : Number(v).toFixed(d).replace('.', ','));
  const when = (at) => {
    const d = new Date(at);
    const today = new Date();
    const day = (x) => `${x.getFullYear()}-${x.getMonth()}-${x.getDate()}`;
    const clock = d.toLocaleTimeString('pl', { hour: '2-digit', minute: '2-digit' });
    return day(d) === day(today) ? `dziś, ${clock}` : day(d) === day(new Date(today - 86_400_000)) ? `wczoraj, ${clock}` : `${d.toLocaleDateString('pl', { day: 'numeric', month: 'short' })}, ${clock}`;
  };
  const pingClass = (ms) => (ms === null || ms === undefined ? 'p-bad' : ms <= 45 ? 'p-good' : ms <= 90 ? 'p-mid' : 'p-bad');

  /* messages and windows */
  function toast(title, text = '', kind = '') {
    const t = el(`div.toast${kind ? `.${kind}` : ''}`, el('b', title), text && el('span', text));
    const box = document.getElementById('toasts');
    box.append(t);
    while (box.children.length > 4) box.firstChild.remove();
    setTimeout(() => t.remove(), kind === 'bad' ? 9000 : 5500);
  }
  const oops = (err) => toast('Nie udało się', err?.message ?? String(err), 'bad');

  /** A window over the page. build(body, close) fills it; → a promise of what close(value) said (null: Esc or a click beside it). */
  function sheet(title, text, build, { wide = false, foot = null, stay = false } = {}) {
    return new Promise((done) => {
      const before = document.activeElement;
      const body = el('div.body');
      const over = el('div.over', { role: 'dialog', 'aria-modal': 'true', 'aria-label': title });
      const close = (v = null) => {
        over.remove();
        document.removeEventListener('keydown', keys, true);
        before?.focus?.({ preventScroll: true });
        done(v);
      };
      const keys = (e) => {
        if (e.key === 'Escape' && !stay) {
          e.preventDefault();
          e.stopPropagation();
          close();
        }
        if (e.key === 'Tab') {
          const all = [...over.querySelectorAll('button,input,select,summary,[tabindex="0"]')].filter((x) => !x.disabled);
          if (!all.length) return;
          const edge = e.shiftKey ? all[0] : all.at(-1);
          if (document.activeElement === edge || !over.contains(document.activeElement)) {
            e.preventDefault();
            (e.shiftKey ? all.at(-1) : all[0]).focus();
          }
        }
      };
      const box = el(`div.sheet.panel${wide ? '.wide' : ''}`, el('h2', title), text && el('p', text), body);
      if (foot) box.append(el('div.foot', foot(close)));
      over.append(box);
      over.addEventListener('pointerdown', (e) => e.target === over && !stay && close());
      build?.(body, close);
      document.addEventListener('keydown', keys, true);
      document.getElementById('layer').append(over);
      (box.querySelector('[data-focus]') ?? box.querySelector('.foot .btn.hot') ?? box.querySelector('button,input'))?.focus({ preventScroll: true });
    });
  }
  const ask = (title, text, yes, { no = 'Anuluj', danger = false } = {}) => sheet(title, text, null, { foot: (close) => [el('button.btn.quiet', { onclick: () => close(false) }, no), el(`button.btn${danger ? '' : '.hot'}`, { onclick: () => close(true) }, yes)] });

  /** A button that shows it is working and never runs twice. */
  function button(cls, label, job, props = {}) {
    const b = el(`button.btn${cls}`, props, label);
    b.addEventListener('click', async () => {
      if (b.disabled) return;
      b.disabled = true;
      b.prepend(el('i.spin'));
      try {
        await job(b);
      } catch (err) {
        oops(err);
      } finally {
        b.disabled = false;
        b.querySelector('.spin')?.remove();
      }
    });
    return b;
  }
  const toggle = (on, label, onchange) => {
    const b = el('button.switch', { role: 'switch', 'aria-checked': String(Boolean(on)), 'aria-label': label });
    b.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (b.classList.contains('wait')) return;
      const want = b.getAttribute('aria-checked') !== 'true';
      b.classList.add('wait');
      HB.sound('tick');
      try {
        const r = await onchange(want);
        b.setAttribute('aria-checked', String(r === undefined ? want : Boolean(r)));
      } catch (err) {
        oops(err);
      } finally {
        b.classList.remove('wait');
      }
    });
    return b;
  };
  const gain = (level) => {
    const n = { big: 3, mid: 2, small: 1, depends: 1 }[level];
    const words = { big: 'Dużo daje', mid: 'Średnio daje', small: 'Mało daje', depends: 'Zależy od gry' }[level];
    return el(`span.gain${level === 'depends' ? '.cold' : ''}`, { title: words }, [1, 2, 3].map((i) => el(`i${i <= n ? '.on' : ''}`)), el('span', words));
  };

  /* sound: made here, a few short metal clicks */
  let audio = null;
  function sound(kind) {
    if (!state.settings?.sounds) return;
    try {
      audio ??= new AudioContext();
      const t = audio.currentTime;
      const tone = (f, at, len, vol, type = 'triangle', to = f) => {
        const o = audio.createOscillator();
        const g = audio.createGain();
        o.type = type;
        o.frequency.setValueAtTime(f, t + at);
        o.frequency.exponentialRampToValueAtTime(to, t + at + len);
        g.gain.setValueAtTime(0.0001, t + at);
        g.gain.exponentialRampToValueAtTime(vol, t + at + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0001, t + at + len);
        o.connect(g).connect(audio.destination);
        o.start(t + at);
        o.stop(t + at + len + 0.02);
      };
      if (kind === 'tick') {
        tone(1900, 0, 0.03, 0.05, 'square', 900);
        tone(320, 0.012, 0.05, 0.07);
      } else if (kind === 'boost') {
        tone(60, 0, 1.6, 0.2, 'sawtooth', 240);
        tone(120, 0, 1.6, 0.08, 'triangle', 720);
      } else if (kind === 'done') {
        tone(392, 0, 0.28, 0.09);
        tone(587, 0.1, 0.32, 0.09);
        tone(784, 0.2, 0.5, 0.08);
      } else if (kind === 'go') tone(880, 0, 0.18, 0.16);
    } catch {
      // no sound card
    }
  }

  const state = { facts: {}, findings: [], games: [], tweaks: null, settings: {}, session: null, catalog: { myths: [], games: [], hidden: [], dns: [] }, played: {}, fps: [], known: false };
  const call = (name, input) => api.call(name, input);
  /** The tweaks shown here: not hidden by the catalogue. */
  const tweaks = () => (state.tweaks ?? []).filter((t) => !state.catalog.hidden.includes(t.id));
  const todo = () => tweaks().filter((t) => t.advised && !t.on && !t.fit);
  const ready = () => tweaks().filter((t) => t.advised && t.on);

  return { api, el, icon, clear, bus, forms, count, size, time, num, when, pingClass, toast, oops, sheet, ask, button, toggle, gain, sound, state, call, tweaks, todo, ready, pages: {} };
})();
