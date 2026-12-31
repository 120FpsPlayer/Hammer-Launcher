// „LINK W BIO” – the timeline of TikTok #22, a small story: a boy switches his computer on, scrolls boring clips, an advert of
// Hammer Launcher flies in, he clicks the profile, the link in the bio, the website, downloads – and then the launcher and the game.
// 1080×1920, 60 fps, 150 BPM (BEAT = 24 frames), 2424 frames = 40.4 s; audio22.py has the same grid and the same VOICE times.
// The room and the boy: Blender (story/shots.py, 30 pictures a second, each held for two frames); the launcher: its real pages
// (rec-launcher22.js); the website: this repository's own (story/site.js); the game: Minecraft + Hammer Client (takes22.py).
// Drawn here: the feed and the profile page (our own drawing, no counts), the letters, the end card.
import * as E from '/render/engine.js';
const { W, H, clamp, lerp, prog, ease, noise, hit } = E;
const B = 24; export const TOTAL = 2424;
const T = { cover: 10, sit: 96, scroll: 192, feed: 276, ad: 372, face: 444, ad2: 564, test: 612, click: 684, prof: 708, site: 804, down: 876, dive: 900, home: 984, kurde: 1032, wings: 1080, cape: 1152, season: 1224, reforge: 1272, fps: 1320, graj: 1368, menu: 1416, stand: 1464, skies: 1536, panel: 1680, kuznia: 1728, tnt: 1800, enter: 1872, dance: 1944, fly: 1992, wow: 2040, turn: 2136, end: 2328 };
// (a line said in a room shot starts at the picture the mouth starts at: story/shots.py talk())
export const VOICE = { odpalamy: 36, tiktok: 150, nuda: 296, czekaj: 478, przetestuje: 560, profil: 714, pobieram: 842, kurde: 1036, skrzydla: 1126, gramy: 1374, serio: 1868, zadarmo: 2050, link: 2182 };
const WORDS = { odpalamy: 'Dobra… odpalamy!', tiktok: 'Jeszcze tylko chwila na TikToka', nuda: 'Nuda… nuda…', czekaj: 'Czekaj, czekaj! Co to jest?!', przetestuje: 'Hammer Launcher? No dobra, przetestuję', profil: 'Profil… i link w bio', pobieram: 'Pobieram!', kurde: 'O kurde! Ale to wygląda!', skrzydla: 'Skrzydła, peleryny… nawet własna!', gramy: 'Dobra, gramy!', serio: 'Nie no, serio?!', zadarmo: 'I ten launcher jest za darmo?!', link: 'Sam sprawdź! Link masz w bio' };
const MOUTH = await (await fetch('/work/story/voice/mouth.json')).json();
const INK = '#120a06', ORANGE = '#ff8a2a', GOLD = '#ffc24a', WHITE = '#ffffff', F_GOLD = ['#fff6da', '#ffe08a', '#ffc24a', '#ff9a2a', '#ff7a1a'], F_WHITE = ['#ffffff', '#ffffff', '#ffe9d2'];

// ───────────────────────────── footage ─────────────────────────────
const pad4 = (n) => String(n).padStart(4, '0'), COUNTS = window.CLIP_COUNTS ?? {}, MISSING = new Set();
const pic = (clip, i) => { if (!(COUNTS[clip] > 0)) { MISSING.add(clip); return null; } return E.img(`/takes/clips/${clip}/${pad4(clamp(Math.round(i), 0, COUNTS[clip] - 1) + 1)}.jpg`); };
const UI = {}; for (const [k, u] of Object.entries({ a: 'a.jpg', b: 'b.jpg', c: 'c.jpg', site: 'site.jpg' })) UI[k] = await E.img(`/work/story/ui/${u}`);
UI.logo = await E.img('/work/story/ui/logo.png');
const SITE = await (await fetch('/work/story/ui/site.json')).json();
/** Fills the rect with a picture, zoomed about (cx, cy) of the frame. */
function put(ctx, im, { z = 1, cx = 0.5, cy = 0.5, x = 0, y = 0, w = W, h = H, y0 = 0, cut = 0, look = null, alpha = 1 } = {}) {
  if (!im) return; const ih = im.height - y0 - cut, k = Math.max(w / im.width, h / ih) * z, sw = w / k, sh = h / k, sx = clamp(cx * im.width - sw * cx, 0, im.width - sw), sy = y0 + clamp(cy * ih - sh * cy, 0, ih - sh);
  ctx.save(); ctx.globalAlpha *= alpha; ctx.imageSmoothingQuality = 'high'; if (look) ctx.filter = look; ctx.drawImage(im, sx, sy, sw, sh, x, y, w, h); ctx.restore();
}
const GAME = 'contrast(1.05) saturate(1.16)';
/** The game (its window is 2040 rows high: the hotbar stays outside). */
const game = async (ctx, clip, i, o = {}) => put(ctx, await pic(clip, i), { y0: 34, cut: 86, look: GAME, ...o });
/** The room: n = picture of the shot (from 1). */
/** Blender names a picture after its frame, and these shots do not start at 1. */
const FIRST = { power: 5, sit: 9, scroll: 7, click: 6, dive: 7 };
const room = async (ctx, shot, n, o = {}) => {
  const clip = `3d-${shot}`, a = FIRST[shot] ?? 1, has = COUNTS[clip] ?? 0; if (!has) MISSING.add(clip);
  put(ctx, has ? await E.img(`/takes/clips/${clip}/${pad4(clamp(Math.round(n), a, a + has - 1))}.jpg`) : null, { look: 'contrast(1.04) saturate(1.06)', ...o });
};
const app = async (ctx, take, i, o = {}) => put(ctx, await pic(`l-${take}`, i), o);
const back = (t, s = 1.7) => 1 + (s + 1) * (t - 1) ** 3 + s * (t - 1) ** 2;

// ───────────────────────────── letters ─────────────────────────────
/** The 3D layer with fuller colours and a shadow of its own on the picture behind. */
function solid(ctx) { ctx.save(); ctx.filter = 'saturate(1.75) contrast(1.12) brightness(.97) drop-shadow(0 18px 26px rgba(0,0,0,.65))'; E.draw3d(ctx); ctx.restore(); }
function shade(ctx, top = 0.55, bottom = 0.6, h1 = 620, h2 = 900, tint = '14,7,3') {
  let g = ctx.createLinearGradient(0, 0, 0, h1); g.addColorStop(0, `rgba(${tint},${top})`); g.addColorStop(1, `rgba(${tint},0)`); ctx.fillStyle = g; ctx.fillRect(0, 0, W, h1);
  g = ctx.createLinearGradient(0, H - h2, 0, H); g.addColorStop(0, `rgba(${tint},0)`); g.addColorStop(1, `rgba(${tint},${bottom})`); ctx.fillStyle = g; ctx.fillRect(0, H - h2, W, h2);
}
/** The Szafa in its lying window, the figure cut out with the whole width of its wings; above and below a blurred copy of the same picture. */
function spread(ctx, im, g) {
  const c = im.width / 1600, k = 1.02 + 0.05 * prog(g, 0, 72), w = 660 / k, x = 442 - w / 2, y0 = 74, h = 826, H1 = (h * W) / 660, Y = 296;
  ctx.save(); ctx.filter = 'blur(44px) brightness(.62) saturate(1.2)'; ctx.drawImage(im, 190 * c, 60 * c, 460 * c, 818 * c, -80, -80, W + 160, H + 160); ctx.restore();
  const cv = spread.cv ??= new OffscreenCanvas(W, H), q = cv.getContext('2d'); q.globalCompositeOperation = 'source-over'; q.clearRect(0, 0, W, H); q.imageSmoothingQuality = 'high'; q.drawImage(im, x * c, (y0 + (h - h / k) * 0.55) * c, w * c, (h / k) * c, 0, Y, W, H1);
  const m = q.createLinearGradient(0, Y, 0, Y + H1); m.addColorStop(0, 'rgba(0,0,0,0)'); m.addColorStop(0.1, '#000'); m.addColorStop(0.93, '#000'); m.addColorStop(1, 'rgba(0,0,0,0)'); q.globalCompositeOperation = 'destination-in'; q.fillStyle = m; q.fillRect(0, 0, W, H);
  ctx.save(); ctx.filter = 'contrast(1.05) saturate(1.08)'; ctx.drawImage(cv, 0, 0); ctx.restore();
}
/** What he says, a few words at a time; the word he is at is gold. */
function captions(ctx, f) {
  // Never over his mouth; and never beside big letters that say the same (the advert's name, the last sign).
  if ((f >= T.ad2 && f < T.test) || f >= VOICE.link + 58) return;
  const y = (f >= T.face && f < T.click) || (f >= T.kurde && f < T.wings) || (f >= T.wow && f < T.turn) ? 336 : f >= T.feed && f < T.ad ? 1010 : f >= T.wings && f < T.cape ? 1500 : f >= T.cape && f < T.season ? 1300 : 1172;
  const said = Object.entries(VOICE).filter(([, f0]) => f >= f0 - 1).slice(-1); // one line at a time: the next one takes the place of the last
  for (const [k, f0] of said) {
    const len = (MOUTH[k]?.sec ?? 1.2) * 60; if (f > f0 + len + 10) continue;
    const words = WORDS[k].split(' '), w = words.map((x) => x.replace(/[^\p{L}]/gu, '').length + (/[…!?,]/.test(x) ? 2.4 : 1.1)), all = w.reduce((a, b) => a + b, 0); let acc = 0; const at = w.map((x) => { const a = acc; acc += x; return f0 + (a / all) * len; });
    let cur = 0; at.forEach((a, i) => { if (f >= a) cur = i; });
    const groups = []; let g = []; words.forEach((x, i) => { g.push(i); const n = g.reduce((a, j) => a + words[j].length, 0); if (/[!?…]$/.test(x) || n > 13 || (words[i + 1] && n + words[i + 1].length > 17)) { groups.push(g); g = []; } }); if (g.length) groups.push(g);
    const G = groups.find((x) => x.includes(cur)); const t0 = at[G[0]], pop = f < t0 + 7 ? back(prog(f, t0 - 1, t0 + 7), 2.2) : 1, out = 1 - prog(f, f0 + len + 4, f0 + len + 10);
    ctx.save(); ctx.globalAlpha = out; ctx.translate(W / 2, y); ctx.scale(pop, pop); ctx.font = '900 92px Montserrat'; ctx.textBaseline = 'alphabetic'; ctx.lineJoin = 'round'; const gap = 26; let ws = G.map((i) => ctx.measureText(words[i].toUpperCase()).width), tot = ws.reduce((a, b) => a + b, 0) + gap * (G.length - 1); const s = Math.min(1, 800 / tot); ctx.scale(s, s); let x = -tot / 2;
    G.forEach((i, n) => { const word = words[i].toUpperCase(), on = i === cur, k2 = on ? 1 + 0.07 * hit(f, at[i], 4) : 1; ctx.save(); ctx.translate(x + ws[n] / 2, 0); ctx.scale(k2, k2); ctx.textAlign = 'center'; ctx.lineWidth = 22; ctx.strokeStyle = 'rgba(0,0,0,.45)'; ctx.strokeText(word, 0, 7); ctx.strokeStyle = '#0d0805'; ctx.strokeText(word, 0, 0); ctx.fillStyle = on ? GOLD : WHITE; ctx.fillText(word, 0, 0); ctx.restore(); x += ws[n] + gap; });
    ctx.restore();
  }
}
/** The name of what is on the screen: big, slanted, with a line under it and (for things of the Szafa) an honest tag. */
function title(ctx, str, f, f0, f1, { y = 372, size = 118, tag = null, fill = F_GOLD, max = 830, sub = null } = {}) {
  if (f < f0 || f >= f1) return; const o = prog(f, f1 - 5, f1);
  E.slam(ctx, str, W / 2, y, f, f0, { size, maxWidth: max, fill, stroke: INK, lineWidth: size * 0.16, skew: -0.09, frames: 7, from: 2.1, out: f1 });
  const e = ease.outCubic(prog(f, f0 + 4, f0 + 14)) * (1 - o); ctx.save(); ctx.globalAlpha = 1 - o; ctx.fillStyle = ORANGE; ctx.shadowColor = ORANGE; ctx.shadowBlur = 24; ctx.fillRect(W / 2 - 190 * e, y + 30, 380 * e, 9); ctx.restore();
  if (sub) E.type(ctx, sub, W / 2, y + 100, { size: 46, weight: 800, maxWidth: 780, alpha: ease.outCubic(prog(f, f0 + 6, f0 + 14)) * (1 - o), lineWidth: 10 });
  if (tag) pill(ctx, tag, W / 2, y + (sub ? 172 : 98), 34, ease.outCubic(prog(f, f0 + 8, f0 + 16)) * (1 - o));
}
function pill(ctx, str, x, y, size, a = 1, { bg = 'rgba(20,10,4,.82)', fill = GOLD, line = 'rgba(255,194,74,.75)' } = {}) {
  if (a <= 0) return; ctx.save(); ctx.globalAlpha = a; ctx.font = `800 ${size}px Montserrat`; const w = ctx.measureText(str).width + size * 1.5, h = size * 1.75; E.roundRect(ctx, x - w / 2, y - h / 2, w, h, h / 2); ctx.fillStyle = bg; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = line; ctx.stroke(); ctx.fillStyle = fill; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(str, x, y + size * 0.05); ctx.restore();
}
function cursor(ctx, x, y, f, clicks = [], s = 1.5) {
  for (const c of clicks) if (f >= c && f < c + 18) { const t = (f - c) / 18; ctx.save(); ctx.strokeStyle = `rgba(255,200,110,${1 - t})`; ctx.lineWidth = 10 * (1 - t) + 2; ctx.beginPath(); ctx.arc(x, y, 14 + 90 * ease.outCubic(t), 0, 7); ctx.stroke(); ctx.restore(); }
  const p = Math.max(0, ...clicks.map((c) => (f >= c - 3 && f < c + 5 ? 1 : 0))); ctx.save(); ctx.translate(x, y); ctx.scale(s * (1 - 0.14 * p), s * (1 - 0.14 * p)); ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 5; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 46); ctx.lineTo(11, 36); ctx.lineTo(19, 54); ctx.lineTo(28, 50); ctx.lineTo(20, 33); ctx.lineTo(35, 32); ctx.closePath(); ctx.fillStyle = '#fff'; ctx.fill(); ctx.shadowBlur = 0; ctx.lineWidth = 3; ctx.strokeStyle = '#111'; ctx.stroke(); ctx.restore();
}
const glide = (f, pts) => { let [, x, y] = pts[0]; for (let i = 1; i < pts.length; i++) { const [a, x0, y0] = pts[i - 1], [b, x1, y1] = pts[i]; if (f >= b) { x = x1; y = y1; } else if (f > a) { const e = ease.inOutCubic ? ease.inOutCubic(prog(f, a, b)) : E.smooth(prog(f, a, b)); return [lerp(x0, x1, e), lerp(y0, y1, e)]; } else break; } return [x, y]; };

// ───────────────────────────── the feed (drawn) ─────────────────────────────
const COL = { x: 170, y: 190, w: 660, h: 1173 }, WHO = { a: ['Nudny Kanał', 'dzień 47. jeszcze mokra'], b: ['Skarpetki i ja', 'uczciwa recenzja'], c: ['Liczydło', 'część 212'], ad: ['Hammer Launcher', 'Twój Minecraft. Tylko lepszy.'] };
const P = { heart: new Path2D('M0 14C-22-8-14-26 0-14 14-26 22-8 0 14z'), chat: new Path2D('M-17-13h34a5 5 0 0 1 5 5V7a5 5 0 0 1-5 5H-4l-9 9v-9h-4a5 5 0 0 1-5-5V-8a5 5 0 0 1 5-5z'), save: new Path2D('M-12-17h24v34L0 8l-12 9z'), share: new Path2D('M3-16 22 1 3 17V7C-10 6-17 11-22 18-20 2-12-7 3-7z') };
const ad = E.canvas(W, H);
/** The advert: quick pictures of the game, the hammer, the name. g = its own frame. */
async function advert(g, { big = 0 } = {}) {
  const c = ad.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.filter = 'none'; c.fillStyle = '#000'; c.fillRect(0, 0, W, H);
  const L = [['sky_blackhole', 0], ['s1back', 30], ['sky_retro', 6], ['fly', 40], ['sky_ringworld', 0], ['enter', 34]], k = Math.floor(g / 24) % L.length; await game(c, L[k][0], L[k][1] + (g % 24), { z: 1.05 + 0.06 * (g % 24) / 24 });
  shade(c, 0.5, 0.75, 900, 1000); const e = ease.outBack(prog(g, 2, 16), 1.6);
  E.setHammer({ pos: E.px(540, 660 + (1 - e) * -900 + 12 * Math.sin(g * 0.08), 60), rot: [10, 28 + 20 * Math.sin(g * 0.05), 34 - 60 * (1 - e)], voxel: 34, heat: 0.02 + 0.5 * hit(g, 14, 6), alpha: 1, pivot: 5, rim: 0.16, deep: 1 }); solid(c); E.setHammer({ pos: E.px(0, 0), alpha: 0 });
  E.sparks(c, g, 14, 540, 900, { n: 80, power: 1.3, life: 40 });
  E.slam(c, 'HAMMER', 540, 1130, g, 12, { size: 196, maxWidth: 930, fill: F_GOLD, stroke: INK, lineWidth: 30, skew: -0.08 }); E.slam(c, 'LAUNCHER', 540, 1290, g, 16, { size: 160, maxWidth: 930, fill: F_WHITE, stroke: INK, lineWidth: 26, skew: -0.08 });
  E.type(c, 'Twój Minecraft. Tylko lepszy.', 540, 1390, { size: 58, weight: 800, maxWidth: 880, alpha: prog(g, 24, 34), lineWidth: 12 }); return ad;
}
function icons(ctx, who, f, a = 1) {
  const x = COL.x + COL.w + 72, y0 = COL.y + 500; ctx.save(); ctx.globalAlpha = a; ctx.translate(0, 0);
  ctx.save(); ctx.beginPath(); ctx.arc(x, y0, 50, 0, 7); ctx.fillStyle = who === 'ad' ? '#1a0f08' : ['#8d8d92', '#7a868c', '#8c7a68'][who.charCodeAt(0) % 3]; ctx.fill(); ctx.clip(); if (who === 'ad') ctx.drawImage(UI.logo, x - 50, y0 - 50, 100, 100); else { ctx.fillStyle = '#fff'; ctx.font = '800 46px Montserrat'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(WHO[who][0][0], x, y0 + 3); } ctx.restore();
  ctx.lineWidth = 5; ctx.strokeStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y0, 50, 0, 7); ctx.stroke();
  ['heart', 'chat', 'save', 'share'].forEach((k, i) => { const y = y0 + 142 + i * 126; ctx.beginPath(); ctx.arc(x, y, 47, 0, 7); ctx.fillStyle = '#2a2a2f'; ctx.fill(); ctx.save(); ctx.translate(x, y + 1); ctx.scale(1.35, 1.35); ctx.fillStyle = '#f4f4f5'; ctx.fill(P[k]); ctx.restore(); }); ctx.restore();
}
async function card(ctx, who, dy, g) {
  const { x, w, h } = COL, y = COL.y + dy; if (y > H || y + h < 0) return; ctx.save(); E.roundRect(ctx, x, y, w, h, 26); ctx.clip();
  if (who === 'ad') ctx.drawImage(await advert(g), x, y, w, h); else put(ctx, UI[who], { x, y, w, h, z: 1.02 + 0.0012 * g, cy: 0.6 });
  const gr = ctx.createLinearGradient(0, y + h - 230, 0, y + h); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.7)'); ctx.fillStyle = gr; ctx.fillRect(x, y + h - 230, w, 230);
  ctx.textAlign = 'left'; ctx.fillStyle = '#fff'; ctx.font = '800 38px Montserrat'; ctx.fillText(WHO[who][0], x + 30, y + h - 82); ctx.font = '700 30px Montserrat'; ctx.globalAlpha = 0.86; ctx.fillText(WHO[who][1], x + 30, y + h - 36); ctx.globalAlpha = 1;
  if (who === 'ad') { ctx.fillStyle = 'rgba(0,0,0,.55)'; E.roundRect(ctx, x + 26, y + 26, 158, 48, 12); ctx.fill(); ctx.fillStyle = '#fff'; ctx.font = '700 27px Montserrat'; ctx.fillText('Reklama', x + 46, y + 60); } ctx.restore();
}
function page(ctx) { ctx.fillStyle = '#111113'; ctx.fillRect(0, 0, W, H); ctx.fillStyle = '#1d1d21'; E.roundRect(ctx, 170, 74, 660, 72, 36); ctx.fill(); ctx.fillStyle = '#8b8b93'; ctx.font = '700 32px Montserrat'; ctx.textAlign = 'left'; ctx.fillText('Szukaj', 214, 121); }
/** The profile the advert leads to: who we are and the link – no counts. */
async function profile(ctx, f, press) {
  page(ctx); const cx = 250; ctx.save(); ctx.beginPath(); ctx.arc(cx, 330, 104, 0, 7); ctx.fillStyle = '#1a0f08'; ctx.fill(); ctx.clip(); ctx.drawImage(UI.logo, cx - 104, 226, 208, 208); ctx.restore(); ctx.strokeStyle = ORANGE; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(cx, 330, 108, 0, 7); ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.font = '900 56px Montserrat'; ctx.fillText('Hammer Launcher', 392, 304); ctx.fillStyle = '#b9b9c0'; ctx.font = '700 34px Montserrat'; ctx.fillText('@hammerlauncherclient', 392, 356); ctx.fillStyle = ORANGE; E.roundRect(ctx, 392, 386, 250, 66, 14); ctx.fill(); ctx.fillStyle = '#1a0d05'; ctx.font = '800 32px Montserrat'; ctx.textAlign = 'center'; ctx.fillText('Obserwuj', 517, 430);
  ctx.textAlign = 'left'; ctx.fillStyle = '#ececf0'; ctx.font = '700 38px Montserrat'; ctx.fillText('Launcher i klient do Minecrafta', 146, 540); ctx.fillText('Pobierz za darmo ↓', 146, 594);
  const pulse = 0.5 + 0.5 * Math.sin(f * 0.26), z = 1 - 0.04 * press; ctx.save(); ctx.translate(420, 672); ctx.scale(z, z); ctx.shadowColor = ORANGE; ctx.shadowBlur = 30 + 26 * pulse; ctx.fillStyle = press ? '#ffb45a' : '#241306'; E.roundRect(ctx, -278, -46, 556, 92, 24); ctx.fill(); ctx.shadowBlur = 0; ctx.lineWidth = 5; ctx.strokeStyle = GOLD; ctx.stroke(); ctx.fillStyle = press ? '#1a0d05' : GOLD; ctx.font = '900 46px Montserrat'; ctx.textAlign = 'center'; ctx.fillText('hammerclient.com', 0, 16); ctx.restore();
  const G = [['s1back', 40], ['sky_blackhole', 20], ['enter', 40], ['sky_retro', 20], ['fly', 60], ['s1front', 60], ['sky_moonrise', 10], ['dance', 60], ['sky_aurora', 20]]; for (let i = 0; i < 9; i++) { const x = 130 + (i % 3) * 280, y = 780 + Math.floor(i / 3) * 372; ctx.save(); E.roundRect(ctx, x, y, 268, 360, 14); ctx.clip(); await game(ctx, G[i][0], G[i][1], { x, y, w: 268, h: 360 }); ctx.restore(); }
}

// ───────────────────────────── the film ─────────────────────────────
async function coverPic(ctx, k = 1) {
  // The picture stands lower than in the film (the wall above it is its own top, mirrored), so the letters fit over his head and the whole face is seen.
  const im = await E.img('/takes/clips/3d-wow/0014.jpg'), D = 236; ctx.save(); ctx.filter = 'contrast(1.05) saturate(1.1)'; ctx.drawImage(im, 0, D, W, H); ctx.translate(0, 2 * D); ctx.scale(1, -1); ctx.drawImage(im, 0, D, W, H); ctx.restore();
  shade(ctx, 0.5, 0.5, 760, 360);
  E.type(ctx, 'KLIKNĄŁEM', W / 2, 452, { size: 176, maxWidth: 880, fill: F_WHITE, stroke: INK, lineWidth: 30, skew: -0.08, scale: k }); E.type(ctx, 'W REKLAMĘ…', W / 2, 622, { size: 176, maxWidth: 880, fill: F_GOLD, stroke: INK, lineWidth: 30, skew: -0.08, scale: k }); ctx.save(); ctx.fillStyle = ORANGE; ctx.shadowColor = ORANGE; ctx.shadowBlur = 30; ctx.fillRect(W / 2 - 260, 664, 520, 11); ctx.restore();
}
const ON = [T.wings, T.cape, T.season, T.reforge, T.fps, T.graj, T.menu, T.panel, T.kuznia, T.tnt, T.enter, T.dance, T.fly];
async function draw(ctx, f, post) {
  const half = (a, first = 1) => first + Math.floor((f - a) / 2);           // the room's picture at this frame
  // The room is rendered with its own light: the finishing glow only on the dark shots, else the face burns out.
  const GLOW = [[0, 0.03], [T.cover, 0.16], [T.sit, 0.2], [T.scroll, 0.05], [T.feed, null], [T.face, 0.03], [T.ad2, null], [T.test, 0.03], [T.prof, null], [T.dive, 0.08], [T.home, null], [T.kurde, 0.03], [T.wings, 0.06], [T.cape, null], [T.wow, 0.03], [T.end, null]];
  const glow = GLOW.filter(([a]) => a <= f).pop()[1]; if (glow !== null) post.bloom = glow;
  if (f < T.cover) { await coverPic(ctx, 1 + 0.02 * f); post.zoom = 1 + 0.012 * f; if (f > 6) { post.glitch = 0.5; post.split = 14; } return; }
  if (f < T.sit) { await room(ctx, 'power', half(T.cover, 5)); post.flash = 0.12 * hit(f, T.cover, 3); post.zoom += 0.05 * hit(f, 16, 6); }
  else if (f < T.scroll) { await room(ctx, 'sit', half(T.sit, 9), { look: 'brightness(1.45) contrast(1.06) saturate(1.05)' }); post.zoom += 0.03 * hit(f, T.sit + 22, 6); }
  else if (f < T.feed) { await room(ctx, 'scroll', half(T.scroll, 7), { look: `brightness(${lerp(1.14, 0.9, prog(f, T.scroll + 26, T.scroll + 62)).toFixed(3)}) contrast(1.03) saturate(1.05)` }); const o = prog(f, T.feed - 8, T.feed); post.radial = 0.05 * o; post.zoom += 0.25 * ease.inCubic(o); }
  else if (f < T.face || (f >= T.ad2 && f < T.test) || (f >= T.prof && f < T.prof + 20)) {
    if (f < T.ad) post.bloom = 0.06; const LIST = ['a', 'b', 'c', 'ad'], SW = [T.feed + 26, T.feed + 50, T.ad - 20]; page(ctx); let pos = 0; SW.forEach((s) => { pos += ease.outCubic(prog(f, s, s + 13)); }); const g = f - (T.ad - 10), full = f < T.face ? ease.inOutCubic(prog(f, T.ad + 30, T.ad + 48)) : f < T.test ? 1 : 1 - ease.outCubic(prog(f, T.prof, T.prof + 9));
    for (let i = 0; i < 4; i++) await card(ctx, LIST[i], (i - pos) * (COL.h + 40), i === 3 ? Math.max(0, g) : f - T.feed); icons(ctx, LIST[Math.min(3, Math.round(pos))], f, 1 - full);
    if (full > 0) { const r = { x: lerp(COL.x, 0, full), y: lerp(COL.y, 0, full), w: lerp(COL.w, W, full), h: lerp(COL.h, H, full) }; ctx.save(); E.roundRect(ctx, r.x, r.y, r.w, r.h, 26 * (1 - full)); ctx.clip(); ctx.drawImage(ad, r.x, r.y, r.w, r.h); ctx.restore(); }
    for (const s of SW) { const t = prog(f, s, s + 13); if (t > 0 && t < 1) post.blur = [0, 70 * (1 - t)]; }
    if (f >= T.prof) cursor(ctx, ...glide(f, [[T.prof, 700, 1100], [T.prof + 9, COL.x + COL.w + 78, COL.y + 510]]), f, [T.prof + 12]); else if (f > T.ad) { post.zoom += 0.06 * hit(f, T.ad + 4, 6) + 0.03 * hit(f, T.ad2, 5); post.split = 8 * hit(f, T.ad + 4, 5); post.flash = 0.25 * hit(f, T.ad + 4, 3); post.flashColor = '#ffb45a'; }
    if (f < T.feed + 6) { const o = 1 - prog(f, T.feed, T.feed + 6); post.radial = 0.05 * o; post.zoom += 0.16 * o; }
  }
  else if (f < T.ad2) { await room(ctx, 'face', half(T.face)); post.zoom += 0.05 * hit(f, T.face + 30, 6); }
  else if (f < T.click) await room(ctx, 'test', half(T.test));
  else if (f < T.prof) { await room(ctx, 'click', half(T.click, 6)); post.zoom += 0.05 * hit(f, T.click + 12, 4); }
  else if (f < T.site) { post.bloom = 0.1; const t0 = T.prof + 20, s = ease.outCubic(prog(f, t0, t0 + 10)), c = T.prof + 78; await profile(ctx, f, f >= c - 2 && f < c + 6 ? 1 : 0); post.shift = [(1 - s) * 500, 0]; post.blur = [90 * (1 - s), 0]; const z = 0.2 * ease.inOutCubic(prog(f, t0 + 16, c + 4)); post.zoom = 1 + z; post.center = [0.45, 0.35]; cursor(ctx, ...glide(f, [[t0, 890, 700], [t0 + 14, 640, 900], [c - 6, 520, 690]]), f, [c]); const o = prog(f, T.site - 8, T.site); if (o > 0) { post.zoom += 0.8 * ease.inCubic(o); post.radial = 0.08 * o; } }
  else if (f < T.dive) {                                             // the website, then the download
    const g = f - T.site, k = W / SITE.w, b = SITE.download, bx = (b.x + b.width / 2) * k, by = (b.y + b.height / 2) * k, c = T.site + 42, z = 1 + 0.55 * ease.inOutCubic(prog(g, 8, 40)); const at = (X, Y) => [W / 2 + (X - lerp(W / 2, bx, prog(z, 1, 1.55))) * z, H * 0.42 + (Y - lerp(H * 0.42, by, prog(z, 1, 1.55))) * z];
    const [x0, y0] = at(0, 0); ctx.fillStyle = '#0c0705'; ctx.fillRect(0, 0, W, H); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(UI.site, x0, y0, W * z, H * z); const [px, py] = at(bx, by); if (f >= c && f < c + 14) { ctx.save(); ctx.globalAlpha = 0.6 * (1 - (f - c) / 14); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = '#ffb45a'; E.roundRect(ctx, px - (b.width / 2) * k * z, py - (b.height / 2) * k * z, b.width * k * z, b.height * k * z, 26); ctx.fill(); ctx.restore(); }
    if (f < T.down) cursor(ctx, ...glide(f, [[T.site, 900, 1300], [T.site + 6, 860, 1240], [c - 5, px + 40, py + 14]]), f, [c]);
    post.zoom += 0.1 * (1 - ease.outCubic(prog(g, 0, 10))); if (g < 8) post.radial = 0.05 * (1 - g / 8);
    if (f > c + 6) { const e = back(prog(f, c + 6, c + 18), 1.3), m = ease.inOutCubic(prog(f, T.down - 6, T.down + 8)), p = clamp(prog(f, c + 12, T.dive - 6)) ** 0.8, y = lerp(1330, 960, m), s = lerp(0.86, 1, m) * e; ctx.save(); ctx.globalAlpha = 0.72 * m; ctx.fillStyle = '#080403'; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; ctx.translate(480 + 60 * m, y); ctx.scale(s, s); ctx.shadowColor = 'rgba(255,140,40,.55)'; ctx.shadowBlur = 50; E.roundRect(ctx, -390, -118, 780, 236, 34); ctx.fillStyle = '#1b110a'; ctx.fill(); ctx.shadowBlur = 0; ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(255,170,80,.7)'; ctx.stroke(); ctx.drawImage(UI.logo, -356, -84, 120, 120); ctx.textAlign = 'left'; ctx.fillStyle = '#fff'; ctx.font = '900 46px Montserrat'; ctx.fillText('Hammer Launcher', -206, -34); ctx.fillStyle = '#e3c9ae'; ctx.font = '700 34px Montserrat'; ctx.fillText(p < 1 ? `Pobieranie… ${Math.round(p * 100)}%` : 'Gotowe!', -206, 14); ctx.fillStyle = '#3a2616'; E.roundRect(ctx, -356, 62, 712, 26, 13); ctx.fill(); const gr = ctx.createLinearGradient(-356, 0, 356, 0); gr.addColorStop(0, '#ff7a1a'); gr.addColorStop(1, '#ffd25a'); ctx.fillStyle = gr; E.roundRect(ctx, -356, 62, Math.max(26, 712 * p), 26, 13); ctx.fill(); ctx.restore(); }
    const o = prog(f, T.dive - 6, T.dive); post.flash = 0.5 * o * o; post.flashColor = '#ffb45a';
  }
  else if (f < T.home) { await room(ctx, 'dive', half(T.dive, 7)); post.flash = 0.5 * hit(f, T.dive, 4); post.flashColor = '#ffb45a'; const o = prog(f, T.home - 14, T.home); post.zoom += 0.5 * ease.inCubic(o); post.radial = 0.07 * o; post.shift = [2 * noise(f * 0.9, 3) * o * 6, 2 * noise(f * 0.9, 5) * o * 6]; }
  else if (f < T.kurde) { const g = f - T.home; await app(ctx, 'home', g + 4, { z: 1.4 - 0.22 * ease.outCubic(prog(g, 0, 40)), cx: 0.25, cy: 0.7 }); drop(post, f, T.home); E.sparks(ctx, f, T.home, 540, 1000, { n: 120, power: 2, life: 44 }); }
  else if (f < T.wings) await room(ctx, 'kurde', half(T.kurde));
  else if (f < T.cape) { const g = f - T.wings, im = await pic('l-spread', 6 + g * 1.55); await spread(ctx, im, g); title(ctx, 'SKRZYDŁA', f, T.wings, T.cape, { tag: 'Hammer+ / Sklep' }); for (let i = 0; i < 3; i++) post.zoom += 0.02 * hit(f, T.wings + i * B, 5); }
  else if (f < T.season) { const g = f - T.cape; await app(ctx, 'cape', 13 + g * 1.5, { z: 1.5 - 0.06 * prog(g, 0, 72), cx: 0.74, cy: 0.15 }); shade(ctx, 0.6, 0.5, 520, 700); title(ctx, 'WŁASNA PELERYNA', f, T.cape, T.season, { tag: 'Hammer+ / Sklep' }); }
  else if (f < T.reforge) { const g = f - T.season; await app(ctx, 'season', g + 6, { z: 1.12 + 0.06 * prog(g, 0, 48), cy: 0.42 }); shade(ctx, 0.75, 0.4, 560, 500); title(ctx, 'NOWY SEZON', f, T.season, T.reforge, { sub: 'co miesiąc' }); }
  else if (f < T.fps) { const g = f - T.reforge; await app(ctx, 'forge', 26 + g * 2, { z: 1.18, cy: 0.42 }); shade(ctx, 0.7, 0.5, 560, 700); title(ctx, 'PRZEKUWANIE', f, T.reforge, T.fps, { sub: 'kolor, blask i napis po Twojemu' }); }
  else if (f < T.graj) { const g = f - T.fps; await app(ctx, 'fps', 26 + g * 1.4, { z: 1.2, cy: 0.3 }); shade(ctx, 0.7, 0.5, 560, 700); title(ctx, 'WIĘCEJ FPS', f, T.fps, T.graj, { sub: 'jednym kliknięciem' }); }
  else if (f < T.menu) { const g = f - T.graj, im = await pic('l-home', 61 + g), e = ease.inOutCubic(prog(g, 0, 22)), k = (W / im.width) * lerp(1.06, 2.15, e), bx = 0.875 * im.width, by = 0.962 * im.height, X = lerp(W / 2 - 0.5 * im.width * k, 560 - bx * k, e), Y = lerp(H - im.height * k, 960 - by * k, e);
    ctx.fillStyle = '#120a06'; ctx.fillRect(0, 0, W, H); ctx.save(); ctx.imageSmoothingQuality = 'high'; ctx.shadowColor = 'rgba(255,140,50,.5)'; ctx.shadowBlur = 60; ctx.drawImage(im, Math.min(0, Math.max(X, W - im.width * k)), Y, im.width * k, im.height * k); ctx.restore(); E.embers(ctx, f, { n: 40, alpha: 0.7 * e }); const o = prog(f, T.menu - 10, T.menu); post.zoom += 0.5 * ease.inCubic(o); post.radial = 0.06 * o; }
  else if (f < T.stand) { const g = f - T.menu; await game(ctx, 'menu', g * 1.4 + 6, { z: 1.2 - 0.1 * ease.outCubic(prog(g, 0, 30)), cx: 0.4, cy: 0.47 }); title(ctx, 'HAMMER CLIENT', f, T.menu, T.stand, { y: 420 }); const o = prog(f, T.stand - 14, T.stand); post.zoom += 0.7 * ease.inCubic(o); post.radial = 0.07 * o; post.blur = [0, 0]; }
  else if (f < T.skies) { const g = f - T.stand; await game(ctx, 'stand', g, { z: 1.06 }); shade(ctx, 0.35, 0.4, 560, 500); title(ctx, 'SZKLANY HUD', f, T.stand + 2, T.skies, { y: 470 }); drop(post, f, T.stand); E.sparks(ctx, f, T.stand, 540, 960, { n: 120, power: 2, life: 44 }); }
  else if (f < T.panel) { const g = f - T.skies, k = Math.floor(g / B), L = ['sky_blackhole', 'sky_ringworld', 'sky_galaxy', 'sky_retro', 'sky_aurora', 'sky_moonrise']; await game(ctx, L[k], 6 + (g % B), { z: 1.1 - 0.05 * ((g % B) / B) }); shade(ctx, 0.45, 0.35, 560, 500); title(ctx, '28 NIEB', f, T.skies, T.panel, { size: 150, sub: 'wszystkie za darmo' }); post.zoom += 0.045 * hit(f, T.skies + k * B, 5); post.split = 7 * hit(f, T.skies + k * B, 4); post.flash = 0.16 * hit(f, T.skies + k * B, 2.5); }
  else if (f < T.kuznia) { const g = f - T.panel; await game(ctx, 'panel', 12 + g * 1.5, { z: 1.34, cy: 0.49 }); shade(ctx, 0.5, 0.4, 560, 500); title(ctx, '120+ MODUŁÓW', f, T.panel, T.kuznia, { sub: 'prawy Shift' }); }
  else if (f < T.tnt) { const g = f - T.kuznia; await game(ctx, 'forge', 10 + g * 1.35, { z: 1.3, cy: 0.49 }); shade(ctx, 0.5, 0.4, 560, 500); title(ctx, 'KUŹNIA STYLÓW', f, T.kuznia, T.tnt, { sub: 'każda rzecz w grze po swojemu' }); }
  else if (f < T.enter) { const g = f - T.tnt; await game(ctx, 'tnt', TNT0 + g, { z: 1.08 }); shade(ctx, 0.45, 0.3, 560, 500); title(ctx, 'LICZNIK TNT', f, T.tnt, T.enter); const b = T.tnt + 60; if (f >= b) { post.shift = [22 * noise(f * 1.1, 1) * hit(f, b, 10), 22 * noise(f * 1.1, 2) * hit(f, b, 10)]; post.flash = 0.4 * hit(f, b, 3); } }
  else if (f < T.dance) { const g = f - T.enter; await game(ctx, 'enter', ENTER0 + g, { z: 1.06 }); shade(ctx, 0.35, 0.35, 560, 500); title(ctx, 'WEJŚCIE Z EFEKTEM', f, T.enter, T.dance, { tag: 'Hammer+ / Sklep' }); }
  else if (f < T.fly) { const g = f - T.dance; await game(ctx, "dance", 72 + g * 1.5, { z: 1.08 }); shade(ctx, 0.35, 0.35, 560, 500); title(ctx, 'EMOTKI', f, T.dance, T.fly, { tag: 'Hammer+ / Sklep' }); }
  else if (f < T.wow) { const g = f - T.fly; await game(ctx, 'fly', 20 + g * 1.4, { z: 1.08 }); }
  else if (f < T.turn) await room(ctx, 'wow', half(T.wow));
  else if (f < T.end) { await room(ctx, 'turn', half(T.turn)); const l = VOICE.link + 58; if (f >= l) { const g = f - l, y = 1262 + 26 * Math.abs(Math.sin(g * 0.16)); E.slam(ctx, 'LINK W BIO', W / 2, 1206, f, l, { size: 132, maxWidth: 800, fill: F_GOLD, stroke: INK, lineWidth: 24, skew: -0.08 }); ctx.save(); ctx.translate(W / 2, y); ctx.fillStyle = GOLD; ctx.strokeStyle = INK; ctx.lineWidth = 12; ctx.lineJoin = 'round'; ctx.beginPath(); ctx.moveTo(-60, 0); ctx.lineTo(60, 0); ctx.lineTo(0, 62); ctx.closePath(); ctx.stroke(); ctx.fill(); ctx.restore(); } }
  else {                                                             // the end card
    const g = f - T.end, L = ['sky_ringworld', 's1back', 'sky_blackhole', 'fly'], k = Math.floor(g / B) % 4; await game(ctx, L[k], 10 + (g % B), { z: 1.12, look: 'brightness(.5) saturate(1.2)' }); shade(ctx, 0.5, 0.75, 900, 1000); E.embers(ctx, f, { n: 60, alpha: 0.9 }); const e = ease.outBack(prog(g, 0, 14), 1.4);
    E.setHammer({ pos: E.px(540, 560 + (1 - e) * -900 + 12 * Math.sin(g * 0.07), 60), rot: [10, 28 + 20 * Math.sin(g * 0.05), 34], voxel: 30, heat: 0.02 + 0.5 * hit(g, 12, 6), alpha: 1, pivot: 5, rim: 0.16, deep: 1 }); solid(ctx); E.setHammer({ pos: E.px(0, 0), alpha: 0 }); E.sparks(ctx, g, 12, 540, 760, { n: 90, power: 1.4, life: 44 });
    E.slam(ctx, 'HAMMER LAUNCHER', 540, 900, f, T.end + 6, { size: 120, maxWidth: 860, fill: F_WHITE, stroke: INK, lineWidth: 22, skew: -0.08 }); const p = 1 + 0.025 * Math.sin(g * 0.2), a = ease.outBack(prog(g, 16, 28), 1.6); if (a > 0) { ctx.save(); ctx.translate(540, 1040); ctx.scale(a * p, a * p); ctx.shadowColor = ORANGE; ctx.shadowBlur = 60; const gr = ctx.createLinearGradient(0, -70, 0, 70); gr.addColorStop(0, '#ffd672'); gr.addColorStop(1, '#ff8a2a'); ctx.fillStyle = gr; E.roundRect(ctx, -400, -72, 800, 144, 40); ctx.fill(); ctx.shadowBlur = 0; ctx.fillStyle = '#1a0d05'; ctx.font = '900 76px Montserrat'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('hammerclient.com', 0, 4, 740); ctx.restore(); }
    E.type(ctx, 'Pobierz za darmo – link w bio', 540, 1190, { size: 50, weight: 800, maxWidth: 800, alpha: prog(g, 30, 40), lineWidth: 11 }); drop(post, f, T.end, 0.6);
  }
  if (f >= T.wings && f < T.end) for (const c of ON) { post.zoom += 0.05 * hit(f, c, 5); post.flash = Math.max(post.flash, 0.13 * hit(f, c, 2.5)); }
  captions(ctx, f);
  if (MISSING.size) { ctx.save(); ctx.fillStyle = 'red'; ctx.font = '34px sans-serif'; ctx.textAlign = 'left'; ctx.fillText(`BRAK: ${[...MISSING].join(', ')}`, 40, 1890); ctx.restore(); }
}
const TNT0 = 48, ENTER0 = 13;
function drop(post, f, f0, k = 1) { post.zoom += 0.14 * k * hit(f, f0, 7); post.flash = Math.max(post.flash, 0.75 * k * hit(f, f0, 4)); post.flashColor = '#ffd9a0'; post.split = 14 * k * hit(f, f0, 7); post.shift = [18 * k * noise(f * 1.1, 1) * hit(f, f0, 9), 18 * k * noise(f * 1.1, 2) * hit(f, f0, 9)]; }

window.renderFrame = async (f) => {
  const ctx = E.comp.getContext('2d'); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none'; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H); MISSING.clear();
  const post = { ...E.POST0, vig: 0.24, center: [0.5, 0.5], grain: 0.012, bloom: 0.26 }; await draw(ctx, f, post); E.finish(f, post);
};
window.grab = (q) => document.getElementById('out').toDataURL('image/jpeg', q);
window.renderCover = async () => { await window.renderFrame(0); return document.getElementById('out').toDataURL('image/png'); };
await E.fonts();
window.ready = true;
