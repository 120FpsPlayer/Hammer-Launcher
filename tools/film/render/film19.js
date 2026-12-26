// „KIEDY NON PREMIUM?!” – the timeline of TikTok #19: the crowd asks, Hammer Bot says no and why, then what is free. The clock:
// render/timeline19.json, written by gen_timelines.py. Block world of our own (voxel.js), no picture of the game.
import * as E from '/render/engine.js';
import * as V from '/render/voxel.js';
import * as K from '/render/talk.js';
import * as P from '/render/cast.js';

const { clamp, lerp, prog, ease, hash, hit } = E, { bot, hammer, coin, inOut } = P;
const T = await (await fetch('/render/timeline19.json')).json(), A = T.at, S = K.schedule(T.lines);
export const TOTAL = T.total;
const crowd = P.makeCrowd(13, 40), land = V.add(V.plain({ seed: 9 })), st = P.stage(S, land), { C, base, speak, talk } = st;
const people = (f, o) => st.people(crowd, f, o);
const round = (x, X, Y, w, h, r, c) => { x.fillStyle = c; x.beginPath(); x.roundRect(X, Y, w, h, r); x.fill(); };
// the letters NON PREMIUM as a wall of the world, to be hit; the shop's sign of the launcher that falls to pieces
const wall = V.board(3.7, 1.5, (x, w, h) => { round(x, 0, 0, w, h, 0, '#3a1212'); for (let i = 0; i < 60; i++) round(x, hash(i) * w, hash(i * 3) * h, 16, 16, 0, 'rgba(255,90,60,.09)'); x.fillStyle = '#ffd9cf'; x.textAlign = 'center'; x.font = '900 55px Montserrat'; x.fillText('NON PREMIUM', w / 2, h / 2 + 20); }, { glow: 0.5 });
const logo = V.board(3.4, 1.9, (x, w, h) => { round(x, 0, 0, w, h, 0, '#1b130d'); const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, 'rgba(255,150,50,.35)'); g.addColorStop(1, 'rgba(255,150,50,0)'); x.fillStyle = g; x.fillRect(0, 0, w, h); x.textAlign = 'center'; x.fillStyle = '#fff'; x.font = '900 62px Montserrat'; x.fillText('HAMMER', w / 2, 112); x.fillStyle = '#ff9f3a'; x.fillText('LAUNCHER', w / 2, 184); }, { glow: 0.6 });
const cube = V.add(V.blocks([[0, 0, 0, 'grass']]));
const ICON = [
  V.add(V.thing(['...yyyyyy...', '.yy......yy.', 'y...o......y', 'y....oo....y', 'y.....oo...y', 'y......o...y', '.y........y.'], { y: '#ffd36a', o: '#ff5a2e' }, { size: 0.12, deep: 2, glow: 0.12 })),       // a gauge: FPS
  V.add(V.thing(['bbb.bbb.bbb', 'bbb.bbb.bbb', 'bbb.bbb.bbb', '...........', 'bbb.ooo.bbb', 'bbb.ooo.bbb', 'bbb.ooo.bbb', '...........', 'bbb.bbb.bbb', 'bbb.bbb.bbb', 'bbb.bbb.bbb'], { b: '#7ad7ff', o: '#ff9f3a' }, { size: 0.1, deep: 2, glow: 0.1 })), // modules
  V.add(V.thing(['....hh....', '..hhgggd..', 'hhggggggdd', 'gggggggddd', 'bbggggddcc', 'bbbbddcccc', 'bbbbbccccc', 'bbbbbccccc', '..bbbcc...', '....b.....'], { h: '#a8f58a', g: '#6fbf4a', d: '#4f9a38', b: '#8a5f3c', c: '#6d4a2c' }, { size: 0.12, deep: 2, glow: 0.05 })),                                   // a block: the versions
  V.add(V.thing(['...rrrrrr...', '.rrr....rrr.', '.rwrr....rr.', 'rr.rrr....rr', 'rr..rrr...rr', 'rr...rrr..rr', 'rr....rrr.rr', '.rr....rrrr.', '.rrr....rrr.', '...rrrrrr...'], { r: '#ff4a34', w: '#ffb0a0' }, { size: 0.11, deep: 2, glow: 0.12 })),            // no adverts
];
const fakes = Array.from({ length: 4 }, () => null); const grey = await V.skinOf('/assets/skins/bot.png'); { const x = grey.getContext('2d'); const d = x.getImageData(0, 0, 64, 64); for (let i = 0; i < d.data.length; i += 4) { const g = 0.3 * d.data[i] + 0.55 * d.data[i + 1] + 0.15 * d.data[i + 2]; d.data[i] = g * 0.8; d.data[i + 1] = g * 0.85; d.data[i + 2] = g * 0.95; } x.putImageData(d, 0, 0); }
for (let i = 0; i < 4; i++) fakes[i] = new V.Player(grey, { bot: true });

async function cover3d(ctx, f) {
  base(f, 'day'); people(130 + f, { z: -1.9, spread: 1.2 });
  bot.at(0, 0.5, { turn: 3 }).pose({ armR: [-172, 26, 22], armL: [-172, -26, -22], head: [8, -4, 5], legR: [5, 0, -5], legL: [-5, 0, 5], bend: 5 }).look('closed', 0, { f });
  C([0.3, 1.25, 4.2], [0, 1.4, 0], { fov: 46, roll: 3, k: 1.25, up: 0.42 }); V.render(ctx);
}
const TITLE = [['KIEDY', 150, 'white'], ['NON PREMIUM?!', 190, 'red', 'rgba(255,50,30,.9)']];
const cap = { y: 600, size: 106 };

async function draw(ctx, f, post) {
  if (f < A.cover) { await cover3d(ctx, f); P.bigTitle(ctx, TITLE, { tint: '16,10,34' }); K.comment(ctx, 'bez premki nie gram', 330, 1400, 999, 0, { rot: -0.07, scale: 0.8, seed: 1, dark: false }); K.comment(ctx, 'pliska', 700, 1530, 999, 0, { rot: 0.06, scale: 0.8, seed: 2, dark: false }); return; }
  if (f < A.ok) {                                                    // the crowd asks, shouts, begs
    const k = f < A.bez ? 0 : f < A.plis ? 1 : 2, f0 = [A.cover, A.bez, A.plis][k], g = f - f0;
    base(f, 'day'); people(f, { act: k === 2 ? 'beg' : 'angry', z: -1.4 }); if (k === 2) bot.at(0, 1.5, { turn: 180 }).pose({ armR: [6, 0, -5], armL: [6, 0, 5], head: [0, 26 * Math.sin(f * 0.25), 0] }).look('sad', 0, { f });
    const c = [[[0.6, 1.6, 4.4 - g * 0.02], [0, 1.4, -1.5]], [[-1.4, 1.1, 2.4 - g * 0.01], [0.4, 1.6, -1.8]], [[0.5, 2.3, 5.4], [0, 1.0, -1]]][k]; C(c[0], c[1], { fov: [46, 46, 44][k], roll: [-3, 5, 0][k], shake: k < 2 ? 0.08 : 0, f, k: 1.2 });
    V.render(ctx); K.shade(ctx, 0.45, 820, 0.3);
    K.comment(ctx, 'kiedy non premium??', 520, 270, f, A.cover + 2, { rot: -0.05, dark: false, out: A.bez + 2 }); K.comment(ctx, 'bez premki nie gram', 560, 270, f, A.bez + 2, { rot: 0.04, dark: false, seed: 2, out: A.plis }); K.comment(ctx, 'pliska', 540, 270, f, A.plis + 1, { rot: -0.03, dark: false, seed: 3, out: A.ok - 8 });
    K.caption(ctx, S, f, { ...cap, y: 580, size: 132 }); post.split = 8 * hit(f, f0, 6); post.flash = 0.3 * hit(f, f0, 3); post.zoom = 1 + 0.08 * hit(f, f0, 6); if (k === 2) K.cut(post, f, A.cover, A.ok, { inn: null, out: 'zoom' });
  } else if (f < A.nie) {                                            // „OK. SŁUCHAJCIE.”
    const g = f - A.ok, w = 1 - ease.outCubic(prog(f, A.ok, A.ok + 34)); base(f, 'day'); people(f, { act: 'look', z: -3.0 });
    bot.at(0.1, 0.8 - 2.4 * w, { turn: 4 }); if (w > 0.02) bot.walk(f * 0.4, 1).look('ok', talk(f), { f }); else speak(f, { armR: [-128 + 8 * Math.sin(f * 0.2), 0, -14] });
    C([0.5, 1.5, 4.6 - g * 0.008], [0, 1.45, 0], { fov: 44, roll: -2 }); V.render(ctx); K.shade(ctx, 0.4, 760, 0.3); K.caption(ctx, S, f, { ...cap, y: 480, size: 128 }); K.cut(post, f, A.ok, A.nie, { inn: 'flash', out: 'whip' });
  } else if (f < A.why) {                                            // no.
    const aft = f >= A.bum, sw = ease.inCubic(prog(f, A.bum - 9, A.bum)), up = ease.outCubic(prog(f, A.nie + 6, A.bum - 10)); base(f, aft ? 'red' : 'day');
    if (!aft) V.put(wall, -0.24, 1.0, -0.9, { s: 0.58 * ease.outBack(prog(f, A.nie + 2, A.nie + 16), 1.5) }); V.burst(f - A.bum, 0, 1.0, -0.8, ['#ff5a4a', '#7a2020', '#ffd9cf', '#3a1212'], { n: 190, power: 1.5, size: 0.24, life: 90 });
    people(f, { act: aft ? 'faint' : 'look', k: prog(f, A.bum + 6, A.bum + 46), z: -3.2 });
    const back = ease.outCubic(prog(f, A.bum + 8, A.bum + 24)); bot.at(1.12 * (1 - back), 0.4 + 0.5 * back, { turn: lerp(214, 0, back) }); if (back < 0.4) bot.pose({ armR: [lerp(lerp(-20, -170, up), -46, sw), 0, -8], armL: [-24, 0, 14], bend: -8 + 32 * sw }).look('no', talk(f), { f }); else speak(f, { face: 'no', armR: [-60, -46, 0], armL: [-60, 46, 0], head: [2, 12 * Math.sin(f * 0.35), 0] });
    if (back < 0.4) V.put(hammer, lerp(1.22, 0.2, sw), lerp(2.7, 1.3, sw), lerp(0.7, -0.5, sw), { rz: lerp(-20, 88, sw), ry: 34, s: 1.0 });
    C([0.5 * (1 - back), 1.55, 4.8 - 0.9 * back], [0.3 * (1 - back), 1.35, -0.3], { fov: 48, roll: -3 * (1 - back), shake: 0.5 * hit(f, A.bum, 9), f }); V.render(ctx); K.shade(ctx, 0.5, 820, 0.35); K.caption(ctx, S, f, { ...cap, y: 520, size: aft ? 160 : 118 });
    K.cut(post, f, A.nie, A.why, { inn: 'whip', out: 'whip' }); post.flash = Math.max(post.flash, 0.7 * hit(f, A.bum, 3)); post.flashColor = '#ffb0a0'; post.split += 20 * hit(f, A.bum, 6); post.zoom *= 1 + 0.12 * hit(f, A.bum, 6);
  } else if (f < A.gone) {                                           // why: the game costs, and whose rules these are
    const two = f >= A.rules; base(f, 'sunset'); bot.at(-0.72, 0.4, { turn: 18 }); speak(f, { armL: [-84 - 6 * Math.sin(f * 0.1), 30, 8] });
    const s1 = ease.outBack(prog(f, A.why + 4, A.why + 18), 1.5); V.put(cube, 0.95, 1.25 + 0.08 * Math.sin(f * 0.07), 0, { ry: f * 1.5, rx: 12, s: 0.95 * s1 }); for (let i = 0; i < 1; i++) V.put(coin, 0.95 + 1.0 * Math.cos(f * 0.09), 1.35 + 0.18 * Math.sin(f * 0.12), 0.95 * Math.sin(f * 0.09), { ry: f * 5, s: 0.6 * s1 });
    if (two) people(f, { act: 'look', z: -3.4 }); C([0.3, 1.5, 4.9 - (f - A.why) * 0.003], [0.12, 1.35, 0], { fov: 45, roll: two ? 2 : -2 }); V.render(ctx); K.shade(ctx, 0.45, 800, 0.35); K.caption(ctx, S, f, { ...cap, size: 104, y: 500 });
    K.cut(post, f, A.why, A.gone, { inn: 'whip', out: 'whip', dir: -1 }); post.zoom *= 1 + 0.1 * hit(f, A.rules, 5); post.split += 6 * hit(f, A.rules, 5);
  } else if (f < A.ale) {                                            // break them and there is no launcher
    const d0 = A.dust + 42, d = prog(f, d0, d0 + 26); base(f, 'night'); V.lamp.position.set(0, 2, 1.2); V.lamp.intensity = 16 * (1 - d) + 2;
    if (d < 1) V.put(logo, 0.22 + 0.05 * Math.sin(f * 1.7) * (f > A.dust), 2.1 + 0.04 * Math.sin(f * 0.07), -1.1, { rz: f > A.dust ? 2.5 * Math.sin(f * 0.9) : 0, s: 0.82 * (1 - d * 0.6) }); V.burst(f - d0, 0, 2.05, -1, ['#ff9f3a', '#1b130d', '#ffd36a', '#4b3d31'], { n: 240, power: 1.05, size: 0.2, life: 88 }); V.burst(f - d0 - 8, 0.4, 2.3, -1, ['#ff9f3a', '#2b211a'], { n: 120, power: 0.8, size: 0.14, seed: 4, life: 80 });
    bot.at(-1.05, 0.7, { turn: 152 }); bot.pose({ armR: [d > 0 ? -150 : -10, 0, -10], armL: [d > 0 ? -150 : -10, 0, 10], head: [-14, 6 * Math.sin(f * 0.1), 0] }).look('shock', talk(f), { f });
    C([0.7, 1.35, 4.9], [0, 1.6, -0.5], { fov: 46, roll: 2, shake: 0.18 * (f > A.dust) + 0.3 * hit(f, d0, 10), f }); V.render(ctx); K.shade(ctx, 0.5, 820, 0.4); K.caption(ctx, S, f, { ...cap, y: 480, size: 108 }); K.cut(post, f, A.gone, A.ale, { inn: 'whip', out: 'zoom' }); post.flash = Math.max(post.flash, 0.4 * hit(f, d0, 3)); post.split += 14 * hit(f, d0, 6); post.bloom = 0.6;
  } else if (f < A.fake) {                                           // but – what is free
    const list = f >= A.l1, k = !list ? -1 : f < A.l2 ? 0 : f < A.l3 ? 1 : f < A.l4 ? 2 : 3, f0 = list ? [A.l1, A.l2, A.l3, A.l4][k] : A.ale, g = f - f0; base(f, list ? ['day', 'sunset', 'day', 'sunset'][k] : 'day'); people(f, { act: list ? 'jump' : 'look', z: -3.0 });
    bot.at(0, 0.5, { turn: list ? [14, -14, 14, -14][k] : 4, y: list ? 0.3 * Math.sin(Math.PI * prog(f, f0, f0 + 16)) : 0 }); speak(f, { face: list ? 'happy' : f >= A.free ? 'wink' : 'ok', ...(list ? { armR: [-160, 0, -16], armL: [-160, 0, 16] } : {}) });
    if (list) { V.put(ICON[k], 0, 2.82 + 0.07 * Math.sin(f * 0.14), 0.45, { ry: 24 * Math.sin(g * 0.12), rz: 4 * Math.sin(g * 0.2), s: 0.92 * ease.outBack(prog(f, f0, f0 + 9), 2.2) }); V.burst(g, 0, 2.9, 0.2, [['#ffd36a', '#ff5a2e'], ['#7ad7ff', '#ff9f3a'], ['#6fbf4a', '#8a5f3c'], ['#ff4a34', '#ffb0a0']][k], { n: 70, power: 1, size: 0.13, seed: k, life: 40, floor: -9 }); V.lamp.position.set(0, 2.9, 2.2); V.lamp.intensity = 3; }
    C(list ? [[0.9, -0.9, 0.9, -0.9][k], 1.4, 4.7 - g * 0.012] : [0.4, 1.5, 4.4], list ? [0, 1.75, 0] : [0, 1.45, 0], { fov: 47, roll: list ? [3, -3, 3, -3][k] : 0, up: list ? 0.62 : 0.5 }); V.render(ctx); K.shade(ctx, 0.42, 800, 0.32);
    K.caption(ctx, S, f, { ...cap, y: list ? 440 : 480, size: list ? 112 : 112, width: 900 }); if (list) K.plate(ctx, 'ZA DARMO', 540, 268, f, A.l1, { size: 54, bg: '#2fbf4a', ink: '#062a0c' });
    K.cut(post, f, A.ale, A.fake, { inn: 'flash', out: 'whip' }); if (list) { post.flash = Math.max(post.flash, 0.3 * hit(f, f0, 2.5)); post.split += 8 * hit(f, f0, 5); post.zoom *= 1 + 0.09 * hit(f, f0, 5); }
  } else if (f < A.end) {                                            // look-alikes: only one is real
    const real = prog(f, A.real, A.real + 16), e = ease.outCubic(real); base(f, 'night'); V.lamp.color.set('#ffb35a'); V.lamp.position.set(0, 3.4, 1.4); V.lamp.intensity = 46 * e;
    fakes.forEach((p, i) => { const x = [-1.5, -0.75, 0.75, 1.5][i], fall = f >= A.dont ? ease.inCubic(prog(f, A.real - 6 + i * 3, A.real + 22 + i * 3)) : 0; p.at(x * (1 + 0.1 * e), -0.3 - (i % 3 ? 0.5 : 0), { turn: -x * 6, lean: -88 * fall, y: 0.1 * fall }).pose({ armR: [-92 * (1 - fall) - 60 * fall, 8, 0], armL: [-92 * (1 - fall) - 60 * fall, -8, 0], head: [10 * Math.sin(f * 0.07 + i), 0, 8 * Math.sin(f * 0.09 + i * 2)] }).look(fall > 0.2 ? 'dead' : 'no', 0, { f }); });
    bot.at(0, lerp(-1.4, 0.9, e), { turn: 0 }); if (e > 0) speak(f, { face: 'happy', armR: [-26, 0, -30], armL: [-26, 0, 30], head: [-4, 0, 0] }); else bot.pose({ armR: [-92, 8, 0], armL: [-92, -8, 0] }).look('no', 0, { f });
    C([0.5 * Math.sin(f * 0.012), 1.5, 5.2 - e * 0.7], [0, 1.4, 0], { fov: 46, roll: f < A.real ? -4 : 0, shake: 0.12 * hit(f, A.dont, 8), f }); V.render(ctx); V.lamp.color.set('#ff9a3a'); K.shade(ctx, 0.5, 820, 0.4); K.caption(ctx, S, f, { ...cap, y: 480, size: f < A.real ? 134 : 108 });
    K.plate(ctx, 'hammerclient.com', 540, 760, f, A.real + 34, { size: 62 }); K.cut(post, f, A.fake, A.end, { inn: 'whip', out: 'zoom' }); post.flash = Math.max(post.flash, 0.35 * hit(f, A.dont, 3)); post.flashColor = '#ff8a70'; post.split += 10 * hit(f, A.dont, 6); post.bloom = 0.6;
  } else {                                                          // two camps, then the end card
    const card = f >= A.card; if (f >= A.loop + 6) { await cover3d(ctx, f - TOTAL); P.bigTitle(ctx, TITLE, { tint: '16,10,34', a: ease.outCubic(prog(f, A.loop + 6, TOTAL - 1)), s: lerp(1.25, 1, ease.outExpo(prog(f, A.loop, TOTAL - 1))) }); post.flash = 0.7 * hit(f, A.loop + 6, 3); return; }
    base(f, card ? 'sunset' : 'day'); const j = Math.max(0, Math.sin(f * 0.2)), gap = card ? 0 : 0.55 * ease.outBack(prog(f, A.vs - 6, A.vs + 14), 1.4); people(f, { act: 'jump', z: -2.4, spread: 1.15, gap });
    if (card) { bot.at(0, 0.5, { y: 0.45 * j }).pose({ armR: [-170, 0, -16], armL: [-150, 0, 26 + 16 * Math.sin(f * 0.4)], head: [-6, 0, 0], legR: [12 * j, 0, -4], legL: [-12 * j, 0, 4] }).look('happy', 0, { f }); V.put(hammer, -0.42, 2.72 + 0.45 * j, 0.5, { rz: 14 + 6 * Math.sin(f * 0.2), ry: 14, s: 0.95 }); P.fireworks(f, A.card - 20); }
    else { bot.at(0, 0.6, { turn: 0 }); speak(f, { face: f >= A.vs ? 'happy' : 'ok', armR: f >= A.vs ? [-96, 74, 0] : [-92, -14, 0], armL: f >= A.vs ? [-96, -74, 0] : null }); }
    C(card ? [0.2 + Math.sin((f - A.card) * 0.01), 1.35, 5.8] : [0.2, 1.6, 4.7], card ? [0, 2.25, 0] : [0, 1.45, 0], { fov: card ? 52 : 46, k: card ? 1 : 1.32, up: card ? 0 : 0.5 }); V.render(ctx); K.shade(ctx, card ? 0.6 : 0.4, 900, card ? 0.55 : 0.3);
    if (!card) K.caption(ctx, S, f, { ...cap, y: 480, size: 126 }); else P.endCard(ctx, f, A.card); K.cut(post, f, A.end, TOTAL, { inn: 'zoom', out: null });
    if (card) { post.flash = Math.max(post.flash, 0.5 * hit(f, A.card, 4)); post.zoom *= 1 + 0.1 * hit(f, A.card, 6); post.split = 10 * hit(f, A.card, 6); } if (f > A.loop - 6) post.zoom *= 1 + 0.4 * prog(f, A.loop - 6, A.loop + 6) ** 2;
  }
}
void clamp; void inOut;
P.run(draw);
