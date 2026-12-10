'use strict';
/* Edytor zrzutów (Galeria → a screenshot → „Edytuj”): crop (free, 16:9, 9:16, 1:1), a caption (font, size, colour,
   outline, place) and the gold „Hammer” frame or corner badge. The result is a new PNG next to the original
   (src/main/gallery.js → saveEdited) – the original is never changed. The picture comes as bytes over IPC: a file:
   picture would taint the canvas and toBlob() would refuse.

   The crop and text-wrap steps are plain functions (module.exports for the unit tests); the window part runs only
   in the launcher. */

(function () {
  /* ── part 1: plain functions ── */
  const RATIOS = { free: null, '16:9': 16 / 9, '9:16': 9 / 16, '1:1': 1 };
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const minSide = (W, H) => Math.min(32, W, H);

  /** The biggest crop of that shape in the middle of a W×H picture (no shape: the whole picture). */
  function fitAspect(W, H, ratio) {
    if (!ratio) return { x: 0, y: 0, w: W, h: H };
    let w = W;
    let h = Math.round(W / ratio);
    if (h > H) {
      h = H;
      w = Math.round(H * ratio);
    }
    return { x: Math.round((W - w) / 2), y: Math.round((H - h) / 2), w, h };
  }

  /** The crop moved by (dx, dy) picture pixels, never out of the picture. */
  function moveCrop(c, dx, dy, W, H) {
    return { ...c, x: Math.round(clamp(c.x + dx, 0, W - c.w)), y: Math.round(clamp(c.y + dy, 0, H - c.h)) };
  }

  /**
   * The crop with one corner dragged to p (picture pixels): handle 'nw' | 'ne' | 'sw' | 'se'. The opposite corner
   * stays, the shape is kept when there is one, nothing leaves the picture and nothing gets smaller than 32 px.
   */
  function resizeCrop(c, handle, p, W, H, ratio) {
    const dx = String(handle).includes('w') ? -1 : 1;
    const dy = String(handle).includes('n') ? -1 : 1;
    const ax = dx > 0 ? c.x : c.x + c.w; // the corner that stays
    const ay = dy > 0 ? c.y : c.y + c.h;
    const maxW = dx > 0 ? W - ax : ax;
    const maxH = dy > 0 ? H - ay : ay;
    const min = minSide(W, H);
    let w = Math.max(min, dx * (p.x - ax));
    let h = Math.max(min, dy * (p.y - ay));
    if (ratio) {
      w = Math.max(Math.min(Math.max(w, h * ratio), maxW, maxH * ratio), Math.min(min * Math.max(1, ratio), maxW));
      h = w / ratio;
    } else {
      w = Math.min(w, maxW);
      h = Math.min(h, maxH);
    }
    w = Math.round(w);
    h = Math.round(h);
    const x = clamp(Math.round(dx > 0 ? ax : ax - w), 0, W - w);
    const y = clamp(Math.round(dy > 0 ? ay : ay - h), 0, H - h);
    return { x, y, w, h };
  }

  /** Words into lines no wider than maxWidth (measure(text) → width); one word wider than that keeps a line of its own. */
  function wrapText(text, maxWidth, measure) {
    const lines = [];
    for (const part of String(text ?? '').split('\n')) {
      let line = '';
      for (const word of part.split(/\s+/).filter(Boolean)) {
        const next = line ? `${line} ${word}` : word;
        if (line && measure(next) > maxWidth) {
          lines.push(line);
          line = word;
        } else line = next;
      }
      if (line) lines.push(line);
    }
    return lines;
  }

  const pure = { RATIOS, fitAspect, moveCrop, resizeCrop, wrapText };
  if (typeof module === 'object' && module.exports) module.exports = pure;
  if (typeof window !== 'object' || !window.HS) return;

  /* ── part 2: the window ── */
  const HS = window.HS;
  const { api, h, clear, icon, attempt } = HS;

  const FONTS = [
    { value: 'bold', label: 'Gruba', css: (px) => `800 ${px}px Montserrat, "Segoe UI", sans-serif` },
    { value: 'pixel', label: 'Pikselowa', pixel: true },
    { value: 'serif', label: 'Elegancka', css: (px) => `italic 700 ${px}px Georgia, "Times New Roman", serif` },
    { value: 'hand', label: 'Odręczna', css: (px) => `700 ${px}px "Segoe Print", "Comic Sans MS", "Bradley Hand", cursive` },
  ];
  const COLOURS = [
    ['#ffffff', 'Biały'],
    ['gold', 'Złoty'],
    ['#ff5c5c', 'Czerwony'],
    ['#6dff8f', 'Zielony'],
    ['#5ad8ff', 'Niebieski'],
    ['#c79bff', 'Fioletowy'],
    ['#ffe14d', 'Żółty'],
    ['#121212', 'Czarny'],
  ];
  const PLACES = [
    { value: 'top', label: 'Góra' },
    { value: 'middle', label: 'Środek' },
    { value: 'bottom', label: 'Dół' },
  ];
  const BADGE_TEXT = 'Hammer Launcher';

  function gold(ctx, x0, y0, x1, y1) {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, '#fff4c7');
    g.addColorStop(0.35, '#ffcf5a');
    g.addColorStop(0.7, '#e8951f');
    g.addColorStop(1, '#ffe08a');
    return g;
  }

  /** The gold frame with a glow and four gems in the corners; answers how far in the rest should stay. */
  function drawFrame(ctx, r) {
    const t = Math.max(3, Math.round(Math.min(r.w, r.h) * 0.016));
    ctx.save();
    ctx.lineWidth = t;
    ctx.strokeStyle = gold(ctx, r.x, r.y, r.x + r.w, r.y + r.h);
    ctx.strokeRect(r.x + t / 2, r.y + t / 2, r.w - t, r.h - t);
    // a thin bright line inside, glowing
    const i = t * 1.9;
    ctx.shadowColor = 'rgba(255, 186, 84, 0.95)';
    ctx.shadowBlur = t * 2.4;
    ctx.lineWidth = Math.max(1, t * 0.3);
    ctx.strokeStyle = 'rgba(255, 228, 160, 0.95)';
    ctx.strokeRect(r.x + i, r.y + i, r.w - 2 * i, r.h - 2 * i);
    // the gems
    const g = t * 1.7;
    for (const [cx, cy] of [
      [r.x + t / 2, r.y + t / 2],
      [r.x + r.w - t / 2, r.y + t / 2],
      [r.x + t / 2, r.y + r.h - t / 2],
      [r.x + r.w - t / 2, r.y + r.h - t / 2],
    ]) {
      ctx.beginPath();
      ctx.moveTo(cx, cy - g);
      ctx.lineTo(cx + g, cy);
      ctx.lineTo(cx, cy + g);
      ctx.lineTo(cx - g, cy);
      ctx.closePath();
      const rg = ctx.createRadialGradient(cx - g * 0.3, cy - g * 0.3, 0, cx, cy, g);
      rg.addColorStop(0, '#fffdf0');
      rg.addColorStop(0.45, '#ffd36b');
      rg.addColorStop(1, '#b5701a');
      ctx.fillStyle = rg;
      ctx.shadowBlur = t * 3;
      ctx.fill();
    }
    ctx.restore();
    return t * 2.4;
  }

  /** „Hammer Launcher” with the hammer in a dark pill with a gold edge, in the bottom-right corner. Answers its height. */
  function drawBadge(ctx, r, inset) {
    const bh = Math.max(18, Math.round(Math.min(r.w, r.h) * 0.075));
    const m = Math.round(bh * 0.42) + inset;
    const fontPx = Math.round(bh * 0.4);
    ctx.save();
    ctx.font = `800 ${fontPx}px Montserrat, "Segoe UI", sans-serif`;
    const tw = ctx.measureText(BADGE_TEXT).width;
    const ic = bh * 0.56;
    const pad = bh * 0.34;
    const bw = pad + ic + pad * 0.7 + tw + pad * 1.15;
    const x = r.x + r.w - m - bw;
    const y = r.y + r.h - m - bh;
    ctx.beginPath();
    ctx.roundRect(x, y, bw, bh, bh / 2);
    ctx.shadowColor = 'rgba(255, 166, 60, 0.6)';
    ctx.shadowBlur = bh * 0.6;
    const bg = ctx.createLinearGradient(0, y, 0, y + bh);
    bg.addColorStop(0, 'rgba(34, 24, 12, 0.86)');
    bg.addColorStop(1, 'rgba(12, 8, 4, 0.86)');
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = Math.max(1, bh * 0.055);
    ctx.strokeStyle = gold(ctx, x, y, x + bw, y + bh);
    ctx.stroke();
    // the hammer (the launcher's own icon, as a vector – nothing loaded from a file)
    const def = window.HS_ICONS?.hammer;
    if (def) {
      const [, , vw, vh] = def[0].split(/\s+/).map(Number);
      const k = ic / Math.max(vw, vh);
      ctx.save();
      ctx.translate(x + pad + (ic - vw * k) / 2, y + (bh - vh * k) / 2);
      ctx.scale(k, k);
      ctx.fillStyle = gold(ctx, 0, 0, 0, vh);
      ctx.shadowColor = 'rgba(255, 190, 90, 0.8)';
      ctx.shadowBlur = 6 / k;
      for (const d of def[1]) ctx.fill(new Path2D(d));
      ctx.restore();
    }
    ctx.fillStyle = gold(ctx, 0, y + bh * 0.25, 0, y + bh * 0.75);
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(BADGE_TEXT, x + pad + ic + pad * 0.7, y + bh / 2 + bh * 0.03);
    ctx.restore();
    return bh + Math.round(bh * 0.42);
  }

  /** Text drawn small with hard pixels and then made big – blocky like the game's own letters, with its shadow. */
  function pixelLayer(lines, colour, outline) {
    const base = 11;
    const lineH = base + 3;
    const probe = document.createElement('canvas').getContext('2d');
    probe.font = `700 ${base}px Arial, "Helvetica Neue", sans-serif`;
    const width = Math.ceil(Math.max(1, ...lines.map((l) => probe.measureText(l).width))) + 6;
    const height = lines.length * lineH + 6;
    const mask = document.createElement('canvas');
    mask.width = width;
    mask.height = height;
    const mc = mask.getContext('2d');
    mc.font = probe.font;
    mc.textAlign = 'center';
    mc.textBaseline = 'middle';
    mc.fillStyle = '#fff';
    lines.forEach((l, n) => mc.fillText(l, width / 2, 3 + n * lineH + lineH / 2));
    const img = mc.getImageData(0, 0, width, height);
    for (let p = 3; p < img.data.length; p += 4) img.data[p] = img.data[p] > 100 ? 255 : 0;
    mc.putImageData(img, 0, 0);
    const paint = (fill) => {
      const c = document.createElement('canvas');
      c.width = width;
      c.height = height;
      const x = c.getContext('2d');
      x.drawImage(mask, 0, 0);
      x.globalCompositeOperation = 'source-in';
      x.fillStyle = fill === 'gold' ? gold(x, 0, 0, 0, height) : fill;
      x.fillRect(0, 0, width, height);
      return c;
    };
    const out = document.createElement('canvas');
    out.width = width + 2;
    out.height = height + 2;
    const oc = out.getContext('2d');
    if (outline) {
      const dark = paint('#0b0b0b');
      for (const [ox, oy] of [[0, 1], [2, 1], [1, 0], [1, 2], [0, 0], [2, 0], [0, 2], [2, 2]]) oc.drawImage(dark, ox, oy);
    } else {
      // the game's shadow: the same letters a quarter as bright, one pixel down and right
      const shade = colour === 'gold' ? '#3f2a08' : shadeOf(colour);
      oc.drawImage(paint(shade), 2, 2);
    }
    oc.drawImage(paint(colour), 1, 1);
    return { canvas: out, lineH };
  }
  function shadeOf(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex);
    if (!m) return '#222';
    const n = parseInt(m[1], 16);
    const c = (v) => Math.round(((n >> v) & 255) / 4);
    return `rgb(${c(16)}, ${c(8)}, ${c(0)})`;
  }

  /** The caption: wrapped to the width, made smaller until it fits in three lines. */
  function drawCaption(ctx, r, o, inset, badgeH) {
    const text = String(o.text ?? '').trim();
    if (!text) return;
    const font = FONTS.find((f) => f.value === o.font) ?? FONTS[0];
    const maxW = r.w * 0.9 - inset * 2;
    let size = Math.max(10, (o.size / 100) * Math.min(r.w, r.h));
    const margin = Math.min(r.w, r.h) * 0.05 + inset;
    ctx.save();
    if (font.pixel) {
      let layer;
      let k;
      for (let i = 0; i < 14; i += 1) {
        k = Math.max(1, size / 11);
        layer = pixelLayer(wrapText(text, maxW / k, (s) => measurePixel(s)), o.colour, o.outline);
        if ((layer.canvas.width * k <= maxW && layer.canvas.height <= layer.lineH * 3 + 8) || k <= 1) break;
        size *= 0.88;
      }
      const w = layer.canvas.width * k;
      const hh = layer.canvas.height * k;
      const y = o.place === 'top' ? r.y + margin : o.place === 'middle' ? r.y + (r.h - hh) / 2 : r.y + r.h - margin - hh - (badgeH && o.place === 'bottom' ? badgeH * 0.9 : 0);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(layer.canvas, r.x + (r.w - w) / 2, y, w, hh);
      ctx.restore();
      return;
    }
    let lines;
    for (let i = 0; i < 14; i += 1) {
      ctx.font = font.css(Math.round(size));
      lines = wrapText(text, maxW, (s) => ctx.measureText(s).width);
      if (lines.length <= 3 && Math.max(...lines.map((l) => ctx.measureText(l).width)) <= maxW) break;
      size *= 0.88;
    }
    const lineH = size * 1.18;
    const block = lines.length * lineH;
    const top = o.place === 'top' ? r.y + margin : o.place === 'middle' ? r.y + (r.h - block) / 2 : r.y + r.h - margin - block - (badgeH && o.place === 'bottom' ? badgeH * 0.9 : 0);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    lines.forEach((line, n) => {
      const cy = top + n * lineH + lineH / 2;
      const cx = r.x + r.w / 2;
      if (o.outline) {
        ctx.lineWidth = Math.max(2, size * 0.17);
        ctx.strokeStyle = o.colour === '#121212' ? 'rgba(255, 255, 255, 0.95)' : 'rgba(8, 8, 8, 0.92)';
        ctx.strokeText(line, cx, cy);
      } else {
        ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
        ctx.shadowBlur = size * 0.22;
        ctx.shadowOffsetY = size * 0.05;
      }
      if (o.colour === 'gold') {
        ctx.shadowColor = o.outline ? 'rgba(255, 170, 60, 0.55)' : ctx.shadowColor;
        ctx.shadowBlur = o.outline ? size * 0.35 : ctx.shadowBlur;
      }
      ctx.fillStyle = o.colour === 'gold' ? gold(ctx, 0, cy - size / 2, 0, cy + size / 2) : o.colour;
      ctx.fillText(line, cx, cy);
      ctx.shadowColor = 'transparent';
    });
    ctx.restore();
  }
  let pixelProbe = null;
  function measurePixel(s) {
    if (!pixelProbe) {
      pixelProbe = document.createElement('canvas').getContext('2d');
      pixelProbe.font = '700 11px Arial, "Helvetica Neue", sans-serif';
    }
    return pixelProbe.measureText(s).width + 8;
  }

  /** Everything on top of the picture, inside the rectangle r (the crop) – the preview and the saved file use the same steps. */
  function decorate(ctx, r, o) {
    const inset = o.frame ? drawFrame(ctx, r) : 0;
    const badgeH = o.badge ? drawBadge(ctx, r, inset) : 0;
    drawCaption(ctx, r, o, inset, badgeH);
  }

  async function open(shot, onSaved) {
    let bitmap = null;
    let W = 0;
    let H = 0;
    let crop = null;
    let aspect = 'free';
    let scale = 1;
    const o = { text: '', font: 'bold', size: 7, colour: '#ffffff', outline: true, place: 'bottom', frame: false, badge: false };

    const canvas = h('canvas.se-canvas');
    const handles = ['nw', 'ne', 'sw', 'se'].map((k) => h(`span.se-handle.${k}`, { 'data-h': k }));
    const cropBox = h('div.se-crop', { tabindex: 0, role: 'slider', 'aria-label': 'Kadr – przeciągnij, żeby przesunąć; rogi zmieniają wielkość' }, h('i.se-third.v1'), h('i.se-third.v2'), h('i.se-third.h1'), h('i.se-third.h2'), handles);
    const wrap = h('div.se-wrap', canvas, cropBox);
    const loading = h('div.se-loading', h('div.spinner.lg'), h('span', 'Wczytywanie zrzutu…'));
    const stage = h('div.se-stage', wrap, loading);
    const sizeInfo = h('b');
    const save = h('button.btn.primary', { type: 'button', disabled: true }, icon('save'), 'Zapisz jako nowy plik');
    const cancel = h('button.btn.ghost', { type: 'button' }, 'Anuluj');

    /* ── the controls ── */
    const segBox = h('div');
    const drawSeg = () => clear(segBox, HS.seg(Object.keys(RATIOS).map((k) => ({ value: k, label: k === 'free' ? 'Dowolny' : k })), aspect, (v) => ((aspect = v), (crop = fitAspect(W, H, RATIOS[v])), paint())));
    drawSeg();
    const text = h('input.input', { maxLength: 80, placeholder: 'np. Moja baza na wyspie', 'aria-label': 'Napis', oninput: (e) => ((o.text = e.target.value), paint()) });
    const sizeVal = h('b.go-value');
    const sizeRange = HS.range(h('input', { type: 'range', min: 3, max: 14, step: 0.5, value: o.size, 'aria-label': 'Wielkość napisu', oninput: (e) => ((o.size = Number(e.target.value)), (sizeVal.textContent = `${Math.round((o.size / 7) * 100)}%`), paint()) }));
    sizeVal.textContent = '100%';
    const swatchBox = h('div.se-swatches');
    const custom = h('input.se-custom', { type: 'color', value: '#ff9f43', title: 'Własny kolor', 'aria-label': 'Własny kolor', oninput: (e) => ((o.colour = e.target.value), drawSwatches(), paint()) });
    const drawSwatches = () =>
      clear(
        swatchBox,
        COLOURS.map(([c, label]) =>
          h(`button.se-swatch${c === 'gold' ? '.gold' : ''}${o.colour === c ? '.on' : ''}`, { type: 'button', title: label, 'aria-label': label, style: c === 'gold' ? {} : { '--c': c }, onclick: () => ((o.colour = c), drawSwatches(), paint()) }),
        ),
        h(`label.se-swatch.custom${COLOURS.some(([c]) => c === o.colour) ? '' : '.on'}`, { title: 'Własny kolor' }, custom, icon('palette')),
      );
    drawSwatches();
    const placeBox = HS.seg(PLACES, o.place, (v) => ((o.place = v), paint()));
    const row = (ic, title, ctl) => h('div.se-row', icon(ic), h('span.grow', title), ctl);

    const panel = h(
      'div.se-panel',
      h('section.se-section', h('h4', icon('crop'), 'Kadr'), segBox, h('div.se-size', h('span', 'Wynik:'), ' ', HS.raw(sizeInfo)), h('button.btn.ghost.sm', { type: 'button', onclick: () => ((aspect = 'free'), (crop = fitAspect(W, H, null)), drawSeg(), paint()) }, icon('restore'), 'Cały obraz')),
      h(
        'section.se-section',
        h('h4', icon('font'), 'Napis'),
        text,
        h('div.se-two', HS.select(FONTS.map((f) => ({ value: f.value, label: f.label })), o.font, (v) => ((o.font = v), paint())), h('div.go-slider', sizeRange, sizeVal)),
        swatchBox,
        placeBox,
        row('pen', 'Obrys liter', HS.toggle(o.outline, (v) => ((o.outline = v), paint()))),
      ),
      h(
        'section.se-section.gold',
        h('h4', icon('hammer'), 'Hammer'),
        row('stamp', 'Złota ramka', HS.toggle(o.frame, (v) => ((o.frame = v), paint()))),
        row('hammer', 'Znaczek Hammer w rogu', HS.toggle(o.badge, (v) => ((o.badge = v), paint()))),
      ),
    );

    const m = HS.modal({
      title: 'Edytuj zrzut ekranu',
      icon: 'crop',
      wide: true,
      body: h('div.se-body', stage, panel),
      foot: [h('span.hint.se-foot-note', icon('info'), 'Zapisze się jako nowy plik obok oryginału – oryginał zostaje bez zmian.'), h('span.grow'), cancel, save],
      onClose: () => {
        ro.disconnect();
        bitmap?.close?.();
      },
    });
    m.box.classList.add('se-modal');
    cancel.onclick = () => m.close();

    const changed = () => crop && (crop.w !== W || crop.h !== H || o.text.trim() || o.frame || o.badge);

    /* ── the preview ── */
    let frame = 0;
    function paint() {
      if (!bitmap || frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const dpr = window.devicePixelRatio || 1;
        const cw = Math.max(1, Math.round(W * scale));
        const ch = Math.max(1, Math.round(H * scale));
        if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
          canvas.width = Math.round(cw * dpr);
          canvas.height = Math.round(ch * dpr);
        }
        canvas.style.setProperty('width', `${cw}px`);
        canvas.style.setProperty('height', `${ch}px`);
        wrap.style.setProperty('width', `${cw}px`);
        wrap.style.setProperty('height', `${ch}px`);
        const ctx = canvas.getContext('2d');
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        const k = scale * dpr;
        ctx.setTransform(k, 0, 0, k, 0, 0);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(bitmap, 0, 0);
        ctx.save();
        ctx.beginPath();
        ctx.rect(crop.x, crop.y, crop.w, crop.h);
        ctx.clip();
        decorate(ctx, crop, o);
        ctx.restore();
        // what the crop leaves out is dimmed (on the canvas – the gold corners of the crop stay outside the picture)
        if (crop.w !== W || crop.h !== H) {
          ctx.beginPath();
          ctx.rect(0, 0, W, H);
          ctx.rect(crop.x, crop.y, crop.w, crop.h);
          ctx.fillStyle = 'rgba(6, 4, 2, 0.64)';
          ctx.fill('evenodd');
        }
        for (const [prop, v] of [['left', crop.x], ['top', crop.y], ['width', crop.w], ['height', crop.h]]) cropBox.style.setProperty(prop, `${v * scale}px`);
        sizeInfo.textContent = `${crop.w} × ${crop.h} px`;
        save.disabled = !changed();
        save.title = save.disabled ? 'Przytnij obraz albo dodaj napis, ramkę lub znaczek.' : '';
      });
    }
    function layout() {
      if (!bitmap) return;
      const availW = stage.clientWidth - 24;
      const availH = stage.clientHeight - 24;
      if (availW < 40 || availH < 40) return;
      scale = Math.min(availW / W, availH / H);
      paint();
    }
    const ro = new ResizeObserver(layout);
    ro.observe(stage);

    /* ── dragging the crop ── */
    cropBox.addEventListener('pointerdown', (e) => {
      if (!crop || e.button !== 0) return;
      e.preventDefault();
      cropBox.focus({ preventScroll: true });
      const handle = e.target.dataset?.h ?? null;
      const start = { x: e.clientX, y: e.clientY, crop: { ...crop } };
      const rect = canvas.getBoundingClientRect();
      cropBox.setPointerCapture(e.pointerId);
      cropBox.classList.add('dragging');
      const move = (ev) => {
        if (handle) crop = resizeCrop(start.crop, handle, { x: (ev.clientX - rect.left) / scale, y: (ev.clientY - rect.top) / scale }, W, H, RATIOS[aspect]);
        else crop = moveCrop(start.crop, (ev.clientX - start.x) / scale, (ev.clientY - start.y) / scale, W, H);
        paint();
      };
      const up = () => {
        cropBox.classList.remove('dragging');
        cropBox.removeEventListener('pointermove', move);
        cropBox.removeEventListener('pointerup', up);
        cropBox.removeEventListener('pointercancel', up);
      };
      cropBox.addEventListener('pointermove', move);
      cropBox.addEventListener('pointerup', up);
      cropBox.addEventListener('pointercancel', up);
    });
    // arrows move the crop (Shift: ten times further)
    cropBox.addEventListener('keydown', (e) => {
      const step = e.shiftKey ? 10 : 1;
      const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
      if (!d || !crop) return;
      e.preventDefault();
      crop = moveCrop(crop, d[0] / scale, d[1] / scale, W, H);
      paint();
    });

    save.onclick = () =>
      HS.busy(save, async () => {
        const out = document.createElement('canvas');
        out.width = crop.w;
        out.height = crop.h;
        const ctx = out.getContext('2d');
        ctx.drawImage(bitmap, crop.x, crop.y, crop.w, crop.h, 0, 0, crop.w, crop.h);
        decorate(ctx, { x: 0, y: 0, w: crop.w, h: crop.h }, o);
        const blob = await new Promise((resolve) => out.toBlob(resolve, 'image/png'));
        if (!blob) return HS.toast('err', 'Nie udało się zapisać obrazka – spróbuj jeszcze raz.');
        const bytes = new Uint8Array(await blob.arrayBuffer());
        const entry = await attempt(() => api.gallery.saveEdit(shot.instanceId, shot.file, bytes));
        if (!entry) return;
        m.close();
        HS.toast('ok', 'Zapisano edytowaną kopię – oryginał został bez zmian.', 6000);
        onSaved?.(entry);
      });

    /* ── the picture ── */
    const bytes = await attempt(() => api.gallery.read(shot.instanceId, shot.file));
    if (!bytes) return m.close();
    try {
      await Promise.allSettled([document.fonts?.load?.('800 40px Montserrat'), document.fonts?.load?.('italic 700 40px Georgia')]);
      bitmap = await createImageBitmap(new Blob([bytes], { type: /\.jpe?g$/i.test(shot.file) ? 'image/jpeg' : 'image/png' }));
    } catch {
      HS.toast('err', 'Nie udało się otworzyć tego zrzutu ekranu.');
      return m.close();
    }
    if (!m.box.isConnected) return bitmap.close?.();
    W = bitmap.width;
    H = bitmap.height;
    crop = fitAspect(W, H, null);
    loading.remove();
    stage.classList.add('ready');
    layout();
  }

  HS.screenEditUi = { open, ...pure };
})();
