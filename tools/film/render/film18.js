// „ODPOWIADAM HEJTEROM” – the timeline of TikTok #18: Hammer Bot answers five comments. 1080×1920, 60 fps, 1560 frames = 26.0 s
// (BEAT = 24 frames, 150 BPM; the words are said on their own clock – talk.js / audiotalk.py). A block world of our own
// (voxel.js), no picture of the game. Every answer is true of the launcher: see briefs/tiktok-18-20.md.
import * as E from '/render/engine.js';
import * as V from '/render/voxel.js';
import * as K from '/render/talk.js';

const { W, H, clamp, lerp, prog, ease, hash, noise, hit } = E;
await E.fonts();
const T = await (await fetch('/render/timeline18.json')).json();
export const TOTAL = T.total;
const S = K.schedule(T.lines), A = T.at;
const inOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

const bot = new V.Player(await V.skinOf('/assets/skins/bot.png'), { bot: true });
const crowd = Array.from({ length: 11 }, (_, i) => new V.Player(V.person(i + 3)));
const land = V.add(V.plain({ seed: 4 })), hammer = V.add(V.bigHammer());
const G = { g: '#4be05a', h: '#b6ffb0', d: '#1d8f35' }, R = { r: '#ff3b2e', h: '#ff9a80', d: '#a3140f' }, Y = { y: '#ffc83d', h: '#fff0a8', d: '#b8780c', o: '#ff9a2e' };
const check = V.add(V.thing(['.......hg', '......hgg', '.....hggd', 'h...hggd.', 'gg.hggd..', 'ggggggd..', '.ggggd...', '..ggd....', '...d.....'], G, { size: 0.12, deep: 2, glow: 0.35 }));
const key = V.add(V.thing(['.yyyy.......', 'yhhhhy......', 'yh..yyyyyyyy', 'yh..yyyyyyyd', 'yhyyyy.yd.yd', '.yyyy..yd.yd'], Y, { size: 0.085, deep: 1.6, glow: 0.25 }));
const coin = V.add(V.thing(['..yyyy..', '.yhhhhy.', 'yhhyyhyd', 'yhyyyyyd', 'yhyyyyyd', 'yhyyyydd', '.yyyydd.', '..dddd..'], Y, { size: 0.1, deep: 2, glow: 0.2 }));
const crown = V.add(V.thing(['y..y..y', 'yy.y.yy', 'yhyhyhy', 'yyoyoyy', 'ddddddd'], Y, { size: 0.085, deep: 5, glow: 0.3 }));
const safe = V.add(V.blocks((() => { const l = []; for (let x = 0; x < 5; x++) for (let y = 0; y < 5; y++) for (let z = 0; z < 3; z++) { if (x > 0 && x < 4 && y > 0 && y < 4 && z > 0) continue; l.push([x - 2, y + 0.5, z - 1, (x === 0 || x === 4) && (y === 0 || y === 4) ? 'gold' : 'iron']); } return l; })()));
const round = (x, X, Y0, w, h, r, c) => { x.fillStyle = c; x.beginPath(); x.roundRect(X, Y0, w, h, r); x.fill(); };
const warn = V.board(3.5, 2.5, (x, w, h) => {
  round(x, 0, 0, w, h, 0, '#1f6fd0'); round(x, 0, 0, w, 54, 0, '#174f96'); x.fillStyle = '#fff'; x.font = '900 40px Montserrat'; x.fillText('Nieznany wydawca', 30, 122); x.font = '700 27px Montserrat'; x.fillStyle = '#d8e8ff'; x.font = '700 23px Montserrat'; ['Ten instalator nie ma jeszcze', 'płatnego podpisu cyfrowego.'].forEach((t, i) => x.fillText(t, 30, 176 + i * 34)); round(x, w - 190, h - 70, 160, 48, 8, '#eaf2ff'); x.fillStyle = '#174f96'; x.font = '800 26px Montserrat'; x.fillText('Więcej', w - 156, h - 41); x.fillStyle = '#ffd23a'; x.beginPath(); x.moveTo(w - 36, 9); x.lineTo(w - 14, 46); x.lineTo(w - 58, 46); x.fill(); x.fillStyle = '#1a1a1a'; x.font = '900 28px Montserrat'; x.fillText('!', w - 41, 42); });
const page = V.board(3.5, 2.5, (x, w, h) => {
  round(x, 0, 0, w, h, 0, '#17110c'); round(x, 0, 0, w, 50, 0, '#241a12'); x.fillStyle = '#ffb65c'; x.font = '800 24px Montserrat'; x.fillText('hammerclient.com', 26, 34); x.fillStyle = '#fff'; x.font = '900 42px Montserrat'; x.fillText('Sprawdź plik sam', 26, 110);
  round(x, 26, 140, w - 52, 54, 10, '#2c2016'); x.fillStyle = '#ffd9a0'; x.font = '700 24px monospace'; x.fillText('SHA-512  9f3a…c41e', 42, 174); round(x, 26, 212, w - 52, 66, 12, '#1d8f35'); x.fillStyle = '#eaffdf'; x.font = '900 34px Montserrat'; x.fillText('✓  To jest oryginał', 46, 257); });
const cheat = ['X-RAY', 'KILLAURA', 'AUTOCLICKER'].map((t, i) => V.board(2.5, 1.5, (x, w, h) => { round(x, 0, 0, w, h, 0, ['#4a1a1a', '#3a1a3a', '#1a2a4a'][i]); for (let k = 0; k < 40; k++) round(x, hash(k + i * 9) * w, hash(k * 3 + i) * h, 14, 14, 0, 'rgba(255,255,255,.05)'); x.fillStyle = '#fff'; x.textAlign = 'center'; x.font = `900 ${[72, 52, 42][i]}px Montserrat`; x.fillText(t, w / 2, h / 2 + 22); }));
const code = V.board(5.2, 3.6, () => {}, { glow: 0.9, back: '#11131a', res: 100 });
const drawCode = (f) => code.redraw((x, w, h) => { round(x, 0, 0, w, h, 0, '#0d1017'); round(x, 0, 0, w, 40, 0, '#1a1f2b'); for (let i = 0; i < 3; i++) round(x, 18 + i * 26, 13, 15, 15, 8, ['#ff5f57', '#febc2e', '#28c840'][i]); const C = ['#ff9a2e', '#7ad7ff', '#b6ffb0', '#d9b3ff', '#e9e2f4']; const sc = f * 0.12; for (let r = -1; r < 11; r++) { const n = r + Math.floor(sc), y = 62 + (r - (sc % 1)) * 30; if (y < 44) continue; let X = 24 + 26 * Math.floor(hash(n * 1.7) * 4); for (let k = 0; k < 2 + hash(n * 3.3) * 4; k++) { const L = 30 + 95 * hash(n * 7.1 + k * 3.7); if (X + L > w - 16) break; round(x, X, y, L, 14, 5, C[Math.floor(hash(n * 5.3 + k) * 5)]); X += L + 13; } } });

/** The camera for an upright picture: further back, and the actors in its lower part (the words stand above them). */
const C = (from, to, o = {}) => { const k = o.k ?? 1.32, up = o.up ?? 0.5; V.cam(from.map((v, i) => to[i] + (v - to[i]) * k + (i === 1 ? up * 0.4 : 0)), [to[0], to[1] + up, to[2]], o); };
const base = (f, mood, o) => { V.begin(); land.visible = true; V.mood(mood, o); land.children.at(-1).position.x = Math.sin(f * 0.002) * 6; };
const talk = (f, who) => K.talking(S, f, who);
/** The crowd stands in two rows behind and does something. */
function people(f, { z = -2.6, spread = 1.25, act = 'angry', n = 11, x0 = 0, from = 0 } = {}) {
  for (let i = from; i < n; i++) {
    const p = crowd[i], row = i % 2, x = x0 + (i - (n - 1) / 2) * spread * 0.62 + (hash(i * 3.1) - 0.5) * 0.4, zz = z - row * 1.25 - hash(i * 7.3) * 0.5, t = f * 0.22 + i * 1.9, turn = -x * 5;
    if (act === 'angry') { const s = Math.sin(t); p.at(x, zz, { turn, y: Math.max(0, Math.sin(t * 1.3)) * 0.06 }).pose({ armR: [-140 + 24 * s, 0, -10], armL: [i % 3 ? -20 : -130 - 20 * s, 0, 12], head: [-6 + 5 * s, 6 * Math.sin(t * 0.6), 0], bend: 6 }).look('ok', 0.35 + 0.65 * Math.abs(Math.sin(t * 1.7))); }
    else if (act === 'jump') { const j = Math.max(0, Math.sin(t * 0.9)); p.at(x, zz, { turn, y: j * 0.75 }).pose({ armR: [-165, 0, -14 - 10 * j], armL: [-165, 0, 14 + 10 * j], legR: [14 * j, 0, 0], legL: [-14 * j, 0, 0], head: [-10, 0, 0] }).look('ok', 0.7); }
    else if (act === 'look') p.at(x, zz, { turn }).pose({ armR: [-6, 0, -3], armL: [-6, 0, 3], head: [-4 + 3 * Math.sin(t * 0.3), 8 * Math.sin(t * 0.17), 0] }).look('ok', 0);
    else if (act === 'walk') p.at(x, zz + ((f * 0.03) % 9), { turn: 0 }).walk(t * 1.1, 1).look('ok', 0.5);
  }
}
/** Hammer Bot talks: the hands go with the words. */
function speak(f, { armR = null, armL = null, face = 'ok', head = [0, 0, 0], extra = {} } = {}) {
  const t = talk(f), s = Math.sin(f * 0.17), q = Math.sin(f * 0.11 + 1);
  bot.pose({ armR: armR ?? [-38 - 26 * t - 12 * s, 0, -16], armL: armL ?? [-24 - 20 * t + 14 * q, 0, 18], head: [head[0] - 3 + 5 * t * s, head[1] + 5 * q, head[2] + 2.5 * s], bend: 2 * t, legR: [3, 0, -2], legL: [-3, 0, 2], ...extra }).look(face, t, { f });
}
const COVER = { from: [0.5, 1.15, 4.0], to: [0, 1.42, 0], fov: 46 };
async function cover3d(ctx, f) {
  base(f, 'red'); people(140, { z: -2.2 });
  bot.at(0, 0, { turn: 4 }).pose({ armR: [-152, -14, -26], armL: [-18, 0, 30], head: [2, -3, 5], legR: [6, 0, -7], legL: [-6, 0, 7], bend: 4 }).look('angry', 0, { f });
  V.put(hammer, -0.62, 2.06, -0.2, { rz: 38, ry: 12, rx: -8, s: 0.86 });
  C(COVER.from, COVER.to, { fov: COVER.fov, roll: -4, k: 1.22, up: 0.42 }); V.render(ctx);
}
function title(ctx, a = 1, s = 1) {
  K.shade(ctx, 0.7, 900, 0.6, '30,4,6');
  E.type(ctx, 'ODPOWIADAM', 540, 420, { size: 150, fill: ['#ffffff', '#ffffff', '#e8dcec'], stroke: '#140606', lineWidth: 30, maxWidth: 840, skew: -0.1, alpha: a, scale: s });
  E.type(ctx, 'HEJTEROM', 540, 610, { size: 190, fill: K.FILL.hot, stroke: '#140606', lineWidth: 34, maxWidth: 840, skew: -0.1, alpha: a, scale: s, glow: 'rgba(255,120,30,.9)' });
}

async function draw(ctx, f, post) {
  post.vig = 0.34; post.bloom = 0.42;
  const cap = { y: 620, size: 104 };
  if (f < A.cover) { await cover3d(ctx, f); title(ctx); K.comment(ctx, 'to wirus??', 330, 1330, 999, 0, { rot: -0.08, scale: 0.86, seed: 1 }); K.comment(ctx, 'pewnie cheaty', 640, 1500, 999, 0, { rot: 0.05, scale: 0.86, seed: 2 }); return; }
  if (f < A.dobra) {                                                 // the comments come down, the crowd shouts
    const k = f < A.zlo ? 0 : f < A.che ? 1 : 2, f0 = [A.cover, A.zlo, A.che][k], g = f - f0;
    base(f, 'red'); people(f, { z: -2.0 });
    bot.at(0, 0.6, { turn: 180 + [0, 14, -14][k] }).pose({ head: [6, 22 * Math.sin(f * 0.13), 0], armR: [8, 0, -6], armL: [8, 0, 6] }).look('sad', 0, { f });
    C(...[[[0.9 - g * 0.01, 1.7, 4.3 - g * 0.02], [0, 1.45, -1]], [[-1.7, 1.75, 2.2 - g * 0.014], [0.7, 1.55, -2.6]], [[1.6 + g * 0.012, 0.7, 2.5], [-0.3, 1.75, -2]]][k], { fov: [44, 40, 48][k], roll: [-3, 5, -6][k], shake: 0.07, f });
    V.render(ctx); K.shade(ctx, 0.6, 820, 0.4, '40,4,6');
    K.comment(ctx, 'to wirus??', 500, 300, f, A.cover + 2, { rot: -0.05, out: A.zlo + 4 }); K.comment(ctx, 'kradnie konta xd', 570, 300, f, A.zlo + 2, { rot: 0.04, seed: 2, out: A.che + 4 }); K.comment(ctx, 'pewnie cheaty', 510, 300, f, A.che + 2, { rot: -0.04, seed: 3, out: A.dobra - 8 });
    K.caption(ctx, S, f, { ...cap, y: 600, size: 150 });
    post.split = 8 * hit(f, f0, 6) + 2; post.flash = 0.3 * hit(f, f0, 3); post.flashColor = '#ff6a4a'; post.zoom = 1 + 0.08 * hit(f, f0, 6); if (k === 2) K.cut(post, f, A.cover, A.dobra, { inn: null, out: 'zoom' });
  } else if (f < A.c1) {                                             // „DOBRA. ODPOWIADAM.” – the hammer comes down
    const g = f - A.dobra, h = A.slam - A.dobra, down = ease.inCubic(prog(f, A.slam - 9, A.slam)), up = ease.outCubic(prog(f, A.dobra, A.slam - 12)), aft = f >= A.slam;
    base(f, 'day'); const back = ease.outCubic(prog(f, A.slam, A.slam + 30)); people(f, { z: -2.8 - 1.4 * back, act: aft ? 'look' : 'angry' });
    const y = aft ? 0 : 0.7 * Math.sin(Math.PI * prog(f, A.slam - 22, A.slam)), arm = lerp(lerp(-20, -178, up), -62, down);
    bot.at(0, 0.4, { turn: 8, y }).pose({ armR: [arm, 0, -8], armL: [arm, 0, 8], bend: lerp(-8 * up, 30, down) * (1 - 0.7 * back), head: [aft ? -14 + 10 * back : 0, 0, 0], legR: [14 * (1 - back) * down, 0, -6], legL: [-14 * (1 - back) * down, 0, 6] }).look(aft ? 'ok' : 'angry', talk(f), { f });
    const ang = lerp(lerp(0, -30, up), 96, down); V.put(hammer, 0, lerp(lerp(1.3, 2.75, up), 0.42, down) + y, lerp(0.75, lerp(0.1, 1.55, down), Math.max(up, down)), { rx: ang + (aft ? 8 * Math.exp(-(f - A.slam) / 6) : 0), rz: 0, ry: 90, s: 1.15 });
    V.burst(f - A.slam, 0, 0.1, 1.7, ['#6fbf4a', '#8a5f3c', '#5cab3c', '#ffb347'], { n: 150, power: 1.5, size: 0.24, life: 70 });
    V.lamp.position.set(0, 0.8, 1.6); V.lamp.intensity = 60 * hit(f, A.slam, 7);
    C([1.5 - 0.6 * back, 0.85 + 0.6 * back, 4.7 - g * 0.008], [0, 1.25 + 0.15 * back, 0.3], { fov: 48, roll: 4 * (1 - back), shake: 0.5 * hit(f, A.slam, 10), f });
    V.render(ctx); K.shade(ctx, 0.35, 700, 0.3); K.caption(ctx, S, f, { ...cap, y: 470, size: 120 });
    K.cut(post, f, A.dobra, A.c1, { inn: 'flash', out: 'whip' }); post.flash = Math.max(post.flash, 0.6 * hit(f, A.slam, 3)); post.split = 18 * hit(f, A.slam, 6); post.radial = 0.12 * hit(f, A.slam, 6); void h;
  } else if (f < A.c2) {                                             // 1. a virus?
    const g = f - A.c1, two = f >= A.c1b, turn = two ? ease.outBack(prog(f, A.c1b, A.c1b + 16), 1.2) : 0;
    base(f, 'sunset'); bot.at(-0.78, 0.5, { turn: 14 + (two ? 10 : 0) }); speak(f, { face: two ? 'happy' : 'ok', armL: two ? [-86, 34, 8] : [-62 - 8 * Math.sin(f * 0.1), 26, 10], head: [0, 10, 0] });
    V.put(two && turn > 0.5 ? page : warn, 0.66, 1.62 + 0.05 * Math.sin(f * 0.06), -0.6, { ry: -16 + 180 * (turn < 0.5 ? turn : turn - 1), rz: 2 * Math.sin(f * 0.05), s: 0.58 * ease.outBack(prog(f, A.c1 + 6, A.c1 + 20), 1.4) });
    if (two) V.put(check, 1.2, 2.62, 0, { ry: -18 + 16 * Math.sin(f * 0.12), s: 0.52 * ease.outBack(prog(f, A.c1b + 14, A.c1b + 26), 2) }); V.burst(f - A.c1b - 14, 1.2, 2.62, 0, ['#4be05a', '#b6ffb0', '#ffffff'], { n: 50, power: 0.8, size: 0.1, life: 44, floor: -9 });
    C([0.1 + 0.3 * Math.sin(g * 0.008), 1.6, 5.3 - g * 0.003], [0.15, 1.75, 0], { fov: 45, roll: 1.5, shake: 0.12 * hit(f, A.c1b, 7), f }); V.render(ctx); K.shade(ctx, 0.5, 800, 0.35);
    K.comment(ctx, 'to wirus??', 540, 262, f, A.c1 + 4, { stamp: 'NIE', stampAt: A.c1 + 26, out: A.c2 - 14 }); K.caption(ctx, S, f, { ...cap, size: 92 });
    K.cut(post, f, A.c1, A.c2, { inn: 'whip', out: 'whip' }); post.flash = Math.max(post.flash, 0.25 * hit(f, A.c1b, 3));
  } else if (f < A.c3) {                                             // 2. a thief?
    const g = f - A.c2, k = f < A.c2b ? 0 : f < A.c2c ? 1 : 2;
    base(f, 'day');
    if (k < 2) { const cov = k === 1 ? ease.outExpo(prog(f, A.c2b, A.c2b + 9)) : 0;
      bot.at(k ? 0 : -0.62, 0.4, { turn: k ? 0 : 16 }); if (k) bot.pose({ armR: [-150 * cov, 34 * cov, 0], armL: [-150 * cov, -34 * cov, 0], head: [10, 9 * Math.sin(f * 0.24), 0], bend: 5 }).look('closed', talk(f), { f }); else speak(f, { armL: [-80, 30, 8] });
      V.put(safe, k ? 0 : 1.7, 0, k ? -4.4 : -3.4, { ry: k ? 0 : -14, s: 0.8 }); if (!k) V.put(key, 0.92, 1.7 + 0.12 * Math.sin(f * 0.09), -0.1, { ry: f * 3, rz: 20, s: 1.2 });
      C(k ? [0, 1.55, 3.0 - (f - A.c2b) * 0.006] : [0.3, 1.5, 5.0], k ? [0, 1.5, 0] : [0.3, 1.6, -0.3], { fov: k ? 42 : 46, roll: k ? 0 : -2, k: k ? 1.15 : 1.32, up: k ? 0.36 : 0.5 });
    } else { const p = crowd[2], t = ease.outCubic(prog(f, A.c2c + 14, A.c2c + 40));
      bot.at(-0.95, 0.2, { turn: 52 }); speak(f, { face: 'wink', armR: [-86, 0, 0], head: [0, 0, 0] }); p.at(0.95, 0.2, { turn: -52 }).pose({ armL: [-20 - 70 * t, 0, 0], armR: [-6, 0, -4], head: [-4, 0, 0] }).look('ok', t > 0.9 ? 0.5 : 0);
      V.put(safe, 0, 0, -5, { s: 0.85 }); V.put(key, lerp(-0.35, 0.45, t), 1.5 + 0.55 * Math.sin(Math.PI * t), 0.75, { ry: 360 * t, rz: 20, s: 1.05 }); V.lamp.position.set(lerp(-0.35, 0.45, t), 1.7, 1.1); V.lamp.intensity = 6;
      C([0.2, 1.5, 4.9 - (f - A.c2c) * 0.005], [0, 1.45, 0], { fov: 44, roll: 2 }); }
    V.render(ctx); K.shade(ctx, 0.42, 800, 0.3);
    K.comment(ctx, 'kradnie konta xd', 540, 262, f, A.c2 + 4, { seed: 2, rot: 0.03, stamp: 'NIE', stampAt: A.c2 + 26, out: A.c3 - 14 }); K.caption(ctx, S, f, { ...cap, size: 100 });
    K.cut(post, f, A.c2, A.c3, { inn: 'whip', out: 'zoom', dir: -1 }); for (const c of [A.c2b, A.c2c]) { post.zoom *= 1 + 0.12 * hit(f, c, 5); post.split += 8 * hit(f, c, 5); } void g;
  } else if (f < A.c4) {                                             // 3. cheats?
    const k = f < A.no1 ? 0 : f < A.no2 ? 1 : f < A.no3 ? 2 : 3, hits = [A.no1, A.no2, A.no3];
    base(f, 'sunset'); const nx = hits.findIndex((h) => f < h + 16), h = hits[nx < 0 ? 2 : nx], down = ease.inCubic(prog(f, h - 8, h)), back = ease.outCubic(prog(f, h + 5, h + 16)), sw = down * (1 - back), X = [-2.6, 0.2, 3.0];
    cheat.forEach((b, i) => { const y = 0.95 + 0.04 * Math.sin(f * 0.1 + i); if (f < hits[i]) V.put(b, X[i], y, -1.0, { ry: -4 * (i - 1), s: ease.outBack(prog(f, A.c3 + 4 + i * 5, A.c3 + 18 + i * 5), 1.5) }); V.burst(f - hits[i], X[i], 1, -0.9, [['#ff5a4a', '#7a2020', '#ffb0a0'], ['#c06aff', '#4a2050', '#e9d6ff'], ['#5a9aff', '#203a6a', '#cfe4ff']][i], { n: 130, power: 1.25, size: 0.2, seed: i * 7, life: 80 }); });
    const o = 1.25, bx = f < hits[0] + 16 ? X[0] + o : f < hits[1] + 16 ? lerp(X[0] + o, X[1] + o, inOut(prog(f, hits[0] + 8, hits[0] + 24))) : lerp(X[1] + o, X[2] + o, inOut(prog(f, hits[1] + 8, hits[1] + 24))), win = f > A.legit;
    bot.at(win ? lerp(X[2] + o, 0.1, inOut(prog(f, A.legit, A.legit + 18))) : bx, win ? 0.6 : 0.35, { turn: win ? 0 : 214, y: 0.35 * sw }); if (win) speak(f, { face: 'happy', armR: [-150, 0, -20 + 8 * Math.sin(f * 0.3)], armL: [-150, 0, 20 - 8 * Math.sin(f * 0.3)] }); else bot.pose({ armR: [lerp(-168, -48, sw), 0, -8], armL: [-24, 0, 14], bend: -10 + 34 * sw, head: [0, 0, 0] }).look('no', talk(f), { f });
    if (!win) V.put(hammer, bx + lerp(0.2, -0.75, sw), lerp(2.75, 1.4, sw), lerp(0.7, -0.55, sw), { rz: lerp(-20, 88, sw), ry: 34, s: 0.95 });
    const cx = win ? 0.1 : bx - 0.72; C([cx + 0.5, 1.75, 4.9], [cx, 1.3, -0.6], { fov: 51, roll: -3, shake: hits.reduce((a, b) => a + 0.42 * hit(f, b, 8), 0), f }); V.render(ctx); K.shade(ctx, 0.48, 800, 0.35);
    K.comment(ctx, 'pewnie cheaty', 540, 262, f, A.c3 + 4, { seed: 3, stamp: 'NIE', stampAt: A.no1, out: A.c4 - 14 }); K.caption(ctx, S, f, { ...cap, size: 118 });
    K.cut(post, f, A.c3, A.c4, { inn: 'zoom', out: 'whip' }); for (const c of hits) { post.flash = Math.max(post.flash, 0.4 * hit(f, c, 3)); post.split += 14 * hit(f, c, 5); post.zoom *= 1 + 0.07 * hit(f, c, 5); } void k;
  } else if (f < A.c5) {                                             // 4. it costs?
    const two = f >= A.c4b, kick = A.c4 + 40; base(f, 'day');
    if (!two) { const t = prog(f, kick, kick + 40); for (let i = 0; i < 1; i++) V.put(coin, 0.95 + 9 * t, 0.62 + 5.5 * t - 5 * t * t, 0.6 - 3 * t, { ry: f * 6, rz: f * 9 * (t > 0), s: 1.35 * ease.outBack(prog(f, A.c4 + 4, A.c4 + 16), 1.6) }); V.burst(f - kick, 1, 0.8, 0.6, ['#ffc83d', '#fff0a8'], { n: 40, power: 0.9, size: 0.1, life: 40 });
      const kk = Math.sin(Math.PI * prog(f, kick - 8, kick + 14)); bot.at(0.05, 0.3, { turn: 30 }); speak(f, { face: f < kick ? 'money' : 'no', extra: { legR: [-78 * kk, 0, -4] } }); }
    else { const t = ease.outBounce ? 1 : 1; bot.at(0, 0.4, { turn: 6 * Math.sin(f * 0.06) }); speak(f, { face: 'happy' }); const d = ease.inCubic(prog(f, A.c4b, A.c4b + 14)); V.put(crown, 0, lerp(4.6, 2.12, d) + 0.12 * hit(f, A.c4b + 14, 4), 0.42, { rx: -4, ry: 6 * Math.sin(f * 0.06), s: 1.02 * t }); people(f, { act: 'look', z: -3.4, n: 9 }); }
    C(two ? [0.5, 1.7, 4.3 - (f - A.c4b) * 0.004] : [-0.4, 1.35, 5.0], two ? [0, 1.55, 0] : [0.55, 1.35, 0], { fov: 45, roll: two ? 2 : -3, shake: 0.2 * hit(f, kick, 6), f }); V.render(ctx); K.shade(ctx, 0.42, 800, 0.3);
    K.comment(ctx, 'pewnie płatne', 540, 262, f, A.c4 + 4, { seed: 1, rot: 0.04, stamp: 'NIE', stampAt: A.c4 + 40, out: A.c5 - 14 }); K.caption(ctx, S, f, { ...cap, size: 104 });
    K.cut(post, f, A.c4, A.c5, { inn: 'whip', out: 'whip' }); post.zoom *= 1 + 0.12 * hit(f, A.c4b, 5); post.split += 6 * hit(f, A.c4b, 5) + 8 * hit(f, kick, 5);
  } else if (f < A.end) {                                            // 5. show the code
    base(f, 'night'); drawCode(f); V.put(code, 0.1, 2.3, -2.8, { s: 0.85 * ease.outBack(prog(f, A.c5 + 2, A.c5 + 16), 1.3) }); V.lamp.color.set('#7ab8ff'); V.lamp.position.set(0, 2.2, -0.9); V.lamp.intensity = 26;
    bot.at(-0.95, 0.5, { turn: 24 }); speak(f, { armL: [-112 - 6 * Math.sin(f * 0.1), 30, 0], face: f > A.c5b ? 'wink' : 'ok' });
    for (let i = 0; i < 4; i++) crowd[i + 4].at(0.1 + i * 0.6, 0.1 - (i % 2) * 0.7, { turn: 176 - i * 6, y: Math.max(0, Math.sin(f * 0.2 + i)) * 0.1 * (f > A.c5b) }).pose({ head: [-12, 9 * Math.sin(f * 0.05 + i), 0], armR: [i === 1 ? -140 : -5, 0, -4], armL: [-5, 0, 4] }).look('ok', 0);
    C([0.5 - (f - A.c5) * 0.003, 1.55, 5.4], [0, 1.75, -1], { fov: 46, roll: 1 }); V.render(ctx); V.lamp.color.set('#ff9a3a'); K.shade(ctx, 0.5, 800, 0.4);
    K.comment(ctx, 'to pokaż kod', 540, 262, f, A.c5 + 4, { seed: 2, stamp: 'TAK', stampAt: A.c5 + 26, out: A.end - 14 }); K.caption(ctx, S, f, { ...cap, size: 108 });
    K.cut(post, f, A.c5, A.end, { inn: 'whip', out: 'zoom', dir: -1 }); post.bloom = 0.6;
  } else {                                                          // the end: ask me
    const g = f - A.end, card = f >= A.card, back = prog(f, A.loop, TOTAL - 1);
    if (f >= A.loop + 6) { await cover3d(ctx, f - TOTAL); title(ctx, ease.outCubic(prog(f, A.loop + 6, TOTAL - 1)), lerp(1.25, 1, ease.outExpo(back))); post.flash = 0.7 * hit(f, A.loop + 6, 3); post.zoom = 1 + 0.2 * (1 - ease.outExpo(prog(f, A.loop + 6, TOTAL - 1))); return; }
    base(f, card ? 'sunset' : 'day'); people(f, { act: 'jump', z: -2.4, spread: 1.3 }); const j = Math.max(0, Math.sin(f * 0.2));
    if (!card) { bot.at(0, 0.6, { turn: 4 }); speak(f, { face: 'happy', armR: [-92, -14, 0], head: [0, 0, 0] }); } else bot.at(0, 0.5, { y: 0.45 * j }).pose({ armR: [-170, 0, -16], armL: [-150, 0, 26 + 16 * Math.sin(f * 0.4)], head: [-6, 0, 0], legR: [12 * j, 0, -4], legL: [-12 * j, 0, 4] }).look('happy', 0, { f });
    if (card) V.put(hammer, -0.42, 2.72 + 0.45 * j, 0.5, { rz: 14 + 6 * Math.sin(f * 0.2), ry: 14, s: 0.95 });
    for (let i = 0; i < 7; i++) V.burst((f - A.end - 20 - i * 34), (hash(i * 3.3) - 0.5) * 8, 4.6 + hash(i * 5.1) * 2.2, -5 - hash(i) * 3, [['#ffd36a', '#ff9a2e'], ['#ff5a8a', '#ffd0e0'], ['#6ad8ff', '#e0f8ff'], ['#8aff7a', '#eaffdf']][i % 4], { n: 80, power: 0.95, size: 0.17, seed: i, life: 58, up: 0.5, floor: -9 });
    C(card ? [0.2 + Math.sin(g * 0.01), 1.35, 5.8] : [0.35, 1.6, 3.7 - g * 0.004], card ? [0, 2.25, 0] : [0, 1.55, 0], { fov: card ? 52 : 44, roll: card ? 0 : -2 }); V.render(ctx); K.shade(ctx, card ? 0.6 : 0.4, 900, card ? 0.55 : 0.3);
    if (!card) K.caption(ctx, S, f, { ...cap, y: 470, size: 118 });
    else { E.slam(ctx, 'HAMMER', 540, 400, f, A.card, { size: 170, fill: ['#ffffff', '#ffffff', '#e8dcec'], stroke: '#140a06', lineWidth: 30, skew: -0.1, maxWidth: 800, rotFrom: -0.05 }); E.slam(ctx, 'LAUNCHER', 540, 560, f, A.card + 8, { size: 170, fill: K.FILL.hot, stroke: '#140a06', lineWidth: 30, skew: -0.1, maxWidth: 800, rotFrom: 0.05, glow: 'rgba(255,130,30,.8)' }); K.plate(ctx, 'hammerclient.com', 540, 700, f, A.card + 24, { size: 64 }); K.plate(ctx, 'pobierz za darmo', 540, 812, f, A.card + 44, { size: 44, bg: '#120a08', ink: '#ffd36a', line: '#ffd36a' }); }
    K.cut(post, f, A.end, TOTAL, { inn: 'zoom', out: null }); if (card) { post.flash = Math.max(post.flash, 0.5 * hit(f, A.card, 4)); post.zoom *= 1 + 0.1 * hit(f, A.card, 6); post.split = 10 * hit(f, A.card, 6); } if (f > A.loop - 6) post.zoom *= 1 + 0.4 * prog(f, A.loop - 6, A.loop + 6) ** 2;
  }
}
window.renderFrame = async (f) => {
  const ctx = E.comp.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none'; ctx.fillStyle = '#120a08'; ctx.fillRect(0, 0, W, H);
  const post = { ...E.POST0, vig: 0.3, center: [0.5, 0.5], grain: 0.012, shift: [0, 0], blur: [0, 0] };
  await draw(ctx, f, post); E.finish(f, post);
};
window.grab = (q) => document.getElementById('out').toDataURL('image/jpeg', q);
window.renderCover = async () => { await window.renderFrame(0); return document.getElementById('out').toDataURL('image/png'); };
window.ready = true;
