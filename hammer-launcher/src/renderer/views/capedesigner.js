'use strict';
/* Kreator peleryny: a window to design one's own cape – a pattern, two colours, an emblem with its colour and a trim –
   with a live preview on the player's figure. Anyone can try it; wearing the design needs Hammer+ or one purchase in the
   Sklep (cape/design). The design is a short code (js/capedesign.js) that every Hammer Client draws the same way, so
   other players see it too.
   HS.capeDesigner({ code, may, skin, slim, onSave, onDone }) – may: the player may wear the design (Hammer+ or bought);
   onSave(code) puts it on and resolves when done; onDone(): something was bought in the window over this one.
   HS.openCapeDesigner({ onDone }) – the same from anywhere: asks the launcher for the saved design and the skin.
   HS.capeDesign – { faceCanvas, designUrl, makerPic, makerUrl }: pictures of a design and of the Sklep's two „makers”
   (Kreator peleryny and a cape from one's own picture), which have no picture of their own. */

(() => {
  const { h, clear, icon } = HS;
  const D = window.HS_CAPE_DESIGN;

  const rgbHex = (c) => c.map((v) => v.toString(16).padStart(2, '0')).join('');
  /** One design's outside of the cape (20×32 pixels), drawn at once onto a small canvas – CSS scales it up sharp. */
  function faceCanvas(code, cls = '') {
    const canvas = h(`canvas.cdz-face${cls}`, { width: 20, height: 32, role: 'img', 'aria-label': 'Peleryna' });
    const px = D.pixels(code);
    if (!px) return canvas;
    const g = canvas.getContext('2d');
    const face = new ImageData(20, 32);
    for (let y = 0; y < 32; y++) face.data.set(px.subarray(((y + 2) * D.W + 2) * 4, ((y + 2) * D.W + 22) * 4), y * 20 * 4);
    g.putImageData(face, 0, 0);
    return canvas;
  }

  /** Data URLs of designs, kept – the skin page draws the worn design on every redraw. */
  const urls = new Map();
  function designUrl(code) {
    if (!urls.has(code)) {
      if (urls.size > 40) urls.clear();
      urls.set(code, D.dataUrl(code));
    }
    return urls.get(code);
  }

  /* ── the two makers of the Sklep: cape/design and cape/custom ── */
  /** What Kreator peleryny can do, on a fan of three designs – the player's own one stands in front when there is one. */
  const SAMPLES = ['stars-1b1f5e-8e44ff-moon-ffe9a8-gold', 'stripes-7c1d1d-e0402f-crown-ffd166-gold', 'gradient-0f3d3a-23a85e-hammer-f4f4f4-silver'].map((c) => (D.parse(c) ? c : D.DEFAULT));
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
  const makerUrl = (id, mine = null) => (id === 'design' ? designUrl(D.parse(mine) ? mine : SAMPLES[0]) : mine || customArt());
  /** The picture of a maker for a tile: a fan of designs with a brush, or a framed picture with an arrow up. */
  function makerPic(id, height = 76, mine = null) {
    const w = (height * 10) / 16;
    const size = (canvas) => (Object.assign(canvas.style, { width: `${Math.round(w)}px`, height: `${Math.round(height)}px` }), canvas);
    if (id === 'design') {
      const front = D.parse(mine) ? mine : SAMPLES[0];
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

  function capeDesigner({ code, may = false, skin = null, slim = false, onSave, onDone = () => {} }) {
    let d = D.parse(code) ?? D.parse(D.DEFAULT);
    const code0 = D.format(d);
    const sections = h('div.cdz-form');
    const stage = h('div.cdz-stage');
    const figure = h('div.cdz-figure');
    const big = h('div.cdz-big');
    const now = () => D.format(d);

    // The figure from behind: its new picture is laid over the old one and the old one goes once it is painted, so
    // nothing blinks while colours are dragged.
    let figureTimer = 0;
    const drawFigure = () => {
      clearTimeout(figureTimer);
      figureTimer = setTimeout(() => {
        if (!skin) return;
        const view = HS.skinView(skin, { slim, back: true, height: 250, cape: designUrl(now()) });
        figure.append(view);
        setTimeout(() => [...figure.children].slice(0, -1).forEach((c) => c.remove()), 160);
      }, 60);
    };
    const drawPreview = () => {
      clear(big, faceCanvas(now(), '.big'));
      drawFigure();
    };

    // onPick(hex, live): while the free colour is being dragged (live) only the preview follows – redrawing the form
    // would take away the picker the player is holding.
    const swatches = (current, onPick) => {
      const row = h('div.cdz-swatches');
      const cur = rgbHex(current);
      const input = h('input.cdz-color', { type: 'color', value: `#${cur}`, title: 'Dowolny kolor', 'aria-label': 'Dowolny kolor' });
      input.addEventListener('input', () => {
        pick.style.setProperty('--c', input.value);
        onPick(input.value.slice(1), true);
      });
      input.addEventListener('change', () => onPick(input.value.slice(1), false));
      for (const hex of D.DATA.swatches) {
        const on = hex === cur;
        const b = h(`button.cdz-swatch${on ? '.on' : ''}`, { type: 'button', title: `#${hex}`, 'aria-label': `Kolor #${hex}`, 'aria-pressed': String(on), onclick: () => onPick(hex, false) });
        b.style.setProperty('--c', `#${hex}`);
        row.append(b);
      }
      const own = !D.DATA.swatches.includes(cur);
      const pick = h(`label.cdz-pick${own ? '.on' : ''}`, { title: own ? `Dowolny kolor – teraz #${cur}` : 'Dowolny kolor' }, icon('palette'), input);
      pick.style.setProperty('--c', `#${cur}`);
      row.append(pick);
      return row;
    };

    const tileRow = (items, isOn, label, codeFor, onPick) =>
      h(
        'div.cdz-tiles',
        items.map((it) => {
          const on = isOn(it.id);
          return h(
            `button.cdz-tile${on ? '.on' : ''}`,
            { type: 'button', 'aria-pressed': String(on), title: it.name, 'data-id': it.id, onclick: () => onPick(it.id) },
            faceCanvas(codeFor(it.id)),
            h('small.ellipsis', label(it)),
          );
        }),
      );

    function drawForm() {
      const set = (patch, live = false) => {
        d = { ...d, ...patch };
        if (!live) drawForm();
        drawPreview();
      };
      const col = (hex) => [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)];
      clear(
        sections,
        h('div.cdz-sec', h('h3', icon('grid'), 'Wzór'), tileRow(D.DATA.patterns, (id) => id === d.pattern, (p) => p.name, (id) => D.format({ ...d, pattern: id, emblem: 'none' }), (id) => set({ pattern: id }))),
        h('div.cdz-sec', h('h3', icon('palette'), 'Kolory'), h('div.cdz-colors', h('span.cdz-lbl', 'Główny'), swatches(d.base, (hex, live) => set({ base: col(hex) }, live)), h('span.cdz-lbl', 'Drugi'), swatches(d.accent, (hex, live) => set({ accent: col(hex) }, live)))),
        h('div.cdz-sec', h('h3', icon('star'), 'Znak'), tileRow(D.DATA.emblems, (id) => id === d.emblem, (e) => e.name, (id) => D.format({ ...d, emblem: id, trim: 'none' }), (id) => set({ emblem: id })), h('div.cdz-colors', h('span.cdz-lbl', 'Kolor znaku'), swatches(d.emblemColor, (hex, live) => set({ emblemColor: col(hex) }, live)))),
        h('div.cdz-sec', h('h3', icon('brush'), 'Obszycie'), HS.seg(D.DATA.trims.map((t) => ({ value: t.id, label: t.name })), d.trim, (v) => set({ trim: v }))),
      );
    }

    const shuffle = h('button.btn.sm', { type: 'button', title: 'Wylosuj nowy projekt' }, icon('dice'), 'Losuj');
    shuffle.onclick = () => {
      d = D.parse(D.random());
      drawForm();
      drawPreview();
    };
    const reset = h('button.btn.sm.ghost', { type: 'button', title: 'Wróć do projektu sprzed zmian' }, icon('undo'), 'Cofnij zmiany');
    reset.onclick = () => {
      d = D.parse(code0);
      drawForm();
      drawPreview();
    };
    const hint = h('p.hint');
    clear(stage, h('div.cdz-show', big, skin ? figure : null), h('div.row.cdz-acts', shuffle, reset), hint);
    drawForm();
    drawPreview();

    const foot = h('div.cdz-foot');
    const m = HS.modal({ title: 'Kreator peleryny', icon: 'brush', wide: true, body: h('div.cdz', stage, sections), foot });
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
            if (await onSave(now())) m.close();
          });
        return clear(foot, cancel, save);
      }
      const plusBtn = h('button.btn.gold', { type: 'button', onclick: () => (m.close(), HS.go('plus')) }, icon('crown'), 'Odblokuj z Hammer+');
      if (!entry) return clear(foot, cancel, plusBtn);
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
      return clear(foot, cancel, plusBtn, unlock);
    };
    drawFoot();
    // the Sklep's price, when nobody opened the Sklep yet
    if (!may && !HS.shopUi?.entryOf('cape/design')) HS.shopUi?.load?.().then(() => m.box.isConnected && drawFoot()).catch(() => {});
    return m;
  }

  HS.capeDesigner = capeDesigner;
  HS.openCapeDesigner = openCapeDesigner;
  HS.capeDesign = { faceCanvas, designUrl, makerPic, makerUrl, isMaker };
})();
