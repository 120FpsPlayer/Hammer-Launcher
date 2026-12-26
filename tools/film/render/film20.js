// „WŁASNY SERWER. ZA DARMO.” – the timeline of TikTok #20 („Mój serwer”). The clock: render/timeline20.json (gen_timelines.py). The
// screens are the launcher's own page (rec-launcher20.js) with made-up players and our example address; the rest is our block world.
import * as E from '/render/engine.js';
import * as V from '/render/voxel.js';
import * as K from '/render/talk.js';
import * as P from '/render/cast.js';

const { clamp, lerp, prog, ease, hash, hit } = E, { bot, hammer, coin, check, inOut } = P;
const T = await (await fetch('/render/timeline20.json')).json(), A = T.at, S = K.schedule(T.lines);
export const TOTAL = T.total;
const crowd = P.makeCrowd(9, 70), pal = new V.Player(V.person(91)), land = V.add(V.plain({ seed: 13 })), st = P.stage(S, land), { C, base, speak, talk } = st;
const people = (f, o) => st.people(crowd, f, o);
const round = (x, X, Y, w, h, r, c) => { x.fillStyle = c; x.beginPath(); x.roundRect(X, Y, w, h, r); x.fill(); };
// the server: a tower of racks with a golden top; a gate of gold and a light in it, the address over it
const tower = V.add(V.blocks((() => { const l = []; for (let y = 0; y < 3; y++) for (let x = 0; x < 2; x++) l.push([x - 0.5, y + 0.5, 0, 'rack']); for (let x = 0; x < 2; x++) l.push([x - 0.5, 3.35, 0, 'gold']); return l; })()));
const gate = V.add(V.blocks((() => { const l = []; for (let y = 0; y < 5; y++) for (const x of [-2, 2]) l.push([x, y + 0.5, 0, y === 4 ? 'lamp' : 'obsidian']); for (let x = -1; x <= 1; x++) l.push([x, 4.5, 0, 'gold']); return l; })()));
const portal = V.board(3, 4, () => {}, { glow: 0.3, res: 48, back: '#1a0a2e' });
const drawPortal = (f) => portal.redraw((x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#ffb35a'); g.addColorStop(0.5, '#ff7a1c'); g.addColorStop(1, '#7a2fd0'); x.fillStyle = g; x.fillRect(0, 0, w, h); for (let i = 0; i < 90; i++) { const a = hash(i) * 6.28 + f * 0.02 * (1 + hash(i * 3)), r = ((hash(i * 7) * 100 + f * 0.5) % 100) / 100, s = 6 + 8 * hash(i * 5); x.fillStyle = ['rgba(255,240,190,.7)', 'rgba(255,190,90,.6)', 'rgba(190,110,255,.5)'][i % 3]; x.fillRect(Math.round((w / 2 + Math.cos(a) * (1 - r) * w * 0.7) / 8) * 8, Math.round((h / 2 + Math.sin(a) * (1 - r) * h * 0.65) / 8) * 8, s, s); } });
const sign = V.board(4.7, 0.95, (x, w, h) => { round(x, 0, 0, w, h, 0, '#17110c'); round(x, 8, 8, w - 16, h - 16, 14, '#2c2016'); x.textAlign = 'center'; x.fillStyle = '#ffd36a'; x.font = '900 31px Montserrat'; x.fillText('moj-survival.hammerclient.com', w / 2, h / 2 + 14); }, { glow: 0.7 });
const win = E.makeWindow();
const PLACE = await (await fetch('/takes/launcher20/places.json')).json();
/** The launcher's window, close to a place of the picture (u, v = its middle, zoom = how close). */
async function screen(ctx, name, f, { u, v, zoom, e = 1, y = 960, glow = '#ff8a2a' }) {
  const im = await E.img(`/takes/launcher20/${name}.png`), w = 980, h = 900, cw = clamp(1 / zoom, 0.2, 1), ch = Math.min(1, (cw * im.width * h) / w / im.height), x0 = clamp(u - cw / 2, 0, 1 - cw), y0 = clamp(v - ch / 2, 0, 1 - ch);
  E.hideAll3d(); win.set(im, { w, h, pos: E.px(540, y + (1 - e) * 1300, 0), rot: [lerp(28, 4, e) + 0.8 * Math.sin(f * 0.05), lerp(-24, -5, e) + 1.4 * Math.sin(f * 0.037), lerp(7, 0, e)], radius: 30, crop: [x0, y0, cw, ch], glowColor: glow, glowAlpha: 0.65, bright: 1.12, sweep: lerp(-0.4, 1.6, prog(f % 90, 0, 60)) }); E.draw3d(ctx);
  return (a, b) => [50 + ((a - x0) / cw) * w, y - h / 2 + ((b - y0) / ch) * h];
}
function pointer(ctx, x, y, f, click) {
  const g = f - click, k = 1 - 0.22 * Math.max(0, 1 - Math.abs(g) / 6); ctx.save();
  if (g >= 0 && g < 24) { ctx.strokeStyle = '#ffd36a'; for (const d of [0, 5]) { const q = clamp((g - d) / 18); if (g < d) continue; ctx.globalAlpha = 1 - q; ctx.lineWidth = 16 * (1 - q) + 2; ctx.beginPath(); ctx.arc(x, y, 24 + 250 * ease.outCubic(q), 0, 7); ctx.stroke(); } ctx.globalAlpha = 1; }
  ctx.translate(x, y); ctx.scale(2.5 * k, 2.5 * k); ctx.fillStyle = '#fff'; ctx.strokeStyle = '#120a08'; ctx.lineWidth = 3; ctx.lineJoin = 'round'; ctx.beginPath(); [[0, 0], [0, 26], [6, 20.5], [10.5, 30], [15, 28], [10.6, 18.6], [18.6, 18]].forEach(([a, b], i) => (i ? ctx.lineTo(a, b) : ctx.moveTo(a, b))); ctx.closePath(); ctx.stroke(); ctx.fill(); ctx.restore();
}
async function backdrop(ctx, f, mood) { base(f, mood); V.put(tower, -0.9, 0, -3); people(f, { act: 'look', z: -3.6 }); C([0.4, 1.8, 5], [0, 1.6, -1], { fov: 46 }); V.render(ctx); ctx.save(); ctx.filter = 'blur(16px) brightness(.55) saturate(1.2)'; ctx.drawImage(ctx.canvas, -40, -40, E.W + 80, E.H + 80); ctx.restore(); }

async function cover3d(ctx, f) {
  base(f, 'sunset'); V.put(tower, 0.98, 0, -0.6, { ry: -16, s: 0.74 }); V.lamp.position.set(0.9, 2, 1.4); V.lamp.intensity = 12; st.people(crowd, 90 + f, { act: 'jump', z: -2.7, spread: 1.3 });
  bot.at(-0.5, 0.6, { turn: 10 }).pose({ armR: [-26, 0, -34], armL: [-94, 40, 0], head: [-3, 10, 4], legR: [4, 0, -5], legL: [-4, 0, 5] }).look('happy', 0, { f });
  C([0.15, 1.3, 4.5], [0.1, 1.45, 0], { fov: 46, roll: -3, k: 1.25, up: 0.46 }); V.render(ctx);
}
const TITLE = [['WŁASNY SERWER', 170, 'white'], ['ZA DARMO', 200, 'hot', 'rgba(255,130,30,.9)']], cap = { y: 600, size: 108 };

async function draw(ctx, f, post) {
  if (f < A.cover) { await cover3d(ctx, f); P.bigTitle(ctx, TITLE); return; }
  if (f < A.no) {                                                    // „ZAGRAMY RAZEM?” – but a server costs
    const k = f < A.jasne ? 0 : f < A.cost ? 1 : 2; base(f, k === 2 ? 'red' : 'day'); const d = 1 - ease.outCubic(prog(f, A.cover, A.cover + 26));
    pal.at(1.0 + 2.2 * d, 0.4, { turn: -48 }); const t = talk(f, 'friend'); if (d > 0.03) pal.walk(f * 0.45, 1); else pal.pose({ armR: [-30 - 50 * t, 0, -8], armL: [k ? -8 : -70 - 30 * t, 0, 8], head: [-3 + 4 * t, 0, k === 2 ? 8 : 0] }); pal.look('ok', t);
    bot.at(-0.9, 0.4, { turn: 46 }); speak(f, { face: k === 0 ? 'ok' : k === 1 ? 'happy' : f > A.cost + 34 ? 'sad' : 'shock', head: [k === 2 ? 14 : 0, 0, 0], ...(k === 2 ? { armR: [-70, 0, -30], armL: [-70, 0, 30] } : {}) });
    if (k === 2) for (let i = 0; i < 1; i++) { const q = prog(f, A.cost + 6, A.cost + 60); V.put(coin, -0.1 + 0.6 * q, 1.7 + 3.4 * ease.inCubic(q) + 0.1 * Math.sin(f * 0.3), 0.5, { ry: f * 11, s: 1.1 * ease.outBack(prog(f, A.cost, A.cost + 10), 2) }); }
    if (k === 2) for (let i = 0; i < 4; i++) V.burst(f - A.cost - 14 - i * 9, -0.2 + 0.4 * i - 0.4, 1.4, 0.4, ['#ffc83d', '#fff0a8', '#b8780c'], { n: 16, power: 0.9, up: 1.7, size: 0.13, seed: i * 3, life: 46 });
    C(k === 2 ? [-0.2, 1.3, 4.4] : [0.3, 1.5, 5.0], [0, 1.45, 0], { fov: 45, roll: k === 2 ? 4 : -2, shake: 0.12 * (k === 2), f }); V.render(ctx); K.shade(ctx, 0.42, 800, 0.32); K.caption(ctx, S, f, { ...cap, y: 480, size: 116 });
    K.cut(post, f, A.cover, A.no, { inn: 'flash', out: 'zoom' }); post.zoom *= 1 + 0.08 * hit(f, A.jasne, 5) + 0.12 * hit(f, A.cost, 6); post.split += 10 * hit(f, A.cost, 6);
  } else if (f < A.ui) {                                             // „JUŻ NIE.” – the hammer, and the tower grows
    const s = A.no + 16, up = ease.outCubic(prog(f, A.no, s - 8)), dn = ease.inCubic(prog(f, s - 8, s)), gr = ease.outBack(prog(f, s + 2, s + 20), 1.3); base(f, f < s ? 'red' : 'day');
    bot.at(-0.62, 0.5, { turn: 30, y: f < s ? 0.5 * Math.sin(Math.PI * prog(f, s - 14, s)) : 0 }); if (f < s + 12) bot.pose({ armR: [lerp(lerp(-20, -178, up), -58, dn), 0, -8], armL: [lerp(lerp(-20, -178, up), -58, dn), 0, 8], bend: lerp(-8 * up, 28, dn) }).look('no', talk(f), { f }); else speak(f, { face: 'happy', armL: [-120, 20, 0] });
    if (f < s + 12) V.put(hammer, lerp(-0.6, 0.35, dn), lerp(lerp(1.3, 2.8, up), 0.45, dn), lerp(0.8, 1.0, dn), { rz: lerp(24, -92, dn), ry: 24, s: 1.05 }); if (f >= s) V.put(tower, 0.92, -3.6 * (1 - gr), -0.5, { ry: -14, s: 0.72 });
    V.burst(f - s, 0.8, 0.1, 0.2, ['#6fbf4a', '#8a5f3c', '#ffb347'], { n: 150, power: 1.4, size: 0.22, life: 70 }); V.lamp.position.set(0.9, 2, 1.6); V.lamp.intensity = 40 * hit(f, s, 9) + 6 * gr;
    C([0.4, 1.3, 4.9], [0.1, 1.45, 0], { fov: 47, roll: 3 * (1 - gr), shake: 0.5 * hit(f, s, 9), f }); V.render(ctx); K.shade(ctx, 0.4, 780, 0.3); K.caption(ctx, S, f, { ...cap, y: 480, size: 170 }); K.cut(post, f, A.no, A.ui, { inn: 'smash', out: 'whip' }); post.flash = Math.max(post.flash, 0.6 * hit(f, s, 3)); post.split += 18 * hit(f, s, 6);
  } else if (f < A.addr) {                                           // the launcher's real page
    const two = f >= A.make, three = f >= A.pick, four = f >= A.run; await backdrop(ctx, f, four ? 'day' : 'sunset'); const e = ease.outExpo(prog(f, A.ui, A.ui + 18));
    if (!three) { const q = inOut(prog(f, A.make - 14, A.make + 12)), P0 = [0.1, 0.235], P1 = PLACE.create, at = await screen(ctx, '1-pusto', f, { u: lerp(0.16, P1[0], q), v: lerp(0.25, P1[1] - 0.05, q), zoom: lerp(2.5, 1.9, q), e }); const c1 = A.make - 16, c2 = A.pick - 14, m = inOut(prog(f, c1 + 6, c2 - 8)), [x, y] = at(lerp(lerp(0.3, P0[0], inOut(prog(f, A.ui + 14, c1 - 4))), P1[0], m), lerp(lerp(0.5, P0[1], inOut(prog(f, A.ui + 14, c1 - 4))), P1[1], m)); if (e > 0.9) pointer(ctx, x, y + 8, f, f < c1 + 30 ? c1 : c2); post.zoom *= 1 + 0.06 * hit(f, c1, 5) + 0.08 * hit(f, c2, 5); }
    else if (!four) { const W3 = S.find((l) => l.f === A.pick).words, k = f < W3[1].f0 ? 0 : f < W3[2].f0 + 8 ? 1 : 2, X = [0.265, 0.5, 0.735], prev = X[Math.max(0, k - 1)], u = lerp(prev, X[k], inOut(prog(f, W3[Math.min(3, k === 2 ? 2 : k)].f0, W3[Math.min(3, k === 2 ? 2 : k)].f0 + 14))); const at = await screen(ctx, '2-nowy', f, { u: 0.5, v: 0.36, zoom: lerp(1.5, 1.36, prog(f, A.pick, A.run)) }), [x, y] = at(k ? u : X[0], 0.31), q = Math.max(0, 1 - Math.abs(prog(f, W3[k].f0, W3[k].f0 + 14) - 0.5) * 2); ctx.save(); ctx.strokeStyle = '#ffd36a'; ctx.lineWidth = 9; ctx.shadowColor = '#ff9a2e'; ctx.shadowBlur = 34; const [ax, ay] = at((k ? u : X[0]) - 0.115, 0.162), [bx, by] = at((k ? u : X[0]) + 0.115, 0.386); E.roundRect(ctx, ax, ay, bx - ax, by - ay, 26); ctx.stroke(); ctx.restore(); pointer(ctx, x + 40, y + 40, f, W3[k].f0 + 14); void q; post.zoom *= 1 + 0.12 * hit(f, A.pick, 6); post.split += 6 * hit(f, A.pick, 5); }
    else { await screen(ctx, '3-dziala', f, { u: 0.42, v: 0.26, zoom: lerp(1.9, 2.15, prog(f, A.run, A.addr)) }); K.plate(ctx, '● DZIAŁA', 540, 1330, f, A.run + 20, { size: 74, bg: '#2fbf4a', ink: '#062a0c' }); post.zoom *= 1 + 0.12 * hit(f, A.run, 6); post.flash = 0.35 * hit(f, A.run, 3); post.flashColor = '#b6ffb0'; }
    K.shade(ctx, 0.62, 640, 0.35); K.caption(ctx, S, f, { ...cap, y: 330, size: 100, width: 880 }); K.cut(post, f, A.ui, A.addr, { inn: 'whip', out: 'whip' }); post.bloom = 0.35;
  } else if (f < A.true) {                                           // the address over the gate; the friends come through
    const j = f >= A.join, inn = f >= A.inside; base(f, j ? 'sunset' : 'night'); drawPortal(f); const s = ease.outBack(prog(f, A.addr + 4, A.addr + 20), 1.3); V.put(gate, 0.15, 0, -3.0, { s: 0.74 * s }); if (s > 0.5) V.put(portal, 0.15, 1.48, -3.02, { s: 0.74 * s }); V.put(sign, 0.15, 4.12 + 0.03 * Math.sin(f * 0.07), -2.6, { s: 0.72 * ease.outBack(prog(f, A.addr + 22, A.addr + 36), 1.7) }); V.lamp.color.set('#ff9a4a'); V.lamp.position.set(0, 1.8, -1.2); V.lamp.intensity = 7 * s;
    bot.at(-1.0, 0.7, { turn: j ? 24 : 28 }); speak(f, { face: 'happy', armL: j ? [-70, 20, 0] : [-128, 26, 0] });
    if (inn) [...crowd.slice(0, 5), pal].forEach((p, i) => { const q = prog(f, A.inside - 4 + i * 11, A.inside + 34 + i * 11), x = [0.1, 0.75, -0.25, 1.15, 0.45, 0.95][i], z = [1.2, 0.5, -0.3, -0.2, -0.7, 0.9][i]; if (q <= 0) return; p.at(lerp(0, x, q), lerp(-2.9, z, ease.outCubic(q)), { turn: lerp(0, -x * 8, q), y: q >= 1 ? 0.45 * Math.max(0, Math.sin(f * 0.24 + i)) : 0 }); if (q < 1) p.walk(f * 0.5 + i, 1).look('ok', 0.6); else p.pose({ armR: [-165, 0, -14], armL: [-165, 0, 14] }).look('ok', 0.7); V.burst(f - (A.inside - 4 + i * 11), 0.1, 1.5, -2.7, ['#ffd36a', '#c06aff', '#ff9a2e'], { n: 26, power: 0.7, size: 0.1, seed: i, life: 34 }); });
    C(j ? [0.3, 1.5, 5.0] : [0.5 - (f - A.addr) * 0.004, 1.5, 4.9], [0, 1.7, -0.6], { fov: 48, roll: j ? 2 : -2, up: 0.7, k: 1.4 }); V.render(ctx); V.lamp.color.set('#ff9a3a'); K.shade(ctx, 0.5, 700, 0.35); K.caption(ctx, S, f, { ...cap, y: 350, size: 104 });
    K.cut(post, f, A.addr, A.true, { inn: 'whip', out: 'zoom', dir: -1 }); post.zoom *= 1 + 0.1 * hit(f, A.join, 6) + 0.08 * hit(f, A.inside, 5); post.flash = Math.max(post.flash, 0.3 * hit(f, A.inside, 3)); post.bloom = 0.6;
  } else if (f < A.end) {                                            // where it runs, and what it costs
    const two = f >= A.zero; base(f, 'day'); V.put(tower, 0.95, 0, -0.5, { ry: -14, s: 0.72 }); V.lamp.position.set(0.9, 1.6, 1.2); V.lamp.intensity = 5; bot.at(-0.62, 0.5, { turn: 20 }); speak(f, { face: two ? 'wink' : 'ok', armL: two ? [-30, 0, 24] : [-92, 44, 0] });
    if (two) V.put(check, 0.95, 3.2 + 0.08 * Math.sin(f * 0.12), -0.3, { ry: 18 * Math.sin(f * 0.1), s: 0.8 * ease.outBack(prog(f, A.zero + 10, A.zero + 22), 2) }); V.burst(f - A.zero - 10, 0.95, 3.2, -0.3, ['#4be05a', '#b6ffb0', '#ffffff'], { n: 60, power: 0.8, size: 0.1, life: 44, floor: -9 });
    C([0.35, 1.5, 4.9 - (f - A.true) * 0.003], [0.12, 1.5, 0], { fov: 46, roll: two ? 2 : -2 }); V.render(ctx); K.shade(ctx, 0.42, 800, 0.32); K.caption(ctx, S, f, { ...cap, y: 440, size: 108 }); if (!two) K.plate(ctx, 'działa, gdy komputer jest włączony', 470, 1200, f, A.true + 20, { size: 34, bg: '#120a08', ink: '#ffd36a', line: '#ffd36a' }); K.cut(post, f, A.true, A.end, { inn: 'zoom', out: 'whip' }); post.zoom *= 1 + 0.1 * hit(f, A.zero, 5);
  } else {
    const card = f >= A.card; if (f >= A.loop + 6) { await cover3d(ctx, f - TOTAL); P.bigTitle(ctx, TITLE, { a: ease.outCubic(prog(f, A.loop + 6, TOTAL - 1)), s: lerp(1.25, 1, ease.outExpo(prog(f, A.loop, TOTAL - 1))) }); post.flash = 0.7 * hit(f, A.loop + 6, 3); return; }
    base(f, 'sunset'); const j = Math.max(0, Math.sin(f * 0.2)); people(f, { act: 'jump', z: -2.6, spread: 1.35 }); V.put(tower, card ? 0 : 1.05, 0, card ? -4.6 : -1.2, { ry: card ? 0 : -14, s: card ? 0.9 : 0.74 });
    if (card) { bot.at(0, 0.5, { y: 0.45 * j }).pose({ armR: [-170, 0, -16], armL: [-150, 0, 26 + 16 * Math.sin(f * 0.4)], head: [-6, 0, 0], legR: [12 * j, 0, -4], legL: [-12 * j, 0, 4] }).look('happy', 0, { f }); V.put(hammer, -0.42, 2.72 + 0.45 * j, 0.5, { rz: 14 + 6 * Math.sin(f * 0.2), ry: 14, s: 0.95 }); P.fireworks(f, A.card - 20); } else { bot.at(-0.2, 0.7, { turn: 4 }); speak(f, { face: 'happy', armR: f >= A.dzis ? [-160, 0, -16] : [-92, -14, 0], armL: f >= A.dzis ? [-160, 0, 16] : null }); }
    C(card ? [0.2 + Math.sin((f - A.card) * 0.01), 1.35, 5.8] : [0.35, 1.5, 4.6], card ? [0, 2.25, 0] : [0, 1.45, 0], { fov: card ? 52 : 45, k: card ? 1 : 1.32, up: card ? 0 : 0.5, roll: card ? 0 : -2 }); V.render(ctx); K.shade(ctx, card ? 0.6 : 0.42, 900, card ? 0.55 : 0.3);
    if (!card) K.caption(ctx, S, f, { ...cap, y: 450, size: f >= A.dzis ? 170 : 116 }); else P.endCard(ctx, f, A.card, 'zakładka „Mój serwer”'); K.cut(post, f, A.end, TOTAL, { inn: 'whip', out: null }); post.zoom *= 1 + 0.12 * hit(f, A.dzis, 6); post.split += 10 * hit(f, A.dzis, 6);
    if (card) { post.flash = Math.max(post.flash, 0.5 * hit(f, A.card, 4)); post.zoom *= 1 + 0.1 * hit(f, A.card, 6); } if (f > A.loop - 6) post.zoom *= 1 + 0.4 * prog(f, A.loop - 6, A.loop + 6) ** 2;
  }
}
P.run(draw);
