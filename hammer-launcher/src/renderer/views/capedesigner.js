'use strict';
/* Kreator peleryny (Hammer+): a window to design one's own cape – a pattern, two colours, an emblem with its colour and
   a trim – with a live preview on the player's figure. Anyone can try it; wearing the design needs Hammer+. The design
   is a short code (js/capedesign.js) that every Hammer Client draws the same way, so other players see it too.
   HS.capeDesigner({ code, plus, skin, slim, onSave }) – onSave(code) puts it on and resolves when done. */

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

  function capeDesigner({ code, plus = false, skin = null, slim = false, onSave }) {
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
    clear(
      stage,
      h('div.cdz-show', big, skin ? figure : null),
      h('div.row.cdz-acts', shuffle, reset),
      h('p.hint', plus ? 'Pelerynę z kreatora widzisz Ty i gracze, którzy też mają Hammer Client – tak samo jak inne peleryny Hammer.' : 'Projektować możesz za darmo. Założysz projekt z Hammer+ – wtedy zobaczą go też inni gracze z Hammer Client.'),
    );
    drawForm();
    drawPreview();

    const save = h('button.btn.primary', { type: 'button' }, icon(plus ? 'check' : 'crown'), plus ? 'Zapisz i załóż' : 'Odblokuj z Hammer+');
    const m = HS.modal({
      title: 'Kreator peleryny',
      icon: 'brush',
      wide: true,
      body: h('div.cdz', stage, sections),
      foot: [h('button.btn.ghost', { type: 'button', onclick: () => m.close() }, 'Anuluj'), save],
    });
    save.onclick = () => {
      if (!plus) {
        m.close();
        HS.go('plus');
        return;
      }
      HS.busy(save, async () => {
        if (await onSave(now())) m.close();
      });
    };
    return m;
  }

  HS.capeDesigner = capeDesigner;
  HS.capeDesign = { faceCanvas, designUrl };
})();
