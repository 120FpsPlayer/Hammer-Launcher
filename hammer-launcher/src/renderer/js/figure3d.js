'use strict';
/* HS.figure3d – the player, live in 3D: their own skin with everything they wear (Szafa, Sklep → Sezon / Witryna /
   Przekuwanie, Graj), lit by the room of the picture behind it.

     const view = HS.figure3d.mount(host, { skin, look, pose, yaw, drag, anchor, light, tag, fallback });
     view.set(look) · view.skin(skin) · view.pose(name) · view.emote(id) · view.stroll() · view.turn(yaw) · view.stop()

   Without `skin` / `look` it shows the selected account as it is dressed now and follows every change (HS.figure3d.me).

   What is worn is Hammer Client's own: the boxes, textures and movements come from the mod's files
   (assets/figure/*.js, written by scripts/gen-figure.js) and are built and moved here the way core/Cosmetics.java does –
   wings in three pieces, a halo that floats, a pom-pom that swings, a fox that looks round. A pose one wears („Poza”) is how the
   figure stands, a way of walking („Chód”) is played for a few seconds (stroll) – the game's own motion, baked
   (js/emotefigure.js). An id is only one within its
   slot (the cape, the wings and the pet of a season share theirs), so everything here goes by slot + id. y grows
   downwards, the front is -z, one unit is one pixel of the skin; the player's right arm is on -x (our left when it faces us).

   Drawn with WebGL: ONE context for every figure of the launcher, on a canvas that is never on the page – a finished
   frame is copied to the plain canvas in the page (as js/emotefigure.js does). A frame is
     1. the shadow the figure throws on the floor (small picture, blurred),
     2. the shadows it throws on itself (a depth picture from the light),
     3. the figure: lit from the upper left, the room's own light from behind, sharp skin pixels, smooth edges,
     4. the light of what glows (a small picture of only that, blurred, laid over).
   Slow computers lose 2, then the size, then every second frame – by themselves (see pace()).

   It costs nothing while a game runs: the loop stops when the picture is gone from the page, the window is hidden or
   :root has fx-hold, and the context is let go a moment later (a minute later when only the page is another one); with less motion asked for by the system there is one
   still picture. No WebGL → `fallback()` (the flat figure) stands there instead. */
(() => {
  const HS = window.HS;
  const { h } = HS;
  const FORGE = window.HS_FORGE;

  const MODELS = 'assets/figure/models.js';
  const PICS = 'assets/figure/textures.js';
  const CAPE = (id) => `assets/figure/capes/${id}.js`;
  const SEASON = (n) => `assets/figure/season-${n}.js`;
  const RELEASE_MS = 1500; // the window is hidden, or a game begins …
  const KEEP_MS = 60_000; // … else the next page with a figure finds everything ready
  const TAU = Math.PI * 2;
  const DEG = Math.PI / 180;
  /** The floor: the feet of a standing figure (below the neck). */
  const FLOOR = 24;
  const HEIGHT = 32;
  /** How far the camera is (skin pixels) and how much it looks down – as in the rendered rooms. */
  const FAR = 215;
  const PITCH = 0.115;
  /** The game's clock: 20 ticks a second. */
  const TICK = 50;
  /** The most pixels one figure is drawn with. */
  const MOST = 1_500_000;
  const ITEM_SLOTS = ['sword', 'pickaxe', 'axe', 'bow', 'shield', 'trident', 'rod'];
  /** What lies under comes first, as in the game (core/Cosmetics WORN_SLOTS, then wings, hat, halo). */
  const ORDER = ['pants', 'shoes', 'shirt', 'hands', 'neck', 'face', 'back', 'aura', 'wings', 'hat', 'halo'];
  /**
   * Which of two things lies on top where a side of one stands in the very place of a side of the other: the cuff of a suit of
   * armour and the rim of a bracer (the owner's recording of 30 December: they flickered – the computer cannot tell which is in
   * front and guesses anew for every picture). Each thing alone is taken care of by hammer-client/tools/settle.py; things worn
   * together stand this many steps nearer to us, far too little to see. The same table as the mod's Cosmetics.LAYER.
   */
  const LAYER = { pants: 1, shoes: 2, shirt: 3, hands: 4, neck: 4, back: 5, wings: 6, face: 1, hat: 2, halo: 3 };
  /** The elytra lies on the back in the place of these three – so it is only on the figure when it is asked for (look.elytra), and they are not then. */
  const UNDER_ELYTRA = ['cape', 'wings', 'back'];
  const LAYER_STEP = 0.00012; // of the depth from the nearest to the furthest: a fiftieth of a pixel of the skin

  /* ───────────── the mod's models and pictures ───────────── */

  const asked = new Map();
  /** Loads a script of ours once. */
  function script(src) {
    if (!asked.has(src))
      asked.set(
        src,
        new Promise((resolve, reject) => {
          const s = document.createElement('script');
          s.src = src;
          s.onload = resolve;
          s.onerror = () => (asked.delete(src), reject(new Error(src)));
          document.head.append(s);
        }),
      );
    return asked.get(src);
  }
  /** The models and the small pictures – loaded when a figure is first wanted, never at the launcher's start. */
  const load = () => Promise.all([window.HS_FIGURE ? null : script(MODELS), window.HS_FIGURE_PICS ? null : script(PICS)]).then(() => window.HS_FIGURE);

  const keep = (map, key, value, most) => {
    map.delete(key);
    map.set(key, value);
    while (map.size > most) map.delete(map.keys().next().value);
    return value;
  };
  const picture = (src) =>
    new Promise((resolve, reject) => {
      const img = new Image();
      if (/^https?:/.test(src)) img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('picture'));
      img.src = src;
    });
  const canvasOf = (w, hh) => Object.assign(document.createElement('canvas'), { width: w, height: hh });
  /** A picture as pixels that WebGL may read: { canvas }. cut: only this part of it (in 64ths of its width). */
  function pixels(img, cut = null) {
    const k = img.naturalWidth / 64;
    const [w, hh] = cut ? [Math.round(cut.w * k), Math.round(cut.h * k)] : [img.naturalWidth, img.naturalHeight];
    const canvas = canvasOf(w, hh);
    const g = canvas.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingEnabled = false;
    g.drawImage(img, 0, 0);
    g.getImageData(0, 0, 1, 1); // throws when the picture may not be read
    return { canvas, smooth: w > 100 };
  }

  const pics = new Map();
  /** The picture of a cosmetic ('c/<file>'), an item skin ('i/<id>') or a cape ('cape/<id>', or its own `src`) – null when there is none. */
  function picOf(key, src = null) {
    if (pics.has(key)) return keep(pics, key, pics.get(key), 90);
    const asking = (async () => {
      let url = src;
      let cut = null;
      if (key.startsWith('cape/')) {
        const id = key.slice(5);
        if (!src) {
          await script(CAPE(id));
          url = window.HS_FIGURE_CAPES?.[id];
        } else cut = { w: 22, h: 17 }; // a cape in the game's own layout (Mojang's, one's own picture, a design, an item cape)
      } else {
        // (what a season gives is in a file of its own – loaded when something of it is worn or shown)
        const n = window.HS_FIGURE?.from?.[key];
        if (n) await script(SEASON(n));
        url = (n ? window.HS_FIGURE_SEASON?.[n] : window.HS_FIGURE_PICS)?.[key];
      }
      return url ? pixels(await picture(url), cut) : null;
    })().catch(() => null);
    keep(pics, key, asking, 90);
    asking.then((p) => p || pics.delete(key));
    return asking;
  }
  const painted = new Map();
  /** The same picture in a reforged colour (js/forgecolor.js) – the last few are kept. */
  function inColor(pic, key, color) {
    if (!color || !pic) return pic;
    const name = `${key}|${color}`;
    const kept = painted.get(name);
    if (kept?.of === pic) return keep(painted, name, kept, 24);
    const canvas = canvasOf(pic.canvas.width, pic.canvas.height);
    const g = canvas.getContext('2d', { willReadFrequently: true });
    const data = pic.canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
    FORGE.recolor(data.data, color);
    g.putImageData(data, 0, 0);
    return keep(painted, name, { canvas, of: pic, smooth: pic.smooth }, 24);
  }

  /* ───────────── skins ───────────── */

  const skins = new Map();
  /**
   * A skin as a 64 × 64 picture ready for the model: { canvas } – null when it cannot be used. An old 64 × 32 skin has
   * no left arm and leg of its own: they are the right ones mirrored. The first layer is never see-through (the game
   * ignores its transparency too).
   */
  function skinOf(src) {
    if (!src) return Promise.resolve(null);
    if (skins.has(src)) return keep(skins, src, skins.get(src), 12);
    const asking = picture(src)
      .then((img) => {
        const w = img.naturalWidth;
        const k = w / 64;
        const old = img.naturalHeight * 2 === w;
        if (!(k >= 1) || (!old && img.naturalHeight !== w)) return null;
        const canvas = canvasOf(w, w);
        const g = canvas.getContext('2d', { willReadFrequently: true });
        g.imageSmoothingEnabled = false;
        g.drawImage(img, 0, 0);
        if (old) {
          for (const [sx, sy, dx, dy] of [[0, 16, 16, 48], [40, 16, 32, 48]]) {
            for (const [x, y, ww, hh, tx, ty] of [[4, 0, 4, 4, 4, 0], [8, 0, 4, 4, 8, 0], [0, 4, 4, 12, 8, 4], [4, 4, 4, 12, 4, 4], [8, 4, 4, 12, 0, 4], [12, 4, 4, 12, 12, 4]]) {
              g.save();
              g.translate((dx + tx + ww) * k, (dy + ty) * k);
              g.scale(-1, 1);
              g.drawImage(img, (sx + x) * k, (sy + y) * k, ww * k, hh * k, 0, 0, ww * k, hh * k);
              g.restore();
            }
          }
        }
        for (const [x, y, ww, hh] of [[0, 0, 32, 16], [0, 16, 56, 16], [16, 48, 32, 16]]) {
          const part = g.getImageData(x * k, y * k, ww * k, hh * k);
          for (let i = 3; i < part.data.length; i += 4) part.data[i] = 255;
          g.putImageData(part, x * k, y * k);
        }
        return { canvas };
      })
      .catch(() => null);
    keep(skins, src, asking, 12);
    asking.then((s) => s || skins.delete(src));
    return asking;
  }

  /* ───────────── matrices (column by column, as WebGL and the game's JOML keep them) ───────────── */

  const M = {
    id: (m) => (m.fill(0), (m[0] = m[5] = m[10] = m[15] = 1), m),
    copy: (out, m) => (out.set(m), out),
    /** out = a · b */
    mul(out, a, b) {
      for (let c = 0; c < 4; c++) {
        const [x, y, z, w] = [b[c * 4], b[c * 4 + 1], b[c * 4 + 2], b[c * 4 + 3]];
        for (let r = 0; r < 4; r++) out[c * 4 + r] = a[r] * x + a[4 + r] * y + a[8 + r] * z + a[12 + r] * w;
      }
      return out;
    },
    move(m, x, y, z) {
      for (let r = 0; r < 4; r++) m[12 + r] += m[r] * x + m[4 + r] * y + m[8 + r] * z;
      return m;
    },
    /** m · Rz · Ry · Rx – the order the game's model parts turn in. */
    turn(m, rx, ry, rz) {
      if (!rx && !ry && !rz) return m;
      const [cx, sx, cy, sy, cz, sz] = [Math.cos(rx), Math.sin(rx), Math.cos(ry), Math.sin(ry), Math.cos(rz), Math.sin(rz)];
      const [r00, r10, r20] = [cz * cy, sz * cy, -sy];
      const [r01, r11, r21] = [cz * sy * sx - sz * cx, sz * sy * sx + cz * cx, cy * sx];
      const [r02, r12, r22] = [cz * sy * cx + sz * sx, sz * sy * cx - cz * sx, cy * cx];
      for (let r = 0; r < 4; r++) {
        const [a, b, c] = [m[r], m[4 + r], m[8 + r]];
        m[r] = a * r00 + b * r10 + c * r20;
        m[4 + r] = a * r01 + b * r11 + c * r21;
        m[8 + r] = a * r02 + b * r12 + c * r22;
      }
      return m;
    },
    size(m, kx, ky = kx, kz = kx) {
      for (let r = 0; r < 4; r++) {
        m[r] *= kx;
        m[4 + r] *= ky;
        m[8 + r] *= kz;
      }
      return m;
    },
  };
  const at = (m, x, y, z) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];

  /* ───────────── cosmetics.json → sides (core/Cosmetics.java parse / box) ───────────── */

  /** Numbers per corner of a prepared side: place (3), picture (2, 0–1), the side's direction (3). */
  const RAW = 8;
  /** Turns a point like the game's model parts: x first, then y, then z. */
  function spun(x, y, z, rx, ry, rz) {
    const y1 = y * Math.cos(rx) - z * Math.sin(rx);
    const z1 = y * Math.sin(rx) + z * Math.cos(rx);
    const x2 = x * Math.cos(ry) + z1 * Math.sin(ry);
    const z2 = -x * Math.sin(ry) + z1 * Math.cos(ry);
    return [x2 * Math.cos(rz) - y1 * Math.sin(rz), x2 * Math.sin(rz) + y1 * Math.cos(rz), z2];
  }
  /** The sides of one box – Minecraft's own unfolding, sides without an area left out: [[4 × (x, y, z, u, v)], direction]. */
  function boxSides([ox, oy, oz], [w, hh, d], [u, v], grow, mirror) {
    let [x0, x1] = [ox - grow, ox + w + grow];
    const [y0, z0, y1, z1] = [oy - grow, oz - grow, oy + hh + grow, oz + d + grow];
    if (mirror) [x0, x1] = [x1, x0];
    const c = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
    const [j, k, l, m, n, o, p, q, r] = [u, u + d, u + d + w, u + d + w + w, u + d + w + d, u + d + w + d + w, v, v + d, v + d + hh];
    const out = [];
    const side = (corners, u1, v1, u2, v2, dir) => {
      const uv = [[u2, v1], [u1, v1], [u1, v2], [u2, v2]];
      const pts = [0, 1, 2, 3].map((i) => {
        const s = mirror ? 3 - i : i;
        return [...c[corners[s]], ...uv[s]];
      });
      out.push([pts, mirror ? [-dir[0], dir[1], dir[2]] : dir]);
    };
    if (w * d > 0) side([5, 4, 0, 1], k, p, l, q, [0, -1, 0]), side([2, 3, 7, 6], l, q, m, p, [0, 1, 0]);
    if (d * hh > 0) side([0, 4, 7, 3], j, q, k, r, [-1, 0, 0]);
    if (w * hh > 0) side([1, 0, 3, 2], k, q, l, r, [0, 0, -1]);
    if (d * hh > 0) side([5, 1, 2, 6], l, q, n, r, [1, 0, 0]);
    if (w * hh > 0) side([4, 5, 6, 7], n, q, o, r, [0, 0, 1]);
    return out;
  }
  /** Packs sides into numbers, turned and sized the way a part is; ku, kv: skin units of the picture → 0–1. */
  function pack(sides, { rot = [0, 0, 0], scale = 1, ku = 1, kv = 1 } = {}) {
    const out = new Float32Array(sides.length * 4 * RAW);
    const [rx, ry, rz] = rot.map((a) => a * DEG);
    let i = 0;
    for (const [pts, dir] of sides) {
      const n = spun(...dir, rx, ry, rz);
      // a hair inside the side's own pixels, so its neighbour on the picture never bleeds in at an edge
      const cu = (pts[0][3] + pts[2][3]) / 2;
      const cv = (pts[0][4] + pts[2][4]) / 2;
      for (const [x, y, z, u, v] of pts) {
        out.set(spun(x * scale, y * scale, z * scale, rx, ry, rz), i);
        out[i + 3] = (u + Math.sign(cu - u) * 0.015) * ku;
        out[i + 4] = (v + Math.sign(cv - v) * 0.015) * kv;
        out.set(n, i + 5);
        i += RAW;
      }
    }
    return out;
  }

  const WING = { rest: 24, spread: 8, idle: 5, beat: 26, tempo: 1, lag: 0.55, curl: 1.2, lift: 0.5, shape: 0, shiver: 0, tuck: 26 };
  const builtItems = new Map();
  /** How far a halo goes up over a hat (Cosmetics.haloLift) – one that stands behind the head like a sun stays where it is. */
  const haloLift = (hat, halo) => (hat && halo && halo.bottom <= -4 ? Math.min(0, hat.top - 1.5 - halo.bottom) : 0);
  /** A cosmetic ready to be moved and drawn: { id, slot, file, frames, fps, parts, walks, hover, gait, wing, top, bottom } – null when unknown. */
  function itemOf(slot, id) {
    const key = `${slot}/${id}`;
    if (builtItems.has(key)) return builtItems.get(key);
    const raw = window.HS_FIGURE?.items?.[key];
    if (!raw) return null;
    const [ku, kv] = [raw.d / raw.t[0], raw.d / raw.t[1]];
    const parts = raw.p.map((p) => ({
      bone: p.b, x: p.o[0], y: p.o[1], z: p.o[2], anim: p.a ?? '', on: p.u ?? -1, phase: p.f ?? 0, rate: p.v ?? 1, glow: p.l !== undefined ? Boolean(p.l) : Boolean(raw.l), clear: Boolean(p.c), arms: p.w ?? '',
      quads: pack(p.x.flatMap((b) => boxSides(b.slice(0, 3), b.slice(3, 6), b.slice(6, 8), b[8] ?? 0, Boolean(b[9]))), { rot: p.r, scale: p.s, ku, kv }),
    }));
    let [top, bottom] = [Infinity, -Infinity];
    for (const p of parts) {
      if (['orbit', 'glint', 'glow', 'flicker', 'blink', 'shimmer'].includes(p.anim)) continue; // (they come and go)
      for (let i = 1; i < p.quads.length; i += RAW) {
        top = Math.min(top, p.y + p.quads[i]);
        bottom = Math.max(bottom, p.y + p.quads[i]);
      }
    }
    const item = { id, slot, file: raw.f ?? id, frames: raw.n ?? 1, fps: raw.fps ?? 10, parts, walks: Boolean(raw.m), hover: raw.h ?? 1.5, gait: raw.g ?? 'trot', wing: { ...WING, ...raw.w }, top: Number.isFinite(top) ? top : 0, bottom: Number.isFinite(bottom) ? bottom : 0 };
    builtItems.set(key, item);
    return item;
  }
  /** How a part is drawn: 'solid' cut out and lit; 'lit' at its full colour and see-through; 'soft' only light laid over; 'clear' see-through but lit. */
  const wayOf = (p) => (p.clear ? 'clear' : !p.glow ? 'solid' : ['glow', 'glint', 'pulse'].includes(p.anim) ? 'soft' : 'lit');

  /* ───────────── how things move (core/Cosmetics.java animate / animatePet) ───────────── */

  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
  function wave(phase, shape) {
    if (shape === 1) return Math.sin(phase + 0.55 * Math.sin(phase));
    if (shape === 2) {
      const rest = clamp(0.4 + 1.5 * Math.sin(phase / 3.5));
      return Math.sin(phase) * rest + 0.6 * (1 - rest);
    }
    return Math.sin(phase);
  }
  const bob = (t) => Math.sin((t * TAU) / 64) * 0.7;
  /** out: dx, dy, dz (pixels), rx, ry, rz, size, how solid. t: ticks. m: { flight (how far they beat), open (how far wings are spread), beat, swingX, swingZ }. */
  function animate(item, p, m, t, out) {
    out[0] = out[1] = out[2] = out[3] = out[4] = out[5] = 0;
    out[6] = out[7] = 1;
    switch (p.anim) {
      case 'elytraL': case 'elytraR': {
        // folded on the back as in the game, then slowly spread, so that both can be seen
        const s = p.anim === 'elytraL' ? 1 : -1;
        const w = 0.5 - 0.5 * Math.cos((t * TAU) / 130 + 0.9);
        out[3] = 0.262 + 0.1 * w;
        out[4] = s * 0.09 * w;
        out[5] = -s * (0.262 + 0.82 * w * w * (3 - 2 * w));
        return;
      }
      case 'flapL': case 'flapR': case 'foldL': case 'foldR': {
        const w = item.wing;
        const left = p.anim.endsWith('L');
        const root = p.anim.startsWith('flap');
        const sign = left ? 1 : -1;
        const f = m.flight;
        const seg = root ? 0 : Math.max(1, p.phase);
        const phase = m.beat * w.tempo;
        const amp = lerp(w.idle, w.beat, f);
        const here = wave(phase - w.lag * seg, w.shape);
        const lift = wave(phase - w.lag * seg - 0.7, w.shape);
        const shiver = w.shiver ? w.shiver * Math.sin(t * 1.7 + seg * 2.3 + (left ? 0 : 1.9)) * (0.5 + 0.5 * Math.sin(t * 0.23 + seg)) : 0;
        if (root) {
          const sweep = Math.max(lerp(w.rest, w.spread, m.open), amp - 3);
          out[4] = -(sweep - amp * here + shiver) * sign * DEG;
          out[5] = -(7 + 5 * f + w.lift * amp * lift) * sign * DEG;
        } else {
          const before = wave(phase - w.lag * (seg - 1), w.shape);
          const liftBefore = wave(phase - w.lag * (seg - 1) - 0.7, w.shape);
          out[4] = -(lerp(7, 2, m.open) - w.curl * amp * (here - before) + shiver) * sign * DEG;
          out[5] = -(0.5 * w.curl * w.lift * amp * (lift - liftBefore)) * sign * DEG;
        }
        break;
      }
      case 'bob':
        out[1] = bob(t);
        if (p.rate !== 1 || p.phase !== 0) {
          out[4] = ((t * TAU) / 220) * p.rate + p.phase;
          out[3] = Math.sin((t * TAU) / 97) * 0.035;
          out[5] = Math.cos((t * TAU) / 131) * 0.035;
        }
        break;
      case 'glow': {
        const breath = Math.sin((t * TAU) / 46 + p.phase);
        out[1] = bob(t);
        out[6] = 1 + 0.07 * breath;
        out[7] = 0.8 + 0.2 * breath;
        break;
      }
      case 'orbit': {
        const round = ((t * TAU) / 110) * p.rate + p.phase;
        const far = Math.hypot(p.x, p.z);
        out[0] = Math.sin(round) * far - p.x;
        out[2] = Math.cos(round) * far - p.z;
        out[1] = bob(t) + Math.sin((t * TAU) / 37 + p.phase * 2) * 0.9;
        out[4] = round;
        const twinkle = Math.sin((t * TAU) / 17 + p.phase * 3);
        out[6] = 0.75 + 0.35 * twinkle;
        out[7] = 0.7 + 0.3 * twinkle;
        break;
      }
      case 'dangle':
        out[3] = (m.swingX + 0.05 * Math.sin(t * 0.071 + p.phase)) * p.rate;
        out[5] = (m.swingZ + 0.04 * Math.sin(t * 0.053 + p.phase + 1)) * p.rate;
        break;
      case 'twitch': {
        const u = (t + p.phase * 37) % (83 * p.rate);
        const flick = u < 9 ? Math.sin((u / 9) * TAU) * (1 - u / 9) : 0;
        out[5] = flick * 0.3 * (p.phase % 2 === 0 ? 1 : -1);
        out[3] = Math.abs(flick) * 0.12 + m.swingX * 0.3;
        break;
      }
      default:
        shared(p, t, out);
    }
  }
  function shared(p, t, out) {
    switch (p.anim) {
      case 'spin':
        out[4] = ((t * TAU) / 220) * p.rate + p.phase;
        return true;
      case 'float':
        out[1] = Math.sin((t * TAU) / 71 + p.phase) * 1.3 * p.rate;
        out[5] = Math.sin((t * TAU) / 113 + p.phase * 1.7) * 0.07 * p.rate;
        out[3] = Math.cos((t * TAU) / 97 + p.phase) * 0.05 * p.rate;
        return true;
      case 'shimmer': {
        const breath = Math.sin((t * TAU) / 52 + p.phase);
        out[6] = 1 + 0.025 * breath;
        out[7] = 0.62 + 0.3 * breath * p.rate;
        out[4] = ((t * TAU) / 400) * p.rate;
        return true;
      }
      case 'rotor':
        out[4] = t * 1.9 * p.rate + p.phase;
        return true;
      case 'turn':
        out[5] = ((t * TAU) / 110) * p.rate + p.phase;
        return true;
      case 'roll':
        out[3] = ((t * TAU) / 110) * p.rate + p.phase;
        return true;
      case 'sway':
        out[4] = Math.sin(((t * TAU) / 24) * p.rate + p.phase) * 0.45;
        return true;
      case 'flicker': {
        const n = Math.sin(t * 0.9 + p.phase) * 0.5 + Math.sin(t * 1.63 + p.phase * 1.7) * 0.3 + Math.sin(t * 2.71 + p.phase * 0.6) * 0.2;
        out[6] = 0.85 + 0.3 * n;
        out[7] = clamp(0.8 + 0.35 * n, 0.35);
        return true;
      }
      case 'pulse':
        out[7] = 0.45 + 0.55 * Math.exp((-3.5 * ((t + p.phase) % 10)) / 10);
        return true;
      case 'glint': {
        const g = Math.sin((t * TAU) / (64 * p.rate) + p.phase);
        const k = g < 0.84 ? 0 : (g - 0.84) / 0.16;
        out[6] = 0.3 + 0.9 * k;
        out[7] = k;
        out[5] = t * 0.12;
        return true;
      }
      default:
        return false;
    }
  }
  /** A pet waiting beside its player: it breathes, looks round, wags, blinks (the game's own moves, standing still). */
  function animatePet(item, p, t, out) {
    out[0] = out[1] = out[2] = out[3] = out[4] = out[5] = 0;
    out[6] = out[7] = 1;
    if (shared(p, t, out)) return;
    const on = p.on >= 0 ? item.parts[p.on] : null;
    const sign = p.anim.endsWith('L') ? 1 : -1;
    const lookYaw = 0.42 * Math.sin((t * TAU) / 150) + 0.16 * Math.sin((t * TAU) / 41);
    const lookPitch = 0.13 * Math.sin((t * TAU) / 97);
    const flap = t * 0.42;
    switch (p.anim) {
      case 'blink': {
        const u = (t + p.phase) % 97;
        const w = (t + p.phase) % 233;
        out[7] = u < 3 || (w > 120 && w < 123) || (w > 127 && w < 129.5) ? 1 : 0;
        break;
      }
      case 'ear': {
        const u = (t + p.phase * 41) % (109 * p.rate);
        const flick = u < 8 ? Math.sin((u / 8) * TAU) * (1 - u / 8) : 0;
        out[5] = flick * 0.38 * (p.phase % 2 === 0 ? 1 : -1);
        out[3] = Math.abs(flick) * 0.1;
        break;
      }
      case 'wisp':
        out[3] = Math.sin((t * TAU) / 34 + p.phase) * 0.22 * p.rate;
        out[5] = Math.sin((t * TAU) / 47 + p.phase * 1.7) * 0.16 * p.rate;
        break;
      case 'tail': {
        const period = item.walks ? 22 : 32;
        if (on?.anim === 'tail') {
          out[4] = Math.sin(((t - 3.2) * TAU) / period) * 0.26;
          out[3] = 0.1 * Math.sin(((t - 3.2) * TAU) / (period * 2));
        } else if (item.walks) out[4] = Math.sin((t * TAU) / period) * (item.gait === 'trot' ? 0.2 : 0.3);
        else out[4] = Math.sin((t * TAU) / period) * 0.28;
        break;
      }
      case 'beatL': case 'beatR':
        if (item.gait === 'waddle') {
          const u = (t + (sign > 0 ? 0 : 7)) % 140;
          out[5] = -(0.1 + 0.7 * (u < 16 ? Math.abs(Math.sin((u / 16) * Math.PI * 3)) * (1 - u / 16) : 0)) * sign;
        } else if (on && /^beat/.test(on.anim)) out[5] = (6 + 20 * (Math.sin(flap - 0.9) - Math.sin(flap))) * -sign * DEG;
        else {
          out[4] = -18 * sign * DEG;
          out[5] = (12 + 24 * Math.sin(flap)) * -sign * DEG;
        }
        break;
      case 'buzzL': case 'buzzR':
        out[5] = (14 + 22 * Math.sin((t * TAU) / 2.6)) * -sign * DEG;
        break;
      case 'legFL': case 'legFR': case 'legBL': case 'legBR':
        if (!item.walks) out[3] = Math.sin(t * 0.11 + (p.anim[3] === 'F' ? 0 : 1.3)) * 0.08;
        break;
      case 'head':
        if (item.gait === 'hop') out[1] = Math.sin((t * TAU) / 33 + 1) * 0.13;
        else {
          out[3] = lookPitch;
          out[4] = lookYaw;
        }
        break;
      case 'body':
        if (item.walks) {
          if (item.gait === 'waddle') out[5] = Math.sin((t * TAU) / 90) * 0.02;
          else if (item.gait === 'hop') {
            out[6] = 1 + Math.sin((t * TAU) / 33) * 0.025;
            out[4] = lookYaw * 0.6;
          } else out[1] = Math.sin(t * 0.09) * 0.05;
        } else {
          out[1] = Math.sin((t * TAU) / 46) * 0.56;
          if (item.id === 'ghost') {
            out[5] = Math.sin((t * TAU) / 70) * 0.09;
            out[4] = lookYaw;
            out[3] = lookPitch;
          } else if (item.id === 'minihammer') {
            out[5] = Math.sin((t * TAU) / 58) * 0.14;
            out[4] = lookYaw;
            out[3] = lookPitch;
          } else if (item.id === 'bee') {
            out[5] = Math.sin((t * TAU) / 17) * 0.07;
            out[1] += Math.sin((t * TAU) / 9) * 0.19;
          } else if (item.gait === 'hover') {
            out[5] = Math.sin((t * TAU) / 83) * 0.07;
            out[4] = lookYaw;
            out[3] = lookPitch * 0.6;
          } else if (item.gait === 'flutter') {
            out[1] += -Math.sin(flap) * 0.35;
            out[5] = Math.sin((t * TAU) / 29) * 0.05;
          }
        }
        break;
      default:
    }
  }
  const scratch = new Float32Array(8);
  /** The matrix of part i of a thing on its bone at this moment (its pivot and movement on top of the part it hangs on); false: not there now. */
  function partMatrix(item, i, move, lift, out) {
    const p = item.parts[i];
    let [px, py, pz] = [p.x, p.y + lift, p.z];
    if (p.on >= 0 && p.on < i) {
      if (!partMatrix(item, p.on, move, lift, out)) return false;
      const q = item.parts[p.on];
      px -= q.x;
      py -= q.y + lift;
      pz -= q.z;
    } else M.id(out);
    move(item, p, scratch);
    if (scratch[7] <= 0.004 || scratch[6] <= 0.004) return false;
    M.move(out, px + scratch[0], py + scratch[1], pz + scratch[2]);
    M.turn(out, scratch[3], scratch[4], scratch[5]);
    if (scratch[6] !== 1) M.size(out, scratch[6]);
    return true;
  }

  /* ───────────── the player model and its poses ───────────── */

  const JOINTS = { head: [0, 0, 0], body: [0, 0, 0], rightArm: [-5, 2, 0], leftArm: [5, 2, 0], rightLeg: [-1.9, 12, 0], leftLeg: [1.9, 12, 0], root: [0, 0, 0] };
  const BONES = Object.keys(JOINTS);
  const playerParts = new Map();
  /** The skin's boxes on their bones, both layers (the second a little bigger). */
  function playerOf(slim) {
    const key = slim ? 'slim' : 'classic';
    if (playerParts.has(key)) return playerParts.get(key);
    const wide = slim ? 3 : 4;
    const parts = [
      ['head', [-4, -8, -4], [8, 8, 8], [0, 0], [32, 0], 0.5],
      ['body', [-4, 0, -2], [8, 12, 4], [16, 16], [16, 32], 0.25],
      ['rightArm', [slim ? -2 : -3, -2, -2], [wide, 12, 4], [40, 16], [40, 32], 0.25],
      ['leftArm', [-1, -2, -2], [wide, 12, 4], [32, 48], [48, 48], 0.25],
      ['rightLeg', [-2, 0, -2], [4, 12, 4], [0, 16], [0, 32], 0.25],
      ['leftLeg', [-2, 0, -2], [4, 12, 4], [16, 48], [0, 48], 0.25],
    ].flatMap(([bone, from, size, uv, over, grow]) => [
      { bone, quads: pack(boxSides(from, size, uv, 0, false), { ku: 1 / 64, kv: 1 / 64 }) },
      { bone, quads: pack(boxSides(from, size, over, grow, false), { ku: 1 / 64, kv: 1 / 64 }), over: true },
    ]);
    playerParts.set(key, parts);
    return parts;
  }

  /**
   * The ways the figure stands; every joint in radians, moved a little by the breath (b: slow −1…1). raised: the hand
   * with the item is over the head. An arm that holds something is stretched forward: what stands up from the fist is then in
   * front of the arm and never cuts through it (HOLD).
   */
  const POSES = {
    /** Easy, the item at one's side, pointing up. */
    stand: (b, s) => ({ head: [0.02 + b * 0.012, 0, 0], body: [0, 0, 0], rightArm: s.bow ? [-0.72 + b * 0.02, 0, 0.5 + b * 0.02] : s.item ? [-0.86 + b * 0.02, 0, 0.16 + b * 0.02] : [b * 0.03, 0.1, 0.1 + b * 0.03], leftArm: [s.shield ? -0.42 : -b * 0.03, 0, -0.1 - b * 0.03], rightLeg: [0, 0.03, 0.02], leftLeg: [0, -0.03, -0.02] }),
    /** On the podium: the item raised high (a trident is long enough as it is, a bow is held out). */
    hero: (b, s) => ({ head: [-0.06 + b * 0.015, 0.04, 0], body: [0, 0, 0], rightArm: s.bow ? [-0.5 + b * 0.02, 0, 0.95 + b * 0.02] : s.trident ? [-0.86 + b * 0.02, 0, 0.34 + b * 0.02] : s.item ? [-2.86 + b * 0.03, 0.1, -0.3] : [-0.1, 0, 0.32 + b * 0.03], leftArm: [0.1, 0, -0.34 - b * 0.03], rightLeg: [-0.05, 0.08, 0.05], leftLeg: [0.05, -0.1, -0.06], raised: Boolean(s.item && !s.bow && !s.trident) }),
    /** Arms a little open: clothes, gloves and what is on the back show. */
    show: (b, s) => ({ head: [0.01 + b * 0.012, 0, 0], body: [0, 0, 0], rightArm: s.bow ? [-0.72 + b * 0.02, 0, 0.54 + b * 0.02] : s.item ? [-0.86 + b * 0.02, 0, 0.24 + b * 0.02] : [0.02, 0.05, 0.26 + b * 0.04], leftArm: [s.shield ? -0.42 : -0.02, -0.05, -0.26 - b * 0.04], rightLeg: [0, 0.05, 0.05], leftLeg: [0, -0.05, -0.05] }),
    /** A step forward, for Graj. */
    walk: (b, s) => ({ head: [0, 0, 0], body: [0.02, 0, 0], rightArm: s.bow ? [-0.76 + b * 0.02, 0, 0.46] : s.item ? [-0.9 + b * 0.02, 0, 0.14] : [0.35, 0, 0.08], leftArm: [-0.35, 0, -0.08], rightLeg: [-0.35, 0, 0], leftLeg: [0.35, 0, 0] }),
  };
  /**
   * How each item lies in the fist – in the figure's own space, not the arm's, so its side always shows to us:
   * low, high: with the hand in front and with the hand over the head – the point of the item the fist closes round (1/16
   * of a block, y up), then [turn in its own plane (a sword's blade points up and out), turn round the upright, tilt back].
   */
  const HOLD = {
    sword: { low: [[3.4, 3.4], [0.36, 0.34, 0.12]], high: [[2.3, 2.3], [0.5, 0.28, 0.1]] },
    pickaxe: { low: [[3.6, 3.6], [0.24, 0.34, 0.12]], high: [[2.2, 2.2], [0.6, 0.28, 0.1]] },
    axe: { low: [[3.6, 3.6], [0.2, 0.34, 0.12]], high: [[2.2, 2.2], [0.5, 0.28, 0.1]] },
    bow: { low: [[5.1, 10.9], [-0.7, Math.PI - 0.36, 0.1]] }, // (the string towards the archer)
    trident: { low: [[0, -4, 0], [-0.14, 0.5, 0.06]] },
    rod: { low: [[3.4, 3.4], [0.3, 0.34, 0.12]], high: [[2.3, 2.3], [0.5, 0.28, 0.1]] },
  };
  /** The item alone, up close (mount near): turned in its own plane so that the engraved words lie nearly level – and which way round. */
  const CLOSE = { sword: -0.68, pickaxe: -0.68, axe: -0.68, bow: -0.68, trident: 1.66, rod: -0.68, shield: 0 };

  /* ───────────── the item in the hand ───────────── */

  const builtSkins = new Map();
  /** A 16 × 16 picture as a thing one pixel thick: both sides and every edge between a full and an empty pixel. */
  function extrude(canvas, frames) {
    const w = canvas.width;
    const hh = Math.round(canvas.height / frames);
    const data = canvas.getContext('2d').getImageData(0, 0, w, hh).data;
    const full = (x, y) => x >= 0 && y >= 0 && x < w && y < hh && data[(y * w + x) * 4 + 3] > 25;
    const k = 16 / w;
    const sides = [];
    const push = (pts, dir) => sides.push([pts, dir]);
    // place: x to the right, y up, z towards us at 8.5 – as an item model of the game
    const X = (x) => x * k;
    const Y = (y) => 16 - y * k;
    push([[16, 16, 8.5, w, 0], [0, 16, 8.5, 0, 0], [0, 0, 8.5, 0, hh], [16, 0, 8.5, w, hh]], [0, 0, 1]);
    push([[0, 16, 7.5, 0, 0], [16, 16, 7.5, w, 0], [16, 0, 7.5, w, hh], [0, 0, 7.5, 0, hh]], [0, 0, -1]);
    const run = (rows, cols, edge, make) => {
      for (let a = 0; a < rows; a++) {
        let from = -1;
        for (let b = 0; b <= cols; b++) {
          const on = b < cols && edge(a, b);
          if (on && from < 0) from = b;
          if (!on && from >= 0) {
            make(a, from, b);
            from = -1;
          }
        }
      }
    };
    run(hh, w, (y, x) => full(x, y) && !full(x, y - 1), (y, a, b) => push([[X(b), Y(y), 7.5, b, y + 0.5], [X(a), Y(y), 7.5, a, y + 0.5], [X(a), Y(y), 8.5, a, y + 0.5], [X(b), Y(y), 8.5, b, y + 0.5]], [0, 1, 0]));
    run(hh, w, (y, x) => full(x, y) && !full(x, y + 1), (y, a, b) => push([[X(a), Y(y + 1), 7.5, a, y + 0.5], [X(b), Y(y + 1), 7.5, b, y + 0.5], [X(b), Y(y + 1), 8.5, b, y + 0.5], [X(a), Y(y + 1), 8.5, a, y + 0.5]], [0, -1, 0]));
    run(w, hh, (x, y) => full(x, y) && !full(x - 1, y), (x, a, b) => push([[X(x), Y(a), 7.5, x + 0.5, a], [X(x), Y(a), 8.5, x + 0.5, a], [X(x), Y(b), 8.5, x + 0.5, b], [X(x), Y(b), 7.5, x + 0.5, b]], [-1, 0, 0]));
    run(w, hh, (x, y) => full(x, y) && !full(x + 1, y), (x, a, b) => push([[X(x + 1), Y(a), 8.5, x + 0.5, a], [X(x + 1), Y(a), 7.5, x + 0.5, a], [X(x + 1), Y(b), 7.5, x + 0.5, b], [X(x + 1), Y(b), 8.5, x + 0.5, b]], [1, 0, 0]));
    return pack(sides, { ku: 1 / w, kv: 1 / (hh * frames) });
  }
  /** The boxes of a 3D item model (a shield, a trident) by picture and light: [{ quads, glow, lit }]. */
  function modelSides(model, frames) {
    const groups = new Map();
    for (const b of model.boxes) {
      const [x0, y0, z0] = b.f;
      const [x1, y1, z1] = b.t;
      const FACE = {
        n: [[[x1, y1, z0], [x0, y1, z0], [x0, y0, z0], [x1, y0, z0]], [0, 0, -1]],
        s: [[[x0, y1, z1], [x1, y1, z1], [x1, y0, z1], [x0, y0, z1]], [0, 0, 1]],
        w: [[[x0, y1, z0], [x0, y1, z1], [x0, y0, z1], [x0, y0, z0]], [-1, 0, 0]],
        e: [[[x1, y1, z1], [x1, y1, z0], [x1, y0, z0], [x1, y0, z1]], [1, 0, 0]],
        u: [[[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [0, 1, 0]],
        d: [[[x0, y0, z1], [x1, y0, z1], [x1, y0, z0], [x0, y0, z0]], [0, -1, 0]],
      };
      for (const [side, [u1, v1, u2, v2, glow]] of Object.entries(b.u)) {
        const [pts, dir] = FACE[side];
        const uv = [[u1, v1], [u2, v1], [u2, v2], [u1, v2]];
        const turnBox = (p) => {
          if (!b.r) return p;
          const [axis, angle, ox, oy, oz] = b.r;
          const q = spun(p[0] - ox, p[1] - oy, p[2] - oz, axis === 'x' ? angle * DEG : 0, axis === 'y' ? angle * DEG : 0, axis === 'z' ? angle * DEG : 0);
          return [q[0] + ox, q[1] + oy, q[2] + oz];
        };
        const n = b.r ? turnBox([dir[0] + b.r[2], dir[1] + b.r[3], dir[2] + b.r[4]]).map((v, i) => v - b.r[2 + i]) : dir;
        const key = `${glow ? 'glow' : 'main'}|${b.l ? 1 : 0}`;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push([pts.map((p, i) => [...turnBox(p), ...uv[i]]), n]);
      }
    }
    return [...groups].map(([key, sides]) => ({ glow: key.startsWith('glow'), lit: key.endsWith('1'), quads: pack(sides, { ku: 1 / 16, kv: 1 / (16 * frames) }) }));
  }
  /** An item skin ready to draw: { id, slot, frames, ms, parts, model, glowPic } – null when unknown. */
  async function skinItem(id) {
    if (builtSkins.has(id)) return builtSkins.get(id);
    const raw = window.HS_FIGURE?.skins?.[id];
    const pic = raw && (await picOf(`i/${id}`));
    if (!pic) return null;
    const frames = raw.n ?? 1;
    const item = { id, slot: raw.slot, frames, ms: raw.ms ?? 100, model: raw.model ?? null, glowPic: raw.glow ? await picOf(`i/${id}_glow`) : null, parts: raw.model ? modelSides(raw.model, frames) : [{ glow: false, lit: false, quads: extrude(pic.canvas, frames) }] };
    builtSkins.set(id, item);
    return item;
  }

  /* ───────────── specks, trails, engraving ───────────── */

  /** Small pictures of one or two shades each, 8 × 8, drawn big and sharp like the game's particles (the trails are made of them). */
  const SPRITES = {
    sparks: ['...1....', '...1....', '..121...', '1122211.', '..121...', '...1....', '...1....', '........'],
    snow: ['...1....', '.1.1.1..', '..121...', '1122211.', '..121...', '.1.1.1..', '...1....', '........'],
    hearts: ['........', '.11.11..', '1221221.', '1222221.', '.12221..', '..121...', '...1....', '........'],
    stars: ['...1....', '..121...', '1112111.', '.12221..', '.12121..', '.1...1..', '........', '........'],
    bubbles: ['..111...', '.1...1..', '1.22..1.', '1.2...1.', '1.....1.', '.1...1..', '..111...', '........'],
    leaves: ['.....11.', '...1221.', '..12221.', '.122121.', '.12121..', '.1211...', '.21.....', '2.......'],
    notes: ['...111..', '...1..1.', '...1..1.', '...1....', '.111....', '1221....', '1221....', '.11.....'],
    embers: ['........', '..11....', '.1221...', '.1221...', '..11....', '........', '........', '........'],
    flame: ['...1....', '..11....', '..121...', '.1221.1.', '.122211.', '.122221.', '..1221..', '...11...'],
    dot: ['........', '..111...', '.12221..', '.12221..', '.12221..', '..111...', '........', '........'],
    glyph: ['.1111...', '.1..1...', '.1..11..', '.1111...', '...1....', '.1.1.1..', '..111...', '........'],
    petal: ['...11...', '..1221..', '.12221..', '.1221...', '..11....', '........', '........', '........'],
  };
  /**
   * The shapes a reforged thing gives off („Przekuwanie”), drawn with soft edges: they turn while they fly, and a small
   * pixel picture that is turned falls into dots. White; what is a little darker takes the colour a little deeper. 32 × 32.
   */
  const SHAPES = {
    sparks(g) {
      g.beginPath();
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        g[i ? 'lineTo' : 'moveTo'](16 + Math.cos(a) * 15, 16 + Math.sin(a) * 15);
        g.quadraticCurveTo(16 + Math.cos(a + 0.4) * 3.2, 16 + Math.sin(a + 0.4) * 3.2, 16 + Math.cos(a + Math.PI / 4) * 4.2, 16 + Math.sin(a + Math.PI / 4) * 4.2);
        g.quadraticCurveTo(16 + Math.cos(a + 1.17) * 3.2, 16 + Math.sin(a + 1.17) * 3.2, 16 + Math.cos(a + Math.PI / 2) * 15, 16 + Math.sin(a + Math.PI / 2) * 15);
      }
      g.fill();
    },
    stars(g) {
      g.lineJoin = 'round';
      g.lineWidth = 3;
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const [r, a] = [i % 2 ? 5.6 : 12.4, (i * Math.PI) / 5 - Math.PI / 2];
        g.lineTo(16 + Math.cos(a) * r, 16.8 + Math.sin(a) * r);
      }
      g.closePath();
      g.fill();
      g.stroke();
    },
    snow(g) {
      g.lineCap = 'round';
      g.lineWidth = 2.6;
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        const P = (r, turn = 0, from = 0) => [16 + Math.cos(a) * from + Math.cos(a + turn) * r, 16 + Math.sin(a) * from + Math.sin(a + turn) * r];
        g.beginPath();
        g.moveTo(16, 16);
        g.lineTo(...P(13));
        for (const t of [0.95, -0.95]) (g.moveTo(...P(0, 0, 7.4)), g.lineTo(...P(4.4, t, 7.4)));
        g.stroke();
      }
    },
    hearts(g, shade) {
      g.fillStyle = shade(0.86);
      g.beginPath();
      g.moveTo(16, 28.5);
      g.bezierCurveTo(3, 19, 1.5, 12, 4.5, 7.5);
      g.bezierCurveTo(8, 2.5, 14, 4, 16, 9.5);
      g.bezierCurveTo(18, 4, 24, 2.5, 27.5, 7.5);
      g.bezierCurveTo(30.5, 12, 29, 19, 16, 28.5);
      g.fill();
      g.fillStyle = shade(1);
      g.beginPath();
      g.ellipse(9.6, 10.4, 3.3, 2.5, -0.7, 0, TAU);
      g.fill();
    },
    bubbles(g) {
      g.lineWidth = 2.4;
      g.beginPath();
      g.arc(16, 16, 12.6, 0, TAU);
      g.stroke();
      g.globalAlpha = 0.2;
      g.fill();
      g.globalAlpha = 1;
      g.lineCap = 'round';
      g.beginPath();
      g.arc(16, 16, 8, Math.PI * 1.08, Math.PI * 1.42);
      g.stroke();
    },
    leaves(g, shade) {
      g.fillStyle = shade(0.8);
      g.beginPath();
      g.moveTo(29, 3);
      g.bezierCurveTo(12, 3.5, 4, 12, 7, 25);
      g.bezierCurveTo(20, 28, 28.5, 20, 29, 3);
      g.fill();
      g.strokeStyle = shade(1);
      g.lineCap = 'round';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(3, 29);
      g.quadraticCurveTo(12, 19, 24, 8);
      for (const [x, y, dx, dy] of [[11, 20.6, 0.4, -6.2], [11, 20.6, 6.2, -0.4], [16.4, 15.2, 0.4, -5.4], [16.4, 15.2, 5.4, -0.4]]) (g.moveTo(x, y), g.lineTo(x + dx, y + dy));
      g.stroke();
    },
    notes(g) {
      g.beginPath();
      g.ellipse(10.5, 25, 6.4, 4.8, -0.35, 0, TAU);
      g.fill();
      g.fillRect(14.2, 4, 2.8, 21);
      g.beginPath();
      g.moveTo(17, 3);
      g.bezierCurveTo(18, 10, 27, 10, 25.5, 19);
      g.bezierCurveTo(24.5, 13.5, 20, 13, 17, 12);
      g.fill();
    },
    embers(g) {
      const glow = g.createRadialGradient(16, 16, 0, 16, 16, 13);
      glow.addColorStop(0, '#fff');
      glow.addColorStop(0.45, '#fff');
      glow.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = glow;
      g.fillRect(0, 0, 32, 32);
    },
    petals(g, shade) {
      g.fillStyle = shade(0.86);
      g.beginPath();
      g.moveTo(16, 30);
      g.bezierCurveTo(2, 22, 5, 5, 13, 3);
      g.lineTo(16, 7);
      g.lineTo(19, 3);
      g.bezierCurveTo(27, 5, 30, 22, 16, 30);
      g.fill();
      g.strokeStyle = shade(1);
      g.lineWidth = 1.8;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(16, 27);
      g.quadraticCurveTo(14, 18, 16, 10);
      g.stroke();
    },
    bolts(g) {
      g.lineJoin = 'round';
      g.lineWidth = 1.6;
      g.beginPath();
      for (const [x, y] of [[20, 1], [6, 18], [14.5, 18], [11, 31], [26, 12.5], [17, 12.5]]) g.lineTo(x, y);
      g.closePath();
      g.fill();
      g.stroke();
    },
    skulls(g, shade) {
      g.fillStyle = shade(0.92);
      g.beginPath();
      g.arc(16, 13.5, 11.5, Math.PI * 0.86, Math.PI * 2.14);
      g.lineTo(23, 23);
      g.lineTo(23, 28);
      g.lineTo(9, 28);
      g.lineTo(9, 23);
      g.closePath();
      g.fill();
      g.globalCompositeOperation = 'destination-out';
      g.fillStyle = '#000';
      for (const x of [11, 21]) (g.beginPath(), g.ellipse(x, 14.5, 3.5, 3.9, 0, 0, TAU), g.fill());
      g.beginPath();
      g.moveTo(16, 18);
      g.lineTo(18, 22);
      g.lineTo(14, 22);
      g.fill();
      for (const x of [13.2, 17.4]) g.fillRect(x, 25, 1.4, 3.2);
      g.globalCompositeOperation = 'source-over';
    },
    crowns(g, shade) {
      g.lineJoin = 'round';
      g.lineWidth = 1.6;
      g.fillStyle = g.strokeStyle = shade(0.92);
      g.beginPath();
      for (const [x, y] of [[3, 9], [9.5, 16], [16, 4], [22.5, 16], [29, 9], [26, 25], [6, 25]]) g.lineTo(x, y);
      g.closePath();
      g.fill();
      g.stroke();
      g.fillStyle = shade(1);
      g.fillRect(6, 25.6, 20, 3.4);
      for (const [x, y] of [[3, 8], [16, 3.4], [29, 8]]) (g.beginPath(), g.arc(x, y, 2.3, 0, TAU), g.fill());
    },
    hammers(g, shade) {
      g.translate(16, 16);
      g.rotate(-0.62);
      g.fillStyle = shade(0.7);
      g.fillRect(-1.9, -4, 3.8, 18);
      g.fillStyle = shade(1);
      g.fillRect(-11, -13, 22, 10);
      g.fillStyle = shade(0.84);
      g.fillRect(-11, -6.4, 22, 3.4);
    },
    souls(g, shade) {
      g.fillStyle = shade(0.9);
      g.beginPath();
      g.moveTo(15, 1);
      g.bezierCurveTo(17, 8, 28, 11, 27, 20);
      g.bezierCurveTo(26, 29, 20, 31, 16, 31);
      g.bezierCurveTo(9, 31, 4, 26, 5, 19);
      g.bezierCurveTo(6, 12, 13, 10, 15, 1);
      g.fill();
      g.globalCompositeOperation = 'destination-out';
      g.fillStyle = '#000';
      for (const x of [11.6, 20.4]) (g.beginPath(), g.ellipse(x, 20, 2.3, 3.3, 0, 0, TAU), g.fill());
      g.globalCompositeOperation = 'source-over';
    },
  };
  const SPRITE_IDS = [...Object.keys(SPRITES), ...Object.keys(SHAPES).map((id) => `${id}~`)];
  /** What each kind of speck looks like without a colour of its own, and how it moves (pixels a second). */
  const SPECK = {
    sparks: { colors: ['ffe9a8', 'ffc64d'], rise: 5, wide: 4, size: 2.3, glow: 0.9, spin: 0 },
    snow: { colors: ['ffffff', 'd9f2ff'], rise: -4, wide: 2.5, size: 2.2, glow: 0.35, spin: 0.6 },
    hearts: { colors: ['ff6b8b', 'ff9ab0'], rise: 5, wide: 2, size: 2.7, glow: 0.4, spin: 0 },
    stars: { colors: ['fff2a8', 'ffd94d'], rise: 2.5, wide: 3, size: 2.5, glow: 0.8, spin: 0.8 },
    bubbles: { colors: ['c9f1ff', '8fdcff'], rise: 6, wide: 2, size: 2.8, glow: 0.3, spin: 0 },
    leaves: { colors: ['9be36b', '5fb344'], rise: -5, wide: 4, size: 2.7, glow: 0.05, spin: 1.6 },
    notes: { colors: ['ff8ad8', '8ad0ff', 'b6ff8a', 'ffd98a'], rise: 5, wide: 3, size: 3, glow: 0.45, spin: 0 },
    embers: { colors: ['ffb35c', 'ff7a2a'], rise: 7, wide: 3, size: 1.9, glow: 1, spin: 0 },
    petals: { colors: ['ffb9da', 'ff8cc0'], rise: -4, wide: 4.5, size: 2.7, glow: 0.1, spin: 1.4 },
    bolts: { colors: ['dff1ff', '7fc4ff'], rise: 2, wide: 2.5, size: 3, glow: 1, spin: 0 },
    skulls: { colors: ['f4eee0', 'd8cfba'], rise: 4, wide: 2.5, size: 2.9, glow: 0.25, spin: 0 },
    crowns: { colors: ['ffe08a', 'ffc13a'], rise: 4, wide: 2.5, size: 2.9, glow: 0.45, spin: 0 },
    hammers: { colors: ['ffd08a', 'ff9a3c'], rise: 4, wide: 3, size: 3, glow: 0.4, spin: 0.9 },
    souls: { colors: ['9ffff2', '4fe6d6'], rise: 6, wide: 2.5, size: 3, glow: 0.8, spin: 0 },
  };
  const TRAIL_SPRITE = { end_rod: ['stars', 'ffffff', 1], flame: ['flame', 'ffb14d', 1], small_flame: ['flame', 'ff9a3c', 0.8], heart: ['hearts', 'ff5c7c', 0.4], snowflake: ['snow', 'ffffff', 0.4], note: ['notes', '7df06b', 0.5], electric_spark: ['sparks', 'fff6c8', 1], enchant: ['glyph', 'c9b3ff', 0.7], firework: ['sparks', 'ffffff', 1], cherry: ['petal', 'ffb7d9', 0.1] };
  let sheet = null;
  /**
   * All of them side by side, 32 × 32 each (a point of a pixel picture is 4 × 4), smoothed when they are drawn. Plain numbers
   * and not a canvas – that would forget the white of what is see-through, and every edge would turn dark.
   */
  function spriteSheet() {
    if (sheet) return sheet;
    const canvas = canvasOf(32 * SPRITE_IDS.length, 32);
    const g = canvas.getContext('2d', { willReadFrequently: true });
    const shade = (v) => `rgb(${Array(3).fill(Math.round(v * 255)).join(' ')})`;
    SPRITE_IDS.forEach((id, n) => {
      g.save();
      g.translate(n * 32, 0);
      g.fillStyle = g.strokeStyle = '#fff';
      if (id.endsWith('~')) SHAPES[id.slice(0, -1)](g, shade);
      else SPRITES[id].forEach((row, y) => [...row].forEach((c, x) => {
        if (c === '.') return;
        g.fillStyle = c === '2' ? '#fff' : 'rgba(255,255,255,.72)';
        g.fillRect(x * 4, y * 4, 4, 4);
      }));
      g.restore();
    });
    const data = g.getImageData(0, 0, canvas.width, 32);
    for (let i = 0; i < data.data.length; i += 4) if (!data.data[i + 3]) data.data.fill(255, i, i + 3);
    sheet = { canvas: data, smooth: true };
    return sheet;
  }
  /** A number 0–1 that is always the same for the same speck (n) and its same life (life). */
  const dice = (n, life, salt) => {
    const x = Math.sin(n * 127.1 + life * 311.7 + salt * 74.7) * 43758.5453;
    return x - Math.floor(x);
  };
  const rgbOf = (hexText) => [0, 2, 4].map((i) => parseInt(hexText.slice(i, i + 2), 16) / 255);

  const words = new Map();
  const family = (font) => (font ? `'Hammer Forge ${font}'` : 'HammerMlotek, Montserrat, system-ui, sans-serif');
  /** One of the forge's fonts, there to be written with (the page draws with a font only once it has come). */
  const fontReady = (font) => (font && document.fonts ? document.fonts.load(`40px ${family(font)}`, 'Żółw').catch(() => null) : null);
  /** The letters as a picture: white with a soft dark edge. font: one of the forge's (js/forgecolor.js FONTS), null = the plain ones. */
  function lettersOf(text, font = null) {
    const key = font ? `${font}\n${text}` : text;
    if (words.has(key)) return words.get(key);
    const canvas = canvasOf(512, 96);
    const g = canvas.getContext('2d');
    const size = 62 * (FORGE?.FONTS[font] ?? 1);
    g.font = font ? `${size}px ${family(font)}` : `800 62px ${family(null)}`;
    g.textAlign = 'center';
    g.textBaseline = font ? 'alphabetic' : 'middle';
    // (capitals are as tall in every font and stand at the same height)
    const down = font ? 22 : 0;
    const wide = g.measureText(text).width;
    const k = Math.min(1, 484 / wide);
    g.translate(256, 50);
    g.scale(k, 1);
    g.lineJoin = 'round';
    g.strokeStyle = 'rgba(10,14,34,.82)';
    g.lineWidth = 15;
    g.strokeText(text, 0, 2 + down);
    g.fillStyle = '#fff';
    g.fillText(text, 0, down);
    const part = Math.min(1, (wide * k + 26) / 512);
    // where each letter begins and ends in the strip that is laid on a thing (0 … 1)
    const ends = [...text].map((_, i) => 0.5 + ((g.measureText(text.slice(0, i + 1)).width - wide / 2) * k) / 512 / part);
    return keep(words, key, { canvas, part, ends: [0, ...ends.slice(0, -1), 1], smooth: true }, 32);
  }

  /* ───────────── what a figure wears, ready to draw ───────────── */

  const wornIds = (look) => [...ORDER.filter((slot) => look?.[slot] && !(look.elytra && UNDER_ELYTRA.includes(slot))), ...(look?.elytra ? ['elytra'] : [])].map((slot) => [slot, look[slot]]);
  /** Which item the hand holds: the one asked for (look.hold), else the first that is worn (a shield goes to the other arm). */
  function heldIds(look) {
    const has = (slot) => (look?.[slot] ? look[slot] : null);
    const main = look?.hold && look.hold !== 'shield' && has(look.hold) ? look.hold : look?.hold === 'shield' ? null : ['sword', 'trident', 'axe', 'pickaxe', 'bow', 'rod'].find(has);
    return { main: main ? [main, look[main]] : null, off: has('shield') && (!look.hold || look.hold === 'shield') ? ['shield', look.shield] : null };
  }
  /**
   * Everything a figure needs for its frames: { skin, slim, pieces: [{ slot, item, pics, forge }], main, off, cape, pet,
   * trail, pose, walk } – every picture is loaded by then. look: ids by slot; cape: an id, or { id?, src, frames, fps }; forge:
   * { slot: { color, glow, pulse, specks, text, … } } (js/forgecolor.js clean). What this launcher has no model for is left out.
   */
  async function dress(skin, slim, look) {
    await load();
    await Promise.all(Object.values(look?.forge ?? {}).map((f) => fontReady(f?.font)));
    const forge = (slot) => (FORGE?.shows(look?.forge?.[slot]) ? look.forge[slot] : null);
    const cosmetic = async (slot, id) => {
      const item = itemOf(slot, id);
      if (!item) return null;
      const f = forge(slot);
      const files = Array.from({ length: item.frames }, (_, n) => `c/${item.file}${n ? `_f${n}` : ''}`);
      const loaded = (await Promise.all(files.map((file) => picOf(file)))).map((pic, n) => inColor(pic, files[n], f?.color)).filter(Boolean);
      return loaded.length ? { slot, item, pics: loaded, forge: f } : null;
    };
    const held = heldIds(look);
    const inHand = async (pair) => {
      const item = pair ? await skinItem(pair[1]) : null;
      if (!item) return null;
      const f = forge(pair[0]);
      return { slot: pair[0], item, pic: inColor(await picOf(`i/${item.id}`), `i/${item.id}`, f?.color), glowPic: item.glowPic ? inColor(item.glowPic, `i/${item.id}_glow`, f?.color) : null, forge: f };
    };
    const capeOf = async () => {
      const c = look?.elytra ? null : typeof look?.cape === 'string' ? { id: look.cape } : look?.cape;
      if (!c || (!c.id && !c.src)) return null;
      const known = c.id && window.HS_FIGURE.capes?.[c.id];
      const key = known ? `cape/${c.id}` : `cape/src:${c.src}`;
      const pic = known || c.src ? await picOf(key, known ? null : c.src) : null;
      const f = forge('cape');
      return pic ? { slot: 'cape', pic: inColor(pic, key, f?.color), frames: known ? (known.n ?? 1) : (c.frames ?? 1), fps: known ? (known.fps ?? 10) : (c.fps ?? 10), forge: f } : null;
    };
    const [pieces, main, off, cape, pet, pose, walk] = await Promise.all([Promise.all(wornIds(look).map(([slot, id]) => cosmetic(slot, id))), inHand(held.main), inHand(held.off), capeOf(), look?.pet ? cosmetic('pet', look.pet) : null, moveOf(look?.pose), moveOf(look?.walk)]);
    const trail = window.HS_FIGURE.trails?.[look?.trail];
    return { skin, slim, pieces: pieces.filter(Boolean), main, off, cape, pet, trail: trail ? { particles: trail, forge: forge('trail') } : null, pose, walk, held: Boolean(look?.hold) };
  }
  /** The baked motion of an emote, a pose or a way of walking – null: none, or this launcher does not know it. */
  const moveOf = (id) => (id && HS.emoteFigure ? HS.emoteFigure.loadFor(id).then(() => HS.emoteFigure.clipOf(id)).catch(() => null) : Promise.resolve(null));

  /* ───────────── a frame as triangles ───────────── */

  /** Numbers per corner: place (3), picture (2), direction (3; 0 = always bright), colour (4), light it gives off (4), the side's own part of the picture (4). */
  const STRIDE = 20;
  /** Collects the sides of a frame in batches of one picture and one way of drawing. */
  function collector() {
    let data = new Float32Array(STRIDE * 6 * 1200);
    let n = 0;
    let batches = [];
    let now = null;
    return {
      start: () => ((n = 0), (batches = []), (now = null)),
      batch(pic, way, layer = 0) {
        if (now && now.pic === pic && now.way === way && now.layer === layer) return;
        now = { pic, way, layer, from: n, count: 0 };
        batches.push(now);
      },
      room(quads) {
        if ((n + quads * 6) * STRIDE > data.length) {
          const more = new Float32Array(Math.max(data.length * 2, (n + quads * 6) * STRIDE));
          more.set(data);
          data = more;
        }
      },
      /**
       * One corner. box: the part of the picture its side may show, [u0, v0, u1, v1]. Smooth edges look a hair outside a side,
       * and there lies the picture of another one: that was a thin dark line beside the head, half a pixel of hair from the
       * side of the skin's second layer.
       */
      put(x, y, z, u, v, nx, ny, nz, c, g, box) {
        const o = n * STRIDE;
        data[o] = x; data[o + 1] = y; data[o + 2] = z; data[o + 3] = u; data[o + 4] = v; data[o + 5] = nx; data[o + 6] = ny; data[o + 7] = nz;
        data[o + 8] = c[0]; data[o + 9] = c[1]; data[o + 10] = c[2]; data[o + 11] = c[3]; data[o + 12] = g[0]; data[o + 13] = g[1]; data[o + 14] = g[2]; data[o + 15] = g[3];
        data[o + 16] = box[0]; data[o + 17] = box[1]; data[o + 18] = box[2]; data[o + 19] = box[3];
        n += 1;
        now.count += 1;
      },
      get data() { return data; },
      get count() { return n; },
      get batches() { return batches; },
    };
  }
  /** The part of the picture between the corners of a side (n corners, `step` numbers apart, u and v from `at` on). */
  function boxOf(from, at, step, n = 4) {
    const box = [Infinity, Infinity, -Infinity, -Infinity];
    for (let i = 0, o = at; i < n; i++, o += step) {
      box[0] = Math.min(box[0], from[o]);
      box[1] = Math.min(box[1], from[o + 1]);
      box[2] = Math.max(box[2], from[o]);
      box[3] = Math.max(box[3], from[o + 1]);
    }
    return box;
  }
  const WHITE = [1, 1, 1, 1];
  const DARK = [0, 0, 0, 0];
  const corner = [0, 1, 2, 0, 2, 3];
  /** Prepared sides (RAW numbers per corner) through a matrix into the frame. shade: darker towards the lower end. */
  function putQuads(out, quads, m, { color = WHITE, glow = DARK, lit = false, dv = 0, shade = null } = {}) {
    const count = quads.length / RAW / 4;
    out.room(count);
    for (let q = 0; q < count; q++) {
      const base = q * 4 * RAW;
      let [nx, ny, nz] = [0, 0, 0];
      if (!lit) {
        const [a, b, c] = [quads[base + 5], quads[base + 6], quads[base + 7]];
        nx = m[0] * a + m[4] * b + m[8] * c;
        ny = m[1] * a + m[5] * b + m[9] * c;
        nz = m[2] * a + m[6] * b + m[10] * c;
        const len = Math.hypot(nx, ny, nz) || 1;
        nx /= len; ny /= len; nz /= len;
      }
      const box = boxOf(quads, base + 3, RAW);
      box[1] += dv;
      box[3] += dv;
      for (const i of corner) {
        const o = base + i * RAW;
        const [x, y, z] = [quads[o], quads[o + 1], quads[o + 2]];
        let c = color;
        if (shade) {
          const k = 1 - shade[2] * clamp((y - shade[0]) / shade[1]);
          c = [color[0] * k, color[1] * k, color[2] * k, color[3]];
        }
        out.put(m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14], quads[o + 3], quads[o + 4] + dv, nx, ny, nz, c, glow, box);
      }
    }
  }
  const SHADE = { head: [-8, 8, 0.1], body: [0, 12, 0.13], rightArm: [-2, 12, 0.12], leftArm: [-2, 12, 0.12], rightLeg: [0, 12, 0.2], leftLeg: [0, 12, 0.2] };
  const breathing = (t) => Math.sin((t * TAU) / 72);

  const bones = Object.fromEntries(BONES.map((b) => [b, new Float32Array(16)]));
  const tmp = new Float32Array(16);
  const tmp2 = new Float32Array(16);

  const PARTS = ['head', 'body', 'rightArm', 'leftArm', 'rightLeg', 'leftLeg'];
  /** The bones of a moment of an emote (js/emotefigure.js: the game's own motion, baked), in a loop with a short rest; a way of walking goes round without one. */
  function emoteBones(clip, ms) {
    if (clip.loop) return clipBones(clip.figures[0], round(clip, ms));
    const lead = 300;
    const at = ms % (lead + clip.ms + 700);
    return clipBones(clip.figures[0], ((at - lead) / 1000) * clip.fps);
  }
  /** Which frame of a clip that goes round. */
  const round = (clip, ms) => ((((ms % clip.ms) + clip.ms) % clip.ms) / clip.ms) * (clip.figures[0].n - 1);
  function clipBones(fig, frame) {
    const f = clamp(frame, 0, fig.n - 1);
    const f0 = Math.floor(f);
    const f1 = Math.min(fig.n - 1, f0 + 1);
    const k = f - f0;
    PARTS.forEach((name, part) => {
      const m = bones[name];
      const q = [0, 1, 2, 3].map((i) => lerp(fig.quat[f0 * 24 + part * 4 + i], fig.quat[f1 * 24 + part * 4 + i], k));
      const n = Math.hypot(...q) || 1;
      const [x, y, z, w] = q.map((v) => v / n);
      m.set([1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y), 0, 2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x), 0, 2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y), 0, 0, 0, 0, 1]);
      for (let i = 0; i < 3; i++) m[12 + i] = lerp(fig.pos[f0 * 18 + part * 3 + i], fig.pos[f1 * 18 + part * 3 + i], k);
    });
    M.id(bones.root);
  }
  /**
   * The bones of the pose one wears: as the game has it, for empty hands or with something in them. The hand with the item
   * holds it out as this figure always does (`arms`: POSES) – there it is seen best – but for the poses that show it themselves.
   */
  const SHOWS_IT = ['pose_guard', 'pose_salute'];
  function poseBones(fig, st, ms, arms) {
    const clip = fig.pose;
    // (it begins with its beginning: a salute with the hand going up)
    clipBones(clip.held[fig.off ? 2 : fig.main ? 1 : 0], round(clip, st.still ? clip.still * 1000 : st.source === clip.id ? ms - st.since : 0));
    for (const [name, one] of [['rightArm', fig.main], ['leftArm', fig.off]]) {
      const m = bones[name];
      if (fig.slim) m[13] += 0.5;
      if (!one || (one === fig.main && SHOWS_IT.includes(clip.id))) continue;
      const [x, y, z] = [m[12], m[13], m[14]];
      M.turn(M.move(M.id(m), x, y, z), ...arms[name]);
    }
    M.turn(bones.head, st.head[1], st.head[0], 0);
  }

  /** A change of pose – another one worn, a walk that begins or ends – is no jump: from where the bones were drawn last, this long. */
  const EASE = 280;
  function easeBones(st, source, ms) {
    if (st.source !== source) {
      st.over = st.source !== undefined && st.drawn && !st.still ? { from: PARTS.map((n, i) => Float32Array.from(st.drawn[i])), at: ms } : null;
      Object.assign(st, { source, since: ms });
    }
    const k = st.over ? (ms - st.over.at) / EASE : 1;
    if (k >= 1 || k < 0) st.over = null;
    else {
      const s = k * k * (3 - 2 * k);
      PARTS.forEach((name, i) => {
        const [m, from] = [bones[name], st.over.from[i]];
        for (let c = 0; c < 15; c++) m[c] = from[c] + (m[c] - from[c]) * s;
        // (between two turns the sides are neither square nor whole: made so again)
        const len = Math.hypot(m[4], m[5], m[6]) || 1;
        for (let c = 4; c < 7; c++) m[c] /= len;
        const d = m[0] * m[4] + m[1] * m[5] + m[2] * m[6];
        for (let c = 0; c < 3; c++) m[c] -= d * m[4 + c];
        const wide = Math.hypot(m[0], m[1], m[2]) || 1;
        for (let c = 0; c < 3; c++) m[c] /= wide;
        m[8] = m[1] * m[6] - m[2] * m[5];
        m[9] = m[2] * m[4] - m[0] * m[6];
        m[10] = m[0] * m[5] - m[1] * m[4];
      });
    }
    st.drawn ??= PARTS.map(() => new Float32Array(16));
    PARTS.forEach((name, i) => st.drawn[i].set(bones[name]));
  }

  /** What stands highest over the head – a hat, or the ears and horns of a mask (Cosmetics.higher): the halo and the title go over it. */
  const tallest = (fig) => fig.pieces.filter((p) => p.slot === 'hat' || p.slot === 'face').map((p) => p.item).sort((a, b) => a.top - b.top)[0];

  /**
   * Fills `out` with one moment of a figure (ms: the time). st: { pose, head: [yaw, pitch] on top of the pose, right and
   * up: the camera's, as the figure sees them (for the specks), pet: where it waits }.
   */
  function build(fig, st, ms, out) {
    const t = ms / TICK;
    const b = breathing(t);
    // (an item that is to be looked at – look.hold – is held out, whatever pose one wears)
    const worn = fig.pose && !st.near && !fig.held && !st.emote;
    const pose = (worn ? POSES.show : (POSES[st.pose] ?? POSES.stand))(b, { item: Boolean(fig.main), bow: fig.main?.slot === 'bow', trident: fig.main?.slot === 'trident', shield: Boolean(fig.off) });
    if (st.emote) emoteBones(st.emote.clip, ms - st.emote.from);
    else if (worn) poseBones(fig, st, ms, pose);
    else for (const name of BONES) {
      const [x, y, z] = JOINTS[name];
      const r = pose[name] ?? [0, 0, 0];
      const extra = name === 'head' ? st.head : [0, 0];
      const slim = fig.slim && (name === 'rightArm' || name === 'leftArm') ? 0.5 : 0;
      M.turn(M.move(M.id(bones[name]), x, y + slim, z), r[0] + extra[1], r[1] + extra[0], r[2]);
    }
    if (out === frameData) easeBones(st, st.emote ? st.emote.clip.id : worn ? fig.pose.id : st.pose, ms);
    const layer = out === frameData ? st.layer : null; // „Energia”, the jump ring (js/figurefx.js) – not while the figure is measured
    layer?.leap(bones, ms, st);
    out.start();
    const spots = []; // where specks may come from: { from, to } in the frame's corners
    const soft = [];
    const glass = [];

    if (st.near) {
      const one = fig.main ?? fig.off;
      if (one) putHeld(out, one, bones.rightArm, one === fig.off, fig.slim, pose, st, ms, spots, soft);
      for (const [pic, quads, mat, draw, way] of soft) (out.batch(pic, way), putQuads(out, quads, mat, draw));
      const things = out.count;
      putSpecks(out, spots, st, ms, out === frameData ? (st.specks ??= new Map()) : new Map(), st.yaw + st.spin);
      return { things };
    }

    // the skin
    out.batch(fig.skin, 'solid');
    for (const p of playerOf(fig.slim)) putQuads(out, p.quads, bones[p.bone], { shade: SHADE[p.bone] });

    // what is worn
    const m = { flight: st.flight ?? 0.12, open: st.open ?? 1, beat: (t * TAU) / 62, swingX: 0.03 * Math.sin(t * 0.05) - st.head[1] * 0.4, swingZ: 0.05 * Math.sin(t * 0.043) - (st.swing ?? 0) };
    const hat = tallest(fig);
    const move = (item, p, o) => animate(item, p, m, t, o);
    const movePet = (item, p, o) => animatePet(item, p, t, o);
    const piece = (one, matrixOf, lift = 0) => {
      const f = one.forge;
      const g = glowNow(f, ms);
      const pic = one.pics[Math.floor((ms * one.item.fps) / 1000) % one.pics.length];
      const from = out.count;
      const layer = LAYER[one.slot] ?? 0;
      const said = f && one.slot === 'wings' ? FORGE.words(f) : [];
      const bits = said.map((word) => wingWords(one.item, word, f.font));
      const ink = said.length ? inkOf(f, g) : null;
      one.item.parts.forEach((p, i) => {
        if ((p.arms === 'wide' && fig.slim) || (p.arms === 'slim' && !fig.slim)) return;
        if (!partMatrix(one.item, i, one.slot === 'pet' ? movePet : move, lift, tmp)) return;
        const alpha = Math.min(1, scratch[7]);
        M.mul(tmp2, matrixOf(p.bone), tmp);
        for (const bit of bits) {
          if (!bit[i]) continue;
          // (only the word on our side: where a wing has a gap or a letter reaches past its edge, the back of the other one's looked through)
          const [x, y, z] = [tmp2[8], tmp2[9], tmp2[10]];
          const side = !st.eye ? 0 : x * (st.eye[0] - tmp2[12]) + y * (st.eye[1] - tmp2[13]) + z * (st.eye[2] - tmp2[14]) > 0 ? 1 : -1;
          for (const face of [1, -1]) if (side * face >= 0 && bit[i][face]) soft.push([bit[i].pic, bit[i][face], Float32Array.from(tmp2), { ...ink, lit: true }, 'soft', layer]);
        }
        if (!p.quads.length) return;
        const way = wayOf(p);
        const bright = way === 'lit' || way === 'soft';
        const draw = { color: way === 'solid' ? WHITE : [1, 1, 1, alpha], lit: bright, glow: g ?? (bright ? [1, 1, 1, (one.slot === 'pet' ? -0.14 : -0.5) * alpha] : DARK) };
        if (way === 'solid') {
          out.batch(pic, 'solid', layer);
          putQuads(out, p.quads, tmp2, draw);
        } else (way === 'soft' ? soft : glass).push([pic, p.quads, Float32Array.from(tmp2), draw, way, layer]);
      });
      if (f?.specks) spots.push({ slot: one.slot, from, to: out.count, forge: f, n: 14 });
    };
    for (const one of fig.pieces) piece(one, (bone) => bones[bone] ?? bones.body, one.slot === 'halo' ? haloLift(hat, one.item) : 0);

    // the pet, beside its player
    if (fig.pet) {
      const P = st.pet;
      // (in a room with a place of its own the pet stays there while its player turns)
      const stays = P.home === undefined ? 0 : P.home - st.yaw - st.spin;
      const place2 = M.turn(M.move(M.turn(M.id(new Float32Array(16)), 0, stays, 0), P.x, fig.pet.item.walks ? FLOOR + (P.y ?? 0) : FLOOR - fig.pet.item.hover * 16 + (P.y ?? 0) - 4, P.z), 0, P.yaw, 0);
      M.size(place2, P.k ?? 1);
      const from = out.count;
      piece(fig.pet, () => place2);
      st.petFrom = [from, out.count];
    }

    if (fig.cape) putCape(out, fig.cape, t, ms, fig.pieces.some((p) => p.slot === 'wings'), spots);
    // (hands are empty in an emote, as in the game)
    if (!st.emote) for (const [one, arm, left] of [[fig.main, bones.rightArm, false], [fig.off, bones.leftArm, true]]) if (one) putHeld(out, one, arm, left, fig.slim, pose, st, ms, spots, soft);

    // see-through things after everything solid, pure light last
    for (const list of [glass, soft])
      for (const [pic, quads, mat, draw, way, layer] of list) {
        out.batch(pic, way, layer);
        putQuads(out, quads, mat, draw);
      }
    const things = out.count;
    putSpecks(out, spots, st, ms, out === frameData ? (st.specks ??= new Map()) : new Map(), st.yaw + st.spin);
    if (fig.trail) putTrail(out, fig.trail, st, ms);
    layer?.draw(out, ms, st);
    return { things };
  }

  /** The cape: cloth in rows, hanging from the shoulders, moved by its own slow wind. */
  function putCape(out, cape, t, ms, wings, spots) {
    const f = cape.forge;
    const glow = glowNow(f, ms, 0.8) ?? DARK;
    const frame = cape.frames > 1 ? Math.floor((ms * cape.fps) / 1000) % cape.frames : 0;
    const V = (v) => (frame + v / 17) / cape.frames;
    const U = (u) => u / 22;
    const ROWS = 8;
    const step = 16 / ROWS;
    const rows = [];
    let [y, z] = [0.1, 2.05];
    for (let i = 0; i <= ROWS; i++) {
      const k = i / ROWS;
      const a = (wings ? 0.05 : 0.11) + k * (wings ? 0.05 : 0.14) + Math.sin(t * 0.075 - k * 2.4) * 0.05 * (0.3 + k) + Math.sin(t * 0.031 + 1) * 0.03;
      rows.push([y, z, Math.cos(a), Math.sin(a)]);
      y += Math.cos(a) * step;
      z += Math.sin(a) * step;
    }
    out.batch(cape.pic, 'solid');
    const from = out.count;
    out.room(ROWS * 4 + 2);
    const B = bones.body;
    const quad = (pts, n) => {
      const N = [B[0] * n[0] + B[4] * n[1] + B[8] * n[2], B[1] * n[0] + B[5] * n[1] + B[9] * n[2], B[2] * n[0] + B[6] * n[1] + B[10] * n[2]];
      const box = boxOf(pts.flatMap((p) => [U(p[3]), V(p[4])]), 0, 2);
      for (const i of corner) {
        const [px, py, pz, u, v] = pts[i];
        const p = at(B, px, py, pz);
        out.put(p[0], p[1], p[2], U(u), V(v), N[0], N[1], N[2], WHITE, glow, box);
      }
    };
    for (let i = 0; i < ROWS; i++) {
      const [ya, za, ca, sa] = rows[i];
      const [yb, zb] = rows[i + 1];
      const [va, vb] = [1 + i * step + 0.02, 1 + (i + 1) * step - 0.02];
      // the outer side: seen from behind its picture reads left to right
      quad([[-5, ya, za + 0.5, 10.98, va], [5, ya, za + 0.5, 1.02, va], [5, yb, zb + 0.5, 1.02, vb], [-5, yb, zb + 0.5, 10.98, vb]], [0, -sa, ca]);
      quad([[5, ya, za - 0.5, 21.98, va], [-5, ya, za - 0.5, 12.02, va], [-5, yb, zb - 0.5, 12.02, vb], [5, yb, zb - 0.5, 21.98, vb]], [0, sa, -ca]);
      quad([[5, ya, za + 0.5, 0.5, va], [5, ya, za - 0.5, 0.5, va], [5, yb, zb - 0.5, 0.5, vb], [5, yb, zb + 0.5, 0.5, vb]], [1, 0, 0]);
      quad([[-5, ya, za - 0.5, 11.5, va], [-5, ya, za + 0.5, 11.5, va], [-5, yb, zb + 0.5, 11.5, vb], [-5, yb, zb - 0.5, 11.5, vb]], [-1, 0, 0]);
    }
    const [yl, zl] = rows[ROWS];
    quad([[-5, yl, zl - 0.5, 11.02, 0.5], [5, yl, zl - 0.5, 20.98, 0.5], [5, yl, zl + 0.5, 20.98, 0.5], [-5, yl, zl + 0.5, 11.02, 0.5]], [0, 1, 0]);
    quad([[-5, 0.1, 1.55, 1.02, 0.5], [5, 0.1, 1.55, 10.98, 0.5], [5, 0.1, 2.55, 10.98, 0.5], [-5, 0.1, 2.55, 1.02, 0.5]], [0, -1, 0]);
    if (f?.specks) spots.push({ slot: 'cape', from, to: out.count, forge: f, n: 16 });
  }

  /** The item in the hand: in the fist and in front of the arm, its side turned to us (HOLD); a shield on the forearm. */
  function putHeld(out, one, arm, left, slim, { raised }, st, ms, spots, soft) {
    const item = one.item;
    const f = one.forge;
    const glow = glowNow(f, ms) ?? DARK;
    const dv = item.frames > 1 ? (Math.floor(ms / item.ms) % item.frames) / item.frames : 0;
    const m = new Float32Array(16);
    if (st.near) {
      // nothing but the item, its engraved side to us; it sways a little
      M.turn(M.id(m), 0.1 + Math.sin(ms / 2100) * 0.04, 0.16 + Math.sin(ms / 1700) * 0.1, CLOSE[one.slot] ?? 0);
      if (item.model) M.turn(m, Math.PI, 0, 0);
      else (M.size(m, -1, -1, 1), M.move(m, -8, -8, -8));
    } else if (one.slot === 'shield') {
      M.copy(m, arm);
      // on the forearm, its front turned out and towards us (its own space is y up: Rx 180° sets it upright)
      M.move(m, left ? 2.4 : -2.4, 5.6, -3.4);
      M.turn(m, 0.34, left ? -0.62 : 0.62, 0);
      M.turn(m, Math.PI, 0, 0);
      M.move(m, 0, 0, -1.5);
    } else {
      const [grip, [turn, round, back]] = (HOLD[one.slot] ?? HOLD.sword)[raised ? 'high' : 'low'] ?? HOLD.sword.low;
      M.move(M.id(m), ...at(arm, slim ? -0.5 : -1, 9, 0));
      M.turn(m, back, round, turn);
      if (item.model) M.turn(m, Math.PI, 0, 0);
      else M.size(m, -1.16, -1.16, 1.16); // (y up; a little more than in the game: it is what one came to see)
      M.move(m, -grip[0], -grip[1], -(grip[2] ?? 8));
    }
    const from = out.count;
    for (const p of item.parts) {
      if (p.glow) continue;
      out.batch(one.pic, 'solid');
      putQuads(out, p.quads, m, { dv, glow: p.lit && glow === DARK ? [1, 1, 1, -0.55] : glow, lit: p.lit });
    }
    // (how big it is – measure(). The two sides of a flat item are whole 16 × 16 squares: its edges say where it really ends)
    st.item = [from + (item.model ? 0 : 12), out.count];
    for (const p of item.parts) if (p.glow && one.glowPic) soft.push([one.glowPic, p.quads, Float32Array.from(m), { dv, lit: true, glow: f?.glow ? glow : [1, 1, 1, -0.7] }, 'soft']);
    if (f?.specks) spots.push({ slot: one.slot, from, to: out.count, forge: f, n: 14 });
    if (f) for (const word of FORGE.words(f)) putLetters(one, m, word, f.font, inkOf(f, glow === DARK ? null : glow), soft);
  }
  /** The engraved words on both sides of the item, along its blade or handle (a shield: across its front; a trident: along the shaft). */
  function putLetters(one, m, word, font, ink, soft) {
    const pic = lettersOf(word.text, font);
    // where and how big: the same rule as in the game (js/forgecolor.js place, the mod's core/ItemMesh)
    const [, , , , tall] = FORGE.PLACES[one.slot];
    const long = (tall * 512 * pic.part) / 96;
    const at = FORGE.place(one.slot, word.at, long);
    const [hh, w] = [tall * at.scale, long * at.scale];
    const [dx, dy] = [Math.cos(at.turn), Math.sin(at.turn)];
    const [u0, u1] = [0.5 - pic.part / 2, 0.5 + pic.part / 2];
    const sides = [];
    const strip = (z, dir) => {
      const P = (s, t) => [at.x + dx * s * dir * w * 0.5 - dy * t * hh * 0.5, at.y + dy * s * dir * w * 0.5 + dx * t * hh * 0.5, z];
      sides.push([[[...P(-1, 1), u0, 0], [...P(1, 1), u1, 0], [...P(1, -1), u1, 1], [...P(-1, -1), u0, 1]], [0, 0, dir]]);
    };
    const [front, back] = { shield: [2.5, 0.84], trident: [0.85, -0.85] }[one.slot] ?? [8.62, 7.38];
    strip(front, 1);
    strip(back, -1);
    soft.push([pic, pack(sides), Float32Array.from(m), { ...ink, lit: true }, 'soft']);
  }
  /** The light a reforged thing gives off at this moment, [r, g, b, how strong] – null when it does not glow. */
  function glowNow(f, ms, most = 1) {
    if (!f?.glow) return null;
    const now = FORGE.light(f.pulse, f.glow, ms);
    return [...rgbOf(now.color), now.strong * most];
  }
  /** The letters' colours at this moment: { color, glow } for putQuads (the edge round them is dark by itself). */
  function inkOf(f, lit) {
    const hexOf = (c) => c.slice(0, 3).map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
    const base = f.ink ?? (lit ? hexOf(lit) : (f.color ?? 'fff0d0'));
    return { color: [...rgbOf(FORGE.inks(f, lit ? hexOf(lit) : undefined).letters), 1], glow: [...rgbOf(base), f.ink ? 0.3 : 0.55] };
  }

  /**
   * A word on a pair of wings (the mod's core/WingWords): the whole of it on each wing, right way round from behind and from the
   * front. A wing beats in pieces: every letter moves with the piece its middle lies on, whole – cut at the joint, the bend
   * swallowed a part of it. → { part's index: { pic, 1: the quads seen
   * from behind, -1: from the front } }
   */
  const written = new Map();
  function wingWords(item, word, font) {
    const key = JSON.stringify([item.file, word.text, word.at, font ?? null]);
    if (written.has(key)) return written.get(key);
    const pic = lettersOf(word.text, font);
    const sideOf = (p) => (/^(flap|fold)L$/.test(p.anim) ? 1 : /^(flap|fold)R$/.test(p.anim) ? -1 : 0);
    const left = item.parts.filter((p) => sideOf(p) > 0);
    const root = Math.min(...left.map((p) => p.x));
    const far = Math.max(...left.map((p) => {
      let out = 0;
      for (let i = 0; i < p.quads.length; i += RAW) out = Math.max(out, p.quads[i]);
      return p.x + out;
    }));
    const size = (far - root < 8 ? 26 : far - root) / 30;
    const [, , , , tall] = FORGE.PLACES.wings;
    const long = (tall * 512 * pic.part) / 96;
    const at = FORGE.place('wings', word.at, long);
    const [hh, w] = [tall * at.scale * size, long * at.scale * size];
    const over = item.parts.length <= 12 ? 0.35 : 1.5;
    const out = {};
    for (const side of [1, -1]) {
      const pieces = item.parts.map((p, i) => [p, i]).filter(([p]) => sideOf(p) === side);
      pieces.forEach(([p, i], n) => {
        const middle = root + at.x * size;
        for (const face of [1, -1]) {
          // (seen from behind one reads towards −x: a body's space is turned upside down, its left hand is at +x)
          const [a, z] = [middle + (side * face * w) / 2, middle - (side * face * w) / 2];
          const lies = (j) => { const c = a + ((z - a) * (pic.ends[j] + pic.ends[j + 1])) / 2; return pieces.filter(([q], k) => k && Math.abs(q.x) <= c).length; };
          const letters = pic.ends.slice(1).map((t, j) => [pic.ends[j], t, lies(j)]);
          const mine = letters.filter((l) => l[2] === n);
          if (!mine.length) continue;
          const [t0, t1] = [mine[0][0], mine.at(-1)[1]];
          // (the letters on a piece beside the word's own one step a little away from the joint: bent towards us, they would lie on one another)
          const own = Math.round(letters.reduce((sum, l) => sum + l[2], 0) / letters.length);
          const aside = (n - own) * Math.max(face > 0 && over > 1 ? 0.45 * size : 0, Math.min(0.6 * size, (0.13 * w) / letters.length));
          const X = (t) => side * (a + (z - a) * t + aside) - p.x;
          const U = (t) => 0.5 + pic.part * (t - 0.5);
          const Y = (up) => -(at.y * size + up);
          (out[i] ??= { pic })[face] = pack([[[[X(t0), Y(hh / 2), face * over, U(t0), 0], [X(t1), Y(hh / 2), face * over, U(t1), 0], [X(t1), Y(-hh / 2), face * over, U(t1), 1], [X(t0), Y(-hh / 2), face * over, U(t0), 1]], [0, 0, face]]]);
        }
      });
    }
    return keep(written, key, out, 24);
  }

  /** One small picture that always faces us. */
  function putSprite(out, sprite, x, y, z, size, turnBy, st, color, glow) {
    const n = SPRITE_IDS.indexOf(sprite);
    const [cs, sn] = [Math.cos(turnBy) * size * 0.5, Math.sin(turnBy) * size * 0.5];
    const { right: R3, up: U3 } = st;
    const P = (a, b) => [x + R3[0] * a + U3[0] * b, y + R3[1] * a + U3[1] * b, z + R3[2] * a + U3[2] * b];
    const pts = [P(-cs - sn, -sn + cs), P(cs - sn, sn + cs), P(cs + sn, sn - cs), P(-cs + sn, -sn - cs)];
    const uv = [[n, 0], [n + 1, 0], [n + 1, 1], [n, 1]];
    const box = [(n + 0.01) / SPRITE_IDS.length, 0.01, (n + 0.99) / SPRITE_IDS.length, 0.99];
    out.room(1);
    for (const i of corner) out.put(...pts[i], uv[i][0] / SPRITE_IDS.length, uv[i][1], 0, 0, 0, color, glow, box);
  }
  /**
   * Specks given off by reforged things: each is born somewhere on the thing itself, drifts away and goes out. Where it was
   * born is kept (`kept`, by slot) – in the room, not on the thing: a pet that turns its head or blinks, a figure turned by
   * hand, a colour picked anew take no speck along. yaw: how the figure stands in the room now.
   */
  function putSpecks(out, spots, st, ms, kept, yaw) {
    if (!spots.length) return;
    out.batch(spriteSheet(), 'soft');
    const [cy, sy] = [Math.cos(yaw), Math.sin(yaw)];
    spots.forEach((spot, s) => {
      const kind = SPECK[spot.forge.specks];
      const sides = Math.floor((spot.to - spot.from) / 6);
      if (!kind || sides < 1) return;
      const tint = spot.forge.glow ? FORGE.light(spot.forge.pulse, spot.forge.glow, ms).color : spot.forge.color;
      const colors = tint && spot.forge.specks !== 'hearts' && spot.forge.specks !== 'leaves' ? [tint, kind.colors[0]] : kind.colors;
      if (!kept.has(spot.slot)) kept.set(spot.slot, []);
      const born = kept.get(spot.slot);
      for (let i = 0; i < spot.n; i++) {
        const life = 1500 + dice(i, 0, s) * 1500;
        const clock = ms / life + dice(i, 1, s);
        const turnNo = Math.floor(clock);
        const age = clock - turnNo;
        if (born[i]?.turnNo !== turnNo) born[i] = { turnNo, at: birth(out, spot.from, sides, i, turnNo, s, kind.rise < 0, cy, sy) };
        const [wx, wy, wz] = born[i].at;
        const drift = (dice(i, turnNo, s + 3) - 0.5) * 2;
        const aside = (dice(i, turnNo, s + 4) - 0.5) * 2;
        const far = age * (life / 1000);
        const x = wx + drift * kind.wide * far + Math.sin(ms / 420 + i) * 0.7 * Math.min(1, age * 4);
        const y = Math.min(FLOOR - 0.5, wy - kind.rise * far); // (what falls lies down on the floor and goes out there)
        const z = wz + aside * kind.wide * far * 0.6;
        const fade = Math.min(1, age * 6) * (1 - age) ** 0.7;
        const c = rgbOf(colors[Math.floor(dice(i, turnNo, s + 5) * colors.length)]);
        const lying = y >= FLOOR - 0.5 ? Math.max(0, (wy - (FLOOR - 0.5)) / kind.rise) : far; // (… and turns no more)
        putSprite(out, `${spot.forge.specks}~`, cy * x - sy * z, y, sy * x + cy * z, kind.size * (0.7 + 0.6 * dice(i, turnNo, s + 6)) * Math.min(1, 0.4 + age * 6), kind.spin * lying * (drift > 0 ? 1 : -1), st, [...c, fade], [...c, kind.glow * fade]);
      }
    });
  }
  /** A place on the thing for a new speck, in the room: the widest of a few sides – of what falls the highest one –, somewhere in its middle. */
  function birth(out, from, sides, i, turnNo, s, high, cy, sy) {
    const d = out.data;
    let best = null;
    for (let k = 0; k < 4; k++) {
      const o = (from + Math.floor(dice(i, turnNo, s + 20 + k) * sides) * 6) * STRIDE;
      const P = (n) => [d[o + n * STRIDE], d[o + n * STRIDE + 1], d[o + n * STRIDE + 2]];
      const [a, b, c] = [P(0), P(1), P(2)]; // (three corners of the side: a and c lie across)
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const v = [c[0] - b[0], c[1] - b[1], c[2] - b[2]];
      const wide = Math.hypot(...u) * Math.hypot(...v);
      const worth = high ? -a[1] + Math.min(wide, 6) * 0.2 : wide;
      if (best && worth <= best.worth) continue;
      const [p, q] = [0.15 + 0.7 * dice(i, turnNo, s + 30), 0.15 + 0.7 * dice(i, turnNo, s + 31)];
      best = { worth, at: [0, 1, 2].map((n) => a[n] + u[n] * p + v[n] * q) };
    }
    const [x, y, z] = best.at;
    // (snow and leaves come from a little over it, wider and nearer to us – else most of them fall behind it)
    const fall = high ? [(dice(i, turnNo, s + 33) - 0.5) * 7, 1 + 4 * dice(i, turnNo, s + 32), 3 * dice(i, turnNo, s + 34)] : [0, 0, 0];
    return [cy * x + sy * z + fall[0], y - fall[1], -sy * x + cy * z - fall[2]];
  }
  /** A hint of the trail: its own particles rising round and behind the feet, as if the player had just stopped. */
  function putTrail(out, trail, st, ms) {
    out.batch(spriteSheet(), 'soft');
    let n = 0;
    for (const p of trail.particles) {
      const [sprite, plain, glow] = TRAIL_SPRITE[p.type] ?? ['dot', 'ffffff', 0.4];
      const colors = trail.forge?.color ? [trail.forge.color] : p.colors?.length ? p.colors.map((c) => c.toString(16).padStart(6, '0')) : [plain];
      const many = Math.min(16, 5 + (p.count ?? 1) * 4);
      const falls = p.type === 'snowflake' || p.type === 'cherry';
      for (let i = 0; i < many; i++, n++) {
        const life = 1500 + dice(n, 0, 9) * 900;
        const clock = ms / life + dice(n, 1, 9);
        const turnNo = Math.floor(clock);
        const age = clock - turnNo;
        const a = dice(n, turnNo, 10) * TAU;
        const r = 4 + dice(n, turnNo, 11) * 11;
        const c = rgbOf(colors[(n + turnNo) % colors.length]);
        const fade = Math.min(1, age * 5) * (1 - age);
        const y = falls ? FLOOR - 7 * (1 - age) - 0.8 : FLOOR - 0.8 - dice(n, turnNo, 12) * 5 - age * 7;
        putSprite(out, sprite, Math.cos(a) * r, y, 3 + Math.sin(a) * r * 0.7, (p.size ?? 1.2) * 1.5 * (0.7 + 0.5 * dice(n, turnNo, 13)), 0, st, [...c, fade], [...c, glow * fade]);
      }
    }
  }

  /* ───────────── the one WebGL context ───────────── */

  const VERT = `
attribute vec3 aPos; attribute vec2 aUv; attribute vec3 aNor; attribute vec4 aCol; attribute vec4 aGlow; attribute vec4 aBox;
uniform mat4 uView; uniform mat4 uPlace; uniform mat4 uLamp; uniform float uLayer;
varying vec2 vUv; varying vec3 vNor; varying vec4 vCol; varying vec4 vGlow; varying vec4 vLamp; varying vec4 vBox; varying vec3 vAt;
void main() {
  vec4 p = uPlace * vec4(aPos, 1.0);
  vAt = p.xyz; vNor = (uPlace * vec4(aNor, 0.0)).xyz; vUv = aUv; vCol = aCol; vGlow = aGlow; vBox = aBox;
  vLamp = uLamp * vec4(p.xyz + vNor * 0.3, 1.0); // (asked a little above the side: a side never throws a shadow on itself – that was a grid of dots)
  gl_Position = uView * p;
  gl_Position.z -= uLayer * gl_Position.w; // (LAYER: nothing moves on the screen)
}`;
  /* uWay 0: the picture · 1: only what gives light (for the glow) · 2: depth from the lamp · 3: the shadow on the floor */
  const FRAG = `
precision highp float;
uniform sampler2D uPic; uniform sampler2D uDepth; uniform int uWay; uniform float uCut; uniform float uSelf; uniform mat4 uView; uniform float uLayer;
uniform vec3 uKeyDir; uniform vec3 uRimDir; uniform vec3 uSky; uniform vec3 uGround; uniform vec3 uKey; uniform vec3 uRim;
varying vec2 vUv; varying vec3 vNor; varying vec4 vCol; varying vec4 vGlow; varying vec4 vLamp; varying vec4 vBox; varying vec3 vAt;
vec4 deep(float d) { vec4 e = fract(d * vec4(1.0, 255.0, 65025.0, 16581375.0)); return e - e.yzww * vec4(1.0/255.0, 1.0/255.0, 1.0/255.0, 0.0); }
float depthAt(vec2 at) { return dot(texture2D(uDepth, at), vec4(1.0, 1.0/255.0, 1.0/65025.0, 1.0/16581375.0)); }
float inLight(float slope) {
  vec3 p = vLamp.xyz * 0.5 + 0.5; float bias = 0.0035 + 0.006 * slope; float s = 0.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) s += step(p.z - bias, depthAt(p.xy + vec2(float(x), float(y)) * 0.0021));
  return s / 9.0;
}
void main() {
  vec4 c = texture2D(uPic, clamp(vUv, vBox.xy, vBox.zw)) * vCol; // (never outside the side's own pixels)
  if (c.a < uCut) discard;
  // A side seen almost from its edge is less than a pixel wide, and drawn without a graphics card its depth there is a guess:
  // hidden sides (of the head under a helmet, of the skin's second layer) came through as thin lines. What claims to lie
  // deeper than it does is left out. (Only that way round: the other half are real, almost flat sides – the top of a flipper.)
  if (uWay < 2) {
    vec4 q = uView * vec4(vAt, 1.0);
    if (gl_FragCoord.z - 0.5 - 0.5 * (q.z / q.w - uLayer) > 0.0003) discard;
  }
  if (uWay == 2) { gl_FragColor = deep(gl_FragCoord.z); return; }
  if (uWay == 3) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
  float lum = dot(c.rgb, vec3(0.3, 0.55, 0.15));
  bool own = vGlow.a < 0.0;
  if (uWay == 1) {
    vec3 e = own ? c.rgb * -vGlow.a : vGlow.rgb * vGlow.a * (0.22 + 0.5 * lum);
    gl_FragColor = vec4(e * c.a, c.a); return;
  }
  vec3 light = vec3(1.0);
  if (dot(vNor, vNor) > 0.1) {
    vec3 n = normalize(vNor);
    float k = max(0.0, dot(n, uKeyDir));
    float s = uSelf > 0.5 ? mix(0.34, 1.0, inLight(1.0 - k)) : 1.0;
    light = mix(uGround, uSky, 0.5 - 0.5 * n.y) * (0.6 + 0.4 * s) + uKey * k * s + uRim * max(0.0, dot(n, uRimDir));
  }
  vec3 rgb = c.rgb * light;
  if (!own) rgb = mix(rgb, c.rgb * (0.8 + 0.25 * vGlow.rgb) + vGlow.rgb * 0.16 * lum, min(1.0, vGlow.a) * 0.8);
  gl_FragColor = vec4(rgb * c.a, c.a);
}`;
  const FLAT_VERT = `
attribute vec2 aCorner; uniform mat4 uAt; uniform vec4 uBox; varying vec2 vAt;
void main() { vAt = aCorner * 0.5 + 0.5; gl_Position = uAt * vec4(uBox.x + aCorner.x * uBox.z, uBox.y, aCorner.y * uBox.w, 1.0); }`;
  const SCREEN_VERT = `
attribute vec2 aCorner; varying vec2 vAt; void main() { vAt = aCorner * 0.5 + 0.5; gl_Position = vec4(aCorner, 0.0, 1.0); }`;
  const BLUR_FRAG = `
precision mediump float; uniform sampler2D uPic; uniform vec2 uStep; varying vec2 vAt;
void main() {
  vec4 c = texture2D(uPic, vAt) * 0.227;
  c += (texture2D(uPic, vAt + uStep * 1.385) + texture2D(uPic, vAt - uStep * 1.385)) * 0.316;
  c += (texture2D(uPic, vAt + uStep * 3.231) + texture2D(uPic, vAt - uStep * 3.231)) * 0.0705;
  gl_FragColor = c;
}`;
  const LAY_FRAG = `
precision mediump float; uniform sampler2D uPic; uniform sampler2D uWide; uniform float uHow; varying vec2 vAt;
void main() {
  vec3 e = (texture2D(uPic, vAt).rgb * 0.75 + texture2D(uWide, vAt).rgb * 0.95) * uHow;
  e = 1.0 - exp(-e * 1.25);
  gl_FragColor = vec4(e, max(e.r, max(e.g, e.b)));
}`;
  const FLOOR_FRAG = `
precision mediump float; uniform sampler2D uPic; uniform float uHow; uniform vec3 uBlob; varying vec2 vAt;
void main() {
  vec2 d = (vAt - 0.5) * 2.0;
  float a = texture2D(uPic, vAt).a * uHow * smoothstep(1.0, 0.45, length(d));
  float b = uBlob.z * smoothstep(1.0, 0.1, length(d * vec2(uBlob.x, uBlob.y)));
  gl_FragColor = vec4(0.03, 0.01, 0.0, 1.0) * (1.0 - (1.0 - a) * (1.0 - b));
}`;

  let R = null;
  let broken = 0;
  let releaseTimer = 0;
  const stats = { made: 0, freed: 0, frames: 0, build: 0, draw: 0 };
  /** 2: everything · 1: no shadows on itself · 0: no glow round things either, one pixel per point. slow: every second frame. */
  const tune = { quality: 2, slow: false, fixed: false };

  /** The renderer when it is there; null: there is none yet – it is being made, and what waits for it is drawn then. */
  function renderer() {
    clearTimeout(releaseTimer);
    releaseTimer = 0;
    if (R) return R;
    if (broken < 3)
      warm().then((r) => {
        if (!r) return;
        for (const st of stages) st.dirty = true;
        kick();
      });
    return null;
  }

  let warming = null;
  /**
   * Makes the renderer without holding up the window. The graphics driver needs a good part of a second for the four programs
   * when it sees them for the first time; asked for the result at once, the whole launcher would stand still that long. So all
   * four are handed over first, and looked at only when the driver says they are done.
   */
  function warm() {
    if (R) return Promise.resolve(R);
    if (broken >= 3) return Promise.resolve(null);
    return (warming ??= makeRenderer().finally(() => (warming = null)));
  }

  async function makeRenderer() {
    try {
      const canvas = canvasOf(16, 16);
      const opts = { alpha: true, antialias: true, depth: true, stencil: false, premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: 'low-power' };
      const gl = canvas.getContext('webgl', opts) || canvas.getContext('experimental-webgl', opts);
      if (!gl) throw new Error('no WebGL');
      const begin = (vs, fs) => {
        const p = gl.createProgram();
        const shaders = [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].map(([type, src]) => {
          const s = gl.createShader(type);
          gl.shaderSource(s, src);
          gl.compileShader(s);
          gl.attachShader(p, s);
          return s;
        });
        gl.linkProgram(p);
        return { p, shaders };
      };
      const make = ({ p, shaders }) => {
        if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(shaders.map((s) => gl.getShaderInfoLog(s)).find(Boolean) || gl.getProgramInfoLog(p) || 'program');
        const out = { p, a: {}, u: {} };
        for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES); i++) out.a[gl.getActiveAttrib(p, i).name] = gl.getAttribLocation(p, gl.getActiveAttrib(p, i).name);
        for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) out.u[gl.getActiveUniform(p, i).name] = gl.getUniformLocation(p, gl.getActiveUniform(p, i).name);
        return out;
      };
      const target = (w, hh, smooth, depth) => {
        const tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, hh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, smooth ? gl.LINEAR : gl.NEAREST], [gl.TEXTURE_MAG_FILTER, smooth ? gl.LINEAR : gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
        const fb = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
        if (depth) {
          const rb = gl.createRenderbuffer();
          gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
          gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, hh);
          gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        return { tex, fb, w, h: hh };
      };
      const parallel = gl.getExtension('KHR_parallel_shader_compile');
      const programs = [begin(VERT, FRAG), begin(SCREEN_VERT, BLUR_FRAG), begin(SCREEN_VERT, LAY_FRAG), begin(FLAT_VERT, FLOOR_FRAG)];
      gl.flush();
      const since = performance.now();
      while (parallel && performance.now() - since < 8000 && !gl.isContextLost() && !programs.every(({ p }) => gl.getProgramParameter(p, parallel.COMPLETION_STATUS_KHR))) await new Promise((done) => setTimeout(done, 12));
      const [main, blur, lay, floor] = programs.map(make);
      const r = { canvas, gl, textures: new Map(), main, blur, lay, floor };
      r.depth = target(512, 512, false, true);
      r.shade = [target(128, 128, true, false), target(128, 128, true, false)];
      r.glow = [target(256, 256, true, true), target(256, 256, true, false)];
      r.wide = [target(96, 96, true, false), target(96, 96, true, false)];
      // (what stands in for the depth picture while that very picture is being drawn)
      r.none = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, r.none);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
      r.buf = gl.createBuffer();
      r.quad = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, r.quad);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);
      canvas.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        if (R === r) R = null; // the next frame makes a new one
      });
      // a computer that draws without a graphics card: a calmer picture from the start
      const info = gl.getExtension('WEBGL_debug_renderer_info');
      r.name = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : '');
      if (!tune.fixed && /swiftshader|llvmpipe|softpipe|basic render/i.test(r.name)) Object.assign(tune, { quality: Math.min(tune.quality, 1), slow: true });
      stats.made += 1;
      R = r;
      return r;
    } catch (err) {
      broken += 1;
      if (broken >= 3) console.warn('figure3d', err?.message ?? err);
      return null;
    }
  }
  /** Lets the context go (Chromium keeps only a few) – the pictures on the page are copies and stay. */
  function release() {
    clearTimeout(releaseTimer);
    releaseTimer = 0;
    if (!R) return;
    const r = R;
    R = null;
    stats.freed += 1;
    r.gl.getExtension('WEBGL_lose_context')?.loseContext();
    r.canvas.width = 1;
    r.canvas.height = 1;
  }
  const releaseSoon = () => {
    clearTimeout(releaseTimer);
    const from = performance.now();
    const look = () => {
      if (held() || performance.now() - from > KEEP_MS) return release();
      releaseTimer = setTimeout(look, RELEASE_MS);
      return undefined;
    };
    releaseTimer = setTimeout(look, RELEASE_MS);
  };
  function textureOf(r, pic) {
    const kept = r.textures.get(pic.canvas);
    if (kept) return kept;
    const gl = r.gl;
    // pictures of a colour that is being picked come and go: the oldest make room
    if (r.textures.size > 90) {
      const [old, tex] = r.textures.entries().next().value;
      gl.deleteTexture(tex);
      r.textures.delete(old);
    }
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, pic.canvas);
    const f = pic.smooth ? gl.LINEAR : gl.NEAREST;
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, f], [gl.TEXTURE_MAG_FILTER, f], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    r.textures.set(pic.canvas, tex);
    return tex;
  }

  /* ───────────── the room's light ───────────── */

  const norm = (v) => {
    const n = Math.hypot(...v);
    return v.map((x) => x / n);
  };
  /** Towards the light: from the upper left in front; the room's own light (a window, a fire) from behind on the right. */
  const KEY = norm([-0.5, -0.78, -0.62]);
  const RIM = norm([0.62, -0.42, 0.66]);
  const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
  const LIGHT = 'ffd2a0';
  /** The colours of the light in a room whose picture is lit by `light` (a hex colour). */
  function lightOf(light) {
    const l = rgbOf(FORGE?.hex(light) ?? LIGHT);
    const white = [1, 1, 1];
    return { sky: mix(white, l, 0.28).map((v) => v * 0.63), ground: mix(l, [0.35, 0.14, 0.05], 0.35).map((v) => v * 0.36), key: mix(white, l, 0.24).map((v) => v * 0.78), rim: l.map((v) => v * 0.95) };
  }

  /* ───────────── one frame ───────────── */

  const frameData = collector();
  const place = new Float32Array(16);
  const viewM = new Float32Array(16);
  const lampM = new Float32Array(16);
  const dropM = new Float32Array(16);

  /** Draws a stage at a moment (ms) into the context's own canvas (its top left w × h pixels). False: no context. */
  function render(st, w, hh, ms) {
    const r = renderer();
    if (!r) return false;
    const gl = r.gl;
    const t0 = performance.now();
    const yaw = st.yaw + st.spin;
    M.turn(M.id(place), 0, yaw, 0);
    // the camera's right and up as the figure itself sees them (the specks turn to us)
    const [cy, sy, cp, sp] = [Math.cos(yaw), Math.sin(yaw), Math.cos(st.pitch), Math.sin(st.pitch)];
    st.right = [cy, 0, sy];
    st.up = [-sp * sy, -cp, sp * cy];
    st.eye = [FAR * cp * sy, FLOOR - FAR * sp, -FAR * cp * cy];
    build(st.fig, st, ms, frameData);
    const t1 = performance.now();

    if (r.canvas.width < w || r.canvas.height < hh) {
      r.canvas.width = Math.max(r.canvas.width, w);
      r.canvas.height = Math.max(r.canvas.height, hh);
    }
    const bottom = r.canvas.height - hh;
    // the camera: tilted down a little, a real perspective, the feet where the layout wants them.
    // X = x · Y = (y − FLOOR)·c − z·n · Z = (y − FLOOR)·n + z·c · W = 1 + Z / FAR
    const s = st.s * (w / st.w);
    const [kx, ky] = [(2 * s) / w, (2 * s) / hh];
    const [fx, fy] = [(2 * st.fx) / st.w - 1, 1 - (2 * st.fy) / st.h];
    const Y = [0, cp, -sp, -FLOOR * cp];
    const Z = [0, sp, cp, -FLOOR * sp];
    for (let i = 0; i < 4; i++) {
      const W = Z[i] / FAR + (i === 3 ? 1 : 0);
      viewM[i * 4] = (i === 0 ? kx : 0) + fx * W;
      viewM[i * 4 + 1] = -Y[i] * ky + fy * W;
      viewM[i * 4 + 2] = Z[i] / 150;
      viewM[i * 4 + 3] = W;
    }

    gl.bindBuffer(gl.ARRAY_BUFFER, r.buf);
    gl.bufferData(gl.ARRAY_BUFFER, frameData.data.subarray(0, frameData.count * STRIDE), gl.DYNAMIC_DRAW);
    const P = r.main;
    const figure = () => {
      gl.useProgram(P.p);
      gl.bindBuffer(gl.ARRAY_BUFFER, r.buf);
      let off = 0;
      for (const [name, size] of [['aPos', 3], ['aUv', 2], ['aNor', 3], ['aCol', 4], ['aGlow', 4], ['aBox', 4]]) {
        gl.enableVertexAttribArray(P.a[name]);
        gl.vertexAttribPointer(P.a[name], size, gl.FLOAT, false, STRIDE * 4, off);
        off += size * 4;
      }
      gl.uniform1i(P.u.uPic, 0);
      gl.uniform1i(P.u.uDepth, 1);
    };
    const batches = (ways, before = null) => {
      gl.activeTexture(gl.TEXTURE0);
      for (const b of frameData.batches) {
        if (!b.count || !ways.includes(b.way)) continue;
        before?.(b);
        gl.uniform1f(P.u.uLayer, tune.layers === false ? 0 : (b.layer ?? 0) * LAYER_STEP);
        gl.bindTexture(gl.TEXTURE_2D, textureOf(r, b.pic));
        gl.drawArrays(gl.TRIANGLES, b.from, b.count);
      }
    };
    const into = (t, x = 0, y = 0, ww = t?.w ?? w, wh = t?.h ?? hh) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, t?.fb ?? null);
      gl.viewport(x, y, ww, wh);
    };
    const wipe = (depth = true) => {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | (depth ? gl.DEPTH_BUFFER_BIT : 0));
    };
    const screen = (prog) => {
      gl.useProgram(prog.p);
      gl.bindBuffer(gl.ARRAY_BUFFER, r.quad);
      gl.enableVertexAttribArray(prog.a.aCorner);
      gl.vertexAttribPointer(prog.a.aCorner, 2, gl.FLOAT, false, 0, 0);
    };
    const blur = (from, to, step) => {
      screen(r.blur);
      gl.uniform1i(r.blur.u.uPic, 0);
      gl.activeTexture(gl.TEXTURE0);
      for (const [a, b, x, y] of [[from, to, step, 0], [to, from, 0, step]]) {
        into(b);
        gl.bindTexture(gl.TEXTURE_2D, a.tex);
        gl.uniform2f(r.blur.u.uStep, x / a.w, y / a.h);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      }
    };
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, r.none);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.CULL_FACE);
    gl.depthFunc(gl.LEQUAL);
    gl.clearDepth(1);
    gl.depthMask(true);

    // 1. the shadow on the floor: everything pressed flat along the room's light (it comes from behind: towards us)
    const REACH = Math.max(18, st.reach + st.air);
    if (st.shadow) {
      const [lx, lz] = [RIM[0] / RIM[1], RIM[2] / RIM[1]].map((v, i) => v * (i ? 0.62 : 0.34));
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      into(r.shade[0]);
      wipe(false);
      figure();
      // x' = x + (FLOOR − y)·lx, z' = z + (FLOOR − y)·lz, seen from above
      dropM.set([1 / REACH, 0, 0, 0, -lx / REACH, -lz / REACH, 0, 0, 0, 1 / REACH, 0, 0, (FLOOR * lx) / REACH, (FLOOR * lz) / REACH, 0, 1]);
      gl.uniformMatrix4fv(P.u.uView, false, dropM);
      gl.uniformMatrix4fv(P.u.uPlace, false, place);
      gl.uniformMatrix4fv(P.u.uLamp, false, dropM);
      gl.uniform1i(P.u.uWay, 3);
      gl.uniform1f(P.u.uCut, 0.4);
      gl.uniform1f(P.u.uSelf, 0);
      batches(['solid']);
      blur(r.shade[0], r.shade[1], 1.1);
    }

    // 2. what the figure's own parts hide from the light
    const self = tune.quality >= 2;
    if (self) {
      // looking along the light: right, down and forward of the lamp
      const f = KEY.map((v) => -v);
      const right = norm([f[2], 0, -f[0]]);
      const down = [f[1] * right[2] - f[2] * right[1], f[2] * right[0] - f[0] * right[2], f[0] * right[1] - f[1] * right[0]];
      const [span, mid] = [st.reach + 6, 6];
      for (const [i, v] of [[0, right], [1, down], [2, f]]) {
        for (let c = 0; c < 3; c++) lampM[c * 4 + i] = v[c] / span;
        lampM[12 + i] = (-v[1] * mid) / span;
      }
      lampM[3] = lampM[7] = lampM[11] = 0;
      lampM[15] = 1;
      gl.disable(gl.BLEND);
      gl.enable(gl.DEPTH_TEST);
      into(r.depth);
      gl.clearColor(1, 1, 1, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      figure();
      gl.uniformMatrix4fv(P.u.uView, false, lampM);
      gl.uniformMatrix4fv(P.u.uPlace, false, place);
      gl.uniform1i(P.u.uWay, 2);
      gl.uniform1f(P.u.uCut, 0.4);
      batches(['solid']);
    }

    // 4a. only what gives light, small, then blurred (drawn before the picture – it needs its own frame)
    const glowing = tune.quality >= 1 && st.fig.glows;
    if (glowing) {
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      into(r.glow[0]);
      wipe();
      figure();
      gl.uniformMatrix4fv(P.u.uView, false, viewM);
      gl.uniformMatrix4fv(P.u.uPlace, false, place);
      gl.uniform1i(P.u.uWay, 1);
      gl.uniform1f(P.u.uCut, 0.1);
      batches(['solid', 'lit', 'clear', 'soft'], (b) => gl.depthMask(b.way !== 'soft'));
      gl.depthMask(true);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      blur(r.glow[0], r.glow[1], 1);
      blur(r.glow[0], r.glow[1], 1.8);
      // wider and softer still, from the blurred one
      into(r.wide[0]);
      gl.bindTexture(gl.TEXTURE_2D, r.glow[0].tex);
      gl.uniform2f(r.blur.u.uStep, 1 / 256, 1 / 256);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      blur(r.wide[0], r.wide[1], 1.4);
      blur(r.wide[0], r.wide[1], 2.4);
    }

    // 3. the picture
    into(null, 0, bottom, w, hh);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, bottom, w, hh);
    wipe();
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.DEPTH_TEST);
    if (st.shadow) {
      screen(r.floor);
      gl.uniformMatrix4fv(r.floor.u.uAt, false, viewM);
      gl.uniform4f(r.floor.u.uBox, 0, FLOOR, REACH, REACH);
      gl.uniform1i(r.floor.u.uPic, 0);
      gl.uniform1f(r.floor.u.uHow, 0.5 * st.shadow);
      gl.uniform3f(r.floor.u.uBlob, REACH / 8.5, REACH / 6.2, 0.5 * st.shadow);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, r.shade[0].tex);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }
    gl.enable(gl.DEPTH_TEST);
    figure();
    gl.uniformMatrix4fv(P.u.uView, false, viewM);
    gl.uniformMatrix4fv(P.u.uPlace, false, place);
    gl.uniformMatrix4fv(P.u.uLamp, false, lampM);
    gl.uniform1i(P.u.uWay, 0);
    gl.uniform1f(P.u.uSelf, self ? 1 : 0);
    gl.uniform3fv(P.u.uKeyDir, KEY);
    gl.uniform3fv(P.u.uRimDir, RIM);
    gl.uniform3fv(P.u.uSky, st.light.sky);
    gl.uniform3fv(P.u.uGround, st.light.ground);
    gl.uniform3fv(P.u.uKey, st.light.key);
    gl.uniform3fv(P.u.uRim, st.light.rim);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, r.depth.tex);
    batches(['solid', 'lit', 'clear', 'soft'], (b) => {
      gl.uniform1f(P.u.uCut, b.way === 'solid' ? 0.1 : 0.01);
      gl.depthMask(b.way !== 'soft');
    });
    gl.depthMask(true);
    // 4b. the light of what glows, laid over (as bright as it is solid: it reads the same over any room)
    if (glowing) {
      gl.disable(gl.DEPTH_TEST);
      screen(r.lay);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, r.glow[0].tex);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, r.wide[0].tex);
      gl.uniform1i(r.lay.u.uPic, 0);
      gl.uniform1i(r.lay.u.uWide, 1);
      // Over the figure only a little of it, as light on light – so what glows keeps its colours and its drawing (a brown dog
      // in a blue light stays brown) –, round it all of it.
      gl.uniform1f(r.lay.u.uHow, 0.42);
      gl.blendFuncSeparate(gl.ONE_MINUS_DST_COLOR, gl.ONE, gl.ZERO, gl.ONE);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.uniform1f(r.lay.u.uHow, 1.75);
      gl.blendFuncSeparate(gl.ONE_MINUS_DST_ALPHA, gl.ONE, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.activeTexture(gl.TEXTURE0);
    }
    gl.disable(gl.SCISSOR_TEST);
    stats.frames += 1;
    stats.build += t1 - t0;
    stats.draw += performance.now() - t1;
    return true;
  }

  /* ───────────── stages on the page ───────────── */

  const held = () => document.hidden || document.documentElement.classList.contains('fx-hold');
  const lessMotion = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const dpr = () => (tune.quality < 1 ? 1 : Math.max(1, Math.min(2, window.devicePixelRatio || 1)));
  const stages = new Set();
  let raf = 0;
  let watching = null;
  let odd = false;
  const mouse = { x: 0, y: 0, at: -1e9 };

  /** How far the figure's things reach: round its middle and above its head (skin pixels) – measured from built frames. */
  function measure(st) {
    const probe = collector();
    Object.assign(st, { right: [1, 0, 0], up: [0, -1, 0] });
    let [reach, top, low] = [9, -9, FLOOR];
    const item = [Infinity, -Infinity, Infinity, -Infinity]; // the item in the hand as we see it: left, right, top, bottom
    const [cy, sy] = [Math.cos(st.yaw), Math.sin(st.yaw)];
    st.item = null;
    for (const ms of st.emote ? [0, 400, 800, 1200, 1700, 2300].map((v) => st.emote.from + 300 + v) : [0, 900, 1700]) {
      const { things } = build(st.fig, st, ms, probe);
      for (let i = 0; i < things * STRIDE; i += STRIDE) {
        const [x, y, z] = [probe.data[i], probe.data[i + 1], probe.data[i + 2]];
        if (st.item && i >= st.item[0] * STRIDE && i < st.item[1] * STRIDE) {
          const across = cy * x + sy * z;
          Object.assign(item, [Math.min(item[0], across), Math.max(item[1], across), Math.min(item[2], y), Math.max(item[3], y)]);
        }
        reach = Math.max(reach, Math.hypot(x, z));
        top = Math.min(top, y);
        low = Math.max(low, y);
      }
    }
    if (st.fig.pet) {
      st.petTop = FLOOR;
      for (let i = st.petFrom[0] * STRIDE; i < st.petFrom[1] * STRIDE; i += STRIDE) st.petTop = Math.min(st.petTop, probe.data[i + 1]);
    }
    const worn = [...st.fig.pieces, st.fig.cape, st.fig.main, st.fig.off, st.fig.pet].filter(Boolean);
    const glows = Boolean(st.fig.trail) || probe.batches.some((b) => b.way !== 'solid') || worn.some((p) => p.forge?.glow || p.forge?.specks || p.item?.parts.some((q) => q.lit));
    st.fig.glows = glows;
    Object.assign(st, { reach, top, low, air: glows ? 7 : 3, itemBox: item[1] > item[0] ? item : null });
    // over the head: the hat and the halo (the title stands above them)
    const hat = tallest(st.fig);
    const halo = st.fig.pieces.find((p) => p.slot === 'halo')?.item;
    const lift = haloLift(hat, halo);
    st.crown = Math.min(-8.5, hat ? hat.top : 0, halo ? halo.top + lift : 0);
  }
  /** A pet with a name of its own („Przekuwanie”): the letters over it – a word on the page, so it is as sharp as any other. */
  function petName(st) {
    const f = st.fig?.pet?.forge;
    if (!f?.name || st.near) return void (st.named?.remove(), (st.named = null));
    if (!st.named) st.host.append((st.named = h('span.fig3-name', { 'aria-hidden': 'true' })));
    if (st.named.textContent !== f.name) st.named.textContent = f.name;
    st.named.style.setProperty('--c', `#${f.tint ?? 'ffffff'}`);
    st.named.style.fontFamily = f.font ? `${family(f.font)}, Montserrat, sans-serif` : '';
    st.named.style.fontWeight = f.font ? '400' : '';
    // where the pet's head ends, as render() puts it on the canvas
    const P = st.pet;
    const turn = P.home === undefined ? st.yaw + st.spin : P.home;
    const [x, z] = [Math.cos(turn) * P.x + Math.sin(turn) * P.z, -Math.sin(turn) * P.x + Math.cos(turn) * P.z];
    const [cp, sp, y] = [Math.cos(st.pitch), Math.sin(st.pitch), (st.petTop ?? 0) - FLOOR];
    const w = 1 + (y * sp + z * cp) / FAR;
    const at = `translate(${(st.left + st.fx + (st.s * x) / w).toFixed(1)}px,${(st.topPx + st.fy + (st.s * (y * cp - z * sp)) / w - 3).toFixed(1)}px) translate(-50%,-100%)`;
    if (st.namedAt !== at) st.named.style.transform = st.namedAt = at;
    st.named.style.fontSize = `${clamp(st.s * 2.7, 9.5, 20).toFixed(1)}px`;
  }
  /** The canvas and where the feet are in it, from the size of the figure: st.s = page pixels per skin pixel. */
  function layout(st) {
    if (!st.fig) return false;
    const box = st.feet ? feetBox(st) : st.anchored ? anchorBox(st) : ownBox(st);
    if (!box || !(box.s > 0.4)) return false;
    const pad = st.air;
    const x = (Math.max(st.reach, st.layer?.reach ?? 0) + pad) * box.s;
    const above = (FLOOR - st.top + (st.layer?.rise ?? 0) + pad) * box.s;
    const below = Math.max(9, 5 + st.reach * 0.3) * box.s;
    const w = Math.ceil(x * 2);
    const hh = Math.ceil(above + below);
    if (st.w !== w || st.h !== hh || st.s !== box.s) {
      Object.assign(st, { w, h: hh, s: box.s, fx: x, fy: above });
      Object.assign(st.canvas.style, { width: `${w}px`, height: `${hh}px` });
    }
    const [left, topPx] = [Math.round(box.x - x), Math.round(box.y - above)];
    if (st.left !== left || st.topPx !== topPx) {
      Object.assign(st, { left, topPx });
      Object.assign(st.canvas.style, { left: `${left}px`, top: `${topPx}px` });
    }
    const vars = `${Math.round(box.x)}|${Math.round(box.y)}|${Math.round(box.y - (FLOOR - st.crown) * box.s)}|${box.s.toFixed(3)}`;
    if (st.vars !== vars) {
      st.vars = vars;
      ['--fig-x', '--fig-y', '--fig-head', '--fig-s'].forEach((name, i) => st.host.style.setProperty(name, `${vars.split('|')[i]}px`));
      st.host.dispatchEvent(new CustomEvent('figure:head')); // (a nickname outside the host goes over the hat or the halo)
    }
    return true;
  }
  /** Without an anchor: the figure stands in its host – as big as fits (st.fill of its height for the body), feet near the bottom. */
  function ownBox(st) {
    const [w, hh] = [st.host.clientWidth, st.host.clientHeight];
    if (!(w > 10 && hh > 10)) return null;
    if (st.near && st.itemBox) {
      // the item alone, in the middle of the box
      const [x0, x1, y0, y1] = st.itemBox;
      const s = Math.min((w * 0.86) / (x1 - x0), (hh * 0.86) / (y1 - y0));
      return { s, x: w / 2 - ((x0 + x1) / 2) * s, y: hh / 2 + (FLOOR - (y0 + y1) / 2) * s };
    }
    const s = Math.min((hh * st.fill) / HEIGHT, (hh * 0.93) / (FLOOR - st.top + 4), (w * 0.98) / (2 * (st.reach + (st.tight ? 0 : 2))));
    return { s, x: w * (st.at?.[0] ?? 0.5), y: hh * (st.at?.[1] ?? 0.92) };
  }
  /** anchor 'feet': the host is a box round the figure – its feet at the middle of the lower edge, the body two thirds of it. */
  const feetBox = (st) => (st.host.clientHeight > 10 ? { s: st.host.clientHeight / 1.5 / HEIGHT, x: st.host.clientWidth / 2, y: st.host.clientHeight } : null);
  /** With an anchor (shares of the room's picture): where that spot is now, in the host. */
  function anchorBox(st) {
    const a = typeof st.anchor === 'function' ? st.anchor() : st.anchor;
    const pic = a && pictureBox();
    if (!pic) return null;
    const host = st.host.getBoundingClientRect();
    return { s: (a.h * pic.h) / HEIGHT, x: pic.x + a.x * pic.w - host.left, y: pic.y + a.y * pic.h - host.top };
  }
  /** A place for a figure in a rendered room (assets/scenes/scenes.js): { anchor, yaw, light, pet? } – the first of `names` it has; null: none. */
  function spot(scene, ...names) {
    const room = window.HS_SCENES?.[scene];
    const at = names.map((n) => room?.figures?.[n]).find(Boolean) ?? (names.includes('main') ? room?.figure : null);
    if (!at) return null;
    // (a narrow window cuts the sides of the picture off: a figure at the side then stands a little further in, never under the rail)
    const inside = () => {
      const pic = pictureBox();
      if (!pic) return at;
      const half = (at.h * pic.h) / HEIGHT * 11;
      const x = clamp(pic.x + at.x * pic.w, 104 + half, innerWidth - 22 - half);
      return { ...at, x: (x - pic.x) / pic.w };
    };
    // (a room may have a place of its own for the pet: in skin pixels from the player, as mount() takes it)
    const pet = names.includes('main') ? room.figures?.pet : null;
    const per = HEIGHT / at.h;
    return { anchor: inside, yaw: at.yaw ?? 0, light: room.light ?? null, ...(pet && { pet: { x: ((pet.x - at.x) * 16 * per) / 9, z: -((pet.y - at.y) * per) / Math.sin(PITCH), yaw: pet.yaw ?? 0, home: at.yaw ?? 0 } }) };
  }
  /** Where the room's picture (16 : 9, object-fit: cover) lies in the window. */
  function pictureBox() {
    // (where the picture lies at rest – it drifts a little after the mouse, and the figures drift with it: see drift())
    const el = document.querySelector('#scene .scene-pics');
    const box = el ? { left: el.offsetLeft, top: el.offsetTop, width: el.offsetWidth, height: el.offsetHeight } : { left: 0, top: 0, width: innerWidth, height: innerHeight };
    if (!(box.width > 10)) return null;
    const k = Math.max(box.width / 16, box.height / 9);
    const [w, hh] = [k * 16, k * 9];
    return { x: box.left + (box.width - w) / 2, y: box.top + (box.height - hh) / 2, w, h: hh };
  }

  /** One frame of a stage (now 0: the still picture). */
  function paint(st, now) {
    if (!st.fig || !layout(st)) return;
    // (a figure drawn with more points than it needs is only slower)
    const k = Math.min(dpr(), Math.sqrt(MOST / (st.w * st.h)));
    const w = Math.max(2, Math.round(st.w * k));
    const hh = Math.max(2, Math.round(st.h * k));
    if (st.canvas.width !== w || st.canvas.height !== hh) Object.assign(st.canvas, { width: w, height: hh });
    // the head follows the mouse a little
    const sees = st.follow && now && now - mouse.at < 6000 && Math.cos(st.yaw + st.spin) > 0.2;
    const to = sees ? [clamp((mouse.x - (st.hostX + st.left + st.fx)) / 700, -1, 1) * -0.42, clamp((mouse.y - (st.hostY + st.topPx + st.fy - 28 * st.s)) / 600, -1, 1) * 0.2] : [0, 0];
    const ease = now ? 0.09 : 1;
    st.head = [st.head[0] + (to[0] - st.head[0]) * ease, st.head[1] + (to[1] - st.head[1]) * ease];
    if (!render(st, w, hh, now ? now - st.t0 : STILL)) return;
    const g = st.canvas.getContext('2d');
    g.clearRect(0, 0, w, hh);
    g.drawImage(R.canvas, 0, 0, w, hh, 0, 0, w, hh);
    petName(st);
    st.painted += 1;
    if (st.painted === 1) st.host.classList.add('figured');
  }
  const STILL = 640; // (a moment that looks good standing still)

  let last = 0; // when the loop's last frame was – 0: it has just begun
  let drew = false; // a figure was drawn in it
  let restTill = 0;
  const gaps = [];
  /** Too slow for this computer for a while: a step down in what is drawn. */
  function pace(now) {
    const gap = last ? now - last : 0;
    last = now;
    // A frame with the figure in it that kept the whole window waiting: the window gets its time back before the next one,
    // so on a computer without a graphics card the figure moves in slow steps and everything else stays quick.
    if (drew && gap > 45) restTill = now + Math.min(900, gap * 2.5);
    drew = false;
    if (tune.fixed || !gap || gap > 2000) return; // (the loop has just begun again, or the window was away)
    gaps.push(gap);
    if (gaps.length < 50) return;
    const mid = gaps.sort((a, b) => a - b)[25];
    gaps.length = 0;
    if (mid < 24) return;
    if (tune.quality > 0) tune.quality -= 1;
    else tune.slow = true;
  }
  function tick(now) {
    raf = 0;
    let moving = false;
    odd = !odd;
    pace(now);
    for (const st of stages) {
      if (!st.host.isConnected) {
        if (st.seen || now - st.born > 10000) stages.delete(st);
        else moving = true;
        continue;
      }
      st.seen = true;
      if (st.still) {
        settle(st);
        continue;
      }
      moving = true;
      if (st.stroll && now > st.stroll) halt(st);
      drift(st);
      if (st.painted && (now < restTill || (tune.slow && odd))) continue;
      // Standing and breathing it needs 30 pictures a second, not one with every beat of the screen: each of them makes the
      // graphics card draw the whole window again, glass and all. Turned by hand, walking, playing an emote or looking
      // after the mouse: up to 75.
      const calm = !st.dragging && !st.back && Math.abs(st.push) < 0.0004 && !st.emote && st.pose !== 'walk' && !st.layer?.leaping && now - mouse.at > 1500;
      if (st.painted && now - st.shown < (calm ? 31 : 12.5)) continue;
      st.shown = now;
      st.t0 ||= now - STILL;
      if (Math.abs(st.push) > 0.0004 && !st.dragging) {
        st.spin += st.push;
        st.push *= 0.93;
      }
      if (st.back && !st.dragging) {
        st.spin += (0 - st.spin) * 0.12;
        if (Math.abs(st.spin) < 0.004) Object.assign(st, { spin: 0, back: false });
      }
      paint(st, now);
      drew = true;
    }
    if (drew) HS.scene?.along?.(now); // the embers behind it move in the same picture
    if (moving && !held()) raf = requestAnimationFrame(tick);
    else rest();
  }
  /** The walk is over (or something else is played): the figure stands again. */
  function halt(st) {
    Object.assign(st, { stroll: 0, asked: null, emote: null, dirty: true });
    if (st.fig) measure(st);
  }
  /** A picture that may not move gets its frame when something about it changed. */
  function settle(st) {
    if (!st.dirty || !st.host.isConnected || !st.fig) return;
    st.dirty = false;
    paint(st, 0);
  }
  function rest() {
    if (R) releaseSoon();
    if (stages.size || !watching) return;
    watching.disconnect();
    watching = null;
    document.removeEventListener('visibilitychange', kick);
    window.removeEventListener('resize', resized);
    window.removeEventListener('pointermove', followMouse);
  }
  const followMouse = (e) => Object.assign(mouse, { x: e.clientX, y: e.clientY, at: performance.now() });
  const placeHosts = () => {
    for (const st of stages) {
      const box = st.host.getBoundingClientRect();
      Object.assign(st, { hostX: box.left, hostY: box.top, dirty: true });
    }
  };
  /** The room's picture drifts a little after the mouse (js/scene.js): a figure standing in it drifts along. */
  function drift(st) {
    if (!st.anchored) return;
    const t = document.querySelector('#scene .scene-pics')?.style.transform ?? '';
    if (st.drift === t) return;
    st.canvas.style.transform = st.drift = t;
    st.host.style.setProperty('--fig-drift', t || 'none'); // (what is laid round it – figurefx.js – goes along)
  }
  const resized = () => (placeHosts(), kick());
  /** Starts the loop when something on the page wants to move and nothing holds it. */
  function kick() {
    for (const st of stages) if (st.seen && !st.host.isConnected) stages.delete(st);
    if (!stages.size) return rest();
    if (!watching) {
      watching = new MutationObserver(kick);
      watching.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
      document.addEventListener('visibilitychange', kick);
      window.addEventListener('resize', resized);
      window.addEventListener('pointermove', followMouse, { passive: true });
    }
    if (held()) {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      for (const st of stages) settle(st);
      return rest();
    }
    if (!raf) {
      last = 0;
      raf = requestAnimationFrame(tick);
    }
    return undefined;
  }

  /** Turning the figure with the mouse; a double click turns it back. */
  function draggable(st) {
    const c = st.canvas;
    c.classList.add('drag');
    c.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      st.dragging = { x: e.clientX, id: e.pointerId };
      st.back = false;
      st.push = 0;
      c.setPointerCapture(e.pointerId);
      c.classList.add('dragging');
    });
    c.addEventListener('pointermove', (e) => {
      if (!st.dragging) return;
      const by = (e.clientX - st.dragging.x) * 0.0105;
      st.dragging.x = e.clientX;
      st.spin -= by;
      st.push = -by * 0.6;
      st.swing = -by * 2;
      st.dirty = true;
      if (st.still || held()) kick();
    });
    const drop = () => {
      st.dragging = null;
      st.swing = 0;
      c.classList.remove('dragging');
    };
    c.addEventListener('pointerup', drop);
    c.addEventListener('pointercancel', drop);
    c.addEventListener('dblclick', () => ((st.back = true), (st.push = 0), (st.dirty = true), kick()));
  }

  /**
   * Puts a figure into `host` (an element with a place of its own on the page) – answers at once, the figure appears
   * when its pictures are there.
   *   skin     { src, slim, fallback } – the skin (https or data URL); left out: the selected account's own
   *   look     { cape, wings, halo, hat, pet, trail, shirt …, sword …, walk, pose, hold, forge } – ids; left out: what is worn now
   *   pose     'stand' | 'hero' | 'show' | 'walk'          yaw, pitch  radians (0 = facing us)
   *   anchor   { x, y, h, yaw } (or a function) – shares of the room's picture: the feet and a standing figure's height
   *            (HS.figure3d.spot gives one); 'feet' – the host is a box round the figure, its feet at the lower edge
   *   at, fill without an anchor: where the feet are in the host (shares) and how much of its height the body takes;
   *            near: only the item, without the player – as big as fits into the host, in its middle (at and fill do not count)
   *   pet      { x, z, yaw } where the pet waits           light  the room's light (hex)      shadow 0–1
   *   drag     turn it with the mouse                      follow the head looks after the mouse
   *   tag      an element placed over the head (it may use the host's --fig-x / --fig-head)
   *   fallback ({ size, skin, look }) => an element for a computer without WebGL (default: the flat figure of the skin)
   */
  /** Figures without WebGL: a flat picture on the spot where the live one would stand. */
  const flats = new Set();
  function placeFlat(st) {
    const box = st.feet ? feetBox(st) : st.anchored ? anchorBox(st) : ownBox(st);
    if (!box) return 220;
    for (const [k, v] of [['--fig-x', box.x], ['--fig-y', box.y], ['--fig-head', box.y - HEIGHT * box.s], ['--fig-s', box.s]]) st.host.style.setProperty(k, `${v.toFixed(1)}px`);
    return Math.round(HEIGHT * box.s * 1.06);
  }
  const placeFlats = () => flats.forEach((st) => (st.host.isConnected ? placeFlat(st) : flats.delete(st)));

  function mount(host, opts = {}) {
    const canvas = h('canvas.fig3', { width: 2, height: 2, 'aria-hidden': 'true' });
    const a = opts.anchor && typeof opts.anchor === 'object' ? opts.anchor : null;
    const st = {
      host, canvas, anchor: opts.anchor ?? null, anchored: Boolean(opts.anchor), feet: opts.anchor === 'feet', emote: null, at: opts.at ?? null, fill: opts.fill ?? 0.8, tight: Boolean(opts.tight), near: Boolean(opts.near), pose: opts.pose ?? 'stand', yaw: opts.yaw ?? a?.yaw ?? 0, pitch: opts.pitch ?? PITCH, spin: 0, push: 0, swing: 0, head: [0, 0],
      flight: opts.flight, open: opts.open, pet: { x: 15, z: -3, yaw: 0.35, ...opts.pet }, light: lightOf(opts.light), shadow: opts.shadow ?? 1, follow: opts.follow !== false, still: lessMotion() || Boolean(opts.still), dirty: true, fig: null, painted: 0, born: performance.now(), seen: false, t0: 0, hostX: 0, hostY: 0,
      reach: 16, top: -10, low: FLOOR, air: 4, crown: -8.5,
    };
    host.classList.add('fig3-host');
    host.prepend(canvas);
    if (opts.tag) host.append(opts.tag);
    if (opts.drag) draggable(st);
    let mine = { skin: opts.skin ?? null, look: opts.look ?? null, fixed: false };
    const following = !opts.skin || !opts.look;
    let run = 0;
    let gone = false;
    const flat = () => {
      if (gone || !host.isConnected) return;
      // (it takes no part in the drawing any more: only its place follows the window)
      stages.delete(st);
      canvas.remove();
      st.named?.remove();
      flats.add(st);
      window.addEventListener('resize', placeFlats);
      const size = placeFlat(st);
      const el = opts.fallback ? opts.fallback({ size, skin: mine.skin, look: mine.look ?? {} }) : mine.skin?.src ? HS.skinView(mine.skin.src, { slim: mine.skin.slim, height: size }) : null;
      host.querySelector(':scope > .fig3-flat')?.remove();
      if (!el) return;
      host.classList.add('figured');
      host.append(h(`div.fig3-flat${st.anchored ? '.placed' : ''}`, el));
    };
    async function dressed() {
      const my = ++run;
      try {
        if (following) {
          const now = await me();
          if (my !== run || gone) return;
          mine = { skin: opts.skin ?? now.skin, look: mine.fixed ? mine.look : (opts.look ?? now.look), fixed: mine.fixed };
        }
        if (!(await warm())) return flat();
        const skin = (await skinOf(mine.skin?.src)) ?? (await skinOf(mine.skin?.fallback ?? HS.shopUi?.mannequin?.()));
        if (!skin) return flat();
        const fig = await dress(skin, Boolean(mine.skin?.slim), mine.look ?? {});
        if (my !== run || gone) return;
        st.fig = fig;
        measure(st);
        const box = host.getBoundingClientRect();
        Object.assign(st, { hostX: box.left, hostY: box.top, dirty: true });
        if (!raf || held()) paint(st, 0); // the first picture at once, also when nothing may move
        kick();
        opts.onReady?.();
      } catch (err) {
        console.warn('figure3d', err?.message ?? err);
        flat();
      }
      return undefined;
    }
    const off = following ? HS.bus.on('looks', () => (forget(), dressed())) : null;
    stages.add(st);
    const ready = dressed();
    queueMicrotask(() => setTimeout(kick, 0));
    return {
      el: canvas,
      ready,
      /** Another look (everything it wears); the skin stays. null: back to what the account wears. */
      set(look) {
        mine = { ...mine, look, fixed: Boolean(look) };
        return dressed();
      },
      skin(skin) {
        mine = { ...mine, skin };
        return dressed();
      },
      pose(name) {
        if (st.pose === name) return;
        st.pose = name;
        if (st.fig) measure(st);
        st.dirty = true;
        kick();
      },
      /** Turns to `yaw` (smoothly); whatever the player turned by hand goes back. */
      turn(yaw) {
        if (st.yaw === yaw && !st.spin) return;
        st.spin += st.yaw - yaw;
        // (the short way round)
        st.spin = ((((st.spin + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
        Object.assign(st, { yaw, back: true, push: 0, dirty: true });
        if (st.still) st.spin = 0;
        kick();
      },
      /** Plays an emote in a loop (null: stands again). */
      async emote(id) {
        if (!id && st.stroll) return; // (it is on its way: it stops by itself)
        const my = (st.asked = id);
        const clip = await moveOf(id);
        if (st.asked !== my || gone) return;
        st.stroll = 0;
        st.emote = clip ? { clip, from: st.still ? STILL - clip.still * 1000 - 300 : Math.max(0, performance.now() - st.t0) } : null;
        if (st.fig) measure(st);
        st.dirty = true;
        kick();
      },
      /** Walks on the spot the way the player picked („Chód”), for `ms` – nothing with less motion asked for, or without one. */
      async stroll(ms = 4600) {
        await ready;
        const clip = st.fig?.walk;
        if (!clip || st.still || gone) return;
        Object.assign(st, { asked: clip.id, stroll: performance.now() + ms, dirty: true });
        if (st.emote?.clip !== clip) st.emote = { clip, from: Math.max(0, performance.now() - st.t0) };
        measure(st);
        kick();
      },
      light(color) {
        st.light = lightOf(color);
        st.dirty = true;
        kick();
      },
      /** What runs round the figure (js/figurefx.js layer()): it moves the bones and draws into the figure's own frame. null: nothing. */
      fx(layer) {
        st.layer = layer;
        st.dirty = true;
        kick();
      },
      /** The page round it changed its size: where the feet are now. */
      layout: () => (placeHosts(), kick()),
      stop() {
        gone = true;
        run += 1;
        off?.();
        stages.delete(st);
        flats.delete(st);
        if (!flats.size) window.removeEventListener('resize', placeFlats);
        canvas.remove();
        st.named?.remove();
        if (!stages.size) rest();
      },
    };
  }

  /**
   * One still picture of a figure that is not on the page – the player in the pictures of the entrances and of „Energia”
   * (js/figurefx.js): { canvas, x, y, tall }: where its feet are and how tall the body is, in the canvas's own pixels. null
   * without WebGL or without a skin. size: pixels per pixel of the skin.
   */
  async function still({ skin, look = {}, pose = 'stand', yaw = 0, pitch = PITCH, light = null, size = 8 }) {
    if (!(await warm())) return null;
    const paper = (await skinOf(skin?.src)) ?? (await skinOf(skin?.fallback));
    if (!paper) return null;
    const st = { pose, yaw, pitch, spin: 0, swing: 0, head: [0, 0], emote: null, near: false, pet: { x: 15, z: -3, yaw: 0.35 }, light: lightOf(light), shadow: 0, still: true, reach: 16, top: -10, low: FLOOR, air: 2 };
    st.fig = await dress(paper, Boolean(skin.slim), look);
    measure(st);
    const [x, y] = [(st.reach + 1) * size, (FLOOR - st.top + 1) * size];
    Object.assign(st, { s: size, w: Math.ceil(x * 2), h: Math.ceil(y + 6 * size), fx: x, fy: y });
    if (!(await warm()) || !render(st, st.w, st.h, STILL)) return null;
    const canvas = canvasOf(st.w, st.h);
    canvas.getContext('2d').drawImage(R.canvas, 0, 0, st.w, st.h, 0, 0, st.w, st.h);
    if (!stages.size) releaseSoon();
    return { canvas, x, y, tall: (HEIGHT * Math.cos(pitch) * size) / (1 - (HEIGHT * Math.sin(pitch)) / FAR) };
  }

  /* ───────────── the selected account as it is dressed now ───────────── */

  let mineAsked = null;
  let mineAt = 0;
  let mineFor = '';
  const forget = () => (mineAsked = null);
  /**
   * { skin: { src, slim, fallback }, look, title: { id, name } | null, name } of the selected account: its own skin (the
   * plain figure for a default one) and everything it wears – the cape that is seen (a Hammer one, else Mojang's).
   * Kept half a minute; 'looks' on the bus (something was put on) asks again.
   */
  function me() {
    const who = HS.state.account?.id ?? '';
    if (mineAsked && mineFor === who && performance.now() - mineAt < 30_000) return mineAsked;
    mineFor = who;
    mineAt = performance.now();
    const { api, state } = HS;
    const quiet = (ask) => Promise.resolve().then(ask).catch(() => null);
    mineAsked = (async () => {
      const signed = state.account && !state.account.needsLogin;
      const [skinsNow, capes, worn, forge] = await Promise.all([signed ? quiet(() => api.skins.get()) : null, quiet(() => api.plus.capes()), quiet(() => api.plus.cosmetics()), quiet(() => api.reforge?.worn())]);
      const plain = HS.shopUi?.mannequin?.() ?? null;
      const src = skinsNow?.skin?.dataUrl ?? skinsNow?.skin?.url ?? state.account?.skinUrl ?? null;
      const look = lookFrom({ capes, worn, mojang: skinsNow?.capes ?? [], forge });
      const title = worn?.items?.find((c) => c.slot === 'title' && c.id === worn.title) ?? null;
      return { skin: { src: src ?? plain, slim: src ? skinsNow?.skin?.variant === 'slim' : false, fallback: plain }, look, title: title && { id: title.id, name: title.name }, name: state.account?.name ?? '' };
    })();
    mineAsked.catch(forget);
    return mineAsked;
  }
  /** A look for mount() from what the main process says: capes (api.plus.capes), worn (api.plus.cosmetics), the account's Mojang capes, what is reforged. */
  function lookFrom({ capes, worn, mojang = [], forge = null }) {
    const look = {};
    for (const slot of [...ORDER, 'pet', 'trail', ...ITEM_SLOTS, 'walk', 'pose']) if (worn?.[slot]) look[slot] = worn[slot];
    if (capes?.on !== false) {
      const id = capes?.selected;
      const item = id && (capes.items ?? []).find((i) => i.cape === id);
      const ours = id && (capes.capes ?? []).some((c) => c.id === id);
      const other = mojang.find((c) => c.active && c.url);
      if (id === 'custom' && capes.custom) look.cape = { src: capes.custom };
      else if (id === 'design' && capes.design) look.cape = { src: HS.capeDesign.designUrl(capes.design) };
      else if (item?.image) look.cape = { src: item.image };
      else if (ours) look.cape = id;
      else if (other) look.cape = { src: other.url };
    }
    if (forge) look.forge = forge;
    return look;
  }
  HS.bus.on('accounts', forget);
  HS.bus.on('looks', forget); // (before the stages and pages that listen too: they ask again and get the new look)

  const debug = () => ({
    context: Boolean(R), made: stats.made, freed: stats.freed, frames: stats.frames, buildMs: stats.frames ? stats.build / stats.frames : 0, drawMs: stats.frames ? stats.draw / stats.frames : 0, card: R?.name ?? null, ...tune,
    stages: [...stages].map((st) => ({ painted: st.painted, wears: st.fig ? [...st.fig.pieces.map((p) => `${p.slot}/${p.item.id}`), ...(st.fig.cape ? ['cape'] : []), ...(st.fig.pet ? [`pet/${st.fig.pet.item.id}`] : []), ...[st.fig.main, st.fig.off].filter(Boolean).map((i) => `${i.slot}/${i.item.id}`), ...(st.fig.trail ? ['trail'] : [])] : null, slim: st.fig?.slim ?? null, moves: st.source ?? null, spin: st.spin, size: [st.w, st.h], corners: frameData.count, layer: st.layer?.debug() ?? null })),
    looping: Boolean(raf), held: held(),
    /** Where the specks of now were born: { slot: [[life, x, y, z] …] } per stage. */
    specks: [...stages].map((st) => Object.fromEntries([...(st.specks ?? [])].map(([slot, born]) => [slot, born.map((b) => [b.turnNo, ...b.at])]))),
  });
  let can = false;
  /** Can this computer draw it? (Asked of a tiny context that is let go at once; the real one is made by warm().) */
  function works() {
    if (R || can) return broken < 3;
    if (broken >= 3) return false;
    try {
      const gl = canvasOf(1, 1).getContext('webgl');
      can = Boolean(gl);
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {
      can = false;
    }
    if (can) warm().then(() => !stages.size && releaseSoon());
    return can;
  }
  HS.figure3d = {
    works, mount, still, me, lookFrom, spot, forget, release, load, pictureBox, debug, itemOf, wingWords, POSES, LAYER,
    /** For the tests and the pictures: a fixed quality instead of the computer's own pace. */
    tune: (o) => Object.assign(tune, o, { fixed: true }),
    /** One frame's drawing measured to the end (the graphics card included): milliseconds. each(i, read): called after every frame (the tests look at them); read() → its pixels. */
    measure(n = 20, each = null) {
      const st = [...stages].find((x) => x.fig);
      const r = renderer();
      if (!st || !r) return null;
      const px = new Uint8Array(4);
      const from = performance.now();
      for (let i = 0; i < n; i++) {
        render(st, st.canvas.width, st.canvas.height, i * 16);
        r.gl.readPixels(0, 0, 1, 1, r.gl.RGBA, r.gl.UNSIGNED_BYTE, px);
        each?.(i, () => {
          const [w, h] = [st.canvas.width, st.canvas.height];
          const all = new Uint8Array(w * h * 4); // (from the lowest row up)
          r.gl.readPixels(0, r.canvas.height - h, w, h, r.gl.RGBA, r.gl.UNSIGNED_BYTE, all);
          return all;
        });
      }
      return (performance.now() - from) / n;
    },
  };
})();
