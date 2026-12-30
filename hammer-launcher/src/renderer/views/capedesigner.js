'use strict';
/* Kreator peleryny: a window to make one's own cape out of layers (the owner, 30 December: „dodawać kształty różne … i żebym ja mógł
   decydować, gdzie i jak to jest ułożone”). In the middle the cape itself: every shape is dragged, stretched and turned right on it; on
   the left the figure and the list of layers (what lies over what); on the right the shapes to add, everything about the picked one,
   the ground, the trim and ready designs. Anyone can try it; wearing the design needs Hammer+ or one purchase in the Sklep
   (cape/design). The design is a code (js/capedesign2.js) every Hammer Client draws the same way, so other players see it too; one from
   the first Kreator (js/capedesign.js) opens as layers.
   HS.capeDesigner({ code, may, skin, slim, onSave, onDone }) – may: the player may wear the design (Hammer+ or bought);
   onSave(code) puts it on and resolves when done; onDone(): something was bought in the window over this one.
   HS.openCapeDesigner({ onDone }) – the same from anywhere: asks the launcher for the saved design and the skin.
   HS.capeDesign – { faceCanvas, designUrl, makerPic, makerUrl }: pictures of a design and of the Sklep's two „makers”
   (Kreator peleryny and a cape from one's own picture), which have no picture of their own. */

(() => {
  const { h, clear, icon } = HS;
  const D = window.HS_CAPE_DESIGN2;
  const FIRST = window.HS_CAPE_DESIGN;
  const { DATA, FW, FH } = D;

  /** Numbers (r, g, b one after another) onto a canvas. */
  function paint(canvas, c, w, ht) {
    const img = new ImageData(w, ht);
    for (let k = 0, o = 0; k < c.length; k += 3, o += 4) {
      img.data[o] = c[k];
      img.data[o + 1] = c[k + 1];
      img.data[o + 2] = c[k + 2];
      img.data[o + 3] = 255;
    }
    canvas.width = w;
    canvas.height = ht;
    canvas.getContext('2d').putImageData(img, 0, 0);
    return canvas;
  }

  /** One design's outside of the cape, drawn at once onto a small canvas – CSS scales it. */
  function faceCanvas(code, cls = '') {
    const d = D.parse(code);
    const canvas = h(`canvas.cdz-face${d ? '.fine' : ''}${cls}`, { width: 20, height: 32, role: 'img', 'aria-label': 'Peleryna' });
    if (d) return paint(canvas, D.face(d), FW, FH);
    const px = FIRST.pixels(code);
    if (!px) return canvas;
    const g = canvas.getContext('2d');
    const face = new ImageData(20, 32);
    for (let y = 0; y < 32; y++) face.data.set(px.subarray(((y + 2) * FIRST.W + 2) * 4, ((y + 2) * FIRST.W + 22) * 4), y * 20 * 4);
    g.putImageData(face, 0, 0);
    return canvas;
  }

  /** Data URLs of designs, kept – the skin page draws the worn design on every redraw. */
  const urls = new Map();
  function designUrl(code) {
    if (!urls.has(code)) {
      if (urls.size > 24) urls.clear();
      urls.set(code, D.any.dataUrl(code));
    }
    return urls.get(code);
  }

  /* ── the two makers of the Sklep: cape/design and cape/custom ── */
  /** What Kreator peleryny can do, on a fan of three designs – the player's own one stands in front when there is one. */
  const SAMPLES = [2, 0, 7].map((k) => DATA.ready[k].code);
  /** „Your own picture” as a cape: a little painted landscape, laid out as a whole cape (128×64). */
  let artUrl = null;
  function customArt() {
    if (artUrl) return artUrl;
    const face = document.createElement('canvas');
    face.width = 20;
    face.height = 32;
    const g = face.getContext('2d');
    const box = (color, x, y, w, ht) => ((g.fillStyle = color), g.fillRect(x, y, w, ht));
    ['#2b2f77', '#4b3b8f', '#7d4a9c', '#b8568f', '#e8707a', '#f79a62', '#fdc26a'].forEach((c, i) => box(c, 0, i * 3, 20, 3));
    for (const [x, y] of [[3, 2], [8, 4], [15, 1], [17, 6], [5, 7]]) box('#fff3d6', x, y, 1, 1);
    box('#fff0b0', 11, 13, 5, 5);
    box('#ffdf80', 12, 12, 3, 7);
    box('#ffdf80', 10, 14, 7, 3);
    [9, 7, 6, 5, 4, 5, 7, 8, 6, 5, 4, 3, 4, 6, 7, 8, 6, 5, 6, 8].forEach((up, x) => box('#5a3a78', x, 24 - 9 + up - 1, 1, 12));
    [4, 3, 3, 2, 2, 1, 1, 2, 3, 3, 4, 4, 3, 2, 2, 1, 1, 2, 2, 3].forEach((up, x) => box('#2f2a5e', x, 20 + up, 1, 12));
    box('#1d2a52', 0, 27, 20, 5);
    for (const [x, y, w] of [[2, 28, 5], [10, 28, 6], [5, 30, 7], [14, 30, 4]]) box('#f0a06a', x, y, w, 1);
    const whole = document.createElement('canvas');
    whole.width = 128;
    whole.height = 64;
    const w = whole.getContext('2d');
    w.fillStyle = '#2f2a5e';
    w.fillRect(0, 0, 44, 34);
    w.drawImage(face, 2, 2);
    return (artUrl = whole.toDataURL());
  }
  const isMaker = (id) => id === 'design' || id === 'custom';
  /** The whole cape a maker is shown with on the figure: the player's own design / picture (mine), else a sample. */
  const makerUrl = (id, mine = null) => (id === 'design' ? designUrl(D.any.valid(mine) ? mine : SAMPLES[0]) : mine || customArt());
  /** The picture of a maker for a tile: a fan of designs with a brush, or a framed picture with an arrow up. */
  function makerPic(id, height = 76, mine = null) {
    const w = (height * 10) / 16;
    const size = (canvas) => (Object.assign(canvas.style, { width: `${Math.round(w)}px`, height: `${Math.round(height)}px` }), canvas);
    if (id === 'design') {
      const front = D.any.valid(mine) ? mine : SAMPLES[0];
      return h('div.maker-pic.design', { 'data-maker': 'design' }, size(faceCanvas(SAMPLES[1], '.l')), size(faceCanvas(SAMPLES[2], '.r')), size(faceCanvas(front, '.f')), h('span.maker-mark', icon('brush')));
    }
    return h('div.maker-pic.custom', { 'data-maker': 'custom' }, size(HS.capeView(mine || customArt(), height)), h('span.maker-mark', icon('upload')));
  }

  /** The designer opened from anywhere (the Sklep): the saved design, the right to wear it and the skin are asked for. */
  async function openCapeDesigner({ onDone = () => {} } = {}) {
    const [capes, skins] = await Promise.all([HS.api.plus.capes().catch(() => null), HS.api.skins.get().catch(() => null)]);
    return capeDesigner({
      code: capes?.design ?? '',
      may: capes?.mayDesign ?? capes?.plus ?? false,
      skin: skins?.skin?.dataUrl ?? skins?.skin?.url ?? null,
      slim: skins?.skin?.variant === 'slim',
      onDone,
      onSave: async (code) => {
        const res = await HS.attempt(() => HS.api.plus.saveDesign(code), 'Twoja peleryna z kreatora jest założona.');
        if (res) onDone();
        return Boolean(res);
      },
    });
  }

  // ───────────── the designer ─────────────

  /** What was being made when the window closed without saving: it is there again when it opens (until the launcher is closed). */
  let draft = null;
  const NAMES = Object.fromEntries(DATA.shapes.map((x) => [x.id, x.name]));
  const EDGE_NAMES = [['none', 'Brak'], ['dark', 'Ciemny'], ['light', 'Jasny'], ['glow', 'Poświata']];
  /** The nine places a click puts a shape in. */
  const SPOT_X = [18, FW / 2, 62];
  const SPOTS = [[24, ['Ustaw: góra, lewo', 'Ustaw: góra, środek', 'Ustaw: góra, prawo']], [FH / 2, ['Ustaw: środek, lewo', 'Ustaw: środek, środek', 'Ustaw: środek, prawo']], [104, ['Ustaw: dół, lewo', 'Ustaw: dół, środek', 'Ustaw: dół, prawo']]];
  const clone = (d) => ({ ...d, layers: d.layers.map((l) => ({ ...l })) });
  const cap = (v, min, max) => Math.min(max, Math.max(min, v));

  /** A shape alone, in its colour, on a small canvas (48 × 48, nothing behind it). */
  function shapeCanvas(id, color = 'ffffff', { fx = false, fy = false } = {}) {
    const m = D.maskOf(id);
    const canvas = h('canvas.cdz-shape-pic', { width: 48, height: 48, 'aria-hidden': 'true' });
    const img = new ImageData(48, 48);
    const [r, g, b] = [0, 2, 4].map((k) => parseInt(color.slice(k, k + 2), 16));
    for (let y = 0; y < 48; y++) {
      for (let x = 0; x < 48; x++) if (m[(fy ? 47 - y : y) * 48 + (fx ? 47 - x : x)]) img.data.set([r, g, b, 255], (y * 48 + x) * 4);
    }
    canvas.getContext('2d').putImageData(img, 0, 0);
    return canvas;
  }

  function capeDesigner({ code, may = false, skin = null, slim = false, onSave, onDone = () => {} }) {
    const start = D.any.parse(code) ?? D.parse(DATA.ready[0].code);
    const code0 = D.format(start);
    let d = clone(start);
    if (draft?.from === code0) {
      d = clone(D.parse(draft.code));
      setTimeout(() => HS.toast('info', 'Wrócił Twój niezapisany projekt. „Od początku” cofa do zapisanego.'), 250);
    }
    let sel = d.layers.length - 1; // the picked layer (-1: none)
    let tab = 'shapes';
    let group = 'all';
    let saved = false;
    const past = [];
    const future = [];
    let last = D.format(d); // the design as it was after the last finished change
    const now = () => D.format(d);

    // ── the parts of the window ──
    const cape = h('canvas.cdz-cape', { width: FW, height: FH, 'aria-hidden': 'true' });
    const frame = h('div.cdz-frame');
    const twin = h('div.cdz-frame.twin');
    const guideX = h('i.cdz-guide.x');
    const guideY = h('i.cdz-guide.y');
    const board = h('div.cdz-board', { tabindex: '0', role: 'application', 'aria-label': 'Peleryna – przeciągnij kształt, żeby go przesunąć; strzałki przesuwają o piksel' }, cape, guideX, guideY, twin, frame);
    const figure = h('div.cdz-figure');
    const list = h('div.cdz-layers');
    const tabs = h('div.cdz-tabs', { role: 'tablist' });
    const panel = h('div.cdz-panel.scroll');
    const undoBtn = h('button.btn.sm.icon', { type: 'button', title: 'Cofnij (Ctrl+Z)', 'aria-label': 'Cofnij', onclick: () => undo() }, icon('undo'));
    const redoBtn = h('button.btn.sm.icon', { type: 'button', title: 'Ponów (Ctrl+Y)', 'aria-label': 'Ponów', onclick: () => redo() }, icon('redo'));

    // ── drawing ──
    // While one layer is changed, everything under it is kept: only that one and those over it are drawn again.
    let kept = { key: '', at: 0, c: null };
    const drawCape = () => {
      const at = sel < 0 ? d.layers.length : sel;
      const key = D.format({ ...d, ...(!d.frameUnder && { frame: 'none', frameColor: '000000' }), layers: d.layers.slice(0, at) });
      if (kept.key !== key) kept = { key, at, c: D.under(d, at) };
      paint(cape, D.face(d, kept.c, at), FW, FH);
    };
    let figureTimer = 0;
    const drawFigure = () => {
      clearTimeout(figureTimer);
      if (!skin) return;
      figureTimer = setTimeout(() => {
        // the new picture is laid over the old one and the old one goes once it is painted, so nothing blinks
        const view = HS.skinView(skin, { slim, back: true, height: 250, cape: designUrl(now()) });
        figure.append(view);
        setTimeout(() => [...figure.children].slice(0, -1).forEach((c) => c.remove()), 160);
      }, 140);
    };
    const pct = (v, of) => `${(v / of) * 100}%`;
    /** The frame with its handles round the picked shape (and a thin one round its twin on the other side). */
    const drawFrame = () => {
      const l = d.layers[sel];
      frame.hidden = !l;
      twin.hidden = !l?.mirror;
      if (!l) return;
      for (const [el, x, turn] of [[frame, l.x, l.r], [twin, FW - l.x, -l.r]]) {
        Object.assign(el.style, { left: pct(x, FW), top: pct(l.y, FH), width: pct(l.w, FW), height: pct(l.h, FH), transform: `translate(-50%, -50%) rotate(${turn}deg)` });
      }
    };
    let waiting = 0;
    /** The picture and the frame, once a frame of the screen however often something moves. */
    const redraw = () => {
      if (waiting) return;
      waiting = requestAnimationFrame(() => {
        waiting = 0;
        drawCape();
        drawFrame();
      });
    };

    // ── changes ──
    /** Something is finished: it can be undone from here on. */
    const done = () => {
      const c = now();
      if (c !== last) {
        past.push(last);
        if (past.length > 80) past.shift();
        future.length = 0;
        last = c;
      }
      undoBtn.disabled = !past.length;
      redoBtn.disabled = !future.length;
      drawFigure();
    };
    const everything = () => {
      sel = cap(sel, -1, d.layers.length - 1);
      drawCape();
      drawFrame();
      drawLayers();
      drawTabs();
      drawPanel();
    };
    const step = (from, to) => {
      if (!from.length) return;
      to.push(last);
      last = from.pop();
      d = clone(D.parse(last));
      everything();
      done();
    };
    const undo = () => step(past, future);
    const redo = () => step(future, past);
    /** Changes the ground, the trim or the whole design; live: a colour still being dragged. */
    const set = (patch, { live = false, whole = false } = {}) => {
      d = { ...d, ...patch };
      redraw();
      if (live) return;
      if (whole) everything();
      else drawPanel();
      done();
    };
    /** Changes the picked layer. */
    const setLayer = (patch, { live = false, panelToo = true } = {}) => {
      const l = d.layers[sel];
      if (!l) return;
      Object.assign(l, patch);
      redraw();
      if (live) return;
      drawLayers();
      if (panelToo) drawPanel();
      done();
    };
    const pick = (k, toTab = null) => {
      sel = k;
      if (toTab) tab = toTab;
      drawFrame();
      drawLayers();
      drawTabs();
      drawPanel();
    };
    const add = (id) => {
      if (d.layers.length >= D.MAX_LAYERS) return HS.toast('info', `Na pelerynie mieści się ${D.MAX_LAYERS} kształtów – usuń któryś, żeby dodać nowy.`);
      // not exactly over the one before, or it could not be seen
      const [x, y] = [[40, 56], [40, 92], [22, 30], [58, 30], [22, 100], [58, 100], [40, 24]][d.layers.length % 7];
      // … and in a colour that nothing on the cape has yet
      const taken = [d.base, d.accent, ...d.layers.map((l) => l.color)];
      const color = ['ffd166', 'f2ece4', '5ad1ff', 'ff6fae', '9be564', '8e44ff', 'ff9f43', 'e0402f', '16110c'].find((c) => !taken.includes(c)) ?? 'f2ece4';
      d.layers.push(D.layer(id, { x, y, color }));
      sel = d.layers.length - 1;
      tab = 'one';
      everything();
      done();
      board.focus({ preventScroll: true });
    };
    const drop = (k = sel) => {
      if (!d.layers[k]) return;
      d.layers.splice(k, 1);
      if (sel >= k) sel--;
      if (sel < 0 && d.layers.length) sel = 0;
      if (!d.layers.length && tab === 'one') tab = 'shapes';
      everything();
      done();
    };
    const twice = () => {
      const l = d.layers[sel];
      if (!l) return;
      if (d.layers.length >= D.MAX_LAYERS) return HS.toast('info', `Na pelerynie mieści się ${D.MAX_LAYERS} kształtów – usuń któryś, żeby dodać nowy.`);
      d.layers.splice(sel + 1, 0, { ...l, x: cap(l.x + 6, 0, FW), y: cap(l.y + 6, 0, FH) });
      sel++;
      everything();
      done();
    };
    const move = (k, by) => {
      const to = k + by;
      if (!d.layers[k] || !d.layers[to]) return;
      [d.layers[k], d.layers[to]] = [d.layers[to], d.layers[k]];
      if (sel === k) sel = to;
      else if (sel === to) sel = k;
      everything();
      done();
    };

    // ── the mouse on the cape ──
    const spot = (e) => {
      const r = board.getBoundingClientRect();
      return [((e.clientX - r.left) / r.width) * FW, ((e.clientY - r.top) / r.height) * FH];
    };
    /** Follows the pressed mouse: onMove(x, y, event) in pixels of the cape. */
    const follow = (e, onMove) => {
      e.preventDefault();
      board.focus({ preventScroll: true });
      board.setPointerCapture(e.pointerId);
      const moved = (ev) => ev.pointerId === e.pointerId && onMove(...spot(ev), ev);
      const up = (ev) => {
        if (ev.pointerId !== e.pointerId) return;
        board.removeEventListener('pointermove', moved);
        board.removeEventListener('pointerup', up);
        board.removeEventListener('pointercancel', up);
        board.classList.remove('busy', 'on-x', 'on-y');
        drawLayers();
        drawPanel();
        done();
      };
      board.addEventListener('pointermove', moved);
      board.addEventListener('pointerup', up);
      board.addEventListener('pointercancel', up);
    };
    /** Holds on to the middle of the cape and of the other shapes. */
    const snap = (v, lines) => lines.find((line) => Math.abs(line - v) <= 1.6) ?? Math.round(v);
    board.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const handle = e.target.closest('[data-grip]')?.dataset.grip;
      const [x0, y0] = spot(e);
      if (!handle) {
        // the picked one stays picked when it is under the mouse – else the topmost there
        const found = D.hit(d, Math.floor(x0), Math.floor(y0), 2);
        const alone = sel >= 0 ? D.hit({ ...d, layers: [d.layers[sel]] }, Math.floor(x0), Math.floor(y0), 2) : { at: -1 };
        const hit = alone.at === 0 ? { at: sel, twin: alone.twin } : found;
        if (hit.at !== sel) pick(hit.at, hit.at >= 0 ? 'one' : null);
        if (hit.at < 0) return board.focus({ preventScroll: true });
        const l = d.layers[sel];
        const from = { x: l.x, y: l.y };
        const others = d.layers.filter((o) => o !== l);
        return follow(e, (x, y, ev) => {
          board.classList.add('busy');
          const free = ev.altKey;
          const rx = from.x + (hit.twin ? x0 - x : x - x0);
          const ry = from.y + (y - y0);
          l.x = cap(free ? Math.round(rx) : snap(rx, [FW / 2, ...others.map((o) => o.x)]), -D.OFF, FW + D.OFF);
          l.y = cap(free ? Math.round(ry) : snap(ry, [FH / 2, ...others.map((o) => o.y)]), -D.OFF, FH + D.OFF);
          board.classList.toggle('on-x', l.x === FW / 2);
          board.classList.toggle('on-y', l.y === FH / 2);
          redraw();
        });
      }
      const l = d.layers[sel];
      const from = { ...l };
      const away = (x, y) => Math.hypot(x - from.x, y - from.y) || 1;
      board.classList.add('busy');
      follow(e, (x, y, ev) => {
        if (handle === 'turn') {
          const deg = (Math.atan2(y - l.y, x - l.x) * 180) / Math.PI + 90;
          const near = Math.round(deg / 45) * 45;
          l.r = ((Math.round(!ev.altKey && Math.abs(near - deg) < 4 ? near : deg) % 360) + 360) % 360;
        } else if (handle === 'corner') {
          const k = away(x, y) / away(x0, y0);
          l.w = cap(Math.round(from.w * k), D.MIN_SIZE, D.MAX_SIZE);
          l.h = cap(Math.round(from.h * k), D.MIN_SIZE, D.MAX_SIZE);
        } else {
          // along the shape's own width or height
          const a = (l.r * Math.PI) / 180;
          const [dx, dy] = [x - l.x, y - l.y];
          if (handle === 'w') l.w = cap(Math.round(2 * Math.abs(dx * Math.cos(a) + dy * Math.sin(a))), D.MIN_SIZE, D.MAX_SIZE);
          else l.h = cap(Math.round(2 * Math.abs(dy * Math.cos(a) - dx * Math.sin(a))), D.MIN_SIZE, D.MAX_SIZE);
        }
        redraw();
      });
    });
    let wheelTimer = 0;
    board.addEventListener(
      'wheel',
      (e) => {
        const l = d.layers[sel];
        if (!l) return;
        e.preventDefault();
        if (e.shiftKey) l.r = (l.r + ((e.deltaY || e.deltaX) > 0 ? 5 : 355)) % 360;
        else {
          const k = e.deltaY > 0 ? 0.94 : 1.064;
          const size = (v) => cap(Math.round(v * k) === v ? v + Math.sign(k - 1) : Math.round(v * k), D.MIN_SIZE, D.MAX_SIZE);
          [l.w, l.h] = [size(l.w), size(l.h)];
        }
        redraw();
        clearTimeout(wheelTimer);
        wheelTimer = setTimeout(() => (drawLayers(), drawPanel(), done()), 260);
      },
      { passive: false },
    );
    let keyTimer = 0;
    const onKey = (e) => {
      const ctrl = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (/^(input|textarea|select)$/i.test(e.target.tagName) && e.target.type !== 'range') return;
      if (ctrl && key === 'z') return e.preventDefault(), e.shiftKey ? redo() : undo();
      if (ctrl && key === 'y') return e.preventDefault(), redo();
      const l = d.layers[sel];
      if (!l) return;
      if (ctrl && key === 'd') return e.preventDefault(), twice();
      if (key === 'delete' || key === 'backspace') return e.preventDefault(), drop();
      const way = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[key];
      if (!way || !board.contains(document.activeElement)) return;
      e.preventDefault();
      const far = e.shiftKey ? 8 : 1;
      l.x = cap(l.x + way[0] * far, -D.OFF, FW + D.OFF);
      l.y = cap(l.y + way[1] * far, -D.OFF, FH + D.OFF);
      redraw();
      clearTimeout(keyTimer);
      keyTimer = setTimeout(() => (drawPanel(), done()), 300);
    };

    // ── the list of layers: the topmost first ──
    function drawLayers() {
      const rows = d.layers.map((l, k) => {
        const on = k === sel;
        const small = (name, title, ic, off, onclick) => h('button.cdz-mini', { type: 'button', title, 'aria-label': title, disabled: off, 'data-do': name, onclick: (e) => (e.stopPropagation(), onclick()) }, icon(ic));
        return h(
          `div.cdz-layer${on ? '.on' : ''}`,
          { 'data-at': String(k) },
          h('button.cdz-layer-name', { type: 'button', 'aria-pressed': String(on), onclick: () => pick(k, 'one') }, shapeCanvas(l.shape, l.color, l), h('span.ellipsis', NAMES[l.shape])),
          small('up', 'Wyżej', 'arrow-up', k === d.layers.length - 1, () => move(k, 1)),
          small('down', 'Niżej', 'arrow-down', k === 0, () => move(k, -1)),
          small('drop', 'Usuń', 'trash', false, () => drop(k)),
        );
      });
      clear(list, rows.length ? rows.reverse() : h('p.cdz-none', 'Nie ma jeszcze żadnego kształtu – dodaj go po prawej.'));
      list.querySelector('.on')?.scrollIntoView?.({ block: 'nearest' });
      count.textContent = `${d.layers.length} / ${D.MAX_LAYERS}`;
    }
    const count = h('small');

    // ── the right side ──
    const TABS = [['shapes', 'Dodaj kształt', 'shapes'], ['one', 'Wybrany', 'sliders'], ['ground', 'Tło', 'palette'], ['trim', 'Obszycie', 'brush'], ['ready', 'Gotowe', 'images']];
    function drawTabs() {
      clear(
        tabs,
        TABS.map(([id, name, ic]) =>
          h(`button.cdz-tab${tab === id ? '.on' : ''}`, { type: 'button', role: 'tab', 'aria-selected': String(tab === id), 'data-tab': id, disabled: id === 'one' && sel < 0, onclick: () => ((tab = id), (panel.scrollTop = 0), drawTabs(), drawPanel()) }, icon(ic), h('span', name)),
        ),
      );
    }

    // onPick(hex, live): while the free colour is being dragged (live) only the cape follows – drawing the panel again would take away the
    // picker the player is holding.
    const swatches = (cur, onPick) => {
      const row = h('div.cdz-swatches');
      const input = h('input.cdz-color', { type: 'color', value: `#${cur}`, title: 'Dowolny kolor', 'aria-label': 'Dowolny kolor' });
      const own = !DATA.swatches.includes(cur);
      const free = h(`label.cdz-pick${own ? '.on' : ''}`, { title: own ? `Dowolny kolor – teraz #${cur}` : 'Dowolny kolor' }, icon('palette'), input);
      input.addEventListener('input', () => {
        free.style.setProperty('--c', input.value);
        onPick(input.value.slice(1), true);
      });
      input.addEventListener('change', () => onPick(input.value.slice(1), false));
      for (const hex of DATA.swatches) {
        const on = hex === cur;
        const b = h(`button.cdz-swatch${on ? '.on' : ''}`, { type: 'button', title: `#${hex}`, 'aria-label': `Kolor #${hex}`, 'aria-pressed': String(on), onclick: () => onPick(hex, false) });
        b.style.setProperty('--c', `#${hex}`);
        row.append(b);
      }
      free.style.setProperty('--c', `#${cur}`);
      row.append(free);
      return row;
    };
    const section = (ic, title, ...body) => h('div.cdz-sec', h('h3', icon(ic), title), body);
    const colours = (...rows) => h('div.cdz-colors', rows.flatMap(([label, value, onPick]) => [h('span.cdz-lbl', label), swatches(value, onPick)]));
    /** A row with a slider: `now()` its value, `put(v)` while it moves. */
    const slider = (id, label, min, max, unit, value, put) => {
      const out = h('b', `${value}${unit}`);
      const input = HS.range(h('input', { type: 'range', min: String(min), max: String(max), step: '1', value: String(value), 'aria-label': label, 'data-slide': id }));
      input.addEventListener('input', () => {
        out.textContent = `${input.value}${unit}`;
        put(Number(input.value));
        redraw();
      });
      input.addEventListener('change', () => (drawLayers(), drawPanel(), done()));
      return [h('span.cdz-lbl', label), input, out];
    };
    const small = (ic, title, onclick, on = false) => h(`button.btn.sm.cdz-act${on ? '.on' : ''}`, { type: 'button', title, 'aria-label': title, 'aria-pressed': String(on), onclick }, icon(ic));

    const PANELS = {
      shapes() {
        const groups = [{ id: 'all', name: 'Wszystkie' }, ...DATA.groups];
        const shown = DATA.shapes.filter((x) => group === 'all' || x.group === group);
        return [
          h('div.cdz-chips', groups.map((g) => h(`button.cdz-chip${g.id === group ? '.on' : ''}`, { type: 'button', 'aria-pressed': String(g.id === group), 'data-group': g.id, onclick: () => ((group = g.id), drawPanel()) }, g.name))),
          h('div.cdz-shapes', shown.map((x) => h('button.cdz-shape', { type: 'button', title: x.name, 'aria-label': `Dodaj: ${x.name}`, 'data-shape': x.id, onclick: () => add(x.id) }, shapePic(x.id)))),
        ];
      },
      one() {
        const l = d.layers[sel];
        if (!l) return h('p.cdz-none', 'Kliknij kształt na pelerynie albo dodaj nowy.');
        const both = Math.max(l.w, l.h);
        const at = (x, y) => () => setLayer({ x: x ?? l.x, y: y ?? l.y });
        const place = [];
        for (const [y, names] of SPOTS) names.forEach((name, k) => place.push(h(`button.cdz-spot${l.x === SPOT_X[k] && l.y === y ? '.on' : ''}`, { type: 'button', title: name, 'aria-label': name, onclick: at(SPOT_X[k], y) }, h('i'))));
        return [
          h('div.cdz-one-head', shapeCanvas(l.shape, l.color, l), h('b', NAMES[l.shape]), h('span.grow'), h('button.btn.sm', { type: 'button', title: 'Taki sam jeszcze raz (Ctrl+D)', 'data-do': 'twice', onclick: twice }, icon('copy'), 'Duplikuj'), h('button.btn.sm.danger', { type: 'button', title: 'Usuń kształt (Delete)', 'data-do': 'drop', onclick: () => drop() }, icon('trash'), 'Usuń')),
          section('palette', 'Kolor', swatches(l.color, (hex, live) => setLayer({ color: hex }, { live }))),
          section(
            'sliders',
            'Wielkość i obrót',
            h(
              'div.cdz-sliders',
              slider('size', 'Wielkość', D.MIN_SIZE, 160, '', Math.min(160, both), (v) => ([l.w, l.h] = [l.w, l.h].map((n) => cap(Math.round((n * v) / Math.max(l.w, l.h)), D.MIN_SIZE, D.MAX_SIZE)))),
              slider('w', 'Szerokość', D.MIN_SIZE, 160, '', Math.min(160, l.w), (v) => (l.w = v)),
              slider('h', 'Wysokość', D.MIN_SIZE, 160, '', Math.min(160, l.h), (v) => (l.h = v)),
              slider('r', 'Obrót', 0, 359, '°', l.r, (v) => (l.r = v)),
            ),
            h(
              'div.cdz-acts',
              small('undo', 'Obróć o 45° w lewo', () => setLayer({ r: (l.r + 315) % 360 })),
              small('redo', 'Obróć o 45° w prawo', () => setLayer({ r: (l.r + 45) % 360 })),
              small('flip-x', 'Odbij w poziomie', () => setLayer({ fx: !l.fx }), l.fx),
              small('flip-y', 'Odbij w pionie', () => setLayer({ fy: !l.fy }), l.fy),
              h(`button.btn.sm.cdz-act${l.mirror ? '.on' : ''}`, { type: 'button', title: 'Ten sam kształt po drugiej stronie peleryny, jak w lustrze', 'aria-pressed': String(l.mirror), 'data-do': 'mirror', onclick: () => setLayer({ mirror: !l.mirror, ...(!l.mirror && l.x === FW / 2 && { x: 20 }) }) }, icon('flip-x'), 'Po obu stronach'),
            ),
          ),
          section('pin', 'Miejsce', h('div.cdz-place', h('div.cdz-spots', place), h('div.cdz-sliders', slider('x', 'W bok', -D.OFF, FW + D.OFF, '', l.x, (v) => (l.x = v)), slider('y', 'W górę i w dół', -D.OFF, FH + D.OFF, '', l.y, (v) => (l.y = v))))),
          section(
            'magic',
            'Wygląd',
            h('div.cdz-look', h('span.cdz-lbl', 'Obrys'), HS.seg(EDGE_NAMES.map(([value, label]) => ({ value, label })), l.edge, (v) => setLayer({ edge: v }, { panelToo: false }))),
            h('div.cdz-look', h('span.cdz-lbl', 'Widoczność'), HS.seg([[0, '100%'], [1, '75%'], [2, '50%'], [3, '25%']].map(([value, label]) => ({ value, label })), l.fade, (v) => setLayer({ fade: v }, { panelToo: false }))),
            h('div.cdz-look', h('span.cdz-lbl', 'Wypukły'), HS.toggle(l.relief, (v) => setLayer({ relief: v }, { panelToo: false }))),
          ),
        ];
      },
      ground() {
        const tile = (p) => h(`button.cdz-tile${p.id === d.pattern ? '.on' : ''}`, { type: 'button', 'aria-pressed': String(p.id === d.pattern), title: p.name, 'data-id': p.id, onclick: () => set({ pattern: p.id }) }, paint(h('canvas.cdz-face.fine', { 'aria-hidden': 'true' }), D.swatch(p.id, d.size, d.base, d.accent), FW / 2, FH / 2), h('small.ellipsis', p.name));
        const swap = h('button.btn.sm', { type: 'button', 'data-do': 'swap', onclick: () => set({ base: d.accent, accent: d.base }) }, icon('flip-y'), 'Zamień kolory');
        return [
          section('palette', 'Kolory', colours(['Główny', d.base, (hex, live) => set({ base: hex }, { live })], ['Drugi', d.accent, (hex, live) => set({ accent: hex }, { live })]), swap),
          section('sliders', 'Wielkość wzoru', HS.seg([1, 2, 3, 4, 5].map((value) => ({ value, label: ['Drobny', 'Mały', 'Średni', 'Duży', 'Wielki'][value - 1] })), d.size, (v) => set({ size: v }))),
          section('grid', 'Wzór', h('div.cdz-tiles', DATA.patterns.map(tile))),
        ];
      },
      trim() {
        const plain = { ...d, pattern: 'solid', layers: [] };
        return [
          section('palette', 'Kolor obszycia', swatches(d.frameColor, (hex, live) => set({ frameColor: hex }, { live }))),
          section('layers', 'Kształty a obszycie', HS.seg([{ value: false, label: 'Obszycie na wierzchu' }, { value: true, label: 'Kształty na wierzchu' }], d.frameUnder, (v) => set({ frameUnder: v }))),
          section('brush', 'Obszycie', h('div.cdz-tiles', DATA.frames.map((f) => h(`button.cdz-tile${f.id === d.frame ? '.on' : ''}`, { type: 'button', 'aria-pressed': String(f.id === d.frame), title: f.name, 'data-id': f.id, onclick: () => set({ frame: f.id }) }, paint(h('canvas.cdz-face.fine', { 'aria-hidden': 'true' }), D.face({ ...plain, frame: f.id }), FW, FH), h('small.ellipsis', f.name))))),
        ];
      },
      ready() {
        const take = (r) => {
          d = clone(D.parse(r.code));
          sel = d.layers.length - 1;
          everything();
          done();
        };
        return [
          h('p.hint.cdz-ready-hint', 'Weź gotowy projekt i zmień w nim, co chcesz – każdy kształt da się przesunąć, przekolorować i usunąć. „Cofnij” oddaje to, co było.'),
          h('div.cdz-tiles.big', DATA.ready.map((r) => h('button.cdz-tile', { type: 'button', title: r.name, 'data-ready': r.name, onclick: () => take(r) }, readyPic(r.code), h('small.ellipsis', r.name)))),
        ];
      },
    };
    function drawPanel() {
      const top = panel.dataset.tab === tab ? panel.scrollTop : 0;
      const focus = panel.contains(document.activeElement) ? document.activeElement : null;
      const again = focus?.dataset.slide ? `[data-slide="${focus.dataset.slide}"]` : focus?.dataset.id ? `[data-id="${focus.dataset.id}"]` : focus?.dataset.do ? `[data-do="${focus.dataset.do}"]` : null;
      panel.dataset.tab = tab;
      clear(panel, PANELS[tab]());
      panel.scrollTop = top;
      if (again) panel.querySelector(again)?.focus({ preventScroll: true });
    }

    // ── the window ──
    clear(frame, h('i.cdz-box'), ['tl', 'tr', 'bl', 'br'].map((c) => h(`i.cdz-grip.${c}`, { 'data-grip': 'corner' })), h('i.cdz-grip.e', { 'data-grip': 'w' }), h('i.cdz-grip.w', { 'data-grip': 'w' }), h('i.cdz-grip.n', { 'data-grip': 'h' }), h('i.cdz-grip.s', { 'data-grip': 'h' }), h('i.cdz-turn', { 'data-grip': 'turn', title: 'Obróć' }, icon('turn')));
    clear(twin, h('i.cdz-box'));
    const shuffle = h('button.btn.sm', { type: 'button', title: 'Wylosuj nowy projekt', 'data-do': 'random', onclick: () => ((d = clone(D.parse(D.random()))), (sel = d.layers.length - 1), everything(), done()) }, icon('dice'), 'Losuj');
    const reset = h('button.btn.sm.ghost', { type: 'button', title: 'Wróć do zapisanego projektu', 'data-do': 'reset', onclick: () => ((d = clone(start)), (sel = d.layers.length - 1), everything(), done()) }, icon('history'), 'Od początku');
    const hint = h('p.hint');
    const body = h(
      'div.cdz',
      h('div.cdz-left', skin ? h('div.cdz-show', figure) : null, h('div.cdz-list', h('h3', icon('layers'), 'Warstwy', count), list)),
      h('div.cdz-mid', h('div.cdz-bar', undoBtn, redoBtn, h('span.grow'), shuffle, reset), h('div.cdz-table', board), h('p.cdz-tip', 'Przeciągnij kształt na pelerynie. Rogi zmieniają wielkość, kółko u góry obraca.')),
      h('div.cdz-right', tabs, panel),
    );
    const foot = h('div.cdz-foot');
    const m = HS.modal({
      title: 'Kreator peleryny',
      icon: 'brush',
      wide: true,
      body,
      foot,
      onClose: () => {
        clearTimeout(figureTimer);
        document.removeEventListener('keydown', onKey);
        draft = !saved && now() !== code0 ? { from: code0, code: now() } : null;
      },
    });
    document.addEventListener('keydown', onKey);
    everything();
    done();

    /** The foot and the hint: „Zapisz i załóż”, or the two ways to get it – drawn again after a purchase. */
    const drawFoot = () => {
      const cancel = h('button.btn.ghost', { type: 'button', onclick: () => m.close() }, 'Anuluj');
      const entry = may ? null : HS.shopUi?.entryOf('cape/design');
      hint.textContent = may
        ? 'Pelerynę z kreatora widzisz Ty i gracze, którzy też mają Hammer Client – tak samo jak inne peleryny Hammer.'
        : 'Projektować możesz za darmo. Żeby założyć projekt, kup Kreator raz za młotki – zostaje na zawsze – albo włącz Hammer+.';
      if (may) {
        const save = h('button.btn.primary', { type: 'button' }, icon('check'), 'Zapisz i załóż');
        save.onclick = () =>
          HS.busy(save, async () => {
            if (!(await onSave(now()))) return;
            saved = true;
            m.close();
          });
        return clear(foot, hint, cancel, save);
      }
      const plusBtn = h('button.btn.gold', { type: 'button', onclick: () => (m.close(), HS.go('plus')) }, icon('crown'), 'Odblokuj z Hammer+');
      if (!entry) return clear(foot, hint, cancel, plusBtn);
      // the design stays in this window while the Sklep's one stands over it
      const unlock = h('button.btn.primary', { type: 'button' }, h('span', 'Odblokuj za'), HS.shopUi.coins(entry.price));
      unlock.onclick = () =>
        HS.shopUi.itemDialog('cape/design', {
          within: true,
          onDone: () => {
            may = Boolean(HS.shopUi.entryOf('cape/design')?.owned) || may;
            drawFoot();
            onDone();
          },
        });
      return clear(foot, hint, cancel, plusBtn, unlock);
    };
    drawFoot();
    // the Sklep's price, when nobody opened the Sklep yet
    if (!may && !HS.shopUi?.entryOf('cape/design')) HS.shopUi?.load?.().then(() => m.box.isConnected && drawFoot()).catch(() => {});
    return m;
  }

  /** The gallery's pictures and the ready designs are drawn once and copied. */
  const pics = new Map();
  const copyOf = (key, make) => {
    if (!pics.has(key)) pics.set(key, make());
    const of = pics.get(key);
    const c = of.cloneNode(false);
    c.getContext('2d').drawImage(of, 0, 0);
    return c;
  };
  const shapePic = (id) => copyOf(`shape/${id}`, () => shapeCanvas(id, 'f6e7d6'));
  const readyPic = (code) => copyOf(`ready/${code}`, () => faceCanvas(code));

  HS.capeDesigner = capeDesigner;
  HS.openCapeDesigner = openCapeDesigner;
  HS.capeDesign = { faceCanvas, designUrl, makerPic, makerUrl, isMaker };
})();
