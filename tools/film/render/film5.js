// „WŁĄCZ HAMMER CLIENT” – the timeline of TikTok #5. 1080×1920, 60 fps, 12 bars of 112 frames (128.57 BPM) = 22.4 s.
// The same grid as audio5.py: the hammer hits the switch on beat 2 of bar 0 (frame 28), the HUD modules land on the
// 16ths after it, the title hit is on bar 8 (frame 896). Every game picture is a real recording (mc5-takes.py).
import * as E from '/render/engine.js';

const { W, H, THREE, clamp, lerp, prog, ease, hash, noise, hit, type, slam, cover, soft, embers, sparks, speedLines, px } = E;

const BEAT = 28;
const BAR = 4 * BEAT;
export const TOTAL = 12 * BAR; // 1344 frames
const HIT1 = BEAT;
const S16 = BEAT / 4;
const S = { hook: 0, fly: BAR, zoom: 2 * BAR, free: 3 * BAR, way: 4 * BAR, hud: 5 * BAR, mods: 6 * BAR, bright: 7 * BAR, time: 7 * BAR + 2 * BEAT, title: 8 * BAR, end: 9 * BAR, loop: TOTAL - 30 };
const SAFE = { x0: 130, x1: 950, y0: 230, y1: 1230, cx: 540, low: 470 }; // below y 780 the text stays inside x 130–810 (centre 470)
const YELLOW = ['#fff3b0', '#ffd23c', '#ff9a3c'];
const WHITE = ['#ffffff', '#ffffff', '#ffe9cf'];
const ORANGE = ['#ffc56e', '#ff9a3c', '#f07a1c'];

// ───────────────────────────── footage ─────────────────────────────
// takes/clips/<take>/0001.jpg …: 60 fps, 1080×1920 (panel5: 1920×1080), every frame the average of five grabs
const CLIPS = { hook: 380, zoom: 177, freelook: 257, waypoints: 182, editor: 165, panel5: 174, 'cave-dark': 99, 'cave-bright': 99, 'time-noon': 63, 'time-sunrise': 63, 'time-night': 62, 'freelook-hud': 257 };
for (const [name, n] of Object.entries(window.CLIP_COUNTS ?? {})) if (name in CLIPS) CLIPS[name] = n;
const frame = (clip, i) => E.img(`/takes/clips/${clip}/${String(clamp(Math.round(i), 0, CLIPS[clip] - 1) + 1).padStart(4, '0')}.jpg`);
async function game(ctx, clip, idx, o = {}) {
  cover(ctx, await frame(clip, idx), o);
}
// the hook take: Hammer's HUD hidden until frame 78, the launch starts at 185, the rocket fires at about 213
const HOOK = { off: (f) => 20 + f * 0.5, on: (f) => f + 101 };

/** A dark, out-of-focus backdrop made from gameplay: depth behind the floating windows. */
async function backdrop(ctx, f, { clip, idx = 0, tint = '18,10,5', dim = 0.62, glow = '255,140,50', glowAt = [0.5, 0.42], drift = 0 } = {}) {
  const s = soft(await frame(clip, idx), { scale: 1.25 });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(s, -20 + Math.max(-100, drift), -40, W + 160, H + 80); // drift ≤ 0: the picture slides left, never off the frame
  ctx.fillStyle = `rgba(${tint},${dim})`;
  ctx.fillRect(0, 0, W, H);
  const g = ctx.createRadialGradient(W * glowAt[0], H * glowAt[1], 40, W * glowAt[0], H * glowAt[1], 900);
  g.addColorStop(0, `rgba(${glow},0.34)`);
  g.addColorStop(0.5, `rgba(${glow},0.1)`);
  g.addColorStop(1, `rgba(${glow},0)`);
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = 'source-over';
}

// ───────────────────────────── helpers ─────────────────────────────
/** Keyframes: keys = [{ t, …numbers or arrays, ease? }] → the values at local frame lf (ease belongs to the way INTO a key). */
function kf(lf, keys) {
  if (lf <= keys[0].t) return keys[0];
  for (let i = 1; i < keys.length; i++) {
    if (lf <= keys[i].t) {
      const a = keys[i - 1];
      const b = keys[i];
      const u = (b.ease ?? ease.outCubic)((lf - a.t) / (b.t - a.t));
      const out = {};
      for (const k of Object.keys(b)) {
        if (k === 't' || k === 'ease') continue;
        const va = a[k] ?? b[k];
        out[k] = Array.isArray(b[k]) ? b[k].map((x, j) => lerp(va[j], x, u)) : lerp(va, b[k], u);
      }
      return out;
    }
  }
  return keys[keys.length - 1];
}

/** A small caption on a dark plate (readable over anything). */
function caption(ctx, str, x, y, f, f0, { size = 40, fill = '#ffffff', align = 'center', weight = 800, out = null } = {}) {
  if (f < f0 || (out != null && f >= out)) return;
  const e = ease.outExpo(prog(f, f0, f0 + 8));
  ctx.save();
  ctx.globalAlpha = clamp((f - f0 + 1) / 3) * (out != null ? clamp((out - f) / 3) : 1);
  ctx.font = `${weight} ${size}px Montserrat`;
  const tw = ctx.measureText(str).width;
  const w = tw + size * 1.1;
  const h = size * 1.75;
  const x0 = align === 'center' ? x - w / 2 : x;
  const yy = y + (1 - e) * 40;
  E.roundRect(ctx, x0, yy - h / 2, w, h, h / 2);
  ctx.fillStyle = 'rgba(16,10,6,.86)';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(255,170,80,.75)';
  ctx.stroke();
  ctx.fillStyle = fill;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x0 + size * 0.55, yy + size * 0.05);
  ctx.restore();
  return w;
}

/** A keyboard key drawn in the film's style (not part of the game's picture): shows which key the module uses. */
function keycap(ctx, label, x, y, f, f0, { down = [], size = 104, note = '', out = null } = {}) {
  if (f < f0 || (out != null && f >= out)) return;
  const e = ease.outBack(prog(f, f0, f0 + 9));
  const pressed = down.some(([a, b]) => f >= a && f < b);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(e, e);
  ctx.globalAlpha = clamp((f - f0 + 1) / 3) * (out != null ? clamp((out - f) / 3) : 1);
  ctx.font = `900 ${size * 0.5}px Montserrat`;
  const w = Math.max(size, ctx.measureText(label).width + size * 0.56);
  const h = size;
  const dy = pressed ? 9 : 0;
  E.roundRect(ctx, -w / 2, -h / 2 + 12, w, h, 22);
  ctx.fillStyle = '#0a0705';
  ctx.fill();
  E.roundRect(ctx, -w / 2, -h / 2 + dy, w, h - 4, 22);
  const g = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
  if (pressed) {
    g.addColorStop(0, '#ffc56e');
    g.addColorStop(1, '#ff8a22');
  } else {
    g.addColorStop(0, '#3a2a1e');
    g.addColorStop(1, '#231811');
  }
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = pressed ? '#fff0c8' : '#ff9a3c';
  ctx.stroke();
  ctx.fillStyle = pressed ? '#1a1006' : '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, dy + 2);
  if (note) {
    ctx.font = '800 40px Montserrat';
    ctx.textAlign = 'left';
    ctx.lineWidth = 9;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(16,10,6,.9)';
    ctx.strokeText(note, w / 2 + 22, 6);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(note, w / 2 + 22, 6);
  }
  ctx.restore();
}

/** Darkens a band behind a headline so it reads over a bright picture. */
function scrim(ctx, y0 = 180, y1 = 660, a = 0.62) {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, `rgba(12,8,5,${a})`);
  g.addColorStop(0.55, `rgba(12,8,5,${a * 0.8})`);
  g.addColorStop(1, 'rgba(12,8,5,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, y1);
}
/** The same from below: for text in the lower zone. */
function scrimLow(ctx, y0 = 880, y1 = 1500, a = 0.5) {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, 'rgba(12,8,5,0)');
  g.addColorStop(0.5, `rgba(12,8,5,${a})`);
  g.addColorStop(1, `rgba(12,8,5,${a * 0.6})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, y0, W, y1 - y0);
}

/** Where a floating window must stand so that the point (u, v) of its picture is at `at` (3D units). */
function windowPos(at, { w, h, u = 0.5, v = 0.5, rot = [0, 0, 0] }) {
  const off = new THREE.Vector3((u - 0.5) * w, (0.5 - v) * h, 0);
  off.applyEuler(new THREE.Euler(THREE.MathUtils.degToRad(rot[0]), THREE.MathUtils.degToRad(rot[1]), THREE.MathUtils.degToRad(rot[2]), 'ZYX'));
  return at.clone().sub(off);
}

// the pointer of a take (the recordings have none): where the mouse was, from the take's mouse log
const logs = {};
async function mouseLog(take) {
  if (!logs[take]) logs[take] = (await (await fetch(`/takes/raw/${take}-mouse.json`)).json()).log;
  return logs[take];
}
const CURSOR = new Path2D('M3 2.5v17.2l4.3-4 2.9 6.6 3-1.3-2.9-6.5h6z');
function pointer(ctx, log, tc, { ox = 0, oy = 0, k = 2.6 } = {}) {
  let i = 0;
  while (i < log.length - 1 && log[i + 1].t <= tc) i++;
  const a = log[i];
  const b = log[Math.min(i + 1, log.length - 1)];
  const u = b.t > a.t ? clamp((tc - a.t) / (b.t - a.t)) : 0;
  const x = lerp(a.x, b.x, u) - ox;
  const y = lerp(a.y, b.y, u) - oy;
  let held = false;
  for (const e of log) {
    if (e.click && e.t <= tc) held = true;
    if (e.release && e.t <= tc) held = false;
    if (!e.click || tc < e.t || tc > e.t + 0.3) continue;
    const q = (tc - e.t) / 0.3;
    ctx.save();
    ctx.globalAlpha = 1 - q;
    ctx.lineWidth = 6;
    ctx.strokeStyle = 'rgba(255,200,110,.98)';
    ctx.fillStyle = 'rgba(255,160,60,.25)';
    ctx.beginPath();
    ctx.arc(e.x - ox, e.y - oy, 16 + 46 * ease.outCubic(q), 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  ctx.save();
  ctx.translate(x - 6, y - 5);
  ctx.scale(k, k);
  ctx.shadowColor = 'rgba(0,0,0,.6)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 4;
  ctx.fillStyle = '#fff';
  ctx.fill(CURSOR);
  ctx.shadowColor = 'transparent';
  ctx.lineWidth = 1.4;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#14100c';
  ctx.stroke(CURSOR);
  ctx.restore();
  return { x, y, held };
}

// ───────────────────────────── 3D pieces ─────────────────────────────
const win = E.makeWindow();
const sheets = [E.canvas(8, 8), E.canvas(8, 8)];
let flip = 0;
/** A canvas for a window's picture; a different one on every call so the window uploads it again. */
function sheet(w, h) {
  flip = 1 - flip;
  const c = sheets[flip];
  if (c.width !== w || c.height !== h) {
    c.width = w;
    c.height = h;
  }
  return c;
}

// The big switch of the hook: a chunky pill with a round knob, grey = off, orange = on.
function pillShape(w, h) {
  const r = h / 2;
  const s = new THREE.Shape();
  s.moveTo(-w / 2 + r, -r);
  s.lineTo(w / 2 - r, -r);
  s.absarc(w / 2 - r, 0, r, -Math.PI / 2, Math.PI / 2, false);
  s.lineTo(-w / 2 + r, r);
  s.absarc(-w / 2 + r, 0, r, Math.PI / 2, Math.PI * 1.5, false);
  return s;
}
const SW = (() => {
  const g = new THREE.Group();
  const OFF = new THREE.Color('#4a5060');
  const ON = new THREE.Color('#ff8f2e');
  const trackMat = new THREE.MeshStandardMaterial({ color: OFF.clone(), roughness: 0.5, metalness: 0.08 });
  const track = new THREE.Mesh(new THREE.ExtrudeGeometry(pillShape(520, 236), { depth: 54, bevelEnabled: true, bevelThickness: 18, bevelSize: 18, bevelOffset: -18, bevelSegments: 6, curveSegments: 40 }), trackMat);
  track.position.z = -72;
  const innerMat = new THREE.MeshStandardMaterial({ color: new THREE.Color('#2a2e38'), roughness: 0.8 });
  const inner = new THREE.Mesh(new THREE.ShapeGeometry(pillShape(456, 172), 40), innerMat);
  inner.position.z = 0.6;
  const labelTex = [new THREE.Texture(), new THREE.Texture()];
  const labels = labelTex.map((t) => {
    t.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(456, 172), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }));
    m.position.z = 1.4;
    return m;
  });
  const knobMat = new THREE.MeshStandardMaterial({ color: new THREE.Color('#f7f3ec'), roughness: 0.32, metalness: 0.02 });
  const circle = new THREE.Shape();
  circle.absarc(0, 0, 92, 0, Math.PI * 2, false);
  const knob = new THREE.Mesh(new THREE.ExtrudeGeometry(circle, { depth: 40, bevelEnabled: true, bevelThickness: 16, bevelSize: 16, bevelOffset: -16, bevelSegments: 6, curveSegments: 48 }), knobMat);
  knob.position.z = 18;
  const key = new THREE.DirectionalLight(0xffffff, 3.0);
  key.position.set(-420, 620, 900);
  const fill = new THREE.DirectionalLight(0xffc890, 0.9);
  fill.position.set(600, -300, 500);
  const amb = new THREE.AmbientLight(0xffffff, 1.25);
  g.add(track, inner, ...labels, knob, key, key.target, fill, fill.target, amb);
  g.visible = false;
  E.scene.add(g);
  let drawn = false;
  const draw = () => {
    for (const [i, word] of ['OFF', 'ON'].entries()) {
      const c = E.canvas(456, 172);
      const x = c.getContext('2d');
      x.font = '900 86px Montserrat';
      x.textBaseline = 'middle';
      x.textAlign = 'center';
      x.fillStyle = i ? '#3b1a04' : '#8d94a4';
      x.fillText(word, i ? 114 : 342, 92);
      labelTex[i].image = c;
      labelTex[i].needsUpdate = true;
    }
    drawn = true;
  };
  return {
    /** pos: 3D units; rot: degrees; on: 0 (off) … 1 (on), may overshoot a little. */
    set({ pos, rot = [0, 0, 0], scale = 1, on = 0 }) {
      if (!drawn) draw();
      g.visible = true;
      g.position.copy(pos);
      g.rotation.set(THREE.MathUtils.degToRad(rot[0]), THREE.MathUtils.degToRad(rot[1]), THREE.MathUtils.degToRad(rot[2]), 'ZYX');
      g.scale.setScalar(scale);
      const k = clamp(on);
      knob.position.x = lerp(-142, 142, on);
      trackMat.color.copy(OFF).lerp(ON, k);
      trackMat.emissive.copy(ON).multiplyScalar(0.22 * k);
      innerMat.color.set('#2a2e38').lerp(new THREE.Color('#ffa340'), k);
      innerMat.emissive.set('#ff8f2e').multiplyScalar(0.3 * k);
      labels[0].material.opacity = 1 - k;
      labels[1].material.opacity = k;
    },
    hide() {
      g.visible = false;
    },
  };
})();

// ───────────────────────────── the hook ─────────────────────────────
const SWP = { x: 470, y: 925, s: 0.82 };
const IMPACT = [SWP.x - 142 * SWP.s + 20, SWP.y];
function hookSwitch(ft) {
  const t = ft - HIT1;
  const on = t < 0 ? 0 : ease.outBack(clamp(t / 5), 2.2);
  const kick = hit(ft, HIT1, 5) * (t >= 0 ? 1 : 0);
  const exit = ease.inCubic(prog(ft, 84, 97));
  const bob = Math.sin(ft * 0.06) * 5;
  SW.set({
    pos: px(SWP.x, SWP.y + bob + kick * 30 + exit * 900, -kick * 160),
    rot: [-13 + kick * 9, 19 - kick * 7 + Math.sin(ft * 0.04) * 2.5, -4 + kick * 4 + exit * 14],
    scale: SWP.s * (1 + 0.09 * kick) * (1 - 0.3 * exit),
    on,
  });
}
/** The hook's swing: the hammer comes down from the upper right into the knob at frame 28. */
const RAISED = { rz: -40, rx: 50, ry: -44, dx: 60, dy: 30 }; // the hammer held up before the swing (frame 0 = the end of the loop)
function hookHammer(ft) {
  const pivot = px(IMPACT[0] + 420, IMPACT[1] + 393, 150);
  let rz;
  let rx;
  let ry = -28;
  let off = [0, 0, 0];
  if (ft <= HIT1) {
    const u = Math.max(0, ft / HIT1) ** 2.3;
    rz = lerp(RAISED.rz, 52, u);
    rx = lerp(RAISED.rx, -22, u);
    ry = lerp(RAISED.ry, -26, u);
    off = [RAISED.dx * (1 - u), RAISED.dy * (1 - u), 0];
  } else if (ft <= HIT1 + 5) {
    const v = ease.outCubic((ft - HIT1) / 5);
    rz = 52 - 10 * v;
    rx = -22 + 22 * v;
  } else {
    const w = ease.inCubic(clamp((ft - HIT1 - 5) / 13));
    rz = 42 - 80 * w;
    rx = 0 + 34 * w;
    off = [900 * w, -620 * w, 700 * w];
  }
  E.setHammer({ pos: pivot.add(new THREE.Vector3(...off)), rot: [rx, ry, rz], voxel: 42, pivot: 14, heat: 0.75 * hit(ft, HIT1, 3), rim: 0.6, alpha: ft > HIT1 + 19 ? 0 : 1 });
}

// Hammer Client's HUD as recorded (the „Domyślny” profile of mc-hud-config5.py): where each module sits in the frame.
// In the hook the modules fly in as cut-outs of the real recording and land on their own places on the 16ths.
const PIECES = [
  { name: 'KLAWISZE', r: [132, 547, 192, 228], from: [-760, 260] },
  { name: 'CPS', r: [334, 557, 162, 42], from: [-520, 900] },
  { name: 'KOMPAS', r: [330, 240, 420, 78], from: [0, -560] },
  { name: 'PANCERZ', r: [822, 416, 126, 222], from: [640, 120] },
  { name: 'KOORDYNATY', r: [132, 395, 352, 102], from: [-860, -140] },
  { name: 'LICZNIK PRZEDMIOTÓW', r: [682, 416, 129, 222], from: [520, 860] },
  { name: 'EFEKTY', r: [626, 330, 321, 78], from: [760, -320] },
  { name: 'PRĘDKOŚĆ', r: [135, 340, 300, 205], from: [-820, 420], parts: [[135, 340, 258, 44], [135, 503, 300, 42]] }, // + the watermark
];
const landing = (i) => HIT1 + (i + 1) * S16;
function piece(ctx, image, r, dx, dy, scale, alpha) {
  const pad = 6;
  const [x, y, w, h] = [r[0] - pad, r[1] - pad, r[2] + 2 * pad, r[3] + 2 * pad];
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x + w / 2 + dx, y + h / 2 + dy);
  ctx.scale(scale, scale);
  E.roundRect(ctx, -w / 2, -h / 2, w, h, 12);
  ctx.clip();
  ctx.drawImage(image, x, y, w, h, -w / 2, -h / 2, w, h);
  ctx.restore();
}
function hudPieces(ctx, f, image) {
  for (const [i, pc] of PIECES.entries()) {
    const f0 = landing(i);
    if (f < f0 - S16) continue;
    const rects = pc.parts ?? [pc.r];
    if (f >= f0) {
      const punch = 1 + 0.1 * hit(f, f0, 2.6);
      for (const r of rects) piece(ctx, image, r, 0, 0, punch, 1);
      const a = hit(f, f0, 4.5);
      if (a > 0.03) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (const r of rects) {
          E.roundRect(ctx, r[0] - 9, r[1] - 9, r[2] + 18, r[3] + 18, 14);
          ctx.strokeStyle = `rgba(255,170,70,${a})`;
          ctx.lineWidth = 6 + 10 * a;
          ctx.stroke();
          ctx.fillStyle = `rgba(255,200,120,${a * 0.35})`;
          ctx.fill();
        }
        ctx.restore();
      }
    } else {
      // on the way: four moments inside the frame → a streak
      const n = 4;
      for (let k = 0; k < n; k++) {
        const u = clamp((f + (k + 0.5) / n - (f0 - S16)) / S16) ** 2.1;
        for (const r of rects) piece(ctx, image, r, pc.from[0] * (1 - u), pc.from[1] * (1 - u), lerp(1.7, 1, u), 1 / (k + 1));
      }
    }
  }
}
function ring(ctx, x, y, f, f0, { r0 = 40, r1 = 170, color = '255,170,70', frames = 16, width = 9 } = {}) {
  const t = f - f0;
  if (t < 0 || t > frames) return;
  const u = t / frames;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = `rgba(${color},${(1 - u) ** 1.5})`;
  ctx.lineWidth = width * (1 - u) + 1;
  ctx.beginPath();
  ctx.arc(x, y, lerp(r0, r1, ease.outCubic(u)), 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function question(ctx, f, alpha = 1, dy = 0, rot = 0) {
  type(ctx, 'NADAL GRASZ', SAFE.cx, 430 + dy, { size: 124, maxWidth: 800, fill: WHITE, alpha, lineWidth: 17, rot: -0.02 + rot });
  type(ctx, 'NA VANILLI?', SAFE.cx, 610 + dy * 1.3, { size: 164, maxWidth: 810, fill: YELLOW, alpha, lineWidth: 20, rot: -0.02 - rot });
}
/** The picture of the hook before the hit (also the last half second of the film, so the loop has no seam). */
async function vanilla(ctx, f, ft) {
  await game(ctx, 'hook', HOOK.off(ft), { scale: 1.04 });
  scrim(ctx, 120, 760, 0.34);
  // a soft shadow under the switch
  const g = ctx.createRadialGradient(SWP.x + 20, SWP.y + 60, 30, SWP.x + 20, SWP.y + 60, 380);
  g.addColorStop(0, 'rgba(6,4,3,.5)');
  g.addColorStop(1, 'rgba(6,4,3,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 500, W, 900);
}
function nameplate(ctx, f, lit, alpha = 1, dy = 0) {
  const k = lit ? 1 + 0.16 * hit(f, HIT1, 4) : 1;
  type(ctx, 'HAMMER CLIENT', SAFE.low, 1164 + dy, { size: 100, maxWidth: 672, fill: lit ? YELLOW : '#c9ced8', lineWidth: 15, alpha, scale: k, glow: lit ? `rgba(255,150,40,${0.55 * hit(f, HIT1, 12)})` : null });
}

async function shotHook(ctx, f, p) {
  const t = f - HIT1;
  if (f < 84) {
    await vanilla(ctx, f, f);
    if (t >= 0) hudPieces(ctx, f, await frame('hook', HOOK.on(f)));
  } else {
    // everything has landed: from here it is the recording itself – HUD on, then run, jump, elytra, rocket
    await game(ctx, 'hook', HOOK.on(f), { scale: 1 + 0.04 * (1 - prog(f, 84, 92)) });
    ring(ctx, 540, 960, f, 84, { r0: 30, r1: 150 });
    ring(ctx, 540, 960, f, 87, { r0: 20, r1: 240, width: 5, color: '255,255,255' });
  }
  if (t >= 0 && f < 100) {
    // the switch lights up
    const a = (0.2 + 0.5 * hit(f, HIT1, 9)) * (1 - prog(f, 84, 96));
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(SWP.x, SWP.y, 20, SWP.x, SWP.y, 520);
    g.addColorStop(0, `rgba(255,160,60,${a})`);
    g.addColorStop(1, 'rgba(255,120,30,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 300, W, 1300);
    ctx.restore();
  }
  E.hideAll3d();
  if (f < 100) {
    E.draw3d(ctx, { samples: f < HIT1 + 22 ? 7 : f >= 82 ? 4 : 1, shutter: 0.75, setup: (dt) => {
      hookSwitch(f + dt);
      hookHammer(f + dt);
    } });
  }
  if (t < 0) question(ctx, f);
  else if (t < 9) {
    const u = ease.outCubic(t / 9);
    question(ctx, f, 1 - u, -340 * u, 0.1 * u);
  }
  if (t >= 0) {
    sparks(ctx, f, HIT1, IMPACT[0], IMPACT[1], { n: 120, power: 1.5, life: 30, seed: 2 });
    sparks(ctx, f, HIT1, IMPACT[0], IMPACT[1], { n: 60, power: 0.9, life: 44, seed: 9, color: '255,255,255' });
  }
  const exit = ease.inCubic(prog(f, 84, 96));
  if (exit < 1) {
    nameplate(ctx, f, t >= 0, 1 - exit, exit * 420);
    // the module that has just landed
    if (t >= 0 && f < 86) {
      const i = Math.min(PIECES.length - 1, Math.floor((f - HIT1) / S16) - 1);
      if (i >= 0) {
        const f0 = landing(i);
        type(ctx, `+ ${PIECES[i].name}`, SAFE.low, 1228, { size: 50, maxWidth: 660, fill: '#ffffff', lineWidth: 9, scale: 1 + 0.2 * hit(f, f0, 2.5), alpha: 1 - exit });
      }
    }
  }
  p.sat = 1.14;
  p.contrast = 1.05;
}

/** Bar 1: the same recording goes on – off the cherry tree with the elytra, the HUD alive. */
async function shotFly(ctx, f, p) {
  const lf = f - S.fly;
  await game(ctx, 'hook', HOOK.on(f), { scale: 1.02 });
  speedLines(ctx, f, { cx: 540, cy: 960, alpha: 0.34 * prog(lf, 0, 10), n: 40, inner: 520 });
  scrimLow(ctx, 860, 1420, 0.42);
  slam(ctx, 'TWÓJ MINECRAFT.', SAFE.low, 1066, f, S.fly, { size: 104, maxWidth: 676, fill: WHITE, from: 2.8, lineWidth: 15, skew: -0.08, out: S.zoom - 2, outFrames: 4 });
  slam(ctx, 'TYLKO LEPSZY.', SAFE.low, 1206, f, S.fly + 2 * S16, { size: 130, maxWidth: 676, fill: YELLOW, from: 3.2, lineWidth: 17, skew: -0.08, frames: 7, out: S.zoom - 2, outFrames: 4 });
  p.sat = 1.16;
  p.contrast = 1.05;
}

// ───────────────────────────── the modules ─────────────────────────────
/** ZOOM: recorded – C at local frame 14 (4×, the mod's own easing), ten wheel notches from 25 on → 24×. */
async function shotZoom(ctx, f, p) {
  const lf = f - S.zoom;
  await game(ctx, 'zoom', 36 + lf, { scale: 1.02 });
  scrim(ctx, 150, 700, 0.3);
  slam(ctx, 'ZOOM', SAFE.cx, 520, f, S.zoom, { size: 300, maxWidth: 800, fill: YELLOW, from: 3, skew: -0.08, lineWidth: 30 });
  keycap(ctx, 'C', 196, 1150, f, S.zoom + 4, { down: [[S.zoom + 13, S.zoom + 106]], note: '+ scroll' });
  caption(ctx, 'ten creeper stoi 112 kratek dalej', SAFE.cx, 668, f, S.zoom + 56, { size: 40 });
  p.sat = 1.12;
  p.contrast = 1.05;
}

/** SWOBODNA KAMERA: recorded – in the air, left Alt at local frame 14, the camera goes round the player
 *  (profile „Czysty”: no HUD modules, the player fills the middle of the frame). */
const FREE0 = 100;
async function shotFree(ctx, f, p) {
  const lf = f - S.free;
  await game(ctx, 'freelook', FREE0 + lf, { scale: 1.02 });
  scrim(ctx, 150, 820, 0.36);
  slam(ctx, 'SWOBODNA', SAFE.cx, 400, f, S.free, { size: 150, maxWidth: 810, fill: WHITE, from: 2.8, skew: -0.08, lineWidth: 19 });
  slam(ctx, 'KAMERA', SAFE.cx, 580, f, S.free + 2 * S16, { size: 216, maxWidth: 810, fill: YELLOW, from: 3.2, skew: -0.08, lineWidth: 24, frames: 7 });
  keycap(ctx, 'ALT', 226, 744, f, S.free + 6, { down: [[S.free + 14, S.free + BAR]], size: 96, note: 'i rozglądasz się w locie' });
  p.sat = 1.16;
  p.contrast = 1.05;
}

/** WAYPOINTY: recorded – flying to the village, four saved places with their distances counting down. */
async function shotWay(ctx, f, p) {
  const lf = f - S.way;
  await game(ctx, 'waypoints', 68 + lf, { scale: 1.02 });
  // the headline sits in the sky, between the HUD and the horizon: the markers below stay free
  slam(ctx, 'WAYPOINTY', SAFE.cx, 590, f, S.way, { size: 156, maxWidth: 770, fill: YELLOW, from: 3, skew: -0.08, lineWidth: 20 });
  caption(ctx, 'zawsze wiesz, gdzie jest dom', SAFE.cx, 668, f, S.way + BEAT, { size: 40 });
  p.sat = 1.16;
  p.contrast = 1.05;
}

/** A game recording in a tilted floating window with a moving camera. `cam` = keyframes of { w, rot, poi [u, v], at }. */
async function windowShot(ctx, f, p, { picture, lf, cam, bg, glow = '255,140,50', glowColor = '#ff8a2a', seedE = 1 }) {
  await backdrop(ctx, f, { clip: bg[0], idx: bg[1], glow, drift: -lf * 0.7 });
  embers(ctx, f, { n: 30, seed: seedE, alpha: 0.8 });
  E.hideAll3d();
  const c = kf(lf, cam);
  const w = c.w;
  const h = (w * picture.height) / picture.width;
  const rot = [c.rot[0], c.rot[1] + Math.sin(f * 0.05) * 0.8, c.rot[2]];
  const pos = windowPos(px(c.at[0], c.at[1], 0), { w, h, u: c.poi[0], v: c.poi[1], rot });
  win.set(picture, { w, h, pos, rot, sweep: lerp(-0.3, 1.5, prog(lf, 6, 40)), glowAlpha: 0.34, glowColor, radius: 22 * Math.min(1.6, w / 1000) });
  E.draw3d(ctx, {});
  embers(ctx, f + 300, { n: 7, seed: seedE + 40, alpha: 0.5, size: [16, 30], speed: 2.4 });
}

/** WŁASNY HUD: recorded – the mod's HUD editor in the world; keystrokes, armour and CPS dragged to new places
 *  (the drops are on the beats: local frames 28, 56, 84). The pointer is drawn from the take's mouse log. */
const ED = { x: 40, y: 196, w: 1000, h: 930, lead: 33, sync: 4.5 };
async function shotHud(ctx, f, p) {
  const lf = f - S.hud;
  const i = ED.lead + lf;
  const c = sheet(ED.w, ED.h);
  const x = c.getContext('2d');
  x.drawImage(await frame('editor', i), -ED.x, -ED.y);
  pointer(x, await mouseLog('editor'), (i - ED.sync) / 60, { ox: ED.x, oy: ED.y, k: 3.1 });
  const U = (sx) => (sx - ED.x) / ED.w;
  const V = (sy) => (sy - ED.y) / ED.h;
  await windowShot(ctx, f, p, {
    picture: c, lf, bg: ['editor', 20], seedE: 9,
    cam: [
      { t: 0, w: 900, rot: [13, -24, 3], poi: [0.5, 0.5], at: [540, 900] },
      { t: 10, w: 1500, rot: [8, -13, 1], poi: [U(330), V(640)], at: [470, 900], ease: ease.outExpo },
      { t: 26, w: 1560, rot: [6, -6, 0], poi: [U(620), V(720)], at: [560, 920], ease: ease.inOut },
      { t: 36, w: 1420, rot: [6, 8, -1], poi: [U(760), V(560)], at: [640, 880], ease: ease.inOut },
      { t: 54, w: 1480, rot: [5, 12, -1], poi: [U(330), V(640)], at: [420, 900], ease: ease.inOut },
      { t: 66, w: 1500, rot: [5, 2, 0], poi: [U(440), V(640)], at: [470, 900], ease: ease.inOut },
      { t: 84, w: 1300, rot: [4, -6, 0], poi: [U(540), V(660)], at: [540, 900], ease: ease.inOut },
      { t: 112, w: 1180, rot: [3, -9, 0], poi: [U(540), V(640)], at: [540, 900] },
    ],
  });
  scrim(ctx, 160, 640, 0.66);
  slam(ctx, 'WŁASNY HUD', SAFE.cx, 440, f, S.hud, { size: 150, maxWidth: 810, fill: YELLOW, from: 3, skew: -0.08, lineWidth: 19 });
  caption(ctx, 'przeciągasz każdy moduł, gdzie chcesz', SAFE.cx, 560, f, S.hud + BEAT, { size: 36 });
  p.bloom = 0.3;
  p.contrast = 1.06;
  p.sat = 1.1;
}

/** 55 MODUŁÓW: recorded in a 1920×1080 window – the mod's module panel; four modules switched on (local frames 14,
 *  28, 42, 56), then the list scrolled. The counter under the picture is the panel's own „Włączone: N z 55”, enlarged. */
const PN = { x: 524, y: 96, w: 1212, h: 890, lead: 33, sync: 4.5 };
async function shotMods(ctx, f, p) {
  const lf = f - S.mods;
  const i = PN.lead + lf;
  const image = await frame('panel5', i);
  const c = sheet(PN.w, PN.h);
  const x = c.getContext('2d');
  x.drawImage(image, -PN.x, -PN.y);
  pointer(x, await mouseLog('panel5'), (i - PN.sync) / 60, { ox: PN.x, oy: PN.y, k: 3.4 });
  const U = (sx) => (sx - PN.x) / PN.w;
  const V = (sy) => (sy - PN.y) / PN.h;
  await windowShot(ctx, f, p, {
    picture: c, lf, bg: ['hook', 300], seedE: 15, glow: '255,150,60',
    cam: [
      { t: 0, w: 1040, rot: [14, 24, -3], poi: [0.5, 0.5], at: [540, 900] },
      { t: 10, w: 1640, rot: [8, 13, -1], poi: [U(1520), V(640)], at: [540, 880], ease: ease.outExpo },
      { t: 30, w: 1700, rot: [7, 9, -1], poi: [U(1520), V(700)], at: [540, 880], ease: ease.inOut },
      { t: 41, w: 1640, rot: [6, -9, 1], poi: [U(740), V(800)], at: [540, 880], ease: ease.inOut },
      { t: 58, w: 1700, rot: [6, -11, 1], poi: [U(740), V(860)], at: [540, 880], ease: ease.inOut },
      { t: 72, w: 870, rot: [9, -8, 1], poi: [0.5, 0.5], at: [540, 940], ease: ease.inOut },
      { t: 112, w: 930, rot: [5, 6, -1], poi: [0.5, 0.5], at: [540, 940] },
    ],
  });
  scrim(ctx, 160, 640, 0.66);
  slam(ctx, '55', SAFE.cx - 256, 452, f, S.mods, { size: 230, fill: YELLOW, from: 3, skew: -0.08, lineWidth: 26 });
  slam(ctx, 'MODUŁÓW', SAFE.cx + 160, 440, f, S.mods + S16, { size: 124, maxWidth: 470, fill: WHITE, from: 3, skew: -0.08, lineWidth: 17 });
  // the panel's own counter, enlarged: „Włączone: 12 z 55” → 16
  const c0 = S.mods + 8;
  if (f >= c0) {
    const e = ease.outExpo(prog(f, c0, c0 + 9));
    const clicks = [14, 28, 42, 56].map((q) => hit(f, S.mods + q + 2, 3)).reduce((a, b) => Math.max(a, b), 0);
    const k = 1 + 0.1 * clicks;
    const pw = 560;
    const ph = 96;
    ctx.save();
    ctx.globalAlpha = clamp((f - c0 + 1) / 3);
    ctx.translate(SAFE.low, 1176 + (1 - e) * 60);
    ctx.scale(k, k);
    E.roundRect(ctx, -pw / 2, -ph / 2, pw, ph, 26);
    ctx.fillStyle = '#1a1310';
    ctx.fill();
    ctx.lineWidth = 4 + 4 * clicks;
    ctx.strokeStyle = `rgba(255,154,60,${0.8 + 0.2 * clicks})`;
    ctx.stroke();
    ctx.imageSmoothingQuality = 'high';
    ctx.filter = 'brightness(1.7) contrast(1.1)'; // the panel prints it in grey: lifted so it reads on a phone
    ctx.drawImage(image, 538, 144, 172, 32, -pw / 2 + 22, -ph / 2 + 0, 516, 96);
    ctx.filter = 'none';
    ctx.restore();
  }
  p.bloom = 0.3;
  p.contrast = 1.06;
  p.sat = 1.1;
}

/** FULLBRIGHT: recorded twice at the same spot of the cave – the module off, then on (beat 2 of the bar). */
async function shotBright(ctx, f, p) {
  const lf = f - S.bright;
  const on = lf >= BEAT;
  await game(ctx, on ? 'cave-bright' : 'cave-dark', 12 + lf, { scale: 1.03 + 0.03 * prog(lf, 0, 56) });
  if (!on) {
    slam(ctx, 'CIEMNO?', SAFE.cx, 640, f, S.bright, { size: 190, maxWidth: 800, fill: '#e6e9f2', from: 2.6, skew: -0.08, lineWidth: 22 });
  } else {
    ring(ctx, 540, 960, f, S.bright + BEAT, { r0: 60, r1: 1300, width: 40, frames: 14, color: '255,220,160' });
    slam(ctx, 'FULLBRIGHT', SAFE.cx, 640, f, S.bright + BEAT, { size: 150, maxWidth: 810, fill: YELLOW, from: 3.2, skew: -0.08, lineWidth: 19 });
    caption(ctx, 'jasno w jaskiniach, bez pochodni', SAFE.cx, 742, f, S.bright + BEAT + 6, { size: 37 });
  }
  p.contrast = 1.05;
  p.sat = on ? 1.12 : 1.0;
}

/** PORA DNIA: recorded three times from the same place with the module set to noon, sunrise and night. */
async function shotTime(ctx, f, p) {
  const lf = f - S.time;
  const names = ['time-noon', 'time-sunrise', 'time-night'];
  const words = ['DZIEŃ', 'WSCHÓD', 'NOC'];
  // one state per 8th, then faster and faster into the title hit
  const cuts = [0, 14, 28, 42, 46, 50, 53, 56];
  let ci = 0;
  while (ci < cuts.length - 1 && lf >= cuts[ci + 1]) ci++;
  const k = ci % 3;
  await game(ctx, names[k], 8 + lf, { scale: 1.03 + 0.012 * (lf - cuts[ci]) });
  scrim(ctx, 150, 760, k === 0 ? 0.3 : 0.2);
  slam(ctx, 'PORA DNIA', SAFE.cx, 420, f, S.time, { size: 128, maxWidth: 800, fill: WHITE, from: 2.8, skew: -0.08, lineWidth: 17 });
  if (lf < 42) slam(ctx, words[k], SAFE.cx, 610, f, S.time + cuts[ci], { size: 196, maxWidth: 800, fill: YELLOW, from: 2.4, frames: 4, skew: -0.08, lineWidth: 23 });
  else type(ctx, 'JAKĄ CHCESZ', SAFE.cx, 610, { size: 150, maxWidth: 800, fill: YELLOW, skew: -0.08, lineWidth: 19, scale: 1 + 0.05 * hit(lf, cuts[ci], 2) });
  const ramp = prog(lf, 30, 56);
  p.zoom *= 1 + 0.08 * ramp * ramp;
  p.shift[0] += noise(f * 2.1, 3) * 14 * ramp;
  p.shift[1] += noise(f * 2.7, 4) * 14 * ramp;
  p.split += 4 * ramp * ramp;
  p.flash += 0.7 * prog(lf, 50, 56) ** 2;
  p.sat = 1.14;
  p.contrast = 1.05;
}

// ───────────────────────────── title and end card ─────────────────────────────
/** The title hit: the hammer comes down on the middle of the frame at frame 896. */
const TITLE_HIT = [540, 560];
function titleHammer(ft) {
  const t = ft - S.title;
  const start = px(TITLE_HIT[0] + 500, TITLE_HIT[1] - 150, 0);
  if (t <= 0) {
    const u = clamp((t + 14) / 14) ** 2.4;
    E.setHammer({ pos: start, rot: [0, lerp(-50, -24, u), lerp(-58, 90, u)], voxel: 36, pivot: 14, rim: 0.7, alpha: clamp((t + 14) / 3) });
    return;
  }
  const b = ease.outCubic(clamp(t / 10));
  const up = ease.inOut(clamp((t - 5) / 28));
  const rz = lerp(90, -44, up) - 10 * Math.sin(Math.PI * b) * (1 - up);
  const rest = px(372, 548 + Math.sin(ft * 0.045) * 8, 0);
  E.setHammer({ pos: start.lerp(rest, up), rot: [lerp(0, 24, up), lerp(-24, 34, up) + Math.sin(ft * 0.03) * 7 * up, rz], voxel: lerp(36, 21.5, up), pivot: 14, heat: 0.8 * hit(ft, S.title, 4), rim: 0.7 });
}

/** The dark stage of the title and the end card: the brand's near-black, a warm light with slow rays. */
function darkStage(ctx, f, { at = [540, 620], power = 1, rays = true } = {}) {
  const base = ctx.createLinearGradient(0, 0, 0, H);
  base.addColorStop(0, '#191009');
  base.addColorStop(0.5, '#120c08');
  base.addColorStop(1, '#0a0705');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(at[0], at[1], 20, at[0], at[1], 1050);
  g.addColorStop(0, `rgba(255,140,48,${0.5 * power})`);
  g.addColorStop(0.3, `rgba(255,120,40,${0.2 * power})`);
  g.addColorStop(1, 'rgba(255,110,30,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  if (rays) {
    ctx.translate(at[0], at[1]);
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2 + f * 0.0022 + hash(i * 3.3) * 0.25;
      const w = 0.035 + 0.06 * hash(i * 5.1);
      const al = (0.03 + 0.05 * hash(i * 7.7)) * (0.6 + 0.4 * Math.sin(f * 0.035 + i * 1.7)) * power;
      const rg = ctx.createRadialGradient(0, 0, 60, 0, 0, 1500);
      rg.addColorStop(0, `rgba(255,180,90,${al})`);
      rg.addColorStop(1, 'rgba(255,150,60,0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 1600, a - w, a + w);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.restore();
}
function shockwave(ctx, f, f0, x, y) {
  const t = f - f0;
  if (t < 0 || t > 26) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const [delay, speed, wdt] of [[0, 62, 26], [2, 44, 12]]) {
    const tt = t - delay;
    if (tt < 0) continue;
    const r = speed * tt * (1 - tt / 80) + 30;
    const a = (1 - tt / 24) ** 2;
    if (a <= 0) continue;
    ctx.strokeStyle = `rgba(255,200,120,${a * 0.9})`;
    ctx.lineWidth = wdt * (1 - tt / 30);
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.3, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}
/** A tilted sticker: dark words on an orange (or any) plate with a dark edge. */
function sticker(ctx, str, x, y, { size = 78, rot = -0.1, scale = 1, alpha = 1, colors = ['#ffb24a', '#ff7f1c'], ink = '#1a1006' } = {}) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(scale, scale);
  ctx.globalAlpha = alpha;
  ctx.font = `900 ${size}px Montserrat`;
  const tw = ctx.measureText(str).width;
  const h = size * 1.74;
  const r = size * 0.38;
  E.roundRect(ctx, -tw / 2 - size * 0.5 + size * 0.1, -h / 2 + size * 0.15, tw + size, h, r);
  ctx.fillStyle = 'rgba(0,0,0,.5)';
  ctx.fill();
  E.roundRect(ctx, -tw / 2 - size * 0.5, -h / 2, tw + size, h, r);
  const sg = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
  sg.addColorStop(0, colors[0]);
  sg.addColorStop(1, colors[1]);
  ctx.fillStyle = sg;
  ctx.fill();
  ctx.lineWidth = size * 0.13;
  ctx.strokeStyle = ink === '#ffffff' ? '#1a1006' : ink;
  ctx.stroke();
  ctx.fillStyle = ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(str, 0, size * 0.08);
  ctx.restore();
}

async function shotTitle(ctx, f, p) {
  const t = f - S.title;
  darkStage(ctx, f, { at: [540, 520], power: 0.75 + 0.6 * hit(f, S.title, 14) });
  embers(ctx, f, { n: 64, seed: 21, alpha: 1 });
  shockwave(ctx, f, S.title, TITLE_HIT[0], TITLE_HIT[1] + 20);
  E.hideAll3d();
  E.draw3d(ctx, { samples: t < 10 ? 6 : 1, shutter: 0.7, setup: (dt) => titleHammer(f + dt) });
  sparks(ctx, f, S.title, TITLE_HIT[0], TITLE_HIT[1], { n: 150, power: 1.8, life: 40, seed: 31, spread: Math.PI * 1.3 });
  sparks(ctx, f, S.title, TITLE_HIT[0], TITLE_HIT[1], { n: 60, power: 1.1, life: 50, seed: 37, color: '255,255,255', spread: Math.PI * 1.6 });
  slam(ctx, 'HAMMER', SAFE.cx, 650, f, S.title + 1, { size: 188, maxWidth: 800, fill: WHITE, from: 3.6, frames: 7, lineWidth: 21, spacing: 0.02 });
  slam(ctx, 'CLIENT', SAFE.cx, 812, f, S.title + 4, { size: 188, maxWidth: 800, fill: ORANGE, from: 3.6, frames: 7, lineWidth: 21, spacing: 0.02 });
  // a light sweep over the name
  const sw = prog(t, 40, 72);
  if (sw > 0 && sw < 1) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const x = lerp(-200, W + 500, sw);
    const g = ctx.createLinearGradient(x - 150, 0, x + 150, 0);
    g.addColorStop(0, 'rgba(255,230,180,0)');
    g.addColorStop(0.5, 'rgba(255,230,180,0.2)');
    g.addColorStop(1, 'rgba(255,230,180,0)');
    ctx.fillStyle = g;
    ctx.transform(1, 0, -0.35, 1, 0, 0);
    ctx.fillRect(0, 490, W * 1.8, 360);
    ctx.restore();
  }
  // „w Hammer Launcher” on beat 2, the sticker on beat 3
  const a0 = S.title + BEAT;
  if (f >= a0) {
    const e = ease.outExpo(prog(f, a0, a0 + 10));
    const y = 940 + (1 - e) * 60;
    const al = clamp((f - a0 + 1) / 3);
    const w1 = type(ctx, 'w', 0, -500, { size: 78, weight: 800, alpha: 0 }).width; // measure only
    ctx.font = '900 78px Montserrat';
    const w2 = ctx.measureText('Hammer Launcher').width;
    const total = w1 + 22 + w2;
    const k = Math.min(1, 660 / total);
    const x0 = SAFE.low - (total * k) / 2;
    type(ctx, 'w', x0, y, { size: 78 * k, weight: 800, fill: '#ffffff', align: 'left', lineWidth: 12 * k, alpha: al });
    type(ctx, 'Hammer Launcher', x0 + (w1 + 22) * k, y, { size: 78 * k, fill: YELLOW, align: 'left', lineWidth: 12 * k, alpha: al });
  }
  const s0 = S.title + 2 * BEAT;
  if (f >= s0) sticker(ctx, 'ZA DARMO', SAFE.low, 1104, { size: 84, rot: -0.09, scale: lerp(2.6, 1, ease.outExpo(prog(f, s0, s0 + 7))) * (1 + 0.03 * Math.sin((f - s0) * 0.22)), alpha: clamp((f - s0 + 1) / 2) });
  E.vignette(ctx, 0.5);
}

let discordPath = null;
async function getDiscord() {
  if (!discordPath) discordPath = new Path2D((await (await fetch('/assets/img/discord-path.json')).json()).d);
  return discordPath;
}

/** The end card: calm enough to read. Everything that matters sits inside the TikTok-safe area
 *  (x 130–950, y 230–1230; below y 780 nothing wider than x 130–810: the icon column is on the right). */
async function shotEnd(ctx, f, p) {
  const t = f - S.end;
  darkStage(ctx, f, { at: [640, 1380], power: 0.85 });
  embers(ctx, f, { n: 56, seed: 41, alpha: 0.9 });
  E.hideAll3d();
  const fl = Math.sin(f * 0.04) * 10;
  const arrive = ease.outExpo(prog(t, 0, 16));
  E.setHammer({ pos: px(lerp(372, 420, arrive), lerp(548, 1740, arrive) + fl, 0), rot: [22, 34 + Math.sin(f * 0.022) * 24, -40 + Math.sin(f * 0.018) * 5], voxel: lerp(21.5, 33, arrive), pivot: 14, rim: 0.75 });
  E.draw3d(ctx, {});
  const X = 130;
  const inA = clamp(t / 6);
  const brand = type(ctx, 'HAMMER', X, 300, { size: 50, fill: '#ffffff', align: 'left', lineWidth: 8, alpha: inA, spacing: 0.03 });
  type(ctx, 'LAUNCHER', X + brand.width + 16, 300, { size: 50, fill: ORANGE, align: 'left', lineWidth: 8, alpha: inA, spacing: 0.03 });
  slam(ctx, 'START', X - 4, 500, f, S.end, { size: 176, fill: WHITE, from: 2.6, lineWidth: 22, spacing: 0.02, align: 'left' });
  const pulse = 1 + 0.028 * hit(f, S.end + BAR * Math.max(1, Math.floor(t / BAR)), 7);
  slam(ctx, '6 GRUDNIA', X - 6, 690, f, S.end + 5, { size: 170, maxWidth: 826, fill: YELLOW, from: 2.8, lineWidth: 22, frames: 7, align: 'left', scale: pulse });
  // 6 December is Mikołajki: a small gift tag
  const m0 = S.end + 3 * BEAT;
  if (f >= m0) {
    const k = lerp(2.6, 1, ease.outExpo(prog(f, m0, m0 + 8))) * (1 + 0.03 * Math.sin((f - m0) * 0.11));
    ctx.save();
    ctx.translate(852, 366);
    ctx.rotate(0.1 + 0.03 * Math.sin((f - m0) * 0.07));
    ctx.scale(k, k);
    ctx.globalAlpha = clamp((f - m0 + 1) / 2);
    ctx.beginPath();
    ctx.arc(5, 8, 96, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,.45)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 0, 96, 0, Math.PI * 2);
    const g = ctx.createLinearGradient(0, -96, 0, 96);
    g.addColorStop(0, '#f4505f');
    g.addColorStop(1, '#c2182f');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = 7;
    ctx.strokeStyle = '#fff';
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff';
    ctx.font = '900 76px Montserrat';
    ctx.fillText('🎁', 0, -20);
    ctx.font = '900 28px Montserrat';
    ctx.fillText('Mikołajki!', 0, 46);
    ctx.restore();
  }
  // a light sweep over the date now and then
  const sw = ((t - 40) % 150) / 46;
  if (t > 40 && sw > 0 && sw < 1) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const x = lerp(-100, W + 500, sw);
    const g = ctx.createLinearGradient(x - 130, 0, x + 130, 0);
    g.addColorStop(0, 'rgba(255,240,200,0)');
    g.addColorStop(0.5, 'rgba(255,240,200,0.17)');
    g.addColorStop(1, 'rgba(255,240,200,0)');
    ctx.fillStyle = g;
    ctx.transform(1, 0, -0.35, 1, 0, 0);
    ctx.fillRect(0, 350, W * 1.8, 370);
    ctx.restore();
  }
  // Discord: the owner's sentence, word for word
  const d0 = S.end + 2 * BEAT;
  if (f >= d0) {
    const e = ease.outExpo(prog(f, d0, d0 + 12));
    const x = 130;
    const y = 776 + (1 - e) * 70;
    const w = 690;
    const h = 236;
    ctx.save();
    ctx.globalAlpha = clamp((f - d0) / 5);
    E.roundRect(ctx, x + 6, y + 9, w, h, 34);
    ctx.fillStyle = 'rgba(0,0,0,.45)';
    ctx.fill();
    E.roundRect(ctx, x, y, w, h, 34);
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, '#6673ff');
    g.addColorStop(1, '#4752d8');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(255,255,255,.4)';
    ctx.stroke();
    const mark = await getDiscord();
    ctx.save();
    ctx.translate(x + 32, y + 30);
    ctx.scale(0.195, 0.195);
    ctx.fillStyle = '#fff';
    ctx.fill(mark);
    ctx.restore();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = '800 46px Montserrat';
    ctx.fillText('Dołącz do naszego', x + 170, y + 72);
    ctx.font = '900 60px Montserrat';
    ctx.fillText('Discorda', x + 170, y + 136);
    const dw = ctx.measureText('Discorda ').width;
    ctx.fillText('👉', x + 170 + dw + 14 * Math.abs(Math.sin(((f - d0) / BEAT) * Math.PI * 0.5)), y + 136);
    ctx.fillStyle = 'rgba(255,255,255,.3)';
    ctx.fillRect(x + 32, y + 160, w - 64, 3);
    ctx.fillStyle = '#fff';
    ctx.font = '800 40px Montserrat';
    ctx.fillText('link na naszej stronie w bio', x + 32, y + 212);
    ctx.restore();
  }
  const u0 = S.end + 4 * BEAT;
  if (f >= u0) {
    const e = ease.outExpo(prog(f, u0, u0 + 12));
    ctx.save();
    ctx.globalAlpha = clamp((f - u0) / 5);
    const y = 1050 + (1 - e) * 60;
    ctx.font = '900 62px Montserrat';
    const tw = ctx.measureText('hammerclient.com').width;
    E.roundRect(ctx, 130, y, tw + 76, 104, 52);
    ctx.fillStyle = 'rgba(20,13,8,.82)';
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#ff9a3c';
    ctx.stroke();
    ctx.fillStyle = '#ffd23c';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText('hammerclient.com', 168, y + 55);
    ctx.restore();
  }
}

/** The last half second: back to the vanilla view with the question, the switch off and the hammer rising –
 *  frame 0 follows without a seam. */
async function shotLoop(ctx, f, p) {
  const t = f - S.loop;
  const ft = f - TOTAL; // −30 … −1: the time on the hook's own clock
  await vanilla(ctx, f, ft);
  E.hideAll3d();
  E.draw3d(ctx, { samples: 4, shutter: 0.7, setup: (dt) => {
    hookSwitch(ft + dt);
    const k = ease.outCubic(clamp((t + dt) / 30));
    const pivot = px(IMPACT[0] + 420 + RAISED.dx + 700 * (1 - k), IMPACT[1] + 393 - RAISED.dy + 500 * (1 - k), 150);
    E.setHammer({ pos: pivot, rot: [lerp(10, RAISED.rx, k), lerp(-20, RAISED.ry, k), lerp(40, RAISED.rz, k)], voxel: 42, pivot: 14, rim: 0.6 });
  } });
  question(ctx, f);
  nameplate(ctx, f, false);
  p.sat = 1.14;
  p.contrast = 1.05;
}

// ───────────────────────────── cuts, hits, finishing ─────────────────────────────
const HITS = [{ f: HIT1, k: 1 }, { f: S.title, k: 1.25 }];
const CUTS = [
  { f: S.fly, kind: 'zoom', k: 1.25 }, { f: S.zoom, kind: 'whip', dir: 1 }, { f: S.free, kind: 'zoom', k: 1 }, { f: S.way, kind: 'whip', dir: -1 },
  { f: S.hud, kind: 'whip', dir: 1 }, { f: S.hud + BEAT, kind: 'zoom', k: 0.45 }, { f: S.hud + 2 * BEAT, kind: 'zoom', k: 0.45 }, { f: S.hud + 3 * BEAT, kind: 'zoom', k: 0.45 },
  { f: S.mods, kind: 'whip', dir: -1 }, { f: S.mods + 14, kind: 'zoom', k: 0.35 }, { f: S.mods + 28, kind: 'zoom', k: 0.35 }, { f: S.mods + 42, kind: 'zoom', k: 0.35 }, { f: S.mods + 56, kind: 'zoom', k: 0.35 },
  { f: S.bright, kind: 'whip', dir: 1 }, { f: S.bright + BEAT, kind: 'zoom', k: 1.2 },
  { f: S.time, kind: 'zoom', k: 0.9 }, { f: S.time + 14, kind: 'zoom', k: 0.7 }, { f: S.time + 28, kind: 'zoom', k: 0.7 }, { f: S.time + 42, kind: 'zoom', k: 0.5 },
  { f: S.end, kind: 'zoom', k: 0.8 }, { f: S.loop, kind: 'whipv', dir: 1 },
];
for (let i = 0; i < PIECES.length; i++) CUTS.push({ f: landing(i), kind: 'tick' });
function finishing(f, p) {
  for (const h of HITS) {
    const e = hit(f, h.f, 8) * h.k;
    p.shift[0] += noise(f * 1.9, h.f) * 54 * e;
    p.shift[1] += noise(f * 2.3, h.f + 9) * 70 * e;
    p.rot += noise(f * 1.3, h.f + 5) * 0.04 * e;
    p.split += 15 * hit(f, h.f, 4) * h.k;
    p.radial += 0.2 * hit(f, h.f, 3.2) * h.k;
    p.zoom *= 1 + 0.1 * hit(f, h.f, 5) * h.k;
    const d = f - h.f;
    p.flash += d === 0 ? 0.92 : d === 1 ? 0.5 : d === 2 ? 0.2 : 0;
  }
  // the light goes on in the cave
  const b = f - (S.bright + BEAT);
  p.flash += b === 0 ? 0.8 : b === 1 ? 0.4 : b === 2 ? 0.15 : 0;
  for (const c of CUTS) {
    if (c.kind === 'tick') {
      // a module lands: a small knock
      const e = hit(f, c.f, 2.4);
      p.zoom *= 1 + 0.022 * e;
      p.shift[0] += noise(f * 3.1, c.f) * 9 * e;
      p.shift[1] += noise(f * 3.7, c.f + 2) * 9 * e;
      p.split += 2.5 * e;
    } else if (c.kind === 'zoom') {
      p.zoom *= 1 + 0.16 * hit(f, c.f, 3.6) * c.k;
      p.radial += 0.11 * hit(f, c.f, 2.6) * c.k;
      p.split += 5 * hit(f, c.f, 2.5) * c.k;
      p.shift[0] += noise(f * 2.2, c.f) * 18 * hit(f, c.f, 5) * c.k;
      p.shift[1] += noise(f * 2.6, c.f + 2) * 22 * hit(f, c.f, 5) * c.k;
    } else {
      const axis = c.kind === 'whip' ? 0 : 1;
      const size = axis === 0 ? W : H * 0.7;
      const before = c.f - f;
      if (before > 0 && before <= 3) {
        const u = 1 - (before - 1) / 3;
        p.shift[axis] += -c.dir * size * 0.5 * u ** 2.2;
        p.blur[axis] += size * 1.15 * u ** 1.3;
      } else if (before <= 0 && before > -5) {
        const u = 1 + before / 5;
        p.shift[axis] += c.dir * size * 0.5 * u ** 2.6;
        p.blur[axis] += size * 1.15 * u ** 1.6;
      }
      p.split += 4 * hit(f, c.f, 2.5);
    }
  }
}

const ORDER = [
  [S.hook, shotHook], [S.fly, shotFly], [S.zoom, shotZoom], [S.free, shotFree], [S.way, shotWay], [S.hud, shotHud], [S.mods, shotMods], [S.bright, shotBright], [S.time, shotTime],
  [S.title, shotTitle], [S.end, shotEnd], [S.loop, shotLoop],
];
const ctx = E.comp.getContext('2d');

window.renderFrame = async (f) => {
  let shot = ORDER[0][1];
  for (const [start, fn] of ORDER) if (f >= start) shot = fn;
  const p = { ...E.POST0, shift: [0, 0], blur: [0, 0], center: [0.5, 0.48] };
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.filter = 'none';
  ctx.fillStyle = '#0f0b08';
  ctx.fillRect(0, 0, W, H);
  await shot(ctx, f, p);
  // the hammer of the title hit swings in over the last frames of the build-up
  if (f >= S.title - 14 && f < S.title) {
    E.hideAll3d();
    E.draw3d(ctx, { samples: 6, shutter: 0.7, setup: (dt) => titleHammer(f + dt) });
  }
  finishing(f, p);
  E.finish(f, p);
  return true;
};

/** The cover (1080×1920; the profile grid shows about y 240–1680, important things inside x 90–990): a real frame
 *  of the free-camera flight with the whole HUD on (take „freelook-hud”: the same flight as in the film, recorded
 *  with the „Domyślny” profile), the headline, the sticker, the hammer and the name. */
const COVER = { clip: 'freelook-hud', frame: 185 };
window.renderCover = async () => {
  const p = { ...E.POST0, shift: [0, 0], blur: [0, 0], center: [0.5, 0.5], grain: 0.008, vig: 0.4, bloom: 0.4, sat: 1.24, contrast: 1.08 };
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#0f0b08';
  ctx.fillRect(0, 0, W, H);
  await game(ctx, COVER.clip, COVER.frame, {});
  const bottom = ctx.createLinearGradient(0, 1080, 0, 1680);
  bottom.addColorStop(0, 'rgba(10,7,5,0)');
  bottom.addColorStop(0.4, 'rgba(10,7,5,0.62)');
  bottom.addColorStop(1, 'rgba(10,7,5,0.9)');
  ctx.fillStyle = bottom;
  ctx.fillRect(0, 1080, W, 840);
  type(ctx, 'HAMMER CLIENT', 540, 1332, { size: 118, maxWidth: 840, fill: WHITE, lineWidth: 22, rot: -0.022 });
  type(ctx, '55 MODUŁÓW', 540, 1492, { size: 176, maxWidth: 850, fill: YELLOW, lineWidth: 30, rot: -0.022 });
  sticker(ctx, 'ZA DARMO', 690, 850, { size: 60, rot: 0.07 });
  // the hammer and the name, one line, inside the grid crop
  const mark = await E.img('/assets/img/logo-mark-big.webp');
  ctx.font = '900 62px Montserrat';
  const w1 = ctx.measureText('HAMMER').width * 1.02;
  const w2 = ctx.measureText('LAUNCHER').width * 1.02;
  const total = 104 + 14 + w1 + 16 + w2;
  const x0 = 540 - total / 2;
  ctx.drawImage(mark, x0, 1514, 104, 104);
  type(ctx, 'HAMMER', x0 + 118, 1590, { size: 62, fill: '#ffffff', align: 'left', lineWidth: 13, spacing: 0.02 });
  type(ctx, 'LAUNCHER', x0 + 118 + w1 + 16, 1590, { size: 62, fill: ORANGE, align: 'left', lineWidth: 13, spacing: 0.02 });
  E.finish(3, p);
  return document.getElementById('out').toDataURL('image/png');
};
window.grab = (quality = 0.96) => document.getElementById('out').toDataURL('image/jpeg', quality);
window.ready = E.fonts().then(() => true);
