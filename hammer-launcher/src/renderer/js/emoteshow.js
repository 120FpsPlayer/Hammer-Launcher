'use strict';
/* HS.emoteShow – what stands round a figure that plays an emote (emotefigure.js): the light show and what it holds.

   The show is the game's own code: assets/emotes/scenes.js is hammer-client's core/EmoteScenes.java turned into JavaScript by
   tools/scenes2js.js – here is only what it writes with: the pen (core/Fx.java, Pen – coloured quads seen from a camera), the small sums,
   and where a point of the body is (the baked rigs). The things it holds (a guitar, a drum kit) are the mod's models too:
   assets/emotes/props.js, written by scripts/gen-figure.js.

   Places in a show: blocks, y up, the figure's feet at (0, 0, 0), its front towards -z. The figures of emotefigure.js count in model
   pixels, y down, the floor at 24 – PIXELS to a block, as the game draws a player. */
(() => {
  const HS = window.HS;
  const TAU = Math.PI * 2;
  const PIXELS = 16 / 0.9375;
  const FLOOR = 24;
  /** How far away the camera of the pen is (blocks): the launcher looks at its figures without perspective. */
  const AWAY = 12;
  /** The most corners of one frame: five figures' shows. */
  const MOST = 26_000;

  /* ───────────── the sums ───────────── */

  const argb = (rgb, a) => ((Math.round(Math.max(0, Math.min(1, a)) * 255) << 24) | (rgb & 0xffffff)) >>> 0;
  const mix = (a, b, k) => {
    const t = Math.max(0, Math.min(1, k));
    const one = (s) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t);
    return (one(16) << 16) | (one(8) << 8) | one(0);
  };
  const hue = (v) => {
    const q = (v - Math.floor(v)) * 6;
    const x = 1 - Math.abs((q % 2) - 1);
    const r = q < 1 ? 1 : q < 2 ? x : q < 4 ? 0 : q < 5 ? x : 1;
    const g = q < 1 ? x : q < 3 ? 1 : q < 4 ? x : 0;
    const b = q < 2 ? 0 : q < 3 ? x : q < 5 ? 1 : x;
    return (Math.round(60 + r * 195) << 16) | (Math.round(60 + g * 195) << 8) | Math.round(60 + b * 195);
  };
  /** A steady number 0 … 1 for the i-th thing of the k-th kind (core/Show.hash). */
  const hash = (i, k) => {
    let v = Math.imul(i, 0x9e3779b1) ^ Math.imul(k, 0x85ebca6b);
    v ^= v >>> 15;
    v = Math.imul(v, 0x2c1b3c6d);
    v ^= v >>> 12;
    v = Math.imul(v, 0x297a2d39);
    v ^= v >>> 15;
    return (v >>> 8) / (1 << 24);
  };
  /** A picture of pixels as runs: [width, height, row, from, to, row, from, to …] (core/Fx.runs). */
  const runs = (...rows) => {
    const out = [rows[0].length, rows.length];
    rows.forEach((row, r) => {
      for (let i = 0; i < row.length; i++) {
        if (row[i] === '.') continue;
        let j = i;
        while (j < row.length && row[j] !== '.') j++;
        out.push(r, i, j);
        i = j;
      }
    });
    out.push(0);
    return out;
  };

  /* ───────────── the pen (core/Fx.java, Pen) ───────────── */

  const OCT = Array.from({ length: 9 }, (_, i) => [Math.cos((i * TAU) / 8), Math.sin((i * TAU) / 8)]);
  const pen = {
    xyz: new Float32Array(MOST * 3),
    argb: new Uint32Array(MOST),
    vertices: 0,
    limit: MOST,
    cx: 0, cy: 0, cz: 0,
    rx: 1, ry: 0, rz: 0, ux: 0, uy: 1, uz: 0, fx: 0, fy: 0, fz: 1,
    near: 1,
    layer(k) {
      this.near = 1 - 0.0015 * k;
    },
    put(x, y, z, c) {
      const o = this.vertices * 3;
      this.xyz[o] = x * this.near;
      this.xyz[o + 1] = y * this.near;
      this.xyz[o + 2] = z * this.near;
      this.argb[this.vertices++] = c;
    },
    quad(ax, ay, az, bx, by, bz, qx, qy, qz, dx, dy, dz, ca, cb, cq, cd) {
      if (this.vertices + 4 > this.limit || (ca | cb | cq | cd) >>> 24 === 0) return;
      this.put(ax, ay, az, ca);
      this.put(bx, by, bz, cb);
      this.put(qx, qy, qz, cq);
      this.put(dx, dy, dz, cd);
    },
    rect(x, y, z, ax, ay, az, bx, by, bz, hw, hh, c) {
      const [wx, wy, wz, vx, vy, vz] = [ax * hw, ay * hw, az * hw, bx * hh, by * hh, bz * hh];
      this.quad(x - wx - vx, y - wy - vy, z - wz - vz, x + wx - vx, y + wy - vy, z + wz - vz, x + wx + vx, y + wy + vy, z + wz + vz, x - wx + vx, y - wy + vy, z - wz + vz, c, c, c, c);
    },
    glow(x, y, z, radius, rgb, alpha) {
      const mid = argb(rgb, alpha);
      const rim = rgb & 0xffffff;
      if (mid >>> 24 === 0) return;
      const to = (k) => {
        const a = OCT[k][0] * radius;
        const b = OCT[k][1] * radius;
        return [x + this.rx * a + this.ux * b, y + this.ry * a + this.uy * b, z + this.rz * a + this.uz * b];
      };
      for (let i = 0; i < 8; i += 2) this.quad(x, y, z, ...to(i), ...to(i + 1), ...to(i + 2), mid, rim, rim, rim);
    },
    /** (in the game a lamp grows thinner for whoever stands right beside it – here nobody does) */
    lamp(...a) {
      this.glow(...a);
    },
    line(ax, ay, az, bx, by, bz, wa, wb, ca, cb) {
      const [dx, dy, dz] = [bx - ax, by - ay, bz - az];
      const [mx, my, mz] = [this.fx, this.fy, this.fz]; // (everything is looked at the same way)
      let sx = dy * mz - dz * my;
      let sy = dz * mx - dx * mz;
      let sz = dx * my - dy * mx;
      const l = Math.hypot(sx, sy, sz);
      if (l < 1e-6) return;
      sx /= l;
      sy /= l;
      sz /= l;
      const ea = ca & 0xffffff;
      const eb = cb & 0xffffff;
      this.quad(ax - sx * wa, ay - sy * wa, az - sz * wa, ax, ay, az, bx, by, bz, bx - sx * wb, by - sy * wb, bz - sz * wb, ea, ca, cb, eb);
      this.quad(ax, ay, az, ax + sx * wa, ay + sy * wa, az + sz * wa, bx + sx * wb, by + sy * wb, bz + sz * wb, bx, by, bz, ca, ea, eb, cb);
    },
    bitmap(x, y, z, ax, ay, az, bx, by, bz, px, list, c) {
      const w = list[0] * px * 0.5;
      const hh = list[1] * px * 0.5;
      for (let i = 2; i + 2 < list.length; i += 3) {
        const x0 = list[i + 1] * px - w;
        const x1 = list[i + 2] * px - w;
        const y1 = hh - list[i] * px;
        const y0 = y1 - px;
        this.quad(x + ax * x0 + bx * y0, y + ay * x0 + by * y0, z + az * x0 + bz * y0, x + ax * x1 + bx * y0, y + ay * x1 + by * y0, z + az * x1 + bz * y0,
          x + ax * x1 + bx * y1, y + ay * x1 + by * y1, z + az * x1 + bz * y1, x + ax * x0 + bx * y1, y + ay * x0 + by * y1, z + az * x0 + bz * y1, c, c, c, c);
      }
    },
    band(x, y, z, r0, r1, c0, c1, segments, from, to) {
      if ((c0 | c1) >>> 24 === 0) return;
      const step = (to - from) / segments;
      let cos0 = Math.cos(from);
      let sin0 = Math.sin(from);
      for (let i = 1; i <= segments; i++) {
        const cos1 = Math.cos(from + step * i);
        const sin1 = Math.sin(from + step * i);
        this.quad(x + cos0 * r0, y, z + sin0 * r0, x + cos0 * r1, y, z + sin0 * r1, x + cos1 * r1, y, z + sin1 * r1, x + cos1 * r0, y, z + sin1 * r0, c0, c1, c1, c0);
        cos0 = cos1;
        sin0 = sin1;
      }
    },
    ringOnGround(x, y, z, r, half, core, segments) {
      const edge = core & 0xffffff;
      this.band(x, y, z, Math.max(0.01, r - half), r, edge, core, segments, 0, TAU);
      this.band(x, y, z, r, r + half, core, edge, segments, 0, TAU);
    },
    wall(x, y, z, r, height, core, segments) {
      const top = core & 0xffffff;
      let cos0 = 1;
      let sin0 = 0;
      for (let i = 1; i <= segments; i++) {
        const cos1 = Math.cos((TAU * i) / segments);
        const sin1 = Math.sin((TAU * i) / segments);
        this.quad(x + cos0 * r, y, z + sin0 * r, x + cos1 * r, y, z + sin1 * r, x + cos1 * r, y + height, z + sin1 * r, x + cos0 * r, y + height, z + sin0 * r, core, core, top, top);
        cos0 = cos1;
        sin0 = sin1;
      }
    },
    /** Starts a frame seen the way of a 3 × 3 view (right, down, away – row by row, y down) round the point `mid` (blocks). */
    begin(V, mid) {
      this.vertices = 0;
      this.near = 1;
      [this.rx, this.ry, this.rz] = [V[0], -V[1], V[2]];
      [this.ux, this.uy, this.uz] = [-V[3], V[4], -V[5]];
      [this.fx, this.fy, this.fz] = [V[6], -V[7], V[8]];
      this.cx = mid[0] - this.fx * AWAY;
      this.cy = mid[1] - this.fy * AWAY;
      this.cz = mid[2] - this.fz * AWAY;
    },
  };

  /* ───────────── the show ───────────── */

  /** Who is being drawn: its baked rig, how long the emote is. */
  let now = null;
  const spot = [0, 0, 0];
  let seed = 0;
  /** Where a point of a part (its own space, model pixels) is at a moment – only this one part of the rig is worked out. */
  function at(part, t, px, py, pz) {
    const { fig, fps } = now;
    const f = Math.max(0, Math.min(fig.n - 1, t * fps));
    const f0 = Math.floor(f);
    const f1 = Math.min(fig.n - 1, f0 + 1);
    const a = f - f0;
    const [p0, p1, q0, q1] = [f0 * 18 + part * 3, f1 * 18 + part * 3, f0 * 24 + part * 4, f1 * 24 + part * 4];
    const Q = fig.quat;
    const P = fig.pos;
    let x = Q[q0] + (Q[q1] - Q[q0]) * a;
    let y = Q[q0 + 1] + (Q[q1 + 1] - Q[q0 + 1]) * a;
    let z = Q[q0 + 2] + (Q[q1 + 2] - Q[q0 + 2]) * a;
    let w = Q[q0 + 3] + (Q[q1 + 3] - Q[q0 + 3]) * a;
    const l = Math.hypot(x, y, z, w) || 1;
    x /= l;
    y /= l;
    z /= l;
    w /= l;
    // p + 2 · q × (q × p + w · p)
    const tx = 2 * (y * pz - z * py);
    const ty = 2 * (z * px - x * pz);
    const tz = 2 * (x * py - y * px);
    const mx = P[p0] + (P[p1] - P[p0]) * a + px + w * tx + y * tz - z * ty;
    const my = P[p0 + 1] + (P[p1 + 1] - P[p0 + 1]) * a + py + w * ty + z * tx - x * tz;
    const mz = P[p0 + 2] + (P[p1 + 2] - P[p0 + 2]) * a + pz + w * tz + x * ty - y * tx;
    spot[0] = mx / PIXELS;
    spot[1] = (FLOOR - my) / PIXELS;
    spot[2] = -mz / PIXELS;
    return spot;
  }
  const strokes = new Map();
  /** What the drummer strikes: [when, s, u, f, which drum] – baked with the rigs. */
  function struck(id) {
    if (!strokes.has(id)) strokes.set(id, (window.HS_EMOTE_RIGS?.hits?.[id] ?? []).map(([t, x, y, z, drum]) => [t, x / PIXELS, (FLOOR - y) / PIXELS, -z / PIXELS, drum]));
    return strokes.get(id);
  }
  let draw = null;
  function show() {
    draw ??= window.HS_EMOTE_SCENES?.({
      TAU, sin: Math.sin, cos: Math.cos, sqrt: Math.sqrt, floor: Math.floor, idiv: (a, b) => Math.floor(a / b), argb, mix, hue, runs, at,
      h: (i, k) => hash(i + seed * 131, k), length: () => now.ms / 1000, hits: () => struck(now.id),
    });
    return draw;
  }

  let sorted = null;
  const made = { data: new Float32Array(0), count: 0 };
  const colour = new Uint8Array(4);
  /**
   * The show of a scene of emotefigure.js at a moment (seconds), the furthest quad first: { data, count } – per corner its place (the
   * scene's model pixels) and its colour (r, g, b, a: 0 … 1), triangles. null: this emote has none.
   */
  function quads(scene, t) {
    const paint = show();
    if (!paint || scene.clip.loop) return null;
    const mid = [0, 1, 0];
    pen.begin(scene.view, mid);
    const many = scene.figs.length;
    scene.figs.forEach((f, i) => {
      now = { id: scene.clip.id, fig: f.fig, fps: scene.clip.fps, ms: scene.clip.ms };
      seed = i * 3;
      const P = f.place;
      // left and front of a figure on the ground: its own x and −z turned to where it looks
      const base = [f.x / PIXELS - pen.cx, -pen.cy, f.z / PIXELS - pen.cz, P[0], P[6], -P[2], -P[8]];
      pen.limit = Math.min(MOST, pen.vertices + 7000);
      paint(pen, scene.clip.id, t, i, scene.crew ? 3 : many, scene.clip.duo ? scene.clip.apart / 2 / PIXELS : scene.clip.crew ? scene.clip.apart / PIXELS : 0, base);
    });
    const n = pen.vertices / 4;
    if (!n) return null;
    if (!sorted || sorted.length < n) sorted = new Float64Array(Math.max(n, 2048));
    const xyz = pen.xyz;
    // the depth of its middle and its number in one value: sorting numbers makes nothing new
    for (let q = 0; q < n; q++) {
      const o = q * 12;
      const deep = (xyz[o] + xyz[o + 6]) * pen.fx + (xyz[o + 1] + xyz[o + 7]) * pen.fy + (xyz[o + 2] + xyz[o + 8]) * pen.fz;
      sorted[q] = -Math.round(deep * 1e5) * 8192 + q;
    }
    const order = sorted.subarray(0, n).sort();
    if (made.data.length < n * 42) made.data = new Float32Array(Math.ceil(n * 1.4) * 42);
    const out = made.data;
    let w = 0;
    for (let k = 0; k < n; k++) {
      const q = ((order[k] % 8192) + 8192) % 8192;
      for (const c of CORNERS) {
        const v = q * 4 + c;
        const o = v * 3;
        const col = pen.argb[v];
        out[w] = (xyz[o] + pen.cx) * PIXELS;
        out[w + 1] = FLOOR - (xyz[o + 1] + pen.cy) * PIXELS;
        out[w + 2] = (xyz[o + 2] + pen.cz) * PIXELS;
        out[w + 3] = ((col >>> 16) & 255) / 255;
        out[w + 4] = ((col >>> 8) & 255) / 255;
        out[w + 5] = (col & 255) / 255;
        out[w + 6] = (col >>> 24) / 255;
        w += 7;
      }
    }
    made.count = n * 6;
    void colour;
    return made;
  }
  const CORNERS = [0, 1, 2, 0, 2, 3];

  /* ───────────── what they hold ───────────── */

  const BONES = ['head', 'body', 'rightArm', 'leftArm', 'rightLeg', 'leftLeg', 'root'];
  const DEG = Math.PI / 180;
  const spun = (x, y, z, [rx, ry, rz]) => {
    const y1 = y * Math.cos(rx) - z * Math.sin(rx);
    const z1 = y * Math.sin(rx) + z * Math.cos(rx);
    const x2 = x * Math.cos(ry) + z1 * Math.sin(ry);
    const z2 = -x * Math.sin(ry) + z1 * Math.cos(ry);
    return [x2 * Math.cos(rz) - y1 * Math.sin(rz), x2 * Math.sin(rz) + y1 * Math.cos(rz), z2];
  };
  /** The sides of a box – Minecraft's own unfolding: [[4 × (x, y, z, u, v)], direction]. */
  function boxSides([ox, oy, oz, w, hh, d, u, v, grow = 0, mirror = 0]) {
    let [x0, x1] = [ox - grow, ox + w + grow];
    const [y0, z0, y1, z1] = [oy - grow, oz - grow, oy + hh + grow, oz + d + grow];
    if (mirror) [x0, x1] = [x1, x0];
    const c = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
    const [k, l, m, n, o, q, r] = [u + d, u + d + w, u + d + w + w, u + d + w + d, u + d + w + d + w, v + d, v + d + hh];
    const out = [];
    const side = (corners, u1, v1, u2, v2, dir) => out.push([corners.map((at_, i) => [...c[at_], [u2, u1, u1, u2][i], [v1, v1, v2, v2][i]]), mirror ? [-dir[0], dir[1], dir[2]] : dir]);
    if (w * d > 0) side([5, 4, 0, 1], k, v, l, q, [0, -1, 0]), side([2, 3, 7, 6], l, q, m, v, [0, 1, 0]);
    if (d * hh > 0) side([0, 4, 7, 3], u, q, k, r, [-1, 0, 0]);
    if (w * hh > 0) side([1, 0, 3, 2], k, q, l, r, [0, 0, -1]);
    if (d * hh > 0) side([5, 1, 2, 6], l, q, n, r, [1, 0, 0]);
    if (w * hh > 0) side([4, 5, 6, 7], n, q, o, r, [0, 0, 1]);
    return out;
  }
  const meshes = new Map();
  /**
   * A prop as triangles: { id, data, solid, count, frames, fps, file } – per corner its place in the bone's space, the picture (0–1),
   * the side's direction and the bone (0 … 5 the joints, 6 the figure itself, 7 what turns there); the first `solid` are cut out and lit, the rest is light.
   */
  function propMesh(key) {
    if (meshes.has(key)) return meshes.get(key);
    const raw = window.HS_EMOTE_PROPS?.items?.[key];
    if (!raw) return null;
    const [ku, kv] = [raw.d / raw.t[0], raw.d / raw.t[1]];
    const lists = [[], []];
    let spin = null; // what turns by itself round its own middle (the mirror ball)
    for (const p of raw.p) {
      let bone = Math.max(0, BONES.indexOf(p.b));
      if (p.a === 'spin' && bone === 6) {
        bone = 7;
        spin = { x: p.o[0], z: p.o[2], rate: p.v ?? 1 };
      }
      const lit = p.l !== undefined ? Boolean(p.l) : Boolean(raw.l);
      const rot = (p.r ?? [0, 0, 0]).map((a) => a * DEG);
      const size = p.s ?? 1;
      for (const box of p.x) {
        for (const [pts, dir] of boxSides(box)) {
          const n = spun(...dir, rot);
          const cu = (pts[0][3] + pts[2][3]) / 2;
          const cv = (pts[0][4] + pts[2][4]) / 2;
          for (const i of CORNERS) {
            const [x, y, z, u, v] = pts[i];
            const at_ = spun(x * size, y * size, z * size, rot);
            lists[lit ? 1 : 0].push(at_[0] + p.o[0], at_[1] + p.o[1], at_[2] + p.o[2], (u + Math.sign(cu - u) * 0.015) * ku, (v + Math.sign(cv - v) * 0.015) * kv, n[0], n[1], n[2], bone);
          }
        }
      }
    }
    const mesh = { key, spin, data: new Float32Array([...lists[0], ...lists[1]]), solid: lists[0].length / 9, count: (lists[0].length + lists[1].length) / 9, frames: raw.n ?? 1, fps: raw.fps ?? 10, file: raw.f ?? key.split('/')[1] };
    meshes.set(key, mesh);
    return mesh;
  }
  const pics = new Map();
  /** The pictures of a prop, every frame – loaded once. */
  function propPics(mesh) {
    if (!mesh) return Promise.resolve(null);
    if (!pics.has(mesh.key)) {
      const load = (name) => new Promise((resolve) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = window.HS_EMOTE_PROPS.pics[name] ?? '';
      });
      pics.set(mesh.key, Promise.all(Array.from({ length: mesh.frames }, (_, i) => load(i ? `${mesh.file}_f${i}` : mesh.file))).then((all) => (all.every(Boolean) ? all : null)));
    }
    return pics.get(mesh.key);
  }

  HS.emoteShow = { quads, propMesh, propPics, PIXELS, hash, pen };
})();
