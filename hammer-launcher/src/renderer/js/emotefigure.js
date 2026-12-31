'use strict';
/* HS.emoteFigure – the player's own skin really doing an emote (Sklep: the window and the tiles of an emote; Szafa →
   Styl → „Emotki”). A duo emote shows two figures: the player and „Hammer Bot”, the launcher's own robot.

   The motion is the game's, not written a second time: assets/emotes/rigs.js holds every emote sampled from Hammer
   Client's own code (hammer-client … core/EmoteBakeTest.java writes it and fails when it is out of date) – per frame
   the six joints of the player model (place in model pixels, rotation as the game's model parts turn: z, then y, then
   x; y grows downwards, the front is -z). Here the frames are played with the steps between them smoothed.
   „Chód” and „Poza” (ids walk_… and pose_…) come the same way from assets/emotes/moves.js (core/MoveBakeTest.java): they go
   round without a rest, and a pose has a figure of its own for a hand that holds something.

   Round the figures stands the light show of the emote, and in their hands is what it plays on – both the game's own (emoteshow.js).

   Drawn with WebGL: the player model's boxes with the skin on them (both layers, the second one a little bigger and cut
   out where the skin is see-through), sharp pixels, a depth buffer (arms cross the body in a hug), soft light by side
   and a soft shadow on the floor that shrinks when the figure hops.

   The launcher must cost nothing while a game runs, and Chromium allows only a few WebGL contexts, so:
   - there is ONE context for the whole launcher, on a canvas that is never on the page; every picture on the page is
     a plain 2D canvas the finished frame is copied to. The context is let go a moment after the last frame;
   - the frame loop stops when the picture is gone from the page, the window is hidden or :root has fx-hold (a game
     is starting or running, the window is in the background) – a still picture stays;
   - with less motion asked for by the system there is one telling frame and no loop;
   - no WebGL (or no rigs) → nothing is shown and the caller keeps its plain icon. */
(() => {
  const HS = window.HS;
  const { h } = HS;

  const SCENES_SRC = 'assets/emotes/scenes.js';
  const PROPS_SRC = 'assets/emotes/props.js';
  const RIGS_SRC = 'assets/emotes/rigs.js';
  const MOVES_SRC = 'assets/emotes/moves.js';
  const BOT_SRC = 'assets/emotes/hammer-bot.js';
  /** A round of the loop: a moment standing, the emote, a rest (ms). */
  const LEAD_MS = 320;
  const REST_MS = 760;
  /** The context is let go this long after the last frame was drawn. */
  const RELEASE_MS = 1500;
  /** The view: a little from above; a figure alone is seen with its right side a little towards us. */
  const PITCH = 0.2;
  const YAW_SOLO = -0.45;
  /** Two figures face each other; the view is turned so the player's face shows. */
  const YAW_DUO = 0.42;
  /** How big a moving picture shows its figures: a standing one's share of the height, the air round the whole emote. */
  const FRAME = { solo: { tall: 0.8, air: 0.04 }, duo: { tall: 0.76, air: 0.03 }, crew: { tall: 0.72, air: 0.03 } };
  /** The room of a light show round the middle (model pixels: to a side, up from the floor). */
  const SHOW_ROOM = { solo: [29, 50], duo: [34, 50], crew: [40, 54] };
  /** A crew's three stand in a circle: the player at the back, facing us, two Hammer Bots in front to the left and the right (angles from the back). */
  const CREW_AT = [0, 1.9, -1.9];
  /** The floor: the feet of a standing figure (model pixels below the neck). */
  const FLOOR = 24;
  /** Light from the upper left, a little from the front (view space, towards the light) – as on the game's wheel. */
  const LIGHT = (() => {
    const v = [-0.42, -0.78, -0.46];
    const n = Math.hypot(...v);
    return v.map((x) => x / n);
  })();

  /* ───────────── the baked emotes ───────────── */

  let rigsAsked = null;
  const addScript = (src) =>
    new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = () => reject(new Error(src));
      document.head.append(s);
    });
  /** The emotes (rigs.js) and the buddy's skin – loaded when first needed, never at the launcher's start. */
  function loadData() {
    rigsAsked ??= Promise.all([
      window.HS_EMOTE_RIGS ? null : addScript(RIGS_SRC),
      window.HS_HAMMER_BOT ? null : addScript(BOT_SRC),
      window.HS_EMOTE_SCENES ? null : addScript(SCENES_SRC).catch(() => null), // (without them the figure still moves)
      window.HS_EMOTE_PROPS ? null : addScript(PROPS_SRC).catch(() => null),
    ])
      .then(() => {
        if (!window.HS_EMOTE_RIGS?.emotes || !window.HS_HAMMER_BOT) throw new Error('emote data');
        return window.HS_EMOTE_RIGS;
      })
      .catch((e) => {
        rigsAsked = null;
        throw e;
      });
    return rigsAsked;
  }

  let movesAsked = null;
  /** The ways of walking and the poses (moves.js) – loaded when the first one is wanted. */
  function loadMoves() {
    movesAsked ??= (window.HS_MOVE_RIGS ? Promise.resolve() : addScript(MOVES_SRC))
      .then(() => {
        if (!window.HS_MOVE_RIGS?.moves) throw new Error('moves data');
        return window.HS_MOVE_RIGS;
      })
      .catch((e) => {
        movesAsked = null;
        throw e;
      });
    return movesAsked;
  }
  /** A way of walking or a pose, not an emote? */
  const isMove = (id) => /^(walk|pose)_/.test(id ?? '');
  /** What an emote – or a walk, a pose – needs: its own file (and the buddy's skin with the emotes). */
  const dataFor = (id) => (isMove(id) ? loadMoves() : loadData());

  const clips = new Map();
  /**
   * An emote ready to play: { id, ms, fps, still, duo, apart, figures: [{ n, pos, quat }] } – per frame and part the
   * joint's place (3 numbers) and its rotation as a quaternion (x, y, z, w), so the steps between frames stay smooth
   * whatever way the angles were written. A walk and a pose: `loop` (the last frame is the first one again) and `held`, the
   * same with an item in the right hand – and with a shield in the left one too.
   */
  function clipOf(id) {
    if (clips.has(id)) return clips.get(id);
    const data = isMove(id) ? window.HS_MOVE_RIGS : window.HS_EMOTE_RIGS;
    const e = (data?.emotes ?? data?.moves)?.[id];
    if (!e) return null;
    const figures = e.rigs.map((r) => {
      const raw = atob(r.d);
      const moving = r.c.length;
      const n = moving ? raw.length / 2 / moving : 1;
      const row = r.k.slice();
      const pos = new Float32Array(n * 18);
      const quat = new Float32Array(n * 24);
      let at = 0;
      for (let f = 0; f < n; f++) {
        for (let i = 0; i < moving; i++, at += 2) {
          const v = raw.charCodeAt(at) | (raw.charCodeAt(at + 1) << 8);
          row[r.c[i]] = v >= 32768 ? v - 65536 : v;
        }
        for (let part = 0; part < 6; part++) {
          for (let k = 0; k < 3; k++) pos[f * 18 + part * 3 + k] = row[part * 6 + k] / data.pos;
          const q = quatOf(row[part * 6 + 3] / data.rot, row[part * 6 + 4] / data.rot, row[part * 6 + 5] / data.rot);
          const o = f * 24 + part * 4;
          // the same rotation has two quaternions: keep the one next to the frame before, so the step between is short
          if (f > 0 && q[0] * quat[o - 24] + q[1] * quat[o - 23] + q[2] * quat[o - 22] + q[3] * quat[o - 21] < 0) for (let k = 0; k < 4; k++) q[k] = -q[k];
          quat.set(q, o);
        }
      }
      return { n, pos, quat };
    });
    const loop = isMove(id);
    const clip = { id, ms: e.ms, fps: e.fps ?? data.fps, still: e.still, duo: Boolean(e.duo), crew: Boolean(e.crew), apart: e.apart ?? 0, props: e.props ?? null, loop, figures: loop ? figures.slice(0, 1) : figures, held: loop ? figures : null, bounds: new Map() };
    clips.set(id, clip);
    return clip;
  }

  /** The quaternion (x, y, z, w) of Rz(z) · Ry(y) · Rx(x) – the order the game's model parts turn in. */
  function quatOf(x, y, z) {
    const cx = Math.cos(x / 2);
    const sx = Math.sin(x / 2);
    const cy = Math.cos(y / 2);
    const sy = Math.sin(y / 2);
    const cz = Math.cos(z / 2);
    const sz = Math.sin(z / 2);
    return [sx * cy * cz - cx * sy * sz, cx * sy * cz + sx * cy * sz, cx * cy * sz - sx * sy * cz, cx * cy * cz + sx * sy * sz];
  }

  /**
   * The six parts of a figure at a moment (frames, may lie between two): fills `out` with a 4 × 4 matrix per part
   * (column by column, as WebGL wants them) – the part's rotation and the place of its joint.
   */
  function poseInto(fig, frame, out) {
    const f = Math.max(0, Math.min(fig.n - 1, frame));
    const f0 = Math.floor(f);
    const f1 = Math.min(fig.n - 1, f0 + 1);
    const a = f - f0;
    for (let part = 0; part < 6; part++) {
      const p0 = f0 * 18 + part * 3;
      const p1 = f1 * 18 + part * 3;
      const q0 = f0 * 24 + part * 4;
      const q1 = f1 * 24 + part * 4;
      let x = fig.quat[q0] + (fig.quat[q1] - fig.quat[q0]) * a;
      let y = fig.quat[q0 + 1] + (fig.quat[q1 + 1] - fig.quat[q0 + 1]) * a;
      let z = fig.quat[q0 + 2] + (fig.quat[q1 + 2] - fig.quat[q0 + 2]) * a;
      let w = fig.quat[q0 + 3] + (fig.quat[q1 + 3] - fig.quat[q0 + 3]) * a;
      const len = Math.hypot(x, y, z, w) || 1;
      x /= len;
      y /= len;
      z /= len;
      w /= len;
      const o = part * 16;
      out[o] = 1 - 2 * (y * y + z * z);
      out[o + 1] = 2 * (x * y + w * z);
      out[o + 2] = 2 * (x * z - w * y);
      out[o + 3] = 0;
      out[o + 4] = 2 * (x * y - w * z);
      out[o + 5] = 1 - 2 * (x * x + z * z);
      out[o + 6] = 2 * (y * z + w * x);
      out[o + 7] = 0;
      out[o + 8] = 2 * (x * z + w * y);
      out[o + 9] = 2 * (y * z - w * x);
      out[o + 10] = 1 - 2 * (x * x + y * y);
      out[o + 11] = 0;
      out[o + 12] = fig.pos[p0] + (fig.pos[p1] - fig.pos[p0]) * a;
      out[o + 13] = fig.pos[p0 + 1] + (fig.pos[p1 + 1] - fig.pos[p0 + 1]) * a;
      out[o + 14] = fig.pos[p0 + 2] + (fig.pos[p1 + 2] - fig.pos[p0 + 2]) * a;
      out[o + 15] = 1;
    }
    return out;
  }
  /** A point of a part (in the part's own space) in the figure's space. */
  const through = (m, part, x, y, z) => {
    const o = part * 16;
    return [m[o] * x + m[o + 4] * y + m[o + 8] * z + m[o + 12], m[o + 1] * x + m[o + 5] * y + m[o + 9] * z + m[o + 13], m[o + 2] * x + m[o + 6] * y + m[o + 10] * z + m[o + 14]];
  };

  /* ───────────── the player model ───────────── */

  /**
   * The boxes of the player model round their joints: [x, y, z, width, height, depth], where the box lies on the skin
   * and where its second layer does, and how far the second layer stands off. Slim skins have arms 3 pixels wide.
   */
  const boxesOf = (slim) => [
    { box: [-4, -8, -4, 8, 8, 8], at: [0, 0], over: [32, 0], grow: 0.5 },
    { box: [-4, 0, -2, 8, 12, 4], at: [16, 16], over: [16, 32], grow: 0.25 },
    { box: slim ? [-2, -2, -2, 3, 12, 4] : [-3, -2, -2, 4, 12, 4], at: [40, 16], over: [40, 32], grow: 0.25 },
    { box: slim ? [-1, -2, -2, 3, 12, 4] : [-1, -2, -2, 4, 12, 4], at: [32, 48], over: [48, 48], grow: 0.25 },
    { box: [-2, 0, -2, 4, 12, 4], at: [0, 16], over: [0, 32], grow: 0.25 },
    { box: [-2, 0, -2, 4, 12, 4], at: [16, 48], over: [0, 48], grow: 0.25 },
  ];
  /** Numbers per corner: place (3), skin pixel (2), the side's outward direction (3), part, layer. */
  const STRIDE = 10;
  const meshes = new Map();
  /** Every side of every box of a figure as triangles (both layers): { data, count }. */
  function meshOf(slim) {
    const key = slim ? 'slim' : 'classic';
    if (meshes.has(key)) return meshes.get(key);
    const out = [];
    boxesOf(slim).forEach(({ box, at, over, grow }, part) => {
      for (let layer = 0; layer < 2; layer++) {
        const g = layer ? grow : 0;
        const [bx, by, bz, w, hh, d] = box;
        const [x0, y0, z0, x1, y1, z1] = [bx - g, by - g, bz - g, bx + w + g, by + hh + g, bz + d + g];
        const [u, v] = layer ? over : at;
        // each side: its direction, then four corners with the skin pixel that lies there – the skin is the box
        // unfolded: top and bottom above, then right side, front, left side, back in a row
        const sides = [
          [[-1, 0, 0], [x0, y0, z1, u, v + d], [x0, y0, z0, u + d, v + d], [x0, y1, z0, u + d, v + d + hh], [x0, y1, z1, u, v + d + hh]],
          [[1, 0, 0], [x1, y0, z0, u + d + w, v + d], [x1, y0, z1, u + d + w + d, v + d], [x1, y1, z1, u + d + w + d, v + d + hh], [x1, y1, z0, u + d + w, v + d + hh]],
          [[0, -1, 0], [x0, y0, z1, u + d, v], [x1, y0, z1, u + d + w, v], [x1, y0, z0, u + d + w, v + d], [x0, y0, z0, u + d, v + d]],
          [[0, 1, 0], [x0, y1, z1, u + d + w, v], [x1, y1, z1, u + d + w + w, v], [x1, y1, z0, u + d + w + w, v + d], [x0, y1, z0, u + d + w, v + d]],
          [[0, 0, -1], [x0, y0, z0, u + d, v + d], [x1, y0, z0, u + d + w, v + d], [x1, y1, z0, u + d + w, v + d + hh], [x0, y1, z0, u + d, v + d + hh]],
          [[0, 0, 1], [x1, y0, z1, u + d + w + d, v + d], [x0, y0, z1, u + d + w + d + w, v + d], [x0, y1, z1, u + d + w + d + w, v + d + hh], [x1, y1, z1, u + d + w + d, v + d + hh]],
        ];
        for (const [n, ...corners] of sides) {
          // a hair inside the side's own pixels, so the neighbour on the skin never bleeds in at an edge
          const cu = (corners[0][3] + corners[2][3]) / 2;
          const cv = (corners[0][4] + corners[2][4]) / 2;
          for (const i of [0, 1, 2, 0, 2, 3]) {
            const c = corners[i];
            out.push(c[0], c[1], c[2], (c[3] + Math.sign(cu - c[3]) * 0.02) / 64, (c[4] + Math.sign(cv - c[4]) * 0.02) / 64, n[0], n[1], n[2], part, layer);
          }
        }
      }
    });
    const mesh = { data: new Float32Array(out), count: out.length / STRIDE };
    meshes.set(key, mesh);
    return mesh;
  }

  /* ───────────── skins ───────────── */

  /** Keeps a map of pictures small: `key` becomes the newest, what was asked for longest ago goes when there are more than `most`. */
  const keep = (map, key, value, most) => {
    map.delete(key);
    map.set(key, value);
    while (map.size > most) map.delete(map.keys().next().value);
    return value;
  };
  const skins = new Map();
  const flipped = (g, img, sx, sy, sw, sh, dx, dy) => {
    g.save();
    g.translate(dx + sw, dy);
    g.scale(-1, 1);
    g.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
    g.restore();
  };
  /**
   * A skin as a 64 × 64 picture ready for the model: { canvas }. An old 64 × 32 skin has no left arm and leg of its
   * own – they are the right ones mirrored, as the game does it. null when the picture cannot be used (it did not
   * load, or it comes from another site that does not let pages read it).
   */
  function skinOf(src) {
    if (!src) return Promise.resolve(null);
    if (skins.has(src)) return keep(skins, src, skins.get(src), 12);
    const asked = new Promise((resolve) => {
      const img = new Image();
      if (/^https?:/.test(src)) img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const w = img.naturalWidth;
          const k = w / 64;
          const legacy = img.naturalHeight * 2 === w;
          if (!(k >= 1) || (!legacy && img.naturalHeight !== w)) return resolve(null);
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = w;
          const g = canvas.getContext('2d');
          g.imageSmoothingEnabled = false;
          g.drawImage(img, 0, 0);
          if (legacy) {
            // the left leg (16, 48) from the right one (0, 16) and the left arm (32, 48) from the right one (40, 16):
            // every side mirrored, the outer and inner sides swapped
            for (const [sx, sy, dx, dy] of [[0, 16, 16, 48], [40, 16, 32, 48]]) {
              const s = (x, y, ww, hh, tx, ty) => flipped(g, img, (sx + x) * k, (sy + y) * k, ww * k, hh * k, (dx + tx) * k, (dy + ty) * k);
              s(4, 0, 4, 4, 4, 0);
              s(8, 0, 4, 4, 8, 0);
              s(0, 4, 4, 12, 8, 4);
              s(4, 4, 4, 12, 4, 4);
              s(8, 4, 4, 12, 0, 4);
              s(12, 4, 4, 12, 12, 4);
            }
          }
          g.getImageData(0, 0, 1, 1); // throws when the picture may not be read – WebGL would refuse it too
          resolve({ canvas });
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = src;
    });
    skins.set(src, asked);
    return asked;
  }

  /* ───────────── the one WebGL context ───────────── */

  const VERT = `
attribute vec3 aPos;
attribute vec2 aUv;
attribute vec3 aNor;
attribute vec2 aWho;
uniform mat4 uPart[6];
uniform mat4 uScene;
uniform mat3 uTurn;
uniform vec3 uLight;
varying vec2 vUv;
varying float vLight;
varying float vLayer;
void main() {
  mat4 m = uPart[int(aWho.x + 0.5)];
  vec3 n = normalize(uTurn * (m * vec4(aNor, 0.0)).xyz);
  vLight = 0.6 + 0.4 * max(0.0, dot(n, uLight)) + 0.05 * max(0.0, -n.y);
  vUv = aUv;
  vLayer = aWho.y;
  gl_Position = uScene * (m * vec4(aPos, 1.0));
}`;
  const FRAG = `
precision mediump float;
uniform sampler2D uSkin;
varying vec2 vUv;
varying float vLight;
varying float vLayer;
void main() {
  vec4 c = texture2D(uSkin, vUv);
  if (vLayer > 0.5 && c.a < 0.5) discard;
  gl_FragColor = vec4(c.rgb * vLight, 1.0);
}`;
  const SHADOW_VERT = `
attribute vec2 aCorner;
uniform mat4 uView;
uniform vec3 uCentre;
uniform vec2 uRadius;
varying vec2 vAt;
void main() {
  vAt = aCorner;
  gl_Position = uView * vec4(uCentre.x + aCorner.x * uRadius.x, uCentre.y, uCentre.z + aCorner.y * uRadius.y, 1.0);
}`;
  const SHADOW_FRAG = `
precision mediump float;
uniform float uAlpha;
varying vec2 vAt;
void main() {
  float a = uAlpha * smoothstep(1.0, 0.25, length(vAt));
  gl_FragColor = vec4(0.0, 0.0, 0.0, a);
}`;

  /** What a figure holds: the same light as the figure's; its glowing parts at their full colour. */
  const PROP_VERT = `
attribute vec3 aPos;
attribute vec2 aUv;
attribute vec3 aNor;
attribute float aBone;
uniform mat4 uPart[8];
uniform mat4 uScene;
uniform mat3 uTurn;
uniform vec3 uLight;
varying vec2 vUv;
varying float vLight;
void main() {
  mat4 m = uPart[int(aBone + 0.5)];
  vec3 n = normalize(uTurn * (m * vec4(aNor, 0.0)).xyz);
  vLight = 0.62 + 0.42 * max(0.0, dot(n, uLight)) + 0.05 * max(0.0, -n.y);
  vUv = aUv;
  gl_Position = uScene * (m * vec4(aPos, 1.0));
}`;
  const PROP_FRAG = `
precision mediump float;
uniform sampler2D uSkin;
uniform float uLit;
varying vec2 vUv;
varying float vLight;
void main() {
  vec4 c = texture2D(uSkin, vUv);
  if (uLit < 0.5) {
    if (c.a < 0.5) discard;
    gl_FragColor = vec4(c.rgb * vLight, 1.0);
  } else {
    if (c.a < 0.02) discard;
    gl_FragColor = vec4(c.rgb * c.a, c.a);
  }
}`;
  /** The light show: coloured quads. */
  const SHOW_VERT = `
attribute vec3 aPos;
attribute vec4 aColor;
uniform mat4 uView;
varying vec4 vColor;
void main() {
  vColor = aColor;
  gl_Position = uView * vec4(aPos, 1.0);
}`;
  const SHOW_FRAG = `
precision mediump float;
varying vec4 vColor;
void main() {
  gl_FragColor = vec4(vColor.rgb * vColor.a, vColor.a);
}`;

  let R = null;
  let broken = 0;
  let releaseTimer = 0;
  const stats = { made: 0, freed: 0, frames: 0 };

  function program(gl, vs, fs) {
    const make = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader');
      return s;
    };
    const p = gl.createProgram();
    gl.attachShader(p, make(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, make(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'program');
    return p;
  }

  /** The context, made when a frame is wanted; null when this computer has no WebGL (tried a few times, then never). */
  function renderer() {
    clearTimeout(releaseTimer);
    releaseTimer = 0;
    if (R) return R;
    if (broken >= 3) return null;
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 16;
      canvas.height = 16;
      const opts = { alpha: true, antialias: true, depth: true, stencil: false, premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: 'low-power' };
      const gl = canvas.getContext('webgl', opts) || canvas.getContext('experimental-webgl', opts);
      if (!gl) throw new Error('no WebGL');
      const r = { canvas, gl, textures: new Map(), buffers: new Map() };
      canvas.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        if (R === r) R = null; // the next frame makes a new one
      });
      r.figure = program(gl, VERT, FRAG);
      r.shadow = program(gl, SHADOW_VERT, SHADOW_FRAG);
      r.at = {};
      for (const name of ['aPos', 'aUv', 'aNor', 'aWho']) r.at[name] = gl.getAttribLocation(r.figure, name);
      r.un = {};
      for (const name of ['uPart', 'uScene', 'uTurn', 'uLight', 'uSkin']) r.un[name] = gl.getUniformLocation(r.figure, name);
      r.sat = gl.getAttribLocation(r.shadow, 'aCorner');
      r.sun = {};
      for (const name of ['uView', 'uCentre', 'uRadius', 'uAlpha']) r.sun[name] = gl.getUniformLocation(r.shadow, name);
      r.prop = program(gl, PROP_VERT, PROP_FRAG);
      r.pat = {};
      for (const name of ['aPos', 'aUv', 'aNor', 'aBone']) r.pat[name] = gl.getAttribLocation(r.prop, name);
      r.pun = {};
      for (const name of ['uPart', 'uScene', 'uTurn', 'uLight', 'uSkin', 'uLit']) r.pun[name] = gl.getUniformLocation(r.prop, name);
      r.show = program(gl, SHOW_VERT, SHOW_FRAG);
      r.wat = { aPos: gl.getAttribLocation(r.show, 'aPos'), aColor: gl.getAttribLocation(r.show, 'aColor') };
      r.wun = gl.getUniformLocation(r.show, 'uView');
      r.lights = gl.createBuffer();
      r.quad = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, r.quad);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);
      stats.made += 1;
      R = r;
      return r;
    } catch {
      broken += 1;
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
    try {
      r.gl.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {
      // already gone
    }
    r.canvas.width = 1;
    r.canvas.height = 1;
  }
  const releaseSoon = () => {
    clearTimeout(releaseTimer);
    releaseTimer = setTimeout(release, RELEASE_MS);
  };

  function textureOf(r, skin) {
    return pictureOf(r, skin.canvas);
  }
  function pictureOf(r, picture) {
    let tex = r.textures.get(picture);
    if (tex) return tex;
    const gl = r.gl;
    tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    r.textures.set(picture, tex);
    return tex;
  }
  function bufferOf(r, slim) {
    const key = slim ? 'slim' : 'classic';
    let buf = r.buffers.get(key);
    if (buf) return buf;
    const gl = r.gl;
    buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, meshOf(slim).data, gl.STATIC_DRAW);
    r.buffers.set(key, buf);
    return buf;
  }

  /* ───────────── a scene: one or two figures and the view on them ───────────── */

  /**
   * What is drawn: the emote, who plays it (skin + slim arms per figure) and where each one stands – a figure alone
   * in the middle; the two of a duo emote `apart` model pixels from each other, turned face to face (the player on
   * the left); the three of a crew emote round the middle of their circle, `apart` from it.
   */
  function sceneOf(clip, people) {
    const crew = clip.crew;
    const duo = clip.figures.length > 1 && !crew;
    const yaw = duo ? YAW_DUO : crew ? 0.12 : YAW_SOLO;
    const view = mul3(rotX(PITCH), rotY(yaw));
    const figs = clip.figures.map((fig, i) => {
      const turn = duo ? (i === 0 ? -Math.PI / 2 : Math.PI / 2) : crew ? CREW_AT[i] : 0;
      const x = duo ? (i === 0 ? -1 : 1) * (clip.apart / 2) : crew ? Math.sin(CREW_AT[i]) * clip.apart : 0;
      const z = crew ? Math.cos(CREW_AT[i]) * clip.apart : 0;
      return { fig, skin: people[i].skin, slim: Boolean(people[i].slim), prop: people[i].prop, place: rotY(turn), x, z, turn: mul3(view, rotY(turn)), mats: new Float32Array(96) };
    });
    return { clip, duo, view, figs, key: duo ? 'duo' : crew ? 'crew' : 'solo' };
  }
  const rotX = (a) => [1, 0, 0, 0, Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a)];
  const rotY = (a) => [Math.cos(a), 0, Math.sin(a), 0, 1, 0, -Math.sin(a), 0, Math.cos(a)];
  /** 3 × 3 matrices, row by row. */
  const mul3 = (a, b) => {
    const r = new Array(9);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j];
    return r;
  };
  const apply3 = (m, x, y, z) => [m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z];

  /**
   * The room the figures need on the screen (view space, model pixels): { x0, x1, y0, y1 } over the frames from..to –
   * the whole emote for a moving picture (nothing ever leaves it), one frame for a still one.
   */
  function boundsOf(scene, from, to) {
    const key = `${scene.key}:${from}:${to}`;
    const kept = scene.clip.bounds.get(key);
    if (kept) return kept;
    const b = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
    const add = (v) => {
      b.x0 = Math.min(b.x0, v[0]);
      b.x1 = Math.max(b.x1, v[0]);
      b.y0 = Math.min(b.y0, v[1]);
      b.y1 = Math.max(b.y1, v[1]);
    };
    const mats = new Float32Array(96);
    const boxes = boxesOf(false);
    for (const f of scene.figs) {
      for (let frame = from; frame <= to; frame++) {
        poseInto(f.fig, frame, mats);
        boxes.forEach(({ box, grow }, part) => {
          for (let c = 0; c < 8; c++) {
            const p = through(mats, part, box[0] - grow + (c & 1) * (box[3] + 2 * grow), box[1] - grow + ((c >> 1) & 1) * (box[4] + 2 * grow), box[2] - grow + ((c >> 2) & 1) * (box[5] + 2 * grow));
            const s = apply3(f.place, p[0], p[1], p[2]);
            add(apply3(scene.view, s[0] + f.x, s[1], s[2] + f.z));
          }
        });
      }
      // the shadow under where the figure stands
      for (const [dx, dz] of [[-7, 0], [7, 0], [0, -5], [0, 5]]) add(apply3(scene.view, f.x + dx, FLOOR, f.z + dz));
    }
    // … and most of its light show – a moving picture has room for it
    if (to > from && !scene.clip.loop && HS.emoteShow) {
      const [side, high] = SHOW_ROOM[scene.key];
      for (const x of [-side, side]) add([x, apply3(scene.view, 0, FLOOR - high, 0)[1], 0]);
    }
    scene.clip.bounds.set(key, b);
    return b;
  }

  /**
   * How the scene lies on a picture of w × h pixels: { s (pixels per model pixel), cx, top } – as big as fits with a
   * little air around, never bigger than `tall` of the height for a standing figure, the floor near the bottom.
   */
  function fitOf(scene, w, h, { from, to, tall = 0.74, air = 0.06, over = air }) {
    const b = boundsOf(scene, from, to);
    const padX = w * air;
    const padTop = h * over;
    const padBottom = h * 0.05;
    const s = Math.min((w - 2 * padX) / (b.x1 - b.x0), (h - padTop - padBottom) / (b.y1 - b.y0), (h * tall) / 33);
    return { s, cx: (b.x0 + b.x1) / 2, top: b.y1 - (h - padBottom) / s };
  }

  /** Draws the scene at a frame into the context's own canvas (its top left w × h pixels). False: no context. */
  function render(scene, w, h, frame, fit) {
    const r = renderer();
    if (!r) return false;
    const gl = r.gl;
    if (r.canvas.width < w || r.canvas.height < h) {
      r.canvas.width = Math.max(r.canvas.width, w);
      r.canvas.height = Math.max(r.canvas.height, h);
    }
    const bottom = r.canvas.height - h;
    gl.viewport(0, bottom, w, h);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, bottom, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clearDepth(1);
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // view space (x right, y down, z away from us) → the picture: x and y in pixels from `fit`, z kept for the depth buffer
    const V = scene.view;
    const kx = (2 * fit.s) / w;
    const ky = (2 * fit.s) / h;
    const view = new Float32Array([
      kx * V[0], -ky * V[3], V[6] / 160, 0,
      kx * V[1], -ky * V[4], V[7] / 160, 0,
      kx * V[2], -ky * V[5], V[8] / 160, 0,
      -kx * fit.cx, 1 + ky * fit.top, 0, 1,
    ]);

    // the shadows first: soft, under each figure, smaller and lighter the higher it hops
    gl.useProgram(r.shadow);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindBuffer(gl.ARRAY_BUFFER, r.quad);
    gl.enableVertexAttribArray(r.sat);
    gl.vertexAttribPointer(r.sat, 2, gl.FLOAT, false, 0, 0);
    gl.uniformMatrix4fv(r.sun.uView, false, view);
    for (const f of scene.figs) {
      poseInto(f.fig, frame, f.mats);
      // where the hips are, and how far the feet's joints are off the ground
      const mx = (f.mats[4 * 16 + 12] + f.mats[5 * 16 + 12]) / 2;
      const mz = (f.mats[4 * 16 + 14] + f.mats[5 * 16 + 14]) / 2;
      const hop = Math.max(0, 12 - (f.mats[4 * 16 + 13] + f.mats[5 * 16 + 13]) / 2);
      const c = apply3(f.place, mx, 0, mz);
      const k = Math.max(0.45, 1 - hop / 22);
      gl.uniform3f(r.sun.uCentre, c[0] + f.x, FLOOR, c[2] + f.z);
      gl.uniform2f(r.sun.uRadius, 7.2 * k, 5.2 * k);
      gl.uniform1f(r.sun.uAlpha, 0.42 * Math.max(0.35, 1 - hop / 12));
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }
    gl.disableVertexAttribArray(r.sat);

    // the figures
    gl.useProgram(r.figure);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.uniform3f(r.un.uLight, LIGHT[0], LIGHT[1], LIGHT[2]);
    gl.uniform1i(r.un.uSkin, 0);
    gl.activeTexture(gl.TEXTURE0);
    for (const f of scene.figs) {
      const P = f.place;
      // the figure's own space → the picture: turned and moved to where it stands, then the view
      const m = new Float32Array(16);
      for (let col = 0; col < 3; col++) {
        for (let row = 0; row < 4; row++) m[col * 4 + row] = view[row] * P[col] + view[4 + row] * P[3 + col] + view[8 + row] * P[6 + col];
      }
      for (let row = 0; row < 4; row++) m[12 + row] = view[row] * f.x + view[8 + row] * f.z + view[12 + row];
      gl.uniformMatrix4fv(r.un.uScene, false, m);
      const T = f.turn;
      gl.uniformMatrix3fv(r.un.uTurn, false, new Float32Array([T[0], T[3], T[6], T[1], T[4], T[7], T[2], T[5], T[8]]));
      gl.uniformMatrix4fv(r.un.uPart, false, f.mats);
      gl.bindTexture(gl.TEXTURE_2D, textureOf(r, f.skin));
      gl.bindBuffer(gl.ARRAY_BUFFER, bufferOf(r, f.slim));
      const bytes = STRIDE * 4;
      for (const [name, size, at] of [['aPos', 3, 0], ['aUv', 2, 12], ['aNor', 3, 20], ['aWho', 2, 32]]) {
        gl.enableVertexAttribArray(r.at[name]);
        gl.vertexAttribPointer(r.at[name], size, gl.FLOAT, false, bytes, at);
      }
      gl.drawArrays(gl.TRIANGLES, 0, meshOf(f.slim).count);
      f.scene = m;
    }
    for (const name of Object.keys(r.at)) gl.disableVertexAttribArray(r.at[name]);
    if (scene.clip.loop) {
      gl.disable(gl.SCISSOR_TEST);
      stats.frames += 1;
      return true;
    }
    const t = frame / scene.clip.fps;
    held3d(r, scene, t);
    lights(r, scene, t, view);
    gl.disable(gl.SCISSOR_TEST);
    stats.frames += 1;
    return true;
  }
  /** What the figures hold at a moment, over them in the same depth. */
  function held3d(r, scene, t) {
    const gl = r.gl;
    const mats = new Float32Array(128);
    let on = false;
    scene.figs.forEach((f, i) => {
      const has = scene.clip.props?.[i];
      if (!has || t < has[1] || t > has[2] || !f.prop) return;
      const { mesh, pics } = f.prop;
      if (!on) {
        on = true;
        gl.useProgram(r.prop);
        gl.uniform3f(r.pun.uLight, LIGHT[0], LIGHT[1], LIGHT[2]);
        gl.uniform1i(r.pun.uSkin, 0);
      }
      mats.set(f.mats);
      mats.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], 96);
      const { x, z, rate } = mesh.spin ?? { x: 0, z: 0, rate: 0 };
      const c = Math.cos((t * 20 * Math.PI * 2 * rate) / 220); // (once round in eleven seconds – the game counts in ticks)
      const n = Math.sin((t * 20 * Math.PI * 2 * rate) / 220);
      mats.set([c, 0, -n, 0, 0, 1, 0, 0, n, 0, c, 0, x - c * x - n * z, 0, z + n * x - c * z, 1], 112);
      const T = f.turn;
      gl.uniformMatrix4fv(r.pun.uScene, false, f.scene);
      gl.uniformMatrix3fv(r.pun.uTurn, false, new Float32Array([T[0], T[3], T[6], T[1], T[4], T[7], T[2], T[5], T[8]]));
      gl.uniformMatrix4fv(r.pun.uPart, false, mats);
      gl.bindTexture(gl.TEXTURE_2D, pictureOf(r, pics[Math.floor(t * mesh.fps) % pics.length]));
      let buf = r.buffers.get(mesh.key);
      if (!buf) {
        buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, mesh.data, gl.STATIC_DRAW);
        r.buffers.set(mesh.key, buf);
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      for (const [name, size, at] of [['aPos', 3, 0], ['aUv', 2, 12], ['aNor', 3, 20], ['aBone', 1, 32]]) {
        gl.enableVertexAttribArray(r.pat[name]);
        gl.vertexAttribPointer(r.pat[name], size, gl.FLOAT, false, 36, at);
      }
      gl.disable(gl.BLEND);
      gl.depthMask(true);
      gl.uniform1f(r.pun.uLit, 0);
      if (mesh.solid) gl.drawArrays(gl.TRIANGLES, 0, mesh.solid);
      if (mesh.count > mesh.solid) {
        gl.enable(gl.BLEND);
        gl.depthMask(false);
        gl.uniform1f(r.pun.uLit, 1);
        gl.drawArrays(gl.TRIANGLES, mesh.solid, mesh.count - mesh.solid);
      }
    });
    if (on) for (const name of Object.keys(r.pat)) gl.disableVertexAttribArray(r.pat[name]);
  }
  /** The light show at a moment: behind the figures where it is behind them, over them where it is in front. */
  function lights(r, scene, t, view) {
    const made = HS.emoteShow?.quads(scene, t);
    if (!made) return;
    const gl = r.gl;
    gl.useProgram(r.show);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.uniformMatrix4fv(r.wun, false, view);
    gl.bindBuffer(gl.ARRAY_BUFFER, r.lights);
    gl.bufferData(gl.ARRAY_BUFFER, made.data.subarray(0, made.count * 7), gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(r.wat.aPos);
    gl.vertexAttribPointer(r.wat.aPos, 3, gl.FLOAT, false, 28, 0);
    gl.enableVertexAttribArray(r.wat.aColor);
    gl.vertexAttribPointer(r.wat.aColor, 4, gl.FLOAT, false, 28, 12);
    gl.drawArrays(gl.TRIANGLES, 0, made.count);
    gl.disableVertexAttribArray(r.wat.aPos);
    gl.disableVertexAttribArray(r.wat.aColor);
    gl.depthMask(true);
  }
  /** Copies the frame just drawn to a picture on the page. */
  function copyTo(canvas, w, h) {
    const g = canvas.getContext('2d');
    g.clearRect(0, 0, w, h);
    g.drawImage(R.canvas, 0, 0, w, h, 0, 0, w, h);
  }

  /* ───────────── who plays ───────────── */

  /**
   * The figures of an emote: the player's skin – or, when there is none to draw, the launcher's plain figure
   * (`fallback`) – and Hammer Bot for the other half of a duo emote.
   */
  async function peopleOf(clip, skin) {
    const bot = await skinOf(window.HS_HAMMER_BOT);
    let mine = await skinOf(skin?.src);
    let slim = Boolean(skin?.slim);
    if (!mine) {
      mine = (await skinOf(skin?.fallback)) ?? bot;
      slim = false;
    }
    if (!mine || (clip.figures.length > 1 && !bot)) return null;
    const props = await Promise.all(clip.figures.map(async (_, i) => {
      const mesh = clip.props?.[i] ? HS.emoteShow?.propMesh(clip.props[i][0]) : null;
      const pics = mesh ? await HS.emoteShow.propPics(mesh) : null;
      return pics ? { mesh, pics } : null;
    }));
    return clip.figures.map((_, i) => ({ ...(i === 0 ? { skin: mine, slim } : { skin: bot, slim: false }), prop: props[i] }));
  }

  const held = () => document.hidden || document.documentElement.classList.contains('fx-hold');
  const lessMotion = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const dpr = () => Math.max(1, Math.min(2, window.devicePixelRatio || 1));

  /* ───────────── moving pictures ───────────── */

  const stages = new Set();
  let raf = 0;
  let watching = null;

  /** One frame of a stage; `now` 0 = the telling still frame. */
  function paint(st, now) {
    const w = Math.round((st.canvas.clientWidth || st.width) * dpr());
    const h = Math.round((st.canvas.clientHeight || st.height) * dpr());
    if (!(w > 1 && h > 1)) return;
    if (st.canvas.width !== w || st.canvas.height !== h) {
      st.canvas.width = w;
      st.canvas.height = h;
      st.fit = null;
    }
    const clip = st.scene.clip;
    const last = clip.figures[0].n - 1;
    st.fit ??= fitOf(st.scene, w, h, { from: 0, to: last, ...FRAME[st.scene.key] });
    let frame = clip.still * clip.fps;
    if (now) {
      const lead = clip.loop ? 0 : LEAD_MS;
      const at = (now - st.t0) % (lead + clip.ms + (clip.loop ? 0 : REST_MS));
      frame = at < lead ? 0 : Math.min(last, ((at - lead) / clip.ms) * last);
      st.moment = frame;
      if (st.loud) HS.emoteTune?.play(clip.id, st.heard, frame / clip.fps);
      st.heard = frame / clip.fps;
    }
    if (!render(st.scene, w, h, frame, st.fit)) return;
    copyTo(st.canvas, w, h);
    st.painted += 1;
    names(st, w);
  }
  /** The names under the figures sit under where each one stands. */
  function names(st, w) {
    if (!st.names || st.namesFor === w) return;
    st.namesFor = w;
    st.scene.figs.forEach((f, i) => {
      const v = apply3(st.scene.view, f.x, FLOOR, f.z);
      const x = ((v[0] - st.fit.cx) * st.fit.s + w / 2) / w;
      st.names[i]?.style.setProperty('left', `${(x * 100).toFixed(2)}%`);
    });
  }

  function tick(now) {
    raf = 0;
    let moving = false;
    for (const st of stages) {
      if (!st.canvas.isConnected) {
        // gone from the page (or never shown within 10 s): forget it
        if (st.seen || now - st.born > 10000) stages.delete(st);
        else moving = true;
        continue;
      }
      st.seen = true;
      if (held() || st.still) {
        settle(st);
        continue;
      }
      st.settled = true;
      st.t0 ||= now;
      paint(st, now);
      moving = true;
    }
    if (moving && !held()) raf = requestAnimationFrame(tick);
    else rest();
  }
  /** A picture that may not move gets its telling frame once more when it is on the page (at the size it has there). */
  function settle(st) {
    if (st.settled || !st.canvas.isConnected) return;
    st.settled = true;
    paint(st, 0);
  }
  /** Nothing moves any more: the loop is off, the context goes after a moment, the watch on fx-hold ends with the last picture. */
  function rest() {
    for (const st of stages) st.t0 = 0; // the next round starts with the emote's beginning
    if (R) releaseSoon();
    if (!stages.size && watching) {
      watching.disconnect();
      watching = null;
      document.removeEventListener('visibilitychange', kick);
    }
  }
  /** Starts the loop when something on the page wants to move and nothing holds it. */
  function kick() {
    for (const st of stages) if (st.seen && !st.canvas.isConnected) stages.delete(st);
    if (!stages.size) return rest();
    if (!watching) {
      watching = new MutationObserver(kick);
      watching.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
      document.addEventListener('visibilitychange', kick);
    }
    if (held()) {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      for (const st of stages) settle(st);
      return rest();
    }
    for (const st of stages) st.settled = st.settled && st.still; // after a hold the moving ones start again
    raf ||= requestAnimationFrame(tick);
  }

  /**
   * The stage of an emote: the player's skin doing it in a loop (the emote, a short rest, again) – for a duo emote
   * with Hammer Bot, a name under each. skin: { src, slim, fallback } – the player's skin picture (https or data URL),
   * slim arms, and the picture to use when there is none. Answers the element, or null when it cannot be shown (no
   * WebGL, an emote the launcher does not know) – the caller then keeps what it had.
   */
  async function stage(id, { skin = null, width = 300, height = 292, names: withNames = true } = {}) {
    try {
      await dataFor(id);
    } catch {
      return null;
    }
    const clip = clipOf(id);
    if (!clip) return null;
    const people = await peopleOf(clip, skin);
    if (!people || !renderer()) return null;
    const canvas = h('canvas.emote-canvas', { width, height, 'aria-hidden': 'true' });
    const st = { canvas, scene: sceneOf(clip, people), width, height, born: performance.now(), seen: false, settled: false, still: lessMotion(), t0: 0, fit: null, painted: 0, moment: 0, names: null };
    const duo = clip.figures.length > 1;
    const labels = withNames ? (clip.crew ? [h('span.emote-name.me', 'Ty i Twoja ekipa')] : duo ? [h('span.emote-name.me', 'Ty'), h('span.emote-name.bot', 'Hammer Bot')] : [h('span.emote-name.me', 'Ty')]) : [];
    st.names = labels;
    const el = h(`div.emote-stage${duo ? '.duo' : ''}${st.still ? '.still' : ''}`, { 'data-emote': id }, canvas, labels.length ? h('div.emote-names', labels) : null);
    // the first picture at once (the telling moment), so the stage is never empty – also when nothing may move
    paint(st, 0);
    stages.add(st);
    if (HS.emoteTune?.has(id) && !st.still) el.append(HS.emoteTune.button((loud) => (st.loud = loud)));
    // (the element is put on the page by the caller right after this: the loop finds it there)
    queueMicrotask(() => setTimeout(kick, 0));
    return el;
  }

  /* ───────────── still pictures ───────────── */

  const stills = new Map();
  /**
   * A still, telling frame of an emote on a skin, as a canvas of width × height CSS pixels (drawn once per emote,
   * skin and size, then copied) – for tiles. null when it cannot be drawn. at: another moment (seconds) instead of
   * the telling one; whole: framed like the moving picture (room for the whole emote) instead of close on this frame;
   * tall: how much of the height a standing figure takes at most; over: the share of the height kept free at the top
   * (for a badge in a tile's corner) – raised hands and jumps stay under it too.
   */
  async function still(id, { skin = null, width = 96, height = 96, at = null, whole = false, tall = 0.86, over = 0.03 } = {}) {
    try {
      await dataFor(id);
    } catch {
      return null;
    }
    const clip = clipOf(id);
    if (!clip) return null;
    const w = Math.round(width * dpr());
    const hh = Math.round(height * dpr());
    const key = `${id}|${w}x${hh}|${at ?? ''}|${whole ? 'w' : `${tall}/${over}`}|${skin?.slim ? 's' : 'c'}|${skin?.src ?? ''}`;
    let kept = stills.get(key);
    if (kept) keep(stills, key, kept, 180);
    else {
      kept = (async () => {
        const people = await peopleOf(clip, skin);
        if (!people) return null;
        const scene = sceneOf(clip, people);
        const last = clip.figures[0].n - 1;
        const frame = Math.max(0, Math.min(last, (at ?? clip.still) * clip.fps));
        const fit = whole ? fitOf(scene, w, hh, { from: 0, to: last, ...FRAME[scene.key] }) : fitOf(scene, w, hh, { from: Math.floor(frame), to: Math.ceil(frame), tall, air: 0.03, over });
        if (!render(scene, w, hh, frame, fit)) return null;
        const pic = document.createElement('canvas');
        pic.width = w;
        pic.height = hh;
        copyTo(pic, w, hh);
        if (!raf) releaseSoon();
        return pic;
      })();
      keep(stills, key, kept, 180); // (a player who changes skins all day must not fill the memory with pictures)
      kept.then((pic) => pic || stills.delete(key));
    }
    const pic = await kept;
    if (!pic) return null;
    const canvas = h('canvas.emote-still', { width: w, height: hh, 'aria-hidden': 'true', 'data-emote': id });
    canvas.getContext('2d').drawImage(pic, 0, 0);
    return canvas;
  }

  /**
   * Puts the still picture of an emote into `host` (a tile's icon holder) when it can be drawn: the canvas goes first,
   * the host gets the class has-fig (the icon then becomes a small mark – styles.css). Nothing changes otherwise.
   * skin: the skin, or a function / promise that gives it.
   */
  function into(host, id, { skin = null, width = 96, height = 96, tall = 0.86, over = 0.03 } = {}) {
    Promise.resolve(typeof skin === 'function' ? skin() : skin)
      .then((s) => still(id, { skin: s, width, height, tall, over }))
      .then((canvas) => {
        if (!canvas) return;
        host.querySelector(':scope > canvas.emote-still')?.remove();
        host.prepend(canvas);
        host.classList.add('has-fig');
      })
      .catch(() => {});
    return host;
  }

  /** For the tests: where a point of a part is at a frame of an emote (the figure's own space), and what runs now. */
  function pointOf(id, role, frame, part, point) {
    const clip = clipOf(id);
    const fig = clip?.figures[role];
    if (!fig) return null;
    return through(poseInto(fig, frame, new Float32Array(96)), part, point[0], point[1], point[2]);
  }
  const debug = () => ({ context: Boolean(R), made: stats.made, freed: stats.freed, frames: stats.frames, stages: stages.size, looping: Boolean(raf), held: held(), painted: [...stages].map((st) => st.painted), moments: [...stages].map((st) => st.moment) });

  HS.emoteFigure = { stage, still, into, release, load: loadData, loadFor: dataFor, isMove, pointOf, debug, clipOf };
})();
