'use strict';
/* HS.figureFx – what Hammer Client shows round the player, shown round the player's OWN figure in the launcher (the owner, 29
   December: „tutaj ma być … no mój [skin]”, „zrób, aby te rzeczy też były tu widoczne”).

     layer()            „Energia” and „Krąg skoku”, live on a figure of js/figure3d.js: view.fx(layer); layer.set({ energy, ring }).
     entrance(id)       the picture of an entrance (Szafa, the Sklep, a season, a gift): what is behind the player, their skin, what
     strip(id, p)       … is in front of them; strip: the same for a moving tile of „Efekty”
     stage(host, id)    an entrance round the live figure in `host`, in big
     skin(skin)         the skin the pictures wear from now on (the Szafa knows it first) – every picture on the page follows

   The live effects are the game's own, written a second time in small: hammer-client … core/FxHub.aura (what comes out of the
   player, twenty times a second), core/FxScenes.jump and core/Fx (how it moves, what it looks like). One block there is BLOCK
   skin pixels here; y grows downwards in the figure's space and upwards in this one. Everything lives in arrays that are there
   from the start.

   The pictures come from the game's code too (hammer-client … preview/EntrancePictures, EffectPictures), without a figure and
   in two layers; the skin between them is one still per skin and view (figure3d.still), kept and copied: fifteen tiles are not
   fifteen figures. Without WebGL the flat figure stands there. */
(() => {
  const HS = window.HS;
  const { h } = HS;

  const TAU = Math.PI * 2;
  /** One block in pixels of the skin (the game draws a player a little smaller than two blocks). */
  const BLOCK = 16 / 0.9375;
  /** The feet in the figure's space (js/figure3d.js). */
  const FLOOR = 24;
  /** How far its camera is (skin pixels). */
  const FAR = 215;
  const TICK = 0.05;

  /* ───────────── colours: plain numbers, as in the game ───────────── */

  const mix = (a, b, t) => {
    const k = t < 0 ? 0 : t > 1 ? 1 : t;
    return (Math.round(((a >> 16) & 255) * (1 - k) + ((b >> 16) & 255) * k) << 16) | (Math.round(((a >> 8) & 255) * (1 - k) + ((b >> 8) & 255) * k) << 8) | Math.round((a & 255) * (1 - k) + (b & 255) * k);
  };
  /** The game's rainbow (ui/Draw.hsv, once round in four seconds). */
  function rainbow(ms) {
    const hue = ((((ms % 4000) + 4000) % 4000) / 4000) * 6; // (the run-up of begin() may start before the figure's clock)
    const [i, f] = [Math.floor(hue), hue - Math.floor(hue)];
    const [p, q, t] = [0.3, 1 - 0.7 * f, 1 - 0.7 * (1 - f)].map((v) => Math.round(v * 255));
    const [r, g, b] = [[255, t, p], [q, 255, p], [p, 255, t], [p, q, 255], [t, p, 255], [255, p, q]][i % 6];
    return (r << 16) | (g << 8) | b;
  }

  /* ───────────── the live effects ───────────── */

  const MOST = 192;
  const RINGS_MOST = 12;
  const [SPECK, STAR, ORB] = [0, 1, 2];
  const RINGS = ['ring_simple', 'ring_double', 'ring_shock', 'ring_runes'];
  const RUNES = 3;
  /** The little jump that shows the ring: how high (blocks), how long, how often (ms). In the game it is as high as one jumps. */
  const HOP = { high: 0.45, ms: 460, every: 3000 };
  const EIGHT = Array.from({ length: 9 }, (_, i) => [Math.cos((i * TAU) / 8), Math.sin((i * TAU) / 8)]);
  const PLAIN = [0, 0, 0, 0]; // (no light of its own round it: the shapes have theirs)
  const WHOLE = [0, 0, 1, 1];
  let white = null;
  /** Coloured sides are drawn like everything else, with a picture: a white one. */
  const paper = () => (white ??= { canvas: new ImageData(new Uint8ClampedArray(16).fill(255), 2, 2), smooth: true });

  function layer() {
    const floats = (n, ...names) => Object.fromEntries(names.map((k) => [k, new Float32Array(n)]));
    const p = { ...floats(MOST, 'x', 'y', 'z', 'vx', 'vy', 'vz', 'age', 'life', 'size', 'grow', 'rot', 'spin', 'pull', 'drag', 'seed'), kind: new Uint8Array(MOST), c0: new Uint32Array(MOST), c1: new Uint32Array(MOST) };
    const r = { ...floats(RINGS_MOST, 'age', 'life', 'size', 'seed'), style: new Uint8Array(RINGS_MOST), c0: new Uint32Array(RINGS_MOST), c1: new Uint32Array(RINGS_MOST) };
    const [P, B] = [Object.values(p), Object.values(r)];
    let specks = 0;
    let rings = 0;
    let energy = null; // { style, color, color2, chroma, amount }
    let ring = null; // { style, color, color2, chroma, size, sparks, land }
    let said = '';
    let fresh = false;
    let clock = 0; // ms, the figure's
    let owed = 0; // seconds of the game's next tick
    let ticks = 0;
    let hopAt = Infinity; // when the figure leaves (or left) the ground
    let airborne = false;

    /** Adds a speck (core/Fx spawn + tune): blocks, blocks a second, seconds. */
    function spawn(kind, x, y, z, vx, vy, vz, size, life, c0, c1, pull, drag, spin, grow) {
      if (specks >= MOST) return;
      const i = specks++;
      p.kind[i] = kind; p.x[i] = x; p.y[i] = y; p.z[i] = z; p.vx[i] = vx; p.vy[i] = vy; p.vz[i] = vz; p.size[i] = size; p.life[i] = life; p.age[i] = 0;
      p.c0[i] = c0; p.c1[i] = c1; p.pull[i] = pull; p.drag[i] = drag; p.spin[i] = spin; p.grow[i] = grow; p.rot[i] = Math.random() * TAU; p.seed[i] = Math.random() * 100;
    }
    function burst(style, size, life, c0, c1) {
      let i = rings;
      if (rings >= RINGS_MOST) {
        i = 0;
        for (let k = 1; k < rings; k++) if (r.age[k] / r.life[k] > r.age[i] / r.life[i]) i = k; // (the oldest makes room)
      } else rings += 1;
      r.style[i] = style; r.size[i] = size; r.life[i] = life; r.age[i] = 0; r.c0[i] = c0; r.c1[i] = c1; r.seed[i] = Math.random() * 12.8;
    }
    function drop(arrays, i, last) {
      for (const a of arrays) a[i] = a[last];
    }

    /** What joins the player's side in one tick of the game (FxHub.aura). */
    function breathe() {
      ticks += 1;
      const c0 = energy.chroma ? rainbow(clock) : energy.color;
      const c1 = energy.color2;
      const amount = energy.amount;
      const { random, cos, sin, max, round } = Math;
      if (energy.style === 'aura_rings') {
        if (ticks % max(4, round(14 / amount))) return;
        const turn = random() * TAU;
        for (let i = 0; i < 10; i++) {
          const a = turn + (TAU * i) / 10;
          spawn(SPECK, cos(a) * 0.62, 0.05, sin(a) * 0.62, -sin(a) * 0.9, 1.25, cos(a) * 0.9, 0.07, 1.5, i % 2 ? c1 : c0, c1, 0, 0.15, 0, -0.5);
        }
      } else if (energy.style === 'aura_circle') {
        if (ticks % 12 === 0) burst(RUNES, 1.05, 1, c0, c1);
        if (ticks % max(2, round(6 / amount))) return;
        const [a, far] = [random() * TAU, 0.3 + random() * 0.7];
        spawn(STAR, cos(a) * far, 0.05, sin(a) * far, 0, 0.7 + random() * 0.6, 0, 0.06 + random() * 0.04, 1.1, 0xffffff, c0, 0, 0.2, 1.5, 0);
      } else if (energy.style === 'aura_flame') {
        for (let i = max(1, round(2 * amount)); i > 0; i--) {
          const [a, far] = [random() * TAU, 0.35 + random() * 0.2];
          spawn(SPECK, cos(a) * far, random() * 0.5, sin(a) * far, cos(a) * 0.15, 1.3 + random() * 0.9, sin(a) * 0.15, 0.09 + random() * 0.05, 0.7 + random() * 0.4, mix(c0, 0xffffff, 0.4), c1, -0.6, 0.4, 0, -0.8);
        }
      } else {
        const orbs = max(2, round(3 * amount));
        const t = clock / 1000;
        for (let i = 0; i < orbs; i++) {
          const a = t * 2.6 + (TAU * i) / orbs;
          const y = 1 + 0.55 * sin(t * 1.7 + i * 2.1);
          spawn(i % 2 ? SPECK : ORB, cos(a) * 0.8, y, sin(a) * 0.8, 0, 0, 0, i % 2 ? 0.1 : 0.11, 0.42, i % 2 ? c1 : c0, i % 2 ? c0 : c1, 0, 0, 0, -0.85);
        }
      }
    }
    /** The ring under a jump, or under a landing (FxScenes.jump). */
    function spread(landing) {
      const c0 = ring.chroma ? rainbow(clock) : ring.color;
      const style = Math.max(0, RINGS.indexOf(ring.style));
      const far = (style === RUNES ? 0.95 : 1.25) * ring.size * (landing ? 0.8 : 1);
      burst(style, far, style === RUNES ? 0.9 : landing ? 0.4 : 0.5, c0, ring.color2);
      if (!ring.sparks) return;
      const n = landing ? 5 : 8;
      const { random, cos, sin } = Math;
      for (let i = 0; i < n; i++) {
        const a = (TAU * i) / n + random() * 0.5;
        const at = far * (0.35 + random() * 0.3);
        spawn(SPECK, cos(a) * at, 0.05, sin(a) * at, cos(a) * 0.9, landing ? 0.5 + random() * 0.6 : 1.1 + random() * 1.3, sin(a) * 0.9, 0.06 + random() * 0.04, 0.45 + random() * 0.35, mix(c0, 0xffffff, 0.5), ring.color2, 1.2, 1.6, 0, -0.5);
      }
    }

    /** Moves everything on by `dt` seconds (Fx.step). */
    function step(dt) {
      clock += dt * 1000;
      if (ring && !airborne && clock >= hopAt) {
        airborne = true;
        hopAt = clock; // (a slow computer draws less often than a jump takes: it starts with the picture that shows it, or it was over before)
        spread(false);
      }
      if (airborne && clock >= hopAt + HOP.ms) {
        airborne = false;
        hopAt += HOP.every;
        if (hopAt < clock) hopAt = clock + HOP.every; // (the window was away)
        if (ring?.land) spread(true);
      }
      owed += dt;
      while (owed >= TICK) {
        owed -= TICK;
        if (energy) breathe();
      }
      for (let i = 0; i < specks; i++) {
        p.age[i] += dt;
        if (p.age[i] >= p.life[i]) {
          drop(P, i, --specks);
          i -= 1;
          continue;
        }
        const keep = Math.max(0, 1 - p.drag[i] * dt);
        p.vx[i] *= keep;
        p.vy[i] = p.vy[i] * keep - p.pull[i] * dt;
        p.vz[i] *= keep;
        p.x[i] += p.vx[i] * dt;
        p.y[i] += p.vy[i] * dt;
        p.z[i] += p.vz[i] * dt;
        p.rot[i] += p.spin[i] * dt;
      }
      for (let i = 0; i < rings; i++) {
        r.age[i] += dt;
        if (r.age[i] < r.life[i]) continue;
        drop(B, i, --rings);
        i -= 1;
      }
    }

    /* ── drawing (Fx.Pen, Fx.particle, Fx.ringBurst): coloured sides that turn to us ── */
    let out = null;
    let R = null; // our right and up, as the figure sees them
    let U = null;
    const F = [0, 0, 1]; // … and away from us
    const [A, C] = [[0, 0, 0, 0], [0, 0, 0, 0]]; // (the two colours of the side that is being drawn)
    const ink = (to, rgb, alpha) => {
      to[0] = ((rgb >> 16) & 255) / 255; to[1] = ((rgb >> 8) & 255) / 255; to[2] = (rgb & 255) / 255; to[3] = alpha < 0 ? 0 : alpha > 1 ? 1 : alpha;
      return to;
    };
    /*
     * What lies on the ground is seen almost from its edge, and the figure's renderer leaves such sides out (their depth is a
     * guess there: figure3d.js FRAG). So a ring keeps its place in the picture, but is stood up: its corners slide along the
     * line of sight towards the depth of the feet. What it hides and what hides it stays right – what is in front of the feet
     * lies under them in the picture anyway.
     */
    let laid = false;
    const STAND = 0.18;
    function corner(x, y, z, c) {
      if (!laid) return out.put(x, y, z, 0.5, 0.5, 0, 0, 0, c, PLAIN, WHOLE);
      const v = y - FLOOR;
      const [a, b, far] = [x * R[0] + v * R[1] + z * R[2], x * U[0] + v * U[1] + z * U[2], x * F[0] + v * F[1] + z * F[2]];
      const near = far * STAND;
      const k = (1 + near / FAR) / (1 + far / FAR);
      return out.put((a * R[0] + b * U[0]) * k + near * F[0], FLOOR + (a * R[1] + b * U[1]) * k + near * F[1], (a * R[2] + b * U[2]) * k + near * F[2], 0.5, 0.5, 0, 0, 0, c, PLAIN, WHOLE);
    }
    /** Four corners round a side (skin pixels), a colour each. */
    function quad(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, ca, cb, cc, cd) {
      corner(ax, ay, az, ca); corner(bx, by, bz, cb); corner(cx, cy, cz, cc);
      corner(ax, ay, az, ca); corner(cx, cy, cz, cc); corner(dx, dy, dz, cd);
    }
    /** A soft round light: `rgb` in the middle, nothing at its rim. */
    function glow(x, y, z, radius, rgb, alpha) {
      if (alpha < 0.004) return;
      const mid = ink(A, rgb, alpha);
      const rim = ink(C, rgb, 0);
      for (let i = 0; i < 8; i += 2) {
        const [a, b, c] = [EIGHT[i], EIGHT[i + 1], EIGHT[i + 2]];
        const [a0, b0, a1, b1, a2, b2] = [a[0] * radius, a[1] * radius, b[0] * radius, b[1] * radius, c[0] * radius, c[1] * radius];
        quad(x, y, z, x + R[0] * a0 + U[0] * b0, y + R[1] * a0 + U[1] * b0, z + R[2] * a0 + U[2] * b0, x + R[0] * a1 + U[0] * b1, y + R[1] * a1 + U[1] * b1, z + R[2] * a1 + U[2] * b1, x + R[0] * a2 + U[0] * b2, y + R[1] * a2 + U[1] * b2, z + R[2] * a2 + U[2] * b2, mid, rim, rim, rim);
      }
    }
    /** A square of one colour that faces us, turned by `rot`. */
    function sprite(x, y, z, half, tall, rot, rgb, alpha) {
      const c = ink(A, rgb, alpha);
      const [cs, sn] = [Math.cos(rot), Math.sin(rot)];
      const [wx, wy, wz] = [(R[0] * cs + U[0] * sn) * half, (R[1] * cs + U[1] * sn) * half, (R[2] * cs + U[2] * sn) * half];
      const [hx, hy, hz] = [(U[0] * cs - R[0] * sn) * tall, (U[1] * cs - R[1] * sn) * tall, (U[2] * cs - R[2] * sn) * tall];
      quad(x - wx - hx, y - wy - hy, z - wz - hz, x + wx - hx, y + wy - hy, z + wz - hz, x + wx + hx, y + wy + hy, z + wz + hz, x - wx + hx, y - wy + hy, z - wz + hz, c, c, c, c);
    }
    /** A ray of a star: pointed at both ends (so big as here the game's plain bars would be two planks). */
    function ray(x, y, z, long, wide, rot, rgb, alpha) {
      const c = ink(A, rgb, alpha);
      const [cs, sn] = [Math.cos(rot), Math.sin(rot)];
      const [lx, ly, lz] = [(R[0] * cs + U[0] * sn) * long, (R[1] * cs + U[1] * sn) * long, (R[2] * cs + U[2] * sn) * long];
      const [wx, wy, wz] = [(U[0] * cs - R[0] * sn) * wide, (U[1] * cs - R[1] * sn) * wide, (U[2] * cs - R[2] * sn) * wide];
      quad(x - lx, y - ly, z - lz, x + wx, y + wy, z + wz, x + lx, y + ly, z + lz, x - wx, y - wy, z - wz, c, c, c, c);
    }
    /** A flat band on the ground, from radius r0 (rgb0, a0) to r1 (blocks). */
    function band(r0, r1, rgb0, a0, rgb1, a1, pieces, from = 0, to = TAU) {
      if (a0 < 0.004 && a1 < 0.004) return;
      const [inner, outer] = [ink(A, rgb0, a0), ink(C, rgb1, a1)];
      const y = FLOOR - 0.03 * BLOCK;
      const [q0, q1] = [r0 * BLOCK, r1 * BLOCK];
      let [c0, s0] = [Math.cos(from), Math.sin(from)];
      for (let i = 1; i <= pieces; i++) {
        const a = from + ((to - from) * i) / pieces;
        const [c1, s1] = [Math.cos(a), Math.sin(a)];
        quad(c0 * q0, y, s0 * q0, c0 * q1, y, s0 * q1, c1 * q1, y, s1 * q1, c1 * q0, y, s1 * q0, inner, outer, outer, inner);
        [c0, s0] = [c1, s1];
      }
    }
    function circle(at, half, rgb, alpha, pieces) {
      band(Math.max(0.01, at - half), at, rgb, 0, rgb, alpha, pieces);
      band(at, at + half, rgb, alpha, rgb, 0, pieces);
    }
    /** A low wall of light on a circle: `rgb` at the ground, nothing at its top. */
    function wall(at, high, rgb, alpha, pieces) {
      const [low, top] = [ink(A, rgb, alpha), ink(C, rgb, 0)];
      const [y, q] = [FLOOR - 0.03 * BLOCK, at * BLOCK];
      for (let i = 0; i < pieces; i++) {
        const [a, b] = [(TAU * i) / pieces, (TAU * (i + 1)) / pieces];
        const [c0, s0, c1, s1] = [Math.cos(a) * q, Math.sin(a) * q, Math.cos(b) * q, Math.sin(b) * q];
        quad(c0, y, s0, c1, y, s1, c1, y - high * BLOCK, s1, c0, y - high * BLOCK, s0, low, low, top, top);
      }
    }
    const fade = (t, start, end) => Math.min(1, t / start, (1 - t) / end);
    const easeOut = (t) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;

    function drawSpeck(i) {
      const [x, y, z] = [p.x[i] * BLOCK, FLOOR - p.y[i] * BLOCK, p.z[i] * BLOCK];
      const t = p.age[i] / p.life[i];
      const size = p.size[i] * Math.max(0.05, 1 + p.grow[i] * t) * BLOCK;
      const rgb = mix(p.c0[i], p.c1[i], t);
      if (p.kind[i] === STAR) {
        const a = fade(t, 0.1, 0.45);
        const [long, wide] = [size * 1.9 * (0.75 + 0.25 * Math.sin(p.age[i] * 17 + p.seed[i])), size * 0.36];
        glow(x, y, z, size * 1.9, rgb, a * 0.4);
        const bright = mix(rgb, 0xffffff, 0.7);
        ray(x, y, z, long, wide, p.rot[i], bright, a);
        ray(x, y, z, long, wide, p.rot[i] + TAU / 4, bright, a);
      } else if (p.kind[i] === ORB) {
        const a = fade(t, 0.15, 0.35);
        glow(x, y, z, size * 2.6 * (1 + 0.1 * Math.sin(p.age[i] * 9)), rgb, a * 0.35);
        glow(x, y, z, size * 1.1, mix(rgb, 0xffffff, 0.6), a * 0.9);
        sprite(x, y, z, size * 0.3, size * 0.3, 0.785, 0xffffff, a);
      } else {
        const a = fade(t, 0.08, 0.5);
        glow(x, y, z, size * 1.8, rgb, a * 0.4);
        sprite(x, y, z, size * 0.34, size * 0.34, 0.785, mix(rgb, 0xffffff, 0.65), a);
      }
    }
    function drawRing(i) {
      const t = r.age[i] / r.life[i];
      const [rgb, rgb2, size] = [r.c0[i], r.c1[i], r.size[i]];
      const pieces = size > 2 ? 40 : 28;
      if (r.style[i] === RUNES) {
        const turn = r.age[i] * 1.6 + r.seed[i];
        const at = size * (0.55 + 0.45 * easeOut(Math.min(1, t * 2.2)));
        const a = fade(t, 0.08, 0.45);
        circle(at, size * 0.035, mix(rgb, 0xffffff, 0.35), a, pieces);
        circle(at * 0.78, size * 0.022, rgb2, a * 0.8, pieces);
        for (let k = 0; k < 12; k++) band(at * 0.82, at * 0.96, rgb2, a * 0.8, rgb2, a * 0.8, 1, turn + (k * TAU) / 12, turn + (k * TAU) / 12 + (k % 3 ? 0.09 : 0.2));
        // two squares crossed inside, turning the other way
        const line = ink(A, rgb2, a * 0.8);
        const [y, q, half] = [FLOOR - 0.035 * BLOCK, at * 0.78 * BLOCK, size * 0.02 * BLOCK];
        for (let k = 0; k < 8; k++) {
          const from = -turn * 0.7 + (k * TAU) / 8;
          const [x0, z0, x1, z1] = [Math.cos(from) * q, Math.sin(from) * q, Math.cos(from + TAU / 4) * q, Math.sin(from + TAU / 4) * q];
          const long = Math.hypot(x1 - x0, z1 - z0) || 1;
          const [sx, sz] = [(-(z1 - z0) / long) * half, ((x1 - x0) / long) * half];
          quad(x0 - sx, y, z0 - sz, x0 + sx, y, z0 + sz, x1 + sx, y, z1 + sz, x1 - sx, y, z1 - sz, line, line, line, line);
        }
        band(0.01, at, rgb, a * 0.12, rgb, a * 0.04, pieces);
        return;
      }
      const at = size * (0.18 + 0.82 * easeOut(t));
      const a = (1 - t) * (1 - t * 0.5);
      const half = size * (0.05 + 0.1 * (1 - t));
      if (r.style[i] === 1) {
        circle(at, half, mix(rgb, 0xffffff, 0.4), a, pieces);
        const later = Math.max(0, t * 1.25 - 0.25);
        if (later > 0) circle(size * 0.62 * (0.18 + 0.82 * easeOut(later)), half * 0.8, rgb2, a * 0.85, pieces);
        band(0.01, at, rgb, a * 0.1, rgb, 0, pieces);
      } else if (r.style[i] === 2) {
        circle(at, half * 1.3, mix(rgb, 0xffffff, 0.5), a, pieces);
        wall(at, size * 0.22 * (1 - t), rgb, a * 0.55, pieces);
        band(at * 0.55, at, rgb, 0, rgb2, a * 0.28, pieces);
      } else {
        circle(at, half, mix(rgb, 0xffffff, 0.4), a, pieces);
        band(at * 0.5, at, rgb, 0, rgb2, a * 0.22, pieces);
      }
    }

    /** From here on as if it had been running for a while: what was picked is there at once. */
    function begin(ms, still) {
      fresh = false;
      specks = rings = 0;
      owed = 0;
      airborne = false;
      hopAt = Infinity;
      clock = ms - 1700;
      if (energy) for (let i = 0; i < 34; i++) step(TICK);
      clock = ms;
      if (!ring) return;
      hopAt = still ? ms - HOP.ms * 0.45 : ms + 140;
      if (still) {
        // (one picture: in the air, the ring half way out)
        airborne = true;
        spread(false);
        for (let i = 0; i < 4; i++) step(HOP.ms * 0.00011);
        clock = ms;
      }
    }

    const self = {
      /** How far it reaches round the figure and over its head (skin pixels) – the canvas makes room for it. */
      reach: 0,
      rise: 0,
      /** The figure is in the air: it is drawn more often then (js/figure3d.js tick). */
      get leaping() {
        return airborne;
      },
      get on() {
        return Boolean(energy || ring);
      },
      /** energy: { style, color, color2, chroma, amount }, ring: { style, color, color2, chroma, size, sparks, land } – null: not that one. True when something changed. */
      set(next, again = false) {
        const text = JSON.stringify([next.energy ?? null, next.ring ?? null]);
        if (text === said && !again) return false;
        said = text;
        energy = next.energy ?? null;
        ring = next.ring ?? null;
        fresh = true;
        self.reach = Math.max(energy ? { aura_rings: 25, aura_flame: 18 }[energy.style] ?? 20 : 0, ring ? Math.max(ring.sparks ? 24 : 0, 1.44 * ring.size * BLOCK) : 0);
        self.rise = Math.max(energy?.style === 'aura_flame' ? 7 : 0, ring ? HOP.high * BLOCK : 0);
        return true;
      },
      /** The jump: the whole figure goes up a little, its arms open, its legs part. */
      leap(bones, ms, st) {
        if (fresh) begin(ms, st.still);
        const u = (ms - hopAt) / HOP.ms;
        if (!ring || !(u > 0 && u < 1)) return;
        const k = 1 - (2 * u - 1) ** 2;
        for (const m of Object.values(bones)) m[13] -= k * HOP.high * BLOCK;
        if (st.emote) return;
        turn(bones.rightArm, 2, 0.34 * k);
        turn(bones.leftArm, 2, -0.34 * k);
        turn(bones.rightLeg, 0, -0.3 * k);
        turn(bones.leftLeg, 0, 0.22 * k);
      },
      draw(to, ms, st) {
        if (!self.on) return;
        // (like the game: a pause – a window that was away – never makes anything jump)
        const gone = Math.min(0.1, (ms - clock) / 1000);
        if (gone > 0 && !st.still) {
          clock = ms - gone * 1000;
          step(gone);
        }
        out = to;
        R = st.right;
        U = st.up;
        F[0] = R[2] * U[1] - R[1] * U[2];
        F[1] = R[0] * U[2] - R[2] * U[0];
        F[2] = R[1] * U[0] - R[0] * U[1];
        out.room(rings * 260 + specks * 9 + 8);
        out.batch(paper(), 'soft');
        laid = true;
        for (let i = 0; i < rings; i++) drawRing(i);
        laid = false;
        for (let i = 0; i < specks; i++) drawSpeck(i);
      },
      /** For the tests: what is in the air now. */
      debug: () => ({ specks, rings, energy, ring, airborne, kinds: [...p.kind.slice(0, specks)] }),
    };
    return self;
  }
  /** Turns a bone further round its own x (0) or z (2) axis. */
  function turn(m, axis, angle) {
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    const [a, b] = axis === 0 ? [4, 8] : [0, 4];
    for (let i = 0; i < 3; i++) {
      const [v, w] = [m[a + i], m[b + i]];
      m[a + i] = v * c + w * s;
      m[b + i] = w * c - v * s;
    }
  }

  /* ───────────── the player in a picture ───────────── */

  let told = null; // { who, src, slim, fallback }: the skin the Szafa shows
  const who = () => HS.state.account?.id ?? '';
  const skinNow = () => (told?.who === who() ? Promise.resolve(told) : (HS.shopUi?.figureSkin?.() ?? Promise.resolve(null)));
  const stills = new Map();
  let queue = Promise.resolve();
  /** The still of a skin seen from there – made once; one after the other, so a page full of them does not hold the window. */
  function stillOf(skin, at) {
    const key = [skin.src, skin.slim ? 1 : 0, at.pitch.toFixed(2), at.yaw.toFixed(2), at.light ?? ''].join('|');
    const kept = stills.get(key);
    if (kept) return kept;
    const made = (queue = queue
      .catch(() => {})
      .then(() => new Promise((next) => setTimeout(next, 0)))
      .then(() => HS.figure3d.still({ skin, pitch: at.pitch, yaw: at.yaw, light: at.light, size: 7 }))
      .catch(() => null));
    stills.set(key, made);
    while (stills.size > 48) stills.delete(stills.keys().next().value);
    made.then((pic) => pic || stills.delete(key));
    return made;
  }
  /** Draws the player into the place left for them (el.at: where the feet are, how tall, from where they are seen). */
  async function fill(el) {
    const my = (el.asked = (el.asked ?? 0) + 1);
    const at = el.at;
    const skin = await skinNow().catch(() => null);
    if (!skin?.src || el.asked !== my) return;
    const pic = HS.figure3d?.works() ? await stillOf(skin, at) : null;
    if (el.asked !== my) return;
    const box = el.parentElement?.clientHeight || 100;
    if (!pic) {
      // (no WebGL: the flat figure, its feet on the same spot)
      const flat = HS.skinView(skin.src, { slim: skin.slim, height: Math.max(34, Math.round(box * at.h * 2)) });
      Object.assign(el.style, { left: `${at.x * 100}%`, top: `${(at.y - at.h) * 100}%`, height: `${at.h * 104}%`, width: 'auto', transform: 'translateX(-50%)' });
      el.replaceChildren(flat);
      el.classList.add('flat');
      return;
    }
    const { canvas, x, y, tall } = pic;
    const k = at.h / tall; // shares of the picture per pixel of the still
    Object.assign(el.style, { left: `${(at.x - x * k) * 100}%`, top: `${(at.y - y * k) * 100}%`, width: `${canvas.width * k * 100}%`, height: `${canvas.height * k * 100}%` });
    if (at.up) el.style.setProperty('--up', `${((at.up / (canvas.height * k)) * 100).toFixed(1)}%`);
    // (drawn at the size it is seen in: a big picture made small by the window alone falls into dots)
    const tallPx = Math.max(24, Math.min(canvas.height, Math.round(box * canvas.height * k * Math.min(2, window.devicePixelRatio || 1) * 1.25)));
    const own = h('canvas', { width: Math.max(2, Math.round((tallPx * canvas.width) / canvas.height)), height: tallPx });
    const g = own.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(canvas, 0, 0, own.width, own.height);
    el.replaceChildren(own);
    el.classList.add('there');
  }
  /** The player's place in a picture. at: { x, y, h, up?, pitch, yaw, light? } (the shares and angles of figures.js / pictures.json). */
  function player(at, cls = '') {
    const el = h(`span.own-fig${cls}`, { 'aria-hidden': 'true' });
    el.at = at;
    setTimeout(() => fill(el), 0); // (it is on the page by then: how big it is seen counts)
    return el;
  }
  /** Every picture on the page wears the skin of now. */
  const again = () => document.querySelectorAll('.own-fig').forEach((el) => el.at && fill(el));
  function skin(next) {
    if (!next?.src) return;
    const same = told?.who === who() && told.src === next.src && Boolean(told.slim) === Boolean(next.slim);
    told = { ...next, who: who() };
    if (!same) again();
  }
  // Another account: its skin, on whatever page.
  let drawnFor = who();
  HS.bus.on('accounts', () => {
    if (drawnFor === who()) return;
    drawnFor = who();
    again();
  });

  const art = (src, cls = '') => h(`img${cls}`, { src, alt: '', draggable: 'false' });
  const LAYER = (id, side, big = '') => `assets/entrances/${id}-${side}${big}.webp`;
  /** The picture of an entrance: its best moment, with the player in the middle of it. */
  function entrance(id) {
    const at = window.HS_ENTRANCES?.figures[id];
    return h('span.ent-pic', h('span.ent-art', art(LAYER(id, 'back')), at ? player(at) : null, art(LAYER(id, 'front'))));
  }
  /** The moving picture of something round the player („Energia”, the jump ring): p – its entry in pictures.json. */
  function strip(id, p) {
    const film = (side) => h('i', { style: { backgroundImage: `url("assets/effects/${id}-${side}.webp")` } });
    const el = player(p.figure, id.startsWith('ring_') ? '.hop' : '');
    // (the jump of the pictures: hammer-client … EffectPictures.jump – styles.css fxp-hop; --lift: how high it is in the still one)
    el.style.setProperty('--lift', Math.max(0, 1.25 * (1 - (((p.best / 15 - 0.2) / 0.62) * 2 - 1) ** 2)).toFixed(3));
    return [film('back'), el, film('front')];
  }

  /**
   * An entrance round the live figure of `host` (js/figure3d.js mount): its big layers behind and in front of the canvas, drawn
   * with that figure's own camera. It comes, stays a moment and goes, again and again – as one sees it on joining a server.
   * null takes it away; restart: from its beginning, also when it is the same one. Answers whether something is shown.
   */
  function stage(host, id = null, { restart = false } = {}) {
    const old = host.querySelector(':scope > .ent-stage');
    if (old?.dataset.entrance === (id ?? '') && !restart) return Boolean(id);
    host.querySelectorAll(':scope > .ent-stage').forEach((el) => el.remove());
    const canvas = host.querySelector(':scope > canvas.fig3');
    if (!id || !canvas || !window.HS_ENTRANCES?.figures[id]) return false;
    const { wide, low } = window.HS_ENTRANCES.stage;
    const side = (name) => h(`span.ent-stage.${name}`, { 'data-entrance': id, 'aria-hidden': 'true', style: { '--ent-w': String(wide * BLOCK), '--ent-up': String((wide - low) * BLOCK) } }, art(LAYER(id, name, '-stage')));
    canvas.before(side('back'));
    canvas.after(side('front'));
    return true;
  }

  HS.figureFx = { layer, entrance, strip, stage, skin, BLOCK, HOP };
})();
