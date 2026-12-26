// The cast of the talking films #19 and #20: Hammer Bot, the crowd, the land, the camera for an upright picture, the end card.
import * as E from '/render/engine.js';
import * as V from '/render/voxel.js';
import * as K from '/render/talk.js';

const { clamp, lerp, prog, ease, hash, hit } = E;
export const inOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
export const G = { g: '#4be05a', h: '#b6ffb0', d: '#1d8f35' }, Y = { y: '#ffc83d', h: '#fff0a8', d: '#b8780c', o: '#ff9a2e' };
await E.fonts();
export const bot = new V.Player(await V.skinOf('/assets/skins/bot.png'), { bot: true });
export const makeCrowd = (n, seed) => Array.from({ length: n }, (_, i) => new V.Player(V.person(i + seed)));
export const hammer = V.add(V.bigHammer());
export const coin = V.add(V.thing(['..yyyy..', '.yhhhhy.', 'yhhyyhyd', 'yhyyyyyd', 'yhyyyyyd', 'yhyyyydd', '.yyyydd.', '..dddd..'], Y, { size: 0.1, deep: 2, glow: 0.2 }));
export const check = V.add(V.thing(['.......hg', '......hgg', '.....hggd', 'h...hggd.', 'gg.hggd..', 'ggggggd..', '.ggggd...', '..ggd....', '...d.....'], G, { size: 0.12, deep: 2, glow: 0.35 }));
export function stage(S, land) {
  const talk = (f, who) => K.talking(S, f, who);
  /** The camera: further back, and the actors in the lower part of the picture (the words stand above them). */
  const C = (from, to, o = {}) => { const k = o.k ?? 1.32, up = o.up ?? 0.5; V.cam(from.map((v, i) => to[i] + (v - to[i]) * k + (i === 1 ? up * 0.4 : 0)), [to[0], to[1] + up, to[2]], o); };
  const base = (f, mood, o) => { V.begin(); land.visible = true; V.mood(mood, o); land.children.at(-1).position.x = Math.sin(f * 0.002) * 6; };
  /** The crowd in two rows does something: shout, jump, look, faint (k = how far fallen), beg, split (two sides), cheer. */
  function people(crowd, f, { z = -2.6, spread = 1.25, act = 'angry', x0 = 0, k = 0, gap = 0 } = {}) {
    const n = crowd.length;
    crowd.forEach((p, i) => {
      const row = i % 2, side = i < n / 2 ? -1 : 1, x = x0 + (i - (n - 1) / 2) * spread * 0.62 + (hash(i * 3.1) - 0.5) * 0.4 + side * gap, zz = z - row * 1.25 - hash(i * 7.3) * 0.5, t = f * 0.22 + i * 1.9, turn = -x * 5;
      if (act === 'angry') { const s = Math.sin(t); p.at(x, zz, { turn, y: Math.max(0, Math.sin(t * 1.3)) * 0.1 }).pose({ armR: [-140 + 24 * s, 0, -10], armL: [i % 3 ? -20 : -130 - 20 * s, 0, 12], head: [-6 + 5 * s, 6 * Math.sin(t * 0.6), 0], bend: 6 }).look('ok', 0.35 + 0.65 * Math.abs(Math.sin(t * 1.7))); }
      else if (act === 'beg') p.at(x, zz, { turn, y: -0.52 }).pose({ armR: [-88 + 6 * Math.sin(t * 2), 24, 0], armL: [-88 + 6 * Math.sin(t * 2), -24, 0], legR: [80, 0, 0], legL: [80, 0, 0], head: [-16, 6 * Math.sin(t), 0], bend: 6 }).look('ok', 0.4 + 0.6 * Math.abs(Math.sin(t * 1.5)));
      else if (act === 'jump') { const j = Math.max(0, Math.sin(t * 0.9)); p.at(x, zz, { turn, y: j * 0.75 }).pose({ armR: [-165, 0, -14 - 10 * j], armL: [-165, 0, 14 + 10 * j], legR: [14 * j, 0, 0], legL: [-14 * j, 0, 0], head: [-10, 0, 0] }).look('ok', 0.7); }
      else if (act === 'faint') { const e = clamp((k - hash(i * 4.7) * 0.35) / 0.65), d = ease.inCubic(e); p.at(x, zz - 0.8 * d, { turn, lean: -88 * d, y: 0.12 * d }).pose({ armR: [-20 - 130 * d, 0, -20 * d], armL: [-20 - 130 * d, 0, 20 * d], head: [-8 * d, 0, 0] }).look('ok', e < 1 ? 0.8 : 0); }
      else p.at(x, zz, { turn }).pose({ armR: [-6, 0, -3], armL: [-6, 0, 3], head: [-4 + 3 * Math.sin(t * 0.3), 8 * Math.sin(t * 0.17), 0] }).look('ok', 0);
    });
  }
  /** Hammer Bot talks: the hands go with the words. */
  function speak(f, { armR = null, armL = null, face = 'ok', head = [0, 0, 0], extra = {}, who = bot } = {}) {
    const t = talk(f, who === bot ? 'bot' : null), s = Math.sin(f * 0.17), q = Math.sin(f * 0.11 + 1);
    who.pose({ armR: armR ?? [-38 - 26 * t - 12 * s, 0, -16], armL: armL ?? [-24 - 20 * t + 14 * q, 0, 18], head: [head[0] - 3 + 5 * t * s, head[1] + 5 * q, head[2] + 2.5 * s], bend: 2 * t, legR: [3, 0, -2], legL: [-3, 0, 2], ...extra }).look(face, t, { f });
  }
  return { talk, C, base, people, speak };
}
export function bigTitle(ctx, rows, { a = 1, s = 1, y = 420, tint = '20,6,10', dark = 0.68 } = {}) {
  K.shade(ctx, dark, 900, 0.55, tint);
  rows.forEach(([t, size, fill, glow], i) => { E.type(ctx, t, 540, y, { size, fill: Array.isArray(fill) ? fill : K.FILL[fill], stroke: '#140808', lineWidth: size * 0.18, maxWidth: 840, skew: -0.1, alpha: a, scale: s, glow }); y += (rows[i + 1]?.[1] ?? 0) * 1.02 + 8; });
}
/** The end card's letters: the name, the address, a last line. */
export function endCard(ctx, f, at, last = 'pobierz za darmo') {
  E.slam(ctx, 'HAMMER', 540, 400, f, at, { size: 170, fill: ['#ffffff', '#ffffff', '#e8dcec'], stroke: '#140a06', lineWidth: 30, skew: -0.1, maxWidth: 800, rotFrom: -0.05 });
  E.slam(ctx, 'LAUNCHER', 540, 560, f, at + 8, { size: 170, fill: K.FILL.hot, stroke: '#140a06', lineWidth: 30, skew: -0.1, maxWidth: 800, rotFrom: 0.05, glow: 'rgba(255,130,30,.8)' });
  K.plate(ctx, 'hammerclient.com', 540, 700, f, at + 24, { size: 64 }); K.plate(ctx, last, 540, 812, f, at + 44, { size: 44, bg: '#120a08', ink: '#ffd36a', line: '#ffd36a' });
}
export function fireworks(f, f0, n = 7) { for (let i = 0; i < n; i++) V.burst(f - f0 - i * 34, (hash(i * 3.3) - 0.5) * 8, 4.6 + hash(i * 5.1) * 2.2, -5 - hash(i) * 3, [['#ffd36a', '#ff9a2e'], ['#ff5a8a', '#ffd0e0'], ['#6ad8ff', '#e0f8ff'], ['#8aff7a', '#eaffdf']][i % 4], { n: 80, power: 0.95, size: 0.17, seed: i, life: 58, up: 0.5, floor: -9 }); }
/** The page around a film: draw(ctx, f, post) → window.renderFrame & Co. */
export function run(draw, ink = '#120a08') {
  window.renderFrame = async (f) => {
    const ctx = E.comp.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none'; ctx.fillStyle = ink; ctx.fillRect(0, 0, E.W, E.H);
    const post = { ...E.POST0, vig: 0.34, bloom: 0.42, center: [0.5, 0.5], grain: 0.012, shift: [0, 0], blur: [0, 0] };
    await draw(ctx, f, post); E.finish(f, post);
  };
  window.grab = (q) => document.getElementById('out').toDataURL('image/jpeg', q);
  window.renderCover = async () => { await window.renderFrame(0); return document.getElementById('out').toDataURL('image/png'); };
  window.ready = true;
}
void lerp; void prog; void hit;
