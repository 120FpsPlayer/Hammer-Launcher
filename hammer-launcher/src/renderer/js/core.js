'use strict';
/* Hammer Launcher – shared UI helpers: DOM builder, icons, state, toasts, modals, formatting. */

(() => {
  const api = window.hs;

  /* ── DOM ── */
  function h(tag, attrs, ...children) {
    const [name, ...classes] = tag.split('.');
    const el = document.createElement(name || 'div');
    if (classes.length) el.className = classes.join(' ');
    if (attrs && (typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs))) {
      children.unshift(attrs);
      attrs = null;
    }
    for (const [k, v] of Object.entries(attrs ?? {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className += (el.className ? ' ' : '') + v;
      else if (k === 'style' && typeof v === 'object') for (const [prop, val] of Object.entries(v)) prop.startsWith('--') ? el.style.setProperty(prop, val) : (el.style[prop] = val);
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'html') el.innerHTML = v;
      else if (k === 'value' && name === 'textarea') el.value = v; // a textarea has no "value" attribute – its text is its value
      else if (k in el && typeof v !== 'string') el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    append(el, children);
    return el;
  }
  function append(el, children) {
    for (const c of children.flat(Infinity)) {
      if (c == null || c === false) continue;
      el.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return el;
  }
  function clear(el, ...children) {
    el.replaceChildren();
    return append(el, children);
  }
  /**
   * Marks an element whose text is not the launcher's own – a name the player typed, a description from the
   * network, a file name – so the English version (js/i18n.js) never translates it: raw(h('b', instance.name)).
   * With 'attrs' only the element's own title / aria-label are left alone, the text inside is still translated.
   */
  function raw(el, what = '') {
    el.setAttribute('data-no-i18n', what);
    return el;
  }

  const SVG = 'http://www.w3.org/2000/svg';
  function icon(name, cls) {
    const def = window.HS_ICONS?.[name] ?? window.HS_ICONS?.cube;
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', def[0]);
    svg.setAttribute('class', `i${cls ? ` ${cls}` : ''}`);
    svg.setAttribute('aria-hidden', 'true');
    for (const d of def[1]) {
      const p = document.createElementNS(SVG, 'path');
      p.setAttribute('d', d);
      svg.append(p);
    }
    return svg;
  }

  /*
   * The line icons of the rail and the docks (24×24, drawn with a 2 px stroke) – lighter than the filled icons above,
   * and only a few: HS.line('play').
   */
  const LINES = {
    play: ['M7 4l13 8-13 8z'],
    cube: ['M12 3l8 4.5v9L12 21l-8-4.5v-9z', 'M4 7.5l8 4.5 8-4.5M12 12v9'],
    server: ['M6 4h12a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z', 'M6 13h12a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2z', 'M8 7.5h.01M8 16.5h.01'],
    people: ['M9 4.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z', 'M3 20c0-4 3-6 6-6s6 2 6 6', 'M16 5a3.5 3.5 0 0 1 0 6.5M18 14c2 .8 3 3 3 6'],
    shirt: ['M8 4l4 2 4-2 5 4-3 4-2-1v9H8v-9l-2 1-3-4z'],
    bag: ['M5 8h14l-1 12H6z', 'M9 8a3 3 0 0 1 6 0'],
    bolt: ['M13 3L5 14h6l-1 7 8-11h-6z'],
    cog: ['M12 8.8a3.2 3.2 0 1 0 0 6.4 3.2 3.2 0 0 0 0-6.4z', 'M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1'],
    left: ['M15 5l-7 7 7 7'],
    right: ['M9 5l7 7-7 7'],
    down: ['M6 9l6 6 6-6'],
    plus: ['M12 5v14M5 12h14'],
    stop: ['M7 6h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1z'],
    globe: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18'],
    image: ['M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z', 'M3 16l5-5 4 4 3-3 6 6M15.5 8.5h.01'],
    news: ['M5 4h11v16H6a2 2 0 0 1-2-2V5a1 1 0 0 1 1-1z', 'M16 9h3a1 1 0 0 1 1 1v8a2 2 0 0 1-2 2M8 8h4M8 12h4M8 16h4'],
    search: ['M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z', 'M20.5 20.5L16 16'],
    drop: ['M12 3s6 6.6 6 11a6 6 0 0 1-12 0c0-4.4 6-11 6-11z'],
    star: ['M12 3.5l2.6 5.6 6 .7-4.5 4.1 1.2 6-5.3-3-5.3 3 1.2-6-4.5-4.1 6-.7z'],
    flame: ['M12 3c1 3.5 5 5.4 5 10a5 5 0 0 1-10 0c0-2 1-3 1.6-4.2.5 1 1.1 1.5 1.9 1.7C10.2 7.5 10.8 5 12 3z'],
    sword: ['M19.5 4.5l-9.7 9.7M19.5 4.5h-4L7.3 12.7l4 4 8.2-8.2zM6 11.5l6.5 6.5M8.5 15.5L4.5 19.5'],
    snow: ['M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9M9.5 4.5L12 7l2.5-2.5M9.5 19.5L12 17l2.5 2.5'],
    leaf: ['M20 4C9 4 5 9 5 14.5c0 1.5.5 3 1.5 4C16 18.5 20 14 20 4z', 'M4 20.5C7 15 10.5 12 15 9.5'],
    paw: ['M12 12.4c-2.7 0-5 2.3-5 4.5 0 1.7 1.2 2.6 2.6 2.6 1 0 1.6-.4 2.4-.4s1.4.4 2.4.4c1.4 0 2.6-.9 2.6-2.6 0-2.2-2.3-4.5-5-4.5z', 'M9.2 4.2c-1.1 0-1.8 1.2-1.6 2.7.2 1.4 1.1 2.4 2.1 2.3s1.6-1.3 1.4-2.7c-.2-1.3-1-2.3-1.9-2.3zM14.8 4.2c1.1 0 1.8 1.2 1.6 2.7-.2 1.4-1.1 2.4-2.1 2.3s-1.6-1.3-1.4-2.7c.2-1.3 1-2.3 1.9-2.3zM4.9 9.3c-1 .3-1.3 1.5-.8 2.7.5 1.2 1.6 1.9 2.5 1.6s1.2-1.5.7-2.7c-.4-1.1-1.5-1.8-2.4-1.6zM19.1 9.3c1 .3 1.3 1.5.8 2.7-.5 1.2-1.6 1.9-2.5 1.6s-1.2-1.5-.7-2.7c.4-1.1 1.5-1.8 2.4-1.6z'],
    bubble: ['M10 8a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11z', 'M17.5 4a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM7.5 12a3 3 0 0 1 2-1.5'],
    move: ['M12 3v18M3 12h18', 'M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3'],
    petal: ['M12 21c-6-3.6-6.6-11.6-2.6-16.4L12 7l2.6-2.4C18.6 9.4 18 17.4 12 21z', 'M12 18v-7'],
    skull: ['M5.5 14.5a7.5 7.5 0 1 1 13 0c-.6 1-1.5 1.5-1.5 2.5v2H7v-2c0-1-.9-1.5-1.5-2.5z', 'M9.3 11.5h.01M14.7 11.5h.01M10.5 19v-2M13.5 19v-2'],
    crown: ['M4 8l4 4 4-7 4 7 4-4-1.5 10h-13z', 'M6 20.5h12'],
    ghost: ['M5.5 20V11a6.5 6.5 0 0 1 13 0v9l-2.2-1.7-2.1 1.7-2.2-1.7L9.8 20l-2.1-1.7z', 'M9.7 11h.01M14.3 11h.01'],
    dice: ['M6 4h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z', 'M8.6 8.6h.01M12 12h.01M15.4 15.4h.01'],
    grid: ['M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z'],
    puzzle: ['M9 4a2 2 0 0 1 4 0v2h4a1 1 0 0 1 1 1v3h1a2 2 0 0 1 0 4h-1v5a1 1 0 0 1-1 1h-4v-1a2 2 0 0 0-4 0v1H5a1 1 0 0 1-1-1v-4h1a2 2 0 0 0 0-4H4V7a1 1 0 0 1 1-1h4z'],
  };
  function line(name, cls) {
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('class', `i line${cls ? ` ${cls}` : ''}`);
    svg.setAttribute('aria-hidden', 'true');
    for (const d of LINES[name] ?? LINES.cube) {
      const p = document.createElementNS(SVG, 'path');
      p.setAttribute('d', d);
      svg.append(p);
    }
    return svg;
  }

  /* ── formatting (Polish; numbers and dates follow the language – the words are translated by js/i18n.js) ── */
  const i18n = window.HS_I18N;
  /** 'pl-PL', or 'en-GB' when the launcher speaks English. */
  const locale = () => i18n.locale();
  const formats = {};
  const nf = { format: (n) => (formats[locale()] ??= new Intl.NumberFormat(locale())).format(n) };
  /** "1.5" as the language writes it: with a comma in Polish. */
  const dec = (text) => (i18n.lang === 'en' ? text : text.replace('.', ','));
  const fmt = {
    num: (n) => nf.format(n ?? 0),
    // ("92M" / "21K" in English – the British "92m" reads like metres)
    compact: (n) => new Intl.NumberFormat(i18n.lang === 'en' ? 'en-US' : locale(), { notation: 'compact', maximumFractionDigits: 1 }).format(n ?? 0),
    gb: (bytes, d = 1) => `${dec((bytes / 1024 ** 3).toFixed(d))} GB`,
    mb: (mb) => (mb >= 1024 ? `${dec((mb / 1024).toFixed(mb % 1024 ? 1 : 0))} GB` : `${mb} MB`),
    size: (b) => (b >= 1024 ** 3 ? fmt.gb(b, b >= 10 * 1024 ** 3 ? 1 : 2) : b >= 1024 ** 2 ? `${dec((b / 1024 ** 2).toFixed(1))} MB` : `${Math.max(1, Math.round(b / 1024))} KB`),
    plural: (n, one, few, many) => {
      const a = Math.abs(n);
      if (a === 1) return one;
      if (a % 10 >= 2 && a % 10 <= 4 && (a % 100 < 10 || a % 100 >= 20)) return few;
      return many;
    },
    count: (n, one, few, many) => `${nf.format(n)} ${fmt.plural(n, one, few, many)}`,
    duration(ms) {
      const m = Math.floor((ms ?? 0) / 60000);
      if (m < 1) return 'mniej niż minuta';
      if (m < 60) return `${m} min`;
      const hrs = Math.floor(m / 60);
      return `${hrs} h${m % 60 ? ` ${m % 60} min` : ''}`;
    },
    ago(ts) {
      if (!ts) return 'nigdy';
      const s = Math.round((Date.now() - new Date(ts).getTime()) / 1000);
      if (s < 60) return 'przed chwilą';
      const m = Math.round(s / 60);
      if (m < 60) return `${m} min temu`;
      const hr = Math.round(m / 60);
      if (hr < 24) return `${hr} ${fmt.plural(hr, 'godzinę', 'godziny', 'godzin')} temu`;
      const d = Math.round(hr / 24);
      if (d === 1) return 'wczoraj';
      if (d < 30) return `${d} dni temu`;
      return new Date(ts).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' });
    },
    date: (ts) => new Date(ts).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' }),
    /** "16 grudnia" / "December 16" – a day this year, in the window's language. */
    day: (ts) => new Date(ts).toLocaleDateString(locale(), { day: 'numeric', month: 'long' }),
    /** "14:05" – a time of today (or of the next hours) in the window's language. */
    time: (ts) => new Date(ts).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }),
    /** "11 lis, 14:05" – for lists (test history, restore points). */
    dateTime: (ts) => new Date(ts).toLocaleString(locale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }),
    /** Frames per second: whole numbers from 100 up, one decimal below ("240", "58,4"). */
    fps: (n) => (n >= 100 ? nf.format(Math.round(n)) : dec(String(Math.round((n ?? 0) * 10) / 10))),
  };

  const LOADERS = {
    vanilla: { name: 'Vanilla', hint: 'Czysty Minecraft, bez modów' },
    fabric: { name: 'Fabric', hint: 'Lekki i szybki – najlepszy do optymalizacji', since: '1.3' },
    quilt: { name: 'Quilt', hint: 'Odgałęzienie Fabric, działa z większością jego modów' },
    forge: { name: 'Forge', hint: 'Klasyka – duże, starsze paczki modów' },
    neoforge: { name: 'NeoForge', hint: 'Następca Forge dla nowych wersji', since: '1.20.1' },
  };

  const TILES = {
    hammer: ['hammer', '#ffc68a', '#e8650e'],
    grass: ['seedling', '#8fe39c', '#2b8a4a'],
    diamond: ['gem', '#8ee8ff', '#2385d0'],
    sword: ['shield', '#e1e6ee', '#5f6b7c'],
    pickaxe: ['mountain', '#d9b38a', '#7a5130'],
    creeper: ['skull', '#9be98a', '#357f2d'],
    nether: ['fire', '#ff9a76', '#b01f1a'],
    end: ['dragon', '#d0aaff', '#5a2cae'],
    rocket: ['rocket', '#ffd877', '#de6b22'],
    star: ['star', '#ffe48f', '#e59a12'],
  };

  function tile(instance, size = 44) {
    const url = instance?.modpack?.iconUrl;
    const [ic, c1, c2] = TILES[instance?.icon] ?? TILES.hammer;
    const el = h('div.tile', { style: { '--s': `${size}px`, '--c1': c1, '--c2': c2 } });
    if (url && /^(https:\/\/|data:image\/)/.test(url)) {
      const img = h('img', { src: url, alt: '', loading: 'lazy' });
      img.onerror = () => clear(el, icon(ic));
      el.append(img);
    } else el.append(icon(ic));
    return el;
  }

  /** Player head from the Minecraft skin (face + hat layer), no third-party service. */
  function head(account, size = 36) {
    const el = h('div.head', { style: { '--s': `${size}px` } });
    const skin = account?.skinUrl;
    if (skin && /^(https:\/\/|data:image\/)/.test(skin)) {
      const s = size;
      el.style.backgroundImage = `url("${skin}"), url("${skin}")`;
      el.style.backgroundSize = `${s * 8}px ${s * 8}px, ${s * 8}px ${s * 8}px`;
      el.style.backgroundPosition = `${-s * 5}px ${-s}px, ${-s}px ${-s}px`;
    } else el.textContent = (account?.name ?? '?').slice(0, 1).toUpperCase();
    return el;
  }

  /* ── Minecraft skins on a canvas ── */
  // Where each body part sits in the skin file: [x, y] of its front and back, for the base and the second layer.
  const SKIN_PARTS = {
    head: { size: [8, 8], front: [8, 8], back: [24, 8], over: { front: [40, 8], back: [56, 8] }, grow: 0.5 },
    body: { size: [8, 12], front: [20, 20], back: [32, 20], over: { front: [20, 36], back: [32, 36] }, grow: 0.25 },
    rightArm: { size: [4, 12], front: [44, 20], back: [52, 20], over: { front: [44, 36], back: [52, 36] }, grow: 0.25, arm: true },
    leftArm: { size: [4, 12], front: [36, 52], back: [44, 52], over: { front: [52, 52], back: [60, 52] }, grow: 0.25, arm: true, mirror: 'rightArm' },
    rightLeg: { size: [4, 12], front: [4, 20], back: [12, 20], over: { front: [4, 36], back: [12, 36] }, grow: 0.25 },
    leftLeg: { size: [4, 12], front: [20, 52], back: [28, 52], over: { front: [4, 52], back: [12, 52] }, grow: 0.25, mirror: 'rightLeg' },
  };

  /**
   * Draws a player from a skin image: head, body, arms and legs, with the second layer (hat, jacket, sleeves)
   * slightly bigger on top. slim = the 3-pixel "Alex" arms; back = seen from behind. Old 64×32 skins have no left
   * arm and leg of their own – those mirror the right ones. cape: a loaded cape picture – seen from behind it hangs
   * from the shoulders over the back (10×16 pixels of the cape's outer side), under the head; capeFrame: the picture
   * of a moving cape's strip to show. look: Dodatki – [{ img, x, y, w, h, under }] in skin pixels of the figure (the
   * head is x 4–12, y 0–8), drawn over it (under: behind it); top: skin pixels of room above the figure for them,
   * left: room on its left (a pet floats beside it – the canvas is wider by left + the room on the right).
   */
  function paintSkin(canvas, img, { slim = false, back = false, cape = null, capeFrame = 0, look = [], top = 0, left = 0 } = {}) {
    const g = canvas.getContext('2d');
    const u = canvas.height / (34 + top); // the figure is 16×32 skin pixels, plus one pixel of room around for the second layer
    const legacy = img.naturalHeight === 32;
    const arm = slim && !legacy ? 3 : 4;
    const side = back ? 'back' : 'front';
    g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, canvas.width, canvas.height);
    // Where the parts stand, seen from the front; from behind, left and right swap places.
    const place = { head: [4, 0], body: [4, 8], rightArm: [4 - arm, 8], leftArm: [12, 8], rightLeg: [4, 20], leftLeg: [8, 20] };
    if (back) Object.assign(place, { rightArm: [12, 8], leftArm: [4 - arm, 8], rightLeg: [8, 20], leftLeg: [4, 20] });
    const draw = (name, layer) => {
      const part = SKIN_PARTS[name];
      const mirrored = legacy && part.mirror;
      const from = mirrored ? SKIN_PARTS[part.mirror] : part;
      let [sx, sy] = layer ? from.over[side] : from[side];
      const w = part.arm ? arm : part.size[0];
      // Slim arms are one pixel narrower, so the back of the arm starts one pixel earlier in the file.
      if (part.arm && back && arm === 3) sx -= 1;
      const grow = layer ? part.grow : 0;
      const x = (1 + left + place[name][0] - grow) * u;
      const y = (1 + top + place[name][1] - grow) * u;
      const dw = (w + grow * 2) * u;
      const dh = (part.size[1] + grow * 2) * u;
      g.save();
      if (mirrored) {
        g.translate(x + dw, y);
        g.scale(-1, 1);
        g.drawImage(img, sx, sy, w, part.size[1], 0, 0, dw, dh);
      } else g.drawImage(img, sx, sy, w, part.size[1], x, y, dw, dh);
      g.restore();
    };
    const order = ['rightLeg', 'leftLeg', 'body', 'rightArm', 'leftArm', 'head'];
    // Dodatki: wings peek out from behind the figure (front view), everything else is drawn over it.
    // Clothes (skin: true – a shirt, trousers, shoes) lie right on the skin: under the cape and everything else worn.
    const extras = (under, skin = false) => {
      for (const o of look) if (Boolean(o.under) === under && Boolean(o.skin) === skin && o.img) g.drawImage(o.img, (1 + left + o.x) * u, (1 + top + o.y) * u, o.w * u, o.h * u);
    };
    extras(true);
    if (back && cape) {
      const limbs = order.filter((n) => n !== 'head');
      for (const name of limbs) draw(name, false);
      if (!legacy) for (const name of limbs) draw(name, true);
      extras(false, true);
      const k = cape.naturalWidth / 64; // high-resolution capes keep the same layout; a moving one is a strip of them
      g.drawImage(cape, k, k + capeFrame * 32 * k, 10 * k, 16 * k, (1 + left + 3) * u, (1 + top + 8) * u, 10 * u, 16 * u);
      draw('head', false);
      draw('head', true);
      extras(false);
      return;
    }
    for (const name of order) draw(name, false);
    // The second layer: old skins only have the hat.
    for (const name of legacy ? ['head'] : order) draw(name, true);
    extras(false, true);
    extras(false);
  }

  /* ── Ruchome peleryny: one timer moves every animated picture on the screen (none while nothing moves) ── */
  const movers = new Set();
  let moverTimer = null;
  const reducedMotion = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  /** Calls draw(n) with a frame counter fps times a second while the canvas is on the page (just once with less motion). */
  function animate(canvas, fps, draw) {
    draw(0);
    if (reducedMotion()) return;
    movers.add({ canvas, fps, draw, born: Date.now(), seen: false, last: 0 });
    moverTimer ??= setInterval(() => {
      const now = Date.now();
      for (const m of movers) {
        if (m.canvas.isConnected) m.seen = true;
        else {
          // gone from the page (or never shown within 10 s): forget it
          if (m.seen || now - m.born > 10000) movers.delete(m);
          continue;
        }
        const n = Math.floor((now * m.fps) / 1000);
        if (n !== m.last) {
          m.last = n;
          m.draw(n);
        }
      }
      if (!movers.size) {
        clearInterval(moverTimer);
        moverTimer = null;
      }
    }, 40);
  }

  const CAPE_SRC = /^(https:\/\/|data:image\/png|assets\/capes\/[a-z0-9_-]+\.png$)/;
  const LOOK_SRC = /^assets\/cosmetics\/[a-z0-9_-]+-(front|back)\.png$/;
  const loadImg = (src) =>
    new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    });

  /**
   * The room Dodatki need around the figure, in skin pixels: { top, left, right }. The figure with its one pixel of
   * room around is 18×34; with anything worn there are 8 pixels above the head (more for a tall hat with a halo over
   * it), and a pet beside the figure makes the canvas wider on its side (left from the front, right from behind).
   */
  function lookRoom(look) {
    const extras = (look ?? []).filter((o) => o && LOOK_SRC.test(o.src ?? ''));
    if (!extras.length) return { top: 0, left: 0, right: 0 };
    const num = (v) => Number(v) || 0;
    return {
      top: Math.min(22, Math.max(8, Math.ceil(-Math.min(...extras.map((o) => num(o.y)))))),
      left: Math.min(14, Math.max(0, Math.ceil(-1 - Math.min(...extras.map((o) => num(o.x)))))),
      right: Math.min(14, Math.max(0, Math.ceil(Math.max(...extras.map((o) => num(o.x) + num(o.w))) - 17))),
    };
  }

  /**
   * A canvas with the player drawn from a skin (https or data URL). height = pixels on screen. cape: the cape worn
   * (seen from behind); capeFrames / capeFps: a moving cape (a strip of pictures) – it moves on the preview too.
   * look: Dodatki for this side – [{ src: assets/cosmetics/<id>-front|back.png, x, y, w, h, under, skin }]; with any, the
   * canvas gets room around the figure for them (lookRoom) – it grows upwards and to the side of a pet, the figure
   * keeps its size.
   */
  function skinView(src, { slim = false, back = false, height = 256, cape = null, capeFrames = 1, capeFps = 10, look = [] } = {}) {
    const unit = Math.max(1, Math.round(height / 34));
    const extras = (look ?? []).filter((o) => o && LOOK_SRC.test(o.src ?? ''));
    const { top, left, right } = lookRoom(extras);
    const label = back ? (cape ? 'Skórka od tyłu, z peleryną' : 'Skórka od tyłu') : 'Skórka od przodu';
    const canvas = h('canvas.skin-view', { width: (18 + left + right) * unit, height: (34 + top) * unit, role: 'img', 'aria-label': extras.length ? `${label} – z dodatkami` : label });
    if (!src || !/^(https:\/\/|data:image\/png)/.test(src)) return canvas;
    const withCape = back && cape && CAPE_SRC.test(cape);
    Promise.all([loadImg(src), withCape ? loadImg(cape).catch(() => null) : null, Promise.all(extras.map((o) => loadImg(o.src).catch(() => null)))])
      .then(([img, capeImg, imgs]) => {
        const lookImgs = extras.map((o, i) => ({ ...o, img: imgs[i] }));
        const paint = (n) => paintSkin(canvas, img, { slim, back, cape: capeImg, capeFrame: capeFrames > 1 ? n % capeFrames : 0, look: lookImgs, top, left });
        if (capeImg && capeFrames > 1) animate(canvas, capeFps, paint);
        else paint(0);
      })
      .catch(() => canvas.classList.add('broken'));
    return canvas;
  }

  /**
   * The side of a cape others see, cut out of its picture: { film, w, h, frames } – a canvas with the 10×16 faces of every
   * frame beside one another. A moving cape's own picture is a strip of up to 512×6144 pixels (12 MB in memory) of which
   * a tile needs a tenth: it is cut once and let go, so a page full of moving capes stays light. The launcher's own ones are kept.
   */
  const capeFilms = new Map();
  function capeFilm(src, frames) {
    const key = `${src}|${frames}`;
    if (capeFilms.has(key)) return capeFilms.get(key);
    const film = new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const k = img.naturalWidth / 64; // high-resolution capes keep the same layout
        const n = frames || Math.max(1, Math.round(img.naturalHeight / (32 * k)));
        const w = Math.max(10, Math.round(10 * k));
        const height = Math.max(16, Math.round(16 * k));
        const canvas = document.createElement('canvas');
        canvas.width = w * n;
        canvas.height = height;
        const g = canvas.getContext('2d');
        g.imageSmoothingEnabled = false;
        for (let i = 0; i < n; i += 1) g.drawImage(img, k, k + i * 32 * k, 10 * k, 16 * k, i * w, 0, w, height);
        resolve({ film: canvas, w, h: height, frames: n });
      };
      img.onerror = reject;
      img.src = src;
    });
    if (src.startsWith('assets/capes/')) capeFilms.set(key, film);
    film.catch(() => capeFilms.delete(key));
    return film;
  }

  /**
   * A cape as the player sees it from behind (the 10×16 outer side of the cape texture). `src` is a cape of the
   * account (https or data URL) or one of the launcher's own Hammer+ capes (assets/capes/<id>.png). frames / fps: a
   * moving cape – its picture is a strip of `frames` cape pictures one under the other, played in a loop (0: count them).
   */
  function capeView(src, height = 64, { frames = 1, fps = 10 } = {}) {
    const unit = Math.max(1, Math.round(height / 16));
    const canvas = h('canvas.cape-view', { width: 10 * unit, height: 16 * unit, role: 'img', 'aria-label': frames > 1 ? 'Ruchoma peleryna' : 'Peleryna' });
    if (!src || !CAPE_SRC.test(src)) return canvas;
    capeFilm(src, frames)
      .then(({ film, w, h: high, frames: n }) => {
        const g = canvas.getContext('2d');
        g.imageSmoothingEnabled = false;
        const paint = (i) => {
          g.clearRect(0, 0, canvas.width, canvas.height);
          g.drawImage(film, (i % n) * w, 0, w, high, 0, 0, canvas.width, canvas.height);
        };
        if (n > 1) animate(canvas, fps, paint);
        else paint(0);
      })
      .catch(() => {});
    return canvas;
  }

  /** Slim ("Alex") skins leave the fourth column of the arm empty – a good first guess for the model switch. */
  function looksSlim(img) {
    if (img.naturalWidth !== 64 || img.naturalHeight !== 64) return false;
    try {
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0);
      const px = g.getImageData(54, 20, 2, 12).data;
      for (let i = 3; i < px.length; i += 4) if (px[i] !== 0) return false;
      return true;
    } catch {
      return false;
    }
  }

  /* ── the launcher's colour (Ustawienia → Wygląd) ── */
  const ACCENTS = [
    { value: 'orange', label: 'Pomarańczowy', color: '#ff9f43' },
    { value: 'gold', label: 'Złoty', color: '#f5c542' },
    { value: 'red', label: 'Czerwony', color: '#ff6b5e' },
    { value: 'blue', label: 'Niebieski', color: '#5aa9ff' },
    { value: 'green', label: 'Zielony', color: '#4fd68a' },
    { value: 'purple', label: 'Fioletowy', color: '#b08cff' },
  ];
  function applyAccent(value) {
    const accent = ACCENTS.some((a) => a.value === value) ? value : 'orange';
    if (accent === 'orange') delete document.documentElement.dataset.accent;
    else document.documentElement.dataset.accent = accent;
  }

  /* ── Hammer+ looks: any accent colour, an animated background, the player's own picture behind the pages ── */
  const FX = [
    { value: 'classic', label: 'Klasyczne', hint: 'iskry jak dotąd' },
    { value: 'aurora', label: 'Zorza', hint: 'powoli falujące światła' },
    { value: 'forge', label: 'Kuźnia', hint: 'żar i iskry z dołu' },
    { value: 'stars', label: 'Gwiazdy', hint: 'nocne niebo' },
  ];
  const ACCENT_VARS = { accent: '--accent', accent2: '--accent2', accent3: '--accent3', accentHi: '--accent-hi', ink: '--accent-ink', glow: '--glow' };
  const plusOn = () => Boolean(state.plus?.active);
  /* Motywy launchera (Hammer+): a theme sets every colour and its own moving background (js/themes.js, js/themefx.js). */
  /** The theme the player picked – 'default' without Hammer+ or without a theme. */
  const themeChosen = () => (plusOn() && window.HS_THEMES?.IDS.includes(state.settings?.theme) ? state.settings.theme : 'default');
  /**
   * The seasonal look the shop has on now ('christmas' or null) – what the news feed says (the setting keeps the last
   * answer for a start without internet), unless the player turned it off in Ustawienia → Wygląd.
   */
  function seasonNow() {
    const s = state.settings ?? {};
    if (s.seasonTheme === false) return null;
    const season = state.feed ? state.feed.season : s.season;
    return season === 'christmas' && window.HS_THEMES?.SEASON_IDS.includes(season) ? season : null;
  }
  /**
   * The theme that is on right now: the one the player picked (Hammer+), otherwise the seasonal one while it is on,
   * otherwise 'default' (the look of the settings below).
   */
  const themeNow = () => (themeChosen() !== 'default' ? themeChosen() : (seasonNow() ?? 'default'));
  /** The animated background that is on right now – null for the classic one (always without Hammer+, and under a theme). */
  const fxNow = () => (plusOn() && themeNow() === 'default' && FX.some((f) => f.value === state.settings.heroStyle && f.value !== 'classic') ? state.settings.heroStyle : null);
  /** The layer the animated backgrounds are drawn in (pure CSS). `style` fixes one for a preview; without it the layer follows the settings. */
  function fxLayer(style) {
    return h('div', { class: `fx${style ? ` ${style}` : ` live${fxNow() ? ` ${fxNow()}` : ''}`}`, 'aria-hidden': 'true' });
  }
  /**
   * Puts the look from the settings on the page. `previewColor` ("#rrggbb") shows a colour before it is saved
   * (while the player drags in the colour picker). Without Hammer+ everything falls back to the free look.
   */
  function applyTheme(previewColor) {
    const root = document.documentElement;
    const s = state.settings ?? {};
    const custom = plusOn() && themeNow() === 'default' ? previewColor ?? (s.accent === 'custom' ? s.accentColor : null) : null;
    const colours = custom ? window.HS_THEME.palette(custom) : null;
    for (const name of Object.values(ACCENT_VARS)) root.style.removeProperty(name);
    if (colours) {
      root.dataset.accent = 'custom';
      for (const [key, name] of Object.entries(ACCENT_VARS)) root.style.setProperty(name, colours[key]);
    } else applyAccent(s.accent);
    root.classList.toggle('no-blur', s.glassBlur === false); // „Rozmycie szkła” off (glass.css)
    const fx = fxNow();
    if (fx) root.dataset.fx = fx;
    else delete root.dataset.fx;
    for (const layer of document.querySelectorAll('.fx.live')) layer.className = `fx live${fx ? ` ${fx}` : ''}`;
    const backdrop = document.getElementById('backdrop');
    const picture = plusOn() && themeNow() === 'default' ? state.backgroundUrl : null; // a theme brings its own background
    if (backdrop) {
      backdrop.style.backgroundImage = picture ? `url("${picture}")` : '';
      backdrop.classList.toggle('on', Boolean(picture));
    }
    window.HS_THEME_FX?.apply(themeNow(), { motion: s.themeMotion !== false }); // after the accent: a theme's colours win
  }

  /* ── tiny event bus + app state ── */
  const listeners = new Map();
  const bus = {
    on(evt, fn) {
      if (!listeners.has(evt)) listeners.set(evt, new Set());
      listeners.get(evt).add(fn);
      return () => listeners.get(evt)?.delete(fn);
    },
    /**
     * Like on, for whatever draws: never between the press and the release of the mouse button (afterPress) – new młotki, a
     * friend who came, a game that ended may be told at any moment, and a pressed button that is taken away loses its click.
     */
    calm(evt, fn) {
      let live = true;
      let waits = false;
      let last;
      const off = bus.on(evt, (data) => {
        last = data;
        if (waits) return;
        waits = true;
        afterPress(() => ((waits = false), live && fn(last)));
      });
      return () => ((live = false), off());
    },
    emit(evt, data) {
      // Only the listeners there when the event was sent, and only while they still are: a listener that draws its
      // tab again (the start screen on 'accounts') adds the new tab's listeners to this very set – walking the live
      // set would call them too, and they draw the tab again… the window froze for good after a sign-in.
      const set = listeners.get(evt);
      for (const fn of set ? [...set] : []) {
        if (!set.has(fn)) continue; // taken off by an earlier listener (its tab was closed)
        try {
          fn(data);
        } catch (err) {
          console.error(err);
        }
      }
    },
  };

  const state = {
    info: null,
    settings: {},
    accounts: [],
    instances: [],
    running: new Map(), // instanceId → 'starting' | 'running'
    progress: new Map(), // instanceId → { stage, label, done, total, percent }
    logs: new Map(), // instanceId → [{ line, stream }]
    crashes: new Map(), // instanceId → crash analysis
    benchmarks: new Set(), // instances whose game runs as an FPS test right now
    benchResults: new Map(), // instanceId → how the last FPS test of this launcher run ended ('benchmark:done')
    playSummary: null, // „Podsumowanie gry” of the last session – shown on the start screen until dismissed
    updates: { checkedAt: null, total: 0, instances: [] }, // mod updates found by the background check: [{ id, name, count }]
    plus: null, // Hammer+: { active, until, account, reason, text, … } from the launcher
    feed: null, // Aktualności and the shop's message: { news, source, alert, release, ok, seenAt } – null until the launcher answered
    selfUpdate: null, // the launcher's own update: { status, current, latest, percent, notes, error, release, required, … }
    backgroundUrl: null, // the player's own launcher background (Hammer+)
    get account() {
      return this.accounts.find((a) => a.id === this.settings.selectedAccount) ?? this.accounts[0] ?? null;
    },
    get instance() {
      return this.instances.find((i) => i.id === this.settings.selectedInstance) ?? this.instances[0] ?? null;
    },
    async refreshInstances() {
      this.instances = await api.instances.list();
      bus.emit('instances', this.instances);
      return this.instances;
    },
    async refreshAccounts() {
      this.accounts = await api.accounts.list();
      this.settings = await api.settings.get();
      bus.emit('accounts', this.accounts);
      return this.accounts;
    },
    async setSettings(patch) {
      this.settings = await api.settings.set(patch);
      bus.emit('settings', this.settings);
      return this.settings;
    },
    async selectInstance(id) {
      await this.setSettings({ selectedInstance: id });
      bus.emit('instances', this.instances);
    },
  };

  /* ── „BETA” next to the launcher's name (launcher.config.json → channel: "beta") ── */
  const isBeta = () => state.info?.config?.channel === 'beta';
  /** The small mark that goes right after the name – nothing in a stable build. */
  function betaPill() {
    return isBeta() ? h('span.beta-pill', { title: 'Wersja beta' }, 'BETA') : null;
  }

  /* ── toasts ── */
  const TOAST_ICONS = { chat: 'chat', ok: 'check-circle', err: 'x-circle', warning: 'warning', info: 'info' };
  /** `action` ({ label, onClick }) adds one button to the message – an offer the player may take or let pass. */
  function toast(kind, text, ms = 4200, action = null) {
    const root = document.getElementById('toasts');
    const el = h(`div.toast.${kind}`, icon(TOAST_ICONS[kind] ?? 'info'), h('div', text, action ? h('button.btn.sm', { type: 'button', onclick: () => action.onClick() }, action.label) : null));
    root.append(el);
    while (root.children.length > 4) root.firstChild.remove();
    const close = () => {
      el.classList.add('out');
      setTimeout(() => el.remove(), 200);
    };
    el.addEventListener('click', close);
    let timer = setTimeout(close, ms);
    if (!action) return;
    // (a button never goes away from under the mouse, or from under the keyboard)
    const stay = () => clearTimeout(timer);
    const go = () => {
      clearTimeout(timer);
      if (!el.matches(':hover, :focus-within')) timer = setTimeout(close, 2500);
    };
    for (const [on, off] of [['pointerenter', 'pointerleave'], ['focusin', 'focusout']]) (el.addEventListener(on, stay), el.addEventListener(off, go));
  }

  /** Puts text on the clipboard (through the launcher – it works without the window being asked for permission). */
  async function copyText(text, okText = 'Skopiowano do schowka.') {
    try {
      await api.clipboard.write(text);
      toast('ok', okText);
      return true;
    } catch {
      toast('err', 'Nie udało się skopiować do schowka.');
      return false;
    }
  }

  /**
   * A progress bar inside a dialog that follows one kind of long task (the `scope` of the launcher's
   * 'task:progress' events) – empty until the task says something. Returns { el, stop }.
   */
  function taskBar(scope) {
    const el = h('div.task-bar');
    const stop = api.on('task:progress', (p) => {
      if (p.scope !== scope || !el.isConnected) return;
      const pct = p.total > 0 ? Math.min(100, Math.round((p.done / p.total) * 100)) : null;
      clear(el, h('div.label', h('b.ellipsis', p.label ?? 'Pracuję…'), pct != null ? h('span', `${pct}%`) : null), h(`div.progress${pct == null ? '.indeterminate' : ''}`, h('i', { style: { '--w': `${pct ?? 0}%` } })));
    });
    return { el, stop };
  }

  /** Runs an async action and shows its error as a toast; returns undefined on failure. */
  async function attempt(fn, okText) {
    try {
      const res = await fn();
      if (okText) toast('ok', typeof okText === 'function' ? okText(res) : okText);
      return res;
    } catch (err) {
      toast('err', err?.message ?? String(err), 6500);
      return undefined;
    }
  }

  // A click whose work failed with nobody listening (picking an instance or an account while settings.json cannot be
  // written, a list refreshed after a save…) must not look like a dead button: the launcher's own message is shown.
  // Only its messages – a plain Error from the main process; a bug in the page stays in the console.
  let lastSilent = ['', 0];
  window.addEventListener('unhandledrejection', (e) => {
    const err = e.reason;
    if (!(err instanceof Error) || err.constructor !== Error || !err.message) return;
    e.preventDefault();
    if (lastSilent[0] === err.message && Date.now() - lastSilent[1] < 3000) return; // one toast for a burst of the same failure
    lastSilent = [err.message, Date.now()];
    toast('err', err.message, 6500);
  });

  /** Disables a button and shows a spinner while the promise runs. */
  async function busy(btn, fn) {
    if (!btn) return fn();
    const old = [...btn.childNodes];
    btn.disabled = true;
    clear(btn, h('span.spinner'), old.filter((n) => n.nodeType === 3 || n.tagName === 'SPAN').map((n) => n.cloneNode(true)));
    try {
      return await fn();
    } finally {
      btn.disabled = false;
      clear(btn, old);
    }
  }

  /**
   * Runs fn now – or, while a mouse button is held down, right after that click. A page that draws itself again between
   * the press and the release (an answer from the website, Hammer+ switched on) takes the pressed button out of the page,
   * and the browser drops the click: the player clicks and nothing happens.
   */
  let pressed = 0; // the timer of the press, 0: no button is held down
  let presses = 0; // which press it is: the late end of one never ends the next (a double click)
  const afterClick = [];
  function released() {
    clearTimeout(pressed);
    pressed = 0;
    for (const fn of afterClick.splice(0)) {
      try {
        fn();
      } catch (err) {
        console.error(err);
      }
    }
  }
  document.addEventListener('pointerdown', () => {
    presses += 1;
    clearTimeout(pressed);
    pressed = setTimeout(released, 6000); // (a release outside the window never comes: the next move of the mouse tells, and nobody waits longer than this)
  }, true);
  // (a timer, not the click itself: a form is sent only after everybody has heard of the click – a button taken away by then sends nothing)
  for (const type of ['pointerup', 'pointercancel']) {
    document.addEventListener(type, () => {
      const mine = presses;
      if (pressed) setTimeout(() => mine === presses && pressed && released());
    }, true);
  }
  document.addEventListener('pointermove', (e) => pressed && e.buttons === 0 && released(), { capture: true, passive: true });
  window.addEventListener('blur', () => pressed && released());
  function afterPress(fn) {
    if (pressed) afterClick.push(fn);
    else fn();
  }

  /**
   * Draws a page anew around a field somebody may be typing in: `field` is the same element before and after, and the keyboard
   * and the place in its text stay – a field taken out of the page, if only for a moment, loses both. (So the new page is made
   * inside `draw`: putting the field into its new card already takes it out of the old one.)
   */
  function keepTyping(field, draw) {
    const typing = document.activeElement === field;
    const at = typing ? [field.selectionStart, field.selectionEnd] : null;
    draw();
    if (!typing || !field.isConnected) return;
    field.focus({ preventScroll: true });
    field.setSelectionRange(...at);
  }

  /* ── modals ── */
  /**
   * Tab goes round inside an open window: past its last control comes its first one. Without this the keyboard walks on into
   * the page behind, and Enter there changes that page unseen.
   */
  function keepInside(e, box) {
    const all = [...box.querySelectorAll('a[href],button,input,select,textarea,summary,[tabindex]')].filter((el) => !el.disabled && el.tabIndex >= 0 && !el.closest('[inert]') && el.getClientRects().length);
    if (!all.length) return e.preventDefault();
    const [first, last] = [all[0], all.at(-1)];
    const at = document.activeElement;
    const to = !box.contains(at) ? (e.shiftKey ? last : first) : e.shiftKey && at === first ? last : !e.shiftKey && at === last ? first : null;
    if (!to) return undefined;
    e.preventDefault();
    to.focus();
    return undefined;
  }
  function modal({ title, icon: ic, body, foot, wide = false, onClose } = {}) {
    const root = document.getElementById('modal-root');
    let overlay;
    const opener = document.activeElement; // the keyboard goes back there when the window closes
    const close = () => {
      document.removeEventListener('keydown', onKey);
      const inside = overlay.contains(document.activeElement) || document.activeElement === document.body;
      overlay.remove();
      onClose?.();
      // …unless closing opened something else, or the button is gone with a redrawn page.
      if (inside && opener?.isConnected && opener !== document.body && !root.lastElementChild) opener.focus?.({ preventScroll: true });
    };
    const onKey = (e) => {
      // Only the window on top answers: Escape on a question asked over another window must not close both.
      if (overlay !== root.lastElementChild) return;
      if (e.key === 'Escape') close();
      else if (e.key === 'Tab') keepInside(e, box);
    };
    const box = h(
      `div.modal${wide ? '.wide' : ''}`,
      { role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h('div.modal-head', ic ? icon(ic) : null, h('h2', title), h('button.btn.ghost.sm.icon', { title: 'Zamknij', 'aria-label': 'Zamknij', onclick: close }, icon('close'))),
      h('div.modal-body.scroll', body),
      foot ? h('div.modal-foot', foot) : null,
    );
    overlay = h('div.overlay', { onmousedown: (e) => e.target === overlay && close() }, box);
    root.append(overlay);
    document.addEventListener('keydown', onKey);
    // The button that opened the window would keep the keyboard: Enter or Space would press it again and put the
    // same window on top once more.
    document.activeElement?.blur?.();
    // (on a slow computer this comes late: a window opened over this one meanwhile keeps the keyboard)
    setTimeout(() => overlay === root.lastElementChild && (box.querySelector('[data-first]') ?? box.querySelector('input:not([type=checkbox]):not([type=radio]):not([type=color]),select,textarea,.btn.primary'))?.focus(), 30);
    return { close, box };
  }

  function confirmDialog({ title, text, body = null, icon: ic = null, confirm = 'Potwierdź', cancel = 'Anuluj', danger = false, wary = false }) {
    return new Promise((resolve) => {
      let done = false;
      const finish = (v) => {
        if (done) return;
        done = true;
        m.close();
        resolve(v);
      };
      const m = modal({
        title,
        icon: ic ?? (danger ? 'warning' : 'info'),
        body: body ?? h('p.muted', text),
        foot: [h('button.btn.ghost', { ...(wary && { 'data-first': '' }), onclick: () => finish(false) }, cancel), h(`button.btn${danger ? '.danger' : '.primary'}`, { onclick: () => finish(true) }, confirm)],
        onClose: () => finish(false),
      });
    });
  }

  /** A dropdown menu next to an element. items: [{ label, icon, hint, on, onClick, raw }] – raw: the label is a name, not the launcher's text. `foot`: something under the items, `cls`: a class of its own. */
  function menu(anchor, items, { foot = null, cls = '' } = {}) {
    document.querySelector('.menu')?.remove();
    const r = anchor.getBoundingClientRect();
    const el = h(
      `div.menu${cls ? `.${cls}` : ''}`,
      { role: 'menu' },
      items.map((it) => (it === '-' ? h('div.nav-sep') : h(`button${it.on ? '.on' : ''}`, { role: 'menuitem', disabled: Boolean(it.disabled), title: it.title, onclick: () => (el.remove(), it.onClick()) }, it.node ?? (it.icon ? icon(it.icon) : null), it.raw ? raw(h('span.ellipsis', it.label)) : h('span.ellipsis', it.label), it.hint ? h('small', it.hint) : null))),
      foot,
    );
    document.body.append(el);
    const w = Math.max(r.width, 240, el.offsetWidth);
    el.style.minWidth = `${w}px`;
    // Under its button, else over it. A long one (an instance's „…”) that fits neither way stands beside the button – never on
    // it: a double click would press whatever came to lie under the mouse. And never on the title bar, where Windows takes a
    // click for moving the window.
    const tall = el.offsetHeight;
    const roof = (document.querySelector('.titlebar')?.getBoundingClientRect().bottom ?? 0) + 4;
    let top = r.bottom + 6;
    let left = Math.min(r.left, innerWidth - w - 10);
    if (top + tall > innerHeight - 6) {
      top = r.top - tall - 6;
      if (top < roof) {
        top = Math.max(roof, Math.min(r.top, innerHeight - tall - 8));
        if (r.left - w - 6 >= 8) left = r.left - w - 6;
        else if (r.right + w + 14 <= innerWidth) left = r.right + 6;
      }
    }
    el.style.top = `${top}px`;
    el.style.left = `${left}px`;
    const off = (e) => {
      if (!el.contains(e.target)) {
        el.remove();
        document.removeEventListener('mousedown', off, true);
      }
    };
    setTimeout(() => document.addEventListener('mousedown', off, true));
    // The keyboard: ↑ ↓ Home End walk the items, Esc closes the menu (and nothing under it), Tab leaves it.
    const buttons = () => [...el.querySelectorAll('button:not(:disabled)')];
    const keys = (e) => {
      if (!el.isConnected) return document.removeEventListener('keydown', keys, true);
      const list = buttons();
      const at = list.indexOf(document.activeElement);
      const to = { ArrowDown: at + 1, ArrowUp: at < 0 ? list.length - 1 : at - 1, Home: 0, End: list.length - 1 }[e.key];
      if (to != null && list.length) {
        e.preventDefault();
        e.stopPropagation();
        list[(to + list.length) % list.length].focus();
      } else if (e.key === 'Escape' || e.key === 'Tab') {
        if (e.key === 'Escape') (e.preventDefault(), e.stopPropagation());
        el.remove();
        document.removeEventListener('keydown', keys, true);
        document.removeEventListener('mousedown', off, true);
        if (anchor.isConnected) anchor.focus({ preventScroll: true });
      }
    };
    document.addEventListener('keydown', keys, true);
    // opened from the keyboard: the first item (the one that is on, when there is one) has the focus at once
    if (anchor.matches?.(':focus-visible')) (el.querySelector('button.on:not(:disabled)') ?? buttons()[0])?.focus({ preventScroll: true });
    return el;
  }

  /* ── form controls ── */
  function toggle(checked, onChange = null) {
    const input = h('input', { type: 'checkbox', checked: Boolean(checked), onchange: (e) => onChange?.(e.target.checked) });
    return h('label.switch', input, h('i'));
  }
  /**
   * A control that shows what is saved, never what was only tried: saved(HS.toggle(on), (v) => set({ key: v })) – the same for a
   * select, a slider and a number field. save(value) answers undefined (HS.attempt after a failure) or false when nothing was
   * saved, and the control goes back to what holds; what the launcher saved in place of the player's number – it brings one that
   * is out of range back into it – goes into the field. Returns the control.
   */
  function saved(control, save) {
    const input = control.matches('input,select') ? control : control.querySelector('input,select');
    const numeric = ['number', 'range'].includes(input.type);
    const read = () => (input.type === 'checkbox' ? input.checked : numeric ? Number(input.value) : input.value);
    const write = (v) => {
      if (input.type === 'checkbox') input.checked = v;
      else input.value = v;
      if (input.type === 'range') input.dispatchEvent(new Event('input')); // (its bar and the number beside it follow)
    };
    let holds = read();
    input.addEventListener('change', async () => {
      const want = read();
      const res = await save(want);
      if (res !== undefined && res !== false) holds = numeric && typeof res === 'number' ? res : want;
      if (read() === want) write(holds); // (moved again meanwhile: the later change decides)
    });
    return control;
  }
  function select(options, value, onChange = null) {
    const el = h('select.select', { onchange: (e) => onChange?.(e.target.value) }, options.map((o) => h('option', { value: o.value, selected: String(o.value) === String(value) }, o.label)));
    return el;
  }
  function seg(options, value, onChange) {
    const root = h('div.seg');
    const draw = (v) =>
      clear(
        root,
        options.map((o) =>
          h(
            `button${o.value === v ? '.on' : ''}`,
            {
              onclick: () => {
                draw(o.value);
                onChange(o.value);
              },
            },
            o.icon ? icon(o.icon) : null,
            o.label,
          ),
        ),
      );
    draw(value);
    return root;
  }
  function range(input) {
    const set = () => input.style.setProperty('--p', `${((input.value - input.min) / (input.max - input.min)) * 100}%`);
    input.addEventListener('input', set);
    set();
    return input;
  }
  function field(label, control, hint) {
    const single = control instanceof HTMLInputElement || control instanceof HTMLSelectElement || control instanceof HTMLTextAreaElement;
    return h(single ? 'label.field' : 'div.field', h('span', label), control, hint ? h('div.hint', hint) : null);
  }
  function empty(ic, title, text, action) {
    return h('div.empty', icon(ic), h('h3', title), text ? h('p', text) : null, action ?? null);
  }
  // The sign of a page beside its title: a lit tile with the page's own icon (the same one as in the menu).
  const pageMark = (ic) => h('span.page-mark', { 'aria-hidden': 'true' }, icon(ic));
  /**
   * The head every page starts with – one pattern for the whole launcher: the lit sign and the title, one line that
   * says what the page is for, the page's actions on the right (the main one last, `.btn.primary`). `crumbs` puts
   * the way back above the title of a page that lives inside another one: [{ label, raw, go }] – the last one is
   * where the player is. `title` may be a node (a name the player typed: HS.raw(...)).
   */
  function pageHead({ icon: ic, title, text = null, actions = null, crumbs = null } = {}) {
    const way = crumbs?.length
      ? h(
          'nav.crumbs',
          { 'aria-label': 'Gdzie jesteś' },
          crumbs.map((c, n) => {
            const last = n === crumbs.length - 1;
            const name = c.raw ? raw(h('span.ellipsis', c.label)) : h('span.ellipsis', c.label);
            return [n ? icon('chevron-right') : null, last || !c.go ? h('span.crumb.here', { 'aria-current': last ? 'page' : null }, name) : h('button.crumb', { type: 'button', onclick: c.go }, name)];
          }),
        )
      : null;
    const acts = [actions].flat(Infinity).filter(Boolean);
    return h('div.page-head', h('div.page-title', way, h('h1', pageMark(ic), title), text ? h('p', text) : null), acts.length ? h('div.actions', acts) : null);
  }
  /** What a page showed last (its sub-tab, its category) – kept while the launcher runs, so coming back lands there. */
  const remembered = new Map();
  const remember = (key, value) => (value === undefined ? remembered.get(key) : (remembered.set(key, value), value));
  /**
   * A part that folds, and stays as one left it when its page is drawn anew (news from outside). The click is what counts: the
   * browser says `toggle` only some time after it, and a page drawn in between folded the part again right under the mouse.
   */
  function fold(sel, key, summary, ...inside) {
    const box = h(sel, { open: remember(key) === true, ontoggle: () => box.isConnected && remember(key, box.open) }, summary, ...inside);
    summary.addEventListener('click', (e) => e.defaultPrevented || remember(key, !box.open));
    return box;
  }
  /** Lower case without Polish marks – "Światy" and "swiaty" are the same word to a search field. */
  const plain = (text) =>
    String(text ?? '')
      .toLowerCase()
      .replace(/ł/g, 'l')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  /**
   * How well `query` fits `text` (both through plain()): 0 = not at all. Every word of the query must be found –
   * best at the start of the text, then at the start of a word, then anywhere, last as letters in order ("optm" →
   * "optymalizacja"). A whole word is worth more than the beginning of one: "ram" means the memory, not "ramki".
   */
  function fuzzy(query, text) {
    const words = plain(query).split(/\s+/).filter(Boolean);
    const hay = plain(text);
    if (!words.length) return 1;
    let total = 0;
    for (const w of words) {
      let score = 0;
      for (let at = hay.indexOf(w); at >= 0; at = hay.indexOf(w, at + 1)) {
        const begins = !at || /[\s\-–·:/(„"]/.test(hay[at - 1]);
        const whole = begins && !/[\p{L}\p{N}]/u.test(hay[at + w.length] ?? ' ');
        score = Math.max(score, !begins ? 55 : (at ? 80 : 100) + (whole ? 12 : 0));
      }
      if (!score) {
        // letters in order, the closer together the better
        let from = 0;
        let gaps = 0;
        let ok = w.length >= 3; // (two stray letters are in almost every text)
        for (const ch of w) {
          const found = hay.indexOf(ch, from);
          if (found < 0) {
            ok = false;
            break;
          }
          gaps += found - from;
          from = found + 1;
        }
        if (ok && gaps <= w.length * 3) score = Math.max(8, 30 - gaps);
      }
      if (!score) return 0;
      total += score;
    }
    return total / words.length;
  }
  // A warm light follows the mouse over cards, tiles and rows: only two CSS variables change, the stylesheet draws it.
  (() => {
    const LIT = '.card,.inst-card,.project';
    let lit = null;
    let frame = 0;
    let at = null;
    const off = () => {
      if (!lit) return;
      lit.style.removeProperty('--mx');
      lit.style.removeProperty('--my');
      lit = null;
    };
    const draw = () => {
      frame = 0;
      const target = at?.target instanceof Element ? at.target.closest(LIT) : null;
      if (target !== lit) off();
      if (!target) return;
      const box = target.getBoundingClientRect();
      target.style.setProperty('--mx', `${Math.round(at.x - box.left)}px`);
      target.style.setProperty('--my', `${Math.round(at.y - box.top)}px`);
      lit = target;
    };
    document.addEventListener('pointermove', (event) => {
      if (event.pointerType && event.pointerType !== 'mouse') return;
      at = { target: event.target, x: event.clientX, y: event.clientY };
      if (!frame) frame = requestAnimationFrame(draw);
    }, { passive: true });
    document.documentElement.addEventListener('pointerleave', off);
    window.addEventListener('blur', off);
  })();
  function chip(text, kind, ic) {
    return h(`span.chip${kind ? `.${kind}` : ''}`, ic ? icon(ic) : null, text);
  }
  const debounce = (fn, ms = 300) => {
    let t;
    return (...a) => {
      clearTimeout(t);
      t = setTimeout(() => fn(...a), ms);
    };
  };
  const open = (url) => url && attempt(() => api.app.openExternal(url));

  /* ── community: Discord server + HammerShop store (fetched by the launcher, cached for a minute) ── */
  const communityCache = {};
  const once = (key, fn) => {
    const hit = communityCache[key];
    if (hit && Date.now() - hit.at < 60_000) return hit.promise;
    const promise = fn().catch(() => null);
    communityCache[key] = { at: Date.now(), promise };
    return promise;
  };
  const community = { discord: () => once('discord', () => api.community.discord()), shop: () => once('shop', () => api.community.shop({ limit: 4 })) };

  function money(value, currency) {
    try {
      return new Intl.NumberFormat(locale(), currency ? { style: 'currency', currency } : { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
    } catch {
      return `${dec(value.toFixed(2))}${currency ? ` ${currency}` : ''}`;
    }
  }

  /** The big "Dołącz do naszego Discorda" card. */
  function discordCard(d) {
    const initials = (d.name ?? 'D')
      .split(/\s+/)
      .map((w) => w[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();
    return h(
      'section.card.discord-card',
      h('div.banner', d.bannerUrl ? h('img', { src: d.bannerUrl, alt: '' }) : null, icon('discord')),
      h(
        'div.body',
        h('div.guild', h('div.guild-icon', d.iconUrl ? h('img', { src: d.iconUrl, alt: '' }) : initials), h('div', { style: { minWidth: 0, paddingBottom: '2px' } }, h('small', 'Nasz Discord'), raw(h('b.ellipsis', d.name)))),
        d.live && (d.online != null || d.members != null)
          ? h(
              'div.counts',
              d.online != null ? h('span', h('i.dot.discord'), h('b', fmt.num(d.online)), 'online') : null,
              d.members != null ? h('span', h('i.dot.idle'), h('b', fmt.num(d.members)), fmt.plural(d.members, 'członek', 'członków', 'członków')) : null,
            )
          : d.invalid
            ? h('p.warn', { style: { fontSize: '12.5px', marginBottom: '12px' } }, 'Zaproszenie na Discorda chwilowo nie działa – zajrzyj tu za kilka minut.')
            : null,
        d.description ? raw(h('p.muted', { style: { fontSize: '12.5px', marginBottom: '12px' } }, d.description)) : null,
        h('div.perks', chip('Pomoc i tickety', null, 'heart'), chip('Giveawaye', null, 'star'), chip('Nowości i promocje', null, 'bolt')),
        d.invalid ? null : h('button.btn.discord', { onclick: () => open(d.url) }, icon('discord'), 'Dołącz do Discorda'),
      ),
    );
  }

  /** Slow, warm sparks rising in the hero. Light on CPU (≈30 fps, pauses when hidden) and off for reduced motion. */
  function embers(canvas) {
    if (!canvas?.getContext) return () => {};
    const ctx = canvas.getContext('2d');
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let w = 0;
    let hgt = 0;
    let raf = 0;
    let last = 0;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const resize = () => {
      w = canvas.clientWidth;
      hgt = canvas.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(hgt * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const spawn = (anywhere) => ({ x: Math.random() * w, y: anywhere ? Math.random() * hgt : hgt + 10, r: 0.6 + Math.random() * 1.8, vy: 0.15 + Math.random() * 0.45, vx: -0.15 + Math.random() * 0.3, a: 0.25 + Math.random() * 0.6, t: Math.random() * 6.28 });
    resize();
    const parts = Array.from({ length: reduced ? 14 : 42 }, () => spawn(true));
    const draw = () => {
      ctx.clearRect(0, 0, w, hgt);
      // The sparks are warm by default and take the launcher's colour when another one is chosen.
      const tint = document.documentElement.dataset.accent ? getComputedStyle(document.documentElement).getPropertyValue('--glow').trim() : '';
      for (const p of parts) {
        const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 4);
        glow.addColorStop(0, `rgba(${tint || '255,190,120'},${p.a})`);
        glow.addColorStop(1, `rgba(${tint || '255,140,40'},0)`);
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * 4, 0, 6.283);
        ctx.fill();
      }
    };
    const tick = (now) => {
      raf = requestAnimationFrame(tick);
      if (now - last < 33 || document.hidden || !w) return; // !w: hidden by CSS (a theme or the stars draw their own)
      last = now;
      for (const p of parts) {
        p.t += 0.03;
        p.y -= p.vy;
        p.x += p.vx + Math.sin(p.t) * 0.2;
        p.a -= 0.0012;
        if (p.y < -10 || p.a <= 0.05) Object.assign(p, spawn(false));
      }
      draw();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    if (reduced) draw();
    else raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }

  /* ── Hammer Client: the Minecraft versions the bundled mod has a jar for (oldest → newest) ── */
  const hammerClientVersions = () => state.info?.hammerClient?.versions ?? [];
  /** The mod can run in this game version + loader (Fabric or Quilt). */
  const hammerClientFits = (mcVersion, loader) => ['fabric', 'quilt'].includes(loader) && hammerClientVersions().includes(mcVersion);
  /** Hammer Client (in-game menu and HUD) runs in this instance. */
  const hammerClientOn = (i) => Boolean(i && i.hammerClient !== false && hammerClientFits(i.mcVersion, i.loader));
  /** "Minecraft 1.21 – 26.3" – from the list, never hard-coded. Nothing when the launcher has no mod bundled. */
  function hammerClientRange() {
    const list = hammerClientVersions();
    if (!list.length) return null;
    return list.length === 1 ? `Minecraft ${list[0]}` : `Minecraft ${list[0]} – ${list[list.length - 1]}`;
  }

  /** An instance the launcher is still copying or installing (`pending` from the instance list) – what it is busy with. */
  const pendingHint = (i) => (i.pending === 'copy' ? 'kopiowanie…' : 'instalowanie…');

  /** The "Instancja" switcher used at the top of Mody / Optymalizacja / Konsola. */
  function instancePicker() {
    const el = h('button.instance-pick.compact', {
      title: 'Zmień instancję',
      onclick: () =>
        menu(
          el,
          state.instances.map((i) => ({ node: tile(i, 26), label: i.name, raw: true, hint: state.running.has(i.id) ? 'w grze' : i.pending ? pendingHint(i) : `${i.mcVersion} ${i.loader !== 'vanilla' ? LOADERS[i.loader]?.name : ''}`, on: i.id === state.instance?.id, onClick: () => state.selectInstance(i.id) })),
        ),
    });
    const draw = () => {
      const i = state.instance;
      clear(el, i ? tile(i, 34) : null, h('div', i ? raw(h('b', i.name)) : h('b', 'Brak instancji'), h('small', i ? `Minecraft ${i.mcVersion}${i.loader !== 'vanilla' ? ` · ${LOADERS[i.loader]?.name}` : ''}` : '—')), icon('chevron-down'));
    };
    draw();
    return { el, draw };
  }

  /*
   * The living details of the pages (the Sklep's embers, auroras and sheens, the gold „Podbity” mark – styles.css) stand
   * still while nobody looks at them: the window hidden, in the background for a while, or a game running (Minecraft
   * gets the computer to itself) – :root.fx-hold. Less motion asked for by the system is the CSS's own media query.
   */
  (function fxHold() {
    const AWAY_MS = 20_000; // like the theme's background (themefx.js BLUR_PAUSE_MS)
    let away = 0;
    let blurred = false;
    const gameOn = () => [...state.running.values()].some((v) => v === 'starting' || v === 'running');
    const sync = () => document.documentElement.classList.toggle('fx-hold', document.hidden || blurred || gameOn());
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('blur', () => {
      clearTimeout(away);
      away = setTimeout(() => ((blurred = true), sync()), AWAY_MS);
    });
    window.addEventListener('focus', () => {
      clearTimeout(away);
      blurred = false;
      sync();
    });
    bus.on('game', sync);
    sync();
  })();

  window.HS = { views: {}, api, t: i18n.t, locale, h, append, clear, raw, icon, line, fmt, LOADERS, TILES, tile, head, bus, state, toast, copyText, taskBar, attempt, busy, afterPress, keepTyping, modal, confirmDialog, menu, toggle, saved, select, seg, range, field, empty, pageMark, pageHead, remember, fold, plain, fuzzy, chip, debounce, open, instancePicker, community, money, discordCard, embers, hammerClientOn, hammerClientFits, hammerClientRange, hammerClientVersions, pendingHint, skinView, lookRoom, capeView, paintSkin, looksSlim, ACCENTS, applyAccent, FX, plusOn, fxLayer, applyTheme, isBeta, betaPill };
  Object.assign(window.HS, { themeNow, themeChosen, seasonNow }); // Motywy launchera and the seasonal look
})();
