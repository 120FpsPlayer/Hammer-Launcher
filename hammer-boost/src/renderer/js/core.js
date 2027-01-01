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
  const SVG = 'http://www.w3.org/2000/svg';
  const draw = (cls, box, paths) => {
    const s = document.createElementNS(SVG, 'svg');
    s.setAttribute('viewBox', box);
    s.setAttribute('class', cls);
    s.setAttribute('aria-hidden', 'true');
    for (const d of paths) s.appendChild(document.createElementNS(SVG, 'path')).setAttribute('d', d);
    return s;
  };
  /** The filled icons, and the light line ones of the rail and the dock – the same as in Hammer Launcher. */
  const icon = (name) => draw('i', ...(window.HB_ICONS[name] ?? window.HB_ICONS.info));
  const line = (name) => draw('l', '0 0 24 24', window.HB_LINES[name] ?? window.HB_LINES.settings);
  /** The head of a page: its sign, its name, one sentence. */
  const head = (mark, title, text, ...right) => el('header.head', el('span.mark', icon(mark)), el('div', el('h1', title), text && el('p', text)), right.length > 0 && el('div.right', right));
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
  const day = (at) => new Date(at).toLocaleDateString('pl', { day: 'numeric', month: 'long', year: 'numeric' });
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
  function sheet(title, text, build, { wide = false, foot = null, stay = false, onfoot = null } = {}) {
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
      onfoot?.(box.querySelector('.foot'));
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
    let sign = null;
    b.addEventListener('click', async () => {
      if (b.disabled) return;
      b.disabled = true;
      sign = b.querySelector(':scope>svg');
      if (sign) sign.style.setProperty('display', 'none');
      b.prepend(el('i.spin'));
      try {
        await job(b);
      } catch (err) {
        oops(err);
      } finally {
        b.disabled = false;
        b.querySelector('.spin')?.remove();
        sign?.style.removeProperty('display');
      }
    });
    return b;
  }
  /** A small list under (or over) a button: items { label, small, tile, on, pick() }. */
  function menu(at, items) {
    document.querySelector('.menu')?.remove();
    const box = el('div.menu', { role: 'menu' }, items.map((x) => el(`button${x.on ? '.on' : ''}`, { role: 'menuitem', onclick: () => (shut(), x.pick()) }, x.tile, el('span', x.label, x.small && el('small', x.small)))));
    const away = (e) => box.contains(e.target) || shut();
    const keys = (e) => e.key === 'Escape' && shut();
    function shut() {
      box.remove();
      removeEventListener('pointerdown', away, true);
      removeEventListener('keydown', keys, true);
    }
    document.getElementById('layer').append(box);
    const r = at.getBoundingClientRect();
    box.style.setProperty('left', `${Math.min(r.left, innerWidth - box.offsetWidth - 12)}px`);
    box.style.setProperty('top', `${r.bottom + 8 + box.offsetHeight < innerHeight ? r.bottom + 8 : Math.max(12, r.top - box.offsetHeight - 10)}px`);
    addEventListener('pointerdown', away, true);
    addEventListener('keydown', keys, true);
    box.querySelector('button')?.focus();
  }
  const icons = new Map();
  /** A game's square: its cover, the icon of its program, or its first letters. */
  function tile(g) {
    const t = el('span.tile', { css: { '--c': g.color } });
    const letters = () => t.append(g.name.split(/[\s:/-]+/).filter(Boolean).slice(0, 2).map((w) => (/^\d+$/.test(w) ? w : w[0].toUpperCase())).join(''));
    const put = (src) => (src ? t.append(el('img', { src, alt: '' })) : letters());
    if (icons.has(g.id)) put(icons.get(g.id));
    else api.call('icon', { id: g.id }).then((src) => (icons.set(g.id, src), put(src)), letters);
    return t;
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

  /** An access code with its „Kopiuj”. */
  const codeRow = (code) => el('div.coderow', el('code', code), el('button.btn.sm', { onclick: async (e) => {
    const b = e.currentTarget;
    await navigator.clipboard.writeText(code).then(() => (b.textContent = 'Skopiowany'), () => (b.textContent = 'Zaznacz i skopiuj'));
    setTimeout(() => (b.textContent = 'Kopiuj'), 1600);
  } }, 'Kopiuj'));

  const state = { access: null, facts: {}, findings: [], games: [], tweaks: null, settings: {}, session: null, catalog: { myths: [], games: [], hidden: [], dns: [] }, played: {}, fps: [], known: false };
  const call = (name, input) => api.call(name, input);
  /** The tweaks shown here: not hidden by the catalogue. */
  const tweaks = () => (state.tweaks ?? []).filter((t) => !state.catalog.hidden.includes(t.id));
  const todo = () => tweaks().filter((t) => t.advised && !t.on && !t.fit);
  const ready = () => tweaks().filter((t) => t.advised && t.on);

  return { api, el, icon, line, head, clear, bus, forms, count, size, time, num, when, day, codeRow, pingClass, toast, oops, sheet, ask, button, menu, tile, toggle, gain, sound, state, call, tweaks, todo, ready, pages: {} };
})();
