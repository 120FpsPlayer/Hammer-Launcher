'use strict';
/* Hammer Launcher – the scene behind every page: a rendered 3D picture per page (assets/scenes, listed in
   assets/scenes/scenes.js as window.HS_SCENES), cross-faded when the page changes, drifting a few pixels after the
   mouse, with embers over it and a veil that keeps the text readable (glass.css). A theme (Hammer+, Święta) tints it
   and lays its own particles over it; the player's own picture (Hammer+) takes its place.
   Cheap on purpose – players run Minecraft next to it: the picture is one still layer the compositor moves, the embers
   are a small canvas at 24 frames a second, and all of it stands still while nobody looks: the window hidden or away,
   a game running (:root.fx-hold – core.js), „Ruchome tło” off, or less motion asked for by the system.

     HS.scene.show(name, { lively })   the picture of that name ('graj', 'instancje', …; without one: 'graj'); lively: not dimmed
     HS.scene.page(id)         what js/app.js calls when a page opens: its picture, dimmed behind pages of text
     HS.scene.forPage(id)      the picture's name for a page of the launcher
     HS.scene.figure(name?, who = 'main')   where a figure stands in the picture now, in window pixels:
                               { x, y (the point between the feet), h (its height), yaw (radians), light } – null when
                               the picture has no such place. `main` is the player's own; „znajomi” has a, b, c, d round the fire
     HS.scene.onResize(fn)     calls fn when that may have moved (the window's size, another picture) – returns „stop”
     HS.scene.isle(id)         the picture of a floating island, null while there is none */

(() => {
  const { bus, state } = HS;
  const META = window.HS_SCENES ?? {};
  const FALLBACK = 'graj';
  const W = 1920;
  const H = 1080;
  const PAGES = { home: 'graj', instances: 'instancje', instance: 'instancje', mods: 'mody', worlds: 'swiaty', gallery: 'galeria', servers: 'serwery', host: 'moj-serwer', friends: 'znajomi', chat: 'znajomi', skin: 'szafa', shop: 'sklep', plus: 'sklep', season: 'sezon-1', reforge: 'przekuwanie', optimize: 'fps', settings: 'ustawienia', console: 'konsola' };
  // the pages with room for the scene itself; behind pages of text it steps back – dimmer, with fewer embers
  const LIVELY = new Set(['home', 'instances', 'skin', 'shop', 'season', 'reforge']);
  const DRIFT = 12; // px – how far the picture follows the mouse, each way (glass.css: #scene .scene-pics is that much bigger)

  const root = document.getElementById('scene');
  const pics = root.querySelector('.scene-pics');
  const canvas = root.querySelector('.scene-embers');
  const listeners = new Set();
  const isleIds = META.isles ?? ['hammer', 'survival', 'pvp', 'creative', 'skyblock', 'tech', 'magic', 'nether', 'end', 'winter', 'desert', 'ocean'];

  const known = (name) => (name && name !== 'isles' && META[name] ? name : FALLBACK);
  const src = (name) => `assets/scenes/${name}.webp`;
  let shown = null; // the picture's name
  let looks = 0; // how often look() has asked, and when this page was opened
  let opened = 0;
  let wanted = null; // the name that was asked for (it may be missing: then `shown` is the fallback)

  const moved = () => listeners.forEach((fn) => fn());

  /** Cross-fades to a picture. The old one goes once the new one is there and has faded in. */
  function show(name, { lively = true } = {}) {
    wanted = name;
    root.dataset.scene = name ?? '';
    if (root.classList.contains('lively') !== lively) {
      root.classList.toggle('lively', lively);
      restart();
    }
    looks = Math.min(looks, 4); // (another page: is it heavier to draw? – asked once it stands there)
    opened = performance.now();
    const next = known(name);
    if (next === shown) return moved();
    shown = next;
    const img = new Image();
    img.className = 'scene-pic';
    img.alt = '';
    img.decoding = 'async';
    img.src = src(next);
    const start = () => {
      if (shown !== next) return; // another page was opened in the meantime
      const old = [...pics.children];
      pics.append(img);
      void img.offsetWidth; // (the fade needs a first frame)
      img.classList.add('on');
      setTimeout(() => old.forEach((el) => el.remove()), old.length ? 620 : 0);
    };
    (img.decode ? img.decode() : Promise.resolve()).then(start, start);
    document.documentElement.style.setProperty('--scene-light', /^#[0-9a-f]{6}$/i.test(META[next]?.light ?? '') ? META[next].light : '#ffb066');
    moved();
  }

  /** Where the figure stands, in window pixels (the picture covers the window: object-fit cover, a little bigger for the drift). */
  function figure(name = shown, who = 'main') {
    const f = META[known(name ?? shown)]?.figures?.[who];
    if (!f) return null;
    const boxW = innerWidth + DRIFT * 2;
    const boxH = innerHeight + DRIFT * 2;
    const k = Math.max(boxW / W, boxH / H);
    return { x: (boxW - W * k) / 2 - DRIFT + f.x * W * k, y: (boxH - H * k) / 2 - DRIFT + f.y * H * k, h: f.h * H * k, yaw: f.yaw ?? 0, light: META[known(name ?? shown)].light ?? '#ffb066' };
  }

  /* ── standing still ── */
  const media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const still = () => document.hidden || document.documentElement.classList.contains('fx-hold') || Boolean(media?.matches) || state.settings?.themeMotion === false;

  /* ── the drift: the picture leans a little away from the mouse and eases after it ── */
  let aim = [0, 0];
  let at = [0, 0];
  let raf = 0;
  function ease() {
    raf = 0;
    if (still()) return;
    at = at.map((v, i) => v + (aim[i] - v) * 0.07);
    pics.style.transform = `translate3d(${at[0].toFixed(2)}px,${at[1].toFixed(2)}px,0)`;
    if (Math.hypot(aim[0] - at[0], aim[1] - at[1]) > 0.12) raf = requestAnimationFrame(ease);
  }
  document.addEventListener(
    'pointermove',
    (e) => {
      if ((e.pointerType && e.pointerType !== 'mouse') || still()) return;
      aim = [(0.5 - e.clientX / innerWidth) * DRIFT * 1.6, (0.5 - e.clientY / innerHeight) * DRIFT];
      if (!raf) raf = requestAnimationFrame(ease);
    },
    { passive: true },
  );

  /* ── the embers: soft warm specks that rise and burn out; drawn once from a small picture of a glow each ── */
  const FRAME = 1000 / 24;
  const CALM = 1000 / 16; // … behind pages of text, where they are only a faint glimmer
  const COUNT = 34; // in a 1366×768 window
  const g = canvas.getContext('2d');
  let w = 0;
  let hgt = 0;
  let parts = [];
  let tick = 0;
  let last = 0;
  let speck = null; // the glow, in the launcher's colour
  let speckTint = '';
  function glow() {
    const tint = getComputedStyle(document.documentElement).getPropertyValue('--glow').trim() || '255,150,58';
    if (speck && tint === speckTint) return speck;
    speckTint = tint;
    speck = document.createElement('canvas');
    speck.width = speck.height = 32;
    const c = speck.getContext('2d');
    const grad = c.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, 'rgba(255,244,214,1)');
    grad.addColorStop(0.16, `rgba(${tint},.95)`);
    grad.addColorStop(0.45, `rgba(${tint},.26)`);
    grad.addColorStop(1, `rgba(${tint},0)`);
    c.fillStyle = grad;
    c.fillRect(0, 0, 32, 32);
    return speck;
  }
  const born = (anywhere) => ({ x: Math.random() * w, y: anywhere ? Math.random() * hgt : hgt + 8, r: 2.4 + Math.random() * 5, vy: 7 + Math.random() * 20, sway: 3 + Math.random() * 9, t: Math.random() * 6.28, life: anywhere ? 0.3 + Math.random() * 0.7 : 1, fade: 1 / (12 + Math.random() * 16), a: 0.35 + Math.random() * 0.6 });
  function size() {
    if (canvas.clientWidth === w && canvas.clientHeight === hgt) return;
    w = canvas.clientWidth;
    hgt = canvas.clientHeight;
    canvas.width = w;
    canvas.height = hgt;
    const n = Math.min(60, Math.round((COUNT * w * hgt) / (1366 * 768)));
    parts = Array.from({ length: n }, (_, i) => parts[i] ?? born(true));
  }
  function draw() {
    g.clearRect(0, 0, w, hgt);
    if (!w || !root.classList.contains('embers')) return;
    const pic = glow();
    const n = root.classList.contains('lively') ? parts.length : Math.round(parts.length / 2);
    for (const p of parts.slice(0, n)) {
      g.globalAlpha = Math.max(0, p.a * Math.min(1, p.life * 3) * (0.78 + 0.22 * Math.sin(p.t * 3)));
      g.drawImage(pic, p.x - p.r * 2, p.y - p.r * 2, p.r * 4, p.r * 4);
    }
    g.globalAlpha = 1;
  }
  let rode = 0; // when they last moved in a picture the figure drew anyway
  /** The page's 3D figure (js/figure3d.js) has just drawn itself: the window is composed again as it is, so the embers move along. */
  function along() {
    if (!tick || performance.now() - last < 30) return;
    rode = performance.now();
    step();
  }
  function frame() {
    if (still()) return stop();
    if (performance.now() - rode < 90) return; // (they go with the figure)
    step();
    look();
  }

  /* A frame of ours makes the graphics card draw the whole window again, every pane of glass with its blur. One that needs
     longer than two beats of the screen for that (a computer without a graphics card, a very old one) is asked less often –
     what the window looks like stays the same, and everything else in it stays quick. */
  const waits = [];
  let every = 1;
  function look() {
    const from = performance.now();
    if (looks >= 14 || from - opened < 1500) return;
    looks += 1;
    requestAnimationFrame(() => requestAnimationFrame((now) => {
      if (document.hidden) return;
      waits.push(now - from);
      if (waits.length < 10) return;
      const mid = waits.sort((a, b) => a - b)[5];
      waits.length = 0;
      const to = mid > 140 ? 6 : mid > 90 ? 4 : mid > 60 ? 2 : 1;
      if (to === every) return;
      every = to;
      restart();
    }));
  }
  const beat = () => (root.classList.contains('lively') ? FRAME : CALM) * every;
  function restart() {
    if (!tick) return;
    clearInterval(tick);
    tick = setInterval(frame, beat());
  }
  function step() {
    shine();
    const now = performance.now();
    const dt = Math.min(0.5, (now - last) / 1000);
    last = now;
    if (!root.classList.contains('embers')) return;
    for (const p of parts) {
      p.t += dt;
      p.y -= p.vy * dt;
      p.x += Math.cos(p.t) * p.sway * dt;
      p.life -= p.fade * dt;
      if (p.y < -12 || p.life <= 0) Object.assign(p, born(false));
    }
    draw();
  }
  function stop() {
    clearInterval(tick);
    tick = 0;
    root.classList.add('still');
    // (only the background is to stand still: the shines go on by themselves)
    freeze();
    clearInterval(alone);
    alone = state.settings?.themeMotion === false && !document.hidden && !document.documentElement.classList.contains('fx-hold') ? setInterval(shine, CALM) : 0;
  }

  /* ── the shines and glows the page itself has to paint ──
     A light running over the gold letters in the title bar, over a price, the glow round a reward that waits: CSS animations
     of a background or a shadow, which the browser paints anew with every beat of the screen, on every page, all day – and
     every such picture has the whole window composed again. Here they move with the embers instead, in the same pictures, and
     not at all while they rest between two shines. What they look like is still written in the style sheets. */
  const SHINES = { 'tb-glint': 0.62, 'fx-sheen': 0.55, 'sb-sheen': 0.64, 'codes-shine': 0.55, 'sn-glow': 0 }; // the share of its time each one rests, from its beginning
  /** The light over the big buttons is moved by the graphics card itself, as smooth as the screen is – but it too rests more than half the time. */
  const SWEEPS = { 'go-sheen': 0.58, 'feat-bump-sheen': 0.7 };
  const shines = new Map(); // the animation → { el, name, since, resting }
  let alone = 0;
  function takeOver(a) {
    const rests = SHINES[a.animationName] ?? SWEEPS[a.animationName];
    if (rests === undefined || shines.has(a) || !a.effect?.target) return;
    const time = a.effect.getComputedTiming().duration;
    if (!(time > 0)) return;
    a.pause();
    shines.set(a, { el: a.effect.target, time, rests, sweeps: a.animationName in SWEEPS, since: performance.now() - (Number(a.currentTime) || 0), resting: null });
  }
  function shine() {
    const now = performance.now();
    for (const [a, s] of shines) {
      if (!s.el.isConnected || a.playState === 'idle') {
        shines.delete(a);
        continue;
      }
      const at = (now - s.since) % s.time;
      const resting = at < s.rests * s.time;
      if (resting === s.resting && (resting || s.sweeps)) continue;
      s.resting = resting;
      if (s.sweeps) a.pause();
      a.currentTime = resting ? 0 : at;
      if (s.sweeps && !resting) a.play();
    }
  }
  /** Nobody looks: nothing goes on by itself. */
  function freeze() {
    for (const [a, s] of shines) {
      if (!s.sweeps || s.resting !== false) continue;
      a.pause();
      s.resting = null;
    }
  }
  document.addEventListener('animationstart', (e) => {
    if (!(e.animationName in SHINES || e.animationName in SWEEPS)) return;
    for (const a of e.target.getAnimations({ subtree: Boolean(e.pseudoElement) })) takeOver(a);
  });
  document.getAnimations?.().forEach(takeOver); // (the title bar was there before this script)
  /** A reason to stand still came or went, or the look changed. */
  function sync() {
    // (a theme has particles of its own – js/themefx.js; the own picture and Hammer+'s animated backgrounds too)
    root.classList.toggle('embers', !document.documentElement.dataset.theme && !['stars', 'forge'].includes(document.documentElement.dataset.fx));
    size();
    if (still()) {
      stop();
      return draw();
    }
    clearInterval(alone);
    alone = 0;
    root.classList.remove('still');
    if (tick) return draw();
    last = performance.now();
    tick = setInterval(frame, beat());
    draw();
  }
  new MutationObserver(sync).observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-theme', 'data-fx', 'data-accent'] });
  document.addEventListener('visibilitychange', sync);
  media?.addEventListener?.('change', sync);
  bus.on('settings', sync);
  window.addEventListener('resize', () => {
    sync();
    moved();
  });

  const value = (v) => (typeof v === 'function' ? v() : v);
  /** (a view may name its own picture: `scene: 'sezon-2'`, or a function that says which now – the same with `lively`) */
  function forPage(id) {
    return value(HS.views[id]?.scene) ?? PAGES[id] ?? FALLBACK;
  }

  HS.scene = {
    show,
    page: (id) => show(forPage(id), { lively: value(HS.views[id]?.lively) ?? LIVELY.has(id) }),
    forPage,
    current: () => ({ name: shown, wanted, still: still() }),
    figure,
    along,
    onResize(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    ISLES: ['hammer', 'survival', 'pvp', 'creative', 'skyblock', 'tech', 'magic', 'nether', 'end', 'winter', 'desert', 'ocean'],
    isle: (id) => (isleIds.includes(id) ? `assets/scenes/isles/${id}.webp` : null),
  };
  show('graj');
  sync();
})();
