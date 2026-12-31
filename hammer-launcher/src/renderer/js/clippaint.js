'use strict';

/**
 * „Montaż” – one finished picture of the film: the clip's picture cut or laid over a blurred copy of itself, the captions, the small mark. The
 * preview and the export call the very same paint(), so what one sees is what is saved.
 *
 *   ready(project) → Promise                         the typefaces and the mark are there
 *   paint(g, picture, width, height, project, s, W, H, { still })   s: the second of the clip; picture: a <video> or a VideoFrame of width ×
 *                                                    height; still: a stopped preview – a caption that is just jumping in is seen whole
 *   boxOf(caption, W, H) → { x, y, w, h }             where a caption lies (0–1) – what one grabs with the mouse
 */
(() => {
  const M = window.HS_CLIPMATH;
  // (@font-face „Hammer Clip …” in clipeditor.css: the forge's files under a name that has every weight, so nothing is made bold twice)
  /** The launcher's own typefaces – all with Polish letters; what one of them has no sign for („?”, a comma) comes from the first. */
  const FONTS = {
    mont: { name: 'Zwykły', css: '900 {}px Montserrat' },
    pixel: { name: 'Piksele', css: '900 {}px "Hammer Clip pixel", Montserrat', k: 0.92 },
    comic: { name: 'Komiks', css: '900 {}px "Hammer Clip comic", Montserrat', k: 1.12 },
    gothic: { name: 'Gotycki', css: '900 {}px "Hammer Clip gothic", Montserrat', k: 1.18 },
    script: { name: 'Pismo', css: '900 {}px "Hammer Clip script", Montserrat', k: 1.24 },
    future: { name: 'Neon', css: '900 {}px "Hammer Clip future", Montserrat' },
    army: { name: 'Wojsko', css: '900 {}px "Hammer Clip army", Montserrat' },
    rock: { name: 'Rock', css: '900 {}px "Hammer Clip rock", Montserrat', k: 1.14 },
    glitch: { name: 'Glitch', css: '900 {}px "Hammer Clip glitch", Montserrat' },
  };
  const fontOf = (id, px) => {
    const f = FONTS[id] ?? FONTS.mont;
    return f.css.replace('{}', String(Math.round(px * (f.k ?? 1) * 10) / 10));
  };
  // (a picture from the disk would make the canvas „foreign” and no film could be made of it – so the mark is written in here)
  const MARK = 'data:image/webp;base64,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';
  let mark = null;
  let markReady = null;
  const measure = document.createElement('canvas').getContext('2d');
  const small = document.createElement('canvas');
  const small2 = document.createElement('canvas');

  const dark = (hex) => {
    const n = parseInt(hex.slice(1), 16);
    return ((n >> 16) & 255) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114 < 90;
  };

  function ready(project) {
    markReady ??= new Promise((ok) => {
      const img = new Image();
      img.onload = () => ok((mark = img));
      img.onerror = () => ok(null);
      img.src = MARK;
    });
    const words = [...project.captions.map((c) => [c.font, c.text]), ['mont', 'Hammer Client ąćęłńóśźż']];
    return Promise.all([markReady, ...words.flatMap(([font, text]) => [document.fonts.load(fontOf(font, 40), text || 'a').catch(() => null), document.fonts.load('900 40px Montserrat', text || 'a').catch(() => null)])]);
  }

  /** The caption's lines as they fit: what is too long goes on in the next line, a word longer than the film makes all of it smaller. */
  function layout(c, W, H) {
    let px = c.size * Math.min(W, H);
    const most = W * 0.88;
    const wide = (text) => measure.measureText(text).width;
    measure.font = fontOf(c.font, px);
    const longest = Math.max(...c.text.split(/\s+/).map(wide), 1);
    if (longest > most) {
      px *= most / longest;
      measure.font = fontOf(c.font, px);
    }
    const lines = [];
    for (const line of c.text.split('\n')) {
      let now = '';
      for (const word of line.trim().split(/\s+/)) {
        const more = now ? `${now} ${word}` : word;
        if (now && wide(more) > most) {
          lines.push(now);
          now = word;
        } else now = more;
      }
      lines.push(now);
    }
    const step = px * 1.18;
    const tall = measure.measureText('H'); // (every typeface stands elsewhere on its line: the capitals decide where the middle is)
    const middle = (tall.actualBoundingBoxAscent - tall.actualBoundingBoxDescent) / 2;
    return { px, step, middle, lines: lines.map((text) => ({ text, w: wide(text) })), w: Math.max(...lines.map(wide)), h: step * lines.length };
  }
  function boxOf(c, W, H) {
    const l = layout({ ...c, text: c.text.trim() || 'Napis' }, W, H);
    const pad = l.px * 0.3;
    return { x: c.x - (l.w / 2 + pad) / W, y: c.y - (l.h / 2 + pad * 0.6) / H, w: (l.w + pad * 2) / W, h: (l.h + pad * 1.2) / H };
  }

  /**
   * Words with a shadow and an edge take their time, and they are the same in a hundred pictures: each is drawn once, beside, and laid over the film.
   * draw(g) paints round the middle of a w × h piece. (The key says whether the typeface was there: drawn with a stand-in it is drawn again.)
   */
  const sprites = new Map();
  const there = (font, text) => document.fonts.check(fontOf(font, 40), text);
  function sprite(key, w, h, draw) {
    let made = sprites.get(key);
    if (!made) {
      if (sprites.size > 24) sprites.clear();
      made = document.createElement('canvas');
      made.width = Math.max(1, Math.ceil(w));
      made.height = Math.max(1, Math.ceil(h));
      const g = made.getContext('2d');
      g.translate(made.width / 2, made.height / 2);
      draw(g);
      sprites.set(key, made);
    }
    return made;
  }

  function caption(g, c, at, W, H) {
    const l = layout(c, W, H);
    const pic = sprite(JSON.stringify([c.text, c.font, c.size, c.color, c.look, W, H, there(c.font, c.text)]), l.w + l.px * 1.2, l.h + l.px * 1.2, (p) => words(p, c, l));
    g.save();
    g.globalAlpha = at.alpha;
    g.translate(Math.round(c.x * W), Math.round(c.y * H));
    if (at.scale !== 1) g.scale(at.scale, at.scale);
    g.drawImage(pic, -pic.width / 2, -pic.height / 2);
    g.restore();
  }
  function words(g, c, l) {
    g.font = fontOf(c.font, l.px);
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    g.lineJoin = 'round';
    const night = dark(c.color);
    const under = night ? '#fff6ea' : '#160b05';
    l.lines.forEach((line, i) => {
      const y = -l.h / 2 + l.step * (i + 0.5) + l.middle;
      if (!line.text) return;
      if (c.look === 'plate') {
        g.fillStyle = night ? 'rgba(255,246,234,.92)' : 'rgba(16,8,4,.78)';
        g.beginPath();
        g.roundRect(-line.w / 2 - l.px * 0.28, y - l.middle - l.step * 0.56, line.w + l.px * 0.56, l.step * 1.12, l.px * 0.22);
        g.fill();
      } else {
        g.shadowColor = night ? 'rgba(255,255,255,.55)' : 'rgba(0,0,0,.6)';
        g.shadowBlur = l.px * (c.look === 'shadow' ? 0.28 : 0.12);
        g.shadowOffsetY = l.px * 0.05;
        if (c.look === 'outline') {
          g.strokeStyle = under;
          g.lineWidth = l.px * 0.2;
          g.strokeText(line.text, 0, y);
          g.shadowColor = 'transparent';
        }
      }
      g.fillStyle = c.color;
      g.fillText(line.text, 0, y);
      if (c.look === 'shadow') g.fillText(line.text, 0, y); // (twice: the shadow is thick enough to read on snow)
      g.shadowColor = 'transparent';
    });
  }

  /** „Hammer Client”, small, in a corner – on an upright film over the part TikTok covers. */
  function sign(g, project, W, H) {
    const px = Math.min(W, H) * 0.03;
    const text = 'Hammer Client';
    measure.font = `800 ${px}px Montserrat`;
    const w = measure.measureText(text).width;
    const pic = mark ? px * 1.7 : 0;
    const all = w + pic + (mark ? px * 0.42 : 0);
    const made = sprite(`mark ${W} ${H} ${Boolean(mark)} ${there('mont', text)}`, all + px * 2, px * 4, (p) => {
      p.shadowColor = 'rgba(0,0,0,.7)';
      p.shadowBlur = px * 0.5;
      const tall = mark ? (pic * mark.height) / mark.width : 0;
      if (mark) p.drawImage(mark, -all / 2, -tall / 2, pic, tall);
      p.font = `800 ${px}px Montserrat`;
      p.textBaseline = 'middle';
      p.textAlign = 'right';
      p.fillStyle = '#fff6ea';
      p.fillText(text, all / 2, px * 0.04);
    });
    const [x, y] = project.format === 'tall' ? [W / 2, H * 0.1] : [W - all / 2 - px * 1.1, H - px * 1.7];
    g.globalAlpha = 0.86;
    g.drawImage(made, Math.round(x - made.width / 2), Math.round(y - made.height / 2));
    g.globalAlpha = 1;
  }

  function paint(g, picture, width, height, project, s, W, H, { still = false } = {}) {
    const f = M.frame(project, width, height, W, H);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    if (f.behind) {
      // a few dozen pixels blurred and drawn big: soft as glass, and next to nothing to work out
      const k = 72 / Math.max(W, H);
      small.width = Math.max(8, Math.round(W * k));
      small.height = Math.max(8, Math.round(H * k));
      const a = small.getContext('2d');
      a.imageSmoothingQuality = 'high';
      a.drawImage(picture, f.behind.x, f.behind.y, f.behind.w, f.behind.h, 0, 0, small.width, small.height);
      small2.width = small.width * 4;
      small2.height = small.height * 4;
      const b = small2.getContext('2d');
      b.filter = 'blur(7px)';
      b.drawImage(small, -14, -14, small2.width + 28, small2.height + 28);
      g.drawImage(small2, 0, 0, W, H);
      g.fillStyle = 'rgba(10,4,2,.36)';
      g.fillRect(0, 0, W, H);
      g.save();
      g.shadowColor = 'rgba(0,0,0,.55)';
      g.shadowBlur = W * 0.03;
      g.fillStyle = '#000';
      g.fillRect(f.to.x, f.to.y, f.to.w, f.to.h);
      g.restore();
    }
    g.drawImage(picture, f.from.x, f.from.y, f.from.w, f.from.h, f.to.x, f.to.y, f.to.w, f.to.h);
    for (const c of project.captions) {
      const at = M.captionAt(still ? { ...c, pop: false } : c, s);
      if (at) caption(g, c, at, W, H);
    }
    if (project.mark) sign(g, project, W, H);
  }

  window.HS_CLIPPAINT = { FONTS, fontOf, ready, paint, boxOf };
})();
